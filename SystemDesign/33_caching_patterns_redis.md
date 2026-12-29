---
layout: default
title: "Lesson 33 — Cache-aside, write strategies, TTL, eviction, Redis and Memcached"
---
# Lesson 33 — Cache-aside, write strategies, TTL, eviction, Redis and Memcached

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 32](32_cache_hierarchy_http_cdn.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lesson 32 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. What is the difference between freshness and validation?
<details markdown="1"><summary>Answer</summary>Freshness reuses a copy without contacting the origin; validation asks whether it changed (Lesson 32).</details>

{:start="2"}
2. Why can a replica return old data right after a write?
<details markdown="1"><summary>Answer</summary>It has not replayed the commit yet (Lesson 28). Filling a cache from it can preserve that old value.</details>

{:start="3"}
3. Where does an in-process `Map` cache fall short with three instances?
<details markdown="1"><summary>Answer</summary>Each holds its own copy, so they disagree and invalidation reaches only one.</details>

## Learning objectives

- Choose a caching pattern and state its consistency gap.
- Set TTLs and an eviction policy deliberately.
- Prevent stampedes.
- Decide between in-process, Redis/Valkey and Memcached.

## 1. Context

A cache cuts latency and database load. It also adds a second copy that can be wrong, and a dependency whose failure can overload what it protected. **Fix the query first** (Lesson 26).

## 2. Intuition

A cache is a notepad of recent answers. The hard questions are when to cross one out, and what happens when the notepad is lost.

## 3. Patterns

| Pattern | Flow | Gains | Gap |
|---|---|---|---|
| Cache-aside | App reads cache; on miss loads and stores | Simple, only used data cached | Stale windows, miss cost |
| Read-through | The cache layer loads | Central loading logic | Same, inside the layer |
| Write-through | Write goes through cache to store | Cache warm after write | Write latency; partial failure |
| Write-behind | Write to cache, persist later | Fast, batched writes | Data loss if the cache fails first |
| Refresh-ahead | Reload hot keys before expiry | Fewer misses | Wasted work |

```mermaid
sequenceDiagram
  participant A as App
  participant C as Cache
  participant D as Database
  A->>C: GET key
  C-->>A: miss
  A->>D: read
  D-->>A: value
  A->>C: SET with TTL
  Note over A,D: on write: commit to database, then delete the key
```

For data that matters, keep the database as the source of truth. Do not use write-behind for bookings or money.

## 4. Experiment: race and stampede

```js
import { createClient } from 'redis';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
await redis.flushDb();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let dbValue = 'v1', dbReads = 0;
const readDb = async (ms = 20) => { dbReads++; const v = dbValue; await sleep(ms); return v; };

export async function cacheAside(key, load, ttl = 60) {
  const hit = await redis.get(key);
  if (hit !== null) return hit;
  const value = await load();
  await redis.set(key, value, { EX: ttl + Math.floor(Math.random() * ttl * 0.1) }); // jitter
  return value;
}

// 1. Race: a slow reader writes an old value after the writer has invalidated.
const slowRead = cacheAside('clinic:42', () => readDb(100));
await sleep(20);
dbValue = 'v2';
await redis.del('clinic:42');
await slowRead;
console.log('race: db =', dbValue, ' cache =', await redis.get('clinic:42'), ' ttl =', await redis.ttl('clinic:42') > 0);

// 2. Stampede: 100 concurrent misses.
await redis.del('clinic:42'); dbReads = 0;
await Promise.all(Array.from({ length: 100 }, () => cacheAside('clinic:42', readDb)));
console.log('no protection: db reads =', dbReads);

const inflight = new Map(); // one per process
const singleFlight = (key, load) => {
  if (!inflight.has(key)) inflight.set(key, cacheAside(key, load).finally(() => inflight.delete(key)));
  return inflight.get(key);
};
await redis.del('clinic:42'); dbReads = 0;
await Promise.all(Array.from({ length: 100 }, () => singleFlight('clinic:42', readDb)));
console.log('single flight: db reads =', dbReads);
await redis.close();
```

**Run** (Redis 7.0.15): `db = v2  cache = v1`; unprotected misses caused **100** database reads; single flight caused **1**.

### 4.1 The stale race

A slow reader loaded `v1`, the writer committed `v2` and deleted the key, then the reader stored `v1`. It stays wrong until the TTL. Options:

- **A TTL on everything:** bounds the damage.
- **Version check on write,** shown below.
- **Delete again** after a delay: cheap, not a guarantee.
- **Invalidate from the change log** (change data capture): covers all writers, adds a pipeline and lag.
- **Do not cache** values that must be exact, such as whether a slot is free at booking time.

```js
import { createClient } from 'redis';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
await redis.flushDb();

// Write only if the incoming row version is newer than what is cached.
const SET_IF_NEWER = `
local current = redis.call('HGET', KEYS[1], 'v')
if current and tonumber(current) >= tonumber(ARGV[1]) then return 0 end
redis.call('HSET', KEYS[1], 'v', ARGV[1], 'data', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 1`;
const put = (key, version, data) =>
  redis.eval(SET_IF_NEWER, { keys: [key], arguments: [String(version), data, '60'] });

await put('clinic:42', 2, 'new');                    // the writer publishes after commit
console.log('late old write accepted?', await put('clinic:42', 1, 'old') === 1);
console.log(await redis.hGet('clinic:42', 'data'));
await redis.close();
```

**Run:** the late old write was **rejected** and the data stayed `new`. This works when the writer publishes the new version and the entry still exists; after expiry or eviction an old reader could insert again, so keep the TTL.

Also: if the delete fails after commit, you have stale data. Retry it through an outbox, or rely on a short TTL.

### 4.2 Stampede

When a hot key expires, every request misses at once.

- Single flight inside each process (above): with N instances, up to N loads.
- A distributed lock with `SET key token NX PX ms`; release only if the token matches. Waiters need a timeout. It is an optimization, not a correctness guarantee.
- Serve stale while one worker refreshes.
- Add **TTL jitter** so keys do not expire together.

**Negative caching** stores "not found" briefly, to stop repeated misses for absent ids.

## 5. TTL and eviction

TTL answers "how stale may this be?". Eviction answers "what goes when memory is full?". They are different.

| Redis policy | Behavior |
|---|---|
| `noeviction` (default in open-source config) | Writes that need memory fail |
| `allkeys-lru` / `allkeys-lfu` | Evict approximately least recently / frequently used |
| `volatile-*` | Only keys with a TTL are candidates |

Managed services may choose other defaults; check. Do not put a cache and data you cannot lose under the same eviction policy.

```js
import { createClient } from 'redis';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
const KEYS = 20_000, REQUESTS = 100_000, value = 'x'.repeat(1000);
// Zipf-like popularity with a fixed seed.
const cdf = []; let sum = 0;
for (let i = 1; i <= KEYS; i++) cdf.push(sum += 1 / i);
let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = () => { const x = rand() * sum; let lo = 0, hi = KEYS - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; cdf[m] < x ? lo = m + 1 : hi = m; } return lo; };

const used = async () => Number((await redis.info('memory')).match(/used_memory:(\d+)/)[1]);
await redis.flushDb();
const baseline = await used();
for (const extraMb of [2, 5, 10]) {
  await redis.flushDb();
  await redis.configSet('maxmemory-policy', 'allkeys-lru');
  await redis.configSet('maxmemory', String(baseline + extraMb * 1024 * 1024));
  seed = 7; let hits = 0;
  for (let i = 0; i < REQUESTS; i++) {
    const key = `k:${pick()}`;
    if (await redis.get(key) !== null) hits++; else await redis.set(key, value);
  }
  console.log(`+${extraMb} MB: keys held ${await redis.dbSize()}, hit ratio ${(100 * hits / REQUESTS).toFixed(1)}%`);
}
await redis.configSet('maxmemory', '0');
await redis.close();
```

**Run:** 20,000 keys of 1 KB with skewed popularity, 100,000 requests:

| Memory above baseline | Keys held | Hit ratio |
|---|---|---|
| 2 MB | 1,892 | 65.7% |
| 5 MB | 4,731 | 78.1% |
| 10 MB | 9,511 | 85.5% |

Returns diminish: the first tenth of the keys does most of the work. The run includes cold-start misses.

## 6. Redis, Valkey, Memcached

| | In-process | Redis / Valkey | Memcached |
|---|---|---|---|
| Latency | Lowest | Network round trip | Network round trip |
| Shared between instances | No | Yes | Yes |
| Data types | Your language's | Rich structures, scripts | Simple values |
| Persistence and replication | None | Optional | No persistence; typically none |
| Fits | Small, very hot, tolerant of staleness | Cache plus counters, limits, queues | Plain large-scale caching |

Valkey is a fork of Redis under the Linux Foundation; licensing and features differ, so check both for your case. Redis replication is asynchronous, so acknowledged writes can be lost on failover. Avoid huge values and `KEYS` in production, which blocks the server.

## 7. Quantitative example

**Assumptions:** 580 reads/s, database query 20 ms, cache 1 ms, hit ratio 90%.

- Mean latency: 1 + 0.1 × 20 = **3 ms**.
- Database load: **58 queries/s**.
- If the cache is lost: **580/s**, ten times more. Can the database take it? If not, the cache is a critical dependency, not an optimization.

The mean hides the tail: the slowest requests are still misses.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Longer TTL | Fewer loads | Staleness |
| Explicit invalidation | Freshness | Every writer must participate |
| Shared cache | Consistent across instances | Network and dependency |
| Two levels | Speed | Two invalidations |

## 9. Failure scenarios

**A. Cache restarts and the database falls over.** Cold start. *Fix:* limit concurrency to the database, warm hot keys, degrade.

**B. Cache is slow and every request waits.** No timeout. *Fix:* short timeout, treat as miss, but protect the database.

**C. One hot key saturates one node.** *Fix:* local L1 or replicated key.

**D. Memory full, writes fail.** `noeviction` with no TTLs. *Fix:* policy and TTLs.

**E. Old-shape values after a deploy.** *Fix:* version the key.

## 10. Production considerations

- Key format: `app:tenant:entity:id:v2`.
- Monitor hit ratio per key family, evictions, memory, latency and errors.
- Authenticate and keep the cache off public networks.
- Test with the cache switched off.

## 11. Common mistakes

1. Caching before measuring.
2. Keys without tenant.
3. No TTL.
4. Updating the cache instead of deleting it, without ordering control.
5. Treating a distributed lock as a safety guarantee.

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose a pattern and TTL for clinic profile, service prices, free slots and session data.

**Level 2**
2. Add cache-aside to a NestJS service with a timeout and fallback.
3. Implement a cross-instance stampede lock and test with two processes.

**Level 3**
4. Hit ratio fell from 92% to 60% after a release. Investigate.

**Level 4**
5. Write a caching ADR with consistency requirements, failure behavior and a load test without the cache.

## 13. System design questions

1. Design caching for a feed with a few extremely popular authors.
2. How would you keep caches in two regions acceptably fresh?

## 14. Interview preparation

**"How do you keep cache and database consistent?"** Admit they can diverge; describe ordering, TTL, versioning or log-based invalidation, and what you will not cache.

**"What is a stampede?"** Explain it and two defenses.

## 15. Key takeaways

- A cache is a copy with a consistency gap.
- Delete after commit, and keep a TTL.
- Plan for the cache being empty.
- Skew makes small caches effective.

## References

- Redis, key eviction: https://redis.io/docs/latest/develop/reference/eviction/
- Redis, distributed locks: https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/
- Valkey documentation: https://valkey.io/topics/
- Memcached: https://memcached.org/
- Nishtala et al., "Scaling Memcache at Facebook" (NSDI 2013): https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala
- Martin Kleppmann, "How to do distributed locking": https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html

**Source types:** patterns are conventions; commands and policies are product-specific. Experiments ran on one machine with a simulated database. Section 7 uses assumptions.

**Next:** Lesson 34 — Invalidation, stampede, penetration, poisoning and hot keys.
