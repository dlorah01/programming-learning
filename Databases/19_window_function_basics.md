---
layout: default
title: "Lesson 19 — Window Function Fundamentals: OVER, PARTITION BY, Ranking and Offset Functions"
---

# Lesson 19 — Window Function Fundamentals: `OVER`, `PARTITION BY`, Ranking and Offset Functions

**Module 8 — Window Functions** · Lesson 1 of 3
**Prerequisites:** Lessons [05](05_select_expressions_functions.md) (logical processing order), [10](10_sorting_and_pagination.md) (sorting, NULL order), [11](11_aggregates_group_by_having.md)–[12](12_filter_grouping_sets_rollup_cube.md) (aggregates, `FILTER`), [16](16_subqueries_correlated_exists.md)–[18](18_recursive_ctes_lateral.md) (derived tables, top-N with `LATERAL`). Meridian v1 and v2.1 loaded.
**Next:** Lesson 20 — Frames: `ROWS`, `RANGE`, `GROUPS`; Running Totals and Moving Averages (see [roadmap](00_roadmap.md)).

**Scope:** what a **window function** is; the `OVER` clause with `PARTITION BY` and `ORDER BY`; aggregates used as window functions; the **ranking** functions (`row_number`, `rank`, `dense_rank`, `percent_rank`, `cume_dist`, `ntile`) and the **offset/value** functions (`lag`, `lead`, `first_value`, `last_value`, `nth_value`); named windows; filtering on window results; top-N per group and de-duplication; plans (`WindowAgg`). **Frames** (`ROWS`/`RANGE`/`GROUPS BETWEEN ...`, `EXCLUDE`) are Lesson 20: this lesson only shows the default frame and the one trap it causes. Advanced analytical patterns are Lesson 21.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`; node types and row counts only, no timings). Experiments used `SET max_parallel_workers_per_gather = 0;` and, for dates, `SET timezone = 'UTC';`. Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed. Where an index was needed it was created for the experiment and dropped afterwards.

---

## 0. Retrieval warm-up

1. How many rows does `GROUP BY department_id` return for the six Meridian employees (one has a NULL department)? (Lessons 03, 11)
2. Where does a NULL sort in `ORDER BY x DESC`? (Lesson 10)
3. In which order are `WHERE`, `GROUP BY`, `HAVING`, `SELECT` and `ORDER BY` processed? Predict where window functions fit before Section 2. (Lesson 05)
4. How did Lesson 18 get "the latest 3 orders per customer"? What did the plan do per customer?

## 1. Intuition

An aggregate with `GROUP BY` **collapses** rows: six employees become one row per department. Often you want the aggregate **next to** each detail row: "each employee with the average of their department", "each order with the previous order's total", "each customer's rank by revenue". A **window function** computes a value over a set of rows related to the current row (its **window**) and **keeps every input row**.

```
GROUP BY:   rows ──collapse──▶ one row per group
Window:     rows ──annotate──▶ same rows, each with a value computed over its window
```

```sql
-- Meridian v1
SELECT e.name, d.name AS dept, e.salary,
       avg(e.salary) OVER ()                            AS company_avg,
       avg(e.salary) OVER (PARTITION BY e.department_id) AS dept_avg,
       e.salary - avg(e.salary) OVER (PARTITION BY e.department_id) AS diff
FROM employees e LEFT JOIN departments d ON d.id = e.department_id
ORDER BY e.id;
```
```
     name     |    dept     |  salary   |     company_avg     |      dept_avg       |        diff
--------------+-------------+-----------+---------------------+---------------------+---------------------
 Ada Lovelace | Engineering | 150000.00 | 115000.000000000000 | 140000.000000000000 |  10000.000000000000
 Alan Turing  | Engineering | 130000.00 | 115000.000000000000 | 140000.000000000000 | -10000.000000000000
 Grace Hopper | Engineering | 140000.00 | 115000.000000000000 | 140000.000000000000 |      0.000000000000
 Don Draper   | Sales       | 110000.00 | 115000.000000000000 | 100000.000000000000 |  10000.000000000000
 Peggy Olson  | Sales       |  90000.00 | 115000.000000000000 | 100000.000000000000 | -10000.000000000000
 Jordan Lee   |             |  70000.00 | 115000.000000000000 |  70000.000000000000 |      0.000000000000
```

(Jordan Lee has a NULL department and forms **one partition of one row**: `PARTITION BY` treats NULLs as equal, like `GROUP BY` does.)

Six input rows, six output rows. Compare Lesson 16, where the same idea needed a correlated subquery per row.

## 2. Anatomy **[Standard]**

```sql
function_name ( args ) [ FILTER ( WHERE cond ) ] OVER ( window_definition )
function_name ( args ) OVER window_name

window_definition ::= [ existing_window_name ]
                      [ PARTITION BY expr [, ...] ]
                      [ ORDER BY expr [ASC|DESC] [NULLS FIRST|LAST] [, ...] ]
                      [ frame_clause ]                   -- Lesson 20
