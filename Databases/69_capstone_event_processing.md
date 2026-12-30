---
layout: default
title: "Lesson 69 — Capstone 5: Event Processing System"
---

# Lesson 69 — Capstone 5: Event Processing System

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 5 of 6
**Prerequisites:** [Lesson 29](29_functions_procedures_triggers.md) (functions, `SECURITY DEFINER`), [Lesson 35](35_explain_and_cost_model.md) (reading plans), [Lesson 38](38_transactions_acid.md) and [Lesson 39](39_transaction_design.md) (transactions), [Lesson 40](40_anomalies_isolation_levels.md) (isolation), [Lesson 41](41_mvcc_internals.md) (MVCC, dead tuples), [Lesson 42](42_locking_deadlocks.md) (locks, `SKIP LOCKED`), [Lesson 43](43_optimistic_pessimistic_patterns.md) (queue and locking patterns), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (`LISTEN`/`NOTIFY`), [Lesson 48](48_roles_privileges_rls.md) and [Lesson 49](49_injection_secure_functions_encryption.md) (privileges), [Lesson 50](50_connections_pooling_monitoring.md) (pooling), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 54](54_cqrs_events_outbox_cdc.md) (outbox), [Lesson 64](64_reconciliation_state_reconstruction.md) (reconciliation), [Lesson 67](67_capstone_financial_system.md) and [Lesson 68](68_capstone_analytics.md) (the earlier capstones' method).
**Next:** Lesson 70 — Capstone 6: Production Backend (see [roadmap](00_roadmap.md)).

**Scope:** an event-processing system **inside PostgreSQL**: a **transactional outbox** written in the same transaction as the business change, a **relay** that publishes events and fans them out to consumers as **jobs**, **workers** that claim jobs with `FOR UPDATE SKIP LOCKED` under a **lease**, **retries with backoff** and a **dead-letter** state, **per-aggregate ordering**, **effects applied once** although delivery is at-least-once, and the operations around it (retention, bloat, a nightly audit, a migration that adds a state and a subscriber). The earlier capstones were about writes that must never be wrong and reads that must stay cheap; this one is about **work that must happen at least once, take effect exactly once, and stay in order** while workers crash, retry and race.

**How to use this capstone.** Sections 1–13 are a tested reference design that states where it is weak. Section 14 contains open problems with acceptance criteria and **no worked solutions**; those are the real capstone work.

**About the outputs:** everything ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 60 of 60 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, `trust` authentication, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The cluster was found stopped at the start of this lesson and restarted with its start script. Meridian was intact (200,000 orders).
- **Side effects, all removed.** A schema `ev` and four `NOLOGIN` roles: `ev_owner`, `ev_producer`, `ev_worker`, `ev_ops`. No extension was installed. At the end I dropped the schema `CASCADE` and the roles and checked: no `ev` schema, no `ev_*` role, no leftover role settings, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, Meridian still **200,000** orders with `sum(total)` **50,992,320.00**, `wal_level = replica`, `session_replication_role = origin`, no other sessions, only schema `public`.
- **The schema was installed three times, and numbers belong to different states.**
  1. The first install ran the suite, the mutations and the first concurrency experiments. The plan experiments then exposed a **design flaw** (section 5) and I changed the code **in place**.
  2. I reran the concurrency experiments on that modified schema (**E1–E5 below come from this run**). Its state contained rows committed by earlier experiments and a 60,000-job backlog from the plan experiments, so E3 drained **30,934** jobs instead of the few hundred its customers own, and its E4 reaper counts include four leftover leases (explained in 7.2).
  3. The suite then **aborted** on that schema (81 error lines), because it assumes an empty queue and a 60,000-job backlog sat in front of its fixtures. I dropped the schema and rebuilt it from the final scripts and the seed: **all plan, maintenance, audit and migration numbers and the final suite and mutation results come from the rebuilt schema** (300,000 events, 600,000 done jobs). A last rebuild applied only the structural migration steps (section 10) and reran the suite.
- **Seed and settings.** The seed runs as superuser with direct inserts (jobs are inserted already `done`, markers directly), then `VACUUM (ANALYZE)`. Plan sessions used `max_parallel_workers_per_gather = 0` and `jit = off`. I ran `VACUUM`, `VACUUM (ANALYZE)` and `ANALYZE` several times; the plan experiments dropped indexes **inside rolled-back transactions** and created one inside a rolled-back transaction. The **backlog** for the plans was created by direct inserts as superuser (30,000 events on random customers) and then published by the real relay.
- **Mutants were applied live** to functions in the concurrency experiments and restored; I compared the `md5` of the function source before and after (identical). The concurrency experiments **commit** rows; nothing about them is rolled back.
- **Wrong or weak things that I found and kept visible:**
  - **A design flaw found by plans, not by tests.** `claim()` first ordered its candidates by `id`, while the partial index is on `(consumer, run_at, id)`. All 60 tests passed. With a deep queue the planner scanned the primary key and filtered **605,348** rows (**20,310** buffers for ten candidates). With `ORDER BY run_at, id` the same query cost **219**, and with a narrower ordering index **58** (section 5). Two more indexes changed for the same reason (section 6). The full index `job_agg` (35 MB) became the partial `job_open`.
  - **Test flaws.** The first suite run had **6 failures**: four tests (Q06, Q14, Q17, Q23) called a volatile function and checked its effects **in the same statement**, which the statement snapshot cannot see (I fixed them with `\gset`); two (I01, I03) ran after the purge test, which deletes the jobs they verify (I moved the purge tests to the end and added Q25 as a known weakness). The first mutation run **aborted** (multi-row `\gset` after mutant m01; fixed with `ORDER BY ... LIMIT 1`). After the migration test C02 failed because it used `'paused'` as its "unknown state", which the migration made legal; I changed the test, and the m01 text, which no longer matched the migrated function.
  - **Experiment-script bugs.** My first output parser garbled the sums (I fixed it and **reran everything**); E2b first ran serially because one relay did all the work with batch 50 (rerun with batch 5); E5 first showed **0** notifications with `psql -c` and two with `-f` (see 7.2); the first E4 run was contaminated by leftover leases of a previous run (reaper requeued 4, worker 2 claimed 9), so I waited, reaped, drained and reran on fresh customers.
  - **Audit finding.** When a table the audit reads is owned by the superuser, the audit fails with `42501` instead of returning a row (section 17).
  - **Not tested:** a real login and a pooler, a killed worker process, a crash of the server, replicas, `statement_timeout`, and all timings.
- **Synthetic data.** `setseed(0.69)`. The seed correlates its random customer with the outer row (`+ s.n*0`), because an uncorrelated subquery is evaluated once and would put every row on the same customer (the bug of Lesson 68).
- **No timings.** Costs are **buffer counts** (`hit + read` of the top plan node, planning excluded) and plan shapes. Whether a block is a "read" or a "hit" depends on the cache state.

---

## 0. Retrieval warm-up

1. In Lesson 54, why is the outbox row written in the **same transaction** as the business change?
2. In Lesson 42, what does `FOR UPDATE SKIP LOCKED` do when the first row it reaches is locked by another session?
3. In Lesson 41, what happens to the old version of a row you `UPDATE`, and when can the space be reused?
4. In Lesson 47, what does `NOTIFY` deliver, and what happens to a notification if nobody is listening?
5. Predict: two workers claim jobs at the same time. Worker A claims the first job of a customer; worker B asks for work a moment later. Can B receive the **second** job of that customer? (Answer in 7.1.)

---

## 1. Requirements

### 1.1 Functional

1. **Place an order** and record the event **atomically**: no order without its event, no event without its order.
2. **Publish** events to the consumers that subscribed to their kind. Two consumers exist: a **projector** (maintains per-customer totals) and a **mailer** (writes one `mail_log` row per event).
3. **Deliver at least once.** A job may be handed out more than once (a worker crashed, a lease expired).
4. **Apply each effect exactly once** inside the database, whatever the number of deliveries.
5. **Keep order per aggregate** (here: per customer). Events of different customers may be processed in any order.
6. **Retry with backoff**, then **dead-letter** a job after `max_attempts`; a dead job must not block its customer for ever.
7. **Recover from crashed workers** with leases: an expired lease returns the job to the queue and **fences out** the old worker.
8. **Retire** finished jobs without forgetting that their effect was applied.
9. **Audit** the whole system nightly and report only what is wrong.

### 1.2 Non-functional

- No lost event, no duplicate effect, no reordering within a customer (each tested, including with mutants).
- Workers never wait for each other (`SKIP LOCKED`); the cost of one claim stays small as the job table grows (measured in buffers, section 5).
- Least privilege: the producer cannot read orders, the worker cannot read or write tables directly, ops cannot change jobs.
- Operations are part of the design: bloat, retention, migration, audit.

### 1.3 Assumptions and exclusions

- A single PostgreSQL primary; READ COMMITTED everywhere (the default; the reasoning is in 7.1).
- The "effects" are rows in the **same database** (`customer_total`, `mail_log`). That is what lets the effect, its marker and the acknowledgement share one transaction. **An effect outside the database (an SMTP server, an HTTP call) cannot be made exactly-once this way**; that is task 2 of section 14.
- Not covered: priorities and rate limits (a `priority` column is added by the migration but not used), multiple queues per consumer, partitioning of the job table, a pooler, and multi-region.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
  customer ||--o{ orders : places
  customer ||--o{ outbox : "aggregate_id"
  outbox ||--o{ job : "one per consumer"
  outbox ||--o{ handled : "effect marker"
  job ||--o{ job_log : "attempts"
  customer ||--o| customer_total : "projection"
  outbox ||--o| mail_log : "mailer effect"
  subscription }o--o{ job : "consumer, kind"
  customer { bigint id PK
    int next_seq }
  outbox { bigint id PK
    bigint aggregate_id
    int agg_seq
    timestamptz published_at }
  job { bigint id PK
    text consumer
    text state
    bigint lease_token }
  handled { text consumer PK
    bigint outbox_id PK }
```

### 2.2 Design decisions

| Decision | Why | Cost |
|---|---|---|
| `outbox` row written by `place_order()` in the order's transaction | atomic business change and event ([Lesson 54](54_cqrs_events_outbox_cdc.md)) | the outbox grows; it needs retention |
| `customer.next_seq` and `UNIQUE (aggregate_id, agg_seq)` | a per-aggregate **sequence** that follows commit order, because the `UPDATE` that allocates it locks the customer row until commit | orders of the **same** customer serialize (the price of ordering) |
| separate `job` table, one row per `(consumer, event)` | each consumer has its own state, retries and dead letters | write amplification: one event becomes N jobs |
| `handled (consumer, outbox_id)` as the **effect marker** | idempotency memory that **outlives** the job (Q26) | grows without bound unless retired deliberately |
| `lease_until` + `lease_token` on the job | crash recovery and **fencing** of a zombie worker | a lease too short duplicates work, too long delays recovery |
| `state` in `ready/running/done/dead` with two cross-column `CHECK`s | the job states cannot be inconsistent (`running` iff leased; closed iff `finished_at`) | the checks must change with the states (section 10) |
| consumers by `subscription (consumer, kind)` | a new consumer is a row plus a backfill | the relay reads the table on every batch |
| `job_log` | an audit trail of attempts that the tests and experiments verify | a write per attempt |

### 2.3 Grain

- `outbox`: **one domain event**, identified by `(aggregate_id, agg_seq)`.
- `job`: **one delivery obligation** `(consumer, outbox_id)`; attempts are columns, not rows.
- `handled`: the same grain as `job`, but **kept after the job is gone**. That is why it is a separate table and not a state of the job.
- `customer_total`: one row per customer, **derived**; it is correct only if each event's effect is applied exactly once.

---

## 3. Schema design and constraints

The DDL is **Appendix A.1** (roles in `00_roles.sql`). Every object is created by `ev_owner` (`CREATE SCHEMA ev AUTHORIZATION ev_owner` and `SET ROLE ev_owner`), so ownership is right from the start. What each mechanism stops, and the test that proves it:

| Mechanism | Stops | Test |
|---|---|---|
| `CHECK (amount > 0)` on `orders` | a non-positive order (`23514`) | C01 |
| `CHECK (state IN (...))` on `job` | an invented state (`23514`) | C02 |
| `job_lease_iff_running` | a running job without a lease, or a leased job that is not running | C03 |
| `job_finished_iff_closed` | a done or dead job without `finished_at` | C04 |
| `UNIQUE (consumer, outbox_id)` on `job` | two jobs for the same obligation (`23505`) | C05 |
| `UNIQUE (aggregate_id, agg_seq)` on `outbox` | two events with the same sequence | C06 |
| primary key of `handled` | a second marker for the same effect | C07 |
| `place_order()` validation (`EV010`, `EV012`) | a zero amount, a third decimal, an unknown customer | P04–P06 |
| `FOREIGN KEY` on `outbox`, `job` and `customer_total` | orphans | covered by the keys |

**What no declarative constraint expresses**, and so lives in functions and in the audit: "no job overtakes an earlier job of its aggregate", "the effect was applied once", "the projection equals the markers", "no lease is overdue", "no event was lost between outbox and jobs", "function search paths are pinned". The audit (section 17) carries them.

---

## 4. SQL implementation

All functions are `SECURITY DEFINER` with `SET search_path = ev, pg_temp`, except `apply_effect` (pinned path, not a definer). Full source: **Appendix A.2**. The essential statements:

**Producer.** The `UPDATE` both allocates the sequence and **locks the customer row**:

```sql
UPDATE customer SET next_seq = next_seq + 1 WHERE id = p_customer RETURNING next_seq - 1 INTO v_seq;
INSERT INTO orders (customer_id, amount) VALUES (p_customer, p_amount) RETURNING id INTO v_id;
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) VALUES (p_customer, v_seq, 'order_placed', jsonb_build_object('order_id', v_id, 'amount', p_amount));
PERFORM pg_notify('ev_outbox', '');
```

**Relay** (`publish`): only the **head** of each aggregate (its earliest unpublished event) is released, rows are locked with `SKIP LOCKED`, and the fan-out is idempotent:

```sql
SELECT o.id FROM outbox o
WHERE o.published_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq)
ORDER BY o.id LIMIT p_batch FOR UPDATE SKIP LOCKED
-- then: UPDATE ... SET published_at = now(); INSERT INTO job ... ON CONFLICT (consumer, outbox_id) DO NOTHING
```

A relay run therefore publishes **one event per customer at most**; a customer with three pending events needs three runs (R01: 2, then 1, then 1, then 0).

**Claim** (final version): a job is claimable only if no earlier job of its aggregate is still `ready` or `running`:

```sql
UPDATE job j SET state = 'running', attempts = j.attempts + 1, locked_by = p_worker,
       lease_until = now() + p_lease, lease_token = j.lease_token + 1
WHERE j.id IN (
  SELECT c.id FROM job c
  WHERE c.consumer = p_consumer AND c.state = 'ready' AND c.run_at <= now()
    AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id
                    AND e.state IN ('ready', 'running') AND e.agg_seq < c.agg_seq)
  ORDER BY c.run_at, c.id LIMIT p_n FOR UPDATE SKIP LOCKED)
RETURNING j.id, j.outbox_id, j.aggregate_id, j.agg_seq, j.kind, j.payload, j.lease_token, j.attempts
```

**Process**: effect, marker and acknowledgement in **one transaction**; stale or expired claims are refused:

```sql
SELECT * INTO j FROM job WHERE id = p_job FOR UPDATE;
IF NOT FOUND OR j.state <> 'running' OR j.lease_token <> p_token OR j.locked_by IS DISTINCT FROM p_worker THEN RETURN 'stale'; END IF;
IF j.lease_until < now() THEN RETURN 'expired'; END IF;
INSERT INTO handled (consumer, outbox_id) VALUES (j.consumer, j.outbox_id) ON CONFLICT DO NOTHING;
-- if a row was inserted: apply_effect(j); then UPDATE job SET state = 'done', ...; log 'done' or 'duplicate'
```

**Failure and recovery.** `nack` returns the job to `ready` with `run_at = now() + least(base * 2^(attempts-1), 5 minutes)` or marks it `dead` when `attempts >= max_attempts`; `requeue_expired` (the reaper) returns jobs with an expired lease to `ready` (or `dead` after the last attempt). `purge_done(before, limit)` deletes old done jobs in batches. `queue_stats()` and `projection_drift()` are read-only checks.

---

## 5. Complex queries and how they behaved

All plans: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)` with `max_parallel_workers_per_gather = 0` and `jit = off`. **Buffers = `hit + read` of the top node.** Script: **Appendix A.7** (`09_queries.sql`, `09b_fix.sql`, `09c_fix2.sql`).

**Final design, rebuilt schema (300,000 events, 600,000 done jobs; after the backlog: 30,000 unpublished events, then 30,000 ready jobs per consumer):**

| # | Query | Buffers | Plan shape |
|---|---|---|---|
| P1a | claim candidates, **empty** queue | 3 | `job_ready`; the ordering probe never executed |
| P1b | claim candidates, **30,000 ready**, limit 10 | **44** | `job_ready` + 10 probes of `job_open` |
| P1c | the same **without `job_ready`** (dropped in a rolled-back transaction) | 3,090 | the planner **used `job_open` instead**: bitmap scans of 30,000 + 30,000 rows and a sort |
| P1d | the same **without `job_open`** | 15,590 | a **seq scan** of `job` (630,000 rows filtered) inside the probe |
| P2a | relay head selection, 30,000 unpublished | 571 | `outbox_unpublished_id`, then 187 probes of `outbox_unpublished` |
| P2b | the same **without `outbox_unpublished`** | 3,690 | probes fall back to the unique index `(aggregate_id, agg_seq)` and filter |
| P3 | `queue_stats()` (full aggregate), 660,000 jobs | 15,576 | seq scan; it **reads the whole table** |
| P4 | the reaper's select over running jobs | 48 | `job_running` |
| P5 | `projection_drift()` over everything | 21,962 | plus temporary files (4,569 blocks read, 4,731 written) |

**The first design, measured in a different state (665,360 job rows, about 30,000 ready per consumer; this is the flaw of the "About the outputs" list):**

| Query | Buffers | Plan shape |
|---|---|---|
| claim candidates with `ORDER BY c.id` (index `job_ready` is on `(consumer, run_at, id)`) | **20,310** | `job_pkey` scanned in id order, **605,348 rows removed by the filter** |
| the same without `job_ready` | 20,310 | no change: the index was never used |
| the same without the full ordering index `job_agg` | 35,905 | seq scan inside the probe |
| the **fix**, `ORDER BY c.run_at, c.id` | **219** | `job_ready`; 10 probes of `job_agg` that read the whole history of each customer |
| the fix plus the partial `job_open` | **58** | `job_ready` + `job_open` |
| relay head selection, 30,000 unpublished, indexes `outbox_unpublished` only | 8,749 (14,776 without it) | the primary key scanned, **302,680 rows removed** |
| relay head selection, 5,000 unpublished, same indexes | 32,098 | primary key again |
| the same with `outbox_unpublished_id` (partial index on `(id)`) | **330** | the partial index in id order |

**What the plans taught, and the tests did not:** the suite proved that `claim` returns the right jobs; it said nothing about **how it finds them**. A query whose `ORDER BY` does not match the index order has a cost that grows with the **table** instead of with the **queue**. Two different symptoms made the same point: a correct query can be 350 times more expensive than needed (20,310 against 58), and **removing an index did not hurt** when another index could stand in for it (P1c), while removing the other one did (P1d). Always check which index a plan actually uses before you conclude that an index is useful.

**The verification query is not cheap (P5).** `projection_drift()` aggregates the whole outbox joined to the whole job table and spills to temporary files. That is acceptable for a nightly check and wrong for a dashboard.

---

## 6. Indexing strategy

| Index | Serves | Why that shape |
|---|---|---|
| `job_pkey` (13 MB) | row identity, `process` by id | |
| `job_consumer_outbox_id_key` (21 MB) | idempotent fan-out (`ON CONFLICT`), backfill | the uniqueness **is** the idempotency |
| `job_ready (consumer, run_at, id) WHERE state = 'ready'` | the claim's candidate scan, in the claim's own order | partial: the history of done jobs is not in it |
| `job_running (lease_until) WHERE state = 'running'` | the reaper | tiny, because few jobs run at once |
| `job_open (consumer, aggregate_id, agg_seq) WHERE state IN ('ready','running')` | the **ordering probe** of the claim | partial: replaces a 35 MB full index with a few kB |
| `outbox_unpublished_id (id) WHERE published_at IS NULL` | the relay's head selection | partial; **16 kB** while nothing is pending |
| `outbox_unpublished (aggregate_id, agg_seq) WHERE published_at IS NULL` | the relay's "is there an earlier unpublished event" probe | |
| `outbox (aggregate_id, agg_seq)` unique, `outbox_pkey` | order and identity | 11 MB and 6.6 MB at 300,000 events |

Rules that came out of the experiments:

1. **Partial indexes keep a queue's indexes small,** because the part that grows (finished work) is not in them: with the queue empty, `job_ready`, `job_running` and `job_open` were **16 kB each** on a 600,000-row table.
2. A partial index is used only if the query's predicate **implies** the index predicate. After the migration (section 10) the index predicate and the claim's `IN (...)` list had to be changed **together**.
3. **Partial indexes that mention `state` make every state change a non-HOT update** (section 9): the price of the previous rule.
4. Order the index like the **query's `ORDER BY`**, not only like its `WHERE` (section 5).

---

## 7. Transaction design and concurrency

### 7.1 Design

Everything runs in **READ COMMITTED** (the default). The design does not need a snapshot that spans statements; it needs **row locks, unique constraints and one-transaction atomicity**:

| Step | Mechanism | What it guarantees |
|---|---|---|
| `place_order` | `UPDATE customer ... RETURNING` locks the customer row until commit; order, outbox row and sequence share the transaction | event iff order; per-customer sequence follows **commit** order (E1) |
| `UNIQUE (aggregate_id, agg_seq)` | backstop | a race that slipped past the lock becomes an **error**, not a silent duplicate (E1b) |
| `publish` | only the head of each aggregate; `FOR UPDATE SKIP LOCKED`; `ON CONFLICT DO NOTHING` on the fan-out | relays never wait, never publish an event ahead of an earlier one, never create a duplicate job (E2) |
| `claim` | `SKIP LOCKED` plus "no earlier ready/running job of this aggregate" | workers never wait; a customer's jobs are handed out **one at a time, in order** (E3) |
| `process` | `FOR UPDATE` on the job, token and worker check, lease check, marker insert, effect, acknowledgement in **one** transaction | the effect happens iff the acknowledgement commits; a zombie is **fenced out** (E4) |
| `nack`, reaper | token check; `SKIP LOCKED` | retries and recovery do not interfere with a live worker |

**Warm-up question 5.** No: worker B cannot receive the second job of that customer while the first is `ready` or `running` (tests Q01 and Q03; E3 found **0** order violations). The price is **head-of-line blocking**: a poison first job blocks its customer until it succeeds or dies (Q15, Q18).

**Why READ COMMITTED is enough for the ordering probe.** `claim`'s `NOT EXISTS` reads job states with the statement snapshot while other workers change them. The only transition that **unblocks** a customer's next job is `ready/running → done/dead`, and a stale snapshot sees the job as still blocking: the worker is **conservative** (it claims later), never wrong. The reverse (seeing a job as done that is not) cannot happen, because a snapshot only sees committed states. This is a reasoning argument supported by E3 and by mutant m01; it is not a proof.

**No deadlocks by construction, observed to be 0.** Each call holds one customer's rows or one job at a time; `claim` never waits (`SKIP LOCKED`). Where a wait is possible (two relays inserting the same job key) it ends when the first transaction commits.

### 7.2 Real concurrent sessions [16.15]

Script: **Appendix A.6** (`07_concurrency.sh`). Final run, on the in-place-modified schema (see "About the outputs"). A "session" is one `psql` process.

| Exp | What ran | Result |
|---|---|---|
| **E1** | 16 sessions × 25 `place_order` on 4 hot customers (11–14) | **ok = 400**, 0 unique violations, 0 deadlocks, 0 other; per-customer sequence check over the 4 customers' **1,250** events (accumulated over two runs): **0** gaps or duplicates |
| **E1b** | mutant **m07**: `place_order` reads `next_seq` **without locking**, customers 15–18 | ok = 123, **277 unique violations**, 0 deadlocks; the **461** events that were written had 0 gaps or duplicates. The **backstop constraint turned the race into errors**, not into corruption. Function restored (`md5` identical). The 60-test suite **passes** with this mutant |
| **E2** | 4 relays publish everything unpublished for customers 11–18 (batch 5) | published 439 / 7 / 0 / 77; **0** unpublished left; **0** events without exactly one job per consumer; job-id order inverted against `agg_seq`: **0** |
| **E2b** | mutant **m03**: `publish` without the head clause, 4 relays, batch 5, 400 fresh events on customers 25–28 | published 205 / 55 / 60 / 80; **41 inversions** of job-id order against `agg_seq`; restored |
| **E3** | 8 worker sessions drain the **projector** queue with the real `claim` and `process` | **30,934 done**; 0 duplicates, 0 stale, 0 deadlocks, 0 other; 0 jobs not done; 0 jobs with more than one `done`/`duplicate` log; **0** per-aggregate order violations in the processing log; `projection_drift` empty |
| **E3b** | mutant **m01**: `claim` without the ordering clause; 400 fresh events (customers 35–38) published by the real relay, 8 workers | 400 done; **703 order violations**; `projection_drift` is **empty** afterwards, because a **sum is commutative**: ordering matters only to consumers that are not |
| **E3c** | 8 workers drain the **mailer** queue | **31,315 done**; 0 duplicates; `mail_log` has **333,991** rows = the number of done mailer jobs; drift empty |
| **E4** | lease expiry and a zombie (real timing; 2 s lease; customers 53–57) | see below |
| **E5** | one session `LISTEN`s on `ev_outbox` and `ev_jobs`; one producer call, one relay call | the listener received **2** notifications, one per channel |

**E4 in order.** Worker W1 claims 1 mailer job with a 2-second lease and exits without acknowledging (token 1). The reaper, run immediately, requeues **4** jobs: they are **not** W1's; they were four mailer jobs left `running` with expired leases by earlier E4 attempts (this is the contamination described in the disclosures). After the lease expires W1's acknowledgement returns **`expired`** (the lease has run out but nobody has requeued it); the reaper then requeues **1** (W1's job); worker W2 claims **5** (that one plus the four leftovers) and acknowledges only W1's job. Then the zombie W1 acknowledges with its **old** token: **`stale`**; W2 with the new token: **`done`**. The job ends `state = done, attempts = 2, lease_token = 2`, and `mail_log` has **1** row for that event.

**E5 detail.** The same producer-and-relay run executed with `psql -c "stmt; stmt"` produced **0** notifications at the listener, and with `psql -f` (separate statements) it produced **2**. I did **not** isolate the cause (a multi-statement `-c` string runs as one implicit transaction, and notifications are delivered at commit, which may be part of it; that is a hypothesis, not a measurement). The practical rule: **verify wake-ups with the same client path your workers use**, and keep the polling fallback (section 12).

**What these experiments prove and do not.** E1b, E2b and E3b show that the **backstop** and **ordering clauses** matter, and that the experiments can see the failure when it is present. E3's zero is evidence over the runs that happened, not a proof: it ran with at most 16 sessions, one server, no crash.

### 7.3 What was not tested

- A worker **killed** in the middle of `process` (the transaction would roll back; the lease would then expire). I tested expiry by simply not acknowledging.
- A **server crash** or failover, replicas, logical decoding of the outbox.
- A connection **pooler** in transaction mode with `LISTEN`.
- `SERIALIZABLE` and `REPEATABLE READ` (the design does not use them).
- Clock behaviour: all lease arithmetic uses the **database** clock; a workers' clock never enters it.
- More than 16 sessions, and long-running transactions holding back `VACUUM`.

---

## 8. Security

| Role | Can | Cannot (test) |
|---|---|---|
| `ev_producer` | `EXECUTE place_order` (S01) | read `orders` (S02); publish (S03) |
| `ev_worker` | `EXECUTE publish, claim, process, nack, requeue_expired` (S04) | place orders (S05); **read the job table directly** (S06); purge (S07) |
| `ev_ops` | `SELECT` on every table; `EXECUTE queue_stats, projection_drift, purge_done, audit` (S08) | claim (S09); update jobs (S10) |
| `ev_owner` | owns every object; no login | |

- **Functions are the API.** No role but the owner has any table write privilege. `PUBLIC` is revoked on every function; the audit's A9 checks it.
- **`SECURITY DEFINER` functions pin `search_path = ev, pg_temp`.** Mutant **m10** (claim with the pin removed) failed **X01** with `42P01` when the caller's path lacked `ev`: without the pin the function depends on the caller. The real risk of an unpinned definer (a hostile object earlier in the path, [Lesson 49](49_injection_secure_functions_encryption.md)) was **not attacked** here.
- **Mutant m09** (`GRANT SELECT ON job TO ev_worker`) failed S06.
- **Ownership.** Objects are created as `ev_owner`; the migration also runs as `ev_owner` (section 10). When a table was owned by the superuser, the audit's A11 reported it (section 17).
- **Payload exposure.** `ev_ops` reads every payload. Here a payload holds an order id and an amount; if payloads carried personal data this grant would need a view that hides it.
- **`NOTIFY` carries no data** (empty payload): channel names are global to the database and, as far as I know, any role can `LISTEN` on them [PG docs; check the page for your version, **not tested**], so a payload would be readable by everyone who listens.
- **`purge_done` is a destructive definer function** granted to `ev_ops`; that is a decision, listed in section 13.

---

## 9. Performance analysis

Plans and buffer counts are in section 5. **Maintenance** (script **Appendix A.8**, `10_maint.sql`; rebuilt schema; one session; **no concurrency**, so these numbers say nothing about contention):

| Step | Observation [16.15] |
|---|---|
| Drain 60,000 ready jobs (30,000 per consumer) with `claim` (200 per call) and `process` | `n_tup_upd` = **120,000** (two updates per job) and `n_tup_hot_upd` = **0**; heap **122 MB → 144 MB**; `job_ready` 3,616 kB, `job_open` 4,896 kB |
| `pgstattuple` right after the drain | `dead_tuple_count` **0**, `free_percent` 15.6; `n_dead_tup` in the statistics said 120,000 (I did not isolate why `pgstattuple` counted none) |
| `VACUUM (VERBOSE)` | 2 parallel workers for the indexes; **121,035 dead item identifiers** removed from 3,046 pages; heap **still 144 MB** (the space is reusable, the file is not shorter); index pages: `job_ready` 452 of which **448 deleted**, `job_open` 612 / 608, `job_running` 49 / 46; the index **files did not shrink** |
| Purge: `purge_done` in batches of 100,000 | **7 batches, 660,000 jobs** deleted; `handled` untouched (**660,000** rows); heap still 144 MB until `VACUUM`; `pgstattuple` counted 11,863 dead tuples (1.4%) |
| `VACUUM (ANALYZE)` after the purge | heap **0 bytes** (every page was empty, so the file was truncated); `job_pkey` 17 MB and the unique index 25 MB remain |
| `projection_drift()` after the purge | **20,000 rows**: the check joins to jobs that no longer exist (suite test Q25) |

Reading the table:

1. **Not one of the 120,000 updates was HOT.** A HOT update requires that no indexed column changes; the partial indexes mention `state` (in their predicates) and `job_ready` has `run_at` as a key. This is consistent with the documented rule, but **I did not run the variant without those indexes**, so I have not measured what HOT would have saved. The visible cost: every claim and every acknowledgement writes a new row version **and** touches the partial indexes.
2. **Vacuum does not give the file back** except at its **tail**. The truncation to 0 bytes happened because the experiment deleted **everything**; a real purge keeps recent jobs and leaves a hole you can only reuse, or remove with a rewrite.
3. **The purge broke a check** (Q25). A retention policy and a verification must be designed together (task 4).
4. **The effect marker table is the next unbounded table.** `handled` kept 660,000 rows while the job table had 0.

---

## 10. Migrations

Script: **Appendix A.10** (`13_migration.sql`, run on the rebuilt schema after the retention step, so `job` was empty and 330,000 events existed; `13b_migrate_structure.sql` repeats only the structural steps). All steps run as `ev_owner`.

| Step | What | Result [16.15] |
|---|---|---|
| G1 | New subscriber `auditor`: insert the subscription, then **backfill** jobs for the existing events in batches of 50,000 event ids with `ON CONFLICT (consumer, outbox_id) DO NOTHING` | 6 × 50,000 + 30,000 = **330,000** jobs; a **second pass inserted 0**; one job per event; **0** job-id inversions against `agg_seq` |
| G2 | `ADD COLUMN priority smallint NOT NULL DEFAULT 0` | `pg_relation_filenode` **unchanged** (no rewrite) and 330,000 rows read the default. The contrast, inside a rolled-back transaction: `DEFAULT random()` changed the filenode (**a rewrite**) and left no column behind |
| G3 | add the state `'paused'`: drop and re-add `job_state_check` as `NOT VALID`, then `VALIDATE CONSTRAINT` | `convalidated` false, then true |
| G4 | **The trap.** Pause the first job of a customer inside a rolled-back transaction and call `claim` | it **claimed the customer's second job** (sequence 2 while sequence 1 was paused): the blocking set `('ready','running')` did not include `'paused'` |
| G5 | The fix: `CREATE INDEX CONCURRENTLY` the new `job_open` with the predicate `IN ('ready','running','paused')`, redefine `claim` (`CREATE OR REPLACE` through `pg_get_functiondef` and a replace that fails loudly), `DROP INDEX CONCURRENTLY` the old one, rename | the same test claimed **0**; the owner, the `ACL` (`ev_owner`, `ev_worker`) and the pinned path of `claim` were **preserved**; the plan still used `job_open` (44 buffers on 330,000 ready jobs); no invalid index |

Lessons:

- **Adding a state is a change to the invariants, not only to a `CHECK`.** The `CHECK` alone passed; the **ordering rule** broke (G4). Every place that lists the states (the claim, the partial index predicate, the audit) must change in the same deployment. I found the problem because I tested the *behaviour* of the new state, and the migration's own checks (the constraint validated, the index valid) were all green.
- **The expand/contract order for a queue:** add the column or the state first (nothing uses it), then change the code, then use it. The retired index is dropped **after** the new one is valid.
- **Lock levels** (`ADD CONSTRAINT ... NOT VALID` takes a short strong lock; `VALIDATE` and `CREATE INDEX CONCURRENTLY` do not block writes) are documented behaviour that I did **not** measure with a concurrent session.
- **After the structural migration the suite passes 60/60** on a schema rebuilt from the seed and the same steps; the audit is silent.

---

## 11. Testing

### 11.1 The suite

**60 tests** in one rolled-back transaction, printing only failures (**Appendix A.5**): C01–C07 constraints; P01–P07 producer; R01–R03 relay; Q01–Q23 queue (claim, acknowledgement, redelivery, poison, backoff, dead letter, leases); S01–S10 privileges; X01–X02 search path; I01–I05 invariants; Q24–Q26 retention (they run last because they delete what the invariants verify). **Final result: 60/60 on the rebuilt schema, and 60/60 after the structural migration.** Q25 is a **known-weakness test**: it asserts that the verification reports customers after a purge.

History kept visible: first run **6 failures** (statement-snapshot trap in Q06, Q14, Q17, Q23; purge ordering in I01 and I03); the mutation harness **aborted** once; one test and one mutation had to follow the migration (C02, m01). An earlier run on a polluted queue produced 81 error lines because the suite assumes an empty queue.

### 11.2 Mutation checks

Each mutation was applied inside the rolled-back suite; the function mutants use a replace that **fails loudly if the text did not change**.

| Mutation | Failing tests | Comment |
|---|---|---|
| m01 `claim` without the ordering clause | **5** (Q01, Q02, Q07, Q12, Q18) | and E3b: 703 violations |
| m02 `process` without the effect marker | **3** (Q10, Q11, I03) | duplicates the effect on redelivery |
| m03 `publish` without the head clause | **1** (R01: 4/0/0/0) | and E2b: 41 inversions |
| m04 `process` without the token check | **2** (Q05, Q06) | |
| m05 `nack` never dead-letters | **2** (Q17, Q18) | |
| m06 `claim` ignores `run_at` | **2** (Q15, Q16) | backoff does nothing |
| **m07 `place_order` reads `next_seq` without a lock** | **0** | a **race**; seen only by E1b (277 errors) |
| m08 `process` ignores lease expiry | **4** (Q19, Q20, Q21, Q23) | |
| m09 `GRANT SELECT ON job TO ev_worker` | **1** (S06) | |
| m10 `claim` without the pinned `search_path` | **1** (X01, `42P01`) | |
| m11 `nack` without backoff | **3** (Q14, Q15, Q16) | |
| m12 drop `job_lease_iff_running` | **1** (C03) | |

**Layers mask each other:** with m07 even the suite's own sequence tests pass, because one session cannot race. The unique constraint caught the race at runtime; the suite could not.

### 11.3 Not covered

A random comparison of the queue against a model under random operations; a killed worker; replays with a new subscriber while events are being published; a purge under load; the `statement_timeout` of a real login.

---

## 12. Production considerations

None of this was run in the lab.

1. **Wake-ups.** Workers can poll (a short sleep when `claim` returns nothing) and use `LISTEN` on `ev_jobs` only as an **optimisation**: a notification is lost if nobody listens, and a pooler in transaction mode does not keep `LISTEN` sessions. Keep the polling fallback.
2. **Autovacuum.** The job table is rewritten constantly (two updates per job and no HOT updates, section 9). Per-table autovacuum settings and a monitored `n_dead_tup` are the first tuning step; I did not test any setting.
3. **Retention** of `job`, `outbox`, `job_log` and `handled` as **one policy**: what each keeps, for how long, and what the verification does afterwards (task 4). Dropping partitions is cheaper than deleting rows (task 9).
4. **Lease length** against the longest legitimate handling time; a heartbeat that extends a lease; the reaper on a timer.
5. **Dead letters** need an owner: an alert on `dead` jobs (audit A3) and a replay procedure (task 6).
6. **Monitoring**: queue depth and age of the oldest ready job per consumer (cheap, from the partial index), running jobs past lease, unpublished events, dead jobs, tuple churn. `queue_stats()` is a **full scan** (P3): use it on a schedule, not on a dashboard refresh.
7. **Backups and recovery.** After a restore from backup, jobs and effects can disagree with the outside world; the idempotent effect marker is what makes re-running safe.
8. **Pooling.** Hold a connection only for the duration of `claim` or `process`, never while the worker does external work.
9. **Timeouts.** `idle_in_transaction_session_timeout`, `lock_timeout` and `statement_timeout` for each role (not tested here).
10. **Graceful shutdown**: finish or release claimed jobs (let the lease expire or `nack`).

---

## 13. Architectural trade-offs

| Decision | Chosen | Alternative | What it costs |
|---|---|---|---|
| Queue in the database | outbox + jobs in PostgreSQL | an external broker | the database does the queue's I/O and bloat; in return, **atomicity with the business change** and one thing to back up |
| Ordering | per aggregate, via the claim probe | none, or a global order | head-of-line blocking (Q15); the probe and its index (section 5) |
| Delivery | at least once + effect marker | at most once | duplicates must be harmless (Q10) |
| Effect idempotency | marker table, same transaction | a unique constraint on each effect | one extra write per job; works for any effect inside the database |
| Crash recovery | lease + fencing token | a connection-bound advisory lock | needs a reaper; a lease can expire while the worker still works (E4) |
| Fan-out | a job row per consumer | consumers read the outbox with offsets | write amplification (here 2×); independent retries and dead letters |
| Wake-up | polling, `NOTIFY` as a hint | `NOTIFY` only | latency or load, but no lost work |
| Indexes | partial, small | full | non-HOT updates (section 9); a change of states changes the indexes (section 10) |
| Verification | the audit reads markers, not jobs | `projection_drift` over jobs | the check survives retention (section 17) |
| Purge | a definer function for `ev_ops` | a superuser job | an ops role with a destructive right |

---

## 14. Independent problems (no worked solution)

Rebuild the schema from Appendix A. For each task, write a design note (what, why, rejected alternatives), the code, and **tests that fail when the change is wrong** (mutation-check yourself). Acceptance criteria are the minimum.

1. **A consumer that depends on order.** The projector is a sum, so reordering (E3b: 703 violations) left it correct. Add a consumer whose result **depends on order** (for example "the last status wins" or a running balance with a floor). *Accept when:* a test **fails under m01** and passes with the real claim, 8 concurrent workers produce 0 violations, and you state what happens to that consumer when one of its jobs is poison (head-of-line blocking, section 7.1).
2. **An effect outside the database.** The mailer must call an external service that cannot join the transaction. Design the protocol (an intent row, an idempotency key sent to the service, a reconciliation of unknown outcomes). *Accept when:* a script that kills the worker at 100 random points leaves each mail **sent at most once** or documents the exact window in which a duplicate is possible and detects it afterwards.
3. **Retention that the verification understands.** After the purge, `projection_drift()` reports 20,000 rows (Q25) while the audit's A8 stays silent because it reads markers. Now retire **old markers** too. *Accept when:* purging jobs and markers older than a window keeps the audit silent, a hand-edited `customer_total` row of a retained customer is still reported, and you state the rule that makes dropping a marker safe.
4. **When can an effect marker be deleted?** `handled` kept 660,000 rows with 0 jobs (section 9). *Accept when:* you define a replay window, show that a redelivery **inside** it is a duplicate, and show what happens **outside** it (detected, or made impossible by what the relay guarantees).
5. **Fairness.** One customer with 10,000 pending events must not starve the others, and the `priority` column from the migration should be used. *Accept when:* you measure the delay of other customers' jobs with and without the hot customer, the claim still costs **no more than twice the 44 buffers of P1b**, and the order within each customer is unchanged (0 violations in the processing log).
6. **Dead-letter triage and replay.** *Accept when:* a dead job can be replayed **once** (a fresh attempt count, same sequence), later jobs of the customer then proceed in order, dead jobs are summarised by error text, and the audit's A3 becomes silent only after handling.
7. **Partition the job table by time.** *Accept when:* retention becomes `DROP PARTITION`, the claim plan stays within **twice** the buffers of P1b, and you resolve the problem that a unique constraint on a partitioned table must contain the partition key (`UNIQUE (consumer, outbox_id)` today).
8. **More HOT updates.** Section 9 saw 0 of 120,000. Redesign (a narrower hot queue table, a different index set, a fill factor) so that a measurable share of state changes are HOT. *Accept when:* you report `n_tup_hot_upd` against the 0 baseline **and** the claim's buffers against 44, and you say what you gave up.
9. **Long jobs and heartbeats.** *Accept when:* a job three times longer than its lease completes **once** because the worker extends the lease, a crashed long job is reclaimed after its last extension, and a zombie is still fenced by the token.
10. **Backfill under load.** G1 ran with no traffic. *Accept when:* a new subscriber is added while producers and relays run, every event gets exactly one job for it, per-customer job-id order has **0** inversions, and no relay or worker fails.
11. **Wake-up without loss.** *Accept when:* a listener that disconnects for 10 seconds misses notifications but the system still processes every job within your stated polling interval, and a test shows the failure when polling is removed.
12. **Tenants.** Add a tenant to every table, scope workers by tenant with row security ([Lesson 66](66_capstone_multitenant_saas.md)), and make fairness per tenant. *Accept when:* a worker of tenant A can never claim or read a job of tenant B (test), the claim plan remains within twice P1b, and a mutation that removes the policy is detected.
13. **A model-based test.** Generate random sequences of `place_order`, `publish`, `claim`, `process`, `nack` and reaper calls and compare with an in-memory model. *Accept when:* 10,000 sequences produce 0 differences and the model-based test **detects m01, m02, m04 and m08** (say which mutants it misses and why; E1b's race is expected to be one).

---

## 15. Exercises

Solutions are collapsed. **Ran** means executed in this lesson's lab; **Not run** means reasoning or code I did not execute.

### Beginner

**B1.** What is the grain of the `job` table?
**B2.** Why does `place_order` insert the outbox row in the same transaction as the order?
**B3.** What does `process` return when the worker acknowledges after its lease ran out and before the reaper ran?

### Predict

**P1.** Four jobs are ready: two for customer 1 and two for customer 2. How many does `claim('projector', 'w1', 10)` return?
**P2.** Four pending events: three of customer 1 and one of customer 2. How many events does each of four `publish(100)` calls release?
**P3.** A job has `attempts = 2`, `max_attempts = 5` and a failing handler; `nack` uses the default base of 2 seconds. When is its next `run_at`?

### Query correction

**Q1.** This claim query is correct but its cost grows with the **table**, not with the queue. Fix it.
```sql
SELECT c.id FROM job c
WHERE c.consumer = 'projector' AND c.state = 'ready' AND c.run_at <= now()
  AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id
                  AND e.state IN ('ready', 'running') AND e.agg_seq < c.agg_seq)
ORDER BY c.id LIMIT 10 FOR UPDATE SKIP LOCKED;
```
**Q2.** A dashboard calls `queue_stats()` every five seconds on a 660,000-row job table. What is wrong and what would you change?

### Intermediate

**I1.** Write the statement that returns, per consumer, the age of the oldest ready job.
**I2.** Write the backfill for a new subscriber `auditor` of `order_placed` events that is safe to run twice.
**I3.** Write the statement the reaper runs.

### Advanced

**A1.** Why does the relay release only the **head** of each aggregate?
**A2.** Why is the effect marker a separate table instead of the `done` state of the job?
**A3.** You add the state `paused` and the `CHECK` accepts it. List everything else that must change.

### Debugging challenges

**D1.** A healthy worker's acknowledgement returns `stale`. List the causes.
**D2.** The jobs of one customer have not moved for an hour while every other customer flows. Find the possible causes.
**D3.** `claim` was fast at launch and is slow a month later, although the queue is short. Why?

<details markdown="1"><summary>Solutions</summary>

**B1.** *Ran (C05).* One row per `(consumer, outbox event)`; attempts, lease and errors are **columns** of that row.
**B2.** *Ran (P01, P07).* So that an order exists **iff** its event exists: four orders made four events, and calls refused by validation left **nothing** behind. If the event were written in a second transaction, a crash between the two would lose it.
**B3.** *Ran (Q19, E4).* **`expired`**. The state is still `running`; the reaper has not yet returned the job to `ready`; a second worker cannot claim it until the reaper runs.

**P1.** *Ran (Q01).* **2**: one head per customer; the second job of each customer waits.
**P2.** *Ran (R01, with 3 + 1 events).* **2, 1, 1, 0**: the first call releases the two heads; customer 1's other events follow one call at a time.
**P3.** *Not run (arithmetic from the code).* `now() + least(2 s × 2^(2−1), 5 min)` = **4 seconds** after the failure. Q14 and Q16 test only that the retry is in the future and claimable afterwards.

**Q1.** *Ran (section 5).* `ORDER BY c.run_at, c.id`: the index `job_ready` is on `(consumer, run_at, id)`; the old form scanned the primary key and removed **605,348** rows (**20,310** buffers; **219** after the fix, **58** with the partial `job_open`).
**Q2.** *Ran (P3: 15,576 buffers).* `queue_stats()` aggregates the **whole** table. Serve the dashboard from counts that touch only open jobs (the partial indexes) or from a periodically refreshed snapshot; I measured only the full scan, not the alternatives (*Not run*).

**I1.** *Not run (plan not measured).* `SELECT consumer, min(run_at) FROM job WHERE state = 'ready' GROUP BY consumer` is answerable from the partial index `job_ready`; compare `now() - min(run_at)` to a threshold.
**I2.** *Ran (G1).* `INSERT INTO job (...) SELECT ... FROM outbox WHERE id > :lo AND id <= :hi AND published_at IS NOT NULL AND kind = 'order_placed' ORDER BY id ON CONFLICT (consumer, outbox_id) DO NOTHING` in ranges of 50,000: 330,000 inserted, **0** on the second pass.
**I3.** *Ran (E4, P4).* Select `running` jobs with `lease_until < now()` `FOR UPDATE SKIP LOCKED`, then update them to `ready` (or `dead` at `max_attempts`) in one statement; the select used `job_running` (48 buffers on an empty set).

**A1.** *Ran (m03, E2b).* The jobs of a customer must be **created** in sequence order, because the claim compares sequences but ranks by job id; without the head clause four relays produced **41** inversions and test R01 failed (4/0/0/0).
**A2.** *Ran (Q25, Q26, section 9).* The marker must **outlive** the job: after the purge the jobs were gone (0) and the markers stayed (660,000). A marker inside the job would be deleted with it, and a late redelivery could apply the effect again.
**A3.** *Ran (G3–G5).* The `CHECK`; **the claim's blocking set** (otherwise a paused job lets its successors overtake it, G4); **the partial index predicate**, replaced concurrently; the audit's checks; the tests (C02 used `'paused'` as its "unknown state" and failed).

**D1.** *Ran (Q04, Q05, E4).* (a) The lease expired and the reaper requeued the job (`stale` after a new claim; `expired` before it). (b) Wrong worker name. (c) An old token after a redelivery. The cure is to treat `stale` as "someone else owns it" and **not** retry the effect.
**D2.** *Ran (Q15, Q18, G4, E4).* (a) A poison first job in backoff blocks the customer (head-of-line blocking); (b) a dead job no longer blocks (so it is not that); (c) a `paused` job once the blocking set includes it; (d) a job left `running` with an expired lease waits for the reaper; (e) the customer's earlier event is still **unpublished** (the relay lags), so the later jobs do not exist yet (audit A4). The audit's A2, A3 and A1 report (a), (b) and (d).
**D3.** *Ran (section 5).* A cost that grows with the **table** points to a plan that cannot use the partial index, such as an `ORDER BY` that does not match its key (20,310 buffers against 58), or a probe index that holds the whole history (35,905 without the ordering index). Compare the plan, not the result.

</details>

---

## 16. Interview preparation

1. **Why an outbox instead of publishing from application code?** Business change and event are one transaction, so neither can exist without the other; publishing after commit can lose the event, publishing before can announce something that rolled back.
2. **How do you get exactly-once?** You do not for external effects. At-least-once delivery plus an **idempotent effect**: here a marker row inserted in the same transaction as the effect and the acknowledgement. Removing the marker made redelivery apply the effect twice (m02, Q10).
3. **What does `FOR UPDATE SKIP LOCKED` give a queue and what does it take away?** Workers never wait for rows another worker holds; the price is that a skipped row may not be seen at all in this pass, so order and fairness must be enforced by something else (here the ordering probe).
4. **How do you keep order per customer with many workers?** A job is claimable only if no earlier job of its customer is `ready` or `running`, and jobs are **created** in order (head-only relay). The cost is head-of-line blocking.
5. **What is a lease and what is a fencing token?** A lease is a deadline after which a job may be given to someone else; the token increments on each claim, so a worker whose lease was replaced is refused (`stale`) even if it wakes up and tries to acknowledge (E4).
6. **A query is correct but slow only on a deep queue. What do you look at?** The plan: whether the index serves the `ORDER BY`. Mine scanned the primary key and discarded 605,348 rows until I matched the order to the index (20,310 → 219 buffers).
7. **Why partial indexes on a queue, and what do they cost?** The part that grows (finished jobs) is not indexed, so the indexes stay small; every state change touches them and cannot be a HOT update (0 of 120,000 here).
8. **Why can a suite of 60 passing tests miss a race?** One session cannot race. Mutant m07 (no lock on the sequence) passed all tests; the concurrent experiment found 277 unique violations. The unique constraint is the backstop.
9. **How do you add a state to a live job table?** Add the value to the `CHECK` as `NOT VALID` then validate, **and** update every rule that lists states (the claim's blocking set, the partial index, the audit), then test the behaviour; I found a customer's jobs overtaking a paused job that a green constraint did not reveal.
10. **How do you retire finished work without breaking verification?** Decide what each table keeps and for how long, and make the verification read what **survives** (markers), not what is deleted (jobs); otherwise the check reports every purged customer.

---

## 17. Practical challenge

**Challenge.** A colleague claims: "the lease token makes a duplicate effect impossible." **Write one deterministic test and one statistical test that probe the claim**, and say what each can and cannot prove. Then write the **nightly audit** that returns rows only when something is wrong, and mutation-test it.

<details markdown="1"><summary>Solution (separated)</summary>

**The claim is only partly true.** The token **fences out a worker whose claim was replaced**; it does not stop the **same** delivery from applying an effect twice if the effect is not idempotent. What stops duplicates is the **marker in the same transaction** (m02 removed it: Q10, Q11 and I03 failed, with the token intact).

- **Deterministic: E4 (Ran).** W1 claims a job with a 2-second lease and stops; after expiry its acknowledgement returns `expired`; the reaper requeues; W2 claims (token 2); the zombie W1 with token 1 gets **`stale`**; W2 gets `done`; one `mail_log` row. Plus the single-session tests Q05 (wrong token), Q10 (redelivery is a duplicate) and Q19–Q23. It proves the **interleaving I forced**; it says nothing about an interleaving I did not think of.
- **Statistical: E3 and E3c (Ran).** 8 workers drained **30,934** projector and **31,315** mailer jobs: 0 duplicates, 0 stale, 0 deadlocks, one `mail_log` row per done mailer job (333,991), projection drift empty. It proves nothing about timings it did not happen to produce, and it did **not** run against m02 or m04 (I ran those only in the single-session suite), so I **cannot say** that the statistical test would have caught them.
- **What neither proves:** an effect **outside** the database, a crashed server, a pooler.

**The audit is Appendix A.9** (`audit()`, eleven checks, executable by `ev_ops` only). Clean result on the rebuilt schema (after the purge and after the migration): **0 rows**. Mutation tests, each in a rolled-back transaction (`12_audit_tests.sql`):

| Check | Mutation | Reported |
|---|---|---|
| A1 running past lease + grace | a job `running` with a lease an hour old | A1 (and A5, see below) |
| A2 ready too long | a ready job an hour overdue | A2 |
| A3 dead jobs | a dead job | A3 |
| A4 unpublished too old | an unpublished event an hour old | A4 |
| A5 published without job or marker | an event published with no job for either consumer | A5 (2 pairs) |
| A6 done without marker | two done jobs without markers | A6 |
| A7 hole in a sequence | event 1 of customer 7 deleted with its markers | A7 **and** A8 |
| A8 projection ≠ markers | `customer_total.orders + 1` | A8 |
| A9 function without pin or open to PUBLIC | a new function with default grants, and `claim` with `RESET search_path` | A9 (`claim, ghost`) |
| A10 unexpected table privilege | `GRANT SELECT ON job TO ev_worker`; `GRANT UPDATE ON customer TO ev_ops` | A10 (both) |
| A11 object not owned by `ev_owner` | `job_log` owned by `postgres` | A11 (`job_log, job_log_id_seq`) |

Also verified: `ev_ops` can run it, `ev_worker` gets `permission denied`.

Corrections and limits kept visible:

- My first mutation for A1 inserted the job's event without jobs for both consumers, so A5 fired as well; the table says so. The A6 mutation does not fire A8 (markers absent on both sides).
- **A11 on `handled` failed loudly.** When a table the audit reads is owned by the superuser, the definer (`ev_owner`) can no longer read it and the audit raises `42501` instead of returning a row. That still draws attention but it is not a clean report; a check that does not read the table (the `job_log` mutation) was reported properly. The audit therefore cannot report **its own** loss of access in a row; wrap it in a job that alerts on any error.
- A5 uses a window (`p_since`, default 7 days) because older events may have lost their jobs by retention; an event older than the window with no job and no marker is not reported.
- A7 and A8 scan whole tables; I did **not** measure their cost.
- A9 checks that **a** `search_path` is pinned, not that its value is `ev, pg_temp`.

</details>

---

## 18. Key takeaways

1. **Write the event in the business transaction**; everything downstream may then fail and retry without losing it.
2. **At-least-once plus an idempotent effect** gives effects applied once **inside the database**; for external effects it does not, and that is a design problem (task 2), not a detail.
3. **Order has a price:** per-aggregate order is head-of-line blocking, and it needs a probe and an index to stay cheap.
4. **A correct query can have the wrong cost.** The `ORDER BY` must match the index; mine cost 20,310 buffers against 58, and 60 passing tests did not see it.
5. **Removing an index proves nothing** if another index can stand in for it (P1c); check which index the plan uses.
6. **Leases need fencing:** `expired` and `stale` are different answers, and the token is what makes a zombie harmless.
7. **A green single-session suite says nothing about races:** one mutant passed all 60 tests and a unique constraint caught it at runtime (277 errors).
8. **A new state is a new invariant.** The `CHECK` accepted `paused` while the ordering rule broke; test the behaviour, not the constraint.
9. **Queues churn:** 0 of 120,000 updates were HOT, `VACUUM` did not shrink the files, and retention broke a verification until the audit read the markers.
10. **Say what you did not test, and which numbers came from which state.**

---

## 19. References

- PostgreSQL documentation (check the version-specific page): `SELECT ... FOR UPDATE SKIP LOCKED`, `INSERT ... ON CONFLICT`, `LISTEN`/`NOTIFY`, partial indexes, `CREATE INDEX CONCURRENTLY`, `ALTER TABLE ... ADD CONSTRAINT ... NOT VALID` and `VALIDATE CONSTRAINT`, `ALTER TABLE ... ADD COLUMN` (fast default), heap-only tuples (HOT), `VACUUM` and its truncation, `pgstattuple`, `SECURITY DEFINER` and `search_path`, `CREATE FUNCTION ... SET`.
- Earlier lessons: [29](29_functions_procedures_triggers.md), [39](39_transaction_design.md), [41](41_mvcc_internals.md), [42](42_locking_deadlocks.md), [43](43_optimistic_pessimistic_patterns.md), [47](47_partitioning_advisory_notify_tuning.md), [49](49_injection_secure_functions_encryption.md), [52](52_migrations_operations_troubleshooting.md), [54](54_cqrs_events_outbox_cdc.md), [64](64_reconciliation_state_reconstruction.md), [67](67_capstone_financial_system.md), [68](68_capstone_analytics.md).
- I did not consult or quote any external article in this lesson.

---

## Appendix A — Scripts (verbatim)

Order to rebuild: A.1 (roles and schema), A.2, A.3, A.4 (seed, about 15 seconds), then A.5–A.10 as needed. In the lab the files were run with `psql -h /tmp -p 5433 -U postgres -X -d meridian -f FILE`; the experiments ran against the **same** installed objects in the order of the sections. The scripts are the **final** versions. **To reproduce the first-design numbers of section 5**, revert three edits: in `claim`, `ORDER BY c.run_at, c.id` back to `ORDER BY c.id`; the index `job_open` back to the full index `job_agg ON job (consumer, aggregate_id, agg_seq)`; and drop `outbox_unpublished_id`. `09b_fix.sql` and `09c_fix2.sql` ran on that first-design schema: on the final schema the `CREATE INDEX job_open` of `09b_fix.sql` fails because the index already exists.

### A.1 Roles and schema

`00_roles.sql`

```sql
CREATE ROLE ev_owner NOLOGIN;
CREATE ROLE ev_producer NOLOGIN;
CREATE ROLE ev_worker NOLOGIN;
CREATE ROLE ev_ops NOLOGIN;
```

`01_schema.sql`

```sql
-- Capstone 5 schema: transactional outbox + job queue + consumers, schema "ev". Run as superuser after 00_roles.sql.
CREATE SCHEMA ev AUTHORIZATION ev_owner;
SET ROLE ev_owner;
SET search_path = ev, public;

CREATE TABLE customer (id bigint PRIMARY KEY, name text NOT NULL, next_seq int NOT NULL DEFAULT 1);
CREATE TABLE orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customer (id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now());

-- The outbox row is written in the SAME transaction as the business change. agg_seq orders events per aggregate (customer).
CREATE TABLE outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_id bigint NOT NULL REFERENCES customer (id),
  agg_seq int NOT NULL,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (aggregate_id, agg_seq));
CREATE INDEX outbox_unpublished ON outbox (aggregate_id, agg_seq) WHERE published_at IS NULL;
-- Serves publish(): its ORDER BY id LIMIT n must be answerable from an index in id order over the unpublished rows only.
CREATE INDEX outbox_unpublished_id ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE subscription (consumer text NOT NULL, kind text NOT NULL, PRIMARY KEY (consumer, kind));

CREATE TABLE job (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  outbox_id bigint NOT NULL REFERENCES outbox (id),
  consumer text NOT NULL,
  aggregate_id bigint NOT NULL,
  agg_seq int NOT NULL,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'ready' CHECK (state IN ('ready', 'running', 'done', 'dead')),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  run_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token bigint NOT NULL DEFAULT 0,
  locked_by text,
  last_error text,
  finished_at timestamptz,
  UNIQUE (consumer, outbox_id),
  CONSTRAINT job_lease_iff_running CHECK ((state = 'running') = (lease_until IS NOT NULL)),
  CONSTRAINT job_finished_iff_closed CHECK ((state IN ('done', 'dead')) = (finished_at IS NOT NULL)));
CREATE INDEX job_ready ON job (consumer, run_at, id) WHERE state = 'ready';
CREATE INDEX job_running ON job (lease_until) WHERE state = 'running';
-- Serves the per-aggregate ordering check in claim(): only OPEN jobs (ready/running) matter, not the history.
CREATE INDEX job_open ON job (consumer, aggregate_id, agg_seq) WHERE state IN ('ready', 'running');

-- Effect marker: written in the same transaction as the effect and the acknowledgement.
CREATE TABLE handled (consumer text NOT NULL, outbox_id bigint NOT NULL, PRIMARY KEY (consumer, outbox_id));
CREATE TABLE customer_total (customer_id bigint PRIMARY KEY REFERENCES customer (id), orders bigint NOT NULL, total numeric(14,2) NOT NULL);
CREATE TABLE mail_log (outbox_id bigint PRIMARY KEY, customer_id bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE job_log (id bigserial PRIMARY KEY, job_id bigint NOT NULL, worker text NOT NULL, outcome text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp());
RESET ROLE;
```

### A.2 Functions

`02_functions.sql`

```sql
SET ROLE ev_owner;
SET search_path = ev, public;

-- Producer API: business change + outbox row in one transaction. The customer row lock makes agg_seq follow commit order.
CREATE FUNCTION place_order(p_customer bigint, p_amount numeric) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE v_seq int; v_id bigint;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR scale(p_amount) > 2 THEN RAISE EXCEPTION 'bad amount' USING ERRCODE = 'EV010'; END IF;
  UPDATE customer SET next_seq = next_seq + 1 WHERE id = p_customer RETURNING next_seq - 1 INTO v_seq;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown customer' USING ERRCODE = 'EV012'; END IF;
  INSERT INTO orders (customer_id, amount) VALUES (p_customer, p_amount) RETURNING id INTO v_id;
  INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) VALUES (p_customer, v_seq, 'order_placed', jsonb_build_object('order_id', v_id, 'amount', p_amount));
  PERFORM pg_notify('ev_outbox', '');
  RETURN v_id;
END $$;

-- Relay: publish the HEAD (earliest unpublished event) of each aggregate and fan it out to the subscribers.
CREATE FUNCTION publish(p_batch int DEFAULT 100) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE n int;
BEGIN
  WITH heads AS (
    SELECT o.id FROM outbox o
    WHERE o.published_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq)
    ORDER BY o.id LIMIT p_batch FOR UPDATE SKIP LOCKED),
  upd AS (UPDATE outbox o SET published_at = now() FROM heads h WHERE o.id = h.id RETURNING o.*),
  ins AS (
    INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload)
    SELECT u.id, s.consumer, u.aggregate_id, u.agg_seq, u.kind, u.payload FROM upd u JOIN subscription s ON s.kind = u.kind
    ORDER BY u.id, s.consumer
    ON CONFLICT (consumer, outbox_id) DO NOTHING RETURNING 1)
  SELECT count(*) INTO n FROM upd;
  IF n > 0 THEN PERFORM pg_notify('ev_jobs', ''); END IF;
  RETURN n;
END $$;

-- Worker API. A job is claimable only if no EARLIER job of the same aggregate is still ready or running (per-aggregate order).
CREATE FUNCTION claim(p_consumer text, p_worker text, p_n int DEFAULT 10, p_lease interval DEFAULT interval '30 seconds')
RETURNS TABLE (job_id bigint, outbox_id bigint, aggregate_id bigint, agg_seq int, kind text, payload jsonb, lease_token bigint, attempts int)
LANGUAGE sql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
  UPDATE job j SET state = 'running', attempts = j.attempts + 1, locked_by = p_worker, lease_until = now() + p_lease, lease_token = j.lease_token + 1
  WHERE j.id IN (
    SELECT c.id FROM job c
    WHERE c.consumer = p_consumer AND c.state = 'ready' AND c.run_at <= now()
      AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN ('ready', 'running') AND e.agg_seq < c.agg_seq)
    ORDER BY c.run_at, c.id LIMIT p_n FOR UPDATE SKIP LOCKED)
  RETURNING j.id, j.outbox_id, j.aggregate_id, j.agg_seq, j.kind, j.payload, j.lease_token, j.attempts
$$;

CREATE FUNCTION apply_effect(j job) RETURNS void
LANGUAGE plpgsql SET search_path = ev, pg_temp AS $$
BEGIN
  IF j.consumer = 'projector' THEN
    INSERT INTO customer_total (customer_id, orders, total) VALUES (j.aggregate_id, 1, (j.payload ->> 'amount')::numeric)
    ON CONFLICT (customer_id) DO UPDATE SET orders = customer_total.orders + 1, total = customer_total.total + excluded.total;
  ELSIF j.consumer = 'mailer' THEN
    INSERT INTO mail_log (outbox_id, customer_id) VALUES (j.outbox_id, j.aggregate_id);
  ELSE
    RAISE EXCEPTION 'unknown consumer %', j.consumer USING ERRCODE = 'EV031';
  END IF;
END $$;

-- Handle one claimed job: effect + marker + acknowledgement in ONE transaction. Stale or expired claims are refused.
CREATE FUNCTION process(p_job bigint, p_token bigint, p_worker text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE j job; n int; fresh boolean;
BEGIN
  SELECT * INTO j FROM job WHERE id = p_job FOR UPDATE;
  IF NOT FOUND OR j.state <> 'running' OR j.lease_token <> p_token OR j.locked_by IS DISTINCT FROM p_worker THEN RETURN 'stale'; END IF;
  IF j.lease_until < now() THEN RETURN 'expired'; END IF;
  IF (j.payload ->> 'poison')::boolean IS TRUE THEN RAISE EXCEPTION 'poison message' USING ERRCODE = 'EV030'; END IF;
  INSERT INTO handled (consumer, outbox_id) VALUES (j.consumer, j.outbox_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  fresh := n = 1;
  IF fresh THEN PERFORM apply_effect(j); END IF;
  UPDATE job SET state = 'done', lease_until = NULL, locked_by = NULL, finished_at = now() WHERE id = j.id;
  INSERT INTO job_log (job_id, worker, outcome) VALUES (j.id, p_worker, CASE WHEN fresh THEN 'done' ELSE 'duplicate' END);
  RETURN CASE WHEN fresh THEN 'done' ELSE 'duplicate' END;
END $$;

-- Failure: retry with exponential backoff, or dead-letter after max_attempts.
CREATE FUNCTION nack(p_job bigint, p_token bigint, p_worker text, p_error text, p_base interval DEFAULT interval '2 seconds') RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE j job; v_dead boolean;
BEGIN
  SELECT * INTO j FROM job WHERE id = p_job FOR UPDATE;
  IF NOT FOUND OR j.state <> 'running' OR j.lease_token <> p_token OR j.locked_by IS DISTINCT FROM p_worker THEN RETURN 'stale'; END IF;
  v_dead := j.attempts >= j.max_attempts;
  UPDATE job SET state = CASE WHEN v_dead THEN 'dead' ELSE 'ready' END, lease_until = NULL, locked_by = NULL, last_error = left(p_error, 500),
                 finished_at = CASE WHEN v_dead THEN now() END,
                 run_at = CASE WHEN v_dead THEN run_at ELSE now() + least(p_base * power(2, j.attempts - 1), interval '5 minutes') END
  WHERE id = j.id;
  INSERT INTO job_log (job_id, worker, outcome) VALUES (j.id, p_worker, CASE WHEN v_dead THEN 'dead' ELSE 'retry' END);
  RETURN CASE WHEN v_dead THEN 'dead' ELSE 'retry' END;
END $$;

-- Reaper: jobs whose lease has run out go back to ready (or dead after max_attempts).
CREATE FUNCTION requeue_expired() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE n int;
BEGIN
  WITH x AS (SELECT id FROM job WHERE state = 'running' AND lease_until < now() ORDER BY id FOR UPDATE SKIP LOCKED),
  u AS (UPDATE job j SET state = CASE WHEN j.attempts >= j.max_attempts THEN 'dead' ELSE 'ready' END, lease_until = NULL, locked_by = NULL,
               last_error = 'lease expired', finished_at = CASE WHEN j.attempts >= j.max_attempts THEN now() END
        FROM x WHERE j.id = x.id RETURNING 1)
  SELECT count(*) INTO n FROM u;
  RETURN n;
END $$;

CREATE FUNCTION purge_done(p_before timestamptz, p_limit int DEFAULT 10000) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ev, pg_temp AS $$
DECLARE n int;
BEGIN
  WITH x AS (SELECT id FROM job WHERE state = 'done' AND finished_at < p_before ORDER BY id LIMIT p_limit FOR UPDATE SKIP LOCKED),
  d AS (DELETE FROM job j USING x WHERE j.id = x.id RETURNING 1)
  SELECT count(*) INTO n FROM d;
  RETURN n;
END $$;

CREATE FUNCTION queue_stats() RETURNS TABLE (consumer text, state text, jobs bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ev, pg_temp AS $$ SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2 $$;

-- Projection check: customer_total against the events whose projector job is done (correct even while the queue lags).
CREATE FUNCTION projection_drift() RETURNS TABLE (customer_id bigint, projected_orders bigint, projected_total numeric, expected_orders bigint, expected_total numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ev, pg_temp AS $$
  WITH e AS (SELECT o.aggregate_id AS cid, count(*) AS n, sum((o.payload ->> 'amount')::numeric) AS t
             FROM outbox o JOIN job j ON j.outbox_id = o.id AND j.consumer = 'projector' AND j.state = 'done' GROUP BY 1)
  SELECT coalesce(p.customer_id, e.cid), p.orders, p.total, e.n, e.t
  FROM customer_total p FULL JOIN e ON e.cid = p.customer_id
  WHERE p.orders IS DISTINCT FROM e.n OR p.total IS DISTINCT FROM e.t
$$;
RESET ROLE;
```

### A.3 Privileges

`03_security.sql`

```sql
SET search_path = ev, public;
GRANT USAGE ON SCHEMA ev TO ev_producer, ev_worker, ev_ops;
REVOKE ALL ON FUNCTION place_order(bigint, numeric), publish(int), claim(text, text, int, interval), process(bigint, bigint, text),
  nack(bigint, bigint, text, text, interval), requeue_expired(), purge_done(timestamptz, int), queue_stats(), projection_drift(), apply_effect(job) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION place_order(bigint, numeric) TO ev_producer;
GRANT EXECUTE ON FUNCTION publish(int), claim(text, text, int, interval), process(bigint, bigint, text), nack(bigint, bigint, text, text, interval), requeue_expired() TO ev_worker;
GRANT SELECT ON ALL TABLES IN SCHEMA ev TO ev_ops;
GRANT EXECUTE ON FUNCTION queue_stats(), projection_drift(), purge_done(timestamptz, int) TO ev_ops;
```

### A.4 Seed

`04_seed.sql`

```sql
-- Synthetic history: 20,000 customers, 300,000 orders, all published and processed by both consumers. setseed(0.69).
SET search_path = ev, public;
SELECT setseed(0.69);
INSERT INTO subscription VALUES ('projector', 'order_placed'), ('mailer', 'order_placed');
INSERT INTO customer (id, name) SELECT g, 'customer ' || g FROM generate_series(1, 20000) g;
CREATE TEMP TABLE seed_orders AS
SELECT n, c.cust, c.amount, timestamptz '2024-01-01+00' + n * interval '90 seconds' AS at
FROM (SELECT g AS n FROM generate_series(1, 300000) g) s
CROSS JOIN LATERAL (SELECT 1 + floor(random() * 20000 + s.n * 0)::bigint AS cust, round((1 + random() * 199)::numeric, 2) AS amount) c;
INSERT INTO orders (customer_id, amount, created_at) SELECT cust, amount, at FROM seed_orders ORDER BY n;
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, created_at, published_at)
SELECT cust, row_number() OVER (PARTITION BY cust ORDER BY n), 'order_placed', jsonb_build_object('order_id', n, 'amount', amount), at, at + interval '1 second'
FROM seed_orders ORDER BY n;
UPDATE customer c SET next_seq = 1 + x.n FROM (SELECT aggregate_id, count(*) AS n FROM outbox GROUP BY 1) x WHERE x.aggregate_id = c.id;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state, attempts, run_at, lease_token, finished_at)
SELECT o.id, s.consumer, o.aggregate_id, o.agg_seq, o.kind, o.payload, 'done', 1, o.published_at, 1, o.published_at + interval '2 seconds'
FROM outbox o JOIN subscription s ON s.kind = o.kind ORDER BY o.id, s.consumer;
INSERT INTO handled SELECT consumer, outbox_id FROM job;
INSERT INTO customer_total SELECT aggregate_id, count(*), sum((payload ->> 'amount')::numeric) FROM outbox GROUP BY 1;
INSERT INTO mail_log (outbox_id, customer_id, created_at) SELECT id, aggregate_id, published_at FROM outbox;
VACUUM (ANALYZE) outbox; VACUUM (ANALYZE) job; VACUUM (ANALYZE) handled; VACUUM (ANALYZE) orders; VACUUM (ANALYZE) customer_total; VACUUM (ANALYZE) mail_log; VACUUM (ANALYZE) customer;
```

### A.5 Test suite and runner

`run_tests.sh [mutation.sql]` prints only failures and the totals.

`run_tests.sh`

```bash
#!/bin/bash
# usage: run_tests.sh [mutation.sql]  -- prints only failures and the totals
cd /tmp/cap5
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

`05_tests.sql`

```sql
-- Capstone 5 tests: one transaction, rolled back at the end. Only failures are listed.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = ev, public;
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
SELECT pg_temp.expect_err('C01 a non-positive order amount is refused (23514)', $$INSERT INTO orders (customer_id, amount) VALUES (1, 0)$$, '23514');
SELECT pg_temp.expect_err('C02 an unknown job state is refused (23514)', $$INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state) SELECT id, 'x', aggregate_id, agg_seq, kind, payload, 'frozen' FROM outbox LIMIT 1$$, '23514');
SELECT pg_temp.expect_err('C03 a running job must have a lease (23514)', $$INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state) SELECT id, 'x', aggregate_id, agg_seq, kind, payload, 'running' FROM outbox LIMIT 1$$, '23514');
SELECT pg_temp.expect_err('C04 a done job must have finished_at (23514)', $$INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state) SELECT id, 'x', aggregate_id, agg_seq, kind, payload, 'done' FROM outbox LIMIT 1$$, '23514');
SELECT pg_temp.expect_err('C05 one job per (consumer, outbox event) (23505)', $$INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload) SELECT outbox_id, consumer, aggregate_id, agg_seq, kind, payload FROM job LIMIT 1$$, '23505');
SELECT pg_temp.expect_err('C06 one event per (aggregate, sequence) (23505)', $$INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) VALUES (1, 1, 'order_placed', '{}')$$, '23505');
SELECT pg_temp.expect_err('C07 a handled marker is unique per (consumer, event) (23505)', $$INSERT INTO handled SELECT consumer, outbox_id FROM handled LIMIT 1$$, '23505');

-- ---------- producer ----------
SELECT next_seq AS ns1 FROM customer WHERE id = 1 \gset
SELECT count(*) AS n_orders0 FROM orders \gset
SELECT count(*) AS n_outbox0 FROM outbox \gset
SELECT place_order(1, 10.00) AS o1 \gset
SELECT place_order(1, 20.50) AS o2 \gset
SELECT place_order(1, 5.25) AS o3 \gset
SELECT place_order(2, 7.00) AS o4 \gset
SELECT pg_temp.check_('P01 four orders create four outbox rows in the same transaction', (SELECT count(*) FROM orders) = :n_orders0 + 4 AND (SELECT count(*) FROM outbox) = :n_outbox0 + 4);
SELECT pg_temp.check_('P02 consecutive orders of a customer get consecutive agg_seq', (SELECT array_agg(agg_seq ORDER BY agg_seq) FROM outbox WHERE aggregate_id = 1 AND agg_seq >= :ns1) = ARRAY[:ns1, :ns1 + 1, :ns1 + 2]);
SELECT pg_temp.check_('P03 the payload carries order id and amount', (SELECT payload = jsonb_build_object('order_id', :o2, 'amount', 20.50) FROM outbox WHERE aggregate_id = 1 AND agg_seq = :ns1 + 1));
SELECT pg_temp.expect_err('P04 a zero amount is refused (EV010)', $$SELECT place_order(1, 0)$$, 'EV010');
SELECT pg_temp.expect_err('P05 a third decimal is refused (EV010)', $$SELECT place_order(1, 1.001)$$, 'EV010');
SELECT pg_temp.expect_err('P06 an unknown customer is refused (EV012)', $$SELECT place_order(99999999, 1.00)$$, 'EV012');
SELECT pg_temp.check_('P07 refused calls left nothing behind', (SELECT count(*) FROM orders) = :n_orders0 + 4 AND (SELECT next_seq FROM customer WHERE id = 1) = :ns1 + 3);

-- ---------- relay ----------
SELECT publish(100) AS pub1 \gset
SELECT publish(100) AS pub2 \gset
SELECT publish(100) AS pub3 \gset
SELECT publish(100) AS pub4 \gset
SELECT pg_temp.check_('R01 publish releases only the head of each aggregate: 2, then 1, then 1, then 0', :pub1 = 2 AND :pub2 = 1 AND :pub3 = 1 AND :pub4 = 0, format('%s/%s/%s/%s', :pub1, :pub2, :pub3, :pub4));
SELECT pg_temp.check_('R02 each of the 4 events got one job per subscriber (8 jobs, all ready)', (SELECT count(*) FROM job WHERE state = 'ready') = 8 AND NOT EXISTS (SELECT 1 FROM outbox o JOIN subscription s ON s.kind = o.kind WHERE o.published_at IS NOT NULL AND (SELECT count(*) FROM job j WHERE j.outbox_id = o.id AND j.consumer = s.consumer) <> 1));
SELECT pg_temp.check_('R03 jobs of one aggregate were created in agg_seq order', NOT EXISTS (SELECT 1 FROM (SELECT consumer, agg_seq, lag(agg_seq) OVER (PARTITION BY consumer, aggregate_id ORDER BY id) AS prev FROM job WHERE aggregate_id = 1 AND state = 'ready') x WHERE prev >= agg_seq));

-- ---------- queue ----------
SELECT total AS t1_0 FROM customer_total WHERE customer_id = 1 \gset
SELECT total AS t2_0 FROM customer_total WHERE customer_id = 2 \gset
CREATE TEMP TABLE c1 AS SELECT * FROM claim('projector', 'w1', 10);
SELECT pg_temp.check_('Q01 claim returns only the head job of each aggregate (2 rows although 4 are ready)', (SELECT count(*) FROM c1) = 2 AND (SELECT count(*) FROM c1 WHERE aggregate_id = 1 AND agg_seq = :ns1) = 1, (SELECT count(*)::text FROM c1));
SELECT pg_temp.check_('Q02 claimed jobs are running with a lease, one attempt, the worker name', (SELECT count(*) FROM job j JOIN c1 ON c1.job_id = j.id WHERE j.state = 'running' AND j.attempts = 1 AND j.locked_by = 'w1' AND j.lease_until > now() AND j.lease_token = c1.lease_token) = 2);
SELECT pg_temp.check_('Q03 another worker gets nothing while those are running', (SELECT count(*) FROM claim('projector', 'w2', 10)) = 0);
SELECT job_id AS j1, lease_token AS tok1 FROM c1 WHERE aggregate_id = 1 ORDER BY agg_seq LIMIT 1 \gset
SELECT job_id AS j2, lease_token AS tok2 FROM c1 WHERE aggregate_id = 2 ORDER BY agg_seq LIMIT 1 \gset
SELECT pg_temp.check_('Q04 another worker name cannot acknowledge (stale)', process(:j1, :tok1, 'w2') = 'stale');
SELECT pg_temp.check_('Q05 a wrong lease token cannot acknowledge (stale)', process(:j1, :tok1 + 1, 'w1') = 'stale');
SELECT process(:j1, :tok1, 'w1') AS pr6 \gset
SELECT pg_temp.check_('Q06 the owner acknowledges: done, effect applied once, marker written', :'pr6' = 'done'
  AND (SELECT total FROM customer_total WHERE customer_id = 1) = :t1_0 + 10.00
  AND EXISTS (SELECT 1 FROM handled h JOIN job j ON j.consumer = h.consumer AND j.outbox_id = h.outbox_id WHERE j.id = :j1)
  AND (SELECT state = 'done' AND finished_at IS NOT NULL AND lease_until IS NULL FROM job WHERE id = :j1));
CREATE TEMP TABLE c2 AS SELECT * FROM claim('projector', 'w1', 10);
SELECT pg_temp.check_('Q07 after the head is done, the next job of that aggregate becomes claimable (only it)', (SELECT count(*) FROM c2) = 1 AND (SELECT agg_seq FROM c2) = :ns1 + 1 AND (SELECT (payload ->> 'amount')::numeric FROM c2) = 20.50);
SELECT process(:j2, :tok2, 'w1') AS pr8 \gset
SELECT pg_temp.check_('Q08 acknowledging the second aggregate works', :'pr8' = 'done');
UPDATE job SET state = 'ready', finished_at = NULL WHERE id = :j2;
CREATE TEMP TABLE c3 AS SELECT * FROM claim('projector', 'w3', 10);
SELECT pg_temp.check_('Q09 a redelivered job is claimed again with attempts = 2', EXISTS (SELECT 1 FROM c3 WHERE job_id = :j2 AND attempts = 2));
SELECT process(:j2, (SELECT lease_token FROM c3 WHERE job_id = :j2), 'w3') AS pr10 \gset
SELECT pg_temp.check_('Q10 processing a redelivery is a duplicate and does not apply the effect twice', :'pr10' = 'duplicate' AND (SELECT total FROM customer_total WHERE customer_id = 2) = :t2_0 + 7.00);
SELECT pg_temp.check_('Q11 the redelivery is logged as duplicate', EXISTS (SELECT 1 FROM job_log WHERE job_id = :j2 AND outcome = 'duplicate'));

-- poison message, retry with backoff, dead letter (customer 3)
UPDATE customer SET next_seq = next_seq + 1 WHERE id = 3 RETURNING next_seq - 1 AS ps \gset
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) VALUES (3, :ps, 'order_placed', '{"poison": true, "amount": 1.00}');
SELECT place_order(3, 4.00) AS o5 \gset
SELECT publish(100); SELECT publish(100);
CREATE TEMP TABLE c4 AS SELECT * FROM claim('projector', 'w1', 100) WHERE aggregate_id = 3;
SELECT job_id AS jp, lease_token AS tokp FROM c4 ORDER BY agg_seq LIMIT 1 \gset
SELECT pg_temp.check_('Q12 only the poison job of customer 3 is claimable, the later one is blocked', (SELECT count(*) FROM c4) = 1 AND (SELECT agg_seq FROM c4) = :ps);
SELECT pg_temp.expect_err('Q13 the handler raises on the poison message (EV030)', format($$SELECT process(%s, %s, 'w1')$$, :jp, :tokp), 'EV030');
SELECT nack(:jp, :tokp, 'w1', 'boom', interval '10 seconds') AS nk14 \gset
SELECT pg_temp.check_('Q14 nack schedules a retry in the future and releases the job', :'nk14' = 'retry' AND (SELECT state = 'ready' AND run_at > now() AND last_error = 'boom' FROM job WHERE id = :jp));
SELECT pg_temp.check_('Q15 while the poison job waits, nothing of customer 3 is claimable (head-of-line blocking)', (SELECT count(*) FROM claim('projector', 'w1', 100) WHERE aggregate_id = 3) = 0);
UPDATE job SET max_attempts = 2, run_at = now() WHERE id = :jp;
CREATE TEMP TABLE c5 AS SELECT * FROM claim('projector', 'w1', 100) WHERE aggregate_id = 3;
SELECT pg_temp.check_('Q16 after the backoff the second attempt is claimed (attempts = 2)', (SELECT count(*) FROM c5) = 1 AND (SELECT attempts FROM c5) = 2);
SELECT nack(:jp, (SELECT lease_token FROM c5), 'w1', 'boom again') AS nk17 \gset
SELECT pg_temp.check_('Q17 at max_attempts nack dead-letters the job', :'nk17' = 'dead' AND (SELECT state = 'dead' AND finished_at IS NOT NULL FROM job WHERE id = :jp));
SELECT pg_temp.check_('Q18 a dead job no longer blocks: the later job of customer 3 is claimable', EXISTS (SELECT 1 FROM claim('projector', 'w1', 100) WHERE aggregate_id = 3));

