---
layout: default
title: "Lesson 10 — Sorting, NULL Ordering, Offset vs Keyset Pagination and Deterministic Ordering"
---

# Lesson 10 — Sorting, NULL Ordering, Offset vs Keyset Pagination and Deterministic Ordering

**Module 4 — Filtering, Sorting and Query Logic** · Lesson 2 of 2
**Prerequisites:** Lessons [05](05_select_expressions_functions.md) (logical order, aliases), [06](06_numeric_text_boolean_types.md) (collation), [08](08_uuid_json_array_enum_custom_types.md) (enum order), [09](09_filtering_predicates_pattern_matching.md) (predicates, sargability). Meridian v1 loaded; the lab sections use Meridian v2 from Lesson 09, Section 6.
**Next:** Lesson 11 — Aggregates, `GROUP BY`, `HAVING` (see [roadmap](00_roadmap.md)).

**Scope:** `ORDER BY` semantics (what it can reference, direction, NULL placement, collation), why a result without `ORDER BY` has no order, deterministic ordering with tiebreakers, `LIMIT`/`OFFSET`/`FETCH FIRST`, why deep `OFFSET` is expensive and unstable, keyset ("seek") pagination, how indexes provide order, and safe user-controlled sorting. Window-function ordering is Module 8; index internals Module 12; plan reading Module 13.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** every query result and plan shape below was **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)` or `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)`: row counts and node shapes only, no timings, no costs). Where output depends on *unspecified* behavior (order of ties), the lesson says so and shows what *one* run produced; **your run may legitimately differ**, and that is the point. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. In which order does a `SELECT` logically evaluate `WHERE`, `SELECT` list, `DISTINCT`, `ORDER BY`, `LIMIT`? (Lesson 05)
2. Is a relation a set or a sequence? Does a table have a "first" row? (Lessons 01–02)
3. What is a sargable predicate, and why does `ORDER BY` benefit from the same index shapes? (Lesson 09)
4. Which collation does your database use, and why can it change the order of text? (Lesson 06)

## 1. Intuition

A table is an unordered bag of rows. The engine returns rows in whatever order is cheapest to produce: a heap scan order today, a different order after an `UPDATE`, a different order with a parallel scan or another join method. **`ORDER BY` is the only thing that promises an order**, and `LIMIT` without it is a promise of *"some N rows"*, not *"the first N"*.

Sorting has three jobs that are easy to confuse:

1. **Presentation:** the user wants newest first.
2. **Slicing:** "top 10", "page 3": a slice only makes sense relative to a *total order*.
3. **Determinism:** two runs, two replicas, two page requests must agree. This needs a *total* order, meaning no ties left unresolved.

Most pagination bugs (duplicated rows, missing rows, "page 2 changed while I was reading") are not pagination bugs. They are *ordering* bugs.

## 2. `ORDER BY` semantics

```sql
SELECT ...
FROM ...
[WHERE ...] [GROUP BY ...] [HAVING ...]
ORDER BY sort_expression [ASC | DESC] [NULLS FIRST | NULLS LAST] [, ...]
[LIMIT n] [OFFSET m]            -- [PG] (also MySQL, SQLite)
[OFFSET m ROWS] [FETCH FIRST n ROWS ONLY | WITH TIES]    -- [Standard] spelling
```

### 2.1 What can appear in `ORDER BY`

| Form | Example | Notes |
|---|---|---|
| Input column | `ORDER BY salary DESC` | Need not be in the `SELECT` list (except with `DISTINCT`) |
| Output column name | `ORDER BY total_k` | After `AS` alias; **bare names only** |
| Ordinal position | `ORDER BY 2 DESC` | Accepted by PostgreSQL and most systems; fragile: breaks if the list changes. Avoid in application code |
| Expression | `ORDER BY lower(name)` | Uses **input** columns, not output aliases |
| Aggregate (with `GROUP BY`) | `ORDER BY count(*) DESC` | Legal after grouping |

Verified on Meridian v1:

```sql
SELECT name AS n, salary FROM employees ORDER BY 2 DESC, n LIMIT 3;
--       n       |  salary
-- Ada Lovelace  | 150000.00
-- Grace Hopper  | 140000.00
-- Alan Turing   | 130000.00

