---
layout: default
title: "Lesson 18 — Recursive CTEs and LATERAL Joins"
---

# Lesson 18 — Recursive CTEs and `LATERAL` Joins

**Module 7 — Subqueries, CTEs and Advanced Query Composition** · Lesson 3 of 3
**Prerequisites:** Lessons [10](10_sorting_and_pagination.md) (top-N, `LIMIT`), [13](13_join_fundamentals.md)–[15](15_join_algorithms.md) (joins, plans, `loops`), [16](16_subqueries_correlated_exists.md) (correlated subqueries), [17](17_ctes_materialization.md) (CTEs, `CTE Scan`). Meridian v1 and v2.1 loaded.
**Next:** Lesson 19 — Window Function Fundamentals (see [roadmap](00_roadmap.md)). This lesson closes Module 7.

**Scope:** two tools for queries that a flat `SELECT` cannot express.
1. **Recursive CTEs** (`WITH RECURSIVE`): hierarchies, graphs, series, with termination and cycle control, including the `SEARCH` and `CYCLE` clauses.
2. **`LATERAL`**: a `FROM` item that may refer to items to its left; the standard answer to "top-N per group", row-dependent set-returning functions and reusable per-row expressions.

Hierarchy-heavy problem patterns (adjacency list vs other models, gaps and islands, deduplication) return in Lesson 61.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`; node types, row counts and loops only, no timings). Experiments used `SET max_parallel_workers_per_gather = 0;` and, for dates, `SET timezone = 'UTC';`. Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed. Where an index was needed it was created for the experiment and dropped afterwards.

---

## 0. Retrieval warm-up

1. In Lesson 17, which CTEs are materialized by default on PG 12+? What shows up in the plan?
2. What does `loops=3` mean on the inner side of a nested loop? (Lesson 15)
3. Why does a scalar subquery that can return two rows count as a bug? (Lesson 16)
4. `UNION` vs `UNION ALL`: which removes duplicates, and compared against what? (Lesson 02)
5. Predict before Section 3: what stops a query from running forever if a recursive CTE keeps producing rows?

---

# Part I — Recursive CTEs

## 1. Intuition

Some data refers to itself: an employee has a manager who is also an employee; a part contains parts; a road leads to another road. A fixed number of joins cannot walk a structure of unknown depth. A **recursive CTE** says: *start from these rows, then keep adding the rows reachable from the ones added last time, until nothing new appears.*

## 2. Anatomy **[Standard]**

```sql
WITH RECURSIVE name [(columns)] AS (
    non_recursive_term          -- the anchor: runs once
    UNION [ALL]
    recursive_term              -- refers to `name`: runs repeatedly
)
SELECT ... FROM name;
```

**Evaluation (as documented):**

1. Run the non-recursive term; its rows go to the **result** and to a **working table**.
2. Run the recursive term, where a reference to `name` means **the working table only** (the rows produced by the previous step, not everything so far). Its output rows are appended to the result and become the new working table.
3. Repeat step 2 until the recursive term returns **no rows**.

Despite the name, this is **iteration**, not recursion: each step sees only the previous step's rows.

```sql
WITH RECURSIVE t(n) AS (
  SELECT 1
  UNION ALL
  SELECT n + 1 FROM t WHERE n < 5
)
SELECT * FROM t;           -- 1, 2, 3, 4, 5
```

The `WHERE n < 5` is the **termination condition**: at `n = 5` the recursive term returns nothing and the loop ends.

**Observed plan (16.15):**

```
 CTE Scan on t (actual rows=5 loops=1)
   CTE t
     ->  Recursive Union (actual rows=5 loops=1)
           ->  Result (actual rows=1 loops=1)
           ->  WorkTable Scan on t t_1 (actual rows=1 loops=5)
                 Filter: (n < 5)
                 Rows Removed by Filter: 0
```

`Recursive Union` has two children: the anchor (`Result`) and the recursive term, which reads the working table through `WorkTable Scan`. `loops=5` is the number of iterations; as in Lesson 15, `rows=` and `Rows Removed` are per-loop **averages** (four rows survived over five loops, the fifth iteration removed the `n = 5` row). The result has 1 + 4 = 5 rows.

Notes:

- `RECURSIVE` is written once after `WITH` and applies to the whole list; the individual CTEs need not be recursive. It also lifts the Lesson 17 restriction on forward references (documented; we do not use it for that purpose).
- Without the keyword, a self-reference is just a missing relation (observed):
  ```
  ERROR:  relation "t" does not exist
  DETAIL:  There is a WITH item named "t", but it cannot be referenced from this part of the query.
  HINT:  Use WITH RECURSIVE, or re-order the WITH items to remove forward references.
  ```
  (Here the hint to use `WITH RECURSIVE` is the right one.)

## 3. Termination

PostgreSQL does **not** detect infinite recursion. The recursion ends when the recursive term yields no rows, so **you** must guarantee that. Ways:

| Technique | Use when | Note |
|---|---|---|
| A condition in the recursive term (`WHERE n < 5`, depth limit `depth < 10`) | numeric or depth-bounded recursion | simplest guard; also a safety net against bad data |
| The data is finite and acyclic | trees with `NOT NULL` parent pointers pointing "upward" | cycles in the data break the assumption |
| `UNION` instead of `UNION ALL` | graphs: rows already seen are discarded | compares **whole rows**: see 3.2 |
| A path array and `<> ALL (path)` | graphs, portable idiom | Section 5.1 |
| The `CYCLE` clause **[PG 14+]** | graphs, built-in | Section 5.2 |
| `LIMIT` in the outer query | last-resort guard | relies on on-demand evaluation; see 3.1 |

### 3.1 On-demand evaluation lets `LIMIT` cut off an infinite recursion

```sql
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t)
SELECT n FROM t LIMIT 5;        -- 1..5, observed; the CTE has no stopping condition
```

This works because the outer query stops pulling rows (Lesson 17, laziness). It is a **safety net, not a design**: add a real condition so the recursion is correct without relying on how the parent reads it. Anything that must read all rows (an aggregate, an `ORDER BY`, a join that needs the whole side) will never finish.

### 3.2 `UNION` vs `UNION ALL`

On a DAG where node 4 is reachable through two paths (edges 1→2, 1→3, 2→4, 3→4), observed:

| Form | rows per node (1, 2, 3, 4) |
|---|---|
| `UNION ALL` | 1, 1, 1, **2** |
| `UNION` | 1, 1, 1, **1** |

`UNION ALL` follows every path, so the number of rows can grow with the number of paths, not the number of nodes. `UNION` removes duplicates against **everything produced so far**, and so stops cycles. But it dedupes **entire rows**: if the row carries a counter that differs each time, nothing is a duplicate. Observed on the cycle `1→2→3→1` plus `3→4`:

```sql
WITH RECURSIVE r(n, hops) AS (
  SELECT 1, 0
  UNION                                           -- dedupes (n, hops) pairs
  SELECT dst, hops + 1 FROM edge JOIN r ON src = n WHERE hops < 6)
