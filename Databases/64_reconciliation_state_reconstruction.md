---
layout: default
title: "Lesson 64 — Inventory, Financial Calculations, Historical State and Data Reconciliation"
---

# Lesson 64 — Inventory, Financial Calculations, Historical State and Data Reconciliation

**Module 22 — Advanced SQL Problem Solving** · Lesson 4 of 4 (**Module 22 complete**)
**Prerequisites:** [Lesson 6](06_numeric_text_boolean_types.md) (`numeric`, rounding), [Lesson 14](14_outer_semi_anti_joins.md) (full and anti joins), [Lesson 18](18_recursive_ctes_lateral.md) (recursion), [Lesson 21](21_window_analytics_patterns.md) (windows), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (valid-time ranges, audit logs), [Lesson 38](38_transactions_acid.md) and [Lesson 43](43_optimistic_pessimistic_patterns.md) (transactions, concurrency patterns), [Lesson 61](61_hierarchies_gaps_islands_dedup.md) (deduplication), [Lesson 62](62_sessionization_time_series.md) (state-dependent calculations).
**Next:** Lesson 65 — Capstone 1: E-commerce (Module 23, see [roadmap](00_roadmap.md)).

**Scope:** four problem families where a number is **supposed to be exactly right**.

1. **Inventory:** stock as an append-only **ledger**, a balance table beside it, drift detection, the **oversell race**, and **FIFO cost of goods sold** computed set-based and checked against a procedural run.
2. **Financial calculations:** which rounding the database applies, per-line vs per-order rounding, float drift, **allocating cents** without losing any, and a loan schedule with a final-payment adjustment.
3. **Historical state:** bitemporal tables (valid time × recorded time) and reconstructing "the row as of time T" from a log of partial changes.
4. **Reconciliation:** comparing two systems with a `FULL OUTER JOIN`, `EXCEPT` vs `EXCEPT ALL`, tolerances, **offsetting errors**, duplicates, and bucket checksums.

**About the outputs:** every output was produced on the lab's **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`) in `psql`, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Side effects, all reversed: the cluster was **found stopped at the start of the lesson and restarted** with the lab's start script (data intact); everything lived in scratch schema `k`, including the `btree_gist` extension and a custom aggregate that I created there (dropped with the schema: afterwards no schema `k`, no `btree_gist` extension, 200,000 orders with `sum(total)` still 50,992,320.00, `wal_level` `replica`, no stray sessions); four short background `psql` sessions ran the concurrency tests in 1.3 and finished on their own (their temporary output files were deleted). Meridian's tables were only read. **The stock ledger, price history, change log and the "system B" copy are synthetic**, generated with `random()` after `setseed`; I report their shape, and exact numbers will differ if you regenerate them. **I made no timing measurements**; performance is buffer counts and plan shapes. One of my first concurrency outputs was unreadable (the `psql -At` mode hid command tags), so I reran that case with `RETURNING` counts (1.3).

---

## 0. Retrieval warm-up

1. In Lesson 6, why does `sum(round(x))` not equal `round(sum(x))`?
2. In Lesson 24, what does an exclusion constraint with `&&` on a range prevent?
3. In Lesson 43, what is the difference between an optimistic and a pessimistic pattern?
4. Predict: after a retroactive correction, should the old (wrong) row be deleted or kept? (Answer in 4.1.)

---

## 1. Inventory: a ledger and a balance

### 1.1 The ledger

`mv(id, product_id, ts, kind, qty, unit_cost)`: one row per movement, `kind` is `receipt` (adds stock, with a unit cost) or `issue` (removes stock), `qty` always positive. **Synthetic data [16.15]:** 20 products, **3,000 movements**: **799 receipts (85,543 units)** and **2,201 issues (44,615 units)**, generated so that an issue is made only when stock covers it.

```sql
-- on hand
SELECT product_id, sum(CASE kind WHEN 'receipt' THEN qty ELSE -qty END) AS on_hand FROM mv GROUP BY 1;

-- running balance (must never go below 0 if negative stock is not allowed)
SELECT *, sum(CASE kind WHEN 'receipt' THEN qty ELSE -qty END) OVER (PARTITION BY product_id ORDER BY ts, id) AS running
FROM mv;
```

Observed: total on hand **40,928** units, smallest per-product on hand **322**, and the **minimum running balance over all movements was 0** (some issue emptied a product exactly; none went negative). A ledger is **append-only**: a mistake is fixed by a compensating movement, not an `UPDATE`, so history stays auditable (Lesson 24).

### 1.2 A balance table beside the ledger, and drift

Keeping `stock(product_id, on_hand)` with `CHECK (on_hand >= 0)` makes reads cheap. Two problems follow, both observed **[16.15]**:

- **Drift:** I changed `stock` by hand for two products (+3 and -12) and compared with the ledger sum. The reconciliation query found exactly them: product 7 (**3,298** in the table vs **3,295** from the ledger, drift **+3**) and product 15 (**1,324** vs **1,336**, drift **-12**). Run this check on a schedule; any row it returns is a bug in the writer, not in the report.
- **The `CHECK` protects the table, not the ledger:** setting `on_hand = -1` failed with `violates check constraint "stock_on_hand_check"`, but nothing stops a ledger issue that *would* make the true balance negative; that rule must be enforced where the issue is written (next).

### 1.3 The oversell race

Two sessions each issue **4 units** against `on_hand = 5` (default `READ COMMITTED`, Lesson 40), run as real concurrent sessions **[16.15]**:

| Pattern | What happened |
|---|---|
| **Read-then-write:** `SELECT on_hand` (both saw **5**), then `UPDATE ... SET on_hand = 1` | Both updates succeeded; final `on_hand` = **1**, so **8 units were issued from a stock of 5** (a lost update; the `CHECK` could not see it because each session wrote a valid value) |
| **Atomic conditional update:** `UPDATE ... SET on_hand = on_hand - 4 WHERE product_id = 2 AND on_hand >= 4` | Session A updated **1** row; session B (which waited for A's row lock) updated **0** rows; final `on_hand` = **1**; the application sees "0 rows" and rejects the second issue |

```sql
UPDATE stock SET on_hand = on_hand - $qty WHERE product_id = $p AND on_hand >= $qty;
-- rows affected = 0  → insufficient stock, do not insert the ledger row
```

Do the balance update and the ledger insert **in one transaction** so they commit together (Lesson 39). My first output for this test was unreadable because `psql -At` suppresses command tags; the second run used `RETURNING` counts. Isolation level, advisory locks and `SELECT ... FOR UPDATE` alternatives are Lessons 42 and 43; I did not retest them here.

### 1.4 FIFO cost of goods sold

First-in first-out: each issue consumes the **oldest** receipt layers first, at their cost. Set-based idea: turn receipts and issues into **unit ranges** along each product's cumulative timeline. A receipt covers units `[lo, hi)` where `hi` is the running receipted quantity; an issue covers `[lo, hi)` of the running issued quantity. The units an issue takes from a receipt are the **overlap**:

```sql
WITH r AS (SELECT id, product_id, unit_cost,
                  sum(qty) OVER w - qty AS lo, sum(qty) OVER w AS hi
           FROM mv WHERE kind = 'receipt' WINDOW w AS (PARTITION BY product_id ORDER BY ts, id)),
     i AS (SELECT id, product_id,
                  sum(qty) OVER w - qty AS lo, sum(qty) OVER w AS hi
           FROM mv WHERE kind = 'issue'   WINDOW w AS (PARTITION BY product_id ORDER BY ts, id))
SELECT i.id AS issue_id,
       sum(greatest(0, least(r.hi, i.hi) - greatest(r.lo, i.lo)) * r.unit_cost) AS cost
FROM i JOIN r ON r.product_id = i.product_id AND r.lo < i.hi AND r.hi > i.lo
GROUP BY i.id;
```

**[16.15]:** all **2,201** issues were fully costed (0 partially costed), **COGS = 764,514.56**. The identity that proves it: **COGS + value of the remaining layers = value of all receipts**: `764,514.56 + 653,933.81 = 1,418,448.37`, difference **0.000000**. As a second method I ran a PL/pgSQL loop that keeps each product's queue of layers: all **2,201** issue costs were **identical** (0 differences, total absolute difference 0). The plan joined the 2,201 issue ranges to the 799 receipt ranges by product with a **hash join** (`Join Filter` removed 85,220 of 87,812 candidate pairs, 2,592 matched), **52 buffers** in total.

**The assumption that makes the range method valid:** every issue must be covered by receipts **received before it**. I tested a case where it is not: receipt of 10 at cost 5, then an **issue of 15** (5 units short), then a receipt of 10 at cost 7. The range method returned **85** (10×5 + 5×7), costing the missing 5 units from a receipt that **did not exist yet**, while the running balance at the issue was **-5**. If negative stock is possible (backorders), detect it with the running balance first and decide a rule (cost later, use a standard cost); the range trick does not decide it for you. **Average cost** needs the previous result (Lesson 62) and was **not** run here.

---

## 2. Financial calculations

### 2.1 What the database rounds, and how

Observed **[16.15]**: `round(2.5::numeric)` = **3**, `round(3.5::numeric)` = **4**, `round(-2.5::numeric)` = **-3** (numeric rounds **half away from zero**); `round(2.5::float8)` = **2** and `round(3.5::float8)` = **4** (floating point rounded to **even** on this platform; the result depends on the platform's floating-point rounding, so do not rely on it). `round(0.125, 2)` = **0.13**. `0.1 + 0.2 = 0.3` is **false** for `float8` and **true** for `numeric`. If your finance rules say half-even ("banker's"), implement it explicitly and test it; the database will not choose a rounding policy for you.

### 2.2 Per line, per order or overall?

19% tax on Meridian's `order_items` (4,001 lines, 2,000 orders; net total **475,292.66**) **[16.15]**:

| Policy | Tax total |
|---|---|
| Round each line, then sum | **90,304.92** |
| Round each order's tax (sum of lines first) | **90,304.93** |
| Sum all lines, round once | **90,305.61** |

Per line vs per order: **333 of 2,000 orders** differ by **0.01**, net difference **-0.01** over the whole table. Rounding each of 4,001 lines vs rounding once differs by **0.69**. None is "correct" in the abstract; the **legal or contractual rule** decides (many jurisdictions specify per invoice or per line). Decide once, apply it everywhere (invoice, ledger, reports) and test with a reconciliation (section 5).

### 2.3 `float8` drifts

`sum(total::float8)` over the 200,000 `orders` was `50992320.000000015` and **not equal** to `50992320.00`, while `sum(total)` (numeric) was exactly `50,992,320.00`. Fifteen digits of noise is harmless for a chart and fatal for an equality check or a ledger. Keep money in `numeric(p, s)`.

### 2.4 Allocating an amount without losing cents

Split 100.00 equally in three: `round(100.00 / 3, 2) * 3` = **99.99**; one cent vanished. The **largest remainder** method: compute each exact share in cents, take the floor, then give the leftover cents, one each, to the parts with the **largest fractional remainders** (tiebreak on a stable key).

```sql
WITH s AS (
  SELECT case_id, part, amount,
         floor(amount * 100 * w / sum(w) OVER (PARTITION BY case_id)) AS base_cents,
         (amount * 100 * w / sum(w) OVER (PARTITION BY case_id))
         - floor(amount * 100 * w / sum(w) OVER (PARTITION BY case_id)) AS rem
  FROM parts),
r AS (
  SELECT *, (round(amount * 100) - sum(base_cents) OVER (PARTITION BY case_id))::int AS leftover,
         row_number() OVER (PARTITION BY case_id ORDER BY rem DESC, part) AS rk
  FROM s)
SELECT case_id, part, (base_cents + CASE WHEN rk <= leftover THEN 1 ELSE 0 END) / 100 AS share FROM r;
```

**[16.15]**, 10,000 random cases (2 to 7 parts, random weights, amounts from 10.00 to 9,009.99): naive per-part rounding left **3,650 cases** with a total off by between **-0.02 and +0.03**; largest remainder left **0 cases** off. The leftover was between **0 and 6 cents** per case (at most parts - 1). The sum of the shares equals the amount **by construction**; it is a rule of *who gets the odd cent*, which also needs to be a business decision.

### 2.5 A loan schedule

12 monthly payments on 10,000.00 at 12% a year, interest rounded to cents each month, fixed payment `round(P*r/(1-(1+r)^-n), 2)` **[16.15]**: payment **888.49**; month 1: interest **100.00**, closing **9,211.51**; month 12: opening **879.67**, interest **8.80**, closing **-0.02** (overpaid by 2 cents). So the **final payment must be adjusted** to **888.47** to clear the loan exactly, and total interest on the schedule is **661.86**. The recursive CTE (Lesson 18) is the natural form because each month's interest depends on the previous month's rounded balance; an unrounded `float8` formula gives 888.4878867834161, which is a different object from what a bank pays. Whatever you build, state when interest is rounded and who absorbs the residual.

---

## 3. Historical state, part 1: what was true when (and what we knew)

### 3.1 Bitemporal tables

Lesson 24 modeled **valid time** (when a fact is true in the world). Add **recorded time** (when the database knew it) and both questions become answerable: "what was the price on February 15?" and "what did we *believe* on March 15 about February 15?".

```sql
CREATE TABLE bt (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id int NOT NULL, price numeric(10,2) NOT NULL,
  valid tstzrange NOT NULL,       -- when true in the world
  rec   tstzrange NOT NULL,       -- when this row was believed
  EXCLUDE USING gist (product_id WITH =, valid WITH &&, rec WITH &&));   -- needs btree_gist
```

Scenario **[16.15]**: on 2024-01-01 price 10.00 valid from 2024-01-01 (open-ended); on **2024-03-01** we learn the price became 12.00 on **2024-02-01** (retroactive): close the old row's *recorded* period, insert 10.00 valid `[2024-01-01, 2024-02-01)` and 12.00 valid `[2024-02-01, )`; on **2024-04-01** we find 12.00 was a typo for **13.00**: close the recorded period of the 12.00 row and insert 13.00. Final table: **4 rows**, none deleted. The price for **valid date 2024-02-15**:

| Known at | Price |
|---|---|
| 2024-02-20 | **10.00** (the raise was not recorded yet) |
| 2024-03-15 | **12.00** |
| 2024-05-01 | **13.00** |

The query is `WHERE valid @> :valid_date AND rec @> :known_at`. A grid of **682** (valid date × known-at) points returned **exactly one row for every point** (0 empty, 0 duplicated). So the answer to warm-up 4: **keep** the wrong row, with its recorded period closed; deleting it would make the March 15 answer impossible to reproduce.

The exclusion constraint rejected an insert that overlapped an existing row in **both** dimensions (`conflicting key value violates exclusion constraint "bt_product_id_valid_rec_excl"`), and accepted two rows with the **same valid period but disjoint recorded periods** (how a correction looks). It does not prevent **gaps** (a valid date with no row); that needs a separate check (Lesson 24).

### 3.2 Reconstructing a row as of time T from partial changes

A change log stores only what changed: `chg(entity, changed_at, diff jsonb)`. The state at time T is the **ordered merge** of all diffs up to T. A small custom aggregate does it:

```sql
CREATE AGGREGATE jsonb_merge_agg(jsonb) (SFUNC = jsonb_concat, STYPE = jsonb, INITCOND = '{}');

SELECT jsonb_merge_agg(diff ORDER BY changed_at, id)
FROM chg WHERE entity = :e AND changed_at <= :t;
```

**[16.15]**, synthetic: 1,000 entities, **6,531 changes** (each sets one of four keys), **1,931 checkpoints** where I stored the true full row. Reconstruction matched **all 1,931** (0 mismatches). With a **wrong order** inside the aggregate (`ORDER BY id DESC`) **1,282 of 1,931** reconstructions were wrong: the `ORDER BY` is part of the logic, not decoration, because later values must overwrite earlier ones. For a time **before the first change**, the aggregate without a `GROUP BY` returned `{}` (its initial value), while the same query with `GROUP BY entity` returned **no row**; decide which the caller expects. This diff form cannot express "this key was deleted" unless you store an explicit marker (not tested). Storing a **full snapshot** per change makes the as-of query a simple "latest row at or before T" (`DISTINCT ON` or `LATERAL`, Lessons 21 and 18) at the price of more storage.

---

## 4. Reconciliation

Two systems should agree and don't. **Synthetic data [16.15]:** system **A** is a copy of Meridian `orders` (200,000 rows, primary key); system **B** is a copy **without a primary key** into which I planted: **50 rows missing**, **70 totals changed** by 0.01 to 0.05 (of which 1 id was also among the deleted, so **69** remain), **30 extra rows**, **10 exact duplicate rows**, **32 status changes** (same total), and **two offsetting errors** (+10.00 on one order, -10.00 on another).

### 4.1 First look: counts and sums

A has **200,000** rows and B **199,990** (-50 + 30 + 10). `sum(total)`: **50,992,320.00** vs **50,983,249.22**, difference **-9,070.78**. Counts and sums say "something is wrong"; they do not say what, and they can hide errors: the two orders changed by **+10.00** and **-10.00** have the same **521.11** combined total in A and B, so any sum over a range containing both **does not move**.

### 4.2 `FULL OUTER JOIN` classification

```sql
SELECT CASE WHEN a.id IS NULL THEN 'only_in_B'
            WHEN b.id IS NULL THEN 'only_in_A'
            WHEN a.total  IS DISTINCT FROM b.total  THEN 'total_differs'
            WHEN a.status IS DISTINCT FROM b.status THEN 'status_differs'
            ELSE 'match' END AS category, count(*)
FROM ra a FULL JOIN rb b ON a.id = b.id GROUP BY 1;
```

| Category | Rows |
|---|---|
| match | 199,857 |
| only_in_A | **50** |
| only_in_B | **30** |
| status_differs | **32** |
| total_differs | **71** (69 planted + the 2 offsetting rows) |

The 71 needed explaining: I planted 70 changes, one id was also deleted (so 69 present in B), plus the two ±10.00 rows = **71** ✓. Use `IS DISTINCT FROM`, not `<>`, so NULLs compare correctly (Lesson 9). The classification contains an important blind spot: the **10 duplicated rows** are counted as extra **match** rows (a join of one A row to two B rows), so **duplicates are invisible** unless you also check `GROUP BY id HAVING count(*) > 1` (**10** ids). A **tolerance** is a rule, not a default: **69** differences were within 5 cents and **2** (the ±10.00 pair) beyond it.

### 4.3 `EXCEPT` vs `EXCEPT ALL`

| Query | Rows |
|---|---|
| `B EXCEPT A` | **133** (30 extra + 71 total + 32 status) |
| `B EXCEPT ALL A` | **143** (the same 133 **plus the 10 duplicates**) |
| `A EXCEPT B` | **153** (50 missing + 71 + 32) |

`EXCEPT` removes duplicates in its inputs and result, so it **cannot see** the duplicated rows; `EXCEPT ALL` counts multiplicities and does. Both compare **whole rows**, so they tell you *that* a row differs but not *which column* (the join does).

### 4.4 Bucket checksums

For large tables, compare **hashes per bucket** first, then drill into differing buckets. I grouped by `id / 1000` and computed `md5(string_agg(row_text, ';' ORDER BY id))`, count and sum per bucket **[16.15]**: **202** buckets in the comparison (201 from A plus the one holding B's extra ids), **117 differ**: **41** by row count, **60** with equal counts but different sums, and **16** where count **and** sum are equal and **only the hash** detects the change (status changes and the offsetting pair). All **117** are the buckets that truly contain a difference (verified against the join classification and the duplicate check), so the checksum had **no false negative** here. Two cautions: with about 190 differences spread over 201 buckets, **58%** of buckets differ, so localization helps little when differences are dense; and the row text must be built **identically** on both sides (types, formats, NULL handling, ordering), or the hash differs for harmless reasons.

### 4.5 Cost

**[16.15]** (buffers, no timings): the full-join classification ran a **Parallel Hash Full Join** reading both tables once, **3,285 buffers**; the bucket checksum of A needed a sort of 200,000 rows by bucket and id (**external merge, 10,272 kB on disk**, 1,600 buffers plus temp blocks read 1,284 / written 1,288). A checksum is not free: it still reads every row; its value is that it can be **compared across systems** without moving the rows.

---

## 5. Meridian applications

- **Stock:** Meridian has **no inventory table** (`products` has a price, no stock), so a ledger plus balance is a design to add, using the patterns above: `stock_moves` append-only, a `stock` balance with the atomic conditional update, and a scheduled drift query.
- **Tax and totals:** `orders.total` is a stored `numeric(10,2)`; before computing tax per line, fix the rounding policy (2.2).
- **Price history:** `products.price` is current only; historical order pricing needs the bitemporal or valid-time table (Lesson 24 for valid time, section 3 here for recorded time).
- **Reconciliation:** `orders` against a payment-provider export, a warehouse copy or the CDC target of Lesson 54 uses sections 4.1 to 4.4; run it with an agreed tolerance and a duplicate check.

---

## 6. Hands-on

**6.1** Build a ledger, compute on-hand and the running balance, and verify the minimum running balance is not negative.
**6.2** Keep a balance table, inject drift and find it with a reconciliation query.
**6.3** Run the oversell test with two sessions, read-then-write and atomic conditional update; report rows affected.
**6.4** Compute FIFO COGS with the range method, verify with the identity and with a PL/pgSQL queue.
**6.5** Reproduce the negative-stock case and decide a rule.
**6.6** Compare per-line, per-order and overall rounding of a percentage on `order_items`.
**6.7** Allocate amounts with naive rounding and with largest remainder; count cases whose total is off.
**6.8** Build the loan schedule and the final-payment adjustment.
**6.9** Build the bitemporal table with the exclusion constraint, replay the correction scenario and query three known-at times.
**6.10** Reconstruct state from diffs with an ordered aggregate; break the order and count mismatches.
**6.11** Plant differences in a copy of a table and classify them with a full join, `EXCEPT`, `EXCEPT ALL` and bucket checksums.
**6.12** Drop scratch objects, extensions and aggregates.

---

## 7. Incorrect examples

```sql
-- 1. Read-then-write stock update
SELECT on_hand FROM stock WHERE product_id = 1;   -- app computes on_hand - 4
UPDATE stock SET on_hand = 1 WHERE product_id = 1;

-- 2. Money in floating point
SELECT sum(total::float8) = 50992320.00 FROM orders;   -- false

-- 3. Round each part when splitting a total
round(amount * w / sum(w) OVER (...), 2)

-- 4. Different rounding policies in different reports
-- 5. Deleting the wrong row instead of closing its recorded period
DELETE FROM bt WHERE price = 12.00;

-- 6. Unordered merge of diffs
jsonb_merge_agg(diff)                                -- or ORDER BY id DESC

-- 7. Comparing two systems only by sum and count
-- 8. FULL JOIN classification without a duplicate check; EXCEPT used to find duplicates
```

---

## 8. Common misconceptions

- "A `CHECK (on_hand >= 0)` prevents overselling." It prevents an invalid *written* value; read-then-write wrote valid values and still oversold (8 units from 5).
- "Rounding is rounding." Numeric rounds half away from zero; `float8` followed the platform (2.5 became 2); policies per line, per order and overall differed by up to 0.69 on 4,001 lines.
- "The ledger balance and the balance table agree." Only until a writer drifts (3 and -12 here); check on a schedule.
- "FIFO is a join." It is an overlap of unit ranges, valid only if issues are covered by earlier receipts (-5 balance case).
- "Fix the price by updating the row." Then you cannot reproduce what was believed on March 15.
- "Equal sums mean equal data." Two offsetting changes left a pair's sum at 521.11 in both systems.
- "`EXCEPT` finds every difference." It collapses duplicates (133 vs 143).
- "A checksum tells me what differs." It tells you *where to look*; and it is only as good as the identical row text on both sides.

---

## 9. Performance and security implications

- **Performance (buffers, not time):** FIFO COGS over 3,000 movements was a 52-buffer hash join; the full-join reconciliation of two 200,000-row tables read each once (3,285 buffers); the bucket checksum sorted all rows (10,272 kB on disk). Reconciliations are read-heavy; run them off-peak, or on a replica if you have one (not tested here).
- **Concurrency and correctness:** stock and balance updates take row locks; the atomic conditional update serialized the two sessions (the second waited for the first's commit). Hot rows (one popular product) become contention points; design for that (Lesson 43).
- **Security and audit:** a ledger and a bitemporal history are evidence; restrict `UPDATE` and `DELETE` on them (Lesson 48), log who recorded a correction (Lesson 24), and treat reconciliation exports as sensitive financial data (Lesson 49).

---

## 10. Connections

- Lesson 6 (numeric, rounding) · Lesson 9 (`IS DISTINCT FROM`) · Lesson 14 (full and anti joins) · Lesson 18 (recursion, LATERAL) · Lesson 21 (windows, `DISTINCT ON`) · Lesson 24 (valid-time, audit) · Lesson 29 (functions, aggregates) · Lessons 38 to 43 (transactions, isolation, locks, optimistic and pessimistic patterns) · Lesson 54 (CQRS, CDC, outbox) · Lesson 55 (fact tables) · Lesson 61 (deduplication, islands) · Lesson 62 (state-dependent calculations, as-of joins) · Lesson 65 (Capstone 1).

---

## 11. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Why is read-then-write a bug for stock, even with `CHECK (on_hand >= 0)`?
- **B2.** What does `round(2.5::numeric)` return, and why should you not assume the same for `float8`?
- **B3.** What is the difference between valid time and recorded time?

**Predict the output**
- **P1.** Ledger for one product: receipt 10@5 at t1, issue 4 at t2, receipt 10@7 at t3, issue 12 at t4. Using FIFO ranges, the cost of the issue at t4.
- **P2.** Split 10.00 into parts with weights 1, 1, 1 using largest remainder with tiebreak by part number: the three shares.
- **P3.** `B EXCEPT A` and `B EXCEPT ALL A` when A has one row `x` and B has the row `x` three times.
- **P4.** A price row is valid `[Jan 1, )`, recorded `[Jan 1, Mar 1)`; a corrected row is valid `[Jan 1, )`, recorded `[Mar 1, )`. Which rows does `valid @> Feb 1 AND rec @> Feb 10` return?

**Query correction**
- **Q1.** Fix: `SELECT on_hand FROM stock WHERE product_id = 1;` then `UPDATE stock SET on_hand = $x ...` to be race-free.
- **Q2.** The reconciliation `FULL JOIN ... WHERE a.total <> b.total` misses rows where one total is NULL. Fix it.
- **Q3.** This returns 2 distinct-looking rows as 1: `SELECT * FROM b EXCEPT SELECT * FROM a`. Make it count duplicates.

**Intermediate**
- **I1.** Write the drift query comparing `stock` with the ledger and list the columns it must return to be actionable.
- **I2.** Write a tax calculation that rounds per invoice (not per line) and distributes the rounded invoice tax back onto lines without losing cents.
- **I3.** Write the as-of query for a table that stores full snapshots per change.

**Advanced**
- **A1.** Design stock reservations (reserved vs on hand) so that two checkouts cannot reserve the same last unit, and say what you would test concurrently (this lesson tested only the conditional update).
- **A2.** Design a reconciliation process for two 500-million-row tables in different systems: what is compared first, what is exchanged, how mismatches are classified, and how you know a hash match is trustworthy.
- **A3.** Explain how a negative running balance should change FIFO costing and what accounting decision you need before coding it.

**Debugging challenges**
- **D1.** Warehouse shows 5 units, the shop sold 4 twice at the same second, both orders accepted. Find the two possible code paths.
- **D2.** Finance says invoices total 0.69 less than the sum of the line taxes. Why, and what do you check?
- **D3.** A reconciliation shows equal counts and sums, but the customer says two invoices are wrong. How is that possible, and how do you find them?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Both sessions read the same value and each writes a value that is valid alone; the `CHECK` only sees each written row. Use an atomic conditional update (1.3).
**B2.** `3`; `float8` rounding depends on the platform (it gave `2` here), so do not assume half-away-from-zero (2.1).
**B3.** Valid time is when a fact is true in the world; recorded time is when the database knew it (3.1).

**P1.** After the first issue of 4, 6 units remain from the 10@5 layer; the issue of 12 takes 6@5 = 30 and 6@7 = 42: **72** (1.4).
**P2.** 3.34, 3.33, 3.33 (leftover 1 cent goes to part 1 by the tiebreak) (2.4).
**P3.** `B EXCEPT A` returns **0** rows; `B EXCEPT ALL A` returns **2** rows (3 copies minus 1) (4.3). (If A has no `x`: `EXCEPT` gives 1, `EXCEPT ALL` gives 3.)
**P4.** Only the first row: it is the only one whose recorded period contains Feb 10 (the corrected row's recorded period starts Mar 1) (3.1).

**Q1.** `UPDATE stock SET on_hand = on_hand - $q WHERE product_id = 1 AND on_hand >= $q` and check the affected row count (1.3).
**Q2.** `WHERE a.total IS DISTINCT FROM b.total` (4.2).
**Q3.** Use `EXCEPT ALL` (4.3).

**I1.** `SELECT s.product_id, s.on_hand AS balance_table, l.on_hand AS ledger, s.on_hand - l.on_hand AS drift FROM stock s JOIN (ledger sums) l USING (product_id) WHERE s.on_hand <> l.on_hand` (1.2); also include products present in only one side (full join).
**I2.** Round the invoice tax once, then allocate it to lines with the largest remainder method using each line's exact tax as the weight (2.2, 2.4).
**I3.** `SELECT DISTINCT ON (entity) * FROM snap WHERE changed_at <= :t ORDER BY entity, changed_at DESC, id DESC`, or a `LATERAL` with `LIMIT 1` (3.2).

**A1.** Conditional update on an `available` (or on_hand minus reserved) column in the same transaction as the reservation row, plus unique or check constraints; test with many parallel sessions on the last unit, at your real isolation level, and with failures between steps. **Not tested here beyond two sessions** (1.3).
**A2.** Agree row text format and key; compare per-bucket counts/sums/hashes first, drill only into differing buckets, then compare rows with a join; classify as missing, extra, changed, duplicate; a hash match is trustworthy only if both sides build identical text, and for the highest stakes also compare counts per bucket and sample rows (4.2, 4.4).
**A3.** Decide whether the shortfall is costed at a standard cost, at the next receipt's cost or blocked; the range method silently uses a later receipt (1.4).

**D1.** Read-then-write on `on_hand`, or issuing a ledger row without the conditional update (1.3).
**D2.** Rounding policy: per line vs once (2.2); check which rule the invoice and the tax report each apply.
**D3.** Offsetting errors, or errors in columns not in the compared sum; classify by row (full join and `EXCEPT ALL`), not by totals (4.1 to 4.3).

</details>

---

## 12. Interview preparation

**Q1. "How do you model stock?"** Append-only ledger, a balance for fast reads, a scheduled drift check, atomic conditional updates for issues. *Evaluates:* integrity under concurrency.
**Q2. "Why can two concurrent orders oversell?"** Read-then-write; both read the same balance; use `UPDATE ... WHERE on_hand >= q` and check rows affected. *Evaluates:* concurrency.
**Q3. "How do you compute FIFO COGS in SQL?"** Cumulative unit ranges and range overlaps; verify with the identity COGS + remaining = receipts and a second implementation; handle negative stock explicitly. *Evaluates:* technique and verification.
**Q4. "How do you round money?"** `numeric`, an explicit policy (per line, per document), allocation by largest remainder, one rule across systems. *Evaluates:* correctness.
**Q5. "What is a bitemporal table?"** Valid time and recorded time; corrections close recorded periods instead of deleting; query by both. *Evaluates:* temporal modeling.
**Q6. "How do you reconstruct state from a change log?"** Ordered merge of diffs up to T, or latest full snapshot; order is part of the logic. *Evaluates:* history.
**Q7. "How do you reconcile two systems?"** Counts and sums as smoke tests; full join classification; duplicates (`EXCEPT ALL`, `GROUP BY HAVING`); tolerance rule; bucket hashes for scale. *Evaluates:* data engineering.
**Q8. "What would you refuse to claim from this lesson?"** Timings, behavior on real inventory data, reservation designs beyond the two-session test, and anything about other engines. *Evaluates:* honesty about evidence.

---

## 13. Practical challenge

Build a small **stock and finance module** on synthetic data:

1. A **ledger** with at least 5,000 movements, a **balance table**, a drift query and an atomic conditional issue; run a concurrent test with at least 10 sessions on one product and report accepted vs rejected issues and the final balance.
2. **FIFO COGS** (range method) verified by the identity and by a procedural run, plus a negative-stock case with your chosen rule.
3. **Invoices** with a per-document tax rounding policy and **cent-exact allocation** to lines; prove with a query that line totals equal the invoice for every invoice.
4. A **bitemporal price table** with an exclusion constraint, a retroactive change and a correction, and an as-of-both query grid showing exactly one row everywhere.
5. A **reconciliation** between two copies with planted differences: a full-join classification, a duplicate check, `EXCEPT ALL`, tolerance, an offsetting pair and bucket checksums; report what each method catches and misses.
6. `EXPLAIN (ANALYZE, BUFFERS)` totals for the FIFO query and the reconciliation, and a list of what you did **not** test.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson (PostgreSQL 16.15):** the 3,000-movement ledger (on hand, running balance), drift detection (3 and -12), a rejected negative balance via `CHECK`, the two-session oversell test (read-then-write accepted 8 units from 5; the atomic update gave rows 1 and 0), FIFO COGS 764,514.56 with the identity (difference 0.000000) and 2,201 identical results against a PL/pgSQL queue, the negative-stock case (85 with balance -5), rounding behavior of `numeric` and `float8`, 19% tax per line / per order / overall (90,304.92 / 90,304.93 / 90,305.61), the float sum drift, allocation of 10,000 cases (naive off in 3,650, largest remainder 0), the loan schedule (888.49, residual -0.02, final 888.47), the bitemporal scenario and the 682-point grid, the exclusion constraint, diff reconstruction (1,931 checkpoints, 0 vs 1,282 mismatches), the reconciliation of 200,000 against 199,990 rows with all planted differences classified, `EXCEPT` vs `EXCEPT ALL`, offsetting errors and the 117-bucket checksum comparison, with plans.

**Not run:** timings; more than two concurrent sessions; advisory locks and `FOR UPDATE` variants; reservations; average-cost valuation; half-even rounding; multi-currency conversion; deletion markers in diffs; gap checks for bitemporal tables; reconciliation across two real systems or at billions of rows; any engine other than PostgreSQL 16.15.

A good answer proves each calculation with an identity and a second method, makes every rounding and tolerance rule explicit, tests concurrency with real parallel sessions, plants known differences to measure what a reconciliation catches and misses, reports buffers rather than timings, and lists what was not tested.

</details>

---

## 14. Key takeaways

- **Ledger plus balance, with drift checks:** the ledger of **3,000** movements gave **40,928** units on hand; a hand-edited balance table drifted by **+3** and **-12** and the comparison found both.
- **The `CHECK` does not stop the oversell race:** read-then-write accepted **8 units from a stock of 5**; the atomic conditional update gave rows affected **1** and **0**.
- **FIFO as range overlaps:** COGS **764,514.56**; identity **COGS + remaining = receipts** held (**0.000000**); 2,201 of 2,201 issue costs matched a PL/pgSQL queue; with a **negative balance** (-5) the method costed units from a receipt that did not exist yet (85).
- **Rounding is a policy:** `numeric(2.5)` is **3**, `float8(2.5)` was **2**; 19% tax was **90,304.92** per line, **90,304.93** per order and **90,305.61** overall; `float8` summed to `50992320.000000015`.
- **Allocate cents with largest remainder:** naive rounding left **3,650 of 10,000** cases off; largest remainder **0**.
- **A loan with fixed rounded payments overpays by a few cents:** **-0.02** after 12 payments of **888.49**; final payment **888.47**.
- **Bitemporal history:** corrections close recorded periods; the same valid date gave **10.00 / 12.00 / 13.00** depending on the known-at time; **682/682** grid points returned exactly one row.
- **Order is logic when merging diffs:** **0** vs **1,282** mismatches out of **1,931** checkpoints.
- **Reconciliation:** sums moved by **-9,070.78** but an offsetting ±10.00 pair left its own total unchanged (**521.11**); the full join found **50 / 30 / 32 / 71**; duplicates were **invisible** to the join and to `EXCEPT` (**133**) but visible to `EXCEPT ALL` (**143**); bucket hashes caught **117** buckets, **16** that counts and sums missed.
- **Nothing in this lesson was timed;** cost is buffers (52 for FIFO, 3,285 for the reconciliation join).

---

## 15. References

- PostgreSQL: numeric types and rounding <https://www.postgresql.org/docs/current/datatype-numeric.html>; mathematical functions (`round`, `floor`) <https://www.postgresql.org/docs/current/functions-math.html>; range types and exclusion constraints <https://www.postgresql.org/docs/current/rangetypes.html>; `btree_gist` <https://www.postgresql.org/docs/current/btree-gist.html>
- PostgreSQL: `SELECT` (`EXCEPT`, `EXCEPT ALL`, `FULL JOIN`) <https://www.postgresql.org/docs/current/sql-select.html>; `CREATE AGGREGATE` <https://www.postgresql.org/docs/current/sql-createaggregate.html>; JSON functions and operators (`||`, `jsonb_concat`) <https://www.postgresql.org/docs/current/functions-json.html>; aggregate functions <https://www.postgresql.org/docs/current/functions-aggregate.html>
- PostgreSQL: explicit locking and `UPDATE` behavior under `READ COMMITTED` <https://www.postgresql.org/docs/current/transaction-iso.html> and <https://www.postgresql.org/docs/current/explicit-locking.html>; `EXPLAIN` <https://www.postgresql.org/docs/current/using-explain.html>
- The ledger, rounding, allocation, bitemporal and reconciliation numbers come from this lesson's own runs on synthetic data and Meridian; no external benchmark is cited.