SELECT name FROM employees ORDER BY salary DESC LIMIT 2;   -- sorting by a column not selected: fine
-- Ada Lovelace, Grace Hopper
```

**Alias rule (a classic trap):** a *bare* name in `ORDER BY` is first matched to an **output column**, then to an input column. Inside any **expression**, only **input** columns exist.

```sql
SELECT id * -1 AS id FROM departments ORDER BY id     LIMIT 3;   -- -4, -3, -2   (sorts by the OUTPUT id)
SELECT id * -1 AS id FROM departments ORDER BY id + 0 LIMIT 3;   -- -1, -2, -3   (sorts by the INPUT id)
SELECT id * -1 AS neg FROM departments ORDER BY neg + 1;
-- ERROR:  column "neg" does not exist
```

This is the logical processing order from Lesson 05 showing through: aliases are created in `SELECT` and `ORDER BY` runs after it, but PostgreSQL only lets an alias stand *alone* there. (`WHERE`, which runs before `SELECT`, never sees aliases at all.)

### 2.2 `DISTINCT` and set operations restrict `ORDER BY`

```sql
SELECT DISTINCT country FROM customers ORDER BY created_at;
-- ERROR:  for SELECT DISTINCT, ORDER BY expressions must appear in select list
```

Why: after de-duplication a `country` row stands for many customers with many `created_at` values; "sort by which one?" has no answer. The same logic applies to `UNION`/`INTERSECT`/`EXCEPT`: the final `ORDER BY` can use only output column names or positions.

### 2.3 Direction and NULL placement

`ASC` is the default. **[Standard]** says NULL ordering is implementation-defined; `NULLS FIRST`/`NULLS LAST` exist in the standard as an optional feature and are not implemented by every DBMS. **[PG]** treats NULL as **larger than any non-null value**: so `ASC` puts NULLs *last* and `DESC` puts them *first*. Verified:

```sql
SELECT name, manager_id FROM employees ORDER BY manager_id DESC, id;
-- NULL, NULL, NULL (Ada, Don, Jordan), then 4 (Peggy), 1 (Alan), 1 (Grace)

SELECT name, manager_id FROM employees ORDER BY manager_id NULLS FIRST, id;
-- NULLs first, then 1, 1, 4

SELECT name, manager_id FROM employees ORDER BY manager_id DESC NULLS LAST, id;
-- 4, 1, 1, then the three NULLs
```

Practical consequence: "newest first" on a nullable `deleted_at`/`shipped_at` column silently puts the *unshipped* rows at the top. **Say `NULLS LAST` out loud** when the column is nullable.

### 2.4 What gets compared depends on the type

- **Numbers vs text:** `'10' < '9'` as text. Verified: `ORDER BY v` on `'10','9','100','2'` gives `10, 100, 2, 9`; `ORDER BY v::int` gives `2, 9, 10, 100`. Fix the *type*, not the sort (Lesson 06).
- **Booleans:** `false < true`; ascending gives `f, t, NULL`. Verified.
- **Enums:** by declaration order, not alphabetically (Lesson 08). Handy for status workflows, painful to reorder later.
- **Text:** by **collation** (next section).

### 2.5 Custom orders

For an order that is a business rule, not a data property:

```sql
SELECT status, count(*) FROM orders
GROUP BY status
ORDER BY CASE status WHEN 'pending' THEN 1 WHEN 'paid' THEN 2 WHEN 'shipped' THEN 3 ELSE 4 END;
-- pending 10000, paid 140000, shipped 40000, cancelled 10000

-- equivalent, shorter, and just as non-indexable:
ORDER BY array_position(ARRAY['pending','paid','shipped','cancelled'], status)
```

Both return the same result in the lab. They are **expressions**, so an ordinary index on `status` cannot supply this order (Section 5). If the order is used in hot paths, store it: a `sort_order` column in a lookup table, or an enum with the right declaration order.

### 2.6 `ORDER BY` in other places

- **Inside aggregates:** `string_agg(name, ', ' ORDER BY name)` → `Engineering, Finance, Legal, Sales`; `array_agg(id ORDER BY id DESC)` → `{4,3,2,1}`. The order inside the aggregate is independent of the query's `ORDER BY`. **[PG]** syntax; the standard spells ordered aggregation `WITHIN GROUP (ORDER BY ...)` for ordered-set aggregates (PostgreSQL supports that form for functions such as `percentile_cont`).
- **In a subquery or view:** the outer query is **not** obliged to keep it. `ORDER BY` in a subquery only matters with `LIMIT` (to define which rows). Never rely on it for outer ordering.
- **In window functions:** `OVER (ORDER BY ...)` defines the frame ordering and is independent of the final result order (Lesson 19).

## 3. Collation: "alphabetical" is a setting

Text sort order is defined by the **collation** (Lesson 06). Check yours:

```sql
SELECT datname, datcollate, datctype, datlocprovider FROM pg_database WHERE datname = current_database();
```

My verification cluster reports `C.UTF-8` with the `libc` provider; the official `postgres:17` Docker image typically initializes the cluster with an `en_US.utf8` locale, so **your result may differ**. The same values sorted three ways on my cluster:

```sql
SELECT v FROM (VALUES ('a'),('B'),('A'),('b'),('_x'),('1'),('é'),('e'),('f')) t(v) ORDER BY v COLLATE "C";
-- 1, A, B, _x, a, b, e, f, é         (byte order of the UTF-8 encoding: digits < upper < '_' < lower < accented)