```

| Part | Meaning |
|---|---|
| `PARTITION BY` | Split rows into independent groups; the function never looks across partitions. Omitted → the whole result is one partition. |
| `ORDER BY` | Order of rows **inside each partition**. Required for ranking and offset functions to mean anything; for aggregates it also activates the default frame (Section 3.2). |
| frame | Which rows of the partition the function sees for the current row: Lesson 20. |
| `FILTER` | Restricts which rows an **aggregate** window function counts (not allowed for ranking/offset functions). |

The window's `ORDER BY` is **not** the query's `ORDER BY`: it does not sort the output. Add a final `ORDER BY` if you need output order.

### 2.1 Where window functions run

Window functions are evaluated **after** `FROM`, `WHERE`, `GROUP BY` and `HAVING` and **before** `DISTINCT`, the final `ORDER BY` and `LIMIT`. Consequences (all observed):

```sql
SELECT name FROM employees WHERE salary > avg(salary) OVER ();
-- ERROR:  window functions are not allowed in WHERE

SELECT department_id FROM employees GROUP BY rank() OVER (ORDER BY id);
-- ERROR:  window functions are not allowed in GROUP BY

SELECT sum(avg(salary) OVER ()) OVER () FROM employees;
-- ERROR:  window function calls cannot be nested
```

- To **filter** on a window result, compute it in a derived table or CTE and filter outside (Section 7).
- A window function **can** appear in `ORDER BY` of the same query: `... ORDER BY rank() OVER (ORDER BY salary DESC) LIMIT 3` returned Ada, Grace, Alan (observed).
- Rows removed by `WHERE` are **not** in any window: filtering first changes the numbering (Section 8.3).
- `DISTINCT` is applied after the window values exist: `SELECT DISTINCT department_id, count(*) OVER (PARTITION BY department_id) FROM employees` returned three rows (`1 | 3`, `2 | 2`, `NULL | 1`).

## 3. Aggregates as window functions

Any aggregate (`sum`, `avg`, `count`, `min`, `max`, `string_agg`, `array_agg`, ...) becomes a window function by adding `OVER`:

```sql
SELECT department_id, sum(salary) AS payroll,
       round(100 * sum(salary) / sum(sum(salary)) OVER (), 1) AS pct
FROM employees GROUP BY department_id ORDER BY department_id;
```
```
 department_id |  payroll  | pct
---------------+-----------+------
             1 | 420000.00 | 60.9
             2 | 200000.00 | 29.0
               |  70000.00 | 10.1
```

`sum(sum(salary)) OVER ()`: the **inner** `sum` is the grouping aggregate; the **outer** one is a window function over the already-grouped rows. This is the window version of Lesson 17's "share of total": the plan is a single `WindowAgg` on top of the `HashAggregate` (observed), with no second pass over the base table.

Other facts:

- `FILTER` works on window aggregates: `count(*) FILTER (WHERE salary > 100000) OVER ()` returned 4 (observed).
- **`DISTINCT` inside a window aggregate is not implemented** in PostgreSQL: `count(DISTINCT department_id) OVER ()` fails with `DISTINCT is not implemented for window functions`. Compute it in a subquery.

### 3.1 No `ORDER BY` in the window: whole-partition value

`sum(x) OVER (PARTITION BY g)` gives every row of the partition the same total.

### 3.2 With `ORDER BY`: the default frame (a preview)

Adding `ORDER BY` to an **aggregate** window changes its meaning to a **running** value, because the default frame is "from the start of the partition **to the current row and its peers**" (`RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`; peers are rows tied on the `ORDER BY` key). Observed (scores `a 90, b 80, c 80, d 70, f 60`):

```sql
SELECT player, pts, sum(pts) OVER (ORDER BY pts DESC) AS run FROM sc WHERE pts IS NOT NULL ORDER BY pts DESC, player;
--  a | 90 |  90
--  b | 80 | 250      <- b and c are peers: both show 90 + 80 + 80
--  c | 80 | 250
--  d | 70 | 320
--  f | 60 | 380
```

Rows b and c show the **same** running total (250), not 170 and 250: ties are peers and enter the frame together. A true row-by-row running total needs `ROWS` and a tiebreaker (Lesson 20). Remember: **`ORDER BY` inside `OVER` on an aggregate = running, not whole-partition.**

## 4. Ranking functions

They take no arguments (except `ntile(n)`) and **require** the window `ORDER BY` to be meaningful. Data used (a temp table `sc(player, pts)`; note the NULL):

```sql
CREATE TEMP TABLE sc(player text, pts int);
INSERT INTO sc VALUES ('a',90),('b',80),('c',80),('d',70),('e',NULL),('f',60);
SELECT player, pts,
       row_number()  OVER w AS rn, rank() OVER w AS rnk, dense_rank() OVER w AS drnk,
       round(percent_rank() OVER w::numeric, 3) AS prnk,
       round(cume_dist()    OVER w::numeric, 3) AS cd,
       ntile(3) OVER w AS nt
