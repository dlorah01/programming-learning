---
layout: default
title: "Lesson 33 — Selectivity, Statistics, Bloat, Write Amplification and When Indexes Hurt"
---

# Lesson 33 — Selectivity, Statistics, Bloat, Write Amplification and When Indexes Hurt

**Module 12 — Indexing** · Lesson 4 of 4 (module closes here)
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (scan types, buffers), [Lesson 31](31_composite_partial_expression_indexes.md) (composite/partial indexes, `CONCURRENTLY`), [Lesson 32](32_gin_gist_brin_hash.md) (index types and sizes), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (rewrite detection, `CONCURRENTLY`), [Lesson 23](23_constraints_keys_referential_actions.md) (unindexed FKs).
**Next:** Lesson 34 — Parsing, Rewriting, Planning and Execution (see [roadmap](00_roadmap.md)).

**Scope:** how the planner uses **selectivity** and **statistics** to accept or reject an index, the effect of **correlation**, what happens to indexes under `UPDATE`/`DELETE` (**bloat**, **HOT** updates, `VACUUM`, `REINDEX`), the **write cost** of every extra index (WAL volume), finding **unused, duplicate and invalid** indexes, and a checklist for when indexes hurt. Statistics internals are Lesson 36; `VACUUM`, heap pages and HOT in depth are Lessons 43 and 45; WAL is Lesson 44.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, **[Extension]** (`pgstattuple`).

**About the outputs:** every number below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards, on synthetic 200,000-row tables (deterministic; real data is messier). Plans use buffer counts and sizes, no timings. Each experiment is **one run**; the direction of an effect is reliable, exact magnitudes are not. Autovacuum was left on globally; where I turned it off for a table, I say so. `max_parallel_workers_per_gather = 0`.

---

## 0. Retrieval warm-up

1. In Lesson 30, why did `v < 3000` (6,000 scattered rows) use a bitmap scan and not a plain index scan?
2. In Lesson 31, what happened to the index size when `INCLUDE (total)` was added?
3. In Lesson 24, how did you tell whether `ALTER TABLE` rewrote a table?
4. Predict: after you `UPDATE` an **indexed** column of every row, does the index grow? Does `VACUUM` shrink the file? (Answers in 4.)

## 1. Selectivity and the planner

**Selectivity** is the fraction of rows a predicate matches. The planner estimates it from statistics (`pg_stats`) and compares the estimated cost of each access path (Lessons 30, 35, 36).

`t.st` has three values: `'b'` 100,000 rows, `'a'` 98,000, `'rare'` 2,000. `pg_stats` after `ANALYZE` showed `most_common_vals = {b,a,rare}` with frequencies `{0.498, 0.493, 0.009}` (the sampled estimate for `'rare'` was 0.9%, true value 1%).

- `st = 'rare'` (2,000 rows): Bitmap Index Scan, 2,000 heap blocks.
- `st = 'a'` (98,000 rows): **also** a Bitmap Heap Scan, with 2,062 heap blocks. Because `'a'` rows are spread over every page (alternate ids), the index saves almost no heap reads here; I did not measure the total buffers for this one, so I cannot say whether a seq scan would have been cheaper.
- A boolean `flag` true for 50% of 200,000 rows: **Seq Scan** (observed), index ignored.

Rule: an index pays off when it lets you **skip most pages**; what matters is not the column's cardinality alone but how the matching rows lie in the heap.

### 1.1 Correlation

`pg_stats.correlation` measures how closely column order matches physical order (1 = sorted, 0 = random). Same row count (about 6,000 of 200,000), different layout:

| Predicate | Correlation | Plan | Buffers |
|---|---|---|---|
| `scat < 6000` | 0.001 | Bitmap Heap Scan | 2,081 (2,062 heap blocks + 19 index) |
| `seqv < 6000` | 1.000 | **Index Scan** | **81** (62 + 19) |

Physical order is the difference between touching every heap page and touching about 60 of them. This is why BRIN works only for correlated columns (Lesson 32) and why `CLUSTER`-style layouts can matter (Lesson 45).

### 1.2 Stale statistics

After `UPDATE t SET st = 'rare' WHERE id <= 100000` (without `ANALYZE` in the same session):

```
Bitmap Heap Scan on t  (rows=2831)  (actual rows=101000)      -- estimate from old stats
-- after ANALYZE t:
Index Scan using t_st on t  (rows=102013)  (actual rows=101000)
```

