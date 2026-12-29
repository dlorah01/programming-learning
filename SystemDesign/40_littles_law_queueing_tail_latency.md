---
layout: default
title: "Lesson 40 — Little's Law, queueing, tail latency and concurrency limits"
---
# Lesson 40 — Little's Law, queueing, tail latency and concurrency limits

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 39](39_scaling_state_autoscaling.md)

**Phase:** 4 — Traffic, capacity and scale · **Prerequisites:** Lessons 10 and 39 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. Define latency and throughput.
<details markdown="1"><summary>Answer</summary>Time for one operation; operations completed per unit of time (Lesson 10).</details>

{:start="2"}
2. 580 requests/s held for 8 ms: how many are in flight on average?
<details markdown="1"><summary>Answer</summary>About 4.6 (Lesson 30).</details>

{:start="3"}
3. Why did round robin fail with one slow server?
<details markdown="1"><summary>Answer</summary>That server received more than it could serve, so its queue grew without bound (Lesson 37).</details>

## Learning objectives

- Apply Little's Law correctly.
- Predict how waiting grows with utilization.
- Explain tail amplification.
- Bound queues and concurrency so overload stays survivable.

## 1. Context

Capacity problems are queueing problems. A few formulas tell you where the cliff is before you reach it.

## 2. Intuition

A café with one barista: with arrivals slightly slower than service, there are still lines, because customers come in clumps. Near full capacity the line rarely empties.

## 3. Little's Law

`L = λ × W`: average number in the system = arrival rate × average time in the system.

It needs a **stable** system and consistent boundaries and units, and it concerns averages. It does not need any particular distribution.

| Known | Result |
|---|---|
| 200 req/s, 150 ms | 30 in flight |
| Pool of 20, queries take 40 ms | at most 20 / 0.04 = 500 queries/s |
| 10 workers, 20 ms jobs | at most 500 jobs/s |

The last two are upper bounds; you will not run well at them.

## 4. Utilization and waiting

For the simplest model (M/M/1: random arrivals, random service times, one server), mean time in system = S / (1 − ρ), where S is service time and ρ utilization. With S = 10 ms:

| ρ | Mean time |
|---|---|
| 50% | 20 ms |
| 80% | 50 ms |
| 90% | 100 ms |
| 95% | 200 ms |
| 99% | 1,000 ms |

Real systems differ: more servers delay the cliff, variable service times bring it closer. Treat the **shape** as reliable, not the exact numbers.

```mermaid
flowchart LR
  A["Arrivals"] --> Q["Queue: bounded"]
  Q --> W["Workers: concurrency limit"]
  W --> D["Dependency"]
  Q -->|full| R["Reject early"]
```

## 5. Bounded queues

```js
// One dependency: 10 workers, 20 ms per job = 500 jobs/s. Offered load 600/s for 30 s.
// Clients give up after 500 ms; work done for an abandoned request is wasted.
let seed = 1;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const exp = (mean) => -Math.log(rand()) * mean;

function run(maxQueue) {
  seed = 1;
  const workers = Array(10).fill(0);      // time each worker becomes free
  const starts = [];                      // start times of accepted, not yet started jobs
  let now = 0, good = 0, wasted = 0, rejected = 0, total = 0;
  while ((now += exp(1000 / 600)) < 30_000) {
    total++;
    while (starts.length && starts[0] <= now) starts.shift();
    if (starts.length >= maxQueue) { rejected++; continue; }
    const w = workers.indexOf(Math.min(...workers));
    const start = Math.max(now, workers[w]);
    workers[w] = start + exp(20);
    if (start > now) starts.push(start);
    workers[w] - now <= 500 ? good++ : wasted++;
  }
  const pct = (n) => `${(100 * n / total).toFixed(0)}%`;
  console.log(`max queue ${String(maxQueue).padEnd(8)} good ${pct(good)}  wasted ${pct(wasted)}  rejected ${pct(rejected)}`);
}
for (const q of [Infinity, 1000, 100, 20]) run(q);
```

**Run:** capacity 500/s, offered 600/s for 30 s, clients give up after 500 ms.

| Maximum queue | Useful | Wasted work | Rejected |
|---|---|---|---|
| unbounded | 10% | 90% | 0% |
| 1000 | 9% | 80% | 11% |
| 100 | 83% | 0% | 17% |
| 20 | 83% | 0% | 17% |

With an unbounded queue the system was busy all the time and nearly useless: it served requests nobody was waiting for. A queue of 100 holds about 200 ms of work (100 / 500), inside the client's patience. A queue of 1000 holds 2 s, which is already too long.

So: size the queue in **time**, pass deadlines along, drop expired work, and reject early.

## 6. Tail latency

