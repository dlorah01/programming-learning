---
layout: default
title: "Lesson 54 — CQRS, Event Sourcing, Outbox, CDC and Distributed Consistency"
---

# Lesson 54 — CQRS, Event Sourcing, Outbox, CDC and Distributed Consistency

**Module 19 — Advanced Data Architecture** · Lesson 2 of 3
**Prerequisites:** [Lesson 27](27_views_materialized_views.md) (materialized views), [Lesson 29](29_functions_procedures_triggers.md) (triggers), [Lesson 38](38_transactions_acid.md) (atomic commit), [Lesson 39](39_transaction_design.md) (idempotency, the basic outbox, `SKIP LOCKED`), [Lesson 40](40_anomalies_isolation_levels.md) (anomalies), [Lesson 43](43_optimistic_pessimistic_patterns.md) (optimistic concurrency), [Lesson 44](44_postgres_architecture_wal.md) (WAL), [Lesson 51](51_backup_pitr_replication.md) (slots, logical replication), [Lesson 53](53_scaling_partitioning_sharding.md) (no atomic commit across shards).
**Next:** Lesson 55 — OLTP vs OLAP, Warehouses, Star/Snowflake Schemas, Multi-Tenant Architectures (see [roadmap](00_roadmap.md)).

**Scope:** how data moves between systems **without losing or duplicating its meaning**. The dual-write problem and the **outbox** (extending Lesson 39 with ordering and redelivery); the **inbox** and idempotent consumers; **event sourcing** (an append-only event store with optimistic concurrency, replay, projections, compensation); **CQRS** (separate read models, staleness, rebuild); **change data capture** with PostgreSQL **logical decoding**; and **two-phase commit** (`PREPARE TRANSACTION`) as the other road to cross-system atomicity. This lesson shows the mechanisms and their failure modes; it does not argue that any of these patterns is the right default.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on the lab cluster, in a scratch schema `k`, which I dropped. Side effects, all reversed:

- **Settings and restarts:** logical decoding and prepared transactions need server settings that change only at restart. I set `wal_level = logical` and `max_prepared_transactions = 5` with `ALTER SYSTEM`, **restarted** the server, ran the tests, then **reset both, restarted again**, and checked: `wal_level` is `replica`, `max_prepared_transactions` is `0`, and `postgresql.auto.conf` has its header only. I also restarted once in the middle of the prepared-transaction test, on purpose (section 6).
- **Slots and prepared transactions:** I created one logical slot (`test_decoding`) and dropped it; I left no prepared transaction behind (0 rows in `pg_prepared_xacts`) and no slot.
- **Not a real broker:** where a message queue was needed, I simulated an **external side effect** by appending a line to a file from inside the transaction; no Kafka, RabbitMQ or Debezium was installed or run.
- **Meridian:** its tables were not touched (the order count is still 200,000). Everything here is a **single-run, small-data demonstration of behavior**, with no timings, so nothing is a benchmark. Anything I did not run is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 39, why is an outbox row better than sending a message inside the transaction?
2. In Lesson 43, how does an optimistic-concurrency check detect a lost update?
3. In Lesson 53, what did a failed second `COMMIT` leave behind across two shards?
4. Predict: an outbox relay reads `WHERE id > last_seen_id`. Can it miss a committed row? (Answer in 2.2.)

## 1. The problem: two systems, one fact

An order is saved in PostgreSQL **and** an event must reach another system (a queue, a search index, another service). There are two writes and no shared transaction. Whatever order you do them in, a failure between them leaves the systems disagreeing.

I demonstrated the "publish inside the transaction" version with a file append standing in for the broker:

```sql
BEGIN;
INSERT INTO k.ord VALUES (1, 10);
\! echo '{"order":1}' >> broker.log      -- the "publish", outside the database's control
INSERT INTO k.ord VALUES (1, 11);       -- duplicate key: fails
COMMIT;                                 -- becomes a rollback
```

Result: `ERROR: duplicate key value violates unique constraint "ord_pkey"`, **0 rows in `ord`, but 1 line in `broker.log`**: a message about an order that does not exist. The other order (commit first, then publish) fails the other way: the order exists and the message may never be sent if the process dies between the two steps. The database can only guarantee atomicity for what is **inside** it, so the fix is to put the *intent to publish* inside it too.

## 2. The outbox, revisited

Lesson 39 built the basic form: an `outbox` row inserted in the same transaction as the business change; a worker publishes committed rows and marks them; two workers use `FOR UPDATE SKIP LOCKED`. I rebuilt it as:

```sql
CREATE TABLE k.outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_id int, type text, payload jsonb,
  created_at timestamptz DEFAULT now(), published_at timestamptz);
```

Two new points this lesson adds.

### 2.1 Delivery is at least once

The relay publishes, then marks the row. If it dies **between** the two, the row stays unpublished and is published again. That is not a bug to remove; it is the contract: **at-least-once**. Exactly-once effects come from the consumer.

### 2.2 The cursor trap: ids are assigned before commit order

