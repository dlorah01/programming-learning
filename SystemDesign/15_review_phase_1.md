---
layout: default
title: "Lesson 15 — Review 1: debug a slow request path"
---
# Lesson 15 — Review 1: debug a slow request path

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 14](14_network_failures_timeouts.md)

**Phase:** 1 — Machine and network foundations (review) · **Prerequisites:** Lessons 7–14 · **Study time:** 4–5 hours

---

## 1. Purpose and objectives

No new theory. This review makes you **use** Phase 1 under mixed conditions. By the end you can:

- Break a request's latency into phases and say which lesson explains each.
- Find a bottleneck with measurements, changing one variable at a time.
- Trace a request from browser to disk and back, naming each queue and timeout.
- State what you know, what you infer and what you still need to measure.

## 2. How to run this review

Work closed-book first. Write answers before opening them. Mark each as **solid**, **shaky** or **missed**, and revisit the listed lesson for anything not solid. Questions are deliberately shuffled across topics.

## 3. Part A — Rapid recall (15 minutes)

1. A Node service's event loop stalls while hashing passwords synchronously. Which other requests are affected?
<details markdown="1"><summary>Answer</summary>All requests in that process, including health checks. Use the asynchronous API or worker threads (Lesson 7).</details>

{:start="2"}
2. What does a successful file write guarantee about durability without `fsync`?
<details markdown="1"><summary>Answer</summary>Little: data may still be only in the operating system's page cache and can be lost on power failure (Lesson 8).</details>

{:start="3"}
3. Two transactions lock rows A then B, and B then A. What happens in PostgreSQL, and what is the usual prevention?
<details markdown="1"><summary>Answer</summary>A deadlock; PostgreSQL detects it and aborts one (error 40P01). Lock in a consistent order and be ready to retry (Lesson 9).</details>

{:start="4"}
4. Arrival 90/s, capacity 100/s. What is the utilization, and why is that uncomfortable?
<details markdown="1"><summary>Answer</summary>90%. In a simple M/M/1 model the mean time in system is 1/(100 − 90) = 100 ms, ten times the 10 ms service time (Lesson 10).</details>

{:start="5"}
5. What is the difference between `ECONNREFUSED` and a connect timeout?
<details markdown="1"><summary>Answer</summary>Refused: something answered and rejected. Timeout: silence, often filtering, routing or a dead host (Lesson 11).</details>

{:start="6"}
6. Which head-of-line blocking remains in HTTP/2?
<details markdown="1"><summary>Answer</summary>TCP's: one lost segment stalls all streams (Lesson 12).</details>

{:start="7"}
7. An SSE client reconnects with `Last-Event-ID: 41`. Who sends events 42 onward?
<details markdown="1"><summary>Answer</summary>Your server, from a durable log. The header is only a cursor (Lesson 13).</details>

{:start="8"}
8. Why should the app's keep-alive timeout exceed the balancer's idle timeout?
<details markdown="1"><summary>Answer</summary>So the requester closes idle connections first and does not send on a connection the responder is closing (Lesson 14).</details>

{:start="9"}
9. From Phase 0: what are the six parts of a quality scenario?
<details markdown="1"><summary>Answer</summary>Source, stimulus, environment, artifact, response and response measure (Lesson 2).</details>

## 4. Part B — Teach it back (10 minutes)

Explain each aloud in two minutes, to someone who knows Angular but not infrastructure:

1. Why a server with idle CPU can still be slow.
2. Why "the call timed out" does not mean "it did not happen".
3. Why adding instances can make a database problem worse.

A good explanation names the queue, the limit and one consequence.

## 5. Part C — Read the timings (20 minutes)

A user reports that the appointments page is slow. From their region, `curl -w` shows:

| Variable | Seconds (cumulative) |
|---|---|
| `time_namelookup` | 0.004 |
| `time_connect` | 0.152 |
| `time_appconnect` | 0.305 |
| `time_starttransfer` | 1.710 |
| `time_total` | 1.950 |

