---
layout: default
title: "Lesson 8 — CPU, Memory, Storage, Filesystems and I/O"
---
# Lesson 8 — CPU, Memory, Storage, Filesystems and I/O

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 7](07_processes_threads_concurrency.md)

**Phase 1 · Prerequisites:** Lesson 7 · **Study time:** about 3–4 hours, plus exercises

## 0. Retrieval warm-up

1. What is the difference between I/O-bound and CPU-bound work?
2. What happens to other requests during a long synchronous callback in Node?
3. Why did 8 pool threads not finish the hashing work sooner on 2 cores?
4. How many copies did we assume when sizing storage for the booking system, and why is a standby not a backup?

<details markdown="1">
<summary>Check your answers</summary>

1. One mostly waits; the other mostly computes.
2. They wait; the event loop cannot interrupt it.
3. The limit was CPU, not threads.
4. Three. A standby repeats mistakes such as a bad delete.
</details>

## 1. Learning objectives

1. Explain the memory hierarchy and why access pattern matters.
2. Distinguish latency, throughput and IOPS.
3. Describe what happens between `write()` and durable storage.
4. State what a system may lose in a crash.
5. Choose between buffering and streaming.

## 2. Context

Two questions recur in every design: **where does the time go?** and **what survives a crash?** "The API returned success" means very little until you know what was made durable first.

## 3. Intuition: distance from the desk

Registers are what is in your hand; cache is on the desk; RAM is a shelf in the room; an SSD is the storeroom down the hall; another region is another city. Farther is larger and cheaper per byte, and slower.

```mermaid
flowchart LR
  R[CPU registers] --> C[CPU caches] --> M[RAM<br/>about 100 ns] --> S[SSD<br/>about 100 µs] --> N[Network storage or remote service<br/>milliseconds]
```

These are orders of magnitude, not guarantees.

## 4. Technical foundations

### 4.1 CPU and locality

The CPU loads memory in **cache lines** (commonly 64 bytes) and guesses what you will need next. Reading neighbors in order (**spatial locality**) or the same data again (**temporal locality**) is cheap. Jumping around forces waits on RAM.

A CPU can therefore be "busy" while mostly stalled on memory.

### 4.2 Memory

- Each process sees **virtual memory**, mapped to physical pages by the OS.
- The **stack** holds call frames; the **heap** holds longer-lived objects.
- In JavaScript, V8 garbage-collects the heap. More live objects means more collection work and possible pauses. `Buffer` memory is largely outside the V8 heap, so watch the process's total memory (RSS), not only heap usage.
- When memory runs out, a system may **swap** (very slow) or kill a process. A container exceeding its memory limit is typically killed.

### 4.3 Three numbers for storage

| Measure | Meaning | Limits |
|---|---|---|
| Latency | Time for one operation | Sequential dependent steps |
| IOPS | Operations per second | Many small random operations |
| Throughput | Bytes per second | Large sequential transfers |

`throughput = IOPS × operation size`. For example, 3,000 IOPS × 8 KB = 24 MB/s, even if the volume allows far more bandwidth for large transfers.

### 4.4 The write path

```mermaid
flowchart LR
  A[Application buffer] -->|write| P[OS page cache<br/>volatile RAM]
  P -->|writeback or fsync| D[Device cache]
  D -->|flush| N[(Nonvolatile media)]
```

`write()` returning usually means the data reached the **page cache**. It survives your process crashing, but not necessarily power loss. `fsync()` asks the OS to push it to stable storage and waits. Its guarantee depends on the filesystem, device and virtualization honoring the flush.

Creating or renaming a file also changes its **directory**. On Linux, making that entry durable needs an `fsync` on the directory as well.

The page cache also serves reads, which is why a second read is often far faster than the first. Benchmarks that ignore this mislead.

### 4.5 Durability levels

| Data is in | Survives process crash | Survives power loss | Survives losing the machine |
|---|---|---|---|
| Application memory | No | No | No |
| OS page cache | Yes | No | No |
| Flushed local disk | Yes | Yes, if flush is honored | No |
| Also confirmed on another machine | Yes | Yes | Yes, if that machine survives |
| Independent backup | Restores past state after deletion or corruption, up to the backup point |||

