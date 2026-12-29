---
layout: default
title: "Lesson 52 — Idempotency, deduplication and the limits of exactly-once"
---
# Lesson 52 — Idempotency, deduplication and the limits of exactly-once

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 51](51_two_phase_commit_alternatives.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lessons 21 and 51 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What must an idempotency key record besides the key?
<details markdown="1"><summary>Answer</summary>A request fingerprint, state and the stored result (Lesson 21).</details>

{:start="2"}
2. What does an outbox guarantee?
<details markdown="1"><summary>Answer</summary>The message is eventually published if the state committed; duplicates are possible.</details>

{:start="3"}
3. Why can a timeout not be read as failure?
<details markdown="1"><summary>Answer</summary>The work may have happened (Lesson 44).</details>

## 1. Learning objectives

You will be able to:

- Compare at-most-once, at-least-once and "exactly-once".
- Build deduplication that survives crashes and concurrency.
- State where an exactly-once guarantee ends.
- Choose deduplication keys and retention.

## 2. Context

The reminder worker sends a message, then crashes before acknowledging it. The broker delivers it again. That is correct broker behavior. Whether the patient is bothered or charged twice is your design.

## 3. Intuition

The **two generals** cannot agree to attack over an unreliable messenger: whoever sends the last message never knows it arrived. You cannot make delivery certain and unrepeated. You **can** make repetition harmless.

## 4. Technical foundations

### 4.1 Delivery against effect

| Semantics | Recipe | Failure result |
|---|---|---|
| At most once | Acknowledge, then process | Lost work |
| At least once | Process, then acknowledge | Duplicates |
| Effectively once | At least once plus idempotent effect | One visible effect, within stated boundaries |

```mermaid
sequenceDiagram
  participant Q as Broker
  participant W as Worker
  participant DB as Database
  Q->>W: deliver m1
  W->>DB: BEGIN, insert inbox m1, apply effect, COMMIT
  W--xQ: ack lost (crash)
  Q->>W: redeliver m1
  W->>DB: insert inbox m1 conflicts
  W->>Q: ack
```

Responsibilities: the broker redelivers until acknowledged; the worker records and applies together; the database's unique key arbitrates. Failure points: the lost ack (handled), a key that differs between redeliveries (not handled), and an inbox purged too early.

### 4.2 Ways to be idempotent

| Technique | Example |
|---|---|
| Natural | `SET status = 'cancelled'` |
| Unique constraint | One `payment` per `booking_id` |
| Inbox / processed table | Record the message ID in the same transaction |
| Version condition | Apply event only if `version = current + 1` |
| Provider key | Send your operation ID to the payment API |

`balance = balance + 10` is not idempotent. Order matters too: idempotent does not mean safe to apply **out of order**.

### 4.3 Where "exactly-once" ends

Kafka's idempotent producer and transactions can give exactly-once processing for **read from Kafka, write to Kafka** when consumers read committed data. The guarantee does not extend to your email provider or an arbitrary database. Amazon SQS FIFO queues deduplicate sends within a documented five-minute window; a consumer can still receive a message again if it does not delete it in time. Always ask: exactly once **of what, between which components, for how long**?

## 5. Example: choosing the key

| Operation | Key | Why |
|---|---|---|
| HTTP booking request | Client-generated UUID per intent | Same across retries |
| Event consumer | Producer's event ID, plus consumer name | Each consumer deduplicates itself |
| Daily reminder | `appointmentId + reminderType + scheduledDate` | Survives duplicate schedulers |
| Charge | Your payment attempt ID | A new attempt is deliberate |

A key generated inside the retry loop is useless. A key derived only from the content may merge two intentional identical actions.

## 6. Implementation lab

```js
import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
await pool.query(`DROP TABLE IF EXISTS credit, inbox;
  CREATE TABLE credit (id int PRIMARY KEY, total int NOT NULL);
  CREATE TABLE inbox  (message_id text PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now())`);

async function tx(work) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await work(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}
const add = (c) => c.query('UPDATE credit SET total = total + 10 WHERE id = 1');
const claim = async (c, id) => (await c.query(
  'INSERT INTO inbox (message_id) VALUES ($1) ON CONFLICT DO NOTHING', [id])).rowCount === 1;
const crash = (point, where) => { if (point === where) throw new Error('crash'); };

const handlers = {
  'no dedup': async (id, p) => { await tx(add); crash(p, 'after first commit'); },
  'mark, then work': async (id, p) => {
    if (!(await tx((c) => claim(c, id)))) return;
    crash(p, 'after first commit'); await tx(add);
  },
  'work, then mark': async (id, p) => {
    if ((await pool.query('SELECT 1 FROM inbox WHERE message_id = $1', [id])).rowCount) return;
    await tx(add); crash(p, 'after first commit'); await tx((c) => claim(c, id));
  },
  'one transaction': async (id, p) => {
    await tx(async (c) => { if (await claim(c, id)) await add(c); });
    crash(p, 'after first commit');                         // committed, but not yet acknowledged
  },
};

for (const [name, handle] of Object.entries(handlers)) {
  await pool.query('TRUNCATE credit, inbox; INSERT INTO credit VALUES (1, 0)');
  await handle('m1', 'after first commit').catch(() => {});  // first delivery crashes before the ack
  await handle('m1');                                         // so the broker delivers again
  const crashed = (await pool.query('SELECT total FROM credit')).rows[0].total;
  await pool.query('TRUNCATE credit, inbox; INSERT INTO credit VALUES (1, 0)');
  await Promise.all([1, 2, 3, 4, 5].map(() => handle('m2').catch(() => {})));
  const concurrent = (await pool.query('SELECT total FROM credit')).rows[0].total;
  console.log(`${name.padEnd(16)} expected 10 | crash + redelivery: ${String(crashed).padEnd(3)}| 5 concurrent copies: ${concurrent}`);
}
await pool.end();
```

`npm i pg`, set `DATABASE_URL` to a disposable database (two tables are dropped), and predict all eight numbers. Measured on PostgreSQL 16, identical in two runs:

```text
no dedup         expected 10 | crash + redelivery: 20 | 5 concurrent copies: 50
mark, then work  expected 10 | crash + redelivery: 0  | 5 concurrent copies: 10
work, then mark  expected 10 | crash + redelivery: 20 | 5 concurrent copies: 50
one transaction  expected 10 | crash + redelivery: 10 | 5 concurrent copies: 10
```

- **Mark, then work** shows 0: the effect is lost, although duplicates look handled.
- **Work, then mark** duplicates both after a crash and under concurrency, because check and act are separate.
- **One transaction** gives 10 in both.

For the external case, the transaction cannot include the call. Use states (`pending`, `unknown`, `sent`), a provider key if one is documented, and reconciliation (Lessons 44 and 51). If the provider offers neither a key nor a status query, a duplicate or a loss remains possible: choose which one is acceptable and say so.

**Extend:** add a consumer name to the inbox key, and a purge job. Then redeliver a purged message.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Long inbox retention | Catches late redelivery and replays | Storage, index size |
| Short retention | Small table | Old duplicates apply again |
| Natural idempotency | No extra state | Not always possible |
| At-most-once | No duplicates | Silent loss |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Replay of a dead-letter queue after a month | Duplicate effects | Retention longer than maximum replay age |
| Restore from backup | Inbox rewinds, external effects do not | Reconcile with providers |
| Failover losing recent inbox rows | Reprocessing | Durability matched to the risk |
| Two producers give one business event two IDs | Both applied | Business-key constraint |
| Older event arrives after newer | State regresses | Version check |

## 9. Production considerations

- Count duplicates detected; a sudden rise signals a producer or acknowledgement problem.
- Partition or batch-delete the inbox.
- Set retention from broker retention, replay practice and client retry windows.
- Document for each consumer how it is idempotent.

## 10. Common mistakes

- Trusting a broker's "exactly-once" across your database and third parties.
- Deduplicating in an in-memory set or a cache that can evict.
- Acknowledging before the commit.
- Reusing a key for a changed request.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain the three delivery semantics.

**Level 2 — Apply.** For five consumers in a clinic system, choose technique, key and retention.

**Level 3 — Implement.** Add a fake SMS provider that sometimes times out after sending. Reach no loss and no duplicate when it supports keys, then remove key support and state what you chose.

**Level 4 — Architect.** Write a team standard for retried operations covering HTTP, events, jobs and third parties.

## 12. System design questions

1. What happens if every message from the last week is replayed?
2. Which duplicate would cost the most, and what stops it?
3. How would you detect duplicates that already happened?

## 13. Interview preparation

**"Can you guarantee exactly-once?"** Not for delivery in general; for effects within a boundary, yes, using at-least-once plus deduplication in the same atomic step as the effect. Name the boundary.

## 14. Key takeaways

- Redelivery is normal.
- Record and effect must commit together.
- Exactly-once claims have boundaries and time windows.
- Stable keys come from the intent.

## 15. References

- Apache Kafka, delivery semantics: https://kafka.apache.org/documentation/#semantics
- Amazon SQS, exactly-once processing in FIFO queues: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html
- Stripe, idempotent requests: https://docs.stripe.com/api/idempotent_requests
- IETF, `Idempotency-Key` header draft: https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/

**Source types:** the two-generals limit is theory. Kafka and SQS statements are vendor documentation, not tested here. The lab was run on Node 22 and PostgreSQL 16. The `Idempotency-Key` document is an Internet-Draft; check its current status.

**Next:** Lesson 53 — Review 5: partition war games.
