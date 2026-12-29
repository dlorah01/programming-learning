---
layout: default
title: "Lesson 63 — Cohort, Retention and Funnel Analysis"
---

# Lesson 63 — Cohort, Retention and Funnel Analysis

**Module 22 — Advanced SQL Problem Solving** · Lesson 3 of 4
**Prerequisites:** [Lesson 11](11_aggregates_group_by_having.md) (`FILTER`, aggregates), [Lesson 14](14_outer_semi_anti_joins.md) (outer and anti joins), [Lesson 18](18_recursive_ctes_lateral.md) (LATERAL), [Lesson 21](21_window_analytics_patterns.md) (window patterns, `lag`), [Lesson 55](55_oltp_olap_dimensional_modeling.md) (analytical modeling), [Lesson 61](61_hierarchies_gaps_islands_dedup.md) (islands, deduplication), [Lesson 62](62_sessionization_time_series.md) (time zones, calendars, partial periods).
**Next:** Lesson 64 — Inventory, Financial Calculations, Historical State and Data Reconciliation (see [roadmap](00_roadmap.md)).

**Scope:** three analyses that look simple and are easy to get **silently wrong**.

1. **Cohort retention:** define the cohort, the activity and the period, then build the matrix **with the not-yet-observed cells left empty** (not zero).
2. **Retention variants and user movement:** "active in exactly month *k*" vs "active in *k* or later" vs "ever active by *k*"; classifying each month's users as **new, retained, resurrected, churned** with identities that prove the numbers.
3. **Funnels:** counting users who completed steps **in order**, four methods that must agree (and a small case where two of them do not), conversion windows, skipped steps.

**About the outputs:** every output was produced on the lab's **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`) in `psql`, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Side effects, all reversed: the cluster was **found stopped at the start of the lesson and restarted** with the lab's start script (data intact); all experiments lived in scratch schema `k` (dropped); I set three planner settings (`enable_indexonlyscan`, `enable_indexscan`, `enable_bitmapscan`) to `off` for one plan check in 7 and reset them (afterwards `enable_indexscan` shows `on`; that plan did not change). Afterwards: no schema `k`, 200,000 orders, `wal_level` `replica`, no stray sessions, session time zone back to `America/Bogota`. Meridian's tables were only read. **Meridian is a poor dataset for cohort and funnel analysis** (section 2 explains exactly why, with numbers), so retention matrices and funnels use **synthetic data** that I generated with `random()` after `setseed`; I report its shape, and exact numbers will differ if you regenerate it. **I made no timing measurements**; performance is buffer counts and plan shapes. Two things I got wrong first are described where they occur (funnel generator, section 6).

---

## 0. Retrieval warm-up

1. In Lesson 62, why must a retention report state its time zone?
2. In Lesson 62, what does a `GROUP BY` fail to return, and how do you fix that?
3. In Lesson 61, what does `n - dense_rank()` identify?
4. Predict: for a cohort that signed up last month, should its "month 3 retention" be 0% or empty? (Answer in 3.2.)

---

## 1. Define before you query

Every cohort or funnel number rests on four definitions. Write them down first; changing any one changes the answer.

| Definition | Examples | Why it matters |
|---|---|---|
| **Cohort** | signup month; first-order month; first-purchase week | Meridian: 14 signup cohorts but **one** first-order cohort (section 2) |
| **Activity** | any order; a paid order; any event | A pending or cancelled order may or may not count |
| **Period** | calendar month; 7-day window from signup | Calendar months of different length and a **partial current month** distort curves |
| **Zone and boundary** | UTC vs a local zone; month start inclusive | Lesson 62: the zone moved 1,499 Meridian orders to another month |

Retention itself has several readings: **exact** (active in period *k*), **rolling / unbounded** (active in period *k* **or later**), and **cumulative** ("ever active by *k*", which can only rise). They answer different questions and are compared in section 4.

---

## 2. Meridian is not a cohort dataset (what the data says)

Facts observed on Meridian **[16.15]**, months in UTC:

- **Signup cohorts** (`customers.created_at`): **14** cohorts, from 2023-01 (743 customers) to 2024-02 (497).
- **Orders before signup:** **2,310 orders** (for **1,022 customers**, which is *every customer whose first order is before signup*) were placed **before** the customer's `created_at`, between **6 minutes** and **51 days 6 h 14 min** earlier. A cohort-by-signup analysis must decide what to do with them (drop, clamp to offset 0, or fix the source); silently producing a month index of -1 for them is the worst option. Month indexes of orders relative to signup ran from **-1 (1,111 orders)** to **21 (203 orders)**.
- **First-order cohorts:** all **10,000** customers placed their first order in **2024-01 (UTC)**: a **single** cohort. (In the Bogota zone there are **two** first-order months, December 2023 and January 2024, because of the five-hour offset.)
- **Activity pattern:** every customer is active in **consecutive months** (Lesson 61: 10,000 islands, 0 gaps).

So retention by months since first order is **100.0% for offsets 0 to 8** and **25.6%** (2,560 customers) at offset 9. That 25.6% is **not churn**: offset 9 is October 2024, and the data ends on **2024-10-04 18:40 UTC**, so the month is **partial**. A naive chart would show a cliff that is an artifact of where the data stops. This is the central lesson of cohort analysis: **never plot the last, incomplete period as if it were observed**.

Data like this teaches the *queries*, not the *shape of real retention*. For realistic curves the rest of this lesson uses a synthetic stream.

---

## 3. The retention matrix

**Synthetic data [16.15]:** `us(user_id, signup_m)` with **6,000 users** signing up uniformly across **2024-01 to 2024-12** (cohort sizes **474 to 521**), and `sact(user_id, m)` with one row per user per active month: **26,999 rows** over **14 months** (2024-01 to 2025-02). Activity is a Markov chain: a user is active in their signup month; afterwards active with probability **0.75** if active the previous month and **0.12** if not. I treat **2025-02 as the last complete month**.

### 3.1 The query

```sql
WITH sz AS (SELECT signup_m, count(*) AS size FROM us GROUP BY 1),
cnt AS (
  SELECT u.signup_m,
         (extract(year from a.m)*12 + extract(month from a.m)
        - extract(year from u.signup_m)*12 - extract(month from u.signup_m))::int AS k,
         count(*) AS n
  FROM us u JOIN sact a USING (user_id) GROUP BY 1, 2),
grid AS (SELECT s.signup_m, s.size, g AS k FROM sz s, generate_series(0, 8) g)
SELECT grid.signup_m, grid.size, grid.k,
       CASE WHEN grid.signup_m + grid.k * interval '1 month' > date '2025-02-01'
            THEN NULL                                   -- not yet observed
            ELSE round(100.0 * coalesce(cnt.n, 0) / grid.size, 1) END AS pct
FROM grid LEFT JOIN cnt ON cnt.signup_m = grid.signup_m AND cnt.k = grid.k;
```

Observed percentages for offsets 0 to 8 (`.` is a not-yet-observed cell) **[16.15]**:

| Cohort | Size | k=0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2024-01 | 521 | 100.0 | 74.9 | 61.6 | 50.9 | 43.6 | 39.9 | 42.8 | 37.4 | 37.2 |
| 2024-06 | 517 | 100.0 | 75.2 | 59.6 | 49.5 | 42.7 | 41.0 | 38.7 | 38.5 | 35.8 |
| 2024-12 | 491 | 100.0 | 72.9 | 59.5 | . | . | . | . | . | . |

Cohort **2024-12** has only **3 observed cells** (December, January, February). The curves flatten around 36 to 40% for the older cohorts, which matches the chain's long-run active fraction (a property of my generator: 0.12 / (0.12 + 0.25)), not a general truth.

### 3.2 Why the grid and the NULL matter

Two mistakes I tested on cohort 2024-12 **[16.15]**:

- **No grid:** a plain `GROUP BY` produced exactly **3 cells** (offsets 0 to 2) and nothing for later offsets; a cohort with a real **zero** in an *observed* month would also be silently absent. The `generate_series` grid makes every cell exist.
- **Zero-filling the unobserved cells:** treating "no rows" as 0 gave **0.0%** for offsets 3, 4 and 5, which reads as "everyone churned" when those months simply have not happened yet. The `CASE ... THEN NULL` guard is what separates **observed zero** from **not observed**.

