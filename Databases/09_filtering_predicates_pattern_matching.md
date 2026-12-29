---
layout: default
title: "Lesson 09 — Predicates, Operator Precedence, Pattern Matching and Filtering at Scale"
---

# Lesson 09 — Predicates, Operator Precedence, Pattern Matching and Filtering at Scale

**Module 4 — Filtering, Sorting and Query Logic** · Lesson 1 of 2
**Prerequisites:** Lessons [03](03_null_three_valued_logic.md) (3VL), [05](05_select_expressions_functions.md) (logical order, casts), [06](06_numeric_text_boolean_types.md)–[08](08_uuid_json_array_enum_custom_types.md) (types, collation, coercion). Meridian v1 loaded.
**Next:** Lesson 10 — Sorting, NULL Ordering, Offset vs Keyset Pagination, Deterministic Ordering (see [roadmap](00_roadmap.md)).

**Scope:** how `WHERE` predicates are built and evaluated (comparison, `BETWEEN`, `IN`, `LIKE`/`ILIKE`/regex, `AND`/`OR`/`NOT` and precedence), NULL pitfalls inside predicates, what makes a predicate *index-friendly* ("sargable"), selectivity, and practical patterns for filtering large tables and building API filters safely. Sorting and pagination are Lesson 10; index internals are Module 12; reading plans in depth is Module 13.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the plans in this lesson:** this is the first lesson with a larger dataset. Plan shapes shown below were **produced by running the lab script on PostgreSQL 16.15** with `EXPLAIN (COSTS OFF)` (shape only; no timings, no costs). Your version (17+) and settings can produce different plans, especially parallel nodes and borderline choices. What you should reproduce is the *reasoning*; compare your own `EXPLAIN` output instead of expecting identical text. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. In `WHERE`, which truth values keep a row? What about `CHECK`? (Lesson 03)
2. Why does `id NOT IN (SELECT manager_id FROM employees)` return no rows on Meridian v1? (Lesson 03)
3. Why is `WHERE ts BETWEEN a AND b` risky for timestamps? (Lesson 07)
4. What does `WHERE numeric_col = $1` do if the driver sends `$1` as `double precision`? (Lesson 08)

## 1. Intuition

A predicate is a boolean expression the engine evaluates per row to decide membership. Logically it is the selection operator σ from Lesson 02. Physically the interesting question is **how few rows must the engine touch to find the matches**. Two predicates that mean the same thing can differ by orders of magnitude in work, depending on whether the engine can *search* by the condition (via an index) or must *test* every row. Most "slow query" fixes at the filtering level are about rewriting a predicate into a form the engine can search, or choosing an index that matches how the predicate is written.

## 2. Predicate building blocks

| Predicate | Notes |
|---|---|
| `a = b`, `<>`, `<`, `<=`, `>`, `>=` | UNKNOWN if either side is NULL (Lesson 03) |
| `a IS [NOT] NULL`, `IS [NOT] DISTINCT FROM` | Never UNKNOWN |
| `a BETWEEN x AND y` | Shorthand for `a >= x AND a <= y`: **inclusive** at both ends |
| `a BETWEEN SYMMETRIC x AND y` | Swaps bounds if `x > y` |
| `a IN (v1, v2, ...)` / `NOT IN` | `a = v1 OR a = v2 ...` / `a <> v1 AND ...` |
| `a IN (subquery)`, `EXISTS (...)`, `a = ANY(array)` | Semi-join forms (Lesson 02) |
| `s LIKE p`, `ILIKE` **[PG]**, `SIMILAR TO`, `s ~ regex` **[PG]** | Pattern matching (Section 5) |
| `p AND q`, `p OR q`, `NOT p` | 3-valued (Lesson 03) |
| Row comparison `(a, b) = (x, y)`, `(a, b) IN ((1,2), (3,4))` | Compares position-wise |

### 2.1 Operator precedence (PostgreSQL, highest to lowest)

1. `.` (qualification)
2. `::` (cast)
3. `[ ]` (subscript)
4. unary `+` `-`
5. `COLLATE`, `AT TIME ZONE`
6. `^`
7. `*` `/` `%`
8. `+` `-`
9. any other operator (e.g., `||`, `@>`)
10. `BETWEEN`, `IN`, `LIKE`, `ILIKE`, `SIMILAR`
11. `<` `>` `=` `<=` `>=` `<>`
12. `IS`, `ISNULL`, `NOTNULL`
13. `NOT`
14. `AND`
15. `OR`