### 4.6 How databases use this

Updating scattered data pages and flushing each would be slow. Databases first append a record of the change to a **write-ahead log** (WAL), flush the log, and update data pages later. After a crash they replay the log.

PostgreSQL normally waits for the WAL flush before reporting a commit. With `synchronous_commit = off` it does not: recent commits can be **lost** in a crash, though the database is not corrupted by that setting. Turning `fsync` off is far more dangerous and risks corruption.

```sql
BEGIN;
SET LOCAL synchronous_commit TO OFF;   -- only this transaction
INSERT INTO page_views (path) VALUES ('/home');
COMMIT;
```

Acceptable for disposable analytics events; not for a payment or a confirmed booking.

One flush can cover many concurrent commits (**group commit**). So a 2 ms flush limits one sequential client to about 500 commits/s, but not all clients together.

### 4.7 Block, file and object storage

| Type | Interface | Typical use | Watch for |
|---|---|---|---|
| Block | Raw volume with a filesystem on it | Database disks | Usually attached to one machine; IOPS limits |
| File | Shared directories | Shared content, older applications | Latency and locking semantics |
| Object | Whole objects by key over HTTP | Uploads, backups, media | No ordinary in-place edits; higher latency per request |

A container's writable layer disappears with the container. Keep lasting data in a volume or an external store.

## 5. Experiments

Measured on one 2-core cloud sandbox with ext4 and Node 22. Run them; expect different numbers.

### 5.1 Cost of a flush

```js
// fsync.mjs
import { open, rm } from 'node:fs/promises';

async function run(label, sync) {
  const file = await open('test.log', 'w');
  const line = Buffer.alloc(200, 'x');
  const start = performance.now();
  for (let i = 0; i < 500; i++) {
    await file.write(line);
    if (sync) await file.sync();
  }
  console.log(label, ((performance.now() - start) / 500).toFixed(3), 'ms per write');
  await file.close();
  await rm('test.log');
}
await run('write only   ', false);
await run('write + fsync', true);
```

Observed: **0.037 ms** without flush, **0.187 ms** with. In a virtual machine you cannot tell from this alone what the physical hardware guarantees.

### 5.2 Locality

```js
// locality.mjs
const n = 1 << 24;
const data = new Int32Array(n).fill(1);
const sequential = new Int32Array(n).map((_, i) => i);
const shuffled = sequential.slice();
for (let i = n - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
function sum(order, label) {
  const start = performance.now();
  let total = 0;
  for (let i = 0; i < n; i++) total += data[order[i]];
  console.log(label, Math.round(performance.now() - start), 'ms', total);
}
sum(sequential, 'sequential');
sum(shuffled, 'random    ');
```

Observed: **34 ms** sequential, **185 ms** random. Same number of additions.

### 5.3 Buffering versus streaming

Compressing a 300 MB file:

```js
// whole file in memory
await writeFile('out.gz', gzipSync(await readFile('big.bin')));

// in chunks, with backpressure
await pipeline(createReadStream('big.bin'), createGzip(), createWriteStream('out.gz'));
```

Observed peak process memory: **341 MiB** buffered, **72 MiB** streamed. The test file was highly repetitive, so the output was tiny; less compressible data would raise the buffered figure. `gzipSync` also blocks the event loop.

`pipeline` slows the reader when the writer cannot keep up, and reports errors from every stage. This is **backpressure** (Lesson 10).

## 6. Implementation: replace a file safely

```ts
import { open, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function writeDurably(path: string, content: string) {
  const temp = `${path}.${process.pid}.tmp`;
  const file = await open(temp, 'w');
  try {
    await file.writeFile(content);
    await file.sync();            // 1. contents durable
  } finally {
    await file.close();
  }
  await rename(temp, path);       // 2. readers see old or new, not half
  const dir = await open(dirname(path), 'r');
  try {
    await dir.sync();             // 3. the new name durable
  } finally {
    await dir.close();
  }
}
```

This is for Linux on a local filesystem. It does not coordinate concurrent writers in one process (they would share the temporary name), and leftover temporary files need cleanup. For application data, a database usually solves these problems better.

**Atomic** and **durable** are different: rename gives readers all-or-nothing; the flushes give survival.

