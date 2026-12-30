---
layout: default
title: "Lesson 36 — Statistics, Histograms and Cardinality Estimation"
---

# Lesson 36 — Statistics, Histograms and Cardinality Estimation

**Module 13 — Query Execution and Optimization** · Lesson 3 of 4
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (correlation and scan choice), [Lesson 33](33_index_maintenance_bloat.md) (selectivity, stale statistics), [Lesson 34](34_query_processing_pipeline.md) (planner), [Lesson 35](35_explain_and_cost_model.md) (estimated vs actual rows, the dependent-column example).
**Next:** Lesson 37 — Optimization Practice, Prepared Statements, Generic vs Custom Plans, Slow Query Analysis (see [roadmap](00_roadmap.md)).

**Scope:** what the planner knows about your data (`pg_class`, `pg_stats`), how **most common values (MCV)**, **histograms**, `n_distinct`, null fraction and correlation produce **cardinality estimates**, how `ANALYZE` samples, **statistics targets**, **extended statistics** (dependencies, ndistinct, MCV, expressions), the planner's **default guesses** when it has no statistics, and join estimates. Plan caching and general optimization workflow are Lesson 37.

Labels: **[Standard]** (none: statistics are an implementation matter), **[PG]**, **[PG n+]**.

**About the outputs:** everything below was **produced on PostgreSQL 16.15** on temp tables built for this lesson (200,000 rows; skewed values from `floor(300 * random()^3)`), and on the Meridian tables where stated. Because the data are **random**, your numbers will differ slightly from mine; the structure of the results should hold. I report row estimates and counts, no timings. `default_statistics_target` was 100. `max_parallel_workers_per_gather = 0`.

---

## 0. Retrieval warm-up

1. In Lesson 35, why was the estimate for `a = 5 AND b = 5` 9 rows while 1,000 matched?
2. In Lesson 33, what did `ANALYZE` change after a bulk update, and what does autovacuum do about it?
3. In Lesson 30, what does `pg_stats.correlation` measure?
4. Predict: with a 100-entry MCV list and 300 distinct values, how does the planner estimate a value that is **not** in the list? (Answer in 2.2.)

## 1. What the planner stores

**[PG]** `ANALYZE` (manual, or automatic via autovacuum, Lesson 45) records:

| Where | What |
|---|---|
| `pg_class.reltuples`, `relpages` | row and page counts (used for scan costs, Lesson 35) |
| `pg_statistic` (readable through the view **`pg_stats`**) | per-column statistics |
| `pg_statistic_ext`, `pg_statistic_ext_data` (view `pg_stats_ext`) | statistics you request over several columns or expressions |

Per-column fields in `pg_stats` (observed on `orders`):

| Field | Meaning | Example (`public.orders`) |
|---|---|---|
| `null_frac` | fraction of NULLs | 0 |
| `avg_width` | average byte width | `status` 5 |
| `n_distinct` | number of distinct values; **negative** means a fraction of the row count | `status` 4; `id` -1 (every row distinct); `customer_id` 10002 (true value: 10,000) |
| `most_common_vals` / `most_common_freqs` | the MCV list and its frequencies | |
| `histogram_bounds` | bucket boundaries for the **non-MCV** values (equal-population) | |
| `correlation` | physical vs logical order (Lesson 30) | `placed_at` 1; `customer_id` 0.0029 |

The view `pg_stats` shows only what the current role may read; the underlying `pg_statistic` is restricted, because statistics can reveal data values (Section 9).

After I called `pg_stat_reset()` in Lesson 33, `pg_stat_user_tables` showed `n_live_tup = 0` and no `last_analyze` for the Meridian tables, yet `pg_stats` was intact and estimates were fine: **cumulative activity counters** and **planner statistics** are separate things.

## 2. Estimating a predicate

### 2.1 Equality on an MCV value

Table `z(x)` with 300 distinct values and a heavy skew: `ANALYZE` stored `n_distinct = 300`, an MCV list of **100** values, and a histogram of **101** bounds (100 buckets) for the rest. The most frequent value was `0` (about 14.8% of rows).

| Query | Estimate | Actual |
|---|---|---|
| `WHERE x = 0` (first MCV) | 30,120 rows | 29,822 |

For a value in the MCV list the planner uses the **stored frequency** times the row count: accurate up to sampling error (1%).

### 2.2 Equality on a non-MCV value

