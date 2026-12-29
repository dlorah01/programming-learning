---
layout: default
title: "Lesson 11 — Aggregates, GROUP BY, HAVING and DISTINCT Aggregates"
---

# Lesson 11 — Aggregates, `GROUP BY`, `HAVING` and `DISTINCT` Aggregates

**Module 5 — Aggregations and Grouping** · Lesson 1 of 2
**Prerequisites:** Lessons [02](02_relational_algebra_set_theory.md)–[03](03_null_three_valued_logic.md) (relational operators, NULL), [05](05_select_expressions_functions.md) (logical order), [09](09_filtering_predicates_pattern_matching.md)–[10](10_sorting_and_pagination.md) (filtering, ordering). Meridian v1 loaded; lab sections use Meridian v2 (Lesson 09, Section 6).
**Next:** Lesson 12 — Conditional Aggregation, `FILTER`, `GROUPING SETS`, `ROLLUP`, `CUBE`, Statistics (see [roadmap](00_roadmap.md)).

**Scope:** what an aggregate is, how `GROUP BY` partitions rows, the rule for what may appear in the `SELECT` list, `WHERE` vs `HAVING`, NULL and empty-set behavior of every common aggregate, `DISTINCT` inside aggregates, ordered aggregates (`string_agg`, `array_agg`), result types and overflow, the join **fan-out** trap, and how PostgreSQL executes grouping. `FILTER`, `GROUPING SETS`/`ROLLUP`/`CUBE` and statistical aggregates are Lesson 12; window functions are Module 8; reading plans in depth is Module 13.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`; node shapes and row counts only, no timings). Plans (parallel nodes, hash vs sort) can differ on your server (17+) and settings; reproduce the *reasoning*. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. Which rows does `WHERE` keep, and when does `WHERE` run relative to `SELECT`? (Lessons 03, 05)
2. What does `count(x)` do with NULLs, versus `count(*)`? (Lesson 03: write your prediction before reading Section 3.)
3. Why does a keyset cursor need a unique last key? (Lesson 10)
4. Lesson 02 lists grouping/aggregation (γ) beyond the primitive operators σ, π, ρ, ×, ∪, −. Why can those primitives not express "count the rows"?

## 1. Intuition

A **scalar function** maps one row to one value. An **aggregate** collapses *many rows into one value*: a count, a sum, a list. `GROUP BY` says "do that collapse once per distinct combination of these keys". The result has **one row per group**, so afterwards the individual rows are gone: you may only talk about the group keys and about aggregates over the group's rows.

In relational terms this is the *grouping/aggregation* operator γ that extends the algebra of Lesson 02 (pure algebra has no counting). It changes the **grain** of the result: from "one row per order" to "one row per country". Almost every aggregation bug is a **grain** bug: the rows entering the aggregate were not at the grain you thought (typically because a join multiplied them), or the output grain was not the one the reader assumed.

## 2. Aggregate functions without `GROUP BY`

With no `GROUP BY`, the whole input is **one group** and the result is **exactly one row**, even for empty input.

```sql
SELECT count(*), count(manager_id), sum(salary), avg(salary), min(salary), max(salary)
FROM employees WHERE false;
--  count | count | sum | avg | min | max
--      0 |     0 |     |     |     |          <- one row: counts are 0, everything else NULL
```

The most common aggregates **[Standard]** unless marked:

| Aggregate | Meaning | Over empty/all-NULL input |
|---|---|---|
| `count(*)` | number of rows | `0` |
| `count(expr)` | rows where `expr IS NOT NULL` | `0` |
| `count(DISTINCT expr)` | distinct non-NULL values | `0` |
| `sum(expr)` | total of non-NULL values | **NULL** (not 0) |
| `avg(expr)` | `sum / count` of non-NULL values | NULL |
| `min(expr)`, `max(expr)` | smallest/largest non-NULL value (any orderable type) | NULL |
| `bool_and`/`every`, `bool_or` | all/any true | NULL |
| `string_agg(expr, sep ORDER BY ...)` **[PG]** | concatenation | NULL |
| `array_agg(expr ORDER BY ...)`, `json_agg`, `jsonb_agg` **[PG]** | collect values | NULL |
| `any_value(expr)` **[PG 16+]** | an arbitrary value of the group | NULL |

Rule behind the table: **every aggregate except `count` ignores NULL inputs, and returns NULL when it saw no non-NULL input.** `count(*)` counts rows; `count(x)` counts non-NULL `x`.

## 3. NULL behavior in detail

Meridian v1 `employees` (6 rows; `manager_id` is NULL for Ada, Don and Jordan):

```sql
SELECT count(*) AS rows, count(manager_id) AS mgr, count(DISTINCT manager_id) AS dmgr FROM employees;
--  rows | mgr | dmgr
--     6 |   3 |    2          <- 3 non-NULL values (1, 1, 4); 2 distinct