-- lease expiry (mailer jobs; a negative lease is already expired inside this transaction)
CREATE TEMP TABLE e1 AS SELECT * FROM claim('mailer', 'wx', 100, interval '-1 second');
SELECT job_id AS je, lease_token AS toke FROM e1 WHERE aggregate_id = 1 ORDER BY agg_seq LIMIT 1 \gset
SELECT process(:je, :toke, 'wx') AS pr19 \gset
SELECT pg_temp.check_('Q19 an expired claim cannot be acknowledged (expired)', :'pr19' = 'expired');
SELECT requeue_expired() AS reaped \gset
SELECT pg_temp.check_('Q20 the reaper returns the expired jobs to ready', :reaped >= 1 AND (SELECT state = 'ready' AND last_error = 'lease expired' AND lease_until IS NULL FROM job WHERE id = :je));
CREATE TEMP TABLE e2 AS SELECT * FROM claim('mailer', 'wy', 100);
SELECT pg_temp.check_('Q21 a reclaimed job has a new lease token and a second attempt', EXISTS (SELECT 1 FROM e2 WHERE job_id = :je AND lease_token = :toke + 1 AND attempts = 2));
SELECT process(:je, :toke, 'wx') AS pr22 \gset
SELECT pg_temp.check_('Q22 the old worker is now stale', :'pr22' = 'stale');
SELECT process(:je, :toke + 1, 'wy') AS pr23 \gset
SELECT pg_temp.check_('Q23 the new worker completes it and the mail is logged once', :'pr23' = 'done' AND (SELECT count(*) FROM mail_log WHERE outbox_id = (SELECT outbox_id FROM job WHERE id = :je)) = 1);

