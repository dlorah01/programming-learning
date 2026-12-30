---
layout: default
title: "Lesson 21 — Advanced Analytical Window Patterns"
---

# Lesson 21 — Advanced Analytical Window Patterns

**Module 8 — Window Functions** · Lesson 3 of 3
**Prerequisites:** Lessons [19](19_window_function_basics.md) (ranking, `lag`/`lead`, partitions) and [20](20_window_frames.md) (frames, running totals, `EXCLUDE`); [10](10_sorting_and_pagination.md) (ties), [12](12_filter_grouping_sets_rollup_cube.md) (ordered-set aggregates), [17](17_ctes_materialization.md) (CTEs). Meridian v2.1 loaded.
**Next:** Lesson 22 — Requirements Analysis and Entity-Relationship Modeling (Module 9, see [roadmap](00_roadmap.md)). This lesson closes Module 8.

**Scope:** the recurring analytical problems that window functions solve, each with a method, a verification, and the traps:

1. **Gaps and islands** (consecutive runs, missing ranges, streaks).
2. **Sessionization** (grouping events separated by inactivity).
3. **Medians and percentiles**, and why `OVER` does not work on them.
4. **Carry-forward** of the last non-NULL value.
5. **Running records**, **period-over-period change**, **Pareto (cumulative share)** analysis, **bucketing** with `ntile`.
6. **Distinct counts over time** (no `DISTINCT` in windows).

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15** (`SET max_parallel_workers_per_gather = 0; SET timezone = 'UTC';`). Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed. The Meridian data is **synthetic and very regular** (uniform, deterministic): the techniques are what matter, not the shape of the results (for example, the Pareto result in Section 7 is nowhere near "80/20").

---

## 0. Retrieval warm-up

1. How does `row_number()` differ from `dense_rank()` on tied values? (Lesson 19)
2. What does `lag(x)` return for the first row of a partition? What does `count(x) OVER (ORDER BY ...)` do with NULL `x`? (Lessons 11, 19)
3. Which frame makes `sum(x) OVER (ORDER BY ts)` a running total, and what happens to ties? (Lesson 20)
4. Why is `percentile_cont` not a window function? (Lesson 12: it is an ordered-set aggregate; predict what PostgreSQL says if you add `OVER`.)

## 1. Gaps and islands

An **island** is a maximal run of consecutive items (days, ids, versions); a **gap** is what lies between two islands. Typical questions: "which periods was the service active?", "longest login streak", "missing invoice numbers".

Test data (a temp table of "active days", with holes):

```sql
CREATE TEMP TABLE act AS
SELECT d::date AS d
FROM generate_series('2024-09-01'::date, '2024-09-14', '1 day') d
WHERE d::date NOT IN ('2024-09-04','2024-09-05','2024-09-09','2024-09-12','2024-09-13');
-- 9 rows: 09-01..03, 09-06..08, 09-10..11, 09-14
```

### 1.1 Method A: subtract a row counter (works when "consecutive" means +1)

Within an island, the date advances by 1 per row and the counter advances by 1 per row, so `date − counter` is **constant**; it jumps when a gap occurs. Group by that constant:

```sql
SELECT min(d) AS island_start, max(d) AS island_end, count(*) AS days
FROM (SELECT d, d - (dense_rank() OVER (ORDER BY d))::int AS grp FROM act) s
GROUP BY grp
ORDER BY island_start;
```
```
 island_start | island_end | days
--------------+------------+------
 2024-09-01   | 2024-09-03 |    3
 2024-09-06   | 2024-09-08 |    3
 2024-09-10   | 2024-09-11 |    2
 2024-09-14   | 2024-09-14 |    1
```

The intermediate `grp` values (observed with `row_number`): `2024-08-31` for the first island, `2024-09-02` for the second, `2024-09-03` for the third, `2024-09-05` for the last. The label itself is meaningless; only equality matters.

**Trap: duplicates.** If a day can appear twice, `row_number()` advances while the date does not, and the islands break. Observed with 09-02 and 09-10 duplicated:

| Counter | Result |
|---|---|
| `row_number()` | 5 wrong "islands": (09-01..09-02, 2 rows), (09-02..09-03), (09-06..09-11, 5 rows!), (09-10), (09-14) |
| `dense_rank()` | correct 4 islands, with counts 4, 3, 3, 1 (duplicates counted as rows) |

