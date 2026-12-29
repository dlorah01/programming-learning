---
layout: default
title: "Lesson 65 — Backoff, jitter, circuit breakers, bulkheads, load shedding and degradation"
---
# Lesson 65 — Backoff, jitter, circuit breakers, bulkheads, load shedding and degradation

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 64](64_availability_redundancy_spofs.md)

**Phase:** 7 — Reliability, observability and security · **Prerequisites:** Lesson 64 (builds on 14 and 40) · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Which operations are safe to retry?
<details markdown="1"><summary>Answer</summary>Idempotent ones, or those with an idempotency key (Lesson 14).</details>

{:start="2"}
2. What happens to latency as utilization approaches 100%?
<details markdown="1"><summary>Answer</summary>Queueing delay grows sharply (Lesson 40).</details>

{:start="3"}
3. Why is a shared slow dependency dangerous for health checks?
<details markdown="1"><summary>Answer</summary>Every instance fails at once (Lesson 44).</details>

## 1. Learning objectives

You will be able to:

- Explain retry storms and metastable failure.
- Limit retries with backoff, jitter and budgets.
- Apply breakers, bulkheads and shedding where each fits.
- Design degraded modes users can understand.

## 2. Context

The database stalls for 10 seconds. Clients, gateway and service all retry. The database returns, and the system stays down, now caused by the recovery traffic itself.

## 3. Intuition

A shop door jams. If everyone pushes again immediately, it stays jammed after it is fixed. Waiting different lengths of time, giving up, or letting in only some people clears it.

## 4. Technical foundations

### 4.1 Amplification

With 3 attempts at each of 3 layers, one user action can become **3³ = 27** calls at the bottom. Retry at **one** layer.

A **metastable failure** persists after its trigger is gone because the system's own behavior sustains the overload.

### 4.2 The tools

| Tool | Question it answers |
|---|---|
| Timeout and deadline | How long is this worth waiting for? |
| Backoff with jitter | When may I try again, without synchronizing? |
| Retry budget | How much extra load may retries add? |
| Circuit breaker | Should I call at all right now? |
| Bulkhead | How much of me may this dependency consume? |
| Load shedding | Which requests do I refuse to protect the rest? |
| Degradation | What smaller answer is still useful? |

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: failures reach threshold
  Open --> HalfOpen: cool-down elapsed
  HalfOpen --> Closed: probe succeeds
  HalfOpen --> Open: probe fails
```

Real breakers usually use a failure **rate** over a window with a minimum volume, and are scoped per dependency (sometimes per tenant or endpoint), so one bad route does not cut everything.

### 4.3 Where they sit

```mermaid
flowchart LR
  U["Requests"] --> AD["Admission: shed low priority"]
  AD --> S["Service"]
  S --> P1["Pool A: database"]
  S --> P2["Pool B: SMS, max 10"]
  P2 --> CB["Breaker"] --> SMS["Provider"]
  S --> P3["Pool C: recommendations, max 5"]
```

Responsibilities: admission refuses work early; separate pools cap each dependency; the breaker stops calls to a failing one. Failure points: a single shared pool, a breaker without timeouts (it never learns), and shedding that happens after the expensive work.

## 5. Example: degraded modes

| Failure | Degraded behavior | Never |
|---|---|---|
| SMS provider down | Book, queue the message, say "confirmation may be delayed" | Claim it was sent |
| Recommendations slow | Omit them | Delay booking |
| Read replica lagging | Show data with "as of" time | Use it to claim a slot |
| Permission service down | Refuse sensitive actions | Fail open on access control |

## 6. Labs

### 6.1 Retry storm

```js
// 80 new requests/s against capacity 100/s. The service is down from t=10 to t=20. 100 ms ticks.
let seed = 3;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

