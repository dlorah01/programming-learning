---
layout: default
title: "Lesson 12 — Conditional Aggregation, FILTER, GROUPING SETS, ROLLUP, CUBE and Statistical Aggregates"
---

# Lesson 12 — Conditional Aggregation, `FILTER`, `GROUPING SETS`, `ROLLUP`, `CUBE` and Statistical Aggregates

**Module 5 — Aggregations and Grouping** · Lesson 2 of 2
**Prerequisites:** Lesson [11](11_aggregates_group_by_having.md) (aggregates, `GROUP BY`, grain, NULL behavior), [05](05_select_expressions_functions.md) (`CASE`, `NULLIF`), [10](10_sorting_and_pagination.md) (ordering). Lab sections use Meridian v2 (Lesson 09, Section 6); Meridian v1 for the small examples.
**Next:** Lesson 13 — Join Fundamentals (see [roadmap](00_roadmap.md)).

**Scope:** computing several measures in **one pass** (conditional aggregation with `CASE` and `FILTER`), pivot-style reports, safe ratios, multi-level reports (`GROUPING SETS`, `ROLLUP`, `CUBE`, `GROUPING()`), and the statistical and ordered-set aggregates (`stddev`, `corr`, `percentile_cont`, `mode`). Window functions are Module 8; materialized summaries Module 11; plans in depth Module 13.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`EXPLAIN (COSTS OFF)`: node shapes only, no timings or costs). Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed.

---

## 0. Retrieval warm-up

1. What does `count(x)` return when every `x` is NULL? What does `sum(x)` return? (Lesson 11)
2. In which clause may an aggregate appear: `WHERE`, `HAVING`, or both? Why? (Lesson 11)
3. What happens to a customer-level `sum` after joining to orders, and what is the fix? (Lesson 11)
4. What does `NULLIF(a, 0)` return, and why is it useful in a denominator? (Lesson 05)

## 1. Intuition

Two reporting needs show up constantly:

- **Many measures per group, in one pass.** "Per country: orders, paid orders, cancelled share, revenue from paid and shipped orders." You *could* run five queries, one per measure. Better: **one scan**, with each aggregate looking at only the rows it cares about. That is **conditional aggregation**.
- **Many levels of grouping, in one result.** "Per country *and* status, per country, per status, and a grand total." You could `UNION ALL` four queries. Better: one query that declares the **grouping sets**, so the engine computes them from one pass over the data.

Both are about asking *one* question that has several answers, rather than several questions that each re-read the same rows. Statistical aggregates then describe the distribution *within* the groups you built.

## 2. Conditional aggregation

### 2.1 `FILTER` **[Standard]** (PostgreSQL 9.4+)

```sql
aggregate_function(args) FILTER (WHERE condition)
```

The aggregate sees only the rows of the group for which the condition is TRUE (FALSE and UNKNOWN are skipped, as in `WHERE`).

```sql
SELECT c.country,
       count(*)                                          AS orders,
       count(*) FILTER (WHERE o.status = 'paid')         AS paid,
       sum(o.total) FILTER (WHERE o.status = 'cancelled') AS cancelled_total
FROM customers c JOIN orders o ON o.customer_id = c.id
GROUP BY c.country ORDER BY 1;
--  AR | 40000 | 28000 | 510490.00
--  CO | 40000 | 28000 | 509120.00
--  ES | 40000 | 28000 | 509310.00
--  MX | 40000 | 28000 | 509900.00
--  US | 40000 | 28000 | 510200.00
```

### 2.2 The portable `CASE` form

Before `FILTER` (and in products without it) the same thing is written with `CASE` inside the aggregate; it relies on "aggregates ignore NULL" (Lesson 11):

```sql
count(CASE WHEN o.status = 'paid' THEN 1 END)                       -- no ELSE: non-matching rows become NULL, ignored
sum(CASE WHEN o.status = 'cancelled' THEN o.total ELSE 0 END)       -- ELSE 0: sum adds zeros, fine
```

Both produced the same numbers as `FILTER` above (verified: `paid_case = 28000`, `cancelled_total_case = 510490.00` for AR, and so on).

**The classic bug: `count(CASE ... ELSE 0 END)`.** `count` counts non-NULL values, and `0` is not NULL:

```sql
SELECT count(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS wrong,
       count(*) FILTER (WHERE status = 'paid')           AS right FROM orders;
--   wrong 200000 | right 140000
```

