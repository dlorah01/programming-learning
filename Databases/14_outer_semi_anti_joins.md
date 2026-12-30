---
layout: default
title: "Lesson 14 — Outer, Semi and Anti Joins; EXISTS vs IN; NULL Behavior"
---

# Lesson 14 — Outer, Semi and Anti Joins; `EXISTS` vs `IN`; NULL Behavior

**Module 6 — Joins and Relationships** · Lesson 2 of 3
**Prerequisites:** Lessons [03](03_null_three_valued_logic.md) (3VL, `NOT IN` trap), [11](11_aggregates_group_by_having.md) (`count(col)` vs `count(*)`), [13](13_join_fundamentals.md) (inner joins, cardinality, fan-out). Meridian v1 and v2.1 loaded (Lesson 13, Section 5).
**Next:** Lesson 15 — Nested Loop, Hash and Merge Joins in PostgreSQL (see [roadmap](00_roadmap.md)).

**Scope:** `LEFT`, `RIGHT` and `FULL` outer joins and why `ON` and `WHERE` stop being interchangeable; **semi joins** ("has at least one match") and **anti joins** ("has no match") written with `EXISTS`, `IN`, `NOT EXISTS`, `NOT IN` and `LEFT JOIN ... IS NULL`; the NULL behavior that separates these forms; and the plan nodes PostgreSQL uses for them. Join *algorithms* in detail are Lesson 15; correlated subqueries are Lesson 16.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` only; no timings). Plans can differ on your server (17+) and settings; reproduce the *reasoning*. A few examples use `WITH name AS (...)` to name a subquery; CTEs are taught in Lesson 17, here they are only naming.

---

## 0. Retrieval warm-up

1. How many rows does `A JOIN B` return if key `k` repeats 2× in `A` and 3× in `B`? (Lesson 13)
2. What does `x IN (1, NULL)` return when `x = 2`? When `x = 1`? (Lesson 03)
3. What does `count(o.id)` return for a customer row produced by an unmatched `LEFT JOIN`? And `count(*)`? (Lessons 11, 13)
4. Why does adding a filter on the right table in `WHERE` interact badly with a left join? Write your prediction before Section 3.

## 1. Intuition

An inner join answers "show me the pairs that match." Three other questions come up constantly and each needs a different tool:

| Question | Name | Tools |
|---|---|---|
| "All departments, **with** their employees *if any*." | **Outer join** (keep unmatched rows, fill with NULL) | `LEFT`/`RIGHT`/`FULL JOIN` |
| "Departments that **have at least one** employee." | **Semi join** (filter by existence, never multiply rows) | `EXISTS`, `IN` |
| "Departments that have **no** employees." | **Anti join** (filter by absence) | `NOT EXISTS`, `LEFT JOIN ... IS NULL`, (`NOT IN`, carefully) |

The semi and anti joins do not appear as syntax in SQL; they are *patterns* written with subqueries or outer joins, and PostgreSQL recognizes them and plans them as dedicated join types.

## 2. Outer joins

### 2.1 Semantics

`A LEFT JOIN B ON cond` returns every pair that satisfies `cond` (like an inner join) **plus** one extra row for each row of `A` that found **no** partner, with **all columns of B set to NULL**. `A` is the **preserved** side; `B` is the **null-extended** side.

```
A LEFT JOIN B   =   (A ⋈ B)  ∪  { (a, NULL…NULL) : a in A with no match in B }
RIGHT JOIN      =   the same with the roles swapped
FULL JOIN       =   both: unmatched rows of A and unmatched rows of B are all kept
```

On Meridian v1 (4 departments, 6 employees; Jordan has no department; Finance and Legal have no employees):

```sql
SELECT d.name AS dept, e.name AS emp FROM departments d LEFT JOIN employees e ON e.department_id = d.id ORDER BY d.id, e.id;
--  Engineering | Ada Lovelace     Engineering | Alan Turing     Engineering | Grace Hopper
--  Sales       | Don Draper       Sales       | Peggy Olson
--  Finance     | (NULL)           Legal       | (NULL)                                      -- 7 rows

SELECT d.name, e.name FROM departments d RIGHT JOIN employees e ON e.department_id = d.id ORDER BY e.id;
--  the five employees with their departments, plus  (NULL) | Jordan Lee                      -- 6 rows

