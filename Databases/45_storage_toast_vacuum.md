---
layout: default
title: "Lesson 45 — Heap, Pages, TOAST, VACUUM, ANALYZE and Autovacuum"
---

# Lesson 45 — Heap, Pages, TOAST, VACUUM, ANALYZE and Autovacuum

**Module 16 — PostgreSQL Internals and Operations** · Lesson 2 of 4
**Prerequisites:** [Lesson 33](33_index_maintenance_bloat.md) (bloat, HOT), [Lesson 36](36_statistics_cardinality_estimation.md) (statistics, `ANALYZE`), [Lesson 41](41_mvcc_internals.md) (tuple headers, `pageinspect`, hint bits), [Lesson 43](43_optimistic_pessimistic_patterns.md) (dead tuples, pruning), [Lesson 44](44_postgres_architecture_wal.md) (pages in shared buffers, WAL).
**Next:** Lesson 46 — System Catalogs, Extensions, JSONB, Arrays and Full-Text Search (see [roadmap](00_roadmap.md)).

**Scope:** how a table is stored (**pages**, line pointers, tuple headers, **fillfactor**); how large values are stored (**TOAST**); what **VACUUM**, `VACUUM FULL`, `VACUUM FREEZE` and **ANALYZE** do; how **autovacuum** decides to run; and **transaction-id freezing**. Statistics usage by the planner is Lesson 36; replication and backups are Lesson 51; general tuning is Lesson 47.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on a throwaway cluster with default settings, in a scratch schema `k` that I dropped afterwards (Meridian tables were not touched). Page counts, byte counts and ids come from single runs on small synthetic tables; they will differ on your machine and are **not benchmarks**. Autovacuum was disabled on most test tables so it would not act behind my back; the one test of autovacuum itself is described in section 8. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 41, what happened to the old row version after an `UPDATE`, and what did `VACUUM` turn its line pointer into?
2. In Lesson 43, when are updates HOT, and what did HOT save in the 2,000-update test?
3. In Lesson 36, what does `ANALYZE` produce and who reads it?
4. Predict: after you delete half of a table's rows and run a plain `VACUUM`, does the file get smaller? (Answer in 6.)

## 1. Files and forks

**[PG, documented]** Each table and index is stored in files named by its **filenode** under `base/<database oid>/`, in 1 GB segments, with extra **forks** for the free space map (`_fsm`) and the visibility map (`_vm`). `pg_relation_filenode('k.vv')` shows the filenode (it changes when a table is rewritten, as seen in section 6). I did not inspect the files on disk beyond sizes from `pg_relation_size`.

## 2. The page

Heap files are arrays of **8 kB pages** (`block_size = 8192`). Observed with `page_header` on a table holding 5 small rows:

| Field | Value | Meaning |
|---|---|---|
| `lower` | 44 | end of the header and line-pointer array: 24-byte page header + 5 × 4-byte line pointers |
| `upper` | 7992 | start of the tuple data (tuples are stored from the end of the page backwards) |
| `special` | 8192 | = `pagesize`: heap pages have no special area (indexes do) |
| `pagesize` | 8192 | |