Consequences you can check: `a OR b AND c` means `a OR (b AND c)`; `NOT a = b` means `NOT (a = b)`; `||` binds tighter than comparison; `x BETWEEN 1 AND 5 AND y` parses `BETWEEN`'s `AND` as part of the `BETWEEN`.

```sql
-- precedence bug: intended "Sales or Engineering, then high earners"
SELECT name FROM employees
WHERE department_id = 2 OR department_id = 1 AND salary > 135000 ORDER BY id;
-- Ada Lovelace, Grace Hopper, Don Draper, Peggy Olson     (parsed as: dept 2 OR (dept 1 AND salary > 135000))

SELECT name FROM employees
WHERE (department_id = 2 OR department_id = 1) AND salary > 135000 ORDER BY id;
-- Ada Lovelace, Grace Hopper
```
**Rule: parenthesize every mixed `AND`/`OR`.** Do not rely on memorized precedence, and reviewers will not either.

### 2.2 `BETWEEN`, `IN`, and equality edge cases

```sql
SELECT name, salary FROM employees WHERE salary BETWEEN 90000 AND 130000 ORDER BY id;
-- Alan Turing 130000.00 | Don Draper 110000.00 | Peggy Olson 90000.00     (both ends inclusive)
SELECT 5 BETWEEN 10 AND 1 AS plain, 5 BETWEEN SYMMETRIC 10 AND 1 AS symm;   -- f | t
```
- `BETWEEN` is fine for **integers, dates and numerics**; for timestamps use half-open ranges (Lesson 07).
- `IN (list)` is equivalent to an `OR` chain of equalities. **A NULL in the list** makes `NOT IN` never true (Lesson 03):

```sql
SELECT name FROM employees WHERE department_id NOT IN (1, NULL) ORDER BY id;     -- 0 rows
SELECT name FROM employees WHERE (department_id, manager_id) IN ((1,1),(2,4)) ORDER BY id;
-- Alan Turing, Grace Hopper, Peggy Olson          (row-value comparison)
SELECT name FROM employees WHERE id = ANY (ARRAY[1,3,5]) ORDER BY id;           -- Ada, Grace, Peggy
SELECT count(*) FROM employees WHERE department_id <> ALL (ARRAY[1,2]);          -- 0 : Jordan's NULL makes it UNKNOWN
```
- **Large lists:** the wire protocol allows at most **65,535 bind parameters** per statement, so `IN ($1, $2, ... $70000)` fails. Pass one array (`= ANY($1::int[])`, Lesson 08) or join to a `VALUES`/temporary table.

### 2.3 NULL-aware filtering patterns

| Intent | Correct form |
|---|---|
| "not equal to 1, **including** NULLs" | `col IS DISTINCT FROM 1` |
| "equal to the parameter, NULL parameter means no filter" | build the clause conditionally in code (Section 8); avoid `(col = $1 OR $1 IS NULL)` |
| "no match in other table" | `NOT EXISTS` (not `NOT IN` unless the column is `NOT NULL`) |
| "value not among these, NULL-safe" | `col IS NULL OR col <> ALL (...)` or `IS DISTINCT FROM` per element |

## 3. Evaluation, selectivity and what the planner knows

- Predicates in `WHERE` are logically evaluated per row, but the planner breaks them into **conjuncts** (the `AND`ed pieces), estimates each one's **selectivity** (fraction of rows kept) from table statistics (Module 13), and chooses scan methods and join order accordingly.
- Evaluation order inside an expression is **not guaranteed** (Lesson 05): never rely on one conjunct protecting another.
- **Selectivity determines whether an index helps.** An index is good at finding *few* rows. Retrieving a large fraction through an index means many random page reads, so the planner prefers reading the table sequentially. This is correct behavior, not a defect.

## 4. Sargability: predicates the engine can search

A predicate is **sargable** (Search ARGument ABLE) when it has the form *indexed expression* `op` *constant/parameter*, with an operator the index supports. Anything that wraps or transforms the indexed column hides it from the index.

| Non-sargable (searches blocked) | Sargable rewrite |
|---|---|
| `lower(email) = 'x'` with an index on `email` | Index **on `lower(email)`** (expression index), or canonicalize data |
| `placed_at::date = DATE '2024-03-01'` | `placed_at >= '2024-03-01' AND placed_at < '2024-03-02'` |
| `customer_id + 1 = 501` | `customer_id = 500` |
| `col LIKE '%abc'` (leading wildcard) | trigram index (`pg_trgm`) or full-text search |
| `col LIKE 'abc%'` under a non-`C` collation with a default index | index with `text_pattern_ops`, or `COLLATE "C"` index |
| `numeric_col = float8_param` (cast lands on the column) | cast the *parameter*: `numeric_col = $1::numeric` |
| `NOT col = x`, `col <> x` | usually low selectivity; consider partial indexes or rethink |

