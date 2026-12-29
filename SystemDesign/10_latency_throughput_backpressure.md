---
layout: default
title: "Lesson 10 — Latency, Throughput, Complexity and Backpressure"
---
# Lesson 10 — Latency, Throughput, Complexity and Backpressure

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 9](09_synchronization_races_deadlocks.md)

**Phase 1 · Prerequisites:** Lessons 3, 7 and 8 · **Study time:** about 3–4 hours, plus exercises

## 0. Retrieval warm-up

1. State Little's Law.
2. Name three resources that can be exhausted.
3. What broke the pool deadlock in Lesson 9?
4. What is the difference between latency, IOPS and throughput for storage?
5. Why did the naive counter lose updates even inside a transaction?

<details markdown="1">
<summary>Check your answers</summary>

1. In-flight work = arrival rate × mean time in the system.
2. For example connections, file descriptors, memory.
3. The acquire timeout.
4. Time per operation, operations per second, bytes per second.
5. Read-compute-write at Read Committed lets another transaction interleave.
</details>

## 1. Learning objectives

1. Separate latency, throughput and utilization.
2. Explain why waiting grows sharply near saturation.
3. Reason about tail latency in fan-out.
4. Estimate how cost grows with input size.
5. Design backpressure and load shedding.

## 2. Context

Most production slowdowns are not slow code on an idle system. They are **queues**. Systems that accept more work than they can finish can stay busy while delivering almost nothing useful.

## 3. Intuition: a supermarket checkout

- **Service time:** scanning your items.
- **Latency:** waiting in line plus scanning.
- **Throughput:** customers served per minute.
- **Utilization:** fraction of time the cashier is busy.

If customers arrive faster than the cashier works, the line grows without limit. Even slightly below capacity, random bunching creates long lines.

## 4. Technical foundations

### 4.1 Definitions

| Term | Meaning |
|---|---|
| Latency / response time | Time for one request as experienced at a stated point |
| Service time | Time actually spent working on it |
| Throughput | Work completed per unit time |
| Goodput | Completed work that is still **useful** |
| Bandwidth | Maximum data rate of a link |
| Utilization | Demand divided by capacity |

Raising throughput can raise latency: batching serves more items per second while each may wait for its batch.

### 4.2 The hockey stick

For an idealized single server with random (Poisson) arrivals and exponentially distributed service times (the M/M/1 model):

`mean time in system = S / (1 − ρ)` where S is mean service time and ρ is utilization below 1.

With S = 10 ms:

| Utilization | Mean time |
|---|---|
| 50% | 20 ms |
| 80% | 50 ms |
| 90% | 100 ms |
| 95% | 200 ms |
| 99% | 1,000 ms |

Real systems differ, but the shape is the lesson: **the last few percent of capacity are very expensive**. This is why we planned for about 60% CPU earlier.

### 4.3 Where latency adds up

```mermaid
flowchart LR
  C[Client network] --> Q1[Server accept queue] --> E[Event loop delay] --> P[Pool wait] --> D[DB execution and locks] --> R[Serialization] --> C2[Response network]
```

Measure each segment. "The database is slow" often turns out to be time waiting for a connection.

- **Sequential** calls add their latencies.
- **Parallel** calls take about as long as the slowest.

### 4.4 Tail latency amplification

If each backend call has a 1% chance of being slow, independently, a request that needs `n` of them is slow with probability `1 − 0.99^n`:

| Calls | Chance of hitting a slow one |
|---|---|
| 1 | 1% |
| 10 | 9.6% |
| 50 | 39% |
| 100 | 63% |

A rare event for a component becomes a common experience for users. Responses: fewer calls, smaller variance, deadlines, partial results, and sometimes **hedged requests** (send a second copy of a safe, idempotent read after a delay, with a budget).

### 4.5 Complexity

Big-O describes how cost grows with input size `n`.

| Class | Example | n × 10 means roughly |
|---|---|---|
| O(1) | Hash lookup, average case | Same |
| O(log n) | B-tree index search | A little more |
| O(n) | Table scan | 10× |
| O(n log n) | Sort | A bit over 10× |
| O(n²) | Search inside a loop | 100× |

