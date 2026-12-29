---
layout: default
title: "Lesson 11 — TCP/IP, addressing, NAT, DNS, TCP and UDP"
---
# Lesson 11 — TCP/IP, addressing, NAT, DNS, TCP and UDP

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 10](10_latency_throughput_backpressure.md)

**Phase:** 1 — Machine and network foundations · **Prerequisites:** Lesson 8 · **Study time:** 3–4 hours

---

## 0. Retrieval warm-up

Answer from memory before opening.

1. A service handles 200 requests/s with a mean latency of 250 ms. How many requests are in flight?
<details markdown="1"><summary>Answer</summary>Little's Law: 200 × 0.25 = 50.</details>

{:start="2"}
2. Why does a small wait queue beat an unbounded one under overload?
<details markdown="1"><summary>Answer</summary>An unbounded queue lets waiting time grow past the caller's deadline, so work is spent on answers nobody will read (Lesson 10).</details>

{:start="3"}
3. Which Node.js work runs on the libuv thread pool?
<details markdown="1"><summary>Answer</summary>Most file system calls, `dns.lookup`, and some crypto and compression functions (Lesson 7). Network socket I/O does not.</details>

## Learning objectives

By the end you can:

- Follow one request from a host name to bytes arriving, and name what can fail at each step.
- Read an IP address range in CIDR notation and explain why private hosts need NAT.
- Explain what TCP guarantees, what it does not, and when UDP is the better base.
- Estimate the latency of a cold and a warm connection.
- Diagnose DNS staleness, port exhaustion and silently expired idle connections.

## 1. Context: why an architect needs this

Your booking API's p95 target is 300 ms. A user far from your region, or a worker calling an SMS provider, can spend most of that budget before your code runs. Failures here also look like application bugs: random `ECONNRESET`, a failover that "did not happen", a worker that cannot open sockets while CPU sits idle.

## 2. Intuition: a postal system with a phone call on top

- **IP** is the postal service. It moves individual envelopes toward an address. Envelopes can be lost, duplicated or reordered.
- **DNS** is the directory that turns a name into an address.
- **Ports** are apartment numbers: the address finds the machine, the port finds the program.
- **UDP** is dropping a postcard in the box.
- **TCP** is a phone call built out of those envelopes: set it up, number every byte, resend what goes missing, slow down when the line is congested.

## 3. Technical foundations

### 3.1 The layers

| Layer | Unit | Job | Examples |
|---|---|---|---|
| Application | message | Meaning of the data | HTTP, DNS, PostgreSQL protocol |
| Transport | segment (TCP), datagram (UDP) | Process to process delivery | TCP, UDP |
| Internet | packet | Host to host across networks | IPv4, IPv6, ICMP |
| Link | frame | One hop on a local network | Ethernet, Wi-Fi |

Each layer wraps the one above. A typical Ethernet **MTU** (largest packet on a link) is 1500 bytes. Subtract 20 bytes of IPv4 header and 20 of TCP header, and the **MSS** (payload per segment) is 1460 bytes, less if TCP options or tunnels add headers.

### 3.2 Addresses, CIDR and routing

An IPv4 address has 32 bits; IPv6 has 128. **CIDR** notation `10.0.1.0/24` means the first 24 bits identify the network, leaving 8 bits: 256 addresses. A `/16` has 65,536. Cloud providers reserve some per subnet (AWS reserves 5, so a `/24` gives 251 usable).

Private IPv4 ranges (RFC 1918) are not routed on the public Internet:

- `10.0.0.0/8`
- `172.16.0.0/12`
- `192.168.0.0/16`

A router forwards each packet using the **longest matching prefix** in its routing table. Plan address ranges early: two networks with overlapping ranges cannot be peered without translation, and renumbering later is a hard-to-reverse change (Lesson 2).

### 3.3 NAT

**Network Address Translation** lets many private hosts share a public address. The NAT device rewrites the source address and port on the way out and keeps a table so replies can be rewritten back.

```mermaid
flowchart LR
  subgraph VPC["Private network 10.0.0.0/16"]
    API["API 10.0.1.10"]
    W["Worker 10.0.2.20"]
    DB[("PostgreSQL 10.0.3.30")]
  end
  NAT["NAT gateway: public IP + port table"]
  DNS["DNS resolver"]
  SMS["SMS provider 203.0.113.7:443"]
  API -->|private route, no NAT| DB
  W -->|1. resolve name| DNS
  W -->|2. outbound packet| NAT
  NAT -->|3. rewritten source| SMS
  SMS -->|4. reply to public IP| NAT
  NAT -->|5. translated back| W
```

