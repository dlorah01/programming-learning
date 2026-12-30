---
layout: default
title: "Lesson 65 — Capstone 1: E-commerce Relational Database"
---

# Lesson 65 — Capstone 1: E-commerce Relational Database

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 1 of 6
**Prerequisites:** [Lesson 22](22_requirements_er_modeling.md) (requirements, ER), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (valid time, audit), [Lesson 29](29_functions_procedures_triggers.md) (functions, triggers), [Lessons 30](30_index_fundamentals_btree.md)–[31](31_composite_partial_expression_indexes.md) (indexes), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`), [Lessons 38](38_transactions_acid.md)–[43](43_optimistic_pessimistic_patterns.md) (transactions, MVCC, locks), [Lesson 48](48_roles_privileges_rls.md) (roles, RLS), [Lesson 49](49_injection_secure_functions_encryption.md) (`SECURITY DEFINER`), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 58](58_migrations_testing_supabase.md) (testing), [Lesson 64](64_reconciliation_state_reconstruction.md) (ledger, rounding).
**Next:** Lesson 66 — Capstone 2: Multi-tenant SaaS (see [roadmap](00_roadmap.md)).

**How a capstone differs from a lesson.** Earlier lessons walked you through a technique. This one gives you a **finished, tested reference design** and then, in section 14, a set of **open problems with acceptance criteria but no step-by-step solution**. The design is there to be attacked: sections 6, 8 and 12 say plainly where it is weak. A capstone is passed when you can defend a design, find its holes and extend it, not when you can reproduce it.

**Scope:** an online shop's relational core, covering requirements, ER model, schema, constraints, the order/payment/stock functions, seven workload queries, indexing, concurrency, security, a migration, a 59-test suite and production notes.

**About the outputs:** everything below ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 59 of 59 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, user `postgres`, `trust` authentication, database `meridian`, session time zone `America/Bogota`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The lab cluster was found stopped at the start of this lesson and was restarted with its start script. After the restart the first seed run produced **one line per order** (a bug in my generator: the random product was chosen once per order). I fixed the generator, dropped the schema and roles, and rebuilt everything; every number below is from the rebuilt data.
- **Side effects, all removed.** A schema `shop` (with the `btree_gist` extension installed inside it), three `NOLOGIN` roles, and about 40 seconds of seeding. At the end I dropped the schema `CASCADE` and the three roles and checked: no `shop` schema, no `shop_*` role, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, Meridian `orders` still **200,000** rows with `sum(total)` **50,992,320.00**, `wal_level = replica`, no other sessions. I ran a database-wide `ANALYZE` (this refreshed planner statistics on Meridian tables too; it changes no data). I set `max_parallel_workers_per_gather = 0` in query sessions only, so plans are serial.
- **Tests that were invalid and redone.** The first concurrency run inserted a product with an explicit `id` into a `GENERATED ALWAYS` identity column; the insert failed, so every session reported "no current price" and the "0 orders" result proved nothing. The second run was invalid for the duplicate-key test (stock already sold out by the race test). Both were rerun correctly (section 7).
- **No timings.** Costs are **buffer counts** (`hit + read`; the hit/read split depends on cache state) and plan shapes. Row counts are from a seeded synthetic dataset (`setseed(0.65)`), not from a real shop, so distributions (for example one customer with **123** orders) are artifacts of my generator.
- **Not run** is stated wherever it applies, in section 12 and in each exercise.

---

## 0. Retrieval warm-up

1. In Lesson 24, what does an exclusion constraint with `&&` on a range prevent?
2. In Lesson 40, what can a `READ COMMITTED` read-then-write do that a conditional `UPDATE` cannot?
3. In Lesson 48, what is the difference between `GRANT` and a row level security policy?
4. In Lesson 64, why must the stock balance be checked against the ledger?
5. Predict: if the application retries `place_order` after a timeout with the same idempotency key, how many orders exist? (Answer in 7.2.)

---

## 1. Requirements

### 1.1 Functional

| # | Requirement |
|---|---|
| F1 | A customer registers with a unique e-mail; accounts can be `active`, `blocked` or `deleted`. |
| F2 | A customer has several addresses, **at most one default**. |
| F3 | Products belong to a category tree; each has a SKU and a tax rate. |
| F4 | A product's **price changes over time**; an order uses the price valid when it was placed; history is kept. |
| F5 | Placing an order checks stock, prices lines, computes subtotal, tax and total, snapshots the shipping address, and reserves (issues) stock, **atomically**. |
| F6 | Orders follow a lifecycle: `pending → paid → packed → shipped → delivered`, with `cancelled` and `refunded` exits; illegal transitions are rejected; every change is recorded. |
| F7 | A payment is captured exactly once per provider reference, and only for the exact order total. |
| F8 | Cancelling a pending order returns stock. |
| F9 | Customers see only their own orders; reporting sees aggregates without personal data. |
| F10 | Operations can list the oldest open orders; customers can page through their history; finance can get monthly revenue. |

### 1.2 Non-functional

- **Correctness over speed:** money and stock invariants must hold under retries and concurrency.
- **Retry safety:** network timeouts will make clients repeat requests.
- **Evolvability:** schema changes without long locks.
- **Auditability:** who/what changed an order's status and when.

### 1.3 Explicit assumptions and exclusions

Single currency per order (`USD` default, stored on the order); one warehouse; no carts, coupons, shipping fees, partial shipments, partial refunds or multi-currency; tax is a per-product rate applied to the line net and **rounded once per order** (the policy chosen in Lesson 64). These exclusions are the raw material of section 14.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
  CUSTOMER ||--o{ ADDRESS : has
  CUSTOMER ||--o{ ORDERS : places
  CATEGORY ||--o{ CATEGORY : "parent of"
  CATEGORY ||--o{ PRODUCT : contains
  PRODUCT  ||--o{ PRICE : "priced by (valid time)"
  PRODUCT  ||--|| STOCK : "balance"
  PRODUCT  ||--o{ STOCK_MOVE : "ledger"
  ORDERS   ||--|{ ORDER_ITEM : contains
  PRODUCT  ||--o{ ORDER_ITEM : "sold as"
  ORDERS   ||--o{ PAYMENT : "paid by"
  ORDERS   ||--o{ ORDER_STATUS_HISTORY : "audited by"
  ORDERS   ||--o{ STOCK_MOVE : "causes"
```

`order_transition(from_status, to_status)` is a lookup table of legal moves and has no foreign keys.

### 2.2 Design decisions and why

| Decision | Alternative | Why this one | Cost |
|---|---|---|---|
| `order_item.unit_price`, `tax_rate`, `line_net` are **copied** from `price` and `product` at order time | Join to `price` at read time | An order is a historical fact; later price changes must not rewrite it. The invariant "unit price = price valid at `placed_at`" is checked instead of enforced by a foreign key. | Redundant data; needs the invariant check (I06). |
| `orders.ship_to` is a **`jsonb` snapshot** of the address | `address_id` foreign key | Customers edit addresses; shipments must not change retroactively. | Not relational; no constraint on its shape beyond what the function writes. |
| Prices are **valid-time rows** with `EXCLUDE USING gist (product_id WITH =, valid WITH &&)` **[PG]** | One mutable `price` column | History, and the database refuses overlapping periods. | Needs `btree_gist` for the `=` on a bigint; range logic in queries. |
| Stock is a **balance row plus an append-only ledger** (`stock`, `stock_move`) | Balance only, or ledger only | Cheap reads and atomic conditional updates on the balance; the ledger explains and audits it (Lesson 64). | Two writes per movement; drift is possible if someone bypasses the functions, so I03 checks it. |
| Order totals stored (`subtotal`, `tax`, `total`) with `CHECK (total = subtotal + tax)` | Compute from lines each time | An order's total is what the customer agreed to; payment compares against it. | Must equal the lines: I01, I02 check it. |
| Status as `text` + `CHECK` + a **transition table** + trigger | Enum type; application-only checks | Legal moves are *data* (editable by migration) and enforced even if some client bypasses the application. | A trigger per update; the transition table must be kept in step with the `CHECK`. |
| Idempotency key `UNIQUE (customer_id, idempotency_key)` | Application-level dedup | The database is the only place that can make duplicates impossible. | Key storage (9,376 kB of index at 100,000 orders). |
| Surrogate `bigint` identity keys; natural keys (`sku`, `email`, `slug`) as `UNIQUE` | Natural primary keys | Stable references; natural keys can change. | Join through ids. |
| `category` as an adjacency list | `ltree`, closure table (Lesson 61) | 52 rows, rarely written; a recursive query is enough. | Subtree queries recurse (Q3). |
| Soft state in `customer.status`; no row is deleted | Hard delete | Orders reference customers; financial history must survive. | Personal-data erasure needs its own design (section 14, task 7). |

---

## 3. Schema design and constraints

The complete DDL is in **Appendix A.1** (it ran exactly as printed). The constraints, what each prevents, and the test that proves it (section 11; "L" rows are lifecycle tests):

| Constraint | Prevents | Test |
|---|---|---|
| `customer_email_format` (lower-case, trimmed, contains `@`) + unique index | `Mixed@Example.test`; duplicate accounts | C01, C02 |
| partial unique index `address_one_default` (`WHERE is_default`) **[PG]** | two default addresses | C03 |
| `category_not_own_parent` | a category being its own parent (it does **not** prevent longer cycles; Lesson 61) | C04 |
| `price` exclusion constraint **[PG]** | overlapping price periods | C05 |
| `orders_amounts_valid` (`total = subtotal + tax`) | an inconsistent total | C06 |
| `order_item_line_net` (`line_net = qty * unit_price`) | a wrong line amount | C07 |
| `qty > 0` | zero or negative quantities | C08 |
| `stock.on_hand >= 0` | negative stock | C09 |
| `UNIQUE (customer_id, idempotency_key)` | duplicate orders from retries | C10 |
| `UNIQUE (order_id, product_id)` | the same product on two lines | C11 |
| `payment.provider_ref UNIQUE` | the same provider payment recorded twice | C12 |
| `orders_guard` trigger + `order_transition` | illegal transitions; changing amounts or owner | L01–L05 |

Three things **no declarative constraint here can express**, which is why the functions and the invariant checks exist: the order's `subtotal` equals the sum of its lines; the stock balance equals the ledger; a paid order has captured payments equal to its total.

> **A lesson from my own test (C06).** I first wrote the total-mismatch test as `UPDATE orders SET total = total + 1`. It failed: the error was `SH002` (from the guard trigger), not `23514` (the `CHECK`). A `BEFORE UPDATE` row trigger runs **before** the table's `CHECK` constraints are evaluated, so the trigger answered first. I rewrote the test as an `INSERT` with an inconsistent total, which does reach the `CHECK`. When a test "fails", decide whether the test or the system is wrong; here it was the test, and the trigger was doing its job.

---

## 4. SQL implementation: the three functions

The application never writes `orders`, `order_item`, `stock`, `stock_move` or `payment` directly (section 8 enforces this with grants). It calls three `SECURITY DEFINER` functions (**Appendix A.2**):

- **`place_order(p_items jsonb, p_key text, p_address bigint) → bigint`**
- **`pay_order(p_order, p_amount, p_ref) → void`**
- **`cancel_order(p_order) → void`**

How `place_order` is built, in order, and why:

1. **Identify the customer from the session** (`current_setting('app.customer_id', true)`), never from a parameter the caller supplies. (Weakness: section 8.3.)
2. **Take a transaction-scoped advisory lock on `(customer, key)`**, then look the key up. A concurrent retry waits for the first call to finish and then finds its order and returns the same id (7.2).
3. **Validate** the customer is `active` and the address belongs to the customer; **snapshot** the address into `jsonb`.
4. **Process products in `product_id` order**, merging repeated products with `GROUP BY`. Processing in a fixed order is the standard way to avoid deadlocks between two orders that contain the same products (Lesson 42). *The ordering is by design; I did not construct a deadlock test.*
5. **Price** each line with the row whose `valid @> now()`, only for `active` products; no row means `SH014`.
6. **Reserve stock with one conditional `UPDATE ... WHERE on_hand >= qty`** and check the affected row count. This is the fix for the oversell race from Lesson 64: the check and the write are one statement.
7. **Compute tax once per order** (`round(sum(qty * unit_price * tax_rate), 2)`), insert the order, the lines and the `issue` ledger rows, return the id.

