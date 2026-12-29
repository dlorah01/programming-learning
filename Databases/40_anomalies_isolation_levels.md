---
layout: default
title: "Lesson 40 — Anomalies and Isolation Levels"
---

# Lesson 40 — Anomalies and Isolation Levels

**Module 15 — Concurrency** · Lesson 1 of 4
**Prerequisites:** [Lesson 38](38_transactions_acid.md) (transactions, the isolation preview), [Lesson 39](39_transaction_design.md) (retries, timeouts, idempotency).
**Next:** Lesson 41 — MVCC and Tuple Visibility in PostgreSQL (see [roadmap](00_roadmap.md)).

**Scope:** what **concurrency anomalies** are (dirty read, non-repeatable read, phantom read, lost update, write skew); the four **SQL-standard isolation levels** and what PostgreSQL actually implements; how to choose and set a level; **reproductions with two sessions** on PostgreSQL 16.15; **serialization failures** (SQLSTATE 40001) and why serializable code must retry. *How* snapshots work is Lesson 41; **locks and `SELECT ... FOR UPDATE`** are Lesson 42; **optimistic and pessimistic patterns** are Lesson 43.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards (Meridian tables were not touched). Each two-session test used two separate `psql` processes with `pg_sleep` to force the interleaving. Each scenario was run **once**; timing-sensitive outcomes (which of two sessions is cancelled) are noted where they matter. I make no performance claims.

---

## 0. Retrieval warm-up

1. In Lesson 38, what was visible to a second session while the first had an uncommitted insert?
2. In Lesson 39, which SQLSTATE values did the lesson say are worth retrying?
3. In Lesson 38, what did the default isolation level appear as?
4. Predict: if two sessions both read a balance of 100 and then each writes a new value, what can go wrong? (Answer in 4.)

## 1. Anomalies

An **anomaly** is a result that could not have happened if the transactions had run **one after another**.

| Anomaly | What happens |
|---|---|
| **Dirty read** | read data another transaction has not committed (and may roll back) |
| **Non-repeatable read** | read the same row twice in one transaction and get different values (another transaction committed in between) |
| **Phantom read** | run the same filtered query twice and get a different **set of rows** |
| **Lost update** | two transactions read a value, each computes a new one, the later write silently overwrites the earlier |
| **Write skew** | two transactions each read an overlapping set, then each write a **different** row; each was valid alone, together they break an invariant |

## 2. The standard levels, and what PostgreSQL does

**[Standard]** defines four levels by which of dirty read, non-repeatable read and phantom read they **permit**:

| Level | Dirty read | Non-repeatable read | Phantom |
|---|---|---|---|
| READ UNCOMMITTED | permitted | permitted | permitted |
| READ COMMITTED | no | permitted | permitted |
| REPEATABLE READ | no | no | permitted |
| SERIALIZABLE | no | no | no |

**[PG]** (documented; I checked the observable consequences below):

- `READ UNCOMMITTED` is accepted but **behaves as `READ COMMITTED`**. There are no dirty reads in PostgreSQL.
- `READ COMMITTED` is the **default** (`SHOW default_transaction_isolation` gave `read committed`).
- `REPEATABLE READ` is **snapshot isolation**: stronger than the standard requires (no phantoms, observed), but **write skew is possible**.
- `SERIALIZABLE` uses **Serializable Snapshot Isolation (SSI)**: it detects dangerous patterns and cancels one transaction with a **serialization failure**. It does not take blocking read locks for this.

The standard's table describes what is **allowed**, not what each product prevents. Do not infer PostgreSQL's behaviour from the table; use the experiments.