Use `dense_rank()` (or de-duplicate first with `SELECT DISTINCT`) whenever the key can repeat. The method also requires a key where "next" is exactly +1 (integers, dates). For timestamps, or "within 5 minutes", use Method B.

### 1.2 Method B: flag the start of each island, then running sum (general)

```sql
SELECT min(d) AS island_start, max(d) AS island_end, count(*) AS days
FROM (
  SELECT d, sum(new_island) OVER (ORDER BY d) AS island
  FROM (
    SELECT d,
           CASE WHEN d - lag(d) OVER (ORDER BY d) = 1 THEN 0 ELSE 1 END AS new_island
    FROM act) a
) b
GROUP BY island
ORDER BY island_start;                 -- same four islands (observed)
```

The `CASE` returns 1 on the first row too, because `d - NULL` is NULL and `NULL = 1` is not true: the `ELSE 1` branch catches it (three-valued logic, Lesson 03). A **tolerance** is just a different condition: `ts - lag(ts) <= INTERVAL '5 minutes'`. Method B is the general pattern behind sessionization (Section 2).

### 1.3 Gaps

```sql
SELECT d + 1 AS gap_start, next_d - 1 AS gap_end, next_d - d - 1 AS missing_days
FROM (SELECT d, lead(d) OVER (ORDER BY d) AS next_d FROM act) x
WHERE next_d - d > 1
ORDER BY gap_start;
-- 2024-09-04 | 2024-09-05 | 2     2024-09-09 | 2024-09-09 | 1     2024-09-12 | 2024-09-13 | 2
```

Gaps are the **spaces between consecutive rows**: `lead` and a comparison. Missing days before the first and after the last row are not detected this way; compare with an explicit calendar (`generate_series`) if you need them.

### 1.4 Streaks

The longest run is the island with the largest `count(*)`: order the islands by size (`ORDER BY days DESC, island_start LIMIT 1`): on `act` the first of two 3-day islands, 2024-09-01 to 2024-09-03 (observed). State your tie rule.

### 1.5 Per-entity islands

Add `PARTITION BY entity` to the window (and the entity to the `GROUP BY`): a streak per user, an uptime period per server.

## 2. Sessionization

Group a user's events into **sessions**: a new session starts when the gap since the previous event exceeds a threshold. It is Method B with `PARTITION BY` and a time interval. Example: customer orders, new session when more than **20 days** passed since the customer's previous order (customers 1–3):

```sql
SELECT customer_id, session,
       min(placed_at)::date AS first_order, max(placed_at)::date AS last_order,
       count(*) AS orders, sum(total) AS revenue
FROM (
  SELECT customer_id, placed_at, total,
         sum(new_s) OVER (PARTITION BY customer_id ORDER BY placed_at, id) AS session
  FROM (
    SELECT customer_id, id, placed_at, total,
           CASE WHEN placed_at - lag(placed_at) OVER (PARTITION BY customer_id ORDER BY placed_at, id) > INTERVAL '20 days'
                  OR lag(placed_at) OVER (PARTITION BY customer_id ORDER BY placed_at, id) IS NULL
                THEN 1 ELSE 0 END AS new_s
    FROM orders WHERE customer_id <= 3) a
) b
GROUP BY customer_id, session
ORDER BY customer_id, session;
```
```
 customer_id | session | first_order | last_order | orders | revenue
-------------+---------+-------------+------------+--------+---------
           1 |       1 | 2024-01-04  | 2024-02-14 |      4 | 1026.34
           1 |       2 | 2024-03-08  | 2024-04-18 |      4 |  965.26
           1 |       3 | 2024-05-10  | 2024-10-04 |     12 | 2384.70
           2 |       1 | 2024-01-07  | 2024-06-05 |     13 | 2993.68
           2 |       2 | 2024-06-27  | 2024-08-08 |      4 |  916.86
           2 |       3 | 2024-08-30  | 2024-09-21 |      3 |  623.76
           3 |       1 | 2024-01-13  | 2024-02-24 |      4 |  828.46
           3 |       2 | 2024-03-17  | 2024-09-25 |     16 | 3883.84
```

Checks that make you trust the output:

- **Orders add up:** 4+4+12 + 13+4+3 + 4+16 = 60 = 3 customers × 20 orders.
- **Session counts equal "number of gaps over the threshold + 1"** per customer: 3, 3, 2 (observed with an independent `count(*) FILTER (WHERE gap > INTERVAL '20 days') + 1`).
- **The threshold is data.** Customer 1's gaps between consecutive orders are 19 days 04:22, 3 days 03:46 or 22 days 08:08. Observed session counts for customers 1, 2, 3: threshold 19 days → 14, 13, 13 (every 19-day-4-hour gap is `> 19 days`, so it splits); threshold 20 days → 3, 3, 2 (only the 22-day gaps split); threshold 30 days → 1, 1, 1. A one-day change in the threshold moved customer 1 from 14 sessions to 3. **Choose the threshold knowing the data**, and decide `>` vs `>=` on purpose.

Notes:

- The window `ORDER BY placed_at, id` includes a **tiebreaker**; without it two events at the same instant could be ordered arbitrarily.
- Two stacked `WindowAgg` nodes over one `Sort` (partition + order keys), then an `Incremental Sort` for the final grouping (observed; Incremental Sort is PG 13+). The `lag` appears twice but is the **same window**, so it is a single pass.
- Session ids restart per customer; use `(customer_id, session)` as the key.
- Add the session's start time with `min(placed_at) OVER (PARTITION BY customer_id, session)` if you need it on every row.

## 3. Medians and percentiles

Percentiles are **ordered-set aggregates** (Lesson 12), not window functions. Adding `OVER` fails (observed):

```
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY salary) OVER () FROM employees;
ERROR:  OVER is not supported for ordered-set aggregate percentile_cont
```

Three ways to get "each row with its group's median":

**(a) Aggregate, then join back** (clear and exact; the `IS NOT DISTINCT FROM` keeps the NULL department matching, Lesson 14):

```sql
SELECT e.name, e.department_id, e.salary, m.median
FROM employees e
JOIN (SELECT department_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY salary) AS median
      FROM employees GROUP BY department_id) m
  ON m.department_id IS NOT DISTINCT FROM e.department_id
ORDER BY e.id;
-- Ada, Alan, Grace: 140000 (dept 1); Don, Peggy: 100000 (dept 2); Jordan: 70000 (NULL dept)
```

**(b) A hand-built median with windows** (row_number and count; the average of the one or two middle rows):

```sql
SELECT department_id, avg(salary) AS median
FROM (SELECT department_id, salary,
             row_number() OVER (PARTITION BY department_id ORDER BY salary) AS rn,
             count(*)     OVER (PARTITION BY department_id) AS n
      FROM employees) x
WHERE rn IN ((n + 1) / 2, (n + 2) / 2)          -- integer division: one row if n is odd, two if even
GROUP BY department_id ORDER BY department_id;
-- 1: 140000 | 2: 100000 | NULL: 70000 — identical to percentile_cont(0.5) (observed)
```

Return types differ (`numeric` here, `double precision` from `percentile_cont`; Lesson 12). The window version is useful when the median must live next to other window computations on the same sorted rows; the aggregate is simpler for a plain median.

**(c) A relative position instead of a value:** `percent_rank()`, `cume_dist()` and `ntile(n)` (Lesson 19) tell you *where a row sits*, not the percentile value.

### 3.1 `ntile` buckets and ties

Quartiles of 10,000 customers by September paid revenue:

```sql
WITH c AS (SELECT customer_id, sum(total) AS rev FROM orders
           WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01' GROUP BY 1)
SELECT q, count(*), min(rev), max(rev)
FROM (SELECT rev, ntile(4) OVER (ORDER BY rev) AS q FROM c) x GROUP BY q ORDER BY q;
```
```
 q | count |  min   |   max
---+-------+--------+---------
 1 |  2500 |  10.10 |  212.62
 2 |  2500 | 212.73 |  372.67
 3 |  2500 | 372.70 |  515.01
 4 |  2500 | 515.01 | 1215.49
```

Buckets have **equal row counts**, and the value 515.01 sits in **both** quartile 3 and quartile 4: `ntile` splits ties across buckets. If equal values must land in the same bucket, bucket by `rank()`/`percent_rank()` or by value thresholds (`percentile_cont`) instead.

## 4. Carry forward the last non-NULL value

PostgreSQL 16 has no `IGNORE NULLS` option for `lag` or `last_value`. The classic workaround: build a **group id that increments at every non-NULL**, then take the max (or any) non-NULL in the group.

