---
layout: default
title: "Continuous Learning Document — SQL & Database Engineering"
---

# Continuous Learning Document

A consolidated, evolving synthesis of the course: mental models, key distinctions, patterns and connections. It is not a copy of the lessons. See the [roadmap](00_roadmap.md) for status and the [index](index.md) for navigation.

**Covers through:** Lesson 70.

---

## 1. Core mental models

**M1 — A database is a contract that outlives programs.** Persistence, integrity, concurrency and security belong with the data because many programs, scripts and people touch it. Anything enforced only in application code is enforced only on the paths that remember it.

**M2 — Declarative access plus data independence is the relational bargain.** You state *what* (logical relations); the engine decides *how* (physical access). You gain optimization for free, and you pay with the need to read plans and give the planner good information (statistics, indexes, constraints).

**M3 — Three layers, always separate them.**

| Layer | Question it answers | Examples |
|---|---|---|
| Conceptual | What does the business have? | Employee works in Department |
| Logical | What relations, keys, constraints? | Tables, PK, FK |
| Physical | How is it stored and accessed? | Heap pages, B-tree indexes, `ctid` |

**M4 — Closure.** Operations on relations return relations, so queries compose (subqueries, CTEs, views).

## 2. Theory versus SQL (the deviation table)

| Relational model | SQL / PostgreSQL | Consequence |
|---|---|---|
| Set of tuples | Bag of rows | Duplicates unless a key/`DISTINCT` prevents them |
| Unordered | Unordered unless `ORDER BY` | Never rely on "natural" order |
| Attributes by name | Columns also positional | `INSERT` without column list and `ORDER BY 1` are fragile |
| No missing values | `NULL` and three-valued logic (Lesson 03) | `= NULL` never matches |

### Algebra ↔ SQL (Lesson 02)

| Algebra | SQL | Watch for |
|---|---|---|
| σ | `WHERE` | keeps only TRUE (not FALSE/UNKNOWN) |
| π | `SELECT DISTINCT` | plain `SELECT` is a bag |
| ρ | `AS` | mandatory for self-joins |
| × | `CROSS JOIN` | forgotten join condition = accidental × |
| ⋈θ | `JOIN ON` | inner join drops unmatched rows |
| ∪ ∩ − | `UNION` `INTERSECT` `EXCEPT` | `ALL` = bag; multiplicities m+n, min, max(m−n,0) |
| ⋉ / ▷ | `EXISTS` / `NOT EXISTS` | semi-join never fans out |
| ÷ | double `NOT EXISTS` / count compare | vacuous truth on empty divisor |

**M5 — A query is an expression tree** over closed operators; a plan is that tree with algorithms attached. The optimizer rewrites among equivalent expressions (selection pushdown, join reordering) using cost estimates.

**M6 — Quantifiers hide in English.** "some" → `EXISTS`; "none" → `NOT EXISTS`; "every" → ¬∃¬ (double negation). Algebra and safe calculus are equivalent (Codd); SQL blends both; SQL goes beyond both with aggregation, ordering and recursion.

**M7 — Changing `UNION`↔`UNION ALL` or adding/removing `DISTINCT` is a semantic change**, not an optimization, unless constraints guarantee uniqueness. Set operators and `DISTINCT` treat NULLs as equal, unlike `=`.

### NULL and three-valued logic (Lesson 03)

**M8 — NULL is a marker for absence, not a value; SQL logic has three truth values (TRUE, FALSE, UNKNOWN).** Unknown infects: `F AND U = F`, `T OR U = T`, otherwise U. `x = x` and `p OR NOT p` are not always true.

| Context | Keeps / accepts |
|---|---|
| `WHERE`, `HAVING`, `ON`, `CASE WHEN` | only TRUE |
| `CHECK` | anything not FALSE (UNKNOWN passes) |
| `EXISTS` | never UNKNOWN |
| `UNIQUE` | NULLs don't conflict by default; `NULLS NOT DISTINCT` (PG 15+) changes it |

| Need | Use |
|---|---|
| test for missing | `IS NULL` / `IS NOT NULL` |
| null-safe `=` / `<>` | `IS NOT DISTINCT FROM` / `IS DISTINCT FROM` |
| default / sentinel to NULL | `COALESCE` / `NULLIF` |
| anti-join | `NOT EXISTS` (not `NOT IN` unless the list is provably non-NULL) |

- Aggregates skip NULLs: `count(*)` ≠ `count(col)`; `avg` divides by non-null count; empty `sum` = NULL.
- NULLs are "equal" for `DISTINCT`, `GROUP BY`, set operators; "not equal" for `=`, joins, `IN`. ORDER BY: NULL sorts largest (last ASC) in PG.
- Design: default `NOT NULL`; nullable FK = optional relationship; no sentinels; separate table for facts that exist together; document what NULL means.

**M9 — Grain-first query thinking.** (1) What is one output row? (2) Which relations and cardinalities? (3) Predicates incl. NULL behavior. (4) Edge cases: NULL, empty, duplicates, ties. (5) Verify counts against constraints. Logical clause order: FROM → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT (Lesson 05); the physical plan reorders freely.

### The SQL language landscape (Lesson 04)

**M10 — SQL is a standard (ISO/IEC 9075) plus dialects; portable in shape, not in detail.** Label every behavior: [Standard] / [PG] / [PG n+]. Conformance is partial in every engine.

| Family | Statements | Notes |
|---|---|---|
| DDL | `CREATE/ALTER/DROP`, `TRUNCATE`* | **Transactional in PostgreSQL**; strong locks |
| DML | `INSERT/UPDATE/DELETE/MERGE` | write new row versions (MVCC) |
| DQL | `SELECT` | read-only |
| DCL | `GRANT/REVOKE` | blast radius, least privilege |
| TCL | `BEGIN/COMMIT/ROLLBACK/SAVEPOINT` | autocommit outside blocks |

**Lexical rules:** keywords case-insensitive; unquoted identifiers fold to lowercase; `"quoted"` = exact identifier; `'single'` = string; avoid reserved words; `;` is a client separator.

**Statement behavior cheat-sheet**

| Topic | Remember |
|---|---|
| `DELETE` vs `TRUNCATE` vs `DROP` | subset+MVCC / all rows, `ACCESS EXCLUSIVE`, no row triggers, FK-refused / removes object |
| `ALTER` | not free: type changes usually rewrite; `NOT NULL`/FK validation scan; `ADD COLUMN` w/ constant default is metadata-only on PG 11+ |
| `INSERT` | list columns; multi-row is atomic; `RETURNING` for ids (never `max(id)`) |
| `UPDATE`/`DELETE` | no `WHERE` = all rows; `UPDATE ... FROM`/`DELETE ... USING` [PG] need ≤1 match per target |
| Errors in a txn | transaction aborted until `ROLLBACK` |
| Safe destructive workflow | `BEGIN` → statement → verify (`RETURNING`/`SELECT`) → `COMMIT`/`ROLLBACK` |
| `DROP ... CASCADE` | drops dependent *objects*, not rows of other tables; ≠ `ON DELETE CASCADE` |

### SELECT, expressions and processing order (Lesson 05)

**M11 — Logical processing order (meaning, not implementation):**
`FROM/JOIN → WHERE → GROUP BY → HAVING → window → SELECT list (aliases born) → DISTINCT → set ops → ORDER BY → LIMIT/OFFSET/FETCH`.
Derived facts: no alias in `WHERE`/`HAVING`; `ORDER BY` sees aliases (bare names only); PG lets `GROUP BY` use an alias; aggregates can't be in `WHERE`; `LIMIT` without `ORDER BY` is arbitrary; the planner may reorder physical work if results are equal.

**M12 — Expression evaluation order is not guaranteed** (no left-to-right `AND`/`OR` short-circuit). Guard inside the expression (`x / NULLIF(y, 0)`, `CASE`), never rely on a neighboring predicate.

**Error → stage:** syntax = parser · "does not exist"/"operator does not exist" = analysis · "division by zero"/"invalid input"/"out of range" = evaluation.

| Tool | Behavior |
|---|---|
| `CASE WHEN` | first TRUE branch; no `ELSE` → NULL; branches unify to one type (typed mismatch → "types … cannot be matched"; untyped literal → coerced, may fail with invalid input syntax); simple `CASE x WHEN NULL` never matches |
| `COALESCE(a,b,..)` | first non-NULL, lazy; types must unify |
| `NULLIF(a,b)` | NULL if `a = b`; division guard, sentinel cleanup |
| `GREATEST/LEAST` | PG ignores NULLs (deviation) |
| `int / int` | truncates toward zero; `%` sign of dividend |
| `CAST` / `::` | can fail, round (`3.7::int = 4`), overflow, defeat indexes |
| `now()` | transaction time (fixed); `clock_timestamp()` = wall clock |
| `'5'` vs `'5'::text` | unknown literal adapts; typed text does not |

Select-list hygiene: explicit columns (shape stability, I/O, index-only scans); always `AS`; identifiers (sort fields, columns) can't be bound parameters → allowlist.

### Types: numeric, text, boolean, collation, encoding (Lesson 06)

**M13 — A type fixes domain, representation, operators and semantics at once.** Choose for correctness first, then size and speed.

| Need | Choose | Avoid / why |
|---|---|---|
| Whole numbers | `integer`; **`bigint` for keys that may grow** | `int` keys on big tables: ~2.1B ceiling, later rewrite under lock; no unsigned in PG; overflow is an error |
| Money / audited | `numeric(p,s)` or integer minor units; define rounding policy | `float`, `money` (locale-dependent) |
| Measurements | `double precision` | `=` on computed floats; sums are order-dependent |
| Text | `text`; `varchar(n)` only for a real limit | `char(n)` (padding, not faster), `varchar(255)` by habit |
| Flags | `boolean NOT NULL DEFAULT ...` | nullable tri-state; low-selectivity indexes (use partial) |

- `numeric(p,s)`: p total digits, s after the point; scale rounds (half away from zero), precision overflows → error. `3.7::int = 4`; literal with `.`/exponent is `numeric`.
- `n` in `varchar(n)` counts **characters**; explicit cast truncates, assignment errors. `''` ≠ NULL in PG.
- **Collation** = comparison/order rules; **also defines B-tree order**. `"C"` = byte order. Library/OS changes can invalidate text indexes (ICU / PG 17 builtin provider reduce risk). **Encoding** = bytes↔chars; use UTF8; fixed per database. Normalization forms make look-alike strings unequal.
- `UNIQUE` is exact-match: canonicalize case + Unicode form (`lower()`/`citext`/expression index, Module 12).

### Time (Lesson 07)

**M14 — Three kinds of time: instant, civil (wall-clock) time, duration.** Every temporal bug stores one as another.

| Fact | Type |
|---|---|
| Event / audit / `created_at` | `timestamptz NOT NULL DEFAULT now()` |
| Calendar date (hire date, due date) | `date` |
| Time of day | `time` (avoid `timetz`) |
| Future local appointment | local `timestamp` (or date+time) **+ IANA zone name** |
| Duration / offset | `interval` (months, days, microseconds kept separate) |

- `timestamptz` stores an **instant**, not a zone; output uses the session `TimeZone`; bare strings are interpreted in the session zone. Keep sessions in UTC; convert at the edge.
- `AT TIME ZONE` flips type: `timestamptz → timestamp` (wall clock in Z) and `timestamp → timestamptz` (interpret digits as Z). Check `pg_typeof`.
- `1 day` ≠ `24 hours` across DST; `1 month` clamps month-end and compares as 30 days; DST gaps/overlaps need validation; zone rules change (tzdata), so store intent for future local events.
- `now()` = transaction start; `clock_timestamp()` = real time; `DEFAULT 'now'` is a bug.
- Periods: **half-open `[start, end)`**; never `BETWEEN` on timestamps; don't wrap indexed columns in `::date`/`date_trunc` (use ranges); state the zone when bucketing by day.
- Use ISO 8601 input; `DateStyle` makes `'01/02/2024'` ambiguous. Drivers may shift `date`/`timestamp` by process zone; JS `Date` is ms vs PG µs.

### Rich types and coercion (Lesson 08)

**M15 — Types that stretch the relational model trade enforcement for flexibility.**

| Type | Use | Watch for |
|---|---|---|
| `uuid` | decentralized ids | 16 B keys; random v4 hurts index locality/WAL; v7 (PG 18+) time-ordered; ids ≠ authorization; never store as text |
| `jsonb` (not `json`) | sparse/variable attrs, external payloads | no FK/NOT NULL/types per field; weak planner stats; whole-value rewrite; `->>` returns **text**; JSON null ≠ SQL NULL; promote hot fields (generated columns); GIN / expression indexes |
| arrays | small lists, `= ANY($1)` params, tags | 1-indexed; out-of-range → NULL; no FK on elements; not normalized |
| enum | small, stable, closed sets | add-only (no drop/reorder); case-sensitive; ordered by declaration; lookup table if values carry data |
| `bytea` | small blobs, hashes | big files → object storage + key/checksum |
| domain | reusable typed constraint | NULL passes `CHECK`; altering revalidates all columns |
| range types | periods `[ )` | pair with exclusion constraints (Module 9) |

**M16 — PostgreSQL coercion is rule-based and strict.** Casts have levels: implicit / assignment / explicit. `unknown` literals adopt context type (`'1'::int + '2'` ok; `'1' + '2'` → "operator is not unique"). `CASE`/`UNION`/`COALESCE`/`ARRAY[]` resolve to one common type. Cross-type comparisons can put a cast on the **column** and defeat an index (numeric column vs float param) → match parameter types to column types; type parameters explicitly. Never add implicit custom casts.

### Filtering and sargability (Lesson 09)

**M17 — A predicate is σ; the engine either *searches* by it (index) or *tests* every row.** Sargable = the indexed expression appears bare against a constant/parameter with a supported operator.

| Blocker | Fix |
|---|---|
| `lower(col) = x` | expression index on `lower(col)` |
| `ts::date = d`, `date_trunc(...) = x` | half-open range on the bare column |
| `col + 1 = x` | move arithmetic to the constant |
| `LIKE '%abc'`, `ILIKE`, regex | `pg_trgm` GIN/GiST (or full-text) |
| `LIKE 'abc%'` with default index, non-`C` collation | `text_pattern_ops` (or `C`-collation index); even `C.UTF-8` libc didn't qualify in the PG 16 test |
| `numeric_col = float8_param` | cast the **parameter**, not the column |
| `OR` across columns | OK via BitmapOr only if every branch is indexable and selective |

**M18 — Selectivity decides, not just indexability.** Rare value (5%) → bitmap index scan; common value (70%) → seq scan, correctly. Partial index for the hot rare state. Redundant indexes can hide the one you designed → check which index the plan uses.

- Precedence (high→low): `::` > unary − > `^` > `* / %` > `+ -` > other ops > `BETWEEN IN LIKE` > comparisons > `IS` > `NOT` > `AND` > `OR`. **Parenthesize every mixed AND/OR.**
- `BETWEEN` inclusive both ends (`SYMMETRIC` swaps); `IN` = OR chain; NULL in `NOT IN`/`<> ALL` → no rows; `NOT LIKE` also drops NULLs; use `IS DISTINCT FROM`.
- `LIKE`: `%` `_`, case-sensitive, `ESCAPE`; escape user wildcards (not a substitute for parameters). ≤65,535 bind parameters → use `= ANY($1::int[])`.
- Dynamic filters: allowlisted column/operator fragments in code + bound values; avoid `(col = $1 OR $1 IS NULL)` mega-queries.
- **Measured data hygiene:** deterministic lab data can carry accidental correlations (the first v2 generator tied order status to customer country); check distributions before drawing conclusions. Plans in lessons are from PostgreSQL 16.15 `EXPLAIN (COSTS OFF)`; reproduce reasoning, not text.

### Sorting and pagination (Lesson 10)

**M19 — A table has no order; only `ORDER BY` creates one, and only a *total* order is deterministic.** End every display/paging `ORDER BY` with a unique key. Ties come back in any order, can differ per run/plan, and with `LIMIT` they decide *which rows exist* (observed: one id on two consecutive pages, another never shown).

**M20 — A page is a position. Offset counts rows; keyset names a value.** `OFFSET m` produces `m + n` rows (observed `actual rows=100005` for 5 returned) and shifts under writes (observed duplicate). Keyset `WHERE (a,b) < (x,y) ORDER BY a DESC, b DESC LIMIT n` with a matching index stays flat (`actual rows=5` at depth 100,000) and stable; cost: no page jumping, careful cursor.

| Topic | Rule |
|---|---|
| NULL placement | PG: NULL is *largest* → `ASC` last, `DESC` first; say `NULLS FIRST/LAST`; index must declare the same |
| Alias in `ORDER BY` | Bare name → **output** column first; inside expressions only **input** columns; `DISTINCT` needs sort keys in the select list |
| Index supplies order | Forward or backward; mixed `a DESC, b ASC` needs an index with that mix, else `Incremental Sort` (PG 13+) or `Sort` |
| `ORDER BY ... LIMIT n` | `top-N heapsort` without a matching index; `external merge` when spilling past `work_mem` |
| Collation | Text order and index order follow it; `C.UTF-8` ≠ ICU ≠ `en_US`; libc locale changes can invalidate text indexes |
| `FETCH FIRST n ROWS WITH TIES` | Standard, PG 13+; variable row count; not for paging |
| Cursor | All sort keys incl. unique tiebreaker; same directions (else explicit `OR` form); NULL branches; lossless values (numeric/int > float; full-µs timestamps); same filters; signed; bound parameters |
| User-controlled sort/limit | Allowlisted fragments, page-size cap, authorize sortable columns |

### Aggregation (Lesson 11)

**M21 — `GROUP BY` sets the grain; most aggregate bugs are grain bugs.** One output row per distinct key combination; the input to the aggregate is the rows *after* the join. A join that repeats parent rows inflates parent-level sums (observed: `sum(c.id)` ×20 on Meridian v2). Aggregate children first, or count `DISTINCT` keys; cross-check against an independent query.

**M22 — Aggregates ignore NULL (except `count(*)`) and return NULL over nothing (except `count`).** No `GROUP BY` → exactly one row even on empty input; `GROUP BY` on empty input → zero rows; NULLs form one group.

| Topic | Rule |
|---|---|
| `WHERE` vs `HAVING` | `WHERE` = rows before grouping (no aggregates); `HAVING` = groups after (no select aliases); put non-aggregate tests in `WHERE` |
| Select-list rule | Grouped expr, aggregate, or column functionally dependent on a grouped **primary key** (PG recognizes PK only); `any_value` is PG 16+; `GROUP BY ALL` is a syntax error on 16.15 |
| `DISTINCT` aggregates | De-duplicate values per group; `count(DISTINCT key)` good, `sum(DISTINCT measure)` nearly always wrong; multi-column → row value `count(DISTINCT (a,b))` |
| Ordered/collection aggregates | `string_agg(x, ',' ORDER BY ...)`; `array_agg` keeps NULLs, `string_agg` skips; empty input → NULL |
| Result types | `count`→bigint; `sum(int)`→bigint; `sum(bigint/numeric)`, `avg(int)`→numeric; float sums carry error |
| After `LEFT JOIN` | Count `o.id`, not `*`; optional-side filters in `ON`, not `WHERE` |
| Execution | HashAggregate (spills in batches past `work_mem`, PG 13+) vs GroupAggregate (sorted input); Partial/Finalize under parallelism; `count(*)` scans (MVCC); `max(indexed col)` = backward index `LIMIT 1` |
| Disclosure | Small groups reveal individuals: minimum group size in user-facing statistics |

### Conditional aggregation, grouping sets, statistics (Lesson 12)

**M23 — Ask one question with several answers: one scan, many aggregates, many grouping levels.** `aggregate FILTER (WHERE ...)` gives each measure its own row subset; `GROUPING SETS`/`ROLLUP`/`CUBE` give each report level its own grouping, from one pass (`MixedAggregate`).

| Topic | Rule |
|---|---|
| `FILTER` vs `CASE` | `count(CASE ... THEN x END)` or `sum(CASE ... THEN 1 ELSE 0 END)`; **`count(... ELSE 0)` counts every row** (observed 200000 vs 140000); `FILTER` works with `DISTINCT`/`ORDER BY`/ordered-set aggregates |
| Empty conditions | `count` → 0; `sum`/`avg` → NULL; `coalesce` for reports; `nullif(denominator, 0)`; `100.0 *` avoids integer division |
| Pivot | One conditional aggregate per output column; columns fixed in query text; keep stored results long |
| Sets | `ROLLUP(a,b)` = (a,b),(a),() ; `CUBE(a,b)` = all 2ⁿ subsets; `GROUPING SETS` explicit; `GROUP BY DISTINCT` (PG 14+) de-duplicates composed sets; `()` always yields a row, even on empty input |
| Subtotal NULL vs data NULL | `GROUPING(col)` = 1 when aggregated away; multi-arg is a bitmask; never `coalesce` to label subtotals |
| Statistics | `stddev`/`variance` are **sample**; `_pop` divides by n; single row → samp NULL, pop 0; no `median()` → `percentile_cont(0.5) WITHIN GROUP (ORDER BY x)` (returns `double precision`; `_disc` keeps input type); `corr`/`regr_*` ignore NULL pairs, NULL if constant |
| Disclosure | Subtotals + totals allow differencing of suppressed small cells |

### Join fundamentals (Lesson 13)

**M24 — A join is `σcond(A × B)`: the result is the set of matching *pairs*, so its size comes from cardinality, not from input sizes.** One-to-many repeats the "one" row per match; many-to-many multiplies; no match drops the row (inner join); NULL keys never match.

| Topic | Rule |
|---|---|
| Syntax | `JOIN ... ON` (relationships) + `WHERE` (filters); `USING (k)` merges the column; **avoid `NATURAL JOIN`** (joins on names; no shared names → silent cross join: 800,200,000 rows) and comma joins |
| Inner `ON` vs `WHERE` | Equivalent for inner joins; **not** for outer joins (Lesson 14) |
| NULL keys | Never match in `=`; `IS NOT DISTINCT FROM` opts in (may limit join methods) |
| Fan-out | Sum of a "one"-side value after joining "many" is inflated (858,273.58 vs 429,130.00); fix: aggregate first, `EXISTS` for filter-only tables, count `DISTINCT` keys; `DISTINCT` hides the cause |
| Self joins | Alias each use; `a.id < b.id` = each unordered pair once; `<>` = twice; none = self pairs too; inner self join drops NULL-key (top of hierarchy); depth → recursion (Lesson 18) |
| `CROSS JOIN` | For combinations/skeletons; accidental = |A|×|B| (2,000,000,000); size with `count(*)` first |
| Range/theta joins | Half-open ranges; overlapping ranges duplicate rows (200,000 → 240,811); verify counts before/after |
| Planner | Inner join order is the planner's; `join_collapse_limit` = 8; comma and `JOIN` forms plan identically |
| Junction table | Implements many-to-many; composite PK `(order_id, line_no)`; Meridian v2.1 `orders.total` is deliberately not the sum of lines |

### Outer, semi and anti joins (Lesson 14)

**M25 — Preserved vs null-extended side: `ON` decides who matches; `WHERE` filters the result *including* the NULL-extended rows.** A `WHERE` on the optional side turns a left join into an inner join (plan shows plain `Hash Join`); an inner join after a left join to its optional table does the same.

**M26 — Semi/anti joins are existence questions, not row-combining joins.** `EXISTS`/`IN` = semi (never multiplies); `NOT EXISTS` / `LEFT JOIN … IS NULL` = anti. `NOT IN (subquery)` is UNKNOWN for every non-member if the set contains one NULL → zero rows.

| Topic | Rule |
|---|---|
| Outer joins | `LEFT` = inner ∪ unmatched left (NULL right); `RIGHT` is mirrored; `FULL` keeps both; `FULL` needs hashable/mergeable equality (else error) |
| Counting | `count(optional.pk)` not `count(*)`; aggregate children first then `LEFT JOIN` + `coalesce` |
| Anti-join marker | A never-NULL column of the optional table (its PK); `e.manager_id IS NULL` returned all 4 departments |
| 3VL table | `2 IN (1,NULL)` = UNKNOWN; `2 NOT IN (1,NULL)` = UNKNOWN; `NOT IN (empty)` = TRUE; `IN (empty)` = FALSE |
| Which form | Existence → `EXISTS`/`IN`; absence → `NOT EXISTS`; avoid `NOT IN (subquery)` or add `IS NOT NULL`; fix with `NOT NULL`/FK constraints |
| Plans (16.15) | `NOT EXISTS` and `LEFT JOIN…IS NULL` → `Hash Anti Join`; `EXISTS`/`IN` → semi join (merge semi in lab); `NOT IN` → `NOT (hashed SubPlan)`, degrading to `SubPlan`+`Materialize` when `work_mem` is small |
| `FULL JOIN` use | Reconciliation: only A / only B / both (4266 / 2867 / 2867 in the lab); prove with `UNION`/`INTERSECT` |
| Existence leaks | Probing existence through a join/`EXISTS` can disclose data the user cannot read |

### Join algorithms (Lesson 15)

**M27 — Three ways to find partners: loop, hash, merge. The plan node name = join type + algorithm; the numbers (`actual rows × loops`) tell how much work was done.**

| Algorithm | Handles | Needs | Signature in plans |
|---|---|---|---|
| Nested loop | any condition; all types except `FULL` | few outer rows + indexed (or tiny) inner | `loops=N` on the inner child; `Rows Removed by Join Filter` (non-equi: 600,000 pairs examined for 200,000 rows); `Memoize` (PG 14+: `Hits`/`Misses`), `Materialize` |
| Hash join | equality | memory for the build side | `Hash` child = build; `Buckets`, `Batches` (>1 = spilled; 8 at `work_mem=64kB`) |
| Merge join | equality | sorted inputs (index or `Sort`) | `Merge Cond`; presorted index scans on both sides (PK–PK) need no sort |

| Topic | Rule |
|---|---|
| Reading plans | First child = outer (probe); innermost nodes first; total rows = `actual rows × loops`; compare estimated `rows=` to actual |
| FK indexes | PG indexes only the referenced side; child side (`orders.customer_id`) usually needs one: 20 rows instead of `Rows Removed by Filter: 199980`; costs ≈1.5 MB here + write maintenance; also speeds parent deletes/updates |
| With index present | Planner switched bulk Colombian query from hash to index nested loop (2000 loops × 20 rows) — shape ≠ speed; measure |
| `enable_*` | Diagnostics in a session only; never global fixes; fix statistics/indexes/query/memory instead |
| Memory | `work_mem` is per node × worker × connection; `hash_mem_multiplier` scales hash memory |
| Safety | `EXPLAIN ANALYZE` executes statements (wrap DML in `ROLLBACK`); plans can reveal schema/values |

### Subqueries (Lesson 16)

**M28 — A subquery is a value, a row, a set or an existence test; correlation decides how often it runs.** Uncorrelated → computed once (`InitPlan`); correlated scalar → `SubPlan` per outer row (`loops` = outer rows); `EXISTS`/`IN`/`NOT EXISTS` → semi/anti joins.

**M29 — Quantifiers are 3VL over a set: `ANY` = OR-chain, `ALL` = AND-chain.** Empty set: `ALL` TRUE, `ANY` FALSE; a NULL in the set makes `ALL`/`NOT IN` UNKNOWN. `> ALL (S)` ≠ `> (SELECT max)` on empty sets (3 vs 0 in the lab).

| Topic | Rule |
|---|---|
| Scalar subquery | One column; >1 row = **run-time error**; 0 rows = **NULL**; aggregate always gives 1 row; make single-row structural (aggregate, unique key, total order + `LIMIT 1`) |
| Scoping | Inner sees outer, not reverse; an unknown unqualified inner name binds to the **outer** column silently (returned 5 instead of 0); inner names shadow outer ones; qualify everything |
| Equivalences | `= ANY` ≡ `IN`; `<> ALL` ≡ `NOT IN`; `= ANY ($1::int[])` = one bound list, one index condition |
| Rewrite | Correlated aggregate → aggregate-first derived table + join (302 = 302 in the lab); `EXISTS` for existence; windows/`LATERAL` for top-N; correlated is fine when small and indexed |
| Derived tables | Alias required through PG 15, optional in PG 16; aggregate-first pattern |
| DML | `UPDATE … SET x = (subquery)` writes NULL for unmatched rows (even clobbers values; fails on NOT NULL) → `UPDATE … FROM` or `coalesce` |
| Row subqueries | `(a,b) IN (SELECT …)`; a NULL field → UNKNOWN |

### CTEs and materialization (Lesson 17)

**M30 — A CTE is a name, not an execution strategy.** For plain `SELECT` it means the same as the nested subquery. PG 12+: side-effect-free, non-recursive, **single-use** → inlined (same plan as a derived table); **referenced twice**, **volatile**, or **data-modifying** → computed once and read by `CTE Scan`. Read the plan, not the text.

**M31 — Materialization trades repeated work for lost pushdown.** `MATERIALIZED` computes once but the outer filter/index cannot reach inside (`Rows Removed by Filter: 199999` on the lab); `NOT MATERIALIZED` repeats the work per reference but allows filters and indexes. Test both with `EXPLAIN (ANALYZE)`; neither is a default.

**M32 — Data-modifying CTEs always run once, on one snapshot.** Sub-statements cannot see each other's writes; pass rows with `RETURNING`; order is unspecified; top level only. `DELETE … RETURNING` → `INSERT` moves rows atomically in one statement.

| Topic | Rule |
|---|---|
| Scoping | Later CTEs see earlier ones only (no forward refs without `RECURSIVE`); duplicate names error; a CTE name **shadows** a table name; header alias list may be shorter than the column list |
| Pre-PG 12 | Every CTE was materialized (an optimization fence); online advice about "forcing" the planner dates from then (documented, not run) |
| Laziness | `SELECT` CTEs are evaluated on demand (`LIMIT 1` stopped the CTE scan at 1 row); unreferenced ones vanish from the plan; DML CTEs always complete |
| Volatile | `random()` CTE is not inlined; two derived tables = two evaluations; do not rely on `NOT MATERIALIZED` for volatile bodies |
| CTE vs temp table | CTE: one statement, no index, no own statistics; temp table: indexable, `ANALYZE`-able, multi-statement |
| Get-or-create | `INSERT … ON CONFLICT DO NOTHING RETURNING` + fallback `SELECT`; consumes an identity value on conflict (id 3, not 2); fallback sees only the statement snapshot |

