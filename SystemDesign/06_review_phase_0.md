---
layout: default
title: "Lesson 6 — Review 0 and Design Challenge"
---
# Lesson 6 — Review 0 and Design Challenge

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 5](05_design_method_v1.md)

**Phase 0 · Prerequisites:** Lessons 1–5 · **Study time:** about 3 hours

## 1. Purpose and objectives

This lesson introduces almost nothing new. It makes you **retrieve** and **combine** what you studied, which builds retention better than rereading.

By the end you should be able to:

1. Recall the Phase 0 tools without notes.
2. Critique a flawed design with reasons tied to requirements.
3. Diagnose a failure from symptoms.
4. Design an unfamiliar system end to end in 45 minutes.

## 2. How to run this review

- Close the other lessons and the journal.
- Write answers before opening any solution.
- Mark each answer: **solid**, **shaky** or **missed**.
- Reread only the sections behind shaky and missed answers.

```mermaid
flowchart LR
  R[Retrieve] --> C[Check] --> G[Find gaps] --> S[Restudy gaps only] --> L[Retry after some days]
  L --> R
```

## 3. Part A — Rapid recall (10 minutes)

1. Difference between architecture and implementation?
2. Name the four kinds of design input.
3. Availability versus reliability?
4. The six parts of a scenario?
5. SLI, SLO, SLA?
6. Little's Law?
7. Three questions for every box?
8. When is an ADR worth writing?
9. Seven stages of the design method?
10. Why is a timeout not a failure result?

<details markdown="1">
<summary>Answers</summary>

1. Architecture: structures and costly decisions that determine qualities. Implementation: the code that realizes them.
2. Functional requirements, quality attributes, constraints, assumptions.
3. Usable when needed, versus keeps doing the correct thing.
4. Source, stimulus, environment, artifact, response, response measure.
5. Measured indicator; internal target; promise with consequences.
6. In-flight work = arrival rate × mean time in the system.
7. Load, state, failure.
8. Costly to reverse, wide impact, real trade-off, or likely to be questioned.
9. Frame, drivers, estimate, model, design, stress, decide.
10. The operation may have succeeded; the caller does not know.
</details>

## 4. Part B — Teach it back (10 minutes)

Explain each aloud in under two minutes to an imaginary junior engineer, with an example that is **not** from these lessons.

1. Why more infrastructure can make a system less reliable.
2. Why "fast and scalable" is not a requirement.
3. Why two app instances break an in-memory lock.

A good explanation has a mechanism, an example and a limit.

## 5. Part C — Estimation drill (20 minutes)

5,000 devices each send a 200-byte reading every 10 seconds. Keep data 90 days with 3 copies and at most 70% disk use. Handling takes 40 ms on average. The ingestion SLO is 99.5% over 30 days.

Compute:

1. Requests per second.
2. Logical data per day and over 90 days (ignore index overhead at first).
3. Provisioned storage.
4. Requests in flight, then again if mean time becomes 2 s.
5. Allowed failed requests in 30 days.
6. What happens if all devices send at the same second of each 10-second window?

<details markdown="1">
<summary>Answers</summary>

1. 500/s average.
2. 100 KB/s, 8.64 GB/day, about 778 GB.
3. 778 × 3 / 0.7 ≈ 3.3 TB.
4. 20; then 1,000.
5. 1.296 billion requests × 0.005 ≈ 6.5 million.
6. Bursts of 5,000 arrive at once. The average hides it. Add random offsets (jitter) on devices.

Note: 200 bytes is a payload; rows and indexes will be larger, so measure.
</details>

## 6. Part D — Review a flawed design (25 minutes)

A colleague proposes this for an internal leave-request tool: 400 employees, 2 developers.

```mermaid
flowchart LR
  U[Employee] --> G[API gateway]
  G --> A[Auth service]
  G --> L[Leave service]
  G --> N[Notification service]
  L --> K[[Kafka cluster]]
  K --> N
  L --> DB[(Shared database)]
  A --> DB
  N --> DB
  L --> R[(Redis: leave balances)]
```

Their notes: "Highly available and scalable. Balances are read from Redis and written back hourly. Availability 100%."

Write:

1. Five problems, each tied to a requirement or cost.
2. The most dangerous one, and why.
3. Five questions to ask before redesigning.
4. A simpler design as a diagram, with one ADR.
5. One thing from the proposal you would keep, and under which conditions.

<details markdown="1">
<summary>Discussion points (open after writing)</summary>

