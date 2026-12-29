---
layout: default
title: "Lesson 62 — Case study: webhook delivery platform"
---
# Lesson 62 — Case study: webhook delivery platform

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 61](61_case_study_job_processing.md)

**Phase:** 6 — Messaging and event-driven systems (case study) · **Prerequisites:** Lessons 56 and 57 · **Study time:** 6–8 hours

---

## 0. Retrieval warm-up

1. How do you publish an event without a dual write?
<details markdown="1"><summary>Answer</summary>Outbox or log capture (Lesson 57).</details>

{:start="2"}
2. What does one poison message do to a shared queue?
<details markdown="1"><summary>Answer</summary>It can block or slow everything behind it (Lesson 56).</details>

{:start="3"}
3. Why can a sender never promise exactly-once delivery?
<details markdown="1"><summary>Answer</summary>A lost acknowledgement forces a resend (Lesson 52).</details>

Spend 20 minutes designing it first: your customers give you URLs, and you must tell them when a booking changes.

## 1. Learning objectives

You will be able to deliver to receivers you do not control, sign and verify messages, defend against server-side request forgery and isolate slow endpoints.

## 2. Requirements

**Functional:** register endpoints and event types; deliver, retry, show attempts, redeliver manually; rotate secrets.

**Non-functional (assumed):** first attempt within 10 s for healthy endpoints; at-least-once for up to 3 days; one bad endpoint does not delay others; no access to internal networks.

**Not promised:** exactly-once, or global order.

## 3. Estimation

All assumed: 200,000 appointments/day × 2 events × 1.5 endpoints = 600,000 deliveries/day ≈ 7/s, say 35/s at peak. Healthy responses of 0.3 s need about 10 slots. If 10% of deliveries hang for a 20 s timeout: 3.5/s × 20 = **70 slots** just waiting. Slow receivers, not volume, set capacity.

## 4. Design

```mermaid
flowchart LR
  B["Booking transaction"] --> O[("outbox")]
  O --> F["Fan-out: one delivery per endpoint"]
  F --> D[("delivery table")]
  D --> S["Dispatcher: per-endpoint limits"]
  S --> W["Workers in isolated network"]
  W --> EG["Egress filter"]
  EG --> C["Customer endpoint"]
  W --> H[("attempt history")]
```

Responsibilities: fan-out creates an independent delivery per endpoint; the dispatcher enforces fairness; workers sign and send; the egress filter refuses forbidden addresses. Failure points: slow or failing receivers, a hostile URL, a lost response (duplicate), a fan-out crash and a huge tenant filling the queue.

```sql
CREATE TABLE delivery (
  id            uuid PRIMARY KEY,        -- sent as webhook-id, same on every retry
  event_id      uuid NOT NULL,
  endpoint_id   uuid NOT NULL,
  state         text NOT NULL CHECK (state IN ('pending','sending','succeeded','exhausted','disabled')),
  attempts      int NOT NULL DEFAULT 0,
  next_at       timestamptz NOT NULL,
  UNIQUE (event_id, endpoint_id)
);
CREATE INDEX ON delivery (next_at) WHERE state = 'pending';
```

### 4.1 The contract

The Standard Webhooks specification is a good model: headers `webhook-id`, `webhook-timestamp` and `webhook-signature`; HMAC-SHA256 over `id.timestamp.body`; several signatures allowed during secret rotation; an Ed25519 option. It recommends multi-day exponential backoff with jitter, a 15–30 s timeout, no redirect following, disabling on `410`, and slowing down on `429`, `502` and `504`.

Tell receivers: verify on the **raw bytes**, check the timestamp, acknowledge fast, process later, deduplicate by ID, and do not rely on order. Include the aggregate version so they can ignore stale events.

```mermaid
sequenceDiagram
  participant W as Worker
  participant C as Customer
  W->>C: POST signed event
  C->>C: verify, store id durably
  C--xW: 200 lost
  W->>C: retry, same id, new timestamp and signature
  C->>C: id already seen
  C-->>W: 200
```

