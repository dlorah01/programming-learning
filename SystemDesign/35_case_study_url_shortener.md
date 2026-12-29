---
layout: default
title: "Lesson 35 — Case study: URL shortener"
---
# Lesson 35 — Case study: URL shortener

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 34](34_invalidation_stampede_hot_keys.md)

**Phase:** 3 — Data architecture and caching (case study) · **Prerequisites:** Lessons 24–34 · **Study time:** 4–6 hours

---

## 0. Retrieval warm-up

Before reading further, spend **20 minutes** designing it yourself: requirements, estimate, API, data model, read path, failures. Keep it for comparison.

1. What makes a redirect response cacheable or not?
<details markdown="1"><summary>Answer</summary>Its status and cache headers (Lesson 32).</details>

{:start="2"}
2. How do you choose a shard key?
<details markdown="1"><summary>Answer</summary>From access patterns, so common operations stay on one shard and load spreads (Lesson 29).</details>

{:start="3"}
3. What is cache penetration?
<details markdown="1"><summary>Answer</summary>Lookups for absent data that always reach the database (Lesson 34).</details>

## Learning objectives

- Run a design from requirements to failure analysis.
- Justify each component with a number or a requirement.
- State what you would not build yet.

## 1. Requirements

**Functional:** create a short link for a URL; redirect; optional expiry; disable a link; click counts.

**Out of scope for version 1:** custom domains, custom aliases, detailed analytics dashboards.

| Quality | Target (assumed) |
|---|---|
| Redirect latency | p99 under 100 ms at the service |
| Redirect availability | 99.95% |
| Create availability | 99.9% |
| Durability | An acknowledged link is not lost |
| Click counts | May lag minutes and be slightly imprecise |
| Safety | A reported malicious link stops within 5 minutes |

The last two rows shape the design: analytics can be asynchronous, and redirect caching must be bounded.

## 2. Estimation

**Assumptions:** 10 million new links a month, 100 redirects per link created, peak 10× average, kept 5 years, 500 bytes per link including indexes.

| Quantity | Value |
|---|---|
| Writes, average | ≈ 3.9/s |
| Redirects, average | ≈ 386/s |
| Redirects, peak | ≈ 3,900/s |
| Links after 5 years | 600 million |
| Link storage | ≈ 300 GB |
| Click events at 100 bytes | ≈ 100 GB/month |

Reads dominate; raw click data grows faster than the links. None of this demands sharding on day one.

## 3. API

| Operation | Contract |
|---|---|
| `POST /links` with `Idempotency-Key` | `201` with code; `400` invalid target; `429` |
| `GET /{code}` | `302` to target; `404` unknown; `410` expired or disabled |
| `DELETE /links/{code}` | Owner or moderator disables |

**301 or 302?** A `301` may be cached by browsers for a long time, cutting load but preventing you from disabling or counting. Use `302` with a short, explicit `Cache-Control`, or `no-store` if counting or takedown must be strict.

## 4. Code generation

| Option | Gains | Pays |
|---|---|---|
| Random base62 | No coordination, hard to enumerate | Must handle collisions |
| Counter, base62 | No collisions, short | Predictable, needs allocation |
| Hash of URL | Same URL gives same code | Truncation collisions, shared ownership problems |
| Pre-generated pool | Fast creation | Another system to manage |

Choose **7 random characters**: 62⁷ ≈ 3.5 × 10¹². With 600 million used, one attempt collides with probability about **0.017%**. Over the whole life that is still tens of thousands of collisions, so handling them is required, not theoretical.

```js
import { randomInt } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const randomCode = (length = 7) =>
  Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export function validTarget(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  try {
    const url = new URL(input);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

// The primary key decides; no "check, then insert".
export async function create(db, target, makeCode = randomCode) {
  const url = validTarget(target);
  if (!url) throw new Error('invalid target');
  for (let attempt = 1; attempt <= 5; attempt++) {
    const code = makeCode();
    const { rowCount } = await db.query(
      'INSERT INTO links (code, target) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING', [code, url]);
    if (rowCount === 1) return { code, attempt };
  }
  throw new Error('could not allocate a code');
}
```

**Run** on PostgreSQL 16: a forced collision succeeded on attempt 2; the three bad targets returned `null`; 2,000 concurrent creations gave 2,000 distinct codes.

Unguessable is not private: anyone holding a link can open it.

## 5. Architecture

```mermaid
flowchart LR
  U[Client] --> E["CDN or load balancer"]
  E --> R[Redirect service]
  E --> W[Management API]
  R --> C[(Cache)]
  C -.miss.-> R
  R --> DB[(PostgreSQL primary + replica)]
  W --> DB
  W -->|invalidate| C
  R -->|click event, non-blocking| Q[Queue]
  Q --> A[Aggregator] --> S[(Counts and raw events)]
```