-- ---------- security ----------
SET ROLE ev_producer;
SELECT pg_temp.expect_ok('S01 the producer can place an order', $$SELECT place_order(5, 1.00)$$);
SELECT pg_temp.expect_err('S02 the producer cannot read orders', $$SELECT 1 FROM orders LIMIT 1$$, '42501');
SELECT pg_temp.expect_err('S03 the producer cannot publish', $$SELECT publish(1)$$, '42501');
RESET ROLE;
SET ROLE ev_worker;
SELECT pg_temp.expect_ok('S04 the worker can publish and claim', $$SELECT publish(10); SELECT count(*) FROM claim('mailer', 'sw', 1)$$);
SELECT pg_temp.expect_err('S05 the worker cannot place orders', $$SELECT place_order(5, 1.00)$$, '42501');
SELECT pg_temp.expect_err('S06 the worker cannot read the job table directly', $$SELECT 1 FROM job LIMIT 1$$, '42501');
SELECT pg_temp.expect_err('S07 the worker cannot purge', $$SELECT purge_done(now(), 1)$$, '42501');
RESET ROLE;
SET ROLE ev_ops;
SELECT pg_temp.expect_ok('S08 ops can read every table and run the checks', $$SELECT count(*) FROM job; SELECT * FROM queue_stats(); SELECT * FROM projection_drift()$$);
SELECT pg_temp.expect_err('S09 ops cannot claim', $$SELECT * FROM claim('mailer', 'o', 1)$$, '42501');
SELECT pg_temp.expect_err('S10 ops cannot update jobs', $$UPDATE job SET state = 'dead'$$, '42501');
RESET ROLE;

