---
layout: default
title: "Lesson 13 — INNER, CROSS and Self Joins, Cardinality and Duplicate Rows"
---

# Lesson 13 — `INNER`, `CROSS` and Self Joins, Cardinality and Duplicate Rows

**Module 6 — Joins and Relationships** · Lesson 1 of 3
**Prerequisites:** Lessons [01](01_database_foundations.md) (keys, foreign keys), [02](02_relational_algebra_set_theory.md) (× and ⋈ as σ over ×), [03](03_null_three_valued_logic.md) (NULL in comparisons), [11](11_aggregates_group_by_having.md) (grain, fan-out). Meridian v1 and v2 loaded (Lesson 09, Section 6); this lesson adds **Meridian v2.1** (Section 5).
**Next:** Lesson 14 — Outer, Semi and Anti Joins; `EXISTS` vs `IN`; NULL Behavior (see [roadmap](00_roadmap.md)).

**Scope:** how an inner join is defined and written (`ON`, `USING`, `NATURAL`, comma syntax), **cardinality** (one-to-one, one-to-many, many-to-many) and how it determines the number of output rows, how duplicate rows and inflated totals arise, `CROSS JOIN`, self joins, non-equality joins, multi-table joins, and the NULL rule for join keys. Outer, semi and anti joins are Lesson 14; join *algorithms* and plans are Lesson 15 and Module 13.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` only; no timings). Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. Which relational algebra expression defines a theta join? What is the size bound of `A × B`? (Lesson 02)
2. What does `NULL = NULL` evaluate to, and which rows does a `WHERE`/`ON` condition keep? (Lesson 03)
3. After joining customers to their orders, what happens to `sum(c.some_measure)`? (Lesson 11)
4. Does PostgreSQL create an index on a foreign key column automatically? (Lesson 01)

## 1. Intuition

A join combines rows from two relations **whenever a condition holds**. Conceptually it is the cross product of all row pairs followed by a filter:

```
A JOIN B ON cond   ≡   σcond (A × B)
```

The engine never actually builds the product (Lesson 15), but this definition is how you **reason about the result**: every pair `(a, b)` that satisfies the condition appears once. That immediately gives the most important fact about joins:

> **The number of rows in a join result is the number of matching pairs, not the number of rows in either input.**

A customer with 20 orders appears 20 times; an order with 3 lines appears 3 times; an order with no lines does not appear at all (in an *inner* join). Almost every join bug is a miscounted **cardinality**: rows multiplied, rows lost, or rows that were never meant to pair up.

## 2. Writing a join

### 2.1 `INNER JOIN ... ON` **[Standard]**

```sql
SELECT o.id, o.total, c.name
FROM orders o
JOIN customers c ON c.id = o.customer_id;     -- INNER is the default and optional
```

- The `ON` condition is any boolean expression; equality on a key is the common case (**equi-join**).
- **Aliases** (`o`, `c`) shorten names and are **required** to distinguish two uses of the same table (self joins). Once you alias a table, use the alias everywhere.
- A column name that exists in both tables must be qualified: `SELECT id FROM customers c JOIN orders o ...` fails with `ERROR: column reference "id" is ambiguous`; `SELECT c.id, o.id ...` works.
- **Foreign keys do not force joins and joins do not require foreign keys.** An FK is a constraint on data; a join condition is part of a query. You can join on any comparable columns; the FK tells you the join is *safe* (every child has a parent).

### 2.2 `USING` and `NATURAL`

```sql
SELECT * FROM a JOIN b USING (k);        -- join on a.k = b.k; the output has ONE k column
SELECT * FROM a NATURAL JOIN b;          -- join on ALL columns with the same name in both tables
```

`USING (k)` is a compact equi-join when both tables name the column identically; the `k` column appears once in `SELECT *`. **`NATURAL JOIN` is dangerous**: its condition depends on column *names* that can change. Two verified examples on Meridian v2/v2.1:

```sql
SELECT count(*) FROM customers NATURAL JOIN orders;       -- 10000: the only shared name is "id", so it joins customers.id = orders.id
SELECT count(*) FROM orders NATURAL JOIN order_items;     -- 800200000: no shared names => silently a CROSS JOIN (200000 x 4001)
```

Both are wrong without any error. Adding a harmless column called `created_at` or `updated_at` to two tables silently changes every `NATURAL JOIN` between them. **Do not use `NATURAL JOIN` in production code.**

### 2.3 Comma (implicit) joins

```sql
SELECT ... FROM a, b WHERE a.k = b.k;      -- same result as a JOIN b ON a.k = b.k
```

Equivalent for inner joins (verified: both return 5 on the demo tables, and the two forms of the customers/orders query produced identical plans), but the join condition is separated from the tables and a forgotten `WHERE` silently produces a cross product. Prefer explicit `JOIN ... ON`.

### 2.4 `ON` vs `WHERE` for inner joins

For **inner** joins, a filter placed in `ON` or `WHERE` gives the same result:

```sql
SELECT count(*) FROM customers c JOIN orders o ON o.customer_id = c.id AND c.country = 'CO';   -- 40000
SELECT count(*) FROM customers c JOIN orders o ON o.customer_id = c.id WHERE c.country = 'CO'; -- 40000
```

Put **join conditions** (relationships between tables) in `ON` and **row filters** in `WHERE`, for readability. The difference matters for **outer joins** (Lesson 14): there, `ON` and `WHERE` are not interchangeable.

### 2.5 Many tables

Joins chain left to right, each `ON` referencing tables to its left:

```sql
SELECT c.country, p.category, sum(i.quantity) AS units
FROM customers c
JOIN orders      o ON o.customer_id = c.id
JOIN order_items i ON i.order_id    = o.id
JOIN products    p ON p.id          = i.product_id
WHERE c.country IN ('CO', 'US')
GROUP BY c.country, p.category
ORDER BY 1, 2;
-- CO: books 670, games 469, home 538, tools 335     US: books 664, games 463, home 530, tools 334
```

For inner joins the **order you write them is a logical convenience, not an execution order**: inner joins are associative and commutative, so the planner picks the order. PostgreSQL treats explicit `JOIN`s as freely reorderable for up to `join_collapse_limit` items (default **8**, verified with `SHOW`); beyond that it keeps more of the written order, and for very many tables a genetic optimizer (`geqo`) takes over. This matters only for very large joins (Module 13). Each added join multiplies cardinality by its fan-out, which is the next section.

## 3. The NULL rule for join keys

A join condition keeps a pair only when it is **TRUE**; `NULL = NULL` is UNKNOWN, so **rows with a NULL join key never match anything in an equi-join**, not even another NULL (Lesson 03).

```sql
CREATE TEMP TABLE a (k int, v text); CREATE TEMP TABLE b (k int, w text);
INSERT INTO a VALUES (1,'a1'), (NULL,'aN'), (2,'a2'), (2,'a2b');
INSERT INTO b VALUES (1,'b1'), (NULL,'bN'), (2,'b2'), (2,'b2b'), (3,'b3');

