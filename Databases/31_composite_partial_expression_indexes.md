---
layout: default
title: "Lesson 31 — Composite, Covering, Partial, Expression and Unique Indexes"
---

# Lesson 31 — Composite, Covering, Partial, Expression and Unique Indexes

**Module 12 — Indexing** · Lesson 2 of 4
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (scan types, B-tree structure, buffers), [Lesson 23](23_constraints_keys_referential_actions.md) (unique indexes, partial unique), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (soft delete), [Lesson 29](29_functions_procedures_triggers.md) (IMMUTABLE and index expressions), [Lesson 07](07_temporal_types_time_zones.md) (time zones).
**Next:** Lesson 32 — GIN, GiST, BRIN, Hash and Full-Text Indexes (see [roadmap](00_roadmap.md)).

**Scope:** B-tree design choices: **multicolumn** indexes and column order, ordering and `DESC`, **covering** indexes with `INCLUDE` and index-only scans, **partial** indexes, **expression** indexes, `text_pattern_ops` for prefix `LIKE`, **unique** indexes (NULLs, partial, expression, `ON CONFLICT`), redundant indexes, and combining single-column indexes with bitmap AND. Other index types are Lesson 32; selectivity, bloat and write cost are Lesson 33.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every plan below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards, on a synthetic 200,000-row table `o` (`cust` 1–1000 evenly, `status` four values evenly, `total` 0–499, `placed_at` one row per minute from 2026-01-01, a 2%-flagged boolean, `email` = md5 text, upper-cased for every third row). I compare **buffer counts**, not times. The database collation is `C.UTF-8`; some behaviour (pattern matching) depends on it. `max_parallel_workers_per_gather = 0`. Where a claim is documented but untested I say so.

---

## 0. Retrieval warm-up

1. In Lesson 30, why did `WHERE v + 1 = 6` ignore the index on `v`?
2. In Lesson 24, why did the soft-delete design use a partial unique index?
3. In Lesson 29, which volatility is required for an index expression?
4. Predict: with an index on `(cust, status)`, which of `WHERE cust = 5`, `WHERE status = 'paid'` and `WHERE cust = 5 AND status = 'paid'` can use the index efficiently? (Answer in 1.)

## 1. Multicolumn (composite) B-tree indexes

**[PG]** A multicolumn index sorts entries by the first column, then the second within equal first values, and so on. It is most efficient when the query constrains the **leading columns** with equality, optionally followed by one range.

```sql
CREATE INDEX o_cs ON o (cust, status);   -- 1,400,832 bytes (observed)
```

Observed plans (all with `o_cs`):

| Query | Plan | Buffers |
|---|---|---|
| `cust = 5 AND status = 'paid'` | Bitmap Index Scan on both columns | 3 index pages, 0 rows |
| `cust = 5` | Bitmap Index Scan on `cust` | 203 (200 rows, 200 heap blocks) |
| `status = 'paid' AND total = 7` | Bitmap Index Scan on `status` only | **2,639** (index part: 169 pages; table reads 50,000 candidate rows) |
| `status = 'paid'` | **Seq Scan** | 2,496 |

Conclusion: the index is built for queries that fix `cust`. A query on only the **second** column cannot descend to a narrow range; the planner either scans the whole index (index part 169 pages for `status`) or ignores it. PostgreSQL 16 has no "skip scan": with an index on `(cust, total)` and `WHERE total = 5`, the observed plan was a **Seq Scan**.

**[PG 18+] skip scan.** Version 18 can use the index without a condition on its first column: it repeats the search once per distinct value of that column. In a separate test on 18.1 (200,000 rows, index on `(st, d)`, `st` with 4 values), `WHERE d = 777` used an `Index Scan` with `Index Searches: 5` and 19 buffers, against 2,273 for the sequential scan. It pays off only when the skipped column has **few distinct values**; column order still matters.

(`status = 'paid'` returned 50,000 of 200,000 rows, so the seq scan there is a selectivity decision, as in Lesson 30.)

