---
layout: default
title: "Lesson 57 — ORMs, Query Builders, N+1 and Raw SQL Trade-offs"
---

# Lesson 57 — ORMs, Query Builders, N+1 and Raw SQL Trade-offs

**Module 20 — SQL in Real Software Engineering** · Lesson 2 of 3
**Prerequisites:** [Lesson 35](35_explain_and_cost_model.md) (reading plans), [Lesson 37](37_optimization_prepared_statements.md) (prepared statements), [Lesson 38](38_transactions_acid.md) (transactions), [Lesson 49](49_injection_secure_functions_encryption.md) (injection), [Lesson 52](52_migrations_operations_troubleshooting.md) (the unindexed foreign keys we found), [Lesson 55](55_oltp_olap_dimensional_modeling.md) (join fan-out), [Lesson 56](56_node_typescript_drivers_pools.md) (the `pg` driver, types, pools, transactions).
**Next:** Lesson 58 — Migrations, Idempotency, Retries, Integration Testing and Supabase (see [roadmap](00_roadmap.md)).

**Scope:** what sits between your code and the SQL. A **query builder** (Kysely, Knex) composes SQL strings and parameters; an **ORM** (Drizzle's relational API here) also maps tables to objects and can load relations for you. We measure what they actually send: the **N+1 problem** (and four ways out), the **SQL a relational query emits**, why an **index on the foreign key** matters either way, **join fan-out**, **type mapping**, **raw SQL escape hatches** and their injection risk, **transactions**, **bulk-insert limits** and **pagination**. We end with a decision guide. This is **not a library comparison for picking a winner**: it is a way to check any layer's output.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, **[Node]** for runtime behavior, and **[lib]** for behavior of a specific library version.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** (the lab cluster, Unix socket, user `postgres`, `trust`) by TypeScript scripts I ran with **Node.js v22.23.5** and `tsx`, using **`pg` 8.23.1, `kysely` 0.29.9, `drizzle-orm` 0.45.4 and `knex` 3.3.0**, installed in a scratch directory **outside the course folder** and deleted afterwards. **Prisma was not installed or run**; statements about Prisma or other ORMs are **documented, not run** and you should check the docs for your version. Side effects, all reversed: **the cluster was found stopped after a long pause in the course and I restarted it with the lab's start script before this lesson (data intact)**; a scratch schema `k` (dropped; it held copies of `orders` and `customers` for the index comparisons and the test tables); no server setting changed; Meridian's own tables were only read (still 200,000 orders). **Statement counts** come from a small wrapper I put around `pg.Client.prototype.query` that records every statement sent (excluding `BEGIN`/`COMMIT`/`ROLLBACK`/`SAVEPOINT`); my first run also counted a driver-internal `select version()` for Knex, which I excluded and reran. I first tried to count buffers with `pg_stat_database`; those numbers were inconsistent, so **I discarded them and used `EXPLAIN (ANALYZE, BUFFERS)` instead**. Everything is a single run; I report **counts, buffers and plan shapes, not durations**, so nothing here is a benchmark and I made **no round-trip or latency measurement** (the connection is local).

---

## 0. Retrieval warm-up

1. In Lesson 56, which JavaScript type does `pg` return for `numeric`, and why?
2. In Lesson 49, which part of a query can never be a parameter?
3. In Lesson 52 we found five foreign keys without an index. What does that mean for `WHERE customer_id = 7` on `orders`?
4. Predict: you load 50 customers and then run one query per customer for its orders. How many statements is that? (Answer in 2.)

---

## 1. Four layers between your code and SQL

| Layer | You write | It does | Example here |
|---|---|---|---|
| **Driver** | SQL text + values | transport, type parsing, pooling (Lesson 56) | `pg` |
| **Query builder** | typed method calls | composes SQL and parameters; you still think in tables, joins and columns | Kysely, Knex |
| **ORM / relational layer** | schema objects, relations | also maps rows to objects and can load **relations** in one call | Drizzle `db.query.customers.findMany({ with: { orders: true } })` |
| **Raw SQL escape hatch** | SQL fragments inside the above | whatever you type | Kysely `sql`…``, Drizzle `sql`…`` |

**[lib]** All four ran over the same `pg` driver here, so everything from Lesson 56 still applies: the types the driver returns, the pool, the one-connection-per-transaction rule. A higher layer adds convenience; it **does not remove** the need to know what SQL leaves the process. The skill of this lesson is **looking at the SQL** and counting what it does.

Concepts you will meet in other ORMs, **documented, not run**: an *identity map* (one object per row per session), a *unit of work* (collected changes flushed together), *lazy loading* (a relation is fetched when first touched; the classic source of N+1) and *eager loading* (relations fetched up front). Which of these exist depends on the library.

---

## 2. The N+1 problem

**N+1:** one query for a list (the "1"), then one query **per row** for a related thing (the "N"). It is usually invisible in the code, because the loop looks innocent and each query is fast.

I loaded the first **50 customers** (ids ≤ 50; they own **1,000 orders**) with their orders, six ways, counting the statements sent:

```text
raw N+1 loop                  {"statements":51,"orders_returned":1000}
raw batch (= ANY)             {"statements":2,"orders_returned":1000}
raw join (one statement)      {"statements":1,"orders_returned":1000}
drizzle: loop of selects      {"statements":51,"orders_returned":1000}
drizzle: relational query     {"statements":1,"orders_returned":1000}
kysely: jsonArrayFrom         {"statements":1,"orders_returned":1000}
knex: join                    {"statements":1,"orders_returned":1000}
```

(All returned **1,000 orders**; I compared the counts, not every field.) The **loop is 51 statements in raw `pg` and in Drizzle alike**: the library did nothing wrong, the *code* issued a query per customer. The fixes:

1. **One join** (1 statement). Fastest to write, but the result is **one row per order** with the customer columns repeated, and it multiplies when you join more than one level (section 4).
2. **Batch with `= ANY($1)`** (2 statements, the "dataloader" pattern): load customers, then `WHERE customer_id = ANY($1::int[])` with their ids, and group in the application. Row counts stay small and no repetition; costs one extra round trip. **[Standard]** SQL, **[PG]** array syntax (Lesson 56, 2.3).
3. **A relational query** (Drizzle `with`, 1 statement) or **JSON aggregation** (Kysely `jsonArrayFrom`, 1 statement): the *database* builds the nested structure.
4. **Fix it at the access pattern**: do you need orders for all 50 customers at all, or a count, or only the latest order? Often the right fix is to **ask a smaller question** (an aggregate; Lesson 12) rather than load children.

### 2.1 Fewer statements is not the same as less work

The next section shows why "1 statement" can still do 50 scans.

---

## 3. The SQL the layers emit

### 3.1 What I captured

```text
drizzle (db.query.customers.findMany with orders)  — truncated at 420 characters in my output:
select "customers"."id", "customers"."name", "customers"."email", "customers"."country",
       "customers"."created_at", "customers_orders"."data" as "orders"
from "customers" "customers"
left join lateral (select coalesce(json_agg(json_build_array("customers_orders"."id",
     "customers_orders"."customer_id", "customers_orders"."status", "customers_orders"."total",
     "customers_orders"."placed_at")), '[]'::json) as "data" from ...

kysely (jsonArrayFrom):
select "customers"."id", "customers"."name",
       (select coalesce(json_agg(agg), '[]')
          from (select "orders"."id", "orders"."total" from "orders"
                where "orders"."customer_id" = "customers"."id") as agg) as "orders"
from "customers" where "customers"."id" <= $1

knex (leftJoin):
select "customers"."id", "orders"."id" as "order_id" from "customers"
left join "orders" on "orders"."customer_id" = "customers"."id" where "customers"."id" <= $1
```

Both "one-statement" relational styles use a **correlated subquery / `LEFT JOIN LATERAL`** that is **executed once per customer** (Lesson 16 covers correlated subqueries, Lesson 35 reads plans). Read the plan, not the statement count.

### 3.2 The plans, on Meridian as it is (no index on `orders.customer_id`)

`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)`, same logical work:

```text
one customer (customer_id = 7):   Seq Scan on orders (rows=20), Rows Removed by Filter: 199980, Buffers: shared hit=1539
batch (= ANY, 50 ids):            Parallel Seq Scan on orders under a Gather, Buffers: shared hit=1542 in total
plain join:                       Hash Right Join, Seq Scan on orders (rows=200000), Buffers: shared hit=1542
lateral / correlated (ORM, Kysely):  Seq Scan on orders (rows=20 loops=50), Buffers: shared hit=76950 on that scan
```

**Reading it:** the whole `orders` table is **1,539 pages**. The join and the batch read it **once** (about 1,540 buffers). The loop and the "one statement" lateral/correlated form read it **50 times**: 50 × 1,539 = **76,950** buffers. So the Drizzle `with` and Kysely `jsonArrayFrom` queries **removed 50 round trips but not 50 scans**: they moved the loop **inside** the database. This is the Lesson 52 finding showing up in application code: `orders.customer_id` has **no index**.

### 3.3 The same shapes with an index (on a scratch copy)

I copied `orders` and `customers` into schema `k` (the copy is **1,600 pages**, not 1,539, because it is freshly packed) and compared before and after `CREATE INDEX ON k.orders (customer_id)`:

```text
correlated subquery, no index:        Buffers: shared hit=80006  (50 × 1,600 = 80,000 on the scan)
correlated subquery, with the index:  Bitmap Heap Scan ... loops=50, Buffers: hit=1098 read=2 on that node
one customer with the index:          Bitmap Index Scan (2 buffers) + Bitmap Heap Scan, Buffers: shared hit=22 in total
```

With the index, the 50-iteration form drops from **about 80,000 buffers to about 1,100**, and **one** single-customer query costs **22 buffers** (50 of them ≈ 1,100, the same work). So once the foreign key is indexed, the buffer cost of the N+1 loop and the lateral form is **similar**; what the loop still adds is **50 round trips and 50 statement executions**, which I **did not measure** (local socket, no latency). The two fixes are **independent**: *index the foreign key* (the work per lookup), *and* *remove the per-row statements* (the number of lookups and round trips). Doing only one can still leave you slow.

**[PG]** PostgreSQL does **not** create an index for a foreign key's referencing column automatically (Lesson 23); the primary key side is indexed, the child side is not.

---

## 4. Join fan-out through an ORM

A join returns **one row per match**. Eager loading with joins multiplies rows at each level. In Meridian, `orders` joined to `order_items` for orders 1–2000 returned:

```text
join rows 4001 | distinct orders 2000 | sum(o.total) over the join 858273.58 | sum over orders directly 429130.00
```

**4,001 rows for 2,000 orders**, and a naive `sum(orders.total)` over the join gives **858,273.58 instead of 429,130.00**: the same Lesson 55 fan-out, now caused by whatever the layer's `JOIN` returns. A relational layer that **uses JSON aggregation** (section 3.1) sidesteps row multiplication in the result, at the cost of building JSON in the database; one that **uses several queries** (like batching) does too. A layer that joins and **de-duplicates in the client** must be trusted to do it correctly, and **aggregates computed over a joined result are your responsibility**.

**Rule:** if a query combines a parent with **two** independent child collections in one `JOIN`, the rows multiply **per combination** (Lesson 55). Load each collection separately, or aggregate each in a subquery first. (I demonstrated the two-level case above; the two-sibling case is **reasoned from the join rule, not run here**.)

---

## 5. Types through the layers

Lesson 56 showed what `pg` returns; the layers can **change** it. In Drizzle 0.45.4 against PostgreSQL 16.15:

```text
stored in PostgreSQL (big_num / big_bi)  {"a":"9007199254740992","b":"9007199254740993","m":"10.10"}
drizzle bigint mode number               number 9007199254740992
drizzle bigint mode bigint               bigint 9007199254740993
drizzle numeric                          string 10.10
drizzle timestamptz                      true 2024-03-01T12:00:00.000Z
relational query row                     total: string, id: number, placed_at: object
```

- **`bigint({ mode: 'number' })`** gives a JavaScript `number`: exact only up to 2^53. I tried to store `9007199254740993`; **JavaScript turned the literal into `…992` before the library saw it**, so PostgreSQL stored `…992`. **`mode: 'bigint'`** kept `…993` and returned a JavaScript `bigint`. Choose the mode **per column** by the largest value it can hold.
- **`numeric` stays a string** (`'10.10'`): good for money, but the type is `string` and you must convert or use a decimal library on purpose.
- **`timestamptz` becomes a `Date`**, correct as an instant; `date` columns still need Lesson 56's care (**[lib]** I did not rerun the `date` case through Drizzle).

**A schema in code is a claim, as in Lesson 56.** The library's schema object tells TypeScript what to expect; it does **not** check the database. If the real column is `numeric` and your schema says `integer`, the types compile and the values may be wrong (**reasoned, not run**). A migration tool or introspection (Lesson 58) is what keeps the two in step.

---

## 6. Raw SQL escape hatches

Every layer lets you drop to SQL. Two forms look alike and are **opposites**:

```text
kysely sql`` template (value is a parameter)   [{"n":"0"}]   sent text: SELECT $1::text AS v
kysely sql.raw(evil)                           [{"n":"2"}]   <- injected
drizzle sql`` template (value is a parameter)  [{"n":"0"}]
drizzle sql.raw(evil)                          [{"n":"2"}]   <- injected
```

The hostile string was `x' OR '1'='1`. Used inside a **tagged template**, it travelled as a **parameter** (`$1`) and matched **0** rows. Passed to **`sql.raw`**, it was pasted into the SQL text as `id::text = 'x' OR '1'='1'` and matched **both rows**. The rule is Lesson 49's: **values go as parameters; `raw` is for trusted constants only**.

Identifiers have their own helpers. `sql.table('k.acct')` produced `"k"."acct"`. `sql.ref('id"; DROP TABLE x; --')` produced a **quoted identifier** `"id""; DROP TABLE x; --"` and PostgreSQL answered `42703 column ... does not exist`. So the helper **quotes safely** (no injection) but is **not an allow-list**: a user could still name another real column. Identifiers from users still need an allow-list (Lesson 56, 2.2).

**Where raw SQL is the right tool:** window functions the builder does not model, `INSERT ... ON CONFLICT` variants, `unnest`-based bulk inserts (section 8), `WITH` / recursive CTEs (Lesson 17), `FOR UPDATE SKIP LOCKED` queues (Lesson 43), `EXPLAIN`, `COPY`, and **reports** (Lesson 55). Keep raw SQL in **named, tested functions**, typed at the boundary (Lesson 56, 1.3).

---

## 7. Transactions in ORMs and builders

Both Drizzle and Kysely ran a failed transfer (a `CHECK (bal >= 0)` violation, `23514`, constraint `acct_bal_check`) and **rolled back both updates**:

```text
drizzle transaction rollback   [{"id":1,"bal":100},{"id":2,"bal":100}]   failed with 23514 acct_bal_check
kysely transaction rollback    [{"id":1,"bal":100},{"id":2,"bal":100}]   failed with 23514 acct_bal_check
```

The callback gets a **transaction handle** (`tx`). **Only statements on `tx` are in the transaction.** I wrote the failing case: inside `db.transaction(async tx => {...})`, one update through `tx` and one through the **outer `db`**, then `throw new Error('boom')`:

```text
using db (not tx) inside a transaction   [{"id":1,"bal":100},{"id":2,"bal":110}]
```

The `tx` update (`bal - 10` on account 1) **rolled back**; the `db` update (`bal + 10` on account 2) ran on **another pooled connection and committed**. **Money was created** (account 2 gained 10 with no matching debit). The library cannot stop this: the outer `db` is just another way to reach the pool (Lesson 56, 4.2 is the same mistake with `pool.query`). Name the handle so it is hard to confuse (`tx`, never reuse `db` inside), and consider a lint rule.

Retries on `40001`/`40P01` (Lesson 56, 4.4) must still wrap the **whole** `db.transaction(...)` call; I did **not** re-run the retry wrapper through these libraries (**documented pattern, not run**).

---

## 8. Bulk writes and the parameter limit

A multi-row `INSERT ... VALUES (...), (...)` sends **one parameter per value**. The protocol limit is **65,535 parameters** per statement (Lesson 56 measured 65,535 ok, 65,536 failed). Through the layers:

```text
drizzle insert 20000 rows x 3 cols   {"inserted":20000,"statements":1,"params":60000}
drizzle insert 25000 rows x 3 cols   ERROR  08P01 bind message has 9464 parameter formats but 0 parameters
kysely insert 25000 x 3              ERROR  08P01 bind message has 9464 parameter formats but 0 parameters
chunked, 10,000 rows x 3 cols        {"statements":3,"rows":25000}
unnest in one statement              {"rows":100000,"statements":1}
```

**25,000 rows × 3 columns = 75,000 parameters**, and `75,000 − 65,536 = 9,464`: the error's number is the count **wrapped around a 16-bit field**, which matches the protocol's documented 16-bit parameter count (**documented, not run**: I did not read the protocol bytes). The error does **not** say "too many parameters", so it looks like a driver bug when it is a size problem. Nothing was inserted by the failing calls (the table held exactly 1 + 20,000 + 100,000 = **120,001** rows afterwards).

Fixes: **chunk** the rows (here 10,000 × 3 = 30,000 parameters per statement), or **send arrays and `unnest`** in raw SQL: `INSERT ... SELECT * FROM unnest($1::int[], $2::numeric[])`, one parameter **per column**, any number of rows (100,000 rows in one statement above). For very large loads `COPY` is the tool (**not run here**). Remember to put chunked inserts **in one transaction** if they must succeed together (Lesson 39).

---

## 9. Pagination through a builder

Builders make `limit/offset` easy and keyset pagination awkward. On a scratch copy with an index on `(placed_at, id)`:

```text
OFFSET 150000 LIMIT 20   Index Only Scan ... actual rows=150020, Buffers: shared hit=1 read=577   (578)
keyset: WHERE (placed_at, id) > (cursor) ORDER BY placed_at, id LIMIT 20
                         Index Only Scan ... actual rows=20,     Buffers: shared hit=2 read=2     (4)
```

`OFFSET` **reads and discards** every skipped row (150,020 index entries here); keyset starts at the cursor and reads 20. (The cursor I used sat at row 153,509, not 150,000, so the two queries are **not the same page**; this compares the **shape** only, and `read` counts depend on what was cached.) Keyset needs a **unique tiebreaker** (`id`) and a **row-value comparison** `(a, b) > ($1, $2)`: **[Standard]** SQL, supported by PostgreSQL. Whether a given builder expresses a row-value comparison natively, or you need a raw fragment or an expanded `OR` form, depends on the library (**not run**; check yours).

---

## 10. Choosing: a decision guide

This is **engineering guidance, not a measured result**.

- **ORM / relational layer** fits CRUD-heavy code over a stable schema: less boilerplate, typed rows, relations loaded in one call. Risks: hidden SQL, N+1 by lazy loading or loops, schema drift, and a tendency to avoid features the layer does not model.
- **Query builder** fits teams that think in SQL but want composition and types: you see the joins. Risks: you must still avoid N+1 and map types yourself.
- **Raw SQL (with a thin typed wrapper)** fits reports, hot paths, bulk work and anything using PostgreSQL-specific features. Risk: more code, and types are claims (Lesson 56).
- **Mixed is normal.** Use the high-level layer for simple CRUD, raw SQL for the 5% that matters, behind one repository module.

**Questions to ask of any layer:** What SQL does it send for this call (log it)? How many statements per request? Which column types does it return and where is bigint/numeric/date decided? Does it use the transaction handle everywhere inside a transaction? What happens at 100,000 rows (bulk, pagination, memory)? How do migrations and the code schema stay in sync (Lesson 58)?

**Make N+1 visible:** in tests, **count statements** per request (as the wrapper here does) and assert a ceiling; in production, watch statement counts and `pg_stat_statements` (Lesson 50) for one statement with a very high call count. (The test-ceiling idea is a **design suggestion, not run beyond the counting wrapper**.)

---

## 11. Meridian applications

- **Customer page with orders** (section 2): batch or relational query, **after** indexing `orders.customer_id` (the 5 unindexed foreign keys from Lesson 52 are still open; I did not fix them in the lab).
- **Order totals** (Lesson 55): `orders.total` differs from the item sum (429,130.00 vs 475,292.66); an ORM relation that sums over joined items inherits the fan-out in section 4.
- **Money and ids:** `orders.total` is `numeric` (string in JavaScript) and `orders.id` is `bigint`: decide the Drizzle/Kysely column mode once (section 5).
- **Import jobs:** `unnest` or chunking for bulk loads (section 8), not a single giant `VALUES`.
- **Lists in the UI:** keyset pagination on `(placed_at, id)` (section 9).

---

## 12. Hands-on

**12.1** Add the counting wrapper from the lesson's description to a scratch project and run the 50-customer load as a loop, a batch and a join; print the statement counts.
**12.2** Print the SQL your builder or ORM emits for a relational query (`.compile()`, `.toSQL()` or logging).
**12.3** `EXPLAIN (ANALYZE, BUFFERS)` the emitted SQL on Meridian; note the loops and buffers.
**12.4** In a scratch schema, copy `orders`, add an index on `customer_id`, and repeat 12.3.
**12.5** Join `orders` to `order_items` and compare `count(*)`, `count(DISTINCT o.id)` and the sum of `o.total`.
**12.6** Read a bigint beyond 2^53 through your layer in each available mode.
**12.7** Pass a hostile string to a parameterized template and to a `raw` template; compare results.
**12.8** Make a failing transaction through the layer; then run one write through the outer handle and see which one survives.
**12.9** Insert enough rows to exceed 65,535 parameters; read the error; fix it with chunks and with `unnest`.
**12.10** Compare `OFFSET` and keyset at the same logical position with `BUFFERS`.
**12.11** Clean up: drop the scratch schema and uninstall the scratch packages.

---

## 13. Incorrect examples

| Code | Problem | Fix |
|---|---|---|
| `for (const c of customers) await db.select().from(orders).where(eq(orders.customerId, c.id))` | **51 statements** (measured) | batch with `inArray`/`= ANY`, a join, or a relational query |
| `db.query.customers.findMany({ with: { orders: true } })` and no index on `orders.customer_id` | one statement, **50 scans** (76,950 buffers) | index the foreign key (Lesson 52) |
| `` sql`... '${sql.raw(userInput)}'` `` | injection (2 rows matched) | `${userInput}` as a parameter |
| `db.transaction(async tx => { await db.update(...) })` | the write is **outside** the transaction (balance 110 created) | use `tx` for every statement |
| `bigint({ mode: 'number' })` for an unbounded id | precision lost above 2^53 | `mode: 'bigint'` or keep the id as a string |
| `db.insert(t).values(hugeArray)` | **75,000 parameters** → opaque `08P01` error | chunk or `unnest` |
| `OFFSET n` for deep pages | reads and discards n rows (150,020 entries) | keyset with a tiebreaker |
| `sum(o.total)` after joining items | fan-out: 858,273.58 vs 429,130.00 | aggregate before joining |

---

## 14. Common misconceptions

- "ORMs are slow": **not measured here**; what the measurements show is that the **SQL and the access pattern** decide the work (51 vs 1 statements, 76,950 vs about 1,540 buffers).
- "One statement means no N+1": the lateral/correlated form ran the inner query **50 times** (loops=50).
- "The ORM handles the database for me": it handled mapping; indexes, types, limits and transaction scope were still mine.
- "`raw` is just the escape hatch": it is also the injection hatch (matched 2 rows).
- "A transaction callback makes everything inside atomic": only calls on `tx` are (balance 110).
- "A schema in TypeScript is the database schema": it is a **claim** (section 5).
- "Query builders prevent N+1": they only build the query you write.

---

## 15. Performance and security implications

- **Count statements per request** and cap them; N+1 grows with data, so it is often fine in development and bad in production.
- **Index foreign keys you filter or join on** (Lesson 52; measured 80,000 → about 1,100 buffers on the scratch copy).
- **Prefer batching or JSON aggregation** over per-row loads, and read the plan of whatever the layer emits.
- **Watch row multiplication** in eager loading; aggregate before joining (section 4).
- **`raw` and `sql.raw` are injection points**; use tagged-template parameters and identifier helpers plus allow-lists.
- **Least privilege:** the ORM's role should not be the owner or a superuser (Lesson 48); migration tooling uses a different role than the running app (Lesson 58).
- **Log emitted SQL in development**; in production log statement counts and slow statements, **not** parameter values for personal data (Lesson 49).
- **Bulk operations:** chunk or `unnest`, inside a transaction when they must be all-or-nothing, with a statement timeout (Lesson 56).

---

## 16. Connections

- Lesson 12 (aggregates) · Lesson 16 (correlated subqueries) · Lesson 17 (CTEs) · Lesson 23 (foreign keys) · Lessons 30–34 (indexes) · Lesson 35 (reading plans) · Lesson 37 (prepared statements) · Lesson 38 and 39 (transactions) · Lesson 43 (queue patterns) · Lesson 48 (roles) · Lesson 49 (injection) · Lesson 52 (the unindexed foreign keys) · Lesson 55 (fan-out) · Lesson 56 (driver, types, pools, retries) · Lesson 58 (migrations, retries, integration tests).

---

## 17. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Define N+1 and say where the "1" and the "N" come from.
- **B2.** Name three ways to remove an N+1 and one cost of each.
- **B3.** What does `sql.raw` do differently from a tagged-template `${value}`?

**Predict the output**
- **P1.** You load 200 customers and loop for their orders. How many statements?
- **P2.** An ORM's relational query sends one statement with a correlated subquery per customer, on a table with no index on the foreign key and 1,500 pages. Roughly how many buffers for 50 customers?
- **P3.** `bigint({ mode: 'number' })` for the value `9007199254740993`. What is stored?
- **P4.** Inside `db.transaction(async tx => {...})` you call `db.update(...)` and then throw. Is the update undone?

**Query correction**
- **Q1.** Rewrite the 51-statement loop as two statements.
- **Q2.** Rewrite `sql.raw(\`'${name}'\`)` safely.
- **Q3.** Rewrite `OFFSET 150000 LIMIT 20` as keyset pagination on `(placed_at, id)`.

**Intermediate**
- **I1.** Explain why the Drizzle relational query and the plain join read `orders` different numbers of times on Meridian, and what single change makes them similar.
- **I2.** Design the ceiling test: how would you assert "at most 3 statements for this endpoint"?
- **I3.** Choose Drizzle modes for `orders.id`, `orders.total` and `orders.placed_at`, and justify each.

**Advanced**
- **A1.** A page loads customers → orders → items with joins and then sums `total` in the application. Find the bug and fix it two ways.
- **A2.** Design a repository layer that mixes an ORM for CRUD and raw SQL for reports: how do you keep transactions, types and tests consistent?
- **A3.** A bulk import of 400,000 rows fails with `08P01`. Diagnose, fix it with chunking and with `unnest`, and say which you prefer and why.

**Debugging challenges**
- **D1.** After adding `with: { orders: true }` to a list endpoint, the database CPU rises although the statement count fell. What do you check?
- **D2.** Account balances drift after failed transfers, but every transfer runs inside `db.transaction`. What do you look for?
- **D3.** A nightly import that worked for 20,000 rows fails at 25,000 with "bind message has 9464 parameter formats". Explain the number.

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** One query for the parent list (the 1), then one per parent row for its children (the N) (2).
**B2.** Join (row repetition and fan-out); batch with `= ANY` (one more round trip, grouping in code); relational/JSON aggregation (the work still runs per parent unless the foreign key is indexed); or ask a smaller question (needs a different design) (2, 3).
**B3.** The template sends the value as a **parameter**; `sql.raw` pastes it into the SQL **text** (6).

**P1.** 201 (1 + 200) (2).
**P2.** About 50 × 1,500 = **75,000** (the scan runs once per customer; 76,950 measured for 1,539 pages) (3.2).
**P3.** `9007199254740992`: JavaScript rounds the literal before the library sees it (5).
**P4.** No: the `db` update ran on another connection and committed; only `tx` statements roll back (7).

**Q1.** `const cs = await ...customers...; const os = await pool.query('SELECT ... FROM orders WHERE customer_id = ANY($1::int[])', [cs.map(c => c.id)]);` then group `os` by `customer_id` (2).
**Q2.** Use a parameter: `` sql`... = ${name}` ``; if `name` is an identifier, use an allow-list and the identifier helper (6).
**Q3.** `WHERE (placed_at, id) > ($1, $2) ORDER BY placed_at, id LIMIT 20` with the last row's values as the cursor (9).

**I1.** The relational query runs the child query **once per customer** (loops=50 on a sequential scan: 76,950 buffers); the join reads the table once (about 1,540). **Index `orders.customer_id`**: then the per-customer lookups are cheap (about 1,100 total on the scratch copy) (3.2, 3.3).
**I2.** Wrap the driver's `query` (as in this lesson) per request or test, count statements, and assert `<= 3`; fail the test when a change adds a loop. (Design suggestion; not run beyond the counting wrapper.)
**I3.** `orders.id`: `mode: 'bigint'` (or string) if ids can exceed 2^53, `number` only with a proven bound; `orders.total`: keep as string or use a decimal type, never `number` for money; `orders.placed_at`: `timestamptz` as `Date` is an instant and safe (5).

**A1.** The join repeats each order once per item, so `sum(total)` double counts (858,273.58 vs 429,130.00, section 4). Fix: aggregate `orders` separately and the items separately (two queries or subqueries), or use JSON aggregation/relations and sum the **orders** list, not the join.
**A2.** One module owns the pool and exposes a `tx` handle used by both ORM calls and raw SQL (`sql` fragments on the same `tx`); typed wrappers parse bigint/numeric at the boundary; tests count statements and use a real database (Lesson 58). (Design; not run.)
**A3.** 400,000 rows × columns exceeds 65,535 parameters, and the error shows the count modulo 65,536 (8). Chunk to, for example, 10,000 rows per statement in one transaction, or send arrays with `unnest`. Prefer `unnest` for plain inserts (fewer statements, no parameter ceiling); chunking if you need ORM features (defaults, hooks).

**D1.** The relational query probably runs a correlated or lateral subquery per parent row (3.1) on an unindexed foreign key (3.2): `EXPLAIN (ANALYZE, BUFFERS)` shows `loops=N` on a sequential scan. Index the foreign key.
**D2.** A write through the outer handle instead of `tx` (7) committed independently; also check retries re-running side effects (Lesson 56, 4.4).
**D3.** 25,000 rows × 3 columns = 75,000 parameters; 75,000 − 65,536 = 9,464 (8): the count overflowed a 16-bit field. Chunk or `unnest`.

</details>

---

## 18. Interview preparation

**Q1. "What is the N+1 problem and how do you fix it?"** One query for a list plus one per row for children; fix with a join, batching (`= ANY`), relation/JSON loading, or a smaller question. *Evaluates:* data-access awareness.
**Q2. "Does a single-statement relational query prove there is no N+1?"** No: it may run a correlated subquery per row; read the plan (loops, buffers) and index the foreign key. *Evaluates:* plan reading.
**Q3. "ORM or query builder or raw SQL?"** Match the tool to the job; mix them behind a repository; always inspect emitted SQL. *Evaluates:* judgment.
**Q4. "How can an ORM transaction still leave a write outside it?"** Using the outer client instead of the transaction handle. *Evaluates:* correctness.
**Q5. "Why is `sql.raw` dangerous?"** It pastes text into the query; values must be parameters. *Evaluates:* security.
**Q6. "Why can eager loading give wrong totals?"** Joins repeat parent rows per child; aggregates over the join double count. *Evaluates:* modeling.
**Q7. "Why can a bulk insert fail with a strange bind error?"** Parameters per statement are capped (65,535); chunk or `unnest`. *Evaluates:* operations.
**Q8. "Why prefer keyset pagination?"** `OFFSET` reads and discards skipped rows; keyset starts at a cursor with a unique tiebreaker. *Evaluates:* performance.

---

## 19. Practical challenge

In a scratch directory (outside the course folder) build a **small Meridian read/write module** with a query builder or ORM of your choice and **prove its behavior with counts**:

1. A statement-counting wrapper that you can assert against in tests.
2. `customerWithOrders(ids)` implemented four ways (loop, batch, join, relational/JSON); a test that all return the same orders and a table of statement counts.
3. `EXPLAIN (ANALYZE, BUFFERS)` for each emitted SQL, **before and after** indexing `orders.customer_id` on a scratch copy; explain the difference.
4. An order-items eager load and a test that `sum(total)` is correct (aggregate before joining).
5. Column mappings for `id`, `total` and `placed_at` with tests for precision (`2^53 + 1`) and for money.
6. A parameterized and a `raw` query with a hostile string; assert the difference.
7. A transfer function inside the library's transaction; a test that proves every statement uses the transaction handle (the "money created" trap).
8. A bulk insert of 100,000 rows by chunking and by `unnest`; trigger and explain the 65,535-parameter failure.
9. An `OFFSET` and a keyset page function with `BUFFERS` output.
10. A README: which layer for which job, how N+1 is detected, and how the code schema is kept in step with the database.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the statement-counting wrapper; the 50-customer load as a raw loop, a raw batch, a raw join, a Drizzle loop, a Drizzle relational query, Kysely `jsonArrayFrom` and a Knex join; the emitted SQL of the three libraries; `EXPLAIN (ANALYZE, BUFFERS)` of the one-customer, batch, join and lateral/correlated shapes on Meridian and, on a scratch copy, with and without an index on `customer_id`; the `orders` ⋈ `order_items` fan-out (4,001 rows, 858,273.58 vs 429,130.00); Drizzle bigint (number and bigint modes), numeric and timestamptz mapping; parameterized versus `raw` templates in Kysely and Drizzle with a hostile string; `sql.table` and `sql.ref`; Drizzle and Kysely transactions with a failing `CHECK`; the outer-handle ("money created") test; bulk inserts of 20,000 and 25,000 rows (Drizzle and Kysely), chunking and `unnest` of 100,000 rows; `OFFSET` versus keyset buffers on a scratch copy.

**Not run:** **Prisma** or any other ORM (documented behavior may differ by version); Sequelize/TypeORM/MikroORM; lazy loading and identity maps (concepts only); the Drizzle `date`/`jsonb`/array mappings; a schema-versus-database mismatch; retry wrappers through these libraries; `COPY`; keyset helpers in builders; two-sibling-collection fan-out; `pg_stat_statements`; any timing, latency, round-trip or throughput measurement; a real network or pooler.

A good answer: you can **state the number of statements and the plan** for every data-loading function; foreign keys you filter on are **indexed**; money and ids have a documented mapping; `raw` is never fed user input; every transaction uses its handle; bulk writes cannot exceed the parameter cap; pagination uses a cursor for deep lists; and the numbers you quote are **yours** (they will differ in detail).

</details>

---

## 20. Key takeaways

- **N+1 measured:** 50 customers with **1,000 orders** took **51 statements** as a loop (raw `pg` and Drizzle alike), **2** batched with `= ANY`, **1** with a join, a Drizzle relational query, Kysely `jsonArrayFrom` or a Knex join.
- **One statement is not one scan:** without an index on `orders.customer_id`, the lateral/correlated forms read `orders` **50 times (76,950 buffers)** against about **1,540** for the join or the batch.
- **Indexing the foreign key** on a scratch copy cut the correlated form from about **80,000 to about 1,100 buffers**; one single-customer lookup was **22**. Statement and round-trip cost was **not measured**.
- **Fan-out:** `orders` ⋈ `order_items` for 2,000 orders returned **4,001 rows** and a joined `sum(total)` of **858,273.58 vs 429,130.00**.
- **Types:** `bigint` `mode: 'number'` lost `…993` (stored `…992`); `mode: 'bigint'` kept it; `numeric` stayed a **string**; `timestamptz` became a `Date`.
- **Raw SQL:** a hostile string matched **0** rows as a template parameter and **2** through `sql.raw` (Kysely and Drizzle); `sql.ref` quoted a hostile identifier safely (error `42703`) but is not an allow-list.
- **Transactions:** Drizzle and Kysely rolled back a failing transfer (`23514`, balances **100/100**); a write through the **outer** `db` instead of `tx` committed (**100/110**, money created).
- **Bulk:** **20,000 × 3** parameters worked; **25,000 × 3 = 75,000** failed with `08P01 … 9464 parameter formats` (75,000 − 65,536); chunking (3 statements) and `unnest` (**100,000 rows, 1 statement**) worked.
- **Pagination:** `OFFSET 150000` read **150,020** index entries (**578** buffers); keyset read **20** (**4** buffers); different cursor positions, so compare the shape only.
- Choose layers by job, **always read the SQL and the plan**, and count statements in tests.

---

## 21. References

- Kysely documentation (queries, `sql` template, helpers such as `jsonArrayFrom`, transactions): <https://kysely.dev/docs/intro>
- Drizzle ORM documentation (schema, relational queries, `sql` operator, transactions, column types): <https://orm.drizzle.team/docs/overview>
- Knex.js documentation (query builder, transactions): <https://knexjs.org/guide/>
- node-postgres documentation (driver used under all three): <https://node-postgres.com/>
- PostgreSQL: `EXPLAIN` and `BUFFERS` <https://www.postgresql.org/docs/current/sql-explain.html>, using `EXPLAIN` <https://www.postgresql.org/docs/current/using-explain.html>; `LATERAL` and subqueries <https://www.postgresql.org/docs/current/queries-table-expressions.html>; row-value comparisons <https://www.postgresql.org/docs/current/functions-comparisons.html#ROW-WISE-COMPARISON>; `unnest` and array functions <https://www.postgresql.org/docs/current/functions-array.html>
- PostgreSQL frontend/backend protocol (message formats and parameter counts): <https://www.postgresql.org/docs/current/protocol-message-formats.html>
- Foreign keys and indexes: <https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK>
- Prisma documentation on relation load strategies (separate project, **not run here**): <https://www.prisma.io/docs>