Rules: **`count(CASE ... THEN x END)` (no `ELSE`), or `sum(CASE ... THEN 1 ELSE 0 END)`, or `FILTER`.** Prefer `FILTER`: it states intent and cannot be broken by an `ELSE`.

### 2.3 Differences that matter

| | `FILTER` | `CASE` inside aggregate |
|---|---|---|
| Works with `DISTINCT`, `ORDER BY`, ordered-set aggregates | yes: `count(DISTINCT customer_id) FILTER (WHERE status='cancelled')` (10000 in the lab), `string_agg(name, ',' ORDER BY id) FILTER (WHERE salary > 100000)` | awkward |
| Empty result for the condition | NULL for `sum`, 0 for `count` | depends on `ELSE` (`ELSE 0` makes `sum` return 0, not NULL) |
| Portability | standard; PG, SQLite, others; not every vendor | works everywhere |
| Readability | high | medium |

Empty conditions follow Lesson 11: `sum(total) FILTER (WHERE status = 'nope')` is NULL, `count(*) FILTER (WHERE ...)` is 0. Verified. If the report needs a zero, `coalesce(sum(...) FILTER (...), 0)`.

### 2.4 Pivot-style reports

A "pivot" turns row values (statuses) into columns, with one conditional aggregate per output column:

```sql
SELECT date_trunc('month', placed_at)::date AS month,
       count(*) FILTER (WHERE status = 'paid')      AS paid,
       count(*) FILTER (WHERE status = 'shipped')   AS shipped,
       count(*) FILTER (WHERE status = 'pending')   AS pending,
       count(*) FILTER (WHERE status = 'cancelled') AS cancelled
FROM orders GROUP BY 1 ORDER BY 1;
--  2024-01-01 | 15623 | 4464 | 1116 | 1116
--  2024-02-01 | 14616 | 4176 | 1044 | 1044
--  2024-03-01 | 15624 | 4464 | 1116 | 1116   ...
```

Limits of the pattern: **the column list is fixed in the SQL text.** A new status needs a new line; SQL cannot create columns from data at run time (dynamic pivots need generated SQL, an allowlist, or the `crosstab` function from the `tablefunc` extension **[PG]**, or you pivot in the application/BI layer). Prefer the "long" form (one row per month/status) as the stored result and pivot only for presentation.

### 2.5 Ratios and percentages

```sql
SELECT round(100.0 * count(*) FILTER (WHERE status = 'cancelled') / count(*), 2) AS cancel_pct FROM orders;   -- 5.00
```

- `100.0 *` first forces `numeric` arithmetic (an integer ratio would truncate to 0; Lesson 06).
- Protect the denominator: `... / nullif(count(*), 0)` returns NULL instead of a "division by zero" error when a group has no rows (Lesson 05). In grouped queries an empty group does not exist, but in `FILTER` denominators (`count(*) FILTER (...)`) zero is common.
- A *ratio of aggregates* is not the average of per-row ratios: say which you mean (Lesson 11, "average of averages").

## 3. Multi-level grouping: `GROUPING SETS`, `ROLLUP`, `CUBE` **[Standard]**, **[PG 9.5+]**

### 3.1 `GROUPING SETS`

`GROUP BY GROUPING SETS (s1, s2, ...)` computes the aggregates for each listed set of grouping columns and **concatenates** the results into one result. Columns not in a set appear as NULL in that set's rows. `()` is the empty set: the grand total.

```sql
SELECT country, status, count(*)
FROM customers c JOIN orders o ON o.customer_id = c.id
WHERE country IN ('CO','US') AND status IN ('pending','cancelled')
GROUP BY GROUPING SETS ((country, status), (country), (status), ())
ORDER BY country NULLS LAST, status NULLS LAST;
```
```
 country |  status   | count
---------+-----------+-------
 CO      | cancelled |  2000
 CO      | pending   |  2000
 CO      | (NULL)    |  4000      <- country subtotal
 US      | cancelled |  2000
 US      | pending   |  2000
 US      | (NULL)    |  4000
 (NULL)  | cancelled |  4000      <- status subtotal
 (NULL)  | pending   |  4000
 (NULL)  | (NULL)    |  8000      <- grand total
```

Nine rows from one query, equivalent to a `UNION ALL` of four `GROUP BY` queries, but the engine can compute them from a single pass.

### 3.2 `ROLLUP` and `CUBE`: shorthand