## 5. SSRF

A customer can register `http://169.254.169.254/` or a name that resolves to your database. Defenses, together:

- Require HTTPS and allow only expected ports.
- Resolve the name, check **every** address, and connect to the address you checked (DNS can change between check and use).
- Do not follow redirects.
- Send from a network segment with no route to internal services.
- Do not show response bodies to customers without limits.

## 6. Labs

### 6.1 Signatures and address checks

```js
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';

// --- 1. Sign and verify (modelled on the Standard Webhooks symmetric scheme)
const secret = Buffer.from('demo-secret-32-bytes-long-000000');
const sign = (id, ts, body) => 'v1,' + createHmac('sha256', secret).update(`${id}.${ts}.${body}`).digest('base64');

const seen = new Set();                                   // a real receiver persists this
function verify({ id, ts, signature, rawBody }, now) {
  if (Math.abs(now - ts) > 300) return 'rejected: stale timestamp';
  const want = Buffer.from(sign(id, ts, rawBody)), got = Buffer.from(signature);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return 'rejected: bad signature';
  if (seen.has(id)) return 'duplicate: acknowledge, do nothing';
  seen.add(id);
  return 'accepted';
}
const now = 1_800_000_000, raw = '{"type": "booking.confirmed", "amount": 1.0}';
const msg = { id: 'msg_1', ts: now, rawBody: raw, signature: sign('msg_1', now, raw) };
console.log('genuine          ', verify(msg, now));
console.log('delivered again  ', verify(msg, now + 10));
console.log('replayed 1h later', verify(msg, now + 3600));
console.log('tampered body    ', verify({ ...msg, rawBody: raw.replace('1.0', '9.0') }, now));
console.log('re-serialized    ', verify({ ...msg, rawBody: JSON.stringify(JSON.parse(raw)) }, now));

// --- 2. Refuse destinations inside your own network (SSRF)
const blocked = new BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]])
  blocked.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]])
  blocked.addSubnet(ip, bits, 'ipv6');
const allowed = (ip) => isIP(ip) !== 0 && !blocked.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6');

for (const ip of ['93.184.215.14', '127.0.0.1', '169.254.169.254', '10.1.2.3', '::1', '::ffff:127.0.0.1', 'fd00::5'])
  console.log(`${ip.padEnd(18)} ${allowed(ip) ? 'allow' : 'block'}`);
const naive = (url) => !/localhost|127\.0\.0\.1/.test(url);
console.log('naive string check on http://2130706433/ ->', naive('http://2130706433/') ? 'allow' : 'block',
  '| URL parser says the host is', new URL('http://2130706433/').hostname);
```

```text
genuine           accepted
delivered again   duplicate: acknowledge, do nothing
replayed 1h later rejected: stale timestamp
tampered body     rejected: bad signature
re-serialized     rejected: bad signature
93.184.215.14      allow
127.0.0.1          block
169.254.169.254    block
10.1.2.3           block
::1                block
::ffff:127.0.0.1   block
fd00::5            block
naive string check on http://2130706433/ -> allow | URL parser says the host is 127.0.0.1
```

- **Re-serialized** JSON fails: `1.0` became `1`. Frameworks that parse first must keep the raw body.
- The string filter allowed `127.0.0.1` written as an integer.
- The address list is a teaching subset, not complete, and this code does not resolve DNS or connect.

### 6.2 Isolation

