---
layout: default
title: "Lesson 42 — Locks, SELECT FOR UPDATE/SHARE, Deadlocks and Contention"
---

# Lesson 42 — Locks, SELECT FOR UPDATE/SHARE, Deadlocks and Contention

**Module 15 — Concurrency** · Lesson 3 of 4
**Prerequisites:** [Lesson 23](23_constraints_keys_referential_actions.md) (foreign keys), [Lesson 39](39_transaction_design.md) (timeouts, retries), [Lesson 40](40_anomalies_isolation_levels.md) (isolation, lost update), [Lesson 41](41_mvcc_internals.md) (row locks live in `xmax`).
**Next:** Lesson 43 — Optimistic vs Pessimistic Concurrency Patterns; Vacuum and Visibility (see [roadmap](00_roadmap.md)).

**Scope:** **table-level** lock modes and which statements take them; **row-level** lock modes (`FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE`, `FOR KEY SHARE`) with an observed conflict matrix; how **foreign keys** lock parent rows; **`NOWAIT`, `SKIP LOCKED`, `lock_timeout`**; seeing who blocks whom (`pg_locks`, `pg_blocking_pids`); **deadlocks** and how to avoid them; the **lock queue** effect behind a pending `ALTER TABLE`; and contention. **Advisory locks** are Lesson 47; **patterns that avoid holding locks** are Lesson 43; **migration safety** is Lesson 52.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema `k` that I dropped afterwards (Meridian tables were not touched). Tables: `k.p(id pk, name, n)` with 2 rows and `k.c(id pk, p_id references k.p, note)`. Multi-session tests used separate `psql` processes with `pg_sleep`. Timing-sensitive "blocked / not blocked" results used `lock_timeout` of 300 ms or `NOWAIT` as the probe; each was run once (details in section 4.2 about one test I repeated). Process ids and transaction ids will differ on your machine. I make no performance claims.

---

## 0. Retrieval warm-up

1. In Lesson 41, where is a row lock stored?
2. In Lesson 39, what is the SQLSTATE of a `lock_timeout` cancellation?
3. In Lesson 40, what did `FOR UPDATE` do at `READ COMMITTED` after the other transaction committed?
4. Predict: two transactions update the same two rows in opposite orders. What happens? (Answer in 6.)

## 1. Two kinds of locks you meet

- **Table-level locks** (8 modes): taken by every statement on every table it touches, mostly invisible because they rarely conflict.
- **Row-level locks** (4 modes): taken on individual rows by `UPDATE`, `DELETE` and the `SELECT ... FOR ...` clauses; stored in the row's `xmax` (Lesson 41), which is why they cost no memory per row.

Plain `SELECT` takes **no row locks** (MVCC). Locks are released at the **end of the transaction** (commit or rollback), not at the end of the statement. (Rolling back to a savepoint releases the locks acquired after it; I did not test that.)

## 2. Table-level locks

Observed with `pg_locks` for the current backend (`relation = 'k.p'::regclass`):

| Statement | Table lock mode on `k.p` |
|---|---|
| `SELECT * FROM k.p` | `AccessShareLock` |
| `UPDATE k.p ...` | `RowExclusiveLock` |
| `SELECT * FROM k.p FOR UPDATE` | `RowShareLock` |
| `CREATE INDEX ON k.p (n)` (not concurrently) | `ShareLock` |
| `ALTER TABLE k.p ADD COLUMN z int` | `AccessExclusiveLock` |

Also observed: the `UPDATE` held a `transactionid` lock of mode `ExclusiveLock` on its **own** transaction id, plus a `virtualxid` lock. Other transactions that need to wait for this transaction wait on **that** lock (section 5).

