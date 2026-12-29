---
layout: default
title: "Lesson 53 — Partitioning, Sharding and Read/Write Scaling"
---

# Lesson 53 — Partitioning, Sharding and Read/Write Scaling

**Module 19 — Advanced Data Architecture** · Lesson 1 of 3
**Prerequisites:** [Lesson 23](23_constraints_keys_referential_actions.md) (keys, foreign keys), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`), [Lesson 37](37_optimization_prepared_statements.md) (generic plans, runtime pruning), [Lesson 38](38_transactions_acid.md) (atomic commit), [Lesson 42](42_locking_deadlocks.md) (lock modes), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (declarative partitioning basics), [Lesson 51](51_backup_pitr_replication.md) (streaming replication, `synchronous_commit`), [Lesson 52](52_migrations_operations_troubleshooting.md) (safe migrations).
**Next:** Lesson 54 — CQRS, Event Sourcing, Outbox, CDC and Distributed Consistency (see [roadmap](00_roadmap.md)).

**Scope:** Lesson 47 taught the mechanics of declarative partitioning. This lesson is about **scale decisions**: which tool fits which problem; **moving a populated table onto partitions**; what keeps pruning working (and what silently breaks it); **partition-wise** aggregates and joins; **sharding** with `postgres_fdw` and what it cannot give you (atomic cross-shard commit, global uniqueness, safe shard-key updates); and **read replicas**: replication lag, read-your-writes, and routing reads from the client.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on the lab cluster, in a scratch schema `k` (copies of `orders` and `customers`), which I dropped afterwards. Details:

- **Shards:** I created two scratch databases, `shard1` and `shard2`, and installed `postgres_fdw` in `meridian` to reach them; **all three databases live in the same cluster on one machine**, so there is no network, no separate failure domain and no real latency. Treat the sharding results as a demonstration of **behavior and semantics**, not of distributed performance. I dropped the databases, the servers, the user mappings and the extension.
- **Replica:** I built a streaming standby from a base backup (port 5434, application name `rep1`) and gave it `recovery_min_apply_delay = '4s'` **on purpose**, so that lag is visible in a small lab. That delay is artificial; I make no claim about how much lag a real replica has. I stopped and deleted the standby.
- **Settings:** I used `ALTER SYSTEM` to set `synchronous_standby_names = 'rep1'` for the synchronous tests and **reset** it (`postgresql.auto.conf` is back to its header only). The primary was **reloaded, never restarted**.
- **Meridian:** its tables were only **read**. Buffer counts and plan shapes come from single runs on small data; I report **plan shapes, row counts, error texts and lock modes, not timings**, so nothing here is a benchmark. Anything from the documentation that I did not run is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 47, what is the rule for a primary key on a partitioned table, and why?
2. In Lesson 42, which lock does a plain `DETACH PARTITION` need on the parent, and what does that do to concurrent queries?
3. In Lesson 51, what is the difference between a standby that has **received** WAL and one that has **replayed** it?
4. Predict: if you update the shard key of a row in a foreign-table partition so that the row now "belongs" on the other shard, does PostgreSQL move it? (Answer in 5.5.)

## 1. Which problem do you have?

Scaling words get used loosely. Before choosing a tool, name the problem. This table is **design reasoning, not measurement**:

| Problem | Typical tool | What it does **not** do |
|---|---|---|
| One huge table; queries filter on a natural key (time); old data must be dropped cheaply | **Partitioning** (one node) | does not add CPU, memory or write capacity |
| Read load exceeds one server; reads can tolerate some staleness | **Read replicas** (streaming replication) | does not scale writes; reads can be stale |
| Writes or data size exceed one server | **Sharding** (split data across servers) | loses global uniqueness, atomic cross-shard commit and cheap joins unless you add machinery |
| Same hot rows read over and over | Cache or a better index (Lessons 30–34) | not a database change at all |
| Slow queries on a table that fits in memory | Fix the query or index first (Lessons 35–37) | scaling hardware or topology does not fix a bad plan |

The order matters: indexes and plans first, then partitioning for manageability, then replicas for reads, then sharding only when one primary genuinely cannot cope. Sharding is the most expensive step to reverse (section 5.7 shows why).

## 2. Moving a populated table onto partitions

Lesson 47 created partitioned tables empty or loaded from a copy. Real systems have a live table.

### 2.1 Copy and swap

I built the partitioned twin of a 200,000-row copy of `orders`, with monthly range partitions on `placed_at` plus a `DEFAULT` partition:

```sql
CREATE TABLE k.orders_p (LIKE k.orders INCLUDING DEFAULTS INCLUDING CONSTRAINTS)
  PARTITION BY RANGE (placed_at);
