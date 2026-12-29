---
layout: default
title: "Lesson 42 — Case study: distributed rate limiter"
---
# Lesson 42 — Case study: distributed rate limiter

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 41](41_load_testing_profiling.md)

**Phase:** 4 — Traffic, capacity and scale (case study) · **Prerequisites:** Lessons 23, 34 and 37–41 · **Study time:** 4–6 hours

---

## 0. Retrieval warm-up

Spend 20 minutes designing it first: requirements, algorithm, where state lives, what happens when it fails.

1. Why does a fixed window allow double bursts?
<details markdown="1"><summary>Answer</summary>Requests on both sides of a boundary count in different windows (Lesson 23).</details>

{:start="2"}
2. What is the relief for one hot key?
<details markdown="1"><summary>Answer</summary>Local caching or splitting the key, not more shards (Lesson 34).</details>

{:start="3"}
3. Why set a short timeout on a dependency in the request path?
<details markdown="1"><summary>Answer</summary>Otherwise its slowness becomes yours and holds resources (Lesson 40).</details>

## Learning objectives

- Turn a vague need into requirements with tolerances.
- Trade accuracy for latency and availability explicitly.
- Define behavior when the limiter fails.

## 1. Requirements

**Functional:** limits per tenant, per user and per expensive operation; bursts allowed; `429` with `Retry-After`; limits changeable without deploy.

| Quality (assumed) | Target |
|---|---|
| Added latency | p99 under 5 ms |
| Accuracy | A small overshoot or undershoot is acceptable for fairness limits |
| Availability | Limiter failure must not take the API down |
| Exceptions | Login attempts and paid SMS sends need strict limits |

The first clarifying question is **what the limit protects**: fairness, capacity, money or security. Each tolerates error differently.

## 2. Estimation

**Assumption:** 580 req/s peak today, design for 20,000 req/s; 2 limit checks per request; 100,000 active keys; about 200 bytes per key.

- Central checks: **40,000/s** at design peak.
- State: 100,000 × 200 B = **20 MB**. Memory is trivial; round trips and hot keys are the issue.

## 3. Options

| Design | Accuracy | Latency | Failure |
|---|---|---|---|
| Local only, limit ÷ N | Poor with uneven traffic | None | Independent |
| Central, per request | High | One round trip | Shared dependency |
| Central with local leases | Bounded error | Mostly none | Degrades gradually |
| At the gateway or edge | Product-dependent | Low | Vendor behavior |

```mermaid
flowchart LR
  C[Client] --> G["Edge: coarse IP limit"]
  G --> A1["API instance + local lease"]
  G --> A2["API instance + local lease"]
  A1 --> R[("Redis: token buckets")]
  A2 --> R
  Cfg["Limit configuration"] -.-> A1
  Cfg -.-> A2
```

## 4. Core implementation

```js
// Take `want` tokens (or as many as are available). Time comes from Redis, not from app clocks.
export const SCRIPT = `
local capacity, rate, want = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local t = redis.call('TIME')
local now = tonumber(t[1]) + tonumber(t[2]) / 1000000
local s = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local tokens = tonumber(s[1]) or capacity
local at = tonumber(s[2]) or now
tokens = math.min(capacity, tokens + math.max(0, now - at) * rate)
local granted = math.min(want, math.floor(tokens))
redis.call('HSET', KEYS[1], 'tokens', tokens - granted, 'at', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(capacity / rate * 1000) + 1000)
local retry = 0
if granted == 0 then retry = math.ceil((1 - tokens) / rate * 1000) end
return { granted, retry }`;

export const take = async (redis, key, capacity, rate, want = 1) => {
  const [granted, retryMs] = await redis.eval(SCRIPT, {
    keys: [key], arguments: [capacity, rate, want].map(String) });
  return { granted, retryMs };
};

// Each instance borrows a batch and spends it locally. Fewer round trips, less exactness.
export function leased(redis, key, capacity, rate, batch, stats) {
  let local = 0, pending = null, blockedUntil = 0;
  return async function allow() {
    while (local === 0) {
      if (Date.now() < blockedUntil) return false; // remember a refusal instead of asking again
      pending ??= (stats.calls++, take(redis, key, capacity, rate, batch))
        .then((r) => {
          local += r.granted;
          if (r.granted === 0) blockedUntil = Date.now() + r.retryMs;
          return r.granted;
        }).finally(() => (pending = null));
      if ((await pending) === 0) return false;
    }
    local--;
    return true;
  };
}
```

The script runs atomically in Redis, so no other command interleaves. It uses the server's clock, avoiding disagreement between app clocks. All keys a script touches must be declared, and in a cluster must share a hash slot.