### Recursion and LATERAL (Lesson 18)

**M33 — A recursive CTE is iteration over a working table.** Anchor once; the recursive term sees only the previous step's rows; stop when a step returns nothing. Plan: `Recursive Union` + `WorkTable Scan` (`loops` = iterations). **You** guarantee termination.

**M34 — `UNION` dedupes whole rows only.** On a DAG `UNION ALL` gave node 4 twice, `UNION` once; with a `hops` counter `UNION` removed nothing (9 rows, not 4). Safe guards: depth bound, path `<> ALL`, `CYCLE` (PG 14+).

**M35 — `LATERAL` is correlation for `FROM` items: per left row, many rows and columns.** Inner/left only; `CROSS` drops empty groups, `LEFT … ON true` keeps them; aggregate laterals always return a row. Top-N per group = lateral + `ORDER BY … LIMIT N` + index `(group_key, sort cols)` (inner `loops=500`, 3 rows each, no `Sort`).

| Topic | Rule |
|---|---|
| Types | Anchor fixes types: cast it (`'a'::text`, `1::bigint`, `0::numeric`) or error `has type … in non-recursive term but … overall` |
| Restrictions | Recursive term: no aggregate, one reference, not in outer join nullable side, not in a subquery, anchor cannot reference itself |
| `SEARCH` / `CYCLE` | PG 14+: `SEARCH BREADTH\|DEPTH FIRST BY k SET ord`; `CYCLE k SET flag USING path` — closing row emitted, not expanded |
| `LIMIT` guard | Infinite recursion + outer `LIMIT 5` ends (on-demand evaluation) — a safety net, never the design |
| Functions in `FROM` | Implicitly lateral (`unnest(e.col)`) |
| Missing `LATERAL` | `invalid reference to FROM-clause entry … mark this subquery with LATERAL` |
| Shortest path | `min(hops)` after enumerating all simple paths can explode on big graphs |

### Window functions (Lesson 19)

**M36 — A window function annotates rows; it never collapses them.** `fn() OVER (PARTITION BY … ORDER BY …)`; NULLs form one partition; computed after `WHERE/GROUP BY/HAVING`, before `DISTINCT/ORDER BY/LIMIT`, so filter on it from an outer query. Where you filter relative to the window changes the numbering (`rn` 12/13 vs 1/2 in the lab).

**M37 — Ties and NULLs decide which ranking function is right.** `row_number` unique (arbitrary among ties without a tiebreaker), `rank` ties + gaps (3,3,5), `dense_rank` ties, no gaps (3,3,4); NULL ranks **first** under `DESC` unless `NULLS LAST`.

**M38 — The default frame explains the classic surprises.** With a window `ORDER BY` the frame ends at the current row *and its peers*: `last_value` = current row; `sum() OVER (ORDER BY x)` is a running value in which ties share a result (250, 250). `lag/lead` use partition position, `first/last/nth_value` use the frame (Lesson 20).

| Topic | Rule |
|---|---|
| Errors | window fn in `WHERE`/`GROUP BY` not allowed; nested window calls not allowed; `DISTINCT` inside a window aggregate not implemented; `QUALIFY` does not exist |
| Share of total | `sum(sum(x)) OVER ()` after `GROUP BY`: one `WindowAgg` over the `HashAggregate` |
| Latest per group | `row_number() OVER (PARTITION BY g ORDER BY ts DESC, pk DESC)` then `= 1` (not `rank`, ties) |
| Plan | `WindowAgg` over `Sort(partition, order)`; same window spec shares one pass; different specs add `WindowAgg`+`Sort`; `Run Condition` (PG 15+) trims top-N output but the sort still happens; a matching index removes the sort |
| Pushdown | Partition-key filters push below the window; other filters cannot (they change numbering) |
| Top-N per group | window + filter vs `LATERAL` + index: measure |
| `ntile(n)` | equal-count buckets, earlier buckets one row larger (6 rows, 4 buckets: 2,2,1,1) |
| Named windows | `WINDOW w AS (…)`; `OVER (w ORDER BY …)` extends a base without `ORDER BY` |

### Window frames (Lesson 20)

**M39 — Partition ⊃ ordering ⊃ frame.** The frame is the slice of the ordered partition a function reads *for this row*; it moves with the row. `ROWS` counts physical rows, `RANGE` measures **value distance** on one `ORDER BY` column (ties are peers; `interval` offsets for dates), `GROUPS` counts peer groups (PG 11+).

**M40 — Same function, different question.** Running total = `ROWS UNBOUNDED PRECEDING` with a unique key; trailing average = `ROWS n PRECEDING`; time window = `RANGE INTERVAL`; "versus the rest" = whole-partition frame + `EXCLUDE CURRENT ROW`. Ties table lab (x = 10,20,20,30,50): ROWS 1-preceding 10,30,40,50,80; RANGE 10,40,40,30,50; GROUPS 10,50,50,70,80.

**M41 — "7 rows" is not "7 days".** With missing days a 7-row frame reached back 9 days (7 rows vs 4 in `RANGE INTERVAL '6 days'`). Edge frames are smaller (`count(*)` shows it); empty frames: `sum/avg` NULL, `count` 0.

| Topic | Rule |
|---|---|
| Default frame | with `ORDER BY`: `RANGE UNBOUNDED PRECEDING … CURRENT ROW` (peers included); without: whole partition |
| Boundary errors | start can't be `UNBOUNDED FOLLOWING`, end can't be `UNBOUNDED PRECEDING`, no preceding rows after `CURRENT ROW`/`FOLLOWING` start, offsets non-negative and non-null |
| `RANGE` offset | exactly one `ORDER BY` column, numeric/date-time only; date columns need an `interval` offset (cast the offset); `GROUPS` needs `ORDER BY` |
| Frame-aware functions | aggregates, `first_value`, `last_value`, `nth_value` |
| Frame-blind functions | `row_number`, `rank`, `dense_rank`, `percent_rank`, `cume_dist`, `ntile`, `lag`, `lead` |
| `EXCLUDE` | `CURRENT ROW`; `GROUP` (row + peers); `TIES` (peers, keeps the row); `NO OTHERS`; must follow a spelled-out frame (not `w EXCLUDE …`) |
| Plans | frames don't change the shape: different frames, same ordering → stacked `WindowAgg`s over **one** `Sort` |
| Look-ahead | `FOLLOWING` uses future rows: leakage in alerts/features |

### Analytical window patterns (Lesson 21)

**M42 — Islands are runs; label them, then group.** Integer/date keys: group by `key − dense_rank()` (use `dense_rank`/dedupe if keys repeat: `row_number` broke the lab: 5 wrong islands). Tolerances/timestamps: flag run starts with `lag`, running `sum` = island id. Gaps = `lead` and compare.

**M43 — Sessions are a business rule written as SQL.** New session when gap > threshold or no previous event; running `sum` per entity; tiebreaker in the order; **the threshold is data** (customer 1: 19 days → 14 sessions, 20 → 3, 30 → 1). Validate with an independent count (gaps + 1, row totals).

**M44 — Know what windows cannot do and use the workaround.** Ordered-set aggregates (`percentile_cont`) reject `OVER` → aggregate and join back, or `row_number`/`count`; `DISTINCT` in a window aggregate not implemented → first-appearance flag + running sum; no `IGNORE NULLS` in PG 16 → `count(v)` group id + `max(v)`.

| Topic | Rule |
|---|---|
| `ntile` | equal counts, ties can straddle buckets (515.01 in quartiles 3 and 4) |
| Records | running `max` with frame ending `1 PRECEDING`; first row's frame is empty (NULL) |
| Period-over-period | `lag` takes the previous *existing* row: needs a gap-free series; guard zero denominators with `nullif` |
| Pareto | unique order, keep rows with `cum - rev < threshold` (share *before* the row) |
| Carry forward | leading NULLs stay NULL; partition per series |
| Cumulative distinct | check against a direct `count(DISTINCT …)` at a point (2,453 by day 5; 10,000 for the month) |
| Latest per group | `DISTINCT ON`, `row_number() = 1`, or full-frame `last_value`: same answer |
| Plans | sessionization: two `WindowAgg`s over one `Sort`, then `Incremental Sort` (PG 13+) for the grouping |

### Design and ER modeling (Lesson 22)

**M45 — Three levels, three kinds of decision.** Conceptual = what exists + rules (entities, relationships, cardinality, optionality); logical = tables, keys, attributes; physical = PostgreSQL types, constraints, indexes. Requirements become testable sentences: "each X has at least/at most N Y".

**M46 — A database enforces maximum and mandatory-parent rules, not minimum-children or cross-row sums.** Lab: a shipment with **no lines** was accepted; 999 shipped vs 4 ordered was accepted. Make hard rules structural where possible (same-order rule via composite FKs `(shipment_id, order_id) → shipments(id, order_id)` + `(order_id, line_no) → order_items`), and **document what is not enforced**.

**M47 — Data refutes a rule, never proves it; catalog constraints are the declared truth.** Meridian profile: 198,000 orders have no lines; orders per customer exactly 20 (generator artefact); `orders.total` ≠ sum of lines for all 2,000 orders (derived value without an owner) while `unit_price` is a legitimate **snapshot**.

| Topic | Rule |
|---|---|
| Entities | strong (own identity), weak (identified via owner, e.g. `order_items`), associative (resolves M:N, carries attributes: `assignments`, `shipment_lines`) |
| 1:N / 1:1 / M:N | FK on the many side / FK + `UNIQUE` / associative table with two FKs |
| Uniqueness scope | tracking number unique **per carrier** → `UNIQUE (carrier_id, tracking_number)`; same number under another carrier accepted |
| Composite-FK target | a composite FK needs a `UNIQUE`/PK on the referenced column set (`UNIQUE (id, order_id)`) |
| Identity | a failed insert still consumes an identity value (ids 1, 3 — never 2) |
| FK indexes | not created automatically on the referencing column (Lesson 15) |
| Mermaid `erDiagram` | `||` one, `|o` zero/one, `}o`/`o{` zero+, `}|`/`|{` one+; `--` identifying, `..` non-identifying (unrendered in lab) |
| Stored vs derived | snapshot ok; derived aggregate only with an owner + reconciliation query |

### Keys, constraints and referential actions (Lesson 23)

**M48 — `CHECK` passes on NULL; `UNIQUE` allows several NULLs.** Pair `CHECK` with `NOT NULL`; `UNIQUE NULLS NOT DISTINCT` (PG 15+) treats NULLs as equal. Composite FK under `MATCH SIMPLE` skips the check if any column is NULL; use `NOT NULL` or `MATCH FULL`.

**M49 — Referential actions are lifecycle policy.** Owned children → `CASCADE`; shared references → `NO ACTION`/`RESTRICT`; optional links → `SET NULL` (column list PG 15+). `NO ACTION` ≠ `RESTRICT` only when the constraint is deferred (observed: deferred NO ACTION delete+child delete in one transaction commits; RESTRICT fails immediately).

**M50 — The referencing side of an FK has no index unless you create one.** Observed: the check query `SELECT 1 FROM ONLY cc x WHERE pid=$1 FOR KEY SHARE` planned as Seq Scan, then Bitmap Index Scan after `CREATE INDEX`. Meridian unindexed FKs: orders.customer_id, employees.department_id/manager_id, assignments.project_id, order_items.product_id.

| Topic | Rule |
|---|---|
| Natural vs surrogate | declare natural uniqueness either way; natural key updates need `ON UPDATE CASCADE` |
| bigint vs uuid | 8 vs 16 bytes; lab PK index 2208 kB vs 4264 kB at 100k rows (one observation) |
| `GENERATED BY DEFAULT` | explicit ids do not advance the sequence → later duplicate key |
| Conditional uniqueness | partial/expression `UNIQUE INDEX` (not deferrable, not an FK target) |
| Overlap rule | `EXCLUDE USING gist (room WITH =, during WITH &&)` + `btree_gist`; half-open ranges touching do not conflict |
| Deferral | only constraints are `DEFERRABLE` (index → syntax error); deferrable unique allows swaps in one UPDATE |
| `SET DEFAULT` | no default → NULL; default with no parent row → FK error |
| `SET NULL` on NOT NULL col | accepted at CREATE, fails at parent delete |
| Live tables | `ADD CONSTRAINT … NOT VALID` then fix data then `VALIDATE CONSTRAINT` |
| Generated column | same-row derivation owned by the DB; cannot be written directly |

### Audit, soft delete, temporal, multi-tenant, evolution (Lesson 24)

**M51 — `now()` is transaction start; `updated_at` needs a trigger.** A `DEFAULT` fires on insert only. Audit log triggers roll back with the transaction (no rows for rolled-back changes) and row-level triggers do **not** fire on `TRUNCATE` (observed).

**M52 — Soft delete changes uniqueness, FKs and every query.** Partial unique index `WHERE deleted_at IS NULL`, a live view, a decision about children; not erasure. FK still blocks hard delete of a referenced soft-deleted row (observed).

**M53 — Valid time vs transaction time; ranges + `EXCLUDE` forbid overlap, not gaps.** Half-open `[from,to)` ranges: boundary belongs to the next period (observed). Change the current row by closing it then inserting, in one transaction.

**M54 — Tenant id in every key makes cross-tenant references structurally impossible.** Composite FK `(tenant_id, cust_id) → cust(tenant_id, id)` rejected a cross-tenant order; single-column FK accepted it (observed).

**M55 — Know which ALTERs rewrite.** Observed on 16.15 via `relfilenode`: nullable ADD COLUMN no; constant DEFAULT no (PG 11+); volatile DEFAULT yes; NOT VALID check, VALIDATE, SET NOT NULL no; int→bigint, int→varchar yes; varchar widening no. Use expand/contract and batched backfills.

| Topic | Rule |
|---|---|
| Audit columns vs log | columns = last change; log (jsonb old/new) = history; protect with privileges |
| Staged NOT NULL | add col → `CHECK … NOT VALID` → backfill → `VALIDATE` → `SET NOT NULL` → drop check |
| `CREATE INDEX CONCURRENTLY` | cannot run inside a transaction block (observed error) |
| `DROP COLUMN` | metadata-only (`attisdropped`); irreversible |
| Rename compatibility | view aliasing the new name keeps old queries working |
| Multi-tenancy models | DB per tenant / schema per tenant / shared tables + `tenant_id` (+ RLS, Lesson 48) |

### Functional dependencies and normal forms (Lesson 25)

**M56 — An FD is a business rule; data refutes, never proves.** Observed: `category → price` refuted (4 groups), `order_id → product_id` refuted (1,334); but `customer_id → order_id` (lab coincidence) and `product_id → unit_price` (snapshot) showed 0 violations and are NOT rules.

**M57 — Closure finds keys.** X⁺ = all attributes ⇒ superkey. Recursive CTE implementation; R(A,B,C,D,E) with A→B, BC→D, D→E has the single key {A,C}.

**M58 — Normal forms: the key (1NF), the whole key (2NF), nothing but the key (3NF), every determinant a key (BCNF).** 3NF allows a determinant whose dependent is prime; BCNF does not, and may lose an enforceable FD (enrolment: teacher→course vs (student,course)→teacher).

**M59 — Decompose only on a key of one side.** Lossless: 4 tables rejoined = flat, 0 rows differ both ways; lossy: join on `category` turned 4,001 rows into 4,002,003. Zero spurious rows can be hidden by coincidence (customer→order in the lab).

| Topic | Rule |
|---|---|
| Anomalies | update (customer with 2 countries), insert (no customer without order), delete (customer vanishes with last order) |
| 2NF | non-prime attribute depends on part of a composite key (`ol_bad.product_name`) |
| 3NF test | for X→A: X superkey or A prime |
| 1NF in PG | arrays/jsonb OK when element-wise independence is not needed; `LIKE '%a%'` on a comma list matches 'ab' |
| Lost FD | no `CREATE ASSERTION` in PG; enforce via trigger/check query |
| Derived values | `orders.total` is an FD of order_id yet redundant with lines; handled by reconciliation (Lesson 64) |

### Higher normal forms and denormalization (Lesson 26)

**M60 — BCNF tables can still be redundant: independent multi-valued facts (MVD) need 4NF.** `ems(emp,skill,lang)`: 12 rows, one new language = +3 rows; a missing combination (Bo: 7 rows vs 9 = skills×langs) violates `emp ↠ skill`. Decompose into `(emp,skill)` + `(emp,lang)`; the split is lossless only if the MVD is a real rule.

**M61 — 5NF: a ternary fact decomposes into three binaries only under a cyclic business rule.** Observed: with the rule, rejoin = 4 = original; without one row, rejoin = 4 vs 3 (spurious `(S1,P1,J1)`).

**M62 — Data tests of losslessness are tests, not proofs.** `EXCEPT` both ways found 2 spurious rows (inconsistent data); equal counts can hide spurious+missing rows.

**M63 — Denormalize only for a measured problem, with an owner and a reconciliation query.** Observed: stored `order_count` read 42 buffers vs 471 for the join (20 customers), stale after a plain insert (20 vs 21), correct with a trigger (insert/move/delete), stale again with the trigger disabled. In this lab the flat table was larger (1,048,576 vs 663,552 bytes) and its report read more buffers (128 vs 33).

| Topic | Rule |
|---|---|
| 4NF | every non-trivial MVD has a superkey determinant |
| MVD check | `count(*) <> count(DISTINCT y)*count(DISTINCT z)` per X (X,Y,Z partition) |
| 5NF | every join dependency implied by candidate keys |
| Trigger limits | no `TRUNCATE`, can be disabled, hot-row contention, key-move case |
| Denormalization techniques | stored derived column, copied attribute, summary table, materialized view (Lesson 27), generated column (same row) |
| Snapshot vs derived | snapshot = true at event time, never recomputed; derived = needs upkeep |

### Views and materialized views (Lesson 27)

**M64 — A view is an inlined query, not storage and not a speed-up.** The plan shows only base tables; a filter on a grouping column is pushed below the aggregate, but an unindexed FK still means a full scan (1,539 buffers vs 3 through an indexed matview).

