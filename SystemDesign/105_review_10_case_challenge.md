---
layout: default
title: "Lesson 105 — Review 10: interleaved case challenge"
---
# Lesson 105 — Review 10: interleaved case challenge

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 104](104_case_realtime_collaboration.md)

**Phase:** 10 (review) · **Covers:** Lessons 94–104 · **Study time:** 6 hours, plus the project

## 1. Purpose and objectives

No new theory. Problems are mixed on purpose, so you must first recognize **which** idea applies. After this you should be able to:

- identify the dominant difficulty of an unfamiliar problem;
- transfer a pattern from one domain to another;
- estimate quickly and state assumptions;
- define freshness and correctness for derived data.

## 2. Part A — Rapid recall (30 minutes, closed book)

1. Why can daily unique users not be added into a monthly figure?
2. What does a watermark estimate?
3. Where does "exactly once" in Kafka Streams stop?
4. Why can a search result order change after sharding?
5. When does hybrid fan-out help?

<details markdown="1"><summary>Answers 1–5</summary>

1. The same user appears on several days.
2. That earlier event times are unlikely to still arrive.
3. At Kafka's boundary; external side effects are not covered.
4. Each shard may compute term statistics from its own data.
5. When follower counts are very skewed.
</details>

{:start="6"}
6. What bounds the memory of an image decoder?
7. Why publish video segments before the manifest?
8. Why search neighboring cells?
9. What decides a race between cancel and accept?
10. Two replicas converge. What is still unproven?

<details markdown="1"><summary>Answers 6–10</summary>

{:start="6"}
6. Pixel dimensions and process limits, not the file size.
7. So a player never sees a reference to a missing file.
8. The nearest item can be just across a border.
9. An atomic conditional transition on the current state.
10. That the merged result is meaningful.
</details>

## 3. Part B — Which problem is this? (45 minutes)

For each, name the dominant difficulty, one technique and one failure. Do not design the whole system.

1. A flash sale of 500 vaccination appointments.
2. "Monthly active patients" shown to clinic owners.
3. Lab result PDFs that must be searchable by their permitted staff.
4. A doctor's public announcement followed by 300,000 people.
5. A shared pre-surgery checklist used on tablets with weak Wi-Fi.
6. Nightly recalculation of fees after a pricing bug.

<details markdown="1"><summary>One reading of each</summary>

1. Contention: constraint or conditional update, admission control; failure: users retry and overload checkout.
2. Metric definition and distinct counting: deduplicated detail or mergeable sketch; failure: summing daily figures.
3. Permission-aware derived index; failure: a revoked or deleted document remains visible.
4. Skewed fan-out: pull at read time or a separate queue; failure: backlog delays everyone else.
5. Offline concurrency with meaning: per-item values with version checks and visible conflicts; failure: silent merge or overwrite of a safety item.
6. Rerunnable backfill: new output, verification, swap; failure: repeating notifications or charges.
</details>

## 4. Part C — Estimation sprint (20 minutes)

Assume 2 million events a day, 300 bytes each.

1. Average events per second?
2. Raw storage per day and per year, uncompressed?
3. A job needs 4 seconds each and arrives at 50/s. How many are in progress on average?
4. Four required services at 99.9% each, independent. Availability?

<details markdown="1"><summary>Answers</summary>

1. About 23.
2. 0.6 GB per day; about 219 GB per year.
3. 200 (Little's law).
4. About 99.6%.
</details>

At this size, a single PostgreSQL database may be enough. Saying so is part of the skill.

## 5. Part D — Unseen case (90 minutes)

**Remote waiting room for telehealth.** Patients join a virtual queue for a doctor. Staff can reorder by urgency. Patients see their position and an estimated wait. Video is provided by a vendor. 2,000 clinics; Monday mornings peak.

Deliver, on your own, in this order:

1. Questions you would ask, and assumptions where unanswered.
2. Invariants, for example about one patient and one active consultation.
3. Estimates.
4. Diagram with failure points.
5. State machine.
6. What is strongly consistent and what may be stale.
7. Behavior when the video vendor, the queue or the real-time channel fails.
8. Privacy, audit and retention.
9. What you would **not** build.

**Scoring** (0–2 each, pass at 13 of 18). Send your design for feedback; no model answer is given.

## 6. Review milestone M10 — freshness and correctness

Pick one data flow and complete this.

| Item | Your answer |
|---|---|
| Source of truth and owner | |
| Freshness target and how measured | |
| Definition of correct | |
| Duplicate, late and out-of-order handling | |
| Deletion and permission changes | |
| Reconciliation and its schedule | |
| Rebuild method and duration | |
| What users see when it is stale | |

```mermaid
flowchart LR
  S[(Source of truth)] --> C[Change stream] --> P[Processor] --> D[(Derived store)]
  S -.-> R[Reconciliation] -.-> D
  R --> A[Alert with owner]
```

## 7. Phase 10 project (P10)

Stream application changes into an analytics store and a search index.

1. Small booking database with an outbox.
2. A consumer that fills an analytics table (DuckDB is enough) and a search index (PostgreSQL full-text is enough).
3. Versioned upserts and delete tombstones.
4. Tests: duplicate, out of order, consumer down for an hour, full rebuild.
5. A freshness measure and a reconciliation job.

**Evidence to send:** repository, test output, lag under load, reconciliation result and rebuild time.

## 8. Common weaknesses to check

- Reaching for a known design before naming the difficulty.
- No statement of staleness.
- A rebuild that repeats side effects.
- Scale machinery for small numbers.
- Permissions forgotten in derived copies.

## 9. Interview preparation

In the first five minutes, state the dominant difficulty and why. Spend your depth there and name what you are leaving shallow.

## 10. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Redo Part B with your own reasons |
| In 1 week | Part A, misses only |
| In 3 weeks | Redo Part D from memory and compare |
| In 2 months | Invent two new scenarios and solve them |

## 11. Key takeaways

- Recognize the problem before the pattern.
- Derived data needs an owner, a freshness target and a rebuild.
- Small numbers justify small designs.

## 12. Further reading

- Kleppmann, *Designing Data-Intensive Applications* (O'Reilly)
- [Google SRE Workbook: Data processing pipelines](https://sre.google/workbook/data-processing/)

**Source types:** scenarios and numbers are invented for practice; readings in Part B are judgment and other answers can be right.

**Next:** Lesson 106 — Tenant isolation, routing, authorization and noisy neighbors.
