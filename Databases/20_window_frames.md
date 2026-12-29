---
layout: default
title: "Lesson 20 — Window Frames: ROWS, RANGE, GROUPS; Running Totals and Moving Averages"
---

# Lesson 20 — Window Frames: `ROWS`, `RANGE`, `GROUPS`; Running Totals and Moving Averages

**Module 8 — Window Functions** · Lesson 2 of 3
**Prerequisites:** Lesson [19](19_window_function_basics.md) (`OVER`, `PARTITION BY`, `ORDER BY`, default frame, `last_value` trap, peers), Lessons [10](10_sorting_and_pagination.md) (ties, NULL order), [11](11_aggregates_group_by_having.md) (aggregates), [17](17_ctes_materialization.md) (CTEs). Meridian v2.1 loaded.
**Next:** Lesson 21 — Advanced Analytical Window Patterns (see [roadmap](00_roadmap.md)).

**Scope:** the **frame clause**: which rows of the partition a window function sees for the current row. The three frame modes (`ROWS`, `RANGE`, `GROUPS`), frame boundaries, `EXCLUDE`, the default frame, which functions use the frame and which ignore it, and the standard patterns built on it: running totals, moving and centered averages, time-based windows, cumulative percentages. Gaps and islands, sessionization and percentiles are Lesson 21.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** results and plan shapes were **produced by running the lab on PostgreSQL 16.15**. Experiments used `SET max_parallel_workers_per_gather = 0;` and `SET timezone = 'UTC';`. Plans can differ on your server; reproduce the *reasoning*. No performance numbers are claimed. Two small lab tables are used: a **ties table** `t(x)` and a **daily revenue table** `daily` built from Meridian v2.1 (definitions below).

---

## 0. Retrieval warm-up

1. In Lesson 19, why did `last_value(name) OVER (ORDER BY salary DESC)` return the current row's name?
2. Two rows tie on the window `ORDER BY` key. What are they called, and what did `sum(pts) OVER (ORDER BY pts DESC)` return for them?
3. Which of `lag`, `first_value`, `rank` use the frame? (Predict; Section 6 checks.)
4. What does `sum()` return over zero rows? What does `count()` return? (Lesson 11)

## 1. Intuition

A window function works on a **window** with three layers:

```
partition  (PARTITION BY)   the rows that are related to the current row at all
  ordering (ORDER BY)       how those rows are lined up
    frame  (ROWS/RANGE/GROUPS)   the slice of that line the function actually reads, for THIS row
```

The frame **moves with the current row**. "Sum of the last 3 days" is a frame that starts 2 rows before the current row and ends at the current row; "running total" is a frame that starts at the first row and ends at the current row. Same function (`sum`), different frame, different question.

## 2. Anatomy **[Standard]**

```sql
frame_clause ::=
    { ROWS | RANGE | GROUPS }  frame_start                           -- shorthand: end is CURRENT ROW
  | { ROWS | RANGE | GROUPS }  BETWEEN frame_start AND frame_end
    [ EXCLUDE CURRENT ROW | EXCLUDE GROUP | EXCLUDE TIES | EXCLUDE NO OTHERS ]

frame_start / frame_end ::=
    UNBOUNDED PRECEDING | offset PRECEDING | CURRENT ROW | offset FOLLOWING | UNBOUNDED FOLLOWING
```

- **[PG 11+]** `GROUPS`, `EXCLUDE`, and `RANGE` with an offset.
- `ROWS 2 PRECEDING` is shorthand for `ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` (observed to give the same numbers).
- The frame is written **inside** `OVER (...)` after `ORDER BY`. A named window with a frame cannot be extended with another frame; spell the whole clause (observed: `OVER (w EXCLUDE CURRENT ROW)` is a syntax error when `w` is a plain name: `EXCLUDE` must follow a frame clause).

### 2.1 Boundary rules (all errors observed on 16.15)

| Written | Error |
|---|---|
| start `UNBOUNDED FOLLOWING` | `frame start cannot be UNBOUNDED FOLLOWING` |
| end `UNBOUNDED PRECEDING` | `frame end cannot be UNBOUNDED PRECEDING` |
| `BETWEEN CURRENT ROW AND 1 PRECEDING` | `frame starting from current row cannot have preceding rows` |
| `BETWEEN 1 FOLLOWING AND CURRENT ROW` | `frame starting from following row cannot have preceding rows` |
| `ROWS BETWEEN -1 PRECEDING ...` | `frame starting offset must not be negative` |
| `ROWS BETWEEN NULL PRECEDING ...` | `frame starting offset must not be null` |

