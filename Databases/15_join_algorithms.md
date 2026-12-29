---
layout: default
title: "Lesson 15 — Nested Loop, Hash and Merge Joins in PostgreSQL"
---

# Lesson 15 — Nested Loop, Hash and Merge Joins in PostgreSQL

**Module 6 — Joins and Relationships** · Lesson 3 of 3
**Prerequisites:** Lessons [09](09_filtering_predicates_pattern_matching.md) (sargability, selectivity), [10](10_sorting_and_pagination.md) (sort nodes, `work_mem`), [13](13_join_fundamentals.md)–[14](14_outer_semi_anti_joins.md) (join semantics, semi/anti joins). Meridian v2.1 loaded (Lesson 13, Section 5).
**Next:** Lesson 16 — Scalar, Correlated and Non-Correlated Subqueries; `ANY`/`ALL` (see [roadmap](00_roadmap.md)).

**Scope:** *how* PostgreSQL executes a join. The three physical join algorithms (nested loop, hash join, merge join), the variants you will meet in plans (index nested loop, `Memoize`, `Materialize`, hash batches, explicit sorts), how to read a join plan (`loops`, `actual rows`, `Rows Removed by Join Filter`), why a foreign key column usually needs an index, and which planner settings are safe for *experiments*. Statistics, cost models and plan debugging in depth are Module 13; index design is Module 12.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** every plan below was **produced by running the lab on PostgreSQL 16.15**. To remove noise from parallelism I ran the experiments with `SET max_parallel_workers_per_gather = 0;`, so you will not see `Gather` nodes unless you leave parallelism on. I used `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`: row counts, loops and node types, **no timings**, so no performance claim is made anywhere. "Which join is faster" is something you must measure on your data; here you learn to read *what the engine did and how much work it did*. Your version (17+), settings, statistics and hardware can produce different plans: reproduce the reasoning, not the exact text.

---

## 0. Retrieval warm-up

1. In `A JOIN B ON a.k = b.k`, what must be true about the data for the output to have more rows than either input? (Lesson 13)
2. What is a sargable predicate, and what does it allow the engine to do instead of scanning? (Lesson 09)
3. What does `Sort Method: external merge` tell you, and which setting controls it? (Lessons 10–11)
4. Why does `NOT IN (subquery)` plan differently from `NOT EXISTS`? (Lesson 14)

## 1. Intuition

A join must find, for each row on one side, the rows on the other side that satisfy the condition. There are only three basic strategies for doing that:

| Strategy | Idea | Everyday analogy |
|---|---|---|
| **Nested loop** | for each row of one input, look for partners in the other | for each customer on your list, look up their file in the cabinet |
| **Hash join** | build a hash table of one input, then probe it with each row of the other | sort the cabinet into labeled boxes once, then drop each new customer into the right box |
| **Merge join** | sort both inputs on the join key and walk them in step | two alphabetized lists, walk down both |

None is "the best". The planner estimates the cost of each (from table and index sizes, statistics and `work_mem`) and picks the cheapest *by its estimate*. Your job as an engineer is to understand what each strategy needs, so you can give the planner what it needs (indexes, accurate statistics, enough memory, a query without blockers) and recognize when an estimate went wrong.

The join *type* (inner, left, semi, anti, full) and the join *algorithm* are independent choices: the plan node is named for both: `Hash Left Join`, `Merge Semi Join`, `Nested Loop Anti Join`, and so on.

## 2. The three algorithms

### 2.1 Nested loop **[PG]**

For each row of the **outer** input, scan the **inner** input for matches.

```
for each row r in OUTER:
    for each row s in INNER such that cond(r, s):
        emit (r, s)
```

Cost: roughly (rows of outer) × (cost of one inner lookup). Whether that is cheap depends entirely on how the inner side is searched:

**(a) Inner side is an index lookup: the "index nested loop".** Excellent when the outer side is small and the inner side has an index on the join column. Verified on the lab after `CREATE INDEX orders_customer_idx ON orders (customer_id)` (customer 7 has 20 orders):

