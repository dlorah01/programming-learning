---
layout: default
title: "Lesson 96 — Inverted indexes, Elasticsearch and OpenSearch"
---
# Lesson 96 — Inverted indexes, Elasticsearch and OpenSearch

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 95](95_batch_and_stream_pipelines.md)

**Phase:** 10 · **Prerequisites:** Lesson 57 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. Why does a B-tree not help `LIKE '%word%'`?
2. What makes a copy of data safe to rebuild?
3. What goes wrong with a dual write?

<details markdown="1"><summary>Answers</summary>

1. It is ordered by the start of the value, so there is no range to seek.
2. A reliable source of truth and a repeatable process to derive the copy.
3. One write can succeed and the other fail.
</details>

## 1. Learning objectives

You will be able to:

- explain an inverted index, analysis and relevance;
- choose between PostgreSQL search and a search engine;
- design mappings and shards at a basic level;
- keep a search index in sync and rebuild it;
- protect tenant data in search.

## 2. Context and intuition

A book's index maps a word to pages. An **inverted index** maps each term to the documents that contain it, so search does not scan every document.

## 3. Technical foundations

**Analysis** turns text into terms: split, lowercase, remove accents, sometimes stem or add synonyms. The same or a compatible analysis must apply to documents and queries. Spanish and English need different rules.

**Relevance** commonly uses BM25: rarer terms count more, repeating a term helps less and less, and long documents are adjusted.

```mermaid
flowchart LR
  DB[(PostgreSQL<br/>truth)] --> OB[Outbox or change capture] --> Q[Log] --> IX[Indexer]
  IX --> S[(Search index<br/>shards + replicas)]
  U[User] --> API --> S
  API -- recheck permissions, fetch details --> DB
  DB -. full rebuild .-> IX
```

**Why.** The database stays the truth; the index is disposable. **Failure points:** lag, lost or reordered updates, deletes that never arrive, a mapping that cannot change in place, and results leaking across tenants.

### 3.1 Elasticsearch and OpenSearch

Both are distributed search engines built on Apache Lucene. They began from a shared code line and have since diverged, so check features, APIs and licenses for the one you pick. An index is split into **shards**, each with replicas. A query usually asks many shards and merges the results (scatter-gather).