FROM sc WINDOW w AS (ORDER BY pts DESC)
ORDER BY pts DESC, player;
```
```
 player | pts | rn | rnk | drnk | prnk  |  cd   | nt
--------+-----+----+-----+------+-------+-------+----
 e      |     |  1 |   1 |    1 | 0.000 | 0.167 |  1
 a      |  90 |  2 |   2 |    2 | 0.200 | 0.333 |  1
 b      |  80 |  3 |   3 |    3 | 0.400 | 0.667 |  2
 c      |  80 |  4 |   3 |    3 | 0.400 | 0.667 |  2
 d      |  70 |  5 |   5 |    4 | 0.800 | 0.833 |  3
 f      |  60 |  6 |   6 |    5 | 1.000 | 1.000 |  3
```

| Function | Rule | Ties (b, c) |
|---|---|---|
| `row_number()` | 1, 2, 3, ... unique per row in the partition | different numbers; **which tied row gets which is arbitrary** unless the `ORDER BY` has a tiebreaker |
| `rank()` | 1 + number of rows strictly before | same rank, then a **gap** (3, 3, then 5) |
| `dense_rank()` | 1 + number of distinct values before | same rank, **no gap** (3, 3, 4) |
| `percent_rank()` | (rank − 1) / (rows − 1), 0 to 1 | same value (0.400) |
| `cume_dist()` | rows ordered at or before this row (peers included) / rows | same value; last row is 1 |
| `ntile(n)` | split the ordered partition into `n` buckets as equal as possible; the first buckets get the extra rows | tied rows can land in **different** buckets |

Observations to keep:

1. **NULL sorts first under `DESC`** (NULL is the largest value, Lesson 10): player `e` with `pts = NULL` is rank **1**. Write `ORDER BY pts DESC NULLS LAST` when NULL means "no score": then `e` becomes rank 6 (observed).
2. **`ORDER BY` omitted**: all rows are peers: `rank() OVER ()` is 1 for every row; `row_number() OVER ()` numbers rows in whatever order they arrive (arbitrary).
3. `ntile(4)` over 6 rows gives bucket sizes 2, 2, 1, 1 (observed on `employees` by id): when rows do not divide evenly, earlier buckets are one row larger.
4. `rank`/`row_number` run **per partition**: on `employees` with `PARTITION BY department_id ORDER BY salary DESC` each department restarts at 1, and Jordan (NULL department) is rank 1 of his own partition.

**Choosing:** `row_number` for "pick exactly N" and de-duplication; `rank` when ties must share a position and gaps are acceptable (sports style); `dense_rank` for "top 3 distinct values"; `ntile` for quartiles/deciles (a bucket label, not a statistic); `percent_rank`/`cume_dist` for relative position.

## 5. Offset and value functions

| Function | Returns |
|---|---|
| `lag(expr [, offset [, default]])` | value from `offset` rows **before** the current row in the partition (default offset 1) |
| `lead(expr [, offset [, default]])` | value from `offset` rows **after** |
| `first_value(expr)` / `last_value(expr)` | first / last value **in the window frame** |
| `nth_value(expr, n)` | n-th value (1-based) **in the frame**; NULL if the frame has fewer rows |

`lag` and `lead` ignore the frame (they use partition position); `first_value`, `last_value` and `nth_value` use it.

```sql
SELECT id, name, salary,
       lag(salary)       OVER (ORDER BY hired_on) AS prev_sal,
       lead(name)        OVER (ORDER BY hired_on) AS next_name,
       lag(salary, 2, 0) OVER (ORDER BY hired_on) AS prev2_default0,
       hired_on
FROM employees ORDER BY hired_on;
```
```
 id |     name     |  salary   | prev_sal  |  next_name   | prev2_default0 |  hired_on
----+--------------+-----------+-----------+--------------+----------------+------------
  4 | Don Draper   | 110000.00 |           | Ada Lovelace |              0 | 2018-09-01
  1 | Ada Lovelace | 150000.00 | 110000.00 | Alan Turing  |              0 | 2019-03-01
  2 | Alan Turing  | 130000.00 | 150000.00 | Grace Hopper |      110000.00 | 2020-06-15
  3 | Grace Hopper | 140000.00 | 130000.00 | Peggy Olson  |      150000.00 | 2021-01-10
  5 | Peggy Olson  |  90000.00 | 140000.00 | Jordan Lee   |      130000.00 | 2022-02-20
  6 | Jordan Lee   |  70000.00 |  90000.00 |              |      140000.00 | 2023-05-05
```

- Off the edge of the partition `lag`/`lead` return NULL, or the third argument (the `0` above). The default must be compatible with the expression's type.
- A NULL **value** in the data is returned as NULL; it is not skipped (`IGNORE NULLS` is not available in PostgreSQL 16; a different design is needed to skip NULLs).
- Without a window `ORDER BY`, "previous" has no meaning: always order.

### 5.1 The `last_value` trap (default frame)

```sql
SELECT name, salary,
       first_value(name) OVER (ORDER BY salary DESC) AS top,
       last_value(name)  OVER (ORDER BY salary DESC) AS last_default,
       nth_value(name, 2) OVER (ORDER BY salary DESC) AS second
