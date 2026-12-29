---
layout: default
title: "Lesson 30 — Scans, B-tree Structure and Why Indexes Exist"
---

# Lesson 30 — Scans, B-tree Structure and Why Indexes Exist

**Module 12 — Indexing** · Lesson 1 of 4
**Prerequisites:** [Lesson 15](15_join_algorithms.md) (reading plans, scan nodes), [Lesson 23](23_constraints_keys_referential_actions.md) (unique indexes behind keys, unindexed FKs), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (`CREATE INDEX CONCURRENTLY`).
**Next:** Lesson 31 — Composite, Covering, Partial, Expression and Unique Indexes (see [roadmap](00_roadmap.md)).

**Scope:** what an index is for, how PostgreSQL stores a table (heap pages), the **three ways to read it** (sequential, index, bitmap scans), the **index-only scan** and the visibility map, the **B-tree** structure (root, internal, leaf, levels), how to inspect it with `pageinspect`, when the planner correctly refuses an index, and what indexes cost. Composite/partial/expression indexes are Lesson 31; GIN/GiST/BRIN/hash are Lesson 32; bloat and maintenance are Lesson 33; `EXPLAIN` in depth is Lesson 35.

Labels: **[Standard]** (SQL says nothing about indexes), **[PG]**, **[PG n+]**.

**About the outputs:** every plan below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards, on a synthetic table of 200,000 rows (`id` sequential, `v = (id*7919) % 100000` so each `v` occurs twice and is scattered, `pad = md5(id::text)`). I compare **buffer counts** (`shared hit + read`), not times. Page counts depend on row width, fill and version; treat them as examples of one run, not constants. `max_parallel_workers_per_gather = 0` was set so plans stay simple.

---

## 0. Retrieval warm-up

1. In Lesson 23, which index does a `PRIMARY KEY` create, and which FK columns get none?
2. In Lesson 15, which join algorithm benefits most from an index on the inner side?
3. In Lesson 3, what does `col IS NULL` return for a NULL, and does `col = NULL`?
4. Predict: a query returns 6,000 of 200,000 rows and an index on the filter column exists. Does the planner use it? (Answer in 4.)

## 1. Why indexes exist

**[Standard]** The SQL standard defines no `CREATE INDEX`; indexes are an implementation feature that never change results, only the **access path**. Without one, finding a row means reading the whole table.

Observed, no index on `t(id)` (1,920 heap pages):

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT * FROM t WHERE id = 123456;
-- Seq Scan on t (actual rows=1)
--   Filter: (id = 123456)   Rows Removed by Filter: 199999
--   Buffers: shared hit=1920
```

After `CREATE INDEX t_id ON t(id)`:

```
Index Scan using t_id on t (actual rows=1)
  Index Cond: (id = 123456)
  Buffers: shared hit=1 read=3
