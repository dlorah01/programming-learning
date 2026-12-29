---
layout: default
title: "Lesson 3 — Back-of-the-Envelope Estimation"
---
# Lesson 3 — Back-of-the-Envelope Estimation

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 2](02_requirements_quality_attributes.md)

**Phase 0 · Prerequisites:** Lesson 1 (Lesson 2 helps) · **Study time:** about 3 hours, plus exercises

## 0. Retrieval warm-up

1. What are the six parts of a quality attribute scenario?
2. What five things make a measure precise?
3. A 99.9% SLO over 50 million requests allows how many failures?
4. Why can one availability target for a whole system be a mistake?
5. In the booking design, why did confirmations leave the request path?

<details markdown="1">
<summary>Check your answers</summary>

1. Source, stimulus, environment, artifact, response, response measure.
2. Indicator, threshold, population, window, measurement point.
3. 50,000.
4. Operations differ in how much failure and staleness they tolerate.
5. So provider slowness or outage does not fail bookings, while the intent is still recorded.
</details>

## 1. Learning objectives

1. Convert user behavior into average and peak load.
2. Estimate storage, bandwidth, concurrency, CPU, cache and queue capacity.
3. Use units and orders of magnitude without errors.
4. Separate assumptions from measurements, and find which assumption matters.
5. Turn a number into a design decision.

## 2. Context

An estimate answers questions such as: *Does this fit on one database? Is the network bill significant? Can the worker catch up after an outage?*

The goal is not precision. It is to learn whether you need 1, 10 or 1,000 of something. An estimate that changes no decision was not worth making.

## 3. Intuition: a chain of multiplications

```mermaid
flowchart LR
  U[Users] --> A[Actions per user] --> R[Requests per second]
  R --> C[Concurrency and CPU]
  R --> N[Bandwidth]
  A --> W[Writes] --> S[Storage growth]
  W --> Q[Queue load]
```

Work left to right. Keep every input visible so anyone can challenge it.

A simple routine:

1. State the question.
2. List assumptions, labeled.
3. Calculate with rounded numbers and units.
4. Check plausibility.
5. Say what the result means for the design.
6. Say what you would measure next.

## 4. Technical foundations

### 4.1 Powers and units

| Power of 2 | Exact | Roughly | Decimal unit |
|---|---|---|---|
| 2^10 | 1,024 | 1 thousand | KB |
| 2^20 | 1,048,576 | 1 million | MB |
| 2^30 | 1,073,741,824 | 1 billion | GB |
| 2^40 | ≈ 1.1 × 10^12 | 1 trillion | TB |

- 1 GB = 10^9 bytes; 1 GiB = 2^30 bytes, about 7.4% larger.
- **B is bytes, b is bits.** 1 byte = 8 bits. Networks are usually quoted in bits per second.
- A day is 86,400 s, roughly 10^5. A 30-day month is about 2.6 × 10^6 s.
- Shortcut: **1 million per day ≈ 12 per second.**

Using 10^5 instead of 86,400 understates a rate by about 14%. That is fine for a first pass, not for a bill.

Typical raw sizes before overhead: UUID 16 bytes (36 characters as text), bigint 8 bytes, timestamp 8 bytes, ASCII character 1 byte in UTF-8. Real rows also carry headers, padding and indexes, so measure a sample.

### 4.2 Latency orders of magnitude

Rough figures for intuition only. Hardware and networks vary; measure yours.

| Operation | Order of magnitude |
|---|---|
| Main memory access | 100 ns |
| Random SSD read | 100 µs |
| Round trip inside a data center | 0.5 ms |
| Round trip between nearby zones | 1 ms or so |
| Spinning disk seek | 10 ms |
| Intercontinental round trip | 100–200 ms |

Lesson: 50 sequential database calls at 1 ms each cost at least 50 ms. No faster CPU removes that waiting.

### 4.3 Traffic: users to requests

- **DAU / MAU:** daily and monthly active users. Define "active".
- `requests/day = DAU × actions per user × requests per action`
- `average RPS = requests/day / 86,400`
- `peak RPS = average × peak factor`

A peak factor depends on the product. Business software concentrated in office hours behaves differently from a global consumer app. Without data, state a range such as 3–10.

