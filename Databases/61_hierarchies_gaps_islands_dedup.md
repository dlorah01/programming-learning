---
layout: default
title: "Lesson 61 — Hierarchies, Gaps and Islands, Deduplication, Top-N per Group"
---

# Lesson 61 — Hierarchies, Gaps and Islands, Deduplication, Top-N per Group

**Module 22 — Advanced SQL Problem Solving** · Lesson 1 of 4
**Prerequisites:** [Lesson 10](10_sorting_and_pagination.md) (`FETCH FIRST ... WITH TIES`), [Lesson 18](18_recursive_ctes_lateral.md) (recursive CTEs, `CYCLE`, LATERAL Top-N), [Lesson 21](21_window_analytics_patterns.md) (gaps and islands basics, `DISTINCT ON`), [Lesson 23](23_constraints_keys_referential_actions.md) (keys and constraints), [Lesson 29](29_functions_procedures_triggers.md) (triggers), [Lesson 31](31_composite_partial_expression_indexes.md) (expression and composite indexes), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`).
**Next:** Lesson 62 — Sessionization, Running Calculations and Time-Series (see [roadmap](00_roadmap.md)).

**Scope:** four problems that come up again and again, treated as *decisions* rather than recipes.

1. **Hierarchies:** four ways to *store* a tree (adjacency list, materialized path, `ltree`, closure table), what each costs to **read**, to **write** (move a subtree) and to **keep valid** (cycles).
2. **Gaps and islands:** the subtraction trick done right (and the one-word change that breaks it), checked against Meridian and a synthetic sequence.
3. **Deduplication:** finding duplicates (including the ones exact matching misses), choosing a survivor, **merging child rows** safely, and **preventing** the next duplicate (including the NULL trap).
4. **Top-N per group:** `row_number` vs `rank` vs `dense_rank` vs `WITH TIES` when there are ties, and window vs `LATERAL` plans in **buffer counts**.

Lessons 18 and 21 introduced the recursive-CTE tree walk, the basic islands trick and `DISTINCT ON`. This lesson does not repeat them; it compares, measures and adds the failure modes.

**About the outputs:** every output was produced on the lab's **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`) in `psql`, database `meridian`. Labels: **[Standard]** (SQL standard), **[PG]** (PostgreSQL feature), **[16.15]** (what I observed on this version). Side effects, all reversed: the cluster was **found stopped at the start of the lesson and restarted** with the lab's start script (data intact); a scratch schema `k` held all experiments (copies of `customers`, `orders`, `products`, a synthetic tree) and the **`ltree` extension was installed inside `k` and dropped with it** (afterwards: no schema `k`, no `ltree` extension, 200,000 orders, `wal_level` still `replica`, no stray sessions). Meridian's own tables were only read. **I made no timing measurements**; performance is reported as **buffer counts and plan shapes**, which describe work done, not speed. The tree is **synthetic** (21,845 nodes: one root, four children per node, eight levels); Meridian has no real hierarchy, and results on a shallow, wide, ragged or much larger tree can differ.

---

## 0. Retrieval warm-up

1. In Lesson 18, what two ways did we guard a recursive CTE against cycles?
2. In Lesson 21, what does `value - row_number()` stay constant over?
3. In Lesson 10, what does `FETCH FIRST 2 ROWS WITH TIES` return when three rows share the second-highest value?
4. Predict: two rows with a `NULL` in a unique column: does a plain unique index accept both? (Answer in 6.4.)

---

## 1. Four ways to store a tree

The same 21,845-node tree stored four ways (all built from the adjacency list; **[16.15]** row counts and sizes below).

| Model | What each row stores | Subtree read | Move a subtree | Keeps itself valid? |
|---|---|---|---|---|
| **Adjacency list** | `id`, `parent_id` | recursive CTE (Lesson 18) | **update one row** | FK gives referential integrity, **not** acyclicity |
| **Materialized path** | `path` text like `/1/2/6/` | `LIKE '/1/2/6/%'` (needs a suitable index) | rewrite the path of **every descendant** | nothing ties `path` to the real parent |
| **`ltree`** [PG extension] | `path` `ltree` like `1.2.6` | `path <@ '1.2.6'` with a GiST index | rewrite every descendant | same as path |
| **Closure table** | one row per (ancestor, descendant, depth) pair | index lookup on `ancestor` | delete and insert pairs for the subtree × its ancestors | rows must be maintained by you |

Observed sizes (table plus its indexes), same tree **[16.15]**:

| Model | Rows | Size (kB) |
|---|---|---|
| adjacency (`adj`, PK + index on `parent_id`) | 21,845 | 1,928 |
| materialized path (`mp`, PK + `text_pattern_ops` index) | 21,845 | 2,976 |
| `ltree` (`lt`, PK + GiST) | 21,845 | 6,720 |
| closure (`cl`, PK on (ancestor, descendant) + index on descendant) | **167,481** | 13,440 |

The closure table holds one row per ancestor–descendant pair (including each node paired with itself), so it grows with *the sum of the depths*, not with the node count. Here that was 167,481 rows for 21,845 nodes. A path model stores the depth information inside each row instead.

