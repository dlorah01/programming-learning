---
layout: default
title: "Lesson 75 — Review 7: production failure analysis"
---
# Lesson 75 — Review 7: production failure analysis

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 74](74_case_file_storage.md)

**Phase:** 7 (review) · **Covers:** Lessons 64–74 · **Study time:** 5–6 hours, plus the project

## 1. Purpose and objectives

No new theory. You will retrieve the phase from memory, diagnose an outage from partial evidence, and write it up. After this you should be able to:

- contain a slow dependency and explain the capacity arithmetic;
- decide from signals what to do first during an incident;
- write a blameless postmortem whose actions change the system;
- connect reliability, observability and security in one design.

## 2. Part A — Rapid recall (30 minutes, closed book)

Answer aloud or in writing before opening each block.

1. Three services in series at 99.9% each: what availability, roughly?
2. Why do two replicas in one zone not give independent failures?
3. Which three states does a circuit breaker have?
4. What is the difference between RTO and RPO?
5. Why does replication not replace backups?

<details markdown="1"><summary>Answers 1–5</summary>

1. About 99.7%.
2. They share a failure cause: zone, network, deploy or configuration.
3. Closed, open, half-open.
4. Time to restore service; amount of data, as time, that may be lost.
5. Deletions and corruption replicate too.
</details>

{:start="6"}
6. What multiplies the number of metric series?
7. What does a 6× burn rate for 6 hours spend of a 30-day budget?
8. How does a trace continue through a queue?
9. Name the STRIDE categories.
10. What must be checked in a JWT besides the signature?

<details markdown="1"><summary>Answers 6–10</summary>

{:start="6"}
6. The product of the label value counts.
7. 6 × 6 / 720 = 5%.
8. Carry `traceparent` with the message; continue or link.
9. Spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege.
10. Algorithm allowlist, issuer, audience, expiry, type, and a trusted key source.
</details>

{:start="11"}
11. Which two things cannot be SQL parameters, and what do you do?
12. Why can a string blocklist not stop SSRF?
13. What does envelope encryption rotate cheaply?
14. Why must a chat cursor follow commit order?
15. Why was an uploaded file able to change after it was scanned?

<details markdown="1"><summary>Answers 11–15</summary>

{:start="11"}
11. Identifiers and keywords; use an allowlist.
12. Many spellings and names reach the same address; check resolved addresses, pin them and restrict egress.
13. The key that wraps data keys, without re-encrypting the data.
14. A later commit with a lower number would be skipped for ever.
15. The upload URL was still valid and pointed at the served key.
</details>

Mark every miss and reread that lesson's takeaways tomorrow.

## 3. Part B — Drill: the slow provider (60 minutes)

One API has 200 concurrent request slots and receives 100 requests a second. Each calls an SMS provider inline. From second 60 to 120 the provider takes 30 s instead of 1 s. **Predict** `rejected` and provider calls for each configuration before running it.

```js
// Deterministic model of one API with a slow dependency. One step = one second.
const WORKERS = 200, ARRIVALS = 100;
function run(label, { timeout, retries, breaker }) {
  let busy = [], served = 0, rejected = 0, degraded = 0, peakBusy = 0, calls = 0;
  for (let t = 0; t < 180; t++) {
    const slow = t >= 60 && t < 120;                       // SMS provider takes 30 s for one minute
    const latency = slow ? 30 : 1;
    busy = busy.filter((end) => end > t);
    const open = breaker && slow && t >= 65;               // assumed: opens 5 s in, closes on recovery
    for (let i = 0; i < ARRIVALS; i++) {
      if (open) { degraded++; continue; }
      if (busy.length >= WORKERS) { rejected++; continue; }
      const attempts = latency > timeout ? 1 + retries : 1;
      busy.push(t + Math.min(latency, timeout) * attempts);
      calls += attempts;
      if (latency <= timeout) served++; else degraded++;   // timed out: booking saved, SMS left for later
    }
    peakBusy = Math.max(peakBusy, busy.length);
  }
  console.log(label.padEnd(30), `ok=${served} degraded=${degraded} rejected=${rejected} peakBusy=${peakBusy} providerCalls=${calls}`);
}
run('A: timeout 60s, no retry', { timeout: 60, retries: 0 });
run('B: timeout 2s, 3 retries', { timeout: 2, retries: 3 });
run('C: timeout 2s, no retry', { timeout: 2, retries: 0 });
run('D: C plus circuit breaker', { timeout: 2, retries: 0, breaker: true });
```

```
A: timeout 60s, no retry       ok=12400 degraded=0 rejected=5600 peakBusy=200 providerCalls=12400
B: timeout 2s, 3 retries       ok=11600 degraded=1600 rejected=4800 peakBusy=200 providerCalls=18000
C: timeout 2s, no retry        ok=12000 degraded=6000 rejected=0 peakBusy=200 providerCalls=18000
D: C plus circuit breaker      ok=12000 degraded=6000 rejected=0 peakBusy=200 providerCalls=12500
```

<details markdown="1"><summary>Discussion</summary>

