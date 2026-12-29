---
layout: default
title: "Lesson 98 — Case study: analytics platform"
---
# Lesson 98 — Case study: analytics platform

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 97](97_case_search_engine.md)

**Phase:** 10 (case study) · **Prerequisites:** Lesson 95 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. Event time or processing time: which does a business report use?
2. What makes replay harmless?
3. Why is columnar storage good for aggregates?

<details markdown="1"><summary>Answers</summary>

1. Usually event time, with a rule for late data.
2. An idempotent sink or deduplication.
3. It reads only the needed columns, compressed, and can skip blocks.
</details>

## 1. Learning objectives

You will be able to:

- design ingestion that survives bursts and duplicates;
- choose raw, rollup and serving layers;
- know which metrics can be re-aggregated;
- isolate tenants' queries;
- control cost and retention.

Design it yourself for 40 minutes first.

## 2. Requirements

Product analytics for many customer organizations: they send events and view dashboards.

**Functional:** ingest events, dashboards by time, filters, unique users, export.

**Non-functional (assumed):** accepted events are not lost; data visible within 2 minutes; dashboard p95 under 2 seconds; 13 months of history.

**Ask:** how exact must counts be? How late can events arrive? Is personal data needed? Can customers write their own queries?

## 3. Estimation (assumptions, not measurements)

- 1 billion events/day ≈ 11,600/s average; assume 50,000/s peak.
- 500 bytes each → 500 GB/day raw, ≈ 25 MB/s at peak.
- Assume 8:1 columnar compression: about 62 GB/day, 25 TB for 13 months, before replication. Measure with real events.

## 4. Design

```mermaid
flowchart LR
  SDK[Client SDKs] --> IN[Ingest API<br/>auth, validate, quota] --> LOG[(Partitioned log)]
  LOG --> PR[Stream processor<br/>dedupe, enrich] --> COL[(Columnar store:<br/>detail)]
  LOG --> RAW[(Object storage:<br/>raw, immutable)]
  COL --> RU[(Rollups)]
  UI[Dashboard] --> QS[Query service<br/>tenant filter, limits] --> RU
  QS --> COL
  RAW -. rebuild .-> PR
  PR --> DLQ[(Rejected events)]
```

**Why.** The log absorbs bursts; raw files allow reprocessing; rollups serve common questions cheaply; the query service is the only path to data. **Failure points:** ingest overload, processor lag, a large tenant's partition, an expensive query and a broken SDK sending bad events.

Acknowledge a request only after the log has durably accepted it. When overloaded, reject with a retryable error and let the SDK buffer with limits.

## 5. Rollups and what can be added

| Measure | Store in rollup | Can combine? |
|---|---|---|
| Count, sum | the value | yes |
| Average | sum and count | yes |
| Minimum, maximum | the value | yes |
| Distinct users | a sketch, such as HyperLogLog | yes, approximately |
| Percentiles | a sketch or histogram | yes, approximately |

Exact distinct counts and percentiles cannot be built by adding or averaging earlier results.

## 6. Implementation lab

Synthetic data in DuckDB.

