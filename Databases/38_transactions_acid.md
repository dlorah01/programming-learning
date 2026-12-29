---
layout: default
title: "Lesson 38 — Transactions, ACID, Savepoints and Rollback Behavior"
---

# Lesson 38 — Transactions, ACID, Savepoints and Rollback Behavior

**Module 14 — Transactions and ACID** · Lesson 1 of 2
**Prerequisites:** [Lesson 04](04_sql_landscape_ddl_dml.md) (DDL/DML), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints, deferrable constraints), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (`now()` is transaction time, `CONCURRENTLY`), [Lesson 28](28_sequences_generated_schemas.md) (sequences are non-transactional, unlogged tables), [Lesson 29](29_functions_procedures_triggers.md) (procedures that commit, exception blocks).
**Next:** Lesson 39 — Transaction Design, Long-Running Transactions and Application Management (see [roadmap](00_roadmap.md)).

**Scope:** what a **transaction** is in PostgreSQL; **autocommit**; `BEGIN`/`COMMIT`/`ROLLBACK`; the four **ACID** properties and how PostgreSQL delivers each, with evidence; the **aborted-transaction state**; **savepoints** and subtransactions; what is and is not transactional (DDL, sequences, side effects); statements that cannot run in a transaction block; transaction characteristics (`READ ONLY`, `SET LOCAL`, `COMMIT AND CHAIN`); two-phase commit (disabled by default); and crash recovery. **Isolation levels and anomalies** are Lesson 40; **MVCC internals** Lesson 41; **locks** Lesson 42; **WAL and checkpoints** Lesson 44; **long transactions** Lesson 39.

Labels: **[Standard]** (SQL standard), **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in scratch schemas that I dropped afterwards, except one side effect: the `departments` identity sequence in Meridian advanced by one when I tested an open insert (no row remains; see Lesson 28 for why). Multi-session tests used separate `psql` processes. The crash test used `kill -9` on the throwaway cluster. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 24, what does `now()` return inside a transaction, and what does `clock_timestamp()` return?
2. In Lesson 28, are sequence increments rolled back? Why?
3. In Lesson 23, when is a `DEFERRABLE INITIALLY DEFERRED` constraint checked?
4. Predict: after an error inside `BEGIN ... COMMIT`, what does `COMMIT` do? (Answer in 3.)

## 1. What a transaction is

**[Standard]** A transaction is a unit of work that either **happens completely or not at all**, and whose intermediate states are hidden from others. **[PG]** Every SQL statement runs inside a transaction. Outside an explicit block, each statement is its own transaction (**autocommit**).

```sql
BEGIN;            -- or START TRANSACTION
  ...statements...
COMMIT;           -- make permanent       (END is a synonym)
-- or ROLLBACK;   -- discard everything since BEGIN
```

Observed:

- Two separate `SELECT pg_current_xact_id()` statements in autocommit returned **different** transaction ids (each statement was its own transaction); two inside one `BEGIN ... COMMIT` returned the **same** id.
- `now() = now()` is true inside one statement and inside a block (Lesson 24).
- A client that **disconnects with an open transaction** loses it: after a session ran `BEGIN; INSERT ...` and ended, the row did not exist (count 0). The server rolls back what was never committed.
- `pg_xact_status(xid)` reports `in progress` for the current transaction, `committed` after commit and `aborted` after rollback (observed in a `BEGIN` block; for an autocommit `SELECT` the id was already `committed` by the time I asked).

A transaction gets a **transaction id** only when it first writes (observed: after `COMMIT AND CHAIN`, `pg_current_xact_id_if_assigned()` was NULL until a write). Read-only transactions do not consume ids.

## 2. ACID in PostgreSQL

### 2.1 Atomicity

**Statement atomicity:** `INSERT INTO acct SELECT ... UNION ALL SELECT 1, 0` (the last row duplicates a primary key) failed with `duplicate key value violates unique constraint` and **none** of the eight rows was inserted (count stayed 2).