- **Responsibilities:** the resolver answers names; the NAT keeps one mapping per flow; the database stays unreachable from outside.
- **Why:** it conserves public IPv4 addresses and blocks unsolicited inbound connections as a side effect. It is not a substitute for a firewall.
- **Failure points:** the mapping table (ports run out), the mapping lifetime (idle flows expire), the gateway or its zone (all egress stops), and the resolver (nothing new can connect).

A connection is identified by the **5-tuple**: protocol, source IP, source port, destination IP, destination port. Limits on ports apply per destination, not to the whole Internet at once.

### 3.4 DNS

```mermaid
sequenceDiagram
  participant App
  participant R as Recursive resolver
  participant Root as Root server
  participant TLD as .com server
  participant Auth as Authoritative server
  App->>R: A record for api.example.com?
  Note over R: Cache miss
  R->>Root: who serves .com?
  Root-->>R: TLD servers
  R->>TLD: who serves example.com?
  TLD-->>R: authoritative servers
  R->>Auth: A record for api.example.com?
  Auth-->>R: 203.0.113.10, TTL 60
  R-->>App: 203.0.113.10
  Note over R: Cached for up to the TTL
```

- **Records:** `A` (IPv4), `AAAA` (IPv6), `CNAME` (alias), `MX` (mail), `TXT` (verification and policy), `NS` (delegation), `SRV` (service and port).
- **TTL** says how long an answer may be cached. Low TTL means faster changes and more queries.
- **Negative answers are cached too** (RFC 2308). Querying a name before you create it can delay its appearance.
- **A `CNAME` cannot sit at a zone apex** (`example.com`) alongside the records required there; providers offer their own "alias" records, which are vendor features.

DNS-based failover is slow and approximate. The effective switch time is roughly detection time + TTL + client caching + the remaining life of already open connections. An open connection never re-resolves.

**In Node.js:** `dns.lookup` (used by default for outgoing connections) asks the operating system through `getaddrinfo` on the libuv thread pool. `dns.resolve4` queries DNS servers over the network and can return TTLs with `{ ttl: true }`. A slow resolver can therefore occupy pool threads and delay unrelated file or crypto work.

### 3.5 TCP

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: SYN
  S-->>C: SYN + ACK
  C->>S: ACK (data may follow at once)
  C->>S: request bytes
  S-->>C: ACK + response bytes
  C->>S: ACK
  C->>S: FIN
  S-->>C: ACK
  S->>C: FIN
  C-->>S: ACK
  Note over C: TIME_WAIT before the tuple is reused