In words: the start can never come after the end, and offsets are non-negative, non-null values. Use integers for `ROWS` and `GROUPS` offsets. (Observed: a decimal offset `1.5` was accepted for `ROWS` and behaved like `2`: do not rely on it.)

## 3. The three modes on one data set

The **ties table** (used throughout; `x` has a tie at 20):

```sql
CREATE TEMP TABLE t(x int);
INSERT INTO t VALUES (10),(20),(20),(30),(50);
```

| Mode | The frame boundary `n PRECEDING` means | Peers (ties) |
|---|---|---|
| `ROWS` | `n` **physical rows** before the current row | not special: two tied rows are different positions |
| `RANGE` | rows whose `ORDER BY` **value** is within `n` of the current row's value (requires **one** numeric/date-time `ORDER BY` column) | included together |
| `GROUPS` | `n` **peer groups** before the current group (a group = rows with equal `ORDER BY` values) | included together |

```sql
SELECT x,
  sum(x) OVER (ORDER BY x ROWS   BETWEEN 1 PRECEDING AND CURRENT ROW) AS rows_1p,
  sum(x) OVER (ORDER BY x RANGE  BETWEEN 1 PRECEDING AND CURRENT ROW) AS range_1p,
  sum(x) OVER (ORDER BY x GROUPS BETWEEN 1 PRECEDING AND CURRENT ROW) AS groups_1p,
  sum(x) OVER (ORDER BY x)                                            AS dflt,
  sum(x) OVER (ORDER BY x ROWS UNBOUNDED PRECEDING)                   AS rows_run
FROM t ORDER BY x;
```
```
 x  | rows_1p | range_1p | groups_1p | dflt | rows_run
----+---------+----------+-----------+------+----------
 10 |      10 |       10 |        10 |   10 |       10
 20 |      30 |       40 |        50 |   50 |       30
 20 |      40 |       40 |        50 |   50 |       50
 30 |      50 |       30 |        70 |   80 |       80
 50 |      80 |       50 |        80 |  130 |      130
```

Read it row by row:

- **`rows_1p`** at the second 20: the previous row (20) + itself = 40. At the first 20: 10 + 20 = 30. **Tied rows get different results** because each row has its own position.
- **`range_1p`** at either 20: values in `[19, 20]` → both 20s = 40; at 30: values in `[29, 30]` → only 30 (the 20s are 10 away, outside `1`); at 50: 50. The offset is a **distance in the value of `x`**, not a count of rows. Tied rows get the **same** result.
- **`groups_1p`** at either 20: previous group (10) + current group (20, 20) = 50; at 30: group 20 (both rows) + 30 = 70. The offset counts **groups**.
- **`dflt`** (no frame written) equals `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`: tied rows share 50 (Lesson 19). Compare **`rows_run`**: 30 then 50 for the two 20s.

### 3.1 Which mode when?

| Need | Mode |
|---|---|
| "the last N **rows**" (N events, N sorted positions) | `ROWS` |
| "the last N **days / the last $100**" (distance in the ordering value, gaps allowed) | `RANGE` with an offset |
| "the last N distinct **values / days that exist**" (ties kept together) | `GROUPS` |
| running total where tied rows may differ, deterministic with a tiebreaker | `ROWS UNBOUNDED PRECEDING` + unique `ORDER BY` |
| running total where tied rows must show the same value | default frame / `RANGE UNBOUNDED PRECEDING` |

### 3.2 `RANGE` with an offset: rules

- Exactly **one** `ORDER BY` column. Observed: with `ORDER BY x, g` (two columns) or with no `ORDER BY` → `RANGE with offset PRECEDING/FOLLOWING requires exactly one ORDER BY column`.
- The column must be numeric or date/time. Observed with a `text` column: `RANGE with offset PRECEDING/FOLLOWING is not supported for column type text`.
- The offset's type must match: for `date`/`timestamp(tz)` columns the offset is an **`interval`**. Observed: `RANGE BETWEEN 6 PRECEDING` on a `date` fails with `... not supported for column type date and offset type integer` and the hint `Cast the offset value to an appropriate type`; `INTERVAL '6 days'` works.
- `GROUPS` requires an `ORDER BY` (`GROUPS mode requires an ORDER BY clause`); `ROWS` without `ORDER BY` is accepted but the row order is then arbitrary.