SELECT avg(manager_id) AS a, avg(coalesce(manager_id, 0)) AS b FROM employees;
--  a = 2.0000000000000000 (6/3: NULLs ignored)     b = 1.00000000000000000000 (6/6: NULLs counted as 0)
```

Which one is *right* is a **business** decision, not a SQL one: "average salary of people who have a bonus" and "average bonus across all people" are different questions. `avg(x)` silently answers the first; if you meant the second, make the NULL meaning explicit with `COALESCE`.

The `sum` of nothing is NULL, which breaks arithmetic downstream (`NULL + 1` is NULL). When a report needs zero, say so: `coalesce(sum(total), 0)`. Verified: `SELECT coalesce(sum(salary), 0) FROM employees WHERE salary > 1e9` returns `0`.

## 4. `GROUP BY`

```sql
SELECT department_id, count(*) AS n, sum(salary) AS payroll, round(avg(salary), 2) AS avg_salary
FROM employees
GROUP BY department_id
ORDER BY department_id NULLS LAST;
--  department_id | n |  payroll  | avg_salary
--              1 | 3 | 420000.00 | 140000.00
--              2 | 2 | 200000.00 | 100000.00
--         (NULL) | 1 |  70000.00 |  70000.00
```

Things to notice:

1. **NULL is a group.** For grouping (and `DISTINCT`) PostgreSQL treats NULLs as *equal* to each other, though `NULL = NULL` is UNKNOWN in `WHERE` (Lesson 03). Jordan, who has no department, forms the third group, not nothing.
2. **One output row per distinct key combination.** With **no input rows and a `GROUP BY`**, the result has **zero** rows: `SELECT count(*) FROM employees WHERE false GROUP BY department_id` returns no rows, while the same without `GROUP BY` returns one row with `0`. This difference matters for dashboards that expect "a row of zeros".
3. **Row order is not defined.** Without `ORDER BY` the groups may come out in any order (a hash aggregate emits them in hash order). Always order explicitly (Lesson 10).
4. **You can group by expressions, output names and ordinals:** `GROUP BY date_trunc('month', placed_at)`, `GROUP BY d` (output alias; **[PG]** extension, the standard disallows it), `GROUP BY 1` (positional, fragile). Unlike `ORDER BY`, a bare name in `GROUP BY` prefers the **input column** if one has that name (**[PG]**). An alias that collides with a column name is a trap; rename it.
5. `GROUP BY ALL` is **not** accepted by 16.15 (syntax error). Do not rely on it; some other products support it.

### 4.1 The rule for the `SELECT` list

Every expression in the select list (and in `HAVING`, `ORDER BY`) must be one of:

- an aggregate (`sum(salary)`),
- an expression built only from **grouped** columns/expressions,
- a column **functionally dependent** on the grouped columns.

```sql
SELECT department_id, name, count(*) FROM employees GROUP BY department_id;
-- ERROR:  column "employees.name" must appear in the GROUP BY clause or be used in an aggregate function
```

Why: there is one output row per department, and a department has several names. Which one? The query has no answer, and PostgreSQL refuses rather than guess (MySQL's historical lenient mode picked arbitrarily). Options: add `name` to `GROUP BY` (changes the grain), aggregate it (`min(name)`, `string_agg(name, ', ')`), or declare "any is fine" with `any_value(name)` **[PG 16+]**: verified, it returns `Ada Lovelace` for department 1 on 16.15, but "any" is exactly what it means: no promise of *which*.

**Functional dependency:** the SQL standard allows any column determined by the grouped columns; **PostgreSQL recognizes this for a table's *primary key*** (not for other unique constraints). If you group by a table's primary key, every other column of that table is determined, so PostgreSQL accepts them without listing:

```sql
SELECT d.id, d.name, count(e.id) AS staff
FROM departments d LEFT JOIN employees e ON e.department_id = d.id
GROUP BY d.id            -- d.name is allowed: id is the primary key of departments
ORDER BY d.id;
--  1 Engineering 3 | 2 Sales 2 | 3 Finance 0 | 4 Legal 0
```

This works only for the **primary key of a table that appears in the query** (not for a merely `UNIQUE` column, and not for join results).

### 4.2 Grouping by expressions

```sql
SELECT date_trunc('month', placed_at) AS month, count(*) AS orders, sum(total) AS revenue
FROM orders GROUP BY 1 ORDER BY 1;
```

On Meridian v2 (session time zone UTC) this gives ten rows, `2024-01-01` through `2024-10-01`; January has 22,319 orders totaling 5,650,354.80 and October (partial) 2,721 orders. Remember Lesson 07: `date_trunc` on a `timestamptz` buckets by the **session time zone**, so two reporting sessions in different zones produce different monthly totals. Pin the zone in the query (`date_trunc('month', placed_at AT TIME ZONE 'America/Bogota')`) for reports.

## 5. `WHERE` vs `HAVING`

| | `WHERE` | `HAVING` |
|---|---|---|
| Runs | **before** grouping, per input row | **after** grouping, per group |
| Can use aggregates | **No** | Yes |
| Typical use | "which rows count" | "which groups to keep" |

```sql
SELECT department_id, count(*) FROM employees WHERE count(*) > 1 GROUP BY department_id;
-- ERROR:  aggregate functions are not allowed in WHERE