All of the following plan shapes were measured on the lab dataset below (Section 6).

### 4.1 Expression on the column

```
EXPLAIN (COSTS OFF) SELECT * FROM customers WHERE lower(email) = 'user42@example.test';
 Seq Scan on customers
   Filter: (lower(email) = 'user42@example.test'::text)

-- after:  CREATE INDEX customers_lower_email_idx ON customers (lower(email));  ANALYZE customers;
 Index Scan using customers_lower_email_idx on customers
   Index Cond: (lower(email) = 'user42@example.test'::text)
```
Same predicate, same data; the plan changes because an index now exists on *exactly the expression* in the query. (This is also the right fix for case-insensitive uniqueness: a `UNIQUE` index on `lower(email)`, Lesson 06.)

### 4.2 Casting the column vs a range

```
SELECT count(*) FROM orders WHERE placed_at::date = DATE '2024-03-01';                   -- 720
 ... Parallel Seq Scan on orders
       Filter: ((placed_at)::date = '2024-03-01'::date)

SELECT count(*) FROM orders WHERE placed_at >= TIMESTAMPTZ '2024-03-01 00:00:00+00'
                              AND placed_at <  TIMESTAMPTZ '2024-03-02 00:00:00+00';       -- 720
 Aggregate
   ->  Index Only Scan using orders_placed_at_idx on orders
         Index Cond: ((placed_at >= ...) AND (placed_at < ...))
```
Both return 720 rows; one reads the whole table, one searches the index. (`::date` on `timestamptz` also depends on the session zone, Lesson 07; the range makes the zone explicit.)

### 4.3 Arithmetic on the column

```
WHERE customer_id + 1 = 501   ->  Parallel Seq Scan on orders, Filter: ((customer_id + 1) = 501)
WHERE customer_id = 500       ->  Bitmap Heap Scan on orders / Bitmap Index Scan on orders_customer_idx
```
Move arithmetic to the constant side.

### 4.4 `OR`

An `OR` over differently indexed columns can still use indexes through a **BitmapOr** (union of two index scans):

```
WHERE customer_id = 500 OR placed_at >= '2024-10-04 00:00:00+00'
 Bitmap Heap Scan on orders
   ->  BitmapOr
         ->  Bitmap Index Scan on orders_customer_idx
         ->  Bitmap Index Scan on orders_placed_at_idx
```
This works only if **each branch** is selective and indexable; one non-sargable branch forces a full scan.

### 4.5 Selectivity decides, not just indexability

With `CREATE INDEX orders_status_idx ON orders (status)` on the lab data (140,000 `paid`, 40,000 `shipped`, 10,000 `pending`, 10,000 `cancelled` out of 200,000):

```
WHERE status = 'pending'  (5% of rows)   ->  Bitmap Heap Scan on orders / Bitmap Index Scan on orders_status_idx
WHERE status = 'paid'     (70% of rows)  ->  Seq Scan on orders (Filter: status = 'paid')
```
Before the index existed, the `pending` query was a `Seq Scan`. The same index is used for the rare value and ignored for the common one. For a column like this (skewed, with one rare value you query often), a **partial index** `WHERE status = 'pending'` is typically the better design (Module 12).

## 5. Pattern matching

| Operator | Meaning | Notes |
|---|---|---|
| `LIKE` | `%` = any string (including empty), `_` = exactly one character | **[Standard]**, case-sensitive, anchored to the whole string |
| `ILIKE` | case-insensitive `LIKE` | **[PG]** |
| `~`, `~*`, `!~`, `!~*` | POSIX regular expression (match anywhere unless anchored), case-sensitive / insensitive / negated | **[PG]** |
| `SIMILAR TO` | SQL-standard regex hybrid | Rarely used; prefer `LIKE` or `~` |
| `regexp_match`, `regexp_matches`, `regexp_replace`, `substring(s FROM pattern)` | extraction/replacement | Return captures as arrays |

```sql
SELECT name FROM employees WHERE name LIKE 'A%' ORDER BY id;          -- Ada Lovelace, Alan Turing
SELECT name FROM employees WHERE name LIKE '%an%' ORDER BY id;        -- Alan Turing, Jordan Lee
SELECT name FROM employees WHERE name ILIKE '%AN%' ORDER BY id;       -- Alan Turing, Jordan Lee
SELECT name FROM employees WHERE name LIKE '_da %' ORDER BY id;       -- Ada Lovelace
SELECT name FROM employees WHERE name ~ '^[AG].*r$' ORDER BY id;      -- Grace Hopper
SELECT name FROM employees WHERE name ~* 'LEE$' ORDER BY id;          -- Jordan Lee
SELECT regexp_match('order-2024-0042', '(\d{4})-(\d{4})');            -- {2024,0042}
```