```js
let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const call = () => (rand() < 0.01 ? 1000 : 10);           // 1% of calls are slow, independently
const hedged = () => { const a = call(); if (a <= 20) return a; return Math.min(a, 20 + call()); };
function run(name, request, n = 200_000) {
  let slow = 0;
  for (let i = 0; i < n; i++) if (request() > 100) slow++;
  console.log(name.padEnd(28), `${(100 * slow / n).toFixed(2)}% over 100 ms`);
}
const fanout = (k, f) => () => Math.max(...Array.from({ length: k }, f));
run('1 call', call);
run('fan-out 10', fanout(10, call));
run('fan-out 100', fanout(100, call));
run('fan-out 100, hedge at 20 ms', fanout(100, hedged));
```

**Run:** share of requests over 100 ms, when each call is slow 1% of the time:

| Request | Slow |
|---|---|
| 1 call | 1.04% |
| fan-out 10 | 9.64% |
| fan-out 100 | 63.34% |
| fan-out 100 with hedging at 20 ms | 1.00% |

A rare slowness becomes common when one request depends on many calls. **Hedging** sends a second copy after a delay and uses the first answer. Here it adds about 1% more calls. It assumes slowness is **independent**, the operation is safe to repeat, and extra load is capped. When slowness comes from overload, hedging makes it worse.

Report percentiles (p50, p95, p99), and do **not average percentiles** across instances; combine histograms. A load tool that waits for each response before sending the next can hide the slowest periods (coordinated omission).

## 7. Concurrency limits

A limit on work in flight protects a service better than a rate limit when request cost varies.

- Per dependency (**bulkhead**), so one slow dependency cannot take every connection.
- Start from Little's Law, then load test.
- **Adaptive** limits lower concurrency when latency rises; useful, and more to understand.
- Give priority to critical work when full.

## 8. Quantitative example: sizing a pool

**Assumption:** peak 580 req/s, each does 2 queries of 4 ms, holding a connection 10 ms in total including app time between them.

- Busy connections: 580 × 0.010 = **5.8**.
- To run at about 60% utilization: 5.8 / 0.6 ≈ **10** connections across all instances.
- If the database slows fivefold: **29** busy. A pool of 10 then caps throughput at 10 / 0.05 = **200 req/s**; requests must time out on acquire and be rejected.

The limit is a decision about **how to fail**, not only about speed.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Short queue | Low latency under stress | More rejections during bursts |
| Long queue | Absorbs bursts | Stale work |
| Low utilization | Stable tail | Cost |
| Hedging | Shorter tail | Extra load, duplicates |

## 10. Failure scenarios

**A. Recovery never happens after a spike.** Backlog of abandoned work plus retries. *Fix:* drop expired, limit retries.

**B. One slow dependency stalls every endpoint.** Shared pool. *Fix:* separate limits.

**C. Dashboard average is fine, users complain.** *Fix:* percentiles by endpoint and tenant.

## 11. Production considerations

- Measure queue wait separately from service time.
- Alert on saturation: pool wait, queue age, in-flight count.
- Know the limit of each dependency.

## 12. Common mistakes

1. Using Little's Law on a system whose queue is growing.
2. Unbounded in-memory queues.
3. Increasing a pool to cure slowness.
4. Trusting an average.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. 1,200 req/s at 250 ms mean: how many in flight? A pool of 50 at 100 ms: maximum throughput?

**Level 2**
2. Make the simulation drop requests whose wait already exceeds 500 ms, and compare.
3. Add a concurrency limit to a NestJS endpoint and load test it.

**Level 3**
4. p99 rose from 200 ms to 3 s while CPU is 40%. List hypotheses and measurements.

**Level 4**
5. Set limits, queue sizes, timeouts and shedding priorities for the clinic SaaS, showing the arithmetic.

## 14. System design questions

1. A search fans out to 50 shards. How do you meet p99 of 200 ms?
2. Design admission control for a multi-tenant API.

## 15. Interview preparation

**"What is Little's Law and when does it fail?"** State it, give a sizing use, and mention stability.

**"Why is p99 important?"** Fan-out and many requests per user page make rare delays common.

## 16. Key takeaways

- Waiting explodes near saturation.
- Bound queues in time.
- Fan-out amplifies tails.
- Limits decide how you fail.

## References

- Little, "A Proof for the Queuing Formula L = λW" (1961): https://doi.org/10.1287/opre.9.3.383
- Dean and Barroso, "The Tail at Scale" (2013): https://doi.org/10.1145/2408776.2408794
- Google, *Site Reliability Engineering*, addressing cascading failures: https://sre.google/sre-book/addressing-cascading-failures/
- Netflix, concurrency-limits library: https://github.com/Netflix/concurrency-limits

**Source types:** Little's Law and M/M/1 are theory with assumptions. Results are simulations, not measurements of a real service. Section 8 uses assumptions.

**Next:** Lesson 41 — Load, stress, spike and soak testing; profiling and bottlenecks.
