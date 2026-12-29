---
layout: default
title: "Lesson 34 — Invalidation, stampede, penetration, poisoning and hot keys"
---
# Lesson 34 — Invalidation, stampede, penetration, poisoning and hot keys

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 33](33_caching_patterns_redis.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lesson 33 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. How can a slow reader leave stale data after an invalidation?
<details markdown="1"><summary>Answer</summary>It read before the write and stored after the delete (Lesson 33).</details>

{:start="2"}
2. What does single flight protect, and what does it not?
<details markdown="1"><summary>Answer</summary>Concurrent misses in one process; other instances still load (Lesson 33).</details>

{:start="3"}
3. What is cache poisoning at an HTTP cache?
<details markdown="1"><summary>Answer</summary>An input outside the cache key changes the response, which is then served to others (Lesson 32).</details>

## Learning objectives

- Design invalidation that covers every writer.
- Serve stale data deliberately to absorb expiry.
- Defend against lookups for things that do not exist.
- Detect and relieve hot keys.

## 1. Context

A cache that works on an ordinary day can fail exactly when load is unusual. These failures are about **shape of traffic** and **timing**, not average volume.

## 2. Intuition

A shop with one popular product: everyone asks at once when the shelf empties, some ask for products that never existed, and one shelf gets all the hands.

| Problem | Cause |
|---|---|
| Stale data | Invalidation missed or raced |
| Stampede | One key expires, many load it |
| Avalanche | Many keys expire or the cache restarts together |
| Penetration | Requests for absent data always miss |
| Poisoning | A wrong or hostile value gets cached |
| Hot key | One key exceeds one node's capacity |

## 3. Invalidation

```mermaid
flowchart LR
  W[Any writer] --> DB[(Database)]
  DB -->|outbox or change stream| I[Invalidator]
  I -->|delete or bump version| C[(Cache)]
  I -->|purge| E[CDN]
```

| Technique | Good for | Watch |
|---|---|---|
| Delete the key after commit | Simple entities | Lost if the process dies in between |
| Outbox or change data capture | Every writer, reliable retry | Lag and a pipeline to monitor |
| Versioned key or namespace | Invalidating many keys at once | Old entries stay until TTL or eviction |
| Tags | Related entries | Tag index upkeep |
| TTL only | Data that tolerates staleness | Bounded, not prompt |

Versioned namespace:

```js
import { createClient } from 'redis';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
await redis.flushDb();
// Versioned namespace: bump one counter to invalidate every key of a tenant.
const key = async (tenant, name) => `app:${tenant}:g${(await redis.get(`gen:${tenant}`)) ?? 0}:${name}`;
await redis.set(await key('c42', 'services'), 'old list', { EX: 60 });
console.log('before:', await redis.get(await key('c42', 'services')));
await redis.incr('gen:c42');
console.log('after bump:', await redis.get(await key('c42', 'services')), '| old keys still stored:', await redis.dbSize() - 1);
await redis.close();
```

**Run:** after the bump the lookup returned `null`; the old key was **still stored**. Every read now costs an extra lookup, and the generation counter must not be evicted back to an earlier value.

## 4. Stampede: serve stale

Keep two times: a **soft** expiry (refresh now) and a **hard** expiry (unusable).

```js
import { createClient } from 'redis';
const redis = await createClient({ url: 'redis://127.0.0.1:6390' }).connect();
await redis.flushDb();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let loads = 0, version = 0;
const load = async () => { loads++; await sleep(200); return `v${++version}`; };

// Fresh for softMs; kept until hardMs. A stale entry is served while ONE caller refreshes.
export async function get(key, softMs, hardMs) {
  const refresh = async () => {
    const value = await load();
    await redis.set(key, JSON.stringify({ value, freshUntil: Date.now() + softMs }), { PX: hardMs });
    return value;
  };
  const raw = await redis.get(key);
  if (raw === null) return refresh(); // cold miss: not protected here
  const entry = JSON.parse(raw);
  if (Date.now() > entry.freshUntil &&
      await redis.set(`lock:${key}`, '1', { NX: true, PX: 5000 })) {
    refresh().catch((e) => console.error(e.message)); // stays locked until PX: one refresh per window
  }
  return entry.value;
}

await get('k', 100, 10_000);
await sleep(150);
loads = 0;
const start = performance.now();
const values = await Promise.all(Array.from({ length: 100 }, () => get('k', 100, 10_000)));
console.log(`100 callers: ${new Set(values).size} distinct value(s), ${Math.round(performance.now() - start)} ms, refreshes ${loads}`);
await sleep(300);
console.log('after refresh:', await get('k', 100_000, 200_000));
await redis.close();
```

**Run:** 100 callers on a stale entry got **one** value in a few milliseconds while **one** refresh ran; a later call saw `v2`.

Limits: a cold miss is still unprotected, and a failed refresh waits for the lock to expire. Never serve stale where staleness causes harm, such as permissions.

**Probabilistic early expiration** (XFetch) needs no lock: refresh early if `now - delta * beta * ln(rand()) >= expiry`, where `delta` is how long loading takes and `rand()` is in (0, 1]. Requests become more likely to refresh as expiry nears.

For **avalanche**: jitter TTLs, warm important keys, limit concurrent database loads and shed excess.

## 5. Penetration

Requests for random ids miss the cache and reach the database, by accident or on purpose.

1. Validate the id format first.
2. **Cache the absence** with a short TTL, and delete it when the item is created. Random ids can still fill memory.
3. Rate limit (Lesson 23).
4. A **Bloom filter**: it answers "definitely not" or "maybe".

```js
import { createHash } from 'node:crypto';

export function bloom(bits, hashes) {
  const data = new Uint8Array(Math.ceil(bits / 8));
  const positions = (key) => {
    const h = createHash('sha256').update(key).digest();
    const a = h.readUInt32BE(0), b = (h.readUInt32BE(4) | 1) >>> 0;  // >>> 0 keeps it unsigned
    return Array.from({ length: hashes }, (_, i) => (a + i * b) % bits);
  };
  return {
    add: (key) => positions(key).forEach((p) => (data[p >> 3] |= 1 << (p & 7))),
    mayHave: (key) => positions(key).every((p) => data[p >> 3] & (1 << (p & 7))),
  };
}

const n = 100_000, filter = bloom(n * 10, 7); // 10 bits per item
for (let i = 0; i < n; i++) filter.add(`id-${i}`);
let missed = 0, passed = 0;
for (let i = 0; i < n; i++) {
  if (!filter.mayHave(`id-${i}`)) missed++;
  if (filter.mayHave(`absent-${i}`)) passed++;
}
console.log(`false negatives ${missed}, false positives ${(100 * passed / n).toFixed(2)}%, memory ${n * 10 / 8 / 1000} kB`);
```

**Run:** **0** false negatives, **0.86%** false positives, **125 kB** for 100,000 items.

My first version had a sign bug: it reported thousands of false negatives. A Bloom filter must never have one, so test that property. New items must be added before they are queried, plain filters cannot delete, and every instance needs a current copy.

## 6. Poisoning

A bad value in a shared cache reaches everyone until it expires.

- Put every input that affects the result into the key, including tenant, locale and permissions.
- Normalize keys and do not build them from unchecked input without delimiters.
- Validate before caching; do not cache errors or partial responses as success.
- Restrict who can write to the cache.
- Keep a way to purge by prefix, version or tag.

## 7. Hot keys

Sharding spreads **keys**, not the requests for one key (Lesson 29).

```mermaid
flowchart LR
  A1[App: local L1, 1 s TTL] --> H[(Node holding hot key)]
  A2[App: local L1, 1 s TTL] --> H
```

| Remedy | Gains | Pays |
|---|---|---|
| Short in-process cache | Removes most traffic | Instances differ briefly |
| Copies `key#1..key#N`, read one at random | Spreads reads | N writes and invalidations |
| Read replicas | More read capacity | Lag |
| Split the value (counters) | Spreads writes | Reads must sum |

Detect with per-node load imbalance, sampled key frequency, and client-side metrics. Large values are a related problem: bytes, not request count.

## 8. Quantitative example

**Assumption:** one key gets 50,000 reads/s; 20 app instances each keep it locally for 1 s.

- Cache server reads for that key: about 20 × 1 = **20/s** instead of 50,000.
- Cost: up to about 1 s of extra staleness.

Stampede size: at 1,000 requests/s on a key with a 200 ms load, about **200** requests arrive during one reload.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Serve stale | Stable latency and database load | Old data |
| Lock and wait | Fresh data | Queueing and lock failure cases |
| Negative caching | Fewer database hits | Newly created items hidden briefly |
| Change-stream invalidation | Completeness | Infrastructure |

## 10. Failure scenarios

**A. Revoked permission still works.** Cached authorization. *Fix:* short TTL with explicit invalidation, or check live.

**B. New record shows "not found".** Negative entry. *Fix:* delete on create.

**C. Stale forever.** A refresh or a writer without TTL. *Fix:* hard expiry always.

**D. Deploy flushes the cache at peak.** Key version changed for everything. *Fix:* warm or roll out gradually.

## 11. Production considerations

- Alert on refresh failures and invalidation lag.
- Load test with a cold cache, a hot key and random ids.
- Have a documented, scoped purge.

## 12. Common mistakes

1. `FLUSHALL` as the invalidation plan.
2. Same TTL for every key loaded at startup.
3. Trusting user input inside keys.
4. Adding shards to cure one hot key.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Name the problem: database spikes every 60 minutes; one Redis node at 90% CPU; queries for `id=-1` flood logs.

**Level 2**
2. Add XFetch to the script and count refreshes under load.
3. Protect the cold miss in `get` with single flight.

**Level 3**
4. A clinic's old prices reappear occasionally. List the possible write paths and races, and how to prove which.

**Level 4**
5. Write a runbook and ADR for cache incidents, including purge authority and database protection.

## 14. System design questions

1. A celebrity post receives 500,000 reads/s. Design the read path.
2. Design invalidation when three services write the same entity. What should change first?

## 15. Interview preparation

**"How do you prevent a stampede?"** Coalescing, serving stale, early refresh, jitter; say what each leaves open.

**"Penetration versus stampede?"** Absent data versus popular data at expiry.

## 16. Key takeaways

- Invalidate from where all writes pass.
- Stale can be safer than a synchronized miss, when the data allows.
- Absent data needs a defense too.
- One hot key needs replication or local caching, not more shards.

## References

- Vattani et al., "Optimal Probabilistic Cache Stampede Prevention" (VLDB 2015): https://www.vldb.org/pvldb/vol8/p886-vattani.pdf
- Bloom, "Space/Time Trade-offs in Hash Coding with Allowable Errors" (1970): https://doi.org/10.1145/362686.362692
- Nishtala et al., "Scaling Memcache at Facebook" (NSDI 2013): https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala
- Redis documentation: https://redis.io/docs/latest/
- PortSwigger, web cache poisoning: https://portswigger.net/web-security/web-cache-poisoning

**Source types:** Bloom filters and XFetch are research; the problem names are industry convention. Scripts ran on one machine. Section 8 is arithmetic on assumed rates and gives approximations.

**Next:** Lesson 35 — Case study: URL shortener.