FROM employees ORDER BY salary DESC;
```
```
     name     |  salary   |     top      | last_default |    second
--------------+-----------+--------------+--------------+--------------
 Ada Lovelace | 150000.00 | Ada Lovelace | Ada Lovelace |
 Grace Hopper | 140000.00 | Ada Lovelace | Grace Hopper | Grace Hopper
 Alan Turing  | 130000.00 | Ada Lovelace | Alan Turing  | Grace Hopper
 Don Draper   | 110000.00 | Ada Lovelace | Don Draper   | Grace Hopper
 Peggy Olson  |  90000.00 | Ada Lovelace | Peggy Olson  | Grace Hopper
 Jordan Lee   |  70000.00 | Ada Lovelace | Jordan Lee   | Grace Hopper
```

`last_value` returns the **current row's own name**, not the last employee, because the default frame ends at the current row (and its peers). `nth_value(name, 2)` is NULL on the first row because the frame so far has one row. To get the real last row, widen the frame (Lesson 20 explains it fully):

```sql
last_value(name) OVER (ORDER BY salary DESC ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)   -- 'Jordan Lee' on every row (observed)
```

(An alternative with no frame: `first_value(name) OVER (ORDER BY salary ASC)`: reverse the order.)

## 6. Named windows and window inheritance

Repeat-free definitions with the `WINDOW` clause (after `HAVING`):

```sql
SELECT name, rank() OVER w, dense_rank() OVER w
FROM employees
WINDOW w AS (PARTITION BY department_id ORDER BY salary DESC)
ORDER BY department_id, salary DESC;
```

A window can **extend** a named one by adding `ORDER BY` (or a frame) if the base has none:

```sql
SELECT name, sum(salary) OVER (w ORDER BY id)             -- partition from w, order added here
FROM employees WINDOW w AS (PARTITION BY department_id) ORDER BY id;
-- Ada 150000, Alan 280000, Grace 420000, Don 110000, Peggy 200000, Jordan 70000   (running per department, observed)
```

You cannot add `PARTITION BY` to a base window that already has it, and you cannot override an `ORDER BY` the base already defines (documented rule).

## 7. Filtering on window results

Window values do not exist yet in `WHERE`: wrap the query.

```sql
SELECT customer_id, id, placed_at
FROM (
  SELECT customer_id, id, placed_at,
         row_number() OVER (PARTITION BY customer_id ORDER BY placed_at DESC, id DESC) AS rn
  FROM orders
  WHERE customer_id <= 3
) t
WHERE rn <= 3
ORDER BY customer_id, rn;          -- 9 rows: the same ids as the LATERAL query of Lesson 18
```

Result for customers 1–3: ids 200000, 186189, 172378 (customer 1); 190735, 188462, 174651 (customer 2); 193008, 179197, 176924 (customer 3), identical to Lesson 18 (`count = 9`, `sum(id) = 1661544`, observed).

(`QUALIFY`, a clause that filters on window results directly, exists in some other systems; PostgreSQL does not have it.)

### 7.1 Latest row per group (de-duplication)

```sql
SELECT customer_id, id FROM (
  SELECT customer_id, id,
         row_number() OVER (PARTITION BY customer_id ORDER BY placed_at DESC, id DESC) AS rn
  FROM orders WHERE customer_id <= 4) t
WHERE rn = 1 ORDER BY customer_id;       -- 200000, 190735, 193008, 197554
```

Use `row_number` (not `rank`) when you need **exactly one** row per group. With `rank() ... = 1`, ties for first place all survive. Always include a **deterministic tiebreaker** (`id`) in the window `ORDER BY`: without one, which tied row gets number 1 is not defined. (In this dataset no customer has two orders with the same `placed_at`, so the tiebreaker did not change the output here; with real data you cannot assume that.)

## 8. Plans and cost

### 8.1 `WindowAgg` and its `Sort`

```sql
EXPLAIN (COSTS OFF) SELECT name, rank() OVER (PARTITION BY department_id ORDER BY salary DESC) FROM employees;
```
```
 WindowAgg
   ->  Sort
         Sort Key: department_id, salary DESC
         ->  Seq Scan on employees
```

A window function needs its input **sorted by (partition keys, then order keys)**. The planner adds a `Sort` below `WindowAgg` unless an index or earlier step already provides that order. Windows with the **same** `PARTITION BY`/`ORDER BY` share one `WindowAgg`; observed with `sum(...) OVER (PARTITION BY department_id)` and `count(*) OVER (PARTITION BY department_id)`: one `WindowAgg` over one `Sort`. Add a window with a **different** ordering (`rank() OVER (ORDER BY salary)`) and the plan stacks two `WindowAgg`s with two `Sort`s: **each distinct window specification may cost another sort**. Reuse the same window when you can.

### 8.2 Top-N: `Run Condition` **[PG 15+]**

For the filter `rn <= 3` on a `row_number()` (or `rank()`) the plan shows (observed on 16.15):

```
 Aggregate (actual rows=1 loops=1)                     -- count(*) of rows with rn <= 3, all 10,000 customers
   ->  WindowAgg (actual rows=30000 loops=1)
         Run Condition: (row_number() OVER (?) <= 3)
         ->  Sort (actual rows=200000 loops=1)
               Sort Key: orders.customer_id, orders.placed_at DESC, orders.id DESC
               Sort Method: external merge  Disk: 5888kB
               ->  Seq Scan on orders (actual rows=200000 loops=1)
