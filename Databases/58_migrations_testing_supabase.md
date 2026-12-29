---
layout: default
title: "Lesson 58 — Migrations, Idempotency, Retries, Integration Testing and Supabase"
---

# Lesson 58 — Migrations, Idempotency, Retries, Integration Testing and Supabase

**Module 20 — SQL in Real Software Engineering** · Lesson 3 of 3 (**Module 20 complete**)
**Prerequisites:** [Lesson 23](23_constraints_keys_referential_actions.md) (constraints, deferrable foreign keys), [Lesson 27](27_views_materialized_views.md) (views), [Lesson 38](38_transactions_acid.md) (transactions), [Lesson 39](39_transaction_design.md) (retries, idempotency), [Lesson 42](42_locking_deadlocks.md) (locks), [Lesson 48](48_roles_privileges_rls.md) (roles, RLS), [Lesson 50](50_connections_pooling_monitoring.md) (pooling, session state), [Lesson 52](52_migrations_operations_troubleshooting.md) (the migration runner, lock queue, `CONCURRENTLY`), [Lesson 54](54_cqrs_events_outbox_cdc.md) (outbox), [Lesson 56](56_node_typescript_drivers_pools.md) and [Lesson 57](57_orms_query_builders_n_plus_1.md) (application data access).
**Next:** Lesson 59 — PostgreSQL vs MySQL vs SQLite (see [roadmap](00_roadmap.md)).

**Scope:** the engineering practices that keep a database change **safe to repeat**. **Idempotent migrations** (what `IF NOT EXISTS` does and, more importantly, what it hides); **resumable data backfills**; **idempotent writes** (idempotency keys, `ON CONFLICT`, detecting key reuse, the concurrent case); how **retries** and idempotency fit together; **integration-test isolation** (rollback per test, truncate, template databases, schema per worker) and the ways each one lies; **schema drift detection**; and **Supabase** as a worked example of PostgreSQL used as a platform: roles, RLS with JWT claims, views, the migration CLI and connection modes. Lesson 52 built the runner; this lesson is about **what goes inside the migrations and the tests around them**.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, **[lib]**, and **[Supabase]** for platform behavior.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** (the lab cluster, Unix socket, user `postgres`, `trust`) with `psql` and `pg_dump`. **The cluster was found stopped again at the start of this lesson and I restarted it with the lab's start script (data intact).** Side effects, all reversed: a scratch schema `k` (dropped), two scratch roles `l58_anon` and `l58_authenticated` (dropped), several scratch **databases** `l58_*` created from a template and dropped, short-lived scratch schemas `w1`/`w2` (dropped), and sessions I started with `pg_sleep` that ended on their own; **no server setting changed** (including `track_functions`, which I set only **per session**); Meridian's tables were only read (still 200,000 orders). **Supabase was not run**: there is no Supabase project or CLI in the lab. What I ran is a **PostgreSQL emulation of the pattern** (roles, a `uid()` function reading a setting, RLS policies); the statements about Supabase itself come from its public documentation, which I read while preparing this lesson (see the references) and mark **documented, not run**. I ran the test-isolation and RLS experiments in `psql`, not through a Node test runner, so **no framework behavior is claimed**. Results are single runs; I report counts, plan shapes and error messages, **no timings**, so nothing is a benchmark.

---

## 0. Retrieval warm-up

1. In Lesson 52, what did the checksum column in `schema_migrations` protect against, and what protected two runners from running one migration twice?
2. In Lesson 39, why must a retried transaction be safe to run again?
3. In Lesson 56, what happened to a session-level `SET` when a pooled client was released?
4. Predict: a test inserts a row that violates a `DEFERRABLE INITIALLY DEFERRED` foreign key and then rolls back. Does the test see an error? (Answer in 3.2.)

---

## 1. Idempotent migrations

**Idempotent:** running it twice leaves the same state as running it once, with no error. Migration runners (Lesson 52) already avoid re-running a recorded file; idempotency is a **second line of defense** for partial runs, for environments created by hand, and for repeatable scripts. But the usual tool, `IF NOT EXISTS`, has a sharp edge.

### 1.1 `IF NOT EXISTS` checks the name, not the definition

```sql
CREATE TABLE IF NOT EXISTS widgets (id int PRIMARY KEY, name text);
CREATE TABLE IF NOT EXISTS widgets (id bigint PRIMARY KEY, name text NOT NULL, price numeric(10,2));
-- NOTICE: relation "widgets" already exists, skipping
```

The second statement was **skipped** and the table kept its **original** shape: `id integer`, `name text` nullable, **no `price` column**. The migration "succeeded" and the database does not match what the migration says. Same for the others:

```sql
ALTER TABLE widgets ADD COLUMN IF NOT EXISTS name int;      -- skipped; the column stayed text
CREATE INDEX IF NOT EXISTS widgets_ix ON widgets (id);
CREATE INDEX IF NOT EXISTS widgets_ix ON widgets (name);    -- skipped; the index stayed on (id)
```

**Lesson:** a guard makes the statement **silent**, not **correct**. It turns "object exists with a different definition" from a loud error into a notice nobody reads. Use guards for **idempotent re-runs of the same migration**, and use **checks** (below) to catch drift.

### 1.2 What has a guard and what does not

| Statement | Guard? | What I observed |
|---|---|---|
| `CREATE TABLE`, `CREATE INDEX`, `CREATE SCHEMA`, `CREATE EXTENSION`, `ADD COLUMN`, `DROP ... IF EXISTS` | `IF [NOT] EXISTS` | skipped silently with a `NOTICE` |
| `ALTER TABLE ... ADD CONSTRAINT` | **none** | the second run: `ERROR: constraint "price_pos" for relation "widgets" already exists`; `ADD CONSTRAINT IF NOT EXISTS` is a **syntax error** |
| `CREATE TYPE ... AS ENUM` | **none** | `ERROR: type "mood" already exists` |
| `ALTER TYPE ... ADD VALUE` | `IF NOT EXISTS` | first call added `'c'`; second: `enum label "c" already exists, skipping` |
| `CREATE OR REPLACE FUNCTION` | replace | changing the return type fails: `ERROR: cannot change return type of existing function` + hint to `DROP FUNCTION` first |

