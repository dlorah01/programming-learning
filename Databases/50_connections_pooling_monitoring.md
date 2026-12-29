---
layout: default
title: "Lesson 50 — Configuration, Connection Pooling and Monitoring"
---

# Lesson 50 — Configuration, Connection Pooling and Monitoring

**Module 18 — Database Administration and Reliability** · Lesson 1 of 3
**Prerequisites:** [Lesson 39](39_transaction_design.md) (timeouts, idle-in-transaction), [Lesson 42](42_locking_deadlocks.md) (`pg_locks`, `pg_blocking_pids`), [Lesson 44](44_postgres_architecture_wal.md) (process model), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (settings, contexts, `ALTER SYSTEM`), [Lesson 48](48_roles_privileges_rls.md) (roles, predefined roles), [Lesson 49](49_injection_secure_functions_encryption.md) (logging risks).
**Next:** Lesson 51 — Backups, PITR, WAL Archiving and Replication (see [roadmap](00_roadmap.md)).

**Scope:** how **configuration** is layered (file, `ALTER SYSTEM`, per-database, per-role, per-session) and how to find out where a value came from; **connections** (one process each, `max_connections`, reserved slots, what exhaustion looks like); **connection pooling** (why, the modes, and what a pool silently breaks); and **monitoring** (`pg_stat_activity`, wait events, `pg_stat_database`, `pg_stat_statements`, `pg_stat_io`, and the server log). Backups and replication are Lesson 51; migrations, maintenance and incident troubleshooting are Lesson 52.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on a throwaway cluster. I created scratch objects (schema `k`, databases `k_cfg` and `k_bench`, roles `k_cfg_role`, `k_pool`, `k_mon`) and **dropped them all afterwards**. I changed cluster settings temporarily (`max_connections`, `shared_preload_libraries`, four logging settings, a deliberately bad `include` file) and **restarted the cluster three times**; at the end `max_connections` was 100 again, `shared_preload_libraries` was empty, `postgresql.auto.conf` and `postgresql.conf` were back to their original content, and the lab again has plpgsql, pageinspect, pg_buffercache and pgstattuple only. Meridian's tables were only read. **No connection pooler was available in the lab** (`pgbouncer` could not be installed), so everything about pooler modes is **documented, not run**; what I did run is the *session state* that a pooler would have to manage. Numbers come from single runs on small data and are **not benchmarks**.

---

## 0. Retrieval warm-up

1. In Lesson 44, what is created when a client connects, and what does that imply about a thousand idle clients?
2. In Lesson 47, which setting contexts need a restart, and how can you see that one is pending?
3. In Lesson 39, which timeout kills a session that opened a transaction and went quiet?
4. Predict: if you `ALTER ROLE app SET work_mem = '16MB'` while `app` has an open session, does that session change? (Answer in 1.1.)

## 1. Configuration

### 1.1 Layers and precedence

A setting can come from several places; the **most specific** wins. On the lab (default `work_mem` = 4 MB) I set:

```sql
ALTER DATABASE k_cfg SET work_mem = '8MB';
ALTER ROLE k_cfg_role SET work_mem = '16MB';
ALTER ROLE k_cfg_role IN DATABASE k_cfg SET work_mem = '32MB';
```

| Connect as … to … | `work_mem` | `pg_settings.source` |
|---|---|---|
| `postgres` → `meridian` | 4MB | `default` |
| `postgres` → `k_cfg` | 8MB | `database` |
| `k_cfg_role` → `meridian` | 16MB | `user` |
| `k_cfg_role` → `k_cfg` | 32MB | `database user` |

Then in a session: `SET work_mem = '1MB'` gave source `session`; `RESET work_mem` returned to **32MB** (the `reset_val`), not to the server default. The full order, least to most specific, is: built-in default → `postgresql.conf` (and `postgresql.auto.conf`, written by `ALTER SYSTEM`) → command line → database → role → role-in-database → session (`SET`) → transaction (`SET LOCAL`). The role/database defaults live in the catalog `pg_db_role_setting`:

```sql
SELECT d.datname, s.setrole::regrole AS role, s.setconfig
FROM pg_db_role_setting s LEFT JOIN pg_database d ON d.oid = s.setdatabase;
```

(three rows: `k_cfg` with `work_mem=8MB`; `k_cfg` + `k_cfg_role` with 64MB after my later change; and `k_cfg_role` alone with 16MB. A null database prints as blank, a null role as `-`.)

**Warm-up 4, answered:** I opened a session as `k_cfg_role` on `k_cfg`, then changed the role-in-database value from 32MB to 64MB from another session. The old session still reported **32MB**; a new session got **64MB**. Per-role and per-database settings are applied **at connection time**. This is why a change "did nothing" until the application reconnects, and why a pooler that keeps connections for days keeps the old values (section 3).

### 1.2 Where did this value come from?

```sql
SELECT name, setting, source, sourcefile, sourceline, context, pending_restart FROM pg_settings WHERE name = 'work_mem';
SELECT source, count(*) FROM pg_settings WHERE source NOT IN ('default','override') GROUP BY 1;
```

