---
layout: default
title: "Lesson 43 — Review 4: find the bottleneck"
---
# Lesson 43 — Review 4: find the bottleneck

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 42](42_case_study_distributed_rate_limiter.md)

**Phase:** 4 — Traffic, capacity and scale (review) · **Prerequisites:** Lessons 37–42 · **Study time:** 5–6 hours

---

## 1. Purpose and objectives

No new theory. You will quantify a system's limits, find which one binds, and decide what to change first.

## 2. Part A — Rapid recall (15 minutes)

1. A pool of 8, each query 25 ms. Upper bound on queries per second?
<details markdown="1"><summary>Answer</summary>8 / 0.025 = 320 (Lesson 40).</details>

{:start="2"}
2. 3 ms of synchronous CPU per request on one event loop. Upper bound?
<details markdown="1"><summary>Answer</summary>About 333 requests/s per process (Lessons 39 and 40).</details>

{:start="3"}
3. Why can a least-requests balancer favor a broken instance?
<details markdown="1"><summary>Answer</summary>Failing fast keeps its in-flight count low (Lesson 37).</details>

{:start="4"}
4. What must happen before an instance stops accepting connections?
<details markdown="1"><summary>Answer</summary>The balancer should stop sending to it (Lesson 38).</details>

{:start="5"}
5. Why can a closed-model load test look healthy during stalls?
<details markdown="1"><summary>Answer</summary>Waiting users stop sending, so affected requests are never generated (Lesson 41).</details>

{:start="6"}
6. What does a lease-based limiter give up?
<details markdown="1"><summary>Answer</summary>Exactness: tokens can be stranded or spent later (Lesson 42).</details>

{:start="7"}
7. Why does autoscaling not absorb a sudden spike?
<details markdown="1"><summary>Answer</summary>Detection and instance start take time (Lesson 39).</details>

## 3. Part B — Lab: the moving bottleneck (90 minutes)

