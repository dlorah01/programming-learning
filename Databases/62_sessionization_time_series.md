---
layout: default
title: "Lesson 62 — Sessionization, Running Calculations and Time-Series"
---

# Lesson 62 — Sessionization, Running Calculations and Time-Series

**Module 22 — Advanced SQL Problem Solving** · Lesson 2 of 4
**Prerequisites:** [Lesson 5](05_select_expressions_functions.md) (`generate_series`), [Lesson 7](07_temporal_types_time_zones.md) (time types and zones), [Lesson 18](18_recursive_ctes_lateral.md) (recursive CTEs, LATERAL), [Lesson 20](20_window_frames.md) (frames, running totals, moving averages), [Lesson 21](21_window_analytics_patterns.md) (the gap-flag sessionization, carry-forward), [Lesson 29](29_functions_procedures_triggers.md) (PL/pgSQL), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`), [Lesson 61](61_hierarchies_gaps_islands_dedup.md) (gaps and islands).
**Next:** Lesson 63 — Cohort, Retention and Funnel Analysis (see [roadmap](00_roadmap.md)).

**Scope:** Lessons 20 and 21 already gave the **basic** sessionization (flag a gap, running sum), running totals, moving averages, `ROWS` vs `RANGE` and carry-forward. This lesson does not repeat them. It covers what those tools **cannot** do or get wrong:

1. **Sessionization beyond the idle timeout:** a rule that depends on the session's start (a maximum length), why it needs row-by-row state, what it costs as a recursive CTE, and how sensitive session counts are to the threshold.
2. **Time buckets and time zones:** `date_trunc` with a zone, `date_bin`, days that are 23 or 25 hours long, `interval '1 day'` vs `'24 hours'`, the `::date` cast trap, and range predicates.
3. **Calendars and gap filling.**
4. **As-of joins** (the value in force at a moment).
5. **Counters that reset.**
6. **Calculations that need the previous *result*** (exponential smoothing, a balance that cannot go below zero): recursive CTE vs PL/pgSQL.
7. **Period-over-period** with partial periods.

**About the outputs:** every output was produced on the lab's **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`) in `psql`, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Side effects, all reversed: the cluster was **found stopped at the start of the lesson and restarted** with the lab's start script (data intact); everything lived in a scratch schema `k` (dropped); two session settings, `enable_hashjoin` and `enable_mergejoin`, were set to `off` for **one** experiment in 1.4 and reset (afterwards both show `on`); afterwards: no schema `k`, 200,000 orders, `wal_level` `replica`, no stray sessions. Meridian's tables were only read. **Most data here is synthetic**, generated with `random()` after `setseed`; I describe the shape (counts, distributions), and exact numbers will differ if you regenerate it. **I made no timing measurements**; performance is reported as buffer counts and plan shapes. Several scratch copies were **never vacuumed**, so index-only scans show many `Heap Fetches` (Lesson 45). Two of my first attempts were wrong and are described where they occur (1.4, 4).

---

## 0. Retrieval warm-up

1. In Lesson 21, what two window steps turn a "gap larger than the threshold" flag into a session id?
2. In Lesson 20, what does `RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW` count that `ROWS BETWEEN 6 PRECEDING` does not?
3. In Lesson 7, why can `created_at::date` return different days in different sessions?
4. Predict: in a New York zone, how many hours does the local day of 2024-03-10 have? (Answer in 2.3.)

---

## 1. Sessionization beyond the idle timeout

**Data [16.15, synthetic]:** `ev(id, user_id, ts, kind)` with **288,120 events**, **2,000 users**, built from **24,010 "bursts"** of 12 events each; within a burst each event follows the previous one by a random 0–2,400 seconds (up to 40 minutes). Per user: 36 to 288 events. No two events of a user share a timestamp (0 tie groups), but the window `ORDER BY` still ends with `id`. An index on `(user_id, ts, id)` exists.

### 1.1 Method A: idle timeout (Lesson 21's technique)

```sql
SELECT id, user_id, ts,
       sum(new_s) OVER (PARTITION BY user_id ORDER BY ts, id) AS session
FROM (SELECT id, user_id, ts,
             CASE WHEN lag(ts) OVER w IS NULL OR ts - lag(ts) OVER w > interval '30 minutes'
                  THEN 1 ELSE 0 END AS new_s
      FROM ev WINDOW w AS (PARTITION BY user_id ORDER BY ts, id)) t;
```

With a 30-minute idle timeout: **90,587 sessions**. Session sizes: 46,606 sessions of 1–2 events, 23,206 of 3–4, 11,397 of 5–6, 5,267 of 7–8, 2,490 of 9–10, 1,621 of 11–12.

The plan **[16.15]**: two `WindowAgg` nodes over an **index-only scan** of `ev_user_ts` (`Heap Fetches: 0`), **no sort**, because the index already delivers the rows in `(user_id, ts, id)` order; **1,423 shared buffers**. (My first plan test used `count(*)` and the planner dropped the unused window nodes; I reran it with a query that uses the session id.)