### 1.1 Equality columns first, range column last

For `cust BETWEEN 5 AND 400 AND status = 'paid'` (19,800 rows), the same heap blocks (1,166) were read either way, but the index part differed:

| Index | Index buffers (bitmap index scan) |
|---|---|
| `(cust, status)` | 69 |
| `(status, cust)` | 20 |

With `status` (equality) first, the matching entries are contiguous; with the range column first, the scan walks the whole `cust` range and filters `status` inside the index. Rule of thumb: **equality columns first, then the range or sort column**. For `cust = 5 AND status = 'paid'` (both equalities) either order worked (3 buffers observed with `(status, cust)`).

### 1.2 Ordering: `ORDER BY` and `DESC`

```sql
CREATE INDEX o_cp ON o (cust, placed_at DESC);
SELECT * FROM o WHERE cust = 5 ORDER BY placed_at DESC LIMIT 5;   -- Index Scan using o_cp, 8 buffers
```

Observed (plans only, `COSTS OFF`):

- `WHERE cust = 5 ORDER BY placed_at ASC LIMIT 5` → `Index Scan Backward using o_cp`.
- `ORDER BY cust, placed_at DESC LIMIT 5` → `Index Scan using o_cp`.
- `ORDER BY cust DESC, placed_at ASC LIMIT 5` → `Index Scan Backward` (the exact reverse of the index order).
- `ORDER BY cust, placed_at ASC LIMIT 5` (mixed directions versus the index) with `o_cs(cust, status)` also present → **Incremental Sort** over an index scan with `cust` presorted.

So an index can serve its own order or its exact reverse; a mixed order needs a sort (here partial, incremental). Declare `DESC` per column when the query's mixed ordering is hot.

### 1.3 Combining single-column indexes

With separate indexes on `cust` and `total`, `cust = 5 AND total = 5` used `BitmapAnd` of two bitmap index scans (6 buffers). With a composite `(cust, total)` the plan was a single `Index Scan` (3 buffers). Single indexes are flexible (each helps many queries); a composite is cheaper for the specific pair. At this size both are tiny; the difference matters with larger result sets, which I did not measure.

### 1.4 Redundant indexes

An index on `(cust)` and another on `(cust, placed_at)`: the planner used the smaller `r1(cust)` for `cust = 5` (index sizes 1,384,448 vs 6,332,416 bytes). The longer index can serve the shorter predicate, so `r1` is often **redundant**, but here it was not free to drop: it is much smaller and the planner preferred it. Decide with measurements (Lesson 33 covers usage statistics). Never drop an index that backs a constraint.

## 2. Covering indexes and `INCLUDE`

**[PG 11+]** `INCLUDE (col, ...)` stores extra payload columns in leaf entries without making them part of the sort key. Together with the visibility map (Lesson 30) it enables **index-only scans**.

```sql
SELECT cust, total FROM o WHERE cust = 5;
```

| Index | Plan | Buffers |
|---|---|---|
| `(cust)` | Bitmap Heap Scan | 202 (200 heap blocks) |
| `(cust) INCLUDE (total)` | **Index Only Scan**, `Heap Fetches: 0` | 5 |

Costs observed (index sizes): `(cust)` 1,384,448 bytes; `(cust)` with `deduplicate_items = off` 4,521,984; `(cust) INCLUDE (total)` 6,324,224; `(cust, total)` 6,332,416. B-tree **deduplication** (PG 13+) stores repeated keys compactly, which explains the plain index's small size here (many rows share a `cust`). The include index did not get that benefit in this run; the documentation states that deduplication is not supported for indexes with `INCLUDE` columns (documented; I did not test it in isolation). Covering indexes are therefore **not free**: here ~4.6× the size for the same lookup.

`INCLUDE` vs adding the column to the key: `(cust, total)` is the same size here, but the key version also lets you filter and sort by `total` inside the index and enforces uniqueness on both columns if `UNIQUE`. `INCLUDE` columns cannot be searched or ordered, but may be of types without a B-tree operator class, and a `UNIQUE` index with `INCLUDE` enforces uniqueness only on the key columns.

