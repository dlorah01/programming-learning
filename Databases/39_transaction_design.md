---
layout: default
title: "Lesson 39 — Transaction Design, Long-Running Transactions and Application Management"
---

# Lesson 39 — Transaction Design, Long-Running Transactions and Application Management

**Module 14 — Transactions and ACID** · Lesson 2 of 2 (closes the module)
**Prerequisites:** [Lesson 29](29_functions_procedures_triggers.md) (procedures, exception blocks), [Lesson 33](33_index_maintenance_bloat.md) (dead tuples, bloat), [Lesson 38](38_transactions_acid.md) (transactions, savepoints, `pg_stat_activity`).
**Next:** Lesson 40 — Anomalies and Isolation Levels (see [roadmap](00_roadmap.md)).

**Scope:** how to **design** transactions in an application: keep them short; what a **long or idle transaction** costs (observed effect on dead-tuple cleanup); the three timeouts (`idle_in_transaction_session_timeout`, `statement_timeout`, `lock_timeout`); **batching** and commit size; **idempotency**; the **outbox pattern**; queue-style workers with `SKIP LOCKED`; per-row error handling and its transaction-id cost; and a **retry** checklist. The *causes* of serialization failures and deadlocks are Lessons 40 and 42; MVCC internals are Lesson 41; vacuum is Lesson 45; connection pooling is Lesson 50.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards; Meridian tables were not modified. Multi-session tests used separate `psql` processes with `pg_sleep`. I make **no timing claims**; where I show WAL bytes, it is one run on small synthetic tables and not a benchmark.

---

## 0. Retrieval warm-up

1. In Lesson 38, which `pg_stat_activity` state marks a session that opened a transaction and is doing nothing?
2. In Lesson 33, why do dead tuples hurt even if no query reads them?
3. In Lesson 38, does `ROLLBACK TO` end the transaction?
4. In Lesson 29, what did a `DO` block with an `EXCEPTION` clause do on error?

## 1. The design rules in one place

1. **A transaction should contain one unit of work, no more.** Do not keep one open while waiting for a user, a network call or a file upload.
2. **Do side effects after commit** (email, HTTP, queue publish), through an outbox (section 7).
3. **Set timeouts** so a mistake cannot hold resources forever (section 3).
4. **Make operations idempotent** so a retry after an unknown outcome is safe (section 6).
5. **Batch large writes** in chunks of bounded size (section 5).
6. **Treat failures as normal**: classify them, retry only what is safe, and keep retries bounded (section 9).

## 2. Long-running and idle transactions

A transaction that holds an old **snapshot** (Lesson 41) prevents PostgreSQL from removing row versions that snapshot might still need. **[PG]** The oldest such snapshot is visible as `backend_xmin` in `pg_stat_activity`.

**Experiment** (1,000-row table; scratch schema):

1. Session A: `BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT count(*) FROM k.t; SELECT pg_sleep(8);` (kept open).
2. Session B: `UPDATE k.t SET v = v + 1;` twice, then `VACUUM k.t;`, then read `pg_stat_all_tables`.

Observed: `n_live_tup = 1000`, **`n_dead_tup = 2000`** after the `VACUUM`: the vacuum could not remove the two dead versions per row while session A's snapshot was open. `pg_stat_activity` showed session A with a non-null `backend_xmin`. After session A committed, `VACUUM k.t` and the same query returned **`n_dead_tup = 0`**.

What I did **not** test: that an *idle in transaction* session at `READ COMMITTED` holds back cleanup (the documentation describes the effect of old snapshots and of open transactions generally; my test used `REPEATABLE READ` with a sleeping statement); the effect on indexes, replication slots or `hot_standby_feedback`; and wraparound. `n_dead_tup` is a statistics estimate, not an exact count.

**Why it matters:** one forgotten session can make every busy table in the database accumulate dead tuples (bloat, Lesson 33) while it sits there. It can also hold row locks taken earlier in the transaction, which blocks other writers (Lesson 42).

**Finding them:**

```sql
SELECT pid, state, xact_start, now() - xact_start AS xact_age,
       backend_xmin, left(query, 60) AS last_query
FROM pg_stat_activity
WHERE state <> 'idle' AND xact_start IS NOT NULL
ORDER BY xact_start;
```