### 1.2 The threshold is a modeling decision

Session count by idle threshold (same events) **[16.15]**:

| Idle threshold | Sessions |
|---|---|
| 5 minutes | 255,326 |
| 15 minutes | 189,528 |
| 30 minutes | 90,587 |
| 60 minutes | 24,010 |
| 120 minutes | 24,010 |

The last two equal the number of bursts because no gap inside my generated bursts exceeds 40 minutes and gaps *between* bursts are far longer. That is a property of **my generator**, not of real traffic. The point: a 5-minute vs 30-minute rule changes the session count almost 3×, so a threshold must come from the business definition (and be stated with a `>` vs `>=` decision), never be a silent default. (Lesson 21 showed the same sensitivity on orders.)

### 1.3 Method B: idle timeout **and** a maximum session length from the start

Product rule: "a session ends after 30 minutes idle, **or** 60 minutes after it started". Method A cannot express the second part, because whether row *n* starts a new session depends on where the *current session started*, which depends on earlier decisions. Under A, **17,553 sessions lasted longer than 60 minutes** (longest **3 h 59 min**). To apply the cap you need state carried row to row, here a recursive CTE with one row per user per step:

```sql
WITH RECURSIVE ordered AS (
  SELECT id, user_id, ts, row_number() OVER (PARTITION BY user_id ORDER BY ts, id) AS rn FROM ev),
r AS (
  SELECT id, user_id, ts, rn, ts AS sess_start, 1 AS session FROM ordered WHERE rn = 1
  UNION ALL
  SELECT o.id, o.user_id, o.ts, o.rn,
         CASE WHEN o.ts - r.ts > interval '30 minutes' OR o.ts - r.sess_start > interval '60 minutes'
              THEN o.ts ELSE r.sess_start END,
         CASE WHEN o.ts - r.ts > interval '30 minutes' OR o.ts - r.sess_start > interval '60 minutes'
              THEN r.session + 1 ELSE r.session END
  FROM r JOIN ordered o ON o.user_id = r.user_id AND o.rn = r.rn + 1)
SELECT * FROM r;
```

Result **[16.15]**: all **288,120** events assigned; **111,037 sessions**; longest session **59 min 59.99 s**; **50,372 events** have a different session start than under A. The two rules answer different questions, so they must not be compared as if one were a correction of the other.

### 1.4 What B costs

The recursion runs **288 iterations** (the largest number of events for one user), each advancing every still-active user by one event (about 993 rows per iteration at the start).

- **Default plan** (I made `ordered` an explicitly `MATERIALIZED` CTE to read the plan): each iteration used a **merge join** that **re-sorted the whole 288,120-row `ordered` set** (`Sort ... external merge  Disk: 11880kB`, `loops=288`); temp buffers **read 825,768 / written 432,497**.
- **With an indexed work table** `ord(user_id, rn)` (primary key) instead of the CTE: the planner chose a **hash join that rebuilt the hash of all 288,120 rows 288 times** (`Seq Scan on ord ... loops=288`), **628,864 shared buffers** plus temp files, **even though an index exists**.
- **Steering the planner** with `enable_hashjoin = off` and `enable_mergejoin = off` (session settings, reset afterwards) gave a **nested loop with an index probe per row** (`Index Scan using ord_pkey ... loops=288120`): **1,151,545 shared hits + 1,111 reads**, no temp files. More buffers in total, but no spilling.

None of these is cheap: recursion makes the work *iterations × per-iteration cost*, and the default plans did not exploit the index. I did not tune further (for example by rewriting it as a set-returning PL/pgSQL function over one user at a time, Lesson 29) and **I did not time anything**, so I cannot tell you which of the three runs fastest. The lesson: if a rule needs the previous *result*, expect row-by-row state and measure it; if a cheap approximation is acceptable, Method A with an idle timeout is far lighter (**1,423 buffers**, no sort).

---

## 2. Time buckets and time zones

### 2.1 `date_trunc` with a zone, and `date_bin`

`date_trunc('day', ts AT TIME ZONE 'America/Bogota')` (Lesson 7) returns a **timestamp without time zone**. PostgreSQL also accepts the zone as a third argument for `timestamptz`: `date_trunc('day', ts, 'America/New_York')` returns the **instant** of that zone's local midnight, as a `timestamptz`.

`date_bin(stride, source, origin)` [PG14+] puts a timestamp into fixed-width buckets aligned to an **origin**. Observed **[16.15]**: for `2024-01-01 00:20+00`, `date_bin('15 minutes', ..., '2024-01-01 00:00+00')` gives `00:15` (shown `19:15-05` in the Bogota session), while the origin `00:07` gives buckets starting at `00:07`. The bucket edges are an **input**, not a constant. For user 1 (first event `2024-01-06 02:19:29-05`), hourly buckets from origin `2024-01-01 00:00+00` gave counts **2, 3, 2, 2, 3** for the hours starting 02:00, 03:00, 04:00, 05:00, 06:00. Remember that `date_bin` is fixed-width (it knows nothing about calendar months or DST); for months and days use `date_trunc` with a zone.