-- ---------- search_path ----------
SET ROLE ev_worker;
SET search_path = public;
SELECT pg_temp.expect_ok('X01 claim, process, nack and the reaper work when the caller path does not contain ev', $$SELECT * FROM ev.claim('mailer', 'xw', 1); SELECT ev.requeue_expired(); SELECT ev.publish(1)$$);
RESET ROLE;
SET ROLE ev_producer;
SELECT pg_temp.expect_ok('X02 place_order works from that path', $$SELECT ev.place_order(6, 2.00)$$);
RESET ROLE;
SET search_path = ev, public;

-- ---------- invariants ----------
SELECT pg_temp.check_('I01 every published event has exactly one job per matching subscription', NOT EXISTS (SELECT 1 FROM outbox o JOIN subscription s ON s.kind = o.kind WHERE o.published_at IS NOT NULL AND (SELECT count(*) FROM job j WHERE j.outbox_id = o.id AND j.consumer = s.consumer) <> 1));
SELECT pg_temp.check_('I02 every done job has its handled marker', NOT EXISTS (SELECT 1 FROM job j WHERE j.state = 'done' AND NOT EXISTS (SELECT 1 FROM handled h WHERE h.consumer = j.consumer AND h.outbox_id = j.outbox_id)));
SELECT pg_temp.check_('I03 the projection equals the done projector jobs (projection_drift is empty)', NOT EXISTS (SELECT 1 FROM projection_drift()));
SELECT pg_temp.check_('I04 mail_log has one row per done mailer job', (SELECT count(*) FROM mail_log) = (SELECT count(*) FROM handled WHERE consumer = 'mailer'));
SELECT pg_temp.check_('I05 agg_seq is gap-free per aggregate and matches customer.next_seq', NOT EXISTS (SELECT 1 FROM customer c JOIN (SELECT aggregate_id, count(*) n, max(agg_seq) m FROM outbox GROUP BY 1) o ON o.aggregate_id = c.id WHERE o.n <> o.m OR c.next_seq - 1 <> o.m));

