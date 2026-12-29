---
layout: default
title: "Lesson 37 — Optimization Practice, Prepared Statements, Generic vs Custom Plans, Slow Query Analysis"
---

# Lesson 37 — Optimization Practice, Prepared Statements, Generic vs Custom Plans, Slow Query Analysis

**Module 13 — Query Execution and Optimization** · Lesson 4 of 4 (module closes here)
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (scans, buffers), [Lesson 31](31_composite_partial_expression_indexes.md) (composite and covering indexes), [Lesson 33](33_index_maintenance_bloat.md) (index cost), [Lesson 34](34_query_processing_pipeline.md) (prepare, plan, execute), [Lesson 35](35_explain_and_cost_model.md) (reading plans), [Lesson 36](36_statistics_cardinality_estimation.md) (estimates and default guesses), [Lesson 14](14_outer_semi_anti_joins.md) (`NOT IN` vs `NOT EXISTS`).
**Next:** Lesson 38 — Transactions, ACID, Savepoints and Rollback Behavior (see [roadmap](00_roadmap.md)).

**Scope:** **prepared statements** and the plan cache (**custom vs generic plans**, `plan_cache_mode`), a practical **optimization workflow**, common rewrites measured in buffers (pagination, anti joins, unindexed foreign keys, covering indexes, `count(*)`), and **slow-query analysis tooling**: `auto_explain`, `pg_stat_statements`, `log_min_duration_statement`. Transaction behaviour is Module 14.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, **[Extension]** (`pg_stat_statements`, `auto_explain`).

**About the outputs:** every output was **produced on PostgreSQL 16.15** (Meridian tables and scratch tables I dropped afterwards). I compare **buffer counts and plan shapes**; I make **no timing claims**, although `auto_explain` printed a duration which I do not use. `max_parallel_workers_per_gather = 0`. `pg_stat_statements` needs `shared_preload_libraries` and a restart: I enabled it temporarily on the throwaway cluster for the experiment and restored the configuration afterwards.

---

## 0. Retrieval warm-up

1. In Lesson 36, what does the planner assume for `col = $1` when no value is known?
2. In Lesson 34, which stages does `PREPARE` run and which does `EXECUTE` run?
3. In Lesson 14, how does `NOT IN` differ from `NOT EXISTS` when the subquery returns a NULL?
4. Predict: after five executions of a prepared statement, can the sixth use a different kind of plan? (Answer in 2.)

## 1. Prepared statements

**[PG]** `PREPARE name (types) AS statement` parses, analyses and rewrites once. Each `EXECUTE` supplies values. Application drivers do the same through the extended protocol (Lesson 34), often implicitly. Benefits: parameters are never part of the SQL text (injection safety, Lesson 49), parse/analysis is not repeated, and a **plan may be reused**. Costs: a reused plan may not suit every parameter value (Section 2). Prepared statements live **per session**; `pg_prepared_statements` lists them.

```sql
PREPARE q(text) AS SELECT count(*) FROM t WHERE st = $1;
EXECUTE q('open');
SELECT name, generic_plans, custom_plans FROM pg_prepared_statements;
DEALLOCATE q;
```

Connection poolers in **transaction pooling** mode can break session-level prepared statements because consecutive transactions may use different server connections (documented behaviour of poolers; not tested here); check your pooler's documentation.

## 2. Custom vs generic plans

A **custom plan** is planned for the actual parameter values (it can use the MCV list and histograms, Lesson 36). A **generic plan** is planned once with `$1` unknown and reused. The documented policy (`plan_cache_mode = auto`, the default, observed): the first **five** executions use custom plans; afterwards PostgreSQL considers the generic plan and uses it if its **estimated cost is not worse than the average estimated cost of the custom plans** (plus planning overhead).

### 2.1 Observed: the planner switches by itself

Table `t(id, st, pad)` with 200,000 rows: `st = 'open'` for 2,000 rows (1%), `'done'` for 198,000, with an index on `st`.

Literal plans:

| Query | Plan | Estimated rows |
|---|---|---|
| `st = 'open'` | Index Scan | 1,920 |
| `st = 'done'` | Seq Scan | 198,080 |