**Transaction atomicity:** in a block, the first `UPDATE` succeeded, the second violated a `CHECK`; a following `SELECT 1` was refused, and `COMMIT` ended the transaction without applying anything: both balances were unchanged (100 and 50). (psql normally reports the command tag `ROLLBACK` in this case; I ran quietly and did not see it.)

**Routine atomicity:** a `DO` block that inserted a row and then evaluated `1/0` left **0** rows: the error aborted the whole statement (Lesson 29).

### 2.2 Consistency

Consistency means constraints and rules hold at **commit** (and, for immediate constraints, after each statement). PostgreSQL guarantees the **declared** rules; business rules you did not declare are your responsibility (Lessons 22, 29).

Observed with a deferrable foreign key:

```sql
BEGIN;
INSERT INTO c VALUES (1, 99);      -- parent 99 does not exist
SELECT 'still in tx, no error yet';
COMMIT;                            -- ERROR: insert or update on table "c" violates foreign key constraint "c_p_id_fkey"
```

The failure came **at `COMMIT`**, and the row was not saved (`count = 0`). Inserting the parent before `COMMIT` made the same block succeed. `SET CONSTRAINTS ALL IMMEDIATE` moved the check back to the statement. So `COMMIT` itself can fail; applications must handle errors on commit (Lesson 39).

### 2.3 Isolation (preview)

The default level is **read committed** (observed `default_transaction_isolation`). Two sessions: while session A had an uncommitted `INSERT`, session B counted **0** rows; after A's commit, B counted **1**. A concurrent insert of a **duplicate key** made B wait: with `lock_timeout = 1s`, B failed with `canceling statement due to lock timeout` (context: `while inserting index tuple ... in relation "d_pkey"`); after A rolled back, B's insert of the same key succeeded. Isolation levels, the anomalies they allow and PostgreSQL's snapshot model are Lessons 40–41; waiting and locks are Lesson 42.

### 2.4 Durability

At `COMMIT`, PostgreSQL writes a commit record to the **write-ahead log (WAL)** and, by default, waits for it to be flushed to disk (`synchronous_commit = on`, `fsync = on`, both observed). After that, a crash cannot lose the transaction.

**Crash test** (throwaway cluster): a session inserted id 10 inside an open transaction and stayed open; another session committed id 11; I then killed every PostgreSQL process with `kill -9`. After restart the log said `database system was not properly shut down; automatic recovery in progress` followed by `redo starts` / `redo done`, and the table contained the rows **committed before the crash (1, 2, 11)** and **not** id 10 (uncommitted). WAL replay restored committed work; uncommitted work simply never became visible. (The restart also needed me to delete a stale socket lock file left by `kill -9`: an artifact of my test, not of PostgreSQL.)

`synchronous_commit` can be relaxed (`off`, `local`, `remote_write`, ...). Observed: `SET LOCAL synchronous_commit = off` works per transaction and reverts at commit. The documented trade-off: with `off`, a crash can lose the **most recent committed** transactions (a short window) but never corrupts the database, and committed transactions still appear in order. I did not test the loss window. WAL itself is Lesson 44.

## 3. The aborted-transaction state

After any error inside an explicit block, the transaction is **aborted**: every further statement fails with `current transaction is aborted, commands ignored until end of transaction block` until `ROLLBACK` (or `COMMIT`, which then rolls back instead of committing). PostgreSQL does not continue past an error in a block unless you use a **savepoint**.

