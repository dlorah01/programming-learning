---
layout: default
title: "Lesson 43 — Optimistic vs Pessimistic Concurrency Patterns; Vacuum and Visibility"
---

# Lesson 43 — Optimistic vs Pessimistic Concurrency Patterns; Vacuum and Visibility

**Module 15 — Concurrency** · Lesson 4 of 4 (closes the module)
**Prerequisites:** [Lesson 33](33_index_maintenance_bloat.md) (HOT, dead tuples), [Lesson 39](39_transaction_design.md) (retries, idempotency), [Lesson 40](40_anomalies_isolation_levels.md) (lost update, write skew), [Lesson 41](41_mvcc_internals.md) (versions, hint bits), [Lesson 42](42_locking_deadlocks.md) (row locks, contention).
**Next:** Lesson 44 — Architecture, Processes, Shared Buffers, WAL and Checkpoints (see [roadmap](00_roadmap.md)).

**Scope:** the three ways to protect a read-modify-write: **pessimistic** (lock first), **optimistic** (check at write time) and **atomic guarded statements**; a **version column** and why `xmin` is a poor substitute; **upsert counters**; what each pattern costs the **heap** (new versions, WAL for row locks, HOT, page pruning, dead tuples) and how **VACUUM** and visibility close the loop. The mechanics of vacuum, autovacuum and freezing are Lesson 45; WAL is Lesson 44.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema `k` that I dropped afterwards (Meridian tables were not touched). Two-session tests used separate `psql` processes with `pg_sleep`. Each scenario was run once. WAL byte counts and page counts come from single runs on small synthetic tables and are **not benchmarks**. Transaction ids will differ on your machine. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 40, how did a lost update end at `READ COMMITTED`, and what fixed it?
2. In Lesson 42, what does `FOR UPDATE` do to a second session that wants the same row?
3. In Lesson 33, when is an update **HOT**?
4. Predict: what should an application do when an optimistic `UPDATE` affects 0 rows? (Answer in 3.)

## 1. Three strategies

| Strategy | Idea | Cost |
|---|---|---|
| **Pessimistic** | lock the row first (`SELECT ... FOR UPDATE`), then read-modify-write | other writers **wait**; locks held for the transaction |
| **Optimistic** | read without locking; at write time check nothing changed (`WHERE id = ? AND version = ?`); if it did, **retry or report a conflict** | no waiting, but conflicts surface to the application |
| **Atomic guarded statement** | let the database compute and check in one statement (`SET qty = qty - 1 WHERE qty >= 1`) | simplest; only works when the change is expressible in SQL |

Prefer them in this order when you can: **atomic statement**, then **optimistic** for human-edit flows with long think time, then **pessimistic** for short critical sections where conflicts are common.

## 2. Pessimistic: lock first

Table `k.acct(id, bal, ver)` with one row `(1, 100, 0)`.

