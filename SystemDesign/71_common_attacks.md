---
layout: default
title: "Lesson 71 — SQL injection, XSS, CSRF, SSRF and supply-chain risk"
---
# Lesson 71 — SQL injection, XSS, CSRF, SSRF and supply-chain risk

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 70](70_identity_and_access.md)

**Phase:** 7 · **Prerequisites:** Lesson 69 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. Which check stops a token for another API?
2. Why keep CSRF defenses with `HttpOnly` cookies?
3. Name the four questions of threat modeling.

<details markdown="1"><summary>Answers</summary>

1. Audience validation.
2. The browser attaches cookies automatically, even on requests another site triggers (subject to `SameSite`).
3. What are we working on, what can go wrong, what will we do, did we do a good job.
</details>

## 1. Learning objectives

You will be able to:

- explain the single root cause behind injection attacks;
- choose the defense that matches each output context;
- prevent CSRF and SSRF, and name the bypasses of naive filters;
- reduce the risk that a dependency or pipeline compromises you.

## 2. The common idea

Most of these attacks confuse **data with instructions**, or borrow **someone else's authority**.

| Attack | Attacker controls | It is treated as | Or borrows |
|---|---|---|---|
| SQL injection | a string | SQL | the database role |
| XSS | a string | HTML or script | the victim's session |
| CSRF | a page the victim visits | a legitimate request | the victim's cookie |
| SSRF | a URL | a destination | your server's network position |
| Supply chain | a package or pipeline step | your code | your build and runtime secrets |

```mermaid
flowchart LR
  A[Attacker] -- input --> API[API]
  API -- "SQL injection" --> DB[(Database)]
  API -- "stored XSS" --> V[Victim browser]
  A -- "CSRF: page the victim visits" --> V
  V -- cookie sent --> API
  A -- "SSRF: URL" --> API
  API -- fetch --> Meta[Internal services<br/>cloud metadata]
  P[Malicious package] --> CI[CI] --> API
```

Every arrow is a trust boundary from Lesson 69. The failure point is always the component that acts on the input.

## 3. Technical foundations

### 3.1 SQL injection

Send the query and the values separately (parameterized queries). Escaping by hand is not the defense. Two places parameters cannot go: **identifiers** and **keywords** (column names, `ASC`/`DESC`). Use an allowlist. ORMs parameterize by default, but raw-query APIs can reintroduce the bug: in Prisma or TypeORM, check how each raw method binds values. Least-privilege roles limit the damage.

### 3.2 XSS

Stored, reflected and DOM-based. The defense is **output encoding for the context**:

| Context | Defense |
|---|---|
| HTML text and quoted attributes | framework auto-escaping (Angular, React) |
| URL attributes | allow only `https:`, `mailto:` and relative URLs |
| Rich HTML you must render | a maintained sanitizer such as DOMPurify |
| Inline script or style | do not put user data there |

Watch the escape hatches: `dangerouslySetInnerHTML`, Angular's `bypassSecurityTrust…`, `innerHTML`. A Content Security Policy with nonces or hashes is a second layer, not a fix.

### 3.3 CSRF

Applies when the browser attaches credentials by itself. Layers: `SameSite` cookies; a CSRF token tied to the session; checking `Sec-Fetch-Site` or `Origin`; never changing state on `GET`. "Same site" is broader than "same origin": a compromised subdomain is same-site. CORS is **not** a CSRF defense: it controls who may read responses, and a simple cross-origin POST is still sent. An API that accepts only an `Authorization` header set by your code is not exposed to classic CSRF, but its token storage is exposed to XSS.

### 3.4 SSRF

Your server fetches a URL supplied by a user: a webhook (Lesson 62), an image import, a link preview. Defenses, in order:

1. Do not accept URLs; accept an ID from an allowlist.
2. Parse with a real parser; allow only `https` and expected ports.
3. Resolve DNS, reject non-public addresses, and **connect to the address you checked**. Otherwise a second lookup may return a different one (DNS rebinding).
4. Do not follow redirects, or re-check every hop.
5. Restrict egress at the network, and protect the cloud metadata endpoint.
6. Do not return the raw response to the user.

