---
layout: default
title: "Lesson 83 — Review 8: deployment architecture defense"
---
# Lesson 83 — Review 8: deployment architecture defense

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 82](82_releases_and_migrations.md)

**Phase:** 8 (review) · **Covers:** Lessons 76–82 · **Study time:** 5–6 hours, plus the project

## 1. Purpose and objectives

No new theory. You will retrieve the phase from memory, price a design in money and people, debug a failed release and defend a platform choice. After this you should be able to:

- justify the smallest platform that meets the requirements;
- estimate availability and state the assumptions behind it;
- include operational labor in cost;
- answer a reviewer who prefers a bigger design.

## 2. Part A — Rapid recall (30 minutes, closed book)

1. What isolates a container, and what does it share with the host?
2. What does a controller do?
3. What happens when a readiness probe fails? A liveness probe?
4. What does a memory limit do when exceeded?
5. What makes a subnet private?

<details markdown="1"><summary>Answers 1–5</summary>

1. Namespaces and cgroups limit what it sees and uses; it shares the kernel.
2. Compares desired and actual state repeatedly and acts on the difference.
3. Readiness: removed from Service traffic. Liveness: the container is restarted.
4. The container can be killed for running out of memory.
5. No direct route to an internet gateway.
</details>

{:start="6"}
6. Security group versus network ACL?
7. Why use a role for a workload?
8. What happens when queue work outlasts the visibility timeout?
9. Why does `sensitive` not protect Terraform state?
10. Why build once?

<details markdown="1"><summary>Answers 6–10</summary>

{:start="6"}
6. A security group is stateful and attached to resources; an ACL is stateless and applies to a subnet.
7. Temporary credentials, no stored key, permissions tied to identity.
8. The message can be delivered again while the first attempt is still running.
9. It hides output; the value is still stored.
10. What was tested is what runs.
</details>

{:start="11"}
11. Name the three steps of a safe schema change.
12. What does `lock_timeout` prevent?
13. Which release comes first: the one that reads a new value, or the one that writes it?
14. *(Phase 7)* What is a retry budget for?
15. *(Phase 5)* Why is an outbox needed?

<details markdown="1"><summary>Answers 11–15</summary>

{:start="11"}
11. Expand, migrate, contract.
12. DDL waiting indefinitely and queueing other queries behind it.
13. The one that reads it.
14. To stop retries from multiplying load during a failure.
15. To record the state change and the intent to publish in one transaction.
</details>

## 3. Part B — Drill: availability and cost (60 minutes)

Predict the results before reading the output.

```js
// Every number here is an assumption for practice, not a vendor price or SLA.
const serial = (...a) => a.reduce((x, y) => x * y, 1);
const redundant = (a, n) => 1 - (1 - a) ** n; // assumes independent failures
const show = (name, a) => console.log(name.padEnd(30), (a * 100).toFixed(3) + '%',
  `${((1 - a) * 43200).toFixed(0).padStart(3)} min/30d`);

const lb = 0.9999, apiOne = 0.995, db = 0.9995, auth = 0.999;
show('one API task', serial(lb, apiOne, db));
show('two API tasks', serial(lb, redundant(apiOne, 2), db));
show('three API tasks', serial(lb, redundant(apiOne, 3), db));
show('two tasks + remote auth call', serial(lb, redundant(apiOne, 2), db, auth));

const rate = 60; // cost units per engineer hour
console.log();
for (const [name, infra, hours] of [
  ['managed containers, one region', 900, 16],
  ['Kubernetes, one region', 1300, 60],
  ['two regions, warm standby', 2400, 90]]) {
  console.log(name.padEnd(30), 'infra', String(infra).padStart(4), '+ people', String(hours * rate).padStart(4),
    '=', infra + hours * rate);
}
```

```
one API task                   99.440% 242 min/30d
two API tasks                  99.938%  27 min/30d
three API tasks                99.940%  26 min/30d
two tasks + remote auth call   99.838%  70 min/30d

managed containers, one region infra  900 + people  960 = 1860
Kubernetes, one region         infra 1300 + people 3600 = 4900
two regions, warm standby      infra 2400 + people 5400 = 7800
```

```mermaid
flowchart LR
  U[User] --> LB[Load balancer] --> A[API tasks, redundant] --> D[(Database)]
  A -. synchronous .-> AU[Remote auth]
```

What to notice:

- One task misses a 99.9% target (43 minutes). A second task helps a lot; a third adds almost nothing because **other parts now dominate**.
- One more synchronous dependency breaks the target.
- The independence assumption is optimistic. A bad deploy or a full connection pool fails all tasks together.
- In this example people cost more than the difference in infrastructure. Change the hours and see when the order changes.

