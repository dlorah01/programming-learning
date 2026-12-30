---
layout: default
title: "Lesson 51 — Backups, PITR, WAL Archiving and Replication"
---

# Lesson 51 — Backups, PITR, WAL Archiving and Replication

**Module 18 — Database Administration and Reliability** · Lesson 2 of 3
**Prerequisites:** [Lesson 44](44_postgres_architecture_wal.md) (WAL, LSN, checkpoints), [Lesson 45](45_storage_toast_vacuum.md) (`ANALYZE`, vacuum), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (setting contexts, restart), [Lesson 48](48_roles_privileges_rls.md) (roles, `pg_hba.conf`), [Lesson 49](49_injection_secure_functions_encryption.md) (encryption, logs), [Lesson 50](50_connections_pooling_monitoring.md) (monitoring, timeouts).
**Next:** Lesson 52 — Migrations, Schema Versioning, Maintenance and Production Troubleshooting (see [roadmap](00_roadmap.md)).

**Scope:** **logical backups** (`pg_dump`, `pg_restore`, `pg_dumpall`); **physical backups** (`pg_basebackup`, manifests, `pg_verifybackup`); **WAL archiving**; **point-in-time recovery (PITR)** with recovery targets; **streaming replication** (standbys, slots, conflicts, synchronous mode, promotion); and **logical replication** (publications and subscriptions, and what they do not copy). High-availability tooling, failover automation and cloud-provider backup products are outside this course.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on throwaway clusters in the lab sandbox: the lab primary (port 5433), plus clusters I created from backups (ports 5436, 5437, 5438), all removed afterwards. Meridian was only **read** (dumps, counts) and a **backup** of the lab cluster was taken; I created scratch schemas `k` and `lr`, scratch databases `k_restore` and `k_r2`, and a scratch table `public.k_w`, and dropped them. To enable archiving I **restarted the primary** with `archive_mode = on`, `wal_level = logical` and an `archive_command`, and **reset all three and restarted again** at the end; the lab is back to `wal_level = replica`, `archive_mode = off`, no replication slots, `postgresql.auto.conf` empty, six `trust` rules in `pg_hba.conf`. The backup, WAL archive and cluster copies were deleted. Everything runs on one machine, so these tests show **behavior, not network or disk performance**, and I make **no timing or size-planning claims**. Anything I quote from the documentation without running is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 44, what is a checkpoint, and what does WAL contain that a table file does not?
2. In Lesson 45, what does `ANALYZE` produce, and where is it stored?
3. In Lesson 50, which view showed what a session waits for? What would you look at to see whether a standby is keeping up? (Answer in 5.1.)
4. Predict: a backup that has never been restored. Is it a backup? (Answer in 1.)

## 1. The vocabulary, and the one rule

| Kind | What it copies | Restores to | Point in time |
|---|---|---|---|
| **Logical** (`pg_dump`) | SQL or archive of one database's objects and data | any compatible server (including a newer major version), per object | the instant the dump began |
| **Physical** (`pg_basebackup`, file-level) | the whole cluster's files | the same major version and platform, whole cluster | the backup, plus any WAL replayed (PITR) |
| **Continuous** (WAL archive + base backup) | base backup plus every WAL segment since | same as physical | any moment you have WAL for |
| **Replica** (streaming/logical) | a live copy kept up to date | itself | now (not a backup: it copies your mistakes) |

**The rule: a backup you have not restored is a hope.** Every section below ends with a restore and a check. A replica is **not** a backup: in section 5 a `DROP TABLE` would arrive on the standby too. Warm-up 4's answer is "no, not until you have tested the restore".

## 2. Logical backups

### 2.1 Formats and what they contain

On the lab database `meridian` (10,000 customers, 200,000 orders, 4,001 order items; 8 tables, 13 indexes):

| Command | Output | Size (bytes) |
|---|---|---|
| `pg_dump -Fp` (plain SQL) | `m_plain.sql` | 10,180,450 |
| `pg_dump -Fc` (custom, compressed) | `m.dump` | 2,452,156 |
| `pg_dump -Fd -j 2` (directory, parallel) | `m_dir/` with 9 entries (TOC and compressed `.dat.gz` files) | n/a |
| `pg_dump -s` (schema only) | `m_schema.sql`, no `COPY` lines | 10,253 |
| `pg_dumpall --globals-only` | `globals.sql` | 526 |

Sizes depend on the data and compression and mean nothing outside this lab. What each contains:

- The **plain** file is `CREATE`/`COPY` statements (including `CREATE EXTENSION IF NOT EXISTS pageinspect ...` for the three installed extensions). The **custom** and **directory** formats are read with `pg_restore`; `pg_restore -l` lists the table of contents (8 `TABLE`, 8 `TABLE DATA`, 13 `CONSTRAINT`, 7 `FK CONSTRAINT`, 6 `SEQUENCE`, 6 `SEQUENCE SET`, 3 `EXTENSION`), and only the custom and directory formats allow **selective** and **parallel** restore.
- `pg_dump` dumps **one database**. **Roles and tablespaces are cluster-wide** and live in `pg_dumpall --globals-only` (in the lab it held a single `CREATE ROLE postgres;`, since the other roles were dropped). Password hashes are documented to be included in `pg_dumpall` output for roles that have them (not observed: no lab role had a password), so protect that file (Lesson 49).
- It does **not** contain server settings or `pg_hba.conf` (a search for `work_mem`, `max_connections`, `pg_hba` in the plain file found 0 matches).

