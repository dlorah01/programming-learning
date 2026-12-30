---
layout: default
title: "Lesson 44 — Partial failure, partitions, unreliable networks and failure detection"
---
# Lesson 44 — Partial failure, partitions, unreliable networks and failure detection

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 43](43_review_4_find_the_bottleneck.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lessons 14 and 28 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. A request times out. What do you know about its effect?
<details markdown="1"><summary>Answer</summary>Nothing: it may not have run, may have run, or may still run (Lesson 14).</details>

{:start="2"}
2. Why can asynchronous replication lose acknowledged writes on failover?
<details markdown="1"><summary>Answer</summary>The primary confirms before the replica has the data (Lesson 28).</details>

{:start="3"}
3. What makes a retried write safe?
<details markdown="1"><summary>Answer</summary>An idempotency key or a naturally idempotent operation (Lesson 14).</details>

## 1. Learning objectives

You will be able to:

- Distinguish total failure from partial failure and name the fault types.
- Explain what a timeout can and cannot tell you.
- Describe full, partial and one-way partitions.
- Choose failure-detection timeouts using numbers.
- Write a failure model for a feature.

## 2. Context

In one process, a function call returns, throws, or the whole program dies. Across machines there is a fourth outcome: **you do not know**. Your Angular app already meets this when a submit spinner times out. In a backend with a database, a queue and third parties, it happens on every arrow in the diagram.

**Partial failure** means some components work while others do not, and the working ones cannot reliably tell which is which.

## 3. Intuition

You post a letter asking a colleague to book a room, and hear nothing. The letter may be lost, they may be on holiday, the room may be booked and their reply lost, or the reply may arrive tomorrow. Silence has many causes and they call for different actions.

## 4. Technical foundations

### 4.1 What a network can do

On an asynchronous network (no guaranteed upper bound on delay), a message can be lost, delayed, delivered more than once by retries, or reordered across connections. TCP orders and retransmits bytes **within one connection**. It does not tell your application that the peer processed them, and it does not survive the connection.

TCP can also wait a long time. With Linux's `tcp_retries2` at its default of 15 (the value on this lesson's sandbox), the kernel documentation gives a hypothetical 924.6 seconds, about 15 minutes, before an unacknowledged connection is dropped. Set application deadlines.

### 4.2 Fault models

| Model | A faulty node | Example |
|---|---|---|
| Crash-stop | Stops and never returns | Destroyed VM |
| Crash-recovery | Stops, returns, may have lost memory | Restarted container |
| Omission | Drops some messages | Overflowing buffer |
| Timing | Is correct but too slow | Long garbage-collection pause |
| Byzantine | Behaves arbitrarily or maliciously | Corrupted or hostile node |

Most business systems assume crash-recovery with omissions and delays, and do **not** tolerate Byzantine faults inside the trust boundary. State that assumption.

**Gray failure** is a component that is partly broken: it passes its health check while failing real requests (Huang et al., 2017).

### 4.3 Partitions

```mermaid
flowchart TB
  subgraph Z1["Zone A"]
    A1["API 1"]
    P[("Primary DB")]
  end
  subgraph Z2["Zone B"]
    A2["API 2"]
    S[("Replica DB")]
  end
  M["Failover monitor"]
  A1 --> P
  A2 -. "cut" .-> P
  P -. "replication cut" .-> S
  M --> P
  M --> S
```

Responsibilities: APIs serve requests, the primary accepts writes, the replica copies them, the monitor decides about promotion. Failure points: here the zones cannot talk, yet the monitor sees both. API 2 gets errors, the replica goes stale, and the primary is **healthy**. Promoting the replica now would create two writers.

- **Full partition:** two groups cannot communicate.
- **Partial partition:** A reaches B and C, but B cannot reach C.
- **One-way (asymmetric):** requests arrive, replies do not.

### 4.4 Failure detection

A detector turns silence into a suspicion, using heartbeats or probes. It can be wrong in two ways:

- **Completeness** problem: a dead node is not suspected (or only late).
- **Accuracy** problem: a live node is suspected.

In a fully asynchronous system you cannot have perfect detection, because slow and dead look the same. Chandra and Toueg (1996) formalized this with unreliable failure detectors. The related FLP result (1985) shows that no deterministic protocol can guarantee consensus terminates in an asynchronous system if even one process may crash. Practical systems use timing assumptions that usually hold, which you will meet again in [Lesson 49](49_consensus_raft_paxos.md).

Improvements on a single fixed timeout:

| Technique | Idea | Cost |
|---|---|---|
| Several missed heartbeats | Tolerates isolated loss | Slower detection |
| Phi accrual | Outputs a suspicion level from observed arrival times | Assumes the past predicts the present |
| Indirect probing (SWIM) | Ask others to ping the target before suspecting | Extra messages and protocol |
| Real-traffic signals | Count errors and latency of actual calls | Needs traffic |
| Quorum of observers | One observer cannot evict a node alone | Needs several independent observers |

## 5. Example: the booking confirmation

The API asks an SMS provider to send a confirmation and times out.