-- ---------- retention ----------
SELECT purge_done(now() - interval '1 year', 10) AS purged \gset
SELECT pg_temp.check_('Q24 purge_done removes the requested number of old done jobs and keeps recent ones', :purged = 10 AND (SELECT count(*) FROM job WHERE state = 'done' AND finished_at > now() - interval '1 day') >= 1);
SELECT pg_temp.check_('Q25 KNOWN WEAKNESS: after a purge, projection_drift reports the customers whose done jobs were removed', (SELECT count(*) FROM projection_drift()) >= 1);
SELECT pg_temp.check_('Q26 the handled markers survive the purge (idempotency memory is kept)', (SELECT count(*) FROM handled) >= 600000);

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results WHERE NOT ok ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

### A.5b Mutation files (applied by `run_tests.sh /tmp/cap5/mut/FILE`)

Each file replaces function source text and **raises an error if nothing changed**.

`mut/m01_claim_no_order_clause.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.claim(text,text,integer,interval)'::regprocedure); n text := replace(replace(d, $a$AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN ('ready', 'running') AND e.agg_seq < c.agg_seq)$a$, $b$$b$), $a$AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN ('ready', 'running', 'paused') AND e.agg_seq < c.agg_seq)$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m02_process_no_marker.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.process(bigint,bigint,text)'::regprocedure); n text := replace(d, $a$fresh := n = 1;$a$, $b$fresh := true;$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m03_publish_no_head_clause.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.publish(integer)'::regprocedure); n text := replace(d, $a$AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq)$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m04_process_no_token_check.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.process(bigint,bigint,text)'::regprocedure); n text := replace(d, $a$j.state <> 'running' OR j.lease_token <> p_token OR$a$, $b$j.state <> 'running' OR$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m05_nack_never_dead.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.nack(bigint,bigint,text,text,interval)'::regprocedure); n text := replace(d, $a$v_dead := j.attempts >= j.max_attempts;$a$, $b$v_dead := false;$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m06_claim_ignores_run_at.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.claim(text,text,integer,interval)'::regprocedure); n text := replace(d, $a$AND c.run_at <= now()$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m07_place_order_no_lock.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.place_order(bigint,numeric)'::regprocedure); n text := replace(d, $a$UPDATE customer SET next_seq = next_seq + 1 WHERE id = p_customer RETURNING next_seq - 1 INTO v_seq;$a$, $b$SELECT next_seq INTO v_seq FROM customer WHERE id = p_customer; UPDATE customer SET next_seq = v_seq + 1 WHERE id = p_customer;$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m08_process_ignores_expiry.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.process(bigint,bigint,text)'::regprocedure); n text := replace(d, $a$IF j.lease_until < now() THEN RETURN 'expired'; END IF;$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m09_worker_reads_job.sql`

