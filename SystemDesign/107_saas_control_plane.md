---
layout: default
title: "Lesson 107 — Quotas, metering, billing, domains, branding, webhooks and audit"
---
# Lesson 107 — Quotas, metering, billing, domains, branding, webhooks and audit

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 106](106_tenant_isolation.md)

**Phase:** 11 · **Prerequisites:** Lessons 62, 106 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. Why store money as integers?
2. What makes a consumer idempotent?
3. What is SSRF?

<details markdown="1"><summary>Answers</summary>

1. Floating point cannot represent many decimal amounts exactly.
2. Processing the same message again does not change the result.
3. Making the server send requests to destinations an attacker chooses.
</details>

## 1. Learning objectives

You will be able to:

- separate the control plane from the product's data plane;
- meter usage accurately and explain a bill;
- enforce entitlements and quotas;
- add custom domains safely;
- deliver webhooks and keep an audit trail.

## 2. Context and intuition

The **data plane** serves bookings. The **control plane** decides who exists, what they bought, where they live and what they used. Bookings should keep working when the control plane is briefly down, using cached entitlements.

```mermaid
flowchart LR
  subgraph CP[Control plane]
    SIGN[Onboarding] --> CAT[(Tenant catalog:<br/>plan, placement, status)]
    BILL[Billing] --> CAT
    MET[Metering] --> BILL
    DOM[Domains + branding] --> CAT
  end
  subgraph DP[Data plane]
    API[Product API] --> DB[(Tenant data)]
    API --> USE[Usage events + outbox]
  end
  CAT -- cached entitlements --> API
  USE --> MET
  API --> WH[Webhook dispatcher] --> EXT[Customer endpoint]
  API --> AUD[(Audit log)]
```

**Failure points:** lost or repeated usage events, stale entitlements, a slow customer endpoint, a domain left pointing at you after offboarding and an audit log that the audited person can edit.

## 3. Technical foundations

### 3.1 Metering and billing

Record usage as immutable events with an id, tenant, quantity and time. Aggregate from them, so a bill can be explained and recomputed. Decide the billing time zone, how late events are handled after an invoice closes (usually an adjustment) and how a plan change mid-period is prorated.

A **rate limit** protects capacity per second. A **quota** limits an amount per period. An **entitlement** says which features a plan includes. Decide what happens at the limit: block, warn or charge overage.

### 3.2 Domains and branding

For `booking.clinic.example`: verify control through a DNS record, issue and renew a certificate automatically, map host to tenant, and **remove the mapping when the customer leaves**. Stale DNS can let someone else [take over a subdomain](https://learn.microsoft.com/azure/security/fundamentals/subdomain-takeover). Branding is data: validate colors and files, and never run tenant-supplied scripts on your origin.

### 3.3 Webhooks

Send from a queue with timeouts, retries with backoff, a limit and a way to redeliver. Sign each message with an id and timestamp; [Standard Webhooks](https://www.standardwebhooks.com/) describes a common format. Delivery can repeat and arrive out of order. Customer URLs are untrusted input: apply the SSRF controls from Lesson 71.

### 3.4 Audit

Record who, what, which tenant, when and the outcome, including support access. Append-only storage that application operators cannot rewrite is stronger than a table they own. Do not copy sensitive contents into the log.

## 4. Implementation lab

Plain Node, in memory.

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

// 1. Metering: events are facts with ids; totals are derived
const events = [
  { id: 'e1', tenant: 'a', sms: 1, at: '2026-12-31T23:59:50Z' },
  { id: 'e2', tenant: 'a', sms: 1, at: '2026-12-31T23:59:55Z' },
  { id: 'e2', tenant: 'a', sms: 1, at: '2026-12-31T23:59:55Z' }, // redelivered
  { id: 'e3', tenant: 'a', sms: 1, at: '2027-01-01T00:00:05Z' },
];
const month = (list, m) => list.filter((e) => e.at.startsWith(m)).reduce((s, e) => s + e.sms, 0);
const unique = [...new Map(events.map((e) => [e.id, e])).values()];
console.log('December SMS, counting deliveries :', month(events, '2026-12'));
console.log('December SMS, deduplicated by id  :', month(unique, '2026-12'));

// 2. Quota: reserve before doing the expensive thing
let used = 98; const limit = 100;
const lazy = async () => { const ok = used < limit; await null; if (ok) used++; return ok; };
const a = await Promise.all(Array.from({ length: 10 }, lazy));
console.log('\ncheck then count :', a.filter(Boolean).length, 'sends allowed, used', used, 'of', limit);
used = 98;
const atomic = async () => (used < limit ? (used++, true) : false); // in a database: one conditional UPDATE
const b = await Promise.all(Array.from({ length: 10 }, atomic));
console.log('atomic reserve   :', b.filter(Boolean).length, 'sends allowed, used', used, 'of', limit);

// 3. Signed webhooks with a time window
const sign = (secret, id, ts, body) => createHmac('sha256', secret).update(`${id}.${ts}.${body}`).digest('hex');
const seen = new Set();
function receive({ id, ts, body, sig }, now, secrets) {
  const ok = secrets.some((s) => { const want = sign(s, id, ts, body);
    return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want)); });
  if (!ok) return 'bad signature';
  if (Math.abs(now - ts) > 300) return 'too old';
  if (seen.has(id)) return 'duplicate, acknowledged';
  seen.add(id); return 'processed';
}
const now = 1_800_000_000, body = '{"type":"appointment.booked"}';
const msg = { id: 'msg_1', ts: now, body, sig: sign('old-secret', 'msg_1', now, body) };
console.log();
console.log('valid             :', receive(msg, now, ['new-secret', 'old-secret']));
console.log('retried           :', receive(msg, now + 30, ['new-secret', 'old-secret']));
console.log('body changed      :', receive({ ...msg, body: '{"type":"x"}' }, now, ['old-secret']));
console.log('replayed next day :', receive(msg, now + 86400, ['old-secret']));
console.log('after rotation    :', receive(msg, now, ['new-secret']));
```

Output:

```
December SMS, counting deliveries : 3
December SMS, deduplicated by id  : 2

