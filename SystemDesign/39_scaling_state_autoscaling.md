---
layout: default
title: "Lesson 39 — Vertical and horizontal scale, state and autoscaling"
---
# Lesson 39 — Vertical and horizontal scale, state and autoscaling

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 38](38_routing_tls_draining_spikes.md)

**Phase:** 4 — Traffic, capacity and scale · **Prerequisites:** Lesson 37 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What happens to latency as utilization approaches 100%?
<details markdown="1"><summary>Answer</summary>Queueing grows steeply (Lesson 10).</details>

{:start="2"}
2. Why does one Node process not use all cores for JavaScript?
<details markdown="1"><summary>Answer</summary>Its JavaScript runs on one event loop thread; use more processes or worker threads (Lesson 7).</details>

{:start="3"}
3. Why is in-memory session state a problem behind a balancer?
<details markdown="1"><summary>Answer</summary>Requests must return to the same instance, and the state dies with it (Lesson 37).</details>

## Learning objectives

- Decide between scaling up and out, per component.
- Classify state and move it where it belongs.
- Explain why scaling is not linear.
- Configure autoscaling with realistic expectations.

## 1. Context

"Add more servers" works only for the part that is the bottleneck and only if instances can share the work.

## 2. Intuition

A bigger kitchen or more kitchens. More kitchens help until they all queue for the one pantry.

| | Vertical (bigger) | Horizontal (more) |
|---|---|---|
| Change needed | Usually none | Statelessness, balancing |
| Ceiling | Largest machine | The shared parts |
| Failure | Still one | Can survive one loss |
| Change effort | Often a restart or failover | Online |

Vertical scaling is often the right first move for a relational database. Horizontal is usually natural for stateless APIs and workers.

## 3. State

```mermaid
flowchart LR
  I["Instances: disposable"] --> C[(Cache: rebuildable)]
  I --> D[(Database: durable truth)]
  I --> O[(Object storage: files)]
  I --> Q[(Queue: pending work)]
```

| Hidden state | Problem with N instances | Move to |
|---|---|---|
| Sessions in memory | Lost, sticky | Shared store or signed token |
| Uploads on local disk | Visible on one node | Object storage |
| `setInterval` jobs | Run N times | Scheduler with a claim in the database |
| In-memory rate counters | Limit × N | Shared limiter (Lesson 23) |
| WebSocket rooms | Partial delivery | Pub/sub between instances |

**Stateless** means any instance can serve the next request, not that no memory is used.

## 4. Scaling is not linear

```js
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pbkdf2Sync } from 'node:crypto';
import { availableParallelism } from 'node:os';

if (!isMainThread) {
  for (let i = 0; i < workerData; i++) pbkdf2Sync('x', 'salt', 20_000, 32, 'sha256');
  parentPort.postMessage('done');
} else {
  const JOBS = 800;
  console.log('cores available:', availableParallelism());
  for (const n of [1, 2, 4, 8]) {
    const start = performance.now();
    await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) =>
      new Worker(new URL(import.meta.url), { workerData: JOBS / n }).once('message', resolve).once('error', reject))));
    console.log(`${n} worker(s): ${Math.round(JOBS / ((performance.now() - start) / 1000))} jobs/s`);
  }
}
```

**Run** on a machine with 2 cores: 1 worker **275** jobs/s, 2 → **552**, 4 → **567**, 8 → **516**. More CPU-bound workers than cores added nothing and eventually cost throughput.

**Amdahl's law:** with a serial fraction *s*, speedup on *N* units is at most 1 / (s + (1 − s)/N). With 5% serial, 20 units give at most **10.3×**, and the limit is 20×. The **Universal Scalability Law** adds a coordination cost that can make throughput **fall** as units are added.

Common serial parts: a single primary, a hot row, a global lock, one queue partition.

## 5. Autoscaling

A control loop: measure, compare with a target, change the count. A common proportional rule:

`desired = ceil(current × observed / target)`

| Signal | Fits | Watch |
|---|---|---|
| CPU | CPU-bound services | Misleads for I/O-bound ones |
| Requests in flight or per instance | APIs | Needs a measured per-instance limit |
| Queue age or backlog per worker | Workers | Age reflects user delay |
| Schedule | Known peaks | Wrong on unusual days |