A relay that remembers "the highest id I have seen" and reads `WHERE id > last_seen` can lose rows, because identity values are handed out **when the row is inserted**, but rows become visible **when the transaction commits**. I reproduced it:

1. Session 1: `BEGIN; INSERT INTO k.outbox ...` (it got **id 1**) and kept the transaction open.
2. Session 2: inserted a row (**id 2**) and committed.
3. The relay polled `WHERE id > 0`: it saw **only id 2** and moved its cursor to 2.
4. Session 1 committed. The relay then ran `WHERE id > 2`: **0 rows**. **Id 1 was never delivered** (its `published_at` was still null).

A relay that selects **`WHERE published_at IS NULL`** (the flag, not the cursor) saw **both** ids 1 and 2 afterwards. So: **never use a monotonically increasing id as a "have I seen everything" cursor** unless you also know no older transaction is still open (documented, not run: you can compare against the oldest running transaction, for example with `pg_snapshot_xmin(pg_current_snapshot())`, but I did not build that). Lesson 28 showed the gaps identity leaves; this is the concurrency version of the same fact.

With the flag approach, two relays still cooperate through `SKIP LOCKED`: with 6 unpublished rows and a batch size of 3, relay A (transaction held open) took **ids 3, 4, 5** and relay B took **6, 7, 8**, with no waiting and no overlap. If a relay crashes, its transaction rolls back and the rows return to the pool (Lesson 39). Two caveats: batches from different relays can finish in a different order, so **global ordering is not preserved by parallel relays** (order per aggregate needs routing by `aggregate_id` to one relay, documented design, not run); and each pass through the table needs an index on the unpublished rows (a partial index, Lesson 31, not tested here) and periodic deletion of old published rows.

### 2.3 The inbox: an idempotent consumer

The consumer side records the ids it has handled **in the same transaction as its effect**:

```sql
CREATE TABLE k.inbox (message_id bigint PRIMARY KEY, handled_at timestamptz DEFAULT now());
-- handler: INSERT INTO k.inbox ... ON CONFLICT DO NOTHING; IF NOT FOUND THEN skip; ELSE apply effect
```