For constraints and types, guard with a **catalog check** in a `DO` block:

```sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'price_pos' AND conrelid = 'k.widgets'::regclass) THEN
    ALTER TABLE k.widgets ADD CONSTRAINT price_pos CHECK (id > 0);
  END IF;
END $$;
```

In my run the block printed `already there`, and **it did not compare the definition** (it checks the name only), the same limitation as `IF NOT EXISTS`. A stricter guard compares `pg_get_constraintdef(oid)` and **fails** if it differs (design; **not run here**). **[PG]** The unguarded constraint and enum cases are PostgreSQL behavior; other systems differ (Lessons 59–60).

### 1.3 Idempotent is not the same as safe

A migration that is idempotent is still subject to everything in Lesson 52: the lock it takes, whether it rewrites the table, whether `CONCURRENTLY` files stay single-statement. Idempotency answers **"can I run it again?"**, not **"can I run it now?"**.

### 1.4 Detect drift instead of hiding it

I created a database from a template, changed one copy (`ADD COLUMN extra int`, `CREATE INDEX t_v_ix`), and compared `pg_dump -s --no-owner` output of the two:

```text
<     v text
>     v text,
>     extra integer
> CREATE INDEX t_v_ix ON public.t USING btree (v);
```

A schema-only dump diff is a **cheap drift check**: in CI, build a database from the migrations only, dump it, and compare it with the dump of the staging or production schema (or with a committed schema file). It will show missing and extra objects that `IF NOT EXISTS` would have hidden. Caveats: dump output ordering and version differences can add noise; use the same `pg_dump` major version; **not run against a real production database here**.

---

## 2. Resumable data backfills

A schema migration that also **changes data** (backfilling a new column) is where idempotency matters most, because it is slow and may be interrupted. Compare:

**Resumable** (the predicate finds the remaining work), in batches of 10,000 with a `COMMIT` per batch (**[PG 11+]** procedures can commit; Lesson 29), on a scratch table of 100,000 rows:

```text
CALL backfill(3);   -- stopped on purpose after 3 batches
  batch 1 updated 10000 rows, batch 2 ... , batch 3 ...      remaining = 70000
CALL backfill(100); -- rerun
  batches 1..7 updated 10000 rows each                        remaining = 0
CALL backfill(100); -- run again                              (no batches; nothing to do)
```

```sql
UPDATE todos SET title_len = length(title)
WHERE id IN (SELECT id FROM todos WHERE title_len IS NULL ORDER BY id LIMIT 10000);
```

The run could be **killed at any point and restarted**; each committed batch stays done.

**Not resumable** (an arithmetic update):

```sql
UPDATE todos SET bumps = bumps + 1 WHERE id <= 1000;   -- run twice
SELECT max(bumps) ...;  -- 2
```

Running it twice **applied it twice**. Rule: a backfill should be **"set X to the right value where it is not yet right"**, never **"change X by a delta"**.

Practical points (**reasoned, not measured here**): batch to bound locks and WAL (Lesson 44) and to let autovacuum keep up (Lesson 45); run it **outside the schema-change transaction** (otherwise one long transaction holds everything, Lesson 39); add the `NOT NULL`/validated constraint **after** the backfill (the expand/contract steps of Lesson 52, 2.4); make a progress marker visible (the remaining-count query).

---

## 3. Idempotent writes

Retries (Lesson 56, 4.4) are only safe if repeating the work does not repeat the **effect**. At the database level the usual tool is a **unique key** that names the operation.

### 3.1 `ON CONFLICT DO NOTHING` and what it cannot tell you

```sql
CREATE TABLE payments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  idem_key text NOT NULL UNIQUE, req_hash text NOT NULL, amount numeric(10,2) NOT NULL, response jsonb);

INSERT ... ('K1','h1',10.00) ON CONFLICT (idem_key) DO NOTHING RETURNING id;   -- id 1
INSERT ... ('K1','h1',10.00) ON CONFLICT (idem_key) DO NOTHING RETURNING id;   -- 0 rows (a retry)
INSERT ... ('K1','h2',99.00) ON CONFLICT (idem_key) DO NOTHING RETURNING id;   -- 0 rows (a DIFFERENT request!)
```

The second and third calls both returned **0 rows**: from the result alone, a **harmless replay** and a **different payload under the same key** look identical. The table still held only `K1 / h1 / 10.00`.

**Detect key reuse** by storing a hash of the request and comparing on conflict:

```sql
WITH ins AS (INSERT INTO payments (idem_key, req_hash, amount) VALUES ('K1','h2',99.00)
             ON CONFLICT (idem_key) DO NOTHING RETURNING id, req_hash)
SELECT 'inserted' AS outcome, id, req_hash FROM ins
UNION ALL
SELECT CASE WHEN p.req_hash = 'h2' THEN 'replay' ELSE 'KEY REUSED WITH DIFFERENT PAYLOAD' END, p.id, p.req_hash
FROM payments p WHERE p.idem_key = 'K1' AND NOT EXISTS (SELECT 1 FROM ins);
-- KEY REUSED WITH DIFFERENT PAYLOAD | 1 | h1
```

A replay returns the stored response (the `response` column) instead of redoing the work; a different payload is an **error to the caller**. **`DO UPDATE` is the opposite trap:** `ON CONFLICT (idem_key) DO UPDATE SET amount = EXCLUDED.amount` **silently overwrote** `10.00` with `99.00` (a retry became a change). Use `DO UPDATE` only when "last write wins" is genuinely the intent.

### 3.2 Side effects of the guard

- **Identity values are consumed by skipped inserts.** After two skipped inserts, the next new row got **id 4** (`K1` had id 1; the two skips used 2 and 3). Gaps are normal (Lesson 22/23 on keys; sequences are not transactional, Lesson 38).
- **Concurrency:** six sessions started at once, all inserting key `X` with `DO NOTHING`; **exactly one inserted** (`won by 1`) and the table held **1 row**. The unique index is what serializes them, not application code. (One run; which session won is arbitrary.)
- **Without a key** (committed insert, client times out, client retries): the table held **2 rows** for one intended order. The database cannot know the second call is a retry; **the key is the only thing that can**. That is the "commit-unknown" case (retries and idempotency are Lesson 39): after a lost acknowledgement, the client does not know whether it committed.