```
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT c.name, o.id FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.id = 7;

 Nested Loop (actual rows=20 loops=1)
   ->  Index Scan using customers_pkey on customers c (actual rows=1 loops=1)
         Index Cond: (id = 7)
   ->  Bitmap Heap Scan on orders o (actual rows=20 loops=1)
         Recheck Cond: (customer_id = 7)
         Heap Blocks: exact=20
         ->  Bitmap Index Scan on orders_customer_idx (actual rows=20 loops=1)
               Index Cond: (customer_id = 7)
```

For five customers (`WHERE c.id < 6`) the inner side runs **five times**: `Bitmap Heap Scan on orders o (actual rows=20 loops=5)`, 100 rows in total.

**(b) Inner side is a full scan: the costly form.** Without that index, the very same query was planned as:

```
 Nested Loop (actual rows=20 loops=1)
   ->  Index Scan using customers_pkey on customers c (actual rows=1 loops=1)
         Index Cond: (id = 7)
   ->  Seq Scan on orders o (actual rows=20 loops=1)
         Filter: (customer_id = 7)
         Rows Removed by Filter: 199980
```

Still a nested loop, but the inner side reads **all 200,000 orders** to find 20 (`Rows Removed by Filter: 199980`). That is fine for one customer; with five, the scan would repeat five times, and for thousands of customers the planner would (correctly) abandon this shape.

**(c) `Memoize` [PG 14+]:** when the outer side repeats the same lookup key many times, PostgreSQL can cache the inner results. Verified for `order_items JOIN products ON p.id = i.product_id` with hash and merge joins disabled for the experiment: 4,001 lookups but only **60** distinct products:

```
 Nested Loop (actual rows=4001 loops=1)
   ->  Seq Scan on order_items i (actual rows=4001 loops=1)
   ->  Memoize (actual rows=1 loops=4001)
         Cache Key: i.product_id
         Hits: 3941  Misses: 60  Evictions: 0  Overflows: 0  Memory Usage: 7kB
         ->  Index Only Scan using products_pkey on products p (actual rows=1 loops=60)
```

The inner index scan ran **60** times, not 4,001. With `SET enable_memoize = off` the same shape ran the inner scan 4,001 times (`loops=4001`).

**(d) `Materialize`:** the inner side is read once and kept in memory so it can be re-scanned cheaply. Typical with **non-equality joins**. The tier join of Lesson 13 (`orders o JOIN tiers t ON o.total >= t.lo AND o.total < t.hi`) is only possible as a nested loop:

```
 Nested Loop (actual rows=200000 loops=1)
   Join Filter: ((o.total >= t.lo) AND (o.total < t.hi))
   Rows Removed by Join Filter: 400000
   ->  Seq Scan on orders o (actual rows=200000 loops=1)
   ->  Materialize (actual rows=3 loops=200000)
         ->  Seq Scan on tiers t (actual rows=3 loops=1)
```

200,000 × 3 = **600,000 pairs examined**; 200,000 kept; **400,000 removed by the join filter**. That count of examined pairs *is* the cost of this join. It stays acceptable only because the inner side has 3 rows.

**Nested loop is the only algorithm that can run any join condition** (inequalities, ranges, arbitrary functions) **and every join type except `FULL`** (`FULL JOIN` needs hashable or mergeable conditions, Lesson 14). It is also the only algorithm that can use a *parameterized* inner index scan, and it starts returning rows immediately, which suits `LIMIT` queries.

### 2.2 Hash join **[PG]**

1. **Build:** read one input (normally the smaller) and build an in-memory hash table keyed on the join column.
2. **Probe:** read the other input, hash each row's key and look for matches.

```
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.country = 'CO';

 Aggregate (actual rows=1 loops=1)
   ->  Hash Join (actual rows=40000 loops=1)
         Hash Cond: (o.customer_id = c.id)
         ->  Seq Scan on orders o (actual rows=200000 loops=1)
         ->  Hash (actual rows=2000 loops=1)
               Buckets: 2048  Batches: 1  Memory Usage: 87kB
               ->  Seq Scan on customers c (actual rows=2000 loops=1)
                     Filter: (country = 'CO'::text)
                     Rows Removed by Filter: 8000
```

(This is the plan *before* the index on `orders.customer_id` existed; see Section 4 for what changed.) Reading it: the **Hash** child is the **build** side (2,000 Colombian customers, 87 kB); the first child, the 200,000-row `orders` scan, is the **probe** side, read once. Each input is read **once**.