Value-distance example with numbers: `sum(x) OVER (ORDER BY x RANGE BETWEEN 10 PRECEDING AND 10 FOLLOWING)` over the distinct values 10, 20, 30, 50 gave sums 30, 60, 50, 50 (counts 2, 3, 2, 1): 10 sees `[0,20]`, 20 sees `[10,30]`, 30 sees `[20,40]`, 50 sees `[40,60]`.

## 4. Defaults, and the empty frame

| Window | Default frame |
|---|---|
| has `ORDER BY` | `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` (start to the current row **and its peers**) |
| no `ORDER BY` | all rows of the partition (every row is a peer of every other) |

Consequence recap from Lesson 19: with an `ORDER BY` an aggregate becomes a **running** value; without it, a **whole-partition** value.

**Empty frames are legal.** For `ROWS BETWEEN 2 FOLLOWING AND 3 FOLLOWING` the last rows have nothing to see (observed on `t`):

```
 x  |  s | c
----+----+---
 10 | 50 | 2      -- rows 3 and 4: 20 + 30
 20 | 80 | 2
 20 | 50 | 1
 30 |    | 0      -- empty frame: sum is NULL, count is 0
 50 |    | 0
```

`sum` over no rows is **NULL**, `count` is **0** (Lesson 11). Moving averages at the edges of the data use **fewer rows** than the nominal size (Section 5.2): decide whether partial windows should be reported.

## 5. Running totals and moving averages

The **daily revenue table** (paid orders, September 2024, UTC; 30 days, 504 paid orders per day in this synthetic dataset):

```sql
SET timezone = 'UTC';
CREATE TEMP TABLE daily AS
SELECT placed_at::date AS day, sum(total) AS revenue
FROM orders
WHERE status = 'paid' AND placed_at >= '2024-09-01' AND placed_at < '2024-10-01'
GROUP BY 1;
-- month total: 3,898,641.60
```

### 5.1 Running total and cumulative percent

```sql
SELECT day, revenue,
       sum(revenue) OVER (ORDER BY day)                                   AS running,
       round(100 * sum(revenue) OVER (ORDER BY day) / sum(revenue) OVER (), 1) AS cum_pct
FROM daily ORDER BY day;
-- 2024-09-01 | 144426.52 |  144426.52 |   3.7
-- 2024-09-15 | 137644.92 | 1943545.80 |  49.9
-- 2024-09-30 | 175948.92 | 3898641.60 | 100.0
```

Here `day` is unique, so the default frame and `ROWS UNBOUNDED PRECEDING` agree. The last running value equals the month total. If the `ORDER BY` key could repeat, write `ROWS UNBOUNDED PRECEDING` and add a unique tiebreaker for a deterministic row-by-row total.

Restart the total per group with `PARTITION BY` (`sum(x) OVER (PARTITION BY country ORDER BY day)`).

### 5.2 Trailing moving average

```sql
SELECT day, revenue,
       round(avg(revenue) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS ma3,
       count(*)           OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)       AS n_in_frame
FROM daily ORDER BY day LIMIT 6;
```
```
    day     |  revenue  |    ma3    | n_in_frame
------------+-----------+-----------+------------
 2024-09-01 | 144426.52 | 144426.52 |          1
 2024-09-02 | 120912.12 | 132669.32 |          2
 2024-09-03 | 124837.72 | 130058.79 |          3
 2024-09-04 | 142483.32 | 129411.05 |          3
 2024-09-05 | 107208.92 | 124843.32 |          3
 2024-09-06 | 164054.52 | 137915.59 |          3
```

The first two rows average 1 and 2 values, not 3. To report only complete windows, filter on the count (`WHERE n_in_frame = 3`, in an outer query) or return NULL with `CASE WHEN count(*) OVER (...) = 3 THEN avg(...) OVER (...) END`. Naming the frame once with a `WINDOW` clause avoids repeating it.

A 7-day trailing average is `ROWS BETWEEN 6 PRECEDING AND CURRENT ROW`: on 2024-09-07 (first day with a full week) the average is 127,713.32 over 7 rows; on 2024-09-30 it is 131,692.12 (observed).

### 5.3 Centered and forward-looking frames

```sql
avg(revenue) OVER (ORDER BY day ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING)   -- centered, 3 rows
```

At the first day it averages 2 rows (132,669.32), at the last day also 2 (observed counts: 2, 3, 3 ... 3, 2). The largest **complete** (3-row) centered average in the month is on 2024-09-07 at 146,420.12 (observed). Use `FOLLOWING` only when future rows are legitimately available; for forecasting or alerting a centered window leaks the future.

