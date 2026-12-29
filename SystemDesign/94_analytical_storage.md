---
layout: default
title: "Lesson 94 — OLTP, OLAP, columnar storage, warehouses, lakes and lakehouses"
---
# Lesson 94 — OLTP, OLAP, columnar storage, warehouses, lakes and lakehouses

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 93](93_review_9_distributed_monolith.md)

**Phase:** 10 · **Prerequisites:** Lesson 26 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What does a B-tree index speed up?
2. Why can a long report hurt a busy database?
3. What must a materialized view show its readers?

<details markdown="1"><summary>Answers</summary>

1. Finding a few rows by key or range.
2. It uses CPU, memory and I/O, holds snapshots that delay cleanup, and can block schema changes.
3. How old its data is.
</details>

## 1. Learning objectives

You will be able to:

- tell transactional from analytical work;
- explain why columnar files read less;
- choose between a replica, a warehouse, a lake and a lakehouse;
- model a simple fact table and dimensions;
- state freshness and ownership for analytical data.

## 2. Context and intuition

"Book this slot" touches a few rows and must be correct now. "Revenue by clinic by month for two years" reads millions of rows but few columns, and can be an hour old.

| | OLTP | OLAP |
|---|---|---|
| Work | many small reads and writes | few large scans and aggregates |
| Data | current state | history |
| Layout | usually rows | usually columns |
| Priority | latency, integrity | scan throughput, flexibility |

## 3. Technical foundations

### 3.1 Row versus column

A row store keeps each record together, which suits reading or updating one record. A columnar layout keeps each column's values together, so a query reads only the columns it needs, and similar values compress well. Files also keep minimum and maximum values per block, so blocks that cannot match are skipped. Updating one record is comparatively expensive.

### 3.2 Where analytics lives

