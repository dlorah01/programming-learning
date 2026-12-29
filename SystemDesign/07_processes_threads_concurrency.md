---
layout: default
title: "Lesson 7 — Processes, Threads, the Event Loop, Concurrency and Parallelism"
---
# Lesson 7 — Processes, Threads, the Event Loop, Concurrency and Parallelism

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 6](06_review_phase_0.md)

**Phase 1 · Prerequisites:** Lesson 1 · **Study time:** about 3–4 hours, plus exercises

## 0. Retrieval warm-up

1. What does Little's Law relate?
2. Why can CPU be low while requests are very slow?
3. Why does an in-memory lock fail with two app instances?
4. At 10 ms CPU per request, what is the most requests per second one core can serve?

<details markdown="1">
<summary>Check your answers</summary>

1. In-flight work, arrival rate and time in the system.
2. Requests are waiting (on a pool, network, lock or disk), not computing.
3. Each instance has its own memory.
4. 100, as a theoretical ceiling with no headroom.
</details>

## 1. Learning objectives

1. Explain processes, threads and scheduling.
2. Distinguish concurrency from parallelism, and I/O-bound from CPU-bound work.
3. Explain how Node.js serves many requests on one JavaScript thread.
4. Choose a concurrency model and size it.
5. Recognize event-loop blocking and races in single-threaded code.

## 2. Context

"We added more instances and it is still slow." Often nobody knows what each instance can do at once. Capacity, latency isolation and failure behavior all depend on how work is scheduled.

## 3. Intuition: a restaurant kitchen

- A **process** is a separate kitchen with its own pantry.
- A **thread** is a cook. Cooks in one kitchen share the pantry.
- A **core** is a stove position: only so many cooks can cook at the same instant.
- **Concurrency:** one cook manages several dishes, switching while water boils.
- **Parallelism:** several cooks work at the same instant.

## 4. Technical foundations

### 4.1 Processes and threads

```mermaid
flowchart TB
  subgraph P1[Process A: private virtual memory]
    H1[(Shared heap)]
    T1[Thread 1: own stack] --- H1
    T2[Thread 2: own stack] --- H1
  end
  subgraph P2[Process B: private virtual memory]
    T3[Thread 1] --- H2[(Heap)]
  end
  P1 <-->|IPC or network| P2
```

| | Process | Thread |
|---|---|---|
| Memory | Isolated | Shared within the process |
| Communication | Messages, sockets, pipes, explicit shared memory | Shared memory |
| Fault isolation | A crash normally stays inside it | A fatal fault can end the whole process |
| Cost | Higher | Lower |
| Main hazard | Communication overhead | Data races |

### 4.2 Scheduling and context switches

The operating system runs threads on cores in short turns and can interrupt them (**preemption**). A thread is running, ready or blocked. A **context switch** saves one and restores another. It costs time directly, and indirectly because CPU caches go cold.

More runnable threads than cores means they wait in turn. Adding threads to CPU-bound work does not add CPU.

### 4.3 Concurrency versus parallelism, CPU versus I/O

| Work | Spends time | Examples | Scales with |
|---|---|---|---|
| **I/O-bound** | Waiting | Database query, HTTP call | Concurrency: many waits at once |
| **CPU-bound** | Computing | Image resize, password hashing, large JSON | Cores |

**Amdahl's law** limits speedup when part of the work is serial: `speedup = 1 / (s + (1 − s) / n)`. With 10% serial work and 8 cores, the speedup is about 4.7, not 8.

### 4.4 Common server models

| Model | How it handles waiting | Strength | Cost |
|---|---|---|---|
| Process per request or worker | OS blocks the process | Isolation | Memory |
| Thread per request | OS blocks the thread | Simple sequential code | Stacks, switching, pool limits |
| Event loop | Registers interest, runs a callback later | Many idle connections cheaply | Long computation stalls everything |
| Lightweight threads (Go goroutines, Java virtual threads) | Runtime parks the task | Sequential style at high concurrency | Downstream limits still apply |

In your Scala work: a `Future` runs on an execution context's threads. Blocking calls on a small compute pool can starve it, so blocking work is usually given its own pool.

### 4.5 The Node.js event loop

Your JavaScript runs on one main thread. Waiting is handed to the operating system (network sockets) or to libuv's **thread pool** (including file system work, `dns.lookup`, and some crypto and compression). The pool has 4 threads by default, set with `UV_THREADPOOL_SIZE`.

```mermaid
flowchart LR
  T[timers] --> P[pending callbacks] --> Po[poll: I/O events] --> C[check: setImmediate] --> Cl[close callbacks] --> T
  subgraph Outside the JavaScript thread
    K[OS kernel: sockets]
    TP[libuv thread pool]
  end
  K --> Po
  TP --> Po
```

