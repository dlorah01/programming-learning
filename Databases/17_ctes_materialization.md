---
layout: default
title: "Lesson 17 — CTEs, Derived Tables, Materialization and Composition Patterns"
---

# Lesson 17 — CTEs, Derived Tables, Materialization and Composition Patterns

**Module 7 — Subqueries, CTEs and Advanced Query Composition** · Lesson 2 of 3
**Prerequisites:** Lessons [11](11_aggregates_group_by_having.md) (aggregates), [13](13_join_fundamentals.md)–[15](15_join_algorithms.md) (joins, plans, `loops`), [16](16_subqueries_correlated_exists.md) (subqueries, `InitPlan`/`SubPlan`, derived tables). Meridian v1 and v2.1 loaded.
**Next:** Lesson 18 — Recursive CTEs and `LATERAL` Joins (see [roadmap](00_roadmap.md)).

**Scope:** the `WITH` clause (**common table expressions**, CTEs) used to name and compose queries: CTEs vs derived tables, scoping and shadowing, when PostgreSQL **inlines** a CTE and when it **materializes** it, the `MATERIALIZED` / `NOT MATERIALIZED` controls, lazy evaluation, **data-modifying CTEs** (`INSERT`/`UPDATE`/`DELETE ... RETURNING` inside `WITH`) and the composition patterns built from them. **Recursive** CTEs (`WITH RECURSIVE`, `SEARCH`, `CYCLE`) are Lesson 18; views are Module 11.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`; node types, row counts and loops only, no timings). Experiments used `SET max_parallel_workers_per_gather = 0;` and, for anything involving dates, `SET timezone = 'UTC';`. Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed. Behavior described as "documented" (for example what happened before PostgreSQL 12) comes from the manual and release notes and was **not** run here.

---

## 0. Retrieval warm-up

1. In Lesson 16, a non-correlated scalar subquery appeared in the plan as what? What did `loops=2000` mean on a `SubPlan`? (Lessons 15–16)
2. Is the alias on a derived table (`FROM (SELECT ...) t`) required in PostgreSQL 16? In 15? (Lesson 16)
3. In which order are the clauses of a `SELECT` logically processed, and in which clause can you first use an output alias? (Lesson 05)
4. Predict before Section 5: if a query names the same subquery twice, does PostgreSQL run it twice?

## 1. Intuition

A long query is hard to read when every step is nested inside the next one. A **CTE** lets you write the steps top to bottom and give each one a name, like local variables for queries:

```sql
WITH step1 AS (SELECT ...),
     step2 AS (SELECT ... FROM step1 ...)
SELECT ... FROM step2;
```

The important thing to separate is **what a CTE means** from **how it runs**:

| Question | Answer |
|---|---|
| What does it *mean*? | A named query, visible to later parts of the same statement. For a plain `SELECT` CTE the result is the same as pasting the query where it is used. |
| How does it *run*? | **Planner's choice** (inline it into the outer query, or compute it once into a temporary result and scan that), unless you force one with `MATERIALIZED` / `NOT MATERIALIZED`. |
| Is it a variable, a temp table or a view? | None of them: it exists only for the duration of **one statement**, has no indexes or statistics of its own, and is not stored in the catalog. |

Data-modifying CTEs are the exception to "naming is only cosmetic": a `DELETE ... RETURNING` inside `WITH` really deletes rows, and it always runs.

## 2. Syntax and anatomy

**[Standard]** (`WITH` is in SQL:1999; the recursive form is Lesson 18):

```sql
WITH name1 [(col_alias, ...)] AS ( query ),
     name2 [(col_alias, ...)] AS ( query that may use name1 )
main_statement;
```

- `main_statement` is a `SELECT`, or **[PG]** an `INSERT`, `UPDATE` or `DELETE` (the `WITH` goes before the verb).
- The query inside each parentheses can be a `SELECT`, a `VALUES` list, or **[PG]** an `INSERT`/`UPDATE`/`DELETE` with `RETURNING` (Section 8).
- **[PG 12+]** `AS MATERIALIZED (...)` or `AS NOT MATERIALIZED (...)` controls evaluation (Section 5).

```sql
-- Meridian v1: employees above the company average
WITH avg_sal AS (SELECT avg(salary) AS s FROM employees)
SELECT e.name
FROM employees e, avg_sal
WHERE e.salary > avg_sal.s
ORDER BY e.id;
```
```
     name
--------------
 Ada Lovelace
 Alan Turing
 Grace Hopper
