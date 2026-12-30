---
layout: default
title: "Lesson 12 — HTTP/1.1, HTTP/2, HTTP/3, TLS and certificates"
---
# Lesson 12 — HTTP/1.1, HTTP/2, HTTP/3, TLS and certificates

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 11](11_networking_ip_dns_tcp_udp.md)

**Phase:** 1 — Machine and network foundations · **Prerequisites:** Lesson 11 · **Study time:** 3–4 hours

---

## 0. Retrieval warm-up

1. Which round trips does a cold HTTPS request pay before your server does any work?
<details markdown="1"><summary>Answer</summary>DNS (if not cached), the TCP handshake, then the TLS handshake. The request itself costs one more (Lesson 11).</details>

{:start="2"}
2. What does a TCP acknowledgement prove?
<details markdown="1"><summary>Answer</summary>That the peer's kernel received the bytes, not that the application processed them.</details>

{:start="3"}
3. What is head-of-line blocking in TCP?
<details markdown="1"><summary>Answer</summary>A lost segment holds back all later bytes until it is retransmitted, because delivery is ordered.</details>

## Learning objectives

By the end you can:

- Separate HTTP **semantics** (stable) from HTTP **wire formats** (versions).
- Explain what HTTP/2 and HTTP/3 each fix, and what they leave unfixed.
- Follow a TLS 1.3 handshake and a certificate chain.
- Choose where to terminate TLS and which protocol to use on each hop.
- Plan certificate renewal so expiry never becomes an outage.

## 1. Context

You already write HTTP every day. The architect's questions are different: how many connections, where is it decrypted, what can a proxy cache or retry, what happens when a certificate expires at 3 a.m.

## 2. Intuition

- **HTTP semantics** is the language of the letter: method, target, headers, status.
- **HTTP/1.1** sends one letter at a time down each pipe.
- **HTTP/2** cuts many letters into labelled pieces and interleaves them in one pipe.
- **HTTP/3** gives each letter its own lane, so a lost piece delays only its own letter.
- **TLS** is a sealed, tamper-evident envelope. The **certificate** is the ID card showing you are sealing it with the right party.

## 3. HTTP semantics (all versions)

RFC 9110 defines the meaning, independent of version.

| Method | Safe (no intended change) | Idempotent (repeat has the same intended effect) |
|---|---|---|
| GET, HEAD, OPTIONS | Yes | Yes |
| PUT, DELETE | No | Yes |
| POST, PATCH | No | Not by definition |

These are contracts your code must honor. Proxies, clients and libraries may retry idempotent requests automatically, so a `GET` that changes data is a bug waiting for a retry.

**Status codes that drive architecture:** `401` not authenticated, `403` not allowed, `409` conflict, `429` too many requests, `502` bad response from upstream, `503` unavailable (may carry `Retry-After`), `504` upstream timed out. A `504` says nothing about whether the upstream finished the work.

**Caching and validation:** `Cache-Control` says who may store a response and for how long; `ETag` with `If-None-Match` allows a `304 Not Modified`. For personal data such as appointments, start from `Cache-Control: private, no-store` and relax deliberately.

## 4. Technical foundations: the three versions

```mermaid
flowchart TB
  subgraph H1["HTTP/1.1"]
    A1["connection 1: request A, then B"]
    A2["connection 2: request C, then D"]
  end
  subgraph H2["HTTP/2"]
    B1["one TCP connection: streams A B C D interleaved"]
  end
  subgraph H3["HTTP/3"]
    C1["one QUIC connection over UDP: independent streams A B C D"]
  end
```

### 4.1 HTTP/1.1

A text format with persistent connections by default. Each connection carries one outstanding exchange at a time in practice (pipelining exists but is rarely used). Browsers therefore open several connections per origin, commonly six.

Message length is given by `Content-Length` or chunked encoding. When two components disagree about where a message ends, an attacker can smuggle a second request inside the first (**request smuggling**). Keep proxies and servers patched and reject ambiguous messages.

### 4.2 HTTP/2 (RFC 9113)