---

## 2. Reading a subtree

The question: all descendants of node 6 (itself plus 1,364 below it = **1,365 rows**). All four methods returned the same set (I compared the recursive result with the path result using `EXCEPT`: 0 rows differ, and the four counts were 1365 each).

```sql
-- adjacency list
WITH RECURSIVE s AS (
  SELECT id FROM adj WHERE id = 6
  UNION ALL
  SELECT a.id FROM adj a JOIN s ON a.parent_id = s.id)
SELECT count(*) FROM s;

-- materialized path
SELECT count(*) FROM mp WHERE path LIKE '/1/2/6/%';

-- ltree
SELECT count(*) FROM lt WHERE path <@ '1.2.6';

-- closure table
SELECT count(*) FROM cl WHERE ancestor = 6;
```

`EXPLAIN (ANALYZE, BUFFERS)` totals **[16.15]** (shared buffers hit; no timings kept):

| Method | Plan shape | Buffers |
|---|---|---|
| Recursive CTE, index on `parent_id` | recursive union; nested loop with index probes on each iteration | **3,081** |
| Recursive CTE, **no** index on `parent_id` | planner switched to a **hash join** against the table on each iteration | **843** |
| Path, `text_pattern_ops` index | index-only scan with range condition `>= '/1/2/6/' AND < '/1/2/60'`, `Heap Fetches: 0` | **10** |
| Path, plain B-tree index | **seq scan**, 20,480 rows removed by filter | **175** |
| `ltree` GiST | bitmap index scan then bitmap heap scan | **55** |
| Closure | index-only scan on the primary key | **7** |

What this tells you, and what it does not:

- **The recursive CTE is the most expensive here** and is sensitive to what the planner chooses per iteration. The *no index* variant used fewer buffers than the indexed one because the planner picked a hash join, which is a reminder to read the plan, not to conclude indexes hurt. I did not investigate why further.
- **Path with the plain index was not used for `LIKE` in this database.** The database collation is `C.UTF-8` **[16.15]**; the documented rule is that `LIKE 'prefix%'` can use a plain B-tree index only under certain collations and otherwise needs the `text_pattern_ops` operator class (see the pattern-matching/operator-class docs in the references). I observed the seq scan; I did not test other collations.
- **Buffer counts are not times.** 7 vs 3,081 buffers on 1,365 result rows is a real difference in work on this tree, but I did not time anything, and a cold cache, a bigger tree or a different depth changes the picture.

---

## 3. Writing: moving a subtree

Move node 6 (1,365 nodes) from under node 2 to under node 3. Each method ran inside a transaction that was **rolled back** **[16.15]**:

| Method | Rows written |
|---|---|
| Adjacency | **1** (`UPDATE adj SET parent_id = 3 WHERE id = 6`) |
| Materialized path | **1,365** (rewrite prefix `/1/2/6/` to `/1/3/6/`) |
| `ltree` | **1,365** |
| Closure | **2,730 deleted** (links from outside ancestors to the subtree) **and 2,730 inserted** |

After the closure move, node 6 had **3 ancestors** (itself, 3 and 1), as expected. The tree size before and after the (rolled back) move was 167,481 rows.

Two `ltree` details from my first attempt, kept because they are the kind of mistake you will make: `subpath(path, 3)` raised `ERROR: invalid positions` for the node whose path is exactly three labels long (nothing to take after the prefix), so the working form was `'1.3.6'::ltree || CASE WHEN nlevel(path) > 3 THEN subpath(path, 3) ELSE ''::ltree END`. My first closure statement also errored (and because it was inside a transaction, everything after it failed with "current transaction is aborted"); I rewrote it and reran it from the start.

**Rule of thumb that the numbers support:** if subtrees move often, an adjacency list is the cheapest to write; if you read subtrees far more than you move them, a path or closure model is cheaper to read. Which wins depends on your read/write ratio and tree shape, and I only measured one shape.

---

## 4. Cycles: what your constraints do not catch

The adjacency list has `PRIMARY KEY`, a foreign key `parent_id → id` and `CHECK (id <> parent_id)`. None of them stops this **[16.15]**:

```sql
UPDATE adj SET parent_id = 22 WHERE id = 6;   -- 22 is a descendant of 6 → UPDATE 1
```

Node 6 now sits under its own child. The effects I observed:

- The nodes reachable from the real root (1): **20,480** instead of 21,845. The whole 1,365-node subtree became **unreachable** from the root, a silent loss, not an error.
- A recursive CTE starting at 6 *with* the `CYCLE` clause (PG14+, Lesson 18) flagged **1 cycle row** among **1,366** total rows, so it terminates and tells you.
- A recursive CTE *without* a guard would loop (I did not run the unguarded one here; Lesson 18 shows it).

**Prevention with a trigger** (a row-level `BEFORE INSERT OR UPDATE OF parent_id` trigger that walks up from the proposed parent and rejects if it meets the node itself):