```

The `Run Condition` lets `WindowAgg` **stop emitting rows for a partition** once the condition can no longer be true (30,000 rows out instead of 200,000), but the **sort of all 200,000 rows still happened** and spilled to disk at this lab's default `work_mem` (the `Disk: 5888kB` figure is specific to this lab). With an index matching the window (`CREATE INDEX orders_cust_placed_idx ON orders (customer_id, placed_at DESC, id DESC)`, created for the experiment and dropped) the same query showed `Index Only Scan` directly under `WindowAgg` with **no `Sort`** (observed): the index supplies the order.

When the filter sits **inside** the subquery (`WHERE customer_id <= 3`), only 60 rows were scanned and sorted and the window emitted `actual rows=9`. For **all** groups with few rows wanted per group, compare this form with `LATERAL` (Lesson 18: one index probe per group, `Limit` per loop). Neither wins in general: the number of groups, rows per group and the index decide. Measure.

### 8.3 What the planner will and will not push below a window

- A filter on a **partition key** from outside a subquery can be pushed below the window (observed: `... FROM (SELECT ..., row_number() OVER (PARTITION BY customer_id ORDER BY id) ...) t WHERE customer_id = 7` plans `Filter: (customer_id = 7)` on the `Seq Scan` under the `WindowAgg`). It is safe because partitions are independent.
- A filter on **any other column** cannot be pushed, because it would change the numbering. Observed: numbering customer 7's orders and then keeping `id > 100000` gave `rn` 12, 13 for ids 100877, 114688; putting `id > 100000` **inside** the subquery gave `rn` 1, 2 for the same rows. Where you filter relative to the window is part of the meaning of the query.

## 9. Hands-on

Meridian v1 for 9.1–9.6; v2.1 for the rest (`SET timezone = 'UTC'`).

**9.1 Annotate, don't collapse:** run the Section 1 query; add `count(*) OVER (PARTITION BY department_id)`; compare with a `GROUP BY` version.

**9.2 Errors:** reproduce the three errors of 2.1 and the `DISTINCT` error of Section 3.

**9.3 Ranking:** create `sc`, run the Section 4 query; change to `NULLS LAST`; add `ORDER BY` removal and observe `rank() OVER ()`.

**9.4 Offsets:** run the `lag`/`lead` query; change the offset and default; run it with `PARTITION BY department_id`.

**9.5 `last_value` trap:** run 5.1; then fix it with the full frame and with a reversed order.

**9.6 Running vs whole:** run `sum(pts) OVER ()`, `OVER (ORDER BY pts DESC)` and `OVER (PARTITION BY ...)` on `sc`; explain the peer rows.

**9.7 (lab) Top-N:** run Section 7 and compare with the Lesson 18 `LATERAL` result (`count = 9`, `sum(id) = 1661544`).

**9.8 (lab) Plans:** `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` the all-customers top-3 query; note `Run Condition`, `Sort Method`; create the index, `ANALYZE orders`, repeat; drop the index.

**9.9 (lab) Where to filter:** reproduce the `rn` 12/13 vs 1/2 experiment of 8.3.

**9.10 (lab) Window sharing:** `EXPLAIN` one query with two windows of the same definition and one with a different ordering; count `WindowAgg` and `Sort` nodes.

## 10. Incorrect examples

```sql
-- 1. Window function in WHERE
SELECT * FROM employees WHERE salary > avg(salary) OVER ();                          -- ERROR

-- 2. Expecting the window ORDER BY to order the result
SELECT name, row_number() OVER (ORDER BY salary DESC) FROM employees;                -- output order not guaranteed

-- 3. last_value without a frame
SELECT last_value(name) OVER (ORDER BY salary DESC) FROM employees;                  -- current row, not the last row

-- 4. row_number with a tie and no tiebreaker
... row_number() OVER (PARTITION BY customer_id ORDER BY total DESC) ... WHERE rn = 1 -- arbitrary winner among equal totals

-- 5. rank() = 1 when exactly one row per group is required
... rank() OVER (PARTITION BY g ORDER BY x DESC) ... WHERE rk = 1                    -- ties all returned

-- 6. DISTINCT inside a window aggregate
SELECT count(DISTINCT department_id) OVER () FROM employees;                         -- ERROR

-- 7. Running total via the default frame with ties
SELECT sum(pts) OVER (ORDER BY pts DESC) ...                                         -- tied rows share a value

-- 8. NULL scores ranked first under DESC
SELECT rank() OVER (ORDER BY pts DESC) FROM sc;                                      -- NULL is rank 1: add NULLS LAST