**What conflicts [PG, documented]:** `ACCESS EXCLUSIVE` conflicts with **every** mode, including plain `SELECT`; `ACCESS SHARE` conflicts only with `ACCESS EXCLUSIVE`; `ROW EXCLUSIVE` (ordinary writes) conflicts with `SHARE` and stronger modes. I confirmed two of these: while a session held `LOCK TABLE k.p IN SHARE MODE`, a `SELECT count(*)` ran, and an `UPDATE` failed with `canceling statement due to lock timeout`.

`LOCK TABLE ... IN <mode> MODE` takes a table lock explicitly (rarely needed; a coarse tool).

## 3. Row-level lock modes and their conflicts

| Clause | Intended for |
|---|---|
| `FOR UPDATE` | about to delete or change key columns |
| `FOR NO KEY UPDATE` | about to update non-key columns (what `UPDATE` takes in that case) |
| `FOR SHARE` | prevent changes while you read |
| `FOR KEY SHARE` | prevent key changes/deletion only (what foreign key checks take) |

**Observed conflict matrix.** Session A held the lock on row 1; session B tried each mode with `NOWAIT`:

| A holds ↓ / B tries → | `FOR UPDATE` | `FOR NO KEY UPDATE` | `FOR SHARE` | `FOR KEY SHARE` |
|---|---|---|---|---|
| `FOR UPDATE` | blocked | blocked | blocked | blocked |
| `FOR NO KEY UPDATE` | blocked | blocked | blocked | **ok** |
| `FOR SHARE` | blocked | blocked | **ok** | **ok** |
| `FOR KEY SHARE` | blocked | **ok** | **ok** | **ok** |

This agrees with the documented table. Read it as: weaker locks coexist; `FOR UPDATE` excludes everything; `FOR KEY SHARE` excludes only `FOR UPDATE`.

**Plain reads are never blocked by row locks:** a session holding `SELECT ... FOR UPDATE` on all rows did not stop another session's `SELECT count(*)` (it returned within the 300 ms `lock_timeout`).

## 4. Foreign keys and row locks

### 4.1 What the foreign key takes

Inserting a child row (`k.c.p_id = 2`) takes a **`FOR KEY SHARE`** lock on the referenced parent row (documented). Results of my tests (probe = `lock_timeout = '300ms'`):

| Holder (uncommitted) | Probe | Result |
|---|---|---|
| `DELETE FROM k.p WHERE id = 2` | insert child referencing 2 | **blocked** |
| `UPDATE k.p SET id = 22 WHERE id = 2` (key change) | insert child referencing 2 | **blocked** |
| `UPDATE k.p SET n = n + 1 WHERE id = 2` (non-key) | insert child referencing 2 | **not blocked** |
| insert child referencing 2 | `UPDATE k.p SET n = n + 1 WHERE id = 2` | **not blocked** |
| insert child referencing 2 | `DELETE FROM k.p WHERE id = 2` | **blocked** |
| insert child referencing 2 | `UPDATE k.p SET id = 23 WHERE id = 2` | **blocked** |

So updating a **non-key** column of a parent does not conflict with child inserts (that is why `FOR KEY SHARE` exists), while deleting or re-keying the parent waits for in-flight children.

### 4.2 A test I got wrong first

My first run of the first three rows of the table used a 0.7 s pause before probing and reported "ok" for all of them; two of those are blocked cases. I reran them with a 1 s pause and observed the blocked results above. The probe needs the holder to have started; always confirm the holder is running (for example in `pg_stat_activity`) before trusting a "not blocked" result.

### 4.3 Unindexed foreign keys

Deleting a parent row must find child rows: without an index on the child's FK column, that is a scan of the child table (Lesson 23/33). I did not measure it here.

## 5. Waiting and seeing who blocks whom

**Row waits** appear as waits on the **transaction id** of the holder. Observed: while one session held `FOR UPDATE` on row 1, a second session ran `SELECT id FROM k.p ORDER BY id FOR UPDATE`:

- `pg_stat_activity`: `wait_event_type = Lock`, `wait_event = transactionid`.
- `pg_blocking_pids(waiter_pid)` returned `{445}`, the holder's backend.
- `pg_locks WHERE NOT granted` showed one row: `locktype = transactionid`, `mode = ShareLock`, `granted = f`, `transactionid = 4333`.

**Useful query** (your own pids will differ):

```sql
SELECT a.pid, a.state, a.wait_event_type, a.wait_event,
       pg_blocking_pids(a.pid) AS blocked_by, left(a.query, 60) AS query
FROM pg_stat_activity a
WHERE cardinality(pg_blocking_pids(a.pid)) > 0;
```

(I ran the pieces separately; the combined query is not run as written.)

## 6. NOWAIT, SKIP LOCKED, lock_timeout

| Option | Behaviour | Observed |
|---|---|---|
| `FOR UPDATE NOWAIT` | fail immediately if any row is locked | `ERROR: could not obtain lock on row in relation "p"`, SQLSTATE **55P03** |
| `FOR UPDATE SKIP LOCKED` | silently skip locked rows | with row 1 locked, returned only **id 2** |
| `lock_timeout` | wait up to a limit, then cancel | `canceling statement due to lock timeout` (Lesson 39); the context named the tuple being locked |

`SKIP LOCKED` gives an **inconsistent view by design**; it is for work queues (Lesson 39 outbox), not for reports.

## 7. Deadlocks

A **deadlock** is a cycle of waits. Observed: session 1 updated row 1 and, one second later, row 2; session 2 updated row 2 and, one second later, row 1. After the server's deadlock check, **one** session failed:

```text
ERROR:  deadlock detected
DETAIL:  Process 465 waits for ShareLock on transaction 4337; blocked by process 467.
HINT:  See server log for query details.
CONTEXT:  while updating tuple (0,7) in relation "p"
```

The server log held the full cycle (each process's query: `update k.p set n=1 where id=2` and `update k.p set n=2 where id=1`). SQLSTATE is **40P01**. The surviving transaction committed (both rows ended at `n = 2`, the survivor's value); the victim's work was rolled back. Here the victim was the **first** session; which one is chosen is not something to rely on.

Detection runs after a wait lasts `deadlock_timeout` (**1s** on this cluster; documented as the delay before checking). So a deadlock is not instant; the waiting sessions just wait.

**Avoiding deadlocks:**

1. **Consistent lock order.** I reran the same two transactions with **both** updating row 1 and then row 2: no error in either, final `n = 20` on both rows (the second transaction waited for the first, then proceeded).
2. Keep transactions short and touch few rows (Lesson 39).
3. Lock the rows you will need **up front**, in a defined order (`SELECT ... ORDER BY id FOR UPDATE`).
4. Be ready to **retry** the whole transaction on 40P01 (Lesson 39 checklist).

## 8. The lock queue behind `ALTER TABLE`

Locks are granted in **queue** order. Observed: session A held an open transaction after a plain `SELECT` (an `AccessShareLock` on `k.p`). Session B ran `ALTER TABLE k.p ADD COLUMN q int` with `lock_timeout = '3s'` and **waited** (`pg_stat_activity` showed it with `wait_event_type = Lock`). While B waited, session C ran a **plain `SELECT count(*)`** with `lock_timeout = '500ms'` and was **cancelled by the timeout**: it queued behind B's pending `ACCESS EXCLUSIVE` request even though A and C do not conflict. B's `ALTER` then also hit its 3-second timeout because A stayed open (the column was never added; a later `DROP COLUMN q` correctly reported it did not exist).

Consequence: **a DDL statement that waits for a lock can stall all traffic on the table**, even readers. Always use a low `lock_timeout` for DDL and retry (Lesson 52).

## 9. Contention

Locks are not the problem; **waiting** is. Typical sources:

- **Hot rows**: one counter or "latest" row updated by every request serializes them. Options (documented design ideas; I did not benchmark them): shard the counter into several rows, batch updates, or move the counter out of the hot path.
- **Long transactions** holding locks (Lesson 39).
- **Large batches** updating many rows under one transaction (chunk them).
- **Missing indexes**: lock waits get longer when a statement scans more rows than it needs.
- **Queue tables** without `SKIP LOCKED`.

Use `SELECT ... FOR UPDATE` to serialise a read-modify-write on a row (Lesson 40's lost update). I did not rerun that lost-update fix here; Lesson 43 compares it with optimistic alternatives.

## 10. Meridian applications

- **Stock decrement** on `products`: `UPDATE ... SET stock = stock - n WHERE id = $1 AND stock >= n` takes a row lock and re-checks (Lesson 40).
- **Deleting a customer** referenced by `orders`: the delete waits on in-flight child inserts (section 4).
- **Archiving orders**: chunked with `SKIP LOCKED` and a small `lock_timeout` so it yields.
- **Adding a column to `orders` (200,000 rows)**: needs `ACCESS EXCLUSIVE`; use `lock_timeout` (section 8).

## 11. Hands-on

**11.1** Read `pg_locks` for your own backend after `SELECT`, `UPDATE`, `FOR UPDATE`, `CREATE INDEX` and `ALTER TABLE` in separate transactions.
**11.2** Reproduce the 4×4 row-lock matrix with `NOWAIT`; confirm the holder is running before each probe.
**11.3** Reproduce the FK table in 4.1.
**11.4** Make one session wait and find its blocker with `pg_blocking_pids`.
**11.5** Compare `NOWAIT`, `SKIP LOCKED` and `lock_timeout` on a locked row.
**11.6** Reproduce the deadlock and read the server log.
**11.7** Fix it with a consistent order.
**11.8** Reproduce the lock queue with `ALTER TABLE` and a later `SELECT`.

## 12. Incorrect examples

```sql
-- 1. Opposite lock order
-- T1: UPDATE ... id=1; UPDATE ... id=2;     T2: UPDATE ... id=2; UPDATE ... id=1;
```
Deadlock (section 7).

```sql
-- 2. DDL with no lock_timeout on a busy table
ALTER TABLE orders ADD COLUMN note text;
```
May queue behind a long reader and block everyone behind it (section 8).

```sql
-- 3. SKIP LOCKED for a report
SELECT * FROM orders WHERE status = 'new' FOR UPDATE SKIP LOCKED;
```
Silently skips rows; fine for workers, wrong for totals.

```sql
-- 4. Locking read in a long transaction
BEGIN; SELECT * FROM accounts WHERE id = 1 FOR UPDATE; -- wait for user input
```
The row stays locked until the transaction ends (Lesson 39).

```sql
-- 5. LOCK TABLE ... IN ACCESS EXCLUSIVE MODE "to be safe"
```
Blocks every reader and writer.

## 13. Common misconceptions

- "A `SELECT` takes locks that block writers": it takes only `AccessShare` on the table; row locks are not taken (section 3).
- "Locks are released at the end of the statement": at transaction end.
- "A deadlock means a bug in PostgreSQL": it is an application ordering problem; PostgreSQL detects and breaks it.
- "`ALTER TABLE` only blocks writers": `ACCESS EXCLUSIVE` conflicts with reads and queues them (section 8).
- "A `not blocked` probe proves compatibility": only if the holder was really running (4.2).

## 14. Performance and security implications

- Lock waits are a main source of latency spikes; measure with `pg_stat_activity` and `log_lock_waits` (documented; not tested here).
- A long-waiting DDL can become an **availability** incident.
- Locking functions and `pg_terminate_backend` need privileges; restrict them (Lesson 48).
- `pg_locks` and `pg_stat_activity` show other sessions' queries to privileged users; the query text may contain sensitive literals.

## 15. Connections

- Lesson 23 (FK actions) · Lesson 33 (indexes on FK columns) · Lesson 39 (timeouts, outbox, retries) · Lesson 40 (lost update, serialization failures) · Lesson 41 (`xmax` lock bits) · Lesson 43 (optimistic vs pessimistic) · Lesson 47 (advisory locks) · Lesson 48 (privileges) · Lesson 50 (monitoring) · Lesson 52 (migrations and lock timeouts).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What mode does an ordinary `UPDATE` take on the table?
- **B2.** Does a plain `SELECT` wait for `FOR UPDATE`?
- **B3.** When are locks released?

**Predict the output**
- **P1.** Session A holds `FOR KEY SHARE` on row 1. Session B runs `FOR NO KEY UPDATE NOWAIT` on row 1. Result?
- **P2.** Session A holds `FOR SHARE` on row 1. Session B runs `FOR SHARE NOWAIT`. Result?
- **P3.** Two sessions update rows 1,2 and 1,2 in the same order. Deadlock?

**Query correction**
- **Q1.** A job runs `SELECT ... FOR UPDATE` on 5,000 rows in arbitrary order and deadlocks with a second job. Fix it.
- **Q2.** A worker polls a queue table and two workers pick the same row. Fix it.
- **Q3.** `ALTER TABLE orders ADD COLUMN x int;` hangs the site. What do you change?

**Intermediate (lab)**
- **I1.** Reproduce the 4×4 matrix.
- **I2.** Reproduce the FK behaviour (4.1) and confirm the holders.
- **I3.** Reproduce the deadlock and the ordering fix.

**Advanced**
- **A1.** Explain, using section 8, why a quick `ALTER TABLE` can still cause an outage if one report is running.
- **A2.** Design a hot-counter scheme and say what you would measure before adopting it.

**Debugging**
- **D1.** Users report timeouts. `pg_stat_activity` shows many sessions waiting on `transactionid`. How do you find the root blocker?
- **D2.** A deadlock happens once a day in the logs only. How do you find the two statements and fix it?

**Interview**
- **V1.** What are the row lock modes and which pairs conflict?
- **V2.** What is a deadlock and how do you prevent it?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** `RowExclusiveLock` (observed).
**B2.** No (observed).
**B3.** At the end of the transaction.
**P1.** Ok: `FOR KEY SHARE` only conflicts with `FOR UPDATE` (observed matrix).
**P2.** Ok (observed).
**P3.** No; the second waits (observed ordering test).
**Q1.** `... ORDER BY id FOR UPDATE` in both jobs, or chunk by id range.
**Q2.** `FOR UPDATE SKIP LOCKED` with `LIMIT` (Lesson 39).
**Q3.** `SET lock_timeout = '2s'` and retry; avoid running with long transactions open.
**I1.** See section 3.
**I2.** See 4.1; confirm with `pg_stat_activity` that the holder is open.
**I3.** See section 7.
**A1.** The `ALTER` waits behind the report's `AccessShare` lock, and every later query on the table queues behind the `ALTER` (observed with `lock_timeout`).
**A2.** N counter rows chosen by hash or random, summed on read; measure update throughput and read cost under your workload. I did not run this.
**D1.** Start from `pg_blocking_pids` and follow it until you reach a session that is not itself blocked (often `idle in transaction`).
**D2.** Set `log_lock_waits` and read the log lines for the cycle (the log showed both queries in my test); fix with consistent ordering or smaller transactions.
**V1.** The matrix in section 3.
**V2.** A cycle of waits; consistent order, short transactions, retries.

</details>

## 17. Interview preparation

**Q1. "What locks does an UPDATE take?"** `RowExclusiveLock` on the table, a row lock on each row, and its own transaction id lock. *Evaluates:* basics.
**Q2. "How do foreign keys lock?"** `FOR KEY SHARE` on the parent; non-key parent updates do not block child inserts (observed). *Evaluates:* detail.
**Q3. "Explain a deadlock and its fix."** Cycle of waits; consistent ordering; retry on 40P01. *Evaluates:* debugging.
**Q4. "Why can an ALTER TABLE block reads?"** `ACCESS EXCLUSIVE` and queueing (observed). *Evaluates:* production risk.
**Q5. "NOWAIT vs SKIP LOCKED vs lock_timeout?"** Fail now, skip, wait limit. *Evaluates:* tool choice.
**Q6. "How do you find who is blocking?"** `pg_blocking_pids`, `pg_locks`, `pg_stat_activity`. *Evaluates:* monitoring.
**Q7. "Does SELECT take locks?"** Table `AccessShare` only. *Evaluates:* MVCC link.

## 18. Practical challenge

On a scratch schema build a **seat inventory** with deliberate contention:

1. Tables `events(id, capacity)` and `tickets(id, event_id, buyer)`.
2. Two clients that each try to buy the last ticket; show the overbooking with a naive count-then-insert.
3. Fix it with `SELECT ... FROM events WHERE id = $1 FOR UPDATE` before counting.
4. Add a probe that shows the second client **waiting**, and show who blocks it with `pg_blocking_pids`.
5. Add a second table so two clients can deadlock; reproduce the deadlock and fix it with a consistent order.
6. Add `lock_timeout` and show the cancellation; write a retry rule for each SQLSTATE you saw (55P03, 40P01).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the pieces on small tables: lock modes, the row-lock matrix, FK locking, waits and blockers, `NOWAIT`/`SKIP LOCKED`/`lock_timeout`, deadlock and ordering fix, lock queue. **Not run:** the `events`/`tickets` schema, the naive overbooking demonstration, the `FOR UPDATE` on the parent row as the fix, and the combined retry script. A good answer locks the **event row** first (all buyers serialise on it), counts under that lock, inserts, commits; shows the second session waiting on `transactionid` and its `pg_blocking_pids`; and retries 40P01 for the **whole** transaction but treats 55P03 as "busy, try later with backoff". Expect your numbers and pids to differ.

</details>

## 19. Key takeaways

- `SELECT` → `AccessShare`; `UPDATE` → `RowExclusive`; `FOR UPDATE` → `RowShare`; non-concurrent `CREATE INDEX` → `Share`; `ALTER TABLE ADD COLUMN` → `AccessExclusive` (observed).
- Row-lock matrix (observed): `FOR UPDATE` excludes all; `FOR KEY SHARE` excludes only `FOR UPDATE`; weaker modes coexist.
- Plain reads are not blocked by row locks.
- Child inserts block deletion or re-keying of the parent, not non-key updates of it (observed).
- Waiters show `wait_event = transactionid`; `pg_blocking_pids` found the holder.
- `NOWAIT`: 55P03; `SKIP LOCKED` skipped the locked row; deadlock: 40P01 after about `deadlock_timeout` (1s), one session aborted; **consistent order** gave no error.
- A pending `ALTER TABLE` made a later plain `SELECT` wait: use `lock_timeout` for DDL.

## 20. References

- Explicit locking (table and row locks, conflict tables, deadlocks, advisory locks): <https://www.postgresql.org/docs/current/explicit-locking.html>
- `SELECT` locking clause (`FOR UPDATE`, `NOWAIT`, `SKIP LOCKED`): <https://www.postgresql.org/docs/current/sql-select.html>
- `LOCK`: <https://www.postgresql.org/docs/current/sql-lock.html>
- `pg_locks` and `pg_stat_activity`: <https://www.postgresql.org/docs/current/view-pg-locks.html>, <https://www.postgresql.org/docs/current/monitoring-stats.html>
- `pg_blocking_pids` (session information functions): <https://www.postgresql.org/docs/current/functions-info.html>
- Lock management settings (`deadlock_timeout`, `log_lock_waits`): <https://www.postgresql.org/docs/current/runtime-config-locks.html>
- Error codes (40P01, 55P03): <https://www.postgresql.org/docs/current/errcodes-appendix.html>