SELECT count(*) FROM r;                           -- 9 rows, not 4
```

The pairs (1,0), (1,3), (1,6) are all different, so the cycle is unrolled until the `hops < 6` guard stops it. `UNION` cannot protect a query that carries a depth or a path.

## 4. Trees (hierarchies)

**Adjacency list**: each row stores its parent (`employees.manager_id`). Meridian v1:

| id | name | manager_id |
|---|---|---|
| 1 | Ada Lovelace | NULL |
| 2 | Alan Turing | 1 |
| 3 | Grace Hopper | 1 |
| 4 | Don Draper | NULL |
| 5 | Peggy Olson | 4 |
| 6 | Jordan Lee | NULL |

### 4.1 Downward: the org chart with depth and path

```sql
WITH RECURSIVE org AS (
  SELECT id, name, manager_id, 0 AS depth, ARRAY[id] AS path
  FROM employees WHERE manager_id IS NULL                       -- anchor: roots
  UNION ALL
  SELECT e.id, e.name, e.manager_id, o.depth + 1, o.path || e.id
  FROM employees e JOIN org o ON e.manager_id = o.id             -- children of the previous level
)
SELECT repeat('  ', depth) || name AS tree, depth, path
FROM org ORDER BY path;
```
```
      tree      | depth | path
----------------+-------+-------
 Ada Lovelace   |     0 | {1}
   Alan Turing  |     1 | {1,2}
   Grace Hopper |     1 | {1,3}
 Don Draper     |     0 | {4}
   Peggy Olson  |     1 | {4,5}
 Jordan Lee     |     0 | {6}
```

Ordering by the **path array** gives a depth-first (pre-order) listing. Plain `ORDER BY depth` would give breadth-first. (Jordan Lee has no manager and no reports: a root of a one-row tree.)

**Observed plan shape:** `CTE Scan on org` over `Recursive Union`: left child `Seq Scan on employees` with `Filter: (manager_id IS NULL)`; right child a `Hash Join` of `Seq Scan on employees e` with `WorkTable Scan on org o`. Each iteration joins the previous level's rows to the table; on a large table the recursive term's join column (`manager_id`) is the one to examine for an index (Lesson 15: FK child columns are not automatically indexed).

### 4.2 Upward: ancestors of a row

Swap the join direction:

```sql
WITH RECURSIVE up AS (
  SELECT id, name, manager_id FROM employees WHERE id = 5                  -- start: Peggy
  UNION ALL
  SELECT e.id, e.name, e.manager_id FROM employees e JOIN up ON e.id = up.manager_id
)
SELECT id, name FROM up;       -- 5 Peggy Olson, 4 Don Draper
```

### 4.3 Text chain

```sql
WITH RECURSIVE chain AS (
  SELECT id, name, 0 AS depth, name::text AS chain FROM employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.name, c.depth + 1, c.chain || ' > ' || e.name
  FROM employees e JOIN chain c ON e.manager_id = c.id)
SELECT id, depth, chain FROM chain ORDER BY chain;
-- 1 | 0 | Ada Lovelace
-- 2 | 1 | Ada Lovelace > Alan Turing
-- 3 | 1 | Ada Lovelace > Grace Hopper
-- 4 | 0 | Don Draper
-- 5 | 1 | Don Draper > Peggy Olson
-- 6 | 0 | Jordan Lee
```

### 4.4 Aggregating along the hierarchy: bill of materials

Quantities multiply down the tree:

```sql
CREATE TEMP TABLE bom(parent text, child text, qty int);
INSERT INTO bom VALUES ('bike','frame',1),('bike','wheel',2),('wheel','spoke',32),('wheel','tire',1),('frame','tube',3);

WITH RECURSIVE x(part, qty, depth) AS (
  SELECT 'bike'::text, 1, 0
  UNION ALL
  SELECT b.child, x.qty * b.qty, x.depth + 1 FROM bom b JOIN x ON b.parent = x.part)