-- 9. Filtering after numbering vs before
... FROM (SELECT ..., row_number() OVER (...) rn FROM t) x WHERE x.id > 100 ...      -- numbering includes the rows you later drop
```

## 11. Common misconceptions

- "Window functions are just `GROUP BY`." They keep every row; `GROUP BY` collapses.
- "`PARTITION BY` is `GROUP BY`." Same grouping idea (and NULLs are one partition), but it does not collapse rows.
- "`ORDER BY` inside `OVER` sorts my output." It orders rows within each partition for the function only.
- "`rank` and `row_number` differ only in name." Ties get the same rank and a gap; `row_number` is always unique.
- "`last_value` returns the last row." With the default frame it returns the current row's value.
- "`sum() OVER (ORDER BY x)` is a row-by-row running total." Peers (ties) share a value.
- "A window function can be used in `WHERE`." It cannot: filter in an outer query.
- "More windows are free." Each distinct window specification may need its own sort.
- "`ntile` gives exact percentiles." It splits rows into equal-count buckets, not by value; ties can be split across buckets.

## 12. Performance and security implications

1. **Sort cost dominates:** a `WindowAgg` needs its input sorted by partition then order keys. An index with those columns in that order and directions can remove the `Sort` (Lesson 31); otherwise sorting all rows may spill to disk (`Sort Method: external merge`, Lesson 10).
2. **Distinct window specs → multiple sorts:** share windows with `WINDOW` and align orderings.
3. **Top-N per group:** `row_number` + filter sorts everything first (the `Run Condition` only saves work above the sort); `LATERAL` with a matching index touches only N rows per group. Decide by measuring.
4. **Filter early** on partition keys and ordinary predicates *inside* the subquery when that is the meaning you want; it reduces what is sorted.
5. **Non-determinism:** missing tiebreakers produce different results between runs and versions; this is a correctness bug in reports and a flaky-test source.
6. **Security:** Row-Level Security policies apply to the rows scanned, so windows are computed over the rows the role can see (Lessons 48–49). Do not build window `ORDER BY` or `PARTITION BY` text from user input; allowlist columns and bind values (Lessons 48–49).

## 13. Connections

- Lesson 05 (logical order, aliases) · Lesson 10 (NULL ordering, tiebreakers, top-N sorts) · Lessons 11–12 (aggregates, `FILTER`; windows over grouped output) · Lesson 14 (`NULL` partitions behave like `GROUP BY` groups) · Lessons 16–18 (correlated subqueries and `LATERAL` as the older top-N tools; Lesson 17's share-of-total revisited).
- Lesson 20 (frames: `ROWS`/`RANGE`/`GROUPS`, running totals, moving averages, `EXCLUDE`) · Lesson 21 (gaps, sessions, percentiles, distinct counts) · Lesson 31 (indexes that supply window order) · Lessons 35–36 (reading `WindowAgg`, estimates) · Lessons 61–63 (top-N, de-duplication, sessionization, cohorts).

## 14. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1 with `SET timezone = 'UTC'`.

**Beginner**
- B1. List each employee with their salary and the average salary of **their department** using a window function; then reproduce the same numbers with `GROUP BY` and a join.
- B2. Number the employees by `hired_on` (oldest first) with `row_number()`.
- B3. For each employee show the salary of the previous hire (`lag` by `hired_on`).

**Predict the output**
- P1. `SELECT rank() OVER (ORDER BY x), dense_rank() OVER (ORDER BY x) FROM (VALUES (5),(5),(7),(9)) v(x);` (give all four rows)
- P2. `SELECT x, sum(x) OVER (ORDER BY x) FROM (VALUES (1),(2),(2),(4)) v(x) ORDER BY x;`
- P3. `SELECT x, last_value(x) OVER (ORDER BY x) FROM (VALUES (1),(2),(3)) v(x) ORDER BY x;`
- P4. `SELECT x, lag(x, 2, -1) OVER (ORDER BY x) FROM (VALUES (10),(20),(30)) v(x) ORDER BY x;`

**Query correction**
- Q1. "Employees above their department average": `SELECT * FROM employees WHERE salary > avg(salary) OVER (PARTITION BY department_id);` fails. Fix it (derived table), and say what happens to Jordan Lee (NULL department).
- Q2. "The most expensive order per customer" uses `rank() ... WHERE rk = 1`, and some customers appear twice. Explain and fix; add the tiebreaker.
- Q3. `SELECT name, last_value(salary) OVER (ORDER BY salary) FROM employees;` is meant to show the maximum salary on every row. Give two fixes.

**Intermediate (lab)**
- I1. For customers 1–2, each order with the **previous order's total**, the **days since the previous order** and a flag `total > previous` (partition by customer, order by `placed_at, id`).
- I2. Per country, the top-2 customers by paid revenue in September 2024 (UTC), once with `rank` and once with `row_number` + tiebreaker; explain any differences.
- I3. The share of each country in September paid revenue using `sum(sum(...)) OVER ()`; confirm it matches Lesson 17's CTE version.
- I4. Show with two queries that filtering `id > 100000` outside vs inside the window subquery changes `row_number` for customer 7.

**Schema/design**
- S1. A leaderboard table `scores(player_id, game_id, pts, at)` receives 20 million rows per month. Discuss: ranking per game on demand vs a maintained table, which index supports `row_number() OVER (PARTITION BY game_id ORDER BY pts DESC, at)`, ties policy, and what changes if players may have NULL scores.

**Performance diagnosis**
- D1. `SELECT ... row_number() OVER (PARTITION BY customer_id ORDER BY placed_at DESC, id DESC) ... WHERE rn <= 3` over 200,000 orders shows `Sort Method: external merge`. List three options (index, `work_mem` for the session, `LATERAL` form) and what you verify after each.

**Advanced**
- A1. Compute a "dedupe by email, keep the newest" query with `row_number`, then with `DISTINCT ON`; state the semantic differences (ties, NULL handling).
- A2. Write `percent_rank` and `cume_dist` by hand from `rank()` and counts, and check them against the built-ins on `sc`.

**Expert**
- E1. Explain why a filter on a partition key can be pushed below a window and a filter on another column cannot; construct a counterexample from the lab data where pushing it would change the answer.

**Debugging challenge.** Find at least five problems:

```sql
-- "Each customer's top 2 orders by total, and the gap to their best order"
SELECT customer_id, id, total, rk, total - last_value(total) OVER (PARTITION BY customer_id ORDER BY total DESC) AS gap
FROM (
  SELECT customer_id, id, total,
         rank() OVER (PARTITION BY customer_id ORDER BY total DESC) AS rk
  FROM orders
) t
WHERE rk <= 2 AND count(*) OVER (PARTITION BY customer_id) > 5;
```

## 15. Interview preparation

**Q1. "What is a window function and how does it differ from `GROUP BY`?"** It computes a value over a window of related rows and keeps every input row; `GROUP BY` collapses rows. *Evaluates:* basics.

**Q2. "`row_number` vs `rank` vs `dense_rank`?"** Unique numbers vs ties share a rank with gaps vs ties share a rank without gaps. *Evaluates:* precision with ties.

**Q3. "Why can't I use a window function in `WHERE`?"** Windows are computed after `WHERE`/`GROUP BY`/`HAVING`; wrap in a derived table/CTE and filter outside. *Evaluates:* logical order.

**Q4. "How do you get the latest row per group?"** `row_number() OVER (PARTITION BY g ORDER BY ts DESC, pk DESC)` and filter `= 1`; alternatives `DISTINCT ON`, `LATERAL ... LIMIT 1`; discuss indexes and ties. *Evaluates:* patterns.

**Q5. "What does the default frame do to `last_value` and `sum` with `ORDER BY`?"** It runs from the partition start to the current row and its peers: `last_value` returns the current row's value and `sum` is a running value with ties sharing. *Evaluates:* depth (leads into Lesson 20).

**Q6. "How does PostgreSQL execute a window function?"** Sort by partition and order keys, then `WindowAgg` streams through; identical windows share one pass; different windows add sorts; `Run Condition` (PG 15+) stops early for top-N filters. *Evaluates:* plan reading.

**Q7. "Top-N per group: window or `LATERAL`?"** Window: one pass, simple, sorts all rows unless indexed; `LATERAL`: one index probe per group, good with an index and few groups wanted. Measure. *Evaluates:* judgment.

**Q8. "How do NULLs affect partitioning and ranking?"** NULLs form one partition; in `ORDER BY ... DESC` NULLs rank first unless `NULLS LAST`. *Evaluates:* NULL handling.

## 16. Practical challenge

On Meridian v1 and v2.1 (session time zone UTC):

**A.** For every employee: department rank by salary (descending), difference from the department average, and share of the **company** payroll (percent, 1 decimal). Treat Jordan Lee's NULL department as its own partition.

**B.** For customers 1–2, from 2024-08-01, each order with the previous order's total, the days since the previous order and whether the total is larger than the previous one (the first order of each customer has NULLs).

**C.** For each country, the top-2 customers by **paid** revenue in September 2024 (UTC), showing both `rank` and `row_number` (with `customer_id` as tiebreaker); then count how many customers have `rank <= 3` across all countries.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
SELECT e.name, e.department_id AS dept, e.salary,
       rank() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC) AS dept_rank,
       round(e.salary - avg(e.salary) OVER (PARTITION BY e.department_id), 2) AS vs_dept_avg,
       round(100 * e.salary / sum(e.salary) OVER (), 1) AS pct_payroll
FROM employees e
ORDER BY e.department_id NULLS LAST, dept_rank, e.id;
```
```
     name     | dept |  salary   | dept_rank | vs_dept_avg | pct_payroll
--------------+------+-----------+-----------+-------------+-------------
 Ada Lovelace |    1 | 150000.00 |         1 |    10000.00 |        21.7
 Grace Hopper |    1 | 140000.00 |         2 |        0.00 |        20.3
 Alan Turing  |    1 | 130000.00 |         3 |   -10000.00 |        18.8
 Don Draper   |    2 | 110000.00 |         1 |    10000.00 |        15.9
 Peggy Olson  |    2 |  90000.00 |         2 |   -10000.00 |        13.0
 Jordan Lee   |      |  70000.00 |         1 |        0.00 |        10.1
```
The NULL department is one partition: Jordan is rank 1 and equals his own average. The company payroll is 690,000.

