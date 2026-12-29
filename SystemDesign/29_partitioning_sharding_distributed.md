---
layout: default
title: "Lesson 29 — Partitioning, sharding and distributed databases"
---
# Lesson 29 — Partitioning, sharding and distributed databases

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 28](28_replication_failover_backup.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lesson 28 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. Do read replicas add write capacity?
<details markdown="1"><summary>Answer</summary>No. Each replays every write (Lesson 28).</details>

{:start="2"}
2. Why does column order matter in a composite index?
<details markdown="1"><summary>Answer</summary>It decides which predicates can narrow the search efficiently (Lesson 26).</details>

{:start="3"}
3. What limits throughput on one contended row?
<details markdown="1"><summary>Answer</summary>How long each transaction holds the lock (Lesson 27).</details>

## Learning objectives

- Distinguish partitioning, sharding and replication.
- Choose a partition key from access patterns.
- Recognize hot spots and resharding costs.
- Say when not to shard.

## 1. Context

When one node cannot hold the data or absorb the writes, the data must be split. The split is one of the hardest decisions to reverse.

## 2. Intuition

A filing room becomes too full. Splitting drawers by year inside the same room is **partitioning**. Opening several rooms in different buildings is **sharding**. Photocopying a room is **replication**.

| | Data on each node | Solves |
|---|---|---|
| Replication | A full copy | Availability, reads |
| Partitioning (one server) | All, in pieces | Maintenance, pruning, retention |
| Sharding | A subset | Write capacity and size |

## 3. Partitioning inside PostgreSQL

```sql
CREATE TABLE events (
  id bigint GENERATED ALWAYS AS IDENTITY,
  clinic_id int NOT NULL,
  at timestamptz NOT NULL,
  PRIMARY KEY (id, at)
) PARTITION BY RANGE (at);
CREATE TABLE events_2027_01 PARTITION OF events FOR VALUES FROM ('2027-01-01Z') TO ('2027-02-01Z');
CREATE TABLE events_2027_02 PARTITION OF events FOR VALUES FROM ('2027-02-01Z') TO ('2027-03-01Z');
CREATE TABLE events_2027_03 PARTITION OF events FOR VALUES FROM ('2027-03-01Z') TO ('2027-04-01Z');
INSERT INTO events (clinic_id, at)
SELECT g % 100, timestamptz '2027-01-01Z' + (g % 89) * interval '1 day' FROM generate_series(1, 90000) g;
ANALYZE events;
\echo == filter on partition key
EXPLAIN (COSTS OFF) SELECT count(*) FROM events WHERE at >= '2027-02-03Z' AND at < '2027-02-10Z';
\echo == filter without partition key
EXPLAIN (COSTS OFF) SELECT count(*) FROM events WHERE clinic_id = 7;
\echo == unique on id alone
CREATE UNIQUE INDEX ON events (id);
\echo == drop a month
DROP TABLE events_2027_01;
SELECT count(*) FROM events;
```

**Verified** on PostgreSQL 16:

- A filter on `at` scanned only `events_2027_02` (**pruning**).
- A filter on `clinic_id` alone scanned **all three** partitions.
- A unique index on `id` alone was **rejected**: it must include the partition key.
- Removing a month was a `DROP TABLE`, far cheaper than a large `DELETE`.

Partitioning is not a general speed-up. It helps when queries or maintenance follow the partition key.

## 4. Sharding

```mermaid
flowchart TB
  App --> R["Router: shard key to shard"]
  R --> S1[(Shard 1: primary + replicas)]
  R --> S2[(Shard 2: primary + replicas)]
  R --> S3[(Shard 3: primary + replicas)]
  R -.-> D[(Directory: key to shard map)]
```

The router and map are now critical components. Each shard needs its own replication and backups.

| Strategy | Gains | Pays |
|---|---|---|
| Range | Efficient range queries | Hot newest range |
| Hash | Even spread of distinct keys | Range queries fan out |
| Directory | Move individual tenants | A lookup service to keep available and correct |
| Geography | Residency and latency | Uneven sizes, cross-region cases |

### 4.1 Choosing the key

A good key has many distinct values, spreads **load** as well as rows, and appears in most requests and transactions. For a multi-tenant SaaS, `clinic_id` is the natural candidate: one clinic's work stays on one shard. It fails for cross-clinic reports and for one very large clinic.

## 5. Rebalancing and skew

```js
import { createHash } from 'node:crypto';
const h = (s) => createHash('sha1').update(s).digest().readUInt32BE(0);
const keys = Array.from({ length: 100_000 }, (_, i) => `clinic-${i}`);

const modulo = (n) => (k) => h(k) % n;
function ring(n, vnodes = 200) {
  const points = [];
  for (let s = 0; s < n; s++) for (let v = 0; v < vnodes; v++) points.push([h(`shard-${s}#${v}`), s]);
  points.sort((a, b) => a[0] - b[0]);
  return (k) => {
    const x = h(k); let lo = 0, hi = points.length;
    while (lo < hi) { const m = (lo + hi) >> 1; points[m][0] < x ? lo = m + 1 : hi = m; }
    return points[lo % points.length][1];
  };
}
for (const [name, make] of [['modulo', modulo], ['consistent', ring]]) {
  const before = make(4), after = make(5);
  const moved = keys.filter((k) => before(k) !== after(k)).length;
  console.log(name, `moved ${(100 * moved / keys.length).toFixed(1)}%`);
}