**Escaping wildcards.** `%` and `_` in the *data or user input* are wildcards. The default escape character in `LIKE` is the backslash; a custom one is set with `ESCAPE`:

```sql
-- discounts table has codes: SAVE10, SAVE%, SAVEX
code LIKE 'SAVE%'        -- all three
code LIKE 'SAVE\%'       -- only SAVE%
code LIKE 'SAVE!%' ESCAPE '!'   -- only SAVE%
```
If you build a pattern from user input (`'%' || $1 || '%'`), **escape the user's `\`, `%` and `_` first** or users can inject wildcards that change the query's meaning and cost (`%%%%%` patterns, enumerating data with `_`). Escaping is not parameterization: still pass the pattern as a bound parameter.

**NULL:** `NULL LIKE 'x'` and `'x' LIKE NULL` are NULL (UNKNOWN); `NOT LIKE` on a NULL string is also NULL, so such rows are excluded by both `LIKE` and `NOT LIKE`.

**Collation and case:** `LIKE` is case-sensitive; `ILIKE` and `lower()` approaches have different indexing consequences (below). Which characters are "letters" depends on the encoding/collation (Lesson 06).

### 5.1 Indexing pattern matches (preview for Module 12)

| Pattern | What can serve it |
|---|---|
| `col = 'x'` | B-tree on `col` |
| `col LIKE 'abc%'` (anchored prefix) | B-tree **only** if the index uses the `C` collation or the `text_pattern_ops` operator class. A default-collation index is *not* usable for prefix `LIKE` |
| `col LIKE '%abc'`, `'%abc%'`, `ILIKE`, regex | **GIN or GiST trigram index** (`pg_trgm`); otherwise a sequential scan |
| `lower(col) LIKE 'abc%'` | Expression index on `lower(col)` with `text_pattern_ops` |
| Word search over documents | Full-text search (`tsvector`, Module 16) |

Measured on the lab dataset (10,000 customers):

```
WHERE email LIKE 'user9999@%'                       -- default btree (unique email index) present
   Seq Scan on customers  Filter: (email ~~ 'user9999@%')        -- not usable: database collation is not "C"
-- after: CREATE INDEX customers_email_pattern_idx ON customers (email text_pattern_ops);
   Bitmap Heap Scan on customers
     ->  Bitmap Index Scan on customers_email_pattern_idx
           Index Cond: ((email ~>=~ 'user9999@') AND (email ~<~ 'user9999A'))     -- prefix turned into a range

WHERE email LIKE '%9999@example.test'               -- leading wildcard
   Seq Scan on customers   (before)
-- after: CREATE EXTENSION pg_trgm; CREATE INDEX ... USING gin (email gin_trgm_ops);
   Bitmap Heap Scan on customers -> Bitmap Index Scan on customers_email_trgm_idx
   (ILIKE '%USER9999@%' also uses the trigram index)
```
(Observed on a database with an ICU `en-US` collation, and also on one with a `C.UTF-8` libc collation, where the plain index was still not used for prefix `LIKE`; the documented rule is that a plain index serves prefix matching only under the exact `C`/`POSIX` collation. Check your own database with `\l`.) Tiny tables are scanned sequentially whatever you index; use the lab-sized tables.

## 6. The lab dataset: Meridian v2 (commerce)

This lesson starts **Meridian v2**, additional tables in the same database as v1 (HR). Deterministic (no `random()`), so row counts are reproducible. Save as `02_meridian_commerce.sql`; re-runnable (drops its own tables).

```sql
DROP TABLE IF EXISTS orders, customers CASCADE;

CREATE TABLE customers (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text        NOT NULL,
  email      text        NOT NULL UNIQUE,
  country    text        NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE orders (
  id          bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer       NOT NULL REFERENCES customers (id),
  status      text          NOT NULL CHECK (status IN ('pending','paid','shipped','cancelled')),
  total       numeric(10,2) NOT NULL CHECK (total >= 0),
  placed_at   timestamptz   NOT NULL
);

INSERT INTO customers (name, email, country, created_at)
SELECT 'Customer ' || i,
       'user' || i || '@example.test',
       (ARRAY['CO','US','ES','MX','AR'])[1 + i % 5],
       TIMESTAMPTZ '2023-01-01 00:00:00+00' + i * INTERVAL '1 hour'
FROM generate_series(1, 10000) AS i;

INSERT INTO orders (customer_id, status, total, placed_at)
SELECT 1 + (i * 7919 + i / 20) % 10000,
       CASE WHEN i % 20 < 14 THEN 'paid'
            WHEN i % 20 < 18 THEN 'shipped'
            WHEN i % 20 = 18 THEN 'pending'
            ELSE 'cancelled' END,
       (1000 + (i * 37) % 49000) / 100.0,
       TIMESTAMPTZ '2024-01-01 00:00:00+00' + i * INTERVAL '2 minutes'
FROM generate_series(1, 200000) AS i;

ANALYZE customers;
ANALYZE orders;
```
Verification queries and their results (reproduced on the test run):

