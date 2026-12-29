---
layout: default
title: "Lesson 26 — Storage engines, indexes and query performance"
---
# Lesson 26 — Storage engines, indexes and query performance

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 25](25_data_models_choosing_database.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lessons 8 and 25 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. Why is sequential I/O usually cheaper than random I/O?
<details markdown="1"><summary>Answer</summary>It moves more useful data per operation and benefits from read-ahead; the gap depends on the device (Lesson 8).</details>

{:start="2"}
2. What does an exclusion constraint give that an application check does not?
<details markdown="1"><summary>Answer</summary>It holds under concurrency and for every writer (Lesson 25).</details>

{:start="3"}
3. Why does a slow query raise latency for unrelated requests?
<details markdown="1"><summary>Answer</summary>It holds a pooled connection longer, so others queue (Lessons 10 and 14).</details>

## Learning objectives

- Explain pages, heap, B-tree and LSM trade-offs.
- Read `EXPLAIN (ANALYZE, BUFFERS)`.
- Design composite, covering and partial indexes from queries.
- Account for the write and space cost of indexes.

## 1. Context

Many "we need a bigger database" problems are one query reading far more data than it returns.

## 2. Intuition

A book without an index must be read cover to cover. An index sorted by (surname, first name) finds "García, Ana" quickly, but does not help find everyone called Ana.

## 3. How data is stored

A database reads and writes **pages** (8 KB by default in PostgreSQL). Table rows live in a **heap**; an index is a separate structure pointing to them. Changes go to the **write-ahead log** first for durability.

```mermaid
flowchart TB
  R["B-tree root page"] --> I["Internal pages"] --> L["Leaf pages, ordered and linked"]
  L -->|row location| H["Heap pages"]
  Cache["Shared buffers and OS cache"] -.holds hot pages.- L
  Cache -.-> H
```

### 3.1 B-tree and LSM tree

| | B-tree | LSM tree |
|---|---|---|
| Writes | Update pages in place (engine-specific) | Buffer in memory, flush sorted files, merge later |
| Reads | Predictable, few levels | May check several files; Bloom filters help |
| Cost | Random writes, page splits | Compaction, write and space amplification |
| Seen in | PostgreSQL indexes, MySQL InnoDB | Cassandra, RocksDB |

Neither is "faster" in general; workload and tuning decide. PostgreSQL updates create new row versions rather than overwriting (Lesson 27 explains why).

## 4. Reading a plan

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT ...;
```

`ANALYZE` **executes** the statement, so be careful with writes. Check:

- **Scan type:** sequential, index, index only, bitmap.
- **Rows estimated vs actual:** a large gap suggests stale or insufficient statistics.
- **Rows removed by filter:** work thrown away.
- **Buffers:** pages touched. More stable than timing.
- **Loops:** multiply per-loop figures.

A sequential scan is correct when a query needs a large share of the table.

## 5. Experiment

Two million rows, 200 clinics, one week of one clinic's appointments (200 rows).

```sql
CREATE TABLE appointments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinic_id int NOT NULL,
  doctor_id int NOT NULL,
  starts_at timestamptz NOT NULL,
  status text NOT NULL,
  note text NOT NULL);
INSERT INTO appointments (clinic_id, doctor_id, starts_at, status, note)
SELECT g % 200, g % 1000,
       timestamptz '2027-01-01Z' + (g % 525600) * interval '1 min',
       CASE WHEN g % 100 = 0 THEN 'pending' ELSE 'booked' END,
       repeat('x', 60)