### 5.4 `ROWS` vs `RANGE` when days are missing

A "7 day" average written with `ROWS` counts **7 rows**, not 7 days. When days are missing the two disagree. Remove three days (2024-09-04 to 2024-09-06) from a copy of `daily` and count rows in each frame (observed):

```sql
SELECT day,
  count(*) OVER (ORDER BY day ROWS  BETWEEN 6 PRECEDING AND CURRENT ROW)                 AS rows7,
  count(*) OVER (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW) AS range7d
FROM daily WHERE day BETWEEN '2024-09-01' AND '2024-09-12' ORDER BY day;
```
```
    day     | rows7 | range7d
------------+-------+---------
 2024-09-01 |     1 |       1
 2024-09-02 |     2 |       2
 2024-09-03 |     3 |       3
 2024-09-07 |     4 |       4
 2024-09-08 |     5 |       4
 2024-09-09 |     6 |       4
 2024-09-10 |     7 |       4
 2024-09-11 |     7 |       5
 2024-09-12 |     7 |       6
```

On 2024-09-10 the `ROWS` frame has 7 rows reaching back to 2024-09-01 (nine days), while the `RANGE` frame has 4 rows because only 4 days within the last 7 calendar days exist. **Decide whether your business question counts rows or calendar time.** Note also that `RANGE` over days only "knows" about days that appear as rows; a zero-revenue day with no row is simply absent. To include empty days, generate a calendar (`generate_series`, Lesson 05) and `LEFT JOIN` first.

### 5.5 Time-stamped events

`RANGE` works directly on timestamps: for customer 1's orders from 2024-08-01, "orders in the previous 30 days including this one":

```sql
SELECT id, placed_at,
       count(*) OVER (ORDER BY placed_at RANGE BETWEEN INTERVAL '30 days' PRECEDING AND CURRENT ROW) AS c30
FROM orders WHERE customer_id = 1 AND placed_at >= '2024-08-01' ORDER BY placed_at;
-- 154021 | 2024-08-01 22:02+00 | 1
-- 156294 | 2024-08-05 01:48+00 | 2
-- 170105 | 2024-08-24 06:10+00 | 3
-- 172378 | 2024-08-27 09:56+00 | 4
-- 186189 | 2024-09-15 14:18+00 | 3      (08-24 and 08-27 are within 30 days; 08-01 and 08-05 are not)
-- 200000 | 2024-10-04 18:40+00 | 2      (09-15 and 10-04 only)
```

(The `WHERE` is applied before the window; orders before 08-01 are not counted. Compare with Lesson 19, Section 2.1.) Interval arithmetic on `timestamptz` depends on the session time zone and on month/day lengths: `'30 days'` is exactly 30 calendar days, not "one month".

## 6. Which functions use the frame

| Use the frame | Ignore the frame |
|---|---|
| aggregates (`sum`, `avg`, `count`, `min`, `max`, `string_agg`, `array_agg`, ...), `first_value`, `last_value`, `nth_value` | `row_number`, `rank`, `dense_rank`, `percent_rank`, `cume_dist`, `ntile`, `lag`, `lead` |

Observed with `ROWS BETWEEN CURRENT ROW AND CURRENT ROW`: `row_number()` still returned 1..5, `rank()` still 1, 2, 2, 4, 5 and `lag(x)` still returned the previous value (NULL, 10, 20, 20, 30). The frame had no effect on them (the manual states the same for the whole group).

With a frame, the value functions make sense:

```sql
SELECT x,
  first_value(x) OVER w, last_value(x) OVER w, nth_value(x, 2) OVER w
FROM t
WINDOW w AS (ORDER BY x ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING);
--  x | first | last | 2nd
-- 10 |    10 |   20 | 20      (frame: 10, 20)
-- 20 |    10 |   20 | 20      (frame: 10, 20, 20)
-- 20 |    20 |   30 | 20      (frame: 20, 20, 30)
-- 30 |    20 |   50 | 30      (frame: 20, 30, 50)
-- 50 |    30 |   50 | 50      (frame: 30, 50)
```

The Lesson 19 fix for `last_value` is exactly this: a frame that reaches the last row (`ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING`, or `ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING`).

## 7. `EXCLUDE`

`EXCLUDE` removes rows from the frame **after** it is built. On the whole-partition frame of `t` (observed):

