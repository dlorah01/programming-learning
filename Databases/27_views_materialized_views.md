---
layout: default
title: "Lesson 27 — Views, Materialized Views and Refresh Strategies"
---

# Lesson 27 — Views, Materialized Views and Refresh Strategies

**Module 11 — Database Objects and Programmability** · Lesson 1 of 3
**Prerequisites:** [Lesson 17](17_ctes_materialization.md) (CTE inlining), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints, `CHECK OPTION` context), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (live-row views, compatibility views), [Lesson 26](26_higher_normal_forms_denormalization.md) (denormalization, reconciliation). Meridian v1–v2.1 loaded.
**Next:** Lesson 28 — Sequences, Identity, Generated Columns, Temp/Unlogged Tables, Schemas, `search_path` (see [roadmap](00_roadmap.md)).

**Scope:** views as stored queries (inlining, column freezing, `CREATE OR REPLACE`, dependencies), **updatable views**, `WITH CHECK OPTION`, `INSTEAD OF` triggers, views as an **access layer** (`security_invoker`), and **materialized views** with their **refresh strategies** (plain, `CONCURRENTLY`, staleness, locking, monitoring). Triggers are Lesson 29; privileges and row-level security are Lesson 48.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** all results were **produced by running the lab on PostgreSQL 16.15** in a throwaway schema dropped afterwards. Plan comparisons use `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)` buffer counts on this lab's data; "read" vs "hit" depends on cache state, so I compare the **total buffers touched**. No timings are claimed. Lock modes were read from `pg_locks` with two concurrent `psql` sessions.

---

## 0. Retrieval warm-up

1. In Lesson 17, what does it mean that a CTE is "inlined" into the outer query?
2. Why does `SELECT * FROM t` in a view definition matter when the table later gains a column? (Predict, then see Section 1.2.)
3. What did Lesson 26 say a denormalized value needs besides a trigger or job?
4. Predict: does a materialized view update itself when its base table changes?

## 1. Views

A **view** is a **named query** stored in the catalog **[Standard]**. It holds no data. Each time you query it, PostgreSQL substitutes (inlines) its definition into your query and plans the whole thing.

```sql
CREATE VIEW v_active AS SELECT id, a, b FROM t WHERE active;
SELECT pg_get_viewdef('v_active'::regclass);       -- the stored (rewritten) text
```

### 1.1 Views are inlined (observed)

```
EXPLAIN (COSTS OFF) SELECT * FROM v_active WHERE id = 3;
 Index Scan using t_pkey on t
   Index Cond: (id = 3)
   Filter: active
```

The plan shows **only the base table**: the view's predicate (`active`) and the caller's predicate (`id = 3`) were combined and the primary-key index used. A view is not an optimization barrier by default and not a cache.

With an aggregate view the caller's filter on the **grouping column** is pushed below the aggregation (observed on Meridian):

```sql
CREATE VIEW cust_stats AS
  SELECT customer_id, count(*) AS orders, sum(total) AS revenue FROM public.orders GROUP BY customer_id;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF) SELECT * FROM cust_stats WHERE customer_id = 7;
```
```
GroupAggregate (actual rows=1)
  -> Seq Scan on orders (actual rows=20)  Filter: (customer_id = 7)  Rows Removed by Filter: 199980
```

The filter was applied **inside** the scan, so only 20 rows were aggregated, but the scan still reads the whole `orders` table (`customer_id` is an unindexed foreign key, Lesson 23): **1,539 buffers touched** (cold). A view cannot make a missing index appear.

### 1.2 `SELECT *` is expanded at creation (observed)

```sql
CREATE VIEW v_all AS SELECT * FROM t;               -- t(id, a, b, active)
SELECT pg_get_viewdef('v_all'::regclass);           -- SELECT id, a, b, active FROM t;
ALTER TABLE t ADD COLUMN c int DEFAULT 0;
SELECT * FROM v_all LIMIT 1;                         -- still id | a | b | active (no c)
```

The star was replaced by the column list **when the view was created**. New columns do not appear; to add them you must re-create the view. (This is the safer behaviour for applications, and a surprise for people who expect `*` to be live.)

### 1.3 Dependencies protect the schema (observed)

```
ALTER TABLE t DROP COLUMN a;
ERROR:  cannot drop column a of table t because other objects depend on it
DETAIL:  view v_all depends on column a of table t
         view v_active depends on column a of table t
HINT:  Use DROP ... CASCADE to drop the dependent objects too.
```