```sql
CREATE UNIQUE INDEX o_uid ON o (id) INCLUDE (status);   -- OK: unique on id only (observed, no error)
```

An index-only scan still depends on the visibility map, so a table that changes constantly may show many `Heap Fetches` (Lesson 45).

## 3. Partial indexes

**[PG]** `CREATE INDEX ... WHERE predicate` indexes only matching rows: smaller, cheaper to maintain, and ideal for skewed data.

```sql
CREATE INDEX o_flag_full ON o (placed_at);                      -- 4,513,792 bytes
CREATE INDEX o_flag_part ON o (placed_at) WHERE flagged;        --   106,496 bytes (2% of rows)
```

Observed:

- `WHERE flagged AND placed_at >= '2026-03-01'` → `Index Scan using o_flag_part` (2,301 rows, 1,429 buffers).
- `WHERE placed_at BETWEEN ...` without `flagged` → `o_flag_full`, never the partial index (it cannot see unflagged rows).
- `WHERE flagged IS NOT FALSE AND ...` → the **full** index with a filter; the planner did not treat `IS NOT FALSE` as implying `flagged`, which is correct since NULL satisfies `IS NOT FALSE`.
- After dropping the full index: `WHERE placed_at < '2026-01-02'` → **Seq Scan**; adding `AND flagged` → `Index Scan using o_flag_part`.

The planner must **prove** the query implies the index predicate. Simple, literal-based implications work; it is not a theorem prover. With a prepared statement `flagged = $1`, `EXECUTE pq(true)` used the partial index on this execution (a custom plan, since the parameter value is known). I did not test whether a cached **generic** plan can use a partial index whose predicate depends on a parameter; the documented behaviour is that the planner cannot prove it then (verify before relying on it).

Typical uses: "active" rows, soft delete (Lesson 24), a small queue of unprocessed rows, and unique-among-a-subset constraints (Section 6).

## 4. Expression indexes

**[PG]** An index on an expression is used only when the query contains the **same expression**.

```sql
SELECT * FROM o WHERE lower(email) = 'abc';          -- Seq Scan (no expression index)
CREATE INDEX o_lower ON o (lower(email));
SELECT * FROM o WHERE lower(email) = lower((SELECT email FROM o WHERE id = 3));
-- Index Scan using o_lower (1 row)
SELECT * FROM o WHERE upper(email) = 'ABC';          -- Seq Scan
SELECT * FROM o WHERE email = 'abc';                 -- Seq Scan
```

The expression must be **IMMUTABLE** (Lesson 29). Observed:

```sql
CREATE INDEX o_pd ON o ((placed_at::date));
-- ERROR:  functions in index expression must be marked IMMUTABLE
```

For `timestamptz`, the cast to `date` depends on the session `TimeZone`, so it is not immutable. Options: rewrite the predicate as a **range** on the column (observed: `placed_at >= '2026-02-01' AND placed_at < '2026-02-02'` used `Index Scan using o_pl`, whereas `placed_at::date = '2026-02-01'` was a Seq Scan), or index `(placed_at AT TIME ZONE 'UTC')` (creation succeeded in the lab; queries must use the identical expression). Range rewrites are almost always better.

### 4.1 `LIKE 'abc%'` and `text_pattern_ops`

Observed with `email` and a plain index in a `C.UTF-8` database:

- `email LIKE 'abc%'` with a plain `btree (email)` → **Seq Scan**.
- After `CREATE INDEX o_emp ON o (email text_pattern_ops)` → `Index Scan using o_emp` with `Index Cond: (email ~>=~ 'abc' AND email ~<~ 'abd')`.
- `LIKE '%abc'` (leading wildcard) → Seq Scan regardless.