Properties:

- **Equality only.** Hashing needs `=`-type conditions (`Hash Cond`). Inequalities cannot be hashed.
- **Memory-bound.** If the hash table does not fit in `work_mem` (more precisely, the memory limit for hash nodes), PostgreSQL splits the work into **batches** that are processed from temporary files. Verified with `SET work_mem = '64kB'` on `orders JOIN customers` (10,000 customers): `Buckets: 4096 Batches: 8 Memory Usage: 75kB`, versus `Buckets: 16384 Batches: 1 Memory Usage: 480kB` with the default. Same results, more disk I/O. `Batches: 1` is the good case; seeing many batches means the build side did not fit.
- Needs no ordering or index, so it is the usual choice for joining **large unsorted inputs** when most rows participate.
- It produces no output until the build side is complete (a "startup cost"), which matters for `LIMIT` queries.

### 2.3 Merge join **[PG]**

Both inputs are sorted on the join key and read in step, like merging two sorted lists. The sort can come from an **index** or an explicit **Sort** node. To demonstrate (hash and nested loop disabled for the experiment) on the same query:

```
 Aggregate (actual rows=1 loops=1)
   ->  Merge Join (actual rows=40000 loops=1)
         Merge Cond: (o.customer_id = c.id)
         ->  Index Only Scan using orders_customer_idx on orders o (actual rows=200000 loops=1)
         ->  Sort (actual rows=2000 loops=1)
               Sort Key: c.id
               Sort Method: quicksort  Memory: 49kB
               ->  Seq Scan on customers c (actual rows=2000 loops=1)
                     Filter: (country = 'CO'::text)
```

The `orders` side arrives **already ordered** from the index; the customers side needed a `Sort`. When *both* sides can be read in order from indexes (for example `orders.id = order_items.order_id`, two primary keys), the merge join needs no sort at all; the lab planner chose exactly that, `Merge Join` over `Index Only Scan using orders_pkey` and `Index Only Scan using order_items_pkey`.

Properties: **equality (merge-joinable) conditions only**; efficient for large inputs that are already sorted or must be sorted for another reason (an `ORDER BY` on the join key, a `GROUP BY`); emits rows in join-key order; handles `FULL` joins.

### 2.4 Summary

| | Nested loop | Hash join | Merge join |
|---|---|---|---|
| Conditions | any | equality | equality (sortable) |
| Needs | small outer side, and an index (or small inner) on the inner side | memory for the build side (else batches) | sorted inputs (index or Sort) |
| Join types | all except `FULL` | all (incl. `FULL`) | all (incl. `FULL`) |
| Inner side read | once per outer row (or cached by `Memoize`/`Materialize`) | once | once |
| First row | immediately | after the build | after sorting (unless presorted) |
| Typical sweet spot | few outer rows + indexed inner; non-equi joins on a tiny inner | big unsorted equi-joins | big pre-sorted equi-joins; outputs that must be sorted |

## 3. Reading a join plan

A join node has two children. The **first child is the outer** side and the **second the inner** side (for a `Hash Join`: first = probe, second = `Hash` build). Read these fields:

- **`actual rows` × `loops`:** the total rows produced by a node is `actual rows` (per loop) × `loops`. `Index Only Scan ... (actual rows=20 loops=2000)` means 2,000 lookups returning 20 rows each = 40,000 rows. **A big `loops` on the inner side of a nested loop is the signature of repeated work.**
- **`Rows Removed by Filter` / `Rows Removed by Join Filter`:** rows that were visited and discarded. Large numbers show where work is wasted (a scan that should have used an index; a non-equi join that tests many pairs).
- **Estimated vs actual rows:** with costs enabled, compare `rows=` (the estimate) with `actual rows`. On the lab, `status = 'pending'` orders joined to Colombian customers showed `Seq Scan on orders ... rows=9700` estimated vs `rows=10000` actual, and the join `rows=1940` estimated vs `rows=2000` actual: close, so the planner's choice was based on good information. Estimates that are *orders of magnitude* off are the classic root cause of bad join choices (Module 13).
- **`Batches`, `Memory Usage`, `Sort Method`:** memory behavior (Sections 2.2, 2.3).
- **`Heap Fetches` on an `Index Only Scan`:** `0` means the visibility map let the scan avoid the table; larger numbers mean it still visited the table (depends on vacuum, Module 16).

