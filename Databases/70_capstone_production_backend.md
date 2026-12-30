---
layout: default
title: "Lesson 70 — Capstone 6: Production-Grade PostgreSQL Backend"
---

# Lesson 70 — Capstone 6: Production-Grade PostgreSQL Backend

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 6 of 6 (Module 23 complete)
**Prerequisites:** [Lesson 07](07_temporal_types_time_zones.md) (time zones, ranges), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (audit, temporal data), [Lesson 29](29_functions_procedures_triggers.md) (functions, triggers), [Lesson 31](31_composite_partial_expression_indexes.md) and [Lesson 32](32_gin_gist_brin_hash.md) (partial indexes, GiST), [Lesson 35](35_explain_and_cost_model.md) (reading plans), [Lesson 38](38_transactions_acid.md) to [Lesson 43](43_optimistic_pessimistic_patterns.md) (transactions, isolation, MVCC, locks, optimistic concurrency), [Lesson 48](48_roles_privileges_rls.md) and [Lesson 49](49_injection_secure_functions_encryption.md) (privileges, secure functions), [Lesson 50](50_connections_pooling_monitoring.md) (connections, timeouts), [Lesson 51](51_backup_pitr_replication.md) (backup), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 56](56_node_typescript_drivers_pools.md) (drivers), and the method of [Lesson 65](65_capstone_ecommerce.md) to [Lesson 69](69_capstone_event_processing.md).
**Next:** none. This is the last lesson of the course (see [roadmap](00_roadmap.md)).

**Scope:** the **backend of a room-booking service**, as a PostgreSQL schema plus a function API: a **no-double-booking invariant enforced by the database itself** (a range type and an exclusion constraint), **idempotent** creation, **optimistic** cancellation, **keyset** pagination, an **audit trail**, **least-privilege** roles with **timeouts** that were tested over real logins, a **migration runner** that two deployers can start at once, a **restore drill**, and a **nightly audit** that was itself mutation-tested. The earlier capstones each stressed one family of problems; this one asks which of those guarantees survive when the pieces are put behind one API, and where they do not.

**How to use this capstone.** Sections 1–13 are a tested reference design that states where it is weak. Section 14 contains open problems with acceptance criteria and **no worked solutions**; those are the real capstone work. Appendix A has every script, so you can rebuild the lab.

**About the outputs:** everything ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 65 of 65 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The cluster was found stopped at the start of this lesson and restarted with its start script. Meridian was intact.
- **Side effects, all removed.** A schema `bk`; roles `bk_owner` and `bk_ops` (`NOLOGIN`) and `bk_api` (`LOGIN`, with three role-level settings); the extension `btree_gist`; and, during the restore drill, two scratch databases. At the end I dropped the schema `CASCADE`, the three roles and the extension and checked: only the schema `public` remains, no `bk_*` role, no role settings, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, databases `meridian, meridian_icu, postgres`, Meridian still **200,000** orders with `sum(total)` **50,992,320.00**, `wal_level = replica`, `session_replication_role = origin`, no other sessions.
- **The schema was built several times and numbers belong to different states.**
  1. The first install ran the suite, the mutations, the first concurrency runs, the plans, the login checks, the migration demo, the audit tests and the restore drill. The concurrency runs found a **deadlock** (section 7) and I changed `create_booking` **in place**; the pre-fix text is kept as `02_functions_first_design.sql`.
  2. That lab was then dropped and **rebuilt from the final scripts** (Appendix A): the suite (**65/65**), four mutations, the migration chain, the suite again, the audit, **all concurrency experiments, the plans, the login checks and the audit mutation tests** were rerun on it. **The numbers in sections 5, 7, 8 and 11 come from the rebuilt lab** and are the ones quoted. Two exceptions are labelled: the **mutation table's** first column of results (section 11.2: the full 15-mutant run was made on the first install; on the rebuilt lab I reran m02, m05, m15, m16 and the suite) and the **restore drill** (section 12: first install, migrated to version 7, 605,356 booking rows).
  3. The rebuilt lab is **not clean**: it has the rows that the experiments committed (about 2,100 bookings), so table sizes in the plans (602,169 rows) are larger than the seed's 600,000.
- **Seed and settings.** `setseed(0.70)`; 50 rooms, 20,000 members, 600,000 bookings in two-hour slots from 2024-01-01 to September 2026, 15 % cancelled; every seeded room is booked **in the past**, so all test and experiment data uses dates in 2031–2043. The seed disables the audit trigger while loading, so the seeded bookings have **no** history rows (tests and invariants that read history are restricted to `id > 600000`). Plan sessions used `max_parallel_workers_per_gather = 0` and `jit = off`.
- **Mutants were applied live** to functions and a constraint in the concurrency experiments and restored; for E1b, E2b and E4m I compared the `md5` of the function source before and after (**identical**). One earlier run crashed in the middle of E1b and left the constraint dropped and a mutant function installed; I restored both by hand (the function from the final script, checked by its ACL, owner and the presence of the lock call) and reran everything.
- **Wrong or weak things that I found and kept visible:**
  - **A real bug found by concurrency, not by tests.** All 65 tests passed while `create_booking` could **deadlock** under concurrent overlapping inserts (section 7.2). The fix is a per-room advisory lock; a mutant without it produced **58** deadlocks in a run of 2,400 calls.
  - **Test and script flaws.** The first suite run had script errors (a wrong `search_path` in the header, a misplaced mutation include, a missing `= 1`, an operator-precedence slip, a check that read a table as the wrong role, and a pagination test on a member who already had seeded bookings). The concurrency script had short idempotency keys (refused with `BK400`), reused keys across runs (`BK409`), no barrier (so the first E2b showed no race), and a **hard-coded room in its restore step**. My audit mutation for A6 assumed the pre-migration state and failed after the migrations (I made it relative and reran it).
  - **Mutation m12 is ungraded.** It aborts the harness (an uncaught `CHECK` error in an unguarded call). m05 aborted once on the first install after the migration (138 error lines) and **graded normally on the rebuilt lab** (2 failures, in both states); I did not find out what differed.
  - **The audit cannot report its own loss of access** (section 17), and **the client can override its own timeouts** (section 8).
  - **Not tested:** point-in-time recovery, a connection pooler, replicas, `pg_stat_statements`, a killed server or worker, lock levels during migrations, a hot restore under load, and **all timings**.
- **No timings.** Costs are **buffer counts** (`hit + read` of the top plan node, planning excluded) and plan shapes. Whether a block is a "read" or a "hit" depends on the cache state. The only durations quoted (the migration runners, the restore drill) are wall-clock figures from one run and carry no claim.

---

## 0. Retrieval warm-up

1. In Lesson 40, why can two transactions at `READ COMMITTED` both pass an "is the room free?" check and both insert?
2. In Lesson 32, what does a GiST index with the operator class for ranges support that a B-tree on two columns cannot?
3. In Lesson 43, what does a `version` column in `WHERE id = $1 AND version = $2` achieve, and what does an `UPDATE` that matches **zero** rows tell the caller?
4. In Lesson 49, why must a `SECURITY DEFINER` function pin its `search_path`?
5. Predict: two requests carry the same idempotency key and the same payload and arrive at the same instant. How many bookings exist afterwards, and what does the second caller receive? (Answer in 7.1.)

---

## 1. Requirements

### 1.1 Functional

1. **Book** a room for a time range on behalf of a member. A booking is **confirmed** or the answer is **conflict**.
2. **Never double-book:** two confirmed bookings of one room never overlap, whatever the interleaving of requests.
3. **Idempotent creation:** a client that retries a request with the same key gets the **same answer** and creates **nothing** new; the same key with a **different** request is an error.
4. **Cancel** a booking, only by its owner, only if the caller's `version` is current (optimistic concurrency). A stale version is refused and the current version is returned.
5. **List** a member's bookings, newest first, **page by page** without skipping or repeating rows when new bookings arrive.
6. **Availability:** list the confirmed bookings of a room in a window.
7. **Audit:** every insert and update of a booking leaves a history row naming the actor.
8. **Operate:** health and readiness probes, retention of idempotency keys, schema migrations that can be applied by two deployers at once, a restore procedure, and a **nightly audit** that returns rows only when something is wrong.

### 1.2 Non-functional

- **Correctness over throughput:** the double-booking rule is enforced by a **constraint**, not by application code ([Standard] constraints; the exclusion constraint is **[PG]**).
- **Bounded damage:** the API role has a statement timeout, a lock timeout and an idle-in-transaction timeout, **tested over a real login** (section 8).
- **Least privilege:** the application role has no table privileges at all; it can only execute the API functions.
- **Recoverable:** a dump can be restored into an empty database and verified (section 12).
- **Observable:** one probe answers "is the migrated version here?", one audit answers "is any invariant broken or any control drifted?"
- **No claim about speed.** The lab shows plan shapes and buffer counts only.

### 1.3 Assumptions and exclusions