SELECT department_id, count(*) FROM employees GROUP BY department_id HAVING count(*) > 1 ORDER BY 1;
-- 1 | 3      2 | 2          (the NULL-department group has one row and disappears)

SELECT department_id, count(*) n FROM employees GROUP BY department_id HAVING n > 1;
-- ERROR:  column "n" does not exist       (HAVING cannot see select-list aliases)
```

(Logical order, Lesson 05: `FROM → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT`. `HAVING` is before `SELECT`, so aliases do not exist yet, while `ORDER BY` is after, so `ORDER BY n` works.)

**Put non-aggregate conditions in `WHERE`.** They filter rows *before* grouping, so less data is aggregated. PostgreSQL will usually move a `HAVING` condition that mentions only grouping columns down into the scan for you: verified, `GROUP BY status HAVING status = 'paid'` produced `Filter: (status = 'paid'::text)` on the scan. Do not depend on that for clarity: `WHERE` says what you mean.

**`HAVING` without `GROUP BY`** is legal: the whole table is the single group.

```sql
SELECT count(*) FROM employees HAVING count(*) > 5;    -- one row: 6
SELECT count(*) FROM employees HAVING count(*) > 10;   -- zero rows
```

You can also `ORDER BY` an aggregate: `ORDER BY count(*) DESC, department_id` (use a tiebreaker; Lesson 10).

## 6. `DISTINCT` inside aggregates

```sql
SELECT count(DISTINCT customer_id) AS buyers, count(*) AS orders, count(DISTINCT status) AS statuses FROM orders;
--  buyers 10000 | orders 200000 | statuses 4
SELECT sum(DISTINCT salary), sum(salary) FROM (VALUES (10),(10),(20)) t(salary);   --  30 | 40
```

- `DISTINCT` is applied to the aggregate's **input values**, per group, before aggregating. NULLs are not counted.
- **`sum(DISTINCT x)` is almost never what you want:** it adds each *value* once, so two different rows with equal amounts are treated as one. Use `count(DISTINCT key)` where `key` identifies an entity (customer id), not a measure.
- **Several columns:** `count(DISTINCT a, b)` does not exist (`ERROR: function count(integer, integer) does not exist`). Use a row value: `count(DISTINCT (department_id, manager_id))` (= 5 on Meridian v1). Unlike `count(DISTINCT a)`, this counts a pair even when its fields are NULL, including `(NULL, NULL)`, because the row value itself is not NULL. The `SELECT count(*) FROM (SELECT DISTINCT a, b ...)` form also gives 5. Pick the one whose NULL meaning you intend.
- **Cost:** distinct aggregates need to de-duplicate, typically via a sort. Verified plan for `count(DISTINCT customer_id)` over `orders`: `Aggregate -> Sort (Sort Key: customer_id) -> Seq Scan`. Mixing several distinct aggregates in one query multiplies the work. Alternatives (Module 13): pre-aggregate in a subquery, or approximate counts where exactness is not needed.

## 7. Ordered aggregates and collection aggregates **[PG]**

```sql
SELECT string_agg(name, ', ' ORDER BY name) FROM employees;
-- Ada Lovelace, Alan Turing, Don Draper, Grace Hopper, Jordan Lee, Peggy Olson

