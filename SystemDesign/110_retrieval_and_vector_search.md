---
layout: default
title: "Lesson 110 — Embeddings, vector stores, chunking, hybrid search, reranking and filtering"
---
# Lesson 110 — Embeddings, vector stores, chunking, hybrid search, reranking and filtering

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 109](109_inference_cost_control.md)

**Phase:** 11 · **Prerequisites:** Lessons 96, 109 · **Study time:** 6 hours

## 0. Retrieval warm-up

1. What does an inverted index map?
2. Why is a search index a derived copy?
3. What belongs in a response cache key?

<details markdown="1"><summary>Answers</summary>

1. Terms to the documents that contain them.
2. The source of truth is elsewhere and the index can be rebuilt.
3. Everything that changes the answer or who may see it.
</details>

## 1. Learning objectives

You will be able to:

- explain embeddings and similarity;
- design ingestion and chunking;
- combine keyword and vector search;
- filter safely with approximate indexes;
- measure retrieval quality.

## 2. Context and intuition

An **embedding** is a list of numbers that places a text near texts with related meaning. Vector search finds neighbors. Keyword search finds words.

A librarian who understands your topic and a catalog that finds the exact code are both useful.

```mermaid
flowchart LR
  subgraph Ingest
    SRC[Documents] --> P[Parse and clean] --> CH[Chunk] --> EM[Embed] --> IDX[(Chunks + vectors + metadata)]
    CH --> IDX
  end
  subgraph Query
    Q[Question + user identity] --> QE[Embed]
    QE --> V[Vector search<br/>with permission filter]
    Q --> K[Keyword search<br/>with permission filter]
    IDX --> V
    IDX --> K
    V --> F[Fuse] --> RR[Rerank] --> TOP[Top passages]
    K --> F
  end
```

**Failure points:** text lost in parsing, chunks that lose context, stale or deleted content still indexed, a missing permission filter and an embedding model change that makes old vectors incomparable.

## 3. Technical foundations

### 3.1 Similarity and indexes

Cosine distance, inner product and Euclidean distance compare vectors; use what the embedding model recommends. Exact search compares against every candidate. **Approximate nearest neighbor** indexes such as HNSW trade some recall for speed.

Size estimate: 1 million chunks × 1,536 dimensions × 4 bytes ≈ 6.1 GB of raw vectors, before indexes, text and replicas. The dimension depends on the model.

Vectors from different embedding models should not be mixed. Store the model version and plan a full re-embed into a new column or index, then switch.

### 3.2 Chunking

Split by structure (headings, paragraphs) before splitting by length. Keep the title and section with each chunk, and the source id, version, tenant and permissions. Overlap can help at boundaries but adds duplicates. There is no correct size: test on your questions.

### 3.3 Hybrid search and reranking

Keyword search catches names and codes; vectors catch paraphrases. **Reciprocal rank fusion** merges lists using positions, so incompatible scores need not be compared. A **reranker** reads the question with each candidate and reorders a short list, at extra latency and cost. It cannot recover a passage that was never retrieved.

### 3.4 Filtering