```sql
CREATE TEMP TABLE readings(ts int, v numeric);
INSERT INTO readings VALUES (1,10),(2,NULL),(3,NULL),(4,12),(5,NULL),(6,15);

SELECT ts, v, max(v) OVER (PARTITION BY grp) AS v_filled
FROM (SELECT ts, v, count(v) OVER (ORDER BY ts) AS grp FROM readings) s
ORDER BY ts;
-- ts: 1  2  3  4  5  6
-- v : 10 .  .  12 .  15
-- fill: 10 10 10 12 12 15
```

`count(v)` ignores NULLs (Lesson 11), so `grp` increases only on rows with a value: each NULL row joins the group of the last value before it. Rows before the first value (a leading NULL, observed with `ts = 0`) stay **NULL**: their group has no non-NULL value. Add `PARTITION BY sensor` inside both windows for multiple series.

## 5. Running records and period-over-period change

### 5.1 Running maximum and "new record" flags

```sql
SELECT day, revenue,
       max(revenue) OVER (ORDER BY day) AS best_so_far,
       revenue > coalesce(max(revenue) OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS is_record
FROM daily ORDER BY day;
```

(`daily` as in Lesson 20: paid revenue per UTC day, September 2024.) Observed: records on 2024-09-01, 09-06 (164,054.52) and 09-08 (185,135.72); no other day of the month exceeded the best so far, so the flag count is **3**. The frame **excludes the current row** (`... AND 1 PRECEDING`): the first row has an empty frame, so its `max` is NULL and `coalesce(..., 0)` makes it a record.

### 5.2 Week-over-week change

```sql
SELECT wk, revenue,
       lag(revenue) OVER (ORDER BY wk) AS prev,
       round(100 * (revenue - lag(revenue) OVER (ORDER BY wk)) / lag(revenue) OVER (ORDER BY wk), 1) AS pct_change
FROM (SELECT date_trunc('week', placed_at)::date AS wk, sum(total) AS revenue
      FROM orders
      WHERE status = 'paid' AND placed_at >= '2024-09-02' AND placed_at < '2024-09-30'
      GROUP BY 1) w
ORDER BY wk;
```
```
     wk     |  revenue  |   prev    | pct_change
------------+-----------+-----------+------------
 2024-09-02 | 934702.44 |           |
 2024-09-09 | 864416.84 | 934702.44 |       -7.5
 2024-09-16 | 880861.24 | 864416.84 |        1.9
 2024-09-23 | 898285.64 | 880861.24 |        2.0
```

`date_trunc('week', ...)` starts weeks on Monday; the range above covers four full weeks (Monday 2024-09-02 to Sunday 2024-09-29). The first week has no previous week: NULL, not 0. If a week can be **missing** (no row), `lag` takes the previous *existing* row, which is not "last week": generate a calendar and join first (Lesson 20, 5.4), or use `lag(revenue, n)` only on gap-free series. A zero previous value would divide by zero: use `nullif(lag(...), 0)`.

`lag(x, 12)` over monthly rows is a year-over-year comparison **only if no month is missing**.

## 6. Cumulative share (Pareto / ABC analysis)

"How many customers produce half of September's revenue?" Rank customers by revenue, take the running total, keep rows until the running total passes 50%:

```sql
WITH c AS (SELECT customer_id, sum(total) AS rev FROM orders
           WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01' GROUP BY 1),
r AS (SELECT customer_id, rev,
             sum(rev) OVER (ORDER BY rev DESC, customer_id) AS cum,
             sum(rev) OVER ()                               AS tot
      FROM c)
SELECT count(*) AS customers_for_50pct, max(round(100 * cum / tot, 2)) AS cum_pct_reached
FROM r
WHERE cum - rev < 0.5 * tot;           -- rows whose running total BEFORE this customer is still under 50%
-- 2868 customers | 50.01 %   (of 10,000 customers; total revenue 3,898,641.60)
```

The condition is `cum - rev < 0.5 * tot` (the share *before* this row), so the customer that crosses the threshold is included. **`ORDER BY rev DESC, customer_id` is deterministic and, with a unique tiebreaker, makes the running total row-by-row** (Lesson 20): with a non-unique order the peers would share a cumulative value. In this synthetic data 28.7% of customers make 50% of the revenue; real data is typically far more concentrated. The same shape produces ABC classes: label rows by cumulative share (`< 0.8` → A, `< 0.95` → B, else C).

## 7. Distinct counts over time