SELECT part, qty, depth FROM x ORDER BY depth, part;
--  part  | qty | depth
--  bike  |   1 |     0
--  frame |   1 |     1
--  wheel |   2 |     1
--  spoke |  64 |     2
--  tire  |   2 |     2
--  tube  |   3 |     2
```

Two wheels × 32 spokes = 64 spokes. If a part appeared under two parents, `UNION ALL` would list it twice (correct for a bill of materials, where you then `GROUP BY part` and `sum(qty)`).

### 4.5 Subtree size per node

Start from **every** node as its own root and carry the root id downwards:

```sql
WITH RECURSIVE sub AS (
  SELECT id AS root_id, id FROM employees
  UNION ALL
  SELECT s.root_id, e.id FROM sub s JOIN employees e ON e.manager_id = s.id)
SELECT e.id, e.name, count(*) AS team_size            -- includes the person themselves
FROM sub s JOIN employees e ON e.id = s.root_id
GROUP BY e.id, e.name ORDER BY e.id;
-- Ada 3, Alan 1, Grace 1, Don 2, Peggy 1, Jordan 1
```

## 5. Graphs and cycles

Data that can contain a **cycle** (a "manager" loop from bad data, a road network, friend-of-friend) never terminates under `UNION ALL`. Test data used below (temp table):

```sql
CREATE TEMP TABLE edge(src int, dst int);
INSERT INTO edge VALUES (1,2),(2,3),(3,1),(3,4);      -- 1→2→3→1 is a cycle; 3→4 leaves it
```

Observed: `UNION ALL` with only a `LIMIT 20` guard produced 20 rows (it would never end).

### 5.1 Manual guard: carry the path

```sql
WITH RECURSIVE r(n, path) AS (
  SELECT 1, ARRAY[1]
  UNION ALL
  SELECT dst, path || dst FROM edge JOIN r ON src = n
  WHERE dst <> ALL (path)                                -- do not revisit a node on this path
)
SELECT * FROM r ORDER BY path;
-- 1 | {1}   2 | {1,2}   3 | {1,2,3}   4 | {1,2,3,4}
```

Portable in spirit, but verbose and the path array grows with depth. Note `<> ALL (path)` follows the NULL rules of Lesson 16: a NULL node id inside the path would make the test UNKNOWN and silently prune.

### 5.2 `CYCLE` clause **[PG 14+, SQL standard syntax]**

```sql
WITH RECURSIVE r(n) AS (
  SELECT 1 UNION ALL SELECT dst FROM edge JOIN r ON src = n
)
CYCLE n SET is_cycle USING path
SELECT n, is_cycle, path FROM r;
```
```
 n | is_cycle |       path
---+----------+-------------------
 1 | f        | {(1)}
 2 | f        | {(1),(2)}
 3 | f        | {(1),(2),(3)}
 1 | t        | {(1),(2),(3),(1)}
 4 | f        | {(1),(2),(3),(4)}
```

The clause names the columns that identify a node (`n`), a boolean column (`is_cycle`) and a path column (`path`). The row that **closes** the cycle is produced (`is_cycle = t`) but **not expanded further**, so the recursion ends. Filter `WHERE NOT is_cycle` if you do not want the closing row. The path column holds row values, shown as `{(1),(2)}`.

### 5.3 `SEARCH` clause **[PG 14+]**: ordering without hand-built paths

```sql
WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT dst FROM edge JOIN r ON src = n WHERE n < 4)
SEARCH BREADTH FIRST BY n SET ord
CYCLE n SET is_cycle USING path
SELECT n, is_cycle, ord FROM r ORDER BY ord;
--  n | is_cycle |  ord
--  1 | f        | (0,1)
--  2 | f        | (1,2)
--  3 | f        | (2,3)
--  1 | t        | (3,1)
--  4 | f        | (3,4)
```

`SEARCH BREADTH FIRST` adds an ordering column of `(depth, key)`; `SEARCH DEPTH FIRST` adds the path of keys (the same query gave `{(1)}`, `{(1),(2)}`, ... ). Order by the new column to get that traversal order. In the examples above, both clauses were used together; `SEARCH` goes first.

### 5.4 Shortest hop count

Carry a counter, guard with `CYCLE`, then aggregate:

```sql
WITH RECURSIVE r(n, hops) AS (
  SELECT 1, 0 UNION ALL SELECT dst, hops + 1 FROM edge JOIN r ON src = n)
CYCLE n SET is_cycle USING path
SELECT n, min(hops) AS min_hops, count(*) FILTER (WHERE is_cycle) AS cycle_rows
FROM r GROUP BY n ORDER BY n;
--  n | min_hops | cycle_rows
--  1 |        0 |          1
--  2 |        1 |          0
--  3 |        2 |          0
--  4 |        3 |          0
```

Note this enumerates **all** simple paths before taking the minimum. On a large graph that can be exponential; for shortest paths at scale use breadth-first with `UNION` on `(node)` only, or a graph extension or application code. This lesson makes no performance claim about any of those.

## 6. Restrictions (all observed as errors)

| Written | Error (16.15) |
|---|---|
| Anchor `varchar(1)`, recursive term returns `varchar` | `recursive query "t" column 1 has type character varying(1) in non-recursive term but type character varying overall` (HINT: cast the non-recursive term) |
| Anchor `1` (integer), recursive term `n * 2::bigint` | `column 1 has type integer in non-recursive term but type bigint overall` |
| `max(n)` in the recursive term | `aggregate functions are not allowed in a recursive query's recursive term` |
| `FROM t a, t b` in the recursive term | `recursive reference to query "t" must not appear more than once` |
| `... LEFT JOIN t ON true` | `recursive reference to query "t" must not appear within an outer join` |
| `WHERE n < (SELECT max(n) FROM t)` | `recursive reference to query "t" must not appear within a subquery` |
| Anchor reads `t` | `recursive reference to query "t" must not appear within its non-recursive term` |

