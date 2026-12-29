---
layout: default
title: "Lesson 63 — Review 6: lost and duplicated messages"
---
# Lesson 63 — Review 6: lost and duplicated messages

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 62](62_case_study_webhook_platform.md)

**Phase:** 6 — Messaging and event-driven systems (review) · **Prerequisites:** Lessons 54–62 · **Study time:** 7 hours plus the project

---

## 1. Purpose and objectives

No new theory. You will take an asynchronous flow, find every place it can lose or repeat work, and say what proves it.

## 2. Part A — Rapid recall (20 minutes, closed book)

1. Why is "commit, then publish" unsafe?
<details markdown="1"><summary>Answer</summary>A crash between them loses the message (Lesson 57).</details>

{:start="2"}
2. Queue against log: what happens after consumption?
<details markdown="1"><summary>Answer</summary>A queue removes the message; a log retains it and each group keeps a position (Lessons 54 and 55).</details>

{:start="3"}
3. Name three failure classes and their responses.
<details markdown="1"><summary>Answer</summary>Transient: retry with backoff. Permanent: dead-letter. Dependency down: pause (Lesson 56).</details>

{:start="4"}
4. What is the pivot of a saga?
<details markdown="1"><summary>Answer</summary>The step after which it must finish rather than compensate (Lesson 58).</details>

{:start="5"}
5. What protects rules in an event-sourced system?
<details markdown="1"><summary>Answer</summary>Expected-version appends within one stream (Lesson 59).</details>

{:start="6"}
6. Why did login codes expire behind a campaign?
<details markdown="1"><summary>Answer</summary>They shared a FIFO queue and provider capacity (Lesson 60).</details>

{:start="7"}
7. Does a job fence undo an effect?
<details markdown="1"><summary>Answer</summary>No; it only rejects the late state change (Lesson 61).</details>

{:start="8"}
8. What must a webhook receiver verify?
<details markdown="1"><summary>Answer</summary>Signature over raw bytes, timestamp, and whether the ID was already handled (Lesson 62).</details>

## 3. Part B — Lab: crash it everywhere (90 minutes)

```js
// booking -> publish -> broker -> consumer -> send SMS -> ack. One crash is injected at every possible point.
function run(design, crashAt) {
  const s = { booked: false, outbox: false, published: false, queue: 0, sent: 0, inbox: false };
  let step = 0;
  const point = () => { if (step++ === crashAt) throw new Error('crash'); };

  const produce = () => {
    if (design.outbox) { if (!s.booked) { s.booked = true; s.outbox = true; } point(); }   // one transaction
    else { if (!s.booked) { s.booked = true; point(); } else return; }                     // a retried request sees "already booked"
    if (design.outbox && !s.outbox) return;
    s.queue++; point();                                            // publish, broker confirms
    if (design.outbox) { s.outbox = false; point(); }              // mark as published
  };
  const consume = () => {
    while (s.queue > 0) {
      if (design.ackFirst) { s.queue--; point(); }
      if (design.inbox && s.inbox) { s.queue -= design.ackFirst ? 0 : 1; continue; }
      if (design.markFirst) { s.inbox = true; point(); }
      s.sent++; point();                                           // provider call
      if (design.inbox && !design.markFirst) { s.inbox = true; point(); }
      if (!design.ackFirst) { s.queue--; point(); }
    }
  };
  for (const stage of [produce, consume]) {
    try { stage(); } catch { try { stage(); } catch { /* only one crash is injected */ } }   // restart
  }
  return { sent: s.sent, points: step };
}

const designs = {
  A: { outbox: false, ackFirst: false },
  B: { outbox: true, ackFirst: true },
  C: { outbox: true, ackFirst: false },
  D: { outbox: true, ackFirst: false, inbox: true },
  E: { outbox: true, ackFirst: false, inbox: true, markFirst: true },
};
for (const [name, d] of Object.entries(designs)) {
  const total = run(d, -1).points;
  let lost = 0, dup = 0;
  for (let p = 0; p < total; p++) { const { sent } = run(d, p); if (sent === 0) lost++; if (sent > 1) dup++; }
  console.log(`design ${name}: ${total} crash points, message lost at ${lost}, duplicated at ${dup}`);
}
```

The pipeline is: booking → publish → queue → consumer → SMS → acknowledge. **Before running**, for each design mark whether it can lose, duplicate, or both, and point to the line.