```sql
SELECT status, count(*) FROM orders GROUP BY status ORDER BY status;
-- cancelled 10000 | paid 140000 | pending 10000 | shipped 40000
SELECT country, count(*) FROM customers GROUP BY country ORDER BY country;
-- AR, CO, ES, MX, US: 2000 each
SELECT count(*), min(total), max(total) FROM orders;      -- 200000 | 10.00 | 499.99
```
`ANALYZE` refreshes the statistics the planner relies on; always run it after bulk loading. Placing indexes: the lab scripts create them step by step in this lesson so you can see plans before and after.

## 7. Filtering patterns for large tables

1. **Filter early, filter selectively, and filter on indexed expressions.** Put conditions in `WHERE`, not in application loops.
2. **Select only needed columns.** A narrow select list can enable index-only scans (Module 12).
3. **Use half-open ranges** for time and ordered keys.
4. **Prefer `EXISTS` for existence checks**, which stops at the first match and never multiplies rows (Lesson 02).
5. **Combine predicates on multiple columns with a matching composite index** (column order matters, Module 12), or partial indexes for rare states.
6. **Keep statistics fresh:** autovacuum/`ANALYZE`; stale statistics produce wrong row estimates and bad plans (Module 13).
7. **Don't over-filter in `OR`**: split into `UNION ALL` branches only when each branch can use its own index and the results are disjoint (or deduplicated deliberately).
8. **Bound result sets.** Unbounded `SELECT` over a large table is an availability risk; combine with `LIMIT` and deterministic ordering (Lesson 10).

## 8. API-style dynamic filters (safe patterns)

A list endpoint with optional filters (`status`, `country`, `min_total`, text search). Two approaches:

**Anti-pattern:** a single static query for all combinations:

```sql
WHERE (status = $1 OR $1 IS NULL) AND (total >= $2 OR $2 IS NULL)
```
It is NULL-safe and parameterized but gives the planner a single shape to optimize for all cases, so it may be poor for each specific combination (cached generic plans, Module 13). It also cannot use indexes predictably.

**Recommended:** build the `WHERE` clause **from an allowlist of known conditions** and bind every *value* as a parameter:

```ts
const conds: string[] = []; const params: unknown[] = [];
if (f.status)   { params.push(f.status);   conds.push(`status = $${params.length}`); }
if (f.minTotal) { params.push(f.minTotal); conds.push(`total >= $${params.length}`); }
const sql = `SELECT id, customer_id, status, total FROM orders
             ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}
             ORDER BY id LIMIT 50`;
```
Column names and operators come from your code (allowlist), **never** from user input; values are always parameters. Escape `LIKE` wildcards in user text. Query builders and ORMs do exactly this (Module 20).

---

## 9. Hands-on

Run on Meridian v1 (employees) and, for sections marked *lab*, after loading the Section 6 script.

**9.1 Precedence:** run both queries in 2.1; confirm 4 rows vs 2.

**9.2 `BETWEEN`/`IN`/NULL:** run the queries in 2.2 and note which return 0 rows and why.

**9.3 Pattern matching:** run Section 5's `LIKE`/regex block; then the escaping demo:

```sql
CREATE TEMP TABLE discounts (code text);
INSERT INTO discounts VALUES ('SAVE10'), ('SAVE%'), ('SAVEX');
SELECT code FROM discounts WHERE code LIKE 'SAVE%'        ORDER BY code;   -- SAVE%, SAVE10, SAVEX
SELECT code FROM discounts WHERE code LIKE 'SAVE\%'       ORDER BY code;   -- SAVE%
SELECT code FROM discounts WHERE code LIKE 'SAVE!%' ESCAPE '!' ORDER BY code;   -- SAVE%
```

**9.4 (lab) Sargability experiments:** for each pair in Section 4, run `EXPLAIN (COSTS OFF)` before and after the rewrite/index and record the top plan node. Add `\timing` and `EXPLAIN (ANALYZE, BUFFERS)` to see actual time and buffer reads (Module 13); record your numbers; do not expect mine.