| What happened | Retry blindly | Do nothing |
|---|---|---|
| Request lost | Correct | Patient gets no SMS |
| Sent, reply lost | Duplicate SMS | Correct |
| Still in progress | Possible duplicate | Correct |

Better: store intent in the outbox, send with a provider idempotency key if the provider documents one, record the state as `unknown` on timeout, and reconcile by querying status. For a booking payment, never turn `unknown` into `failed` without checking.

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Sent: success reply
  Pending --> Failed: definite rejection
  Pending --> Unknown: timeout or reset
  Unknown --> Sent: status check says sent
  Unknown --> Pending: confirmed not sent, or retry with same key
```

The important state is `Unknown`. A schema with only success and failure forces a lie.

```sql
CREATE TABLE notification (
  id         uuid PRIMARY KEY,           -- also the idempotency key
  status     text NOT NULL CHECK (status IN ('pending','sent','failed','unknown')),
  attempts   int  NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notification (updated_at) WHERE status = 'unknown';
```

## 6. Implementation labs

### 6.1 One symptom, different truths

```js
import { createServer } from 'node:http';
import net from 'node:net';

let applied = 0, mode = 'ok';
const api = createServer((req, res) => { applied++; res.end('created'); });
await new Promise((r) => api.listen(0, r));

// A TCP proxy standing in for "the network": it can lose either direction.
const proxy = net.createServer((client) => {
  const upstream = net.connect(api.address().port);
  client.on('data', (d) => mode !== 'drop-request' && upstream.write(d));
  upstream.on('data', (d) => mode !== 'drop-response' && client.write(d));
  client.on('error', () => {}); upstream.on('error', () => {});
  client.on('close', () => upstream.destroy());
});
await new Promise((r) => proxy.listen(0, r));
let port = proxy.address().port;

async function call(label) {
  const before = applied, t = Date.now();
  let seen;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/bookings`, {
      method: 'POST', headers: { connection: 'close' }, signal: AbortSignal.timeout(500),
    });
    seen = await r.text();
  } catch (e) { seen = e.cause?.code ?? e.name; }
  console.log(`${label.padEnd(16)} client saw ${seen.padEnd(14)} after ${String(Date.now() - t).padStart(3)} ms, server applied ${applied - before}`);
}

for (mode of ['ok', 'drop-request', 'drop-response']) await call(mode);
const spare = net.createServer();                      // find a port, then leave nothing on it
await new Promise((r) => spare.listen(0, r));
port = spare.address().port; spare.close();
await call('nothing listening');
proxy.close();
api.closeAllConnections(); api.close();
```

Predict each row, then run `node ambiguity.mjs`. Measured (Node 22, times vary by a few ms):

| Fault | Client saw | Server applied |
|---|---|---|
| None | `created` | 1 |
| Request lost | `TimeoutError` after ~500 ms | 0 |
| Response lost | `TimeoutError` after ~500 ms | **1** |
| Nothing listening | `ECONNREFUSED` after ~3 ms | 0 |

The two timeouts are identical to the client. A refusal on a **new** connection is informative; a reset or close after sending is not.

A mistake made while writing this lab: the first version "stopped the proxy" to test refusal, but the HTTP client reused an open pooled connection, so the request still arrived and the client saw a timeout. Closing a listener does not close existing connections. Draining (Lesson 38) depends on this.

### 6.2 Timeout against false alarms

```js
// Deterministic simulation: heartbeats every 100 ms; suspect after `timeout` ms of silence.
let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const arrivals = [];
let sentAt = 0;
for (let i = 0; i < 360_000; i++) {                       // 10 hours of a healthy node
  sentAt += 100;
  if (rand() < 0.0005) sentAt += 200 + rand() * 1800;     // process pause: 0.2 to 2 s
  if (rand() < 0.001) continue;                           // lost heartbeat
  const delay = 2 + -Math.log(1 - rand()) * 5 + (rand() < 0.002 ? rand() * 400 : 0);
  arrivals.push(sentAt + delay);
}
arrivals.sort((a, b) => a - b);

for (const timeout of [150, 300, 500, 1000, 2000, 3000]) {
  let falseSuspicions = 0;
  for (let i = 1; i < arrivals.length; i++) if (arrivals[i] - arrivals[i - 1] > timeout) falseSuspicions++;
  console.log(`timeout ${String(timeout).padStart(4)} ms: ${String(falseSuspicions).padStart(4)} false suspicions in 10 h; a real crash is noticed about ${timeout - 100} to ${timeout} ms later`);
}
```

Output:

| Timeout | False suspicions per 10 h | Crash noticed after |
|---|---|---|
| 150 ms | 1,157 | 50–150 ms |
| 300 ms | 159 | 200–300 ms |
| 500 ms | 145 | 400–500 ms |
| 1,000 ms | 106 | 0.9–1.0 s |
| 2,000 ms | 9 | 1.9–2.0 s |
| 3,000 ms | 0 | 2.9–3.0 s |

The pause and loss rates are **invented**, so only the shape transfers: short timeouts trip on ordinary noise, and the curve falls slowly until the timeout exceeds the longest common pause. Zero here is not zero in production. Measure your own inter-arrival gaps.

Cost of one false suspicion decides the timeout. Removing an instance from a load balancer is cheap. Promoting a database is expensive and risky.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Short timeout | Fast recovery | Flapping, needless failovers |
| Long timeout | Stability | Longer outage |
| Automatic failover | No human delay | Can act on a wrong view |
| Manual failover | Judgment | Minutes of downtime |
| Stop serving when isolated | No conflicting writes | Unavailable for that side |
| Keep serving when isolated | Available | Divergence to reconcile |

The last two rows lead to [Lesson 47](47_cap_and_pacelc.md) on CAP and PACELC.

## 8. Failure scenarios

| Scenario | Symptom | Mitigation |
|---|---|---|
| Long pause on a lease holder | It resumes and keeps acting | Fencing tokens ([Lesson 50](50_leader_election_leases_fencing.md)) |
| Zone partition | Each side thinks the other died | Quorum; minority stops writing |
| Gray failure | Green checks, red users | Judge by real-request errors and latency |
| Overload | Heartbeats late, nodes evicted, load shifts, more evictions | Separate health traffic, cap evictions |
| Shared dependency slow | Every instance "unhealthy" at once | Fail open in the balancer; keep liveness shallow |

```mermaid
sequenceDiagram
  participant M as Monitor
  participant A as Node A
  participant B as Node B
  participant DB as Storage
  A->>DB: acting as leader
  Note over A: pauses for 5 s
  M--xA: no heartbeat received
  M->>B: you are leader
  B->>DB: write
  Note over A: resumes, unaware
  A->>DB: stale write
```

Nothing crashed, and there are still two leaders. A timeout cannot prevent this; the storage must reject stale writers.

## 9. Production considerations

- Set a deadline on every remote call, and propagate the remaining budget.
- Log and count `unknown` outcomes separately; alert if they are not being reconciled.
- Record **who** could not reach **whom**, not only "node down".
- Test faults deliberately in a non-production environment: delay, loss, one-way cuts. Linux `tc netem` or a fault-injecting proxy such as Toxiproxy can do this (neither was run here).
- Check the documented defaults of your platform's health and eviction timers; they differ by product and version.

## 10. Common mistakes

- Reading a timeout as "it failed".
- Assuming that if I can reach a node, others can.
- Testing only clean crashes, never slowness or one-way loss.
- Tuning timeouts to the average instead of the observed tail.
- Letting one observer trigger an irreversible action.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Name five fault models or failure types and a clinic SaaS example of each.

**Level 2 — Apply.** Add a mode to `ambiguity.mjs` that delays the request by 800 ms. What does the client see, and what has the server applied at 500 ms and at 1 s?

**Level 3 — Design.** Require three consecutive missed intervals, or add three observers with a majority rule, to `detector.mjs`. Report false suspicions and detection time. State whether your observers' errors are independent.

**Level 4 — Architect.** Write the failure model for "book an appointment and charge a deposit": for each arrow, list lost, slow, duplicated and unknown outcomes, the state you store, and who reconciles.

## 12. System design questions

1. How would you decide that a region is down?
2. Which actions in your system must never run on a single observer's opinion?
3. What should a minority partition of a booking service still be allowed to do?

## 13. Interview preparation

**"How do you detect that a server failed?"** Say that you can only suspect it. Name heartbeats or probes, the timeout trade-off, confirmation by several observers, and what happens if the suspicion is wrong.

**Follow-up:** "What if it was only slow?" Expect to discuss stale writers, idempotency and fencing.

## 14. Key takeaways

- A remote call has three outcomes: success, failure, **unknown**.
- Slow and dead cannot be told apart with certainty.
- Partitions can be partial and one-way.
- A timeout is a policy that trades detection speed against false alarms.
- Make actions safe even when the suspicion is wrong.

## 15. References

- Bailis and Kingsbury, "The Network is Reliable": https://queue.acm.org/detail.cfm?id=2655736
- Chandra and Toueg, unreliable failure detectors: https://dl.acm.org/doi/10.1145/226643.226647
- Fischer, Lynch and Paterson, FLP impossibility: https://dl.acm.org/doi/10.1145/3149.214121
- Das, Gupta and Motivala, SWIM: https://www.cs.cornell.edu/projects/Quicksilver/public_pdfs/SWIM.pdf
- Hayashibara et al., the phi accrual failure detector: https://doi.org/10.1109/RELDIS.2004.1353004
- Huang et al., "Gray Failure": https://dl.acm.org/doi/10.1145/3102980.3103005
- Alquraan et al., network-partitioning failures (OSDI 2018): https://www.usenix.org/conference/osdi18/presentation/alquraan
- Linux IP sysctl documentation: https://www.kernel.org/doc/html/latest/networking/ip-sysctl.html

**Source types:** fault models, FLP and failure-detector results are research and theory. The TCP figure is Linux documentation. The labs were run once on one sandbox; the detector's noise rates are invented. Design advice is recommendation.

**Next:** Lesson 45 — Physical, logical and vector clocks; causality and ordering.