(3 rows)
```

### 2.1 Column aliases

A CTE's columns take the names of its select list. You can rename them positionally in the header; the list may be **shorter** than the column count (the rest keep their own names), but not longer:

```sql
WITH t(p, q) AS (SELECT 1, 2, 3) SELECT * FROM t;
--  p | q | ?column?
--  1 | 2 |        3
WITH t(p) AS (SELECT 1, 2)       SELECT * FROM t;
--  p | ?column?
--  1 |        2
```

Duplicate column names inside a CTE are not rejected when it is created, but referring to the duplicated name later fails (`column reference "x" is ambiguous`). Name your columns.

### 2.2 `VALUES` as a CTE

```sql
WITH t(a, b) AS (VALUES (1, 'x'), (2, 'y')) SELECT * FROM t;
--  a | b
--  1 | x
--  2 | y
```

Handy for inline test data and for joining a small list of constants (alternatively `= ANY ($1::int[])`, Lesson 16).

## 3. CTE vs derived table vs subquery

All three name a query result. They differ in **where the name is visible** and in **how many times it can be referenced**:

| Feature | Derived table (`FROM (SELECT ...) t`) | CTE (`WITH t AS (...)`) |
|---|---|---|
| Written | inside the `FROM` clause, nested | before the main statement, top to bottom |
| Referenced more than once | no: you must repeat the subquery | yes: by name, any number of times |
| Visible to other CTEs | n/a | to **later** CTEs in the same `WITH` list |
| Data-modifying statements | no | yes, **[PG]**, top level only |
| Planner treatment, `SELECT`, referenced once | pulled into the parent query | **inlined** by default **[PG 12+]**, so the plan is the same |
| Planner treatment, referenced twice or more | evaluated at each copy (you wrote it twice) | **materialized once** by default (Section 5) |

**Observed (16.15):** `SELECT * FROM (SELECT * FROM orders) o WHERE id = 5` and the same written as a CTE referenced once produce the identical plan: `Index Scan using orders_pkey on orders` with `Index Cond: (id = 5)`. The CTE did not cost an extra pass.

So the first reason to use a CTE is **readability and reuse**, not speed. The question "will this be slower?" is answered by the inlining rules below.

## 4. Scoping and shadowing

### 4.1 Order matters (without `RECURSIVE`)

A CTE can use only CTEs **defined before it** in the same `WITH` list:

```sql
WITH a(x) AS (SELECT 1), b AS (SELECT x + 1 AS y FROM a) SELECT * FROM b;          -- y = 2
WITH b AS (SELECT x + 1 AS y FROM a), a(x) AS (SELECT 1) SELECT * FROM b;
```
```
ERROR:  relation "a" does not exist
DETAIL:  There is a WITH item named "a", but it cannot be referenced from this part of the query.
HINT:  Use WITH RECURSIVE, or re-order the WITH items to remove forward references.
```

(The hint's `WITH RECURSIVE` enables forward and self references; Lesson 18. Do not add it just to silence this error: re-order instead.)

Two CTEs with the same name in one list are an error: `WITH query name "a" specified more than once`.

### 4.2 A CTE name shadows a table name

```sql
WITH employees AS (SELECT 1 AS id) SELECT count(*) FROM employees;   -- 1
SELECT count(*) FROM employees;                                        -- 6
```

Inside the statement, `employees` means the CTE, not the table. This is a feature when you want a "filtered version of the table" under the same name, and a bug when you do it by accident:

```sql
WITH orders AS (SELECT * FROM orders WHERE status = 'paid')
SELECT count(*) FROM orders;      -- 140000: the CTE body's FROM orders is the real table
```

In that example the `orders` inside the parentheses refers to the **table** (a non-recursive CTE cannot see itself), and every later reference sees the CTE. Readers find this confusing; prefer a distinct name such as `paid_orders`.

### 4.3 `WITH` can appear in nested queries

```sql
SELECT * FROM (WITH t AS (SELECT 1 AS x) SELECT * FROM t) s;                         -- works
WITH a AS (SELECT 1 AS x) SELECT * FROM a WHERE x IN (WITH b AS (SELECT 1) SELECT * FROM b);   -- works
```

A nested `WITH` is visible only inside its own query block. The one restriction: **data-modifying** `WITH` items must be at the top level of the statement (Section 8.3).

## 5. Inlining and materialization

This is the part that decides how a CTE *runs*.

### 5.1 The default rule

For a **non-recursive** CTE, PostgreSQL decides as follows (documented behavior, **[PG 12+]**; confirmed by the plans below):

| CTE body | Referenced | Default |
|---|---|---|
| side-effect-free `SELECT` (no volatile functions) | **once** | **inlined**: merged into the outer query, as if it were a derived table |
| side-effect-free `SELECT` | **two or more times** | **materialized**: computed once, stored, and read by `CTE Scan` |
| contains a volatile function such as `random()` | any | materialized |
| `INSERT`/`UPDATE`/`DELETE` | any | always executed, exactly once |

Before PostgreSQL 12 (documented in the PG 12 release notes, not run here) every CTE was materialized, which made it an **optimization fence**: filters in the outer query were never pushed into it. A lot of advice online ("use a CTE to force the planner") dates from that era. On PG 12+ the default is the opposite for single-use CTEs.

### 5.2 Single use: inlined, so filters push down

```sql
EXPLAIN (COSTS OFF)
WITH o AS (SELECT * FROM orders) SELECT * FROM o WHERE id = 5;
```
```
               QUERY PLAN
----------------------------------------
 Index Scan using orders_pkey on orders
   Index Cond: (id = 5)
```

Chained single-use CTEs flatten completely. Observed for `WITH a AS (SELECT * FROM orders WHERE status = 'paid'), b AS (SELECT * FROM a WHERE total > 900) SELECT count(*) FROM b WHERE customer_id = 7`:

```
 Aggregate
   ->  Seq Scan on orders
         Filter: ((total > '900'::numeric) AND (status = 'paid'::text) AND (customer_id = 7))