Because the plan is a tree, you read it from the **innermost, deepest nodes outward**; the top node is the final result.

## 4. Foreign key columns usually need an index **[PG]**

PostgreSQL creates an index for a `PRIMARY KEY` or `UNIQUE` constraint, but **not** for the referencing side of a foreign key (Lesson 01). `orders.customer_id` references `customers.id`; the *parent* side (`customers.id`) is indexed by its primary key, the *child* side is not.

What that costs, in the lab (200,000 orders, 10,000 customers):

| Query | Without index on `orders.customer_id` | With `orders_customer_idx` |
|---|---|---|
| One customer's orders (`c.id = 7`) | Nested Loop; `Seq Scan on orders` (`Rows Removed by Filter: 199980`) | Nested Loop; `Bitmap Index Scan` on the index, 20 rows |
| Orders of 2,000 Colombian customers (count) | `Hash Join`, one pass over `orders` | `Nested Loop` with `Index Only Scan` on the new index, `loops=2000` |

The second row is a lesson in **not assuming**: with the index available, the planner *chose* a nested loop of 2,000 index lookups instead of the single-pass hash join. Whether that is better depends on your hardware and caching, and I made no timing measurement; what matters is that the index gave the planner a real alternative, and that for the highly selective query the difference between "read 200,000 rows to find 20" and "read 20" is obvious from the plan alone. Verify choices with your own timing (`EXPLAIN (ANALYZE, BUFFERS)`, Module 13), not with the plan shape alone.

The index is not free: it occupies space (about 191 pages of 8 kB, roughly 1.5 MB, on this 200,000-row table, from `pg_class.relpages`), and every `INSERT`/`UPDATE` of `customer_id` and every `DELETE` must maintain it. The second big reason to index a foreign key is **parent-side operations**: deleting or updating a parent key (`customers.id`) makes PostgreSQL look for referencing child rows, and without a child-side index that check scans the child table (Lessons 23 and Module 12).

Rule: **index foreign key columns that are used for joins, filtered on, or whose parent rows are deleted/updated**; skip it for tiny tables and for FK columns never queried. Design with a measured workload (Module 12).

## 5. Planner settings: for experiments only

The `enable_*` settings (`enable_nestloop`, `enable_hashjoin`, `enable_mergejoin`, `enable_memoize`, `enable_seqscan`, `enable_indexscan`, ...) **discourage** a plan type (they add a huge cost; they do not forbid it) and exist so you can *see an alternative plan* and compare. The experiments in this lesson used them in a session:

```sql
SET enable_hashjoin = off; SET enable_mergejoin = off;     -- see the nested-loop plan
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT ...;
RESET enable_hashjoin; RESET enable_mergejoin;
```

**Never "fix" production by turning these off globally.** If forcing a method is faster, the real problem is upstream: missing index, stale or insufficient statistics, a predicate that blocks index use, or too little `work_mem`. Fix that (Modules 12–13). Related, legitimate knobs: `work_mem` (and `hash_mem_multiplier`, which scales the memory allowed for hash tables), `join_collapse_limit`/`from_collapse_limit` (how freely explicit joins are reordered, Lesson 13), and parallelism settings (`max_parallel_workers_per_gather`).

**Join order matters as much as the algorithm:** with several tables the planner chooses the order that keeps intermediate results small (start from the most selective filter). It estimates sizes from statistics; if it believes a filter is selective and it is not, a nested-loop plan chosen for a "tiny" intermediate result can run enormous numbers of loops. The visible symptom is again `loops` far above expectations.

## 6. Join types in plans: a recap

Outer, semi and anti joins use the same algorithms with different semantics (verified shapes on 16.15):

- `LEFT JOIN customers/orders` appeared as **`Hash Right Join`**: the planner built the hash on the smaller side and swapped the roles; the result is the same.
- `NOT EXISTS` appeared as **`Hash Anti Join`**, `EXISTS`/`IN` as **`Merge Semi Join`** (two sorted primary keys) or a hash semi join elsewhere.
- `FULL JOIN` appeared as **`Hash Full Join`**.
- A `WHERE` filter on the optional side reduced a left join to a plain **`Hash Join`** (Lesson 14).

