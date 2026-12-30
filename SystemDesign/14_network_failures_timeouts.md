---
layout: default
title: "Lesson 14 — Proxies, pooling, keep-alive, firewalls, packet loss, timeouts and retries"
---
# Lesson 14 — Proxies, pooling, keep-alive, firewalls, packet loss, timeouts and retries

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 13](13_realtime_and_rpc.md)

**Phase:** 1 — Machine and network foundations · **Prerequisites:** Lessons 10–13 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. A client's 100 ms deadline expires on a call. What do you know about the server's work?
<details markdown="1"><summary>Answer</summary>Nothing certain. It may still commit afterwards (Lesson 13).</details>

{:start="2"}
2. Which status does a proxy return when its upstream takes too long, and which when the upstream's answer is unusable?
<details markdown="1"><summary>Answer</summary>504 and 502 (Lesson 12).</details>

{:start="3"}
3. Why can a pooled connection fail on first use after a quiet period?
<details markdown="1"><summary>Answer</summary>A NAT or proxy expired it while idle (Lesson 11).</details>

{:start="4"}
4. What happens to latency as utilization approaches 100%?
<details markdown="1"><summary>Answer</summary>Queueing delay grows sharply, so extra load such as retries is most harmful exactly then (Lesson 10).</details>

## Learning objectives

By the end you can:

- Map every hop of a request with its connection pool, timeouts and trust boundary.
- Align keep-alive and idle timeouts to avoid reset races.
- Size a connection pool and explain the role of a pooler.
- Set a timeout budget and retry without amplifying an outage.
- Predict how packet loss shows up in latency and throughput.

## 1. Context

In production most "the service is slow" or "random 502" incidents live **between** components. Each box may be healthy while the calls between them are not.

## 2. Intuition

- A **proxy** is a receptionist who receives the call and places a second one.
- A **pool** is a set of lines kept open and lent out.
- A **firewall** is a door list: who may call whom.
- A **timeout** is how long you hold before hanging up.
- A **retry** is calling again. If everyone redials at once, the switchboard stays jammed.

## 3. Proxies

| Kind | Stands in for | Typical jobs |
|---|---|---|
| Forward proxy | Clients | Egress control, fixed source address |
| Reverse proxy | Servers | TLS termination, routing, limits |
| L4 load balancer | Servers | Forwards TCP/UDP flows without reading requests |
| L7 load balancer | Servers | Understands HTTP: per-request routing, retries, headers |

A proxy splits one logical call into **two connections**, each with its own protocol, timeouts and failures.

```mermaid
flowchart LR
  U["Browser: 10 s"] --> E["Edge / CDN"]
  E --> LB["Load balancer: idle 60 s"]
  LB --> API["NestJS: keep-alive 65 s, handler 5 s"]
  API --> P["Pool: wait 2 s"]
  P --> DB[("PostgreSQL: statement 3 s")]
  API --> SMSQ["Outbox"]
  SMSQ --> W["Worker: SMS call 3 s"]
  W --> SMS["Provider"]
```

- **Responsibilities:** each hop bounds how long it will wait and how many it will hold.
- **Failure points:** every arrow can drop, delay or reset; every box can queue.
- **Why the outbox:** the slow third party is outside the user's request path.
- The numbers are illustrative.

**Forwarding headers:** `X-Forwarded-For` and `Forwarded` (RFC 7239) carry the original address. Any client can send them. Trust only the entries added by proxies you control, and configure the framework with the exact hop count or addresses.

## 4. Keep-alive and pooling

Three different things share the name:

| Mechanism | Purpose |
|---|---|
| HTTP persistent connection | Reuse a connection for more requests |
| TCP keepalive | Probe an idle connection to detect a dead peer (Linux waits 2 hours by default) |
| Application heartbeat | Data that proves the peer's application is alive and resets idle timers |

### 4.1 The idle close race

```mermaid
sequenceDiagram
  participant LB as Load balancer (reuses up to 60 s)
  participant A as App (closes idle after 5 s)
  LB->>A: request 1
  A-->>LB: response
  Note over A: 5 s idle, plus a small buffer
  A-->>LB: FIN
  LB->>A: request 2 (sent before the FIN arrived)
  A-->>LB: RST
  Note over LB: client sees 502
```

**Rule:** the side that **sends requests** should give up an idle connection **before** the side that receives them. So the application's keep-alive timeout should exceed the balancer's idle timeout. AWS Application Load Balancer defaults to 60 s; Node's `keepAliveTimeout` defaults to 5 s (checked on Node 22.24, which also adds a 1 s buffer).