```sql
GRANT SELECT ON ev.job TO ev_worker;
```

`mut/m10_claim_unpinned.sql`

```sql
ALTER FUNCTION ev.claim(text, text, int, interval) RESET search_path;
```

`mut/m11_nack_no_backoff.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('ev.nack(bigint,bigint,text,text,interval)'::regprocedure); n text := replace(d, $a$now() + least(p_base * power(2, j.attempts - 1), interval '5 minutes')$a$, $b$now()$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m12_drop_lease_check.sql`

```sql
ALTER TABLE ev.job DROP CONSTRAINT job_lease_iff_running;
```

### A.6 Concurrency experiments E1–E5

The script writes its helper files (`producer.sql`, `relay.sql`, `worker.sql`, `listener.sql`) itself. `07b_e4_only.sh` reruns E4 alone.

`07_concurrency.sh`

```bash
#!/bin/bash
# Needs schema ev seeded. Each session writes its own output file; results are counted afterwards.
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
cd /tmp/cap5
mutate() { # $1 signature, $2 old text, $3 new text
  $S -q -v ON_ERROR_STOP=1 <<SQL
DO \$m\$ DECLARE d text := pg_get_functiondef('$1'::regprocedure); n text := replace(d, \$a\$$2\$a\$, \$b\$$3\$b\$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END \$m\$;
SQL
}
save() { $S -c "select pg_get_functiondef('$1'::regprocedure)" > "$2"; echo "$($S -c "select md5(prosrc) from pg_proc where oid='$1'::regprocedure")" > "$2.md5"; }
restore() { $S -q -c "$(cat $1)"; [ "$($S -c "select md5(prosrc) from pg_proc where oid='$2'::regprocedure")" = "$(cat $1.md5)" ] && echo "   function $2 restored (source md5 identical)" || echo "   RESTORE MISMATCH for $2"; }

producer_sql() { # $1 customer array literal, $2 iterations
cat > /tmp/cap5/producer.sql <<'SQL'
SET ROLE ev_producer;
DO $$
DECLARE i int; ok int := 0; dl int := 0; dup int := 0; other int := 0; last text; c bigint; cs bigint[] := ARRAY[__CUSTS__];
BEGIN
  FOR i IN 1..__N__ LOOP
    c := cs[1 + floor(random() * array_length(cs, 1))::int];
    BEGIN PERFORM ev.place_order(c, round((1 + random() * 49)::numeric, 2)); ok := ok + 1;
    EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN unique_violation THEN dup := dup + 1; WHEN OTHERS THEN other := other + 1; last := SQLSTATE || ' ' || SQLERRM;
    END;
    COMMIT;
  END LOOP;
  RAISE NOTICE 'producer ok=% deadlocks=% unique_violations=% other=% last=%', ok, dl, dup, other, last;
END $$;
SQL
sed -i "s/__CUSTS__/$1/; s/__N__/$2/" /tmp/cap5/producer.sql
}
run_producers() { # $1 sessions, $2 customers, $3 iterations, $4 outdir
  producer_sql "$2" "$3"; rm -rf $4; mkdir $4
  for i in $(seq 1 $1); do $S -f /tmp/cap5/producer.sql > $4/p$i 2>&1 & done; wait
  cat $4/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | awk '{for(i=2;i<=NF;i++){split($i,a,"="); if(a[1]!="last") s[a[1]]+=a[2]}} END{printf "   sessions: %d, ", NR; for(k in s) printf "%s=%d ", k, s[k]; print ""}'
}
seqcheck() { # $1 customer list
  $S -c "select '   per-customer check: customers=' || count(*) || ', events=' || sum(n) || ', gaps_or_dups=' || count(*) filter (where n <> m or c.next_seq - 1 <> m) from ev.customer c join (select aggregate_id, count(*) n, max(agg_seq) m from ev.outbox group by 1) o on o.aggregate_id = c.id where c.id in ($1)"
}
relay_sql() { # $1 batch size
cat > /tmp/cap5/relay.sql <<'SQL'
SET ROLE ev_worker;
DO $$
DECLARE n int; idle int := 0; total int := 0; dl int := 0; other int := 0; last text;
BEGIN
  WHILE idle < 20 LOOP
    BEGIN n := ev.publish(__B__); EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; n := 0; WHEN OTHERS THEN other := other + 1; last := SQLERRM; n := 0; END;
    COMMIT;
    IF n = 0 THEN idle := idle + 1; PERFORM pg_sleep(0.05); ELSE idle := 0; total := total + n; END IF;
  END LOOP;
  RAISE NOTICE 'relay published=% deadlocks=% other=% last=%', total, dl, other, last;
END $$;
SQL
sed -i "s/__B__/${1:-50}/" /tmp/cap5/relay.sql
}
relaycheck() { # $1 customer list
  $S -c "select '   unpublished events left=' || count(*) filter (where published_at is null) || ', events without exactly one job per consumer=' || count(*) filter (where published_at is not null and (select count(*) from ev.job j where j.outbox_id = o.id) <> 2) from ev.outbox o where aggregate_id in ($1)"
  $S -c "select '   job-id order inverted against agg_seq: ' || count(*) from (select agg_seq, lag(agg_seq) over (partition by consumer, aggregate_id order by id) prev from ev.job where aggregate_id in ($1) and outbox_id > (select max(id) - 100000 from ev.outbox)) x where prev is not null and prev > agg_seq"
}
run_relays() { # $1 sessions, $2 outdir, $3 batch size
  relay_sql $3; rm -rf $2; mkdir $2
  for i in $(seq 1 $1); do $S -f /tmp/cap5/relay.sql > $2/r$i 2>&1 & done; wait
  cat $2/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | tr '\n' ';'; echo
}
worker_sql() { # $1 consumer
cat > /tmp/cap5/worker.sql <<'SQL'
SET ROLE ev_worker;
DO $$
DECLARE claimed jsonb; i int; r jsonb; res text; idle int := 0; done int := 0; dup int := 0; stale int := 0; errs int := 0; dl int := 0; last text; me text := 'w' || pg_backend_pid();
BEGIN
  WHILE idle < 40 LOOP
    SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') INTO claimed FROM ev.claim('__CONSUMER__', me, 5, interval '30 seconds') c;
    COMMIT;
    IF jsonb_array_length(claimed) = 0 THEN idle := idle + 1; PERFORM pg_sleep(0.05); CONTINUE; END IF;
    idle := 0;
    FOR i IN 0..jsonb_array_length(claimed) - 1 LOOP
      r := claimed -> i;
      BEGIN
        res := ev.process((r ->> 'job_id')::bigint, (r ->> 'lease_token')::bigint, me);
        IF res = 'done' THEN done := done + 1; ELSIF res = 'duplicate' THEN dup := dup + 1; ELSE stale := stale + 1; END IF;
      EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN OTHERS THEN errs := errs + 1; last := SQLSTATE || ' ' || SQLERRM;
      END;
      COMMIT;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'worker done=% duplicate=% stale=% deadlocks=% other=% last=%', done, dup, stale, dl, errs, last;
END $$;
SQL
sed -i "s/__CONSUMER__/$1/" /tmp/cap5/worker.sql
}
run_workers() { # $1 sessions, $2 consumer, $3 outdir
  worker_sql $2; rm -rf $3; mkdir $3
  for i in $(seq 1 $1); do $S -f /tmp/cap5/worker.sql > $3/w$i 2>&1 & done; wait
  cat $3/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | awk '{for(i=2;i<=NF;i++){split($i,a,"="); if(a[1]!="last") s[a[1]]+=a[2]}} END{printf "   sessions: %d, ", NR; for(k in s) printf "%s=%d ", k, s[k]; print ""}'
}
ordercheck() { # $1 customer list, $2 consumer
  $S -c "select '   jobs not done=' || count(*) filter (where j.state <> 'done') || ', jobs with more than one done/duplicate log=' || (select count(*) from (select job_id from ev.job_log l where job_id in (select id from ev.job where aggregate_id in ($1) and consumer = '$2') and outcome in ('done','duplicate') group by 1 having count(*) > 1) z) from ev.job j where j.aggregate_id in ($1) and j.consumer = '$2' and j.outbox_id > (select max(id) - 100000 from ev.outbox)"
  $S -c "select '   per-aggregate order violations in the processing log: ' || count(*) from (select j.agg_seq, lag(j.agg_seq) over (partition by j.aggregate_id order by l.id) prev from ev.job_log l join ev.job j on j.id = l.job_id where l.outcome = 'done' and j.consumer = '$2' and j.aggregate_id in ($1)) x where prev is not null and prev <> agg_seq - 1"
}

echo "== E1. producers: 16 sessions x 25 orders on 4 hot customers (11-14)"
run_producers 16 "11,12,13,14" 25 e1
seqcheck "11,12,13,14"
echo "== E1b. same with place_order mutated to read next_seq without locking (customers 15-18), restored afterwards"
save 'ev.place_order(bigint,numeric)' /tmp/cap5/place_order_def.sql
mutate 'ev.place_order(bigint,numeric)' "UPDATE customer SET next_seq = next_seq + 1 WHERE id = p_customer RETURNING next_seq - 1 INTO v_seq;" "SELECT next_seq INTO v_seq FROM customer WHERE id = p_customer; UPDATE customer SET next_seq = v_seq + 1 WHERE id = p_customer;"
run_producers 16 "15,16,17,18" 25 e1b
seqcheck "15,16,17,18"
restore /tmp/cap5/place_order_def.sql 'ev.place_order(bigint,numeric)'

echo "== E2. relays: 4 sessions publish all unpublished events (customers 11-18)"
run_relays 4 e2 5
relaycheck "11,12,13,14,15,16,17,18"

echo "== E2b. same with publish mutated to ignore the head condition and a batch of 5 (fresh events for customers 25-28, 100 per customer)"
run_producers 4 "25,26,27,28" 100 e2p
save 'ev.publish(integer)' /tmp/cap5/publish_def.sql
mutate 'ev.publish(integer)' "AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq)" ""
run_relays 4 e2b 5
relaycheck "25,26,27,28"
restore /tmp/cap5/publish_def.sql 'ev.publish(integer)'

echo "== E3. workers: 8 sessions drain the projector jobs of customers 11-18 (real claim/process)"
run_workers 8 projector e3
ordercheck "11,12,13,14,15,16,17,18" projector
$S -c "select '   projection_drift rows=' || count(*) from ev.projection_drift()"

echo "== E3b. workers with claim mutated to ignore per-aggregate order (fresh events for customers 35-38, 100 each, published by the real relay)"
run_producers 4 "35,36,37,38" 100 e3p
run_relays 4 e3pr 5
save 'ev.claim(text,text,integer,interval)' /tmp/cap5/claim_def.sql
mutate 'ev.claim(text,text,integer,interval)' "AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN ('ready', 'running') AND e.agg_seq < c.agg_seq)" ""
run_workers 8 projector e3b
ordercheck "35,36,37,38" projector
restore /tmp/cap5/claim_def.sql 'ev.claim(text,text,integer,interval)'
$S -c "select '   projection_drift rows after the mutant run=' || count(*) from ev.projection_drift()"

echo "== E3c. the mailer consumer drains everything that is left, real functions"
run_workers 8 mailer e3c
$S -c "select '   queue after: ' || coalesce(string_agg(consumer || ' ' || state || '=' || jobs, ', '), 'nothing left') from ev.queue_stats() where state <> 'done'" 
$S -c "select '   mail_log rows=' || (select count(*) from ev.mail_log) || ' mailer done jobs=' || (select count(*) from ev.job where consumer='mailer' and state='done')"
$S -c "select '   projection_drift rows=' || count(*) from ev.projection_drift()"

echo "== E4. lease expiry and a zombie worker (real timing; mailer jobs of customers 53-57, one event each)"
$S -q -c "SET ROLE ev_producer; SELECT ev.place_order(c, 9.99) FROM generate_series(53, 57) c" > /dev/null
$S -q -c "SET ROLE ev_worker; SELECT ev.publish(50)" > /dev/null
$S -c "SET ROLE ev_worker; SELECT 'W1 claimed ' || count(*) || ' jobs with a 2 s lease and exits without acknowledging' FROM ev.claim('mailer', 'W1', 5, interval '2 seconds')" | tail -1
$S -c "select '   W1 snapshot of tokens: ' || string_agg(id || ':' || lease_token, ',' order by id) from ev.job where consumer='mailer' and locked_by = 'W1'"
$S -c "SET ROLE ev_worker; SELECT '   reaper right away (lease not expired yet) requeued ' || ev.requeue_expired()" | tail -1
sleep 3
ZJ=$($S -c "select min(id) from ev.job where consumer='mailer' and locked_by = 'W1'"); ZT=$($S -c "select lease_token from ev.job where id=$ZJ")
$S -c "SET ROLE ev_worker; SELECT '   W1 tries to acknowledge after expiry, lease not yet requeued: ' || ev.process($ZJ, $ZT, 'W1')" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   reaper after expiry requeued ' || ev.requeue_expired()" | tail -1
$S -c "SET ROLE ev_worker; SELECT 'W2 claimed ' || count(*) || ' jobs' FROM ev.claim('mailer', 'W2', 10)" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   zombie W1 acknowledges with its OLD token: ' || ev.process($ZJ, $ZT, 'W1')" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   W2 acknowledges with the NEW token: ' || ev.process($ZJ, $ZT + 1, 'W2')" | tail -1
$S -c "select '   job ' || id || ': state=' || state || ' attempts=' || attempts || ' token=' || lease_token from ev.job where id = $ZJ"
$S -c "select '   mail_log rows for that event: ' || count(*) from ev.mail_log where outbox_id = (select outbox_id from ev.job where id = $ZJ)"

echo "== E5. LISTEN/NOTIFY wake-up: one listener, one producer and one relay run"
printf 'LISTEN ev_outbox;\nLISTEN ev_jobs;\nSELECT pg_sleep(3);\nSELECT 1;\n' > /tmp/cap5/listener.sql
rm -f e5.out; ( $S -f /tmp/cap5/listener.sql > e5.out 2>&1 ) &
sleep 1
$S -q -c "SET ROLE ev_producer; SELECT ev.place_order(52, 3.00)" > /dev/null
$S -q -c "SET ROLE ev_worker; SELECT ev.publish(10)" > /dev/null
wait
grep -c "Asynchronous notification" e5.out | sed 's/^/   notifications received by the listener: /'
grep "Asynchronous notification" e5.out | sed -E 's/ received from server process with PID [0-9]+\.//; s/^/   /'
```

`07b_e4_only.sh`

