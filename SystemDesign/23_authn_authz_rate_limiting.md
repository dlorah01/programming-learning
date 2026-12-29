---
layout: default
title: "Lesson 23 — Authentication, authorization and rate limiting at the API edge"
---
# Lesson 23 — Authentication, authorization and rate limiting at the API edge

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 22](22_interface_styles_gateways_bff.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 21 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What belongs in a gateway, and what does not?
<details markdown="1"><summary>Answer</summary>Cross-cutting edge policy belongs there; business rules do not (Lesson 22).</details>

{:start="2"}
2. Why scope idempotency keys per tenant?
<details markdown="1"><summary>Answer</summary>So customers cannot collide with or read each other's stored responses (Lesson 21).</details>

{:start="3"}
3. What does `429` tell a client, and how should it retry?
<details markdown="1"><summary>Answer</summary>It sent too much. Honor Retry-After, back off with jitter, and cap attempts (Lessons 14 and 20).</details>

## Learning objectives

- Separate authentication, authorization and rate limiting.
- Validate an access token correctly.
- Enforce object-level and tenant-level authorization.
- Implement an atomic token bucket and explain its limits.

## 1. Context

A public API is called by your apps, by partners and by attackers, all with the same protocol. The edge must answer three separate questions.

| Question | Name | Typical failure status |
|---|---|---|
| Who is calling? | Authentication | `401` |
| May this caller do this to **this thing**? | Authorization | `403`, or `404` to hide existence |
| Is the caller using too much? | Rate limiting | `429` |

## 2. Intuition

A hotel: reception checks your identity, your key card opens only your room, and the breakfast buffet limits how much one guest can take at once. A valid key card for the building is not permission to enter every room.

## 3. Request pipeline

```mermaid
flowchart LR
  C[Client] --> E["Edge: TLS, coarse limits by IP"]
  E --> A["Authenticate: session or token"]
  A --> R["Limit by tenant and caller"]
  R --> F["Function check: may call this operation"]
  F --> S["Service: may act on this object"]
  S --> DB[("Database: tenant isolation")]
```

Each layer can fail differently. The coarse IP limit protects authentication itself. The last two checks need domain data, so a gateway cannot do them alone.

## 4. Authentication

### 4.1 Sessions or tokens

| | Server session (cookie) | Self-contained token (JWT) |
|---|---|---|
| Check | Look up session store | Verify signature and claims locally |
| Revoke | Immediate | Hard before expiry, unless you add lookups |
| Cost | Store on every request | Key distribution and rotation |
| Watch | CSRF | Theft, staleness, validation mistakes |

For browser applications, a `Secure`, `HttpOnly`, `SameSite` cookie with a server or BFF session keeps tokens away from page scripts. Cookies are sent automatically, so keep CSRF protection. Script injection can still act as the user.

### 4.2 OAuth and OpenID Connect

**OAuth** delegates access to an API. **OpenID Connect** adds login and identity on top. The **ID token** tells the client who signed in; the **access token** is what the API accepts. Do not accept one in place of the other.

- People in web or mobile apps: authorization code flow with **PKCE**.
- Machine to machine: client credentials, or stronger client authentication.
- Do not use the implicit or password grants.

Follow RFC 9700, the current security best practice. OAuth 2.1, which consolidates it, is still a draft at the time of writing.

**Recommendation (judgment):** use an established identity provider. If you must store passwords, use a slow, memory-hard hash such as Argon2id through a maintained library.

### 4.3 Validating a JWT

```js
import { SignJWT, jwtVerify, generateKeyPair } from 'jose';

const { privateKey, publicKey } = await generateKeyPair('RS256');
const make = (aud = 'booking-api', exp = '5m') =>
  new SignJWT({ tenant: 'c42', scope: 'appointments:read' })
    .setProtectedHeader({ alg: 'RS256' }).setIssuer('https://id.example')
    .setSubject('u1').setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(privateKey);

export const verify = (token) => jwtVerify(token, publicKey, {
  algorithms: ['RS256'],              // never let the token choose
  issuer: 'https://id.example',
  audience: 'booking-api',
  requiredClaims: ['exp', 'sub'],
});

const good = await make();
const [h, p, s] = good.split('.');
const forged = `${h}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), tenant: 'c7' })).toString('base64url')}.${s}`;
for (const [name, token] of Object.entries({
  valid: good, otherAudience: await make('billing-api'),
  expired: await make('booking-api', '-1m'), tamperedTenant: forged,
})) {
  try { await verify(token); console.log(name, 'accepted'); }
  catch (e) { console.log(name, 'rejected', e.code); }
}
```

**Run** (jose 6): `valid accepted`; a token for another audience, an expired token and a payload with an edited tenant were each **rejected**.