```sql
SELECT x,
  sum(x) OVER (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)                      AS incl,
  sum(x) OVER (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW)   AS ex_cur,
  sum(x) OVER (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE GROUP)         AS ex_group,
  sum(x) OVER (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE TIES)          AS ex_ties
FROM t ORDER BY x;
```
```
 x  | incl | ex_cur | ex_group | ex_ties
----+------+--------+----------+---------
 10 |  130 |    120 |      120 |     130
 20 |  130 |    110 |       90 |     110
 20 |  130 |    110 |       90 |     110
 30 |  130 |    100 |      100 |     130
 50 |  130 |     80 |       80 |     130
```

| Option | Removes |
|---|---|
| `EXCLUDE NO OTHERS` (default) | nothing |
| `EXCLUDE CURRENT ROW` | the current row only |
| `EXCLUDE GROUP` | the current row **and its peers** (both 20s: 130 − 40 = 90) |
| `EXCLUDE TIES` | the peers of the current row, **but not the current row itself** (130 − 20 = 110) |

Typical use: **compare a row to the rest** ("sales of this store vs the average of all the other stores": `avg(x) OVER (EXCLUDE CURRENT ROW)` over an unbounded frame). If everything is excluded the frame is empty and the aggregate is NULL: with the default `RANGE ... CURRENT ROW` frame, the first row `EXCLUDE CURRENT ROW` gave `NULL` (observed).

## 8. Plans

```sql
EXPLAIN (COSTS OFF) SELECT day, sum(revenue) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) FROM daily;
```
```
 WindowAgg
   ->  Sort
         Sort Key: day
         ->  Seq Scan on daily
```

The frame does not change the plan **shape**: it is still sort, then `WindowAgg`. The frame changes the **work inside `WindowAgg`** (how many rows each output row aggregates). Frame size and the aggregate used can matter for cost; measure with `EXPLAIN (ANALYZE)` on realistic data rather than assuming. Windows with the same ordering but different frames each get their own `WindowAgg` node yet share **one** `Sort` (observed: three different frames over `ORDER BY day` gave three stacked `WindowAgg` nodes over a single `Sort`); a different `ORDER BY` needs another sort (Lesson 19).

## 9. Hands-on

**9.1 Ties table:** create `t`; run the Section 3 query; explain each column by hand.

**9.2 Errors:** reproduce every row of the Section 2.1 table and the `RANGE` errors of 3.2.

**9.3 Offsets by value:** run the `RANGE BETWEEN 10 PRECEDING AND 10 FOLLOWING` query; change to `GROUPS`.

**9.4 Empty frames:** run the `2 FOLLOWING AND 3 FOLLOWING` query; add `coalesce(sum, 0)` and `count`.

**9.5 `daily`:** build it; run 5.1 and check the last running value equals the month total.

**9.6 Moving averages:** run 5.2 and 5.3; add the complete-window filter.

**9.7 Gaps:** delete three days in a copy, reproduce the `rows7`/`range7d` table.

**9.8 Timestamps:** run the 30-day query of 5.5.

**9.9 Frame-blind functions:** apply `ROWS BETWEEN CURRENT ROW AND CURRENT ROW` to `row_number`, `rank`, `lag`, `sum`.

**9.10 `EXCLUDE`:** reproduce Section 7; add `EXCLUDE` to a `RANGE` frame.

## 10. Incorrect examples

```sql
-- 1. Running total with ties and no tiebreaker (default frame)
SELECT sum(x) OVER (ORDER BY x) ...                                  -- tied rows share a value

-- 2. "7-day average" using ROWS when days can be missing
avg(v) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)  -- counts 7 rows, not 7 days

-- 3. RANGE offset on a text or multi-column ordering
sum(x) OVER (ORDER BY name RANGE BETWEEN 1 PRECEDING AND CURRENT ROW)   -- ERROR
sum(x) OVER (ORDER BY a, b RANGE BETWEEN 1 PRECEDING AND CURRENT ROW)   -- ERROR

-- 4. Integer offset on a date column
count(*) OVER (ORDER BY day RANGE BETWEEN 6 PRECEDING AND CURRENT ROW)  -- ERROR: use INTERVAL '6 days'

-- 5. Frame in the wrong direction
ROWS BETWEEN CURRENT ROW AND 1 PRECEDING                              -- ERROR
ROWS BETWEEN UNBOUNDED FOLLOWING AND CURRENT ROW                      -- ERROR

-- 6. last_value without a frame
last_value(x) OVER (ORDER BY x)                                       -- the current row's value

-- 7. Extending a named window with a frame/EXCLUDE
sum(x) OVER (w EXCLUDE CURRENT ROW)                                   -- syntax error: write the whole frame

-- 8. Treating a partial edge window as complete
avg(v) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)   -- first 6 days average fewer than 7 rows

-- 9. Expecting the frame to change ranking
rank() OVER (ORDER BY x ROWS BETWEEN 1 PRECEDING AND CURRENT ROW)    -- same as without the frame
```

