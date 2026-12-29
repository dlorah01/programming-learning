---
layout: default
title: "Lesson 88 — Repository, Unit of Work, materialized views, fan-out/fan-in and scatter-gather"
---
# Lesson 88 — Repository, Unit of Work, materialized views, fan-out/fan-in and scatter-gather

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 87](87_integration_patterns.md)

**Phase:** 9 · **Prerequisites:** Lessons 29, 59 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What does a port protect?
2. What does a shard key decide?
3. Why is fan-out on write expensive for a very popular account?

<details markdown="1"><summary>Answers</summary>

1. The domain from the details of a technology.
2. Where data lives, and so which queries are cheap or need many shards.
3. One write becomes a very large number of writes.
</details>

## 1. Learning objectives

You will be able to:

- use a repository without hiding what the database does well;
- define a transaction boundary with a Unit of Work;
- serve expensive reads from a materialized view and state its staleness;
- design parallel calls with deadlines and partial results;
- estimate tail latency amplification.

## 2. Context and intuition

The first two patterns organize **how code changes data**. The others organize **how much work a read or job needs**, and when you pay for it.

| Pattern | One line |
|---|---|
| Repository | a collection-like interface for domain objects |
| Unit of Work | track changes and commit them together |
| Materialized view | pay at refresh time, read cheaply |
| Fan-out / fan-in | split work, then combine results |
| Scatter-gather | ask several responders, combine what arrives |

## 3. Technical foundations

### 3.1 Repository and Unit of Work