A JWT is signed, **not encrypted** by default: anyone holding it can read it. Fix the allowed algorithms, check issuer, audience and expiry, keep lifetimes short, and fetch provider keys from its trusted key set with rotation in mind. API keys for partners should be random, stored hashed, scoped, and revocable.

## 5. Authorization

### 5.1 Models

| Model | Rule looks like | Fits |
|---|---|---|
| RBAC | Receptionists can book | Coarse permissions |
| ABAC | Doctor may read if on the care team and on shift | Context-dependent rules |
| ReBAC | Editors of the folder can edit its files | Sharing and hierarchies |

Real systems mix them. Keep the decision in **one place** per domain, for example `canCancel(actor, appointment)`, and default to deny.

### 5.2 The most common API flaw

`GET /appointments/812` with a valid token, where 812 belongs to another clinic. If the server checks only that you are logged in, data leaks. OWASP calls this **Broken Object Level Authorization**, first in its 2023 API list. Unguessable ids do not replace the check.

Take the tenant from the **verified identity**, never from a request field the caller controls, and put it in every query:

```sql
SELECT * FROM appointments WHERE id = $1 AND tenant_id = $2;
```

Also check **functions** (can a receptionist call the export endpoint?) and **properties** (can a patient set `status` or read internal notes?). Use explicit input and output fields.

### 5.3 Defence in depth: row-level security

```sql
CREATE TABLE appointments (id int PRIMARY KEY, tenant_id text NOT NULL, note text);
INSERT INTO appointments VALUES (1,'c42','a'), (2,'c7','b');
CREATE ROLE app LOGIN;
GRANT SELECT ON appointments TO app;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON appointments
  USING (tenant_id = current_setting('app.tenant_id', true));
```

The application sets the tenant inside each transaction, so a pooled connection does not keep it:

```sql
BEGIN;
SELECT set_config('app.tenant_id', $1, true);  -- true = this transaction only
-- queries
COMMIT;
```

**Verified** on PostgreSQL 16: as `app` with tenant `c42`, only row 1 was visible; asking for id 2 returned 0 rows; with no tenant set, 0 rows; a **superuser saw both**.

Superusers and roles with `BYPASSRLS` skip policies, and so does the table owner unless you use `FORCE ROW LEVEL SECURITY`. In Supabase, the service role key bypasses RLS: keep it on the server only. The policy above covers reads; test write policies separately.

## 6. Rate limiting

It protects capacity, fairness and cost, and slows guessing. It does not replace authorization.

| Algorithm | Behavior | Note |
|---|---|---|
| Fixed window | Count per period | Allows a double burst at boundaries |
| Sliding window | Smoother | More state or approximation |
| Token bucket | Bursts up to capacity, then a steady rate | Two numbers per key |
| Concurrency limit | Caps work in flight | Best for slow, expensive operations |

```js
// Fixed window, limit 10 per 1000 ms: a burst on each side of the boundary.
const counts = new Map();
const fixed = (t) => { const w = Math.floor(t / 1000); counts.set(w, (counts.get(w) ?? 0) + 1); return counts.get(w) <= 10; };
let tokens = 10, last = 0;
const bucket = (t) => { tokens = Math.min(10, tokens + (t - last) / 100); last = t; if (tokens < 1) return false; tokens--; return true; };
const times = [...Array(10).fill(999), ...Array(10).fill(1001)];
console.log('fixed', times.filter(fixed).length, 'bucket', times.filter(bucket).length);
```

**Run:** `fixed 20 bucket 10`. A limit of "10 per second" let 20 requests through within 2 ms.

### 6.1 A shared bucket

With several instances, in-memory counters multiply the limit. One option without new infrastructure:

```sql
CREATE TABLE buckets (key text PRIMARY KEY, tokens double precision NOT NULL, updated_at timestamptz NOT NULL);
```

```js
// $2 = capacity, $3 = refill per second. One statement, so it is atomic per key.
export const TAKE = `
INSERT INTO buckets AS b (key, tokens, updated_at) VALUES ($1, $2::float8 - 1, clock_timestamp())
ON CONFLICT (key) DO UPDATE SET
  tokens = LEAST($2::float8, b.tokens + GREATEST(0, EXTRACT(EPOCH FROM clock_timestamp() - b.updated_at)) * $3::float8) - 1,
  updated_at = clock_timestamp()
WHERE LEAST($2::float8, b.tokens + GREATEST(0, EXTRACT(EPOCH FROM clock_timestamp() - b.updated_at)) * $3::float8) >= 1
RETURNING tokens`;

export const allow = async (pool, key, capacity, perSecond) =>
  (await pool.query(TAKE, [key, capacity, perSecond])).rowCount === 1;
```