function run(name, { attempts, delay, budget = Infinity }) {
  seed = 3;
  const due = new Map();                                   // tick -> requests arriving then
  const add = (t, r) => due.set(t, [...(due.get(t) ?? []), r]);
  let ok = 0, calls = 0, fresh = 0, retries = 0, peak = 0, recovered = null, perSecond = 0;
  for (let t = 0; t < 900; t++) {
    if (t < 600) for (let i = 0; i < 8; i++) { add(t, { born: t, n: 1 }); fresh++; }
    const batch = due.get(t) ?? [];
    calls += batch.length; peak = Math.max(peak, batch.length * 10);
    const down = t >= 100 && t < 200;
    // an overloaded service wastes work: beyond capacity, goodput falls
    const capacity = batch.length <= 10 ? 10 : Math.max(2, 10 - Math.floor((batch.length - 10) / 10));
    let served = 0;
    for (const r of batch) {
      if (!down && served < capacity) { served++; if (t - r.born <= 50) ok++; continue; }
      if (r.n < attempts && retries < budget * fresh) { retries++; add(t + delay(r.n), { born: r.born, n: r.n + 1 }); }
    }
    if (t >= 200) { perSecond += served; if (t % 10 === 9) { if (recovered === null && perSecond >= 80 && batch.length <= 10) recovered = (t + 1) / 10 - 20; perSecond = 0; } }
  }
  console.log(`${name.padEnd(30)} useful ${String(ok).padStart(4)}/${fresh}  calls ${String(calls).padStart(5)}  peak ${String(peak).padStart(4)}/s  healthy again after ${recovered ?? '>70'} s`);
}
const fixed = () => 1;
const exp = (n) => Math.min(100, 5 * 2 ** (n - 1));
const jitter = (n) => 1 + Math.floor(rand() * exp(n));
run('no retries', { attempts: 1, delay: fixed });
run('5 attempts, immediate', { attempts: 5, delay: fixed });
run('5 attempts, exponential', { attempts: 5, delay: exp });
run('5 attempts, exp + full jitter', { attempts: 5, delay: jitter });
run('jitter + 10% retry budget', { attempts: 5, delay: jitter, budget: 0.1 });
```

Predict which recovers, then run `node storm.mjs`:

```text
no retries                     useful 4000/4800  calls  4800  peak   80/s  healthy again after 1 s
5 attempts, immediate          useful 3632/4800  calls 20796  peak  400/s  healthy again after >70 s
5 attempts, exponential        useful  850/4800  calls 20750  peak  400/s  healthy again after 44 s
5 attempts, exp + full jitter  useful 4021/4800  calls 14895  peak  510/s  healthy again after 34 s
jitter + 10% retry budget      useful 4003/4800  calls  4960  peak  220/s  healthy again after 1 s
```

"Useful" means served within 5 s. In this model an overloaded service completes **less**.

- Without retries, requests during the outage fail but recovery is immediate.
- Immediate retries never recover in the observed window: a metastable state.
- Exponential backoff recovers but wastes capacity on requests past their deadline, because the server never discards expired work.
- Jitter helps; the **retry budget** removes most of the extra load while keeping recovery quick.

These numbers come from an invented overload curve and fixed random seed. Do not quote them; reproduce the shape.

**Extend:** drop requests older than 5 s before serving. Compare the exponential row.

### 6.2 A circuit breaker

```js
export class CircuitBreaker {
  state = 'closed'; failures = 0; openedAt = 0; probing = false;
  constructor({ threshold = 3, coolDownMs = 100, now = () => performance.now() } = {}) {
    Object.assign(this, { threshold, coolDownMs, now });
  }
  async call(fn) {
    if (this.state === 'open') {
      if (this.now() - this.openedAt < this.coolDownMs) throw new Error('circuit open');
      this.state = 'half-open';
    }
    if (this.state === 'half-open') {
      if (this.probing) throw new Error('circuit open');          // only one probe at a time
      this.probing = true;
    }
    try {
      const result = await fn();                                  // fn must have its own timeout
      this.state = 'closed'; this.failures = 0;
      return result;
    } catch (error) {
      if (this.state === 'half-open' || ++this.failures >= this.threshold) { this.state = 'open'; this.openedAt = this.now(); }
      throw error;
    } finally { this.probing = false; }
  }
}

