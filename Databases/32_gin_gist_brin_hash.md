---
layout: default
title: "Lesson 32 — GIN, GiST, BRIN, Hash and Full-Text Indexes"
---

# Lesson 32 — GIN, GiST, BRIN, Hash and Full-Text Indexes

**Module 12 — Indexing** · Lesson 3 of 4
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (scan types, buffers), [Lesson 31](31_composite_partial_expression_indexes.md) (expression indexes, `LIKE` limits), [Lesson 08](08_uuid_json_array_enum_custom_types.md) (arrays, JSON, ranges), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (range exclusion constraints).
**Next:** Lesson 33 — Selectivity, Statistics, Bloat, Write Amplification and When Indexes Hurt (see [roadmap](00_roadmap.md)).

**Scope:** the non-B-tree **index access methods** in PostgreSQL: **GIN** (arrays, `jsonb`, full-text, trigram), **GiST** (ranges, geometry, nearest-neighbour, exclusion constraints), **BRIN** (huge, naturally ordered tables), **hash**, and **full-text search** basics (`tsvector`, `tsquery`, text-search configurations). SP-GiST is only mentioned. Maintenance and write cost are Lesson 33; JSONB and full-text as features are revisited in Lesson 46.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, **[Extension]** (`pg_trgm`, `btree_gist` ship with PostgreSQL contrib).

**About the outputs:** every plan and size below was **produced on PostgreSQL 16.15** in a scratch schema that I dropped afterwards, on synthetic tables of 100,000 to 200,000 rows (deterministic, mostly uniform: real text is not like this). I compare **buffer counts** and **index sizes**; I claim no timings. Page counts differ between the tables because their row widths differ. `max_parallel_workers_per_gather = 0`. Documented behaviour that I did not run is labelled.

---

## 0. Retrieval warm-up

1. In Lesson 31, why did `LIKE '%abc'` ignore every B-tree index?
2. In Lesson 08, which operators test array containment and overlap?
3. In Lesson 24, what did the `EXCLUDE` constraint on a range column need installed, and which index type backs it?
4. Predict: an index on `tags text[]` — can a B-tree answer `tags @> ARRAY['x']`? (Answer in 1.)

## 1. The idea: operator classes and access methods

**[PG]** An index is an **access method** (`btree`, `hash`, `gist`, `spgist`, `gin`, `brin`) plus an **operator class** that says which operators it can accelerate for a data type. A B-tree can answer ordering and equality; the others answer questions like "contains", "overlaps", "is near", "has this word", or "is in this block range".

```sql
SELECT amname FROM pg_am WHERE amtype = 'i';   -- btree, hash, gist, gin, spgist, brin (documented)
```

| Method | Good for | Cannot do |
|---|---|---|
| **B-tree** | `=`, ranges, ordering, uniqueness | contains/overlaps/words |
| **GIN** | many keys per row: array/jsonb/tsvector/trigram containment | ordering; cheap single-row updates |
| **GiST** | overlap, containment, nearest neighbour, exclusion constraints | exact-size guarantees; some types need an extension |
| **BRIN** | huge tables whose values correlate with physical order | precise lookups |
| **Hash** | equality only | ranges, ordering, uniqueness |

## 2. GIN: inverted indexes

**[PG]** GIN stores, for each **element or token** (array item, JSON key/value, word, trigram), a list of rows containing it. A query for several elements intersects the lists.

### 2.1 Arrays

`d.tags` is a `text[]` of three-element arrays (`'t0'..'t499'`, plus two other tags). Query: `tags @> ARRAY['t42']` returns 400 rows of 200,000.

| Step | Plan | Buffers |
|---|---|---|
| no index | Seq Scan | 4,288 (2,446 hit + 1,842 read) |
| `CREATE INDEX d_tags ON d USING gin (tags)` | Bitmap Index Scan + Bitmap Heap Scan | 403 (index part: 3; 400 heap blocks) |