SELECT a.*, b.* FROM a JOIN b ON a.k = b.k;
--  1 a1  | 1 b1
--  2 a2  | 2 b2      2 a2 | 2 b2b      2 a2b | 2 b2      2 a2b | 2 b2b         (5 rows)
```

The rows `aN`, `bN` (NULL keys) and `b3` (no partner) are absent. The key `2` appears on both sides twice, so it produces **2 × 2 = 4** rows. To make NULLs match, write `a.k IS NOT DISTINCT FROM b.k` (6 rows here, including `aN`–`bN`); be aware that such conditions are not simple equalities, and may limit the join methods the planner can use (check the plan, Lesson 15). More often the right response is to question why a join key is nullable at all (Lesson 01).

## 4. Cardinality: how many rows come out?

For an equi-join on key `k`, the output size is the sum over each key value of *(rows in A with that key) × (rows in B with that key)*.

| Relationship (A → B on the join columns) | Rows out (inner join) | Example |
|---|---|---|
| **One-to-one**: key unique in both | ≤ min(|A|, |B|) | `employees` ↔ a profile table keyed by `employee_id` |
| **One-to-many**: key unique on one side | = number of matching rows on the many side | `customers` → `orders`: one row per order (200,000); `orders` → `order_items`: one row per line (4,001) |
| **Many-to-many**: key not unique on either side | up to |A| × |B| per key | `orders` ↔ `products` *through* `order_items`; two tables joined on `category` |

Verified examples (Meridian v2.1):

```sql
SELECT count(*) FROM orders o JOIN order_items i ON i.order_id = o.id;                 -- 4001   (2000 orders have lines; 666 have 1, 667 have 2, 667 have 3)
SELECT count(*) FROM products a JOIN products b ON a.category = b.category;           -- 900    (4 categories x 15 x 15)
SELECT count(*) FROM products a JOIN products b ON a.category = b.category AND a.id < b.id;   -- 420  (4 x C(15,2): each unordered pair once)
```

**A many-to-many relationship in a schema is implemented with a junction table** (here `order_items` links orders and products); joining across it is a chain of two one-to-many joins.

### 4.1 Fan-out: aggregates over the "one" side inflate

When a join multiplies rows, any value from the *one* side is repeated. Verified:

```sql
SELECT sum(total) FROM orders WHERE id <= 2000;                                        --  429130.00  (the true total of these orders)
SELECT sum(o.total) FROM orders o JOIN order_items i ON i.order_id = o.id;             --  858273.58  (each order repeated once per line)
SELECT sum(o.total) FROM orders o WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id);   --  429130.00
```

Three habits that prevent this (Lesson 11, now applied to joins):

1. **State the grain** of every table in the join and of the result: "one row per order line".
2. If a table is only a *filter* ("orders that have at least one line"), use `EXISTS` (a semi join, Lesson 14), which never multiplies rows.
3. If you need aggregates from the "many" side per parent, **aggregate first, then join** (a derived table with one row per parent).

### 4.2 `DISTINCT` is a bandage, not a fix

```sql
SELECT DISTINCT o.id, o.total FROM orders o JOIN order_items i ON i.order_id = o.id;
```

This hides duplicates rather than explaining them. It costs a sort or hash over the multiplied rows, it can also remove rows that *should* repeat (two different lines with the same values), and it makes bugs invisible. If a result has unexpected duplicates, find the join that multiplied the rows (compare `count(*)` and `count(DISTINCT key)` after each join) and fix the logic.

### 4.3 Overlapping conditions duplicate rows too

Joins on **ranges** produce duplicates when ranges overlap (Section 8). A single-column equi-join duplicates only when keys repeat, but a bad join condition (missing a column of a composite key, or joining on a non-key such as `category`) multiplies silently.

## 5. The lab dataset: Meridian v2.1 (adds `products`, `order_items`)

Load **after** the Lesson 09 Section 6 script. It adds two tables and does not touch `customers` or `orders`; re-running it first drops them.

```sql
DROP TABLE IF EXISTS order_items, products CASCADE;
CREATE TABLE products (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku      text NOT NULL UNIQUE,
  name     text NOT NULL,
  category text NOT NULL,
  price    numeric(10,2) NOT NULL CHECK (price >= 0)
);
INSERT INTO products (sku, name, category, price)
SELECT 'P' || lpad(i::text, 3, '0'), 'Product ' || i,
       (ARRAY['books','games','home','tools'])[1 + i % 4],
       (500 + (i * 137) % 9500) / 100.0