```bash
#!/bin/bash
# Needs schema ev seeded. Each session writes its own output file; results are counted afterwards.
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
cd /tmp/cap5
mutate() { # $1 signature, $2 old text, $3 new text
  $S -q -v ON_ERROR_STOP=1 <<SQL
DO \$m\$ DECLARE d text := pg_get_functiondef('$1'::regprocedure); n text := replace(d, \$a\$$2\$a\$, \$b\$$3\$b\$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END \$m\$;
SQL
}
save() { $S -c "select pg_get_functiondef('$1'::regprocedure)" > "$2"; echo "$($S -c "select md5(prosrc) from pg_proc where oid='$1'::regprocedure")" > "$2.md5"; }
restore() { $S -q -c "$(cat $1)"; [ "$($S -c "select md5(prosrc) from pg_proc where oid='$2'::regprocedure")" = "$(cat $1.md5)" ] && echo "   function $2 restored (source md5 identical)" || echo "   RESTORE MISMATCH for $2"; }

producer_sql() { # $1 customer array literal, $2 iterations
cat > /tmp/cap5/producer.sql <<'SQL'
SET ROLE ev_producer;
DO $$
DECLARE i int; ok int := 0; dl int := 0; dup int := 0; other int := 0; last text; c bigint; cs bigint[] := ARRAY[__CUSTS__];
BEGIN
  FOR i IN 1..__N__ LOOP
    c := cs[1 + floor(random() * array_length(cs, 1))::int];
    BEGIN PERFORM ev.place_order(c, round((1 + random() * 49)::numeric, 2)); ok := ok + 1;
    EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN unique_violation THEN dup := dup + 1; WHEN OTHERS THEN other := other + 1; last := SQLSTATE || ' ' || SQLERRM;
    END;
    COMMIT;
  END LOOP;
  RAISE NOTICE 'producer ok=% deadlocks=% unique_violations=% other=% last=%', ok, dl, dup, other, last;
END $$;
SQL
sed -i "s/__CUSTS__/$1/; s/__N__/$2/" /tmp/cap5/producer.sql
}
run_producers() { # $1 sessions, $2 customers, $3 iterations, $4 outdir
  producer_sql "$2" "$3"; rm -rf $4; mkdir $4
  for i in $(seq 1 $1); do $S -f /tmp/cap5/producer.sql > $4/p$i 2>&1 & done; wait
  cat $4/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | awk '{for(i=2;i<=NF;i++){split($i,a,"="); if(a[1]!="last") s[a[1]]+=a[2]}} END{printf "   sessions: %d, ", NR; for(k in s) printf "%s=%d ", k, s[k]; print ""}'
}
seqcheck() { # $1 customer list
  $S -c "select '   per-customer check: customers=' || count(*) || ', events=' || sum(n) || ', gaps_or_dups=' || count(*) filter (where n <> m or c.next_seq - 1 <> m) from ev.customer c join (select aggregate_id, count(*) n, max(agg_seq) m from ev.outbox group by 1) o on o.aggregate_id = c.id where c.id in ($1)"
}
relay_sql() { # $1 batch size
cat > /tmp/cap5/relay.sql <<'SQL'
SET ROLE ev_worker;
DO $$
DECLARE n int; idle int := 0; total int := 0; dl int := 0; other int := 0; last text;
BEGIN
  WHILE idle < 20 LOOP
    BEGIN n := ev.publish(__B__); EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; n := 0; WHEN OTHERS THEN other := other + 1; last := SQLERRM; n := 0; END;
    COMMIT;
    IF n = 0 THEN idle := idle + 1; PERFORM pg_sleep(0.05); ELSE idle := 0; total := total + n; END IF;
  END LOOP;
  RAISE NOTICE 'relay published=% deadlocks=% other=% last=%', total, dl, other, last;
END $$;
SQL
sed -i "s/__B__/${1:-50}/" /tmp/cap5/relay.sql
}
relaycheck() { # $1 customer list
  $S -c "select '   unpublished events left=' || count(*) filter (where published_at is null) || ', events without exactly one job per consumer=' || count(*) filter (where published_at is not null and (select count(*) from ev.job j where j.outbox_id = o.id) <> 2) from ev.outbox o where aggregate_id in ($1)"
  $S -c "select '   job-id order inverted against agg_seq: ' || count(*) from (select agg_seq, lag(agg_seq) over (partition by consumer, aggregate_id order by id) prev from ev.job where aggregate_id in ($1) and outbox_id > (select max(id) - 100000 from ev.outbox)) x where prev is not null and prev > agg_seq"
}
run_relays() { # $1 sessions, $2 outdir, $3 batch size
  relay_sql $3; rm -rf $2; mkdir $2
  for i in $(seq 1 $1); do $S -f /tmp/cap5/relay.sql > $2/r$i 2>&1 & done; wait
  cat $2/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | tr '\n' ';'; echo
}
worker_sql() { # $1 consumer
cat > /tmp/cap5/worker.sql <<'SQL'
SET ROLE ev_worker;
DO $$
DECLARE claimed jsonb; i int; r jsonb; res text; idle int := 0; done int := 0; dup int := 0; stale int := 0; errs int := 0; dl int := 0; last text; me text := 'w' || pg_backend_pid();
BEGIN
  WHILE idle < 40 LOOP
    SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') INTO claimed FROM ev.claim('__CONSUMER__', me, 5, interval '30 seconds') c;
    COMMIT;
    IF jsonb_array_length(claimed) = 0 THEN idle := idle + 1; PERFORM pg_sleep(0.05); CONTINUE; END IF;
    idle := 0;
    FOR i IN 0..jsonb_array_length(claimed) - 1 LOOP
      r := claimed -> i;
      BEGIN
        res := ev.process((r ->> 'job_id')::bigint, (r ->> 'lease_token')::bigint, me);
        IF res = 'done' THEN done := done + 1; ELSIF res = 'duplicate' THEN dup := dup + 1; ELSE stale := stale + 1; END IF;
      EXCEPTION WHEN deadlock_detected THEN dl := dl + 1; WHEN OTHERS THEN errs := errs + 1; last := SQLSTATE || ' ' || SQLERRM;
      END;
      COMMIT;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'worker done=% duplicate=% stale=% deadlocks=% other=% last=%', done, dup, stale, dl, errs, last;
END $$;
SQL
sed -i "s/__CONSUMER__/$1/" /tmp/cap5/worker.sql
}
run_workers() { # $1 sessions, $2 consumer, $3 outdir
  worker_sql $2; rm -rf $3; mkdir $3
  for i in $(seq 1 $1); do $S -f /tmp/cap5/worker.sql > $3/w$i 2>&1 & done; wait
  cat $3/* | grep NOTICE | sed -E 's/^psql:[^ ]+ NOTICE:  //' | awk '{for(i=2;i<=NF;i++){split($i,a,"="); if(a[1]!="last") s[a[1]]+=a[2]}} END{printf "   sessions: %d, ", NR; for(k in s) printf "%s=%d ", k, s[k]; print ""}'
}
ordercheck() { # $1 customer list, $2 consumer
  $S -c "select '   jobs not done=' || count(*) filter (where j.state <> 'done') || ', jobs with more than one done/duplicate log=' || (select count(*) from (select job_id from ev.job_log l where job_id in (select id from ev.job where aggregate_id in ($1) and consumer = '$2') and outcome in ('done','duplicate') group by 1 having count(*) > 1) z) from ev.job j where j.aggregate_id in ($1) and j.consumer = '$2' and j.outbox_id > (select max(id) - 100000 from ev.outbox)"
  $S -c "select '   per-aggregate order violations in the processing log: ' || count(*) from (select j.agg_seq, lag(j.agg_seq) over (partition by j.aggregate_id order by l.id) prev from ev.job_log l join ev.job j on j.id = l.job_id where l.outcome = 'done' and j.consumer = '$2' and j.aggregate_id in ($1)) x where prev is not null and prev <> agg_seq - 1"
}

echo "== E3c. the mailer consumer drains everything that is left, real functions"
run_workers 8 mailer e3c
$S -c "select '   queue after: ' || coalesce(string_agg(consumer || ' ' || state || '=' || jobs, ', '), 'nothing left') from ev.queue_stats() where state <> 'done'" 
$S -c "select '   mail_log rows=' || (select count(*) from ev.mail_log) || ' mailer done jobs=' || (select count(*) from ev.job where consumer='mailer' and state='done')"
$S -c "select '   projection_drift rows=' || count(*) from ev.projection_drift()"

echo "== E4. lease expiry and a zombie worker (real timing; mailer jobs of customers 53-57, one event each)"
$S -q -c "SET ROLE ev_producer; SELECT ev.place_order(c, 9.99) FROM generate_series(53, 57) c" > /dev/null
$S -q -c "SET ROLE ev_worker; SELECT ev.publish(50)" > /dev/null
$S -c "SET ROLE ev_worker; SELECT 'W1 claimed ' || count(*) || ' jobs with a 2 s lease and exits without acknowledging' FROM ev.claim('mailer', 'W1', 5, interval '2 seconds')" | tail -1
$S -c "select '   W1 snapshot of tokens: ' || string_agg(id || ':' || lease_token, ',' order by id) from ev.job where consumer='mailer' and locked_by = 'W1'"
$S -c "SET ROLE ev_worker; SELECT '   reaper right away (lease not expired yet) requeued ' || ev.requeue_expired()" | tail -1
sleep 3
ZJ=$($S -c "select min(id) from ev.job where consumer='mailer' and locked_by = 'W1'"); ZT=$($S -c "select lease_token from ev.job where id=$ZJ")
$S -c "SET ROLE ev_worker; SELECT '   W1 tries to acknowledge after expiry, lease not yet requeued: ' || ev.process($ZJ, $ZT, 'W1')" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   reaper after expiry requeued ' || ev.requeue_expired()" | tail -1
$S -c "SET ROLE ev_worker; SELECT 'W2 claimed ' || count(*) || ' jobs' FROM ev.claim('mailer', 'W2', 10)" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   zombie W1 acknowledges with its OLD token: ' || ev.process($ZJ, $ZT, 'W1')" | tail -1
$S -c "SET ROLE ev_worker; SELECT '   W2 acknowledges with the NEW token: ' || ev.process($ZJ, $ZT + 1, 'W2')" | tail -1
$S -c "select '   job ' || id || ': state=' || state || ' attempts=' || attempts || ' token=' || lease_token from ev.job where id = $ZJ"
$S -c "select '   mail_log rows for that event: ' || count(*) from ev.mail_log where outbox_id = (select outbox_id from ev.job where id = $ZJ)"
```

### A.7 Plans (section 5)

`09_queries.sql`

```sql
SET search_path = ev, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\set CLAIM 'SELECT c.id FROM job c WHERE c.consumer = ''projector'' AND c.state = ''ready'' AND c.run_at <= now() AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN (''ready'', ''running'') AND e.agg_seq < c.agg_seq) ORDER BY c.run_at, c.id LIMIT 10 FOR UPDATE SKIP LOCKED'
\set HEADS 'SELECT o.id FROM outbox o WHERE o.published_at IS NULL AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq) ORDER BY o.id LIMIT 100 FOR UPDATE SKIP LOCKED'
\echo '=== state before the backlog'
SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2;
SELECT 'job rows' AS what, count(*) FROM job UNION ALL SELECT 'outbox rows', count(*) FROM outbox UNION ALL SELECT 'handled rows', count(*) FROM handled;
SELECT relname, pg_size_pretty(pg_relation_size(oid)) AS heap, pg_size_pretty(pg_total_relation_size(oid) - pg_relation_size(oid)) AS indexes FROM pg_class WHERE relnamespace = 'ev'::regnamespace AND relname IN ('job', 'outbox', 'handled', 'orders', 'customer_total', 'mail_log', 'job_log') ORDER BY relname;
SELECT indexrelid::regclass AS index, pg_size_pretty(pg_relation_size(indexrelid)) AS size FROM pg_index WHERE indrelid IN ('job'::regclass, 'outbox'::regclass) ORDER BY 1::text;
\echo '=== P1a claim candidate select, shallow queue (ready jobs: few), partial index job_ready'
BEGIN;
:E :CLAIM;
ROLLBACK;

\echo '=== creating a backlog: 30,000 unpublished events on random customers (direct insert, superuser)'
WITH x AS (SELECT n, 1 + floor(random() * 20000 + n * 0)::bigint AS cid FROM generate_series(1, 30000) n),
     y AS (SELECT cid, row_number() OVER (PARTITION BY cid ORDER BY n) AS r FROM x)
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) SELECT y.cid, c.next_seq - 1 + y.r, 'order_placed', '{"order_id": 0, "amount": 5.00}' FROM y JOIN customer c ON c.id = y.cid;
UPDATE customer c SET next_seq = o.m + 1 FROM (SELECT aggregate_id, max(agg_seq) AS m FROM outbox GROUP BY 1) o WHERE o.aggregate_id = c.id AND c.next_seq <> o.m + 1;
ANALYZE outbox;
SELECT 'unpublished' AS what, count(*) FROM outbox WHERE published_at IS NULL;
\echo '=== P2a relay head select with the partial index outbox_unpublished'
BEGIN;
:E :HEADS;
ROLLBACK;
\echo '=== P2b the same without that index (dropped inside a transaction that is rolled back)'
BEGIN;
DROP INDEX outbox_unpublished;
:E :HEADS;
ROLLBACK;
\echo '=== publishing the backlog with the real relay (heads only, so several rounds)'
DO $$ DECLARE n int; r int := 0; BEGIN LOOP n := ev.publish(1000); EXIT WHEN n = 0; r := r + 1; END LOOP; RAISE NOTICE 'rounds=%', r; END $$;
VACUUM (ANALYZE) job; VACUUM (ANALYZE) outbox;
SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2;
\echo '=== P1b claim candidate select, deep queue (about 30,000 ready per consumer), partial index job_ready + job_open'
BEGIN;
:E :CLAIM;
ROLLBACK;
\echo '=== P1c the same without job_ready'
BEGIN;
DROP INDEX job_ready;
:E :CLAIM;
ROLLBACK;
\echo '=== P1d the same without job_open (the ordering check)'
BEGIN;
DROP INDEX job_open;
:E :CLAIM;
ROLLBACK;
\echo '=== P3 queue_stats(): a full aggregate over the job table'
:E SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2;
\echo '=== P4 the reaper select over running jobs'
BEGIN;
:E SELECT id FROM job WHERE state = 'running' AND lease_until < now() ORDER BY id FOR UPDATE SKIP LOCKED;
ROLLBACK;
\echo '=== P5 projection_drift() over everything (the verification)'
:E SELECT * FROM projection_drift();
\echo '=== index check after rollbacks'
SELECT count(*) FROM pg_indexes WHERE schemaname = 'ev' AND indexname IN ('job_ready', 'job_open', 'outbox_unpublished', 'outbox_unpublished_id');
```

`09b_fix.sql`

```sql
SET search_path = ev, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\set CLAIM2 'SELECT c.id FROM job c WHERE c.consumer = ''projector'' AND c.state = ''ready'' AND c.run_at <= now() AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN (''ready'', ''running'') AND e.agg_seq < c.agg_seq) ORDER BY c.run_at, c.id LIMIT 10 FOR UPDATE SKIP LOCKED'
\echo '=== F1 claim candidate select with ORDER BY run_at, id (matches job_ready), deep queue'
BEGIN;
:E :CLAIM2;
ROLLBACK;
\echo '=== F1b the same plus a partial index for the ordering check: job_open (consumer, aggregate_id, agg_seq) WHERE state IN (ready, running)'
BEGIN;
CREATE INDEX job_open ON job (consumer, aggregate_id, agg_seq) WHERE state IN ('ready', 'running');
ANALYZE job;
:E :CLAIM2;
ROLLBACK;
\echo '=== F2 relay head select with a partial index in id order on unpublished events (a backlog of published=NULL rows exists: none right now, so the unpublished set is EMPTY)'
SELECT count(*) AS unpublished_now FROM outbox WHERE published_at IS NULL;
```

`09c_fix2.sql`

```sql
SET search_path = ev, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\set HEADS 'SELECT o.id FROM outbox o WHERE o.published_at IS NULL AND NOT EXISTS (SELECT 1 FROM outbox e WHERE e.aggregate_id = o.aggregate_id AND e.published_at IS NULL AND e.agg_seq < o.agg_seq) ORDER BY o.id LIMIT 100 FOR UPDATE SKIP LOCKED'
BEGIN;
WITH x AS (SELECT n, 1 + floor(random() * 20000 + n * 0)::bigint AS cid FROM generate_series(1, 5000) n),
     y AS (SELECT cid, row_number() OVER (PARTITION BY cid ORDER BY n) AS r FROM x)
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload) SELECT y.cid, c.next_seq - 1 + y.r, 'order_placed', '{"order_id": 0, "amount": 5.00}' FROM y JOIN customer c ON c.id = y.cid;
ANALYZE outbox;
\echo '=== F2a relay head select, 5,000 unpublished events, existing indexes only'
:E :HEADS;
CREATE INDEX outbox_unpublished_id ON outbox (id) WHERE published_at IS NULL;
ANALYZE outbox;
\echo '=== F2b the same with a partial index on (id) WHERE published_at IS NULL'
:E :HEADS;
ROLLBACK;
SELECT count(*) AS unpublished_after_rollback FROM outbox WHERE published_at IS NULL;
SELECT count(*) AS leftover_index FROM pg_indexes WHERE indexname = 'outbox_unpublished_id';
```

### A.8 Maintenance: drain, bloat, vacuum, purge

`10_maint.sql`

```sql
SET search_path = ev, public;
\echo '=== M0 fillfactor and baseline'
SELECT reloptions FROM pg_class WHERE oid = 'ev.job'::regclass;
SELECT pg_stat_reset_single_table_counters('ev.job'::regclass);
SELECT pg_size_pretty(pg_relation_size('ev.job')) AS heap_before_drain, pg_size_pretty(pg_relation_size('ev.job_ready')) AS job_ready, pg_size_pretty(pg_relation_size('ev.job_open')) AS job_open;
\echo '=== M1 drain: one session, real claim/process in a loop (60,000 ready jobs)'
DO $$ DECLARE r record; n int; total int := 0; res text; BEGIN
  FOR i IN 1..2 LOOP
    LOOP
      n := 0;
      FOR r IN SELECT job_id, lease_token FROM ev.claim(CASE i WHEN 1 THEN 'projector' ELSE 'mailer' END, 'maint', 200) LOOP
        res := ev.process(r.job_id, r.lease_token, 'maint'); n := n + 1; total := total + 1;
      END LOOP;
      EXIT WHEN n = 0;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'processed=%', total;
END $$;
SELECT pg_stat_force_next_flush();
SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2;
SELECT n_tup_ins, n_tup_upd, n_tup_hot_upd, n_dead_tup FROM pg_stat_user_tables WHERE relid = 'ev.job'::regclass;
SELECT dead_tuple_count, round(dead_tuple_percent::numeric, 1) AS dead_pct, round(free_percent::numeric, 1) AS free_pct, pg_size_pretty(table_len) AS table_len FROM pgstattuple('ev.job');
SELECT pg_size_pretty(pg_relation_size('ev.job')) AS heap, pg_size_pretty(pg_relation_size('ev.job_ready')) AS job_ready, pg_size_pretty(pg_relation_size('ev.job_open')) AS job_open, pg_size_pretty(pg_relation_size('ev.job_running')) AS job_running;
VACUUM (VERBOSE, INDEX_CLEANUP on) job;
SELECT dead_tuple_count, round(dead_tuple_percent::numeric, 1) AS dead_pct, round(free_percent::numeric, 1) AS free_pct, pg_size_pretty(table_len) AS table_len FROM pgstattuple('ev.job');
SELECT pg_size_pretty(pg_relation_size('ev.job')) AS heap, pg_size_pretty(pg_relation_size('ev.job_ready')) AS job_ready, pg_size_pretty(pg_relation_size('ev.job_open')) AS job_open;
\echo '=== M2 purge: everything done, in batches of 100,000 via purge_done'
SELECT count(*) AS done_jobs, min(finished_at) IS NOT NULL AS has_finished FROM job WHERE state = 'done';
SELECT pg_get_function_arguments('ev.purge_done'::regproc) AS args;
DO $$ DECLARE n int; k int := 0; t bigint := 0; BEGIN LOOP n := ev.purge_done(now() + interval '1 minute', 100000); EXIT WHEN n = 0; k := k + 1; t := t + n; END LOOP; RAISE NOTICE 'batches=% purged=%', k, t; END $$;
SELECT count(*) AS jobs_left, (SELECT count(*) FROM handled) AS handled_left FROM job;
SELECT pg_size_pretty(pg_relation_size('ev.job')) AS heap_after_purge_before_vacuum;
SELECT dead_tuple_count, round(dead_tuple_percent::numeric, 1) AS dead_pct FROM pgstattuple('ev.job');
VACUUM (ANALYZE) job;
SELECT pg_size_pretty(pg_relation_size('ev.job')) AS heap_after_vacuum, pg_size_pretty(pg_relation_size('ev.job_pkey')) AS pkey, pg_size_pretty(pg_relation_size('ev.job_consumer_outbox_id_key')) AS uniq;
\echo '=== M3 what the purge costs the verification (Q25 in the suite)'
SELECT count(*) AS drift_rows FROM projection_drift();
```