`count(DISTINCT x) OVER (...)` is **not implemented** (Lesson 19; observed again: `DISTINCT is not implemented for window functions`). Workaround: count **first appearances**.

```sql
WITH d AS (SELECT placed_at::date AS day, customer_id FROM orders
           WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01'),
f AS (SELECT day, customer_id,
             row_number() OVER (PARTITION BY customer_id ORDER BY day) = 1 AS first_seen
      FROM d)
SELECT day,
       count(*) FILTER (WHERE first_seen) AS new_customers,
       sum(count(*) FILTER (WHERE first_seen)) OVER (ORDER BY day) AS cum_distinct
FROM f GROUP BY day ORDER BY day;
-- 09-01: 504 | 504     09-02: 504 | 1008     09-03: 504 | 1512     09-04: 473 | 1985     09-05: 468 | 2453
```

Cross-check against the definition: `count(DISTINCT customer_id)` for days ≤ 2024-09-05 is **2,453** (observed), and for the whole month **10,000**. This verification (a direct `count(DISTINCT ...)` at one point) is how you test any cumulative-distinct query.

Note the structure: the inner `count(*) FILTER` is the grouping aggregate; the outer `sum(...) OVER (ORDER BY day)` is a window over the grouped rows (Lesson 19, 3). A *sliding* distinct count (distinct customers in the last 7 days) cannot be done by first-appearance flags alone; it needs a self-join, `LATERAL`, or a different data model: out of scope here.

## 8. `first`/`last` per group: window frame vs `DISTINCT ON`

"The latest order per customer" can be written with `DISTINCT ON` (Lesson 10), with `row_number() = 1` (Lesson 19), or with a frame:

```sql
SELECT DISTINCT customer_id,
       last_value(id) OVER (PARTITION BY customer_id ORDER BY placed_at, id
                            ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS latest_id
FROM orders WHERE customer_id <= 3 ORDER BY 1;
-- 200000, 190735, 193008 — the same ids as DISTINCT ON and as row_number() = 1 (observed)
```

The three forms agree. `DISTINCT ON` is the shortest; `row_number` generalises to top-N; the frame form is useful when you want the last/first value **alongside** every row (without collapsing). Pick the one that expresses the question.

## 9. Choosing the technique

| Question | Pattern |
|---|---|
| Consecutive runs of integers/dates | `key − dense_rank()` grouping |
| Runs with a tolerance, or timestamps | flag + running `sum`, grouped |
| Missing ranges | `lead` and compare |
| Events split by inactivity | sessionization (flag + running sum, per entity) |
| Median/percentile next to rows | aggregate then join, or `row_number`/`count` windows |
| Fill NULLs forward | `count(v)` group id + `max(v) OVER (PARTITION BY grp)` |
| New record vs history | running `max` with frame ending `1 PRECEDING` |
| Change vs previous period | `lag` on a gap-free series |
| Cumulative share / ABC | ordered running `sum` over a unique order |
| Distinct count over time | first-appearance flag + running sum |

## 10. Hands-on

**10.1 Islands:** build `act`; run Method A (`dense_rank`) and Method B; compare. Duplicate two days and re-run with `row_number` and `dense_rank`.

**10.2 Gaps and streak:** run the `lead` query; list islands by size.

**10.3 Sessions:** run Section 2 for customers 1–3; verify 60 orders in total and the gap-count cross-check; change the threshold to 19 days and to 30 days and explain (observed counts are in Section 2).

**10.4 Medians:** try `OVER` on `percentile_cont`; run (a) and (b) and compare with `GROUP BY` `percentile_cont`.

**10.5 Quartiles:** run the `ntile(4)` query; find the tied value (515.01).

**10.6 Carry forward:** run Section 4; add a leading NULL.

**10.7 Records and week-over-week:** run 5.1 and 5.2; compute the percent change by hand for the second week.

**10.8 Pareto:** run Section 6; change 0.5 to 0.8.

**10.9 Cumulative distinct:** run Section 7 and check day 5 against `count(DISTINCT ...)`.

**10.10 Latest per group:** run the three forms of Section 8 and compare.

## 11. Incorrect examples