### 2.2 Days that are not 24 hours

Count hourly rows per **local** day in `America/New_York` **[16.15]**:

| Local day | Hours |
|---|---|
| 2024-03-09 | 24 |
| 2024-03-10 | **23** (spring forward) |
| 2024-03-11 | 24 |
| 2024-11-02 | 24 |
| 2024-11-03 | **25** (fall back) |
| 2024-11-04 | 24 |

In `America/Bogota` the three days 2024-03-09 to 03-11 each had 24 hours (checked only for those three days). Consequences: "revenue per hour of the day" and "average per day" must divide by the real hours; a 24-hour sliding window is not the same as "yesterday".

Also **[16.15]**, in a New York session: `timestamptz '2024-03-09 12:00' + interval '1 day'` = `2024-03-10 12:00-04` (same wall-clock time), but `+ interval '24 hours'` = `2024-03-10 13:00-04`. Use `'1 day'` for calendar days and `'24 hours'` for elapsed time, deliberately.

### 2.3 The cast trap

`date_trunc('day', timestamptz '2024-03-11 12:00-04', 'America/New_York')` is the instant `2024-03-10 23:00:00-05` when read in a Bogota session. Casting it with `::date` in that session gave **2024-03-10**, but the correct New York local date is **2024-03-11**. The right way is to convert to the zone first: `(... AT TIME ZONE 'America/New_York')::date` (gave 2024-03-11). My first DST count in this lesson made exactly this mistake (it reported a 47-hour local day); the corrected query is the one in the table above.

### 2.4 Month and day boundaries depend on the zone

Meridian's orders by month **[16.15]**: in **UTC** January has **22,319** orders; in **America/Bogota** there is a December 2023 with **149** orders and January has **22,320**. In total **1,499 orders** fall in a different month depending on whether you group by UTC or Bogota time. Neither is wrong; the report must **state** its zone, and every report that is compared with another must use the same one.

### 2.5 Range predicates, not wrapped columns

On a scratch copy of `orders` with an index on `placed_at` **[16.15]**:

- `WHERE placed_at >= '2024-09-01 00:00+00' AND placed_at < '2024-10-01 00:00+00'` used an **index-only scan** (`Heap Fetches: 21600`, copy never vacuumed): **141 hit + 61 read** buffers, 21,600 rows.
- `WHERE date_trunc('month', placed_at AT TIME ZONE 'UTC') = '2024-09-01'` (same 21,600 rows) used a **parallel sequential scan** with the expression as a filter: **1,280 buffers**, 89,200 rows removed by the filter per loop.

Both return the same rows. Wrapping the column in an expression hides it from the plain B-tree index (Lessons 30 and 31 cover expression indexes, which are the alternative if you must filter this way). Prefer half-open ranges (`>= start AND < next_start`) with explicit zones.

---

## 3. Calendars and gap filling

A `GROUP BY` returns only the buckets that **have data**. For user 1 over 30 days **[16.15]**: events exist on **5 days**; joining a calendar of 30 days with a `LEFT JOIN` returned **30 rows**, **25 with no data** (`count(e.n)` = 5), and the events still summed to **60**.

```sql
SELECT d::date AS day, coalesce(e.n, 0) AS events
FROM generate_series('2024-01-01'::date, '2024-01-30', interval '1 day') d
LEFT JOIN (SELECT (ts AT TIME ZONE 'UTC')::date AS day, count(*) AS n FROM ev WHERE user_id = 1 GROUP BY 1) e
       ON e.day = d::date;
```

Decide what a missing bucket means: **zero** (events, orders: use `coalesce`) or **unknown** (a sensor reading: keep NULL, or carry forward as in Lesson 21, and say so). Over the whole stream every one of the 30 days has events, so the calendar mattered only for the single user. Meridian's daily series (all orders, UTC, 2024-01-01 to 2024-10-04) had **278 days and 0 missing days**, so gap filling was a no-op there; real data usually is not.

---

## 4. As-of joins: the value in force at a moment

"Which price applied when this order was placed?" with a history table `ph(product_id, valid_from, price)`, primary key `(product_id, valid_from)`.

**Data [16.15, synthetic]:** 60 products × 12 price versions every 25 days from 2024-01-01 UTC = **720 rows**. **Probes:** every 40th Meridian order id = **5,000 rows** (`product_id = id % 60 + 1`, `placed_at` from 2023-12-31 to 2024-10-04). My first attempt used `order_items`, but those 4,001 lines come from orders 1–2,000 placed within **three days**, so every lookup hit the first version and the test proved nothing; I discarded it and rebuilt the probes.