SELECT v FROM (VALUES ('a'),('B'),('A'),('b'),('_x'),('1'),('é'),('e'),('f')) t(v) ORDER BY v COLLATE "und-x-icu";
-- _x, 1, a, A, b, B, e, é, f         (ICU root locale: punctuation, digits, then letters; accents next to their base letter)
```

Takeaways:

- `C`/byte order is fast and deterministic but not "alphabetical" for people. ICU/glibc locales are linguistic and slower to compare.
- **An index stores keys in collation order.** If the operating system's locale data changes underneath a libc-based database (for example a glibc upgrade), existing text indexes can become inconsistent with the new ordering; PostgreSQL documents this risk and the remedy (rebuild affected indexes). Pin versions, or consider ICU collations where you need stability. **[PG]**
- Case-insensitive ordering is not the default. Options: a nondeterministic ICU collation, `citext`, or `ORDER BY lower(col)` backed by an expression index (Lesson 09 patterns).

## 4. Determinism: ties and total order

If two rows compare equal on every `ORDER BY` key, the SQL standard lets the engine return them in **any** order, and that order can change between runs, plans, versions, and replicas.

On the lab data (`orders.total` repeats; four rows share `total = 10.00`):

```sql
SELECT id, total FROM orders ORDER BY total LIMIT 5;
-- one run: 147000, 49000, 196000, 98000, 52973       (ties at 10.00 in some order)
SELECT id, total FROM orders ORDER BY total, id LIMIT 5;
-- always:  49000, 98000, 147000, 196000, 3973
```

After I created an index on `total` the *unqualified* query happened to return `49000, 98000, 147000, 196000`: also "correct". Nothing guaranteed either result. **The rule:**

> **End every `ORDER BY` that is used for display, paging or comparison with a unique column (usually the primary key).**

`LIMIT` makes it worse because ties at the cut-off decide *which rows exist in the result at all*. Observed on 16.15, paging `paid` orders by `total DESC` **without** a tiebreaker:

```sql
SELECT id FROM orders WHERE status='paid' ORDER BY total DESC LIMIT 5;              -- 143027, 94027, 192027, 45027, 86081
SELECT id FROM orders WHERE status='paid' ORDER BY total DESC LIMIT 5 OFFSET 5;     -- 184081, 86081, 135081, 131108, 33108
```

`86081` appears on **both** pages, and rows such as `37081` that belong in the first ten were never shown. This was a real run, not a constructed example. Each query was sorted independently, and the engine was free to break ties differently each time.

### 4.1 `FETCH FIRST ... WITH TIES` **[Standard]**, **[PG 13+]**

When ties at the boundary *should* all be included:

```sql
SELECT id, total FROM orders ORDER BY total FETCH FIRST 3 ROWS WITH TIES;   -- returns 4 rows: all four total = 10.00
SELECT id, total FROM orders ORDER BY total FETCH FIRST 5 ROWS WITH TIES;   -- returns 9 rows: 4 at 10.00 plus all 5 at 10.01
```

It requires `ORDER BY`. The *number* of rows is deterministic; the order among tied rows is still unspecified. It is a good fit for "top 3 scores, including ties", and a poor fit for pagination (page size becomes variable).

## 5. How the engine sorts, and when it doesn't have to

A `Sort` node reads all input rows, orders them, and emits them. Variants (**[PG]**, shown as the `Sort Method` line of `EXPLAIN ANALYZE`):

| Situation | Method / node | Observed on lab |
|---|---|---|
| `ORDER BY x LIMIT 3` | `top-N heapsort` | `Sort Method: top-N heapsort` for `ORDER BY name LIMIT 3` on 10,000 customers |
| Fits in `work_mem` | `quicksort` (in memory) | default |
| Does not fit in `work_mem` | `external merge` (spills to disk) | with `SET work_mem = '64kB'`: `Sort Method: external merge`, a *Disk:* figure of a few hundred kB for 10,000 short rows (the number is machine-specific) |
| Input already ordered by an index | no `Sort` node | index scan (or backward index scan) |
| Prefix of the key already ordered | `Incremental Sort` **[PG 13+]** | `ORDER BY placed_at DESC, id` with an index on `(placed_at DESC, id DESC)` |

An index can provide order, which also lets `LIMIT n` stop after n rows. Verified shapes (Meridian v2 + `CREATE INDEX orders_placed_idx ON orders (placed_at DESC, id DESC)`):

```
ORDER BY placed_at DESC, id DESC LIMIT 5   ->  Limit -> Index Only Scan using orders_placed_idx
ORDER BY placed_at, id LIMIT 3             ->  Limit -> Index Only Scan Backward using orders_placed_idx
ORDER BY placed_at DESC, id ASC LIMIT 3    ->  Limit -> Incremental Sort (Presorted Key: placed_at) -> Index Only Scan
ORDER BY total, id LIMIT 5                 ->  Limit -> Gather Merge -> Sort (Sort Key: total, id) -> Parallel Seq Scan  (no index on total here)
ORDER BY random() LIMIT 3                  ->  Limit -> Sort (Sort Key: (random())) -> Seq Scan   (sorts the whole table)
```

Rules you can derive from these:

1. A B-tree can be read **forward or backward**, so one index serves `ORDER BY a, b` and `ORDER BY a DESC, b DESC`, but **not** the mixed `a DESC, b ASC` without extra work (Incremental Sort above, or a sort). To serve the mixed order exactly, create the index with that mix: `(a DESC, b ASC)`. Verified: with `orders_mixed_idx (customer_id ASC, placed_at DESC, id ASC)` and `WHERE customer_id = 7`, `ORDER BY placed_at DESC, id ASC` used a forward scan, `ORDER BY placed_at ASC, id DESC` a backward scan, and `ORDER BY placed_at DESC, id DESC` needed an `Incremental Sort`.
2. **`NULLS FIRST/LAST` must also match.** With an index on `employees (manager_id NULLS FIRST)` (and sequential scans disabled just for the experiment), `ORDER BY manager_id NULLS FIRST` used the index; plain `ORDER BY manager_id` (NULLS LAST) needed a `Sort`.
3. Expressions (`lower(name)`, the `CASE` in 2.5) need an index on *that expression* or they sort.
4. `ORDER BY random() LIMIT n` sorts everything. For "give me a random row" on big tables use other techniques (sampling with `TABLESAMPLE`, key-range tricks); they come later.
5. Equality filter + order: put the equality column(s) first in the index, then the sort columns (`WHERE customer_id = 7 ORDER BY placed_at DESC, id` → index `(customer_id, placed_at DESC, id)`). This is the shape behind almost every "feed" query.

## 6. `LIMIT`, `OFFSET`, `FETCH FIRST`

```sql
SELECT ... ORDER BY ... LIMIT 20 OFFSET 40;                      -- [PG]
SELECT ... ORDER BY ... OFFSET 40 ROWS FETCH FIRST 20 ROWS ONLY; -- [Standard] (FIRST/NEXT, ROW/ROWS interchangeable)
```

Verified edge cases:

| Query | Result |
|---|---|
| `LIMIT NULL` / `LIMIT ALL` | no limit (`LIMIT NULL` returned all 200,000 rows) |
| `LIMIT 0` | empty |
| `OFFSET` beyond the end | empty, no error |
| `LIMIT -1` | `ERROR: LIMIT must not be negative` |
| `OFFSET -1` | `ERROR: OFFSET must not be negative` |
| `LIMIT 1.5` | accepted; returned **2** rows (the value is rounded). Do not rely on it; validate that the page size is a positive integer in the application |
| `FETCH FIRST ROW ONLY` | one row |

`LIMIT` without `ORDER BY` is legal and almost always a bug (Section 1). It is acceptable for "peek at the table" in a console.

## 7. Offset pagination: simple, and costs grow with the page number

`OFFSET m` means "produce m rows, throw them away, then return the next n". There is no way to *jump* to row m+1 without producing the first m, even with an index (the index can supply them in order, but they are still visited).

Observed with `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` on 200,000 orders with `orders_placed_idx`:

```sql
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT id FROM orders ORDER BY placed_at DESC, id DESC LIMIT 5 OFFSET 100000;

 Limit (actual rows=5 loops=1)
   ->  Index Only Scan using orders_placed_idx on orders (actual rows=100005 loops=1)
         Heap Fetches: 0