**M65 — View definitions freeze and protect.** `SELECT *` expands at creation (new columns don't appear); dropping a used column/table is blocked; `CREATE OR REPLACE VIEW` can only append columns (drop/rename/retype → errors).

**M66 — Updatable views are rewritten DML; rows can leave the view.** `WITH CHECK OPTION` rejects invisible writes; aggregate views need `INSTEAD OF` triggers. Views run with owner privileges; `security_invoker` (PG 15+) uses the caller's.

**M67 — A materialized view is stale until refreshed, refreshes transactionally, and refresh locks matter.** Observed 20 (mv) vs 21 (view), rollback restores; plain REFRESH = AccessExclusiveLock (reader hit `lock_timeout`), CONCURRENTLY = ExclusiveLock (reader fine) and needs a populated view + unique index (no WHERE). Not incremental, not updatable, no last-refresh time in the catalog.

| Topic | Rule |
|---|---|
| `WITH NO DATA` | creates unpopulated; querying errors; `pg_matviews.ispopulated` |
| Refresh strategies | manual, scheduler, application, event-driven, hand-made summary table |
| Age indicator | keep own `mv_refresh_log`; update only on success |
| View vs matview vs summary table | current+fast → fix indexes; stale OK → matview; current+cheap → summary table + reconciliation |
| Security | don't treat a view as a boundary without `security_invoker`/RLS/`security_barrier` review (Lesson 48) |

### Sequences, identity, generated columns, temp/unlogged, schemas (Lesson 28)

**M68 — Sequences are not transactional; gaps are normal.** Rollback consumed 3 (next 4); `CACHE 10` gave A=1,2,3 and B=11,12; `currval`/`lastval()` undefined in a fresh session. Not for gapless numbers or time order.

**M69 — Identity: `ALWAYS` rejects explicit ids (`OVERRIDING SYSTEM VALUE`), `BY DEFAULT` doesn't advance the sequence.** After loads with explicit ids repair with `setval(pg_get_serial_sequence(t,'id'), max(id))`. `UPDATE … SET id = DEFAULT` OK, other values error; `LIKE` doesn't copy identity (needs `INCLUDING IDENTITY`); smallint identity at 32767 → "reached maximum value".

**M70 — Generated columns (STORED only before PG 18; VIRTUAL is the default from 18): immutable same-row expressions, no refs to other generated columns, not writable;** `DROP EXPRESSION` (PG 13+) keeps the data.

**M71 — Temp and unlogged skip WAL but differ in durability.** 100k rows: permanent 11 MB WAL, unlogged 0, temp 40 bytes. Unlogged table: 1,000 rows → 0 after crash recovery, kept after a clean restart, not replicated; permanent FK to unlogged is an error. Temp tables live in `pg_temp_N`, first in the default path → shadow `public.orders` silently.

**M72 — Schemas/search_path: resolution order, creation target, privileges.** First *existing* schema receives new objects; PG 15+ ordinary roles can't `CREATE` in `public`; reading a schema needs USAGE + table privileges; `GRANT … ON ALL TABLES` misses future tables → `ALTER DEFAULT PRIVILEGES`; per-role and per-function `SET search_path` (security).

| Topic | Rule |
|---|---|
| Sequence limits | `nextval: reached maximum value of sequence "x" (n)`; `CYCLE` reuses numbers |
| serial vs identity | serial = default nextval + owned seq; identity = standard, `attidentity` a/d; both sequences dropped with table |
| Gapless numbering | counter table updated in the document's transaction (serializes writers; not run) |
| Unlogged use | rebuildable staging/caches only |
| Temp tables | session-private; autovacuum doesn't process them (docs) → analyze manually |
| Schema move | `ALTER TABLE … SET SCHEMA` (catalog change) |

### Functions, procedures, triggers and rules (Lesson 29)

**M73 — Volatility decides plans and correctness.** `WHERE id = f(5)`: VOLATILE → Seq Scan, 60 calls; STABLE → Index Scan, 2 calls; IMMUTABLE → constant folded, 1 call. Index expressions require IMMUTABLE (errors for STABLE, `to_char(date)`, `date::text`); a mislabelled IMMUTABLE function (reads a table) returned wrong rows via its index. SQL functions inline (`price * 1.19`); PL/pgSQL is opaque.

**M74 — Procedures can COMMIT; functions can't.** `invalid transaction termination` when a procedure with COMMIT is called inside BEGIN or a function commits; committed chunks survive a later failure. `EXCEPTION` blocks are subtransactions: the block's earlier writes roll back on error.

**M75 — SECURITY DEFINER: pin search_path, revoke PUBLIC.** Functions are executable by PUBLIC by default; definer function let a role read counts of a table it can't read; `proconfig` shows `search_path`.

**M76 — Triggers: alphabetical order, row vs statement, constraint triggers.** Same-kind triggers fire by name (b_aa before b_mm → 'skip' became 'SKIP', not skipped); row trigger fired 50× for 50 rows, transition-table statement trigger once; unbounded recursion → `stack depth limit exceeded`; deferred CONSTRAINT TRIGGERs enforced "≥1 line per shipment" and "shipped ≤ ordered" at COMMIT (races untested). Rules copy expressions: `nextval` ran twice (1|2) vs trigger (3|3).

| Topic | Rule |
|---|---|
| CREATE OR REPLACE FUNCTION | cannot change return type |
| Dynamic SQL | `format('%I'/'%L')`, `quote_ident`, `USING`; never concatenate |
| `SELECT … INTO STRICT` | errors on 0 or >1 rows |
| Trigger return | BEFORE ROW: row or NULL (skip); AFTER ignored |
| TRUNCATE | row triggers don't fire; statement `BEFORE TRUNCATE` does |
| Event triggers | DDL auditing/guardrails; superuser to create; can block DDL |

### Scans, B-tree structure and why indexes exist (Lesson 30)

- **M77.** An index changes the **access path**, never the result; without one a lookup reads the whole heap (1,920 pages vs 4 observed).
- **M78.** Four ways to read: Seq, Index, Bitmap, Index Only. Choice follows **selectivity, correlation and cost**, not "an index exists".
- **M79.** A bitmap scan reads each heap page once, so for scattered medium selectivity it beat both seq and plain index scans in pages touched (1,887 vs 1,920 vs 6,017).
- **M80.** A B-tree is balanced and sorted; lookup = root → internal → leaf → heap (3 + 1 pages for 200,000 keys).
- **M81.** An index-only scan still needs the visibility map; `Heap Fetches` shows the heap visits.
- **M82.** Indexes cost space and write work; random-key inserts gave a larger index than ascending ones (one run).

| Topic | Rule |
|---|---|
| Large fraction (60%) | Seq Scan is right |
| `v + 1 = 6`, `v::text = '5'` | not sargable; rewrite or index the expression (Lesson 31) |
| Tiny table | Seq Scan beats an index |
| `pageinspect` | `bt_metap`, `bt_page_stats`, `bt_page_items` show tree structure (extension) |

### Composite, covering, partial, expression and unique indexes (Lesson 31)

- **M83.** A multicolumn B-tree narrows on its **leading columns**: equality columns first, then one range/sort column (index pages 20 vs 69 for the same query). PG 16 has no skip scan (observed Seq Scan); PG 18+ does, useful when the skipped column has few distinct values.
- **M84.** An index serves its own order or the exact reverse; a mixed order needs a sort (Incremental Sort observed).
- **M85.** `INCLUDE` enables index-only scans (202 → 5 buffers) at a size cost (1.38 MB → 6.32 MB; dedup lost, documented).
- **M86.** A partial index must be **implied** by the query; it was 106,496 vs 4,513,792 bytes for a 2% subset.
- **M87.** An expression index needs the identical, **IMMUTABLE** expression; `timestamptz::date` is rejected; prefer range predicates.
- **M88.** Unique indexes allow multiple NULLs; `ON CONFLICT` must infer the index (repeat the partial predicate).

| Topic | Rule |
|---|---|
| Column order | equality first, range/sort last |
| `ORDER BY a, b DESC` | index with the same mixed directions, or its exact reverse |
| `LIKE 'abc%'` | `text_pattern_ops` (plain index: Seq Scan in `C.UTF-8` lab) |
| Single indexes vs composite | BitmapAnd works; composite is leaner for the specific pair |
| Redundant prefix index | decide with usage stats; the shorter one is smaller |

### GIN, GiST, BRIN, hash and full-text indexes (Lesson 32)

- **M89.** An index = access method + **operator class**; it accelerates only the operators its class supports (`@>` yes, `= ANY(tags)` no).
- **M90.** GIN is an inverted index: array GIN 4,288 → 403 buffers; `jsonb_path_ops` (12.8 MB) supports `@>` but not `?`; `jsonb_ops` (13.4 MB) supports both.
- **M91.** Trigram GIN makes `LIKE '%x%'` indexable (4,288 → 553 buffers) but was ~1.5× the table; patterns under 3 characters get no help.
- **M92.** GiST answers overlap/nearest-neighbour (736 → 4 buffers for range overlap) and backs exclusion constraints; `btree_gist` mixes scalars with ranges.
- **M93.** BRIN is tiny (24,576 bytes vs 4.5 MB) but lossy (128 heap pages for 600 rows) and useless without physical correlation.
- **M94.** Hash: equality only, smaller than B-tree here, never unique. Full-text: configuration-dependent stemming; stored `tsvector` + GIN.

| Pattern | Index |
|---|---|
| array/jsonb containment | GIN |
| `%substring%`, `ILIKE`, similarity | GIN + `pg_trgm` |
| word search | `tsvector` + GIN |
| overlap, exclusion, KNN | GiST |
| append-only time-ordered huge table | BRIN (check correlation) |

### Selectivity, statistics, bloat, write amplification and when indexes hurt (Lesson 33)

- **M95.** Index use depends on **selectivity and layout**: same 6,000 rows cost 2,081 buffers at correlation 0.001 and 81 at 1.0.
- **M96.** Stale statistics distort plans (estimate 2,831 vs 101,000 actual); `ANALYZE` after bulk changes.
- **M97.** An `UPDATE` adds an entry to **every** index unless it is HOT; updating an indexed column doubled heap and PK index and tripled `grp`'s; plain `VACUUM` did not shrink files.
- **M98.** HOT needs free space on the page: 0 of 200,000 at full pages, 85,344 at `fillfactor = 70` (one run).
- **M99.** Every index multiplies write cost: ~4.1× WAL for four indexes (46.2 MB vs 11.2 MB, 100,000 rows).
- **M100.** Drop indexes only on evidence: full business cycle, all replicas, not constraint-backing; stats flush asynchronously; failed `CONCURRENTLY` leaves an invalid index.

| Situation | Action |
|---|---|
| Plan estimate far off | `ANALYZE`, then investigate (Lesson 36) |
| Sparse/bloated index | `REINDEX INDEX CONCURRENTLY` (density 37.6% → 91.5%) |
| Frequent non-indexed updates | consider lower `fillfactor`; test HOT ratio |
| Exact duplicate index | catalog query on `pg_index`; drop one after checks |
| Failed concurrent build | find `NOT indisvalid`, drop or rebuild |

### Parsing, rewriting, planning and execution (Lesson 34)

- **M101.** A statement passes parser → analyzer → rewriter → planner → executor; the **error text reveals the stage** (`SELEC` parser; `nope` analyzer; `1/0` run time).
- **M102.** The rewriter **replaces a view with its definition** (`rtekind 0 → 1` in the debug dump); the planner then flattens it.
- **M103.** The planner folds constants, detects contradictions (`id = 5 AND id = 6` → `One-Time Filter: false`), flattens subqueries, turns `IN` into a semi join and searches join orders (forced order 559.35 vs 505.53 estimated).
- **M104.** `OFFSET 0` blocks flattening and lost the primary-key index (observed).
- **M105.** The executor **pulls** rows: `LIMIT 5` read 1 buffer; with blocking `ORDER BY` it read 1,539. `cost=startup..total` separates first-row from total cost.
- **M106.** The extended protocol sends parameters apart from SQL text; `PREPARE` stores the analysed query and counts custom vs generic plans.

| Question | Where to look |
|---|---|
| Syntax error | parser: grammar only |
| Missing column/table, ambiguity, type input | analyzer (catalog, `search_path`) |
| View behaves oddly | `EXPLAIN (VERBOSE)`; rewritten tree on a test server |
| `LIMIT` still slow | blocking node (sort/hash) below it |
| Plan differs per value | selectivity depends on constants |

### EXPLAIN, EXPLAIN ANALYZE, buffers and the cost model (Lesson 35)

- **M107.** A plan is a tree read from the leaves up; each node's cost includes its children; `cost=startup..total rows= width=`.
- **M108.** Plain `EXPLAIN` plans; **`EXPLAIN ANALYZE` executes** (a `DELETE` really removed rows until `ROLLBACK`).
- **M109.** Costs are formulas on parameters: seq scan = pages × `seq_page_cost` + rows × `cpu_tuple_cost` (+ rows × `cpu_operator_cost` with a filter): 3,539 / 4,039 / 203 verified. Cost is relative, not time.
- **M110.** Compare **estimated vs actual rows** at each node; the first big divergence is the lead (688 vs 699 fine; 9 vs 1,000 for dependent columns).
- **M111.** `actual rows` is per loop: multiply by `loops` (81,620 × 2 = 163,240).
- **M112.** Buffers are cumulative and show spills: `work_mem` 64 kB gave `external merge Disk: 8768kB` (temp 4355/4639); 256 MB sorted in memory.

| Option | Use |
|---|---|
| `ANALYZE, BUFFERS` | measured rows, loops, pages (inside `BEGIN … ROLLBACK` for DML) |
| `SETTINGS` | non-default planner settings behind the plan |
| `GENERIC_PLAN` (PG 16+) | plan for `$1` parameters |
| `FORMAT JSON` | machine-readable plans |
| `VERBOSE` | output columns and qualified names |

### Statistics, histograms and cardinality estimation (Lesson 36)

- **M113.** The planner plans from **stored statistics** (`pg_stats`: `null_frac`, `n_distinct`, MCV list, histogram, correlation; `pg_class` counts), not from the data.
- **M114.** MCV values use stored frequencies (30,120 vs 29,822); all other values share **(1 − ΣMCV freq) / (n_distinct − #MCV)** (305.1 reproduced).
- **M115.** `ANALYZE` **samples** (~300 × target rows): `n_distinct` of a high-cardinality column varied between runs and was ~11–12% low; low-cardinality columns were exact.
- **M116.** Per-column `SET STATISTICS`: at 1,000 all 300 values entered the MCV list and the estimate became exact (220).
- **M117.** Independence assumption: 17 vs 2,000. `dependencies` → 2,000 but 2,000 vs **0** for a contradictory pair; `mcv` → 1; `ndistinct` fixes `GROUP BY` (10,000 → 100); expression statistics (1,000 → 20,240).
- **M118.** Defaults without statistics: `> $1` 1/3, `= $1` 1/`n_distinct`, `BETWEEN` 0.5%. Join estimates from matching MCV lists were within 0.2% even for skew.

| Symptom | Tool |
|---|---|
| stale estimate after bulk change/restore/temp table | `ANALYZE` |
| important skewed values missing from MCV list | per-column `SET STATISTICS` |
| correlated columns in `WHERE` | `CREATE STATISTICS (dependencies, mcv)` |
| wrong `GROUP BY` group count | `CREATE STATISTICS (ndistinct)` |
| predicate on an expression | expression index or `CREATE STATISTICS` on it |

### Optimization practice, prepared statements, generic vs custom plans, slow queries (Lesson 37)

- **M119.** `PREPARE` stores the analysed query; plans follow a policy: **five custom plans, then the generic plan if not estimated worse than the custom average** (observed: switch at the sixth execution, `generic_plans = 1, custom_plans = 5`).
- **M120.** A generic plan for `st = $1` assumed 100,000 rows for any value (actual 2,000 or 198,000); `'done'` read 2,038 buffers vs 1,920 for the custom Seq Scan (small in buffers; no timing measured).
- **M121.** `plan_cache_mode`: `force_custom_plan` / `force_generic_plan` are diagnostic levers, not global fixes.
- **M122.** Keyset pagination 7 buffers vs `OFFSET 150000` 1,566; `NOT IN` vs `NOT EXISTS` same buffers (627) but different NULL semantics; `count(*)` read all 1,539 pages.
- **M123.** Unindexed FK lookup 1,600 local buffers → 22 with an index; composite `(customer_id, placed_at DESC)` gave 8 and no Sort.
- **M124.** Slow-query tooling: `log_min_duration_statement`, `auto_explain` (logs plans), `pg_stat_statements` (needs preload + restart; normalises constants to `$1`); all expose schema and sometimes literals.

| Symptom | First check |
|---|---|
| fast in psql, slow in the app | generic plan: `EXPLAIN (GENERIC_PLAN)`, `plan_cache_mode` |
| deep paging slow | keyset pagination |
| `NOT IN` returns nothing | NULL in the subquery; use `NOT EXISTS` |
| which queries matter | `pg_stat_statements` ranked by total cost |

### Transactions, ACID, savepoints and rollback behavior (Lesson 38)

- **M125.** Every statement is a transaction (autocommit: new xid each); a block shares one xid; an abandoned open transaction is rolled back; an xid is assigned only on first write.
- **M126.** **Atomicity:** a failing multi-row `INSERT` stored none; an error in a block aborts it (`current transaction is aborted`) until `ROLLBACK`.
- **M127.** **Savepoints:** `ROLLBACK TO` keeps the transaction usable and its own savepoint but destroys later ones; `RELEASE` destroys; PL/pgSQL `EXCEPTION` blocks are savepoints; large numbers of subtransactions have documented costs.
- **M128.** **DDL is transactional**; sequences and external side effects are not; `CREATE INDEX CONCURRENTLY`, `VACUUM`, `CREATE DATABASE` cannot run in a block.
- **M129.** `COMMIT` can fail (deferred constraint error appeared at commit).
- **M130.** **Durability** = WAL flushed at commit (`synchronous_commit = on`); after `kill -9`, committed rows survived and the open transaction's row did not (automatic recovery in the log).
- **M131.** Read committed default: uncommitted rows invisible (0 then 1); a duplicate key waits for the other transaction (lock timeout error, then success after rollback). `idle in transaction` sessions with an xid hold locks.

| Need | Tool |
|---|---|
| recover from an error inside a block | `SAVEPOINT` / `ROLLBACK TO` |
| local setting for one transaction | `SET LOCAL` |
| commit and start the next transaction identically | `COMMIT AND CHAIN` (PG 12+) |
| stop a script on first error | `psql -v ON_ERROR_STOP=1` or `--single-transaction` |
| side effects after commit | outbox pattern (Lesson 39) |

### Transaction design and long-running transactions (Lesson 39)

- **M132.** A held snapshot keeps dead tuples from being removed: with a `REPEATABLE READ` session open, `VACUUM` left `n_dead_tup = 2000`; after it ended, `0` (one table; `backend_xmin` in `pg_stat_activity` shows the holder). Not tested: idle `READ COMMITTED` sessions, slots, standbys.
- **M133.** Three timeouts: `idle_in_transaction_session_timeout` kills the session (`FATAL`), `statement_timeout` is SQLSTATE 57014, `lock_timeout` is 55P03. A timeout inside a block aborts the block. `transaction_timeout` does not exist in 16.15; from PG 17 it ends the session.
- **M134.** A `BEGIN ... EXCEPTION` block that writes uses a subtransaction id per execution (about 101 ids for 100 iterations); one that does not write uses none. The slowdown past 64 subtransactions is documented, not measured here.
- **M135.** Batch in bounded chunks; one run showed 340,936 WAL bytes for 2,000 committed single inserts versus 260,760 for one statement; this is a single unrepeated run, not a rule.
- **M136.** Idempotency: client-generated key under a unique constraint with `ON CONFLICT DO NOTHING`; a retry returns 0 rows; a changed payload with the same key is silently ignored (stored amount stayed 10), so compare payloads if that matters.
- **M137.** Outbox: the business row and the event row commit or roll back together; the worker publishes at least once; `FOR UPDATE SKIP LOCKED` gave two workers disjoint rows (2,3 and 4,5).
- **M138.** Retry the **whole** transaction for 40001 and 40P01 only, bounded, with backoff; after a lost connection during `COMMIT` the outcome is unknown, so retries need idempotency.

| Need | Tool |
|---|---|
| stop forgotten transactions | `idle_in_transaction_session_timeout` |
| yield to normal traffic | low `lock_timeout` |
| safe retry after unknown outcome | client idempotency key + `ON CONFLICT DO NOTHING` |
| event reliably tied to a write | outbox table + worker with `SKIP LOCKED` |
| large delete or update | bounded chunks, commit per chunk (or partitions) |

### Anomalies and isolation levels (Lesson 40)

- **M139.** Anomalies: dirty read, non-repeatable read, phantom, lost update, write skew. The standard table says what is **permitted**, not what PostgreSQL does.
- **M140.** PostgreSQL has no dirty reads: `READ UNCOMMITTED` behaves as `READ COMMITTED` (read 100, not the uncommitted 999). Default is `READ COMMITTED`.
- **M141.** Read committed: per-statement snapshot (100 → 101, count 2 → 3 in one transaction). Repeatable read: one snapshot (100 and 2 stayed), and no phantoms in that test.
- **M142.** Lost update at read committed: final 110, the committed 120 vanished. Atomic `bal = bal + n` gave 130 (blocked update re-reads). At repeatable read: `could not serialize access due to concurrent update`, table kept 120.
- **M143.** Write skew: 0 left on call at read committed and repeatable read; 1 at serializable (`could not serialize access due to read/write dependencies among transactions`, reason code pivot). Insert variant: 2 rows at repeatable read, 1 at serializable.
- **M144.** `FOR UPDATE` at read committed waits, then re-checks the filter against the latest committed row (returned only id 2); plain `SELECT` used the old snapshot.
- **M145.** `SET TRANSACTION ISOLATION LEVEL` must precede the first query. 40001 means retry the **whole** transaction, bounded; errors can appear at `COMMIT` (documented, not tested).

| Need | Tool |
|---|---|
| avoid lost update | atomic `UPDATE ... SET x = x + n` |
| consistent multi-query report | `REPEATABLE READ` (read-only) or `SERIALIZABLE READ ONLY DEFERRABLE` |
| invariant across rows | serializable + retry, or a lock, or a counter row |

### MVCC and tuple visibility (Lesson 41)

- **M146.** MVCC: an update writes a **new version**; readers use snapshots and take no row locks. System columns: `xmin` (creator), `xmax` (deleter **or locker**), `cmin`, `ctid` (changes on every update; never store it).
- **M147.** `pageinspect` view: old version got `xmax` and `t_ctid` → new version (`(0,1)` → `(0,3)`); HOT flags set because no indexed column changed. A rolled-back delete leaves `xmax` in place with `HEAP_XMAX_INVALID` set. Row locks put the locker's id in `xmax` with lock-only and exclusive bits.
- **M148.** A snapshot is `xmin:xmax:xip`; ids ≥ `xmax` are invisible; running ids below `xmax` are in `xip` (saw row 31, not in-progress row 30). Commit status is looked up in `pg_xact`.
- **M149.** Hint bits: the first reader caches commit status in the tuple (false → true after one `SELECT`), so reads can dirty pages.
- **M150.** Snapshot timing: per statement at read committed; at the **first query** (not `BEGIN`) at repeatable read/serializable. A `pg_sleep` delay is itself a query.
- **M151.** Index-only scans depend on the visibility map: 0 heap fetches and 5 buffer hits after `VACUUM`; 1,178 fetches and 1,008 hits after updating 500 rows. `count(*)` has no stored shortcut.
- **M152.** `VACUUM` turned the dead version into a redirect line pointer; a 91-page table that was updated whole grew to 180 pages and stayed 180 after plain `VACUUM` (space reused, not returned).

| Need | Tool |
|---|---|
| see tuple headers | `pageinspect`: `heap_page_items(get_raw_page(...))` |
| see a snapshot | `pg_current_snapshot()` |
| commit status of an xid | `pg_xact_status(xid8)` |
| keep index-only scans cheap | regular `VACUUM`; avoid unneeded updates |

### Locks, deadlocks and contention (Lesson 42)

- **M153.** Table locks per statement (observed): `SELECT` AccessShare; `UPDATE` RowExclusive; `FOR UPDATE` RowShare; non-concurrent `CREATE INDEX` Share; `ALTER TABLE ADD COLUMN` AccessExclusive. Locks last until transaction end. Plain reads are not blocked by row locks.
- **M154.** Row-lock matrix (observed): `FOR UPDATE` excludes all; `FOR NO KEY UPDATE` allows only `FOR KEY SHARE`; `FOR SHARE` allows `SHARE` and `KEY SHARE`; `FOR KEY SHARE` excludes only `FOR UPDATE`.
- **M155.** Foreign keys take `FOR KEY SHARE` on the parent: child insert waits for parent delete or key change, not for a non-key update (observed). Verify the holder is running before trusting a "not blocked" probe.
- **M156.** Seeing waits: `wait_event_type = Lock`, `wait_event = transactionid`; `pg_blocking_pids(pid)`; `pg_locks WHERE NOT granted`. `NOWAIT` → 55P03; `SKIP LOCKED` skips; `lock_timeout` cancels the wait.
- **M157.** Deadlock = cycle of waits; detected after `deadlock_timeout` (1s); one session gets 40P01 and rolls back; consistent lock order removed it in the test. Retry the whole transaction.
- **M158.** Lock queue: a waiting `ALTER TABLE` (AccessExclusive) made a later plain `SELECT` wait; always `SET lock_timeout` for DDL and retry.

| Need | Tool |
|---|---|
| serialise a read-modify-write | `SELECT ... FOR UPDATE` (or atomic `UPDATE`) |
| work queue | `FOR UPDATE SKIP LOCKED` |
| find the blocker | `pg_blocking_pids`, `pg_locks`, `pg_stat_activity` |
| safe DDL on a busy table | low `lock_timeout` + retry |

### Optimistic vs pessimistic patterns; vacuum and visibility (Lesson 43)

- **M159.** Three strategies: atomic guarded statement (best when expressible), optimistic version check (long think time), pessimistic `FOR UPDATE` (short, high-conflict sections, consistent order).
- **M160.** Pessimistic (observed): second session waited, read 110, wrote +20 → 130. Optimistic: `WHERE id=? AND ver=?`; stale writer affected 0 rows, final `120 | 1`. **0 rows is an application conflict**, not a database error: always check the row count.
- **M161.** Guarded decrement `WHERE qty >= 1`: second session re-checked and affected 0 rows (qty 0). Unguarded read-then-write: both read 1 and both "sold". A `CHECK` alone does not stop it.
- **M162.** `xmin` worked as a token (1 row, then 0 on the stale token) but is internal, changes on any update and wraps: use an explicit version column.
- **M163.** Upsert counter from 4 sessions × 250 increments gave exactly 1000; a single hot row serialises writers.
- **M164.** Locking reads write: 0 WAL bytes for a plain 1,000-row read, 92,464 for `FOR UPDATE`, 56,208 for `FOR SHARE` (one run). Don't lock rows you won't change.
- **M165.** HOT: 2,000 updates on a non-indexed column: 1 page, 2000/2000 HOT, 8 dead tuples without vacuum (page pruning); with the updated column indexed: 7 heap pages (+8 index pages), 0 HOT, 2000 dead tuples. `VACUUM VERBOSE` shows "dead but not yet removable" and the removable cutoff.

| Need | Tool |
|---|---|
| stock / balance / counter | `UPDATE ... SET x = x - n WHERE x >= n` + row count |
| edit with think time | `ver` column + `WHERE ver = $read` |
| short critical section | ordered `SELECT ... FOR UPDATE` |
| hot counter | upsert; shard or aggregate events if it saturates |
| check HOT health | `n_tup_hot_upd` vs `n_tup_upd` in `pg_stat_user_tables` |

### Architecture, shared buffers, WAL and checkpoints (Lesson 44)

- **M166.** Process model: postmaster + **one backend process per connection** (two extra sessions = two extra `postgres: … SELECT` processes) + background processes (checkpointer, background writer, walwriter, autovacuum launcher, logical replication launcher). Pooling matters because backends cost memory.
- **M167.** Shared buffers: `hit` = found in `shared_buffers`; `read` = not there (OS cache or disk). After a restart the same scan showed `read=278`, then `hit=278`. A read-only scan dirtied 207 pages (hint bits).
- **M168.** `pg_buffercache` showed 256 cached/0 dirty → 230 dirty after an update → 0 dirty after `CHECKPOINT`.
- **M169.** WAL: byte-addressed by LSN; 16 MB segments named by timeline + segment (`0/74BC95A0` → `000000010000000000000074`); `pg_wal_lsn_diff` gives bytes; `pg_waldump` decodes records (`HOT_UPDATE`, `COMMIT`).
- **M170.** Commit makes the **WAL** durable; data pages are written later by the checkpointer/background writer; redo rebuilds them after a crash.
- **M171.** Full-page images: first change to a page after a checkpoint logged 3,792 bytes; the second only 112 (`pg_waldump`: total 3,725 vs 71). Frequent checkpoints inflate WAL (documented reasoning).
- **M172.** A checkpoint flushes dirty buffers and records the redo start (`pg_controldata`); a clean restart writes a shutdown checkpoint and needs no redo, unlike the `kill -9` case. PG 17 moved checkpoint counters to `pg_stat_checkpointer` (documented).

| Need | Tool |
|---|---|
| WAL produced by a statement | `pg_current_wal_lsn()` before/after + `pg_wal_lsn_diff` |
| which WAL file holds an LSN | `pg_walfile_name(lsn)` |
| decode WAL records | `pg_waldump` (as the server's OS user) |
| what is in shared buffers | `pg_buffercache` |
| last checkpoint / redo location | `pg_controldata` |

### Heap, pages, TOAST, VACUUM, ANALYZE and autovacuum (Lesson 45)

- **M173.** Heap page: 24-byte header + 4-byte line pointers (`lower = 44` for 5 rows), tuples packed from the end (`upper = 7992`); every row has a 24-byte header (34 bytes for a tiny row). `ctid` addresses a line pointer, which is why vacuum can leave redirects.
- **M174.** `fillfactor` leaves room for HOT: 5,000 updates gave 0 HOT at 100 (52 pages) and 2,250 HOT at 70 (75 pages). A trade-off to measure.
- **M175.** TOAST: values over about 2 kB are compressed and/or moved out of line (`x`, `e`, `m`, `p` strategies). 100,000 `a`s compressed to 1,156 bytes inline; incompressible/`EXTERNAL` values went to the TOAST table (132 chunks). Narrow `SELECT` read 2 buffers; touching the big column read about 900.
- **M176.** Updating other columns leaves TOAST chunks alone; updating the toasted column writes new chunks. Avoid `SELECT *` on wide tables.
- **M177.** Plain `VACUUM` frees space for reuse (345 → 345 pages after a head delete; reinsertion reused it) but truncates empty tail pages (345 → 259). `VACUUM FULL` rewrites (87 pages, new filenode, exclusive lock documented).
- **M178.** `pgstattuple`: 45.5% dead → 0 after vacuum, free 0.9% → 48.9%. `VACUUM VERBOSE` shows removed tuples, index cleanup, "dead but not yet removable".
- **M179.** `ANALYZE`: `reltuples` −1 → 50,000, `pg_stats` populated; bulk loads need it.
- **M180.** Autovacuum fires when dead tuples > threshold + scale × reltuples (defaults 50 + 0.2 × rows; naptime 1 min); large tables need per-table `ALTER TABLE ... SET (autovacuum_...)`. Test: threshold 50 / scale 0.01 table was vacuumed and analyzed once within about 90 s.
- **M181.** Freezing: `VACUUM (FREEZE)` moved `age(relfrozenxid)` 2 → 0; `autovacuum_freeze_max_age` = 200,000,000; never disable autovacuum globally.

| Need | Tool |
|---|---|
| inspect a page | `page_header`, `heap_page_items` |
| dead/free space | `pgstattuple`, `pg_stat_user_tables` |
| reclaim for reuse | `VACUUM` |
| shrink file (blocking) | `VACUUM FULL` or an online rewrite |
| refresh statistics | `ANALYZE` |
| tune a hot big table | per-table autovacuum storage parameters |

### Catalogs, extensions, JSONB, arrays and full-text search (Lesson 46)

- **M182.** Catalogs are tables in `pg_catalog` describing the database: `pg_class` (`relkind`: r/i/S/v), `pg_attribute` (skip `attisdropped`, `attnum <= 0`), `pg_index`, `pg_constraint`, `pg_proc`, `pg_type`, `pg_depend`. Use `pg_get_indexdef`/`pg_get_constraintdef`, `to_regclass` (NULL instead of error). `information_schema` is the portable, less complete view. `psql \d` is just catalog queries (`ECHO_HIDDEN`). Read, never write.
- **M183.** Extensions: `CREATE EXTENSION` needs server-side files (otherwise "not available"); trusted ones (e.g. `pg_trgm`, `hstore`, `unaccent`) can be installed without superuser; members are protected from `DROP`; one installed in a schema off the `search_path` gives `operator does not exist`; `ALTER EXTENSION ... DROP` detaches members (rarely wanted).
- **M184.** JSONB to rows: `jsonb_array_elements`, `jsonb_to_recordset` (empty arrays give no rows); path queries `jsonb_path_query_array`, `@?`, `@@`. `jsonb_set` silently does nothing through a JSON null or a missing parent (only the last key is created).
- **M185.** JSONB structure comes from `CHECK` (`jsonb_typeof`, `?`), generated columns for hot keys, `pg_input_is_valid` (PG 16+). Whole-value rewrites on update; use columns for queried/constrained fields.
- **M186.** Arrays: 1-based; out of range → NULL; `array_length('{}')` NULL vs `cardinality` 0; `= ANY('{}')` false, `<> ALL('{}')` true; `NOT IN`/`ANY` with NULL → NULL; array `=` treats NULLs as equal; `array_to_string` skips NULLs unless given a replacement.
- **M187.** FTS: `english` stems and drops stop words (`lazi`, `jump`); `plainto` ANDs, `phraseto` uses `<->`, `websearch_to_tsquery` takes search-box syntax and never errors, `to_tsquery` can; weights via `setweight`; `ts_rank`, `ts_headline` (original text, few rows); `english` keeps accents, use `unaccent` deliberately; always name the configuration.

| Need | Tool |
|---|---|
| list columns/indexes/constraints | `pg_attribute` / `pg_index` + `pg_get_indexdef` / `pg_constraint` + `pg_get_constraintdef` |
| name → oid safely | `to_regclass('schema.name')` |
| JSON array → rows | `jsonb_array_elements`, `jsonb_to_recordset` |
| validate JSON text | `pg_input_is_valid(text, 'jsonb')` (PG 16+) |
| search box | stored weighted `tsvector` + GIN + `websearch_to_tsquery` |

### Partitioning, inheritance, advisory locks, LISTEN/NOTIFY and tuning basics (Lesson 47)

- **M188.** Declarative partitioning (range/list/hash): the parent has no storage; bounds are start-inclusive, end-exclusive; no matching partition is an error unless a `DEFAULT` partition exists (which can block adding an overlapping partition). A primary/unique key must include the partition key; parent indexes are created per partition.
- **M189.** Pruning works on conditions on the bare key (one partition scanned, 530 vs 1,539 buffers on an unindexed copy); non-key filters and `date_trunc(key)` scan all partitions; parameters prune at execution time (`Subplans Removed`). `enable_partition_pruning = off` shows the difference.
- **M190.** Maintenance: `DETACH` makes a standalone table; `ATTACH` validates rows (fails with "partition constraint ... violated"); updating the key moves the row; `DETACH` + `DROP` retires data without huge deletes.
- **M191.** Inheritance shares columns and queries (`ONLY` for the parent alone) but does not enforce parent keys on children or create child indexes; it is not partitioning.
- **M192.** Advisory locks: user-defined keys; `pg_try_advisory_lock` returns false when held; session-level locks survive `COMMIT` and stack (two locks need two unlocks); `pg_advisory_xact_lock` ends at commit; hashed text keys can collide; poolers can leak session locks.
- **M193.** LISTEN/NOTIFY: delivered at commit after the listener's current command; rollback sends nothing; identical channel+payload in one transaction collapse; lost without a listener; payload under 8000 bytes. A wake-up signal, not a queue; pair with an outbox.
- **M194.** Settings: `pg_settings` contexts (user, superuser, sighup, postmaster, ...); `ALTER SYSTEM` writes `postgresql.auto.conf`, needs a reload (sighup) or restart (postmaster: `pending_restart`); scopes `SET LOCAL` < `SET` < role/database < config. `work_mem` is per sort/hash node: 1 MB gave `external merge Disk: 8712kB`, 64 MB `quicksort Memory: 17551kB`. Tune per query/role with evidence.

| Need | Tool |
|---|---|
| cheap retention | range partitions + `DETACH` + `DROP` |
| one worker per job | `pg_try_advisory_xact_lock(key)` |
| wake workers | `NOTIFY` + outbox polling |
| see what a setting needs | `pg_settings.context`, `pending_restart` |
| fix a spilled sort | `SET LOCAL work_mem` for that query |

### Roles, privileges, authentication and row-level security (Lesson 48)

- **M195.** Four layers, four questions: authentication (`pg_hba.conf`, role attributes), role identity (membership, `SET ROLE`), privileges (ACLs), rows (RLS). A "no" at any layer stops the request; superusers skip privileges and RLS.
- **M196.** `pg_hba.conf` is first-match and a failing method does not fall through. `pg_hba_file_rules` shows the parsed file (check it before relying on it). Client messages are vague (wrong and missing password look alike, a nonexistent role looks like a role without a line); the server log has the reason.
- **M197.** `NOLOGIN`, `VALID UNTIL` and `CONNECTION LIMIT` each have their own failure (`not permitted to log in`; password failure; `too many connections for role`). Passwords default to SCRAM on 16; `pg_authid` is unreadable to ordinary roles and `pg_roles` masks the hash.
- **M198.** Users and groups are both roles. A `NOINHERIT` member may `SET ROLE` to the group but does not hold its privileges (`pg_has_role` MEMBER true, USAGE false). In 16 inheritance and `SET` are per-grant options in `pg_auth_members`; `CREATEROLE` is narrower (creator gets `ADMIN` on the new role; cannot make superusers or alter unrelated roles).
- **M199.** Column privileges: `SELECT *` errors rather than narrowing; a `WHERE` on an unreadable column needs `SELECT` even inside an `UPDATE`. Identity columns needed no sequence grant in the test; `serial` needed `USAGE` on the sequence.
- **M200.** `ALTER DEFAULT PRIVILEGES` affects only future objects created by the named role. Existing tables are untouched. `GRANT ... ON ALL TABLES` covers only today.
- **M201.** `PUBLIC` is everyone: functions are executable by `PUBLIC` until revoked; schema `public` on 16 gives `USAGE` but not `CREATE` (check `nspacl` on upgraded databases).
- **M202.** Privileges have grantors: `REVOKE` without `CASCADE` fails with `dependent privileges exist`. Owners can revoke their own rights and re-grant. An owner change altered the ACL (an entry vanished): re-check after `OWNER TO`.
- **M203.** RLS: enabled with no policy means no rows for non-owners; reads are silently filtered, writes that fail `WITH CHECK` error. A `USING`-only policy also checked the new row. Permissive policies OR, restrictive AND; restrictive alone grants nothing.
- **M204.** Owners are exempt until `FORCE ROW LEVEL SECURITY` (4 rows, then 2); superusers and `BYPASSRLS` roles are always exempt. Do not run the application as the table owner.
- **M205.** A client-settable setting is a claim, not a credential: the role changed `app.user` and saw another tenant's rows. Use `current_setting(..., true)` (unset yields no rows) and a transaction-local `set_config` from trusted code.
- **M206.** RLS gaps: a view uses its owner's rights unless `security_invoker` (5 rows versus 2); foreign key checks bypass RLS (an FK insert succeeded for a hidden row, and the error text echoed the key); leaky functions are documented, not run.

| Topic | Rule |
|---|---|
| debug a login failure | server log, then `pg_hba_file_rules`, then role attributes |
| group access | `GRANT` to a `NOLOGIN` role; members need `INHERIT` or `SET ROLE` |
| future tables | `ALTER DEFAULT PRIVILEGES FOR ROLE <creator>` |
| hide a function | `REVOKE EXECUTE ... FROM PUBLIC` |
| tenant isolation | policy on a transaction-local setting + `FORCE` + non-owner runtime role |
| view over RLS table | `security_invoker = true` (15+) |

### SQL injection, SECURITY DEFINER, search_path, TLS, encryption and auditing (Lesson 49)

- **M207.** Injection is string splicing: a tautology returned all rows, an apostrophe in `o'neil` broke the query (a legitimate-data symptom), and `UNION` leaked a hidden `pw` column. PL/pgSQL `EXECUTE` ran stacked statements (with concatenation, and with `USING` on a multi-statement string); an extended-protocol statement refuses multiple commands.
- **M208.** Defenses: values as parameters (`USING`, driver placeholders); identifiers via `%I` plus an allow-list; literals via `%L`. `format('%s', x)` and `||` are the unsafe forms. NULL handling differs: `format('%L', NULL)` gives the text `NULL`, `format('%s', NULL)` an empty string, `quote_literal(NULL)` SQL NULL.
- **M209.** Blind injection through `ORDER BY`: a `CASE` on a hidden value changed row order (1,2,3 vs 3,2,1) with no error and no data in the output. `LIKE` wildcards are data, not injection, but still need escaping.
- **M210.** `SECURITY DEFINER` runs as the owner (`current_user` = owner, `session_user` = the real login); `EXECUTE` stays with `PUBLIC` until revoked. Use `session_user` in audit rows and give the function a least-privilege owner.
- **M211.** An unqualified name inside a definer function resolves through the caller's `search_path`: an attacker's function ran as `postgres` while the caller still got a correct-looking answer. Fix: `SET search_path = pg_catalog, pg_temp` on the function and qualify names.
- **M212.** `pg_temp` is searched first for relations unless listed: a 7-row temp table shadowed `users` for `search_path = k` (7 vs 3); listing `pg_temp` last or qualifying the name fixed it. Injection inside a definer function is a privilege escalation (it returned columns the caller could not read directly).
- **M213.** TLS: `ssl` is a `sighup` setting; `hostssl`/`hostnossl` select by encryption; `require` encrypts without verifying who answered; `verify-full` failed on a missing root certificate and on a host-name mismatch. `pg_stat_ssl` shows TLS per connection; Unix sockets showed `ssl = f`.
- **M214.** `pgcrypto`: hash passwords with a salted slow hash (`crypt`/`gen_salt('bf')`, different output each call, salt embedded); `pgp_sym_encrypt` output differs each call (no equality search); a wrong key raises an error. The key literal appeared in plain text in the log under `log_statement = 'all'`.
- **M215.** Trigger audit trails are transactional (a rolled-back change leaves no row), miss `TRUNCATE` unless a statement trigger exists, and are bypassed by `session_replication_role = replica`; event triggers captured `CREATE`/`ALTER` but not `DROP` (use `sql_drop`, documented). Server logging records denied attempts; `pgaudit` was unavailable in the lab.

| Need | Rule |
|---|---|
| user value in SQL | parameter (`USING`) or `%L` |
| user-chosen column or table | `%I` plus allow-list |
| definer function | least-privilege owner, `SET search_path = pg_catalog, pg_temp`, qualified names, revoke `PUBLIC` |
| verified TLS | `sslmode=verify-full` with `sslrootcert` |
| password storage | salted slow hash, never reversible encryption |
| who did it (audit) | `session_user`, not `current_user` |
| failed attempts | server log (triggers see only commits) |

### Configuration, connections, pooling and monitoring (Lesson 50)

- **M216.** Settings layer from file/`ALTER SYSTEM` → database → role → role-in-database → session → transaction; `pg_settings.source` names the layer (observed 4MB default, 8MB database, 16MB user, 32MB database user). `RESET` returns to the role/database value, not the default. Per-role and per-database values apply at connect time: an open session kept the old value.
- **M217.** `pg_file_settings` parses config files without applying them: one bad line in an included file meant "no changes were applied" on reload. `ALTER SYSTEM` rejects invalid values but accepted `shared_buffers = '100'` (100 blocks, no unit) and left `pending_restart`. Always write units and check `pg_file_settings` first.
- **M218.** One process per connection. With `max_connections = 12` and 3 reserved, 9 of 12 normal sessions connected; the rest got "remaining connection slots are reserved for roles with the SUPERUSER attribute"; with everything full a superuser got "sorry, too many clients already". A connection per transaction produced 201 sessions for 200 transactions (counts, not timings).
- **M219.** A pool lends few server connections to many clients (session, transaction, statement modes: documented, not run). On one connection, role, `search_path`, timeout, a session `set_config`, an advisory lock, a prepared statement, a temp table and `LISTEN` all leaked; `DISCARD ALL` cleared them (not allowed inside a transaction); `RESET ALL` left `SET ROLE` in place.
- **M220.** Pool-safe state is transaction-local: `SET LOCAL`, `set_config(..., true)`, `pg_advisory_xact_lock` left nothing after `COMMIT`. Session advisory locks, `LISTEN`, temp tables, `SET ROLE` and named prepared statements need session mode or a dedicated connection.
- **M221.** `pg_stat_activity`: `state`, `wait_event_type`/`wait_event` (observed `Lock/transactionid` for a blocked update, `Timeout/PgSleep` for a sleeper), `xact_start`, `backend_xmin`; `pg_blocking_pids` names blockers. An ordinary role saw other sessions' queries masked; `pg_read_all_stats` unmasks them.
- **M222.** `pg_stat_database` and `pg_stat_io` (16+) are cumulative counters: compare snapshots, never one reading; a hit percentage is a prompt, not a verdict.
- **M223.** `pg_stat_statements` needs `shared_preload_libraries` (restart) and `CREATE EXTENSION`; constants normalize to `$1` (5 calls became one row); other users' text shows `<insufficient privilege>` without `pg_read_all_stats`. Use it to pick statements, then `EXPLAIN (ANALYZE, BUFFERS)`.
- **M224.** Log for after-the-fact answers: `log_lock_waits` (still waiting / acquired lines), `log_temp_files`, `log_min_duration_statement`; logs contain literals, so protect them.

| Question | Rule |
|---|---|
| where did this value come from | `pg_settings.source`, `sourcefile`, `pg_db_role_setting` |
| is my config edit valid | `pg_file_settings` before reload |
| too many clients | pool and size by measured concurrency, keep reserved slots |
| state across pooled clients | transaction-local only; `DISCARD ALL` between clients |
| who is blocked | `wait_event*` + `pg_blocking_pids`; `log_lock_waits` for history |
| costly statements | `pg_stat_statements`, then `EXPLAIN (ANALYZE, BUFFERS)` |

### Backups, WAL archiving, PITR and replication (Lesson 51)

- **M225.** A backup you have not restored is a hope; a replica is not a backup (a `DROP` replicates). Logical (`pg_dump`) is per database, one snapshot, cross-version, no point-in-time; physical (`pg_basebackup`) is the whole cluster, same major version; WAL archive + base backup gives PITR.
- **M226.** `pg_dump` formats: plain SQL, custom and directory (selective and parallel restore via `pg_restore`), `-s` schema only. Roles and tablespaces need `pg_dumpall --globals-only`; settings and `pg_hba.conf` are not in a dump.
- **M227.** A restore brings no planner statistics (0 `pg_stats` rows, 35 after `ANALYZE`). A second restore into a populated database ignored 42 errors; `--clean --if-exists --single-transaction` is all-or-nothing; `-a -t table` restores one table's data.
- **M228.** `pg_basebackup -X stream` is self-contained; `backup_label` names the start WAL and checkpoint; `backup_manifest` + `pg_verifybackup` catches corrupt files (`checksum mismatch`) but only a restore proves the backup works.
- **M229.** `archive_mode` is a restart setting; a failing `archive_command` raised `failed_count` and left `.ready` segments in `pg_wal` (disk risk, shrinking recovery window) until fixed; `pg_switch_wal()` with no new WAL does nothing.
- **M230.** PITR needs base backup + unbroken archive + `restore_command` + target + `recovery.signal`. Restore point → 20 rows; `immediate` → 10 rows; **no target replays the mistake**; promotion starts a new timeline (`00000002.history`). Set `archive_mode = off` on restored copies.
- **M231.** A paused recovery stopped before the commit of a `DROP TABLE` still held its replayed `ACCESS EXCLUSIVE` lock: reads of that table hung (use `lock_timeout`), other tables were readable; `pg_wal_replay_resume()` ended recovery.
- **M232.** Standby: `-R -C -S` builds it with a slot; it is read-only; asynchronous by default. Long standby reads were cancelled (`conflict with recovery`) unless `hot_standby_feedback` was on, which trades cancelled queries for primary bloat.
- **M233.** A slot retains WAL while its consumer is down (75.9 MB for 300,000 rows; `max_slot_wal_keep_size = -1` means no cap). Synchronous replication with the standby down left the commit waiting (`IPC/SyncRep`) and the row invisible to others.
- **M234.** After promotion the old and new primaries diverged (3 vs 4 rows); rejoining needs a rebuild or `pg_rewind` (not run).
- **M235.** Logical replication: publication/subscription, subscriber tables must exist; updates need a replica identity (error on the publisher otherwise); sequences and DDL are not replicated (missing-column error stalled the stream until the column was added); key conflicts with local rows stall it; `DROP SUBSCRIPTION` drops the slot.

| Need | Rule |
|---|---|
| prove a backup | restore it and check counts, then `ANALYZE` |
| undo a bad change | PITR to a named restore point, paused, inspect, resume |
| standby without cancelled reads | `hot_standby_feedback` (bloat) or higher `max_standby_streaming_delay` (lag) |
| guard the primary's disk | monitor `pg_stat_archiver` and slots; cap with `max_slot_wal_keep_size` |
| roles in the backup | `pg_dumpall --globals-only` |
| partial or cross-version copy | logical dump or logical replication |

### Migrations, schema versioning, maintenance and troubleshooting (Lesson 52)

- **M236.** DDL risk = rewrite × lock. Detect a rewrite by comparing `relfilenode`: a constant default added a column with no rewrite (catalog "missing value", `atthasmissing = t`); a volatile default, `int → bigint` and `text → varchar(20)` rewrote; widening `varchar` or `numeric` precision did not. Test on a copy; do not trust a list.
- **M237.** `SET NOT NULL` scans (`verifying table`) unless a validated `CHECK (col IS NOT NULL)` proves it; the pattern is `CHECK ... NOT VALID` → `VALIDATE CONSTRAINT` (weaker lock) → `SET NOT NULL`.
- **M238.** Observed table locks: column add/rename/type/`SET NOT NULL`/`NOT VALID` check = `AccessExclusive`; `VALIDATE CONSTRAINT` = `ShareUpdateExclusive`; FK `NOT VALID` = `ShareRowExclusive` on both tables; plain `CREATE INDEX` = `Share` (blocks writers); `CONCURRENTLY` and `VACUUM`/`REINDEX CONCURRENTLY` cannot run inside a transaction.
- **M239.** `CREATE INDEX CONCURRENTLY` waits for older transactions (`Lock/virtualxid`), lets writers through, and a failure leaves an invalid index (`indisvalid = f`): find them in `pg_index` and drop them.
- **M240.** A DDL waiting for `AccessExclusive` queues later queries behind it, so a long reader plus one `ALTER` stalls the table. Set `lock_timeout` in every migration session and retry; keep DDL transactions short.
- **M241.** Schema versioning: ordered versioned files, a `schema_migrations` table with checksum, recorded in the same transaction as the change; transactional DDL rolled a failed migration back completely; never edit an applied file (checksum mismatch stopped the run); keep `-- no-transaction` files to one re-runnable statement.
- **M242.** Serialize migrators with `pg_advisory_xact_lock` inside the migration transaction: a session lock taken on a short-lived connection (my first runner) releases at once and protects nothing. Re-check the version table after getting the lock so the second runner skips instead of failing.
- **M243.** Index bloat: after full-column updates and `VACUUM` an index was 45 MB at density 23 versus 11 MB at 90 when fresh; `REINDEX CONCURRENTLY` restored it without blocking writes. `amcheck`/`pg_amcheck` print nothing when they find nothing (not proof); data checksums were off in the lab.
- **M244.** `pg_upgrade --link` rehearsal on a backup copy: same data and extensions, **0 `pg_stats` rows** (run `ANALYZE`), hard-linked files (same inode, old cluster unusable afterwards), `delete_old_cluster.sh` generated. A 16 → 16 rehearsal is not a major-version change. PG 18's `pg_upgrade` keeps statistics, except extended ones (documented).
- **M245.** Troubleshooting kit: identity at its limit errors with `nextval: reached maximum value`; `ALTER TYPE bigint` fixes table and sequence but rewrites under `AccessExclusive`; `pg_cancel_backend` ends a statement (an idle-in-transaction session stays), `pg_terminate_backend` ends the session; seven health queries (unindexed FKs, no-PK tables, invalid indexes, unused indexes, xid age, sequence usage, old transactions); Meridian had 5 unindexed foreign keys.

| Need | Rule |
|---|---|
| add a column | no default or constant default: no rewrite; volatile default: rewrite |
| add a check or FK on a hot table | `NOT VALID`, then `VALIDATE CONSTRAINT` separately |
| add an index on a hot table | `SET lock_timeout`, `CREATE INDEX CONCURRENTLY`, check `indisvalid` |
| run migrations | one runner, advisory xact lock, checksum, same-transaction record, restore point first |
| after restore or upgrade | `ANALYZE` (statistics are not carried) |
| "database in trouble" | up? connectable? blocked? busy? growing? |

### Partitioning, sharding and read/write scaling (Lesson 53)

- **M246.** Name the problem first: partitioning (one node: pruning, cheap retention), replicas (read load, accepts staleness), sharding (writes and size, costs uniqueness, joins and atomic commit). Indexes and plans come before all three.
- **M247.** Moving a live table: build a partitioned twin, copy, swap names in a short `ACCESS EXCLUSIVE` transaction. The primary key must include the partition key, so **foreign keys to it need the composite key** (`there is no unique constraint matching given keys`). The parent has no `pg_stats` until `ANALYZE` (0 rows, then 5).
- **M248.** `ATTACH PARTITION`: without a `CHECK` the new table is scanned; a validated matching `CHECK` skips that (`partition constraint ... is implied by existing constraints`); a **default partition is scanned either way**, and it blocks `DETACH CONCURRENTLY`. Plain `ATTACH`: `ShareUpdateExclusive` on the parent; plain `DETACH`: `AccessExclusive` on parent and partition.
- **M249.** Pruning needs the **bare key**: key range → 1 of 12 partitions; `customer_id` alone → all 12 (each partition's own index); `date_trunc(...)` over the key → all 12; a stable expression like `now()` prunes at run time (`Subplans Removed`).
- **M250.** `timestamptz` bounds are stored as fixed instants in the creator's zone (`... 00:00:00-05`). A UTC literal `'2024-12-01 00:00:00'` landed in the **November** partition. Fix one zone for partitioning and write bounds with an explicit offset.
- **M251.** Partition creation must be automated and idempotent, with one naming scheme: my helper's naming mismatch was caught only by `would overlap partition`. A missed run means failed inserts (or a default partition with its attach cost).
- **M252.** Partition-wise aggregate and join are off by default; with co-partitioned tables on the join key, plans became one aggregate or join per partition. Co-locate what is joined.
- **M253.** `postgres_fdw` router (two scratch databases, same cluster): a shard-key filter hit one shard; filters ship down; aggregates **shipped every row** to the router; `LIMIT` was not pushed. Observed on 16.15 with default options.
- **M254.** Across shards there is no global uniqueness (same `id` on both shards), no foreign keys, and no atomic commit: a deferred-constraint failure at the second `COMMIT` left shard 1 **committed**.
- **M255.** Updating the shard key through the router raised no error and left the row **unreachable by key** (a local hash table moved it). Make the key immutable; move rows by delete and insert. DDL on the router does not reach the shards (`column ... does not exist` on the next insert).
- **M256.** Resharding is data movement: doubling (2 → 4) moves about half (4,984 of 10,000); 2 → 3 differs for 6,633; PostgreSQL rejects a non-factor modulus in one table.
- **M257.** Replica reads can be stale: WAL received but not replayed (count 0, `received = t`, `replayed = f`). Read-your-writes options: read the primary, wait for `pg_last_wal_replay_lsn() >= token`, or `synchronous_commit = remote_apply` (visible on return, waits in `IPC/SyncRep`; `on` was not enough). A stopped sync standby stalls the commit, invisible on the primary until released.
- **M258.** libpq routes with `target_session_attrs`: `read-write` → primary, `standby`/`read-only` → standby, `prefer-standby` falls back to the primary; `read-write` means "this session can write", not "this is the primary".

| Need | Rule |
|---|---|
| cheap retention | range partitions on time; detach (concurrently if no default), then drop |
| attach a prepared month | validated `CHECK` first; no default partition, or keep it empty |
| partition bounds on `timestamptz` | one zone, explicit offsets |
| sharded table | immutable shard key, shard-aware ids, one business transaction per shard |
| read after write | primary, LSN token, or `remote_apply` |
| route reads | `target_session_attrs` or separate pools, with a staleness budget |

### CQRS, event sourcing, outbox, CDC and distributed consistency (Lesson 54)

- **M259.** Two systems with no shared transaction cannot be made atomic by ordering the writes: a message sent before a failing `COMMIT` left 0 orders and 1 message. Put the intent to publish inside the database (outbox).
- **M260.** Outbox delivery is **at-least-once** (publish, crash before marking, publish again). The consumer makes it once: an inbox keyed by message id committed with the effect (`t` then `f`, 1 effect; without it 2).
- **M261.** **Never use an increasing id as a "seen everything" cursor**: ids are assigned at insert, rows appear at commit. A relay with `id > last` lost id 1 when id 2 committed first; `published_at IS NULL` found both. Parallel `SKIP LOCKED` relays do not preserve global order.
- **M262.** Event store: `PRIMARY KEY (stream_id, version)` is the real optimistic-concurrency guard (the racing writer got `duplicate key ... (7, 4)`); a function check gives a friendlier error. Retry means reload, re-decide, append.
- **M263.** State is a fold over events; as-of-version is the same fold with `version <= n` (71 and 70). Events are only immutable if you enforce it (triggers on `UPDATE`/`DELETE`/`TRUNCATE`, privileges); fix mistakes with a compensating event.
- **M264.** CQRS means separate write and read models, not necessarily two databases. An asynchronous projection is stale until it catches up and must be rebuildable or idempotent: replay without truncating doubled the balance (142) until a version guard made it safe (71).
- **M265.** `REFRESH MATERIALIZED VIEW CONCURRENTLY` needs a unique index with no `WHERE`. A trigger-maintained read model shares the transaction (rolled back with it) at the cost of heavier writes.
- **M266.** Logical decoding needs `wal_level = logical` (restart). The stream has only committed changes, in **commit order**; deletes carry only the key; a key-less table gave `DELETE: (no-tuple-data)` until `REPLICA IDENTITY FULL`; DDL is not in the stream; `peek` does not consume, `get` does.
- **M267.** A slot keeps WAL for its consumer: 11 kB → 20 MB with no consumer, and it did not shrink right after consuming. Monitor and cap it; drop slots you no longer need.
- **M268.** `PREPARE TRANSACTION` makes a transaction durable and detached from its session: it keeps its locks, survives a restart, and needs a coordinator to finish it (`COMMIT PREPARED`/`ROLLBACK PREPARED`). Alternatives: outbox + idempotency, sagas with compensation, reconciliation.

| Need | Rule |
|---|---|
| tell another system about a change | outbox row in the same transaction; relay by unpublished flag |
| duplicate-safe consumer | inbox keyed by message id, same transaction as the effect |
| event store | `(stream, version)` primary key; append-only enforced; compensating events |
| read model | decide synchronous vs asynchronous; keep it rebuildable and idempotent |
| CDC | `wal_level = logical`, replica identity, monitor slots, expect no DDL |
| cross-system atomicity | prefer outbox/saga; avoid prepared transactions without a coordinator |

### OLTP vs OLAP, warehouses, star/snowflake and multi-tenancy (Lesson 55)

- **M269.** OLTP reads few rows by key (point lookup: 7 buffers); OLAP scans and aggregates (all 1,539 pages for a two-column aggregate). PostgreSQL is a row store: analytics gain from reading fewer rows (partitions, BRIN, pre-aggregation), parallelism and memory, not from fewer columns.
- **M270.** Check the sources before modeling: Meridian's `order_items` cover 2,000 of 200,000 orders, and `orders.total` (429,130.00) differs from the item sum (475,292.66) for those orders. Surface such gaps; pick and state which number "revenue" means.
- **M271.** Declare the **grain** first (one row per order line). Fact = measures + dimension keys; dimension = descriptive context; surrogate keys plus the business key; degenerate dimension for `order_id`; a calendar table beats `date_trunc`; reconcile every load (4,001 rows, 475,292.66).
- **M272.** `date_key` from `to_char(timestamptz, ...)` uses the session time zone; fix the business zone explicitly in the load.
- **M273.** Star versus snowflake: same answers (`EXCEPT` returned 0 rows); the snowflake adds a join per normalized level. Default to the star.
- **M274.** A measure sums only at its own grain: joining orders to items before `sum(o.total)` gave 858,273.58 instead of 429,130.00 (4,001 rows from 2,000 orders). Aggregate first or `DISTINCT` the order key.
- **M275.** Slowly changing dimensions: type 1 overwrite, type 2 versions (validity dates, `is_current`), type 3 previous value. A partial unique index `WHERE is_current` enforces one current row; close and insert in one transaction; count customers by business key (surrogate keys outnumber customers); "as was" (420.86 + 30.00) differs from "as is" (450.86).
- **M276.** Unknown member (`-1`) lets late dimension rows not block loads and keeps the gap visible; a foreign key stops orphan facts.
- **M277.** Summary tables are fast and one more thing to keep correct: recompute only the affected month in one transaction after a late fact; reconcile to the fact table. BRIN: 24 kB versus 4,408 kB B-tree at correlation 1; 261 buffers versus 1,600 for a one-month filter; only while physical order matches value order.
- **M278.** Multi-tenant shared tables: `tenant_id` in every key and foreign key; a simple FK accepted a cross-tenant reference, the composite FK rejected it. Index with `tenant_id` first.
- **M279.** RLS is a backstop: a setting is a client-claimed value; unset or reset settings **error** unless the policy uses `current_setting(..., true)` with `nullif` (then 0 rows); owners and superusers bypass; set the tenant per transaction in pooled apps.
- **M280.** Schema per tenant: 200 schemas = +1,800 `pg_class` rows (9 per tenant) and 200 statements per migration; an unset `search_path` read Meridian's `public.orders`. Database per tenant isolates most and costs most operationally. Decide export, move and delete of a tenant early.

| Need | Rule |
|---|---|
| analytical schema | declared grain, star by default, surrogate + business keys, reconcile each load |
| history of attributes | type 2 with validity dates, one current row enforced, one transaction per change |
| repeated aggregates | summary table or materialized view with a reconciliation query |
| time-ordered fact scans | partition by date; BRIN when physical order matches |
| tenant isolation | `tenant_id` in every key; RLS fails closed; separate migration and app roles; per-transaction tenant setting |
| tenancy model | shared tables (many small), schema (tens of medium), database (few large or regulated) |

### Node.js/TypeScript drivers, pools, parameters and transactions (Lesson 56)

- **M281.** `pg` returns `bigint`, `count(*)` and `numeric` as **strings** (exactness beyond 2^53; `Number('9007199254740993')` gave `...992`); `timestamptz` as `Date`; `jsonb` parsed; `interval` as an object. `o.id + 1` on a bigint id concatenates (`"11"`).
- **M282.** A `date` arrives as a local-midnight `Date`; `toISOString().slice(0,10)` gave 2024-02-29 under `TZ=Asia/Tokyo`. A `timestamp` without zone is read as local time. Cast to text or set type parsers once at startup (`BigInt` is not JSON-serializable).
- **M283.** `query<T>` is a claim, not a check: `tsc` accepted `id: number` while the runtime value was a string. Write types to match delivery, cast in SQL, or validate at the boundary.
- **M284.** Parameters are values only: `FROM $1` is a syntax error and `ORDER BY $1 DESC` silently sorts by a constant (id 1 instead of 94027). Allow-list identifiers. Cast untyped placeholders; `undefined` becomes `NULL`; lists go as `= ANY($1::bigint[])` (100,000 ids worked); JS arrays for `jsonb` need `JSON.stringify`; limit 65,535 parameters; no multiple statements with parameters.
- **M285.** Named prepared statements live per connection (0 on another connection) and break on name reuse with other text; transaction-mode poolers can make them fail (documented, not run).
- **M286.** The pool caps concurrency (`max: 3`: peak 3 backends, 5 waiting in the app); connections stay open until `pool.end()`; unreleased clients exhaust it (`timeout exceeded when trying to connect`); set `connectionTimeoutMillis`, release in `finally`.
- **M287.** Release does not reset the session: a `SET` and an open transaction survived to the next user (who read the uncommitted row); `release(true)` destroys the connection. Use `SET LOCAL`/`set_config(..., true)` per transaction.
- **M288.** Always add `pool.on('error', ...)`: a killed idle client crashed Node (exit 1) without it and was harmless with it. Idle clients are closed after `idleTimeoutMillis`.
- **M289.** `statement_timeout` stops the work (`57014`); client `query_timeout` only stops waiting (the statement stayed `active`).
- **M290.** Transactions: check out one client and run everything on it (`withTx`: commit, rollback, release in `finally`). `BEGIN` through `pool.query` worked alone and failed under concurrency (balance 70 after "rollback"). After an error inside a transaction use a savepoint or roll back (`25P02` otherwise); branch on `code`/`constraint`, never on `message`.
- **M291.** Retry `40001`/`40P01` around the **whole** transaction (write skew: one retry, invariant held), bounded with backoff and idempotent work. An un-awaited failing query is an unhandled rejection (exit 1 without a handler).

| Need | Rule |
|---|---|
| bigint / numeric / date in JS | decide once: parsers, casts, or string types; test `id + 1` |
| dynamic identifiers | allow-list, never `$n` |
| lists | `= ANY($1::type[])` or `unnest` |
| transaction in code | `pool.connect()`, one client, `finally` release, retry whole transaction |
| pool | `max` from `max_connections`, `'error'` listener, connect timeout, server-side timeouts, `pool.end()` on shutdown |
| tenant or session context | transaction-local, never leave a transaction open at release |

### ORMs, query builders, N+1 and raw SQL (Lesson 57)

- **M292.** N+1 = one query for a list plus one per row. Loading 50 customers (1,000 orders) took **51 statements** as a loop (raw `pg` and Drizzle alike), **2** with `= ANY($1)` batching, **1** with a join, Drizzle `with`, Kysely `jsonArrayFrom` or a Knex join. The library does not cause N+1; the code does.
- **M293.** One statement is not one scan: the relational/JSON forms use a **correlated or lateral subquery** that ran the inner query 50 times (`loops=50`). With no index on `orders.customer_id` that was 76,950 buffers against about 1,540 for the join or the batch. Read the plan, not the statement count.
- **M294.** Index the foreign key (PostgreSQL does not do it for you): on a scratch copy the correlated form fell from about 80,000 to about 1,100 buffers, one lookup cost 22. Round-trip cost was not measured; removing statements and indexing the key are two independent fixes.
- **M295.** Join fan-out reaches the ORM: `orders` joined to `order_items` gave 4,001 rows for 2,000 orders and a joined `sum(total)` of 858,273.58 vs 429,130.00. Aggregate before joining, or load collections separately.
- **M296.** Types through the layer: Drizzle `bigint({mode:'number'})` cannot hold 2^53+1 (stored `...992`); `mode:'bigint'` kept `...993`; `numeric` stays a string; `timestamptz` is a `Date`. A schema in code is a claim, like `query<T>`.
- **M297.** `sql` tagged templates send values as parameters (hostile string matched 0 rows); `sql.raw` pastes text (matched 2 rows). Identifier helpers quote safely but are not allow-lists.
- **M298.** Only the transaction handle is in the transaction: a write through the outer `db` inside `db.transaction` committed while the `tx` write rolled back (balances 100/110, money created). Failing `CHECK` rolled both back in Drizzle and Kysely (100/100).
- **M299.** Bulk inserts have a parameter cap: 25,000 rows x 3 columns = 75,000 parameters failed with `08P01 ... 9464 parameter formats` (75,000 - 65,536). Chunk, or send arrays with `unnest` (100,000 rows in one statement).
- **M300.** `OFFSET` reads and discards skipped rows (150,020 index entries, 578 buffers); keyset `(placed_at, id) > (cursor)` read 20 (4 buffers; different cursor positions, compare the shape).
- **M301.** Count statements per request in tests and cap them; choose ORM, builder or raw SQL by job, mix behind a repository, and always inspect the emitted SQL.

| Topic | Rule |
|---|---|
| N+1 | batch (`= ANY`), join, relational/JSON, or ask a smaller question; count statements |
| foreign keys | index the referencing column |
| eager loading | beware fan-out; aggregate before joining |
| raw SQL | parameters via templates; `raw` only for trusted constants |
| transactions | use the `tx` handle for every statement; retry the whole call |
| bulk writes | chunk under 65,535 parameters or `unnest` |
| pagination | keyset with a unique tiebreaker |

### Migrations, idempotency, testing and Supabase (Lesson 58)

- **M302.** `IF NOT EXISTS` checks the **name**, not the definition: `CREATE TABLE IF NOT EXISTS` with a new definition was skipped (no `price` column), `ADD COLUMN IF NOT EXISTS` left `text` as `text`, `CREATE INDEX IF NOT EXISTS` kept the old index. A guard makes a statement quiet, not correct.
- **M303.** Not every statement has a guard: `ADD CONSTRAINT IF NOT EXISTS` is a syntax error and `CREATE TYPE` has none; use a `DO` block over `pg_constraint`/catalogs (and compare definitions if you care). `CREATE OR REPLACE FUNCTION` cannot change a return type.
- **M304.** Detect drift with a schema-only dump diff (`pg_dump -s --no-owner`) of a database built from migrations against the real one; it showed an extra column and index at once.
- **M305.** A backfill should be resumable: "set X where it is not yet right", small committed batches (3 batches left 70,000 remaining; a rerun finished). A delta update (`bumps = bumps + 1`) run twice gave 2.
- **M306.** Idempotency key: unique key per user intent, client-generated; store a request hash and the response. `DO NOTHING` returned 0 rows for both a replay and a different payload; compare the hash to tell them apart. `DO UPDATE` silently overwrote 10.00 with 99.00. Skipped inserts burn identity values; six concurrent inserts of one key left one row; a retried keyless insert left two.
- **M307.** Retry only repeatable work: `40001`/`40P01` whole transaction; migration lock timeouts later with a fresh attempt; constraint violations never; unknown commit outcome only with a key.
- **M308.** Rollback-per-test lies about identities (1 then 2), deferred constraints (violation unseen until commit; `SET CONSTRAINTS ALL IMMEDIATE` exposes it), `NOTIFY` (rolled back delivers nothing), `now()` (frozen; use `clock_timestamp()`) and concurrency.
- **M309.** `TRUNCATE ... RESTART IDENTITY` resets ids but takes `ACCESS EXCLUSIVE` and needs referencing tables in the same statement or `CASCADE`. A template database gives isolated clones but must have no other sessions: creation waited about 5 s then failed. Schema per worker works, and a connection without its `search_path` reads `public`.
- **M310.** RLS on a platform: RLS not enabled with grants exposed 100,000 rows; enabled without a policy gave 0; `WITH CHECK` rejected another user's row. Views and table owners bypass RLS (`security_invoker` PG 15+, `FORCE ROW LEVEL SECURITY`). Use `(select uid())` (1 call instead of 100,002 on a sequential scan) and index the policy column (3 calls).
- **M311.** Per-request claims must be transaction-local: a session-level setting leaked to the next request on the same connection (1,000 rows); `set_config(..., true)` did not. Supabase specifics (roles, CLI, pooler modes) are documented, not run.

| Topic | Rule |
|---|---|
| migration guards | pair with drift checks; constraints and types need `DO` blocks |
| backfills | resumable predicate, batches, no deltas |
| idempotent writes | client key + unique + request hash + stored response, one transaction |
| tests | choose isolation knowingly; committing tests for commit-time behavior |
| template DBs | clone only with no sessions connected |
| RLS | enable, policy with `(select ...)`, index, non-superuser tests, `security_invoker`, transaction-local claims |

### PostgreSQL vs MySQL vs SQLite (Lesson 59)

- **M312.** Same text, different answers (PG 16 / MySQL 8.0 / SQLite 3.53): `5/2` = 2 / 2.5000 / 2; `0.1+0.2=0.3` = true / 1 / 0 (SQLite floats); `1/0` = error / NULL + warning / NULL; `'a'='A'` = false / 1 / 0; `'a'||'b'` = ab / **0** (OR) / ab; ascending NULLs last / first / first.
- **M313.** Coercion: `1 = '1abc'` errors in PG, is **true** in MySQL (warning 1292), false in SQLite; `TRUE + TRUE` errors only in PG. A query that runs may be wrong.
- **M314.** Type strictness: PG and default MySQL reject bad values; MySQL with `sql_mode=''` clamps and truncates (`0`, `2147483647`, `32767`, `abc`, `0000-00-00`, `999.99`); SQLite ordinary tables store `'abc'` in an integer column and ignore `varchar(3)`; `STRICT` tables (3.37+) enforce types. Verify `sql_mode` on every environment.
- **M315.** Collation changes uniqueness: `Ann@x.com` and `ann@x.com` conflicted in MySQL's default collation (error 1062) and not in PG or SQLite. MySQL `utf8` is 3-byte (emoji rejected), use `utf8mb4`; `LENGTH` counts bytes in MySQL (6) and characters in PG/SQLite (2); `TIMESTAMP` fails past 2038 while `DATETIME` accepts it.
- **M316.** Quoting and case: double quotes are identifiers in PG and strings in MySQL and SQLite; table-name case depends on the OS in MySQL (`lower_case_table_names=0` failed on Linux).
- **M317.** DDL: rolled back in PG and SQLite, **implicitly commits in MySQL** (the table stayed, and a pending insert was committed). Migrations on MySQL can half-apply.
- **M318.** Foreign keys: MySQL **ignores an inline `REFERENCES`** (orphan accepted; `SHOW CREATE TABLE` shows none); table-level works and auto-creates an index on the child column (PG does not). SQLite needs `PRAGMA foreign_keys=ON` per connection. `CHECK` worked in all three.
- **M319.** Isolation defaults differ: PG read committed (A saw 1 then 101) vs MySQL repeatable read (1 then 1). A range `FOR UPDATE` on an empty gap blocked an insert in MySQL (error 1205) and not in PG.
- **M320.** SQLite: many readers, one writer: a second writer got `database is locked` in `delete` and `WAL` modes; WAL lets readers continue; a read-then-write transaction can fail (use `BEGIN IMMEDIATE`, a busy timeout).
- **M321.** Features not portable (probe failed on at least one engine): `RETURNING` (MySQL no), `FULL JOIN`, partial indexes, `FILTER`, `DISTINCT ON`, `generate_series`, `ON CONFLICT` (MySQL uses `ON DUPLICATE KEY UPDATE`), `ILIKE`, arrays, data-modifying CTEs, materialized views.
- **M322.** Same 200,000 orders: sums matched (SQLite stores `numeric` money as a float); MySQL's secondary index was 4.7 MB vs PG 1.6 MB (entries carry the primary key); `SELECT id` was a covering lookup in MySQL and SQLite but a bitmap heap scan in PG. Sizes are not like-for-like.
- **M323.** Choose by workload; test on the production engine and version, never a different engine; set strict modes, collations, pragmas explicitly.

| Topic | Rule |
|---|---|
| portable SQL | list all GROUP BY columns, state NULL order and case rules, `CONCAT`, avoid engine-only features |
| MySQL | strict `sql_mode`, `utf8mb4`, table-level FKs, expect implicit DDL commit and gap locks |
| SQLite | `STRICT`, `foreign_keys=ON`, integer money, one writer, busy timeout |
| testing | same engine and version as production |

### PostgreSQL vs SQL Server vs Oracle (Lesson 60)

- **M324.** Evidence classes matter: SQL Server and Oracle could not be run in the lab (vendor hosts and registries blocked, no Docker daemon). PostgreSQL results were observed; the others come from vendor documentation (not run) or are unverified background. Never present documented behavior as measured.
- **M325.** Empty string: PostgreSQL `'' IS NULL` is false and a `NOT NULL` column accepted `''` (`count(v)` over `'', NULL, 'x'` = 2); Oracle documents a zero-length string as NULL (so `NOT NULL`, `count` and comparisons differ). Audit empty strings before porting to Oracle.
- **M326.** Concatenation with NULL: PostgreSQL `'abc' || NULL` is NULL (`concat` ignores NULL); Oracle `||` ignores a NULL operand; SQL Server `+` gives NULL (always since 2017).
- **M327.** Types: Oracle `DATE` includes time (no fraction or zone); Oracle `BOOLEAN` and `SELECT` without `FROM` arrived in 23ai; `VARCHAR2` is 4000 bytes (standard) or 32767 (extended). PostgreSQL has none of `VARCHAR2`, `NUMBER`, `NVARCHAR`, `DATETIME2`, `BIT`; its `timestamp` rounds to microseconds.
- **M328.** Rows and NULL order: PostgreSQL ascending NULLs last, SQL Server ascending NULLs first (lowest); PostgreSQL accepts `FETCH FIRST` and `OFFSET ... FETCH` (even without `ORDER BY`), not `TOP` or `ROWNUM`. SQL Server `OFFSET/FETCH` belongs to `ORDER BY` and cannot be combined with `TOP`.
- **M329.** Pasted syntax fails on PostgreSQL: `NVL`, `ISNULL`, `GETDATE`, `SYSDATE`, `DECODE`, `'a' + 'b'`, `LEN`, `[x]`, `@var`, `dual`. Use `COALESCE`, `CASE`, `now()`, `||`, `length`, double quotes.
- **M330.** Identifiers: Oracle folds unquoted names to upper case (quoted are case-sensitive; 128 bytes at COMPATIBLE 12.2+); PostgreSQL folds to lower (a quoted `"Employees"` was a second table). SQL Server's default collation for en-US is case-insensitive (`SQL_Latin1_General_CP1_CI_AS`).
- **M331.** Locking: in PostgreSQL a reader did not block a writer and vice versa; two writers waited (lock timeout ~1 s). SQL Server's default `READ COMMITTED` uses shared locks unless `READ_COMMITTED_SNAPSHOT` is ON. The same code can behave differently by default.
- **M332.** DDL: PostgreSQL rolls back `CREATE TABLE` and inserts; Oracle implicitly commits before and after DDL (documented); SQL Server's DDL transactionality was not verified on the page read. Write small idempotent migrations for engines that implicitly commit.
- **M333.** Writes that return rows: PostgreSQL `RETURNING` gives new values (old and new via a CTE `FOR UPDATE` plus join); `MERGE` works in 16 but `MERGE ... RETURNING` was a syntax error (it works from 17, and `old.`/`new.` in `RETURNING` from 18); SQL Server `OUTPUT` offers `INSERTED`/`DELETED`, can return rows even if the statement later rolls back.
- **M334.** SQL Server primary keys are clustered by default (the table is its key; nonclustered indexes carry the clustering key), like InnoDB and unlike PostgreSQL's heap.
- **M335.** A port is a semantic project: audit data, test behaviors on the real target, mark each claim run or not run.

| Topic | Rule |
|---|---|
| porting to Oracle | audit empty strings; mind `||`, identifiers upper-case, DDL implicit commit |
| porting to SQL Server | `+`/`CONCAT`, `TOP`/`OFFSET FETCH`, NULL order flips, decide `READ_COMMITTED_SNAPSHOT`, `OUTPUT` |
| ordering and paging | state NULL order; unique `ORDER BY` for paging |
| evidence | observed vs documented vs unverified |

### Hierarchies, gaps and islands, deduplication, Top-N (Lesson 61)

- **M336.** A foreign key on `parent_id` proves the parent exists, not that the tree is acyclic; one `UPDATE` detached 1,365 of 21,845 nodes without any error.
- **M337.** Tree models trade read cost, write cost and storage: on one synthetic tree a subtree read took 3,081 (recursive CTE), 10 (path, right index), 55 (`ltree`) or 7 (closure) buffers, while moving it wrote 1, 1,365, 1,365 or 2,730+2,730 rows.
- **M338.** `LIKE 'prefix%'` needs an index built for it (`text_pattern_ops` here); the plain B-tree was ignored in this database.
- **M339.** `CYCLE` detects a cycle after the fact; a trigger prevents it for one session; concurrent moves need locking or stricter isolation (not tested).
- **M340.** `n - dense_rank()` identifies islands; `n - row_number()` over duplicate values splits them (11 islands instead of 1 on real data).
- **M341.** Meridian has 10,000 islands and 0 gaps; id gaps are normal for sequences.
- **M342.** Deduplicate on a normalized identity key: 80 raw groups vs 100 normalized; choose a deterministic survivor, re-point children, then delete, then add a unique expression index.
- **M343.** A plain unique index accepts many NULLs; `NULLS NOT DISTINCT` (PG15+) does not; `GROUP BY` groups NULLs together.
- **M344.** Ties: `row_number` 8, `rank` 9, `dense_rank` 11 rows for top-2; `WITH TIES` is a global limit.
- **M345.** `LATERAL ... LIMIT N` with a matching index reads about N entries per group; windows read the whole group; compare plans and buffers, then time on your data.

| Topic | Rule |
|---|---|
| Tree storage | Adjacency list as source of truth; derive path or closure only if reads demand it |
| Cycles | Trigger plus `CYCLE` detection; lock for concurrency |
| Islands | `value - dense_rank()` over distinct values |
| Dedup | Identity key, survivor, re-point children, verify totals, unique index |
| Top-N per group | Choose `row_number`/`rank`/`dense_rank` by tie policy; add a tiebreak |

### Sessionization, running calculations and time-series (Lesson 62)

- **M346.** A gap flag plus running sum implements an idle timeout; a rule that depends on the session start (a maximum length) needs row-by-row state: 288 recursive iterations, 111,037 sessions vs 90,587 on the same events.
- **M347.** The idle threshold is a modeling decision: 255,326 sessions at 5 minutes, 90,587 at 30, on the same synthetic events.
- **M348.** Recursive row-by-row work costs iterations × per-iteration cost; the default plans re-sorted or re-hashed all 288,120 rows 288 times, and an index was not used until the planner was steered (experiment only).
- **M349.** A local day is not always 24 hours: 23 and 25 hours in New York in 2024; `'1 day'` is calendar time, `'24 hours'` is elapsed time.
- **M350.** `::date` on a `timestamptz` uses the session zone; convert with `AT TIME ZONE` first. UTC vs Bogota moved 1,499 Meridian orders to a different month.
- **M351.** `date_bin` aligns to a chosen origin; it knows nothing about months or DST.
- **M352.** Use half-open ranges, not `date_trunc(col) = x`: index-only scan (141 + 61 buffers) vs parallel seq scan (1,280).
- **M353.** `GROUP BY` omits empty buckets; join a calendar and decide zero vs unknown.
- **M354.** An as-of join is "newest version with `valid_from <= t`"; LATERAL (15,032 buffers) vs range join + `DISTINCT ON` (40 buffers) on a 720-row history; the winner depends on history size (not measured).
- **M355.** Counter deltas must handle resets: naive total 19,245 vs reset-aware 78,616 (true); a restart above the previous reading is invisible.
- **M356.** Calculations that use their own previous output (EWMA, clamped balance) cannot be a window function; recursive CTE and PL/pgSQL loop agreed with 0 difference.
- **M357.** Partial periods and missing prior years break period-over-period: October's -87.5% was 4 days of data; YoY had 0 comparable months.

| Topic | Rule |
|---|---|
| Sessions | State threshold and boundary; idle timeout via window, start-dependent rules via state |
| Zones | State the zone; convert before casting |
| Buckets | Half-open ranges; calendar for empty buckets |
| As-of | `valid_from <= t`, newest wins, define boundary and before-first |
| Counters | Reset-aware delta or explicit restart marker |
| Comparisons | Exclude or flag partial periods |

### Cohorts, retention and funnels (Lesson 63)

- **M358.** Fix cohort rule, activity rule, period and zone before querying; the zone alone changed Meridian's customer-month count (92,615 Bogota vs 92,560 UTC).
- **M359.** Check data fitness first: Meridian has one first-order cohort (10,000), 100% retention to offset 8, and 2,310 orders placed before signup for 1,022 customers.
- **M360.** The last, partial period is not churn: 25.6% at offset 9 was a month with 4 days of data.
- **M361.** A retention matrix needs a grid and NULL for unobserved cells; no grid left 3 cells for a cohort, zero-filling showed 0.0% for months that had not happened.
- **M362.** Exact, "or later" and cumulative retention answer different questions; cumulative never decreases.
- **M363.** Classify movement as new / retained / resurrected / churned and prove it: `active = new + retained + resurrected`, `previous active = retained + churned`, totals equal the raw rows.
- **M364.** Counting "ever active before" as retained merges resurrected users (2,300 vs 1,886 + 414).
- **M365.** Funnels count ordered completion, not distinct users per step: naive 11,472 / 6,705 / 4,774 vs ordered 10,439 / 6,359 / 4,458.
- **M366.** First-occurrence ordering and greedy sequential matching differ when a step occurs before and after the previous step; test the edge case.
- **M367.** Skipped steps (74 purchasers without checkout) and conversion windows (5,705 and 4,006 within 7 days) must be explicit rules.
- **M368.** Pre-aggregate user-period activity for repeated reports; buffers: LATERAL funnel 137,849, regex funnel 42,656, monthly roll-up 1,280; nothing timed.

| Topic | Rule |
|---|---|
| Cohort matrix | Grid plus NULL for unobserved cells |
| Retention | Name the definition: exact, or later, cumulative |
| Movement | New, retained, resurrected, churned with identities |
| Funnel | Ordered completion per user; state window and skipped-step rule |
| Partial periods | Exclude or flag |

### Inventory, money, historical state and reconciliation (Lesson 64)

- **M369.** Stock is an append-only ledger plus a balance table; a scheduled drift query compares them (drift of +3 and -12 was found).
- **M370.** A `CHECK` does not stop an oversell race: read-then-write accepted 8 units from a stock of 5; `UPDATE ... WHERE on_hand >= q` with a rows-affected check gave 1 and 0.
- **M371.** FIFO COGS is an overlap of cumulative unit ranges; prove it with COGS + remaining layers = receipts value and a second implementation; it is valid only when issues are covered by earlier receipts (a -5 balance case cost units from a future receipt).
- **M372.** Rounding is a policy: `numeric` rounds half away from zero (2.5 → 3), `float8` gave 2.5 → 2 here; per line, per order and overall tax differed (90,304.92 / 90,304.93 / 90,305.61).
- **M373.** Keep money in `numeric`; `float8` summed Meridian totals to 50992320.000000015.
- **M374.** Allocate cents with the largest remainder method: naive rounding left 3,650 of 10,000 cases off, largest remainder 0.
- **M375.** A fixed rounded loan payment leaves a residual (-0.02 after 12 payments of 888.49); the final payment absorbs it.
- **M376.** Bitemporal tables keep valid time and recorded time; corrections close recorded periods instead of deleting; the same valid date gave 10.00, 12.00, 13.00 by known-at time.
- **M377.** An exclusion constraint over `(key, valid, rec)` rejects overlap in both dimensions and allows same valid time with disjoint recorded periods.
- **M378.** Merging diffs as-of T needs an ordered aggregate: 0 vs 1,282 mismatches of 1,931 checkpoints when the order was wrong.
- **M379.** Reconcile with counts and sums as smoke tests, a full join to classify, a separate duplicate check, `EXCEPT ALL` for multiplicities, a stated tolerance, and bucket hashes for scale.
- **M380.** Sums can hide offsetting errors (a +10.00 / -10.00 pair left 521.11 unchanged); a hash detected 16 buckets that counts and sums missed.

| Topic | Rule |
|---|---|
| Stock | Ledger + balance; atomic conditional update; drift check |
| FIFO | Unit ranges; identity check; handle negative stock explicitly |
| Money | `numeric`; one written rounding policy; largest remainder for splits |
| History | Close recorded periods, never delete; ordered merges |
| Reconciliation | Classify by row; check duplicates; state tolerance; hash to localize |

### Capstone 1: e-commerce relational database (Lesson 65)

- **M381.** A capstone is defended, not copied: state requirements and exclusions, then attack your own design (the lesson lists what it did not measure).
- **M382.** An order copies price, tax rate and address at order time; the invariant "unit price = price valid at `placed_at`" replaces a foreign key (0 violations on 100,000 orders).
- **M383.** Constraints cover the cheap guarantees (12 tests); sums of lines, stock = ledger and payments = total need functions plus scheduled invariant queries.
- **M384.** A `BEFORE UPDATE` row trigger runs before `CHECK` constraints: an update changing `total` raised `SH002`, not `23514`.
- **M385.** One conditional `UPDATE ... WHERE on_hand >= qty` plus a rows-affected check: 12 concurrent orders for 5 units gave 5 orders and 7 `SH001` errors, stock 0, ledger 0.
- **M386.** Retry safety needs a lock and a constraint: 8 concurrent calls with one idempotency key gave 1 order and stock 5 → 4.
- **M387.** Process lines in a fixed product order inside the function to avoid deadlocks (designed, not tested).
- **M388.** Keyset pagination with a row-value comparison used 5 buffers where the first page used 13; analytic scans (Q3, Q4, Q6) used 10,515–13,326 and do not belong on the primary.
- **M389.** An index is not justified by one measurement: a light customer (7 orders) showed 13 vs 19 buffers; a heavy one (123 orders) was never measured.
- **M390.** `SELECT max(col)` without an index on `col` read 1,194 index buffers via another index; with a dedicated index it took 4.
- **M391.** RLS keyed on a session variable the role can `SET` protects against bugs, not against a compromised role: the same session saw 123 then 78 orders after one `SET`.
- **M392.** A passing test suite is evidence only after mutation checks: breaking one thing failed up to 8 tests; two mutations were caught only by aborting; one did not apply.
- **M393.** `ADD COLUMN ... DEFAULT <constant>` left `relfilenode` and size unchanged (PG 11+); `NOT VALID` then `VALIDATE`; a failed `CREATE UNIQUE INDEX CONCURRENTLY` leaves an invalid index to drop.
- **M394.** Verify the fixture before trusting a negative experiment: a failed setup insert made "0 orders" meaningless.

| Topic | Rule |
|---|---|
| Orders | Snapshot price, tax rate and address; invariants prove the copy |
| Stock | Conditional update, ledger, I03 drift check |
| Retries | Idempotency key: lock plus unique constraint |
| Security | Functions + grants + RLS; know that a session variable can be spoofed |
| Tests | Invariants over the whole data set; mutation-check the suite |
| Migrations | Constant default, `NOT VALID`/`VALIDATE`, `CONCURRENTLY`, check `indisvalid` |

### Capstone 2: multi-tenant SaaS database (Lesson 66)

- **M395.** Tenant isolation is structural first: `tenant_id` in every key, composite foreign keys `(tenant_id, x)` so a row cannot point at another tenant's row; dropping one key failed 4 tests.
- **M396.** Uniqueness is per tenant (`UNIQUE (tenant_id, email)`); a global unique would block legitimate data and leak existence across tenants.
- **M397.** Every index on a tenant table starts with `tenant_id`; an `id`-only lookup then costs 1,420 buffers against 4 when the tenant is supplied.
- **M398.** RLS inlined into the plan: the same query cost 14 buffers with an explicit tenant filter and with RLS (a simple `STABLE` function policy).
- **M399.** Missing tenant setting gives 0 rows (fails safe); a malformed one raises `22P02`; a stale session-level setting fails open for the previous tenant (120,000 rows leaked to the next request).
- **M400.** Use `SET LOCAL` inside a transaction and reset on connection return; `DISCARD ALL` also resets `search_path`.
- **M401.** RLS keyed on a settable session variable is spoofable: a real login saw 120,000 then 3,000 tasks after one `SET`; a role-per-tenant policy ignored the setting and `SET ROLE` was denied.
- **M402.** `SET ROLE` is authorised against the session user; a superuser session cannot test role-denial, use real logins.
- **M403.** `FORCE ROW LEVEL SECURITY` filters the table owner; superusers and `BYPASSRLS` roles always bypass; an owner migration under `FORCE` updated 0 of 369,000 rows silently.
- **M404.** Plan quotas need a lock on the tenant row before count-and-insert: 3 of 10 succeeded with it, 10 of 10 without.
- **M405.** Backfill tenant by tenant in batches (311 batches, max 10,000 rows) and assert the number of rows changed.
- **M406.** Per-tenant cost follows the tenant's data: 38 vs 6,425 buffers for the same dashboard; cross-tenant reports cost 21,080 and belong elsewhere.
- **M407.** Mutation results can be equivalent (a `FOR ALL` policy without `WITH CHECK`) or masked by a second layer (grant plus RLS both deny with 42501): test each layer in isolation.
- **M408.** A catalog audit (RLS on, policy present, composite FKs, PK starts with `tenant_id`, grants on unprotected tables) found the one unprotected table no test targeted.

| Topic | Rule |
|---|---|
| Keys | `tenant_id` first in PKs and indexes; composite FKs |
| Isolation | Keys + privileges + RLS; know that a setting is spoofable |
| Pooling | `SET LOCAL`, reset on return, no tenant means no rows |
| Quotas | Lock the tenant row, then count and insert |
| Migrations | Tenant-batched, bypass-RLS role, assert row counts |
| Audit of the design | Catalog queries in CI; mutation-test the tests |

### Financial transaction system (Lesson 67)

- **M409.** A ledger is facts that sum to zero per entry and per currency; a balance is a cache that must be provable against the lines (`reconcile()`).
- **M410.** Make bad states unrepresentable: a composite foreign key carries the account's currency onto each line; a deferred constraint trigger checks the entry sum once at commit.
- **M411.** Append-only is enforced by triggers (`FN110`), and the same triggers block legitimate migrations, so a backfill needs a deliberate, verified bypass.
- **M412.** Lock the balance rows first, in a fixed `account_id` order, then check funds under the lock; the CHECK constraint is only a backstop.
- **M413.** Measured: a 100.00 wallet and ten concurrent 30.38 debits gave 3 successes, 7 refusals, 8.86 left; an unordered lock variant deadlocked 5 of 5 opposite pairs, the ordered one 0 of 10.
- **M414.** Idempotency needs the key and a stored copy of the parameters: same key with other parameters is an error, not a replay.
- **M415.** A trigger function runs in the committing session: pin its `search_path` and test from a different path; the first suite here missed this bug.
- **M416.** Layered defences mask each other in tests; mutate each layer separately and inspect privileges directly.
- **M417.** A reversal is a compensating entry and may be refused when it would overdraw the payee: that is a business policy, not a technical limit.
- **M418.** Hot accounts (fees) serialise writes and make per-account reports expensive: 1,221,595 buffers by default versus 11,737 without nested loops versus 3,868 for a rewrite that is valid only while the fee is a function of the amount.
- **M419.** Immutable tables make migrations costly: backfilling one column rewrote 931,249 rows and doubled the heap (61 MB to 129 MB).

| Topic | Rule |
|---|---|
| Entry integrity | lines sum to zero in one currency, checked by a deferred constraint trigger |
| Concurrency | lock balance rows in a fixed order, check under the lock |
| Retries | idempotency key plus stored parameters |
| Corrections | reversal entries, once per original |
| Trigger functions | pin `search_path`; test from another path |
| Migrations on immutable data | bypass deliberately, then re-verify invariants |

### Analytics platform (Lesson 68)

- **M420.** A rollup is a different cost class and a different failure mode: it can be stale. Make staleness detectable (`verify_rollup`, a recomputation from the facts) and repairable (an idempotent rebuild per day).
- **M421.** The grain of an aggregate decides what it can answer: distinct users per (day, type, country) cannot be summed across types or days, and rolling distinct counts need the facts or a per-day structure.
- **M422.** Late data marks the day of the event, not the day of arrival; the loader records dirty days in the same statement that inserts the events.
- **M423.** Claim queue work by deleting it first (`DELETE ... FOR UPDATE SKIP LOCKED ... RETURNING`), and let the producer's mark be an upsert that takes a row lock; `DO NOTHING` instead of `DO UPDATE` lost a mark in a forced interleaving.
- **M424.** A green single-session test suite says nothing about races or lock modes: two mutants (the `DO NOTHING` mark and removing `SKIP LOCKED`) passed every test and were found only by concurrent experiments.
- **M425.** Test boundaries on purpose: an inclusive upper bound on a day passed 49 tests until a test used an event at exactly midnight.
- **M426.** A staged batch is validated per row inside one statement: bad rows go to a reject table with a reason, duplicates are skipped, and the rest loads.
- **M427.** A unique constraint on a partitioned table must include the partition key, so a replay with a different timestamp is not a duplicate; say so in a test that documents the weakness.
- **M428.** A default partition catches stray rows but blocks creating a partition whose range holds them and blocks `DETACH ... CONCURRENTLY`; keep it empty and create partitions ahead of time.
- **M429.** Partition pruning is fragile: a function on the partition key and bounds derived from a join prune nothing at plan time, while a prepared statement can prune at run time (12 of 13 subplans removed).
- **M430.** An index on a timestamp helps only if physical order follows time: random order kept the sequential scan; after `CLUSTER` a btree and a BRIN cut one day's rebuild by about 9x, and the BRIN was about 500 times smaller.
- **M431.** Retention and verification must agree: dropping a partition leaves rollup rows without facts, so the proof needs a window.
- **M432.** Objects created by a superuser are owned by it: create partitions as the owner and audit ownership.

| Topic | Rule |
|---|---|
| Rollups | rebuild per day, idempotent, verified against the facts |
| Queue claims | delete first with `SKIP LOCKED`; marks are locking upserts |
| Partitions | create ahead, keep the default empty, detach then drop |
| Time indexes | useful only when physical order follows time (BRIN) |
| Distinct counts | not additive across the grain |
| Tests | add concurrent and boundary tests; a green single-session suite is not enough |

### Event processing system (Lesson 69)

- **M433.** Write the event in the business transaction (a transactional outbox); everything downstream can then fail and retry without losing it, and nothing is announced that rolled back.
- **M434.** At-least-once delivery plus an idempotent effect gives effects applied once inside the database: a marker row inserted in the same transaction as the effect and the acknowledgement (removing the marker duplicated the effect). It does not extend to effects outside the database.
- **M435.** Per-aggregate order is enforced twice: the relay releases only the head of each aggregate, and a job is claimable only if no earlier job of its aggregate is ready or running. The price is head-of-line blocking; a dead job stops blocking.
- **M436.** A lease is a deadline; the lease token is a fencing token that increments on each claim. `expired` (lease over, not yet requeued) and `stale` (someone else owns it) are different answers, and a zombie worker is refused.
- **M437.** A correct query can have the wrong cost: the claim ordered by `id` while the partial index was on `(consumer, run_at, id)`, scanned the primary key and discarded 605,348 rows (20,310 buffers against 219, and 58 with a narrower probe index). Sixty passing tests did not see it; only the plan did.
- **M438.** Removing an index proves nothing when another index can stand in for it; check which index the plan actually uses before judging an index.
- **M439.** Partial indexes keep a queue's indexes small (16 kB on a 600,000-row table) because finished work is not indexed; the query's predicate must imply the index predicate, and the price is that state changes cannot be HOT (0 of 120,000 updates).
- **M440.** A race hidden from a single-session suite (a sequence read without a lock) was caught only by concurrent sessions, and only because a unique constraint turned it into errors (277) instead of silent corruption: keep the backstop constraint.
- **M441.** A sum is commutative, so reordering left the projection correct; ordering matters only to consumers that are order-sensitive, so test ordering with such a consumer.
- **M442.** Adding a state is a change to invariants: the `CHECK` accepted `paused` while a paused job no longer blocked its successors. Change the claim's blocking set, the partial index predicate and the audit together, and test the behaviour.
- **M443.** Queue tables churn: every claim and acknowledgement writes a new row version, `VACUUM` makes space reusable but does not shrink the file (except empty tail pages), and index files keep their size.
- **M444.** Retention and verification must be designed together: after purging jobs, a check that joins to jobs reported 20,000 customers; the audit reads the effect markers, which survive. The marker table is then the next unbounded table.
- **M445.** A nightly audit returns rows only when wrong and is mutation-tested; it cannot report its own loss of access as a row (a table owned by the superuser made it fail with `42501`), so alert on errors too.

| Topic | Rule |
|---|---|
| Outbox | business change and event in one transaction; publish heads only |
| Claims | `SKIP LOCKED` plus "no earlier open job of this aggregate"; order by the index's order |
| Idempotency | marker in the same transaction as effect and acknowledgement |
| Leases | token fences zombies; reaper requeues; `expired` is not `stale` |
| Indexes | partial, ordered like the query; check the plan uses them |
| States | a new state changes the claim, the index and the audit |
| Retention | verification reads what survives |

### Production-grade backend (Lesson 70)

- **M446.** Put the invariant in the database: an exclusion constraint over `(room_id WITH =, during WITH &&)` on a range column held under 16 concurrent sessions (20 slots, one winner each); the same rule written as "check, then insert" in a function double-booked 1,828 pairs without raising an error.
- **M447.** Make the constraint partial (`WHERE status = 'confirmed'`) so a cancelled slot is bookable again, and repeat that predicate in the queries: without it the index is unusable (10 against 9,415 buffers).
- **M448.** Half-open ranges `[)` make back-to-back bookings compatible; enforce the shape with a `CHECK` (bounded, lower inclusive, upper exclusive, at most 8 hours).
- **M449.** Idempotency is a row, a request hash and a stored answer, claimed first with `INSERT ... ON CONFLICT DO NOTHING`; a concurrent duplicate waits on the unique key and replays (300 replays, 20 bookings); a different request under the same key is refused (BK409).
- **M450.** "Check, then act" on the key passes every single-session test and fails under concurrency (15 of 16 sessions aborted): a green suite says nothing about races, so keep a concurrent experiment and a mutant it must kill.
- **M451.** A correct exclusion constraint can still kill a transaction: overlapping, non-identical inserts deadlock while checking it. A per-room advisory lock removed it (0 errors against 58 deadlocks without it); across several rooms the lock order matters (6 deadlocks in a batch run).
- **M452.** Optimistic cancellation is one `UPDATE ... WHERE version = $expected AND member_id = $owner`; only a miss reads, to say why (`not_found`, `version_conflict` with the current version, `already_cancelled`). Eight racing cancellations: one winner per booking.
- **M453.** Keyset pages cost the same at any depth (16 buffers) while `OFFSET` grows (155,256 to reach row 500,001); the price is no jump to a page number.
- **M454.** Role-level timeouts are defaults, not limits: test them over a real login (statement, lock and idle-in-transaction timeouts all fired) and test that the client can undo them (`SET statement_timeout = 0`).
- **M455.** A restore can succeed and lose the invariant (no `btree_gist`: one ignored error, no constraint); verify it with counts, checksums, the suite and an audit that checks the constraint exists, and run `ANALYZE` because a restore carries no statistics.

| Topic | Rule |
|---|---|
| Invariants | a constraint, not application code; test it concurrently |
| Retries | key first, hash bound to the request, stored response |
| Deadlocks | serialize per room, lock several rooms in a fixed order, retry on `40P01` |
| Pagination | keyset on the cursor the index serves |
| Limits | role defaults protect against mistakes only |
| Migrations | expand, backfill in batches, validate; serialize runners; record only success |
| Restore | counts, checksums, suite, audit; extension first; `ANALYZE` |
| Audit | mutation-tested; it cannot report its own loss of access |

## 3. Keys, in one view

- Superkey ⊇ candidate key (minimal) ⊇ primary key (chosen).
- Keys encode **business identity**: a requirements decision, not a coincidence in today's data.
- Default pattern: surrogate PK for references + `UNIQUE` on the natural candidate key.
- Composite PK for junction tables expresses "one pairing per pair".

## 4. Referential integrity, in one view

- FK ⇒ no dangling references, enforced under concurrency by the DBMS (application check-then-insert races).
- PostgreSQL: FK requires a unique/PK target; **does not create an index on the referencing column**; default `MATCH SIMPLE` skips the check when any FK column is `NULL`; default action is `NO ACTION`.
- Nullable FK = optional relationship; `NOT NULL` FK = mandatory.
- Relationship patterns: 1:N → FK on the many side; M:N → junction table; 1:1 → unique FK.

## 5. Practical anchors

- Environment: PostgreSQL 17+ via Docker Compose, `psql` (`\d`, `\dt`, `\timing`, `\x`, `\i`).
- Sample database **Meridian v1**: `departments`, `employees` (self-referencing `manager_id`), `projects`, `assignments` (composite PK). Intentional edge cases: employee with no department (`Jordan Lee`), department with no employees (`Legal`).
- Observations to remember: duplicate rows appear in query results (bag); failed inserts still consume identity values (gaps); an `UPDATE` produces a new row version at a new `ctid` (first sight of MVCC).

## 6. Pattern catalog (grows each lesson)

| Pattern | Where introduced | Idea |
|---|---|---|
| Junction table | Lesson 01 | Resolve M:N; composite PK; relationship attributes live here |
| Surrogate + unique natural key | Lesson 01 | Stable references plus business uniqueness |
| Self-referencing FK | Lesson 01 | Hierarchies (manager); recursion arrives in Lesson 18 |
| Semi-join (`EXISTS`) | Lesson 02 | Existence check without row multiplication |
| Anti-join (`NOT EXISTS`) | Lesson 02 | "Has none"; NULL-safe unlike `NOT IN` (Lesson 14) |
| Null-safe comparison (`IS DISTINCT FROM`) | Lesson 03 | Express "different" including NULLs |
| Set-based update instead of row loop | Lesson 03 | One declarative statement, one plan, atomic |
| Transaction-wrapped destructive change | Lesson 04 | Verify with `RETURNING`/`SELECT`, then commit or roll back |
| Transactional DDL migration | Lesson 04 | Schema + data change atomically in PostgreSQL |
| `RETURNING` for generated values | Lesson 04 | Race-free alternative to `max(id)` |
| Branching with `CASE` / defaulting with `COALESCE` | Lesson 05 | Conditional expressions with type unification |
| `NULLIF` division guard / sentinel cleanup | Lesson 05 | Safe expressions independent of evaluation order |
| Canonical-form constraint (`CHECK (email = lower(email))`) | Lesson 06 | Stopgap until a `lower()` unique index (Module 12) |
| Money as `numeric` or minor units + explicit rounding policy | Lesson 06 | Exactness; decide when/how to round |
| Half-open period predicate `[a, b)` | Lesson 07 | Adjacent periods compose; index-friendly |
| Local time + zone name for future events | Lesson 07 | Survives tz rule changes |
| Promote hot JSON fields to columns (hybrid model) | Lesson 08 | Keep constraints/stats where you query |
| `= ANY($1::int[])` list parameter | Lesson 08 | One parameter, stable plan shape, no injection surface |
| Domain for a shared constraint | Lesson 08 | Define format rules once |
| Expression index for a transformed predicate | Lesson 09 | Make the query's exact expression indexable |
| Partial index on the rare state | Lesson 09 | Small index for a hot, selective filter |
| Allowlisted dynamic WHERE builder | Lesson 09 | Safe optional filters, stable plans |
| Unique tiebreaker as last `ORDER BY` key | Lesson 10 | Deterministic results and valid cursors |
| Keyset pagination with row-value comparison | Lesson 10 | Flat-cost, write-stable paging |
| Equality column(s) + sort columns in one index | Lesson 10 | `(customer_id, placed_at DESC, id)` serves per-customer feeds |
| `DISTINCT ON` ... `ORDER BY` for latest-per-group | Lesson 10 | PG shorthand; ordering decides the survivor |
| Allowlisted `sort` parameter | Lesson 10 | Safe user-controlled ordering |
| Aggregate children first, then join | Lesson 11 | Avoid fan-out; one row per parent before joining |
| `count(o.id)` + `ON` filter for "zero" rows | Lesson 11 | Correct counting after `LEFT JOIN` |
| `HAVING` for group conditions, `WHERE` for row conditions | Lesson 11 | Filter early, aggregate less |
| Cross-check aggregates with `NOT EXISTS`/independent total | Lesson 11 | Wrong counts look plausible |
| One-pass multi-measure report with `FILTER` | Lesson 12 | Several conditional aggregates, one scan |
| `ROLLUP` + `GROUPING()` labels and ordering | Lesson 12 | Hierarchical subtotals without `coalesce` mislabels |
| Median via `percentile_cont(0.5) WITHIN GROUP` | Lesson 12 | Typical value; cast/round for display |
| Count rows/`count(DISTINCT key)` after each join | Lesson 13 | Detect fan-out and lost rows early |
| Self join with `a.id < b.id` | Lesson 13 | Unordered pairs once (co-occurrence) |
| Half-open range lookup table join | Lesson 13 | Tier/bucket assignment without double matches |
| Filter on optional side in `ON`, not `WHERE` | Lesson 14 | Keep preserved rows in an outer join |
| `NOT EXISTS` for absence | Lesson 14 | NULL-safe anti join |
| `FULL JOIN` + `CASE` on key nullness | Lesson 14 | Reconcile two sets (only A / only B / both) |
| Index the FK child column used in joins/parent deletes | Lesson 15 | Index nested loop; fast referential checks |
| Compare estimated vs actual rows per node | Lesson 15 | Find the misestimate behind a bad join |
| Session-local `enable_*` toggle to see alternative plans | Lesson 15 | Diagnose, never deploy |
| Aggregate-first derived table instead of correlated aggregate | Lesson 16 | Compute per-group value once, join back |
| Qualified columns in every subquery | Lesson 16 | Prevent silent binding to the outer query |
| `UPDATE … FROM` for lookups from another table | Lesson 16 | Unmatched rows untouched |
| Staged CTE pipeline, one transformation per step | Lesson 17 | Readable, individually testable composition |
| CTE referenced twice (share of total, compare to average) | Lesson 17 | Compute once, read twice (`CTE Scan`) |
| `MATERIALIZED` / `NOT MATERIALIZED` as a measured experiment | Lesson 17 | Control reuse vs pushdown |
| `WITH moved AS (DELETE … RETURNING *) INSERT …` | Lesson 17 | Atomic move/archive in one statement |
| Recursive CTE with depth/path columns, ordered by path | Lesson 18 | Org charts, BOM, breadcrumbs |
| `CYCLE` clause or path guard for graph walks | Lesson 18 | Terminate on cyclic data |
| `CROSS/LEFT JOIN LATERAL (… ORDER BY … LIMIT N)` | Lesson 18 | Top-N per group with the right index |
| Lateral subquery as a per-row "let" | Lesson 18 | Reuse an expression without repeating it |
| `row_number() OVER (PARTITION BY … ORDER BY … , pk)` + outer filter | Lesson 19 | Latest/top-N per group, de-duplication |
| `sum(sum(x)) OVER ()` after `GROUP BY` | Lesson 19 | Share of total without a second scan |
| `lag/lead` over an ordered partition | Lesson 19 | Row-to-previous-row comparisons and gaps |
| Named `WINDOW` shared by several functions | Lesson 19 | One sort, one `WindowAgg` |
| `sum() OVER (ORDER BY key ROWS UNBOUNDED PRECEDING)` | Lesson 20 | Deterministic running total (unique key) |
| `avg() OVER (ORDER BY day ROWS n PRECEDING)` + `count(*)` check | Lesson 20 | Moving average with a partial-window policy |
| `RANGE BETWEEN INTERVAL 'k days' PRECEDING AND CURRENT ROW` | Lesson 20 | Calendar-time windows when days are missing |
| `… EXCLUDE CURRENT ROW` over an unbounded frame | Lesson 20 | Compare a row with the rest |
| Islands: `key − dense_rank()` or run-start flags + running `sum` | Lesson 21 | Consecutive runs, streaks, uptime |
| Sessionization with a gap threshold | Lesson 21 | Group events by inactivity |
| Median/percentile next to rows (aggregate + join back) | Lesson 21 | Ordered-set aggregates have no `OVER` |
| `count(v)` group id + `max(v) OVER (PARTITION BY grp)` | Lesson 21 | Carry the last non-NULL forward |
| Running `max` excluding the current row | Lesson 21 | New-record detection |
| First-appearance flag + running `sum` | Lesson 21 | Cumulative distinct counts |
| Requirements → "each X has at least/at most N Y" sentences | Lesson 22 | Cardinality/optionality agreed with the business |
| Associative table with composite FKs (same-parent rule) | Lesson 22 | M:N with attributes; structural cross-table rule |
| Profile data with `NOT EXISTS`/`min,max` to test cardinality hypotheses | Lesson 22 | Reverse engineering a schema |
| Partial/expression unique index (`UNIQUE (lower(email)) WHERE deleted_at IS NULL`) | Lesson 23 | Uniqueness among live rows |
| `EXCLUDE USING gist` | Lesson 23 | No-overlap rules |
| `NOT VALID` → fix → `VALIDATE CONSTRAINT` | Lesson 23 | Adding rules to live tables |
| Catalog query for unindexed FKs | Lesson 23 | FK index audit |
| Audit trigger writing `to_jsonb(OLD)/to_jsonb(NEW)` | Lesson 24 | Change history |
| Valid-time table: `tstzrange` + `EXCLUDE` + `@>` as-of query | Lesson 24 | Prices, tariffs, addresses over time |
| Composite tenant FK `(tenant_id, x_id)` | Lesson 24 | Structural tenant isolation |
| `relfilenode` before/after `ALTER` | Lesson 24 | Detecting table rewrites |
| FD violation test: `GROUP BY X HAVING count(DISTINCT Y) > 1` | Lesson 25 | Refuting dependencies in data |
| Attribute closure with a recursive CTE + LATERAL | Lesson 25 | Candidate keys from FDs |
| `EXCEPT` both ways after decomposition | Lesson 25 | Proving losslessness |
| MVD check `count(*) <> count(DISTINCT y)*count(DISTINCT z)` | Lesson 26 | Detect 4NF violations |
| Trigger-maintained counter + reconciliation query | Lesson 26 | Controlled denormalization |
| `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)` buffer hits | Lesson 26 | Comparing read cost without timings |
| `CREATE VIEW … WITH CHECK OPTION` | Lesson 27 | Writes must stay visible through the view |
| `CREATE MATERIALIZED VIEW` + unique index + `REFRESH … CONCURRENTLY` | Lesson 27 | Cheap reads, non-blocking refresh |
| `pg_get_viewdef`, `pg_matviews.ispopulated` | Lesson 27 | Inspecting view state |
| `setval(pg_get_serial_sequence('t','id'), (SELECT max(id) FROM t))` | Lesson 28 | Repair after explicit-id loads |
| Compare WAL via `pg_current_wal_lsn()` differences | Lesson 28 | Measuring write volume without timings |
| `ALTER DEFAULT PRIVILEGES IN SCHEMA … GRANT SELECT ON TABLES` | Lesson 28 | Future tables readable |
| Deferred `CREATE CONSTRAINT TRIGGER` | Lesson 29 | Minimum-children and cross-row sum rules |
| Statement trigger with `REFERENCING NEW TABLE AS` | Lesson 29 | Set-based trigger work |
| `SECURITY DEFINER` + `SET search_path` + `REVOKE … FROM PUBLIC` | Lesson 29 | Controlled privilege delegation |
| Point lookup / selective filter | Lesson 30 | B-tree index; verify with `EXPLAIN (ANALYZE, BUFFERS)`, expect Index/Bitmap scan only when selective |
| Latest N per key / ordered lookup | Lesson 31 | Composite index (equality cols, then sort col with matching direction); check for no Sort node |
| Conditional uniqueness | Lesson 31 | Partial unique index; repeat the predicate in `ON CONFLICT` |
| Substring / fuzzy / word search | Lesson 32 | `pg_trgm` or `tsvector` with GIN; mind 3-character minimum and index size |
| Index review / cleanup | Lesson 33 | `pg_stat_user_indexes` + `pg_index` + `pg_constraint`; full cycle, all replicas; `DROP INDEX CONCURRENTLY` with saved DDL |
| Diagnosing which stage failed | Lesson 34 | Parser (syntax) → analyzer (names/types) → executor (run-time); view issues via `EXPLAIN (VERBOSE)` |
| Reading a slow plan | Lesson 35 | `EXPLAIN (ANALYZE, BUFFERS)`; bottom-up; estimated vs actual rows; × loops; spills; first divergence |
| Bad row estimate | Lesson 36 | Find first diverging node; check `pg_stats`; `ANALYZE`; target; extended statistics; expression stats |
| Deep pagination | Lesson 37 | Keyset: `WHERE key > last ORDER BY key LIMIT n`; unique sort key |
| Query tuning workflow | Lesson 37 | find (pg_stat_statements) → reproduce → plan → classify → change one thing → measure buffers → record |
| Safe multi-statement change | Lesson 38 | `BEGIN` … `COMMIT`; savepoint around retryable parts; handle errors at `COMMIT`; side effects after commit |
| Idempotent write with outbox | Lesson 39 | Client key (`ON CONFLICT DO NOTHING`) + event row in the same transaction; at-least-once publish; idempotent consumers |
| Retry on serialization failure | Lesson 40 | Whole transaction from `BEGIN`; bounded attempts; backoff with jitter; side effects only after commit |
| Inspect row versions | Lesson 41 | `pageinspect` header bits + `ctid` chain on a scratch table with autovacuum off |
| Avoid deadlocks | Lesson 42 | Consistent lock order (`ORDER BY id FOR UPDATE`); short transactions; retry 40P01 |
| Optimistic concurrency | Lesson 43 | Version column checked in `WHERE`; 0 rows ⇒ conflict; reload/merge or retry bounded |
| Measure WAL of a change | Lesson 44 | LSN before/after with `\gset`; `pg_wal_lsn_diff`; repeat and report the spread |
| Table health check | Lesson 45 | `pg_stat_user_tables` (dead tuples, HOT, last vacuum/analyze) + `pgstattuple` on small/non-prod + size growth |
| Catalog introspection | Lesson 46 | `pg_class`/`pg_attribute`/`pg_index`/`pg_constraint` + `pg_get_*def`; `ECHO_HIDDEN` to learn queries; never write catalogs |
| Partitioned retention | Lesson 47 | Range-partition by time; key includes partition column; pre-create partitions; `DETACH` + `DROP` old ones; watch the default partition |
| ORMs, query builders and N+1 | Lesson 57 | count statements; index foreign keys; aggregate before joining; `tx` handle everywhere; chunk or `unnest` bulk writes |
| Idempotency, migration safety, testing | Lesson 58 | guards + drift checks; resumable backfills; idempotency keys; know what each test isolation hides; RLS per-transaction claims |
| Engine differences (MySQL, SQLite) | Lesson 59 | strict modes and pragmas; table-level FKs; explicit NULL order and case; test on the production engine |
| Engine differences (SQL Server, Oracle) | Lesson 60 | audit empty strings and NULL order; test concurrency and DDL behavior on the target; label what was run |
| Hierarchies, islands, dedup, Top-N | Lesson 61 |
| Sessions, time zones, as-of joins, counters, state-dependent series | Lesson 62 |
| Cohorts, retention, funnels | Lesson 63 |
| Inventory, money rounding, bitemporal history, reconciliation | Lesson 64 |
| Full relational design: requirements, ER, constraints, functions, concurrency, security, migration, tests | Lesson 65 |
| Multi-tenant isolation, quotas, pooled contexts, tenant-aware migrations | Lesson 66 |
| Double-entry ledger, idempotent transfers, ordered locking, reversals, audit checks | Lesson 67 |
| Partitioned events, loader with rejects, dirty-day rollups, window and funnel queries, partition operations | Lesson 68 |
| Transactional outbox, fan-out jobs, leased claims with `SKIP LOCKED`, per-aggregate order, retries and dead letters, effect markers, queue maintenance and audit | Lesson 69 |
| Room booking: exclusion constraint on a range, idempotency keys with a request hash and stored response, optimistic versions, keyset pages, per-room advisory lock, function-only API with tested timeouts, a migration runner, a restore drill and a mutation-tested audit | Lesson 70 |
| Node/TypeScript data access | Lesson 56 | parameters for values only; types are claims; one client per transaction; pool `'error'` listener; retry whole transaction |
| Analytical schema and tenancy | Lesson 55 | declared grain; star; type 2 with one current row; reconcile loads; tenant id in every key; RLS as backstop |
| Event delivery, event store, CDC | Lesson 54 | outbox + inbox; `(stream, version)` key; flag not id cursor; logical decoding with replica identity; slots monitored |
| Scaling a table or a read workload | Lesson 53 | partition by a prunable key with the key in the PK; `CHECK` before attach; one time zone; replicas for staleness-tolerant reads; shard only when one primary cannot take the writes |
| Zero-downtime migration | Lesson 52 | `lock_timeout` + retry; `NOT VALID` then `VALIDATE`; `CREATE INDEX CONCURRENTLY` in its own file; checksum-recorded versions; advisory xact lock; restore point first; `ANALYZE` after |
| Backup and recovery drill | Lesson 51 | Dump + globals; base backup + manifest + `pg_verifybackup`; archive monitored; restore point before risky work; restore with `archive_mode = off`; row-count checks; `ANALYZE` |
| Operations kit (config, pool, monitor) | Lesson 50 | `pg_settings.source` + `pg_file_settings` check; per-role settings applied at connect; transaction-local context; `pg_stat_activity` waits + `pg_stat_statements`; `log_lock_waits` |
| Safe dynamic SQL and definer functions | Lesson 49 | Parameters for values, `%I` + allow-list for identifiers, `%L` for literals; definer: least-privilege owner, `SET search_path = pg_catalog, pg_temp`, qualified names, `REVOKE EXECUTE ... FROM PUBLIC` |
| Least-privilege role design | Lesson 48 | NOLOGIN group roles hold grants; schema `USAGE`, sequences, functions; default privileges for the creator role; owner separate from runtime role |
| Relational division | Lesson 02 | "For all" via double negation or counting; check empty-divisor edge case |

## 7. Common traps (running list)

1. Treating a table as a set (it is a bag).
2. Assuming insertion order or contiguous ids.
3. Believing an FK gives you an index.
4. Using a coincidentally unique column (name) as a key.
5. Validating only in the application.
6. `NATURAL JOIN` on accidentally shared column names (`id`, `name`).
7. Treating `INNER JOIN` as `INTERSECT` / joins as Venn diagrams (fan-out).
8. Dropping `DISTINCT` or switching to `UNION ALL` "for speed" without proving uniqueness.
9. `= NULL`, `<> x` dropping NULL rows, `NOT IN` over a nullable column.
10. `count(col)` used as a row count; `CHECK` assumed to imply presence.
11. Encoding absence with sentinels (`''`, `0`, `9999-12-31`).
12. `UPDATE`/`DELETE` without `WHERE`; positional `INSERT` without a column list.
13. Double quotes for strings; quoted mixed-case identifiers; reserved words as names.
14. Treating `ALTER COLUMN TYPE`/`TRUNCATE`/`DROP` as cheap; forgetting lock queues behind long transactions.
15. `max(id)+1` for key generation.
16. Using a select alias in `WHERE`/`HAVING`; assuming top-to-bottom execution.
17. Relying on `AND` order to guard division; `CASE x WHEN NULL`.
18. Mixed types in `COALESCE`/`CASE`; integer division surprises; `SELECT *` in application code.
19. Missing comma turning a column into an alias; `LIMIT` without a deterministic `ORDER BY`.
20. Passing user input as a sort column/identifier into SQL text.
21. `float` for money; `=` on computed floats; unstated rounding policy.
22. `integer` ids on growing tables; `char(n)`/`varchar(255)` folklore.
23. Assuming `UNIQUE(email)` is case-/normalization-insensitive; assuming sort order is portable across collations.
24. Nullable booleans; sentinel values instead of NULL.
25. `timestamp` (no zone) for instants; `DEFAULT 'now'`; assuming `now()` advances.
26. `BETWEEN` on timestamps; `ts::date = ...` predicates; unstated zone when grouping by day.
27. Treating `AT TIME ZONE` as tz→tz; assuming a day is 24 hours or a month 30 days (outside interval comparison).
28. Ambiguous date strings; trusting driver date mapping without checking.
29. `json` instead of `jsonb`; `->>` compared as text; confusing JSON null with SQL NULL; core facts in a JSON blob.
30. UUIDs as text or random v4 PKs without measuring; treating unguessable ids as security.
31. Arrays used as relationships; expecting to drop/reorder enum values.
32. Cross-type comparisons that cast the indexed column; relying on `unknown` literal behavior.
33. Mixed `AND`/`OR` without parentheses; `NOT IN`/`<> ALL` with NULLs; `BETWEEN` for timestamps.
34. Function/cast/arithmetic on the indexed column in `WHERE`; leading-wildcard `LIKE` expecting an index.
35. Unescaped user text in `LIKE`; giant `IN` lists; static `(col = $1 OR $1 IS NULL)` queries.
36. Assuming an added index will be used, or that your plan equals production's.
37. `LIMIT` without `ORDER BY`; `ORDER BY` without a unique last key; relying on a subquery's `ORDER BY`.
38. Nullable sort key with default NULL placement; ordinal `ORDER BY 3` in app code; alias used inside an `ORDER BY` expression.
39. Deep `OFFSET` pages; offset paging over changing data; cursor missing a key, using floats, or truncating timestamp precision.
40. Interpolating `sort`/`dir`/`limit`/`offset` into SQL; unbounded page size.
41. Non-grouped column in the select list; aggregate in `WHERE`; select alias in `HAVING`; nested aggregates.
42. Summing a parent-level measure after a join to children; `count(*)` over an outer join; outer-join filters in `WHERE`.
43. `sum(DISTINCT measure)`; `sum(a)/count(*)` with integer types; float money; average of averages.
44. Assuming `sum` of nothing is 0, `count(col)` = `count(*)`, `count(*)` is O(1), or that groups come out ordered.
45. Plausible-looking zeros from wrong anti-join aggregates (validate with `NOT EXISTS`).
46. `count(CASE ... ELSE 0 END)`; `FILTER` without `WHERE`; integer percentages; unprotected denominators.
47. `coalesce(col,'ALL')` to label subtotals; `CUBE` over many keys; re-summing averages/distinct counts from a rollup.
48. `avg` presented as median; `stddev` assumed population; float artifacts from `percentile_cont`.
49. Publishing subtotals and small cells together (differencing).
50. Forgotten join condition / `NATURAL JOIN` / comma join cross products; `SELECT *` on an unsized join.
51. Summing a parent measure after joining children; `DISTINCT` to hide duplicates; joining on a non-key.
52. Expecting NULL keys to match; self joins without an ordering condition; overlapping or inclusive (`BETWEEN`) range tables.
53. Optional-side filter in `WHERE` after `LEFT JOIN`; inner join after a left join to its optional table; `count(*)` after `LEFT JOIN`.
54. `NOT IN (subquery)` with nullable column; anti-join marker that can be NULL in a real match; `NOT IN` plans that fall back to `SubPlan`.
55. `FULL JOIN` with non-equality condition; `DISTINCT` + inner join emulating a semi join.
56. Assuming FK columns are indexed; reading only the top plan node; ignoring `loops`; trusting plan shape instead of measurements.
57. Global `enable_*` changes or tiny/huge `work_mem` to "fix" a plan; casts on both join sides that block indexes.
58. `EXPLAIN ANALYZE` on DML without `ROLLBACK`.
59. Scalar subquery that can return several rows; `LIMIT 1` without `ORDER BY`; scalar subquery returning NULL where a value was assumed.
60. Unqualified column inside a subquery; `> ALL` on a possibly empty set; NULL elements in `ANY`/`ALL` sets.
61. Correlated aggregate in the select list over big tables without an index; `UPDATE … SET x = (subquery)` clobbering unmatched rows.
62. `MATERIALIZED` added "for performance" (outer filter applied after all rows are produced); believing a CTE is always a fence (PG 12+) or always inlined (not when referenced twice, volatile or DML).
63. Expecting later parts of a statement to see a data-modifying CTE's writes (same snapshot); forgetting that an unreferenced DML CTE still runs; DML CTE inside a subquery (error).
64. Accidental CTE name shadowing a table; forward references; relying on `random()`/volatile behavior through CTE references.
65. Recursion without a guard on possibly cyclic data; `UNION` believed to stop a cycle that carries a counter or path; anchor with a narrow type.
66. Aggregate/self-join/outer join in the recursive term; unindexed parent pointer in the recursive join; path enumeration on large graphs.
67. Correlation without `LATERAL`; `LIMIT` outside the join instead of inside the lateral; inner lateral silently dropping groups; `LEFT JOIN LATERAL` without `ON true`.
68. Window function in `WHERE`; `rank() = 1` when exactly one row is required; `row_number` without a tiebreaker; NULLs ranked first under `DESC`.
69. `last_value`/`sum() OVER (ORDER BY …)` under the default frame (current row; peers share running totals); expecting window `ORDER BY` to order the output.
70. Many distinct window specs (extra sorts); filtering outside the subquery when the intended meaning was inside (or the reverse); `DISTINCT` inside window aggregates.
71. `ROWS` used for a "N-day" window with missing days; integer offset on a date `RANGE`; `RANGE` offset with text or multi-column `ORDER BY`.
72. Treating partial edge windows as complete; centered/`FOLLOWING` frames leaking the future; `w EXCLUDE …` on a named window.
73. Expecting a frame to change `rank/row_number/lag/lead`; running totals under the default frame with tied keys.
74. Islands with `row_number` on repeatable keys; sessions without a tiebreaker or with an unexamined threshold; `lag` for month-over-month on a series with missing months.
75. `percentile_cont … OVER` and `count(DISTINCT …) OVER` (not supported); `ntile` treated as a value-based percentile; Pareto with a non-unique order.
76. M:N modelled as a list column or a single FK; a globally `UNIQUE` column that is only unique per parent; mandatory relationship left nullable (or optional forced `NOT NULL`).
77. Assuming the database enforces minimum children or cross-row sums; missing same-parent composite FK; unindexed FK columns on big child tables.
78. Treating data patterns as business rules; storing derived aggregates without an owner; undocumented unenforced rules.
79. `CHECK` used as `NOT NULL`; `UNIQUE (user_id, deleted_at)` as "one live row"; composite FK with nullable columns under `MATCH SIMPLE`.
80. `ON DELETE CASCADE` on shared references; `SET NULL` on a `NOT NULL` column; `SET DEFAULT` without a valid default parent.
81. Assuming FKs create an index; deferring a unique *index*; `GENERATED BY DEFAULT` with explicit ids; uuid keys chosen without a reason.
82. `updated_at DEFAULT now()` as change tracking; assuming row triggers audit `TRUNCATE`; trusting `current_user` behind a pool; treating an audit table as tamper-proof.
83. Soft delete with a global `UNIQUE`; forgetting the live filter; `is_deleted` boolean; soft delete as privacy erasure.
84. Closed-closed periods; overlap allowed by key design; assuming `EXCLUDE` prevents gaps; single-column FK in shared-table tenancy.
85. Volatile default or type change on a huge table without testing for rewrite; `CREATE INDEX CONCURRENTLY` inside a transaction; one giant backfill `UPDATE`.
86. Declaring an FD because the data shows no violation; treating a snapshot (`unit_price`) as an FD.
87. Decomposing on a non-key join column (spurious tuples); checking losslessness only with row counts on lucky data.
88. Forcing BCNF without checking which FD becomes unenforceable; normalized tables without PK/FK constraints; `DISTINCT` as a cure for redundancy; comma lists in cells.
89. Independent multi-valued facts in one table; splitting a genuine ternary fact into binaries without the cyclic rule; verifying a decomposition only by row counts.
90. Denormalized column with no owner/reconciliation; trigger missing UPDATE/key-move cases; assuming triggers survive `TRUNCATE` or `DISABLE TRIGGER`; hot-row counters.
91. Flat table "because joins are slow" without measuring; denormalizing a snapshot as if derived.
92. Expecting a view to be faster or `SELECT *` in a view to stay live; replacing a view with reordered/renamed/retyped columns; dropping objects views depend on.
93. Updatable view without `CHECK OPTION`; updating aggregate views; treating a view as a security boundary.
94. Assuming a matview refreshes itself; plain `REFRESH` on a hot matview; `CONCURRENTLY` without a unique index or on an unpopulated view; no age indicator or refresh monitoring.
95. Expecting gapless or time-ordered sequence values; `BY DEFAULT` identity with explicit ids and no `setval` repair; ignoring `int` identity exhaustion.
96. Unlogged table as the only copy of data; permanent FK to unlogged; assuming unlogged tables exist on replicas.
97. Temp table shadowing a permanent name; unqualified names in privileged code; `GRANT … ON ALL TABLES` assumed to cover future tables; open `CREATE` on shared schemas.
98. Generated column with a non-immutable expression or reference to another generated column; expecting VIRTUAL before PG 18.
99. Mislabelling a function IMMUTABLE/STABLE; VOLATILE function in a hot predicate; PL/pgSQL where a SQL function would inline.
100. COMMIT in functions or in procedures called inside BEGIN; relying on partial progress of failed procedures; exception blocks in tight loops without thought.
101. SECURITY DEFINER without fixed search_path/REVOKE PUBLIC; dynamic SQL by concatenation.
102. Depending on trigger order by accident; self-recursive triggers; row triggers on bulk operations; assuming constraint triggers close concurrency races; rules with volatile expressions.
103. Judging an index by a tiny table; expecting an index to help a large fraction of rows; casts/arithmetic on the indexed column; forcing `enable_*` settings in production; assuming index-only scans never touch the heap.
104. Range column first in a composite; expecting a second-column-only predicate to use the index well; expression mismatch (`upper` vs `lower`); casts on `timestamptz` in index expressions; `INCLUDE` bloat; `ON CONFLICT` without the partial predicate; assuming a plain index serves prefix `LIKE`.
105. Expecting a B-tree to serve containment/overlap; `= ANY(array)` instead of `@>`; `jsonb_path_ops` with `?`; trigram patterns under 3 characters; BRIN on uncorrelated or backfilled data; unique hash indexes; mismatched text-search configurations; ignoring trigram/GIN index size.
106. Indexing low-selectivity columns; dropping indexes from a short statistics window or one replica; assuming `VACUUM` shrinks files; frequent updates of indexed columns; ignoring `fillfactor`/HOT; leaving invalid indexes; adding indexes to write-heavy tables without measuring WAL; skipping `ANALYZE` after bulk loads.
107. Treating stage errors as data errors; string-built SQL instead of parameters; leaving `debug_print_*` on (logs literals); `OFFSET 0` as a blind fix; forcing `join_collapse_limit = 1` globally; assuming `LIMIT` is always cheap; expecting `EXPLAIN` on utility statements.
108. `EXPLAIN ANALYZE` on DML outside a rolled-back transaction; reading `actual rows` without multiplying by `loops`; treating cost as milliseconds; comparing costs across different queries; raising `work_mem` globally to fix one sort; tuning `random_page_cost` without evidence.
109. Treating statistics as exact; forgetting `ANALYZE` after bulk loads/restores/temp tables; ignoring correlated columns; trusting `dependencies` for contradictory values; raising the statistics target globally; assuming `pg_stat_reset()` clears planner statistics; ignoring that statistics expose real values.
110. Testing only with literals while the app uses prepared statements; forcing `plan_cache_mode` server-wide; `OFFSET` for deep paging; `NOT IN` with nullable subqueries; `auto_explain` at threshold 0 in production; assuming `pg_stat_statements` is on; logs containing literals.
111. Continuing after an error in a transaction block; scripts without `ON_ERROR_STOP`; a savepoint per row in bulk loads; external side effects before `COMMIT`; wrapping non-transactional commands in `BEGIN`; assuming `COMMIT` cannot fail; leaving sessions `idle in transaction`; forgetting sequences are not rolled back.
112. Transactions left open across user waits or network calls; no idle-in-transaction timeout; retrying only the failed statement; server-generated idempotency keys; assuming `ON CONFLICT DO NOTHING` means the payload matches; one giant transaction for bulk deletes; a savepoint or exception block per row on huge loops; treating the outbox as exactly-once.
113. Read-modify-write in the application at read committed; assuming repeatable read stops write skew; serializable without retries; retrying only the last statement; mixing isolation levels on one invariant; expecting dirty reads or `READ UNCOMMITTED` to behave differently in PostgreSQL.
114. Storing `ctid` or using `xmin`/`xmax` as business data; assuming a repeatable-read snapshot starts at `BEGIN`; expecting `VACUUM` to shrink files; treating `count(*)` as free; assuming a `SELECT` never writes; reading `pageinspect` on production without privileges control.
115. DDL without `lock_timeout` on busy tables; opposite lock order in two code paths; `SKIP LOCKED` for reports; locking reads left open across user waits; treating a "not blocked" probe as proof without confirming the holder; `LOCK TABLE ... ACCESS EXCLUSIVE` as a safety habit.
116. Ignoring the row count of an optimistic or guarded update; read-then-write in the application; indexing version or counter columns (loses HOT); `FOR UPDATE` on whole result sets; using `xmin` as an ETag; mixing writers that skip the version check; pessimistic locks held across user think time.
117. Believing commit writes data pages; `fsync = off` on real data; deleting files in `pg_wal`; `kill -9` on a production postmaster; reading `shared read` as proof of disk I/O; sizing `shared_buffers` by folklore; treating `pg_buffercache` as what is on disk.
118. `VACUUM FULL` as routine maintenance; disabling autovacuum; default autovacuum thresholds on huge hot tables; `SELECT *` on tables with TOASTed columns; expecting `VACUUM` to give disk back; no `ANALYZE` after bulk loads; fillfactor chosen without measuring; running `pgstattuple` on a big production table.
119. Writing to catalogs; extensions in schemas off the `search_path`; `ALTER EXTENSION ... DROP`; trusting `jsonb_set` without checking the result; `NOT IN` with nullable lists; `to_tsquery` on raw user input; unnamed text-search configurations; putting constrained or frequently filtered fields only in JSONB; `ts_headline` on whole result sets; unescaped headline output in HTML.
120. Partitioning without a key-based filter; expecting a primary key on `id` alone; wrapping the partition key in functions; unmonitored default partitions; treating inheritance as partitioning; `NOTIFY` as a durable queue; session-level advisory locks behind a pooler; huge global `work_mem`; changing a `postmaster` setting and expecting no restart.
121. Granting on tables but not on the schema; expecting `ALTER DEFAULT PRIVILEGES` to cover existing tables; `SELECT *` for a role with column privileges; running the application as the table owner (RLS skipped); trusting a client-settable setting as identity; views over RLS tables owned by a superuser; forgetting that new functions are executable by `PUBLIC`; assuming a revoke removes access that arrives through a group.
122. Concatenating or `%s`-formatting user input into SQL (including inside functions); `USING` on a string that already contains user SQL; a `SECURITY DEFINER` function without `SET search_path` or with `pg_temp` unlisted; leaving `EXECUTE` with `PUBLIC`; `sslmode=require` treated as verified; passing encryption keys as SQL literals; `current_user` in a definer-written audit row; assuming a trigger audit sees `TRUNCATE`, rollbacks or superuser bypass.
123. Editing config without checking `pg_file_settings`; leaving out units; expecting `ALTER ROLE ... SET` to reach open sessions; raising `max_connections` instead of pooling; session-level `SET`, advisory locks, `LISTEN` or temp tables through a transaction-mode pool; trusting `RESET ALL` to clear the role; reading cumulative counters once; granting `pg_read_all_stats` casually; logging every statement.
124. Treating a replica as a backup; never restoring a backup; PITR without a target; restoring a base backup with archiving still on into the production archive; ignoring `archive_command` failures; abandoned replication slots; judging a restored database before `ANALYZE`; logical replication without replica identity or without coordinating DDL; letting two primaries accept writes.
125. DDL without `lock_timeout` on a busy table; a volatile default or type change on a big table without knowing it rewrites; plain `CREATE INDEX` on a hot table; `SET NOT NULL` without a validated `CHECK`; `CONCURRENTLY` inside a transaction or a multi-statement migration (and leaving the invalid index); editing an applied migration; a session advisory lock on a throwaway connection; waiting for an `int` identity to run out; cancelling an idle-in-transaction session; trusting `pg_upgrade` to carry statistics.
126. A primary key without the partition key; a foreign key to a partitioned table's `id` alone; month bounds created in one time zone and queried from another; filtering the key through a function; a default partition with frequent `ATTACH`; `ATTACH` without a prior `CHECK`; assuming global uniqueness, foreign keys or atomic commit across shards; updating a shard key through the router; DDL on the router only; reading your own write from a replica; `remote_apply` with no plan for a missing standby; treating `read-write` as "primary".
127. Publishing inside a transaction; an outbox relay with an id cursor; a consumer without deduplication; an event table that can be updated; a projection that double counts on replay; CDC of a key-less table with default replica identity; a slot with no consumer and no cap; a prepared transaction with no coordinator.
128. Summing an order-level measure after joining to item rows; a fact table with no declared grain; counting dimension rows instead of business keys; loading a warehouse without reconciling; a simple foreign key between tenant tables; an RLS policy that errors when the setting is missing; a tenant setting kept across pooled requests; a `public` table with a tenant table's name under schema-per-tenant.
129. Concatenating input into SQL; a parameter used as an identifier or sort column; an array in `IN ($1)`; typing a bigint as `number`; `BEGIN`/`COMMIT` through `pool.query`; a client released inside a transaction or never released; no `'error'` listener on the pool; carrying on after a failed statement without a savepoint; retrying one statement instead of the transaction; forgetting `await`.
130. Looping over rows with one query each; a relational query on an unindexed foreign key; `sql.raw` with user input; a write through the outer handle inside a transaction; one giant multi-row insert; deep `OFFSET`.
131. `IF NOT EXISTS` as proof of correctness; non-resumable delta backfills; `DO NOTHING` ignored; retrying without a key; rollback-only tests for deferred constraints; RLS not enabled, views over RLS tables, session-level claims on pooled connections.
132. Running MySQL with `sql_mode=''`; inline `REFERENCES` in MySQL; SQLite without `foreign_keys=ON` or `STRICT`; `||` for concatenation in MySQL; assuming case-sensitive uniqueness; testing on SQLite for a PostgreSQL service; assuming DDL rolls back in MySQL.
133. Treating `''` as a value on Oracle; assuming `||`/`+`/NULL concatenation is the same everywhere; trusting documented behavior as tested; assuming DDL rolls back on Oracle; ignoring `READ_COMMITTED_SNAPSHOT` in a port; converter output without target tests.
134. Assuming a foreign key on `parent_id` prevents cycles, or deduplicating on the raw (unnormalized) value.
135. Reporting by date without stating the time zone, comparing a partial period with a full one, or assuming a day is 24 hours.
136. Zero-filling unobserved cohort cells, counting funnel steps as distinct users regardless of order, or plotting a partial period as churn.
137. Updating stock with read-then-write, rounding each part of a split independently, deleting a wrong history row, or trusting equal sums as proof two systems agree.
138. Believing a passing test suite without breaking the system once, trusting a session variable in RLS, indexing for one light customer, or running an experiment whose fixture silently failed.
139. Trusting RLS on a session setting against a compromised role, leaving a session-level tenant setting on a pooled connection, running a migration as a `FORCE`d owner and ignoring `UPDATE 0`, or counting a quota without locking.
140. Leaving a constraint-trigger function without a pinned `search_path` (fails at commit for other sessions).
141. Marking work with `ON CONFLICT DO NOTHING` when a worker may claim the row concurrently (the mark is lost).
142. Ordering a queue's candidate query by a column the index does not lead with (the cost grows with the table, not the queue).
143. Concluding an index is useless because dropping it changed nothing, when another index stood in for it.
144. Treating a lease expiry as a failure of the worker: the acknowledgement of an expired claim must be refused (`expired`) and the old token fenced (`stale`).
145. Acknowledging a job and applying its effect in different transactions (a crash between them loses or repeats the effect).
146. Letting a relay publish a later event of an aggregate before an earlier one (jobs created out of order).
147. Adding a state to a `CHECK` without changing the rules that list states (a paused job let its successors overtake it).
148. Reading a sequence counter without locking its row (the race is invisible to a single session).
149. A verification that joins to rows that retention deletes (20,000 false differences after a purge).
150. Assuming `VACUUM` returns the space of a purged queue table to the operating system.
151. Writing "check for an overlap, then insert" in a function instead of an exclusion constraint (1,828 overlapping pairs, no error).
152. Checking an idempotency key and then acting on it (15 of 16 concurrent sessions failed; the suite saw nothing).
153. Trusting a role-level timeout against a client that can reset it (`SET statement_timeout = 0`).
154. Restoring without the extension that the constraint needs: the restore reports one error, goes on, and the constraint is gone.
155. Taking per-room locks in the order of the calls in a multi-room transaction (lock-order deadlocks on the advisory lock).

## 8. Connections map

- Lesson 01 (relations, keys) → Lesson 02 (operators on relations; SQL clauses as algebra) → Lesson 03 (NULL breaks two-valued logic).
- FK without index (Lesson 01) → measured in indexing (Module 12) and `EXPLAIN` (Module 13).
- `ctid` and new row versions (Lesson 01) → MVCC and vacuum (Modules 15–16).
- Declarative querying (Lesson 01) → planner and cost model (Module 13).
- Operators and equivalence rules (Lesson 02) → `EXPLAIN` plan trees, join ordering and selection pushdown (Module 13); join algorithms (Lesson 15); outer-join limits on rewrites (Lesson 14).
- Division and quantifiers (Lesson 02) → real "for all" problems (Module 22); recursion (Lesson 18) covers what algebra cannot (transitive closure).
- "WHERE keeps only TRUE" (Lesson 02 seam) → UNKNOWN and 3-valued logic (Lesson 03) → outer-join NULLs and `LEFT JOIN` + `WHERE` (Lesson 14), `COALESCE`/`NULLIF`/`CASE` (Lesson 05), RLS fail-closed on NULL (Module 17).
- Logical order (Lesson 05) → `GROUP BY`/`HAVING` (Module 5), filter placement across joins (Module 6), window step (Module 8), plans and `EXPLAIN` (Module 13).
- Casts and strict typing (Lesson 05) → type system and coercion (Module 3, Lesson 08); sargable predicates (Module 12).
- DDL/DML (Lesson 04) → transactions and savepoints (Module 14), lock modes behind `ACCESS EXCLUSIVE` (Module 15), migration strategies (Modules 18, 20), roles/`GRANT` (Module 17), `COPY`/bulk load (Module 20).
- `INSERT ... SELECT`, `UPDATE ... FROM`, `DELETE ... USING` are Lesson 02's joins used for writes.
- NULL-aware indexes: `IS NULL` support and partial `WHERE col IS NOT NULL` indexes (Module 12); unique-with-NULL portability (Module 21).
- Keys and FKs (Lesson 01) → anomalies and normal forms (Module 10) explain *why* these key choices matter.

## 9. Retrieval prompts (answer from memory, then check)

1. Name three ways a SQL table differs from a mathematical relation.
2. Difference between superkey, candidate key, primary key?
3. Why can't the application alone guarantee referential integrity?
4. What does PostgreSQL not create when you declare a foreign key?
5. What does "physical data independence" let you change without touching queries?
6. Which six operators are primitive in relational algebra, and how is intersection derived?
7. `UNION` vs `UNION ALL` vs `INTERSECT ALL`: results when a row appears 2× on the left and 3× on the right?
8. Why does `INNER JOIN` differ from `INTERSECT`?
9. Express "customers who bought every product in category X" as a quantifier statement.
10. Evaluate `NULL AND FALSE`, `NULL OR TRUE`, `2 NOT IN (1, NULL)`.
11. Why does `CHECK (x > 0)` accept NULL but `WHERE x > 0` drop it?
12. `count(*)` vs `count(col)` vs `count(DISTINCT col)`?
13. Give two fixes for a `NOT IN` that suddenly returns nothing.
14. Why does `SELECT * FROM "Employees"` fail while `SELECT * FROM Employees` works?
15. Three differences between `DELETE FROM t` and `TRUNCATE t`.
16. What happens to the rest of a transaction after one statement errors?
17. Why is `RETURNING` safer than `SELECT max(id)`?
18. State the logical order of SELECT clauses; why can't `WHERE` use an alias but `ORDER BY` can?
19. Why isn't `WHERE x <> 0 AND 10 / x > 1` guaranteed safe? Two correct fixes.
20. What does `CASE` return with no matching branch and no `ELSE`?
21. Which error class comes from the parser, the analyzer, and the executor?
22. Why is `float8` wrong for money, and what are the two sound alternatives?
23. `varchar(n)` vs `text` vs `char(n)` in PostgreSQL: performance and semantics?
24. How can a collation change break an existing index?
25. Why is `UNIQUE(email)` not enough to prevent duplicate accounts?
26. `timestamp` vs `timestamptz`; what does `timestamptz` actually store?
27. What type does `AT TIME ZONE` return for each input type?
28. Why does `BETWEEN` break timestamp periods, and what is the correct pattern?
29. `now()` vs `clock_timestamp()`; what is wrong with `DEFAULT 'now'`?
30. How do you store "every Tuesday 10:00 in Madrid"?
31. `json` vs `jsonb`: three differences; why does `data->>'n' > 5` fail?
32. Enum vs `text`+`CHECK` vs lookup table?
33. What are the three cast levels, and what happens with `SELECT '1' + '2'`?
34. Why can comparing a `numeric` column with a `float8` parameter skip the index?
35. Name four non-sargable predicate shapes and the rewrite for each.
36. Why can a `status = 'paid'` query ignore an index on `status` while `status = 'pending'` uses it?
37. Which index serves `LIKE 'abc%'` vs `LIKE '%abc%'`?
38. How do you build optional filters safely?
39. What order does a table return rows in without `ORDER BY`? Why add the primary key to `ORDER BY ... LIMIT`?
40. Where do NULLs sort in PG? What must an index declare to supply `ORDER BY x DESC NULLS LAST`?
41. Why does `OFFSET 100000 LIMIT 5` cost far more than `LIMIT 5`, and how does a keyset predicate avoid it?
42. Write the keyset predicate for `ORDER BY created_at DESC, id DESC`; what changes for mixed directions or a nullable key?
43. A bare `id` and `id + 0` in `ORDER BY` after `SELECT id * -1 AS id`: which column does each use?
44. List the cursor rules (keys, types, filters, trust).
45. What do `count(*)`, `count(x)`, `sum(x)`, `avg(x)` return on an empty input, with and without `GROUP BY`?
46. Why does `SELECT a, b, count(*) ... GROUP BY a` fail, and which three fixes exist? When is grouping by a primary key enough?
47. `WHERE` vs `HAVING`: when does each run, and why can't `HAVING` use a select alias?
48. How does a join inflate a sum, and what are two defenses?
49. Count customers with no orders correctly, and name the two classic wrong versions.
50. Why is `count(*)` not instant in PG, and what are the usual substitutes?
51. Write three equivalent conditional counts; which one breaks with `ELSE 0` and why?
52. `ROLLUP (a,b)` vs `CUBE (a,b)` vs `GROUPING SETS`: list the sets; how many for `CUBE` on 5 keys?
53. How do you distinguish a subtotal NULL from a data NULL? What does `grouping(a,b) = 2` mean?
54. How do you compute a median in PG, and what type does it return?
55. `stddev` on one row: samp vs pop? Why can a ROLLUP of averages not be re-summed?
56. How can subtotals defeat small-cell suppression?
57. How many rows does an inner join return when the key repeats 2× on one side and 3× on the other?
58. Why does summing `o.total` after joining `order_items` inflate the result? Give three fixes.
59. What do NULL join keys do in `=`, `USING`, `NATURAL JOIN` and `IS NOT DISTINCT FROM`?
60. Why is `NATURAL JOIN` dangerous? What can a missing join condition cost?
61. How do you list each unordered pair once in a self join?
62. What goes wrong with overlapping or inclusive range tables in a join?
63. Why does a `WHERE` on the optional side of a `LEFT JOIN` change its meaning, and where does the filter belong?
64. List four ways to write an anti join; which are NULL-safe and why?
65. Why does a single NULL in the subquery make `NOT IN` return nothing? What does `NOT IN` an empty set return?
66. What plan nodes did `NOT EXISTS` vs `NOT IN` produce, and what happens to `NOT IN` when `work_mem` is small?
67. How do you classify two sets with `FULL JOIN`, and how do you prove the counts?
68. Compare nested loop, hash and merge joins: conditions handled, requirements, signature in a plan.
69. What do `loops`, `Rows Removed by Join Filter`, `Batches` and `Memoize Hits/Misses` tell you?
70. Does PG index FK columns? What did the index change in the lab (plans, cost)?
71. Why are `enable_nestloop = off` and friends diagnostics, not fixes? What would you fix instead?
72. Why is the plan shape not a speed measurement, and what would you measure?
73. What happens when a scalar subquery returns 0 rows? 2 rows? 2 columns?
74. Correlated vs non-correlated: how does each appear in a plan (`InitPlan`, `SubPlan`, semi join)?
75. Give the truth values of `5 > ALL (empty)`, `5 = ANY (empty)`, `3 > ALL (ARRAY[1,NULL])`, `0 > ALL (ARRAY[1,NULL])`.
76. `> ALL (SELECT …)` vs `> (SELECT max …)`: when do they differ?
77. How do you rewrite a correlated aggregate, and when is the correlated form fine?
78. How can an unqualified column in a subquery produce a wrong result silently?
79. Why does `UPDATE … SET c = (SELECT …)` null unmatched rows? What are two safe alternatives?
80. When is a CTE inlined and when materialized on PG 12+? How did it work before 12?
81. What does `Rows Removed by Filter` on a `CTE Scan` tell you, and what are two ways to fix it?
82. Why can a twice-referenced CTE be faster or slower than `NOT MATERIALIZED`? What do you measure?
83. State the four rules of data-modifying CTEs (runs once, snapshot, `RETURNING`, top level).
84. Why does `WITH ins AS (INSERT …) SELECT count(*) FROM t` not count the new row?
85. When would you choose a temp table over a CTE?
86. What happens to the identity counter on `INSERT … ON CONFLICT DO NOTHING`?
87. Why can a CTE shadowing a table name be dangerous, and how do you avoid it?
88. Describe how a recursive CTE executes and what `loops` on `WorkTable Scan` means.
89. Name four ways to stop a recursion on cyclic data; why does `UNION` fail with a `hops` column?
90. Which constructs are forbidden in a recursive term?
91. What does `CYCLE n SET is_cycle USING path` add, and what happens to the closing row?
92. Write top-N per group with `LATERAL`; which index makes it cheap?
93. `CROSS JOIN LATERAL` vs `LEFT JOIN LATERAL … ON true`: when do they differ?
94. When are functions in `FROM` lateral without the keyword?
95. How does a window function differ from `GROUP BY`, and where does it sit in the logical order?
96. `rank`, `dense_rank`, `row_number`: output for values 5,5,7,9.
97. Why does `last_value` return the current row, and how do you fix it?
98. Why do tied rows share a running total with `sum() OVER (ORDER BY x)`?
99. How do you filter on a window result? Which filters can move below the window?
100. Why can two windows with different `ORDER BY` cost two sorts? What does `Run Condition` save?
101. Top-N per group: window vs `LATERAL`: when does each win?
102. `ROWS` vs `RANGE` vs `GROUPS`: results for a tied value with 1 PRECEDING?
103. What is the default frame, and what does it do to `last_value` and running totals?
104. How do you write a 7-calendar-day trailing average on a date column when days are missing?
105. Which window functions ignore the frame? Which use it?
106. What do `EXCLUDE CURRENT ROW`, `GROUP` and `TIES` remove?
107. What do `sum`, `avg` and `count` return over an empty frame?
108. Why can a moving average mislead at the start of a series?
109. Explain the `key − dense_rank()` island trick and why `row_number` fails with duplicates.
110. How do you sessionize events, and how do you validate the result?
111. Why can't a median be a window function, and what are two alternatives?
112. How do you carry the last non-NULL value forward without `IGNORE NULLS`?
113. How do you compute cumulative distinct counts, and how do you check them?
114. What goes wrong with `lag` for month-over-month when a month is missing?
115. Why does `ntile` put a tied value in two buckets?
116. Conceptual vs logical vs physical: one decision at each level?
117. Cardinality vs optionality; which combinations does PostgreSQL enforce declaratively?
118. How do you model M:N, and where do relationship attributes live?
119. How does a composite FK enforce "the line belongs to the shipment's own order"?
120. Which two shipment rules slipped through the lab schema, and why can't `CHECK` express them?
121. What can profiling tell you about cardinality, and what can it not?
122. Snapshot vs derived value: `unit_price` vs `orders.total`?
123. Why does a failed insert leave a gap in identity values?
124. Does `CHECK (x > 0)` reject NULL? Does `UNIQUE (a, b)` allow `(1, NULL)` twice?
125. `MATCH SIMPLE` vs `MATCH FULL` for composite foreign keys?
126. When do `NO ACTION` and `RESTRICT` differ?
127. Which referential action fits owned children, shared references, optional links?
128. How do you enforce uniqueness only among non-deleted rows?
129. How do you prevent overlapping bookings declaratively?
130. How do you add a constraint to a large live table in steps?
131. Why can a deferrable unique constraint swap two values in one UPDATE?
132. `now()` vs `clock_timestamp()`: which for `created_at`, which for event ordering?
133. Why does an audit trigger leave nothing for rolled-back changes, and what does it miss?
134. Soft delete: what breaks (uniqueness, FKs, queries) and how do you fix each?
135. Valid time vs transaction time vs bitemporal?
136. How do you stop overlapping periods, and how do you detect gaps?
137. How does a composite FK with `tenant_id` prevent cross-tenant references?
138. Which `ALTER TABLE` forms rewrite the table, and how can you check?
139. Describe expand/contract for splitting a column.
140. Define a functional dependency; can data prove one?
141. Compute the closure of a set and decide whether it is a key.
142. 1NF, 2NF, 3NF, BCNF: one sentence each; which FD violates which?
143. When is 3NF satisfied but BCNF not? Give the enrolment example.
144. What makes a decomposition lossless, and what goes wrong otherwise?
145. Name the three anomalies with an example each.
146. Why is `ems(emp, skill, lang)` in BCNF yet redundant? What is 4NF?
147. When does a ternary table decompose into three binaries (5NF)?
148. Why are `EXCEPT`/count checks not proofs of lossless decomposition?
149. What must a denormalized column have (owner, reconciliation, reason)?
150. Which failure modes does a maintenance trigger still leave open?
151. Why might a flat table be bigger and not faster than the normalized join?
152. Does a view store data or speed up a query? What does its plan show?
153. Why doesn't a view pick up a column added to its table later?
154. What does `CREATE OR REPLACE VIEW` allow and forbid?
155. When can a view be updated, and what does `WITH CHECK OPTION` do?
156. Plain vs `CONCURRENTLY` refresh: locks, requirements, trade-offs?
157. How do you tell users how stale a materialized view is?
158. `security_invoker` vs owner privileges for views?
159. Why are there gaps in identity values and what does `CACHE` change?
160. `GENERATED ALWAYS` vs `BY DEFAULT` vs `serial`: differences and the post-load repair?
161. What are the restrictions on generated columns in PostgreSQL 16?
162. Unlogged vs temp vs permanent tables: WAL, crash behaviour, replication?
163. How does `search_path` resolve names and where do new objects go?
164. How do you grant read access to a schema including future tables?
165. Function vs procedure: what can each do about transactions?
166. What do the volatility labels promise, and what breaks if you lie?
167. Why is an SQL function faster to plan than an equivalent PL/pgSQL one?
168. What does an EXCEPTION block do to the block's earlier writes?
169. In what order do triggers fire, and what do BEFORE/AFTER return values mean?
170. How do you enforce "at least one child row" and what races remain?
171. What are the SECURITY DEFINER risks and the three controls?
172. Why did the rule log a different `nextval` than the table?
173. Why did a bitmap scan touch fewer pages than a plain index scan for 6,000 scattered rows?
174. What does `Heap Fetches` tell you on an index-only scan?
175. Why did the planner ignore the index for `v < 60000` and for `v::text = '5'`?
176. How many pages does a lookup visit in a 3-level B-tree, and what grows the height?
177. Why was `(status, cust)` cheaper than `(cust, status)` for a range on `cust`?
178. What did `INCLUDE (total)` buy and cost?
179. Why was `timestamptz::date` rejected in an index expression, and what is the fix?
180. Why did `ON CONFLICT (lower(email))` fail with the partial unique index?
181. Why did `= ANY(tags)` ignore the GIN index while `@>` used it?
182. Which jsonb operators does `jsonb_path_ops` support compared with `jsonb_ops`?
183. Why did BRIN read 128 heap pages for 600 rows, and when is it ignored?
184. Why does `'simple'` not match `foxes` with `fox`?
185. Why did the same 6,000 rows cost 2,081 buffers in one column and 81 in another?
186. What makes an update HOT, and why did 0 of 200,000 qualify in the lab?
187. How much WAL did four indexes add, and what else scales with it?
188. Why can't you conclude "unused" from `idx_scan = 0` right after a reset?
189. What does a failed `CREATE INDEX CONCURRENTLY` leave behind?
190. Which stage raised `column "nope" does not exist`, and which raised `syntax error`?
191. How does a view show up in the parse tree versus the rewritten tree?
192. Why did `WHERE id = 5 AND id = 6` produce `One-Time Filter: false`?
193. Why did `ORDER BY total LIMIT 5` read 1,539 buffers but `LIMIT 5` only 1?
194. What do `custom_plans` and `generic_plans` count?
195. How do you reproduce the 3,539 cost of a seq scan on `orders` from the parameters?
196. Why is `EXPLAIN ANALYZE DELETE` dangerous and how do you make it safe?
197. What does `rows=81620 loops=2` mean for the total?
198. What do `external merge Disk: 8768kB` and `temp read/written` tell you?
199. Why was the estimate 9 rows against 1,000 actual for `a = 5 AND b = 5`?
200. How does the planner estimate a value outside the MCV list, and how was the formula verified?
201. Why can `n_distinct` differ between `ANALYZE` runs?
202. Which extended-statistics kind fixed the contradictory `a = 5 AND b = 6` case?
203. What does the planner assume for `col > $1`, `col = $1` and `BETWEEN $1 AND $2` without values?
204. When does a prepared statement switch from custom to generic plans?
205. Why can a query be fast in psql and slow from the application?
206. Why did keyset pagination read 7 buffers against 1,566 for `OFFSET`?
207. How does `pg_stat_statements` group queries, and what is needed to enable it?
208. When do `NOT IN` and `NOT EXISTS` differ?
209. What happens after an error inside a `BEGIN … COMMIT` block, and how do savepoints change that?
210. After `SAVEPOINT a; SAVEPOINT b; ROLLBACK TO a;`, why does `ROLLBACK TO b` fail?
211. Which DDL is transactional in PostgreSQL, and which commands cannot run in a block?
212. Where did the deferred foreign-key error appear, and what does that imply for applications?
213. What survived the `kill -9` test and why?
214. What happened to `n_dead_tup` while a `REPEATABLE READ` session was open, and after it ended?
215. Which SQLSTATE did `statement_timeout` and `lock_timeout` give, and what happens to the block?
216. Why must idempotency keys come from the client?
217. How does the outbox make an order and its event consistent, and what does `SKIP LOCKED` add?
218. Which errors are retried, and what is retried?
219. What did `READ UNCOMMITTED` return while another session had an uncommitted change?
220. What differed between the two reads at read committed versus repeatable read?
221. How did the lost update end at read committed, with an atomic update, and at repeatable read?
222. How many people were left on call at each level, and what error did serializable raise?
223. Why did `FOR UPDATE` return fewer rows than the plain `SELECT`?
224. What changed in the tuple headers after an `UPDATE` (`ctid`, `xmin`, `xmax`, `t_ctid`)?
225. What does a snapshot printed as `4294:4296:4294` mean?
226. What did the hint bit show before and after the first `SELECT`?
227. Why did the repeatable-read test with `pg_sleep` give the wrong conclusion?
228. What happened to heap fetches after the 500-row update, and what did `VACUUM` do to the pages?
229. Which table lock modes did `SELECT`, `UPDATE`, `FOR UPDATE`, `CREATE INDEX` and `ALTER TABLE` take?
230. Which row-lock modes coexist with `FOR KEY SHARE`, and which with `FOR SHARE`?
231. Which parent operations block a child insert, and which do not?
232. How do you find who blocks a waiting session?
233. What happened to a plain `SELECT` behind a waiting `ALTER TABLE`, and how do you protect production DDL?
234. What did the stale optimistic writer get back, and what should the application do?
235. Why did the unguarded check-then-act sell the last unit twice?
236. How much WAL did `FOR UPDATE` write compared with a plain read, and what does that imply?
237. What differed between the HOT and non-HOT 2,000-update tables?
238. What does "dead but not yet removable" in `VACUUM VERBOSE` point to?
239. Which background processes did `ps` show, and what is each for?
240. What did `hit` and `read` show before and after the restart?
241. What is in the WAL after `COMMIT` that is not yet in the data file, and why is that safe?
242. How many WAL bytes did the first and second update after a checkpoint write, and why?
243. What does a clean restart log that a `kill -9` restart does not?
244. Where do `lower` and `upper` point in a page, and how big was each tiny row?
245. What did fillfactor 70 buy and cost compared with 100?
246. Which of the four test columns went out of line, and what did a narrow versus a wide `SELECT` read?
247. Which delete let a plain `VACUUM` shrink the file, and which did not?
248. What is the autovacuum trigger formula and the default numbers?
249. What did `VACUUM (FREEZE)` change on a new table?
250. Which catalogs would you use to list a table's columns, indexes and constraints?
251. Why did the `hstore` operator fail when the extension was installed in schema `k`?
252. Name two cases where `jsonb_set` returned the document unchanged.
253. Which array and `NOT IN` expressions returned NULL, and what does array `=` do with NULLs?
254. How do `plainto_`, `phraseto_` and `websearch_to_tsquery` differ, and which never errors?
255. Which filters pruned partitions and which scanned all three?
256. Why must a primary key on a partitioned table include the partition key?
257. What did `ATTACH PARTITION` check, and what happened to a row whose key was updated across partitions?
258. How did session-level and transaction-level advisory locks differ after `COMMIT`?
259. Which three `NOTIFY` behaviours did you observe (rollback, duplicates, no listener)?
260. What did `work_mem` 1 MB versus 64 MB change in the sort node, and what does `pending_restart` mean?
261. Why did a `NOINHERIT` member get `permission denied for schema k`, and what changed after `SET ROLE k_group`?
262. Which statements failed for a role with `SELECT (id), UPDATE (secret)`, and why did an `UPDATE ... WHERE secret = 'a'` fail?
263. What is the difference between a policy's `USING` and `WITH CHECK`, and which one produced zero rows versus an error?
264. What happened to the owner's row count when `FORCE ROW LEVEL SECURITY` was set, and what about a superuser?
265. Why was a setting-based tenant policy unsafe for a role that could call `set_config`?
266. What did `security_invoker` change for a superuser-owned view, and why did a foreign key insert succeed on a hidden row?
267. Which three inputs broke `find_bad`, and which one was a legitimate name?
268. Why did `EXECUTE ... USING` not stop the stacked statement in `stack3`, and what did `\bind` refuse?
269. How did a blind `ORDER BY ... CASE` reveal a secret without returning it?
270. What ran as `postgres` in the `search_path` hijack, and what two changes made `lookup_safe` immune?
271. Why did `cnt_a` return 7 while `cnt_b` returned 3?
272. What did `require` versus `verify-full` observably do, and how can you check TLS per connection?
273. Where did the encryption key end up under `log_statement = 'all'`, and what does that say about column encryption?
274. Name three gaps of a trigger-based audit trail observed in the lab.
275. In which order do the settings layers apply, and what did `RESET` return to in the lab?
276. Why did one invalid line in an included file stop the whole file from applying, and which view warns you first?
277. Which two FATAL messages appeared when `max_connections` was exhausted, and what is different about them?
278. What leaked between two clients on one connection, and which command cleared it?
279. Which state is safe through a transaction-mode pool?
280. What did `Lock/transactionid` in `pg_stat_activity` mean, and how do you find the blocker?
281. What does `pg_stat_statements` need before it works, and what did it do to five calls with different ids?
282. What did a restore bring back and what did it not (statistics, roles, settings)?
283. What did `pg_verifybackup` catch, and what can it not tell you?
284. Which three PITR runs did the lab compare and what did each give?
285. Why did a read of the dropped table hang on the paused recovery server?
286. What cancelled the standby query, and what two settings trade that off?
287. What did a replication slot do while the standby was down, and what limits it?
288. Which things logical replication did not copy in the lab?
289. Which ALTERs rewrote the table in the lab, and how did you detect it?
290. Why did `SET NOT NULL` skip the scan after a validated `CHECK`?
291. Which lock did a plain `CREATE INDEX` hold versus `CONCURRENTLY`, and what did a writer experience?
292. Why did a new `SELECT` wait behind a waiting `ALTER TABLE`, and what fixes it?
293. What did the migration runner do on a failed migration, an edited applied file, and two simultaneous runs, and what was wrong with the first lock?
294. What did `REINDEX CONCURRENTLY` change in index size and density?
295. What did `pg_upgrade --link` keep and not keep (statistics, old cluster)?
296. What did cancel versus terminate do on a running and an idle-in-transaction session?
297. Which Meridian health check found a real issue, and what was it?
298. Which problems do partitioning, replicas and sharding each address, and which does none of them address?
299. Why does a partitioned table's primary key have to include the partition key, and what does that do to foreign keys?
300. What does `ATTACH PARTITION` scan with and without a matching `CHECK`, and what changes with a default partition?
301. Which of four filters on a partitioned table prune: a bare key range, a non-key column, a function over the key, a stable expression like `now()`?
302. Why can a UTC literal land in the wrong monthly partition?
303. What did `postgres_fdw` push to the shard and what did it fetch to the router?
304. Which guarantees disappear across shards?
305. What happens when you update a shard key through the router?
306. How many rows move when going from 2 to 4 hash shards, and why is doubling natural?
307. Why did a replica read right after a commit show no row, and which three fixes exist?
308. What does `synchronous_commit = on` guarantee about a standby that `remote_apply` adds?
309. How does `target_session_attrs` choose a host, and what does `read-write` really test?
310. What is the dual-write problem and how does the outbox remove it?
311. Why is outbox delivery at-least-once, and what makes the effect happen once?
312. Why can an `id > last_seen` cursor lose committed rows?
313. What guarantees optimistic concurrency in an event store?
314. How do you fix a wrong event if events must be immutable?
315. What must be true of a projection so it survives replay?
316. Which changes does logical decoding emit, and which does it not?
317. What does `REPLICA IDENTITY FULL` fix and what does it cost?
318. Why can a replication slot fill the disk?
319. What does a prepared transaction hold, and what finishes it?
320. What differs between an OLTP and an OLAP access pattern on the same table, and what does a row store imply for analytics?
321. What is the grain of a fact table, and what goes wrong when it is not declared?
322. Star versus snowflake: what changes and what does not?
323. Why does summing an order total after joining to items inflate the result, and how do you avoid it?
324. How does a type 2 dimension answer "as was" versus "as is", and what keeps one current row?
325. What does an unknown member do for a warehouse load?
326. When is BRIN a good fit, and what breaks it?
327. How does a composite foreign key keep tenants apart, and what does a simple one allow?
328. How can an RLS tenant policy fail open, error or fail closed, and what bypasses it?
329. What are the costs of schema-per-tenant, and what does an unset `search_path` do?
330. Why do `bigint`, `count(*)` and `numeric` arrive as strings in node-postgres, and what are your options?
331. Why can `toISOString().slice(0, 10)` print the wrong date for a `date` column?
332. What does a TypeScript type on `pool.query<T>` actually guarantee?
333. What can and can't be a `$n` parameter, and what happens with `ORDER BY $1`?
334. How do you pass a list of ids and a JSON array as parameters?
335. What does `release()` leave behind on a connection, and what does `release(true)` do?
336. What happens to a Node process when an idle pooled connection dies, with and without a pool error listener?
337. Why doesn't a client-side query timeout stop the query, and what does?
338. Why is `BEGIN` through `pool.query` unsafe, and what is the correct pattern?
339. Which SQLSTATEs do you retry, and what must the retried function guarantee?
340. What is N+1, and how many statements does the loop version of a 50-row list take?
341. Why can a one-statement relational query still scan a table 50 times?
342. What changes if the foreign key is indexed, and what does it not change?
343. Why does a joined `sum(total)` double count?
344. What is the difference between a tagged-template value and `sql.raw`?
345. Which handle must every statement inside an ORM transaction use, and what happens otherwise?
346. Why did 25,000 x 3 rows fail with `9464 parameter formats`?
347. Why prefer keyset pagination to `OFFSET`?
348. What does `IF NOT EXISTS` check, and what can it hide?
349. How do you detect schema drift in CI?
350. What makes a backfill resumable?
351. How do you distinguish a replay from a reused idempotency key?
352. What do rollback-per-test suites fail to see?
353. Why can `CREATE DATABASE ... TEMPLATE` fail, and how long did it wait?
354. Why use `(select uid())` in an RLS policy, and what else should be indexed?
355. Why must request claims be transaction-local on a pooled connection?
356. What do `5/2`, `1/0` and `'a'='A'` return in PostgreSQL, MySQL and SQLite?
357. What does MySQL do with `'abc'` in an integer column in strict and non-strict `sql_mode`?
358. Why can a MySQL foreign key be missing although declared?
359. What does DDL do inside a transaction in each engine?
360. How do the default isolation levels of PostgreSQL and MySQL differ, and what did the two-session test show?
361. What is a gap lock, and what did the range `FOR UPDATE` test show?
362. What limits SQLite concurrency, and what do WAL and `BEGIN IMMEDIATE` change?
363. Why is testing a PostgreSQL service on SQLite risky?
364. How does Oracle treat the empty string, and what follows for `NOT NULL` and `count`?
365. What does `'abc' || NULL` return in PostgreSQL, Oracle and (as `+`) SQL Server?
366. Where do NULLs sort in ascending order in PostgreSQL versus SQL Server?
367. What does `READ_COMMITTED_SNAPSHOT` change, and how does PostgreSQL differ by default?
368. What does Oracle do with DDL inside a transaction, and what does that imply for migrations?
369. What do `OUTPUT` and `RETURNING` return, and how do they differ on old values?
370. What does a clustered primary key imply, and how is it different from PostgreSQL?
371. What did you run, what did you read in documentation, and what remains unverified?
372. Name the four tree models and what moving a subtree costs in each.
373. Why does `n - row_number()` break on duplicate values?
374. How do a plain unique index and `NULLS NOT DISTINCT` treat two NULLs?
375. With three rows tied for first, how many rows do `rank <= 2` and `dense_rank <= 2` return for the first group?
376. Why can't a gap flag implement a maximum session length?
377. How many hours does a New York local day have on 2024-03-10 and 2024-11-03?
378. How does `'1 day'` differ from `'24 hours'` on a `timestamptz`?
379. Why does a naive `reading - lag(reading)` mis-count a counter that resets?
380. Why must an unobserved retention cell be NULL rather than 0?
381. What identities prove a new / retained / resurrected / churned table?
382. How do first-occurrence and greedy sequential funnel methods differ?
383. Why can't Meridian's order status produce a created → paid → shipped funnel?
384. Why does a `CHECK (on_hand >= 0)` not prevent an oversell race, and what does?
385. What identity proves a FIFO COGS calculation?
386. How does a bitemporal correction differ from an update?
387. Why can two systems have equal counts and sums and still disagree?
388. Why does an update changing `total` raise the trigger's error and not the `CHECK` error?
389. How do an advisory lock and a unique constraint cooperate to make `place_order` retry-safe?
390. What does RLS keyed on `current_setting('app.customer_id')` protect against, and what not?
391. How do you show a test suite can fail?
392. Why must a composite foreign key include `tenant_id`, and what does a plain foreign key miss?
393. What does a connection pool do to a session-level tenant setting, and what is the fix?
394. Why does a migration run as the table owner update 0 rows under `FORCE ROW LEVEL SECURITY`?
395. How do you make a plan limit exact under concurrency?
396. How do you prevent an overdraft under concurrent transfers?
397. Why lock rows in a fixed order, and what happened without it?
398. What must an idempotency record store besides the key?
399. Why can a reversal be refused?
400. How do you prove a ledger is consistent?
401. How do you keep a rollup correct when events arrive late?
402. Why must a worker claim a dirty day by deleting it before the rebuild?
403. Why does a function on the partition key defeat pruning?
404. When does an index on a timestamp help an append-only table?
405. What can go wrong when you drop a partition whose aggregates you keep?
406. Why is the outbox row written in the same transaction as the business change?
407. What does `FOR UPDATE SKIP LOCKED` give a queue, and what does it not guarantee?
408. How does a job become claimable only after the earlier jobs of its aggregate are finished?
409. What is the difference between a lease and a fencing token?
410. What is the difference between the answers `expired` and `stale`?
411. How do you make an effect apply once under at-least-once delivery, and where does that stop working?
412. A claim query is correct but slow on a deep queue. What do you check first?
413. Why do partial indexes suit a queue, and what do they cost?
414. Why can a suite of passing tests miss a race, and what caught it here?
415. What must change when you add a state to a live job table?
416. How do you retire finished jobs without breaking the verification?
417. Why must a nightly audit be mutation-tested, and what can it not report?
418. Why is an exclusion constraint the right place for the no-double-booking rule, and what did the same rule in a function do under 16 sessions?
419. How does an idempotency key stay bound to its request, and why must the key row be inserted first?
420. Why can a correct exclusion constraint still deadlock, and what removed it?
421. Why is a role-level `statement_timeout` a default and not a limit?
422. What can a restore lose without telling you, and which check would notice?

## 10. Open threads (to revisit)

- Case-insensitive uniqueness → expression indexes (Module 12).
- Integer vs UUID surrogate keys → Modules 3 and 9.
- Referential actions (`CASCADE`, `SET NULL`, `RESTRICT`) → Module 9.
- `NOT IN` with NULLs → resolved in Lesson 03; join-level behavior in Lesson 14.
- Types (Lesson 06) → temporal types and time zones (Lesson 07), UUID/JSON/array/enum/coercion (Lesson 08); key-type choice → sequences/identity (Lesson 28), FK width and index size (Module 12); collation → index order and `lower()` indexes (Module 12), migrations/OS upgrades (Module 18); TOAST (Module 16); other engines' differences (Module 21).
- Time (Lesson 07) → `BETWEEN`/predicates (Lesson 09), keyset pagination on timestamps (Lesson 10), frames over time and time-series (Lessons 20–21, 62), audit/temporal modeling (Lesson 24), BRIN/partitioning on time (Modules 12, 16, 19), CDC watermarks and `now()` transaction time (Module 19).
- Rich types (Lesson 08) → predicates and `ANY`/`IN` (Lesson 09), generated columns (Lesson 28), exclusion constraints and modeling choices (Lessons 22–24), GIN/GiST/BRIN (Lesson 32), JSONB internals/TOAST/FTS (Module 16), driver type mapping (Module 20).
- Filtering (Lesson 09) → sorting/pagination (Lesson 10), `GROUP BY`/`HAVING` filter placement (Module 5), join predicates (Module 6), B-tree/partial/expression/trigram indexes (Module 12), `EXPLAIN` and statistics (Module 13), injection and `LIKE` abuse (Module 17), query builders (Module 20).
- Sorting (Lesson 10) → `GROUP BY` and `count(*)` for totals (Lesson 11), `LATERAL`/window top-N per group (Lessons 18–19), index order/`NULLS`/INCLUDE (Module 12), `Sort` nodes, `work_mem`, `EXPLAIN` (Module 13), injection (Module 17), cursor contracts in APIs (Module 20).
- Aggregation (Lesson 11) → `FILTER`, `GROUPING SETS`, statistics (Lesson 12), fan-out and pre-aggregation in joins (Lesson 13), outer joins and `ON` vs `WHERE` (Lesson 14), `HashAggregate` vs sort-based plans (Lesson 15, Module 13), correlated aggregates (Lesson 16), windows as non-collapsing aggregates (Module 8), materialized summaries (Module 11), small-group disclosure and RLS before aggregation (Module 17).
- Conditional aggregation and grouping sets (Lesson 12) → fan-out in joined aggregates (Lessons 13–14), `MixedAggregate`/memory (Module 13), window equivalents that keep detail rows (Module 8), materialized rollups (Lesson 27), differencing/small cells (Module 17), dialect differences for `ROLLUP`/`CUBE` (Module 21), cohort/funnel pivots (Lesson 63).
- Joins (Lesson 13) → outer/semi/anti joins and `ON` vs `WHERE` (Lesson 14), nested loop/hash/merge and FK indexes (Lesson 15, Module 12), correlated subqueries and `LATERAL` (Lessons 16, 18), junction tables and constraints (Lesson 23), join order/estimates (Module 13), reconciliation of `orders.total` vs lines (Lesson 64), join-based information leaks (Module 17).
- Outer/semi/anti joins (Lesson 14) → join algorithms for semi/anti/outer variants and FK indexes (Lesson 15), correlated subqueries and `ANY`/`ALL` (Lesson 16), CTEs (Lesson 17), `LATERAL` top-N per parent (Lesson 18), orphans and referential actions (Lesson 23), reconciliation with `FULL JOIN` (Lesson 64), existence leaks (Module 17).
- Join algorithms (Lesson 15) → subqueries as semi/anti/nested-loop plans (Lesson 16), CTE materialization and `LATERAL` (Lessons 17–18), B-tree/covering/partial indexes and FK indexes (Module 12), statistics, estimates, `EXPLAIN (ANALYZE, BUFFERS)` and plan debugging (Module 13), visibility map / `Heap Fetches` (Modules 15–16), referential actions and child indexes (Lesson 23), `work_mem` sizing (Module 18).
- Subqueries (Lesson 16) → CTEs and materialization (Lesson 17), `LATERAL` and recursion (Lesson 18), window functions replacing correlated aggregates (Lessons 19–21), views and security-definer semantics (Module 11), snapshots seen by subqueries in DML (Module 15), existence leaks and injection (Module 17).
- CTEs (Lesson 17) → recursion and `LATERAL` (Lesson 18), window functions that remove "compute twice" CTEs (Lessons 19–21), views and materialized views as persistent named queries (Lesson 27), sequences/identity gaps (Lesson 28), plan reading and estimates (Lessons 35–36), snapshots in multi-statement writes and concurrent upsert (Lessons 40–43).
- Recursion and `LATERAL` (Lesson 18) → window-function top-N (Lessons 19–21), self-referencing keys and referential actions (Lesson 23), hierarchical/temporal models (Lesson 24), composite indexes for lateral top-N (Lesson 31), hierarchies and top-N per group in depth (Lesson 61), RLS on recursive reads (Lessons 48–49).
- Window functions (Lesson 19) → frames and running/moving calculations (Lesson 20), gaps/sessions/percentiles (Lesson 21), index shapes that supply window order (Lesson 31), `WindowAgg` and sort memory in plans (Lessons 35–36), top-N, de-duplication, sessionization and cohorts (Lessons 61–63).
- Frames (Lesson 20) → gaps/islands, sessions, percentiles, distinct counts (Lesson 21), date/time intervals (Lesson 07), sort-supplying indexes (Lesson 31), reading stacked `WindowAgg` plans (Lessons 35–36), cohorts and analytics (Lessons 61–63).
- Analytical patterns (Lesson 21) → data modelling for event/time data (Lesson 22 onward), materialized views for heavy analytics (Lesson 27), indexes on `(entity, ts, tiebreaker)` (Lesson 31), top-N, sessionization, cohorts and reconciliation at length (Lessons 61–64).
- Design (Lesson 22) → keys, constraints, referential actions, junction tables (Lesson 23), audit/soft delete/temporal/multi-tenant/evolution (Lesson 24), normal forms (Lessons 25–26), FK indexing (Lessons 30–33), cross-row rules under concurrency (Lessons 40–43), reconciling derived data (Lesson 64).
- Keys and constraints (Lesson 23) → soft deletes, temporal validity, multi-tenancy and schema evolution (Lesson 24), normal forms (Lessons 25–26), identity/sequences (Lesson 28), FK indexing (indexing module), constraint checks under concurrency (Lessons 40–43), privileges and enumeration risk (Lessons 48–49).
- Audit/soft delete/temporal/multi-tenant/evolution (Lesson 24) → normal forms (Lessons 25–26), triggers (Lesson 29), partial and concurrent indexes (Lesson 31), vacuum and dead tuples (Lessons 43, 45), RLS (Lesson 48), partitioning (Lesson 47), migrations (Lessons 52, 58), multi-tenant capstone (Lesson 66).
- Normal forms (Lesson 25) → higher normal forms and denormalization (Lesson 26), triggers for lost FDs (Lesson 29), join-column indexes (Lesson 31), reconciling derived data (Lesson 64).
- Higher normal forms and denormalization (Lesson 26) → materialized views (Lesson 27), triggers (Lesson 29), buffers and plans (Lessons 35–37), hot rows and locks (Lessons 41–43), read models and CQRS (Lesson 54), warehouse modelling (Lesson 55), reconciliation (Lesson 64).
- Views and materialized views (Lesson 27) → sequences/schemas (Lesson 28), triggers and rules (Lesson 29), indexes and plans (Lessons 31–37), vacuum bloat from refreshes (Lessons 43, 45), RLS/`security_invoker` (Lesson 48), monitoring (Lesson 50), read models (Lessons 54–55).
- Sequences/identity/generated/temp/unlogged/schemas (Lesson 28) → functions and triggers with `SET search_path` (Lesson 29), WAL (Lesson 44), partitioning (Lesson 47), privileges and `SECURITY DEFINER` (Lessons 48–49), poolers and temp tables (Lesson 50), replication (Lesson 51), migrations (Lesson 52).
- Routines and triggers (Lesson 29) → indexes on immutable expressions (Lessons 31–33), transactions and procedure commits (Lessons 38–39), races in constraint triggers (Lessons 40–43), privileges/SECURITY DEFINER/injection (Lessons 48–49), migrations of routines (Lesson 52).
- Transactions (Lesson 38) → long-running transactions and retries (Lesson 39), isolation and anomalies (Lesson 40), MVCC (Lesson 41), locks (Lesson 42), WAL and checkpoints (Lesson 44), migrations (Lesson 52).
- Node/TypeScript drivers, pools, parameters and transactions (Lesson 56) → ORMs and query builders (Lesson 57) → migrations, idempotency, retries, integration testing, Supabase (Lesson 58).
- ORMs, query builders and N+1 (Lesson 57) → unindexed foreign keys (Lesson 52), join fan-out (Lesson 55), prepared statements (Lesson 37).
- Migrations, idempotency, testing and Supabase (Lesson 58) → SQL dialect comparisons (Lessons 59–60).
- PostgreSQL vs MySQL vs SQLite (Lesson 59) → PostgreSQL vs SQL Server vs Oracle (Lesson 60) → hierarchies, gaps and islands, deduplication, Top-N (Lesson 61) → sessionization, running calculations, time-series (Lesson 62) → cohorts, retention, funnels (Lesson 63) → inventory, financial calculations, historical state, reconciliation (Lesson 64) → capstone 1 e-commerce (Lesson 65) → capstone 2 multi-tenant SaaS (Lesson 66) → capstone 3 financial system (Lesson 67) → capstone 4 analytics platform (Lesson 68) → capstone 5 event processing (Lesson 69) → capstone 6 production backend (Lesson 70). The course is complete.
- Engine comparisons (Lessons 59–60) → testing on the production engine (Lesson 58).
- OLTP vs OLAP, dimensional modeling and tenancy (Lesson 55) → application drivers and pools (Lesson 56).
- Outbox, event sourcing, CQRS, CDC and 2PC (Lesson 54) → OLTP vs OLAP and warehouses (Lesson 55).
- Partitioning at scale, sharding, replicas and read routing (Lesson 53) → outbox, CDC and distributed consistency (Lesson 54).
- Migrations, versioning, maintenance, troubleshooting (Lesson 52) → partitioning migrations and scaling (Lesson 53).
- Backups, PITR, replication (Lesson 51) → restore points before migrations and `pg_upgrade` (Lesson 52), read replicas and scaling (Lesson 53).
- Configuration, connections, pooling, monitoring (Lesson 50) → backups and replication monitoring (Lesson 51), change procedure and incident troubleshooting (Lesson 52).
- Injection, definer functions, TLS, encryption, auditing (Lesson 49) → pooling, logging and monitoring (Lesson 50), encrypted backups (Lesson 51), DDL and ownership in migrations (Lesson 52).
- Roles, privileges, authentication, RLS (Lesson 48) → injection, `SECURITY DEFINER`, TLS and auditing (Lesson 49), pooling and `SET LOCAL` (Lesson 50), ownership in migrations (Lesson 52).
- Partitioning, advisory locks, NOTIFY, tuning (Lesson 47) → roles and privileges (Lesson 48), pooling and monitoring (Lesson 50), backups (Lesson 51), partitioning at scale (Lesson 53).
- Catalogs, extensions, JSONB, arrays, FTS (Lesson 46) → partitioning and tuning (Lesson 47), privileges (Lesson 48), `search_path` and extension safety (Lesson 49), migrations (Lesson 52).
- Storage, TOAST and vacuum (Lesson 45) → catalogs and extensions (Lesson 46), tuning (Lesson 47), monitoring (Lesson 50), maintenance (Lesson 52).
- Architecture and WAL (Lesson 44) → heap and vacuum (Lesson 45), tuning (Lesson 47), pooling and monitoring (Lesson 50), PITR and replication (Lesson 51).
- Concurrency patterns (Lesson 43) → WAL (Lesson 44), vacuum and `fillfactor` (Lesson 45), monitoring (Lesson 50).
- Locks and deadlocks (Lesson 42) → optimistic patterns (Lesson 43), advisory locks (Lesson 47), monitoring (Lesson 50), migrations (Lesson 52).
- MVCC and visibility (Lesson 41) → locks stored in `xmax` (Lesson 42), counters and optimistic patterns (Lesson 43), WAL (Lesson 44), vacuum and freezing (Lesson 45).
- Anomalies and isolation (Lesson 40) → snapshots (Lesson 41), locks and `FOR UPDATE` (Lesson 42), optimistic patterns (Lesson 43), replicas (Lesson 51).
- Transaction design (Lesson 39) → isolation and serialization failures (Lesson 40), snapshots (Lesson 41), locks and deadlocks (Lesson 42), optimistic patterns (Lesson 43), pooling (Lesson 50).
- Optimization practice (Lesson 37) → transactions and rollback (Lesson 38), long-running transactions (Lesson 39), MVCC and `count(*)` (Lesson 41), contention (Lesson 42), monitoring roles (Lesson 48), logs and literals (Lesson 49).
- Statistics (Lesson 36) → generic vs custom plans, parameters, JIT and slow-query practice (Lesson 37), autovacuum/`ANALYZE` (Lesson 45), partitioned table statistics (Lesson 47), information leaks (Lessons 48–49).
- Plans and cost model (Lesson 35) → statistics and extended statistics (Lesson 36), generic plans, `work_mem`, `auto_explain` and slow-query practice (Lesson 37), shared buffers/WAL (Lesson 44), parallelism (Lesson 47).
- Query pipeline (Lesson 34) → `EXPLAIN` and cost model (Lesson 35), statistics (Lesson 36), plan caching and slow queries (Lesson 37), aborted transactions (Lesson 38), partition planning (Lesson 47), RLS/injection (Lessons 48–49).
- Index maintenance (Lesson 33) → query pipeline and `EXPLAIN` (Lessons 34–35), statistics (Lesson 36), vacuum/HOT/heap (Lessons 43, 45), WAL (Lesson 44), migrations (Lesson 52).
- Specialised index types (Lesson 32) → selectivity, bloat, write amplification, usage stats (Lesson 33); GiST exclusion (Lesson 24); JSONB/FTS features (Lesson 46); BRIN and partitioning (Lesson 47).
- Composite/covering/partial/expression/unique (Lesson 31) → other index types (Lesson 32), usage stats and write cost (Lesson 33), generic vs custom plans for partial indexes (Lesson 37).
- Index basics (Lesson 30) → composite/partial/expression indexes (Lesson 31), other index types (Lesson 32), bloat and write cost (Lesson 33), `EXPLAIN` (Lesson 35), visibility map (Lesson 45).
- Sargability and indexes on expressions/casts → Module 12; plan nodes in `EXPLAIN` → Module 13.
- Upsert (`ON CONFLICT`, `MERGE` PG 15+) → after constraints/concurrency (Modules 9, 15).
- Measure `DELETE` vs `TRUNCATE` costs and `ALTER` locks → Modules 13, 15, 18.
- What NULL means per column is a documentation duty, not an engine feature.
- Observe selection pushdown and set-operator dedupe nodes in real plans → Module 13.