```sql
-- 1. Islands with row_number when the key can repeat
d - row_number() OVER (ORDER BY d)                                -- duplicates break islands: use dense_rank or DISTINCT

-- 2. Missing tiebreaker in a session window
OVER (PARTITION BY u ORDER BY ts)                                 -- same-instant events in arbitrary order

-- 3. Percentile as a window function
percentile_cont(0.5) WITHIN GROUP (ORDER BY x) OVER ()           -- ERROR

-- 4. DISTINCT in a window aggregate
count(DISTINCT customer_id) OVER (ORDER BY day)                  -- ERROR

-- 5. Period-over-period with lag on a series that has missing periods
lag(revenue) OVER (ORDER BY month)                               -- previous EXISTING row, not previous month

-- 6. Carry-forward with max() but no group id
max(v) OVER (ORDER BY ts)                                        -- running maximum, not "last non-NULL"

-- 7. Pareto with a non-unique order
sum(rev) OVER (ORDER BY rev DESC)                                -- tied customers share a cumulative value

-- 8. Treating ntile as a value-based percentile
ntile(4) OVER (ORDER BY rev)                                     -- equal counts; ties can split across buckets

-- 9. Division by a zero previous period
100 * (x - lag(x) OVER w) / lag(x) OVER w                        -- ERROR division by zero: nullif(...)
```

## 12. Common misconceptions

- "Gaps and islands needs a self-join." Window functions do it in one pass over sorted rows.
- "`row_number` is always the right counter." Not when the key can repeat (use `dense_rank`).
- "A session is a calendar concept." It is defined by the threshold you choose; record it in the query.
- "`ntile` computes percentiles." It splits rows into equal-count buckets; ties can straddle buckets.
- "Windows can compute any aggregate." Ordered-set aggregates and `DISTINCT` aggregates need a different structure.
- "`lag(x, 12)` is year-over-year." Only for complete monthly series.
- "`IGNORE NULLS` exists in PostgreSQL." Only from version 19; before that, use the group-id trick.
- "The cumulative-share cut-off row is the one that reaches 50%." Compare the share **before** the row, otherwise you drop the crossing row.

## 13. Performance and security implications

1. **One sort feeds many windows** with the same partition/order (observed for sessionization: two `WindowAgg`s over one `Sort`); different orderings add sorts (Lesson 19).
2. **Wide partitions are sorted whole.** Sessionizing all customers sorts all orders: filter early, partition by an indexed key, and consider an index on `(entity, ts, tiebreaker)` that supplies the order (Lesson 31).
3. **Precompute for repeated dashboards:** islands, sessions and cumulative tables are natural candidates for materialized views (Lesson 27) or incremental summaries; refreshing has costs and staleness (Lessons 27, 63).
4. **Correctness over speed in analytics:** always cross-check with an independent definition (a `count(DISTINCT)`, a gap count, the sum of group sizes) as shown in Sections 2 and 7.
5. **Time zones and DST** affect `date_trunc`, `::date` casts and intervals; set the session time zone (Lesson 07).
6. **Security:** thresholds, intervals and column names must not be built from user text; bind values and allowlist identifiers (Lessons 48–49). Row-Level Security applies to the rows scanned, so a session or cumulative computation covers only visible rows.

## 14. Connections

- Lesson 03 (three-valued logic in the island flag) · Lesson 07 (intervals, `date_trunc`, time zones) · Lesson 10 (`DISTINCT ON`, top-N) · Lesson 12 (ordered-set aggregates) · Lessons 19–20 (ranking, `lag`, frames) · Lesson 17 (CTEs to stage these steps).
- Lesson 27 (materialized views for expensive analytics) · Lesson 31 (indexes supplying window order) · Lessons 61–64 (top-N, de-duplication, sessionization, cohorts, reconciliation at length).
- Module 9 begins with data modelling (Lesson 22): the queries here show why event tables need a stable ordering key and a timestamp type chosen for the analysis.

## 15. Exercises

Attempt first; nothing is marked complete until you submit them. Use `act`, `readings`, `daily` and Meridian v2.1 (`SET timezone = 'UTC'`).

**Beginner**
- B1. List the gaps (start, end, missing days) in `act`.
- B2. For `act`, count the number of islands and the size of the largest.
- B3. Show each employee with the average salary of the rest of their department (`EXCLUDE CURRENT ROW`).

**Predict the output**
- P1. For the days `1,2,3,5,6,9` (as integers), give the islands `(start, end, size)` by the `key − dense_rank()` method.
- P2. `count(v) OVER (ORDER BY ts)` for `v = 10, NULL, NULL, 12` ordered by `ts = 1..4`.
- P3. With `ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING`, what is `max(x)` on the first row?
- P4. `ntile(3)` over 7 rows: bucket sizes?