```

The scan node produced **100,005 rows** to deliver 5. Without the offset it produces 5. Work is proportional to `offset + limit`, so "page 20,000" costs 20,000 times more than page 1, even with the perfect index. No timings are claimed; the row count *is* the evidence.

Second problem: **instability under writes.** Offset positions are counted in the *current* data. Verified in a transaction (rolled back):

```sql
BEGIN;
SELECT id FROM orders ORDER BY placed_at DESC, id DESC LIMIT 3 OFFSET 0;   -- 200000, 199999, 199998
INSERT INTO orders (customer_id, status, total, placed_at) VALUES (1,'paid',10, TIMESTAMPTZ '2025-01-01 00:00:00+00');
SELECT id FROM orders ORDER BY placed_at DESC, id DESC LIMIT 3 OFFSET 3;  -- 199998, 199997, 199996   <- 199998 shown twice
ROLLBACK;
```

A new row at the top shifts everything down: a **duplicate**. A deletion shifts the other way: a **skipped row**. (Within a single `REPEATABLE READ` transaction you would not see this, but web pages do not hold transactions open between requests.)

Third: showing "page 3 of 8,421" needs `count(*)` over the filtered set on every request, a cost of its own (Lesson 11 and Module 13).

When offset is fine: small, mostly static lists (admin screens, a few hundred rows), where users *do* jump to arbitrary pages.

## 8. Keyset (seek) pagination

Instead of "skip m rows", say "give me rows **after this one**". The client sends back the sort-key values of the last row it saw (the *cursor*).

```sql
-- page 1
SELECT id, placed_at FROM orders
ORDER BY placed_at DESC, id DESC
LIMIT 3;                                  -- 200000 (18:40), 199999 (18:38), 199998 (18:36)

