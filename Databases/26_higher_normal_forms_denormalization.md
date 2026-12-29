---
layout: default
title: "Lesson 26 — 4NF, 5NF, Lossless Decomposition, Denormalization Trade-offs"
---

# Lesson 26 — 4NF, 5NF, Lossless Decomposition and Denormalization Trade-offs

**Module 10 — Normalization and Denormalization** · Lesson 2 of 2 (module closes here)
**Prerequisites:** [Lesson 25](25_functional_dependencies_normal_forms.md) (FDs, closure, 1NF–BCNF, lossless decomposition), [Lesson 22](22_requirements_er_modeling.md) (ternary relationships, derived data), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (triggers, `relfilenode`, reconciliation). Meridian v1–v2.1 loaded.
**Next:** Lesson 27 — Views, Materialized Views and Refresh Strategies (see [roadmap](00_roadmap.md)).

**Scope:** **multivalued dependencies** and **4NF**, **join dependencies** and **5NF**, a practical toolkit for **testing lossless decomposition**, and **denormalization**: when it is justified, how to keep redundant data consistent, and how to decide with evidence. Views and materialized views are only previewed; they are Lesson 27.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** all results were **produced by running the lab on PostgreSQL 16.15** in throwaway schemas dropped afterwards. Read-cost comparisons use `EXPLAIN (ANALYZE, BUFFERS)` **buffer counts** on tiny, fully cached data, shown as observations about **this lab**, not as benchmarks; no timings are claimed.

---

## 0. Retrieval warm-up

1. State the BCNF condition. Which FD makes the enrolment example (Lesson 25) fail it?
2. When is a binary decomposition lossless? What happened with the join on `category`?
3. What is the difference between **stale**, **derived** and **snapshot** data? (Lessons 22, 24)
4. Predict: a table lists every combination of an employee's skills and languages. What happens to the row count when the employee learns one more language?

## 1. Multivalued dependencies and 4NF

### 1.1 The problem BCNF does not see

An employee has a **set of skills** and, **independently**, a **set of languages**. Stored in one table `ems (emp, skill, lang)` the only key is the whole row, so the table is **in BCNF** (there are no non-trivial FDs), yet it is full of redundancy. Observed with 2 employees × 3 skills × 2 languages:

| Step | Rows |
|---|---|
| Load every combination | **12** |
| Ana learns French: one new row **per skill** | **15** (+3) |

One new fact (a language) costs as many rows as there are skills. Forget one of them and the table contradicts itself.

### 1.2 Definition **[Standard]**

A **multivalued dependency** `X ↠ Y` holds in R(X, Y, Z) when, for each value of X, the set of Y values is independent of the Z values: the table contains **every combination** of the Y-set and Z-set for that X. Here `emp ↠ skill` (and so `emp ↠ lang`).

- **Trivial:** Y ⊆ X, or X ∪ Y = all attributes.
- Every FD is also an MVD; the converse is false.
- **Fourth normal form (4NF):** for every non-trivial MVD X ↠ Y, X is a superkey. (4NF implies BCNF.)

### 1.3 Detecting a violation of the MVD in data (observed)

For a relation made of exactly the groups X, Y, Z, the rule "each X has all combinations" means: rows per X = distinct Y × distinct Z.

```sql
INSERT INTO ems VALUES ('Bo','SQL','fr');          -- Bo got a language for one skill only
SELECT emp, count(*) AS rows, count(DISTINCT skill)*count(DISTINCT lang) AS cross_product
FROM ems GROUP BY emp ORDER BY emp;
--  Ana | 9 | 9        Bo | 7 | 9

SELECT emp FROM ems GROUP BY emp HAVING count(*) <> count(DISTINCT skill)*count(DISTINCT lang);   -- Bo
```

The check applies to **three attribute groups** under set semantics (a primary key over all columns). With more attributes, project onto X, Y, Z first.

### 1.4 Decomposition to 4NF (observed)