Other observed plans on the same index: `tags && ARRAY['t42','t43']` used the GIN index; `'t42' = ANY(tags)` was a **Seq Scan** (that form is not an indexable operator; use `@>`). `tags @> ARRAY['red']` also used the index on the earlier 10-word-vocabulary table, although a very common element matches a large fraction (I did not compare it with a seq scan). The GIN index was 1,581,056 bytes on that table.

### 2.2 `jsonb`

```sql
CREATE INDEX d_doc   ON d USING gin (doc);                  -- default jsonb_ops
CREATE INDEX d_doc_p ON d USING gin (doc jsonb_path_ops);   -- smaller; fewer operators
```

Observed on 200,000 documents (`{"tag": "x7", "n": ..., "k": ...}`): `jsonb_ops` 13,385,728 bytes vs `jsonb_path_ops` 12,812,288 bytes (about 4% smaller on this data; the gap depends on the data). `doc @> '{"tag":"x7"}'` returned 4,000 rows via a bitmap scan on the index.

Operator support (observed with a selective key, documents with `"rare"` in 200 of 200,000 rows):

| Query | With `jsonb_path_ops` only | With `jsonb_ops` |
|---|---|---|
| `doc @> '{"rare":1}'` | Bitmap Index Scan on `d_doc_p` | (supported) |
| `doc ? 'rare'` | **Seq Scan** | Bitmap Index Scan on `d_doc` |

So `jsonb_path_ops` supports containment (`@>`) but not key-existence (`?`). A key that appears in every row (`doc ? 'tag'`) was a Seq Scan in both cases because it is unselective.

For one fixed key, a **B-tree expression index** is the simpler choice: `CREATE INDEX ON d ((doc->>'tag'))` turned `doc->>'tag' = 'x7'` from Seq Scan into a bitmap index scan (observed). Use GIN when queries vary in which keys they test.

### 2.3 Trigrams (`pg_trgm`) **[Extension]**

Trigrams are 3-character substrings; the index accelerates `LIKE '%...%'`, `ILIKE`, regex and similarity (`%`).

```sql
CREATE EXTENSION pg_trgm;
SELECT show_trgm('word1999');     -- {"  w"," wo",199,"99 ",999,d19,ord,rd1,wor}
CREATE INDEX d_trgm ON d USING gin (body gin_trgm_ops);    -- 53,927,936 bytes (on 200,000 rows)
```

Observed for `body LIKE '%word1999 lorem%'` (100 matching rows):

| Plan | Buffers |
|---|---|
| Seq Scan | 4,288 |
| Bitmap scan on `d_trgm` | 553 (index part: 452; heap blocks 101) |

`ILIKE '%WORD1999%'` and `body % 'word1999 lorem ipsm'` (similarity) also used the index. `LIKE '%ab%'` stayed a **Seq Scan**: patterns shorter than three characters produce no trigram to look up. The index was about **1.5 times the heap** here (53.9 MB vs about 35 MB for 4,288 pages), so trigram indexes are expensive. The index returns candidates; the recheck removed 1 row.

### 2.4 Cost notes (documented, untested here)

GIN updates are expensive; by default PostgreSQL buffers new entries in a **pending list** (`fastupdate`) and merges them later (at vacuum or when the list is full), which makes inserts faster but can slow some searches. I did not measure either effect; Lesson 33 discusses maintenance.

## 3. GiST: balanced, lossy-capable search trees

**[PG]** GiST is a framework for tree indexes where the operator class defines "contains", "overlaps", "distance". Built-in classes cover geometric types and ranges; contrib adds more (`btree_gist`, `pg_trgm`).

### 3.1 Ranges

`b(room, during tstzrange)` with 100,000 two-hour bookings, query `during && tstzrange('2026-03-01','2026-03-01 05:00')` (6 rows):

| Step | Plan | Buffers |
|---|---|---|
| no index | Seq Scan | 736 |
| `CREATE INDEX b_gist ON b USING gist (during)` | Bitmap Index Scan | 4 (index part: 3) |