The estimate was **36× too low** before `ANALYZE`, and the plan changed after it (my reading, not separately verified: the rare rows now occupy the first half of the table, so correlation is high and an index scan wins). Autovacuum runs `ANALYZE` automatically when enough rows change (documented; Lessons 36, 45), but a bulk load or update followed immediately by a query can hit stale estimates. After large changes, run `ANALYZE` yourself.

## 2. What updates do to indexes

**[PG]** MVCC (Lesson 41) never overwrites a row: an `UPDATE` creates a **new row version**. Each version needs an entry in **every index on the table**, unless the update is **HOT** (heap-only tuple): it changes no indexed column **and** the new version fits on the same heap page, so no index entry is added (documented; details Lesson 45).

### 2.1 Observed: update an indexed column

Table of 200,000 rows with PK index and an index on `grp` (autovacuum disabled for this table so I could watch sizes; `UPDATE t SET grp = grp + 1` on every row):

| | heap | `t_pkey` | `t_grp` |
|---|---|---|---|
| after load + `VACUUM` | 15,728,640 | 4,513,792 | 1,384,448 |
| after the update | 30,629,888 | 9,003,008 | 4,128,768 |
| after `VACUUM` | 30,629,888 | 9,003,008 | 4,128,768 |
| after a **second** full update + `VACUUM` | 30,629,888 | 9,003,008 | 4,128,768 |

`pg_stat_user_tables`: 200,000 updates, **0 HOT**, 200,000 dead tuples. Observations:

- Everything roughly **doubled** (and `t_grp` tripled), including the PK index, though the key never changed: every new row version needed its own entries.
- Plain `VACUUM` **did not shrink** any file. It marks dead space reusable; the second update reused it, and sizes stayed the same. (Returning space to the operating system is a different operation such as `VACUUM FULL`, not tested here; Lesson 45.)
- Index quality degraded: `pgstatindex` (extension `pgstattuple`) reported **average leaf density 37.6%** and fragmentation 66.4 for `t_grp`.
- `REINDEX INDEX CONCURRENTLY t_grp` (PG 12+) rebuilt it to **1,384,448 bytes** (density 91.5%) without blocking writes, in line with Lesson 24 (it cannot run in a transaction block; a failure can leave an invalid index, Section 4.3).

**That is bloat:** space held by dead or sparse entries. It costs memory (more pages cached), scan time and disk, and it is why heavily updated indexed columns deserve scrutiny.

### 2.2 Observed: HOT is not guaranteed

I then updated a **non-indexed** column (`n = n + 1`) of every row in a freshly loaded table with `fillfactor = 100`:

- `n_tup_upd = 200,000`, `n_tup_hot_upd = 0`.
- `h_pkey` grew from 4,513,792 to 9,003,008 and `h_grp` from 1,384,448 to 4,128,768, exactly as when an indexed column changed.

Why: HOT needs **free space on the same page**, and a table loaded to 100% has none. With `fillfactor = 70` (a copy of the table, same update): `n_tup_hot_upd = 85,344` of 200,000 (about 43%). Fillfactor leaves room, but once that room is used the rest still needed index entries. I did not test page pruning or the interaction with autovacuum timing; treat the percentage as one run. For tables with frequent updates on non-indexed columns, a lower `fillfactor` (for example 70–90) is a standard lever, to be tested.

## 3. Write amplification

Every `INSERT` adds one entry to **each** index, logged in WAL (Lesson 44). Two tables with identical columns (`id bigint, a int, b int, c int, d text`), 100,000 rows inserted in one statement:

| Table | Indexes | WAL bytes generated | Heap size | Index size |
|---|---|---|---|---|
| `w0` | none | 11,232,944 | 8,445,952 | n/a |
| `w4` | 4 (one per column a, b, c, d) | **46,237,560** | 8,445,952 | 12,312,576 |

WAL grew about **4.1×** and the indexes were 1.5× the heap. Caveats: one run, measured with `pg_wal_lsn_diff`, WAL also includes full-page images that depend on checkpoint timing; I ran `CHECKPOINT` before the first insert but not between inserts. The point stands: **write cost scales with the number of indexes**. Replication traffic and recovery time scale with WAL too.

Other write costs I did not measure: slower `UPDATE`/`DELETE`, more `VACUUM` work, and GIN's pending-list merge (Lesson 32).

## 4. Finding indexes that don't pay their way

### 4.1 Usage statistics

