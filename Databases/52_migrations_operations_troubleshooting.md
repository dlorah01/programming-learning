---
layout: default
title: "Lesson 52 — Migrations, Schema Versioning, Maintenance and Production Troubleshooting"
---

# Lesson 52 — Migrations, Schema Versioning, Maintenance and Production Troubleshooting

**Module 18 — Database Administration and Reliability** · Lesson 3 of 3 (closes the module)
**Prerequisites:** [Lesson 38](38_transactions_acid.md) (transactional DDL), [Lesson 42](42_locking_deadlocks.md) (lock modes, the lock queue), [Lesson 45](45_storage_toast_vacuum.md) (vacuum, bloat, freeze), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (advisory locks), [Lesson 50](50_connections_pooling_monitoring.md) (monitoring, timeouts), [Lesson 51](51_backup_pitr_replication.md) (restore points, `pg_upgrade` context).
**Next:** Lesson 53 — Partitioning, Sharding and Read/Write Scaling (see [roadmap](00_roadmap.md)).

**Scope:** what each schema change **costs** (table rewrite, which lock, for how long); **safe migration patterns** (`lock_timeout` and retry, `CREATE INDEX CONCURRENTLY`, `NOT VALID` then `VALIDATE`); **schema versioning** with a migration table, checksums and serialization; **maintenance** (`REINDEX CONCURRENTLY`, `amcheck`, `pg_upgrade`); and a **production troubleshooting playbook** with the failure modes I could reproduce. Partitioning migrations and sharding are Lesson 53.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on the lab cluster. I worked in a scratch schema `k` (copies of `orders` and `customers`), a scratch database `k_mig`, and scratch clusters made from a backup copy for `pg_upgrade`, and I **dropped or deleted all of them**. I installed `amcheck` for a test and dropped it (the lab again has plpgsql, pageinspect, pg_buffercache and pgstattuple only). Meridian's own tables were only **read**. No cluster setting was changed. Results come from single runs on small data (a 200,000-row copy of `orders`); I report **what changed (rewrite or not, lock mode held, error text)** and **counts and sizes**, not timings, so nothing here is a benchmark. Anything I quote from the documentation without running is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 42, what happens to queries that arrive **behind** a statement that is waiting for an `ACCESS EXCLUSIVE` lock?
2. In Lesson 38, what does transactional DDL give you that most other databases do not?
3. In Lesson 51, what should you create before a risky migration, and why?
4. Predict: does `ALTER TABLE t ADD COLUMN c text DEFAULT 'x'` rewrite a 200,000-row table? (Answer in 1.1.)

## 1. What a schema change costs

Two questions decide the risk of every DDL statement: **does it rewrite the table**, and **which lock does it take and for how long**. A rewrite is proportional to table size; an `ACCESS EXCLUSIVE` lock blocks **every** query on the table, and, as section 2 shows, so does *waiting* for it.

### 1.1 Rewrite or not

I copied `orders` (200,000 rows) into `k.o` and `k.o2`, and compared the table's `relfilenode` (a rewrite creates a new file) before and after each statement:

| Statement | Table rewritten? |
|---|---|
| `ADD COLUMN c int` (no default) | no |
| `ADD COLUMN c2 text DEFAULT 'x'` (constant) | **no**: the new column is stored in the catalog as a *missing value* (`atthasmissing = t`, `attmissingval = {x}`), and existing rows read as `x` (200,000 rows showed `x`) |
| `ADD COLUMN c3 double precision DEFAULT random()` (volatile) | **yes**: new file, size 13,107,200 → 16,252,928 bytes |
| `ALTER COLUMN customer_id TYPE bigint` (from `int`) | **yes** |
| `ALTER COLUMN id TYPE bigint` where `id` is already `bigint` | no (no-op) |
| `ALTER COLUMN status TYPE varchar(20)` (from `text`) | **yes** |
| `ALTER COLUMN status TYPE varchar(40)` (from `varchar(20)`) | no (a looser limit) |
| `ALTER COLUMN total TYPE numeric(12,2)` (from `numeric(10,2)`) | no |
| `ALTER COLUMN ... SET DEFAULT`, `RENAME COLUMN`, `DROP COLUMN` | no (a dropped column is only marked) |

**[PG 11+]** is what makes the constant default fast; a volatile default (or `GENERATED ... STORED`) still rewrites. **Warm-up 4: no.** (My first version of this test tried `id int -> bigint` on a column that was already `bigint`, which proves nothing; I repeated it with `customer_id`.) Whether a given type change rewrites depends on the types and the version; test it on a copy with the `relfilenode` trick before trusting a list (the documentation of `ALTER TABLE` lists the exceptions, **not rerun here for every case**).

### 1.2 Does `SET NOT NULL` scan?

With `SET client_min_messages = debug1` the server explains itself:

```
ALTER TABLE k.o2 ALTER COLUMN placed_at SET NOT NULL;
DEBUG:  verifying table "o2"                       -- a full scan, holding ACCESS EXCLUSIVE
```

After `ADD CONSTRAINT pa_nn CHECK (placed_at IS NOT NULL) NOT VALID` and `VALIDATE CONSTRAINT pa_nn`, the same `SET NOT NULL` said:

```
DEBUG:  existing constraints on column "o2.placed_at" are sufficient to prove that it does not contain nulls
```

and skipped the scan. **[PG 12+]** the trick is: prove it with a validated `CHECK` first (cheap lock), then `SET NOT NULL` is instant.

### 1.3 Which lock?

Inside a transaction (then rolled back) I listed the **table-level** locks each statement held (`pg_locks` for my backend; `k.o2` is the table, `k.cust` its referenced table):

| Statement | Lock(s) on the table |
|---|---|
| `ADD COLUMN` | `AccessExclusiveLock` |
| `RENAME COLUMN` | `AccessExclusiveLock` |
| `ALTER COLUMN ... TYPE` | `AccessExclusiveLock` (plus the rewrite when it applies) |
| `SET NOT NULL` | `AccessExclusiveLock` |
| `ADD CONSTRAINT ... CHECK ... NOT VALID` | `AccessExclusiveLock` (brief: no scan) |
| `VALIDATE CONSTRAINT` (check) | **`ShareUpdateExclusiveLock`** (reads and writes continue) |
| `ADD FOREIGN KEY ... NOT VALID` | `ShareRowExclusiveLock` on **both** tables |
| `VALIDATE CONSTRAINT` (foreign key) | `ShareUpdateExclusiveLock` on the child, `RowShareLock` on the parent |
| `CREATE INDEX` | `ShareLock` (blocks writes, allows reads) |
| `DROP INDEX` | `AccessExclusiveLock` |
| `REINDEX INDEX` | `ShareLock` on the table |
| `TRUNCATE` | `AccessExclusiveLock` (and `ShareLock`) |
| `ANALYZE` | `ShareUpdateExclusiveLock` |

`VACUUM`, `CREATE INDEX CONCURRENTLY` and `REINDEX CONCURRENTLY` **cannot run inside a transaction block** (observed errors: `VACUUM cannot run inside a transaction block`, `CREATE INDEX CONCURRENTLY cannot run inside a transaction block`, `REINDEX CONCURRENTLY cannot run inside a transaction block`), so I did not list their locks this way; section 2 shows what `CONCURRENTLY` held.

`NOT VALID` is the pattern: **add the rule fast (new rows are checked), validate it slowly under a weaker lock.**

## 2. Safe migration patterns

### 2.1 Plain `CREATE INDEX` blocks writers; `CONCURRENTLY` does not

**Plain.** One session ran `BEGIN; CREATE INDEX o2_cust ON k.o2(customer_id); SELECT pg_sleep(3); COMMIT`. While it slept:

```
indexer | active | Timeout/PgSleep
writer  | active | Lock/relation        -- an INSERT into k.o2, waiting
reader ok 9                            -- a SELECT on k.o2 ran immediately
```

The writer finished only after the commit.

**Concurrently.** A transaction `oldtxn` had inserted a row and was sleeping (open). `CREATE INDEX CONCURRENTLY o2_cust ON k.o2(customer_id)` started:

```
cic    | active | Lock/virtualxid     -- waiting for older transactions
oldtxn | active | Timeout/PgSleep
cic held on k.o2: ShareUpdateExclusiveLock
-- an INSERT from a third session during the wait: ok
```

After `oldtxn` committed the build finished and the index was valid (`indisvalid = t`, `indisready = t`). `CONCURRENTLY` takes more total work and **waits for every older transaction**, so a forgotten idle-in-transaction session (Lesson 39) stalls it; but it lets writes through.

### 2.2 A failed concurrent build leaves an invalid index

`CREATE UNIQUE INDEX CONCURRENTLY o2_dup ON k.o2(customer_id)` failed (`could not create unique index "o2_dup"`, `Key (customer_id)=(5519) is duplicated`) and **left the index behind**: `indisvalid = f`, `indisready = f`. An invalid index is not used by queries (I did not measure what it costs writes), so **find and drop** such leftovers:

```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
DROP INDEX CONCURRENTLY k.o2_dup;
```

(The count was 0 afterwards. `REINDEX CONCURRENTLY` can also leave `_ccnew` leftovers when it fails; I did not provoke that: **documented, not run**.)

### 2.3 The lock queue, `lock_timeout` and retry

A reader held a transaction open (`longreader`, shares `ACCESS SHARE` on `k.o2`). Then:

| Step | Observed |
|---|---|
| `ALTER TABLE k.o2 ADD COLUMN zz int` (no timeout) | `Lock/relation`: waiting for the reader |
| a **new simple `SELECT`** on `k.o2` started afterwards | `Lock/relation` too: **queued behind the waiting DDL**, output empty until the reader finished, then `4` |

The DDL did nothing yet, but it made the whole table unavailable for new queries (Lesson 42). The remedy is to **make the DDL give up quickly**:

```sql
SET lock_timeout = '500ms';
ALTER TABLE k.o2 ADD COLUMN zz int;     -- ERROR: canceling statement due to lock timeout
```

and **retry**. A small loop in the shell with `lock_timeout = '300ms'` succeeded on attempt 1 once the long reader had ended (it would retry on timeouts). Rules: set `lock_timeout` in **every** migration session, keep DDL transactions short, run `ALTER TABLE` forms that rewrite only in a window.