`psql` has `ON_ERROR_STOP` (stop a script at the first error) and `ON_ERROR_ROLLBACK` (wrap each statement in an implicit savepoint so a failure doesn't abort the block); I did not test these settings. A script run without `ON_ERROR_STOP` keeps executing after errors, as in my experiments, which is dangerous for migrations (Lesson 52).

## 4. Savepoints and subtransactions

```sql
SAVEPOINT s1;
...
ROLLBACK TO [SAVEPOINT] s1;   -- undo work since s1, keep the transaction (and s1) alive
RELEASE [SAVEPOINT] s1;       -- forget s1 (work is kept)
```

Observed in one block on `acct(1: 100, 2: 50)`:

```
UPDATE ... id 1: -10                      -- kept
SAVEPOINT s1;
UPDATE ... id 2: -500                     -- ERROR: check constraint violated  (transaction would be aborted)
ROLLBACK TO SAVEPOINT s1;                 -- transaction usable again
UPDATE ... id 2: +10
SAVEPOINT s2;  INSERT (1, 5);             -- ERROR: duplicate key
ROLLBACK TO s2;  RELEASE SAVEPOINT s1;  COMMIT;
-- final balances: id 1 = 90, id 2 = 60
```

Rules observed:

- `ROLLBACK TO a` **keeps `a`** but **destroys savepoints created after it**: after `SAVEPOINT a; SAVEPOINT b; ROLLBACK TO a;` the statement `ROLLBACK TO b` failed with `savepoint "b" does not exist`.
- `RELEASE a` destroys it: `SAVEPOINT a; RELEASE a; ROLLBACK TO a` failed with `savepoint "a" does not exist`.
- The top-level transaction id stayed the same after a savepoint (observed through `pg_current_xact_id()`); internally savepoints are **subtransactions** with their own ids (documented, not displayed here).

Where savepoints appear implicitly: PL/pgSQL `BEGIN ... EXCEPTION ... END` blocks (Lesson 29: observed: the inner failing insert was undone, the outer inserts 2 and 3 survived), some drivers/ORMs (a "nested transaction" feature) and psql's `ON_ERROR_ROLLBACK`.

**Cost:** each subtransaction uses transaction-id machinery; the documentation warns that a backend with more than 64 subtransactions in one transaction overflows a per-backend cache and can slow other sessions' visibility checks. I did not test this; avoid creating a savepoint per row in a large loop unless you have measured it (Lesson 39 returns to this).

## 5. What rolls back and what does not

| Item | Rolled back? | Evidence |
|---|---|---|
| Row changes (`INSERT/UPDATE/DELETE`) | yes | Section 2 |
| **DDL** (`CREATE TABLE`, `ALTER TABLE`, `TRUNCATE`) **[PG]** | **yes** | observed below |
| Sequence increments (`nextval`, identity) | **no** | Lesson 28 (gaps); the `departments` identity advanced after my open-insert test |
| Locks | released at end | Lesson 42 |
| External side effects (emails, HTTP calls from a function, files) | **no** | outside the database |
| `NOTIFY` | delivered only on commit | documented, not tested here (Lesson 47) |
| Temporary tables | follow the same rule (created in a transaction vanish on rollback) | documented |

**Transactional DDL** (observed): in one block `CREATE TABLE tmpd`, `ALTER TABLE acct ADD COLUMN note text`, `TRUNCATE acct`; inside the block `count(*)` returned **0**; after `ROLLBACK`: the 2 rows were back, `note` column absent, `to_regclass('k.tmpd')` NULL. Many other databases implicitly commit before DDL; PostgreSQL does not (this makes safe migrations possible, Lesson 52). DDL still takes strong locks (Lesson 42).

### 5.1 Commands that cannot run inside a transaction block

Observed errors:

```
CREATE INDEX CONCURRENTLY ...  -> ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block
VACUUM acct                    -> ERROR: VACUUM cannot run inside a transaction block
CREATE DATABASE zz             -> ERROR: CREATE DATABASE cannot run inside a transaction block
```

Also (documented): `REINDEX ... CONCURRENTLY`, `ALTER SYSTEM`, `DROP DATABASE`, `CREATE TABLESPACE`. A migration tool that wraps every file in a transaction must treat these specially.

## 6. Transaction characteristics

```sql
BEGIN READ ONLY;                         -- INSERT then fails: ERROR: cannot execute INSERT in a read-only transaction
BEGIN ISOLATION LEVEL ...;               -- Lesson 40
SET LOCAL work_mem = '64MB';             -- observed: 64MB inside the block, 4MB after COMMIT
SET work_mem = '32MB'; ROLLBACK;         -- observed: the plain SET was rolled back too (work_mem back to 4MB)
COMMIT AND CHAIN;                        -- [PG 12+] commit and immediately start a new transaction with the same characteristics
```

`SET` (without `LOCAL`) inside a transaction is undone by `ROLLBACK` (observed) but persists after `COMMIT`; `SET LOCAL` always ends with the transaction. `COMMIT AND CHAIN` in the experiment started a new transaction with no id assigned yet.

## 7. Two-phase commit

`PREPARE TRANSACTION 'id'` (distributed transactions, **[PG]**) is **disabled by default**: observed `ERROR: prepared transactions are disabled` (`HINT: Set max_prepared_transactions to a nonzero value`; value observed 0). A prepared transaction survives restarts and holds locks until `COMMIT PREPARED` or `ROLLBACK PREPARED`; forgotten ones block vacuum (documented, Lesson 39). Leave it off unless a transaction manager needs it.

## 8. Seeing transactions

```sql
SELECT state, backend_xid IS NOT NULL AS has_xid, backend_xmin IS NOT NULL AS has_xmin, xact_start, query
FROM pg_stat_activity WHERE datname = current_database();
```

Observed (separate sessions held open by a shell `sleep`):

| Session | `state` | `has_xid` | `has_xmin` |
|---|---|---|---|
| `BEGIN; SELECT 1;` and waiting | `idle in transaction` | false | false |
| `BEGIN; INSERT ...;` and waiting | `idle in transaction` | **true** | |
| a running `SELECT pg_sleep(4)` inside a block | `active` | false | true |

An **idle-in-transaction** session that has written holds locks and an id; one that only read (read committed) holds neither id nor snapshot. These are the sessions that cause trouble in Lesson 39.

## 9. Design guidance

1. Keep transactions **short** and group statements that must succeed together.
2. Always handle errors at `COMMIT` (deferred constraints, serialization failures later).
3. Use savepoints deliberately (per unit of retryable work), not per row.
4. Treat sequences and external side effects as non-transactional; do side effects **after** commit (outbox pattern, Lesson 39).
5. Use transactional DDL for migrations, but know which commands cannot be wrapped.
6. Never leave sessions `idle in transaction`.
7. Set `ON_ERROR_STOP` for scripts.

## 10. Meridian applications

- Placing an order involves `orders`, `order_items` and stock/total updates (Lessons 22, 26): one transaction.
- An invoicing job commits in batches (procedures, Lesson 29) so a failure doesn't lose all progress and long locks are avoided.
- The deferred constraint triggers from Lesson 29 ("at least one line") are only enforced at commit, so the application must be ready for a `COMMIT` error.

## 11. Hands-on

**11.1** Compare `pg_current_xact_id()` in autocommit and in a block.
**11.2** Reproduce the failing multi-row `INSERT` and the aborted block; check balances.
**11.3** Repeat 11.2 with savepoints; check that `ROLLBACK TO` keeps the transaction usable.
**11.4** Test `ROLLBACK TO a` followed by `ROLLBACK TO b` and the `RELEASE` case.
**11.5** Run DDL and `TRUNCATE` in a block and roll back.
**11.6** Try `CREATE INDEX CONCURRENTLY` and `VACUUM` in a block.
**11.7** Build the deferred foreign key and watch where the error occurs.
**11.8** In two terminals, show that uncommitted rows are invisible and that a duplicate key waits.
**11.9** On a throwaway cluster only: crash it with `kill -9` and confirm what survives.
**11.10** Use `pg_stat_activity` to find an `idle in transaction` session.

## 12. Incorrect examples

```sql
-- 1. Ignoring errors in a script
INSERT ...; INSERT ...(fails); INSERT ...;     -- without ON_ERROR_STOP the rest runs

-- 2. Continuing after an error in a block
BEGIN; UPDATE ...(fails); SELECT 1;            -- ERROR: current transaction is aborted

-- 3. A savepoint per row of a million-row load (cost unmeasured, documented warning)

-- 4. Doing external side effects before COMMIT
BEGIN; ... send_email(); COMMIT;               -- the email cannot be rolled back

-- 5. Wrapping non-transactional commands
BEGIN; CREATE INDEX CONCURRENTLY ...;          -- ERROR (observed)

-- 6. Leaving a session open after BEGIN
BEGIN; INSERT ...;                             -- idle in transaction holding an id and locks
```

## 13. Common misconceptions

- "Without BEGIN there is no transaction." Every statement is a transaction (autocommit).
- "ROLLBACK undoes everything." Not sequences or external effects.
- "DDL commits implicitly." Not in PostgreSQL (observed rollback of `CREATE`/`ALTER`/`TRUNCATE`).
- "`COMMIT` can't fail." It failed on a deferred foreign key.
- "An error in a block just skips that statement." The whole transaction is aborted unless you used a savepoint.
- "Savepoints are free." They are subtransactions with documented limits.
- "Durable means on disk immediately." By default the commit waits for a WAL flush, which `synchronous_commit` can relax.

## 14. Performance and security implications

- **Performance:** commit cost is dominated by WAL flush (not measured); batching statements in one transaction reduces flushes; excessive subtransactions and long idle transactions harm other sessions (documented, Lesson 39); aborted work still leaves dead tuples (Lesson 33).
- **Security:** a rolled-back transaction can still leave traces (sequence values, logs, statistics, side effects); `pg_stat_activity.query` can show other users' statements only to privileged roles (documented); prepared transactions hold locks and survive disconnects, so keep them disabled unless needed; do not log transaction contents containing secrets (Lesson 49).

## 15. Connections

- Lesson 23 (deferrable constraints) · Lesson 24 (transaction time, migrations) · Lesson 28 (sequences, unlogged) · Lesson 29 (procedures and exception blocks) · Lesson 33 (dead tuples from aborted work) · Lesson 39 (long transactions, retries, outbox) · Lesson 40 (isolation) · Lesson 41 (MVCC) · Lesson 42 (locks) · Lesson 44 (WAL) · Lesson 47 (`LISTEN`/`NOTIFY`) · Lesson 52 (migrations).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. List the four ACID properties with one sentence each.
- B2. What does PostgreSQL do with a statement outside `BEGIN`?
- B3. What is a savepoint for?

**Predict the output**
- P1. `BEGIN; INSERT (1); INSERT (1)(duplicate); INSERT (2); COMMIT;` on a table with a primary key: which rows exist afterwards? What does `COMMIT` do?
- P2. `BEGIN; SAVEPOINT a; SAVEPOINT b; ROLLBACK TO a; ROLLBACK TO b;` What happens on the last statement?
- P3. A deferred FK is violated inside a block. At which statement does the error appear?

**Query correction**
- Q1. A migration script runs 10 statements without `ON_ERROR_STOP`; statement 4 fails. What state is the database in and how do you prevent it?
- Q2. A job calls an external API inside a transaction and then fails on a constraint. What went wrong?
- Q3. A team wraps `CREATE INDEX CONCURRENTLY` in `BEGIN/COMMIT` for "safety". What happens and what do you do?

**Intermediate (lab)**
- I1. Write a bank-transfer function with two updates and a `CHECK (bal >= 0)`; show success, a failed transfer and a transfer with a savepoint-protected audit insert.
- I2. Demonstrate that a rolled-back `INSERT` consumed an identity value, and write a gap-tolerant design note.
- I3. In two sessions, show an uncommitted row's invisibility, a duplicate-key wait and its resolution on rollback and on commit (observe the error after commit).

**Advanced**
- A1. Design an outbox table so that "send an email" happens only after the order transaction commits; describe failure cases.
- A2. Measure (on a throwaway server) the difference in WAL generated by 1,000 single-row autocommit inserts versus one transaction of 1,000 rows, using `pg_wal_lsn_diff`; report your numbers.

**Debugging**
- D1. Users report that "orders disappear after errors". An ORM uses one transaction per request and catches exceptions. Hypothesise.
- D2. `pg_stat_activity` shows a session `idle in transaction` for two hours with an assigned id. What are the consequences and what do you do?

**Interview**
- V1. Explain ACID using a money transfer.
- V2. What happens to a transaction when the server crashes before and after `COMMIT` returns?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Atomicity: all or nothing. Consistency: declared rules hold at commit. Isolation: concurrent transactions don't see each other's partial work (to the chosen level). Durability: committed work survives crashes.
**B2.** Runs it as its own transaction (autocommit).
**B3.** To undo part of a transaction and continue.
**P1.** No rows (the duplicate aborted the transaction); `COMMIT` performs a rollback.
**P2.** `ERROR: savepoint "b" does not exist` (observed).
**P3.** At `COMMIT` (observed), unless the constraint was set immediate.
**Q1.** Statements 1–3 and 5–10 may have been applied; use `ON_ERROR_STOP`, `--single-transaction` or an explicit transaction.
**Q2.** The side effect is not transactional; use an outbox and send after commit.
**Q3.** It fails (observed); run it outside a transaction block and check for invalid indexes (Lesson 33).
**I1.** Use `BEGIN` ... `UPDATE` x2 ... `COMMIT`; a negative balance raises the check error; the audit insert runs inside a savepoint or an exception block.
**I2.** Expect the next identity to skip the rolled-back value (Lesson 28).
**I3.** Expect the second session's insert to fail with a unique violation after A commits (and succeed after A rolls back, as observed).
**A1.** Insert the order and an outbox row in one transaction; a worker reads committed outbox rows and sends; make sending idempotent.
**A2.** Expect more WAL (and more flushes) for autocommit; report measured bytes.
**D1.** The exception was caught but the transaction was already aborted; the ORM later rolls back everything, or commits nothing; use savepoints per unit of work or restructure.
**D2.** It holds locks and an id that can block vacuum and other writers; find and terminate it if needed (`pg_terminate_backend`), then fix the application (timeouts: `idle_in_transaction_session_timeout`, documented; Lesson 39).
**V1.** Debit and credit succeed together or not at all (A), balances stay non-negative (C), concurrent transfers don't see half-done states (I), and a committed transfer survives a crash (D).
**V2.** Before `COMMIT` returns, recovery makes it as if it never happened; after, the WAL replay restores it (observed crash test).

</details>

## 17. Interview preparation

**Q1. "What is ACID?"** Atomicity, consistency, isolation, durability; give examples with errors and crashes. *Evaluates:* fundamentals.
**Q2. "What happens after an error inside a transaction block?"** The transaction is aborted; only `ROLLBACK` (or `ROLLBACK TO` a savepoint) recovers. *Evaluates:* PostgreSQL specifics.
**Q3. "Is DDL transactional in PostgreSQL?"** Yes, mostly (observed); exceptions like `CREATE INDEX CONCURRENTLY`. *Evaluates:* migration awareness.
**Q4. "What does not roll back?"** Sequences and external side effects. *Evaluates:* correctness.
**Q5. "How does PostgreSQL guarantee durability?"** WAL flushed at commit; `synchronous_commit` can relax it. *Evaluates:* internals.
**Q6. "What are savepoints?"** Subtransactions allowing partial rollback; costs at scale. *Evaluates:* depth.
**Q7. "Can COMMIT fail?"** Yes (deferred constraints, serialization failures later, I/O errors). *Evaluates:* error handling.

## 18. Practical challenge

Implement a **money transfer service** in SQL on a scratch schema:

1. Tables `accounts(id, owner, balance CHECK >= 0)`, `transfers(id, from_id, to_id, amount, status, created_at)` and `audit(id, transfer_id, event, at)`.
2. A procedure `transfer(from, to, amount)` that debits, credits and records the transfer atomically.
3. An audit row written even when a transfer is **rejected** (insufficient funds) while the money movement is rolled back (use a savepoint or exception block).
4. A deferred constraint trigger that rejects a transfer row without two balancing movements (or another invariant of your choice).
5. A test script with at least eight scenarios including: success, insufficient funds, unknown account, same account, duplicate transfer id, a transfer interrupted by a simulated crash (throwaway server only), and a concurrent duplicate request (two sessions).
6. A note on what is **not** transactional in your design (sequence values, any external notification).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each building block on small tables: statement and transaction atomicity, savepoints, exception-block recovery, deferred constraint failure at commit, transactional DDL, crash recovery, a two-session unique-key wait. **Not run:** the transfer schema, the procedure, the audit-on-reject pattern as a whole, the invariant trigger, the concurrent-duplicate test as a script, and balance-race behaviour (two simultaneous transfers on one account; Lessons 40–43). A good answer keeps the audit insert **outside** the rolled-back savepoint (or writes it after rolling back to the savepoint), tests each scenario with expected error text, and states clearly that sequence gaps and external notifications are not rolled back.

</details>

## 19. Key takeaways

- Every statement is a transaction; an explicit block groups statements; an abandoned open transaction is rolled back (observed).
- **Atomicity:** a failing multi-row `INSERT` stored none of its rows; an error in a block aborts it entirely (`current transaction is aborted`); a `DO` block erred after one insert and left 0 rows.
- **Savepoints:** `ROLLBACK TO` keeps the transaction usable (balances 90/60 vs unchanged), keeps its own savepoint and destroys later ones; `RELEASE` destroys it.
- **DDL is transactional**; sequences are not; `CREATE INDEX CONCURRENTLY`, `VACUUM` and `CREATE DATABASE` cannot run in a block (observed).
- **Consistency:** a deferred foreign key failed at `COMMIT`; `COMMIT` can fail.
- **Isolation (preview):** default read committed; uncommitted rows invisible (0 vs 1); a duplicate key waits for the other transaction.
- **Durability:** after `kill -9`, committed rows (1, 2, 11) survived and the uncommitted one (10) did not; `synchronous_commit` and WAL explain why.
- `SET LOCAL`, `READ ONLY`, `COMMIT AND CHAIN`, disabled-by-default two-phase commit and `pg_stat_activity` states complete the toolbox.

## 20. References

- PostgreSQL documentation, Transactions tutorial and concurrency control overview: <https://www.postgresql.org/docs/current/tutorial-transactions.html>, <https://www.postgresql.org/docs/current/mvcc-intro.html>
- `BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`, `ROLLBACK TO`, `RELEASE SAVEPOINT`: <https://www.postgresql.org/docs/current/sql-begin.html>, <https://www.postgresql.org/docs/current/sql-commit.html>, <https://www.postgresql.org/docs/current/sql-rollback.html>, <https://www.postgresql.org/docs/current/sql-savepoint.html>, <https://www.postgresql.org/docs/current/sql-rollback-to.html>, <https://www.postgresql.org/docs/current/sql-release-savepoint.html>
- `SET CONSTRAINTS`, `SET TRANSACTION`: <https://www.postgresql.org/docs/current/sql-set-constraints.html>, <https://www.postgresql.org/docs/current/sql-set-transaction.html>
- `PREPARE TRANSACTION`: <https://www.postgresql.org/docs/current/sql-prepare-transaction.html>
- Reliability and the write-ahead log (`synchronous_commit`, asynchronous commit): <https://www.postgresql.org/docs/current/wal-reliability.html>, <https://www.postgresql.org/docs/current/wal-async-commit.html>
- Monitoring activity (`pg_stat_activity`): <https://www.postgresql.org/docs/current/monitoring-stats.html>
- Transaction ids and status functions (`pg_current_xact_id`, `pg_xact_status`): <https://www.postgresql.org/docs/current/functions-info.html>
