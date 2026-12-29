---
layout: default
title: "Lesson 85 — Discovery, inter-service calls, tracing, versioning and testing"
---
# Lesson 85 — Discovery, inter-service calls, tracing, versioning and testing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 84](84_service_boundaries_ownership.md)

**Phase:** 9 · **Prerequisites:** Lessons 67, 84 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What can a caller know after a timeout?
2. What carries a trace across services?
3. What is the independent deployment test?

<details markdown="1"><summary>Answers</summary>

1. Not whether the work happened.
2. Propagated context such as the `traceparent` header.
3. Can one team release today without releasing anything else?
</details>

## 1. Learning objectives

You will be able to:

- explain how a service finds healthy instances;
- choose synchronous or asynchronous communication;
- propagate deadlines and trace context;
- evolve a contract without lockstep releases;
- build a test strategy that does not need every service running.

## 2. Context and intuition

Inside a monolith a call either runs or throws. Across a network it can also be slow, repeated or unknown. Runtime coupling is what you must control: who has to be up, and fast, for whom.

## 3. Discovery and balancing

Instances come and go, so callers use a stable name.

| Mechanism | How | Watch |
|---|---|---|
| DNS | name resolves to addresses | caching, old addresses |
| Virtual service (Kubernetes) | stable IP, routed to ready pods | long-lived connections stick to one pod |
| Load balancer | one address in front | another hop |
| Registry with client balancing | client picks an instance | client library complexity |
| Service mesh | proxies handle routing and mTLS | operational weight |

With HTTP/2 or gRPC, one long connection can carry most traffic to one instance if balancing happens only per connection.

## 4. Calls and deadlines

```mermaid
sequenceDiagram
  participant C as Client
  participant B as Booking
  participant P as Pricing
  participant Q as Queue
  C->>B: book (budget 300 ms)
  B->>B: own work 100 ms
  B->>P: price (remaining budget, trace context)
  alt enough time
    P-->>B: amount
  else not enough
    P-->>B: refuse without starting
  end
  B->>Q: AppointmentBooked (trace context)
  B-->>C: result
```

**Failure points:** pricing slow or down, a timeout after work was done, a publish that fails (use the outbox).

Rules:

- Pass a **deadline**, not a fresh timeout at every hop. [gRPC](https://grpc.io/docs/guides/deadlines/) supports deadlines; over HTTP you define the convention.
- Send a duration between machines, to avoid clock differences. The lab does that and ignores network transit time.
- Retry only safe or idempotent operations, at one layer, with a budget.
- Use events when the caller does not need the answer now.
- Every call needs authentication and authorization; the internal network is not trust.

## 5. Implementation lab

Real HTTP on localhost with Node; the registry is a `Map`.

```js
import http from 'node:http';
import { randomBytes } from 'node:crypto';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const serve = (handler) => new Promise((ok) => {
  const s = http.createServer(async (req, res) => {
    const [status, body] = await handler(req);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  s.listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}` }));
});

const log = [];
let pricingDelay = 30, work = 0;
const pricing = await serve(async (req) => {
  const left = Number(req.headers['x-budget-ms'] ?? Infinity);
  log.push(['pricing', req.headers.traceparent.split('-')[1].slice(0, 8), left]);
  if (left < pricingDelay) return [504, { error: 'not enough time, not started' }];
  await sleep(pricingDelay); work++;
  return [200, { amount: 80000, currency: 'COP' }];
});
const registry = new Map([['pricing', pricing.url]]); // stands in for DNS or a registry

async function call(service, { trace, deadline }) {
  const left = deadline - Date.now();
  const res = await fetch(registry.get(service), {
    signal: AbortSignal.timeout(Math.max(1, left)),
    headers: { traceparent: `00-${trace}-${randomBytes(8).toString('hex')}-01`, 'x-budget-ms': String(left) },
  });
  return [res.status, await res.json()];
}

async function book(budget, spentFirst) {
  const ctx = { trace: randomBytes(16).toString('hex'), deadline: Date.now() + budget };
  await sleep(spentFirst); // the caller's own work
  try {
    const [status] = await call('pricing', ctx);
    const [, traceAtCallee, left] = log.at(-1);
    console.log(`budget ${budget}ms, own work ${spentFirst}ms -> ${status}, callee saw ${left <= budget - spentFirst + 5 ? '<=' : '>'} ${budget - spentFirst}ms, same trace: ${ctx.trace.startsWith(traceAtCallee)}`);
  } catch (e) { console.log(`budget ${budget}ms -> ${e.name}`); }
}
await book(300, 100);
await book(120, 100);
console.log('pricing jobs actually done:', work);
pricing.s.close();

