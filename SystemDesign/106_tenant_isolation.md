---
layout: default
title: "Lesson 106 — Tenant isolation, routing, authorization and noisy neighbors"
---
# Lesson 106 — Tenant isolation, routing, authorization and noisy neighbors

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 105](105_review_10_case_challenge.md)

**Phase:** 11 · **Prerequisites:** Lessons 31, 70, 89 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What does row-level security add to application filtering?
2. Authentication versus authorization?
3. What is a cell?

<details markdown="1"><summary>Answers</summary>

1. A check in the database that applies even when a query forgets the filter, for roles subject to it.
2. Who you are versus what you may do.
3. A complete copy of the service that serves a subset of tenants.
</details>

## 1. Learning objectives

You will be able to:

- choose an isolation model per tier and per resource;
- carry trusted tenant context through requests and jobs;
- find the places where tenants leak besides the database;
- stop one tenant from taking the capacity of others;
- test isolation.

## 2. Context and intuition

A multi-tenant system shares things to save money. Every shared thing raises two questions: **can one tenant see another's data, and can one tenant harm another's service?**

| Model | Shared | Isolation | Cost and operations |
|---|---|---|---|
| Pooled | tables with `tenant_id` | logical | lowest; a bug can leak |
| Schema per tenant | database | stronger separation by permissions | many migrations |
| Database per tenant | servers perhaps | strong for data | more to operate |
| Dedicated stack (silo) | little | strongest | highest |

You can mix them: pooled by default, dedicated for an enterprise contract. The choice is separate for database, compute, cache, queue, files, search and keys.

## 3. Routing and authorization

```mermaid
flowchart LR
  U[Request] --> E[Edge: host or path] --> A[API: verify token]
  A --> M[Membership check:<br/>is this user in this tenant?]
  M --> CTX[Trusted tenant context]
  CTX --> DB[(DB with RLS)]
  CTX --> C[(Cache key prefix)]
  CTX --> F[(File path)]
  CTX --> Q[Job payload + recheck]
  CTX --> S[(Search filter)]
  MAP[(Tenant catalog:<br/>placement, tier, status)] --> E
```

The subdomain or header says which tenant is **requested**. The server decides whether this identity belongs to it. Then check the role and the specific object. **Failure points:** a forgotten filter, a shared cache key, a job without tenant context, a support tool that bypasses checks, logs and exports.

## 4. Noisy neighbors

A tenant can exhaust database connections, CPU, queue capacity, rate limits at a third party or storage. Tools: per-tenant rate and concurrency limits, quotas, statement timeouts, fair scheduling, separate pools for heavy work, and moving a tenant elsewhere. Measure usage **per tenant** first; you cannot limit what you cannot see.

## 5. Implementation lab

PostgreSQL 16 with a connection pool of one, plus a scheduling model.

```js
import pg from 'pg';
const base = { host: process.env.PGHOST, port: Number(process.env.PGPORT), database: 'postgres' };
const admin = new pg.Client({ ...base, user: 'postgres' }); await admin.connect();
await admin.query(`CREATE ROLE app LOGIN;
  CREATE TABLE patient (tenant_id text, name text);
  INSERT INTO patient VALUES ('clinic-a','Ana'), ('clinic-b','Bruno');
  ALTER TABLE patient ENABLE ROW LEVEL SECURITY;
  CREATE POLICY t ON patient USING (tenant_id = current_setting('app.tenant', true));
  GRANT SELECT ON patient TO app`);
const pool = new pg.Pool({ ...base, user: 'app', max: 1 }); // one connection makes reuse certain
const names = async (db) => (await db.query('SELECT name FROM patient')).rows.map((r) => r.name).join(',') || '(none)';

async function request(tenant, local) {
  const db = await pool.connect();
  try {
    if (!local) { // session setting, forgotten on the connection
      if (tenant) await db.query(`SELECT set_config('app.tenant', $1, false)`, [tenant]);
      return await names(db);
    }
    await db.query('BEGIN');
    if (tenant) await db.query(`SELECT set_config('app.tenant', $1, true)`, [tenant]);
    const r = await names(db);
    await db.query('COMMIT');
    return r;
  } finally { db.release(); }
}
for (const local of [false, true]) {
  await pool.query('RESET app.tenant');
  console.log(local ? 'transaction setting:' : 'session setting    :', 'clinic-a sees', await request('clinic-a', local),
    '| next request with NO tenant sees', await request(null, local));
}
await pool.end(); await admin.end();

// Noisy neighbor: clinic-big queues 1000 jobs just before two small clinics queue 5 each
const queue = [...Array(1000).fill('big'), ...Array(5).fill('small1'), ...Array(5).fill('small2')];
const lastDone = (order) => Object.fromEntries(['small1', 'small2', 'big'].map((t) => [t, order.lastIndexOf(t) + 1]));
const roundRobin = () => {
  const by = Map.groupBy(queue, (t) => t), out = [];
  while (by.size) for (const [t, jobs] of by) { out.push(jobs.pop()); if (!jobs.length) by.delete(t); }
  return out;
};
console.log('\nposition at which each tenant finishes (one worker, one job per step)');
console.log('  single FIFO queue :', JSON.stringify(lastDone(queue)));
console.log('  round robin       :', JSON.stringify(lastDone(roundRobin())));
```

