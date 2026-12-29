---
layout: default
title: "Lesson 70 — OAuth 2.0, OpenID Connect, JWT, sessions, RBAC and ABAC"
---
# Lesson 70 — OAuth 2.0, OpenID Connect, JWT, sessions, RBAC and ABAC

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 69](69_threat_modeling.md)

**Phase:** 7 · **Prerequisites:** Lessons 23, 69 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What is a trust boundary?
2. Why was a duplicate key error a leak in the last lab?
3. Is a user who is logged in therefore allowed to read an appointment?

<details markdown="1"><summary>Answers</summary>

1. A point where the level of trust changes.
2. Key checks ignore row-level security, so the error reveals that the row exists.
3. No. That is authentication; access to the object needs an authorization check.
</details>

## 1. Learning objectives

You will be able to:

- separate authentication, delegation, session and authorization;
- run the authorization code flow with PKCE and say what each check prevents;
- validate a JWT correctly and explain what it cannot do;
- choose between server sessions, tokens and a backend-for-frontend (BFF);
- design RBAC with attribute rules, enforced per object.

## 2. Context and intuition

You have probably "added JWT auth" to a NestJS app. That phrase mixes four decisions:

| Question | Name | Tool |
|---|---|---|
| Who is this? | authentication | password, passkey, identity provider |
| May this app act for the user at that API? | delegation | OAuth 2.0 |
| Is this the same user as the last request? | session | cookie or token |
| May they do this to this object? | authorization | your policy |

**OAuth 2.0 is delegated authorization, not login.** **OpenID Connect (OIDC)** adds login on top: an **ID token** that tells the client who signed in.

| Token | Audience | Purpose |
|---|---|---|
| ID token | the client app | proof of login; do not send it to APIs |
| Access token | an API | permission to call it |
| Refresh token | the authorization server | get new access tokens; most sensitive |

## 3. Technical foundations

### 3.1 Authorization code flow with PKCE, behind a BFF

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as BFF (NestJS)
  participant AS as Authorization server
  participant API as Booking API
  B->>F: GET /login
  F->>F: make state, nonce, code_verifier
  F-->>B: redirect with code_challenge
  B->>AS: sign in
  AS-->>B: redirect with code and state
  B->>F: callback
  F->>F: check state
  F->>AS: code + code_verifier + client credential
  AS-->>F: ID, access and refresh tokens
  F->>F: validate ID token and nonce, create session
  F-->>B: Set-Cookie session (HttpOnly, Secure, SameSite)
  B->>F: POST /appointments + cookie + CSRF defense
  F->>API: request + access token
  API->>API: validate token, then authorize the object
```

- **state** ties the response to the browser that started (CSRF).
- **PKCE** ([RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)) means a stolen code is useless without the verifier.
- **nonce** ties the ID token to this login.
- **Exact redirect URI matching** stops codes being sent elsewhere.

**Current guidance.** [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) is the OAuth security best practice; it moves away from the implicit and password grants. For browser apps, [RFC 10017](https://datatracker.ietf.org/doc/rfc10017/) (August 2026) compares architectures; a BFF keeps tokens out of JavaScript. **OAuth 2.1 is still an Internet-Draft**: treat it as direction, not a standard.

For service-to-service calls with no user, use the client credentials grant or workload identity.

### 3.2 Sessions or JWTs

| | Server session | Self-contained JWT |
|---|---|---|
| Validation | lookup on each request | local signature check |
| Revocation | immediate | waits for expiry unless you add a lookup |
| Claims freshness | current | as of issue |
| Cost | shared store (PostgreSQL, Redis) | key distribution and rotation |

For one product with a web frontend, an opaque session ID in a cookie is often the simplest correct choice (a recommendation, not a rule). Tokens earn their cost when several independent services must verify identity.

A cookie prevents JavaScript from reading the ID when `HttpOnly`, but the browser sends it automatically, so keep CSRF defenses. XSS can still **act** as the user from the page even if it cannot steal the cookie.

### 3.3 Validating a JWT

A signed JWT is **encoded, not encrypted**. Check, with a maintained library:

1. signature, with algorithms **you** allow;
2. issuer and audience;
3. expiry;
4. token type, so an ID token is not accepted as an access token;
5. key from the trusted issuer's key set, never from a URL the token supplies.

See [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725). A revision that will replace it has been approved but had no RFC number when checked; verify before citing.

Refresh tokens for public clients should be sender-constrained or rotated, with reuse treated as theft.

### 3.4 RBAC and ABAC

- **RBAC:** users have roles, roles have permissions. Easy to explain and audit.
- **ABAC:** decisions use attributes of user, object, action and context ("own patients only", "before the visit starts").
- **ReBAC:** decisions follow relationships ("member of the clinic that owns this"), useful for sharing graphs.

Most systems combine them: a role grants the action, attributes restrict the object. Deny by default. Keep the decision in one module; enforce it at every entry point, including workers and exports. Scopes limit what the **app** may do; they do not replace the check of what the **user** may do.

A role in a token is stale after it changes. Decide how stale is acceptable, per action.

## 4. Implementation lab

Uses `jose` 6.3.1.

```js
import { randomBytes, createHash } from 'node:crypto';
import { SignJWT, UnsecuredJWT, jwtVerify, generateKeyPair, decodeJwt } from 'jose';