**Query correction**
- Q1. Islands on a table where the same day can be inserted twice use `row_number()`. Explain the wrong output and fix it two ways.
- Q2. "Median salary per department next to each employee" was written with `percentile_cont(...) OVER (PARTITION BY department_id)`. Fix it.
- Q3. A week-over-week query returns nonsense after a week with no sales. Explain and fix.

**Intermediate (lab)**
- I1. Sessions for customers 1–3 with thresholds 19, 20 and 30 days; tabulate the session counts per customer and explain from the gap list of customer 1 (why does 19 days give so many more sessions than 20?).
- I2. For each customer in 1–3, the length of the **longest** run of orders with gaps ≤ 5 days (islands with a tolerance, Method B).
- I3. The number of customers needed for 80% of September paid revenue; classify customers into A (first 80%), B (next 15%) and C and count each class.
- I4. Cumulative distinct paying customers per day for the whole of September; verify day 1, day 5 and day 30 against `count(DISTINCT ...)`.

**Schema/design**
- S1. An `events(user_id, at, type)` table receives 500 million rows a year. Design the indexes and a summary table so a sessions dashboard does not re-sessionize everything each time. Discuss the threshold being data, late-arriving events, and backfills.

**Performance diagnosis**
- D1. A sessionization query spills a large `Sort` to disk. List three levers (filter first, an index on `(user_id, at, id)`, `work_mem` for the session) and what you check after each (`Sort Method`, plan shape, results unchanged).

**Advanced**
- A1. Prove (or find a counterexample to) the claim "`d − dense_rank() OVER (ORDER BY d)` identifies islands for any `date` column with duplicates and NULLs"; handle NULLs explicitly.
- A2. Implement "carry forward within each sensor, but never across a 1-hour silence" (the fill resets after a long gap).

**Expert**
- E1. Compute a sliding 7-day distinct customer count for September using `LATERAL` or a self-join, check it against first-appearance flags at one point, and state which of the two is easier to make fast.

**Debugging challenge.** Find at least five problems:

```sql
-- "Sessions of customer 1: new session after 20 days of inactivity"
SELECT customer_id, session, count(*)
FROM (
  SELECT customer_id, placed_at,
         sum(CASE WHEN placed_at - lag(placed_at) OVER (ORDER BY placed_at) > 20 THEN 1 ELSE 0 END)
             OVER (ORDER BY placed_at) AS session
  FROM orders
  WHERE customer_id = 1
) s
GROUP BY customer_id, session;
```

## 16. Interview preparation

**Q1. "Explain gaps and islands."** Islands are runs of consecutive values, gaps the spaces between them; compute them by grouping on `key − dense_rank()` or by flagging run starts with `lag` and taking a running sum. *Evaluates:* pattern knowledge.

**Q2. "Why `dense_rank` rather than `row_number` for islands?"** Duplicate keys advance `row_number` without advancing the key, breaking the constant difference. *Evaluates:* edge cases.

**Q3. "How would you sessionize events?"** `lag` to get the previous timestamp per user, flag a new session when the gap exceeds the threshold (or there is no previous), running `sum` of the flag as session id, group. Tiebreak the order; document the threshold. *Evaluates:* modelling a business rule in SQL.

**Q4. "Why can't you use `percentile_cont` with `OVER`, and what do you do?"** It is an ordered-set aggregate; use it with `GROUP BY` and join back, or compute from `row_number`/`count`. *Evaluates:* aggregate taxonomy.

**Q5. "How do you fill NULLs with the last known value?"** Running `count(v)` creates a group per non-NULL; `max(v) OVER (PARTITION BY grp)`. (`IGNORE NULLS` is not available in PostgreSQL 16.) *Evaluates:* creativity within limits.

**Q6. "How do you compute running distinct counts?"** Flag first appearance with `row_number() = 1` per entity, then a running sum; verify with `count(DISTINCT)`. *Evaluates:* workaround skills.

**Q7. "Pitfalls of `lag` for month-over-month?"** Missing months; first period NULL; zero denominators. Use a calendar join. *Evaluates:* data-quality awareness.

**Q8. "`ntile` vs percentile?"** Equal-count buckets, ties may straddle; percentiles are values. *Evaluates:* precision.

## 17. Practical challenge