So the join *name* in the plan encodes both the type (`Left`, `Right`, `Full`, `Semi`, `Anti`) and the algorithm (`Nested Loop`, `Hash`, `Merge`).

## 7. Hands-on

Use `SET max_parallel_workers_per_gather = 0;` in your session to match the plans shown. Use `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`.

**7.1 No index, small outer:** run the `c.id = 7` query before creating any index on `orders.customer_id`; find `Rows Removed by Filter`.

**7.2 With index:** `CREATE INDEX orders_customer_idx ON orders (customer_id); ANALYZE orders;` rerun 7.1 and the `c.id < 6` variant; compare `loops`.

**7.3 Hash join:** run the Colombian-customers count; find the `Hash` node, `Buckets`, `Batches`; then `SET work_mem = '64kB'` and run `orders JOIN customers` (all customers); observe `Batches`. `RESET work_mem`.

**7.4 Merge join:** with `SET enable_hashjoin = off; SET enable_nestloop = off;` produce a merge join for the Colombian query; note the `Sort` and the presorted index scan; `RESET` both.

**7.5 Memoize:** `order_items JOIN products` with `SET enable_hashjoin = off; SET enable_mergejoin = off;`; record `Hits`/`Misses`; repeat with `SET enable_memoize = off`; compare the inner `loops`.

**7.6 Non-equi join:** create `tiers` as in Lesson 13, `ANALYZE tiers`, and explain the tier join; compute pairs examined = `rows kept + Rows Removed by Join Filter`.

**7.7 Estimates:** run the pending-orders/Colombian-customers join with `EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)` (costs on) and compare each node's `rows=` to `actual rows`.

## 8. Incorrect examples

```sql
-- 1. Forcing a join method globally
ALTER SYSTEM SET enable_nestloop = off;           -- hides a missing index/statistics problem

-- 2. Assuming the index on the parent column covers the child side
SELECT ... FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.id = 7;   -- needs an index on orders(customer_id)

-- 3. Hash join on an inequality (impossible) / expecting it
... JOIN tiers t ON o.total >= t.lo AND o.total < t.hi                              -- nested loop only

-- 4. Reading only the top node of a plan
-- "Hash Join, fine" while the inner scan below reports loops=2000000

-- 5. Comparing plan shapes instead of measurements
-- "Nested loop with index beats hash join" claimed without running EXPLAIN (ANALYZE, BUFFERS) on realistic data

-- 6. Joining on mismatched types so the index cannot be used
... JOIN orders o ON o.customer_id::text = c.id::text                               -- casts on both sides block the index

-- 7. Tiny work_mem for a big analytic job
SET work_mem = '64kB'; SELECT ... big join ...                                      -- batches/spills

-- 8. Trusting a plan from a small dev table for production
```

## 9. Common misconceptions

- "Nested loops are always slow." They are the best choice for a few outer rows with an indexed inner side, and the only choice for non-equality joins.
- "Hash joins are always fast." They need memory for the build side; once they spill into batches they do more I/O.
- "Merge joins are obsolete." They shine when inputs are already ordered, or the result must be ordered anyway.
- "The planner picks the order I write joins in." For inner joins it reorders them (Lesson 13).
- "A foreign key creates an index." Only the referenced side is indexed (via its key).
- "`enable_nestloop = off` forbids nested loops." It only makes them very expensive in cost; if there is no alternative the planner still uses one.
- "A `Seq Scan` in a plan is a bug." Reading all of a small table, or most of a big one, is often the right plan (Lesson 09).
- "Same query, same plan." Plans depend on statistics, parameters, `work_mem`, version and data volume.

## 10. Performance and security implications

1. **`work_mem` is per plan node, per query, per parallel worker, per connection.** A query with several hash joins and sorts can use many multiples of it; a large global value on a busy server risks out-of-memory (Module 13/18). Raise it per session or role for specific heavy jobs.
2. **Accurate statistics drive join choices.** After bulk loads, run `ANALYZE` (the lab scripts do). Autovacuum's analyze may lag (Module 16).
3. **Row explosion defenses:** `statement_timeout`, `lock_timeout`, and reviewing `EXPLAIN` for `loops` explosions before running a new analytic query in production.
4. **Do not run `EXPLAIN ANALYZE` on data-modifying statements casually**: it *executes* them. Use a transaction with `ROLLBACK` (Lesson 04) or test on a copy.
5. **Information exposure:** `EXPLAIN` output can reveal table names, filter values and estimated row counts; restrict who can run it against sensitive schemas, and be careful pasting plans into public tickets (Module 17).
6. A user-influenced join condition or sort can force expensive plans (an intentional or accidental denial of service). Allowlist user-controlled parts (Lessons 09–10).