Consequences:

- **Types are fixed by the anchor.** Cast the anchor to the widest type the recursion needs (`'a'::text`, `1::bigint`, `0::numeric`). Otherwise either the error above, or silent overflow of a narrow type (`int`).
- The recursive term is a **single linear step** over the working table: no aggregation, no self-join, no outer join to itself. If you need "the max so far", carry it as a column.

## 7. Other uses

```sql
-- Series (alternative: generate_series is simpler)
WITH RECURSIVE d(day) AS (SELECT date '2024-09-28' UNION ALL SELECT day + 1 FROM d WHERE day < date '2024-10-02')
SELECT day FROM d;                                    -- 5 days, equals generate_series

-- Fibonacci with numeric (no overflow at these sizes)
WITH RECURSIVE f(i, a, b) AS (SELECT 1, 0::numeric, 1::numeric UNION ALL SELECT i + 1, b, a + b FROM f WHERE i < 10)
SELECT i, a FROM f;                                   -- 0,1,1,2,3,5,8,13,21,34
```

Prefer `generate_series` for plain ranges (Lesson 05); recursion earns its place when the next row depends on the previous one in a way a set-returning function cannot express.

---

# Part II — `LATERAL`

## 8. The problem

A derived table in `FROM` cannot normally see its neighbors:

```sql
SELECT c.id, o.id
FROM customers c, (SELECT id FROM orders WHERE customer_id = c.id LIMIT 1) o
WHERE c.id = 1;
```
```
ERROR:  invalid reference to FROM-clause entry for table "c"
DETAIL:  There is an entry for table "c", but it cannot be referenced from this part of the query.
HINT:  To reference that table, you must mark this subquery with LATERAL.
```

## 9. `LATERAL` syntax **[Standard; PG 9.3+]**

`LATERAL` before a subquery (or function) in `FROM` lets it refer to columns of `FROM` items **to its left**. Conceptually it is evaluated **once per row of the left side**, like a correlated subquery that is allowed to return **many rows and many columns**.

```sql
SELECT ...
FROM left_item
{ CROSS JOIN | , | [INNER] JOIN ... ON cond | LEFT JOIN ... ON cond } LATERAL ( subquery ) alias ...
```

Rules (the error messages are observed):

- `JOIN ... LATERAL` is written `CROSS JOIN LATERAL`, `, LATERAL`, `JOIN LATERAL ... ON ...` or `LEFT JOIN LATERAL ... ON ...`. The combining join must be **INNER or LEFT**; with `RIGHT` or `FULL`: `invalid reference to FROM-clause entry ... The combining JOIN type must be INNER or LEFT for a LATERAL reference.`
- `LEFT JOIN LATERAL` needs an `ON` clause (omitting it is a syntax error); use `ON true` when the lateral subquery already did the correlation.
- A lateral item can reference **earlier** items only, never later ones.
- **Functions in `FROM`** (`unnest`, `generate_series`, set-returning functions) are treated as lateral automatically: `LATERAL` is optional there.

## 10. Top-N per group

The classic. For customers 1–3, their three most recent orders (session UTC; ties broken by `id`):

```sql
SELECT c.id, o.id AS order_id, o.placed_at, o.total
FROM customers c
CROSS JOIN LATERAL (
    SELECT id, placed_at, total
    FROM orders o
    WHERE o.customer_id = c.id
    ORDER BY placed_at DESC, id DESC
    LIMIT 3
) o
WHERE c.id <= 3
ORDER BY c.id, o.placed_at DESC, o.id DESC;
```
```
 id | order_id |       placed_at        | total
----+----------+------------------------+--------
  1 |   200000 | 2024-10-04 18:40:00+00 |  20.00
  1 |   186189 | 2024-09-15 14:18:00+00 | 299.93
  1 |   172378 | 2024-08-27 09:56:00+00 |  89.86
  2 |   190735 | 2024-09-21 21:50:00+00 |  21.95
  2 |   188462 | 2024-09-18 18:04:00+00 | 160.94
  2 |   174651 | 2024-08-30 13:42:00+00 | 440.87
  3 |   193008 | 2024-09-25 01:36:00+00 | 372.96
  3 |   179197 | 2024-09-05 21:14:00+00 | 162.89
  3 |   176924 | 2024-09-02 17:28:00+00 | 301.88
```

A `LIMIT` inside a plain join cannot do this (it limits the whole result, not each customer): the limit must apply per outer row, which is exactly what `LATERAL` provides. (Window functions are the other tool: Lessons 19–21 and 61.)

### 10.1 Plans: the loop is visible

**Without a supporting index** (observed, customers 1–3):

```
 Nested Loop (actual rows=9 loops=1)
   ->  Index Only Scan using customers_pkey on customers c (actual rows=3 loops=1)
         Index Cond: (id <= 3)
         Heap Fetches: 0
   ->  Limit (actual rows=3 loops=3)
         ->  Sort (actual rows=3 loops=3)
               Sort Key: o.placed_at DESC, o.id DESC
               Sort Method: top-N heapsort  Memory: 25kB
               ->  Seq Scan on orders o (actual rows=20 loops=3)
                     Filter: (customer_id = c.id)
                     Rows Removed by Filter: 199980
```

The inner side ran **3 times** (once per customer); each run scanned `orders` and kept that customer's 20 rows (`Rows Removed by Filter` is a per-loop average, as in Lesson 15), sorted them with a top-N heapsort and kept 3. With 500 customers this would be 500 scans. That is the N+1 shape of Lesson 16, now with sorting.

