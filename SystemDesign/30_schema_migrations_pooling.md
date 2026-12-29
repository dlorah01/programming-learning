---
layout: default
title: "Lesson 30 — Schema evolution, zero-downtime migrations and pooling"
---
# Lesson 30 — Schema evolution, zero-downtime migrations and pooling

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 29](29_partitioning_sharding_distributed.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lesson 27 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What are the steps of expand, migrate, contract?
<details markdown="1"><summary>Answer</summary>Add the new form, move users to it while measuring, then remove the old one (Lesson 21).</details>

{:start="2"}
2. Why is a long transaction harmful in PostgreSQL?
<details markdown="1"><summary>Answer</summary>It can hold locks and keeps old row versions from being vacuumed (Lesson 27).</details>

{:start="3"}
3. Why can adding app instances hurt a database?
<details markdown="1"><summary>Answer</summary>Their pools add up to more connections and concurrent work than it handles well (Lessons 10 and 14).</details>

## Learning objectives

- Change a live schema while old and new code run together.
- Predict and limit migration locking.
- Backfill safely.
- Size connection pools and understand transaction pooling.

## 1. Context

During a rolling deploy two application versions use one database. A migration must satisfy **both**, and must not freeze the table.

## 2. Intuition

You replace a bridge while traffic crosses: build the new lane, move cars over, then remove the old lane.

```mermaid
flowchart LR
  E["1 Expand: add column"] --> W["2 Deploy: write both"]
  W --> B["3 Backfill in batches"]
  B --> R["4 Deploy: read new"]
  R --> S["5 Deploy: stop writing old"]
  S --> C["6 Contract: drop old"]
```

Roll back stays possible until step 6. A column rename done in one step breaks whichever version is not expecting it.

## 3. Locks: the queue problem

Many `ALTER TABLE` forms need a strong lock. If one waits behind a long transaction, **later queries queue behind the waiting `ALTER`**, even plain reads.

```js
import pg from 'pg';
const cfg = { host: process.env.PGHOST, port: 5530, user: 'postgres', database: 'postgres' };
const client = async () => { const c = new pg.Client(cfg); await c.connect(); return c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [report, ddl, user] = [await client(), await client(), await client()];
await report.query('CREATE TABLE IF NOT EXISTS t (id int); INSERT INTO t VALUES (1)');

async function run(lockTimeout) {
  await report.query('BEGIN; SELECT * FROM t');           // long transaction holding a weak lock
  await ddl.query(`SET lock_timeout = '${lockTimeout}'`);
  const alter = ddl.query('ALTER TABLE t ADD COLUMN IF NOT EXISTS c int').then(() => 'applied', (e) => e.code);
  await sleep(200);
  const t0 = Date.now();
  const read = user.query('SELECT count(*) FROM t').then(() => Date.now() - t0); // ordinary read
  await sleep(3000);
  await report.query('COMMIT');
  console.log(`lock_timeout=${lockTimeout}: read waited ${await read} ms, ALTER ${await alter}`);
}
await run('0');
await ddl.query('ALTER TABLE t DROP COLUMN c');
await run('500ms');
for (const c of [report, ddl, user]) await c.end();
```

**Run** on PostgreSQL 16:

| Setting | Ordinary read waited | ALTER |
|---|---|---|
| no lock timeout | 3007 ms (until the old transaction ended) | applied |
| `lock_timeout = 500ms` | 301 ms (it started 200 ms after the ALTER) | failed, `55P03` |

So set a short `lock_timeout` on migrations and retry later. A fast statement can still cause an outage if it waits.

## 4. A staged migration

```sql
SET lock_timeout = '2s';
-- 1. Expand: nullable column, no rewrite
ALTER TABLE appointments ADD COLUMN patient_ref text;
-- 2. Deploy code that writes both (not shown).
-- 3. Backfill in small transactions
CREATE PROCEDURE backfill(batch int) LANGUAGE plpgsql AS $$
DECLARE last bigint := 0; top bigint;
BEGIN
  SELECT coalesce(max(id), 0) INTO top FROM appointments;
  WHILE last < top LOOP
    UPDATE appointments SET patient_ref = 'p-' || patient_id
     WHERE id > last AND id <= last + batch AND patient_ref IS NULL;
    last := last + batch;
    COMMIT;
  END LOOP;
END $$;
CALL backfill(10000);
-- 4. Enforce without a long exclusive scan
ALTER TABLE appointments ADD CONSTRAINT patient_ref_present CHECK (patient_ref IS NOT NULL) NOT VALID;
ALTER TABLE appointments VALIDATE CONSTRAINT patient_ref_present;
ALTER TABLE appointments ALTER COLUMN patient_ref SET NOT NULL;
ALTER TABLE appointments DROP CONSTRAINT patient_ref_present;
-- 5. Index without blocking writes (outside a transaction)
CREATE INDEX CONCURRENTLY appointments_patient_ref ON appointments (patient_ref);
```

**Verified** on 200,000 rows: every step succeeded and no row was left null.

Why this shape:

- A nullable column without a default changes metadata only. Since PostgreSQL 11 a constant default also avoids a rewrite; a volatile one does not.
- Small batches keep row locks and each transaction short. Pause between batches if replica lag grows.
- `NOT VALID` enforces new writes immediately; `VALIDATE` checks old rows under a weaker lock. The validated constraint lets `SET NOT NULL` skip the scan.
- `CREATE INDEX CONCURRENTLY` cannot run in a transaction block; a failed run can leave an invalid index to drop.

Migration tools often wrap a file in one transaction. Check yours: it breaks steps 3 and 5 and holds locks until the end. Start a backfill only after every writer populates the new column.

## 5. Connection pooling

Each PostgreSQL connection is a server process with memory. More active connections than the server can run efficiently adds contention.

```mermaid
flowchart LR
  A1["App instance, pool 10"] --> P["External pooler"]
  A2["App instance, pool 10"] --> P
  An["Many serverless functions"] --> P
  P -->|fewer server connections| DB[(PostgreSQL)]
```

| Mode | Server connection held for | Compatibility |
|---|---|---|
| Session | The client's whole session | Highest, little multiplexing |
| Transaction | One transaction | Session state breaks |
| Statement | One statement | No multi-statement transactions |

With PgBouncer in transaction mode, `SET`, `LISTEN` and session advisory locks are among the unsupported features. Protocol-level prepared statements work only when `max_prepared_statements` is above zero. Use `SET LOCAL` or `set_config(..., true)` inside a transaction, as in Lesson 23. Migrations that need session state should connect directly. Managed poolers have their own rules.

## 6. Quantitative example

**Assumption:** 580 requests/s at peak, each holding a connection for 8 ms. Little's law: 580 × 0.008 = **4.6** busy connections on average. A total of 20–30 leaves room for bursts.

If queries slow to 200 ms: 580 × 0.2 = **116**. A bigger pool mostly moves the queue into the database. Fix hold time and set a short acquire timeout.

Also count: 10 instances × pool 20 = 200 possible connections, and a rolling deploy briefly adds more.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Staged migration | No downtime, reversible | Several deploys, temporary dual code |
| Maintenance window | Simple | Downtime |
| Dual writes in app | Explicit | Easy to miss a writer |
| Database trigger sync | Catches all writers | Hidden logic, write cost |
| Transaction pooling | Many clients, few connections | Feature restrictions |

## 8. Failure scenarios

**A. API freezes during a "tiny" migration.** Lock queue. *Fix:* `lock_timeout`, check for long transactions.

**B. Old pods error after deploy.** Column dropped too early. *Fix:* contract in a later release.

**C. Backfill causes lag and bloat.** One huge update. *Fix:* batches with pacing.

**D. Intermittent "prepared statement does not exist" or wrong tenant setting.** Session features behind a transaction pooler. *Fix:* configure or remove them.

**E. Rollback impossible.** New code wrote data the old cannot read. *Fix:* keep both forms valid until commit to the change.

## 9. Production considerations

- Review generated SQL from ORMs before running it.
- Test on a production-sized copy, with sensitive data protected.
- Run migrations as one controlled deploy step, not from every instance at startup.
- Watch lock waits, replica lag and pool wait time during the change.

## 10. Common mistakes

1. Renaming in place.
2. Schema and code change as one inseparable deploy.
3. No lock timeout.
4. Assuming a down migration restores dropped data.
5. Raising pool size to cure slow queries.

## 11. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify as safe, risky or breaking: add nullable column; rename column; add `NOT NULL` with no default; drop unused index.

**Level 2**
2. Run the migration while a script inserts continuously. Record errors and latency.
3. Put PgBouncer in transaction mode in Docker and reproduce a session-state bug.

**Level 3**
4. Plan splitting `name` into `given_name` and `family_name` on 50 million rows with three services reading it.

**Level 4**
5. Write your team's migration policy with automated checks in CI.

## 12. System design questions

1. Change a primary key from `int` to `bigint` without downtime.
2. Apply one migration across 40 shards. How do you handle partial failure?

## 13. Interview preparation

**"How do you do zero-downtime migrations?"** Compatibility across versions, expand/contract, lock control, batched backfill, verification, rollback point.

**"How large should a pool be?"** Start from Little's law and database capacity, then load test.

## 14. Key takeaways

- Two code versions share one schema.
- A waiting lock blocks others.
- Backfill in small steps.
- Contract last.
- Pools limit concurrency; they do not create capacity.

## References

- PostgreSQL, ALTER TABLE: https://www.postgresql.org/docs/current/sql-altertable.html
- PostgreSQL, Explicit Locking: https://www.postgresql.org/docs/current/explicit-locking.html
- PostgreSQL, CREATE INDEX (concurrently): https://www.postgresql.org/docs/current/sql-createindex.html
- PgBouncer features: https://www.pgbouncer.org/features.html
- Martin Fowler, Parallel Change: https://martinfowler.com/bliki/ParallelChange.html

**Source types:** expand/contract is a convention; lock and pooler behavior is product-specific. Lock and migration results come from one sandbox; PgBouncer behavior is from its documentation and was not run here. Section 6 uses assumptions.

**Next:** Lesson 31 — Multi-tenant data models: a first look.