```

One scan, three conditions, no `CTE Scan`.

### 5.3 Forcing materialization: `MATERIALIZED` **[PG 12+]**

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH o AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM o WHERE id = 5;
```
```
 CTE Scan on o (actual rows=1 loops=1)
   Filter: (id = 5)
   Rows Removed by Filter: 199999
   CTE o
     ->  Seq Scan on orders (actual rows=200000 loops=1)
```

The same query, different plan: all 200,000 rows are produced into the CTE and **then** filtered. The outer `id = 5` cannot reach the primary-key index because the CTE result is just rows with no index.

The same effect appears in joins. A materialized CTE of `customers` joined to one order (observed):

```
 Hash Join (actual rows=1 loops=1)
   Hash Cond: (c.id = o.customer_id)
   CTE c
     ->  Seq Scan on customers (actual rows=10000 loops=1)
   ->  CTE Scan on c (actual rows=10000 loops=1)
   ->  Hash (actual rows=1 loops=1)
         ->  Index Scan using orders_pkey on orders o (actual rows=1 loops=1)
```

versus the default (inlined) plan: `Nested Loop` with `Index Scan using orders_pkey` for the order and `Index Scan using customers_pkey` for its customer. The materialized version read all 10,000 customers to match one.

### 5.4 Forcing inlining: `NOT MATERIALIZED` **[PG 12+]**

When a CTE is referenced twice the default is to compute it once. `NOT MATERIALIZED` lets each reference be planned separately:

```sql
WITH o AS NOT MATERIALIZED (SELECT customer_id, count(*) n FROM orders GROUP BY 1)
SELECT a.customer_id FROM o a JOIN o b ON a.customer_id = b.customer_id + 1 WHERE a.n > 20;
```

Observed: the default plan has `CTE o` (one `HashAggregate`) with two `CTE Scan` nodes under a `Merge Join` and two `Sort`s; with `NOT MATERIALIZED` the plan has **two** `HashAggregate` over two scans of `orders` under a `Hash Join`, and the `n > 20` filter is applied inside one of them (`Filter: (count(*) > 20)`).

Neither is "the fast one" in general. **Materialized** pays once and shares the work, but loses pushed-down filters and indexes. **Inlined** can use filters and indexes but repeats the work per reference. That trade-off is why the keyword exists. Treat both as **tools to test with `EXPLAIN (ANALYZE)` on your data**, not as defaults to sprinkle.

### 5.5 What does *not* get inlined

- **Volatile bodies.** Observed: `WITH r AS (SELECT random() AS x FROM orders) SELECT * FROM r LIMIT 1` shows `CTE r` in the plan, while the same shape with `SELECT id FROM orders` is inlined (a plain `Limit` over `Seq Scan`).
- **Data-modifying statements** (Section 8).
- **Recursive** CTEs (Lesson 18).

**Observed with `NOT MATERIALIZED` and `random()`:** on 16.15 the plan *still* contains a `CTE` node and two references still see one value (`a.x = b.x` is true). Do not build logic on either behavior: if you need exactly one evaluation, say so by computing it once (a scalar subquery, a materialized CTE referenced twice, or a parameter), and never depend on the planner's choice for volatile expressions.

**Contrast:** two separately written derived tables with `random()` are two evaluations. With three rows, `count(*) FILTER (WHERE a.x = b.x)` was 3 for the shared CTE and 0 for two derived tables.

### 5.6 Lazy evaluation

A CTE is evaluated **on demand** as the parent reads it, not eagerly at its position in the text. Observed:

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH r AS MATERIALIZED (SELECT id FROM orders) SELECT * FROM r LIMIT 1;
```
```
 Limit (actual rows=1 loops=1)
   CTE r
     ->  Seq Scan on orders (actual rows=1 loops=1)
   ->  CTE Scan on r (actual rows=1 loops=1)
```

The scan inside the CTE stopped after one row because the parent stopped asking. A `SELECT` CTE that is never referenced produces no node at all (`WITH u AS (SELECT * FROM orders) SELECT 1` plans as a single `Result`). **Data-modifying CTEs are the exception:** they run to completion whether or not the parent reads them (Section 8).

### 5.7 A CTE is not a temp table

| | Materialized CTE | `CREATE TEMP TABLE ... AS` |
|---|---|---|
| Lifetime | one statement | session or transaction |
| Indexes | none | can be added |
| Planner statistics | none of its own (it uses the inner plan's estimates) | `ANALYZE` it |
| Visible to other statements | no | yes (same session) |
| Cost of creation | in-statement | an actual table write |

If a large intermediate result is joined repeatedly in several statements, or needs an index to be useful, a temp table can be the better tool. If it is used once or twice in one statement, a CTE is simpler.

## 6. Composition patterns

### 6.1 The staged pipeline

One transformation per CTE, each easy to test alone (run `SELECT * FROM step1` while developing):

```sql
SET timezone = 'UTC';
WITH sept AS (                       -- step 1: per-customer paid revenue in September 2024
  SELECT customer_id, count(*) AS n, sum(total) AS revenue
  FROM orders
  WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01'
  GROUP BY customer_id),
