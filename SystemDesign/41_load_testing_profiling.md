---
layout: default
title: "Lesson 41 — Load, stress, spike and soak testing; profiling and bottlenecks"
---
# Lesson 41 — Load, stress, spike and soak testing; profiling and bottlenecks

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 40](40_littles_law_queueing_tail_latency.md)

**Phase:** 4 — Traffic, capacity and scale · **Prerequisites:** Lesson 40 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. What does Little's Law require?
<details markdown="1"><summary>Answer</summary>A stable system with consistent boundaries and units (Lesson 40).</details>

{:start="2"}
2. Why not average p99 across instances?
<details markdown="1"><summary>Answer</summary>Percentiles do not combine that way; merge the distributions (Lesson 40).</details>

{:start="3"}
3. What makes a requirement testable?
<details markdown="1"><summary>Answer</summary>Stimulus, environment and a response measure (Lesson 2).</details>

## Learning objectives

- Choose the right kind of performance test for a question.
- Generate load that does not hide problems.
- Find a bottleneck systematically.
- Report results honestly.

## 1. Context

Estimates tell you what might happen. A test tells you what this build does under this load in this environment.

## 2. Intuition

Testing a bridge: normal traffic, more until something gives, a sudden convoy, and weeks of use to find fatigue.

| Test | Question | Shape |
|---|---|---|
| Load | Do we meet targets at expected peak? | Ramp and hold |
| Stress | Where and how does it break? | Increase until failure |
| Spike | What happens on a sudden jump, and after? | Step up, step down |
| Soak | What degrades over hours? | Steady, long |
| Breakpoint per unit | What can one instance sustain? | One instance, rising |

## 3. Before you run

Write the hypothesis and pass criteria, for example: *at 580 req/s with realistic mix, p95 < 300 ms and errors < 0.1% for 30 minutes*. Then make realistic: data volume and skew, request mix, cache warmth, think time, connection reuse, and environment. Never load test production or third parties without authorization and a stop plan.

## 4. Open and closed load

A **closed** model has a fixed number of users who wait for each answer. An **open** model sends requests on a schedule regardless. When the server stalls, closed users stop sending, so the test **omits** the requests that would have suffered.

```js
import { createServer } from 'node:http';

// A server that freezes for 1 s once every 5 s.
let frozenUntil = 0;
const start = Date.now();
const server = createServer((req, res) => {
  const wait = Math.max(0, frozenUntil - Date.now());
  setTimeout(() => res.end('ok'), wait + 5);
});
const freezer = setInterval(() => (frozenUntil = Date.now() + 1000), 5000);
await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/`;
const call = async () => (await fetch(url)).text();
const report = (name, ms) => {
  ms.sort((a, b) => a - b);
  const p = (q) => ms[Math.floor(ms.length * q)].toFixed(0);
  console.log(`${name.padEnd(7)} requests ${String(ms.length).padStart(5)}  p50 ${p(0.5)} ms  p95 ${p(0.95)} ms  p99 ${p(0.99)} ms`);
};

async function closed(users, seconds) {       // each user waits for the answer
  const ms = [], end = performance.now() + seconds * 1000;
  await Promise.all(Array.from({ length: users }, async () => {
    while (performance.now() < end) { const t = performance.now(); await call(); ms.push(performance.now() - t); }
  }));
  report('closed', ms);
}
async function open(rate, seconds) {          // arrivals follow a clock
  const ms = [], pending = [], t0 = performance.now();
  for (let i = 0; i < rate * seconds; i++) {
    const due = t0 + (i * 1000) / rate;
    const delay = due - performance.now();
    if (delay > 1) await new Promise((r) => setTimeout(r, delay));
    pending.push(call().then(() => ms.push(performance.now() - due))); // measured from the schedule
  }
  await Promise.all(pending);
  report('open', ms);
}
await closed(10, 20);
await open(200, 20);
clearInterval(freezer); server.close();
```

**Run** against a server frozen for 1 s in every 5 s:

| Generator | Requests | p50 | p95 | p99 |
|---|---|---|---|---|
| closed, 10 users | 24,714 | 7 ms | 9 ms | **13 ms** |
| open, 200/s | 4,000 | 6 ms | **765 ms** | **963 ms** |

Same server, opposite conclusions. Public traffic is usually closer to open. The two runs also send different rates, so compare the shape of the tail, not throughput.

Tools: k6, Gatling, Vegeta, autocannon. In k6, arrival-rate executors give an open model. Illustrative script, **not executed here**:

```js
export const options = {
  scenarios: { peak: {
    executor: 'ramping-arrival-rate', startRate: 50, timeUnit: '1s', preAllocatedVUs: 200,
    stages: [{ target: 580, duration: '5m' }, { target: 580, duration: '30m' }],
  } },
  thresholds: { http_req_duration: ['p(95)<300'], http_req_failed: ['rate<0.001'] },
};
```

Also check that the **generator** is not the bottleneck: its CPU, sockets and network.

## 5. Finding the bottleneck

```mermaid
flowchart TB
  S["Symptom at target load"] --> U["For each resource: utilization, saturation, errors"]
  U --> H["Hypothesis"]
  H --> C["Change one thing"]
  C --> M["Measure again"]
  M --> S