**B.**
```sql
SELECT customer_id, id, placed_at::date AS day, total,
       lag(total) OVER w AS prev_total,
       (placed_at::date - lag(placed_at::date) OVER w) AS days_since_prev,
       total > lag(total) OVER w AS bigger
FROM orders
WHERE customer_id <= 2 AND placed_at >= '2024-08-01'
WINDOW w AS (PARTITION BY customer_id ORDER BY placed_at, id)
ORDER BY customer_id, placed_at, id;
```
Customer 1: 154021 (2024-08-01, 157.77, NULLs), 156294 (18.78, prev 157.77, 4 days, `f`), 170105 (228.85, prev 18.78, 19 days, `t`), 172378 (89.86, prev 228.85, 3 days, `f`), 186189 (299.93, prev 89.86, 19 days, `t`), 200000 (20.00, prev 299.93, 19 days, `f`). Customer 2: 158567 (369.79, NULLs), 174651 (440.87, 22 days, `t`), 188462 (160.94, 19 days, `f`), 190735 (21.95, 3 days, `f`). The `WHERE` is applied **before** the window: the "previous" of the first row is NULL because earlier orders were filtered out, not because none exist. Move the date filter outside a subquery if you want the true previous order.

**C.**
```sql
WITH sept AS (
  SELECT c.country, o.customer_id, sum(o.total) AS revenue
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.status = 'paid' AND o.placed_at >= '2024-09-01' AND o.placed_at < '2024-10-01'
  GROUP BY c.country, o.customer_id),
r AS (
  SELECT *, rank() OVER (PARTITION BY country ORDER BY revenue DESC) AS rk,
            row_number() OVER (PARTITION BY country ORDER BY revenue DESC, customer_id) AS rn
  FROM sept)
SELECT country, customer_id, revenue, rk, rn FROM r WHERE rk <= 2 ORDER BY country, rk, customer_id;
```
Result: AR 804 (1210.69) and 5569 (1183.69); CO 3950 (1205.89) and 8715 (1178.89); ES 9277 (1193.29) and 4042 (1166.29); MX 7658 (1215.49) and 2423 (1188.49); US 7096 (1201.09) and 896 (1171.09). `rk` and `rn` agree because no revenues tie among the top rows here. The count of customers with `rank <= 3` is **15**, also because there are no ties (three per country). With ties, `rank` would return more than three and `row_number` exactly three.