```sql
SELECT relname, indexrelname, idx_scan, last_idx_scan, pg_relation_size(indexrelid) AS bytes
FROM pg_stat_user_indexes ORDER BY idx_scan, bytes DESC;
```

`last_idx_scan` is **PG 16+**. Observed after `pg_stat_reset()` and three queries (a lookup on `grp`, one on `scat`, one on the PK): `t_grp` 1, `t_pkey` 1, `t_scat` 2, `t_unused` 0 (an 11 MB index on `pad`). Notes:

- Statistics are **flushed asynchronously**: in my first attempt every counter was still 0 in the same session; after `pg_sleep(2)` they appeared. Don't conclude "unused" from a fresh session.
- `t_scat` showed 2 scans for my one query on it; I did not investigate why (the planner can probe indexes while estimating). Treat `idx_scan` as approximate evidence, not an exact count.
- Judge over a **full business cycle** (month-end reports!), on **every replica** that serves reads (statistics are per server), and never from a window shortly after a reset or restart.
- Do not drop an index that backs a constraint: `pg_constraint.conindid` shows which (observed: only `t_pkey` here).

### 4.2 Duplicates

```sql
SELECT a.indexrelid::regclass AS a, b.indexrelid::regclass AS b
FROM pg_index a JOIN pg_index b
  ON a.indrelid = b.indrelid AND a.indexrelid < b.indexrelid
 AND a.indkey = b.indkey AND a.indclass = b.indclass
 AND coalesce(a.indexprs::text,'') = coalesce(b.indexprs::text,'')
 AND coalesce(a.indpred::text,'')  = coalesce(b.indpred::text,'');
-- observed: t_grp | t_grp_dup
```

This finds **exact** duplicates only. Prefix-redundant indexes (Lesson 31, 1.4) need judgment and usage statistics.

### 4.3 Invalid indexes

`CREATE UNIQUE INDEX CONCURRENTLY u_v ON u (v)` on data with duplicates failed with `could not create unique index "u_v"` and **left the index behind**: `pg_index` showed `indisvalid = f`, `indisready = f`. The planner did not use it (Seq Scan). It still exists in the catalog and must be dropped (`DROP INDEX`, worked in the lab) or rebuilt. After any failed `CONCURRENTLY`, check:

```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```

## 5. When indexes hurt: a checklist

1. **Low selectivity**: boolean or few values, scattered rows (observed Seq Scan for 50%).
2. **Heavy write tables**: each index multiplies WAL and bloat (4.1× WAL for four indexes).
3. **Updates of indexed columns**: no HOT, bloat in all indexes (2.1).
4. **Unused or duplicate indexes**: pure cost (Section 4).
5. **Wide indexes** (long text, many `INCLUDE`s, trigram): large and cache-hungry (Lessons 31–32).
6. **Stale statistics** making the planner pick poorly (1.2); fix statistics before adding indexes.
7. **Tiny tables**: a seq scan is already one page (Lesson 30).
8. **Long transactions** that block vacuum from reclaiming dead entries (Lessons 41, 43; I did not test it here).

## 6. Maintenance operations

| Operation | Effect | Notes |
|---|---|---|
| `ANALYZE` | refreshes statistics | cheap; do after bulk changes |
| `VACUUM` | marks dead space reusable | files did not shrink (observed) |
| `REINDEX INDEX CONCURRENTLY` **[PG 12+]** | rebuilds an index without blocking writes | observed density 37.6% → 91.5% |
| `REINDEX` (plain) | rebuilds, takes stronger locks | documented, not tested here |
| `CREATE INDEX CONCURRENTLY` | builds without blocking writes | can leave an invalid index on failure |
| `ALTER TABLE ... SET (fillfactor = n)` | leaves room for HOT | affects new pages; existing pages unchanged until rewritten (documented) |

## 7. Meridian applications

- `orders.customer_id` (200,000 rows, 20 each) is selective and an FK (Lessons 23, 30): index it and keep it.
- `orders.status` has four uniform values: poor selectivity; a partial index only if a rare state is queried (Lesson 31). The placed-at index suits ordered reads.
- A status column that changes on every order is **not indexed by itself** for a good reason: each status change would otherwise block HOT updates and add index entries. I did not measure this on Meridian.
- Before adding any index to `orders`, check `pg_stat_user_indexes` for existing usage and count the indexes already present (Section 5, items 2 and 4).

## 8. Design guidance