```js
import { DuckDBInstance } from '@duckdb/node-api';
const db = await (await DuckDBInstance.create(':memory:')).connect();
const row = async (sql) => (await db.runAndReadAll(sql)).getRowObjectsJson()[0];

// 2,000,000 events over 30 days; about 1% are delivered twice
await db.run(`CREATE TABLE raw AS
  WITH e AS (SELECT i AS event_id, i % 30 AS day, hash(i) % 2000 AS tenant,
                    (hash(i) % 2000) * 1000 + (hash(i + 1) % 100) AS user_id, (hash(i + 2) % 200)::INT AS ms
             FROM range(2000000) t(i))
  SELECT * FROM e UNION ALL SELECT * FROM e WHERE event_id % 100 = 0`);
await db.run(`CREATE TABLE events AS SELECT DISTINCT * FROM raw`);
console.log('raw vs deduplicated :', (await row('SELECT count(*) n FROM raw')).n, 'vs', (await row('SELECT count(*) n FROM events')).n);

await db.run(`CREATE TABLE daily AS SELECT tenant, day, count(*) AS events, sum(ms) AS ms_sum,
  count(DISTINCT user_id) AS users FROM events GROUP BY tenant, day`);
console.log('rollup rows         :', (await row('SELECT count(*) n FROM daily')).n);
console.log('events from rollup  :', (await row('SELECT sum(events) n FROM daily')).n);
console.log('avg ms from rollup  :', (await row('SELECT round(sum(ms_sum) / sum(events), 2) a FROM daily')).a,
  '| exact:', (await row('SELECT round(avg(ms), 2) a FROM events')).a);
console.log('month users, summing daily distincts:', (await row('SELECT sum(users) n FROM daily WHERE tenant = 7')).n);
console.log('month users, exact                  :', (await row('SELECT count(DISTINCT user_id) n FROM events WHERE tenant = 7')).n);
const u = await row('SELECT count(DISTINCT user_id) exact, approx_count_distinct(user_id) approx FROM events');
console.log('all users exact / approximate       :', u.exact, '/', u.approx);
```

Output:

```
raw vs deduplicated : 2020000 vs 2000000
rollup rows         : 60000
events from rollup  : 2000000
avg ms from rollup  : 99.51 | exact: 99.51
month users, summing daily distincts: 834
month users, exact                  : 100
all users exact / approximate       : 199994 / 195664
```

Read it:

- Deduplication by identical rows removed redeliveries. A real system deduplicates by event id within a window, because it cannot remember everything.
- Counts and averages survived the rollup exactly.
- **Summing daily unique users gave 834 instead of 100**, because people return.
- The approximate count was about 2% off in this run. State the error to users.

## 7. Failure scenario: the launch spike

One customer's release sends events in a loop. Lag grows for everyone. Response: quotas per tenant at ingest, partition and processing limits so one tenant cannot take all capacity, sample or park the excess by an agreed rule, and tell the customer. Retention of the log must exceed your worst recovery time.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Pre-aggregate | fast, cheap queries | only planned questions |
| Keep detail | flexibility | scan cost and storage |
| Approximate sketches | small, mergeable | error |
| Shared tables with tenant key | efficient | noisy neighbors, careful isolation |
| Table per tenant | isolation | many objects to manage |

## 9. Production considerations and common mistakes

- Data quality: schema versions, rejected counts, reconciliation of accepted against stored.
- Show data freshness on every dashboard.
- Honor deletion requests in raw, detail and rollups.
- Set query time, memory and scan limits.
- Mistakes: analytics on the OLTP database; client timestamps trusted blindly; unbounded custom dimensions; personal data collected "just in case".

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Recalculate storage for 90 days of detail and 13 months of rollups.

**Level 2.** Add hourly rollups and build the daily ones from them.

**Level 3.** Handle an event three days late: which tables change and how?

**Level 4.** Design the multi-tenant query service, including limits, isolation, billing and export.

## 11. System design questions

1. A customer says your count differs from theirs. How do you investigate?
2. What would make you drop exactness?
3. How do you change the definition of "active user" for past data?

## 12. Interview preparation

State volume and freshness first. Draw ingest, store and query. Then explain duplicates, late data, rollups and tenant isolation.

## 13. Key takeaways

- Buffer, keep raw, derive the rest.
- Not every metric adds up.
- Tenants share capacity, so set limits.
- Freshness and error are part of the answer.

## References

- [Apache Kafka documentation](https://kafka.apache.org/documentation/)
- [ClickHouse documentation](https://clickhouse.com/docs)
- [DuckDB documentation](https://duckdb.org/docs/)
- Flajolet et al., "HyperLogLog", 2007

**Source types:** volumes, compression ratio and targets are assumptions; products named are examples, not requirements; the rollup rules are mathematics; the lab was run on synthetic data.

**Next:** Lesson 99 — Case study: social news feed.
