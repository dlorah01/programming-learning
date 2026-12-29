---
layout: default
title: "Lesson 27 — ACID, isolation levels, MVCC and locking"
---
# Lesson 27 — ACID, isolation levels, MVCC and locking

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 26](26_storage_engines_indexes_queries.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lessons 9 and 26 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. What is a race condition?
<details markdown="1"><summary>Answer</summary>A result that depends on the timing of concurrent operations (Lesson 9).</details>

{:start="2"}
2. What does the write-ahead log protect?
<details markdown="1"><summary>Answer</summary>Committed changes after a crash, once the log is durably flushed (Lessons 8 and 26).</details>

{:start="3"}
3. Why did the idempotency claim in Lesson 21 use a unique constraint?
<details markdown="1"><summary>Answer</summary>So the database decides the winner atomically instead of a check followed by an insert.</details>

## Learning objectives

- State what each ACID letter does and does not promise.
- Recognize lost updates and write skew.
- Choose between atomic statements, locks, constraints and isolation levels.
- Retry correctly.

## 1. Context

Code that is correct with one user can corrupt data with two. These bugs rarely appear in tests and are hard to reconstruct afterwards.

## 2. Intuition

Two receptionists look at the same paper calendar, each decides something based on what they saw, and both write. Each decision was reasonable; together they are wrong.

## 3. ACID

| Property | Promise | Not promised |
|---|---|---|
| Atomicity | All statements commit or none | Undoing an email already sent |
| Consistency | Declared constraints hold at commit | Rules you never declared |
| Isolation | Concurrent transactions interfere only as the level allows | Full serial behavior by default |
| Durability | Committed data survives a crash, per configuration | Surviving loss of the only disk or a bad `DELETE` |

The C in ACID is not the C in CAP.

## 4. MVCC

PostgreSQL keeps **multiple row versions**. A reader sees the versions visible to its snapshot, so plain reads do not block writes and writes do not block plain reads. Old versions are removed later by **vacuum**. A long-running transaction keeps them alive and causes bloat.

```mermaid
sequenceDiagram
  participant A
  participant DB
  participant B
  A->>DB: read count (snapshot)
  B->>DB: read count (snapshot)
  A->>DB: take Ana off call
  B->>DB: take Luis off call
  A->>DB: COMMIT
  B->>DB: COMMIT
  Note over DB: nobody on call
```

## 5. Isolation levels in PostgreSQL

| Level | Snapshot | Still possible |
|---|---|---|
| Read committed (default) | Per statement | Non-repeatable reads, lost update through read-then-write |
| Repeatable read | Per transaction | Write skew; conflicting updates abort |
| Serializable | Per transaction, plus dependency checks | Outcomes match some serial order; some transactions abort |

PostgreSQL treats a request for read uncommitted as read committed. **Names are not portable:** other databases give different guarantees under the same level name.

## 6. Experiment

Two connections with a controlled interleaving. A clinic has 10 prepaid SMS credits and two bookings each use one.

```js
import pg from 'pg';
const cfg = { host: process.env.PGHOST, port: 5527, user: 'postgres', database: 'postgres' };
const [a, b] = [new pg.Client(cfg), new pg.Client(cfg)];
await a.connect(); await b.connect();
const one = async (c, sql) => Object.values((await c.query(sql)).rows[0])[0];
const attempt = (p) => p.then(() => 'ok', (e) => e.code);

await a.query(`CREATE TABLE credits (id int PRIMARY KEY, n int);
  CREATE TABLE on_call (doctor text PRIMARY KEY, active boolean)`);

async function lostUpdate(lock) {
  await a.query('TRUNCATE credits; INSERT INTO credits VALUES (1, 10)');
  await a.query('BEGIN'); await b.query('BEGIN');
  const x = await one(a, `SELECT n FROM credits WHERE id = 1 ${lock}`);
  const readB = one(b, `SELECT n FROM credits WHERE id = 1 ${lock}`); // waits if locked
  await a.query(`UPDATE credits SET n = ${x - 1} WHERE id = 1`);
  await a.query('COMMIT');
  const y = await readB;
  await b.query(`UPDATE credits SET n = ${y - 1} WHERE id = 1`);
  await b.query('COMMIT');
  console.log(`read-modify-write ${lock || 'no lock'}: n = ${await one(a, 'SELECT n FROM credits')}`);
}

async function atomicUpdate() {
  await a.query('TRUNCATE credits; INSERT INTO credits VALUES (1, 10)');
  await a.query('BEGIN'); await b.query('BEGIN');
  await a.query('UPDATE credits SET n = n - 1 WHERE id = 1 AND n > 0');
  const second = b.query('UPDATE credits SET n = n - 1 WHERE id = 1 AND n > 0');
  await a.query('COMMIT'); await second; await b.query('COMMIT');
  console.log(`atomic update: n = ${await one(a, 'SELECT n FROM credits')}`);
}

// Rule: at least one doctor stays on call.
async function writeSkew(level) {
  await a.query(`TRUNCATE on_call; INSERT INTO on_call VALUES ('ana', true), ('luis', true)`);
  await a.query(`BEGIN ISOLATION LEVEL ${level}`); await b.query(`BEGIN ISOLATION LEVEL ${level}`);
  const count = 'SELECT count(*)::int FROM on_call WHERE active';
  const seenA = await one(a, count), seenB = await one(b, count);
  if (seenA > 1) await a.query(`UPDATE on_call SET active = false WHERE doctor = 'ana'`);
  if (seenB > 1) await b.query(`UPDATE on_call SET active = false WHERE doctor = 'luis'`);
  const ra = await attempt(a.query('COMMIT'));
  const rb = await attempt(b.query('COMMIT'));
  await b.query('ROLLBACK');
  console.log(`${level}: A ${ra}, B ${rb}, on call = ${await one(a, count)}`);
}

await lostUpdate(''); await lostUpdate('FOR UPDATE'); await atomicUpdate();
await writeSkew('REPEATABLE READ'); await writeSkew('SERIALIZABLE');
await a.end(); await b.end();
```

**Run** on PostgreSQL 16:

| Case | Result | Correct? |
|---|---|---|
| Read, compute, write | n = 9 | **No**, one update lost |
| `SELECT ... FOR UPDATE` | n = 8 | Yes, second reader waited |
| `SET n = n - 1 WHERE n > 0` | n = 8 | Yes |
| On-call rule, repeatable read | 0 doctors | **No**, write skew |
| On-call rule, serializable | B got `40001`, 1 doctor | Yes |

## 7. Choosing a protection

```mermaid
flowchart TB
  Q1{"Can a constraint express the rule?"} -->|yes| C["Unique, check, exclusion"]
  Q1 -->|no| Q2{"One row, computable in SQL?"}
  Q2 -->|yes| At["Atomic conditional UPDATE"]
  Q2 -->|no| Q3{"Can you lock what the decision depends on?"}
  Q3 -->|yes| L["SELECT FOR UPDATE, or lock a parent row"]
  Q3 -->|no| S["SERIALIZABLE with retry"]
```

**Optimistic** control checks a version at write time (`WHERE id = $1 AND version = $2`); good when conflicts are rare and when the user thinks for minutes. **Pessimistic** locking makes others wait; good when conflicts are likely and the work is short.

`FOR UPDATE` locks existing rows. It cannot lock a row that does not exist yet, so "no booking found, so insert" needs a constraint, a parent lock or serializable. `SKIP LOCKED` lets several workers take different jobs.

## 8. Retrying

```ts
import type { Pool, PoolClient } from 'pg';

const RETRYABLE = new Set(['40001', '40P01']); // serialization failure, deadlock

export async function serializable<T>(pool: Pool, work: (tx: PoolClient) => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const tx = await pool.connect();
    try {
      await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const result = await work(tx); // database work only: it may run more than once
      await tx.query('COMMIT');
      return result;
    } catch (error) {
      await tx.query('ROLLBACK').catch(() => {});
      if (attempt >= attempts || !RETRYABLE.has((error as { code?: string }).code ?? '')) throw error;
    } finally {
      tx.release();
    }
    await new Promise((r) => setTimeout(r, Math.random() * 20 * 2 ** attempt));
  }
}
```

Retry the **whole** transaction, including reads and decisions. Keep external effects outside, or record them in an outbox. Bound attempts and add jitter. If a `COMMIT` fails because the connection dropped, the outcome is **unknown**: use idempotency (Lesson 21).

## 9. Deadlocks and waiting

PostgreSQL detects deadlocks and aborts one transaction (`40P01`). Reduce them by locking in a consistent order and keeping transactions short. Set `lock_timeout`, `statement_timeout` and `idle_in_transaction_session_timeout` to values you choose.

**Never wait for a network call or a person while holding a transaction.**

## 10. Quantitative example

**Assumption:** all bookings for a clinic lock one counter row, and the transaction holds it for 5 ms. That row can serve at most about **200 transactions/s**, whatever the server size. If the transaction includes a 300 ms SMS call, about **3/s**. Lock duration sets throughput for contended data.

## 11. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Read committed | Few aborts | You handle races |
| Serializable | Simpler reasoning | Aborts, retries, more overhead under contention |
| Row locks | Explicit, predictable | Waiting and deadlocks |
| Version column | No held locks | Conflicts surface to users |
| Constraint | Strongest and simplest | Limited expressiveness |

## 12. Failure scenarios

**A. Balance goes wrong under load only.** Read-modify-write. *Fix:* atomic update.

**B. Connections stuck "idle in transaction".** Missing rollback or slow external call. *Fix:* `finally`, timeouts.

**C. Table grows though row count is stable.** Vacuum blocked by an old transaction. *Fix:* find and end it.

**D. Serializable protects nothing.** One code path writes at a lower level. *Fix:* all participants must use it.

## 13. Production considerations

- Monitor lock waits, deadlocks, serialization failures and oldest transaction age.
- Pass the transaction client through repositories; a query on the pool runs outside the transaction.
- With Supabase client libraries, separate calls are separate transactions; put multi-step invariants in a database function or a direct connection.

## 14. Common mistakes

1. "It is in a transaction, so it is safe."
2. Retrying only the last statement.
3. Catching an error and continuing in an aborted transaction.
4. Sending side effects before commit.
5. Testing concurrency sequentially.

## 15. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. For each, pick a protection: unique username; stock that cannot go negative; at most 3 active bookings per patient.

**Level 2**
2. Run the script. Fix write skew a second way, without serializable.
3. Write a test that runs 50 concurrent bookings for the "3 active" rule.

**Level 3**
4. `40001` errors rise to 20% after a launch. What do you examine and change?

**Level 4**
5. Write a concurrency policy for the booking system: invariant, mechanism, test and metric for each.

## 16. System design questions

1. Design seat reservation with a 10-minute payment window.
2. Move money between accounts in two different databases. Which guarantee disappears?

## 17. Interview preparation

**"Explain isolation levels."** Use anomalies and examples, and say which database you mean.

**"Optimistic or pessimistic?"** Contention, duration and cost of a retry.

## 18. Key takeaways

- Atomic does not mean isolated.
- Prefer constraints and single statements.
- Know your database's actual guarantees.
- Retries need whole, side-effect-free transactions.
- Keep locks short.

## References

- PostgreSQL, Transaction Isolation: https://www.postgresql.org/docs/current/transaction-iso.html
- PostgreSQL, Explicit Locking: https://www.postgresql.org/docs/current/explicit-locking.html
- PostgreSQL, Routine Vacuuming: https://www.postgresql.org/docs/current/routine-vacuuming.html
- Berenson et al., "A Critique of ANSI SQL Isolation Levels" (1995): https://doi.org/10.1145/223784.223785
- Martin Kleppmann, Hermitage isolation tests: https://github.com/ept/hermitage

**Source types:** isolation theory is research and standard; behavior described is PostgreSQL-specific. Results come from one sandbox. Section 10 uses assumptions.

**Next:** Lesson 28 — Replication, read replicas, failover, backup and recovery.