Any `RAISE` aborts the whole function call, so the stock decrements of earlier lines disappear with it (test F09). The custom SQLSTATEs (`SH001` insufficient stock, `SH010`–`SH014` validation, `SH020`–`SH022` payment/cancel, `SH002`/`SH003` guard) let the application map errors without parsing messages. **[PG]** allows any five-character SQLSTATE in `RAISE ... USING ERRCODE`; the codes `SH…` are my own convention and are not a standard class.

`pay_order` locks the order row (`FOR UPDATE`), returns silently if the same `(provider_ref, order)` is already recorded, rejects non-pending orders (`SH021`) and wrong amounts (`SH022`), inserts the payment and moves the order to `paid`. `cancel_order` locks the order, accepts only `pending`, sets `cancelled` and writes one `return` ledger row per line.

---

## 5. Complex queries and how they behaved

Dataset **[16.15]**: customers **20,000**; addresses **26,000**; categories **52**; products **2,000**; price rows **6,000** (three versions per product); orders **100,000** in 2024 (1–5 distinct products each: **298,377** lines, mean **2.98**); payments **95,866**; ledger rows **318,835**; status history **448,506**. Status mix: delivered **77,828**, cancelled **6,192**, shipped **4,987**, refunded **4,031**, packed **2,990**, paid **1,999**, pending **1,973**. Total relation sizes (including indexes): `orders` 110 MB, `order_item` 42 MB, `stock_move` 52 MB, `order_status_history` 57 MB. Seeding took about 39 seconds. All seeded invariants (section 11) held with **0** violations.