- **A:** 100/s × 30 s needs 3,000 slots. There are 200, so most requests are rejected. The 400 slow ones counted as `ok` took 30 s: success rate alone hides that.
- **B:** a short timeout with three retries holds a slot for 8 s, so capacity is 25 requests a second, and each timed-out request calls a struggling provider four times.
- **C:** 100/s × 2 s = 200 slots. Nothing is rejected, but there is **zero headroom**. Any extra traffic breaks it.
- **D:** same user outcome as C in this model, with about 500 calls to the slow provider instead of 6,000. Real breakers also need half-open probes and keep threads free earlier.
- The better design is not in the list: commit the booking and an outbox row, and send from a worker. The provider then affects reminder delay, not booking.

The model is deliberately crude: one-second steps, no retry backoff, no queueing, and an assumed breaker opening time. Use it for direction, not for sizing.
</details>

Then change one thing at a time: arrivals at 120/s; one retry; 400 slots.

## 4. Part C — Incident simulation (60 minutes)

You are incident commander. It is Monday, 09:05. Open **one** block at a time, and before each write: hypothesis, next action, what you tell the clinics.

**Page:** booking availability is burning budget at 20× over 1 h and 5 min.

<details markdown="1"><summary>Evidence 1</summary>

5xx at 2% and rising. p95 2.8 s. API CPU 25%. A deploy finished at 08:50.
</details>

<details markdown="1"><summary>Evidence 2</summary>

Database connection pool: 20 of 20 in use on each instance, callers waiting. Database CPU 30%. Traces show most time spent waiting to acquire a connection.
</details>

<details markdown="1"><summary>Evidence 3</summary>

In slow traces, a new span `export.generate` holds a transaction for 40–90 s. It was added by the 08:50 deploy. Month-end exports are run on Monday mornings by many clinics.
</details>

<details markdown="1"><summary>Evidence 4 (complication)</summary>

Support reports that one clinic's export contained another clinic's appointments.
</details>

<details markdown="1"><summary>Discussion (after all four)</summary>

- **First action:** disable the export with its flag, or roll back. Do not wait for proof of the cause.
- Raising the pool size would move the pressure to the database (Lesson 40).
- Long-term: run exports as asynchronous jobs from a replica or a separate pool with a limit, and keep transactions short.
- Evidence 4 is a **second, more serious incident**: possible personal data exposure. Disable the feature at once, preserve logs, find every affected export, involve whoever handles legal notification, and do not speculate to customers. A rollback that restores availability does not close it.
- Detection gaps: no alert on pool saturation, no per-route transaction duration, no cross-tenant test.
</details>

### Write the postmortem

Use the Lesson 68 template for both problems. Success criteria: impact with numbers you label as assumed; a timeline; at least three contributing factors; at least one action each to prevent, detect and mitigate; every action has an owner and a date.

## 5. Review milestone M7

Run the simulation in section 4 (or one a colleague invents for you) and write its postmortem. It passes when another person can answer from your document: what happened to users, how it was noticed, why the system allowed it, and what will be different. Send it for feedback. The roadmap box stays unchecked until you confirm completion.

## 6. Phase 7 project (P7)

Apply to the booking API.

| Deliverable | Accepted when |
|---|---|
| OpenTelemetry traces and metrics | one trace crosses API, outbox and worker; no personal data in attributes |
| SLO dashboard | one availability and one reminder SLI with burn-rate alert rules, and a test that makes one fire |
| Circuit breaker | a test shows open, half-open and close against a fake slow provider |
| Threat model | DFD, at least eight threats, responses, and a wrong-tenant test per route |
| Failure-injection run | written hypothesis, blast radius, stop condition, observation and fix |

Run failure injection in a disposable environment, never against data you care about.

## 7. Common weaknesses to check

- Timeouts chosen without the slot arithmetic.
- Retries at more than one layer.
- Green technical metrics while the user outcome fails.
- Authorization tested only for the right tenant.
- "Encrypted" without naming the threat.
- Postmortems that end at "human error".

## 8. Interview preparation

Prepare a three-minute incident story: impact, detection, mitigation, contributing factors, changes. Then practice: "A dependency becomes slow. Walk me through what happens to your service and what you would change." Start from slots = rate × time.

## 9. Spaced review plan

| When | Do |
|---|---|
| +1 day | the Part A misses |
| +1 week | redraw the failure path of one case (chat or files) from memory |
| +1 month | rerun the drill and predict every line first |
| Interleave | one question from Lessons 44–63 with each session |

## 10. Key takeaways

- Slow is often worse than down: it holds your resources.
- Mitigate first; then prove the cause.
- Detection should watch users' outcomes.
- A security event inside an outage gets its own process.

## 11. Further reading

- [SRE book: Addressing cascading failures](https://sre.google/sre-book/addressing-cascading-failures/)
- [SRE book: Managing incidents](https://sre.google/sre-book/managing-incidents/)
- [SRE book: Postmortem culture](https://sre.google/sre-book/postmortem-culture/)
- [Amazon Builders' Library: Timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)

**Source types:** the incident is invented for practice; the drill output comes from a simplified model that was run; the practices are industry conventions.

**Next:** Lesson 76 — Containers vs VMs, Docker internals, images, networking, storage, Compose.