- Binary frames, many concurrent **streams** on one connection.
- **HPACK** header compression.
- Per-stream and per-connection flow control.
- A limit on concurrent streams, set by each peer.
- `GOAWAY` to drain a connection gracefully.

Application-level queueing per connection disappears, but **TCP** head-of-line blocking remains: one lost segment stalls every stream. Server push is part of the specification but major browsers have dropped support, so do not design around it.

### 4.3 HTTP/3 (RFC 9114) over QUIC (RFC 9000)

- Runs on UDP. Reliability and congestion control are implemented by QUIC.
- Loss on one stream does not block delivery on others.
- TLS 1.3 is built in: transport and encryption setup share one round trip on a new connection.
- A connection ID lets a connection survive a change of client address (Wi-Fi to mobile).
- Clients learn it is available through the `Alt-Svc` header or an `HTTPS` DNS record.

Some networks block or throttle UDP, so clients need a TCP fallback and you need to serve both. It also uses more CPU in many stacks, and your tooling may see less.

**Node.js status:** `node:http` and `node:http2` are established. The built-in `node:quic` module is marked early development and needs `--experimental-quic`, so for production HTTP/3 today, terminate it at a CDN, load balancer or reverse proxy. Whether your outbound client uses HTTP/2 depends on the library and its version; check instead of assuming.

### 4.4 Comparison

| | HTTP/1.1 | HTTP/2 | HTTP/3 |
|---|---|---|---|
| Transport | TCP | TCP | QUIC (UDP) |
| Concurrency per connection | 1 | Many streams | Many streams |
| TCP head-of-line blocking | Per connection | Across all streams | Not present between streams |
| New connection, before the request (TLS 1.3) | 2 RTT | 2 RTT | 1 RTT |
| Debuggability | Easiest | Needs tools | Hardest |

## 5. TLS 1.3 (RFC 8446)

TLS gives **confidentiality**, **integrity** and **server authentication**. It does not say the caller is authorized, and it protects data only between the two TLS endpoints.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: ClientHello: versions, key share, SNI, ALPN
  S-->>C: ServerHello: key share
  S-->>C: encrypted: certificate chain, signature, Finished
  C->>C: verify chain, name, dates
  C->>S: Finished + HTTP request
  S-->>C: HTTP response
```

- **Key share:** both sides derive a shared secret without sending it. Fresh ephemeral keys give **forward secrecy**: stealing the server's key later does not decrypt old recorded sessions.
- **SNI** tells the server which host name is wanted, so one address can serve many certificates.
- **ALPN** negotiates the application protocol (`h2`, `http/1.1`).
- **Resumption** lets a returning client skip certificate exchange. **0-RTT** sends data immediately but that data **can be replayed**. Allow it only for requests that are safe to repeat; RFC 8470 defines `425 Too Early` for refusing it.

### 5.1 Certificates and the chain of trust

```mermaid
flowchart TD
  R["Root CA: in the client's trust store"] -->|signs| I["Intermediate CA: sent by server"]
  I -->|signs| L["Leaf: api.example.com, short lifetime, sent by server"]
```

The client checks that the signatures lead to a trusted root, the requested name appears in the **Subject Alternative Name**, the dates are valid, and the usage fits. The server must send the intermediates; some clients compensate for a missing one and others fail, which produces "works in my browser, fails in Node".

**Lifetimes are shrinking** (current as of December 2026, verify before planning):

| Issued from | Maximum public certificate validity (CA/Browser Forum ballot SC-081) |
|---|---|
| 15 March 2026 | 200 days |
| 15 March 2027 | 100 days |
| 15 March 2029 | 47 days |

Let's Encrypt has announced that its default moves from 90 to 64 days on 10 February 2027 and to 45 days on 16 February 2028. The consequence is architectural: **manual renewal is no longer a viable process**. Use ACME automation or a managed certificate, renew at about two thirds of the lifetime (or follow the CA's renewal information, ARI), reload without dropping connections, and alert on the certificate actually being served.

**Revocation** is imperfect: clients vary in whether and how they check. Short lifetimes limit the damage of a leaked key.

**Mutual TLS (mTLS):** the client also presents a certificate. Useful for service-to-service identity; it brings issuance, rotation and revocation for every client, which a service mesh can automate at the cost of another system to run.

## 6. Where to terminate TLS

```mermaid
flowchart LR
  B["Browser"] -->|"HTTP/3 or HTTP/2 + TLS"| E["CDN / edge"]
  E -->|"HTTP/2 or 1.1 + TLS"| LB["Load balancer"]
  LB -->|"HTTP + TLS"| API["NestJS instances"]
  API -->|"PostgreSQL over TLS, verify-full"| DB[("PostgreSQL")]
  API -->|"HTTPS"| SMS["SMS provider"]
