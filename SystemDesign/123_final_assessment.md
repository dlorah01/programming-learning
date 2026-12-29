---
layout: default
title: "Lesson 123 — Final cumulative assessment"
---
# Lesson 123 — Final cumulative assessment

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 122](122_stakeholders_and_success.md)

**Phase:** 12 · **Covers:** Lessons 1–122 · **Study time:** 12–16 hours over several sittings

## 0. How to take it

This is closed-book until you open an answer. Take one part per sitting. Note your confidence (high, medium, low) before checking: confident wrong answers are your most important review items.

| Part | Content | Time |
|---|---|---|
| A | Rapid recall | 45 min |
| B | Estimation | 45 min |
| C | Interleaved scenarios | 90 min |
| D | Capstone design and defense | 8–10 h |
| E | Oral defense | 45 min |

## 1. Learning objectives

You will be able to:

- recall core ideas across the course;
- combine them in unfamiliar situations;
- produce and defend a complete design;
- plan your own continued practice.

## Part A — Rapid recall

1. What makes a quality requirement testable?
2. What do coupling and cohesion describe?
3. Why can a timeout not tell you what happened?
4. What does an idempotency key protect?
5. Which anomaly can two transactions create by each updating different rows after reading the same condition?
6. What does an outbox make atomic, and what does it not?
7. Why does cache invalidation race with concurrent reads?
8. What is backpressure?
9. What does a consensus majority protect against?
10. Why is ordering per key, not global, usually enough?
11. What is an error budget for?
12. Authentication against object-level authorization?
13. What does expand, migrate, contract allow?
14. When would you extract a service?
15. What must tenant isolation cover besides database rows?
16. Who authorizes a model's tool call?
17. What belongs in an architecture decision record?

<details markdown="1"><summary>Answers</summary>

1. A measurable condition in a stated situation.
2. How much parts depend on each other, and how well the things inside one part belong together.
3. The work may have failed, succeeded or still be running.
4. A retried command from having its effect twice.
5. Write skew.
6. The state change and the record of the message. Not the external delivery, which can repeat.
7. A read can fetch old data, then write it to the cache after the invalidation.
8. Slowing or refusing producers when consumers cannot keep up.
9. Two groups both deciding: any two majorities share a member.
10. Only events about the same entity usually depend on each other.
11. To decide how much risk to take with change.
12. Who you are, against whether you may act on this object.
13. Schema and code to change while old and new versions run together.
14. Clear ownership plus an independent need that justifies the operational cost.
15. Caches, queues, files, search and vector indexes, logs, exports and jobs.
16. Your code, using the authenticated user.
17. Context, decision, alternatives and consequences.
</details>

## Part B — Estimation

1. At 580 requests per second and 0.3 seconds each, how many are in flight?
2. Three required dependencies each offer 99.9% independently. Combined?
3. At 2,000 reads per second, what reaches the database at a 90% hit rate, and at 80%?
4. A pool of 40 connections, 20 ms per query. Upper bound of queries per second?
5. 200,000 records a day of 2,000 bytes each. Raw size per year?
6. Messages arrive at 120 per second, consumers do 100 for 10 minutes, then 150. Backlog and time to drain?

<details markdown="1"><summary>Answers</summary>

1. **174**. Using a percentile as if it were the mean overstates it, so treat this as a cautious bound.
2. About **99.7%**.
3. **200** and **400**. A 10-point drop doubles database load.
4. **2,000**, before any queuing or headroom.
5. **146 GB**, before indexes and copies.
6. **12,000** messages. Arrivals continue, so the net drain is 30 per second: **400 seconds**.
</details>

## Part C — Interleaved scenarios

Answer each with: hypotheses, evidence you would gather, immediate action, lasting fix and trade-off.

1. After a release, some patients get two reminders.
2. Database CPU is normal but requests time out.
3. A replica promotion is followed by missing bookings.
4. One clinic sees another's file name in search suggestions.
5. A provider slows down and the whole API stops responding.
6. The assistant cites a policy that was withdrawn yesterday.

<details markdown="1"><summary>Where to look (not full answers)</summary>

1. Redelivery, deduplication key, lease expiry, two schedulers. See [idempotency](21_idempotency_versioning_contracts.md).
2. Pool exhaustion, locks, a slow dependency holding connections.
3. Replication lag and the durability setting. See [replication and backup](28_replication_failover_backup.md).
4. Index filters and cache keys. See [tenant isolation](106_tenant_isolation.md).
5. Timeouts, concurrency limits, breaker. See [retries and shedding](65_retries_breakers_shedding.md).
6. Ingestion lag and version filter. See [RAG case](112_case_rag_application.md).
</details>

## Part D — Capstone

Design the clinic platform for its next stage (all figures assumed): 8,000 clinics, four times today's appointments, two regions with residency, an enterprise tier, a waiting list and a document assistant. You have 20 engineers and 18 months.

```mermaid
flowchart LR
  F[Frame and constraints] --> E[Estimates] --> A[Architecture and data ownership]
  A --> X[Failure, security, cost] --> M[Migration and strategy] --> C[Communication]
  X -- gap --> A
```

Deliver:

1. requirements, non-goals and SLOs;
2. estimates with assumptions;
3. context, container and two sequence diagrams, with failure points;
4. data ownership, consistency choices and tenant isolation;
5. a threat model and recovery objectives with a restore test;
6. a cost model per tenant;
7. migration stages with exit points;
8. at least five decision records;
9. a one-page executive summary.

No model solution is given. Send it for review.

## Part E — Oral defense

Write `start final defense` and I will challenge your design one question at a time. This does not change the roadmap.

## Rubric

Score 1–4: missing, mentioned, sound, anticipates consequences.

| Area | A 3 looks like |
|---|---|
| Problem and scope | measurable goals and non-goals |
| Quantitative reasoning | assumptions visible, implications drawn |
| Simplicity | each component earns its place |
| Data and consistency | invariants and owners explicit |
| Reliability | partial failure and tested recovery |
| Security and privacy | isolation enforced and verified |
| Cost | unit cost and people included |
| Change | reversible stages, stop criteria |
| Communication | clear recommendation and trade-offs |

As my practice bar: mostly 3s, with no 1 in data, reliability or security. This is feedback, not a certification or a job level.

## Common mistakes

- Reciting patterns without the problem they solve.
- Treating guarantees as end to end when they cover one component.
- Numbers with no consequence for the design.
- No way to find out you were wrong.

## Keeping it alive

- Retry missed items after 3 days, 2 weeks and 2 months.
- Build one capstone slice and break it on purpose.
- Write one decision record for real work each month.
- Recheck vendor behavior and versions: many details in these lessons will age.

## Key takeaways

- Start from the problem and its constraints.
- Say what can fail and how you recover.
- Prefer the simplest design that meets measured needs.
- Judgment grows through decisions you review afterwards.

## References

- [Roadmap](00_roadmap.md) and [learning journal](learning_journal.md)
- [Google SRE books](https://sre.google/books/)
- [PostgreSQL documentation](https://www.postgresql.org/docs/current/)
- Martin Kleppmann and Chris Riccomini, *Designing Data-Intensive Applications*, 2nd edition
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)

**Source types:** this assessment draws on the course; figures are invented; the scoring bar is my recommendation.

**Next:** this is the last lesson. Send your answers, or ask for a review session on any topic.