SELECT array_agg(manager_id ORDER BY id) FROM employees;       -- {NULL,1,1,NULL,4,NULL}   (array_agg keeps NULLs)
SELECT string_agg(manager_id::text, ',' ORDER BY id) FROM employees;   -- 1,1,4                    (string_agg skips NULLs)
```

- The `ORDER BY` **inside** the parentheses orders the aggregate's *input*; without it the order of concatenated items is unspecified (Lesson 10).
- `array_agg` keeps NULL elements; `string_agg`, `sum`, `avg`, etc. skip them. Know which family you are in.
- Over empty input, `array_agg`/`string_agg`/`json_agg` return **NULL**, not an empty array/string; wrap in `coalesce(..., '{}')` when the consumer needs a list.
- Large collections: an aggregate that builds an array of a million elements lives in memory in one backend. Fine for dozens, dangerous for unbounded sets.

## 8. Result types and numeric traps

Verified with `pg_typeof` on 16.15:

| Expression | Result type |
|---|---|
| `count(...)` | `bigint` |
| `sum(smallint)`, `sum(int)` | `bigint` (so `sum` of two `int4` values 2,147,483,647 and 1 returns 2147483648, no overflow) |
| `sum(bigint)`, `sum(numeric)` | `numeric` (arbitrary precision) |
| `sum(real)` / `sum(double precision)` | `real` / `double precision` |
| `avg(int)`, `avg(bigint)`, `avg(numeric)` | `numeric` |
| `min`/`max(x)` | same type as `x` |

Practical rules:

- **`avg` of integers is a `numeric`**, not an integer division: no truncation. But `sum(a) / count(*)` with `bigint` operands *is* integer division (Lesson 06), which is a classic wrong-average bug. Use `avg`, or cast: `sum(a)::numeric / count(*)`.
- **Floating-point sums accumulate representation error:** `sum(x::float8)` over `0.1, 0.2, 0.3` gives `0.6000000000000001`, `avg` gives `0.20000000000000004`, while the `numeric` versions give exactly `0.6`/`0.2`. Money and any value that must reconcile belong in `numeric` (Lesson 06).
- `min`/`max` on text use the **collation** (Lesson 10): they depend on locale just like `ORDER BY`.
- `bool_and(salary > 100000)`, `bool_or(...)` and its synonym `every(...)` are the readable way to ask "do all/any rows satisfy".

## 9. The grain trap: joins multiply rows before aggregates see them

Aggregates run on the rows **after** the join. If the join duplicates rows, aggregates over the *duplicated side* are inflated.

Meridian v2: each of the 10,000 customers has exactly 20 orders; 2,000 customers per country.

```sql
SELECT c.country, count(*) AS joined_rows, count(DISTINCT c.id) AS customers
FROM customers c JOIN orders o ON o.customer_id = c.id
GROUP BY c.country ORDER BY 1;
--  AR | 40000 | 2000     CO | 40000 | 2000    ...    (count(*) counts ORDERS, not customers)

SELECT sum(c.id) FROM customers c WHERE country = 'CO';                                   -- 10005000
SELECT sum(c.id) FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.country = 'CO';   -- 200100000 (= 20 x 10005000)
```

A sum over a *customer-level* attribute after joining to orders is multiplied by 20. The **child-side** aggregate (`sum(o.total)`) is correct (both the join-then-group and the pre-aggregate-then-join forms below produced identical country totals: AR 10,199,050.00, CO 10,199,050.00, ES 10,197,580.00, MX 10,199,540.00, US 10,197,100.00).

Defenses:

1. **Know the grain** of each table in the join before you aggregate; write it in a comment.
2. **Aggregate first, join second** when you need aggregates from several child tables: otherwise the two children multiply each other (an `orders × payments` product). Pre-aggregate each child to one row per parent, then join (Lesson 13 expands this).
3. Use `count(DISTINCT parent.key)` to count parents, never `count(*)`.
4. **Sanity-check** totals against an independent query (`SELECT sum(total) FROM orders`).

### 9.1 `LEFT JOIN` and counting zero

`count(*)` counts rows, and an unmatched `LEFT JOIN` still yields **one** row (with NULLs on the right). To count *matches*, count a column from the optional side:

```sql
SELECT c.id, count(*) AS c_star, count(o.id) AS c_col
FROM customers c LEFT JOIN orders o
  ON o.customer_id = c.id AND o.status = 'cancelled' AND o.total > 499.99