avg_all AS (SELECT avg(revenue) AS a FROM sept)      -- step 2: the average of those revenues
SELECT s.customer_id, s.n, s.revenue, round(s.revenue - a.a, 2) AS excess
FROM sept s CROSS JOIN avg_all a                      -- step 3: compare
WHERE s.revenue > a.a
ORDER BY excess DESC, s.customer_id
LIMIT 3;
```
```
 customer_id | n | revenue | excess
-------------+---+---------+--------
        7658 | 3 | 1215.49 |  825.63
         804 | 3 | 1210.69 |  820.83
        3950 | 3 | 1205.89 |  816.03
```

`sept` is referenced twice (directly and through `avg_all`), so the default plan computes it once: `CTE sept` (a `HashAggregate` over one `Seq Scan on orders`) read by two `CTE Scan` nodes. With `NOT MATERIALIZED` the plan instead scans `orders` twice.

### 6.2 Compute once, use twice (a share of total)

```sql
WITH by_country AS (
  SELECT c.country, count(*) AS paid_orders, sum(o.total) AS revenue
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.status = 'paid' AND o.placed_at >= '2024-09-01' AND o.placed_at < '2024-10-01'
  GROUP BY c.country)
SELECT country, paid_orders, revenue,
       round(100 * revenue / (SELECT sum(revenue) FROM by_country), 2) AS pct
FROM by_country
ORDER BY revenue DESC, country;
```
```
 country | paid_orders |  revenue  |  pct
---------+-------------+-----------+-------
 US      |        3024 | 780083.12 | 20.01
 CO      |        3024 | 780059.52 | 20.01
 ES      |        3024 | 779954.72 | 20.01
 MX      |        3024 | 779336.32 | 19.99
 AR      |        3024 | 779207.92 | 19.99
```

(The generator is uniform, so the shares are almost equal; the point is the shape.) Default plan: one `CTE by_country`, read once by a `CTE Scan` and once by `InitPlan 2` (the `sum`). With `NOT MATERIALIZED` the plan contains the whole join-and-aggregate **twice**: once in `InitPlan 1`, once under `Subquery Scan on by_country`. Lesson 21 shows the window-function form of "share of total", which avoids reading the data twice another way.

### 6.3 Filter early, join late

State the narrow set first, join to it afterwards. On PG 12+ for single-use CTEs this is style, not a performance instruction, because the planner flattens it (Section 5.2). It is a **documentation** pattern: a reader sees what the "interesting rows" are before the joins.

### 6.4 Test data and parameter lists

`VALUES`-based CTEs (Section 2.2) for fixtures in queries and bug reports.

### 6.5 Get-or-create with `INSERT ... ON CONFLICT` (data-modifying CTE)

```sql
BEGIN;
CREATE TEMP TABLE tag (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text UNIQUE NOT NULL);
INSERT INTO tag(name) VALUES ('blue');

WITH ins AS (INSERT INTO tag(name) VALUES ('blue') ON CONFLICT (name) DO NOTHING RETURNING id)
SELECT id, 'inserted' AS src FROM ins
UNION ALL
SELECT id, 'existing' FROM tag WHERE name = 'blue' AND NOT EXISTS (SELECT 1 FROM ins);
--  id |   src
--   1 | existing

WITH ins AS (INSERT INTO tag(name) VALUES ('green') ON CONFLICT (name) DO NOTHING RETURNING id)
SELECT id, 'inserted' AS src FROM ins
UNION ALL
SELECT id, 'existing' FROM tag WHERE name = 'green' AND NOT EXISTS (SELECT 1 FROM ins);
--  id |   src
--   3 | inserted
ROLLBACK;
```

Two lessons from the observed output:

1. The id of `'green'` is **3**, not 2: the conflicting `'blue'` insert **consumed** an identity value even though no row was inserted. Identity/sequence values are not gap-free (Lesson 28).
2. The "existing" branch reads the **statement's snapshot** (Section 8.2). If another session inserts and commits the same name *after* your statement began, `ON CONFLICT DO NOTHING` skips your insert but your snapshot cannot yet see their row, so the statement can return **no row**. This follows from the snapshot rules; handling it (retry, `ON CONFLICT DO UPDATE ... RETURNING`, locking) is a concurrency topic for Lessons 40–43.

## 7. When *not* to use a CTE

- **To "fix" performance by hiding the query from the planner** on PG 12+: a single-use CTE is flattened anyway, and `MATERIALIZED` makes things worse when an outer filter or join index would have helped (Section 5.3).
- **When the intermediate result is large and reused across statements**: temp table (Section 5.7).
- **When the same logic is needed in many queries**: a view or function (Lessons 27 and 29), so the logic lives in one place.
- **When a 3-line subquery is clearer inline**: not every subquery needs a name.

## 8. Data-modifying CTEs **[PG 9.1+]**

`INSERT`, `UPDATE` and `DELETE` with `RETURNING` can be CTE bodies. This chains several writes and reads into one atomic statement.

### 8.1 Move rows (`DELETE ... RETURNING` into `INSERT`)

```sql
BEGIN;
CREATE TEMP TABLE emp_copy AS SELECT * FROM employees;
CREATE TEMP TABLE emp_archive (LIKE employees);

WITH moved AS (DELETE FROM emp_copy WHERE department_id = 1 RETURNING *)
INSERT INTO emp_archive SELECT * FROM moved;

