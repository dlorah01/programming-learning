---
layout: default
title: "Lesson 13 — Long polling, SSE, WebSockets, gRPC and REST transport"
---
# Lesson 13 — Long polling, SSE, WebSockets, gRPC and REST transport

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 12](12_http_tls.md)

**Phase:** 1 — Machine and network foundations · **Prerequisites:** Lesson 12 · **Study time:** 3–4 hours

---

## 0. Retrieval warm-up

1. Why can an L4 load balancer spread HTTP/2 traffic badly?
<details markdown="1"><summary>Answer</summary>Many requests share one long-lived connection, and an L4 balancer assigns whole connections (Lesson 12).</details>

{:start="2"}
2. A call times out. Did the server do the work?
<details markdown="1"><summary>Answer</summary>Unknown. It may have done none, part or all of it (Lesson 11).</details>

{:start="3"}
3. What must a slow consumer cause in a well-designed producer?
<details markdown="1"><summary>Answer</summary>Backpressure: slow down, buffer within a bound, drop, or disconnect (Lesson 10).</details>

## Learning objectives

By the end you can:

- Choose between request and response, polling, long polling, SSE, WebSockets and gRPC from requirements.
- Separate the **transport** from the **delivery guarantee**, and add resume where needed.
- Estimate the cost of many idle connections.
- Design fan-out across several instances, with drain and reconnect behavior.

## 1. Context

A clinic's front desk wants the day's calendar to update when a patient books online. "Use WebSockets" is a common reflex. The right question is: **who sends, how often, how fresh must it be, and what happens to messages missed while disconnected?**

## 2. Intuition

| Style | Analogy |
|---|---|
| REST over HTTP | Ask a question at a counter, get an answer |
| Short polling | Ask "anything new?" every few seconds |
| Long polling | Ask once; the clerk answers only when there is news |
| Server-Sent Events | Subscribe to a radio station |
| WebSocket | An open phone line, both may speak |
| gRPC | An internal intercom with a strict, typed vocabulary |

## 3. Technical foundations

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  Note over C,S: Short polling
  C->>S: GET changes
  S-->>C: nothing
  C->>S: GET changes (5 s later)
  S-->>C: one change
  Note over C,S: Long polling
  C->>S: GET changes after=41
  Note over S: hold until news or timeout
  S-->>C: change 42
  C->>S: GET changes after=42
  Note over C,S: SSE
  C->>S: GET stream
  S-->>C: event 43
  S-->>C: event 44
  Note over C,S: WebSocket
  C->>S: HTTP upgrade
  S-->>C: 101 Switching Protocols
  C->>S: message
  S-->>C: message
```

### 3.1 REST-style request and response

The default. It is stateless between requests, cacheable, observable with ordinary tools and works through nearly every network. REST as an architectural style (resources, uniform interface, hypermedia) is more than "JSON over HTTP"; API design is a later module. Here it matters as a **transport pattern**: the client starts every exchange.

### 3.2 Short and long polling

Short polling is trivial and wasteful when changes are rare. Long polling holds the request until data or a timeout (commonly tens of seconds, below the shortest proxy timeout). The client must pass a **cursor** so that nothing falls between two requests.

### 3.3 Server-Sent Events

One long HTTP response of type `text/event-stream`, server to client only, defined in the HTML standard.

- Frames are text fields: `id`, `event`, `data`, `retry`.
- The browser's `EventSource` reconnects automatically and sends `Last-Event-ID`. **Replay is your job**: the header is only a cursor.
- `EventSource` cannot set custom headers, so authentication is usually a cookie, or a `fetch`-based client.
- Over HTTP/1.1 it occupies one of the browser's few connections per origin; HTTP/2 removes that practical limit.
- Proxies may buffer responses; disable buffering on the stream and send periodic comment lines as heartbeats.

### 3.4 WebSocket (RFC 6455)

Starts as an HTTP request and upgrades to a two-way, message-framed channel (RFC 8441 and RFC 9220 define how to carry it over HTTP/2 and HTTP/3; support varies).

- Messages keep their boundaries, unlike raw TCP.
- Ping and pong detect dead peers.
- There is **no** built-in reconnect, resume, acknowledgement or request correlation.
- The same-origin policy does not block cross-site WebSocket connections. With cookie authentication you must **check the `Origin` header**, or another site can open a socket as your user.
- Authorization must cover each subscription and action, not only the handshake, and long connections outlive token expiry.

### 3.5 gRPC

Remote procedure calls over HTTP/2, usually with Protocol Buffers.

```protobuf
syntax = "proto3";
package clinic.v1;

service Slots {
  rpc Reserve(ReserveRequest) returns (ReserveReply);
  rpc WatchDay(WatchDayRequest) returns (stream SlotChange);
}