All plans: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)`, serial. "Buffers" = `shared hit + read` **of the execution** (the extra `Buffers:` line at the bottom of a plan is planning).

| Query | Purpose | Plan shape | Buffers | Rows |
|---|---|---|---:|---:|
| Q1 | A customer's history, newest first, `LIMIT 20` (customer 777) | bitmap scan of `orders_customer_placed`, then sort | **13** | 7 |
| Q1b | Next page by **keyset** `(placed_at, id) < (...)` | index scan, ordered, no sort | **5** | 2 |
| Q2 | One order with lines and product names | nested loops through primary keys | **11** | 1 |
| Q3 | Top 3 products by revenue per top-level category (recursive CTE + window) | seq scan on `order_item` and `orders`, hash joins, 279,919 joined rows | **13,326** | 12 |
| Q4 | Monthly revenue in `America/Bogota` | seq scan on `orders`, external-merge sort (**2,304 kB** spilled; temp read 288, written 289) | **10,515** | 13 |
| Q5 | Products whose stock is below the last 30 days' demand | anchor `max(placed_at)` read the whole `orders_customer_placed` index; seq scan on `stock_move` | **4,199** | 10 |
| Q6 | Top 5 customers by lifetime value (paid-state orders) | seq scans, hash aggregate (5 batches, 248 kB to disk) | **10,740** | 5 |
| Q7 | Oldest 50 open orders | index scan on partial `orders_open_placed` | **56** | 50 |

Reading them:

- **Q1/Q1b/Q2/Q7 are OLTP queries** and touch 5–56 buffers. **Q3–Q6 are analytic scans** that read most of a 100,000-order table (10–13 thousand buffers); that is correct behaviour for them, and the lesson is where they should *not* run (production primary during peak) rather than how to index them (Lesson 55).
- **Q1b** is the keyset form from Lesson 10. Its condition is a **row-value comparison** and the plan shows it as an index condition, so the sort disappears.
- **Q3** uses a recursive CTE to roll leaf categories up to their root, a window `row_number()` for top-N (the tie rule `product_id` makes it deterministic), and the `Run Condition` optimization on the window (rows beyond rank 3 are dropped early). Revenue excludes `cancelled` orders but includes `refunded`; that is a **business definition** I chose and you must state in a real report.
- **Q4** groups by `date_trunc('month', placed_at AT TIME ZONE 'America/Bogota')`. The same month grouped in UTC puts orders in different months near month ends (Lesson 62 counted **1,499** such orders on Meridian). The view `sales_daily` uses **UTC** days; mixing the two in one report is a bug waiting to happen.
- **Q5** exposed a design smell: `SELECT max(placed_at)` as the "now" anchor had no index on `placed_at` alone, so the planner read **all 100,000 entries** of `orders_customer_placed` (**1,194** buffers inside that plan node). After I added `orders_placed_at` (section 10), the same `max()` took **4** buffers (plan lines only, the other Q5 nodes unchanged). I did **not** re-run the whole of Q5 afterwards, so I cannot state its new total.

---

## 6. Indexing strategy

Index sizes **[16.15]** after seeding and the migration demo:

| Index | Size | Serves |
|---|---:|---|
| `orders_customer_placed (customer_id, placed_at DESC, id DESC)` | 9,384 kB | Q1/Q1b |
| `orders_idempotency (customer_id, idempotency_key)` (unique constraint) | 9,376 kB | duplicate prevention; lookup by customer |
| `order_item_pkey (order_id, line_no)` | 9,208 kB | Q2 |
| `order_item_order_id_product_id_key` | 9,200 kB | "no repeated product per order" |
| `orders_open_placed (placed_at) WHERE status IN (...)` | 5,240 kB | Q7 |
| `orders_pkey` | 4,408 kB | Q2 |
| `order_item_product (product_id)` | 2,544 kB | product → order lines |
| `orders_placed_at (placed_at)` (added in section 10) | 2,208 kB | `max(placed_at)`, range scans |

What I measured, and what I did **not** conclude:

- **The partial index (Q7).** With `orders_open_placed`: **56** buffers. With it dropped (inside a transaction I rolled back) the planner used `orders_placed_at`, scanned in time order, and **discarded 570 rows** that were not open: **622** buffers. Caveat: this comparison is confounded, because `orders_placed_at` existed at that moment; and it depends on how the open orders are distributed in time in my synthetic data. One oddity I did not investigate: the partial index (5,240 kB) is **larger** than the plain `placed_at` index (2,208 kB) although only **6,962** of the 100,000 orders are open (1,973 + 1,999 + 2,990). I did not inspect it (for example with `pageinspect` or `pgstattuple`, Lesson 41), so I will not guess why; it is a good question for exercise I3.
- **`orders_customer_placed` is not proven necessary.** With it dropped (rolled back), Q1 for customer 777 used `orders_idempotency` (its leading column is also `customer_id`) and then sorted: **19** buffers instead of **13**. Customer 777 has **7** orders, so this says nothing about heavy customers. I discovered afterwards that customer **1** has **123** orders, and I had already dropped the lab, so **I never measured a heavy customer**. Section 14, task 4 asks you to design that experiment. Until it is run, the correct statement is "the index is justified by the access pattern, and its benefit at this data size is not demonstrated".
- **Foreign keys have no automatic index in PostgreSQL [PG].** The ones I created: `address(customer_id)`, `category(parent_id)`, `order_item(product_id)`, `stock_move(product_id,…)`, `stock_move(order_id)`, `payment(order_id)`, `order_status_history(order_id,id)`. `orders.customer_id` is covered by the composite and the unique constraint; `product.category_id` by the partial index `product_category_active`, which covers only active products (an unindexed lookup of *inactive* products by category would scan).
- **Every index costs writes.** `orders` carries 5 indexes (primary key, idempotency, customer/placed, open/placed, `placed_at`); each order insert and each status change touches them. I did not measure write cost.

---

## 7. Transaction design and concurrency

### 7.1 Isolation

Everything runs at the default **`READ COMMITTED`** **[PG]**. That is enough because correctness never relies on a snapshot staying stable: every race-prone step is a **single conditional statement** (`UPDATE stock ... WHERE on_hand >= qty`, the unique constraint on the idempotency key) or a **row lock taken before reading state** (`FOR UPDATE` in `pay_order` and `cancel_order`). Raising the level to `SERIALIZABLE` would add retry loops without fixing anything these statements do not already fix (Lesson 40). *Not run:* this design under `REPEATABLE READ` or `SERIALIZABLE`.

### 7.2 Real concurrent sessions [16.15]

Each experiment launched separate `psql` processes from a shell at the same time (background jobs). I did not capture evidence that their transactions overlapped in time; the results below are what the database decided.

| Experiment | Setup | Result |
|---|---|---|
| **Oversell race** | one product with exactly **5** units, **12** sessions (12 different customers), each ordering **1** | **5** returned order ids, **7** failed with `insufficient stock` (`SH001`). Afterwards: **5** order lines for that product, `on_hand` **0**, ledger net **0**. |
| **Duplicate retries** | **8** sessions, **same customer, same key**, 1 unit, stock 5 | all **8** returned the **same order id**; **1** order with that key, **1** `issue` ledger row, `on_hand` **4** (5 → 4). |

So the answer to warm-up question 5 is **one order**, and the stock moved once. Two mechanisms cooperate here: the advisory lock makes the second caller wait and then find the first caller's order; the `UNIQUE (customer_id, idempotency_key)` constraint is the backstop if the lock were ever skipped. **Do not remove either thinking the other is enough**: the lock gives a clean "same id" answer, the constraint gives a guarantee.

### 7.3 What I did not test

Concurrent `pay_order` against `cancel_order` for the same order (both lock the row with `FOR UPDATE`, so one should see the other's result; **not run**); two orders locking the same products in different request orders (the fixed `product_id` ordering should prevent deadlocks; **not run**); sessions through a transaction-mode pooler (Lesson 50: `SET app.customer_id` outside a transaction is unsafe there; **not run**); lock waits under heavy contention on one hot product (every order for it serialises on that stock row; **not measured**).

---

## 8. Security

### 8.1 Roles and privileges **[PG]**

| Role | Can | Cannot (tested) |
|---|---|---|
| `shop_app` (customer-facing app) | `SELECT` on catalogue and its own rows; `EXECUTE place_order`, `cancel_order` | `UPDATE orders` (S03), `INSERT stock` (S04), `DELETE order_item` (S05), call `pay_order` (S06) |
| `shop_payments` (provider integration) | `EXECUTE pay_order` | place orders (S08), read customers (S09) |
| `shop_report` | `SELECT` on `sales_daily` | read `orders` (S10), read `customer` (S11) |

Functions have `REVOKE ALL ... FROM PUBLIC` first, because functions are executable by `PUBLIC` by default (Lesson 49).

### 8.2 Row level security **[PG]**

Five tables have RLS with `SELECT` policies for `shop_app` keyed on `app.customer_id`. Tests S01/S02: the application sees exactly its own orders and no foreign items or addresses. Mutation test: disabling RLS on `orders` made S01 fail.

### 8.3 The hole I measured: the session variable is spoofable

The policies trust `current_setting('app.customer_id')`. I tested what Lesson 48 warns about **[16.15]**: as `shop_app` with `app.customer_id = '1'` the session saw **123** orders belonging to **1** customer; **in the same session** after `SET app.customer_id = '2'` it saw **78** orders belonging to **1** (different) customer. **Any code running as `shop_app` can read any customer's orders.** So this RLS protects against **application bugs** (a forgotten `WHERE`), not against a **compromised or malicious application role**. The same variable also decides whom `place_order` and `cancel_order` act as. Section 14, task 5 asks you to close it; the options and their trade-offs are the real subject.

### 8.4 Other security notes

- The three functions are `SECURITY DEFINER` with `SET search_path = shop, pg_temp`, which is the Lesson 49 defence against search-path hijacking. **Here the owner is the superuser `postgres`**, which also **bypasses RLS** inside the function and for the view `sales_daily`. Production should use a dedicated non-superuser owner with only the table privileges the functions need. *Not run.*
- All SQL in the functions is static (no dynamic SQL), so there is no injection surface inside them; the application must still pass `p_items` as a bound parameter.
- Personal data (`email`, `full_name`, addresses) lives in `customer`, `address` and the `ship_to` snapshot; `sales_daily` contains none. *Not run:* column encryption, audit of reads, erasure.

---

## 9. Performance analysis

- **OLTP path** (place an order, fetch an order, a history page): single digits to low tens of buffers per statement, all via indexes. I did **not** time `place_order` or measure throughput, so I make no latency or orders-per-second claim.
- **Write amplification per order:** one `orders` row (5 indexes), N `order_item` rows (2 indexes), N `stock` updates, N `stock_move` rows (2 indexes), and 1 `order_status_history` row via trigger. Each later status change adds a history row and an `orders` update (a new row version; Lesson 41).
- **Analytic scans** (Q3, Q4, Q6) touch 10–13 thousand buffers and Q4/Q6 spill to disk under the default `work_mem`. They belong on a replica or in a summary table (the view `sales_daily` is a plain view and recomputes each time; Lesson 27 covers materialising it). *Not run:* a materialized view or replica.
- **Hot rows:** a very popular product makes its `stock` row a serialisation point (7.3). *Not measured.*
- **Table growth:** `orders` + indexes were 110 MB at 100,000 rows. Extrapolating (`orders` at 100 million rows is ~100 GB) is arithmetic, not a measurement, and is the reason section 12 discusses partitioning.

---

## 10. Migrations

The demo ran as one script (**Appendix A.7**) on the populated schema **[16.15]**. This is the expand phase of expand/contract (Lesson 52).

| Step | Statement | Observed |
|---|---|---|
| 1 | `ADD COLUMN shipping_method text NOT NULL DEFAULT 'standard'` | `relfilenode` **unchanged** and `pg_relation_size` **unchanged** (86,114,304 bytes before and after): no table rewrite, because since PostgreSQL 11 a constant default is stored in the catalog **[PG, 11+]** |
| 2 | `ADD CONSTRAINT ... CHECK (...) NOT VALID` then `VALIDATE CONSTRAINT` | `convalidated` **f** after the first, **t** after the second. The first takes only a brief lock and does not scan; validation scans but allows concurrent writes **[PG]** (documented behaviour; I observed the flag, not the locks). |
| 3 | `CREATE INDEX CONCURRENTLY orders_placed_at ON orders (placed_at)` | `indisvalid = t, indisready = t` |
| 4 | Read the new column | all **100,006** rows show `standard` (100,000 seeded + the 6 orders created by the concurrency tests) |
| 5 | A **failing** concurrent build: `CREATE UNIQUE INDEX CONCURRENTLY ... (customer_id)` | `ERROR: could not create unique index ... Key (customer_id)=(6760) is duplicated`, and the index **stays in the catalog with `indisvalid = f`**; I removed it with `DROP INDEX CONCURRENTLY` |

The contract phase (dropping a legacy column once no code reads it) was **not run**; there is no legacy column in this schema. *Not measured:* how long step 2's validation or step 3's build take under write load, and lock queueing behind a long transaction (a `NOT VALID` constraint still waits for a lock; Lesson 42).

---

## 11. Testing

### 11.1 The suite

Appendix A.5 is one SQL script. It runs inside a **single transaction that is rolled back**, so it leaves no data. A helper records each test as `PASS`/`FAIL`; another asserts that a statement raises a given SQLSTATE. **59 tests**: 12 constraint (C01–C12), 5 lifecycle (L01–L05), 16 `place_order` (F01–F16), 7 payment/cancel (P01–P07), 12 security (S01–S12), 7 global invariants (I01–I07). Result: **59 passed, 0 failed.** (The first run had **1** failure, C06, explained in section 3: a wrong test, not a wrong system.)

The invariants (also in Lesson 64's spirit) run over the **whole** dataset, including everything the earlier tests created:

| | Invariant |
|---|---|
| I01 | `orders.subtotal` = sum of `line_net` for every order |
| I02 | `orders.tax` = tax rounded once per order |
| I03 | `stock.on_hand` = ledger sum for every product |
| I04 | no order without lines or without history |
| I05 | for `paid/packed/shipped/delivered` orders, captured payments = total |
| I06 | each line's `unit_price` = the price valid at `placed_at` |
| I07 | the latest history row's `to_status` = the order's status |

### 11.2 Do the tests actually fail when the system is broken? (mutation check)

A passing suite proves little until you show it can fail. I broke one thing at a time **inside the rolled-back transaction** and re-ran the suite **[16.15]**:

| Broken thing | Tests that failed |
|---|---|
| dropped the `orders_guard` trigger | **8**: L01–L05, I01, I05, I07 |
| dropped the price exclusion constraint | **2**: C05, I06 |
| disabled RLS on `orders` | **1**: S01 |
| `GRANT UPDATE ON orders TO shop_app` | **1**: S03 |
| dropped `stock_on_hand_check` | no FAIL line: the script **aborted** (C09 then wrote `on_hand = -1` and the next `place_order` correctly raised `SH001` outside an expectation, aborting the transaction) |
| replaced `place_order` with a stub returning 1 | no FAIL line: the script **aborted** at the first dependent statement |

Two mutations are therefore detected only because the script crashes, which is a weaker signal than a named failing test; making the suite fail gracefully (savepoints around each setup step) is part of exercise A1. I also ran one mutation with a **wrong constraint name**; the `DROP` failed silently (errors are not fatal in this script), the suite passed, and I discarded that result and reran with the real name. A mutation that "does not fail the tests" must first be checked for having *applied*.

### 11.3 What the suite does not cover

Concurrency (section 7 ran it separately, by hand, not in the suite); the `shop_payments` role calling `pay_order` successfully (only its refusals were tested); `pay_order`'s second-order retry after a different order uses the same `provider_ref`; performance regressions; migrations; data-volume behaviour.

---

## 12. Production considerations (documented; **not run** unless stated)

| Topic | Consideration |
|---|---|
| **Backups and recovery** | Take base backups and archive WAL for point-in-time recovery (Lesson 51). Test the restore, and decide the recovery point and time objectives with the business; I ran neither. |
| **Partitioning** | `orders` and `stock_move` grow without bound. Range partitioning by `placed_at` (Lesson 47) makes old data detachable, but a **unique constraint must include the partition key**: `UNIQUE (customer_id, idempotency_key)` would have to become `(customer_id, idempotency_key, placed_at)` and would then no longer prevent a duplicate across months. That conflict is task 6. |
| **Connection pooling** | A pooler in transaction mode needs `SET LOCAL` inside a transaction rather than session `SET` for `app.customer_id` (Lesson 50). |
| **Monitoring** | `pg_stat_statements`, lock waits, bloat on `orders` (it is updated at every status change), replication lag, and the invariant queries I01–I07 as scheduled checks (Lesson 64's reconciliation). |
| **Autovacuum** | `orders` and `stock` are update-heavy; per-table settings may be needed (Lesson 41). *Not tested.* |
| **Retention** | `order_status_history` was the second-largest table (57 MB at 100,000 orders); decide what to archive. |
| **Reporting** | Run Q3–Q6 on a replica or from summary tables, not on the primary. |
| **Deploys** | Expand/contract migrations; `NOT VALID` + `VALIDATE`; `CREATE INDEX CONCURRENTLY` and a check for `indisvalid = f` afterwards (section 10). |
| **Errors to the user** | Map `SH…` SQLSTATEs to messages; never expose internal messages. |

---

## 13. Architectural trade-offs

1. **Logic in the database vs in the application.** Putting `place_order` in the database makes the invariants impossible to bypass and the transaction short (one round trip). The price: business logic split across two deployment units, harder unit testing, and PL/pgSQL skills required. A team that deploys the application ten times a day may prefer the logic there and use the database only for constraints (Lessons 56–58).
2. **Normalised snapshot vs live references.** Copying prices and the address into the order trades redundancy for historical truth. The invariants I05–I06 are the cost of that choice.
3. **Balance + ledger vs one of them.** Two representations are more work and can drift; one representation is simpler but either slow (ledger only) or unauditable (balance only).
4. **Constraints and triggers vs flexibility.** Each constraint is a rule the application cannot forget, and each makes a future change (a new status, a partial refund) need a migration.
5. **Single database vs scaling out.** Everything here is one PostgreSQL primary. The honest limits are the hot-row contention in 7.3 and the write volume in section 9; Lesson 53 covers what changes at scale. I did not test any of it.
6. **RLS keyed on a session variable vs one database role per customer.** The first is cheap and bug-proof but spoofable (8.3); the second is strong but does not scale to millions of customers and does not fit connection pooling.

---

## 14. Independent problems (no worked solution)

These are the capstone's real exercises. Each states a goal and **acceptance criteria**; there are no step-by-step answers, because the point is to choose and defend a design. Use a copy of the schema (Appendix A), reseed it, and *prove* each acceptance criterion with a test in the style of section 11. Compare your design with the trade-offs in section 13.

1. **Partial refunds.** Today a whole delivered order can move to `refunded`. Design refunding **some lines or some quantities** of an order. *Acceptance:* money identities still hold (add the new invariant that refunds never exceed captured payments), stock is restored only for returned physical goods, history shows what happened, and retries of the refund call are safe.
2. **Multi-currency.** Orders may be placed in `EUR` or `COP` while prices are stored in `USD`. *Acceptance:* the exchange rate used is stored on the order, rounding policy stated and tested (Lesson 64), `total = subtotal + tax` still enforced, reports never add amounts in different currencies.
3. **Carts and stock holds.** Add a cart whose items **reserve** stock for 15 minutes. *Acceptance:* no oversell under concurrency (test it with real sessions, as in 7.2), expired holds release automatically, and `stock` still equals the ledger plus active holds. State which process expires holds and what happens if it is down.
4. **Prove or refute `orders_customer_placed`.** Section 6 did not measure a heavy customer. Design the experiment: which customers, what data distribution, which queries (first page *and* deep pages), what you measure (buffers, not timings), and what result would make you drop the index. Run it. *Acceptance:* a table of buffers with and without the index for light and heavy customers, a stated conclusion, and the write-cost side measured too (for example buffers or WAL for 10,000 inserts with and without the index).
5. **Close the spoofable session variable (8.3).** *Acceptance:* a test in which `shop_app` can no longer read another customer's orders by changing a setting, and the application still works through a pooler. Compare at least two designs (for example a verified token checked by a function, one database role per customer, or application-side enforcement) and say what each costs.
6. **Partition `orders` by month.** *Acceptance:* the schema still prevents duplicate idempotency keys (section 12 explains why the obvious attempt does not), queries Q1 and Q7 still use indexes, and you document how old months are detached. State what you gave up.
7. **Erase a customer.** A customer asks to be forgotten, but orders and payments must be kept for accounting. *Acceptance:* personal data (`email`, `full_name`, addresses, `ship_to`) is irreversibly removed or replaced, no foreign key or invariant breaks, the e-mail can be reused by a new account, and a test proves it.
8. **Price changes mid-purchase.** A customer sees a price, and the price changes before `place_order`. *Acceptance:* decide the rule (charge the new price, reject, or honour the displayed price), implement it, and test the race with two real sessions.

A good submission for any of these includes a failing test written **before** the change, the migration that applies it to a populated database (section 10), and a sentence on what could still go wrong.

---

## 15. Exercises

### Beginner

**B1.** Which object stops two default addresses for one customer, and which test proves it?
**B2.** Why does `order_item` store `unit_price` instead of referring to `price`?
**B3.** Which SQLSTATE do you get for an illegal status transition, and who raises it?

### Predict the result

**P1.** The client retries `place_order` with the same key after a timeout. Does `on_hand` change a second time?
**P2.** `UPDATE orders SET total = total + 1 WHERE id = 1;` Which error appears: `23514` or `SH002`?

### Query correction

**Q1.** "Monthly revenue" computed with `date_trunc('month', placed_at)` in a session whose time zone is not the business zone. What is wrong and what is the corrected expression?
**Q2.** A history page uses `ORDER BY placed_at DESC OFFSET 40 LIMIT 20`. Why is it unstable for a customer who keeps ordering, and what replaces it?

### Intermediate

**I1.** Write the query for invariant I01 (subtotal equals the sum of lines).
**I2.** List the migration steps to add `shipping_method` with a check, in an order that avoids a table rewrite and a long lock.
**I3.** The partial index `orders_open_placed` was larger than the full `placed_at` index. Name two ways to investigate and one hypothesis you would test (do not claim it is true).

### Advanced

**A1.** Make the test suite fail gracefully instead of aborting (section 11.2) when `place_order` is broken. Describe your approach.
**A2.** Design a test for `pay_order` racing `cancel_order` on the same pending order. What outcomes are acceptable?

### Debugging challenges

**D1.** Test C06 reported `got SH002 expected 23514`. Is the system or the test wrong? Why?
**D2.** After dropping `stock_on_hand_check`, the suite printed no `FAIL` line but errored with "insufficient stock for product 1500" and then "current transaction is aborted". Reconstruct what happened.
**D3.** The first concurrency run reported "0 orders" and every session printed `product 9001 is unavailable or has no current price`. What was wrong with the experiment?

<details markdown="1"><summary>Solutions (B, P, Q)</summary>

**B1.** The partial unique index `address_one_default ON address (customer_id) WHERE is_default` **[PG]**; test **C03**.
**B2.** Prices change; an order is a historical fact. The invariant I06 checks that the copy equals the price valid at `placed_at`.
**B3.** `SH003`, raised by the `orders_guard` trigger (L01, L02).
**P1.** No. The advisory lock makes a concurrent retry wait; a later retry finds the key and returns the same order id; no stock moves (F06; and 7.2 with 8 concurrent retries: stock 5 → 4 once).
**P2.** `SH002`. The `BEFORE UPDATE` trigger runs before `CHECK` constraints are evaluated and rejects any change to amounts (L03; this was the bug in my own C06).
**Q1.** `date_trunc('month', timestamptz)` uses the **session** time zone, so results change with the connection's setting. Use `date_trunc('month', placed_at AT TIME ZONE 'America/Bogota')` (the form used in Q4), which truncates a local `timestamp`.
**Q2.** New orders shift the offset, so rows repeat or vanish between pages, and the database reads and discards all skipped rows. Use keyset pagination: `WHERE (placed_at, id) < (:last_at, :last_id) ORDER BY placed_at DESC, id DESC LIMIT 20` (Q1b: 5 buffers).

</details>

<details markdown="1"><summary>Solutions (I, A, D)</summary>

**I1.**
```sql
SELECT o.id FROM orders o
JOIN (SELECT order_id, sum(line_net) AS s FROM order_item GROUP BY 1) i ON i.order_id = o.id
WHERE o.subtotal <> i.s;   -- must return no rows (this is I01 from the suite, which ran)
```
**I2.** (1) `ADD COLUMN ... NOT NULL DEFAULT 'standard'` (no rewrite on PG 11+; observed). (2) `ADD CONSTRAINT ... CHECK (...) NOT VALID`. (3) `VALIDATE CONSTRAINT`. Optionally `CREATE INDEX CONCURRENTLY` afterwards and check `indisvalid`. All four ran in section 10.
**I3.** Ways: `pgstattuple`/`pgstatindex` for density and dead entries; `pageinspect` for page contents; compare with a freshly rebuilt copy of the index (`REINDEX CONCURRENTLY` or building a second index) and compare sizes. Hypothesis to **test**, not to assert: status updates during seeding left the partial index with many dead or half-empty pages that vacuum has not reclaimed. *Not run.*
**A1.** *Not run.* Approach: wrap each fixture step and each scenario in a savepoint (`SAVEPOINT`, `ROLLBACK TO SAVEPOINT` on error, then record a failing result) so one broken function yields named failures rather than an aborted transaction; or run each test in its own transaction.
**A2.** *Not run.* Both functions lock the order row with `FOR UPDATE`, so exactly one runs first. Acceptable outcomes: pay first → cancel fails `SH021`, order is `paid`; cancel first → pay fails `SH021`, order is `cancelled`, stock returned. **Unacceptable:** order cancelled **and** a captured payment exists; or stock returned for a paid order. Test with two real sessions, one waiting on a held lock, then check I03 and I05.
**D1.** The test was wrong. The system behaved as designed (the trigger rejects the update before the `CHECK` sees it). Fix: test the `CHECK` with an `INSERT`.
**D2.** With the `CHECK` gone, test C09 (`SET on_hand = -1`) **succeeded** and set the product's stock to -1; the next `place_order` for that product correctly raised `SH001`; that statement was not wrapped in an expectation, so the transaction aborted and all later statements failed. The break was detected, but not by a named failing test.
**D3.** The setup `INSERT INTO product (id, ...)` failed because `id` is `GENERATED ALWAYS`; the product never existed, so every session failed validation before reaching stock, and "0 orders" was meaningless. Fix: `OVERRIDING SYSTEM VALUE` (or let the identity assign the id). Always verify the fixture before trusting a negative result.

</details>

---

## 16. Interview preparation

1. **How do you make "place order" safe against retries and double clicks?** An idempotency key unique per customer, enforced by a unique constraint; a lock to serialise concurrent duplicates so the second caller returns the first result. (7.2: 8 concurrent calls, 1 order.)
2. **How do you prevent overselling?** One conditional `UPDATE ... WHERE on_hand >= qty` and check the row count; a `CHECK (on_hand >= 0)` as a backstop. A read-then-write is not safe at `READ COMMITTED` (Lesson 64). (7.2: 12 sessions, 5 stock, 5 succeeded.)
3. **Why copy the price into the order line?** An order is a historical fact, prices have valid-time history, and you verify the copy with an invariant.
4. **What does a trigger give you that application code does not?** It also protects against every other client; the cost is hidden behaviour and extra work per update. Mention ordering: a `BEFORE` trigger runs before `CHECK` constraints.
5. **What does RLS protect against, and what does it not?** It stops a missing `WHERE` from leaking rows; if the policy trusts a session variable the connection can change, it does not stop a compromised role (8.3).
6. **How do you add a column to a 100 GB table without downtime?** Constant default (no rewrite on PG 11+), `NOT VALID` then `VALIDATE`, indexes `CONCURRENTLY` and check for invalid leftovers. Mention lock queueing behind long transactions.
7. **Where would this design break first at 100× the data?** Hot-row contention on popular products' stock rows, `orders` growth and index maintenance, analytic queries on the primary, and the idempotency constraint under partitioning. Say which you measured and which you inferred.

---

## 17. Practical challenge

**Brief.** Your team's nightly job must prove the shop is **internally consistent**. Write the checks that would have caught each of these three incidents, and explain what each check cannot catch: (a) a script edited `stock.on_hand` by hand; (b) a support tool changed an order's `total` after payment; (c) someone loaded 500 orders with prices from last year's price list.

<details markdown="1"><summary>Solution (separated)</summary>

**Ran** (as invariants in the suite, over the whole seeded dataset, all returning no violations):

- (a) **I03**: join `stock` to the ledger sums per product and list `on_hand <> ledger`. Catches hand edits and bypassed functions. *Cannot catch:* a ledger row that was itself wrong, or a drift hidden by two offsetting edits **on the same product**.
- (b) **I05** (captured payments equal the total for paid-state orders) and **I01/I02** (totals equal the lines). In this schema the guard trigger would also block the edit (L03), unless the trigger is disabled. *Cannot catch:* a change made together with a matching change to every line and to the payment.
- (c) **I06**: for each line, compare `unit_price` with the `price` row whose `valid` contains `placed_at`. *Cannot catch:* an order whose `placed_at` was also altered to fit a price period, or a product with no price row at all (the join then returns nothing, so also add a check for lines with no matching price).

**Not run:** scheduling the checks, alerting, tolerances for legitimately late-corrected prices, and running them against a replica to avoid load on the primary.

</details>

---

## 18. Key takeaways

- **Rebuilt data, honest numbers:** the first seed produced 1 line per order; after the fix the data had **100,000** orders and **298,377** lines (1–5 per order) and **0** invariant violations.
- **Constraints do the cheap guarantees; functions and invariant queries do the rest:** 12 constraint tests passed, and three kinds of facts (line sums, stock = ledger, payments = total) need functions plus checks.
- **One conditional `UPDATE` beat the race:** **12** concurrent orders for **5** units gave **5** orders and **7** `SH001` errors, with stock **0** and the ledger **0**.
- **Idempotency needs a lock and a constraint:** **8** concurrent retries gave **1** order, **1** ledger row and stock **5 → 4**.
- **A passing suite is not proof until it can fail:** dropping the trigger failed **8** tests; two other mutations were caught only by the script aborting, and one "mutation" had silently not applied.
- **A trigger runs before `CHECK`:** my own test expected `23514` and got `SH002`.
- **RLS on a session variable is spoofable:** the same session saw **123** then **78** orders after one `SET`.
- **Plans, not timings:** OLTP queries cost **5–56** buffers; analytic scans **10,515–13,326**; `max(placed_at)` without a suitable index read **1,194** index buffers and **4** with one.
- **A migration demo can be exact:** `ADD COLUMN ... DEFAULT` left `relfilenode` and size unchanged; a failed `CREATE UNIQUE INDEX CONCURRENTLY` left an invalid index.
- **Not measured, and said so:** heavy-customer index benefit, `pay`/`cancel` races, deadlock behaviour, pooler behaviour, write cost, backups, partitioning, any timing.
- **Nothing in this lesson was timed.**

---

## 19. References

- PostgreSQL: constraints (`CHECK`, exclusion constraints), `CREATE TABLE` <https://www.postgresql.org/docs/current/ddl-constraints.html> and <https://www.postgresql.org/docs/current/sql-createtable.html>
- PostgreSQL: `CREATE INDEX` (partial indexes, `CONCURRENTLY`, invalid indexes) <https://www.postgresql.org/docs/current/sql-createindex.html>; `ALTER TABLE` (`ADD COLUMN` with default, `NOT VALID`, `VALIDATE CONSTRAINT`) <https://www.postgresql.org/docs/current/sql-altertable.html>
- PostgreSQL: explicit locking and advisory locks <https://www.postgresql.org/docs/current/explicit-locking.html>; transaction isolation <https://www.postgresql.org/docs/current/transaction-iso.html>
- PostgreSQL: row security policies <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>; `CREATE FUNCTION` (`SECURITY DEFINER`) <https://www.postgresql.org/docs/current/sql-createfunction.html>; error codes <https://www.postgresql.org/docs/current/errcodes-appendix.html>
- PostgreSQL: `EXPLAIN` <https://www.postgresql.org/docs/current/sql-explain.html>; `btree_gist` <https://www.postgresql.org/docs/current/btree-gist.html>
- All counts, buffers, sizes and test results come from this lesson's own runs on synthetic data; no external benchmark is cited.

---

## Appendix A. The scripts that ran

Each block is the file as executed (copied by script, not retyped). Run order: A.1, A.2, A.3, A.4, then A.5–A.8 as needed. `psql -h /tmp -p 5433 -U postgres -X -d meridian -f file.sql` was the invocation; adapt the connection to your Docker/psql setup. A.4 uses `random()` after `setseed(0.65)`; exact values depend on the server version's generator, so your counts may differ from mine while the invariants must still hold.

### A.1 Schema, constraints, triggers (`01_schema.sql`)

```sql
-- Capstone 1: e-commerce schema (PostgreSQL 16)
CREATE SCHEMA shop;
SET search_path = shop, public;
CREATE EXTENSION btree_gist SCHEMA shop;   -- for the price exclusion constraint