```

**1,920 pages vs 4** (1 hit + 3 reads). An index trades **extra storage and write work** for **fewer pages read** on selective lookups, ordered reads and constraint enforcement. It does not make every query faster (Section 4).

## 2. Storage model: the heap

**[PG]** A table is a **heap**: a file of 8 kB pages holding row versions (**tuples**) in no particular order. Each tuple has a physical address, the **TID** `(page, offset)`, shown as `ctid`. Indexes store keys plus TIDs pointing into the heap.

```sql
SELECT relpages, reltuples::int FROM pg_class WHERE oid = 't'::regclass;   -- 1920 | 200000 (observed)
SELECT ctid, id FROM t LIMIT 3;                                             -- (0,1) (0,2) (0,3) style addresses
```

Heap pages, MVCC row versions and vacuum are Lessons 41 and 45; here it is enough that an index entry says "this key is at page *p*, slot *s*".

## 3. The three scan types

| Scan | What it does | When the planner tends to pick it |
|---|---|---|
| **Seq Scan** | Reads every heap page in order, filters rows | large fraction of the table, tiny tables, no usable index |
| **Index Scan** | Walks the index; for each match fetches the heap page for that TID | few rows, or ordered output (`ORDER BY ... LIMIT`) |
| **Bitmap Index Scan + Bitmap Heap Scan** | Collects all matching TIDs into a bitmap, then reads heap pages **once each in physical order** | medium selectivity, or combining several indexes with AND/OR |
| **Index Only Scan** | Answers from the index alone when the visibility map says the heap pages are all-visible | needed columns are all in the index |

### 3.1 Observed: the same filter, different shapes

`t_v` is an index on `v`; `v` is scattered across the heap (`correlation` 0.0055 in `pg_stats`; for `id` it is 1).

| Query | Rows | Plan chosen | Buffers |
|---|---|---|---|
| `WHERE v < 50` | 100 | Bitmap Heap Scan (index part: 3) | 103 total, 100 heap blocks |
| `WHERE v < 3000` | 6,000 | Bitmap Heap Scan | 1,887 total, 1,870 heap blocks |
| `WHERE v < 60000` | 120,000 | **Seq Scan** | 1,920 |

For `v < 3000` I then **forced** other shapes (these are experiments, not recommendations; `enable_*` settings only discourage a plan):

- `enable_seqscan = off; enable_bitmapscan = off` gave a plain `Index Scan` with **6,017** buffers (6,000 hit + 17 read): roughly one heap visit per row because the matching rows are spread across pages.
- `enable_indexscan = off; enable_bitmapscan = off` gave `Seq Scan`, **1,920** buffers.

So for 6,000 scattered rows: **bitmap 1,887 < seq 1,920 < index scan 6,017** in pages touched. The bitmap scan wins because it visits each heap page once. This does not mean bitmap is always cheapest: the planner uses cost estimates that also weigh sequential versus random I/O, which buffer counts alone do not show.

### 3.2 Index scan on correlated data

`ORDER BY id LIMIT 10` used `Index Scan using t_id` with **4 buffers** because the index already delivers `id` in order. `ORDER BY pad LIMIT 10` (no index on `pad`) read **1,920** buffers and used a top-N heapsort over a Seq Scan.

### 3.3 Index-only scans and the visibility map

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT id FROM t WHERE id = 123456;
-- before VACUUM:  Index Only Scan ... Heap Fetches: 1   Buffers: shared hit=4
VACUUM t;
-- after VACUUM:   Index Only Scan ... Heap Fetches: 0   Buffers: shared hit=4
```

**[PG]** An index-only scan must still confirm that each row is **visible** to your transaction. It consults the **visibility map**; for pages not marked all-visible it fetches the heap tuple (`Heap Fetches`). On a freshly loaded table that has not been vacuumed, `Heap Fetches` is non-zero. In this one-row example buffers were equal (4) before and after; the effect shows up when many rows are returned. I did not measure a many-row case here. The visibility map is covered in Lesson 45.

## 4. When the planner is right to ignore an index

Observed (index existed in all three):

- `WHERE v < 60000` (60% of rows): **Seq Scan**, 1,920 buffers. Fetching 120,000 scattered rows through an index would touch far more pages.
- `WHERE v + 1 = 6`: **Seq Scan**; the expression is not the indexed column (not **sargable**; the fix is Lesson 31).
- `WHERE v::text = '5'`: **Seq Scan**; a cast on the column hides it from the index.
- A table of **3 rows** with an index on `id`: `Seq Scan`. Reading one page beats walking an index.

The answer to the warm-up prediction: with 6,000 of 200,000 rows (3%), the planner chose a **bitmap** scan, not a plain index scan and not a seq scan.

Predicates that **do** use the B-tree: `=`, `<`, `<=`, `>`, `>=`, `BETWEEN`, `IN`, `IS NULL` (observed `Index Cond: (v IS NULL)`), and `min()`/`max()` (observed `Index Only Scan Backward` with `v IS NOT NULL`).

## 5. B-tree structure

**[PG]** The default index type is **B-tree** (a B+-tree variant, Lehman-Yao). Keys are kept **sorted**:

- **Leaf pages** hold `(key, TID)` entries, linked left-to-right and right-to-left, so range scans walk siblings.
- **Internal pages** hold separator keys and pointers to child pages.
- The **root** is the top page; **level** counts the steps from root to leaf (leaves are level 0).
- The tree is **balanced**: every leaf is at the same depth.
- Lookup cost grows with **tree height**, which grows very slowly: one extra level multiplies capacity by the fan-out (hundreds of entries per page).

### 5.1 Observed with `pageinspect`

`pageinspect` is a contrib extension shipped with PostgreSQL (available here; installing needs superuser or trusted-extension rights, and it should not be left installed in production schemas without thought).

```sql
CREATE EXTENSION pageinspect;
SELECT * FROM bt_metap('t_id');     -- version 4, root 290, level 2, fastroot 290
SELECT pg_relation_size('t_id')/8192 AS idx_pages, pg_relation_size('t')/8192 AS heap_pages;
-- idx_pages 551 | heap_pages 1920
```

Page types in `t_id` (observed): **1 root, 2 internal, 547 leaf** (the single metapage, block 0, is not counted). The root had **2 items** (`btpo_level = 2`), so a lookup visited **root → internal → leaf = 3 index pages** plus 1 heap page. This matches the 4 buffers seen for `WHERE id = 123456`.

```sql
SELECT itemoffset, ctid FROM bt_page_items('t_id', 290);
-- 1 | (3,0)       <- first item: "minus infinity" pointer to internal page 3 (no key stored)
-- 2 | (289,1)     <- separator key (one 8-byte bigint) and pointer to internal page 289
```

(In internal pages, `ctid` holds the child block number.) The index (4.5 MB) is much smaller than the heap (15.7 MB, because of the `pad` column).

### 5.2 Insert order and page splits

Inserting into a full leaf **splits** it. Observed sizes for 200,000 `bigint` keys:

| Build | Index size |
|---|---|
| keys inserted ascending, one `INSERT ... SELECT` into an existing index | 4,513,792 bytes |
| same keys, index built afterwards with `CREATE INDEX` | 4,513,792 bytes |
| random keys inserted into an existing index | 5,677,056 bytes |

Random inserts split pages in the middle and leave them partly empty; ascending inserts split at the right edge and keep leaves nearly full. Different key values were used in the random case, so this shows the direction of the effect on one run, not a general ratio.

### 5.3 What a B-tree can and cannot do

| Can | Cannot |
|---|---|
| equality, ranges, sorted output, min/max | match a pattern with a leading wildcard (`LIKE '%x'`), unless using another strategy (Lesson 32) |
| enforce uniqueness | speed up predicates on an expression or cast of the column unless indexed that way (Lesson 31) |
| support `ORDER BY` without a sort | help when the query reads most of the table |

Operator classes and collation matter for text and are discussed in Lesson 31; I did not test `LIKE 'abc%'` here.

## 6. What an index costs

- **Space:** observed `t_id` 4,513,792 bytes and `t_v` 4,071,424 bytes against a 15,728,640-byte heap. Together the two indexes were over half the heap size.
- **Writes:** every `INSERT` adds an entry to **each** index; `UPDATE` of an indexed column does too (and non-HOT updates, Lesson 45, touch all indexes). I did not measure write overhead in this lesson; Lesson 33 does.
- **Planning:** more indexes means more candidate paths (negligible for a few, not free for dozens).
- **Maintenance:** vacuum has more to clean; bloat is Lesson 33.

## 7. Meridian: the unindexed FKs revisited

From Lesson 23, `orders.customer_id` has no index. A query like

```sql
SELECT * FROM orders WHERE customer_id = 42;   -- 20 rows of 200,000
```

is exactly the selective lookup an index serves. Check it yourself in the exercises: create the index in a scratch copy, compare `Buffers`, and note that the FK constraint check on `DELETE FROM customers` uses the same index. Use `CREATE INDEX CONCURRENTLY` (outside a transaction block) on a live table, as in Lesson 24. I did not re-run this on the Meridian `orders` table in this lesson.

## 8. Design guidance (early rules of thumb)

