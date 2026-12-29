---
layout: default
title: "Lesson 2 — Requirements, Constraints and Quality Attribute Scenarios"
---
# Lesson 2 — Requirements, Constraints and Quality Attribute Scenarios

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 1](01_software_architecture_fundamentals.md)

**Phase 0 · Prerequisites:** Lesson 1 · **Study time:** about 2–3 hours, plus exercises

## 0. Retrieval warm-up

Answer from memory, in writing, before opening the answers.

1. Name the four kinds of design input.
2. Why is an available system not necessarily reliable?
3. Why did the booking design enforce "no overlap" in the database?
4. Two required components are each 99.9% available and fail independently. What is the combined figure?
5. What three questions do you ask of every box in a diagram?

<details markdown="1">
<summary>Check your answers</summary>

1. Functional requirements, quality attributes, constraints, assumptions.
2. It can respond every time and still respond wrongly.
3. It is the shared authority where concurrent requests from all app instances meet.
4. 0.999 × 0.999 ≈ 99.8%.
5. Load, state, failure.
</details>

## 1. Learning objectives

1. Move from a stakeholder's sentence to the underlying goal.
2. Write functional requirements with acceptance criteria and explicit non-goals.
3. Separate real constraints from habits and preferences.
4. Write six-part quality attribute scenarios with meaningful measures.
5. Prioritize conflicting qualities.
6. Verify a requirement with a test or a production measurement.

## 2. Context: why this matters

Architecture answers requirements. If they are wrong or vague, a technically excellent design solves the wrong problem.

"Make bookings instant and never lose one" sounds clear. It hides questions: instant for whom? Measured where? Under what load? Does "never" include the loss of a whole cloud region? Each answer can change the design and the bill.

## 3. Intuition: a chain from goal to evidence

```mermaid
flowchart LR
  G[Business goal] --> C[Capability] --> F[Functional requirement] --> Q[Quality scenario] --> D[Design decision] --> V[Test or metric]
  V -. evidence changes the goal or design .-> G
```

| Link | Booking example |
|---|---|
| Goal | Reduce phone calls to clinic reception |
| Capability | Patients manage their own appointments |
| Functional requirement | A patient can cancel up to 24 hours before the visit |
| Quality scenario | A cancelled slot is bookable by others within 5 seconds |
| Decision | Read availability from the primary; no cache at first |
| Evidence | Measured delay between cancellation and visibility |

If you cannot trace a component back up this chain, question why it exists. If a goal has no evidence at the end, you will not know whether you met it.

## 4. Technical foundations

### 4.1 Eliciting: ask about consequences

Stakeholders rarely speak in percentiles. Translate.

| Instead of asking | Ask |
|---|---|
| "What availability do you need?" | "If booking is down for 1 hour on Monday morning, what happens? And at 3 a.m. on Sunday?" |
| "Must data be consistent?" | "What happens if two patients see the same free slot?" |
| "How much data may we lose?" | "If we restored the system to 15 minutes ago, what would you have to redo, and could you?" |
| "How fast should it be?" | "What is the user doing while waiting, and when do they give up?" |
| "How much will it grow?" | "What is in the sales plan for 12 months? What is the largest customer you might sign?" |

Also ask who else is affected: support, finance, compliance, operations. They own requirements that users never mention.

### 4.2 Writing functional requirements

Give the actor, the behavior, the rules and the failure cases.

```gherkin
Feature: Cancel an appointment

  Scenario: Cancellation inside the allowed window
    Given a patient with an appointment 3 days from now
    When the patient cancels it
    Then the appointment is marked cancelled
    And the slot becomes bookable

  Scenario: Too late to cancel
    Given an appointment 2 hours from now
    When the patient tries to cancel it
    Then the request is rejected with a reason
```

The scenarios expose open questions: exactly 24 hours, is it allowed? Can staff override? Which time zone rules apply?

Write **non-goals** too: "Version 1 does not take payments or support video visits." Non-goals protect the design from speculative work.

### 4.3 Requirement, constraint, assumption or preference?

| Statement | Type | Why |
|---|---|---|
| "Patients can reschedule" | Functional requirement | Behavior |
| "Health data must stay in an approved region" | Constraint (legal) | Not negotiable by the team; confirm with counsel |
| "We already run PostgreSQL" | Constraint (technical), possibly soft | Changing it has a cost |
| "Traffic peaks Monday 8–10 a.m." | Assumption until measured | Verify with data |
| "We should use Kafka" | Preference or solution | Ask which problem it solves |