**9.5 (lab) Selectivity:** create `orders_status_idx`, `ANALYZE orders`, and compare `status = 'pending'` with `status = 'paid'`. Then try `status IN ('pending','cancelled')` and `status <> 'paid'` and explain each plan.

**9.6 (lab) Patterns:** reproduce Section 5.1: first show `LIKE 'user9999@%'` ignoring the default index, then create `text_pattern_ops`; then `pg_trgm` for the infix case. Check `\l` for your database collation.

## 10. Incorrect examples

```sql
-- 1. Mixed AND/OR without parentheses (2.1)
-- 2. NOT IN with a nullable list; NOT BETWEEN assumed to be a complement with NULLs
-- 3. Leading-wildcard LIKE on a big table and expecting an index
SELECT * FROM customers WHERE email LIKE '%@example.test';
-- 4. Function/cast on the column in WHERE
SELECT * FROM orders WHERE date_trunc('day', placed_at) = TIMESTAMPTZ '2024-03-01';
-- 5. BETWEEN on timestamps
SELECT * FROM orders WHERE placed_at BETWEEN '2024-03-01' AND '2024-03-31';
-- 6. Interpolating user input into LIKE without escaping, or into SQL text at all
-- 7. = NULL
SELECT * FROM employees WHERE manager_id = NULL;
-- 8. Static "(col = $1 OR $1 IS NULL)" mega-query for every filter combination
```

## 11. Common misconceptions

1. **"If I add an index the query will use it."** Only if the predicate is sargable *and* selective enough.
2. **"`AND` is evaluated left to right so my guard works."** No guarantee (Lesson 05).
3. **"`LIKE 'abc%'` always uses an index on the column."** Not under a default non-`C` collation without `text_pattern_ops`.
4. **"`ILIKE` is just `LIKE` with case ignored."** It needs a different index strategy (trigram or `lower()` expression index).
5. **"`IN` and `OR` are different to the engine."** Semantically identical; the planner treats them the same way.
6. **"Large `IN` lists are fine."** Parameter limits, planning cost; prefer arrays or joins.
7. **"`NOT LIKE` returns everything `LIKE` didn't."** NULLs match neither.
8. **"Escaping the wildcard characters is the same as parameterizing."** Different problems; do both.
9. **"The plan I saw on my laptop is the plan production will use."** Statistics, data size, settings and version differ.

## 12. Performance and security implications

- **Performance:** sargable form and selectivity dominate; sequential scans are optimal for large result fractions; `OR` can use `BitmapOr`; pattern-match indexing needs the right operator class or extension; keeping statistics fresh matters; every claim should be checked with `EXPLAIN (ANALYZE, BUFFERS)` on realistic data (Module 13).
- **Security:** build dynamic filters from allowlists with bound values (injection); escape `LIKE` metacharacters in user text (wildcard injection and expensive-pattern abuse); bound `LIMIT`s and statement timeouts (`statement_timeout`) to defend against expensive filters; avoid exposing raw regex input to users (pathological patterns can be costly).

## 13. Connections

- Lesson 02: selection σ; `EXISTS` as semi-join; equivalence rules (predicate pushdown). Lesson 03: UNKNOWN in `IN`/`LIKE`/`ALL`. Lesson 05: logical processing order, no short-circuit guarantee. Lesson 06: collation decides `LIKE` index usability; canonical email. Lesson 07: half-open ranges. Lesson 08: `ANY(array)`, coercion and cast-on-column.
- Lesson 10 adds `ORDER BY`/pagination to filtering; Module 12 explains B-tree/GIN/partial/expression indexes properly; Module 13 reads plans, statistics and selectivity estimation.

---

## 14. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume the Section 6 dataset.

**Beginner**
- B1. Write the predicate for "salary between 100,000 and 140,000, not in department 3", and list the employees on Meridian v1.
- B2. What does `LIKE '_a%'` match? Which employees?
- B3. Give the parenthesized form PostgreSQL uses for `a OR b AND NOT c = d`.

**Predict the output**
- P1. `SELECT name FROM employees WHERE department_id IS DISTINCT FROM 1 AND salary >= 90000 ORDER BY id;`
- P2. `SELECT 'abc' LIKE 'a%', 'abc' LIKE 'A%', 'abc' ILIKE 'A%', 'a_c' LIKE 'a\_c', 'abc' LIKE 'a\_c';`
- P3. `SELECT count(*) FROM employees WHERE manager_id NOT IN (1, 4);` and the same with `OR manager_id IS NULL`.
- P4. `SELECT 'x' NOT LIKE NULL, NULL IS NOT DISTINCT FROM NULL;`