### 2.4 Expand / contract (documented, not run)

For a change that cannot be done in one safe statement, split it over deployments: **expand** (add the new column/table/index, write both), **backfill** in small batches (each its own transaction; Lessons 38, 39), **switch** reads, then **contract** (drop the old). Rename a column by adding the new one, not by `RENAME`, if old code is still running. I did not run a batched backfill in this lesson.

## 3. Schema versioning

A migration system needs: ordered versioned files, a record of what ran, protection against editing history, and one runner at a time. I built a **minimal** shell runner (about 25 lines; **a teaching tool, not a replacement** for real tools such as Flyway, Liquibase, sqitch or your framework's migrator: **documented, not run**) with this table:

```sql
CREATE TABLE schema_migrations(version text PRIMARY KEY, name text NOT NULL, checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(), applied_by text NOT NULL DEFAULT session_user);
```

Each pending file runs with `psql --single-transaction -v ON_ERROR_STOP=1`, with the `INSERT INTO schema_migrations` appended **in the same transaction**. Files: `V001` create `notes` and insert two rows; `V002` add `status` with a constant default; `V003` create `tags` and insert two rows (the first version had a duplicate key); `V004` `CREATE INDEX CONCURRENTLY` (marked `-- no-transaction`, run without `--single-transaction`).

| Run | Observed |
|---|---|
| 1 | `V001 applied`, `V002 applied`, then `V003` failed on `duplicate key value violates unique constraint "tags_pkey"` and was **rolled back**: the table `tags` did **not** exist, and `schema_migrations` held `V001,V002` only |
| 2 (after fixing the unrecorded `V003`) | `V001`, `V002` skipped; `V003`, `V004` applied; the concurrent index was valid |
| 3 | all four `already applied` |
| 4 (I appended a comment to the applied `V002`) | `V002 CHECKSUM MISMATCH (applied 884a5f5d..., file e3e48e70...)` and the run **stopped** |
| two runners started 0.3 s apart with a new `V005` (that sleeps 2 s) | runner 1 applied it; runner 2 **failed safely** (`column "priority" of relation "notes" already exists`, `V005 FAILED (rolled back)`) and `V005` was recorded **once** |

What this shows, and the caveats:

- **Transactional DDL** (Lesson 38) makes a failed migration leave **nothing** behind. That is a PostgreSQL strength; but a `-- no-transaction` file (`CONCURRENTLY`) has no such protection: if it fails halfway it may leave an invalid index (2.2), so **keep such files to one statement** and make them re-runnable (`IF NOT EXISTS`, drop the invalid index first).
- **Checksums** detect an edited applied migration; the rule is: **never edit an applied migration, add a new one.** Fixing an *unrecorded* failed one (V003) is fine.
- **Serialization.** My **first** version of the runner took `pg_try_advisory_lock` on a connection that closed immediately, which released the lock at once: it serialized nothing. I replaced it with `SELECT pg_advisory_xact_lock(52001)` as the first statement **inside** each migration transaction (Lesson 47). The second runner then waited for the first and failed safely. It *failed* rather than *skipped* because it did not re-check `schema_migrations` after getting the lock; a better runner re-checks inside the lock.
- Record **who** and **when** (`applied_by`, `applied_at`), keep migrations in version control, and apply them from one place (CI), not by hand.
- **Rollback** of a *released* migration is another forward migration, or a restore (PITR to the restore point you created before it, Lesson 51). Down-scripts are written for development, not trusted in production.

## 4. Maintenance

### 4.1 Index bloat and `REINDEX CONCURRENTLY`

A 200,000-row table with a `text` index and a primary key (`k.b`):

| Moment | Index size | Leaf density |
|---|---|---|
| fresh | 11 MB | 90.0 |
| after two full-table `UPDATE`s of the indexed column and a `VACUUM` | **45 MB** | **23.0** |
| after `REINDEX INDEX CONCURRENTLY k.b_h` | 11 MB | 90.0 |

(sizes and density from `pgstatindex`; the table itself was 44 MB after the updates.) Vacuum **reuses** space but does not shrink an index that was spread over many mostly-empty pages (Lesson 45); `REINDEX CONCURRENTLY` builds a replacement and swaps it without blocking writes; the index was valid afterwards and no `_ccnew` leftover remained. It needs more disk during the build and cannot run in a transaction block (observed error). Use it from a measured reason (density, size), not on a schedule by habit.

### 4.2 Detecting corruption: `amcheck`

`bt_index_check('k.b_h', true)` and `bt_index_parent_check('k.b_pkey', true)` returned without error, and `pg_amcheck --heapallindexed` on `meridian` produced no output and exit code 0. **No output means no problem found**, not a proof of health. These checks need `amcheck` (a contrib extension) and read a lot of data. The lab cluster has **`data_checksums` off** (`SHOW data_checksums` returned `off`; new clusters have them on from version 18); with checksums on, page corruption is detected on read (**documented, not run**), and they can be turned on only offline with `pg_checksums` (**documented, not run**). I did not create a corrupted index to see `amcheck` fail.

### 4.3 `pg_upgrade`

To rehearse an upgrade without touching the lab, I took a base backup (Lesson 51) into a scratch directory, started and cleanly stopped it once, ran `initdb` for a new cluster, and ran `pg_upgrade --link`. **This was 16.15 to 16.15, so it exercised the procedure, not a major-version change.**

| Check | Observed |
|---|---|
| pre-flight | the run printed its consistency checks (cluster versions, prepared transactions, `reg*` types, required libraries, ...), all `ok`, then dumped globals and schemas and restored them |
| data | the new cluster: `customers=10000 orders=200000 order_items=4001`, 13 indexes, the same extensions |
| planner statistics | `pg_stats` had **0 rows** in the new cluster: **statistics are not carried over** (run `ANALYZE` first, as after a dump restore; `vacuumdb --analyze-in-stages` exists for this, **documented, not run**). **[PG 18+]** `pg_upgrade` carries them over, except extended statistics (documented, not run) |
| `--link` | the data file `base/16384/16727` had the **same inode** in the old and the new directory: hard links, so the upgrade is fast but **the old cluster must not be started afterwards** (documented) |
| output files | `pg_upgrade` wrote a `delete_old_cluster.sh` (it contains `rm -rf` of the old directory) |

My first invocation, `pg_upgrade --check` with extra `-o`/`-O` port options, **failed** because the options clashed with the ports `pg_upgrade` uses itself; I did not rerun `--check` separately (the real run printed the same checks). Real upgrades also need the new version's **binaries and extension libraries** installed, a tested rollback (the old cluster untouched when not using `--link`, or a backup when you do), and a rehearsal on a copy like this one.

## 5. Production troubleshooting playbook

Order of questions for "the database is in trouble": **is it up, is it connectable, is it blocked, is it busy, is it growing?** Each row names a failure I reproduced in this course, with where:

| Symptom | First look | What I observed | Lesson |
|---|---|---|---|
| clients get `remaining connection slots are reserved...` or `sorry, too many clients already` | `pg_stat_activity` counts by role/application, pool sizes | both messages reproduced | 50 |
| everything hangs after a DDL | `pg_stat_activity` wait events, `pg_blocking_pids` | a waiting `ALTER` queued later queries (2.3); `Lock/relation` | 42, 50, 52 |
| one query slow, others fine | `EXPLAIN (ANALYZE, BUFFERS)`, `pg_stat_statements` | statements merged by `$1`, plans from Lesson 35 | 35, 50 |
| disk growing in `pg_wal` | `pg_stat_archiver`, `pg_replication_slots` | failing archive command, abandoned slot retaining 75.9 MB | 51 |
| table or index growing | `pgstattuple`/`pgstatindex`, autovacuum counters | index 11 → 45 MB with density 23 (4.1) | 45, 52 |
| `nextval: reached maximum value of sequence` | `pg_sequences` | see 5.1 | 52 |
| a session must go | `pg_cancel_backend` / `pg_terminate_backend` | see 5.2 | 52 |
| after a restore or upgrade, plans are bad | `pg_stats` row count, `ANALYZE` | 0 rows after restore and after `pg_upgrade` | 51, 52 |
| replica queries cancelled | `pg_stat_database_conflicts` | `confl_snapshot` 1 | 51 |
| a deployment broke logical replication | subscriber log, `pg_stat_subscription_stats` | missing-column error | 51 |

### 5.1 Sequence exhaustion

`k.small(id int GENERATED ALWAYS AS IDENTITY)` with the sequence set to 2,147,483,645: two inserts succeeded (ids ...646 and ...647), the third failed with `ERROR: nextval: reached maximum value of sequence "small_id_seq" (2147483647)`. `pg_sequences` showed `last_value = max_value = 2147483647`, `pct_used = 100.00`. `ALTER TABLE k.small ALTER COLUMN id TYPE bigint` changed the table **and the sequence** (`data_type` became `bigint`), and the next insert got **2147483648**. This was a rewrite under `ACCESS EXCLUSIVE` (1.1, 1.3), so on a big table do it **before** the sequence is near the limit: monitor `last_value / max_value` (check 6 below) and plan the migration. (Meridian's largest identity, `customers_id_seq`, was at 0.000466% of its `integer` limit.)

### 5.2 Cancel versus terminate

| Call | Result |
|---|---|
| `pg_cancel_backend(pid)` on a running `pg_sleep(30)` | `ERROR: canceling statement due to user request`, the **session stayed connected** and ran the next statement |
| `pg_terminate_backend(pid)` on another | `FATAL: terminating connection due to administrator command`, the client lost the connection |
| `pg_cancel_backend(pid)` on an `idle in transaction` session | returned `t` but the session was **still `idle in transaction`** (nothing was running to cancel) |
| `pg_terminate_backend(pid)` on it | the session was gone (0 sessions) |

Cancel stops the **current statement**; only terminate removes an idle-in-transaction session, which is what holds back vacuum (Lesson 45). Prefer fixing the cause with `idle_in_transaction_session_timeout` (Lesson 39).

### 5.3 Health queries (run on Meridian, read-only)

| Check | Result on Meridian |
|---|---|
| foreign keys with no index on the referencing columns | **5**: `orders.customer_id`, `employees.department_id`, `employees.manager_id`, `assignments.project_id`, `order_items.product_id` (verified against `pg_indexes`: the lab has only primary and unique indexes) |
| tables without a primary key | 0 |
| invalid indexes | 0 |
| non-unique indexes never scanned | 0 (there are none) |
| `age(datfrozenxid)` | 8,352 (0.000% of the 2^31 limit) against `autovacuum_freeze_max_age = 200,000,000` |
| sequences nearest to their limit | `customers_id_seq`, 10,000 (0.000466%) |
| transactions open longer than a minute | 0 |

The first row is a real finding: **an unindexed foreign key makes deletes and updates of the parent scan the child** (Lessons 23, 42), and joins on it have no index (Lessons 30, 31). Whether each deserves an index depends on the workload; that decision needs the measurements of Lessons 33 and 35, and I did **not** create these indexes.

## 6. Meridian applications

- **Index the foreign keys that need it, safely.** For `orders.customer_id`: `SET lock_timeout = '2s'; CREATE INDEX CONCURRENTLY orders_customer_id_idx ON orders (customer_id);` as a single-statement `-- no-transaction` migration, then check `indisvalid`. (Not run on Meridian.)
- **Add a constraint without a long lock:** `ADD CONSTRAINT ... CHECK ... NOT VALID`, then `VALIDATE CONSTRAINT` in its own migration (1.3). **[PG 18+]** the same works for `NOT NULL` directly: `ADD CONSTRAINT name NOT NULL col NOT VALID`, clean the old rows, then validate.
- **Before every migration:** `pg_create_restore_point('before_V0xx')` (Lesson 51) and a `lock_timeout`; **after:** `ANALYZE` the touched tables.
- **Monitoring set:** the seven health queries in 5.3 on a schedule, alerts on `indisvalid = false`, sequence usage over a threshold, and `xact_start` older than a limit.

## 7. Hands-on

**7.1** Add columns with no default, a constant default and a volatile default; compare `relfilenode` and `atthasmissing`.
**7.2** Run `ALTER COLUMN ... TYPE` for `int → bigint`, `text → varchar(n)`, a larger `varchar` and a larger `numeric` precision; see which rewrite.
**7.3** Use `client_min_messages = debug1` to compare `SET NOT NULL` with and without a validated `CHECK`.
**7.4** List table locks per DDL statement in a rolled-back transaction using `pg_locks`.
**7.5** Build an index plain (watch a writer wait) and concurrently (watch it wait for an old transaction).
**7.6** Make `CREATE UNIQUE INDEX CONCURRENTLY` fail, find the invalid index and drop it.
**7.7** Queue a DDL behind a long reader and watch a new query wait; repeat with `lock_timeout` and a retry loop.
**7.8** Build or use a small migrator: apply, fail and roll back, detect a checksum change, run two runners at once.
**7.9** Bloat an index with updates, then `REINDEX CONCURRENTLY` and compare `pgstatindex`.
**7.10** Run `bt_index_check` and `pg_amcheck`.
**7.11** Rehearse `pg_upgrade --link` on a backup copy; compare counts, `pg_stats` and inodes.
**7.12** Exhaust an `int` identity and fix it with `ALTER TYPE bigint`.
**7.13** Compare `pg_cancel_backend` and `pg_terminate_backend` on a running statement and an idle-in-transaction session.
**7.14** Run the health queries from 5.3 on your own database.

## 8. Incorrect examples

```sql
-- 1. DDL without lock_timeout on a busy table
ALTER TABLE orders ADD COLUMN note text;     -- can queue behind a long reader and stall all queries
```

```sql
-- 2. A volatile default on a big table
ALTER TABLE orders ADD COLUMN token double precision DEFAULT random();    -- rewrites the table
```

```sql
-- 3. Plain CREATE INDEX on a hot table
CREATE INDEX ON orders (customer_id);        -- ShareLock: writers wait for the whole build
```

```sql
-- 4. CONCURRENTLY inside a transaction or a multi-statement migration
BEGIN; CREATE INDEX CONCURRENTLY ...;        -- ERROR; and a failure leaves an INVALID index
```

```sql
-- 5. Editing an applied migration
-- the checksum no longer matches; add a new migration instead
```

```sql
-- 6. SET NOT NULL on a big table with no validated CHECK
ALTER TABLE orders ALTER COLUMN placed_at SET NOT NULL;   -- full scan under ACCESS EXCLUSIVE
```

```sql
-- 7. Waiting for an int identity to run out
-- nextval: reached maximum value of sequence ...; the fix rewrites the table
```

```sql
-- 8. Cancelling an idle-in-transaction session
SELECT pg_cancel_backend(pid) ...;           -- returns true, the session is still there
```

## 9. Common misconceptions

- "Adding a column with a default always rewrites": a constant default does not (11+); a volatile one does.
- "`NOT VALID` means the rule is not enforced": new and changed rows are checked; only old rows are not yet verified.
- "`CONCURRENTLY` is free": more total work, it waits for older transactions, it can leave an invalid index.
- "A migration tool makes migrations safe": it orders and records them; locks, rewrites and timeouts are still yours.
- "`pg_upgrade` carries everything": not planner statistics before version 18 (and not extended statistics in 18), and with `--link` the old cluster must not be reused.
- "`REINDEX` on a schedule is hygiene": use measured density and size.
- "Cancel kills the connection": it ends the statement only.

## 10. Performance and security implications

- The **cost** of a migration is table size × rewrite, plus lock waiting; measure on a production-sized copy before the window (I made no timing measurements here).
- Long DDL transactions hold locks and retain old row versions (Lessons 41, 45); keep them short.
- Migration roles are powerful: use a dedicated owner role (Lesson 48), keep credentials out of the repository, review migration files like code, and never run a migration built from untrusted input (Lesson 49).
- `applied_by` and `applied_at` in `schema_migrations` plus DDL logging (Lesson 49) give an audit trail of schema changes; they do not show who *attempted* a failed one unless you log it.
- `delete_old_cluster.sh` and any `rm -rf` helper deserve a manual look before running.
- `amcheck` and `REINDEX` read a lot of data; run them off-peak and watch I/O (Lesson 50).

## 11. Connections

- Lesson 23 (keys, foreign keys, constraints) · Lesson 30/31 (indexes) · Lesson 33 (index maintenance) · Lesson 35 (`EXPLAIN`) · Lesson 38 (transactional DDL) · Lesson 39 (timeouts, idle-in-transaction, batching) · Lesson 41 (snapshots, old versions) · Lesson 42 (lock modes and the lock queue) · Lesson 45 (vacuum, bloat, freeze) · Lesson 47 (advisory locks, settings) · Lesson 48 (roles) · Lesson 49 (logging, injection) · Lesson 50 (monitoring, pooling) · Lesson 51 (restore points, PITR, dumps, replication) · Lesson 53 (partitioning migrations).

## 12. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the two questions that decide how risky a DDL statement is.
- **B2.** What does `lock_timeout` do for a migration?
- **B3.** Why can't `CREATE INDEX CONCURRENTLY` run inside a transaction?

**Predict the output**
- **P1.** `ALTER TABLE t ADD COLUMN a text DEFAULT 'x'` and `ADD COLUMN b timestamptz DEFAULT clock_timestamp()` on a large table. Which rewrites?
- **P2.** `SET NOT NULL` on a column that has a validated `CHECK (col IS NOT NULL)`. Does it scan?
- **P3.** A `CREATE UNIQUE INDEX CONCURRENTLY` fails on a duplicate. Is there an index afterwards?
- **P4.** `pg_cancel_backend` on an `idle in transaction` session. What state is it in afterwards?

**Query correction**
- **Q1.** Rewrite `ALTER TABLE orders ADD CONSTRAINT chk CHECK (total >= 0);` for a hot table.
- **Q2.** Rewrite `CREATE INDEX ON orders (customer_id);` for a hot table, including what to check afterwards.
- **Q3.** A migration runner uses `pg_try_advisory_lock` in one `psql` call, then runs other `psql` calls. What is wrong?

**Intermediate**
- **I1.** Design the migration sequence to change `orders.status` from `text` to an enum-like constrained type with no downtime.
- **I2.** Write the `schema_migrations` checks you would add to CI (ordering gaps, duplicate versions, checksum changes).
- **I3.** List the queries for a nightly health report and what each one should alert on.

**Advanced**
- **A1.** Explain why a waiting `ALTER TABLE` can take an application down without doing any work.
- **A2.** An `int` identity is at 1.9 billion and the table has 800 million rows. Plan the fix.
- **A3.** Plan an upgrade of a 2 TB database with `pg_upgrade --link`: preparation, rehearsal, steps, rollback, and post-upgrade checks.

**Debugging challenges**
- **D1.** After a deployment, every query on `orders` hangs for minutes. List what you check, in order, and the safe resolution.
- **D2.** `V007` failed halfway in a `-- no-transaction` migration. What may be left, and how do you recover safely?
- **D3.** After a `pg_upgrade`, a report that used to take seconds takes minutes. What is the likely cause and the fix?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Does it rewrite the table, and which lock does it take for how long.
**B2.** It makes the statement fail instead of waiting (and queueing others behind it); you retry.
**B3.** It runs several transactions and waits for others, so it cannot be part of one atomic transaction (observed error).

**P1.** Only `b` (volatile). `a` is a catalog-only change (observed with a constant default).
**P2.** No (observed `existing constraints ... are sufficient`).
**P3.** Yes: an invalid index (`indisvalid = f`) remains; drop it.
**P4.** Still `idle in transaction` (observed).

**Q1.** `ALTER TABLE orders ADD CONSTRAINT chk CHECK (total >= 0) NOT VALID;` then, separately, `ALTER TABLE orders VALIDATE CONSTRAINT chk;` with `lock_timeout` set for the first.
**Q2.** `SET lock_timeout = '2s'; CREATE INDEX CONCURRENTLY orders_customer_id_idx ON orders (customer_id);` as its own migration; afterwards `SELECT indisvalid FROM pg_index WHERE indexrelid = 'orders_customer_id_idx'::regclass;` and drop and retry if invalid.
**Q3.** A session advisory lock is released when that connection closes; each `psql` call is a new connection (observed in my first runner). Use a transaction-level lock inside each migration transaction, or hold one connection for the whole run.

**I1.** Expand: add a `CHECK (status IN (...)) NOT VALID` for new rows; backfill/fix bad rows in batches; `VALIDATE CONSTRAINT`; then (if a type change is wanted) add the new column, dual-write, backfill in batches, switch reads, drop the old. (Not run.)
**I2.** Versions unique and strictly increasing, no gaps if you require them, no file removed or renamed, checksums of applied versions unchanged, each file passes a lint for `lock_timeout`, `CONCURRENTLY` only in single-statement files, and a dry-run on a copy.
**I3.** The seven queries in 5.3: FKs without indexes (review), no-PK tables (alert), invalid indexes (alert), unused indexes (review), xid age (alert near thresholds), sequences near limit (alert), old transactions (alert).

**A1.** It waits for `ACCESS EXCLUSIVE`; later queries needing any lock on the table queue behind it (observed: a new `SELECT` waited), so one long reader plus one DDL blocks everything.
**A2.** Do it soon: add a `bigint` column with trigger/dual-write, backfill in batches, swap in a short window; or `ALTER TYPE` in a planned window (rewrite under `ACCESS EXCLUSIVE`, 800M rows); also check foreign keys referencing it; monitor `pg_sequences`. (Not run at that scale.)
**A3.** Sketch: rehearse on a restored copy (this lesson's approach), install new binaries and extension libraries, take a restore-point-backed base backup, stop the application, `pg_upgrade --check`, `pg_upgrade --link`, start the new cluster, `ANALYZE` (in stages), run application and `amcheck` checks, keep the old directory until verified; rollback means the old cluster is **unusable once started after `--link`**, so the backup is the rollback. (Not run at that scale.)

**D1.** `pg_stat_activity` for wait events and `pg_blocking_pids` to find the DDL and the long reader; cancel/terminate the **DDL** (or the reader if safe) rather than waiting; then retry with `lock_timeout`. (The mechanism was observed in 2.3.)
**D2.** Possibly an invalid index (`indisvalid = f`) or other partial effects; find with `pg_index`, drop, re-run the one-statement migration (made re-runnable). Record the failure; the migration table was not updated.
**D3.** Missing statistics (0 `pg_stats` rows observed after `pg_upgrade`): run `ANALYZE` (or `vacuumdb --analyze-in-stages`), then compare plans.

</details>

## 13. Interview preparation

**Q1. "How do you add a NOT NULL column to a huge table safely?"** Add nullable (or with a constant default), backfill in batches, add a `CHECK ... NOT VALID`, validate, then `SET NOT NULL` (no scan), with `lock_timeout` throughout. *Evaluates:* migration technique.
**Q2. "Why can a DDL statement cause an outage while waiting?"** The lock queue: later queries wait behind it. *Evaluates:* lock understanding.
**Q3. "Plain versus concurrent index builds?"** `ShareLock` blocks writes; `CONCURRENTLY` allows them but waits for old transactions, cannot run in a transaction, and can leave an invalid index. *Evaluates:* trade-offs.
**Q4. "How do you version a schema?"** Ordered migration files, a migrations table with checksums, one runner, forward-only. *Evaluates:* process.
**Q5. "A migration failed halfway. What now?"** Transactional DDL rolled it back; non-transactional files may leave invalid indexes: check, clean, re-run. *Evaluates:* recovery.
**Q6. "What does `pg_upgrade` not do for you?"** Statistics, extension libraries, application checks, rollback after `--link`. *Evaluates:* upgrade planning.
**Q7. "Cancel or terminate?"** Cancel ends the statement; terminate ends the session (needed for idle-in-transaction). *Evaluates:* operations.
**Q8. "What would you monitor to avoid surprises?"** Invalid indexes, sequence usage, xid age, long transactions, unindexed foreign keys, archive and slot health. *Evaluates:* proactive operations.

## 14. Practical challenge

On a scratch database build a **zero-downtime migration drill** for a 200,000-row `orders` copy with a concurrent read/write load (a looping `psql` or `pgbench`):

1. Write five migration files: add a nullable column; add a constant-default column; add `CHECK ... NOT VALID` and a separate `VALIDATE`; build an index concurrently; change `customer_id` from `int` to `bigint` (and say what you would do instead on a very large table).
2. Run them with a runner that records versions and checksums, sets `lock_timeout`, retries on timeout and refuses to run twice at once.
3. For each migration, record: rewrite or not, the lock mode held, and whether the load saw errors or stalls.
4. Inject three failures: a duplicate key, a lock timeout (a held reader), and a failed concurrent index; show the state after each and the recovery.
5. Rehearse `pg_upgrade --link` on a backup copy and compare counts, statistics and file inodes.
6. A short runbook: the order of questions for "database in trouble" and the queries you run.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: rewrite detection, `SET NOT NULL` with and without a `CHECK`, lock modes per statement, plain and concurrent index builds, invalid index after a failure, the DDL lock queue and `lock_timeout`/retry, a minimal versioned runner (failure, drift, concurrent runners), `REINDEX CONCURRENTLY`, `amcheck`, `pg_upgrade --link` on a copy, identity exhaustion, cancel versus terminate, and the health queries on Meridian. **Not run:** the combined drill under load, a batched backfill, a failed `REINDEX CONCURRENTLY` leftover, a corrupted index for `amcheck`, `pg_checksums`, a separate `pg_upgrade --check`, a real major-version upgrade, `vacuumdb --analyze-in-stages`, and any timing or throughput measurement. A good answer: identifies each statement's rewrite and lock **by observation on a copy**; keeps `CONCURRENTLY` files to one statement and re-runnable; sets `lock_timeout` in every migration session; puts the advisory lock inside the migration transaction; creates a restore point before; and states the numbers **you** observed (expect them to differ).

</details>

## 15. Key takeaways

- Risk = rewrite × lock. A constant default added a column with **no** rewrite (`atthasmissing = t`, missing value `{x}`); a volatile default, `int → bigint` and `text → varchar(20)` **did** rewrite; widening `varchar`/`numeric` precision did not.
- `SET NOT NULL` scanned (`verifying table "o2"`) unless a validated `CHECK` proved it (`existing constraints ... are sufficient`).
- Locks: most column changes take `AccessExclusiveLock`; `VALIDATE CONSTRAINT` takes `ShareUpdateExclusiveLock`; `ADD FOREIGN KEY NOT VALID` takes `ShareRowExclusiveLock` on both tables; plain `CREATE INDEX` takes `ShareLock`.
- A plain `CREATE INDEX` made a writer wait (`Lock/relation`) while a reader proceeded; `CREATE INDEX CONCURRENTLY` held `ShareUpdateExclusiveLock`, waited for an older transaction (`Lock/virtualxid`) and let writes through; a failed one left an invalid index (`indisvalid = f`).
- A DDL waiting behind a reader queued **later queries too**; `lock_timeout` made it fail fast (`canceling statement due to lock timeout`) and a retry succeeded.
- A versioned runner: a failed migration rolled back completely (no `tags` table, `V001,V002` recorded), an edited applied file gave `CHECKSUM MISMATCH`, and two concurrent runners recorded `V005` once, after I moved the advisory lock **inside** the transaction (the first version released it at once).
- `REINDEX INDEX CONCURRENTLY` took an index from 45 MB (density 23) back to 11 MB (density 90); `amcheck` and `pg_amcheck` reported nothing (not a proof); checksums were off in the lab.
- `pg_upgrade --link` (16.15 → 16.15 rehearsal): same data, same extensions, **0 `pg_stats` rows**, hard-linked files (same inode), and a `delete_old_cluster.sh`.
- An `int` identity at its limit gave `nextval: reached maximum value of sequence`; `ALTER TYPE bigint` fixed table and sequence (next id 2147483648). `pg_cancel_backend` left an idle-in-transaction session in place; `pg_terminate_backend` removed it.
- Meridian health check: **5 foreign keys without an index**, no missing primary keys, no invalid indexes, xid age 8,352, nothing near a sequence limit.

## 16. References

- `ALTER TABLE` (rewrite rules, lock levels, `NOT VALID`, `VALIDATE CONSTRAINT`): <https://www.postgresql.org/docs/current/sql-altertable.html>; explicit locking (lock modes): <https://www.postgresql.org/docs/current/explicit-locking.html>
- `CREATE INDEX` (including "Building Indexes Concurrently"): <https://www.postgresql.org/docs/current/sql-createindex.html>; `REINDEX`: <https://www.postgresql.org/docs/current/sql-reindex.html>; `lock_timeout`: <https://www.postgresql.org/docs/current/runtime-config-client.html>
- Transactional DDL: <https://www.postgresql.org/docs/current/ddl-alter.html>, <https://www.postgresql.org/docs/current/sql-begin.html>
- Advisory locks: <https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS>
- `psql` (`--single-transaction`, `ON_ERROR_STOP`): <https://www.postgresql.org/docs/current/app-psql.html>
- `pgstatindex` (pgstattuple): <https://www.postgresql.org/docs/current/pgstattuple.html>; `amcheck`: <https://www.postgresql.org/docs/current/amcheck.html>; `pg_amcheck`: <https://www.postgresql.org/docs/current/app-pgamcheck.html>; `pg_checksums`: <https://www.postgresql.org/docs/current/app-pgchecksums.html>
- `pg_upgrade`: <https://www.postgresql.org/docs/current/pgupgrade.html>; `vacuumdb`: <https://www.postgresql.org/docs/current/app-vacuumdb.html>
- Server signaling functions (`pg_cancel_backend`, `pg_terminate_backend`): <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SIGNAL>; `pg_sequences`: <https://www.postgresql.org/docs/current/view-pg-sequences.html>
- Routine vacuuming and transaction ID wraparound: <https://www.postgresql.org/docs/current/routine-vacuuming.html>
- Migration tools (separate projects, **not run here**): Flyway <https://flywaydb.org>, Liquibase <https://www.liquibase.org>, sqitch <https://sqitch.org>