For each constraint record **who imposed it** and **what would lift it**. A constraint nobody owns is often a habit.

For each important assumption record how you will test it and what changes if it is false.

### 4.4 The six-part quality attribute scenario

This format comes from Bass, Clements and Kazman and the Software Engineering Institute.

| Part | Question | Example |
|---|---|---|
| Source | Who or what causes it? | Patients |
| Stimulus | What arrives or happens? | 500 slot searches per second |
| Environment | Under which conditions? | Monday peak, one app instance down |
| Artifact | Which part is affected? | Search API and database |
| Response | What should happen? | Results are returned |
| Response measure | How do we judge it? | p95 ≤ 300 ms, errors < 0.1% |

The environment is the part people forget. "p95 under 300 ms" on a quiet system with 100 rows proves almost nothing.

### 4.5 A scenario catalog

| Attribute | Scenario |
|---|---|
| Performance | At 580 total RPS with 12 months of data, booking p95 ≤ 300 ms at the load balancer |
| Scalability | With 10× clinics, the same latency target holds by adding app instances and database capacity, without redesigning the API |
| Availability | Over 30 days, at least 99.9% of valid booking requests succeed |
| Recoverability | After loss of the database primary, booking resumes within 30 minutes (RTO) and at most 5 minutes of confirmed writes are lost (RPO) |
| Reliability | Under 100 simultaneous attempts on one slot, exactly one succeeds |
| Security | A staff member of clinic A requesting clinic B's appointment gets "not found", and the attempt is logged |
| Modifiability | A new notification channel is added by one engineer in under 3 days without changing booking rules |
| Operability | On-call can identify which dependency is causing booking errors within 10 minutes |

These numbers are **illustrative targets**, not standards.

The recoverability row raises a real conflict: losing 5 minutes of *confirmed* bookings may be unacceptable to clinics. If the business says zero, the replication design and write latency change. That conversation is architecture.

For a checklist of attributes you might forget, ISO/IEC 25010:2023 defines nine product quality characteristics: functional suitability, performance efficiency, compatibility, interaction capability, reliability, security, maintainability, flexibility and safety. Use it to find gaps, not as a list you must fill.

### 4.6 Measuring precisely

A measure needs five things: **indicator, threshold, population, window and measurement point**.

> 95% (threshold share) of successful booking requests (population) complete in ≤ 300 ms (indicator), over rolling 30 days (window), measured at the load balancer (point).

- **Percentiles:** p95 and p99 show the slow tail. Do not average percentiles from several servers; compute from the combined data or mergeable histograms.
- **Measurement point:** server time excludes the user's network and rendering. A fast API can feel slow.
- **Fast failures:** report latency of successes and error rate separately, or instant errors flatter your latency.
- **Time-based vs request-based availability:** 99.9% of 30 days allows 43.2 minutes of full outage. With 300 million requests in that period, 99.9% success allows 300,000 failed requests, wherever they occur.

| Term | Meaning |
|---|---|
| SLI | The measured indicator |
| SLO | The internal target for it |
| SLA | A promise to a customer, with consequences if missed |

An SLA is normally looser than the SLO, leaving a margin. Lesson 68 goes deeper.

### 4.7 Targets differ by operation

"The system needs 99.99% and strong consistency" is usually too coarse.

| Operation | Freshness | Availability need | If degraded |
|---|---|---|---|
| Create booking | Must check current data | High | Refuse clearly; never guess |
| Search slots | A few seconds stale may be fine | High | Serve slightly old results; recheck at booking |
| Send confirmation | Minutes are fine | Eventually | Queue and retry |
| Monthly report | Hours are fine | Low | Run later |

This table permits a cache for search later, while keeping booking strict.

## 5. Prioritizing: the utility tree

You cannot maximize everything. Rate each scenario by **business importance** and **technical difficulty** (High, Medium, Low).

```mermaid
flowchart TD
  U[Utility of the booking system]
  U --> R[Reliability]
  U --> P[Performance]
  U --> S[Security]
  U --> M[Modifiability]
  R --> R1["No double booking (H, M)"]
  R --> R2["Zero lost confirmed bookings on region loss (M, H)"]
  P --> P1["Search p95 300 ms at peak (H, M)"]
  S --> S1["Tenant isolation (H, M)"]
  M --> M1["New notification channel in 3 days (L, L)"]
```

