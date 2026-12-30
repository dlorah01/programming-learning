---
layout: default
title: "Lesson 44 — Architecture, Processes, Shared Buffers, WAL and Checkpoints"
---

# Lesson 44 — Architecture, Processes, Shared Buffers, WAL and Checkpoints

**Module 16 — PostgreSQL Internals and Operations** · Lesson 1 of 4
**Prerequisites:** [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN (ANALYZE, BUFFERS)`), [Lesson 38](38_transactions_acid.md) (durability, crash recovery), [Lesson 41](41_mvcc_internals.md) (hint bits, dirty pages), [Lesson 43](43_optimistic_pessimistic_patterns.md) (WAL of locking reads).
**Next:** Lesson 45 — Heap, Pages, TOAST, VACUUM, ANALYZE and Autovacuum (see [roadmap](00_roadmap.md)).

**Scope:** the **process model** (postmaster, one backend per connection, background processes); **shared memory** (`shared_buffers`, WAL buffers) and the OS cache; how a change travels from SQL to disk; the **write-ahead log** (LSN, segments, records, `pg_waldump`); **full-page images**; **checkpoints** (what they flush, what `pg_controldata` records, how to observe them); and how recovery uses them. **Storage layout, TOAST and vacuum** are Lesson 45; **replication and PITR** (which build on WAL) are Lesson 51; **connection pooling** is Lesson 50.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** (Debian/Ubuntu packages) on a throwaway cluster with its **default settings** (listed in section 3). A `postgres:17` Docker image may have **different defaults** (for example in how it is configured at build time), so run `SHOW` on yours. Scratch objects were in schema `k`, dropped afterwards. WAL byte counts, buffer counts and LSNs come from single runs on small tables and will differ on your machine; they are not benchmarks. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 41, what did the first `SELECT` after a commit change in the page, and what does that imply for the page?
2. In Lesson 43, how much WAL did a plain read of 1,000 rows write, and how much did `FOR UPDATE`?
3. In Lesson 38, what did recovery do after `kill -9`?
4. Predict: after you `COMMIT`, is the changed **data page** already on disk? (Answer in 5.)

## 1. The big picture

```text
client ──► postmaster ──forks──► backend process (one per connection)
                                      │
                       shared memory: shared_buffers (8 kB pages) + WAL buffers
                                      │
        ┌─────────────────────────────┼──────────────────────────────┐
   WAL files (pg_wal/)        data files (base/…)         OS page cache in between
        ▲                             ▲
   walwriter / backend flush   background writer + checkpointer write dirty pages
```

**[PG]** PostgreSQL uses a **process-per-connection** model. A backend reads and modifies pages **in shared buffers**, writes a description of each change to the **WAL**, and at `COMMIT` makes sure the WAL is on durable storage. The data pages themselves are written later, by background processes. If the server crashes, **redo** from the WAL reconstructs whatever had not reached the data files (Lesson 38).

## 2. Processes

Observed on the idle cluster (`ps` and `pg_stat_activity.backend_type`):

| Process (`ps` title) | `backend_type` | Role (documented) |
|---|---|---|
| `postgres -D …` | (postmaster) | listens for connections, forks children, restarts after a crash |
| `postgres: checkpointer` | `checkpointer` | performs checkpoints |
| `postgres: background writer` | `background writer` | writes some dirty buffers ahead of need |
| `postgres: walwriter` | `walwriter` | flushes WAL buffers periodically |
| `postgres: autovacuum launcher` | `autovacuum launcher` | starts autovacuum workers (Lesson 45) |
| `postgres: logical replication launcher` | `logical replication launcher` | logical replication workers (Lesson 51) |

All of these were children of the postmaster (their parent pid was the postmaster's).

**Backends:** with two extra `psql` sessions running `pg_sleep`, `ps` showed **two** additional processes titled `postgres: postgres meridian [local] SELECT`, and `pg_stat_activity` counted **3** `client backend` rows (those two plus my own). So each connection is a **process** with its own memory (caches, `work_mem` allocations, Lesson 35). That is why many idle connections cost memory and why pooling matters (Lesson 50).

## 3. Settings that shape this lesson (observed with `SHOW`)

| Setting | Value here | Note |
|---|---|---|
| `shared_buffers` | `128MB` | the main buffer cache |
| `block_size` | `8192` | page size |
| `wal_level` | `replica` | `minimal` / `replica` / `logical`: how much detail is logged (documented; Lesson 51) |
| `wal_segment_size` | `16MB` | size of each WAL file |
| `wal_buffers` | `4MB` | |
| `full_page_writes` | `on` | section 7 |
| `fsync` | `on` | never turn off on data you care about (documented) |
| `synchronous_commit` | `on` | Lesson 38 |
| `checkpoint_timeout` | `5min` | |
| `max_wal_size` / `min_wal_size` | `1GB` / `80MB` | soft limit that triggers checkpoints / recycling floor |
| `data_checksums` | `off` | page checksums (chosen at `initdb`; **[PG 18+]** on by default) |

## 4. Shared buffers: hits, reads, dirty pages

**Hit versus read.** A 20,000-row table of 256 pages was created and a `CHECKPOINT` run. Then, with `EXPLAIN (ANALYZE, BUFFERS)`:

- First `SELECT count(*)` (right after the checkpoint): `Buffers: shared hit=256 dirtied=207`.
- Second identical `SELECT count(*)`: `shared hit=256` and **no** `dirtied`.

All 256 pages were already in shared buffers (just written), so there were no `read`s. The `dirtied=207` is the hint-bit effect from Lesson 41: the first reader marked 207 pages dirty. That is a **read-only query causing writes**.

After I restarted the server (which empties `shared_buffers`), the same query on the now-278-page table showed `shared read=278 dirtied=75`, and the next run `shared hit=278`. **`read`** means "not in shared buffers; fetched from the OS (which may itself have cached it)", `hit` means "found in shared buffers". I cannot tell from this alone whether a `read` touched the disk or the OS cache.

**Looking inside with `pg_buffercache`** (extension, Lesson 46):

```sql
SELECT count(*) AS cached_pages,
       count(*) FILTER (WHERE isdirty) AS dirty
FROM pg_buffercache
WHERE reldatabase = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND relfilenode = pg_relation_filenode('k.t');
```

Results: right after `CHECKPOINT`: **256 cached, 0 dirty**. After `UPDATE k.t SET pad='y' WHERE id <= 5000`: **230 dirty** pages for that table. After another `CHECKPOINT`: **0 dirty**.

**Replacement [PG, documented, not tested]:** when a buffer is needed, PostgreSQL evicts one chosen by a clock-sweep policy using a usage count; large sequential scans use a small ring of buffers so they do not flush the cache. Do not size `shared_buffers` by folklore; measure (and remember the OS cache also holds pages, so data may be cached twice).

## 5. Write-ahead logging

**The rule:** a data page may be written to disk only **after** the WAL that describes its changes is durable; and a transaction is committed only after its commit record is durable (with `synchronous_commit = on`). Therefore, after `COMMIT`:

- the **WAL** is durable;
- the **changed data pages may still exist only in shared buffers** (dirty). That is fine: after a crash, redo recreates them. (This answers warm-up 4.)

**LSN and segments.** The log is one stream addressed by an **LSN** (log sequence number, a byte position). Observed: `pg_current_wal_lsn()` gave `0/74BC95A0`; `pg_walfile_name` of it gave `000000010000000000000074` (timeline `00000001`, log `00000000`, segment `00000074`); `pg_walfile_name_offset` gave offset 12,359,072 inside that 16 MB file. `pg_ls_waldir()` showed **18** segment files in `pg_wal` (recycled files are kept for reuse). LSN differences are byte counts (`pg_wal_lsn_diff`), which is how Lessons 33, 39 and 43 compared WAL volume.

**Records.** `pg_waldump` decodes WAL files (run as the server's OS user on the data directory). For the two updates in section 7 it printed, for example:

```text
rmgr: Heap  len (rec/tot): 65/3725  tx: 8405 lsn: 0/74BEF740 ... desc: HOT_UPDATE old_xmax: 8405, old_off: 1 ...
rmgr: Transaction  len 34/34  tx: 8405 ... desc: COMMIT 2026-11-25 13:53:53.18 -05
rmgr: Heap  len (rec/tot): 71/71  tx: 8406 ... desc: HOT_UPDATE ...
rmgr: Transaction  len 34/34  tx: 8406 ... desc: COMMIT ...
```

So each statement produced a **Heap** record and a **Transaction COMMIT** record; the heap update was a **HOT_UPDATE** (Lessons 33, 41). The transaction ids in the output are from my run.

**Who flushes the WAL?** Documented: a committing backend flushes up to its commit record; the **walwriter** also flushes periodically; if WAL buffers fill, backends write them (`pg_stat_wal.wal_buffers_full` counts that; it showed **8**, cumulative on this cluster). I did not test `synchronous_commit = off` here (Lesson 38).

## 6. `pg_stat_wal`

`SELECT wal_records, wal_fpi, wal_bytes, wal_buffers_full FROM pg_stat_wal` returned, as cumulative totals for this cluster: **153,237** records, **311** full-page images, **12,892,178** bytes, **8** buffer-full events. (Cluster-wide cumulative numbers, shown only to illustrate the columns.)

## 7. Full-page images

**Problem:** the OS may write an 8 kB page partially if the machine fails mid-write ("torn page"); redo of a small change cannot repair a half-written page. **[PG]** With `full_page_writes = on`, the **first change to a page after a checkpoint** logs a copy of the whole page (a **full-page image**, FPI); later changes to the same page log only the small change.

**Observed.** Table `k.fp` (100 rows), `CHECKPOINT`, then two updates of the same row:

| Update | WAL bytes (LSN difference) |
|---|---|
| first update after the checkpoint | **3,792** |
| second update (same page) | **112** |

`pg_waldump` agreed: the first `HOT_UPDATE` record was `len 65 / total 3725` (65 bytes of record plus a page image), the second `71/71`. (The 3,792 includes the commit record; the whole record is smaller than a full 8,192-byte page; my reading is that the page's unused gap is left out of the image, which I did not verify, and I did not test `wal_compression`.)

Consequence: right after each checkpoint, WAL volume rises because every touched page logs an image again. That is one reason **frequent checkpoints inflate WAL** (documented trade-off; I did not measure it at scale).

## 8. Checkpoints

**What a checkpoint does [PG]:** writes all dirty buffers present at its start to the data files, flushes them, then records in the WAL and in `pg_control` that **redo can start from the checkpoint's REDO location**. WAL older than that can be recycled (unless archiving or a replication slot needs it, Lesson 51).

**Triggers (documented):** `checkpoint_timeout` (5 min here), WAL growing toward `max_wal_size`, an explicit `CHECKPOINT`, a clean shutdown, and some commands (such as `CREATE DATABASE`). `checkpoint_completion_target` spreads the writes over the interval (not tested).

**Observed:**

- After `UPDATE k.t ...` the table had **230 dirty buffers**; after `CHECKPOINT`, **0** (section 4).
- In `pg_stat_bgwriter`, `checkpoints_req` rose by **1** for my manual `CHECKPOINT`. **[PG 17+]** checkpoint counters moved to `pg_stat_checkpointer` (`num_timed`, `num_requested`, `num_done`).
- `pg_controldata` (run as the server's OS user) showed `Database cluster state: in production`, a `Latest checkpoint location` of `0/74BC9528` and a `Latest checkpoint's REDO location` of `0/74BC94F0`, `TimeLineID: 1`, `wal_level setting: replica`, `Data page checksum version: 0`.
- A **clean restart** wrote a **shutdown checkpoint** in the log (`checkpoint starting: shutdown immediate`, `wrote 2 buffers`), and the next startup said `database system was shut down at …` and went straight to `ready to accept connections`: **no redo** was needed. Compare Lesson 38's `kill -9` test, which logged `automatic recovery in progress` and `redo starts`.
- Server log lines for ordinary checkpoints looked like `checkpoint complete: wrote 35 buffers (0.2%); 0 WAL file(s) added, 0 removed, 0 recycled; write=0.003 s, sync=0.005 s, …`. (`log_checkpoints` was on in my log; check yours.)

**Trade-off [documented]:** more frequent checkpoints shorten crash recovery (less WAL to redo) but cause more I/O and more full-page images; less frequent ones do the opposite. Tuning `max_wal_size` and `checkpoint_timeout` is workload-specific; use the log and statistics, not rules of thumb (Lesson 47 and 50).

## 9. Recovery in one paragraph

After a crash, startup reads `pg_control`, finds the last checkpoint's REDO location, and replays WAL records from there, applying each change whose target page has an older LSN (page LSN comparison; documented), until the end of WAL. Then the server accepts connections. Transactions without a commit record simply never become visible (Lesson 38, Lesson 41's commit status in `pg_xact`).

