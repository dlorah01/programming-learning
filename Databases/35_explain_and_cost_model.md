---
layout: default
title: "Lesson 35 — EXPLAIN, EXPLAIN ANALYZE, Buffers and the Cost Model"
---

# Lesson 35 — EXPLAIN, EXPLAIN ANALYZE, Buffers and the Cost Model

**Module 13 — Query Execution and Optimization** · Lesson 2 of 4
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (scan types, buffers), [Lesson 33](33_index_maintenance_bloat.md) (estimates vs actual, stale statistics), [Lesson 34](34_query_processing_pipeline.md) (planner and executor, startup vs total cost), [Lesson 15](15_join_algorithms.md) (join algorithms).
**Next:** Lesson 36 — Statistics, Histograms and Cardinality Estimation (see [roadmap](00_roadmap.md)).

**Scope:** how to **read** an `EXPLAIN` plan, the options (`ANALYZE`, `BUFFERS`, `VERBOSE`, `SETTINGS`, `GENERIC_PLAN`, `FORMAT JSON`), the fact that `EXPLAIN ANALYZE` **executes** the statement, the **cost model** (units, parameters, a worked formula), **estimated vs actual rows**, **loops**, **buffers** (shared and temp), sort spills, parallel plans, and a procedure for diagnosing a plan. Statistics and why estimates go wrong are Lesson 36; plan caching and optimization practice are Lesson 37.

Labels: **[Standard]** (`EXPLAIN` is not in the SQL standard), **[PG]**, **[PG n+]**.

**About the outputs:** every plan below was **produced on PostgreSQL 16.15** on the Meridian tables (`customers` 10,000 rows in 103 pages, `orders` 200,000 rows in 1,539 pages, `order_items`, `products`) and small synthetic temp tables. I report **costs, row counts and buffer counts**; `EXPLAIN ANALYZE` prints times, but I make **no timing claims** and mostly hide them with `TIMING OFF`/`SUMMARY OFF`. Cost numbers are **planner units**, not milliseconds. `max_parallel_workers_per_gather` was 0 except where I say otherwise.

---

## 0. Retrieval warm-up

1. In Lesson 34, what do the two numbers in `cost=startup..total` mean?
2. In Lesson 33, what did a stale estimate (2,831 vs 101,000) change?
3. In Lesson 30, what is a "buffer" count and why did we use it instead of timings?
4. Predict: does plain `EXPLAIN DELETE FROM t` delete rows? And `EXPLAIN ANALYZE DELETE FROM t`? (Answer in 3.)

## 1. Reading a plan

A plan is a **tree**. Indentation shows parent/child; `->` marks a child. Data flows **up** from the leaves (scans) to the root (the node whose output is the result). For joins, the first child is the **outer** input and the second the **inner** (for a hash join, the second child is the `Hash` built from the inner input).

```
EXPLAIN SELECT * FROM orders WHERE total > 100;
 Seq Scan on orders  (cost=0.00..4039.00 rows=162643 width=31)
   Filter: (total > '100'::numeric)
```

| Field | Meaning |
|---|---|
| `cost=a..b` | estimated **startup** and **total** cost in planner units (Lesson 34) |
| `rows=` | estimated rows **returned by the node** |
| `width=` | estimated average row width in bytes |
| `Filter:` / `Index Cond:` / `Recheck Cond:` | how predicates are applied: filters discard rows after fetching; index conditions narrow the index search |
| `actual ... rows= loops=` (with `ANALYZE`) | measured rows (per loop) and number of loops |

A node's cost **includes its children**. Read bottom-up, then compare each node's **estimated** rows with its **actual** rows.

## 2. The options

```sql
EXPLAIN [ ( option [, ...] ) ] statement;
```