### 4.2 Connection pools

A pool avoids handshake cost and **caps concurrency** against the dependency.

**Sizing (assumptions):** peak 580 requests/s, 2 queries each, 5 ms per query. Little's Law: 580 × 2 × 0.005 ≈ **5.8 connections busy** on average. A total of 20–40 leaves room for bursts and slower queries.

**The multiplication trap:** 10 instances × `max: 20` = 200 possible connections, while PostgreSQL's default `max_connections` is 100. Autoscaling can exhaust the database exactly when load rises.

A **pooler** (PgBouncer, or a managed equivalent such as Supabase's) multiplexes many clients onto few server connections:

| Mode | A server connection is held for | Catch |
|---|---|---|
| Session | The whole client session | Little multiplexing |
| Transaction | One transaction | Session state breaks: session `SET`, session advisory locks, `LISTEN` |
| Statement | One statement | No multi-statement transactions |

PgBouncer 1.21 and later can track protocol-level prepared statements in transaction mode when `max_prepared_statements` is non-zero. Check your provider's pooler; managed ones differ.

## 5. Firewalls and network policy

- **Stateful** rules remember connections and allow replies (AWS security groups). **Stateless** rules need both directions, including ephemeral ports (AWS network ACLs).
- **Drop** gives the caller silence and a timeout. **Reject** gives an immediate error.
- Allow by role, not by address where the platform supports it: "API may reach the database on 5432".
- Restrict **egress** too. A service that fetches user-supplied URLs can be tricked into calling internal addresses (**SSRF**).

## 6. Packet loss

TCP hides loss by retransmitting, so you see **latency and lost throughput**, not errors.

- A lost segment in a busy stream is usually recovered in about one round trip.
- A loss with nothing following it waits for the retransmission timer (Linux has a minimum around 200 ms).
- A lost initial `SYN` waits about 1 s before being resent, so a small loss rate creates a visible step in the high percentiles.

**A rough model** for one Reno-style TCP flow (Mathis et al.): throughput ≈ (MSS / RTT) × 1.22 / √p, where p is the loss rate. With MSS 1460 and RTT 100 ms:

| Loss rate | Approximate ceiling |
|---|---|
| 0.01% | 14 Mb/s |
| 1% | 1.4 Mb/s |

Other congestion controls such as BBR behave differently. The lesson to keep: **loss and distance multiply**.

## 7. Timeouts

Without a timeout, a slow dependency holds your sockets, memory and pool slots until you fail too.

| Timeout | Bounds |
|---|---|
| Pool acquire | Waiting for a free connection |
| Connect | TCP and TLS setup |
| Attempt / request | One try |
| Idle / read | Silence between bytes |
| Total deadline | The whole operation including retries |

**Choosing a value:** start from the dependency's measured latency distribution (for example above its p99.9) and from what the caller can still use. Too low creates false failures and extra load; too high lets resources pile up.

**Budget inward:** each layer should have less time than its caller has left. If the browser gives up at 10 s, a database query allowed to run 30 s is work for nobody. Where possible, pass the **remaining deadline** downstream.

A timeout stops **waiting**, not necessarily **working**. Give the database its own `statement_timeout` so the server cancels.

## 8. Retries

Retry only when all are true:

1. The failure is plausibly **transient** (connection reset before sending, 429, 503, some timeouts).
2. The operation is **idempotent** or carries an idempotency key.
3. There is **time left** in the deadline.
4. There is **budget left**, so retries stay a small fraction of traffic.

Do not retry validation errors, authorization failures or most other 4xx.

**Backoff with jitter.** Exponential backoff spaces attempts; randomness stops clients from moving in step. "Full jitter" picks a random delay between 0 and the exponential cap. Honor `Retry-After`.

**Amplification.** Three layers each making 3 attempts can produce 3³ = **27** calls on the lowest dependency for one user action. Retry at **one** layer.

```mermaid
flowchart TD
  F["Call fails"] --> A{"Transient?"}
  A -->|no| X["Return error"]
  A -->|yes| B{"Safe to repeat?"}
  B -->|no| Q["Report unknown outcome; reconcile"]
  B -->|yes| C{"Deadline and budget left?"}
  C -->|no| X
  C -->|yes| D["Wait with jitter, then retry"]
```

## 9. Implementation examples

### 9.1 Server timeouts and shutdown (NestJS on Express)

```ts
import { NestFactory } from '@nestjs/core';
import type { Server } from 'node:http';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const server: Server = app.getHttpServer();
  server.keepAliveTimeout = 65_000; // above the balancer's 60 s idle timeout
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;   // time to receive the request, not to handle it
  await app.listen(3000);
}
void bootstrap();
```

A handler deadline is separate; `requestTimeout` does not cancel your business logic.

### 9.2 Database pool with bounds

```ts
import { Pool } from 'pg';

export const pool = new Pool({
  max: 10,                        // times instance count must fit the database
  connectionTimeoutMillis: 2_000, // fail fast when the pool is exhausted
  idleTimeoutMillis: 30_000,
  statement_timeout: 3_000,       // server cancels the statement
  query_timeout: 4_000,           // client stops waiting
});

pool.on('error', (err) => console.error('idle client error', err.message));
```

Some poolers reject or ignore startup parameters; setting `statement_timeout` on the database role is an alternative.

### 9.3 Retry with deadline, jitter and budget

```ts
export class RetryBudget {
  private readonly ratio: number;
  private readonly max: number;
  private tokens: number;
  constructor(ratio = 0.1, max = 10) {
    this.ratio = ratio;
    this.max = max;
    this.tokens = max;
  }
  onRequest(): void { this.tokens = Math.min(this.max, this.tokens + this.ratio); }
  tryRetry(): boolean {
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

export class RetryableError extends Error {
  readonly retryAfterMs: number;
  constructor(message: string, retryAfterMs = 0) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

export interface RetryOptions {
  deadlineMs: number;      // whole operation
  attemptTimeoutMs: number;
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  budget: RetryBudget;     // shared by all calls to one dependency
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Only for operations that are safe to repeat. `operation` must honor the signal. */
export async function withRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  o: RetryOptions,
): Promise<T> {
  const end = Date.now() + o.deadlineMs;
  o.budget.onRequest();
  for (let attempt = 1; ; attempt++) {
    const timeout = Math.max(0, Math.min(o.attemptTimeoutMs, end - Date.now()));
    const signal = AbortSignal.timeout(timeout);
    try {
      return await operation(signal);
    } catch (error) {
      const retryable = error instanceof RetryableError || signal.aborted;
      const backoff = Math.random() * Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** (attempt - 1));
      const delay = Math.max(backoff, error instanceof RetryableError ? error.retryAfterMs : 0);
      const timeLeft = end - Date.now() - delay;
      if (!retryable || attempt >= o.maxAttempts || timeLeft <= 0 || !o.budget.tryRetry()) throw error;
      await sleep(delay);
    }
  }
}
```

The caller decides what is retryable by throwing `RetryableError`; with `fetch`, also map connection errors you consider transient.

**Measured in a simulation** where every call fails, with 1,000 concurrent requests and 3 attempts:

| Setup | Calls to the failing dependency |
|---|---|
| No effective budget | 3,000 |
| Budget: burst 10, then 10% of requests | 1,010 |

### 9.4 See the idle close

```js
import net from 'node:net';
import http from 'node:http';

const server = http.createServer((_q, res) => res.end('ok'));
server.keepAliveTimeout = 200;
server.keepAliveTimeoutBuffer = 0; // Node 22.19+ and 24.6+
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const socket = net.connect(server.address().port);
const started = performance.now();
socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
socket.on('data', () => console.log('response received'));
socket.on('end', () => {
  console.log(`server closed the idle connection after ~${Math.round(performance.now() - started)} ms`);
  server.close();
});
```

On the test machine the server closed after about 212 ms. `keepAliveTimeoutBuffer` arrived in Node 22.19 and 24.6; before that the setting does nothing and a fixed second is added, so Node 22.13 closed after about 1,212 ms. A client that writes its next request at that moment is in the race of section 4.1.

## 10. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Short timeouts | Fast failure, resources freed | False failures, retry load |
| Retries | Hide transient faults | Load, duplicates, longer latency |
| Large pool | Absorbs bursts | Database memory and contention |
| External pooler | Many clients, few connections | Another hop, lost session features |
| L7 proxy | Routing, retries, visibility | Latency, configuration, another failure point |
| Strict egress rules | Smaller blast radius | Maintenance when dependencies change |

## 11. Failure scenarios

**A. Sporadic 502 under light traffic.** The app closes idle connections before the balancer does. *Fix:* section 9.1.

**B. Retry storm.** A dependency slows, callers time out and retry, load multiplies, recovery never happens. *Fix:* one retry layer, budgets, jitter, shedding. Circuit breakers come in Lesson 65.

**C. Pool exhaustion.** One slow query holds all connections; unrelated endpoints time out. *Fix:* statement timeouts, acquire timeout, separate pools for slow work.

**D. Duplicate SMS.** The provider accepted the message, the response was lost, the worker retried. *Fix:* provider idempotency key if offered, otherwise record attempts and reconcile; accept that some duplicates may remain (Lesson 21).

**E. A new service cannot reach the database, and hangs.** A rule silently drops packets. *Diagnose:* a connect timeout rather than a refusal points to routing or filtering.

**F. Deploy causes errors.** Instances exit while requests are in flight. *Fix:* stop receiving new traffic, drain, then exit within the platform's grace period.

## 12. Production considerations

- Keep one **table of timeouts and pool sizes** per hop in the repository, and review it when any value changes.
- Watch pool wait time, attempts per request, retry ratio, timeouts by dependency, resets and retransmissions.
- Propagate a request ID and, where you can, the deadline.
- Test with injected delay and loss (for example `tc netem` on Linux, or a fault proxy) in a non-production environment.

## 13. Common mistakes

1. No timeout because "the library surely has one".
2. Retrying at every layer.
3. Retrying non-idempotent writes.
4. Raising pool size to fix slow queries.
5. Trusting any `X-Forwarded-For`.
6. Using TCP keepalive defaults and expecting quick failure detection.
7. Health checks that test nothing, or that fail every instance when one shared dependency blips.

## 14. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. For each hop in your own current project, write the timeout. Mark the unknown ones.
2. Which of these should be retried: `400`, `401`, `429`, `503`, `ECONNRESET` after sending a `POST`?

**Level 2**
3. Size pools for 200 requests/s, 3 queries each at 8 ms, on 4 instances. State headroom assumptions.
4. Write a test for `withRetry` showing it never exceeds `deadlineMs` by more than scheduling delay.

**Level 3**
5. p99 latency shows a second mode about 1 s above the main one. Give hypotheses and how to test each.
6. After enabling a transaction-mode pooler, an advisory-lock-based scheduler runs twice. Explain and fix.

**Level 4**
7. Write the timeout and retry policy for the booking system, from browser to SMS provider, as an ADR with a diagram. Include what the user sees when the outcome is unknown.

## 15. System design questions

1. A payment provider's latency jumps from 300 ms to 20 s. Walk through what happens in your system with and without your protections.
2. How do you stop one noisy clinic from exhausting shared pools?
3. Where would you place an egress proxy, and what new failure does it introduce?

## 16. Interview preparation

**"How do you pick a timeout?"** Latency data, caller budget, cost of a false timeout, and what happens to the work afterwards.

**"When is retrying dangerous?"** Non-idempotent operations and overload. Mention jitter, budgets and layering.

**"You see intermittent 502s. What do you do?"** Locate which hop produced it, correlate with idle time and deploys, compare timeouts, then change one thing.

## 17. Key takeaways

- Every hop needs a bound on time and on concurrency.
- The requester should drop idle connections before the responder does.
- Pool size times instance count must fit the dependency.
- Retry at one layer, only when safe, with jitter and a budget.
- Loss appears as latency.

## References

- AWS Builders' Library, *Timeouts, retries, and backoff with jitter*: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
- Google SRE Book, *Handling Overload* and *Addressing Cascading Failures*: https://sre.google/sre-book/handling-overload/ and https://sre.google/sre-book/addressing-cascading-failures/
- Node.js HTTP server timeouts: https://nodejs.org/api/http.html
- PgBouncer features and FAQ: https://www.pgbouncer.org/features.html and https://www.pgbouncer.org/faq.html
- AWS, Application Load Balancer attributes: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html
- RFC 6298 (retransmission timer), RFC 7239 (Forwarded): https://www.rfc-editor.org/rfc/rfc6298
- M. Mathis et al., *The Macroscopic Behavior of the TCP Congestion Avoidance Algorithm*, ACM CCR, 1997.

**Source types:** timeout defaults and pooler behavior are product and version specific. TCP timer values are Linux behavior. The Mathis formula is a research model with stated limits. Pool sizing and timeout numbers are estimates from assumptions; section 9 measurements come from one sandbox. The retry policy is established practice plus judgment.

**Next:** Lesson 15 — Review 1: debug a slow request path.