**Verified:** 100 concurrent calls with capacity 10 and negligible refill allowed exactly **10**.

This adds a database write to every request and makes one row hot for a busy key. At higher volume, teams commonly use an in-memory store such as Redis, a gateway feature, or local limits that each take a share of the total. Decide what happens when the limiter is down: **fail open** keeps serving, **fail closed** keeps protecting. Login and expensive operations often justify closing.

Return `429` with `Retry-After`. Standard `RateLimit` header fields are still an IETF draft.

## 7. Quantitative example

**Assumption:** capacity is 600 requests/s and 2,000 clinics share it. The estimated peak is 580 requests/s.

A per-tenant limit of 10/s sustained with burst 30 stops one integration from taking everything. The sum of limits is 20,000/s, far above capacity, so tenant limits give **fairness, not overload protection**. You also need a global or concurrency limit. These figures are illustrative; derive yours from measured traffic.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Short token lifetime | Smaller theft window | More refreshes |
| Token introspection | Fresh revocation | Latency and a dependency |
| Policy engine | Central, auditable rules | Another system and data to sync |
| RLS | Safety net | Harder debugging, plan and pooling care |
| Strict limits | Protection | False rejections for legitimate bursts |

## 9. Failure scenarios

**A. Another clinic's data is returned.** Lookup by id only. *Fix:* tenant predicate, RLS, and a test with two tenants.

**B. A token for another service is accepted.** No audience check. *Fix:* validate it.

**C. Removed employee keeps access.** Long-lived token. *Fix:* short lifetime, refresh revocation, live checks for sensitive actions.

**D. Every user is limited at once.** Limit keyed by the proxy's IP. *Fix:* trust forwarded addresses only from your own proxies.

**E. Cached response crosses tenants.** *Fix:* include tenant in cache keys and mark private responses uncacheable by shared caches.

## 10. Production considerations

- Never log tokens or keys.
- Audit denied and sensitive actions with actor, tenant and object.
- Alert on spikes of `401`, `403` and `429`.
- Rotate signing keys and test rotation before you need it.
- Workers and queues need identity and tenant too.

## 11. Common mistakes

1. Treating authentication as authorization.
2. Trusting `tenantId` from the body.
3. Decoding a JWT without verifying it.
4. Checks only in the UI or only at the gateway.
5. Testing only with one tenant.
6. Testing RLS as a superuser.

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Give the status code and the failing layer for: no token; expired token; another tenant's record; too many requests.

**Level 2**
2. Write a NestJS guard that verifies tokens, and a test that edits each claim.
3. Add `INSERT` and `UPDATE` policies to the RLS example and try to write another tenant's row.

**Level 3**
4. A partner's batch job starves interactive users. Design limits and say what you would measure.

**Level 4**
5. Write an ADR for identity and authorization in the clinic SaaS: patients, staff in several clinics, partners and workers. Include revocation and audit.

## 13. System design questions

1. Design rate limiting across three regions. How exact must it be, and what does exactness cost?
2. A doctor works at two clinics. Where does the active tenant come from, and how is it verified?

## 14. Interview preparation

**"Sessions or JWT?"** Compare revocation, lookup cost and where the credential lives.

**"How do you prevent one tenant seeing another's data?"** Verified tenant, scoped queries, database policy, two-tenant tests, cache and job isolation.

**"Which rate limit algorithm?"** Token bucket for bursts with a steady rate; then discuss distribution and failure.

## 15. Key takeaways

- Who, may they, and how much are three questions.
- Check the specific object, every time.
- Verify tokens fully.
- Know who bypasses your safety net.
- Per-tenant limits give fairness; overload needs its own limit.

## References

- RFC 9700, OAuth 2.0 Security Best Current Practice: https://www.rfc-editor.org/info/rfc9700
- OAuth 2.1 draft: https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/
- RFC 7636, PKCE: https://www.rfc-editor.org/rfc/rfc7636
- RFC 8725, JSON Web Token Best Current Practices: https://www.rfc-editor.org/rfc/rfc8725
- OpenID Connect Core: https://openid.net/specs/openid-connect-core-1_0.html
- OWASP API Security Top 10: https://owasp.org/www-project-api-security/
- PostgreSQL, Row Security Policies: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- RFC 6585, status 429: https://www.rfc-editor.org/rfc/rfc6585
- RateLimit header fields draft: https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/

**Source types:** RFCs are standards or best practice; OAuth 2.1 and RateLimit headers are drafts; OWASP is community guidance; Supabase behavior is vendor-specific. Results come from one sandbox. Section 7 uses assumptions. Recommendations are judgment.

**Next:** Lesson 24 — Review 2: critique a modular design.