A new document is not visible at once. Elasticsearch [refreshes periodically](https://www.elastic.co/docs/manage-data/data-store/near-real-time-search), by default about every second for indices recently searched; serverless and tuned setups differ.

`text` fields are analyzed for full-text search; `keyword` fields match exactly and support filtering and aggregation. To change how a field is analyzed you usually **reindex** into a new index and switch an alias.

### 3.2 PostgreSQL first?

PostgreSQL has [full-text search](https://www.postgresql.org/docs/current/textsearch.html) and [trigram matching](https://www.postgresql.org/docs/current/pgtrgm.html). For modest data and simple ranking that avoids a second system. Move to a search engine when relevance needs, facets, languages or load require it and you have measured that.

## 4. Implementation lab

A toy index in Node with BM25, then an ordering problem.

```js
const docs = [
  [1, 'Dermatología clínica para niños'], [2, 'Clínica dental y ortodoncia'],
  [3, 'Dermatology and skin clinic'], [4, 'Fisioterapia deportiva'],
  [5, 'Clínica clínica clínica: la mejor clínica'],
];
const analyze = (text, fold) => {
  let t = text.toLowerCase();
  if (fold) t = t.normalize('NFD').replace(/\p{M}/gu, '');
  return t.match(/[\p{L}\p{N}]+/gu) ?? [];
};
function build(fold) {
  const index = new Map(), len = new Map();
  for (const [id, text] of docs) {
    const terms = analyze(text, fold);
    len.set(id, terms.length);
    for (const t of terms) {
      if (!index.has(t)) index.set(t, new Map());
      index.get(t).set(id, (index.get(t).get(id) ?? 0) + 1);
    }
  }
  const avg = [...len.values()].reduce((a, b) => a + b) / len.size;
  return (query) => { // BM25 with k1 = 1.2, b = 0.75
    const score = new Map();
    for (const t of analyze(query, fold)) {
      const posting = index.get(t); if (!posting) continue;
      const idf = Math.log(1 + (docs.length - posting.size + 0.5) / (posting.size + 0.5));
      for (const [id, tf] of posting) {
        const s = idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * len.get(id) / avg));
        score.set(id, (score.get(id) ?? 0) + s);
      }
    }
    return [...score].sort((a, b) => b[1] - a[1]).map(([id, s]) => `${id}:${s.toFixed(2)}`).join(' ') || '(none)';
  };
}
console.log('"clinica", no accent folding :', build(false)('clinica'));
console.log('"clinica", folded            :', build(true)('clinica'));
console.log('"dermatologia clinica"       :', build(true)('dermatologia clinica'));
console.log('"dermatologist"              :', build(true)('dermatologist'));

// Keeping the copy in sync when events arrive out of order
const events = [{ id: 7, v: 1, name: 'Old name' }, { id: 7, v: 3, deleted: true }, { id: 7, v: 2, name: 'New name' }];
for (const versioned of [false, true]) {
  const store = new Map();
  for (const e of events) {
    if (versioned && store.get(e.id)?.v >= e.v) continue;
    if (e.deleted && !versioned) store.delete(e.id); else store.set(e.id, e);
  }
  const d = store.get(7);
  console.log(`\n${versioned ? 'versioned with tombstone' : 'last arrival wins      '} :`, !d || d.deleted ? 'deleted (correct)' : `visible as "${d.name}" (wrong)`);
}
```

Output:

```
"clinica", no accent folding : (none)
"clinica", folded            : 5:0.84 1:0.54 2:0.54
"dermatologia clinica"       : 1:1.93 5:0.84 2:0.54
"dermatologist"              : (none)

last arrival wins       : visible as "New name" (wrong)

versioned with tombstone : deleted (correct)
```

Read it:

- Without accent folding, a user typing `clinica` found nothing.
- Document 5, which repeats the word, ranks first. Saturation limits the reward but does not remove keyword stuffing.
- `dermatologist` found nothing: there is no stemming or synonym.
- Applying events in arrival order brought a deleted record back. Versions plus a **tombstone** fixed it. Engines offer version checks; a removed document's version is not remembered forever, so check the retention behavior.

## 5. Query in an engine (not run)

```json
{
  "query": {
    "bool": {
      "must": { "match": { "name": "dermatologia" } },
      "filter": [{ "term": { "tenantId": "t-42" } }, { "term": { "active": true } }]
    }
  }
}
```

The server adds the `tenantId` filter from the authenticated identity, never from client input. Do not expose the engine to browsers.

## 6. Failure scenario: the ghost patient

A patient record is deleted, but the delete event failed and went to a dead-letter queue nobody watched. The name still appears in search. Fix: alert on the queue, run reconciliation comparing ids and versions, and include search in the erasure procedure, snapshots included.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| PostgreSQL search | one system, consistent | limited relevance and scaling options |
| Search engine | rich text search and facets | sync, operations, eventual consistency |
| More shards | parallelism | merge and overhead cost |
| Frequent refresh | fresher | indexing cost |
| Denormalized documents | fast queries | many updates when shared data changes |

## 8. Production considerations and common mistakes

- Watch indexing lag, rejected documents, query latency and disk space.
- Practice a full rebuild and know how long it takes.
- Build relevance tests from real queries.
- Mistakes: treating the index as the source of truth; deep offset pagination; dynamic mappings from arbitrary input; too many tiny shards; indexing sensitive notes without need.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Predict the terms produced for five Spanish phrases.

**Level 2.** Add simple synonyms (`skin` and `dermatology`) and a relevance test.

**Level 3.** Add Spanish search to a PostgreSQL table with a GIN index and compare results.

**Level 4.** Design zero-downtime reindexing with live writes continuing.

## 10. System design questions

1. A user creates a record and searches at once. What do they see?
2. How do you isolate one very large tenant?
3. How do you know search is correct?

## 11. Interview preparation

Draw the write path and read path. Name the truth, the lag, the rebuild method and the tenant filter.

## 12. Key takeaways

- Terms point to documents.
- Analysis decides what can be found.
- The index is a derived copy.
- Order, deletes and rebuild need design.

## References

- [Elasticsearch near real-time search](https://www.elastic.co/docs/manage-data/data-store/near-real-time-search)
- [OpenSearch documentation](https://docs.opensearch.org/)
- [Apache Lucene](https://lucene.apache.org/)
- [PostgreSQL full-text search](https://www.postgresql.org/docs/current/textsearch.html)
- Robertson and Zaragoza, "The Probabilistic Relevance Framework: BM25 and Beyond", 2009

**Source types:** engine behavior is vendor and version specific; BM25 is an established ranking function; the advice to start with PostgreSQL is judgment; the lab is a toy that was run; the query was not.

**Next:** Lesson 97 — Case study: search engine.