FROM generate_series(1, 60) AS i;

CREATE TABLE order_items (
  order_id   bigint  NOT NULL REFERENCES orders (id),
  line_no    integer NOT NULL,
  product_id integer NOT NULL REFERENCES products (id),
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (order_id, line_no)
);
INSERT INTO order_items (order_id, line_no, product_id, quantity, unit_price)
SELECT o.id, l, p.id, 1 + (o.id + l) % 4, p.price
FROM orders o
CROSS JOIN LATERAL generate_series(1, 1 + (o.id % 3)::int) AS l
JOIN products p ON p.id = 1 + (o.id * 7 + l * 13) % 60
WHERE o.id <= 2000;
ANALYZE products; ANALYZE order_items;
```

Verified contents: 60 products (15 per category), **4,001** lines for orders 1–2000 (every other order has **no** lines). `order_items` has a composite primary key `(order_id, line_no)`. Two honesty notes: (1) `orders.total` was generated independently and is **not** the sum of the lines (the line total is 475,292.66 vs 429,130.00 for those orders); this is a deliberate inconsistency we will use for reconciliation work (Lesson 64), so do not "fix" it; (2) neither `order_items.order_id` nor `product_id` has an index beyond the primary key; Module 12 handles that.

## 6. Self joins

A **self join** joins a table to itself; you must alias each use.

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e
JOIN employees m ON m.id = e.manager_id
ORDER BY e.id;
--  Alan Turing | Ada Lovelace     Grace Hopper | Ada Lovelace     Peggy Olson | Don Draper      (3 rows)
```