### 3.3 Design points (reasoned, not run)

- Generate the key **on the client, once per user intent** (a button click), and send the same key on every retry; a server-generated key cannot protect a lost response.
- Store the **outcome** with the key (status, response) so a replay returns the same answer; expire old keys with a retention rule.
- For messages consumed from a queue, the same idea is the **inbox table** of Lesson 54.
- Keep the key insert and the business change in **one transaction**, so there is never a key without its effect or the reverse.

---

## 4. Retries, put together

A short checklist; each item was shown elsewhere:

| Failure | Retry? | Needs |
|---|---|---|
| serialization failure `40001`, deadlock `40P01` | yes, whole transaction (Lesson 56, 4.4) | bounded attempts, backoff, repeatable work |
| lock timeout `55P03` / statement timeout `57014` during a **migration** | yes, with a **fresh** attempt later (Lesson 52, 2.3) | `lock_timeout` set so the migration does not queue behind long transactions |
| connection lost, outcome unknown | only if **idempotent** (3.1) | idempotency key |
| constraint violation (`23xxx`) | **no**: the same input fails again | map to an application error |
| failed migration inside a transaction | rerun after fixing | transactional DDL left nothing behind (Lesson 52, 3); a `CONCURRENTLY` file can leave an **invalid** index to drop first |

The pattern is always the same: **make the operation repeatable first**, then retry. Retrying a non-idempotent operation is how duplicates are made (the 2-row case above).

---

## 5. Integration testing against a real PostgreSQL

Unit tests with a mock database cannot see constraints, types, locks, RLS or SQL syntax. **Integration tests** run against a real PostgreSQL (the same major version as production). The design question is **isolation between tests**. Each strategy below was tried, and each **lies in a specific way**.

### 5.1 Rollback per test

Wrap each test in `BEGIN ... ROLLBACK`. Rows vanish, fast. What does **not** roll back or behave the same:

- **Identity/sequence values advance.** Two rolled-back inserts returned ids **1** and **2**; the table was empty afterwards (`rows_left 0`). A test that asserts "the id is 1" passes alone and fails after another test (Lesson 38: sequences are not transactional).
- **Deferred constraints are not checked.** A foreign key declared `DEFERRABLE INITIALLY DEFERRED` accepted an order for a customer that **does not exist** (`inside test, no error yet`) and the test rolled back with **no error**. The same code **committed** failed:

```text
ERROR: insert or update on table "ord" violates foreign key constraint "ord_cust_id_fkey"
DETAIL: Key (cust_id)=(999) is not present in table "cust".
```

An immediate foreign key failed at the statement. To make a rolled-back test see the deferred check, add **`SET CONSTRAINTS ALL IMMEDIATE`** before the rollback (which raised the same error). **A rolled-back test cannot see commit-time behavior**: deferred constraints, **`NOTIFY`** (a rolled-back `NOTIFY` delivered nothing; the committed one arrived), commit hooks, outbox publishers that read committed rows (Lesson 54), and anything that depends on **another connection** seeing the data.
- **`now()` is frozen** at transaction start: after `pg_sleep(0.3)`, `now()` still equalled its earlier value while `clock_timestamp()` had advanced (both `t`). Tests of "created a moment later" need `clock_timestamp()` or an injected clock.
- **Concurrency cannot be tested** in one transaction: two sessions cannot see each other's uncommitted rows, and locks/isolation (Lessons 40–42) need real concurrent transactions that **commit**.

### 5.2 Truncate between tests

`TRUNCATE ... RESTART IDENTITY` resets identity (the next insert got id **1**). A table referenced by a foreign key cannot be truncated alone (`ERROR: cannot truncate a table referenced in a foreign key constraint`, hint: truncate the referencing table at the same time or use `CASCADE`); listing all the tables in one statement worked and left every table empty. `TRUNCATE` takes an **`ACCESS EXCLUSIVE`** lock (Lesson 42), so it **blocks** while another test connection holds the table, and it is **not safe to run in parallel against the same database**. Use it for sequential, committing tests.

### 5.3 A template database

Create the schema and reference data **once** in a template database, and **`CREATE DATABASE test_n TEMPLATE tpl`** per test run or per worker. I did: two databases created from a template; a row inserted in one was **not visible** in the other (`rows_in_t2 = 1`, the seed row only). The catch: **the template must have no other sessions.** With one session connected to the template:

```text
ERROR:  source database "l58_tpl" is being accessed by other users
DETAIL:  There is 1 other session using the database.
```

and PostgreSQL **waited about 5 seconds before failing** (I measured it with a clock; a first attempt where the other session ended within that window simply succeeded after waiting). So: connect to the template only to build it, and disconnect before cloning. Each clone is a full database (it needs disk and a connection to run the tests); the **speed or size of cloning was not measured here**. **[PG]** `TEMPLATE` is a PostgreSQL feature (Lessons 59–60 compare).

### 5.4 Schema per worker

For parallel test workers in one database: one schema each (`w1`, `w2`), selected with `search_path`. Each worker's rows were separate (`w1_rows 1`, `w2_rows 2`). The danger from Lesson 55 applies: **a connection without the `search_path` set resolved `orders` to `public`** (200,000 rows), so a forgotten setting reads the wrong data silently. Set the path **per connection at checkout**, not once on a different connection (Lesson 56).

### 5.5 Which to use

| Strategy | Good for | Lies about |
|---|---|---|
| rollback per test | fast, single-connection logic tests | identities, deferred constraints, `NOTIFY`, `now()`, concurrency |
| truncate | committing tests, outbox/notify, sequential | parallelism; costs a lock |
| template database | strong isolation, parallel workers | nothing special; costs disk and setup |
| schema per worker | parallel tests in one database | wrong `search_path`; extensions/roles are database-wide |