Generic plan (`EXPLAIN (GENERIC_PLAN) ... WHERE st = $1`): **Index Scan, estimated 100,000 rows** (`1 / n_distinct` of the table, Lesson 36). The generic plan cannot know whether `$1` is the rare or the common value.

Prepared statement `q` (`SELECT count(*) ... WHERE st = $1`):

- After five `EXECUTE q('open')`: `generic_plans = 0`, `custom_plans = 5`.
- Further executions with `'done'` and `'open'` stayed **custom** (`custom_plans` 7, then 9; generic 0): the generic plan was not estimated cheaper than the average custom plan.

Prepared statement `r` (`SELECT * ... WHERE st = $1`), five executions with `'done'` (custom Seq Scans), then `'open'`:

- `generic_plans = 1, custom_plans = 5`: the **sixth execution switched to the generic plan**, because the generic Index Scan (estimated cost 3,308.23) was cheaper than the average of the five custom plans (a Seq Scan estimated at 4,420.00 each).
- From then on `EXPLAIN (ANALYZE) EXECUTE r('open')` showed `Index Scan ... Index Cond: (st = $1)` with an estimate of **100,000 rows against 2,000 actual**. `generic_plans` rose to 3.

### 2.2 Observed: what a wrong generic plan costs

With `r` using the generic plan, the common value:

| Mode | Plan for `'done'` (198,000 rows) | Buffers |
|---|---|---|
| generic (as cached) | Index Scan, `Index Cond: (st = $1)` | **2,038** (1,872 hit + 166 read) |
| `plan_cache_mode = force_custom_plan` | Seq Scan, `Filter: st = 'done'` | **1,920** |

The wrong plan read about 6% more pages here. That is a **small** difference in buffers; the real cost of an index scan over 99% of a table (random page access, per-row index overhead) is not visible in buffer counts and I did not measure times. Treat this as the mechanism, not as a measured slowdown: the generic plan was chosen on estimates that were wrong for one of the two values.

### 2.3 `plan_cache_mode`

| Setting | Behaviour (observed with `q`) |
|---|---|
| `auto` (default) | the policy above |
| `force_custom_plan` | always plan with the values: `'open'` Index Only Scan, `'done'` Seq Scan |
| `force_generic_plan` | one plan for all values: `Index Only Scan ... Index Cond: (st = $1)` for both `'open'` and `'done'` |

`force_generic_plan` printed an Index Only Scan for **both** values, including the 99% one. Use the forced modes as diagnostic tools or per-session/per-role settings for specific applications, not casually server-wide.

### 2.4 Why it matters

- Skewed data + parameters is the classic setup for "the query is fast in psql and slow in the application": psql with literals gets custom plans; the application's prepared statement may be on a generic plan after the fifth execution. Reproduce with `EXPLAIN (GENERIC_PLAN)` or `plan_cache_mode = force_generic_plan`.
- A cached plan is **invalidated and re-planned** when relevant schema or statistics change (documented; I did not demonstrate the invalidation).
- Remedies: improve statistics/indexes so the generic plan is acceptable; use `force_custom_plan` for that role or query path; give the planner a better shape (partial index, separate statements for the rare and common cases); never hide the problem behind a global setting.

## 3. An optimization workflow

1. **Find** the slow or expensive queries (Section 5); do not guess.
2. **Reproduce** with realistic data volume and the same parameters/plan mode.
3. **Read the plan** (Lesson 35): bottom-up, estimated vs actual rows, loops, buffers, spills.
4. **Classify**: bad estimate (Lesson 36) → statistics; missing access path → index (Lessons 30–32); wasteful query shape → rewrite; too much data returned → application change; contention (Module 15) → not a plan problem.
5. **Change one thing**, re-measure buffers (then time on the real system).
6. **Record** before/after and keep the tests; monitor for regressions.

## 4. Common rewrites, measured

All on Meridian (`orders` 200,000 rows, 1,539 pages; `customers` 10,000).

### 4.1 Pagination: `OFFSET` vs keyset