(I did not test whether a plain index works for prefix `LIKE` in a database with collation `C`; the documentation says the default operator class can support it only in the `C` locale. Here the plain-index query did **not** use the index despite `C.UTF-8`, so do not assume.) Case-insensitive prefix search can combine `lower(col)` with `text_pattern_ops`. Substring and fuzzy search need `pg_trgm` or full-text (Lesson 32).

## 5. Choosing columns: a decision outline

1. List the **hot queries** (filters, joins, ordering) with their frequency.
2. Put **equality** columns first, then the **range or sort** column.
3. Add `INCLUDE` only for a few narrow columns that turn a hot lookup into an index-only scan; measure the size.
4. Use a **partial** index when the hot rows are a small, stable subset.
5. Use an **expression** index only if rewriting the predicate cannot fix it.
6. Check the new index is **used** (`EXPLAIN`) and the old one is no longer needed.

## 6. Unique indexes

**[Standard]** unique constraints; **[PG]** unique indexes are the implementation (Lesson 23).

Observed on `u(id, email, deleted_at)` with `CREATE UNIQUE INDEX u_email_live ON u (lower(email)) WHERE deleted_at IS NULL`:

| Insert | Result |
|---|---|
| `(1, 'A@x.com', NULL)` | OK |
| `(2, 'a@x.com', NULL)` | `duplicate key value violates unique constraint "u_email_live"` |
| `(3, 'a@x.com', now())` | OK (not in the partial index: soft-deleted) |
| `(4, NULL, NULL)`, `(5, NULL, NULL)` | both OK (NULLs are distinct; `NULLS NOT DISTINCT` is PG 15+) |

`ON CONFLICT` must **infer** the index. Observed:

```sql
INSERT INTO u VALUES (6,'a@x.com',NULL) ON CONFLICT (lower(email)) DO NOTHING;
-- ERROR:  there is no unique or exclusion constraint matching the ON CONFLICT specification
INSERT INTO u VALUES (6,'a@x.com',NULL) ON CONFLICT (lower(email)) WHERE deleted_at IS NULL DO NOTHING;
-- OK (row not inserted)
```

For a partial unique index, the `ON CONFLICT` target must repeat the index predicate. A unique index with `INCLUDE` guarantees uniqueness of the key columns only.

## 7. Design guidance

1. Start from queries and constraints, not from columns.
2. Prefer one well-chosen composite over several overlapping ones; verify with `EXPLAIN`.
3. Keep indexes narrow; `INCLUDE` and long keys grow the index (6.3 MB vs 1.4 MB above).
4. Prefer predicate rewrites over expression indexes.
5. Document why each non-obvious index exists (query or constraint).
6. Test with realistic data distributions; the planner's choice depends on them.

## 8. Meridian applications

- `orders (customer_id, placed_at DESC)` serves "latest orders of a customer" (Section 1.2) and the FK check (Lesson 23). **Not run on Meridian in this lesson**; run it on a scratch copy.
- A partial index on pending orders (`WHERE status = 'pending'`) would be small only if pending rows are rare; Meridian's synthetic statuses are uniform, so check the distribution first.
- `customers (lower(email))` unique, if emails are to be case-insensitively unique (`citext` is an alternative extension; not tested here).

## 9. Hands-on

**9.1** Create `o`; build `(cust, status)`; run the four queries of Section 1 and compare buffers.
**9.2** Compare `(cust, status)` and `(status, cust)` for the range query.
**9.3** Reproduce the ordering tests with `(cust, placed_at DESC)`.
**9.4** Create the plain, include and dedup-off indexes and compare sizes and the index-only plan.
**9.5** Build the partial index and test three predicates that do and do not imply it.
**9.6** Create `lower(email)` and test `lower`, `upper` and plain queries; try `placed_at::date` and read the error.
**9.7** Reproduce the `LIKE` experiments with and without `text_pattern_ops`.
**9.8** Reproduce the unique-index and `ON CONFLICT` table in Section 6.

## 10. Incorrect examples