So the answer to warm-up 4: **empty** (NULL).

---

## 4. Three retention definitions

For the Meridian cohort (January 2024, 10,000 customers) around the end of activity **[16.15]**:

| k | Active exactly in k | Active in k or later | Ever active by k | Cohort size |
|---|---|---|---|---|
| 6 | 10,000 | 10,000 | 10,000 | 10,000 |
| 7 | 10,000 | 10,000 | 10,000 | 10,000 |
| 8 | 10,000 | 10,000 | 10,000 | 10,000 |
| 9 | 2,560 | 2,560 | 10,000 | 10,000 |
| 10 | 0 | 0 | 10,000 | 10,000 |

- **Exact** and **or later** agree here only because no customer has a gap. With resurrections they **would** differ: "or later" credits a user at offset *k* even if inactive in *k* but back at *k+2*. I did **not** compute the three variants on the synthetic data; this follows from the definitions.
- **Cumulative ("ever active by k")** never decreases; it shows acquisition coverage, not retention. At offset 10 it says 10,000 while nobody is active. Do not call it retention.
- Pick one definition per report, name it in the title, and keep it consistent between charts.

---

## 5. New, retained, resurrected, churned

Per month, classify each user relative to their own previous month. In the synthetic data **[16.15]** (the `lag(active)` runs over a calendar of months from the user's signup, so inactive months exist as rows):

| Month | New | Retained | Resurrected | Churned | Active total |
|---|---|---|---|---|---|
| 2024-01 | 521 | 0 | 0 | 0 | 521 |
| 2024-02 | 481 | 390 | 0 | 131 | 871 |
| 2024-06 | 517 | 1,216 | 106 | 388 | 1,839 |
| 2024-12 | 491 | 2,052 | 316 | 653 | 2,859 |
| 2025-01 | 0 | 2,150 | 364 | 709 | 2,514 |
| 2025-02 | 0 | 1,886 | 414 | 628 | 2,300 |

```sql
SELECT m,
  count(*) FILTER (WHERE active AND m = signup_m)                       AS new_users,
  count(*) FILTER (WHERE active AND m > signup_m AND prev_active)       AS retained,
  count(*) FILTER (WHERE active AND m > signup_m AND NOT prev_active)   AS resurrected,
  count(*) FILTER (WHERE NOT active AND prev_active)                    AS churned,
  count(*) FILTER (WHERE active)                                        AS active_total
FROM (SELECT *, lag(active) OVER (PARTITION BY user_id ORDER BY m) AS prev_active FROM st) l
GROUP BY m;
```

**Identities that prove the table [16.15]:** for every month `active = new + retained + resurrected` (**0** violations), and for every consecutive pair `active(previous month) = retained + churned` (**0** violations); the total of `active_total` over all months is **26,999**, equal to the **26,999** rows of `sact`. These checks would have caught the quick-and-wrong version: counting as "retained" every user active this month who was **ever** active before gave **2,300** for 2025-02, whereas the correct split is **1,886 retained + 414 resurrected = 2,300**. "Churned" here means "active last month, not this month" (one month of inactivity), which is a definition, not a fact; a 3-month rule gives different numbers.

---

## 6. Funnels

**Synthetic events [16.15]:** `fe(id, user_id, step, ts)`, **20,000 users**, **48,919 events**, steps `view → cart → checkout → purchase`. Built-in messiness: **repeat views** (about 30% of users), **cart before first view** (about 5%, for example arriving from an email link), **purchase without a checkout event** (about 3%), and **slow** users (about 10%) who take more than 7 days between steps. My **first** generator drew the checkout and purchase times independently of the cart time, so many users "checked out" before carting and the ordered funnel collapsed (1,655 reached checkout); I discarded it and rebuilt the times sequentially (cart, then checkout after it, then purchase after it). Everything below is from the rebuilt data.

### 6.1 Four methods

| Method | View | Cart | Checkout | Purchase |
|---|---|---|---|---|
| **1. Naive:** distinct users per step, order ignored | 20,000 | 11,472 | 6,705 | 4,774 |
| **2. First occurrence:** `min(ts) FILTER (WHERE step=...)`, require `tv < tc < tk < tp` | 20,000 | 10,439 | 6,359 | 4,458 |
| **3. Greedy sequential:** each step's earliest event **after** the previous matched event (LATERAL chain) | 20,000 | 10,439 | 6,359 | 4,458 |
| **4. Regex** over each user's ordered path (`'view.*cart.*checkout.*purchase'`) | 20,000 | 10,439 | 6,359 | 4,458 |

Methods 2, 3 and 4 agree on this data; Method 1 **overcounts**. The cart difference, **1,033** (11,472 vs 10,439), is exactly the number of users whose first cart is **before** their first view. At the purchase step, Method 1 also counts the **74 purchasers who have no checkout event** (skipped step), which a four-step funnel must not count as completing step 3.

```sql
-- Method 3: greedy sequential
SELECT v.user_id, v.t1, c.t2, k.t3, p.t4
FROM (SELECT user_id, min(ts) AS t1 FROM fe WHERE step = 'view' GROUP BY 1) v
LEFT JOIN LATERAL (SELECT min(ts) AS t2 FROM fe WHERE fe.user_id = v.user_id AND step = 'cart'     AND ts > v.t1) c ON true
LEFT JOIN LATERAL (SELECT min(ts) AS t3 FROM fe WHERE fe.user_id = v.user_id AND step = 'checkout' AND ts > c.t2) k ON true
LEFT JOIN LATERAL (SELECT min(ts) AS t4 FROM fe WHERE fe.user_id = v.user_id AND step = 'purchase' AND ts > k.t3) p ON true;
```

**Where Methods 2 and 3 differ.** My data never produced a user with a cart **both before and after** the first view, so on it they agreed. I built a five-row test: user 1 has `cart, view, cart`; user 2 has `view, cart`. Results **[16.15]**: Method 2 says user 1 **did not** reach cart (`tv < tc` is false because the *first* cart precedes the view), Method 3 says **yes** (a cart exists after the view), and Method 4's regex says **yes** (`cart,view,cart` matches `view.*cart`). **Methods 3 and 4 follow "completed the steps in order, using later events when needed"; Method 2 requires the first occurrence of each step to be ordered**, which is stricter and sometimes wrong. Decide which rule the business means, and test the edge case.

### 6.2 Conversion and windows

Method 3 step conversion **[16.15]**: view → cart **52.2%**, cart → checkout **60.9%**, checkout → purchase **70.1%**, overall **22.3%** (4,458 of 20,000).

A **conversion window** ("completed within 7 days of the first view"): with the matched times `t1 < t2 < t3 < t4` the cumulative form is `tN <= t1 + interval '7 days'` for each step. Observed: view 20,000, cart 10,439, checkout **5,705**, purchase **4,006** (the 10% "slow" users fall out at the later steps). Because the times are increasing, the last step's condition implies the earlier ones, but write each step's condition so the funnel table is monotone and readable.

### 6.3 Cost of the methods

Buffers **[16.15]** (copy never vacuumed; each LATERAL probe is an index scan on `(user_id, ts, id)`):

- **Method 3** (three probes per user, 20,000 users): **137,849 shared buffers**, of which the three probe levels cost about **74,458**, **38,919** and **24,112** (shrinking as fewer users reach each step).
- **Method 4** (one `GroupAggregate` over an index scan that delivers events in `(user_id, ts, id)` order, with the regex as a filter): **42,656 buffers**, 4,458 users kept.

Method 4 did less work here, but it only expresses a plain "steps appear in order" funnel; windows, per-step conditions (for example `kind = 'purchase' AND amount > 0`) and step timestamps are much easier in Method 3. As always, state the rule first, then choose; **no timings were taken**.

---

## 7. Roll-ups, time zones and cost

- **Activity roll-up on Meridian orders** (customer-month in **UTC**): a `HashAggregate` over a sequential scan of 200,000 rows, **1,280 buffers**, **92,560** customer-months. Lesson 61 reported **92,615** because that session grouped in the **Bogota** zone: the zone changes the cohort table itself (Lesson 62). After `VACUUM (ANALYZE)`, an expression index `(customer_id, date_trunc('month', placed_at AT TIME ZONE 'UTC'))` (4,392 kB vs a 10 MB table) existed, but the planner **still chose the sequential scan** plus hash aggregate; I did not force the index, so I cannot say whether it would be cheaper. Forcing the index off changed nothing (the plan was already a sequential scan).
- For repeated dashboards, store the roll-up (a materialized view or a customer-month fact table, Lessons 27 and 55) and **refresh it on a schedule**; recompute from events only for audits.
- **Privacy:** cohort and funnel tables are built from per-person events. Small cohorts (a few users) can identify individuals; apply minimum-size rules and the access controls of Lessons 48 and 49.

---

## 8. Meridian applications

- **Customer retention report:** define cohort = first-order month, activity = any non-cancelled order, period = calendar month in a stated zone; exclude or flag the partial last month; Meridian today yields one cohort at 100%, so the report is trivially correct and uninformative (the queries are ready for real data).
- **Data-quality check before any cohort work:** count orders placed before the customer was created (2,310 here) and decide a rule.
- **Order-status funnel:** Meridian stores only the **current** `status` per order (paid, shipped, pending, cancelled), with **no status history**, so a created → paid → shipped funnel cannot be built from it; a status-change log (Lesson 24 audit pattern, Lesson 54 events) would be needed. Not run, no such table exists.
- **Marketing funnel (design):** a `web_events(user_id, step, ts)` table indexed by `(user_id, ts)`, Method 3 for windowed funnels.

---

## 9. Hands-on

**9.1** Profile your data first: cohort sizes, orders before signup, first and last timestamps, and whether the last month is complete.
**9.2** Build the retention matrix with a `generate_series` grid and a NULL guard for unobserved cells; also build the no-grid and zero-filled versions and compare.
**9.3** Compute exact, "or later" and cumulative retention for one cohort.
**9.4** Classify users each month as new, retained, resurrected, churned and verify both identities and the total against the raw table.
**9.5** Write the funnel four ways and compare counts.
**9.6** Build the five-row test where first-occurrence and greedy methods disagree.
**9.7** Add a 7-day conversion window and a skipped-step case.
**9.8** Compare `EXPLAIN (ANALYZE, BUFFERS)` for the LATERAL funnel and the regex funnel.
**9.9** Clean up scratch objects and reset any planner settings you changed.

---

## 10. Incorrect examples

```sql
-- 1. Zero-filling unobserved cells
coalesce(n, 0) / size                       -- the current and future months become 0%

-- 2. Including the partial current month in a trend
-- 3. Counting 'retained' as anyone active now who was active before (includes resurrected)

-- 4. Funnel by distinct users per step, ignoring order
count(DISTINCT user_id) FILTER (WHERE step = 'purchase')

-- 5. Cohort by signup date when orders can pre-date the signup
-- 6. Mixing time zones between the cohort table and the activity table
-- 7. Calling "ever active by k" retention
-- 8. Percent of the wrong denominator: dividing by active users instead of cohort size
```

---

## 11. Common misconceptions

- "A `GROUP BY` gives the full matrix." It gives only cells that have rows.
- "0% and empty are the same." 0% is an observation; empty means not observed yet.
- "Retention always falls." The cumulative form rises, and resurrections raise exact retention.
- "A funnel is a count of users per step." It is a count of users who completed the steps **in order** (and maybe within a window).
- "Order is guaranteed by step names." Events arrive out of order, repeat and skip.
- "The first occurrence defines the path." It can reject a user whose later events complete the funnel (section 6.1).
- "A drop in the last bar means churn." It may be the partial month (25.6% at Meridian's October).
- "Cohort analysis needs a cohort column." It needs a **defined cohort rule**, and the data must support it (Meridian has one first-order cohort).

---

## 12. Performance and security implications

- **Performance (buffers, not time):** recomputing the monthly roll-up scanned **1,280 buffers** for 200,000 orders; the three-level LATERAL funnel cost **137,849 buffers** for 20,000 users against **42,656** for the regex form, and both depended on an index ordered by `(user_id, ts, id)`. Pre-aggregating once is the usual remedy for repeated reports.
- **Correctness:** wrong zone, partial period, wrong denominator and zero-filled cells change numbers that drive decisions; put definitions in the report and run identity checks.
- **Privacy and access:** event streams are personal data (Lesson 49); suppress tiny cohorts, limit who can query raw events, and honor retention and deletion rules before building long-lived roll-ups.

---

## 13. Connections

- Lesson 11 (`FILTER`) · Lesson 14 (anti joins) · Lesson 18 (LATERAL) · Lesson 21 (`lag`, window patterns) · Lesson 24 (audit and history) · Lesson 27 (materialized views) · Lesson 35 (`EXPLAIN`) · Lesson 48 and 49 (access, privacy) · Lesson 54 (events, CDC) · Lesson 55 (fact tables) · Lesson 61 (islands) · Lesson 62 (zones, calendars, partial periods) · Lesson 64 (historical state and reconciliation).

---

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the four definitions you must fix before a cohort report.
- **B2.** What is the difference between exact retention and "ever active by k"?
- **B3.** Why is an empty cell different from a 0% cell?

**Predict the output**
- **P1.** A cohort of 200 users. In month 1, 150 are active; in month 2, 90 are active, of whom 20 were inactive in month 1. How many are retained, resurrected and churned in month 2 (churned relative to month 1)?
- **P2.** User events in order: `view, view, cart, purchase`. Does Method 3 (greedy sequential) say the user completed `view → cart → checkout → purchase`?
- **P3.** User events: `cart, view`. Does the funnel `view → cart` count this user under Method 2 and under Method 3?
- **P4.** A cohort signed up in January; the last complete month is March. Which offsets are observed (offset 0 = January)?

**Query correction**
- **Q1.** This report shows 0% retention for the newest cohort at later offsets: `coalesce(n, 0) * 100.0 / size`. Fix it.
- **Q2.** "Retained" is computed as `active AND m > signup_m`. Fix it so resurrected users are separated.
- **Q3.** This funnel uses `count(DISTINCT user_id) FILTER (WHERE step = 'purchase')` and shows 4,774 purchases against 4,458 completions. Explain the difference and fix the query.

**Intermediate**
- **I1.** Write the query that counts orders placed before their customer's signup and lists the customers affected, and propose two ways to treat them.
- **I2.** Extend the movement table with "reactivated after 3 or more inactive months" and say which identity still holds.
- **I3.** Write the funnel with a 7-day window measured from each user's *first view*, and explain how it changes if measured from the *previous step*.

**Advanced**
- **A1.** A weekly cohort report must be refreshed daily over 500 million events. Design the roll-up tables, the refresh strategy and the checks that detect a bad refresh.
- **A2.** Design a funnel for steps that can repeat and loop (for example `cart → remove → cart → checkout`) and state what "completed" means.
- **A3.** Explain how time zones, partial periods and late-arriving events each corrupt a retention matrix and how you detect each.

**Debugging challenges**
- **D1.** A new cohort's retention curve drops to zero after month 1 on the dashboard, but support says the users are active. What happened?
- **D2.** A funnel report shows more purchases than checkouts. Why?
- **D3.** Retention for the same cohort differs by 1 to 2 points between two reports. Name three causes.

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Cohort rule, activity rule, period, and zone/boundary (1).
**B2.** Exact counts users active in period k; "ever active by k" counts users active in any period up to k and never decreases (4).
**B3.** 0% is an observed zero; empty means that period has not been observed yet (3.2).

**P1.** Active in month 2 = 90; resurrected = 20 (inactive in month 1); retained = 70; churned = 150 − 70 = 80 (users active in month 1 and not in month 2) (5).
**P2.** No, there is no checkout and no purchase after a checkout (6.1).
**P3.** Method 2: no (the first cart precedes the view; `tv < tc` fails). Method 3: no, there is no cart **after** the view. Both say no here; they differ only when a later cart exists (6.1).
**P4.** Offsets 0, 1, 2 (January, February, March) (3).

**Q1.** `CASE WHEN cohort_month + k * interval '1 month' > last_complete_month THEN NULL ELSE round(100.0 * coalesce(n, 0) / size, 1) END` over a `generate_series` grid (3.1).
**Q2.** Add `prev_active`: retained = `active AND m > signup_m AND prev_active`; resurrected = `... AND NOT prev_active` (5).
**Q3.** The naive count includes users who purchased without the earlier steps (74 skipped checkouts) or out of order; use the ordered methods (6.1).

**I1.** `SELECT o.customer_id, count(*) FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.placed_at < c.created_at GROUP BY 1`; treat by clamping to the signup cohort offset 0, or by cohorting on first order instead; also report them to the data owner (2).
**I2.** Add a `max` of consecutive inactive months before returning (needs islands of inactivity, Lesson 61); identity 1 still holds if "reactivated" is a subset of resurrected (5).
**I3.** Measure each step against `t1 + interval '7 days'` (from first view). From the previous step use `t2 <= t1 + 7d`, `t3 <= t2 + 7d`, `t4 <= t3 + 7d`, which allows a longer total time (6.2).

**A1.** Daily event roll-up by user and day (or user and week) plus a cohort table keyed by `(cohort, k)`; refresh incrementally for new days; checks: identities (active = new + retained + resurrected), totals equal source counts, no cell for unobserved periods, stable cohort sizes; keep the zone and rule definitions in the table name or metadata (5, 7).
**A2.** Define the rule (for example, the last cart in the path leads to checkout, or an ordered subsequence); the regex and greedy forms accept repeats, while a strict-path rule needs a state machine or exact path matching; state the rule on the chart (6.1).
**A3.** Zones shift events across period boundaries (1,499 orders moved at Meridian); partial periods create fake cliffs (25.6%); late events change past cells after the report ran. Detect by recomputing in another zone, flagging incomplete periods, and comparing a snapshot against a recomputation (2, 3, Lesson 62).

**D1.** Unobserved or partial months were zero-filled instead of NULL, or the grid is missing and the chart plots absent cells as 0 (3.2).
**D2.** The report counts distinct users per step without order or skipped-step checks (6.1).
**D3.** Different time zone or month boundary; different activity rule (cancelled orders counted or not); different retention definition (exact vs or later) or denominator (4, 1).

</details>

---

## 15. Interview preparation

**Q1. "How do you build a retention matrix?"** Define cohort, activity and period; roll up activity per user per period; join to a cohort-by-offset grid; divide by cohort size; leave unobserved cells NULL. *Evaluates:* method and rigor.
**Q2. "Why not zero-fill future months?"** An unobserved cell is not an observed zero; zero-filling fakes a collapse. *Evaluates:* censoring awareness.
**Q3. "Retained vs resurrected?"** Retained was active the previous period too; resurrected was inactive then and came back; verify with `active = new + retained + resurrected` and `previous active = retained + churned`. *Evaluates:* definitions and checks.
**Q4. "How do you count a funnel properly?"** Ordered completion per user (greedy sequential, or a path regex for plain order), optional window, a rule for skipped and repeated steps. *Evaluates:* ordering.
**Q5. "When do first-occurrence and greedy methods differ?"** When a user has a step before the previous step's first occurrence and again after it. *Evaluates:* edge cases.
**Q6. "How would you speed up repeated cohort reports?"** Pre-aggregate user-period activity, refresh incrementally, check identities. *Evaluates:* production thinking.
**Q7. "What can go wrong with time?"** Zones, partial periods, late events, day boundaries. *Evaluates:* time hygiene.
**Q8. "What would you not claim from this lesson?"** Real retention shapes (the data is synthetic), timings, and the behavior of the Meridian data as typical. *Evaluates:* honesty about evidence.

---

## 16. Practical challenge

Build a **cohort and funnel module** on a synthetic stream (at least 5,000 users and 100,000 events over at least 12 months):

1. Profile the data (cohort sizes, first and last timestamps, anomalies such as events before signup) and write the four definitions.
2. A **retention matrix** with a grid and NULL for unobserved cells, plus exact, "or later" and cumulative variants for one cohort.
3. A **movement table** (new, retained, resurrected, churned) with both identities and a total check.
4. A **funnel** of four steps with Methods 1 to 4, a 7-day window, and a test case where first-occurrence and greedy methods disagree.
5. Time-zone and partial-period checks: recompute in a second zone and report how many users or events change cohort or month.
6. `EXPLAIN (ANALYZE, BUFFERS)` totals for the roll-up and the funnel, and a list of what you did **not** measure.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson (PostgreSQL 16.15):** Meridian profiling (14 signup cohorts, 2,310 orders before signup for 1,022 customers, one first-order cohort of 10,000, 100% retention to offset 8 and 25.6% at the partial month); the synthetic 6,000-user stream (26,999 activity rows, matrix for three cohorts, no-grid and zero-filled mistakes, exact / or later / cumulative on the Meridian cohort); the movement table with both identities and the raw-total check; the 20,000-user funnel (48,919 events) with four methods, the five-row disagreement test, a 7-day window, skipped steps (74), and two plans (137,849 vs 42,656 buffers); the Meridian roll-up plan (1,280 buffers, 92,560 vs 92,615 customer-months by zone) and an expression index that the planner did not choose.

**Not run:** timings; real user behavior; late-arriving events; repeated or looping funnel steps; per-step attribute conditions; incremental roll-up refresh; forced use of the expression index; weekly cohorts; large volumes; per-user PL/pgSQL funnels.

A good answer states every definition and zone, leaves unobserved cells NULL, proves its tables with identities and a second method, includes an edge-case test, reports buffers rather than timings, and lists what was not tested.

</details>

---

## 17. Key takeaways

- **Define cohort, activity, period and zone first**; changing the zone alone changed Meridian's customer-month count from **92,615** (Bogota) to **92,560** (UTC).
- **Meridian is not a cohort dataset:** **one** first-order cohort of **10,000**, **100%** retention to offset 8, and **2,310 orders before signup** for **1,022** customers.
- **25.6% at offset 9 is the partial month** (data ends 2024-10-04), not churn.
- **Retention matrices need a grid and NULLs:** the no-grid version had only **3** cells for cohort 2024-12, and zero-filling showed **0.0%** for months that had not happened.
- **Exact, "or later" and cumulative retention answer different questions;** cumulative never decreases.
- **Movement identities:** `active = new + retained + resurrected` and `previous active = retained + churned` held with **0** violations; the quick-and-wrong "retained" gave **2,300** vs **1,886 + 414**.
- **Funnels must be ordered:** naive **11,472 / 6,705 / 4,774** vs ordered **10,439 / 6,359 / 4,458**; the **1,033** cart overcount is users who carted before viewing; **74** purchasers skipped checkout.
- **Methods 3 and 4 follow "later events can complete the path"; Method 2 requires first occurrences in order** (they disagreed on a five-row test).
- **A 7-day window cut checkout and purchase to 5,705 and 4,006;** overall conversion without a window was **22.3%**.
- **Cost (buffers, no timings):** LATERAL funnel **137,849**, regex funnel **42,656**, Meridian roll-up **1,280**; an expression index existed but was not chosen.

---

## 18. References

- PostgreSQL: aggregate expressions and `FILTER` <https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES>; window functions (`lag`) <https://www.postgresql.org/docs/current/functions-window.html>; set-returning functions (`generate_series`) <https://www.postgresql.org/docs/current/functions-srf.html>; date/time functions <https://www.postgresql.org/docs/current/functions-datetime.html>
- PostgreSQL: `SELECT` (`LATERAL`) <https://www.postgresql.org/docs/current/sql-select.html>; POSIX regular expressions (`~`) <https://www.postgresql.org/docs/current/functions-matching.html#FUNCTIONS-POSIX-REGEXP>; aggregate functions (`string_agg` with `ORDER BY`) <https://www.postgresql.org/docs/current/functions-aggregate.html>; materialized views <https://www.postgresql.org/docs/current/sql-creatematerializedview.html>; `EXPLAIN` <https://www.postgresql.org/docs/current/using-explain.html>
- The retention, movement and funnel numbers come from this lesson's own runs on Meridian and synthetic data; no external benchmark is cited.