Between callbacks, Node drains `process.nextTick` callbacks and promise **microtasks**. A chain that keeps scheduling more of them can starve I/O. Since libuv 1.45 (Node.js 20), timers run after the poll phase, so do not rely on fine ordering between timers and `setImmediate`.

The key rule: the event loop is **cooperative**. Nothing interrupts a long synchronous callback.

`async` does not move computation off the main thread:

```ts
async function report(rows: Row[]) {
  return rows.map(expensiveCalculation); // still blocks every request
}
```

## 5. Experiments

Run these yourself. The numbers below are from a 2-core Linux sandbox with Node 22; yours will differ.

### 5.1 Blocking the loop

`server.mjs`:

```js
import { createServer } from 'node:http';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const burn = (ms) => { const end = Date.now() + ms; while (Date.now() < end); };

if (!isMainThread) {
  parentPort.on('message', (ms) => { burn(ms); parentPort.postMessage('done'); });
} else {
  const worker = new Worker(new URL(import.meta.url));
  const waiting = [];
  worker.on('message', () => waiting.shift().end('done'));

  createServer((req, res) => {
    if (req.url === '/inline') { burn(500); return res.end('done'); }
    if (req.url === '/worker') { waiting.push(res); return worker.postMessage(500); }
    res.end('ok'); // /health
  }).listen(3000);
}
```

`client.mjs`, in a separate process:

```js
const base = 'http://127.0.0.1:3000';
const get = (path) => fetch(base + path).then((r) => r.text());

await get('/health'); // warm up the connection
for (const path of ['/inline', '/worker']) {
  const slow = get(path);
  await new Promise((r) => setTimeout(r, 50)); // let the slow request start
  const t = performance.now();
  await get('/health');
  console.log(`health during ${path}: ${Math.round(performance.now() - t)} ms`);
  await slow;
}
```

Observed: `/health` took **454 ms** while the loop computed inline, and **2 ms** while a worker computed. One slow endpoint delays unrelated ones, including health checks, which can make a load balancer remove a busy instance.

This demo uses one worker and no queue limit. Production code needs a bounded pool, error handling and timeouts.

### 5.2 The thread pool

```js
import { pbkdf2 } from 'node:crypto';
const start = performance.now();
for (let i = 1; i <= 8; i++) {
  pbkdf2('secret', 'salt', 600_000, 64, 'sha512', () =>
    console.log(`task ${i} done at ${Math.round(performance.now() - start)} ms`));
}
```

| Pool size | Observed |
|---|---|
| 4 (default) | Four finished near 0.4–0.55 s, four near 1.0 s |
| 8 | All eight finished near 1.0–1.1 s |

The total time was about the same. With 2 cores, more threads changed **who waits**, not how much CPU exists.

## 6. Implementation patterns

### 6.1 Concurrent I/O, with a limit

```ts
export async function mapLimit<T, R>(
  items: T[], limit: number, fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be >= 1');
  const results = new Array<R>(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++; // safe: no await between read and increment
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}
```

A sequential `for` loop with `await` is slow for independent calls. `Promise.all` over 10,000 items can exhaust connections. A limit is the middle way. If one call fails, this version rejects while other lanes continue; decide whether that is acceptable.

### 6.2 Races without threads

```ts
let available = 1;

async function reserve(charge: () => Promise<void>) {
  if (available <= 0) throw new Error('sold out');
  await charge();   // other requests run here
  available -= 1;   // two callers can both arrive
}
```

One thread prevents two lines of JavaScript from running simultaneously. It does **not** make a sequence with an `await` atomic. With several instances, enforce the rule in the database:

```sql
UPDATE events SET available = available - 1
WHERE id = $1 AND available > 0
RETURNING available;
```

No returned row means sold out (or no such event). Lesson 9 goes deeper.

## 7. Architecture implications

```mermaid
flowchart TD
  W{What dominates?} -->|Waiting on I/O| E[Event loop; bound the concurrency]
  W -->|Short CPU work| M[Several processes or instances]
  W -->|Occasional heavy CPU| WT[Worker thread pool]
  W -->|Long, retryable or bursty CPU| Q[Queue and separate workers]
```

| Option | Gains | Costs |
|---|---|---|
| More processes on a machine (`cluster`, process manager) | Uses cores, isolates crashes | Separate memory, more connections |
| More container instances | Redundancy and scaling | Orchestration, shared state outside |
| Worker threads | Keeps the loop responsive | Data transfer, pool management |
| Separate worker service | Independent scaling and failure | Queue, operations, duplicates |