```sql
-- 1. Index on (status, cust) but query only filters cust
WHERE cust = 5                       -- cannot descend narrowly; no skip scan in PG 16 (observed Seq Scan analogue)

-- 2. Range column first
CREATE INDEX ON o (cust, status);    -- for  cust BETWEEN .. AND status = ..: 69 vs 20 index pages observed

-- 3. Expression mismatch
CREATE INDEX ON o (lower(email));  WHERE upper(email) = 'ABC'   -- Seq Scan (observed)

-- 4. Non-immutable expression
CREATE INDEX ON o ((placed_at::date));   -- ERROR (timestamptz cast depends on TimeZone)

-- 5. ON CONFLICT without the partial predicate -> ERROR
-- 6. Assuming a partial index is used when the query does not imply its predicate (observed Seq Scan)
```

## 11. Common misconceptions

- "A composite index on (a, b) also covers b." Not efficiently (observed).
- "More columns in the key is always better." Longer keys mean bigger indexes (6.3 MB vs 1.4 MB).
- "`INCLUDE` is free." Size and no deduplication (documented).
- "Partial indexes work whenever the rows happen to match." Only when the planner can prove implication.
- "A plain index makes `LIKE 'abc%'` fast." Not in this database (observed Seq Scan).
- "Unique means no duplicate NULLs." NULLs are distinct by default.

## 12. Performance and security implications

- **Performance:** fewer buffers for lookups (202 → 5 with `INCLUDE`; 4.5 MB → 0.1 MB with a partial index); costs: size and write work (measured in Lesson 33).
- **Security:** an index on `lower(email)` or an `INCLUDE`d column duplicates data into another relation; privileges are enforced on the table, not the index, but backups and storage contain both. Unique indexes can leak existence of values through duplicate-key errors (a user who can insert may learn that a hidden value exists); mention in design reviews of multi-tenant systems (Lesson 24).

## 13. Connections

- Lesson 23 (unique/partial unique, FK indexes) · Lesson 24 (soft delete, multi-tenant keys) · Lesson 29 (IMMUTABLE) · Lesson 30 (scan types, index-only) · Lesson 32 (GIN/GiST/BRIN/hash, trigram, full-text) · Lesson 33 (usage statistics, bloat, write cost) · Lessons 35–37 (reading plans, estimation) · Lesson 45 (visibility map).

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. State the leftmost-prefix rule in your own words.
- B2. What does `INCLUDE` add to an index and what can it not do?
- B3. What is a partial index and when does the planner use it?

**Predict the output**
- P1. Index `(a, b, c)`. For each of `a=1`, `b=1`, `a=1 AND c=1`, `a=1 AND b>5 AND c=2`, say whether the index narrows the search and on which columns.
- P2. `CREATE INDEX ON t (lower(email))`; will `WHERE email = 'x'` use it?
- P3. A partial unique index `ON u (lower(email)) WHERE deleted_at IS NULL`. Two soft-deleted rows share an email. Allowed? Two live rows with NULL email?

**Query correction**
- Q1. `WHERE date_trunc('day', created_at) = '2026-01-01'` is slow with an index on `created_at`. Rewrite.
- Q2. `INSERT ... ON CONFLICT (lower(email)) DO NOTHING` fails with the soft-delete index. Fix.
- Q3. `WHERE name LIKE 'Ab%'` on a plain index scans the table. Name two fixes and one that will not work.

**Intermediate (lab)**
- I1. On a 500,000-row table with a skewed `status` (90/9/1%), compare a full index with a partial index for the rare values: size, plan, buffers.
- I2. Build `(a, b)` and `(b, a)` for `a = const AND b BETWEEN ..` and `a BETWEEN .. AND b = const`; tabulate the index buffers.
- I3. Measure the size of a covering index for 1, 2 and 3 `INCLUDE` columns and compute the cost per column.

**Advanced**
- A1. Design indexes for: `WHERE tenant_id = ? AND status = 'open' ORDER BY created_at DESC LIMIT 50`. Justify the column order and test it.
- A2. Show a case where two single-column indexes with `BitmapAnd` beat a composite for a mix of queries, and one where they lose.