**Read/write ratio** = reads / writes. It suggests where caching and replicas might help, and where the write path needs care.

### 4.4 Storage

```text
logical  = records per day × bytes per record (with indexes) × retention days
physical = logical × number of copies / target disk fill
```

Add separately: backups, write-ahead logs, search indexes, analytics copies, logs and traces. Telemetry can outgrow business data.

### 4.5 Bandwidth

```text
bytes per second = requests per second × average response bytes
bits per second  = bytes per second × 8
monthly transfer = bytes per day × 30
```

Count direction: data leaving a cloud provider (**egress**) is commonly billed. Large files should be estimated separately from API calls.

### 4.6 Concurrency: Little's Law

```text
L = λ × W
in-flight work = arrival rate × average time in the system
```

It holds for long-run averages in a stable system. Use the **mean** time, not p95. Lesson 40 covers queueing in depth.

At 100 requests/s and 0.2 s each, 20 are in flight. If a dependency slows each to 2 s, 200 are in flight at the same arrival rate. Slowness consumes connections and memory.

For **long-lived connections** (WebSocket, SSE), estimate connected users directly; they occupy memory even when silent.

### 4.7 CPU and memory

```text
busy cores  = RPS × CPU seconds per request
provisioned = busy cores / target utilization
```

CPU time is not latency: a request waiting 100 ms for a database may use only 5 ms of CPU.

```text
memory = baseline per process + in-flight requests × memory per request + caches
```

In Node.js, one event loop runs your JavaScript on one core at a time, so using many cores usually means several processes or instances.

### 4.8 Cache size

```text
memory = items in the hot set × (value + key + overhead)
backend reads = total reads × (1 − hit ratio)
```

Access is often skewed: a small share of items gets most reads. That is an assumption to check with access logs.

### 4.9 Queues

```text
required concurrency = arrival rate × processing time
drain time = backlog / (processing capacity − arrival rate)
```

If capacity is not above the arrival rate, the backlog never clears.

## 5. Worked example: the booking SaaS

### 5.1 Assumptions

| Input | Value | Status |
|---|---|---|
| Clinics | 2,000 | Assumed |
| Appointments per clinic per day | 100 | Assumed |
| API requests per appointment | 50 | Assumed |
| Writes per appointment | 3 | Assumed |
| Peak factor | 5 | Assumed |
| Stored bytes per appointment | 2 KB | Assumed; measure a sample |
| Average response size | 20 KB | Assumed |
| CPU per request | 10 ms | Assumed; profile |
| Mean request time | 100 ms | Assumed |
| Traffic every day of the year | yes | Simplification |

### 5.2 Traffic

- 200,000 appointments/day; 10 million requests/day.
- Average ≈ 116 RPS; peak ≈ 580 RPS.
- Writes: average ≈ 7/s; peak ≈ 35/s. Reads at peak ≈ 545/s.

### 5.3 Storage

- 200,000 × 2 KB = 400 MB/day ≈ 146 GB/year logical.
- Three years: 438 GB.
- Primary, standby and one read replica: 3 copies = 1,314 GB.
- Kept at most 70% full: ≈ **1.9 TB** provisioned in total, about 626 GB per node.

**Meaning:** one relational primary can hold this. Retention rules deserve a decision, and backups are extra.

### 5.4 Bandwidth

- Peak: 580 × 20 KB = 11.6 MB/s ≈ **93 Mb/s**.
- Transfer: 10 million × 20 KB = 200 GB/day ≈ 6 TB/month.
- At an *assumed* USD 0.09 per GB: ≈ USD 540/month. Check current pricing.
- If compression and smaller payloads give 5 KB: ≈ USD 135/month.

**Meaning:** response size is a cost decision. Fixing payloads may be worth more than tuning CPU.

### 5.5 Concurrency and compute

- In flight: 580 × 0.1 = **58 requests**.
- Database connections busy: if each request holds one for 15 ms, 580 × 0.015 ≈ **9**. A pool of hundreds is not needed; bursts require some margin.
- CPU: 580 × 0.010 = 5.8 busy cores. At 60% target utilization ≈ **10 cores**.