| Option | Effect | Observed or documented |
|---|---|---|
| `ANALYZE` | **executes** the statement and adds actual rows, loops, (time) | observed |
| `BUFFERS` | adds shared/local/temp buffer counts | observed |
| `VERBOSE` | adds output columns per node, schema-qualified names | observed (`Output: c.name`, `Inner Unique: true`) |
| `COSTS off` | hides cost numbers (stable output for docs) | used throughout |
| `TIMING off` | with `ANALYZE`, skips per-node timing | used throughout |
| `SUMMARY off` | hides `Planning Time`/`Execution Time` | used throughout |
| `SETTINGS` **[PG 12+]** | lists non-default planner settings in effect | observed |
| `GENERIC_PLAN` **[PG 16+]** | plans a parameterised query without values | observed |
| `FORMAT JSON/YAML/XML` | machine-readable plans | observed JSON keys (`Node Type`, `Index Name`, `Index Cond`, ...) |
| `WAL` **[PG 13+]** | WAL records/bytes with `ANALYZE` | I ran it on a temp table; it printed nothing, because temporary tables are not WAL-logged (Lesson 28) |

`SETTINGS` printed `random_page_cost = '1.1', work_mem = '8MB'` plus my `max_parallel_workers_per_gather = '0'`: a quick way to see that the plan came from a **non-default session**. `EXPLAIN (GENERIC_PLAN) ... WHERE id = $1` printed `Index Cond: (id = $1)`; for `id > $1` it printed an **Index Scan** too (a generic plan cannot know how many rows `> $1` matches; the consequences are Lesson 37).

## 3. `EXPLAIN ANALYZE` executes the statement

Observed on a temp copy of five customers (`tt`):

```sql
BEGIN;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF) DELETE FROM tt;
--  Delete on tt (actual rows=0 loops=1) -> Seq Scan on tt (actual rows=5 loops=1)
SELECT count(*) FROM tt;      -- 0   (inside the transaction: rows really deleted)
ROLLBACK;
SELECT count(*) FROM tt;      -- 5
EXPLAIN (COSTS OFF) DELETE FROM tt;   -- plan only
SELECT count(*) FROM tt;      -- 5   (plain EXPLAIN deleted nothing)
```

So: plain `EXPLAIN` only plans; **`EXPLAIN ANALYZE` runs `INSERT`/`UPDATE`/`DELETE`/`MERGE` for real**, including triggers and side effects (sequences advance, notifications are queued, functions execute). Wrap it in `BEGIN ... ROLLBACK`, and be careful with functions that have external effects (Lesson 29). Locks taken are real too, and the statement can run as long as the query would.

## 4. The cost model

**[PG]** Each node's cost is computed from a few **parameters** (documented as arbitrary units, conventionally anchored on one sequential page read = 1.0). Defaults observed in `pg_settings`:

| Parameter | Default seen | Charged for |
|---|---|---|
| `seq_page_cost` | 1 | a page read sequentially |
| `random_page_cost` | 4 | a page read non-sequentially |
| `cpu_tuple_cost` | 0.01 | processing one row |
| `cpu_index_tuple_cost` | 0.005 | processing one index entry |
| `cpu_operator_cost` | 0.0025 | evaluating one operator/function |
| `parallel_setup_cost` | 1000 | starting parallel workers |
| `effective_cache_size` | 524288 (8 kB pages = 4 GB) | planner's assumption about OS+DB cache (affects index-scan estimates; not an allocation) |
| `work_mem` | 4096 (kB) | memory per sort/hash node before spilling |

### 4.1 A worked check (seq scan)

`orders` has 1,539 pages and 200,000 rows (`pg_class`):

```
total cost = pages × seq_page_cost + rows × cpu_tuple_cost
           = 1,539 × 1 + 200,000 × 0.01 = 3,539.00         (observed: cost=0.00..3539.00)
with a filter: + rows × cpu_operator_cost = 3,539 + 200,000 × 0.0025 = 4,039.00   (observed 4039.00)
customers: 103 + 10,000 × 0.01 = 203.00                     (observed 203.00)
```

The formulas reproduced three observed costs exactly. Index scan, sort, join and aggregate costs follow more elaborate formulas (documented in the source and in the optimizer chapter); I did not derive them.

### 4.2 What costs mean