**Debugging**
- D1. A partial index `WHERE active` exists but the application uses a bound parameter `active = $1`. Explain what to test and how.
- D2. After adding an `INCLUDE` column, writes slowed and the index tripled in size. Investigate with `pg_relation_size`, `deduplicate_items` and `pageinspect`.

**Interview**
- V1. How do you decide column order in a composite index?
- V2. When is an index redundant, and why is "drop all prefixes" naive?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** A B-tree index can be searched narrowly using its leading columns; later columns help only after equality on the earlier ones (plus at most one range).
**B2.** Extra payload columns in the leaf entries, enabling index-only scans; they cannot be used for searching, ordering or uniqueness.
**B3.** An index with a `WHERE`; used when the planner can prove the query implies it.
**P1.** `a=1`: narrows on a. `b=1`: not narrowly (no skip scan before PG 18). `a=1 AND c=1`: narrows on a; c is only filtered inside the index. `a=1 AND b>5 AND c=2`: narrows on a and the b range; c is a filter inside the range.
**P2.** No (observed analogue: `email = 'abc'` Seq Scan).
**P3.** Soft-deleted rows are outside the index: allowed. NULL emails: allowed (NULLs distinct).
**Q1.** `created_at >= '2026-01-01' AND created_at < '2026-01-02'`.
**Q2.** `ON CONFLICT (lower(email)) WHERE deleted_at IS NULL DO NOTHING`.
**Q3.** Fixes: `text_pattern_ops` index (observed); `lower()` plus matching operator class if case-insensitive; trigram index (Lesson 32). Won't work: a plain index with a leading wildcard.
**I1.** Expect the partial index to be a small fraction of the size and to be used only when the query includes the same predicate; verify.
**I2.** Expect equality-first to need fewer index buffers (observed 20 vs 69 in my run).
**I3.** Expect roughly linear growth plus the loss of deduplication on the first column; measure.
**A1.** Index `(tenant_id, status, created_at DESC)`; equality columns first, sort column last; verify the plan has no Sort and stops after 50 rows.
**A2.** Composite wins when the pair is queried together; singles win when many different pairs are queried (each single serves several queries). Verify with your mix.
**D1.** With a generic plan the planner cannot prove `$1 = true`; check `plan_cache_mode` and `EXPLAIN (GENERIC_PLAN)` in PG 16; if needed use a literal or two statements.
**D2.** Check sizes with and without `INCLUDE`, with `deduplicate_items = off`, and the page fill in `bt_page_stats`.
**V1.** Equality columns first, then range/sort; consider selectivity and which queries share the prefix; verify with `EXPLAIN`.
**V2.** The shorter index is smaller and cheaper to scan; the longer one can serve it but at higher cost; check usage statistics and constraints before dropping.

</details>

## 15. Interview preparation

**Q1. "How does a multicolumn B-tree index work?"** Sorted by the first column, then the next; narrow search needs the leading columns with equality, then one range. *Evaluates:* fundamentals.
**Q2. "What is a covering index?"** An index containing all columns a query needs (key or `INCLUDE`) so an index-only scan avoids the heap, subject to the visibility map. *Evaluates:* index-only awareness.
**Q3. "When use a partial index?"** Skewed or subset data, soft deletes, queues, conditional uniqueness; the query must imply the predicate. *Evaluates:* design.
**Q4. "Why is `lower(col) = x` slow and how do you fix it?"** The expression is not indexed; create an expression index or store a normalised column. *Evaluates:* sargability.
**Q5. "Why can't I index `timestamptz::date`?"** The cast depends on the session time zone, so it is not immutable; use a range predicate. *Evaluates:* time zones plus indexes.
**Q6. "How does `ON CONFLICT` work with partial unique indexes?"** The conflict target must infer the index, repeating the predicate. *Evaluates:* upsert detail.
**Q7. "How do you decide whether to drop an index?"** Usage statistics, constraints, workload, and a test on realistic data. *Evaluates:* maintenance judgment.

