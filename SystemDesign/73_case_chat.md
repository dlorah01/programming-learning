---
layout: default
title: "Lesson 73 — Case study: chat application"
---
# Lesson 73 — Case study: chat application

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 72](72_data_protection.md)

**Phase:** 7 · **Prerequisites:** Lessons 13, 45, 56 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. Why can server timestamps not order events reliably across machines?
2. What does at-least-once delivery require of a consumer?
3. How is a WebSocket different from request and response?

<details markdown="1"><summary>Answers</summary>

1. Clocks drift and jump; order needs a logical sequence from one authority.
2. Deduplication or idempotent effects.
3. One long-lived, two-way connection, so the server holds state per client and can push.
</details>

## 1. Learning objectives

You will be able to:

- estimate connections, message rate, heartbeats and storage;
- design delivery as **durable first, push second**;
- order and deduplicate messages per conversation;
- synchronize a client after it was offline;
- survive gateway deploys and reconnect storms.

**Practice first:** spend 30 minutes designing it before reading section 4.

## 2. Requirements

**Functional.** Clinic staff and patients exchange text in one-to-one and small group conversations; history; unread counts; delivery and read state; presence for staff; notify offline users. Out of scope: calls, attachments (Lesson 74), end-to-end encryption.

**Non-functional (assumptions).** An accepted message is never lost. All participants see one order per conversation. p95 delivery to an online user under 1 s. 99.9% for sending. Clinics are isolated (Lesson 69).

## 3. Estimation (assumptions, not measurements)

| Quantity | Assumption and result |
|---|---|
| Concurrent connections | 50,000 |
| Messages | 1 M/day ≈ 11.6/s; peak ×5 ≈ 58/s |
| Storage | 1 KB each with indexes ≈ 1 GB/day ≈ 365 GB/year |
| Heartbeats | 50,000 / 30 s ≈ 1,667/s |
| Gateway memory | 30 KB per connection ≈ 1.5 GB in total (must be measured) |

The write rate is small for PostgreSQL. The hard part is **connection state and delivery correctness**, not database throughput. Heartbeats outnumber messages by more than 100 to 1.

## 4. Design

```mermaid
flowchart LR
  C[Clients] <-- WebSocket --> LB[Load balancer]
  LB --> G1[Gateway 1]
  LB --> G2[Gateway 2]
  C -- "send and sync (HTTP or WS)" --> S[Chat service]
  S --> DB[(PostgreSQL<br/>messages, members, cursors)]
  S -- outbox --> Bus[Pub/sub]
  Bus --> G1
  Bus --> G2
  S -- outbox --> Q[Queue] --> N[Push and SMS worker]
  G1 --> R[(Redis: presence with TTL)]
  G2 --> R
```

| Component | Responsibility | If it fails |
|---|---|---|
| Gateway | hold connections, authenticate, forward | clients reconnect elsewhere and sync |
| Chat service | authorize, sequence, persist | sends fail; client keeps and retries |
| Database | source of truth | chat is down; fail over |
| Pub/sub | low-latency fan-out | delayed delivery; sync repairs it |
| Presence | approximate who is online | show "unknown" |