Three rows, not six: Ada, Don and Jordan have `manager_id IS NULL`, and a NULL key matches nothing (Section 3), so an **inner** self join drops the people at the top. To keep them, you need an outer join (Lesson 14).

### 6.1 Pairs: avoid symmetric and self matches

"All pairs of employees in the same department":

```sql
SELECT count(*) FROM employees a JOIN employees b ON a.department_id = b.department_id;                     -- 13  (includes each person with themselves, and both orders of each pair)
SELECT count(*) FROM employees a JOIN employees b ON a.department_id = b.department_id AND a.id <> b.id;     --  8  (no self pairs, but each pair twice)
SELECT a.name, b.name FROM employees a JOIN employees b ON a.department_id = b.department_id AND a.id < b.id ORDER BY a.id, b.id;
--  Ada–Alan, Ada–Grace, Alan–Grace, Don–Peggy                                                                -- 4 unordered pairs, once each
```

The `a.id < b.id` trick yields each *unordered* pair once (n(n−1)/2 pairs). Jordan has a NULL department, so Jordan appears in no pair.

### 6.2 Co-occurrence in a junction table

"Which products appear together in the same order?" is a self join of `order_items` on `order_id`:

```sql
SELECT a.product_id AS p1, b.product_id AS p2, count(*) AS orders_together
FROM order_items a
JOIN order_items b ON b.order_id = a.order_id AND a.product_id < b.product_id
GROUP BY 1, 2
ORDER BY 3 DESC, 1, 2
LIMIT 5;
```

(Results are in the practical challenge.) Without the `<` condition the join also pairs each line with itself and with its mirror image: on the lab the unrestricted join returns 9,337 rows, `<>` returns 5,336 (each pair twice), and `<` returns 2,668 (each pair once). 9,337 = 4,001 self pairs + 5,336.

### 6.3 Hierarchies

A self join follows **one** level of a hierarchy (employee → manager). Arbitrary depth ("everyone under Ada") needs a recursive CTE (Lesson 18).

## 7. `CROSS JOIN`

```sql
SELECT ... FROM a CROSS JOIN b;      -- every pair; |A| x |B| rows; no ON clause
```

**Legitimate uses:** generating combinations (a calendar × a list of categories to build a complete report skeleton), a one-row parameter table joined to everything, `generate_series` expansions, test data (the lab scripts use it).

```sql
SELECT count(*) FROM products CROSS JOIN (VALUES (1), (2), (3)) v(x);     -- 180 = 60 x 3
```

**Accidental cross joins** are one of the most expensive mistakes: `FROM customers, orders` with a forgotten join condition, or `NATURAL JOIN` with no shared columns. Verified: `SELECT count(*) FROM customers, orders` is **2,000,000,000** pairs for tables of 10,000 and 200,000 rows. Run only a `count(*)` to size a join you are unsure about, never `SELECT *`. A result whose row count equals the product of the inputs is the symptom.

## 8. Non-equality (theta) joins

The `ON` condition need not be equality: ranges, inequalities and arbitrary predicates are allowed.