```js
// 100 delivery slots, 50 events/s to each of 2 endpoints. One answers in 0.1 s, the other hangs until a 30 s timeout.
function run(name, perEndpointCap) {
  const eps = [{ name: 'healthy', dur: 1, queue: 0, busy: [], done: 0 }, { name: 'hanging', dur: 300, queue: 0, busy: [], done: 0 }];
  for (let t = 0; t < 1200; t++) {                                  // 120 s in 100 ms ticks
    for (const e of eps) { e.queue += 5; const n = e.busy.filter((x) => x <= t).length; e.done += n; e.busy = e.busy.filter((x) => x > t); }
    let free = 100 - eps.reduce((s, e) => s + e.busy.length, 0);
    for (let progressed = true; free > 0 && progressed;) {          // round robin over endpoints with work
      progressed = false;
      for (const e of eps) if (free > 0 && e.queue > 0 && e.busy.length < perEndpointCap) { e.queue--; e.busy.push(t + e.dur); free--; progressed = true; }
    }
  }
  console.log(`${name.padEnd(22)} healthy endpoint: ${eps[0].done} delivered, backlog ${eps[0].queue}`);
}
run('shared slots', 100);
run('cap of 20 per endpoint', 20);
```

```text
shared slots           healthy endpoint: 1515 delivered, backlog 4484
cap of 20 per endpoint healthy endpoint: 5995 delivered, backlog 0
```

With shared slots the hanging endpoint took the capacity and the **healthy** customer fell thousands behind. A per-endpoint cap removed the backlog.

**Extend:** add 50 hanging endpoints. A per-endpoint cap alone is no longer enough: add a separate slow pool or a circuit breaker.

## 7. Failure scenarios

| Scenario | Response |
|---|---|
| Endpoint down for days | Backoff, then `exhausted`; notify owner; offer redelivery |
| Endpoint always failing | Disable after a stated policy, with notice |
| Recovery after outage | Rate-limit the backlog so you do not overwhelm them |
| Secret leaked | Rotate with both signatures for an overlap |
| Fan-out crashes halfway | Unique `(event_id, endpoint_id)` makes it repeatable |
| Order violated by retries | Documented; receivers use versions |

## 8. Trade-offs and alternatives

| Choice | Gains | Pays |
|---|---|---|
| Thin payload, receiver fetches | Less data exposed, always current | Extra API load |
| Full payload | Simple for receivers | Data spread, stale on retry |
| Strict order per endpoint | Easier receivers | One failure blocks all later events |
| Buy a webhook service | Less to build | Cost, data sharing |

## 9. Production considerations

- Per-endpoint success rate, latency and backlog, visible to the customer.
- Encrypt stored secrets; show them once where possible.
- Retention for payloads and attempts, with minimal personal data.
- Redelivery and replay tools with rate limits and audit.

## 10. Common mistakes

- Sending inline from the request that changed the data.
- Signing without a timestamp.
- Comparing signatures with `===`.
- One queue for all customers.
- Treating any response as success.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Why sign the ID and timestamp with the body?

**Level 2 — Apply.** Design a 3-day retry schedule with jitter and list the delays.

**Level 3 — Implement.** A NestJS receiver with raw-body verification and an inbox table; then a sender that pins the resolved address.

**Level 4 — Architect.** Write the public webhook documentation: guarantees, retries, security, versioning and deprecation.

## 12. System design questions

1. How do you stop one tenant consuming all dispatch capacity?
2. What do you promise about order, and why?
3. How would a receiver recover events missed during a week-long outage?

## 13. Interview preparation

**"Design webhooks."** Cover fan-out, at-least-once, retries, signatures, SSRF, isolation and customer visibility. Say early what you will not promise.

## 14. Key takeaways

- Receivers are untrusted and unreliable.
- Isolation per endpoint protects everyone else.
- Sign exact bytes with a time.
- The delivery contract is part of your API.

## 15. References

- Standard Webhooks specification: https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md
- OWASP, SSRF prevention: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- GitHub, validating webhook deliveries: https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
- Stripe, webhooks: https://docs.stripe.com/webhooks
- Node.js, `net.BlockList`: https://nodejs.org/api/net.html#class-netblocklist

**Source types:** Standard Webhooks is a community specification, not an internet standard. Labs are local models run on Node 22; no requests were sent to external endpoints. Figures are assumptions; the 5-minute tolerance is a choice made here.

**Next:** Lesson 63 — Review 6: lost and duplicated messages.
