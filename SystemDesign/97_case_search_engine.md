---
layout: default
title: "Lesson 97 — Case study: search engine"
---
# Lesson 97 — Case study: search engine

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 96](96_search_indexes.md)

**Phase:** 10 (case study) · **Prerequisites:** Lesson 96 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. What does an inverted index map?
2. What is scatter-gather?
3. Why can an older update resurrect a deleted document?

<details markdown="1"><summary>Answers</summary>

1. Terms to the documents containing them.
2. Ask several responders and combine their answers.
3. It arrives after the delete and nothing compares versions.
</details>

## 1. Learning objectives

You will be able to:

- design indexing and query paths separately;
- estimate index size and shard count;
- merge ranked results across shards;
- avoid costly deep pagination;
- rank in stages and measure quality.

Design it yourself for 40 minutes first.

## 2. Requirements

Site search over a large catalog of documents (a product or knowledge search, not a web crawler).

**Functional:** keyword search, filters, facets, autocomplete, highlighting.

**Non-functional (assumed):** 100 million documents; p95 under 200 ms; new documents searchable within a minute; per-user permissions.

**Ask:** which languages? What is a good result? How fresh? Who may see what?

## 3. Estimation (assumptions, not measurements)

- 100 million documents × 2 KB of searchable text = 200 GB of source.
- Assume the index with stored fields is about as large: 200 GB of primary data. Measure with a sample.
- One replica doubles it to 400 GB.
- At an assumed target of 30 GB per shard, start near 7 primary shards. Shard size guidance depends on engine and workload.
- 2,000 queries/s peak × 7 shards = 14,000 shard searches/s.

## 4. Design

```mermaid
flowchart TB
  subgraph Write
    SRC[(Source)] --> LOG[Change log] --> EN[Parse, analyze, enrich] --> S1
  end
  subgraph Index
    S1[(Shard 1 + replica)]
    S2[(Shard 2 + replica)]
    S3[(Shard N + replica)]
  end
  subgraph Read
    U[User] --> API --> CO[Coordinator]
    CO --> S1
    CO --> S2
    CO --> S3
    CO --> RR[Re-rank top few hundred]
    RR --> API
  end
  EN --> S2
  EN --> S3
  API -. permission filter .-> CO
  CL[Query and click logs] --> EV[Offline quality evaluation]
```

**Why.** Writes and reads scale and fail separately. A cheap first stage finds candidates; a costlier second stage orders a few. **Failure points:** a slow shard sets the latency, indexing lag, a bad analyzer release, stale permissions and a hot term or tenant.

### 4.1 Partitioning

Splitting **by document** (each shard indexes its own documents) makes writes simple and queries fan out to all shards. Splitting **by term** reduces fan-out for single terms but makes multi-term queries and hot terms hard. Document partitioning is the common choice. Routing by tenant can avoid fan-out, at the risk of hot shards.

## 5. Implementation lab

A simulation with synthetic data; no search engine was run.

```js
// Synthetic corpus: 100,000 documents, a score made of term frequency x rarity
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const docs = Array.from({ length: 100_000 }, (_, id) => {
  const shard = id % 5;
  // 'implant' is unevenly spread: common on shard 0, rare elsewhere
  return { id, shard, tf: rnd() < (shard === 0 ? 0.2 : 0.002) ? 1 + Math.floor(rnd() * 5) : 0 };
});
const hits = docs.filter((d) => d.tf > 0);
const idf = (df, n) => Math.log(1 + (n - df + 0.5) / (df + 0.5));
const top = (list, k) => [...list].sort((a, b) => b.score - a.score || a.id - b.id).slice(0, k);

function search(k, globalStats) {
  const parts = [0, 1, 2, 3, 4].map((s) => {
    const mine = hits.filter((d) => d.shard === s);
    const w = globalStats ? idf(hits.length, docs.length) : idf(mine.length, docs.length / 5);
    return top(mine.map((d) => ({ ...d, score: w * d.tf / (d.tf + 1.2) })), k);
  });
  return { result: top(parts.flat(), k), sent: parts.flat().length };
}
const byShard = (r) => [0, 1, 2, 3, 4].map((s) => r.filter((d) => d.shard === s).length).join('/');
console.log('matches per shard          :', byShard(hits));
console.log('top 10 with local stats    :', byShard(search(10, false).result), '(per shard)');
console.log('top 10 with global stats   :', byShard(search(10, true).result));
console.log('\ndocuments the coordinator receives');
for (const offset of [0, 100, 1000, 10000]) console.log(`  page at offset ${String(offset).padStart(5)} :`, search(offset + 10, true).sent);

// Cursor paging: ask each shard only for results after the last one seen
const all = top(search(1e6, true).result, 1e6);
const after = all[999];
const next = [0, 1, 2, 3, 4].flatMap((s) => all.filter((d) => d.shard === s &&
  (d.score < after.score || (d.score === after.score && d.id > after.id))).slice(0, 10));
console.log('  cursor after result 1000 :', next.length, '| same page as offset:', JSON.stringify(top(next, 10).map((d) => d.id)) === JSON.stringify(all.slice(1000, 1010).map((d) => d.id)));
```