```sql
-- A: newest version at or before the moment
SELECT p.probe_id, x.valid_from, x.price
FROM pr_probe p
LEFT JOIN LATERAL (SELECT valid_from, price FROM ph
                   WHERE ph.product_id = p.product_id AND ph.valid_from <= p.placed_at
                   ORDER BY valid_from DESC LIMIT 1) x ON true;

-- B: range join, keep the newest per probe
SELECT DISTINCT ON (p.probe_id) p.probe_id, ph.valid_from, ph.price
FROM pr_probe p LEFT JOIN ph ON ph.product_id = p.product_id AND ph.valid_from <= p.placed_at
ORDER BY p.probe_id, ph.valid_from DESC;
```

**[16.15]:** both returned **5,000 rows with 0 differences**, **0 probes without a price**, and picked **12 distinct versions** (so the test exercised all of them). The boundary is **inclusive**: a probe exactly at `valid_from` gets that version. A probe **before** the first version (2023-06-01) returned NULL with `LEFT JOIN` (an inner join would drop it).

Work done:

| Method | Plan | Buffers |
|---|---|---|
| A: LATERAL | nested loop, **one backward index-only scan with `LIMIT 1` per probe** | **15,032** (about 3 per probe) |
| B: range join + `DISTINCT ON` | **hash join** with the 720-row history, `Rows Removed by Join Filter: 29,689`, produced **30,311 rows** then sorted and de-duplicated | **40** |

B did less work here **only because the history table is tiny** (720 rows fit in 8 buffers, and the hash join read it once). B materializes *every* earlier version for every probe (30,311 rows for 5,000 probes, about 6 each); with thousands of versions per key that grows with history length, while A stays at a few index pages per probe. I did not test a large history, so the crossover is **not measured**. Whichever you choose, make the version table's key `(entity, valid_from)` and decide the boundary (`<=` vs `<`) and the before-first-version behavior on purpose.

---

## 5. Counters that reset

A cumulative counter (bytes sent, a meter) that can restart at zero breaks `reading - lag(reading)`. **Data [16.15, synthetic]:** 3 meters × 1,000 readings, **9 restarts**; each reading is the sum of the increments since the last restart, and I know the true increments.

