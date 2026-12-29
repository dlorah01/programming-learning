---
layout: default
title: "Lesson 38 — Consistent hashing, global routing, TLS termination, draining and spikes"
---
# Lesson 38 — Consistent hashing, global routing, TLS termination, draining and spikes

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 37](37_load_balancing.md)

**Phase:** 4 — Traffic, capacity and scale · **Prerequisites:** Lesson 37 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. Why is liveness that checks the database dangerous?
<details markdown="1"><summary>Answer</summary>A database outage would restart every instance without helping (Lesson 37).</details>

{:start="2"}
2. What does consistent hashing reduce?
<details markdown="1"><summary>Answer</summary>The number of keys that move when nodes are added or removed (Lesson 29).</details>

{:start="3"}
3. What does the TLS handshake cost on a new connection?
<details markdown="1"><summary>Answer</summary>At least an extra round trip before data, with TLS 1.3 full handshake (Lesson 12).</details>

## Learning objectives

- Use hashing for affinity without depending on it for correctness.
- Route users across regions and know how fast routing changes.
- Decide where TLS ends.
- Deploy without dropping requests, and survive spikes.

## 1. Context

Traffic management is safe or unsafe mostly during **change**: a node leaves, a region fails, a deploy rolls, a campaign starts.

## 2. Intuition

Closing a supermarket till properly: put up the "closed" sign, serve the people already in line, then leave.

## 3. Hashing for affinity

Sending the same key to the same instance raises local cache hit ratios. **Rendezvous hashing** is a simple alternative to the ring from Lesson 29: score every node for the key and take the highest.

```js
import { createHash } from 'node:crypto';
const score = (node, key) => createHash('sha1').update(`${node}|${key}`).digest().readUInt32BE(0);
export const owner = (nodes, key) => nodes.reduce((best, n) => (score(n, key) > score(best, key) ? n : best));

const keys = Array.from({ length: 50_000 }, (_, i) => `clinic-${i}`);
const before = ['a', 'b', 'c', 'd'], after = ['a', 'b', 'd'];
const moved = keys.filter((k) => owner(before, k) !== owner(after, k));
console.log(`removed c: moved ${(100 * moved.length / keys.length).toFixed(1)}%, all were c's: ${moved.every((k) => owner(before, k) === 'c')}`);
```

**Run:** removing one of four nodes moved **25.1%** of keys, all of them the removed node's. It costs one score per node, fine for tens of nodes.

Affinity is an optimization. Membership views differ briefly, so two instances may both believe they own a key. Never use this alone to guarantee "only one worker". Bounded-load variants move work off an overloaded owner.

## 4. Global routing

```mermaid
flowchart TB
  U1[Users in Colombia] --> R["DNS or anycast routing"]
  U2[Users in Europe] --> R
  R --> A["Region A: LB, API, primary DB"]
  R --> B["Region B: LB, API, replica"]
  B -->|writes cross the ocean| A
```

| Method | How | Note |
|---|---|---|
| GeoDNS or latency DNS | Different answers per resolver | Clients and resolvers cache; change is not immediate (Lesson 11) |
| Anycast | One address announced from many places | Network chooses; "near" in routing terms |
| Global L7 proxy or CDN | Terminates near the user, forwards | Vendor dependency, more control |

| Topology | Gains | Pays |
|---|---|---|
| One region plus CDN | Simple | Regional outage is an outage |
| Active-passive | Recovery option | Idle cost, failover rarely exercised |
| Active-active reads | Low read latency | Replication lag |
| Active-active writes | Locality and availability | Conflicts or cross-region coordination |

Adding application regions without moving data can make latency **worse**, because each request may make several cross-region queries.

## 5. TLS termination

| Where TLS ends | Gains | Pays |
|---|---|---|
| At the edge or balancer, plain inside | Central certificates, L7 routing | Internal traffic readable |
| Terminate and re-encrypt | Encrypted on every hop | Certificates and CPU |
| Pass-through to the service | End-to-end | No L7 features at the balancer |
| Mutual TLS between services | Both sides authenticated | Issuance and rotation machinery |

For health or payment data, re-encrypt internally unless you have a clear, approved reason not to. Automate renewal and alert on expiry.

## 6. Draining

```mermaid
sequenceDiagram
  participant O as Orchestrator
  participant LB as Balancer
  participant I as Instance
  O->>LB: remove from rotation
  O->>I: SIGTERM
  I->>I: stop accepting, finish in-flight
  I-->>O: exit before the deadline
```

```js
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';