message ReserveRequest { string slot_id = 1; string patient_id = 2; string idempotency_key = 3; }
message ReserveReply   { string appointment_id = 1; }
message WatchDayRequest { string clinic_id = 1; string date = 2; uint64 after_sequence = 3; }
message SlotChange     { uint64 sequence = 1; string slot_id = 2; string status = 3; }
```

- Four call types: unary, server streaming, client streaming, bidirectional.
- **Deadlines** travel with the call; servers should observe cancellation and pass the remaining time downstream.
- Field **numbers** are the wire contract. Never reuse a removed number; mark it `reserved`.
- Browsers cannot speak native gRPC. gRPC-Web needs a translating proxy or server support and covers unary and server streaming only.

### 3.6 Also know

- **WebTransport:** streams and datagrams over HTTP/3. Browser support reached Baseline "newly available" in March 2026, so older devices lack it, and server tooling is young (Node has no built-in support). Keep a fallback.
- **WebRTC:** peer media and data; a different problem (audio, video).
- **Webhooks:** server to server push over HTTP, needing retries, signatures and idempotent receivers.

## 4. Choosing

```mermaid
flowchart TD
  A{"Who initiates updates?"} -->|client only| R["REST request/response"]
  A -->|server| B{"Freshness of tens of seconds enough?"}
  B -->|yes| P["Short polling with ETag"]
  B -->|no| C{"Does the client also send frequently?"}
  C -->|no| S["SSE"]
  C -->|yes| W["WebSocket"]
  R --> G{"Internal service to service, typed contract, streaming?"}
  G -->|yes| Q["gRPC"]
```

This flowchart is a heuristic, not a law.

| | REST | Long polling | SSE | WebSocket | gRPC |
|---|---|---|---|---|---|
| Direction | Client asks | Client asks, server delays | Server to client | Both | Both (streaming) |
| Browser | Native | Native | Native | Native | Needs gRPC-Web |
| Built-in reconnect | n/a | Your loop | Yes | No | Partial: channel reconnects, streams do not resume |
| Intermediary friendliness | Highest | High | Good if not buffered | Needs upgrade support | Needs end to end HTTP/2 |
| State on server | None | Held request | Open stream | Open socket | Streams |

## 5. Delivery: the transport promises less than you think

A successful `send` means bytes were queued. A connection can die with messages in flight. None of these transports tells you the application on the other side processed a message.

For state that matters:

1. Number events with a **sequence** per stream (per clinic).
2. Store them durably before publishing (the outbox from earlier lessons).
3. On reconnect, the client sends its last sequence and receives what it missed.
4. The client ignores duplicates.
5. If the gap is too old to replay, send a **full snapshot**.

One subtlety: database sequence values can become visible out of order when transactions commit in a different order from allocation. A cursor of "highest id seen" can then skip a row. Assign the stream sequence in a way that matches commit order, for example by a single publisher reading the outbox.

A simpler design often wins: push only "something changed for clinic X, day Y" and let the client refetch over REST. Lost notifications are repaired by the next one and by a slow safety poll.

## 6. Architecture for fan-out

```mermaid
flowchart LR
  subgraph Clients
    D1["Front desk browser"]
    D2["Doctor browser"]
  end
  LB["L7 load balancer"]
  subgraph Gateways
    G1["Stream instance 1"]
    G2["Stream instance 2"]
  end
  API["Booking API"]
  DB[("PostgreSQL + outbox")]
  W["Publisher worker"]
  BUS["Pub/sub backplane"]
  D1 --- LB
  D2 --- LB
  LB --- G1
  LB --- G2
  API -->|1. commit booking + outbox row| DB
  W -->|2. read in order| DB
  W -->|3. publish clinic topic| BUS
  BUS -->|4. deliver| G1
  BUS -->|4. deliver| G2
  G1 -->|5. replay on reconnect| DB
```

- **Responsibilities:** the database is the truth; the backplane only wakes instances; each instance knows its own subscribers.
- **Why separate stream instances:** long connections scale and deploy differently from short requests. A small system can keep both in one process.
- **Failure points:** backplane loses a message (replay or refetch repairs it); instance dies (its clients reconnect); publisher stops (updates stall, so alert on outbox age); balancer idle timeout closes quiet streams.
- Redis pub/sub does not persist messages. PostgreSQL `LISTEN/NOTIFY` is a small-scale option whose notifications are not stored for disconnected listeners.

## 7. Quantitative examples

**Assumptions:** 2,000 clinics × 5 open dashboards = 10,000 concurrent clients. 200,000 appointments per day, one change event each, peak 5× average, 5 viewers per clinic.

| Quantity | Calculation | Result |
|---|---|---|
| Polling every 5 s | 10,000 / 5 | 2,000 requests/s (about 3.4× the 580 peak of the whole API) |
| Mean staleness of that poll | 5 / 2 | 2.5 s |
| Peak change events | 200,000 / 86,400 × 5 | ≈ 12/s |
| Peak pushed messages | 12 × 5 | ≈ 60/s |
| Heartbeat every 30 s | 10,000 / 30 | ≈ 333 small writes/s |
| Memory for idle SSE streams | 10,000 × ~13 KiB (section 8.3) | ≈ 127 MiB, a lower bound |

**Reconnect storm.** Four instances, one is replaced: 2,500 clients reconnect. Spread with random delay over 10 s: about 250/s. Without jitter they arrive together, each running authentication and a replay query.

## 8. Implementation examples

### 8.1 SSE with resume

```js
import http from 'node:http';