-- page 2: cursor = (placed_at, id) of the last row of page 1
SELECT id, placed_at FROM orders
WHERE (placed_at, id) < ('2024-10-04 18:36:00+00', 199998)
ORDER BY placed_at DESC, id DESC
LIMIT 3;                                  -- 199997, 199996, 199995
```

Mechanics:

- `(a, b) < (x, y)` is a **row-value comparison** **[Standard]**: lexicographic, equal to `a < x OR (a = x AND b < y)`. It is the shape the B-tree can search. Observed plan: `Index Only Scan using orders_placed_idx` with `Index Cond: (ROW(placed_at, id) < ROW(...))`.
- The sort must be a **total order**: the final key is unique (`id`), so no two rows share a full key and the cursor identifies exactly one position.
- Observed work for a cursor taken from row 100,000 (`('2024-05-18 21:22:00+00', 100001)`, the same position as `OFFSET 100000`): `actual rows=5` at the scan node, with an `Index Cond` on the row comparison, versus 100,005 for the offset form. The two queries returned the same five ids (100000 down to 99996). Cost does not grow with depth.
- Stability under writes, same experiment as Section 7: after inserting a newer row, the cursor query for the next page still returns `199997, 199996, 199995`. No duplicates, no skips, because the position is defined by *values*, not by counting.

I also checked correctness at scale: walking all 140,000 `paid` orders in 140 keyset pages of 1,000 (cursor `(total, id)`, descending) produced **exactly** the same sequence as one `ORDER BY total DESC, id DESC`.

### 8.1 The rules that make it correct

1. **The cursor must contain every `ORDER BY` key**, including the unique tiebreaker.
2. **Direction must be the same for every key** for the row-value form to work. `(a, b) < (x, y)` assumes both descending (or both ascending with `>`).
3. **Mixed directions** (`a DESC, b ASC`): row comparison cannot express it; write the explicit form:
   ```sql
   WHERE customer_id = 7
     AND (placed_at < $1 OR (placed_at = $1 AND id > $2))
   ORDER BY placed_at DESC, id ASC
   ```
   Verified to return correct rows; in my test the planner applied the `OR` as a *filter* on the index scan instead of an index condition, so it can examine more entries than the row-value form. Alternatives: make the directions agree (sort by `id DESC` too), or for numeric keys sort by the negated value.
4. **Nullable sort keys** need explicit handling, because `NULL < x` is UNKNOWN. For `ORDER BY manager_id NULLS LAST, id` with page size 2 on `employees`: page 1 is `(2,1), (3,1)`. With cursor `(manager_id = 1, id = 3)`:
   ```sql
   WHERE (manager_id > 1 OR (manager_id = 1 AND id > 3) OR manager_id IS NULL)
   ORDER BY manager_id NULLS LAST, id LIMIT 2;     -- (5,4), (1,NULL)
   ```
   If the cursor itself is in the NULL group: `WHERE manager_id IS NULL AND id > $cursor_id`. Or avoid nullable sort keys in paged feeds (`NOT NULL DEFAULT` or `COALESCE` in an expression index).
5. **The filters must not change between pages**, or the cursor refers to a position in a different list. Include them in the (signed) cursor, or re-validate them.
6. **Serialize cursor values losslessly.** `timestamptz` has microsecond precision; if your JSON drops to milliseconds, `placed_at = $1` stops matching the real row and rows get repeated or skipped. Use the full-precision text form (or an integer epoch in microseconds). The same applies to `float` keys. This is why `numeric` and integer keys are the safer cursor material.
7. **No random page access.** You can go next/previous (previous = flip the comparison and the `ORDER BY`, then reverse the rows in the application). "Jump to page 57" is not supported; this is the price.
8. **Treat the cursor as input from an attacker:** it is user-controlled data. Bind it as parameters (never concatenate), validate types, and consider signing it so users cannot craft arbitrary positions. It is not a security boundary unless you make it one.

### 8.2 Choosing between them

| | OFFSET | Keyset |
|---|---|---|
| Jump to page N | yes | no |
| Cost for deep pages | grows with N | roughly constant with a matching index |
| Stable under inserts/deletes | no (duplicates/skips) | yes |
| Needs unique tiebreaker | yes (to be deterministic at all) | yes (to define the cursor) |
| "Total pages" display | needs `count(*)` | usually "next/previous" only |
| Implementation effort | trivial | moderate (cursor encoding, mixed directions, NULLs) |

## 9. Related patterns (previews)

- **"Latest row per group"** **[PG]**: `DISTINCT ON` keeps the first row of each group *according to the `ORDER BY`*:
  ```sql
  SELECT DISTINCT ON (country) country, id, created_at
  FROM customers ORDER BY country, created_at DESC;
  -- AR 9999, CO 10000, ES 9997, MX 9998, US 9996  (the newest customer of each country)
  ```
  The `ORDER BY` must start with the `DISTINCT ON` expressions, and the order *within* a group decides which row survives (add a unique tiebreaker!). The portable alternative is `row_number()` (Lesson 19).
- **`ORDER BY ... USING >`** **[PG]**: sort by an operator; `ORDER BY id USING >` is equivalent to `DESC` for integers. Rare; custom types.
- **Sort + `GROUP BY`:** aggregates are Lesson 11; ordering by aggregate results is just an expression over the grouped output.

## 10. Hands-on

Run Meridian v1 for 10.1–10.4 and the Lesson 09 Section 6 script (Meridian v2) for the rest. Reloading the v2 script resets all indexes created below.

**10.1 NULL placement:** run the three `manager_id` queries in 2.3. Add `NULLS LAST` to the first and predict the output before running.

**10.2 Alias vs input name:** run the three `id * -1` queries in 2.1; explain which `id` each `ORDER BY` saw.

**10.3 Collations:** run the collation query and the two `COLLATE` queries in Section 3 against *your* database. Record any difference from the lesson.

**10.4 Ties:** run `SELECT id, total FROM orders ORDER BY total LIMIT 5;` three times (restart `psql` between, and try `SET max_parallel_workers_per_gather = 0;`), and the version with `, id`. Note whether anything changes. Then check the tied group with `GROUP BY total HAVING count(*) > 1`.

**10.5 (lab) Offset cost:** `CREATE INDEX orders_placed_idx ON orders (placed_at DESC, id DESC); ANALYZE orders;` then run both `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` queries from Sections 7 and 8; compare `actual rows` at the scan node.

**10.6 (lab) Instability:** reproduce the `BEGIN` / `INSERT` / page / `ROLLBACK` experiment in Section 7, then run the keyset version of the same experiment.

**10.7 (lab) Index shape:** create `orders_mixed_idx` from Section 5 and observe which of the four `ORDER BY` forms needs an `Incremental Sort`.

## 11. Incorrect examples

```sql
-- 1. Order not stated
SELECT * FROM orders LIMIT 10;                                   -- "first 10"? of what?