```js
// Each instance serves 100 req/s. Load jumps from 250 to 900 req/s at t=60 s.
// Rule every 15 s: desired = ceil(current * utilization / target). New instances need `delay` s.
function run(target, delay) {
  let ready = 4, backlog = 0, peak = 0, recovered;
  const pending = [];
  for (let t = 0; t < 600; t++) {
    const load = t < 60 ? 250 : 900;
    while (pending.length && pending[0].at <= t) ready += pending.shift().n;
    backlog = Math.max(0, backlog + load - ready * 100);
    peak = Math.max(peak, backlog);
    if (t >= 60 && backlog === 0 && recovered === undefined && ready * 100 >= load) recovered = t - 60;
    if (t % 15 === 0) {
      const busy = Math.min(1, (load + backlog) / (ready * 100)); // CPU cannot read above 100%
      const total = ready + pending.reduce((s, p) => s + p.n, 0);
      const desired = Math.ceil(ready * busy / target);
      if (desired > total) pending.push({ at: t + delay, n: desired - total });
    }
  }
  console.log(`target ${target * 100}%, start delay ${delay}s: peak backlog ${peak}, recovered after ${recovered}s, instances ${ready}`);
}
for (const [target, delay] of [[0.7, 90], [0.7, 20], [0.5, 90]]) run(target, delay);
```

**Run** (a toy model: 4 instances, load 250 → 900 requests/s, scale-up only):

| Target | Start delay | Peak backlog | Recovered after | Instances |
|---|---|---|---|---|
| 70% | 90 s | 72,000 | 395 s | 28 |
| 70% | 20 s | 19,000 | 116 s | 19 |
| 50% | 90 s | 42,000 | 223 s | 40 |

Lessons: CPU saturates at 100%, so it **understates** demand and the loop grows in steps; backlog drives overshoot (9 instances would carry the steady load at 100%); faster starts help more than cleverness; more headroom costs money. The model assumes backlog is never dropped, which real clients would not tolerate.

Also set: minimum (for availability), maximum (protect database connections and budget), and slower scale-down than scale-up to avoid flapping.

## 6. Serverless

Functions scale instance count for you, with limits on duration, concurrency and state, possible cold starts, and many database connections (Lesson 30). Check current limits of your provider.

## 7. Quantitative example

**Assumption:** instance costs 50 USD/month; load needs 9 instances for 4 hours a day and 3 otherwise.

- Fixed at 9: **450 USD**.
- Autoscaled: average = (9 × 4 + 3 × 20)/24 = 4 instances → **200 USD**, plus any headroom.

And the database: 9 instances × pool 20 = **180** connections. Check that before raising the maximum.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Bigger machine | Simplicity | Ceiling, single failure |
| More instances | Availability | State and coordination discipline |
| Low target utilization | Headroom | Cost |
| Autoscaling | Follows demand | Lag, tuning, surprise bills |

## 9. Failure scenarios

**A. Scaling out made it worse.** Database connections or contention. *Fix:* cap instances, fix the shared part.

**B. CPU low, latency high, no scaling.** I/O wait. *Fix:* scale on concurrency or latency-related signals, or fix the dependency.

**C. Flapping.** *Fix:* stabilization window.

**D. Cron job sends every reminder three times.** *Fix:* one claim per job (`FOR UPDATE SKIP LOCKED`, Lesson 27) and idempotency.

## 10. Production considerations

- Measure per-instance capacity and start-up time.
- Alert when at maximum instances.
- Load test the scaling behavior, not just steady state.

## 11. Common mistakes

1. Scaling before profiling.
2. No maximum.
3. Health and scaling tied to the same noisy metric.
4. Assuming linear gains.

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. List the hidden state in an app you know.

**Level 2**
2. Add scale-down to the simulation and produce flapping, then stop it.
3. Run the workers script on your machine and explain the curve.

**Level 3**
4. Workers autoscale on CPU but the queue grows. Redesign the signal.

**Level 4**
5. Write a scaling plan for 10× growth: what scales how, what limits next, and cost.

## 13. System design questions

1. Autoscale an image processing pipeline with bursty input.
2. Which parts of a chat service are hard to scale out, and why?

## 14. Interview preparation

**"How do you scale this?"** Find the bottleneck, measure per-unit capacity, remove state, scale, then name the next limit.

## 15. Key takeaways

- Scale the bottleneck.
- Statelessness is what makes scale-out work.
- Shared and serial parts set the ceiling.
- Autoscaling reacts late by nature.

## References

- Amdahl, "Validity of the single processor approach" (1967): https://doi.org/10.1145/1465482.1465560
- Gunther, Universal Scalability Law: http://www.perfdynamics.com/Manifesto/USLscalability.html
- Kubernetes, Horizontal Pod Autoscaling: https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/
- The Twelve-Factor App, processes: https://12factor.net/processes

**Source types:** Amdahl and USL are theory; autoscaler behavior is product-specific. The measurements are from one 2-core sandbox; the autoscaling run is a simulation. Prices are assumptions.

**Next:** Lesson 40 — Little's Law, queueing, tail latency and concurrency limits.
