---
layout: default
title: "Lesson 54 — Sync vs async, queues, pub/sub and delivery guarantees"
---
# Lesson 54 — Sync vs async, queues, pub/sub and delivery guarantees

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 53](53_review_5_partition_war_games.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lesson 52 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. What makes redelivery harmless?
<details markdown="1"><summary>Answer</summary>Recording the message and applying the effect atomically, or a naturally idempotent effect (Lesson 52).</details>

{:start="2"}
2. What is the bound on waiting work in a stable system?
<details markdown="1"><summary>Answer</summary>L = λ × W (Lesson 40).</details>

{:start="3"}
3. Why is writing to the database and then publishing unsafe?
<details markdown="1"><summary>Answer</summary>A crash between them loses the message; use an outbox.</details>

## 1. Learning objectives

You will be able to:

- Decide which work must be synchronous.
- Distinguish queue, publish/subscribe and log.
- State what each delivery mechanism loses on failure.
- Estimate backlog and recovery time.

## 2. Context

Booking currently writes the appointment, then sends email, SMS and a calendar update before replying. A slow email provider makes booking slow; a down one makes it fail. You already use an outbox and worker. This lesson explains the choice.

## 3. Intuition

A phone call needs both people now. A letter in a tray waits until someone is free. A noticeboard shows a message to whoever is interested.

## 4. Technical foundations

### 4.1 What synchronous costs

If a request needs three dependencies in series, each available 99.9% and **failing independently** (an assumption), the chain is about 0.999³ ≈ 99.7%. Latencies add.

Ask: **does the user need the result to proceed?** Slot confirmation: yes. Confirmation email: no.

Async is not free: the user no longer knows that the follow-up happened, so you need status, retries and monitoring.

### 4.2 Shapes

```mermaid
flowchart LR
  subgraph Q["Queue: competing consumers"]
    P1["Producer"] --> Q1[["jobs"]]
    Q1 --> W1["Worker 1"]
    Q1 --> W2["Worker 2"]
  end
  subgraph PS["Publish/subscribe"]
    P2["Producer"] --> T(("BookingConfirmed"))
    T --> S1[["email"]]
    T --> S2[["analytics"]]
  end
```

Responsibilities: the producer emits; a queue holds work so that **one** worker handles each item; a topic copies to **each** subscriber. Failure points: an unrouted or unstored message, a worker dying mid-task, and a subscriber that falls behind.

| Shape | Each message goes to | Replay |
|---|---|---|
| Queue | One consumer of the pool | Usually not after acknowledgement |
| Pub/sub | Every subscriber | Depends on durability |
| Log | Every consumer group, by position | Yes, within retention |

A **command** ("SendReminder") asks one owner to act. An **event** ("BookingConfirmed") states a fact; the producer should not care who listens.

### 4.3 Where messages get lost

| Step | Risk | Control |
|---|---|---|
| Producer to broker | Lost before stored | Publish confirmation and retry (may duplicate) |
| Inside broker | Node failure | Persistence and replication, as configured |
| Broker to consumer | Consumer dies | Acknowledge after the effect |
| Consumer effect | Duplicate | Idempotency |

## 5. Example: capacity

Assume a campaign: 580 messages/s for 10 minutes, consumers handle 400/s.

- Backlog grows at 180/s → **108,000 messages**.
- Afterwards arrivals fall to 116/s, leaving 284/s spare → about **380 s** more to drain.
- A reminder queued late in the peak waits several minutes (first in, first out). Is that acceptable for a one-time login code? No: give urgent work its own queue.

## 6. Implementation lab

```js
import { createClient } from 'redis';
const r = createClient({ url: process.env.REDIS_URL }); await r.connect();
await r.del(['q', 's']);

// 1. Pub/Sub: nobody listening means the message is gone
console.log('pubsub: receivers =', await r.publish('booked', 'b1'));
const sub = r.duplicate(); await sub.connect();
const got = [];
await sub.subscribe('booked', (m) => got.push(m));
await r.publish('booked', 'b2');
await new Promise((done) => setTimeout(done, 100));
console.log('pubsub: late subscriber got', JSON.stringify(got));

// 2. A plain list as a queue: popping removes the message before the work is done
await r.lPush('q', 'b1');
await r.rPop('q');                                   // worker takes it, then "crashes"
console.log('list: messages left after crash =', await r.lLen('q'));

// 3. Streams with consumer groups: delivered messages stay pending until acknowledged
for (const g of ['email', 'analytics']) await r.xGroupCreate('s', g, '0', { MKSTREAM: true });
await r.xAdd('s', '*', { booking: 'b1' });
const read = async (group, consumer) => {
  const res = await r.xReadGroup(group, consumer, { key: 's', id: '>' }, { COUNT: 10 });
  return res ? res[0].messages : [];
};
console.log('stream: email worker 1 reads', (await read('email', 'w1')).length, '(then crashes)');
console.log('stream: email worker 2 reads new ->', (await read('email', 'w2')).length);
console.log('stream: analytics group reads ->', (await read('analytics', 'a1')).length);
console.log('stream: email pending =', (await r.xPending('s', 'email')).pending);
await new Promise((done) => setTimeout(done, 200));
const claimed = await r.xAutoClaim('s', 'email', 'w2', 100, '0');
console.log('stream: worker 2 claims', claimed.messages.length, 'stale message');
await r.xAck('s', 'email', claimed.messages[0].id);
console.log('stream: email pending after ack =', (await r.xPending('s', 'email')).pending);
await sub.quit(); await r.quit();
```

Start a local Redis, set `REDIS_URL` to it (keys `q` and `s` are deleted), `npm i redis`, and predict each line. Measured with Redis 7.0.15:

```text
pubsub: receivers = 0
pubsub: late subscriber got ["b2"]
list: messages left after crash = 0
stream: email worker 1 reads 1 (then crashes)
stream: email worker 2 reads new -> 0
stream: analytics group reads -> 1
stream: email pending = 1
stream: worker 2 claims 1 stale message
stream: email pending after ack = 0
```

- **Pub/Sub** is at-most-once: with no subscriber, `b1` vanished.
- **List pop** removes first, so a crash loses the job. Safer list patterns move it to a processing list; libraries such as BullMQ build on such mechanisms.
- **Streams with groups** keep the message pending until acknowledged, another worker can claim it, and each group gets its own copy.

A claim by idle time cannot tell a dead worker from a slow one, so both may process the message (Lesson 44). Durability across a Redis restart or failover depends on persistence and replication settings; this lab ran with persistence off.

**Extend:** add an inbox from Lesson 52 to the stream consumer and force a double claim.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Synchronous call | Immediate answer, simple errors | Coupled latency and availability |
| Database table as queue | Same transaction as data, one system | Load on the database, you build retries |
| Broker | Buffering, fan-out, scale | Another system, dual-write problem |
| Events | Loose coupling | Flow is harder to see |
| Commands | Clear ownership | Producer knows the consumer |

For this product at this size, a PostgreSQL outbox and worker is a sound default. Add a broker when fan-out, throughput or isolation requires it.

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Consumers slower than producers | Growing backlog | Alert on **age** of oldest message, scale, shed |
| Poison message | Endless retry | Retry limit and dead-letter ([Lesson 56](56_consumers_ordering_retries_dlq.md)) |
| Broker unavailable | Producers block or lose | Outbox buffers |
| Stale work | Reminder sent after the appointment | Expiry check before acting |
| Retry storm | Provider stays down | Backoff with jitter, concurrency limit |

## 9. Production considerations

- Monitor depth, oldest age, processing time, failures and redeliveries.
- Put message ID, type, version, time and correlation ID in every message.
- Keep personal data out of payloads where an ID will do.
- Drain consumers on deploy.

## 10. Common mistakes

- Making something async that the user needs immediately.
- Replying "done" when the work is only queued.
- Using Pub/Sub for work that must not be lost.
- Unbounded queues with no age limit.
- Believing a queue adds capacity; it only moves work in time.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Contrast queue, pub/sub and log.

**Level 2 — Apply.** Classify ten booking side effects as sync or async, with the maximum acceptable delay.

**Level 3 — Implement.** Build a PostgreSQL job table with `SKIP LOCKED`, retry count, next-attempt time and a dead state.

**Level 4 — Architect.** Design notifications for 10x traffic: queues, priorities, expiry, provider limits and the user-visible status.

## 12. System design questions

1. What should the booking response promise?
2. Which queue would you never let grow without limit, and what do you drop?
3. How do you evolve a message while old ones are still queued?

## 13. Interview preparation

**"When would you introduce a queue?"** To absorb bursts, decouple availability or fan out. Then name the costs: duplicates, ordering, lag, operations.

## 14. Key takeaways

- Synchronous only for what the user needs now.
- Delivery guarantee is a property of the whole chain.
- Acknowledge after the effect and expect duplicates.
- Watch message age.

## 15. References

- Hohpe and Woolf, Enterprise Integration Patterns: https://www.enterpriseintegrationpatterns.com/
- Redis, Pub/Sub: https://redis.io/docs/latest/develop/pubsub/
- Redis, Streams: https://redis.io/docs/latest/develop/data-types/streams/
- Amazon Builders' Library, avoiding queue backlogs: https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/
- BullMQ documentation: https://docs.bullmq.io/

**Source types:** shapes are established patterns. Redis behavior was tested once on 7.0.15; BullMQ was not run. Campaign figures and availabilities are assumptions.

**Next:** Lesson 55 — Kafka, RabbitMQ, SQS, SNS and EventBridge internals.