```sql
CREATE TEMP TABLE tiers (lo numeric, hi numeric, tier text);
INSERT INTO tiers VALUES (0,100,'low'), (100,300,'mid'), (300,500,'high');

SELECT t.tier, count(*) FROM orders o JOIN tiers t ON o.total >= t.lo AND o.total < t.hi GROUP BY t.tier ORDER BY 1;
--  high 81621 | low 36757 | mid 81622          (sums to 200000: every order falls in exactly one tier)
```

Use **half-open ranges** (`>= lo AND < hi`) so adjacent tiers do not both claim the boundary value (Lesson 07 made the same point for time). If ranges overlap, an order matches several tiers and the join **duplicates it**: adding a fourth tier `(250, 350, 'overlap')` raised the join from 200,000 to **240,811** rows (Verified). Always check that the range table partitions the domain: count rows before and after.

Performance note: non-equality joins generally cannot use hash or merge joins and tend to need nested loops (Lesson 15); keep the non-equality side small or indexed, or consider range types and GiST/exclusion constraints (Lesson 08, Module 12).

## 9. Hands-on

Meridian v1 for 9.1–9.3; v2.1 for the rest.

**9.1 Self join:** run the manager query in Section 6; count rows; list who is missing and why.

**9.2 Pairs:** run the three same-department queries in 6.1; explain 13, 8 and 4.

**9.3 NULL keys:** build tables `a` and `b` from Section 3; compare `ON a.k = b.k`, `USING (k)`, `NATURAL JOIN`, and `IS NOT DISTINCT FROM`; predict each row count first.

**9.4 (lab) Cardinality:** load Section 5; reproduce the counts in Section 4; then measure fan-out: `count(*)` vs `count(DISTINCT o.id)` after each added join in the 4-table query.

**9.5 (lab) Fan-out:** reproduce the three `sum(total)` queries in 4.1; explain 858,273.58.

**9.6 (lab) Dangerous joins:** run `count(*)` for the two `NATURAL JOIN`s and the comma cross join of Section 7; do not run them without `count(*)`.

**9.7 (lab) Ranges:** reproduce the tier join; add the overlapping tier; explain the 40,811 extra rows.

## 10. Incorrect examples

```sql
-- 1. Forgotten join condition (cross product)
SELECT * FROM customers, orders;

-- 2. NATURAL JOIN in application code
SELECT * FROM orders NATURAL JOIN order_items;           -- no shared column names: cross join

-- 3. Ambiguous column
SELECT id, name FROM customers c JOIN orders o ON o.customer_id = c.id;    -- ERROR: ambiguous "id"

-- 4. Aggregating the "one" side after joining the "many" side
SELECT sum(o.total) FROM orders o JOIN order_items i ON i.order_id = o.id; -- inflated

-- 5. DISTINCT to hide duplicates
SELECT DISTINCT c.id, c.name FROM customers c JOIN orders o ON o.customer_id = c.id;   -- when you meant "customers who ordered"; use EXISTS

-- 6. Joining on a non-key
SELECT ... FROM products a JOIN products b ON a.category = b.category;   -- 900 rows, mostly meaningless

-- 7. Self join without an ordering condition
SELECT ... FROM order_items a JOIN order_items b ON b.order_id = a.order_id;   -- self pairs and mirrored pairs

-- 8. Expecting NULLs to match
SELECT ... FROM a JOIN b ON a.k = b.k;       -- rows with NULL k vanish

-- 9. Overlapping range table
... JOIN tiers t ON o.total BETWEEN t.lo AND t.hi    -- BETWEEN is inclusive: boundary values match two tiers
```

## 11. Common misconceptions

- "A foreign key makes the join happen / is needed for a join." Neither.
- "An inner join returns all rows of the first table." It returns only rows that found a partner.
- "More joins = more columns, not more rows." A one-to-many join multiplies rows.
- "`JOIN` order in the query is the execution order." For inner joins it is not.
- "`NATURAL JOIN` is a shortcut for the foreign key join." It joins on column *names*.
- "`USING` and `ON` are the same." Same condition for equality, but `USING` merges the column in the output.
- "`DISTINCT` fixes duplicate rows." It hides the cause.
- "Joining on `IS NOT DISTINCT FROM` is just equality that also handles NULL." It is a different operator with different planning options.