`WHERE x = 295` (not in the list; in the first random table it was the rarest value): estimate **305** rows, actual **191**. (The table was random, so in the table I rebuilt for 3.1 the same predicate was estimated at 306 against an actual 220.) The estimate follows the documented rule:

```
rows ≈ (1 − sum of MCV frequencies) / (n_distinct − number of MCVs) × total rows
```

My query computing that formula gave **305.1**, matching the planner. Every value outside the MCV list gets the **same** estimate (the average of the remainder), so rare values are over-estimated and relatively common non-MCV values are under-estimated.

### 2.3 Ranges and histograms

| Query | Estimate | Actual |
|---|---|---|
| `id < 50000` | 50,269 | 49,999 |
| `x BETWEEN 10 AND 20` | 18,360 | 18,037 |

Range estimates combine the MCV part and the histogram (equal-population buckets, interpolating inside the bucket). Errors here were 1–2%.

### 2.4 Multiple predicates

For `a = 5 AND b = 5` the planner assumes **independence** and multiplies selectivities. That is the reason for 9 versus 1,000 in Lesson 35 and for 17 versus 2,000 below.

## 3. How `ANALYZE` samples

`ANALYZE` reads a **random sample** of rows, about **300 × statistics target** (30,000 rows at the default target of 100, documented), not the whole table. Consequences observed on a 200,000-row column with 164,786 true distinct values:

| `ANALYZE` run | Reported `n_distinct` | × 200,000 rows |
|---|---|---|
| 1 | -0.735005 | 147,001 |
| 2 | -0.728925 | 145,785 |
| 3 | -0.72764 | 145,528 |

Each run gave a slightly different estimate, and all were about **11–12% below the true 164,786**. Low-cardinality columns are exact (`u` had `n_distinct = 1000` in every run). The planner's numbers for high-cardinality columns are **approximate and vary between runs**; a plan may flip after an `ANALYZE` without any data change (the effect is usually small, but it is real).

On Meridian, `customer_id` `n_distinct` was recorded as 10,002 for a true 10,000.

### 3.1 Statistics targets

`ALTER TABLE ... ALTER COLUMN ... SET STATISTICS n` sets the MCV and histogram size (default from `default_statistics_target`, 100). On `z.x` (300 distinct values, estimate for `x = 295` was **306** at the default):

| Target | MCV entries | Estimate for `x = 295` | Actual |
|---|---|---|---|
| 100 (default) | 100 | 306 | 220 |
| 1000 | **300** (all values) | **220** | 220 |

A larger target stores more detail and samples more rows (`ANALYZE` takes longer, planning reads bigger statistics). Raise it **per column** where estimates are wrong and the column matters; I did not measure `ANALYZE` or planning time. `SET STATISTICS -1` returns to the default.

## 4. Extended statistics

Per-column statistics cannot describe **relationships between columns**. `CREATE STATISTICS` **[PG 10+]** builds them on demand:

| Kind | Helps with | Introduced |
|---|---|---|
| `dependencies` | functional dependency between columns (`a` determines `b`) | PG 10 |
| `ndistinct` | number of distinct combinations (for `GROUP BY` estimates) | PG 10 |
| `mcv` | frequencies of common value **combinations** | PG 12 |
| expressions | statistics on an expression (`(u % 10)`) | PG 14 |

Observed with `a = b = id % 100` over 200,000 rows (`a = 5 AND b = 5` truly matches 2,000):

| Statistics | Query | Estimate | Actual |
|---|---|---|---|
| none | `a = 5 AND b = 5` | 17 | 2,000 |
| `dependencies (a, b)` | `a = 5 AND b = 5` | **2,000** | 2,000 |
| `dependencies (a, b)` | `a = 5 AND b = 6` | **2,000** | **0** |
| `dependencies` + `mcv (a, b)` | `a = 5 AND b = 6` | 1 | 0 |
| none | `GROUP BY a, b` | 10,000 groups | 100 |
| `ndistinct (a, b)` | `GROUP BY a, b` | **100** | 100 |
| none | `WHERE (u % 10) = 3` | 1,000 | 20,000 |
| expression statistics on `(u % 10)` | same | **20,240** | 20,000 |

Lessons:

- `dependencies` fixed the "both match" case but **over-estimated the contradictory case** (`b = 6` when `a = 5`): it assumes the values are consistent. The `mcv` kind handled it (estimate 1).
- `ndistinct` corrected the `GROUP BY` estimate from 10,000 to 100, which influences the aggregate strategy and memory estimates.
- For an expression the planner has no statistics and used a default guess (**1,000 rows = 0.5%**); an **expression index** also creates statistics for its expression (documented; not tested here), and `CREATE STATISTICS` on the expression does the same without an index.