## 3. Setting the level

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ;           -- one transaction
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;    -- before the first query of the transaction
SET default_transaction_isolation = 'repeatable read';   -- session default
BEGIN ISOLATION LEVEL SERIALIZABLE READ ONLY DEFERRABLE; -- see 9
```

Observed:

- `SET TRANSACTION ISOLATION LEVEL serializable` **after** a `SELECT 1` in the block failed: `SET TRANSACTION ISOLATION LEVEL must be called before any query`.
- `SET default_transaction_isolation = 'repeatable read'` made `SHOW transaction_isolation` report `repeatable read`.
- `BEGIN ISOLATION LEVEL READ UNCOMMITTED` reported `read uncommitted` in `SHOW transaction_isolation` even though it behaves as read committed (next section).

## 4. Reproductions

Setup: `k.a(id int primary key, bal int)` with rows `(1, 100)` and `(2, 100)`. In each test, session A is a transaction that reads, sleeps, reads again; session B changes data in between.

### 4.1 Dirty read: not possible

B updated row 1 to 999 inside an open transaction. A, under `READ UNCOMMITTED`, read `bal` for row 1 and got **100**. (B then rolled back.) PostgreSQL does not expose uncommitted data at any level.

### 4.2 Non-repeatable read and phantom: at READ COMMITTED

A read `bal` (100) and `count(*)` (2); B committed `bal = bal + 1` on row 1 and inserted row 3; A read again and got **101** and **3**. At `READ COMMITTED` **each statement** sees the data committed when that statement started.

### 4.3 The same test at REPEATABLE READ

A read 100 and 2, B committed the same changes, A read again and got **100** and **2**. The transaction kept one **snapshot** for all its statements, so neither the changed value nor the new row appeared. (In PostgreSQL, `REPEATABLE READ` also prevents phantoms here, which the standard does not require.)

### 4.4 Lost update at READ COMMITTED

Both sessions read `bal = 100`. B (the foreground session) wrote 120 and committed. A, still working from its stale read, wrote 110 and committed. **Final value: 110**; B's update is gone. Nothing failed.

**Fix 1: let the database compute it.** Rerun with `UPDATE k.a SET bal = bal + 10 ...` in A and `bal = bal + 20 ...` in B: the second update **waited** for the first to commit, re-read the new row version, and the final value was **130** (100 + 10 + 20). A single atomic statement is the simplest defence (Lesson 43 covers more).

**Fix 2: use a higher level.** The same read-then-write test at `REPEATABLE READ`: A read 100; B committed 120; A's `UPDATE` failed with **`ERROR: could not serialize access due to concurrent update`**; the table kept B's 120. Nothing was lost, but **A must be retried** by the application.

### 4.5 Write skew

Table `k.oc(id, name, oncall)` with two rows both `oncall = true`. Invariant: **at least one person stays on call.** Each transaction first counts `WHERE oncall` (2), sleeps, then sets *its own* row to false. Result by level:

| Level | Errors | Rows still on call |
|---|---|---|
| READ COMMITTED | none | **0** (invariant broken) |
| REPEATABLE READ | none | **0** (invariant broken) |
| SERIALIZABLE | one session failed | **1** |

At `SERIALIZABLE` the failing session received `ERROR: could not serialize access due to read/write dependencies among transactions`, `DETAIL: Reason code: Canceled on identification as a pivot, during write.`, `HINT: The transaction might succeed if retried.` Which of the two sessions is cancelled depends on timing; I saw the later one fail in both runs but do not rely on that.

### 4.6 Phantom-style write skew (inserts)

Table `k.bk(room, slot)`; each transaction counts bookings for room 1 (0), sleeps, then inserts its own booking. At `REPEATABLE READ` **both** inserts committed (**2 rows**); at `SERIALIZABLE` one session got the same read/write-dependency error and **1 row** remained. A constraint would not catch this unless it expresses "at most N per room" in a way the database can enforce (Lesson 23); otherwise use `SERIALIZABLE` or a lock (Lesson 42).

### 4.7 `SELECT ... FOR UPDATE` at READ COMMITTED re-checks the row

Both rows `oncall = true`. B updated row 1 to false and held its transaction open. A plain `SELECT id ... WHERE oncall` in another session returned **1, 2** (old snapshot), and returned **2** after B committed. A `SELECT id ... WHERE oncall ORDER BY id FOR UPDATE` started while B was open **waited**, and after B committed returned only **2**: the locked row was re-evaluated against the filter and dropped. Locking reads see the **latest committed** version, not the statement snapshot (details in Lessons 41 and 42).

At `REPEATABLE READ`, `SELECT ... FOR UPDATE` on a row that another transaction had updated and committed **after** my snapshot failed with `could not serialize access due to concurrent update` (observed once).

## 5. Choosing a level

A practical way to think (these are design guidelines, not measurements):

| Level | Behaviour to expect | Application consequence |
|---|---|---|
| READ COMMITTED (default) | each statement sees fresh committed data; lost updates and write skew possible | write atomic statements; use locks or constraints for invariants |
| REPEATABLE READ | one snapshot per transaction; update conflicts raise 40001; write skew possible | **retry** on 40001; good for consistent multi-query reports |
| SERIALIZABLE | as if one at a time; may cancel with 40001 even without a direct row conflict | **retry** on 40001; keep transactions short; test under concurrency |

For reports that run several queries and must agree with each other, `REPEATABLE READ` (or `SERIALIZABLE READ ONLY DEFERRABLE`) gives one consistent snapshot, at the cost of the long-snapshot effects in Lesson 39.

## 6. Serialization failures and retries

SQLSTATE **40001** means "retry this transaction". Observed messages: `could not serialize access due to concurrent update` (repeatable read and serializable) and `could not serialize access due to read/write dependencies among transactions` (serializable). The hint says the transaction *might* succeed if retried; it is not a guarantee.

Application rules (Lesson 39 gave the checklist):

- Retry the **whole transaction**, from `BEGIN`.
- Bound attempts, add backoff with jitter.
- Do not perform external side effects until the transaction commits (outbox).
- An error can appear at **any statement, including `COMMIT`**. I did not test a failure at `COMMIT` in this lesson; the documentation says serializable failures can occur there, so handle it.
- Serializable correctness assumes **all** transactions that touch the invariant use serializable; mixing levels weakens the guarantee (documented, not tested).

## 7. Read-only and deferrable

**[PG]** `BEGIN ISOLATION LEVEL SERIALIZABLE READ ONLY DEFERRABLE` gave `transaction_read_only = on` and `serializable` in my test (`SHOW`). Documentation: a deferrable read-only serializable transaction may **wait** at its start for a safe snapshot, and then runs without risk of being cancelled; useful for long reports. I did not test the waiting.

## 8. Meridian applications

- **Order totals report** over `orders`/`order_items`: several queries that must agree → `REPEATABLE READ` read-only transaction.
- **Stock decrement** for `products`: atomic `UPDATE ... SET stock = stock - n WHERE stock >= n` (Lesson 43 patterns) rather than read-then-write.
- **"At most one active status"** or "capacity per project" rules: a unique partial index (Lesson 31) where it fits, otherwise `SERIALIZABLE` with retries or a lock (Lesson 42).

## 9. Hands-on

**9.1** Show there are no dirty reads under `READ UNCOMMITTED`.
**9.2** Reproduce 4.2 and 4.3 and compare the second reads.
**9.3** Reproduce the lost update (4.4), then fix it with an atomic `UPDATE`.
**9.4** Reproduce the `REPEATABLE READ` update conflict and record the error text.
**9.5** Reproduce write skew at the three levels (4.5); report rows left.
**9.6** Reproduce the insert variant (4.6).
**9.7** Compare `FOR UPDATE` and plain `SELECT` as in 4.7.
**9.8** Set the level after a query and read the error.

## 10. Incorrect examples

```sql
-- 1. Read-modify-write in the application at READ COMMITTED
SELECT bal FROM acct WHERE id = 1;       -- app computes bal - 10
UPDATE acct SET bal = 90 WHERE id = 1;   -- overwrites a concurrent change
```
Lost update (4.4). Use `SET bal = bal - 10`.

```sql
-- 2. Assuming REPEATABLE READ prevents all anomalies
```
It permits write skew (4.5: it ended with 0 on call).

```sql
-- 3. SERIALIZABLE with no retry
```
A 40001 error becomes a user-facing failure and the work is lost.

```sql
-- 4. Choosing the level after a query
BEGIN; SELECT 1; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
```
Error: must be called before any query.

```sql
-- 5. Retrying only the failing statement after 40001
```
The transaction is aborted; start again from `BEGIN`.

## 11. Common misconceptions

- "READ UNCOMMITTED lets me read dirty data": not in PostgreSQL (4.1).
- "Higher level = always slower or always safer": higher levels trade retries and possible cancellations for stronger guarantees; I measured no speed.
- "Serializable means no errors": it means **errors you must retry**.
- "A transaction sees the database as of its `BEGIN`": under read committed each statement sees its own start; under repeatable read the snapshot is fixed at the **first query**, not necessarily at `BEGIN` (documented; I did not test).
- "`FOR UPDATE` reads from my snapshot": it reads the latest committed version (4.7).

## 12. Performance and security implications

- Serializable and repeatable read can cancel transactions under contention; the cost is retry work. I did not measure it.
- Long snapshots hold back cleanup (Lesson 39); a long `REPEATABLE READ` report has that effect.
- Isolation is also an **integrity** control: a broken invariant such as "nobody on call" can be a security or compliance problem. Enforce it where the database can (constraints, serializable) and test it under concurrency.

## 13. Connections

- Lesson 23 (constraints) · Lesson 31 (partial unique indexes) · Lesson 38 (transactions, preview) · Lesson 39 (timeouts, retries, long snapshots) · Lesson 41 (snapshots and visibility) · Lesson 42 (locks, `FOR UPDATE`, deadlocks) · Lesson 43 (optimistic and pessimistic patterns) · Lesson 51 (replicas and read consistency).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the five anomalies in section 1 in one sentence each.
- **B2.** Which isolation level is the PostgreSQL default?
- **B3.** What SQLSTATE means "retry the transaction"?

**Predict the output**
- **P1.** Session A (`READ COMMITTED`) reads `count(*)`; B inserts and commits; A reads `count(*)` again. What does A see? Repeat for `REPEATABLE READ`.
- **P2.** Two sessions both run `UPDATE t SET n = n + 1 WHERE id = 1` at `READ COMMITTED`, starting with `n = 0`. What is the final value?
- **P3.** At `REPEATABLE READ`, A reads row 1, B updates it and commits, A then updates row 1. What happens?

**Query correction**
- **Q1.** `SELECT stock INTO s ...; UPDATE products SET stock = s - 1 ...` loses updates under concurrency. Rewrite it.
- **Q2.** `BEGIN; SELECT 1; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;` fails. Fix it.
- **Q3.** An application catches a serialization error and re-executes only the last statement. What is wrong?

**Intermediate (lab)**
- **I1.** Reproduce 4.2 and 4.3 on a scratch table and write down both second reads.
- **I2.** Reproduce the write skew in 4.5 at the three levels.
- **I3.** Add a constraint or index that would stop the double booking in 4.6, if one exists; explain if none does.

**Advanced**
- **A1.** Design a ticket-booking transaction for "at most 100 seats" and compare three solutions: serializable with retry, a lock, and a counter row updated atomically.
- **A2.** Explain why mixing a serializable transaction with a `READ COMMITTED` writer touching the same invariant weakens the guarantee.

**Debugging**
- **D1.** A nightly report shows order totals that disagree between two queries in the same job. Diagnose and fix.
- **D2.** After moving to `SERIALIZABLE`, users see intermittent "could not serialize access" errors. List the changes you make.

**Interview**
- **V1.** What is the difference between read committed and repeatable read in PostgreSQL?
- **V2.** What is write skew and which levels prevent it?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** Dirty read: uncommitted data seen. Non-repeatable: same row read twice, different value. Phantom: same filter, different rows. Lost update: later write overwrites earlier based on a stale read. Write skew: two transactions write different rows after reading overlapping data and together break an invariant.
**B2.** `READ COMMITTED` (observed).
**B3.** 40001 (serialization failure); also 40P01 for deadlocks (Lesson 42).
**P1.** `READ COMMITTED`: the new count; `REPEATABLE READ`: the old count (observed pattern 4.2/4.3).
**P2.** 2: the second update waits and re-reads the new version (observed pattern 4.4, fix 1).
**P3.** `ERROR: could not serialize access due to concurrent update` (observed).
**Q1.** `UPDATE products SET stock = stock - 1 WHERE id = $1 AND stock > 0` and check the affected row count.
**Q2.** Move the level into `BEGIN ISOLATION LEVEL SERIALIZABLE` or issue `SET TRANSACTION` first.
**Q3.** The transaction is aborted; retry from `BEGIN`.
**I1.** Expect 101 versus 100 and 3 versus 2 style differences (read committed shows the new data; repeatable read does not).
**I2.** Expect rows-on-call 0, 0, 1 and an error at serializable (as observed).
**I3.** A unique index can stop duplicate `(room, slot)` pairs, but not "at most N per room" without a different design (for example a per-room counter row or constraint trigger with locking); at `SERIALIZABLE` the read/write dependency is detected.
**A1.** Counter row `UPDATE ... SET taken = taken + 1 WHERE room = $1 AND taken < 100` is the simplest correct approach; the lock approach locks the room row first (Lesson 42); serializable needs retries and must be used by all writers.
**A2.** SSI only tracks dependencies among serializable transactions; a read committed writer is outside its protection (documented).
**D1.** Each statement saw a different committed state at read committed. Run the report in one `REPEATABLE READ` read-only transaction (or a deferrable serializable one).
**D2.** Add bounded retry with backoff in the data layer, shorten transactions, avoid touching more rows than needed, and check that all transactions on the invariant use serializable.
**V1.** Per statement versus per transaction snapshots; repeatable read errors on conflicting updates.
**V2.** Two transactions write different rows after overlapping reads; only `SERIALIZABLE` prevented it in my tests.

</details>

## 15. Interview preparation

**Q1. "List the isolation levels and what PostgreSQL does with each."** Four names; RU behaves as RC; RR is snapshot isolation; SERIALIZABLE is SSI. *Evaluates:* accuracy.
**Q2. "What is a lost update and how do you prevent it?"** Stale read-modify-write; atomic `UPDATE`, locks, higher level with retry. *Evaluates:* practical fixes.
**Q3. "What is write skew?"** Two transactions, different rows, shared invariant. *Evaluates:* depth.
**Q4. "Does REPEATABLE READ prevent phantoms in PostgreSQL?"** Yes in the observed read test, but write skew with inserts remains (4.6). *Evaluates:* nuance.
**Q5. "What must code do at SERIALIZABLE?"** Retry on 40001, whole transaction, bounded. *Evaluates:* production readiness.
**Q6. "Why not use SERIALIZABLE everywhere?"** Retries, cancellations under contention; I do not claim a number. *Evaluates:* trade-offs.
**Q7. "Can a dirty read happen in PostgreSQL?"** No. *Evaluates:* PostgreSQL specifics.

## 16. Practical challenge

On a scratch schema build a **seat reservation** model and test it at each level:

1. Tables `rooms(id, capacity)` and `bookings(id, room_id, guest, created_at)`.
2. A function `book(room, guest)` that refuses when the room is full.
3. Implement it three ways: (a) naive count-then-insert, (b) a counter column updated atomically, (c) the naive version at `SERIALIZABLE` with a retry wrapper in your client script.
4. A two-session test that tries to book the last seat concurrently; record which versions overbook.
5. A short note on which you would ship and why, including the effect on a long report that runs concurrently.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the building blocks on small tables: no dirty reads, non-repeatable read and phantom at read committed, stable snapshot at repeatable read, lost update and its two fixes, write skew with updates and inserts at three levels, `FOR UPDATE` re-check, `SET TRANSACTION` ordering. **Not run:** the `rooms`/`bookings` schema, the three implementations as a whole, and the retry wrapper. Expected from the experiments: (a) overbooks at read committed and repeatable read (analogue of 4.6); (b) does not overbook because the counter update waits and re-checks; (c) one of two concurrent bookings fails with 40001 and succeeds on retry only if the room still has space. Your answer should show the actual error text from your run, not mine, and state that the report effect (long snapshot) was not measured here.

</details>

## 17. Key takeaways

- Anomalies: dirty read, non-repeatable read, phantom, lost update, write skew.
- PostgreSQL has **no dirty reads**; `READ UNCOMMITTED` behaves as `READ COMMITTED` (observed: 100 not 999).
- `READ COMMITTED` (default): second read changed 100 → 101 and count 2 → 3; `REPEATABLE READ`: unchanged.
- Lost update: final 110 and a vanished 120 at read committed; atomic `bal = bal + n` gave 130; repeatable read gave a 40001 error and the table kept 120.
- Write skew left **0** on call at read committed and repeatable read; **1** at serializable (with a 40001 error).
- Insert write skew: 2 rows at repeatable read, 1 at serializable.
- `FOR UPDATE` re-checks the filter against the latest committed row (returned only id 2).
- Serializable and repeatable read require **retries of the whole transaction**.

## 18. References

- Transaction isolation (levels, anomalies, PostgreSQL behaviour): <https://www.postgresql.org/docs/current/transaction-iso.html>
- Concurrency control introduction (MVCC): <https://www.postgresql.org/docs/current/mvcc-intro.html>
- Serialization failure handling: <https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html>
- `SET TRANSACTION` and `BEGIN` (levels, `READ ONLY`, `DEFERRABLE`): <https://www.postgresql.org/docs/current/sql-set-transaction.html>, <https://www.postgresql.org/docs/current/sql-begin.html>
- Explicit locking (`FOR UPDATE`): <https://www.postgresql.org/docs/current/explicit-locking.html>
- Error codes (class 40): <https://www.postgresql.org/docs/current/errcodes-appendix.html>
- Runtime setting `default_transaction_isolation`: <https://www.postgresql.org/docs/current/runtime-config-client.html>