### 3.5 Supply chain

Your app is mostly other people's code, running with your secrets.

- Commit the lockfile; build with `npm ci`.
- Control install scripts. [npm 12, released in July 2026](https://www.infoq.com/news/2026/08/npm-12-released/), blocks dependency install scripts unless approved. The machine used for this lab runs npm 10.9.9, where they still run by default: check your version.
- Delay very new versions where your package manager supports it, with a fast path for security fixes.
- Publish with short-lived identity (trusted publishing) instead of long-lived tokens.
- Give CI least privilege, pin third-party actions to a commit, and keep untrusted pull requests away from secrets.
- Keep an inventory (SBOM) and have a way to answer "are we using it?" in minutes.
- Sign and record build provenance ([SLSA](https://slsa.dev/) describes levels).

`npm audit` finds known vulnerabilities. It does not detect a fresh malicious release.

## 4. Implementation lab

PostgreSQL 16 and Node 22.

```js
import { BlockList, isIP } from 'node:net';
import pg from 'pg';

const db = new pg.Client(process.env.DATABASE_URL); await db.connect();
await db.query(`CREATE TEMP TABLE patients (id int, clinic_id int, name text);
  INSERT INTO patients VALUES (1,10,'ana'), (2,20,'bruno')`);
const attack = "x' OR '1'='1";
const names = (r) => JSON.stringify(r.rows.map((x) => x.name));
console.log('SQL concatenated  ', names(await db.query(`SELECT name FROM patients WHERE clinic_id = 10 AND name = '${attack}'`)));
console.log('SQL parameterized ', names(await db.query('SELECT name FROM patients WHERE clinic_id = 10 AND name = $1', [attack])));
const sortable = { name: 'name', id: 'id' };                      // identifiers cannot be parameters
const orderBy = (key) => (Object.hasOwn(sortable, key) ? sortable[key] : 'id');
console.log('ORDER BY from input', orderBy('name; DROP TABLE patients'));
await db.end();

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
console.log('XSS escaped for HTML text:', escapeHtml('<img src=x onerror=alert(1)>'));
console.log('escaping does not stop   :', `<a href="${escapeHtml('javascript:alert(1)')}">`);

const internal = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]])
  internal.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]]) internal.addSubnet(net, bits, 'ipv6');
const naive = (raw) => !/localhost|127\.0\.0\.1/.test(raw);
const literalCheck = (raw) => {
  const host = new URL(raw).hostname.replace(/^\[|\]$/g, '');
  const kind = isIP(host);
  if (!kind) return 'resolve DNS first';
  return internal.check(host, kind === 4 ? 'ipv4' : 'ipv6') ? 'block' : 'allow';
};
console.log('\nSSRF URL'.padEnd(46), 'naive', 'parsed+ranges');
for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://127.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/',
  'http://169.254.169.254/latest/meta-data/', 'http://evil.example/', 'https://93.184.215.14/'])
  console.log(u.padEnd(44), naive(u) ? 'allow' : 'block', literalCheck(u));

const csrfOk = ({ method, origin, site }) =>
  ['GET', 'HEAD'].includes(method) || (site ? site === 'same-origin' : origin === 'https://app.example.test');
console.log('\nCSRF cross-site POST allowed:', csrfOk({ method: 'POST', site: 'cross-site', origin: 'https://evil.example' }));
console.log('CSRF same-origin POST allowed:', csrfOk({ method: 'POST', site: 'same-origin' }));
console.log('CSRF no headers at all allowed:', csrfOk({ method: 'POST' }));
```

Output:

```
SQL concatenated   ["ana","bruno"]
SQL parameterized  []
ORDER BY from input id
XSS escaped for HTML text: &lt;img src=x onerror=alert(1)&gt;
escaping does not stop   : <a href="javascript:alert(1)">

SSRF URL                                      naive parsed+ranges
http://127.0.0.1/                            block block
http://2130706433/                           allow block
http://127.1/                                allow block
http://[::1]/                                allow block
http://[::ffff:127.0.0.1]/                   block block
http://169.254.169.254/latest/meta-data/     allow block
http://evil.example/                         allow resolve DNS first
https://93.184.215.14/                       allow allow

CSRF cross-site POST allowed: false
CSRF same-origin POST allowed: true
CSRF no headers at all allowed: false
```

Read it:

- Concatenation returned **both clinics' patients**: the `OR` escaped the tenant filter. The parameter was just a strange name.
- HTML escaping did nothing for `javascript:` in a link.
- A string blocklist allowed decimal and short forms of loopback, IPv6 loopback and the metadata address.
- The better check is still **incomplete**: it returns "resolve DNS first" for names, its range list is not exhaustive, and it does not pin the connection. Do not copy it as an SSRF defense; use an egress proxy or a maintained library plus network rules.
- The CSRF function rejects requests with neither header. That is a choice: non-browser clients need another path.

### In NestJS (not run)

A validation pipe with `whitelist: true` and `forbidNonWhitelisted: true` rejects unexpected properties (useful against mass assignment), and `helmet` sets security headers. Neither replaces the defenses above.

## 5. Failure scenario: the webhook tester

A "test my webhook" button fetches any URL and shows the response. A user enters the cloud metadata address, reads temporary credentials, and uses them against storage.

```mermaid
sequenceDiagram
  participant U as Attacker
  participant A as API
  participant M as Metadata service
  participant S as Object storage
  U->>A: test webhook = http://169.254.169.254/...
  A->>M: GET (from inside)
  M-->>A: temporary credentials
  A-->>U: response body shown
  U->>S: read backups with them
```

Broken: URL validation, egress control, response handling and an over-broad instance role. Any one would have reduced the damage.

## 6. Production considerations

- Test the attacks in CI: an injection string and a wrong-tenant call per route.
- Rotate any secret a compromised build could read; assume it was read.
- Log blocked outbound requests; they are a detection signal.
- A web application firewall buys time. It does not fix code.
- Keep a way to disable a dependency-backed feature quickly.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Strict CSP | limits XSS impact | work with third-party scripts |
| `SameSite=Strict` | stronger CSRF defense | users arriving from links appear signed out |
| Egress allowlist | contains SSRF and exfiltration | maintenance, breaks arbitrary webhooks |
| Update cooldown | avoids some fresh malicious releases | slower fixes |

## 8. Common mistakes

1. Sanitizing input once and trusting it everywhere.
2. Believing the ORM makes injection impossible.
3. Treating CORS as protection against CSRF.
4. Blocklisting URL strings.
5. Running CI with production credentials.
6. Adding a package for ten lines of code.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For five inputs in a booking form, name where each is later used and the matching defense.

**Level 2.** Run the lab. Add a `LIKE` search; what do `%` and `_` do in a parameterized value?

**Level 3.** Extend the SSRF check with DNS resolution and a pinned connection. List the cases you still miss.

**Level 4.** Write a supply-chain policy for your repository: install, update, CI permissions, publishing, inventory and the first hour after a compromised dependency is announced.

## 10. System design questions

1. Design outbound webhooks to arbitrary customer URLs safely.
2. Users upload HTML email templates. How do you render previews?
3. How would you know a dependency is sending data out?

## 11. Interview preparation

- "How do you prevent SQL injection?" Parameters, identifier allowlists, least privilege.
- "XSS versus CSRF?" Running script in your origin, versus forging a request from elsewhere.
- "Why is SSRF serious in the cloud?" Network position and metadata credentials.

## 12. Key takeaways

- Keep data and code apart, per context.
- Never let ambient authority alone approve a state change.
- Validating a URL is not enough; control the network.
- Treat dependencies and CI as part of your attack surface.

## References

- [OWASP SQL injection prevention](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
- [OWASP XSS prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [OWASP CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [npm 12 release coverage (InfoQ)](https://www.infoq.com/news/2026/08/npm-12-released/)
- [SLSA](https://slsa.dev/)

**Source types:** OWASP guidance is community practice; npm behavior is version-specific and taken from press coverage; SLSA is an industry framework; the lab was run, the NestJS notes were not.

**Next:** Lesson 72 — TLS, encryption, keys, secrets, Zero Trust, audit and privacy.
