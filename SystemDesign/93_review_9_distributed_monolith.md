---
layout: default
title: "Lesson 93 — Review 9: redesign a distributed monolith"
---
# Lesson 93 — Review 9: redesign a distributed monolith

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 92](92_case_ecommerce.md)

**Phase:** 9 (review) · **Covers:** Lessons 84–92 · **Study time:** 5–6 hours, plus the project

## 1. Purpose and objectives

No new theory. You will recall the phase, diagnose a flawed design, simplify it and plan the way there. After this you should be able to:

- show evidence that services are coupled;
- choose what to merge and what to keep apart;
- plan reversible steps that include data;
- defend a simpler design.

## 2. Part A — Rapid recall (30 minutes, closed book)

1. What is the independent deployment test?
2. Who may write a piece of data?
3. Why pass a deadline and not a new timeout at each hop?
4. Name a change that keeps types and still breaks consumers.
5. What does an anti-corruption layer protect?

<details markdown="1"><summary>Answers 1–5</summary>

1. Whether one team can release today without releasing anything else or breaking others.
2. Its one owner.
3. So nobody keeps working after the caller has given up.
4. A change of unit or meaning.
5. The new model from the concepts of another model.
</details>

{:start="6"}
6. What is hard about the Strangler Fig pattern?
7. What must you show with a materialized view?
8. Why can a cell design still fail as a whole?
9. Where does the no-overlap rule for bookings belong?
10. What is the difference between failed and unknown for a payment?
11. *(Phase 8)* Why did a canary not contain a migration lock?
12. *(Phase 5)* What does an outbox guarantee, and what does it not?

<details markdown="1"><summary>Answers 6–12</summary>

{:start="6"}
6. Data: ownership, synchronization and rollback.
7. Its age.
8. Something shared by all cells.
9. In the database that owns bookings, as a constraint.
10. Failed is known; unknown must be resolved before acting.
11. The database is shared by both versions.
12. The change and the intent to publish commit together; delivery can still repeat.
</details>

## 3. Part B — The flawed design (90 minutes)

A clinic product with **five engineers**:

```mermaid
flowchart LR
  G[Gateway<br/>holds discount rules] --> AP[Appointment service]
  AP --> PA[Patient service]
  AP --> DO[Doctor service]
  AP --> CA[Calendar service]
  AP --> BI[Billing service]
  BI --> NO[Notification service]
  AP --> DB[(One shared database)]
  PA --> DB
  DO --> DB
  CA --> DB
  BI --> DB
  NO --> DB
```

Observed facts:

- Most releases deploy four or more services together.
- Booking calls six services in turn: appointment, patient, doctor, calendar, billing, notification.
- Double bookings happen weekly. Calendar checks, then appointment inserts.
- An SMS outage made booking fail.
- Nobody knows which service may change `appointments.status`.
- A trace stops at the gateway.

**Your tasks, before opening anything:** list the problems with evidence, rank them by harm, propose a target design, and give the first three steps with rollback.

```js
// Assumed: every service is 99.9% available and each hop costs 25 ms. Independence is assumed.
const show = (name, hops) => console.log(name.padEnd(26),
  `availability ${(0.999 ** hops * 100).toFixed(2)}%`, `| added latency ${(hops - 1) * 25} ms`,
  `| ${Math.round((1 - 0.999 ** hops) * 43200)} min/30d`);
show('current chain (6 services)', 6);
show('after merge (2 in path)', 2);
show('one deployable', 1);
```

```
current chain (6 services) availability 99.40% | added latency 125 ms | 259 min/30d
after merge (2 in path)    availability 99.80% | added latency 25 ms | 86 min/30d
one deployable             availability 99.90% | added latency 0 ms | 43 min/30d
```

The arithmetic is a model: with a shared database, failures are not independent.

<details markdown="1"><summary>One reasonable answer</summary>

**By harm:** double bookings; booking depends on SMS; no data ownership; joint releases; blind tracing; business rules at the gateway.

```mermaid
flowchart LR
  G[Gateway: auth, limits] --> M
  subgraph M[Modular monolith]
    S[Scheduling: appointments, calendar, doctors]
    P[Patients]
    B[Billing]
  end
  M --> D[(PostgreSQL<br/>schema per module, constraint, outbox)]
  D --> R[Relay] --> Q[Queue] --> N[Notification worker]
```

Order of work:

1. **Stop the harm:** add the exclusion constraint (clean existing overlaps first).
2. **Decouple SMS** through the outbox and a queue.
3. **See:** propagate trace context.
4. **Assign owners** and remove cross-writes.
5. **Merge** appointment, calendar and doctor behind a facade, traffic moved gradually.
6. Move discount rules from the gateway to billing.

Notifications stay separate because they fail and scale differently. Billing could reasonably be separate later, with evidence. Other answers are valid if they give evidence and a way back.
</details>

## 4. Review milestone M9 — argue both sides

Take a real system you know. Write one page **for** splitting it and one page **against**. Each needs: the problem, a measure, data ownership, operational cost, the cheaper alternative and what evidence would change your conclusion.

**Scoring** (0–2 each, pass at 9 of 12): evidence, data, failure behavior, cost, reversibility, honesty about uncertainty.

## 5. Phase 9 project (P9)

Extract one service from a monolith with the Strangler Fig pattern and **measure the added cost**.

1. Build a small modular monolith with bookings and notifications.
2. Record a baseline: p95, error rate, deploy time, monthly cost estimate.
3. Introduce a facade and a contract.
4. Extract notifications; switch by clinic with a flag.
5. Test: broker down, duplicate event, rollback mid-switch.
6. Delete the old path.
7. Measure again and report what got worse.

**Evidence to send:** repository, contract tests, before-and-after numbers, rollback record.

## 6. Common weaknesses to check

- A target diagram with no steps.
- Merging or splitting without naming the data moves.
- Adding a mesh to fix a boundary problem.
- No way back after the switch.
- Ignoring existing bad data.

## 7. Interview preparation

Start from the pain and the evidence, not the diagram. Show that you can recommend fewer services. State what you would measure after each step.

## 8. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Missed recall questions |
| In 1 week | Redraw the target design from memory |
| In 3 weeks | Explain the booking invariant and payment unknown state aloud |
| In 2 months | Repeat Part B with a team of 60 and compare |

## 9. Key takeaways

- Coupling shows in releases, calls and data.
- Fix harm before structure.
- Fewer services can be the better design.
- Every step needs a way back.

## 10. Further reading

- [Martin Fowler: Monolith First](https://martinfowler.com/bliki/MonolithFirst.html)
- [Martin Fowler: Strangler Fig Application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- Sam Newman, *Building Microservices*, 2nd edition (O'Reilly, 2021)

**Source types:** the scenario is fictional; availability and latency numbers are assumptions; the recommendation is judgment.

**Next:** Lesson 94 — OLTP, OLAP, columnar storage, warehouses, lakes and lakehouses.