On `act` (Section 1), `readings` (Section 4), `daily` and Meridian v2.1 (session time zone UTC):

**A.** For `act`: the islands (start, end, days), the gaps (start, end, missing days), the longest gap, and a check that islands + gaps cover the calendar span exactly.

**B.** Sessionize customers 1–3 with a 20-day threshold; show per session first order, last order, orders, revenue; verify the totals (60 orders) and the gap-count cross-check.

**C.** On `daily` (Lesson 20): the number of **record days** in September, and the week-over-week percent change for the four full weeks starting 2024-09-02. On `readings`: the forward-filled values with and without a leading NULL.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.** Islands: (2024-09-01, 2024-09-03, 3), (2024-09-06, 2024-09-08, 3), (2024-09-10, 2024-09-11, 2), (2024-09-14, 2024-09-14, 1). Gaps: (09-04..09-05, 2 days), (09-09..09-09, 1 day), (09-12..09-13, 2 days). The longest gap is **2 days** (two gaps tie). Coverage check: the span 09-01..09-14 is 14 days = 9 active days + 5 missing days (2 + 1 + 2): 9 + 5 = 14.

```sql
-- islands
SELECT min(d), max(d), count(*) FROM (SELECT d, d - (dense_rank() OVER (ORDER BY d))::int AS g FROM act) s GROUP BY g ORDER BY 1;
-- gaps
SELECT d + 1, next_d - 1, next_d - d - 1 FROM (SELECT d, lead(d) OVER (ORDER BY d) AS next_d FROM act) x WHERE next_d - d > 1;
```

**B.** Use the Section 2 query. Results: customer 1: sessions of 4, 4 and 12 orders (revenues 1026.34, 965.26, 2384.70); customer 2: 13, 4, 3 (2993.68, 916.86, 623.76); customer 3: 4 and 16 (828.46, 3883.84). Total orders 60. Gap-count cross-check: 3, 3, 2 sessions.

**C.** Record days: **3** (2024-09-01, 09-06, 09-08). Week-over-week: week of 09-02: 934,702.44 (NULL); 09-09: 864,416.84 (**−7.5%**); 09-16: 880,861.24 (**+1.9%**); 09-23: 898,285.64 (**+2.0%**). Forward fill of `readings` (ts 1..6, v 10, NULL, NULL, 12, NULL, 15): 10, 10, 10, 12, 12, 15; with an extra leading row `(0, NULL)` the leading value stays NULL because no non-NULL precedes it.

</details>

## 18. Key takeaways

- **Islands:** group by `key − dense_rank()` (integers/dates, use `dense_rank` or de-duplicate if keys repeat) or by a running sum of run-start flags (general, tolerances). **Gaps:** `lead` and compare.
- **Sessions** = run-start flags where the gap exceeds a threshold, running `sum` per entity; always give a tiebreaker; validate with an independent count (gaps + 1, total rows).
- **Percentiles** are ordered-set aggregates (no `OVER`): aggregate and join back, or build from `row_number`/`count`. **`ntile`** equalises counts and can split ties across buckets (515.01 in two quartiles).
- **Carry-forward** = `count(v)` group id + `max(v)` per group; leading NULLs stay NULL. No `IGNORE NULLS` in PG 16.
- **Records** need a frame that excludes the current row; **period-over-period** needs a gap-free series and a safe denominator; **Pareto** needs a unique order and the share *before* the row.
- **Distinct counts over time:** first-appearance flag + running sum; `DISTINCT` is not implemented in window functions.
- Cross-check every analytical query with a direct computation at one point.

## 19. References

- PostgreSQL documentation, Window Functions (tutorial and function reference): <https://www.postgresql.org/docs/current/tutorial-window.html>, <https://www.postgresql.org/docs/current/functions-window.html>
- Window function calls and frames: <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS>
- Ordered-set aggregate functions (`percentile_cont`, `percentile_disc`, `mode`): <https://www.postgresql.org/docs/current/functions-aggregate.html#FUNCTIONS-ORDEREDSET-TABLE>
- Date/time functions (`date_trunc`, interval arithmetic): <https://www.postgresql.org/docs/current/functions-datetime.html>
- Release notes for PostgreSQL 13 (Incremental Sort): <https://www.postgresql.org/docs/13/release-13.html>
- Using `EXPLAIN` (`WindowAgg`, `Incremental Sort`): <https://www.postgresql.org/docs/current/using-explain.html>