```js
import { createClient } from 'redis';
import { take, leased } from './limiter.mjs';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
await redis.flushDb();

const r = await Promise.all(Array.from({ length: 1000 }, () => take(redis, 'rl:a', 100, 0.001)));
console.log('exact: allowed', r.filter((x) => x.granted).length, 'of 1000, Retry hint', r.at(-1).retryMs > 0);

for (const batch of [1, 10, 50]) {
  await redis.flushDb();
  const stats = { calls: 0 };
  const instances = Array.from({ length: 4 }, () => leased(redis, 'rl:b', 100, 0.001, batch, stats));
  let allowed = 0;
  for (let i = 0; i < 1000; i++) if (await instances[i % 4]()) allowed++;
  console.log(`batch ${batch}: allowed ${allowed}, redis calls ${stats.calls}`);
}

// Stranded tokens: an instance borrows, then receives no more traffic.
await redis.flushDb();
const stats = { calls: 0 };
const idle = leased(redis, 'rl:c', 100, 0.001, 50, stats), busy = leased(redis, 'rl:c', 100, 0.001, 50, stats);
await idle();
let allowed = 1;
for (let i = 0; i < 200; i++) if (await busy()) allowed++;
console.log('one idle instance holding a lease: allowed', allowed, 'of a budget of 100');
await redis.close();
```

**Run** (Redis 7.0.15):

| Case | Result |
|---|---|
| 1,000 concurrent calls, capacity 100 | exactly 100 allowed |
| 4 instances, batch 1 | 100 allowed, 104 Redis calls |
| batch 10 | 100 allowed, 14 calls |
| batch 50 | 100 allowed, 6 calls |
| One instance borrows 50 and goes idle | only **51** of 100 used |

Leasing cuts round trips and **strands** tokens. It never grants more tokens than the bucket issued, but held leases can be spent later, on top of a refilled bucket, so a burst may exceed capacity by up to the leased amount. Users may also be refused early. Smaller batches, or lease expiry with return, reduce the effect.

The first version asked Redis again on every refused request, about 900 useless calls. Remembering the refusal fixed it. Cap that memory in real code, or a raised limit takes long to apply.

## 5. Failure behavior

```mermaid
stateDiagram-v2
  [*] --> Healthy
  Healthy --> Degraded: timeouts or errors
  Degraded --> Healthy: probe succeeds
```

Use a timeout of a few milliseconds. In **degraded** mode, per limit class:

| Class | Behavior |
|---|---|
| Fairness | Local approximate limit (fail mostly open) |
| Login, SMS, payments | Strict local limit or refuse (fail closed) |

Redis replication is asynchronous, so a failover can forget recent consumption and allow extra requests. If that is unacceptable, as for money, enforce it in the transactional database.

## 6. Scale and regions

- Shard by limit key. A very large tenant is a **hot key**: lease bigger batches or split its bucket into several with part of the rate each.
- Across regions, a synchronous global counter adds cross-ocean latency. Usual compromise: give each region a **share** of the limit and rebalance periodically; accept temporary unfairness.

## 7. Configuration and observability

Limits as versioned data with tenant overrides, cached locally, with safe defaults if the config source is down. Watch allowed and rejected by class and tenant, limiter latency, degraded-mode time and top keys. Offer a **shadow mode** that records what would be rejected before enforcing.

Return `429` with `Retry-After`, and add jitter guidance so clients do not return together.

## 8. Cost of a mistake

A limit set too low rejects paying customers; too high protects nothing. Derive limits from measured usage percentiles and capacity, and review them.

## 9. Trade-off summary

| Decision | Chosen | Given up |
|---|---|---|
| Token bucket | Bursts with steady rate | Simplicity of counting windows |
| Central plus leases | Low latency and load | Exactness |
| Fail open for fairness | Availability | Protection during outage |
| Regional shares | Latency | Global accuracy |

## 10. Common mistakes

1. No timeout on the limiter.
2. One failure policy for every limit.
3. Keying by client-controlled values.
4. Read, then write, without atomicity.

## 11. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify five limits in your app as fairness, capacity, money or security.

**Level 2**
2. Add a timeout and degraded mode, then stop Redis during a test.
3. Add lease expiry that returns unused tokens, and prove the budget cannot be exceeded.

**Level 3**
4. A tenant says it is limited at half its quota. Investigate.

**Level 4**
5. Write the RFC including rollout with shadow mode, SLOs and failure policy.

## 12. System design questions

1. Enforce 1,000 SMS per clinic per month exactly.
2. Design limits for an API with requests of very different cost.

## 13. Interview preparation

State what the limit protects, pick an algorithm, place the state, show the atomic operation, then discuss hot keys, regions and failure. Volunteer the accuracy you give up.

## 14. Key takeaways

- Requirements decide how exact to be.
- Atomicity belongs where the state is.
- Batching trades accuracy for round trips.
- Define failure behavior per limit.

## References

- Redis, scripting with Lua: https://redis.io/docs/latest/develop/interact/programmability/eval-intro/
- Stripe, "Scaling your API with rate limiters": https://stripe.com/blog/rate-limiters
- RFC 6585, status 429: https://www.rfc-editor.org/rfc/rfc6585
- IETF draft, RateLimit header fields: https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/

**Source types:** requirements and traffic figures are assumptions. Test results come from one local Redis with near-zero refill. Design choices are judgment.

**Next:** Lesson 43 — Review 4: find the bottleneck.