Extended statistics are **not collected automatically**; you create them, and a later `ANALYZE` fills them. They cost extra at `ANALYZE` time and planning time (not measured). Use them where plans are visibly wrong because of correlated columns (frequent in real data: city/country, brand/model, status/timestamps).

## 5. Default guesses without statistics

When the planner has no usable statistics, it uses fixed constants. Observed with `EXPLAIN (GENERIC_PLAN)` (parameters unknown) and a table of 200,000 rows with 1,000 distinct `u`:

| Predicate | Estimate | Rule |
|---|---|---|
| `u > $1` | 66,667 | one third of the rows |
| `u = $1` | 200 | `1 / n_distinct` of the rows (uses `n_distinct`, no value known) |
| `u BETWEEN $1 AND $2` | 1,000 | 0.5% (a fixed range default) |
| `(u % 10) = 3` (expression, no stats) | 1,000 | 0.5% |
| `u = (SELECT 3)` | 200 | same as an unknown equality |

These constants are not tuning knobs; they are why parameterised queries and expressions can be planned badly (Lesson 37).

## 6. Join estimates

Join cardinality uses the join columns' MCV lists and `n_distinct`. Observed (estimates were close even for heavily skewed joins):

| Join | Estimate | Actual |
|---|---|---|
| `j1 JOIN j2 USING (k)`, both skewed (`floor(100 * random()^3)`) | 588,457,795 | 589,484,661 |
| `u1 JOIN u2 USING (k)`, uniform 100 values | 100,020,233 | 100,000,000 |
| `orders JOIN customers` on `customer_id = id` | 200,000 | 200,000 |

Matching MCV lists of both sides makes the estimate of the skewed join accurate (within 0.2%). The plan was a hash join in all three. The first two joins produced **hundreds of millions of rows** (they were deliberately dense); the `EXPLAIN ANALYZE` output also showed a `JIT:` section because the estimated cost exceeded the JIT threshold (default `jit_above_cost`, documented as 100,000): JIT compilation is another cost dimension that Lesson 37 returns to. Joins on **expressions**, on **correlated** keys, or involving **filters on both sides** with dependencies are where join estimates fail; I did not test those.

## 7. When statistics are updated

- `ANALYZE t` or `ANALYZE t (col)` by hand; `VACUUM ANALYZE` too.
- **Autovacuum** runs `ANALYZE` when changed rows since the last analyze exceed `autovacuum_analyze_threshold + autovacuum_analyze_scale_factor × reltuples`: here 50 + 0.1 × reltuples; for `orders` that is **20,050** changed rows (computed from the documented formula; I did not trigger it).
- **Temporary tables are not processed by autovacuum** (documented): run `ANALYZE` yourself, as I did for every temp table in this lesson.
- After bulk loads, big deletes or large updates, run `ANALYZE` immediately (Lesson 33).
- In PostgreSQL 16, a dump/restore does not carry planner statistics (documented); run `ANALYZE` after restore (not tested here). **[PG 18+]** `pg_dump --statistics` can include them; it is off by default.
- Extended statistics are refreshed by `ANALYZE` as well.

## 8. A diagnostic procedure for bad estimates

1. Find the first node where estimated and actual rows diverge (Lesson 35).
2. Inspect `pg_stats` for the columns involved: `n_distinct`, MCV, histogram, `null_frac`.
3. Is the table analyzed recently (and are temp tables analyzed)? Run `ANALYZE` and re-check.
4. Is the predicate on an **expression**, a **cast** or a **parameter**? Consider an expression index or `CREATE STATISTICS` on the expression, or a rewrite.
5. Are **several columns** correlated? Add extended statistics (dependencies/mcv/ndistinct).
6. Is a skewed column's distribution not captured? Raise `SET STATISTICS` for that column.
7. Re-run and compare estimates **and** actual buffers.

## 9. Design guidance

1. Treat statistics as part of the schema's health: bulk operations end with `ANALYZE`.
2. Prefer fixing estimates (statistics, extended statistics) over forcing plans with `enable_*` settings.
3. Raise statistics targets per column, not globally.
4. Use `CREATE STATISTICS` for known correlated column groups and for important expressions.
5. Check `pg_stats` when a plan surprises you; do not guess.
6. Remember statistics are approximate (sampling) and per-column unless extended.
7. Statistics can expose data: MCV lists and histogram bounds contain **real values** from the table.