Measured with 20,000 orders and 20,000 customers: searching an array inside the loop took **289 ms**, a `Map` took **7 ms**.

```ts
const slow = orders.map((o) => customers.find((c) => c.id === o.customerId));

const byId = new Map(customers.map((c) => [c.id, c]));
const fast = orders.map((o) => byId.get(o.customerId));
```

The distributed version is the **N+1 query**: 1 query for a list, then 1 per item. At 1 ms per round trip and 500 items, that is at least 500 ms. Use a join or one `WHERE id = ANY($1)` query.

Constants matter too: for small `n` a "worse" algorithm may win, and Lesson 8 showed that locality changes real cost.

## 5. Experiment: overload

A simulated server handles one job every 10 ms (100/s). Work arrives at 120/s for 30 s. A result is useful only if returned within 1 s.

```js
// overload.mjs
const SERVICE = 10, TIMEOUT = 1000, DURATION = 30_000;

function simulate(maxQueue, dropExpired) {
  let serverFreeAt = 0, rejected = 0, useful = 0, wasted = 0, skipped = 0, worst = 0;
  let starts = []; // start times of accepted jobs that are still waiting
  for (let i = 0; i < DURATION * 0.12; i++) {
    const now = (i * 1000) / 120;
    starts = starts.filter((s) => s > now);
    if (starts.length >= maxQueue) { rejected++; continue; }
    const start = Math.max(now, serverFreeAt);
    if (dropExpired && start + SERVICE - now > TIMEOUT) { skipped++; continue; }
    serverFreeAt = start + SERVICE;
    starts.push(start);
    const latency = serverFreeAt - now;
    worst = Math.max(worst, latency);
    latency <= TIMEOUT ? useful++ : wasted++;
  }
  return { useful, wasted, rejected, skipped, worstMs: Math.round(worst) };
}

console.log('unbounded      ', simulate(Infinity, false));
console.log('queue of 20    ', simulate(20, false));
console.log('deadline check ', simulate(Infinity, true));
```

| Policy (3,600 arrivals) | Useful | Wasted work | Turned away | Worst latency of work done |
|---|---|---|---|---|
| Unbounded queue | **595** | 3,005 | 0 | about 6 s |
| Queue limited to 20 | **3,020** | 0 | 580 | 210 ms |
| Skip work that cannot meet the deadline | **3,099** | 0 | 501 | 1,000 ms |

The same server did about five times more useful work by **refusing** some of it. In the unbounded case it stayed 100% busy producing answers nobody was waiting for.

This is a deterministic model with one server and known service time. Real service times vary, so a real deadline check needs an estimate and a safety margin. It also ignores clients that retry, which makes the unbounded case worse.

## 6. Backpressure

**Backpressure** tells the producer to slow down. When the producer cannot slow down (public traffic), you must **shed** load.

```mermaid
flowchart LR
  P[Producer] --> Q[(Bounded queue)] --> W[Consumer]
  Q -. full: wait, reject or drop .-> P
```

| Strategy | Use when | Cost |
|---|---|---|
| Block or await the producer | You control it (file pipeline) | Slows upstream |
| Pull: consumer requests work | Workers reading a queue | Polling, batching choices |
| Reject (`429` or `503`, optionally `Retry-After`) | Public API | Clients must back off |
| Drop | Data is replaceable (some telemetry) | Lost data |
| Prioritize | Some work matters more | Policy; low priority may starve |
| Degrade | A cheaper answer is acceptable | Extra code path |

`429` signals a client's rate limit; `503` signals the service cannot handle it now.

In Node streams, `write()` returning `false` means stop and wait for `drain`; `pipeline` does this for you. Ignoring it grows memory.

```ts
import { once } from 'node:events';
import type { Writable } from 'node:stream';

export async function writeAll(out: Writable, chunks: Iterable<string>) {
  for (const chunk of chunks) {
    if (!out.write(chunk)) await once(out, 'drain');
  }
  out.end();
}
```

A durable queue (the outbox, a broker) **absorbs** bursts. It does not create capacity: if arrivals stay above processing, the backlog and its age grow. Watch **age of the oldest item**.

