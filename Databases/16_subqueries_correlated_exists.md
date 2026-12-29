---
layout: default
title: "Lesson 16 — Scalar, Correlated and Non-Correlated Subqueries; ANY and ALL"
---

# Lesson 16 — Scalar, Correlated and Non-Correlated Subqueries; `ANY` and `ALL`

**Module 7 — Subqueries, CTEs and Advanced Query Composition** · Lesson 1 of 3
**Prerequisites:** Lessons [03](03_null_three_valued_logic.md) (3VL), [05](05_select_expressions_functions.md) (logical order, scoping), [11](11_aggregates_group_by_having.md) (aggregates), [14](14_outer_semi_anti_joins.md) (`EXISTS`/`IN`, semi and anti joins), [15](15_join_algorithms.md) (plans, `loops`). Meridian v1 and v2.1 loaded.
**Next:** Lesson 17 — CTEs, Derived Tables, Materialization and Composition Patterns (see [roadmap](00_roadmap.md)).

**Scope:** a **subquery** is a `SELECT` nested inside another statement. This lesson covers the four things a subquery can be (a single value, a row, a set/table, an existence test), **correlated vs non-correlated** subqueries and how they execute, the `ANY`/`SOME`/`ALL` quantified comparisons and their NULL and empty-set behavior, subqueries inside `UPDATE`/`DELETE`, and rewriting correlated subqueries into joins. `EXISTS`/`IN`/anti-join mechanics were Lesson 14; CTEs are Lesson 17; `LATERAL` is Lesson 18.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`; node types, row counts and loops only, no timings). Experiments used `SET max_parallel_workers_per_gather = 0;` where noted. Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. Which of `x IN (SELECT ...)` and `x NOT IN (SELECT ...)` misbehaves when the subquery returns a NULL, and why? (Lesson 14)
2. In a plan, what does `loops=2000` on a child node mean? (Lesson 15)
3. What does `avg(x)` return over an empty set? `count(*)`? (Lesson 11)
4. In which order are the clauses of a `SELECT` logically processed? Where can an inner query "see" outer columns? Write your prediction before Section 5. (Lesson 05)

## 1. Intuition

A query often needs the *result of another query* as an ingredient: "employees paid more than the **average** salary", "departments **with** at least one employee", "orders above **their own customer's** average". A subquery lets you write that ingredient in place. What distinguishes subqueries is the **shape of the result** they must return and whether they **refer to the outer query**.

| Shape the subquery returns | Used as | Example |
|---|---|---|
| **Scalar**: exactly one column, at most one row | a value anywhere an expression is allowed | `salary > (SELECT avg(salary) FROM employees)` |
| **Row**: several columns, at most one row | a row value | `(a, b) = (SELECT x, y ...)` |
| **Set / table**: one or more columns, any number of rows | with `IN`, `ANY`, `ALL`, `EXISTS`, or in `FROM` | `id IN (SELECT ...)`, `FROM (SELECT ...) t` |
| **Existence test** | `EXISTS (...)`: only whether any row exists | Lesson 14 |

| Reference to the outer query | Name | Evaluated |
|---|---|---|
| none | **non-correlated** (uncorrelated) | conceptually once |
| refers to outer columns | **correlated** | conceptually once **per outer row** |

"Conceptually" matters: the optimizer may execute things very differently, and when it does not, correlated subqueries are the usual source of "N+1" performance problems inside SQL.

## 2. Scalar subqueries

A scalar subquery must return **exactly one column**, and **at most one row**:

```sql
SELECT name, salary FROM employees WHERE salary > (SELECT avg(salary) FROM employees) ORDER BY salary DESC;
--  Ada Lovelace 150000.00 | Grace Hopper 140000.00 | Alan Turing 130000.00        (the average is 115,000.00)

SELECT name FROM employees WHERE salary = (SELECT max(salary) FROM employees);       -- Ada Lovelace
```

The rules, each verified on Meridian v1:

| Situation | Behavior |
|---|---|
| Subquery returns **more than one row** | `ERROR: more than one row returned by a subquery used as an expression` (a **run-time** error: the same query can work for months and fail when data changes) |
| Subquery returns **no rows** | the scalar value is **NULL**, with no error: `SELECT (SELECT id FROM departments WHERE name = 'Nope')` returns NULL |
| An aggregate with no `GROUP BY` | always exactly one row: `count(*)` gives `0` over an empty set, others give NULL (Lesson 11) |
| More than one column | `ERROR: subquery must return only one column` |

Consequences:

- **Guarantee one row** structurally, not by hope: an aggregate (`max`, `min`), a lookup by a **unique key** (`WHERE d.id = e.department_id` against a primary key), or `ORDER BY ... LIMIT 1` **with a total order**. `LIMIT 1` *without* `ORDER BY` returns an arbitrary row (Lesson 10): on the lab, `(SELECT id FROM orders WHERE customer_id = 7 LIMIT 1)` returned `6646` while the newest order for that customer, `ORDER BY placed_at DESC, id DESC LIMIT 1`, is `192835`.
- **NULL from "no row" propagates**: `x = (SELECT ... no rows)` is UNKNOWN, so the outer row is filtered out; in a select list it shows as NULL.

Where scalar subqueries may appear: `WHERE`, `HAVING`, the `SELECT` list, `ORDER BY`, `UPDATE ... SET col = (...)`, `INSERT ... VALUES ((...))`, `CASE`, function arguments.

```sql
-- in the select list (correlated: refers to d)
SELECT d.name,
       (SELECT count(*)    FROM employees e WHERE e.department_id = d.id) AS staff,
       (SELECT max(salary) FROM employees e WHERE e.department_id = d.id) AS top_salary