The same for `DROP TABLE t` (lists every dependent view). Good: you cannot silently break a view. Costly: migrations (Lesson 24) must drop and re-create dependent views in the right order; `CASCADE` removes them, so use it only after listing the dependents.

### 1.4 `CREATE OR REPLACE VIEW` limits (observed)

| Change | Result |
|---|---|
| append a new column at the end (`id, a, b, c`) | allowed |
| remove a column | `ERROR: cannot drop columns from view` |
| reorder/rename columns (`id, b, a, c`) | `ERROR: cannot change name of view column "a" to "b"` (hint: `ALTER VIEW ... RENAME COLUMN`) |
| change a column's type (`b::bigint`) | `ERROR: cannot change data type of view column "b" from integer to bigint` |

For incompatible changes: `DROP VIEW` + `CREATE VIEW` (in one transaction), after re-granting privileges.

### 1.5 Updatable views

A **simple** view (one table, no `GROUP BY`, `DISTINCT`, aggregates, set operations, window functions, `LIMIT`) is automatically updatable **[Standard]/[PG]**: `INSERT`, `UPDATE`, `DELETE` on the view are rewritten to the base table.

```sql
INSERT INTO v_active (id, a, b) VALUES (4, 'w', 40);       -- ok
UPDATE v_active SET b = b + 1 WHERE id = 4;                 -- ok; base row: active = true, b = 41
```

Pitfall: after `UPDATE t SET active = false WHERE id = 4`, the row has **left the view**: `UPDATE v_active SET b = 99 WHERE id = 4` silently matches no row (no error). A plain view lets you write rows you can then no longer see.

**`WITH CHECK OPTION`** rejects writes that would make a row invisible through the view:

```sql
CREATE VIEW v_chk AS SELECT id, a, b, active FROM t WHERE active WITH CHECK OPTION;
INSERT INTO v_chk VALUES (5, 'q', 50, false);
-- ERROR:  new row violates check option for view "v_chk"   DETAIL: Failing row contains (5, q, 50, f, 0).
INSERT INTO v_chk VALUES (5, 'q', 50, true);                -- ok
UPDATE v_chk SET active = false WHERE id = 5;               -- same ERROR
```

A view with `GROUP BY` is not updatable (observed):

```
UPDATE v_agg SET n = 0;
ERROR:  cannot update view "v_agg"
DETAIL:  Views containing GROUP BY are not automatically updatable.
HINT:  To enable updating the view, provide an INSTEAD OF UPDATE trigger or an unconditional ON UPDATE DO INSTEAD rule.
```

### 1.6 `INSTEAD OF` triggers **[Standard]/[PG]**

An `INSTEAD OF` row trigger on a view replaces the action. Observed (a trigger that only raises a notice):

```sql
CREATE TRIGGER agg_t INSTEAD OF UPDATE ON v_agg FOR EACH ROW EXECUTE FUNCTION agg_upd();
UPDATE v_agg SET n = 0 WHERE active;
-- NOTICE:  instead of: 3 -> 0
```

Use them to make a join or compatibility view writable by translating the change into base-table statements. Keep the logic small and tested; the `RULE` system is an alternative that Lesson 29 covers and generally discourages for this.

### 1.7 Views as an access layer

A view runs with the **privileges of its owner** by default **[PG]**. A role can read a view without any privilege on the base table (observed):

```sql
GRANT SELECT ON v_active TO r27;   SET ROLE r27;
SELECT count(*) FROM v_active;     -- 3
SELECT count(*) FROM t;            -- ERROR: permission denied for table t
```

That makes views a tool to expose **selected columns and rows**. Since **[PG 15+]** `WITH (security_invoker = true)` runs the view with the **caller's** privileges instead (observed: `SELECT count(*) FROM v_inv` as `r27` failed with `permission denied for table t`). Use `security_invoker` when the underlying table's own privileges or row-level security should apply (Lesson 48). For views meant to hide rows from untrusted users, read the documentation on `security_barrier` and leaky functions before relying on a view as a security boundary; I do not demonstrate it here.

### 1.8 Uses, and uses to avoid