1. Index for **specific queries and constraints**, not for every column.
2. Index FK columns you join or delete through (Lesson 23).
3. Expect a seq scan for large fractions, tiny tables and unindexed expressions.
4. Judge by `EXPLAIN (ANALYZE, BUFFERS)` on realistic data, not on 20 rows.
5. Remember the cost side: every index slows writes and uses space.

## 9. Common SQL/DDL syntax

```sql
CREATE INDEX name ON t (col);                       -- [PG] B-tree by default
CREATE INDEX name ON t USING btree (col DESC);
CREATE UNIQUE INDEX name ON t (col);
CREATE INDEX CONCURRENTLY name ON t (col);          -- not inside a transaction block
DROP INDEX name;
REINDEX INDEX name;
```

## 10. Hands-on

**10.1** Build the 200,000-row table in a scratch schema; compare plans for `id = 123456` before and after `CREATE INDEX`.
**10.2** Create an index on `v`; reproduce the three selectivity levels and record buffers.
**10.3** Force each scan type with `enable_*` and compare buffers for `v < 3000`.
**10.4** Run `VACUUM` and watch `Heap Fetches` on an index-only scan.
**10.5** Install `pageinspect`; read `bt_metap`, count page types and read the root with `bt_page_items`.
**10.6** Compare index sizes for ascending, random and bulk-built keys.

## 11. Incorrect examples

```sql
-- 1. Cast/arithmetic on the indexed column
WHERE v + 1 = 6          -- Seq Scan (observed)
WHERE v::text = '5'      -- Seq Scan (observed)

-- 2. Expecting an index to help a big fraction of rows
WHERE v < 60000          -- Seq Scan (observed), correctly

-- 3. Judging by a tiny table
-- 3 rows + index: Seq Scan (observed). Conclusion "index unused" is wrong for production data.

-- 4. Forcing plans in production
SET enable_seqscan = off;   -- an experiment tool, not a fix
```

## 12. Common misconceptions

- "An index always makes a query faster." Observed counter-examples in Section 4.
- "If the plan says Seq Scan, the index is broken." Often the plan is correct (selectivity, tiny table, non-sargable predicate).
- "An index scan is better than a bitmap scan." At 3% scattered rows, bitmap touched 1,887 pages versus 6,017 for the plain index scan.
- "Index-only scans never touch the heap." Not before the visibility map is set (`Heap Fetches`).
- "More indexes are free." Space and write costs (Section 6).

## 13. Performance and security implications

- **Performance:** fewer buffers for selective lookups; ordered reads without a sort; costs on writes and space.
- **Security:** an index on a sensitive column stores its values separately from the table; privileges on the table apply to queries, but anyone with filesystem access to the data directory sees index files too (see Lesson 48/49 for the real access controls). Extensions such as `pageinspect` expose raw page contents and are superuser-level tools; do not enable them on shared systems without thought.

## 14. Connections

- Lesson 15 (join algorithms use indexes on the inner side) · Lesson 23 (unique indexes behind keys; unindexed FKs) · Lesson 24 (`CONCURRENTLY`) · Lesson 31 (composite, partial, expression indexes; sargability fixes) · Lesson 32 (GIN, GiST, BRIN, hash) · Lesson 33 (bloat, write cost, when indexes hurt) · Lesson 35 (reading `EXPLAIN`) · Lesson 36 (statistics, correlation) · Lesson 41 and 45 (MVCC, heap, visibility map).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Define heap, TID, leaf page and root page in one sentence each.
- B2. Name the four scan nodes in this lesson and one case for each.
- B3. Why does the SQL standard not mention indexes?

**Predict the output**
- P1. On a 200,000-row table with a B-tree on `id` and 3 levels (root, internal, leaf), how many index pages does `WHERE id = 5` visit? How many heap pages?
- P2. `WHERE v < 60000` returns 60% of the rows. Which scan and roughly how many buffers? What changes at 0.05%?
- P3. After bulk loading a table and creating an index, is `Heap Fetches` zero for an index-only scan? When does it become zero?

**Query correction**
- Q1. `WHERE v + 1 = 6` ignores the index on `v`. Rewrite the predicate.
- Q2. `WHERE created_at::date = '2026-01-01'` ignores an index on `created_at`. Rewrite as a range.
- Q3. A developer sets `enable_seqscan = off` in the application session to "fix" a slow query. What are the risks?