SELECT d.name AS dept, e.name AS emp FROM departments d FULL JOIN employees e ON e.department_id = d.id ORDER BY d.id NULLS LAST, e.id;
--  the 5 matches, Finance|NULL, Legal|NULL, and NULL|Jordan Lee                              -- 8 rows
```

Practical notes:

- **`RIGHT JOIN` is just a mirrored `LEFT JOIN`**; most teams write only `LEFT JOIN` (put the preserved table first) so queries read the same way. The planner may flip either internally (Section 7).
- The standard spelling is `LEFT OUTER JOIN`; `OUTER` is optional.
- Row count of `A LEFT JOIN B` ≥ |A|: each row of A appears at least once, and more than once when it has several matches (fan-out, Lesson 13 still applies).
- **`FULL JOIN` requires an equality-style condition**: the executor must be able to hash or merge on it. `customers c FULL JOIN orders o ON o.customer_id > c.id` fails with `ERROR: FULL JOIN is only supported with merge-joinable or hash-joinable join conditions` (verified).

### 2.2 `ON` vs `WHERE`: the rule that breaks inner-join intuition

In an **outer join**, the `ON` condition decides **which rows match**; unmatched preserved rows are then added back. A `WHERE` condition is applied **after** the join, to the result *including* the NULL-extended rows. Same filter, different place, different answer:

```sql
-- (1) filter in ON: departments are all kept; only matching employees are shown
SELECT d.name, e.name FROM departments d LEFT JOIN employees e ON e.department_id = d.id AND e.salary > 120000 ORDER BY d.id, e.id;
--  Engineering | Ada Lovelace    Engineering | Alan Turing    Engineering | Grace Hopper
--  Sales | (NULL)    Finance | (NULL)    Legal | (NULL)                                       -- 6 rows