**Sizing link to Lesson 3:** 580 RPS × 10 ms = 5.8 busy cores. One event loop can use about one core for JavaScript, so at 60% utilization you need about 10 processes.

**State:** because requests may reach any process, sessions, counters and caches kept in process memory are not shared.

## 8. Failure scenarios

| Symptom | Likely mechanism | Check | Response |
|---|---|---|---|
| All endpoints slow together | Blocked event loop | Event-loop delay, CPU profile | Move or split the work |
| File or hashing latency rises, CPU moderate | Thread pool queue | Which operations use the pool | Limit, resize, measure |
| Memory grows until restart | Unbounded queue of pending work | Heap and queue length | Bound it and reject early |
| One core at 100%, others idle | One process on a multi-core host | Per-core usage | Run more processes |
| Errors after deploy | Process killed with work in flight | Shutdown logs | Stop accepting, finish, then exit |

Watch the loop directly:

```ts
import { monitorEventLoopDelay } from 'node:perf_hooks';

const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();
setInterval(() => {
  console.log({ p99ms: delay.percentile(99) / 1e6 });
  delay.reset();
}, 10_000).unref();
```

## 9. Production considerations

- Check how much CPU your container may really use before choosing process counts.
- Multiply pools: processes × pool size must fit the database's connection limit.
- Set timeouts on everything that waits.
- Handle `SIGTERM` with a deadline.
- Load test with realistic payload sizes; JSON work grows with them.

## 10. Common mistakes

1. "Node is single-threaded, so there are no races."
2. "`async` makes it non-blocking."
3. "More threads means more throughput."
4. Using workers for ordinary database calls, which are already non-blocking.
5. Starting one process per core and forgetting memory and connections.

## 11. Exercises

**Level 1**

1. Explain concurrency and parallelism with an example from a React or Node project.
2. Classify: bcrypt hashing, a REST call, generating a 50 MB CSV, a `SELECT`, image thumbnails.

**Level 2**

{:start="3"}
3. Predict the output of this **CommonJS** script, then run it. Which lines have no guaranteed order?

```js
console.log('A');
setTimeout(() => console.log('B'), 0);
setImmediate(() => console.log('C'));
Promise.resolve().then(() => console.log('D'));
process.nextTick(() => console.log('E'));
console.log('F');
```

{:start="4"}
4. A request uses 4 ms of CPU and waits 96 ms. What is the CPU ceiling per process, and how many requests are in flight at that rate?
5. With 30% serial work, what is the maximum speedup on 16 cores? And with unlimited cores?

**Level 3**

{:start="6"}
6. A NestJS API generates PDFs inline; each takes 2 s of CPU. Traffic is 3 per second. Calculate the cores needed, explain the user impact and compare two designs.
7. Twelve instances, 4 processes each, pool of 10 per process; the database allows 200 connections. What happens, and what are your options?

**Level 4**

{:start="8"}
8. Run experiment 5.1, add the event-loop monitor and record p99. Then add a bounded queue of 10 that returns `503` when full.

## 12. System design questions

1. In the submission system of Lesson 5, where would virus scanning run, and why?
2. What happens when a CPU-heavy feature shares a process with login?
3. When would you choose a different language or runtime for one component? At what cost?
4. What changes at 10× traffic for an I/O-bound service versus a CPU-bound one?

## 13. Interview preparation

- "How does Node handle thousands of connections?" — kernel notification, event loop, thread pool for some work, and the blocking limitation.
- "Process or thread?" — isolation, memory sharing, cost, failure.
- "The API got slow after adding an export feature. Debug it." — measure loop delay and CPU before proposing a fix.

## 14. Key takeaways

- Concurrency manages many tasks; parallelism executes them simultaneously.
- I/O-bound work needs bounded concurrency; CPU-bound work needs cores.
- A long synchronous callback stalls every request in that process.
- An `await` is a point where shared state can change.
- More threads do not create CPU.

## 15. References

- Node.js, [The Node.js Event Loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick).
- Node.js, [Don't Block the Event Loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop).
- Node.js documentation, [Worker threads](https://nodejs.org/api/worker_threads.html) and [Performance hooks](https://nodejs.org/api/perf_hooks.html).
- Remzi and Andrea Arpaci-Dusseau, [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): processes, threads and scheduling.

**Source types:** scheduling and Amdahl's law are theory; event loop details are specific to Node.js and libuv versions; timings are measurements from one machine.

---

**Next:** Lesson 8 — CPU, memory, storage, filesystems and I/O.