A sensible split (**guidance, not measured**): rollback for the bulk of query and constraint tests (with `SET CONSTRAINTS ALL IMMEDIATE`), real committing tests with their own databases for concurrency, outbox, locking and migrations.

### 5.6 Test the migrations themselves

- Build an **empty** database from the migration files in order, and fail the build if any file fails (Lesson 52's runner).
- Apply the new migration to a database that holds **representative data**, not only an empty one: constraint validation, rewrites and backfills behave differently with rows.
- **Run the migration twice** where it claims to be idempotent (1) and check the schema dump is unchanged.
- **Drift check** (1.4).
- Test the **down path** you plan to use (a restore or a forward migration; Lesson 52 says down-scripts are not trusted in production).
- Use a **non-superuser** application role in tests, so permission errors and RLS show up (Lesson 48; the superuser in this lab bypasses both).

---

## 6. Supabase: PostgreSQL as a platform

**What it is** (documented, **not run**): Supabase is a hosted platform around PostgreSQL that exposes the database through generated APIs and an authentication service, so **client applications talk to your tables directly** and **Row Level Security (RLS) is the authorization layer**. That raises the stakes of everything in Lesson 48. I read the platform's public documentation for this section; the facts below are from it and may change, so **check the current docs**.

### 6.1 Roles and the request identity (documented, not run)

- `anon` covers requests with no signed-in user; `authenticated` covers signed-in ones; `service_role` carries the `BYPASSRLS` attribute and **skips RLS** (keep its key server-side).
- `auth.uid()` returns the user id from the request's token, or **null** when there is none (every anonymous request). Policies compare a column to it.
- **Enable RLS on every table in an exposed schema**: without it, any role with a grant can read and write the table, and removing default grants is also recommended. With RLS on and no policy, the API returns nothing.

### 6.2 I emulated the pattern in plain PostgreSQL

Not Supabase: two `NOLOGIN` roles named after the idea (`l58_anon`, `l58_authenticated`), a `uid()` function that reads `current_setting('request.jwt.claim.sub', true)`, a table `todos` of **100,000 rows over 100 users**, and an RLS policy. Results:

```text
1. grants, RLS NOT enabled:            anon sees 100000 rows
2. RLS enabled, no policy:             anon sees 0 rows
3. policy USING (user_id = uid()):     user 7 sees 1000 rows
   INSERT a row for user 8 as user 7:  ERROR: new row violates row-level security policy for table "todos"   (WITH CHECK)
   no claim at all:                    0 rows (uid() is null, the comparison is null, nothing matches)
```

So: **forgetting `ENABLE ROW LEVEL SECURITY` exposed all 100,000 rows** to a role that merely had `SELECT`, and a policy with `WITH CHECK` blocked writing another user's row. (The "no claim" case fails closed because the comparison is **NULL**; a policy with an `OR uid() IS NULL` branch would **open** it; the documentation warns about exactly that.)

### 6.3 `(select uid())` versus `uid()`: what the planner does

I counted calls to my `uid()` (a `STABLE` plpgsql function) with per-session `track_functions = 'all'`, for a query by user 7:

```text
policy: user_id = uid()          no index   plan: Seq Scan, Filter: (user_id = uid())      calls: 100002
policy: user_id = (select uid()) no index   plan: InitPlan 1 ... Filter: (user_id = $0)    calls: 1
policy: user_id = uid()          index on user_id   Bitmap Index Scan, Index Cond: (user_id = uid())   calls: 3
```

Without an index, the direct form **called the function once per row** (100,000 rows plus two extra calls I did not trace); wrapping it in a **scalar subquery** let PostgreSQL evaluate it **once** as an `InitPlan`. With an index on `user_id`, even the direct form called it only **3 times**, because the stable function became part of an index condition evaluated per scan. This is exactly why the platform's documentation recommends `(select auth.uid())` and **indexing the columns your policies filter on**. The counts depend on how cheap or costly `uid()` is (mine was plpgsql; a real `auth.uid()` is **not** this function, so **expect different absolute costs**), and I did not time anything.

### 6.4 Views bypass RLS by default

A view owned by the superuser **ignored** the policy: `l58_authenticated` saw **100,000** rows through the plain view and **1,000** through a view created `WITH (security_invoker = true)` **[PG 15+]**. This matches the documentation: views run with their creator's privileges unless `security_invoker` is set (documented for Supabase; on versions before 15, keep such views out of exposed schemas or revoke access). **A table owner also bypasses RLS** unless `FORCE ROW LEVEL SECURITY` is set: the owner role saw **100,000** rows without it and **0** with it (Lesson 48).

### 6.5 Request context and pooled connections

Supabase passes the user's claims to the database per request; in my emulation I used a setting. **Session-level** `set_config(..., false)` **leaked**: the next "request" on the same connection, which set nothing, still saw **1,000** rows (user 7's). A **transaction-local** setting (`set_config(..., true)`) was gone after commit (**0** rows). This is the Lesson 56 pooled-connection finding applied to authorization: **a leaked claim is a data leak**. Set claims **per transaction**.

### 6.6 Migrations and connections (documented, not run)

- **CLI** [Supabase]: `supabase migration new <name>` creates a **timestamped** SQL file in `supabase/migrations/`; files apply in timestamp order; `supabase migration up` applies pending ones locally, `supabase db diff -f <name>` generates a migration from local changes, `supabase db reset` rebuilds the local database from the migrations and then `supabase/seed.sql`, and `supabase db push --remote` applies unapplied migrations to the remote project. `supabase migration repair` edits only the tracking table (**it does not run or undo SQL**). Warnings from the docs: do not change the remote database by hand (it breaks the migration history), run only **one** push at a time, and consider a higher `lock_timeout` in a migration if it times out. **Compare with Lesson 52's runner:** the same ideas (ordered versioned files, a history table, one runner) with a platform tool on top, and the same discipline (never edit applied history; a timeout is a signal to retry later, not to remove the guard).
- **Connection modes** [Supabase]: a **direct** connection (port 5432; for long-running backends, migrations, backups), a shared **pooler in session mode** (port 5432 on the pooler host; supports prepared statements), and a pooler in **transaction mode** (port 6543; for serverless and edge functions; **no prepared statements**, and session state such as `SET`, temporary tables and `LISTEN/NOTIFY` does not persist across transactions); a dedicated pooler exists on higher plans. For transaction mode, **turn off prepared statements** in your driver. **That ties directly to Lesson 56, 2.5** (named prepared statements live per connection) **and 5.1's `SET`/`SET LOCAL` finding**, both of which I ran; the pooler behavior itself is **documented, not run**.
- **Frontend apps** should use the platform's API and client libraries with RLS, not a raw database connection.

