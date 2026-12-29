---
layout: default
title: "Lesson 22 — GraphQL, gRPC, event interfaces, gateways and BFF"
---
# Lesson 22 — GraphQL, gRPC, event interfaces, gateways and BFF

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 21](21_idempotency_versioning_contracts.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lessons 13 and 21 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. A gRPC call ends with `DEADLINE_EXCEEDED`. Did the server do the work?
<details markdown="1"><summary>Answer</summary>Unknown. It may have committed (Lesson 13).</details>

{:start="2"}
2. Why do consumers of events need to be idempotent?
<details markdown="1"><summary>Answer</summary>Messages can be delivered more than once (Lesson 19).</details>

{:start="3"}
3. Name a change that passes schema validation and still breaks clients.
<details markdown="1"><summary>Answer</summary>A change of meaning, such as local time becoming UTC (Lesson 21).</details>

## Learning objectives

- Choose between REST, GraphQL, gRPC and events from the consumers' needs.
- Recognize and fix the GraphQL N+1 problem.
- Say what belongs in a gateway, in a BFF and in a service.
- Design aggregation that survives a slow dependency.

## 1. Context

One backend serves a web app, a mobile app, partner integrations and internal workers. They differ in network quality, release speed and data needs. One interface style rarely suits all four.

## 2. Intuition

- **REST:** a catalogue of documents at known addresses.
- **GraphQL:** you fill in a form saying exactly which fields you want.
- **gRPC:** calling a function that happens to run elsewhere.
- **Events:** posting a notice that something happened; you do not know who reads it.

## 3. Choosing a style

| | REST/HTTP | GraphQL | gRPC | Events |
|---|---|---|---|---|
| Good fit | Public and partner APIs | Varied screens over connected data | Internal service calls | Reactions, fan-out, decoupling in time |
| Contract | OpenAPI | Schema | `.proto` | AsyncAPI, payload schemas |
| Caller waits | Yes | Yes, except subscriptions | Yes, or streams | No |
| HTTP caching | Natural for `GET` | Needs extra design | Not typical | Not applicable |
| Browser support | Native | Native over HTTP | Needs gRPC-Web or a proxy | Through SSE, WebSocket or webhooks |
| Main cost | Over- or under-fetching | Query cost control | Tooling, debugging | Eventual consistency, tracing |

These are tendencies, not laws. Start from **who consumes, who controls their releases, and whether the caller needs the answer now**.

## 4. GraphQL

A typed schema; the client selects fields; **resolvers** produce them. The current specification edition at the time of writing is September 2025. Serving it over HTTP has a separate specification that is still a draft, so check how your server reports errors: a response can carry both `data` and `errors`, and monitoring that reads only status codes can miss failures.

### 4.1 The N+1 problem

A list resolver runs one query; then each item's nested field runs another.

```mermaid
flowchart LR
  Q["appointments query"] --> L["1 query: 50 rows"]
  L --> N["naive: 50 patient queries"]
  L --> B["batched: 1 query for the distinct ids"]
```

```js
import { buildSchema, graphql } from 'graphql';
import DataLoader from 'dataloader';

const schema = buildSchema(`
  type Patient { id: ID!, name: String! }
  type Appointment { id: ID!, patient: Patient! }
  type Query { appointments: [Appointment!]! }
`);

let queries = 0;
const db = {
  appointments: async () => { queries++; return Array.from({ length: 50 }, (_, i) => ({ id: i + 1, patientId: (i % 40) + 1 })); },
  patient: async (id) => { queries++; return { id, name: `P${id}` }; },
  patients: async (ids) => { queries++; return ids.map((id) => ({ id, name: `P${id}` })); },
};

async function run(loadPatient) {
  queries = 0;
  const rootValue = {
    appointments: async () => (await db.appointments()).map((a) => ({ id: a.id, patient: () => loadPatient(a.patientId) })),
  };
  const result = await graphql({ schema, rootValue, source: '{ appointments { id patient { name } } }' });
  if (result.errors) throw result.errors[0];
  return queries;
}

console.log('naive', await run((id) => db.patient(id)));
const loader = new DataLoader((ids) => db.patients(ids)); // one per request
console.log('dataloader', await run((id) => loader.load(id)));
```

**Measured** (graphql 17, dataloader 2, in-memory fake database counting calls): `naive 51`, `dataloader 2`. This counts round trips, not latency.

A DataLoader batches and caches. Create **one per request**: a shared one can serve one tenant's data to another, or serve stale rows.

### 4.2 Protecting the server

Clients compose queries, so one request can be very expensive. Use pagination with a maximum on every list, depth and cost limits, timeouts, and **persisted queries** (only known operations) for your own clients. Authorization belongs where data is loaded, not only at the single `/graphql` endpoint.

## 5. gRPC

Covered mechanically in Lesson 13. Architecturally:

- **Gains:** generated clients, compact binary messages, streaming, deadlines that can propagate.
- **Compatibility:** field numbers are the contract. Never reuse one; mark removed numbers `reserved`.
- **Watch:** long-lived HTTP/2 connections can pin traffic to one instance behind a connection-level load balancer. Use request-level (L7) or client-side balancing.

## 6. Event interfaces

An event is an API: other teams depend on its shape and meaning.

```json
{
  "specversion": "1.0",
  "id": "evt-7f3a",
  "source": "/clinics/42/booking",
  "type": "com.example.appointment.booked.v1",
  "time": "2026-12-28T14:00:00Z",
  "data": { "appointmentId": "a1", "slotId": "s9" }
}
```

This envelope follows **CloudEvents 1.0**. **AsyncAPI** (3.x) describes channels and messages, as OpenAPI does for HTTP.

Decide and document: delivery guarantee (assume at-least-once), ordering scope (usually per key, if any), how much data the event carries, retention and replay, and compatibility rules. Publish facts in the past tense; a "please do X" message is a command and has one intended handler.

**Webhooks** are events delivered by HTTP to systems you do not control: sign them, include a timestamp and event id, retry with backoff, and offer a way to replay. Customer-supplied URLs are a server-side request forgery risk, so block internal addresses.

## 7. Gateways and BFF

```mermaid
flowchart TB
  W[Web] --> G
  M[Mobile] --> G
  P[Partners] --> G
  G["Gateway: TLS, routing, coarse auth, rate limits"] --> BW["Web BFF"]
  G --> BM["Mobile BFF"]
  G --> API["Public API"]
  BW --> S1[Booking]
  BM --> S1
  API --> S1
  BM --> S2[Notifications]
```

| Component | Does | Should not do | Fails how |
|---|---|---|---|
| Gateway | Cross-cutting edge policy | Business rules | Outage or bad config affects everything |
| BFF | Shape and aggregate data for one client, owned by that client's team | Own domain rules or data | Duplication between BFFs |
| Service | Domain rules and data | Care which screen calls it | Slow or unavailable dependency |

A Next.js server layer is often already a web BFF. A **monolith with modules** needs none of this until consumers really diverge.

### 7.1 Aggregation with partial failure

```js
const call = (ms, value, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms, value);
  signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
});

export async function home(services, budgetMs) {
  const signal = AbortSignal.timeout(budgetMs);
  const [appointments, unread] = await Promise.allSettled([services.appointments(signal), services.unread(signal)]);
  if (appointments.status === 'rejected') throw appointments.reason; // essential
  return { appointments: appointments.value, unread: unread.status === 'fulfilled' ? unread.value : null };
}

const started = performance.now();
const out = await home({ appointments: (s) => call(80, ['a1'], s), unread: (s) => call(2000, 3, s) }, 300);
console.log(JSON.stringify(out), Math.round(performance.now() - started), 'ms');
```

**Run:** `{"appointments":["a1"],"unread":null} 302 ms`. The optional call would take 2 s; the response leaves at the 300 ms budget with that part marked unknown. Essential parts fail the request. `null` must mean "unknown", not zero.

A real implementation passes the signal to `fetch`, and the downstream service should also stop work.

## 8. Quantitative example

**Assumption:** a screen needs 4 sequential calls, client–server round trip 150 ms, each call 30 ms of server time.

- From the client: 4 × (150 + 30) = **720 ms**.
- Through a BFF, calls still sequential, internal round trip 2 ms: 150 + 4 × (2 + 30) = **278 ms**.
- Independent calls in parallel: 150 + 2 + 30 = **182 ms**.

The BFF helps because it moves chatter to a fast network. If the client could already call in parallel, the gain is much smaller. Fan-out also amplifies tail latency: with 4 independent dependencies each slow 1% of the time, about 1 − 0.99⁴ ≈ **3.9%** of responses hit at least one.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| GraphQL | Flexible reads, one schema | Cost control, caching, authorization detail |
| gRPC internally | Typed, efficient | Harder inspection, browser gap |
| Events | Temporal decoupling | Harder to trace and reason about |
| Gateway | Consistent policy | Another hop and shared failure point |
| BFF per client | Client teams move fast | More deployables |

## 10. Failure scenarios

**A. One query takes down the database.** Deeply nested GraphQL. *Fix:* cost limits, page maximums, persisted queries.

**B. One gRPC instance is hot.** Connections are balanced, requests are not. *Fix:* L7 or client-side balancing.

**C. Consumer breaks on a renamed event field.** *Fix:* schema compatibility checks and versioned types.

**D. Gateway becomes a second monolith.** Teams queue to change routing logic. *Fix:* keep business rules out.

**E. Home screen is down because a badge service is.** *Fix:* classify essential and optional; time-box optional.

## 11. Production considerations

- Propagate trace ids, identity and deadlines across every hop.
- Services still authorize; do not trust a request merely because it passed the gateway.
- For GraphQL, record operation name, duration and errors per operation.
- Catalogue events with an owner and known consumers.

## 12. Common mistakes

1. Picking a style by fashion.
2. A DataLoader shared across requests.
3. Events used as hidden synchronous calls.
4. Domain logic in the BFF or gateway.
5. Exposing database tables as the GraphQL schema.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Pick a style for: partner booking API; reminder after booking; billing asking pricing for a quote; mobile dashboard. Justify each.

**Level 2**
2. Build the N+1 example against PostgreSQL with `WHERE id = ANY($1)`. Measure both versions.
3. Extend `home()` so that a failed essential call cancels the other call.

**Level 3**
4. Mobile is slow on 3G and web is fine. Which evidence would you collect before proposing a BFF?

**Level 4**
5. Write an ADR choosing interfaces for the clinic SaaS: web, mobile, partners, internal modules, webhooks. State what would make you revisit it.

## 14. System design questions

1. Design webhooks for 2,000 clinics where one receiver is down for two days.
2. Three teams want one GraphQL API. Who owns the schema, and how do you prevent breaking changes?

## 15. Interview preparation

**"REST or GraphQL?"** Ask about consumers, data shape, caching and operational skill. Name what each costs.

**"What is a BFF, and how is it different from a gateway?"** Client-specific composition versus shared edge policy.

## 16. Key takeaways

- Choose from consumer needs, and mix styles deliberately.
- Events and schemas are APIs with compatibility duties.
- Batch per request.
- Gateways hold policy, BFFs shape data, services own rules.
- Decide in advance which parts of a response are optional.

## References

- GraphQL specification: https://spec.graphql.org/
- GraphQL over HTTP (working draft): https://graphql.github.io/graphql-over-http/draft/
- DataLoader: https://github.com/graphql/dataloader
- gRPC documentation: https://grpc.io/docs/
- Protocol Buffers, updating a message type: https://protobuf.dev/programming-guides/proto3/#updating
- CloudEvents: https://github.com/cloudevents/spec
- AsyncAPI: https://www.asyncapi.com/docs/reference/specification/latest
- Sam Newman, Backends for Frontends: https://samnewman.io/patterns/architectural/bff/

**Source types:** specifications are standards, except where marked draft. BFF and gateway are conventions. Latency figures in section 8 are assumptions; section 4 and 7 results come from one sandbox. Recommendations are judgment.

**Next:** Lesson 23 — Authentication, authorization and rate limiting at the API edge.