B-tree cannot answer "overlaps" on a range. This is also the index behind `EXCLUDE USING gist (during WITH &&)` (Lesson 24): the constraint is enforced by a lookup in the index.

### 3.2 Mixed equality and range: `btree_gist`

`WHERE room = 5 AND during && ...` with only `b_gist(during)` filtered `room` after the index lookup (`Filter: (room = 5)`). After `CREATE EXTENSION btree_gist; CREATE INDEX b_room_gist ON b USING gist (room, during)` the plan became an **Index Only Scan** using `b_room_gist` (the page counts were not captured for this one). `btree_gist` gives GiST operator classes for ordinary scalar types so they can sit beside a range in one index (also needed for `EXCLUDE (room WITH =, during WITH &&)`).

### 3.3 Nearest neighbour

For 100,000 random points, `ORDER BY pt <-> point(500,500) LIMIT 5` used `Index Scan using p_gist` with `Order By: (pt <-> '(500,500)'::point)` and **10 buffers**. A B-tree cannot order by distance. (I did not run the unindexed comparison.)

### 3.4 SP-GiST

SP-GiST (space-partitioned trees: quad-trees, radix trees) exists for non-balanced structures such as points and prefix searches; documented only, not tested here.

## 4. BRIN: block range indexes

**[PG]** BRIN stores, for each **range of consecutive heap pages** (default 128 pages), a summary such as min and max. A query skips ranges that cannot match. It works only when the column's values are **correlated with physical row order**, for example an append-only timestamp.

Table with `ts` increasing with insertion (`pg_stats.correlation = 1`), query of 600 rows in a 10-minute window. The B-tree and BRIN rows come from two runs on same-shaped tables (4,096-page and 4,288-page heaps), so compare orders of magnitude, not exact figures:

| Index | Size | Plan | Buffers |
|---|---|---|---|
| B-tree on `ts` | 4,513,792 bytes | Index Only Scan | 5 |
| BRIN on `ts` | **24,576 bytes** | Bitmap Heap Scan, `Heap Blocks: lossy=128` | 133 (index part: 5) |

BRIN is about **180× smaller** (sizes from the 4,096-page table) than the B-tree (on that table) but read 128 heap pages because the range is lossy: **5,416 rows removed by recheck** to return 600. It trades precision for size. With `pages_per_range = 8` the index was 32,768 bytes (vs 24,576); the planner kept using the default-range index in that test, so I did not measure the finer range's benefit.

On an **uncorrelated** column (`rnd = random()`, correlation 6e-05) with a BRIN index, `rnd BETWEEN 1000 AND 1010` stayed a **Seq Scan**: the planner correctly ignored it.

Use BRIN for very large, append-mostly, time-ordered tables (logs, events) where B-tree size hurts. Re-clustering or updates that scatter values destroy its usefulness.

## 5. Hash indexes

**[PG]** Hash indexes support **equality only**; since PostgreSQL 10 they are WAL-logged (documented), so they are crash-safe.

On `h(k)` with 200,000 `md5` text keys: B-tree **11,829,248** bytes, hash **6,676,480** bytes. `k = md5('777')` used `Bitmap Index Scan on h_h` (1 row). `ORDER BY k` with `k > ...` could not use it (Seq Scan + Sort). `CREATE UNIQUE INDEX ... USING hash` fails: `access method "hash" does not support unique indexes`.

The size advantage is real for long keys, but the loss of ordering, uniqueness and multi-column support makes B-tree the safer default (a hash index also cannot back a primary key). I did not measure lookup speed.

## 6. Full-text search

**[PG]** Full-text search turns a document into a **`tsvector`** (normalised tokens with positions) and a query into a **`tsquery`**; `@@` tests a match. Normalisation depends on a **text-search configuration** (dictionary, stop words, stemming).