Session A: `BEGIN; SELECT bal FROM k.acct WHERE id=1 FOR UPDATE;` (sleep 2 s) then `UPDATE ... SET bal = 110` and commit. Session B started a moment later with the same `SELECT ... FOR UPDATE`: it **waited**, then read **110** (A's committed value) and applied `bal = bal + 20`. **Final: 130.** Nothing was lost, because B's read happened **after** A committed (Lesson 40's read committed re-read for locking reads; Lesson 42).

Rules: lock in a consistent order (Lesson 42), keep the transaction short (Lesson 39), and never hold the lock across user think time.

## 3. Optimistic: a version column

```sql
UPDATE acct SET bal = $new, ver = ver + 1
WHERE id = $id AND ver = $ver_read;      -- check rows affected
```

Observed: two sessions both read `bal = 100, ver = 0`. The fast session ran the guarded update and got **1 row**; the final row was `120 | 1`. The slow session, a moment later, ran the same statement with `ver = 0` and got **0 rows**: its write did **not** overwrite anything. (I measured rows with `WITH u AS (UPDATE ... RETURNING 1) SELECT count(*) FROM u`; in application code use the driver's row count.)

**What to do on 0 rows:** it is an application-level **conflict**, not a database error. Options: reload and retry automatically (if the change is a pure function of the new value), or show the user "changed since you loaded it" and let them decide. Bound automatic retries (Lesson 39).

**Version token choices:**

| Token | Notes |
|---|---|
| explicit `ver int` incremented on each update | clear, portable, exact; one extra column |
| `updated_at timestamptz` | works, but equal timestamps (two updates within the clock resolution) can hide a conflict; compare carefully |
| row hash or `ETag` computed from columns | useful for APIs; detects changes in the selected columns only |
| system column `xmin` | **not recommended**, see below |

**`xmin` as a token:** in my test a first `UPDATE ... WHERE xmin::text = <token>` matched (**1 row**) and, after that update changed the row's `xmin`, the same statement with the **stale token** matched **0 rows**. So it works mechanically. But it is a **PostgreSQL internal** (Lesson 41), it changes on **any** update including no-op ones, and transaction ids wrap. I did not test other operations that rewrite tuples; prefer an explicit version column.

## 4. Atomic guarded statements

Table `k.stock(id, qty CHECK (qty >= 0))` with `qty = 1`.

**Guarded decrement.** Session A ran `UPDATE k.stock SET qty = qty - 1 WHERE id = 1 AND qty >= 1` in an open transaction. Session B ran the same statement and **waited**; after A committed, B **re-evaluated the `WHERE` against the new row** and affected **0 rows**; quantity ended at **0**. No oversell.

**Check-then-act without a guard.** Both sessions ran `SELECT qty` (**1** in each), slept, then `UPDATE ... SET qty = 0`. **Both** believed they had taken the last unit (each read 1); the table ended at 0 with two "sales". That is the lost-update shape from Lesson 40.

The `CHECK (qty >= 0)` constraint alone would not stop the second `SET qty = 0` here (0 is valid); a guard on the **read value** (`WHERE qty >= 1`, a version, or a lock) is needed.

**State machines** use the same pattern: `UPDATE orders SET status = 'paid' WHERE id = $1 AND status = 'new'`; 0 rows means someone else moved it first. (Pattern, not run on Meridian here.)

## 5. Upsert counters

`INSERT ... ON CONFLICT (page) DO UPDATE SET n = hits.n + 1` run in **four sessions at once**, 250 iterations each, on a single row `'home'`: final `n = 1000`. No lost updates, no retries needed: conflicting updates serialise on the row (Lesson 42), and `n = hits.n + 1` re-reads the committed value.

That row is a **hot row** (Lesson 42): throughput is limited because every writer queues on it. I did not measure throughput.

## 6. What the patterns cost the heap

### 6.1 Row locks are writes

Plain reads write nothing; **locking reads change the tuple header** (`xmax`, Lesson 41) and are WAL-logged. Single run, 1,000-row table, after a `CHECKPOINT`:

| Statement | WAL written |
|---|---|
| `SELECT count(*) FROM k.w` | **0 bytes** |
| `SELECT ... FOR UPDATE` over 1,000 rows | **92,464 bytes** |
| `SELECT ... FOR SHARE` over 1,000 rows | **56,208 bytes** |

My reading (not isolated): marking each row's `xmax` and the page changes account for the WAL. The difference between `FOR UPDATE` and `FOR SHARE` I did not explain. The practical point: **do not lock rows you will not change** and do not use `FOR UPDATE` to "make reads safe" on large result sets.

### 6.2 Every update is a new version

An optimistic `UPDATE ... ver = ver + 1` creates a new row version like any update (Lesson 41). Whether it is cheap depends on **HOT**.

**Experiment:** 2,000 autocommit updates `SET n = n + 1, ver = ver + 1 WHERE id = 1` on one row, autovacuum **disabled**:

| Table | Indexed column updated? | Heap pages | `n_tup_hot_upd` | `n_dead_tup` |
|---|---|---|---|---|
| `k.hot` (index on `id` only) | no | **1** | **2000** of 2000 | **8** |
| `k.nohot` (extra index on `n`) | yes (`n`) | **7** (+ index **8** pages) | **0** | **2000** |

For `k.hot`, the single page held only **10 line pointers in use** (9 normal + 1 redirect) out of 168 allocated, without any `VACUUM`: the page was **pruned opportunistically** by the updates themselves (documented: HOT chains are cleaned when the page is next accessed). For `k.nohot` the table and its index grew.

**Design consequence:** keep the version column and other frequently updated columns **out of indexes**, and leave free space on the page (`fillfactor`, Lesson 45) if rows are updated often. A hot row that is updated in place is far cheaper than the same row with an indexed counter.

### 6.3 Visibility closes the loop: VACUUM

`VACUUM (VERBOSE) k.hot` reported `tuples: 8 removed, 1 remain, 0 are dead but not yet removable` and a `removable cutoff` (the oldest transaction id that still matters). The phrase **"dead but not yet removable"** is where long transactions show up: a version a held snapshot might still see cannot be removed (Lesson 39 observed 2,000 dead tuples surviving a vacuum while a snapshot was open). I did not repeat that experiment here.

So the concurrency pattern you pick feeds the vacuum workload: pessimistic locking writes headers; optimistic updates and counters write versions; long transactions delay cleanup. Autovacuum and its settings are Lesson 45.

## 7. Choosing

| Situation | Prefer |
|---|---|
| numeric adjustment (stock, balance, counters) | atomic guarded statement |
| user edits a record over minutes | optimistic with version column |
| short critical section, high conflict, small row set | pessimistic `FOR UPDATE`, ordered |
| invariant over many rows | serializable with retry, or a lock on a parent row (Lessons 40, 42) |
| queue / worker | `FOR UPDATE SKIP LOCKED` (Lesson 39) |
| append-only event/ledger | inserts only; derive totals |

Mixing strategies on the same data is risky: an optimistic writer that does not use the version check defeats everyone else's check.

## 8. Meridian applications

- **`products.stock`** decrement: guarded atomic update; 0 rows → "out of stock".
- **`orders.status`** transitions: compare-and-set on the old status.
- **Customer profile edits** in a UI: `version` column, 0 rows → conflict screen.
- **Page-view or login counters:** upsert counter row, or insert-only events aggregated later when the single row becomes hot.
- **`orders`** updates: before adding an index on a column that changes often (for example `status`), consider the HOT loss (section 6.2).

## 9. Hands-on

**9.1** Reproduce the pessimistic test (section 2) and record the second session's read.
**9.2** Reproduce the optimistic conflict; capture the rows-affected count of each session.
**9.3** Try the stale `xmin` token and explain why you would not ship it.
**9.4** Reproduce the guarded decrement and the unguarded check-then-act.
**9.5** Run the four-session upsert counter; verify the total.
**9.6** Compare WAL for plain `SELECT`, `FOR UPDATE` and `FOR SHARE` on 1,000 rows (three runs).
**9.7** Run the 2,000-update test with and without an index on the updated column; compare pages and `n_dead_tup`.
**9.8** Run `VACUUM (VERBOSE)` and read the "removable cutoff" and "not yet removable" lines.

## 10. Incorrect examples

```sql
-- 1. Read, compute in the application, write back
SELECT qty FROM stock WHERE id = 1;           -- 1
UPDATE stock SET qty = 0 WHERE id = 1;        -- both sessions "sold" the last unit
```
Use `SET qty = qty - 1 WHERE qty >= 1` and check the row count.

```sql
-- 2. Optimistic check, ignoring the result
UPDATE acct SET bal = $1, ver = ver + 1 WHERE id = $2 AND ver = $3;   -- 0 rows, app says "saved"
```
Always check rows affected.

```sql
-- 3. FOR UPDATE on a whole result set "for safety"
SELECT * FROM orders WHERE status = 'new' FOR UPDATE;
```
Locks every matching row and writes WAL (6.1); lock only what you change.

```sql
-- 4. Indexing the version or counter column
CREATE INDEX ON acct (ver);
```
Kills HOT updates (6.2: 0 of 2000 HOT, 2,000 dead tuples).

```sql
-- 5. Pessimistic lock held while waiting for a user
BEGIN; SELECT * FROM acct WHERE id = 1 FOR UPDATE; -- show form
```
Locks for minutes; use optimistic checks (section 3).

## 11. Common misconceptions

- "Optimistic means no locks at all": the guarded `UPDATE` still takes a row lock for the write; it just does not hold one while the user thinks.
- "A CHECK constraint prevents overselling": only if the invalid state is reachable by the statement (4).
- "`xmin` is a fine version column": internal, wraps, changes on any update (3).
- "Upserts lose counts": not in the test (1000 of 1000).
- "SELECT FOR UPDATE is a read": it writes the tuple header and WAL (6.1).
- "Deleting rows or turning off autovacuum fixes bloat": not shown here; see Lesson 45.

## 12. Performance and security implications

- Hot rows serialise writers; sharding a counter into several rows trades read cost for write concurrency (not measured here).
- Locking reads add write I/O; optimistic updates add retries; atomic statements add neither.
- Version checks are also an **integrity** control against stale overwrites, which can matter for audit and security (a lower-privileged stale client must not overwrite newer data).
- Exposing raw `xmin` or `ctid` to clients leaks internals; use your own version token.

## 13. Connections

- Lesson 23 (constraints) · Lesson 24 (audit) · Lesson 31 (partial unique indexes for state rules) · Lesson 33 (HOT, bloat) · Lesson 39 (retry, idempotency, outbox, long snapshots) · Lesson 40 (isolation) · Lesson 41 (versions and `xmax`) · Lesson 42 (locks, hot rows) · Lesson 44 (WAL) · Lesson 45 (vacuum, `fillfactor`, autovacuum) · Lesson 50 (monitoring).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the three strategies in section 1 and one risk of each.
- **B2.** What does 0 rows affected mean in an optimistic update?
- **B3.** Why does a locking read cost more than a plain read?

**Predict the output**
- **P1.** Two sessions read `ver = 3`. Both run `UPDATE ... SET ver = ver + 1 WHERE id=1 AND ver=3`. What are the rows affected for each, and the final `ver`?
- **P2.** `qty = 1`. Two sessions each run `UPDATE ... SET qty = qty - 1 WHERE qty >= 1`. What happens to the second?
- **P3.** Four sessions each upsert-increment one counter 100 times. Final value?

**Query correction**
- **Q1.** `SELECT qty ...; UPDATE stock SET qty = $qty - 1 ...` oversells. Fix it two ways.
- **Q2.** An API returns `xmin` as the ETag. Replace it.
- **Q3.** `SELECT * FROM jobs FOR UPDATE` in each worker serialises all workers. Fix it.

**Intermediate (lab)**
- **I1.** Reproduce the optimistic conflict and describe what the losing client should do.
- **I2.** Reproduce the HOT versus non-HOT experiment with 1,000 updates; report pages and `n_dead_tup`.
- **I3.** Measure WAL for `FOR UPDATE` on 1,000 versus 100 rows.

**Advanced**
- **A1.** Design a document-edit API with optimistic concurrency, including the HTTP status you return on conflict and how the client merges.
- **A2.** A counter row is hot. Propose two designs and say what you would measure before choosing.

**Debugging**
- **D1.** After adding an index on `orders(status)`, update throughput dropped and bloat grew. Explain with section 6.2 and say what to check.
- **D2.** Users report "my edit saved" but the older value is back. Find the likely bug.

**Interview**
- **V1.** Compare optimistic and pessimistic concurrency control.
- **V2.** How do you build a counter that does not lose updates?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** Pessimistic: waiting/locks held. Optimistic: conflicts to handle. Atomic statement: only for changes expressible in SQL.
**B2.** Someone changed the row since you read it (the version no longer matches): a conflict to handle.
**B3.** It modifies the tuple header and is WAL-logged (observed 92,464 vs 0 bytes in one run).
**P1.** One session gets 1 row, the other 0 (the second waits then re-checks); final `ver = 4` (pattern observed).
**P2.** It waits, then re-evaluates and affects 0 rows (observed).
**P3.** 400 (pattern observed with 1000).
**Q1.** `UPDATE stock SET qty = qty - 1 WHERE id = $1 AND qty >= 1` and check the row count; or `SELECT ... FOR UPDATE` first, then check and update.
**Q2.** An explicit `version` column or a hash of the columns the client sees.
**Q3.** `... ORDER BY id LIMIT n FOR UPDATE SKIP LOCKED` (Lesson 39).
**I1.** The loser reloads and retries or presents the conflict.
**I2.** Expect HOT: few pages and low `n_dead_tup`; non-HOT: more pages, many dead tuples (observed 1 vs 7 pages for 2,000 updates).
**I3.** Expect WAL to grow with rows locked; report your numbers, not mine.
**A1.** Return the version with each GET; require it in PUT; on mismatch return 409 (or 412 with `If-Match`) and the current version so the client can merge; bound automatic retries.
**A2.** Several counter rows summed on read, or insert-only events aggregated in batches; measure write contention and read cost under your own workload (not run here).
**D1.** The index on a frequently updated column disables HOT, so each update adds index entries and dead tuples; check `n_tup_hot_upd` versus `n_tup_upd`, index size, and consider a partial index or not indexing that column.
**D2.** An update without the version check overwrote a newer one (a client or job that bypasses the guard), or the application ignored a 0-row result.
**V1.** Optimistic: no lock during think time, conflicts detected at write, retries; pessimistic: lock first, waiting, deadlock risk.
**V2.** `INSERT ... ON CONFLICT DO UPDATE SET n = t.n + 1` or `UPDATE ... SET n = n + 1`, never read-modify-write in the application.

</details>

## 15. Interview preparation

**Q1. "Optimistic vs pessimistic concurrency?"** Version check at write vs lock first; trade-offs. *Evaluates:* concepts.
**Q2. "How do you prevent overselling?"** Guarded atomic update and a row-count check. *Evaluates:* practical SQL.
**Q3. "What is a version column?"** Integer incremented on each update, checked in `WHERE`. *Evaluates:* design.
**Q4. "Why not use xmin as the version?"** Internal, changes on any update, wraps. *Evaluates:* judgement.
**Q5. "What does SELECT FOR UPDATE cost?"** Tuple header writes and WAL (observed). *Evaluates:* internals.
**Q6. "Why do indexed counters hurt?"** They lose HOT; more versions and index entries (1 vs 7 pages). *Evaluates:* storage link.
**Q7. "How does vacuum relate to concurrency?"** Dead versions from updates; long snapshots delay removal. *Evaluates:* operations.

## 16. Practical challenge

On a scratch schema build a **concurrent-safe inventory and edit service**:

1. `items(id, name, qty CHECK (qty >= 0), ver)`.
2. A `reserve(item, n)` function using a guarded atomic update that returns whether it succeeded.
3. An `edit_name(item, new_name, ver_read)` function using an optimistic check that returns success or conflict.
4. A script with two sessions that: (a) oversell with a naive read-then-write, (b) fail to oversell with `reserve`, (c) produce one success and one conflict with `edit_name`.
5. A HOT experiment: 2,000 `reserve` calls on one item with and without an index on `qty`; report pages, `n_tup_hot_upd`, `n_dead_tup`.
6. A note on which parts you would put behind retries and which would be shown to the user.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the building blocks on small tables: pessimistic `FOR UPDATE`, version-column conflict, `xmin` token, guarded decrement, unguarded check-then-act, upsert counter, WAL of locking reads, HOT versus non-HOT with 2,000 updates, `VACUUM (VERBOSE)`. **Not run:** the `items` schema, the `reserve` and `edit_name` functions, and the combined test script. A good answer returns the row count from each statement, treats `reserve` failure as "out of stock" (not a retry), treats the `edit_name` conflict as user-visible, and reports your own page and dead-tuple numbers for the indexed and unindexed `qty` variants (expect the indexed one to lose HOT).

</details>

## 17. Key takeaways

- Pessimistic: B waited, read 110, wrote +20 → **130**. Optimistic: stale writer affected **0 rows**; final `120 | 1`. Guarded decrement: second session affected **0 rows**, quantity **0**.
- Unguarded check-then-act: both sessions read `qty = 1` and both "sold" it.
- Upsert counter: 4 sessions × 250 = **1000** exactly.
- `xmin` worked as a token in the test (1 row, then 0 on the stale token) but is internal; use a version column.
- Locking reads write: **0** WAL bytes for a plain read of 1,000 rows, **92,464** for `FOR UPDATE`, **56,208** for `FOR SHARE` (single run).
- 2,000 updates on a non-indexed column: **1 page**, **2000/2000 HOT**, **8** dead tuples without vacuum; with the updated column indexed: **7 heap pages**, **0 HOT**, **2000** dead tuples.
- `VACUUM VERBOSE` reports what was removed and what is "dead but not yet removable".

## 18. References

- Explicit locking and row-level locks: <https://www.postgresql.org/docs/current/explicit-locking.html>
- Transaction isolation (concurrent updates at read committed): <https://www.postgresql.org/docs/current/transaction-iso.html>
- `INSERT ... ON CONFLICT`: <https://www.postgresql.org/docs/current/sql-insert.html>
- Heap-only tuples (HOT): <https://www.postgresql.org/docs/current/storage-hot.html>
- `VACUUM` and routine vacuuming: <https://www.postgresql.org/docs/current/sql-vacuum.html>, <https://www.postgresql.org/docs/current/routine-vacuuming.html>
- `pg_stat_user_tables` (`n_tup_upd`, `n_tup_hot_upd`, `n_dead_tup`): <https://www.postgresql.org/docs/current/monitoring-stats.html>
- Storage parameters (`fillfactor`): <https://www.postgresql.org/docs/current/sql-createtable.html>