**Intermediate (lab)**
- I1. On `orders` in a scratch copy, create an index on `customer_id`; compare the `Buffers` for `customer_id = 42` before and after, and for deleting one `customers` row.
- I2. Build `t` with `v` **sorted** (`v = id`) instead of scattered; repeat the `v < 3000` experiment. What do `pg_stats.correlation` and the plan choice become?
- I3. Compare index sizes for ascending, random and bulk-built keys on 500,000 rows; repeat three times with different random seeds.

**Advanced**
- A1. Using `bt_page_items`, find the page and offset of the leaf entry for `id = 123456` and compare its TID with `SELECT ctid FROM t WHERE id = 123456`.
- A2. Estimate how many index levels a 100-million-row `bigint` index would have, using the fan-out you measure from your `bt_page_stats` output, and state your assumptions. Then compute the same for a 36-byte text key.

**Debugging**
- D1. A report says "the index on `status` is never used". The table has 4 distinct values and one of them covers 90% of rows. Investigate: which statuses could use it and why?
- D2. A query on a 1,000-row table does a Seq Scan despite an index. Is that a bug? What would you test next?

**Interview**
- V1. Explain bitmap scans to a colleague who knows only index scans.
- V2. Why can an index-only scan still read the heap?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Heap: unordered file of pages holding row versions. TID: `(page, offset)` address of a tuple. Leaf page: B-tree page with `(key, TID)` entries. Root: top page of the tree.
**B2.** Seq Scan (large fraction); Index Scan (few rows or ordered output); Bitmap Heap Scan (medium selectivity or combining indexes); Index Only Scan (all needed columns are in the index and pages are all-visible).
**B3.** Indexes are implementation, not logical model; they never change results.
**P1.** 3 index pages (root, internal, leaf) plus 1 heap page = 4 buffers (observed for `id = 123456`).
**P2.** Seq Scan, about 1,920 buffers. At 0.05% (100 rows) the planner chose a bitmap scan at 103 buffers in the lab.
**P3.** Usually not zero until a `VACUUM` sets the visibility map (observed 1 before, 0 after in the one-row test).
**Q1.** `WHERE v = 5`.
**Q2.** `WHERE created_at >= '2026-01-01' AND created_at < '2026-01-02'` (mind the time zone semantics of Lesson 7).
**Q3.** It affects every query in the session, can force terrible plans, and hides the real cause (statistics, missing index, non-sargable predicate).
**I1.** Expect the seq scan over `orders` to become an index or bitmap scan with far fewer buffers; record your own numbers (I did not run this on `orders` in this lesson). The FK check on delete uses the same index.
**I2.** Expect `correlation` near 1 and an ordinary `Index Scan` with far fewer buffers than the scattered case. Verify yourself; I did not run the sorted variant.
**I3.** Expect random inserts to be larger than ascending ones; report all three runs, not an average of one.
**A1.** Read the leaf page reached from the root; the entry's `ctid` should equal the heap `ctid`.
**A2.** Fan-out = live items per internal page (from `bt_page_stats`); levels ≈ ceil(log base fan-out of rows per leaf page count). State the fill assumption. For the text key, a larger key means fewer entries per page and possibly one more level.
**D1.** The 90% value reads most of the table, so a seq scan is right; the three rare values may use the index (check with `EXPLAIN`). A partial index (Lesson 31) may fit.
**D2.** Not a bug: one page scan is cheaper. Test with a realistic row count.
**V1.** An index scan fetches heap tuples one by one in index order. A bitmap scan collects all matching TIDs first, sorts them by page, and reads each heap page once; it loses output order and can combine indexes.
**V2.** The index lacks row visibility information; unless the page is all-visible per the visibility map, it must read the heap tuple.

</details>

## 16. Interview preparation