```sql
SELECT to_tsvector('english', 'The quick brown foxes are jumping');
-- 'brown':3 'fox':4 'jump':6 'quick':2          (stop words dropped, words stemmed, positions kept)
SELECT to_tsquery('english', 'fox & jump'), websearch_to_tsquery('english', '"quick brown" -dog');
-- 'fox' & 'jump'  |  'quick' <-> 'brown' & !'dog'
SELECT to_tsvector('english', 'The quick brown foxes are jumping') @@ to_tsquery('english', 'fox & jump');   -- t
SELECT to_tsvector('simple',  'The quick brown foxes') @@ to_tsquery('simple', 'fox');                        -- f
```

The `'simple'` configuration does not stem, so `fox` does not match `foxes`; always use the **same configuration** for document and query.

### 6.1 Indexing

```sql
ALTER TABLE d ADD COLUMN sv tsvector GENERATED ALWAYS AS (to_tsvector('english', descr)) STORED;   -- [PG 12+]
CREATE INDEX d_sv ON d USING gin (sv);                  -- 12,230,656 bytes (200,000 short descriptions)
```

Query `sv @@ to_tsquery('english','red & quiet & number & 777')` (0 rows): **Seq Scan 6,080 buffers** vs **Bitmap Index Scan 19 buffers** after the index. I chose a combination that matches nothing, so the index lookup never touched the heap: this is the best case, not typical. Ranking with `ts_rank` exists but my query returned no rows, so I do not show its output.

The stored generated column avoids recomputing `to_tsvector` per query. The alternative is an **expression index** `gin (to_tsvector('english', descr))`; then queries must use the identical expression. Observed: with only the `sv` index, `to_tsvector('english', descr) @@ ...` was a Seq Scan (no expression index existed). GIN is the usual choice for search; GiST is smaller but lossy (documented).

Full-text search does not do fuzzy matching or typo tolerance; trigrams (`%`) do. Neither replaces a dedicated search engine for relevance-tuned, multi-language, high-volume search, but both are often enough.

## 7. Choosing an index type

| Query pattern | Start with |
|---|---|
| `=`, `<`, `BETWEEN`, `ORDER BY` | B-tree |
| array/jsonb containment (`@>`, `&&`, `?`) | GIN |
| substring/fuzzy text (`%x%`, `ILIKE`, `%`) | GIN + `pg_trgm` |
| word search | `tsvector` + GIN |
| range overlap, exclusion, nearest neighbour | GiST |
| huge append-only, time-ordered | BRIN |
| equality on long keys, nothing else | B-tree, possibly hash |

## 8. Meridian applications

- `products.category`/`sku` lookups need only B-tree (Lesson 31).
- A free-text `products.name` search would use `pg_trgm` or `tsvector`. Meridian's 60 products are too few to show a difference; I did not run this on Meridian.
- Valid-time ranges for prices (Lesson 24): a GiST exclusion constraint, already shown there.
- A future `events`/audit log table: BRIN on `occurred_at` if rows arrive in time order.

## 9. Design guidance

1. Pick the access method from the **operators** the query uses, then check the plan.
2. Prefer a B-tree expression index for one fixed JSON key; GIN for open-ended key search.
3. Always compare sizes: trigram GIN was ~1.5× its table here.
4. Use BRIN only after checking `pg_stats.correlation` and the write pattern.
5. Keep the text-search configuration consistent between index and query.
6. Treat contrib extensions as part of the deployment (they must exist in every environment).

## 10. Hands-on

**10.1** Build the array table; compare `@>` Seq vs GIN; try `= ANY(tags)`.
**10.2** Build both jsonb GIN classes; compare sizes and test `@>` and `?`.
**10.3** Install `pg_trgm`; compare `LIKE '%x%'` buffers before and after; try a two-character pattern.
**10.4** Build the range table with a GiST index; run the overlap query before and after.
**10.5** Build the points table and run the nearest-neighbour query.
**10.6** Build a BRIN index on a correlated and an uncorrelated column; read `pg_stats.correlation`.
**10.7** Compare hash and B-tree sizes and try `CREATE UNIQUE INDEX ... USING hash`.
**10.8** Create a stored `tsvector` column with a GIN index; compare plans.

