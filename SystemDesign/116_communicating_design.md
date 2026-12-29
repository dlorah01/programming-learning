---
layout: default
title: "Lesson 116 — Clarifying, prioritizing, diagramming and handling feedback"
---
# Lesson 116 — Clarifying, prioritizing, diagramming and handling feedback

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 115](115_design_method.md)

**Phase:** 12 · **Prerequisites:** Lesson 115 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. What sets the depth of a design?
2. Why apply hard constraints before scoring?
3. What is a non-goal?

<details markdown="1"><summary>Answers</summary>

1. The cost of a mistake and how hard it is to undo.
2. An option that breaks one is not a candidate, whatever its score.
3. Something the design deliberately does not try to achieve.
</details>

## 1. Learning objectives

You will be able to:

- ask questions that change the design;
- prioritize out loud;
- draw diagrams that carry an argument;
- take challenges without collapsing or digging in.

## 2. Context and intuition

Good reasoning that others cannot follow does not influence anything. Guide your listener like a tour: say where you are, why this stop matters and what you are skipping.

## 3. Clarifying

Ask only what would change your design. State what you will assume if nobody knows.

| Weak question | Better question |
|---|---|
| How many users? | How many reminders are due in the busiest hour? |
| Should it be reliable? | What happens if a reminder is lost, late or sent twice? |
| Which database? | Which facts must change together? |
| Any security needs? | Who may see this, and who must never? |

**Why the hour matters (assumed):** 400,000 reminders a day average about 4.6 per second. Sent within one hour, they need about 111 per second. Same daily number, different design.

## 4. Prioritizing

Sort concerns into **must** (violating it makes the design wrong), **should** and **later**. Then spend time on the riskiest must. Say it: "Double booking and tenant isolation come first. Analytics can wait, and here is what would change that."

## 5. Diagramming

One diagram, one question. A common set:

- **Context:** people and external systems.
- **Containers:** deployable parts and data stores.
- **Sequence:** one important flow over time, including failure.

A weak diagram shows boxes and unlabeled lines:

```mermaid
flowchart LR
  A[Frontend] --- B[Backend] --- C[DB]
  B --- D[Queue]
```

A stronger one shows direction, meaning and where it breaks:

```mermaid
sequenceDiagram
  participant API
  participant DB as PostgreSQL
  participant W as Worker
  participant S as SMS provider
  API->>DB: book and write outbox row (one transaction)
  W->>DB: claim due row with a lease
  W->>S: send with our message id
  alt accepted
    W->>DB: mark sent
  else timeout, outcome unknown
    W->>DB: keep as unknown, check status before resending
  end
```

The status check assumes the provider offers one. If it does not, you must choose between a possible duplicate and a possible loss.

**Components:** the API records intent, the worker delivers, the provider is outside your control. **Failure points:** the provider call and the gap between sending and marking.

## 6. Handling feedback

A loop that works in most cases:

1. **Restate** the concern.
2. **Check** what evidence or scenario is behind it.
3. **Answer:** accept, explain, or propose a test.
4. **Record** the decision and what would reopen it.

```text
Reviewer: "This queue table will not scale. Use Kafka."
You:      "You're worried the database becomes the limit for reminders.
           Our assumed peak is about 111 per second. I'd load test the
           table at 3x that. If claim latency or vacuum pressure fails the
           target, or several consumers need replay, I'd move to a log."
```

If the reviewer is right, say so and change the design. That is a strength. If there is no time to settle it, write down the disagreement and who decides.

## 7. Failure scenario: the meeting that decided nothing

Forty minutes go on brokers. Nobody noticed that the design lets a clinic read another's appointments. Fix: send a short document before the meeting, list the decisions needed, put the highest risk first and end with owners.

## 8. Trade-offs, practice notes and common mistakes

| Choice | Gains | Pays |
|---|---|---|
| Many questions first | fewer wrong assumptions | time, looks stuck |
| Assume and continue | momentum | rework if wrong |
| Detailed diagram | precision | nobody reads it |
| Written review first | considered feedback | slower |

**Mistakes:** asking questions and ignoring answers; defending the first idea; hiding uncertainty; arrows with no label; color as the only meaning; presenting options with no recommendation.

**Implementation habit:** keep diagrams as text beside the code, and update them in the same change.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Rewrite five vague questions about a file upload feature.

**Level 2.** Redraw a diagram from your work so it answers one question.

**Level 3.** Record a ten-minute explanation of the reminder flow and list where you were unclear.

**Level 4.** Ask someone to attack your design. Write the four-step response to each challenge.

## 10. System design questions

1. Stakeholders give conflicting priorities. What do you do?
2. A reviewer insists on a technology you think is wrong. How does it end?
3. How do you present a design to a non-engineer in five minutes?

## 11. Interview preparation

Ask a few decisive questions, state assumptions, give an agenda and check in at transitions: "Should I go deeper on delivery or on data?" Treat hints as information.

## 12. Key takeaways

- A question is useful if its answer changes something.
- Priorities are choices you say aloud.
- Label direction, meaning and failure.
- Feedback ends in a decision or a test.

## References

- [C4 model diagrams](https://c4model.com/diagrams)
- [C4 model notation guidance](https://c4model.com/diagrams/notation)
- [Google engineering practices: how to write code review comments](https://google.github.io/eng-practices/review/reviewer/comments.html)
- [Mermaid sequence diagrams](https://mermaid.js.org/syntax/sequenceDiagram.html)

**Source types:** C4 is a published convention; the question, priority and feedback methods are my recommendations; numbers are assumptions.

**Next:** Lesson 117 — Mock interview: senior level.