## 16. Practical challenge

Design the indexes for a table `tickets(id, tenant_id, status, assignee_id, created_at, closed_at, subject, email)` with these queries:

1. `WHERE tenant_id = ? AND status = 'open' ORDER BY created_at DESC LIMIT 50`
2. `WHERE tenant_id = ? AND assignee_id = ? AND status <> 'closed'`
3. `WHERE lower(email) = ?` (case-insensitive lookup)
4. `WHERE closed_at >= ? AND closed_at < ?` (reports)
5. A uniqueness rule: at most one **open** ticket per `(tenant_id, assignee_id, subject)`.

Deliverables: the DDL, which query each index serves, an `EXPLAIN` before/after on synthetic data of your choosing, sizes, and a list of indexes you decided **not** to create.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Not run in this lesson:** this exact schema. The building blocks (equality-then-range ordering, `DESC`, `INCLUDE`, partial, expression and partial-unique indexes with `ON CONFLICT`) were run on `o` and `u`. A reasonable answer:

1. `(tenant_id, status, created_at DESC)`, or a partial `(tenant_id, created_at DESC) WHERE status = 'open'` if open tickets are a small subset.
2. `(tenant_id, assignee_id)`; the `status <> 'closed'` filter is a residual filter unless closed tickets dominate (then a partial index on non-closed).
3. `(lower(email))`, or normalise on write and index the column.
4. `(closed_at)`, possibly partial `WHERE closed_at IS NOT NULL`.
5. `CREATE UNIQUE INDEX ... (tenant_id, assignee_id, subject) WHERE status = 'open'`, and `ON CONFLICT` must repeat the predicate.

Not created: separate single-column indexes on every column; an index on `status` alone (low selectivity); a second index that is a prefix of one above unless measured.

</details>

## 17. Key takeaways

- **Column order matters:** equality first, then range/sort. Observed: 20 vs 69 index pages for the same range query; second-column-only predicates did not narrow (Seq Scan or whole-index bitmap).
- An index serves its **own order or the exact reverse**; mixed orders need a sort (Incremental Sort observed).
- **`INCLUDE`** turned 202 buffers into 5 (`Heap Fetches: 0`) but the index grew from 1.38 MB to 6.32 MB (dedup is lost).
- A **partial** index was 106,496 bytes vs 4,513,792, used only when the query implied its predicate.
- **Expression** indexes need the identical, **immutable** expression; `timestamptz::date` is rejected; prefer a range predicate.
- `LIKE 'abc%'` needed `text_pattern_ops` here (plain index: Seq Scan).
- **Unique** indexes allow multiple NULLs; partial/expression unique indexes need the predicate in `ON CONFLICT`.

## 18. References

- PostgreSQL documentation, Multicolumn indexes, Indexes and `ORDER BY`, Combining multiple indexes, Unique indexes: <https://www.postgresql.org/docs/current/indexes-multicolumn.html>, <https://www.postgresql.org/docs/current/indexes-ordering.html>, <https://www.postgresql.org/docs/current/indexes-bitmap-scans.html>, <https://www.postgresql.org/docs/current/indexes-unique.html>
- Indexes on expressions, partial indexes, operator classes: <https://www.postgresql.org/docs/current/indexes-expressional.html>, <https://www.postgresql.org/docs/current/indexes-partial.html>, <https://www.postgresql.org/docs/current/indexes-opclass.html>
- Index-only scans and covering indexes (`INCLUDE`): <https://www.postgresql.org/docs/current/indexes-index-only-scans.html>
- B-tree deduplication: <https://www.postgresql.org/docs/current/btree.html>
- `CREATE INDEX`: <https://www.postgresql.org/docs/current/sql-createindex.html>
- `INSERT ... ON CONFLICT`: <https://www.postgresql.org/docs/current/sql-insert.html>