```sql
CREATE TABLE e_skill AS SELECT DISTINCT emp, skill FROM ems;     -- 6 rows
CREATE TABLE e_lang  AS SELECT DISTINCT emp, lang  FROM ems;     -- 6 rows
SELECT count(*) FROM e_skill JOIN e_lang USING (emp);            -- 18
```

The join gave **18** rows, the original had **16** after the stray Bo row (12 + 3 + 1). `EXCEPT` in both directions showed **2 rows only in the rejoin** (Bo's missing combinations) and **0 only in the original**. The 4NF design **says** Bo knows three skills and speaks three languages, so it asserts all nine combinations; the original table, by omitting two, was inconsistent with the rule `emp ↠ skill`. The decomposition is lossless exactly when the MVD **holds**.

Two cautions:

- An MVD is a **business rule** ("skills and languages are independent"), not something to infer from data (same lesson as FDs in Lesson 25). If a skill is *used in* a language (a dependency between them), they are not independent and the three-column table is correct.
- The two-table design costs one more join but makes each fact one row. Constraints: `PRIMARY KEY (emp, skill)` and `PRIMARY KEY (emp, lang)`.

### 1.5 Where 4NF comes from in modelling

4NF violations usually arise when **two independent one-to-many relationships of the same entity** are stored in one table (Lesson 22): model each as its own relationship and table.

## 2. Join dependencies and 5NF

A **join dependency** `⋈{R1, R2, ..., Rn}` holds when R is exactly the natural join of its projections on R1...Rn. An MVD is the binary case. **Fifth normal form (5NF, project-join normal form):** every non-trivial join dependency is implied by the candidate keys.

Classic example: **suppliers, parts, projects** `spj (s, p, j)` where the business rule is cyclic: *if supplier S supplies part P, part P is used in project J, and project J is served by supplier S, then S supplies P to J*. Then `spj` can be replaced by the three binary tables `sp`, `pj`, `js`.

Observed (4-row table that obeys the rule, and a 3-row table that does not):

| Data | Rows in `spj` | Rows in `sp ⋈ pj ⋈ js` | Result |
|---|---|---|---|
| `(S1,P1,J2), (S1,P2,J1), (S2,P1,J1), (S1,P1,J1)` | 4 | 4 | the join dependency holds: decomposition lossless |
| same without `(S1,P1,J1)` | 3 | **4** | the spurious row `(S1,P1,J1)` appears: the three-way join **invents** it |

So decomposing into three binary tables is **correct only if the cyclic rule is a real business rule**. If a supplier may supply a part to some projects and not others, the ternary table is the true fact and must stay (that is a ternary relationship, Lesson 22).

**In practice:** 5NF cases are rare and always come from an explicit business rule. Most schemas stop at 3NF/BCNF, check 4NF for independent multivalued facts, and treat 5NF as the formal answer to "can this ternary relationship be expressed as three binary ones?".

## 3. A toolkit for lossless decomposition

| Check | Method | Proves? |
|---|---|---|
| Binary split, FD | common attributes are a key of one part (Lesson 25: Heath) | yes (theory) |
| Binary split, MVD | `X ↠ Y` holds in R(X,Y,Z) | yes, **if the MVD is a real rule** |
| Several parts | build the join tree; each join column a key of a side, or an MVD/JD rule | yes (theory) |
| Data check | `EXCEPT` both ways between the original and the rejoin | **no**: it only tests the current data |
| Count check | `count(rejoin) = count(original)` | weaker still: spurious and missing rows can cancel (Lesson 25 aside: coincidence hid a lossy split) |

Always do the theory check; use the data checks as **tests** (Lesson 25: 0 rows each way; this lesson: 2 spurious rows revealed an inconsistency). **Dependency preservation** is the second criterion (Lesson 25 Section 5.3): after splitting, can every FD be enforced inside one table?

## 4. Denormalization

**Denormalization** is the deliberate introduction of redundancy into a normalized design to make some operations cheaper. It is a **trade-off**: reads gain, writes and consistency pay.

### 4.1 Why one denormalizes (and what to try first)

| Pressure | Try before denormalizing |
|---|---|
| Slow aggregate reports | a better index or covering index (Lessons 31–33), pre-aggregated **materialized view** (Lesson 27), caching |
| Expensive joins on hot reads | check the plan and statistics (Lessons 35–37), add the missing foreign-key index (Lesson 23) |
| Need history as it was | **snapshot** columns (Lesson 22), not a derived copy |
| Data warehouse/reporting | a separate analytic model (Lesson 55) instead of changing the OLTP schema |
| Read replicas/caches | keep the OLTP schema normalized, denormalize in the read model (Lesson 54) |

### 4.2 Techniques

| Technique | Example | Consistency owner |
|---|---|---|
| Stored **derived column** | `customers.order_count` | trigger, application, or batch job |
| **Copied attribute** | `order_items.product_name` copied from `products` | application at insert (if it is a snapshot, no maintenance) |
| **Summary table** | daily revenue per category | batch/trigger |
| **Materialized view** | stored result of a query (Lesson 27) | `REFRESH MATERIALIZED VIEW` |
| **Wide read table** | flat table for a report | ETL |
| **Generated column** | `total GENERATED ALWAYS AS (a + b) STORED` | the database (same row only, Lesson 23) |
| **Array/jsonb** denormalization | tags in an array | application; loses element constraints (Lesson 25 on 1NF) |

### 4.3 Observed: the stored count and its upkeep

A denormalized `customers.order_count` (built from Meridian's 200,000 orders, in scratch copies `cust_n` and `ord_n` with a foreign-key index on `ord_n.customer_id`):

| Situation | Observed |
|---|---|
| Plain `INSERT` of a new order for customer 1 | stored **20**, actual **21**; 1 customer inconsistent |
| After adding a trigger (`AFTER INSERT OR UPDATE OR DELETE`) and exercising **insert**, **moving an order to another customer**, and **delete** | **0** inconsistent customers (reconciliation query below) |
| After `ALTER TABLE ... DISABLE TRIGGER` and one more insert | **1** inconsistent again |

The maintenance trigger (ran on 16.15):

```sql
CREATE FUNCTION bump() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP = 'INSERT' THEN UPDATE cust_n SET order_count = order_count + 1 WHERE id = NEW.customer_id;
  ELSIF TG_OP = 'DELETE' THEN UPDATE cust_n SET order_count = order_count - 1 WHERE id = OLD.customer_id;
  ELSIF NEW.customer_id <> OLD.customer_id THEN
    UPDATE cust_n SET order_count = order_count - 1 WHERE id = OLD.customer_id;
    UPDATE cust_n SET order_count = order_count + 1 WHERE id = NEW.customer_id;
  END IF;
  RETURN NULL; END $$;
CREATE TRIGGER ord_bump AFTER INSERT OR UPDATE OR DELETE ON ord_n FOR EACH ROW EXECUTE FUNCTION bump();
```

**Reconciliation query** (run it periodically; this is the "check query that proves it consistent" of Lesson 22):

```sql
SELECT c.id, c.order_count, (SELECT count(*) FROM ord_n o WHERE o.customer_id = c.id) AS actual
FROM cust_n c
WHERE c.order_count <> (SELECT count(*) FROM ord_n o WHERE o.customer_id = c.id);
```

What the trigger does **not** cover (not tested here, so treat as open items): `TRUNCATE` (row triggers do not fire; Lesson 24), changes with triggers disabled (observed), concurrent writers hitting the same customer row (that row becomes a **hot spot**: every order insert for a customer updates and locks that customer's row; Lessons 41–43), and bulk loads.

### 4.4 Observed read cost (buffer counts, this lab only)

Counts for 20 customers (`id BETWEEN 1 AND 20`), execution `Buffers` from `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF)`:

| Query | Plan | Shared buffer hits |
|---|---|---|
| read the stored `order_count` | Index Scan on `cust_n_pkey` | **42** |
| `LEFT JOIN` orders + `GROUP BY` | Nested Loop, Bitmap Heap Scan on `ord_n` per customer | **471** (403 heap blocks) |

The stored column reads roughly an order of magnitude fewer buffers **for this query on this data**. It says nothing about write cost, which I did not measure, and it is a best case (a point lookup for 20 ids). For a full-table report the comparison would differ; measure your own query (Lessons 35–37).

### 4.5 Observed: normalization was not the bottleneck here

I compared Meridian's 4,001 order lines as one **flat** table against the four normalized tables of Lesson 25 (`d_cust`, `d_ord`, `d_prod`, `d_line`, heaps without indexes):

| | Heap bytes |
|---|---|
| `flat` (one wide table) | **1,048,576** |
| four normalized tables | **663,552** |

And a revenue-per-category report:

| Query | Plan | Buffer hits |
|---|---|---|
| on `flat` | Seq Scan on `flat` | **128** |
| on `d_line JOIN d_prod` | Hash Join of two Seq Scans | **33** |

Repeating customer and product data per line made the flat table **bigger**, and the report scanning it read **more** buffers than the join. This is tiny cached data; it does not generalize, but it refutes the habit of assuming "joins are the cost, flat is faster". **The justification for denormalizing is a measured problem with a specific query**, not a belief.

### 4.6 Decision checklist

1. **Which query** is slow, and what does `EXPLAIN (ANALYZE, BUFFERS)` say? (Lesson 35)
2. Did you try **indexes**, **covering indexes**, **statistics**, **query rewrites**, **materialized views**?
3. What is the **read/write ratio**, and how many writers touch the redundant value?
4. What is **acceptable staleness** (seconds, minutes, never)?
5. **Who owns the update** (trigger, application, job) and what is the **reconciliation query**?
6. What breaks if the redundant value is wrong? (Money? A dashboard?)
7. Can the same effect come from a **snapshot** or a **read model** outside the core schema?
8. Document the decision in the schema (comments, migration notes) so the next engineer does not "fix" it.

## 5. Hands-on

**5.1** Build `ems` (12 rows), add Ana's French rows, add the stray Bo row, and run the MVD check query.
**5.2** Decompose into `e_skill` and `e_lang`; compare rejoin and original with `EXCEPT` both ways.
**5.3** Build `spj` (4 rows) and the three projections; run the three-way join. Remove `(S1,P1,J1)` and repeat.
**5.4** Create `cust_n` with `order_count`, show staleness after a plain insert, add the trigger, and test insert/move/delete.
**5.5** Disable the trigger, insert, and run the reconciliation query.
**5.6** Compare `EXPLAIN (ANALYZE, BUFFERS)` of the stored count vs the join for 20 customers; then for all customers, and record both.
**5.7** Build `flat` and the four normalized tables; compare `pg_relation_size` and the buffer counts of the category report.

## 6. Incorrect examples

```sql
-- 1. Independent sets in one table
emp_skill_lang (emp, skill, lang)                       -- 12 rows -> 15 for one new language

-- 2. Splitting a genuine ternary fact into binaries
sp, pj, js for a supplier who supplies P only to some projects   -- the join invents rows

-- 3. Denormalized column with no owner
customers.order_count updated "by the app"              -- stale after a plain insert (observed)

-- 4. Trigger that forgets the key-change case
AFTER INSERT/DELETE only                                -- moving an order to another customer corrupts both counts

-- 5. Counting rows to verify a rejoin
SELECT count(*) FROM rejoin  -- equals the original      -- spurious + missing rows can cancel

-- 6. Flat table "because joins are slow"
-- no plan, no measurement                               -- flat was bigger and read more buffers (observed)

-- 7. Hot-row counter on every insert
UPDATE customers SET order_count = order_count + 1 ...  -- serializes inserts per customer

-- 8. Copying a value that should be a snapshot as if it were derived
UPDATE order_items SET unit_price = p.price FROM products p ...   -- rewrites history

-- 9. Treating a materialized/denormalized value as the source of truth
-- reports built on order_count, no reconciliation      -- silent drift
```

## 7. Common misconceptions

- "BCNF means no redundancy." MVDs create redundancy in BCNF tables (the `ems` example).
- "4NF and 5NF are exotic and irrelevant." 4NF arises whenever two independent multi-valued facts share a table; 5NF is rare.
- "An MVD can be read off the data." Independence is a business rule; data only shows you the cross-product pattern.
- "A lossless-looking rejoin proves the design." Only theory plus real rules do; data tests can pass by coincidence.
- "Denormalized is faster." Not here: the flat table was larger and read more buffers; it depends on the query.
- "Denormalize once, done." Every redundant value is a permanent obligation: trigger, tests, reconciliation.
- "Triggers make denormalization safe." They can be disabled, skipped by `TRUNCATE`, and serialize writers on hot rows.
- "A materialized view is not denormalization." It is stored redundant data with a refresh policy (Lesson 27).

## 8. Performance and security implications

1. **Stored aggregates shift cost to writes:** each insert now also updates another row (more WAL, locks, dead tuples). I did not measure it; test with your write rate (Lessons 41–45).
2. **Hot rows serialize writers:** a per-customer or per-tenant counter updated by every insert limits concurrency (Lesson 42).
3. **Wider rows mean fewer rows per page:** the flat table used 1,048,576 vs 663,552 bytes for the same 4,001 facts.
4. **Redundant copies multiply exposure:** personal data copied into reporting tables must follow the same privileges, masking and erasure rules (Lessons 48–49).
5. **Consistency is a correctness issue:** wrong totals or counts in money paths are incidents (Lesson 64).
6. **Document and test denormalization:** the reconciliation query belongs in monitoring.
7. **Prefer read models:** denormalized projections (materialized views, replicas, search indexes) keep the transactional schema authoritative (Lessons 27, 54).

## 9. Connections

- Lesson 22 (derived data, snapshots, ternary relationships) · Lesson 23 (generated columns, FK indexes) · Lesson 24 (triggers, reconciliation, `TRUNCATE`) · Lesson 25 (FDs, BCNF, lossless split) · Lesson 27 (materialized views) · Lesson 29 (triggers) · Lessons 31–37 (indexes, plans, buffers) · Lessons 41–43 (hot rows, locks) · Lesson 54 (CQRS/read models) · Lesson 55 (warehouse models) · Lesson 64 (reconciliation).

## 10. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Why is `ems (emp, skill, lang)` in BCNF but still redundant?
- B2. State the 4NF condition in one sentence.
- B3. Give two reasons a team might denormalize and two risks.

**Predict the output**
- P1. `ems` has 2 employees each with 4 skills and 3 languages (full cross products). How many rows? How many rows after splitting into `e_skill` and `e_lang`?
- P2. Employee Cy has skills {SQL, Go} and languages {es, en, fr} but the table holds only 5 rows for Cy. Does `emp ↠ skill` hold? What does the rejoin of the two projections return for Cy?
- P3. With `spj2` of 3 rows, does `sp ⋈ pj ⋈ js` return more, fewer or the same number of rows? Name the extra row.

**Query correction**
- Q1. A reviewer says "the decomposition is lossless because `count(*)` of the rejoin equals the original". Give a counterexample and a better check.
- Q2. The `bump()` trigger only handles INSERT and DELETE. Show a sequence that leaves counts wrong and fix the function.
- Q3. A report reads `customers.order_count` but nobody maintains it. Write the reconciliation query and a repair `UPDATE`.

**Intermediate (lab)**
- I1. Reproduce Section 1 and show the cost in rows of adding one skill to Ana in the flat table versus the 4NF design.
- I2. Add a `last_order_at` column to `cust_n` maintained by trigger; handle insert, delete (hard: needs recomputation) and `placed_at` changes. Report the complexity versus the count.
- I3. Compare, with `EXPLAIN (ANALYZE, BUFFERS)`, reading `order_count` for **all** customers vs computing it with `GROUP BY` over `ord_n`; record both and say what changed from the 20-customer case.
- I4. Measure heap sizes of `flat` vs the four normalized tables for **all 200,000 orders** if you load lines for them (use a copy), and say whether the 4,001-line conclusion still holds.

**Schema/design**
- S1. A `course_offering (course, teacher, textbook)` table has teachers and textbooks independent per course. Decompose to 4NF; write keys and foreign keys.
- S2. Design `monthly_revenue (month, category, revenue)` as a summary table fed from `d_line`; state its owner, refresh strategy and reconciliation query.

**Performance diagnosis**
- D1. A dashboard counting orders per customer runs a `GROUP BY` over 200 million orders for every page view. List, in order, what you would try before adding a stored column, and how you would keep it correct if you did.

**Advanced**
- A1. Prove informally that every FD `X → Y` implies the MVD `X ↠ Y`, and give a table where `X ↠ Y` holds but `X → Y` does not.
- A2. Explain why denormalizing with a trigger-maintained counter can reduce write throughput for a popular customer, and propose two alternatives.

**Expert**
- E1. A bitemporal price table (Lesson 24) is read far more than written. Argue for or against storing "current price" on `products` as denormalized data, including how you would keep it consistent with the valid-time rows.

**Debugging challenge.** Find at least six problems:

```sql
CREATE TABLE emp_profile (
  emp_id      int,
  skill       text,
  language    text,
  dept_name   text,
  order_count int,         -- maintained "by the app"
  PRIMARY KEY (emp_id, skill, language)
);
CREATE TRIGGER t AFTER INSERT ON emp_orders
  FOR EACH ROW EXECUTE FUNCTION bump_count();   -- no UPDATE/DELETE handling
```

## 11. Interview preparation

**Q1. "What is 4NF?"** BCNF plus no non-trivial multivalued dependency whose determinant is not a superkey; fixes independent multi-valued facts stored together. *Evaluates:* depth.
**Q2. "Example of a 4NF violation?"** Skills and languages in one table: one new language adds a row per skill. *Evaluates:* concrete understanding.
**Q3. "5NF in one sentence?"** Every join dependency is implied by candidate keys; a ternary table that is the join of three binaries only when a cyclic rule holds. *Evaluates:* theory.
**Q4. "How do you check a decomposition is lossless?"** Theory first (join attributes are a key, or a real MVD/JD); then `EXCEPT` both ways as a test. *Evaluates:* rigor.
**Q5. "When would you denormalize?"** A measured slow query that indexes, rewrites and materialized views can't fix; with an owner and reconciliation. *Evaluates:* judgment.
**Q6. "How do you keep a denormalized column correct?"** Trigger, controlled write path or batch job; reconciliation query; tests; knowing trigger limits (`TRUNCATE`, disable, hot rows). *Evaluates:* operations.
**Q7. "Are joins slow?"** Not inherently; show the plan and buffers; flat tables can be bigger and slower. *Evaluates:* evidence-based thinking.
**Q8. "Derived column vs snapshot?"** Derived changes when its sources change and needs upkeep; a snapshot records what was true at an event and is never recomputed. *Evaluates:* modelling.

## 12. Practical challenge

For Meridian, the sales team wants **orders per customer** and **last order date** on every customer card (read thousands of times per minute; orders are inserted about once per second).

1. Implement three versions in scratch copies: (a) compute on demand with a join and `GROUP BY`; (b) a stored `order_count` maintained by a trigger; (c) a summary table refreshed by a batch statement.
2. For each, record: staleness, write-path cost (what extra work an order insert does), failure modes, and the `EXPLAIN (ANALYZE, BUFFERS)` shared hits for reading 20 customers.
3. Write the reconciliation query for (b) and (c).
4. Recommend one version with a justification, and state what evidence would change your mind.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**What I ran (Section 4.3–4.4):** versions (a) and (b) for the **count** only, on scratch copies of the 200,000 orders: (a) read cost for 20 customers was **471** shared hits with a Nested Loop + Bitmap Heap Scan; (b) read cost was **42** hits with an Index Scan, correct after insert/move/delete with the `bump()` trigger and **wrong again** after the trigger was disabled; a plain insert without the trigger left a customer at 20 vs 21. I did **not** run version (c), nor `last_order_at`; those are yours to build and measure.

**Design discussion (not measured):**

| | (a) on demand | (b) trigger | (c) summary table |
|---|---|---|---|
| Staleness | none | none (if the trigger is active) | up to the refresh interval |
| Write path | none | extra `UPDATE` of the customer row per order insert (hot row per customer) | none per insert; periodic batch cost |
| Failure modes | slow reads at scale | disabled trigger, `TRUNCATE`, bulk loads, key moves, lock contention | refresh lag or failure |
| Reconciliation | n/a | the `order_count <> count(*)` query | compare summary with a fresh aggregate |
| `last_order_at` | `max(placed_at)` per group, easy | delete of the latest order needs recomputation, not a simple counter | recomputed by the batch |

At about one insert per second the hot-row cost of (b) is likely modest, but verify under your real concurrency. A defensible answer: start with (a) plus the right index; move to (b) or (c) only if reads at your volume are measured slow, choosing (c) when seconds-to-minutes staleness is acceptable and (b) when it is not; keep the reconciliation query in monitoring either way. Evidence that would change the recommendation: measured read latency under production load, write contention on popular customers, or a requirement for exact real-time counts.

</details>

## 13. Key takeaways

- **4NF:** independent multi-valued facts about one entity belong in separate tables; the flat `ems` table is in BCNF yet one new language cost 3 rows (12 → 15) and a missing row broke the cross-product rule (Bo: 7 rows vs 9).
- **5NF:** a ternary table can be replaced by three binary ones only when a cyclic business rule holds (observed: with the rule, the join returns the original 4 rows; without a row, it invents `(S1,P1,J1)`).
- **Lossless-join tests:** theory first (join attribute is a key or a real MVD/JD); `EXCEPT` both ways and counts are tests of the data, not proofs.
- **Denormalization** trades read cost for write cost and consistency risk. Observed: a stored counter read **42** buffers vs **471** for the join (20 customers), but went stale on a plain insert, stayed correct with a trigger, and went stale again when the trigger was disabled.
- **Do not assume joins are the problem:** the flat table was larger (1,048,576 vs 663,552 bytes) and its report read more buffers (128 vs 33) in this lab.
- Every redundant value needs an **owner**, a **reconciliation query** and a **documented reason**.

## 14. References

- PostgreSQL documentation, Triggers: <https://www.postgresql.org/docs/current/triggers.html>
- Generated columns (`CREATE TABLE`): <https://www.postgresql.org/docs/current/sql-createtable.html>
- `EXPLAIN` (`ANALYZE`, `BUFFERS`): <https://www.postgresql.org/docs/current/sql-explain.html>
- Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
- Materialized views (`CREATE MATERIALIZED VIEW`, `REFRESH`): <https://www.postgresql.org/docs/current/sql-creatematerializedview.html>
- R. Fagin, "Multivalued Dependencies and a New Normal Form for Relational Databases", ACM TODS 2(3), 1977 (4NF).
- R. Fagin, "Normal Forms and Relational Database Operators", SIGMOD 1979 (project-join normal form, 5NF).
- C. J. Date, *An Introduction to Database Systems* and Silberschatz–Korth–Sudarshan, *Database System Concepts* (MVDs, 4NF, 5NF, decomposition).
