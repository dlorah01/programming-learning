---
layout: default
title: "Lesson 32 — Cache hierarchy, browser, HTTP and CDN caching"
---
# Lesson 32 — Cache hierarchy, browser, HTTP and CDN caching

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 31](31_multitenant_data_models.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lessons 12 and 25 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. Which parts of a request's latency disappear when a response comes from a local cache?
<details markdown="1"><summary>Answer</summary>All network phases and server time for that request (Lesson 12).</details>

{:start="2"}
2. What must you write down for every denormalized copy?
<details markdown="1"><summary>Answer</summary>Source of truth, update mechanism, acceptable staleness and repair (Lesson 25). A cache is such a copy.</details>

{:start="3"}
3. Why is tenant important in a cache key?
<details markdown="1"><summary>Answer</summary>Otherwise one tenant can receive another's response (Lesson 23).</details>

## Learning objectives

- Locate every cache between a user and your data.
- Set `Cache-Control` and validators correctly.
- Decide what a CDN may store and how to key it.
- Invalidate safely.

## 1. Context

The cheapest request is one that never reaches your server. The most confusing bug is one served by a cache you forgot.

## 2. Intuition

Keep a copy close to whoever needs it, with a note saying how long it may be trusted and how to ask whether it changed.

## 3. The hierarchy

```mermaid
flowchart LR
  M["Browser memory and HTTP cache, service worker"] --> E["CDN edge"]
  E --> S["CDN shield, if used"]
  S --> G["Reverse proxy"]
  G --> A["Application cache"]
  A --> DB["Database buffers"]
```

A hit at any level stops the request there. Each level has its own key, lifetime and way to purge. **You cannot purge a user's browser**, so long lifetimes there are commitments.

## 4. HTTP caching

### 4.1 Freshness and validation

A **fresh** response is reused without contacting the origin. A **stale** one is usually revalidated with a validator (`ETag` or `Last-Modified`); `304 Not Modified` means "keep your copy".

| Directive | Meaning |
|---|---|
| `max-age=60` | Fresh for 60 s |
| `s-maxage=300` | Lifetime for shared caches, overriding `max-age` there |
| `no-cache` | May store, must revalidate before reuse |
| `no-store` | Do not store |
| `private` | Only the user's own cache |
| `public` | Shared caches may store |
| `immutable` | Content will not change while fresh |
| `stale-while-revalidate=30` | Serve stale briefly while refreshing |
| `stale-if-error=600` | Serve stale if the origin fails |

`no-cache` does **not** mean "do not cache". Without explicit freshness, caches may guess a lifetime, so state your intent. Support for the stale directives varies by browser and CDN.

### 4.2 Experiment

```js
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

let clinic = { id: 42, name: 'Norte', services: Array.from({ length: 200 }, (_, i) => `service-${i}`) };
let builds = 0;

const server = createServer((req, res) => {
  builds++; // the origin still does the work to know the current version
  const body = JSON.stringify(clinic);
  const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`;
  const headers = { 'cache-control': 'public, max-age=60, stale-while-revalidate=30', etag };
  const known = (req.headers['if-none-match'] ?? '').split(',').map((v) => v.trim().replace(/^W\//, ''));
  if (known.includes(etag)) return res.writeHead(304, headers).end();
  res.writeHead(200, { ...headers, 'content-type': 'application/json' }).end(body);
});

await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/clinics/42`;

async function get(etag) {
  const res = await fetch(url, { headers: etag ? { 'if-none-match': etag } : {} });
  console.log(res.status, (await res.arrayBuffer()).byteLength, 'body bytes');
  return res.headers.get('etag');
}
const v1 = await get();
await get(v1);
clinic = { ...clinic, name: 'Norte Centro' };
await get(v1);
console.log('origin handled', builds, 'requests');
server.close();
```

**Run:** `200` with 2727 bytes; then `304` with **0** body bytes; after the data changed, `200` with 2734 bytes. The origin handled **all 3** requests: validation saves transfer, freshness saves the request.

### 4.3 A policy per resource

| Resource | Suggested header |
|---|---|
| `app.3f9a1c.js` (hash in name) | `public, max-age=31536000, immutable` |
| `index.html` | `no-cache` |
| Public clinic profile | `public, max-age=60, s-maxage=300, stale-while-revalidate=30` |
| A patient's appointments | `private, no-cache`, or `no-store` if it must not persist |
| Login and token responses | `no-store` |

These are starting points (judgment). Old hashed files should remain available for a while after a deploy, because old pages still request them.

## 5. Cache keys and `Vary`

A shared cache keys on method and URL by default, plus the headers listed in `Vary`. CDNs add their own key configuration.

- If the response depends on language, key on a normalized language value.
- `Vary: Cookie` or `Vary: User-Agent` usually destroys the hit rate.
- **Cache poisoning:** if an input that changes the response is not in the key, an attacker can store a bad response for everyone.
- **Cache deception:** a private page stored because its URL looks like a static file. Cache by explicit rules, not file extension alone.

## 6. CDN

```mermaid
sequenceDiagram
  participant U as User
  participant E as Edge
  participant O as Origin
  U->>E: GET /clinics/42
  E->>O: miss: fetch
  O-->>E: 200, s-maxage=300
  E-->>U: 200
  U->>E: next request
  E-->>U: hit, origin not contacted
```

A CDN shortens distance, absorbs spikes and protects the origin. When a popular entry expires, many misses can arrive together; request coalescing, a shield layer and serving stale help, if your provider offers them.

## 7. Invalidation

In order of reliability: **change the URL** (hashed assets), **short lifetime**, **revalidate**, **explicit purge** by URL or tag. A purge takes time and does not reach browsers. Decide what happens if a purge fails: the lifetime is your upper bound.

Framework caches (Next.js, Angular service worker) add layers whose defaults change between versions. Read the documentation for your version and verify response headers in production.

## 8. Quantitative example

**Assumptions:** 1,000 requests/s for public clinic data, 50 KB each.

- At a 90% hit ratio the origin sees **100/s**; at 99%, **10/s**. Going from 90 to 99 cuts origin load tenfold.
- Edge traffic: 1,000 × 50 KB = **50 MB/s**, about 130 TB in 30 days. CDN transfer is a real cost.

Hit ratio depends on how often each key is requested **per edge** within its lifetime. 2,000 clinic pages spread over many locations may hit far less than one hot asset. Measure it.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Long lifetime | High hit ratio | Staleness, hard to retract |
| Short lifetime plus `ETag` | Freshness | Origin still contacted |
| CDN for API responses | Latency and load | Key and privacy risk |
| Stale-if-error | Availability | Users may see old data |

## 10. Failure scenarios

**A. A user sees another's data.** Personalized response marked `public`. *Fix:* `private` or `no-store`, CDN bypass for authenticated routes, tests.

**B. Blank page after deploy.** Cached HTML points to deleted bundles. *Fix:* revalidate HTML, keep old assets.

**C. "We fixed it but users still see it."** Long `max-age`. *Fix:* new URL; this cannot be purged.

**D. Origin collapses at expiry or purge-all.** *Fix:* coalescing, stale serving, staged purges.

## 11. Production considerations

- Monitor hit ratio, origin traffic and error rate at the edge.
- Log cache status headers to debug.
- Restrict the origin so clients cannot bypass the CDN.
- Test headers in CI for sensitive routes.

## 12. Common mistakes

1. Confusing `no-cache` with `no-store`.
2. Caching authenticated responses by default.
3. Caching errors for a long time.
4. No plan for purge.
5. Measuring speed only with a warm cache.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose headers for: logo, price list, a PDF invoice, search results.

**Level 2**
2. Put a caching reverse proxy before the script and count origin requests with `max-age`.
3. Inspect your own app's headers with DevTools and list three problems.

**Level 3**
4. A CDN hit ratio is 30%. List hypotheses and the evidence for each.

**Level 4**
5. Write a caching policy covering assets, HTML, public API and private API, with invalidation and tests.

## 14. System design questions

1. Serve a public booking page during a traffic spike while availability changes every few seconds.
2. How do you revoke a document that has been cached at the edge?

## 15. Interview preparation

**"How does HTTP caching work?"** Freshness, validators, private versus shared, keys, invalidation.

**"What should not be cached?"** Anything where a wrong recipient or stale value causes harm, unless controls are explicit.

## 16. Key takeaways

- Freshness avoids requests; validation avoids bytes.
- The key must include everything that changes the response.
- Version URLs when you can.
- Private data needs explicit headers.

## References

- RFC 9111, HTTP Caching: https://www.rfc-editor.org/rfc/rfc9111
- RFC 9110, HTTP Semantics (validators): https://www.rfc-editor.org/rfc/rfc9110
- RFC 5861, stale-while-revalidate and stale-if-error: https://www.rfc-editor.org/rfc/rfc5861
- RFC 8246, immutable: https://www.rfc-editor.org/rfc/rfc8246
- MDN, HTTP caching: https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching
- PortSwigger, web cache poisoning: https://portswigger.net/web-security/web-cache-poisoning

**Source types:** RFC 9111 and 9110 are standards; CDN features are vendor-specific. The experiment ran locally. Section 8 uses assumptions; the policy table is a recommendation.

**Next:** Lesson 33 — Cache-aside, write strategies, TTL, eviction, Redis and Memcached.