(`xact_start` is the transaction's start; `state = 'idle in transaction'` and a `last_query` that is not the `COMMIT` tell you the application left it open.)

## 3. Timeouts

| Setting | Meaning | Observed |
|---|---|---|
| `idle_in_transaction_session_timeout` | terminate a session that stays `idle in transaction` longer than the limit | with `'1s'`: after a 3-second pause in an open block the server sent `FATAL: terminating connection due to idle-in-transaction timeout`; the client lost its connection and no idle session remained |
| `statement_timeout` | cancel a statement that runs longer than the limit | `ERROR: canceling statement due to statement timeout`; SQLSTATE **57014** |
| `lock_timeout` | cancel a statement that waits longer than the limit **for a lock** | `ERROR: canceling statement due to lock timeout`; SQLSTATE **55P03**; the context line named the tuple it was waiting for |

Details I observed:

- **A timeout inside a block aborts the transaction.** With `statement_timeout = '200ms'` in a block, `SELECT pg_sleep(1)` was cancelled and the next `SELECT 1` failed with `current transaction is aborted, commands ignored until end of transaction block` (Lesson 38).
- **`lock_timeout` left the row untouched.** Session A updated a row and slept; session B with `lock_timeout = '300ms'` tried to update the same row and was cancelled; after A committed, the row held A's value, not B's.
- **`transaction_timeout` does not exist in 16.15**: `SHOW transaction_timeout` gave `unrecognized configuration parameter`. **[PG 17+]** has it: on 18.1, with a limit of 200 ms, two sleeps of 100 ms and 300 ms in one block ended with `FATAL: terminating connection due to transaction timeout`. It closes the **session**, not just the statement. In 16, combine the three above.
- The defaults on this cluster were all **0** (disabled), as `SHOW` reported.

**Scope of a setting** (documented): `SET` lasts for the session, `SET LOCAL` for the transaction (Lesson 38), and `ALTER ROLE ... SET` / `ALTER DATABASE ... SET` give defaults for new sessions. Whether a timeout belongs in the database default or the application is a policy choice; a common design gives interactive and batch roles different values. Connection pools (Lesson 50) can reuse sessions, so a session-level `SET` can leak into the next borrower; `SET LOCAL` does not.

## 4. Savepoints and exception blocks: the transaction-id cost

Lesson 38 noted that subtransactions are not free. Measured here with `txid_current()` differences (the measuring statements themselves use one id):

- A `DO` block looping 100 times, each iteration an `INSERT` wrapped in `BEGIN ... EXCEPTION WHEN unique_violation THEN ... END`: the id counter advanced by **102**, i.e. about **101** for the block (the outer transaction plus **one subtransaction id per iteration that wrote**).
- The same loop with an exception block that **did not write** (`PERFORM 1`): the counter advanced by **1** (just the measuring statement): no ids were consumed.

So an exception block that writes consumes a subtransaction id per execution. I did **not** measure the slowdown the documentation warns about when a backend has **more than 64** subtransactions in one transaction; do not assume a size at which it hurts without measuring on your workload.

**Per-row error handling** worked as intended: inserting ids `1,2,2,3,3,4` with a handler counted `ok=4 bad=2` and left 4 rows. The cleaner alternative when the goal is "skip duplicates" is `INSERT ... ON CONFLICT DO NOTHING`: one statement, no subtransactions.

## 5. Batching and commit size

**The trade-off:** one huge transaction holds locks and a snapshot for a long time, and a failure rolls back everything; one transaction per row pays the commit cost every time. Chunks of bounded size sit between.

Observed (single run each, scratch tables, primary key on each):

| Pattern | WAL written |
|---|---|
| 2,000 single-row `INSERT`s, each committed (a `DO` loop with `COMMIT`) | **340,936 bytes** |
| one `INSERT ... SELECT` of 2,000 rows, one commit | **260,760 bytes** |

Reading this: the row-by-row loop wrote more WAL in this run, plausibly from per-statement and per-commit records. That is **my reading, not something I isolated**: the loop also differs in statement overhead, and I ran each once. Do not turn 340,936 versus 260,760 into a rule; measure your own workload (Lesson 33 shows how to compare WAL with `pg_wal_lsn_diff`).

Also observed: a `DO` block can issue `COMMIT` inside its loop when run at top level (five commits consumed five transaction ids; the measuring statement used the sixth). Such a block is no longer atomic as a whole (Lesson 29).

**Chunking pattern [PG, not run in this lesson]:** repeat until no rows are affected, in separate transactions:

```sql
-- delete old rows in chunks (keyset order, bounded size)
WITH doomed AS (
  SELECT id FROM audit_log
  WHERE created_at < now() - interval '90 days'
  ORDER BY id
  LIMIT 5000
  FOR UPDATE SKIP LOCKED
)
DELETE FROM audit_log a USING doomed d WHERE a.id = d.id;
```

The application loops, committing after each statement, and stops at `DELETE 0`. Choose the chunk size by measurement. For very large retention jobs, partitioning (Lesson 47 and 53) lets you drop whole partitions instead.

## 6. Idempotency

If the client times out, it cannot know whether the server committed. A retry must therefore be safe. **Pattern:** give each logical request a client-generated **idempotency key**, store it under a unique constraint, and insert with `ON CONFLICT DO NOTHING`.

Observed (`idem_key text PRIMARY KEY`):

- First `INSERT ... ON CONFLICT (idem_key) DO NOTHING` inserted the row.
- The identical retry, with `RETURNING`, returned **0 rows** and the count stayed **1**: your code can tell "already done" from "done now" by whether a row comes back.
- A retry with the **same key but a different amount (99)** was also silently ignored; the stored amount stayed **10**. If the same key can arrive with different content, store a hash of the request and compare it, or the second request will be dropped without notice.

Keys must be created by the **client** (or at the edge), not by the database on the retry path, otherwise the retry is a new request.

## 7. The outbox pattern

**Problem:** you want "insert the order **and** publish an event". The event bus is not part of the transaction (Lesson 38): committing then crashing before publishing loses the event; publishing then rolling back sends a false event.

**Pattern:** write the event to an **outbox table in the same transaction**; a separate worker reads committed rows and publishes them, then marks them sent. Publishing is **at least once**, so consumers must be idempotent (section 6).

Observed (scratch tables `ord`, `outbox`):

- A transaction inserting an order and an outbox row, then `ROLLBACK`: **0** orders, **0** outbox rows (they cannot disagree).
- The same transaction committed: **1** order and the outbox rows present.
- The first rolled-back attempt still consumed outbox identity value 1 (a gap, Lesson 28); the committed rows used later values.

**Workers with `FOR UPDATE SKIP LOCKED`** **[PG 9.5+]**: two workers ran
`SELECT id FROM outbox WHERE NOT sent ORDER BY id LIMIT 2 FOR UPDATE SKIP LOCKED` while the first still held its transaction open. The first received ids **2, 3**; the second received **4, 5**, skipping the locked rows instead of waiting. After a worker crashes, its transaction rolls back and its rows become available again, so work is not lost.

Caveats (not run): ordering across workers is no longer strict; a published-but-not-marked row will be published again; and the table needs cleanup (delete or partition sent rows) or it becomes bloat (Lesson 33). `LISTEN/NOTIFY` (Lesson 47) can wake workers but is not a durable queue.

## 8. Application-side management

- **Keep the transaction in one place.** A request handler that begins in one layer, calls several services and commits in another is how transactions end up open across a network call.
- **No user think-time inside a transaction.** For "read, show a form, save", use a version column or a check at save time (Lessons 42 and 43), not a transaction open for minutes.
- **Always end the transaction on every path**: `COMMIT`, `ROLLBACK`, or let a framework's context manager do it. Test the error path. With a pool, a connection returned with an open transaction is the classic cause of `idle in transaction` (Lesson 50).
- **Read-only work**: `BEGIN READ ONLY` states intent and rejects writes (Lesson 38); it does not by itself make a long snapshot harmless (section 2).
- **ORMs**: check whether the ORM opens a transaction per request, whether it swallows an exception inside a transaction (Lesson 38, debugging), and what it does on a failed `COMMIT`.

## 9. Failure and retry checklist

A failed statement in a transaction block means the **whole block** must be redone (or rolled back to a savepoint). Which errors are worth retrying:

| Failure | SQLSTATE | Retry the whole transaction? | Verified here |
|---|---|---|---|
| serialization failure | 40001 | yes, it is designed for retry (Lesson 40) | not run |
| deadlock detected | 40P01 | yes, after a small delay (Lesson 42) | not run |
| lock timeout | 55P03 | usually yes, with backoff, bounded | observed code |
| statement timeout | 57014 | rarely: the same statement is likely to be slow again | observed code |
| unique violation | 23505 | only if you know it is a duplicate request (section 6) | observed in Lesson 38 |
| connection lost mid-transaction | (client error) | **outcome unknown if it happened during `COMMIT`**; use an idempotency key | documented reasoning |

Rules: retry the **entire transaction** from `BEGIN`, not the last statement; bound the number of attempts and add backoff with jitter; never retry a side effect that is outside the transaction unless it is idempotent.

## 10. Meridian applications

- **Place order:** one transaction inserting the `orders` row, its `order_items`, and an outbox event; idempotency key on the order request.
- **Archive old orders:** delete or move in chunks (section 5) with `lock_timeout` set low so the job yields to normal traffic.
- **Reporting on `orders` (200,000 rows):** run on a read-only session with `statement_timeout`; keep it short so it does not hold back cleanup.
- **Slow-query tooling (Lesson 37)** now has a companion: `pg_stat_activity` for open transactions.

## 11. Hands-on

**11.1** Reproduce section 2: hold a `REPEATABLE READ` snapshot, update twice, vacuum, compare `n_dead_tup` before and after the holder ends.
**11.2** Set `idle_in_transaction_session_timeout = '1s'`, pause inside a block and observe the error.
**11.3** Trigger `statement_timeout` and `lock_timeout` and record the SQLSTATE of each (`\set VERBOSITY verbose`).
**11.4** Show that a timeout inside a block aborts it.
**11.5** Measure transaction-id use of 100 exception blocks with and without a write.
**11.6** Compare WAL for 2,000 committed single inserts and one 2,000-row insert; repeat three times and report the spread.
**11.7** Build the idempotency table and test a retry with a different payload.
**11.8** Build the outbox, roll back and commit, then run two `SKIP LOCKED` workers.

## 12. Incorrect examples

```sql
-- 1. Transaction open across a remote call
BEGIN;
UPDATE orders SET status = 'paid' WHERE id = 42;
-- call payment API here (seconds? minutes?)
COMMIT;
```
Holds the row lock and a snapshot for the whole call. Commit first or use an outbox.

```sql
-- 2. Retry the failed statement only
BEGIN; UPDATE ...; UPDATE ...(fails 40001);  -- retry only the second
```
The whole transaction is aborted; redo it from `BEGIN`.

```sql
-- 3. "Idempotency" generated on the server side
INSERT INTO pay(idem_key, ...) VALUES (gen_random_uuid(), ...);
```
Each retry gets a new key, so nothing is deduplicated.

```sql
-- 4. Savepoint per row on millions of rows
-- (loop) SAVEPOINT s; INSERT ...; RELEASE s;
```
Uses a subtransaction id per row (section 4); prefer `ON CONFLICT` or validate first.

```sql
-- 5. One DELETE of 50 million rows in one transaction
DELETE FROM audit_log WHERE created_at < '2024-01-01';
```
Long lock/snapshot, large WAL, and a failure rolls back everything. Chunk it or partition.

## 13. Common misconceptions

- "Only writes matter for long transactions": a long **read-only** snapshot can still hold back cleanup (observed with `REPEATABLE READ`).
- "`statement_timeout` limits the transaction": it limits each **statement**.
- "A retry is safe because the first attempt failed": after a lost connection at `COMMIT` the first attempt may have succeeded.
- "`ON CONFLICT DO NOTHING` means the data matches": it only means a row with that key exists.
- "The outbox gives exactly-once delivery": it gives at-least-once; consumers deduplicate.

## 14. Performance and security implications

- Dead-tuple buildup from old snapshots affects every table touched by writers (observed on one table; extrapolation is a risk, not a measurement).
- Timeouts are a **safety net**, not a fix; set them and also fix the cause.
- Idempotency keys are a security concern if guessable or reused across users: scope them to the caller.
- `pg_terminate_backend` (Lesson 38) needs privileges; restrict who has it (Lesson 48).
- Logging queries that hold transactions open (via `log_min_duration_statement`, Lesson 37) can capture sensitive parameters; check your logging policy.

## 15. Connections

- Lesson 28 (sequence gaps) · Lesson 29 (procedures that commit, exception blocks) · Lesson 33 (dead tuples, bloat) · Lesson 37 (slow-query tooling) · Lesson 38 (transactions, savepoints) · Lesson 40 (isolation, serialization failures) · Lesson 41 (snapshots) · Lesson 42 (locks, deadlocks) · Lesson 43 (optimistic vs pessimistic patterns) · Lesson 45 (vacuum) · Lesson 47 (`LISTEN`/`NOTIFY`, partitioning) · Lesson 50 (pooling) · Lesson 52 (migrations and `lock_timeout`).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name three things a transaction should not wait for while open.
- **B2.** What is the difference between `statement_timeout` and `lock_timeout`?
- **B3.** What does `idle_in_transaction_session_timeout` do to the client?

**Predict the output**
- **P1.** With `statement_timeout = '200ms'` inside a block, `SELECT pg_sleep(1); SELECT 1; COMMIT;` What happens at each step?
- **P2.** Insert key `'abc'` twice with `ON CONFLICT DO NOTHING RETURNING`. How many rows does the second return?
- **P3.** An exception block that writes runs 50 times in one transaction. Roughly how many ids does it use compared with one that never writes?

**Query correction**
- **Q1.** The worker `SELECT ... WHERE NOT sent LIMIT 10 FOR UPDATE` makes two workers wait on each other. Fix it.
- **Q2.** `INSERT INTO pay VALUES (gen_random_uuid(), ...)` is meant to be idempotent. Fix it.
- **Q3.** `DELETE FROM audit_log WHERE created_at < '2024-01-01'` locks and logs too much. Rewrite it for chunks.

**Intermediate (lab)**
- **I1.** Reproduce section 2 and report `n_dead_tup` before and after.
- **I2.** Build the outbox on a scratch schema and prove that a rollback leaves neither row.
- **I3.** Compare WAL bytes for 2,000 single commits versus one statement, three runs each.

**Advanced**
- **A1.** Design an `order_placed` flow where the API call may time out, the client retries, and a worker publishes an event; list where duplicates can occur and how each is absorbed.
- **A2.** Propose timeout settings for an interactive web role, a batch role and a migration role, and justify each.

**Debugging**
- **D1.** After a deployment, `pg_stat_activity` shows many `idle in transaction` sessions from the web tier, and table bloat grows. List your first three checks.
- **D2.** A job that "retries on any error" doubles the charge on a payment. Explain.

**Interview**
- **V1.** Why can a transaction that only reads hurt a busy database?
- **V2.** How do you make "update the database and send a message" reliable?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** User input, network calls to other services, long computations or file transfers.
**B2.** `statement_timeout` limits a statement's total running time; `lock_timeout` limits waiting for a lock.
**B3.** The server terminates the session with a `FATAL`; the client sees a lost connection (observed).
**P1.** `pg_sleep` is cancelled (SQLSTATE 57014); `SELECT 1` fails with `current transaction is aborted`; `COMMIT` rolls back (observed pattern).
**P2.** Zero rows on the second (observed).
**P3.** About 50 ids (one per writing iteration) versus none for the non-writing one (observed with 100).
**Q1.** Add `SKIP LOCKED` and an `ORDER BY` for a deterministic order.
**Q2.** Take the key from the client request, not `gen_random_uuid()` on the retry path.
**Q3.** Chunked delete with `LIMIT` in a subquery (section 5), committed per chunk, until `DELETE 0`.
**I1.** Expect the same pattern as observed (high after the vacuum while the holder is open, then low); your numbers will differ.
**I2.** See section 7.
**I3.** Expect variation between runs; report all three and do not claim a rule from one.
**A1.** Duplicates can arise from the client retry (idempotency key), from publishing (consumer deduplication) and from a worker crash after publishing but before marking sent (at-least-once).
**A2.** Interactive: short `statement_timeout`, short `idle_in_transaction_session_timeout`, low `lock_timeout`. Batch: longer statement timeout, still an idle timeout. Migration: low `lock_timeout` with retries (Lesson 52). These are policy suggestions, not measurements.
**D1.** Find the code path that leaves transactions open (pool returning connections with open transactions, exception swallowed, remote call inside a transaction); look at `xact_start` ages and `last_query`; temporarily set `idle_in_transaction_session_timeout` for the role.
**D2.** The first attempt may have succeeded; retrying without an idempotency key repeats the side effect.
**V1.** Its snapshot holds back cleanup of dead rows (observed `n_dead_tup` stayed 2,000 until the holder ended).
**V2.** Outbox in the same transaction, a worker that publishes at least once, idempotent consumers.

</details>

## 17. Interview preparation

**Q1. "What is wrong with a long-running transaction?"** Locks held, old snapshot blocks cleanup, larger rollback; observed dead tuples not removed. *Evaluates:* operations awareness.
**Q2. "What timeouts would you set?"** `statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`; newer versions add a transaction timeout. *Evaluates:* defence in depth.
**Q3. "How do you make a retry safe?"** Idempotency key under a unique constraint. *Evaluates:* distributed-systems thinking.
**Q4. "What is the outbox pattern?"** Event written in the same transaction, published afterwards; at-least-once. *Evaluates:* design.
**Q5. "How do you delete a huge number of rows?"** Chunks, or drop partitions. *Evaluates:* production judgement.
**Q6. "Which errors do you retry?"** Serialization failure and deadlock; bounded, with backoff, whole transaction. *Evaluates:* error classification.
**Q7. "What does a savepoint cost?"** A subtransaction id when it writes; documented slowdown beyond 64 per transaction (not measured here). *Evaluates:* depth.

## 18. Practical challenge

On a **scratch schema** (not Meridian's tables), build an **idempotent order intake with an outbox**:

1. Tables `orders_in(idem_key text PRIMARY KEY, customer_id int, total numeric, created_at timestamptz DEFAULT now())` and `outbox(id bigint identity, payload jsonb, sent boolean DEFAULT false)`.
2. A function or procedure `place_order(idem_key, customer_id, total)` that inserts the order and the outbox row in **one transaction** and returns whether the request was new or a duplicate.
3. A worker query using `FOR UPDATE SKIP LOCKED` that claims up to 10 unsent rows and marks them sent; show two sessions claiming disjoint rows.
4. A retry test: call `place_order` twice with the same key (same payload) and once with the same key and a **different** total; define and implement your policy for the third case.
5. Set `lock_timeout` and `idle_in_transaction_session_timeout` on a role used by the worker and show each firing.
6. A cleanup job that removes sent outbox rows in chunks.
7. A note on what is **at-least-once** in your design and where a duplicate could still reach a consumer.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each building block separately on small scratch tables: long snapshot versus vacuum, the three timeouts, an idempotent insert with a repeated and a conflicting payload, the order-plus-outbox rollback and commit, two `SKIP LOCKED` readers, per-iteration exception blocks and their id use, commit-in-loop. **Not run:** the `place_order` routine, the payload-compare policy, the chunked outbox cleanup, role-level timeouts, and the combined test script. A good answer: (2) `INSERT ... ON CONFLICT DO NOTHING RETURNING` then, only if a row came back, the outbox insert, all inside the function; (4) for the differing total either compare against the stored row and raise a specific error, or return the stored result; say which you chose and why; (3) `UPDATE outbox SET sent = true WHERE id IN (SELECT id ... LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING ...`, committed only **after** publishing, which is what makes delivery at-least-once; (7) a crash after publish and before commit republishes, so consumers must deduplicate.

</details>

## 19. Key takeaways

- One unit of work per transaction; no waiting on people or the network inside it.
- A held snapshot kept **2,000 dead tuples** in place through a `VACUUM`; after the holder ended, **0** (observed on one table).
- Timeouts: idle-in-transaction terminates the session; statement timeout is SQLSTATE 57014; lock timeout is 55P03; a timeout inside a block aborts it; `transaction_timeout` is not in 16.15.
- A writing exception block used about one subtransaction id per iteration (101 for 100); a non-writing one used none.
- Batch in bounded chunks; the WAL difference I saw (340,936 vs 260,760 bytes) is a single unrepeated run, not a rule.
- Idempotency keys come from the client; `ON CONFLICT DO NOTHING` ignores a changed payload silently.
- Outbox: the order and the event commit or roll back together; `SKIP LOCKED` gave two workers disjoint rows (2, 3 and 4, 5).
- Retry the whole transaction for 40001 and 40P01 only, bounded, with backoff.

## 20. References

- Routine database settings, client connection defaults (`statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`): <https://www.postgresql.org/docs/current/runtime-config-client.html>
- Routine vacuuming and the effect of old snapshots: <https://www.postgresql.org/docs/current/routine-vacuuming.html>
- `pg_stat_activity` (`backend_xmin`, `xact_start`, `state`): <https://www.postgresql.org/docs/current/monitoring-stats.html>
- `INSERT ... ON CONFLICT`: <https://www.postgresql.org/docs/current/sql-insert.html>
- `SELECT ... FOR UPDATE SKIP LOCKED` (the locking clause): <https://www.postgresql.org/docs/current/sql-select.html>
- PL/pgSQL error trapping and transaction control: <https://www.postgresql.org/docs/current/plpgsql-control-structures.html>
- Error codes (SQLSTATE class 40, 55P03, 57014): <https://www.postgresql.org/docs/current/errcodes-appendix.html>
- Explicit locking and deadlocks: <https://www.postgresql.org/docs/current/explicit-locking.html>