## 11. Connections

- Lesson 09 (selectivity, sargable predicates) → why the inner index scan can be used. Lesson 10 (`Sort`, `work_mem`) → merge-join sorts. Lesson 11 (hash aggregate batches) → hash join batches use the same memory idea. Lessons 13–14 (join semantics) → this lesson gives their execution.
- Lesson 16–18 (subqueries, CTEs, `LATERAL`: parameterized nested loops) · Module 12 (B-tree, covering, partial indexes; FK indexes) · Module 13 (statistics, estimates, `EXPLAIN (ANALYZE, BUFFERS)`, plan debugging) · Module 15 (visibility, `Heap Fetches`) · Module 16 (vacuum, visibility map, parallel query) · Lesson 23 (FK actions and why child indexes matter).

## 12. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1 and `SET max_parallel_workers_per_gather = 0;`.

**Beginner**
- B1. Name the three physical join algorithms and one condition type each can and cannot handle.
- B2. In a plan, which child of a `Nested Loop` is the outer side? What does `loops=2000` on the inner child mean?
- B3. Why does PostgreSQL not create an index on `orders.customer_id` automatically?

**Predict the plan**
- P1. `SELECT ... FROM employees e JOIN departments d ON d.id = e.department_id` on Meridian v1 (6 and 4 rows): which join algorithm would you expect, and would an index matter? Check with `EXPLAIN`.
- P2. Without any index on `orders.customer_id`, predict the join method for "all orders of customer 7" and for "all orders of all customers". Verify both.
- P3. `SELECT ... FROM orders o JOIN order_items i ON i.order_id = o.id ORDER BY o.id`: which join method and why might no `Sort` be needed?
- P4. For `orders o JOIN tiers t ON o.total >= t.lo AND o.total < t.hi` predict the number of rows removed by the join filter and verify with `EXPLAIN ANALYZE`.

**Query correction**
- Q1. A colleague "optimized" a slow report with `SET enable_hashjoin = off` in the application's connection setup, and now other reports are slow. Explain, and give a diagnostic path.
- Q2. `SELECT ... FROM customers c JOIN orders o ON lower(o.customer_id::text) = lower(c.id::text);` is slow. Why can't any algorithm do better than scanning, and what is the fix?
- Q3. The plan for a join shows `Hash ... Batches: 64`. What does it mean, and what are three remedies?

**Intermediate (lab)**
- I1. Compare the plans for "orders of customer 7" before and after creating `orders_customer_idx`; document `loops`, `Rows Removed by Filter` and node types. Then do the same for "orders of customers with id < 2000".
- I2. For the `order_items JOIN products` query, find the `Memoize` hit ratio with and without a `WHERE p.category = 'books'`, and explain why the `Memoize` node reports `actual rows=0` (it is an average per loop).
- I3. Produce hash, merge and nested-loop plans for the Colombian-customers count using only `enable_*` settings; for each, write down what the inputs cost to read (rows scanned, sorted, hashed).

**Schema/design**
- S1. A `shipments` table references `orders(id)` and gets one row per order; it is queried by `order_id` and by `shipped_at` range, and rows are deleted from `orders` monthly. Decide which indexes to create (FK index, range index), justify each with queries and delete behavior, and discuss write cost.

**Performance diagnosis**
- D1. A report slowed from seconds to hours after the data doubled. The plan shows a `Nested Loop` whose inner `Seq Scan` has `loops=450000`. Explain, give the likely cause (stale statistics or missing index) and the sequence of checks (`ANALYZE`, estimated vs actual rows, `EXPLAIN (ANALYZE, BUFFERS)`), and what you would **not** do.