1. Add an index for a measured query or a constraint, and note which.
2. Review `pg_stat_user_indexes` periodically; drop confirmed-unused and duplicate indexes **after** a full cycle and on all replicas.
3. Keep rarely changed, selective columns in indexes; avoid indexing volatile columns unless a hot query needs it.
4. After bulk loads, `ANALYZE`; for heavy updates, consider `fillfactor`.
5. Use `CONCURRENTLY` on live systems and check for invalid indexes afterwards.
6. Test plans on realistic data volume and layout (correlation matters).

## 9. Hands-on

**9.1** Build the skewed table; read `pg_stats` and compare plans for `'rare'` and `'a'`.
**9.2** Build `scat` and `seqv`; compare plans and buffers for `< 6000`.
**9.3** Update a lot of rows, look at the estimate before and after `ANALYZE`.
**9.4** Reproduce the bloat table in 2.1 (disable autovacuum for that table only, and restore it).
**9.5** Run `pgstatindex` before and after `REINDEX INDEX CONCURRENTLY`.
**9.6** Compare `n_tup_hot_upd` for `fillfactor` 100 and 70.
**9.7** Compare WAL for an insert with 0 and 4 indexes using `pg_wal_lsn_diff`.
**9.8** Use `pg_stat_reset()` and a few queries; wait before reading `pg_stat_user_indexes`.
**9.9** Run the duplicate-index query; provoke and clean an invalid index.

## 10. Incorrect examples

```sql
-- 1. Indexing a boolean or near-uniform column "just in case"
CREATE INDEX ON f (flag);                  -- 50% true: Seq Scan anyway (observed)

-- 2. Dropping an index after five minutes of statistics
SELECT * FROM pg_stat_user_indexes ...     -- counters may not be flushed yet (observed zeros)

-- 3. Assuming VACUUM returns disk space
VACUUM t;                                  -- file sizes unchanged (observed)

-- 4. Leaving a failed CONCURRENTLY index
CREATE UNIQUE INDEX CONCURRENTLY ...       -- invalid index remains (observed)

-- 5. Updating an indexed counter column for every request
UPDATE t SET grp = grp + 1;                -- 0 HOT, bloat in all indexes (observed)

-- 6. Expecting HOT on a table loaded to 100% fill
UPDATE h SET n = n + 1;                    -- 0 HOT of 200,000 (observed)
```

## 11. Common misconceptions

- "More indexes make reads faster at no cost." WAL 4.1×, indexes 1.5× the heap (Section 3).
- "Selectivity is only about distinct values." Layout and correlation matter (81 vs 2,081 buffers).
- "VACUUM shrinks the table and indexes." It reclaims space for reuse (files unchanged).
- "Updating a non-indexed column never touches indexes." Only when HOT applies; no free page space meant 0 HOT.
- "`idx_scan = 0` means drop it." Not without time, replicas and constraints in view.
- "`CONCURRENTLY` can't fail." It can leave an invalid index.

## 12. Performance and security implications

- **Performance:** index count drives write cost and bloat; correlation drives scan cost; stale statistics distort plans (36× underestimate). `REINDEX CONCURRENTLY` restores density without blocking writes but costs I/O and temporary space.
- **Security:** `pg_stat_user_indexes` and `pgstattuple` expose storage details; `pgstattuple` functions are restricted to privileged roles by default (documented). Dropping "unused" indexes in a hurry can remove a constraint's enforcement, which is an integrity risk (Lessons 23, 48). Invalid indexes can linger unnoticed and, for unique ones, give a false sense of enforcement (the failed one did not enforce uniqueness; I did not insert duplicates to demonstrate it).

## 13. Connections

- Lesson 23 (constraint-backing indexes, FK indexes) · Lesson 24 (`CONCURRENTLY`, rewrites) · Lesson 30 (scan types) · Lessons 31–32 (index designs and sizes) · Lesson 35 (reading `EXPLAIN`) · Lesson 36 (statistics, estimation errors) · Lesson 37 (plan caching) · Lessons 41–43 (MVCC, vacuum, long transactions) · Lesson 44 (WAL) · Lesson 45 (heap pages, HOT, fillfactor, autovacuum) · Lesson 52 (migration index builds).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Define selectivity and correlation in one sentence each.
- B2. What is a HOT update and what two conditions does it need?
- B3. What does `VACUUM` do to a bloated index file's size?

