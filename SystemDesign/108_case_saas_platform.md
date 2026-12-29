---
layout: default
title: "Lesson 108 — Case study: multi-tenant SaaS platform"
---
# Lesson 108 — Case study: multi-tenant SaaS platform

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 107](107_saas_control_plane.md)

**Phase:** 11 · **Prerequisites:** Lesson 107 · **Study time:** 6 hours

## 0. Retrieval warm-up

1. What does the control plane do?
2. Why is check-then-count unsafe for quotas?
3. What can pooled connections leak?

<details markdown="1"><summary>Answers</summary>

1. Decides which tenants exist, their plan, placement and usage.
2. Concurrent requests all pass the check before any of them counts.
3. Session state, such as the current tenant setting.
</details>

## 1. Learning objectives

You will be able to:

- turn enterprise requirements into architecture decisions;
- place tenants of very different sizes;
- attribute cost per tenant;
- defend what you chose not to build.

## 2. The case

The clinic booking SaaS wants to sell to large chains. Assumed starting point: 2,000 clinics, 200,000 appointments a day, 580 peak RPS, a modular monolith, one PostgreSQL database, an outbox and workers, 99.9% availability and p95 of 300 ms.

A chain asks for: single sign-on and user provisioning, data stored in a chosen region, stronger isolation, audit export, 99.95% availability, a custom domain and a tested exit path.

**First move: question each requirement.** Is 99.95% contractual, and over which operations? Does residency cover backups, logs, email and support access? Is dedicated storage required, or evidence of isolation?

