---
layout: default
title: "Lesson 55 — Kafka, RabbitMQ, SQS, SNS and EventBridge internals"
---
# Lesson 55 — Kafka, RabbitMQ, SQS, SNS and EventBridge internals

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 54](54_sync_async_queues_pubsub.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lesson 54 · **Study time:** 7 hours

> Product limits and defaults below were checked against vendor or project pages on 2026-12-28. They change; verify before you design around one.

---

## 0. Retrieval warm-up

1. Which shape lets every consumer group read every message again?
<details markdown="1"><summary>Answer</summary>A log (Lesson 54).</details>

{:start="2"}
2. When should a consumer acknowledge?
<details markdown="1"><summary>Answer</summary>After the effect is durable.</details>

{:start="3"}
3. Which consensus algorithm uses terms and majorities?
<details markdown="1"><summary>Answer</summary>Raft (Lesson 49).</details>

## 1. Learning objectives

You will be able to:

- Explain each product's storage and delivery model.
- Predict ordering and redelivery behavior.
- Choose a broker from requirements.
- Estimate partitions or consumers.

## 2. Context

"Should we use Kafka?" is usually asked before "what do we need?". The products differ most in **what happens to a message after someone reads it**.

## 3. Intuition

- **Kafka:** a ledger. Reading does not erase; each reader keeps a bookmark.
- **RabbitMQ:** a mail sorter. It routes letters into trays and removes each once handled.
- **SQS:** a rented tray. A letter taken is hidden for a while; if not thrown away, it reappears.
- **SNS:** a photocopier that pushes to subscribers.
- **EventBridge:** a switchboard that matches events against rules and forwards them.

## 4. Technical foundations

```mermaid
flowchart LR
  subgraph K["Kafka"]
    KP["Producer"] --> T0[("Partition 0")]
    KP --> T1[("Partition 1")]
    T0 --> G1["Group A"]
    T1 --> G1
    T0 --> G2["Group B"]
    T1 --> G2
  end
  subgraph R["RabbitMQ"]
    RP["Producer"] --> X{"Exchange"}
    X --> RQ1[["Queue 1"]]
    X --> RQ2[["Queue 2"]]
  end
  subgraph A["AWS"]
    AP["Producer"] --> SNS(("SNS topic"))
    SNS --> S1[["SQS: email"]]
    SNS --> S2[["SQS: audit"]]
  end
```

Responsibilities: partitions store ordered records; exchanges route by binding; topics fan out; queues buffer per consumer service. Failure points: an unreplicated or unconfirmed write, a routing rule that matches nothing, a consumer that falls behind retention.

### 4.1 Apache Kafka

- A topic is split into **partitions**, each an append-only log with offsets. A key selects the partition, so order holds **per partition**.
- Each partition has a leader and followers. With `acks=all` and a suitable `min.insync.replicas`, a write is acknowledged only when enough in-sync replicas have it.
- In a **consumer group**, each partition is read by one member, so members beyond the partition count are idle. Progress is a committed offset.
- Records stay for a retention period or are **compacted** (latest value per key).
- Kafka 4.x runs on **KRaft**; ZooKeeper mode was removed.
- **Share groups** (production-ready in 4.2) add queue-like consumption with per-record acknowledgement, without one consumer per partition. Do not expect partition-ordered processing from them.

### 4.2 RabbitMQ

- Producers publish to **exchanges** (direct, topic, fanout, headers); bindings route to queues.
- **Quorum queues** replicate with Raft. **Streams** offer a replayable log. Classic queue mirroring was removed in 4.0; classic queues are not replicated.
- Use **publisher confirms** and consumer acknowledgements; set **prefetch** to bound unacknowledged work.
- Quorum queues have a default delivery limit of 20; without dead-lettering configured, a message over the limit is dropped.

### 4.3 Amazon SQS and SNS

- SQS: a received message is hidden for the **visibility timeout** (default 30 s, maximum 12 h); delete it when done. Retention defaults to 4 days (maximum 14). Maximum message size is 1 MiB.
- **Standard** queues: at-least-once, best-effort ordering. **FIFO** queues: order per message group and send deduplication within 5 minutes.
- Redrive policy moves messages to a dead-letter queue after a receive count.
- SNS pushes to subscribers with retry policies that depend on the protocol; when exhausted it discards unless the subscription has a dead-letter queue. SNS to several SQS queues is the usual durable fan-out.

### 4.4 Amazon EventBridge

Rules match event content and deliver to targets, including many AWS services. For classic rule targets the default retry is up to 24 hours and 185 attempts, then the event is dropped unless a DLQ is set. AWS also documents a newer custom-bus subscriber model with **much shorter** defaults (5 attempts or 300 seconds). Check which one you are using.

## 5. Example: the booking product

| Need | Reasonable choice | Why |
|---|---|---|
| Background email and SMS | PostgreSQL outbox, or SQS | Simple work queue |
| Fan-out to a few services on AWS | SNS to SQS, or EventBridge | Managed, per-consumer isolation |
| Flexible routing, self-managed | RabbitMQ | Exchanges and bindings |
| Replayable history for many consumers, high volume | Kafka | Retained log |

At about 116 events/s average (assumed, one per booking), Kafka is not justified by volume.

**Partition estimate (assumed):** 5,800 events/s at 200/s per consumer needs 29 busy consumers, so a classic consumer group needs at least 29 partitions; leave headroom. Adding partitions later changes which partition a key maps to.

## 6. Implementation lab

```js
// Toy models of two broker shapes. They are not Kafka or RabbitMQ.
const events = ['a1:created', 'a2:created', 'a1:moved', 'a2:cancelled', 'a1:cancelled'];
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// LOG: append to a partition chosen by key; each group keeps its own offset.
const partitions = [[], []];
for (const e of events) partitions[hash(e.split(':')[0]) % 2].push(e);
console.log('log partitions:', JSON.stringify(partitions));
const offsets = { email: [0, 0], audit: [0, 0] };
const poll = (group, p) => { const batch = partitions[p].slice(offsets[group][p]); offsets[group][p] = partitions[p].length; return batch; };
console.log('email reads p0+p1:', [...poll('email', 0), ...poll('email', 1)].length, '| reads again:', poll('email', 0).length);
console.log('audit still reads:', [...poll('audit', 0), ...poll('audit', 1)].length);
offsets.email = [0, 0];
console.log('email after offset reset:', [...poll('email', 0), ...poll('email', 1)].length);

// QUEUE: each message goes to one consumer; a failed one returns and is retried later.
const queue = events.filter((e) => e.startsWith('a1')), done = [];
let failedOnce = false;
while (queue.length) {
  const m = queue.shift();
  if (m === 'a1:moved' && !failedOnce) { failedOnce = true; queue.push(m); continue; }
  done.push(m);
}
console.log('queue processing order for a1:', done.join(' -> '));
```

This models two shapes, not the products. Predict, then run `node models.mjs`:

```text
log partitions: [["a2:created","a2:cancelled"],["a1:created","a1:moved","a1:cancelled"]]
email reads p0+p1: 5 | reads again: 0
audit still reads: 5
email after offset reset: 5
queue processing order for a1: a1:created -> a1:cancelled -> a1:moved
```

The log kept order per key, let a second group read everything and allowed a replay. In the queue, one retried message was processed **after** the cancellation: retries can break order.

**Extend (with a real broker):** run Kafka or RabbitMQ in Docker, kill a consumer before it acknowledges or commits, and record what is redelivered. Neither was run for this lesson.

## 7. Trade-offs

| Product | Strength | Cost |
|---|---|---|
| Kafka | Replay, throughput, many consumers | Operations, partition planning |
| RabbitMQ | Routing, per-message acknowledgement | Deep backlogs and clusters need care |
| SQS | Almost no operations | No replay after deletion, AWS only |
| SNS | Simple fan-out | Not a store |
| EventBridge | Content routing, integrations | Quotas, latency and cost to check |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Visibility timeout shorter than processing | Two workers on one message | Extend timeout while working; dedup |
| Kafka consumer slower than retention | Records expire unread | Alert on lag in time |
| Hot partition key | One consumer saturates | Better key; accept order trade-off |
| Offset committed before effect | Lost work | Commit after |
| Rule matches nothing | Silent loss | Test rules, monitor match counts |

## 9. Production considerations

- Set replication, confirmation and DLQ settings explicitly.
- Monitor lag or oldest message age, redeliveries and dead letters.
- Restrict who can publish and consume; encrypt; keep personal data minimal (retention and replay keep it around).
- Compare cost at your own volume.

## 10. Common mistakes

- Choosing Kafka for a simple job queue without a reason.
- Expecting global order.
- Assuming FIFO deduplication covers consumers forever.
- Leaving SNS or EventBridge targets without a DLQ.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** What happens to a message after consumption in each product?

**Level 2 — Apply.** Choose keys for appointment events and name the ordering you get.

**Level 3 — Implement.** Run the real-broker extension above.

**Level 4 — Architect.** Write an ADR choosing a messaging system, with requirements, two alternatives and the trigger to revisit.

## 12. System design questions

1. Do any consumers need history from before they existed?
2. What is your ordering unit?
3. What happens during a one-hour consumer outage in each option?

## 13. Interview preparation

**"Kafka or RabbitMQ?"** Ask about replay, ordering, routing, volume and operators. Then choose and say what you lose.

## 14. Key takeaways

- Log retains; queue removes.
- Order is scoped to a partition or group.
- Defaults decide what gets dropped.
- Choose from requirements, not popularity.

## 15. References

- Kafka 4.2 release announcement: https://kafka.apache.org/blog/2026/02/17/apache-kafka-4.2.0-release-announcement/
- Kafka documentation: https://kafka.apache.org/documentation/
- RabbitMQ quorum queues: https://www.rabbitmq.com/docs/4.3/quorum-queues
- Amazon SQS message quotas: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html
- Amazon SNS delivery retries: https://docs.aws.amazon.com/sns/latest/dg/sns-message-delivery-retries.html
- EventBridge retries: https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html

**Source types:** product behavior is vendor or project documentation and was not tested here. The lab is a toy model. Volumes are assumptions; choices are recommendations.

**Next:** Lesson 56 — Partitions, consumer groups, ordering, retries, DLQs and poison messages.