### 2.2 Restoring, and the things that go wrong

```
createdb k_restore
pg_restore -d k_restore -j 2 --exit-on-error m.dump
```

| Check | Observed |
|---|---|
| row counts in `k_restore` | `customers=10000 orders=200000 order_items=4001`, same as the source; 8 tables, 13 indexes, same three extensions |
| `pg_stats` rows | **0** in `k_restore` (8 seconds later still 0) versus 20 in `meridian` |
| after `ANALYZE` | 35 `pg_stats` rows |
| `pg_restore` again into the same populated database | `pg_restore: warning: errors ignored on restore: 42` (objects already existed) |
| `pg_restore --clean --if-exists --single-transaction` | success, exit 0, 200,000 orders afterwards |
| `TRUNCATE order_items`, then `pg_restore -a -t order_items` | 0 rows, then 4,001 rows (selective data-only restore) |

So: **a restore does not bring planner statistics** by default (18+ can add them with `pg_dump --statistics`); run `ANALYZE` (or wait for autovacuum) before judging performance (Lesson 45). Without `--clean` a second restore into a populated database mostly fails object by object and **keeps going** (42 ignored errors) unless you say `--exit-on-error`. `--single-transaction` makes a restore all-or-nothing.

### 2.3 Consistency

`pg_dump` reads inside one **repeatable-read snapshot** (Lesson 40), so the dump reflects a single instant even while others write. I tested it on a scratch table of 200,000 rows while a loop committed six more batches of 1,000 rows each: the dump restored to **200,000** rows while the live table later held 206,000. That is one valid state (a whole number of batches, here none). It is weak evidence from one run, but it is what the documented design predicts. The dump takes `ACCESS SHARE` locks, so it blocks only `ACCESS EXCLUSIVE` operations such as `DROP TABLE` or some `ALTER TABLE` (Lesson 42, documented here; I did not test a conflicting `ALTER`). A long dump also holds a snapshot, which holds back vacuum (Lesson 45).

### 2.4 When logical backups fit

Cross-version moves, moving one database, partial restores, schema extraction, and small to medium databases. They are **slow to restore on big data** (every row and index is rebuilt) and give **no point-in-time recovery**: you can only go to the moment each dump began.

## 3. Physical backups and WAL archiving

### 3.1 `pg_basebackup`

```
pg_basebackup -h /tmp -p 5433 -D /tmp/bk/base1 -X stream -c fast --manifest-checksums=sha256 -P
```