**Predict the output**
- P1. A table of 1,000,000 rows has `status` with 99.9% `'done'` and 0.1% `'open'`. Which of `status = 'open'` and `status = 'done'` will use an index on `status`?
- P2. Two columns each match 3% of the rows. One has correlation 0.99, the other 0.0. Which plan and roughly how do their buffer counts compare?
- P3. Four indexes are added to a table you bulk-load. Is WAL volume higher, lower or the same, and roughly how much?

**Query correction**
- Q1. A report query became slow right after a nightly bulk load; `EXPLAIN` shows an estimate of 2,000 rows versus 500,000 actual. What do you run?
- Q2. Someone drops every index with `idx_scan = 0` after a restart. List three reasons this is unsafe.
- Q3. `CREATE INDEX CONCURRENTLY` was cancelled. What do you check and do?

**Intermediate (lab)**
- I1. Reproduce 2.1 for a table with 1, 3 and 5 indexes; report heap and index sizes after one full-table update and the HOT count.
- I2. Find a `fillfactor` for the update workload `SET n = n + 1` (non-indexed) that gives at least 90% HOT updates; report your values and their cost in table size.
- I3. Write a query listing indexes with `idx_scan = 0`, their size, whether they back a constraint, and `last_idx_scan`.

**Advanced**
- A1. Estimate the WAL and index growth for a table receiving 10 million inserts a day with six indexes, using your measured per-row numbers; state assumptions.
- A2. Build a procedure that checks for invalid indexes and prints a `DROP INDEX CONCURRENTLY`/`REINDEX` suggestion for each.

**Debugging**
- D1. After a big `DELETE`, queries are as slow as before and the table file is the same size. Explain with reference to this lesson.
- D2. A table with many indexes has slow inserts and replicas fall behind. Describe your investigation.

**Interview**
- V1. How would you decide whether to drop an index in production?
- V2. Why can adding an index make a system slower overall?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Selectivity: fraction of rows a predicate matches. Correlation: how closely a column's order matches physical row order.
**B2.** An update that changes no indexed column and keeps the new version on the same page, so no index entries are added.
**B3.** Nothing visible: it marks space reusable (observed unchanged sizes).
**P1.** `'open'`: yes (small fraction); `'done'`: a seq scan (large fraction). Consistent with the 2,000-row vs 50%-flag observations, not measured on this exact table.
**P2.** Correlated: Index Scan, about 60 buffers per 6,000 rows (observed 81); uncorrelated: bitmap scan touching most pages (observed 2,081).
**P3.** Higher; I measured about 4.1× with four indexes on 100,000 rows (one run).
**Q1.** `ANALYZE` the table (and check autovacuum settings for the table).
**Q2.** Counters reset on restart or recent reset; replicas and month-end jobs unseen; the index may back a constraint or foreign-key check.
**Q3.** Query `pg_index` for `NOT indisvalid`; drop the invalid index and retry.
**I1.** Expect each added index to be updated by every non-HOT update; HOT count stays 0 when an indexed column changes.
**I2.** Try 90, 80, 70; check `n_tup_hot_upd/n_tup_upd` after a first and a second round of updates; the table will be larger by about 1/fillfactor.
**I3.** Join `pg_stat_user_indexes` with `pg_index` and `pg_constraint` (`conindid`); filter `idx_scan = 0`.
**A1.** Multiply measured bytes per row per index by rows per day, add heap; remember full-page images and vacuum.
**A2.** Loop over `pg_index WHERE NOT indisvalid` and `format('%I.%I')` the names; do not execute automatically.
**D1.** `DELETE` leaves dead tuples; vacuum makes the space reusable but does not shrink files (observed), and scans still read the same pages and index entries until reuse or rebuild (`REINDEX`, `VACUUM FULL` untested).
**D2.** Count indexes, compare WAL per insert with and without them, check which ones are unused/duplicate, check replica lag and WAL volume, then remove unneeded indexes.
**V1.** Check usage over a full cycle on all servers, constraint ownership, query plans without it (test), size and write cost, then drop concurrently with a rollback plan (a saved `CREATE INDEX`).
**V2.** Writes get slower (WAL, bloat, no HOT) and caches fill with index pages; if reads don't use it, it is pure cost.

</details>

## 15. Interview preparation