-- 2. Ties unresolved + paging
SELECT * FROM orders ORDER BY total DESC LIMIT 20 OFFSET 40;     -- duplicates/skips across pages

-- 3. Sorting numbers stored as text
SELECT * FROM products ORDER BY sku_number;                      -- '10' before '9'

-- 4. Nullable column, default NULL placement
SELECT * FROM shipments ORDER BY shipped_at DESC LIMIT 10;       -- NULLs (unshipped) come first in PG

-- 5. Ordinals in application code
SELECT id, name, total FROM v ORDER BY 3 DESC;                   -- breaks silently when the list changes

-- 6. Alias in an expression
SELECT total * 1.19 AS gross FROM orders ORDER BY gross + 0;     -- ERROR: column "gross" does not exist

-- 7. DISTINCT with a hidden sort key
SELECT DISTINCT country FROM customers ORDER BY created_at;      -- ERROR

-- 8. Interpolated sort input
"SELECT * FROM orders ORDER BY " + request.sort                  -- injection; use an allowlist

-- 9. Keyset without all keys
WHERE placed_at < $1 ORDER BY placed_at DESC, id DESC LIMIT 20   -- rows tied on placed_at are skipped
```

## 12. Common misconceptions

- "A table returns rows in insertion/primary-key order." No. It often looks that way on small, never-updated tables; that is an accident of heap layout.
- "A subquery's `ORDER BY` orders the final result." Not guaranteed.
- "`LIMIT` makes the query cheap." Only if the engine can stop early: with an index that matches the order. Otherwise it sorts everything first (or uses top-N heapsort, which still reads every row).
- "Adding `id` as a tiebreaker is just style." It is what defines a deterministic result, and what makes a keyset cursor identify exactly one row.
- "`OFFSET` is slow because of `ORDER BY`." It is slow because skipped rows must still be produced; a perfect index reduces per-row cost, not the number of rows.
- "Keyset pagination can't do sorting by arbitrary columns." It can, per supported sort option, each with its own index and cursor shape.
- "Sorting is case-insensitive by default." Depends on collation; the default is not.

## 13. Performance and security implications

1. Provide order with an index when the query is hot and the sort is selective with `LIMIT`; accept a `Sort` for cold, small or one-off queries.
2. A `Sort` that spills (`external merge`) signals insufficient `work_mem` for the data size; raising `work_mem` is per-sort-node *and* per-connection, so measure before changing it globally (Module 13).
3. **Cap page sizes** server-side (for example, max 100). An unbounded user-supplied `LIMIT` is a self-inflicted denial of service. Also cap `OFFSET` or move to keyset.
4. **User-controlled sorting must use an allowlist**: map `sort=newest` to a fixed fragment (`ORDER BY placed_at DESC, id DESC`) in code. Column and direction cannot be bound parameters, so concatenation is the only dynamic path and it must be closed.
5. Cursors are untrusted input: bind values; validate types; consider signing.
6. Ordering by a sensitive column (salary, score) can leak information even if the column is not selected: a user who can sort by it can infer relative values. Authorize sort keys like selected columns.
7. Sorting is not free for write-heavy tables: each extra index added to serve an `ORDER BY` costs on every `INSERT`/`UPDATE` (Module 12).

## 14. Connections

- Lesson 03 (NULL as UNKNOWN) → why keyset needs explicit NULL handling. Lesson 05 (logical order) → why aliases stand alone in `ORDER BY`. Lesson 06 (collation) → text order and index validity. Lesson 08 (enum order). Lesson 09 (sargability, row-value predicates, partial indexes).
- Lesson 11 (`GROUP BY`; ordering by aggregates; `count(*)` for page totals), Lesson 18 (`LATERAL` top-N per group), Module 8 (`row_number()`, window `ORDER BY`), Module 12 (index order, `NULLS`, INCLUDE), Module 13 (`EXPLAIN`, `work_mem`), Module 17 (injection), Module 20 (API design: cursors, filter+sort+page contracts).

## 15. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.

**Beginner**
- B1. List employees by department (nulls *last*) and then by salary descending.
- B2. What is the difference between `ORDER BY 2` and `ORDER BY salary`? Give one situation where the ordinal form breaks.
- B3. `SELECT id FROM departments ORDER BY id LIMIT 2 OFFSET 1;`: what are the rows?

**Predict the output**
- P1. `SELECT v FROM (VALUES (3),(NULL),(1)) t(v) ORDER BY v DESC;`
- P2. `SELECT v FROM (VALUES ('b'),('B'),('a'),('A')) t(v) ORDER BY v COLLATE "C";`
- P3. `SELECT name, salary FROM employees ORDER BY salary DESC LIMIT 2 OFFSET 1;`
- P4. `SELECT id * -1 AS id FROM departments ORDER BY id + 0 LIMIT 2;`

**Query correction**
- Q1. `SELECT DISTINCT status FROM orders ORDER BY placed_at DESC;`: explain the error and give two fixes.
- Q2. `SELECT total*2 AS dbl FROM orders ORDER BY dbl - 1 LIMIT 5;`: explain, then fix two ways.
- Q3. A feed returns each customer's orders `ORDER BY placed_at DESC LIMIT 20 OFFSET $1`, and `placed_at` has duplicates (imported batches). Describe the symptom and fix it.

**Intermediate (lab)**
- I1. Show with `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)` how many rows the scan node produces for `OFFSET 0`, `OFFSET 1000` and `OFFSET 100000` (page size 5). Explain the pattern.
- I2. Write keyset page 2 and page 3 for `orders` newest first (`placed_at`, `id`), starting from the first page of 5. Verify they equal the corresponding `OFFSET` pages on a quiet table.
- I3. Return the 3 most recent orders **per customer** for customers 1–3. Explain why `DISTINCT ON` alone cannot do it (it keeps one row per group) and what you would use instead. *The full implementations arrive with `LATERAL` (Lesson 18) and window functions (Lesson 19); the goal here is to state the limitation. A `LIMIT` per group using today's tools is possible but awkward: try it for one customer and say why it does not scale to many.*

**Schema/design**
- S1. Design the index and query for "a customer's order history, newest first, optionally filtered by status, keyset-paginated". Is one index enough for both the filtered and unfiltered variants? Discuss a partial or composite choice and write costs (writes, size).

**Performance diagnosis**
- D1. An admin screen's "page 5000" request is slow while "page 1" is fast, on a table with the right index. Explain precisely using `offset + limit`, propose a fix that keeps the page UX where it matters, and say what you would measure.

**Advanced**
- A1. Implement keyset pagination in any language for `ORDER BY total DESC, id DESC` with encode/decode of an opaque, signed cursor. List what must be validated and what happens when the client tampers with the cursor.
- A2. Support `sort=total_desc | newest | oldest` through an allowlist, each with a unique tiebreaker and a matching index. Provide the SQL fragments and the cursor shape for each, and explain why the cursor from one sort must be rejected under another.

**Expert**
- E1. `ORDER BY shipped_at DESC NULLS LAST, id DESC` over a table where `shipped_at IS NULL` for 40% of rows. Write the keyset predicate for the *non-null* region and the *null* region, describe the cursor values at the boundary between them, and say what happens if rows get shipped (change from NULL to non-NULL) while a user is paging.

**Debugging challenge.** Find five problems:

```sql
-- app: sql = "... ORDER BY " + params.sort + " " + params.dir + " LIMIT " + params.limit + " OFFSET " + params.offset
SELECT o.id, o.total * 100 AS total, o.placed_at::date AS placed_at
FROM orders o
WHERE o.status = 'paid'
ORDER BY total DESC, placed_at DESC
LIMIT 50 OFFSET 40000;
```

## 16. Interview preparation

**Q1. "What order do rows come back in without `ORDER BY`?"** Unspecified: whatever the chosen plan produces (heap order, index order, parallel workers, join method), and it can change after updates, vacuum, plan changes or on a replica. *Evaluates:* relational fundamentals.

**Q2. "Why add the primary key to an `ORDER BY`?"** To make the order total so ties are resolved deterministically; required for stable paging and for keyset cursors. *Evaluates:* determinism awareness.

**Q3. "Offset vs keyset pagination: when would you use each?"** Offset for small/static lists with page jumping; keyset for large or changing feeds, because cost stays flat and inserts/deletes do not cause duplicates/skips; trade-off is no random access and cursor complexity. *Evaluates:* trade-off reasoning.

**Q4. "Write the keyset query for the next page of `ORDER BY created_at DESC, id DESC`."** `WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT n`, with an index on `(created_at DESC, id DESC)` (or the same index scanned backward for ascending). *Evaluates:* concrete skill.

**Q5. "Where do NULLs sort in PostgreSQL?"** As larger than any value: last for `ASC`, first for `DESC`; override with `NULLS FIRST/LAST`; an index must declare the same placement to supply the order. *Evaluates:* PG specifics.

**Q6. "How do you let users choose the sort column safely?"** Allowlist of keys mapped to fixed SQL fragments with a tiebreaker; never concatenate; bound page size; authorize sortable columns. *Evaluates:* security + API design.

**Q7. "Why can `ORDER BY x LIMIT 10` still be slow?"** Without an index matching the order the engine must read and rank every row (top-N heapsort still scans everything); with a filter, the index must start with the filter columns. *Evaluates:* plan reasoning.

## 17. Practical challenge

Build a **paged feed of `paid` orders, highest `total` first**, 5 rows per page, on Meridian v2.

1. Write page 1 and the query that returns the next page from a cursor.
2. Show that your page 2 and page 3 equal the corresponding `OFFSET` pages.
3. Propose **one** index that serves the filter, the order and the cursor, and state what you would check in the plan.
4. Explain exactly what goes wrong if the tiebreaker is omitted, using this data (four paid orders have `total = 499.99`; three more share `499.97` across the page boundary).
5. Define the cursor: which values, which types, and how you would serialize `total`.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
-- page 1
SELECT id, total FROM orders
WHERE status = 'paid'
ORDER BY total DESC, id DESC
LIMIT 5;
```
```
   id   | total
--------+--------
 192027 | 499.99
 143027 | 499.99
  94027 | 499.99
  45027 | 499.99
 184081 | 499.97
```
```sql
-- next page, cursor = (total, id) of the last row seen
SELECT id, total FROM orders
WHERE status = 'paid' AND (total, id) < (499.97, 184081)
ORDER BY total DESC, id DESC
LIMIT 5;
```
Page 2 (cursor `(499.97, 184081)`): `135081, 86081, 37081` (all 499.97), then `180108, 131108` (499.96).
Page 3 (cursor `(499.96, 131108)`): `82108, 33108` (499.96), then `172162, 123162, 74162` (499.94).