FROM departments d ORDER BY d.id;
--  Engineering 3 150000.00 | Sales 2 110000.00 | Finance 0 (NULL) | Legal 0 (NULL)
```

Note `count(*)` gives `0` for Finance, but `max(salary)` gives NULL: the "no rows" rules from Lesson 11 applied inside the subquery.

## 3. Non-correlated subqueries

A subquery that mentions only its own tables can be computed **once** and reused. PostgreSQL shows it as an **`InitPlan`**:

```sql
EXPLAIN (COSTS OFF) SELECT count(*) FROM orders WHERE total > (SELECT avg(total) FROM orders);

 Aggregate
   InitPlan 1 (returns $0)
     ->  Aggregate
           ->  Seq Scan on orders orders_1
   ->  Seq Scan on orders
         Filter: (total > $0)
```

(The count is 99,998 orders above the average.) The inner aggregate runs **once**; its result `$0` is a constant for the outer scan. This is the cheap case, and the kind of subquery you can write freely.

## 4. Correlated subqueries

A correlated subquery refers to columns of the enclosing query:

```sql
-- employees paid more than the average of THEIR OWN department
SELECT e.name FROM employees e
WHERE e.salary > (SELECT avg(x.salary) FROM employees x WHERE x.department_id = e.department_id)
ORDER BY e.id;
--  Ada Lovelace (150000 > 140000)   Don Draper (110000 > 100000)
```

Semantics: for each outer row, substitute its values for the outer references and evaluate the subquery. **Jordan Lee** has `department_id IS NULL`: `x.department_id = NULL` matches nothing, the average is NULL, `70000 > NULL` is UNKNOWN, and Jordan is excluded (not an error).

### 4.1 Scoping rules (and the classic silent bug)

- **The inner query can see the outer query's columns; the outer query cannot see the inner's.**
- An **unqualified** column name is resolved in the innermost query first, then outward. If the inner tables have no such column, the name silently binds to the **outer** query:

```sql
-- Intent: employees whose department_id appears among the departments called 'Legal'
SELECT count(*) FROM employees WHERE department_id IN (SELECT department_id FROM departments WHERE name = 'Legal');   -- 5   (WRONG)
SELECT count(*) FROM employees WHERE department_id IN (SELECT id            FROM departments WHERE name = 'Legal');   -- 0   (correct: Legal has no employees)
```

`departments` has no `department_id` column, so the first query does not fail: `department_id` in the subquery refers to the *outer* `employees.department_id`, and the condition becomes "this employee's department is in the set made of this employee's department" (true for every employee with a department). **Qualify every column in a subquery with its table alias** (`SELECT d.id FROM departments d ...`): with `d.department_id` you get `ERROR: column d.department_id does not exist` (verified), which is what you want.

### 4.2 Execution: a `SubPlan` per outer row

Verified on the lab (200,000 orders, no index on `orders.customer_id`):

```sql
EXPLAIN (COSTS OFF)
SELECT c.id, (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS n FROM customers c;

 Seq Scan on customers c
   SubPlan 1
     ->  Aggregate
           ->  Seq Scan on orders o
                 Filter: (customer_id = c.id)
```

The subquery appears as a **`SubPlan`** that is **re-executed for each customer row**: 10,000 times, each a scan of `orders`. With an index on `orders.customer_id` each execution becomes a small index probe; measured on a filtered version (`o.id <= 2000` with the index present): `SubPlan 1 -> Aggregate (actual rows=1 loops=2000) -> Bitmap Heap Scan on orders x (actual rows=20 loops=2000)`: 2,000 executions, 20 rows each. Fine for 2,000 outer rows, expensive for millions.

**PostgreSQL does not automatically turn a correlated *scalar* subquery with an aggregate into a join** (the plan above is a `SubPlan`), but it *does* convert `EXISTS`/`IN`/`NOT EXISTS` subqueries into semi and anti joins (Lesson 14). So the cost model differs by form:

| Form | Typical plan | Cost grows with |
|---|---|---|
| Uncorrelated scalar | `InitPlan` (once) | cost of the subquery only |
| `EXISTS` / `IN` / `NOT EXISTS` | semi / anti join | join algorithm (Lesson 15) |
| Correlated scalar (esp. with aggregate) | `SubPlan` per outer row | outer rows × cost of one execution |

### 4.3 Rewriting a correlated aggregate as a join

"Paid orders of 2024-09-15 whose total exceeds the average of **that customer's** orders":

```sql
-- (a) correlated scalar subquery
SELECT count(*) FROM orders o
WHERE o.status = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00' AND o.placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'
  AND o.total > (SELECT avg(x.total) FROM orders x WHERE x.customer_id = o.customer_id);

-- (b) aggregate once per customer, then join
SELECT count(*) FROM orders o
JOIN (SELECT customer_id, avg(total) AS a FROM orders GROUP BY customer_id) t ON t.customer_id = o.customer_id
WHERE o.status = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00' AND o.placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'
  AND o.total > t.a;
```

Both return **302** (of 504 paid orders that day). Plans: (a) is a `Seq Scan on orders o` whose `Filter` includes `total > (SubPlan 1)`, with a `Seq Scan on orders x` per execution of the subplan; (b) is a `Hash Join` with a `HashAggregate` over `orders` computed **once** (`Join Filter: (o.total > (avg(orders.total)))`). The two compute the same answer; which is cheaper depends on how many outer rows survive the other filters (the subplan runs per surviving row; the aggregate computes all customers) and on indexes. **Measure on your data**; the lesson's point is that the *shapes* differ and you should recognize each.

Rewrite rule of thumb:

- Correlated aggregate used for **comparison** or **display** → **aggregate in a derived table keyed by the correlation column, then join** (use a `LEFT JOIN` + `coalesce` if the outer row must survive when the group is empty).
- Correlated test of **existence** → `EXISTS` (already a join internally).
- "Top row per group" → window functions (Lesson 19) or `LATERAL` (Lesson 18), not a correlated `LIMIT 1`.

Leave the correlated form when the outer set is small or already filtered, the inner lookup is indexed, and the subquery reads better. Readability is a legitimate reason; just know what you wrote.

## 5. `ANY`, `SOME` and `ALL` **[Standard]**

A **quantified comparison** compares a value to every element of a set (subquery or array):

```
expr op ANY (set)    -- TRUE if the comparison is TRUE for AT LEAST ONE element      (SOME is a synonym)
expr op ALL (set)    -- TRUE if the comparison is TRUE for EVERY element
```

Relationships you should know cold:

| Form | Equivalent to |
|---|---|
| `x = ANY (set)` | `x IN (set)` |
| `x <> ALL (set)` | `x NOT IN (set)` |
| `x > ANY (set)` | `x > (min of set)` (when the set is non-empty and has no NULLs) |
| `x > ALL (set)` | `x > (max of set)` (when the set is non-empty and has no NULLs) |

Verified on Meridian v1:

```sql
SELECT name FROM employees WHERE salary > ALL (SELECT salary FROM employees WHERE department_id = 2) ORDER BY id;
--  Ada Lovelace, Alan Turing, Grace Hopper      (salary above every Sales salary: > 110000)
SELECT name FROM employees WHERE salary > ANY (SELECT salary FROM employees WHERE department_id = 2) ORDER BY id;
--  Ada, Alan, Grace, Don Draper                 (above at least one Sales salary: > 90000)
SELECT name FROM employees WHERE salary >= ALL (SELECT salary FROM employees);          -- Ada Lovelace (the maximum)
SELECT name FROM employees WHERE manager_id = ANY (SELECT id FROM employees WHERE department_id = 1) ORDER BY id;   -- Alan Turing, Grace Hopper
```

### 5.1 Empty sets and NULLs (3VL, again)

These are where `ANY`/`ALL` bite. Over a set `S`, `ANY` behaves like a chain of `OR`s and `ALL` like a chain of `AND`s:

| Expression | Result |
|---|---|
| `5 > ALL (empty)` | **TRUE** (vacuously: no element violates it) |
| `5 = ANY (empty)`, `5 < ANY (empty)` | **FALSE** |
| `3 > ALL (ARRAY[1,2])` | TRUE |
| `3 > ALL (ARRAY[1,NULL])` | **NULL** (1 passes, NULL is unknown, none fails) |
| `0 > ALL (ARRAY[1,NULL])` | FALSE (one element fails: FALSE wins) |
| `3 > ANY (ARRAY[5,NULL])` | **NULL** (no TRUE, one unknown) |
| `3 > ANY (ARRAY[1,NULL])` | TRUE (one TRUE is enough) |
| `3 = ANY (ARRAY[3,NULL])` | TRUE |

(All verified.) `WHERE` keeps only TRUE, so a NULL in the set can silently remove every row from an `ALL` test and give no hit for a failed `ANY`.

**`> ALL (subquery)` is not the same as `> (SELECT max(...))`** when the subquery can be empty:

```sql
SELECT count(*) FROM orders WHERE id <= 3 AND total > ALL (SELECT total FROM orders WHERE id < 0);            -- 3 (empty set: ALL is TRUE)
SELECT count(*) FROM orders WHERE id <= 3 AND total > (SELECT max(total) FROM orders WHERE id < 0);           -- 0 (max of empty is NULL: UNKNOWN)
```

Same intent, opposite answers. Decide explicitly what "no rows to compare with" should mean for your report: "everything passes" (vacuous truth) or "nothing passes". On a non-empty set without NULLs the two forms agree (verified: both gave 199,236 orders above every order with `id <= 5`). The `ALL` form plans as a `SubPlan` filter with a `Materialize` of the subquery result; the `max` form is a single aggregate `InitPlan`.

### 5.2 Arrays: `= ANY (array)`

The same operators work against an **array** instead of a subquery, and this is the right way to pass a variable-length list as **one** bound parameter (Lessons 08–09):

```sql
SELECT id FROM employees WHERE id = ANY (ARRAY[1,3,99]) ORDER BY id;       -- 1, 3
SELECT id FROM employees WHERE id = ANY ('{1,3,99}')     ORDER BY id;       -- 1, 3     (an array literal; $1::int[] in application code)
EXPLAIN (COSTS OFF) SELECT id FROM customers WHERE id = ANY ('{1,2,3}'::int[]);
--  Index Only Scan using customers_pkey on customers  Index Cond: (id = ANY ('{1,2,3}'::integer[]))
```

An `= ANY (array)` on an indexed column is a single index condition. Use `<> ALL ($1::int[])` for "not in the list", but remember the NULL element rule above: an array containing NULL makes `<> ALL` UNKNOWN for every value.

## 6. Row subqueries and multi-column comparisons

Compare several columns at once with a row constructor:

```sql
-- the highest-paid employee(s) in each department
SELECT name FROM employees
WHERE (department_id, salary) IN (SELECT department_id, max(salary) FROM employees GROUP BY department_id)
ORDER BY id;                                                  -- Ada Lovelace, Don Draper
```

Jordan Lee (no department) is not returned: a row comparison involving a NULL field is UNKNOWN, so `(NULL, 70000) IN (...)` never matches (Lessons 03, 14). Column types and counts must line up exactly. For multi-column anti-joins use `NOT EXISTS`; `NOT IN` has the same NULL trap, per column.

## 7. Subqueries in `FROM` (derived tables)

A subquery in `FROM` acts as a temporary table for the duration of the statement:

```sql
SELECT * FROM (SELECT department_id, avg(salary) AS a FROM employees GROUP BY department_id) t WHERE a > 95000 ORDER BY 1;
--  1 | 140000.00...   2 | 100000.00...
```

- Columns need names (alias them in the inner select).
- **PostgreSQL 15 and earlier require an alias** on every derived table; **PostgreSQL 16 removed that requirement** (verified on 16.15: `SELECT * FROM (SELECT 1 AS x)` works). Write the alias anyway for portability.
- A derived table is the standard way to *aggregate first, join second* (Sections 4.3, Lesson 13). The planner can often "pull up" simple subqueries into the parent query; subqueries with aggregation, `DISTINCT`, `LIMIT` or set operations generally remain a separate step (shown as `Subquery Scan` in plans).
- CTEs (`WITH`) are named derived tables with extra features: Lesson 17.

## 8. Subqueries in data-modifying statements

```sql
UPDATE emp_copy e SET dept_name = (SELECT d.name FROM departments d WHERE d.id = e.department_id);
DELETE FROM emp_copy WHERE department_id IN (SELECT id FROM departments WHERE name = 'Sales');
```

On a copy of the employees (verified in a rolled-back transaction):

- The `UPDATE ... SET col = (scalar subquery)` assigns **NULL** to rows where the subquery finds nothing. Jordan Lee (no department) got `dept_name = NULL`, **overwriting** the previous value `'old'`; and if the column is `NOT NULL`, the whole statement fails: `ERROR: null value in column "dept_name" ... violates not-null constraint` (verified). To leave unmatched rows untouched, use `UPDATE ... FROM` (an inner join) or `coalesce((subquery), existing_value)`:
  ```sql
  UPDATE emp_copy e SET dept_name = d.name FROM departments d WHERE d.id = e.department_id;     -- only matched rows change
  ```
- `DELETE ... WHERE x IN (subquery)` removed the 2 Sales employees (4 remain). Prefer `EXISTS`/`IN` over `NOT IN` for deletes keyed on nullable columns.
- A subquery in a DML statement sees the **snapshot** at statement start; it does not see its own statement's changes (Module 15).

## 9. Choosing a form

| Need | Prefer |
|---|---|
| One value to compare with (average, max, a config row) | non-correlated scalar subquery (`InitPlan`) |
| Compare with a per-row group value | derived table with aggregate + join; or window function (Lesson 19) |
| Existence / absence | `EXISTS` / `NOT EXISTS` |
| "In the list" / "not in the list" | `= ANY`/`IN` (list or array); `NOT EXISTS` for subqueries |
| Greater than all / any of a *set* | `> (SELECT max(...))`/`min`, after deciding the empty-set rule; or `ALL`/`ANY` if vacuous truth is wanted |
| Lookup of one column from a related row | scalar subquery by unique key, or a join |
| Top-N per group | `LATERAL` / window functions |
| Nested logic needing names | CTE (Lesson 17) |

## 10. Hands-on

Meridian v1 for 10.1–10.5; v2.1 for the rest.

**10.1 Scalar rules:** run the "more than one row", "no rows" and "two columns" errors in Section 2; then fix the first by guaranteeing one row three ways (aggregate, unique key, ordered `LIMIT 1`).

**10.2 Correlation:** run the "above own department average" query; explain Jordan's absence.

**10.3 The scoping trap:** run both `Legal` queries in 4.1; then qualify every column and observe the error.

**10.4 `ANY`/`ALL`:** run the four queries in Section 5 and the NULL/empty truth-value queries in 5.1.

**10.5 `UPDATE` trap:** in a transaction, copy `employees` into a temp table, add `dept_name text`, run the scalar-subquery `UPDATE`, observe Jordan; roll back; redo with `UPDATE ... FROM`.

**10.6 (lab) `SubPlan` vs join:** `EXPLAIN` the per-customer order count in correlated and aggregate-first forms (Section 4.2); then create `orders_customer_idx`, `ANALYZE orders`, and `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` the filtered correlated version; read `loops`. Drop the index afterwards.

**10.7 (lab) Rewrite:** run the 302-row query in forms (a) and (b); confirm equal counts and compare the plans.

**10.8 (lab) `ALL` vs `max`:** reproduce the empty-set 3 vs 0 result and the non-empty 199,236 equality.

## 11. Incorrect examples

```sql
-- 1. Scalar subquery that can return several rows
SELECT * FROM employees WHERE department_id = (SELECT id FROM departments);              -- ERROR at run time

-- 2. LIMIT 1 without ORDER BY
SELECT (SELECT id FROM orders WHERE customer_id = 7 LIMIT 1);                             -- arbitrary row

-- 3. Unqualified column in a subquery (binds to the outer query)
... WHERE department_id IN (SELECT department_id FROM departments ...)

-- 4. NOT IN with a nullable subquery column (Lesson 14)
SELECT * FROM employees WHERE id NOT IN (SELECT manager_id FROM employees);

-- 5. > ALL when the subquery may be empty and "nothing passes" was intended
SELECT ... WHERE total > ALL (SELECT total FROM t WHERE <condition that may match nothing>);

-- 6. UPDATE with a scalar subquery that clobbers unmatched rows with NULL
UPDATE emp SET dept_name = (SELECT d.name FROM departments d WHERE d.id = emp.department_id);

-- 7. Correlated aggregate subquery in the select list over millions of rows with no supporting index
SELECT c.id, (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) FROM customers c;

-- 8. Subquery returning more than one column to a scalar comparison
SELECT * FROM t WHERE a = (SELECT a, b FROM u);                                           -- ERROR

-- 9. Comparing with = to a set
SELECT * FROM employees WHERE department_id = (SELECT id FROM departments WHERE id > 1);  -- fails when more than one row; use IN / = ANY
```

## 12. Common misconceptions

- "A subquery runs once." Only an uncorrelated one (`InitPlan`); a correlated scalar subquery runs per outer row.
- "`IN (subquery)` is slow because it's a subquery." PostgreSQL plans `IN`/`EXISTS` subqueries as semi joins (Lesson 14).
- "`> ALL (S)` equals `> (SELECT max ...)`." Not for empty sets or sets with NULLs.
- "`= ANY` and `IN` differ." Same semantics; `ANY` also takes arrays.
- "An error will tell me when I reference the wrong table's column." Not when the name also exists in the outer query: qualify names.
- "A scalar subquery returning no rows gives an error." It gives NULL.
- "Correlated subqueries are always a performance bug." Fine on small or indexed lookups; a problem at scale without an index.
- "A subquery can see its own statement's inserts/updates." It sees the statement's snapshot.

## 13. Performance and security implications

1. **Correlated `SubPlan`s multiply cost by outer rows.** Check `loops` and the inner node's scan type; add the supporting index (Lesson 15) or rewrite to a join.
2. **Run-time errors from scalar subqueries** ("more than one row") are availability bugs: a data change breaks a working query. Make uniqueness structural.
3. `NOT IN (subquery)` plans (hashed subplan, or repeated scans when memory is low) are a performance and a correctness risk (Lesson 14); `= ANY(array)` with one bound array parameter avoids giant `IN` lists and injection surface.
4. **Injection:** never concatenate user input into subqueries; allowlist structure, bind values (Module 17).
5. **Row-level security and views** apply inside subqueries too; a correlated subquery against a table the user cannot read can still *leak existence* through the result (Lesson 14, Module 17). `SECURITY DEFINER` functions and views run subqueries with the owner's rights (Modules 11, 17).
6. Large `IN` lists and deep nesting hurt readability and planning time; compose with CTEs/derived tables (Lesson 17).

## 14. Connections

- Lesson 03 (3VL) → NULL behavior of `ANY`/`ALL`/`IN`. Lesson 05 (scoping, logical order). Lesson 08–09 (arrays, `= ANY`). Lesson 11 (aggregates in subqueries). Lessons 13–15 (joins, semi/anti joins, `SubPlan` vs join plans).
- Lesson 17 (CTEs: naming and materializing subqueries) · Lesson 18 (`LATERAL`: correlated subqueries in `FROM`, top-N per group; recursion) · Lesson 19–21 (window functions replace many correlated aggregates) · Module 11 (views) · Module 13 (plans, estimates) · Module 15 (snapshots) · Module 17 (RLS and existence leaks).

## 15. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1.

**Beginner**
- B1. List the employees earning more than the company average, with a scalar subquery.
- B2. List departments that have no employees using a non-correlated `NOT IN`, then explain why it is safe on `departments.id` against `employees.department_id` **only if** you filter NULLs. Rewrite with `NOT EXISTS`.
- B3. Show each employee's department name using a correlated scalar subquery in the select list; which row shows NULL and why?

**Predict the output**
- P1. `SELECT 4 > ALL (SELECT salary FROM employees WHERE false), 4 > ANY (SELECT salary FROM employees WHERE false);`
- P2. `SELECT 10 = ANY (ARRAY[1, 10, NULL]), 10 <> ALL (ARRAY[1, NULL]), 10 <> ALL (ARRAY[1, 2]);`
- P3. `SELECT name FROM employees WHERE salary < ALL (SELECT salary FROM employees WHERE department_id = 1) ORDER BY id;`
- P4. `SELECT (SELECT name FROM departments WHERE id = 3), (SELECT name FROM departments WHERE id = 99), (SELECT count(*) FROM departments WHERE id = 99);`

**Query correction**
- Q1. `SELECT * FROM orders WHERE customer_id = (SELECT id FROM customers WHERE country = 'CO');` works on a tiny test database and fails in production. Why, and what are two corrections with different meanings?
- Q2. `SELECT name FROM employees WHERE department_id IN (SELECT department_id FROM departments WHERE name = 'Legal');` returns employees. Explain, then fix.
- Q3. `UPDATE products SET price = (SELECT new_price FROM price_changes pc WHERE pc.sku = products.sku);` nulls prices of products with no change row. Fix it two ways.

**Intermediate (lab)**
- I1. For each customer of the first five (ids 1–5), show the customer id, number of orders, and the date of the latest order using correlated scalar subqueries; then rewrite with an aggregate-first derived table and compare the plans.
- I2. Orders in September 2024 whose total is the **maximum** for their customer in that month (use a correlated subquery, then a join with a derived table); handle ties explicitly.
- I3. Products that are more expensive than **every** product in the `tools` category, and then than **at least one**; compare with `max`/`min` forms; add an empty category (`'nope'`) and report what changes.

**Schema/design**
- S1. A `settings(key, value)` table is read with scalar subqueries `(SELECT value FROM settings WHERE key = 'tax_rate')` in many queries. Discuss the constraints needed so the subquery can never return two rows, what happens if the key is missing, and an alternative design (a single-row config table with typed columns, or a function), including caching and security concerns.

**Performance diagnosis**
- D1. A nightly report with `SELECT c.id, (SELECT sum(total) FROM orders o WHERE o.customer_id = c.id) FROM customers c` over 5 million customers takes hours. Explain the plan shape, the multiplication, and give two fixes (one index-based, one rewrite), including what you would verify before and after.

**Advanced**
- A1. Show with a small dataset that `x NOT IN (S)` and `x <> ALL (S)` are the same, and `x = ANY (S)` and `x IN (S)` are the same, including a NULL in `S`; then build a table of the four results for `S = {}`, `{1}`, `{1,NULL}`, `{NULL}` and `x ∈ {1, 2, NULL}`.
- A2. Rewrite "employees paid more than their department's average" as (i) a correlated subquery, (ii) a derived-table join, (iii) an inner join with a `HAVING`-less aggregate; explain the Jordan Lee case in each form and which forms need `LEFT JOIN` to keep unmatched rows.

**Expert**
- E1. Explain why a correlated scalar aggregate subquery cannot always be decorrelated into a join (hint: the empty-group case, `count(*)` vs `sum`, and NULL-key correlation), and what extra condition the rewrite needs to be equivalent. Construct a counterexample where the naive join rewrite changes the result.

**Debugging challenge.** Find five problems:

```sql
-- "Customers whose latest order is above the average order of all customers who are not blocked"
SELECT c.id,
       (SELECT total FROM orders WHERE customer_id = id LIMIT 1) AS latest_total
FROM customers c
WHERE (SELECT total FROM orders WHERE customer_id = id LIMIT 1) >
      (SELECT avg(total) FROM orders WHERE customer_id NOT IN (SELECT customer_id FROM blocked));
```

## 16. Interview preparation

**Q1. "Correlated vs non-correlated subquery?"** Non-correlated is independent of the outer query and can be computed once (`InitPlan`); correlated references outer columns and is conceptually re-evaluated per outer row (`SubPlan`), though `EXISTS`/`IN` forms are turned into semi joins. *Evaluates:* mental model.

**Q2. "What happens when a scalar subquery returns two rows? Zero rows?"** Two or more: run-time error. Zero: NULL. Make it structurally one row. *Evaluates:* correctness and reliability.

**Q3. "`= ANY`, `IN`, `<> ALL`, `NOT IN`: relationships?"** `= ANY` ≡ `IN`; `<> ALL` ≡ `NOT IN`; NULLs in the set make `NOT IN`/`<> ALL` UNKNOWN. *Evaluates:* 3VL.

**Q4. "`> ALL (subquery)` vs `> (SELECT max(...))`."** Equal on non-empty NULL-free sets; for an empty set `ALL` is TRUE (vacuous) while `max` gives NULL (no rows pass). *Evaluates:* edge cases.

**Q5. "How do you speed up a slow correlated subquery?"** Index the correlation column on the inner table, or rewrite as a join against an aggregate computed once, or use a window function/`LATERAL`; verify with `EXPLAIN (ANALYZE)` `loops`. *Evaluates:* performance reasoning.

**Q6. "What is the risk of an unqualified column in a subquery?"** It can silently bind to the outer query's column, changing the meaning with no error; qualify with aliases. *Evaluates:* defensive habits.

**Q7. "How do you update a column from another table safely?"** `UPDATE ... FROM` (join) so unmatched rows are untouched, or `coalesce` the scalar subquery; a bare scalar subquery nulls unmatched rows. *Evaluates:* DML safety.

## 17. Practical challenge

On Meridian v2.1 (session time zone UTC):

**A.** Among **paid** orders placed on 2024-09-15 (UTC), how many have a total above the average total of **their own customer's** orders (over all that customer's orders)? Give the three orders with the largest excess (`total − customer average`), deterministic order, with the average and excess rounded to 2 decimals. Write it (i) with a correlated scalar subquery and (ii) with an aggregate-first derived table, show they agree, and describe the plan shapes.

**B.** Orders `id <= 3` compared with the orders **below id 0** (an empty set): show `> ALL` and `> (SELECT max())` giving different answers; then, for orders `id <= 5` used as the comparison set on the whole table, show the counts agree. Explain.

**C.** For customer 7, show the id of an arbitrary order (`LIMIT 1`) and of the deterministic newest order; explain why the first is not a valid scalar subquery design.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.** (i) correlated:
```sql
SELECT count(*) FROM orders o
WHERE o.status = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00' AND o.placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'
  AND o.total > (SELECT avg(x.total) FROM orders x WHERE x.customer_id = o.customer_id);          -- 302
```
Top three:
```sql
SELECT o.id, o.customer_id, o.total,
       round((SELECT avg(x.total) FROM orders x WHERE x.customer_id = o.customer_id), 2) AS cust_avg,
       round(o.total - (SELECT avg(x.total) FROM orders x WHERE x.customer_id = o.customer_id), 2) AS above
FROM orders o
WHERE o.status = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00' AND o.placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'
  AND o.total > (SELECT avg(x.total) FROM orders x WHERE x.customer_id = o.customer_id)
ORDER BY above DESC, o.id LIMIT 3;
```
```
   id   | customer_id | total  | cust_avg | above
--------+-------------+--------+----------+--------
 186389 |        3811 | 373.93 |   218.82 | 155.12
 186409 |        2192 | 381.33 |   226.22 | 155.12
 186429 |         573 | 388.73 |   233.62 | 155.12
```
(ii) aggregate-first:
```sql
SELECT o.id, o.customer_id, o.total, round(t.a, 2) AS cust_avg, round(o.total - t.a, 2) AS above
FROM orders o
JOIN (SELECT customer_id, avg(total) AS a FROM orders GROUP BY customer_id) t ON t.customer_id = o.customer_id
WHERE o.status = 'paid'
  AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00' AND o.placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'
  AND o.total > t.a
ORDER BY above DESC, o.id LIMIT 3;
```
Same count (302) and the same three rows. The three tie at 155.12, so `o.id` as the tiebreaker is what makes the top 3 deterministic (Lesson 10). Plan shapes (16.15, no index on `customer_id`): (i) `Seq Scan on orders o` with `Filter: (... total > (SubPlan 1))` and `SubPlan 1 -> Aggregate -> Seq Scan on orders x (Filter: customer_id = o.customer_id)`: the subplan is evaluated for the orders that pass the other conditions (the planner normally tests the expensive qual last, but evaluation order is never guaranteed); (ii) `Hash Join` with a single `HashAggregate` over `orders` (`Join Filter: (o.total > (avg(orders.total)))`). Rows: 504 paid orders that day, of which 302 exceed their customer's average. Which form is cheaper depends on the number of qualifying outer rows and on indexes: (i) with an index on `orders.customer_id` becomes an index probe per qualifying row; (ii) aggregates every customer once. Measure both on your data.

**B.**
```sql
SELECT count(*) FROM orders WHERE id <= 3 AND total > ALL (SELECT total FROM orders WHERE id < 0);        -- 3
SELECT count(*) FROM orders WHERE id <= 3 AND total > (SELECT max(total) FROM orders WHERE id < 0);       -- 0
SELECT count(*) FROM orders WHERE total > ALL (SELECT total FROM orders WHERE id <= 5);                   -- 199236
SELECT count(*) FROM orders WHERE total > (SELECT max(total) FROM orders WHERE id <= 5);                  -- 199236
```
With an **empty** comparison set, `ALL` is vacuously TRUE (all 3 rows pass), while `max` of nothing is NULL so the comparison is UNKNOWN (0 rows). On a **non-empty, NULL-free** set the forms agree. The business question decides: "no benchmark rows" should usually mean *no result* (use the `max` form, or add an explicit `EXISTS`), not "everything qualifies". The `ALL` plan is a `SubPlan` filter with a `Materialize`; the `max` form is a one-time `InitPlan`.

**C.**
```sql
SELECT (SELECT id FROM orders WHERE customer_id = 7 LIMIT 1) AS arbitrary,
       (SELECT id FROM orders WHERE customer_id = 7 ORDER BY placed_at DESC, id DESC LIMIT 1) AS newest;
--  6646 | 192835
```
Customer 7 has 20 orders; `LIMIT 1` without `ORDER BY` returns whichever row the plan produces first (it can change with the plan, an index, a vacuum or a version). A scalar subquery used as a value needs a **deterministic** definition: total order plus `LIMIT 1`, an aggregate, or a unique-key lookup.

</details>

## 18. Key takeaways

- A subquery is a scalar, a row, a set/table or an existence test; **scalar means one column and at most one row**: more rows is a run-time error, no rows is NULL.
- Non-correlated subqueries run once (`InitPlan`). Correlated ones are conceptually per-row and appear as `SubPlan` with a large `loops` when not decorrelated; `EXISTS`/`IN` forms become semi/anti joins.
- Qualify every column inside a subquery: an unknown inner name silently binds to the outer query (`IN (SELECT department_id FROM departments)` returned 5 instead of 0).
- `= ANY` ≡ `IN`, `<> ALL` ≡ `NOT IN`. `ALL` over an empty set is TRUE, `ANY` FALSE; a NULL in the set makes `ALL`/`NOT IN` UNKNOWN. `> ALL (S)` ≠ `> (SELECT max ...)` for empty sets.
- Arrays with `= ANY ($1::int[])` pass lists as one parameter and use the index.
- Correlated aggregate → aggregate-first derived table + join, `EXISTS` for existence, windows/`LATERAL` for top-N; keep the correlated form when small and indexed.
- `UPDATE ... SET x = (subquery)` nulls unmatched rows: use `UPDATE ... FROM` or `coalesce`.
- Make single-row guarantees structural (aggregate, unique key, total order + `LIMIT 1`).

## 19. References

- PostgreSQL documentation, Subquery Expressions (`EXISTS`, `IN`, `NOT IN`, `ANY`/`SOME`, `ALL`, single-row comparison): <https://www.postgresql.org/docs/current/functions-subquery.html>
- Scalar subqueries and sublinks in expressions: <https://www.postgresql.org/docs/current/sql-expressions.html#SQL-SYNTAX-SCALAR-SUBQUERIES>
- Table expressions (subqueries in `FROM`): <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-SUBQUERIES>
- Row and array comparisons (`ANY`/`ALL` with arrays, row constructors): <https://www.postgresql.org/docs/current/functions-comparisons.html>
- `UPDATE` (`FROM` clause): <https://www.postgresql.org/docs/current/sql-update.html>
- Using `EXPLAIN` (`InitPlan`, `SubPlan`): <https://www.postgresql.org/docs/current/using-explain.html>
- Release notes for PostgreSQL 16 (subquery alias optional): <https://www.postgresql.org/docs/16/release-16.html>