| Clause | Expands to | Sets for `(a, b)` |
|---|---|---|
| `ROLLUP (a, b)` | hierarchical prefixes | `(a,b)`, `(a)`, `()` |
| `CUBE (a, b)` | every subset | `(a,b)`, `(a)`, `(b)`, `()` |
| `ROLLUP (a, b, c)` | prefixes: n + 1 sets | `(a,b,c)`, `(a,b)`, `(a)`, `()` |
| `CUBE (a, b, c)` | all subsets: 2ⁿ sets | 8 sets |

Use `ROLLUP` for **hierarchies** (country → region → city; year → month → day), where subtotals at the higher levels are meaningful and "city subtotal across all countries" is not. Use `CUBE` for **cross-tabs** where every combination is wanted. Verified on the lab: `CUBE (status, customer_id % 3, customer_id % 5)` yields **120** rows (60 + 12 + 20 + 15 + 4 + 3 + 5 + 1), while `ROLLUP` over the same three keys yields **77** (60 + 12 + 4 + 1). The set count grows as 2ⁿ for `CUBE`: three keys are fine, ten keys is 1,024 groupings.

On the country/status example above, `ROLLUP (country, status)` returned seven rows (no "status across all countries" rows), while `CUBE (country, status)` returned the same nine rows as the explicit `GROUPING SETS`.

You can mix and compose: `GROUP BY country, ROLLUP (status)` always groups by `country`, with a status rollup inside it (verified: six rows for CO and US: three each, no grand total). Composition multiplies sets: `ROLLUP (a), ROLLUP (a, b)` creates the cross-product of the sets, often with duplicates; **`GROUP BY DISTINCT`** **[PG 14+]** removes the duplicate sets (verified on the lab: `ROLLUP (status), ROLLUP (status, customer_id % 2)` gave **29** rows, with `DISTINCT` **13**).

### 3.3 The ambiguity: a NULL in the result is a subtotal **or** a NULL in the data

In `GROUPING SETS` output a NULL in a grouping column can mean "this column is not part of this set" (a subtotal row) or "the data has a NULL here". Use **`GROUPING()`**:

```sql
SELECT department_id, count(*), grouping(department_id) AS g
FROM employees GROUP BY ROLLUP (department_id) ORDER BY g, department_id NULLS LAST;
--  1      | 3 | 0
--  2      | 2 | 0
--  (NULL) | 1 | 0      <- Jordan: real NULL department (g = 0)
--  (NULL) | 6 | 1      <- the grand total (g = 1)
```