**Advanced**
- A1. Explain why a `LIMIT 10` query might prefer a nested loop while the same query without `LIMIT` prefers a hash join; use the "first row" property. Design an experiment that shows both plans on the lab data.
- A2. For a three-table join, explain how the planner's join order choice affects `loops`; construct (on paper) a case where a wrong cardinality estimate on the first join causes a nested loop with millions of inner loops, and state which statistic or constraint you would fix.

**Expert**
- E1. Explain `hash_mem_multiplier` and why hash-based nodes may be allowed more memory than sorts; describe how you would size memory for a reporting role that runs 5 concurrent queries, each with 3 hash joins and 2 sorts, on a server with a fixed RAM budget. State what you would measure first and what you would refuse to assume.

**Debugging challenge.** Find five problems:

```
Nested Loop  (actual rows=5000 loops=1)
  -> Seq Scan on events e  (actual rows=2500 loops=1)
  -> Seq Scan on sessions s  (actual rows=2 loops=2500)
       Filter: (s.id = e.session_id)
       Rows Removed by Filter: 99998
```
(a) What is wrong with the shape of this plan? (b) What is the evidence in the numbers? (c) What index would you create? (d) Which statistic would you check if the planner believed `events` had 3 rows? (e) Why would turning off nested loops globally be the wrong remedy?

## 13. Interview preparation

**Q1. "What join algorithms does PostgreSQL use, and when does each win?"** Nested loop (few outer rows + indexed inner, or non-equi joins), hash join (large unsorted equi-joins, memory-bound), merge join (large presorted inputs or sorted output needed). The planner chooses by estimated cost. *Evaluates:* fundamentals.

**Q2. "How do you tell from `EXPLAIN ANALYZE` that a join is doing too much work?"** Large `loops` on the inner node of a nested loop, big `Rows Removed by (Join) Filter`, estimates far from actual rows, hash `Batches` above 1, external sorts. *Evaluates:* plan literacy.

**Q3. "Does PostgreSQL index foreign keys?"** No: only the referenced side via its key. Child-side FK indexes help joins and parent deletes/updates; they cost writes and space. *Evaluates:* indexing judgment.

**Q4. "Why would the planner choose a hash join instead of using an index?"** When most of the table participates, one sequential pass plus a hash is cheaper than many random index lookups; selectivity decides. *Evaluates:* cost-based thinking.

**Q5. "What is `Memoize`?"** A PG 14+ cache over the inner side of a nested loop keyed on the outer value; repeated lookups with the same key are served from the cache (`Hits`/`Misses` in the plan). *Evaluates:* modern PG knowledge.

**Q6. "Should we set `enable_nestloop = off` to fix a slow query?"** Only as a diagnostic in a session. Fix statistics, indexes, query shape or memory instead. *Evaluates:* operational judgment.

**Q7. "Why can't a hash join do `a.x < b.y`?"** Hashing partitions by equality; a range condition has no hash partition that groups matches. In PostgreSQL such joins run as nested loops. *Evaluates:* depth.

## 14. Practical challenge

On Meridian v2.1 with parallelism off, **without** any index on `orders.customer_id` at first:

1. Run and capture the join plans (type of join, scan of `orders`, work indicators) for: (Q1) all orders of customer 7; (Q2) the count of orders of Colombian customers; (Q3) `order_items JOIN products` for category `books`.
2. Create `orders_customer_idx`, `ANALYZE orders`, and capture Q1 and Q2 again.
3. For Q3, show the `Memoize` behavior by disabling hash and merge joins in the session.
4. Write a short recommendation (five lines) on the FK index: what it changed, what it costs, and which measurements you would still need before deploying it.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

Verified on PostgreSQL 16.15 (`SET max_parallel_workers_per_gather = 0`):

**Q1, no index:** `Nested Loop` → outer `Index Scan using customers_pkey` (`id = 7`, 1 row) → inner `Seq Scan on orders` with `Filter: (customer_id = 7)`, `actual rows=20`, **`Rows Removed by Filter: 199980`**. The engine read all 200,000 orders to find 20.

**Q2, no index:** `Hash Join` (`Hash Cond: o.customer_id = c.id`) with `Seq Scan on orders` as the probe side (`actual rows=200000`) and `Hash` over the 2,000 Colombian customers (`Buckets: 2048 Batches: 1 Memory Usage: 87kB`). Output 40,000 rows.