CREATE TABLE customer (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email      text        NOT NULL,
  full_name  text        NOT NULL,
  status     text        NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_name_not_blank CHECK (length(btrim(full_name)) > 0),
  CONSTRAINT customer_status_valid   CHECK (status IN ('active','blocked','deleted')),
  CONSTRAINT customer_email_format   CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1)
);
CREATE UNIQUE INDEX customer_email_uq ON customer (email);

CREATE TABLE address (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint  NOT NULL REFERENCES customer (id),
  line1       text    NOT NULL,
  city        text    NOT NULL,
  country     char(2) NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  postal_code text,
  is_default  boolean NOT NULL DEFAULT false
);
CREATE INDEX address_customer ON address (customer_id);
CREATE UNIQUE INDEX address_one_default ON address (customer_id) WHERE is_default;

CREATE TABLE category (
  id        int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id int REFERENCES category (id),
  name      text NOT NULL,
  slug      text NOT NULL UNIQUE,
  CONSTRAINT category_not_own_parent CHECK (id <> parent_id)
);
CREATE INDEX category_parent ON category (parent_id);

CREATE TABLE product (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku         text          NOT NULL UNIQUE,
  name        text          NOT NULL,
  category_id int           NOT NULL REFERENCES category (id),
  tax_rate    numeric(5,4)  NOT NULL DEFAULT 0.19,
  active      boolean       NOT NULL DEFAULT true,
  created_at  timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT product_sku_format CHECK (sku ~ '^[A-Z0-9-]{3,32}$'),
  CONSTRAINT product_tax_range  CHECK (tax_rate BETWEEN 0 AND 1)
);
CREATE INDEX product_category_active ON product (category_id) WHERE active;