-- generated monthly partitions with format('%I', ...) and %L bounds, 2023-12 .. 2024-10
CREATE TABLE k.orders_p_default PARTITION OF k.orders_p DEFAULT;
ALTER TABLE k.orders_p ADD PRIMARY KEY (id);              -- fails
ALTER TABLE k.orders_p ADD PRIMARY KEY (id, placed_at);   -- works
INSERT INTO k.orders_p SELECT * FROM k.orders;
```

Observed:

- `ADD PRIMARY KEY (id)` failed: `unique constraint on partitioned table must include all partitioning columns` (`PRIMARY KEY constraint on table "orders_p" lacks column "placed_at"`). The composite key worked.
- **200,000 rows in, 200,000 out**, with 0 rows in the default partition. Per partition: 149 / 22,320 / 20,880 / 22,320 / 21,600 / 22,320 / 21,600 / 22,320 / 22,320 / 21,600 / 2,571 (2023-12 through 2024-10; sums to 200,000).
- The swap is a short transaction: `LOCK TABLE k.orders IN ACCESS EXCLUSIVE MODE; ALTER TABLE ... RENAME` twice; `COMMIT`. Afterwards `pg_class` showed `orders` with `relkind = 'p'` and `orders_old` with `'r'`.
- A foreign key from another table to `orders(id)` failed: `there is no unique constraint matching given keys for referenced table "orders"`. A foreign key **from** the partitioned table **to** `customers(id)` worked. So **referencing a partitioned table needs the composite key**; tables like `order_items` would need an `order_placed_at` column to reference it (Lesson 23). Schema design, not just DDL.
- `pg_stats` for the parent had **0 rows** after the load and **5 rows** after a manual `ANALYZE k.orders`. (Documented, not run: autovacuum does not analyze the partitioned parent itself, only the partitions; I did not wait to verify this.)

What this recipe does **not** handle (reasoning, not run): rows written to the old table **while** you copy (you need a short write freeze, a trigger or logical replication to catch up), foreign keys from other tables to the old table (the one test I made failed to be created), and identity columns: `LIKE ... INCLUDING DEFAULTS` is not documented to copy `GENERATED ... AS IDENTITY` (that is `INCLUDING IDENTITY`); I did not check what the new table's `id` looked like, so check yours before the swap.

### 2.2 Attach an existing table

The cheaper route for **new** data (a month loaded elsewhere) is `ATTACH PARTITION`. I made `orders_p_2024_11` as a standalone table (500 rows), then attached it with `client_min_messages = debug1` to see what PostgreSQL did:

| Situation | What PostgreSQL printed |
|---|---|
| no `CHECK`, default partition present | `verifying table "orders_p_2024_11"`, **`verifying table "orders_p_default"`**, `validating foreign key constraint "orders_customer_id_fkey"` |
| matching `CHECK (placed_at >= ... AND placed_at < ...)`, default partition present | `partition constraint for table "orders_p_2024_11" is implied by existing constraints`, but **`verifying table "orders_p_default"` still ran** |
| matching `CHECK`, **no** default partition | only `partition constraint ... is implied by existing constraints` (no scan of the new table) |

Two lessons: a matching `CHECK` lets `ATTACH` skip scanning the **new** table, and a **default partition must be scanned** on every attach to prove it holds no row in the new range. A big default partition makes every attach slow.

Locks held during a plain attach (rolled back; from `pg_locks`): the **parent** `orders` had `ShareUpdateExclusiveLock` (so reads and writes continue), the **new partition** had `AccessExclusiveLock`, and `customers` showed `ShareRowExclusiveLock` and `AccessExclusiveLock` (the foreign key was cloned onto the new partition; I did not investigate why `customers` showed both). A plain `DETACH PARTITION` held `AccessExclusiveLock` on **both** the parent and the partition: it blocks every query on the parent for as long as it waits.

**`DETACH PARTITION ... CONCURRENTLY` [PG 14+]** avoids that parent lock. Observed:

- With a default partition present: `cannot detach partitions concurrently when a default partition exists`.
- Inside a transaction block: `ALTER TABLE ... DETACH CONCURRENTLY cannot run inside a transaction block`.
- On its own, with no default partition: it worked (`relispartition = f` afterwards).

(Documented, not run: if a concurrent detach is interrupted, the partition is left in a "detach pending" state that you must finish with `DETACH ... FINALIZE`.)

## 3. Pruning: keeping it working

Lesson 47 showed pruning on a three-partition table. At 12 partitions (11 months plus the attached `2024_11`) with indexes on `customer_id` and `placed_at`:

| Query | Observed plan |
|---|---|
| `WHERE customer_id = 7` | `Append` over **all 12 partitions**: one scan per partition (the tiny `2023_12` partition used a `Seq Scan`; the others a bitmap or index scan on that partition's own index) |
| `WHERE placed_at >= '2024-03-01' AND placed_at < '2024-04-01' AND customer_id = 7` | **one** partition: `Bitmap Heap Scan on orders_p_2024_03` |
| `WHERE date_trunc('month', placed_at) = '2024-03-01'` | **all 12** partitions (`Parallel Append`, each with `Filter: (date_trunc(...))`) |
| `WHERE placed_at >= now() - interval '2 years'` | `Append ... Subplans Removed: 11`: pruned **at execution time** because `now()` is stable, not constant (the result depends on today's date) |

So: a lookup by a **non-key** column visits every partition and opens every partition's index; a condition that **wraps** the key in a function defeats pruning (the same rule as Lesson 31/34 for indexes); a stable expression prunes only at run time. With 12 partitions the cost is small; (documented, not measured) planning time and memory grow with the number of partitions, which is why "thousands of tiny partitions" is a known anti-pattern.

### 3.1 Partition bounds and the time zone

A `timestamptz` bound is stored as a **fixed instant**. After `CREATE TABLE ... FOR VALUES FROM ('2024-12-01') TO ('2025-01-01')` in my session (`America/Bogota`, UTC-05:00), the stored bound was:

```
FOR VALUES FROM ('2024-12-01 00:00:00-05') TO ('2025-01-01 00:00:00-05')
```

Then I inserted the literal `'2024-12-01 00:00:00'` from a session with `SET timezone = 'UTC'`. That is `2024-11-30 19:00` in Bogota, so it **landed in the November partition**, not December (`tableoid` showed `orders_p_2024_11`). A row at `2024-12-31 23:59:59.999999-05` landed in December, and `2025-01-01 00:00:00-05` failed with `no partition of relation "orders" found for row` (no default partition at that point). **Months are defined by the time zone in force when the partition was created**; sessions in other zones will see different "month" boundaries. Fix by deciding one zone for partitioning (often UTC), writing bounds with an explicit offset, and keeping application sessions in that zone or converting explicitly.

### 3.2 Automating partition creation

Partitions must exist before data arrives. I wrote an idempotent helper (called with the parent and a month):

```sql
CREATE FUNCTION k.ensure_month(p_parent regclass, p_month date) RETURNS text LANGUAGE plpgsql AS $$
DECLARE nm text := format('%s_%s', split_part(p_parent::text,'.',2), to_char(p_month,'YYYY_MM'));
BEGIN
  EXECUTE format('CREATE TABLE IF NOT EXISTS k.%I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                 nm, p_parent, date_trunc('month',p_month)::date,
                 (date_trunc('month',p_month)+interval '1 month')::date);
  RETURN nm;