| Calculation | Result |
|---|---|
| Naive `reading - lag(reading)` rows that are negative | **9** (one per restart) |
| Naive total of deltas | **19,245** |
| **Reset-aware** total: `CASE WHEN prev IS NULL THEN 0 WHEN reading >= prev THEN reading - prev ELSE reading END` | **78,616** |
| True total of increments (excluding each meter's first reading) | **78,616** |

```sql
SELECT meter, ts,
       CASE WHEN lag(reading) OVER w IS NULL THEN 0
            WHEN reading >= lag(reading) OVER w THEN reading - lag(reading) OVER w
            ELSE reading END AS delta
FROM meter WINDOW w AS (PARTITION BY meter ORDER BY ts);
```

The rule treats "the reading went down" as "restarted from zero, so the delta is the new reading", which is an **assumption** about the device. Reasoning (not observed in my data, where the count of such cases was 0): a restart that happens to land on a value **at or above** the previous reading is **invisible** to this rule and would be counted as a normal increase. Production telemetry systems usually carry an explicit restart marker or epoch for this reason; if you have one, use it instead of inferring.

---

## 6. When a calculation needs its own previous result

A window function sees the *input* rows, not the *output* of the previous row. Two examples where the output depends on the previous output:

**Exponentially weighted moving average:** `ewma_t = 0.3 * x_t + 0.7 * ewma_{t-1}`. **Clamped balance:** `bal_t = greatest(0, bal_{t-1} + delta_t)`.

Both are written as recursive CTEs over a numbered daily series (Meridian revenue by UTC day, 278 days):

```sql
WITH RECURSIVE d AS (SELECT day, revenue, row_number() OVER (ORDER BY day) rn FROM dly),
e AS (SELECT day, rn, revenue::numeric AS ewma FROM d WHERE rn = 1
      UNION ALL
      SELECT d.day, d.rn, 0.3 * d.revenue + 0.7 * e.ewma FROM e JOIN d ON d.rn = e.rn + 1)
SELECT day, ewma FROM e;
```

**Verification [16.15]:** I computed the same EWMA with a PL/pgSQL `FOR` loop and compared the 278 rows: **0 difference** (`max(abs(a - b))` = 0). For the clamped balance with daily change `revenue - 180000` (the 180,000 threshold is arbitrary): the **unclamped** running sum reached a minimum of **-77,039.20**; the **clamped** balance had minimum **0**, spent **1 day at zero**, and ended at **1,029,359.20** versus an unclamped final **952,320.00**. The difference is exactly **77,039.20**, the amount the clamp "forgave". Keep this in mind: a clamp changes every value **after** the first clamp, so you cannot compute it by adding a `greatest` to a running sum afterwards.

Recursive CTE or a loop? The set-based form is declarative, but it is a **row-by-row recursion** regardless (278 iterations here); for long series a PL/pgSQL function that scans once may be easier to reason about. **I did not compare their speed.**

---

## 7. Period-over-period, with partial periods

Month-over-month revenue (UTC months, `LEFT JOIN` from a calendar) **[16.15]**: Feb **-6.4%**, Mar **+7.5%**, Apr **-2.7%**, May **+2.5%**, Jun **-1.8%**, Jul **+1.6%**, Aug **+0.2%**, Sep **-1.7%**, Oct **-87.5%**. October has only **2,721 orders** because the data stops on 2024-10-04: that -87.5% is an artifact of a **partial** period, not a collapse. The query flagged it with `max(ts) < month_end - interval '1 hour'`.

```sql
round(100 * (rev - lag(rev) OVER (ORDER BY mon)) / NULLIF(lag(rev) OVER (ORDER BY mon), 0), 1)
```

`NULLIF` avoids division by zero (a NULL result for the first month and for a zero base). **Year-over-year was impossible**: **0** months have a same-month prior year in this data, so a YoY column would be all NULL (and must not be shown as 0%). Always exclude or label the current partial period, and compare like with like (same number of days, same weekday mix).

---

## 8. Meridian applications

- **Session and activity reports:** use Method A with an explicit threshold on an indexed `(user_id, ts, id)`; Meridian has no event stream, so this lesson's `ev` is synthetic. Use B only when a business rule needs the session start, and measure it.
- **Daily/monthly revenue:** group by a **stated zone** (UTC vs Bogota moves 1,499 orders between months), filter with half-open ranges, calendar-fill days, and label partial months.
- **Price/state history:** `valid_from` tables with an as-of join; Meridian's `products.price` is a single current price today (no history), so this is a design pattern, not an existing table.
- **Smoothing and alerts:** EWMA or moving averages for revenue; the 7-day average of Lesson 20 for calendar windows.

---

## 9. Hands-on

**9.1** Generate bursts of events, sessionize with a 30-minute idle timeout, then change the threshold and chart the session count.
**9.2** Add a 60-minute cap with a recursive CTE; count the events whose session start changed.
**9.3** Compare the plans of Method A and Method B (`EXPLAIN (ANALYZE, BUFFERS)`), with and without a work-table index.
**9.4** Count hours per local day around the New York DST changes; repeat with `Bogota`.
**9.5** Reproduce the `::date` trap with a session in a different zone.
**9.6** Compare the month counts of Meridian in UTC and Bogota.
**9.7** Build a calendar with `generate_series` and `LEFT JOIN`; count empty buckets.
**9.8** Write an as-of join with `LATERAL` and with range join + `DISTINCT ON`; verify they agree and test the boundary and a probe before the first version.
**9.9** Build a resettable counter, show negative deltas, then write the reset-aware delta and verify against the known increments.
**9.10** Implement the EWMA recursively and in PL/pgSQL; compare.
**9.11** Clean up scratch objects and reset any planner settings you changed.

---

## 10. Incorrect examples

```sql
-- 1. A cap on session length cannot be expressed with a single gap flag
CASE WHEN ts - lag(ts) OVER w > interval '30 minutes' THEN 1 ELSE 0 END   -- no memory of the session start

-- 2. ::date on a timestamptz in an unknown session zone
SELECT placed_at::date, sum(total) FROM orders GROUP BY 1;

-- 3. Counting a calendar day as 24 hours
ts + interval '24 hours'          -- when you meant "tomorrow at the same time"

-- 4. Hiding the column from the index
WHERE date_trunc('month', placed_at AT TIME ZONE 'UTC') = '2024-09-01'

-- 5. Naive delta on a counter that can reset
reading - lag(reading) OVER (ORDER BY ts)

-- 6. GROUP BY only, then reading "no row" as "zero"
SELECT day, count(*) FROM events GROUP BY day;     -- missing days are absent, not zero

-- 7. Month-over-month that includes a partial month
-- 8. Division without NULLIF
(rev - prev) / prev
```

---

## 11. Common misconceptions

- "A window function can do any running calculation." It cannot use its own previous output.
- "The same query gives the same dates everywhere." `::date` and `date_trunc` on `timestamptz` depend on the zone of the session unless you state it.
- "A day is 24 hours." In `America/New_York` there were 23-hour and 25-hour days in 2024.
- "`date_bin` is `date_trunc` with a different width." It aligns to an origin you choose and knows nothing about months or DST.
- "An index lets any expression on the column be filtered quickly." The wrapped-column form used a sequential scan here.
- "A LATERAL probe is always the cheaper as-of join." It was **more** buffers than a range join against a tiny history table; with large histories the answer can change (not measured).
- "Month-over-month always compares like with like." October had 4 days of data.
- "A missing bucket means zero." Only if the business meaning says so.

---

## 12. Performance and security implications

- **Performance (buffers, not time):** the idle-timeout sessionization read the index once (1,423 buffers, no sort); the capped version ran **288** recursive iterations and, depending on the plan, either spilled sorts to temp files (825,768 temp blocks read), rebuilt a hash 288 times (628,864 buffers) or probed the index 288,120 times (1,151,545 buffers). The wrapped-column filter scanned about 1,280 buffers vs about 202 for the range predicate.
- **Correctness is the bigger risk:** wrong zone, partial period, reset counter and a threshold chosen by accident each silently change a number that someone will act on. Put the zone, threshold and period definition in the report's text.
- **Privacy:** event streams tied to a `user_id` are personal data; sessionization and retention analysis (Lesson 63) should respect retention limits, and aggregates reported in small groups can identify individuals (Lessons 48 and 49 cover access control and RLS).
- **Planner settings** such as `enable_hashjoin` are for experiments, not for production code; set them per session, never globally, and reset them (Lesson 35 covers reading plans).

---

## 13. Connections

- Lesson 5 (`generate_series`) · Lesson 7 (time zones, `date_trunc`) · Lesson 18 (recursion, LATERAL) · Lesson 20 (frames, moving averages) · Lesson 21 (sessionization basics, carry-forward) · Lesson 29 (PL/pgSQL) · Lesson 30 and 31 (indexes, expression indexes) · Lesson 32 (BRIN for time-ordered data) · Lesson 35 (`EXPLAIN`) · Lesson 45 (visibility map and `Heap Fetches`) · Lesson 47 (partitioning by time) · Lesson 55 (OLAP and time dimensions) · Lesson 61 (gaps and islands) · Lesson 63 (cohorts and retention) and Lesson 64 (historical state).

---

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Why can a plain gap flag plus running sum not implement "a session lasts at most 60 minutes"?
- **B2.** What is the difference between `interval '1 day'` and `interval '24 hours'` on a `timestamptz` in a DST zone?
- **B3.** Why does `GROUP BY day` not show days without events?

**Predict the output**
- **P1.** `SELECT date_bin('15 minutes', timestamptz '2024-01-01 00:20+00', timestamptz '2024-01-01 00:07+00');`
- **P2.** Local hours in `America/New_York` on 2024-11-03.
- **P3.** Readings `10, 25, 3, 9` for one counter that restarts at zero when it drops: the reset-aware deltas.
- **P4.** EWMA with alpha 0.5 for values `10, 20, 40` (first value as the seed).

**Query correction**
- **Q1.** This reports orders per day but days shift when run from another session: `SELECT placed_at::date, count(*) FROM orders GROUP BY 1`. Fix it for Bogota.
- **Q2.** This ignores the index on `placed_at`: `WHERE date_trunc('month', placed_at AT TIME ZONE 'UTC') = '2024-09-01'`. Rewrite it with a half-open range.
- **Q3.** This returns NULL for products with no price yet instead of dropping rows, but you want them dropped; the join is `LEFT JOIN LATERAL (...) x ON true`. Change it.

**Intermediate**
- **I1.** Write the daily-count calendar query that returns 0 for missing days and also reports how many days had no data.
- **I2.** Write an as-of join of orders to a `currency_rates(currency, valid_from, rate)` table, with the boundary rule stated.
- **I3.** Explain why October's -87.5% month-over-month is not a result, and write the guard.

**Advanced**
- **A1.** Compare, without running them, the work of A (LATERAL) and B (range join + `DISTINCT ON`) as the number of versions per key grows from 12 to 12,000, and say how you would test your prediction.
- **A2.** Design sessionization for a rule "30 minutes idle, 4 hours maximum, and a new session whenever `kind = 'login'`"; say which parts a window can do and which need state.
- **A3.** A dashboard shows a 7-day moving average. Specify how to make it correct when days are missing, when the series ends on a partial day and when users view it in different zones.

**Debugging challenges**
- **D1.** A report of "daily active users" shows 23 rows for 2024-03-10 in New York hourly data but 25 for 2024-11-03; the analyst thinks it is a bug. What is happening?
- **D2.** After a router firmware update, total bytes per day doubled. The query is `reading - lag(reading)`. Why?
- **D3.** A month-over-month chart ends with a huge drop in the current month. Why, and what do you change?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Whether row *n* starts a new session depends on where the current session started, which depends on earlier decisions; a lag-based flag has no memory of that. Use a recursive CTE or a loop (1.3).
**B2.** `'1 day'` keeps the wall-clock time (it moved 12:00 to 12:00 across the change); `'24 hours'` is elapsed time (12:00 became 13:00) (2.2).
**B3.** `GROUP BY` returns only buckets that have rows; use a calendar and `LEFT JOIN` (3).

**P1.** `2024-01-01 00:07:00+00` (the bucket from the 00:07 origin that contains 00:20) (2.1).
**P2.** 25 (2.2).
**P3.** First row has no previous (0 or NULL by your convention); `25 - 10 = 15`; `3 < 25` so the delta is `3`; `9 - 3 = 6`. Total 24 (5).
**P4.** `10`, then `0.5*20 + 0.5*10 = 15`, then `0.5*40 + 0.5*15 = 27.5` (6).

**Q1.** `SELECT (placed_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) FROM orders GROUP BY 1` (2.3, 2.4).
**Q2.** `WHERE placed_at >= '2024-09-01 00:00+00' AND placed_at < '2024-10-01 00:00+00'` (2.5).
**Q3.** Use `CROSS JOIN LATERAL` (or `JOIN LATERAL ... ON true`) so rows without a price disappear (4).

**I1.** `SELECT d::date, coalesce(e.n, 0) AS n, e.n IS NULL AS empty FROM generate_series(...) d LEFT JOIN (...) e ON e.day = d::date`, then `count(*) FILTER (WHERE empty)` in an outer query (3).
**I2.** `LEFT JOIN LATERAL (SELECT rate FROM currency_rates r WHERE r.currency = o.currency AND r.valid_from <= o.placed_at ORDER BY r.valid_from DESC LIMIT 1) x ON true`; the boundary is inclusive (`<=`) and an order before the first rate gets NULL (4).
**I3.** October has 4 days of data in this dataset; compare only complete months, or the same number of days, and flag the partial month (7).

**A1.** A reads a few index pages per probe regardless of history length; B produces about half the history per probe on average (30,311 rows for 5,000 probes at 12 versions), so its row count and sort work grow linearly with versions. Prediction: the crossover moves toward A as history grows. **Not measured here.** Test with generated histories at 12, 120, 1,200 and 12,000 versions per key and `EXPLAIN (ANALYZE, BUFFERS)` plus timed repeats on vacuumed tables (4).
**A2.** Idle timeout and "new session on login" are window-expressible (extend the flag with `OR kind = 'login'`); the 4-hour maximum from the start needs state, so use the recursive or loop form, applied after the flag-based pre-segmentation to shorten the recursion (1.3, 1.4; the combination was not run here).
**A3.** Join a calendar so missing days exist (decide zero vs unknown); use `RANGE` with `INTERVAL '6 days' PRECEDING` for a calendar window or fill the days then use `ROWS` (Lesson 20); exclude or flag the partial last day; compute the day boundaries in an explicit zone per viewer or fix one zone for the dashboard (2, 3, Lesson 20).

**D1.** DST: the local day of 2024-03-10 has 23 hours and 2024-11-03 has 25, so counts of hourly rows follow (2.2). A query that assumes 24 hours is wrong, not the data.
**D2.** The counter restarted, so `reading` dropped and the difference was negative or, if the firmware changed the unit/start, the baseline moved; use the reset-aware rule or an explicit restart marker (5).
**D3.** The current month is partial; compare complete months only or flag it (7).

</details>

---

## 15. Interview preparation

**Q1. "How would you sessionize events?"** Flag rows whose gap exceeds a threshold and take a running sum per user; state the threshold and the tiebreak; note sensitivity (5 minutes gave 255,326 sessions, 30 minutes 90,587 on my data). *Evaluates:* technique and judgment.
**Q2. "What can't a window function do for sessions?"** Rules that depend on the session's start (maximum length) need row-by-row state: recursive CTE or procedural code. *Evaluates:* limits.
**Q3. "How do time zones break daily reports?"** `::date` and `date_trunc` on `timestamptz` use the session zone; DST days are 23 or 25 hours; month totals shift (1,499 orders moved here). State the zone. *Evaluates:* correctness.
**Q4. "`interval '1 day'` or `'24 hours'`?"** Calendar vs elapsed time; they differ across DST. *Evaluates:* precision.
**Q5. "How do you handle counter resets?"** Treat a drop as a restart (delta is the new reading) only if that matches the device; prefer an explicit restart marker; know the blind spot. *Evaluates:* data reasoning.
**Q6. "What is an as-of join?"** The value in force at a moment: newest version with `valid_from <= t`; implement with LATERAL or a range join; define the boundary. *Evaluates:* temporal modeling.
**Q7. "Why not filter `date_trunc(...) = x` in WHERE?"** It hides the column from a plain index; use a half-open range. *Evaluates:* indexing.
**Q8. "What would you refuse to claim from this lesson's numbers?"** Timings, behavior on real traffic, and large-history as-of performance. *Evaluates:* honesty about evidence.

---

## 16. Practical challenge

Build a small **analytics module** on a synthetic event stream (at least 200,000 events, 1,000 users):

1. **Sessions:** idle-timeout sessions with an index-supported plan, plus a capped variant; report session counts for at least four thresholds and the events whose session start changes under the cap.
2. **Daily and monthly activity** in two stated zones (one with DST), with a calendar, partial-period flags and the number of events that change month between zones.
3. **An as-of join** from events to a versioned attribute (plan tier or price), verified against a second method and tested at the boundary and before the first version.
4. **A counter metric** with resets and the reset-aware delta, verified against known increments.
5. **A smoothed series** (EWMA) verified against a PL/pgSQL loop.
6. For each query, `EXPLAIN (ANALYZE, BUFFERS)` totals, and a list of what you did **not** measure.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson (PostgreSQL 16.15):** the synthetic event stream (288,120 events, 2,000 users); idle-timeout sessionization (90,587 sessions) and threshold sensitivity (5, 15, 30, 60, 120 minutes); the capped recursive variant (111,037 sessions, 50,372 events with a different session start) and three plan shapes for it; `date_bin` and `date_trunc` with zones; DST day lengths for New York (23 and 25 hours) and three Bogota days; `'1 day'` vs `'24 hours'`; the `::date` trap; UTC vs Bogota months (1,499 orders move); range vs wrapped predicate plans; calendar gap filling; the as-of join two ways (5,000 probes, 0 differences, 15,032 vs 40 buffers); counter deltas (9 restarts, 78,616 total vs 19,245 naive); EWMA recursive vs PL/pgSQL (0 difference); a clamped balance; month-over-month with a partial month and no YoY data.

**Not run:** any timing; large version histories for the as-of join; per-user PL/pgSQL sessionization for the capped rule; a restart that lands above the previous reading; `date_bin` with DST zones; other time zones or tzdata versions; real (non-synthetic) event distributions; BRIN or partitioned storage for the stream.

A good answer states every threshold, zone and boundary, verifies each query against a second method or a known truth, reports buffers and plan shapes rather than timings, and lists what was not measured.

</details>

---

## 17. Key takeaways

- **Idle-timeout sessionization** is two window nodes over an index-ordered scan (**1,423 buffers**, no sort): **90,587 sessions** at 30 minutes; the count was **255,326 / 189,528 / 90,587 / 24,010** at 5 / 15 / 30 / 60 minutes (synthetic data).
- **A maximum session length** needs state from the session's start: a recursive CTE with **288 iterations** gave **111,037 sessions**, **50,372 events** moved, and plans costing **825,768 temp blocks read**, **628,864 buffers** or **1,151,545 buffers** depending on the join. Nothing was timed.
- **Days are not always 24 hours:** New York had **23-hour** (2024-03-10) and **25-hour** (2024-11-03) local days; `'1 day'` keeps the clock time, `'24 hours'` does not.
- **State the zone:** UTC vs Bogota moved **1,499** Meridian orders to a different month; `::date` on a `timestamptz` gave the wrong local day in a different-zone session.
- **Use ranges, not wrapped columns:** index-only scan with 141 + 61 buffers vs parallel seq scan with 1,280.
- **Calendars:** 25 of 30 days were empty for one user; decide zero vs unknown.
- **As-of joins:** LATERAL (15,032 buffers) and range join + `DISTINCT ON` (40 buffers) agreed on all 5,000 probes; the cheaper one flips with history size (**not measured**).
- **Counters:** reset-aware deltas gave **78,616**, the true total, versus **19,245** naive; a restart landing above the previous reading is invisible to the rule.
- **State-dependent calculations** (EWMA, clamped balance) need recursion or a loop; the recursive EWMA matched a PL/pgSQL loop with **0** difference; the clamp changed the final balance by exactly **77,039.20**.
- **Partial and missing periods** break comparisons: October's **-87.5%** was 4 days of data, and **0** months had a prior year for YoY.

---

## 18. References

- PostgreSQL: date/time functions (`date_trunc`, `date_bin`, `AT TIME ZONE`, `generate_series`) <https://www.postgresql.org/docs/current/functions-datetime.html>; date/time types and `interval` arithmetic <https://www.postgresql.org/docs/current/datatype-datetime.html>; set-returning functions <https://www.postgresql.org/docs/current/functions-srf.html>
- PostgreSQL: window functions <https://www.postgresql.org/docs/current/functions-window.html>; window function calls and frames <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS>; `WITH` queries (recursion) <https://www.postgresql.org/docs/current/queries-with.html>; `SELECT` (`LATERAL`, `DISTINCT ON`) <https://www.postgresql.org/docs/current/sql-select.html>
- PostgreSQL: PL/pgSQL control structures <https://www.postgresql.org/docs/current/plpgsql-control-structures.html>; planner method configuration (`enable_hashjoin`, `enable_mergejoin`) <https://www.postgresql.org/docs/current/runtime-config-query.html>; `EXPLAIN` <https://www.postgresql.org/docs/current/using-explain.html>; visibility map <https://www.postgresql.org/docs/current/storage-vm.html>
- The sessionization thresholds, plan comparisons and as-of results come from this lesson's own runs on synthetic data and Meridian; no external benchmark is cited.