## 11. Common misconceptions

- "A frame is the partition." The partition is all related rows; the frame is the slice used for this row.
- "`ROWS`, `RANGE` and `GROUPS` are the same unless there are ties." `RANGE` offsets are **value distances**, so they differ even without ties (gaps in the data).
- "`sum() OVER (ORDER BY x)` is `ROWS UNBOUNDED PRECEDING`." It is `RANGE`: peers are included.
- "A 7-row window is a 7-day window." Only if there is exactly one row per day and none missing.
- "Moving averages are complete from the first row." Edge frames are smaller.
- "Every window function reads the frame." Ranking functions, `lag` and `lead` ignore it.
- "`EXCLUDE TIES` removes the tied rows including the current one." It keeps the current row.
- "An empty frame is an error." It yields NULL (`sum`, `avg`, `min`, `max`) or 0 (`count`).

## 12. Performance and security implications

1. **Sort first:** a frame still needs the input sorted by partition and order keys (Lesson 19).
2. **Frame size:** `UNBOUNDED` frames or very wide moving frames over big partitions do more work per row; the cost depends on the aggregate and the data: measure rather than assume.
3. **Numeric type matters for exactness:** running sums of `numeric` are exact; running sums of floating-point types can depend on evaluation order and differ in the last digits (use `numeric` for money, Lesson 06).
4. **Time arithmetic is session-dependent:** `RANGE` with intervals over `timestamptz` depends on the session time zone and DST (Lesson 07): set the time zone explicitly in reports and batch jobs.
5. **Look-ahead leakage:** `FOLLOWING` frames use future data; in features, alerts or backtests this is a correctness bug.
6. **Security:** frame clauses are syntax, not values: never assemble `ROWS BETWEEN ... AND ...` text from user input; allow only validated integers or a fixed allowlist of frames and bind parameters elsewhere (Lessons 48–49).

## 13. Connections

- Lesson 07 (date/time and intervals) · Lesson 10 (ties, determinism) · Lesson 11 (empty-set aggregates) · Lesson 17 (CTEs used to build `daily`) · Lesson 19 (window basics, default frame, `last_value`).
- Lesson 21 (gaps and islands, sessions, percentiles, distinct counts) · Lesson 31 (indexes that supply the sort) · Lessons 35–36 (reading `WindowAgg`) · Lessons 61–63 (analytic patterns, cohorts, sessionization).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them. Use the ties table `t` and the `daily` table from this lesson.

**Beginner**
- B1. Running total of `x` in `t` by `ROWS UNBOUNDED PRECEDING`; explain why the two 20s differ.
- B2. A 3-row trailing average of `daily.revenue`.
- B3. Rewrite `ROWS BETWEEN 2 PRECEDING AND CURRENT ROW` using the shorthand.

**Predict the output**
- P1. `SELECT x, sum(x) OVER (ORDER BY x GROUPS BETWEEN CURRENT ROW AND 1 FOLLOWING) FROM t ORDER BY x;` (all five rows)
- P2. `SELECT x, count(*) OVER (ORDER BY x RANGE BETWEEN 5 PRECEDING AND 5 FOLLOWING) FROM t ORDER BY x;`
- P3. `SELECT x, sum(x) OVER (ORDER BY x ROWS BETWEEN 1 FOLLOWING AND 2 FOLLOWING) FROM t ORDER BY x;` (note NULLs)
- P4. `SELECT x, sum(x) OVER (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE GROUP) FROM t ORDER BY x;`

**Query correction**
- Q1. `... avg(v) OVER (ORDER BY day RANGE BETWEEN 6 PRECEDING AND CURRENT ROW)` fails on a `date` column. Fix it, and say what the fixed frame means when days are missing.
- Q2. The "7-day average" on `daily` uses `ROWS BETWEEN 7 PRECEDING AND CURRENT ROW`. List two mistakes.
- Q3. `first_value(x) OVER (ORDER BY x) AS lo, last_value(x) OVER (ORDER BY x) AS hi` is meant to show the minimum and maximum of `x` on every row. Fix it two ways.

