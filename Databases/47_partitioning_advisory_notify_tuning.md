---
layout: default
title: "Lesson 47 — Partitioning, Inheritance, Advisory Locks, LISTEN/NOTIFY and Tuning"
---

# Lesson 47 — Partitioning, Inheritance, Advisory Locks, LISTEN/NOTIFY and Tuning

**Module 16 — PostgreSQL Internals and Operations** · Lesson 4 of 4 (closes the module)
**Prerequisites:** [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`, cost settings), [Lesson 37](37_optimization_prepared_statements.md) (generic plans), [Lesson 39](39_transaction_design.md) (outbox, `lock_timeout`), [Lesson 42](42_locking_deadlocks.md) (locks), [Lesson 45](45_storage_toast_vacuum.md) (vacuum per table).
**Next:** Lesson 48 — Authentication, Roles, Privileges and Row-Level Security (see [roadmap](00_roadmap.md)).

**Scope:** **declarative partitioning** (range, list, hash; pruning; attach/detach; defaults; the primary-key rule); **table inheritance** (the older mechanism, and why it is not partitioning); **advisory locks**; **LISTEN/NOTIFY**; and **tuning basics**: how settings work (`pg_settings`, contexts, `ALTER SYSTEM`, reload versus restart, scopes) and what `work_mem` does to a plan. Partitioning *strategy* at scale, sharding and replicas are Lesson 53; monitoring and pooling are Lesson 50; `shared_buffers` and WAL settings were Lesson 44.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on a throwaway cluster with default settings, in a scratch schema `k` that I dropped afterwards. The partitioned test table was a copy of Meridian's `orders` (200,000 rows, `placed_at` from 2023-12-31 to 2024-10-04); **Meridian's own tables were not modified**. The `ALTER SYSTEM` tests changed the cluster configuration temporarily; I reset both settings and confirmed the file was back to its header only. I also created and dropped one role (`k_app`). Buffer counts come from single runs on small data; I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 35, what did a `Seq Scan` with a `Filter` and `Rows Removed by Filter` tell you about the work done?
2. In Lesson 37, when can a plan be decided at execution time instead of planning time?
3. In Lesson 39, why is an outbox row better than sending a message inside the transaction?
4. Predict: can a partitioned table have a primary key on `id` alone when it is partitioned by `placed_at`? (Answer in 1.)

## 1. Declarative partitioning

**[PG 10+]** A **partitioned table** has no storage of its own; it routes rows to **partitions** (ordinary tables) by a partition key.

```sql
CREATE TABLE k.op (
  id bigint NOT NULL, customer_id int NOT NULL, status text NOT NULL,
  total numeric(10,2) NOT NULL, placed_at timestamptz NOT NULL
) PARTITION BY RANGE (placed_at);

CREATE TABLE k.op_2023    PARTITION OF k.op FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');
CREATE TABLE k.op_2024_h1 PARTITION OF k.op FOR VALUES FROM ('2024-01-01') TO ('2024-07-01');
CREATE TABLE k.op_2024_h2 PARTITION OF k.op FOR VALUES FROM ('2024-07-01') TO ('2025-01-01');
```

Range bounds are **inclusive at the start, exclusive at the end**. I copied `public.orders` into it with `INSERT ... SELECT`. Routing by `tableoid::regclass`: **149** rows in `op_2023`, **131,040** in `op_2024_h1`, **68,811** in `op_2024_h2` (total 200,000). `pg_class` showed the parent as `relkind = 'p'` and each partition as `relkind = 'r'` with `relispartition = true`; `pg_inherits` listed the three children (partitions use the inheritance catalog).

**Strategies:** `RANGE` (dates, ids), `LIST` (discrete values), `HASH` (spread evenly). Observed: a `LIST` table on `region` with partitions for `('de','fr')` and `('us')` routed rows correctly, and inserting `'jp'` failed with `no partition of relation "ol" found for row`. A `HASH` table with modulus 3 spread 3,000 sequential ids as **1,001 / 1,003 / 996**.

**No matching partition = error.** Inserting a row dated 2026 failed: `no partition of relation "op" found for row`, `Partition key of the failing row contains (placed_at) = (2026-01-01 ...)`. A **`DEFAULT` partition** catches such rows: after `CREATE TABLE k.op_default PARTITION OF k.op DEFAULT`, the same insert landed in `k.op_default`. A default partition has a cost: adding a new partition whose range overlaps rows already in the default one fails (`updated partition constraint for default partition "op_default" would be violated by some row` when I tried to add `op_2026` with the 2026 row present). Move or delete those rows first.

### 1.1 The key rule

`ALTER TABLE k.op ADD PRIMARY KEY (id)` failed: `unique constraint on partitioned table must include all partitioning columns` (`PRIMARY KEY constraint on table "op" lacks column "placed_at"`). Each partition has its own index, so uniqueness can only be enforced **within** a partition unless the key includes the partition column. `PRIMARY KEY (id, placed_at)` worked (warm-up answer: no). Consequence: a foreign key *to* a partitioned table must reference that composite key; design with this in mind (Lesson 23).

An index created on the parent (`CREATE INDEX ON k.op (customer_id)`) was created **on every partition** (`op_2023_customer_id_idx`, `op_2024_h1_customer_id_idx`, ...), and so was each partition's primary-key index; the catalog showed six indexes for three partitions.

### 1.2 Partition pruning

The planner skips partitions that cannot match the query's conditions on the partition key.

| Query | Plan observed |
|---|---|
| `WHERE placed_at >= '2024-08-01' AND placed_at < '2024-09-01'` | **one** scan: `Seq Scan on op_2024_h2` (the other two partitions do not appear) |
| `WHERE status = 'paid'` (not the key) | **all three** partitions scanned (`Append` over three `Seq Scan`s) |
| `WHERE date_trunc('month', placed_at) = '2024-08-01'` | **all three** scanned (the condition is not on the bare key, Lesson 31/34) |
| the first query with `SET enable_partition_pruning = off` | all three scanned |

With `EXPLAIN (ANALYZE, BUFFERS)`, the pruned query read **530** shared buffers (the one partition), while the same filter on the unpartitioned `public.orders` read **1,539** (the whole table). That comparison has a caveat: `orders` has no index on `placed_at`, so it could only do a sequential scan; with an index the comparison would differ (I did not test it).

**Runtime pruning:** a prepared statement with a parameter (`placed_at >= $1 AND placed_at < $1 + interval '1 month'`) under `plan_cache_mode = force_generic_plan` showed `Append ... Subplans Removed: 2` and scanned only `op_2024_h2`: partitions were removed **at execution time** (Lesson 37).

### 1.3 Maintenance operations

Observed:

- `ALTER TABLE k.op DETACH PARTITION k.op_2023` made it a standalone table (`relispartition = false`); the parent count dropped from 200,000 + 1 (the default-partition row) to **199,852**, and the detached table still held 149 rows. (Documented: `DETACH PARTITION ... CONCURRENTLY` exists for busy systems; I did not test it.)
- I inserted a row dated 2024 into the detached table and tried `ATTACH PARTITION ... FOR VALUES FROM ('2023-01-01') TO ('2024-01-01')`: it failed with `partition constraint of relation "op_2023" is violated by some row`. After deleting that row the attach succeeded and the parent count was **200,001**. (`ATTACH` scans the table to validate unless a matching `CHECK` constraint already proves it, documented; I did not test that shortcut.)
- **Row movement:** an `UPDATE` that changed `placed_at` from 2023 into March 2024 **moved the row** from `op_2023` to `op_2024_h1` (checked with `tableoid::regclass`; the 2023 partition went from 149 to 148 rows).
- **Retiring old data:** `DETACH` then `DROP TABLE k.op_2023`: the parent went to 199,853. Dropping a partition avoids the large `DELETE`, dead tuples and vacuum work of Lessons 39 and 45.

**Rules of thumb (design reasoning, not measurements):** partition when you have a natural key (usually time), queries that filter on it, and a need to drop or archive old data cheaply; do **not** partition a table just because it is large, and avoid hundreds of tiny partitions (planning time grows; not measured here). Partitioning strategy at scale is Lesson 53.

## 2. Table inheritance (the legacy mechanism)

`CREATE TABLE k.dog (breed text) INHERITS (k.animal)` makes `dog` a child with all of `animal`'s columns. Observed:

- `SELECT ... FROM k.animal` returned rows from **both** tables (`tableoid` showed `k.animal` and `k.dog`); `FROM ONLY k.animal` returned just the parent's row.
- An `UPDATE k.animal ... WHERE id = 2` updated the row stored in the **child**.
- The parent had a primary key on `id`, yet inserting `id = 1` into the child **succeeded**: the child had **no** constraints inherited (the child's `pg_constraint` list was empty) and **no indexes** (`pg_index` count 0). Uniqueness did **not** span parent and child.

So inheritance shares columns and queries but **not** unique constraints, primary keys, or foreign keys. It is the mechanism underneath partitions, but declarative partitioning adds routing, pruning, and per-partition index creation; use partitioning for partitioned data, and treat plain inheritance as something to recognise in old schemas.

## 3. Advisory locks

**[PG]** Locks whose meaning **you** define: PostgreSQL stores and arbitrates them but does not tie them to any table or row. Useful for "only one worker runs this job", serializing a section across processes, or locking an external resource.

| Function | Behaviour |
|---|---|
| `pg_advisory_lock(key)` / `pg_advisory_unlock(key)` | **session-level**, waits; held until unlocked or the session ends |
| `pg_try_advisory_lock(key)` | returns true/false immediately |
| `pg_advisory_xact_lock(key)` | **transaction-level**, released at commit or rollback |
| `pg_advisory_unlock_all()` | release all session locks |

Keys are one `bigint` or two `int`s.

**Observed:**

- Session A took `pg_advisory_lock(42)` and slept. Session B's `pg_try_advisory_lock(42)` returned **false**; `pg_locks` showed `locktype = advisory`, `mode = ExclusiveLock`, `granted = true`, `objid = 42`, `objsubid = 1` (the single-bigint form). A blocking `pg_advisory_lock(42)` under `lock_timeout = '300ms'` failed with `canceling statement due to lock timeout`. After A released, B's try returned **true**.
- **Transaction-level** lock: visible in `pg_locks` inside the transaction (count 1), **gone after `COMMIT`** (0).
- **Session-level** lock taken inside a transaction **survived the `COMMIT`** (count 1); I had to unlock it explicitly.
- Locking the same key **twice** in one session needed **two** unlocks: the three `pg_advisory_unlock(9)` calls returned `true, true, false` (the third with `WARNING: you don't own a lock of type ExclusiveLock`).
- A text name can be turned into a key with `hashtext('invoice:2024-08')`; collisions are possible, so the lock is a **convention**, not a guarantee against anyone who uses the same number for something else.

**Cautions:** advisory locks are **not** released by `ROLLBACK` when they are session-level (use the `xact` forms inside transactions); connection pools (Lesson 50) can hand your session, with its lock, to someone else; and they share a shared-memory lock table with other locks (documented limit; not tested).

## 4. LISTEN / NOTIFY

**[PG]** A lightweight publish/subscribe between sessions: `LISTEN channel;` in one, `NOTIFY channel, 'payload';` (or `pg_notify('channel','payload')`) in another.

**Observed** with a listener session that ran `LISTEN jobs; SELECT pg_sleep(4); SELECT ...`:

- Notifications arrived **after the listener's current command finished** (psql printed `Asynchronous notification "jobs" with payload "one" received from server process with PID ...` right after the `pg_sleep` result).
- A `NOTIFY` inside a transaction that was **rolled back** was **never delivered**: notifications are sent at **commit**.
- In one transaction, `NOTIFY jobs,'dup'` twice, `NOTIFY jobs,'other'` and `pg_notify('jobs','via function')` and `COMMIT`: the listener received `dup` **once**, then `other`, then `via function`: **identical channel+payload within a transaction are collapsed**.
- A `NOTIFY` sent while **nobody was listening** was **lost**: a session that issued `LISTEN` afterwards received nothing.
- `pg_notify('jobs', repeat('x', 9000))` failed: `payload string too long` (documented limit: under 8000 bytes). `pg_notification_queue_usage()` returned `0`.

**Use it as a wake-up signal, not a queue.** Notifications are not durable, are not delivered to sessions that were not listening, and a listener that is slow or disconnected can fill the queue (documented). The reliable pattern is Lesson 39's outbox: write the event to a table in the same transaction, **and** `NOTIFY` so workers wake immediately; workers also poll the table so nothing is missed.

## 5. Tuning basics

### 5.1 How settings work

`pg_settings` shows every parameter with its current value, **unit** (`setting` is in the base unit: `work_mem 4096 kB`, `shared_buffers 16384 8kB` pages), **context** and **source**. Observed contexts on this server and what they mean (documented):

| context | count | Meaning |
|---|---|---|
| `user` | 142 | any session may `SET` it |
| `superuser` | 46 | superusers (or granted roles) may `SET` it |
| `sighup` | 95 | changed in the config file and applied by **reload** |
| `postmaster` | 57 | needs a **restart** |
| `internal`, `backend`, `superuser-backend` | 18, 2, 4 | fixed or set at connection start |

Observed: `SET shared_buffers = '256MB'` and `SET max_connections = 50` both failed: `parameter "..." cannot be changed without restarting the server`.

**`ALTER SYSTEM`** writes `postgresql.auto.conf` (the file begins `# Do not edit this file manually!`). I ran `ALTER SYSTEM SET work_mem = '8MB'` and `... SET shared_buffers = '256MB'` and then:

- Before `pg_reload_conf()`: `pg_settings` still showed the old values.
- After the reload: `work_mem` showed `8192 kB` (source `configuration file`) and a **new session** saw `8MB`; `shared_buffers` stayed at 16384 pages with **`pending_restart = true`**; `pg_file_settings` listed the `shared_buffers` entry with `applied = false` and `error = setting could not be applied`.
- `ALTER SYSTEM RESET` for both and another reload put `work_mem` back to **4096 kB, source `default`**, cleared `pending_restart`, and left the file with only its header.

**Scopes (narrowest wins):** `SET LOCAL` (one transaction: I saw `2MB` inside, `4MB` after `COMMIT`), `SET` (session), `ALTER ROLE ... SET` / `ALTER DATABASE ... SET` (new sessions; for role `k_app` the catalog `pg_db_role_setting` held `{work_mem=3MB}`), then the config files. **Pooled connections** can carry session `SET`s to the next client (Lesson 39/50).

### 5.2 `work_mem` in a plan

`work_mem` is the memory **each sort or hash operation** may use before spilling to disk; a query can have several such nodes and run in parallel workers, so the total is a multiple (documented). Observed for `SELECT * FROM public.orders ORDER BY total, id OFFSET 199990`:

| `work_mem` | Sort method | Temp buffers |
|---|---|---|
| `1MB` | `external merge  Disk: 8712kB` | `temp read=2177 written=2193` |
| `64MB` | `quicksort  Memory: 17551kB` | none |

A `GROUP BY customer_id` (10,000 groups) used a `HashAggregate` with `Batches: 1` in both cases (`Memory Usage: 1041kB` at 1 MB, `1425kB` at 64 MB), so it did not need to spill at this size. (I do not explain the small difference in reported memory, and I did not test hash joins, which have their own `Batches` behaviour, Lesson 15.)

**Reading it:** a plan line `Sort Method: external merge Disk` or `temp read/written` in `BUFFERS` is the signal that `work_mem` was too small for that node. Raise it for the session or role running that query rather than globally; a large global value multiplied by many concurrent connections can exhaust memory (documented reasoning).

### 5.3 A short, honest list of settings

Defaults on this cluster (observed): `work_mem` 4 MB, `maintenance_work_mem` 64 MB (`65536 kB`), `effective_cache_size` 4 GB (`524288 8kB` pages; a planner hint, not an allocation), `random_page_cost` 4 (Lesson 35), `shared_buffers` 128 MB (Lesson 44), `max_connections` 100, `statement_timeout` 0 (Lesson 39). **I am not recommending values.** Tune with evidence: pick a representative workload, change one setting, compare plans, `BUFFERS` and monitoring, and record the result (Lesson 37's workflow). Check which settings your hosting provider lets you change.

## 6. Meridian applications

- **`orders` by month or half-year** if retention were a requirement: range partitioning on `placed_at`, with a composite primary key `(id, placed_at)` and a default partition policy; I tested the mechanics on a copy.
- **Archive jobs** (Lesson 39) become `DETACH` + `DROP`.
- **Order-intake workers** (Lessons 39, 43): `NOTIFY` as the wake-up plus outbox polling.
- **A nightly "close the month" job:** one advisory lock keyed by month so two schedulers cannot run it twice.
- **Reports with a big `ORDER BY`:** `SET LOCAL work_mem` in that transaction.

## 7. Hands-on

**7.1** Create a range-partitioned table, load data, count rows per partition with `tableoid::regclass`.
**7.2** Try a primary key on `id` alone, then on `(id, partition key)`.
**7.3** Insert a row with no partition; add a default partition and repeat.
**7.4** Compare plans with and without a filter on the partition key; try `enable_partition_pruning = off`.
**7.5** Detach, modify, and attach a partition; observe the validation error.
**7.6** Update a row's partition key and watch it move.
**7.7** Create a table with `INHERITS` and insert a duplicate of the parent's key into the child.
**7.8** Use advisory locks from two sessions (`try`, blocking, `xact`).
**7.9** Set up `LISTEN` in one session and send notifications from another (including a rolled-back one).
**7.10** Show a spilled sort and a non-spilled sort by changing `work_mem`.
**7.11** `ALTER SYSTEM SET` a `sighup` and a `postmaster` parameter; observe `pending_restart`; reset both.

## 8. Incorrect examples

```sql
-- 1. Partitioning by one column and querying by another
SELECT * FROM op WHERE customer_id = 7;     -- scans every partition (observed for status)
```

```sql
-- 2. Unique id on a partitioned table
ALTER TABLE op ADD PRIMARY KEY (id);        -- error: must include placed_at
```

```sql
-- 3. Treating inheritance as partitioning
CREATE TABLE child () INHERITS (parent);    -- parent's primary key does not apply to child
```

```sql
-- 4. NOTIFY as a durable queue
NOTIFY jobs, 'do this';                     -- lost if nobody is listening
```

```sql
-- 5. Session-level advisory lock with a pool
SELECT pg_advisory_lock(1);                 -- the next borrower of this connection inherits it
```
Use `pg_advisory_xact_lock` inside a transaction.

```sql
-- 6. A huge global work_mem
ALTER SYSTEM SET work_mem = '2GB';          -- per node, per connection
```

## 9. Common misconceptions

- "Partitioning always speeds queries up": only queries that filter on the partition key can prune; others scan every partition (observed).
- "A partitioned table can have any primary key": it must include the partition key.
- "Inheritance enforces parent constraints on children": it does not.
- "NOTIFY guarantees delivery": it does not (lost with no listener, discarded on rollback).
- "Advisory locks are tied to rows": they are tied to nothing but the number.
- "`ALTER SYSTEM` applies immediately": it needs a reload, and some settings need a restart.

## 10. Performance and security implications

- Pruning can cut I/O (530 versus 1,539 buffers for a one-month filter), but planning grows with the number of partitions and each partition has its own indexes, statistics and vacuum (Lesson 45).
- `work_mem` is per operation: size it per query/role; watch temp usage.
- Advisory locks and `NOTIFY` are visible to any session; a hostile or buggy client can take your key or flood a channel (use roles and review who can connect; Lesson 48).
- `ALTER SYSTEM` needs superuser (or granted privilege): treat it as a configuration change with review (Lesson 52).
- Detached and dropped partitions still exist in **backups** (Lesson 51).

## 11. Connections

- Lesson 15 (hash joins) · Lesson 23 (keys, foreign keys) · Lesson 31/34 (conditions on bare columns) · Lesson 35 (`EXPLAIN`, cost settings) · Lesson 37 (generic plans, runtime pruning) · Lesson 39 (archival, outbox) · Lesson 42 (locks) · Lesson 44 (`shared_buffers`, WAL) · Lesson 45 (vacuum per partition) · Lesson 48 (roles) · Lesson 50 (pooling, monitoring) · Lesson 51 (backups) · Lesson 52 (migrations and config change) · Lesson 53 (partitioning at scale, sharding).

## 12. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the three partitioning strategies and one use for each.
- **B2.** What happens if you insert a row that fits no partition?
- **B3.** Which setting contexts need a restart?

**Predict the output**
- **P1.** A table partitioned by month on `placed_at`. A query filters `WHERE customer_id = 5`. How many partitions are scanned?
- **P2.** A transaction does `NOTIFY a,'x'; NOTIFY a,'x'; COMMIT`. How many notifications does a listener receive?
- **P3.** A session takes `pg_advisory_lock(1)` inside a transaction and commits. Is the lock still held?

**Query correction**
- **Q1.** `ALTER TABLE events ADD PRIMARY KEY (id)` fails on a table partitioned by `created_at`. Fix it.
- **Q2.** A report query spills a sort to disk. Change one setting for that report only.
- **Q3.** A job uses `pg_advisory_lock(7)` through a pooler and sometimes blocks forever. Fix it.

**Intermediate (lab)**
- **I1.** Reproduce pruning with a half-year range filter and report buffers for the partitioned and unpartitioned copies.
- **I2.** Reproduce the detach/attach validation error and fix it.
- **I3.** Reproduce the three NOTIFY behaviours (rollback, duplicate collapse, no listener).

**Advanced**
- **A1.** Design a partitioning scheme for an `events` table with 12 months of retention, daily partitions and a monthly drop job; list how a new partition is created ahead of time and what you monitor.
- **A2.** Explain why a foreign key referencing a partitioned table must use the composite key and what that means for child tables.

**Debugging**
- **D1.** Queries on a partitioned table suddenly scan every partition after a developer wrapped the date in `date_trunc`. Diagnose and fix.
- **D2.** After `ALTER SYSTEM SET shared_buffers`, nothing changes. Why, and how do you confirm?

**Interview**
- **V1.** What is partition pruning, and when does it not happen?
- **V2.** Compare `LISTEN/NOTIFY` with an outbox table.

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** Range (time or id ranges, drop old ranges); list (regions or tenants); hash (even spread).
**B2.** An error `no partition of relation ... found for row` unless a `DEFAULT` partition exists (observed).
**B3.** `postmaster` (and, in general, anything not `user`/`superuser`/`sighup`).
**P1.** All partitions (observed pattern for a non-key filter).
**P2.** One (observed duplicate collapse).
**P3.** Yes: session-level locks survive `COMMIT` (observed).
**Q1.** Use `PRIMARY KEY (id, created_at)` (observed rule).
**Q2.** `SET LOCAL work_mem = '64MB'` inside the report's transaction (observed effect).
**Q3.** Use `pg_advisory_xact_lock` inside a transaction (or `pg_try_advisory_lock` with a timeout and explicit unlock); do not hold session locks across pooled connections.
**I1.** Expect far fewer buffers on the pruned query (530 vs 1,539 on my data); yours will differ.
**I2.** Delete or move the offending row, or add a matching `CHECK` first; then attach.
**I3.** Expect: no delivery on rollback, one delivery for duplicates, none for a late listener.
**A1.** Pre-create daily partitions several days ahead with a scheduled job; drop expired ones with `DETACH` + `DROP`; keep a default partition only if you can monitor and drain it; monitor partition count, default-partition row count, and creation failures. (Design reasoning; not run.)
**A2.** A foreign key needs a unique constraint on the target, and unique constraints on a partitioned table must include the partition key; so child tables carry both columns (or you drop the foreign key and enforce the relation another way).
**D1.** The condition is no longer on the bare key (observed: all three partitions scanned); rewrite as a half-open range on `placed_at`.
**D2.** `shared_buffers` is a `postmaster` setting: it needs a restart; `pg_settings.pending_restart = true` confirms (observed).
**V1.** The planner skips partitions that cannot match; it does not happen for conditions off the key, wrapped keys, or when disabled; runtime pruning handles parameters (observed `Subplans Removed`).
**V2.** NOTIFY is a non-durable wake-up; an outbox is durable and replayable; combine them.

</details>

## 13. Interview preparation

**Q1. "What is partitioning for?"** Pruning, cheap retention, manageable maintenance. *Evaluates:* design.
**Q2. "What constraints does partitioning impose on keys?"** Unique keys must include the partition key. *Evaluates:* detail.
**Q3. "Inheritance versus partitioning?"** Partitioning adds routing, pruning and constraint enforcement; inheritance does not enforce parent constraints on children. *Evaluates:* history and precision.
**Q4. "When would you use advisory locks?"** Cross-process mutual exclusion keyed by your own id. *Evaluates:* concurrency tools.
**Q5. "Is NOTIFY reliable?"** No: not durable, lost without a listener. *Evaluates:* correctness.
**Q6. "What does work_mem do?"** Memory per sort/hash node before spilling; observed external merge vs quicksort. *Evaluates:* tuning basics.
**Q7. "How do you change a setting safely?"** Know the context; `SET LOCAL`/role scopes first; `ALTER SYSTEM` + reload or restart; verify with `pg_settings`. *Evaluates:* operations.

## 14. Practical challenge

On a scratch schema build a **partitioned event log with a job lock and wake-ups**:

1. `events(id bigint, occurred_at timestamptz, kind text, payload jsonb)` partitioned by month on `occurred_at`, primary key `(id, occurred_at)`, three monthly partitions and a default partition.
2. A function that creates next month's partition if missing.
3. A job that archives (detaches and exports counts of) the oldest partition, protected by `pg_try_advisory_xact_lock`; show two sessions where only one runs it.
4. An insert trigger or function that `NOTIFY`s a channel after each batch commit; show a listener receiving it and a rolled-back batch sending nothing.
5. A report query over one month with a large sort; show the plan with the default `work_mem` and with `SET LOCAL work_mem`.
6. A note on what you would monitor (default partition rows, partition count, temp file usage, notification queue).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the ingredients separately: partition creation, pruning, default partition, attach/detach and validation, row movement, advisory locks, notifications, `work_mem` effect, `ALTER SYSTEM` and `pending_restart`. **Not run:** the `events` schema, the partition-creation function, the archiving job, the combined listener test and the report comparison. A good answer: creates partitions with explicit bounds; handles "already exists"; uses `pg_try_advisory_xact_lock` so the second session simply skips; sends `NOTIFY` after the data is committed (or inside the transaction, knowing it is delivered at commit); and states the numbers it observed itself. Expect your numbers to differ.

</details>

## 15. Key takeaways

- Range partitions routed 149 / 131,040 / 68,811 rows; a one-month filter scanned **one** partition and read 530 buffers versus 1,539 unpartitioned (no index on the key); a non-key filter or `date_trunc(...)` scanned all three.
- A primary key must include the partition key; indexes on the parent create one per partition; no matching partition is an error unless a `DEFAULT` partition exists; a default partition can block adding an overlapping partition.
- Detach/attach validate the rows (`partition constraint ... is violated`); updating the key moves the row; dropping a partition is the cheap retention tool.
- Inheritance did not enforce the parent's primary key on the child and gave the child no indexes.
- Advisory locks: session-level survived `COMMIT`, transaction-level did not, double locks need double unlocks.
- NOTIFY: delivered at commit, duplicates collapsed, lost with no listener, payload limit enforced.
- `work_mem`: 1 MB gave `external merge Disk: 8712kB`; 64 MB gave `quicksort Memory: 17551kB`.
- `ALTER SYSTEM`: a `sighup` setting applied after reload; `shared_buffers` showed `pending_restart` until reset.

## 16. References

- Table partitioning: <https://www.postgresql.org/docs/current/ddl-partitioning.html>
- Inheritance: <https://www.postgresql.org/docs/current/ddl-inherit.html>
- `CREATE TABLE ... PARTITION OF`, `ALTER TABLE ... ATTACH/DETACH PARTITION`: <https://www.postgresql.org/docs/current/sql-createtable.html>, <https://www.postgresql.org/docs/current/sql-altertable.html>
- Advisory locks: <https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS>, functions: <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS>
- `LISTEN`, `NOTIFY`: <https://www.postgresql.org/docs/current/sql-listen.html>, <https://www.postgresql.org/docs/current/sql-notify.html>
- Server configuration, `ALTER SYSTEM`, `pg_settings`: <https://www.postgresql.org/docs/current/runtime-config.html>, <https://www.postgresql.org/docs/current/sql-altersystem.html>, <https://www.postgresql.org/docs/current/view-pg-settings.html>
- Resource consumption (`work_mem`): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
- Partition pruning settings: <https://www.postgresql.org/docs/current/runtime-config-query.html>