END $$;
```

Observed: the first call for `2024-12-15` created `orders_2024_12`; the second printed `relation "orders_2024_12" already exists, skipping` and returned the same name (13 partitions in total). A call for November failed with `partition "orders_2024_11" would overlap partition "orders_p_2024_11"`: **my helper's naming scheme (`orders_...`) did not match the name of the partition I had attached earlier (`orders_p_...`)**, so `IF NOT EXISTS` looked for a different name and PostgreSQL then caught the range overlap. Lesson: generate partition names in one place, and let an overlap error be a loud failure rather than something to swallow. Who calls the helper (a scheduler, a migration, a job; not `pg_cron`, which I did not install) is up to you; a missed run means inserts fail unless a default partition exists, and a default partition has the attach cost shown in 2.2.

## 4. Partition-wise aggregates and joins

Both settings are **off by default** (`SHOW` printed `off` for `enable_partitionwise_aggregate` and `enable_partitionwise_join`). I built copies of `orders` and `customers`, both **hash-partitioned into 4** on the join column (`customer_id` and `id`), and compared plans.

**Aggregate** (`SELECT customer_id, sum(total) ... GROUP BY customer_id`, grouping on the partition key):

- default: one `HashAggregate` on top of an `Append` of four `Seq Scan`s (everything flows up, then is grouped);
- with `enable_partitionwise_aggregate = on`: a **separate `HashAggregate` per partition** under a `Parallel Append`, with no final aggregate needed because each key lives in exactly one partition.

**Join** (`count(*) FROM orders o JOIN customers c ON c.id = o.customer_id`):

- default: one `Parallel Hash Join` over two `Parallel Append`s (join after appending);
- with `enable_partitionwise_join = on`: **four smaller joins**, partition `oh2` with `ch2`, and so on, under one `Append`. Both the partitioned and the plain query returned **200,000**.

Conditions (documented, not run beyond the above): the two tables must be partitioned **the same way** on the join key (same strategy and matching bounds). That is the property that later makes sharding joins cheap: **co-locate rows that are joined together** by choosing the same shard key. Why the settings are off by default (planning cost grows with the number of partitions) is documented; I did not measure it.

## 5. Sharding with `postgres_fdw`

**[PG]** `postgres_fdw` lets one database query tables in another as **foreign tables**, and a partitioned table may have foreign tables as partitions. That gives a **router** database whose partitions live on other servers. This is a teaching version of sharding (see the disclosure above: same cluster, no network).

Setup in `meridian` (the remote databases each had `orders_s`, same columns as `orders`, `PRIMARY KEY (id)`):

```sql
CREATE EXTENSION postgres_fdw;
CREATE SERVER sh1 FOREIGN DATA WRAPPER postgres_fdw OPTIONS (host '/tmp', port '5433', dbname 'shard1');
CREATE SERVER sh2 FOREIGN DATA WRAPPER postgres_fdw OPTIONS (host '/tmp', port '5433', dbname 'shard2');
CREATE USER MAPPING FOR postgres SERVER sh1 OPTIONS (user 'postgres');   -- same for sh2
CREATE TABLE k.so (id bigint NOT NULL, customer_id int NOT NULL, status text NOT NULL,
                   total numeric(10,2) NOT NULL, placed_at timestamptz NOT NULL)
  PARTITION BY HASH (customer_id);
CREATE FOREIGN TABLE k.so_1 PARTITION OF k.so FOR VALUES WITH (MODULUS 2, REMAINDER 0)
  SERVER sh1 OPTIONS (schema_name 'public', table_name 'orders_s');
CREATE FOREIGN TABLE k.so_2 PARTITION OF k.so FOR VALUES WITH (MODULUS 2, REMAINDER 1)
  SERVER sh2 OPTIONS (schema_name 'public', table_name 'orders_s');