## 11. Incorrect examples

```sql
-- 1. Expecting a B-tree to answer containment
WHERE tags @> ARRAY['t42']             -- Seq Scan without a GIN index (observed)
WHERE 't42' = ANY(tags)                -- Seq Scan even with the GIN index (observed)

-- 2. jsonb_path_ops for key-existence
WHERE doc ? 'rare'                     -- Seq Scan with only jsonb_path_ops (observed)

-- 3. Trigram search with a 2-character pattern
WHERE body LIKE '%ab%'                 -- Seq Scan (observed)

-- 4. BRIN on an uncorrelated column
CREATE INDEX ON d USING brin (rnd);    -- ignored (observed Seq Scan)

-- 5. Unique hash index
CREATE UNIQUE INDEX ON h USING hash (k);   -- ERROR (observed)

-- 6. Document and query with different configurations ('simple' vs 'english')
```

## 12. Common misconceptions

- "GIN is just a faster B-tree." It is a different structure: inverted lists with different costs.
- "BRIN is always tiny and fast." Tiny, yes; precise, no (128 pages read for 600 rows).
- "Full-text search handles typos." It stems words; trigrams handle similarity.
- "Hash is faster than B-tree for equality, so always use it." I did not measure speed; it lacks ordering, uniqueness and multi-column support.
- "An index on JSONB indexes every query on it." Only the operators its class supports.

## 13. Performance and security implications

- **Performance:** observed reductions: 4,288 → 403 (array GIN), 4,288 → 553 (trigram), 736 → 4 (GiST range), 6,080 → 19 (full-text); costs: trigram index ~1.5× the table, jsonb GIN 13 MB for 200,000 small documents. GIN write cost is untested here (Lesson 33).
- **Security:** contrib extensions run C code inside the server and require a trusted installation path; create them deliberately (privileged role, pinned schema, Lesson 28/49). Search indexes duplicate the indexed text into another file, so sensitive columns (emails, notes) are copied there; consider that for encryption and backup scope (Lesson 49).

## 14. Connections

- Lesson 08 (arrays, JSON, ranges) · Lesson 24 (GiST exclusion constraints) · Lesson 28 (extensions, `search_path`) · Lesson 30 (bitmap scans, buffers) · Lesson 31 (expression indexes, `text_pattern_ops`) · Lesson 33 (selectivity, bloat, write amplification, usage stats) · Lesson 36 (statistics) · Lesson 45 (heap layout, correlation) · Lesson 46 (JSONB/FTS as features) · Lesson 47 (partitioning with BRIN).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. What is an operator class and why does a B-tree on an array column not help `@>`?
- B2. Name one use for each: GIN, GiST, BRIN, hash.
- B3. What do `to_tsvector` and `to_tsquery` return, and what does `@@` do?

**Predict the output**
- P1. `WHERE doc ? 'k'` with only a `jsonb_path_ops` GIN index. Index or Seq Scan? Why?
- P2. `WHERE body LIKE '%ab%'` with a trigram GIN index. Index or Seq Scan?
- P3. A BRIN index on a column filled by `random()`. Will the planner use it?

**Query correction**
- Q1. `WHERE 'x' = ANY(tags)` ignores the GIN index. Rewrite.
- Q2. A tsvector is built with `'english'` but queried with `to_tsquery('simple', 'running')`. What goes wrong?
- Q3. Someone proposes a hash index for a primary key. Explain the error.

**Intermediate (lab)**
- I1. Build a table of 1 million log rows in time order; compare B-tree and BRIN on the timestamp for size and for a 1-minute window. Then `UPDATE` 5% of the rows to random timestamps and repeat.
- I2. Create GIN indexes with `jsonb_ops` and `jsonb_path_ops` on your own JSON data; tabulate sizes and which of `@>`, `?`, `?|` use each.
- I3. Compare a trigram GIN and a trigram GiST index on the same column: size, plan, buffers.