-- (2) filter in WHERE: the NULL-extended rows fail "salary > 120000" (NULL > ... is UNKNOWN) and are removed
SELECT d.name, e.name FROM departments d LEFT JOIN employees e ON e.department_id = d.id WHERE e.salary > 120000 ORDER BY d.id, e.id;
--  Engineering | Ada Lovelace    Engineering | Alan Turing    Engineering | Grace Hopper     -- 3 rows: it became an inner join
```

Rule of thumb:

> **Conditions on the null-extended (optional) side belong in `ON`** when you still want the preserved rows. Conditions on the **preserved** side can go in `WHERE`. A `WHERE` condition on the optional side silently converts the outer join into an inner join (unless it explicitly tests for NULL, as in the anti join below).

PostgreSQL knows this: for `customers LEFT JOIN orders ... WHERE o.status = 'paid'` the plan shows an ordinary `Hash Join` with the `status` filter on the `orders` scan; the outer join has been reduced to an inner join (verified). If you see an outer join "behave like an inner join", look for a `WHERE` on the optional side.

Combining both: `WHERE e.salary > 120000 OR e.id IS NULL` keeps the matches *and* the unmatched departments Finance and Legal, but **drops Sales** (its employees exist but none earn more than 120000). That is a different query from (1), and is rarely what was meant.

### 2.3 Chains of joins: an inner join after an outer join

Joins are evaluated in the written structure, and an inner join to the *optional* table of an earlier outer join eliminates the NULL-extended rows:

```sql
SELECT count(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.id <= 2000;                                        -- 10000  (every customer kept)
SELECT count(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.id <= 2000 JOIN order_items i ON i.order_id = o.id; --  4001   (inner join dropped the NULL-extended rows)
SELECT count(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.id <= 2000 LEFT JOIN order_items i ON i.order_id = o.id; -- 12001  (8000 unmatched customers kept + 4001 line rows)
```

(Verified. Only 2,000 customers have an order with id ≤ 2,000 (one each), so the first query has 2,000 matched rows plus 8,000 unmatched customers = 10,000. The inner join keeps only the 4,001 line rows. The second `LEFT JOIN` keeps the 8,000 unmatched customers and expands the matched orders to their lines: 8,000 + 4,001 = 12,001.)

Use `LEFT JOIN` all the way down a chain when the chain hangs off an optional relationship; mix `JOIN` after `LEFT JOIN` only when you want the elimination.

### 2.4 Aggregating across an outer join

- Count matches with a column from the **optional** side: `count(o.id)`, not `count(*)` (Lessons 11, 13).
- To avoid fan-out when you need an aggregate of the child, **aggregate first, then left join** the one-row-per-parent result, and use `coalesce` for parents with no children:

```sql
SELECT c.id, coalesce(t.pending, 0) AS pending_orders
FROM customers c
LEFT JOIN (SELECT customer_id, count(*) AS pending FROM orders WHERE status = 'pending' GROUP BY customer_id) t
       ON t.customer_id = c.id;
```

### 2.5 `FULL JOIN`: reconciling two sets

A full join classifies rows into "only in A", "only in B", and "in both". On the lab: customers with a **paid** order in the first half of September 2024 vs the second half (verified):

```sql
WITH h1 AS (SELECT DISTINCT customer_id FROM orders WHERE status = 'paid'
              AND placed_at >= TIMESTAMPTZ '2024-09-01 00:00:00+00' AND placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'),
     h2 AS (SELECT DISTINCT customer_id FROM orders WHERE status = 'paid'
              AND placed_at >= TIMESTAMPTZ '2024-09-16 00:00:00+00' AND placed_at < TIMESTAMPTZ '2024-10-01 00:00:00+00')
SELECT CASE WHEN a.customer_id IS NULL THEN 'only_h2'
            WHEN b.customer_id IS NULL THEN 'only_h1' ELSE 'both' END AS grp,
       count(*)
FROM h1 a FULL JOIN h2 b ON b.customer_id = a.customer_id
GROUP BY 1 ORDER BY 1;
--  both 4266 | only_h1 2867 | only_h2 2867
```

Cross-check with set algebra: each half has 7,133 customers; `UNION` gives 10,000, `INTERSECT` gives 4,266; and 7,133 + 7,133 − 4,266 = 10,000. The classification uses `IS NULL` on a **key** (`customer_id`) that is NOT NULL on its own side, so a NULL means "no partner", not "NULL data". Typical `FULL JOIN` uses: data reconciliation (ledger vs bank statement), migration validation (old table vs new table), and diffing snapshots; project the key with `coalesce(a.k, b.k)`.

## 3. Semi joins and anti joins

### 3.1 Semi join: "has at least one match"

```sql
SELECT d.name FROM departments d WHERE EXISTS (SELECT 1 FROM employees e WHERE e.department_id = d.id);   -- Engineering, Sales
SELECT d.name FROM departments d WHERE d.id IN (SELECT department_id FROM employees);                      -- Engineering, Sales
```

A semi join returns each row of the left side **at most once**, however many matches exist, and returns **only left-side columns**. Compare the inner join (Lesson 13), which multiplies:

```sql
SELECT d.name FROM departments d JOIN employees e ON e.department_id = d.id ORDER BY 1;    -- Engineering x3, Sales x2  (5 rows)
SELECT DISTINCT d.name FROM departments d JOIN employees e ON e.department_id = d.id;      -- 2 rows, but via fan-out + DISTINCT
```

Prefer `EXISTS`/`IN` when you only need to *filter* by existence: it states the intent, cannot duplicate rows, and lets the engine stop at the first match.

### 3.2 Anti join: "has no match"

Four ways to write it:

```sql
-- (a) NOT EXISTS: NULL-safe, the recommended form
SELECT d.name FROM departments d WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.department_id = d.id);

-- (b) LEFT JOIN ... IS NULL: also NULL-safe if the tested column is a NOT NULL column of the optional table
SELECT d.name FROM departments d LEFT JOIN employees e ON e.department_id = d.id WHERE e.id IS NULL;

-- (c) NOT IN: dangerous with NULLs
SELECT d.name FROM departments d WHERE d.id NOT IN (SELECT department_id FROM employees);                 -- returns NOTHING (0 rows)

-- (d) NOT IN with the NULLs removed
SELECT d.name FROM departments d WHERE d.id NOT IN (SELECT department_id FROM employees WHERE department_id IS NOT NULL);
```

Results on Meridian v1: (a), (b), (d) all return **Finance, Legal**; (c) returns **0 rows**. The cause is Jordan's `department_id IS NULL` in the subquery (Lesson 03; Section 4 explains it fully).

**The `LEFT JOIN ... IS NULL` marker must be a column that is never NULL in a real match.** Use the optional table's primary key or another `NOT NULL` column. Verified failure: `... LEFT JOIN employees e ON e.department_id = d.id WHERE e.manager_id IS NULL` returns **all four** departments, because Ada (Engineering) and Don (Sales) are real matches whose `manager_id` happens to be NULL. If you cannot name a never-NULL column, use `NOT EXISTS`.

## 4. The NULL behavior of `IN`, `NOT IN`, `EXISTS`

`x IN (list)` is shorthand for `x = v1 OR x = v2 OR ...` (Lesson 09), so with 3VL:

| Expression | Result |
|---|---|
| `1 IN (1, NULL)` | TRUE (one disjunct is TRUE) |
| `2 IN (1, NULL)` | **UNKNOWN** (no TRUE; one UNKNOWN) |
| `2 NOT IN (1, NULL)` | **UNKNOWN** (= `NOT UNKNOWN`) |
| `1 NOT IN (1, NULL)` | FALSE |
| `x NOT IN (empty set)` | TRUE for every `x` (even NULL) |
| `x IN (empty set)` | FALSE |

(Verified: `SELECT 1 IN (1,NULL), 2 IN (1,NULL), 2 NOT IN (1,NULL), 1 NOT IN (1,NULL)` returns `t, NULL, NULL, f`; `2 <> ALL (ARRAY[1,NULL])` and `2 = ANY (ARRAY[1,NULL])` are both NULL.) `WHERE` keeps only TRUE, so `NOT IN` against a set containing **any** NULL can never return a row for a non-member: the answer to "is `2` absent?" is "unknown". An **empty** subquery makes `NOT IN` true for everything (verified: 4 of 4 departments) and `IN` false (0).

`EXISTS` and `NOT EXISTS` never evaluate to UNKNOWN: they ask "does the subquery return at least one row?", a yes/no question, so NULLs in the data affect only whether the *correlation condition* matches (a NULL key simply doesn't match):

```sql
-- "Who manages nobody?"  (leaf employees)
SELECT e.name FROM employees e WHERE NOT EXISTS (SELECT 1 FROM employees r WHERE r.manager_id = e.id) ORDER BY e.id;
--  Alan Turing, Grace Hopper, Peggy Olson, Jordan Lee                      (4 rows: correct)
SELECT e.name FROM employees e WHERE e.id NOT IN (SELECT manager_id FROM employees);
--  (0 rows)                                                                 (wrong: manager_id contains NULLs)
SELECT e.name FROM employees e WHERE e.id IN (SELECT manager_id FROM employees) ORDER BY e.id;
--  Ada Lovelace, Don Draper                                                 (the 2 managers; IN ignores the NULLs)
```

### 4.1 Which form when

| Need | Prefer | Why |
|---|---|---|
| Filter by existence | `EXISTS` (or `IN` for a simple key list) | no row multiplication; `IN` and `EXISTS` agree except for NULL subtleties |
| Filter by absence | **`NOT EXISTS`** (or `LEFT JOIN ... IS NULL` on a NOT NULL marker) | NULL-safe |
| Absence with a literal list | `NOT IN (1, 2, 3)` is fine if no element is NULL; with a parameter list use `<> ALL ($1::int[])` only after ruling out NULL elements | |
| `NOT IN (subquery)` | avoid, or add `WHERE col IS NOT NULL` inside the subquery | the NULL trap; plus planning (Section 7) |
| Need columns from the other table | inner join (accept multiplication) or `LEFT JOIN` | semi/anti joins return only left columns |

For **multi-column** membership, `EXISTS` is the natural form (`WHERE EXISTS (SELECT 1 ... WHERE s.a = t.a AND s.b = t.b)`); the row-value `IN` form needs the types to line up exactly.

## 5. Meridian v2.1 examples at scale

```sql
-- Orders that have no lines (orders 2001..200000): three equivalent forms, all return 198000
SELECT count(*) FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id);
SELECT count(*) FROM orders o LEFT JOIN order_items i ON i.order_id = o.id WHERE i.order_id IS NULL;
SELECT count(*) FROM orders o WHERE o.id NOT IN (SELECT order_id FROM order_items);       -- same here only because order_items.order_id is NOT NULL

-- Orders that have at least one line: 2000, whether written with EXISTS or IN. The inner join returns 4001 rows (one per line).
```

The third `NOT IN` is correct *only* because `order_items.order_id` is `NOT NULL`. If that column ever became nullable, the same query would silently return zero. A temp-table demonstration of the failure on the lab:

```sql
CREATE TEMP TABLE blocked (customer_id int);
INSERT INTO blocked VALUES (1), (2), (3), (NULL);
SELECT count(*) FROM customers WHERE id NOT IN (SELECT customer_id FROM blocked);                                  --    0   <- a single NULL empties the answer
SELECT count(*) FROM customers WHERE id NOT IN (SELECT customer_id FROM blocked WHERE customer_id IS NOT NULL);    -- 9997
SELECT count(*) FROM customers c WHERE NOT EXISTS (SELECT 1 FROM blocked b WHERE b.customer_id = c.id);            -- 9997
SELECT count(*) FROM customers c LEFT JOIN blocked b ON b.customer_id = c.id WHERE b.customer_id IS NULL;          -- 9997
SELECT count(*) FROM customers WHERE id IN (SELECT customer_id FROM blocked);                                      --    3
```

## 6. Choosing between `EXISTS`, `IN` and a join to filter

| | `EXISTS` | `IN (subquery)` | `JOIN` |
|---|---|---|---|
| Duplicates from the right side | never | never | yes (fan-out) |
| Right-side columns available | no | no | yes |
| NULLs in the right side | irrelevant (just no match) | ignored for TRUE; make `NOT IN` UNKNOWN | no match |
| Correlated condition beyond equality | natural | awkward | natural |
| Readability for "any matching row" | high | high for single key | medium |

`IN (subquery)` and `EXISTS` return the **same rows** for the positive case. The *performance* difference that older advice claimed ("`EXISTS` is faster than `IN`") should not be assumed: in the plans verified in Section 7 both became the same `Merge Semi Join`. Choose by clarity and NULL safety, and check with `EXPLAIN` on your data.

## 7. How PostgreSQL plans them **[PG]**

Verified plan shapes on 16.15 (200,000 orders; 4,001 lines):

```
NOT EXISTS (orders without lines)             Hash Anti Join   (Hash Cond: o.id = i.order_id)
LEFT JOIN ... WHERE i.order_id IS NULL        Hash Anti Join   (the planner recognized the anti-join pattern and produced the same plan)
NOT IN (SELECT order_id FROM order_items)     Seq Scan on orders  Filter: (NOT (hashed SubPlan 1))
EXISTS / IN (orders with lines)               Merge Semi Join  (Merge Cond: o.id = i.order_id), index-only scans on both primary keys
LEFT JOIN customers/orders                    Hash Right Join  (the planner swapped the sides)
FULL JOIN                                     Hash Full Join
LEFT JOIN + WHERE o.status = 'paid'           Hash Join        (outer join reduced to inner)
```

What to take from this:

1. **`EXISTS`, `IN`, and `LEFT JOIN ... IS NULL` map to dedicated join types**: `Semi Join` and `Anti Join` (hash, merge or nested loop variants). They are not "subqueries executed per row".
2. **`NOT IN (subquery)` does not become an anti join**: the planner cannot treat it as one because of the NULL semantics, and instead builds a **hashed SubPlan** and filters every row against it (`NOT (hashed SubPlan 1)`). This happened on 16.15 even though `order_items.order_id` is `NOT NULL`. PostgreSQL 18 gives the same plan; **[PG 19+]** can plan it as an anti join when no NULLs are possible (release notes, not run). The safe design on every version is `NOT EXISTS`.
3. **Fallback risk:** the hashed SubPlan is only possible if the subquery result fits in memory (`work_mem`). With `SET work_mem = '64kB'` the plan for `customers WHERE id NOT IN (SELECT customer_id FROM orders)` changed to `Filter: (NOT (SubPlan 1))` with a `Materialize` over `orders`: a plain subplan that is **re-scanned per outer row**. That is the dangerous form: correctness is unchanged, but the work can explode with table size. I measured shapes only, no times; the point is that a `NOT IN` query that is fine in development can change shape in production when memory or data volume changes.
4. `LEFT`/`RIGHT` are interchangeable to the planner (`Hash Right Join` above). The side you write first is a readability choice, not a performance one.
5. Join *methods* (hash, merge, nested loop) and when each wins are Lesson 15.

## 8. Hands-on

Meridian v1 for 8.1–8.4; v2.1 for the rest.

**8.1 Outer joins:** run the `LEFT`, `RIGHT` and `FULL` queries in 2.1; list which rows each adds beyond the inner join.

**8.2 `ON` vs `WHERE`:** run the two queries in 2.2 and the `OR e.id IS NULL` variant; explain each row count (6, 3, 5).

**8.3 Anti joins:** run the four anti-join forms in 3.2; then break the `LEFT JOIN` form with `e.manager_id IS NULL`.

**8.4 3VL:** run the `IN`/`NOT IN` truth-value queries in Section 4, including the empty-subquery counts.

**8.5 (lab) Anti join at scale:** run the three orders-without-lines forms in Section 5 with `EXPLAIN (COSTS OFF)`; record which is an `Anti Join` and which a hashed `SubPlan`.

**8.6 (lab) The NULL trap:** build `blocked` with a NULL and reproduce the five counts in Section 5.

**8.7 (lab) Fallback:** `SET work_mem = '64kB'`, `EXPLAIN` the `NOT IN` over `orders.customer_id`, observe `SubPlan`/`Materialize`; `RESET work_mem`.

**8.8 (lab) `FULL JOIN`:** run the half-month classification and verify it with `UNION`/`INTERSECT`.

## 9. Incorrect examples

```sql
-- 1. Filter on the optional side in WHERE (outer join silently inner)
SELECT ... FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = 'paid';

-- 2. count(*) to count matches after LEFT JOIN
SELECT c.id, count(*) FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id;     -- 1 for customers without orders

-- 3. NOT IN against a nullable column
SELECT * FROM employees WHERE id NOT IN (SELECT manager_id FROM employees);                          -- returns nothing

-- 4. Anti-join marker that can be NULL in a real match
... LEFT JOIN employees e ON e.department_id = d.id WHERE e.manager_id IS NULL

-- 5. DISTINCT + JOIN to emulate a semi join
SELECT DISTINCT c.* FROM customers c JOIN orders o ON o.customer_id = c.id;                          -- fan-out then dedupe; use EXISTS

-- 6. Inner join after a left join to its optional table
... LEFT JOIN orders o ON ... JOIN order_items i ON i.order_id = o.id                                -- drops customers without orders

-- 7. FULL JOIN on a non-equality condition
... FULL JOIN orders o ON o.customer_id > c.id                                                       -- ERROR

-- 8. Aggregating the "one" side after a LEFT JOIN to children
SELECT sum(c.some_measure) ... FROM customers c LEFT JOIN orders o ON ...                           -- inflated (Lesson 13)

-- 9. FULL JOIN classification using a nullable data column instead of the key
CASE WHEN b.some_nullable_col IS NULL THEN 'only_a' ...
```

## 10. Common misconceptions

- "`LEFT JOIN` returns the same number of rows as the left table." Only with at most one match per row; otherwise more.
- "`ON` and `WHERE` are the same." Only for inner joins.
- "`NOT IN` and `NOT EXISTS` are the same." Only when the subquery column cannot be NULL.
- "`EXISTS` is faster than `IN`." Do not assume it; in the verified plans both were the same semi join. `NOT EXISTS` vs `NOT IN` does differ, because of NULL semantics and planning.
- "`SELECT 1` or `SELECT *` inside `EXISTS` matters." The select list is ignored; use `SELECT 1` by convention.
- "`FULL JOIN` is a `LEFT JOIN` plus a `RIGHT JOIN` (so I can use any condition)." It needs hashable/mergeable equality conditions.
- "Anti-join with `LEFT JOIN ... IS NULL` can test any column." It must be a never-NULL column of the optional table.
- "Subqueries run once per row." `EXISTS`/`IN` are planned as joins (semi/anti) where possible.

## 11. Performance and security implications

1. Anti joins and semi joins can stop early (semi) or are cheap with a hash/merge strategy; make sure the **right-side join column is indexed or small** (FK columns are not indexed automatically, Lesson 15, Module 12).
2. `NOT IN (subquery)` plans can degrade to repeated scans when memory is low or the plan changes; prefer `NOT EXISTS`.
3. Outer joins limit the planner's freedom to reorder (it cannot freely swap an outer join with an inner join), so very long outer-join chains can cost more to plan and execute (Module 13).
4. Existence checks leak information: "does a row exist for this id?" answered through a join or `EXISTS` to a table the user cannot read can reveal that data exists (even through row counts). Apply RLS/permissions to the table being probed (Module 17).
5. Anti-join based "who is missing" reports (orphans, never-ordered customers) are classic data-quality checks; run them on a replica and with timeouts for large tables.

## 12. Connections

- Lesson 02 (division/anti via double negation; outer joins are extensions of the algebra) · Lesson 03 (3VL, `NOT IN`) · Lesson 09 (`IN` as OR chain, `= ANY`) · Lesson 11 (`count(col)`, aggregate-first) · Lesson 13 (inner joins, fan-out).
- Lesson 15 (semi/anti/outer join algorithms, FK indexes) · Lesson 16 (correlated subqueries, `ANY`/`ALL`, scalar subqueries) · Lesson 17 (CTEs) · Lesson 18 (`LATERAL` for "top-N per parent") · Module 13 (join order, estimates) · Lesson 23 (referential actions, orphans) · Lesson 64 (reconciliation with `FULL JOIN`) · Module 17 (existence leaks).

## 13. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1.

**Beginner**
- B1. List all departments with the number of employees (including 0) using a left join.
- B2. Which employees have no department? Write it with `LEFT JOIN`/`RIGHT JOIN`, then with `NOT EXISTS` against `departments`.
- B3. Which departments have at least one employee earning over 120000? Write it with `EXISTS`, `IN`, and an inner join with `DISTINCT`; compare.

**Predict the output**
- P1. `SELECT count(*) FROM departments d LEFT JOIN employees e ON e.department_id = d.id;` and the same with `RIGHT JOIN`.
- P2. `SELECT count(*) FROM departments d FULL JOIN employees e ON e.department_id = d.id WHERE d.id IS NULL OR e.id IS NULL;`
- P3. `SELECT 3 IN (1, 2, NULL), 3 NOT IN (1, 2, 3), NULL IN (1, 2), NULL NOT IN (SELECT 1 WHERE false);`
- P4. `SELECT count(*) FROM departments WHERE id <> ALL (SELECT department_id FROM employees);`

**Query correction**
- Q1. "Customers with no cancelled orders" written as `SELECT DISTINCT c.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status <> 'cancelled';`: explain every flaw and fix it.
- Q2. `SELECT c.id, count(*) AS orders FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'pending' GROUP BY c.id;` reports 1 for customers with none. Fix it.
- Q3. `SELECT * FROM orders WHERE customer_id NOT IN (SELECT id FROM customers WHERE country = 'XX');` returns every order. Explain why this one is correct, and which small change to the data could make it return nothing.

**Intermediate (lab)**
- I1. Colombian customers with no order on 2024-09-15 (UTC): write it as `NOT EXISTS` and as `LEFT JOIN ... IS NULL`; confirm equality, then show the `WHERE`-filter variant that wrongly returns different rows.
- I2. For every product, the number of distinct orders containing it (0 allowed), including products that appear in no order. Use an outer join and the correct count expression.
- I3. Customers who ordered in the first half of September but not in the second half; one form with `EXISTS`/`NOT EXISTS`, one with `FULL JOIN` classification; confirm both give the `only_h1` count.

**Schema/design**
- S1. A `blocklist` table is fed by several import jobs and sometimes contains NULLs. Design the table (constraints) and the query for "customers not blocked" so the NULL trap cannot happen; discuss what should happen when an import produces a NULL.

**Performance diagnosis**
- D1. A nightly job `SELECT ... WHERE id NOT IN (SELECT customer_id FROM big_events)` took seconds when written and now runs for hours; the `EXPLAIN` shows a `SubPlan` with `Materialize` instead of a hashed subplan. Explain what changed, how to confirm, and give two fixes (one in SQL, one operational).

**Advanced**
- A1. Rewrite "relational division" from Lesson 02 ("customers who ordered products from **all four** categories") with a double `NOT EXISTS`, then with grouping; explain what happens with a category that has no products.
- A2. Prove with a counterexample that `A LEFT JOIN B ON p WHERE q(B)` is not equal to `A LEFT JOIN (B WHERE q) ON p`, and say when the two are equal.

**Expert**
- E1. Explain why the planner cannot rewrite `NOT IN (subquery)` as an anti join in general but can for `NOT EXISTS`, using the 3VL table in Section 4; then describe the conditions under which the rewrite *would* be safe, and how an application can declare them (constraints, `IS NOT NULL` filters).

**Debugging challenge.** Find five problems:

```sql
-- "Colombian customers with their pending-order count on 2024-09-15, only those with no orders flagged"
SELECT DISTINCT c.id, count(*) AS pending, (o.id IS NULL) AS no_orders
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'CO' AND o.status = 'pending'
  AND o.placed_at BETWEEN '2024-09-15' AND '2024-09-16'
GROUP BY c.id;
```

## 14. Interview preparation

**Q1. "`LEFT JOIN` vs `INNER JOIN`?"** Left keeps all rows from the preserved side, filling the other side with NULLs when nothing matches; inner keeps only matching pairs. *Evaluates:* basics.

**Q2. "Why did my left join return fewer rows than the left table?"** A `WHERE` condition on the optional side removed the NULL-extended rows, or a later inner join did. Move the condition to `ON` or use `LEFT JOIN` through the chain. *Evaluates:* `ON` vs `WHERE`.

**Q3. "`NOT IN` vs `NOT EXISTS`?"** If the subquery can return NULL, `NOT IN` returns UNKNOWN for non-members and so no rows; `NOT EXISTS` is NULL-safe and is planned as an anti join. *Evaluates:* correctness under NULL.

**Q4. "Find the rows in A without a match in B."** `NOT EXISTS`, or `LEFT JOIN ... WHERE b.pk IS NULL` using a never-NULL column. *Evaluates:* anti joins.

**Q5. "Is `EXISTS` faster than `IN`?"** Not as a rule in PostgreSQL; both become semi joins; choose by clarity and NULL safety, and verify with `EXPLAIN`. *Evaluates:* myth awareness.

**Q6. "How do you count children per parent including zero?"** `LEFT JOIN` and `count(child.pk)`, or aggregate children first and `coalesce(count, 0)`; never `count(*)`. *Evaluates:* aggregates over outer joins.

**Q7. "What does a full outer join give you?"** All rows from both sides: matches, left-only and right-only; useful for reconciliation; needs equality-type conditions. *Evaluates:* breadth.

## 15. Practical challenge

On Meridian v2.1 (session time zone UTC):

**A.** For Colombian customers, how many placed **0** orders and how many **1** order on **2024-09-15** (any status)? One query using `LEFT JOIN` with the date filter in `ON`. Then show what the same filter in `WHERE` returns instead and explain.

**B.** A `blocked` list (`1, 2, 3, NULL`) must be excluded from a customer count. Give the count with `NOT IN`, with `NOT IN` plus a NULL filter, with `NOT EXISTS`, and with a left-join anti join; explain why the first is different, and show the plan shape of the first and the `NOT EXISTS` form.

**C.** Classify customers by whether they placed a **paid** order in the first half (Sept 1–15) and/or the second half (Sept 16–30) of September 2024, and prove the classification against `UNION` and `INTERSECT`.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
SELECT n AS orders_that_day, count(*) AS customers
FROM (
  SELECT c.id, count(o.id) AS n
  FROM customers c
  LEFT JOIN orders o
    ON  o.customer_id = c.id
    AND o.placed_at >= TIMESTAMPTZ '2024-09-15 00:00:00+00'
    AND o.placed_at <  TIMESTAMPTZ '2024-09-16 00:00:00+00'
  WHERE c.country = 'CO'
  GROUP BY c.id
) s
GROUP BY n ORDER BY n;
```
```
 orders_that_day | customers
-----------------+-----------
               0 |      1856
               1 |       144
```
1,856 + 144 = 2,000 Colombian customers: every customer appears once. With the date filter moved into `WHERE` (`... LEFT JOIN orders o ON o.customer_id = c.id WHERE c.country = 'CO' AND o.placed_at >= ... AND o.placed_at < ...`) only the 144 customers who actually ordered that day remain and the zero group vanishes; the outer join has become an inner join. `count(o.id)` (not `count(*)`) is what makes the zero group count 0.

**B.**
```sql
CREATE TEMP TABLE blocked (customer_id int);
INSERT INTO blocked VALUES (1), (2), (3), (NULL);

SELECT count(*) FROM customers WHERE id NOT IN (SELECT customer_id FROM blocked);                                  -- 0
SELECT count(*) FROM customers WHERE id NOT IN (SELECT customer_id FROM blocked WHERE customer_id IS NOT NULL);    -- 9997
SELECT count(*) FROM customers c WHERE NOT EXISTS (SELECT 1 FROM blocked b WHERE b.customer_id = c.id);            -- 9997
SELECT count(*) FROM customers c LEFT JOIN blocked b ON b.customer_id = c.id WHERE b.customer_id IS NULL;          -- 9997
```
The first returns **0** because for every non-blocked customer `id NOT IN (1, 2, 3, NULL)` is UNKNOWN, never TRUE (Section 4). Plan shapes on 16.15: the `NOT IN` is `Seq Scan on customers` with `Filter: (NOT (hashed SubPlan 1))`; the `NOT EXISTS` form is a `Hash Right Anti Join` between `blocked` and `customers`. The robust fix is at the design level: `blocked.customer_id` should be `NOT NULL` (and a foreign key to `customers`), so the NULL cannot exist and the import job fails loudly instead of silently emptying every report.

**C.**
```sql
WITH h1 AS (SELECT DISTINCT customer_id FROM orders
            WHERE status = 'paid'
              AND placed_at >= TIMESTAMPTZ '2024-09-01 00:00:00+00' AND placed_at < TIMESTAMPTZ '2024-09-16 00:00:00+00'),
     h2 AS (SELECT DISTINCT customer_id FROM orders
            WHERE status = 'paid'
              AND placed_at >= TIMESTAMPTZ '2024-09-16 00:00:00+00' AND placed_at < TIMESTAMPTZ '2024-10-01 00:00:00+00')
SELECT CASE WHEN a.customer_id IS NULL THEN 'only_h2'
            WHEN b.customer_id IS NULL THEN 'only_h1' ELSE 'both' END AS grp,
       count(*)
FROM h1 a FULL JOIN h2 b ON b.customer_id = a.customer_id
GROUP BY 1 ORDER BY 1;
--  both 4266 | only_h1 2867 | only_h2 2867
```
Proof: `(SELECT count(*) FROM h1)` = 7,133, `(SELECT count(*) FROM h2)` = 7,133, `UNION` = 10,000, `INTERSECT` = 4,266; 4,266 + 2,867 + 2,867 = 10,000 = 7,133 + 7,133 − 4,266. The key columns are `NOT NULL` on their own sides, so `IS NULL` in the `CASE` unambiguously means "no partner". The plan on 16.15 was a `Hash Full Join` between two `HashAggregate`s. The even split (2,867 each) is a property of the deterministic generator, not something to expect from real data.

</details>

## 16. Key takeaways

- Outer join = inner join plus the unmatched preserved rows with NULLs. **Conditions on the optional side go in `ON`**; in `WHERE` they turn the join into an inner join (the planner shows a plain `Hash Join`).
- A later inner join to the optional table also eliminates the NULL-extended rows; keep the chain `LEFT` if you want to keep them.
- Count matches with `count(optional.pk)`; aggregate children first to avoid fan-out; `coalesce` for zero.
- **Semi join** (`EXISTS`/`IN`) filters by existence and never multiplies rows; **anti join** (`NOT EXISTS`, `LEFT JOIN ... IS NULL` on a never-NULL column) filters by absence.
- **`NOT IN (subquery)` + any NULL = no rows.** `EXISTS` is a yes/no question and never UNKNOWN. Prefer `NOT EXISTS`.
- On 16.15, `NOT EXISTS` and `LEFT JOIN ... IS NULL` plan as a real `Anti Join`; `NOT IN` plans as a hashed `SubPlan` that can degrade to repeated scans when memory is short.
- `FULL JOIN` classifies "only A / only B / both" and needs hashable/mergeable equality conditions.
- Fix NULL traps at the design level (`NOT NULL`, foreign keys) as well as in the query.

## 17. References

- PostgreSQL documentation, Joined Tables (outer joins): <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-JOIN>
- Subquery Expressions (`EXISTS`, `IN`, `NOT IN`, `ANY`/`ALL`): <https://www.postgresql.org/docs/current/functions-subquery.html>
- Row and Array Comparisons: <https://www.postgresql.org/docs/current/functions-comparisons.html>
- Comparison Functions and Operators (`IS DISTINCT FROM`, NULL handling): <https://www.postgresql.org/docs/current/functions-comparison.html>
- Using `EXPLAIN` (join node types): <https://www.postgresql.org/docs/current/using-explain.html>
- Controlling the planner with explicit `JOIN` clauses: <https://www.postgresql.org/docs/current/explicit-joins.html>
- Resource consumption (`work_mem`): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
- PostgreSQL wiki, "Don't Do This" (`NOT IN`): <https://wiki.postgresql.org/wiki/Don%27t_Do_This>