const { publicKey, privateKey } = await generateKeyPair('RS256');
const iss = 'https://id.example.test';
const claims = { clinic_id: 10, role: 'receptionist' };
const token = (aud) => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', typ: 'at+jwt' })
  .setIssuer(iss).setSubject('u1').setAudience(aud).setIssuedAt().setExpirationTime('10m').sign(privateKey);
const strict = { issuer: iss, audience: 'booking-api', algorithms: ['RS256'], typ: 'at+jwt', requiredClaims: ['exp', 'sub'] };
const tryIt = async (label, t, opts) => {
  try { await jwtVerify(t, publicKey, opts); console.log(label.padEnd(44), 'ACCEPTED'); }
  catch (e) { console.log(label.padEnd(44), 'rejected', e.code); }
};

const good = await token('booking-api');
const billing = await token('billing-api');
const [h, , s] = good.split('.');
const forged = [h, Buffer.from(JSON.stringify({ ...decodeJwt(good), role: 'admin' })).toString('base64url'), s].join('.');
await tryIt('valid token', good, strict);
await tryIt('token for another API, audience not checked', billing, { issuer: iss });
await tryIt('token for another API, audience checked', billing, strict);
await tryIt('role edited to admin', forged, strict);
await tryIt('unsigned (alg none)', new UnsecuredJWT(claims).encode(), strict);
console.log('payload readable without any key:', JSON.stringify(decodeJwt(good)).includes('receptionist'));

// revocation: the user is removed from the clinic right after login
const sessions = new Map();
const sid = randomBytes(32).toString('base64url');
sessions.set(sid, { sub: 'u1', ...claims });
sessions.delete(sid);                                             // revoke
console.log('after revocation: session', sessions.has(sid) ? 'still valid' : 'invalid');
await tryIt('after revocation: same access token', good, strict);

// PKCE: only the client that started the flow can redeem the code
const verifier = randomBytes(32).toString('base64url');
const challenge = (v) => createHash('sha256').update(v).digest('base64url');
const stored = challenge(verifier);                                // server keeps this with the code
console.log('PKCE stolen code, guessed verifier:', challenge('guess') === stored);
console.log('PKCE legitimate client:', challenge(verifier) === stored);

// authorization: role permits the action, attributes restrict the object
const perms = { receptionist: ['appointment:read', 'appointment:cancel'], doctor: ['appointment:read'] };
const can = (user, action, appt, now) =>
  (perms[user.role]?.includes(action) ?? false) &&
  user.clinic_id === appt.clinic_id &&
  (user.role !== 'doctor' || appt.doctor_id === user.sub) &&
  (action !== 'appointment:cancel' || appt.starts_at > now);