| Requirement | Decision | Evidence to show |
|---|---|---|
| SSO and provisioning | OIDC or SAML; [SCIM](https://www.rfc-editor.org/rfc/rfc7644) | deprovisioning test |
| Residency | regional data plane; tenant has a home region | data flow inventory |
| Isolation | pooled by default, dedicated database or cell as a tier | cross-tenant tests |
| Audit | export from append-only store | sample export |
| 99.95% | decide which journeys, then fund them | SLO reports |
| Exit | export and deletion workflow | a rehearsed run |

The error budget at 99.9% is 43.2 minutes in 30 days; at 99.95% it is 21.6. Halving it affects on-call, releases, failover and dependencies, so price it.

## 3. Architecture

```mermaid
flowchart TD
  U[Users] --> R[Global router:<br/>host to tenant to cell]
  IDP[Customer identity provider] --> CP[Control plane]
  CP --> CAT[(Tenant catalog)]
  R -- cached lookup --> CAT
  R --> C1[Shared cell, region A]
  R --> C2[Dedicated cell, region A]
  R --> C3[Shared cell, region B]
  C1 --> D1[(PostgreSQL + queue + workers)]
  C2 --> D2[(PostgreSQL + queue + workers)]
  C3 --> D3[(PostgreSQL + queue + workers)]
```

Every cell runs the same code and the same migrations. **Responsibilities:** the router only resolves and forwards; each cell owns its data; the control plane places and moves tenants. **Failure points:** the router and catalog are shared by all, so cache the mapping and keep the router simple. A catalog that holds names and hosts may itself be subject to residency rules.

## 4. Sizing, placement and cost lab

All inputs are assumptions. The 200 peak RPS cell limit is a planning figure to be replaced by a load test.

```js
// Assumed, not measured: tenant size follows a 1/rank^0.9 skew
const N = 2000, DAILY = 200_000, PEAK = 580, CELL_LIMIT = 200, DEDICATED = 0.03;
const w = Array.from({ length: N }, (_, i) => 1 / (i + 1) ** 0.9);
const total = w.reduce((a, b) => a + b, 0);
const tenants = w.map((x, i) => ({ id: i + 1, share: x / total }));
const top = (n) => tenants.slice(0, n).reduce((s, t) => s + t.share, 0);
const pct = (x) => (x * 100).toFixed(1) + '%';
console.log('largest tenant', pct(top(1)), '| top 20 (1% of tenants)', pct(top(20)), '| top 200', pct(top(200)));

// Placement: big tenants get their own cell, the rest go to the least loaded shared cell
const dedicated = tenants.filter((t) => t.share >= DEDICATED);
const shared = tenants.filter((t) => t.share < DEDICATED);
const need = Math.ceil((shared.reduce((s, t) => s + t.share, 0) * PEAK) / CELL_LIMIT);
const cells = Array.from({ length: need }, () => ({ load: 0, count: 0 }));
for (const t of shared) {
  const c = cells.reduce((a, b) => (b.load < a.load ? b : a));
  c.load += t.share * PEAK; c.count++;
}
console.log('\ndedicated cells:', dedicated.length, '| shared cells:', need);
dedicated.forEach((t) => console.log(`  tenant ${t.id}: ${(t.share * PEAK).toFixed(0)} peak RPS`));
cells.forEach((c, i) => console.log(`  shared ${i + 1}: ${c.count} tenants, ${c.load.toFixed(0)} peak RPS`));

// Cost per tenant: assumed monthly figures in USD
const FIXED = 9000, VARIABLE_PER_APPT = 0.004;
console.log('\ntenant rank | appointments/month | cost (equal fixed split) | cost (fixed split by usage)');
for (const rank of [1, 20, 500, 2000]) {
  const t = tenants[rank - 1], appts = t.share * DAILY * 30, v = appts * VARIABLE_PER_APPT;
  console.log(String(rank).padStart(11), '|', appts.toFixed(0).padStart(18), '|',
    (FIXED / N + v).toFixed(2).padStart(24), '|', (FIXED * t.share + v).toFixed(2).padStart(27));
}
console.log('\n30-day error budget: 99.9% =', (30 * 24 * 60 * 0.001).toFixed(1), 'min | 99.95% =', (30 * 24 * 60 * 0.0005).toFixed(1), 'min');
```

Output:

```
largest tenant 8.4% | top 20 (1% of tenants) 34.3% | top 200 63.2%

dedicated cells: 3 | shared cells: 3
  tenant 1: 49 peak RPS
  tenant 2: 26 peak RPS
  tenant 3: 18 peak RPS
  shared 1: 665 tenants, 162 peak RPS
  shared 2: 666 tenants, 162 peak RPS
  shared 3: 666 tenants, 162 peak RPS

tenant rank | appointments/month | cost (equal fixed split) | cost (fixed split by usage)
          1 |             501877 |                  2012.01 |                     2760.33
         20 |              33859 |                   139.93 |                      186.22
        500 |               1869 |                    11.97 |                       10.28
       2000 |                537 |                     6.65 |                        2.95

30-day error budget: 99.9% = 43.2 min | 99.95% = 21.6 min
```

Read it:

- 1% of tenants produce a third of the load. An average tenant describes nobody.
- The three dedicated cells are lightly loaded. Dedication here is a commercial or isolation choice, not a capacity need, so its price must cover the idle capacity.
- Splitting fixed cost equally or by usage changes the smallest tenant from 6.65 to 2.95. Allocation is a policy; state it. It also ignores the extra fixed cost of each dedicated cell, which should be charged to that tenant.
- Placement used current load only. Keep headroom for growth and for seasonal peaks.

## 5. Moving a tenant

1. Create the tenant in the target and copy a snapshot.
2. Apply ongoing changes until the lag is small.
3. Compare counts and checksums.
4. Stop writes for that tenant briefly, drain queues and apply the rest.
5. Switch the catalog, invalidate caches and reject writes at the old cell.
6. Keep the old data for a set period, then delete it.

Pending jobs, scheduled reminders, files and webhooks must move too. Once the new cell accepts writes, going back requires reverse replication.

## 6. Failure scenarios

| Failure | Effect | Response |
|---|---|---|
| Router or catalog down | everyone | cached mapping, redundant routers, static fallback |
| Bad release | every cell that received it | roll out cell by cell |
| One cell database down | its tenants | restore or fail over that cell |
| Identity provider down | that customer cannot log in | existing sessions, emergency access with audit |
| Migration fails in one cell | versions diverge | expand and contract, track version per cell |

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| One pool | simple, cheap | shared blast radius, weak enterprise story |
| Cells | contained failures, placement | fleet tooling and uneven load |
| Dedicated tier | isolation customers can see | cost and upgrade work |
| Multi-region active-active | lower recovery time | conflicts; not justified by these requirements |

**Recommendation:** first add strong tenant enforcement, per-tenant metrics, SSO and audit. Add cells when a contract or measured limit requires them. This order is my judgment, not a rule.

## 8. Production considerations and common mistakes

- Dashboards per cell and per tenant tier; synthetic booking in each cell.
- Restore one tenant and one cell, and time it.
- Mistakes: a fork per customer; promising an SLA above your dependencies; residency that forgets logs; cells that share one database; moving tenants by hand.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write the questions you would ask the chain about residency.

**Level 2.** Change the skew to 1.2 and re-run placement. What breaks?

**Level 3.** Write the runbook for moving one tenant, with abort points.

**Level 4.** Write a two-page proposal: decisions, cost, risks, what you refuse and why.

## 10. System design questions

1. The chain wants its own release schedule. What do you answer?
2. How would you prove one tenant cannot read another's data?
3. What changes if one tenant exceeds a whole cell?

## 11. Interview preparation

Clarify, estimate skew, choose an isolation model, show placement and movement, then failures and cost. Say what you would defer.

## 12. Key takeaways

- Enterprise requirements are claims you must be able to show.
- Tenant skew drives placement and price.
- Cells need automation before they pay off.
- Price a tighter SLO.

## References

- [AWS SaaS Lens](https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/saas-lens.html)
- [Azure multitenant architecture guidance](https://learn.microsoft.com/azure/architecture/guide/multitenant/overview)
- [SCIM protocol, RFC 7644](https://www.rfc-editor.org/rfc/rfc7644)
- [Google SRE book: service level objectives](https://sre.google/sre-book/service-level-objectives/)

**Source types:** cells and tiering are established patterns; tenant sizes, limits and prices are assumptions; residency obligations are legal questions for counsel; the lab is a model, not a load test.

**Next:** Lesson 109 — Inference, tokens, streaming, routing, caching and cost limits.