| Option | What it is | Fits |
|---|---|---|
| Primary database | run it there | small data, light reports |
| Read replica | a copy, same layout | isolating moderate reports |
| Warehouse | managed analytical database with modeled tables | business reporting |
| Data lake | files in object storage | cheap, varied raw data |
| Lakehouse | lake plus a table format with transactions and schema, such as [Apache Iceberg](https://iceberg.apache.org/) or [Delta Lake](https://delta.io/) | one store for several engines |

The boundaries blur between products. A lake without owners, catalog and quality checks becomes a swamp.

```mermaid
flowchart LR
  APP[Booking app] --> PG[(PostgreSQL OLTP)]
  PG -- changes --> ING[Ingestion]
  ING --> RAW[(Raw, immutable)]
  RAW --> CLEAN[(Cleaned, deduplicated)]
  CLEAN --> MART[(Fact and dimension tables)]
  MART --> BI[Dashboards]
  GOV[Catalog, access, retention] -.- RAW
  GOV -.- MART
```

**Failure points:** ingestion lag, duplicates, a schema change upstream, personal data copied without controls, and two reports defining "revenue" differently.

### 3.3 Modeling

A **fact** table records events at a stated grain, for example one row per appointment. **Dimension** tables describe clinic, doctor and date. State the grain first; mixed grains double-count. Keep history where it matters, such as which plan a clinic had at the time.

## 4. Implementation lab

One million synthetic rows in [DuckDB](https://duckdb.org/docs/), an embedded analytical database, installed from npm as `@duckdb/node-api`.

```js
import { DuckDBInstance } from '@duckdb/node-api';
import { statSync } from 'node:fs';
const db = await (await DuckDBInstance.create(':memory:')).connect();
const rows = async (sql) => (await db.runAndReadAll(sql)).getRowObjectsJson();

await db.run(`CREATE TABLE appointments AS
  SELECT i AS id, 1 + (i % 2000) AS clinic_id,
         DATE '2026-01-01' + CAST(i % 360 AS INTEGER) AS day,
         CASE WHEN i % 10 = 0 THEN 'cancelled' ELSE 'completed' END AS status,
         50000 + (hash(i) % 100) * 1000 AS fee,
         md5(CAST(i AS VARCHAR)) AS note
  FROM range(1000000) t(i)`);
await db.run(`COPY appointments TO 'all.csv' (HEADER)`);
await db.run(`COPY (SELECT * FROM appointments ORDER BY day) TO 'all.parquet' (FORMAT parquet, COMPRESSION zstd)`);
console.log('CSV     :', (statSync('all.csv').size / 1e6).toFixed(1), 'MB');
console.log('Parquet :', (statSync('all.parquet').size / 1e6).toFixed(1), 'MB');

const cols = await rows(`SELECT path_in_schema AS col, sum(total_compressed_size) AS bytes
  FROM parquet_metadata('all.parquet') GROUP BY col ORDER BY sum(total_compressed_size) DESC`);
console.log('\ncompressed bytes per column');
for (const c of cols) console.log(' ', c.col.padEnd(10), (Number(c.bytes) / 1e6).toFixed(2), 'MB');

const g = await rows(`SELECT count(*) AS total, count(*) FILTER (WHERE stats_max_value >= '2026-03-01' AND stats_min_value <= '2026-03-31') AS needed
  FROM parquet_metadata('all.parquet') WHERE path_in_schema = 'day'`);
console.log(`\nrow groups that can hold March 2026: ${g[0].needed} of ${g[0].total}`);
console.log(await rows(`SELECT status, count(*) AS n, sum(fee) AS revenue FROM 'all.parquet'
  WHERE day BETWEEN '2026-03-01' AND '2026-03-31' GROUP BY status ORDER BY status`));
```

Output:

```
CSV     : 71.8 MB
Parquet : 22.5 MB

compressed bytes per column
  note       18.37 MB
  id         2.16 MB
  clinic_id  1.06 MB
  fee        0.88 MB
  day        0.00 MB
  status     0.00 MB

row groups that can hold March 2026: 2 of 9
[
  { status: 'cancelled', n: '8334', revenue: '828341000' },
  { status: 'completed', n: '77784', revenue: '7758767000' }
]
```

Read it:

- Parquet was about a third of the CSV size here. The random-looking `note` column takes most of it: **high-entropy data compresses poorly**.
- Sorted `day` and two-value `status` take almost nothing.
- A March query needs only `day`, `status` and `fee`, and only 2 of 9 row groups can contain March. The `note` column is never read.
- That skipping depends on the sort order. Ratios and sizes depend on your data; measure your own.

## 5. Quantitative check

200,000 appointments/day is 73 million a year. At an assumed 500 bytes each in a row store, that is about 37 GB a year before indexes. PostgreSQL can handle much of that with good indexes and partitioning. Move analytics out when measurements show interference or query times that fail the need, not because a warehouse is fashionable.

## 6. Failure scenario: two revenues

Finance reports one number, the clinic dashboard another. One counts bookings by creation date including refunds; the other by visit date without them. Fix: one named, owned definition in the modeled layer, tests for it, and a visible "data as of" time.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Report on primary | fresh and simple | competes with bookings |
| Replica | isolation, little work | lag, row layout |
| Warehouse | fast analytics | pipeline, cost |
| Lakehouse | open storage, many engines | more parts to operate |

## 8. Production considerations and common mistakes

- Tenant isolation and access rules do not follow the data automatically.
- Plan erasure of personal data in raw and derived layers, including old files and snapshots.
- Scans can be billed by volume; set budgets and limits.
- Mistakes: many tiny files; no grain; copying health notes into analytics; dashboards with no freshness.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Classify ten queries from a system you know as OLTP or OLAP.

**Level 2.** Remove the `ORDER BY day` and compare the row groups needed.

**Level 3.** Design fact and dimension tables for appointments and payments, with grain.

**Level 4.** Write the plan for clinic analytics: option chosen, freshness, access, erasure, cost and the trigger to change.

## 10. System design questions

1. A customer wants SQL access to their data. What do you offer?
2. How would you backfill two years after a definition changes?
3. When is a replica enough?

## 11. Interview preparation

Start with the queries, volume and freshness. Choose the simplest store that meets them and name the trigger for the next step.

## 12. Key takeaways

- Different access patterns want different layouts.
- Columns, compression and block statistics reduce reading.
- Define grain and metrics.
- Copies of data carry the same duties.

## References

- [Apache Parquet documentation](https://parquet.apache.org/docs/)
- [DuckDB documentation](https://duckdb.org/docs/)
- [Apache Iceberg](https://iceberg.apache.org/) and [Delta Lake](https://delta.io/)
- Armbrust et al., "Lakehouse: A New Generation of Open Platforms", CIDR 2021
- Kimball and Ross, *The Data Warehouse Toolkit*, 3rd edition

**Source types:** file behavior was observed with DuckDB and may differ in other engines; lakehouse is an evolving architecture term; modeling advice is established convention; sizes are synthetic or assumed.

**Next:** Lesson 95 — ETL/ELT, batch, streams, Spark and Kafka Streams.