**With a composite index matching the filter and the order** (created for the experiment, then dropped):

```sql
CREATE INDEX orders_cust_placed_idx ON orders (customer_id, placed_at DESC, id DESC);
ANALYZE orders;
```
```
 Nested Loop (actual rows=1500 loops=1)               -- customers 1..500
   ->  Index Only Scan using customers_pkey on customers c (actual rows=500 loops=1)
         Index Cond: (id <= 500)
         Heap Fetches: 0
   ->  Limit (actual rows=3 loops=500)
         ->  Index Only Scan using orders_cust_placed_idx on orders o (actual rows=3 loops=500)
               Index Cond: (customer_id = c.id)
               Heap Fetches: 0
```

No `Sort`, and the inner scan returns **only 3 rows per loop**: it reads the index in the requested order and stops after the limit. The result for customers 1–3 was identical (9 rows, `sum(id)` 1661544) with and without the index. `Heap Fetches: 0` depended on the table's visibility map in this lab and can differ on your server. The index shape (equality column first, then the sort columns, in the same directions) is the general lesson; Module 12 develops it.

### 10.2 `CROSS JOIN LATERAL` vs `LEFT JOIN LATERAL`

An inner (cross) lateral **drops** left rows for which the subquery returns no rows; `LEFT JOIN LATERAL ... ON true` keeps them with NULLs. Observed for customers 1–8 and "the latest order in October 2024" (only 3 customers have one):

```sql
-- inner: 3 rows (customers 1, 4, 5)
SELECT c.id, o.id AS oct_order
FROM customers c
JOIN LATERAL (SELECT id FROM orders x
              WHERE x.customer_id = c.id AND x.placed_at >= '2024-10-01'
              ORDER BY placed_at DESC, id DESC LIMIT 1) o ON true
WHERE c.id <= 8 ORDER BY c.id;
--  1 | 200000     4 | 197554     5 | 199827

-- left: 8 rows; customers 2, 3, 6, 7, 8 get NULL
SELECT c.id, o.id AS oct_order
FROM customers c
LEFT JOIN LATERAL (SELECT id FROM orders x
                   WHERE x.customer_id = c.id AND x.placed_at >= '2024-10-01'
                   ORDER BY placed_at DESC, id DESC LIMIT 1) o ON true
WHERE c.id <= 8 ORDER BY c.id;
```

An **aggregate** lateral subquery (no `GROUP BY`) always returns exactly one row, so even an inner lateral keeps every customer (with `count(*) = 0` for customers 2, 3, 6, 7, 8): observed 8 rows both ways. With a non-trivial `ON` condition (`ON o.id > 0`) `LEFT JOIN LATERAL` behaves as in Lesson 14: unmatched left rows survive with NULLs.

### 10.3 Equivalence with a correlated scalar subquery

The "largest order per customer" for customers 1–500 via `LATERAL ... LIMIT 1` and via a correlated scalar subquery `(SELECT x.id ... ORDER BY total DESC, id LIMIT 1)` agreed on all 500 rows (observed). `LATERAL` is the form that also returns **several columns** or **several rows** per outer row; a scalar subquery returns one value.

## 11. Other `LATERAL` uses

**Set-returning functions per row** (implicit lateral):

```sql
SELECT e.id, t
FROM employees e, unnest(string_to_array(e.name, ' ')) AS t
WHERE e.id <= 2 ORDER BY e.id, t;
--  1 | Ada   1 | Lovelace   2 | Alan   2 | Turing
```

**Name an expression once and reuse it** (a "let" in `FROM`):

```sql
SELECT o.id, v.net, v.net * 0.19 AS tax
FROM orders o CROSS JOIN LATERAL (SELECT o.total / 1.19 AS net) v
WHERE o.id <= 2 ORDER BY o.id;
--  1 | 8.7142857142857143 | 1.655714285714285717
--  2 | 9.0252100840336134 | 1.714789915966386546
```

Lesson 05 noted an output alias cannot be reused in the same `SELECT` list; a lateral `VALUES`/subquery is the standard workaround. (The long decimals show that `numeric` division keeps scale; round when presenting.)

**Skipping rows (pagination inside the group)**: `OFFSET 1 LIMIT 1` in the lateral subquery gives each customer's second-latest order (observed: 3 rows for customers 1–3).

## 12. Choosing: lateral vs window vs join

| Need | Tool |
|---|---|
| Top-N per group, with an index on `(group_key, order_cols)` | `LATERAL ... ORDER BY ... LIMIT N` (reads N index entries per group) |
| Top-N per group, all groups, no helpful index, or you need ranks/ties semantics | window function `row_number()`/`rank()` (Lessons 19–21) |
| One value per outer row | correlated scalar subquery, or an aggregate-first join (Lesson 16) |
| Several columns/rows per outer row | `LATERAL` |
| Aggregate for every group | plain `GROUP BY` |

None of these is fastest in general: the plan depends on the number of groups, the index and the data. Compare with `EXPLAIN (ANALYZE)`.

## 13. Hands-on

Meridian v1 for 13.1–13.4; v2.1 for the rest (`SET timezone = 'UTC'`).

**13.1 Counting:** run the 1..5 recursion; change the bound to 10; remove the bound and add `LIMIT 5`; read the `Recursive Union` plan.

**13.2 Org chart:** run Section 4.1; then order by `depth, id` instead and describe the difference.

**13.3 Ancestors and sizes:** run 4.2 for Peggy and for Alan; run 4.5.

**13.4 BOM:** run 4.4; add a second parent for `tire` (`('bike','tire',1)`) and explain the extra row.