## 12. Performance and security implications

1. **Row explosion is a denial-of-service risk:** an accidental cross or many-to-many join can produce billions of rows from small inputs. Size unknown joins with `count(*)`, use statement timeouts for ad hoc/analytic roles, and validate that user-supplied filters cannot disable a join condition.
2. Joins cost grows with the **output** and with how each input is searched; PostgreSQL does not create FK indexes, so the child side of a `parent → child` join often needs one (Module 12, Lesson 15).
3. Filter early and select only needed columns; wide intermediate rows slow everything.
4. **Row-level security and views** apply per table: a join combines rows each user may see, but be careful with join conditions that can reveal existence (`count(*)` of a join against a table the user cannot read directly can leak information, Module 17).
5. Join conditions built from user input must be allowlisted fragments, never concatenated strings; values stay bound parameters.

## 13. Connections

- Lesson 02 (× and σ) → this lesson's definition. Lesson 03 (NULL) → join keys. Lesson 09 (sargability) → keep join and filter columns bare. Lesson 11 (grain, fan-out) → Section 4.
- Lesson 14 (outer/semi/anti joins, `ON` vs `WHERE` for outer, `EXISTS` vs `IN`) · Lesson 15 (nested loop, hash, merge; why FK indexes matter) · Lesson 16–18 (subqueries, CTEs, `LATERAL`, recursion) · Lesson 23 (junction tables and referential actions) · Module 12 (indexing join columns) · Module 13 (join order, estimates) · Lesson 64 (reconciling `orders.total` with line totals).

## 14. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.1.

**Beginner**
- B1. List each employee with their department name (Meridian v1). Which employee is missing, and why?
- B2. How many rows does `employees a JOIN employees b ON a.manager_id = b.manager_id` return on v1? Predict, then explain what the NULLs do.
- B3. Which table in the lab is the "many" side of `customers → orders`? Of `orders → order_items`? Of `products → order_items`?

**Predict the output**
- P1. `SELECT count(*) FROM departments d JOIN employees e ON e.department_id = d.id;`
- P2. `SELECT count(*) FROM departments CROSS JOIN employees;`
- P3. `SELECT count(*) FROM employees a JOIN employees b ON a.salary < b.salary;`
- P4. With `a(k)` = {1, 1, NULL} and `b(k)` = {1, NULL, NULL}: how many rows for `a JOIN b ON a.k = b.k`, and for `ON a.k IS NOT DISTINCT FROM b.k`?

**Query correction**
- Q1. `SELECT c.name, count(*) FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items i ON i.order_id = o.id GROUP BY c.name;` was meant to count each customer's **orders**. What does it count, and how do you fix it two ways?
- Q2. `SELECT e.name, d.name FROM employees e, departments d;` returns 24 rows. Why, and what is the fix?
- Q3. `SELECT id FROM orders o JOIN customers c ON c.id = o.customer_id;`: explain the error.