```

This is the **USE** method for resources (CPU, memory, disk, network, pools). For services, watch **RED**: rate, errors, duration. Removing one bottleneck reveals the next.

| Sign | Likely direction |
|---|---|
| One core at 100%, event loop lag | CPU work on the loop: profile |
| Low CPU, rising pool wait | Dependency or pool limit |
| Memory rising through soak | Leak or unbounded cache |
| Throughput flat while load rises | A saturated or serial part |

## 6. Profiling

```js
const slowDedupe = (items) => items.filter((x, i) => items.indexOf(x) === i);
const format = (items) => items.map((x) => `id-${x}`).join(',');
const data = Array.from({ length: 40_000 }, (_, i) => i % 20_000);
for (let i = 0; i < 3; i++) format(slowDedupe(data));
```

`node --cpu-prof hot.mjs` writes a profile that opens in Chrome DevTools.

**Run:** `slowDedupe` had **97.6%** of self time. `indexOf` inside `filter` is quadratic; `[...new Set(items)]` is linear. A CPU profile does not show time spent **waiting** on I/O: use traces and database statistics for that.

Microbenchmarks mislead easily (warm-up, optimization, unrealistic data). Profile the real path.

## 7. Quantitative example

**Assumption:** target 580 req/s; one instance meets latency up to 210 req/s in a breakpoint test.

- Planned utilization 70% → 147 req/s per instance.
- 580 / 147 = 3.9 → **4 instances**, plus one for failure = **5**.

For percentiles, sample size matters: p99 from 1,000 requests rests on about **10** observations.

## 8. Reporting

State build, environment, data size, mix, load model, duration, results with percentiles and errors, the bottleneck, and what was **not** tested.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Production-like environment | Trustworthy numbers | Cost and data handling |
| Testing in production | Real behavior | Risk, needs isolation and abort |
| Tests in CI | Catch regressions | Noisy, small scale |
| Long soak | Finds leaks | Slow feedback |

## 10. Failure scenarios

**A. Test passed, launch failed.** Uniform keys, warm cache, tiny data. *Fix:* realistic skew and cold start.

**B. Numbers vary 2× between runs.** Shared or noisy environment. *Fix:* repeat and control.

**C. The test emails real customers.** *Fix:* stub external effects.

**D. Errors make latency look great.** Fast failures. *Fix:* separate successful and failed requests.

## 11. Common mistakes

1. Reporting averages only.
2. Closed model for public traffic without noting it.
3. Changing several things between runs.
4. No pass criteria.

## 12. Production considerations

- Keep dashboards that match test metrics, so you can compare.
- Re-run after major changes; capacity numbers expire.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose a test type for: a payroll day, a memory complaint, a TV advert.

**Level 2**
2. Load test your API with an open model; report as in section 8.
3. Profile an endpoint and fix its top cost.

**Level 3**
4. Throughput stops at 300 req/s with all CPUs low. Plan the investigation.

**Level 4**
5. Design a performance testing strategy for the clinic SaaS with budgets in CI and quarterly stress tests.

## 14. System design questions

1. How would you load test a system that calls a paid payment provider?
2. How do you estimate capacity for a feature with no traffic yet?

## 15. Interview preparation

**"How do you find a bottleneck?"** Targets, reproduce, measure resources, hypothesis, one change, verify.

## 16. Key takeaways

- Decide the question before the tool.
- Closed-loop tests can hide stalls.
- Profile CPU; trace waiting.
- Results are valid only for their conditions.

## References

- Schroeder et al., "Open Versus Closed: A Cautionary Tale" (NSDI 2006): https://www.usenix.org/conference/nsdi-06/open-versus-closed-cautionary-tale
- Brendan Gregg, the USE method: https://www.brendangregg.com/usemethod.html
- Grafana k6 documentation: https://grafana.com/docs/k6/latest/
- Node.js, `--cpu-prof`: https://nodejs.org/api/cli.html#--cpu-prof

**Source types:** open and closed models are research; USE and RED are conventions. Measurements come from one sandbox. Section 7 uses assumptions.

**Next:** Lesson 42 — Case study: distributed rate limiter.