**13.5 Cycles:** create the `edge` table of Section 5; run the `UNION`, path-guard, `CYCLE` and `SEARCH` forms; add the `hops` counter with `UNION` and reproduce the 9 rows.

**13.6 Errors:** reproduce each row of the Section 6 table.

**13.7 (lab) Top-N:** run Section 10 for customers 1–3; `EXPLAIN (ANALYZE, ...)` without the index; create the index, `ANALYZE orders`, repeat with `c.id <= 500`; compare `loops`; drop the index.

**13.8 (lab) Inner vs left:** run the two October queries of 10.2 and the aggregate variant.

**13.9 (lab) Equivalence:** reproduce the 500-row check of 10.3.

**13.10 (lab) Per-row functions and expressions:** run both queries of Section 11.

## 14. Incorrect examples

```sql
-- 1. No RECURSIVE
WITH t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < 3) SELECT * FROM t;     -- ERROR

-- 2. Missing termination on cyclic data
WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT dst FROM edge JOIN r ON src = n) SELECT count(*) FROM r;   -- never ends

-- 3. Narrow anchor type
WITH RECURSIVE t(s) AS (SELECT 'a'::varchar(1) UNION ALL SELECT s || 'a' FROM t WHERE length(s) < 3) SELECT * FROM t;  -- ERROR

-- 4. Aggregate / self-join / outer join in the recursive term
WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT max(n) + 1 FROM t WHERE n < 3) SELECT * FROM t;                     -- ERROR

-- 5. UNION believed to stop a cycle that carries a counter
... UNION SELECT dst, hops + 1 FROM edge JOIN r ON src = n ...                           -- keeps unrolling the cycle

-- 6. Correlation without LATERAL
SELECT * FROM customers c, (SELECT id FROM orders WHERE customer_id = c.id LIMIT 1) o;   -- ERROR

-- 7. LIMIT outside the lateral subquery
SELECT c.id, o.id FROM customers c JOIN orders o ON o.customer_id = c.id ORDER BY o.placed_at DESC LIMIT 3;   -- 3 rows total, not per customer

-- 8. Inner lateral that silently drops customers
SELECT c.id, o.id FROM customers c CROSS JOIN LATERAL (SELECT id FROM orders x WHERE x.customer_id = c.id AND x.placed_at >= '2024-10-01' LIMIT 1) o;   -- only customers with such an order

-- 9. LEFT JOIN LATERAL without ON
SELECT * FROM customers c LEFT JOIN LATERAL (SELECT 1) o WHERE c.id = 1;                  -- syntax error
```

## 15. Common misconceptions

- "Recursive CTEs are recursion." They are iteration over a working table; each step sees only the previous step's rows.
- "The database stops infinite recursion." It does not. Only your condition, `UNION` dedupe, `CYCLE`, or a lucky `LIMIT` does.
- "`UNION` always prevents cycles." Only when the whole row repeats; a depth or hop counter defeats it.
- "A recursive CTE is slow." Cost is the per-iteration join plus the number of rows produced; an unindexed join column and `UNION ALL` over many paths are the usual causes. Measure.
- "`LATERAL` is a performance feature." It is a *scoping* feature (visibility to the left). Its cost is a per-row subplan; with the right index it is cheap (3 rows per loop), without it it repeats scans (3 scans for 3 customers).
- "`LIMIT` in a join gives top-N per group." It limits the final result; use lateral or a window.
- "`LEFT JOIN LATERAL` and `CROSS JOIN LATERAL` are the same." The first keeps outer rows with no match.
- "`LATERAL` is needed for every function in `FROM`." Functions are implicitly lateral.

## 16. Performance and security implications

1. **Cost = iterations × per-iteration join.** Index the join column used in the recursive term (the parent pointer or edge `src`); check `loops` on `WorkTable Scan` and the rows per iteration.
2. **Row explosion:** `UNION ALL` over a DAG or graph multiplies rows per path. Use `UNION` on keys, `CYCLE`, and guards; enumerate paths only when you need paths.
3. **Always add a depth guard in production** (`depth < N`) even for "trees": a single bad data cycle then truncates instead of running until memory or time limits.
4. **Lateral top-N needs an index shaped like the query** (equality column, then the sort columns in order); otherwise each outer row triggers a scan (Section 10.1).
5. **Inner lateral drops rows**: a correctness risk in reports; decide `CROSS` vs `LEFT` deliberately.
6. **Authorization:** Row-Level Security policies (Lessons 48–49) apply to the tables a recursive term reads; even so, a hierarchy walk can **reveal existence or structure** through counts and depth, so check what a role may see.
7. **Injection:** never build `WITH RECURSIVE` text from user input; bind the start node and depth as parameters (Lessons 48–49).
8. **Untrusted data and recursion:** user-controlled parent pointers can create cycles on purpose: enforce acyclicity in the write path or always use `CYCLE`/guards in reads.

## 17. Connections

- Lesson 02 (relational algebra: recursion extends it beyond first-order queries; `UNION` semantics) · Lessons 13–15 (joins; `WorkTable Scan` joins like any scan; `loops`) · Lesson 16 (correlated subqueries: lateral is the multi-row, multi-column version) · Lesson 17 (CTE semantics, `CTE Scan`, laziness).
- Lessons 19–21 (windows: the other top-N tool) · Lesson 23 (self-referencing foreign keys, referential actions on trees) · Lesson 24 (temporal/hierarchical data models) · Lesson 31 (composite/partial indexes for top-N) · Lesson 61 (hierarchies, gaps and islands, top-N per group in depth) · Lesson 64 (reconciliation).

## 18. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1 with `SET timezone = 'UTC'`.