SELECT (SELECT count(*) FROM emp_copy) AS remaining, (SELECT count(*) FROM emp_archive) AS archived;
--  remaining | archived
--          3 |        3
ROLLBACK;
```

Plan shape (observed): `Insert on emp_archive` with `CTE moved` → `Delete on emp_copy` → `Seq Scan ... Filter: (department_id = 3)` (department 3 used in that `EXPLAIN` run) and a `CTE Scan on moved` feeding the insert.

### 8.2 Rules to memorize

1. **A data-modifying CTE always runs, to completion, exactly once**, even if nothing reads it. Observed: `WITH d AS (DELETE FROM emp_copy WHERE department_id = 2 RETURNING id) SELECT 'nothing selected from d'` deleted the two department-2 employees (6 → 4 rows in that run).
2. **All sub-statements use the same snapshot**, so they cannot see each other's changes. The only way to pass data between them is `RETURNING`. Observed:
   ```sql
   WITH u AS (UPDATE emp_copy SET salary = 0 WHERE id = (SELECT min(id) FROM emp_copy) RETURNING id, salary)
   SELECT e.id, e.salary AS salary_seen_by_select, u.salary AS salary_returned
   FROM emp_copy e JOIN u USING (id);
   --  id | salary_seen_by_select | salary_returned
   --   6 |              70000.00 |            0.00
   ```
   The outer `SELECT` reads the **old** value from the table while `RETURNING` carries the **new** one. The same holds for a `count(*)` over the table in the same statement: it reports 6 while the delete of two rows is in the same statement, and 4 afterwards.
3. **The order in which sub-statements execute is unspecified**; do not depend on it. The manual also warns that two sub-statements modifying **the same row** produce unpredictable results; avoid that design.
4. `RETURNING` data is the **only** reliable interface between sub-statements and the main statement.

### 8.3 Top level only

```sql
SELECT * FROM (WITH d AS (DELETE FROM employees WHERE false RETURNING id) SELECT * FROM d) s;
```
```
ERROR:  WITH clause containing a data-modifying statement must be at the top level
```

### 8.4 `WITH` before an `UPDATE`/`DELETE`

A read-only CTE can feed the write: `WITH avg_sal AS (SELECT avg(salary) AS s FROM e2) UPDATE e2 SET salary = salary + 1 FROM avg_sal WHERE e2.salary < avg_sal.s;` ran on a copy of `employees` and changed the three employees below the average (observed). The CTE is the source of values; the `FROM` clause of the `UPDATE` joins to it (the `UPDATE ... FROM` form from Lesson 16).

## 9. Hands-on

Meridian v1 for 9.1–9.3; v2.1 for the rest (session `SET timezone = 'UTC'`).

**9.1 Syntax:** run Section 2's `avg_sal` query, the column-alias examples, and the `VALUES` CTE.

**9.2 Scoping:** run the forward-reference error, the duplicate-name error and the shadowing queries of Section 4.

**9.3 Data-modifying CTEs:** run Section 8.1 and the three rules of 8.2 inside transactions you roll back. Record every row count.

**9.4 (lab) Inline vs materialize:** `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` the single-use `id = 5` query with and without `MATERIALIZED`; note `Rows Removed by Filter`.

**9.5 (lab) Join to a CTE:** repeat 9.4 for the `customers` join in 5.3; list the node types that differ.

**9.6 (lab) Twice referenced:** the `customer_id, count(*)` CTE in 5.4 with default, `MATERIALIZED` and `NOT MATERIALIZED`; count `Seq Scan on orders` nodes in each plan.

**9.7 (lab) Lazy evaluation:** run the `LIMIT 1` query in 5.6; then replace `LIMIT 1` with `ORDER BY id DESC LIMIT 1` and compare the `actual rows` inside the CTE.

**9.8 (lab) Volatile functions:** reproduce the `random()` experiments in 5.5 (CTE vs two derived tables).

**9.9 (lab) Pipeline:** run the 6.1 and 6.2 queries; then write the derived-table equivalents and confirm the same answers.

**9.10 (lab) Get-or-create:** run 6.5 twice for the same name and once for a new name; observe the identity gap.

## 10. Incorrect examples

```sql
-- 1. Forward reference (without RECURSIVE)
WITH b AS (SELECT * FROM a), a AS (SELECT 1 AS x) SELECT * FROM b;      -- ERROR; reorder

-- 2. Duplicate CTE name
WITH a AS (SELECT 1), a AS (SELECT 2) SELECT * FROM a;                   -- ERROR

-- 3. Data-modifying CTE inside a subquery
SELECT * FROM (WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d) s; -- ERROR: top level only

-- 4. Expecting the later statement part to see the earlier write
WITH ins AS (INSERT INTO t VALUES (1)) SELECT count(*) FROM t;           -- count does NOT include the new row

-- 5. Using MATERIALIZED to "optimize"
WITH o AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM o WHERE id = 5;   -- reads all of orders first

