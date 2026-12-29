---
layout: default
title: "Lesson 115 — The full design method and how to adapt it"
---
# Lesson 115 — The full design method and how to adapt it

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 114](114_review_11_cost_tenancy.md)

**Phase:** 12 · **Prerequisites:** Lesson 114 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What makes a requirement testable?
2. What does an architecture decision record hold?
3. Why estimate before choosing technology?

<details markdown="1"><summary>Answers</summary>

1. A measurable condition, with the situation in which it applies.
2. Context, decision, alternatives and consequences.
3. Magnitude decides which options are needed at all.
</details>

## 1. Learning objectives

You will be able to:

- take an ambiguous request to a defensible design;
- choose what to do in depth and what to skip;
- adapt the method to risk, time and audience;
- test how fragile a decision is.

## 2. Context and intuition

A method is a checklist for attention, not a ritual. A doctor examines a sprain and chest pain differently, with the same underlying habits.

```mermaid
flowchart TD
  A[1. Frame: problem, users, outcome, out of scope] --> B[2. Constraints and unknowns]
  B --> C[3. Key scenarios and quality targets]
  C --> D[4. Estimate load, data, cost]
  D --> E[5. Simplest design that could work]
  E --> F[6. Data ownership and critical flows]
  F --> G[7. Failures, security, operations]
  G --> H[8. Alternatives and trade-offs]
  H --> I[9. Rollout, validation, revisit triggers]
  G -- finds a gap --> C
  I -- measurements disagree --> B
```

The arrows back matter. **Failure points of the method:** solving a different problem, inventing numbers and forgetting them, drawing boxes without ownership and never saying how you would know you were wrong.

## 3. Technical foundations

| Step | Question | Output |
|---|---|---|
| Frame | what changes for whom? | one paragraph and non-goals |
| Constraints | what cannot change? | list with owners |
| Scenarios | what must be true? | measurable targets |
| Estimate | how big? | ranges and assumptions |
| Design | what is the least we need? | context and container diagrams |
| Flows | who owns each fact? | write and read paths |
| Failure | what breaks, who notices? | failure table and runbook needs |
| Trade-offs | what did we reject? | decision records |
| Rollout | how do we prove and undo? | stages, metrics, triggers |

Related published ideas include quality attribute scenarios, the [C4 model](https://c4model.com/) and [decision records](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions). The nine-step order is my synthesis.

### Adapting it

| Situation | Go deep on | Keep light |
|---|---|---|
| Prototype | framing, what you want to learn | scale, redundancy |
| Payment or health data | invariants, security, audit | novelty |
| Change to a live system | migration, rollback, compatibility | greenfield diagrams |
| 45-minute interview | framing, estimate, one deep area | completeness |
| Incident follow-up | failure path, detection | new features |

Ask two questions to set depth: **how costly is a mistake, and how hard is it to undo?** Reversible, cheap choices need a short note. Irreversible, expensive ones need alternatives, review and a trial.

## 4. Worked example

The request: "Add a waiting list."

- **Frame:** offer a cancelled slot to waiting patients. Non-goal: optimizing schedules.
- **Invariant:** one slot, at most one confirmed appointment.
- **Questions:** order by arrival or priority? How long is an offer held? Which channels, with what consent?
- **Estimate (assumed):** 200,000 appointments a day × 5% cancellations = 10,000 freed slots, about 0.12 per second on average.
- **Design:** a module in the monolith, offers as rows with expiry, the existing outbox and worker, one conditional write to accept.
- **Failures:** two patients accept, message arrives after expiry, worker stopped.
- **Rollout:** five clinics, measure filled slots and complaints.

Nothing here needs a new service.

## 5. Decision sensitivity lab

```js
// Scores 1-5 are judgments, not measurements. The point is to test how fragile the ranking is.
const options = {
  'module + outbox': { delivery: 5, isolation: 2, operate: 5, scale: 3 },
  'separate service': { delivery: 3, isolation: 4, operate: 2, scale: 4 },
  'external vendor': { delivery: 4, isolation: 4, operate: 4, scale: 4 },
};
const weights = {
  'small team     ': { delivery: 4, isolation: 1, operate: 4, scale: 1 },
  'strict isolation': { delivery: 1, isolation: 5, operate: 1, scale: 3 },
};
const rank = (w) => Object.entries(options)
  .map(([n, s]) => [n, Object.keys(w).reduce((t, k) => t + w[k] * s[k], 0)])
  .sort((a, b) => b[1] - a[1]);
for (const [name, w] of Object.entries(weights))
  console.log(name, '->', rank(w).map(([n, v]) => `${n} ${v}`).join(' | '));

// Hard constraint first: patient data may not leave our infrastructure (assumed)
delete options['external vendor'];
console.log('\nafter the constraint:');
for (const [name, w] of Object.entries(weights))
  console.log(name, '->', rank(w).map(([n, v]) => `${n} ${v}`).join(' | '));
```

Output:

```
small team      -> module + outbox 45 | external vendor 40 | separate service 28
strict isolation -> external vendor 40 | separate service 37 | module + outbox 29

after the constraint:
small team      -> module + outbox 45 | separate service 28
strict isolation -> separate service 37 | module + outbox 29
```

Read it: the winner changes with the weights, so the matrix records priorities, it does not discover truth. A hard constraint removed an option before any score mattered. Apply constraints first.

## 6. Failure scenario: the excellent design for the wrong problem

A team builds real-time availability with streaming. Users wanted to stop phoning to ask whether a slot had opened. A daily message would have done. Fix: write the outcome and a cheap experiment before the design.

## 7. Trade-offs, production and common mistakes

| Choice | Gains | Pays |
|---|---|---|
| Long design up front | fewer surprises on hard-to-reverse parts | delay, stale assumptions |
| Build and learn | evidence early | rework, risk if irreversible |

- Give each assumption an owner and a date to check it.
- Revisit triggers belong in the decision record, such as "p95 above 300 ms for a week".
- Mistakes: technology first; precise numbers from nothing; no non-goals; no operator in the design.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write the frame and non-goals for "add online payments".

**Level 2.** Add a criterion to the matrix and find the weight that changes the winner.

**Level 3.** Run all nine steps on the waiting list in two pages.

**Level 4.** Take a vague request from your own work, design it at two depths and justify the difference.

## 9. System design questions

1. The interviewer says "design a notification system". What are your first five questions?
2. Which parts of your design are hardest to undo?
3. What measurement would make you change your recommendation?

## 10. Interview preparation

Say your plan in one sentence, then follow it. Announce assumptions. Pick the riskiest area and go deep. Close with what you skipped.

## 11. Key takeaways

- Frame before drawing.
- Depth follows cost and reversibility.
- Constraints first, scoring second.
- State how you would be proven wrong.

## References

- [C4 model](https://c4model.com/)
- [Documenting architecture decisions (Nygard)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [SEI: Quality Attribute Workshops](https://insights.sei.cmu.edu/library/quality-attribute-workshops-qaws-third-edition/)
- [arc42 template](https://arc42.org/overview)

**Source types:** C4, decision records and quality attribute workshops are published practices; the nine steps and adaptation table are my recommendations; example numbers are assumptions.

**Next:** Lesson 116 — Clarifying, prioritizing, diagramming and handling feedback.
