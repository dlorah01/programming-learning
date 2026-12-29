---
layout: default
title: "Lesson 60 — Case study: notification service"
---
# Lesson 60 — Case study: notification service

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 59](59_event_sourcing_cqrs.md)

**Phase:** 6 — Messaging and event-driven systems (case study) · **Prerequisites:** Lessons 54–58 · **Study time:** 6–8 hours

---

## 0. Retrieval warm-up

Spend 25 minutes designing it before reading: requirements, numbers, data model, queues, and what happens when the SMS provider is down.

<details markdown="1"><summary>Questions you should have asked</summary>Channels? Urgency classes? How late is too late? Provider limits and idempotency support? Preferences and legal consent? What must the user see?</details>

## 1. Learning objectives

You will be able to apply messaging patterns end to end, size a fan-out system, isolate traffic classes and reason about duplicates and delivery status.

## 2. Requirements

**Functional:** email, SMS and push; login codes, appointment confirmations, reminders, campaigns; preferences and quiet hours; status per message.

**Non-functional (assumed targets):** codes to the provider within 5 s; reminders within 10 minutes of due time; no loss of accepted requests; duplicates rare and bounded; one clinic cannot delay the rest.

**Out of scope:** building an SMS or email provider.

## 3. Estimation

All values are assumptions.

| Quantity | Value |
|---|---|
| Appointments per day | 200,000 |
| Messages per appointment | 3 |
| Average rate | 600,000 / 86,400 ≈ 7/s |
| Campaign burst | 100,000 messages |
| SMS provider limit | 100/s |
| Time to send that campaign by SMS alone | 1,000 s ≈ 17 min |

The limit is the provider, not your compute. Store: 600,000/day × 1 KB ≈ 0.6 GB/day, about 18 GB per 30 days before indexes.

## 4. Design

```mermaid
flowchart LR
  S["Booking, auth, campaigns"] -- outbox --> I["Intake API"]
  I --> DB[("notification table")]
  DB --> SCH["Scheduler: due, preferences, expiry"]
  SCH --> Q1[["codes"]]
  SCH --> Q2[["transactional"]]
  SCH --> Q3[["campaigns"]]
  Q1 --> W["Workers per channel"]
  Q2 --> W
  Q3 --> W
  W --> L["Shared rate limiter"]
  L --> P["Providers"]
  P -- delivery callbacks --> CB["Webhook handler"]
  CB --> DB
  W --> DLQ[["dead letters"]]
```

Responsibilities: intake validates and deduplicates; the table is the source of truth; the scheduler releases due work; separate queues isolate urgency; the limiter (Lesson 42) protects the provider quota; callbacks update status. Failure points: provider outage, limiter store failure, a lost or repeated callback, scheduler stall, and a campaign filling shared capacity.

```sql
CREATE TABLE notification (
  id           uuid PRIMARY KEY,
  clinic_id    uuid NOT NULL,
  dedup_key    text NOT NULL UNIQUE,   -- e.g. appt:123:reminder:2027-01-05
  channel      text NOT NULL,
  class        text NOT NULL CHECK (class IN ('code','transactional','campaign')),
  status       text NOT NULL CHECK (status IN
                 ('pending','queued','sending','unknown','sent','delivered','failed','expired','suppressed')),
  due_at       timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  attempts     int NOT NULL DEFAULT 0,
  provider_ref text
);
CREATE INDEX ON notification (due_at) WHERE status = 'pending';
```

`sent` means the provider accepted it; `delivered` needs a callback, and not every channel can confirm that a person read anything. Store a template ID and parameters, not full text with health details.

### 4.1 One send

```mermaid
sequenceDiagram
  participant W as Worker
  participant DB
  participant P as Provider
  W->>DB: claim if queued and not expired → sending
  W->>P: send with idempotency key = id (if supported)
  alt accepted
    P-->>W: ref
    W->>DB: sent
  else timeout
    W->>DB: unknown (reconcile, do not blindly resend)
  else rejected for good
    W->>DB: failed
  end
  W->>W: acknowledge queue message
```

For a login code, a duplicate is mild and lateness is fatal: retry quickly. For a paid SMS campaign, prefer reconciliation over resending.

## 5. Lab: isolation matters