WHERE c.id <= 3 GROUP BY c.id ORDER BY 1;
--  1 | 1 | 0     2 | 1 | 0     3 | 1 | 0       (no order satisfies the ON condition: count(*)=1, count(o.id)=0)
```

Also: a filter on the optional side belongs in the **`ON`** clause, not `WHERE`; in `WHERE` it removes the unmatched (all-NULL) rows and silently turns the outer join into an inner join (Lesson 14). The practical challenge makes you measure this.

## 10. How PostgreSQL executes aggregation **[PG]**

Verified plan shapes on 16.15 (200,000 orders; 10,000 customers):

```
count(*) FROM orders                                  Aggregate -> Seq Scan on orders
GROUP BY customer_id (10,000 groups)                  HashAggregate (Group Key: customer_id) -> Seq Scan
GROUP BY status (4 groups)                            Finalize GroupAggregate -> Gather Merge -> Sort -> Partial HashAggregate -> Parallel Seq Scan
GROUP BY status HAVING count(*) > 20000               same, with  Filter: (count(*) > 20000)  on the Finalize node
count(DISTINCT customer_id)                           Aggregate -> Sort (Sort Key: customer_id) -> Seq Scan
max(id)                                               Result -> InitPlan -> Limit -> Index Only Scan Backward using orders_pkey
max(total)  (no index on total)                       Aggregate -> Seq Scan
```

What this tells you:

1. **Two strategies:** `HashAggregate` builds a hash table of groups (any input order); `GroupAggregate` needs input sorted by the group key (cheap if an index supplies the order, otherwise a `Sort`).
2. **Parallel aggregation** splits into `Partial` aggregates in workers and a `Finalize` step; the shape you see depends on settings and table size.
3. **`count(*)` reads the table.** PostgreSQL does not keep a row count: each transaction sees its own set of row versions (MVCC, Module 15), so the engine has to visit rows (or an index) to count visible ones. There is no `SELECT count(*)` shortcut in the plan above. Exactness costs a scan; for "about how many" on huge tables, planner estimates or a maintained counter are the usual substitutes (Module 13).
4. **`min`/`max` can use an index:** with a B-tree on the column, `max(id)` becomes a `LIMIT 1` backward index scan. Without an index (`total`), it scans everything.
5. **Spilling:** a hash aggregate that exceeds `work_mem` spills to disk in batches **[PG 13+]**. Verified with `SET work_mem = '64kB'`: `Partial HashAggregate ... Batches: 21 Memory Usage: 137kB Disk Usage: 3432kB` (the figures are machine- and version-specific; the *Batches > 1* label is what to look for).
6. `HAVING` conditions on aggregates (`count(*) > 20000`) can only be applied after the groups are complete, as a `Filter` on the aggregate node.

## 11. Hands-on

Run on Meridian v1 for 11.1–11.4 and Meridian v2 for the rest.

**11.1 Empty and NULL:** run the empty-input query in Section 2 with and without `GROUP BY`; run Section 3's two `manager_id` queries; explain `2.0` vs `1.0`.

**11.2 `GROUP BY` rules:** reproduce the two errors in Sections 4.1 and 5; then fix each in two ways.

**11.3 Functional dependency:** run the `GROUP BY d.id` query; change it to `GROUP BY d.name` and `SELECT d.id, ...`; explain why the second fails.

**11.4 `DISTINCT`:** run the `count(DISTINCT ...)` queries in Section 6, including the multi-column error and the row-value form.

**11.5 (lab) Grain:** reproduce Section 9's `count(*)` vs `count(DISTINCT c.id)` and the `sum(c.id)` inflation (20×); compute the correct per-country customer count three ways.

**11.6 (lab) Plans:** run each `EXPLAIN (COSTS OFF)` in Section 10; then `SET work_mem = '64kB'` and `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` the 10,000-group aggregate; find the `Batches` line; `RESET work_mem`.

**11.7 (lab) Types:** run the `pg_typeof` checks in Section 8; then compute the float and numeric sums of `0.1, 0.2, 0.3`.

## 12. Incorrect examples

```sql
-- 1. Non-grouped column
SELECT department_id, name, count(*) FROM employees GROUP BY department_id;     -- ERROR

-- 2. Aggregate in WHERE
SELECT department_id FROM employees WHERE avg(salary) > 100000 GROUP BY department_id;   -- ERROR

-- 3. Alias in HAVING
SELECT department_id, count(*) n FROM employees GROUP BY department_id HAVING n > 1;     -- ERROR

-- 4. Nested aggregate
SELECT department_id, sum(count(*)) FROM employees GROUP BY department_id;               -- ERROR: aggregate function calls cannot be nested

-- 5. Wrong grain (customer attribute summed after a join to orders)
SELECT sum(c.id) FROM customers c JOIN orders o ON o.customer_id = c.id;                 -- any customer-level measure: inflated 20x on Meridian v2