**Intermediate (lab)**
- I1. Running total of daily revenue plus the cumulative percent of the month's total; show that the last row is exactly 100.0.
- I2. A 7-day trailing average that returns NULL until 7 days are available.
- I3. For each day, the difference between its revenue and the average of **all other days** (`EXCLUDE CURRENT ROW` with a whole-partition frame).
- I4. Delete three days from a copy of `daily`; compare `ROWS` and `RANGE` 7-day sums; then repair the gaps with a `generate_series` calendar and `LEFT JOIN`, and show that `ROWS` and `RANGE` agree again.

**Schema/design**
- S1. A metrics table `readings(sensor_id, at timestamptz, value numeric)` receives one row per sensor per minute, with occasional missing minutes. Choose the frame (`ROWS`, `RANGE`, `GROUPS`) for "average over the last 15 minutes", justify it, and state the index that would supply the sort.

**Performance diagnosis**
- D1. A report computes 12 window aggregates with 12 slightly different frames and two different `ORDER BY`s; `EXPLAIN` shows a stack of `WindowAgg` nodes and two `Sort`s. Describe how to restructure it and what you would verify.

**Advanced**
- A1. Show that `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` and `GROUPS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` are the same frame.
- A2. Give a data set where `GROUPS BETWEEN 1 PRECEDING AND CURRENT ROW` and `RANGE BETWEEN 1 PRECEDING AND CURRENT ROW` give different answers, and one where they agree.

**Expert**
- E1. Explain, using frames, why `percent_rank` and `cume_dist` could be computed from counts but moving medians cannot be done with `avg` alone; then state what you would use instead (preview of Lesson 21).

**Debugging challenge.** Find at least five problems:

```sql
-- "30-day rolling revenue per customer, only for full 30-day windows"
SELECT customer_id, placed_at, total,
       sum(total) OVER (PARTITION BY customer_id ORDER BY placed_at ROWS BETWEEN 30 PRECEDING AND CURRENT ROW) AS rolling30,
       last_value(total) OVER (PARTITION BY customer_id ORDER BY placed_at) AS latest_total
FROM orders
WHERE customer_id = 1 AND placed_at >= '2024-08-01'
  AND rolling30 > 0;
```

## 15. Interview preparation

**Q1. "What is a window frame?"** The subset of the current partition (after ordering) that the function reads for the current row, defined by `ROWS`/`RANGE`/`GROUPS` and start/end boundaries. *Evaluates:* basics.

**Q2. "Difference between `ROWS` and `RANGE`?"** `ROWS` counts physical rows; `RANGE` compares values of the single `ORDER BY` column and treats ties as peers. `GROUPS` counts peer groups. *Evaluates:* precision.

**Q3. "What is the default frame and what trap does it cause?"** With `ORDER BY`: `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`; `last_value` returns the current row, running totals share values on ties. *Evaluates:* depth.

**Q4. "How do you compute a rolling 7-day average that handles missing days?"** `RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW` on a date/timestamp, or fill gaps with a calendar and use `ROWS`; decide partial-window policy. *Evaluates:* practical judgment.

**Q5. "Which window functions ignore the frame?"** Ranking functions, `ntile`, `lag`, `lead`. *Evaluates:* completeness.

**Q6. "What does `EXCLUDE` do?"** Removes the current row, its peers, or only its ties from the frame; useful for "versus the rest". *Evaluates:* modern SQL.

**Q7. "What does `sum` return over an empty frame?"** NULL (and `count` returns 0). *Evaluates:* NULL semantics.

**Q8. "Why can a moving-average query be wrong at the beginning of a series?"** The first rows have fewer rows in the frame; report counts or return NULL until the frame is full. *Evaluates:* correctness.

## 16. Practical challenge

On `daily` (paid revenue per UTC day of September 2024, built as in Section 5; session time zone UTC) and `t`:

**A.** For each day: the running total, the cumulative percent of the month (1 decimal), a 7-day trailing average **only when 7 rows exist**, and the centered 3-day average. Report the values for 2024-09-06, 09-07 and 09-30, and the day with the highest **complete** centered 3-day average.

**B.** Make a copy of `daily` without 2024-09-04, 09-05 and 09-06. Show for 2024-09-10 the row counts of the 7-row and the 7-calendar-day trailing windows and explain the difference.

