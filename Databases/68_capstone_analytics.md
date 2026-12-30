---
layout: default
title: "Lesson 68 — Capstone 4: Analytics Platform"
---

# Lesson 68 — Capstone 4: Analytics Platform

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 4 of 6
**Prerequisites:** [Lesson 11](11_aggregates_group_by_having.md) (aggregates), [Lesson 20](20_window_frames.md) and [Lesson 21](21_window_analytics_patterns.md) (windows), [Lesson 31](31_composite_partial_expression_indexes.md) and [Lesson 32](32_gin_gist_brin_hash.md) (indexes, BRIN, GIN), [Lesson 35](35_explain_and_cost_model.md) (reading plans), [Lesson 42](42_locking_deadlocks.md) (locks), [Lesson 47](47_partitioning_advisory_notify_tuning.md) and [Lesson 53](53_scaling_partitioning_sharding.md) (partitioning), [Lesson 48](48_roles_privileges_rls.md) and [Lesson 49](49_injection_secure_functions_encryption.md) (privileges, `SECURITY DEFINER`), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 55](55_oltp_olap_dimensional_modeling.md) (rollups, dimensions), [Lesson 62](62_sessionization_time_series.md) and [Lesson 63](63_cohort_retention_funnel.md) (sessions, funnels, retention), [Lesson 66](66_capstone_multitenant_saas.md) and [Lesson 67](67_capstone_financial_system.md) (the previous capstones).
**Next:** Lesson 69 — Capstone 5: Event Processing System (see [roadmap](00_roadmap.md)).

**Scope:** a product-analytics platform inside PostgreSQL: a **partitioned event table** that grows without end, a **loader** that tolerates duplicates and bad rows, a **daily rollup** that stays correct when late events arrive, **analytical queries** (funnel, retention, sessions, rolling distinct users), a **column-limited analyst role**, and the operational work around it (new partitions, retention, backfills). The earlier capstones were about writes that must never be wrong; this one is about **reads that must stay cheap and answers that must stay provable** while data arrives late, twice, or malformed.

**How to use this capstone.** Sections 1–13 are a tested reference design that states where it is weak. Section 14 contains open problems with acceptance criteria and **no worked solutions**; those are the real capstone work.

**About the outputs:** everything ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 50 of 50 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, `trust` authentication, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The cluster was found stopped at the start of this lesson and restarted with its start script. Meridian was intact (200,000 orders).
- **Side effects, all removed.** A schema `an` and three roles: `an_owner` and `an_ingest` (`NOLOGIN`) and `an_analyst` (**`LOGIN`**, with a role setting `statement_timeout = 5s`). At the end I dropped the schema `CASCADE` and the roles and checked: no `an` schema, no `an_*` role, no leftover role settings, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, Meridian still **200,000** orders with `sum(total)` **50,992,320.00**, `wal_level = replica`, `session_replication_role = origin`, no other sessions, only schema `public`.
- **Settings and rewrites.** Query sessions used `max_parallel_workers_per_gather = 0` and `jit = off`; one experiment set `plan_cache_mode = force_generic_plan` and reset it. I ran `VACUUM (ANALYZE)` after seeding and `ANALYZE` after creating and dropping experimental indexes (a GIN index on the whole table; BRIN and btree indexes on one partition). In section 9 I ran **`CLUSTER` on the December partition**, which rewrites it under an exclusive lock and **changed its physical order for everything measured afterwards**; I did not restore the original order (the schema was dropped at the end).
- **Numbers were taken at different moments.** The seed produced **2,033,069** events; the concurrency experiments added committed rows, so the analytical queries ran on **2,057,571** events; the migration then removed one partition (**2,045,822** left). Each number below says which state it belongs to.
- **Wrong or weak things that I found and kept visible:**
  - **A seed bug.** My first generator attached all 220,000 sessions to **one** user, because the user subquery did not reference the outer row and was evaluated once. The test **R07** failed and exposed it (the sum of per-type users was equal to the distinct users on a day that had only signups). I fixed the generator, dropped the data, and **redid everything** (the first round of numbers is not used anywhere).
  - **Test flaws.** My first run had 7 failures; six came from constraint tests that inserted directly into the fact table and thereby bypassed the loader's dirty queue (a real weakness, now test C09). A first mutant of the day boundary was **not caught** by 49 tests; I added R12.
  - **A stress script bug.** The first E4 run reported **0 duplicates** because my script never filled the table of rows to repeat; I fixed it, deleted that run's rows and rebuilt their days (the rollup verified clean), and reran E4. The reported E4 numbers are from the rerun; E1–E3 ran before that fix and E4's loader is the only code that changed.
  - **Two migration mistakes.** A syntax error in my partition-move statement (that transaction rolled back, nothing changed) and a script that, after `DETACH ... CONCURRENTLY` was refused, went on to `DROP TABLE` the **attached** January partition (see section 10).
  - **An ownership drift found by my own audit:** the partition I created as superuser was owned by `postgres` (section 8).
  - **Not tested:** the role-level `statement_timeout` over a real login (I set it; I dropped the roles before testing it); all timings.
- **Synthetic data.** `setseed(0.68)`; the 30-minute-gap session structure is built into it; the events are inserted in an order that is **not** time-ordered, which matters in section 9.
- **No timings.** Costs are **buffer counts** (`hit + read` of the top plan node, planning excluded) and plan shapes. Whether a block is a "read" or a "hit" depends on the cache state, so I add them.

---

## 0. Retrieval warm-up

1. In Lesson 55, what is the **grain** of a fact table, and why does it decide what a rollup can answer?
2. In Lesson 47, what does partition pruning need in a `WHERE` clause to work?
3. In Lesson 62, how do you cut sessions out of a stream of timestamps?
4. In Lesson 32, when is a BRIN index useful?
5. Predict: you rebuild a day's rollup by deleting its rows and inserting new ones. A loader commits new events for that day while the rebuild runs. Can the rollup end up stale with nothing marking it stale? (Answer in 7.2.)

---

## 1. Requirements

### 1.1 Functional

| # | Requirement |
|---|---|
| F1 | Accept batches of events (`event_uid`, time, user, type, free-form properties); **a repeated batch must not duplicate events**. |
| F2 | **Reject** malformed rows (missing fields, unknown event type, timestamps more than a day in the future) **without losing the rest of the batch**, and keep them for inspection. |
| F3 | Late events (arriving days after they happened) are accepted and must be reflected in the daily metrics. |
| F4 | Daily metrics by **day (UTC), event type and country**: number of events and number of distinct users. |
| F5 | Analytical queries over the raw events: funnel (signup → activate → purchase within 14 days), cohort retention, sessions (30-minute gap), rolling distinct users, top pages per country. |
| F6 | Analysts see **no personal data** (email, event properties) and cannot change anything. |
| F7 | The system can prove its metrics: the rollup **equals** a recomputation from the raw events. |
| F8 | Old raw data can be removed (retention) while the aggregates stay. |

### 1.2 Non-functional

Reads on dashboards must not scan the raw table; ingestion must not be blocked by refreshes for long; every operational action (new partition, retention, backfill, new column) must be possible without a long outage; every conclusion about cost is a measurement.

### 1.3 Assumptions and exclusions