**Advanced**
- A1. Design a booking table that forbids overlapping bookings per room, and show the plan for "is room 5 free between t1 and t2".
- A2. Implement search over product names with both `tsvector` and trigram; define which queries each should serve.

**Debugging**
- D1. A GIN index on a `jsonb` column is not used for `doc @> '{"a":1}'`. List four things to check.
- D2. A BRIN index worked for a month and then stopped helping after a backfill. Explain.

**Interview**
- V1. When would you choose GiST over GIN?
- V2. Why is a trigram index larger than a B-tree, and when is that worth it?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** An operator class maps a data type's operators to an access method; a B-tree class for arrays supports ordering/equality, not containment.
**B2.** GIN: arrays/jsonb/words. GiST: range overlap, nearest neighbour, exclusion. BRIN: huge time-ordered tables. Hash: equality on long keys.
**B3.** A normalised token list with positions; a boolean query tree; `@@` tests whether the vector satisfies the query.
**P1.** Seq Scan: `jsonb_path_ops` does not support `?` (observed).
**P2.** Seq Scan: fewer than three characters give no trigram (observed).
**P3.** No; correlation near zero makes ranges useless (observed Seq Scan).
**Q1.** `WHERE tags @> ARRAY['x']`.
**Q2.** The configurations differ: `'simple'` does not stem, so `running` does not match the stemmed `run` (observed for `fox`/`foxes`); use the same configuration.
**Q3.** Hash indexes cannot be unique (observed error), so they cannot back a primary key.
**I1.** Expect BRIN to be orders of magnitude smaller and to lose precision (and eventually the plan) after scattered updates; report your own numbers.
**I2.** Expect `jsonb_path_ops` smaller with `@>` only; `?`/`?|` need `jsonb_ops` (observed for `?`; `?|` not tested).
**I3.** Compare sizes and buffers on your data; documentation says GiST is lossy and typically smaller (not tested here).
**A1.** `EXCLUDE USING gist (room WITH =, during WITH &&)` with `btree_gist`; query with `NOT EXISTS (... during && range)`; the plan should use the GiST index.
**A2.** `tsvector`/GIN for word queries (stemming, ranking); trigram for substring/typo tolerance; keep both only if both query types exist.
**D1.** Operator class (`jsonb_ops`/`jsonb_path_ops` supports `@>`), data type is `jsonb` not `json`, selectivity (large fraction), statistics/`ANALYZE`, and that the expression matches.
**D2.** The backfill inserted values out of physical order, so ranges overlap and summaries cover wide value spans; correlation fell.
**V1.** Overlap, nearest neighbour, exclusion constraints, or smaller/updatable-more-cheaply indexes at the cost of lossiness.
**V2.** It stores many entries per row (each trigram); it is worth it for substring and fuzzy search that nothing else can accelerate.

</details>

## 16. Interview preparation

**Q1. "Which index type for JSONB containment?"** GIN (`jsonb_ops` for `@>` and key tests, `jsonb_path_ops` for smaller containment-only), or a B-tree expression index for one fixed key. *Evaluates:* operator awareness.
**Q2. "How do you speed up `LIKE '%text%'`?"** `pg_trgm` GIN/GiST; patterns under three characters cannot use it. *Evaluates:* sargability depth.
**Q3. "What is BRIN and when does it fail?"** Summaries of block ranges; fails when values are not physically correlated. *Evaluates:* trade-off judgment.
**Q4. "How does PostgreSQL full-text search work?"** `tsvector` + `tsquery`, configuration-dependent stemming, GIN index, `@@`. *Evaluates:* feature knowledge.
**Q5. "Why GiST for range exclusion?"** B-trees cannot answer overlap; GiST can, and `EXCLUDE` uses it. *Evaluates:* integrity design.
**Q6. "Are hash indexes crash-safe?"** Yes since PostgreSQL 10 (documented); still equality-only and not unique. *Evaluates:* currency.
**Q7. "What are the costs of GIN?"** Big indexes, expensive updates, pending-list behaviour (documented). *Evaluates:* write-cost awareness.