**Why.** Gateways hold no durable state, so losing one loses nothing. The bus is allowed to drop messages because it is only a **hint**: [Redis Pub/Sub](https://redis.io/docs/latest/develop/pubsub/) is at-most-once, and so is [Socket.IO by default](https://socket.io/docs/v4/delivery-guarantees). Correctness comes from the database and the sync protocol.

For routing, start by publishing each message to every gateway, which discards what it does not serve. When that becomes wasteful, subscribe per conversation or keep a registry of user to gateway, and accept that the registry can be stale.

### 4.1 Send and receive

```mermaid
sequenceDiagram
  participant A as Sender
  participant S as Chat service
  participant DB as Database
  participant G as Gateway
  participant B as Recipient
  A->>S: send(conversation, client_msg_id, body)
  S->>DB: tx: check membership, next seq, insert, outbox
  S-->>A: accepted, seq = 42
  S->>G: publish
  G->>B: message 42
  B->>S: received up to 42
  Note over B: sees 44 after 42, so requests after=42
```

- **client_msg_id** makes retries safe (Lesson 52).
- **seq per conversation** gives one order and makes gaps visible.
- **Sync** is `GET /conversations/:id/messages?after=42`, paged. Run it on connect, reconnect, gap, app resume, and periodically, because a lost *last* message leaves no gap to notice.
- **Delivery and read state** are one cursor per member (`last_delivered_seq`, `last_read_seq`), not a row per message. Unread is the difference from `last_seq`, adjusted if your own or deleted messages should not count.

### 4.2 Ordering: the trap

A global auto-increment ID looks like an order. It is not the **commit** order. The lab proves the loss.

```js
import pg from 'pg';
const connect = async () => { const c = new pg.Client(process.env.DATABASE_URL); await c.connect(); return c; };
const [a, b, reader] = [await connect(), await connect(), await connect()];
await reader.query(`
  CREATE TABLE naive (id bigserial PRIMARY KEY, body text);
  CREATE TABLE conversations (id int PRIMARY KEY, last_seq bigint NOT NULL DEFAULT 0);
  CREATE TABLE messages (conversation_id int REFERENCES conversations, seq bigint, sender int,
    client_msg_id text, body text, PRIMARY KEY (conversation_id, seq),
    UNIQUE (conversation_id, sender, client_msg_id));
  INSERT INTO conversations (id) VALUES (1);`);
const after = async (table, col, cursor) =>
  (await reader.query(`SELECT ${col}::int AS n, body FROM ${table} WHERE ${col} > $1 ORDER BY ${col}`, [cursor])).rows;
const show = (rows) => JSON.stringify(rows.map((r) => `${r.n}:${r.body}`));

// 1. global auto-increment id used as the sync cursor
await a.query('BEGIN'); await a.query("INSERT INTO naive (body) VALUES ('first')");
await b.query("INSERT INTO naive (body) VALUES ('second')");
let rows = await after('naive', 'id', 0);
const cursor = rows.at(-1).n;
console.log('naive sync 1:', show(rows), 'cursor =', cursor);
await a.query('COMMIT');
console.log('naive sync 2:', show(await after('naive', 'id', cursor)), ' <- "first" is never delivered');

// 2. per-conversation sequence taken under the conversation row lock
const send = async (c, sender, clientId, body) => {
  await c.query('BEGIN');
  const { rows: [conv] } = await c.query('SELECT last_seq FROM conversations WHERE id = 1 FOR UPDATE');
  const dup = await c.query('SELECT seq::int FROM messages WHERE conversation_id = 1 AND sender = $1 AND client_msg_id = $2', [sender, clientId]);
  if (dup.rows.length) { await c.query('ROLLBACK'); return { seq: dup.rows[0].seq, duplicate: true }; }
  const seq = Number(conv.last_seq) + 1;
  await c.query('INSERT INTO messages VALUES (1, $1, $2, $3, $4)', [seq, sender, clientId, body]);
  await c.query('UPDATE conversations SET last_seq = $1 WHERE id = 1', [seq]);
  return { seq, commit: () => c.query('COMMIT') };
};
const first = await send(a, 7, 'm-1', 'first');
let secondDone = false;
const second = send(b, 8, 'm-1', 'second').then(async (r) => { await r.commit(); secondDone = true; return r; });
await new Promise((r) => setTimeout(r, 200));
console.log('\nsecond sender finished while first is open:', secondDone);
await first.commit(); await second;
console.log('sync from 0:', show(await after('messages', 'seq', 0)));
console.log('retry of m-1 by sender 7:', JSON.stringify(await send(a, 7, 'm-1', 'first')));
console.log('rows stored:', (await after('messages', 'seq', 0)).length);
await Promise.all([a.end(), b.end(), reader.end()]);

// 3. 50,000 clients reconnect after a gateway restart
const peak = (delay) => { const s = new Array(60).fill(0); for (let i = 0; i < 50_000; i++) s[Math.floor(delay())]++; return Math.max(...s); };
console.log('\nreconnects in the busiest second: no jitter', peak(() => 1), '| uniform over 30 s', peak(() => Math.random() * 30));
```

Output:

```
naive sync 1: ["2:second"] cursor = 2
naive sync 2: []  <- "first" is never delivered

second sender finished while first is open: false
sync from 0: ["1:first","2:second"]
retry of m-1 by sender 7: {"seq":1,"duplicate":true}
rows stored: 2

reconnects in the busiest second: no jitter 50000 | uniform over 30 s 1727
```

Read it: transaction A took ID 1 and committed late; the client had already moved its cursor to 2 and never saw message 1. Taking the sequence while holding the conversation row lock forces the second sender to wait, so numbers become visible in order. The cost is that writes to **one** conversation are serialized. That is acceptable for people typing; it would not be for a firehose channel with huge volume.

The lab does not check membership. The real service must, on every send, sync and subscription.

### 4.3 Presence

Each connection refreshes a key with a TTL. Offline is detected only after it expires, so presence is approximate. A user with a phone and a laptop is online if any connection is. Fan out presence only to people who are looking, or it grows with the square of group size.

### In NestJS (not run)

A `@WebSocketGateway` authenticates during the handshake, checks the `Origin`, and joins rooms only for conversations the user belongs to. Re-check membership on changes, and close sockets when a session is revoked (Lesson 70). Handlers call the same service as the HTTP API.

## 5. Failure scenario: the deploy

A rolling deploy closes 50,000 connections. If every client reconnects at once and syncs every conversation, the database receives the whole system's history queries together.

- Clients reconnect with exponential backoff and **jitter**. In the simulation, spreading over 30 s turns 50,000 in one second into about 1,700. It assumes all drop at once and every attempt succeeds.
- Drain gateways gradually.
- Sync one summary request first (conversations whose `last_seq` is above the cursor), then fetch only what is needed.
- Admission control: reject excess handshakes with a retry delay (Lesson 65).
- Disconnect slow consumers whose send buffer grows; they will sync.

## 6. Production considerations

- Metrics: open connections, handshake failures, send-to-delivery latency, sync gap size, outbox age.
- Set load balancer idle timeouts longer than the heartbeat interval.
- Limit message size and rate per user.
- Partition messages by time or conversation when measurements justify it; define retention, since chat may contain health data.
- Load test connections and reconnect, not only messages per second. No load test was run here.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| WebSocket over polling | low latency, less overhead when active | connection state, deploy care |
| SSE plus HTTP send | simpler server push | one-way stream |
| Sequence under row lock | gap-free order | per-conversation write limit |
| Fan-out on read (one row per message) | cheap writes | unread queries across many conversations |
| Managed realtime service | less operations | cost, limits, its delivery semantics |

Supabase Realtime can carry the hint; check its current delivery guarantees and keep the database sync.

## 8. Common mistakes

1. Treating a socket emit as delivery.
2. Ordering by timestamp or commit-unsafe IDs.
3. Retrying without a client message ID.
4. Authorizing at connect only.
5. Sticky sessions as a way to store state that must survive.
6. No plan for reconnect storms.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Redo the estimates for 10 M concurrent connections and 2 B messages a day. What changes first?

**Level 2.** Run the lab. Remove `FOR UPDATE`, add a delay, and explain the error you get.

**Level 3.** Build sync with two gateways and Redis Pub/Sub. Drop 10% of published messages and show that clients converge.

**Level 4.** Add channels with 100,000 members. Redesign fan-out, unread counts, presence and ordering, and state what you give up.

## 10. System design questions

1. How do you make chat survive a region failure, and what happens to sequence numbers?
2. A message must be deleted for everyone. How do offline clients learn?
3. Where does end-to-end encryption change this design?

## 11. Interview preparation

Lead with: requirements, numbers, "persist then push", ordering scope, sync, then failures. Expect follow-ups on reconnect storms, group fan-out and multiple devices. Do not promise "exactly-once delivery"; describe at-least-once with deduplication.

## 12. Key takeaways

- The database is the truth; the socket is a fast hint.
- Order only as widely as you need: per conversation.
- Cursors must follow commit order.
- Capacity planning for chat starts with connections.

## References

- [RFC 6455: The WebSocket protocol](https://www.rfc-editor.org/rfc/rfc6455)
- [Redis Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)
- [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees)
- [PostgreSQL explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html)

**Source types:** WebSocket is a standard; delivery semantics are product-specific; all traffic and memory figures are assumptions; the ordering lab and reconnect simulation were run; gateways and load tests were not.

**Next:** Lesson 74 — Case study: file storage and sharing.