Permissions must be part of retrieval, not an instruction to the model. With approximate indexes, a filter can be applied after the scan and leave too few results. The [pgvector documentation](https://github.com/pgvector/pgvector) describes this and its options: iterative scans, ordinary or partial indexes and partitioning.

### 3.5 Where to store

Start with PostgreSQL and pgvector if scale and latency allow: one backup, one permission model. A dedicated vector store adds capability and another copy to keep in sync.

## 4. Implementation lab

PostgreSQL 16 with pgvector 0.8.1. Part A uses **hand-written toy vectors**, not a real model, to show mechanics only. Part B uses random vectors.

```js
import pg from 'pg';
const c = new pg.Client({ database: 'postgres' }); await c.connect();
const q = async (sql, p) => (await c.query(sql, p)).rows;
await q('CREATE EXTENSION vector');
console.log('pgvector', (await q("SELECT extversion v FROM pg_extension WHERE extname='vector'"))[0].v);

// Part A: keyword, vector and hybrid search.
// Toy embeddings written by hand: [cancel/money, preparation, location]
await q('CREATE TABLE chunk (id int PRIMARY KEY, body text, e vector(3))');
for (const [id, body, e] of [
  [1, 'Cancellation policy: a fee applies under 24 hours.', '[0.9,0.1,0]'],
  [2, 'If you cannot attend, tell us early to avoid a charge.', '[0.95,0.05,0]'],
  [3, 'Form RX-204 is required before an x-ray.', '[0,0.9,0.1]'],
  [4, 'Fasting is needed before blood tests.', '[0.1,0.95,0]'],
  [5, 'Parking is behind the clinic.', '[0,0,1]'],
]) await q('INSERT INTO chunk VALUES ($1,$2,$3)', [id, body, e]);

const keyword = async (text) => (await q(
  `SELECT id FROM chunk, websearch_to_tsquery('english',$1) t
   WHERE to_tsvector('english', body) @@ t ORDER BY ts_rank_cd(to_tsvector('english', body), t) DESC, id`, [text])).map((r) => r.id);
const vector = async (v) => (await q('SELECT id FROM chunk ORDER BY e <=> $1 LIMIT 3', [v])).map((r) => r.id);
const rrf = (...lists) => {
  const s = new Map();
  for (const l of lists) l.forEach((id, i) => s.set(id, (s.get(id) ?? 0) + 1 / (60 + i + 1)));
  return [...s].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map((x) => x[0]);
};
for (const [label, text, v] of [
  ['paraphrase "cancellation charge"', 'cancellation charge', '[1,0,0]'],
  ['exact code "RX-204"           ', 'RX-204', '[0.3,0.3,0.4]'], // codes often embed poorly
]) {
  const k = await keyword(text), s = await vector(v);
  console.log(label, '| keyword', JSON.stringify(k), '| vector', JSON.stringify(s), '| hybrid', JSON.stringify(rrf(k, s)));
}

// Part B: filtering with an approximate index. Tenant 1 owns 1% of 20,000 rows.
await q('SELECT setseed(0.42)');
await q('CREATE TABLE doc (id serial PRIMARY KEY, tenant int, e vector(16))');
await q(`INSERT INTO doc (tenant, e)
  SELECT CASE WHEN g % 100 = 0 THEN 1 ELSE 2 END,
         ARRAY(SELECT random() - 0.5 + g*0 FROM generate_series(1,16))::vector
  FROM generate_series(1,20000) g`);
await q('CREATE INDEX ON doc USING hnsw (e vector_l2_ops)');
await q('ANALYZE doc');
const probe = '[' + Array(16).fill(0.1).join(',') + ']';
const sql = `SELECT id FROM doc WHERE tenant = 1 ORDER BY e <-> '${probe}' LIMIT 10`;
await q('SET enable_indexscan = off');
const exact = (await q(sql)).map((r) => r.id); // exact: index disabled
await q('SET enable_indexscan = on');
await q('SET enable_seqscan = off'); await q('SET enable_sort = off');
const plan = (await q('EXPLAIN ' + sql)).map((r) => r['QUERY PLAN']).join(' ');
const show = async (label) => {
  const got = (await q(sql)).map((r) => r.id);
  console.log(label, 'returned', got.length, 'of 10 | in exact top 10:', got.filter((i) => exact.includes(i)).length);
};
console.log('\nHNSW index used:', /hnsw|doc_e_idx/.test(plan));
await show('index, filter after      :');
await q('SET hnsw.iterative_scan = strict_order');
await show('with iterative scan      :');
await c.end();
```

Output:

```
pgvector 0.8.1
paraphrase "cancellation charge" | keyword [] | vector [2,1,4] | hybrid [2,1,4]
exact code "RX-204"            | keyword [3] | vector [5,3,1] | hybrid [3,5,1]

HNSW index used: true
index, filter after      : returned 0 of 10 | in exact top 10: 0
with iterative scan      : returned 10 of 10 | in exact top 10: 10
```

Read it:

- "cancellation charge" found nothing by keyword, because the query needs both words and no chunk has both. Vectors found related passages.
- For the code, keyword search put the right chunk first. The toy vector did not, by construction. Fusion recovered it.
- With the filter applied after the HNSW scan, the small tenant got **0 of 10**. This looks like missing data, not an error.
- Iterative scan returned all 10 here. It costs more work and has a scan limit.

The lab forces the index with planner settings so the effect is visible. In production the planner may choose another path; check the plan.

## 5. Failure scenario: the deleted document that still answers

A clinic removes an outdated preparation sheet. The file is gone but its chunks remain, and patients receive old instructions. Fix: deletions and permission changes flow through the outbox, chunks carry the source version, a reconciliation job compares sources with the index, and lag has an alert.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Small chunks | precise matches | lost context |
| Large chunks | context | noise and tokens |
| Vector only | paraphrases | misses codes and names |
| Hybrid + rerank | better ranking | latency, cost, more parts |
| Separate vector store | features, scale | sync and permissions |

## 7. Production considerations and common mistakes

- Build a set of real questions with the passages that should be found. Measure recall@k before changing anything.
- Embeddings derive from content: apply the same access, retention and deletion rules.
- Treat retrieved text as untrusted input (Lesson 111).
- Mistakes: filtering after generation; no version on chunks; judging retrieval by one demo question; tuning prompts when retrieval failed.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Chunk one of your own documents two ways and compare.

**Level 2.** Add a tenant column to Part A and filter both searches.

**Level 3.** Compute recall@10 against exact search while changing `hnsw.ef_search`.

**Level 4.** Design ingestion and re-embedding for 2,000 clinics with no search downtime.

## 9. System design questions

1. One tenant has 80% of chunks, others a few hundred each. How do you index?
2. How fast must a revoked permission take effect, and how?
3. How do you know whether a bad answer came from retrieval or generation?

## 10. Interview preparation

Describe ingestion, then query. Raise permissions, deletion and evaluation before naming a database.

## 11. Key takeaways

- Keyword and vector search fail differently.
- Permissions filter inside retrieval.
- Filtered approximate search can silently return too little.
- Measure recall on real questions.

## References

- [pgvector](https://github.com/pgvector/pgvector)
- [PostgreSQL full-text search](https://www.postgresql.org/docs/current/textsearch.html)
- [HNSW paper](https://arxiv.org/abs/1603.09320)
- [Reciprocal rank fusion (Cormack, Clarke, Buettcher, SIGIR 2009)](https://doi.org/10.1145/1571941.1572114)

**Source types:** HNSW and rank fusion are research results; iterative scans are pgvector-specific (0.8.0 and later); chunking advice is practice to test; the lab vectors are not from a model.

**Next:** Lesson 111 — Agents, tools, evaluation, observability, prompt injection and privacy.