const now = 1000, appt = { clinic_id: 10, doctor_id: 'd7', starts_at: 2000 };
for (const [label, user, action, a] of [
  ['receptionist cancels, own clinic', { sub: 'u1', ...claims }, 'appointment:cancel', appt],
  ['receptionist cancels, other clinic', { sub: 'u1', ...claims }, 'appointment:cancel', { ...appt, clinic_id: 20 }],
  ['receptionist cancels past visit', { sub: 'u1', ...claims }, 'appointment:cancel', { ...appt, starts_at: 500 }],
  ['doctor reads a colleague\'s patient', { sub: 'd9', clinic_id: 10, role: 'doctor' }, 'appointment:read', appt],
  ['unknown role', { sub: 'x', clinic_id: 10, role: 'intern' }, 'appointment:read', appt],
]) console.log(label.padEnd(44), can(user, action, a, now) ? 'allow' : 'deny');
```

Output:

```
valid token                                  ACCEPTED
token for another API, audience not checked  ACCEPTED
token for another API, audience checked      rejected ERR_JWT_CLAIM_VALIDATION_FAILED
role edited to admin                         rejected ERR_JWS_SIGNATURE_VERIFICATION_FAILED
unsigned (alg none)                          rejected ERR_JOSE_ALG_NOT_ALLOWED
payload readable without any key: true
after revocation: session invalid
after revocation: same access token          ACCEPTED
PKCE stolen code, guessed verifier: false
PKCE legitimate client: true
receptionist cancels, own clinic             allow
receptionist cancels, other clinic           deny
receptionist cancels past visit              deny
doctor reads a colleague's patient           deny
unknown role                                 deny
```

Read it:

- Without an audience check, a token meant for the billing API opens the booking API.
- Editing the payload or removing the signature fails.
- The payload is readable by anyone who holds the token.
- The revoked session is gone at once; the access token still works until it expires.
- The PKCE lines only demonstrate the hash comparison, not a full authorization server.

### In NestJS (not run)

```ts
@Injectable()
class AppointmentPolicy {
  assertCanCancel(user: Principal, appt: Appointment, now = new Date()) {
    const ok = user.role === 'receptionist' && user.clinicId === appt.clinicId && appt.startsAt > now;
    if (!ok) throw new NotFoundException();   // do not reveal that it exists
  }
}
```

A route guard can authenticate and check the role; the object check needs the loaded object, so it belongs in the service. Add RLS (Lesson 69) underneath. A session cookie:

```ts
res.cookie('__Host-sid', sid, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
```

## 5. Failure scenario: the fired receptionist

A clinic removes an employee at 9:00. Her access token expires at 10:00 and her refresh token in 30 days. The API validates signatures only. She keeps exporting data.

```mermaid
sequenceDiagram
  participant Ad as Clinic admin
  participant I as Identity store
  participant E as Former employee
  participant API as API
  Ad->>I: remove membership
  Note over I: nothing tells the API
  E->>API: request with valid token
  API-->>E: 200 with data
```

Responses, strongest first: check current membership on each sensitive request (cache briefly); revoke refresh tokens and sessions on removal; shorten access token life; keep a revocation list for emergencies. State the maximum exposure time as a requirement.

## 6. Production considerations

- Prefer a maintained identity provider over writing one. Supabase Auth issues JWTs; its service role key bypasses RLS.
- Offer MFA or passkeys, especially to administrators.
- Rotate signing keys with overlap; cache the key set and handle unknown key IDs without letting them trigger unlimited fetches.
- Rate limit sign-in and recovery; recovery is often the weakest door.
- Log sign-ins, denials and role changes, never tokens.
- Plan for the identity provider being down.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| BFF | tokens stay on the server | server state, CSRF defense, another hop |
| Short token life | less exposure | more refresh traffic, provider dependency |
| Central policy engine | consistency, audit | latency, a critical dependency |
| Roles only | simplicity | role explosion when rules depend on the object |

## 8. Common mistakes

1. Decoding a JWT without verifying it.
2. Using the ID token as an API credential.
3. No audience check.
4. Tokens in `localStorage` with a high-value API.
5. Hiding a button and skipping the server check.
6. Trusting `clinic_id` from the request.
7. Secrets or patient data inside tokens or URLs.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Classify each: "sign in with Google", "let this app read my calendar", "only my clinic's patients".

**Level 2.** Run the lab. Add expired and wrong-issuer tokens. What happens if you drop `algorithms` and `typ`?

**Level 3.** Add refresh token rotation with reuse detection in memory. What should happen to the whole token family, and what about a legitimate network retry?

**Level 4.** Design identity and access for the clinic SaaS: staff in several clinics, patients without accounts who cancel by link, support access, and a partner API. State lifetimes, revocation delay and audit.

## 10. System design questions

1. How would you revoke access across ten services within one minute?
2. Design a safe "cancel appointment" link for a patient with no account.
3. A partner needs API access to 40 clinics. How is consent granted, limited and withdrawn?

## 11. Interview preparation

- "OAuth or OpenID Connect?" Delegation versus login.
- "Why not JWTs for sessions?" Revocation and staleness, then when they fit.
- "How do you prevent one user reading another's data?" Object-level checks, tenant from the session, tests, database backstop.

## 12. Key takeaways

- Separate who, delegation, session and permission.
- Code flow with PKCE; do not invent your own.
- Verify signature, issuer, audience, expiry and type.
- Self-contained tokens trade revocation for independence.
- Authorize each object, on the server, deny by default.

## References

- [RFC 9700: OAuth 2.0 security best current practice](https://www.rfc-editor.org/rfc/rfc9700)
- [RFC 10017: OAuth 2.0 for browser-based applications](https://datatracker.ietf.org/doc/rfc10017/)
- [RFC 7636: PKCE](https://www.rfc-editor.org/rfc/rfc7636)
- [RFC 8725: JWT best current practices](https://www.rfc-editor.org/rfc/rfc8725) and its [revision draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-rfc8725bis/)
- [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)

**Source types:** OAuth, PKCE, JWT and OIDC are specifications; the draft status is as checked in December 2026; architecture choices are judgment; the lab was run, the NestJS code was not.

**Next:** Lesson 71 — SQL injection, XSS, CSRF, SSRF and supply-chain risk.