1. Compute the duration of each phase.
2. Estimate the round-trip time.
3. Which part is probably server time? What can this data **not** tell you?
4. Name two changes and the milliseconds each could save.

<details markdown="1"><summary>Worked answer</summary>

- DNS 4 ms; TCP 148 ms; TLS 153 ms; request to first byte 1,405 ms; transfer 240 ms.
- RTT ≈ 150 ms, from the TCP handshake.
- First-byte time includes about one RTT, so server-side time is roughly 1,250 ms. It does not split that between proxy, application queueing, database or third-party calls; you need server traces or per-phase logs.
- Connection reuse or a warm connection saves about 300 ms of handshakes for repeat requests. Terminating near the user shortens handshakes. A smaller or compressed response may reduce transfer. The largest item is server time, so instrument it first.
</details>

## 6. Part D — Lab: find the bottleneck (90 minutes)

A small service returns a clinic's appointments for a day. It is slow under load. It contains more than one problem.

```mermaid
flowchart LR
  L["load.mjs: 50 concurrent"] --> A["app.mjs"]
  A --> P["pg pool"]
  P --> DB[("PostgreSQL")]
  A --> X["audit call: simulated 30 ms"]
```

- **Flow:** the load script calls the API; the API borrows a connection, reads, then makes a remote-like call.
- **Failure and queueing points:** the event loop, the pool's wait queue, the database, the audit call.

### 6.1 Set up

Use a **disposable** PostgreSQL database. Set the standard `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE` variables, and `npm install pg`.

`schema.sql`:

```sql
CREATE TABLE patients (id int PRIMARY KEY, name text NOT NULL);
CREATE TABLE appointments (
  id serial PRIMARY KEY, clinic_id int NOT NULL, patient_id int NOT NULL REFERENCES patients, starts_at timestamptz NOT NULL
);
INSERT INTO patients SELECT g, 'Patient ' || g FROM generate_series(1, 20000) g;
INSERT INTO appointments (clinic_id, patient_id, starts_at)
SELECT 1 + g % 200, 1 + g % 20000, timestamptz '2027-01-04 08:00' + (g % 40) * interval '15 minutes'
FROM generate_series(1, 8000) g;
CREATE INDEX ON appointments (clinic_id, starts_at);
```

`app.mjs`:

```js
import http from 'node:http';
import pg from 'pg';

// Settings are switches so you can change ONE thing per run.
const POOL_MAX = Number(process.env.POOL_MAX ?? 2);
const BATCH = process.env.BATCH === '1';
const RELEASE_EARLY = process.env.RELEASE_EARLY === '1';

const pool = new pg.Pool({ max: POOL_MAX, connectionTimeoutMillis: 10_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auditCall = () => sleep(30); // stands in for a remote HTTP call
const waits = [];

async function day(clinic) {
  const asked = performance.now();
  const client = await pool.connect();
  waits.push(performance.now() - asked);
  let held = true;
  try {
    const { rows } = await client.query(
      'SELECT id, patient_id, starts_at FROM appointments WHERE clinic_id = $1 ORDER BY starts_at', [clinic]);
    if (BATCH) {
      const ids = rows.map((r) => r.patient_id);
      const res = await client.query('SELECT id, name FROM patients WHERE id = ANY($1)', [ids]);
      const names = new Map(res.rows.map((p) => [p.id, p.name]));
      for (const r of rows) r.name = names.get(r.patient_id);
    } else {
      for (const r of rows) {
        const res = await client.query('SELECT name FROM patients WHERE id = $1', [r.patient_id]);
        r.name = res.rows[0].name;
      }
    }
    if (RELEASE_EARLY) { client.release(); held = false; }
    await auditCall();
    return rows;
  } finally {
    if (held) client.release();
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/stats') {
    const s = waits.splice(0).sort((a, b) => a - b);
    return res.end(JSON.stringify({ poolWaitP50: Math.round(s[s.length >> 1] ?? 0) }));
  }
  day(Number(url.searchParams.get('clinic') ?? 1)).then(
    (rows) => res.end(JSON.stringify(rows)),
    (err) => { res.statusCode = 500; res.end(err.message); });
}).listen(3000);
```

