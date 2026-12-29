---
layout: default
title: "Lesson 55 — OLTP vs OLAP, Warehouses, Star/Snowflake Schemas, Multi-Tenant Architectures"
---

# Lesson 55 — OLTP vs OLAP, Warehouses, Star/Snowflake Schemas, Multi-Tenant Architectures

**Module 19 — Advanced Data Architecture** · Lesson 3 of 3 (closes the module)
**Prerequisites:** [Lesson 23](23_constraints_keys_referential_actions.md) (keys, foreign keys), [Lesson 27](27_views_materialized_views.md) (materialized views), [Lesson 32](32_gin_gist_brin_hash.md) (BRIN), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`), [Lesson 37](37_optimization_prepared_statements.md) (generic plans), [Lesson 48](48_roles_privileges_rls.md) (RLS), [Lesson 53](53_scaling_partitioning_sharding.md) (partitioning, sharding), [Lesson 54](54_cqrs_events_outbox_cdc.md) (CDC, read models).
**Next:** Lesson 56 — Node.js/TypeScript Drivers, Pools, Parameterization and Transactions (see [roadmap](00_roadmap.md)).

**Scope:** how the **shape of the workload** should shape the **shape of the schema**: OLTP versus OLAP access patterns; the **dimensional model** (grain, facts, dimensions, surrogate keys, star versus snowflake, slowly changing dimensions, the unknown member); the classic **fan-out** error; summary tables and BRIN for analytics in PostgreSQL; and **multi-tenant architectures** (shared tables with `tenant_id`, schema per tenant, database per tenant) with the isolation and key-design details I could test. Window functions and analytical SQL were Lessons 19–21, and Lesson 24 introduced multi-tenancy as a design topic; reporting-style queries come back in Lessons 61–64 and the capstones.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on the lab cluster, in a scratch schema `k` and, for the schema-per-tenant test, 200 scratch schemas `k_t1` … `k_t200`. I created one role (`k_app`) for the isolation test. **All of it is dropped** (0 schemas starting with `k`, 0 roles starting with `k_`, the lab extensions unchanged, `wal_level` still `replica`, `postgresql.auto.conf` header only). The warehouse tables are **built from Meridian's data** (reads only); **Meridian's tables were not modified** (still 200,000 orders). Two things were **synthetic**, and I label them where they appear: two extra fact lines and one late fact line that I inserted into the scratch fact table to test history tracking. Results come from single runs on small data; I report **row counts, plan shapes, buffer counts, sizes and error texts, not timings**, so nothing here is a benchmark. Session time zone was `America/Bogota`, which matters for the date keys (section 3.2). Anything from documentation that I did not run is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 53, what did a query that filters on a **non-key** column do on a partitioned table?
2. In Lesson 48, what does an RLS policy do for a role that has no policy at all, and who is exempt?
3. In Lesson 54, what is the difference between a read model that is synchronous and one that is asynchronous?
4. Predict: you join a table of **orders** (one row per order, with a `total`) to a table of **order items** (many per order) and sum `orders.total`. Is the sum right? (Answer in 3.4.)

## 1. OLTP and OLAP: two workloads

| | **OLTP** (transaction processing) | **OLAP** (analytical processing) |
|---|---|---|
| Typical request | read or change a few rows by key | scan and aggregate many rows |
| Concurrency | many short transactions | fewer, long queries |
| Schema | normalized (Lessons 22–26): one fact in one place | denormalized for reading: dimensions around facts |
| Data | current state | history, kept for analysis |
| Optimized for | writes and point reads (indexes) | scans and group-bys (compression, pruning, parallelism) |

This table is **design reasoning**; the lab can show the access-pattern difference on Meridian's `orders` (200,000 rows):

- **OLTP:** `SELECT * FROM orders WHERE id = 123456` used an `Index Scan using orders_pkey` and **7 buffers** in total (`shared hit=5 read=2`).
- **OLAP:** `SELECT status, count(*), sum(total) FROM orders GROUP BY status` read the **whole table**: a `Parallel Seq Scan` with **1,539 shared buffers** (the table has **1,539 pages**, about 12 MB; its primary-key index has 551).

PostgreSQL is a **row store**: a page holds whole rows, so summing one column still reads every page of the table (observed above: all 1,539 pages for a query that needs two columns). Column stores read only the needed columns; PostgreSQL itself does not have one (documented), though extensions and other products do (not run here). So in PostgreSQL, analytical performance comes from **fewer rows to read** (partitioning, BRIN, pre-aggregation), **parallelism**, and **enough memory** (Lesson 47's `work_mem`), not from a different storage engine.

**Mixed workloads (HTAP).** Running heavy reports on the OLTP primary competes with transactions for I/O, memory and locks. Common separations: reports on a **replica** (Lesson 53, with its staleness), a **CDC-fed** copy (Lesson 54), or a separate warehouse database. Which one is a freshness and cost decision, not a technical default.

**ETL and ELT.** The data reaches the warehouse by **extract, transform, load**: transform in an external tool before loading, or load raw data and transform **inside** the database with SQL (ELT). In PostgreSQL the second is natural: staging tables, then `INSERT ... SELECT`, as I do in section 3. (The tools themselves, such as dbt or Airflow, are separate projects, **not run here**.)

## 2. A finding in Meridian's data first

Before modeling, I checked what the sources can support. Meridian's `order_items` (4,001 lines) belong to only **2,000 orders** (`order_id` 1 to 2,000); the other 198,000 orders have **no items**. And the totals do not reconcile:

| Quantity | Value |
|---|---|
| `sum(orders.total)` over all 200,000 orders | 50,992,320.00 |
| `sum(quantity * unit_price)` over all `order_items` | **475,292.66** |
| `sum(orders.total)` for the 2,000 orders that have items | **429,130.00** |

So for the 2,000 orders that have items, **the order total differs from the sum of its items** (429,130.00 versus 475,292.66). The course data is synthetic and `orders.total` is **not derived** from `order_items`; I do not claim this is an error in any real system, but it is exactly the kind of fact a warehouse build must **surface, not hide**: the two numbers answer different questions, and a reconciliation step (Lesson 64) would compare them. In this lesson I build the warehouse from **item lines** (revenue = quantity × unit price) and keep that choice explicit.

## 3. The dimensional model

A **dimensional model** (Kimball style) has:

- a **fact table**: one row per measured event, holding **measures** (numbers you add up) and **keys** to dimensions;
- **dimension tables**: descriptive context (who, what, when, where) used to filter and group.

The first and most important decision is the **grain**: *what does one fact row represent?* Everything else follows. For this lesson: **one row per order line** (`order_id`, `line_no`), the same grain as `order_items`.

### 3.1 Building the star

In the scratch schema, from Meridian's tables:

```sql
CREATE TABLE k.dim_date AS
SELECT to_char(d,'YYYYMMDD')::int AS date_key, d AS date, extract(year FROM d)::int AS year,
       extract(month FROM d)::int AS month, to_char(d,'YYYY-MM') AS year_month,
       extract(isodow FROM d)::int AS iso_dow, (extract(isodow FROM d) >= 6) AS is_weekend