- One primary, one database, no pooler, no replicas. The application connects as `bk_api` and calls functions; it never issues table statements.
- Rooms are static (50 rows). Members exist already (identity and login are someone else's problem).
- No holds, no waitlists, no recurring bookings, no payments, no multi-tenancy (these are tasks in section 14).
- Times are `timestamptz`; a booking is a half-open range `[start, end)`, so a booking that starts exactly when another ends **does not conflict** (test A09).
- A booking lasts at most **8 hours**; this is a business rule, enforced by a `CHECK`.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
    ROOM ||--o{ BOOKING : "is booked in"
    MEMBER ||--o{ BOOKING : "makes"
    MEMBER ||--o{ IDEMPOTENCY : "sends"
    BOOKING ||--o{ BOOKING_LOG : "is recorded by"
    ROOM { int id PK }
    MEMBER { bigint id PK }
    BOOKING { bigint id PK
              tstzrange during
              text status
              int version }
    IDEMPOTENCY { bigint member_id PK
                  text key PK
                  text request_hash
                  jsonb response }
    BOOKING_LOG { bigserial id PK
                  bigint booking_id
                  text op
                  text actor }
    SCHEMA_MIGRATION { int version PK
                       text checksum }
```

`schema_migration` stands alone: it describes the schema, not the data.

### 2.2 Design decisions

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Time span | one `tstzrange` column, `[)` | `start_at`, `end_at` columns | The overlap operator `&&` and the exclusion constraint need a range; two columns need hand-written, easy-to-get-wrong overlap predicates |
| Double-booking rule | `EXCLUDE USING gist (room_id WITH =, during WITH &&) WHERE (status = 'confirmed')` | a check inside the function; `SELECT ... FOR UPDATE` on the room | The constraint holds for **every** writer (tests C07, I01); a check in the function holds only for callers of the function (experiment E1b) |
| Cancellation | `status = 'cancelled'` row kept | `DELETE` | The slot becomes free (the constraint is partial) and the history stays |
| Concurrency on cancel | `version` column, `WHERE version = $expected` | row lock on read | The caller already holds a version from its read; no lock held across a user think-time |
| Retry safety | `idempotency (member_id, key)` with a **request hash** and the stored **response** | trusting the client not to retry | Mobile clients and proxies retry; the key must be bound to the request it was first used with |
| Audit | an `AFTER` trigger writing `booking_log` with the actor from a transaction-local setting | application logging | The trigger sees writes by **any** path; the actor is only as good as the API that sets it |
| Access | functions only, tables closed to `bk_api` | table grants plus row security | The application's surface is six functions; it cannot run an unplanned statement |

### 2.3 Grain

- `booking`: **one reservation of one room for one time range by one member** (its status and version change).
- `idempotency`: **one client request key of one member**.
- `booking_log`: **one change (insert or update) of one booking**.
- `schema_migration`: **one applied migration**.

---

## 3. Schema design and constraints

The full DDL is Appendix A.2. Every mechanism below is paired with the test that fails when it is removed:

| Mechanism | What it enforces | Test that proves it |
|---|---|---|
| `booking_no_overlap` `EXCLUDE USING gist` (partial: `status = 'confirmed'`) | no two confirmed bookings of a room overlap | C07 (single session), I01 (data), **E1** (concurrent); mutants m02, m05 |
| `booking_during_shape` `CHECK` | bounded, lower inclusive, upper exclusive, ends after it starts, at most 8 hours | C01–C04; mutants m10, m12 |
| `status IN ('confirmed','cancelled')`, `version > 0` | legal states | C05, C06 |
| `member.email` lower-case and shaped | one spelling per e-mail | C11, C12 |
| `idempotency` primary key `(member_id, key)` and `length(key) BETWEEN 8 AND 64` | one row per request key; refuses weak keys | C14, A10, A12 |
| `request_hash` comparison in `create_booking` | a key cannot be reused for a different request | A03; mutant m01 |
| `version` check in `cancel_booking` | no lost cancellation | V02, **E3**; mutant m03 |
| `member_id` check in `cancel_booking` | only the owner cancels | V04; mutant m04 |
| trigger `booking_audit` | every insert and update is logged with an actor | H01–H04; mutant m09 |
| revoked `PUBLIC`, grants only on functions | the API role cannot touch tables | S02–S05, S09; mutant m07 |
| pinned `search_path` on every function | no object substitution through `pg_temp` | S10; mutant m08 |

Two design notes:

- **The constraint is partial.** Because a cancelled booking is excluded, a cancelled slot can be booked again (V05) and cancelled rows may overlap each other and confirmed ones (C09). Mutant m05 removes the `WHERE`: 2 tests fail (C09, V05), and in a real system the symptom would be "I cannot re-book a slot I cancelled".
- **Boundaries are part of the contract.** `[)` makes a 10:00–11:00 booking and an 11:00–12:00 booking compatible; mutant m12 (closed upper bound) is the case where the test harness itself aborted, so **that mutant is ungraded**.

---

## 4. SQL implementation

The schema has ten functions: six for the application (`create_booking`, `cancel_booking`, `list_bookings`, `availability`, `ready`, `health`), three operational (`purge_idempotency`, `apply_migration`, `audit`) and the trigger function `booking_audit`; all are `SECURITY DEFINER` with `SET search_path = bk, pg_temp` except `apply_migration`, which runs with its caller's rights (the migration owner). The heart is `create_booking` (Appendix A.3):

```sql
-- 1. validate: key length (BK400), range (BK401), member and room exist (BK404)
-- 2. record who is acting, for the audit trigger (transaction-local)
PERFORM set_config('bk.actor', 'member:' || p_member, true);
-- 3. claim the idempotency key FIRST
v_hash := md5(p_room || '|' || extract(epoch FROM p_start) || '|' || extract(epoch FROM p_end));
INSERT INTO idempotency (member_id, key, request_hash) VALUES (p_member, p_key, v_hash) ON CONFLICT DO NOTHING;
GET DIAGNOSTICS n = ROW_COUNT;
IF n = 0 THEN  -- somebody used this key: replay, or refuse a different request (BK409)
  ...
END IF;
-- 4. serialize bookings of ONE room (see 7.2: without it, overlapping inserts can deadlock)
PERFORM pg_advisory_xact_lock(7001, p_room);
-- 5. insert; the exclusion constraint decides
BEGIN
  INSERT INTO booking (...) VALUES (...) RETURNING id INTO v_id;
  v_resp := jsonb_build_object('result', 'confirmed', 'booking_id', v_id, 'version', 1);
EXCEPTION WHEN exclusion_violation THEN
  v_resp := jsonb_build_object('result', 'conflict');
END;
-- 6. store the response under the key; return it
UPDATE idempotency SET response = v_resp WHERE member_id = p_member AND key = p_key;
```

Points worth defending:

- **The key row is inserted before anything else**, with `INSERT ... ON CONFLICT DO NOTHING` and `GET DIAGNOSTICS ... ROW_COUNT`. A concurrent request with the same key **waits** on the unique index until the first transaction ends, then finds the stored response (E2). The "obvious" version, `SELECT` the key and insert if absent, is mutant m15: **0 test failures** (the suite is one session) and **15 unique violations** under 16 concurrent sessions (E2b).
- **A conflict is an answer, not an error.** `exclusion_violation` is caught, `conflict` is returned **and stored**, so a retry replays the same `conflict` (A05). The block with `EXCEPTION` is a subtransaction; that has a cost under load (Lesson 39) which I did not measure.
- **`cancel_booking` is one statement** that checks owner, version and status in its `WHERE`, so there is no read-then-write gap; only when it matches nothing does it read, to explain **why** (`not_found`, `version_conflict` with `current_version`, `already_cancelled`).
- **`list_bookings`** is a `STABLE` SQL function with `WHERE member_id = $1 AND ($2 IS NULL OR id < $2) ORDER BY id DESC LIMIT least(greatest($3,1),100)`: a **keyset** page, the cursor being the last id seen.
- **`ready(n)` and `health()`** are probes: `ready(7)` is true only if migration 7 or later is recorded (M07).

---

## 5. Complex queries and how they behaved

Plans are the function bodies run with `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)`, `max_parallel_workers_per_gather = 0`, `jit = off`, on the **rebuilt** lab (602,169 booking rows). "Buffers" is `hit + read` of the top node.

| Plan | Question | Buffers | Shape |
|---|---|---|---|
| P1a | availability of room 5 for one week (72 rows) | **10** | bitmap scan on `booking_no_overlap`, then a small sort |
| P1b | the same without `status = 'confirmed'` (84 rows) | **9,415** | sequential scan, **602,085** rows removed |
| P1c | availability for the whole of 2025 (3,703 rows) | **110** | bitmap scan on `booking_no_overlap` |
| P2a | a member's first page of 20 | **28** | `booking_member` index scan |
| P2b | the same with that index dropped (rolled-back transaction) | **9,418** | sequential scan plus sort |
| P3a | an admin page by `OFFSET 500000` | **155,256** | the primary key scanned for 500,020 rows |
| P3b | the same page by keyset (`id < 100001`) | **16** | primary key range |
| P4 | idempotency lookup | **2** | `idempotency_pkey` |
| P5 | one booking insert, including the exclusion check (rolled back) | **62** | insert plus the foreign-key and audit triggers |
| P6 | an insert into a busy slot | | `EXPLAIN ANALYZE` reports **only the exclusion error**, no plan |

What to take from it:

- **P1a vs P1b.** The partial exclusion index serves the availability query **only if the query repeats the index's predicate** (`status = 'confirmed'`). Without it the planner cannot use the index and reads the table: 10 against 9,415 buffers. An application that "simplifies" the query silently loses the index.
- **P1c changed shape between two states.** On the first install the same query was an **index-only scan** (151 buffers, 3,703 heap fetches); on the rebuilt lab, after the backfill and the experiments, it is a **bitmap scan** (110). I did not investigate the cause. The lesson is to **record the plan with its state**, not to trust a shape.
- **P2.** The index `(member_id, id DESC)` returns the first page in 28 buffers; without it, 9,418. It also serves the keyset cursor.
- **P3.** `OFFSET` pays for every skipped row (155,256 buffers to reach row 500,001); the keyset page costs 16 and does not grow with the page number. The price: you cannot jump to "page 25,000" without knowing a cursor.
- **P6** is a reminder that a refused statement has **no plan** to show; to see what the constraint costs when it refuses, you measure around it, which I did not do.
- The **audit's overlap check (A1)** is a self-join of the booking table over the exclusion index: **2,527,338 + 711 buffers** on this table. It is a nightly job, not a probe (section 12).

---

## 6. Indexing strategy

| Index | Serves | Size |
|---|---|---|
| `booking_no_overlap` (GiST, partial) | the constraint **and** the availability query | 48 MB |
| `booking_pkey` | lookups, the keyset cursor, the admin list | 23 MB |
| `booking_member (member_id, id DESC)` | a member's list and cursor | 26 MB |
| `idempotency_pkey (member_id, key)` | the key claim and replay | 272 kB |
| `idempotency_created (created_at)` | retention (`purge_idempotency`) | 104 kB |
| `booking_log_booking (booking_id)` | history of one booking | (not measured) |

- **The most valuable index is the one the constraint creates.** It is a write cost you pay for correctness and a read index you get for free (P1a).
- **Removing `booking_member` is catastrophic for the list** (P2b) and removing the status predicate is catastrophic for availability (P1b): two different mistakes with the same symptom, found only by reading plans.
- **Not built, and why:** an index on `(room_id, lower(during))` for the admin views (not needed by any listed query); a BRIN index on `created_at` (the table is not append-ordered once cancelled rows are updated). I did not test either.

---

## 7. Transaction design and concurrency

### 7.1 Design

Four mechanisms cooperate; each one answers a different race:

| Race | Mechanism | Where it lives |
|---|---|---|
| Two requests for overlapping slots of one room | the **exclusion constraint** decides who wins; the loser gets `conflict` | `booking_no_overlap` |
| The same request twice (a retry) | the **unique key** `(member_id, key)`; the second caller waits for the first transaction, then **replays its stored answer** | `idempotency_pkey`, `create_booking` |
| Overlapping but **different** inserts in one room | a **per-room advisory lock** taken before the insert; without it the constraint check can **deadlock** (7.2) | `pg_advisory_xact_lock(7001, room)` |
| Two cancellations of one booking | **optimistic version check** in one `UPDATE`; exactly one succeeds, the others learn the current version | `cancel_booking` |

The answer to warm-up question 5: **one** booking exists; the second caller blocks on the key until the first transaction commits and then receives the **same** answer with `replayed = true` (E2: 20 fresh answers, 300 replayed answers for 20 keys, 20 bookings).

`READ COMMITTED` is the isolation level throughout; nothing needs `SERIALIZABLE`, because the invariant is a constraint and the other races are made impossible by unique keys, a version predicate and a lock. That is a **design choice**, not a measurement.

### 7.2 Real concurrent sessions [16.15]

`07_concurrency.py` starts several `psql` sessions at once. A barrier (an exclusive advisory lock that every session first waits for) makes them start together. **Each session of E1–E3 sends one `SELECT` that calls the API many times, so one session is one statement and one transaction** (locks taken by early calls are held until its last call). E4 has two modes: `single` (every operation is its own transaction) and `batch` (300 calls in one transaction). Rebuilt lab, 16.15:

| Experiment | What ran | Result |
|---|---|---|
| **E1** | 16 sessions book the **same 20 slots** of one room, distinct keys | **20 slots, each with exactly one winner**; totals 20 confirmed, 300 conflict; **0 errors**; **0** overlapping pairs |
| **E1b** (mutant) | the constraint **dropped**; `create_booking` does "check for an overlap, then insert" with no lock; same load | **20 of 20 slots had several winners**; 265 confirmed, 55 conflict; **1,828 overlapping pairs**; no error at all |
| **E2** | 16 sessions send the **same key and payload**, 20 rounds | 20 fresh answers, **300 replayed**, one booking id per key, 20 bookings, 0 errors |
| **E2b** (m15, check-then-act on the key) | same load | **15 of 16 sessions aborted with a unique violation on `idempotency_pkey`**; the surviving session returned 20 fresh answers; still 20 bookings |
| **E3** | 8 sessions cancel the **same 20 bookings**, all at version 1 | for each booking **one `cancelled` and seven `version_conflict`**; final state cancelled, version 2; 0 errors |
| **E4b** | 8 sessions × 300 single-transaction operations (book, cancel, conflicts) on 3 rooms, **with** the room lock | 748 confirmed, 905 conflict, 727 cancelled, 19 version conflicts; **0 errors**; invariants below all 0 |
| **E4m** (m16) | the same run **without** the room lock | **58 `deadlock detected`** among about 2,400 calls |
| **E4a** | 8 sessions, each **one transaction of 300 calls** across 3 rooms, with the lock | **6 deadlocks**, now on `pg_advisory_xact_lock` (see below); the other sessions finished; invariants 0 |

Invariants checked after E4 (all **0**): overlapping confirmed pairs, new bookings without exactly one `INSERT` log row, bookings whose `version` differs from `1 + number of UPDATE log rows`, idempotency rows without a response.

**What these experiments say and do not say:**

- **E1 vs E1b is the case for the constraint.** The mutant has the same logic as the function ("is it free? then insert") that most application code has, and under 16 sessions it double-books **almost every contested slot** with **no error**. The suite cannot see this (one session); neither can the audit unless it runs **after** the damage (A1 found it in the audit test, section 17).
- **The deadlock was a real finding.** With the first design (no lock) every `single` run of E4 on the first install deadlocked (10 to 51 errors in different runs; 7 in the one batch run), with context `while checking exclusion constraint on tuple ... in relation "booking"` inside the `INSERT`. Two sessions inserting **different but overlapping** ranges each wait for the other's transaction. The advisory lock removed it from `single` runs (**0 errors in E4b**); the mutant without it gives 58 (E4m).
- **E4a is the open end of that fix.** A transaction that books in several rooms takes room locks **in the order of its calls**; two such transactions can lock rooms in opposite orders and deadlock **on the advisory lock** (6 here). The fix is a rule (always lock rooms in ascending id) plus a retry on `40P01`; I did **not** implement either (task 2 in section 14).
- **E2b shows the race but understates it:** a unique violation aborts the **whole statement** of a session (20 rounds), so 15 sessions produced no rows at all. It proves that the race exists, not how often a real client would meet it.

### 7.3 What was not tested

- **Retries.** No client retry loop on `40P01`, `40001` or `55P03` exists in the lab.
- **Per-call transactions in E1–E3** (they run as one statement per session), and any **think time** between calls.
- **Throughput of a hot room.** The advisory lock serializes writers of **one room**; I measured no latency, so I cannot say where it hurts.
- **A pooler in transaction mode.** The design uses only **transaction-scoped** state (`set_config(..., true)`, `pg_advisory_xact_lock`), which is the right choice for one; I did not run one.
- **`SERIALIZABLE`**, `FOR UPDATE` alternatives, and what happens when a room lock holder is killed mid-transaction.

---

## 8. Security

**Roles** (Appendix A.1, A.4):

| Role | Can | Cannot |
|---|---|---|
| `bk_owner` (`NOLOGIN`) | owns every object | is not used by the application |
| `bk_api` (`LOGIN`) | `EXECUTE` the six API functions | read or write any table; run `apply_migration`, `purge_idempotency`, `audit` |
| `bk_ops` (`NOLOGIN`) | `SELECT` on all tables; `EXECUTE` `ready`, `health`, `purge_idempotency`, `audit` | create or update bookings |

`PUBLIC` is revoked on every function, **including the trigger function and `apply_migration`**. Every `SECURITY DEFINER` function pins `search_path = bk, pg_temp`. The tests: S02–S05, S07, S08 (denials with `42501`), S09 (no function executable by `PUBLIC`), S10 (every function pins its path). Mutants: **m07** (grant `SELECT` on `booking` to `bk_api`) fails S02; **m08** (create without the pin) fails S10 and X01.

**Role-level limits** on `bk_api`: `statement_timeout = 2s`, `lock_timeout = 1s`, `idle_in_transaction_session_timeout = 5s`. **A suite run as superuser cannot test these**, so `08_login.sh` opens **real logins** as `bk_api`:

| Check | Result [16.15] |
|---|---|
| L1 settings of a fresh login | the role name and the three values `2s`, `1s`, `5s` |
| L2 `pg_sleep(3)` | `canceling statement due to statement timeout` |
| L3 another session holds the row; the API call waits | `canceling statement due to lock timeout` (while updating the booking row); the row stays `confirmed`, version 1 |
| L4 a transaction left open | `FATAL: terminating connection due to idle-in-transaction timeout`; the client sees the connection closed |
| L5 `SELECT` on `booking`; `health()`; `apply_migration` | `permission denied for table booking`; `{"ok": true, "migration": 7, "in_recovery": false}`; `permission denied for function apply_migration` |
| **L6** the client runs `SET statement_timeout = 0`, then `pg_sleep(3)` | **it finishes after 3 s**: the client removed its own limit |

**L6 is the lesson of this section.** A role-level setting is a **default**, not a **limit**. Anyone who holds the `bk_api` credentials can raise it. The limits protect against **mistakes** (a forgotten transaction, a slow query), not against a **hostile or compromised client**. For the second you need something the client cannot change: a limit at the pooler or proxy, or a limit **inside** the function (not tested here; whether a function-level `SET` can bound a statement that has already started is something to test, task 5 in section 14).

Other points:

- **Injection:** the API takes typed parameters and builds no SQL; `apply_migration` executes text **by design** and is therefore granted to nobody but the owner. I did not test injection.
- **Actor integrity.** The audit trail records `bk.actor`, set by the API from the member id **the caller passes**. If the application lets a user pass someone else's id, the log faithfully records the wrong person. The trigger cannot know.
- **The audit trigger function is `SECURITY DEFINER`** so that the API role never needs `INSERT` on `booking_log`; the cost is one more definer function to keep pinned (A7 checks it).

---

## 9. Performance analysis

Measured costs (buffers, rebuilt lab, section 5): availability for a week **10**, a member's first page **28**, a keyset page **16**, an idempotency lookup **2**, one booking insert **62** (heap, three indexes' worth of work, the exclusion check, two foreign-key triggers and the audit trigger).

What the numbers do and do not support:

- **Write amplification is visible.** One booking creates: a heap row, entries in the primary key, `booking_member` and the **exclusion index**, a row in `idempotency` that is **updated** with its response (a second row version), an idempotency index entry, and one `booking_log` row. I counted none of these separately.
- **The audit trail doubles as a growth problem.** `booking_log` has one row per change and no retention. The migration backfill (section 10) added **90,080** log rows in one pass.
- **Index choice beat everything else.** Dropping the member index multiplies the list's buffers by about 330 (28 → 9,418); omitting one predicate multiplies availability's by about 940 (10 → 9,415).
- **No claim about latency, throughput or the room lock's cost.** Buffer counts say how much is read, not how long a request waits for a lock.
- **`pg_stat_statements` was not used**; in production it would be the first thing to look at.

---

## 10. Migrations

`apply_migration(version, name, sql)` runs the text, records `(version, name, md5 checksum)` and returns `applied` or `skipped`, taking `pg_advisory_xact_lock(hashtext('bk.migrate'))` first. It refuses a **changed text** for an applied version (`BK500`) and an **out-of-order** version (`BK501`). A migration runs in **one transaction**: if it fails nothing is recorded (M05, M06, G9).

The demo (Appendix A.9) is a classic **expand / backfill / contract-by-constraint** sequence on a live 600,000-row table:

| Step | What | Observed |
|---|---|---|
| v2 | `ADD COLUMN cancelled_at timestamptz` (no default) | **same file** (`relfilenode` unchanged): no table rewrite. Contrast, rolled back: a **volatile default** (`DEFAULT random()`) **changed** the file: a full rewrite |
| v3 | `CREATE OR REPLACE FUNCTION cancel_booking` sets the column | owner, ACL and pinned path **preserved**; a new cancellation sets `cancelled_at` |
| v4 | `CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)) NOT VALID` | `convalidated = false`; **new** violating rows are refused already; `VALIDATE` **before** the backfill fails |
| backfill | batches of 50,000 ids, run as the owner, **outside** the runner | 12 batches, **90,080** rows; a second pass updated **0**; **90,080 log rows added** (the trigger fires); no cancelled row left without the column |
| v5 | `VALIDATE CONSTRAINT` | `convalidated = true` |
| v6 | two runners started **together** | one `applied`, one `skipped` (about 2.0 s each: the second waited for the lock); **one** probe table |
| v6 again | same version, **changed text** | `migration 6 changed after it was applied` (BK500) |
| v7 | a typo (`mig_probe_typo`) | the error is raised, **the recorded version stays 6**, the probe table is still there; the corrected v7 applies |
| probes | `ready(7)`, `ready(8)` | `true`, `false` |

After the chain: the **suite is 65/65** and the **audit returns 0 rows**. The suite was made **version-agnostic** (it reads the current version with `\gset`) and test C09 conditional on the new column; the first restore into a migrated database failed C09 before that fix (section 12).

**What the demo avoids and what you must still decide:**

- The runner uses **one transaction**, so it cannot run `CREATE INDEX CONCURRENTLY`. Index builds on a busy table need a second mechanism.
- **The exclusion constraint cannot be added "concurrently"** as far as I know (the documentation says `CONCURRENTLY` exists for `CREATE INDEX`, not for exclusion constraints); on a table that already has data, adding or rebuilding `booking_no_overlap` blocks writers. I did **not** test it, and it is an open problem (task 4).
- I measured **no lock levels** during the steps; the "no rewrite" statements are about the table file, not about what each `ALTER` blocks.
- The audit trigger turned a backfill into 90,080 extra rows; a backfill that must stay out of the history needs a design decision (a flag, or disabling the trigger for the batch, which weakens the audit).

---

## 11. Testing

### 11.1 The suite

`05_tests.sql` runs in **one transaction that is rolled back**, prints failures only and ends with totals: **65 tests, 65 pass** on the rebuilt lab before and after the migration chain. Groups: **C** constraints, **A** creation through the API, **V** cancellation, **L** listing and availability, **H** history, **S** security, **X** the pinned path, **M** the migration runner, **I** invariants over data. Test data uses members 100, 101, 103 and 910001 and dates in 2031–2036, so it never meets the seed.

History of the suite on this lesson (kept visible): the first run had **script errors**, not design failures: a header still pointing at the schema of the previous lesson, a mutation include placed after the `\endif`, a test missing `= 1`, an operator-precedence slip in H03, a leak check run as the wrong role, and a pagination test on member 102, who already had seeded bookings. After the **migration** C09 failed in the restored database until I made it conditional on the column. **The suite never saw the deadlock**: it passed throughout.

### 11.2 Mutation checks

A mutation is a deliberate break. Each was applied, the suite run, the failures listed, and the schema restored. The mutation harness checks that each mutation was applied before it grades.

| Mutant | What it breaks | Failing tests | Caught by |
|---|---|---|---|
| m01 | no request-hash comparison | 1 (A03) | suite |
| m02 | exclusion constraint dropped | 4 (C07, A04, A05, I01) | suite, **E1b** |
| m03 | cancel ignores the version | 3 (V02, V04, V07) | suite, E3 |
| m04 | cancel ignores the owner | 3 (V02, V04, V07) | suite |
| m05 | constraint without `WHERE` | 2 (C09, V05) | suite |
| m06 | cursor `<=` instead of `<` | 1 (L01) | suite |
| m07 | `SELECT` on `booking` granted to `bk_api` | 1 (S02) | suite, audit A8 |
| m08 | `create_booking` without the pinned path | 2 (S10, X01) | suite, audit A7 |
| m09 | trigger without the actor | 1 (H02) | suite |
| m10 | no range check in the function | 2 (A06, A06b) | suite |
| m11 | migration checksum ignored | 1 (M03) | suite |
| m12 | closed upper bound `[]` | **ungraded** (the harness aborted on an uncaught error) | none |
| m13 | `ready()` always true | 1 (M07) | suite |
| **m15** | check-then-act on the idempotency key | **0** | **E2b only** |
| **m16** | no per-room lock | **0** | **E4m only** (58 deadlocks) |

(There is no m14: I dropped it while designing the set.) The first full run was on the first install before the room lock existed; on the rebuilt lab I reran **m02 (4), m05 (2), m15 (0) and m16 (0)** before the migrations and **m02 and m05** after them, with the same results. **m03 and m04 show the same three failures** because V04 and V07 depend on the state V02 leaves behind; the count of failures is **not** a count of broken behaviours.

**The two zeros are the important rows.** Both mutants pass every single-session test. Only concurrent sessions kill them, which is why section 7.2 exists, and why a design that "passes its tests" can still double-process or deadlock.

### 11.3 Not covered

- Any **race** in the suite itself; any **retry** behaviour; the **timeouts** (they are tested only in `08_login.sh`, outside the suite); **backup** and restore (outside the suite, section 12); the **audit** (tested by its own mutation script, section 17).
- **m12** is not graded, so the closed-upper-bound behaviour has **no** passing evidence.

---

## 12. Production considerations

**Documented and run:**

- **The restore drill** (`12_restore.sh`, run on the first install, migrated to version 7, 605,356 booking rows; wall-clock about 90 s for the whole script):
  - `pg_dump` in custom format of the schema `bk` only: **15,871,510 bytes**, six table-data entries.
  - `pg_restore` into a new database after `CREATE EXTENSION btree_gist`: exit 0; **row counts and checksums identical** for the six tables (`booking` 605,356, `member` 20,000, `room` 50, `idempotency` 12,411, `booking_log` 105,302, `schema_migration` 7), compared in sorted order (my first comparison reported "different" only because it was not sorted).
  - The restored database has the **exclusion constraint**, objects owned by `bk_owner`, and `bk_api` can execute the API. **The role settings (the three timeouts) are not in the dump**; they belong to the cluster.
  - **No planner statistics after a restore.** The audit in the restored database hit a **30-second timeout** I had set; after `ANALYZE` it returned 0 rows. (My first attempt without a limit ran for more than ten minutes before I killed it.)
  - The suite ran in the restored database: **64/65** at first (C09, fixed), then 65/65.
  - **Restoring without the extension:** `pg_restore` reported **one error and went on**; **605,356 booking rows were restored and the exclusion constraint was absent**. A restore can "succeed" and silently lose the invariant. **The audit does not check that the constraint exists** (A1 checks the data, A2 checks `NOT VALID`); that is a gap, task 7.
- **The nightly audit** (`audit()`, Appendix A.8): 12 checks, rows only when something is wrong. A1 costs about **2.5 million buffers** on this table; run it off-peak, as `bk_ops`.

**Documented, not run:**

| Concern | What I would do | Status |
|---|---|---|
| Point-in-time recovery, base backups | WAL archiving and a tested PITR ([Lesson 51](51_backup_pitr_replication.md)) | **not run** |
| Connection pooling | transaction-mode pooler; no session-level state in the API (true by design) | **not run** |
| Idempotency retention | `purge_idempotency` in batches; keep the window longer than any client's retry horizon | function tested (S04, A4), schedule **not run** |
| `booking_log` growth | retention or partitioning by time | **not designed** (task 8) |
| Observability | `pg_stat_statements`, deadlock and lock-timeout counts from the log, the audit as a scheduled job | **not run** |
| Upgrade to PostgreSQL 17 or 18 | rerun the suite, the mutations and the experiments; compare plans | suite passes on 18.1 (65 of 65); mutations, experiments and plans **not repeated** |
| Deadlock handling | retry on `40P01` with a bound, lock rooms in id order | **not implemented** |

---

## 13. Architectural trade-offs

- **Functions as the whole API** give least privilege, one place for validation and a small attack surface; they cost flexibility (every new query is a deployment) and the application loses its ORM. The alternative, table grants plus row security, is Lesson 48 and task 11.
- **A constraint instead of application logic** is the only design that held under E1b's load; the price is the extension (`btree_gist`) and a restore that can lose it quietly.
- **A per-room advisory lock** removed the deadlocks and serialized writers of a room; it is a **lock outside the data**, invisible to the constraint, and a source of lock-order deadlocks across rooms.
- **Idempotency in the database** makes retries safe for the **database effect**; an external effect (an e-mail on confirmation) is not covered.
- **A trigger-based audit** sees every writer, but records the **actor the API declares**; an outbox or CDC ([Lesson 54](54_cqrs_events_outbox_cdc.md)) is the alternative when the history must feed other systems.
- **One-transaction migrations** are simple and atomic; they exclude concurrent index builds.
- **Role-level timeouts** protect against mistakes only (L6).
- **A synthetic seed** with every room booked in the past: nothing here says how real contention (many members, one popular room, one popular hour) behaves.

---

## 14. Independent problems (no worked solution)

Rebuild the schema from Appendix A. For each task write a design note (what, why, rejected alternatives), the code, and **tests that fail when the change is wrong** (mutation-check yourself). Acceptance criteria are the minimum.

1. **A retry wrapper.** E4a showed 6 deadlocks and the lab has no client retry. Write the client-side loop for `40P01`, `55P03`, `57014` and `40001`. *Accept when:* a test shows a deadlocked call succeeding on retry **with the same idempotency key** and creating **one** booking; the loop is **bounded** (a test shows it giving up); and you state which errors must **never** be retried.
2. **Booking several rooms at once, all or nothing.** *Accept when:* a function books N rooms in one transaction, locks them in a **fixed order**, and an E4a-style run (8 sessions, random room subsets, 300 calls per transaction) shows **0 deadlocks**; a mutant that locks in call order is **detected by that run** (it should reproduce the 6 deadlocks), and a single failed room rolls back all.
3. **What does a replay mean after retention?** `purge_idempotency` deletes keys. *Accept when:* you define the replay window, show that a retry **inside** it replays and a retry **outside** it either creates a **second** booking (and you show the consequence) or is refused by a mechanism you add, and you state the rule the client must follow.
4. **Adding the exclusion constraint to a live table.** The runner cannot do it concurrently. *Accept when:* you run the steps against the 600,000-row table **while writers run**, record from `pg_locks` the lock mode and who waited, add a **pre-check** that finds existing overlaps before the `ALTER`, and show that a pre-existing overlap is **reported**, not left to a failing `ALTER`.
5. **A limit the client cannot remove.** L6: `SET statement_timeout = 0` works. *Accept when:* you either bound a call **below a number you state** even for a client that resets its settings (and show it over a **real login**), or show with a test that it cannot be done in the database and say where the limit must live.
6. **Holds.** Add a `held` status with an expiry that blocks the slot until it expires or is confirmed. *Accept when:* the exclusion constraint covers `held` **and** `confirmed`, an expired hold frees the slot **without** a background job racing a new booking (test with sessions), E1 shows **0** overlapping pairs, and the availability query still costs **no more than twice P1a's 10 buffers**.
7. **An audit that sees a missing constraint.** The restore without the extension left no constraint and the audit stayed silent. *Accept when:* a new check reports a **missing** or non-validated `booking_no_overlap`, the restore-without-extension drill is **reported**, the clean state is still 0 rows, and the check is mutation-tested.
8. **Retention for `booking_log`.** *Accept when:* old history is retired (deleted or partitioned away), A5 stays silent for retained bookings and still reports a hand-edited version of a **retained** one, you state what you can no longer answer, and you measure the audit's buffers before and after.
9. **A hot room.** 32 sessions book the same room. *Accept when:* you sample `pg_stat_activity` wait events at fixed intervals to show **how many sessions wait on the room lock**, compare with the mutant without the lock (deadlocks) and with a different design you propose (for example `SELECT ... FOR UPDATE` on the room row), and say what **cannot** be concluded without timings.
10. **Cursor stability.** *Accept when:* a test traverses a member's list page by page while another session inserts and cancels bookings, proves that **every booking that existed for the whole traversal appears exactly once**, and states what happens to bookings created during it and to a cancelled one (m06 must fail it).
11. **Tenants.** Add a tenant to every table and scope the API by it ([Lesson 66](66_capstone_multitenant_saas.md)). *Accept when:* a member of tenant A can never read or cancel a booking of tenant B (test), the exclusion constraint still enforces rooms **per tenant** or per building as you define, P2a's plan stays within twice its buffers, and a mutation that removes the scoping is detected.
12. **Observability.** Install `pg_stat_statements` in a **scratch** database. *Accept when:* you run the E4b workload, rank statements by buffers, show where the `INSERT` and the idempotency `UPDATE` rank, and **remove the extension** and verify the cluster is back to its baseline.
13. **A model-based test.** Generate random sequences of `create_booking` (with repeated keys), `cancel_booking` (right and stale versions) and `list_bookings`, compare with an in-memory model. *Accept when:* 10,000 sequences give 0 differences and the test **detects m01, m03, m04 and m06**; say which mutants it **cannot** detect (m15 and m16 should be among them) and why.

---

## 15. Exercises

Solutions are collapsed. **Ran** means executed in this lesson's lab (the section cited has the output); **Not run** means reasoning or code that I did not execute.

### Beginner

**B1.** What is the grain of `idempotency`, and why is `member_id` part of its key?
**B2.** Why is the booking range `[)` and not `[]`?
**B3.** A booking has version 1. `cancel_booking(owner, id, 1)` is called twice. What do the two calls return?

### Predict

**P1.** Room 5 has a confirmed booking 10:00–11:00. What happens to a request for 11:00–12:00, and to one for 10:30–11:30?
**P2.** A client retries the request that got `conflict`, with the same key and payload, after the slot was **freed** by a cancellation. What does it receive?
**P3.** `list_bookings(m, NULL, 0)` and `list_bookings(m, NULL, 1000)`: how many rows at most?

### Query correction

**Q1.** Correct but slow (P1b). Fix it.
```sql
SELECT id, during FROM booking WHERE room_id = 5 AND during && tstzrange('2025-06-02', '2025-06-09', '[)') ORDER BY lower(during);
```
**Q2.** An admin page uses `ORDER BY id DESC OFFSET 500000 LIMIT 20` and costs more with every page. Rewrite it.

### Intermediate

**I1.** Write the query that returns, per room, the number of confirmed bookings in the next seven days.
**I2.** Write the retention statement that deletes at most 10,000 idempotency keys older than a cutoff.
**I3.** Write the audit check for task 7: report a missing exclusion constraint on `booking`.

### Advanced

**A1.** Why is the idempotency row inserted **before** the booking, and not after?
**A2.** The room lock is taken **after** the key claim. What changes if you swap them?
**A3.** You add the status `held` (task 6). List everything that must change.

### Debugging challenges

**D1.** Two members were confirmed for overlapping times in one room. List the possible causes.
**D2.** A mobile client retries and a member ends up with two bookings. List the possible causes.
**D3.** Under load some calls fail with `deadlock detected` and others with `canceling statement due to lock timeout`. How do you tell the causes apart?

<details markdown="1"><summary>Solutions</summary>

**B1 (Not run).** One request key of one member. Scoping by member means a key chosen by one client cannot collide with, or replay the answer of, another member (test A12).

**B2 (Ran: A09, m12).** With `[)` a booking that ends exactly when the next starts does not overlap it; with `[]` both would contain the shared instant and the constraint would refuse back-to-back bookings. The check `NOT upper_inc(during)` enforces the shape; the mutant that allowed `[]` aborted my harness, so it is ungraded.

**B3 (Ran: V01–V03).** The first call returns `cancelled` with version 2. The second call, with expected version 1, returns `version_conflict` with `current_version` 2. A call with expected version 2 would return `already_cancelled`.

**P1 (Ran: A09, A04).** 11:00–12:00 is **confirmed** (the ranges only touch). 10:30–11:30 returns `conflict`, creates no booking, and the conflict is stored under its key.

**P2 (Ran: A05).** It receives the **stored** `conflict` with `replayed = true`, even though the slot is now free: the key replays the first answer. The client needs a **new key** for a new attempt; this is the intended contract, and it is task 3's problem when the stored answer is purged.

**P3 (Ran: L02).** The page size is floored at 1 and capped at 100: 1 row and at most 100 rows.

**Q1 (Ran: P1a/P1b).** Add `AND status = 'confirmed'` so the partial exclusion index can be used: 10 buffers against 9,415. (If you want the cancelled ones too, you need another index and a different question.)

**Q2 (Ran: P3).** Keyset: `... WHERE id < $cursor ORDER BY id DESC LIMIT 20`, the cursor being the last id of the previous page: 16 buffers against 155,256. The price is no random access to a page number.

**I1 (Not run).**
```sql
SELECT room_id, count(*) FROM booking
WHERE status = 'confirmed' AND during && tstzrange(now(), now() + interval '7 days', '[)')
GROUP BY room_id ORDER BY room_id;
```
It repeats the partial index's predicate; I did not look at its plan on a large window.

**I2 (Not run; the shipped function is Appendix A.3).**
```sql
DELETE FROM idempotency WHERE (member_id, key) IN
  (SELECT member_id, key FROM idempotency WHERE created_at < $1 ORDER BY created_at LIMIT 10000);
```
It uses `idempotency_created` to find the oldest keys; run it in a loop until it deletes 0.

**I3 (Not run).**
```sql
SELECT 'A13 exclusion constraint missing' AS check_id, 'booking_no_overlap' AS detail
WHERE NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'bk.booking'::regclass AND conname = 'booking_no_overlap' AND contype = 'x' AND convalidated);
```
Test it by dropping the constraint in a rolled-back transaction. Whether `convalidated` is meaningful for exclusion constraints on your version is something to check; I did not.

**A1 (Ran: E2, E2b for the race; Not run: the consequence described).** The unique key is the **serialization point** for retries: a concurrent duplicate waits on it and then finds the answer. If the key were written after the booking, two concurrent duplicates would both book (the second would hit the exclusion constraint and be answered `conflict`, **wrong for a retry**: the client would be told its own booking conflicts with itself).

**A2 (Not run; reasoning only).** With the lock first, a **replay** of a finished request would queue behind other writers of the room although it writes nothing. With the key first, the replay returns without taking the room lock. A different lock order between the key and the room could also create new deadlock shapes; I did not test the swapped order.

**A3 (Not run).** The `CHECK` on status, the **predicate** of the exclusion constraint (and the index), the availability query's predicate (P1b shows what a mismatch costs), `cancel_booking`'s status test, an expiry path, A1 in the audit, the index used by listing, tests C09 and V05, and the mutation set.

**D1 (Ran: E1b, section 12).** The constraint is absent (dropped, or lost in a restore without the extension), its predicate or its range type is wrong (m05, m12), rows were written with a status that the predicate excludes and later changed to `confirmed` by a path that bypasses the check, or the check lives only in application code (E1b). The nightly A1 finds the data; a missing constraint needs task 7.

**D2 (Ran: E2, E2b; Not run: the rest).** The client sends a **new key** for each retry; the key is reused across members' requests with different payloads (BK409 guards the same member only); the idempotency function checks then acts (m15); the keys were purged before the retry (task 3); or two **different** requests (different slots) were both legitimate.

**D3 (Ran: E4m; Not run: the lock-timeout part).** `40P01` names the processes and the objects in the server log: look at the contexts. A deadlock inside `while checking exclusion constraint` is the missing room lock (E4m); a deadlock on `pg_advisory_xact_lock` is lock order across rooms (E4a). `55P03` means a lock was **held longer than `lock_timeout`**: look for a long transaction or an idle one; L3 is the controlled example.

</details>

---

## 16. Interview preparation

1. **How do you guarantee that two bookings of a room never overlap?** With an **exclusion constraint** over `(room_id WITH =, during WITH &&)` on a range column. It holds for every writer. The version of the same rule written as "check, then insert" in a function double-booked **1,828** pairs under 16 sessions with no error (E1b).
2. **Why partial, and what does it cost you?** Only confirmed bookings exclude each other, so a cancelled slot is bookable again. Queries must repeat the predicate or the index is unusable (10 against 9,415 buffers).
3. **How do you make a create endpoint safe to retry?** A unique `(member, key)` row inserted **first**, a **hash** of the request bound to the key, and the **response** stored and replayed. A different request with the same key is refused (BK409). My check-then-act mutant passed every single-session test and failed 15 of 16 concurrent sessions.
4. **What is optimistic concurrency and what does the caller learn on failure?** The caller sends the version it read; the `UPDATE` matches only that version. A stale version returns `version_conflict` with the current one; only one of eight racing cancellations wins (E3).
5. **Why did a deadlock appear if the constraint already handles races?** Two inserts of **different, overlapping** ranges each wait for the other's uncommitted entry while checking the constraint. The constraint is correct (no double booking, ever) but it can **kill** a transaction. A per-room lock serializes the inserts; the price is a lock-order risk across rooms.
6. **Why keyset pagination?** The cost of `OFFSET` grows with the offset (155,256 buffers to reach row 500,001); a keyset page is bounded (16). It also does not skip or repeat rows when new ones arrive.
7. **Does `statement_timeout` on a role protect you?** From mistakes. Not from the holder of the credentials, who can reset it (L6).
8. **How do you migrate a live table safely?** Expand (a nullable column with no default: no rewrite), switch the writers, add the constraint `NOT VALID`, backfill in batches, `VALIDATE`; a runner that serializes deployers, checks checksums and records only successful migrations (G7–G9).
9. **What does a restore guarantee?** Only what is in the dump and what exists in the target. Without `btree_gist` the data came back and the exclusion constraint did **not** (one error, ignored); role settings and statistics are not in the dump.
10. **How do you know your tests are good?** Mutate the system. The two mutants that matter here (no key check-then-act, no room lock) had **zero** failing tests; only concurrent sessions caught them.

---

## 17. Practical challenge

**Challenge.** A colleague claims: "the API is idempotent, so retries are safe." **Write one deterministic test and one statistical test that probe the claim**, and say what each can and cannot prove. Then write the **nightly audit** that returns rows only when something is wrong, and mutation-test it.

<details markdown="1"><summary>Solution (separated)</summary>

**The claim is true for one thing and silent about the rest.** A retry with the same member, key and payload **replays the first answer and creates nothing**. It says nothing about a retry **after the key was purged**, a retry with a **new** key, an **external** effect, or a client that cannot tell whether its request ran (the key is exactly what makes that retry safe, but I did not kill a connection mid-request to test it).

- **Deterministic (Ran: A02, A03, A05, A11, A12).** One session: the same key and payload replays (`replayed = true`) and creates no second booking; the same key with a different payload raises `BK409`; the stored `conflict` is replayed; a refused call leaves no key behind; a key belongs to its member. **Proves** the logic of one request after another. **Cannot prove** anything about interleaving.
- **Statistical (Ran: E2, E2b).** 16 sessions send the same key and payload, 20 rounds: **20 fresh answers, 300 replayed, one booking id per key, 20 bookings, 0 errors**; the check-then-act mutant makes 15 of 16 sessions fail with a unique violation. **Proves** that this run had no duplicate and that the test **can** see one. **Cannot prove** the absence of a rarer interleaving, and it does not cover separate transactions per call, a pooler or a crash.
- **What neither proves:** the purge window (task 3), external effects, and the timing of a lost response.

**The audit is Appendix A.8** (`audit(p_stuck, p_retention)`, twelve checks, executable by `bk_ops` only). **Clean result: 0 rows** on the fresh install, after the migration chain and after all the rolled-back mutations. Each check was mutated inside a rolled-back transaction (rebuilt lab):

| Check | Mutation | Reported |
|---|---|---|
| A1 overlapping confirmed bookings | constraint dropped, a double booking inserted | `1 pairs, first room 50` |
| A2 constraint not validated | a constraint left `NOT VALID` | `booking.probe_check` |
| A3 request without a response | a key without a response, one hour old | `1 rows, oldest ...` |
| A4 keys past retention | a 30-day-old key | `1 rows, oldest ...` |
| A5 version differs from history | a version edited by hand on a booking with history | `1 bookings, first 601467` |
| A6 hole in the migration history | version max+2 recorded | `missing 8` |
| A7 function unpinned or open to `PUBLIC` | a new function with default grants; `list_bookings` unpinned | `ghost, list_bookings` |
| A8 unexpected table privilege | two forbidden grants | `bk_api on booking, bk_ops on room` |
| A9 object not owned by `bk_owner` | `room` owned by the superuser | `room` |
| A10 invalid index | `booking_member` marked invalid by updating the catalog (rolled back) | `booking_member` |
| A11 API role without its limits | `bk_api` loses `statement_timeout` | `statement_timeout` |
| A12 cancelled without `cancelled_at` | constraint dropped, one `cancelled_at` emptied (migrated schema) | `1 bookings, first 601788` |

Also verified: `bk_ops` can run it (0 rows), `bk_api` gets `permission denied for function audit`.

Corrections and limits kept visible:

- **A9b fails loudly.** When a table the audit **reads** (`booking_log`) is owned by the superuser, the definer can no longer read it and the audit raises `permission denied` instead of returning a row. It draws attention, but it is not a clean report; a check that does not read the table (A9 on `room`) reports normally.
- **My first A6 mutation assumed the pre-migration state** (it recorded version 4, which already existed after the migrations) and failed; I made it relative (`max + 2`) and reran only that block.
- **A5 covers only bookings that have history rows.** The seed has none, and the backfill's log rows do not change versions, so the audit stays silent for them by design.
- **The audit has no check for a missing constraint** (task 7) and A10's mutation used a direct catalog update inside a rolled-back transaction.
- **A1 costs about 2.5 million buffers** (2,527,338 hit + 711 read); the other checks were not measured.
- **A11 checks that the role setting exists**, not that a session runs with it (L6).

</details>

---

## 18. Key takeaways

1. **Put the invariant in the database.** The exclusion constraint held under 16 sessions; the identical rule in a function double-booked 1,828 pairs without an error.
2. **Idempotency is a row, a hash and a stored answer**, claimed **first**; "check, then act" is a race (15 of 16 sessions failed) that no single-session test sees.
3. **A correct constraint can still deadlock.** Overlapping inserts waited on each other inside the constraint check; a per-room lock removed it, and created a lock-order problem across rooms.
4. **Two of fifteen mutants had zero failing tests.** A green suite says nothing about races; write the concurrent experiment and a mutant that it must kill.
5. **Reading a plan is part of the design.** Omitting one predicate cost 10 → 9,415 buffers; dropping one index 28 → 9,418; `OFFSET` 155,256 against a keyset page of 16.
6. **Timeouts on a role are defaults, not limits.** Test them over a real login, and test that the client can undo them.
7. **A migration is a procedure:** expand, backfill in batches, validate; a runner that serializes, checksums and records only success. Say what it cannot do (concurrent index builds).
8. **A restore can succeed and lose the invariant** (no extension: one ignored error, no constraint); verify the restore with counts, checksums, the suite and an audit **that checks the constraint exists**.
9. **An audit must itself be mutation-tested,** and it cannot report its own loss of access.
10. **Say which numbers came from which state, and what you did not test:** a pooler, PITR, replicas, timings, retries.

---

## 19. References

- PostgreSQL documentation (check the page for your version): exclusion constraints (`CREATE TABLE ... EXCLUDE`), range types and the `&&` operator, the `btree_gist` extension, `INSERT ... ON CONFLICT`, advisory locks (`pg_advisory_xact_lock`), `SECURITY DEFINER` functions and `search_path`, `ALTER ROLE ... SET`, `statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`, `ALTER TABLE ... ADD CONSTRAINT ... NOT VALID` and `VALIDATE CONSTRAINT`, `pg_dump` and `pg_restore`, and the error-codes appendix (`23P01`, `40P01`, `55P03`, `57014`).
- Earlier lessons: [07](07_temporal_types_time_zones.md), [23](23_constraints_keys_referential_actions.md), [24](24_audit_soft_delete_temporal_multitenant.md), [29](29_functions_procedures_triggers.md), [31](31_composite_partial_expression_indexes.md), [32](32_gin_gist_brin_hash.md), [35](35_explain_and_cost_model.md), [39](39_transaction_design.md), [40](40_anomalies_isolation_levels.md), [42](42_locking_deadlocks.md), [43](43_optimistic_pessimistic_patterns.md), [48](48_roles_privileges_rls.md), [49](49_injection_secure_functions_encryption.md), [50](50_connections_pooling_monitoring.md), [51](51_backup_pitr_replication.md), [52](52_migrations_operations_troubleshooting.md), [54](54_cqrs_events_outbox_cdc.md), [56](56_node_typescript_drivers_pools.md), [65](65_capstone_ecommerce.md), [66](66_capstone_multitenant_saas.md), [67](67_capstone_financial_system.md), [68](68_capstone_analytics.md), [69](69_capstone_event_processing.md).
- I did not consult or quote any external article in this lesson.

---

## Appendix A. Scripts

Every script below was embedded **verbatim** from the files that ran. Run them as the superuser in this order on an empty `meridian` (or any scratch database): A.1, A.2, A.3, A.4, then A.5 (seed), A.8 (audit). A.6 is the test suite, A.7 the concurrency driver, and A.9 the migration demo. **Do not run them on a database you care about:** A.1 creates roles and an extension, and the experiments commit rows.

### A.1 Roles and extension (superuser)

`00_roles.sql`

```sql
-- run as superuser, once. bk_api is the application's login role; its limits are role-level settings.
CREATE ROLE bk_owner NOLOGIN;
CREATE ROLE bk_ops NOLOGIN;
CREATE ROLE bk_api LOGIN;
ALTER ROLE bk_api SET statement_timeout = '2s';
ALTER ROLE bk_api SET lock_timeout = '1s';
ALTER ROLE bk_api SET idle_in_transaction_session_timeout = '5s';
CREATE EXTENSION btree_gist;   -- needed by the exclusion constraint (room_id WITH =)
```

### A.2 Schema

`01_schema.sql`

```sql
-- Capstone 6 schema: a room-booking backend, schema "bk". Run as superuser after 00_roles.sql.
CREATE SCHEMA bk AUTHORIZATION bk_owner;
SET ROLE bk_owner;
SET search_path = bk, public;

CREATE TABLE schema_migration (version int PRIMARY KEY, name text NOT NULL, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migration (version, name, checksum) VALUES (1, 'baseline', md5('baseline'));

CREATE TABLE room (id int PRIMARY KEY, name text NOT NULL UNIQUE, capacity int NOT NULL CHECK (capacity > 0), active boolean NOT NULL DEFAULT true);
CREATE TABLE member (id bigint PRIMARY KEY, email text NOT NULL UNIQUE CHECK (email = lower(email) AND email LIKE '_%@_%'), name text NOT NULL);

CREATE TABLE booking (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id int NOT NULL REFERENCES room (id),
  member_id bigint NOT NULL REFERENCES member (id),
  during tstzrange NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_during_shape CHECK (lower(during) IS NOT NULL AND upper(during) IS NOT NULL AND lower_inc(during) AND NOT upper_inc(during)
                                         AND upper(during) > lower(during) AND upper(during) - lower(during) <= interval '8 hours'),
  -- the invariant that matters: no two CONFIRMED bookings of a room overlap. Cancelled ones are history and may overlap.
  CONSTRAINT booking_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&) WHERE (status = 'confirmed'));
CREATE INDEX booking_member ON booking (member_id, id DESC);

CREATE TABLE idempotency (
  member_id bigint NOT NULL REFERENCES member (id),
  key text NOT NULL CHECK (length(key) BETWEEN 8 AND 64),
  request_hash text NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, key));
