---
layout: default
title: "Lesson 37 — L4 and L7 load balancing, algorithms, health checks and sessions"
---
# Lesson 37 — L4 and L7 load balancing, algorithms, health checks and sessions

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 36](36_review_3_data_cache_incidents.md)

**Phase:** 4 — Traffic, capacity and scale · **Prerequisites:** Lessons 12 and 14 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What does a TCP connection identify, and what does HTTP add?
<details markdown="1"><summary>Answer</summary>A connection between two address and port pairs; HTTP adds methods, paths, headers and status (Lessons 11 and 12).</details>

{:start="2"}
2. Why can long-lived HTTP/2 connections cause uneven load?
<details markdown="1"><summary>Answer</summary>Balancing connections does not balance the requests multiplexed on them (Lesson 22).</details>

{:start="3"}
3. When is a retry unsafe?
<details markdown="1"><summary>Answer</summary>When the operation may have executed and is not idempotent (Lessons 14 and 21).</details>

## Learning objectives

- Choose L4 or L7 balancing.
- Compare algorithms under unequal servers.
- Design health checks that do not cause outages.
- Keep instances interchangeable.

## 1. Context

One instance is a single point of failure with a hard ceiling. Several instances need something to decide who gets each request, and to stop sending to broken ones.

## 2. Intuition

A supermarket queue manager: they can send people to tills in turn, or to the shortest line, and must notice when a cashier has left.

## 3. L4 and L7

```mermaid
flowchart LR
  C[Clients] --> LB[Load balancer pair]
  LB --> A[API 1]
  LB --> B[API 2]
  LB --> D[API 3]
  A --> S[(Shared state: database, cache)]
  B --> S
  D --> S
```

| | L4 (transport) | L7 (application) |
|---|---|---|
| Decides using | Addresses, ports, connection | Host, path, headers, cookies |
| Unit balanced | Connections or flows | Requests |
| TLS | Usually passed through (some can terminate) | Usually terminated |
| Can do | Any TCP or UDP protocol, little overhead | Routing, retries, auth hooks, rewriting |
| Costs | Little visibility | More CPU, sees plaintext, more configuration |

The balancer itself must be redundant. A managed service or an active pair handles this; a single NGINX box only moves the single point of failure.

## 4. Algorithms

| Algorithm | Idea | Note |
|---|---|---|
| Round robin | In turn | Fine for similar servers and requests |
| Weighted | In proportion | Weights must stay accurate |
| Random | Pick any | Simple, uneven in the short term |
| Least requests or connections | Fewest in flight | Adapts to slowness |
| Power of two choices | Best of two random picks | Good with little shared state |
| Hash (IP, key) | Same input, same server | Affinity; skew |

### Simulation

```js
// Discrete-event simulation: 4 servers, one of them 4x slower. Each serves one request at a time (FIFO).
let seed = 42;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const exp = (mean) => -Math.log(rand()) * mean;

function run(choose, { rate = 0.25, n = 200_000 } = {}) {
  seed = 42;
  const mean = [10, 10, 10, 40];              // ms of service time
  const queues = mean.map(() => []);          // finish times of unfinished requests
  const lat = []; let now = 0, rr = 0;
  for (let i = 0; i < n; i++) {
    now += exp(1 / rate);                     // rate = arrivals per ms
    for (const q of queues) while (q.length && q[0] <= now) q.shift();
    const s = choose(queues.map((q) => q.length), () => rr++ % 4);
    const finish = Math.max(now, queues[s].at(-1) ?? now) + exp(mean[s]);
    queues[s].push(finish);
    lat.push(finish - now);
  }
  lat.sort((a, b) => a - b);
  return `mean ${(lat.reduce((a, b) => a + b, 0) / n).toFixed(0)} ms, p99 ${lat[Math.floor(n * 0.99)].toFixed(0)} ms`;
}
const pick = () => Math.floor(rand() * 4);
const algorithms = {
  'round robin': (load, next) => next(),
  random: () => pick(),
  'least requests': (load) => load.indexOf(Math.min(...load)),
  'two choices': (load) => { const a = pick(); let b = pick(); while (b === a) b = pick(); return load[a] <= load[b] ? a : b; },
};
for (const rate of [0.08, 0.25]) {
  console.log(`arrivals ${rate * 1000}/s, total capacity 325/s`);
  for (const [name, fn] of Object.entries(algorithms)) console.log(' ', name.padEnd(15), run(fn, { rate }));
}
```

Three servers can do 100 requests/s each and one 25/s: **325/s** in total.

| Algorithm | 80/s: mean / p99 | 250/s: mean / p99 |
|---|---|---|
| Round robin | 38 / 396 ms | grows without bound |
| Random | 59 / 646 ms | grows without bound |
| Least requests | 11 / 57 ms | 22 / 147 ms |
| Two choices | 17 / 132 ms | 32 / 250 ms |

At 250/s, round robin sends 62.5/s to the slow server, which can handle 25/s, although the fleet has spare capacity. This is a model with one request at a time per server and perfect knowledge of queue lengths; real balancers have stale or partial views.