-- valid-time price history (Lesson 24): no two price rows of a product may overlap
CREATE TABLE price (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint        NOT NULL REFERENCES product (id),
  amount     numeric(12,2) NOT NULL CHECK (amount >= 0),
  valid      tstzrange     NOT NULL CHECK (NOT isempty(valid)),
  EXCLUDE USING gist (product_id WITH =, valid WITH &&)
);

-- stock: a balance for fast reads and an append-only ledger (Lesson 64)
CREATE TABLE stock (
  product_id bigint PRIMARY KEY REFERENCES product (id),
  on_hand    int         NOT NULL CHECK (on_hand >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id     bigint        NOT NULL REFERENCES customer (id),
  status          text          NOT NULL DEFAULT 'pending',
  placed_at       timestamptz   NOT NULL DEFAULT now(),
  currency        char(3)       NOT NULL DEFAULT 'USD',
  subtotal        numeric(12,2) NOT NULL,
  tax             numeric(12,2) NOT NULL,
  total           numeric(12,2) NOT NULL,
  ship_to         jsonb         NOT NULL,
  idempotency_key text          NOT NULL,
  version         int           NOT NULL DEFAULT 1,
  CONSTRAINT orders_status_valid CHECK (status IN ('pending','paid','packed','shipped','delivered','cancelled','refunded')),
  CONSTRAINT orders_amounts_valid CHECK (subtotal >= 0 AND tax >= 0 AND total = subtotal + tax),
  CONSTRAINT orders_idempotency UNIQUE (customer_id, idempotency_key)
);
CREATE INDEX orders_customer_placed ON orders (customer_id, placed_at DESC, id DESC);
CREATE INDEX orders_open_placed ON orders (placed_at) WHERE status IN ('pending','paid','packed');

CREATE TABLE order_item (
  order_id   bigint        NOT NULL REFERENCES orders (id),
  line_no    int           NOT NULL,
  product_id bigint        NOT NULL REFERENCES product (id),
  qty        int           NOT NULL CHECK (qty > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  tax_rate   numeric(5,4)  NOT NULL,
  line_net   numeric(12,2) NOT NULL,
  PRIMARY KEY (order_id, line_no),
  UNIQUE (order_id, product_id),
  CONSTRAINT order_item_line_net CHECK (line_net = qty * unit_price)
);
CREATE INDEX order_item_product ON order_item (product_id);

CREATE TABLE stock_move (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint      NOT NULL REFERENCES product (id),
  kind       text        NOT NULL CHECK (kind IN ('receipt','issue','return','adjust')),
  qty        int         NOT NULL CHECK (qty > 0),
  order_id   bigint      REFERENCES orders (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_move_product ON stock_move (product_id, created_at, id);
CREATE INDEX stock_move_order ON stock_move (order_id) WHERE order_id IS NOT NULL;

CREATE TABLE payment (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     bigint        NOT NULL REFERENCES orders (id),
  amount       numeric(12,2) NOT NULL CHECK (amount > 0),
  status       text          NOT NULL CHECK (status IN ('captured','failed','refunded')),
  provider_ref text          NOT NULL UNIQUE,
  created_at   timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX payment_order ON payment (order_id);

CREATE TABLE order_transition (
  from_status text NOT NULL,
  to_status   text NOT NULL,
  PRIMARY KEY (from_status, to_status)
);
INSERT INTO order_transition VALUES
 ('pending','paid'),('pending','cancelled'),('paid','packed'),('paid','cancelled'),
 ('paid','refunded'),('packed','shipped'),('shipped','delivered'),('delivered','refunded');

CREATE TABLE order_status_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    bigint      NOT NULL REFERENCES orders (id),
  from_status text,
  to_status   text        NOT NULL,
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order ON order_status_history (order_id, id);

-- order lifecycle guard: legal transitions only, amounts and owner immutable, version bump
CREATE FUNCTION orders_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.customer_id <> OLD.customer_id OR NEW.subtotal <> OLD.subtotal
     OR NEW.tax <> OLD.tax OR NEW.total <> OLD.total OR NEW.currency <> OLD.currency THEN
    RAISE EXCEPTION 'order % amounts and owner are immutable', OLD.id USING ERRCODE = 'SH002';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF NOT EXISTS (SELECT 1 FROM order_transition WHERE from_status = OLD.status AND to_status = NEW.status) THEN
      RAISE EXCEPTION 'illegal order transition % -> %', OLD.status, NEW.status USING ERRCODE = 'SH003';
    END IF;
    NEW.version := OLD.version + 1;
    INSERT INTO order_status_history (order_id, from_status, to_status) VALUES (OLD.id, OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION orders_guard();

CREATE FUNCTION orders_first_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO order_status_history (order_id, from_status, to_status) VALUES (NEW.id, NULL, NEW.status);
  RETURN NEW;
END $$;
CREATE TRIGGER orders_first_history AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION orders_first_history();
```

### A.2 Functions and view (`02_functions.sql`)

```sql
SET search_path = shop, public;

-- place_order: the only way the application creates an order.
-- Custom SQLSTATEs: SH001 insufficient stock, SH010 no customer, SH011 customer not active,
-- SH012 bad address, SH013 bad item, SH014 no price / inactive product
CREATE FUNCTION place_order(p_items jsonb, p_key text, p_address bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = shop, pg_temp AS $$
DECLARE
  v_cust  bigint := nullif(current_setting('app.customer_id', true), '')::bigint;
  v_order bigint;
  v_ship  jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_sub   numeric(12,2);
  v_tax   numeric(12,2);
  r       record;
  v_price numeric(12,2);
  v_rate  numeric(5,4);
  v_n     int;
BEGIN
  IF v_cust IS NULL THEN RAISE EXCEPTION 'no customer in session' USING ERRCODE = 'SH010'; END IF;
  IF p_key IS NULL OR length(btrim(p_key)) = 0 THEN RAISE EXCEPTION 'idempotency key required' USING ERRCODE = 'SH013'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'items must be a non-empty array' USING ERRCODE = 'SH013';
  END IF;

  -- serialize concurrent retries of the same (customer, key); then a retry returns the original order
  PERFORM pg_advisory_xact_lock(hashtextextended(v_cust::text || ':' || p_key, 0));
  SELECT id INTO v_order FROM orders WHERE customer_id = v_cust AND idempotency_key = p_key;
  IF FOUND THEN RETURN v_order; END IF;

  IF NOT EXISTS (SELECT 1 FROM customer WHERE id = v_cust AND status = 'active') THEN
    RAISE EXCEPTION 'customer % is not active', v_cust USING ERRCODE = 'SH011';
  END IF;
  SELECT jsonb_build_object('line1', line1, 'city', city, 'country', country, 'postal_code', postal_code)
    INTO v_ship FROM address WHERE id = p_address AND customer_id = v_cust;
  IF v_ship IS NULL THEN RAISE EXCEPTION 'address % not found for customer', p_address USING ERRCODE = 'SH012'; END IF;

  -- one pass per product, in product id order (a fixed lock order avoids deadlocks between orders)
  FOR r IN SELECT (e->>'product_id')::bigint AS product_id, sum((e->>'qty')::int)::int AS qty
           FROM jsonb_array_elements(p_items) e GROUP BY 1 ORDER BY 1
  LOOP
    IF r.qty <= 0 THEN RAISE EXCEPTION 'quantity must be positive (product %)', r.product_id USING ERRCODE = 'SH013'; END IF;
    SELECT p.tax_rate, pr.amount INTO v_rate, v_price
    FROM product p JOIN price pr ON pr.product_id = p.id AND pr.valid @> now()
    WHERE p.id = r.product_id AND p.active;
    IF NOT FOUND THEN RAISE EXCEPTION 'product % is unavailable or has no current price', r.product_id USING ERRCODE = 'SH014'; END IF;

    UPDATE stock SET on_hand = on_hand - r.qty, updated_at = now()
    WHERE product_id = r.product_id AND on_hand >= r.qty;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN RAISE EXCEPTION 'insufficient stock for product %', r.product_id USING ERRCODE = 'SH001'; END IF;

    v_lines := v_lines || jsonb_build_object('product_id', r.product_id, 'qty', r.qty, 'unit_price', v_price, 'tax_rate', v_rate);
  END LOOP;

  SELECT sum(qty * unit_price), round(sum(qty * unit_price * tax_rate), 2)    -- tax rounded once per order
    INTO v_sub, v_tax
  FROM jsonb_to_recordset(v_lines) AS l(product_id bigint, qty int, unit_price numeric, tax_rate numeric);

  INSERT INTO orders (customer_id, subtotal, tax, total, ship_to, idempotency_key)
  VALUES (v_cust, v_sub, v_tax, v_sub + v_tax, v_ship, p_key) RETURNING id INTO v_order;

  INSERT INTO order_item (order_id, line_no, product_id, qty, unit_price, tax_rate, line_net)
  SELECT v_order, row_number() OVER (ORDER BY product_id), product_id, qty, unit_price, tax_rate, qty * unit_price
  FROM jsonb_to_recordset(v_lines) AS l(product_id bigint, qty int, unit_price numeric, tax_rate numeric);

  INSERT INTO stock_move (product_id, kind, qty, order_id)
  SELECT product_id, 'issue', qty, v_order FROM jsonb_to_recordset(v_lines) AS l(product_id bigint, qty int);

  RETURN v_order;
END $$;

-- pay_order: called by the payment-provider integration (idempotent on provider_ref)
CREATE FUNCTION pay_order(p_order bigint, p_amount numeric, p_ref text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = shop, pg_temp AS $$
DECLARE v_status text; v_total numeric;
BEGIN
  SELECT status, total INTO v_status, v_total FROM orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order % not found', p_order USING ERRCODE = 'SH020'; END IF;
  IF EXISTS (SELECT 1 FROM payment WHERE provider_ref = p_ref AND order_id = p_order) THEN RETURN; END IF;
  IF v_status <> 'pending' THEN RAISE EXCEPTION 'order % is %, not pending', p_order, v_status USING ERRCODE = 'SH021'; END IF;
  IF p_amount <> v_total THEN RAISE EXCEPTION 'amount % does not match order total %', p_amount, v_total USING ERRCODE = 'SH022'; END IF;
  INSERT INTO payment (order_id, amount, status, provider_ref) VALUES (p_order, p_amount, 'captured', p_ref);
  UPDATE orders SET status = 'paid' WHERE id = p_order;
END $$;

-- cancel_order: the customer cancels a pending order; stock is returned
CREATE FUNCTION cancel_order(p_order bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = shop, pg_temp AS $$
DECLARE v_cust bigint := nullif(current_setting('app.customer_id', true), '')::bigint; v_status text; r record;
BEGIN
  SELECT status INTO v_status FROM orders WHERE id = p_order AND customer_id = v_cust FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order % not found', p_order USING ERRCODE = 'SH020'; END IF;
  IF v_status <> 'pending' THEN RAISE EXCEPTION 'only pending orders can be cancelled (order is %)', v_status USING ERRCODE = 'SH021'; END IF;
  UPDATE orders SET status = 'cancelled' WHERE id = p_order;
  FOR r IN SELECT product_id, qty FROM order_item WHERE order_id = p_order ORDER BY product_id LOOP
    UPDATE stock SET on_hand = on_hand + r.qty, updated_at = now() WHERE product_id = r.product_id;
    INSERT INTO stock_move (product_id, kind, qty, order_id) VALUES (r.product_id, 'return', r.qty, p_order);
  END LOOP;
END $$;

-- reporting view without personal data
CREATE VIEW sales_daily AS
SELECT (placed_at AT TIME ZONE 'UTC')::date AS day, count(*) AS orders,
       sum(subtotal) AS net, sum(tax) AS tax, sum(total) AS gross
FROM orders WHERE status <> 'cancelled' GROUP BY 1;
```

### A.3 Roles, grants and RLS (`03_security.sql`)

```sql
SET search_path = shop, public;

CREATE ROLE shop_app NOLOGIN;        -- the customer-facing application
CREATE ROLE shop_payments NOLOGIN;   -- the payment-provider integration
CREATE ROLE shop_report NOLOGIN;     -- reporting, no personal data

GRANT USAGE ON SCHEMA shop TO shop_app, shop_payments, shop_report;
GRANT SELECT ON category, product, price, stock, orders, order_item, order_status_history, address, payment TO shop_app;
GRANT SELECT ON sales_daily TO shop_report;

REVOKE ALL ON FUNCTION place_order(jsonb, text, bigint), pay_order(bigint, numeric, text), cancel_order(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION place_order(jsonb, text, bigint), cancel_order(bigint) TO shop_app;
GRANT EXECUTE ON FUNCTION pay_order(bigint, numeric, text) TO shop_payments;

-- row level security: a customer sees only their own rows
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE address ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_orders  ON orders  FOR SELECT TO shop_app USING (customer_id = nullif(current_setting('app.customer_id', true), '')::bigint);
CREATE POLICY own_items   ON order_item FOR SELECT TO shop_app USING (order_id IN (SELECT id FROM orders));
CREATE POLICY own_history ON order_status_history FOR SELECT TO shop_app USING (order_id IN (SELECT id FROM orders));
CREATE POLICY own_address ON address FOR SELECT TO shop_app USING (customer_id = nullif(current_setting('app.customer_id', true), '')::bigint);
CREATE POLICY own_payment ON payment FOR SELECT TO shop_app USING (order_id IN (SELECT id FROM orders));
```

### A.4 Seed data (`04_seed.sql`)

```sql
SET search_path = shop, public;
SELECT setseed(0.65);

-- categories: 4 roots, 4 children each, 2 grandchildren each (52 rows)
INSERT INTO category (name, slug) SELECT 'Root ' || g, 'root-' || g FROM generate_series(1,4) g;
INSERT INTO category (parent_id, name, slug)
SELECT r.id, 'Group ' || r.id || '.' || g, 'group-' || r.id || '-' || g FROM category r, generate_series(1,4) g WHERE r.parent_id IS NULL;
INSERT INTO category (parent_id, name, slug)
SELECT c.id, 'Leaf ' || c.id || '.' || g, 'leaf-' || c.id || '-' || g FROM category c, generate_series(1,2) g WHERE c.parent_id IS NOT NULL AND c.name LIKE 'Group%';

-- 20,000 customers (2% blocked), one default address each plus an extra for about 30%
INSERT INTO customer (email, full_name, status, created_at)
SELECT 'user' || g || '@example.test', 'Customer ' || g, CASE WHEN g % 50 = 0 THEN 'blocked' ELSE 'active' END,
       '2023-06-01+00'::timestamptz + random() * interval '500 days'
FROM generate_series(1,20000) g;
INSERT INTO address (customer_id, line1, city, country, postal_code, is_default)
SELECT id, 'Street ' || id, 'City ' || (id % 40), 'CO', lpad((id % 99999)::text, 5, '0'), true FROM customer;
INSERT INTO address (customer_id, line1, city, country, postal_code, is_default)
SELECT id, 'Other ' || id, 'City ' || ((id + 7) % 40), 'CO', lpad((id % 99999)::text, 5, '0'), false FROM customer WHERE id % 10 < 3;

-- 2,000 products in leaf categories; 3 price versions each
INSERT INTO product (sku, name, category_id, tax_rate)
SELECT 'SKU-' || lpad(g::text, 5, '0'), 'Product ' || g, (SELECT array_agg(id ORDER BY id) FROM category WHERE slug LIKE 'leaf-%')[1 + (g % 32)],
       CASE WHEN g % 10 = 0 THEN 0.05 ELSE 0.19 END
FROM generate_series(1,2000) g;
INSERT INTO price (product_id, amount, valid)
SELECT p.id, v.amount, v.valid FROM product p,
LATERAL (SELECT round((5 + random()*195)::numeric, 2) AS base) b,
LATERAL (VALUES (b.base, tstzrange('2023-12-01+00', '2024-06-01+00')),
                (round(b.base * 1.10, 2), tstzrange('2024-06-01+00', '2024-10-01+00')),
                (round(b.base * 1.15, 2), tstzrange('2024-10-01+00', NULL))) v(amount, valid);

-- 100,000 orders in 2024 with 1 to 5 distinct products each (prices valid at placed_at)
CREATE TEMP TABLE seed_orders AS
SELECT g AS n, 1 + floor(20000 * power(random(), 1.5))::int AS customer_id,
       '2024-01-01+00'::timestamptz + random() * interval '365 days' AS placed_at,
       1 + floor(random()*5)::int AS nlines, random() AS r
FROM generate_series(1,100000) g;
UPDATE seed_orders SET customer_id = customer_id - 1 WHERE customer_id % 50 = 0;  -- blocked customers (id multiple of 50) get no seeded orders
CREATE TEMP TABLE seed_lines AS
SELECT DISTINCT ON (n, product_id) n, product_id, qty, placed_at
FROM (SELECT s.n, s.placed_at, 1 + floor(2000 * power(random(), 2))::int AS product_id, 1 + floor(random()*4)::int AS qty
      FROM seed_orders s, generate_series(1,5) l WHERE l <= s.nlines) x
ORDER BY n, product_id;
CREATE TEMP TABLE seed_priced AS
SELECT l.n, l.product_id, l.qty, pr.amount AS unit_price, p.tax_rate, row_number() OVER (PARTITION BY l.n ORDER BY l.product_id) AS line_no
FROM seed_lines l JOIN product p ON p.id = l.product_id JOIN price pr ON pr.product_id = l.product_id AND pr.valid @> l.placed_at;
CREATE TEMP TABLE seed_tot AS
SELECT n, sum(qty * unit_price) AS subtotal, round(sum(qty * unit_price * tax_rate), 2) AS tax FROM seed_priced GROUP BY n;

INSERT INTO orders (customer_id, status, placed_at, subtotal, tax, total, ship_to, idempotency_key)
SELECT s.customer_id, 'pending', s.placed_at, t.subtotal, t.tax, t.subtotal + t.tax,
       (SELECT jsonb_build_object('line1', a.line1, 'city', a.city, 'country', a.country, 'postal_code', a.postal_code) FROM address a WHERE a.customer_id = s.customer_id AND a.is_default),
       'seed-' || s.n
FROM seed_orders s JOIN seed_tot t USING (n) ORDER BY s.n;
CREATE TEMP TABLE seed_map AS SELECT replace(idempotency_key, 'seed-', '')::int AS n, id AS order_id FROM orders;
INSERT INTO order_item (order_id, line_no, product_id, qty, unit_price, tax_rate, line_net)
SELECT m.order_id, p.line_no, p.product_id, p.qty, p.unit_price, p.tax_rate, p.qty * p.unit_price FROM seed_priced p JOIN seed_map m USING (n);

-- target statuses: 78% delivered, 5% shipped, 3% packed, 2% paid, 2% pending, 6% cancelled, 4% refunded
CREATE TEMP TABLE seed_target AS
SELECT m.order_id, CASE WHEN s.r < .78 THEN 'delivered' WHEN s.r < .83 THEN 'shipped' WHEN s.r < .86 THEN 'packed' WHEN s.r < .88 THEN 'paid'
                        WHEN s.r < .90 THEN 'pending' WHEN s.r < .96 THEN 'cancelled' ELSE 'refunded' END AS target
FROM seed_orders s JOIN seed_map m USING (n);
UPDATE orders o SET status = 'paid'      FROM seed_target t WHERE t.order_id = o.id AND t.target IN ('paid','packed','shipped','delivered','refunded');
UPDATE orders o SET status = 'packed'    FROM seed_target t WHERE t.order_id = o.id AND t.target IN ('packed','shipped','delivered');
UPDATE orders o SET status = 'shipped'   FROM seed_target t WHERE t.order_id = o.id AND t.target IN ('shipped','delivered');
UPDATE orders o SET status = 'delivered' FROM seed_target t WHERE t.order_id = o.id AND t.target = 'delivered';
UPDATE orders o SET status = 'refunded'  FROM seed_target t WHERE t.order_id = o.id AND t.target = 'refunded';
UPDATE orders o SET status = 'cancelled' FROM seed_target t WHERE t.order_id = o.id AND t.target = 'cancelled';

-- payments: one captured payment for every order that was paid; a refund row for refunded orders
INSERT INTO payment (order_id, amount, status, provider_ref, created_at)
SELECT o.id, o.total, 'captured', 'seed-pay-' || o.id, o.placed_at + interval '5 minutes' FROM orders o JOIN seed_target t ON t.order_id = o.id
WHERE t.target IN ('paid','packed','shipped','delivered','refunded');
INSERT INTO payment (order_id, amount, status, provider_ref, created_at)
SELECT o.id, o.total, 'refunded', 'seed-refund-' || o.id, o.placed_at + interval '3 days' FROM orders o JOIN seed_target t ON t.order_id = o.id WHERE t.target = 'refunded';

-- stock ledger: issues at placed_at, returns for cancelled orders, and one receipt per product sized to cover the net issues
INSERT INTO stock_move (product_id, kind, qty, order_id, created_at)
SELECT i.product_id, 'issue', i.qty, i.order_id, o.placed_at FROM order_item i JOIN orders o ON o.id = i.order_id;
INSERT INTO stock_move (product_id, kind, qty, order_id, created_at)
SELECT i.product_id, 'return', i.qty, i.order_id, o.placed_at + interval '1 day' FROM order_item i JOIN orders o ON o.id = i.order_id WHERE o.status = 'cancelled';
INSERT INTO stock_move (product_id, kind, qty, created_at)
SELECT p.id, 'receipt',
       coalesce((SELECT sum(CASE kind WHEN 'issue' THEN qty WHEN 'return' THEN -qty ELSE 0 END) FROM stock_move m WHERE m.product_id = p.id), 0) + 20 + floor(random()*400)::int,
       '2023-11-30+00' FROM product p;
INSERT INTO stock (product_id, on_hand)
SELECT product_id, sum(CASE kind WHEN 'receipt' THEN qty WHEN 'return' THEN qty WHEN 'issue' THEN -qty ELSE 0 END)::int FROM stock_move GROUP BY product_id;
ANALYZE;
```

### A.5 Test suite, 59 tests in one rolled-back transaction (`05_tests.sql`)

```sql
-- Capstone 1 test script: every test runs inside one transaction that is rolled back at the end.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = shop, public;
CREATE TEMP TABLE results (n serial, name text, ok boolean, detail text);
GRANT ALL ON results TO PUBLIC;
GRANT USAGE ON SEQUENCE results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.check_(p_name text, p_ok boolean, p_detail text DEFAULT NULL) RETURNS void
  LANGUAGE sql AS $$ INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, coalesce(p_ok, false), p_detail) $$;
CREATE FUNCTION pg_temp.expect_err(p_name text, p_stmt text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, SQLSTATE = p_state, 'got ' || SQLSTATE || ' expected ' || p_state);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check_(text, boolean, text), pg_temp.expect_err(text, text, text) TO PUBLIC;

-- fixtures
SELECT id AS cust FROM customer WHERE id = 1 \gset
SELECT id AS addr FROM address WHERE customer_id = 1 AND is_default \gset
SELECT id AS other_addr FROM address WHERE customer_id = 2 AND is_default \gset
SELECT product_id AS p1 FROM stock WHERE product_id = 1500 \gset
SELECT product_id AS p2 FROM stock WHERE product_id = 1600 \gset
SELECT on_hand AS s1 FROM stock WHERE product_id = :p1 \gset
SELECT on_hand AS s2 FROM stock WHERE product_id = :p2 \gset
SET LOCAL app.customer_id = '1';

-- ---------- constraints ----------
SELECT pg_temp.expect_err('C01 e-mail must be lower case', $$INSERT INTO customer (email, full_name) VALUES ('Mixed@Example.test', 'X')$$, '23514');
SELECT pg_temp.expect_err('C02 duplicate e-mail rejected', $$INSERT INTO customer (email, full_name) VALUES ('user1@example.test', 'X')$$, '23505');
SELECT pg_temp.expect_err('C03 two default addresses rejected', format($$INSERT INTO address (customer_id, line1, city, country, is_default) VALUES (1, 'x', 'y', 'CO', true)$$), '23505');
SELECT pg_temp.expect_err('C04 category cannot be its own parent', $$UPDATE category SET parent_id = id WHERE id = 1$$, '23514');
SELECT pg_temp.expect_err('C05 overlapping price periods rejected', format($$INSERT INTO price (product_id, amount, valid) VALUES (%s, 1.00, tstzrange('2024-07-01+00', '2024-08-01+00'))$$, :p1), '23P01');
SELECT pg_temp.expect_err('C06 order total must equal subtotal + tax', $$INSERT INTO orders (customer_id, subtotal, tax, total, ship_to, idempotency_key) VALUES (1, 10, 1, 12, '{}', 'bad-total')$$, '23514');
SELECT pg_temp.expect_err('C07 line_net must equal qty * unit_price', $$UPDATE order_item SET line_net = line_net + 1 WHERE order_id = 1 AND line_no = 1$$, '23514');
SELECT pg_temp.expect_err('C08 quantity must be positive', $$UPDATE order_item SET qty = 0 WHERE order_id = 1 AND line_no = 1$$, '23514');
SELECT pg_temp.expect_err('C09 negative stock rejected', format($$UPDATE stock SET on_hand = -1 WHERE product_id = %s$$, :p1), '23514');
SELECT pg_temp.expect_err('C10 duplicate idempotency key rejected', format($$INSERT INTO orders (customer_id, subtotal, tax, total, ship_to, idempotency_key) SELECT customer_id, 0, 0, 0, ship_to, idempotency_key FROM orders WHERE id = 1$$), '23505');
SELECT pg_temp.expect_err('C11 same product twice in an order rejected', $$INSERT INTO order_item (order_id, line_no, product_id, qty, unit_price, tax_rate, line_net) SELECT order_id, 99, product_id, 1, 1, 0.19, 1 FROM order_item WHERE order_id = 1 AND line_no = 1$$, '23505');
SELECT pg_temp.expect_err('C12 provider reference is unique', $$INSERT INTO payment (order_id, amount, status, provider_ref) VALUES (1, 1, 'captured', 'seed-pay-' || (SELECT min(order_id) FROM payment))$$, '23505');

-- ---------- order lifecycle ----------
SELECT id AS pend FROM orders WHERE status = 'pending' ORDER BY id LIMIT 1 \gset
SELECT id AS dlv FROM orders WHERE status = 'delivered' ORDER BY id LIMIT 1 \gset
SELECT pg_temp.expect_err('L01 pending -> shipped is illegal', format($$UPDATE orders SET status = 'shipped' WHERE id = %s$$, :pend), 'SH003');
SELECT pg_temp.expect_err('L02 delivered -> pending is illegal', format($$UPDATE orders SET status = 'pending' WHERE id = %s$$, :dlv), 'SH003');
SELECT pg_temp.expect_err('L03 amounts are immutable', format($$UPDATE orders SET subtotal = subtotal + 1, total = total + 1 WHERE id = %s$$, :pend), 'SH002');
SELECT pg_temp.expect_err('L04 owner is immutable', format($$UPDATE orders SET customer_id = 2 WHERE id = %s$$, :pend), 'SH002');
SELECT count(*) AS h0 FROM order_status_history WHERE order_id = :dlv \gset
UPDATE orders SET status = 'refunded' WHERE id = :dlv;
SELECT pg_temp.check_('L05 legal transition writes history and bumps version', (SELECT count(*) FROM order_status_history WHERE order_id = :dlv) = :h0 + 1 AND (SELECT version FROM orders WHERE id = :dlv) > 1);

-- ---------- place_order ----------
SELECT place_order(jsonb_build_array(jsonb_build_object('product_id', :p1, 'qty', 2), jsonb_build_object('product_id', :p2, 'qty', 3)), 'test-key-1', :addr) AS o1 \gset
SELECT pg_temp.check_('F01 stock decreased', (SELECT on_hand FROM stock WHERE product_id = :p1) = :s1 - 2 AND (SELECT on_hand FROM stock WHERE product_id = :p2) = :s2 - 3);
SELECT pg_temp.check_('F02 ledger has the two issues', (SELECT count(*) FROM stock_move WHERE order_id = :o1 AND kind = 'issue') = 2);
SELECT pg_temp.check_('F03 totals recomputed independently',
  (SELECT subtotal = (SELECT sum(qty * unit_price) FROM order_item WHERE order_id = o.id)
      AND tax = round((SELECT sum(qty * unit_price * tax_rate) FROM order_item WHERE order_id = o.id), 2)
      AND total = subtotal + tax FROM orders o WHERE o.id = :o1));
SELECT pg_temp.check_('F04 unit price is the price valid now',
  (SELECT bool_and(i.unit_price = pr.amount) FROM order_item i JOIN price pr ON pr.product_id = i.product_id AND pr.valid @> now() WHERE i.order_id = :o1));
SELECT pg_temp.check_('F05 new order is pending with one history row and a shipping snapshot',
  (SELECT status = 'pending' AND ship_to ? 'line1' FROM orders WHERE id = :o1) AND (SELECT count(*) FROM order_status_history WHERE order_id = :o1) = 1);
SELECT place_order(jsonb_build_array(jsonb_build_object('product_id', :p1, 'qty', 2), jsonb_build_object('product_id', :p2, 'qty', 3)), 'test-key-1', :addr) AS o1b \gset
SELECT pg_temp.check_('F06 retry with the same key returns the same order and moves no stock',
  :o1b = :o1 AND (SELECT on_hand FROM stock WHERE product_id = :p1) = :s1 - 2 AND (SELECT count(*) FROM stock_move WHERE order_id = :o1) = 2);
SELECT place_order(jsonb_build_array(jsonb_build_object('product_id', :p1, 'qty', 1), jsonb_build_object('product_id', :p1, 'qty', 2)), 'test-key-2', :addr) AS o2 \gset
SELECT pg_temp.check_('F07 repeated product lines are merged (qty 3, one line)',
  (SELECT count(*) = 1 AND max(qty) = 3 FROM order_item WHERE order_id = :o2));
SELECT pg_temp.expect_err('F08 insufficient stock raises SH001', format($$SELECT place_order(jsonb_build_array(jsonb_build_object('product_id', %s, 'qty', 1), jsonb_build_object('product_id', %s, 'qty', 999999)), 'test-key-3', %s)$$, :p1, :p2, :addr), 'SH001');
SELECT pg_temp.check_('F09 failed order left no trace (stock of the other line, no order, no ledger)',
  (SELECT on_hand FROM stock WHERE product_id = :p1) = :s1 - 5 AND NOT EXISTS (SELECT 1 FROM orders WHERE idempotency_key = 'test-key-3'));
SELECT pg_temp.expect_err('F10 empty items rejected', format($$SELECT place_order('[]'::jsonb, 'test-key-4', %s)$$, :addr), 'SH013');
SELECT pg_temp.expect_err('F11 non-positive quantity rejected', format($$SELECT place_order('[{"product_id": 1500, "qty": 0}]'::jsonb, 'test-key-5', %s)$$, :addr), 'SH013');
SELECT pg_temp.expect_err('F12 another customer''s address rejected', format($$SELECT place_order('[{"product_id": 1500, "qty": 1}]'::jsonb, 'test-key-6', %s)$$, :other_addr), 'SH012');
UPDATE product SET active = false WHERE id = :p2;
SELECT pg_temp.expect_err('F13 inactive product rejected', format($$SELECT place_order('[{"product_id": 1600, "qty": 1}]'::jsonb, 'test-key-7', %s)$$, :addr), 'SH014');
UPDATE product SET active = true WHERE id = :p2;
UPDATE price SET valid = tstzrange(lower(valid), '2025-01-01+00') WHERE product_id = :p2 AND upper_inf(valid);
SELECT pg_temp.expect_err('F14 product without a current price rejected', format($$SELECT place_order('[{"product_id": 1600, "qty": 1}]'::jsonb, 'test-key-8', %s)$$, :addr), 'SH014');
UPDATE customer SET status = 'blocked' WHERE id = 1;
SELECT pg_temp.expect_err('F15 blocked customer rejected', format($$SELECT place_order('[{"product_id": 1500, "qty": 1}]'::jsonb, 'test-key-9', %s)$$, :addr), 'SH011');
UPDATE customer SET status = 'active' WHERE id = 1;
RESET app.customer_id;
SELECT pg_temp.expect_err('F16 no customer in session rejected', format($$SELECT place_order('[{"product_id": 1500, "qty": 1}]'::jsonb, 'test-key-10', %s)$$, :addr), 'SH010');
SET LOCAL app.customer_id = '1';

-- ---------- pay and cancel ----------
SELECT total AS tot FROM orders WHERE id = :o1 \gset
SELECT pg_temp.expect_err('P01 wrong amount rejected', format($$SELECT pay_order(%s, %s, 'test-pay-1')$$, :o1, :tot + 1), 'SH022');
SELECT pay_order(:o1, :tot, 'test-pay-1');
SELECT pg_temp.check_('P02 payment captured and order paid', (SELECT status FROM orders WHERE id = :o1) = 'paid' AND (SELECT count(*) FROM payment WHERE order_id = :o1 AND status = 'captured') = 1);
SELECT pay_order(:o1, :tot, 'test-pay-1');
SELECT pg_temp.check_('P03 retry with the same provider reference is idempotent', (SELECT count(*) FROM payment WHERE order_id = :o1) = 1);
SELECT pg_temp.expect_err('P04 paying a paid order with a new reference rejected', format($$SELECT pay_order(%s, %s, 'test-pay-2')$$, :o1, :tot), 'SH021');
SELECT pg_temp.expect_err('P05 cancel of a paid order rejected', format($$SELECT cancel_order(%s)$$, :o1), 'SH021');
SELECT on_hand AS s1b FROM stock WHERE product_id = :p1 \gset
SELECT cancel_order(:o2);
SELECT pg_temp.check_('P06 cancel returns stock and writes a return move',
  (SELECT on_hand FROM stock WHERE product_id = :p1) = :s1b + 3 AND (SELECT status FROM orders WHERE id = :o2) = 'cancelled'
  AND (SELECT count(*) FROM stock_move WHERE order_id = :o2 AND kind = 'return') = 1);
SELECT pg_temp.expect_err('P07 cancel of another customer''s order rejected', format($$SELECT cancel_order(%s)$$, :dlv), 'SH020');

-- ---------- security ----------
SELECT count(*) AS own_orders FROM orders WHERE customer_id = 1 \gset
SET LOCAL ROLE shop_app;
SELECT count(*) AS seen FROM orders \gset
SELECT count(*) AS seen_other FROM orders WHERE customer_id <> 1 \gset
SELECT count(*) AS seen_items FROM order_item WHERE order_id NOT IN (SELECT id FROM orders) \gset
SELECT count(*) AS seen_addr FROM address WHERE customer_id <> 1 \gset
RESET ROLE;
SELECT pg_temp.check_('S01 RLS: the application sees only its own orders', :seen = :own_orders AND :seen_other = 0);
SELECT pg_temp.check_('S02 RLS: no foreign items or addresses', :seen_items = 0 AND :seen_addr = 0);
SET LOCAL ROLE shop_app;
SELECT pg_temp.expect_err('S03 application cannot UPDATE orders directly', $$UPDATE orders SET status = 'cancelled'$$, '42501');
SELECT pg_temp.expect_err('S04 application cannot INSERT stock', $$INSERT INTO stock VALUES (1, 1)$$, '42501');
SELECT pg_temp.expect_err('S05 application cannot DELETE order items', $$DELETE FROM order_item$$, '42501');
SELECT pg_temp.expect_err('S06 application cannot call pay_order', $$SELECT pay_order(1, 1, 'x')$$, '42501');
SELECT place_order('[{"product_id": 1500, "qty": 1}]'::jsonb, 'test-key-11', :addr) AS o3 \gset
RESET ROLE;
SELECT pg_temp.check_('S07 application can place an order through the function', :o3 IS NOT NULL);
SET LOCAL ROLE shop_payments;
SELECT pg_temp.expect_err('S08 payment role cannot place orders', format($$SELECT place_order('[{"product_id": 1500, "qty": 1}]'::jsonb, 'test-key-12', %s)$$, :addr), '42501');
SELECT pg_temp.expect_err('S09 payment role cannot read customers', $$SELECT * FROM customer$$, '42501');
RESET ROLE;
SET LOCAL ROLE shop_report;
SELECT count(*) AS report_rows FROM sales_daily \gset
SELECT pg_temp.expect_err('S10 report role cannot read orders', $$SELECT * FROM orders$$, '42501');
SELECT pg_temp.expect_err('S11 report role cannot read customers', $$SELECT * FROM customer$$, '42501');
RESET ROLE;
SELECT pg_temp.check_('S12 report role reads the aggregated view', :report_rows > 0);

-- ---------- global invariants (after all the changes above) ----------
SELECT pg_temp.check_('I01 order subtotal = sum of line_net for every order', NOT EXISTS (SELECT 1 FROM orders o JOIN (SELECT order_id, sum(line_net) s FROM order_item GROUP BY 1) i ON i.order_id = o.id WHERE o.subtotal <> i.s));
SELECT pg_temp.check_('I02 order tax = tax rounded once per order for every order', NOT EXISTS (SELECT 1 FROM orders o JOIN (SELECT order_id, round(sum(line_net * tax_rate), 2) t FROM order_item GROUP BY 1) i ON i.order_id = o.id WHERE o.tax <> i.t));
SELECT pg_temp.check_('I03 stock balance = ledger for every product', NOT EXISTS (SELECT 1 FROM stock s JOIN (SELECT product_id, sum(CASE kind WHEN 'receipt' THEN qty WHEN 'return' THEN qty WHEN 'issue' THEN -qty ELSE 0 END) l FROM stock_move GROUP BY 1) m USING (product_id) WHERE s.on_hand <> m.l));
SELECT pg_temp.check_('I04 no order without items or history', NOT EXISTS (SELECT 1 FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_item i WHERE i.order_id = o.id) OR NOT EXISTS (SELECT 1 FROM order_status_history h WHERE h.order_id = o.id)));
SELECT pg_temp.check_('I05 captured payments equal the total for paid-state orders', NOT EXISTS (SELECT 1 FROM orders o WHERE o.status IN ('paid','packed','shipped','delivered') AND (SELECT coalesce(sum(amount), 0) FROM payment p WHERE p.order_id = o.id AND p.status = 'captured') <> o.total));
SELECT pg_temp.check_('I06 unit price equals the price valid at placed_at', NOT EXISTS (SELECT 1 FROM order_item i JOIN orders o ON o.id = i.order_id JOIN price p ON p.product_id = i.product_id AND p.valid @> o.placed_at WHERE p.amount <> i.unit_price));
SELECT pg_temp.check_('I07 the last history row matches the order status', NOT EXISTS (SELECT 1 FROM orders o WHERE (SELECT to_status FROM order_status_history h WHERE h.order_id = o.id ORDER BY h.id DESC LIMIT 1) <> o.status));

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

### A.6 Workload queries Q1–Q7 (`06_queries.sql`)

```sql
-- Capstone 1: query workload. Plans use ANALYZE, BUFFERS, no timings.
SET search_path = shop, public;
SET max_parallel_workers_per_gather = 0;
\set ECHO none
\o /dev/null
ANALYZE;
\o
\echo '=== Q1 order history, first page (customer 777, newest first, 20 rows)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT id, placed_at, status, total FROM orders WHERE customer_id = 777 ORDER BY placed_at DESC, id DESC LIMIT 20;

\echo '=== Q1b keyset page 2 (row-value comparison)'
SELECT placed_at AS k_at, id AS k_id FROM orders WHERE customer_id = 777 ORDER BY placed_at DESC, id DESC OFFSET 4 LIMIT 1 \gset
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT id, placed_at, status, total FROM orders WHERE customer_id = 777 AND (placed_at, id) < (:'k_at', :k_id) ORDER BY placed_at DESC, id DESC LIMIT 20;

\echo '=== Q2 order detail (one order, items + product names)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT o.id, o.status, o.total, i.line_no, p.sku, p.name, i.qty, i.unit_price, i.line_net
FROM orders o JOIN order_item i ON i.order_id = o.id JOIN product p ON p.id = i.product_id WHERE o.id = 54321 ORDER BY i.line_no;

\echo '=== Q3 top 3 products by revenue per top-level category (non-cancelled)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH RECURSIVE tree AS (
  SELECT id, id AS root FROM category WHERE parent_id IS NULL
  UNION ALL SELECT c.id, t.root FROM category c JOIN tree t ON c.parent_id = t.id),
rev AS (
  SELECT t.root, i.product_id, sum(i.line_net) AS net
  FROM order_item i JOIN orders o ON o.id = i.order_id AND o.status <> 'cancelled'
  JOIN product p ON p.id = i.product_id JOIN tree t ON t.id = p.category_id GROUP BY 1, 2),
ranked AS (SELECT *, row_number() OVER (PARTITION BY root ORDER BY net DESC, product_id) AS rn FROM rev)
SELECT root, product_id, net FROM ranked WHERE rn <= 3 ORDER BY root, rn;

\echo '=== Q4 monthly revenue in America/Bogota'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT date_trunc('month', placed_at AT TIME ZONE 'America/Bogota') AS month, count(*), sum(total)
FROM orders WHERE status <> 'cancelled' GROUP BY 1 ORDER BY 1;

\echo '=== Q5 low stock: on_hand below 30-day demand (anchored at max(placed_at))'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
WITH anchor AS (SELECT max(placed_at) AS t FROM orders),
demand AS (
  SELECT m.product_id, sum(m.qty) AS q FROM stock_move m, anchor a
  WHERE m.kind = 'issue' AND m.created_at > a.t - interval '30 days' GROUP BY 1)
SELECT s.product_id, s.on_hand, d.q FROM stock s JOIN demand d USING (product_id) WHERE s.on_hand < d.q ORDER BY s.on_hand - d.q LIMIT 10;

\echo '=== Q6 customer lifetime value, top 5 (paid-state orders only)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT c.id, c.email, count(*) AS orders, sum(o.total) AS ltv
FROM orders o JOIN customer c ON c.id = o.customer_id
WHERE o.status IN ('paid','packed','shipped','delivered') GROUP BY c.id ORDER BY ltv DESC, c.id LIMIT 5;

\echo '=== Q7 operations queue: oldest 50 open orders (partial index)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT id, status, placed_at FROM orders WHERE status IN ('pending','paid','packed') ORDER BY placed_at LIMIT 50;
```

### A.7 Migration demo (`07_migration.sql`)

```sql
-- Capstone 1: online-style migration demo (expand / backfill / contract-ready)
SET search_path = shop, public;
\echo '--- relfilenode and size before'
SELECT relfilenode, pg_relation_size('orders') AS bytes FROM pg_class WHERE oid = 'shop.orders'::regclass \gset before_
\echo :before_relfilenode :before_bytes
\echo '--- 1. expand: add a column with a constant default (no table rewrite on PostgreSQL 11+)'
ALTER TABLE orders ADD COLUMN shipping_method text NOT NULL DEFAULT 'standard';
SELECT (relfilenode = :before_relfilenode) AS same_relfilenode, (pg_relation_size('orders') = :before_bytes) AS same_size FROM pg_class WHERE oid = 'shop.orders'::regclass;
\echo '--- 2. add a CHECK without scanning, then validate separately'
ALTER TABLE orders ADD CONSTRAINT orders_shipping_method_ck CHECK (shipping_method IN ('standard','express','pickup')) NOT VALID;
SELECT convalidated FROM pg_constraint WHERE conname = 'orders_shipping_method_ck';
ALTER TABLE orders VALIDATE CONSTRAINT orders_shipping_method_ck;
SELECT convalidated FROM pg_constraint WHERE conname = 'orders_shipping_method_ck';
\echo '--- 3. new index without blocking writes'
CREATE INDEX CONCURRENTLY orders_placed_at ON orders (placed_at);
SELECT indisvalid, indisready FROM pg_index WHERE indexrelid = 'shop.orders_placed_at'::regclass;
\echo '--- 4. the application starts writing the new column; legacy rows keep the default'
SELECT shipping_method, count(*) FROM orders GROUP BY 1;
\echo '--- a failed concurrent build leaves an INVALID index: simulate by building a unique index that cannot succeed'
CREATE UNIQUE INDEX CONCURRENTLY orders_bad_unique ON orders (customer_id);
SELECT indisvalid FROM pg_index WHERE indexrelid = 'shop.orders_bad_unique'::regclass;
DROP INDEX CONCURRENTLY orders_bad_unique;
```

### A.8 Concurrency helper (`one.sh`; run it from a shell in parallel, see section 7.2)

```bash
#!/bin/bash
# $1 = customer id, $2 = idempotency key, $3 = qty
psql -h /tmp -p 5433 -U postgres -X -At -d meridian -v ON_ERROR_STOP=1 <<SQL 2>&1 | tr '\n' ' ' | sed 's/^/c'$1': /; s/$/\n/'
SET search_path = shop; SET app.customer_id = '$1';
SELECT place_order('[{"product_id": 9001, "qty": $3}]'::jsonb, '$2', (SELECT id FROM address WHERE customer_id = $1 AND is_default));
SQL
```

The race experiment ran `./one.sh $c "race-$c" 1 &` for customers 11–22 against a product with 5 units (created with `INSERT ... OVERRIDING SYSTEM VALUE`, a price row, a `stock` row of 5 and a matching `receipt` ledger row); the duplicate experiment ran `./one.sh 30 dup-key 1 &` eight times after restocking 5 units through a `receipt` row.