It copied the **whole cluster** (129,235 kB reported, 142 MB on disk) over a normal connection (a role with the `REPLICATION` attribute, or a superuser; `pg_hba.conf` needs a `replication` line, as the lab's default had). `-X stream` also streams the WAL generated during the backup, so the copy is self-contained. The `backup_label` file recorded:

```
START WAL LOCATION: 0/80000028 (file 000000010000000000000080)
CHECKPOINT LOCATION: 0/80000060
BACKUP METHOD: streamed
BACKUP FROM: primary
START TIMELINE: 1
```

This is the recovery starting point (Lesson 44: redo begins at a checkpoint). The copy also contained `backup_manifest`. `pg_verifybackup /tmp/bk/base1` reported `backup successfully verified`. On a **second copy** where I overwrote one byte of one data file, it reported `checksum mismatch for file "base/5/2688"`. (My first attempt at this test failed for an unrelated reason: I had copied the files as `root` and the tool could not read them. I redid it as the `postgres` user.) Verification proves the **files** are intact, not that the **database starts and the data is right**: only a restore does.

### 3.2 WAL archiving

`archive_mode` is a `postmaster` setting (restart) and needs `wal_level` of at least `replica`; `archive_command` is `sighup`. I used:

```
archive_command = 'test ! -f /tmp/walarch/%f && cp %p /tmp/walarch/%f'
```

(`%p` is the path of the segment, `%f` its file name; the `test ! -f` refuses to overwrite.) Observations from `pg_stat_archiver`:

| Step | Observed |
|---|---|
| after the restart, before any switch | `archived_count = 0` |
| `SELECT pg_switch_wal()` | one 16,777,216-byte segment (`...7C`) archived |
| `archive_command = '/bin/false'`, then writes and two `pg_switch_wal()` | `failed_count` rose to **6**, `last_failed_wal = ...7D`; the log said `archive command failed with exit code 1`; **2 `.ready` files** in `pg_wal/archive_status` waiting |
| command fixed, reload | the backlog was archived: `archived_count = 3`, `failed_count` stayed at 6 |

Two lessons. A failing archive command does not stop the database, but **unarchived segments pile up in `pg_wal`** (disk risk) and your recovery window silently shrinks, so **monitor `failed_count` and the age of `last_archived_wal`** (Lesson 50). And `pg_switch_wal()` with **no new WAL since the last switch does nothing**: my first failing-command test saw no failures because I had not written anything between switches; I redid it with an `INSERT` in between.

An archive that is not itself backed up and monitored is not a safety net; copying to the same disk, as I did here, is only a lab convenience.

## 4. Point-in-time recovery

### 4.1 The procedure

1. Restore the base backup into an empty data directory.
2. Provide a `restore_command` that fetches archived segments (`cp /tmp/walarch/%f %p`).
3. Choose a **recovery target** (`recovery_target_name`, `_time`, `_xid`, `_lsn`, or `immediate`) and a `recovery_target_action` (`pause`, `promote`, `shutdown`).
4. Create an empty `recovery.signal` file and start the server.

**Important:** the base backup carries the primary's settings, including `archive_mode = on` and the `archive_command`. I **overrode `archive_mode = off`** in every restored copy: otherwise the restored cluster would start writing its own segments into the **same archive** as the production one.

### 4.2 The scenario and the three restores

After the base backup I inserted 10 more rows into `k.ledger` (batch 2), created a restore point `SELECT pg_create_restore_point('before_oops')`, waited a second, then ran the mistake: `DROP TABLE k.ledger`, followed by creating and filling `k.after_oops`; then I switched the WAL so the segments were archived.

| Restore with | Result |
|---|---|
| `recovery_target_name = 'before_oops'`, `promote` | `ledger` back with **20 rows** (batch1 + batch2), `k.after_oops` **absent**; log: `recovery stopping at restore point "before_oops"`, `selected new timeline ID: 2`, `archive recovery complete`; `pg_controldata` showed the latest checkpoint on timeline 2 and a `00000002.history` file appeared |
| `recovery_target = 'immediate'` | stops once consistent: log `recovery stopping after reaching consistency`; `ledger` had **10 rows** (batch 1 only) |
| no target | **replays everything**, including the mistake: `ledger` gone, `after_oops` present |

The third row is the classic accident: **without a target, PITR faithfully re-applies the disaster.** The restore point name is a precise target set *before* risky work; with time targets you have to know the time of the mistake (`recovery_target_time` is inclusive by default).

### 4.3 Pausing at the target, and a surprise

With `recovery_target_time = '2026-11-25 20:34:12.5-05'` and `recovery_target_action = 'pause'`:

- the log said `recovery stopping before commit of transaction 8937` and `pausing at the end of recovery`, with the hint to run `pg_wal_replay_resume()`;
- `pg_is_in_recovery()` was true, the server accepted read-only connections, and `INSERT` failed with `cannot execute INSERT in a read-only transaction`;
- a read of an **unrelated** table worked (`customers`: 10,000), but `SELECT count(*) FROM k.ledger` **hung**: the replayed `DROP TABLE` had already taken its `ACCESS EXCLUSIVE` lock (3 locks on `k.ledger` visible in `pg_locks`), and recovery stopped *before* the commit, so the lock was still held. With `lock_timeout = '1s'` the query ended with `canceling statement due to lock timeout`;
- `pg_wal_replay_resume()` ended recovery: the server left recovery, `ledger` had **20 rows**, `after_oops` absent.

(I cancelled the hung query by killing the client, and a later step of the same command ran the resume; I checked the result by restarting the promoted server.) Practical meaning: when you inspect a paused PITR server, **the object you are looking for may be locked by the very statement you are avoiding**. Use `lock_timeout`, look at other tables first, or choose the target just before that transaction.

Not tested: `recovery_target_xid`, `recovery_target_lsn`, `recovery_target_timeline` choices, and behavior when a needed segment is missing from the archive (the log line `cp: cannot stat '...82'` appeared once harmlessly at the end of the archive, as recovery tried the next segment after the last one available).

### 4.4 Backup strategy in one table

| Need | Mechanism |
|---|---|
| lose at most a few minutes | base backup + continuous WAL archive; monitor the archive |
| roll back a bad deployment | PITR with a **named restore point** taken before the change |
| move to a newer major version | logical dump/restore (or `pg_upgrade`, Lesson 52) |
| restore one table | logical dump, or PITR into a scratch server then `pg_dump` that table |
| prove it works | restore on a schedule, run row counts and application checks |

## 5. Streaming replication

### 5.1 Building a standby

```
pg_basebackup -h /tmp -p 5433 -D /tmp/bk/standby -X stream -c fast -R -C -S k_slot
```

`-R` wrote `standby.signal` and set `primary_conninfo` and `primary_slot_name = 'k_slot'` in `postgresql.auto.conf`; `-C -S` created the **physical replication slot** on the primary. I appended `archive_mode = off` and an `application_name = standby1` in the connection info, then started it on its own port. Observations:

| Where | Observed |
|---|---|
| primary `pg_stat_replication` | `standby1 | streaming | async`, `sent_lsn = replay_lsn` |
| primary `pg_replication_slots` | `k_slot | physical | active | reserved` |
| standby | `pg_is_in_recovery() = true`; `pg_stat_wal_receiver` status `streaming`, slot `k_slot`; `customers` = 10,000 |
| `INSERT` and `CREATE TEMP TABLE` on the standby | both `cannot execute ... in a read-only transaction` |
| `INSERT` on the primary, read on the standby a second later | the row was there; `pg_last_wal_replay_lsn()` on the standby equalled `pg_current_wal_lsn()` on the primary |

Replication is **asynchronous** by default: the standby may be behind, so a read right after a write can miss it. The streams run through a normal `pg_hba.conf` `replication` entry and, outside a lab, should use TLS and a dedicated role (Lessons 48, 49).

### 5.2 Query conflicts on a standby

A standby replays the primary's cleanup, which can remove row versions that a long query on the standby still needs. With `hot_standby_feedback = off` (default) and `max_standby_streaming_delay = 500ms` (lowered for the test): a repeatable-read transaction on the standby read 20,000 rows, the primary then ran `DELETE` plus `VACUUM` on that table, and the standby's next read failed with:

```
ERROR:  canceling statement due to conflict with recovery
DETAIL:  User query might have needed to see row versions that must be removed.
```

`pg_stat_database_conflicts.confl_snapshot` was 1. With `hot_standby_feedback = on` (set on the standby with `ALTER SYSTEM` and a reload) the same sequence ran **without error** (second read 20,000). Feedback makes the standby tell the primary which rows it still needs, so the primary's vacuum waits: it trades **primary bloat** (Lesson 45) for fewer cancelled standby queries. There is no free option; long reports belong on a standby with a high delay setting or a dedicated one.

### 5.3 Slots protect the standby and endanger the primary

While the standby was up, the slot retained 0.0 MB. I stopped the standby, wrote 300,000 rows (about 76 MB of WAL), ran `CHECKPOINT`: `pg_replication_slots` showed `active = false`, **75.9 MB retained**, `wal_status = reserved`. `max_slot_wal_keep_size` was `-1` (unlimited) and `max_wal_size` 1GB. Starting the standby again caught up, retained returned to 0.0 MB and the standby had all 300,000 rows. (The count of files in `pg_wal` was 9 in every snapshot because old segments are recycled; I do not use that number.) **An abandoned slot keeps WAL forever** unless `max_slot_wal_keep_size` limits it, and a full disk stops the primary. Monitor slots (`active`, retained bytes) and drop ones you no longer need (`pg_drop_replication_slot`).

### 5.4 Synchronous replication

`synchronous_standby_names = 'standby1'` and a reload: `pg_stat_replication.sync_state` became `sync` (and the log said `standby "standby1" is now a synchronous standby with priority 1`); `synchronous_commit` was `on`; a commit with the standby up worked. With the standby **stopped**, a writer's `INSERT` did **not return**: `pg_stat_activity` showed `wait_event_type/wait_event = IPC/SyncRep`, and **another session could not see the row** (`rows with id 3 visible: 0`) while the commit waited. When I reset `synchronous_standby_names` and reloaded, the waiting insert returned. So synchronous replication buys "no acknowledged commit is lost if the primary dies" at the price of **write availability depending on the standby** (use more than one candidate or a quorum, **documented, not run**). I did not test other `synchronous_commit` levels such as `remote_apply`.

### 5.5 Promotion and divergence

`pg_ctl promote` (the server answered `server promoted`): `pg_is_in_recovery()` became false and an `INSERT` of id 100 succeeded; a `00000002.history` file appeared (a new **timeline**; `pg_controldata` still showed the *latest checkpoint* on timeline 1 because no checkpoint had happened yet). The old primary kept running: it had **3 rows** and no id 100, the promoted server **4 rows**. **They have diverged**, and `standby.signal` was gone, so restarting the promoted server does not make it follow the old primary again. Rejoining the old primary as a standby needs a rebuild or `pg_rewind` (**documented, not run**). Never let two servers accept writes for the same application (split brain).

## 6. Logical replication

Physical replication copies bytes of a whole cluster. **Logical replication** publishes row changes of chosen tables, which allows a different major version, a subset of tables and writable subscribers. It needs `wal_level = logical` (the lab primary was restarted with it) and a second cluster as subscriber (a fresh `initdb` on port 5438).

```sql
CREATE PUBLICATION k_pub FOR TABLE lr.t, lr.nopk, lr.g;                       -- publisher
CREATE SUBSCRIPTION k_sub CONNECTION 'host=/tmp port=5433 user=postgres dbname=meridian' PUBLICATION k_pub;  -- subscriber
```

The tables had to **already exist on the subscriber** (I created them with the same definitions). `CREATE SUBSCRIPTION` also created a **logical slot** `k_sub` on the publisher (plugin `pgoutput`, active).

| Test | Observed |
|---|---|
| initial copy | `t = 2`, `nopk = 1`, `g = 2` rows; `pg_subscription_rel` showed every table in state `r` (ready) |
| `INSERT` / `UPDATE` / `DELETE` on `lr.t` | the subscriber showed `2:B,3:c`, the same final state |
| `UPDATE lr.nopk` (no primary key, no replica identity) | on the **publisher**: `ERROR: cannot update table "nopk" because it does not have a replica identity and publishes updates` (inserts were fine) |
| identity column table `lr.g`: `INSERT` on the publisher | rows replicated (3, max id 3), but the **subscriber's identity sequence was still at 1** (`nextval` returned 1): sequence state is not replicated, so after a switch-over you must advance it |
| `ALTER TABLE lr.t ADD COLUMN w` on the publisher, then a row using it | **DDL is not replicated**: the subscriber's worker failed with `logical replication target relation "lr.t" is missing replicated column: "w"` and exited, and the subscriber stopped at id 3 (`pg_stat_subscription_stats.apply_error_count > 0`); after I added the column on the subscriber, it **caught up** (id 4 arrived) |
| a **local row** with id 50 on the subscriber, then the same id inserted on the publisher | `duplicate key value violates unique constraint "t_pkey"` (repeated, `apply_error_count` rose to 4); the subscriber kept its `local only` row until I deleted it, then the publisher's row arrived |
| `DROP SUBSCRIPTION k_sub` | `dropped replication slot "k_sub" on publisher`, 0 slots left |

Take-aways: logical replication needs **replica identity** (a primary key) for updates and deletes; **schema changes must be applied on both sides, in a compatible order**, and an error **stalls** the stream (and the slot retains WAL while it does); subscribers are writable, so **conflicts stall replication** rather than being resolved for you; and sequences, large objects and most DDL are **not** replicated (the first two as observed or documented; truncate and other options not tested).

## 7. Meridian applications

- **Daily logical dump** of `meridian` plus `pg_dumpall --globals-only`, kept off the server and encrypted at rest; weekly **restore test** into a scratch database with row-count checks (counts match, then `ANALYZE`).
- **Continuous archiving + base backups** for point-in-time recovery; a **restore point** (`pg_create_restore_point`) before every risky migration (Lesson 52); monitor `pg_stat_archiver`.
- **A standby** for failover and read-only reporting, with `hot_standby_feedback` and `max_standby_streaming_delay` chosen with the reporting query lengths in mind; a slot with `max_slot_wal_keep_size` as a guard.
- **Logical replication** for a one-way copy of selected tables (for example, `orders`) to an analytics database; schema changes are scheduled on both sides.

(Designs only; I did not apply them to the Meridian database beyond the dumps and base backup above.)

## 8. Hands-on

**8.1** Dump `meridian` as plain, custom, directory and schema-only; list the custom TOC with `pg_restore -l`.
**8.2** Restore the custom dump into a new database; compare row counts and `pg_stats`; run `ANALYZE`.
**8.3** Restore twice into the same database, then with `--clean --if-exists --single-transaction`; restore one table data-only.
**8.4** Turn on archiving, switch WAL, read `pg_stat_archiver`; break the command and watch `failed_count` and `.ready` files; fix it.
**8.5** Take a base backup with `-X stream`; read `backup_label`; run `pg_verifybackup`; corrupt a copy and verify again.
**8.6** Make a change, create a restore point, make a mistake, archive, and restore three times: to the restore point, `immediate`, and with no target.
**8.7** Recover to a timestamp with `pause`; inspect, find the lock problem, resume.
**8.8** Build a standby with `-R -C -S`; read the primary and standby views; try writes on the standby.
**8.9** Reproduce the query conflict, then fix it with `hot_standby_feedback`.
**8.10** Stop the standby, write data, watch the slot retain WAL; restart and watch it drain.
**8.11** Turn on synchronous replication, stop the standby, watch the commit wait, then relax it.
**8.12** Promote the standby; compare it with the old primary; explain why they cannot simply rejoin.
**8.13** Create a publication and subscription; test DML, a table without a key, DDL, a key conflict and a sequence.

## 9. Incorrect examples

```sql
-- 1. Treating a replica as a backup
DROP TABLE orders;          -- replicated to every standby within moments
```

```sql
-- 2. A backup that was never restored
-- nobody knows whether it starts, or whether the archive is complete
```

```sql
-- 3. PITR with no target
-- replays everything, including the mistake (observed: the dropped table stayed dropped)
```

```sql
-- 4. Restoring a base backup with archiving still on, into the same archive
-- the copy starts archiving its own timeline into the production archive: set archive_mode = off
```

```sql
-- 5. An ignored archive_command failure
-- failed_count rises, pg_wal fills, the recovery window shrinks
```

```sql
-- 6. An abandoned replication slot
-- retains WAL forever (max_slot_wal_keep_size = -1): the primary can run out of disk
```

```sql
-- 7. Logical replication of a table with no primary key and UPDATEs
-- error on the publisher: no replica identity
```

```sql
-- 8. Restoring a dump and judging performance at once
-- pg_stats was empty after the restore: run ANALYZE first
```

## 10. Common misconceptions

- "Replication is a backup": it copies deletions and corruption too.
- "`pg_dump` locks the database": it takes `ACCESS SHARE` locks in one snapshot; only exclusive operations conflict.
- "A dump contains my roles and settings": roles need `pg_dumpall --globals-only`; settings and `pg_hba.conf` are not in it.
- "A verified backup is a restorable backup": `pg_verifybackup` checks file integrity against the manifest; restore and query it to be sure.
- "Synchronous replication is just a safer setting": a standby outage then blocks commits.
- "Logical replication copies everything": no DDL, no sequence state, and updates need a replica identity.
- "A promoted standby can just re-join": its timeline diverged; rebuild or `pg_rewind`.

## 11. Performance and security implications

- A base backup and a dump read the whole database; run them from a standby or in quiet periods, and measure before relying on a window (I did not measure).
- WAL archive volume equals WAL volume (Lesson 44); `full_page_writes` and checkpoints shape it. I did not measure archive growth.
- Backups contain **everything**: encrypt them, restrict access, and treat `pg_dumpall` output (password hashes) and the WAL archive (every change) as sensitive (Lesson 49). Encryption options for the archive or storage are **documented, not run**.
- Replication roles and `pg_hba.conf` `replication` lines are powerful: use a dedicated role, TLS and address limits (Lessons 48, 49).
- Standbys carry the same data and therefore the same privacy obligations, and the standby sees queries only on its own server (Lesson 50 monitoring).
- Synchronous replication adds commit latency equal to a round trip plus the standby's flush; I did not measure it.

## 12. Connections

- Lesson 40 (snapshots) · Lesson 42 (locks: `ACCESS SHARE`, `ACCESS EXCLUSIVE`) · Lesson 44 (WAL, LSN, checkpoints, timelines) · Lesson 45 (`ANALYZE`, vacuum, bloat from feedback) · Lesson 47 (restart contexts, `ALTER SYSTEM`) · Lesson 48 (roles, `REPLICATION`, `pg_hba.conf`) · Lesson 49 (TLS, encryption, sensitive logs) · Lesson 50 (monitoring, timeouts, slot and archive checks) · Lesson 52 (restore points before migrations, `pg_upgrade`, troubleshooting) · Lesson 53 (read scaling with replicas).

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the difference between a logical and a physical backup in one sentence each.
- **B2.** Which command backs up roles, and why does `pg_dump` not?
- **B3.** What does `-X stream` do in `pg_basebackup`?

**Predict the output**
- **P1.** After restoring a dump into a fresh database, how many rows does `pg_stats` hold, and what do you run?
- **P2.** `pg_restore` into a populated database without `--clean`: what is the likely outcome?
- **P3.** PITR with no recovery target: is a table dropped yesterday present after recovery?
- **P4.** The standby is down for an hour with a physical slot and no `max_slot_wal_keep_size`. What happens on the primary?

**Query correction**
- **Q1.** `archive_command = 'cp %p /archive/%f'` silently overwrote a file during a test. Write a safer command and say what else to monitor.
- **Q2.** A restored copy of the production base backup started archiving into the production archive. What setting should have been changed?
- **Q3.** `UPDATE audit_log ...` on the publisher fails with "no replica identity". Give two fixes.

**Intermediate**
- **I1.** Design a backup plan for Meridian: frequency, tools, retention, where copies live, restore test.
- **I2.** Write the steps to recover Meridian to just before a bad migration that ran at a known time, using a base backup and a WAL archive.
- **I3.** Explain `hot_standby_feedback` trade-offs for a standby used for long reports.

**Advanced**
- **A1.** Explain why the paused PITR server blocked a read on the dropped table and how to inspect it safely.
- **A2.** Compare physical and logical replication for (a) a major version upgrade, (b) a read replica of the whole cluster, (c) a copy of three tables to an analytics database.
- **A3.** A synchronous standby fails. List the options and their risks.

**Debugging challenges**
- **D1.** `pg_stat_archiver.failed_count` keeps rising and `pg_wal` is growing. List what you check and the order.
- **D2.** A report on the standby fails with "conflict with recovery" every night. Give three remedies and the cost of each.
- **D3.** A subscriber stopped receiving changes after a deployment. List the likely causes and how you confirm each.

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Logical: SQL/archive of objects and data, restorable per object and across major versions. Physical: copy of the cluster's files (plus WAL), restorable only as a whole to the same major version.
**B2.** `pg_dumpall --globals-only`; roles are cluster-wide, `pg_dump` handles one database.
**B3.** It streams the WAL generated during the backup so the backup is self-contained.

**P1.** 0 (observed); run `ANALYZE` (35 rows afterwards in the lab).
**P2.** Many "already exists" errors that are ignored (42 in the lab), data possibly duplicated or failing on keys; use a fresh database or `--clean --if-exists`.
**P3.** Dropped: it replays everything, including the mistake (observed); set a target.
**P4.** The slot retains WAL for that hour (75.9 MB per 300k rows in the lab); with no limit the disk can fill and stop the primary.

**Q1.** `test ! -f /archive/%f && cp %p /archive/%f` (as used in the lab); better a tool that also fsyncs and verifies. Monitor `failed_count`, `last_archived_wal` age and `.ready` files.
**Q2.** `archive_mode = off` in the restored copy (or a different archive path).
**Q3.** Give the table a primary key (or `REPLICA IDENTITY USING INDEX ...`), or `REPLICA IDENTITY FULL` if no key exists.

**I1.** Sketch: base backup weekly + continuous WAL archive off-host for PITR; daily logical dump plus globals; encrypted copies in a second location; retention covering the longest detection delay; monthly restore test with row-count and application checks; restore point before migrations. (Not run as a whole.)
**I2.** Sketch: stop the application; restore the latest base backup before the target into a clean directory; set `restore_command`, `recovery_target_time` (or a restore point name), `recovery_target_action = 'pause'`, `archive_mode = off`; create `recovery.signal`; start; inspect with `lock_timeout`; resume; verify; switch the application or copy the lost data back. (Not run as a whole.)
**I3.** Feedback on: fewer cancelled queries, but the primary cannot remove dead rows the standby still needs (bloat, Lesson 45). Feedback off: queries get cancelled after `max_standby_streaming_delay`; raising the delay lets the standby lag instead.

**A1.** Replay of the `DROP TABLE` took `ACCESS EXCLUSIVE` on the table; the pause was before its commit, so the lock remained (3 locks seen). Read other tables, use `lock_timeout`, or pick a target before that transaction.
**A2.** (a) Logical (or `pg_upgrade`): physical needs the same major version; (b) physical: simplest and complete; (c) logical: per-table, writable subscriber, needs keys, schema coordination.
**A3.** Wait (commits block), remove it from `synchronous_standby_names` and reload (risk: acknowledged commits may be lost if the primary then fails), fail over to another standby; quorum configuration reduces the problem (documented, not run).

**D1.** `pg_stat_archiver.last_failed_wal` and the log line for the command's output; run the command by hand as the `postgres` user; destination space, permissions and path; `.ready` files; then fix and confirm the backlog drains (observed in the lab).
**D2.** Raise `max_standby_streaming_delay` (standby lags), enable `hot_standby_feedback` (primary bloat), move the report to a dedicated standby or snapshot copy, or shorten the report.
**D3.** A DDL change not applied on the subscriber (log: "missing replicated column"), a key conflict with a local row (`duplicate key`), a table without replica identity on the publisher (error on the publisher), a dropped or inactive slot; confirm with the subscriber log, `pg_stat_subscription_stats`, `pg_replication_slots`.

</details>

## 14. Interview preparation

**Q1. "What backup types does PostgreSQL support?"** Logical dumps, physical base backups, and continuous WAL archiving for PITR. *Evaluates:* breadth.
**Q2. "What is PITR and what do you need for it?"** A base backup, an unbroken WAL archive, a `restore_command`, a recovery target. *Evaluates:* recovery mechanics.
**Q3. "Is a standby a backup?"** No: it replays mistakes; it is for availability and read scaling. *Evaluates:* judgment.
**Q4. "What happens when a replication slot's consumer is gone?"** WAL is retained without limit unless capped. *Evaluates:* operational risk.
**Q5. "How do you know your backups work?"** Restore tests, `pg_verifybackup` for integrity, application checks. *Evaluates:* discipline.
**Q6. "What does logical replication not do?"** No DDL, no sequence state, needs replica identity, conflicts stall it. *Evaluates:* precision.
**Q7. "Synchronous versus asynchronous replication?"** Durability on failover versus write availability and latency. *Evaluates:* trade-offs.
**Q8. "A bad migration ran at 14:03. How do you recover?"** PITR to just before it (restore point or time), inspect while paused, resume. *Evaluates:* incident response.

## 15. Practical challenge

On a scratch cluster build a **backup and recovery drill** for a small `ledger` database:

1. Enable WAL archiving to a local directory; take a base backup with a manifest; verify it.
2. Write a script that records a restore point, inserts rows, then simulates a destructive mistake and archives the WAL.
3. Recover to the restore point on a second port, with `archive_mode = off`, and compare row counts; recover with no target to show the mistake being replayed.
4. Take a logical dump and restore it into a scratch database; compare counts, then `ANALYZE`.
5. Build a standby with a slot; show lag views, a conflict, and the retained WAL when the standby is down.
6. Show logical replication of one table, including a DDL change that stalls it and the fix.
7. A one-page runbook: restore order, who decides the target, checks before switching the application, and how to monitor archiving, slots and replication.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: all dump formats and restores (including selective, `--clean`, `--single-transaction`, planner statistics after restore), archiving with a failing command and recovery of the backlog, `pg_basebackup` with a manifest and `pg_verifybackup` (including a corrupted copy), three PITR restores and a paused timestamp recovery with the lock behavior, a streaming standby with slot, conflict with and without `hot_standby_feedback`, slot retention, synchronous replication with a stopped standby, promotion and divergence, and logical replication (initial copy, DML, missing replica identity, sequence, DDL stall and fix, key conflict, drop). **Not run:** the combined drill and runbook, `pg_rewind`, `pg_receivewal`, `recovery_target_xid`/`_lsn`, a missing archive segment, cascading or delayed standbys, quorum synchronous replication, other `synchronous_commit` levels, backup compression or encryption, `pg_upgrade`, and any timing, throughput or size-planning measurement. A good answer: restores each artifact and checks counts; sets `archive_mode = off` on every restored copy; uses a restore point or an exact time and pauses to inspect; verifies the backup with the manifest **and** by starting it; caps slot retention; and states the numbers **you** observed (expect them to differ).

</details>

## 16. Key takeaways

- A backup you have not restored is a hope; a replica is not a backup (a `DROP` replicates).
- `pg_dump` is per database, uses one snapshot, and does not include roles (`pg_dumpall --globals-only`) or settings; plain was 10,180,450 bytes versus 2,452,156 for custom in this lab; schema-only had no `COPY` lines.
- The restored database had the same counts (10,000 / 200,000 / 4,001) and 13 indexes but **0** `pg_stats` rows until `ANALYZE` (35 afterwards); a repeat restore without `--clean` ignored 42 errors.
- A base backup with `-X stream` is self-contained; `backup_label` names the starting WAL and checkpoint; `pg_verifybackup` passed and caught a one-byte corruption (`checksum mismatch`), but integrity is not restorability.
- A failing `archive_command` raised `failed_count` to 6 and left 2 segments waiting; fixing it drained the backlog; `pg_switch_wal()` without new WAL does nothing.
- PITR to a restore point gave 20 rows and no `after_oops`; `immediate` gave 10 rows; **no target replayed the mistake**; promotion created timeline 2; restored copies need `archive_mode = off`.
- A paused PITR server blocked a read on the table whose `DROP` it had stopped before (replayed `ACCESS EXCLUSIVE` lock), while another table was readable.
- A standby was read-only, showed `streaming` and `async`; without `hot_standby_feedback` a long standby read was cancelled (`conflict with recovery`), with it the read completed.
- A stopped standby's slot retained 75.9 MB for 300,000 rows with unlimited `max_slot_wal_keep_size`; synchronous mode with the standby down left a commit waiting (`IPC/SyncRep`) and its row invisible to others.
- After promotion, the old primary (3 rows) and the new primary (4 rows) diverged; rejoining needs a rebuild or `pg_rewind` (not run).
- Logical replication copied initial rows and DML, refused updates without a replica identity, did not replicate the identity sequence (subscriber `nextval` was 1) or DDL (missing-column error stalled the stream until fixed), and stalled on a key conflict until the local row was removed.

## 17. References

- Backup and restore overview: <https://www.postgresql.org/docs/current/backup.html>; SQL dump: <https://www.postgresql.org/docs/current/backup-dump.html>; `pg_dump`: <https://www.postgresql.org/docs/current/app-pgdump.html>; `pg_restore`: <https://www.postgresql.org/docs/current/app-pgrestore.html>; `pg_dumpall`: <https://www.postgresql.org/docs/current/app-pg-dumpall.html>
- Continuous archiving and PITR: <https://www.postgresql.org/docs/current/continuous-archiving.html>; recovery configuration: <https://www.postgresql.org/docs/current/runtime-config-wal.html#RUNTIME-CONFIG-WAL-RECOVERY-TARGET>; archive recovery settings: <https://www.postgresql.org/docs/current/runtime-config-wal.html#RUNTIME-CONFIG-WAL-ARCHIVE-RECOVERY>
- `pg_basebackup`: <https://www.postgresql.org/docs/current/app-pgbasebackup.html>; `pg_verifybackup`: <https://www.postgresql.org/docs/current/app-pgverifybackup.html>; backup manifest: <https://www.postgresql.org/docs/current/backup-manifest-format.html>
- Backup control functions (`pg_create_restore_point`, `pg_switch_wal`): <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-BACKUP>; `pg_stat_archiver`: <https://www.postgresql.org/docs/current/monitoring-stats.html>
- High availability, load balancing, replication: <https://www.postgresql.org/docs/current/high-availability.html>; log-shipping standby servers (streaming, slots, hot standby conflicts): <https://www.postgresql.org/docs/current/warm-standby.html>; hot standby: <https://www.postgresql.org/docs/current/hot-standby.html>
- Synchronous replication settings: <https://www.postgresql.org/docs/current/runtime-config-replication.html>
- `pg_rewind`: <https://www.postgresql.org/docs/current/app-pgrewind.html>
- Logical replication: <https://www.postgresql.org/docs/current/logical-replication.html>; restrictions: <https://www.postgresql.org/docs/current/logical-replication-restrictions.html>; `CREATE PUBLICATION`, `CREATE SUBSCRIPTION`: <https://www.postgresql.org/docs/current/sql-createpublication.html>, <https://www.postgresql.org/docs/current/sql-createsubscription.html>