```

- **Responsibilities:** the edge handles distant handshakes and caching; the balancer spreads load; instances enforce authorization.
- **Why terminate early:** short round trips to the user and central certificate management.
- **Failure points:** expired certificate at any hop, plaintext behind the terminator, a trusted `X-Forwarded-For` header that any client can forge, protocol mismatch between hops.
- **Each hop is its own connection** with its own protocol, timeout and trust decision.

**A balancing trap:** HTTP/2 puts many requests on one long connection. A connection-level (L4) balancer pins all of them to one backend. Use request-level (L7) balancing, client-side balancing, or bounded connection age.

**Database:** in libpq, `sslmode=require` encrypts but does not verify the server's host name; `verify-full` checks both chain and name. Check how your driver and provider map these settings.

## 7. Quantitative example

**Assumptions:** 100 ms RTT, warm DNS, 12 independent API calls on page load, each 100 ms of server time, small responses.

| Setup | Rough page data time |
|---|---|
| HTTP/1.1, 1 warm connection | 12 × (100 + 100) = 2,400 ms |
| HTTP/1.1, 6 warm connections | 2 × 200 = 400 ms |
| HTTP/2, 1 warm connection | 200 ms |

The bigger architectural fix may be one aggregated endpoint, or fewer dependent calls: multiplexing does not help when call B needs the result of call A.

## 8. Implementation examples

### 8.1 See multiplexing

Save as `versions.mjs`; each response takes 100 ms. Plain text on loopback, so no network RTT or TLS.

```js
import http from 'node:http';
import http2 from 'node:http2';

const N = 12, DELAY = 100;
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', r));
const timed = async (label, connections, run) => {
  const started = performance.now();
  await Promise.all(Array.from({ length: N }, run));
  console.log(label, `connections=${connections()}`, `${Math.round(performance.now() - started)} ms`);
};

async function h1(maxSockets) {
  let conns = 0;
  const server = http.createServer((_req, res) => setTimeout(() => res.end('ok'), DELAY));
  server.on('connection', () => conns++);
  await listen(server);
  const agent = new http.Agent({ keepAlive: true, maxSockets });
  await timed(`HTTP/1.1 maxSockets=${maxSockets}`, () => conns, () => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, agent },
      (res) => res.resume().on('end', resolve)).on('error', reject);
  }));
  agent.destroy();
  server.close();
}

async function h2() {
  let conns = 0;
  const server = http2.createServer();
  server.on('connection', () => conns++);
  server.on('stream', (stream) => setTimeout(() => {
    stream.respond({ ':status': 200 });
    stream.end('ok');
  }, DELAY));
  await listen(server);
  const session = http2.connect(`http://127.0.0.1:${server.address().port}`);
  await timed('HTTP/2', () => conns, () => new Promise((resolve, reject) => {
    session.request({ ':path': '/' }).resume().on('end', resolve).on('error', reject);
  }));
  session.close();
  server.close();
}