| Query | Buffers |
|---|---|
| `ORDER BY id OFFSET 150000 LIMIT 20` | **1,566** (the index scan produced 150,020 rows to throw away 150,000) |
| `WHERE id > 150000 ORDER BY id LIMIT 20` | **7** |

`OFFSET n` costs grow with `n`; keyset pagination (`WHERE id > last_seen`) uses the index to jump. The trade-off: keyset needs a stable, unique sort key (add a tie-breaker column) and cannot jump to arbitrary page numbers.

### 4.2 Anti joins: `NOT IN` vs `NOT EXISTS`

Customers with no order among the first 50,000 order ids:

- `NOT IN (subquery)`: `Seq Scan on customers` with `Filter: NOT (hashed SubPlan 1)`, **627** buffers.
- `NOT EXISTS`: `Hash Anti Join`, **627** buffers.

Same pages here; the plan shapes differ. The **semantic** difference matters more: if the `NOT IN` subquery can return a NULL, `NOT IN` yields no rows at all (Lesson 3, Lesson 14). `orders.customer_id` is `NOT NULL`, so the results coincided. Prefer `NOT EXISTS` unless you want `NOT IN`'s NULL behaviour, and for large inputs check that the plan is an anti join rather than a repeated subplan (not tested).

### 4.3 The unindexed foreign key (finishing Lesson 30's Meridian case)

On a scratch copy `o2` of `orders` (a temp table, so buffers are reported as `local`):

| Query | Plan | Buffers |
|---|---|---|
| `WHERE customer_id = 42` (no index) | Seq Scan | **1,600** local |
| after `CREATE INDEX ON o2 (customer_id)` | Bitmap Heap Scan (20 rows) | **22** local (11 hit + 11 read, cumulative, including 2 for the index) |
| `... customer_id = 42 ORDER BY placed_at DESC LIMIT 5` with that single-column index | Bitmap scan + top-N Sort | 22 local |
| after `CREATE INDEX ON o2 (customer_id, placed_at DESC)` | Index Scan, no Sort | **8** (5 + 3) |

The composite index removed the sort and read fewer pages, as Lesson 31 predicted. (The `orders` table itself is unchanged; I did not add indexes to Meridian in this lesson. I did not check the copy's page count, so the 1,600 local buffers are not directly comparable with `orders`' 1,539 pages.)

### 4.4 Covering index for an aggregate

`SELECT customer_id, sum(total) FROM o2 WHERE customer_id BETWEEN 1 AND 100 GROUP BY 1` with `INDEX (customer_id) INCLUDE (total)` after `VACUUM`: `Index Only Scan`, `Heap Fetches: 0`, **11** local buffers (4 + 7). I did not compare it with the non-covering alternative in this run (Lesson 31 did for a different query).

### 4.5 `count(*)`

`SELECT count(*) FROM orders` read **1,539** buffers: PostgreSQL has no stored row count, and MVCC (Lesson 41) means each query must check visibility. For large tables, use approximate counts (`pg_class.reltuples`, documented) when exactness is not required, maintain a counter if it is (Lesson 26, with its costs), or restrict with a filter that an index can serve.

### 4.6 Other classic rewrites (not measured here)

Replace a function on a column with a range (Lesson 31), avoid `SELECT *` where a covering index could serve (Section 4.4), batch many round trips into one statement (the "N+1" pattern: application-side, not measurable in `EXPLAIN`), replace correlated subqueries with joins when the planner does not unnest them (check the plan first, Lesson 34), and avoid `DISTINCT` used to hide a join bug.

## 5. Finding slow queries

### 5.1 `log_min_duration_statement`

Logs every statement slower than the given duration (default `-1` here, off). It is the simplest tool; it reports duration and text, not the plan. Logged text contains **literal values** (Lesson 49). I did not enable it in the lab.

### 5.2 `auto_explain` [Extension]

Logs the plan of slow statements automatically. It can be loaded in a session (`LOAD 'auto_explain'`, superuser) or preloaded server-wide. Observed in the lab:

```sql
LOAD 'auto_explain';
SET auto_explain.log_min_duration = 0;  SET auto_explain.log_analyze = on;
SET auto_explain.log_buffers = on;      SET auto_explain.log_timing = off;
SET client_min_messages = log;
SELECT count(*) FROM public.customers WHERE id < 10;
-- LOG: duration: ... plan:  Query Text: SELECT count(*) ...
--   Aggregate (cost=4.46..4.47 rows=1 ...) (actual rows=1 loops=1)  Buffers: shared hit=3
--     -> Index Only Scan using customers_pkey ... (actual rows=9 loops=1)  Heap Fetches: 0  Buffers: shared hit=3
```

Setting `log_min_duration = 0` logs **every** statement; in production use a threshold, sample (`auto_explain.sample_rate`, documented) and be aware that `log_analyze` adds overhead (documented). Plans in logs contain literals and object names.

### 5.3 `pg_stat_statements` [Extension]

Aggregates statistics per **normalised** statement. It needs `shared_preload_libraries = 'pg_stat_statements'` and a restart, then `CREATE EXTENSION pg_stat_statements` in the database. Observed after running three lookups with different ids and two identical status counts:

| query (normalised) | calls | rows | blocks (hit + read) |
|---|---|---|---|
| `SELECT count(*) FROM public.customers WHERE id = $1` | 3 | 3 | 9 |
| `SELECT count(*) FROM public.orders WHERE status = $1` | 2 | 2 | 3,078 |

The three different ids were **folded into one entry** with constants replaced by `$1`; each `orders` count read 1,539 blocks. The view also exposes total/mean execution and planning time, I/O, WAL and temp-file usage columns (documented; I selected only calls, rows and blocks). Use it to rank queries by **total** cost (calls × cost), not just the slowest single call: a cheap query called a million times often matters more. Reset it with `pg_stat_statements_reset()`. `compute_query_id = auto` (the default here) lets it identify queries. Normalisation removes literals from the stored text, but the stored text and names still reveal your schema (Section 9).

### 5.4 Other sources

`pg_stat_activity` (running queries and waits, Module 15), `EXPLAIN (ANALYZE, BUFFERS)` of candidates, and application-side tracing. Cumulative statistics views and their reset behaviour were met in Lesson 33.

## 6. JIT

Expensive plans (estimated cost above `jit_above_cost`, 100,000 by default) may be JIT-compiled; the dense joins of Lesson 36 showed a `JIT:` section. JIT helps long CPU-bound analytic queries and can **add overhead** to short ones (documented); `SET jit = off` is a standard diagnostic. A small test in this lesson (3,000,000-row generated series) was below the threshold and showed no JIT section, so I have no JIT measurement beyond Lesson 36's observation.

## 7. Design guidance

1. Measure first: `pg_stat_statements` for ranking, `EXPLAIN (ANALYZE, BUFFERS)` for diagnosis.
2. Be explicit about parameter handling: understand whether your driver uses prepared statements and server-side plan caching.
3. For skewed data, test the generic plan (`EXPLAIN (GENERIC_PLAN)`, `force_generic_plan`) as well as the literal plan.
4. Prefer statistics, indexes and query shape over global planner settings.
5. Prefer keyset pagination for deep paging and `NOT EXISTS` for anti joins.
6. Keep slow-query logging thresholds high enough to be useful and low enough to catch regressions; protect logs (they contain literals).
7. Make every optimization a documented experiment: query, before, after, buffers, risks.

## 8. Meridian applications

- "Latest orders of a customer" wants `(customer_id, placed_at DESC)` (observed 8 buffers on the copy vs 22 and a Sort); with Meridian's 200,000 orders and 20 per customer the gain is small in absolute terms, and the index would be paid for on every insert (Lesson 33).
- Admin screens paging through `orders` should use keyset on `id` (observed 7 vs 1,566 buffers).
- A reporting query on `orders.status` with parameters should be tested with the generic plan if issued through a driver.

## 9. Performance and security implications

- **Performance:** a generic plan can be wrong for skewed parameters; forced modes and rewrites trade flexibility for predictability; `auto_explain` and `pg_stat_statements` have overhead (documented, not measured).
- **Security:** parameters keep values out of the SQL text, but `log_min_duration_statement` and `auto_explain` logs can still contain the **parameter values and literals** (the `Query Text` above is the statement as received); `pg_stat_statements` stores normalised text visible to privileged roles (and, by default, queries of other users appear as `<insufficient privilege>` to ordinary roles, documented, untested here). Restrict log access like any sensitive data; require `pg_read_all_stats` or superuser deliberately (Lesson 48).