## 17. Practical challenge

Build a `docs(id, title, body, tags text[], meta jsonb, created_at timestamptz)` table with at least 200,000 rows of synthetic text and design indexes for:

1. `tags @> ARRAY['a','b']`
2. `meta @> '{"lang":"es"}'` and `meta ? 'priority'`
3. word search over `title || ' ' || body` with ranking
4. substring search `title ILIKE '%term%'`
5. time-window reports over `created_at`, where rows are inserted in time order

Deliverables: DDL, a table of query, method, plan, buffers and size, plus one index you **decided against** and why.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Not run as a combined schema:** each building block was run on separate synthetic tables in this lesson (array GIN, jsonb GIN with both classes, trigram, stored `tsvector` + GIN, BRIN). A solid answer: (1) GIN on `tags`; (2) GIN `jsonb_ops` (needs `?`; use `jsonb_path_ops` only if `?` is not needed); (3) stored `tsvector` generated column (weighted via `setweight`, documented) + GIN, ranked with `ts_rank`; (4) `pg_trgm` GIN on `title` (only if patterns have ≥3 characters); (5) BRIN on `created_at` (check correlation; B-tree if you need precise windows). Decline: a GIN on the whole `body` for trigram if the table is huge and `ILIKE` is rare, because the index would be several times the table.

</details>

## 18. Key takeaways

- **Operator classes decide what an index can do.** Array GIN: 4,288 → 403 buffers; `= ANY(tags)` stayed a Seq Scan.
- **jsonb:** `jsonb_path_ops` (12.8 MB) supports `@>` but not `?`; `jsonb_ops` (13.4 MB) supports both. A B-tree expression index suits one fixed key.
- **Trigrams** made `LIKE '%…%'` indexable (4,288 → 553 buffers) but the index was ~1.5× the table and patterns under 3 characters fall back to Seq Scan.
- **GiST:** range overlap 736 → 4 buffers; nearest neighbour in 10; `btree_gist` mixes scalars with ranges.
- **BRIN:** 24,576 bytes vs 4,513,792 for the B-tree, but 133 buffers instead of 5 (lossy ranges); ignored on uncorrelated data.
- **Hash:** smaller than B-tree for md5 keys (6.7 MB vs 11.8 MB), equality only, no unique indexes.
- **Full-text:** configuration-dependent stemming (`foxes` vs `'simple'`); stored `tsvector` + GIN took the query from 6,080 to 19 buffers (best case, no heap fetch).

## 19. References

- PostgreSQL documentation, Index types, GIN, GiST, BRIN, hash, SP-GiST: <https://www.postgresql.org/docs/current/indexes-types.html>, <https://www.postgresql.org/docs/current/gin.html>, <https://www.postgresql.org/docs/current/gist.html>, <https://www.postgresql.org/docs/current/brin.html>, <https://www.postgresql.org/docs/current/hash-index.html>, <https://www.postgresql.org/docs/current/spgist.html>
- `jsonb` indexing: <https://www.postgresql.org/docs/current/datatype-json.html#JSON-INDEXING>
- `pg_trgm`: <https://www.postgresql.org/docs/current/pgtrgm.html>
- `btree_gist`: <https://www.postgresql.org/docs/current/btree-gist.html>
- Full-text search (tables and indexes, controlling text search): <https://www.postgresql.org/docs/current/textsearch.html>, <https://www.postgresql.org/docs/current/textsearch-tables.html>, <https://www.postgresql.org/docs/current/textsearch-indexes.html>
- Range types and exclusion constraints: <https://www.postgresql.org/docs/current/rangetypes.html>