**Q1. "What is a B-tree index?"** A balanced, sorted tree: leaf pages hold key plus TID, internal pages route; lookup cost grows with height. *Evaluates:* fundamentals.
**Q2. "Seq scan vs index scan vs bitmap scan?"** Whole table; walk index and fetch rows; collect TIDs, read pages once. The choice depends on selectivity and correlation. *Evaluates:* planner awareness.
**Q3. "Why might PostgreSQL ignore my index?"** Large fraction, tiny table, non-sargable predicate, stale statistics. *Evaluates:* debugging.
**Q4. "What is an index-only scan?"** Answering from the index when visibility map says pages are all-visible; otherwise heap fetches. *Evaluates:* internals.
**Q5. "What does an index cost?"** Space, write work, planning, vacuum. *Evaluates:* trade-off judgment.
**Q6. "How would you inspect an index's structure?"** `pageinspect` (`bt_metap`, `bt_page_stats`, `bt_page_items`), `pg_relation_size`. *Evaluates:* hands-on depth.
**Q7. "Does random vs sequential key insertion matter?"** Random inserts split pages in the middle; observed larger index. UUIDv4 keys behave like random keys (Lesson 8, 23). *Evaluates:* design.

## 17. Practical challenge

On a scratch copy of `orders` (200,000 rows) answer, with evidence, for each of these queries whether an index should exist, which type of scan results, and what it costs:

1. `WHERE customer_id = 42`
2. `WHERE status = 'pending'` (look at the distribution first)
3. `ORDER BY placed_at DESC LIMIT 20`
4. `WHERE placed_at >= now() - interval '7 days'`
5. `WHERE total > 0`

Deliverables: a table of query, plan before, index proposed, plan after, buffers, index size, and a one-line verdict. Include at least one query where your conclusion is **no index**.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Not run in this lesson:** I did not run this on Meridian `orders`; the building blocks (selectivity versus scan type, bitmap versus index scan, sargability, size measurement) were run on the synthetic table above. A sound answer:

1. Index on `customer_id` (20 rows of 200,000); expect Seq Scan to become Index or Bitmap scan with a large buffer reduction; also supports FK checks.
2. Check `SELECT status, count(*) ... GROUP BY 1` first; if `pending` is a large fraction, the planner will seq scan; a partial index (Lesson 31) may fit a small slice.
3. Index on `placed_at` (descending or backward scan) so the 20 newest rows come from the index end; expect a tiny buffer count.
4. A range on `placed_at`; depends on how much of the table is in the last 7 days; verify selectivity.
5. Probably **no index**: `total > 0` likely matches almost everything.

Show before/after buffers for each, and the size of each index from `pg_relation_size`.

</details>

## 18. Key takeaways

- An index changes the **access path**, never the result. Without one, observed lookup read **1,920 pages**; with a B-tree, **4** (3 index + 1 heap).
- Three heap-reading strategies: **Seq**, **Index**, **Bitmap**; plus **Index Only** when pages are all-visible. For 6,000 scattered rows: bitmap **1,887**, seq **1,920**, plain index **6,017** buffers.
- The planner **correctly** ignored indexes for 60% selectivity, for `v + 1 = 6`, for `v::text = '5'`, and on a 3-row table.
- A **B-tree** is balanced and sorted: observed root + 2 internal + 547 leaf pages, height 2 above the leaves for 200,000 keys.
- Ascending inserts gave a 4.5 MB index; random inserts 5.7 MB (one run).
- Indexes cost **space and write work**; the two lab indexes together exceeded half the heap size.

## 19. References

- PostgreSQL documentation, Indexes (introduction, types, B-tree): <https://www.postgresql.org/docs/current/indexes.html>, <https://www.postgresql.org/docs/current/indexes-types.html>
- B-tree implementation notes: <https://www.postgresql.org/docs/current/btree.html>
- Index-only scans and the visibility map: <https://www.postgresql.org/docs/current/indexes-index-only-scans.html>
- `pageinspect`: <https://www.postgresql.org/docs/current/pageinspect.html>
- `CREATE INDEX`: <https://www.postgresql.org/docs/current/sql-createindex.html>
- Planner method configuration (`enable_*`): <https://www.postgresql.org/docs/current/runtime-config-query.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