### A.9 Nightly audit and its mutations

`11_audit.sql`

```sql
-- Nightly audit: returns rows ONLY when something is wrong. Installed by the owner role; read-only.
SET ROLE ev_owner;
SET search_path = ev, public;
CREATE FUNCTION audit(p_grace interval DEFAULT '5 minutes', p_stale interval DEFAULT '15 minutes', p_since timestamptz DEFAULT now() - interval '7 days')
RETURNS TABLE (check_id text, detail text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ev, pg_temp AS $$
  SELECT 'A1 running past lease + grace', count(*) || ' jobs, oldest lease ' || min(lease_until)::text
    FROM job WHERE state = 'running' AND lease_until < now() - p_grace HAVING count(*) > 0
  UNION ALL
  SELECT 'A2 ready for too long', count(*) || ' jobs, oldest run_at ' || min(run_at)::text
    FROM job WHERE state = 'ready' AND run_at < now() - p_stale HAVING count(*) > 0
  UNION ALL
  SELECT 'A3 dead jobs waiting for a human', count(*) || ' jobs' FROM job WHERE state = 'dead' HAVING count(*) > 0
  UNION ALL
  SELECT 'A4 unpublished events too old', count(*) || ' events, oldest ' || min(created_at)::text
    FROM outbox WHERE published_at IS NULL AND created_at < now() - p_stale HAVING count(*) > 0
  UNION ALL
  SELECT 'A5 published event without job or marker', count(*) || ' (event, consumer) pairs'
    FROM outbox o JOIN subscription s ON s.kind = o.kind
   WHERE o.published_at >= p_since
     AND NOT EXISTS (SELECT 1 FROM job j WHERE j.outbox_id = o.id AND j.consumer = s.consumer)
     AND NOT EXISTS (SELECT 1 FROM handled h WHERE h.outbox_id = o.id AND h.consumer = s.consumer)
  HAVING count(*) > 0
  UNION ALL
  SELECT 'A6 done job without effect marker', count(*) || ' jobs'
    FROM job j WHERE j.state = 'done' AND NOT EXISTS (SELECT 1 FROM handled h WHERE h.consumer = j.consumer AND h.outbox_id = j.outbox_id) HAVING count(*) > 0
  UNION ALL
  SELECT 'A7 hole in an aggregate sequence', count(*) || ' aggregates, first ' || min(aggregate_id)::text
    FROM (SELECT aggregate_id FROM outbox GROUP BY 1 HAVING count(*) <> max(agg_seq)) g HAVING count(*) > 0
  UNION ALL
  SELECT 'A8 projection differs from the effect markers', count(*) || ' customers, first ' || min(cid)::text
    FROM (SELECT coalesce(p.customer_id, e.cid) AS cid
            FROM customer_total p
            FULL JOIN (SELECT o.aggregate_id AS cid, count(*) AS n, sum((o.payload ->> 'amount')::numeric) AS t
                         FROM handled h JOIN outbox o ON o.id = h.outbox_id WHERE h.consumer = 'projector' GROUP BY 1) e ON e.cid = p.customer_id
           WHERE p.orders IS DISTINCT FROM e.n OR p.total IS DISTINCT FROM e.t) d HAVING count(*) > 0
  UNION ALL
  SELECT 'A9 function without a pinned search_path or open to PUBLIC', string_agg(p.proname, ', ' ORDER BY p.proname)
    FROM pg_proc p WHERE p.pronamespace = 'ev'::regnamespace
     AND (NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')
          OR p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
    HAVING count(*) > 0
  UNION ALL
  SELECT 'A10 unexpected table privilege', string_agg(r.rolname || ' on ' || c.relname, ', ' ORDER BY r.rolname, c.relname)
    FROM pg_class c JOIN pg_roles r ON r.rolname IN ('ev_producer', 'ev_worker', 'ev_ops')
   WHERE c.relnamespace = 'ev'::regnamespace AND c.relkind IN ('r', 'p')
     AND ((r.rolname <> 'ev_ops' AND has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE'))
          OR (r.rolname = 'ev_ops' AND has_table_privilege(r.oid, c.oid, 'INSERT,UPDATE,DELETE')))
    HAVING count(*) > 0
  UNION ALL
  SELECT 'A11 object in ev not owned by ev_owner', string_agg(c.relname, ', ' ORDER BY c.relname)
    FROM pg_class c WHERE c.relnamespace = 'ev'::regnamespace AND c.relkind IN ('r', 'p', 'S', 'v') AND pg_get_userbyid(c.relowner) <> 'ev_owner' HAVING count(*) > 0
$$;
REVOKE ALL ON FUNCTION audit(interval, interval, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit(interval, interval, timestamptz) TO ev_ops;
RESET ROLE;
```

`12_audit_tests.sql`

```sql
\set ON_ERROR_STOP off
SET search_path = ev, public;
\echo '=== AU0 clean state'
SELECT * FROM audit();
\echo '=== AU1 the audit as ev_ops (execute right) and as ev_worker (no right)'
BEGIN; SET LOCAL ROLE ev_ops; SELECT count(*) AS rows_seen_by_ops FROM audit(); ROLLBACK;
BEGIN; SET LOCAL ROLE ev_worker; SELECT count(*) FROM audit(); ROLLBACK;
\echo '=== AU2 one defect at a time, each inside a transaction that is rolled back'
\set AUD 'SELECT check_id, detail FROM audit()'
BEGIN; -- A1
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, published_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() FROM outbox WHERE aggregate_id = 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state, attempts, lease_until, lease_token, locked_by) SELECT id, 'mailer', aggregate_id, agg_seq, kind, payload, 'running', 1, now() - interval '1 hour', 1, 'ghost' FROM outbox WHERE aggregate_id = 1 ORDER BY agg_seq DESC LIMIT 1;
\echo '--- m_a1: running job, lease an hour old (the event also lacks the projector job and marker, so A5 fires as well)'
:AUD;
ROLLBACK;
BEGIN; -- A2
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, published_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() FROM outbox WHERE aggregate_id = 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, run_at) SELECT id, 'mailer', aggregate_id, agg_seq, kind, payload, now() - interval '1 hour' FROM outbox WHERE aggregate_id = 1 ORDER BY agg_seq DESC LIMIT 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, run_at) SELECT id, 'projector', aggregate_id, agg_seq, kind, payload, now() FROM outbox WHERE aggregate_id = 1 ORDER BY agg_seq DESC LIMIT 1;
\echo '--- m_a2: a ready job an hour overdue (both subscribers have a job, so A5 stays quiet)'
:AUD;
ROLLBACK;
BEGIN; -- A3
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, published_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() FROM outbox WHERE aggregate_id = 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state, attempts, finished_at, last_error) SELECT id, 'mailer', aggregate_id, agg_seq, kind, payload, 'dead', 5, now(), 'boom' FROM outbox WHERE aggregate_id = 1 ORDER BY agg_seq DESC LIMIT 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload) SELECT id, 'projector', aggregate_id, agg_seq, kind, payload FROM outbox WHERE aggregate_id = 1 ORDER BY agg_seq DESC LIMIT 1;
\echo '--- m_a3: a dead job'
:AUD;
ROLLBACK;
BEGIN; -- A4
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, created_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() - interval '1 hour' FROM outbox WHERE aggregate_id = 1;
\echo '--- m_a4: an unpublished event an hour old'
:AUD;
ROLLBACK;
BEGIN; -- A5
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, published_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() FROM outbox WHERE aggregate_id = 1;
\echo '--- m_a5: published, but no job and no marker'
:AUD;
ROLLBACK;
BEGIN; -- A6
INSERT INTO outbox (aggregate_id, agg_seq, kind, payload, published_at) SELECT 1, max(agg_seq) + 1, 'order_placed', '{"amount": 1}', now() FROM outbox WHERE aggregate_id = 1;
INSERT INTO job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload, state, attempts, finished_at) SELECT id, c, aggregate_id, agg_seq, kind, payload, 'done', 1, now() FROM outbox, (VALUES ('mailer'), ('projector')) v(c) WHERE aggregate_id = 1 AND agg_seq = (SELECT max(agg_seq) FROM outbox WHERE aggregate_id = 1);
\echo '--- m_a6: two done jobs without effect markers (A8 does not fire: the markers are absent on both sides)'
:AUD;
ROLLBACK;
BEGIN; -- A7
DELETE FROM handled WHERE outbox_id = (SELECT id FROM outbox WHERE aggregate_id = 7 AND agg_seq = 1);
DELETE FROM outbox WHERE aggregate_id = 7 AND agg_seq = 1;
\echo '--- m_a7: event 1 of customer 7 deleted (its markers too)'
:AUD;
ROLLBACK;
BEGIN; -- A8
UPDATE customer_total SET orders = orders + 1 WHERE customer_id = 9;
\echo '--- m_a8: projection says one order more'
:AUD;
ROLLBACK;
BEGIN; -- A9
CREATE FUNCTION ev.ghost() RETURNS int LANGUAGE sql AS 'SELECT 1';
ALTER FUNCTION ev.claim(text, text, integer, interval) RESET search_path;
\echo '--- m_a9: a new function with default grants and no pin, and claim() unpinned'
:AUD;
ROLLBACK;
BEGIN; -- A10
GRANT SELECT ON ev.job TO ev_worker; GRANT UPDATE ON ev.customer TO ev_ops;
\echo '--- m_a10: two grants that the design forbids'
:AUD;
ROLLBACK;
BEGIN; -- A11
ALTER TABLE ev.job_log OWNER TO postgres;
\echo '--- m_a11: job_log (which the audit does not read) owned by the superuser'
:AUD;
ROLLBACK;
BEGIN; -- A11b
ALTER TABLE ev.handled OWNER TO postgres;
\echo '--- m_a11b: handled (which the audit reads) owned by the superuser: the definer can no longer read it'
:AUD;
ROLLBACK;
\echo '=== AU3 after all rollbacks'
SELECT count(*) AS audit_rows FROM audit();
SELECT count(*) AS leftover_ghost FROM pg_proc WHERE proname = 'ghost';
```

### A.10 Migration demo

`13_migration.sql`

```sql
\set ON_ERROR_STOP on
SET search_path = ev, public;
\echo '=== G0 start: audit rows, job rows, event rows'
SELECT (SELECT count(*) FROM audit()) AS audit_rows, (SELECT count(*) FROM job) AS jobs, (SELECT count(*) FROM outbox) AS events;
SET ROLE ev_owner;
\echo '=== G1 new subscriber: register, then backfill in batches of 50,000 events (idempotent)'
INSERT INTO subscription (consumer, kind) VALUES ('auditor', 'order_placed');
CREATE FUNCTION pg_temp.backfill(p_lo bigint, p_hi bigint) RETURNS int LANGUAGE sql AS $$
  WITH ins AS (
    INSERT INTO ev.job (outbox_id, consumer, aggregate_id, agg_seq, kind, payload)
    SELECT o.id, 'auditor', o.aggregate_id, o.agg_seq, o.kind, o.payload FROM ev.outbox o
     WHERE o.id > p_lo AND o.id <= p_hi AND o.published_at IS NOT NULL AND o.kind = 'order_placed'
     ORDER BY o.id
    ON CONFLICT (consumer, outbox_id) DO NOTHING RETURNING 1)
  SELECT count(*)::int FROM ins $$;
SELECT min(id) - 1 AS lo, max(id) AS hi FROM outbox \gset
SELECT g AS batch_lo, pg_temp.backfill(g, least(g + 50000, :hi)) AS inserted FROM generate_series(:lo, :hi - 1, 50000) g;
\echo '--- second pass over the same range (must insert 0)'
SELECT sum(pg_temp.backfill(g, least(g + 50000, :hi))) AS inserted_again FROM generate_series(:lo, :hi - 1, 50000) g;
SELECT count(*) AS auditor_jobs, count(DISTINCT outbox_id) AS distinct_events, (SELECT count(*) FROM outbox) AS events FROM job WHERE consumer = 'auditor';
\echo '--- order of job ids against agg_seq for the backfilled jobs (inversions, must be 0)'
SELECT count(*) AS inversions FROM (SELECT agg_seq, lag(agg_seq) OVER (PARTITION BY aggregate_id ORDER BY id) AS prev FROM job WHERE consumer = 'auditor') x WHERE prev > agg_seq;
RESET ROLE;
VACUUM (ANALYZE) job;
\echo '=== G2 add a column with a constant default (expand step)'
SELECT pg_relation_filenode('ev.job') AS filenode_before \gset
SET ROLE ev_owner;
ALTER TABLE ev.job ADD COLUMN priority smallint NOT NULL DEFAULT 0;
RESET ROLE;
SELECT pg_relation_filenode('ev.job') = :filenode_before AS same_file_after_constant_default, (SELECT count(*) FROM ev.job WHERE priority = 0) AS rows_reading_default;
\echo '--- contrast: a volatile default rewrites the table (inside a transaction that is rolled back)'
BEGIN;
SET LOCAL ROLE ev_owner;
ALTER TABLE ev.job ADD COLUMN scratch double precision NOT NULL DEFAULT random();
SELECT pg_relation_filenode('ev.job') = :filenode_before AS same_file_after_volatile_default;
ROLLBACK;
SELECT count(*) AS scratch_columns_left FROM pg_attribute WHERE attrelid = 'ev.job'::regclass AND attname = 'scratch' AND NOT attisdropped;
\echo '=== G3 add the state paused: NOT VALID then VALIDATE'
SET ROLE ev_owner;
ALTER TABLE ev.job DROP CONSTRAINT job_state_check, ADD CONSTRAINT job_state_check CHECK (state IN ('ready', 'running', 'done', 'dead', 'paused')) NOT VALID;
SELECT convalidated FROM pg_constraint WHERE conname = 'job_state_check' AND conrelid = 'ev.job'::regclass;
ALTER TABLE ev.job VALIDATE CONSTRAINT job_state_check;
SELECT convalidated FROM pg_constraint WHERE conname = 'job_state_check' AND conrelid = 'ev.job'::regclass;
RESET ROLE;
\echo '=== G4 the trap: a paused job does not block the later jobs of its aggregate (rolled back)'
SELECT aggregate_id AS agg FROM job WHERE consumer = 'auditor' GROUP BY 1 HAVING count(*) >= 3 ORDER BY 1 LIMIT 1 \gset
SELECT id AS first_id, agg_seq AS first_seq FROM job WHERE consumer = 'auditor' AND aggregate_id = :agg ORDER BY agg_seq LIMIT 1 \gset
BEGIN;
UPDATE job SET state = 'paused' WHERE id = :first_id;
SELECT count(*) AS claimed, min(agg_seq) AS first_claimed_seq, :first_seq AS paused_seq FROM (SELECT * FROM claim('auditor', 'g4', 100000) WHERE aggregate_id = :agg) c;
ROLLBACK;
\echo '=== G5 the fix: paused blocks too; swap the partial index without blocking writes'
CREATE INDEX CONCURRENTLY job_open_v2 ON ev.job (consumer, aggregate_id, agg_seq) WHERE state IN ('ready', 'running', 'paused');
SET ROLE ev_owner;
DO $m$ DECLARE d text := pg_get_functiondef('ev.claim(text,text,integer,interval)'::regprocedure); n text := replace(d, 'e.state IN (''ready'', ''running'')', 'e.state IN (''ready'', ''running'', ''paused'')');
BEGIN IF n = d THEN RAISE EXCEPTION 'MIGRATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
RESET ROLE;
DROP INDEX CONCURRENTLY ev.job_open;
ALTER INDEX ev.job_open_v2 RENAME TO job_open;
SELECT indexdef FROM pg_indexes WHERE schemaname = 'ev' AND indexname = 'job_open';
SELECT pg_get_userbyid(proowner) AS claim_owner, proacl, proconfig FROM pg_proc WHERE oid = 'ev.claim(text,text,integer,interval)'::regprocedure;
BEGIN;
UPDATE job SET state = 'paused' WHERE id = :first_id;
SELECT count(*) AS claimed_for_that_aggregate FROM (SELECT * FROM claim('auditor', 'g5', 100000) WHERE aggregate_id = :agg) c;
ROLLBACK;
\echo '--- the plan of the claim check still uses the swapped index'
SET max_parallel_workers_per_gather = 0; SET jit = off;
BEGIN;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT c.id FROM job c WHERE c.consumer = 'auditor' AND c.state = 'ready' AND c.run_at <= now() AND NOT EXISTS (SELECT 1 FROM job e WHERE e.consumer = c.consumer AND e.aggregate_id = c.aggregate_id AND e.state IN ('ready', 'running', 'paused') AND e.agg_seq < c.agg_seq) ORDER BY c.run_at, c.id LIMIT 10 FOR UPDATE SKIP LOCKED;
ROLLBACK;
\echo '=== G6 state after the migration'
SELECT (SELECT count(*) FROM audit()) AS audit_rows;
SELECT count(*) AS invalid_indexes FROM pg_index WHERE NOT indisvalid AND indrelid = 'ev.job'::regclass;
SELECT consumer, state, count(*) FROM job GROUP BY 1, 2 ORDER BY 1, 2;
```

`13b_migrate_structure.sql`

```sql
-- the structural steps of 13_migration.sql without the subscriber backfill
\set ON_ERROR_STOP on
SET search_path = ev, public;
SET ROLE ev_owner;
ALTER TABLE ev.job ADD COLUMN priority smallint NOT NULL DEFAULT 0;
ALTER TABLE ev.job DROP CONSTRAINT job_state_check, ADD CONSTRAINT job_state_check CHECK (state IN ('ready', 'running', 'done', 'dead', 'paused')) NOT VALID;
ALTER TABLE ev.job VALIDATE CONSTRAINT job_state_check;
RESET ROLE;
CREATE INDEX CONCURRENTLY job_open_v2 ON ev.job (consumer, aggregate_id, agg_seq) WHERE state IN ('ready', 'running', 'paused');
SET ROLE ev_owner;
DO $m$ DECLARE d text := pg_get_functiondef('ev.claim(text,text,integer,interval)'::regprocedure); n text := replace(d, 'e.state IN (''ready'', ''running'')', 'e.state IN (''ready'', ''running'', ''paused'')');
BEGIN IF n = d THEN RAISE EXCEPTION 'MIGRATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
RESET ROLE;
DROP INDEX CONCURRENTLY ev.job_open;
ALTER INDEX ev.job_open_v2 RENAME TO job_open;
```