A [repository](https://martinfowler.com/eaaCatalog/repository.html) speaks the domain: `findUpcoming(clinicId)`, not `runQuery(sql)`. Do not build a generic repository that offers only create, read, update and delete and blocks locks, constraints or upserts. A [Unit of Work](https://martinfowler.com/eaaCatalog/unitOfWork.html) makes one business operation atomic **within one database**. ORMs such as Prisma, TypeORM or MikroORM already provide forms of it; check what yours really does.

Keep transactions short and never wait on a remote call inside one.

### 3.2 Materialized views

```mermaid
flowchart LR
  W[Writes] --> T[(Base tables)]
  T -- refresh job --> MV[(Materialized view)]
  R[Dashboard] --> MV
  J[Scheduler] --> T
```

PostgreSQL refreshes the whole result; there is no built-in incremental refresh. A plain refresh blocks reads of the view. [`CONCURRENTLY`](https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html) allows reads but needs a suitable unique index. **Failure points:** a stopped refresh job nobody notices, and refreshes longer than their interval. Show the data's age.

A materialized view does not apply your tables' row-level security to its readers. Restrict access to it and filter by tenant in a trusted layer.

### 3.3 Fan-out, fan-in, scatter-gather

```mermaid
flowchart LR
  C[Coordinator] --> A[Provider A]
  C --> B[Provider B]
  C --> D[Provider C, slow]
  A --> G[Gather until deadline]
  B --> G
  D -. too late .-> G
  G --> R[Result + what is missing]
```

Fan-out/fan-in is often a batch job: one report split by clinic, then merged. Scatter-gather is often a request: several insurers or shards answer a search. Decide: how many in parallel, the deadline, whether a partial answer is acceptable, and how to make retried pieces idempotent.

## 4. Implementation lab

Run on PostgreSQL 16 and Node 22.

```js
import pg from 'pg';
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' });
await pool.query(`CREATE TABLE appointments (id serial PRIMARY KEY, clinic_id int, slot int, UNIQUE (clinic_id, slot));
  CREATE TABLE outbox (id serial PRIMARY KEY, type text, appointment_id int)`);

// Unit of Work: one transaction shared by the repositories
const unitOfWork = async (work) => {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work({
      appointments: { add: async (clinic, slot) =>
        (await db.query('INSERT INTO appointments (clinic_id, slot) VALUES ($1, $2) RETURNING id', [clinic, slot])).rows[0].id },
      outbox: { add: (type, id) => db.query('INSERT INTO outbox (type, appointment_id) VALUES ($1, $2)', [type, id]) },
    });
    await db.query('COMMIT');
    return result;
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
};
const book = (clinic, slot) => unitOfWork(async (r) => r.outbox.add('AppointmentBooked', await r.appointments.add(clinic, slot)));
const counts = async () => (await pool.query(`SELECT (SELECT count(*) FROM appointments)::int AS a, (SELECT count(*) FROM outbox)::int AS o`)).rows[0];
await book(1, 9);
await book(1, 9).catch((e) => console.log('second booking:', e.code));
console.log('rows after both :', JSON.stringify(await counts()));

// Materialized view: a stored result that is only as new as its last refresh
await pool.query(`CREATE MATERIALIZED VIEW clinic_totals AS SELECT clinic_id, count(*)::int AS total FROM appointments GROUP BY clinic_id`);
const total = async () => (await pool.query('SELECT total FROM clinic_totals WHERE clinic_id = 1')).rows[0].total;
await book(1, 10);
console.log('\nview before refresh:', await total(), '| truth:', (await counts()).a);
await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY clinic_totals').catch((e) => console.log('refresh:', e.message));
await pool.query('CREATE UNIQUE INDEX ON clinic_totals (clinic_id)');
await pool.query('REFRESH MATERIALIZED VIEW CONCURRENTLY clinic_totals');
console.log('view after refresh :', await total());
await pool.end();

// Scatter-gather with one deadline and honest partial results
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const provider = (name, ms, fail) => async () => { await sleep(ms); if (fail) throw new Error('down'); return name; };
const gather = async (calls, deadlineMs) => {
  const limit = sleep(deadlineMs).then(() => { throw new Error('deadline'); });
  const t = Date.now();
  const res = await Promise.allSettled(calls.map((c) => Promise.race([c(), limit])));
  const ok = res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  return { got: ok, missing: res.length - ok.length, complete: ok.length === res.length, about: Math.round((Date.now() - t) / 100) * 100 };
};
console.log('\n' + JSON.stringify(await gather([provider('A', 50), provider('B', 80), provider('C', 900), provider('D', 20, true)], 200)));

console.log('\nchance that at least one of n calls is slower than its p99:');
for (const n of [1, 5, 20, 100]) console.log(`  n=${String(n).padStart(3)}  ${(100 * (1 - 0.99 ** n)).toFixed(1)}%`);
```

Output:

```
second booking: 23505
rows after both : {"a":1,"o":1}

view before refresh: 1 | truth: 2
refresh: cannot refresh materialized view "public.clinic_totals" concurrently
view after refresh : 2

{"got":["A","B"],"missing":2,"complete":false,"about":200}

chance that at least one of n calls is slower than its p99:
  n=  1  1.0%
  n=  5  4.9%
  n= 20  18.2%
  n=100  63.4%
```

Read it:

- The double booking failed, and no orphan outbox row remained: one transaction covered both.
- The view was behind until refreshed. `CONCURRENTLY` was refused without a unique index.
- Scatter-gather answered at the deadline and **said that two answers were missing**.
- If calls are independent, 20 parallel calls hit at least one "slower than p99" case 18% of the time. A rare delay becomes common.

The script stops waiting for slow providers but does not cancel them. Real code should pass an `AbortSignal` and limit concurrency.

## 5. In NestJS (not run)

```ts
export abstract class AppointmentRepository {
  abstract findUpcoming(tenantId: string, from: Date): Promise<Appointment[]>;
  abstract add(appointment: Appointment): Promise<void>;
}

export abstract class UnitOfWork {
  abstract run<T>(work: (tx: { appointments: AppointmentRepository; outbox: Outbox }) => Promise<T>): Promise<T>;
}
```

Repositories inside `run` must use the transaction's connection. Using the pool there is a common silent bug.

## 6. Failure scenario: the dashboard that lied

The refresh job failed for three days. The dashboard kept showing numbers, and a clinic made staffing decisions from them. Fix: record the last successful refresh, alert on its age, and display it.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Repository | testable domain, one place for queries | another layer |
| Direct SQL in a service | simple and explicit | scattered access |
| Materialized view | fast reads | staleness, refresh cost |
| Summary table maintained by events | fresher, incremental | more code, rebuild needed |
| Partial results | responsiveness | users must understand gaps |

## 8. Production considerations and common mistakes

- Watch transaction duration and connection pool use.
- Bound fan-out: 100 clinics at once can exhaust the pool or a provider's quota.
- Mistakes: `Promise.all` without limits or deadline; hiding partial results; generic repositories; refreshing too often; retrying the whole fan-out when one piece failed.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Find a place in your code where two writes should be one unit of work.

**Level 2.** Add a concurrency limit of 2 and cancellation to the scatter-gather.

**Level 3.** Replace the view with a summary table updated from the outbox. Make it idempotent and rebuildable.

**Level 4.** Design a monthly report for 2,000 clinics with fan-out, retries, progress and a finishing deadline.

## 10. System design questions

1. When is a partial search result unacceptable?
2. View, cache or read replica for a dashboard?
3. How does scatter-gather change after sharding?

## 11. Interview preparation

For parallel work, state concurrency limit, deadline, partial-result policy and idempotency. For a view, state how stale it may be and how you would know.

## 12. Key takeaways

- The transaction boundary is a design decision.
- Precomputed data has an age.
- Parallel calls amplify the tail.
- Say what is missing.

## References

- [Repository](https://martinfowler.com/eaaCatalog/repository.html) and [Unit of Work](https://martinfowler.com/eaaCatalog/unitOfWork.html)
- [PostgreSQL REFRESH MATERIALIZED VIEW](https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html)
- [Scatter-Gather](https://www.enterpriseintegrationpatterns.com/patterns/messaging/BroadcastAggregate.html)
- Dean and Barroso, "The Tail at Scale", *Communications of the ACM*, 2013

**Source types:** patterns are established catalog entries; view behavior is PostgreSQL-specific; the tail figures assume independent calls; the lab was run; the NestJS code was not.

**Next:** Lesson 89 — Cell-based architecture and blast radius.
