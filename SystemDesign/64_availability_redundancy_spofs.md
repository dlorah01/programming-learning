---
layout: default
title: "Lesson 64 — Availability math, redundancy, failure domains and SPOFs"
---
# Lesson 64 — Availability math, redundancy, failure domains and SPOFs

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 63](63_review_6_lost_duplicated_messages.md)

**Phase:** 7 — Reliability, observability and security · **Prerequisites:** Lessons 3 and 44 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. What is a gray failure?
<details markdown="1"><summary>Answer</summary>Partial breakage that health checks miss (Lesson 44).</details>

{:start="2"}
2. Why separate zones for consensus voters?
<details markdown="1"><summary>Answer</summary>So one zone loss cannot remove the majority (Lesson 49).</details>

{:start="3"}
3. What did moving email behind an outbox do to the booking request?
<details markdown="1"><summary>Answer</summary>Removed the provider from its critical path (Lesson 54).</details>

## 1. Learning objectives

You will be able to:

- Convert availability targets into downtime.
- Combine components in series and parallel, and know when the formulas lie.
- Identify failure domains and single points of failure.
- Set a realistic target and name its cost.

## 2. Context

"We need five nines" is easy to say. It allows about 26 seconds per 30 days, less than many single deploys or human reactions.

## 3. Intuition

A chain breaks if any link breaks. Two ropes side by side hold if either holds, unless both are tied to the same rotten beam.

## 4. Technical foundations

### 4.1 Definitions

**Availability** = good time / total time, or better, **successful requests / valid requests**, which counts partial outages. It also equals MTBF / (MTBF + MTTR) in the simple repair model, so faster **recovery** raises it as much as fewer failures.

| Availability | Downtime per 30 days | Per year (365 days) |
|---|---|---|
| 99% | 7.2 h | 3.65 days |
| 99.9% | 43.2 min | 8.76 h |
| 99.95% | 21.6 min | 4.38 h |
| 99.99% | 4.3 min | 52.6 min |
| 99.999% | 26 s | 5.3 min |

**Reliability** is doing the right thing: a system that answers quickly with wrong data is available and unreliable. **Durability** is not losing data; it is a separate target.

### 4.2 Combining

- **Series** (all required): multiply. `A × B × C`
- **Parallel** (any one suffices): `1 − (1 − A)ⁿ`, **if failures are independent** and switching is instant and perfect.

Both conditions are usually false to some degree.

### 4.3 Failure domains

A failure domain is what fails together.

```mermaid
flowchart TB
  subgraph Region
    subgraph ZoneA["Zone A"]
      A1["API"] --- D1[("Primary")]
    end
    subgraph ZoneB["Zone B"]
      A2["API"] --- D2[("Standby")]
    end
  end
  LB["Load balancer"] --> A1
  LB --> A2
  D1 -- replication --> D2
  CFG["Shared config, secrets, DNS, certificates, deploy pipeline"] -.-> A1
  CFG -.-> A2
  CFG -.-> D1
```

Responsibilities: the balancer spreads traffic; zones separate power and network; the standby takes over. Failure points: the dotted box. It is **not** redundant at all, and neither are your code, your schema or your cloud account.

A **single point of failure** is anything whose loss stops the service. Include people ("only one person can restore") and external services.

**Static stability:** keep working through a failure without needing to create resources or call a control plane at that moment. That means capacity already running in the surviving zones.

## 5. Example: capacity for zone loss

Assume peak needs 6 instances. With 2 zones, surviving one needs 6 in each: **12**. With 3 zones, 3 in each: **9**. Redundancy costs less with more domains, if your database and other dependencies also span them.

## 6. Lab

```js
// All component figures are ASSUMED. Replace them with your own measurements and provider terms.
const series = (...a) => a.reduce((p, x) => p * x, 1);
const parallel = (a, n) => 1 - (1 - a) ** n;                 // only if failures are independent
const min30 = (a) => ((1 - a) * 30 * 24 * 60).toFixed(1);
const show = (name, a) => console.log(`${name.padEnd(46)} ${(a * 100).toFixed(4)}%  ${min30(a).padStart(6)} min/30 d`);

const lb = 0.9999, api = 0.995, db = 0.999, sms = 0.995;
show('one of each, SMS inline', series(lb, api, db, sms));
show('3 API instances, SMS inline', series(lb, parallel(api, 3), db, sms));
show('3 API instances, SMS via outbox', series(lb, parallel(api, 3), db));
show('plus database standby (independent, ideal)', series(lb, parallel(api, 3), parallel(db, 2)));

// A shared cause (bad deploy, config, expired certificate) hits every replica at once.
const common = 0.999;
show('same, with a 0.1% common-cause unavailability', series(common, lb, parallel(api, 3), parallel(db, 2)));
for (const n of [1, 2, 3, 6]) show(`  ${n} API instance(s), with common cause`, series(common, parallel(api, n)));

const mttr = (mtbfHours, mttrMin) => mtbfHours / (mtbfHours + mttrMin / 60);
show('fails every 30 days, repaired in 60 min', mttr(720, 60));
show('fails every 30 days, repaired in 5 min', mttr(720, 5));
```