await h1(1);
await h1(6);
await h2();
```

Measured on one Linux sandbox, Node 22:

| Setup | Connections | Time |
|---|---|---|
| HTTP/1.1, `maxSockets: 1` | 1 | 1,235 ms |
| HTTP/1.1, `maxSockets: 6` | 6 | 206 ms |
| HTTP/2 | 1 | 112 ms |

### 8.2 See certificate verification

Create a throwaway CA and a certificate for `localhost` (lab use only):

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 \
  -keyout ca.key -out ca.crt -subj "/CN=Lesson CA"
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout server.key -out server.csr -subj "/CN=localhost"
printf 'subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n' > ext.cnf
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 1 \
  -out server.crt -extfile ext.cnf
```

Connecting with Node 22 to a server using that certificate gave:

| Client setup | Result |
|---|---|
| Does not trust the CA | `UNABLE_TO_VERIFY_LEAF_SIGNATURE` |
| `ca` set to `ca.crt` | OK, `TLSv1.3`, ALPN `h2` |
| Asks for `api.example.com` | `ERR_TLS_CERT_ALTNAME_INVALID` |

The correct fix for a private CA is to **add that CA** (`ca` option or `NODE_EXTRA_CA_CERTS`). Setting `rejectUnauthorized: false` or `NODE_TLS_REJECT_UNAUTHORIZED=0` removes authentication, so anyone on the path can impersonate the server.

### 8.3 Monitor what is actually served

```ts
import tls from 'node:tls';

export function daysUntilExpiry(host: string, port = 443): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host }, () => {
      const validTo = new Date(socket.getPeerCertificate().valid_to).getTime();
      socket.end();
      resolve((validTo - Date.now()) / 86_400_000);
    });
    socket.setTimeout(5_000, () => socket.destroy(new Error('TLS check timed out')));
    socket.on('error', reject); // an already expired or invalid certificate lands here
  });
}
```

Alert relative to lifetime, for example when less than one quarter remains, and treat an error as an alert too. Fixed "30 days left" rules break when certificates live 45 days.

## 9. Trade-offs

| Decision | Gains | Pays |
|---|---|---|
| HTTP/2 to the user | One connection, concurrency | Shared fate on packet loss, L4 balancing skew |
| HTTP/3 to the user | Faster setup, better on lossy mobile networks | UDP fallback, CPU, newer tooling |
| HTTP/1.1 internally | Simple, easy to debug, balances naturally | More connections |
| Terminate TLS at the edge | Central certificates, caching, short handshakes | The edge sees plaintext; inner hops need their own protection |
| Managed certificates | Automatic renewal | Provider constraints and dependency |
| mTLS | Strong service identity | Certificate lifecycle for every client |
| 0-RTT | Saves a round trip | Replay risk |

**Recommendation for the clinic system (a judgment, not a rule):** managed certificates at the edge, HTTP/2 and HTTP/3 offered there, TLS on inner hops, HTTP/1.1 keep-alive between balancer and NestJS until measurements show a need for more.

## 10. Failure scenarios

**A. Certificate expired.** Everything fails at once, while health checks over plain HTTP stay green. *Prevent:* automated renewal, external expiry checks on every public and internal endpoint, a rehearsed manual issue path.

**B. Renewed but not reloaded.** The file on disk is new; the process still serves the old one. *Prevent:* check the served certificate, not the file.

**C. Works in browsers, fails in the worker.** Missing intermediate. *Diagnose:* `openssl s_client -connect host:443 -servername host -showcerts`.

**D. One instance is hot after adopting gRPC or HTTP/2.** Long-lived connections behind an L4 balancer. *Fix:* L7 balancing or bounded connection age.

**E. Duplicate bookings from replay or retry.** A `POST` sent as early data, or retried by a proxy after a timeout. *Prevent:* no 0-RTT for unsafe methods, and idempotency keys (Lesson 21).

**F. Client trusts a pinned certificate that rotated.** Old mobile apps stop working. *Avoid* pinning leaf certificates; if you must pin, include backup keys and an update path.

## 11. Production considerations

- Disable TLS 1.0 and 1.1 (deprecated by RFC 8996); prefer 1.3 and keep 1.2 if clients require it.
- Send `Strict-Transport-Security` once you are sure every subdomain in scope supports HTTPS; browsers remember it.
- Protect private keys: managed stores, restricted access, never in images or repositories.
- Record protocol version, status, upstream time and total time in access logs.
- Set explicit limits on header size, body size and concurrent streams. HTTP/2 implementations have had denial-of-service flaws involving rapid stream resets; patch promptly.