Output:

```
session setting    : clinic-a sees Ana | next request with NO tenant sees Ana
transaction setting: clinic-a sees Ana | next request with NO tenant sees (none)

position at which each tenant finishes (one worker, one job per step)
  single FIFO queue : {"small1":1005,"small2":1010,"big":1000}
  round robin       : {"small1":14,"small2":15,"big":1010}
```

Read it:

- A session-level tenant setting stayed on the pooled connection, so a request with **no** tenant saw clinic A's patient. RLS was enabled and still leaked, because its input was wrong.
- A [transaction-local setting](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET) ended with the transaction. All queries must run inside that transaction on that connection.
- Table owners and roles with `BYPASSRLS` are [not restricted by default](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). Connect as neither.
- With one FIFO queue, small tenants finished after position 1,000. Round robin finished them by position 15 and delayed the large one only by 10 steps.

With Supabase, the tenant usually comes from the verified JWT rather than a session setting. The same question applies: where does the value come from, and can it be stale or forged?

## 6. In NestJS (not run)

```ts
async withTenant<T>(tenantId: string, work: (tx: PoolClient) => Promise<T>) {
  const tx = await this.pool.connect();
  try {
    await tx.query('BEGIN');
    await tx.query(`SELECT set_config('app.tenant', $1, true)`, [tenantId]);
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (e) { await tx.query('ROLLBACK'); throw e; } finally { tx.release(); }
}
```

## 7. Failure scenario: the cached dashboard

The cache key is `dashboard:2026-12`. Clinic B receives clinic A's figures. The database was never asked. Fix: a single function builds keys and requires a tenant; test with two tenants; on discovery, purge the cache, determine who saw what and follow your incident and notification process.

## 8. Trade-offs, production and mistakes

| Choice | Gains | Pays |
|---|---|---|
| Pooled | cheap, easy onboarding | careful isolation everywhere |
| Silo | isolation, per-tenant restore | cost, fleet operations |
| Hard limits | protect others | legitimate bursts rejected |
| Fair share | uses idle capacity | more scheduling logic |

Production: an automated two-tenant test for every endpoint, per-tenant metrics with bounded label cardinality, a plan to restore or export **one** tenant, and audited support access. Mistakes: trusting a tenant id from the client; global unique constraints that reveal other tenants; indexes without the tenant column; one tier's limits for all.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** List every shared resource in your product and both questions for each.

**Level 2.** Add weights to the round robin for paid tiers without starving the free one.

**Level 3.** Write an isolation test suite for API, cache, files and jobs.

**Level 4.** Design moving a large tenant from pooled to dedicated with no data loss and a way back.

## 10. System design questions

1. An enterprise wants its own encryption key and region. What changes?
2. How do you restore one tenant's deleted data in a pooled database?
3. What should the free tier never be able to do to paying tenants?

## 11. Interview preparation

State the isolation model per resource, how tenant identity is established, how a mistake is contained and how fairness works.

## 12. Key takeaways

- Isolation covers data and capacity.
- Tenant context comes from verified identity.
- Pooled connections keep session state.
- Test with two tenants, always.

## References

- [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [PostgreSQL configuration functions](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET)
- [AWS SaaS Lens](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/saas-lens.html)
- [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)

**Source types:** RLS and setting behavior is PostgreSQL-specific and was run; pooled and silo terms are common vendor vocabulary; the scheduler is a model; the NestJS code was not run.

**Next:** Lesson 107 — Quotas, metering, billing, domains, branding, webhooks and audit.
