---
layout: default
title: "Lesson 34 — Parsing, Rewriting, Planning and Execution"
---

# Lesson 34 — Parsing, Rewriting, Planning and Execution

**Module 13 — Query Execution and Optimization** · Lesson 1 of 4
**Prerequisites:** [Lesson 15](15_join_algorithms.md) (join algorithms), [Lesson 17](17_ctes_materialization.md) (CTE inlining, `MATERIALIZED`), [Lesson 27](27_views_materialized_views.md) (views are inlined), [Lesson 30](30_index_fundamentals_btree.md) (scan types), [Lesson 33](33_index_maintenance_bloat.md) (statistics and estimates).
**Next:** Lesson 35 — EXPLAIN, EXPLAIN ANALYZE, Buffers and the Cost Model (see [roadmap](00_roadmap.md)).

**Scope:** the life of a SQL statement in PostgreSQL: **parser**, **analyzer**, **rewriter**, **planner/optimizer** and **executor**; the **simple and extended protocols** and prepared statements; what each stage can and cannot see; which errors come from which stage; planner transformations (constant folding, contradiction detection, subquery pull-up, join reordering); and the executor's pull model with startup versus total cost. Reading `EXPLAIN` in detail and the cost model are Lesson 35; statistics are Lesson 36; plan caching and slow-query practice are Lesson 37.

Labels: **[Standard]** (SQL says nothing about this), **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** against the Meridian tables (`customers` 10,000 rows, `orders` 200,000, `order_items` 4,001). I compare plans, buffer counts and cost estimates (planner units, **not** time) and make no timing claims. Parse-tree dumps are enormous; I describe what they showed rather than reproduce them.

---

## 0. Retrieval warm-up

1. In Lesson 27, why did a query on a view show only the base table in the plan?
2. In Lesson 17, what did `MATERIALIZED` change about how a CTE is planned?
3. In Lesson 30, what decides whether the planner picks a seq scan or an index scan?
4. Predict: `SELECT nope FROM customers` and `SELEC 1` both fail. Which stage rejects each? (Answer in 2.)

## 1. The pipeline

```
client ──SQL text──▶ 1 Parser ──▶ raw parse tree
                       2 Analyzer ──▶ Query tree (names, types resolved; catalog lookups)
                       3 Rewriter ──▶ Query tree(s) (views expanded, rules applied, RLS policies added)
                       4 Planner  ──▶ Plan tree (cheapest path by estimated cost)
                       5 Executor ──▶ rows back to the client
```

| Stage | Input → output | Uses | Typical errors |
|---|---|---|---|
| **Parser** | text → raw tree | grammar only (no catalogs) | `syntax error at or near ...` |
| **Analyzer** | raw tree → Query tree | catalogs: tables, columns, types, functions | `column ... does not exist`, `ambiguous`, type errors |
| **Rewriter** | Query tree → Query tree(s) | rules, view definitions, row-level security | rarely errors |
| **Planner** | Query tree → Plan | statistics, costs, settings | rarely errors |
| **Executor** | Plan → rows | data pages, memory | `division by zero`, constraint violations, deadlocks |