## 10. Hands-on

**10.1** Build the `open/done` table; compare literal plans and the generic plan.
**10.2** Run `q` and `r`, watching `pg_prepared_statements` counters; find the execution where `r` switches to generic.
**10.3** Compare the buffers of `'done'` under the generic and the custom plan.
**10.4** Try `plan_cache_mode = force_custom_plan` and `force_generic_plan`.
**10.5** Measure `OFFSET` vs keyset pagination on `orders`.
**10.6** Compare `NOT IN` and `NOT EXISTS` plans and buffers.
**10.7** Copy `orders` to a temp table; measure the unindexed FK lookup, then add single and composite indexes.
**10.8** Use `auto_explain` in a session; then (on a throwaway server only) enable `pg_stat_statements` and rank some queries.

## 11. Incorrect examples

```sql
-- 1. Testing only with literals, deploying with prepared statements
SELECT * FROM t WHERE st = 'open';          -- fast in psql; the driver may be on a generic plan

-- 2. Deep pagination with OFFSET
SELECT * FROM orders ORDER BY id OFFSET 150000 LIMIT 20;    -- 1,566 buffers

-- 3. NOT IN with a nullable subquery
WHERE id NOT IN (SELECT nullable_col FROM s);               -- no rows if any NULL

-- 4. Server-wide forcing
ALTER SYSTEM SET plan_cache_mode = 'force_custom_plan';     -- hides the cause for every query

-- 5. auto_explain with min_duration = 0 in production
SET auto_explain.log_min_duration = 0;                      -- logs everything
```

## 12. Common misconceptions

- "A prepared statement stores a plan." It stores the analysed query; plans are cached by policy (five custom plans first).
- "Generic plans are always worse." Often fine or better (no re-planning); wrong only when parameters are skewed.
- "A plan that's fast in psql is fast in the app." Not if the app uses a generic plan.
- "`OFFSET` is cheap because of the `LIMIT`." The skipped rows are still produced.
- "`NOT IN` and `NOT EXISTS` are interchangeable." Not with NULLs.
- "`count(*)` is instant." It read all 1,539 pages (observed).
- "`pg_stat_statements` is on by default." It needs preloading and a restart.

## 13. Connections

- Lesson 3 (NULL logic) · Lesson 14 (anti joins) · Lesson 26 (maintained counters) · Lesson 30–31 (indexes) · Lesson 33 (index costs, statistics views) · Lesson 34 (prepare/bind/execute) · Lesson 35 (reading plans) · Lesson 36 (generic-plan default estimates, statistics) · Lesson 41 (MVCC and `count(*)`) · Lessons 42–43 (contention, not a plan problem) · Lesson 44 (shared buffers) · Lesson 48 (monitoring roles) · Lesson 49 (logs and literals, injection).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. What is the difference between a custom and a generic plan?
- B2. After how many executions does PostgreSQL consider a generic plan in `auto` mode, and what condition decides?
- B3. What are `pg_stat_statements` and `auto_explain` for?

**Predict the output**
- P1. A prepared statement `WHERE st = $1` on a table where 99% of rows have `st = 'done'`: generic plan estimate for any `$1`, assuming two distinct values and 200,000 rows?
- P2. `ORDER BY id OFFSET 150000 LIMIT 20` vs `WHERE id > 150000 ORDER BY id LIMIT 20`: which reads more buffers and why?
- P3. `x NOT IN (SELECT y FROM s)` where `s.y` contains a NULL and `x = 5` is not in `s`: how many rows does the outer query return?

**Query correction**
- Q1. An application's query is slow only after its fifth execution on a connection. Hypothesis and test.
- Q2. A team sets `plan_cache_mode = force_custom_plan` for the whole server after one incident. Give two drawbacks and a more targeted alternative.
- Q3. A report pages with `OFFSET`; page 5,000 takes much longer than page 1. Rewrite with keyset pagination and state its constraint.