Output:

```
matches per shard          : 4047/43/41/38/47
top 10 with local stats    : 0/0/2/8/0 (per shard)
top 10 with global stats   : 9/0/0/0/1

documents the coordinator receives
  page at offset     0 : 50
  page at offset   100 : 279
  page at offset  1000 : 1179
  page at offset 10000 : 4216
  cursor after result 1000 : 50 | same page as offset: true
```

Read it:

- Shard 0 holds nearly all matches. With **local** statistics, the word looked rare on the other shards, so their documents outranked shard 0's. Global statistics fixed the order. Real engines compute statistics per shard by default in some setups; uneven data matters.
- Each shard must return `offset + size` candidates. Deep pages cost more on every shard.
- A cursor on `(score, id)` kept the work at 50 candidates and returned the same page. It assumes scores and data do not change between requests; engines offer point-in-time views for that. Elasticsearch [limits `from` plus `size` to 10,000 by default](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/paginate-search-results) and points to `search_after` with a point in time for deeper pages.

## 6. Autocomplete and facets

Autocomplete has a much tighter latency need. Use a separate, small structure of popular queries or prefixes, and filter it by permission: suggestions can leak private titles. Facet counts over many shards can be approximate; say so in the product.

## 7. Failure scenario: one slow shard

A shard on a busy node takes 2 seconds, so every query does. Options: a per-shard deadline with "partial results" shown, choosing the faster replica, moving the shard, or hedging a duplicate request after a delay. Hedging adds load, so cap it.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| More shards | smaller units, parallelism | more fan-out and tail latency |
| More replicas | read capacity, availability | storage and indexing work |
| Re-ranking model | better order | latency, evaluation, explainability |
| Filter permissions at query time | current | query cost |
| Copy permissions into the index | fast | stale access until reindexed |

For permissions, prefer to fail closed and recheck the final results at the source when sensitivity is high.

## 9. Production considerations and common mistakes

- Judge quality with a fixed set of queries and expected results, then with online experiments.
- Track zero-result rate, latency per shard, indexing lag.
- Blue-green reindex: build new, compare, switch an alias, keep the old one for rollback.
- Mistakes: trusting clicks alone; unbounded wildcard queries; no limit on page depth; logging sensitive queries without controls.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Redo the estimate for 1 billion documents.

**Level 2.** Spread the term evenly in the lab and compare local and global ranking.

**Level 3.** Add a deadline with one slow shard and report partial results.

**Level 4.** Design permission-aware search for shared clinic documents, including revocation time.

## 11. System design questions

1. How would you serve users on two continents?
2. How do you roll out a new ranking safely?
3. A tenant has half of all documents. What changes?

## 12. Interview preparation

Separate the write and read paths early. Show the estimate, then go deep on one of ranking, partitioning or freshness.

## 13. Key takeaways

- Partition by document and fan out.
- Statistics and data skew change ranking.
- Deep pagination is expensive.
- Permissions are part of search.

## References

- [Elasticsearch: paginate search results](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/paginate-search-results)
- [OpenSearch documentation](https://docs.opensearch.org/)
- Manning, Raghavan and Schütze, [*Introduction to Information Retrieval*](https://nlp.stanford.edu/IR-book/)
- Dean and Barroso, "The Tail at Scale", 2013

**Source types:** information retrieval concepts are textbook knowledge; engine features are vendor-specific; sizes and targets are assumptions; the lab is a synthetic simulation that was run.

**Next:** Lesson 98 — Case study: analytics platform.