FROM generate_series(1, 2000000) g;
VACUUM ANALYZE appointments;
```

```sql
SELECT id, starts_at FROM appointments
WHERE clinic_id = 42 AND starts_at >= '2027-03-01Z' AND starts_at < '2027-03-08Z'
ORDER BY starts_at;
```

**Measured** (PostgreSQL 16, parallelism and JIT off, one sandbox run):

| Index | Plan | Buffers | Time |
|---|---|---|---|
| none | Seq scan, 1,999,800 rows discarded | ~30,800 | 120 ms |
| `(starts_at, clinic_id)` | Bitmap scan | 275 | 0.99 ms |
| `(clinic_id, starts_at)` | Bitmap scan | 204 | 0.34 ms |
| `(clinic_id, starts_at) INCLUDE (id)` | Index only, 0 heap fetches | 5 | 0.07 ms |

Cache state differs between runs, so compare buffers before milliseconds.

### 5.1 Column order

Put **equality** columns first, then the range or sort column. With `starts_at` first, the index must walk every clinic's entries in that week (75 index pages against 4).

### 5.2 Covering indexes

The query is answered from the index alone. In PostgreSQL this depends on the visibility map: on a heavily updated table, heap fetches rise until vacuum catches up.

### 5.3 A function on the column

With an index on `starts_at`:

```sql
-- 488 ms: scans the whole index and filters
WHERE date_trunc('day', starts_at, 'UTC') = '2027-03-01Z'
-- 0.69 ms: searches a range
WHERE starts_at >= '2027-03-01Z' AND starts_at < '2027-03-02Z'
```

Rewrite as a range, or create an expression index that matches the query.

### 5.4 Partial indexes

| Object | Size measured |
|---|---|
| Table | 240 MB |
| Covering index | 77 MB |
| Index on `starts_at` | 25 MB |
| Index on `status` | 13 MB |
| Partial: `starts_at WHERE status = 'pending'` (1% of rows) | 272 kB |

A partial index is small and cheap when queries always include its condition. An index on a column with few distinct values often helps little.

### 5.5 The price on writes

Inserting 500,000 rows took **0.35 s** with no indexes and **3.8 s** with four indexes on random values, in this run. Index creation is not free either: on a live table use `CREATE INDEX CONCURRENTLY`, which avoids blocking writes but takes longer, cannot run inside a transaction and can leave an invalid index if it fails.

## 6. Other index types

| Type | Use |
|---|---|
| Hash | Equality only |
| GIN | `jsonb`, arrays, full-text |
| GiST | Ranges, geometry, exclusion constraints |
| BRIN | Very large tables physically ordered by the column |

## 7. Query problems beyond indexes

- **N+1** from ORMs: batch or join.
- **`SELECT *`:** moves unused data and defeats index-only scans.
- **Deep `OFFSET`:** use keyset pagination (Lesson 20).
- **Implicit casts or leading-wildcard `LIKE`:** ordinary B-trees may not apply.
- **Exact `count(*)` on huge sets:** consider estimates or maintained counters.

Find candidates with `pg_stat_statements`, ordered by **total** time: a 5 ms query run a million times outweighs a 2 s nightly report.

## 8. Quantitative example

**Assumption:** the doctor's-day query runs 100 times/s. At 120 ms each, average concurrency is 100 × 0.12 = **12 connections** (Little's law). At 1 ms it is **0.1**. The index frees the pool and CPU, not only one request.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| More indexes | Faster reads | Writes, space, vacuum work |
| Wide covering index | No heap access | Size, more updates touch it |
| Partial index | Small | Only for matching predicates |
| LSM engine | Write ingestion | Compaction and read cost |

## 10. Failure scenarios

**A. Fast in development, slow in production.** Tiny dev data. *Fix:* test with realistic volume and skew.

**B. Plan flips after growth or a bulk load.** Statistics. *Fix:* `ANALYZE`, inspect estimates.

**C. Writes slow down gradually.** Accumulated unused indexes. *Fix:* review usage statistics over a full business cycle, including replicas, before dropping.

**D. Index creation locks the application.** *Fix:* concurrent build, lock timeout.

## 11. Production considerations

- Track slow and frequent queries after each release.
- Watch cache hit ratio with caution; it hides inefficient cached reads.
- One large tenant may need a different plan from small ones.

## 12. Common mistakes

1. One single-column index per column.
2. Judging from `cost`, which is not milliseconds.
3. Adding indexes without removing redundant ones.
4. Caching a query that only needed an index.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Which queries can use `(clinic_id, doctor_id, starts_at)` well? Give three that can and two that cannot.

**Level 2**
2. Reproduce section 5. Add `doctor_id` to the query and design the index before measuring.
3. Create an N+1 from your ORM and fix it.

**Level 3**
4. `pg_stat_statements` shows three expensive queries and writes are already slow. Decide what to change and what to measure.

**Level 4**
5. Write an indexing and query review standard for a team, including how indexes are added and removed safely.

## 14. System design questions

1. Design storage for 50,000 sensor writes per second. Which engine properties matter?
2. One clinic holds 30% of rows. How does that change indexes and plans?

## 15. Interview preparation

**"This query is slow. What do you do?"** Measure, read the plan, compare estimates, check rows discarded, change one thing, verify writes.

**"Why not index everything?"** Write amplification, space, maintenance.

## 16. Key takeaways

- Reduce pages touched.
- Design indexes from real queries.
- Equality first, then range or order.
- Every index is paid on writes.
- Verify with realistic data.

## References

- PostgreSQL, Indexes: https://www.postgresql.org/docs/current/indexes.html
- PostgreSQL, Using EXPLAIN: https://www.postgresql.org/docs/current/using-explain.html
- PostgreSQL, Index-Only Scans: https://www.postgresql.org/docs/current/indexes-index-only-scans.html
- PostgreSQL, pg_stat_statements: https://www.postgresql.org/docs/current/pgstatstatements.html
- O'Neil et al., "The Log-Structured Merge-Tree" (1996): https://doi.org/10.1007/s002360050048
- Markus Winand, *Use The Index, Luke*: https://use-the-index-luke.com/

**Source types:** data structures are established theory; engine behavior is product-specific. Measurements come from one sandbox and will differ on your hardware. Section 8 uses an assumed rate.

**Next:** Lesson 27 — ACID, isolation levels, MVCC and locking.