`load.mjs`:

```js
const CONCURRENCY = Number(process.argv[2] ?? 50);
const SECONDS = Number(process.argv[3] ?? 10);
const times = [];
let errors = 0;
const end = performance.now() + SECONDS * 1000;

await Promise.all(Array.from({ length: CONCURRENCY }, async (_, worker) => {
  for (let i = worker; performance.now() < end; i += CONCURRENCY) {
    const started = performance.now();
    const res = await fetch(`http://127.0.0.1:3000/day?clinic=${1 + (i % 200)}`);
    await res.arrayBuffer();
    if (!res.ok) errors++;
    times.push(performance.now() - started);
  }
}));
times.sort((a, b) => a - b);
const pct = (p) => Math.round(times[Math.floor(p * (times.length - 1))]);
const stats = await (await fetch('http://127.0.0.1:3000/stats')).json();
console.log({ rps: Math.round(times.length / SECONDS), p50: pct(0.5), p95: pct(0.95), errors, ...stats });
```

Run `psql -f schema.sql`, then `node app.mjs`, and in another terminal `node load.mjs 50 10`.

### 6.2 Your task

1. Record the baseline: requests/s, p50, p95, pool wait.
2. Write a hypothesis **before** changing anything, with the number you expect.
3. Change one switch (`POOL_MAX`, `BATCH`, `RELEASE_EARLY`), measure, and compare with the prediction.
4. Use Little's Law to explain the baseline throughput.
5. Rank the fixes and say which you would ship first.

The load generator is **closed-loop**: each worker waits for a reply before sending again, so a slow server receives less load. It understates the latency that independent users would see.

<details markdown="1"><summary>Measured results and explanation (open after your own runs)</summary>

One sandbox with 2 CPU cores, PostgreSQL 16 and Node 22, with load generator, app and database on the same machine. Your numbers will differ.

| Configuration | Requests/s | p50 ms | p95 ms | Median pool wait ms |
|---|---|---|---|---|
| Baseline (`POOL_MAX=2`) | 58 | 932 | 991 | 893 |
| `POOL_MAX=10` | 243 | 203 | 239 | 161 |
| `BATCH=1` | 67 | 802 | 816 | 768 |
| `RELEASE_EARLY=1` | 454 | 107 | 135 | 72 |
| `BATCH=1 RELEASE_EARLY=1` | 1,320 | 36 | 51 | 2 |
| Both, plus `POOL_MAX=10` | 1,331 | 36 | 48 | 0 |

- Almost all baseline latency is **waiting for a connection**.
- Little's Law on the pool: 2 connections / 58 per second ≈ **34 ms held per request**, of which 30 ms is the audit call. The connection is idle for most of the time it is held.
- A bigger pool helps but treats the symptom and uses more database connections.
- Batching alone barely helps (58 to 67), because the queries were not most of the hold time.
- Releasing before the remote call removes the dominant cost. Batching then matters, because query time has become what remains.
- After both fixes, raising the pool changes almost nothing: the limit has moved elsewhere.

**Caveat:** releasing early is safe here because nothing after it needs the same transaction. If the remote call must be consistent with a write, commit the write with an outbox row and call from a worker.
</details>

## 7. Part E — Incident (30 minutes)

At 09:00 the clinic system degrades:

- API p99 rises from 250 ms to 8 s; CPU on API instances is 25%.
- Database CPU is 35%; active connections are pinned at the maximum.
- The SMS provider's status page reports "elevated latency".
- The load balancer shows a rising number of 502 and 504 responses.
- An autoscaler has just added six instances.

Write: (1) your leading hypothesis and the evidence for it, (2) one fact that would disprove it, (3) the first three actions, (4) what the autoscaler changed, (5) the permanent fixes.

<details markdown="1"><summary>One reasonable answer</summary>

1. SMS calls are made while holding a database connection or without a short timeout, so slow calls occupy the pool and other requests queue.
2. If traces showed pool wait near zero and time inside queries or lock waits, the hypothesis is wrong.
3. Cut the SMS dependency out of the request path (feature flag or short timeout), stop or cap scale-out, and confirm from pool-wait metrics and `pg_stat_activity` (look for sessions idle in transaction).
4. More instances mean more pool demand on a database already at its connection limit.
5. Outbox and worker, timeouts and bounded concurrency toward the provider, a connection total that fits the database, shedding when pool wait grows, alerts on pool wait.

The 502s need their own check: a keep-alive mismatch or crashing instances would not be explained by the SMS theory alone.
</details>

## 8. Part F — Design challenge (45 minutes, timed)

The clinics want a **waiting-room screen** that shows who is next, updated within 3 seconds, on cheap devices with unreliable Wi-Fi. 2,000 clinics, one to three screens each.

Produce: requirements and assumptions, an estimate of connections and messages, a protocol choice, a diagram, behavior during 30 seconds offline, timeout values, what must not appear on a public screen, and one ADR.

**Self-check:** Did you justify the protocol from direction and frequency? Is there a resume or refetch path? Does the screen show that it is stale? Are numbers labelled as assumptions?

## 9. Phase 1 milestone and project

**Milestone M1 — trace a request.** For `POST /appointments` from a browser, draw every step from DNS to the database's disk and back. At each step give: the queue, the limit, the timeout, and what the user sees if it fails. Mark unknowns honestly.

**Project P1 — load-test your own API.** Build a small NestJS + PostgreSQL service with one read and one write endpoint. Deliver:

1. A stated target (for example p95 and requests/s) with the load profile.
2. A baseline with method and environment described.
3. The first bottleneck, with evidence.
4. One fix, with before and after numbers.
5. The **next** bottleneck you predict.
6. An ADR for the fix.

Both are **awaiting your submission**; they are not marked complete until you confirm.

| Criterion | Weak | Strong |
|---|---|---|
| Method | One run, several changes | Repeated runs, one variable at a time |
| Evidence | "It felt faster" | Percentiles, saturation and wait metrics |
| Reasoning | Names a tool | Explains the queue and the limit |
| Honesty | Claims general results | States environment and limits |

## 10. Common weaknesses to check in your work

- Reporting only averages.
- Blaming CPU without looking at waits.
- Enlarging pools or timeouts as the first move.
- Forgetting that the load generator competes for the same CPU.
- Treating a timeout as a rollback.
- Fixing the visible error code without locating which hop produced it.

## 11. Interview preparation

**"An endpoint is slow. Walk me through it."** A strong answer starts by scoping (who, since when, which percentile), splits latency into phases, looks for saturation and queues, forms a hypothesis, tests one change, and names how to prevent recurrence.

Practise it aloud in ten minutes using Part D. Expect: "What if CPU is low?", "What would you measure first with no tracing?", "When would you just add capacity?"

## 12. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Redo Part A without answers |
| In 1 week | Redo M1 from memory and compare |
| In 3 weeks | Rerun the lab and predict each row first |
| During Phase 2 | For each new component, ask: what queues, what limit, what timeout? |

## 13. Key takeaways

- Latency is often waiting, not working.
- Never hold a scarce resource across a remote call without a strong reason.
- Fixing one bottleneck reveals the next.
- Predict, change one thing, measure.

## 14. Further reading

- Brendan Gregg, the USE method: https://www.brendangregg.com/usemethod.html
- Google SRE Book, *Monitoring Distributed Systems*: https://sre.google/sre-book/monitoring-distributed-systems/
- PostgreSQL, `pg_stat_activity`: https://www.postgresql.org/docs/current/monitoring-stats.html
- node-postgres, pooling: https://node-postgres.com/features/pooling

**Source types:** the lab table is measured on one sandbox. The timing table and incident are invented teaching cases. Worked answers are judgment; other answers can be valid.

**Next:** Lesson 16 — Modularity, coupling, cohesion and separation of concerns.