**C.** On `t`, compute `ROWS`, `RANGE` and `GROUPS` frames of `1 PRECEDING AND CURRENT ROW` summed over `x` and fill in the five-row table before running it.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**A.**
```sql
WITH m AS (
  SELECT day, revenue,
         sum(revenue) OVER (ORDER BY day) AS running,
         round(100 * sum(revenue) OVER (ORDER BY day) / sum(revenue) OVER (), 1) AS cum_pct,
         count(*) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS n7,
         avg(revenue) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS ma7_raw,
         count(*) OVER (ORDER BY day ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) AS n3,
         avg(revenue) OVER (ORDER BY day ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) AS c3_raw
  FROM daily)
SELECT day, revenue, running, cum_pct,
       CASE WHEN n7 = 7 THEN round(ma7_raw, 2) END AS ma7_full,
       round(c3_raw, 2) AS c3, n3
FROM m ORDER BY day;
```
Observed values: 2024-09-06: running 803,923.12, cum 20.6, `ma7_full` NULL (only 6 rows), centered 120,444.52; 2024-09-07: running 893,993.24, cum 22.9, `ma7_full` 127,713.32, centered 146,420.12; 2024-09-30: running 3,898,641.60, cum 100.0, `ma7_full` 131,692.12, centered 136,256.12 (2 rows in the centered frame). The highest complete (n3 = 3) centered average is on **2024-09-07** at **146,420.12**.

**B.** On 2024-09-10 the `ROWS BETWEEN 6 PRECEDING` frame contains **7 rows** (reaching back to 2024-09-01, because three days are missing) while `RANGE BETWEEN INTERVAL '6 days' PRECEDING` contains **4 rows** (07, 08, 09 and 10 September). `ROWS` counts available rows, `RANGE` measures calendar distance.

**C.** Rows `x = 10, 20, 20, 30, 50`:

| x | ROWS | RANGE | GROUPS |
|---|---|---|---|
| 10 | 10 | 10 | 10 |
| 20 | 30 | 40 | 50 |
| 20 | 40 | 40 | 50 |
| 30 | 50 | 30 | 70 |
| 50 | 80 | 50 | 80 |

`ROWS` differs between the two 20s (position matters), `RANGE` uses values within 1 (30 does not see 20), `GROUPS` takes the previous peer group in full (30 sees both 20s).

</details>

## 17. Key takeaways

- The **frame** is the slice of the ordered partition a function reads for the current row. Modes: `ROWS` (physical rows), `RANGE` (value distance; one `ORDER BY` column; `interval` offsets for dates), `GROUPS` (peer groups). `GROUPS`, `EXCLUDE` and `RANGE` offsets are PG 11+.
- **Default frame:** with `ORDER BY` it is `RANGE UNBOUNDED PRECEDING … CURRENT ROW` (ties are peers; `last_value` is the current row); without `ORDER BY`, the whole partition.
- Running total: `sum() OVER (ORDER BY key ROWS UNBOUNDED PRECEDING)` with a unique key. Moving average: `ROWS BETWEEN n PRECEDING AND CURRENT ROW`; edge frames are smaller (check `count(*)`).
- Missing days: `ROWS` counts rows, `RANGE … INTERVAL` counts calendar time; or build a calendar and join first.
- Ranking functions, `ntile`, `lag` and `lead` ignore the frame; aggregates and `first/last/nth_value` use it.
- Empty frames give NULL for `sum/avg/min/max` and 0 for `count`; boundary and offset rules are enforced with specific errors.
- `EXCLUDE CURRENT ROW | GROUP | TIES` compares a row with "the rest"; `TIES` keeps the current row.
- The frame does not change the plan shape (`Sort` → `WindowAgg`); measure frame cost on real data.

## 18. References

- PostgreSQL documentation, Window function calls (frame clause, `EXCLUDE`, defaults): <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS>
- Built-in window functions (frame-sensitive and frame-insensitive): <https://www.postgresql.org/docs/current/functions-window.html>
- Window functions tutorial: <https://www.postgresql.org/docs/current/tutorial-window.html>
- Release notes for PostgreSQL 11 (`GROUPS`, `EXCLUDE`, `RANGE` with offsets): <https://www.postgresql.org/docs/11/release-11.html>
- Date/time types and interval arithmetic: <https://www.postgresql.org/docs/current/functions-datetime.html>
- Using `EXPLAIN` (`WindowAgg`, `Sort`): <https://www.postgresql.org/docs/current/using-explain.html>