```js
// Usage: POOL=5 CPU_MS=3 node lab.mjs [rate]   (starts a server process, then drives it with open load)
import { createServer } from 'node:http';
import { fork } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const POOL = Number(process.env.POOL ?? 5), CPU_MS = Number(process.env.CPU_MS ?? 3);

if (process.argv[2] === 'server') {
  let busy = 0, waitTotal = 0, served = 0; const queue = [];
  const acquire = () => (busy < POOL ? (busy++, Promise.resolve()) : new Promise((r) => queue.push(r)));
  const release = () => (queue.length ? queue.shift()() : busy--);
  let elu;
  const server = createServer(async (req, res) => {
    if (req.url === '/stats') {
      const u = performance.eventLoopUtilization(elu).utilization;
      return res.end(JSON.stringify({ loop: u, wait: served ? waitTotal / served : 0 }));
    }
    elu ??= performance.eventLoopUtilization();
    const t = performance.now();
    await acquire();
    waitTotal += performance.now() - t; served++;
    await new Promise((r) => setTimeout(r, 20));                    // a 20 ms query
    release();
    const until = performance.now() + CPU_MS; while (performance.now() < until); // serialization etc.
    res.end('ok');
  });
  server.listen(0, () => process.send(server.address().port));
} else {
  const rate = Number(process.argv[2] ?? 400), seconds = 10;
  const child = fork(process.argv[1], ['server']);
  const port = await new Promise((r) => child.once('message', r));
  const base = `http://127.0.0.1:${port}`;
  const latencies = [], pending = [], t0 = performance.now();
  let inWindow = 0, failed = 0;
  for (let i = 0; i < rate * seconds; i++) {
    const due = t0 + (i * 1000) / rate;
    if (due - performance.now() > 1) await new Promise((r) => setTimeout(r, due - performance.now()));
    pending.push(fetch(base).then((r) => r.text()).then(() => {
      latencies.push(performance.now() - due);
      if (performance.now() - t0 <= seconds * 1000) inWindow++;
    }).catch(() => failed++));
  }
  let stats; // retried, because an overloaded server may drop this request too
  while (!stats) stats = await fetch(`${base}/stats`).then((r) => r.json()).catch(() => null);
  await Promise.all(pending);
  latencies.sort((a, b) => a - b);
  console.log(`POOL=${POOL} CPU_MS=${CPU_MS} offered ${rate}/s -> completed ${Math.round(inWindow / seconds)}/s, ` +
    `p99 ${latencies[Math.floor(latencies.length * 0.99)].toFixed(0)} ms, mean pool wait ${stats.wait.toFixed(0)} ms, event loop ${(100 * stats.loop).toFixed(0)}%` + (failed ? `, failed ${failed}` : ''));
  child.kill();
}
```

**Before running**, compute both limits for `POOL=5 CPU_MS=3` and predict throughput and the symptom at 400 req/s. Then decide which **one** change you would make. Run:

```bash
POOL=5  CPU_MS=3 node lab.mjs 400
POOL=20 CPU_MS=3 node lab.mjs 400
POOL=20 CPU_MS=1 node lab.mjs 400
POOL=5  CPU_MS=1 node lab.mjs 400
POOL=5  CPU_MS=3 node lab.mjs 150
```

<details markdown="1"><summary>One measured run (open after yours)</summary>

Node 22, 2 cores, 10 s of open load:

| Pool | CPU ms | Offered | Completed | p99 | Mean pool wait | Event loop busy |
|---|---|---|---|---|---|---|
| 5 | 3 | 400 | 212/s | 8,733 ms | 2,372 ms | 74% |
| 20 | 3 | 400 | 312/s | 7,472 ms | 379 ms | 100% |
| 20 | 1 | 400 | 399/s | 34 ms | 0 ms | 50% |
| 5 | 1 | 400 | 233/s | 7,046 ms | 2,103 ms | 33% |
| 5 | 3 | 150 | 150/s | 31 ms | 0 ms | 50% |

- The pool binds first (theory 250/s; measured lower, plausibly because the busy loop also delays releasing connections).
- Enlarging it exposes the CPU limit: **removing one bottleneck reveals the next**.
- At pool 5, reducing CPU alone barely helps: CPU was not the binding limit.
- Low event loop use with high pool wait points away from CPU.
- "Completed" counts only responses inside the 10 s window; the rest finished later, long after real users would have left.

On macOS some connections may also be dropped at `POOL=20 CPU_MS=3`, because the system queues few waiting connections (128 by default). The script then prints `failed`.

The simulated query never slows down under concurrency. A real database would, so a bigger pool is not a free fix.

</details>

**Extend:** add a maximum queue and an acquire timeout. Show that useful throughput and p99 change, and explain who gets the errors.

## 4. Part C — Incident (30 minutes)

Invented. During a campaign: p95 rises from 200 ms to 6 s; API CPU is 35%; database CPU is 40%; autoscaling on CPU does nothing; adding two instances manually makes errors worse.

Write hypotheses, the evidence for each, containment and fix.

<details markdown="1"><summary>Discussion</summary>

Low CPU on both sides suggests **waiting** on a limit: a pool, database connections, locks on a hot row, or a slow external call. More instances add connections, which may hit the database's connection limit or increase contention. Look at pool wait, database connection count and lock waits, and traces for time spent. Contain by shedding optional work and limiting concurrency; do not keep scaling out. These are hypotheses until measured.

</details>

## 5. Part D — Review milestone M4: capacity plan for 10×

Start from today's peak of 580 req/s (assumed) and plan for 5,800. Include:

1. Traffic mix, reads and writes, and growth assumptions.
2. Per-component capacity, marked **measured** or **assumed**.
3. The order in which limits will be hit.
4. Changes, with cost and lead time.
5. Failure headroom: one instance, one zone.
6. Load tests that would validate the plan, and triggers for each step.

```mermaid
flowchart LR
  T["Target load"] --> P["Per-component demand"]
  P --> C["Capacity per unit"]
  C --> B["First limit"]
  B --> A["Action and cost"]
  A --> V["Validate by test"]
  V --> P
```

Send it for feedback. The milestone stays open until you confirm completion.

## 6. Phase 4 project (P4)

Put three API instances behind a reverse proxy; test draining, health checks and overload.

**Acceptance criteria**

- A rolling restart under load with no failed requests, or every failure explained.
- One instance killed: measured detection time and error count.
- Shallow liveness and a readiness check, with the database-down behavior documented.
- Overload at twice capacity: bounded latency and explicit rejections.
- An open-model test report following Lesson 41.

## 7. Common weaknesses to check

- Capacity numbers without saying where they came from.
- Changing several limits at once.
- Forgetting connections, third-party quotas and bandwidth.
- Planning for averages, not peak with a failure.

## 8. Interview preparation

**"Scale this to 10×."** Clarify the mix, estimate, name the first limit and how you would confirm it, then the next.

## 9. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Part A closed-book |
| In 1 week | Predict a new pool and CPU combination, then run it |
| In 3 weeks | Redo the incident from memory |
| In Phase 5 | Revisit which work in your plan could become asynchronous |

## 10. Key takeaways

- Compute every limit; the smallest binds.
- Evidence of waiting differs from evidence of computing.
- Fixes move bottlenecks.
- A capacity plan is a set of hypotheses with tests.

## 11. Further reading

- Brendan Gregg, the USE method: https://www.brendangregg.com/usemethod.html
- Google, *Site Reliability Engineering*, handling overload: https://sre.google/sre-book/handling-overload/
- Node.js, `performance.eventLoopUtilization`: https://nodejs.org/api/perf_hooks.html

**Source types:** the lab is a model with a simulated query, measured once on one sandbox. The incident is invented. Load figures are assumptions.

**Next:** Lesson 44 — Partial failure, partitions, unreliable networks and failure detection.