**Beginner**
- B1. Generate the integers 1 to 10 with a recursive CTE, then their running product (factorial) using `numeric`.
- B2. List all employees below Ada Lovelace (not Ada), with depth.
- B3. Produce the path of ids from each employee to the top (Peggy → Don).

**Predict the output**
- P1. `WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE n < 3) SELECT sum(n) FROM t;`
- P2. `WITH RECURSIVE t(n) AS (SELECT 1 UNION SELECT 1 FROM t) SELECT count(*) FROM t;` Does it terminate? Why?
- P3. For `edge` of Section 5, how many rows does `UNION` produce for `r(n)` starting at 1, and how many with `CYCLE n SET c USING p` and `UNION ALL`?
- P4. `SELECT c.id FROM customers c LEFT JOIN LATERAL (SELECT 1 WHERE false) x ON true WHERE c.id <= 3;`

**Query correction**
- Q1. `WITH RECURSIVE t(s) AS (SELECT 'x'::varchar(2) UNION ALL SELECT s || 'x' FROM t WHERE length(s) < 5) SELECT * FROM t;` fails. Fix it and say why the type must come from the anchor.
- Q2. "Latest 2 orders per customer": `SELECT c.id, o.id FROM customers c JOIN orders o ON o.customer_id = c.id ORDER BY o.placed_at DESC LIMIT 2;` Explain what it returns and rewrite correctly.
- Q3. `SELECT e.name, x FROM employees e, (SELECT unnest(string_to_array(e.name, ' '))) x;` fails. Explain and fix in two ways.

**Intermediate (lab)**
- I1. For customers 1–20, the two latest orders as columns `last_id`, `prev_id` in a single row each (use two lateral subqueries or one with aggregation); compare the plan shapes (hint: `array_agg` over the lateral).
- I2. A tree-depth report: for each employee the number of levels below them (height of the subtree).
- I3. Compute all nodes reachable from node 3 in `edge` with their minimum hops; show the cycle rows with `CYCLE`; then filter them out.
- I4. Show that the `LATERAL ... LIMIT 1` form and a correlated scalar subquery return the same largest-order id for customers 1–500; then show how the plans differ in shape.

**Schema/design**
- S1. A `categories(id, parent_id, name)` table drives a store menu, with 50,000 categories up to 12 levels deep. List the read patterns (breadcrumb, subtree, level), the indexes, the constraint that prevents cycles (and what PostgreSQL can and cannot enforce declaratively), and alternatives (path column, `ltree`, closure table), including the update costs of each.

**Performance diagnosis**
- D1. A comment-thread query that walks replies with `UNION ALL` takes minutes on one popular post. Describe three causes to check (missing index on `parent_id`, a cycle or duplicated edges, row explosion by paths) and the plan evidence for each.

**Advanced**
- A1. Explain why `UNION` cannot protect a recursion that carries `depth`, and give two correct fixes.
- A2. Show that a recursive term cannot compute "max so far" with `max()`; rewrite it by carrying the value.

**Expert**
- E1. Design a query that returns, for each employee, the list of all managers above them as an array **in order** and detects a cycle in a deliberately corrupted copy of `employees` (set `manager_id` of Ada to Alan). Explain what an unguarded query does on that copy and how your guard reports it.

**Debugging challenge.** Find the problems (there are at least five):

```sql
-- "Show each customer's latest 3 orders, with customers having none shown too"
SELECT c.id, o.id
FROM customers c
JOIN LATERAL (SELECT id FROM orders WHERE customer_id = c.id ORDER BY placed_at DESC LIMIT 3) o
WHERE c.id <= 5;

-- "Org chart"
WITH t(id, depth) AS (
  SELECT id, 0 FROM employees WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, depth + 1 FROM employees e JOIN t ON e.manager_id = t.id
)
SELECT * FROM t ORDER BY depth;
```

## 19. Interview preparation