- **High importance, high difficulty:** design and prototype first.
- **High importance, lower difficulty:** must do; protect with tests.
- **Low importance, high difficulty:** negotiate or defer.

Pick the **three to five** scenarios that drive the architecture. These are the *architecturally significant requirements*: change them and the structure would change.

## 6. Worked example: from one sentence to a brief

**Request:** "We need patients to book online. It has to be rock solid."

**Clarification (simulated):**

| Question | Answer |
|---|---|
| What does "rock solid" protect against? | "Double bookings and patients arriving to find nothing." |
| Downtime on Monday morning? | "Reception is swamped. Very bad." |
| At night? | "An annoyance." |
| Can a confirmation email be late? | "A few minutes is fine. Never is not." |
| Team and date? | "Four engineers, three months." |

**Brief:**

```markdown
## Goal
Cut reception calls for scheduling. Baseline and target: to be measured (owner: operations).

## In scope
Search, book, reschedule, cancel, confirmation email.

## Non-goals (v1)
Payments, video visits, native apps.

## Drivers
1. No overlapping appointments, including under concurrency.
2. A clinic never sees another clinic's data.
3. 99.9% successful booking requests over 30 days.
4. p95 <= 300 ms for search and booking at assumed peak.
5. A committed booking's confirmation is eventually sent, or flagged for staff.

## Constraints
4 engineers; 3 months; TypeScript; AWS.

## Assumptions to verify
Peak factor 5; 100 appointments per clinic per day.

## Open questions
Acceptable data loss (RPO)? Data residency? Budget ceiling?
```

Notice what changed: "rock solid" became correctness, isolation, availability and delivery, each testable. Open questions are visible instead of silently decided by a developer.

## 7. Implementation: making requirements executable

A check that runs automatically is often called a **fitness function**.

### 7.1 Load target (k6)

```js
import http from 'k6/http';

export const options = {
  scenarios: {
    search: {
      executor: 'constant-arrival-rate',
      rate: 500, timeUnit: '1s', duration: '10m',
      preAllocatedVUs: 200, maxVUs: 1000,
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
    dropped_iterations: ['count==0'],
  },
};

export default function () {
  http.get(`${__ENV.BASE_URL}/slots?practitionerId=${__ENV.PRACTITIONER_ID}&date=2027-01-04`);
}
```

A fixed arrival rate keeps sending at 500/s even when the system slows. A fixed number of looping users would send less, hiding the problem. Dropped iterations mean the generator did not reach the intended load. Run it against a test environment with realistic data.

### 7.2 Isolation rule

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('clinic A cannot read an appointment of clinic B', async () => {
  const res = await fetch(`${process.env.BASE_URL}/appointments/${process.env.CLINIC_B_APPOINTMENT}`, {
    headers: { Authorization: `Bearer ${process.env.CLINIC_A_TOKEN}` },
  });
  assert.equal(res.status, 404);
});
```

One test proves one path. Also check lists, updates, exports and background jobs. Make sure the appointment exists and clinic B *can* read it, or the test passes for the wrong reason.

### 7.3 Production measurement

```sql
SELECT
  percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)
    FILTER (WHERE status < 400)                               AS p95_success_ms,
  1 - count(*) FILTER (WHERE status >= 500)::numeric
      / NULLIF(count(*), 0)                                   AS success_ratio
FROM request_log
WHERE route = 'POST /appointments'
  AND at >= now() - interval '30 days';