**Intermediate (lab)**
- I1. Build a table with a skewed column (95/4/1%) and three values; find a prepared statement where the generic plan is wrong for at least one value; report estimates, actual rows and buffers for each mode.
- I2. Enable `pg_stat_statements` on a throwaway server, run a workload of five query shapes with varied parameters, and rank by total blocks and by mean blocks.
- I3. Use `auto_explain` with a nonzero threshold and `log_analyze`, and compare a plan logged for the application with the plan from your interactive session.

**Advanced**
- A1. Design a test harness that runs a query under `force_custom_plan`, `force_generic_plan` and `auto` with several parameter values, and tabulates plan node types and buffers.
- A2. Show a rewrite from correlated subquery to join (or the reverse) where the plan changes, and report buffers.

**Debugging**
- D1. A query is fast in `psql` and slow from the ORM. List three differences between the two situations.
- D2. `pg_stat_statements` shows a query with 10 million calls at tiny cost each, taking more total than the slowest query. What do you do?

**Interview**
- V1. Explain generic vs custom plans to a developer.
- V2. How do you find the queries that matter in a production database?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Custom: planned for the actual values; generic: planned once with unknown parameters and reused.
**B2.** After five custom plans; PostgreSQL uses the generic plan if its estimated cost is not worse than the average of the custom plans (observed: switch at the sixth execution for `r`).
**B3.** `pg_stat_statements`: per-query aggregate statistics; `auto_explain`: logs plans of slow statements.
**P1.** 100,000 rows (1/n_distinct × 200,000), regardless of which value (observed).
**P2.** The `OFFSET` version (1,566 vs 7 buffers) because it produces and discards 150,000 rows.
**P3.** Zero rows: the NULL makes `NOT IN` evaluate to NULL for every row.
**Q1.** The statement switched to a generic plan; compare `EXPLAIN (GENERIC_PLAN)` with the custom plan and test `plan_cache_mode`.
**Q2.** Loses the saving of reused plans for every query, adds planning cost everywhere and hides the real cause; set it for the specific role or query path instead, or fix statistics/indexes.
**Q3.** `WHERE (sort_key) > (last_seen) ORDER BY sort_key LIMIT n` with a unique sort key; constraint: no jumping to arbitrary page numbers, and ties need a tie-breaker column.
**I1.** Expect the generic plan to assume an average and be best for one value; report all measured numbers.
**I2.** Expect a cheap but frequent query to top the total ranking.
**I3.** Compare plan shapes and parameters; check whether the application used a generic plan.
**A1.** Loop with `SET plan_cache_mode` and `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`; parse node types and buffers.
**A2.** Run both shapes, compare plan trees and buffers; do not assume either is faster.
**D1.** Prepared/generic plans, different parameter values or types (implicit casts), different session settings, different data visibility (transaction state), or a different search path.
**D2.** Reduce calls (batching, caching), check for N+1 patterns in the application, and then optimize the query itself.
**V1.** Custom plans use the values and are replanned each time; the generic plan is built once for unknown values and reused; PostgreSQL decides by estimated cost after five executions.
**V2.** `pg_stat_statements` ranked by total time/blocks, slow logs and `auto_explain` for outliers, then plans for the top few.

</details>

## 15. Interview preparation

**Q1. "What is a prepared statement and why use it?"** A parsed/analysed statement with parameters: safety, less parsing, optional plan reuse. *Evaluates:* basics.
**Q2. "Why can a query be slow only from the application?"** Generic plans, parameter types, session settings, pooling. *Evaluates:* diagnosis.
**Q3. "How does PostgreSQL choose between custom and generic plans?"** Five custom plans, then generic if not costlier on average; `plan_cache_mode` overrides. *Evaluates:* internals.
**Q4. "How do you paginate deeply?"** Keyset pagination with a unique sort key. *Evaluates:* practical rewrites.
**Q5. "NOT IN vs NOT EXISTS?"** NULL semantics and anti-join planning; prefer `NOT EXISTS`. *Evaluates:* correctness.
**Q6. "How do you find the worst queries?"** `pg_stat_statements`, slow log, `auto_explain`; rank by total cost. *Evaluates:* method.
**Q7. "How do you change a plan safely?"** Fix statistics, add/alter an index, rewrite; measure buffers and time before and after; avoid global forcing. *Evaluates:* engineering discipline.