Delivering message 1 twice: the function returned **`t`** the first time and **`f`** the second, and the effect table had **1** row. A handler without the inbox applied the effect twice (**2** rows). The pair "outbox at the producer, inbox at the consumer" is what turns at-least-once delivery into an effect that happens once. (If the consumer's effect is in another system, the dedupe key must travel with the effect; see section 7.)

## 3. Event sourcing

**Event sourcing** stores **what happened** (immutable events) instead of only the current state; state is derived by replaying events. It is a design choice with costs, not a performance feature.

```sql
CREATE TABLE k.events (
  stream_id int NOT NULL, version int NOT NULL, type text NOT NULL, data jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  global_pos bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (stream_id, version));
```

`(stream_id, version)` is the **stream** (one aggregate, here an account) and its position in the stream.

### 3.1 Optimistic concurrency with the primary key

An `append(stream, expected_version, type, data)` function reads the current version and inserts `version + 1`:

- Three appends at expected versions 0, 1, 2 produced versions **1, 2, 3**.
- A **stale writer** that still believed the version was 2 got `ERROR: version conflict: expected 2, found 3` (a check I raised with `ERRCODE '40001'`, the serialization-failure class, so a retry loop can recognize it).
- Two sessions racing, **both** appending at expected version 3 at the same moment: the function's check passed in both (both saw version 3), and the **primary key** stopped the second: `duplicate key value violates unique constraint "events_pkey"`, `Key (stream_id, version)=(7, 4) already exists`. Only one event 4 exists.

So the function check gives a friendly error, but the **unique key is the real guarantee**. Treat both errors as "reload the stream, re-decide, retry" (Lesson 43).

### 3.2 Current state is a fold

```sql
SELECT sum(CASE type WHEN 'Deposited' THEN (data->>'amount')::int
                     WHEN 'Withdrawn' THEN -(data->>'amount')::int ELSE 0 END)
FROM k.events WHERE stream_id = 7;
```

gave **71** for the account (100 deposited, 30 withdrawn, 1 deposited), and the same query with `AND version <= 3` gave **70**: the state **as of an earlier version** comes for free. For long streams, real systems store **snapshots** (state at a version) and replay only later events (documented, not run).

### 3.3 Immutability is not automatic

Nothing in the table stopped me from running `UPDATE k.events SET data = '{"amount":1}' WHERE version = 2`: it succeeded and silently rewrote history (the balance changed). I then added `BEFORE UPDATE OR DELETE` row triggers and a `BEFORE TRUNCATE` statement trigger that raise `events are append-only`; all three statements then failed with that message. (Privileges, Lesson 48, are the other layer: the application role should have `INSERT` and `SELECT` only; triggers do not stop a superuser or `session_replication_role = replica`, Lesson 49.) Errors are fixed with a **compensating event**: I appended `Corrected {"delta": 99}`, and the replayed balance returned to **71**, the same value as before my tampering.

### 3.4 What event sourcing costs

Observed or inherent in what I ran: every read of current state needs a fold or a projection (section 4); you can never "just fix a row"; event **shapes** become a long-lived contract (changing a field later means readers must still understand old events; documented, not run); and the stream reader has the **same cursor trap** as 2.2 on `global_pos`, which is an identity value assigned before commit.

## 4. CQRS and read models

**CQRS** (command-query responsibility segregation) separates the model that **changes** data (commands, checked against invariants) from the models that **read** it (queries, shaped for screens or reports). It does not require event sourcing or separate databases; it can be as small as "a table for writes and a different table or view for reads".

### 4.1 An asynchronous projection

A projector reads events after a **checkpoint** and updates a read table:

```sql
CREATE TABLE k.balance_view (stream_id int PRIMARY KEY, balance int NOT NULL, version int NOT NULL);
CREATE TABLE k.checkpoint (name text PRIMARY KEY, last_pos bigint NOT NULL);
-- project(n): lock the checkpoint row, apply the next n events in global_pos order, advance the checkpoint
```

- After `project(2)` the view showed balance **1**, version **2**, while the store was at version **5**: the read model is **stale** until the next run. After `project(100)` it showed balance **71**, version **5**.
- **Rebuild:** `TRUNCATE` the view, reset the checkpoint to 0, run again: the same **71 / 5**. A read model can be thrown away and rebuilt: a real advantage when the query needs change.
- **Not idempotent by default:** I reset only the checkpoint (without truncating) and re-ran: the balance became **142**, double counted. After adding `AND version < e.version` to the update (apply an event only if it is newer than what the view holds), running the whole log **twice** left **71 / 5**. Projections must be rebuildable **or** idempotent; at-least-once delivery (2.1) makes this necessary. (The version guard works here because the view is per stream and events arrive in version order; other projections need their own rule.)

### 4.2 Other read models

- **A materialized view** (Lesson 27) is a read model maintained by `REFRESH`. `REFRESH MATERIALIZED VIEW CONCURRENTLY` failed until I created a unique index: `cannot refresh materialized view ... concurrently` with the hint `Create a unique index with no WHERE clause`. After appending an event, the view still said **5** events; after a refresh it said **6**.
- **A synchronous projection** in the same transaction (an `AFTER INSERT` trigger updating a totals table) gives the writer an immediately consistent read model: inside the transaction the totals row showed `n = 1`; after `ROLLBACK`, the totals table had **0** rows, so the two **cannot disagree** (they share the transaction). The price is writes that do more work and hold more locks (Lesson 42) and a read model that lives in the same database.

The choice is a consistency decision: **synchronous** read models never disagree with the write side but cost write latency and coupling; **asynchronous** ones scale and rebuild easily but are stale. State which one each screen can tolerate (see section 7).

## 5. Change data capture with logical decoding

**CDC** turns committed changes of tables into a stream, without changing the application. PostgreSQL's mechanism is **logical decoding**: a **replication slot** reads the WAL (Lesson 44) and an **output plugin** formats the changes. It needs `wal_level = logical` (a restart; see the disclosure above). I used the built-in **`test_decoding`** plugin, which prints text and is meant for tests; production systems use `pgoutput` (the built-in logical-replication format, which Lesson 51 used) or plugins such as `wal2json`, and tools such as Debezium on top (not run here).

```sql
SELECT pg_create_logical_replication_slot('s54', 'test_decoding');
-- ... changes ...
SELECT lsn, xid, data FROM pg_logical_slot_peek_changes('s54', NULL, NULL);   -- peek: does not consume
```

### 5.1 What the stream contains

After inserts, updates, a delete, a rolled-back insert, and a `TRUNCATE` (the table `k.cdc` had a primary key; `k.nopk` had none):

| Change | What the slot produced |
|---|---|
| inserts | the full new row |
| `UPDATE` not touching the key | `UPDATE: id:1 name:'a' qty:11`: the **new** row, with no old values |
| `UPDATE` changing the key | `old-key: id:2  new-tuple: id:3 ...` |
| `DELETE` | only the **key** (`DELETE: id:1`) |
| inserted, then rolled back | **nothing** (decoding emits only committed transactions) |
| `TRUNCATE` | `TRUNCATE: (no-flags)` |
| table **without** a primary key: `UPDATE` / `DELETE` | `UPDATE: a:1 b:2` with no old key; `DELETE: (no-tuple-data)` |

The last row is the important one: **a consumer cannot identify a deleted row of a table with no key**. The fix is the table's **replica identity**: after `ALTER TABLE k.nopk REPLICA IDENTITY FULL`, the update showed `old-key: a:5 b:5 new-tuple: a:5 b:6` and the delete showed the whole old row (`a:5 b:6`). `FULL` logs the entire old row on every update and delete (more WAL; documented, not measured); the better fix is a key (Lesson 23).

### 5.2 Peek, consume, and the stream is only data

`pg_logical_slot_peek_changes` showed 9 changes (without `BEGIN`/`COMMIT` lines) and consumed none; `pg_logical_slot_get_changes` returned **25** lines (including transaction markers) and a second call returned **0**: **`get` consumes, and the slot remembers where you were**. Also observed: after `ALTER TABLE k.cdc ADD COLUMN extra text`, the stream had **no DDL statement**, only later rows with the new column (`extra[text]:'x'`). CDC carries row changes, not schema changes: the consumer must learn about DDL elsewhere (Lesson 52's migrations, Lesson 51's logical replication note that DDL is not replicated).

### 5.3 Commit order, not start order

Session A started a transaction (inserting id 21, **xid 9364**) and held it; session B then inserted id 22 and committed (**xid 9365**). The decoded changes arrived **9365 (id 22) first, then 9364 (id 21)**, i.e. in **commit order**. A consumer that assumes the order in which transactions *started* (or id order) is wrong; one that follows the stream is right, and CDC avoids the cursor trap of 2.2 for exactly this reason.

### 5.4 The slot is a promise to keep WAL

A slot makes the server keep the WAL the consumer has not confirmed. I inserted about 60,000 rows with nothing consuming: `pg_replication_slots` went from **11 kB** retained (`wal_status = reserved`, `active = f`) to **20 MB**. Consuming everything with `pg_logical_slot_get_changes` (59,903 lines) did **not** immediately shrink the retained amount (still **20 MB**, and still 20 MB after a manual `CHECKPOINT`; I did not investigate when it is released). A consumer that stops, with no limit set, can fill the disk (Lesson 51 measured the same effect for a physical slot; `max_slot_wal_keep_size` is the documented guard, not tested here). I dropped the slot at the end (`pg_drop_replication_slot`).

### 5.5 CDC versus an outbox

| | Outbox table | CDC of business tables |
|---|---|---|
| What is emitted | an event **you designed** | whatever changed in a table (row shapes) |
| Schema coupling | consumers see the event contract | consumers are coupled to table structure |
| Needs | a table, a relay | `wal_level = logical`, a slot, a consumer |
| Deletes, key-less tables | not an issue | need replica identity (5.1) |
| Cost on the database | extra writes and cleanup | WAL volume, retained WAL if the consumer stalls |

They combine: **CDC of the outbox table** removes the polling relay while keeping the event contract (documented pattern, not run here).

## 6. Distributed consistency: two-phase commit and its alternatives

Lesson 53 showed a two-shard `COMMIT` that left one side committed. **Two-phase commit** is the standard answer: phase 1 asks each participant to **prepare** (make the transaction durable and promise it can commit); phase 2 commits everywhere once all said yes. PostgreSQL exposes the participant half:

```sql
BEGIN;
UPDATE k.acct SET bal = bal - 30 WHERE id = 1;
PREPARE TRANSACTION 'tx_a';      -- needs max_prepared_transactions > 0
-- later, from any session:
COMMIT PREPARED 'tx_a';          -- or ROLLBACK PREPARED 'tx_a'
```

What I observed:

- After `PREPARE TRANSACTION`, **the session had no transaction**; its own `SELECT` still saw the old balance (**100**); `pg_prepared_xacts` listed `tx_a`.
- Another session's `UPDATE` of the same row waited and failed with `canceling statement due to lock timeout` (I had set a 1-second `lock_timeout`): **the prepared transaction still holds its row lock**, with no session attached (3 locks in `pg_locks` had a null `pid`).
- I **restarted the server**: `tx_a` was **still there**, and `COMMIT PREPARED 'tx_a'` made the balance **70**. A prepared transaction is durable.
- `ROLLBACK PREPARED` of another one undid its update (balance back to **100**).

So 2PC gives atomicity across participants **if a coordinator exists and never loses the decision**; PostgreSQL does not provide the coordinator. A prepared transaction whose coordinator vanishes **holds locks forever** (the documentation warns that it also holds back vacuum cleanup, Lesson 45; I did not test that), which is why `max_prepared_transactions` defaults to 0 (disabled) and why many teams avoid it. I left no prepared transaction behind.

Alternatives, all **documented patterns, not run here** (they build on pieces you now have): the **outbox plus idempotent consumers** (2) for event delivery; a **saga**: a sequence of local transactions where each step has a **compensating** action (like the `Corrected` event in 3.3) if a later step fails permanently; **idempotency keys** on commands (Lesson 39); and **reconciliation** jobs that detect and repair drift (Lesson 64). They trade the illusion of atomicity for explicit, observable states such as `pending`, `confirmed`, `failed`.

## 7. Consistency choices, stated plainly

For each cross-system flow, decide and write down:

1. **Delivery:** at-least-once (outbox) with idempotent consumers, or at-most-once (accept loss)?
2. **Ordering:** per aggregate, global, or none? (Parallel relays and ids do not give it for free, 2.2.)
3. **Read model freshness:** synchronous (same transaction) or asynchronous (how stale is acceptable, and what does the user see meanwhile)?
4. **Failure handling:** retry, dead-letter, compensate, or alert; who is paged?
5. **Rebuild:** can every derived store be rebuilt from the source of truth (4.1)? If not, it is a second source of truth.

## 8. Hands-on

**8.1** Reproduce the dual-write failure with a file append inside a transaction that fails.
**8.2** Reproduce the outbox cursor loss with two sessions; then fix it with the unpublished-flag query.
**8.3** Build an inbox and deliver the same message twice; compare with a handler without it.
**8.4** Run two relays with `SKIP LOCKED` and compare their batches.
**8.5** Build the event store and `append` function; trigger a stale-writer error and a racing duplicate-key error.
**8.6** Fold a stream to a balance, and to the balance at an earlier version.
**8.7** Rewrite an event with `UPDATE`, then add the immutability triggers and try `UPDATE`, `DELETE`, `TRUNCATE`; append a compensating event.
**8.8** Build an asynchronous projection with a checkpoint; compare store and view versions; rebuild from zero.
**8.9** Reset only the checkpoint and watch double counting; add a version guard and repeat.
**8.10** Refresh a materialized view concurrently without and with a unique index.
**8.11** Add a synchronous projection by trigger; roll back and compare.
**8.12** Set `wal_level = logical` (restart), create a `test_decoding` slot, and list what each kind of change produces.
**8.13** Make a table without a key and compare its `UPDATE`/`DELETE` output before and after `REPLICA IDENTITY FULL`.
**8.14** Peek, then get; add a column and look for DDL in the stream.
**8.15** Interleave two transactions and compare decode order with start order.
**8.16** Watch a slot's retained WAL grow with no consumer; consume; drop the slot.
**8.17** Prepare a transaction, test a lock wait from another session, restart, and commit it.
**8.18** Reset every setting you changed, restart, and verify the cluster is back to its original state.

## 9. Incorrect examples

```sql
-- 1. Publishing inside the transaction
BEGIN; INSERT INTO orders ...; -- call the queue here; COMMIT;      -- message sent, commit may still fail
```

```sql
-- 2. An outbox relay with an id cursor
SELECT * FROM outbox WHERE id > :last_seen ORDER BY id;           -- can skip a row committed late
```

```sql
-- 3. A consumer without deduplication
-- redelivery applies the effect twice (observed: 2 rows instead of 1)
```

```sql
-- 4. Event table with no immutability guard
UPDATE events SET data = '...' WHERE ...;                          -- history silently rewritten
```

```sql
-- 5. A projection that is neither rebuilt from zero nor idempotent
-- reset the checkpoint and re-run: the balance doubled (71 -> 142)
```

```sql
-- 6. CDC on a table with no key and default replica identity
DELETE FROM nopk;                                                  -- stream shows DELETE: (no-tuple-data)
```

```sql
-- 7. A slot with no consumer and no limit
-- WAL is retained for as long as the slot exists (observed 11 kB -> 20 MB in a small test)
```

```sql
-- 8. A prepared transaction nobody finishes
PREPARE TRANSACTION 'x';                                           -- locks held, survives restart
```

## 10. Common misconceptions

- "The outbox gives exactly-once delivery": it gives **at-least-once**; the inbox (or an idempotent effect) gives the once (2.3).
- "Ordering by id is ordering by time": ids are assigned before commit; visible order is commit order (2.2, 5.3).
- "Event sourcing makes the data immutable": only if you enforce it (3.3).
- "CQRS requires two databases or event sourcing": it requires two *models*; a view or a table can be the read side (4).
- "A read model is a cache": a cache can be dropped without losing meaning only if you can rebuild it from the source (4.1).
- "CDC captures everything": it emits committed row changes; not DDL, not uncommitted work, and not old values unless replica identity provides them (5.1, 5.2).
- "A consumed slot frees the disk at once": the retained WAL stayed at 20 MB right after I consumed everything (5.4).
- "Two-phase commit solves distributed transactions": it needs a coordinator that never loses the decision, and a stuck prepared transaction holds locks (6).

## 11. Performance and security implications

- **Outbox/inbox tables** grow: plan deletion or partitioning of published and handled rows (Lesson 53 for dropping old partitions), and an index that serves the relay's query.
- **Event stores** are append-heavy; the primary-key index on `(stream_id, version)` is the hot path for appends and replays. Long streams need snapshots (documented, not measured).
- **`REPLICA IDENTITY FULL`** increases WAL for updates and deletes (documented, not measured). Logical decoding adds WAL volume at `wal_level = logical` (documented, not measured here).
- **Slots** are an operational risk (5.4): monitor `pg_replication_slots`, alert on retained size and inactive slots, and cap retention (Lesson 50 dashboards, Lesson 51).
- **Security:** the replication role has broad read access to all decoded tables (documented): grant `REPLICATION` only to the CDC consumer and limit what it can reach with publications when using `pgoutput` (Lesson 48). Events and outbox payloads often contain personal data: apply the same retention, masking and access rules as the source tables (Lesson 49); a `data jsonb` column hides sensitive fields from column privileges, so decide which fields may enter events.
- **Prepared transactions** survive restarts and keep locks (6): keep `max_prepared_transactions` at 0 unless a coordinator manages them, and monitor `pg_prepared_xacts`.
- **Idempotency keys** from clients must be treated as untrusted input (unique per tenant, bounded size).

## 12. Meridian applications

- **`orders` → events:** an `orders_outbox` written in the same transaction as the order and its items (Lesson 39's `Place order` transaction) is the minimal, honest way to tell other systems about new orders. Meridian has no consumer, so I did not add it to the lab schema.
- **Event sourcing for Meridian is not justified** by anything in the course data: its tables are state with ordinary updates (status changes). If audit history of status transitions were required, an append-only `order_status_history` (a small event stream per order) gives most of the value without sourcing everything.
- **CQRS-lite:** a reporting view or materialized view (Lesson 27) over `orders` and `order_items` is a read model; I did not change Meridian.
- **CDC** would suit feeding a search index or warehouse (Lesson 55) from `orders`: it has a primary key, so replica identity default suffices (5.1).
- **Carried over:** 5 unindexed foreign keys remain (Lesson 52); an outbox or event table with foreign keys needs their indexes from day one.

## 13. Connections

- Lesson 23 (keys, replica identity) · Lesson 27 (materialized views) · Lesson 28 (identity gaps) · Lesson 29 (triggers) · Lesson 31 (partial indexes for the relay's query) · Lesson 38 (atomic commit) · Lesson 39 (idempotency, outbox, `SKIP LOCKED`) · Lesson 40 (anomalies) · Lesson 42 (locks) · Lesson 43 (optimistic concurrency) · Lesson 44 (WAL) · Lesson 45 (vacuum, held-back cleanup) · Lesson 48 (roles, `REPLICATION`) · Lesson 49 (auditing, sensitive data) · Lesson 50 (monitoring) · Lesson 51 (slots, logical replication) · Lesson 53 (no cross-shard atomicity) · Lesson 55 (warehouses) · Lesson 64 (reconciliation).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What is the dual-write problem?
- **B2.** Why is an outbox delivery "at least once"?
- **B3.** What does a replication slot make the server keep, and why can that be dangerous?

**Predict the output**
- **P1.** Session 1 inserts outbox id 1 and stays open; session 2 inserts id 2 and commits; a relay reads `WHERE id > 0`. What does it see?
- **P2.** The same message is handled twice by a consumer with an inbox keyed by message id. What do the two calls return and how many effects exist?
- **P3.** `DELETE` of a row from a table with no key and default replica identity: what does `test_decoding` print?
- **P4.** A transaction is prepared and the server restarts. Is it still there?

**Query correction**
- **Q1.** Rewrite `SELECT * FROM outbox WHERE id > :last ORDER BY id` so late commits are not lost.
- **Q2.** The projection update `UPDATE view SET balance = balance + :amount WHERE stream_id = :s` double counts on replay. Fix it for a per-stream view.
- **Q3.** `REFRESH MATERIALIZED VIEW CONCURRENTLY mv` fails. What do you add?

**Intermediate**
- **I1.** Design the outbox schema and relay query for orders, including indexing and cleanup.
- **I2.** Write the append function for an event store with a client-supplied command id so that a retried command is not appended twice.
- **I3.** List what you would monitor for a CDC pipeline.

**Advanced**
- **A1.** Design a saga for "place order, reserve stock, charge payment" with compensating actions, naming the states of the order.
- **A2.** Explain how you would read an event store's `global_pos` safely in order, given the cursor trap.
- **A3.** Compare outbox polling, CDC of the outbox table, and CDC of business tables for an order service.

**Debugging challenges**
- **D1.** A consumer reports one order event never arrived, yet the order exists. The relay uses an id cursor. What happened and how do you find the lost row?
- **D2.** The database disk is filling and `pg_replication_slots` shows an inactive slot. What do you do, and what is the cost of each option?
- **D3.** After a restart, an `UPDATE` hangs on a row no session is holding. What do you check?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Writing to two systems that do not share a transaction, so a failure between the writes leaves them inconsistent (section 1).
**B2.** The relay can publish and then fail before marking the row published, so the row is published again (2.1).
**B3.** WAL not yet confirmed by the consumer; a stalled consumer makes it grow until the disk is full (5.4).

**P1.** Only id 2 (observed, 2.2).
**P2.** `t` then `f`; one effect (observed, 2.3).
**P3.** `DELETE: (no-tuple-data)` (observed, 5.1).
**P4.** Yes; prepared transactions are durable (observed, 6).

**Q1.** `WHERE published_at IS NULL ORDER BY id LIMIT n FOR UPDATE SKIP LOCKED`, then mark rows in the same transaction as the publish bookkeeping (2.2).
**Q2.** Add `AND version < :event_version` and set `version` in the same update (4.1).
**Q3.** A unique index with no `WHERE` clause on the materialized view (4.2).

**I1.** Columns: id, aggregate_id, type, payload, created_at, published_at; a partial index on `(id) WHERE published_at IS NULL` (Lesson 31; I did not test it), a relay query as in Q1, a retention job that deletes or partitions old published rows (Lesson 53). Write the outbox row in the order transaction (Lesson 39).
**I2.** Add a `command_id` column with a unique constraint on `(stream_id, command_id)`; on conflict, return the existing result. (Not run.)
**I3.** Retained WAL per slot and slot activity; lag between the current LSN and the consumer's confirmed position; consumer errors; transaction age (Lesson 50); a heartbeat row to prove end-to-end flow. (Documented design; not run.)

**A1.** States such as `pending → stock_reserved → paid → confirmed`, with failure paths `stock_failed`, `payment_failed → stock_released → cancelled`. Each step is a local transaction with an outbox event; each compensation is idempotent; a timeout job detects stuck orders; reconciliation (Lesson 64) checks drift. (Design, not run.)
**A2.** Read only up to the oldest running transaction's horizon (for example compare against `pg_snapshot_xmin(pg_current_snapshot())`), or poll by an unpublished/unprocessed flag, or use CDC, which follows commit order. (Documented, not run.)
**A3.** Polling: simplest, adds polling load and latency, needs the flag query (2.2). CDC of the outbox: removes polling, needs a slot and `wal_level = logical`, keeps the event contract. CDC of business tables: no application change, but couples consumers to table shape and needs keys (5.5). (Reasoning from sections 2 and 5.)

**D1.** The relay advanced its cursor past an id whose transaction was still open (2.2). Find rows with `published_at IS NULL` older than the cursor; fix the relay to use the flag.
**D2.** Check who the consumer is; if it is recoverable, restart it and confirm consumption (retained WAL may not shrink at once, 5.4); if not, drop the slot (`pg_drop_replication_slot`), accepting that the consumer must resynchronize from scratch. Cap retention with `max_slot_wal_keep_size` afterwards (documented, not run).
**D3.** `pg_prepared_xacts` and `pg_locks` rows with no `pid`: a prepared transaction survived the restart (6). Decide with whoever owns the coordinator, then `COMMIT PREPARED` or `ROLLBACK PREPARED`.

</details>

## 15. Interview preparation

**Q1. "What is the outbox pattern and what does it guarantee?"** A message row written in the same transaction as the change; a relay publishes it later: no phantom or missing messages, but at-least-once delivery. *Evaluates:* distributed correctness.
**Q2. "How do you make consumers safe against duplicates?"** An inbox table or idempotent effects keyed by message or command id, committed with the effect. *Evaluates:* idempotency.
**Q3. "Why can an id cursor lose outbox rows?"** Ids are assigned before commit; a late commit appears behind the cursor. *Evaluates:* concurrency understanding.
**Q4. "Event sourcing: benefits and costs?"** Full history, rebuildable read models, time travel; costs: replay and projections, no in-place fixes, event schema as a long-lived contract. *Evaluates:* trade-offs.
**Q5. "How do you handle concurrent writers to one stream?"** Expected-version check plus a unique `(stream, version)`; retry after reload. *Evaluates:* optimistic concurrency.
**Q6. "What is CQRS, and when is it overkill?"** Separate write and read models; overkill when one model serves both well. *Evaluates:* judgment.
**Q7. "How does PostgreSQL CDC work, and what are its risks?"** Logical decoding of WAL through a slot and a plugin; retained WAL, replica identity, no DDL. *Evaluates:* operations.
**Q8. "Why avoid two-phase commit in many designs?"** Needs a reliable coordinator; prepared transactions hold locks and survive restarts; prefer outbox, sagas and idempotency. *Evaluates:* architecture.

## 16. Practical challenge

On a scratch schema build a **small order-event pipeline** and break it on purpose:

1. Create `orders`, `order_items` (copies are fine) and an `outbox`; write order, items and an outbox row in one transaction; show a rollback leaves neither.
2. Build a relay that selects unpublished rows with `SKIP LOCKED`, "publishes" to a file, then marks the rows; kill it between publish and mark and show the redelivery.
3. Build a consumer with an inbox and show duplicates are ignored.
4. Reproduce the id-cursor loss with two sessions, then switch the relay to the flag query.
5. Add an `order_events` store with `(order_id, version)`, an append function, a conflict, and an immutability guard.
6. Build an asynchronous projection `order_status_view` with a checkpoint; show staleness, a rebuild, and idempotence under replay.
7. Enable `wal_level = logical`, create a slot on `orders`, and show inserts, updates, deletes and a rollback in the stream; then give a table no key and fix its replica identity.
8. Prepare a transaction, restart, and finish it.
9. Reset every setting, drop the slot, and write one page: delivery, ordering, freshness, failure handling and rebuild for each flow, as in section 7.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the dual-write failure (file append plus failed commit); the outbox cursor loss and the flag query; an inbox with redelivery against a handler without one; two relays with `SKIP LOCKED`; an event store with a stale-writer error, a racing duplicate-key error, a fold and an as-of-version fold, tampering and the immutability triggers, a compensating event; an asynchronous projection with a checkpoint (staleness, rebuild, double counting, a version guard); a materialized view refresh with and without a unique index; a synchronous projection by trigger; logical decoding with `test_decoding` (change types, rollback, `TRUNCATE`, replica identity, peek and get, DDL absence, commit order, slot retention); a prepared transaction (lock held, restart, `COMMIT PREPARED`, `ROLLBACK PREPARED`).

**Not run:** a real broker or Debezium; `pgoutput` through the SQL interface; publications and subscriptions for the outbox (Lesson 51 did logical replication); the safe-horizon reader built on `pg_snapshot_xmin`; snapshots for long streams; a partial index for the relay; `max_slot_wal_keep_size`; whether a prepared transaction holds back vacuum; sagas; any timing, throughput or WAL-volume measurement.

A good answer: the transaction boundary is explicit for every write; the relay never trusts an id cursor; every consumer effect is committed together with its dedupe record; events cannot be updated; the projection survives replay; the slot is dropped and the settings are restored; and the one-page decision list names, per flow, what happens when each component fails, with **your** observed results (expect them to differ in detail).

</details>

## 17. Key takeaways

- Two systems, no shared transaction: a message appended before a failing `COMMIT` left **0 orders and 1 message**. Put the intent inside the database.
- Outbox delivery is **at-least-once**. An inbox keyed by message id returned `t` then `f` and left **1** effect; without it, **2**.
- An outbox relay with `WHERE id > last` **lost id 1** when id 2 committed first; `WHERE published_at IS NULL` saw both. Two `SKIP LOCKED` relays took **3, 4, 5** and **6, 7, 8**.
- Event store: `PRIMARY KEY (stream_id, version)` is the real guard (`duplicate key ... (7, 4) already exists` for the racing writer; my function's own check caught the stale one). Replay gave **71**, and **70** as of version 3.
- Events are mutable unless you stop it: an `UPDATE` rewrote history; triggers made `UPDATE`, `DELETE` and `TRUNCATE` fail with `events are append-only`; a `Corrected` event restored **71**.
- Projection: stale (view version 2 vs store version 5) until it caught up; rebuild from zero gave the same **71 / 5**; replaying without truncating gave **142** until a `version < e.version` guard made replay safe.
- `REFRESH MATERIALIZED VIEW CONCURRENTLY` needs a unique index with no `WHERE`; a trigger-maintained read model rolled back with its transaction (0 rows).
- Logical decoding (`wal_level = logical`): rolled-back work is absent, deletes show only the key, a key-less table gave `DELETE: (no-tuple-data)` until `REPLICA IDENTITY FULL`, DDL is absent, changes arrive in **commit** order (xid 9365 before 9364), and `get` consumes (25 lines, then 0).
- A slot with no consumer retained **11 kB → 20 MB**, and consuming did not shrink it immediately (still 20 MB, also after `CHECKPOINT`).
- Prepared transactions: invisible to their own session, hold row locks (another session hit `lock timeout`, 3 locks with no pid), and **survive a restart** (`COMMIT PREPARED` made the balance 70). There is no coordinator in PostgreSQL.

## 18. References

- Logical decoding (slots, output plugins, `test_decoding`): <https://www.postgresql.org/docs/current/logicaldecoding.html>; `test_decoding`: <https://www.postgresql.org/docs/current/test-decoding.html>; logical replication: <https://www.postgresql.org/docs/current/logical-replication.html>
- `REPLICA IDENTITY` (in `ALTER TABLE`): <https://www.postgresql.org/docs/current/sql-altertable.html>; replication slots view: <https://www.postgresql.org/docs/current/view-pg-replication-slots.html>; `max_slot_wal_keep_size` and `wal_level`: <https://www.postgresql.org/docs/current/runtime-config-replication.html>, <https://www.postgresql.org/docs/current/runtime-config-wal.html>
- `PREPARE TRANSACTION`, `COMMIT PREPARED`, `ROLLBACK PREPARED`: <https://www.postgresql.org/docs/current/sql-prepare-transaction.html>, <https://www.postgresql.org/docs/current/sql-commit-prepared.html>, <https://www.postgresql.org/docs/current/sql-rollback-prepared.html>; `pg_prepared_xacts`: <https://www.postgresql.org/docs/current/view-pg-prepared-xacts.html>
- `SELECT ... FOR UPDATE SKIP LOCKED`: <https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE>; `INSERT ... ON CONFLICT`: <https://www.postgresql.org/docs/current/sql-insert.html>
- Snapshot functions (`pg_current_snapshot`, `pg_snapshot_xmin`): <https://www.postgresql.org/docs/current/functions-info.html#FUNCTIONS-PG-SNAPSHOT>
- Materialized views and `REFRESH ... CONCURRENTLY`: <https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html>; triggers: <https://www.postgresql.org/docs/current/plpgsql-trigger.html>
- Patterns (separate resources, **not run here**): Debezium <https://debezium.io>; the outbox, saga and CQRS patterns are described at <https://microservices.io/patterns/>