```js
// One SMS provider limited to 100 sends/s. At t=0 a clinic group launches a 100,000-message campaign.
// Login codes (1/s, useless after 60 s) and reminders (10/s, useless after 600 s) keep arriving.
const RATE = 100, SECONDS = 1800;
function run(name, pickOrder, shares) {
  const q = { code: [], reminder: [], campaign: [] };
  const all = [];                                           // single FIFO line
  const stats = { code: { sent: 0, late: 0, wait: 0 }, reminder: { sent: 0, late: 0, wait: 0 }, campaign: { sent: 0, late: 0, wait: 0 } };
  const ttl = { code: 60, reminder: 600, campaign: Infinity };
  const add = (type, t, n) => { for (let i = 0; i < n; i++) { const m = { type, t }; q[type].push(m); all.push(m); } };
  const heads = { code: 0, reminder: 0, campaign: 0 }; let head = 0;
  add('campaign', 0, 100_000);
  for (let t = 0; t < SECONDS; t++) {
    add('code', t, 1); add('reminder', t, 10);
    let budget = RATE;
    const send = (m) => {
      const s = stats[m.type], age = t - m.t;
      if (age > ttl[m.type]) { s.late++; return; }          // expired: drop without spending provider budget
      s.sent++; s.wait = Math.max(s.wait, age); budget--;
    };
    if (pickOrder === 'fifo') while (budget && head < all.length) send(all[head++]);
    else {
      for (const [type, share] of shares) {                 // reserved share first, in priority order
        let n = share;
        while (n && budget && heads[type] < q[type].length) { const before = budget; send(q[type][heads[type]++]); n -= before - budget; }
      }
      for (const [type] of shares) while (budget && heads[type] < q[type].length) send(q[type][heads[type]++]);
    }
  }
  console.log(name);
  for (const [type, s] of Object.entries(stats))
    console.log(`  ${type.padEnd(9)} sent ${String(s.sent).padStart(6)}  expired ${String(s.late).padStart(5)}  worst wait ${s.wait} s`);
}
run('single FIFO queue', 'fifo');
run('separate queues with reserved shares', 'priority', [['code', 10], ['reminder', 30], ['campaign', 60]]);
```

Predict the expiries, then run `node notify.mjs`:

```text
single FIFO queue
  code      sent    801  expired   999  worst wait 60 s
  reminder  sent  14000  expired  4000  worst wait 600 s
  campaign  sent 100000  expired     0  worst wait 999 s
separate queues with reserved shares
  code      sent   1800  expired     0  worst wait 0 s
  reminder  sent  18000  expired     0  worst wait 0 s
  campaign  sent 100000  expired     0  worst wait 1123 s
```

With one queue, **999 of 1,800 login codes and 4,000 of 18,000 reminders expired** behind the campaign. With reserved shares none did, and the campaign took 1,123 s instead of 999 s. Unused reservations are given back to whoever has work.

The model uses one-second steps, so "0 s" means within the same second, and it ignores retries, latency and provider errors.

**Extend:** add a second clinic's small campaign behind the large one and give each clinic a fair share.

## 6. Failure scenarios

| Scenario | Behavior wanted |
|---|---|
| Provider down | Pause that channel, keep intake, expire stale items, alert; fail over only if tested |
| Callback repeated or out of order | Idempotent, never move status backwards |
| Forged callback | Verify the provider's signature |
| Scheduler restarts | Claim with `SKIP LOCKED`; dedup key prevents double creation |
| Limiter unavailable | Fall back to a conservative local rate |
| Bad template deployed | Stop switch per template; staged campaign release |
| Queue lost | Rebuild from rows still `pending` or `queued` |

## 7. Trade-offs and alternatives

| Choice | Gains | Pays |
|---|---|---|
| Table plus `SKIP LOCKED` as queue | One system, enough for this rate | Database load grows |
| Broker queues | Isolation and fan-out | Dual-write handling |
| Fan out campaigns lazily in batches | Cancellable, bounded backlog | More scheduler logic |
| Managed notification vendor | Less to build | Cost, data sharing, lock-in |

**Recommended start:** PostgreSQL outbox and job table with separate classes and reserved concurrency; add a broker when measurements demand it.

## 8. Production considerations

- Objectives per class: time from due to provider acceptance.
- Metrics: oldest pending age, expiries, unknowns, provider errors, cost per clinic.
- Consent, unsubscribe and quiet-hour rules vary by jurisdiction and channel; confirm them with legal advice.
- Redact recipients in logs; set retention.

## 9. Common mistakes

- One queue for everything.
- No expiry.
- Treating provider acceptance as delivery.
- Expanding a campaign into the queue with no way to cancel.
- Retrying permanent errors such as invalid numbers.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Why does each class need its own capacity?

**Level 2 — Apply.** Recompute for 1,000,000 campaign messages and state the delay you would promise.

**Level 3 — Implement.** Build intake, scheduler and worker with a fake provider that times out and duplicates callbacks.

**Level 4 — Architect.** Write the full design document, including provider failover, cost and a rollout plan.

## 11. System design questions

1. How would quiet hours interact with expiry?
2. What changes for two regions?
3. How do you prove a message was not sent twice?

## 12. Interview preparation

**"Design a notification system."** Clarify classes and lateness, estimate against provider limits, draw intake to callback, then spend time on isolation, deduplication and failures.

## 13. Key takeaways

- External quotas often set capacity.
- Isolate by urgency and tenant.
- Expiry is part of the contract.
- Status must admit `unknown`.

## 14. References

- Amazon Builders' Library, avoiding queue backlogs: https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/
- Stripe, idempotent requests (an example of provider-side keys): https://docs.stripe.com/api/idempotent_requests
- Stripe, webhooks (signatures, retries and duplicates): https://docs.stripe.com/webhooks

**Source types:** a worked design with invented requirements and figures. The lab is a simulation run on Node 22. Stripe is cited only as an example of these mechanisms. Recommendations are judgments.

**Next:** Lesson 61 — Case study: distributed job processing.