## 16. Practical challenge

You are given a service with these queries: (1) `orders` of a customer, latest first, paged; (2) a status dashboard counting `orders` per status; (3) customers with no orders in the last 30 days; (4) an order lookup by id through a prepared statement; (5) a search for orders by `status` and a date window through a driver that uses prepared statements.

Produce a **tuning report**:

1. Plans and buffers before any change, using Meridian-sized data (a scratch copy).
2. One justified change per query (index, rewrite, statistics or setting), with before/after buffers.
3. A test showing, for query (5), the behaviour under literal, generic and forced-custom plans with at least two parameter values of different selectivity.
4. A monitoring plan: what `pg_stat_statements` and `auto_explain` settings you would use, who can read them, and how you protect logs.
5. A list of changes you decided **not** to make.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** keyset vs `OFFSET`, `NOT IN` vs `NOT EXISTS`, the unindexed-FK lookup with single and composite indexes on a scratch copy, a covering aggregate, `count(*)`, generic vs custom plan behaviour on an `open/done` table, `auto_explain` in a session, and `pg_stat_statements` temporarily. **Not run:** the full tuning report on your five queries (the 30-day customers query, the dashboard aggregate and the combined status/date search were not measured), the generic-plan behaviour on a two-column parameterised search, and `log_min_duration_statement`. A good answer: keyset for (1) with `(customer_id, placed_at DESC, id)`; for (2) accept the full scan or a maintained summary (Lesson 26) and document the trade-off; for (3) `NOT EXISTS` with a supporting index; for (4) nothing; for (5) compare plans for a rare and a common status under each mode, and decide between a better index, statistics, or a role-level `plan_cache_mode`.

</details>

## 17. Key takeaways

- A prepared statement stores the analysed query; plans are cached by policy: **five custom plans, then the generic plan if it is not estimated worse**. Observed: `r` switched at the sixth execution (`generic_plans = 1, custom_plans = 5`).
- The generic plan for `st = $1` assumed **100,000 rows** whatever the value; actual 2,000 or 198,000. Applied to `'done'` it read 2,038 buffers versus 1,920 for the custom Seq Scan (a small difference in buffers; no timings measured).
- `plan_cache_mode`: `force_custom_plan` replans per value; `force_generic_plan` used one Index Only Scan for both values.
- **Keyset pagination** read 7 buffers versus 1,566 for `OFFSET 150000`.
- `NOT IN` and `NOT EXISTS` read the same 627 buffers here; their **NULL semantics** differ.
- An **unindexed FK lookup** on a copy read 1,600 buffers; an index brought it to 22, and a composite `(customer_id, placed_at DESC)` gave 8 for "latest 5" without a Sort.
- `count(*)` read all 1,539 pages.
- `pg_stat_statements` normalised three different ids into one entry (`$1`, 3 calls); `auto_explain` logged the plan of a slow statement. Both log or store sensitive text and have overhead.

## 18. References

- PostgreSQL documentation, `PREPARE`, `EXECUTE`, `DEALLOCATE`: <https://www.postgresql.org/docs/current/sql-prepare.html>, <https://www.postgresql.org/docs/current/sql-execute.html>
- `plan_cache_mode` and planner settings: <https://www.postgresql.org/docs/current/runtime-config-query.html>
- `pg_prepared_statements`: <https://www.postgresql.org/docs/current/view-pg-prepared-statements.html>
- `pg_stat_statements`: <https://www.postgresql.org/docs/current/pgstatstatements.html>
- `auto_explain`: <https://www.postgresql.org/docs/current/auto-explain.html>
- Error reporting and logging (`log_min_duration_statement`): <https://www.postgresql.org/docs/current/runtime-config-logging.html>
- Performance tips (populating a database, `EXPLAIN`, statistics): <https://www.postgresql.org/docs/current/performance-tips.html>
- JIT compilation: <https://www.postgresql.org/docs/current/jit.html>