check then count : 10 sends allowed, used 108 of 100
atomic reserve   : 2 sends allowed, used 100 of 100

valid             : processed
retried           : duplicate, acknowledged
body changed      : bad signature
replayed next day : too old
after rotation    : bad signature
```

Read it:

- Counting deliveries overbilled. Deduplication by event id fixed it, and needs a durable unique constraint in real systems.
- Check-then-count let 10 sends through when 2 remained. In PostgreSQL use one statement such as `UPDATE ... SET used = used + 1 WHERE used < quota`.
- A reserved unit must be released or reconciled if the send fails or its result is unknown.
- The receiver accepted the old secret during rotation, rejected a changed body and an old replay.

The receiver here remembers ids in memory; keep them at least as long as the sender can retry. Verify the raw bytes received, not re-serialized JSON.

## 5. Failure scenario: the invoice nobody can explain

A customer disputes 40,000 messages. Only a counter exists. Fix forward: keep usage events, show the customer a breakdown, reconcile with the SMS provider monthly and make corrections as credit entries.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Raw usage events | explainable, recomputable | storage and pipeline |
| Counters only | cheap and fast | no evidence |
| Hard quota | predictable cost | blocks a clinic at a bad moment |
| Soft quota and overage | continuity | surprise bills |
| Buy billing | invoices, tax and payment features | fees, data sync |

For billing and tax, buying is usually sensible; keep your own usage record.

## 7. Production considerations and common mistakes

- Never block urgent safety functions on a billing quota without a deliberate product decision.
- Reconcile usage, invoices and payments.
- Offboarding: export, retention, deletion, domain, keys, webhooks.
- Mistakes: calling customer webhooks inside the request; unlimited retries; billing from logs; entitlements scattered as `if (plan === ...)`; no audit for support access.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** List entitlements and quotas for three plans.

**Level 2.** Add late events and an adjustment on the next invoice.

**Level 3.** Build a webhook dispatcher with retries, per-endpoint limits and redelivery.

**Level 4.** Design onboarding to offboarding for an enterprise clinic chain.

## 9. System design questions

1. The metering pipeline was down for six hours. Can you still bill correctly?
2. One customer endpoint takes 30 seconds. How do others stay unaffected?
3. How do you change prices without changing old invoices?

## 10. Interview preparation

Name the control plane and what happens when it fails. Then follow one usage event to an invoice line.

## 11. Key takeaways

- Usage is a fact; totals are derived.
- Reserve quota atomically.
- Sign, retry and deduplicate webhooks.
- Offboarding is a feature.

## References

- [Standard Webhooks](https://www.standardwebhooks.com/)
- [Stripe webhooks](https://docs.stripe.com/webhooks)
- [Prevent dangling DNS and subdomain takeover](https://learn.microsoft.com/azure/security/fundamentals/subdomain-takeover)
- [AWS SaaS Lens](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/saas-lens.html)

**Source types:** control and data plane are common architecture vocabulary; webhook and billing behavior varies by vendor; tax and invoice rules are legal matters not covered here; the lab was run in memory.

**Next:** Lesson 108 — Case study: multi-tenant SaaS platform.