```sql
CREATE FUNCTION no_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND EXISTS (
     WITH RECURSIVE up AS (
       SELECT id, parent_id FROM adj WHERE id = NEW.parent_id
       UNION ALL
       SELECT a.id, a.parent_id FROM adj a JOIN up ON a.id = up.parent_id)
     SELECT 1 FROM up WHERE id = NEW.id) THEN
    RAISE EXCEPTION 'cycle: % cannot be placed under its own descendant %', NEW.id, NEW.parent_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
```

Observed: moving 6 under 22 raised `cycle: 6 cannot be placed under its own descendant 22`; moving 6 under itself also raised (the trigger fired before the `CHECK`); moving 6 under 3 succeeded.

**What I did not test:** **concurrent** moves. Two transactions that each move a node under the other's subtree can each look valid when checked alone and together form a cycle, because each check reads a snapshot that does not contain the other change. Preventing that needs locking (for example locking the ancestor chain, Lesson 42) or a stronger isolation level (Lesson 40); **I did not run it**, so treat the trigger as protection against single-session mistakes only.

---

## 5. Gaps and islands, beyond Lesson 21

Lesson 21 gave the technique. Three things to add: the exact change that breaks it, how to check it, and the honest result on Meridian.

### 5.1 The version that works and the version that silently breaks

For **distinct** consecutive integers (or months numbered as `year*12 + month`), `n - dense_rank() OVER (PARTITION BY k ORDER BY n)` is constant within an island:

```sql
WITH g AS (
  SELECT customer_id, m,
         (extract(year from m)*12 + extract(month from m))::int
         - dense_rank() OVER (PARTITION BY customer_id ORDER BY m) AS grp
  FROM am)
SELECT customer_id, min(m) AS island_start, max(m) AS island_end, count(*) AS months
FROM g GROUP BY customer_id, grp;
```

If the source has **duplicate** values (several orders in the same month) and you use `row_number()` instead of `dense_rank()`, the counter advances on every duplicate while the month does not, so the difference drifts and a single island **splits**. For customer 1's raw order months **[16.15]**: with `dense_rank` the number of distinct `grp` values was **1**; with `row_number` it was **11**. No error, just wrong islands. Either de-duplicate to distinct months first (what I did with `SELECT DISTINCT` into the table `am`) or use `dense_rank`.

### 5.2 The Meridian result: no gaps

I built `am`, the distinct (customer, month) pairs: **92,615** rows. Islands of consecutive active months **[16.15]**:

| Months in island | Islands |
|---|---|
| 9 | 7,434 |
| 10 | 2,517 |
| 11 | 49 |

That is **10,000 islands for 10,000 customers**, so every customer's active months form **one unbroken island** and **no customer has a gap**. I cross-checked with `lag()` (a month more than one month after the previous): also **0** customers. This is a property of Meridian's generated data, not of real businesses. It also means Meridian is **not** a good dataset for practicing gaps; that is why the next section uses a synthetic one. Customer 1's missing months against a calendar (anti-join with `generate_series`) returned only `2023-12`, the start of the date range.

### 5.3 Listing the gaps themselves

Given ids 1–30 minus `{4,5,6,11,20,21}` in a table `seqt` **[16.15]**:

```sql
SELECT id + 1 AS gap_start, nxt - 1 AS gap_end, nxt - id - 1 AS gap_len
FROM (SELECT id, lead(id) OVER (ORDER BY id) AS nxt FROM seqt) t
WHERE nxt > id + 1;
```

returned `4–6 (3)`, `11–11 (1)`, `20–21 (2)`. Two reminders: a gap in an identity or sequence column is **normal** (rolled-back inserts and cache values consume numbers, Lesson 28), so "missing ids" is rarely a bug by itself; and `lead()` never reports a missing **tail** (ids after the last row), so compare with an expected maximum if that matters. Also `order_items.order_id` covers **all 2,000** order ids 1–2,000 with no missing id (**[16.15]**, an anti-join against `generate_series`).

---

## 6. Deduplication

I copied 2,000 customers into `k.cu` (emails lower-cased) and injected **100 duplicates** (new ids 10,001+, `created_at` one day later); for 20 of them the email was **upper-cased with a trailing space**. I also made `k.ord` (orders of those customers) and pointed **100 orders** at the duplicate ids.

### 6.1 Find them: exact matching undercounts

**[16.15]** `cu` had **2,100** rows, **2,020** distinct raw emails, **2,000** distinct *normalized* (`lower(btrim(email))`) emails. Duplicate groups: **80** by raw email, **100** by normalized email. The 20 messy variants are exactly the difference. Decide the matching rule (the *identity key*) first; everything after depends on it.

### 6.2 Choose a survivor deterministically

```sql
SELECT DISTINCT ON (lower(btrim(email))) id
FROM cu
ORDER BY lower(btrim(email)), created_at, id;       -- earliest wins, id breaks ties
```

kept **2,000** rows. The `ORDER BY` must start with the `DISTINCT ON` expressions and end with a tiebreaker, otherwise "which duplicate survives" is arbitrary (Lesson 21).