```

This illustrates the definition. At scale you would use a metrics system. Note the choice made here: a 409 "slot taken" is correct behavior, not a failure. It also misses requests that never reached the application, which is why the measurement point matters.

## 8. Trade-off analysis

| Raise this target | Likely design pressure | Cost |
|---|---|---|
| 99.9% → 99.99% (43.2 → 4.3 min/30 days) | Automated failover, redundancy everywhere, safer releases | Infrastructure, on-call maturity, slower change |
| RPO 5 min → 0 | Wait for a second copy before confirming | Write latency; writes may block if the copy is unreachable |
| Search fresh → 30 s stale allowed | Caching becomes possible | Gains speed, adds invalidation rules |
| Latency 300 → 50 ms globally | Data and compute near users | Multi-region complexity |

| Approach | Strength | Weakness |
|---|---|---|
| Large requirements document up front | Useful for contracts and regulation | Goes stale; assumptions stay hidden |
| Stories only | Fast, user-focused | Qualities get forgotten |
| Stories plus a short list of quality scenarios | Light and testable | Needs regular review |

The third is my recommendation for a team of your scenario's size.

## 9. Failure scenarios

| What goes wrong | Consequence | Prevention |
|---|---|---|
| Average used as the target | 5% of users suffer unseen | Percentiles |
| "100% availability" | Unbounded cost, no room to change | State tolerable failure |
| Peak never discussed | Collapse on the first busy Monday | Environment in each scenario |
| Implicit requirement missed (audit, deletion, export) | Expensive redesign | Ask compliance and support |
| Assumption hardens into fact | Wrong capacity or schema | Owner and check date |
| Target met, goal missed | Fast system, calls unchanged | Measure the business outcome |

## 10. Production considerations

- Keep the brief and scenarios in the repository; review them when load, customers or law change.
- Give every target an owner and a dashboard or test. Otherwise it is a hope.
- Decide in advance what happens when a target is missed.
- State cost next to each demanding target, so the business chooses knowingly.

## 11. Common mistakes

1. Writing solutions as requirements ("must use microservices").
2. Using "fast", "scalable", "secure" or "user-friendly" without a measure.
3. One availability number for every feature.
4. Ignoring non-goals.
5. Inventing numbers and presenting them as facts.
6. Requirements gathered once and never revisited.

## 12. Practical exercises

**Level 1**

1. Classify: "Use Redis"; "Invoices are kept for 5 years"; "Exports finish in 2 minutes"; "Only one DevOps engineer"; "Most users are on mobile".
2. Find what is missing: "The API responds in under 200 ms 99% of the time."

**Level 2**

{:start="3"}
3. Turn these into six-part scenarios: "Uploads should be reliable"; "It should be easy to add payment providers".
4. A service receives 40 million requests in 30 days with a 99.95% success SLO. How many may fail? How many minutes of full outage would a 99.95% time-based target allow?
5. Write five questions for a product manager who asks for "real-time notifications".

**Level 3**

{:start="6"}
6. Sales promises a customer 99.99%. Your request path needs three components at 99.95% each. Show the problem and give the options you would present.
7. Review and rewrite: "The platform must be highly available, infinitely scalable, strongly consistent everywhere, and cheap."

**Level 4**

{:start="8"}
8. Write a one-page brief with five scenarios for a product you have built. Mark every number as measured or assumed. This begins project P0.

## 13. System design questions

1. Which two of the booking drivers would you relax first under a smaller budget, and who must agree?
2. Search may be 30 s stale. What happens when a patient picks a taken slot, and what should they see?
3. What changes if confirmed bookings may never be lost?
4. A large hospital signs with 20× the daily appointments of an average clinic. Which assumptions break?

## 14. Interview preparation

1. "Design a notification system." — *Spend the first minutes on users, delivery expectations, scale and priorities; state assumptions and proceed.*
2. "What availability would you target?" — *Tie it to the cost of failure per operation.*
3. "Performance and consistency conflict. Which wins?" — *Answer per operation, with the user consequence.*
4. "How do you handle a stakeholder who wants everything?" — *Show priced options and ask them to rank.*

Practice habit: say "I will assume X; if that is wrong, Y changes."

## 15. Key takeaways

- Trace goals to requirements, decisions and evidence.
- Ask about the consequences of failure, not for percentiles.
- A scenario needs conditions and a measurable response.
- Targets belong to operations, not to "the system".
- A few significant requirements drive the architecture.
- Separate facts, assumptions, constraints and preferences.
- Automate verification where you can.

## 16. References

- Len Bass, Paul Clements and Rick Kazman, *Software Architecture in Practice*, 4th ed.: quality attributes and scenarios.
- SEI, [Quality Attribute Workshop material](https://www.sei.cmu.edu/documents/2542/2018_010_001_513488.pdf).
- [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html), product quality model.
- Google SRE book, [Service Level Objectives](https://sre.google/sre-book/service-level-objectives/).
- [arc42 quality: specifying quality requirements](https://quality.arc42.org/articles/specify-quality-requirements).
- [Grafana k6 documentation](https://grafana.com/docs/k6/latest/).

**Source types:** scenarios, utility trees and ISO 25010 are established methods and standards; all booking targets are assumptions for teaching; prioritization advice is a recommendation.

---

**Next:** Lesson 3 — Back-of-the-envelope estimation.