`grouping(col)` returns **1** if the column is *aggregated away* (not in this row's grouping set), else 0. With several arguments it returns a **bitmask**: `grouping(country, status)` is 0 for the full detail, 1 for "status aggregated away", 2 for "country aggregated away", 3 for the grand total (verified on `CUBE (country, status)` for `CO`). Arguments must be grouping expressions of the query level (otherwise `ERROR: arguments to GROUPING must be grouping expressions of the associated query level`).

Use it to **label** subtotals and to **sort** them:

```sql
SELECT CASE WHEN grouping(country) = 1 THEN 'ALL' ELSE country END AS country,
       CASE WHEN grouping(status)  = 1 THEN 'ALL' ELSE status  END AS status,
       count(*)
FROM customers c JOIN orders o ON o.customer_id = c.id
WHERE country IN ('CO','US') AND status IN ('pending','cancelled')
GROUP BY ROLLUP (country, status)
ORDER BY grouping(country), grouping(status), 1, 2;
--  CO cancelled 2000 | CO pending 2000 | US cancelled 2000 | US pending 2000
--  CO ALL 4000 | US ALL 4000 | ALL ALL 8000
```

You can also filter on it: `GROUP BY ROLLUP (country) HAVING grouping(country) = 1` returns only the grand-total row (10,000 customers). Do **not** use `coalesce(country, 'ALL')` to label subtotals: it also relabels real NULLs.

### 3.4 Behavior on empty input

```sql
SELECT country, count(*) FROM customers WHERE false GROUP BY ROLLUP (country);                 -- 1 row:  (NULL) | 0
SELECT country, count(*) FROM customers WHERE false GROUP BY GROUPING SETS ((country), ());    -- 1 row:  (NULL) | 0
SELECT country, count(*) FROM customers WHERE false GROUP BY GROUPING SETS ((country));        -- 0 rows
```

The empty grouping set `()` behaves like an aggregate without `GROUP BY` (Lesson 11): it always produces one row, even from empty input. Any set without `()` over empty input produces none.

### 3.5 Rules and caveats

- Every non-aggregate expression in the select list must be a grouping expression or functionally dependent on one (Lesson 11); an ungrouped `c.name` fails even under `ROLLUP`.
- The result has **no guaranteed order**; add `ORDER BY` (with `grouping(...)` as the first key to put detail before subtotals).
- Subtotals of **averages, distinct counts and percentiles are not sums of the detail rows**; they are recomputed over the larger group (an average of averages is wrong; the engine does the right thing here, but a spreadsheet re-summing the output would not).
- Other systems differ: MySQL uses `GROUP BY a, b WITH ROLLUP` and lacks `CUBE`/`GROUPING SETS`; SQL Server and Oracle support the standard forms with differences (Module 21).

### 3.6 Execution **[PG]**

Verified plan shapes on 16.15:

```
GROUP BY ROLLUP (status, customer_id % 3)       MixedAggregate
                                                   Hash Key: status, (customer_id % 3)
                                                   Hash Key: status
                                                   Group Key: ()
                                                   -> Seq Scan on orders
GROUP BY CUBE (country, status) over a join     MixedAggregate
                                                   Hash Key: c.country, o.status
                                                   Hash Key: c.country
                                                   Hash Key: o.status
                                                   Group Key: ()
                                                   -> Hash Join -> (Seq Scan orders, Hash -> Seq Scan customers)
```

**One scan (and one join)** feeds all the grouping sets, which a `UNION ALL` of four queries would repeat. Depending on data size, `work_mem` and available ordering, PostgreSQL may use hash grouping, sorted grouping, or a mix; do not assume the shape above on your data (Module 13).

## 4. Statistical and ordered-set aggregates

### 4.1 Descriptive statistics

On Meridian v2 `orders.total`:

```sql
SELECT round(avg(total), 4) AS avg, round(stddev_samp(total), 4) AS sd_samp, round(stddev_pop(total), 4) AS sd_pop,
       round(var_samp(total), 2) AS var_samp, min(total), max(total) FROM orders;
--  254.9616 | 141.4691 | 141.4687 | 20013.50 | 10.00 | 499.99
```

- `stddev` = `stddev_samp` (sample, divides by n − 1); `stddev_pop` divides by n. The same for `variance`/`var_samp`/`var_pop`. **Choose deliberately**: "the data *is* the whole population" (pop) vs "the data is a sample of something larger" (samp). Differences vanish with large n (here 141.4691 vs 141.4687) but are large on tiny groups.
- Edge cases verified: for a **single row**, `stddev_samp` and `var_samp` are NULL (division by n − 1 = 0) while `stddev_pop`/`var_pop` are 0; over **empty** input both are NULL.
- Types: `stddev(numeric)` is `numeric`; `stddev(double precision)` is `double precision`.

### 4.2 Ordered-set aggregates: `WITHIN GROUP` **[Standard]**, **[PG 9.4+]**

Aggregates whose result depends on the **sorted order** of the input use `WITHIN GROUP (ORDER BY ...)`:

| Function | Meaning |
|---|---|
| `percentile_cont(p)` | **continuous** percentile: interpolates between neighbors |
| `percentile_disc(p)` | **discrete** percentile: an actual value from the data |
| `mode()` | most frequent value |
| `percentile_cont(ARRAY[...])` | several percentiles at once |

```sql
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY total) AS med_cont,
       percentile_disc(0.5) WITHIN GROUP (ORDER BY total) AS med_disc,
       mode()               WITHIN GROUP (ORDER BY total) AS mode
FROM orders;
--  254.96 | 254.96 | 10.01
SELECT percentile_cont(ARRAY[0.25, 0.5, 0.75]) WITHIN GROUP (ORDER BY total) FROM orders;
--  {132.4475,254.96,377.48}
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY v), percentile_disc(0.5) WITHIN GROUP (ORDER BY v)
FROM (VALUES (1),(2),(3),(4)) t(v);                                  --  2.5  |  2
```

Notes:

- **No built-in `median()`**; the median is `percentile_cont(0.5)` (or `_disc` if the result must be an existing value).
- **Types:** `percentile_cont` returns **`double precision`** (so over a `numeric` column you may see float artifacts such as `450.8500000000001` for the 90th percentile of cancelled orders, verified); `percentile_disc` returns the input's type (`numeric` here). Cast and round for display: `round(...::numeric, 2)`.
- NULL inputs are ignored (`(1, NULL, 3, 100)` has median 3). Ordered-set aggregates sort their input, so they are **memory- and sort-heavy** on large groups, and they do not combine across sub-groups the way `sum`/`count` do.
- The mean is dominated by outliers; the median/percentiles describe the typical value and the tail. Report both for skewed data (latency, order values).

### 4.3 Correlation and regression (two-variable aggregates)

`corr(y, x)`, `covar_pop`/`covar_samp`, `regr_slope(y, x)`, `regr_intercept(y, x)`, `regr_count`, `regr_r2`. Rows where either argument is NULL are ignored.

```sql
SELECT round(corr(total, id)::numeric, 4)          AS corr_total_id,     -- 0.0062  (essentially none)
       round(corr(id, id * 2)::numeric, 4)         AS corr_perfect,      -- 1.0000
       round(regr_slope(id * 2, id)::numeric, 4)   AS slope,             -- 2.0000
       round(regr_intercept(id * 2 + 1, id)::numeric, 4) AS intercept,   -- 1.0000
       regr_count(total, id)                       AS n                  -- 200000
FROM orders;
```

Careful: `corr` is **NULL when one variable is constant** (`corr(x, 5)` verified NULL; zero variance), and **correlation is not causation**, nor does it detect non-linear relationships. These aggregates give you quick data-profiling signals; serious statistics belongs in a statistics tool.

## 5. Hands-on

Meridian v1 for 5.1–5.3; v2 for the rest.

**5.1 `CASE` vs `FILTER`:** compute paid/pending counts by country three ways (`FILTER`, `count(CASE ... END)`, `sum(CASE ... 1 ELSE 0 END)`); then break it with `count(CASE ... ELSE 0 END)` and explain the number.

**5.2 `ROLLUP` and `GROUPING()`:** run Section 3.3's `department_id` query; add `coalesce(department_id::text, 'ALL')` and observe the mislabel of Jordan's real NULL.

**5.3 Empty input:** run the three empty-input queries in Section 3.4.

**5.4 (lab) Sets:** run the 9-row `GROUPING SETS` query, then replace it with `ROLLUP` and `CUBE`; count rows for each; predict before running.

**5.5 (lab) One scan:** `EXPLAIN (COSTS OFF)` the `CUBE` query and a `UNION ALL` of the four equivalent queries; compare the number of scans of `orders`.

**5.6 (lab) Statistics:** compute the quartiles of `total` per status; compare `percentile_cont` and `percentile_disc`; explain the float artifact.

**5.7 (lab) Edge cases:** run `stddev_samp`/`stddev_pop` on a single-row set and an empty set; run `corr` on a constant column.

## 6. Incorrect examples

```sql
-- 1. ELSE 0 inside count
count(CASE WHEN status = 'paid' THEN 1 ELSE 0 END)           -- counts every row

-- 2. FILTER without WHERE
count(*) FILTER (status = 'paid')                            -- syntax error: needs FILTER (WHERE ...)

-- 3. Labeling subtotals with coalesce
SELECT coalesce(country, 'ALL') ... GROUP BY ROLLUP (country)   -- also relabels real NULL countries

-- 4. Ungrouped column under ROLLUP
SELECT country, status, c.name ... GROUP BY ROLLUP (country, status)   -- ERROR

-- 5. Integer percentage
SELECT 100 * count(*) FILTER (WHERE ...) / count(*)          -- integer division: bigint / bigint truncates (use 100.0 or ::numeric)

-- 6. Unprotected denominator
SELECT sum(a) FILTER (WHERE ...) / count(*) FILTER (WHERE ...)   -- division by zero error; use nullif(..., 0)

-- 7. Median as avg
SELECT avg(total) AS median_total ...                        -- wrong statistic

-- 8. Mixing CUBE with many keys
GROUP BY CUBE (a, b, c, d, e, f, g, h, i, j)                 -- 1,024 grouping sets

-- 9. Re-summing a ROLLUP output that contains averages or distinct counts
-- 10. Dynamic pivot expected from SQL: columns are fixed at parse time
```

## 7. Common misconceptions

- "`FILTER` is just syntactic sugar for `CASE`." Mostly equivalent for simple aggregates, but it works cleanly with `DISTINCT`, `ORDER BY` and ordered-set aggregates, and it avoids the `ELSE` trap.
- "A NULL in a `ROLLUP` result is a subtotal." Not necessarily: use `GROUPING()`.
- "`ROLLUP` is just a faster `UNION ALL`." It is also *different*: set composition, duplicates and empty-input behavior follow their own rules.
- "`CUBE` is always what I want for a cross-tab." It computes 2ⁿ sets; for hierarchies most are meaningless.
- "`stddev` is the population standard deviation." It is the **sample** one.
- "Median is `avg`." No; use `percentile_cont(0.5)`.
- "SQL can pivot dynamically." Output columns are fixed in the text of the query.

## 8. Performance and security implications

1. A single pass with several `FILTER` aggregates is typically cheaper than several queries that each scan; **conditions on the same rows should share one scan**, and `WHERE` should still remove rows *no* aggregate needs (a `WHERE status IN (...)` that covers all `FILTER`s).
2. `GROUPING SETS`/`ROLLUP`/`CUBE` cost grows with the number of sets and the cardinality of the keys; each set is a separate aggregation state in memory (spilling past `work_mem`, Lesson 11).
3. Ordered-set and `DISTINCT` aggregates sort their input; avoid them in hot paths over huge groups; consider pre-aggregation or summary tables (Module 11).
4. **Disclosure:** subtotal and cross-tab rows make small cells visible (a cell with one person). Combine with minimum group sizes (`HAVING count(*) >= 5`), and remember that **a subtotal plus its parts lets a reader subtract**: suppressing one small cell is not enough if its row total is published (differencing attack). Apply row-level security *before* aggregation (Module 17).
5. Dynamic pivot/grouping choices from user input must be allowlisted fragments (Lesson 10), never interpolated names.

## 9. Connections

- Lesson 11 (grain, NULL rules, `HAVING`), Lesson 05 (`CASE`, `NULLIF`), Lesson 06 (numeric vs float: percentile artifacts), Lesson 10 (ordering subtotals).
- Lesson 13–14 (joins and fan-out: conditional aggregates over joined data inherit the join's grain), Module 8 (window versions of the same measures that keep the detail rows), Module 11 (materialized rollups), Module 13 (`MixedAggregate`, memory), Module 17 (small cells), Module 21 (dialect differences), Lessons 61–64 (analytical patterns built on these aggregates).

## 10. Exercises

Attempt first; nothing is marked complete until you submit. Lab exercises assume Meridian v2.

**Beginner**
- B1. On Meridian v1, count employees with and without a department using one query and `FILTER`.
- B2. Write the `CASE` equivalent of `count(*) FILTER (WHERE salary >= 100000)`.
- B3. What is the difference between `ROLLUP (a, b)` and `CUBE (a, b)`? List the grouping sets of each.

**Predict the output**
- P1. `SELECT count(*) FILTER (WHERE salary > 100000), sum(salary) FILTER (WHERE salary > 1000000), count(department_id) FILTER (WHERE manager_id IS NULL) FROM employees;`
- P2. `SELECT department_id, count(*), grouping(department_id) FROM employees GROUP BY ROLLUP (department_id) ORDER BY 3, 1 NULLS LAST;`
- P3. `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY v), percentile_disc(0.25) WITHIN GROUP (ORDER BY v) FROM (VALUES (10),(20),(30),(40),(50)) t(v);`
- P4. `SELECT stddev_pop(v), stddev_samp(v) FROM (VALUES (4),(4),(4)) t(v);`

**Query correction**
- Q1. `SELECT count(CASE WHEN salary > 100000 THEN 1 ELSE 0 END) FROM employees;` reports 6. Explain and fix two ways.
- Q2. `SELECT coalesce(department_id::text, 'TOTAL'), count(*) FROM employees GROUP BY ROLLUP (department_id);` mislabels a row. Which, and how do you fix it?
- Q3. `SELECT avg(total) AS median FROM orders;` Replace it with a correct median and explain the result type.

**Intermediate (lab)**
- I1. One query returning, per country: customers, buyers (distinct customers with at least one order), orders, paid share (%) and average order total of shipped orders only.
- I2. A month × status pivot for April–June 2024 with a final "ALL months" row (`ROLLUP`). Label the total row with `GROUPING()`.
- I3. Per status: the median, the 90th percentile and the standard deviation of `total`; explain which statistic you would put on a dashboard for "typical order value" and why.

**Schema/design**
- S1. A dashboard needs the same 12 conditional counts for 40 different time buckets, refreshed every minute from a large table. Compare "one query with 12 `FILTER`s per bucket", "a summary table maintained incrementally" and "materialized view". Discuss staleness, correctness (late-arriving rows, cancellations) and what you would measure. Do not claim speedups you have not measured.

**Performance diagnosis**
- D1. A report using `CUBE` over eight dimensions suddenly takes minutes after a new dimension was added. Explain the growth, how to find the number of sets, and three redesigns (`GROUPING SETS` with only needed sets, hierarchy via `ROLLUP`, pre-aggregated data).

**Advanced**
- A1. Produce, in a single query, country-level totals, status-level totals, country×status detail and a grand total for September 2024 using `GROUPING SETS`, with readable labels and detail-before-subtotal ordering. Then reproduce it with `UNION ALL` and compare plan shapes.
- A2. Demonstrate with data why re-summing a `ROLLUP` output of *averages* is wrong, and show the correct way to carry `(sum, count)` pairs.

**Expert**
- E1. A published monthly table shows cell counts per (region, diagnosis) with cells under 5 suppressed, but also shows each region's total and each diagnosis's total. Explain how a reader can recover a suppressed cell, and design a safe publication rule (for example complementary suppression or noise) naming the trade-offs; state which of these are SQL features and which are policy.

**Debugging challenge.** Find five problems:

```sql
-- "Share of cancelled orders and median order value per country and month, with country subtotals"
SELECT coalesce(country, 'ALL') AS country,
       date_trunc('month', placed_at) AS month,
       100 * count(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) / count(*) AS cancel_pct,
       avg(total) AS median_total
FROM customers c JOIN orders o ON o.customer_id = c.id
GROUP BY ROLLUP (country, date_trunc('month', placed_at));
```

## 11. Interview preparation

**Q1. "How do you compute several conditional counts in one query?"** Conditional aggregation: `count(*) FILTER (WHERE ...)` or `sum(CASE WHEN ... THEN 1 ELSE 0 END)` or `count(CASE WHEN ... THEN x END)`, all in one scan. *Evaluates:* aggregate semantics.

**Q2. "What's wrong with `count(CASE WHEN x THEN 1 ELSE 0 END)`?"** `count` counts non-NULL, and 0 is non-NULL, so it counts every row. Drop the `ELSE`, use `sum`, or use `FILTER`. *Evaluates:* NULL semantics.

**Q3. "`GROUPING SETS`, `ROLLUP`, `CUBE`: difference?"** `GROUPING SETS` lists the sets explicitly; `ROLLUP` is the prefixes (hierarchy subtotals, n + 1 sets); `CUBE` is all subsets (2ⁿ). *Evaluates:* reporting SQL.

**Q4. "How do you tell a subtotal NULL from a data NULL?"** `GROUPING(col)` is 1 when the column is aggregated away; use it for labels and ordering instead of `coalesce`. *Evaluates:* correctness under NULL.

**Q5. "How do you compute a median in PostgreSQL?"** `percentile_cont(0.5) WITHIN GROUP (ORDER BY x)` (interpolated, `double precision`) or `percentile_disc(0.5)` (an actual value); there is no `median()`. *Evaluates:* PG knowledge.

**Q6. "Sample vs population standard deviation?"** `stddev_samp` (n − 1, the default `stddev`) vs `stddev_pop` (n); samp is NULL for a single row. *Evaluates:* statistics literacy.

**Q7. "Can a subtotal report leak data?"** Yes: subtotals plus totals enable differencing of suppressed small cells; apply minimum sizes and complementary suppression, and RLS before aggregation. *Evaluates:* security thinking.

## 12. Practical challenge

For **September 2024** (half-open range, UTC) on Meridian v2, produce one result with one row per country plus a final **ALL** row, with these columns:

`country`, `orders`, `paid`, `shipped`, `cancel_pct` (cancelled share of all orders, 2 decimals), `revenue` (sum of `total` over **paid and shipped** orders only), `p90_paid` (90th percentile of `total` among **paid** orders, 2 decimals).

Requirements: one query, one pass; the grand-total row must be labeled with `GROUPING()`; countries ordered alphabetically with ALL last; and a verification that the country revenues add up to the ALL row.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT CASE WHEN grouping(c.country) = 1 THEN 'ALL' ELSE c.country END AS country,
       count(*)                                                          AS orders,
       count(*) FILTER (WHERE o.status = 'paid')                         AS paid,
       count(*) FILTER (WHERE o.status = 'shipped')                      AS shipped,
       round(100.0 * count(*) FILTER (WHERE o.status = 'cancelled') / count(*), 2) AS cancel_pct,
       sum(o.total) FILTER (WHERE o.status IN ('paid', 'shipped'))       AS revenue,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY o.total)
              FILTER (WHERE o.status = 'paid'))::numeric, 2)             AS p90_paid
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE o.placed_at >= TIMESTAMPTZ '2024-09-01 00:00:00+00'
  AND o.placed_at <  TIMESTAMPTZ '2024-10-01 00:00:00+00'