## 7. Architecture implications and trade-offs

| Choice | Gains | Costs |
|---|---|---|
| Short queue | Predictable latency | More rejections during bursts |
| Long queue | Rides out short bursts | Slow responses, stale work |
| Low target utilization | Latency headroom | Money |
| Batching | Throughput | Added wait |
| Parallel fan-out | Lower typical latency | More load, tail amplification |

A rule of thumb for queue length: allowed waiting time × processing rate. To wait at most 200 ms at 100/s, about 20.

## 8. Failure scenarios

| Scenario | Mechanism | Response |
|---|---|---|
| Retry storm | Timeouts cause retries, raising load further | Retry limit, backoff with jitter, retry budget |
| Cascading failure | Slow dependency fills callers' pools, then their callers' | Deadlines, bulkheads, circuit breakers (Lesson 65) |
| Memory crash | Unbounded in-memory queue | Bound it |
| Fine in test, slow in production | O(n²) with real data volume | Realistic data |
| Autoscaling too late | Spike faster than new instances start | Headroom, shedding |

## 9. Production considerations

- For each service watch **rate, errors, duration**; for each resource, **utilization, saturation, errors**.
- Track percentiles, queue depth, queue age, rejections and event-loop delay.
- Propagate a **deadline** to downstream calls so abandoned work stops.
- Decide before an incident what to shed first. Keep health checks and critical operations from starving.
- Load test **past** capacity and confirm the system recovers when load drops.

## 10. Common mistakes

1. Treating average latency as user experience.
2. Fixing overload with bigger queues or longer timeouts.
3. Running near 100% utilization and calling it efficient.
4. Adding parallelism against an already saturated database.
5. Measuring throughput and ignoring goodput.

## 11. Exercises

**Level 1**

1. Give an example where throughput improves and latency worsens.
2. What complexity is checking each new tag against all existing tags in an array? Improve it.

**Level 2**

{:start="3"}
3. With S = 20 ms under M/M/1, compute the mean time at 60%, 90% and 98%.
4. A page calls 20 services, each slow 0.5% of the time. How often is the page slow?
5. Workers process 50 jobs/s; you accept a maximum wait of 3 s. What queue limit follows?

**Level 3**

{:start="6"}
6. A checkout calls inventory, pricing, coupons and recommendations in sequence, 80 ms each. Redesign for latency and failure. What is optional?
7. Debug: during a sale, CPU is 100%, throughput is normal, yet almost every user sees a timeout. Explain and act.

**Level 4**

{:start="8"}
8. Modify the simulation so each timed-out request retries once. Then add a retry budget. Compare.
9. **Project P1:** load test a small NestJS and PostgreSQL API, find its first bottleneck and show the evidence.

## 12. System design questions

1. What should the booking system shed first at overload?
2. Where are the queues in the Lesson 5 submission design?
3. What happens at 10× arrivals for 2 minutes? For 2 days?
4. Which requests in your own product can be answered in a degraded way?

## 13. Interview preparation

- "p99 is bad but the average is fine. Why?" — tail causes: queues, garbage collection, locks, cold caches, slow dependencies, large tenants; say how you would isolate each.
- "How do you handle a traffic spike?" — headroom, scaling speed, queueing where work can wait, shedding where it cannot.
- "What is backpressure?" — define it, give a mechanism and what happens without it.

## 14. Key takeaways

- Latency rises steeply as utilization approaches capacity.
- Fan-out turns rare slowness into common slowness.
- Growth rate and round trips often dominate.
- Bounded queues and deadlines protect goodput.
- A queue buys time, not capacity.

## 15. References

- Jeffrey Dean and Luiz André Barroso, [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/).
- Google SRE book, [Handling Overload](https://sre.google/sre-book/handling-overload/) and [Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/).
- Amazon Builders' Library, [Using load shedding to avoid overload](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/).
- Node.js, [Backpressuring in Streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams).

**Source types:** M/M/1 and complexity classes are theory with stated assumptions; the overload figures come from a simulation; queue sizing is a heuristic.

---

**Next:** Lesson 11 — TCP/IP, addressing, NAT, DNS, TCP and UDP.