Both services can be **one deployable** with two route groups at this scale. Split them when their scaling or availability needs diverge in practice.

### 5.1 Read path

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Redirect
  participant C as Cache
  participant D as DB
  B->>R: GET /abc1234
  R->>C: get
  alt hit
    C-->>R: target or "not found"
  else miss
    R->>D: by primary key
    R->>C: set with TTL and jitter
  end
  R-->>B: 302
  R--)R: record click
```

- Cache entry TTL of minutes, deleted on disable: meets the 5-minute safety target even if a delete is lost, **provided** TTL plus HTTP caching stays under it.
- Negative cache plus per-IP limits against random codes.
- A small in-process cache for viral links.
- A newly created code must not be read from a lagging replica: read misses from the primary, or cache on create.

### 5.2 Clicks

Publish without making the redirect wait. If the queue is down, **drop** clicks and count the drops; the requirement allows imprecision. If counts become billable, that decision is wrong and you need durable capture. Deduplicate by event id when aggregating.

## 6. Data model

```sql
CREATE TABLE links (
  code       text PRIMARY KEY,
  target     text NOT NULL,
  owner_id   uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  disabled_at timestamptz
);
CREATE INDEX ON links (owner_id, created_at DESC);
```

(The test uses a reduced table.) Never reuse a code after deletion. All redirects are primary-key lookups, so `code` is the natural shard key later; listing by owner would then need its own view.

## 7. Cache sizing

**Assumption:** 1 million links receive most traffic at any time, 500 bytes each: about **500 MB** plus overhead. With a 95% hit ratio at peak, the database sees about **195 reads/s**. With the cache gone, **3,900/s**: load test that case and limit concurrency.

## 8. Failures

| Failure | Behavior | Mitigation |
|---|---|---|
| Cache down | All reads hit DB | Timeouts, concurrency cap, local cache |
| Primary down | No creation; redirects from cache and replica | Failover; accept stale briefly |
| Queue down | Clicks lost | Metric and alert |
| Region down | Outage | Accepted at first; state it |
| Abuse: phishing links | Harm and domain blocklisting | Rate limits, URL reputation checks, takedown process |

If the service ever **fetches** targets (previews), block internal addresses: server-side request forgery.

## 9. Security and operations

- Authenticate creation; authorize disable by owner.
- Treat click data (IP, user agent) as personal data: minimize and expire it.
- Watch redirect p99, hit ratio, 404 rate, click drop rate, creation collisions.
- Cost: watch CDN requests and raw click storage first.

## 10. What we deliberately did not build

Sharding, multi-region writes, microservices, a custom id service. Revisit when: the primary's write or storage headroom falls below your margin, latency for distant users misses the target, or teams block each other.

## 11. Trade-off summary

| Decision | Chosen | Given up |
|---|---|---|
| `302` | Control and counting | Fewer requests |
| Random codes | Simplicity, no enumeration | Collision handling, a little length |
| Async clicks, lossy | Redirect speed and availability | Exact counts |
| Single region | Cost and simplicity | Regional resilience |

## 12. Common mistakes

1. Starting with a distributed database.
2. Updating a counter row on every redirect (a hot row, Lesson 27).
3. `301` for links you must revoke.
4. No abuse handling.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Recompute section 2 with 100× more traffic. Which component breaks first?

**Level 2**
2. Build the redirect with cache, negative cache and a test for disable.

**Level 3**
3. One link receives 100,000 requests/s. Change the design.

**Level 4**
4. Write the RFC: requirements, options, decision, rollout, SLOs, cost assumptions and open questions.

## 14. System design questions

1. Add custom domains for customers. What changes in routing and certificates?
2. Make creation available in two regions. How do codes stay unique?

## 15. Interview preparation

Lead with requirements and estimates, draw the read path first, then defend `301` vs `302`, code generation and analytics. Volunteer one failure you accept.

## 16. Key takeaways

- Requirements such as takedown time decide caching.
- Let numbers veto components.
- Make collisions and retries explicit.
- Say what you will not build, and what would change your mind.

## References

- RFC 9110, redirection status codes: https://www.rfc-editor.org/rfc/rfc9110#name-redirection-3xx
- RFC 9111, HTTP Caching: https://www.rfc-editor.org/rfc/rfc9111
- OWASP, SSRF prevention: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
- PostgreSQL, INSERT ... ON CONFLICT: https://www.postgresql.org/docs/current/sql-insert.html

**Source types:** all traffic, size and target figures are assumptions for practice. Test results come from one sandbox. Design choices are judgment; other designs can be right.

**Next:** Lesson 36 — Review 3: data and cache incident clinic.