Both are identical to `... LIMIT 5 OFFSET 5` and `... LIMIT 5 OFFSET 10` on the unchanged table (checked). I also walked all 140,000 paid orders in 140 keyset pages of 1,000 and compared with a single sorted query: identical.

**Index:** `CREATE INDEX orders_paid_total_idx ON orders (total DESC, id DESC) WHERE status = 'paid';`
- It is **partial**: only paid rows are stored (70% of the table here), and the planner can match `status = 'paid'` to the index predicate. If the feed is filtered by several statuses, use a full index `(status, total DESC, id DESC)` instead; the partial form fits one hot state.
- **Measured (PostgreSQL 16.15):** the cursor query used `Index Only Scan using orders_paid_total_idx` with `Index Cond: (ROW(total, id) < ROW(499.97, 184081))` and `actual rows=5`. The page-1 query used the same index, and so did the `OFFSET 5` query, whose scan node produced 10 rows to return 5 (at depth the gap grows, as in Section 7). Remember Lesson 09: an index is a *candidate*; your planner may choose differently on other data or settings. Check `EXPLAIN`, never assume.

**Why the tiebreaker is mandatory (real run, 16.15):**
```sql
SELECT id FROM orders WHERE status='paid' ORDER BY total DESC LIMIT 5;             -- 143027, 94027, 192027, 45027, 86081
SELECT id FROM orders WHERE status='paid' ORDER BY total DESC LIMIT 5 OFFSET 5;    -- 184081, 86081, 135081, 131108, 33108
```
`86081` is on both pages; `37081` was never shown in the first ten. Four rows tie at 499.99, three more at 499.97 straddle the page boundary, and each query is free to order ties differently. A cursor of `total` alone would be worse: `total < 499.97` skips the unseen ties at 499.97; `total <= 499.97` repeats the seen ones.

