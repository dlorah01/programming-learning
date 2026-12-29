---
layout: default
title: "Lesson 36 — Review 3: data and cache incident clinic"
---
# Lesson 36 — Review 3: data and cache incident clinic

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 35](35_case_study_url_shortener.md)

**Phase:** 3 — Data architecture and caching (review) · **Prerequisites:** Lessons 25–35 · **Study time:** 5–6 hours

---

## 1. Purpose and objectives

No new theory. You will diagnose consistency and performance incidents from evidence, separating what you know from what you guess.

## 2. Method

For every incident write: **symptom, hypotheses, evidence that would separate them, containment, fix, prevention**. Change one thing at a time.

## 3. Part A — Rapid recall (15 minutes)

1. Which anomaly survives repeatable read in PostgreSQL?
<details markdown="1"><summary>Answer</summary>Write skew (Lesson 27).</details>

{:start="2"}
2. Why is a replica not a backup?
<details markdown="1"><summary>Answer</summary>It copies mistakes too (Lesson 28).</details>

{:start="3"}
3. What should lead a composite index for `clinic_id = ? AND starts_at >= ?`?
<details markdown="1"><summary>Answer</summary>The equality column, clinic_id (Lesson 26).</details>

{:start="4"}
4. Why does a waiting ALTER TABLE block reads?
<details markdown="1"><summary>Answer</summary>Later lock requests queue behind it (Lesson 30).</details>

{:start="5"}
5. Does consistent hashing fix a hot key?
<details markdown="1"><summary>Answer</summary>No. It reduces movement when nodes change (Lesson 29).</details>

{:start="6"}
6. What bounds staleness if an invalidation is lost?
<details markdown="1"><summary>Answer</summary>The TTL, including TTLs at every layer (Lessons 32 and 33).</details>

{:start="7"}
7. What is the first protection against cross-tenant access in pooled tables?
<details markdown="1"><summary>Answer</summary>Scoping every access by the verified tenant; database policy is a second barrier (Lesson 31).</details>

## 4. Part B — Lab (90 minutes)

A dashboard is slow. Three changes are proposed: an index, a cache, and request coalescing.

`setup.sql`
```sql
CREATE TABLE appointments (id bigint PRIMARY KEY, clinic_id int NOT NULL, starts_at timestamptz NOT NULL, note text NOT NULL);
INSERT INTO appointments
SELECT g, g % 200, timestamptz '2027-01-01Z' + (g % 43200) * interval '1 min', repeat('x', 60)
FROM generate_series(1, 1000000) g;
ANALYZE appointments;
```

`lab.mjs` (needs `pg` and `redis`; use only throwaway servers, because it **flushes Redis and drops an index**)
```js
// Usage: INDEX=1 CACHE=1 FLIGHT=1 node lab.mjs   (PGHOST, PGPORT, REDIS_URL point to throwaway servers)
import pg from 'pg';
import { createClient } from 'redis';
const { INDEX, CACHE, FLIGHT } = process.env;
const pool = new pg.Pool({ user: 'postgres', database: 'postgres', max: 10 });
const redis = await createClient({ url: process.env.REDIS_URL }).connect();
await redis.flushDb();
await pool.query('DROP INDEX IF EXISTS by_clinic');
if (INDEX) await pool.query('CREATE INDEX by_clinic ON appointments (clinic_id, starts_at)');

let queries = 0;
const load = async (clinic) => {
  queries++;
  const { rows } = await pool.query(
    'SELECT id, starts_at FROM appointments WHERE clinic_id = $1 ORDER BY starts_at LIMIT 50', [clinic]);
  return JSON.stringify(rows);
};
const inflight = new Map();
async function cached(clinic) {
  const key = `day:${clinic}`;
  const hit = await redis.get(key);
  if (hit) return hit;
  const fill = async () => { const v = await load(clinic); await redis.set(key, v, { PX: 500 }); return v; };
  if (!FLIGHT) return fill();
  if (!inflight.has(key)) inflight.set(key, fill().finally(() => inflight.delete(key)));
  return inflight.get(key);
}

const latencies = [], end = Date.now() + 5000;
let n = 0;
async function user() {
  while (Date.now() < end) {
    const clinic = ++n % 10 < 8 ? n % 5 : n % 200; // skew: 5 clinics get about 80%
    const t = performance.now();
    await (CACHE ? cached(clinic) : load(clinic));
    latencies.push(performance.now() - t);
  }
}
await Promise.all(Array.from({ length: 100 }, user));
latencies.sort((a, b) => a - b);
console.log(`INDEX=${INDEX ?? 0} CACHE=${CACHE ?? 0} FLIGHT=${FLIGHT ?? 0}: ${Math.round(latencies.length / 5)} req/s, p99 ${latencies[Math.floor(latencies.length * 0.99)].toFixed(0)} ms, db queries ${queries}`);
await redis.close(); await pool.end();
```