### 6.3 Merge: re-point children *before* deleting, in one transaction

Deleting duplicates alone would orphan or cascade-delete the 100 re-pointed orders. The sequence that worked **[16.15]**:

```sql
CREATE TABLE keep AS
SELECT id,
       first_value(id) OVER (PARTITION BY lower(btrim(email)) ORDER BY created_at, id) AS keeper
FROM cu;                                   -- 100 rows have id <> keeper

BEGIN;
UPDATE ord o SET customer_id = k.keeper FROM keep k WHERE k.id = o.customer_id AND k.id <> k.keeper;
DELETE FROM cu c USING keep k WHERE k.id = c.id AND k.id <> k.keeper;
COMMIT;
```

Checks after: `cu` **2,000** rows, **0** orders still pointing at a duplicate id, **0** orphan orders, and `sum(total)` **10,193,180.00**, equal to the same sum over the source `public.orders` for those customers. The total matching shows that no order was lost or double counted by the merge. In a real schema the children are many tables with real foreign keys: re-point every one of them (Lesson 52's catalog queries list the FKs), and decide what to do with **unique constraints on the child** (two merged customers may each have a row that now collides).

### 6.4 Prevent the next duplicate, and the NULL trap

```sql
CREATE UNIQUE INDEX cu_email_uq ON cu (lower(btrim(email)));
INSERT INTO cu VALUES (99999, 'x', ' ' || upper((SELECT email FROM cu WHERE id = 5)), 'CO', now());
-- ERROR: duplicate key value violates unique constraint "cu_email_uq"
-- DETAIL: Key (lower(btrim(email)))=(user5@example.test) already exists.
```

A unique **expression index** enforces the normalized rule (Lesson 31). Now NULLs **[16.15]**: `GROUP BY` puts two NULLs in **one group** (2 groups for `NULL, NULL, 'a'`), yet a plain `UNIQUE` index **accepted both NULLs** (index creation succeeded on a table already holding two NULLs). That is the [Standard] behavior (NULLs are distinct for uniqueness). `CREATE UNIQUE INDEX ... NULLS NOT DISTINCT` (PostgreSQL 15 and later) rejected the second NULL (`Key (e)=(null) already exists`). So a duplicate check with `GROUP BY` and a uniqueness constraint can disagree about NULLs.

### 6.5 Keyless tables: `ctid`

For a table with no key and fully identical rows (20 rows, 5 distinct) **[16.15]**:

```sql
DELETE FROM nokey WHERE ctid IN (
  SELECT ctid FROM (SELECT ctid, row_number() OVER (PARTITION BY a, b ORDER BY ctid) rn FROM nokey) t
  WHERE rn > 1);
```

left **5** rows. `ctid` is a physical location that changes on update or `VACUUM FULL` (Lesson 41), so use it only inside a single statement like this, then add a real key.

---

## 7. Top-N per group

### 7.1 Ties change the answer

To see ties I edited a scratch copy of `products` so that in `books` three products (ids 52, 56, 60) share the top price 87.20 and two (44, 48) share 70.76. For the top **2** per category (4 categories) **[16.15]**:

| Rule | Rows returned |
|---|---|
| `row_number() <= 2` (with a tiebreak on `id`) | **8** (exactly 2 per group) |
| `rank() <= 2` | **9** (books: 3 tied at rank 1; ranks 2 and 3 do not exist) |
| `dense_rank() <= 2` | **11** (books: all prices of the top 2 distinct values = 3 + 2 rows) |

Read the books window output: `rn` 1,2,3,4,5; `rank` 1,1,1,4,4; `dense_rank` 1,1,1,2,2. `FETCH FIRST 2 ROWS WITH TIES` on `books` returned **3** rows, but it is a *global* limit (it is not per group), so it cannot do "top 2 per category" by itself. Choose by the business question: "exactly N rows" → `row_number` with a full tiebreak; "everyone tied at the cut-off" → `rank`; "the N best distinct values" → `dense_rank`.

**Determinism:** `row_number() OVER (ORDER BY price DESC)` without a tiebreak may order tied rows differently between runs or after plan changes. In my run the same id (52) won with and without the `id` tiebreak, so I **did not reproduce** non-determinism; the documentation does not promise an order among peers, so add the tiebreak anyway.

### 7.2 Window vs LATERAL: the work done

On a scratch copy `o` of `orders` (200,000 rows; primary key only at first), the question "the latest 3 orders per customer" **[16.15]** (buffers are shared hits plus reads; temp = temp file blocks):

| # | Query | Plan | Buffers |
|---|---|---|---|
| A | window (`row_number`), no suitable index, all customers | seq scan + **external merge sort** (disk 5,888 kB) | 1,600 + temp read 736 / written 739 |
| B | same window, **index** `(customer_id, placed_at DESC, id DESC)` | index-only scan feeding `WindowAgg`, no sort | **200,000 hit + 988 read** (`Heap Fetches: 200000`) |
| C | `LATERAL ... LIMIT 3`, same index, all 10,000 customers | nested loop; **3 rows per probe** | **60,115 hit + 86 read** |
| D | `LATERAL ... LIMIT 3`, **50** customers | nested loop | **303** |
| E | window, **50** customers (`customer_id <= 50`) | bitmap scan of 1,000 rows, in-memory sort | **1,007** |

Reading it carefully:

- The window forms must read **every row of the group** before they can number it; `WindowAgg` showed a **`Run Condition: row_number() <= 3`** so it output 30,000 of the 200,000 rows, but the scan underneath still produced all 200,000. `LATERAL ... LIMIT 3` read about **3 index entries per customer** (30,000 `Heap Fetches` across 10,000 probes in C).
- **For few groups, LATERAL did far less work (303 vs 1,007 buffers for 50 customers).** For *all* groups, C (60,115) did less work than B (about 201,000), and A did the least in buffers but spilled a sort to disk.
- `Heap Fetches` was high because the copy `o` was **never vacuumed**, so its visibility map is empty and index-only scans must visit the heap (Lesson 45). I did not vacuum and rerun, so the absolute numbers for B and C would likely fall on a vacuumed table; I did not test that.
- **Not measured: time.** Buffer counts say nothing about CPU cost of sorting or about parallelism. Use them to compare *work*, then time on your own data.

---

## 8. Meridian applications

- **Org tree / categories:** keep an adjacency list as the source of truth (cheap writes, FK integrity), add the cycle trigger, and *derive* a path or closure table only if profiling shows subtree reads are hot. Meridian has no hierarchy today, so this is a design suggestion, not a measured need.
- **Loyalty or "active customer" streaks:** islands over `(customer_id, month)` as in 5.1; on the current data every customer is one island, so a streak report would be trivial until real churn exists.
- **Customer import cleanup:** identity key `lower(btrim(email))`, survivor = earliest `created_at`, re-point `orders.customer_id` (an **unindexed** FK, Lesson 52, so the `UPDATE ... FROM` will scan `orders`), then a unique expression index to stop recurrence.
- **"Latest N orders per customer" screens:** index `(customer_id, placed_at DESC, id DESC)` and `LATERAL ... LIMIT N` for a handful of customers; a window for "all customers" reports.

---

## 9. Hands-on

**9.1** Build the synthetic tree, the path, `ltree` and closure copies and compare subtree buffers with `EXPLAIN (ANALYZE, BUFFERS)`.
**9.2** Move a subtree in each model inside a rolled-back transaction and count rows written.
**9.3** Create a cycle, detect it with `CYCLE`, then add the trigger and retry.
**9.4** Reproduce the `row_number`-vs-`dense_rank` islands bug on duplicated months.
**9.5** Inject duplicates (with case and whitespace variants), count them with raw and normalized keys, merge and verify totals.
**9.6** Demonstrate plain unique vs `NULLS NOT DISTINCT` with two NULLs.
**9.7** Make ties and compare `row_number`, `rank`, `dense_rank` counts for top-2 per group.
**9.8** Compare window and `LATERAL` Top-N with and without the index, noting buffers and the visibility-map caveat.
**9.9** Drop the scratch schema and any extension you installed.

---

## 10. Incorrect examples

```sql
-- 1. Cycle accepted: FK and CHECK cannot see it
UPDATE adj SET parent_id = 22 WHERE id = 6;          -- 22 is under 6

-- 2. Islands with row_number over duplicate values
n - row_number() OVER (PARTITION BY k ORDER BY n)    -- splits islands

-- 3. Deleting duplicates before re-pointing children
DELETE FROM cu WHERE id IN (SELECT id FROM keep WHERE id <> keeper);   -- orphans or cascades

-- 4. Deduplicating on the raw value when the data is messy
GROUP BY email                                       -- missed 20 of 100 groups

-- 5. Unique constraint believed to stop duplicate NULLs
CREATE UNIQUE INDEX ON t (e);                        -- accepts many NULLs

-- 6. Top-N per group with a global limit
... ORDER BY price DESC FETCH FIRST 2 ROWS WITH TIES -- not per group

-- 7. Window with no tiebreak, used to pick one row
row_number() OVER (PARTITION BY g ORDER BY price DESC)
```

---

## 11. Common misconceptions

- "A foreign key on `parent_id` makes the tree valid." It enforces that the parent exists, not that the tree has no cycle.
- "`LIKE 'prefix%'` always uses an index." In this database a plain B-tree was **not** used (seq scan) while a `text_pattern_ops` index was.
- "A closure table is always the fastest." It was cheapest to read here (7 buffers) and the most expensive to move (2,730 deletes plus 2,730 inserts) and to store (167,481 rows).
- "Duplicates are rows with equal values." They are rows with equal *identity keys*; defining that key is the real work.
- "A unique index and `GROUP BY` treat NULLs the same." They do not (6.4).
- "`WITH TIES` gives me top-N per group." It limits the whole result.
- "Gaps in ids mean data was lost." Sequences skip values on rollback (Lesson 28).

---

## 12. Performance and security implications

- **Performance (as buffer counts, not time):** subtree reads ranged from 7 (closure) to 3,081 (recursive CTE with index) buffers on 1,365 result rows; moving a subtree wrote 1 to 2,730+2,730 rows depending on the model; Top-N per group via `LATERAL` read about 3 index entries per group while a window read the group.
- **Locking:** a merge or a subtree move touches many rows in one transaction and holds their row locks until commit (Lesson 42); run merges in batches or off-peak, and expect the unindexed `orders.customer_id` to make the re-point scan the table.
- **Integrity and security:** a trigger-based cycle guard is part of the schema's integrity story; deduplication deletes data, so take a backup or keep the `keep` map table until verified (Lessons 52 and 58). Merging customer records can also merge **personal data** and permissions: decide which attributes survive and whether the audit trail (Lesson 24) must record the merge.

---

## 13. Connections

- Lesson 10 (`WITH TIES`) · Lesson 18 (recursive CTEs, LATERAL, `CYCLE`) · Lesson 21 (islands, `DISTINCT ON`) · Lesson 23 (keys, unique, FKs) · Lesson 24 (audit, soft delete) · Lesson 28 (sequence gaps) · Lesson 29 (triggers) · Lesson 31 (expression indexes) · Lesson 32 (GiST) · Lesson 35 (`EXPLAIN`) · Lesson 40 and 42 (isolation, locks) · Lesson 45 (visibility map, vacuum) · Lesson 46 (extensions) · Lesson 52 (FK catalog queries, migrations).

---

## 14. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the four tree storage models and which one needs only one row updated to move a subtree.
- **B2.** Why does `GROUP BY email` miss some duplicates?
- **B3.** What is the difference between `rank()` and `dense_rank()` when three rows tie for first?

**Predict the output**
- **P1.** `SELECT count(*) FROM (SELECT e FROM (VALUES (NULL),(NULL),('a')) v(e) GROUP BY e) t;`
- **P2.** Ranks `rn, rank, dense_rank` for prices `90, 90, 80, 70` ordered descending (use `row_number` with a tiebreak by listing order).
- **P3.** A unique index on `(e)` and `INSERT` of two rows with `e = NULL`: error or success?
- **P4.** For month numbers `1, 2, 2, 4` of one customer, compute `n - dense_rank()` and `n - row_number()` for each row and say which rows share a group in each case.

**Query correction**
- **Q1.** This is meant to return the 2 most expensive products per category but returns 2 rows total: `SELECT * FROM products ORDER BY price DESC FETCH FIRST 2 ROWS ONLY`. Fix it.
- **Q2.** This deletes all rows of each duplicate group: `DELETE FROM t WHERE email IN (SELECT email FROM t GROUP BY email HAVING count(*) > 1)`. Fix it to keep the earliest per `lower(email)`.
- **Q3.** This trigger does not stop `UPDATE t SET parent_id = ...`: `CREATE TRIGGER ... BEFORE INSERT ON t ...`. Fix it.

**Intermediate**
- **I1.** Given ids with gaps, write one query that lists each gap as `(gap_start, gap_end)` and one that lists each island of consecutive ids.
- **I2.** Write the merge sequence for duplicate customers when three child tables reference `customers.id`, including verification queries.
- **I3.** Choose a storage model for a product category tree with 5,000 nodes, rare moves and frequent "all products in this branch" reads, and justify with this lesson's evidence and its limits.

**Advanced**
- **A1.** Explain why the cycle trigger can still allow a cycle with two concurrent moves, and propose two prevention strategies, saying which you tested (none here).
- **A2.** For "latest 3 orders per customer" design the index and choose between window and `LATERAL` for (a) 10 customers, (b) all customers, and say what you would measure and how.
- **A3.** Design a uniqueness rule that treats `NULL` emails as "unknown, allowed many" but non-NULL emails as case-insensitive unique; then one that allows only one NULL.

**Debugging challenges**
- **D1.** A "longest streak" report splits a customer's 6 consecutive months into 4 islands. Why, and what are two fixes?
- **D2.** After a merge, the revenue total is 2% lower than before. Name three causes to check.
- **D3.** A subtree report suddenly returns 1,365 fewer rows after someone edited the org chart. What happened and how do you find the offending change?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Adjacency list, materialized path, `ltree`, closure table; the adjacency list moves a subtree by updating one row (3).
**B2.** Messy variants (case, whitespace) differ as raw strings; group on a normalized identity key (6.1).
**B3.** `rank` gives 1,1,1,4,...; `dense_rank` gives 1,1,1,2,... (7.1).

**P1.** `2` (both NULLs in one group, plus `'a'`) (6.4).
**P2.** `rn` 1,2,3,4; `rank` 1,1,3,4; `dense_rank` 1,1,2,3 (7.1).
**P3.** Success with a plain unique index; error with `NULLS NOT DISTINCT` (PG15+) (6.4).
**P4.** `dense_rank` is 1,2,2,3 so `grp` is 0,0,0,1: `{1,2,2}` and `{4}` (correct). `row_number` is 1,2,3,4 so `grp` is 0,0,-1,0: `{1,2,4}` and `{2}` (wrong: month 4 joins the first island and the duplicate month is split off). Computed by hand from the definition; the observed effect on real data was 11 islands instead of 1 (5.1).

**Q1.** Use a window: `SELECT * FROM (SELECT p.*, row_number() OVER (PARTITION BY category ORDER BY price DESC, id) rn FROM products p) t WHERE rn <= 2` (7.1), or `LATERAL ... LIMIT 2` per category (7.2). `WITH TIES` is global.
**Q2.** `DELETE FROM t WHERE ctid IN (SELECT ctid FROM (SELECT ctid, row_number() OVER (PARTITION BY lower(email) ORDER BY created_at, id) rn FROM t) x WHERE rn > 1)` or, with a key, join to a keeper map (6.2, 6.3, 6.5). Re-point children first.
**Q3.** Use `BEFORE INSERT OR UPDATE OF parent_id` (4).

**I1.** Gaps: the `lead()` query in 5.3. Islands: `id - dense_rank() OVER (ORDER BY id)` (or `row_number` for unique ids) grouped, with `min`/`max` (5.1).
**I2.** Build the keeper map; in one transaction `UPDATE` each child table `SET customer_id = keeper`, then `DELETE` the duplicates; verify: 0 children pointing at removed ids, 0 orphans, child counts and sums unchanged, and the parent count reduced by the number merged. Handle unique collisions on children first (6.3).
**I3.** Evidence supports an adjacency list as source of truth; for branch reads either a closure table (cheapest read here, 7 buffers, but the largest storage) or `ltree`/path with the right index (10 and 55 buffers on my synthetic tree). With rare moves the write cost of paths or closure is acceptable. Limits: one synthetic tree, no timings, 5,000 nodes is smaller than what I tested.

**A1.** Each transaction's check sees a snapshot without the other's move; both pass; the combination is a cycle. Prevention: lock the ancestor chain (or a tree-level lock) before checking (Lesson 42), or run moves at a stricter isolation level/serializable and retry (Lesson 40). **Neither was tested here.**
**A2.** Index `(customer_id, placed_at DESC, id DESC)`. (a) `LATERAL` (303 buffers for 50 customers vs 1,007 for the window, observed). (b) Window or `LATERAL`: `LATERAL` was lower in buffers (60,115 vs about 201,000) but I did not time it, and the table was unvacuumed. Measure with `EXPLAIN (ANALYZE, BUFFERS)` plus repeated timed runs on a vacuumed copy of production-sized data.
**A3.** Many NULLs: a plain unique index on `lower(email)`. One NULL: `CREATE UNIQUE INDEX ... (lower(email)) NULLS NOT DISTINCT` (PG15+) (6.4).

**D1.** The query used `row_number()` over duplicated months (or compared against a non-consecutive counter); fix with `dense_rank()` or de-duplicate to distinct months first (5.1).
**D2.** Children of a deleted duplicate cascaded away; re-pointing hit a unique collision and rows were skipped; the new owner changed a join or filter (for example `status`); check counts and sums per child table before and after (6.3).
**D3.** A parent change created a cycle or detached a branch (4): the subtree became unreachable from the root. Find it by comparing reachable counts with the node count, and run the `CYCLE` query from the suspected node.

</details>

---

## 15. Interview preparation

**Q1. "How would you store a tree in SQL?"** Compare adjacency list, materialized path/`ltree`, closure table and nested sets by read cost, move cost, storage and integrity; give a recommendation with the access pattern. *Evaluates:* trade-off reasoning.
**Q2. "Does a foreign key prevent cycles?"** No; it only requires the parent to exist; use a trigger, serialization or locking, and detect with `CYCLE`. *Evaluates:* integrity.
**Q3. "Explain gaps and islands."** Consecutive values give a constant `value - dense_rank`; group by it; `row_number` breaks with duplicates. *Evaluates:* window technique.
**Q4. "How do you deduplicate safely?"** Define the identity key, choose a deterministic survivor, re-point children in a transaction, verify totals, then add a unique index. *Evaluates:* data operations.
**Q5. "`row_number`, `rank` and `dense_rank` with ties?"** Exactly N / all tied at the cut-off / N distinct values. *Evaluates:* precision.
**Q6. "Top-N per group: window or `LATERAL`?"** `LATERAL` with a matching index reads about N entries per group; the window reads the whole group; check plans. *Evaluates:* performance reasoning.
**Q7. "How do unique constraints treat NULL?"** Distinct by default; `NULLS NOT DISTINCT` (PG15+) changes that. *Evaluates:* standard vs PostgreSQL.
**Q8. "What would you not claim from this lesson's numbers?"** Timings, behavior on other tree shapes or sizes, and concurrent-move safety. *Evaluates:* honesty about evidence.

---

## 16. Practical challenge

For a table `categories(id, parent_id, name)` with at least 5,000 generated nodes and a table `items(id, category_id, price, created_at)` with tied prices:

1. Build the adjacency list with a cycle-prevention trigger and show that a bad move is rejected.
2. Build **two** of the other models (path, `ltree`, closure) and report, for the same branch: result counts (all models must agree), `EXPLAIN (ANALYZE, BUFFERS)` totals and the rows written to move a branch.
3. Write "top 2 items per top-level category (whole subtree)" three ways (window, `LATERAL`, `DISTINCT ON` for top 1) and state how ties are handled in each.
4. Inject duplicate categories (case and whitespace variants), merge them with children re-pointed, and prove with queries that no items were lost.
5. State what you did **not** test (concurrency, other shapes, timing).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** a 21,845-node synthetic tree in four models (counts, sizes, subtree buffers, subtree-move row counts, cycle creation, `CYCLE` detection, trigger prevention single-session); gaps and islands on Meridian (92,615 customer-months, 10,000 islands, 0 gaps), the `row_number` vs `dense_rank` failure, gap listing on a synthetic sequence; deduplication on 2,100 customer rows with 100 merges and a verified total, unique expression index, NULL behavior of unique indexes (plain and `NULLS NOT DISTINCT`), `ctid` delete; tie behavior of `row_number`/`rank`/`dense_rank`/`WITH TIES` on a modified copy of `products`; window vs `LATERAL` Top-N plans and buffers on a 200,000-row copy of `orders`.

**Not run:** concurrent subtree moves and any prevention of them; nested sets; trees of other shapes or sizes; timings; a vacuumed copy for the Top-N comparison; the unguarded recursive CTE on a cycle; `ltree` on versions other than 16.15's extension.

A good answer reports counts that agree across models, buffers rather than timings, an explicit tie policy, a verified merge (counts and sums before and after) and a clear list of what was not tested.

</details>

---

## 17. Key takeaways

- **Four tree models, one synthetic tree (21,845 nodes) [16.15]:** adjacency 1,928 kB, path 2,976, `ltree` 6,720, closure **13,440 kB with 167,481 rows**.
- **Subtree read buffers (1,365 rows):** recursive CTE **3,081** (indexed) and **843** (hash join, no index), path with `text_pattern_ops` **10**, path with plain index **seq scan 175**, `ltree` GiST **55**, closure **7**. Buffers are work, not time.
- **Moving a subtree of 1,365 nodes:** adjacency **1 row**, path **1,365**, `ltree` **1,365**, closure **2,730 deleted + 2,730 inserted**.
- **FK and `CHECK` do not prevent cycles:** one `UPDATE` made 1,365 nodes unreachable (20,480 of 21,845 reachable); `CYCLE` flagged it; a trigger blocked it for single sessions; **concurrent moves were not tested**.
- **Islands:** `n - dense_rank()` worked (1 island), `n - row_number()` over duplicate months gave **11** islands for the same customer. Meridian has **10,000 islands and 0 gaps**, so it is not a gaps dataset.
- **Gaps in ids are normal;** `lead()` lists gaps but not a missing tail.
- **Deduplicate on a normalized key:** 80 raw groups vs **100** normalized; merge by re-pointing children first (100 orders), then delete; the total stayed **10,193,180.00**; add a unique expression index.
- **NULLs:** `GROUP BY` makes one group, a plain unique index accepts many NULLs, `NULLS NOT DISTINCT` (PG15+) rejects the second.
- **Top-2 with ties:** `row_number` **8**, `rank` **9**, `dense_rank` **11** rows; `WITH TIES` is global (3 rows for `books`).
- **Top-3 per customer:** `LATERAL` with the index read **303** buffers for 50 customers vs **1,007** for the window; for all customers **60,115** vs about **201,000**; the copy was unvacuumed, and nothing was timed.

---

## 18. References

- PostgreSQL: `WITH` queries, recursion and `CYCLE`/`SEARCH` <https://www.postgresql.org/docs/current/queries-with.html>; `ltree` <https://www.postgresql.org/docs/current/ltree.html>; window functions (`row_number`, `rank`, `dense_rank`, `lead`, `first_value`) <https://www.postgresql.org/docs/current/functions-window.html>; window function tutorial <https://www.postgresql.org/docs/current/tutorial-window.html>
- PostgreSQL: `SELECT` (`DISTINCT ON`, `FETCH FIRST ... WITH TIES`, `LATERAL`) <https://www.postgresql.org/docs/current/sql-select.html>; `CREATE INDEX` and unique indexes (`NULLS NOT DISTINCT`) <https://www.postgresql.org/docs/current/sql-createindex.html>; operator classes and `text_pattern_ops` <https://www.postgresql.org/docs/current/indexes-opclass.html>; unique constraints <https://www.postgresql.org/docs/current/ddl-constraints.html>; triggers <https://www.postgresql.org/docs/current/plpgsql-trigger.html>
- PostgreSQL: row identification `ctid` <https://www.postgresql.org/docs/current/ddl-system-columns.html>; visibility map <https://www.postgresql.org/docs/current/storage-vm.html>; `EXPLAIN` <https://www.postgresql.org/docs/current/using-explain.html>
- The tree-model comparison and tie-policy guidance come from this lesson's own measurements on one synthetic tree and one 10,000-customer dataset; no external benchmark is cited.