-- 6. Shadowing by accident
WITH employees AS (SELECT * FROM employees WHERE salary > 100000)
SELECT count(*) FROM employees;                                           -- not the whole table: later references see the CTE
```

Notes: 4 is the snapshot rule (Section 8.2): to read the inserted row use `RETURNING`. 6 is correct SQL that surprises readers: rename the CTE.

## 11. Common misconceptions

- "A CTE is always materialized." Not on PG 12+ for side-effect-free, single-use `SELECT` CTEs: they are inlined.
- "A CTE is an optimization fence." It **was** (before PG 12) and **is** when materialized (`MATERIALIZED`, or referenced more than once, or volatile).
- "`WITH` is faster than a subquery." For a single use it is the same plan. Naming has no speed effect.
- "A CTE is a variable/temp table." It lives for one statement, has no index and no statistics of its own.
- "Writes inside `WITH` run only if referenced." They always run, exactly once.
- "The outer query sees what a data-modifying CTE wrote." It sees the snapshot from before; use `RETURNING`.
- "CTEs execute in the order written." Evaluation is on demand; sub-statement order is unspecified.
- "A CTE's result is cached across statements or sessions." Never: each execution recomputes it.

## 12. Performance and security implications

1. **Read the plan, not the text.** `CTE Scan` + `Rows Removed by Filter` large means a filter was applied after materialization.
2. **Repeated work vs lost pushdown:** the two failure modes of Section 5.4; choose by testing.
3. **Memory:** a materialized CTE's rows are held for the duration of the statement; a large intermediate result deserves a look at its `actual rows` (and, from Lesson 35, `BUFFERS`). Lesson 15's reminder applies: memory settings multiply per node.
4. **Estimates above a `CTE Scan`** can be less accurate than estimates on a base table, because the CTE has no statistics of its own; compare `rows=` estimates with `actual rows=` in `EXPLAIN (ANALYZE)` (Lessons 35–36).
5. **Data-modifying CTEs are write statements:** they need `INSERT`/`UPDATE`/`DELETE` privileges and fire triggers and constraints; a hidden `DELETE` inside a `WITH` is easy to miss in review.
6. **Injection:** `WITH` does not change the rule: bind values, never concatenate (Lessons 48–49).
7. **Lock and visibility effects** of multi-write statements are covered in Lessons 40–43.

## 13. Connections

- Lesson 05 (logical order) · Lesson 11 (aggregate-first rewrites) · Lessons 13–15 (joins and plan nodes: `CTE Scan` is a new scan node) · Lesson 16 (subqueries, `InitPlan`, derived tables; a CTE is "a named subquery").
- Lesson 18 (`WITH RECURSIVE`, `LATERAL`) · Lessons 19–21 (window functions: replace many "compute twice" CTEs) · Lesson 04 (DML basics) · Lesson 27 (views and materialized views as persistent named queries) · Lessons 35–36 (plans and estimates) · Lessons 40–43 (snapshots, concurrency) · Lesson 64 (reconciliation pipelines).

## 14. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1 with `SET timezone = 'UTC'`.

**Beginner**
- B1. List employees earning more than the company average with a CTE; then with a derived table. State whether the plans are expected to differ.
- B2. With a CTE, list departments that have at least two employees and their headcount (`departments` join a headcount CTE).
- B3. Why does `WITH b AS (SELECT * FROM a), a AS (SELECT 1 AS x) SELECT * FROM b` fail? The error's hint names one fix; give it, give a second, and say which is better and why.

**Predict the output**
- P1. `WITH t AS (SELECT 1 AS x) SELECT (SELECT x FROM t) + (SELECT x FROM t);`
- P2. `WITH employees AS (SELECT 1 AS id) SELECT count(*) FROM employees;` then `SELECT count(*) FROM employees;`
- P3. On a copy `emp_copy` of `employees` (6 rows): `WITH d AS (DELETE FROM emp_copy WHERE department_id = 2 RETURNING id) SELECT count(*) FROM emp_copy;` What does the `SELECT` return, and what does `SELECT count(*) FROM emp_copy` return afterwards?
- P4. `WITH t(p) AS (SELECT 1, 2) SELECT * FROM t;` (column names and values).

**Query correction**
- Q1. `WITH o AS MATERIALIZED (SELECT * FROM orders) SELECT * FROM o WHERE id = 5;` is "slow". Explain with the plan and give two corrections.
- Q2. `SELECT * FROM (WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d) s;` fails. Fix it.
- Q3. A developer writes `WITH ins AS (INSERT INTO log(msg) VALUES ('x') RETURNING id) SELECT count(*) FROM log;` and is surprised the count excludes the new row. Explain and fix so the id of the new row is returned.

**Intermediate (lab)**
- I1. The per-country share query of 6.2 with default, `MATERIALIZED` and `NOT MATERIALIZED`; compare the number of times `orders` is scanned.
- I2. Customers whose September 2024 paid revenue is above the average of **all customers' September revenue** (6.1), written with a CTE and with derived tables only; show the counts agree.
- I3. Prove that a materialized CTE is evaluated lazily with `LIMIT`: show `actual rows` inside the CTE for `LIMIT 1` and for a query that reads the whole CTE.
- I4. Archive pattern: copy `orders` with `id > 199900` into a temp table, move its cancelled rows to a second temp table with a single data-modifying CTE; report kept/archived counts; roll back.

**Schema/design**
- S1. A reporting query has five CTEs; two are referenced three times each and one is a volatile `random()` sample. Describe how you would find which are materialized, which could be harmed by it, and the criteria for turning one into a temp table or a view.

**Performance diagnosis**
- D1. See the debugging plan below: a query on `orders` filtered by `customer_id = 7` goes through a materialized CTE. Explain the numbers and give two corrections.

**Advanced**
- A1. Explain why `WITH d AS (DELETE ... RETURNING *) SELECT * FROM d` does the same work as a plain `DELETE ... RETURNING *`, and what chaining the CTE into an `INSERT` adds compared with running two statements.
- A2. Show that two references to a CTE containing `random()` agree and two derived tables do not; state what you will and will not conclude when `NOT MATERIALIZED` is added.

**Expert**
- E1. Design (on paper) a pipeline "ingest, deduplicate, upsert, return ids" using data-modifying CTEs and discuss which parts depend on the single-snapshot rule, identity gaps, and concurrent inserts of the same key.

**Debugging challenge.** Plan observed on 16.15; the query counts customer 7's paid orders:

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH c AS MATERIALIZED (SELECT * FROM orders WHERE status = 'paid')
SELECT count(*) FROM c WHERE customer_id = 7;
```
```
 Aggregate (actual rows=1 loops=1)
   CTE c
     ->  Seq Scan on orders (actual rows=140000 loops=1)
           Filter: (status = 'paid'::text)
           Rows Removed by Filter: 60000
   ->  CTE Scan on c (actual rows=14 loops=1)
         Filter: (customer_id = 7)
         Rows Removed by Filter: 139986
```