## 10. Meridian applications

- `orders.status` has four uniform values: the MCV list is trivial and estimates are accurate.
- `customer_id`: `n_distinct` is 10,002 against 10,000; joins to `customers` estimated exactly (200,000).
- Future lessons' skewed data (for example, a few large customers) would benefit from a higher target on `customer_id`; I did not create skew on Meridian in this lesson.
- If `orders.status` and `placed_at` become correlated (old orders are mostly `shipped`), extended statistics may be needed; I did not test this.

## 11. Hands-on

**11.1** Build the skewed table; read `pg_stats` for `x` (MCV, frequencies, histogram size) and compare estimates for an MCV and a non-MCV value; reproduce the formula.
**11.2** Run `ANALYZE` several times on a high-cardinality column and watch `n_distinct`.
**11.3** Set `STATISTICS 1000` on the skewed column and compare the estimate for a rare value.
**11.4** Create `a`, `b` dependent columns; compare estimates without and with `dependencies`, `mcv` and `ndistinct` statistics.
**11.5** Create statistics on `(u % 10)` and compare estimates.
**11.6** Use `EXPLAIN (GENERIC_PLAN)` with `$1` and write down the estimates for `=`, `>` and `BETWEEN`.
**11.7** Compare estimates for the three joins of Section 6 (use smaller tables if memory is tight; the dense joins here produce hundreds of millions of rows).

## 12. Incorrect examples

```sql
-- 1. Assuming statistics are exact
-- n_distinct varied between ANALYZE runs and was ~12% below the truth

-- 2. Forgetting ANALYZE on temp tables or after bulk loads
CREATE TEMP TABLE t AS SELECT ...;  -- no autovacuum for temp tables

-- 3. Using only per-column statistics for correlated columns
WHERE a = 5 AND b = 5               -- 17 estimated vs 2,000 actual

-- 4. Trusting dependencies for contradictory values
WHERE a = 5 AND b = 6               -- 2,000 estimated vs 0 actual with dependencies only

-- 5. Raising default_statistics_target everywhere "to be safe"
-- longer ANALYZE and bigger statistics for every column

-- 6. Forcing plans with enable_* instead of fixing the estimate
```

## 13. Common misconceptions

- "The planner looks at the data when it plans." It reads stored statistics only.
- "`ANALYZE` scans the whole table." It samples (about 300 × target rows).
- "A rare value gets a small estimate." Values outside the MCV list share one average estimate (305 for 191 actual).
- "Statistics know about column relationships." Not without `CREATE STATISTICS`.
- "A higher statistics target is always better." More detail, more cost.
- "`pg_stat_reset()` throws away planner statistics." It resets activity counters; `pg_stats` was intact (observed).

## 14. Performance and security implications

- **Performance:** wrong estimates cause wrong join order, join method, scan type and memory sizing; fix them at the source. Larger targets and extended statistics cost `ANALYZE` and planning time (not measured). JIT can kick in for high-cost plans.
- **Security:** `pg_statistic` is not readable by ordinary roles because MCVs and histogram bounds contain actual values; `pg_stats` filters by privilege (documented), but with `SELECT` on a column a user can read its statistics. Extended statistics and expression statistics follow similar rules (documented; not tested). Do not rely on statistics to hide data from a role that can read the table, and be careful with row-level security: statistics are computed from all rows regardless of policies. I did not test how PostgreSQL limits what statistics reveal under RLS; check the documentation before relying on it.

## 15. Connections

- Lesson 30 (correlation, selectivity) · Lesson 33 (stale statistics, autovacuum, `ANALYZE`) · Lesson 34 (planner) · Lesson 35 (estimated vs actual rows) · Lesson 37 (generic plans, parameters, JIT, slow-query practice) · Lesson 45 (autovacuum and `ANALYZE`) · Lesson 47 (partitioned table statistics) · Lessons 48–49 (privileges, information leaks through statistics).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. What do `n_distinct = -1` and `n_distinct = 4` mean?
- B2. What are the MCV list and the histogram for, and how do they divide the values?
- B3. How many rows does `ANALYZE` sample by default?