**[PG]** Utility statements (`CREATE TABLE`, `ALTER`, `SET`, `COPY`, ...) go through parsing and analysis but mostly **skip rewriter and planner**: they are executed by dedicated code (documented). Observed: `EXPLAIN CREATE TABLE zz(a int)` is a **syntax error**, because `EXPLAIN` accepts only plannable statements (documented list: `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `VALUES`, `EXECUTE`, `DECLARE`, `CREATE TABLE AS`, `CREATE MATERIALIZED VIEW AS`).

## 2. Parser and analyzer: where errors come from

Observed:

```
SELEC 1;                         ERROR: syntax error at or near "SELEC"            (parser)
SELECT FROM WHERE;               ERROR: syntax error at or near "WHERE"            (parser)
SELECT nope FROM customers;      ERROR: column "nope" does not exist  + HINT: Perhaps you meant ... customers.name
SELECT * FROM public.nope;       ERROR: relation "public.nope" does not exist      (analyzer)
SELECT id FROM customers c JOIN orders o ON ...;
                                 ERROR: column reference "id" is ambiguous         (analyzer)
SELECT 'x'::int;                 ERROR: invalid input syntax for type integer: "x" (with a position caret)
SELECT 1/0;                      ERROR: division by zero                           (no position caret)
```

Answer to the warm-up: `SELEC 1` fails in the **parser** (grammar); `SELECT nope` parses fine and fails in the **analyzer** (catalog lookup). The first six errors carry a `LINE 1: ... ^` position: they are raised while the text is still being analysed. `1/0` has no position and is a **run-time** error (it may be raised during planner constant folding or in the executor; I did not distinguish which). The `'x'::int` error shows that **constant coercion happens during analysis**, before any rows are read.

Inside a transaction block, a failed statement aborts the transaction (Lesson 38):

```sql
BEGIN; SELECT 1; SELEC 2; SELECT 3; COMMIT;
-- SELECT 1 returned 1; SELEC 2: syntax error; SELECT 3: "current transaction is aborted, commands ignored until end of transaction block"
```

Because the analyzer reads the **catalog**, it can fail for reasons unrelated to your SQL's shape: a missing table, a dropped column, a missing privilege on the schema. The set of tables and columns is resolved at this stage, using `search_path` (Lesson 28).

## 3. The rewriter: views and rules

I turned on `debug_print_parse` and `debug_print_rewritten` with `client_min_messages = log` and ran `SELECT * FROM v WHERE id = 5`, where `v` is `SELECT id, name FROM customers WHERE country = 'CO'`.

- In the **parse** tree, the range-table entry for `v` was a **relation** entry of kind `v` (a view): `rtekind 0`.
- In the **rewritten** tree, the same entry became a **subquery** entry (`rtekind 1`) containing the view's own query on `customers` (including the `country = 'CO'` test and a `checkAsUser` set to the view owner: this is how owner privileges apply, Lesson 27).

So the rewriter **replaces the view with its definition**. The planner then flattens that subquery (Section 4.3), which is why `EXPLAIN (VERBOSE)` shows only `Index Scan using customers_pkey on public.customers` with `Index Cond: (customers.id = 5)` and `Filter: (customers.country = 'CO'::text)`.

Also done at this stage (documented, not run here): applying `CREATE RULE` rules (Lesson 29) and adding **row-level security** policy quals (Lesson 48).

Operational notes about the debug settings: the output is huge (a trivial `SET` printed 60+ lines), it prints **literal values** (the `'CO'` constant appeared in the dump), and it goes to the server log by default. Use them only on a test server; never leave them on, and treat logs containing literals as sensitive (Lesson 49).

## 4. The planner

The planner turns a Query tree into the cheapest **Plan** it can find, using statistics (Lesson 36), cost parameters (Lesson 35) and settings. It does not run the query; it estimates.

### 4.1 Constant folding and contradictions

Observed:

| Query | Plan |
|---|---|
| `WHERE 1 = 0` | `Result`, `One-Time Filter: false`: no scan at all |
| `WHERE id = 2 + 3` | `Index Scan ... Index Cond: (id = 5)`: expression folded |
| `WHERE id = 5 AND id = 6` | `Result`, `One-Time Filter: false`, with the index scan below it (never executed) |

### 4.2 Subqueries and `IN`

`WHERE id IN (SELECT customer_id FROM orders WHERE status = 'paid' AND id < 50)` became a **Nested Loop** over a `HashAggregate` of the subquery (deduplicating `customer_id`) and an index scan on `customers`: the `IN` was turned into a semi join (Lesson 14), not run row by row.

### 4.3 Subquery pull-up and the `OFFSET 0` fence

`SELECT * FROM (SELECT * FROM customers WHERE country = 'CO') s WHERE s.id < 10` was **flattened**: one `Index Scan using customers_pkey` with `Index Cond: (id < 10)` and `Filter: (country = 'CO')`.

Adding `OFFSET 0` inside the subquery changed the plan to `Subquery Scan on s` with `Filter: (s.id < 10)` above a `Seq Scan on customers` (`Filter: country = 'CO'`): the planner did **not** push `id < 10` into the subquery, so the primary-key index was not used. `OFFSET 0` is a well-known idiom for preventing flattening (I rely on the observation here, not on a documented guarantee); prefer `MATERIALIZED` CTEs (Lesson 17) when you really want a fence, and know the cost.

### 4.4 Join order

For several tables, the number of possible join orders grows fast. The planner uses dynamic programming for small queries and a genetic optimizer (**GEQO**) above `geqo_threshold` (12 by default here). The settings `join_collapse_limit` and `from_collapse_limit` (both 8 here) limit how many explicit `JOIN`s it will reorder.

Observed on a join of `order_items i`, `customers c` (`c.id = 7`) and `orders o`, written with the big table first:

| Setting | Plan shape | Estimated total cost |
|---|---|---|
| default | joins `orders` and `customers` first, then merges with `order_items` | 505.53 |
| `join_collapse_limit = 1` (written order forced) | joins `order_items` × `customers` first (estimated 4,001 rows), then merges with `orders` | 559.35 |

The forced order was estimated about 11% worse here; these are **planner cost units** for one small example, not times. In general, `join_collapse_limit = 1` lets you control order but also removes the planner's freedom; use it for experiments, not as a default.

### 4.5 The plan depends on the values

`WHERE id = 5` used `Index Scan using orders_pkey`; `WHERE id > 5` (almost every row) used a `Seq Scan`. The same SQL shape yields different plans for different constants, because estimated selectivity differs (Lesson 33). This also explains why parameterised queries (Section 6) are tricky: a plan chosen for one value may not suit another.

## 5. The executor

**[PG]** The executor runs the plan tree with a **pull model** ("Volcano"): the top node asks its child for the next row, which asks its child, and so on. Some nodes **stream** rows (scans, nested loops, limits); some are **blocking** (sort, hash build, aggregate) and must consume all input before producing output.

### 5.1 Observed: early stop vs blocking

```
SELECT * FROM orders LIMIT 5;
  Limit (actual rows=5)  -> Seq Scan on orders (actual rows=5)         Buffers: shared read=1

SELECT * FROM orders ORDER BY total LIMIT 5;
  Limit (actual rows=5) -> Sort (top-N heapsort, 25kB) -> Seq Scan (actual rows=200000)   Buffers: 1,539 (hit 1 + read 1,538)
```

With no `ORDER BY`, the scan stopped after 5 rows and read **1 buffer**. With `ORDER BY total`, the sort needed every row first, so the scan returned **200,000 rows** and read **1,539 buffers**; the top-N heapsort kept only 5 rows in 25 kB of memory.

### 5.2 Startup cost vs total cost

`EXPLAIN` shows `cost=startup..total`. Observed:

| Query | Top node cost |
|---|---|
| `SELECT * FROM orders` | `Seq Scan (cost=0.00..3539.00)`: first row is free |
| `SELECT * FROM orders ORDER BY total` | `Sort (cost=25936.64..26436.64)`: startup is almost the whole cost |
| the same with `LIMIT 5` | `Limit (cost=6860.93..6860.94)` |

The sort node's **startup** cost (25,936.64) is the work needed before the first row; `LIMIT 5` over it was estimated at 6,860.93 (my reading: the planner estimates a cheaper top-N sort when a limit is present; I did not verify this in the planner source). These numbers are estimates in arbitrary units (Lesson 35).

### 5.3 Loops

`orders o JOIN order_items i ON i.order_id = o.id WHERE o.id <= 3` ran as a **Nested Loop**: the outer index scan produced 3 rows (`loops=1`) and the inner index scan ran with `actual rows=2 loops=3`: once per outer row. In `EXPLAIN ANALYZE`, per-node `actual rows` is **per loop** (an average); multiply by `loops` for totals (Lesson 35).

## 6. Protocols and prepared statements

**[PG]** Clients talk to the server using the **simple** protocol (one text message containing the SQL) or the **extended** protocol (separate Parse, Bind, Execute messages, with parameters sent apart from the SQL text). Parameters in the extended protocol are **never spliced into the SQL string**, which is why they prevent injection (Lesson 49).

Observed with psql 16:

```sql
SELECT $1::int + 1 AS r \bind 41 \g       -- 42  (extended protocol, parameter bound separately)
PREPARE q1(int) AS SELECT name FROM customers WHERE id = $1;
EXECUTE q1(3); EXECUTE q1(4);
SELECT name, parameter_types, generic_plans, custom_plans FROM pg_prepared_statements;
-- q1 | {integer} | 0 | 1   (after the first EXECUTE),  0 | 2 after the second
```

`PREPARE` runs parsing, analysis and rewriting once and stores the result; each `EXECUTE` is **planned** and run. In this lab both executions used a **custom plan** (planned for the actual parameter value); the counters `generic_plans`/`custom_plans` tell you which. When and why PostgreSQL switches to a **generic plan** (documented: after several custom plans if the generic one is not estimated to be worse) is Lesson 37; the `plan_cache_mode` setting here was `auto`.

## 7. What each stage cannot see

- The **parser** knows nothing about your tables.
- The **analyzer** does not look at data or statistics.
- The **planner** does not execute anything: it relies on **estimates**, which can be wrong (Lessons 33, 36).
- The **executor** cannot change the plan mid-flight (PostgreSQL 16 does not re-plan a running query; documented behaviour, not tested here).

This is why the same query can be slow after a data change: nothing is re-parsed, but the planner may choose differently once statistics change (Lesson 33) or a cached plan may become stale (Lesson 37).

## 8. Planning cost itself

`EXPLAIN (ANALYZE, BUFFERS)` prints a `Planning:` section: for a trivial query on `customers` it showed `Buffers: shared hit=7 read=2`. Planning reads **catalog pages** (and statistics), so even simple queries cost some buffers the first time. Planning time and planning buffers matter for high-rate small queries and for queries with many joins or partitions (Lesson 47); I did not measure planning time.

## 9. Design guidance

1. Read errors by stage: syntax (parser), names and types (analyzer), constraint/run-time (executor).
2. Trust the rewriter/planner to flatten views and subqueries; fences (`OFFSET 0`, `MATERIALIZED`) change plans, so use them deliberately and test.
3. Write predicates in sargable form so constant folding and index matching work (Lessons 30–31).
4. Use parameters (extended protocol / prepared statements) instead of string concatenation.
5. When a plan surprises you, check estimated vs actual rows (Lesson 35) before changing settings.
6. Never leave `debug_print_*` on; they log literals.

## 10. Hands-on

**10.1** Run the seven error statements of Section 2 and note which stage raised each.
**10.2** Enable `debug_print_parse`/`debug_print_rewritten` in a throwaway session and compare the view entry before and after rewriting; disable them afterwards.
**10.3** Reproduce the three constant-folding plans in 4.1.
**10.4** Compare the `IN` subquery plan with the explicit `JOIN` form; compare the flattened and `OFFSET 0` subquery plans.
**10.5** Compare estimated costs for the three-table join with and without `join_collapse_limit = 1`.
**10.6** Compare `LIMIT 5` with and without `ORDER BY` using buffers.
**10.7** Use `\bind` and `PREPARE`/`EXECUTE`, and watch `pg_prepared_statements` counters.

## 11. Incorrect examples

```sql
-- 1. Treating a stage error as a data error
SELECT nope FROM customers;           -- analysis-time, no data was read

-- 2. Building SQL by string concatenation instead of parameters
'SELECT * FROM customers WHERE id = ' || user_input     -- injection risk (Lesson 49)

-- 3. Leaving planner diagnostics on
SET debug_print_parse = on;           -- logs literals, huge output

-- 4. Using OFFSET 0 as a "performance fix" without checking the plan
SELECT * FROM (SELECT ... OFFSET 0) s WHERE s.id < 10;   -- lost the index (observed)

-- 5. Forcing join order globally
SET join_collapse_limit = 1;          -- 559.35 vs 505.53 estimated here
```

## 12. Common misconceptions

- "The database executes SQL as written." The planner rewrites and reorders aggressively.
- "A view is a stored result." It is a stored query that the rewriter expands (observed `rtekind 0 → 1`).
- "`EXPLAIN` shows what happened." Plain `EXPLAIN` shows estimates; `ANALYZE` runs the query (Lesson 35).
- "Syntax and name errors come from the same place." Parser vs analyzer.
- "`LIMIT` always makes a query cheap." Not with a blocking `ORDER BY` (1,539 vs 1 buffer).
- "A prepared statement is a stored plan." It stores the analysed query; planning policy is Lesson 37.

## 13. Performance and security implications

- **Performance:** estimated cost depends on statistics and settings; blocking nodes defeat `LIMIT`; planning has its own cost; fences can block pushdown.
- **Security:** parameters keep data out of the SQL text; `debug_print_*` and server logs can leak literals; the rewriter is where view owner privileges (`checkAsUser`) and RLS quals enter the query (Lessons 27, 48).

## 14. Connections

- Lesson 14 (semi joins) · Lesson 15 (join algorithms) · Lesson 17 (CTE inlining/fences) · Lesson 27 (views inlined, owner privileges) · Lesson 28 (`search_path` resolution) · Lesson 29 (rules, `SECURITY DEFINER`) · Lessons 30–33 (indexes, selectivity) · Lesson 35 (`EXPLAIN`, cost model) · Lesson 36 (statistics) · Lesson 37 (prepared statements, plan caching) · Lesson 38 (aborted transactions) · Lesson 47 (partition planning) · Lessons 48–49 (RLS, injection).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. List the five stages in order and one thing each uses.
- B2. Which stage reports `relation "x" does not exist`? Which reports `syntax error`?
- B3. What is the difference between startup cost and total cost?

**Predict the output**
- P1. `SELECT * FROM customers WHERE 1 = 0`: what node appears and is the table read?
- P2. `SELECT * FROM orders ORDER BY total LIMIT 5` vs `SELECT * FROM orders LIMIT 5`: which reads more buffers and why?
- P3. After `PREPARE q(int) ...` and two `EXECUTE`s, what do `custom_plans` and `generic_plans` show in the lab setting?

**Query correction**
- Q1. A developer writes `WHERE id = 2 + 3` and worries the index is not used. Correct their concern.
- Q2. A subquery with `OFFSET 0` made the query slow. Explain and fix.
- Q3. An application concatenates a user's string into SQL. Rewrite it with a parameter and say at which protocol level the value travels.

**Intermediate (lab)**
- I1. Create a view over two joined tables, enable `debug_print_rewritten`, and describe how the rewritten tree differs from the parse tree.
- I2. Write a 4-table join with a bad written order; compare costs for `join_collapse_limit` 1 and 8, and for `from_collapse_limit` 1 and 8; report plans and costs.
- I3. For `ORDER BY ... LIMIT n` over 200,000 rows, vary `n` (1, 100, 100,000) and record the Limit node's estimated cost and the sort method.

**Advanced**
- A1. Find a query where `EXPLAIN` estimates 10× fewer rows than `EXPLAIN ANALYZE` returns (stale statistics, Lesson 33), and show how the join method differs after `ANALYZE`.
- A2. Show with `\bind` or a driver that a parameterised query with a malicious string value is treated as data, and explain what the analyzer saw.

**Debugging**
- D1. A query fails with `column "x" does not exist` only in production. List causes at the analysis stage.
- D2. A view-based query is slow though the view looks simple. How do you see what the planner actually received?

**Interview**
- V1. Walk through what happens between `SELECT ...` arriving and the first row leaving.
- V2. Why does `ORDER BY ... LIMIT` often need an index to be fast?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Parser (grammar), analyzer (catalogs), rewriter (rules/views/RLS), planner (statistics, costs), executor (data pages).
**B2.** Analyzer; parser.
**B3.** Startup: cost before the first row; total: cost to return all rows.
**P1.** A `Result` node with `One-Time Filter: false`; the table is not scanned.
**P2.** The `ORDER BY` version (1,539 buffers vs 1): the sort is blocking.
**P3.** `custom_plans = 2`, `generic_plans = 0`.
**Q1.** The planner folds `2 + 3` to `5`; the index is used (observed `Index Cond: (id = 5)`).
**Q2.** `OFFSET 0` prevents flattening so `id < 10` is not pushed down; remove it, or use a CTE deliberately.
**Q3.** Use a bind parameter (`$1`); the value travels in the Bind message, separate from the SQL text.
**I1.** The view appears as a view relation in the parse tree and as a subquery containing its definition after rewriting.
**I2.** Expect the forced order to differ and usually cost more; report your numbers.
**I3.** Small `n` favours top-N heapsort; large `n` approaches a full sort; the estimated cost increases accordingly.
**A1.** After `ANALYZE` the estimate rises and the planner may change join method or scan type (see Lesson 33's observed switch).
**A2.** The string is bound as a typed value; the analyzer only saw `$1`.
**D1.** Different `search_path`, missing column in a different schema version, a different table/view with the same name, a role without access to the schema, a stale prepared statement.
**D2.** `EXPLAIN (VERBOSE)` shows the flattened plan; `debug_print_rewritten` (test server) shows the expanded query.
**V1.** Parse, analyze, rewrite, plan, execute with a pull model; the first row leaves when the top node produces it (immediately for streaming plans; after consuming input for blocking nodes).
**V2.** Without an index the sort must read all rows (blocking); with an index on the sort key the scan can stop after `n` rows (observed 4 buffers in Lesson 30).

</details>

## 16. Interview preparation

**Q1. "What happens when you run a query?"** Parse, analyze, rewrite, plan, execute; the planner picks the cheapest estimated path, the executor pulls rows through the plan. *Evaluates:* architecture.
**Q2. "How do views execute?"** The rewriter replaces them with their query, and the planner flattens and optimizes the result. *Evaluates:* understanding of inlining.
**Q3. "Where do syntax and missing-column errors come from?"** Parser and analyzer respectively; neither reads data. *Evaluates:* debugging.
**Q4. "What is a blocking node?"** One that must consume all input before producing output, such as sort or hash build; it defeats early `LIMIT`. *Evaluates:* execution model.
**Q5. "What are prepared statements for?"** Parse/analysis once, parameters sent separately, and plan reuse policy; they also prevent injection. *Evaluates:* protocol knowledge.
**Q6. "Why can the same SQL have different plans?"** Different constants, statistics, settings or schema. *Evaluates:* planner reasoning.
**Q7. "What does the planner do before costing?"** Constant folding, contradiction detection, subquery pull-up, semi-join conversion, join-order search. *Evaluates:* depth.

## 17. Practical challenge

Write a **"stage diagnosis" document** with experiments for Meridian:

1. Five statements that fail at the parser, the analyzer, the planner or folding stage, or the executor (pick distinct examples) and an explanation of which stage raised each.
2. One view over `orders` and `customers`; show the parse versus rewritten difference and the final plan.
3. Three queries where the planner transforms the SQL (constant folding, contradiction, subquery flattening or semi join) with the plans.
4. A `LIMIT` query with and without a supporting index, comparing buffers.
5. One prepared statement with two parameter values that you expect to give different plan shapes (use the `orders` primary key range), with the `EXPLAIN` of each literal form.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the error statements, the view parse/rewritten comparison (on a view over `customers` only, not a two-table view), the folding/contradiction/`IN`/`OFFSET 0` plans, the `LIMIT` with and without `ORDER BY` buffers (with no index on `total`), `\bind` and `PREPARE`. **Not run:** the two-table view, the indexed `ORDER BY ... LIMIT` comparison on Meridian (Lesson 30 showed 4 buffers with an index on a lab table), and the prepared statement with two plan shapes (the literal forms `id = 5` vs `id > 5` showed different plans, but I did not run a prepared version of them, which would also depend on Lesson 37's plan-cache policy). A good answer documents each statement, stage, evidence (error text or plan), and what you would change.

</details>

## 18. Key takeaways

- Five stages: **parser → analyzer → rewriter → planner → executor**; errors reveal the stage (`SELEC` vs `nope` vs `1/0`).
- **Views are replaced by their definitions** in the rewriter (`rtekind 0 → 1` in the debug dump), then flattened by the planner.
- The planner **folds constants**, detects **contradictions** (`id = 5 AND id = 6` → `One-Time Filter: false`), **flattens subqueries**, turns `IN` into a semi join, and searches join orders (forced order cost 559.35 vs 505.53).
- `OFFSET 0` is a fence: it lost the primary-key index (observed).
- The executor **pulls**: `LIMIT 5` read 1 buffer; with a blocking `ORDER BY` it read 1,539.
- `cost=startup..total` separates time-to-first-row from total work (Sort 25,936.64 startup).
- The same SQL shape gets **different plans for different constants**; prepared statements record custom vs generic plan counts (Lesson 37).
- `debug_print_*` dumps include literals: test servers only.

## 19. References

- PostgreSQL documentation, Overview of PostgreSQL internals (the path of a query, parser, rewrite system, planner/optimizer, executor): <https://www.postgresql.org/docs/current/query-path.html>, <https://www.postgresql.org/docs/current/parser-stage.html>, <https://www.postgresql.org/docs/current/rule-system.html>, <https://www.postgresql.org/docs/current/planner-optimizer.html>, <https://www.postgresql.org/docs/current/executor.html>
- Controlling the planner with explicit `JOIN` clauses and planner method settings: <https://www.postgresql.org/docs/current/explicit-joins.html>, <https://www.postgresql.org/docs/current/runtime-config-query.html>
- Frontend/backend protocol (simple and extended query): <https://www.postgresql.org/docs/current/protocol-flow.html>
- `PREPARE`, `EXECUTE`, `pg_prepared_statements`: <https://www.postgresql.org/docs/current/sql-prepare.html>, <https://www.postgresql.org/docs/current/view-pg-prepared-statements.html>
- `EXPLAIN`: <https://www.postgresql.org/docs/current/sql-explain.html>
- Error reporting and logging (including `debug_print_*`): <https://www.postgresql.org/docs/current/runtime-config-logging.html>