FROM generate_series('2023-12-01'::date, '2024-12-31', '1 day') d;       -- then PRIMARY KEY (date_key)

CREATE TABLE k.dim_product (product_key serial PRIMARY KEY, product_id int NOT NULL, sku text, name text, category text);
CREATE TABLE k.dim_customer (customer_key serial PRIMARY KEY, customer_id int NOT NULL, name text, country text,
                             valid_from timestamptz NOT NULL, valid_to timestamptz, is_current boolean NOT NULL DEFAULT true);
CREATE UNIQUE INDEX ON k.dim_customer (customer_id) WHERE is_current;

CREATE TABLE k.fact_sales (
  order_id bigint NOT NULL, line_no int NOT NULL,
  date_key int NOT NULL REFERENCES k.dim_date, customer_key int NOT NULL REFERENCES k.dim_customer,
  product_key int NOT NULL REFERENCES k.dim_product,
  quantity int NOT NULL, revenue numeric(12,2) NOT NULL, PRIMARY KEY (order_id, line_no));
```

Design points, each a decision you should be able to defend:

- **Surrogate keys** (`product_key`, `customer_key`) are the warehouse's own integers; the source id (`product_id`) is kept as the **business key**. A surrogate lets one customer have several dimension rows over time (3.5) and isolates the warehouse from source key changes.
- **`order_id` and `line_no` stay on the fact** as **degenerate dimensions**: identifiers with no attributes of their own, useful for tracing a fact back to its source.
- **`dim_date`** is generated once, with the attributes people group by (year, month, weekend). A **calendar table** beats `date_trunc` in every query because the grouping logic lives in one place and can hold fiscal calendars and holidays (not built here).
- **Measures are additive** (`quantity`, `revenue`). Non-additive measures (ratios, unit prices) are stored as their parts and computed after summing.

**Reconciliation, always.** After loading the fact table from `order_items`, joined to the current customer version and the product dimension: **4,001 fact rows and `sum(revenue) = 475,292.66`, equal to the source's 475,292.66**. Loading a warehouse without checking such a total is the commonest silent failure (a join that drops or duplicates rows); the check costs one query.

### 3.2 A time-zone note on `date_key`

I computed `date_key` with `to_char(o.placed_at, 'YYYYMMDD')`, which uses the **session time zone** (`America/Bogota`). A load job running in UTC would assign some orders to a different day (the same boundary effect as the partition bounds in Lesson 53). Decide the **business time zone** for dates, put it in the load code explicitly (`placed_at AT TIME ZONE 'America/Bogota'`), and test a row near midnight.

### 3.3 Star versus snowflake

In a **star**, each dimension is one flat table: `dim_product` holds `category` as a column. In a **snowflake**, the dimension is normalized: `dim_product_sf` holds a `category_key` that points to `dim_category`. I built both from the same 60 products and **4 categories**, and ran the same query (revenue by month and category) through each:

- the star query used **two joins** from the fact table (`dim_date`, `dim_product`) in a plan of two `Hash Join`s;
- the snowflake query needs **three** (`dim_category` as well);
- the two result sets were **identical**: an `EXCEPT` between them returned **0 rows**.

So the snowflake saves a little storage and keeps the category in one place, at the cost of an extra join in every query and a harder model for analysts. The usual default is the star; a snowflake is justified by a large, frequently changed hierarchy. (Plan costs and timings: **not measured**.)

### 3.4 Grain errors: the fan-out

Warm-up question 4. Joining orders (order grain) to items (item grain) repeats each order's `total` once per item:

```sql
SELECT sum(o.total) FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.id <= 2000;
```

- the correct sum of those orders' totals: **429,130.00**;
- the sum after the join: **858,273.58** (the join produced **4,001** rows from **2,000** orders);
- summing over `SELECT DISTINCT o.id, o.total ...` first gave **429,130.00** again.

The rule: **a measure can only be summed at the grain where it lives.** In a dimensional model this is why every fact table has **one declared grain** and why you never put an order-level measure (a shipping cost, an order total) on an item-level fact without allocating it (documented practice, not run). The other safeguard is a reconciliation query (3.1) after every change.

### 3.5 Slowly changing dimensions

Customers change country, products change category. What should history say? The standard answers (documented), with the first two tested in spirit:

- **Type 1:** overwrite. History is rewritten: old sales appear under the new country.
- **Type 2:** keep **both** rows; each has `valid_from`, `valid_to`, `is_current`, and facts point at the version that was true when they happened.
- **Type 3:** keep the previous value in an extra column (one level of history; not built).

I implemented **type 2** for customer 282 (country `ES`). To have facts on both sides of a change date, I **added two synthetic fact lines** for this customer after the change point (scratch only; they are not Meridian data: 10.00 and 20.00 revenue):

```sql
BEGIN;
UPDATE k.dim_customer SET valid_to = '2024-01-02', is_current = false WHERE customer_id = 282 AND is_current;
INSERT INTO k.dim_customer (customer_id, name, country, valid_from) VALUES (282, 'Customer 282', 'FR', '2024-01-02');
UPDATE k.fact_sales SET customer_key = <new key> WHERE date_key >= 20240102 AND customer_key = <old key>;   -- as a load job would
COMMIT;
```

Results:

- the dimension now held two rows for customer 282 (**key 282, `ES`, valid to 2024-01-02, not current** and **key 10003, `FR`, current**);
- **"as was"** (country at the time of the sale): `ES` 3 lines / **420.86**, `FR` 2 lines / **30.00**;
- **"as is"** (current country applied to all history, by joining through the current row of the same `customer_id`): `FR` 5 lines / **450.86**.

Both are legitimate; they answer different questions, and a report must say which one it shows. Other observations: the **partial unique index** `(customer_id) WHERE is_current` rejected a second current row (`duplicate key value violates unique constraint "dim_customer_customer_id_idx"`), so the invariant "one current version per customer" is enforced by the database; and **keys no longer equal ids**: after one tracked change (a test I made on another customer) the dimension had **10,001 keys for 10,000 customers**, so `count(DISTINCT customer_key)` overcounts customers; count `customer_id`. Closing the old row and inserting the new one belong in **one transaction** (as above) so no moment exists with zero or two current rows.

### 3.6 Late-arriving dimensions and the unknown member

A fact can arrive before its dimension row. With a foreign key, an insert for product key 9999 failed (`violates foreign key constraint "fact_sales_product_key_fkey"`, `Key (product_key)=(9999) is not present`). The common remedy is an **unknown member** row in each dimension (here `product_key = -1`, `'Unknown product'`, category `unknown`): the fact loads with key −1 (I inserted one such fact: it appeared under category `unknown`, count 1), and a later job corrects it when the real dimension row arrives (documented, not run). The unknown member keeps loads running **and keeps the gap visible**.

## 4. Making analytics cheaper in PostgreSQL

### 4.1 Pre-aggregation

A **summary table** holds results the queries ask for again and again. I built `sales_month (year_month, category, lines, revenue)` from the fact table: **9 rows**, `sum(revenue) = 475,323.66`, equal to the fact table's total at that moment (this includes my 30.00 of synthetic lines).

A **late fact** (my synthetic 100.00 line dated 2023-12-31) shows the maintenance problem. Rather than recompute everything, I **recomputed only the affected month in one transaction** (`DELETE` that month's rows, `INSERT ... SELECT` for that month): the summary then totaled **475,423.66**, again equal to the fact total. Alternatives: a materialized view (Lesson 27; `REFRESH` recomputes everything, `CONCURRENTLY` needs a unique index, Lesson 54), or an incremental job as above. The cost is staleness and one more thing to reconcile.

### 4.2 BRIN for append-ordered facts

Fact tables are usually loaded in time order, which is exactly what **BRIN** (Lesson 32) exploits. On a scratch copy of `orders`, `pg_stats` showed **correlation 1** for both `id` and `placed_at` (physical order equals value order). Index sizes: **BRIN 24 kB, B-tree 4,408 kB**, table **13 MB**. For one month (`placed_at` in May 2024, 22,320 rows) with only the BRIN index:

- `Bitmap Heap Scan` with `Heap Blocks: lossy=256`, `Rows Removed by Index Recheck: 10,960`, **261 buffers** in total;
- without the index (parallel sequential scan): **1,600 buffers**.

BRIN trades precision for size: it returns **blocks that might match** (hence the recheck), and it works only while physical order matches value order; random inserts or updates that move rows destroy that (documented; I did not test degradation). I did not compare against the B-tree plan, so I make no claim about which is faster, only about size and about pages touched versus a full scan.

### 4.3 Partitioning and parallelism

Range partitioning on the fact's date (Lesson 53) gives pruning and cheap retention; **partition-wise** aggregates and joins (Lesson 53, off by default) fit warehouses. Parallel sequential scans appeared on their own in the plans above (`Gather`, `Parallel Seq Scan`); parallel settings and costs were Lesson 47. For extreme analytics, a dedicated columnar engine is the honest answer (not run here).

## 5. Multi-tenant architectures

A **multi-tenant** system serves many customers ("tenants") from one application. The database has to keep their data **separate** and keep one tenant from **hurting** another. Three models:

| Model | Layout | Isolation | Operations |
|---|---|---|---|
| **Shared tables** | every table has `tenant_id` | by policy (RLS) and constraints | one migration; easiest to scale to many small tenants |
| **Schema per tenant** | one schema with the same tables per tenant | by schema and privileges | N migrations; catalog grows |
| **Database per tenant** | a database (or cluster) per tenant | strongest | N of everything; connection and backup overhead |

I tested what the lab can show.

### 5.1 Shared tables: keys must carry the tenant

With `id` as the whole primary key of `customers` and a simple foreign key from `orders.customer_id`, a **tenant 2 order pointing at tenant 1's customer was accepted**: the join returned `order_tenant = 2`, `customer_tenant = 1`. The database cannot know that is wrong. The pattern that makes it **impossible**:

```sql
CREATE TABLE k.c2 (tenant_id int NOT NULL REFERENCES k.tenants, id int NOT NULL, name text, PRIMARY KEY (tenant_id, id));
CREATE TABLE k.o2 (tenant_id int NOT NULL, id int NOT NULL, customer_id int NOT NULL, total numeric,
                   PRIMARY KEY (tenant_id, id),
                   FOREIGN KEY (tenant_id, customer_id) REFERENCES k.c2 (tenant_id, id));