**Query correction**
- Q1. `SELECT * FROM orders WHERE total BETWEEN 500 AND 100;` Why does it return nothing, and what are two fixes?
- Q2. `SELECT * FROM customers WHERE name LIKE 'Customer 1%' OR 'Customer 2%';` Explain the error and fix it.
- Q3. `SELECT * FROM orders WHERE status NOT IN (SELECT status FROM blocked_statuses);` when `blocked_statuses.status` may contain NULL.

**Intermediate (lab)**
- I1. For `WHERE total > 400`, estimate the selectivity (use `count(*)`), predict whether an index on `total` would be used, then check with `EXPLAIN`. Repeat for `total > 499.9`.
- I2. Make `WHERE lower(name) = 'customer 42'` use an index. State the index and the plan node you expect.
- I3. Rewrite `WHERE date_trunc('month', placed_at) = TIMESTAMPTZ '2024-05-01 00:00:00+00'` into a sargable form and verify the same count.

**Schema/design**
- S1. A search box does case-insensitive substring matching on `customers.name` and `email`. Propose indexes, explain trade-offs (size, write cost), and state when full-text search is the better tool.

**Performance diagnosis**
- D1. `SELECT * FROM orders WHERE customer_id = $1 OR placed_at >= $2` is slow when `$2` is early in the data range but fast otherwise. Explain with selectivity and BitmapOr/sequential scan reasoning, and propose a diagnostic experiment.

**Advanced**
- A1. Implement the safe dynamic filter builder from Section 8 (any language) for `status`, `country` (requires a join), `min_total`, and name search. List every injection and denial-of-service consideration.
- A2. A parameter is sent as `double precision` against a `numeric(10,2)` indexed column `total`. Show the plan difference between `total = 100.5` (a numeric literal) and `total = 100.5::float8`, explain the cast placement, and fix.

**Expert**
- E1. A support query `SELECT ... WHERE status <> 'paid' AND placed_at >= now() - interval '7 days'` is slow. Without running it: propose two index designs (one partial), discuss stale-statistics risk and parameterized-plan risk, and state exactly what you would measure to choose.

**Debugging challenge.** Find five problems:

```sql
SELECT * FROM customers
WHERE country = 'CO' OR country = 'US' AND created_at BETWEEN '2023-06-01' AND '2023-06-30'
  AND lower(email) LIKE '%@EXAMPLE.test'
  AND id NOT IN (SELECT customer_id FROM orders);
```

## 15. Interview preparation

**Q1. "What does sargable mean, and give three non-sargable patterns."** The engine can use an index search because the indexed expression appears bare against a constant; function/arithmetic/cast on the column, leading-wildcard `LIKE`, mismatched types are common blockers. *Evaluates:* performance fundamentals.

**Q2. "Why might the planner ignore an index on a boolean/status column?"** Low selectivity: reading most of the table sequentially is cheaper than random index access; a partial index on the rare value fixes the real use case. *Evaluates:* cost-based thinking.

**Q3. "`NOT IN` vs `NOT EXISTS`?"** NULL semantics: `NOT IN` yields no rows if the subquery returns NULL; `NOT EXISTS` is NULL-safe and usually plans as an anti-join. *Evaluates:* correctness under NULL.

**Q4. "How do you do a case-insensitive prefix search efficiently in PostgreSQL?"** Expression index on `lower(col)` with `text_pattern_ops` and a `lower(col) LIKE 'abc%'` query, or a trigram index/`citext`; mind collation. *Evaluates:* index/collation knowledge.

**Q5. "How do you implement optional filters safely?"** Allowlisted column/operator fragments built in code, values bound as parameters, `LIKE` metacharacters escaped. *Evaluates:* security and plan-quality awareness.

**Q6. "Is `a OR b AND c` the same as `(a OR b) AND c`?"** No: `AND` binds tighter; parenthesize. *Evaluates:* precision.

## 16. Practical challenge

Using the lab data, support this request: **"Pending orders from the last 30 days of the data set (relative to `TIMESTAMPTZ '2024-10-04 13:40:00+00'`, the latest order), for customers in Colombia or Spain whose email ends with `@example.test`, total over 100, newest first, first 20."**

1. Write the query using only sargable predicates; join `customers` for `country`.
2. Choose indexes (justify each) without creating more than three.
3. State what you would check in the plan to confirm they are used, and what result-count sanity checks you would run.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT o.id, o.customer_id, o.total, o.placed_at
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE o.status = 'pending'
  AND o.placed_at >= TIMESTAMPTZ '2024-10-04 13:40:00+00' - INTERVAL '30 days'
  AND o.placed_at <= TIMESTAMPTZ '2024-10-04 13:40:00+00'
  AND o.total > 100
  AND c.country IN ('CO', 'ES')
  AND c.email LIKE '%@example.test'