### 6.7 Beyond Supabase

Nothing in 6.2–6.5 is specific to the platform: it is **PostgreSQL RLS plus a way to carry identity into the session**. The same design applies to any service that sets a per-transaction identity (Lesson 55's tenant setting).

---

## 7. Meridian applications

- **Orders API** (Lesson 57): an idempotency key on "place order" so a retried POST cannot create a second order (3.1); the outbox insert in the same transaction (Lesson 54).
- **Adding indexes on the unindexed foreign keys** (the Lesson 52 finding, still open in the lab): `CREATE INDEX CONCURRENTLY IF NOT EXISTS` in a one-statement file, with a post-check that the index is **valid** (Lesson 52, 2.2); beware that `IF NOT EXISTS` would **skip** a leftover invalid index with the same name (1.1).
- **Backfilling** a new `orders` column (for example a normalized status) with the resumable pattern (2).
- **A tenant-aware API** (Lesson 55): RLS policies with `(select ...)` and an index on the tenant column, tested with a non-superuser role (5.6, 6.3).

---

## 8. Hands-on

**8.1** Run `CREATE TABLE IF NOT EXISTS` with a different definition and list the real columns afterward.
**8.2** Repeat for `ADD COLUMN IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`; then try `ADD CONSTRAINT` twice, `ADD CONSTRAINT IF NOT EXISTS`, `CREATE TYPE` twice and `ALTER TYPE ... ADD VALUE IF NOT EXISTS` twice.
**8.3** Write a `DO` block guard for a constraint, then extend it to compare `pg_get_constraintdef`.
**8.4** Build two databases from a template, diverge one, and diff `pg_dump -s`.
**8.5** Write a resumable batched backfill procedure; stop it, rerun it, run it again.
**8.6** Run a delta-style update twice and observe the result.
**8.7** Create a table with an idempotency key; test a replay, a different payload and `DO UPDATE`; build the insert-or-compare query.
**8.8** Start six sessions inserting the same key at once.
**8.9** Rollback-per-test: observe identity values; then a deferred foreign key; add `SET CONSTRAINTS ALL IMMEDIATE`.
**8.10** Compare `now()` and `clock_timestamp()` after `pg_sleep`; check `NOTIFY` in a rolled-back versus a committed transaction.
**8.11** `TRUNCATE ... RESTART IDENTITY` with and without a referencing table.
**8.12** Clone a template database; try again with another session connected to the template; time how long the failure takes.
**8.13** Create two schemas with `search_path`, and query without it.
**8.14** Emulate roles, a `uid()` function and an RLS policy; test no RLS, RLS without policy, `WITH CHECK`, and no claim.
**8.15** Count function calls for direct versus `(select uid())` policies, with and without an index.
**8.16** Compare a plain view and a `security_invoker` view; test `FORCE ROW LEVEL SECURITY` on the owner.
**8.17** Show a session-level claim leaking across "requests" and a transaction-local claim not leaking.
**8.18** Clean up: drop the scratch schema, roles, databases; confirm no sessions remain.

---

## 9. Incorrect examples

| Code or practice | Problem | Fix |
|---|---|---|
| `CREATE TABLE IF NOT EXISTS t (...new definition...)` in a migration | silently skipped when `t` differs | versioned `ALTER`; a drift check (1.4) |
| `ALTER TABLE ... ADD CONSTRAINT IF NOT EXISTS` | syntax error | `DO` block checking `pg_constraint` |
| `CREATE INDEX CONCURRENTLY IF NOT EXISTS ix ...` after a failed build | skips the **invalid** index named `ix` | drop the invalid index, then create it (Lesson 52, 2.2) |
| `UPDATE t SET n = n + 1` as a backfill | applied twice (`bumps` = 2) | set to the right value where wrong |
| `ON CONFLICT DO NOTHING` and ignoring the result | a different payload looks like a replay | store a request hash and compare |
| `ON CONFLICT DO UPDATE` for retries | silently overwrote 10.00 with 99.00 | `DO NOTHING` plus a comparison, unless last-write-wins is intended |
| retrying an insert with no key | 2 rows for one order | client-generated key |
| asserting `id = 1` in tests | identity advances after rollbacks | assert on content, or `TRUNCATE ... RESTART IDENTITY` |
| rollback-per-test for deferred constraints and `NOTIFY` | the test passes while commit would fail | `SET CONSTRAINTS ALL IMMEDIATE`; committing tests |
| cloning a template while connected to it | waits about 5 s, then fails | disconnect first |
| tables with grants but without `ENABLE ROW LEVEL SECURITY` | `anon` read 100,000 rows | enable RLS and write policies |
| a view over an RLS table owned by a privileged role | bypassed the policy (100,000 rows) | `security_invoker = true` (PG 15+) |
| session-level `set_config` for claims on a pooled connection | next request saw 1,000 rows | transaction-local (`true`) |
| policy `user_id = uid()` with no index on a large table | 100,002 calls, sequential scan | `(select uid())` and an index |

---

## 10. Common misconceptions

- "`IF NOT EXISTS` makes a migration safe": it makes it **quiet**; the definition can differ (1.1).
- "A migration that runs twice without error is correct": it may have skipped everything the second time.
- "Idempotent means safe to run now": locks and rewrites are separate (Lesson 52).
- "`DO NOTHING` means the retry succeeded": it means nothing happened; **you must check what is stored** (3.1).
- "Rolled-back tests are equivalent to the real thing": deferred constraints, `NOTIFY`, `now()` and concurrency differ (5.1).
- "`TRUNCATE` is just a fast `DELETE`": it locks `ACCESS EXCLUSIVE` and has foreign-key rules (5.2).
- "A template database can be cloned any time": not while others are connected (5.3).
- "Supabase handles security for me": RLS is yours to enable and write; a missing `ENABLE` exposed every row (6.2).
- "`auth.uid()` in a policy is free": it can run per row without the subquery form or an index (6.3).
- "Views respect RLS": not by default (6.4).

---

## 11. Performance and security implications

- **Backfills** in batches bound lock time, WAL and bloat (Lessons 44, 45); the remaining-work predicate should be **indexed or cheap**, otherwise each batch scans the table (**reasoned, not measured**).
- **Idempotency tables** grow: add retention, and an index on the key (the unique constraint provides it).
- **Test databases** consume connections and disk; cap parallel workers by `max_connections` (Lesson 50).
- **RLS policies** run on every query: use `(select ...)` for per-request values and **index the policy columns** (6.3); test with the production role, never the superuser.
- **Secrets and keys:** a `service_role`-style key bypasses RLS; keep it on the server and out of frontend code (documented).
- **Claims per transaction**, never per session, with pooled connections (6.5).
- **Migrations run with a different role** than the application (Lesson 48/52), with `lock_timeout` set so a blocked migration fails instead of queuing the whole application behind it.
- **Prepared statements and transaction-mode poolers** (6.6): disable them in the driver; session state does not survive between transactions (documented).

---

## 12. Connections

- Lesson 22–23 (keys, constraints, deferrable foreign keys) · Lesson 27 (views) · Lesson 29 (procedures with `COMMIT`) · Lesson 38 (transactions, sequences) · Lesson 39 (retries, commit-unknown, idempotency) · Lesson 40–42 (isolation, MVCC, locks) · Lesson 44–45 (WAL, vacuum) · Lesson 48 (RLS, `FORCE`, `BYPASSRLS`) · Lesson 49 (security) · Lesson 50 (pooling, session state) · Lesson 52 (runner, lock queue, `CONCURRENTLY`, expand/contract) · Lesson 54 (outbox, inbox) · Lesson 55 (tenant context, `search_path`) · Lesson 56 (drivers, retry) · Lesson 57 (ORMs, bulk, transactions) · Lesson 59–60 (how other systems handle guards, templates and RLS).

---

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Define idempotent and give one idempotent and one non-idempotent SQL statement.
- **B2.** What does `CREATE TABLE IF NOT EXISTS` do when the table exists with a different definition?
- **B3.** Why does a rolled-back test not reset an identity column?

**Predict the output**
- **P1.** `INSERT INTO payments(idem_key, req_hash, amount) VALUES ('K1','h2',99) ON CONFLICT (idem_key) DO NOTHING RETURNING id;` when `K1` exists. What is returned and what changes?
- **P2.** After two `DO NOTHING` skips on an identity table whose last id was 1, what id does the next new row get?
- **P3.** A test inserts a row violating a `DEFERRABLE INITIALLY DEFERRED` foreign key and rolls back. Error?
- **P4.** `CREATE DATABASE x TEMPLATE tpl` while another session is connected to `tpl` for 30 seconds.

**Query correction**
- **Q1.** Make `ALTER TABLE t ADD CONSTRAINT c CHECK (n > 0)` safe to run twice.
- **Q2.** Rewrite `UPDATE todos SET bumps = bumps + 1` as a resumable backfill for "set `bumps` to 1 where it is 0".
- **Q3.** Fix a policy `USING (user_id = auth_uid())` so the function is evaluated once per statement.

**Intermediate**
- **I1.** Design the "place order" endpoint with an idempotency key: table, insert-or-compare query, what is stored, retention.
- **I2.** Design a test-database strategy for a service with 200 query tests, 10 concurrency tests and 5 outbox tests.
- **I3.** Write the checklist for testing a migration in CI.

**Advanced**
- **A1.** Explain why an `IF NOT EXISTS` index guard and an invalid concurrent index are a dangerous combination, and how you would detect it.
- **A2.** Design RLS for a multi-tenant table with an index, the per-transaction claim, a view, a `WITH CHECK`, and the tests you would write with a non-superuser role.
- **A3.** A serverless function uses a transaction-mode pooler and intermittent "prepared statement does not exist" errors appear. Explain and fix.

**Debugging challenges**
- **D1.** Staging and production have different columns on one table though every migration "succeeded". What do you check and what do you change in the process?
- **D2.** A test suite passes locally with rollback-per-test and a constraint violation reaches production. Why?
- **D3.** After a client library upgrade, a few orders are doubled. All requests are retried on timeout. What is missing?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Same result when run twice. `UPDATE t SET status = 'done' WHERE id = 1` is idempotent; `UPDATE t SET n = n + 1` is not (2.2 and 2).
**B2.** Nothing: it is skipped with a notice, and the table keeps its old definition (1.1).
**B3.** Sequences are not transactional; a value handed out is not given back (5.1, Lesson 38).

**P1.** 0 rows, and the stored row is unchanged (3.1).
**P2.** Last id + 3 = 4 (3.2).
**P3.** No error: the deferred check never runs; add `SET CONSTRAINTS ALL IMMEDIATE` (5.1).
**P4.** It waits about 5 seconds and fails with "source database ... is being accessed by other users" (5.3).

**Q1.** `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='c' AND conrelid='t'::regclass) THEN ALTER TABLE t ADD CONSTRAINT c CHECK (n > 0); END IF; END $$;` (1.2)
**Q2.** `UPDATE todos SET bumps = 1 WHERE id IN (SELECT id FROM todos WHERE bumps = 0 ORDER BY id LIMIT 10000)` in a loop until no rows (2).
**Q3.** `USING (user_id = (SELECT auth_uid()))`, and index `user_id` (6.3).

**I1.** Table with `idem_key text UNIQUE`, `req_hash`, `status`, `response jsonb`, `created_at`; `INSERT ... ON CONFLICT DO NOTHING RETURNING` in the same transaction as the order and outbox rows; on conflict read the stored row, compare `req_hash`: equal means return the stored response, different means a 422-style error; key generated by the client per intent; retention job (3.1–3.3). (Design; not run as a whole.)
**I2.** 200 query tests: rollback-per-test with `SET CONSTRAINTS ALL IMMEDIATE`, in a pool of workers, each with its own schema or database from a template; concurrency and outbox tests: committing tests in their own template-cloned databases; run them serially or one per worker (5.5). (Guidance.)
**I3.** Build an empty database from migrations; apply the new one to a database with realistic data; run twice if claimed idempotent; dump and diff the schema; test with a non-superuser role; check for invalid indexes; set `lock_timeout` (5.6, 1.4).

**A1.** After a failed `CONCURRENTLY` build the invalid index keeps its name, so `IF NOT EXISTS` **skips** it and the migration "succeeds" with no usable index. Detect it with `pg_index.indisvalid = false` in a post-migration check (Lesson 52, 2.2) and drop it before recreating.
**A2.** Enable RLS (and `FORCE` if the owner connects), policy `USING (tenant_id = (SELECT current_tenant()))` and `WITH CHECK` the same, set the tenant with `set_config(..., true)` per transaction, an index with `tenant_id` leading, views `WITH (security_invoker = true)`, and tests under a non-owner, non-`BYPASSRLS` role: own rows visible, other tenant's invisible, write for another tenant rejected, no claim sees nothing, a pooled connection does not leak (6.2–6.5).
**A3.** Transaction mode can hand each transaction to a different server connection, so a named prepared statement made earlier may not exist there; disable prepared statements in the driver or use session mode/direct connection (6.6, Lesson 56, 2.5; documented, not run).

**D1.** Something bypassed the history (manual change, or guards that skipped differing objects). Run the schema-only dump diff; find which migration contained a guarded `CREATE ... IF NOT EXISTS`; forbid manual changes, run migrations from one place, add a drift check to CI (1.4).
**D2.** Rollback-per-test never evaluated the deferred constraint at commit; add `SET CONSTRAINTS ALL IMMEDIATE` or commit in a real test database (5.1).
**D3.** Idempotency: a timed-out request that had committed was retried without a key (the 2-row case); add a client-generated key and a unique constraint (3.2).

</details>

---

## 14. Interview preparation

**Q1. "What does `IF NOT EXISTS` really guarantee?"** Only that a statement does not error on an existing **name**; it does not compare definitions. Use drift checks. *Evaluates:* migration judgment.
**Q2. "How do you make a data backfill safe to interrupt?"** A predicate for the remaining work, small committed batches, no delta updates. *Evaluates:* operations.
**Q3. "How do you make an API write idempotent?"** A client-generated key with a unique constraint, a request hash to detect reuse, the stored response returned on replay, all in the same transaction. *Evaluates:* reliability design.
**Q4. "`ON CONFLICT DO NOTHING` or `DO UPDATE`?"** `DO NOTHING` plus a comparison for idempotency; `DO UPDATE` only for last-write-wins. *Evaluates:* correctness.
**Q5. "What do rollback-per-test suites miss?"** Deferred constraints, `NOTIFY`, identity values, frozen `now()`, concurrency. *Evaluates:* testing depth.
**Q6. "How do you isolate parallel database tests?"** A template database or a schema per worker; mind the template's connection rule and the `search_path`. *Evaluates:* test infrastructure.
**Q7. "What are the main RLS pitfalls on a platform like Supabase?"** Missing `ENABLE`, views that bypass RLS, a leaked per-session claim, no index and per-row function calls, `service_role` keys on the client. *Evaluates:* security.
**Q8. "Why does a transaction-mode pooler matter to your driver?"** Session state and named prepared statements do not persist between transactions; disable them or use session mode. *Evaluates:* infrastructure awareness.

---

## 15. Practical challenge

In a scratch database (not Meridian's `public` schema), build a **repeatable change-and-test pipeline**:

1. A migration runner (reuse Lesson 52's idea or your framework's) and three migrations: create a `customer_notes` table with a foreign key; add `CREATE INDEX CONCURRENTLY` on the foreign key in its own file; add a column with a **resumable batched backfill** procedure.
2. Make each migration safe to run twice, using guards where they exist and `DO` blocks where they do not; **then show one case where a guard hides a different definition**, and add a drift check that catches it.
3. A `place_note` write path with an idempotency key, request hash, stored response and key-reuse detection; show a replay, a reuse and six concurrent calls.
4. An integration-test harness with **both** rollback-per-test and a template-database mode; include tests that prove each strategy's limits (identity, deferred constraint, `NOTIFY`, `now()`).
5. A **non-superuser** application role, `ENABLE`/`FORCE ROW LEVEL SECURITY`, a `(select ...)`-style policy using a per-transaction setting, a `security_invoker` view, and tests for own rows, other rows, `WITH CHECK`, no claim, and a leaked session setting.
6. A function-call counter (as in 6.3) for the policy with and without an index.
7. A CI-style script that builds an empty database from the migrations, applies them again, dumps the schema, diffs it against a committed file, and checks `indisvalid`.
8. A README: which tests use which isolation, how keys are generated, how claims are set, which role runs migrations, and what you **did not** test.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** guard behavior of `CREATE TABLE`, `ADD COLUMN`, `CREATE INDEX`, `ADD CONSTRAINT` (and `IF NOT EXISTS` as a syntax error), `CREATE TYPE`, `ALTER TYPE ADD VALUE`, `CREATE OR REPLACE FUNCTION`, and a `DO` guard; a schema-only `pg_dump` diff of two database copies; a resumable backfill stopped and resumed, and a delta update run twice; an idempotency-key table with replay, different payload, the compare query, `DO UPDATE`, six concurrent inserts of one key, and a retried keyless insert; rollback-per-test identity values, a deferred foreign key with and without `SET CONSTRAINTS ALL IMMEDIATE`, `now()` versus `clock_timestamp()`, `NOTIFY` rolled back versus committed; `TRUNCATE ... RESTART IDENTITY` with and without a foreign key; database creation from a template, with another session connected (error after about 5 seconds); two schemas with and without `search_path`; an RLS emulation with grants without RLS, RLS without policy, a policy with `WITH CHECK`, no claim, call counts of a `STABLE` function with direct and subquery forms with and without an index, a plain and a `security_invoker` view, owner with and without `FORCE`, and a session-level versus a transaction-local claim on one connection.

**Not run:** **Supabase itself** (the CLI, the generated APIs, the real `auth.uid()`, the roles as the platform defines them, the poolers); a Node test runner or any ORM migration tool (Prisma Migrate, Drizzle Kit, Knex migrations); `pg_dump` against a production database; the guard that compares constraint definitions; `COMMIT` inside a procedure under a driver; parallel test workers; retention jobs; the full "place order" endpoint; any timing, cloning-speed or throughput measurement; other versions of PostgreSQL (everything here is 16.15; `security_invoker` requires 15+).

A good answer: migrations are ordered, recorded, **tested on real data and run twice**; guards are paired with **drift checks**; backfills are resumable; every retried write has a **key**, a request hash and a stored response; tests state which **isolation** they use and what it cannot see; RLS is enabled, indexed, tested under a non-superuser role with transaction-local claims; and the numbers you quote are **yours** (they will differ in detail).

</details>

---

## 16. Key takeaways

- **Guards are quiet, not correct:** `CREATE TABLE IF NOT EXISTS` with a new definition was **skipped** (the table kept `id integer`, nullable `name`, and **no `price`**); `ADD COLUMN IF NOT EXISTS` left `text` as `text`; `CREATE INDEX IF NOT EXISTS` left the old index. **`ADD CONSTRAINT` and `CREATE TYPE` have no guard** (`ADD CONSTRAINT IF NOT EXISTS` is a syntax error); `ALTER TYPE ADD VALUE IF NOT EXISTS` skipped the second time; a changed function return type failed.
- A **`pg_dump -s` diff** showed the extra column and index immediately: use it as a drift check.
- **Resumable backfill:** 3 batches, **70,000 remaining**, rerun finished with 7 batches, a third run did nothing; a **delta update run twice** gave `bumps = 2`.
- **Idempotency key:** the replay and the **different payload** both returned **0 rows** from `DO NOTHING`; comparing the stored `req_hash` told them apart; **`DO UPDATE` overwrote 10.00 with 99.00**; skipped inserts consumed identity values (the next id was **4**); **six concurrent inserts of one key left 1 row**; a **retried insert without a key left 2 rows**.
- **Rollback-per-test:** identities still advanced (**1**, then **2**); a **deferred foreign key violation went unseen** and failed at commit, and **`SET CONSTRAINTS ALL IMMEDIATE`** exposed it; a rolled-back `NOTIFY` delivered nothing; `now()` stayed fixed while `clock_timestamp()` advanced.
- **Truncate:** `RESTART IDENTITY` gave id **1**; a referenced table needs the other tables in the same statement or `CASCADE`.
- **Template database:** clones were isolated (`rows_in_t2 = 1`); cloning with another session connected **waited about 5 seconds and failed** with `source database ... is being accessed by other users`.
- **Schema per worker** isolated rows (1 and 2), and a connection without the path read `public` (200,000 orders).
- **RLS emulation:** grants with no `ENABLE` exposed **100,000** rows; RLS with no policy gave **0**; a policy gave user 7 **1,000**; `WITH CHECK` rejected a row for another user; no claim gave 0.
- **`uid()` calls:** **100,002** with the direct form on a sequential scan, **1** with `(select uid())` (an `InitPlan`), **3** with an index on `user_id`.
- **Views and owners bypass RLS:** the plain view gave **100,000** rows, the `security_invoker` view **1,000**; the owner saw **100,000** without `FORCE` and **0** with it.
- A **session-level claim leaked** to the next request on the same connection (1,000 rows); a **transaction-local** one did not (0).
- **Supabase** (documented, not run): `anon`/`authenticated`/`service_role`, `(select auth.uid())`, `security_invoker` views, RLS on every exposed table, indexes on policy columns, timestamped migration files with `db push`, and pooler modes where transaction mode needs prepared statements off.

---

## 17. References

- PostgreSQL: `CREATE TABLE ... IF NOT EXISTS` <https://www.postgresql.org/docs/current/sql-createtable.html>, `ALTER TABLE` <https://www.postgresql.org/docs/current/sql-altertable.html>, `ALTER TYPE` <https://www.postgresql.org/docs/current/sql-altertype.html>, `CREATE INDEX` and invalid indexes <https://www.postgresql.org/docs/current/sql-createindex.html>
- `INSERT ... ON CONFLICT`: <https://www.postgresql.org/docs/current/sql-insert.html>; sequences and identity columns: <https://www.postgresql.org/docs/current/functions-sequence.html>
- `CREATE DATABASE` and template databases: <https://www.postgresql.org/docs/current/sql-createdatabase.html>, <https://www.postgresql.org/docs/current/manage-ag-templatedbs.html>
- `SET CONSTRAINTS` and deferrable constraints: <https://www.postgresql.org/docs/current/sql-set-constraints.html>; `TRUNCATE`: <https://www.postgresql.org/docs/current/sql-truncate.html>; `NOTIFY`: <https://www.postgresql.org/docs/current/sql-notify.html>; `now()` and `clock_timestamp()`: <https://www.postgresql.org/docs/current/functions-datetime.html>
- `pg_dump`: <https://www.postgresql.org/docs/current/app-pgdump.html>; procedures with transaction control: <https://www.postgresql.org/docs/current/plpgsql-transactions.html>
- Row security policies: <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>; `CREATE POLICY`: <https://www.postgresql.org/docs/current/sql-createpolicy.html>; `CREATE VIEW` (`security_invoker`): <https://www.postgresql.org/docs/current/sql-createview.html>; `track_functions` and function statistics: <https://www.postgresql.org/docs/current/runtime-config-statistics.html>
- Supabase documentation (a separate product, **not run here**): Row Level Security <https://supabase.com/docs/guides/database/postgres/row-level-security>; database migrations <https://supabase.com/docs/guides/deployment/database-migrations>; connecting to Postgres (direct, session and transaction modes) <https://supabase.com/docs/guides/database/connecting-to-postgres>