```

**What TCP gives you:** an ordered, reliable **byte stream**, flow control (do not overrun the receiver) and congestion control (do not overrun the network).

**What it does not give you:**

- **No message boundaries.** Two writes may arrive as one read, or one write as many. You need framing: a length prefix, a delimiter, or a protocol such as HTTP.
- **No proof of processing.** An ACK means the peer's kernel received bytes, not that the application committed them. If the connection breaks after you send "create booking", the outcome is **unknown**. This is why idempotency exists (Lesson 21).
- **No prompt failure detection.** A dead peer that sends nothing can leave an idle connection looking healthy for a long time. Only timeouts and probes reveal it.

**States you will meet in `ss` output:**

| State | Meaning | Many of them suggests |
|---|---|---|
| `SYN-SENT` | Waiting for the server's answer | Destination filtered or overloaded |
| `ESTABLISHED` | Open | Normal, or a leak if ever growing |
| `TIME-WAIT` | This side closed first; waits so late packets cannot confuse a new connection | High connection churn |
| `CLOSE-WAIT` | Peer closed, your program has not | A bug: sockets not being closed |

**Congestion control and slow start.** The sender limits unacknowledged data to a **congestion window**. A new connection starts small (commonly 10 segments, RFC 6928) and roughly doubles each round trip until it sees loss or reaches a threshold. CUBIC is a widespread default; BBR is an alternative that models bandwidth and RTT. Which one runs is an operating system setting.

**Head-of-line blocking:** because delivery is ordered, one lost segment holds back everything after it until retransmission. Lesson 12 shows why this matters for HTTP/2 and HTTP/3.

### 3.6 UDP

UDP adds ports and a checksum to IP, and little else. Each datagram arrives whole or not at all, with no ordering, retransmission or congestion control.

Use it when late data is worthless (live voice and video), for small request and response exchanges (most DNS queries), or as a base for a protocol that implements its own reliability (**QUIC**, used by HTTP/3). "UDP is faster" is incomplete: you either accept loss or rebuild the parts of TCP you need, including congestion control.

## 4. Quantitative examples

**Assumptions** (not measurements): round-trip time (RTT) 100 ms between a distant user and your region, 50 ms for an uncached DNS lookup, TLS 1.3 full handshake of 1 RTT, server processing ignored.

| Step | Cold connection | Warm connection |
|---|---|---|
| DNS | 50 ms | 0 |
| TCP handshake | 100 ms | 0 |
| TLS 1.3 handshake | 100 ms | 0 |
| Request and small response | 100 ms | 100 ms |
| **Total** | **350 ms** | **100 ms** |

The cold path already exceeds a 300 ms target with zero server work. TLS detail is in Lesson 12.

**A 100 KB response on a new connection.** 100,000 / 1460 ≈ 69 segments. With an initial window of 10 and doubling: 10 + 20 + 40 = 70, so **3 round trips** instead of 1. Total: 50 + 100 + 100 + 300 = 550 ms. A 14 KB response fits in the first window.

**Bandwidth-delay product.** To fill a 100 Mb/s path with 100 ms RTT you need 100 Mb/s × 0.1 s = 10 Mbit = 1.25 MB in flight. With only a 65,535-byte window, the ceiling is about 5.2 Mb/s however fast the link is. Modern stacks use window scaling to avoid this.

**Port exhaustion.** Linux's usual ephemeral range is 32768–60999: 28,232 ports. If a client opens a new connection per call and closes first, each port sits in `TIME-WAIT` for 60 s: 28,232 / 60 ≈ **470 new connections per second** to one destination from one source address, as a conservative bound (kernel reuse settings can raise it). A reminder campaign sending 580 SMS/s (assumed) without keep-alive would exceed it. With reuse and 200 ms per call, Little's Law gives 580 × 0.2 = **116 connections** in use.

## 5. Implementation examples

### 5.1 See it: connection churn

Save as `reuse.mjs` and run on Linux with `node reuse.mjs`.

```js
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';

const timeWait = (port) => ['/proc/net/tcp', '/proc/net/tcp6'].filter(existsSync)
  .flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').slice(1))
  .map((l) => l.trim().split(/\s+/))
  .filter(([, local, remote, state]) =>
    state === '06' && [local, remote].some((a) => parseInt(a.split(':')[1], 16) === port))
  .length;

async function run(keepAlive) {
  let accepted = 0;
  const server = http.createServer((_q, res) => res.end('ok'));
  server.on('connection', () => accepted++);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const agent = new http.Agent({ keepAlive });
  const started = performance.now();
  for (let i = 0; i < 500; i++) {
    await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, agent }, (res) => res.resume().on('end', resolve))
        .on('error', reject);
    });
  }
  const ms = Math.round(performance.now() - started);
  await new Promise((r) => setTimeout(r, 200));
  console.log({ keepAlive, accepted, timeWait: timeWait(port), ms });
  agent.destroy();
  server.close();
}
await run(false);
await run(true);
```

Measured on one Linux sandbox with Node 22, over loopback:

| keepAlive | TCP connections | `TIME-WAIT` sockets | Time for 500 requests |
|---|---|---|---|
| false | 500 | 500 | 147 ms |
| true | 1 | 0 | 52 ms |

Loopback has almost no RTT and no TLS here, so a real network widens the gap considerably.

### 5.2 See it: TCP is a stream, UDP is datagrams

On the same machine, 1,000 TCP writes of 100 bytes arrived in **2** `data` events totalling 100,000 bytes. Three UDP datagrams of 10, 20 and 30 bytes arrived as three messages of those sizes. The number of TCP events varies between runs; never depend on it.

### 5.3 An outbound client that respects the network

```ts
import https from 'node:https';

// Sized from Little's Law: 580/s × 0.2 s ≈ 116, plus headroom.
export const smsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 150,
  maxFreeSockets: 20,
  timeout: 30_000, // socket inactivity
});