ORDER BY o.placed_at DESC, o.id DESC
LIMIT 20;
```
Expected result (deterministic data): the query without `LIMIT` matches **355** rows; the first three rows by the requested order are:

```
   id   |       placed_at        | total  | country
--------+------------------------+--------+---------
 199798 | 2024-10-04 11:56:00+00 | 435.26 | ES
 199758 | 2024-10-04 10:36:00+00 | 420.46 | CO
 199698 | 2024-10-04 08:36:00+00 | 398.26 | ES
```
Design reasoning:
- The time window is a **range on the bare column**, not `date_trunc`/`::date`. The upper bound uses `<=` because the anchor is the latest existing timestamp; in production use a half-open `< now()`-style bound.
- `status = 'pending'` is rare (5%). A **partial index** `CREATE INDEX orders_pending_idx ON orders (placed_at DESC, id DESC) WHERE status = 'pending';` is a candidate that serves the filter, the ordering and the `LIMIT` together, with an index containing only pending rows.
- **What I measured (PostgreSQL 16.15):** with the general indexes `orders_placed_at_idx` and `orders_status_idx` *and* the partial index all present, the planner chose a backward scan of `orders_placed_at_idx` plus an `Incremental Sort`, applying `status` and `total` as filters. With only the partial index present, it chose a plain `Index Scan using orders_pending_idx` feeding a `Nested Loop` under `Limit`, with no separate sort. Both return the same rows. The lesson: **an index you add is a candidate, not a command**; the planner picks by estimated cost, and redundant indexes can hide the one you designed. Check which index each plan uses (`EXPLAIN`), and drop indexes that never win (Module 12).
- `c.email LIKE '%@example.test'` is a **leading-wildcard** predicate that cannot use a B-tree. In this dataset every row matches it, so it is a no-op filter that costs evaluation time and misleads readers; the verification query above leaves it out. If it truly filtered rows, a trigram index would be needed.
- `c.country IN ('CO','ES')` is applied as a filter on the primary-key lookup into `customers`; `orders.customer_id` has no automatic index (Lesson 01), which matters when the join starts from `customers`.
- Checks: `EXPLAIN (ANALYZE, BUFFERS)` should show the intended index and small `Rows Removed by Filter`; confirm the 355 count by running the predicates without `LIMIT`; verify results are identical with and without the new index, then compare timings from *your* run.

</details>

## 17. Key takeaways

- A predicate is σ: semantics are 3-valued, and `WHERE` keeps only TRUE. Parenthesize mixed `AND`/`OR`; `NOT IN` with NULLs is a trap; `BETWEEN` is inclusive and wrong for timestamps.
- **Sargability:** keep the indexed expression bare on one side; move arithmetic/casts to the constant; match parameter types; use expression indexes when the query transforms the column.
- **Selectivity decides** whether indexes are used: rare values index well, common values scan. Partial indexes target the rare state.
- Pattern matching: `LIKE` anchored prefix needs `C` collation or `text_pattern_ops`; infix/`ILIKE`/regex need trigram indexes; escape user wildcards; NULL is neither `LIKE` nor `NOT LIKE`.
- Build dynamic filters from allowlists with bound parameters; avoid mega-`OR` static queries and giant `IN` lists.
- Verify with `EXPLAIN` on realistic data; plans are version- and statistics-dependent.

## 18. References

- PostgreSQL documentation, Comparison Functions and Operators: <https://www.postgresql.org/docs/current/functions-comparison.html>
- Operator precedence (Lexical Structure): <https://www.postgresql.org/docs/current/sql-syntax-lexical.html#SQL-PRECEDENCE>
- Pattern Matching (`LIKE`, `SIMILAR TO`, POSIX regular expressions): <https://www.postgresql.org/docs/current/functions-matching.html>
- Operator Classes and Operator Families (`text_pattern_ops`): <https://www.postgresql.org/docs/current/indexes-opclass.html>
- `pg_trgm` (trigram matching and index support): <https://www.postgresql.org/docs/current/pgtrgm.html>
- Index types and indexes on expressions: <https://www.postgresql.org/docs/current/indexes.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html> · Planner statistics: <https://www.postgresql.org/docs/current/planner-stats.html>
- Frontend/Backend protocol (bind parameter count limit): <https://www.postgresql.org/docs/current/protocol-message-formats.html>