**Predict the output**
- P1. A column has 50 distinct values, a 10-entry MCV list whose frequencies sum to 0.6, and 1,000,000 rows. Estimate the rows for a value outside the MCV list.
- P2. After `CREATE STATISTICS ... (dependencies) ON a, b`, what does the planner estimate for `a = 5 AND b = 6` when `b` is always equal to `a`? What does it return? What would `mcv` change?
- P3. `WHERE col > $1` in a generic plan on 300,000 rows: estimate?

**Query correction**
- Q1. A nightly job loads 10 million rows and the next query is slow with a bad estimate. What do you add to the job?
- Q2. The planner estimates 1 row for `WHERE lower(email) = 'x'` and 500,000 are returned. Give two fixes.
- Q3. Someone sets `default_statistics_target = 10000` on the whole server. List the costs and a better approach.

**Intermediate (lab)**
- I1. Create a table with a skewed column of 5,000 distinct values; find the smallest `SET STATISTICS` that makes estimates for the 20 most frequent non-MCV values within 20% of actual; report the table of target, MCV size and errors.
- I2. Build a table with two correlated columns (city, country) and test `dependencies`, `mcv` and `ndistinct` on `WHERE`, `GROUP BY` and joins.
- I3. Run `ANALYZE` ten times on a high-cardinality column and report the min, max and true value of `n_distinct`.

**Advanced**
- A1. Write a query that lists, for each table in a schema, the columns where `n_distinct` is wildly different from the exact `count(DISTINCT)`; use it on your own data.
- A2. Show an example where extended statistics lead the planner to choose a different join order and measure buffers before and after.

**Debugging**
- D1. A report was fast last week and slow today without code changes; `pg_stat_user_tables.last_autoanalyze` is a month old. What do you check?
- D2. After `pg_restore`, every query is slow. What is a likely cause and the fix?

**Interview**
- V1. How does PostgreSQL estimate the rows of `WHERE a = 5 AND b = 5`, and why can it be wrong?
- V2. What does `ANALYZE` actually do, and why can two runs give different plans?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** `-1`: all values are distinct (a fraction of 1.0 of the rows). `4`: four distinct values.
**B2.** The MCV list stores the most frequent values and frequencies; the histogram describes the distribution of the remaining values in equal-population buckets.
**B3.** About 300 × `default_statistics_target` = 30,000 rows (documented).
**P1.** (1 − 0.6) / (50 − 10) × 1,000,000 = 10,000 rows.
**P2.** With dependencies alone about the same as `b = 5` (observed 2,000 for a=5/b=6 even though 0 rows match); `mcv` lowered it to 1 (observed).
**P3.** About one third: 100,000 rows (observed 66,667 of 200,000).
**Q1.** `ANALYZE` the table at the end of the job (or a `VACUUM ANALYZE`).
**Q2.** Create an expression index on `lower(email)` (creates expression statistics) or `CREATE STATISTICS` on the expression; or store a normalised column.
**Q3.** Longer `ANALYZE`, larger statistics, higher planning cost; instead raise it per column and only where estimates are wrong.
**I1.** Expect the target to be at least the number of distinct values needed to put frequent values in the MCV list (observed: 1,000 for 300 values gave exact estimates).
**I2.** Compare each kind per query type; `ndistinct` for group by, `dependencies`/`mcv` for filters.
**I3.** Expect a spread around a value below the truth (observed ~11–12% below, spread within 1%).
**A1.** Compare `pg_stats.n_distinct` (convert negative values × `reltuples`) with `count(DISTINCT)`; expensive on big tables, so sample.
**A2.** Show plans before/after `CREATE STATISTICS` and compare buffers; a changed join order is the interesting case.
**D1.** Whether the data changed since (bulk updates), whether autovacuum's analyze threshold was reached, then run `ANALYZE` and compare estimates.
**D2.** Dumps do not carry planner statistics; run `ANALYZE` (or `vacuumdb --analyze-in-stages`, documented).
**V1.** Per-column selectivities multiplied under an independence assumption; wrong when columns are correlated; fix with extended statistics.
**V2.** It samples rows and stores per-column statistics; a different random sample gives slightly different numbers, which can flip close plan choices.

</details>

## 17. Interview preparation