<details markdown="1"><summary>Measured result and discussion</summary>

```text
design A: 4 crash points, message lost at 1, duplicated at 1
design B: 5 crash points, message lost at 1, duplicated at 1
design C: 5 crash points, message lost at 0, duplicated at 2
design D: 6 crash points, message lost at 0, duplicated at 1
design E: 6 crash points, message lost at 1, duplicated at 0
```

- **A** dual write: the message is lost if the crash follows the booking commit.
- **B** outbox but acknowledge first: loses at the consumer.
- **C** at-least-once: never loses, duplicates after publish or after send.
- **D** adds an inbox: removes the broker duplicate, but not the crash between SMS and inbox record.
- **E** marks before sending: trades that duplicate for a loss.

No design reaches zero and zero, because the SMS call cannot join the database transaction. Closing the gap needs the **provider** to deduplicate, or a status query with reconciliation. Choose D or E per message type.

The model injects one crash, assumes a durable broker and has one consumer. It says nothing about concurrency.

</details>

**Extend:** (a) add `providerDedup` and show design D reaching zero and zero; (b) inject two crashes; (c) let the broker lose an unconfirmed publish.

## 4. Part C — Incidents (45 minutes)

Invented. For each: hypotheses, evidence, containment, fix.

**1.** Queue depth is near zero, yet no confirmations have gone out for two hours.
<details markdown="1"><summary>Discussion</summary>The messages may never arrive: relay stopped (check oldest unpublished outbox row), routing or subscription change, or a consumer acknowledging and swallowing errors. Depth alone is not health; monitor end-to-end age.</details>

**2.** After a fix, redriving the DLQ sends thousands of reminders for past appointments.
<details markdown="1"><summary>Discussion</summary>No expiry check and unthrottled redrive. Stop, apologize where needed, add expiry, redrive in batches with a preview.</details>

**3.** Database disk fills; nothing in the application changed this week.
<details markdown="1"><summary>Discussion</summary>An abandoned replication slot retaining WAL, or an unpruned outbox or inbox. Check slot retention first; dropping a slot forces the consumer to resynchronize.</details>

## 5. Review milestone M6

Draw every failure point between a database commit and a side effect.

```mermaid
flowchart LR
  A["Commit"] -->|1| B["Relay reads"]
  B -->|2| C["Publish"]
  C -->|3| D["Broker stores"]
  D -->|4| E["Consumer receives"]
  E -->|5| F["External effect"]
  F -->|6| G["Record result"]
  G -->|7| H["Acknowledge"]
```

For each numbered edge, in **your** system: what crashes or times out, whether work is lost or repeated, which mechanism covers it, how you would detect it and how you would repair it. Send it for feedback; the milestone stays open until you confirm completion.

## 6. Phase 6 project (P6)

Outbox + RabbitMQ or Kafka pipeline with retries, dead-lettering and idempotent consumers.

**Acceptance criteria**

- Booking and outbox row commit together.
- Relay survives being killed at each step, with no lost message.
- Publisher confirmation is used.
- Consumer acknowledges after the effect; redelivery changes nothing.
- Retries back off; permanent failures reach a DLQ with context.
- A poison message does not stop unrelated work, and your ordering claim is written down.
- A fault test report: processes killed, broker restarted, counts of lost and duplicated effects.

## 7. Common weaknesses to check

- "The broker handles it."
- Deduplication stored apart from the effect.
- No owner for the DLQ.
- Monitoring depth but not age.

## 8. Interview preparation

**"A customer received two charges. Investigate."** Follow one message ID through every edge above; find where the key changed or the record and effect separated; reconcile first, then fix.

## 9. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Part A closed book |
| In 1 week | Redraw M6 from memory |
| In 3 weeks | Redo incident 1 with a different root cause |
| In Phase 7 | Turn each detection method into a metric and an alert |

## 10. Key takeaways

- Loss and duplication live on the edges.
- At-least-once plus deduplication covers what you own.
- External effects need the other side's help.
- Healthy queues can hide a dead pipeline.

## 11. Further reading

- RabbitMQ, reliability guide: https://www.rabbitmq.com/docs/reliability
- Apache Kafka, delivery semantics: https://kafka.apache.org/documentation/#semantics

**Source types:** the lab is a model run on Node 22. Incidents are invented. RabbitMQ and Kafka were not run.

**Next:** Lesson 64 — Availability math, redundancy, failure domains and SPOFs.