## 7. Architecture implications and trade-offs

| Decision | Gains | Costs |
|---|---|---|
| Flush before acknowledging | Fewer lost writes | Latency |
| Batch writes | Fewer flushes, more throughput | Waiting; a batch can be lost if not yet acknowledged safely |
| Cache in memory | Speed | Memory, staleness, cold start |
| Stream | Bounded memory | More careful error handling; harder to validate the whole first |
| Local disk for uploads | Simple | Lost or invisible when instances change |
| Object storage | Durable managed storage, shared by instances | Network latency, API cost |

**Back to earlier lessons:** direct upload in Lesson 5 keeps file bytes out of API memory. A booking confirmation is only safe because the database flushed the appointment and outbox row together.

## 8. Failure scenarios

| Symptom | Likely cause | Check |
|---|---|---|
| Container restarts during exports | Memory limit exceeded by buffering | Peak RSS, exit reason |
| Writes suddenly slow | Volume IOPS or burst allowance exhausted | Volume metrics |
| Database stops accepting writes | Disk full, often logs or WAL | Disk usage and growth alerts |
| Recent data gone after power failure | Acknowledged before flush | Durability settings |
| Uploaded files "disappear" | Stored on an instance's local disk | Deployment design |
| Fast test, slow production | Data fitted in cache during the test | Realistic data size |

## 9. Production considerations

- Alert on disk fill **rate**, not only percentage.
- Monitor RSS, garbage collection, I/O wait, IOPS against the limit and queue depth.
- Rotate logs.
- Test restores; record how long they take.
- Read what your managed service promises about durability and replication instead of assuming.

## 10. Common mistakes

1. "`write` returned, so it is saved."
2. "Replicated means backed up."
3. Reading whole user-sized files into memory.
4. Sizing storage by capacity and forgetting IOPS.
5. Disabling durability settings to pass a benchmark.

## 11. Exercises

**Level 1**

1. Order by latency: intercontinental call, RAM access, SSD read, same-zone database query.
2. For each, say how much loss is acceptable: password change, page view counter, invoice, draft autosave.

**Level 2**

{:start="3"}
3. A volume gives 6,000 IOPS and 250 MB/s. What limits 16 KB random reads? 1 MB sequential reads?
4. An export endpoint loads 80 MB per request. With 20 concurrent requests and a 1 GB limit, what happens?

**Level 3**

{:start="5"}
5. A service writes orders to a local file, returns 201, and a cron job uploads them every minute. List every way to lose an order and propose a design.
6. Debug: p99 write latency jumps every few minutes while CPU is low. Give three hypotheses and how to separate them.

**Level 4**

{:start="7"}
7. Run the three experiments and record results. Change the record size in 5.1 and batch 10 writes per flush. Explain the change.

## 12. System design questions

1. In the submission system, what exactly must be durable before showing "submitted"?
2. Which data in the booking system could use asynchronous commit?
3. What is your RPO if the only copy is on one flushed disk and the machine is destroyed?

## 13. Interview preparation

- "What happens when a database commits?" — log record, flush, acknowledgment, pages later, recovery by replay.
- "Why are sequential writes attractive?" — throughput and fewer scattered operations; then note that SSD behavior differs from spinning disks.
- "How would you process a 10 GB upload?" — direct to object storage, stream or chunk, resumable, asynchronous processing, bounded memory.

## 14. Key takeaways

- Access pattern can matter as much as operation count.
- Latency, IOPS and throughput are different limits.
- Success from `write` is not durability.
- Say which failures your data survives.
- Stream large data to bound memory.

## 15. References

- Linux manual, [fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html).
- PostgreSQL, [Reliability](https://www.postgresql.org/docs/current/wal-reliability.html) and [Asynchronous Commit](https://www.postgresql.org/docs/current/wal-async-commit.html).
- Node.js, [Streams](https://nodejs.org/api/stream.html).
- Arpaci-Dusseau, [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): virtual memory, I/O devices and persistence.

**Source types:** hierarchy and write-ahead logging are fundamentals; flush behavior depends on OS, filesystem and hardware; database settings are PostgreSQL-specific; timings are single-machine measurements.

---

**Next:** Lesson 9 — Race conditions, locks, deadlocks and resource limits.