**Intermediate (lab)**
- I1. For each product category: number of distinct orders containing it, number of lines and units. Prove with a second query that the sum of units over categories equals the total units.
- I2. Which customers (by `customer_id`) have placed an order containing a product from *both* `books` and `games`? Use joins only (no `EXISTS`); compare with the `EXISTS` version in Lesson 14 when you get there.
- I3. For orders 1–2000, compare `orders.total` with the sum of its lines. How many orders have a difference over 100? (Start by checking the join's cardinality before you aggregate.)

**Schema/design**
- S1. A `tags` feature lets an order have many tags and a tag belong to many orders. Design the tables, the keys of the junction table, and the query for "orders having both tag A and tag B" without duplicates; state the cardinality of every join.

**Performance diagnosis**
- D1. A report joining `orders`, `order_items`, `products` and a `shipments` table suddenly returns 50× more rows after a deploy that added `shipments` with multiple tracking updates per order. Explain, and give two corrections.

**Advanced**
- A1. Compute "revenue per category per country" for the lab, then reconcile it two ways: item-level revenue vs order-level `total`. Explain why the order-level numbers cannot be split by category without an allocation rule.
- A2. Show that `a JOIN b ON a.k = b.k` is **not** equal to `a JOIN b ON a.k IS NOT DISTINCT FROM b.k` and design a data example where they differ by exactly the number of `(NULL, NULL)` pairs.

**Expert**
- E1. Given a junction table without a uniqueness constraint on `(order_id, product_id)` and with accidental duplicate rows, explain how duplicates change every aggregate in this lesson, how you would detect them with a single query, and how to constrain the table so it cannot recur.

**Debugging challenge.** Find five problems:

```sql
-- "Revenue per country and category for 2024, only customers with orders"
SELECT DISTINCT c.country, p.category, sum(o.total) AS revenue
FROM customers c, orders o, order_items i, products p
WHERE o.customer_id = c.id
  AND i.order_id = o.id
  AND o.placed_at BETWEEN '2024-01-01' AND '2024-12-31'
GROUP BY c.country, p.category;
```

## 15. Interview preparation

**Q1. "What does an inner join return?"** The pairs of rows from both inputs for which the condition is TRUE; conceptually `σcond(A × B)`. Rows without a partner, and rows whose key is NULL, are dropped. *Evaluates:* definition and NULL awareness.

**Q2. "A report's totals doubled after adding a join. Why?"** The join multiplied rows (one-to-many or many-to-many) and the aggregate sums a value from the repeated side. Fix by aggregating before joining, using `EXISTS` for filter-only tables, or aggregating at the right grain. *Evaluates:* cardinality reasoning.

**Q3. "`NATURAL JOIN`: why avoid it?"** It joins on all same-named columns, so adding or renaming a column silently changes the query; with no shared columns it becomes a cross join. *Evaluates:* defensive coding.

**Q4. "How do you find all pairs of rows in a table without duplicates?"** Self join with `a.id < b.id`; `<>` returns each pair twice; no condition adds self pairs. *Evaluates:* self joins.

**Q5. "When is `CROSS JOIN` legitimate?"** Generating combinations/skeletons (calendar × category), parameter tables, test data. Otherwise it is a missing join condition. *Evaluates:* judgment.

**Q6. "`ON` vs `WHERE` in an inner join?"** Equivalent; use `ON` for the relationship and `WHERE` for filters; they differ for outer joins. *Evaluates:* readiness for Lesson 14.

**Q7. "Is the order of joins in the query the execution order?"** No for inner joins: the planner reorders them (up to `join_collapse_limit`). *Evaluates:* declarative mindset.

## 16. Practical challenge

On Meridian v2.1:

**A.** For **Colombia and the US**, one row per country with: the number of joined rows (customer × order × line), the number of distinct orders that have lines, units sold, item revenue (`quantity * unit_price`), the **naive** `sum(o.total)` over the joined rows, and the **correct** sum of `orders.total` for the orders that have lines. Explain the gap between naive and correct.

**B.** The five most frequent **product pairs** bought together in the same order (each unordered pair once), with a deterministic tiebreak, and explain the three row counts you get from `<`, `<>` and no condition.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
SELECT c.country,
       count(*)                       AS joined_rows,
       count(DISTINCT o.id)           AS orders,
       sum(i.quantity)                AS units,
       sum(i.quantity * i.unit_price) AS item_revenue,
       sum(o.total)                   AS naive_order_total
FROM customers c
JOIN orders o       ON o.customer_id = c.id
JOIN order_items i  ON i.order_id    = o.id
WHERE c.country IN ('CO', 'US')
GROUP BY c.country
ORDER BY c.country;
```
```
 country | joined_rows | orders | units | item_revenue | naive_order_total
---------+-------------+--------+-------+--------------+-------------------
 CO      |         804 |    400 |  2012 |     95797.34 |         172828.05
 US      |         797 |    400 |  1991 |     94912.81 |         171075.05
```
Correct order totals for the same orders (no fan-out), two equivalent ways:
```sql
SELECT c.country, sum(o.total) AS order_total
FROM customers c JOIN orders o ON o.customer_id = c.id
WHERE c.country IN ('CO','US')
  AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)