**Q3:** `Hash Join` with `Hash` over the **15** `books` products (`Memory Usage: 9kB`) and `Seq Scan on order_items` (4,001 rows) as probe; 1,000 joined rows.

After `CREATE INDEX orders_customer_idx ON orders (customer_id); ANALYZE orders;`:

**Q1:** still a `Nested Loop`, but the inner side is now a `Bitmap Heap Scan` fed by `Bitmap Index Scan using orders_customer_idx` (`actual rows=20`, `Heap Blocks: exact=20`), with no rows removed by filter.

**Q2:** the planner switched to `Nested Loop`: `Seq Scan on customers` (2,000 Colombian rows) → `Index Only Scan using orders_customer_idx` (`actual rows=20 loops=2000`, `Heap Fetches: 0`). The same 40,000 rows. With hash join and nested loop disabled it also produced the `Merge Join` shown in Section 2.3 (presorted index on one side, `Sort` on the other).

**Q3 with `enable_hashjoin = off; enable_mergejoin = off`:** `Nested Loop` → `Seq Scan on order_items` → `Memoize` (`Cache Key: i.product_id`, **`Hits: 3941 Misses: 60`**) → `Index Scan using products_pkey` executed only 60 times. With `WHERE p.category = 'books'` the `Memoize` node shows `actual rows=0 loops=4001` (an average per loop, rounded; only a quarter of the lookups return a row) and the inner `Index Scan` still ran only 60 times; the cache answers the repeats. With `enable_memoize = off` the unfiltered case showed `loops=4001` on the inner index scan.

**Recommendation (example):**
1. The index turns "read 200,000 rows to find 20" into "read 20" for one-customer lookups and also gives the planner an index-nested-loop alternative for set queries.
2. Cost: ~191 pages (about 1.5 MB) here, plus write maintenance on every insert/update of `customer_id` and deletes; also speeds the parent-side checks when customers are deleted.
3. For the bulk Colombian query the planner's choice flipped from hash to nested loop; I did not measure which is faster, and that is exactly the evidence still needed.
4. Before deploying: run `EXPLAIN (ANALYZE, BUFFERS)` and time both plans on production-sized, warm and cold-cache data; check the write overhead on the real insert rate; confirm the index is *used* by the real workload (`pg_stat_user_indexes`, Module 12) and drop it if not.
5. Keep `ANALYZE` current; do not disable join methods globally.

</details>

## 15. Key takeaways

- Three algorithms: **nested loop** (any condition; best with few outer rows and an indexed inner side; `Memoize` caches repeated lookups; `Materialize` re-scans cheaply), **hash join** (equality; build one side in memory, probe with the other; spills into batches when `work_mem` is short), **merge join** (equality; sorted inputs from an index or a `Sort`).
- Join *type* and *algorithm* combine in the node name (`Hash Right Join`, `Merge Semi Join`, `Hash Anti Join`).
- Read plans by `actual rows × loops`, `Rows Removed by (Join) Filter`, estimated vs actual rows, `Batches`, `Sort Method`. Repeated inner work (`loops` in the thousands) with a scan below it is the classic red flag.
- **Foreign key columns are not indexed automatically.** Index the child side when it is joined, filtered or its parent rows are deleted/updated; it costs space and write time.
- `enable_*` settings are diagnostics, not fixes. Fix statistics, indexes, query shape and memory.
- `work_mem` multiplies (nodes × workers × connections). Plans change with data, statistics and version: verify on realistic data, with measurements.

## 16. References

- PostgreSQL documentation, Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
- Planner/Optimizer overview (join methods): <https://www.postgresql.org/docs/current/planner-optimizer.html>
- Planner method configuration (`enable_*`): <https://www.postgresql.org/docs/current/runtime-config-query.html#RUNTIME-CONFIG-QUERY-ENABLE>
- Resource consumption (`work_mem`, `hash_mem_multiplier`): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
- Controlling the planner with explicit `JOIN` clauses: <https://www.postgresql.org/docs/current/explicit-joins.html>
- Statistics used by the planner: <https://www.postgresql.org/docs/current/planner-stats.html>
- Index types: <https://www.postgresql.org/docs/current/indexes-types.html>
- Foreign key constraints (and indexing the referencing columns): <https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK>