- Costs are **estimates for comparison between plans of the same query**; they are not time. A cost of 4,039 does not mean 4,039 ms or any fixed time.
- The planner picks the **lowest estimated total** (or lowest startup+fraction for `LIMIT`, Lesson 34).
- Changing a parameter changes costs and sometimes the plan. On a scattered 200,000-row temp table, `v < 3000` was a Bitmap Heap Scan at **2,105.11**; with `random_page_cost = 1.1` the same plan was estimated at **1,697.11**: cheaper, but still the same plan. With `enable_bitmapscan = off` the planner chose a Seq Scan at **4,420.00** (so the plain Index Scan was estimated even higher). I did not find a setting that flipped this particular choice.
- `random_page_cost = 4` is a conservative default for spinning disks; on SSDs people often lower it, but the right value is workload-specific, and I did not benchmark any value. Never tune cost parameters without comparing real plans and buffers.

## 5. Estimated vs actual rows

The first thing to check in a slow plan. Observed:

- `orders WHERE status = 'paid' AND id < 1000`: estimated **688** rows, actual **699** (close).
- A temp table `cc(id, a, b)` with `a = b = id % 100` (perfectly dependent columns), `WHERE a = 5 AND b = 5`: estimated **9** rows, actual **1,000**: an underestimate of about **111×**. The planner multiplies the two selectivities (1% × 1%) as if they were independent. The remedy (extended statistics) is Lesson 36; I did not test it here.