const log = []; // stands in for a durable table ordered by id
const clients = new Set();
const format = (e) => `id: ${e.id}\nevent: slot\ndata: ${JSON.stringify(e)}\n\n`;
function publish(data) {
  const event = { id: log.length + 1, ...data };
  log.push(event);
  for (const res of clients) res.write(format(event));
}

const server = http.createServer((req, res) => {
  const last = Number(req.headers['last-event-id'] ?? 0);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.write('retry: 100\n\n');
  for (const e of log.filter((x) => x.id > last)) res.write(format(e)); // replay, then go live
  clients.add(res);
  req.on('close', () => clients.delete(res));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;

async function read(lastId, count) {
  const abort = new AbortController();
  const res = await fetch(url, { signal: abort.signal, headers: { 'last-event-id': String(lastId) } });
  const ids = [];
  let buffer = '';
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const frames = buffer.split('\n\n');
    buffer = frames.pop();
    for (const f of frames) {
      const m = f.match(/^id: (\d+)$/m);
      if (m) ids.push(Number(m[1]));
    }
    if (ids.length >= count) break;
  }
  abort.abort();
  return ids;
}

setTimeout(() => { publish({ slot: 'A' }); publish({ slot: 'B' }); }, 50);
const first = await read(0, 2);
publish({ slot: 'C' }); // happens while the client is disconnected
publish({ slot: 'D' });
const resumed = await read(first.at(-1), 2);
console.log({ first, resumed });
server.closeAllConnections();
server.close();
```

Output: `{ first: [ 1, 2 ], resumed: [ 3, 4 ] }`.

The replay here is safe only because it is synchronous in one process. With a real database query, events published **during** the query can be lost or reordered: register for live events first, buffer them, query the backlog, then emit both in order without duplicates.

In NestJS, `@Sse()` returns an `Observable` of events; you still implement the cursor, authorization and replay.

### 8.2 Slow consumers

Run with the `ws` package. A client that stops reading, and a server that keeps sending 10 KB messages (30 MB in total):

| Messages sent | Server `bufferedAmount` |
|---|---|
| 1,000 | 6.0 MB |
| 2,000 | 16.0 MB |
| 3,000 | 26.1 MB |

Memory grows in the **server**. Bound it:

```ts
import type { WebSocket } from 'ws';

const MAX_BUFFERED_BYTES = 1_000_000; // judgment: tune from message size and client speed

export function sendOrDisconnect(socket: WebSocket, message: string): boolean {
  if (socket.readyState !== socket.OPEN) return false;
  if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
    socket.terminate(); // client reconnects and resumes from its cursor
    return false;
  }
  socket.send(message);
  return true;
}
```

The same applies to SSE: `res.write` returning `false` means the buffer is filling.

### 8.3 Measured idle cost

A Node 22 server holding 5,000 idle SSE streams over loopback grew by about 61–62 MiB of resident memory, **12–13 KiB per connection**. This excludes TLS, per-user state and much of the kernel's socket memory, so measure your own build before sizing.

### 8.4 A deadline does not undo work

With `@grpc/grpc-js`, a handler that commits after 300 ms, called with a 100 ms deadline:

```text
client: DEADLINE_EXCEEDED committed so far: 0
server committed anyway: 1
```

The client gave up; the server finished. Handlers should check for cancellation before side effects, and writes need an idempotency key, because a check can always lose the race.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Polling | Stateless, trivial to operate | Wasted requests, staleness |
| SSE | Simple push over plain HTTP | One direction, text, replay is yours |
| WebSocket | Low overhead both ways | Stateful servers, own protocol on top |
| gRPC | Typed contract, deadlines, streaming | Tooling, browser gap, balancing long connections |
| Push "changed", then refetch | Self-healing, one authorization path | Extra request, possible thundering herd |
| Push full data | Fewer round trips | Ordering, replay and per-field authorization |

**Recommendation for the clinic dashboard (a judgment):** SSE carrying small "day changed" events, refetch through the existing REST API with random delay, heartbeat below the proxy idle timeout, and a slow fallback poll. Commands stay as ordinary `POST`s. Move to WebSocket if the client needs frequent low-latency messages, such as live co-editing.

## 10. Failure scenarios

**A. Streams drop every minute.** A balancer idle timeout; AWS Application Load Balancer defaults to 60 s. *Fix:* application heartbeats (for example every 20–30 s) or a longer timeout.

**B. Events arrive in bursts, or never, behind a proxy.** Response buffering. *Fix:* disable it for the stream path.

**C. Deploy causes a database spike.** Every client reconnects and replays. *Fix:* drain gradually, jittered backoff, rate limit connection setup.

**D. Server memory climbs, then restarts.** Unbounded buffers for slow clients. *Fix:* bound and disconnect.

**E. Dashboard shows stale data silently.** The connection is half open. *Fix:* the client treats missing heartbeats as failure, reconnects and shows a "reconnecting" state.

**F. A user sees another clinic's events.** Subscription authorized by a client-supplied topic. *Fix:* derive permitted topics on the server from the identity.

## 11. Production considerations

- Watch open connections per instance, connect and disconnect rates, buffered bytes, event age at delivery, replay size.
- Raise file descriptor limits deliberately and test with realistic connection counts.
- Plan shutdown: stop accepting, tell clients to reconnect over a window, then close.
- Re-check authorization on a schedule or on revocation for long-lived sessions.
- Balance long connections by count, not request rate; new instances stay empty until clients reconnect.

## 12. Common mistakes

1. Choosing WebSockets for occasional server-to-client updates.
2. No resume story: "the socket is reliable because TCP is".
3. Not checking `Origin`.
4. Treating a deadline or timeout as rollback.
5. Holding the only copy of state in a gateway's memory.
6. Reusing protobuf field numbers.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose a style and justify it: order status page, multiplayer whiteboard, service-to-service price lookup, payment provider notifying you.
2. Explain what `Last-Event-ID` does and does not do.

**Level 2**
3. Turn 8.1 into a long polling endpoint with a cursor and a 25 s timeout.
4. Change 8.1 so the backlog comes from an async function with a 200 ms delay. Publish during the delay, show the bug, then fix it.

**Level 3**
5. After adding three more gateway instances, one old instance still holds 80% of connections. Why, and what are your options?
6. Users report missing calendar updates about once a week. Instrumentation shows publishes succeed. Where can messages still be lost?

**Level 4**
7. Design real-time updates for 100,000 concurrent dashboards: protocol, instance count with stated assumptions, backplane, sharding of topics, resume, deploys, authorization and observability. Include one ADR.

## 14. System design questions

1. Design typing indicators and message delivery for a chat. Which data may be lost?
2. When would you put gRPC between your services, and what must your platform support first?
3. How would you expose live updates to third-party integrators?

## 15. Interview preparation

**"SSE or WebSocket?"** Start from direction and frequency, then proxies, reconnect, authentication and operations. Say what happens to messages during a disconnect.

**"How do you scale WebSockets?"** Connections are state: L7 balancing, a backplane, bounded buffers, drain, jitter, and durable resume.

**"Why gRPC internally?"** Contract and deadlines, not only speed. Mention balancing and debugging costs.

## 16. Key takeaways

- Pick by direction, frequency, freshness and loss tolerance.
- No transport gives application-level delivery; sequence, store, replay, deduplicate.
- Every long connection consumes memory and needs heartbeats, limits and a drain plan.
- A cancelled or timed-out call may still have happened.
- The simplest style that meets the freshness target is usually right.

## References

- HTML Standard, Server-Sent Events: https://html.spec.whatwg.org/multipage/server-sent-events.html
- RFC 6455, WebSocket: https://www.rfc-editor.org/rfc/rfc6455
- RFC 8441 and RFC 9220, WebSocket over HTTP/2 and HTTP/3: https://www.rfc-editor.org/rfc/rfc8441 and https://www.rfc-editor.org/rfc/rfc9220
- gRPC documentation, deadlines: https://grpc.io/docs/guides/deadlines/
- gRPC-Web: https://github.com/grpc/grpc-web
- Protocol Buffers language guide: https://protobuf.dev/programming-guides/proto3/
- MDN, WebTransport: https://developer.mozilla.org/docs/Web/API/WebTransport_API
- AWS, Application Load Balancer attributes: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html
- OWASP, WebSocket Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html

**Source types:** RFCs and the HTML Standard define protocol behavior. Browser support and load balancer timeouts are vendor-specific and change. Section 7 is an estimate from assumptions; sections 8.1 to 8.4 are measurements from one sandbox. The decision flowchart, buffer limit and dashboard design are recommendations.

**Next:** Lesson 14 — Proxies, pooling, keep-alive, firewalls, packet loss, timeouts and retries.