This challenges Lesson 1. Its diagram showed two instances. To lose one and still have 10 cores, each would need 10. Alternatives: six 2-core instances (five needed, one spare). The diagram was structural; **capacity comes from measurement**. If profiling shows 2 ms of CPU, two 2-core instances cover the 1.93 cores needed, even with one down.

### 5.6 Cache for slot search (if measurements justify it)

- Keys: 2,000 clinics × 10 practitioners × 30 days = 600,000.
- 4 KB per value: 2.4 GB for all.
- Hot 20%: 480 MB; with 1.5× overhead ≈ 720 MB.
- At a 90% hit ratio, peak database reads fall from 545 to about 55 per second.

The last line assumes all reads are cacheable searches, so it is a best case. The price is stale results and invalidation.

### 5.7 Notification queue and recovery

Assume 35 messages/s at peak and 300 ms per send.

- Steady state: 35 × 0.3 = 10.5, so at least 11 concurrent sends.
- A 1-hour outage at peak leaves 35 × 3,600 = 126,000 messages.
- With 20 concurrent sends: capacity 67/s; spare 32/s; drain ≈ **66 minutes**.
- Lesson 2 required sending within 15 minutes after recovery: spare rate 126,000 / 900 = 140/s; total 175/s; concurrency 175 × 0.3 = 52.5, so **53**.

**Meaning:** a recovery requirement, not normal traffic, sizes the worker. The email provider must also accept 175/s, which is a question to verify.

```mermaid
flowchart LR
  B[(Outbox backlog<br/>126,000)] --> W[Workers<br/>53 concurrent] -->|175 per second| P[Email provider<br/>rate limit?]
  N[New messages<br/>35 per second] --> B
```

### 5.8 Sensitivity

| Peak factor | Peak RPS | Busy cores at 10 ms |
|---|---|---|
| 3 | 347 | 3.5 |
| 5 | 579 | 5.8 |
| 10 | 1,157 | 11.6 |

Peak factor and CPU time move compute directly. Measure those two first. Appointment size barely matters for traffic but drives storage.

## 6. Implementation: a small estimator

```ts
type Inputs = {
  eventsPerDay: number;
  requestsPerEvent: number;
  peakFactor: number;
  bytesPerEvent: number;
  responseBytes: number;
  cpuSecondsPerRequest: number;
  meanSeconds: number;
  targetUtilization: number;
};

export function estimate(i: Inputs) {
  const requestsPerDay = i.eventsPerDay * i.requestsPerEvent;
  const peakRps = (requestsPerDay / 86_400) * i.peakFactor;
  return {
    peakRps,
    inFlight: peakRps * i.meanSeconds,
    cores: (peakRps * i.cpuSecondsPerRequest) / i.targetUtilization,
    peakMbitPerSecond: (peakRps * i.responseBytes * 8) / 1e6,
    storageGbPerYear: (i.eventsPerDay * i.bytesPerEvent * 365) / 1e9,
  };
}

const booking: Inputs = {
  eventsPerDay: 200_000, requestsPerEvent: 50, peakFactor: 5,
  bytesPerEvent: 2_000, responseBytes: 20_000,
  cpuSecondsPerRequest: 0.01, meanSeconds: 0.1, targetUtilization: 0.6,
};

for (const peakFactor of [3, 5, 10]) {
  console.log(peakFactor, estimate({ ...booking, peakFactor }));
}
```

To replace assumptions with measurements in PostgreSQL:

```sql
SELECT pg_total_relation_size('appointments')::numeric
       / NULLIF((SELECT count(*) FROM appointments), 0) AS bytes_per_row;
```

Use a realistically filled table. A nearly empty one is dominated by fixed overhead.

## 7. Trade-offs and estimation styles

| Approach | Good for | Weakness |
|---|---|---|
| Mental arithmetic | Interviews, ruling options out | Coarse |
| Spreadsheet or script | Comparing scenarios, costs | False precision |
| Load test and profiling | Real limits | Needs a working system and realistic data |
| Production data and trends | Planning growth | Does not predict new behavior |

**Headroom** is also a trade-off: too little risks outages; too much wastes money. Autoscaling helps with gradual change, but takes time to react and does not automatically enlarge your database.

## 8. Failure scenarios