**Cursor:** `(total numeric(10,2), id bigint)` of the last row. Serialize `total` as a **string** ("499.97"), never as a JSON/IEEE float; parse into `numeric` on the server and bind both values as parameters. Sign the cursor (for example an HMAC over the values plus a hash of the active filter and sort) and reject it if the sort or filter differs. Cap the page size.

Caveats worth stating in a design review: no "jump to page"; if a paid order is later refunded and leaves the `paid` set, a client holding its cursor is unaffected (the cursor is a *value position*, not a row reference); a total count needs a separate `count(*)` over the `paid` set, which has its own cost.

</details>

## 18. Key takeaways

- **No `ORDER BY`, no order.** `LIMIT` without it returns *some* rows.
- **Make the order total:** end with a unique key. Ties are returned in any order and can duplicate or drop rows across pages (observed, not theoretical).
- PostgreSQL sorts NULL as largest (`ASC` → last, `DESC` → first); say `NULLS FIRST/LAST` explicitly for nullable keys.
- A bare name in `ORDER BY` binds to the **output** column first; inside expressions only input columns exist; `DISTINCT` needs sort keys in the select list.
- Text order = **collation**; index order follows it. `'10' < '9'` for text.
- An index can supply order (forward or backward) and let `LIMIT` stop early, but direction mix and `NULLS` placement must match; otherwise `Sort` or `Incremental Sort`.
- **OFFSET** costs `offset + limit` rows and is unstable under writes; **keyset** (`(a,b) < (x,y)` with a unique last key) is flat-cost and stable, at the price of no page jumping and a careful cursor (all keys, lossless values, NULL handling, same filters, signed).
- User-controlled sort/limit/offset: allowlists, caps, bound parameters.

## 19. References

- PostgreSQL documentation, Sorting Rows (`ORDER BY`): <https://www.postgresql.org/docs/current/queries-order.html>
- `LIMIT` and `OFFSET`: <https://www.postgresql.org/docs/current/queries-limit.html>
- `SELECT` (`FETCH FIRST ... WITH TIES`, `DISTINCT ON`, `NULLS FIRST/LAST`): <https://www.postgresql.org/docs/current/sql-select.html>
- Indexes and `ORDER BY`: <https://www.postgresql.org/docs/current/indexes-ordering.html>
- Row-wise comparison: <https://www.postgresql.org/docs/current/functions-comparisons.html#ROW-WISE-COMPARISON>
- Collation support and the risk of locale changes: <https://www.postgresql.org/docs/current/collation.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
- Resource consumption (`work_mem`): <https://www.postgresql.org/docs/current/runtime-config-resource.html>