**Q1. "Why did PostgreSQL ignore my index?"** Low selectivity, poor correlation, stale statistics, non-sargable predicate, tiny table; verify with `EXPLAIN (ANALYZE, BUFFERS)`. *Evaluates:* diagnosis.
**Q2. "What is a HOT update?"** An update with no indexed-column change and room on the same page; avoids index entries. *Evaluates:* MVCC and storage.
**Q3. "Does `VACUUM` shrink indexes?"** It reclaims entries for reuse; rebuilding needs `REINDEX`. *Evaluates:* maintenance.
**Q4. "How do you find unused indexes safely?"** `pg_stat_user_indexes` over a full cycle on all replicas, excluding constraint-backing indexes. *Evaluates:* operational care.
**Q5. "What does an extra index cost?"** Space, WAL, update/vacuum work, planning. *Evaluates:* trade-offs.
**Q6. "How do you build an index on a live table?"** `CREATE INDEX CONCURRENTLY`, then check for invalid indexes. *Evaluates:* production practice.
**Q7. "What is index bloat and how do you fix it?"** Sparse or dead entries after churn; `REINDEX CONCURRENTLY`, plus addressing the update pattern. *Evaluates:* depth.

## 16. Practical challenge

You inherit a table `events(id, user_id, kind, payload jsonb, created_at, processed bool)` with 9 indexes and 50 million rows. Writes are slow and replicas lag. Produce an **index review**:

1. A query that lists each index with size, scans, last scan, constraint backing, and duplicate/prefix relationships.
2. A decision table: keep / drop / replace for each index, with the evidence you need and how you would collect it safely.
3. A rollout plan using `CONCURRENTLY`, including how you detect invalid indexes and how you can undo each drop.
4. An experiment plan measuring WAL per insert before and after on a copy.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Not run as a whole:** I ran the pieces on synthetic tables: usage statistics with `last_idx_scan`, duplicate detection, invalid-index detection, `REINDEX CONCURRENTLY`, and WAL measurement with `pg_wal_lsn_diff`. A good answer joins `pg_stat_user_indexes`, `pg_index` (`indisunique`, `indisprimary`, `indisvalid`), `pg_constraint.conindid` and `pg_relation_size`; flags duplicates (exact match query) and prefix-redundant indexes (manual); defers dropping anything that backs a constraint, appeared recently, or serves a periodic job; collects stats from primary and replicas over at least one business cycle; drops with `DROP INDEX CONCURRENTLY` after saving the `CREATE INDEX` statement (via `pg_get_indexdef`); and compares `pg_wal_lsn_diff` per insert before and after on a copy. A partial index on `processed = false` for a queue pattern is a typical replacement for a wide index.

</details>

## 17. Key takeaways

- **Selectivity and layout decide index use.** Same 6,000 rows: 2,081 buffers (correlation 0.001) vs 81 (correlation 1.0).
- **Statistics go stale:** estimate 2,831 vs 101,000 actual, fixed by `ANALYZE` (plan also changed).
- **Updates multiply index entries:** updating an indexed column roughly doubled heap and PK index and tripled the `grp` index; plain `VACUUM` did not shrink files; `REINDEX CONCURRENTLY` brought `t_grp` back to 1.38 MB.
- **HOT needs free page space:** 0 of 200,000 at full pages, 85,344 with `fillfactor = 70`.
- **Write amplification is real:** four indexes gave ~4.1× the WAL (46.2 MB vs 11.2 MB) for 100,000 inserts.
- **Judge indexes with care:** statistics flush asynchronously, replicas matter, constraint indexes are not droppable, and failed `CONCURRENTLY` builds leave invalid indexes.

## 18. References

- PostgreSQL documentation, Statistics used by the planner and `pg_stats`: <https://www.postgresql.org/docs/current/planner-stats.html>, <https://www.postgresql.org/docs/current/view-pg-stats.html>
- Routine vacuuming and `REINDEX`: <https://www.postgresql.org/docs/current/routine-vacuuming.html>, <https://www.postgresql.org/docs/current/routine-reindex.html>, <https://www.postgresql.org/docs/current/sql-reindex.html>
- Heap-only tuples and fillfactor: <https://www.postgresql.org/docs/current/storage-hot.html>, <https://www.postgresql.org/docs/current/sql-createtable.html> (storage parameters)
- `pg_stat_user_indexes` and the cumulative statistics system: <https://www.postgresql.org/docs/current/monitoring-stats.html>
- `pgstattuple`: <https://www.postgresql.org/docs/current/pgstattuple.html>
- `CREATE INDEX` (including `CONCURRENTLY` and invalid indexes): <https://www.postgresql.org/docs/current/sql-createindex.html>
- `pg_wal_lsn_diff` and WAL functions: <https://www.postgresql.org/docs/current/functions-admin.html>