export function postSms(url: URL, body: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        agent: smsAgent,
        signal: AbortSignal.timeout(3_000), // whole-call deadline, includes waiting for a socket
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        },
      },
      (res) => {
        res.resume();
        res.on('error', reject);
        res.on('end', () => resolve(res.statusCode ?? 0));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
```

In NestJS, create the agent once in a provider and inject it; an agent per request defeats pooling. `maxSockets` is also a bulkhead: it caps how hard you can hit the provider. A timeout on a `POST` does **not** tell you the message was not sent.

### 5.4 Errors worth telling apart

| Error | Typical meaning | First check |
|---|---|---|
| `ENOTFOUND` | Name did not resolve | Spelling, records, resolver, negative cache |
| `EAI_AGAIN` | Temporary resolver failure | Resolver health and load |
| `ECONNREFUSED` | Host answered: nothing listening (or a firewall rejecting) | Process, port, bind address |
| `ETIMEDOUT` | No answer | Routing, security rules dropping packets, dead host |
| `ECONNRESET` | Connection torn down abruptly | Idle expiry, peer crash or restart, proxy |
| `EADDRNOTAVAIL` | No local address or port available | Connection churn |

### 5.5 Containers

```yaml
services:
  api:
    build: .
    environment:
      DATABASE_URL: postgres://app:${DB_PASSWORD}@db:5432/clinic
    ports:
      - "3000:3000"
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: clinic
```

Inside `api`, `localhost` is the `api` container; the database is `db`, resolved by Docker's embedded DNS. `db` publishes no port, so other Compose services can reach it but clients outside Docker cannot connect through a published port. A server bound to `127.0.0.1` inside a container is not reachable through `ports`; bind to `0.0.0.0`.

## 6. Trade-offs

| Decision | Gains | Pays |
|---|---|---|
| Connection reuse | No repeated handshakes, warm window, few ports | Stale sockets, uneven load across new instances, late DNS changes |
| Short connections | Fresh DNS and balancing each time | Latency, CPU, port churn |
| Low DNS TTL | Faster redirection | More queries, more dependence on the resolver |
| TCP | Reliability and ordering for free | Head-of-line blocking, handshake, state |
| UDP | Control over timing and loss | You build what you need yourself |
| NAT for egress | Private hosts, one stable public IP | Shared port table, idle expiry, cost, a component to keep available |

A bounded connection lifetime (for example, recycle after a few minutes) is a middle path: most requests reuse, and topology changes are still picked up. The number is a judgment to test, not a standard.

## 7. Failure scenarios

**A. The first request after a quiet period fails.** A pooled connection sat idle past a middlebox's timeout. AWS documents 350 s for NAT gateways, after which an attempt to resume receives a reset; other products use other values and some drop silently. *Mitigate:* make the client close idle sockets sooner than the shortest timeout on the path, or send TCP keepalives below it; retry only idempotent operations.

**B. Database failover, application keeps failing.** DNS now points to the new primary, but pooled connections still target the old address. *Mitigate:* discard connections on errors, bound connection lifetime, enable keepalives, and rehearse the failover.

**C. Egress stops at peak.** New connections to one provider fail while CPU is low: ports at the host or NAT are exhausted. AWS documents 55,000 simultaneous connections per destination per NAT gateway IP address. *Mitigate:* reuse connections, watch allocation-error metrics, add addresses.

**D. Resolver slowdown freezes unrelated work.** `dns.lookup` calls fill the 4 default pool threads; file reads and password hashing queue behind them. *Mitigate:* reuse connections so lookups are rare, watch lookup time, consider a local cache.

**E. Large requests hang, small ones work.** A tunnel lowers the usable MTU and the ICMP messages that would report it are blocked. *Mitigate:* allow the required ICMP, or clamp the MSS at the tunnel.

## 8. Production considerations

- **Measure the phases separately:** DNS, connect, TLS, time to first byte, transfer. `curl -w` exposes `time_namelookup`, `time_connect`, `time_appconnect`, `time_starttransfer` and `time_total`. These are cumulative from the start, so subtract.
- **Watch:** connection states, new connections per second, retransmissions, resolver errors, NAT allocation errors.
- **Set a timeout on every network call.** Operating system defaults can be far longer than any user will wait; Linux's default SYN retries take about two minutes to give up. Lesson 14 covers timeout budgets and retries.
- **Stay out of kernel tuning until you have evidence.** Most port and latency problems are fixed by reuse.

## 9. Common mistakes

1. Treating one `data` event as one message.
2. Creating a new HTTP client or database connection per request.
3. Assuming a successful write means the other side processed it.
4. Assuming a DNS change takes effect for everyone after the TTL.
5. Calling `localhost` from one container to reach another.
6. Choosing overlapping CIDR ranges across environments that will later need to connect.
7. Retrying a timed-out non-idempotent call.

## 10. Practical exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall and reading**
1. How many addresses are in `10.20.0.0/22`? Does `10.20.4.1` belong to it?
2. List what happens, in order, when a browser first requests `https://api.example.com/appointments`.

**Level 2 — Apply**
3. With RTT 180 ms, DNS 40 ms and TLS 1.3, compute cold and warm latency for a 40 KB response (initial window 10, MSS 1460).
4. Run `reuse.mjs`. Then add `maxSockets: 5` and send the 500 requests concurrently. Record connections opened and explain the result.
5. Build a TCP server and client that exchange JSON messages with a 4-byte length prefix. Feed the parser one byte at a time and two messages in one chunk. Set a maximum frame size and say why.

**Level 3 — Diagnose**
6. A worker logs `ECONNRESET` on the first send each morning. Give two hypotheses, the evidence that would separate them, and a fix for each.
7. A server has thousands of `CLOSE-WAIT` sockets. Which side has the bug? Would raising a kernel limit fix it?

**Level 4 — Design**
8. Plan the network for the clinic booking system across two availability zones and three environments: CIDR ranges, subnets, what is public, how egress works, and what still works if one zone's NAT fails. State assumptions and write an ADR.

## 11. System design questions

1. The SMS provider only accepts traffic from fixed IP addresses. How do you meet that while running workers in several zones?
2. You must redirect users to a standby region within one minute. What can DNS do, what can it not do, and what else would you need?
3. When would you choose UDP or QUIC for a new product feature, and what would you have to operate?

## 12. Interview preparation

**"What happens when you type a URL and press Enter?"** Weak answers list protocols. Strong answers follow the order (caches, DNS, TCP or QUIC, TLS, HTTP, server, response, rendering), attach a cost in round trips to each step, and say where it can fail.

**"Is TCP reliable?"** It delivers bytes in order or reports failure eventually. It cannot tell you whether the application acted, so exactly-once effects need application design.

**"How would you debug intermittent connection resets?"** Correlate with idle time, deploys and peak load; compare client and server logs; identify every hop with its own timeout; capture packets if needed; only then change settings.

Follow-ups to expect: the difference between `ECONNREFUSED` and `ETIMEDOUT`; why `TIME-WAIT` exists; why DNS load balancing is uneven.

## 13. Key takeaways

- Every new connection costs round trips before any useful work; reuse is usually the largest win.
- TCP is an ordered byte stream, not a message queue and not a receipt.
- A broken connection leaves the outcome unknown.
- DNS changes are gradual; open connections ignore them.
- NAT and load balancers keep state with limits and lifetimes. Know them for your provider.
- Every network call needs a deadline.

## References

- RFC 9293, *Transmission Control Protocol*: https://www.rfc-editor.org/rfc/rfc9293
- RFC 768, *User Datagram Protocol*: https://www.rfc-editor.org/rfc/rfc768
- RFC 1034 and RFC 1035, DNS: https://www.rfc-editor.org/rfc/rfc1034 and https://www.rfc-editor.org/rfc/rfc1035
- RFC 2308, negative caching: https://www.rfc-editor.org/rfc/rfc2308
- RFC 1918, private addresses: https://www.rfc-editor.org/rfc/rfc1918
- RFC 6928, initial window: https://www.rfc-editor.org/rfc/rfc6928
- RFC 6298, retransmission timer: https://www.rfc-editor.org/rfc/rfc6298
- Node.js DNS documentation: https://nodejs.org/api/dns.html
- AWS, NAT gateway troubleshooting: https://repost.aws/knowledge-center/vpc-troubleshoot-nat-gateway-connection
- Ilya Grigorik, *High Performance Browser Networking*: https://hpbn.co

**Source types:** RFCs define protocol behavior (RFC 6928 is experimental). NAT limits, reserved subnet addresses and idle timeouts are vendor-specific and can change. Port ranges and retry defaults are Linux-specific. Latency figures in section 4 are estimates from stated assumptions; section 5 numbers are measurements from one sandbox. Pool sizes and connection lifetimes are recommendations to validate.

**Next:** Lesson 12 — HTTP/1.1, HTTP/2, HTTP/3, TLS and certificates.