// Consumer contract: check only what this consumer reads
const contract = { amount: (v) => Number.isInteger(v), currency: (v) => ['COP', 'USD'].includes(v) };
const verify = (name, response) => {
  const broken = Object.entries(contract).filter(([k, ok]) => !ok(response[k])).map(([k]) => k);
  console.log(name.padEnd(22), broken.length ? `BREAKS: ${broken.join(', ')}` : 'compatible');
};
console.log();
verify('add a field', { amount: 80000, currency: 'COP', tax: 0 });
verify('rename amount', { total: 80000, currency: 'COP' });
verify('amount as string', { amount: '80000', currency: 'COP' });
verify('new currency value', { amount: 20, currency: 'MXN' });
verify('amount now in cents', { amount: 8000000, currency: 'COP' });
```

Output:

```
budget 300ms, own work 100ms -> 200, callee saw <= 200ms, same trace: true
budget 120ms, own work 100ms -> 504, callee saw <= 20ms, same trace: true
pricing jobs actually done: 1

add a field            compatible
rename amount          BREAKS: amount
amount as string       BREAKS: amount
new currency value     BREAKS: currency
amount now in cents    compatible
```

Read it: with 100 ms already spent, only about 20 ms remained, so pricing refused and did no work. The same trace id reached the callee. The last line is the warning: **a change of meaning passed the shape check.**

## 6. Versioning

Prefer compatible change over a new version.

| Change | Usually safe? |
|---|---|
| Add optional response field | yes, if readers ignore unknown fields |
| Add required request field | no |
| Remove or rename | no |
| Add an enum value | risky; readers may reject it |
| Change unit or meaning | no, even if types match |

For a breaking change: add `amountMinor` beside `amount`, move consumers, measure that the old field is unused, then remove it. That is expand–contract (Lesson 82) for APIs. Events need more care, because old messages can be replayed.

## 7. Testing

```mermaid
flowchart TB
  U[Many unit tests<br/>domain rules] --> I[Integration tests<br/>real database, one service]
  I --> C[Contract tests<br/>consumer expectations verified by provider]
  C --> E[Few end-to-end tests<br/>critical journeys]
  E --> P[Production checks<br/>canary, synthetic requests]
```

In [consumer-driven contracts](https://martinfowler.com/articles/consumerDrivenContracts.html), consumers state what they rely on and the provider verifies it in its own pipeline. [Pact](https://docs.pact.io/) is one tool. Contracts check interaction shape and examples, not business correctness, so add tests for units and meaning.

## 8. In NestJS (not run)

```ts
const res = await fetch(`${this.pricingUrl}/prices/${serviceId}`, {
  signal: AbortSignal.timeout(ctx.remainingMs()),
  headers: { authorization: `Bearer ${await this.tokens.forAudience('pricing')}` },
});
if (!res.ok) throw new PricingUnavailable(res.status);
const price = PriceSchema.parse(await res.json()); // validate, ignore unknown fields
```

OpenTelemetry HTTP instrumentation can propagate trace context for you.

## 9. Failure scenario: the new enum value

Scheduling adds `rescheduled`. Billing's strict schema rejects the event, retries it, and it blocks the partition. Fix: decide how unknown values behave (park and alert, not crash), upgrade readers first, then produce the value.

## 10. Trade-offs, production and mistakes

| Choice | Gains | Pays |
|---|---|---|
| Synchronous call | immediate answer | shares availability and latency |
| Event | decoupled in time | delay, duplicates |
| Service mesh | uniform policy | complexity |
| Many end-to-end tests | confidence in flows | slow and flaky |

In production, track each dependency's rate, errors and duration, and know who consumes each field. Common mistakes: no deadline; retries at every layer; shared client models that force joint releases; `/v2` for every change; only end-to-end tests.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For five calls in a system you know, write timeout, retry and fallback.

**Level 2.** Extend the lab with one retry that respects the remaining budget.

**Level 3.** Write a contract test for `AppointmentCompleted`, including an unknown field and an unknown status.

**Level 4.** Plan a breaking price-format change across three consumers, one of them a mobile app.

## 12. System design questions

1. A call chain is five services deep. What would you change?
2. How do you know a field can be removed?
3. When is a service mesh justified?

## 13. Interview preparation

For any arrow in a diagram, be ready to say: how it finds the target, the timeout, the retry rule, what happens when it fails and how it can change.

## 14. Key takeaways

- Stable names, healthy targets.
- One deadline across the chain.
- Compatible by default.
- Shape tests do not prove meaning.

## References

- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [gRPC deadlines](https://grpc.io/docs/guides/deadlines/)
- [Consumer-driven contracts](https://martinfowler.com/articles/consumerDrivenContracts.html)
- [Tolerant Reader](https://martinfowler.com/bliki/TolerantReader.html)
- [Pact documentation](https://docs.pact.io/)

**Source types:** `traceparent` is a W3C standard; the budget header `x-budget-ms` is invented for this lab; the testing shape is convention; the lab was run; the NestJS code was not.

**Next:** Lesson 86 — Anti-patterns, organization and monolith migration.