**Questions.** (1) Which assumption would you measure first? (2) How could login survive an auth outage safely? (3) What would a second region need to improve besides this arithmetic?

<details markdown="1"><summary>Discussion</summary>

1. The one the result is most sensitive to and you know least, often dependency availability or deploy-caused failures.
2. Verify tokens locally with cached signing keys and short expiry, so existing sessions do not call the provider on each request. New logins still depend on it, and revocation becomes slower.
3. Data replication with a stated RPO, a tested failover, routing, capacity in the standby and someone able to decide.
</details>

## 4. Part C — Incident simulation: the bad release (60 minutes)

Evidence, in order:

| Time | Signal |
|---|---|
| 14:00 | New version at 5% of clinics; error rate unchanged |
| 14:20 | Raised to 50% |
| 14:26 | p99 latency of all clinics rises, old version included |
| 14:28 | Database connections near the maximum |
| 14:29 | A migration from the release pipeline shows as waiting |
| 14:31 | Someone proposes rolling back the application |

Write your answers first: what do you do at 14:31, what is the likely cause, and why did the canary not show it?

<details markdown="1"><summary>Discussion</summary>

- **Contain first.** Inspect blocking sessions, cancel the waiting migration, and stop the rollout. A rollback of the application alone does not remove a queued DDL statement.
- **Likely cause:** DDL waiting behind a long transaction, with other queries queued behind the DDL (Lesson 82). Confirm with `pg_stat_activity` and `pg_blocking_pids`; the timing is a hint, not proof.
- **Why the canary missed it:** the database is shared, so the effect is not limited to the canary group. Canary analysis by version cannot isolate it.
- **Fixes:** migrations as a separate step with `lock_timeout`, alerts on lock waits, limits on long transactions, and overall service metrics in the abort criteria.
</details>

## 5. Review milestone M8 — defend the smallest platform

Write two pages, then argue against a reviewer. Use these requirements: 2,000 clinics, 580 peak requests/s, 99.9%, p95 300 ms, a team of five, no dedicated platform engineer.

| Section | Must contain |
|---|---|
| Requirements | numbers, and which are assumed |
| Design | diagram with failure points |
| Availability | calculation and its weak assumptions |
| Cost | infrastructure and people |
| Delivery | pipeline, migration and rollback plan |
| Rejected options | Kubernetes, multi-region, functions, and why |
| Change triggers | what measurement would change your mind |

Answer these objections: "Kubernetes is the standard." "We need two clouds." "A second region is cheap." "Staging proves it is safe."

**Scoring** (0–2 each, pass at 10 of 14): one point for stating it, two for supporting it with a number, failure case or test.

## 6. Phase 8 project (P8)

Deploy the booking system to AWS with Terraform, CI/CD, a canary release and a cost estimate. Build in steps:

1. Cost estimate with the provider's calculator, and a budget alarm **before** creating resources.
2. Network, registry and remote state.
3. API, worker, database and queue.
4. Pipeline with OIDC and promotion by digest.
5. Canary with written abort criteria; practice a reversal.
6. Restore the database from a backup.
7. Destroy the environment and check that nothing is still billed.

Cloud resources cost money; free allowances have limits. If you prefer not to spend, deliver the Terraform plan review, a local Compose version and the estimate, and say clearly what was not deployed.

**Evidence to send:** repository, plan output without secrets, pipeline run, canary record, restore timing, cost estimate.

## 7. Common weaknesses to check

- A diagram with no failure points.
- Availability multiplied without questioning independence.
- Cost without people, data transfer, logs or a standby.
- A rollback plan that ignores the database.
- Tools named before requirements.

## 8. Interview preparation

Start with the simplest design that meets the numbers. Say what it cannot do, and which signal would make you change it. A reviewer is testing your reasons, not your list of services.

## 9. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Part A again, only the misses |
| In 1 week | Redraw the M8 diagram from memory |
| In 3 weeks | Explain expand–migrate–contract aloud |
| In 2 months | Revisit the change triggers with new numbers |

## 10. Key takeaways

- The smallest platform that meets the requirements is a strong default.
- The weakest dependency often sets availability.
- People are part of the cost.
- Shared state defeats release isolation.

## 11. Further reading

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Google SRE Book: Release engineering](https://sre.google/sre-book/release-engineering/)
- [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)

**Source types:** all availability figures, prices and hours are invented practice assumptions; the arithmetic was run; the incident is fictional; the platform advice is judgment.

**Next:** Lesson 84 — Service boundaries, data ownership and independent deployment.