if (process.argv[2] === 'server') {
  const graceful = process.argv[3] === 'graceful';
  const server = createServer((req, res) => setTimeout(() => res.end('done'), 500));
  server.listen(3999, () => process.send('ready'));
  if (graceful) process.on('SIGTERM', () => {
    server.close(() => process.exit(0));               // stop accepting; wait for in-flight
    setTimeout(() => process.exit(1), 10_000).unref(); // hard deadline
  });
} else {
  for (const mode of ['abrupt', 'graceful']) {
    const child = spawn(process.execPath, [process.argv[1], 'server', mode], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    await new Promise((r) => child.once('message', r));
    const call = () => fetch('http://127.0.0.1:3999').then((r) => r.text(), (e) => e.cause?.code ?? e.message);
    const inflight = Array.from({ length: 20 }, call);
    await new Promise((r) => setTimeout(r, 200));
    const exited = new Promise((r) => child.once('exit', (code, signal) => r(signal ?? code)));
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 50));
    const late = await call();
    const results = await Promise.all(inflight);
    console.log(mode, '| in-flight completed:', results.filter((r) => r === 'done').length, 'of 20',
      '| new request:', late, '| exit:', await exited);
  }
}
```

**Run** (Node 22): killed abruptly, **0 of 20** in-flight requests completed; with a handler, **20 of 20**. New requests were refused in both cases, which is why the balancer must stop sending **first**.

In real platforms removal and the signal can happen in parallel, so a short delay before closing is common. Also handle: queue consumers (stop taking work, finish or return it), WebSockets (tell clients to reconnect, with jitter), and database pools. Give every drain a hard deadline. In containers, make sure your process actually receives the signal.

## 7. Traffic spikes

| Defense | Handles | Limit |
|---|---|---|
| Spare capacity | Small, instant spikes | Cost |
| Autoscaling | Sustained growth | Takes time to start and warm |
| CDN and caching | Repeated reads | Not personalized writes |
| Queue | Bursty writes that can wait | Delay, backlog must drain |
| Load shedding | Protects core work | Some users are refused |
| Waiting room | Planned surges | User experience |

Shed **early and cheaply** with `429` or `503` and `Retry-After`, dropping optional work before bookings. Lesson 65 returns to resilience patterns.

## 8. Quantitative example

**Assumption:** capacity 600/s. A campaign takes traffic from 300/s to 900/s at once; new instances need 90 s to serve.

- Excess: 300/s × 90 s = **27,000 requests** that cannot be served in time.
- Queueing them all, with 1,200/s capacity after scaling and 900/s arriving, drains at 300/s: **another 90 s**, with waits far beyond user patience.

So shed or pre-scale. For a planned campaign, scale **before** it.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Long drain | Fewer errors | Slow deploys |
| Multi-region | Latency and resilience | Data complexity |
| Affinity | Cache hits | Skew, weaker interchangeability |
| Shedding | Stability | Visible refusals |

## 10. Failure scenarios

**A. Errors during every rollout.** No drain. *Fix:* readiness off, delay, graceful close.

**B. Failover region falls over.** It was never sized or warmed. *Fix:* capacity and drills.

**C. Reconnect storm.** All sockets reconnect together. *Fix:* jittered backoff.

**D. Certificate expired internally.** *Fix:* automated rotation and alerts.

## 11. Production considerations

- Rehearse region failover and failback.
- Track in-flight requests at shutdown and forced kills.
- Know scale-up time, measured.
- Decide shedding priorities before the incident.

## 12. Common mistakes

1. Relying on DNS for second-level failover.
2. Affinity used as a lock.
3. Autoscaling as the only spike plan.
4. Shutdown that exits immediately.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose TLS handling for a public API, an internal service with patient data and a TCP pass-through.

**Level 2**
2. Add graceful shutdown to a NestJS app and test it under load during a restart.
3. Extend rendezvous hashing with weights and verify the distribution.

**Level 3**
4. p99 doubled after adding a second region. Explain and fix.

**Level 4**
5. Write a plan for a campaign with 5× traffic: capacity, shedding, drills and rollback.

## 14. System design questions

1. Design global routing for a SaaS with data residency.
2. Drain 100,000 WebSocket connections during a deploy.

## 15. Interview preparation

**"How do you deploy without downtime?"** Readiness, draining, deadlines, compatible schema and API changes.

**"A sudden spike?"** What absorbs it in the first seconds, then minutes, and what you refuse.

## 16. Key takeaways

- Remove from rotation, then drain, then exit.
- Regions are a data decision.
- Autoscaling is slower than a spike.
- Affinity speeds things up; it guarantees nothing.

## References

- Thaler and Ravishankar, rendezvous hashing (1998): https://doi.org/10.1109/90.663936
- Mirrokni et al., "Consistent Hashing with Bounded Loads": https://arxiv.org/abs/1608.01350
- Node.js, `server.close()`: https://nodejs.org/api/http.html#serverclosecallback
- Kubernetes, pod termination: https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination
- RFC 8446, TLS 1.3: https://www.rfc-editor.org/rfc/rfc8446
- Google, *Site Reliability Engineering*, handling overload: https://sre.google/sre-book/handling-overload/

**Source types:** hashing results are research and measurement; platform shutdown behavior is product-specific. Scripts ran on one machine. Section 8 uses assumptions.

**Next:** Lesson 39 — Vertical and horizontal scale, state and autoscaling.