GROUP BY c.country ORDER BY 1;                 -- CO 85776.00 | US 86026.00
-- or: restrict to o.id <= 2000 without the join (all those orders have lines)        -- same numbers
```
The naive sum (172,828.05 for CO) is **about double** the correct 85,776.00 because each order is repeated once per line: 804 joined rows for 400 orders (average ~2 lines). `item_revenue`, `units` and `joined_rows` are measures *of the lines* and are correct at the line grain; `orders` needs `DISTINCT`, or better, a separate order-grain query. The two sums also differ because `orders.total` is not derived from the lines (Section 5), so even a perfect join would not make them equal. Verification: 400 + 400 = 800 orders; each has between 1 and 3 lines, so lines are between 800 and 2,400 (804 + 797 = 1,601 fits); and the `EXISTS` form matches the plain restriction to `id <= 2000`.

**B.**
```sql
SELECT a.product_id AS p1, b.product_id AS p2, count(*) AS orders_together
FROM order_items a
JOIN order_items b ON b.order_id = a.order_id AND a.product_id < b.product_id
GROUP BY a.product_id, b.product_id
ORDER BY orders_together DESC, p1, p2
LIMIT 5;
```
```
 p1 | p2 | orders_together
----+----+-----------------
  2 | 15 |              34
  2 | 49 |              34
  3 | 16 |              34
  5 | 18 |              34
  5 | 52 |              34
```
Many pairs tie at 34, so `p1, p2` as tiebreakers are essential for a deterministic top 5 (Lesson 10). There are 80 distinct pairs.
Row counts of the underlying self join: **2,668** with `a.product_id < b.product_id` (each pair of lines in the same order once), **5,336** with `<>` (each pair twice, as (x, y) and (y, x)), and **9,337** with only `b.order_id = a.order_id` (the 5,336 plus the 4,001 pairs of a line with itself). The `<` form is the right one. Note it also relies on a product appearing at most once per order; if the same product could occur on two lines of an order, `<` would silently drop that pair of lines (and a line pair of the same product would need `a.line_no < b.line_no`): the data here never repeats a product within an order, but a production design should state that assumption or enforce it with a unique constraint.

</details>

## 17. Key takeaways

- An inner join is `σcond(A × B)`: the result is the set of **matching pairs**; its size is determined by cardinality, not by the input sizes.
- Unique key on one side → one row per row of the other side; non-unique on both → multiplication. Know the grain of the result.
- NULL join keys never match in an equi-join; `IS NOT DISTINCT FROM` is the explicit (and plan-limiting) opt-in.
- Aggregates over the "one" side after joining the "many" side are inflated: aggregate first, use `EXISTS` for filter-only tables, or count `DISTINCT` keys.
- `NATURAL JOIN` and comma joins are traps; use `JOIN ... ON` (or `USING` for same-named keys) and put relationships in `ON`, filters in `WHERE`.
- Self joins need aliases and an ordering condition (`a.id < b.id`) to avoid self and mirrored pairs; one level of hierarchy only.
- `CROSS JOIN` is for generating combinations; accidental ones are the most expensive bug (2,000,000,000 rows for two small tables).
- Range joins: half-open intervals, no overlaps, and verify counts before and after.

## 18. References

- PostgreSQL documentation, Joined Tables: <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-JOIN>
- Table expressions and join types: <https://www.postgresql.org/docs/current/queries-table-expressions.html>
- Tutorial: Joins Between Tables: <https://www.postgresql.org/docs/current/tutorial-join.html>
- `SELECT` (`FROM` clause, `USING`, `NATURAL`): <https://www.postgresql.org/docs/current/sql-select.html>
- Controlling the planner with explicit `JOIN` clauses (`join_collapse_limit`): <https://www.postgresql.org/docs/current/explicit-joins.html>
- Planner configuration (`join_collapse_limit`, `from_collapse_limit`): <https://www.postgresql.org/docs/current/runtime-config-query.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