**Caution:** a server that fails fast has few requests in flight and can **attract** traffic under least-requests. Combine it with error-based ejection.

## 5. Health checks

| Check | Question | On failure |
|---|---|---|
| Liveness | Is the process stuck? | Restart |
| Readiness | Should it receive traffic now? | Remove from rotation |
| Passive or outlier detection | Are real requests failing? | Eject temporarily |

**Do not make liveness depend on the database.** If the database is down, restarting every instance helps nothing. Even readiness that checks a shared dependency can remove **all** instances at once. Decide what the balancer does then; some keep sending to everything rather than nothing.

Check interval × failure threshold is your detection time: 5 s × 3 = up to about 15 s of errors, plus the check timeout. Newly started instances may need **slow start** to warm caches and pools.

## 6. Sessions

```mermaid
flowchart TB
  Q{"Where is user state?"} --> M["In instance memory: needs sticky sessions"]
  Q --> E["In database or Redis: any instance"]
  Q --> T["In a signed token: any instance, harder to revoke"]
```

Sticky sessions hide state in one instance: it is lost on restart and load skews. Prefer external state. WebSockets and SSE are naturally sticky for the life of the connection, so plan reconnection and rebalancing (Lesson 13).

## 7. Example configuration

Illustrative NGINX, **not executed here**:

```nginx
upstream booking_api {
  least_conn;
  server api1:3000 max_fails=3 fail_timeout=10s;
  server api2:3000 max_fails=3 fail_timeout=10s;
  keepalive 32;
}
server {
  listen 80;
  location / {
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_connect_timeout 1s;
    proxy_read_timeout 5s;
    proxy_pass http://booking_api;
  }
}
```

Active health checks depend on the product and edition. Check its documentation.

## 8. Quantitative example

**Assumption:** peak 580 requests/s; one instance sustains 200/s at your latency target, measured by load test.

- Minimum: 580 / 200 = 2.9 → **3 instances**.
- Surviving one failure (N+1): **4**.
- With 4 running, each takes 145/s (**73%**); after one fails, 193/s (**97%**).

97% is far up the queueing curve (Lesson 10). If latency must hold during a failure, run **5**: 116/s each, 145/s (73%) after a loss.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| L7 | Control per request | CPU and complexity |
| Sticky sessions | No state migration | Skew and loss on restart |
| Aggressive health checks | Fast removal | Flapping |
| Balancer retries | Hides blips | Amplification, unsafe repeats |

## 10. Failure scenarios

**A. All instances marked unhealthy.** Deep check on a slow database. *Fix:* shallow checks, defined fail-open behavior.

**B. One instance takes most traffic.** Long connections or stickiness. *Fix:* request-level balancing, connection max age.

**C. Errors on every deploy.** Instances killed while serving. *Fix:* draining, next lesson.

**D. Client IP is always the balancer.** *Fix:* forwarded headers, trusted only from your proxies.

## 11. Production considerations

- Watch per-instance request rate, latency, errors and ejections.
- Give each instance spare capacity for one loss, or one zone.
- Spread instances across failure zones.
- Keep configuration versioned and tested.

## 12. Common mistakes

1. State in memory behind several instances.
2. Retrying non-idempotent requests at the balancer.
3. Capacity planned with no failure margin.
4. Adding instances when the database is the limit.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose L4 or L7: path routing; a custom TCP protocol; gRPC between services.

**Level 2**
2. Run three API containers behind NGINX. Stop one and record errors.
3. Add a "stale queue information" delay to the simulation and compare least requests with two choices.

**Level 3**
4. p99 is bad on one of six instances only. List causes and evidence.

**Level 4**
5. Write the balancing and health-check design for the clinic SaaS, including zone loss.

## 14. System design questions

1. Balance 1 million idle WebSocket connections.
2. How would you shift traffic gradually between two versions?

## 15. Interview preparation

**"L4 versus L7?"** What each can see, what it costs, when you need each.

**"How do health checks go wrong?"** Shared dependencies, flapping, checks that pass while requests fail.

## 16. Key takeaways

- Adapt to slow servers, but watch fast failures.
- Health checks can cause outages.
- Stateless instances make balancing easy.
- Size for the failure case.

## References

- NGINX, HTTP load balancing: https://docs.nginx.com/nginx/admin-guide/load-balancer/http-load-balancer/
- Envoy, load balancing: https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/load_balancing/load_balancing
- Mitzenmacher, "The Power of Two Choices in Randomized Load Balancing" (2001): https://doi.org/10.1109/71.963420
- Kubernetes, liveness and readiness probes: https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/
- Google, *Site Reliability Engineering*, load balancing in the datacenter: https://sre.google/sre-book/load-balancing-datacenter/

**Source types:** algorithms are established research; product behavior varies. Table values come from the simulation. Section 8 uses assumptions.

**Next:** Lesson 38 — Consistent hashing, global routing, TLS termination, draining and spikes.