| Mistake | Result |
|---|---|
| Sizing on averages | Overload every Monday |
| Ignoring retries | A slowdown multiplies traffic exactly when capacity is lowest |
| Forgetting indexes, copies and logs | Disk fills early |
| Mixing bits and bytes | 8× error |
| Assuming even distribution | One large tenant becomes a hot spot |
| Sizing N instances for N instances of load | No room for a failure |
| Scaling app instances without checking the pool | Database connections exhausted: 20 instances × 20 = 400 |

Retry example: if each of three layers tries up to 3 times, one user request can become 3 × 3 × 3 = **27** attempts at the bottom.

## 9. Production considerations

- Keep the assumption table next to the design and replace assumptions with measurements.
- Alert on saturation before exhaustion: disk, connections, CPU, queue age.
- Recheck when a large customer signs, not only on a calendar.
- Know the external quotas: providers, cloud service limits.

## 10. Common mistakes

1. Calculating everything, deciding nothing.
2. Reporting "115.740740 RPS" from guessed inputs.
3. Using p95 in Little's Law.
4. Treating a vendor's maximum throughput as what your workload will get.
5. Treating DAU as concurrent users.
6. Hiding the assumption that matters most.

## 11. Exercises (calculate yourself)

Show assumptions, units and the design meaning. Send your work for review; no answers are printed here.

**Level 1**

1. Convert: 5 million requests/day to average RPS; 400 Mb/s to MB/s; 3 KB × 20 million to GB.
2. A service receives 250 RPS with a mean time of 80 ms. How many are in flight? What if it becomes 1.5 s?

**Level 2 — photo-sharing service**

300,000 DAU. Each views 60 photos and uploads 0.5 per day. A stored original is 3 MB; thumbnails add 300 KB. A delivered image averages 200 KB. Peak factor 4. Retention 5 years.

{:start="3"}
3. Average and peak view and upload rates.
4. Storage per day and after 5 years, with 3 copies. (Then ask whether object storage changes how you count copies.)
5. Peak outgoing bandwidth and monthly transfer.
6. What should be designed first, and why?

**Level 3 — chat**

2 million DAU, 15% connected at peak, 40 messages sent per user per day, 500 bytes stored per message, average fan-out 4 recipients, peak factor 3.

{:start="7"}
7. Concurrent connections, message writes per second and deliveries per second at peak.
8. Yearly storage. At 40 KB per connection, gateway memory.
9. One gateway dies and its 50,000 clients reconnect within 5 seconds. What load appears, and how would you soften it?

**Level 4**

{:start="10"}
10. Extend the estimator with copies, retention and cache hit ratio. Load-test one endpoint, measure CPU per request and rerun. Explain the difference from your guess.

## 12. System design questions

1. In the booking system, which single measurement would you collect first?
2. One clinic chain produces 30% of all traffic. Which estimates become misleading?
3. Traffic grows 10×. Which component do your numbers say to examine first? What do they *not* tell you?
4. When would you pay for more headroom rather than autoscale?

## 13. Interview preparation

- Ask for scale; if unknown, propose numbers and confirm.
- Round aggressively: "about 120 average, call it 600 at peak".
- Finish each calculation with "so this means…".
- Likely questions: "How many servers?", "How much storage in 5 years?", "What if your peak factor is wrong by 3×?"

## 14. Key takeaways

- Estimates exist to make decisions.
- Show assumptions, units and ranges.
- Peak, failure and recovery size systems more than averages do.
- `L = λ × W` links latency to resource use.
- Round the arithmetic, then measure what matters.

## 15. References

- Google, [Site Reliability Workbook: Non-Abstract Large System Design](https://sre.google/workbook/non-abstract-design/).
- Quesada Torres and Colish, [SRE Best Practices for Capacity Management](https://www.usenix.org/publications/login/winter2020/quesada-torres) (USENIX ;login:, 2020).
- Martin Kleppmann and Chris Riccomini, *Designing Data-Intensive Applications*, 2nd ed.: performance and load.
- PostgreSQL documentation, [Database object size functions](https://www.postgresql.org/docs/current/functions-admin.html).

**Source types:** Little's Law is theory; latency figures are rough approximations; prices and all workload inputs are assumptions, not measurements.

---

**Next:** Lesson 4 — Diagrams, ADRs, technical debt and evolutionary architecture.