On the lab, 13 settings came from the `configuration file`, 2 from the `command line` (presumably the start script's `-p` and `-k`; I did not list their names), and 1 from `client` (my own session). `pg_settings.context` (Lesson 47) says how a change can be applied.

### 1.3 `pg_file_settings`: check before you reload

`pg_file_settings` parses the configuration files **without applying them**. I appended `include 'conf_test.conf'` to `postgresql.conf` with a file containing `work_mem = 'oops'` and `foo_bar = 1`:

| Check | Observed |
|---|---|
| `pg_file_settings` before reload | two rows, both `applied = f`; `foo_bar` showed `error = unrecognized configuration parameter` |
| after `pg_reload_conf()` | log: `unrecognized configuration parameter "foo_bar" in file ... line 2` then `configuration file "..." contains errors; no changes were applied` |
| `SHOW work_mem` afterwards | still **4MB** |

So a typo in one file **blocks the whole file**, including its valid lines, on reload (at startup it would be worse; I did not test a failed start). Make `SELECT * FROM pg_file_settings WHERE error IS NOT NULL` part of any config change (and Lesson 52's change procedure). I removed the include and file and the error count returned to 0.

Two `ALTER SYSTEM` surprises in the same test: `ALTER SYSTEM SET work_mem = 'lots'` was **rejected** (`invalid value for parameter`), but `ALTER SYSTEM SET shared_buffers = '100'` was **accepted**: with no unit the number is in 8 kB blocks (800 kB), a valid value, and `pg_settings` then showed `pending_restart = t` with `pg_file_settings.error = setting could not be applied`. A missing unit is valid, not an error. I reset it with `ALTER SYSTEM RESET`. Always write units.

### 1.4 What to configure, and what to say honestly

Groups, with the lesson that covers each: **memory** (`shared_buffers`, `work_mem`, `maintenance_work_mem`; Lessons 44, 47), **WAL and checkpoints** (Lesson 44), **planner costs** (Lesson 35), **autovacuum** (Lesson 45), **timeouts** (`statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`, `idle_session_timeout`; Lesson 39), **connections** (section 2), **logging** (section 4) and **replication/archiving** (Lesson 51). I give **no recommended numbers** here: sensible values depend on RAM, workload and the version, and I did not benchmark any. Change one thing, measure with the tools in section 4, keep the old value in version control (Lesson 52).

## 2. Connections

Each client connection is a **separate server process** (Lesson 44), with its own memory and, during execution, its own `work_mem` per sort/hash node (Lesson 47). `max_connections` (default 100, a `postmaster` setting: restart) caps them.

### 2.1 What exhaustion looks like

I set `max_connections = 12` (restart) and kept `superuser_reserved_connections` at its default of 3. Twelve normal-role sessions then tried to connect and each ran `pg_sleep(8)`:

| Attempt | Observed |
|---|---|
| 12 sessions as a normal role | **9 connected, 3 failed** (12 − 3 reserved) with `FATAL: remaining connection slots are reserved for roles with the SUPERUSER attribute` |
| one more normal session | the same error |
| a superuser session | connected (it used a reserved slot) |
| 12 superuser sessions, then a 13th | the 13th failed with `FATAL: sorry, too many clients already` |

Two different messages, two different situations: the first means "normal users are out of slots, only emergency access is left", the second means "everything is full, even the reserve". **[PG 16+]** adds `reserved_connections` and the predefined role `pg_use_reserved_connections`, so non-superusers can use a reserved pool too (**documented, not run**; the lab value was 0). I reset `max_connections` and restarted.

Per-role and per-database limits exist too (`CONNECTION LIMIT`, Lesson 48 and `ALTER DATABASE ... CONNECTION LIMIT`, documented, not run for databases). A limit is a guard rail, not a capacity plan.

### 2.2 Idle connections are not free

Counting sessions rather than timing them: `pgbench -S` (read-only transactions) on a fresh scale-1 database, with `pg_stat_database.sessions` read before and after:

| Run | `sessions` | Transactions |
|---|---|---|
| after `pgbench -i` | 1 | |
| 4 clients × 50 transactions, **persistent connections** | 6 (+5) | 200 |
| same, with **`-C` (a new connection per transaction)** | 207 (+201) | 200 |

The second run made one new server process per transaction, 201 sessions for 200 transactions. `pgbench` also printed very different `tps` lines for the two runs (one run each, tiny database, shared sandbox); I draw **no** conclusion from them beyond the obvious direction, and quote no ratio. The point is the **count**: an application that opens a connection per request pays process creation, authentication, TLS setup (Lesson 49) and cold caches on every request, and risks exhausting section 2.1.

## 3. Connection pooling

A **pooler** keeps a small set of real server connections and lends them to many clients. There are two kinds: **in the application or driver** (a connection pool object inside your process) and **a separate server** between application and database (PgBouncer and others). Pool modes of a server-side pooler, as documented by PgBouncer (**documented, not run: no pooler in the lab**):

| Mode | A server connection is held for | Most compatible | Most efficient |
|---|---|---|---|
| session | the whole client session | yes | no |
| transaction | one transaction | no | yes |
| statement | one statement | no (no multi-statement transactions) | most |

In **transaction** mode, two consecutive transactions from one client may run on **different** backends, and one backend serves different clients one after another. That is the setup in which session state becomes a problem, so I tested the state itself on **one connection** playing both roles ("client A" then "client B"):

### 3.1 What survives on a connection

Client A did: `SET search_path`, `SET statement_timeout = '5s'`, `set_config('app.user','alice',false)`, `SET ROLE k_pool`, `pg_advisory_lock(4242)`, a temp table, `PREPARE q`, `LISTEN chan_a`. Then "client B" on the same connection:

| State | Visible to client B? |
|---|---|
| `current_user` | `k_pool` (A's role) |
| `search_path`, `statement_timeout` | `pg_catalog`, `5s` |
| `app.user` | `alice` |
| session advisory lock | held (1 lock) |
| prepared statement `q` | `EXECUTE q` ran: `prepared by A` |
| temp table | readable (1 row) |
| `LISTEN` | still listening (1 channel) |

**Everything leaked.** `DISCARD ALL` (which cannot run inside a transaction block: `ERROR: DISCARD ALL cannot run inside a transaction block`) then reset all of it: `current_user` back to `postgres`, `search_path` to `"$user", public`, timeout 0, `app.user` unset, 0 advisory locks, 0 prepared statements, 0 listeners, temp table gone. Poolers typically run a reset query like `DISCARD ALL` when a connection is returned (**documented for PgBouncer**, configurable; not run).

I also tried `RESET ALL`: it reset `work_mem` to 4MB but **left `SET ROLE k_pool` in place** (I observed `current_user` still `k_pool`). Do not rely on `RESET ALL` for role changes; use `RESET ROLE` or `DISCARD ALL`.

### 3.2 Pool-safe patterns

- **Transaction-scoped state only:** `SET LOCAL ...`, `set_config(name, value, true)` and `pg_advisory_xact_lock`. After `COMMIT` in my test, `statement_timeout` was back to 0, `app.user` unset and no advisory locks remained.
- **Session advisory locks, `LISTEN`, temp tables, `SET ROLE`, `SET search_path`:** need **session** mode (or a dedicated connection).
- **Prepared statements:** a named `PREPARE` lives on one backend, so in transaction mode a later transaction may land on a backend that lacks it (PostgreSQL's error for a missing prepared statement, `prepared statement "q" does not exist`; I did not provoke it through a pooler). Whether a given pooler version rewrites protocol-level prepared statements for you is **version-specific to the pooler**; check its documentation. The extended protocol's unnamed statement within one transaction is fine.
- **Tenant context for RLS (Lesson 48):** use the transaction-local setting form from a pool, never session-level `SET`.
- **Role/database settings (1.1)** are fixed at connection time, so a long-lived pooled connection keeps old values until it is recycled.

### 3.3 Sizing

I have no formula to give. Reasoning that holds: the number of **server** connections that can run work in parallel is bounded by CPU, I/O and locks, not by the number of clients; extra clients simply queue in the pooler. Start with a small multiple of the core count, then **measure** (wait events in 4.1, queueing in the pooler's own stats) and adjust. Check each application's own pool (its maximum size) times the number of application instances against `max_connections` minus reserved slots; that product is how most installations exhaust section 2.1.

## 4. Monitoring

### 4.1 `pg_stat_activity`: who is doing what

Two sessions: `holder` (open transaction, updated a row, sleeping) and `waiter` (updates the same row). One query on `pg_stat_activity`:

| app | state | wait_event_type | wait_event | blocked? | query |
|---|---|---|---|---|---|
| holder | active | Timeout | PgSleep | no | `SELECT pg_sleep(3)` |
| waiter | active | **Lock** | **transactionid** | yes (`pg_blocking_pids` non-empty) | `UPDATE k.m SET v=2 WHERE id=1` |

`wait_event_type`/`wait_event` tell you what a session is **waiting for right now**: `Lock/transactionid` is a row-lock wait (Lesson 42), `IO/...` a read, `LWLock` an internal lock, `Client/ClientRead` a session waiting for the client, `Timeout/PgSleep` a sleep. `state` (`active`, `idle`, `idle in transaction`, ...) plus `xact_start`, `state_change` and `query_start` find long transactions (Lesson 39). `backend_xmin` shows who holds back vacuum (Lesson 45).

**Visibility depends on privileges.** As an ordinary role (`k_mon`), `pg_stat_activity` showed **6 rows for other sessions with `query` masked as `<insufficient privilege>` in all 6**, `state` and `backend_type` hidden (0 visible), and `usename` visible for only 2. Granting the predefined role **`pg_read_all_stats`** made another user's running query readable. Treat monitoring roles as sensitive: queries contain literals (Lesson 49).

### 4.2 Counters: `pg_stat_database`

```sql
SELECT numbackends, xact_commit, xact_rollback, blks_read, blks_hit, temp_files, deadlocks, sessions
FROM pg_stat_database WHERE datname = 'meridian';
```

On the lab it returned `numbackends = 1`, `xact_commit = 240`, `xact_rollback = 5`, `blks_hit = 25177`, `blks_read = 4070`, `temp_files = 2`, `deadlocks = 0`, `sessions = 88`, giving `100 * blks_hit / (blks_hit + blks_read) = 86.3`. These are **cumulative since the last reset** (`stats_reset` was empty here, i.e. never reset) and include my earlier tests. Use **differences between two snapshots**, never one reading. A hit percentage is a prompt to look, not a verdict: this lab's value likely reflects my own large scans (Lesson 44; I did not break it down), and a high value does not mean queries are good.

`pg_stat_io` **[PG 16+]** breaks I/O down by `backend_type`, `object` and `context`. On the lab it had 30 rows (one per valid combination); for `client backend` it showed, for example, `relation`/`bulkread` reads of 1,852 and `relation`/`normal` reads of 3,077, cumulative since startup. Useful for "who is reading from disk" (client backends, autovacuum, the checkpointer); not run beyond looking at the view.

### 4.3 `pg_stat_statements`: which statements cost

It is a contrib extension that must be **preloaded** (`postmaster`: restart) and then created in each database:

| Step | Observed |
|---|---|
| `shared_preload_libraries = 'pg_stat_statements'` + restart | `SHOW` showed it loaded |
| `SELECT ... FROM pg_stat_statements` before `CREATE EXTENSION` | `ERROR: relation "pg_stat_statements" does not exist` |
| `CREATE EXTENSION pg_stat_statements; SELECT pg_stat_statements_reset();` | empty view |
| 5 × `SELECT * FROM customers WHERE id = <n>` | **one row**: `SELECT * FROM customers WHERE id = $1`, `calls = 5`, `rows = 5`, 15 shared blocks |
| `... orders WHERE status = 'shipped'` and `'new'` | one row: `calls = 2`, 3,078 blocks |

Constants are **normalized** to `$1` so that one entry covers many calls (this is why it is safer for logs than `log_statement`, though the normalized text can still contain identifiers). Columns include `calls`, `rows`, `total_exec_time`, `mean_exec_time`, `shared_blks_hit`, `shared_blks_read`, `temp_blks_written`, `wal_bytes`, `plans` and `queryid`. Defaults here: `pg_stat_statements.track = top` and `pg_stat_statements.max = 5000` entries. For a role without `pg_read_all_stats`, other users' entries showed `query = <insufficient privilege>`; with the role, a probe query appeared as `SELECT $1 AS s_probe` (the literal was gone).

How to use it: sort by `total_exec_time` (what costs the most overall), by `mean_exec_time` (what is slow each time), by `shared_blks_read` (what reads the most from disk), by `temp_blks_written` (what spills); then take the normalized query to `EXPLAIN (ANALYZE, BUFFERS)` (Lesson 35). I report **no timing numbers** from my runs because they would be noise. Reset between experiments with `pg_stat_statements_reset()`, and snapshot the view if you want trends (it does not keep history).

### 4.4 The log

I enabled `log_lock_waits`, `log_temp_files = 0`, `log_min_duration_statement = 200` (ms) and a prefix with the application name. Findings:

- A blocked update produced, after `deadlock_timeout` (1 s here): `process N still waiting for ShareLock on transaction T after 1000.xxx ms`, and later `process N acquired ShareLock ... after 2310.xxx ms`. That is how you learn **after the fact** who waited.
- A sort with `work_mem = 1MB` logged `temporary file: path "base/pgsql_tmp/...", size 1630208`, from the backend, **and a second file from a parallel worker**, whose log line had an **empty application name** (the prefix field `%a` is blank for workers).
- Statements over 200 ms logged `duration: ... ms statement: ...` including the full text with literals.

All four settings were reset afterwards. `auto_explain` (plans of slow statements in the log) was **not available** in this lab's extension list, and I did not test `pg_stat_progress_*` views, `pg_stat_replication` (Lesson 51) or the checkpointer statistics; they are documented-only here.

### 4.5 A minimal monitoring set

| Question | Where to look |
|---|---|
| Are we near the connection limit? | `count(*)` from `pg_stat_activity` vs `max_connections` minus reserved |
| Who is waiting, and on whom? | `pg_stat_activity.wait_event*`, `pg_blocking_pids` |
| Any long or idle-in-transaction sessions? | `xact_start`, `state`, `state_change` (and the timeouts, Lesson 39) |
| Which statements cost? | `pg_stat_statements` (needs preload) |
| Which tables bloat or lack vacuum? | `pg_stat_user_tables` (Lesson 45) |
| Disk or temp spills | `temp_files`/`temp_bytes` in `pg_stat_database`, `log_temp_files` |
| Deadlocks, rollbacks | `deadlocks`, `xact_rollback` deltas, `log_lock_waits` |
| Replication lag, WAL archive | Lesson 51 |

## 5. Meridian applications

- **Reporting versus API:** keep `work_mem` high for a reporting role (`ALTER ROLE meridian_reporting SET work_mem = ...`) and default for the API role, instead of raising it globally (1.1; Lesson 47). Reconnect for it to apply.
- **Pooling for the API:** transaction-scoped context only (`set_config(..., true)`), no session advisory locks (use `pg_advisory_xact_lock`), reset query on return; schedule jobs that need `LISTEN` on a direct connection.
- **Slow-statement workflow:** `pg_stat_statements` for the top consumers, `EXPLAIN (ANALYZE, BUFFERS)` for the plan, `log_lock_waits` and `log_temp_files` for lock and spill surprises.
- **Capacity check:** (instances × application pool size) + admin sessions + reserved slots must stay below `max_connections`.

(Designs only; I did not apply them to the Meridian database.)

## 6. Hands-on

**6.1** Set `work_mem` at database, role and role-in-database level; connect each way and read `pg_settings.source`; `RESET` inside a session.
**6.2** Change a per-role value while another session is open; compare the old and a new session.
**6.3** Add a bad `include` file; read `pg_file_settings` before reloading; reload; confirm nothing was applied; clean up.
**6.4** Try `ALTER SYSTEM SET` with an invalid value, then a value without a unit for `shared_buffers`; reset.
**6.5** Lower `max_connections`, restart, hold sessions with `pg_sleep`, and reproduce both FATAL messages; restore.
**6.6** Run `pgbench -S` with and without `-C`; compare `pg_stat_database.sessions` deltas.
**6.7** On one connection, leave a role, setting, advisory lock, prepared statement, temp table and `LISTEN`; show each is visible afterwards; clear with `DISCARD ALL`; try `RESET ALL`.
**6.8** Use `SET LOCAL`/`set_config(...,true)`/`pg_advisory_xact_lock` and show nothing remains after `COMMIT`.
**6.9** Create a blocked update and read `pg_stat_activity` and `pg_blocking_pids`.
**6.10** Preload `pg_stat_statements`, create the extension, run the same query with different constants, read the normalized row; compare visibility with and without `pg_read_all_stats`.
**6.11** Turn on `log_lock_waits`, `log_temp_files` and `log_min_duration_statement`; provoke each; reset them.

## 7. Incorrect examples

```sql
-- 1. A setting without a unit
ALTER SYSTEM SET shared_buffers = '100';        -- 100 blocks of 8 kB = 800 kB, accepted
```

```sql
-- 2. Expecting ALTER ROLE ... SET to reach open sessions
ALTER ROLE app SET work_mem = '16MB';           -- only new connections
```

```sql
-- 3. Editing postgresql.conf and reloading blind
-- one invalid line makes the whole file's changes not apply (check pg_file_settings first)
```

```sql
-- 4. Session state through a transaction-mode pool
SET ROLE app_user;                              -- the next client may inherit it
SELECT pg_advisory_lock(42);                    -- the lock stays on that server connection
```
Use `SET LOCAL`, `set_config(..., true)` and `pg_advisory_xact_lock`.

```sql
-- 5. A connection per request
-- 200 transactions created 201 sessions in the -C run
```

```sql
-- 6. Raising max_connections instead of pooling
-- more processes and more per-node memory, not more throughput
```

```sql
-- 7. Reading pg_stat_database once
SELECT blks_hit, blks_read FROM pg_stat_database;   -- cumulative: compare two snapshots
```

```sql
-- 8. Giving a dashboard role pg_read_all_stats without thinking
-- it can read other users' running queries and their literals
```

## 8. Common misconceptions

- "`max_connections` should be as high as the number of clients": clients can queue in a pool; processes cost memory and contention.
- "`ALTER SYSTEM` validates everything": it checks syntax and range, not that the value is sensible or that a restart is not pending.
- "A high cache hit ratio means the database is healthy": it is a ratio of cumulative counters, easily dominated by one workload.
- "`RESET ALL` clears the session": it left `SET ROLE` in place (observed); `DISCARD ALL` is the reset.
- "Prepared statements are always faster": in transaction pooling they can fail or need pooler support (version-specific).
- "`pg_stat_statements` is on by default": it needs preloading and `CREATE EXTENSION`.
- "Monitoring data is harmless": query text, literals and user names are sensitive.

## 9. Performance and security implications

- Process-per-connection means memory and scheduler cost grows with idle connections; pooling is an efficiency tool, not just a convenience. I measured only **counts** (201 sessions), not time.
- `work_mem` is per node per connection (Lesson 47): changing it per role is safer than globally; many pooled connections times large `work_mem` can still exhaust memory.
- `pg_stat_statements` adds bookkeeping to every statement and shared memory for 5,000 entries by default; its overhead was **not measured** here.
- Logging every statement or every duration costs I/O and leaks literals; prefer thresholds (`log_min_duration_statement`) and normalized statistics, and protect the log files (Lesson 49).
- Reserved connection slots are an **availability** feature: a monitoring or break-glass superuser must always be able to connect.
- Pooler credentials and `pg_hba.conf` (Lesson 48) now apply to the pooler's connections too: the database sees the pooler, not the end user, so per-user auditing and RLS context must be passed explicitly (transaction-local settings).

## 10. Connections

- Lesson 33 (statistics, bloat) · Lesson 35 (`EXPLAIN`, buffers) · Lesson 37 (prepared statements) · Lesson 39 (timeouts, idle-in-transaction) · Lesson 42 (locks, `pg_blocking_pids`) · Lesson 44 (processes, buffers, checkpoints) · Lesson 45 (autovacuum, `backend_xmin`) · Lesson 47 (settings contexts, `work_mem`, advisory locks, `LISTEN`) · Lesson 48 (roles, predefined roles, RLS context) · Lesson 49 (logging risks, TLS) · Lesson 51 (replication monitoring, archiving) · Lesson 52 (configuration change procedure, troubleshooting).

## 11. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name three places a setting can come from and which wins.
- **B2.** What does `pg_settings.source` tell you?
- **B3.** Why does `max_connections` need a restart?

**Predict the output**
- **P1.** `ALTER DATABASE d SET work_mem='8MB'` and `ALTER ROLE r SET work_mem='16MB'`, no role-in-database setting. Connect as `r` to `d`. Which value?
- **P2.** A pooled connection ran `SELECT set_config('app.user','alice',false)`; the next client runs `SELECT current_setting('app.user', true)`. What does it see? With `true` as the third argument instead, inside a committed transaction?
- **P3.** `max_connections = 100`, `superuser_reserved_connections = 3`, 97 normal sessions are connected. What happens to the 98th normal session? To a superuser?
- **P4.** `pg_stat_database` shows `blks_read = 4070` and `blks_hit = 25177`. What can you conclude about the current workload?

**Query correction**
- **Q1.** A change to `postgresql.conf` was reloaded and nothing changed. Which view do you check and what do you expect to find?
- **Q2.** A dashboard calls `SELECT query FROM pg_stat_activity` and shows `<insufficient privilege>`. How do you fix it, and what is the cost?
- **Q3.** `ALTER SYSTEM SET shared_buffers = '256'` was applied by mistake. Show how to detect and undo it.

**Intermediate**
- **I1.** Design the roles and `ALTER ROLE ... SET` values for Meridian: API, reporting, migrations. Say when each applies.
- **I2.** List which of these survive a transaction-mode pool without special handling: `SET LOCAL`, `SET`, session advisory lock, transaction advisory lock, `LISTEN`, temp table, named prepared statement.
- **I3.** Write the queries for a monitoring page: connections vs the limit, longest open transaction, top 5 statements by total time and by blocks read, sessions currently waiting on a lock.

**Advanced**
- **A1.** An application has 20 instances, each with a pool of 20, plus 5 admin sessions. `max_connections = 200`, reserved 3. What happens at full load and what do you change?
- **A2.** Explain why `DISCARD ALL` cannot run in a transaction block and why a pooler runs it between clients.
- **A3.** Outline a safe procedure to enable `pg_stat_statements` in production, including rollback.

**Debugging challenges**
- **D1.** Users report intermittent "too many clients already" while `pg_stat_activity` shows many `idle` sessions. List causes and the checks for each.
- **D2.** After moving the API behind a transaction-mode pooler, some users see other users' tenant data. What is the likely cause and the fix?
- **D3.** A lock wait is reported by users, but nothing is happening now. How do you find out what waited, and what must have been configured in advance?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Configuration file(s) (+ `ALTER SYSTEM` file), `ALTER DATABASE`/`ALTER ROLE`, session `SET`/`SET LOCAL`; the most specific wins (observed: role-in-database beat role and database).
**B2.** Where the current value came from (`default`, `configuration file`, `database`, `user`, `database user`, `session`, ...).
**B3.** It sizes shared memory and the process slots at server start (`postmaster` context).

**P1.** 16MB (role overrides database; observed: role value won when no role-in-database setting existed).
**P2.** `alice` (session-level leaks to the next client); with a transaction-local setting, empty/`NULL` after the transaction (observed: unset after `COMMIT`).
**P3.** Normal sessions may use at most 100 − 3 = 97 slots, so the 98th gets `remaining connection slots are reserved for roles with the SUPERUSER attribute`; a superuser still connects (observed with the limit at 12: 9 normal sessions connected).
**P4.** Very little: cumulative counters since the last reset, mixed workloads; take two snapshots and compare deltas, then identify the statements (`pg_stat_statements`).

**Q1.** `SELECT * FROM pg_file_settings WHERE error IS NOT NULL` and the log: one invalid line makes the file's changes not apply (observed).
**Q2.** `GRANT pg_read_all_stats TO dashboard_role`; the cost is that it can read all users' queries and literals.
**Q3.** `pg_settings.pending_restart`/`pg_file_settings` (`sourcefile = postgresql.auto.conf`, `applied = f`); `ALTER SYSTEM RESET shared_buffers` and reload.

**I1.** Sketch: `ALTER ROLE meridian_reporting SET work_mem = <larger>; ALTER ROLE meridian_reporting SET statement_timeout = <long>; ALTER ROLE meridian_api SET statement_timeout = <short>; ALTER ROLE meridian_api SET idle_in_transaction_session_timeout = <short>;` migrations role with `lock_timeout` set in the migration session (Lesson 52). They apply at connection time. (Not run.)
**I2.** Survive: `SET LOCAL`, transaction advisory lock (observed: nothing left after `COMMIT`). Do not: `SET`, session advisory lock, `LISTEN`, temp table (observed leaking on one connection), named prepared statement (needs pooler support).
**I3.** Sketch: `SELECT count(*), current_setting('max_connections')::int FROM pg_stat_activity;` `SELECT pid, now()-xact_start FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY 2 DESC LIMIT 1;` `SELECT queryid, calls, total_exec_time, shared_blks_read, query FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 5;` (and by `shared_blks_read`); `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity WHERE wait_event_type = 'Lock';` (Not run as one page.)

**A1.** 20 × 20 = 400 potential server connections + 5 admin > 197 usable normal slots: clients get the "reserved for superuser" error. Reduce pool sizes and/or add a server-side pooler in transaction mode, size by measured concurrency not by client count, keep reserved slots for emergencies.
**A2.** It resets session state and the documentation forbids running it inside a transaction block (observed error); my reading of the reason is that such a reset could not be rolled back sensibly, but the docs only state the restriction. A pooler runs it between clients to avoid the leakage in 3.1.
**A3.** Add the library to `shared_preload_libraries` (restart window), `CREATE EXTENSION` in the target database, grant `pg_read_all_stats` to the monitoring role only, watch memory and overhead, document the rollback (remove from the list and restart, drop the extension). The overhead is not measured here: measure it on staging.

**D1.** Many idle sessions: application pools too large or not closed; leaked connections; scale-out multiplying pools; no `idle_session_timeout`. Check `GROUP BY application_name, usename, client_addr, state` counts; compare with the product of instances and pool sizes.
**D2.** Tenant context set with session-level `SET`/`set_config(..., false)` on a shared server connection. Use transaction-local `set_config(..., true)` inside every transaction (observed), and a reset query on return.
**D3.** `log_lock_waits = on` in advance (the log shows `still waiting for ShareLock ... after ... ms` and `acquired`), plus `log_min_duration_statement` for the slow statement; `pg_stat_activity` only shows the present.

</details>

## 12. Interview preparation

**Q1. "How are PostgreSQL settings layered?"** File/`ALTER SYSTEM`, database, role, role-in-database, session, transaction; most specific wins; role/database values apply at connect time. *Evaluates:* configuration model.
**Q2. "Why not just raise `max_connections`?"** One process per connection and per-node memory; contention; pooling gives concurrency control. *Evaluates:* capacity thinking.
**Q3. "What breaks in transaction-pooling mode?"** Session state: `SET`, session advisory locks, `LISTEN`, temp tables, role changes, named prepared statements. *Evaluates:* pooling experience.
**Q4. "What is `DISCARD ALL`?"** Resets session state; not allowed in a transaction. *Evaluates:* pool hygiene.
**Q5. "How do you find the slowest or costliest statements?"** `pg_stat_statements` (preload + extension), then `EXPLAIN (ANALYZE, BUFFERS)`. *Evaluates:* monitoring workflow.
**Q6. "Someone is blocked; what do you check?"** `pg_stat_activity` wait events, `pg_blocking_pids`, and `log_lock_waits` for history. *Evaluates:* incident basics.
**Q7. "What are the risks of monitoring access?"** Query text and literals; limit `pg_read_all_stats`. *Evaluates:* security judgment.
**Q8. "How do you check a configuration change safely?"** `pg_file_settings` before reload, `pending_restart`, version-controlled values, one change at a time. *Evaluates:* operational discipline.

## 13. Practical challenge

On a scratch cluster or database build a **small operations kit for an API service**:

1. Roles `api`, `reporting`, `monitor` with different `statement_timeout`, `idle_in_transaction_session_timeout` and `work_mem` set through `ALTER ROLE`, and a script that prints the effective values and `source` for each login.
2. A `pg_file_settings` check that fails (non-zero exit) if any error exists, to run before every reload.
3. A connection-capacity query comparing `max_connections` minus reserved with current sessions per role and `application_name`.
4. A test that proves what leaks between two "clients" on one connection and a reset procedure; show the transaction-local alternative for tenant context.
5. A `pg_stat_statements` setup (preload, extension, monitoring role with `pg_read_all_stats`), and a top-5 query by total time and by blocks read.
6. A lock-wait demonstration with `log_lock_waits` on, showing the log lines, then reset the settings.
7. A short runbook: what you look at, in order, for "database is slow", "too many connections", "someone is blocked".

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: setting layers and `source`, `pg_db_role_setting`, role changes not reaching open sessions, `pg_file_settings` with a bad include, `ALTER SYSTEM` edge cases, `max_connections` exhaustion with both FATAL messages, `pgbench` session counts, session-state leakage and `DISCARD ALL`/`RESET ALL`, transaction-local patterns, `pg_stat_activity` wait events and privilege masking, `pg_stat_database`, `pg_stat_io`, `pg_stat_statements` (preload, normalization, masking), and `log_lock_waits`/`log_temp_files`/`log_min_duration_statement`. **Not run:** the combined kit, a real pooler (none available), `reserved_connections`, `auto_explain`, `pg_stat_progress_*`, a failed server start from a bad config, and any overhead or performance measurement. A good answer: sets and verifies per-role values by reconnecting (not by looking at an old session); makes the `pg_file_settings` check exit non-zero; counts capacity per role and per application; resets with `DISCARD ALL` and uses only transaction-local context; grants `pg_read_all_stats` narrowly; resets the logging settings afterwards. State the outputs **you** observed; expect them to differ from mine.

</details>

## 14. Key takeaways

- Settings resolve from the file(s) → database → role → role-in-database → session; the lab showed 4MB, 8MB, 16MB and 32MB for the four combinations, and `RESET` returned to the **role/database** value (32MB), not the default.
- Per-role and per-database values apply at connection time: an open session kept 32MB while a new one got 64MB.
- `pg_file_settings` shows errors before you reload; one bad line in an included file meant `no changes were applied` and `work_mem` stayed 4MB. `ALTER SYSTEM SET shared_buffers = '100'` was accepted (100 blocks) and left `pending_restart = t`; always give units.
- With `max_connections = 12`, 9 of 12 normal sessions connected (3 reserved); the rest got `remaining connection slots are reserved for roles with the SUPERUSER attribute`, and a 13th superuser got `sorry, too many clients already`.
- 200 transactions on persistent connections cost +5 sessions; with a connection per transaction, +201.
- On one connection, role, `search_path`, timeout, `app.user`, a session advisory lock, a prepared statement, a temp table and `LISTEN` all leaked to the next client; `DISCARD ALL` cleared them (but cannot run in a transaction); `RESET ALL` left `SET ROLE` in place.
- Only transaction-local state (`SET LOCAL`, `set_config(..., true)`, `pg_advisory_xact_lock`) was gone after `COMMIT`.
- `pg_stat_activity` showed `Lock/transactionid` for the blocked update and `Timeout/PgSleep` for the sleeper; an ordinary role saw all 6 other queries masked.
- `pg_stat_statements` needed a preload and restart plus `CREATE EXTENSION`, merged 5 calls into one `$1` row, and masked other users' text without `pg_read_all_stats`.
- `log_lock_waits` produced `still waiting ... after 1000 ms` and `acquired ... after ...` lines; `log_temp_files = 0` logged the spill, and a parallel worker's log line had no application name.

## 15. References

- Server configuration: <https://www.postgresql.org/docs/current/runtime-config.html>; setting parameters (precedence, `ALTER ROLE`/`ALTER DATABASE`): <https://www.postgresql.org/docs/current/config-setting.html>; `pg_settings`: <https://www.postgresql.org/docs/current/view-pg-settings.html>; `pg_file_settings`: <https://www.postgresql.org/docs/current/view-pg-file-settings.html>; `pg_db_role_setting`: <https://www.postgresql.org/docs/current/catalog-pg-db-role-setting.html>
- Connection settings (`max_connections`, `superuser_reserved_connections`, `reserved_connections`): <https://www.postgresql.org/docs/current/runtime-config-connection.html>
- `DISCARD`: <https://www.postgresql.org/docs/current/sql-discard.html>; `RESET`: <https://www.postgresql.org/docs/current/sql-reset.html>
- `pgbench`: <https://www.postgresql.org/docs/current/pgbench.html>
- PgBouncer (pool modes, reset query, prepared statements; **a separate project, not run here**): <https://www.pgbouncer.org/config.html>
- Monitoring and the statistics system: <https://www.postgresql.org/docs/current/monitoring-stats.html>; wait events: <https://www.postgresql.org/docs/current/monitoring-stats.html#WAIT-EVENT-TABLE>
- `pg_stat_statements`: <https://www.postgresql.org/docs/current/pgstatstatements.html>; `auto_explain`: <https://www.postgresql.org/docs/current/auto-explain.html>
- Error reporting and logging: <https://www.postgresql.org/docs/current/runtime-config-logging.html>
- Predefined roles (`pg_read_all_stats`, `pg_use_reserved_connections`): <https://www.postgresql.org/docs/current/predefined-roles.html>