1. How many rows did the CTE produce, and how many did the outer query keep?
2. Which keyword created this plan, and what does the plan look like without it? (Observed without it: `Aggregate` over one `Seq Scan on orders` with `Filter: ((status = 'paid') AND (customer_id = 7))`, `actual rows=14`.)
3. Would an index on `orders(customer_id)` help the materialized version? Why or why not?
4. Name the two kinds of CTE where you cannot simply remove the keyword's effect by deleting it.

## 15. Interview preparation

**Q1. "What is a CTE?"** A named query defined with `WITH`, visible to the rest of the statement; **[Standard]**. It exists for one statement only. *Evaluates:* basics.

**Q2. "CTE vs subquery vs derived table?"** Same result for `SELECT`; CTEs can be referenced several times and read top-down; derived tables nest in `FROM`. For single use on PG 12+ the plans are the same. *Evaluates:* depth vs folklore.

**Q3. "Is a CTE an optimization fence?"** Before PG 12, always. Since PG 12, side-effect-free, non-recursive CTEs referenced once are inlined; those referenced more than once, volatile or data-modifying are materialized by default; `MATERIALIZED`/`NOT MATERIALIZED` override. *Evaluates:* version awareness.

**Q4. "When would you add `MATERIALIZED`? `NOT MATERIALIZED`?"** `MATERIALIZED` to compute an expensive or volatile subresult exactly once, or to isolate a bad plan for diagnosis; `NOT MATERIALIZED` when a twice-referenced CTE would benefit from filters/indexes per reference. Always verify with `EXPLAIN (ANALYZE)`. *Evaluates:* judgment.

**Q5. "What does a data-modifying CTE do and what are its rules?"** Runs `INSERT/UPDATE/DELETE ... RETURNING` as a sub-statement: always runs, once; all parts share one snapshot; use `RETURNING` to pass rows; top-level only. *Evaluates:* correctness.

**Q6. "How do you atomically move rows between tables?"** `WITH moved AS (DELETE ... RETURNING *) INSERT ... SELECT * FROM moved;` in one statement. *Evaluates:* practical SQL.

**Q7. "Why might `WITH x AS (...) SELECT ... FROM x WHERE id = 5` be slow?"** If `x` is materialized (explicit keyword, multiple references or volatile body) the filter is applied after producing all rows and no index is available. *Evaluates:* plan reading.

**Q8. "CTE or temp table?"** CTE for one statement; temp table for reuse across statements, large intermediates that need indexes or `ANALYZE`. *Evaluates:* design.

## 16. Practical challenge

On Meridian v2.1, session time zone UTC:

**A.** Among **paid** orders placed in September 2024 (UTC), compute per-customer revenue, then report **how many customers are above the average of those per-customer revenues**, the number of customers, the average rounded to 2 decimals, and the three customers with the largest excess (deterministic order). Use a CTE pipeline, show that the CTE is materialized once in the default plan, and confirm the count with a derived-table-only version.

**B.** In a transaction, copy `orders` with `id > 199900` to a temp table; with **one** statement move its cancelled orders to an archive temp table; report kept, archived and original counts; roll back.

**C.** Show with `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` that the filtered single-use CTE `WITH c AS (SELECT * FROM orders WHERE status = 'paid') SELECT count(*) FROM c WHERE customer_id = 7` has the same plan as the inlined query, then with `MATERIALIZED` shows `Rows Removed by Filter`. Quote the `actual rows` counts.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
SET timezone = 'UTC';
WITH sept AS (
  SELECT customer_id, count(*) AS n, sum(total) AS revenue
  FROM orders
  WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01'
  GROUP BY customer_id),