Predict, then run `node avail.mjs`:

```text
one of each, SMS inline                        98.8936%   478.0 min/30 d
3 API instances, SMS inline                    99.3905%   263.3 min/30 d
3 API instances, SMS via outbox                99.8900%    47.5 min/30 d
plus database standby (independent, ideal)     99.9899%     4.4 min/30 d
same, with a 0.1% common-cause unavailability  99.8899%    47.6 min/30 d
  1 API instance(s), with common cause         99.4005%   259.0 min/30 d
  2 API instance(s), with common cause         99.8975%    44.3 min/30 d
  3 API instance(s), with common cause         99.9000%    43.2 min/30 d
  6 API instance(s), with common cause         99.9000%    43.2 min/30 d
fails every 30 days, repaired in 60 min        99.8613%    59.9 min/30 d
fails every 30 days, repaired in 5 min         99.9884%     5.0 min/30 d
```

- Four dependencies in series are worse than the weakest one.
- Removing the SMS provider from the request path helped more than adding API instances alone.
- With a shared cause, the third to sixth instance changed **nothing**: the ceiling is the common failure.
- Cutting repair time from 60 to 5 minutes mattered more than many hardware changes would.

These inputs are invented. The method transfers; the percentages do not. Provider SLAs are contracts about compensation, not measurements of what you will get.

**Extend:** add imperfect failover: the standby takes 2 minutes and fails to take over 5% of the time. Recompute.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Multi-zone | Survives a zone | Standby cost, cross-zone latency and traffic |
| Multi-region | Survives a region | Large complexity and data trade-offs (Lesson 47) |
| Fewer dependencies | Higher ceiling | Less functionality or more caching |
| Faster recovery | Cheaper than redundancy in many cases | Automation and drills |

## 8. Failure scenarios

| Scenario | Why redundancy did not help | Mitigation |
|---|---|---|
| Bad deploy | All replicas got it | Staged rollout, fast rollback |
| Expired certificate | Shared | Automated renewal and expiry alerts |
| Zone loss, survivors overloaded | Capacity not reserved | Static stability, shedding (next lesson) |
| Untested failover | Standby misconfigured | Regular drills |
| Data corruption | Replicated faithfully | Point-in-time recovery (Lesson 28) |

## 9. Production considerations

- For the clinic SaaS, a 99.9% target with multi-zone deployment is a reasonable starting assumption; confirm it against what clinics actually need.
- List dependencies and mark each **hard** or **soft**.
- Record the measured failover and restore times.
- Review SPOFs after every architecture change.

## 10. Common mistakes

- Multiplying independent probabilities for replicas of the same software.
- Quoting a provider's SLA as your availability.
- Ignoring planned maintenance and partial outages.
- Buying redundancy while recovery takes hours.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Compute allowed downtime for 99.95% over 30 days.

**Level 2 — Apply.** A request needs services of 99.95%, 99.9% and 99.99%. What is the ceiling, and which change helps most?

**Level 3 — Explore.** Draw your current project's dependency graph, mark SPOFs and remove one on paper with its cost.

**Level 4 — Architect.** Propose targets for booking, reminders and reporting, with design and cost differences.

## 12. System design questions

1. Which failures would take down both zones at once?
2. What still works if the database is read-only?
3. What would 99.99% require that 99.9% does not?

## 13. Interview preparation

**"Make this highly available."** Ask for the target and what "available" means. Find SPOFs, add redundancy across named failure domains, then discuss detection, failover, capacity and common causes.

## 14. Key takeaways

- Series dependencies lower the ceiling.
- Parallel math assumes independence.
- Shared change and configuration limit real availability.
- Recovery speed is a design choice.

## 15. References

- Google SRE book, availability table: https://sre.google/sre-book/availability-table/
- AWS whitepaper, Availability and Beyond: https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/availability-and-beyond-improving-resilience.html
- Amazon Builders' Library, static stability: https://aws.amazon.com/builders-library/static-stability-using-availability-zones/

**Source types:** the formulas are probability under stated assumptions. All component figures are invented. Targets and design advice are recommendations.

**Next:** Lesson 65 — Backoff, jitter, circuit breakers, bulkheads, load shedding and degradation.