| Good uses | Cautions |
|---|---|
| Name a complex query once (reports, joins) | a view is not faster than its query |
| Live-row view over a soft-delete table (Lesson 24) | views on views hide cost; check the final plan |
| Stable interface during schema changes (expand/contract, Lesson 24) | dependency chains complicate migrations |
| Expose a safe subset of columns/rows | `ORDER BY` in a view is not a guarantee for outer queries; order in the outer query |
| Hide a join for reporting users | `SELECT *` is frozen at creation; list columns |

## 2. Materialized views

A **materialized view** stores the **result** of a query on disk **[PG]** (the standard has no materialized views; many DBMSs do). It does **not** update itself: you `REFRESH` it.

```sql
CREATE MATERIALIZED VIEW cust_stats_m AS
  SELECT customer_id, count(*) AS orders, sum(total) AS revenue FROM public.orders GROUP BY customer_id;
CREATE UNIQUE INDEX ON cust_stats_m (customer_id);      -- matviews can have indexes
ANALYZE cust_stats_m;
```

Observed: 10,000 rows, `pg_total_relation_size` = 760 kB. The same lookup that cost **1,539 buffers** through the plain view (Section 1.1) touched **3** (`hit=1 read=2`) through the materialized view with its index: `Index Scan using cust_stats_m_customer_id_idx`. The price is staleness and a refresh.

### 2.1 Staleness (observed)

In one transaction, for customer 7:

| Step | `orders` for customer 7 |
|---|---|
| before | 20 (matview), 20 (view) |
| after `INSERT` of a new order | **21** in the plain view, **20** in the materialized view |
| after `REFRESH MATERIALIZED VIEW` | 21 in the materialized view |
| after `ROLLBACK` | 20 again |

The refresh is **transactional**: a rolled-back refresh leaves the old contents. A materialized view shows the data as of the last committed refresh.

### 2.2 `WITH NO DATA` (observed)

```sql
CREATE MATERIALIZED VIEW mv_nd AS SELECT 1 AS x WITH NO DATA;
SELECT * FROM mv_nd;
-- ERROR:  materialized view "mv_nd" has not been populated   HINT:  Use the REFRESH MATERIALIZED VIEW command.
SELECT matviewname, ispopulated FROM pg_matviews;        -- mv_nd | f
REFRESH MATERIALIZED VIEW mv_nd;   SELECT * FROM mv_nd;  -- 1
```

Useful in migrations: create the object quickly, populate later. `pg_matviews.ispopulated` shows the state. The catalog does **not** record when the last refresh happened; keep your own table or a job log if you need that.

### 2.3 `REFRESH MATERIALIZED VIEW`: plain vs `CONCURRENTLY`

| | Plain | `CONCURRENTLY` |
|---|---|---|
| Requirement | none | a **unique index** (no `WHERE`) on the matview, and the view must already be populated |
| Readers during refresh | **blocked** | **not blocked** (see old data) |
| Work | rebuilds the whole result and swaps it in | builds the new result, **diffs** it against the old one, applies the differences |
| Lock on the matview (observed in `pg_locks`) | `AccessExclusiveLock` | `ExclusiveLock` (readers take `AccessShareLock`) |

Observed with two sessions: session A ran `BEGIN; REFRESH MATERIALIZED VIEW k.m; SELECT pg_sleep(4);` and session B ran `SET lock_timeout='500ms'; SELECT count(*) FROM k.m;`:

```
ERROR:  canceling statement due to lock timeout          -- plain refresh blocked the reader
```

With `REFRESH MATERIALIZED VIEW CONCURRENTLY k.m` in session A, session B's `SELECT count(*)` **succeeded** immediately and returned 10,000.

Errors observed:

```
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_nu;     -- no unique index
ERROR:  cannot refresh materialized view "k.mv_nu" concurrently
HINT:  Create a unique index with no WHERE clause on one or more columns of the materialized view.
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_nd;     -- not yet populated
ERROR:  cannot refresh materialized view "k.mv_nd" concurrently  (same hint)
```

After `CREATE UNIQUE INDEX ON mv_nu (customer_id)` the concurrent refresh succeeded. The documentation notes that `CONCURRENTLY` can be slower than a plain refresh in exchange for availability; I did not measure the difference.

### 2.4 What a materialized view is not