avg_all AS (SELECT avg(revenue) AS a FROM sept)
SELECT count(*) AS above_avg,
       (SELECT count(*) FROM sept) AS customers,
       (SELECT round(a, 2) FROM avg_all) AS avg_rev
FROM sept, avg_all
WHERE sept.revenue > avg_all.a;
```
Result: **4697** above average, **10000** customers, average **389.86**.

Top three:
```sql
WITH sept AS (...same...), avg_all AS (SELECT avg(revenue) AS a FROM sept)
SELECT s.customer_id, s.n, s.revenue, round(s.revenue - a.a, 2) AS excess
FROM sept s CROSS JOIN avg_all a
WHERE s.revenue > a.a
ORDER BY excess DESC, s.customer_id
LIMIT 3;
```
Customers 7658 (3 orders, 1215.49, excess 825.63), 804 (1210.69, 820.83), 3950 (1205.89, 816.03).

Plan shape: `Limit` → `Sort` → `Nested Loop` with `Join Filter` on revenue vs average; `CTE sept` is a `HashAggregate` over **one** `Seq Scan on orders` (with the status and date filter), read by two `CTE Scan` nodes (one under an `Aggregate` for the average, one for the rows). With `NOT MATERIALIZED` the same filter-and-aggregate appears twice.

Cross-check (derived tables only): `SELECT count(*) FROM (SELECT customer_id, sum(total) r FROM orders WHERE ... GROUP BY 1) s WHERE r > (SELECT avg(r) FROM (SELECT customer_id, sum(total) r FROM orders WHERE ... GROUP BY 1) t);` also returns 4697.

**B.**
```sql
BEGIN;
CREATE TEMP TABLE o_copy AS SELECT * FROM orders WHERE id > 199900;
CREATE TEMP TABLE o_arch (LIKE orders);
WITH gone AS (DELETE FROM o_copy WHERE status = 'cancelled' RETURNING *)
INSERT INTO o_arch SELECT * FROM gone;
SELECT (SELECT count(*) FROM o_copy) AS kept,
       (SELECT count(*) FROM o_arch) AS archived,
       (SELECT count(*) FROM orders WHERE id > 199900) AS original;
ROLLBACK;
```
Observed: **kept 95, archived 5, original 100**. One statement means the delete and the insert succeed or fail together.

**C.** Default (inlined):
```
 Aggregate (actual rows=1 loops=1)
   ->  Seq Scan on orders (actual rows=14 loops=1)
         Filter: ((status = 'paid'::text) AND (customer_id = 7))
         Rows Removed by Filter: 199986
```
With `MATERIALIZED` (observed): the `Seq Scan on orders` inside `CTE c` produces **140000** rows (removing 60000), and the `CTE Scan on c` keeps **14** (removing 139986). Same answer, an extra pass over 140,000 rows. Note that both plans still scan the whole table; whether an index on `orders(customer_id)` (Lesson 15) helps the inlined form is the next thing to test with `EXPLAIN (ANALYZE)`.

</details>

## 17. Key takeaways

- A CTE is a **named query for one statement**; for plain `SELECT` it means the same as the nested subquery. Names are visible to **later** items only (no forward references without `RECURSIVE`) and **shadow** tables.
- **PG 12+:** side-effect-free, non-recursive, **single-use** CTEs are **inlined** (same plan as a derived table). Referenced **more than once**, **volatile**, or **data-modifying**: evaluated once and read through `CTE Scan`.
- `MATERIALIZED` = compute once, lose pushed-down filters and indexes (`Rows Removed by Filter` shows the cost); `NOT MATERIALIZED` = plan each reference separately, repeating work. Both are tuning tools to test, not defaults.
- A materialized CTE has no index and no statistics of its own; for large reused intermediates use a temp table.
- CTEs are **lazy**: the parent pulls rows on demand (`LIMIT 1` stopped the CTE's scan after one row).
- **Data-modifying CTEs [PG]:** always run exactly once, share one snapshot (use `RETURNING`), execution order unspecified, top level only; they move rows atomically in one statement.
- `INSERT ... ON CONFLICT DO NOTHING` still consumes identity values (id 3, not 2, in the lab).
- Never rely on the planner's choice for volatile expressions such as `random()`.

## 18. References

- PostgreSQL documentation, `WITH` Queries (Common Table Expressions), including materialization and data-modifying statements in `WITH`: <https://www.postgresql.org/docs/current/queries-with.html>
- `SELECT`, the `WITH` clause: <https://www.postgresql.org/docs/current/sql-select.html#SQL-WITH>
- Release notes for PostgreSQL 12 (CTE inlining, `MATERIALIZED`/`NOT MATERIALIZED`): <https://www.postgresql.org/docs/12/release-12.html>
- Release notes for PostgreSQL 9.1 (data-modifying statements in `WITH`): <https://www.postgresql.org/docs/9.1/release-9-1.html>
- `INSERT` (`ON CONFLICT`, `RETURNING`): <https://www.postgresql.org/docs/current/sql-insert.html>
- Table expressions (subqueries in `FROM`): <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-SUBQUERIES>
- Using `EXPLAIN` (`CTE Scan`, `InitPlan`, `Rows Removed by Filter`): <https://www.postgresql.org/docs/current/using-explain.html>