**Before running:** predict the order of the six combinations of `INDEX`, `CACHE` and `FLIGHT` (skip flight without cache). Then measure, and explain each result.

<details markdown="1"><summary>One measured run (open after yours)</summary>

PostgreSQL 16, Redis 7.0.15, 2 cores, pool 10, 100 concurrent callers, 5 s each:

| Index | Cache | Single flight | Requests/s | p99 | DB queries |
|---|---|---|---|---|---|
| no | no | no | 50 | 3744 ms | 250 |
| no | yes | no | 144 | 3294 ms | 253 |
| no | yes | yes | 723 | 984 ms | 179 |
| yes | no | no | 6,325 | 32 ms | 31,623 |
| yes | yes | no | 153,028 | 3 ms | 1,659 |
| yes | yes | yes | 158,470 | 2 ms | 450 |

The index changes the cost of each query. The cache cannot hide a slow miss under skew with a 500 ms TTL. Coalescing cuts duplicate queries, which matters more when misses are expensive. These are in-process calls without HTTP, so absolute rates are far above what an API would reach.

</details>

**Then:** which change would you ship first, and what staleness did the cache add?

## 5. Part C — Incidents (60 minutes)

All four are invented.

**Incident 1.** After a marketing campaign, database CPU is 95% every few seconds, then 20%. Cache hit ratio is 97%.

**Incident 2.** A patient cancels, then still sees the appointment as booked for about a minute. It happens only sometimes. Reads use a replica and a 60 s cache.

**Incident 3.** A deploy added a column. For four minutes all requests timed out, then recovered on their own.

**Incident 4.** A clinic reports two appointments for one doctor at the same time. The code checks availability and then inserts, inside a transaction.

<details markdown="1"><summary>Discussion (open after writing yours)</summary>

1. Periodic spikes with a high hit ratio suggest synchronized expiry of popular keys. Compare spike times with TTLs and check which queries run. The 3% of misses may be the expensive ones.
2. Candidates: replica lag, a cache refilled from the replica after invalidation, or HTTP caching. Log data source, row version and cache age; check response headers.
3. A migration waiting on a lock behind a long transaction is a strong candidate. Check lock waits and transaction age in logs; add `lock_timeout`. "Recovered on its own" is consistent with the blocker finishing.
4. Read committed lets both checks pass. Use an exclusion constraint; then decide how to repair existing duplicates with the clinic.

Each is a hypothesis until the evidence agrees.

</details>

## 6. Part D — Review milestone M3: choose storage

Choose and justify storage for: (1) appointment booking, (2) 5 years of audit events, (3) patient document uploads, (4) search over clinical notes. For each give access patterns, estimate, consistency need, choice, rejected alternative, backup and deletion. Send it for feedback.

## 7. Phase 3 project (P3)

Tune PostgreSQL with realistic volume, add a read replica and Redis cache-aside, and measure staleness.

**Acceptance criteria**

- At least 1 million rows with skew across tenants.
- Before and after plans with buffers for three queries.
- Replica reads with a read-your-writes strategy and a test under artificial delay.
- Cache-aside with TTL, invalidation, timeout and fallback.
- Measured staleness distribution and behavior with the cache switched off.
- A short report separating measurements from assumptions.

## 8. Common weaknesses to check

- Proposing a fix before naming evidence.
- Adding a cache where an index was needed.
- Ignoring the cold-cache case.
- No repair plan for data already wrong.

## 9. Interview preparation

**"Users see stale data. Debug it."** Enumerate every copy from database to browser, then measure which one served it.

## 10. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Part A closed-book |
| In 1 week | Redraw every copy of an appointment and its invalidation |
| In 3 weeks | Redo two incidents without notes |
| In Phase 4 | Re-run the lab behind several API instances |

## 11. Key takeaways

- Fix the cost of the work before caching it.
- Each copy adds a consistency question.
- Concurrency bugs need database-level guarantees.
- Evidence first, then repair, then prevention.

## 12. Further reading

- PostgreSQL, Monitoring Statistics: https://www.postgresql.org/docs/current/monitoring-stats.html
- Redis, latency troubleshooting: https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/
- Google, *Site Reliability Engineering*, effective troubleshooting: https://sre.google/sre-book/effective-troubleshooting/

**Source types:** incidents are invented. The lab table is one measured run on one sandbox. Advice is judgment.

**Next:** Lesson 37 — L4 and L7 load balancing, algorithms, health checks and sessions.