CREATE INDEX idempotency_created ON idempotency (created_at);

CREATE TABLE booking_log (id bigserial PRIMARY KEY, booking_id bigint NOT NULL, op text NOT NULL, old_row jsonb, new_row jsonb, actor text, at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX booking_log_booking ON booking_log (booking_id);

CREATE FUNCTION booking_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
BEGIN
  INSERT INTO booking_log (booking_id, op, old_row, new_row, actor)
  VALUES (NEW.id, TG_OP, CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW), current_setting('bk.actor', true));
  RETURN NULL;
END $$;
CREATE TRIGGER booking_audit AFTER INSERT OR UPDATE ON booking FOR EACH ROW EXECUTE FUNCTION booking_audit();
RESET ROLE;
```

### A.3 Functions (final design) and the first design

`02_functions.sql`

```sql
SET ROLE bk_owner;
SET search_path = bk, public;

-- API: create a booking. The idempotency row is inserted FIRST; a concurrent retry with the same key waits for it, then replays its response.
CREATE FUNCTION create_booking(p_key text, p_member bigint, p_room int, p_start timestamptz, p_end timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE v_hash text; v_row idempotency; v_id bigint; v_resp jsonb; n int;
BEGIN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 8 AND 64 THEN RAISE EXCEPTION 'bad idempotency key' USING ERRCODE = 'BK400'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_end - p_start > interval '8 hours' THEN RAISE EXCEPTION 'bad time range' USING ERRCODE = 'BK401'; END IF;
  IF NOT EXISTS (SELECT 1 FROM member WHERE id = p_member) THEN RAISE EXCEPTION 'unknown member' USING ERRCODE = 'BK404'; END IF;
  IF NOT EXISTS (SELECT 1 FROM room WHERE id = p_room AND active) THEN RAISE EXCEPTION 'unknown or inactive room' USING ERRCODE = 'BK404'; END IF;
  PERFORM set_config('bk.actor', 'member:' || p_member, true);
  v_hash := md5(p_room || '|' || extract(epoch FROM p_start) || '|' || extract(epoch FROM p_end));
  INSERT INTO idempotency (member_id, key, request_hash) VALUES (p_member, p_key, v_hash) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    SELECT * INTO v_row FROM idempotency WHERE member_id = p_member AND key = p_key;
    IF v_row.request_hash <> v_hash THEN RAISE EXCEPTION 'idempotency key reused with a different request' USING ERRCODE = 'BK409'; END IF;
    RETURN v_row.response || jsonb_build_object('replayed', true);
  END IF;
  -- Serialize bookings per room: two concurrent inserts of OVERLAPPING (not identical) ranges can deadlock inside the exclusion-constraint check.
  PERFORM pg_advisory_xact_lock(7001, p_room);
  BEGIN
    INSERT INTO booking (room_id, member_id, during) VALUES (p_room, p_member, tstzrange(p_start, p_end, '[)')) RETURNING id INTO v_id;
    v_resp := jsonb_build_object('result', 'confirmed', 'booking_id', v_id, 'version', 1);
  EXCEPTION WHEN exclusion_violation THEN
    v_resp := jsonb_build_object('result', 'conflict');
  END;
  UPDATE idempotency SET response = v_resp WHERE member_id = p_member AND key = p_key;
  RETURN v_resp || jsonb_build_object('replayed', false);
END $$;

-- API: cancel with optimistic concurrency. The caller states the version it saw.
CREATE FUNCTION cancel_booking(p_member bigint, p_id bigint, p_expected int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE v int; b booking;
BEGIN
  PERFORM set_config('bk.actor', 'member:' || p_member, true);
  UPDATE booking SET status = 'cancelled', version = version + 1, updated_at = now()
   WHERE id = p_id AND member_id = p_member AND version = p_expected AND status = 'confirmed' RETURNING version INTO v;
  IF FOUND THEN RETURN jsonb_build_object('result', 'cancelled', 'version', v); END IF;
  SELECT * INTO b FROM booking WHERE id = p_id AND member_id = p_member;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'not_found'); END IF;
  IF b.version <> p_expected THEN RETURN jsonb_build_object('result', 'version_conflict', 'current_version', b.version); END IF;
  RETURN jsonb_build_object('result', 'already_cancelled');
END $$;

-- API: keyset pagination, newest first. The cursor is the id of the last row of the previous page.
CREATE FUNCTION list_bookings(p_member bigint, p_after bigint DEFAULT NULL, p_limit int DEFAULT 20)
RETURNS TABLE (id bigint, room_id int, during tstzrange, status text, version int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT b.id, b.room_id, b.during, b.status, b.version FROM booking b
  WHERE b.member_id = p_member AND (p_after IS NULL OR b.id < p_after)
  ORDER BY b.id DESC LIMIT least(greatest(p_limit, 1), 100)
$$;

-- API: confirmed bookings of a room that overlap a window (served by the exclusion constraint's GiST index).
CREATE FUNCTION availability(p_room int, p_from timestamptz, p_to timestamptz) RETURNS TABLE (booking_id bigint, during tstzrange)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT b.id, b.during FROM booking b WHERE b.room_id = p_room AND b.status = 'confirmed' AND b.during && tstzrange(p_from, p_to, '[)') ORDER BY lower(b.during)
$$;

-- Operations
CREATE FUNCTION ready(p_expected int) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT coalesce(max(version), 0) >= p_expected FROM schema_migration $$;
CREATE FUNCTION health() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT jsonb_build_object('ok', NOT pg_is_in_recovery(), 'migration', (SELECT max(version) FROM schema_migration), 'in_recovery', pg_is_in_recovery()) $$;
CREATE FUNCTION purge_idempotency(p_before timestamptz, p_limit int DEFAULT 10000) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE n int;
BEGIN
  WITH x AS (SELECT member_id, key FROM idempotency WHERE created_at < p_before AND response IS NOT NULL ORDER BY created_at LIMIT p_limit FOR UPDATE SKIP LOCKED),
  d AS (DELETE FROM idempotency i USING x WHERE i.member_id = x.member_id AND i.key = x.key RETURNING 1)
  SELECT count(*) INTO n FROM d;
  RETURN n;
END $$;

-- Migration runner: owner only, serialized by an advisory lock, ordered, checksummed.
CREATE FUNCTION apply_migration(p_version int, p_name text, p_sql text) RETURNS text
LANGUAGE plpgsql SET search_path = bk, pg_temp AS $$
DECLARE v_sum text := md5(p_sql); v_old schema_migration;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bk.migrate'));
  SELECT * INTO v_old FROM schema_migration WHERE version = p_version;
  IF FOUND THEN
    IF v_old.checksum <> v_sum THEN RAISE EXCEPTION 'migration % changed after it was applied', p_version USING ERRCODE = 'BK500'; END IF;
    RETURN 'skipped';
  END IF;
  IF p_version <> (SELECT coalesce(max(version), 0) + 1 FROM schema_migration) THEN RAISE EXCEPTION 'migration % is out of order', p_version USING ERRCODE = 'BK501'; END IF;
  EXECUTE p_sql;
  INSERT INTO schema_migration (version, name, checksum) VALUES (p_version, p_name, v_sum);
  RETURN 'applied';
END $$;
RESET ROLE;
```

`02_functions_first_design.sql`

```sql
SET ROLE bk_owner;
SET search_path = bk, public;

-- API: create a booking. The idempotency row is inserted FIRST; a concurrent retry with the same key waits for it, then replays its response.
CREATE FUNCTION create_booking(p_key text, p_member bigint, p_room int, p_start timestamptz, p_end timestamptz) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE v_hash text; v_row idempotency; v_id bigint; v_resp jsonb; n int;
BEGIN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 8 AND 64 THEN RAISE EXCEPTION 'bad idempotency key' USING ERRCODE = 'BK400'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_end - p_start > interval '8 hours' THEN RAISE EXCEPTION 'bad time range' USING ERRCODE = 'BK401'; END IF;
  IF NOT EXISTS (SELECT 1 FROM member WHERE id = p_member) THEN RAISE EXCEPTION 'unknown member' USING ERRCODE = 'BK404'; END IF;
  IF NOT EXISTS (SELECT 1 FROM room WHERE id = p_room AND active) THEN RAISE EXCEPTION 'unknown or inactive room' USING ERRCODE = 'BK404'; END IF;
  PERFORM set_config('bk.actor', 'member:' || p_member, true);
  v_hash := md5(p_room || '|' || extract(epoch FROM p_start) || '|' || extract(epoch FROM p_end));
  INSERT INTO idempotency (member_id, key, request_hash) VALUES (p_member, p_key, v_hash) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    SELECT * INTO v_row FROM idempotency WHERE member_id = p_member AND key = p_key;
    IF v_row.request_hash <> v_hash THEN RAISE EXCEPTION 'idempotency key reused with a different request' USING ERRCODE = 'BK409'; END IF;
    RETURN v_row.response || jsonb_build_object('replayed', true);
  END IF;
  BEGIN
    INSERT INTO booking (room_id, member_id, during) VALUES (p_room, p_member, tstzrange(p_start, p_end, '[)')) RETURNING id INTO v_id;
    v_resp := jsonb_build_object('result', 'confirmed', 'booking_id', v_id, 'version', 1);
  EXCEPTION WHEN exclusion_violation THEN
    v_resp := jsonb_build_object('result', 'conflict');
  END;
  UPDATE idempotency SET response = v_resp WHERE member_id = p_member AND key = p_key;
  RETURN v_resp || jsonb_build_object('replayed', false);
END $$;

-- API: cancel with optimistic concurrency. The caller states the version it saw.
CREATE FUNCTION cancel_booking(p_member bigint, p_id bigint, p_expected int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE v int; b booking;
BEGIN
  PERFORM set_config('bk.actor', 'member:' || p_member, true);
  UPDATE booking SET status = 'cancelled', version = version + 1, updated_at = now()
   WHERE id = p_id AND member_id = p_member AND version = p_expected AND status = 'confirmed' RETURNING version INTO v;
  IF FOUND THEN RETURN jsonb_build_object('result', 'cancelled', 'version', v); END IF;
  SELECT * INTO b FROM booking WHERE id = p_id AND member_id = p_member;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'not_found'); END IF;
  IF b.version <> p_expected THEN RETURN jsonb_build_object('result', 'version_conflict', 'current_version', b.version); END IF;
  RETURN jsonb_build_object('result', 'already_cancelled');
END $$;

-- API: keyset pagination, newest first. The cursor is the id of the last row of the previous page.
CREATE FUNCTION list_bookings(p_member bigint, p_after bigint DEFAULT NULL, p_limit int DEFAULT 20)
RETURNS TABLE (id bigint, room_id int, during tstzrange, status text, version int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT b.id, b.room_id, b.during, b.status, b.version FROM booking b
  WHERE b.member_id = p_member AND (p_after IS NULL OR b.id < p_after)
  ORDER BY b.id DESC LIMIT least(greatest(p_limit, 1), 100)
$$;

-- API: confirmed bookings of a room that overlap a window (served by the exclusion constraint's GiST index).
CREATE FUNCTION availability(p_room int, p_from timestamptz, p_to timestamptz) RETURNS TABLE (booking_id bigint, during tstzrange)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT b.id, b.during FROM booking b WHERE b.room_id = p_room AND b.status = 'confirmed' AND b.during && tstzrange(p_from, p_to, '[)') ORDER BY lower(b.during)
$$;

-- Operations
CREATE FUNCTION ready(p_expected int) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT coalesce(max(version), 0) >= p_expected FROM schema_migration $$;
CREATE FUNCTION health() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT jsonb_build_object('ok', NOT pg_is_in_recovery(), 'migration', (SELECT max(version) FROM schema_migration), 'in_recovery', pg_is_in_recovery()) $$;
CREATE FUNCTION purge_idempotency(p_before timestamptz, p_limit int DEFAULT 10000) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $$
DECLARE n int;
BEGIN
  WITH x AS (SELECT member_id, key FROM idempotency WHERE created_at < p_before AND response IS NOT NULL ORDER BY created_at LIMIT p_limit FOR UPDATE SKIP LOCKED),
  d AS (DELETE FROM idempotency i USING x WHERE i.member_id = x.member_id AND i.key = x.key RETURNING 1)
  SELECT count(*) INTO n FROM d;
  RETURN n;
END $$;

-- Migration runner: owner only, serialized by an advisory lock, ordered, checksummed.
CREATE FUNCTION apply_migration(p_version int, p_name text, p_sql text) RETURNS text
LANGUAGE plpgsql SET search_path = bk, pg_temp AS $$
DECLARE v_sum text := md5(p_sql); v_old schema_migration;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bk.migrate'));
  SELECT * INTO v_old FROM schema_migration WHERE version = p_version;
  IF FOUND THEN
    IF v_old.checksum <> v_sum THEN RAISE EXCEPTION 'migration % changed after it was applied', p_version USING ERRCODE = 'BK500'; END IF;
    RETURN 'skipped';
  END IF;
  IF p_version <> (SELECT coalesce(max(version), 0) + 1 FROM schema_migration) THEN RAISE EXCEPTION 'migration % is out of order', p_version USING ERRCODE = 'BK501'; END IF;
  EXECUTE p_sql;
  INSERT INTO schema_migration (version, name, checksum) VALUES (p_version, p_name, v_sum);
  RETURN 'applied';
END $$;
RESET ROLE;
```

The second file is the design **before** the room lock was added; it is kept so that the change is visible, not to be installed.

### A.4 Privileges

`03_security.sql`

```sql
SET search_path = bk, public;
GRANT USAGE ON SCHEMA bk TO bk_api, bk_ops;
REVOKE ALL ON FUNCTION create_booking(text, bigint, int, timestamptz, timestamptz), cancel_booking(bigint, bigint, int), list_bookings(bigint, bigint, int),
  availability(int, timestamptz, timestamptz), ready(int), health(), purge_idempotency(timestamptz, int), apply_migration(int, text, text), booking_audit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_booking(text, bigint, int, timestamptz, timestamptz), cancel_booking(bigint, bigint, int), list_bookings(bigint, bigint, int),
  availability(int, timestamptz, timestamptz), ready(int), health() TO bk_api;
GRANT SELECT ON ALL TABLES IN SCHEMA bk TO bk_ops;
GRANT EXECUTE ON FUNCTION ready(int), health(), purge_idempotency(timestamptz, int) TO bk_ops;
```

### A.5 Seed (setseed 0.70)

`04_seed.sql`

```sql
-- Seed (run as superuser): 50 rooms, 20,000 members, 600,000 bookings that do not overlap per room. The audit trigger is disabled for the load.
\timing off
SELECT setseed(0.70);
SET search_path = bk, public;
ALTER TABLE booking DISABLE TRIGGER booking_audit;
INSERT INTO room (id, name, capacity) SELECT g, 'Room ' || g, 4 + (g % 10) * 2 FROM generate_series(1, 50) g;
INSERT INTO member (id, email, name) SELECT g, 'u' || g || '@example.com', 'Member ' || g FROM generate_series(1, 20000) g;
INSERT INTO booking (room_id, member_id, during, status, version, created_at, updated_at)
SELECT r.id, 1 + floor(random() * 20000 + s.k * 0)::bigint,
       tstzrange(t.st, t.st + (30 + 15 * floor(random() * 5 + s.k * 0)) * interval '1 minute', '[)'),
       CASE WHEN random() < 0.15 THEN 'cancelled' ELSE 'confirmed' END, 1, t.st - interval '3 days', t.st - interval '3 days'
FROM room r CROSS JOIN generate_series(1, 12000) s(k)
CROSS JOIN LATERAL (SELECT timestamptz '2024-01-01 08:00-05' + (s.k - 1) * interval '2 hours' AS st) t
ORDER BY r.id, s.k;
UPDATE booking SET version = 2 WHERE status = 'cancelled';
ALTER TABLE booking ENABLE TRIGGER booking_audit;
VACUUM (ANALYZE) booking; VACUUM (ANALYZE) member; VACUUM (ANALYZE) room;
SELECT 'rooms' AS t, count(*) FROM room UNION ALL SELECT 'members', count(*) FROM member UNION ALL SELECT 'bookings', count(*) FROM booking
UNION ALL SELECT 'confirmed', count(*) FROM booking WHERE status = 'confirmed' UNION ALL SELECT 'distinct members used', count(DISTINCT member_id) FROM booking;
SELECT min(lower(during)) AS first_start, max(upper(during)) AS last_end FROM booking;
SELECT count(*) AS overlapping_pairs FROM booking a JOIN booking b ON a.room_id = b.room_id AND a.id < b.id AND a.during && b.during AND a.status = 'confirmed' AND b.status = 'confirmed' WHERE a.room_id <= 2;
SELECT pg_size_pretty(pg_relation_size('bk.booking')) AS heap, pg_size_pretty(pg_relation_size('bk.booking_no_overlap')) AS excl_idx, pg_size_pretty(pg_relation_size('bk.booking_member')) AS member_idx;
```

### A.6 Test suite, runner and mutations

`05_tests.sql`

```sql
-- Capstone 6 tests: one transaction, rolled back at the end. Only failures are listed.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = bk, public;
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
SELECT max(id) AS seed_max FROM booking \gset

-- ---------- constraints (direct inserts as the owner of the data) ----------
SELECT pg_temp.expect_err('C01 an empty range is refused (23514)', $$INSERT INTO booking (room_id, member_id, during) VALUES (1, 1, tstzrange('2031-01-01 10:00-05', '2031-01-01 10:00-05', '[)'))$$, '23514');
SELECT pg_temp.expect_err('C02 an unbounded range is refused (23514)', $$INSERT INTO booking (room_id, member_id, during) VALUES (1, 1, tstzrange('2031-01-01 10:00-05', NULL, '[)'))$$, '23514');
SELECT pg_temp.expect_err('C03 an exclusive lower bound is refused (23514)', $$INSERT INTO booking (room_id, member_id, during) VALUES (1, 1, tstzrange('2031-01-01 10:00-05', '2031-01-01 11:00-05', '(]'))$$, '23514');
SELECT pg_temp.expect_err('C04 a range longer than 8 hours is refused (23514)', $$INSERT INTO booking (room_id, member_id, during) VALUES (1, 1, tstzrange('2031-01-01 08:00-05', '2031-01-01 16:00:01-05', '[)'))$$, '23514');
SELECT pg_temp.expect_ok('C04b a range of exactly 8 hours is accepted', $$INSERT INTO booking (room_id, member_id, during) VALUES (9, 1, tstzrange('2031-01-01 08:00-05', '2031-01-01 16:00-05', '[)'))$$);
SELECT pg_temp.expect_err('C05 an unknown status is refused (23514)', $$INSERT INTO booking (room_id, member_id, during, status) VALUES (1, 1, tstzrange('2031-01-01 10:00-05', '2031-01-01 11:00-05', '[)'), 'pending')$$, '23514');
SELECT pg_temp.expect_err('C06 version 0 is refused (23514)', $$INSERT INTO booking (room_id, member_id, during, version) VALUES (1, 1, tstzrange('2031-01-01 10:00-05', '2031-01-01 11:00-05', '[)'), 0)$$, '23514');
INSERT INTO booking (room_id, member_id, during) VALUES (3, 1, tstzrange('2031-02-01 10:00-05', '2031-02-01 11:00-05', '[)'));
SELECT pg_temp.expect_err('C07 an overlapping confirmed booking in the same room is refused (23P01)', $$INSERT INTO booking (room_id, member_id, during) VALUES (3, 2, tstzrange('2031-02-01 10:30-05', '2031-02-01 11:30-05', '[)'))$$, '23P01');
SELECT pg_temp.expect_ok('C08 a booking that starts exactly when the other ends is accepted (boundary)', $$INSERT INTO booking (room_id, member_id, during) VALUES (3, 2, tstzrange('2031-02-01 11:00-05', '2031-02-01 12:00-05', '[)'))$$);
SELECT pg_temp.expect_ok('C09 a cancelled booking may overlap a confirmed one', CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'bk' AND table_name = 'booking' AND column_name = 'cancelled_at')
  THEN $$INSERT INTO booking (room_id, member_id, during, status, cancelled_at) VALUES (3, 2, tstzrange('2031-02-01 10:15-05', '2031-02-01 10:45-05', '[)'), 'cancelled', now())$$
  ELSE $$INSERT INTO booking (room_id, member_id, during, status) VALUES (3, 2, tstzrange('2031-02-01 10:15-05', '2031-02-01 10:45-05', '[)'), 'cancelled')$$ END);
SELECT pg_temp.expect_ok('C10 the same time in another room is accepted', $$INSERT INTO booking (room_id, member_id, during) VALUES (4, 2, tstzrange('2031-02-01 10:00-05', '2031-02-01 11:00-05', '[)'))$$);
SELECT pg_temp.expect_err('C11 an upper-case e-mail is refused (23514)', $$INSERT INTO member (id, email, name) VALUES (900001, 'A@B.COM', 'x')$$, '23514');
SELECT pg_temp.expect_err('C12 a duplicate e-mail is refused (23505)', $$INSERT INTO member (id, email, name) VALUES (900002, 'u1@example.com', 'x')$$, '23505');
SELECT pg_temp.expect_err('C13 a room with capacity 0 is refused (23514)', $$INSERT INTO room (id, name, capacity) VALUES (900, 'Zero', 0)$$, '23514');
SELECT pg_temp.expect_err('C14 a short idempotency key is refused (23514)', $$INSERT INTO idempotency (member_id, key, request_hash) VALUES (1, 'short', 'x')$$, '23514');

-- ---------- API: create ----------
SET LOCAL ROLE bk_api;
SELECT create_booking('key-00000001', 100, 5, timestamptz '2032-03-01 09:00-05', timestamptz '2032-03-01 10:00-05')::text AS r1 \gset
RESET ROLE;
SELECT (:'r1'::jsonb ->> 'booking_id')::bigint AS b1 \gset
SELECT pg_temp.check_('A01 a booking is confirmed with version 1 and replayed = false', :'r1'::jsonb @> '{"result":"confirmed","version":1,"replayed":false}' AND EXISTS (SELECT 1 FROM booking WHERE id = :b1 AND status = 'confirmed' AND room_id = 5 AND member_id = 100), :'r1');
SET LOCAL ROLE bk_api;
SELECT create_booking('key-00000001', 100, 5, timestamptz '2032-03-01 09:00-05', timestamptz '2032-03-01 10:00-05')::text AS r2 \gset
RESET ROLE;
SELECT pg_temp.check_('A02 the same key and request replays the first answer and creates nothing', (:'r2'::jsonb ->> 'booking_id')::bigint = :b1 AND (:'r2'::jsonb ->> 'replayed')::boolean AND (SELECT count(*) FROM booking WHERE room_id = 5 AND lower(during) = '2032-03-01 09:00-05') = 1, (SELECT count(*) FROM booking WHERE room_id = 5 AND lower(during) = '2032-03-01 09:00-05')::text);
SET LOCAL ROLE bk_api;
SELECT pg_temp.expect_err('A03 the same key with a different request is refused (BK409)', $$SELECT create_booking('key-00000001', 100, 5, timestamptz '2032-03-01 09:00-05', timestamptz '2032-03-01 11:00-05')$$, 'BK409');
SELECT create_booking('key-00000002', 101, 5, timestamptz '2032-03-01 09:30-05', timestamptz '2032-03-01 10:30-05')::text AS r4 \gset
RESET ROLE;
SELECT pg_temp.check_('A04 an overlapping request answers conflict and creates no booking', :'r4'::jsonb @> '{"result":"conflict","replayed":false}' AND (SELECT count(*) FROM booking WHERE room_id = 5 AND member_id = 101) = 0, :'r4');
SET LOCAL ROLE bk_api;
SELECT create_booking('key-00000002', 101, 5, timestamptz '2032-03-01 09:30-05', timestamptz '2032-03-01 10:30-05')::text AS r5 \gset
RESET ROLE;
SELECT pg_temp.check_('A05 retrying the conflicting request with the same key replays the conflict', :'r5'::jsonb @> '{"result":"conflict","replayed":true}', :'r5');
SET LOCAL ROLE bk_api;
SELECT pg_temp.expect_err('A06 an end before the start is refused (BK401)', $$SELECT create_booking('key-00000003', 100, 5, timestamptz '2032-03-02 10:00-05', timestamptz '2032-03-02 09:00-05')$$, 'BK401');
SELECT pg_temp.expect_err('A06b a request longer than 8 hours is refused (BK401)', $$SELECT create_booking('key-00000004', 100, 5, timestamptz '2032-03-02 08:00-05', timestamptz '2032-03-02 16:00:01-05')$$, 'BK401');
SELECT pg_temp.expect_err('A07 an unknown member is refused (BK404)', $$SELECT create_booking('key-00000005', 999999999, 5, timestamptz '2032-03-02 09:00-05', timestamptz '2032-03-02 10:00-05')$$, 'BK404');
SELECT pg_temp.expect_err('A08 an unknown room is refused (BK404)', $$SELECT create_booking('key-00000006', 100, 9999, timestamptz '2032-03-02 09:00-05', timestamptz '2032-03-02 10:00-05')$$, 'BK404');
RESET ROLE;
UPDATE room SET active = false WHERE id = 6;
SET LOCAL ROLE bk_api;
SELECT pg_temp.expect_err('A08b an inactive room is refused (BK404)', $$SELECT create_booking('key-00000007', 100, 6, timestamptz '2032-03-02 09:00-05', timestamptz '2032-03-02 10:00-05')$$, 'BK404');
SELECT create_booking('key-00000008', 100, 5, timestamptz '2032-03-01 10:00-05', timestamptz '2032-03-01 11:00-05')::text AS r9 \gset
SELECT pg_temp.expect_err('A10 a short idempotency key is refused (BK400)', $$SELECT create_booking('short', 100, 5, timestamptz '2032-03-02 09:00-05', timestamptz '2032-03-02 10:00-05')$$, 'BK400');
SELECT create_booking('key-00000001', 101, 5, timestamptz '2032-03-03 09:00-05', timestamptz '2032-03-03 10:00-05')::text AS r11 \gset
RESET ROLE;
SELECT (:'r9'::jsonb ->> 'booking_id')::bigint AS b3 \gset
SELECT pg_temp.check_('A09 a request that starts exactly when another ends is confirmed (boundary)', :'r9'::jsonb @> '{"result":"confirmed"}', :'r9');
SELECT pg_temp.check_('A11 refused calls left no idempotency row', (SELECT count(*) FROM idempotency WHERE member_id = 100 AND key IN ('key-00000003', 'key-00000004', 'key-00000005', 'key-00000006', 'key-00000007', 'short')) = 0 AND (SELECT count(*) FROM idempotency WHERE member_id = 100) = 2);
SELECT pg_temp.check_('A12 an idempotency key is scoped to its member', :'r11'::jsonb @> '{"result":"confirmed","replayed":false}', :'r11');

-- ---------- API: cancel with versions ----------
SET LOCAL ROLE bk_api;
SELECT cancel_booking(100, :b1, 1)::text AS c1 \gset
SELECT cancel_booking(100, :b3, 5)::text AS c2 \gset
SELECT cancel_booking(100, :b1, 2)::text AS c3 \gset
SELECT cancel_booking(101, :b3, 1)::text AS c4 \gset
SELECT cancel_booking(100, 999999999, 1)::text AS c6 \gset
RESET ROLE;
SELECT pg_temp.check_('V01 cancelling with the right version succeeds and bumps the version', :'c1'::jsonb @> '{"result":"cancelled","version":2}' AND (SELECT status || version FROM booking WHERE id = :b1) = 'cancelled2', :'c1');
SELECT pg_temp.check_('V02 a stale version is refused with the current version', :'c2'::jsonb @> '{"result":"version_conflict","current_version":1}' AND (SELECT status FROM booking WHERE id = :b3) = 'confirmed', :'c2');
SELECT pg_temp.check_('V03 cancelling a cancelled booking at its version is already_cancelled', :'c3'::jsonb @> '{"result":"already_cancelled"}', :'c3');
SELECT pg_temp.check_('V04 another member cannot cancel it (not_found) and nothing changed', :'c4'::jsonb @> '{"result":"not_found"}' AND (SELECT status FROM booking WHERE id = :b3) = 'confirmed', :'c4');
SELECT pg_temp.check_('V06 an unknown id is not_found', :'c6'::jsonb @> '{"result":"not_found"}', :'c6');
SET LOCAL ROLE bk_api;
SELECT create_booking('key-00000010', 100, 5, timestamptz '2032-03-01 09:00-05', timestamptz '2032-03-01 10:00-05')::text AS r12 \gset
SELECT cancel_booking(100, :b3, 1)::text AS c7 \gset
RESET ROLE;
SELECT pg_temp.check_('V05 a cancelled slot can be booked again', :'r12'::jsonb @> '{"result":"confirmed"}', :'r12');
SELECT pg_temp.check_('V07 the right version cancels the second booking', :'c7'::jsonb @> '{"result":"cancelled","version":2}', :'c7');

-- ---------- API: keyset pagination ----------
INSERT INTO member (id, email, name) VALUES (910001, 'pager@example.com', 'Pager');
SET LOCAL ROLE bk_api;
DO $$ BEGIN FOR i IN 1..45 LOOP PERFORM create_booking('lst-' || lpad(i::text, 8, '0'), 910001, 7, timestamptz '2033-01-01 00:00-05' + (i - 1) * interval '2 hours', timestamptz '2033-01-01 01:00-05' + (i - 1) * interval '2 hours'); END LOOP; END $$;
SELECT array_agg(id ORDER BY id DESC) AS pg1 FROM list_bookings(910001, NULL, 20) \gset
RESET ROLE;
SELECT (:'pg1'::bigint[])[20] AS last1 \gset
SET LOCAL ROLE bk_api;
SELECT array_agg(id ORDER BY id DESC) AS pg2 FROM list_bookings(910001, :last1, 20) \gset
RESET ROLE;
SELECT (:'pg2'::bigint[])[20] AS last2 \gset
SET LOCAL ROLE bk_api;
SELECT array_agg(id ORDER BY id DESC) AS pg3 FROM list_bookings(910001, :last2, 20) \gset
RESET ROLE;
SELECT pg_temp.check_('L01 three pages of a 45-booking history: 20, 20, 5 rows, no repeats, newest first', cardinality(:'pg1'::bigint[]) = 20 AND cardinality(:'pg2'::bigint[]) = 20 AND cardinality(:'pg3'::bigint[]) = 5 AND (SELECT count(DISTINCT x) FROM unnest(:'pg1'::bigint[] || :'pg2'::bigint[] || :'pg3'::bigint[]) x) = 45 AND (:'pg1'::bigint[])[20] > (:'pg2'::bigint[])[1] AND (:'pg2'::bigint[])[20] > (:'pg3'::bigint[])[1], cardinality(:'pg1'::bigint[]) || '/' || cardinality(:'pg2'::bigint[]) || '/' || cardinality(:'pg3'::bigint[]));
INSERT INTO booking (room_id, member_id, during) SELECT 8, 103, tstzrange(timestamptz '2034-01-01 00:00-05' + g * interval '2 hours', timestamptz '2034-01-01 01:00-05' + g * interval '2 hours', '[)') FROM generate_series(1, 120) g;
SET LOCAL ROLE bk_api;
SELECT count(*) AS cap_rows FROM list_bookings(103, NULL, 1000) \gset
SELECT count(*) AS min_rows FROM list_bookings(103, NULL, 0) \gset
SELECT array_agg(id) AS ids100 FROM list_bookings(100, NULL, 100) \gset
RESET ROLE;
SELECT count(*) AS leak FROM booking WHERE id = ANY (:'ids100'::bigint[]) AND member_id <> 100 \gset
SELECT pg_temp.check_('L02 the page size is capped at 100 and floored at 1', :cap_rows = 100 AND :min_rows = 1, :cap_rows || '/' || :min_rows);
SELECT pg_temp.check_('L03 a member sees only their own bookings', :leak = 0);
SET LOCAL ROLE bk_api;
SELECT count(*) AS av FROM availability(7, timestamptz '2033-01-01 00:00-05', timestamptz '2033-01-01 04:30-05') \gset
RESET ROLE;
SELECT pg_temp.check_('L04 availability lists the confirmed bookings that overlap a window (3: 00-01, 02-03, 04-05)', :av = 3, :av::text);

-- ---------- history ----------
SELECT pg_temp.check_('H01 every new booking has exactly one INSERT log row', NOT EXISTS (SELECT 1 FROM booking b WHERE b.id > :seed_max AND (SELECT count(*) FROM booking_log l WHERE l.booking_id = b.id AND l.op = 'INSERT') <> 1));
SELECT pg_temp.check_('H02 the actor of an API insert is the member', (SELECT actor FROM booking_log WHERE booking_id = :b1 AND op = 'INSERT') = 'member:100' AND (SELECT actor FROM booking_log WHERE booking_id = :b1 AND op = 'UPDATE') = 'member:100');
SELECT pg_temp.check_('H03 the update log row keeps the old and the new image', (SELECT (old_row ->> 'status') || '>' || (new_row ->> 'status') FROM booking_log WHERE booking_id = :b1 AND op = 'UPDATE') = 'confirmed>cancelled');
SELECT pg_temp.check_('H04 version equals 1 + the number of UPDATE log rows for new bookings', NOT EXISTS (SELECT 1 FROM booking b WHERE b.id > :seed_max AND b.version <> 1 + (SELECT count(*) FROM booking_log l WHERE l.booking_id = b.id AND l.op = 'UPDATE')));

-- ---------- security ----------
SET LOCAL ROLE bk_api;
SELECT pg_temp.expect_err('S02 the API role cannot read the booking table (42501)', $$SELECT count(*) FROM booking$$, '42501');
SELECT pg_temp.expect_err('S03 the API role cannot insert into booking (42501)', $$INSERT INTO booking (room_id, member_id, during) VALUES (1, 1, tstzrange('2035-01-01 10:00-05', '2035-01-01 11:00-05', '[)'))$$, '42501');
SELECT pg_temp.expect_err('S04 the API role cannot purge idempotency keys (42501)', $$SELECT purge_idempotency(now())$$, '42501');
SELECT pg_temp.expect_err('S05 the API role cannot run migrations (42501)', $$SELECT apply_migration(2, 'x', 'SELECT 1')$$, '42501');
SELECT pg_temp.expect_ok('S01 the API role can check health and readiness', $$SELECT health(), ready(1)$$);
RESET ROLE;
SET LOCAL ROLE bk_ops;
SELECT pg_temp.expect_ok('S06 ops can read every table and purge old keys', $$SELECT count(*) FROM booking_log; SELECT purge_idempotency(now() - interval '100 years')$$);
SELECT pg_temp.expect_err('S07 ops cannot create bookings (42501)', $$SELECT create_booking('key-00000099', 1, 1, now(), now() + interval '1 hour')$$, '42501');
SELECT pg_temp.expect_err('S08 ops cannot update bookings (42501)', $$UPDATE booking SET status = 'cancelled' WHERE id = 1$$, '42501');
RESET ROLE;
SELECT pg_temp.check_('S09 no function of the schema is executable by PUBLIC', NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'bk'::regnamespace AND (p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))));
SELECT pg_temp.check_('S10 every function pins its search_path', NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'bk'::regnamespace AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')));

-- ---------- search path ----------
SET LOCAL search_path = pg_catalog;
SET LOCAL ROLE bk_api;
SELECT pg_temp.expect_ok('X01 the API works when the caller path does not contain bk', $$SELECT bk.create_booking('key-00000050', 100, 5, timestamptz '2036-01-01 09:00-05', timestamptz '2036-01-01 10:00-05'); SELECT count(*) FROM bk.list_bookings(100); SELECT bk.cancel_booking(100, 1, 1); SELECT count(*) FROM bk.availability(5, now(), now() + interval '1 day')$$);
RESET ROLE;
SET LOCAL search_path = bk, public;

-- ---------- migrations (versions are relative to what the lab has already applied) ----------
SELECT max(version) + 1 AS nv FROM schema_migration \gset
SET LOCAL ROLE bk_owner;
SELECT apply_migration(:nv, 'suite probe column', 'ALTER TABLE bk.booking ADD COLUMN suite_probe int') AS m1 \gset
SELECT apply_migration(:nv, 'suite probe column', 'ALTER TABLE bk.booking ADD COLUMN suite_probe int') AS m2 \gset
SELECT pg_temp.check_('M01 a migration is applied and recorded; M02 applying it again is skipped', :'m1' = 'applied' AND :'m2' = 'skipped' AND (SELECT max(version) FROM schema_migration) = :nv AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'bk' AND table_name = 'booking' AND column_name = 'suite_probe'), :'m1' || '/' || :'m2');
SELECT pg_temp.expect_err('M03 a changed migration text is refused (BK500)', format($$SELECT apply_migration(%s, 'suite probe column', 'ALTER TABLE bk.booking ADD COLUMN something_else int')$$, :nv), 'BK500');
SELECT pg_temp.expect_err('M04 a migration out of order is refused (BK501)', format($$SELECT apply_migration(%s, 'gap', 'SELECT 1')$$, :nv + 2), 'BK501');
SELECT pg_temp.expect_err('M05 a failing migration raises', format($$SELECT apply_migration(%s, 'bad', 'ALTER TABLE bk.nosuchtable ADD COLUMN x int')$$, :nv + 1), '42P01');
RESET ROLE;
SELECT pg_temp.check_('M06 the failed migration was not recorded', (SELECT max(version) FROM schema_migration) = :nv);
SELECT pg_temp.check_('M07 readiness: the applied version is ready, the next one is not', ready(:nv) AND NOT ready(:nv + 1));
SELECT pg_temp.check_('M08 the table is still owned by the schema owner', (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'bk.booking'::regclass) = 'bk_owner');

-- ---------- invariants ----------
SELECT pg_temp.check_('I01 no two confirmed bookings of a room overlap (new bookings against everything)', NOT EXISTS (SELECT 1 FROM booking b JOIN booking a ON a.room_id = b.room_id AND a.id <> b.id AND a.during && b.during AND a.status = 'confirmed' WHERE b.id > :seed_max AND b.status = 'confirmed'));
SELECT pg_temp.check_('I02 every answered idempotency row of a confirmed result points to a booking', NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.response ->> 'result' = 'confirmed' AND NOT EXISTS (SELECT 1 FROM booking b WHERE b.id = (i.response ->> 'booking_id')::bigint)));
SELECT pg_temp.check_('I03 no idempotency row is left without a response', NOT EXISTS (SELECT 1 FROM idempotency WHERE response IS NULL));

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results WHERE NOT ok ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

`run_tests.sh`

```bash
#!/bin/bash
# usage: run_tests.sh [mutation.sql]  -- prints only failures and the totals
cd /tmp/cap6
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

`mut/m01_no_hash_check.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'::regprocedure); n text := replace(d, $a$IF v_row.request_hash <> v_hash THEN RAISE EXCEPTION 'idempotency key reused with a different request' USING ERRCODE = 'BK409'; END IF;$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m02_drop_exclusion.sql`

```sql
ALTER TABLE bk.booking DROP CONSTRAINT booking_no_overlap;
```

`mut/m03_cancel_no_version.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.cancel_booking(bigint,bigint,integer)'::regprocedure); n text := replace(d, $a$ AND version = p_expected AND status = 'confirmed' RETURNING$a$, $b$ AND status = 'confirmed' RETURNING$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m04_cancel_no_owner.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.cancel_booking(bigint,bigint,integer)'::regprocedure); n text := replace(d, $a$WHERE id = p_id AND member_id = p_member AND version = p_expected$a$, $b$WHERE id = p_id AND version = p_expected$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m05_exclusion_without_where.sql`

```sql
ALTER TABLE bk.booking DROP CONSTRAINT booking_no_overlap;
ALTER TABLE bk.booking ADD CONSTRAINT booking_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&);
```

`mut/m06_list_inclusive_cursor.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.list_bookings(bigint,bigint,integer)'::regprocedure); n text := replace(d, $a$b.id < p_after$a$, $b$b.id <= p_after$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m07_grant_select_api.sql`

```sql
GRANT SELECT ON bk.booking TO bk_api;
```

`mut/m08_create_unpinned.sql`

```sql
ALTER FUNCTION bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone) RESET search_path;
```

`mut/m09_trigger_no_actor.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.booking_audit()'::regprocedure); n text := replace(d, $a$current_setting('bk.actor', true)$a$, $b$NULL$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m10_no_range_check.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'::regprocedure); n text := replace(d, $a$IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_end - p_start > interval '8 hours' THEN RAISE EXCEPTION 'bad time range' USING ERRCODE = 'BK401'; END IF;$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m11_migration_no_checksum.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.apply_migration(integer,text,text)'::regprocedure); n text := replace(d, $a$IF v_old.checksum <> v_sum THEN RAISE EXCEPTION 'migration % changed after it was applied', p_version USING ERRCODE = 'BK500'; END IF;$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m12_closed_upper_bound.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'::regprocedure); n text := replace(d, $a$tstzrange(p_start, p_end, '[)')$a$, $b$tstzrange(p_start, p_end, '[]')$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m13_ready_always_true.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.ready(integer)'::regprocedure); n text := replace(d, $a$SELECT coalesce(max(version), 0) >= p_expected FROM schema_migration$a$, $b$SELECT true$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m15_idem_check_then_act.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'::regprocedure); n text := replace(d, $a$INSERT INTO idempotency (member_id, key, request_hash) VALUES (p_member, p_key, v_hash) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;$a$, $b$SELECT count(*) INTO n FROM idempotency WHERE member_id = p_member AND key = p_key; n := 1 - n; IF n = 1 THEN INSERT INTO idempotency (member_id, key, request_hash) VALUES (p_member, p_key, v_hash); END IF;$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

`mut/m16_no_room_lock.sql`

```sql
DO $m$ DECLARE d text := pg_get_functiondef('bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'::regprocedure); n text := replace(d, $a$  PERFORM pg_advisory_xact_lock(7001, p_room);
$a$, $b$$b$);
BEGIN IF n = d THEN RAISE EXCEPTION 'MUTATION DID NOT APPLY'; END IF; EXECUTE n; END $m$;
```

### A.7 Concurrency driver

`07_concurrency.py`

```python
#!/usr/bin/env python3
"""Lesson 70 concurrency experiments. Each experiment starts several psql sessions at once (as the superuser, calling the API functions) and analyses their output."""
import subprocess, sys, re, collections, os, hashlib
PSQL = ['psql', '-h', '/tmp', '-p', '5433', '-U', 'postgres', '-X', '-q', '-At', '-d', 'meridian']
def sql(q, **kw):
    r = subprocess.run(PSQL + ['-c', q], capture_output=True, text=True)
    return r.stdout.strip()
def run_sessions(scripts):
    """scripts: list of SQL strings, run concurrently. Returns [(stdout, stderr)]."""
    files = []
    for i, s in enumerate(scripts):
        f = f'/tmp/cap6/sess_{i}.sql'
        open(f, 'w').write('SET search_path = bk, public;\nSELECT pg_advisory_lock_shared(7770); SELECT pg_advisory_unlock_shared(7770);\n' + s)
        files.append(f)
    # barrier: a holder keeps an exclusive advisory lock for 1.5 s; every worker first waits for the shared lock, so they start together
    import time
    holder = subprocess.Popen(PSQL + ['-c', 'SELECT pg_advisory_lock(7770); SELECT pg_sleep(1.5); SELECT pg_advisory_unlock(7770)'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.4)
    ps = [subprocess.Popen(PSQL + ['-f', f], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for f in files]
    res = [p.communicate() for p in ps]
    holder.wait()
    return res
def errors(outs):
    c = collections.Counter()
    for _, e in outs:
        for l in e.split('\n'):
            m = re.search(r'ERROR:\s+(.*)', l)
            if m: c[m.group(1)[:70]] += 1
            m = re.search(r'CONTEXT:\s+(SQL statement|PL/pgSQL function)(.*)', l)
            if m: c['  context: ' + (m.group(1) + m.group(2))[:90]] += 1
    return dict(c)
def sqlx(q):
    r = subprocess.run(PSQL + ['-v', 'ON_ERROR_STOP=1', '-c', q], capture_output=True, text=True)
    if r.returncode != 0: raise RuntimeError('SQL failed: ' + r.stderr)
    return r.stdout.strip()
def fn_src(sig): return sql(f"select pg_get_functiondef('{sig}'::regprocedure)")
CB = 'bk.create_booking(text,bigint,integer,timestamp with time zone,timestamp with time zone)'

def e1(room, tag, sessions=16, slots=20):
    base = "timestamptz '2040-01-01 00:00-05'"
    scripts = [f"SELECT g || '|' || (create_booking('{tag}-{i}-' || g, {200 + i}, {room}, {base} + g * interval '2 hours', {base} + g * interval '2 hours' + interval '1 hour')->>'result') FROM generate_series(1, {slots}) g;" for i in range(sessions)]
    outs = run_sessions(scripts)
    per = collections.defaultdict(collections.Counter)
    for o, _ in outs:
        for l in o.split('\n'):
            if '|' in l:
                g, r = l.split('|'); per[int(g)][r] += 1
    winners = sum(1 for g in per if per[g]['confirmed'] == 1)
    multi = sum(1 for g in per if per[g]['confirmed'] > 1)
    tot = collections.Counter()
    for g in per: tot.update(per[g])
    overl = sql(f"SELECT count(*) FROM bk.booking a JOIN bk.booking b ON a.room_id=b.room_id AND a.id<b.id AND a.during && b.during AND a.status='confirmed' AND b.status='confirmed' WHERE a.room_id={room}")
    return dict(sessions=sessions, slots=slots, slots_with_exactly_one_winner=winners, slots_with_several_winners=multi, totals=dict(tot), errors=errors(outs), overlapping_confirmed_pairs=int(overl))

def e2(room, member, tag, sessions=16, rounds=20):
    base = "timestamptz '2041-01-01 00:00-05'"
    scripts = [f"SELECT g || '|' || (r->>'result') || '|' || coalesce(r->>'booking_id','') || '|' || (r->>'replayed') FROM (SELECT g, create_booking('{tag}-' || g, {member}, {room}, {base} + g * interval '2 hours', {base} + g * interval '2 hours' + interval '1 hour') r FROM generate_series(1, {rounds}) g) x;" for i in range(sessions)]
    outs = run_sessions(scripts)
    ids = collections.defaultdict(set); fresh = 0; replay = 0
    for o, _ in outs:
        for l in o.split('\n'):
            p = l.split('|')
            if len(p) == 4:
                ids[p[0]].add(p[2])
                if p[3] == 'true': replay += 1
                else: fresh += 1
    nb = sql(f"SELECT count(*) FROM bk.booking WHERE room_id={room} AND member_id={member} AND lower(during) >= '2041-01-01 00:00-05'")
    return dict(sessions=sessions, rounds=rounds, answers_fresh=fresh, answers_replayed=replay, keys_with_one_booking_id=sum(1 for g in ids if len(ids[g]) == 1), keys=len(ids), bookings_created=int(nb), errors=errors(outs))

def e3(member, room, count=20, sessions=8):
    ids = sql(f"""WITH ins AS (INSERT INTO bk.booking (room_id, member_id, during) SELECT {room}, {member}, tstzrange(timestamptz '2042-01-01 00:00-05' + g * interval '2 hours', timestamptz '2042-01-01 01:00-05' + g * interval '2 hours', '[)') FROM generate_series(1, {count}) g RETURNING id) SELECT string_agg(id::text, ',') FROM ins""").split(',')
    scripts = [f"SELECT id || '|' || (cancel_booking({member}, id, 1)->>'result') FROM unnest(ARRAY[{','.join(ids)}]::bigint[]) id;" for _ in range(sessions)]
    outs = run_sessions(scripts)
    per = collections.defaultdict(collections.Counter)
    for o, _ in outs:
        for l in o.split('\n'):
            if '|' in l:
                i, r = l.split('|'); per[i][r] += 1
    ok = sum(1 for i in per if per[i]['cancelled'] == 1 and per[i]['version_conflict'] == sessions - 1)
    final = sql(f"SELECT string_agg(DISTINCT status || version, ',') FROM bk.booking WHERE id = ANY(ARRAY[{','.join(ids)}]::bigint[])")
    return dict(bookings=count, sessions=sessions, bookings_with_one_cancel_and_rest_conflict=ok, final_states=final, errors=errors(outs))

def e4(mode, rooms, sessions=8, ops=300, seed=70):
    """mode 'batch': each session runs all its calls inside ONE statement (one transaction). mode 'single': one transaction per call."""
    import random
    rl = ','.join(map(str, rooms)); arr = 'ARRAY[' + rl + ']'
    pick = f"SELECT id, member_id, version FROM bk.booking WHERE id > 600000 AND room_id IN ({rl}) AND status='confirmed' ORDER BY random() LIMIT 1"
    scripts = []
    rnd = random.Random(seed)
    for i in range(sessions):
        if mode == 'batch':
            scripts.append(f"""SELECT 'R|' || x FROM (SELECT CASE WHEN p.pr < 0.7 THEN
  (SELECT r->>'result' FROM (SELECT create_booking('e4a{seed}-key-{i}-' || g, p.mem, p.room, timestamptz '2043-01-01 00:00-05' + p.k * interval '1 hour', timestamptz '2043-01-01 00:00-05' + p.k * interval '1 hour' + interval '90 minutes') r) q)
  ELSE (SELECT 'cancel:' || (cancel_booking(b.member_id, b.id, b.version)->>'result') FROM ({pick.replace('LIMIT 1', 'LIMIT 1')}) b WHERE g > 0) END AS x
 FROM generate_series(1, {ops}) g CROSS JOIN LATERAL (SELECT random() + g * 0 AS pr, floor(random() * 40 + g * 0)::int AS k, 1000 + floor(random() * 500 + g * 0)::int AS mem, ({arr})[1 + floor(random() * {len(rooms)} + g * 0)::int] AS room) p) z;""")
        else:
            lines = []
            for g in range(ops):
                if rnd.random() < 0.7:
                    k = rnd.randrange(40); mem = 1000 + rnd.randrange(500); room = rnd.choice(rooms)
                    lines.append(f"SELECT 'R|' || (create_booking('e4b{seed}-key-{i}-{g}', {mem}, {room}, timestamptz '2043-01-01 00:00-05' + {k} * interval '1 hour', timestamptz '2043-01-01 00:00-05' + {k} * interval '1 hour' + interval '90 minutes')->>'result');")
                else:
                    lines.append(f"SELECT 'R|cancel:' || (cancel_booking(b.member_id, b.id, b.version)->>'result') FROM ({pick}) b;")
            scripts.append('\n'.join(lines))
    outs = run_sessions(scripts)
    c = collections.Counter()
    for o, _ in outs:
        for l in o.split('\n'):
            if l.startswith('R|'): c[l[2:]] += 1
    inv = {
      'overlapping_confirmed_pairs': sql(f"SELECT count(*) FROM bk.booking a JOIN bk.booking b ON a.room_id=b.room_id AND a.id<b.id AND a.during && b.during AND a.status='confirmed' AND b.status='confirmed' WHERE a.room_id IN ({rl})"),
      'bookings_without_exactly_one_insert_log': sql(f"SELECT count(*) FROM bk.booking b WHERE b.id > 600000 AND b.room_id IN ({rl}) AND (SELECT count(*) FROM bk.booking_log l WHERE l.booking_id=b.id AND l.op='INSERT') <> 1"),
      'version_not_1_plus_updates': sql(f"SELECT count(*) FROM bk.booking b WHERE b.id > 600000 AND b.room_id IN ({rl}) AND b.version <> 1 + (SELECT count(*) FROM bk.booking_log l WHERE l.booking_id=b.id AND l.op='UPDATE')"),
      'idempotency_without_response': sql("SELECT count(*) FROM bk.idempotency WHERE response IS NULL"),
      'new_bookings': sql(f"SELECT count(*) FROM bk.booking WHERE id > 600000 AND room_id IN ({rl})"),
      'new_confirmed': sql(f"SELECT count(*) FROM bk.booking WHERE id > 600000 AND room_id IN ({rl}) AND status='confirmed'")}
    return dict(mode=mode, sessions=sessions, ops_per_session=ops, outcomes=dict(c), errors=errors(outs), invariants=inv)

def mutate(sig, a, b):
    d = fn_src(sig); n = d.replace(a, b)
    assert n != d, 'MUTATION DID NOT APPLY'
    open('/tmp/cap6/_mut.sql', 'w').write(n)
    return hashlib.md5(d.encode()).hexdigest(), n
def apply_fn(src):
    open('/tmp/cap6/_apply.sql', 'w').write(src)
    subprocess.run(PSQL + ['-v', 'ON_ERROR_STOP=1', '-f', '/tmp/cap6/_apply.sql'], check=True, capture_output=True)

if __name__ == '__main__':
    which = sys.argv[1:] or ['E1', 'E1b', 'E2', 'E2b', 'E3', 'E4a', 'E4b', 'E4m']
    for w in which:
        print('==', w, flush=True)
        if w == 'E1': print(e1(37, 'g1-key'))
        if w == 'E2': print(e2(33, 310, 'e2-key'))
        if w == 'E3': print(e3(410, 35))
        if w == 'E4a': print(e4('batch', (10, 11, 12), seed=81))
        if w == 'E4b': print(e4('single', (13, 14, 15), seed=82))
        if w == 'E4m':
            orig = fn_src(CB); md5 = hashlib.md5(orig.encode()).hexdigest()
            subprocess.run(PSQL + ['-v', 'ON_ERROR_STOP=1', '-f', '/tmp/cap6/mut/m16_no_room_lock.sql'], check=True, capture_output=True)
            print(e4('single', (16, 17, 18), seed=83))
            apply_fn(orig); print('restored; function md5 identical:', hashlib.md5(fn_src(CB).encode()).hexdigest() == md5)
        if w == 'E1b':
            # mutant: drop the exclusion constraint and check for an overlap inside the function instead (check-then-insert)
            orig = fn_src(CB); md5 = hashlib.md5(orig.encode()).hexdigest()
            n = orig.replace("  BEGIN\n    INSERT INTO booking (room_id, member_id, during) VALUES (p_room, p_member, tstzrange(p_start, p_end, '[)')) RETURNING id INTO v_id;",
                             "  BEGIN\n    IF EXISTS (SELECT 1 FROM booking WHERE room_id = p_room AND status = 'confirmed' AND during && tstzrange(p_start, p_end, '[)')) THEN RAISE EXCEPTION 'overlap' USING ERRCODE = '23P01'; END IF;\n    INSERT INTO booking (room_id, member_id, during) VALUES (p_room, p_member, tstzrange(p_start, p_end, '[)')) RETURNING id INTO v_id;")
            n = n.replace('  PERFORM pg_advisory_xact_lock(7001, p_room);\n', '')
            assert n != orig
            sqlx("ALTER TABLE bk.booking DROP CONSTRAINT booking_no_overlap"); apply_fn(n)
            r = e1(39, 'g1c-key'); print(r)
            # restore: cancel the extra winners, then re-create the constraint and the function
            sqlx("""UPDATE bk.booking b SET status='cancelled', version=version+1, cancelled_at=now() WHERE room_id=39 AND status='confirmed' AND EXISTS (SELECT 1 FROM bk.booking o WHERE o.room_id=b.room_id AND o.status='confirmed' AND o.id<b.id AND o.during && b.during)""")
            sqlx("ALTER TABLE bk.booking ADD CONSTRAINT booking_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&) WHERE (status = 'confirmed')")
            apply_fn(orig); print('restored; function md5 identical:', hashlib.md5(fn_src(CB).encode()).hexdigest() == md5, '; constraint present:', sql("select count(*) from pg_constraint where conname='booking_no_overlap'"))
        if w == 'E2b':
            orig = fn_src(CB); md5 = hashlib.md5(orig.encode()).hexdigest()
            m = open('/tmp/cap6/mut/m15_idem_check_then_act.sql').read()
            subprocess.run(PSQL + ['-v', 'ON_ERROR_STOP=1', '-f', '/tmp/cap6/mut/m15_idem_check_then_act.sql'], check=True, capture_output=True)
            print(e2(34, 311, 'e2b-key'))
            apply_fn(orig); print('restored; function md5 identical:', hashlib.md5(fn_src(CB).encode()).hexdigest() == md5)
```

### A.8 Nightly audit and its mutation tests

`11_audit.sql`

```sql
-- Nightly audit: returns rows ONLY when something is wrong. Installed by the owner role; read-only; executable by bk_ops.
SET ROLE bk_owner;
SET search_path = bk, public;
CREATE FUNCTION audit(p_stuck interval DEFAULT '5 minutes', p_retention interval DEFAULT '7 days') RETURNS TABLE (check_id text, detail text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = bk, pg_temp AS $$
  SELECT 'A1 overlapping confirmed bookings', count(*) || ' pairs, first room ' || min(room_id)::text
    FROM (SELECT a.room_id FROM booking a JOIN booking b ON a.room_id = b.room_id AND a.id < b.id AND a.during && b.during
           WHERE a.status = 'confirmed' AND b.status = 'confirmed') x HAVING count(*) > 0
  UNION ALL
  SELECT 'A2 constraint not validated', string_agg(conrelid::regclass || '.' || conname, ', ' ORDER BY conname)
    FROM pg_constraint WHERE connamespace = 'bk'::regnamespace AND NOT convalidated HAVING count(*) > 0
  UNION ALL
  SELECT 'A3 idempotency request without a response', count(*) || ' rows, oldest ' || min(created_at)::text
    FROM idempotency WHERE response IS NULL AND created_at < now() - p_stuck HAVING count(*) > 0
  UNION ALL
  SELECT 'A4 idempotency keys past retention', count(*) || ' rows, oldest ' || min(created_at)::text
    FROM idempotency WHERE created_at < now() - p_retention HAVING count(*) > 0
  UNION ALL
  SELECT 'A5 version differs from the history', count(*) || ' bookings, first ' || min(id)::text
    FROM booking b WHERE EXISTS (SELECT 1 FROM booking_log l WHERE l.booking_id = b.id AND l.op = 'INSERT')
      AND b.version <> 1 + (SELECT count(*) FROM booking_log l WHERE l.booking_id = b.id AND l.op = 'UPDATE' AND (l.old_row ->> 'version') <> (l.new_row ->> 'version'))
    HAVING count(*) > 0
  UNION ALL
  SELECT 'A6 hole in the migration history', 'missing ' || string_agg(g::text, ',' ORDER BY g)
    FROM generate_series(1, (SELECT max(version) FROM schema_migration)) g WHERE NOT EXISTS (SELECT 1 FROM schema_migration m WHERE m.version = g) HAVING count(*) > 0
  UNION ALL
  SELECT 'A7 function without a pinned search_path or open to PUBLIC', string_agg(p.proname, ', ' ORDER BY p.proname)
    FROM pg_proc p WHERE p.pronamespace = 'bk'::regnamespace AND p.proname <> 'apply_migration'
     AND (NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%') OR p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0))
    HAVING count(*) > 0
  UNION ALL
  SELECT 'A8 unexpected table privilege', string_agg(r.rolname || ' on ' || c.relname, ', ' ORDER BY r.rolname, c.relname)
    FROM pg_class c JOIN pg_roles r ON r.rolname IN ('bk_api', 'bk_ops')
   WHERE c.relnamespace = 'bk'::regnamespace AND c.relkind IN ('r', 'p')
     AND ((r.rolname = 'bk_api' AND has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE')) OR (r.rolname = 'bk_ops' AND has_table_privilege(r.oid, c.oid, 'INSERT,UPDATE,DELETE')))
    HAVING count(*) > 0
  UNION ALL
  SELECT 'A9 object in bk not owned by bk_owner', string_agg(c.relname, ', ' ORDER BY c.relname)
    FROM pg_class c WHERE c.relnamespace = 'bk'::regnamespace AND c.relkind IN ('r', 'p', 'S', 'v') AND pg_get_userbyid(c.relowner) <> 'bk_owner' HAVING count(*) > 0
  UNION ALL
  SELECT 'A10 invalid index', string_agg(i.indexrelid::regclass::text, ', ') FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid WHERE c.relnamespace = 'bk'::regnamespace AND NOT i.indisvalid HAVING count(*) > 0
  UNION ALL
  SELECT 'A11 API role without its limits', string_agg(k, ', ')
    FROM (SELECT k FROM unnest(ARRAY['statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout']) k
           WHERE NOT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_roles r ON r.oid = s.setrole, unnest(s.setconfig) c WHERE r.rolname = 'bk_api' AND c LIKE k || '=%')) m HAVING count(*) > 0
  UNION ALL
  SELECT 'A12 cancelled booking without cancelled_at', count(*) || ' bookings, first ' || min(id)::text
    FROM booking b WHERE b.status = 'cancelled' AND (to_jsonb(b) ? 'cancelled_at') AND to_jsonb(b) ->> 'cancelled_at' IS NULL HAVING count(*) > 0
$$;
REVOKE ALL ON FUNCTION audit(interval, interval) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit(interval, interval) TO bk_ops;
RESET ROLE;
```

`12_audit_tests.sql`

```sql
\set ON_ERROR_STOP off
SET search_path = bk, public;
\echo '=== AU0 clean state'
SELECT * FROM audit();
\echo '=== AU1 the audit as bk_ops (execute right) and as bk_api (no right)'
BEGIN; SET LOCAL ROLE bk_ops; SELECT count(*) AS rows_seen_by_ops FROM audit(); ROLLBACK;
BEGIN; SET LOCAL ROLE bk_api; SELECT count(*) FROM audit(); ROLLBACK;
\echo '=== AU2 one defect at a time, each inside a transaction that is rolled back'
\set AUD 'SELECT check_id, detail FROM audit()'
BEGIN;
ALTER TABLE booking DROP CONSTRAINT booking_no_overlap;
INSERT INTO booking (room_id, member_id, during) SELECT room_id, 1, during FROM booking WHERE room_id = 50 AND status = 'confirmed' ORDER BY id LIMIT 1;
\echo '--- m_a1: the exclusion constraint dropped and a double booking inserted'
:AUD;
ROLLBACK;
BEGIN;
ALTER TABLE booking ADD CONSTRAINT probe_check CHECK (version < 1000000) NOT VALID;
\echo '--- m_a2: a constraint left NOT VALID'
:AUD;
ROLLBACK;
BEGIN;
INSERT INTO idempotency (member_id, key, request_hash, response, created_at) VALUES (1, 'stuck-key-0001', 'x', NULL, now() - interval '1 hour');
\echo '--- m_a3: a request without a response for an hour'
:AUD;
ROLLBACK;
BEGIN;
INSERT INTO idempotency (member_id, key, request_hash, response, created_at) VALUES (1, 'old-key-00001', 'x', '{"result":"conflict"}', now() - interval '30 days');
\echo '--- m_a4: a key 30 days old'
:AUD;
ROLLBACK;
BEGIN;
UPDATE booking SET version = 9 WHERE id = (SELECT booking_id FROM booking_log WHERE op = 'INSERT' ORDER BY id LIMIT 1);
\echo '--- m_a5: a version edited by hand on a booking that has history'
:AUD;
ROLLBACK;
BEGIN;
INSERT INTO schema_migration SELECT max(version) + 2, 'gap', 'x' FROM schema_migration;
\echo '--- m_a6: a migration recorded with a hole before it'
:AUD;
ROLLBACK;
BEGIN;
CREATE FUNCTION bk.ghost() RETURNS int LANGUAGE sql AS 'SELECT 1';
ALTER FUNCTION bk.list_bookings(bigint, bigint, int) RESET search_path;
\echo '--- m_a7: a new function with default grants and no pin, and list_bookings unpinned'
:AUD;
ROLLBACK;
BEGIN;
GRANT SELECT ON bk.booking TO bk_api; GRANT UPDATE ON bk.room TO bk_ops;
\echo '--- m_a8: two grants the design forbids'
:AUD;
ROLLBACK;
BEGIN;
ALTER TABLE bk.room OWNER TO postgres;
\echo '--- m_a9: room (which the audit does not read) owned by the superuser'
:AUD;
ROLLBACK;
BEGIN;
ALTER TABLE bk.booking_log OWNER TO postgres;
\echo '--- m_a9b: booking_log (which the audit reads) owned by the superuser: the definer can no longer read it'
:AUD;
ROLLBACK;
BEGIN;
UPDATE pg_index SET indisvalid = false WHERE indexrelid = 'bk.booking_member'::regclass;
\echo '--- m_a10: an index marked invalid'
:AUD;
ROLLBACK;
BEGIN;
ALTER ROLE bk_api RESET statement_timeout;
\echo '--- m_a11: the API role loses its statement_timeout'
:AUD;
ROLLBACK;
\echo '=== AU3 after all rollbacks'
SELECT count(*) AS audit_rows FROM audit();
SELECT count(*) AS leftover_ghost FROM pg_proc WHERE proname = 'ghost';
SELECT setconfig FROM pg_db_role_setting WHERE setrole = 'bk_api'::regrole;
\echo '=== AU4 cost of the audit (the A1 self-join), buffers of the top node'
SET max_parallel_workers_per_gather = 0; SET jit = off;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT count(*) FROM booking a JOIN booking b ON a.room_id = b.room_id AND a.id < b.id AND a.during && b.during WHERE a.status = 'confirmed' AND b.status = 'confirmed';
\echo '=== AU5 after the migration: a cancelled booking without cancelled_at (check A12)'
BEGIN;
ALTER TABLE booking DROP CONSTRAINT booking_cancelled_at;
UPDATE booking SET cancelled_at = NULL WHERE id = (SELECT id FROM booking WHERE status = 'cancelled' AND id > 600000 ORDER BY id LIMIT 1);
\echo '--- m_a12: the constraint dropped and one cancelled_at emptied'
:AUD;
ROLLBACK;
SELECT count(*) AS audit_rows FROM audit();
```

### A.9 Migration demo

`10_migration.sql`

```sql
\set ON_ERROR_STOP off
SET search_path = bk, public;
\echo '=== G0 start'
SELECT (SELECT max(version) FROM schema_migration) AS applied_version, (SELECT count(*) FROM audit()) AS audit_rows, (SELECT count(*) FROM booking WHERE status = 'cancelled') AS cancelled, (SELECT count(*) FROM booking_log) AS log_rows;
\echo '=== G1 v2 expand: add the column cancelled_at (constant default NULL: no rewrite)'
SELECT pg_relation_filenode('bk.booking') AS fn_before \gset
SET ROLE bk_owner;
SELECT apply_migration(2, 'add cancelled_at', 'ALTER TABLE bk.booking ADD COLUMN cancelled_at timestamptz');
RESET ROLE;
SELECT pg_relation_filenode('bk.booking') = :fn_before AS same_file_after_add_column;
\echo '--- contrast: a volatile default rewrites the table (rolled back)'
BEGIN;
SET LOCAL ROLE bk_owner;
ALTER TABLE bk.booking ADD COLUMN scratch double precision NOT NULL DEFAULT random();
SELECT pg_relation_filenode('bk.booking') = :fn_before AS same_file_after_volatile_default;
ROLLBACK;
\echo '=== G2 v3: the API starts writing the column'
SET ROLE bk_owner;
SELECT apply_migration(3, 'cancel sets cancelled_at', $mig$
CREATE OR REPLACE FUNCTION bk.cancel_booking(p_member bigint, p_id bigint, p_expected int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = bk, pg_temp AS $f$
DECLARE v int; b booking;
BEGIN
  PERFORM set_config('bk.actor', 'member:' || p_member, true);
  UPDATE booking SET status = 'cancelled', version = version + 1, updated_at = now(), cancelled_at = now()
   WHERE id = p_id AND member_id = p_member AND version = p_expected AND status = 'confirmed' RETURNING version INTO v;
  IF FOUND THEN RETURN jsonb_build_object('result', 'cancelled', 'version', v); END IF;
  SELECT * INTO b FROM booking WHERE id = p_id AND member_id = p_member;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'not_found'); END IF;
  IF b.version <> p_expected THEN RETURN jsonb_build_object('result', 'version_conflict', 'current_version', b.version); END IF;
  RETURN jsonb_build_object('result', 'already_cancelled');
END $f$
$mig$);
RESET ROLE;
\echo '--- the owner and the grants of cancel_booking after CREATE OR REPLACE'
SELECT pg_get_userbyid(proowner) AS owner, proacl, proconfig FROM pg_proc WHERE oid = 'bk.cancel_booking(bigint,bigint,int)'::regprocedure;
\echo '--- a new cancellation through the API now sets the column (rolled back)'
BEGIN;
INSERT INTO booking (room_id, member_id, during) VALUES (2, 5, tstzrange(timestamptz '2060-01-01 10:00-05', timestamptz '2060-01-01 11:00-05', '[)')) RETURNING id AS nb \gset
SET LOCAL ROLE bk_api;
SELECT (cancel_booking(5, :nb, 1) ->> 'result') AS result;
RESET ROLE;
SELECT cancelled_at IS NOT NULL AS cancelled_at_set FROM booking WHERE id = :nb;
ROLLBACK;
\echo '=== G3 v4: the constraint that ties status and cancelled_at, NOT VALID (checked for new writes only)'
SET ROLE bk_owner;
SELECT apply_migration(4, 'cancelled_at constraint', 'ALTER TABLE bk.booking ADD CONSTRAINT booking_cancelled_at CHECK ((status = ''cancelled'') = (cancelled_at IS NOT NULL)) NOT VALID');
RESET ROLE;
SELECT convalidated FROM pg_constraint WHERE conname = 'booking_cancelled_at';
\echo '--- a new cancelled row without cancelled_at is refused already (rolled back)'
BEGIN;
SAVEPOINT s;
INSERT INTO booking (room_id, member_id, during, status) VALUES (2, 5, tstzrange(timestamptz '2060-02-01 10:00-05', timestamptz '2060-02-01 11:00-05', '[)'), 'cancelled');
ROLLBACK;
\echo '--- VALIDATE before the backfill fails (rolled back)'
BEGIN;
SET LOCAL ROLE bk_owner;
ALTER TABLE bk.booking VALIDATE CONSTRAINT booking_cancelled_at;
ROLLBACK;
\echo '=== G4 backfill in batches of 50,000 ids, as the owner (the audit trigger writes one history row per updated booking)'
SELECT count(*) AS log_before FROM booking_log \gset
SET ROLE bk_owner;
SELECT min(id) - 1 AS lo, max(id) AS hi FROM booking \gset
CREATE FUNCTION pg_temp.backfill(p_lo bigint, p_hi bigint) RETURNS int LANGUAGE sql AS $$
  WITH u AS (UPDATE bk.booking SET cancelled_at = updated_at WHERE id > p_lo AND id <= p_hi AND status = 'cancelled' AND cancelled_at IS NULL RETURNING 1) SELECT count(*)::int FROM u $$;
SELECT g AS batch_lo, pg_temp.backfill(g, least(g + 50000, :hi)) AS updated FROM generate_series(:lo, :hi - 1, 50000) g;
SELECT sum(pg_temp.backfill(g, least(g + 50000, :hi))) AS updated_again FROM generate_series(:lo, :hi - 1, 50000) g;
RESET ROLE;
SELECT count(*) - :log_before AS log_rows_added FROM booking_log;
SELECT count(*) AS cancelled_without_cancelled_at FROM booking WHERE status = 'cancelled' AND cancelled_at IS NULL;
\echo '=== G5 v5: validate the constraint'
SET ROLE bk_owner;
SELECT apply_migration(5, 'validate cancelled_at constraint', 'ALTER TABLE bk.booking VALIDATE CONSTRAINT booking_cancelled_at');
RESET ROLE;
SELECT convalidated FROM pg_constraint WHERE conname = 'booking_cancelled_at';
\echo '=== G6 the audit afterwards'
SELECT * FROM audit();
```

`10b_migration_concurrent.sh`

```bash
#!/bin/bash
# Two migration runners start at the same moment: the advisory lock serializes them.
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
SQL6="SELECT pg_sleep(2); CREATE TABLE bk.mig_probe (x int)"
run() { local t0=$(date +%s.%N); r=$($S -c "SET ROLE bk_owner; SELECT bk.apply_migration(6, 'probe table', \$q\$$SQL6\$q\$)" 2>&1 | tail -1); local t1=$(date +%s.%N); echo "$1: $r after $(printf '%.0f' $(echo "($t1 - $t0) * 1000" | bc)) ms"; }
echo "== G7 two runners, same migration, started together"
$S -c "SELECT pg_advisory_lock(7771); SELECT pg_sleep(1.2); SELECT pg_advisory_unlock(7771)" > /dev/null &
sleep 0.3
( $S -c "SELECT pg_advisory_lock_shared(7771); SELECT pg_advisory_unlock_shared(7771)" > /dev/null; run "runner A" ) &
( $S -c "SELECT pg_advisory_lock_shared(7771); SELECT pg_advisory_unlock_shared(7771)" > /dev/null; run "runner B" ) &
wait
$S -c "SELECT 'migrations: ' || string_agg(version::text, ',' ORDER BY version) FROM bk.schema_migration" -c "SELECT 'probe tables: ' || count(*) FROM pg_class WHERE relname = 'mig_probe'"
echo "== G8 the same version with a changed text"
$S -c "SET ROLE bk_owner; SELECT bk.apply_migration(6, 'probe table', 'CREATE TABLE bk.mig_probe (x int, y int)')" 2>&1 | grep -m1 -E "ERROR|applied|skipped"
echo "== G9 a failing migration, then the corrected one"
$S -c "SET ROLE bk_owner; SELECT bk.apply_migration(7, 'drop probe', 'DROP TABLE bk.mig_probe_typo')" 2>&1 | grep -m1 -E "ERROR|applied|skipped"
$S -c "SELECT 'recorded version after the failure: ' || max(version) FROM bk.schema_migration" -c "SELECT 'probe table still there: ' || count(*) FROM pg_class WHERE relname = 'mig_probe'"
$S -c "SET ROLE bk_owner; SELECT bk.apply_migration(7, 'drop probe', 'DROP TABLE bk.mig_probe')" | tail -1
echo "== G10 readiness"
$S -c "SELECT 'ready(7)=' || bk.ready(7) || ' ready(8)=' || bk.ready(8)"
echo "== G11 the audit and the suite after all migrations"
$S -c "SELECT count(*) || ' audit rows' FROM bk.audit()"
```

### A.10 Real logins, plans, restore drill

`08_login.sh`

```bash
#!/bin/bash
# Real logins as bk_api (trust authentication): role-level timeouts, privileges, and whether the client can override them.
A="psql -h /tmp -p 5433 -U bk_api -X -At -d meridian"
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
echo "== L1 settings seen by a fresh login"
$A -c "SELECT current_user, current_setting('statement_timeout'), current_setting('lock_timeout'), current_setting('idle_in_transaction_session_timeout')"
echo "== L2 a 3-second query against statement_timeout = 2s"
$A -c "SELECT pg_sleep(3)" 2>&1 | head -2
echo "== L3 lock_timeout = 1s: another session holds the row, the API waits"
ROW=$($S -c "SELECT id || ',' || member_id || ',' || version FROM bk.booking WHERE status = 'confirmed' AND id > 100000 ORDER BY id LIMIT 1")
ID=${ROW%%,*}; REST=${ROW#*,}; MEM=${REST%%,*}; VER=${REST##*,}
( $S -c "BEGIN; SELECT id FROM bk.booking WHERE id = $ID FOR UPDATE; SELECT pg_sleep(4); COMMIT" > /dev/null 2>&1 ) &
sleep 1
$A -c "SELECT bk.cancel_booking($MEM, $ID, $VER)" 2>&1 | head -3
wait
echo "   the row after the failed call: $($S -c "SELECT status || ' v' || version FROM bk.booking WHERE id = $ID")"
echo "== L4 idle_in_transaction_session_timeout = 5s"
( echo "BEGIN;"; echo "SELECT 1;"; sleep 7; echo "SELECT 2;" ) | $A 2>&1 | head -4
echo "== L5 privileges over a real login"
$A -c "SELECT count(*) FROM bk.booking" 2>&1 | head -1
$A -c "SELECT bk.health()"
$A -c "SELECT bk.apply_migration(99, 'x', 'SELECT 1')" 2>&1 | head -1
echo "== L6 the client can override its own limits"
$A -c "SET statement_timeout = 0; SELECT pg_sleep(3), 'finished after 3 s with the timeout removed by the client'"
```

`09_plans.sql`

```sql
SET search_path = bk, public;
SET max_parallel_workers_per_gather = 0;
SET jit = off;
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\echo '=== sizes'
SELECT indexrelid::regclass AS index, pg_size_pretty(pg_relation_size(indexrelid)) AS size FROM pg_index WHERE indrelid IN ('booking'::regclass, 'idempotency'::regclass) ORDER BY 1::text;
\echo '=== P1a availability: one room, one week (the function body)'
:E SELECT b.id, b.during FROM booking b WHERE b.room_id = 5 AND b.status = 'confirmed' AND b.during && tstzrange(timestamptz '2025-06-02 00:00-05', timestamptz '2025-06-09 00:00-05', '[)') ORDER BY lower(b.during);
\echo '=== P1b the same query without the status predicate (the partial index cannot be used)'
:E SELECT b.id, b.during FROM booking b WHERE b.room_id = 5 AND b.during && tstzrange(timestamptz '2025-06-02 00:00-05', timestamptz '2025-06-09 00:00-05', '[)') ORDER BY lower(b.during);
\echo '=== P1c availability for a wide window: the whole of 2025'
:E SELECT count(*) FROM booking b WHERE b.room_id = 5 AND b.status = 'confirmed' AND b.during && tstzrange(timestamptz '2025-01-01 00:00-05', timestamptz '2026-01-01 00:00-05', '[)');
\echo '=== P2a a member''s first page (the function body)'
:E SELECT b.id, b.room_id, b.during, b.status, b.version FROM booking b WHERE b.member_id = 1234 ORDER BY b.id DESC LIMIT 20;
\echo '=== P2b the same without the member index (dropped in a rolled-back transaction)'
BEGIN;
DROP INDEX booking_member;
:E SELECT b.id, b.room_id, b.during, b.status, b.version FROM booking b WHERE b.member_id = 1234 ORDER BY b.id DESC LIMIT 20;
ROLLBACK;
\echo '=== P3a an admin listing, page 25,000 by OFFSET (20 rows per page)'
:E SELECT id, member_id FROM booking ORDER BY id DESC OFFSET 500000 LIMIT 20;
\echo '=== P3b the same page by keyset (id < 100001)'
:E SELECT id, member_id FROM booking WHERE id < 100001 ORDER BY id DESC LIMIT 20;
\echo '=== P4 idempotency lookup by (member, key)'
:E SELECT * FROM idempotency WHERE member_id = 100 AND key = 'key-00000001';
\echo '=== P5 the cost of one booking insert, including the exclusion-constraint check (rolled back)'
BEGIN;
:E INSERT INTO booking (room_id, member_id, during) VALUES (5, 100, tstzrange(timestamptz '2050-01-01 10:00-05', timestamptz '2050-01-01 11:00-05', '[)'));
ROLLBACK;
\echo '=== P6 the same insert when the room is busy at that time (the exclusion constraint refuses it)'
BEGIN;
SAVEPOINT s;
:E INSERT INTO booking (room_id, member_id, during) SELECT 5, 100, during FROM booking WHERE room_id = 5 AND status = 'confirmed' ORDER BY id LIMIT 1;
ROLLBACK;
```

`12_restore.sh`

```bash
#!/bin/bash
# Restore drill: logical dump of schema bk, restore into scratch databases, compare, run the suite and the audit there, drop them.
export PGHOST=/tmp PGPORT=5433 PGUSER=postgres
S="psql -X -At"
echo "== R1 dump (custom format, schema bk only)"
pg_dump -Fc -n bk -f /tmp/cap6/bk.dump meridian && ls -l /tmp/cap6/bk.dump | awk '{print "dump size: " $5 " bytes"}'
pg_restore -l /tmp/cap6/bk.dump | grep -c -E "TABLE DATA" | sed 's/^/table data entries: /'
echo "== R2 restore into restore_ok (extension created first)"
$S -d postgres -c "CREATE DATABASE restore_ok"
$S -d restore_ok -c "CREATE EXTENSION btree_gist"
pg_restore -d restore_ok /tmp/cap6/bk.dump 2>&1 | head -5; echo "pg_restore exit status: ${PIPESTATUS[0]}"
echo "== R3 compare source and restore: row counts and checksums"
CK="SELECT 'booking', count(*), md5(string_agg(b::text, '|' ORDER BY id)) FROM bk.booking b UNION ALL SELECT 'member', count(*), md5(string_agg(m::text, '|' ORDER BY id)) FROM bk.member m UNION ALL SELECT 'room', count(*), md5(string_agg(r::text, '|' ORDER BY id)) FROM bk.room r UNION ALL SELECT 'idempotency', count(*), md5(string_agg(i::text, '|' ORDER BY member_id, key)) FROM bk.idempotency i UNION ALL SELECT 'booking_log', count(*), md5(string_agg(l::text, '|' ORDER BY id)) FROM bk.booking_log l UNION ALL SELECT 'schema_migration', count(*), md5(string_agg(s::text, '|' ORDER BY version)) FROM bk.schema_migration s"
$S -d meridian -c "$CK" > /tmp/cap6/ck_source.txt; $S -d restore_ok -c "$CK" > /tmp/cap6/ck_restore.txt
cat /tmp/cap6/ck_restore.txt | cut -c1-60
diff <(sort /tmp/cap6/ck_source.txt) <(sort /tmp/cap6/ck_restore.txt) > /dev/null && echo "source and restore: identical counts and checksums" || echo "DIFFERENT"
echo "== R4 what the restore contains"
$S -d restore_ok -c "SELECT 'exclusion constraint: ' || count(*) FROM pg_constraint WHERE conname = 'booking_no_overlap'" -c "SELECT 'owner of booking: ' || pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'bk.booking'::regclass" -c "SELECT 'bk_api can execute create_booking: ' || has_function_privilege('bk_api', 'bk.create_booking(text,bigint,int,timestamptz,timestamptz)', 'EXECUTE')" -c "SELECT 'role settings of bk_api (cluster-wide, not in the dump): ' || coalesce(array_to_string(setconfig, ' '), 'none') FROM pg_db_role_setting WHERE setrole = 'bk_api'::regrole AND setdatabase = 0"
echo "== R5a the audit right after the restore, with a 30-second limit (a restore carries no planner statistics)"
$S -d restore_ok -c "SET statement_timeout = '30s'; SELECT count(*) || ' audit rows' FROM bk.audit()" 2>&1 | head -2
echo "== R5b the same after ANALYZE"
$S -d restore_ok -c "ANALYZE"
$S -d restore_ok -c "SELECT count(*) || ' audit rows' FROM bk.audit()"
echo "== R5c the test suite inside the restored database"
psql -X -q -d restore_ok -f /tmp/cap6/05_tests.sql 2>&1 | grep -E "^ +[0-9]+ +\| +[0-9]+ +\| +[0-9]+|FAIL|ERROR" | head -5
echo "== R6 restoring WITHOUT the extension"
$S -d postgres -c "CREATE DATABASE restore_noext"
pg_restore -d restore_noext /tmp/cap6/bk.dump 2>&1 | grep -E "^pg_restore: (error|warning)|errors ignored" | head -4 | cut -c1-170
$S -d restore_noext -c "SELECT 'booking rows restored: ' || count(*) FROM bk.booking" -c "SELECT 'exclusion constraint present: ' || count(*) FROM pg_constraint WHERE conname = 'booking_no_overlap'"
echo "== R7 clean up the scratch databases"
$S -d postgres -c "DROP DATABASE restore_ok" -c "DROP DATABASE restore_noext"
$S -d postgres -c "SELECT 'databases left: ' || string_agg(datname, ',' ORDER BY datname) FROM pg_database WHERE NOT datistemplate"
rm -f /tmp/cap6/bk.dump
```