- Not updatable: `UPDATE cust_stats_m SET orders = 0` → `ERROR: cannot change materialized view "cust_stats_m"`.
- Not incremental: PostgreSQL has no built-in incremental maintenance of materialized views in the version tested; every refresh recomputes the query. Check the release notes of newer versions before assuming the same.
- Not a constraint-bearing table: you can index it, but you cannot add foreign keys.
- Subject to dependency rules like views: it lists in `pg_class` (`relkind = 'm'`), and objects it uses cannot be dropped without `CASCADE`.

## 3. Refresh strategies

| Strategy | How | Staleness | Cost / risk |
|---|---|---|---|
| **Manual** | an operator or deployment runs `REFRESH` | until someone remembers | easy to forget |
| **Scheduled** | an external scheduler (cron, job runner) or an extension such as `pg_cron` (not installed or tested here) | the interval | job failure must be monitored; overlapping runs |
| **On demand by the application** | the writer refreshes after a batch load | small | long refresh inside request paths is dangerous |
| **Event-driven** | a statement-level trigger or `LISTEN/NOTIFY` worker issues the refresh | small | refresh storms under write bursts; debounce |
| **Incremental by hand** | keep a summary table updated by trigger/job (Lesson 26) instead of a matview | none to small | you own correctness and reconciliation |

Design questions:

1. **Acceptable staleness** (seconds, minutes, hours)? Put it in writing; it is a requirement.
2. **Refresh duration vs interval:** if a refresh takes longer than the interval, runs queue or overlap.
3. **Availability:** plain refresh blocks readers (observed); use `CONCURRENTLY` plus a unique index when readers must keep working.
4. **Failure handling:** a failed refresh leaves the previous data in place (transactional); alert on failure and on age.
5. **Observability:** record the last successful refresh time in your own table; expose age to monitoring (Lesson 50).
6. **Dependencies:** a matview built on another matview needs ordered refreshes.
7. **Cost accounting:** each refresh re-reads the source data; for large sources, compare with an incremental summary table.

A simple refresh log:

```sql
CREATE TABLE mv_refresh_log (mv text PRIMARY KEY, last_ok timestamptz NOT NULL);
-- after a successful refresh job step:
INSERT INTO mv_refresh_log VALUES ('cust_stats_m', now())
  ON CONFLICT (mv) DO UPDATE SET last_ok = excluded.last_ok;
```