## 10. Meridian applications

- **Bulk loads** into `orders` produce WAL proportional to the data (Lesson 39's batching numbers were single runs): plan disk for `pg_wal`.
- **A cold start** (after restart) makes the first reports show `shared read` instead of `hit`: do not mistake that for a regression.
- **Many short-lived connections** from an application create many backends; pool them (Lesson 50).
- **Backups and replicas** read WAL; know where it lives and what retains it (Lesson 51).

## 11. Hands-on

**11.1** List the PostgreSQL processes with `ps` and compare with `pg_stat_activity.backend_type`.
**11.2** Open two extra sessions and see two backend processes appear.
**11.3** Run `EXPLAIN (ANALYZE, BUFFERS)` twice and compare `hit`, `read` and `dirtied`.
**11.4** Use `pg_buffercache` to count cached and dirty pages for a table before and after an `UPDATE` and a `CHECKPOINT`.
**11.5** Record `pg_current_wal_lsn()` before and after a statement and compute the WAL bytes.
**11.6** Find the WAL segment file for an LSN with `pg_walfile_name`.
**11.7** Repeat the full-page-image test (section 7) and decode it with `pg_waldump`.
**11.8** Read `pg_controldata` before and after a `CHECKPOINT`.
**11.9** Restart cleanly and read the shutdown checkpoint in the log.

## 12. Incorrect examples

```sql
-- 1. "COMMIT means the data file was written"
```
Only the WAL is guaranteed durable at commit (section 5).

```text
-- 2. fsync = off "to speed up loads" on a real database
```
A crash can corrupt the cluster (documented); WAL durability depends on it.

```sql
-- 3. Reading pg_buffercache numbers as "what is on disk"
```
It shows shared buffers only; the OS cache is separate.

```text
-- 4. kill -9 on the postmaster of a production server "to restart faster"
```
It forces crash recovery (Lesson 38) and risks stale lock files (I had to delete one in Lesson 38); use `pg_ctl` or the service manager.

```text
-- 5. Deleting files in pg_wal to free disk space
```
Never: WAL is needed for recovery and replicas; investigate retention (archiving, slots) instead (Lesson 51).

## 13. Common misconceptions

- "A `SELECT` never causes writes": it dirtied 207 pages (hint bits).
- "`shared read` means disk": it means not in `shared_buffers`.
- "A checkpoint is a backup": it only makes data files consistent up to a point.
- "More checkpoints are always safer": they do not make commits more durable; they add I/O and full-page images.
- "WAL is only for replication": it is the durability mechanism first.

## 14. Performance and security implications

- WAL volume is a main driver of I/O and replication traffic; compare with LSN differences.
- Large `shared_buffers` is not automatically better (double caching with the OS); measure.
- `pg_waldump`, `pg_controldata` and `pg_buffercache` expose raw data and internals; restrict them to administrators (Lesson 48). WAL contains the **data of your rows**, so protect WAL files, archives and backups like the database itself.
- `data_checksums` (off here) detects page corruption from storage; it is chosen when the cluster is created (documented), and from version 18 `initdb` turns it on unless you pass `--no-data-checksums`.

## 15. Connections

- Lesson 33 (WAL cost of indexes) · Lesson 35 (`BUFFERS`) · Lesson 38 (durability, crash recovery) · Lesson 39 (batching and WAL) · Lesson 41 (hint bits, commit status) · Lesson 43 (locking reads write WAL) · Lesson 45 (heap pages, vacuum, `fillfactor`) · Lesson 47 (tuning) · Lesson 50 (pooling, monitoring) · Lesson 51 (replication, PITR, WAL archiving).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name three background processes and one job of each.
- **B2.** What does it mean when `EXPLAIN (ANALYZE, BUFFERS)` shows `shared hit`?
- **B3.** What is an LSN?

**Predict the output**
- **P1.** After a `CHECKPOINT`, how many dirty buffers does `pg_buffercache` show for a table you have not touched since?
- **P2.** The first update of a page after a checkpoint and a second update of the same page: which logs more WAL, and why?
- **P3.** After `COMMIT`, a crash happens before the data page is written. Is the transaction lost?

**Query correction**
- **Q1.** `SELECT pg_current_wal_lsn() - pg_current_wal_lsn()` does not compute bytes as intended. Fix it with `pg_wal_lsn_diff`.
- **Q2.** A query counts dirty buffers across the whole instance, including other databases. Restrict it to the current database and one table.
- **Q3.** A tuning note says "set `shared_buffers` to 25% of RAM". Rewrite it as a testable procedure.

**Intermediate (lab)**
- **I1.** Reproduce the hit/read difference with a restart.
- **I2.** Reproduce the full-page image effect and decode it with `pg_waldump`.
- **I3.** Show that a clean restart needs no redo and a `kill -9` does (throwaway cluster only).

**Advanced**
- **A1.** Explain why frequent checkpoints can increase WAL volume even if the same data is changed.
- **A2.** Design an experiment to find how many WAL bytes a bulk load of 100,000 rows produces, with and without indexes.

**Debugging**
- **D1.** `pg_wal` grows without bound. List three things that can retain WAL and how you would check each.
- **D2.** A query is fast on the second run and slow on the first. Explain, and say how you would confirm.

**Interview**
- **V1.** Explain write-ahead logging and why commit does not write data pages.
- **V2.** What does a checkpoint do and what are the trade-offs of its frequency?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** Checkpointer (flushes dirty pages and records the redo point); background writer (writes some dirty buffers early); walwriter (flushes WAL); autovacuum launcher (starts vacuum workers).
**B2.** The page was already in shared buffers.
**B3.** A byte position in the WAL stream.
**P1.** 0 for an untouched, already-checkpointed table (observed pattern 0 after checkpoint).
**P2.** The first: it logs a full-page image (3,792 vs 112 bytes in my run).
**P3.** No: the commit record is durable; redo recreates the page.
**Q1.** `SELECT pg_wal_lsn_diff(:'after', :'before')` with the two LSNs captured with `\gset`.
**Q2.** Filter `reldatabase` by `pg_database.oid` of the current database and `relfilenode = pg_relation_filenode('schema.table')` (section 4).
**Q3.** Record a baseline workload and metrics, change `shared_buffers` in steps, repeat, compare hit ratios and latency; keep the OS cache in mind.
**I1.** Expect `read` after the restart and `hit` on the next run.
**I2.** Expect a large first record (an image) and a small second one.
**I3.** The clean restart logs a shutdown checkpoint and no redo; the crash logs automatic recovery (Lesson 38).
**A1.** After each checkpoint the first change to every page logs a full-page image again; more checkpoints mean more first-changes (documented reasoning; I did not measure it at scale).
**A2.** Capture `pg_current_wal_lsn()` before and after the load on two otherwise identical tables (no checkpoint in between if possible, or note one), repeat several times, report spread.
**D1.** An unarchived or failing `archive_command`, an inactive replication slot, a lagging standby; check `pg_replication_slots`, `pg_stat_archiver` and `pg_stat_replication` (Lesson 51; not run here).
**D2.** First run read pages into shared buffers/OS cache (`shared read`); second hit them; confirm with `BUFFERS`.
**V1.** Log the change and flush the log at commit; data pages are written later and can be rebuilt from the log; this converts random page writes into sequential log writes at commit time.
**V2.** Flushes dirty pages and sets a new redo start; frequent: shorter recovery, more I/O and more full-page images; infrequent: the opposite.

</details>

## 17. Interview preparation

**Q1. "Describe PostgreSQL's process model."** Postmaster, one backend per connection, background workers. *Evaluates:* architecture.
**Q2. "What is shared_buffers and how does it relate to the OS cache?"** PostgreSQL's page cache; the OS caches too. *Evaluates:* memory model.
**Q3. "What happens at COMMIT?"** WAL flushed; data pages written later. *Evaluates:* durability.
**Q4. "What is a full-page image?"** First change to a page after a checkpoint logs the whole page, protecting against torn pages. *Evaluates:* internals.
**Q5. "What does a checkpoint do?"** Flushes dirty pages, records the redo start. *Evaluates:* operations.
**Q6. "How do you measure WAL generated by a statement?"** LSN difference; `pg_stat_wal`; `pg_waldump`. *Evaluates:* practical skill.
**Q7. "Why can a SELECT write?"** Hint bits dirty pages (observed 207). *Evaluates:* MVCC link.

## 18. Practical challenge

On a **throwaway** cluster build a **WAL and checkpoint lab**:

1. Create a table with 100,000 rows, run `CHECKPOINT`, and record the LSN.
2. Update 1% of the rows; record WAL bytes and the number of full-page images from `pg_stat_wal` before and after.
3. Immediately update the same rows again; record the WAL bytes and explain the difference.
4. Use `pg_buffercache` to show the dirty buffer count before and after a `CHECKPOINT`.
5. Decode a short LSN range with `pg_waldump` and list the record types you see.
6. Stop the server cleanly, restart, and compare the log with a `kill -9` restart.
7. Write a note about what you would monitor on a production server (checkpoint frequency, WAL volume, dirty buffers).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the building blocks on small tables: process listing, backend processes per connection, buffer hit/read, `pg_buffercache` dirty counts, LSN and segment names, full-page image comparison with `pg_waldump`, `pg_controldata`, a manual checkpoint, a clean restart (the `kill -9` recovery was Lesson 38). **Not run:** the 100,000-row version of the lab, the `pg_stat_wal` before/after comparison, and the combined script. Expect: second update logs much less than the first (full-page images), dirty buffers go to 0 after `CHECKPOINT`, a clean restart logs a shutdown checkpoint and no redo. Your numbers will differ from mine.

</details>

## 19. Key takeaways

- Process per connection: two extra sessions meant two extra `postgres: … SELECT` processes; background processes observed: checkpointer, background writer, walwriter, autovacuum launcher, logical replication launcher.
- Shared buffers: `hit=256` twice; first scan `dirtied=207` (hint bits); after a restart `shared read=278` then `hit=278`.
- `pg_buffercache`: 256 cached/0 dirty → 230 dirty after an update → 0 after `CHECKPOINT`.
- WAL is addressed by LSN; `0/74BC95A0` was in segment `000000010000000000000074`; 16 MB segments.
- Commit durability = WAL durable; data pages follow later.
- First update after a checkpoint: **3,792** bytes of WAL; the second: **112**; `pg_waldump` showed the 3,725-byte total versus 71 (full-page image).
- A clean restart wrote a shutdown checkpoint and needed no redo.
- A manual `CHECKPOINT` increased `checkpoints_req` by 1 (PostgreSQL 16 view; moved in 17).

## 20. References

- Database internals overview (process model, shared memory): <https://www.postgresql.org/docs/current/runtime-config-resource.html>, <https://www.postgresql.org/docs/current/connect-estab.html>
- Reliability and the write-ahead log (WAL, checkpoints, full-page writes): <https://www.postgresql.org/docs/current/wal.html>, <https://www.postgresql.org/docs/current/wal-reliability.html>, <https://www.postgresql.org/docs/current/wal-configuration.html>
- WAL internals (LSN, segments): <https://www.postgresql.org/docs/current/wal-internals.html>
- `pg_waldump`: <https://www.postgresql.org/docs/current/pgwaldump.html>
- `pg_controldata`: <https://www.postgresql.org/docs/current/app-pgcontroldata.html>
- `pg_buffercache`: <https://www.postgresql.org/docs/current/pgbuffercache.html>
- Runtime settings for WAL and checkpoints: <https://www.postgresql.org/docs/current/runtime-config-wal.html>
- Monitoring statistics (`pg_stat_wal`, `pg_stat_bgwriter`, `pg_stat_checkpointer` in 17): <https://www.postgresql.org/docs/current/monitoring-stats.html>
- WAL functions (`pg_current_wal_lsn`, `pg_walfile_name`, `pg_wal_lsn_diff`): <https://www.postgresql.org/docs/current/functions-admin.html>