**Q1. "How does a recursive CTE execute?"** Anchor runs once; the recursive term repeatedly runs against the working table (the previous iteration's rows); results accumulate until an iteration returns no rows. `UNION` removes duplicates, `UNION ALL` keeps them. *Evaluates:* mental model.

**Q2. "How do you prevent infinite loops?"** A bounded condition (depth/value), `UNION` when rows repeat exactly, a path array with `<> ALL`, or `CYCLE` (PG 14+); `LIMIT` is only a last resort. *Evaluates:* safety.

**Q3. "Why can't I use an aggregate or self-join in the recursive term?"** The recursive term is a linear step over the working table: no aggregates, one reference to the CTE, not on the nullable side of an outer join and not in a subquery. Carry state in columns. *Evaluates:* depth.

**Q4. "`SEARCH` and `CYCLE`?"** `SEARCH BREADTH|DEPTH FIRST BY ... SET col` adds an ordering column; `CYCLE cols SET flag USING path` marks the row that closes a cycle and stops expanding it. Both PG 14+. *Evaluates:* modern PostgreSQL.

**Q5. "What is `LATERAL`?"** A `FROM` item (subquery or function) that may reference columns of items to its left; evaluated per left row; allows multi-row, multi-column correlation. Join type must be inner or left. *Evaluates:* scoping.

**Q6. "Top-N per group?"** `CROSS JOIN LATERAL (... ORDER BY ... LIMIT N)` with an index on `(group_key, order_cols)`, or `row_number()` in a derived table. State the tie rule explicitly. *Evaluates:* patterns and trade-offs.

**Q7. "`CROSS JOIN LATERAL` vs `LEFT JOIN LATERAL ON true`?"** Cross/inner drops left rows with no right rows; left keeps them with NULLs; an aggregate subquery always returns one row. *Evaluates:* correctness.

**Q8. "Adjacency list vs other hierarchy models?"** Adjacency list is simple to write and update, needs recursion to read; materialized path, `ltree` and closure tables read subtrees quickly but cost more on writes and constraints. *Evaluates:* design.

## 20. Practical challenge

On Meridian v1 and v2.1 (session time zone UTC):

**A.** Using `employees`: for each employee, the **team size** (the employee plus everyone below them) and the **chain of managers' names** from the top, in one result set sorted by chain. (Two queries are fine.)

**B.** Using the `edge` table `(1,2),(2,3),(3,1),(3,4)`: list every node reachable from node 1 with its **minimum hop count**, using a cycle-safe recursion; report how many cycle-closing rows were generated; then show that `UNION` with a `hops` column and a bound `hops < 6` produces 9 rows and explain why.

**C.** For customers 1–8, the id of each customer's **latest order in October 2024 (UTC)**; keep customers without one; report how many have none; show the plan shape of the lateral subquery with and without an index on `orders (customer_id, placed_at DESC, id DESC)` (create, `ANALYZE`, compare, drop).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.** Team size (Section 4.5): Ada 3, Alan 1, Grace 1, Don 2, Peggy 1, Jordan 1. Chains (Section 4.3): `Ada Lovelace`, `Ada Lovelace > Alan Turing`, `Ada Lovelace > Grace Hopper`, `Don Draper`, `Don Draper > Peggy Olson`, `Jordan Lee`. Both come from adjacency-list recursion: the first starts from **every** row and carries `root_id`; the second starts from roots and appends names. The roots are `manager_id IS NULL` (Ada, Don, Jordan).

**B.**
```sql
WITH RECURSIVE r(n, hops) AS (
  SELECT 1, 0 UNION ALL SELECT dst, hops + 1 FROM edge JOIN r ON src = n)
CYCLE n SET is_cycle USING path
SELECT n, min(hops) AS min_hops, count(*) FILTER (WHERE is_cycle) AS cycle_rows
FROM r GROUP BY n ORDER BY n;
```
Result: node 1 (0 hops, 1 cycle row), node 2 (1), node 3 (2), node 4 (3). Exactly **one** cycle-closing row was generated (the second visit to node 1), and it was not expanded.

With `UNION` and `hops`: rows are (1,0), (2,1), (3,2), (1,3), (4,3), (2,4), (3,5), (1,6), (4,6) = **9**. No pair repeats because `hops` differs each lap, so `UNION` removes nothing; only `hops < 6` stops it. (`UNION` without the counter returns the four nodes.)

**C.** Customers 1, 4 and 5 have an October order: 200000, 197554 and 199827. Customers 2, 3, 6, 7 and 8 get NULL, so **5** have none (`LEFT JOIN LATERAL ... ON true`; an inner join would return only the 3 rows).

Plan (observed pattern): without the index the lateral subquery is a `Sort` (top-N heapsort) over a `Seq Scan on orders` with the customer filter, run once per customer (`loops` = number of customers); with `orders_cust_placed_idx` it is a `Limit` over an `Index Only Scan` (or `Index Scan`) with `Index Cond: (customer_id = c.id)` and no `Sort`. Confirm the numbers on your server.

</details>

## 21. Key takeaways

- A recursive CTE is an **iteration**: anchor, then the recursive term over the **previous step's rows only**, until an iteration returns nothing. Plan: `Recursive Union` + `WorkTable Scan`, `loops` = iterations.
- **You** must guarantee termination: a bound, `UNION` (whole-row dedupe only), a path guard, or `CYCLE` (PG 14+). `LIMIT` outside is a last resort.
- `UNION ALL` follows every path (node 4 appeared twice on a DAG); `UNION` dedupes whole rows and **cannot** stop a recursion carrying a counter (9 rows instead of 4).
- The anchor fixes the column types (cast it); the recursive term allows no aggregate, no second reference, no outer-join nullable side, no subquery reference.
- `SEARCH BREADTH|DEPTH FIRST` (PG 14+) adds an ordering column; `CYCLE` adds a flag and path and stops expansion at the closing row.
- `LATERAL` makes a `FROM` item see items to its left, evaluated per left row; join type must be inner or left; functions are implicitly lateral.
- Top-N per group: `LATERAL ... ORDER BY ... LIMIT N` with an index shaped `(group_key, sort columns)` turns scans/sorts per group into 3 index rows per loop (lab); `CROSS` drops groups without rows, `LEFT ... ON true` keeps them.
- Compare tools by `EXPLAIN (ANALYZE)` on your data; no tool is fastest in general.

## 22. References

- PostgreSQL documentation, `WITH` Queries: recursive queries, cycle handling, `SEARCH` and `CYCLE`: <https://www.postgresql.org/docs/current/queries-with.html>
- `SELECT`, `WITH` clause and `SEARCH`/`CYCLE` syntax: <https://www.postgresql.org/docs/current/sql-select.html#SQL-WITH>
- Table expressions, `LATERAL` subqueries and functions in `FROM`: <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-LATERAL>
- Release notes for PostgreSQL 14 (`SEARCH` and `CYCLE`): <https://www.postgresql.org/docs/14/release-14.html>
- Release notes for PostgreSQL 9.3 (`LATERAL`): <https://www.postgresql.org/docs/9.3/release-9-3.html>
- Using `EXPLAIN` (`Recursive Union`, `WorkTable Scan`, `loops`): <https://www.postgresql.org/docs/current/using-explain.html>
- `ltree` module (hierarchical label trees): <https://www.postgresql.org/docs/current/ltree.html>