```

With customer 5 existing only in tenant 1, inserting an order for **tenant 2** with `customer_id = 5` failed: `violates foreign key constraint ... Key (tenant_id, customer_id)=(2, 5) is not present in table "c2"`; the same order for tenant 1 succeeded. Also, the same local id (`1`) existed in two tenants (`count(*) = 2`), which is fine: ids are unique **per tenant**. Cost: every key and every foreign key is wider (Lesson 23), and ids are not unique globally (Lesson 53's shard-key point again: `tenant_id` is the natural shard key).

### 5.2 Row-level security as the safety net

I loaded 100,000 orders over 100 tenants, **skewed** on purpose: tenant 1 has **60,000**, tenant 50 has **400**. Policy and role:

```sql
ALTER TABLE k.t_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_iso ON k.t_orders
  USING (tenant_id = current_setting('app.tenant_id')::int)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::int);
-- role k_app (not superuser, not owner) with SELECT, INSERT, UPDATE
```

As `k_app` with `SET app.tenant_id = '50'`: `count(*)` = **400**, `min(tenant_id) = max(tenant_id) = 50`; inserting a row for tenant 51 failed: `new row violates row-level security policy for table "t_orders"`.

The edge cases are the lesson:

- **Setting never made:** `unrecognized configuration parameter "app.tenant_id"` (an **error**, which fails closed but breaks the request).
- **Setting made, then `RESET`:** `invalid input syntax for type integer: ""` (an empty string, again an error, not "no rows").
- With `current_setting('app.tenant_id', true)` and `nullif(..., '')`, a session with no setting saw **0 rows** (fails closed and quietly), and with `app.tenant_id = '1'` it saw **60,000**.
- A **superuser** (and the table owner, unless `FORCE ROW LEVEL SECURITY`; Lesson 48) saw all **100,000**. The migration role and the application role must be different.

As Lesson 48 stressed, the setting is a **client-settable claim**, not a credential: anything that can run `SET` can claim another tenant. With a connection pool (Lesson 50) set it **per transaction** (`SET LOCAL`) and clear it on release, or you can leak one tenant's context to the next request (the Lesson 50 session-state leak, observed there with another setting). RLS is a **backstop** for application bugs; the primary defense is the application never trusting a client-supplied tenant id, and composite keys (5.1).

### 5.3 Skew and indexes

Index design for shared tables puts **`tenant_id` first** (Lesson 31): with an index on `(tenant_id, created_at)`, the query `WHERE tenant_id = X AND created_at >= '2024-06-01'` used a `Bitmap Index Scan` with **both conditions in the index condition**, for the huge tenant 1 and the small tenant 50 alike (same plan shape; at 100,000 rows I could not provoke different plans, so I cannot show skew changing the plan here). With a prepared statement forced to a **generic plan** (`plan_cache_mode = force_generic_plan`, Lesson 37), the plans for tenant 1 and tenant 50 were again the same. When I dropped that index, the plan used the primary key `(tenant_id, id)` for `tenant_id = 50` and applied `created_at` as a **filter** after fetching the tenant's rows. The general risks, documented rather than shown: a generic plan chosen for a small tenant can be wrong for a large one, and **"noisy neighbors"** (one tenant consuming I/O or locks) are not isolated by shared tables at all; per-tenant limits need application controls or separate databases.

### 5.4 Schema per tenant

I created **200 schemas**, each with `orders` (primary key plus an index on `created_at`) and `customers`:

- `pg_class` grew from **513** to **2,313** rows (**+1,800, i.e. 9 per tenant**, counting tables, indexes and their TOAST tables), `pg_namespace` from 7 to **207**, and `pg_attribute` reached **12,081** rows. The catalog grows linearly with tenants, and so do `pg_dump` work and the number of objects vacuum and monitoring must see (documented effects; not measured).
- One schema change means **200 statements** (`tables_to_alter = 200`): a migration runner must loop, handle partial failure, and know which tenants have which version (Lesson 52).
- Tenant routing by `SET search_path = k_t7, public` worked (an insert landed in `k_t7.orders` only), but with `search_path = public`, a plain `SELECT count(*) FROM orders` read **Meridian's `public.orders` (200,000 rows)**: **an unset or mistyped search path silently reads someone else's table**. With schema-per-tenant, never leave `public` objects with tenant-table names, qualify names, or set the path per transaction (and remember Lesson 49's `search_path` hijack).

Per-schema privileges give stronger isolation than RLS (a role simply has no `USAGE` on another tenant's schema; documented, not run). **Database per tenant** gives the strongest isolation and independent backup and restore (Lesson 51), at the price of connections, maintenance and cross-tenant reporting (documented, not run).

### 5.5 Choosing

State the decision as **tenants × size × isolation × operations**: thousands of small tenants point to shared tables; tens of large tenants with different needs point to schema or database per tenant; regulated isolation, per-tenant restores or very uneven sizes point to separate databases; and **mixed models** (shared tables for small tenants, dedicated databases for large ones) are common (documented). Whatever you choose, make the tenant id **part of every key and every index**, and decide how a tenant is **exported, moved and deleted** before you have one that asks.

## 6. Meridian applications

- **Meridian is single-tenant** and OLTP-shaped: normalized tables, point lookups by key. Adding tenancy would put `tenant_id` into every primary key and foreign key (5.1); I did not change it.
- **A reporting layer** for Meridian would be a small star at order-line grain (section 3), with its **declared reconciliation** against `orders.total` (2) as the first deliverable: any dashboard has to say whether "revenue" means item lines or order totals.
- **History:** if Meridian's customers' countries mattered over time, type 2 on `dim_customer` (3.5) would answer "revenue by country at the time of sale".
- **The warehouse could live in the same database** in a separate schema (as here), fed by SQL (ELT) or CDC (Lesson 54), until the load competes with transactions (Lesson 53 replicas, or a separate database).
- **Carried over:** Meridian's 5 unindexed foreign keys (Lesson 52) would matter more as soon as reports join `orders` to `customers`.

## 7. Hands-on

**7.1** Compare buffers for a point lookup and a full aggregate on `orders`; note the table's page count.
**7.2** Check `order_items` coverage and the three totals in section 2.
**7.3** Build `dim_date`, `dim_product`, `dim_customer`, `fact_sales`; reconcile the fact total with the source.
**7.4** Build the snowflake variant of `dim_product`; prove the two results are equal with `EXCEPT`.
**7.5** Reproduce the fan-out and fix it two ways.
**7.6** Implement a type 2 change in one transaction; query "as was" and "as is".
**7.7** Try to insert two current rows for one customer; observe the partial unique index.
**7.8** Insert a fact for a missing product; add an unknown member and load the fact.
**7.9** Build a summary table; recompute one month after a late fact; reconcile.
**7.10** Check `correlation` in `pg_stats`; create a BRIN index; compare size and buffers for a one-month filter.
**7.11** Build shared tables with a simple foreign key and with a composite one; try a cross-tenant insert in each.
**7.12** Create an RLS policy keyed on a setting; test it with a role: set, unset, reset, and as a superuser.
**7.13** Index a skewed tenant table with and without `tenant_id` first; compare plans, including a forced generic plan.
**7.14** Create 200 tenant schemas; count catalog rows before and after; try an unset `search_path`.
**7.15** Drop everything (schemas, role), and verify the counts.

## 8. Incorrect examples

```sql
-- 1. Summing an order-level measure after joining to items
SELECT sum(o.total) FROM orders o JOIN order_items i ON i.order_id = o.id;     -- 858,273.58 instead of 429,130.00
```

```sql
-- 2. A fact table with no declared grain
-- one row sometimes per order, sometimes per line: every sum is a guess
```

```sql
-- 3. Counting dimension rows as entities
SELECT count(*) FROM dim_customer;                  -- counts versions, not customers (10,001 keys, 10,000 customers)
```

```sql
-- 4. Loading a warehouse without reconciling
-- a join that drops or duplicates rows goes unnoticed until someone compares totals
```

```sql
-- 5. Simple foreign key in a shared-table tenant model
FOREIGN KEY (customer_id) REFERENCES customers (id)      -- tenant 2 can reference tenant 1's customer (accepted)
```

```sql
-- 6. RLS policy that errors when the setting is missing or empty
USING (tenant_id = current_setting('app.tenant_id')::int)     -- 'unrecognized configuration parameter' / invalid input ''
```

```sql
-- 7. Tenant setting kept for the whole pooled session
-- the next request on that connection inherits the previous tenant's context
```

```sql
-- 8. Schema per tenant with a stray public table of the same name
SET search_path = public; SELECT count(*) FROM orders;         -- reads another table
```

## 9. Common misconceptions

- "A warehouse is just a big copy of the OLTP schema": it is reshaped around **grain, facts and dimensions** (3).
- "Denormalized means careless": a star is deliberately denormalized and strictly controlled (grain, keys, reconciliation).
- "Star versus snowflake changes the answers": both gave identical results; only joins and maintenance differ (3.3).
- "Slowly changing dimensions are an ETL detail": they decide what history your reports show ("as was" 420.86 / 30.00 versus "as is" 450.86, 3.5).
- "Surrogate keys are overhead": they are what lets one customer have several versions (3.5).
- "A summary table is always better than the fact table": it is faster to read and one more thing to keep correct (4.1).
- "BRIN is a smaller B-tree": it is a different structure that depends on physical order (4.2).
- "RLS makes a shared schema safe by itself": it is a backstop; keys, application logic and role separation come first (5.1, 5.2).
- "Schema per tenant is free isolation": it costs catalog growth, N migrations and `search_path` discipline (5.4).

## 10. Performance and security implications

- **Analytical queries** scan a lot: put them where they cannot starve OLTP (replica, separate database), cap them with `statement_timeout` and a role-level `work_mem` (Lessons 39, 47, 50).
- **Fact tables** grow without bound: partition by date (Lesson 53), index sparingly (every index slows loads), consider BRIN for time-ordered data (4.2).
- **Dimensions are small and hot**: keep them indexed on their keys and analyzed (Lesson 36); statistics on fact foreign keys matter for join estimates.
- **Personal data** in dimensions (names, emails) needs the same retention and masking as the source (Lesson 49); a warehouse often has **broader access** than OLTP, so decide who can read `dim_customer`.
- **Tenant isolation is a security property**: composite keys (5.1), RLS with fail-closed policies (5.2), separate migration and application roles (Lesson 48), and a tested path for **tenant export and deletion** (privacy requests).
- **Schema-per-tenant** multiplies objects (5.4): watch catalog size, `pg_dump` time (not measured) and the number of schemas migrations touch (Lesson 52).
- **Noisy neighbors** in shared tables are not controlled by the database (5.3); use quotas in the application, per-role settings, or separate databases for large tenants.

## 11. Connections

- Lessons 19–21 (window functions, analytical SQL) · Lesson 23 (keys, referential integrity) · Lesson 24 (multi-tenancy basics) · Lessons 25–26 (normal forms and denormalization trade-offs) · Lesson 27 (materialized views) · Lesson 31 (composite and partial indexes) · Lesson 32 (BRIN) · Lesson 35 (`EXPLAIN`) · Lesson 36 (statistics) · Lesson 37 (generic plans) · Lesson 47 (`work_mem`, parallel settings) · Lesson 48 (RLS, roles) · Lesson 49 (`search_path`, sensitive data) · Lesson 50 (pooling, session state) · Lesson 51 (per-database backups) · Lesson 52 (migrations at scale) · Lesson 53 (partitioning, replicas, shard keys) · Lesson 54 (CDC, read models) · Lessons 61–64 (analytical patterns, reconciliation) · Lessons 65–70 (capstones).

## 12. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Give two differences between OLTP and OLAP workloads.
- **B2.** What is the grain of a fact table, and why decide it first?
- **B3.** Name the three tenancy models.

**Predict the output**
- **P1.** `sum(o.total)` over `orders o JOIN order_items i` for orders 1–2000, when the correct total is 429,130.00 and there are 4,001 items. Larger, smaller or equal?
- **P2.** A type 2 dimension has two rows for one customer. What does `count(DISTINCT customer_key)` give compared with `count(DISTINCT customer_id)`?
- **P3.** A shared-table schema has `customers(id PRIMARY KEY)` and `orders(customer_id REFERENCES customers(id))`. Can a tenant 2 order reference a tenant 1 customer?
- **P4.** An RLS policy uses `current_setting('app.tenant_id')::int` and the session never set it. What happens?

**Query correction**
- **Q1.** Rewrite the fan-out query so it sums the order totals correctly.
- **Q2.** `SELECT count(*) FROM dim_customer WHERE country = 'FR'` is used to count French customers on a type 2 dimension. Fix it.
- **Q3.** Rewrite the policy so a session with no tenant setting sees zero rows instead of an error.

**Intermediate**
- **I1.** Design a star schema for support tickets (agents, customers, products, status changes). State the grain and the dimensions, and say which fact type you would use.
- **I2.** Write the load query for `fact_sales` and the reconciliation queries you would run after every load.
- **I3.** Propose the indexes for a shared-table `invoices` table (tenant, date, status) queried per tenant by date range.

**Advanced**
- **A1.** A report needs "revenue by customer segment **at the time of sale**" and "by the **current** segment". Show the dimensional design and both queries.
- **A2.** Compare shared tables with schema per tenant for 5,000 small tenants and for 12 large ones; give a recommendation with the operational consequences.
- **A3.** Design a safe tenant-context mechanism for an application using a connection pool and RLS.

**Debugging challenges**
- **D1.** Revenue on the dashboard is exactly twice the finance report. List the likely causes and the checks, in order.
- **D2.** A customer's historical sales moved from one country to another overnight. What happened in the dimension load?
- **D3.** A support engineer reports seeing another tenant's orders after a deployment. What do you check?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** OLTP: many short key-based reads and writes on normalized, current data. OLAP: fewer long scans and aggregations on denormalized history (section 1: 7 buffers versus 1,539).
**B2.** What one row of the fact represents (here one order line); measures and dimension keys are only meaningful at that grain (3).
**B3.** Shared tables with `tenant_id`, schema per tenant, database per tenant (5).

**P1.** Larger (858,273.58 observed): each order's total repeats once per item (3.4).
**P2.** `count(DISTINCT customer_key)` is larger (it counts versions); `customer_id` counts customers (3.5: 10,001 keys, 10,000 customers).
**P3.** Yes: the simple foreign key checks only the id (observed `order_tenant = 2`, `customer_tenant = 1`, 5.1).
**P4.** An error: `unrecognized configuration parameter "app.tenant_id"` (observed, 5.2).

**Q1.** Aggregate at order grain first: `SELECT sum(total) FROM (SELECT DISTINCT o.id, o.total FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.id <= 2000) s;` or, if items are not needed, `SELECT sum(total) FROM orders WHERE id <= 2000;` (3.4).
**Q2.** Count the current version: `... WHERE country = 'FR' AND is_current` (count of customers whose **current** country is French), or `count(DISTINCT customer_id)` for "ever French" (3.5).
**Q3.** `USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::int)` (observed 0 rows, 5.2).

**I1.** Grain: one row per **status change** of a ticket (a transaction fact), or per ticket with milestone dates (an accumulating snapshot fact); dimensions: date, agent (type 2), customer (type 2), product, status. State the choice and the questions it answers; also decide whether `ticket_id` is a degenerate dimension. (Design, not run.)
**I2.** The load as in 3.1, joining the **current** customer and product dimensions (or by validity interval for history), followed by: row counts versus the source, `sum(revenue)` versus the source (475,292.66 in this lab), count of facts with the unknown member, and facts with no matching dimension (should be none given the foreign keys). (3.1, 3.6.)
**I3.** Primary key `(tenant_id, id)`; an index on `(tenant_id, invoice_date)`; if one status dominates queries, a partial index `(tenant_id, invoice_date) WHERE status = 'open'` (Lesson 31; plans not tested here); keep `tenant_id` first (5.3).

**A1.** Type 2 `dim_customer` with a `segment` column and validity dates (3.5): "at time of sale" joins the fact's `customer_key`; "current" joins through the current row of the same `customer_id` (the observed `450.86` versus `420.86`/`30.00` pattern). (Design built on what ran.)
**A2.** 5,000 small tenants: shared tables (one migration, small catalogs; RLS and composite keys; cap noisy tenants in the application). 12 large tenants: schema or database each (independent backup and restore, per-tenant tuning and migration timing; fewer objects than thousands of schemas). Consequences: schema per tenant for 5,000 tenants means about **9 catalog rows per tenant** (observed with two tables and three indexes, 5.4), so tens of thousands of rows and 5,000 statements per migration. (Reasoning; not run at that scale.)
**A3.** Authenticate the tenant in the application; at the start of each transaction `SELECT set_config('app.tenant_id', $1, true)` (transaction-local), policies that fail closed (`current_setting(..., true)` with `nullif`), a non-owner application role without `BYPASSRLS`, and tests that run requests for two tenants on one pooled connection. (Documented design; the pool-leak mechanism was observed in Lesson 50.)

**D1.** A grain mismatch or a duplicating join (3.4); a dimension with two current rows or an unreconciled type 2 join (3.5); the same file loaded twice (no idempotency, Lesson 54); a summary table that was not rebuilt after a late fact (4.1). Check: reconcile the fact total with the source, look for duplicate `(order_id, line_no)` (the primary key prevents it in this model), and count current rows per customer.
**D2.** The dimension was overwritten (type 1) instead of versioned, or facts were re-pointed to the new key for all dates (3.5). Compare `valid_from`/`valid_to` and the fact keys before and after the load.
**D3.** The tenant setting leaked through a pooled connection or was not set; the role is a superuser/owner or has `BYPASSRLS`; a policy was missing on a new table; a query used a tenant id supplied by the client (5.2, 5.1). Check the role's attributes (`rolbypassrls`), the policies on the table, and how and where the setting is set.

</details>

## 13. Interview preparation

**Q1. "OLTP versus OLAP?"** Workload, schema and storage differ: short keyed transactions on normalized data versus long scans on denormalized history; PostgreSQL is a row store, so analytics rely on reading fewer rows. *Evaluates:* architecture basics.
**Q2. "What is the grain and why does it matter?"** What one fact row represents; measures can be summed only at that grain, and fan-out errors come from mixing grains. *Evaluates:* modeling.
**Q3. "Star versus snowflake?"** Flat dimensions (fewer joins, some redundancy) versus normalized (less redundancy, more joins); same answers. *Evaluates:* trade-offs.
**Q4. "What is a slowly changing dimension?"** How attribute changes are recorded: overwrite (1), versions with validity (2), previous-value column (3); the choice defines what history reports show. *Evaluates:* history handling.
**Q5. "How do you verify a warehouse load?"** Reconcile row counts and totals with the source and check for unknown members and orphans. *Evaluates:* data quality.
**Q6. "How do you design keys for a multi-tenant shared schema?"** `tenant_id` in every primary key and foreign key, so cross-tenant references are impossible. *Evaluates:* integrity.
**Q7. "Is row-level security enough for tenant isolation?"** No: it is a backstop; the setting is a claim, pooled sessions can leak it, owners and superusers bypass it. *Evaluates:* security.
**Q8. "Shared tables, schema per tenant or database per tenant?"** By tenant count, size, isolation and operations; mixed models are common; consider migrations, catalog growth and noisy neighbors. *Evaluates:* judgment.

## 14. Practical challenge

On a scratch schema build a **small sales warehouse and a tenant-safe order store** from Meridian's data:

1. Declare the grain; build `dim_date`, `dim_product`, `dim_customer` (type 2) and `fact_sales`; load from Meridian; reconcile totals and row counts with the source; **report the mismatch between `orders.total` and the sum of items** and say which one your "revenue" uses.
2. Build the snowflake variant for one dimension; prove equal results.
3. Reproduce a fan-out error and show two fixes.
4. Make a type 2 change and show "as was" and "as is"; show the database rejecting a second current row.
5. Add an unknown member and load a fact for a missing dimension row.
6. Build a monthly summary table; apply a late fact and recompute only one month; reconcile.
7. Compare BRIN and B-tree sizes and a one-month query's buffers on a copy of `orders`.
8. Build a tenant-safe schema with composite keys; show the cross-tenant insert failing; add an RLS policy that fails closed; test it with a non-owner role, including unset and reset settings.
9. Create 20 tenant schemas; count catalog rows per tenant; write the migration loop; show an unset `search_path` pitfall.
10. A one-page decision memo: which tenancy model and why, how reports are served, and what you reconcile after each load.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the OLTP and OLAP access pattern buffers; the three-totals check; the star (dimensions, fact, reconciliation to 475,292.66) and snowflake with an `EXCEPT` equality check; the fan-out and two fixes; a type 2 change with "as was" and "as is" and the partial unique index; the unknown member and a blocked orphan fact; the summary table with a one-month recompute; BRIN versus B-tree size and a BRIN-only plan versus a sequential scan; simple versus composite tenant keys; RLS with a non-owner role (set, unset, reset, missing-ok, superuser); plans for a skewed tenant table with and without a tenant-first index and with a forced generic plan; 200 tenant schemas with catalog counts and the `search_path` pitfall.

**Not run:** an actual ETL or ELT tool; a columnar engine or extension; the B-tree plan comparison for the BRIN query; BRIN degradation under random writes; type 3 dimensions and accumulating snapshot facts; an allocation of order-level costs to items; per-schema privileges and `FORCE ROW LEVEL SECURITY` in this lesson (Lesson 48 ran both); database per tenant; noisy-neighbor limits; `SET LOCAL` through a real pool; any timing, throughput or `pg_dump` measurement.

A good answer: states the grain before building; reconciles every load (and names the `orders.total` versus item-sum difference instead of hiding it); counts customers by business key, not surrogate key; keeps type 2 changes in one transaction with a database-enforced single current row; makes `tenant_id` part of every key; uses policies that fail closed and separate roles; and quotes **your own** observed numbers (expect them to differ).

</details>

## 15. Key takeaways

- A point lookup on `orders` used **7 buffers**; a full aggregate read **1,539** (every page). PostgreSQL is a row store, so analytics rely on reading fewer rows, not on reading fewer columns.
- Meridian's `order_items` cover only **2,000 of 200,000 orders**, and for those orders **`orders.total` (429,130.00) differs from the item sum (475,292.66)**: a warehouse must surface such gaps.
- The star built from order lines reconciled exactly (**4,001 rows, 475,292.66**). A snowflake variant (**4 categories** over 60 products) gave **identical** results (`EXCEPT` returned 0 rows) with one more join.
- **Fan-out:** summing `orders.total` after a join to items gave **858,273.58** instead of **429,130.00** (4,001 joined rows from 2,000 orders).
- Type 2: a second current row was rejected by a **partial unique index**; "as was" gave `ES` 3 lines / 420.86 and `FR` 2 lines / 30.00, "as is" gave `FR` 5 lines / 450.86; surrogate keys outnumber customers (10,001 keys for 10,000 customers), so count business keys.
- An FK on a missing product failed; an **unknown member** (`-1`) lets the load continue and keeps the gap visible.
- Summary table: recomputing **one month** after a late fact kept the table equal to the fact total (475,423.66). BRIN: **24 kB versus 4,408 kB** for a B-tree on a table with correlation 1; a one-month BRIN query touched **261 buffers** versus **1,600** for a sequential scan.
- Shared tables: a simple foreign key **accepted** a tenant 2 order pointing at tenant 1's customer; the composite `(tenant_id, customer_id)` foreign key **rejected** it. RLS with a non-owner role showed **400** rows for tenant 50 and rejected a tenant 51 insert; an unset setting errored (`unrecognized configuration parameter`), a reset one errored (`invalid input syntax ... ""`), a `missing_ok` + `nullif` policy returned **0** rows; a superuser saw **100,000**.
- At 100,000 rows with tenants of 60,000 and 400 rows, plans did not differ (same bitmap scan, also under a generic plan); without `tenant_id` first, `created_at` became a filter.
- 200 tenant schemas added **1,800 `pg_class` rows (9 per tenant)** and 200 statements per migration; with `search_path = public`, `SELECT count(*) FROM orders` read Meridian's **200,000-row** table.

## 16. References

- Dimensional modeling (Kimball Group techniques, separate resource, **not run here**): <https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/>
- Row-level security: <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>; `CREATE POLICY`: <https://www.postgresql.org/docs/current/sql-createpolicy.html>; `current_setting` / `set_config`: <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET>
- Schemas and the schema search path: <https://www.postgresql.org/docs/current/ddl-schemas.html>
- BRIN indexes: <https://www.postgresql.org/docs/current/brin.html>; index types: <https://www.postgresql.org/docs/current/indexes-types.html>
- Foreign keys and constraints: <https://www.postgresql.org/docs/current/ddl-constraints.html>; partial indexes: <https://www.postgresql.org/docs/current/indexes-partial.html>
- Materialized views: <https://www.postgresql.org/docs/current/rules-materializedviews.html>; `REFRESH MATERIALIZED VIEW`: <https://www.postgresql.org/docs/current/sql-refreshmaterializedview.html>
- Parallel query: <https://www.postgresql.org/docs/current/parallel-query.html>; `generate_series`: <https://www.postgresql.org/docs/current/functions-srf.html>
- Table partitioning: <https://www.postgresql.org/docs/current/ddl-partitioning.html>; system catalogs (`pg_class`, `pg_namespace`, `pg_stats`): <https://www.postgresql.org/docs/current/catalogs.html>, <https://www.postgresql.org/docs/current/view-pg-stats.html>
- ELT tooling such as dbt <https://www.getdbt.com> (separate project, **not run here**)