Event time is in UTC and "day" means the UTC day; one country per user (the current one); users and events are identified by numbers/uuids supplied by the source; no stream processor in front of the database; no replicas; no multi-tenancy (Lesson 66 covers it). These exclusions feed section 14.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
  EVENT_TYPE ||--o{ EVENT : "types"
  DIM_USER ||--o{ EVENT : "performed (not enforced)"
  EVENT_STAGE }o--o{ EVENT : "loaded into"
  EVENT_STAGE }o--o{ EVENT_REJECT : "rejected into"
  EVENT }o--|| DAILY_METRIC : "aggregated into"
  EVENT ||--o{ ROLLUP_DIRTY : "marks day"
  ROLLUP_DIRTY ||--o| ROLLUP_DONE : "rebuild records"
```

### 2.2 Design decisions

| Decision | Alternative | Why | Cost |
|---|---|---|---|
| **One narrow fact table**, `props jsonb` for variable attributes | one table per event type | one pipeline, one dedupe key, new event types without DDL | jsonb is opaque to the planner; anything hot should become a column (section 6) |
| **Range partitions by month on `occurred_at`** plus a **default** partition | no partitioning; or daily partitions | pruning for time filters, cheap retention, smaller indexes | the partition key must be in every unique constraint; the default partition has a trap (section 10) |
| Dedupe by `UNIQUE (event_uid, occurred_at)` | `UNIQUE (event_uid)` | a unique constraint on a partitioned table must contain the partition key | **a replay with a shifted timestamp is not detected** (test C08, task 1) |
| **No foreign key to `dim_user`** | enforce it | events may arrive before the user row; a hard FK would reject or block a whole batch | orphans exist and are reported as country `ZZ` (R08) |
| `event_type` **with** a foreign key to a lookup table | free text | a typo cannot create a new metric dimension | adding a type needs an insert |
| **Stage table + loader function** | `COPY` straight into the facts | one place for validation, dedupe and the dirty marks | one extra write per row (`UNLOGGED` stage: lost on crash, acceptable only because the source can resend) |
| **Rollup table** `daily_metric` rebuilt **per day** from the facts | incremental `+1` counters; a materialized view | a rebuild is idempotent and fixes late data; no drift | rebuild cost is the cost of reading the day (section 9) |
| **Dirty queue** claimed by **deleting first** with `SKIP LOCKED` | a flag column; a time-based "recompute the last N days" | no lost marks (7.2), parallel workers | a refresher holds its claims until it commits |
| Distinct users stored **per type and country** | one number per day | exact; each grain is a separate fact | **not additive** across types (R07) and not usable for rolling windows (Q2) |
| Analyst access by **column privileges** | a view without the columns | no extra object | `SELECT *` fails on the table (S03) |

### 2.3 Grain and what follows from it

The rollup grain is **(UTC day, event type, country)**. From it you can answer events per day or per type, and users **within one type and one country** (the sum over countries is exact because a user has one country). You **cannot** answer distinct users across types, across days (weekly actives), or by any other attribute. Each of those needs the facts (Q2) or another rollup (task 3).

---

## 3. Schema design and constraints

The DDL is **Appendix A.1** (roles in `00_roles.sql`). What each mechanism stops, and the test that proves it:

| Mechanism | Stops | Test |
|---|---|---|
| FK `event.event_type → event_type` | an unknown type in the facts (`23503`) | C01 |
| `UNIQUE (event_uid, occurred_at)` | the same event twice | C02 |
| `CHECK (plan IN (...))` on `dim_user` | an invented plan (`23514`) | C03 |
| `CHECK (users > 0 AND users <= events)`, `CHECK (events > 0)` on the rollup | impossible aggregates | C04, C05 |
| default partition | a row with no partition (it would otherwise be an error) | C06 |
| `GENERATED ALWAYS` identity | explicit `event_id` values (`428C9`) | C07 |
| primary key `(event_id, occurred_at)` | duplicate ids | covered by the key |
| loader validation (not a constraint) | null fields, unknown type, future timestamps, **per row** | L05, L06 |

**What no declarative constraint expresses**, and so lives in functions and checks: "the rollup equals the facts", "no day is dirty for long", "every month has a partition ahead of time", "a user exists for each event", "an event is not replayed with a new timestamp" (C08 documents that it is **accepted**). The audit (section 17) and `verify_rollup()` carry these.

---

## 4. SQL implementation

Appendices A.2 and A.3 are the executed code.

**`load_stage()`** is one statement made of data-modifying CTEs:

1. **Move** the staged rows out of `event_stage` (`DELETE ... RETURNING`).
2. **Classify** each row: `null field`, `unknown event type`, `future timestamp` (more than one day ahead), or fine.
3. **Reject** the bad rows into `event_reject` with the reason.
4. **Insert** the good rows into `event` with `ON CONFLICT (event_uid, occurred_at) DO NOTHING`; the returning list gives the UTC days actually inserted.
5. **Mark** those days in `rollup_dirty` with `ON CONFLICT (day) DO UPDATE` (not `DO NOTHING`; 7.2 shows why), in **day order** so that two loaders lock the dirty rows in the same order.
6. **Report** `moved, rejected, inserted, duplicates, days_marked`.

Because the statement is a single one, a bad row costs one rejected row, not a failed batch (L05); a duplicate costs nothing (L04); and an empty stage returns zeros (L08).

**`refresh_day(day)`** deletes the day's rollup rows and re-inserts them from the facts with the UTC bounds `[day, day+1)` (**half-open**: an event at exactly midnight belongs to the new day only; test R12 and two mutants guard it). It also records the day in `rollup_done` and in `rollup_log`.

**`refresh_dirty(n)`** repeats up to *n* times: **claim** one dirty day by `DELETE ... WHERE day = (SELECT day ... ORDER BY day LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING day`, then `refresh_day`. If the transaction fails, the claim rolls back with it.

**`verify_rollup()`** recomputes the whole rollup from the facts and returns every row of either side that differs. It is the proof for F7; it costs a full scan (Q11).

All four functions are `SECURITY DEFINER` with `SET search_path = an, pg_temp` and `EXECUTE` revoked from `PUBLIC` (Lesson 49). Unlike Lesson 67, the pins were there from the start, and the tests X01 and X02 run them from a session whose `search_path` is `public`.

---

## 5. Complex queries and how they behaved

Dataset at query time **[16.15]**: **2,057,571** events (seeded **2,033,069**: 50,000 signups, 1,784,893 page views, 79,259 activations, 79,520 add-to-carts, 39,397 purchases; plus the concurrency experiments' rows), **50,000** users, **10,581** rollup rows (**1,080 kB** after the first vacuum). **75** seeded rows were in the default partition (sessions that ran past 31 December); **20,057** had `ingested_at` more than an hour after `occurred_at` (about 1% were seeded as late by 1–5 days). Partitions: January 2.8 MB … November 81 MB, December 132 MB (growth is built into the seed: a user needs a signup first). Heap of all partitions **211 MB**; indexes: primary keys **62 MB**, the `(event_uid, occurred_at)` unique **97 MB**, `(user_id, occurred_at)` **91 MB** (these totals were taken after the migration, with 13 partitions again and January gone).

Plans: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)`, serial, JIT off. "Buffers" is `hit + read` of the top node.

| | Query | Plan | Buffers |
|---|---|---|---:|
| Q1a | page-view events and users per day, November, **from the rollup** | bitmap scan on the rollup key, hash aggregate | **17** |
| Q1b | the same **from the facts** | seq scan of the November partition (307,968 rows), external-merge sort (7,856 kB on disk) | **4,564** + temp |
| Q2 | rolling 7-day distinct users for each day of November | per day, index scans on the partitions that overlap the window; the other partitions show "never executed" | **177,839** |
| Q3 | funnel signup → activate → purchase within 14 days, by country | seq scan of every partition + hash join with `dim_user` | **27,590** |
| Q4 | retention: June signups, distinct page-view users in weeks 0–4 | seq scans of **every** partition + hash join | **27,590** |
| Q5 | sessions (30-minute gap) in November, window functions | **index-only scan** on `(user_id, occurred_at)` feeding two `WindowAgg`s | **2,186** |
| Q6 | top 3 pages per country in November | seq scan of the November partition, hash join, window | **5,032** |
| Q7a | `count(*)` with a plain range on `occurred_at` | **1** partition scanned | — |
| Q7b | the same but `date_trunc('month', occurred_at) = ...` | **13** partitions scanned (no pruning) | — |
| Q7c | the range query prepared, generic plan | "Subplans Removed: **12**" at run time | **1,331** |
| Q7d | a day of January 2025 (before that partition exists) | only the **default** partition scanned | — |
| Q8 | last 50 events of one user, **with** `(user_id, occurred_at)` | backward index scans, merged | **45** |
| Q8b | the same with the index dropped (inside a rolled-back transaction) | 13 seq scans | **27,119** |
| Q9 | events of one page (`props @> '{"page": "/p7"}'`), whole year, **no** jsonb index | 13 seq scans | **27,119** |
| Q9b | the same with a **GIN `jsonb_path_ops`** index (all partitions 7,384 kB) | 13 bitmap heap scans | **19,516** |
| Q9c | one month, one page, with the GIN index | bitmap heap scan, 3,350 heap blocks | **3,356** |
| Q10 | the aggregate that rebuilds the busiest day (23,764 events) | seq scan of the December partition (539,474 rows removed) | **7,891** |
| Q11 | `verify_rollup()` over everything | seq scans, hash aggregate | **28,035** + temp (read 20,821, written 20,861) |

Results that go with the plans: Q1a and Q1b return **identical** rows (checked with `EXCEPT` both ways: 0 and 0). Q3: **50,000** signed up, **7,462** activated within 14 days, **1,290** purchased. Q5 (November): **42,012** sessions over **346,478** events, average **8.25** events, median length **4 min 42 s**; **23** "sessions" have more than 17 events and the longest lasts **48 min 30 s**: the generator makes sessions of at most 17 events, so these are **two real sessions of one user within 30 minutes**, merged by the definition. Sessions cut by the month boundary are also included as they appear; I did not quantify that.

Reading them:

- **The rollup is not an optimisation of Q1b, it is a different cost class:** 17 buffers against 4,564 plus a sort on disk, for the same answer. The price is the machinery of sections 4 and 7.
- **Q2 is why the rollup cannot answer rolling distinct users.** 177,839 buffers for 30 days of a 7-day window, because every day re-reads its 7 days of users. Per-day sets or sketches (task 3) are the way out; I did not build or measure them.
- **Q3 and Q4 read the whole table.** Q4 looks time-bounded but the bound depends on each user's `signed_up`, which is a **join** value, so **no partition can be pruned at plan time**: the plan scans every partition. A funnel or retention job over a year of facts is a batch job, or it should be driven from a precomputed per-user table (task 6).
- **Q5 is cheap because of the index, not the window functions.** The index delivers the rows already ordered by `(user_id, occurred_at)`, so no sort is needed (2,186 buffers for 346,478 rows).
- **Pruning is easy to defeat** (Q7b): wrapping the partition key in a function prunes nothing. Prepared statements **can** prune at run time (Q7c: 12 of 13 subplans removed). Rows outside every range are in the default partition and **a query for that range scans it** (Q7d).
- **Q8** shows why the user index exists: 45 buffers against 27,119 for a scan of everything. Each partition still contributes a probe, so the cost grows with the number of partitions.
- **Q9 is a negative result for GIN here.** A page makes about 1.8% of events and those rows are spread over most heap blocks, so the index saved 28% of the buffers for a year (19,516 against 27,119) and about a quarter for one month (3,356 against roughly 4,500 for a month scan, taken from Q1b's 4,564). I measured only this selectivity; a rarer key may behave differently. If one property is queried often, promote it to a column.
- **Q10 is the cost that governs the design.** Rebuilding **one** day reads the **whole month's partition** (7,891 buffers) because nothing indexes `occurred_at`. A month of daily refreshes is about 30 such scans. Section 9 measures what fixes this and what does not.

---

## 6. Indexing strategy

| Index | Serves | Size (all partitions) |
|---|---|---|
| primary key `(event_id, occurred_at)` | identity, row lookup | 62 MB |
| `UNIQUE (event_uid, occurred_at)` | dedupe in `load_stage` | **97 MB** |
| `(user_id, occurred_at)` | user timeline (Q8), ordered scans for sessions (Q5) | 91 MB |
| `daily_metric` primary key `(day, event_type, country)` | rollup reads (Q1a) | small (the table is 1,080 kB) |
| none on `occurred_at` | — | the gap behind Q10 |
| rejected: GIN on `props` | Q9 | 7,384 kB, saves little (Q9b/Q9c) |

- **The dedupe index is the biggest index in the system** (a random uuid is the worst key for locality) and every insert touches it. I did not measure its write cost.
- **Per-partition indexes:** a partitioned index creates one index per partition. A table with the **default partition** gets one too.
- **A new partition gets the parent's indexes automatically** (three on `event_2025_01`, section 10).
- **Missing on purpose or by omission:** an index on `occurred_at` (section 9 shows when BRIN helps and when nothing does); an index on `(event_type, occurred_at)` for type-filtered reports; any index on `event_reject`.

---

## 7. Transaction design and concurrency

### 7.1 Design

`READ COMMITTED` **[PG default]**. Three kinds of transaction touch the shared state:

- **Load:** one statement (`load_stage`), so a batch is atomic: all good rows or none, bad rows go to `event_reject` **inside the same statement**.
- **Refresh:** claim by deleting the dirty row **first**, then rebuild the day from the facts, in one transaction.
- **Verify:** read-only, one statement.

Safety rests on two lock facts: **`DELETE ... RETURNING` on the stage moves each staged row exactly once** (a second loader waits for the first's row locks and then finds the rows gone), and **the dirty row is a lock** between a loader and a refresher.

### 7.2 Real concurrent sessions [16.15]

Each experiment started separate `psql` sessions from a shell, each as `an_ingest`, each writing its own output file.

| Experiment | Result |
|---|---|
| **E1.** two sessions call `load_stage()` at the same moment on **20,000** staged rows | one session moved and inserted **20,000** (1 day marked); the other moved **0**; **20,000** events added, 0 left in the stage. |
| **E2.** four sessions each call `refresh_dirty(100)` with **8** dirty days | they processed **3, 3, 1, 1** days; `rollup_log` has **8** rows, **no day twice**; 0 dirty left. |
| **E2b.** the same with `FOR UPDATE SKIP LOCKED` mutated to `FOR UPDATE` | one session processed **all 8**, the other three **0**; still 8 log rows, no day twice. Correct but **serial**. |
| **E3.** a loader holds its transaction open for 3 s (it has just run `load_stage` for one event of a day that is already queued as dirty), and a refresher starts 1 s later | **real function:** the refresher processed **0** days (the dirty row was locked by the loader); after the loader committed, the day was still dirty; one more drain made `verify_rollup` return **0** rows. **Mutant `DO NOTHING`:** the refresher processed **1** day and emptied the queue, the loader then committed its event; **1** stale row, and after another drain **still 1**. |
| **E4.** **3** loaders × 15 rounds (100 new rows plus 20 repeated rows per round) and **2** refreshers × 40 rounds, all concurrent | each loader: **15** rounds ok, **0** deadlocks, **0** other errors, **1,500** inserted, **280** duplicates; refreshers refreshed **61** and **60** days with **0** errors; **4,500** tagged events in the facts (= 3 × 15 × 100); after a final drain: dirty **0**, `verify_rollup` **0** rows, rejects **0**. |

So the answer to warm-up question 5 is **yes, with `DO NOTHING`**, and the mutant of E3 is the reason `load_stage` uses `DO UPDATE`: the update takes a **row lock** on the dirty row, so a refresher cannot claim it until the loader's transaction ends, and a refresher that already claimed it forces the loader's mark to wait and then re-insert it. **The single-session test suite does not catch the `DO NOTHING` mutant** (11.2); only the two-session timing in E3 does, and I forced that timing with `pg_sleep`.

Notes:

- **E1** shows the second loader does **no work**; I did not capture which session started first.
- **E3 uses the real `load_stage` held open by a `BEGIN` ... `pg_sleep(3)` ... `COMMIT`**, not a copy of its logic. The mutant was applied to the live function and restored afterwards (the source text's `md5` was identical before and after).
- **E4's duplicates (280 per loader)** are rows repeated from the previous round of the **same** loader; I did not generate duplicates **across** loaders at the same instant.
- **E4 proves no deadlock appeared in 45 loader rounds and 80 refresher rounds**; it does not prove none is possible. The loader marks days in order to avoid the obvious one; I did not test the unordered variant.
- **A refresher holds its claims until commit.** A loader that wants to mark one of those days **waits** for the whole refresher transaction. That is why `refresh_dirty` takes a small `n`. I did not measure the wait.

### 7.3 What was not tested

A crash in the middle of a load (the stage is unlogged); a refresher killed after its claim; concurrent `verify_rollup` while loading (it is a read-only snapshot and can report a day as stale simply because its dirty row is queued); `SERIALIZABLE`; replication lag.

---

## 8. Security

**Model [PG]:** `an_owner` owns the schema and every object in it and the four functions; `an_ingest` can `INSERT` into `event_stage` and `EXECUTE` `load_stage` and `refresh_dirty`; `an_analyst` can `SELECT` the rollup tables, the lookup table, **the non-personal columns** of `dim_user` (`user_id, country, plan, signed_up`) and of `event` (everything except `props`), and `EXECUTE` `verify_rollup`. The script is Appendix A.3.

| Property | Test |
|---|---|
| the analyst cannot read `email`, `props`, or `SELECT *` from `dim_user` | S01, S02, S03 (`42501`) |
| the analyst can read the non-personal columns and the rollup | S04, S05 |
| the analyst cannot stage or load | S06, S07 |
| the loader can stage, load and refresh; **cannot** read events, call `refresh_day` directly, or edit the rollup | S09–S13 |
| the functions work from a session whose `search_path` does not contain `an` | X01, X02 |

**Findings:**

- **`SELECT *` is refused** on a table with column grants: an analyst's tool that issues it fails until it lists columns. That is the cost of column-level privileges; a view with the safe columns removes it (not built).
- **Ownership drift found by the audit.** After my migration the audit reported "write privilege for `postgres` on `event_2025_01`" (four rows) and a new section reported "not owned by `an_owner`". A partition **created by a superuser is owned by that superuser**; I had created it from the superuser session instead of as `an_owner`. I fixed it with `ALTER TABLE ... OWNER TO an_owner`. Access through the parent does not check the partition's owner, so nothing leaked; the point is that **migrations must run as the owner**, and the audit now checks it.
- **Role-level `statement_timeout`.** I set it for `an_analyst` (an `ALTER ROLE ... SET` applies at login, not on `SET ROLE`) and did **not** test it over a real login.
- **Not covered:** row-level access by customer, encryption of `email`, query logging, results caching, and a separate role for the refresher job.

---

## 9. Performance analysis

Everything measurable is in section 5 (buffers, plans) and section 7.2 (counts). Beyond it I tested what makes the **daily rebuild** cheaper, on the December partition and the busiest day (31 December UTC, 23,764 events):

| Step | What changed | Plan | Buffers |
|---|---|---|---:|
| P0 | seeded order: correlation of `occurred_at` with physical order | **0.0056** | — |
| P1 | no index on `occurred_at` | seq scan (539,474 rows removed) + `dim_user` | **7,897** |
| P2 | BRIN **and** btree on `occurred_at`, seeded (random) order | the planner **still chose a seq scan** | **7,888** |
| P3 | `CLUSTER` the partition by `occurred_at` | correlation **1** | — |
| P4 | both indexes, clustered | **btree index scan** | **851** |
| P5 | only the BRIN index, clustered | **bitmap heap scan**, 388 lossy heap blocks, 5,572 rows removed by recheck | **861** |

Index sizes: BRIN **24 kB**, btree **12 MB**, partition heap **58 MB**. **Conclusion the numbers support:** an index on `occurred_at` is **useless while rows are in random physical order** (P2) and cuts the buffers by about **9×** once rows are stored in time order (P4, P5); BRIN gives almost the same as the btree at about **1/500 of the size** (24 kB against 12 MB). What I did **not** show: that production data arrives in time order well enough for BRIN (my seed did not, and I needed `CLUSTER` to get the effect; real append order and late events will reduce the correlation), what the write cost of the btree is, and how long `CLUSTER` takes or blocks. The 851 and 861 include the `dim_user` scan, which is a fixed part of every figure.

Also from section 5: the rollup answers a month of dashboards in 17 buffers; the facts need 4,564. What I did not measure: ingestion throughput, lock waits between loaders and refreshers, the cost of `verify_rollup` under concurrent writes, autovacuum behaviour on the append-only partitions and on the rollup table (which is rewritten day by day), and any parallel plan.

---

## 10. Migrations

Measured sequence [16.15], superuser, Appendix A.8. **The lab ran the steps in the order 1, 2, 3 (failing statement), 5, 6 and then the corrected partition move of step 4**; they are grouped by topic below.

1. **`ADD COLUMN device text`** and **`ADD COLUMN platform text NOT NULL DEFAULT 'web'`** on the partitioned table: the file and size of a partition were **unchanged** (`relfilenode` identical), and all **2,057,571** rows read `platform = 'web'`. A constant default is **metadata only** ([Lesson 52](52_migrations_operations_troubleshooting.md)).
2. **Hazard:** `ADD COLUMN broken text NOT NULL` with no default failed on the first populated partition: `column "broken" of relation "event_2024_01" contains null values`; nothing was added.
3. **The loader and the refresh still work** after the change (one staged event inserted, one day refreshed, `verify_rollup` **0** rows).
4. **A partition for January 2025 while the default partition holds rows of that month** (75 rows between 00:00:02 and 00:07:47 UTC) failed: `updated partition constraint for default partition "event_default" would be violated by some row`. The fix, in **one transaction**: detach the default partition, create the new partition, move the rows (`DELETE ... RETURNING` into an `INSERT ... OVERRIDING SYSTEM VALUE` through the parent, so they keep their ids), re-attach the default. Result: **75** rows in the new partition, **0** left in default, total facts **unchanged**, **3** indexes created on the new partition automatically. My first version had a syntax error (`OVERRIDING SYSTEM VALUE` goes **after** the column list); the transaction rolled back and I reran it. The parent is locked for the duration; I did not measure for how long.
5. **`CREATE INDEX CONCURRENTLY` on the partitioned table is refused** (`cannot create index on partitioned table "event" concurrently`). The documented workaround worked: `CREATE INDEX ... ON ONLY event` (the parent index is **invalid** until all children are attached), 13 `CREATE INDEX CONCURRENTLY` on the partitions (12 months plus the default, because this ran before the January 2025 partition existed), 13 `ALTER INDEX ... ATTACH PARTITION`; the parent became **valid**. I dropped the index afterwards.
6. **Retention.** `ALTER TABLE event DETACH PARTITION event_2024_01 CONCURRENTLY` was **refused**: `cannot detach partitions concurrently when a default partition exists`. My script then ran the next line, `DROP TABLE event_2024_01`, which dropped the **attached** partition directly: **11,750** facts gone, the **627** rollup rows of January kept (as intended), facts now **2,045,822**. **Consequence:** `verify_rollup()` now returns **627** rows (31 days) because the rollup has days whose facts no longer exist. A verification that must survive retention needs a **window** (task 4).

Things to take from it: a default partition is useful as a safety net and **gets in the way of both adding partitions and concurrent detaches**; keep it empty and create partitions ahead of time (the audit flags both a non-empty default and a missing next-month partition); and **the proof (`verify_rollup`) must know about retention**.

*Not run:* the same changes under concurrent load; a table-rewriting `ALTER`; `DETACH ... CONCURRENTLY` without a default partition; rollback of a migration; backfill of the `device` column.

---

## 11. Testing

### 11.1 The suite

**50 tests, 50 pass** (Appendix A.5; the suite runs in one transaction that is rolled back). Groups: **C01–C09** constraints and weaknesses, **L01–L08** loader, **R01–R12** rollup, **S01–S13** privileges, **X01–X03** `search_path`, **I01–I05** invariants.

History:

- First run: **48 tests, 7 failures**. Six (R03, R06, R10, X03, I01, I02) had one cause: my tests C06 and C08 inserted **directly into `event`**, which does not mark the day dirty, so the rollup was stale. That became test **C09** ("writes that bypass the loader leave the rollup stale until `verify_rollup` finds them") followed by a manual refresh of those days. The seventh, **R07**, exposed the **seed bug**.
- After the seed was fixed, **49 tests passed**; the mutation `<=` on the upper bound of `refresh_day` passed too (0 failures), so I added **R12** (an event exactly at midnight, both neighbouring days rebuilt, then verified); the suite then had **50** tests.

### 11.2 Mutation checks

Each mutation was applied inside the rolled-back suite; the function mutants use a replace that **fails loudly if the text did not change**.

| Mutation | Failing tests | Comment |
|---|---|---|
| drop `UNIQUE (event_uid, occurred_at)` | script **aborted** (72 error lines) | `ON CONFLICT (event_uid, occurred_at)` has no matching constraint; not graded |
| drop the foreign key on `event_type` | **2** (C01, I05) | the loader's own check still rejects bad types, so L05 passes: **two layers** |
| `ON CONFLICT DO UPDATE` → `DO NOTHING` in the dirty mark | **0** | **race**, caught only by E3 |
| `FOR UPDATE SKIP LOCKED` → `FOR UPDATE` | **0** | **performance/serialisation**, seen only in E2b |
| upper bound `<` → `<=` in `refresh_day` | **0 with 49 tests; 5 with 50** (R12, X03, I01, I02, I04) | a **boundary** test was missing |
| lower bound `>=` → `>` | **8** (R03, R06, R10, R12, X03, I01, I02, I04) | |
| table-level `GRANT SELECT` on `dim_user` to the analyst | **2** (S01, S03) | |
| `GRANT SELECT (props)` on `event` | **1** (S02) | |
| `load_stage` without its pinned `search_path` | **1** (X02, `42P01 relation "event_stage" does not exist`) | |
| `refresh_dirty` without its pinned `search_path` | **1** (X02, `42P01 relation "rollup_dirty" does not exist`) | |
| remove the "future timestamp" check | **3** (L05, L06, R02) | |
| drop `CHECK (users > 0 AND users <= events)` | **7** (C04 and six knock-on failures) | the impossible row it lets in breaks the verification |

Two mutations are **invisible to a single-session test by nature** (the dirty-mark race and the lock mode); they are covered only by concurrent experiments, and the lesson of this capstone is that **a green suite does not cover concurrency**.

### 11.3 Not covered

Randomized comparison of the rollup against facts under random event streams; a replay with a shifted timestamp (C08 documents the gap); the role-level `statement_timeout`; a crash during load; restore of a backup; partitions created by a script that has the wrong owner (found by the audit, not by the suite).

---

## 12. Production considerations

*Documented, not run.*

- **Partition automation:** create partitions at least one month ahead; alert when the default partition is non-empty; detach and archive old partitions (with no default partition, `DETACH ... CONCURRENTLY` becomes possible; I did not test that).
- **Dedupe window:** `(event_uid, occurred_at)` cannot catch a replay with a different timestamp; a producer-assigned key plus a short-lived dedupe table is the usual answer (task 1).
- **Scheduling:** a job calls `refresh_dirty` often with small `n`; a separate nightly job runs the audit; backfills run per day with `refresh_day`.
- **Backups and PITR** ([Lesson 51](51_backup_pitr_replication.md)); the unlogged stage is not backed up; analysts on a replica (staleness not measured).
- **Monitoring** ([Lesson 50](50_connections_pooling_monitoring.md)): age of the oldest dirty day, rows rejected by reason, the default partition's size, `verify_rollup` result, the size of the largest partition.
- **Privacy:** `email` and `props` are personal data in an append-only table; deleting a person requires a design (separate identity table, pseudonymous ids, partition-level retention).
- **Cost control for analysts:** timeouts, a function API for heavy reports, results caching; none built.
- **The rollup grain is a contract:** a new dashboard that needs another grain is a new rollup, not a new query on the facts.

---

## 13. Architectural trade-offs

| Choice | You gain | You pay | Alternative |
|---|---|---|---|
| Rollup rebuilt per day | idempotent, fixes late data | reads the whole day each time (Q10) | incremental counters (drift, no late fix) |
| Dirty queue with claim-by-delete | no lost marks, parallel workers | refreshers hold claims; loaders can wait | time-based "recompute the last N days" |
| Monthly partitions + default | pruning, cheap retention | default partition traps; per-partition indexes | one big table; daily partitions |
| Dedupe key including `occurred_at` | allowed on a partitioned table | a shifted replay is accepted | dedupe table keyed by `event_uid` |
| No FK to `dim_user` | accepts early events | orphans, country `ZZ` | FK + a placeholder user |
| Stage + loader function | validation, dedupe, marks in one place | an extra write per row | `COPY` into the facts + a separate checker |
| Column privileges for analysts | no extra object | `SELECT *` fails | a view of safe columns |
| Exact distinct users | correct | not additive, rolling windows need the facts | HyperLogLog (extension not installed here) |
| Everything in PostgreSQL | one system, transactional loads | scans at analytic scale are limited by one node | a column store or a warehouse |

The last row is a real decision: Q3, Q4 and Q11 read **27,000–28,000 buffers** each on 2 million events. I did not measure where this stops being comfortable.

---

## 14. Independent problems (no worked solution)

Rebuild the schema from Appendix A. For each task, write a design note (what, why, rejected alternatives), the code, and **tests that fail when the change is wrong** (mutation-check yourself). Acceptance criteria are the minimum.

1. **Replay with a new timestamp.** C08 shows that the same `event_uid` with another `occurred_at` is accepted. Design a dedupe that closes the gap without a global unique index on the partitioned table. *Accept when:* the replay is rejected and counted as a duplicate, the dedupe state does not grow without bound (state your retention), and the loader's concurrency tests E1/E4 still pass.
2. **Users that change country.** The rollup uses today's country for every historical day (R09 shows a late dimension row does not mark anything dirty). Store country history and rebuild with the country **at event time**. *Accept when:* changing a user's country marks the affected days dirty (or states why not), and `verify_rollup` compares against the same rule.
3. **Rolling distinct users from rollups.** Q2 cost 177,839 buffers. Build a per-day structure (exact per-day user sets, or a sketch you implement) that answers a 7-day distinct count. *Accept when:* it equals Q2 on November (exactly, or with an error bound you measured), it costs **fewer buffers than Q2** (measure it), and a late event for an old day updates it correctly.
4. **Verification that survives retention.** After section 10 step 6, `verify_rollup` reports 627 rows. Design a verification that ignores days without facts **by policy** yet still detects a hand-edited retained aggregate. *Accept when:* dropping a partition keeps the audit silent, and the section-1 mutation (editing one rollup row) is still reported for a day whose facts were dropped.
5. **Backfill while live.** Rebuild a year of rollup while loaders run. *Accept when:* no day is ever left stale (`verify_rollup` empty at the end), concurrent loads never fail, and you report the buffers of the rebuild.
6. **A per-user table for funnels and retention.** Q3 and Q4 scan every partition. Maintain a per-user summary (first signup, first activation, first purchase, last seen). *Accept when:* the funnel and retention answers equal Q3 and the June cohort of Q4, the cost is **fewer buffers than 27,590**, and a late event updates the summary correctly (including an event **earlier** than the stored first one).
7. **Hourly grain for the hot day.** Make the rebuild of the current day cheaper. *Accept when:* rebuilding the current day reads fewer buffers than P1 (7,897) **without** `CLUSTER`, `verify_rollup` still passes, and you state what the hourly grain costs in storage.
8. **Automate partitions.** Write the procedure that creates next month's partition as `an_owner`, with indexes, and a test that the audit's section 5 and section 12 stay silent. *Accept when:* it is idempotent, it fails loudly if the default partition holds rows of that month, and it runs without a long lock (state what you measured).
9. **A materialized view instead of a rollup table.** Replace `daily_metric` with a materialized view refreshed concurrently. *Accept when:* you compare buffers, lock behaviour and late-data correctness against this design and say which one you would deploy.
10. **Exactly-once from a queue.** Replace the stage table with a consumer that stores its offset. *Accept when:* killing the consumer at 100 random points never loses or duplicates an event (script it), and the offset commits in the same transaction as the load.
11. **Analyst guardrails.** Verify the role-level timeout over a **real login**, and design a way for dashboards to run heavy reports without direct table access. *Accept when:* a slow query is cancelled with `57014`, a mutation (removing the setting) is detected by a test, and the reports are served through functions.
12. **Time zones.** Report days in the user's local time. *Accept when:* an event at 23:30 local time on 31 December counts for that day for that user, rollups are consistent with `verify_rollup`, and daylight-saving transitions are tested.
13. **Poison rows.** Today a rejected row is stored and forgotten. Design triage and replay. *Accept when:* a corrected row can be re-staged exactly once, rejects are summarised by reason in the audit, and an unknown event type can be fixed by adding the type and replaying.

---

## 15. Exercises

Solutions are collapsed. **Ran** means executed in this lesson's lab; **Not run** means reasoning or code I did not execute.

### Beginner

**B1.** What is the grain of `daily_metric`?
**B2.** Why can't you add the `users` column of two event types to get the distinct users of both?
**B3.** What happens to a staged row whose event type is `bogus`?

### Predict

**P1.** How many partitions does the plan scan for `WHERE date_trunc('month', occurred_at) = '2024-11-01'`, and for a plain range over November?
**P2.** Two loaders call `load_stage()` at the same time on the same 20,000 staged rows. How many rows does each insert?
**P3.** A late event for 5 March arrives today. What happens to the rollup of 5 March before and after the next `refresh_dirty`?

### Query correction

**Q1.** This query is meant to read one month but scans every partition. Fix it.
```sql
SELECT count(*) FROM event WHERE date_trunc('month', occurred_at) = timestamptz '2024-11-01+00';
```
**Q2.** A dashboard sums `users` across all event types for one day and shows it as "daily active users". What is wrong, and where do you get the right number?

### Intermediate

**I1.** Write the daily page-view events and users for November from the rollup.
**I2.** Write the 14-day funnel for all users (signed up, activated, purchased).
**I3.** Write the query that cuts sessions with a 30-minute gap and reports the number of sessions.

### Advanced

**A1.** Explain why `refresh_dirty` claims a day by **deleting** it before the rebuild instead of deleting it afterwards.
**A2.** Q10 reads 7,891 buffers for one day. List the options to reduce it and what each needs to work.
**A3.** You need to drop January's facts but keep its aggregates. What can go wrong and what do you change?

### Debugging challenges

**D1.** After a load, the rollup of a day is stale but `rollup_dirty` is empty. Find the possible causes.
**D2.** `CREATE TABLE event_2025_01 PARTITION OF event ...` fails with "updated partition constraint for default partition would be violated by some row". Why, and how do you proceed?
**D3.** The audit reports "write privilege for postgres on event_2025_01". What happened and how do you prevent it?

<details markdown="1"><summary>Solutions</summary>

**B1.** *Ran (structure).* One row per **UTC day, event type and country**.
**B2.** *Ran (R07).* A user active in several types is counted once per type; on 5 March the sum of per-type users was larger than the distinct users of that day.
**B3.** *Ran (L05, L06).* It goes to `event_reject` with the reason `unknown event type`; the rest of the batch loads.

**P1.** *Ran (Q7a, Q7b).* **13** for the function-wrapped predicate (all 12 months and the default); **1** for the plain range.
**P2.** *Ran (E1).* One inserted all 20,000; the other **0** (it waited for the row locks and found nothing).
**P3.** *Ran (R05, R06).* The day is marked dirty and the rollup is **stale** (`verify_rollup` returns rows for that day); after `refresh_dirty` it is consistent.

**Q1.** *Ran (Q7a).* `WHERE occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00'`; the function around the partition key prevents pruning.
**Q2.** *Ran (R07).* Users are not additive across types. Use the facts (`count(DISTINCT user_id)` over a day, as in Q1b) or a separate rollup of distinct users per day without the type.

**I1.** *Ran (Q1a).* `SELECT day, sum(events), sum(users) FROM daily_metric WHERE event_type = 'page_view' AND day >= date '2024-11-01' AND day < date '2024-12-01' GROUP BY day ORDER BY day` (the sum of users over countries is exact for one type).
**I2.** *Ran (Q3, Appendix A.7).* `min(occurred_at) FILTER (WHERE event_type = ...)` per user for signup, activate and purchase, then count users whose activation is within 14 days of signup and whose purchase follows within the same 14 days: **50,000 / 7,462 / 1,290**.
**I3.** *Ran (Q5).* `lag(occurred_at)` per user marks a new session when it is null or more than 30 minutes earlier; a running `sum` of the markers is the session number; group by user and session number. November: **42,012** sessions.

**A1.** *Ran (E3).* A loader that wants to mark a day dirty while the refresher is already working on it must **wait** for the refresher's transaction; the delete is uncommitted, so the loader inserts a **new** row afterwards. If the delete happened after the rebuild, a mark made during the rebuild could be deleted along with the old one and the new events would never be rebuilt. The related mutation (`DO NOTHING` instead of `DO UPDATE`) lost a mark (E3).
**A2.** *Ran (section 9).* A btree or BRIN index on `occurred_at` helps **only if rows are physically in time order**: random order kept the seq scan (7,888), clustered order gave **851** (btree) and **861** (BRIN). Other options: hourly rollups (task 7, not run), smaller partitions (not run).
**A3.** *Ran (section 10 step 6).* Dropping the partition leaves rollup rows without facts and `verify_rollup` reports them (627 rows). Change the verification to a window (task 4); drop only after verifying; remember that `DETACH ... CONCURRENTLY` needs **no default partition**.

**D1.** *Ran (E3, mutation).* (a) the dirty mark was lost (the mutant `DO NOTHING` with a refresher claiming the day while the loader's transaction was open); (b) rows were written directly into `event`, bypassing the loader (C09); (c) a **late dimension row** (R09) changed a country without marking anything. Run `verify_rollup()` to find the days and rebuild them with `refresh_day`.
**D2.** *Ran (section 10 step 4).* The default partition holds rows that belong to the new range. Detach the default, create the new partition, move the rows (`DELETE ... RETURNING` into `INSERT` through the parent), re-attach the default, all in one transaction (75 rows moved).
**D3.** *Ran (section 8).* The table was created from a superuser session, so `postgres` owns it. Create objects as `an_owner` (`SET ROLE`), fix with `ALTER TABLE ... OWNER TO an_owner`, and keep the audit's ownership check.

</details>

---

## 16. Interview preparation

1. **Why a rollup table, and what does it cost?** It turns a scan of the month into 17 buffers instead of 4,564 here; it costs a rebuild process, a way to know which days are stale, and a fixed grain.
2. **How do you handle late data?** The loader marks the **event's** day dirty; a refresher rebuilds that day from the facts; the rebuild is idempotent.
3. **How do you avoid losing a dirty mark when a refresher runs at the same time as a loader?** The refresher claims by deleting the dirty row first; the loader's mark is an upsert that takes a row lock. Replacing the upsert with `DO NOTHING` lost the mark in my test.
4. **Why is the dedupe key `(event_uid, occurred_at)` and what is the downside?** A unique constraint on a partitioned table must include the partition key; a replay with a different timestamp is accepted.
5. **What does a default partition do for you and against you?** It catches rows that match no range; it blocks creating a partition whose range holds such rows and blocks `DETACH CONCURRENTLY`.
6. **How do you retire old data while keeping aggregates?** Detach and drop the old partition; make the verification window-aware, because otherwise it reports the retained aggregates as differences.
7. **When does an index on a timestamp help an append-only table?** When rows are physically in time order; in my seed with random order the planner kept the seq scan, and after `CLUSTER` the buffers fell about 9× (BRIN about 500× smaller than btree).
8. **Why can distinct users not be summed?** The same user appears in several groups; add them only inside a grain where each user belongs to exactly one group.
9. **How do you give analysts access without personal data?** Column privileges (and watch for `SELECT *`), or views; no write access; heavy work through functions.
10. **How would you know your metrics are right?** A recomputation (`verify_rollup`) from the facts, run regularly, plus an audit of the conditions around it (stuck dirty days, default partition, ownership, grants).

---

## 17. Practical challenge

**Challenge.** Your rollup is refreshed by workers while loaders keep writing. A colleague claims "the design cannot lose a late event". **Write two tests that would show it can**, one deterministic (a forced interleaving) and one statistical (many concurrent sessions), and say what each can and cannot prove. Then write the **nightly audit** that returns rows only when something is wrong or needs a human decision, covering at least: rollup vs facts, dirty days stuck, days with facts but no rollup record, the default partition, a missing partition for next month, rejected rows by reason, orphan users, analyst access to personal columns, `SECURITY DEFINER` without a pinned path or executable by `PUBLIC`, write privileges, and object ownership.

<details markdown="1"><summary>Solution (separated)</summary>

**The two tests are E3 and E4 (Appendix A.6), both Ran.**

- **E3 (deterministic)** holds a loader's transaction open with `BEGIN; SELECT * FROM load_stage(); SELECT pg_sleep(3); COMMIT;` and starts a refresher after one second. With the real function the refresher processed **0** days and no mark was lost; with `DO NOTHING` it processed 1 day, emptied the queue, and a **stale** day remained after another drain. It proves that this interleaving **does** lose a mark in the mutant and **does not** in the real code. It does **not** prove that no other interleaving fails.
- **E4 (statistical)**: 3 loaders and 2 refreshers, 4,500 new events and 840 duplicates, followed by a drain and `verify_rollup` returning **0** rows, with 0 deadlocks and 0 other errors. It proves nothing about timing that it did not happen to produce; it caught nothing in the real code, and I did not run it against the `DO NOTHING` mutant, so I **cannot say it would have caught it** (E3 is what caught it).

**The audit is Appendix A.9**, run with `as_of = 2024-12-15`. Ran on the lab:

- **Baseline before the migration:** section 4 reported **75** rows in the default partition and section 5 reported no partition named `event_2025_01` (two real conditions of the lab).
- **After my migration:** sections 11 (four rows) and 12 reported that `postgres` owned `event_2025_01`; I fixed the owner. After the retention step section 1 reports **627** rows, which are expected (31 days of retained aggregates without facts) and illustrate task 4.
- **Mutations** (each in a rolled-back transaction):

| Mutation | Section that reported it |
|---|---|
| hand edit of one rollup row | 1 (`2024-03-05 activate BR`) |
| a dirty day marked two hours ago | 2 |
| `rollup_done` row deleted | 3 |
| `GRANT SELECT (email)` to the analyst | 8 |
| `GRANT SELECT (props)` to the analyst | 8 |
| `refresh_day` without a pinned path | 9 |
| `GRANT EXECUTE ... TO PUBLIC` on `refresh_day` | 10 |
| `GRANT INSERT ON daily_metric` to the analyst | 11 |
| three rejected rows today | 6 (two reasons) |
| an event of a user missing from `dim_user` | 7 (and 1: the direct insert also left the rollup stale) |
| a table owned by another role (`rollup_log` owned by `an_ingest`) | 11 and 12 |

Corrections kept visible: the script's label for the sixth mutation said `load_stage` when the mutation changed `refresh_day`; I fixed the label. My first ownership mutation changed the owner of `daily_metric`; the audit's own `verify_rollup` (owned by `an_owner`) then failed with `permission denied`, so I used `rollup_log` instead. **Limits of the audit:** the partition check is **by name** (`event_YYYY_MM`), not by range; section 11 reads `information_schema.role_table_grants`, which shows table-level grants only (column grants, default privileges and role membership are not examined; sections 8 covers the two personal columns by name); no section looks at `BYPASSRLS`, superuser roles or replication slots.

</details>

---

## 18. Key takeaways

1. A rollup is a **different cost class** (17 buffers against 4,564 here) and a **different failure mode**: it can be stale. Make staleness **detectable** (`verify_rollup`) and **repairable** (idempotent rebuild per day).
2. **Late data** means marking the day of the event, not the day of arrival.
3. The **claim must delete first** and the mark must be an **upsert that locks**; the variant that looks equivalent lost a mark.
4. A **green single-session suite says nothing about races or lock modes**; two mutants passed all 49 tests.
5. **Boundaries need their own test**: an inclusive upper bound passed everything until I tested midnight.
6. **Pruning is fragile** (functions on the partition key, join-derived bounds) and the **default partition** has operational traps.
7. An index on time helps only if **physical order follows time**; BRIN was 500 times smaller than btree and nearly as effective once rows were ordered.
8. Distinct counts have a **grain**; they cannot be added across it.
9. Operations are part of the design: ownership of migrated objects, partitions ahead of time, retention that the verification understands.
10. Say what you did not test, and say which numbers were wrong the first time.

---

## 19. References

- PostgreSQL documentation (check the version-specific page): table partitioning (`PARTITION BY RANGE`, default partitions, `ATTACH`/`DETACH [CONCURRENTLY]`, partition pruning), `INSERT ... ON CONFLICT`, `SELECT ... FOR UPDATE SKIP LOCKED`, data-modifying `WITH`, `CREATE INDEX` (`ONLY`, `CONCURRENTLY`), BRIN and GIN (`jsonb_path_ops`) indexes, `CLUSTER`, column-level privileges, `CREATE FUNCTION` (`SECURITY DEFINER`, `SET`), `ALTER TABLE` (`ADD COLUMN` with a default), the `EXPLAIN` options.
- Earlier lessons: [47](47_partitioning_advisory_notify_tuning.md), [55](55_oltp_olap_dimensional_modeling.md), [62](62_sessionization_time_series.md), [63](63_cohort_retention_funnel.md), [64](64_reconciliation_state_reconstruction.md), [67](67_capstone_financial_system.md).
- I did not consult or quote any external article in this lesson.

---

## Appendix A — Scripts (verbatim)

Order to rebuild: A.1 (roles and schema), A.2, A.3, A.4 (seed, about 33 seconds for the fact load), then A.5–A.9 as needed. In the lab the files were run with `psql -h /tmp -p 5433 -U postgres -X -d meridian -f FILE`; the experiments were run against the **same** installed objects in the order of the sections (queries, physical experiment, concurrency, audit, migration). `run_tests.sh` prints only failures and totals; the mutation files are in A.5b.

### A.1 Roles and schema

`00_roles.sql`

```sql
-- run as superuser, once
CREATE ROLE an_owner NOLOGIN;
CREATE ROLE an_ingest NOLOGIN;
CREATE ROLE an_analyst LOGIN;
ALTER ROLE an_analyst SET statement_timeout = '5s';
```

`01_schema.sql`

```sql
-- Capstone 4 schema: product analytics, schema "an". Run as superuser after 00_roles.sql.
CREATE SCHEMA an AUTHORIZATION an_owner;
SET ROLE an_owner;
SET search_path = an, public;

CREATE TABLE event_type (name text PRIMARY KEY);
INSERT INTO event_type VALUES ('signup'), ('page_view'), ('activate'), ('add_to_cart'), ('purchase');

CREATE TABLE dim_user (
  user_id   bigint PRIMARY KEY,
  country   char(2) NOT NULL,
  plan      text NOT NULL CHECK (plan IN ('free', 'pro', 'team')),
  email     text NOT NULL,
  signed_up date NOT NULL
);

-- Fact table: one row per event, partitioned by month of occurred_at (UTC).
CREATE TABLE event (
  event_id    bigint GENERATED ALWAYS AS IDENTITY,
  event_uid   uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  user_id     bigint NOT NULL,
  event_type  text NOT NULL REFERENCES event_type (name),
  props       jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (event_id, occurred_at),
  UNIQUE (event_uid, occurred_at)
) PARTITION BY RANGE (occurred_at);

DO $$
DECLARE m date;
BEGIN
  FOR m IN SELECT g::date FROM generate_series(date '2024-01-01', date '2024-12-01', interval '1 month') g LOOP
    EXECUTE format('CREATE TABLE event_%s PARTITION OF event FOR VALUES FROM (%L) TO (%L)',
                   to_char(m, 'YYYY_MM'), (m::timestamp AT TIME ZONE 'UTC'), ((m + interval '1 month')::timestamp AT TIME ZONE 'UTC'));
  END LOOP;
END $$;
CREATE TABLE event_default PARTITION OF event DEFAULT;
CREATE INDEX event_user_time ON event (user_id, occurred_at);

-- Landing area for batches (UNLOGGED: lost on crash, acceptable because the source can resend).
CREATE UNLOGGED TABLE event_stage (
  event_uid uuid, occurred_at timestamptz, user_id bigint, event_type text, props jsonb
);
CREATE TABLE event_reject (
  rejected_at timestamptz NOT NULL DEFAULT now(),
  event_uid uuid, occurred_at timestamptz, user_id bigint, event_type text, props jsonb, reason text NOT NULL
);

-- Rollup: one row per day, event type and country. Distinct users are NOT additive across event types.
CREATE TABLE daily_metric (
  day        date NOT NULL,
  event_type text NOT NULL,
  country    char(2) NOT NULL,
  events     bigint NOT NULL CHECK (events > 0),
  users      bigint NOT NULL CHECK (users > 0 AND users <= events),
  PRIMARY KEY (day, event_type, country)
);
CREATE TABLE rollup_done  (day date PRIMARY KEY, refreshed_at timestamptz NOT NULL, source_events bigint NOT NULL);
CREATE TABLE rollup_dirty (day date PRIMARY KEY, marked_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rollup_log   (id bigserial PRIMARY KEY, day date NOT NULL, pid int NOT NULL DEFAULT pg_backend_pid(), at timestamptz NOT NULL DEFAULT clock_timestamp());
RESET ROLE;
```

### A.2 Functions

`02_functions.sql`

```sql
SET ROLE an_owner;
SET search_path = an, public;

-- Rebuild one UTC day of the rollup from the facts. Idempotent.
CREATE FUNCTION refresh_day(p_day date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = an, pg_temp AS $$
DECLARE v_from timestamptz := p_day::timestamp AT TIME ZONE 'UTC';
        v_to   timestamptz := (p_day + 1)::timestamp AT TIME ZONE 'UTC';
        v_n    bigint;
BEGIN
  DELETE FROM daily_metric WHERE day = p_day;
  INSERT INTO daily_metric (day, event_type, country, events, users)
  SELECT p_day, e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id)
  FROM event e LEFT JOIN dim_user u ON u.user_id = e.user_id
  WHERE e.occurred_at >= v_from AND e.occurred_at < v_to
  GROUP BY 2, 3;
  SELECT count(*) INTO v_n FROM event WHERE occurred_at >= v_from AND occurred_at < v_to;
  INSERT INTO rollup_done (day, refreshed_at, source_events) VALUES (p_day, now(), v_n)
  ON CONFLICT (day) DO UPDATE SET refreshed_at = excluded.refreshed_at, source_events = excluded.source_events;
  INSERT INTO rollup_log (day) VALUES (p_day);
END $$;

-- Claim dirty days by DELETING them first (SKIP LOCKED), then rebuild. A crash rolls the claim back.
CREATE FUNCTION refresh_dirty(p_max int DEFAULT 10) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = an, pg_temp AS $$
DECLARE d date; n int := 0;
BEGIN
  WHILE n < p_max LOOP
    DELETE FROM rollup_dirty WHERE day = (SELECT day FROM rollup_dirty ORDER BY day LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING day INTO d;
    EXIT WHEN NOT FOUND;
    PERFORM refresh_day(d);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- Move a staged batch into the fact table. Bad rows go to event_reject; duplicates are skipped.
CREATE FUNCTION load_stage() RETURNS TABLE (moved bigint, rejected bigint, inserted bigint, duplicates bigint, days_marked bigint)
LANGUAGE sql SECURITY DEFINER SET search_path = an, pg_temp AS $$
  WITH moved AS (DELETE FROM event_stage RETURNING *),
  checked AS (
    SELECT m.*, CASE
      WHEN m.event_uid IS NULL OR m.occurred_at IS NULL OR m.user_id IS NULL OR m.event_type IS NULL THEN 'null field'
      WHEN NOT EXISTS (SELECT 1 FROM event_type t WHERE t.name = m.event_type) THEN 'unknown event type'
      WHEN m.occurred_at > now() + interval '1 day' THEN 'future timestamp' END AS reason
    FROM moved m),
  rej AS (
    INSERT INTO event_reject (event_uid, occurred_at, user_id, event_type, props, reason)
    SELECT event_uid, occurred_at, user_id, event_type, props, reason FROM checked WHERE reason IS NOT NULL RETURNING 1),
  ins AS (
    INSERT INTO event (event_uid, occurred_at, user_id, event_type, props)
    SELECT event_uid, occurred_at, user_id, event_type, coalesce(props, '{}') FROM checked WHERE reason IS NULL
    ON CONFLICT (event_uid, occurred_at) DO NOTHING
    RETURNING (occurred_at AT TIME ZONE 'UTC')::date AS d),
  dirty AS (
    INSERT INTO rollup_dirty (day, marked_at)
    SELECT d, now() FROM ins GROUP BY d ORDER BY d
    ON CONFLICT (day) DO UPDATE SET marked_at = excluded.marked_at
    RETURNING 1)
  SELECT (SELECT count(*) FROM moved), (SELECT count(*) FROM rej), (SELECT count(*) FROM ins),
         (SELECT count(*) FROM moved) - (SELECT count(*) FROM rej) - (SELECT count(*) FROM ins),
         (SELECT count(*) FROM dirty);
$$;

-- Days whose rollup differs from the facts (or are missing). Empty means consistent.
CREATE FUNCTION verify_rollup() RETURNS TABLE (day date, event_type text, country char(2), rollup_events bigint, fact_events bigint, rollup_users bigint, fact_users bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = an, pg_temp AS $$
  WITH f AS (
    SELECT (e.occurred_at AT TIME ZONE 'UTC')::date AS day, e.event_type, coalesce(u.country, 'ZZ')::char(2) AS country,
           count(*) AS events, count(DISTINCT e.user_id) AS users
    FROM event e LEFT JOIN dim_user u ON u.user_id = e.user_id GROUP BY 1, 2, 3)
  SELECT coalesce(f.day, m.day), coalesce(f.event_type, m.event_type), coalesce(f.country, m.country), m.events, f.events, m.users, f.users
  FROM f FULL JOIN daily_metric m ON (m.day, m.event_type, m.country) = (f.day, f.event_type, f.country)
  WHERE m.events IS DISTINCT FROM f.events OR m.users IS DISTINCT FROM f.users
$$;
RESET ROLE;
```

### A.3 Privileges

`03_security.sql`

```sql
SET search_path = an, public;
GRANT USAGE ON SCHEMA an TO an_ingest, an_analyst;
REVOKE ALL ON FUNCTION refresh_day(date), refresh_dirty(int), load_stage(), verify_rollup() FROM PUBLIC;
GRANT INSERT ON event_stage TO an_ingest;
GRANT EXECUTE ON FUNCTION load_stage(), refresh_dirty(int) TO an_ingest;
-- Analysts: rollups, plus facts and dimension WITHOUT the personal columns (email, props).
GRANT SELECT ON daily_metric, rollup_done, event_type TO an_analyst;
GRANT SELECT (user_id, country, plan, signed_up) ON dim_user TO an_analyst;
GRANT SELECT (event_id, event_uid, occurred_at, ingested_at, user_id, event_type) ON event TO an_analyst;
GRANT EXECUTE ON FUNCTION verify_rollup() TO an_analyst;
```

### A.4 Seed and initial rollup

`04_seed.sql`

```sql
-- Synthetic data, deterministic via setseed. Runs as superuser; the fact table has no triggers.
SET search_path = an, public;
SELECT setseed(0.68);
INSERT INTO dim_user (user_id, country, plan, email, signed_up)
SELECT g,
       (ARRAY['US','US','US','BR','BR','DE','FR','IN','IN','CO'])[1 + floor(random() * 10)::int],
       (ARRAY['free','free','free','free','pro','pro','team'])[1 + floor(random() * 7)::int],
       'user' || g || '@example.test',
       date '2024-01-01' + floor(random() * 360)::int
FROM generate_series(1, 50000) g;

-- one signup event per user
INSERT INTO event (event_uid, occurred_at, ingested_at, user_id, event_type, props)
SELECT gen_random_uuid(), t, t + interval '2 seconds', user_id, 'signup', '{}'
FROM (SELECT user_id, signed_up::timestamp AT TIME ZONE 'UTC' + random() * interval '20 hours' AS t FROM dim_user) s;

-- 220,000 sessions of 1..17 events, at most 60 s apart inside a session
CREATE TEMP TABLE sess AS
SELECT r.s AS sid, u.user_id,
       (u.signed_up::timestamp AT TIME ZONE 'UTC') + interval '1 day' + random() * ((date '2025-01-01' - u.signed_up - 1) * interval '1 day') AS start_at,
       1 + floor(random() * 17)::int AS n
FROM (SELECT s, 1 + floor(random() * 50000)::bigint AS user_id FROM generate_series(1, 220000) s) r
JOIN dim_user u USING (user_id);

INSERT INTO event (event_uid, occurred_at, ingested_at, user_id, event_type, props)
SELECT gen_random_uuid(), t, t + CASE WHEN r2 < 0.01 THEN (1 + floor(random() * 5)) * interval '1 day' ELSE interval '2 seconds' END,
       user_id, ty, CASE ty WHEN 'page_view' THEN jsonb_build_object('page', '/p' || (1 + floor(random() * 50)::int))
                            WHEN 'purchase' THEN jsonb_build_object('amount', round((random() * 200)::numeric, 2)) ELSE '{}' END
FROM (
  SELECT s.user_id, s.start_at + (i - 1) * interval '40 seconds' + random() * interval '20 seconds' AS t,
         random() AS r1, random() AS r2
  FROM sess s CROSS JOIN LATERAL generate_series(1, s.n) i
) x
CROSS JOIN LATERAL (SELECT CASE WHEN r1 < 0.90 THEN 'page_view' WHEN r1 < 0.94 THEN 'activate' WHEN r1 < 0.98 THEN 'add_to_cart' ELSE 'purchase' END AS ty) y;
VACUUM (ANALYZE) event;
VACUUM (ANALYZE) dim_user;
```

`04b_rollup.sql`

```sql
SET search_path = an, public;
SELECT count(*) AS days_built FROM (SELECT refresh_day(d::date) FROM generate_series(date '2024-01-01', date '2025-01-01', interval '1 day') d) x;
TRUNCATE rollup_log;
VACUUM (ANALYZE) daily_metric;
SELECT 'verify_rollup rows' AS check, count(*) FROM verify_rollup();
SELECT 'daily_metric rows' AS what, count(*) FROM daily_metric;
SELECT 'sum events in rollup' AS what, sum(events) FROM daily_metric;
SELECT 'events in facts' AS what, count(*) FROM event;
SELECT 'rollup_done days' AS what, count(*), min(day), max(day) FROM rollup_done;
SELECT 'sizes (total, MB)' AS what, (SELECT sum(pg_total_relation_size(inhrelid))/1024/1024 FROM pg_inherits WHERE inhparent = 'an.event'::regclass) AS facts_mb, pg_total_relation_size('an.daily_metric')/1024/1024 AS rollup_mb;
```

### A.5 Test suite and runner

`05_tests.sql`

```sql
-- Capstone 4 tests: one transaction, rolled back at the end. Only failures are listed.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = an, public;
CREATE TEMP TABLE results (n serial, name text, ok boolean, detail text);
GRANT ALL ON results TO PUBLIC;
GRANT USAGE ON SEQUENCE results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.check_(p_name text, p_ok boolean, p_detail text DEFAULT NULL) RETURNS void
  LANGUAGE sql AS $$ INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, coalesce(p_ok, false), p_detail) $$;
CREATE FUNCTION pg_temp.expect_err(p_name text, p_stmt text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, SQLSTATE = p_state, 'got ' || SQLSTATE || ' expected ' || p_state);
END $$;
CREATE FUNCTION pg_temp.expect_ok(p_name text, p_stmt text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, true, NULL);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'raised ' || SQLSTATE || ': ' || SQLERRM);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check_(text, boolean, text), pg_temp.expect_err(text, text, text), pg_temp.expect_ok(text, text) TO PUBLIC;
\if :{?mut}
\i :mut
\endif

-- ---------- constraints ----------
SELECT pg_temp.expect_err('C01 an unknown event type is refused by the foreign key (23503)', $$INSERT INTO event (event_uid, occurred_at, user_id, event_type) VALUES (gen_random_uuid(), timestamptz '2024-06-01 00:00+00', 1, 'nope')$$, '23503');
SELECT pg_temp.expect_err('C02 a duplicate (event_uid, occurred_at) is refused (23505)', $$INSERT INTO event (event_uid, occurred_at, user_id, event_type) SELECT event_uid, occurred_at, 1, 'page_view' FROM event WHERE occurred_at >= timestamptz '2024-06-01+00' LIMIT 1$$, '23505');
SELECT pg_temp.expect_err('C03 an unknown plan is refused (23514)', $$INSERT INTO dim_user VALUES (900002, 'US', 'gold', 'e@example.test', date '2024-01-01')$$, '23514');
SELECT pg_temp.expect_err('C04 a rollup row cannot have more users than events (23514)', $$INSERT INTO daily_metric VALUES (date '2030-01-01', 'page_view', 'US', 1, 2)$$, '23514');
SELECT pg_temp.expect_err('C05 a rollup row cannot have zero events (23514)', $$INSERT INTO daily_metric VALUES (date '2030-01-01', 'page_view', 'US', 0, 0)$$, '23514');
WITH i AS (INSERT INTO event (event_uid, occurred_at, user_id, event_type) VALUES (gen_random_uuid(), timestamptz '2025-02-01 00:00+00', 1, 'page_view') RETURNING tableoid::regclass::text AS t) SELECT t AS c06_t FROM i \gset
SELECT pg_temp.check_('C06 a row outside every partition lands in the default partition', :'c06_t' = 'event_default', :'c06_t');
SELECT pg_temp.expect_err('C07 event_id is generated, an explicit value is refused (428C9)', $$INSERT INTO event (event_id, event_uid, occurred_at, user_id, event_type) VALUES (1, gen_random_uuid(), timestamptz '2024-06-01 00:00+00', 1, 'page_view')$$, '428C9');
SELECT pg_temp.expect_ok('C08 KNOWN WEAKNESS: the same event_uid with another occurred_at is accepted', $$INSERT INTO event (event_uid, occurred_at, user_id, event_type) VALUES ('11111111-1111-1111-1111-111111111111', timestamptz '2024-06-01 00:00+00', 1, 'page_view'), ('11111111-1111-1111-1111-111111111111', timestamptz '2024-06-01 00:00:01+00', 1, 'page_view')$$);

SELECT pg_temp.check_('C09 KNOWN WEAKNESS: rows written straight into event bypass the dirty queue, so the rollup is stale until verify_rollup finds it', EXISTS (SELECT 1 FROM verify_rollup() WHERE day IN (date '2025-02-01', date '2024-06-01')) AND NOT EXISTS (SELECT 1 FROM rollup_dirty));
SELECT refresh_day(date '2025-02-01'), refresh_day(date '2024-06-01');

-- ---------- loader ----------
CREATE TEMP TABLE batch1 AS SELECT gen_random_uuid() AS event_uid, timestamptz '2024-06-10 12:00+00' + g * interval '1 minute' AS occurred_at, 1::bigint AS user_id, 'page_view'::text AS event_type, '{"page":"/p1"}'::jsonb AS props FROM generate_series(1, 5) g;
INSERT INTO event_stage SELECT * FROM batch1;
SELECT * FROM load_stage() \gset l1_
SELECT pg_temp.check_('L01 five valid staged rows are all inserted', :l1_moved = 5 AND :l1_rejected = 0 AND :l1_inserted = 5 AND :l1_duplicates = 0, format('%s/%s/%s/%s', :l1_moved, :l1_rejected, :l1_inserted, :l1_duplicates));
SELECT pg_temp.check_('L02 the stage is empty after a load', NOT EXISTS (SELECT 1 FROM event_stage));
SELECT pg_temp.check_('L03 one day was marked dirty (2024-06-10)', :l1_days_marked = 1 AND EXISTS (SELECT 1 FROM rollup_dirty WHERE day = date '2024-06-10'));
INSERT INTO event_stage SELECT * FROM batch1;
SELECT * FROM load_stage() \gset l2_
SELECT pg_temp.check_('L04 re-staging the same batch inserts nothing and reports 5 duplicates', :l2_inserted = 0 AND :l2_duplicates = 5 AND :l2_days_marked = 0, format('%s/%s/%s/%s', :l2_moved, :l2_rejected, :l2_inserted, :l2_duplicates));
INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-06-11 10:00+00', 1, 'bogus', NULL), (gen_random_uuid(), timestamptz '2024-06-11 10:01+00', NULL, 'page_view', NULL), (gen_random_uuid(), now() + interval '3 days', 1, 'page_view', NULL), (gen_random_uuid(), timestamptz '2024-06-11 10:02+00', 1, 'page_view', NULL), (gen_random_uuid(), timestamptz '2024-06-11 10:03+00', 2, 'purchase', '{"amount": 9.5}');
SELECT * FROM load_stage() \gset l3_
SELECT pg_temp.check_('L05 a mixed batch: 3 rejected, 2 inserted, nothing aborted', :l3_moved = 5 AND :l3_rejected = 3 AND :l3_inserted = 2, format('%s/%s/%s/%s', :l3_moved, :l3_rejected, :l3_inserted, :l3_duplicates));
SELECT pg_temp.check_('L06 the rejects carry their reason', (SELECT string_agg(reason, ',' ORDER BY reason) FROM event_reject WHERE rejected_at = now()) = 'future timestamp,null field,unknown event type');
SELECT pg_temp.check_('L07 a missing props value is stored as an empty object', (SELECT props = '{}' FROM event WHERE occurred_at = timestamptz '2024-06-11 10:02+00' AND user_id = 1));
SELECT * FROM load_stage() \gset l4_
SELECT pg_temp.check_('L08 an empty stage loads nothing', :l4_moved = 0 AND :l4_inserted = 0 AND :l4_days_marked = 0);

-- ---------- rollup ----------
SELECT pg_temp.check_('R01 before refreshing, the stale rollup is detectable', (SELECT count(*) FROM verify_rollup()) > 0);
SELECT refresh_dirty(10) AS n \gset r1_
SELECT pg_temp.check_('R02 refresh_dirty rebuilt the two dirty days (06-10 and 06-11) and emptied the queue', :r1_n = 2 AND NOT EXISTS (SELECT 1 FROM rollup_dirty), :r1_n::text);
SELECT pg_temp.check_('R03 the rollup now agrees with the facts', NOT EXISTS (SELECT 1 FROM verify_rollup()));
SELECT md5(string_agg(event_type || country || events || users, ',' ORDER BY event_type, country)) AS h0 FROM daily_metric WHERE day = date '2024-06-10' \gset
SELECT refresh_day(date '2024-06-10');
SELECT md5(string_agg(event_type || country || events || users, ',' ORDER BY event_type, country)) AS h1 FROM daily_metric WHERE day = date '2024-06-10' \gset
SELECT pg_temp.check_('R04 refresh_day is idempotent', :'h0' = :'h1');
INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-03-05 10:00+00', 1, 'page_view', '{"page":"/p3"}');
SELECT * FROM load_stage() \gset r5_
SELECT pg_temp.check_('R05 a late event for an old day marks that day dirty and makes the rollup stale', :r5_days_marked = 1 AND EXISTS (SELECT 1 FROM rollup_dirty WHERE day = date '2024-03-05') AND EXISTS (SELECT 1 FROM verify_rollup() WHERE day = date '2024-03-05'));
SELECT refresh_dirty(10) AS n \gset r5b_
SELECT pg_temp.check_('R06 refreshing repairs it', :r5b_n = 1 AND NOT EXISTS (SELECT 1 FROM verify_rollup()));
SELECT pg_temp.check_('R07 distinct users are NOT additive across event types (sum of per-type users > distinct users that day)',
  (SELECT sum(users) FROM daily_metric WHERE day = date '2024-03-05') > (SELECT count(DISTINCT user_id) FROM event WHERE occurred_at >= timestamptz '2024-03-05+00' AND occurred_at < timestamptz '2024-03-06+00'));
INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-04-01 09:00+00', 900001, 'page_view', NULL);
SELECT * FROM load_stage() \gset r8_
SELECT refresh_dirty(10);
SELECT pg_temp.check_('R08 an event of an unknown user is counted under country ZZ', EXISTS (SELECT 1 FROM daily_metric WHERE day = date '2024-04-01' AND country = 'ZZ'));
INSERT INTO dim_user VALUES (900001, 'CO', 'free', 'late@example.test', date '2024-04-01');
SELECT pg_temp.check_('R09 KNOWN WEAKNESS: a late dimension row does NOT mark anything dirty, the rollup is stale', NOT EXISTS (SELECT 1 FROM rollup_dirty) AND EXISTS (SELECT 1 FROM verify_rollup() WHERE day = date '2024-04-01'));
SELECT refresh_day(date '2024-04-01');
SELECT pg_temp.check_('R10 rebuilding the day moves the event to CO', EXISTS (SELECT 1 FROM daily_metric WHERE day = date '2024-04-01' AND country = 'CO') AND NOT EXISTS (SELECT 1 FROM verify_rollup()));
INSERT INTO rollup_dirty (day) VALUES (date '2024-05-01'), (date '2024-05-02');
SELECT refresh_dirty(1) AS n \gset r11_
SELECT pg_temp.check_('R11 refresh_dirty(1) processes one day and leaves the other queued', :r11_n = 1 AND (SELECT count(*) FROM rollup_dirty) = 1);
SELECT refresh_dirty(10);

INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-08-15 00:00:00+00', 7, 'page_view', NULL);
SELECT * FROM load_stage() \gset r12_
SELECT refresh_day(date '2024-08-14'), refresh_day(date '2024-08-15'), refresh_dirty(10);
SELECT pg_temp.check_('R12 an event exactly at midnight UTC belongs to the new day only (both neighbouring days rebuilt, then verified)', :r12_inserted = 1 AND NOT EXISTS (SELECT 1 FROM verify_rollup()));

-- ---------- security ----------
SET ROLE an_analyst;
SELECT pg_temp.expect_err('S01 the analyst cannot read email', $$SELECT email FROM dim_user LIMIT 1$$, '42501');
SELECT pg_temp.expect_err('S02 the analyst cannot read event props', $$SELECT props FROM event LIMIT 1$$, '42501');
SELECT pg_temp.expect_err('S03 SELECT * on dim_user is refused (it includes email)', $$SELECT * FROM dim_user LIMIT 1$$, '42501');
SELECT pg_temp.check_('S04 the analyst can read the non-personal columns', (SELECT count(*) FROM dim_user WHERE country = 'US') > 0 AND (SELECT count(*) FROM event WHERE event_type = 'purchase') > 0);
SELECT pg_temp.check_('S05 the analyst can read the rollup', (SELECT count(*) FROM daily_metric) > 0);
SELECT pg_temp.expect_err('S06 the analyst cannot write to the stage', $$INSERT INTO event_stage (event_uid) VALUES (gen_random_uuid())$$, '42501');
SELECT pg_temp.expect_err('S07 the analyst cannot call load_stage', $$SELECT * FROM load_stage()$$, '42501');
SELECT pg_temp.expect_ok('S08 the analyst can call verify_rollup', $$SELECT count(*) FROM verify_rollup()$$);
RESET ROLE;
SET ROLE an_ingest;
SELECT pg_temp.expect_ok('S09 the loader can stage rows', $$INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-07-01 00:00+00', 5, 'page_view', NULL)$$);
SELECT pg_temp.expect_ok('S10 the loader can run load_stage and refresh_dirty', $$SELECT * FROM load_stage(); SELECT refresh_dirty(5)$$);
SELECT pg_temp.expect_err('S11 the loader cannot read events', $$SELECT 1 FROM event LIMIT 1$$, '42501');
SELECT pg_temp.expect_err('S12 the loader cannot call refresh_day directly', $$SELECT refresh_day(date '2024-01-01')$$, '42501');
SELECT pg_temp.expect_err('S13 the loader cannot edit the rollup', $$DELETE FROM daily_metric$$, '42501');
RESET ROLE;

-- ---------- search_path (pinned inside the functions, tested from a different path) ----------
SET ROLE an_ingest;
SET search_path = public;
SELECT pg_temp.expect_ok('X01 load_stage works when the caller path does not contain an', $$INSERT INTO an.event_stage VALUES (gen_random_uuid(), timestamptz '2024-07-02 00:00+00', 5, 'page_view', NULL)$$);
SELECT pg_temp.expect_ok('X02 load_stage and refresh_dirty run from that path', $$SELECT * FROM an.load_stage(); SELECT an.refresh_dirty(5)$$);
RESET ROLE;
SET search_path = an, public;
SELECT pg_temp.check_('X03 the rollup is consistent after the calls above', NOT EXISTS (SELECT 1 FROM verify_rollup()));

-- ---------- invariants ----------
SELECT refresh_dirty(1000);
SELECT pg_temp.check_('I01 the rollup equals the facts (verify_rollup is empty)', NOT EXISTS (SELECT 1 FROM verify_rollup()));
SELECT pg_temp.check_('I02 the rollup holds every fact exactly once (sum of events = number of facts)', (SELECT sum(events) FROM daily_metric) = (SELECT count(*) FROM event));
SELECT pg_temp.check_('I03 no dirty day is left after draining', NOT EXISTS (SELECT 1 FROM rollup_dirty));
SELECT pg_temp.check_('I04 each rollup_done.source_events equals the rollup events of that day', NOT EXISTS (SELECT 1 FROM rollup_done d LEFT JOIN (SELECT day, sum(events) e FROM daily_metric GROUP BY 1) m USING (day) WHERE d.source_events <> coalesce(m.e, 0)));
SELECT pg_temp.check_('I05 every event has a known type', NOT EXISTS (SELECT 1 FROM event e WHERE NOT EXISTS (SELECT 1 FROM event_type t WHERE t.name = e.event_type)));

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results WHERE NOT ok ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

`run_tests.sh`

```bash
#!/bin/bash
# usage: run_tests.sh [mutation.sql]  -- prints only failures and the totals
cd /tmp/cap4
if [ -n "$1" ]; then M="-v mut=$1"; else M=""; fi
psql -h /tmp -p 5433 -U postgres -X -q -d meridian $M -f 05_tests.sql 2>&1 | python3 -c "
import sys
t=sys.stdin.read()
i=t.rfind(' n  |')
j=t.rfind(' passed ')
k=t.find(' n |') 
# print the last failure table (if any) and the totals
import re
m=list(re.finditer(r'^ *n +\| +name', t, re.M))
if m: print(t[m[-1].start():])
else: print(t[j:])
errs=[l for l in t.split('\n') if l.startswith('ERROR') or 'psql:' in l]
print('aborted/other error lines:', len(errs))
"
```

### A.5b Mutation files (applied by `run_tests.sh /tmp/cap4/mut/FILE`)

`mut/m01_drop_event_uid_unique.sql`

```sql
ALTER TABLE an.event DROP CONSTRAINT event_event_uid_occurred_at_key;
```

`mut/m02_drop_type_fk.sql`

```sql
ALTER TABLE an.event DROP CONSTRAINT event_event_type_fkey;
```

`mut/m03_dirty_do_nothing.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('an.load_stage()'::regprocedure); n text := replace(d, $a$ON CONFLICT (day) DO UPDATE SET marked_at = excluded.marked_at$a$, $b$ON CONFLICT (day) DO NOTHING$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m04_bound_inclusive.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('an.refresh_day(date)'::regprocedure); n text := replace(d, $a$e.occurred_at < v_to$a$, $b$e.occurred_at <= v_to$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m05_grant_all_dim_user.sql`

```sql
GRANT SELECT ON an.dim_user TO an_analyst;
```

`mut/m06_load_stage_unpinned.sql`

```sql
ALTER FUNCTION an.load_stage() RESET search_path;
```

`mut/m07_refresh_dirty_unpinned.sql`

```sql
ALTER FUNCTION an.refresh_dirty(int) RESET search_path;
```

`mut/m08_no_future_check.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('an.load_stage()'::regprocedure); n text := replace(d, $a$WHEN m.occurred_at > now() + interval '1 day' THEN 'future timestamp'$a$, $b$WHEN false THEN 'future timestamp'$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m09_drop_users_check.sql`

```sql
ALTER TABLE an.daily_metric DROP CONSTRAINT daily_metric_check;
```

`mut/m10_no_skip_locked.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('an.refresh_dirty(integer)'::regprocedure); n text := replace(d, $a$FOR UPDATE SKIP LOCKED$a$, $b$FOR UPDATE$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m11_grant_props.sql`

```sql
GRANT SELECT (props) ON an.event TO an_analyst;
```

`mut/m12_lower_bound_exclusive.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('an.refresh_day(date)'::regprocedure); n text := replace(d, $a$e.occurred_at >= v_from$a$, $b$e.occurred_at > v_from$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

### A.6 Concurrency experiments E1–E4

`07_concurrency.sh`

```bash
#!/bin/bash
# Needs schema an seeded and rolled up. Each session writes its own output file; results are counted afterwards.
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
cd /tmp/cap4
def() { $S -c "select pg_get_functiondef('$1'::regprocedure)" ; }
mutate() { # $1 signature, $2 old text, $3 new text
  $S -q -v ON_ERROR_STOP=1 <<SQL
DO \$m\$ DECLARE d text := pg_get_functiondef('$1'::regprocedure); n text := replace(d, \$a\$$2\$a\$, \$b\$$3\$b\$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END \$m\$;
SQL
}
restore() { $S -q -c "$(cat $1)" ; }

echo "== E1. two loaders call load_stage() at the same moment on 20,000 staged rows (new uuids)"
$S -q -c "INSERT INTO an.event_stage SELECT gen_random_uuid(), timestamptz '2024-02-10 00:00+00' + random() * interval '23 hours', 1 + floor(random() * 50000)::bigint, 'page_view', '{\"src\":\"e1\"}' FROM generate_series(1, 20000)"
B=$($S -c "select count(*) from an.event")
rm -rf e1; mkdir e1
for i in 1 2; do $S -c "SET ROLE an_ingest; SELECT 'moved/rejected/inserted/duplicates/days = ' || moved || '/' || rejected || '/' || inserted || '/' || duplicates || '/' || days_marked FROM an.load_stage()" > e1/$i 2>&1 & done; wait
cat e1/*
A=$($S -c "select count(*) from an.event"); echo "events added|$((A-B))   tagged e1|$($S -c "select count(*) from an.event where props->>'src'='e1'")   stage left|$($S -c 'select count(*) from an.event_stage')"
$S -c "select 'dirty days|'||coalesce(string_agg(day::text, ','), '') from an.rollup_dirty"
$S -q -c "select an.refresh_dirty(100)" >/dev/null

run_e2() {
  $S -q -c "TRUNCATE an.rollup_log; INSERT INTO an.rollup_dirty (day) SELECT d FROM generate_series(date '2024-05-01', date '2024-05-08', interval '1 day') d ON CONFLICT DO NOTHING"
  rm -rf e2; mkdir e2
  for i in 1 2 3 4; do $S -c "SET ROLE an_ingest; SELECT an.refresh_dirty(100)" > e2/$i 2>&1 & done; wait
  echo "days processed per session: $(for f in e2/*; do tr -d '\n' < $f; echo -n ' '; done)"
  echo "log rows|$($S -c 'select count(*) from an.rollup_log')   days logged more than once|$($S -c 'select count(*) from (select day from an.rollup_log group by 1 having count(*)>1) x')   dirty left|$($S -c 'select count(*) from an.rollup_dirty')"
}
echo "== E2. four sessions drain 8 dirty days with refresh_dirty (SKIP LOCKED)"
run_e2
$S -q -c "select an.refresh_dirty(100)" >/dev/null

echo "== E2b. same, with FOR UPDATE SKIP LOCKED mutated to FOR UPDATE (live, restored afterwards)"
def 'an.refresh_dirty(integer)' > /tmp/cap4/refresh_dirty_def.sql
H0=$($S -c "select md5(prosrc) from pg_proc where oid='an.refresh_dirty(integer)'::regprocedure")
mutate 'an.refresh_dirty(integer)' 'FOR UPDATE SKIP LOCKED' 'FOR UPDATE'
run_e2
restore /tmp/cap4/refresh_dirty_def.sql
H1=$($S -c "select md5(prosrc) from pg_proc where oid='an.refresh_dirty(integer)'::regprocedure"); [ "$H0" = "$H1" ] && echo "function restored (source md5 identical)" || echo "RESTORE MISMATCH"
$S -q -c "select an.refresh_dirty(100)" >/dev/null

e3() { # $1 label
  $S -q -c "TRUNCATE an.rollup_log; SELECT an.refresh_day(date '2024-09-10'); INSERT INTO an.rollup_dirty (day) VALUES (date '2024-09-10') ON CONFLICT DO NOTHING; INSERT INTO an.event_stage VALUES (gen_random_uuid(), timestamptz '2024-09-10 12:00:00+00', 1, 'page_view', '{\"src\":\"e3\"}')"
  rm -rf e3; mkdir e3
  ( $S -c "SET ROLE an_ingest; BEGIN; SELECT inserted FROM an.load_stage(); SELECT pg_sleep(3); COMMIT;" > e3/ingest 2>&1 ) &
  ( sleep 1; $S -c "SET ROLE an_ingest; SELECT an.refresh_dirty(10)" > e3/refresh 2>&1 ) &
  wait
  echo "$1: refresher processed $(tr -d '\n' < e3/refresh) day(s); dirty left $($S -c 'select count(*) from an.rollup_dirty'); stale rollup rows (verify_rollup) $($S -c 'select count(*) from an.verify_rollup()')"
  $S -q -c "select an.refresh_dirty(100)" >/dev/null
  echo "   after one more drain: stale rollup rows $($S -c 'select count(*) from an.verify_rollup()')"
}
echo "== E3. a refresher runs while a loader's transaction is open (loader holds for 3 s, refresher starts after 1 s)"
e3 "real load_stage (ON CONFLICT DO UPDATE)"
def 'an.load_stage()' > /tmp/cap4/load_stage_def.sql
G0=$($S -c "select md5(prosrc) from pg_proc where oid='an.load_stage()'::regprocedure")
mutate 'an.load_stage()' 'ON CONFLICT (day) DO UPDATE SET marked_at = excluded.marked_at' 'ON CONFLICT (day) DO NOTHING'
e3 "mutated load_stage (ON CONFLICT DO NOTHING)"
$S -q -c "select an.refresh_day(date '2024-09-10')"
restore /tmp/cap4/load_stage_def.sql
G1=$($S -c "select md5(prosrc) from pg_proc where oid='an.load_stage()'::regprocedure"); [ "$G0" = "$G1" ] && echo "function restored (source md5 identical)" || echo "RESTORE MISMATCH"

echo "== E4. stress: 3 loaders x 15 rounds (100 new + 20 repeated rows per round) and 2 refreshers x 40 rounds, all concurrent"
$S -q -c "TRUNCATE an.rollup_log"
cat > /tmp/cap4/e4_loader.sql <<'SQL'
SET ROLE an_ingest;
CREATE TEMP TABLE prev (event_uid uuid, occurred_at timestamptz, user_id bigint);
GRANT ALL ON prev TO PUBLIC;
DO $$
DECLARE i int; ok int := 0; dl int := 0; other int := 0; ins bigint := 0; dup bigint := 0; r record; last text;
BEGIN
  FOR i IN 1..15 LOOP
    BEGIN
      CREATE TEMP TABLE cur ON COMMIT DROP AS SELECT gen_random_uuid() AS event_uid, timestamptz '2024-06-01+00' + random() * interval '100 days' AS occurred_at, 1 + floor(random() * 50000)::bigint AS user_id FROM generate_series(1, 100);
      INSERT INTO an.event_stage SELECT event_uid, occurred_at, user_id, 'page_view', '{"src":"e4"}' FROM cur;
      INSERT INTO an.event_stage SELECT event_uid, occurred_at, user_id, 'page_view', '{"src":"e4"}' FROM prev;
      SELECT * INTO r FROM an.load_stage();
      ins := ins + r.inserted; dup := dup + r.duplicates; ok := ok + 1;
      DELETE FROM prev; INSERT INTO prev SELECT * FROM cur LIMIT 20;
    EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN OTHERS THEN other := other + 1; last := SQLSTATE || ' ' || SQLERRM;
    END;
    COMMIT;
  END LOOP;
  RAISE NOTICE 'loader ok=% deadlocks=% other=% inserted=% duplicates=% last_error=%', ok, dl, other, ins, dup, last;
END $$;
SQL
cat > /tmp/cap4/e4_refresher.sql <<'SQL'
SET ROLE an_ingest;
DO $$
DECLARE i int; n int := 0; dl int := 0; other int := 0; last text;
BEGIN
  FOR i IN 1..40 LOOP
    BEGIN n := n + an.refresh_dirty(3);
    EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN OTHERS THEN other := other + 1; last := SQLSTATE || ' ' || SQLERRM;
    END;
    COMMIT; PERFORM pg_sleep(0.05);
  END LOOP;
  RAISE NOTICE 'refresher days_refreshed=% deadlocks=% other=% last_error=%', n, dl, other, last;
END $$;
SQL
rm -rf e4; mkdir e4
for i in 1 2 3; do $S -f /tmp/cap4/e4_loader.sql > e4/loader$i 2>&1 & done
for i in 1 2; do $S -f /tmp/cap4/e4_refresher.sql > e4/refresher$i 2>&1 & done
wait
cat e4/* | grep -E "NOTICE|ERROR" | sed -E 's/^psql:[^ ]+ [0-9]+: //'
echo "tagged e4 events|$($S -c "select count(*) from an.event where props->>'src'='e4'")   dirty left before final drain|$($S -c 'select count(*) from an.rollup_dirty')"
$S -q -c "select an.refresh_dirty(1000)" >/dev/null
echo "after final drain: dirty $($S -c 'select count(*) from an.rollup_dirty'), verify_rollup rows $($S -c 'select count(*) from an.verify_rollup()'), rejects $($S -c 'select count(*) from an.event_reject')"
```

### A.7 Queries, pruning, indexes and the physical-order experiment

`09_queries.sql`

```sql
SET search_path = an, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\echo '=== sizes'
SELECT c.relname, pg_size_pretty(pg_total_relation_size(c.oid)) AS total, (SELECT count(*) FROM pg_class x WHERE false) AS _ FROM pg_class c JOIN pg_inherits i ON i.inhrelid = c.oid WHERE i.inhparent = 'event'::regclass ORDER BY c.relname;
SELECT 'event rows' AS what, count(*) FROM event UNION ALL SELECT 'daily_metric rows', count(*) FROM daily_metric UNION ALL SELECT 'dim_user rows', count(*) FROM dim_user;
SELECT 'indexes' AS what, (SELECT pg_size_pretty(sum(pg_relation_size(i.indexrelid))) FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid JOIN pg_inherits h ON h.inhrelid = t.oid WHERE h.inhparent = 'event'::regclass) AS partition_indexes_all, pg_size_pretty(pg_total_relation_size('daily_metric')) AS rollup;

\echo '=== Q1a daily page_view events and users for Nov 2024 FROM THE ROLLUP'
:E SELECT day, sum(events) AS events, sum(users) AS users FROM daily_metric WHERE event_type = 'page_view' AND day >= date '2024-11-01' AND day < date '2024-12-01' GROUP BY day ORDER BY day;
\echo '=== Q1b the same FROM THE FACTS'
:E SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day, count(*) AS events, count(DISTINCT user_id) AS users FROM event WHERE event_type = 'page_view' AND occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00' GROUP BY 1 ORDER BY 1;
\echo '=== Q1 check: both answers identical (rows only in one side)'
SELECT (SELECT count(*) FROM (SELECT day, sum(events)::bigint, sum(users)::bigint FROM daily_metric WHERE event_type = 'page_view' AND day >= date '2024-11-01' AND day < date '2024-12-01' GROUP BY day EXCEPT SELECT (occurred_at AT TIME ZONE 'UTC')::date, count(*), count(DISTINCT user_id) FROM event WHERE event_type = 'page_view' AND occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00' GROUP BY 1) a) AS only_rollup,
       (SELECT count(*) FROM (SELECT (occurred_at AT TIME ZONE 'UTC')::date, count(*), count(DISTINCT user_id) FROM event WHERE event_type = 'page_view' AND occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00' GROUP BY 1 EXCEPT SELECT day, sum(events)::bigint, sum(users)::bigint FROM daily_metric WHERE event_type = 'page_view' AND day >= date '2024-11-01' AND day < date '2024-12-01' GROUP BY day) b) AS only_facts;

\echo '=== Q2 rolling 7-day distinct users, each day of Nov 2024 (not computable from the rollup)'
:E SELECT d::date AS day, w.users FROM generate_series(date '2024-11-01', date '2024-11-30', interval '1 day') d
   CROSS JOIN LATERAL (SELECT count(DISTINCT user_id) AS users FROM event WHERE occurred_at >= (d - interval '6 days')::timestamp AT TIME ZONE 'UTC' AND occurred_at < (d + interval '1 day')::timestamp AT TIME ZONE 'UTC') w ORDER BY 1;

\echo '=== Q3 funnel signup -> activate -> purchase within 14 days of signup, by country (full year)'
:E WITH f AS (SELECT user_id, min(occurred_at) FILTER (WHERE event_type = 'signup') AS s, min(occurred_at) FILTER (WHERE event_type = 'activate') AS a, min(occurred_at) FILTER (WHERE event_type = 'purchase') AS p FROM event GROUP BY user_id)
   SELECT u.country, count(*) AS signed_up, count(*) FILTER (WHERE a >= s AND a < s + interval '14 days') AS activated,
          count(*) FILTER (WHERE a >= s AND a < s + interval '14 days' AND p > a AND p < s + interval '14 days') AS purchased
   FROM f JOIN dim_user u USING (user_id) WHERE s IS NOT NULL GROUP BY 1 ORDER BY 1;

\echo '=== Q4 retention: users who signed up in June 2024, distinct page_view users per week since signup (weeks 0-4)'
:E SELECT floor(extract(epoch FROM e.occurred_at - (u.signed_up::timestamp AT TIME ZONE 'UTC')) / 604800)::int AS week, count(DISTINCT e.user_id) AS users
   FROM dim_user u JOIN event e ON e.user_id = u.user_id AND e.event_type = 'page_view' AND e.occurred_at >= (u.signed_up::timestamp AT TIME ZONE 'UTC') AND e.occurred_at < ((u.signed_up + 35)::timestamp AT TIME ZONE 'UTC')
   WHERE u.signed_up >= date '2024-06-01' AND u.signed_up < date '2024-07-01' GROUP BY 1 ORDER BY 1;

\echo '=== Q5 sessions (30-minute gap) in Nov 2024'
:E WITH x AS (SELECT user_id, occurred_at, CASE WHEN lag(occurred_at) OVER w IS NULL OR occurred_at - lag(occurred_at) OVER w > interval '30 minutes' THEN 1 ELSE 0 END AS new_s
              FROM event WHERE occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00' WINDOW w AS (PARTITION BY user_id ORDER BY occurred_at)),
        y AS (SELECT user_id, occurred_at, sum(new_s) OVER (PARTITION BY user_id ORDER BY occurred_at) AS sid FROM x),
        s AS (SELECT user_id, sid, count(*) AS n, max(occurred_at) - min(occurred_at) AS len FROM y GROUP BY 1, 2)
   SELECT count(*) AS sessions, round(avg(n), 2) AS avg_events, max(n) AS max_events, count(*) FILTER (WHERE n > 17) AS merged_over_17, percentile_cont(0.5) WITHIN GROUP (ORDER BY len) AS median_len, max(len) AS max_len FROM s;

\echo '=== Q6 top 3 pages per country in Nov 2024'
:E SELECT country, page, views FROM (
     SELECT u.country, e.props ->> 'page' AS page, count(*) AS views, row_number() OVER (PARTITION BY u.country ORDER BY count(*) DESC, e.props ->> 'page') AS rn
     FROM event e JOIN dim_user u USING (user_id)
     WHERE e.event_type = 'page_view' AND e.occurred_at >= timestamptz '2024-11-01+00' AND e.occurred_at < timestamptz '2024-12-01+00' GROUP BY 1, 2) t WHERE rn <= 3 ORDER BY 1, rn;
```

`09b_more.sql`

```sql
SET search_path = an, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\echo '=== Q5 result (not a plan)'
WITH x AS (SELECT user_id, occurred_at, CASE WHEN lag(occurred_at) OVER w IS NULL OR occurred_at - lag(occurred_at) OVER w > interval '30 minutes' THEN 1 ELSE 0 END AS new_s
           FROM event WHERE occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00' WINDOW w AS (PARTITION BY user_id ORDER BY occurred_at)),
     y AS (SELECT user_id, occurred_at, sum(new_s) OVER (PARTITION BY user_id ORDER BY occurred_at) AS sid FROM x),
     s AS (SELECT user_id, sid, count(*) AS n, max(occurred_at) - min(occurred_at) AS len FROM y GROUP BY 1, 2)
SELECT count(*) AS sessions, round(avg(n), 2) AS avg_events, max(n) AS max_events, count(*) FILTER (WHERE n > 17) AS merged_over_17, percentile_cont(0.5) WITHIN GROUP (ORDER BY len) AS median_len, max(len) AS max_len FROM s;
\echo '=== Q3 result'
WITH f AS (SELECT user_id, min(occurred_at) FILTER (WHERE event_type = 'signup') AS s, min(occurred_at) FILTER (WHERE event_type = 'activate') AS a, min(occurred_at) FILTER (WHERE event_type = 'purchase') AS p FROM event GROUP BY user_id)
SELECT count(*) AS signed_up, count(*) FILTER (WHERE a >= s AND a < s + interval '14 days') AS activated, count(*) FILTER (WHERE a >= s AND a < s + interval '14 days' AND p > a AND p < s + interval '14 days') AS purchased FROM f WHERE s IS NOT NULL;

\echo '=== Q7a partition pruning: plain range predicate'
EXPLAIN (COSTS OFF) SELECT count(*) FROM event WHERE occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00';
\echo '=== Q7b predicate that wraps the partition key in a function'
EXPLAIN (COSTS OFF) SELECT count(*) FROM event WHERE date_trunc('month', occurred_at) = timestamptz '2024-11-01+00';
\echo '=== Q7c prepared statement, generic plan (runtime pruning)'
SET plan_cache_mode = force_generic_plan;
PREPARE q7(timestamptz, timestamptz) AS SELECT count(*) FROM event WHERE occurred_at >= $1 AND occurred_at < $2;
:E EXECUTE q7(timestamptz '2024-11-01+00', timestamptz '2024-12-01+00');
DEALLOCATE q7;
RESET plan_cache_mode;
\echo '=== Q7d a day in the default partition: does pruning still visit it?'
EXPLAIN (COSTS OFF) SELECT count(*) FROM event WHERE occurred_at >= timestamptz '2025-01-01+00' AND occurred_at < timestamptz '2025-01-02+00';

\echo '=== Q8 user timeline: last 50 events of user 777, with the (user_id, occurred_at) index'
:E SELECT occurred_at, event_type FROM event WHERE user_id = 777 ORDER BY occurred_at DESC LIMIT 50;
\echo '=== Q8b the same without the index (dropped inside a transaction that is rolled back)'
BEGIN;
DROP INDEX event_user_time;
:E SELECT occurred_at, event_type FROM event WHERE user_id = 777 ORDER BY occurred_at DESC LIMIT 50;
ROLLBACK;
\echo '=== index still there after rollback'
SELECT count(*) FROM pg_class WHERE relname = 'event_user_time';

\echo '=== Q9 count of one page, full year, WITHOUT a jsonb index'
:E SELECT count(*) FROM event WHERE props @> '{"page": "/p7"}';
CREATE INDEX event_props_gin ON event USING gin (props jsonb_path_ops);
SELECT pg_size_pretty(sum(pg_relation_size(c.oid))) AS gin_size_all_partitions FROM pg_class c JOIN pg_inherits i ON i.inhrelid = c.oid WHERE i.inhparent = 'event_props_gin'::regclass;
ANALYZE event;
\echo '=== Q9b the same WITH the GIN index'
:E SELECT count(*) FROM event WHERE props @> '{"page": "/p7"}';
\echo '=== Q9c one month, one page, WITH the GIN index'
:E SELECT count(*) FROM event WHERE props @> '{"page": "/p7"}' AND occurred_at >= timestamptz '2024-11-01+00' AND occurred_at < timestamptz '2024-12-01+00';
DROP INDEX event_props_gin;
ANALYZE event;

\echo '=== Q10 rebuilding the busiest day: the aggregate that refresh_day runs'
SELECT day AS busiest_day, sum(events) AS events FROM daily_metric GROUP BY day ORDER BY 2 DESC LIMIT 1 \gset
:E SELECT e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id) FROM event e LEFT JOIN dim_user u ON u.user_id = e.user_id WHERE e.occurred_at >= :'busiest_day'::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (:'busiest_day'::date + 1)::timestamp AT TIME ZONE 'UTC' GROUP BY 1, 2;
\echo '=== Q11 verify_rollup() over the whole table'
:E SELECT * FROM verify_rollup();
```

`09c_physical.sql`

```sql
SET search_path = an, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
SELECT day AS busiest_day FROM daily_metric GROUP BY day ORDER BY sum(events) DESC LIMIT 1 \gset
\echo '=== busiest day'
SELECT :'busiest_day' AS busiest_day;
\echo '=== P0 physical correlation of occurred_at in the December partition (seeded order)'
SELECT correlation FROM pg_stats WHERE schemaname = 'an' AND tablename = 'event_2024_12' AND attname = 'occurred_at';
\echo '=== P1 refresh aggregate with no index on occurred_at'
:E SELECT e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id) FROM event_2024_12 e LEFT JOIN dim_user u ON u.user_id = e.user_id WHERE e.occurred_at >= :'busiest_day'::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (:'busiest_day'::date + 1)::timestamp AT TIME ZONE 'UTC' GROUP BY 1, 2;
CREATE INDEX p_brin ON event_2024_12 USING brin (occurred_at);
CREATE INDEX p_btree ON event_2024_12 (occurred_at);
ANALYZE event_2024_12;
SELECT 'sizes' AS what, pg_size_pretty(pg_relation_size('p_brin')) AS brin, pg_size_pretty(pg_relation_size('p_btree')) AS btree, pg_size_pretty(pg_relation_size('event_2024_12')) AS heap;
\echo '=== P2 with BOTH indexes available, seeded (random) physical order'
:E SELECT e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id) FROM event_2024_12 e LEFT JOIN dim_user u ON u.user_id = e.user_id WHERE e.occurred_at >= :'busiest_day'::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (:'busiest_day'::date + 1)::timestamp AT TIME ZONE 'UTC' GROUP BY 1, 2;
\echo '=== P3 CLUSTER the partition by occurred_at (rewrites the partition, ACCESS EXCLUSIVE), then re-analyse'
CLUSTER event_2024_12 USING p_btree;
DROP INDEX p_brin;
CREATE INDEX p_brin ON event_2024_12 USING brin (occurred_at);
ANALYZE event_2024_12;
SELECT correlation FROM pg_stats WHERE schemaname = 'an' AND tablename = 'event_2024_12' AND attname = 'occurred_at';
SELECT 'sizes after' AS what, pg_size_pretty(pg_relation_size('p_brin')) AS brin, pg_size_pretty(pg_relation_size('p_btree')) AS btree, pg_size_pretty(pg_relation_size('event_2024_12')) AS heap;
\echo '=== P4 both indexes, clustered'
:E SELECT e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id) FROM event_2024_12 e LEFT JOIN dim_user u ON u.user_id = e.user_id WHERE e.occurred_at >= :'busiest_day'::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (:'busiest_day'::date + 1)::timestamp AT TIME ZONE 'UTC' GROUP BY 1, 2;
\echo '=== P5 only the BRIN index (btree dropped), clustered'
DROP INDEX p_btree;
:E SELECT e.event_type, coalesce(u.country, 'ZZ'), count(*), count(DISTINCT e.user_id) FROM event_2024_12 e LEFT JOIN dim_user u ON u.user_id = e.user_id WHERE e.occurred_at >= :'busiest_day'::timestamp AT TIME ZONE 'UTC' AND e.occurred_at < (:'busiest_day'::date + 1)::timestamp AT TIME ZONE 'UTC' GROUP BY 1, 2;
DROP INDEX p_brin;
SELECT 'experimental indexes left' AS what, count(*) FROM pg_class WHERE relname IN ('p_brin', 'p_btree');
```

### A.8 Migration demo

`10_migration.sql`

```sql
-- Migration demo (superuser). Run with ON_ERROR_STOP off: some statements are SUPPOSED to fail.
SET search_path = an, public;
SELECT count(*) AS facts_before FROM event \gset
\echo '--- 1. ADD COLUMN: nullable, and NOT NULL with a constant default (metadata only?)'
SELECT relfilenode AS fn0, pg_relation_size('event_2024_11') AS sz0 FROM pg_class WHERE relname = 'event_2024_11' \gset
ALTER TABLE event ADD COLUMN device text;
ALTER TABLE event ADD COLUMN platform text NOT NULL DEFAULT 'web';
SELECT relfilenode = :fn0 AS same_file, pg_relation_size('event_2024_11') = :sz0 AS same_size FROM pg_class WHERE relname = 'event_2024_11';
SELECT count(*) AS rows, count(*) FILTER (WHERE platform = 'web') AS web FROM event;
\echo '--- 1b. hazard: NOT NULL without a default on a populated table'
ALTER TABLE event ADD COLUMN broken text NOT NULL;
\echo '--- 1c. the loader still works after the change'
INSERT INTO event_stage VALUES (gen_random_uuid(), timestamptz '2024-10-10 10:00+00', 1, 'page_view', NULL);
SELECT moved, inserted, days_marked FROM load_stage();
SELECT refresh_dirty(5);
SELECT count(*) AS verify_rows FROM verify_rollup();

\echo '--- 2. a partition for 2025-01 while the default partition holds rows of that month'
SELECT count(*) AS default_rows, min(occurred_at) AS min_at, max(occurred_at) AS max_at FROM event_default;
CREATE TABLE event_2025_01 PARTITION OF event FOR VALUES FROM ('2025-01-01 00:00+00') TO ('2025-02-01 00:00+00');
\echo '--- 2b. the fix: detach the default, create the partition, move the rows, re-attach (one transaction)'
BEGIN;
ALTER TABLE event DETACH PARTITION event_default;
CREATE TABLE event_2025_01 PARTITION OF event FOR VALUES FROM ('2025-01-01 00:00+00') TO ('2025-02-01 00:00+00');
WITH moved AS (DELETE FROM event_default WHERE occurred_at >= timestamptz '2025-01-01 00:00+00' AND occurred_at < timestamptz '2025-02-01 00:00+00' RETURNING *)
INSERT INTO event (event_id, event_uid, occurred_at, ingested_at, user_id, event_type, props, device, platform) OVERRIDING SYSTEM VALUE
SELECT event_id, event_uid, occurred_at, ingested_at, user_id, event_type, props, device, platform FROM moved;
ALTER TABLE event ATTACH PARTITION event_default DEFAULT;
COMMIT;
SELECT (SELECT count(*) FROM event_2025_01) AS in_new_partition, (SELECT count(*) FROM event_default) AS left_in_default, (SELECT count(*) FROM event) - :facts_before AS facts_added_by_step_1c, (SELECT count(*) FROM verify_rollup()) AS verify_rows;
SELECT 'index on the new partition' AS what, count(*) FROM pg_indexes WHERE tablename = 'event_2025_01';

\echo '--- 3. CREATE INDEX CONCURRENTLY on the partitioned table itself'
CREATE INDEX CONCURRENTLY event_type_idx ON event (event_type);
\echo '--- 3b. the workaround: ON ONLY parent (invalid), concurrent builds per partition, attach'
CREATE INDEX event_type_idx ON ONLY event (event_type);
SELECT indisvalid AS parent_valid_before FROM pg_index WHERE indexrelid = 'event_type_idx'::regclass;
SELECT format('CREATE INDEX CONCURRENTLY %I ON %I (event_type)', c.relname || '_type_idx', c.relname) FROM pg_class c JOIN pg_inherits i ON i.inhrelid = c.oid WHERE i.inhparent = 'event'::regclass ORDER BY c.relname \gexec
SELECT format('ALTER INDEX event_type_idx ATTACH PARTITION %I', c.relname || '_type_idx') FROM pg_class c JOIN pg_inherits i ON i.inhrelid = c.oid WHERE i.inhparent = 'event'::regclass ORDER BY c.relname \gexec
SELECT indisvalid AS parent_valid_after FROM pg_index WHERE indexrelid = 'event_type_idx'::regclass;
DROP INDEX event_type_idx;

\echo '--- 4. retention: detach the oldest partition without blocking readers, then drop it'
SELECT count(*) AS jan_rows FROM event_2024_01 \gset
SELECT count(*) AS jan_rollup_rows FROM daily_metric WHERE day < date '2024-02-01' \gset
ALTER TABLE event DETACH PARTITION event_2024_01 CONCURRENTLY;
DROP TABLE event_2024_01;
SELECT (SELECT count(*) FROM event) AS facts_now, :jan_rows AS dropped, (SELECT count(*) FROM daily_metric WHERE day < date '2024-02-01') AS rollup_rows_kept, :jan_rollup_rows AS rollup_rows_before;
SELECT count(*) AS verify_rows_after_retention, count(DISTINCT day) AS distinct_days, min(day) AS first_day, max(day) AS last_day FROM verify_rollup();
```

`mig2b.sql`

```sql
SET search_path = an, public;
SELECT count(*) AS facts_before FROM event \gset
SELECT count(*) AS default_before FROM event_default \gset
BEGIN;
ALTER TABLE event DETACH PARTITION event_default;
CREATE TABLE event_2025_01 PARTITION OF event FOR VALUES FROM ('2025-01-01 00:00+00') TO ('2025-02-01 00:00+00');
WITH moved AS (DELETE FROM event_default WHERE occurred_at >= timestamptz '2025-01-01 00:00+00' AND occurred_at < timestamptz '2025-02-01 00:00+00' RETURNING *)
INSERT INTO event (event_id, event_uid, occurred_at, ingested_at, user_id, event_type, props, device, platform) OVERRIDING SYSTEM VALUE
SELECT event_id, event_uid, occurred_at, ingested_at, user_id, event_type, props, device, platform FROM moved;
ALTER TABLE event ATTACH PARTITION event_default DEFAULT;
COMMIT;
SELECT :default_before AS default_before, (SELECT count(*) FROM event_2025_01) AS in_new_partition, (SELECT count(*) FROM event_default) AS left_in_default, (SELECT count(*) FROM event) = :facts_before AS fact_count_unchanged;
SELECT 'indexes on the new partition' AS what, count(*) FROM pg_indexes WHERE tablename = 'event_2025_01';
SELECT 'type indexes left' AS what, count(*) FROM pg_class WHERE relname LIKE '%type_idx';
SELECT 'identity next value' AS what, (SELECT last_value FROM pg_sequences WHERE sequencename LIKE 'event_event_id_seq') AS last_value, (SELECT max(event_id) FROM event) AS max_event_id;
```

### A.9 Nightly audit and its mutations

`11_audit.sql`

```sql
-- Nightly audit: returns rows only when something is wrong or needs a human decision.
-- Usage: psql -v as_of="'2024-12-15'" -f 11_audit.sql   (as_of = the date the audit treats as "today")
SET search_path = an, public;
SELECT sec, detail FROM (
  SELECT 1 AS sec, 'rollup differs from facts: ' || day || ' ' || event_type || ' ' || country AS detail FROM verify_rollup()
  UNION ALL SELECT 2, 'dirty day stuck for over an hour: ' || day FROM rollup_dirty WHERE marked_at < now() - interval '1 hour'
  UNION ALL SELECT 3, 'day with facts but no rollup_done: ' || d FROM (SELECT DISTINCT (occurred_at AT TIME ZONE 'UTC')::date AS d FROM event) x WHERE NOT EXISTS (SELECT 1 FROM rollup_done r WHERE r.day = x.d)
  UNION ALL SELECT 4, 'rows in the default partition: ' || count(*) FROM event_default HAVING count(*) > 0
  UNION ALL SELECT 5, 'no partition named event_' || to_char(:as_of::date + interval '1 month', 'YYYY_MM') WHERE NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_inherits i ON i.inhrelid = c.oid WHERE i.inhparent = 'an.event'::regclass AND c.relname = 'event_' || to_char(:as_of::date + interval '1 month', 'YYYY_MM'))
  UNION ALL SELECT 6, 'rejected in the last 24 h: ' || reason || ' x' || count(*) FROM event_reject WHERE rejected_at > now() - interval '24 hours' GROUP BY reason
  UNION ALL SELECT 7, 'users in facts but not in dim_user: ' || count(DISTINCT user_id) FROM event e WHERE NOT EXISTS (SELECT 1 FROM dim_user u WHERE u.user_id = e.user_id) HAVING count(*) > 0
  UNION ALL SELECT 8, 'analyst can read ' || t || '.' || c FROM (VALUES ('dim_user', 'email'), ('event', 'props')) v(t, c) WHERE has_column_privilege('an_analyst', 'an.' || t, c, 'SELECT')
  UNION ALL SELECT 9, 'SECURITY DEFINER without a pinned search_path: ' || proname FROM pg_proc WHERE pronamespace = 'an'::regnamespace AND prosecdef AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(proconfig, '{}')) c WHERE c LIKE 'search_path=%')
  UNION ALL SELECT 10, 'PUBLIC can execute SECURITY DEFINER ' || proname FROM pg_proc WHERE pronamespace = 'an'::regnamespace AND prosecdef AND has_function_privilege('public', oid, 'EXECUTE')
  UNION ALL SELECT 12, 'not owned by an_owner: ' || c.relname FROM pg_class c WHERE c.relnamespace = 'an'::regnamespace AND c.relkind IN ('r', 'p', 'S', 'v', 'm') AND pg_get_userbyid(c.relowner) <> 'an_owner'
  UNION ALL SELECT 12, 'function not owned by an_owner: ' || proname FROM pg_proc WHERE pronamespace = 'an'::regnamespace AND pg_get_userbyid(proowner) <> 'an_owner'
  UNION ALL SELECT 11, 'write privilege for ' || grantee || ' on ' || table_name || ' (' || privilege_type || ')' FROM information_schema.role_table_grants WHERE table_schema = 'an' AND grantee <> 'an_owner' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE') AND NOT (grantee = 'an_ingest' AND table_name = 'event_stage')
) a ORDER BY sec, detail;
```

`audit_mut.sh`

```bash
#!/bin/bash
# prints, per run, the sections that reported and how many rows
cd /tmp/cap4
run() { # $1 label, $2 mutation SQL (may be empty)
  { echo "BEGIN;"; echo "$2"; echo "\\o /dev/null"; echo "SELECT 1;"; echo "\\o"; sed "s/^SET search_path = an, public;/SET search_path = an, public;/" 11_audit.sql | sed 's/^SELECT sec, detail FROM (/CREATE TEMP TABLE aud AS SELECT sec, detail FROM (/'; echo "SELECT sec, count(*) AS rows, min(left(detail, 70)) AS first_row FROM aud GROUP BY sec ORDER BY sec;"; echo "ROLLBACK;"; } > /tmp/cap4/aud_run.sql
  echo "== $1"
  psql -h /tmp -p 5433 -U postgres -X -At -v as_of="'2024-12-15'" -d meridian -f /tmp/cap4/aud_run.sql 2>&1 | grep -E "^[0-9]+\||ERROR" | cut -c1-150
}
run "baseline (no mutation)" ""
run "M1 daily_metric edited by hand" "UPDATE an.daily_metric SET events = events + 1, users = users WHERE (day, event_type, country) = (SELECT day, event_type, country FROM an.daily_metric WHERE day = date '2024-03-05' LIMIT 1);"
run "M2 dirty day stuck" "INSERT INTO an.rollup_dirty VALUES (date '2024-03-03', now() - interval '2 hours');"
run "M3 rollup_done row missing" "DELETE FROM an.rollup_done WHERE day = date '2024-03-04';"
run "M4 analyst granted email" "GRANT SELECT (email) ON an.dim_user TO an_analyst;"
run "M5 analyst granted props" "GRANT SELECT (props) ON an.event TO an_analyst;"
run "M6 refresh_day without a pinned search_path" "ALTER FUNCTION an.refresh_day(date) RESET search_path;"
run "M7 PUBLIC may execute refresh_day" "GRANT EXECUTE ON FUNCTION an.refresh_day(date) TO PUBLIC;"
run "M8 analyst may insert into daily_metric" "GRANT INSERT ON an.daily_metric TO an_analyst;"
run "M9 rejected rows today" "INSERT INTO an.event_reject (reason) VALUES ('unknown event type'), ('null field'), ('null field');"
run "M10 orphan user in facts" "INSERT INTO an.event (event_uid, occurred_at, user_id, event_type) VALUES (gen_random_uuid(), timestamptz '2024-06-01 00:00+00', 990001, 'page_view');"
run "M11 a table owned by another role" "ALTER TABLE an.rollup_log OWNER TO an_ingest;"
```