```

The shard key is `customer_id`. (My first attempt omitted `schema_name`; the remote query then targeted `k.orders_s`, and failed with `relation "k.orders_s" does not exist`. By default the remote schema is taken from the **local** one.)

### 5.1 Routing

I inserted the first 20,000 orders through the router. Counts by partition: **10,016** in `so_1` and **9,984** in `so_2`. Connecting to each shard database directly confirmed it: `shard1` held 10,016 rows and `shard2` 9,984.

### 5.2 What gets pushed to a shard

With `EXPLAIN (VERBOSE, COSTS OFF)`:

| Query | Observed |
|---|---|
| `WHERE customer_id = 7` | **one** `Foreign Scan on k.so_2`; `Remote SQL: SELECT ... FROM public.orders_s WHERE ((customer_id = 7))`: pruning works across servers |
| `WHERE status = 'paid' AND total > 900` | `Append` of **both** foreign scans, with the filter inside each `Remote SQL`: the filter ships to the shard, but both shards are asked |
| `GROUP BY status` with `count(*), sum(total)` | each `Remote SQL` was `SELECT status, total FROM public.orders_s`: **no aggregate was pushed**; the router fetched the rows and aggregated locally. With `enable_partitionwise_aggregate = on` the plan had `Partial HashAggregate` nodes **above** the foreign scans, still local; the remote query was unchanged. The result matched the unsharded table (`paid` 14,000 / 3,548,140.00, and so on) |
| `ORDER BY placed_at DESC LIMIT 5` | `Limit` over `Merge Append`; each `Remote SQL` had `ORDER BY placed_at DESC NULLS FIRST` but **no `LIMIT`**: the router may have to read many sorted rows before it can stop (I did not measure how many) |
| join with local `customers` on `o.id = 5000001` | `Nested Loop` over an `Append` of both foreign scans (the filter is on `id`, not the shard key, so both shards are asked), then an index lookup on the local table |

Takeaway: with `postgres_fdw` as tested here (16.15, default options), **what you filter by the shard key stays on one shard; aggregates, sorts with limits and joins mostly move rows to the router.** Options such as `use_remote_estimate` and `fetch_size`, and asynchronous foreign scans, exist; I did not test them.

### 5.3 No global uniqueness

`id` is unique **per shard** (`PRIMARY KEY (id)` in each). I inserted `id = 5000001` with a customer that hashes to shard 1 and again with a customer that hashes to shard 2: **both succeeded**, and `SELECT ... WHERE id = 5000001` returned two rows (`k.so_1` and `k.so_2`). A third insert of the same id into shard 1 failed (`duplicate key ... orders_s_pkey`). On the router, `ALTER TABLE k.so ADD PRIMARY KEY (id, customer_id)` failed with `cannot create unique index on partitioned table "so"` (`Table "so" contains partitions that are foreign tables.`), and a foreign key referencing `so(id, customer_id)` failed with `there is no unique constraint matching given keys`. **Uniqueness across shards must come from the id scheme** (a shard-aware id such as a per-shard sequence plus a shard number, or a UUID), not from the database. Foreign keys across shards are not available either.

### 5.4 No atomic cross-shard commit

I added a **deferred** unique constraint to `shard2.orders_s` (`UNIQUE (total) DEFERRABLE INITIALLY DEFERRED`), so a violation is reported only at `COMMIT`. In one router transaction I inserted one row for shard 1 and **two rows with the same `total` for shard 2**, then committed. Result: `ERROR: duplicate key value violates unique constraint "uq_total"` with `CONTEXT: remote SQL command: COMMIT TRANSACTION`, **and afterwards `shard1` held the row (count 1) while `shard2` held none (count 0)**. I ran it with the statements in two different orders; both ended the same way. So **a transaction spanning two foreign servers is not atomic**: remote commits are sent one after another, and a failure at the second leaves the first committed. (Documented, not run: two-phase commit with `PREPARE TRANSACTION` exists in core but `postgres_fdw` does not use it; I did not test a coordinator for it. The order in which the remote commits are sent is an implementation detail; I only observed that shard 1 won in my two runs.) Designs that survive this: keep each business transaction inside **one** shard (choose the shard key so it does), or make cross-shard work idempotent and retryable (Lesson 54 develops outbox and consistency patterns).

### 5.5 Shard-key updates: a silent misplacement

Warm-up question 4. Row `5000010` was inserted with `customer_id = 7920` (hashes to shard 1). I ran `UPDATE k.so SET customer_id = 1677 WHERE id = 5000010;` (1677 hashes to shard 2). No error. Then:

- `SELECT ... WHERE id = 5000010` (all shards): **1 row**, still physically in `k.so_1` but now with `customer_id = 1677`.
- `SELECT ... WHERE customer_id = 1677 AND id = 5000010` (pruned to shard 2): **0 rows**.
- `... WHERE customer_id = 7920 AND id = 5000010` (pruned to shard 1): **0 rows**.
- `DELETE FROM k.so WHERE customer_id = 1677 AND id = 5000010`, then a lookup by `id`: **the row was still there**.

The row became **unreachable by its shard key**, with no error. The same kind of `UPDATE` on a **local** hash-partitioned table left the row in the partition that matches its new key (`tableoid` showed `k.lh1` for `c = 1677`), i.e. PostgreSQL did the move itself. I did not find documentation text for this exact behavior, so treat it as **observed on 16.15** and verify on your version. Rules that follow: make the shard key immutable, revoke the ability to update it (a trigger or a privilege, Lesson 48), and move rows between shards with an explicit delete-and-insert in application code.

### 5.6 DDL does not propagate

`ALTER TABLE k.so ADD COLUMN note text` succeeded on the router and added the column to the foreign partitions' **local definitions**. The next `INSERT` then failed: `column "note" of relation "orders_s" does not exist` (`remote SQL command: INSERT INTO public.orders_s(id, ..., note) ...`). Schema changes must be applied to **every shard** (in a controlled order, with the Lesson 52 techniques) and **then** to the router. I dropped the column afterwards.

### 5.7 Resharding is data movement

Hash partitioning needs a modulus. I loaded the 10,000 customer ids into hash-partitioned tables of modulus 2, 3 and 4 (local tables, only to count):

- **2 → 4 shards:** every row's new remainder (mod 4) maps onto its old remainder (mod 2), so each old shard splits cleanly into two. With old shards keeping remainders 0 and 1, **4,984 of 10,000 rows (about half) must move** to the new shards.
- **2 → 3 shards:** comparing remainders, **6,633 of 10,000** rows land on a different remainder, so a naive 3-way split would move about two thirds.
- PostgreSQL itself refuses a non-factor modulus in one table: `every hash partition modulus must be a factor of the next larger modulus` (`The new modulus 3 is not divisible by 2`).

Doubling is the natural growth path for hash partitioning; any other change is a bigger move. Planning for more shards than you need today (several logical partitions per physical server) is the usual way to avoid resharding. (Reasoning, not run.)

### 5.8 What I did not test

Citus and other distributed PostgreSQL extensions (not installable here), logical-replication-based online resharding, two-phase commit coordination, connection pooling to shards (Lesson 50), foreign-server failover, and any real network or load.

## 6. Read replicas

Streaming replication was introduced in Lesson 51. Here the question is: **what does an application see?**

### 6.1 Setup and basics

I built a standby with `pg_basebackup -R -X stream`, set `application_name=rep1` in `primary_conninfo`, and added `recovery_min_apply_delay = '4s'` (**artificial**, to make lag visible). `pg_stat_replication` on the primary showed `rep1 | streaming | async`. On the standby, `pg_is_in_recovery()` was `t` and an `INSERT` failed with `cannot execute INSERT in a read-only transaction`.

### 6.2 A stale read

On the primary I inserted a row and read `pg_current_wal_lsn()` right after the commit (`0/A60D4438`). Immediately on the standby:

- `count(*)` on the table: **0** (the row is not visible yet);
- `pg_last_wal_receive_lsn() >= lsn` was **true** and `pg_last_wal_replay_lsn() >= lsn` was **false**, with **40 bytes** still to replay (the primary's `pg_stat_replication` showed 272 bytes between `sent_lsn` and `replay_lsn` a moment earlier: it is a moving number);
- polling the replay position, it became true after **5 polls** one second apart; then the count was **1** and the primary reported **0** unreplayed bytes.

The WAL had **arrived**, but had not been **applied**; a reader on the standby saw the old state. Real lag comes from load, long conflicting queries (Lesson 51) or network; the mechanism is the same.

### 6.3 A read-your-writes pattern

An application that must see its own write can pass an **LSN token**: after commit on the primary, read `pg_current_wal_lsn()` (a value at or after the commit's position); before a read on a replica, check `pg_last_wal_replay_lsn() >= token` (as in 6.2), wait briefly or fall back to the primary if it is not true. This is a **design pattern** built from the functions I ran; I did not build a router around it.

### 6.4 `synchronous_commit` levels

With `synchronous_standby_names = 'rep1'` set and reloaded, `pg_stat_replication` showed `sync_state = sync`.

| Setting for the committing session | Observed |
|---|---|
| `on` | `COMMIT` returned; **the row was not visible on the standby** (count 0): the standby had the WAL, not yet applied |
| `remote_apply` | the committing session showed `wait_event_type = IPC`, `wait_event = SyncRep` while it waited; after it returned, the row **was visible** on the standby (count 1). A second run (commit, then immediate read) also saw the row |

So `remote_apply` gives read-your-writes on that standby at the cost of making the commit wait for replay. With my artificial 4-second delay that wait is long; on a real system it depends on lag. I report **no durations**.

**When the standby is unavailable**, the same setting becomes an availability problem. I stopped the standby and committed with `remote_apply`: the session **waited** (`IPC/SyncRep`), and **another session did not see the row** on the primary meanwhile (count 0): the commit is not visible until the wait ends. A session using `SET synchronous_commit = local` committed normally. After I removed `synchronous_standby_names` and reloaded, the waiting commit **completed** (row 5 present) and the final table held ids 1–6. Per the documentation (not tested here) a lagging or absent synchronous standby also stalls every session that is waiting for it.

### 6.5 Routing from the client with libpq

**[PG 10+ for `read-write`; PG 14+ for the other values]** (documented) `libpq` accepts several hosts and `target_session_attrs`. With `host=/tmp,/tmp port=...` listing the primary (5433) and the standby (5434):

| `target_session_attrs` | Connected to |
|---|---|
| `read-write` (hosts listed standby first) | **primary** (5433), skipping the standby |
| `standby` | **standby** (5434) |
| `prefer-standby` | standby (5434) |
| `read-only` | standby (5434) |
| `prefer-standby`, standby **stopped** | fell back to the **primary** |
| `standby`, standby **stopped** | error: `connection ... failed: server is not in hot standby mode` (the primary was refused) |

Two more observations: a session opened with `options='-c default_transaction_read_only=on'` on the primary got `transaction_read_only = on` and `INSERT` failed with the same read-only error as the standby; and with `target_session_attrs=read-write` plus that option, the connection was **rejected** with `session is read-only`. So "read-write" means "this session can write right now", not "this is the primary".

Client-side routing decides *where* a connection goes; it does not decide *whether staleness is acceptable*. That policy (which reads may go to a replica) belongs in the application: replica for dashboards and search, primary for "read after write" paths (6.3, 6.4).

## 7. Meridian applications

- **`orders`** is the table most likely to grow without bound. If retention became a requirement, monthly range partitions on `placed_at` with composite key `(id, placed_at)` would make "drop the oldest month" a metadata operation; the cost is that `order_items` would need the order date to reference it (2.1) and every lookup by `customer_id` alone visits every partition (3). I tested the mechanics on a copy; Meridian was not changed.
- **Read replica for reporting:** Meridian's point lookups are small and keyed; a dashboard scanning all 200,000 orders is the kind of query a replica could take (6.5), at the price of staleness (6.2) and of the Lesson 51 conflict behavior.
- **Sharding Meridian is not justified:** 200,000 orders and 10,000 customers fit comfortably on one node. If it grew, the natural key is `customer_id`, which co-locates a customer's orders and (if given the same key) items, so the most common join stays on one shard; global reports would then need to fan out (5.2).
- **Health note carried over from Lesson 52:** 5 foreign keys on Meridian are unindexed; adding the missing indexes would matter before partitioning, because every partition would copy the problem.

## 8. Hands-on

**8.1** Build a range-partitioned twin of a table, load it, swap names in a transaction; compare row counts per partition.
**8.2** Try a primary key on `id` alone, then `(id, partition key)`; try a foreign key to `id` alone.
**8.3** Attach an existing table with and without a matching `CHECK`; read the `debug1` messages; repeat with a default partition present.
**8.4** Run `DETACH ... CONCURRENTLY` inside a transaction, with a default partition, and on its own.
**8.5** List the locks of `ATTACH` and `DETACH` in a rolled-back transaction.
**8.6** Compare plans for a key filter, a non-key filter, a function over the key and a stable expression such as `now()`.
**8.7** Create a partition with bounds in one time zone; insert a boundary literal from a session in another.
**8.8** Write and test an idempotent partition-creation helper; make its naming collide with an existing partition.
**8.9** Turn partition-wise aggregate and join on and off for two co-partitioned tables.
**8.10** Build two scratch databases and a `postgres_fdw` router; insert through it and count rows per shard.
**8.11** Read `EXPLAIN (VERBOSE)` for a pruned lookup, a non-key filter, an aggregate and an `ORDER BY ... LIMIT`; note what ships to the shard.
**8.12** Insert the same `id` on both shards; try a global primary key.
**8.13** Make a two-shard transaction fail at `COMMIT` using a deferred constraint; check each shard.
**8.14** Update a shard key through the router; look the row up by id and by key.
**8.15** Change a parent's schema and see the remote failure.
**8.16** Compare hash modulus 2 with 3 and 4 and count moved rows.
**8.17** Build a standby (with an artificial apply delay), write on the primary and read on the standby; use LSNs to explain what you see.
**8.18** Set `synchronous_standby_names` and compare `on` with `remote_apply`; then stop the standby and watch the waiting commit.
**8.19** Use `target_session_attrs` with two hosts and each of `read-write`, `standby`, `prefer-standby`.
**8.20** Clean up everything you created (including settings) and verify.

## 9. Incorrect examples

```sql
-- 1. Partition key missing from the primary key
ALTER TABLE orders_p ADD PRIMARY KEY (id);          -- ERROR: must include all partitioning columns
```

```sql
-- 2. Month bounds without thinking about the time zone
... FOR VALUES FROM ('2024-12-01') TO ('2025-01-01')    -- fixed instants in the creator's zone
```

```sql
-- 3. Filtering the partition key through a function
WHERE date_trunc('month', placed_at) = '2024-03-01'     -- all partitions scanned
```

```sql
-- 4. Default partition plus frequent ATTACH
-- every attach scans the default partition; DETACH CONCURRENTLY is refused
```

```sql
-- 5. Counting on global uniqueness across shards
INSERT ... (id = 5000001) on shard 1 and on shard 2        -- both succeed
```

```sql
-- 6. Assuming a two-shard transaction is atomic
BEGIN; INSERT (shard 1); INSERT (shard 2); COMMIT;          -- one shard can commit while the other fails
```

```sql
-- 7. Updating the shard key through the router
UPDATE sharded SET customer_id = <other shard's key> ...;   -- no error; the row is unreachable by key
```

```sql
-- 8. Reading your own write from a replica
-- write on primary, immediately SELECT on a standby: the row may not be there
```

## 10. Common misconceptions

- "Partitioning makes every query faster": only queries that filter on the key (in a prunable form) benefit; the others visit every partition (3).
- "Partitioning scales writes": it is one server; sharding is what spreads writes.
- "A partitioned table has a global unique index": uniqueness must include the partition key; across shards there is none.
- "`ATTACH PARTITION` is a metadata change": it can scan the new table and the default partition unless a `CHECK` proves the range (2.2).
- "Foreign-table sharding gives distributed transactions": a failure at the second commit left the first committed (5.4).
- "An aggregate over a sharded table is computed on the shards": in this test every row was shipped to the router (5.2).
- "Replica reads are always current": the standby had received WAL but not replayed it (6.2).
- "`remote_apply` is free": the committing session waits, and a missing standby stalls it (6.4).
- "`target_session_attrs=read-write` means primary": it means the session can write (6.5).

## 11. Performance and security implications

- Every partition has its own indexes, statistics and vacuum (Lesson 45): more partitions mean more catalog objects and more planning work (documented, not measured here).
- Pruning at execution time (stable expressions, parameters) still **plans** all partitions; plan shape for fixed vs generic plans is Lesson 37.
- The router's **network and memory** become the bottleneck for fan-out queries (5.2); aggregates that ship every row to one node do not scale (observed shape, not measured).
- A replica adds an attack surface and a **second copy of the data**: encrypt the replication connection (Lesson 49), restrict `pg_hba.conf` replication entries (Lesson 48), and remember that row-level security and column privileges are enforced per server: the replica needs the **same roles** (they are replicated, since roles are cluster-wide).
- `postgres_fdw` stores **credentials** in user mappings; a non-superuser needs a password and the right `pg_hba.conf` rule on the remote side (documented; in the lab I used a superuser over a trusted socket, which you should not copy). Treat the foreign server definition as a privileged object and review who may create or use it (Lesson 48).
- Monitoring: lag (6.2) and waiters in `IPC/SyncRep` (6.4) belong on the Lesson 50 dashboard; unreplicated or abandoned replication slots retain WAL (Lesson 51).

## 12. Connections

- Lesson 15 (join algorithms) · Lesson 23 (keys, foreign keys) · Lesson 31/34 (conditions on bare columns) · Lesson 35 (`EXPLAIN`) · Lesson 37 (generic plans, runtime pruning) · Lesson 38 (atomic commit) · Lesson 42 (lock modes) · Lesson 44 (WAL) · Lesson 45 (vacuum per partition) · Lesson 47 (partitioning basics) · Lesson 48 (roles, user mappings) · Lesson 50 (pooling, monitoring) · Lesson 51 (replication, slots, PITR) · Lesson 52 (migrations, lock timeouts) · Lesson 54 (outbox, CDC and distributed consistency).

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name three scaling tools and the problem each one addresses.
- **B2.** Why must the primary key of a partitioned table include the partition key?
- **B3.** What is the difference between WAL **received** and WAL **replayed** on a standby?

**Predict the output**
- **P1.** A table partitioned into 12 monthly partitions has an index on `customer_id`. How many partitions does `WHERE customer_id = 7` visit?
- **P2.** `ATTACH PARTITION` of a table that has a matching `CHECK`, on a parent that has a default partition. Is any table scanned?
- **P3.** On a router with two foreign-table hash partitions, you update a row's shard key to a value that hashes to the other shard. What happens?
- **P4.** `synchronous_commit = on` with a synchronous standby: is the row guaranteed visible on that standby right after `COMMIT` returns?

**Query correction**
- **Q1.** Rewrite `WHERE date_trunc('month', placed_at) = '2024-03-01'` so it can prune.
- **Q2.** `CREATE TABLE p PARTITION OF t FOR VALUES FROM ('2025-01-01') TO ('2025-02-01')` was run by a session in `America/Bogota`, but the application sets `timezone = 'UTC'`. What goes wrong at the boundaries, and what do you change?
- **Q3.** A reporting query on a replica joins to a row the user just created. What do you add?

**Intermediate**
- **I1.** Plan the migration of a live 500 GB `events` table to monthly partitions with minimal downtime. State what you would test on a copy.
- **I2.** Write the retention job for "keep 18 months": what does it create, detach, drop, and what are its failure modes?
- **I3.** Design the routing policy for a web application with a primary and two replicas: which request types go where?

**Advanced**
- **A1.** Choose a shard key for a multi-tenant application (tenants, users, orders, order items) and justify it; list what stops working across shards.
- **A2.** Plan growing from 2 to 4 hash shards online: data movement, the dual-read or dual-write period, and the cut-over.
- **A3.** A business operation must update rows on two shards. Describe two designs that tolerate a failure between the two commits.

**Debugging challenges**
- **D1.** Right after checkout, the order page shows "order not found" for a few seconds, then works. List the causes you would check, in order.
- **D2.** On the sharded table, `WHERE customer_id = 1677` returns nothing for an order you can find by `id`. What happened, and how do you repair it?
- **D3.** `ALTER TABLE ... ATTACH PARTITION` takes minutes and blocks other work. What do you inspect, and what do you change?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Partitioning (one huge table, key-based queries, cheap retention); read replicas (read load, tolerating staleness); sharding (writes or data beyond one server). Section 1.
**B2.** Each partition has its own index, so uniqueness is enforced only inside a partition; including the partition key makes "same key" imply "same partition" (observed error text in 2.1).
**B3.** Received: the WAL reached the standby. Replayed: its changes are applied and visible to queries (6.2: received true, replayed false, count 0).

**P1.** All 12 (observed `Append` with 12 scans, 3).
**P2.** The new table is not scanned (the `CHECK` implies the range), but the **default partition** is (observed `verifying table "orders_p_default"`, 2.2).
**P3.** No error and no move: the row stays on its old shard with the new key and becomes unreachable by key (observed, 5.5).
**P4.** No. `on` waits for the standby to flush the WAL, not to replay it (observed count 0, 6.4). Use `remote_apply` if the standby must show it.

**Q1.** `WHERE placed_at >= '2024-03-01' AND placed_at < '2024-04-01'` (bare key, half-open range; observed pruning to one partition).
**Q2.** The bounds were stored in Bogota's offset, so a UTC literal like `'2025-01-01 00:00:00'` falls five hours earlier in Bogota time and lands in December's partition (the same effect I observed in 3.1). Decide one zone for partitioning, create bounds with an explicit offset (`'2025-01-01 00:00:00+00'`), and keep application sessions in that zone.
**Q3.** Route that read to the primary, or use the LSN token and wait for replay (6.3), or `remote_apply` for the write (6.4) if the cost is acceptable.

**I1.** Outline: create the partitioned twin; copy history in batches (Lesson 52 techniques); capture changes during the copy (a trigger, or logical replication, **not run here**); verify counts per partition and checksums per month; swap in a short transaction with `lock_timeout` and retry (2.1); keep the old table for rollback; re-point foreign keys (2.1). On a copy test: the composite key, foreign keys, `ATTACH` scan behavior (2.2) and plans for your top queries (3).
**I2.** Create next months ahead of time (3.2); detach (`CONCURRENTLY` if no default partition, 2.2); archive if needed (backup first, Lesson 51); drop. Failure modes: a missed creation run means inserts fail; a default partition makes attach slow and blocks concurrent detach; a leftover "detach pending" state needs `FINALIZE` (documented, not run).
**I3.** Writes and "read after write" paths: primary. Dashboards, search, exports: replicas, with a staleness budget. Use `target_session_attrs` or separate pools (6.5); fail over to the primary if the replica lags beyond the budget.

**A1.** Typically `tenant_id` (co-locates a tenant's users, orders and items so most joins stay on one shard). Stops working: global unique ids, foreign keys across tenants, cross-tenant reports (fan-out), moving a tenant between shards (data movement). Consider large tenants (hot shards).
**A2.** With hash partitioning, doubling splits each shard cleanly (about half of rows move, 5.7): provision new shards, copy the moving half with change capture, dual-write or read from both, verify, switch the router's partition map, delete the moved rows from the old shards. (Not run.)
**A3.** (a) Make each step idempotent and driven by an outbox so a retry completes the second shard; (b) a saga: do step 1 with a compensating action if step 2 fails permanently. Both detailed in Lesson 54. A coordinator using two-phase commit is the third option (documented, not run).

**D1.** Is the read going to a replica (lag, 6.2)? Does the app read before the commit completes (transaction boundaries, Lesson 39)? Is there a cache? Fix: read from the primary for that path, use an LSN token, or `remote_apply`.
**D2.** The shard key was updated through the router; the row is on a shard that no longer matches its key (5.5). Find it with a query by `id` (all shards), then delete and re-insert it with a correct key; forbid key updates.
**D3.** Check `debug1` messages for scans (2.2): a missing `CHECK` or a large default partition; check `pg_locks` for what blocks the attach (the new partition takes `AccessExclusiveLock`) and for long transactions on the parent. Add the `CHECK` (validated) first, empty or shrink the default partition, and use `lock_timeout` with retry.

</details>

## 14. Interview preparation

**Q1. "When would you partition a table?"** A natural key (usually time), queries that filter on it, and a need to drop or archive old data cheaply; not just because it is big. *Evaluates:* judgment.
**Q2. "What can go wrong when you partition an existing table?"** Composite primary key, foreign keys to it, the copy window, defaults and identity, time zones of bounds, missing partitions. *Evaluates:* migration thinking.
**Q3. "Why can `ATTACH PARTITION` be slow?"** It scans the new table unless a matching `CHECK` exists, and scans the default partition. *Evaluates:* depth.
**Q4. "Replicas versus sharding?"** Replicas scale reads with staleness; sharding scales writes and size and costs uniqueness, joins and atomic commit. *Evaluates:* architecture.
**Q5. "How do you give a user read-your-writes with replicas?"** Read from the primary, pass an LSN token, or `remote_apply` at a price. *Evaluates:* consistency design.
**Q6. "Can a `postgres_fdw`-sharded table keep a global primary key?"** No; uniqueness per shard only; use shard-aware ids. *Evaluates:* sharding limits.
**Q7. "What does a two-shard transaction guarantee?"** Nothing atomic through `postgres_fdw`; design idempotent retries or sagas. *Evaluates:* distributed correctness.
**Q8. "How do you choose a shard key?"** High cardinality, in nearly every query, immutable, co-locates what is joined, spreads load. *Evaluates:* data modeling.

## 15. Practical challenge

Design and test a **scale-out plan for Meridian's `orders`** as if it had grown a thousandfold:

1. On a scratch schema, build a monthly range-partitioned copy of `orders` with composite key `(id, placed_at)`; load it; swap; check counts per partition and `pg_stats` after `ANALYZE`.
2. Decide the time zone for partition bounds and show a boundary row landing where you intend, from a session in another zone.
3. Attach a prepared month with and without a `CHECK`; record what is scanned; repeat with and without a default partition.
4. Show plans for five queries your application would run, and say which prune and which fan out.
5. Build a two-shard `postgres_fdw` router on `customer_id`; show a pruned lookup, a fan-out, and what the aggregate ships.
6. Show the failures: duplicate id across shards, a two-shard transaction failing at commit, and a shard-key update; state the application rules that prevent each.
7. Build a standby; show a stale read; show the LSN-token wait and `remote_apply`; show `target_session_attrs` routing.
8. Write a one-page recommendation: what you would do first, second and third for a thousand-fold growth, and what you would measure before each step.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** copy-and-swap to a partitioned twin with counts per partition; the composite-key and foreign-key errors; `pg_stats` before and after `ANALYZE`; `ATTACH` with and without a `CHECK` and a default partition (with `debug1` messages); `DETACH CONCURRENTLY` in three situations; lock modes of attach and detach; pruning at 12 partitions (key, non-key, function over key, stable expression); the time-zone boundary effect; an idempotent partition helper and a naming collision; partition-wise aggregate and join plans; a two-database `postgres_fdw` router (routing counts, `EXPLAIN (VERBOSE)` for five query shapes, duplicate ids, a failed two-shard commit, a shard-key update, DDL mismatch, hash modulus movement); a streaming standby with an artificial apply delay (stale read, LSN comparison, `on` versus `remote_apply`, standby outage, `target_session_attrs`).

**Not run:** the full combined drill; a concurrent write load during the copy; `DETACH ... FINALIZE`; foreign-table options (`use_remote_estimate`, `fetch_size`, async scans); two-phase commit; Citus or logical-replication resharding; real network latency or lag; multiple replicas; any timing, throughput or planning-time measurement.

A good answer: states the time-zone decision, shows that every table scanned during attach is accounted for, **lists** which queries fan out, makes the shard key immutable, never assumes cross-shard atomicity, routes "read after write" to the primary or waits on an LSN, and quotes **your own** observed numbers with the caveat that they are not benchmarks. For the recommendation, a defensible order is: indexes and queries first (Lessons 30–37), then partitioning for retention, then replicas for reporting, then sharding only if one primary cannot take the write load.

</details>

## 16. Key takeaways

- Name the problem first: partitioning (one node), replicas (reads), sharding (writes and size).
- Copy-and-swap worked: **200,000 → 200,000** rows over 11 monthly partitions with 0 in the default; the parent had **0** `pg_stats` rows until `ANALYZE` (then 5). A partitioned table needs the key in its primary key, so **foreign keys to it need the composite key** (`there is no unique constraint matching given keys`).
- `ATTACH`: without a `CHECK` the new table is verified; with one, `partition constraint ... is implied by existing constraints`; **a default partition is verified either way**. A plain `ATTACH` held `ShareUpdateExclusiveLock` on the parent; a plain `DETACH` held `AccessExclusiveLock` on parent and partition; `DETACH CONCURRENTLY` is refused with a default partition and inside a transaction block.
- Pruning: key range → **one** of 12 partitions; `customer_id` alone → **all 12**; `date_trunc(...)` over the key → all 12; `now() - interval` → `Subplans Removed: 11` at run time.
- **Time zone:** bounds were stored as `... 00:00:00-05`; a UTC `'2024-12-01 00:00:00'` landed in the **November** partition.
- Partition-wise aggregate and join are **off** by default; turned on, plans became one aggregate or join per co-located partition; results matched (200,000).
- `postgres_fdw` router: **10,016 / 9,984** rows over two shards; a shard-key filter hit **one** shard; the aggregate **shipped every row** to the router and `LIMIT` was not pushed.
- Across shards: the same `id` existed on both; a failed commit on shard 2 left shard 1 **committed**; a shard-key update **silently misplaced** the row (unreachable by key; the local equivalent moved it); `ADD COLUMN` on the router broke inserts until the shard had it.
- Resharding: **2 → 4** moves **4,984 of 10,000** rows, **2 → 3** differs for **6,633**; a non-factor modulus is rejected.
- Replica: `INSERT` on the standby fails read-only; a read right after a primary commit saw **0 rows** (received true, replayed false); `remote_apply` made the row visible on return and waited in `IPC/SyncRep`; with the standby stopped the commit waited and was invisible on the primary until released.
- libpq: `read-write` → primary, `standby` and `read-only` → standby, `prefer-standby` fell back to the primary when the standby was down, and a `default_transaction_read_only=on` session was rejected by `read-write`.

## 17. References

- Table partitioning (declarative partitioning, pruning, `ATTACH`/`DETACH`, limitations): <https://www.postgresql.org/docs/current/ddl-partitioning.html>; `ALTER TABLE ... ATTACH/DETACH PARTITION`: <https://www.postgresql.org/docs/current/sql-altertable.html>; `CREATE TABLE ... PARTITION OF`: <https://www.postgresql.org/docs/current/sql-createtable.html>
- Planner settings (`enable_partition_pruning`, `enable_partitionwise_aggregate`, `enable_partitionwise_join`): <https://www.postgresql.org/docs/current/runtime-config-query.html>
- `postgres_fdw`: <https://www.postgresql.org/docs/current/postgres-fdw.html>; foreign data (`CREATE SERVER`, `CREATE USER MAPPING`, `CREATE FOREIGN TABLE`): <https://www.postgresql.org/docs/current/ddl-foreign-data.html>
- Two-phase transactions (`PREPARE TRANSACTION`): <https://www.postgresql.org/docs/current/sql-prepare-transaction.html>
- High availability, load balancing and replication (standbys, hot standby, synchronous replication): <https://www.postgresql.org/docs/current/high-availability.html>; `synchronous_commit` and replication settings: <https://www.postgresql.org/docs/current/runtime-config-wal.html>, <https://www.postgresql.org/docs/current/runtime-config-replication.html>
- Monitoring replication (`pg_stat_replication`, LSN functions): <https://www.postgresql.org/docs/current/monitoring-stats.html>, <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-BACKUP>
- `pg_basebackup`: <https://www.postgresql.org/docs/current/app-pgbasebackup.html>
- libpq connection parameters (`target_session_attrs`, multiple hosts): <https://www.postgresql.org/docs/current/libpq-connect.html>
- Time zones and `timestamptz`: <https://www.postgresql.org/docs/current/datatype-datetime.html>
- Distributed PostgreSQL extensions (separate projects, **not run here**): Citus <https://www.citusdata.com>