A large estimate error at a lower node propagates upward and can change join order and join methods (Lesson 33's stale statistics example).

## 6. Loops, per-loop averages and "never executed"

In `EXPLAIN ANALYZE`, `actual rows` is **per loop** (an average, rounded). A nested-loop inner node with `rows=2 loops=3` produced about 6 rows in total (Lesson 34, 5.3). Observed in a parallel plan (`max_parallel_workers_per_gather = 2`, `orders WHERE total > 100`):

```
Finalize Aggregate (actual rows=1 loops=1)
  -> Gather (actual rows=2 loops=1)   Workers Planned: 1   Workers Launched: 1
       -> Partial Aggregate (actual rows=1 loops=2)
            -> Parallel Seq Scan on orders (actual rows=81620 loops=2)
                 Filter: (total > 100)   Rows Removed by Filter: 18380
```

Two loops (leader and one worker): 2 × 81,620 = 163,240 matching rows (estimate was 162,643) and 2 × 18,380 removed; 163,240 + 36,760 = 200,000. Always multiply by `loops`. Although I allowed two workers, the planner **planned one** (the table is small); parallel planning depends on table size and cost settings (documented). A node that is never reached (for example under a `One-Time Filter: false`, Lesson 34) shows `(never executed)`.

## 7. Buffers

`BUFFERS` reports **8 kB pages** touched, by node and cumulatively with the children:

- `shared hit` = found in `shared_buffers`; `shared read` = had to be requested from the OS (which may still be in the OS cache); `dirtied`/`written` = pages modified/written.
- `temp read/written` = spill files for sorts and hashes.

Observed: `SELECT * FROM orders ORDER BY total`:

| `work_mem` | Sort method | Buffers (Sort node) |
|---|---|---|
| 64 kB | `external merge  Disk: 8768kB` | `shared hit=1542, temp read=4355 written=4639` |
| 256 MB | `quicksort  Memory: 17551kB` | `shared hit=1539` |

The same query **spilled about 8.7 MB to temp files** at 64 kB and sorted fully in memory (17.5 MB) at 256 MB. The Seq Scan child showed `shared hit=1539` in both; the Sort node's `1542` includes its child's 1,539 (counts are cumulative). Spills are one of the most common avoidable costs; `work_mem` is **per node and per operation per connection**, so raising it globally can exhaust memory under concurrency (Lesson 37). I did not measure time for either run.

## 8. The reading procedure

1. Run `EXPLAIN (ANALYZE, BUFFERS)` (inside `BEGIN ... ROLLBACK` for DML).
2. Find the **expensive nodes** by actual rows × loops and buffers (and time, if you use it).
3. At each node compare **estimated vs actual rows**; the first big divergence is usually the root cause.
4. Look for: `Rows Removed by Filter` much larger than rows returned (poor index/predicate), `Heap Fetches` (visibility map, Lesson 30), sort/hash spills (`Disk`, `Batches > 1`), repeated inner scans (`loops` large), seq scans on big tables where a selective predicate exists.
5. Check **settings** and statistics freshness (`SETTINGS`, `ANALYZE`, Lesson 33).
6. Change one thing, re-run, compare buffers.

## 9. Design guidance

1. Use `EXPLAIN` while developing; use `ANALYZE, BUFFERS` on realistic data volumes.
2. Prefer buffer counts and row estimates to timings for teaching and for comparing runs; confirm time on the real system.
3. Treat cost as relative; do not compare costs across different queries.
4. Never `EXPLAIN ANALYZE` a destructive statement outside a rolled-back transaction.
5. Keep a record of plans for critical queries so regressions are visible (Lesson 37, `auto_explain`).
6. Change cost parameters only with evidence; prefer fixing statistics and indexes first.

## 10. Hands-on

**10.1** Compute the seq scan cost of `orders` and `customers` from `pg_class` and the cost parameters; compare with `EXPLAIN`.
**10.2** Run `EXPLAIN (ANALYZE, BUFFERS)` on an indexed lookup, a seq scan and a bitmap scan; identify cost, rows, actual rows and buffers.
**10.3** Reproduce the `DELETE` experiment on a temp table inside `BEGIN ... ROLLBACK`.
**10.4** Create `cc` and compare estimated and actual rows for `a = 5`, `b = 5` and both.
**10.5** Sort `orders` with `work_mem` of 64 kB and 256 MB; record the sort method and temp buffers.
**10.6** Run a parallel plan with `max_parallel_workers_per_gather = 2` and reconcile `loops × rows` with the total.
**10.7** Use `SETTINGS`, `VERBOSE`, `GENERIC_PLAN` and `FORMAT JSON`.

## 11. Incorrect examples

```sql
-- 1. Running EXPLAIN ANALYZE on production DML without a transaction
EXPLAIN ANALYZE DELETE FROM orders WHERE status = 'cancelled';   -- really deletes

-- 2. Reading actual rows as totals
-- "Parallel Seq Scan actual rows=81620 loops=2": total is 163,240, not 81,620

-- 3. Treating cost as milliseconds
-- cost=0.00..4039.00 is not 4 seconds

-- 4. Raising work_mem globally to fix one sort
SET work_mem = '256MB';   -- per sort node per connection: can exhaust memory

-- 5. Comparing the costs of two different queries to say which is "faster"
```

## 12. Common misconceptions

- "`EXPLAIN` shows what happened." Only the `ANALYZE` actual columns do; plain `EXPLAIN` is a forecast.
- "`EXPLAIN ANALYZE` is read-only." It runs the statement (observed).
- "Cost is time." It is a relative estimate in arbitrary units (formula verified above).
- "The planner is wrong when it uses a seq scan." Often the estimate is right (Lessons 30, 33).
- "Fewer estimated rows = faster plan." Wrong estimates produce bad plans (9 vs 1,000).
- "Buffers are only reads." They include hits, dirtied pages and temp I/O.

## 13. Performance and security implications

- **Performance:** `EXPLAIN ANALYZE` costs as much as running the query; per-node timing adds overhead on some systems (documented; hence `TIMING OFF`). Spills and wrong estimates are the most common visible problems.
- **Security:** plan text can reveal table, column and index names, literal values and row counts; treat shared plan output like query logs (Lesson 49). `EXPLAIN ANALYZE` needs the same privileges as the statement and executes it (so triggers and `SECURITY DEFINER` functions run); on shared systems, granting developers the ability to run it on production writes is a risk. `auto_explain` (an extension, not tested here) logs plans automatically and can also log literals.

## 14. Connections

- Lesson 15 (join algorithms in plans) · Lesson 28 (temporary objects and WAL) · Lesson 29 (functions with side effects) · Lesson 30 (scan types, buffers) · Lesson 33 (stale estimates, usage) · Lesson 34 (pipeline, startup vs total, loops) · Lesson 36 (statistics, extended statistics) · Lesson 37 (generic plans, `work_mem` practice, `auto_explain`, slow-query analysis) · Lesson 44 (shared buffers, WAL) · Lesson 47 (parallelism, partitions) · Lesson 49 (logs and literals).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Name the three numbers inside `(cost=a..b rows=r width=w)` and what each means.
- B2. What is the difference between `Filter` and `Index Cond`?
- B3. What does `loops=3` mean for an `actual rows=2` node?

**Predict the output**
- P1. A table has 5,000 pages and 400,000 rows. With default cost parameters, what is the estimated cost of `SELECT * FROM t` (a seq scan, no filter)? With `WHERE x > 5` (one operator per row)?
- P2. `EXPLAIN DELETE FROM t` vs `EXPLAIN ANALYZE DELETE FROM t`: which deletes rows?
- P3. A Sort node shows `Sort Method: external merge Disk: 8768kB`. What does it say about `work_mem` and what do you expect in `temp read/written`?

**Query correction**
- Q1. A teammate pastes `Parallel Seq Scan ... actual rows=81620 loops=2` and says the query returns 81,620 rows. Correct them.
- Q2. A report runs `EXPLAIN ANALYZE UPDATE ...` on production to "just look". What's wrong and what is safer?
- Q3. Someone sets `random_page_cost = 1` for the whole server because one plan improved. Give two risks.

**Intermediate (lab)**
- I1. Create two perfectly dependent columns and a third independent one; compare estimated vs actual rows for each pair of predicates; tabulate the error factors.
- I2. For `ORDER BY` on a 1,000,000-row table, find the smallest `work_mem` at which the sort stays in memory; report your sort method, memory, and temp buffers for three values.
- I3. Write the formula for a bitmap heap scan cost from the documentation and check whether your plan's numbers match; state where they do not.

**Advanced**
- A1. Find a query where the plan with the lowest estimated cost reads more buffers than a plan from `enable_*` experiments; explain the mismatch.
- A2. Show how `Rows Removed by Filter` and `Heap Fetches` guide different index fixes.

**Debugging**
- D1. A query plan shows estimates of 1 row and actual 500,000 under a Nested Loop. What happens at run time and what do you check first?
- D2. After `ANALYZE`, a plan changes from a seq scan to an index scan and the query gets slower. List investigation steps.

**Interview**
- V1. How do you read a plan?
- V2. Why is `EXPLAIN ANALYZE` dangerous on DML?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Startup cost, total cost (planner units); estimated rows returned; estimated average row width in bytes.
**B2.** `Index Cond` narrows the index search; `Filter` discards rows after they were fetched.
**B3.** The node ran 3 times, about 2 rows each (about 6 in total).
**P1.** 5,000 × 1 + 400,000 × 0.01 = 9,000; with the filter, + 400,000 × 0.0025 = 10,000.
**P2.** Only `EXPLAIN ANALYZE` (observed on `tt`).
**P3.** The sort needed more than `work_mem` and spilled to temp files; expect non-zero `temp read` and `temp written` buffers (observed 4355/4639 for the 8,768 kB spill).
**Q1.** Multiply by `loops`: about 163,240 (the estimate was 162,643).
**Q2.** It really updates rows; use `BEGIN; EXPLAIN (ANALYZE) ...; ROLLBACK;` on a copy, or plain `EXPLAIN`.
**Q3.** Plans for other queries may switch to index scans that read far more pages when the cache is cold; the effect depends on hardware and workload; and you changed behaviour for everything, not just the one query.
**I1.** Expect the independent pair to estimate well and the dependent pair to underestimate by about the number of distinct values (about 100× observed for 100 values).
**I2.** Expect the in-memory threshold above the data size in the sort (observed 17.5 MB for 200,000 rows); report your numbers.
**I3.** Compare the heap and index parts separately; differences come from correlation and cache assumptions (not verified here).
**A1.** Costs rest on estimates and assumptions about caching and random vs sequential I/O; buffers are a measure of what happened; the mismatch points to estimates or parameters (Lesson 36).
**A2.** Many removed rows suggest a more selective index or a different predicate form; non-zero heap fetches suggest vacuum/visibility map work (Lesson 45).
**D1.** The inner side runs 500,000 times instead of once; check statistics (`ANALYZE`, correlated columns, Lesson 36), then join method and indexes.
**D2.** Compare buffers before and after, check estimates vs actual, caching state, whether the new plan is a different row estimate or a different layout assumption, and test with `enable_*` to compare costs.
**V1.** Bottom-up; compare estimated and actual rows per node; multiply by loops; check buffers and spills; find the first big divergence.
**V2.** It executes the statement and its side effects.

</details>

## 16. Interview preparation

**Q1. "What do the numbers in EXPLAIN mean?"** Estimated startup and total cost (relative units), rows and width; with ANALYZE the actual rows and loops. *Evaluates:* basics.
**Q2. "How is a seq scan cost computed?"** Pages times `seq_page_cost` plus rows times `cpu_tuple_cost` (plus operators for filters); verified 3,539 for `orders`. *Evaluates:* cost model.
**Q3. "Why do estimates go wrong?"** Stale or missing statistics, correlated columns, expressions, parameters (Lesson 36). *Evaluates:* diagnosis.
**Q4. "What does BUFFERS add?"** Shared hit/read/dirtied/written and temp I/O, cumulative per node. *Evaluates:* I/O reasoning.
**Q5. "What does a sort spill look like?"** `external merge Disk: NkB` and temp buffers; fix by query, index or `work_mem` with care. *Evaluates:* memory awareness.
**Q6. "Is EXPLAIN ANALYZE safe?"** Not for DML outside a rolled-back transaction; it executes. *Evaluates:* operational care.
**Q7. "How do you compare two plans?"** Same query, same data, estimated and actual rows, buffers, then time. *Evaluates:* method.

## 17. Practical challenge

Build a **plan-reading report** for three Meridian queries of your choice (one selective lookup, one aggregation over `orders`, one join across `customers`, `orders` and `order_items`):

1. Plain `EXPLAIN`, then `EXPLAIN (ANALYZE, BUFFERS)` (inside `BEGIN ... ROLLBACK` if DML).
2. For each node: estimated rows, actual rows, loops, buffers.
3. Reconcile each seq scan's cost with the formula from Section 4.1.
4. Identify the single most expensive node and the first estimate that diverges.
5. Change **one** thing (index, `ANALYZE`, `work_mem`, query rewrite) and re-measure; keep both plans.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the cost formula checks (`orders`, `customers`), `EXPLAIN ANALYZE` on lookup, hash join and parallel plans, the sort spill comparison, the correlated-column estimate error and the `DELETE` experiment. **Not run:** the three-query report on Meridian as specified, and any single-change before/after (indexes, `ANALYZE`) apart from the sort `work_mem` pair. A good answer shows a table per query (node, estimate, actual, loops, buffers), the formula check, the first divergence with its likely cause (statistics, layout, predicate form), and a before/after comparison that changes one variable.

</details>

## 18. Key takeaways

- A plan is a **tree**; read from the leaves up; each node's cost includes its children.
- **Plain `EXPLAIN` plans; `EXPLAIN ANALYZE` executes** (the `DELETE` removed rows inside the transaction until rollback).
- **Costs are formulas on parameters:** `orders` seq scan = 1,539 × 1 + 200,000 × 0.01 = 3,539; with a filter 4,039; `customers` 203: all matched exactly.
- **Estimated vs actual rows** is the main diagnostic: 688 vs 699 (fine), 9 vs 1,000 (dependent columns).
- **Multiply by `loops`** (81,620 × 2 = 163,240).
- **Buffers show spills:** 64 kB `work_mem` gave `external merge Disk: 8768kB` (temp 4355/4639); 256 MB gave an in-memory quicksort.
- Lowering `random_page_cost` to 1.1 reduced a plan's estimated cost (2,105.11 → 1,697.11) without changing the plan here.
- `SETTINGS`, `VERBOSE`, `GENERIC_PLAN` and `FORMAT JSON` make plans reproducible and shareable.

## 19. References

- PostgreSQL documentation, `EXPLAIN` and Using `EXPLAIN`: <https://www.postgresql.org/docs/current/sql-explain.html>, <https://www.postgresql.org/docs/current/using-explain.html>
- Planner cost constants: <https://www.postgresql.org/docs/current/runtime-config-query.html#RUNTIME-CONFIG-QUERY-CONSTANTS>
- How the planner uses statistics (row estimation examples): <https://www.postgresql.org/docs/current/planner-stats-details.html>
- Resource consumption (`work_mem`, temp files): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
- Parallel query: <https://www.postgresql.org/docs/current/parallel-query.html>
- `auto_explain`: <https://www.postgresql.org/docs/current/auto-explain.html>