## 12. Common mistakes

1. Disabling verification to "fix" a certificate error.
2. State-changing `GET` endpoints.
3. Assuming HTTPS at the edge means encrypted end to end.
4. Trusting forwarding headers from arbitrary clients.
5. Expecting HTTP/2 to fix a sequential chain of calls.
6. Renewing certificates by calendar reminder.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify `POST /appointments`, `PUT /appointments/:id`, `GET /slots` and `POST /appointments/:id/cancel` as safe, idempotent or neither. Which would you redesign?
2. Draw the certificate chain of a site you use, from your browser's certificate viewer.

**Level 2**
3. Run `versions.mjs` with `N = 100`. Predict each time first, then explain the differences.
4. Build the lab CA, serve HTTPS from Node, and make a client succeed without disabling verification.

**Level 3**
5. After a deploy, 1 in 20 requests returns `502` under light traffic. List hypotheses involving connection reuse between balancer and app, and the evidence for each.
6. An internal call fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` in production only. Give your diagnostic steps.

**Level 4**
7. Write an ADR for TLS termination and certificate management across the clinic system, including 2,000 clinics that want custom domains. Address issuance limits, renewal, key storage and what happens when a clinic's DNS changes.

## 14. System design questions

1. How would you serve 20,000 customer domains over HTTPS?
2. A mobile-heavy product in regions with lossy networks: would you adopt HTTP/3? What would you measure first?
3. A regulator requires encryption on every hop. What changes, and what does it cost to operate?

## 15. Interview preparation

**"What does HTTP/2 solve?"** A strong answer: request concurrency on one connection and header compression; TCP loss still stalls all streams, which is HTTP/3's motivation.

**"How does TLS work?"** Key agreement, server authentication by certificate chain and signature, then symmetric encryption. Mention forward secrecy and name verification.

**"Is PUT idempotent?"** By contract yes. Whether your implementation is depends on side effects such as sending an email on every call.

## 16. Key takeaways

- Semantics are stable; versions change how bytes travel.
- HTTP/2 removes HTTP-level blocking; HTTP/3 also removes TCP's between streams.
- TLS authenticates the endpoint, not the user, and only per hop.
- Certificate renewal must be automated and verified from outside.
- Protocol choice affects load balancing and retries, not only speed.

## References

- RFC 9110 (semantics), RFC 9111 (caching), RFC 9112 (HTTP/1.1): https://www.rfc-editor.org/rfc/rfc9110
- RFC 9113 (HTTP/2): https://www.rfc-editor.org/rfc/rfc9113
- RFC 9114 (HTTP/3), RFC 9000 (QUIC): https://www.rfc-editor.org/rfc/rfc9114 and https://www.rfc-editor.org/rfc/rfc9000
- RFC 8446 (TLS 1.3), RFC 8470 (early data), RFC 8996 (old versions): https://www.rfc-editor.org/rfc/rfc8446
- Node.js QUIC documentation (in the source repository): https://github.com/nodejs/node/blob/main/doc/api/quic.md
- CA certificate lifetime timeline (DigiCert summary of SC-081): https://www.digicert.com/faq/tls-ssl-certificate-validity
- Let's Encrypt, 64-day certificates: https://letsencrypt.org/2026/10/07/64-day-certs.html
- PostgreSQL libpq SSL support: https://www.postgresql.org/docs/current/libpq-ssl.html

**Source types:** RFCs define protocols. Certificate lifetimes are industry policy and CA schedules that can change. Browser connection limits and dropped server push are vendor behavior. Node's QUIC status is version-specific. Section 7 is an estimate from assumptions; section 8 results are measurements from one sandbox. Recommendations are labelled as judgment.

**Next:** Lesson 13 — Long polling, SSE, WebSockets, gRPC and REST transport.