Free space is the gap between `lower` and `upper`. `heap_page_items` listed 5 tuples at offsets 8152, 8112, 8072, 8032, 7992, **each 34 bytes** with `t_hoff = 24`: a **24-byte tuple header** plus the data (4-byte `int` + a 6-byte `text` value, which includes a 1-byte header) = 34. So every row pays about 24 bytes of overhead plus a 4-byte line pointer (Lesson 41's `xmin`/`xmax`/`ctid` live in that header). Alignment padding can add more with other column orders (documented; I did not test).

A `ctid` is `(page, line pointer)` (Lesson 41), so rows are addressed through the line-pointer array: that indirection is what lets `VACUUM` reclaim a tuple's space while leaving a redirect or dead pointer behind (Lesson 41, section 7).

## 3. Fillfactor

`fillfactor` (default 100 for heap tables) limits how full `INSERT` fills a page, leaving room for updated versions on the **same page** (which HOT needs, Lesson 43).

Observed with 5,000 rows of `(int, 50-char text)`, each table with an index on `id`:

| Table | Pages | Rows on page 0 |
|---|---|---|
| `fillfactor` 100 | **52** | **97** |
| `fillfactor` 70 | **75** | **67** |

Then I updated the non-indexed `pad` column of **every** row once:

| Table | `n_tup_upd` | `n_tup_hot_upd` |
|---|---|---|
| `fillfactor` 100 | 5000 | **0** |
| `fillfactor` 70 | 5000 | **2250** |

With full pages there was no room on the page for the new versions, so none of those updates could be HOT; with 30% free space, **2,250 of 5,000** were. The price is a bigger table (75 pages versus 52). That is a **trade-off to measure on your own workload**, not a recommendation of 70 (Lesson 43 showed one hot row; this one shows many rows).

## 4. TOAST

**The problem:** a row must fit in a page. **[PG]** Values wider than about **2 kB** (the row's total is checked against that threshold, documented) are **compressed** and/or moved **out of line** into a separate **TOAST table** (`pg_toast.pg_toast_<oid>`), in chunks. The main row keeps a small pointer.

**Column storage strategies** (`attstorage` in `pg_attribute`): `p` plain (never toasted), `x` extended (compress, then move out of line), `e` external (out of line, no compression), `m` main (compress, avoid out of line). Observed: `text` columns were `x` by default; after `ALTER TABLE ... ALTER COLUMN ext SET STORAGE EXTERNAL` it showed `e`.

**Observed** (one row, four text columns):

| Column | Content | `length` | `pg_column_size` |
|---|---|---|---|
| `small` | `'abc'` | 3 | **4** |
| `comp` | `repeat('a', 100000)` | 100,000 | **1,156** (compressed, stayed in the row) |
| `rnd` | 5,000 concatenated `md5` strings | 160,000 | **160,000** (not compressed here; stored out of line) |
| `ext` | `repeat('a', 100000)`, storage `EXTERNAL` | 100,000 | **100,000** (uncompressed, out of line) |

The heap was **1 page (8,192 bytes)** while the TOAST table was **270,336 bytes**; its `chunk_id` column showed **2** distinct toasted values in **132 chunks** (`rnd` and `ext`). The two columns that went out of line are exactly the ones whose stored size stayed large.

**Update behaviour:**

- `UPDATE k.ts SET small = 'abcd'` left the TOAST table's rows unchanged (same minimum `chunk_id`, same 132 chunks): the toasted values were not rewritten.
- Updating the toasted column `rnd` produced **new chunk ids** (and still 132 visible chunks): a new copy of the value was written; the old chunks are dead until vacuum (the TOAST table is vacuumed with its parent).

**Read behaviour.** A 300-row table with a 6,400-byte incompressible column: 2 heap pages and **300 TOAST pages**.

| Query | `Buffers: shared hit` |
|---|---|
| `SELECT id, small FROM ts3` | **2** |
| `SELECT id, length(big) FROM ts3` | **919** |
| `SELECT md5(big) FROM ts3` | **902** |

So a query that does not touch the big column never reads the TOAST table, while one that uses `big` reads hundreds of extra buffers. (I did not explain the small difference between 919 and 902.) **Practical rules:** avoid `SELECT *` on tables with big values; keep frequently updated small columns apart from big ones; remember that a TOAST table has its own bloat (Lesson 33).

The threshold can be changed per table with a storage parameter (documented as `toast_tuple_target`; it is **not** a server setting, and `SHOW toast_tuple_target` failed here; I did not test the parameter).

## 5. What VACUUM does

Plain **`VACUUM`** (documented, with the effects I observed):

1. Scans for dead tuples that no snapshot can still see (Lesson 39, 41).
2. Removes their index entries, then marks the heap space reusable and updates the free space map and visibility map.
3. May **truncate** empty pages at the **end** of the file (section 6).
4. Optionally freezes old transaction ids (section 10).
5. Does **not** block normal reads and writes (it takes a weaker lock than `VACUUM FULL`; documented).

Sample `VACUUM (VERBOSE)` after updating 2,000 of 10,000 rows (primary key index present):

```text
pages: 0 removed, 54 remain, 54 scanned (100.00% of total)
tuples: 2000 removed, 10000 remain, 0 are dead but not yet removable
index scan needed: 9 pages from table (16.67% of total) had 2000 dead item identifiers removed
index "vi_pkey": pages: 36 in total, 0 newly deleted, 0 currently deleted, 0 reusable
WAL usage: 86 records, 1 full page images, 30575 bytes
```

So vacuum also writes WAL (one full-page image here, Lesson 44), and the report shows both the heap work (`2000 removed`) and the index cleanup (one index scan).

## 6. VACUUM does not usually shrink files; FULL does

Table `k.vv`: 20,000 rows of `(int, 100-char text)`, **345 pages**.

| Step | Pages |
|---|---|
| after `DELETE` of ids ≤ 10,000 (first half) | 345 |
| after plain `VACUUM` | **345** (space reusable inside, file not smaller) |
| after `DELETE` of ids > 15,000 (the last pages) and `VACUUM` | **259** (empty pages at the end were truncated) |
| after `VACUUM FULL` | **87**, and the filenode **changed** (205,389 → 205,396) |

(The warm-up answer: no, not by itself.) Lesson 41 reported 180 pages before and after a plain vacuum; this lesson adds the **exception**: plain `VACUUM` can return **empty pages at the end of the file**. `VACUUM FULL` **rewrites** the table into a new file (documented: it holds an `ACCESS EXCLUSIVE` lock for the duration, so it blocks reads and writes; I did not test that here) and also rewrites indexes.

**Reuse:** `pgstattuple` on a 10,000-row, 173-page table after deleting every other row: **5,000 live, 5,000 dead** tuples (**45.5% dead**, **0.9% free**). After `VACUUM`: **0 dead, 48.9% free**, still 173 pages. Inserting 5,000 new rows afterwards left it at **173 pages**: the freed space was reused. (`pgstattuple` is an extension, Lesson 46; it reads the whole table, so use it on small or non-production objects.)

## 7. ANALYZE

`ANALYZE` samples the table and stores statistics in `pg_statistic` (visible through `pg_stats`) and `reltuples`/`relpages` in `pg_class` (Lesson 36).

Observed on a new 50,000-row table with autovacuum disabled: before `ANALYZE`, `pg_class` showed `reltuples = -1`, `relpages = 0` (no estimate yet) and **0** rows in `pg_stats`; after `ANALYZE`: `reltuples = 50000`, `relpages = 222`, and `pg_stats` listed `n_distinct = 10` for `g` (`g % 10`) and `-1` for `id` (all distinct). `pg_stat_user_tables.last_analyze` was set. Plans on a never-analyzed table use default guesses (Lesson 36). Run `ANALYZE` after bulk loads or big changes, and when autovacuum has not yet done it.

## 8. Autovacuum

The **autovacuum launcher** starts **workers** that vacuum and analyze tables. **Documented thresholds:**

```text
vacuum when   dead tuples > autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor × reltuples
analyze when  changed tuples > autovacuum_analyze_threshold + autovacuum_analyze_scale_factor × reltuples
```

Defaults here (observed with `SHOW`): `autovacuum = on`, `autovacuum_naptime = 1min`, vacuum threshold **50**, vacuum scale factor **0.2**, analyze threshold **50**, analyze scale factor **0.1**, `autovacuum_max_workers = 3`.

So a 10,000-row table needs about 50 + 0.2 × 10,000 = **2,050** dead tuples by default; a 100 million-row table needs about **20 million**. Large tables therefore wait a long time, which is why big, hot tables get **per-table overrides**.

**Observed trigger test:** a 10,000-row table with the storage parameters `autovacuum_vacuum_threshold = 50`, `autovacuum_vacuum_scale_factor = 0.01` (so a trigger near 150 dead tuples) and the analogous analyze settings. I updated 3,000 rows (3,000 dead tuples) and checked. Right after the update, `n_dead_tup = 3000`, `autovacuum_count = 0`. About a minute and a half later `pg_stat_user_tables` showed **`autovacuum_count = 1`, `autoanalyze_count = 1`, `n_dead_tup = 0`**, and both `last_autovacuum` and `last_autoanalyze` were set. (I checked at two moments, so I know it fired within that window, not exactly when.) The autovacuum run left no line in the server log (documented: short autovacuum runs are not logged by default).

Not tested: cost-based throttling (`autovacuum_vacuum_cost_delay` and relatives, documented), what happens when a long transaction holds back cleanup in autovacuum (Lesson 39 showed it for a manual vacuum), and `autovacuum_naptime` tuning.

**Per-table override:** `ALTER TABLE t SET (autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_threshold = 1000);`. `pg_class.reloptions` showed the settings I had applied.

## 9. Monitoring

```sql
SELECT relname, n_live_tup, n_dead_tup, n_tup_upd, n_tup_hot_upd,
       last_vacuum, last_autovacuum, last_analyze, last_autoanalyze,
       vacuum_count, autovacuum_count
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC LIMIT 20;
```

All columns above appeared in my tests (the combined query itself is not run as written). Watch for: rising `n_dead_tup` without recent vacuums (blocked by an old snapshot, Lesson 39, or thresholds too high), table size growth (`pg_total_relation_size`), and `pgstattuple` or `pg_stat_user_tables` trends. Statistics are estimates and are reset by `pg_stat_reset()` (Lesson 33).

## 10. Freezing and wraparound

Transaction ids are 32-bit numbers compared **modulo 2³²**; a row version whose `xmin` is too old would appear to be in the future. **Freezing** marks old versions as visible to everyone so their ids can be reused. **[PG, documented]**: autovacuum starts an anti-wraparound vacuum when a table's `age(relfrozenxid)` exceeds `autovacuum_freeze_max_age` (**200,000,000** here, observed with `SHOW`); `vacuum_freeze_min_age` is **50,000,000**.

Observed on tiny tables:

- A new table had `age(relfrozenxid) = 2`; after `VACUUM (FREEZE)` it was **0**.
- `age(datfrozenxid)` for `meridian` was **7,732** (this throwaway cluster has consumed few transaction ids).
- On page 0 of the frozen table, **226** tuples had the "frozen" infomask bits set (`t_infomask & 768 = 768`; the page holds only part of the 1,000 rows).

I did **not** test an anti-wraparound scenario or the emergency behaviour near the limit (documented as the server refusing new transaction ids to avoid corruption); monitor `age(datfrozenxid)` and `age(relfrozenxid)` on real systems and never disable autovacuum globally.

## 11. Meridian applications

- **`orders` (200,000 rows):** default thresholds mean about **40,050** dead tuples before autovacuum (50 + 0.2 × 200,000); for a hot table consider a lower scale factor.
- **`order_items` and big text columns:** keep large text/JSON out of frequently scanned tables or fetch them only when needed (TOAST reads).
- **Bulk loads:** run `ANALYZE` afterwards (Lesson 36).
- **Archive jobs** that delete old orders (Lesson 39) leave dead tuples; vacuum reuses the space but does not shrink the file unless the tail is empty.
- **After `VACUUM FULL`/rewrites**, statistics and plans may change (Lessons 35, 36).

## 12. Hands-on

**12.1** Inspect a page with `page_header` and `heap_page_items` and verify `lower`.
**12.2** Compare pages, rows per page and HOT counts for fillfactor 100 and 70.
**12.3** Create a table with compressible, incompressible and `EXTERNAL` columns; compare `pg_column_size` and the TOAST table's size.
**12.4** Show that updating a non-toasted column leaves TOAST chunks unchanged.
**12.5** Compare `Buffers` for a narrow and a wide `SELECT`.
**12.6** Delete rows, `VACUUM`, and watch page counts for a head delete and a tail delete; then `VACUUM FULL`.
**12.7** Use `pgstattuple` before and after a vacuum.
**12.8** Compare `reltuples`/`pg_stats` before and after `ANALYZE`.
**12.9** Set per-table autovacuum parameters and observe an autovacuum run.
**12.10** Read `age(relfrozenxid)` before and after `VACUUM (FREEZE)`.

## 13. Incorrect examples

```sql
-- 1. VACUUM FULL as routine maintenance on a busy table
VACUUM FULL orders;
```
Rewrites the table under an exclusive lock (documented); use plain vacuum and fix the cause of bloat.

```sql
-- 2. SELECT * on a table with large documents
SELECT * FROM documents WHERE id = 5;
```
Fetches the big value from TOAST when you wanted only the title (section 4).

```text
-- 3. Disabling autovacuum "because it uses I/O"
autovacuum = off
```
Dead tuples, stale statistics and wraparound risk follow (section 10).

```sql
-- 4. Expecting DELETE + VACUUM to give disk space back
DELETE FROM big WHERE created < '2024-01-01'; VACUUM big;
```
Space is reusable, not returned, unless the deleted rows were at the end (section 6).

```sql
-- 5. Default autovacuum settings on a 100-million-row hot table
```
About 20 million dead tuples before it runs (section 8); set per-table parameters.

## 14. Common misconceptions

- "VACUUM compacts the table": it frees space for reuse; `VACUUM FULL` compacts.
- "TOAST is only for huge values": values over about 2 kB are candidates; compression may keep them inline (1,156 bytes for a 100,000-character string).
- "Updating any column rewrites the big value": not the toasted one if it is unchanged (section 4).
- "ANALYZE is part of VACUUM": they are separate (`VACUUM ANALYZE` does both).
- "Autovacuum fires immediately": it checks about once per `autovacuum_naptime` and only past the threshold.

## 15. Performance and security implications

- Fillfactor trades table size for HOT updates; both costs were visible (75 versus 52 pages; 2,250 versus 0 HOT).
- A TOASTed column read costs extra I/O; a narrow `SELECT` list is a performance and a privacy habit.
- `pgstattuple` and `pageinspect` expose raw data; restrict them (Lesson 48). Deleted values remain in dead tuples and TOAST chunks until vacuum, and in backups (Lesson 51).
- `VACUUM FULL` and long vacuums can stall other work; schedule and monitor them.

## 16. Connections

- Lesson 33 (bloat, HOT, `pg_stat_reset`) · Lesson 34/35 (visibility map and index-only scans) · Lesson 36 (statistics) · Lesson 39 (long snapshots, archival deletes) · Lesson 41 (tuple header, hint bits) · Lesson 43 (HOT, pruning) · Lesson 44 (WAL, full-page images) · Lesson 46 (`pgstattuple`, extensions) · Lesson 47 (tuning) · Lesson 50 (monitoring) · Lesson 51 (backups, replication, retention) · Lesson 52 (maintenance windows).

## 17. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What is stored in a page's header and line-pointer array?
- **B2.** What is TOAST for?
- **B3.** What is the difference between `VACUUM` and `VACUUM FULL`?

**Predict the output**
- **P1.** A table has `fillfactor = 70`. Compared with 100, do you expect more or fewer pages, and more or fewer HOT updates?
- **P2.** A 5-row table: what is `lower` if the page header is 24 bytes and a line pointer is 4 bytes?
- **P3.** You delete the first half of a table and run `VACUUM`. Pages before and after?

**Query correction**
- **Q1.** `SELECT * FROM documents` is slow; the application uses only `id` and `title`. Fix it.
- **Q2.** A hot 50-million-row table is rarely autovacuumed. Write the `ALTER TABLE` to vacuum it at about 1% dead tuples.
- **Q3.** A report is slow right after a bulk load. What do you run and why?

**Intermediate (lab)**
- **I1.** Reproduce the fillfactor 100/70 experiment with 1,000 updates and report your page counts and `n_tup_hot_upd`.
- **I2.** Reproduce the TOAST experiment and report chunk counts.
- **I3.** Trigger autovacuum on a small table with per-table parameters and confirm it ran.

**Advanced**
- **A1.** Design a maintenance plan for a table with a large `jsonb` column that is rarely updated and a small `status` column that is updated constantly.
- **A2.** Explain how an old snapshot interacts with autovacuum, and design a check that finds the cause when `n_dead_tup` keeps growing.

**Debugging**
- **D1.** A table is 80% free space after a big delete, but the file is the same size. Is that a bug? What are your options?
- **D2.** Queries on a new table choose bad plans for an hour. Why and what do you do?

**Interview**
- **V1.** What is TOAST and when does it matter?
- **V2.** What does autovacuum do, and how do you tune it for a large table?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** The 24-byte page header (including `lower`/`upper`/`special`) followed by 4-byte line pointers to the tuples.
**B2.** Storing values too large for a page, compressed and/or out of line.
**B3.** Plain `VACUUM` reclaims space for reuse without an exclusive lock and may truncate the tail; `VACUUM FULL` rewrites the table into a new file under an exclusive lock.
**P1.** More pages (75 vs 52 observed) and more HOT updates (2,250 vs 0).
**P2.** 24 + 5 × 4 = 44 (observed).
**P3.** 345 before and 345 after (observed); space is reused, not returned.
**Q1.** `SELECT id, title FROM documents` (avoid reading the toasted column).
**Q2.** `ALTER TABLE t SET (autovacuum_vacuum_scale_factor = 0.01);` (and maybe a threshold).
**Q3.** `ANALYZE` the table (autovacuum may not have run yet; observed `reltuples = -1` before).
**I1.** Expect fewer HOT updates at 100 and more at 70; numbers will differ.
**I2.** Expect `comp` small and inline, `ext`/`rnd` out of line with chunks.
**I3.** Confirm `autovacuum_count` increased within a couple of minutes (default naptime 1 min).
**A1.** Keep `jsonb` reads out of hot queries, set `fillfactor` below 100 and per-table autovacuum scale factors for the table, keep `status` indexed only if needed, vacuum and analyze regularly (design reasoning; not run).
**A2.** A held snapshot prevents removal (Lesson 39); look for the oldest `xact_start`/`backend_xmin` in `pg_stat_activity`, replication slots and prepared transactions (the last two are documented, not tested).
**D1.** Not a bug: plain vacuum made the space reusable; options are to let new rows reuse it, `VACUUM FULL` (blocking), or an online rewrite tool; the file only shrinks automatically when the tail is empty (observed 345 → 259).
**D2.** No statistics yet (`reltuples = -1`, empty `pg_stats`); run `ANALYZE`.
**V1.** Out-of-line storage for large values; matters for wide `SELECT *`, updates of big columns, and TOAST bloat.
**V2.** Vacuum dead tuples and analyze statistics when thresholds are crossed; large tables need lower scale factors per table.

</details>

## 18. Interview preparation

**Q1. "What is in an 8 kB heap page?"** Header, line pointers, free space, tuples (header 24 bytes). *Evaluates:* storage basics.
**Q2. "What does fillfactor do?"** Reserves page space for HOT updates (observed 2,250 vs 0 HOT). *Evaluates:* trade-offs.
**Q3. "How does TOAST work?"** Compress, then out-of-line chunks; detoasted on use. *Evaluates:* internals.
**Q4. "Does VACUUM shrink a table?"** Usually not, except empty tail pages (observed); FULL rewrites. *Evaluates:* precision.
**Q5. "When does autovacuum run?"** Threshold + scale factor × rows; per-table overrides. *Evaluates:* operations.
**Q6. "What is wraparound?"** 32-bit ids; freezing; `autovacuum_freeze_max_age`. *Evaluates:* risk awareness.
**Q7. "What does ANALYZE do?"** Updates statistics used by the planner. *Evaluates:* link to Lesson 36.

## 19. Practical challenge

On a scratch schema, build a **table health report**:

1. A table `events(id, kind, payload text, created_at)` with 100,000 rows, where `payload` is mostly short but 1% of rows hold 20 kB of incompressible text.
2. Report page counts for the heap and the TOAST table, and the number of toasted values.
3. Update 30,000 rows' `kind` (non-indexed) and report `n_tup_hot_upd` for `fillfactor` 100 and 70.
4. Delete the oldest 50,000 rows, run `VACUUM`, then report pages, dead tuple percent (`pgstattuple`) and free percent.
5. Set per-table autovacuum parameters so that it triggers at about 1% dead tuples, update rows, and show `autovacuum_count` increasing.
6. A short note stating what you would monitor in production and which of your results would not carry over (for example your data distribution).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately on small tables: page header and tuple sizes, fillfactor effects, TOAST column sizes and chunks, update behaviour of toasted columns, `VACUUM` versus `VACUUM FULL` page counts, `pgstattuple` before/after, `ANALYZE` effects, a per-table autovacuum trigger, `VACUUM (FREEZE)` ages. **Not run:** the 100,000-row `events` schema, the 1% large-payload mix, and the combined report. A good answer prints each metric with the query that produced it, shows the HOT difference between the two fillfactors, explains why the delete of the oldest rows frees space for reuse but may not shrink the file, and states that all numbers depend on your row sizes and data. Expect your values to differ from mine.

</details>

## 20. Key takeaways

- Heap page: 24-byte header, 4-byte line pointers (`lower = 44` for 5 rows), tuples from the end; each row had a 24-byte header (34 bytes for a tiny row).
- Fillfactor 70 gave 75 pages versus 52 but 2,250 HOT updates versus 0 on 5,000 updates.
- TOAST: 100,000 characters of `a` compressed to 1,156 bytes inline; incompressible and `EXTERNAL` values went out of line (132 chunks, 270,336 bytes); narrow `SELECT` read 2 buffers, wide ones 900+.
- Updating other columns left TOAST chunks alone; updating a toasted column wrote new chunks.
- Plain `VACUUM`: 345 → 345 pages after a head delete, 345 → 259 after a tail delete; `VACUUM FULL`: 87 pages and a new filenode. `pgstattuple`: dead 45.5% → 0, free 0.9% → 48.9%; reinserting 5,000 rows stayed at 173 pages.
- `ANALYZE`: `reltuples` −1 → 50,000; `pg_stats` 0 rows → populated.
- Autovacuum threshold = threshold + scale × rows (default 50 + 0.2 × rows); the per-table trigger test fired once (`autovacuum_count = 1`).
- `VACUUM (FREEZE)` took `age(relfrozenxid)` from 2 to 0; the freeze limit setting is 200,000,000.

## 21. References

- Database physical storage, page layout, TOAST, free space and visibility maps: <https://www.postgresql.org/docs/current/storage.html>, <https://www.postgresql.org/docs/current/storage-page-layout.html>, <https://www.postgresql.org/docs/current/storage-toast.html>, <https://www.postgresql.org/docs/current/storage-fsm.html>, <https://www.postgresql.org/docs/current/storage-vm.html>
- `VACUUM` and `ANALYZE`: <https://www.postgresql.org/docs/current/sql-vacuum.html>, <https://www.postgresql.org/docs/current/sql-analyze.html>
- Routine vacuuming, autovacuum daemon, wraparound: <https://www.postgresql.org/docs/current/routine-vacuuming.html>
- Autovacuum settings: <https://www.postgresql.org/docs/current/runtime-config-autovacuum.html>
- Table storage parameters (`fillfactor`, `toast_tuple_target`, autovacuum options): <https://www.postgresql.org/docs/current/sql-createtable.html#SQL-CREATETABLE-STORAGE-PARAMETERS>
- `pageinspect` and `pgstattuple`: <https://www.postgresql.org/docs/current/pageinspect.html>, <https://www.postgresql.org/docs/current/pgstattuple.html>
- Monitoring statistics (`pg_stat_user_tables`): <https://www.postgresql.org/docs/current/monitoring-stats.html>