**Q1. "What statistics does PostgreSQL keep?"** Per column: null fraction, width, `n_distinct`, MCVs, histogram, correlation; plus row/page counts and optional extended statistics. *Evaluates:* basics.
**Q2. "How does the planner estimate an equality predicate?"** MCV frequency if the value is listed; otherwise the average of the remaining frequency. *Evaluates:* mechanism.
**Q3. "What are extended statistics?"** Multi-column and expression statistics (dependencies, ndistinct, mcv) created with `CREATE STATISTICS`. *Evaluates:* depth.
**Q4. "Why do estimates go wrong?"** Stale statistics, correlated columns, expressions and parameters, sampling, skew beyond the target. *Evaluates:* diagnosis.
**Q5. "When would you raise the statistics target?"** For a skewed column whose important values are missing from the MCV list, per column. *Evaluates:* judgment.
**Q6. "What happens to statistics on restore?"** A dump does not carry them by default; run `ANALYZE` (18+ can include them with `pg_dump --statistics`). *Evaluates:* operations.
**Q7. "Can statistics leak data?"** Yes, MCVs and histograms contain real values; access is restricted. *Evaluates:* security awareness.

## 18. Practical challenge

Create a table `shipments(id, country, city, carrier, status, created_at)` with 1,000,000 rows where `city` determines `country`, `carrier` is skewed, and `status` depends on age. Then:

1. Show three queries whose estimates are off by 10× or more, with `EXPLAIN (ANALYZE)`.
2. Fix each with the least invasive tool (`ANALYZE`, statistics target, `CREATE STATISTICS` of a suitable kind, an expression index, a rewrite) and justify the choice.
3. Report before/after estimates and buffers.
4. Show one case where a fix over-corrects (for example `dependencies` on contradictory values).
5. Write a short maintenance runbook: when to `ANALYZE`, which columns got higher targets, which extended statistics exist and why.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient on `z`, `j1/j2`, `u1/u2` and Meridian (MCV and non-MCV equality, ranges, sampling variation, targets, dependencies/ndistinct/mcv/expression statistics, generic defaults, join estimates). **Not run:** the `shipments` table, a join-order change from extended statistics, and any measurement of `ANALYZE` or planning time. A strong answer documents each mis-estimate, the chosen tool and why a heavier tool would be wasteful (for example `ALTER ... SET STATISTICS` for the skewed `carrier`; `CREATE STATISTICS (dependencies, mcv) ON city, country`; extended statistics on `(status, created_at)` only if the plan is visibly wrong), shows the contradictory-values over-estimate, and ends with a maintenance runbook.

</details>

## 19. Key takeaways

- The planner plans from **stored statistics**, not from the data: `pg_stats` (MCV, histogram, `n_distinct`, `null_frac`, correlation) plus `pg_class` counts.
- **MCV values** are estimated from stored frequencies (30,120 vs 29,822); **others share an average** (305, matching the documented formula to 305.1, vs 191 actual).
- **ANALYZE samples**: `n_distinct` for a high-cardinality column varied between runs and was about 11–12% low (145,528–147,001 vs 164,786).
- **Targets:** at 1,000 all 300 values entered the MCV list and the estimate became exact (220).
- **Independence assumption** gives 17 vs 2,000; `dependencies` fixes it (2,000) but over-estimates a contradictory pair (2,000 vs 0); `mcv` gives 1; `ndistinct` fixes `GROUP BY` (10,000 → 100); expression statistics fix expressions (1,000 → 20,240).
- **Default guesses** without statistics: `> $1` 1/3, `= $1` 1/`n_distinct`, `BETWEEN` 0.5%.
- **Joins** were estimated accurately from MCV lists (within 0.2% even for skew).
- Run `ANALYZE` after bulk operations, after restores and on temp tables; `pg_stat_reset()` does not touch planner statistics.

## 20. References

- PostgreSQL documentation, Statistics used by the planner and extended statistics: <https://www.postgresql.org/docs/current/planner-stats.html>, <https://www.postgresql.org/docs/current/planner-stats-details.html>
- `pg_stats` and `pg_stats_ext`: <https://www.postgresql.org/docs/current/view-pg-stats.html>, <https://www.postgresql.org/docs/current/view-pg-stats-ext.html>
- `CREATE STATISTICS`: <https://www.postgresql.org/docs/current/sql-createstatistics.html>
- `ANALYZE` and routine statistics updates: <https://www.postgresql.org/docs/current/sql-analyze.html>, <https://www.postgresql.org/docs/current/routine-vacuuming.html#VACUUM-FOR-STATISTICS>
- `ALTER TABLE ... SET STATISTICS` and `default_statistics_target`: <https://www.postgresql.org/docs/current/sql-altertable.html>, <https://www.postgresql.org/docs/current/runtime-config-query.html>
- Multivariate statistics examples: <https://www.postgresql.org/docs/current/multivariate-statistics-examples.html>