GROUP BY ROLLUP (c.country)
ORDER BY grouping(c.country), c.country;
```
```
 country | orders | paid  | shipped | cancel_pct |  revenue   | p90_paid
---------+--------+-------+---------+------------+------------+----------
 AR      |   4320 |  3024 |     864 |       5.00 | 1003282.56 |   451.67
 CO      |   4320 |  3024 |     864 |       5.00 | 1003025.76 |   452.10
 ES      |   4320 |  3024 |     864 |       5.00 | 1002816.16 |   451.59
 MX      |   4320 |  3024 |     864 |       5.00 | 1002559.36 |   451.61
 US      |   4320 |  3024 |     864 |       5.00 | 1001940.96 |   451.96
 ALL     |  21600 | 15120 |    4320 |       5.00 | 5013624.80 |   451.85
```
Reasoning:
- **One pass:** a single scan and join feed `ROLLUP (c.country)`, whose plan shape on 16.15 for a similar query is `MixedAggregate (Hash Key: c.country, Group Key: ())`. The `WHERE` on the date range removes rows no aggregate needs; the status conditions live in `FILTER`s because different measures need different statuses.
- **`cancel_pct`** uses `100.0` (numeric arithmetic). The denominator `count(*)` is never zero here; for a version with a filtered denominator, wrap it in `nullif(..., 0)`.
- **`p90_paid`** is `percentile_cont(...) ... FILTER (...)`: ordered-set aggregate plus `FILTER`; it returns `double precision`, so cast to `numeric` before `round`. The **ALL** row's percentile is recomputed over all paid orders (451.85), not an average of the country percentiles.
- **Label and order:** `grouping(c.country)` identifies the grand total; `ORDER BY grouping(c.country), c.country` puts it last. `coalesce(country, 'ALL')` would also work *here* because `customers.country` is `NOT NULL`, but would silently mislabel real NULLs in other data.
- **Verification:** summing the five country `revenue` values (via a grouped subquery without `ROLLUP`) gives **5,013,624.80**, and a direct `SELECT sum(total) FROM orders WHERE status IN ('paid','shipped') AND <same date range>` also gives **5,013,624.80**: equal to the ALL row. Also: 15,120 paid + 4,320 shipped + 5% cancelled (1,080) + 5% pending (1,080) = 21,600 orders. The identical per-country counts are a property of the generated data (Lesson 09's generator is deterministic and uniform), not something to expect from real data.

</details>

## 13. Key takeaways

- **Conditional aggregation** answers many questions in one scan: prefer `aggregate(...) FILTER (WHERE ...)`; the `CASE` forms are `count(CASE ... THEN x END)` or `sum(CASE ... THEN 1 ELSE 0 END)`, never `count(... ELSE 0)`.
- Empty conditions follow the usual rules: `count` → 0, `sum`/`avg` → NULL (coalesce when you need 0); protect denominators with `NULLIF`; use `100.0 *` to avoid integer division.
- Pivot columns are fixed in the query text; keep stored results long, pivot at presentation time.
- **`GROUPING SETS` ⊃ `ROLLUP`, `CUBE`:** n + 1 hierarchical sets vs 2ⁿ subsets; `GROUP BY DISTINCT` (PG 14+) de-duplicates composed sets; one scan feeds all sets (`MixedAggregate`).
- A NULL in grouping output may be a subtotal or real data: use `GROUPING()`; the empty set `()` always yields a row.
- Statistics: `stddev`/`variance` are *sample*; there is no `median`, use `percentile_cont(0.5) WITHIN GROUP (...)` (returns `double precision`); `corr`/`regr_*` ignore NULL pairs and are NULL for constant inputs.
- Subtotals publish more than they seem to: enforce minimum cells and consider differencing.

## 14. References

- PostgreSQL documentation, Aggregate Functions (including `FILTER`, ordered-set and statistics aggregates): <https://www.postgresql.org/docs/current/functions-aggregate.html>
- Aggregate expressions and `FILTER` syntax: <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES>
- `GROUPING SETS`, `CUBE` and `ROLLUP`: <https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUPING-SETS>
- Grouping operations (`GROUPING`): <https://www.postgresql.org/docs/current/functions-aggregate.html#FUNCTIONS-GROUPING-TABLE>
- `SELECT` (`GROUP BY DISTINCT`): <https://www.postgresql.org/docs/current/sql-select.html>
- `tablefunc` (`crosstab`): <https://www.postgresql.org/docs/current/tablefunc.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