// Skew: one tenant produces 30% of the traffic.
const load = [0, 0, 0, 0], at = ring(4);
for (let i = 0; i < 100_000; i++) load[at(i % 10 < 3 ? 'clinic-big' : `clinic-${i % 2000}`)]++;
console.log('load per shard', load.map((n) => `${(n / 1000).toFixed(1)}%`).join(' '));
```

**Run:** going from 4 to 5 shards moved **79.9%** of keys with `hash % n` and **19.8%** with consistent hashing. With one clinic producing 30% of traffic, one shard took **49.5%** and the others 16–18%.

Consistent hashing reduces movement; it does **not** split a hot key. Options for a hot tenant: give it a dedicated shard, sub-split its key (and pay fan-out on reads), cache, or queue writes. Many systems instead map keys to many fixed **logical partitions**, then move partitions between nodes.

Moving data live usually means: copy, replicate changes, verify, switch routing, keep a way back.

## 6. What you lose

- **Joins across shards:** done in the application or an engine that ships data.
- **Transactions across shards:** need two-phase commit or a compensating workflow, each with failure states.
- **Global uniqueness:** include the key, or use ids that need no coordination such as UUIDs.
- **Global queries:** scatter-gather, as slow as the slowest shard.
- **Simple operations:** every migration runs N times and can partly fail.

## 7. Distributed databases

Some products partition and replicate for you: extensions or layers such as Citus and Vitess, distributed SQL such as CockroachDB and Spanner, and key-value stores such as DynamoDB. They move work from your code into the database, but the key still matters, cross-partition operations still cost network round trips, and each has its own consistency guarantees. Read them for the product and configuration.

## 8. Quantitative example

**Assumption:** one primary sustains 3,000 write transactions/s for this workload, measured in your load test. Current peak is 400/s, growing 50% a year. Keep a 50% safety margin, so the limit is 1,500/s.

400 × 1.5ⁿ = 1,500 → n = ln(3.75) / ln(1.5) ≈ **3.3 years**.

That is time to measure and prepare, not a reason to shard today. Try first: queries and indexes, a larger machine, caching, replicas for reads, archiving, splitting an unrelated workload out.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Bigger machine | No code change | Ceiling and cost |
| Partitioning | Cheap retention, smaller indexes | Key constraints, planning care |
| Application sharding | Full control | You build routing, moves and tooling |
| Distributed database | Built-in distribution | Cost, latency, new failure model |

## 10. Failure scenarios

**A. Inserts all hit one shard.** Sharded by time. *Fix:* another key, or hash then time.

**B. Slow endpoint after sharding.** It fans out. *Fix:* a derived view keyed for that query.

**C. Half a migration applied.** *Fix:* backward-compatible steps and tracked state per shard.

**D. Data written to the old location during a move.** Stale router. *Fix:* versioned routing that shards enforce.

## 11. Production considerations

- Monitor load and size **per shard** and per large tenant.
- Keep `tenant_id` in keys and queries now; it makes a later split possible.
- Rehearse moving one tenant before you must.

## 12. Common mistakes

1. Sharding before measuring.
2. Choosing a key by row count, not traffic.
3. Assuming hashing removes hot spots.
4. Forgetting reports and admin queries.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify as replication, partitioning or sharding: monthly tables; a standby; EU and US clinics in separate clusters.

**Level 2**
2. Change the script to 100 fixed logical partitions mapped to shards, and count movement when adding a shard.
3. Partition a table by month and automate creating next month's partition.

**Level 3**
4. One clinic chain is 40% of load. Compare three remedies with their risks.

**Level 4**
5. Write an ADR: "we will not shard yet", with the metrics and thresholds that would reopen it.

## 14. System design questions

1. Choose a shard key for a chat application. How do you list a user's conversations?
2. Design a live move of one tenant between shards with no data loss.

## 15. Interview preparation

**"How would you shard this?"** First ask whether to. Then access patterns, key, hot spots, cross-shard operations, rebalancing.

**"What does consistent hashing solve?"** Less key movement when nodes change, not skew from one key.

## 16. Key takeaways

- Split only for a measured reason.
- The key decides which operations stay cheap.
- Skew defeats averages.
- Plan the move before the split.

## References

- PostgreSQL, Table Partitioning: https://www.postgresql.org/docs/current/ddl-partitioning.html
- Karger et al., "Consistent Hashing and Random Trees" (1997): https://doi.org/10.1145/258533.258660
- DeCandia et al., "Dynamo: Amazon's Highly Available Key-value Store" (2007): https://doi.org/10.1145/1294261.1294281
- Corbett et al., "Spanner" (2012): https://research.google/pubs/spanner-googles-globally-distributed-database-2/
- Vitess documentation: https://vitess.io/docs/
- Citus documentation: https://docs.citusdata.com/

**Source types:** partitioning and hashing are established techniques; products differ. Results come from one sandbox and synthetic keys. Section 8 uses assumptions.

**Next:** Lesson 30 — Schema evolution, zero-downtime migrations and pooling.