(The upsert pattern is tested elsewhere in the course, Lesson 17; this table was not run in this lesson's lab.)

## 4. View, materialized view, or table?

| Need | Choose |
|---|---|
| Always current, query is fast enough | view |
| Always current, query slow because of missing index/statistics | fix the index/plan first (Lessons 31, 35–37) |
| Expensive aggregate read often, staleness acceptable | materialized view (+ index, + refresh policy) |
| Must be current and cheap to read | summary table maintained by trigger/job (Lesson 26), with reconciliation |
| Different read model for a service | read replica or separate store (Lesson 54) |

## 5. Hands-on

**5.1** Create `t`, `v_all`, `v_active`; show `pg_get_viewdef`, add a column to `t`, and confirm `v_all` did not change.
**5.2** Try to drop a column used by a view; list the dependents; resolve with a drop-and-recreate.
**5.3** Try the four `CREATE OR REPLACE VIEW` variants of 1.4.
**5.4** Insert and update through `v_active`; make a row leave the view; repeat with `WITH CHECK OPTION`.
**5.5** Create `v_agg` and an `INSTEAD OF UPDATE` trigger that writes to a summary table.
**5.6** As a role with only view privileges, read the view and the table; repeat with `security_invoker = true`.
**5.7** Build `cust_stats` (view) and `cust_stats_m` (materialized, unique index) from Meridian; compare `EXPLAIN (ANALYZE, BUFFERS)` for one customer.
**5.8** Reproduce the staleness table inside a transaction, including the rollback.
**5.9** Using two `psql` sessions, show that plain refresh blocks a reader with `lock_timeout`, and `CONCURRENTLY` does not.

## 6. Incorrect examples

```sql
-- 1. Expecting a view to be faster
CREATE VIEW slow AS SELECT ... ;      -- the same plan as the inlined query; no storage

-- 2. SELECT * in a view definition
CREATE VIEW v AS SELECT * FROM t;     -- frozen column list; new columns do not appear

-- 3. Dropping a column used by a view
ALTER TABLE t DROP COLUMN a;          -- ERROR: other objects depend on it

-- 4. Replacing a view with a different column list
CREATE OR REPLACE VIEW v AS SELECT id, b, a FROM t;   -- ERROR: cannot change name of view column

-- 5. Updatable view that hides the row you just wrote
UPDATE v_active SET ... ;             -- no error when the row is outside the view; use WITH CHECK OPTION

-- 6. Updating an aggregate view
UPDATE v_agg SET n = 0;               -- ERROR: Views containing GROUP BY are not automatically updatable

-- 7. Using a view as the only security boundary without reading the docs
GRANT SELECT ON v TO untrusted;       -- owner's privileges; consider security_invoker / security_barrier / RLS

-- 8. Querying an unpopulated materialized view
SELECT * FROM mv_nd;                  -- ERROR: has not been populated

-- 9. CONCURRENTLY without a unique index
REFRESH MATERIALIZED VIEW CONCURRENTLY mv_nu;   -- ERROR: create a unique index with no WHERE clause

-- 10. Assuming a matview updates itself
SELECT orders FROM cust_stats_m;      -- 20 while the base table already says 21 (observed)
```

## 7. Common misconceptions

- "A view stores data." Only a materialized view does.
- "A view is an optimization fence." Views are inlined; the planner sees the whole query (observed).
- "`SELECT *` in a view stays live." It is expanded at creation (observed).
- "Materialized views refresh automatically." They do not; stale until refreshed (observed 20 vs 21).
- "`REFRESH` is harmless in production." Plain refresh takes an `AccessExclusiveLock` and blocks readers (observed); `CONCURRENTLY` avoids that at extra cost.
- "A failed refresh leaves a half-updated view." The refresh is transactional (observed rollback).
- "Views make data secure." They run with owner privileges by default; use `security_invoker`, RLS and privileges deliberately (Lesson 48).
- "`ORDER BY` in a view orders the final result." Only an `ORDER BY` in the outer query guarantees order.
- "Materialized views are incremental." Not in the version tested.

## 8. Performance and security implications

1. **Views add no cost and no speed;** plan the inlined query (Lesson 35).
2. **Stacked views** can hide huge plans; inspect `EXPLAIN` of the final query.
3. **Matview reads are cheap, refreshes are not:** each refresh re-runs the whole query; schedule it with the source size in mind (observed: the view lookup touched 1,539 buffers; the matview lookup 3).
4. **Refresh locks:** plain refresh blocks readers; concurrent refresh needs a unique index and extra work.
5. **Storage:** matviews duplicate data (760 kB for 10,000 summary rows here) and their indexes.
6. **Bloat from refreshes:** frequent concurrent refreshes create dead rows to vacuum (Lessons 43, 45).
7. **Security:** owner-privilege views can expose more than intended (a view over a join can leak columns of any joined table you select); prefer explicit column lists, `security_invoker` where the caller's rights should apply, and test with real roles (Lesson 48).
8. **Stale data is a correctness risk:** show data age to users of a matview; monitor refresh failures.

## 9. Connections

- Lesson 17 (inlining; views and CTEs plan alike) · Lesson 23 (FK indexes, constraints) · Lesson 24 (live-row views, compatibility views, `relfilenode`) · Lesson 26 (denormalization, reconciliation) · Lesson 29 (triggers, rules) · Lessons 31–37 (indexes, plans) · Lessons 43 and 45 (vacuum) · Lesson 48 (privileges, RLS, `security_invoker`) · Lesson 50 (monitoring) · Lesson 54 (read models) · Lesson 55 (warehouse models).

## 10. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. What does a view store? What does a materialized view store?
- B2. Give two reasons to use a view and one reason not to.
- B3. What command updates a materialized view?

**Predict the output**
- P1. `CREATE VIEW v AS SELECT * FROM t;` then `ALTER TABLE t ADD COLUMN c int;`. Does `SELECT * FROM v` return `c`?
- P2. `UPDATE v_active SET b = 99 WHERE id = 4` where row 4 has `active = false`. Error, or zero rows?
- P3. Session A runs a plain `REFRESH MATERIALIZED VIEW m` inside an open transaction; session B runs `SELECT * FROM m`. What does B do? What if A used `CONCURRENTLY`?

**Query correction**
- Q1. `CREATE OR REPLACE VIEW v AS SELECT id, b, a FROM t;` fails on an existing `v(id, a, b)`. Give two ways to achieve the change.
- Q2. A report queries `cust_stats_m` and shows 20 orders; the base table has 21. Diagnose and give two fixes (refresh policy, or a different object).
- Q3. A dashboard refresh uses `REFRESH MATERIALIZED VIEW CONCURRENTLY` and fails. List the three most likely causes.

**Intermediate (lab)**
- I1. Build a view `orders_with_customer` joining `orders` and `customers`; show with `EXPLAIN` that `WHERE o.id = 5` uses the orders primary key through the view.
- I2. Create `v_chk` for `orders` with `status = 'pending' WITH CHECK OPTION`; show which updates are rejected.
- I3. Write an `INSTEAD OF INSERT` trigger for a view over `orders JOIN customers` that inserts into both tables (customer by email upsert, then order). Test it.
- I4. For `cust_stats_m`, measure how many buffers are touched by `REFRESH MATERIALIZED VIEW` vs `CONCURRENTLY` (use `EXPLAIN (ANALYZE, BUFFERS)` on the underlying query as a proxy) and record what you can and cannot conclude.

**Schema/design**
- S1. Design the read model for a dashboard showing orders and revenue per category per day for the last 90 days. Choose view vs materialized view vs summary table; define the refresh policy and the age indicator.
- S2. Replace Lesson 24's live-row pattern with a view plus `INSTEAD OF DELETE` that performs a soft delete. List what could go wrong.

**Performance diagnosis**
- D1. A view on three joined tables is slow only when filtered by `customer_id`. Describe the steps you would take: plan of the final query, indexes on join columns, statistics, and whether a materialized view is justified.

**Advanced**
- A1. Explain why `REFRESH MATERIALIZED VIEW CONCURRENTLY` needs a unique index and what it does with differences. State what you cannot conclude about its cost from this lesson.
- A2. A materialized view depends on another materialized view. Describe a safe refresh order and what happens to consumers between the two refreshes.

**Expert**
- E1. A multi-tenant application exposes per-tenant views for reporting. Compare (a) one view per tenant, (b) one shared view with a tenant filter parameterized via a setting, and (c) RLS on the base tables with `security_invoker` views. Discuss privileges, plan quality and operational burden.

**Debugging challenge.** Find at least six problems:

```sql
CREATE VIEW order_report AS
SELECT * FROM orders o JOIN customers c ON c.id = o.customer_id ORDER BY o.placed_at;

CREATE MATERIALIZED VIEW daily_rev AS
SELECT date_trunc('day', placed_at) AS d, sum(total) AS revenue FROM orders GROUP BY 1;

REFRESH MATERIALIZED VIEW CONCURRENTLY daily_rev;   -- run from the web request handler

GRANT SELECT ON order_report TO analyst;            -- analyst must not see customers.email
```

## 11. Interview preparation

**Q1. "View vs materialized view?"** Stored query (always current, inlined) vs stored result (fast reads, stale until refreshed). *Evaluates:* fundamentals.
**Q2. "Does a view improve performance?"** No; it is inlined. Only indexes, better plans or a materialized view change cost. *Evaluates:* accuracy.
**Q3. "What are updatable views?"** Simple single-table views are rewritten to base-table DML; `WITH CHECK OPTION` keeps writes visible; complex views need `INSTEAD OF` triggers. *Evaluates:* depth.
**Q4. "How do you refresh a materialized view without blocking readers?"** `REFRESH MATERIALIZED VIEW CONCURRENTLY` with a unique index and a populated view. *Evaluates:* operations.
**Q5. "How do views relate to security?"** Owner privileges by default; `security_invoker` (PG 15+) uses the caller; row-level security and `security_barrier` need care. *Evaluates:* security awareness.
**Q6. "Why did my view not get the new column?"** `SELECT *` is expanded at creation. *Evaluates:* PostgreSQL specifics.
**Q7. "How do you choose a refresh strategy?"** Acceptable staleness, refresh duration, availability needs, failure handling and monitoring; consider an incremental summary table. *Evaluates:* judgment.
**Q8. "Can a failed refresh corrupt a materialized view?"** No; refresh is transactional and the old contents remain. *Evaluates:* transactional model.

## 12. Practical challenge

Build a **customer dashboard** for Meridian:

1. A view `customer_orders` returning `customer_id, order_count, revenue, last_order_at` for each customer (from `orders`).
2. A materialized view with the same columns and a **unique index**, plus a table recording the last successful refresh.
3. A way to read the data **with its age** (the dashboard must show "as of ...").
4. A refresh procedure (a SQL script or function) that refreshes concurrently and updates the log only on success.
5. Evidence: buffer counts for reading customer 7 through the view and through the materialized view; staleness after inserting an order; behaviour of readers during a plain refresh vs `CONCURRENTLY` (two sessions, `lock_timeout`).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the view and matview pair (without `last_order_at`) for customer 7: **1,539** buffers touched through the view vs **3** through the matview with a unique index; the staleness sequence (20/21/20 with rollback); plain refresh blocks a reader (`lock timeout`) while `CONCURRENTLY` does not (10,000 rows read); the "unique index required" and "not populated" errors. **Not run:** the `last_order_at` column, the refresh log table and the combined procedure; they are yours to build and test.

**Design:**

```sql
CREATE VIEW customer_orders AS
  SELECT customer_id, count(*) AS order_count, sum(total) AS revenue, max(placed_at) AS last_order_at
  FROM public.orders GROUP BY customer_id;

CREATE MATERIALIZED VIEW customer_orders_m AS SELECT * FROM customer_orders;
CREATE UNIQUE INDEX ON customer_orders_m (customer_id);

CREATE TABLE mv_refresh_log (mv text PRIMARY KEY, last_ok timestamptz NOT NULL);

-- read with age
SELECT m.*, l.last_ok AS as_of
FROM customer_orders_m m CROSS JOIN mv_refresh_log l
WHERE l.mv = 'customer_orders_m' AND m.customer_id = 7;
```

Refresh script (run by a scheduler, not by a request handler):

```sql
REFRESH MATERIALIZED VIEW CONCURRENTLY customer_orders_m;
INSERT INTO mv_refresh_log VALUES ('customer_orders_m', now())
  ON CONFLICT (mv) DO UPDATE SET last_ok = excluded.last_ok;
```

If the refresh fails, the script stops before the log update, so the displayed age keeps growing and monitoring (Lesson 50) can alert on it. Scheduling, overlap prevention and alerting live outside SQL; check the `REFRESH MATERIALIZED VIEW` documentation for any restrictions on running it inside functions or transaction blocks, which I did not test.

</details>

## 13. Key takeaways

- A **view** is a stored, **inlined** query: no data, no speed-up; the plan shows only base tables (observed). The caller's filter on a grouping column is pushed below the aggregate, but a missing index still means a full scan (1,539 buffers).
- `SELECT *` is **frozen** at creation; dependencies block drops; `CREATE OR REPLACE VIEW` can only append columns (observed errors for drop, rename and type change).
- **Simple views are updatable**; rows can silently leave the view unless `WITH CHECK OPTION` (observed rejection); aggregate views need `INSTEAD OF` triggers.
- Views run with **owner privileges** by default; `security_invoker` (PG 15+) uses the caller's (observed difference).
- A **materialized view** stores results, is **stale until refreshed** (20 vs 21), refreshes **transactionally**, supports indexes, and is not incremental.
- **Plain refresh blocks readers** (observed lock timeout, `AccessExclusiveLock`); **`CONCURRENTLY`** does not, but needs a unique index and a populated view.
- Choose by **staleness tolerance, refresh cost, availability and monitoring**; keep the last-refresh time yourself.

## 14. References

- PostgreSQL documentation, `CREATE VIEW` (`CHECK OPTION`, `security_invoker`, `security_barrier`, updatable views): <https://www.postgresql.org/docs/current/sql-createview.html>
- Rules and views, updatable views: <https://www.postgresql.org/docs/current/rules-views.html>
- `CREATE MATERIALIZED VIEW`: <https://www.postgresql.org/docs/current/sql-creatematerializedview.html>
- `REFRESH MATERIALIZED VIEW`: <https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html>
- `pg_matviews` system view: <https://www.postgresql.org/docs/current/view-pg-matviews.html>
- `CREATE TRIGGER` (`INSTEAD OF`): <https://www.postgresql.org/docs/current/sql-createtrigger.html>
- Explicit locking (lock modes): <https://www.postgresql.org/docs/current/explicit-locking.html>
- `EXPLAIN`: <https://www.postgresql.org/docs/current/sql-explain.html>
