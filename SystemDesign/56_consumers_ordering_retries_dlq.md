---
layout: default
title: "Lesson 56 — Partitions, consumer groups, ordering, retries, DLQs and poison messages"
---
# Lesson 56 — Partitions, consumer groups, ordering, retries, DLQs and poison messages

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 55](55_broker_internals.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lesson 55 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Where is ordering guaranteed in a partitioned log?
<details markdown="1"><summary>Answer</summary>Within one partition (Lesson 55).</details>

{:start="2"}
2. Why does retrying a message threaten order?
<details markdown="1"><summary>Answer</summary>Later messages may be processed before the retry.</details>

{:start="3"}
3. Why add jitter to backoff?
<details markdown="1"><summary>Answer</summary>To stop clients retrying in synchronized waves (Lesson 14).</details>

## 1. Learning objectives

You will be able to:

- Choose partition keys and consumer counts.
- Handle rebalances safely.
- Separate transient from permanent failures.
- Design retry, parking and dead-letter flows that keep the order you need.

## 2. Context

One appointment event has a malformed phone number. The consumer throws, the message returns, it throws again. Every patient behind it waits. That is a **poison message**.

## 3. Intuition

At a single-file counter, one customer with a broken form can block everyone, step aside and come back later, or be sent to a manager's desk. If their family must be served in order, the whole family steps aside together.

## 4. Technical foundations

### 4.1 Keys and parallelism

The key sets both **order** and **load**.

| Key | Order | Load |
|---|---|---|
| None | None | Even |
| `appointmentId` | Per appointment | Even |
| `clinicId` | Per clinic | Large clinics become hot |
| Constant | Global | No parallelism |

Choose the **smallest entity whose events must stay ordered**. Order also needs a producer that sends in order.

### 4.2 Consumer groups and rebalancing

When members join, leave or appear stuck, partitions are reassigned. Work done but not yet committed is repeated by the new owner, and the old owner may still be running. In Kafka, a consumer that does not poll within `max.poll.interval.ms` is removed from the group. So: keep batches short enough, commit after effects, stop work on revocation, and stay idempotent.

### 4.3 Failure types

| Type | Example | Response |
|---|---|---|
| Transient | Provider 503, deadlock | Retry with backoff and jitter |
| Permanent | Invalid data, unknown schema | Dead-letter now |
| Dependency down | Database unreachable | Pause consumption; do not dead-letter everything |
| Consumer bug | Null pointer on a new field | Stop, fix, replay |

Delays have to outlast the outage you expect. With an **assumed** base of 1 s doubling and 5 attempts, the four waits total at most 15 s. A 10-minute provider outage would send every message to the DLQ.

### 4.4 Retry and dead-letter flow

```mermaid
flowchart TB
  Q[["Main queue"]] --> C["Consumer"]
  C -- ok --> ACK["Acknowledge"]
  C -- transient --> R[["Delay or retry queue"]]
  R -- after backoff --> C
  C -- permanent or max attempts --> D[["Dead-letter queue"]]
  D --> H["Human: diagnose, fix, redrive"]
  H --> Q
```

Responsibilities: the consumer classifies; the retry queue delays without blocking; the DLQ preserves what could not be processed. Failure points: moving a message and crashing before acknowledging (duplicate), publishing to the DLQ without confirmation (loss), and a DLQ nobody reads.

Use the product's feature where it exists (SQS redrive policy, RabbitMQ dead-letter exchange). With Kafka, consumer applications commonly implement retry and dead-letter topics themselves.

## 5. Example: what a dead letter should carry

```ts
interface DeadLetter {
  original: unknown;          // untouched payload
  messageId: string;
  source: string;             // queue or topic, partition, offset
  attempts: number;
  errorClass: 'transient-exhausted' | 'permanent';
  errorMessage: string;       // no personal data
  failedAt: string;
  consumerVersion: string;
}
```

Redrive in small rate-limited batches, after the cause is fixed, into idempotent consumers. Old reminders may need discarding, not sending.

## 6. Implementation lab

```js
// One partition, four appointments, three events each. a2 fails twice (transient); c2 always fails (poison).
const input = [1, 2, 3].flatMap((v) => ['a', 'b', 'c', 'd'].map((key) => ({ key, v })));

function run(strategy, maxAttempts = 5, ticks = 100) {
  const main = [...input], retry = [], applied = [], dead = [], held = new Map(), tries = new Map();
  const handle = (m) => {
    const id = m.key + m.v, n = (tries.get(id) ?? 0) + 1;
    tries.set(id, n);
    if (id === 'c2' || (id === 'a2' && n <= 2)) return { ok: false, n };
    applied.push(m); return { ok: true };
  };
  for (let t = 0; t < ticks && (main.length || retry.length); t++) {
    const fromRetry = !main.length || (retry.length && t % 4 === 3);   // retries run later
    const q = fromRetry ? retry : main;
    const m = q.shift();
    if (strategy === 'park key' && !fromRetry && held.has(m.key)) { held.get(m.key).push(m); continue; }
    const r = handle(m);
    if (r.ok) {
      const waiting = held.get(m.key);
      if (waiting) { const next = waiting.shift(); if (next) retry.push(next); else held.delete(m.key); }
    } else if (strategy === 'block') q.unshift(m);
    else if (r.n >= maxAttempts) dead.push(m.key + m.v);             // park key: stays held
    else { retry.push(m); if (strategy === 'park key' && !held.has(m.key)) held.set(m.key, []); }
  }
  let outOfOrder = 0; const last = {};
  for (const m of applied) { if (m.v !== (last[m.key] ?? 0) + 1) outOfOrder++; last[m.key] = m.v; }
  const waiting = [...held.values()].flat().map((m) => m.key + m.v);
  console.log(`${strategy.padEnd(12)} applied ${String(applied.length).padStart(2)}/12  gaps or reorders ${outOfOrder}  ` +
    `dead [${dead}]  held [${waiting}]  unread ${main.length}`);
}
['block', 'retry queue', 'park key'].forEach((s) => run(s));
```

`a2` fails twice, `c2` always fails. Predict each line, then run `node retry.mjs`:

```text
block        applied  6/12  gaps or reorders 0  dead []  held []  unread 6
retry queue  applied 11/12  gaps or reorders 3  dead [c2]  held []  unread 0
park key     applied 10/12  gaps or reorders 0  dead [c2]  held [c3]  unread 0
```

- **Block** preserves order and stops: 6 messages never applied.
- **Retry queue** keeps flowing but applies later versions early and skips past a dead one.
- **Park key** keeps per-appointment order: `c3` waits behind the dead `c2`, everyone else proceeds.

Parking needs durable state (which keys are held), a bound on what is held, and a way to release it. The simulation keeps that state in memory and ignores crashes.

**Extend:** add an operator action that fixes `c2` and releases `c3`. Then let consumers reject stale versions instead of parking, and compare which events are lost.

## 7. Trade-offs

| Strategy | Gains | Pays |
|---|---|---|
| Retry in place | Order kept, simple | One message stalls the partition |
| Retry queues | Throughput | Reordering |
| Park by key | Order and progress | State and release logic |
| Version check and skip | Tolerates disorder | Intermediate events ignored |
| Drop | Never blocks | Loss; only for disposable data |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Slow handler exceeds poll or visibility limit | Repeated redelivery | Smaller batches, extend, offload |
| Mass failure floods the DLQ | Huge redrive | Circuit break and pause |
| DLQ retention expires | Silent loss | Alert on first entry and age |
| Adding partitions | Key moves, order breaks across the change | Over-provision; drain before changing |
| Poison crashes the process | Same message kills each owner | Attempt count kept by the broker or in storage |

## 9. Production considerations

- Alert on lag age, DLQ depth and retry rate.
- Give each DLQ an owner and a runbook.
- Validate schema at the edge of the consumer.
- Pause automatically when a dependency is down.

## 10. Common mistakes

- Infinite immediate retries.
- Treating all errors the same.
- Counting attempts only in memory.
- Redriving everything at once.
- Assuming a DLQ preserves order.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define poison message and dead-letter queue.

**Level 2 — Apply.** Design a backoff schedule that rides out a 30-minute outage; state attempts and total wait.

**Level 3 — Implement.** Add delayed retry and a dead state to your PostgreSQL job table from Lesson 54, with per-key ordering.

**Level 4 — Architect.** Specify consumer standards for your team: classification, limits, ordering, DLQ ownership and redrive.

## 12. System design questions

1. Which events in your system truly need order?
2. What should happen to held events if the fix takes a week?
3. How would you notice a consumer that acknowledges but does nothing?

## 13. Interview preparation

**"A consumer is stuck. What do you do?"** Check lag and the failing offset, classify the failure, contain by parking or dead-lettering with the order impact stated, fix, redrive carefully.

## 14. Key takeaways

- The key decides order and hot spots.
- Rebalances cause repeats.
- Classify errors before retrying.
- A DLQ is a workflow, not a bin.

## 15. References

- Apache Kafka consumer configuration: https://kafka.apache.org/documentation/#consumerconfigs
- Amazon SQS dead-letter queues: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html
- RabbitMQ dead-letter exchanges: https://www.rabbitmq.com/docs/dlx
- Amazon Builders' Library, timeouts, retries and jitter: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
- Uber Engineering, reliable reprocessing and dead-letter queues: https://www.uber.com/blog/reliable-reprocessing/

**Source types:** product behavior is documentation, not tested here. The lab is a deterministic model run on Node 22. Retry figures are assumptions; strategies are established patterns and recommendations.

**Next:** Lesson 57 — Transactional outbox, CDC and event schema evolution.