let clock = 0, reached = 0, healthy = false;
const breaker = new CircuitBreaker({ now: () => clock });
const dependency = async () => { reached++; if (!healthy) throw new Error('timeout'); return 'ok'; };
const attempt = async (label) => {
  const out = await breaker.call(dependency).catch((e) => e.message);
  console.log(`${label.padEnd(26)} -> ${out.padEnd(13)} state=${breaker.state.padEnd(6)} dependency calls=${reached}`);
};
for (let i = 1; i <= 5; i++) await attempt(`call ${i} while down`);
clock = 150; await attempt('after cool-down, still down');
clock = 300; healthy = true;
await Promise.all([attempt('probe'), attempt('second caller during probe')]);
await attempt('next call');
```

```text
call 1 while down          -> timeout       state=closed dependency calls=1
call 2 while down          -> timeout       state=closed dependency calls=2
call 3 while down          -> timeout       state=open   dependency calls=3
call 4 while down          -> circuit open  state=open   dependency calls=3
call 5 while down          -> circuit open  state=open   dependency calls=3
after cool-down, still down -> timeout       state=open   dependency calls=4
second caller during probe -> circuit open  state=closed dependency calls=5
probe                      -> ok            state=closed dependency calls=5
next call                  -> ok            state=closed dependency calls=6
```

The open circuit stopped calls reaching the dependency, and only one probe went through. (The second caller's line shows the state at print time, after the probe had finished.) This is a single-process teaching version; use a maintained library in production, and remember each instance has its own state.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Retries | Hides brief faults | Extra load |
| Breaker | Fast failure, relief | Can reject when recovered; tuning |
| Bulkheads | Isolation | Idle capacity in one pool while another waits |
| Shedding | Protects the core | Deliberate errors |
| Fallback | Continuity | A rarely exercised path that may itself fail |

## 8. Failure scenarios

| Scenario | Mitigation |
|---|---|
| Fallback hits the database everyone was protecting | Static default, cached value, or fail clearly |
| Breaker counts client errors (4xx) as failures | Count only dependency faults |
| Shedding rejects health checks | Separate priority |
| Every client's breaker probes together | Jitter the cool-down |

## 9. Production considerations

- Return `429` or `503` with `Retry-After` where it helps.
- Metrics: retry ratio, breaker state changes, shed count by priority, pool saturation.
- Test degraded modes regularly; an untested fallback is a guess.
- Agree priorities with the business before the incident.

## 10. Common mistakes

- Retrying non-idempotent writes.
- Retrying at every layer.
- Unbounded queues in place of shedding.
- A breaker around a call with no timeout.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define bulkhead, shedding and degradation.

**Level 2 — Apply.** Set timeouts, attempts and budget for booking's three dependencies, within a 2 s deadline.

**Level 3 — Implement.** Add a rate-based window to the breaker, plus tests with a fake clock.

**Level 4 — Architect.** Write a degradation plan: priority classes, triggers, user messages and how to restore.

## 12. System design questions

1. Which work can you refuse first?
2. Where do retries already exist in your stack, including SDKs and proxies?
3. How would you exit a metastable state?

## 13. Interview preparation

**"A dependency is slow. What happens to your service?"** Walk through pool exhaustion, then deadlines, bulkhead, breaker, fallback and recovery.

## 14. Key takeaways

- Retries can prolong outages.
- Jitter desynchronizes; budgets bound.
- Isolate pools, refuse early.
- Degrade honestly.

## 15. References

- AWS Architecture Blog, exponential backoff and jitter: https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/
- Fowler, Circuit Breaker: https://martinfowler.com/bliki/CircuitBreaker.html
- Google SRE book, cascading failures: https://sre.google/sre-book/addressing-cascading-failures/
- Bronson et al., metastable failures in distributed systems (HotOS 2021): https://dl.acm.org/doi/10.1145/3458336.3465286

**Source types:** established patterns and one research description of metastability. Labs run once on Node 22; the overload model is invented.

**Next:** Lesson 66 — RTO, RPO, multi-region and chaos engineering.