</details>

## 17. Key takeaways

- A window function computes over related rows and **keeps every row**; `PARTITION BY` splits (NULLs are one partition), window `ORDER BY` orders within partitions, `FILTER` limits aggregate windows.
- Windows run **after** `WHERE`/`GROUP BY`/`HAVING`, **before** `DISTINCT`/`ORDER BY`/`LIMIT`; to filter on them, wrap the query. Where you filter relative to the window changes the numbering.
- `row_number` unique; `rank` ties + gaps; `dense_rank` ties, no gaps; `percent_rank`/`cume_dist` relative position; `ntile` equal-count buckets. **NULL ranks first under `DESC`**; always give a tiebreaker.
- `lag`/`lead` use partition position (default NULL at edges); `first_value`/`last_value`/`nth_value` use the **frame**. With the default frame `last_value` is the current row and `sum() OVER (ORDER BY ...)` is a running value in which ties share a result.
- Plan: `WindowAgg` over a `Sort` by (partition, order) keys; same window specs share one pass, different ones add sorts; `Run Condition` (PG 15+) trims top-N output but not the sort; a matching index can remove the sort.
- Partition-key filters push below a window, other filters do not. `DISTINCT` inside a window aggregate is not implemented; `QUALIFY` does not exist.
- Top-N per group: window + filter vs `LATERAL` + index: measure, don't assume.

## 18. References

- PostgreSQL documentation, Window Functions (tutorial): <https://www.postgresql.org/docs/current/tutorial-window.html>
- Window function syntax and calls: <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS>
- Built-in window functions (`row_number`, `rank`, `lag`, `last_value`, ...): <https://www.postgresql.org/docs/current/functions-window.html>
- `SELECT`, the `WINDOW` clause: <https://www.postgresql.org/docs/current/sql-select.html#SQL-WINDOW>
- Window function processing (order of evaluation): <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-WINDOW>
- Release notes for PostgreSQL 15 (window `Run Condition` optimization): <https://www.postgresql.org/docs/15/release-15.html>
- Using `EXPLAIN` (`WindowAgg`, `Sort Method`): <https://www.postgresql.org/docs/current/using-explain.html>