-- 6. count(*) over an outer join to count matches
SELECT c.id, count(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id;   -- unmatched customers report 1

-- 7. WHERE on the optional side of an outer join
... LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = 'paid'   -- inner join in disguise

-- 8. sum(DISTINCT amount) to "deduplicate"
SELECT sum(DISTINCT total) FROM orders;      -- merges different orders that share an amount

-- 9. Integer division for an average
SELECT sum(qty) / count(*) FROM order_items; -- truncates when both are integer types

-- 10. Float money
SELECT sum(price_float) FROM sales;          -- representation error

-- 11. Trusting the order of groups
SELECT country, count(*) FROM customers GROUP BY country;   -- no ORDER BY
```

## 13. Common misconceptions

- "`count(col)` and `count(*)` are the same." They differ whenever `col` has NULLs.
- "`sum` of nothing is zero." It is NULL; only `count` returns 0.
- "`HAVING` is a `WHERE` for aggregates, so I can always use either." Row conditions belong in `WHERE`: they filter before grouping.
- "`GROUP BY` also sorts." Sometimes the plan sorts, but it is not guaranteed; add `ORDER BY`.
- "A group by NULL doesn't exist because `NULL = NULL` is unknown." For `GROUP BY` and `DISTINCT`, NULLs are grouped together.
- "`count(*)` is instant in PostgreSQL." It is a scan (Section 10).
- "The average of averages is the average." Only if every group has the same size; carry `sum` and `count` instead.
- "A distinct count is exact and cheap." Exact, but it needs de-duplication (usually a sort).

## 14. Performance and security implications

1. Filter early (`WHERE`), aggregate narrow rows (select only needed columns), and aggregate **before** joining when the join would multiply rows.
2. Many groups means a big hash table: memory is bounded by `work_mem` per hash node, spilling to disk beyond it. Unbounded `GROUP BY` on high-cardinality keys (user ids, session ids) is a capacity decision.
3. Distinct aggregates and `array_agg`/`string_agg` over large groups are memory and sort heavy.
4. For dashboards repeating the same heavy aggregate, consider pre-aggregated tables or materialized views (Module 11) and refresh strategy; measure first.
5. **Security:** aggregates can leak. A report limited to "your department" that exposes `count(*)` or `avg(salary)` over small groups reveals individuals (a group of one is an individual). Apply minimum group sizes (`HAVING count(*) >= 5`) on any user-facing statistic, and apply row-level security *before* aggregation (Module 17).
6. User-controlled grouping or aggregate choice must be allowlisted like `ORDER BY` (Lesson 10); column names cannot be bound parameters.

## 15. Connections

- Lesson 02 (grouping extends the algebra) · Lesson 03 (NULL-ignoring aggregates, NULL as one group) · Lesson 05 (logical order explains `WHERE` vs `HAVING` vs aliases) · Lesson 06 (numeric vs float, integer division) · Lesson 07 (`date_trunc` and time zones) · Lesson 10 (ordering groups, ordered aggregates, tiebreakers).
- Lesson 12 (`FILTER`, `GROUPING SETS`, `ROLLUP`, `CUBE`, statistics) · Lesson 13 (join fan-out, aggregate-then-join) · Lesson 14 (outer joins, `count(o.id)`, `ON` vs `WHERE`) · Module 8 (windows: aggregates that do **not** collapse rows) · Module 11 (materialized views) · Module 13 (hash vs sort aggregate, estimates) · Module 15 (why `count(*)` scans) · Module 17 (small-group disclosure).

## 16. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.

**Beginner**
- B1. On Meridian v1, how many employees per department, and what is the average salary per department? Include the employee without a department.
- B2. What is `count(*)` and what is `count(manager_id)` on `employees`? Why do they differ?
- B3. List departments (from `departments`) with their employee counts, including departments with zero employees.

**Predict the output**
- P1. `SELECT count(*), count(department_id), count(DISTINCT department_id), sum(manager_id), max(hired_on) FROM employees;`
- P2. `SELECT department_id, bool_and(salary >= 90000) FROM employees GROUP BY department_id ORDER BY 1 NULLS LAST;`
- P3. `SELECT count(*), sum(salary) FROM employees WHERE salary > 1000000;` and the same with `GROUP BY department_id`.
- P4. `SELECT array_agg(department_id ORDER BY id), string_agg(department_id::text, ',' ORDER BY id) FROM employees;`

**Query correction**
- Q1. `SELECT department_id, name, avg(salary) FROM employees GROUP BY department_id;`: explain and give two fixes with different meanings.
- Q2. `SELECT status, count(*) FROM orders WHERE count(*) > 1000 GROUP BY status;`
- Q3. "Average order value per country" written as `SELECT country, sum(total) / count(*) FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY country;` returns a plausible number. Explain whether it is correct, what types are involved, and when it would be wrong.

**Intermediate (lab)**
- I1. Orders per `status` with count, min, max and average `total`; then restrict to statuses with more than 20,000 orders using `HAVING`; then re-run with the status test in `WHERE` and compare the plans.
- I2. Per country: number of customers, number who placed at least one order, and total revenue; do it two ways (join-then-group and aggregate-then-join) and prove they agree.
- I3. Number of orders and distinct active days (`placed_at::date`) per customer for the first five customers; explain the choice of time zone behind `::date` (Lesson 07).

**Schema/design**
- S1. A dashboard needs "revenue by country by month" refreshed every minute from a 200-million-row `orders` table. Discuss options (live query, summary table maintained by trigger or job, materialized view), staleness, and the correctness risks of each, without claiming speedups you have not measured.

**Performance diagnosis**
- D1. `SELECT customer_id, count(*) FROM orders GROUP BY customer_id` reports `Batches: 21 ... Disk Usage` in `EXPLAIN ANALYZE`. Explain what is happening, name the setting, list three ways to reduce the work, and state what you would measure before raising memory globally.

**Advanced**
- A1. Customers whose number of orders is above the average number of orders per customer (use only constructs from this lesson plus a subquery); note why the answer is empty on Meridian v2 and how you would verify that quickly.
- A2. Write a query returning, per country, the number of customers with *no* orders, using `LEFT JOIN` + `HAVING`. Then rewrite with `NOT EXISTS`, and explain why `count(*) = 0` can never be true in the first form.

**Expert**
- E1. Explain why `avg(avg_per_group)` differs from the overall average, then derive the correct way to combine per-shard `(sum, count)` pairs from three database shards, including how to combine `min`, `max`, and a distinct count (what is *not* possible exactly?).

**Debugging challenge.** Find five problems:

```sql
-- "Average basket value of repeat customers per country in 2024"
SELECT country, customer_id, avg(total) AS basket
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.placed_at BETWEEN '2024-01-01' AND '2024-12-31'
GROUP BY country
HAVING basket > 100 AND count(*) > 1
ORDER BY country;
```

## 17. Interview preparation

**Q1. "What is the difference between `WHERE` and `HAVING`?"** `WHERE` filters rows before grouping and cannot use aggregates; `HAVING` filters groups after aggregation. Row-level conditions belong in `WHERE`. *Evaluates:* logical query order.

**Q2. "Why does `SELECT a, b, count(*) ... GROUP BY a` fail?"** `b` is neither grouped nor aggregated, so a group has several candidate values; fix by grouping, aggregating, or relying on a functional dependency (grouping by the primary key). *Evaluates:* grain.

**Q3. "How do aggregates treat NULL?"** Ignored by every aggregate except `count(*)`; `sum/avg/min/max` over no non-NULL input give NULL; `count` gives 0; NULLs form one group in `GROUP BY`. *Evaluates:* NULL semantics.

**Q4. "Count the customers with no orders."** `LEFT JOIN` with the order filter in `ON` and `HAVING count(o.id) = 0`, or `NOT EXISTS`; `count(*)` would count the NULL-extended row as 1. *Evaluates:* outer join + aggregate correctness.

**Q5. "A report double-counts revenue after adding a join. Why?"** The join changed the grain: parent rows repeat per child, so parent-level sums are multiplied. Pre-aggregate children, or aggregate at the right grain. *Evaluates:* debugging.

**Q6. "Why is `count(*)` slow on big PostgreSQL tables?"** Row visibility is per transaction (MVCC), so there is no stored global count; it must visit rows or an index. Use estimates or a maintained counter when exactness is unnecessary. *Evaluates:* internals awareness.

**Q7. "`HashAggregate` vs `GroupAggregate`?"** Hash builds a hash table of groups from unsorted input and may spill when it exceeds `work_mem`; Group needs sorted input (from an index or a `Sort`) and streams groups. *Evaluates:* plan literacy.

## 18. Practical challenge

On Meridian v2 (session time zone UTC):

**A.** "Best repeat buyers in Colombia in September 2024": for customers with `country = 'CO'`, using only **paid** orders placed in September 2024 (half-open range), show per customer the number of orders, total spent, average order total (2 decimals), and the number of distinct calendar days with an order. Keep customers with **at least 3 orders and more than 900 spent**. Show the top 5 by total spent (deterministic order), and say how many customers qualify in total.

**B.** "How many Colombian customers placed **no** paid order on 2024-09-15 (UTC)?" Write it with `LEFT JOIN` + `GROUP BY` + `HAVING`, then with `NOT EXISTS`, show they agree, and then show two plausible-looking *wrong* versions and what they return.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
SELECT c.id,
       count(*)                                 AS orders,
       sum(o.total)                             AS spent,
       round(avg(o.total), 2)                   AS avg_total,
       count(DISTINCT o.placed_at::date)        AS active_days
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'CO'
  AND o.status  = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-01 00:00:00+00'
  AND o.placed_at <  TIMESTAMPTZ '2024-10-01 00:00:00+00'
GROUP BY c.id
HAVING count(*) >= 3 AND sum(o.total) > 900
ORDER BY spent DESC, c.id
LIMIT 5;
```
```
  id  | orders |  spent  | avg_total | active_days
------+--------+---------+-----------+-------------
 3950 |      3 | 1205.89 |    401.96 |           3
 8715 |      3 | 1178.89 |    392.96 |           3
 3480 |      3 | 1151.89 |    383.96 |           3
 2515 |      3 | 1148.89 |    382.96 |           3
 4455 |      3 | 1125.74 |    375.25 |           3
```
**32** customers qualify (the same query wrapped in `SELECT count(*) FROM (...) s` without `ORDER BY/LIMIT`).
Reasoning:
- Every row condition (`country`, `status`, the half-open date range) is in `WHERE` and shrinks the input *before* grouping; only the aggregate conditions are in `HAVING`.
- `GROUP BY c.id` is enough: only `c.id` and aggregates are selected. If you also selected `c.name`, grouping by the primary key would cover it (functional dependency).
- The `INNER JOIN` is correct here because customers with no qualifying order cannot satisfy `count(*) >= 3` anyway. Order is `spent DESC, c.id`: the tiebreaker makes the top 5 deterministic (Lesson 10).
- `count(DISTINCT o.placed_at::date)` buckets days by the **session** time zone (UTC here). For a Colombian business day, use `(o.placed_at AT TIME ZONE 'America/Bogota')::date`; results can differ near midnight UTC.
- The grain is one row per paid order after the join to `customers` (each order matches exactly one customer), so there is no fan-out in this query.

**B.**
```sql
-- correct, with LEFT JOIN
SELECT count(*) FROM (
  SELECT c.id
  FROM customers c
  LEFT JOIN orders o
    ON  o.customer_id = c.id
    AND o.status = 'paid'
    AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00'
    AND o.placed_at <  TIMESTAMPTZ '2024-09-16 00:00:00+00'
  WHERE c.country = 'CO'
  GROUP BY c.id
  HAVING count(o.id) = 0
) s;                                                    -- 1900

-- correct, with NOT EXISTS
SELECT count(*) FROM customers c
WHERE c.country = 'CO'
  AND NOT EXISTS (SELECT 1 FROM orders o
                  WHERE o.customer_id = c.id AND o.status = 'paid'
                    AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00'
                    AND o.placed_at <  TIMESTAMPTZ '2024-09-16 00:00:00+00');   -- 1900
```
Sanity check: 100 Colombian customers *do* have a paid order that day (`JOIN` with the same conditions, `GROUP BY c.id`), and 1900 + 100 = 2000 = all Colombian customers.

Wrong version 1: **`count(*) = 0` in `HAVING`** (right-side filters still in `ON`): returns **0**. An unmatched customer produces one NULL-extended row, so its `count(*)` is 1, never 0.
Wrong version 2: **order filters in `WHERE`** (`WHERE c.country = 'CO' AND o.status = 'paid' AND o.placed_at ...` with `count(o.id) = 0`): returns **0**. The `WHERE` removes the NULL-extended rows (NULL fails the predicates), so the "outer" join behaves like an inner join and no customer can have zero orders.

Both wrong versions returned plausible-looking numbers (zero is a perfectly valid-looking count); only the cross-check against `NOT EXISTS` and the 1900 + 100 = 2000 identity exposes them. Always validate aggregates against an independent query.

</details>

## 19. Key takeaways

- An aggregate collapses rows; `GROUP BY` sets the **grain** of the result. Know the grain of every table and of the output.
- Aggregates ignore NULL (except `count(*)`); `sum/avg/min/max` of nothing is NULL; no `GROUP BY` means one group and one row even for empty input; with `GROUP BY` and no rows, zero rows. NULLs form one group.
- Select-list rule: grouped expressions, aggregates, or columns functionally dependent on a grouped primary key. `any_value` (PG 16+) says "any is fine" explicitly.
- Row conditions in `WHERE`, group conditions in `HAVING`; `HAVING` cannot see select-list aliases; `GROUP BY` does not guarantee order.
- `DISTINCT` inside aggregates de-duplicates *values*; `count(DISTINCT key)` counts entities, `sum(DISTINCT measure)` is nearly always a bug; multiple columns need a row value.
- Joins multiply rows: aggregates over the duplicated side inflate. Aggregate first or count distinct keys. After a `LEFT JOIN`, count a column of the optional side and keep its filters in `ON`.
- Types: `sum(int)` → `bigint`, `avg` → `numeric`, floats accumulate error; `count(*)` scans in PostgreSQL; hash aggregates spill past `work_mem`.
- Aggregates over small groups can disclose individuals; enforce minimum group sizes.

## 20. References

- PostgreSQL documentation, Aggregate Functions: <https://www.postgresql.org/docs/current/functions-aggregate.html>
- Aggregate expressions (`DISTINCT`, `ORDER BY`, `FILTER` syntax): <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES>
- The `GROUP BY` and `HAVING` clauses: <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUP>
- Tutorial: Aggregate Functions: <https://www.postgresql.org/docs/current/tutorial-agg.html>
- Resource consumption (`work_mem`, `hash_mem_multiplier`): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
- Data type formatting and numeric types (`numeric` vs floating point): <https://www.postgresql.org/docs/current/datatype-numeric.html>
- Multi-column `DISTINCT`/row constructors: <https://www.postgresql.org/docs/current/sql-expressions.html#SQL-SYNTAX-ROW-CONSTRUCTORS>