- Balances written back hourly can be lost if Redis fails, and two requests may overspend a balance. This is a correctness risk and the most serious.
- A shared database couples the services, so they are not independent despite the network between them.
- A Kafka cluster is a large operational load for 2 developers and tiny traffic.
- "100%" is not achievable or testable.
- No stated load, consistency need or recovery objective justifies the structure.
- Keeping notification out of the request path is sensible; an outbox table and worker would do it.
- Central authentication may be sensible if the company already provides identity. Reuse it instead of building a service.
</details>

## 7. Part E — Debug (20 minutes)

After a release, a SaaS shows these symptoms:

- p95 latency rose from 200 ms to 4 s; CPU is **low**.
- Database connections are at the pool limit.
- The release added a call to a currency-rate service **inside** an open database transaction.

1. Explain the mechanism, using Little's Law.
2. Why is CPU low?
3. Would adding app instances help? What could it make worse?
4. Give an immediate mitigation and a lasting fix.
5. Which metric and alert would have caught it early?

<details markdown="1">
<summary>Discussion</summary>

Each transaction now holds a connection while waiting on the network, so time holding the resource grows and more connections are in use at the same arrival rate. Requests then queue for connections. Waiting uses little CPU. More instances add more connections and can exhaust the database. Roll back or disable the call; then fetch the rate before the transaction, with a timeout and a defined fallback or cached value, subject to how fresh the rate must be. Watch pool wait time, transaction duration and dependency latency.
</details>

## 8. Part F — Design challenge (45 minutes, timed)

> "Teachers should be able to run live polls in class. Students answer on their phones and the results show on the screen."

**Step 1:** write your clarifying questions first (5 minutes). Then open the answers.

<details markdown="1">
<summary>Stakeholder answers</summary>

- 200 classes may run at once at peak, up to 300 students each.
- Most answers arrive within 20 seconds of a question opening.
- Results should update within about 2 seconds.
- One vote per student per question; changing it is allowed until the question closes.
- Losing a counted vote is unacceptable for graded polls.
- Students are on school Wi-Fi, which can be poor.
- 3 developers; AWS; TypeScript; launch in 3 months.
</details>

**Step 2:** apply the seven stages. Your submission needs:

- [ ] Non-goals
- [ ] Three to five quality scenarios
- [ ] Estimate: votes per second, concurrent connections, outgoing result updates
- [ ] Data model and invariants
- [ ] Container diagram and one sequence diagram
- [ ] Behavior on lost response, reconnect and server restart
- [ ] Two alternatives for delivering results, with trade-offs
- [ ] Two ADRs
- [ ] What changes at 10×

Things from later phases, such as WebSockets, may be unfamiliar. State what you assume they do; that is part of the exercise.

**Step 3:** score yourself with the [Lesson 5 rubric](05_design_method_v1.md#5-self-review-rubric), then send the design for review. I will assess the reasoning, not only the final diagram.

## 9. Phase 0 milestone and project

| Item | Evidence | Status |
|---|---|---|
| M0: vague request → measurable requirements and first estimate | Part F, steps 1–2 | Awaiting your submission |
| P0: design brief, two ADRs, context diagram for a SaaS you know | Your documents | Awaiting your submission |

## 10. Common weaknesses to check in your work

1. Numbers without units or assumptions.
2. Qualities without conditions.
3. Only the success path drawn.
4. A technology named before the problem.
5. No alternative, or an alternative that was never a serious option.
6. Invariants stated but not enforced anywhere.

## 11. Interview preparation

Record yourself answering one of these in five minutes, then listen back.

1. "How do you start designing a system you have never seen?"
2. "Tell me when the simplest solution was the right one."
3. "How do you know your design meets its requirements?"

Check: did you state assumptions, give a number, name a trade-off and say what would change your mind?

## 12. Spaced review plan

| When | Do |
|---|---|
| Tomorrow | Redo shaky items from Part A |
| In 1 week | Redo Part C with your own numbers |
| In 1 month | Redo Part F from a blank page and compare |

## 13. Key takeaways

- Retrieval shows what you actually know.
- Correctness risks outrank elegance.
- Averages hide bursts; waiting hides behind low CPU.
- Judgment means tying each choice to a requirement and a cost.

## 14. Further reading

Use the references in Lessons 1–5. Phase 1 starts below the application: processes, threads and the event loop.

---

**Next:** Lesson 7 — Processes, threads, the event loop, concurrency and parallelism.
