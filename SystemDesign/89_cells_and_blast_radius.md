---
layout: default
title: "Lesson 89 — Cell-based architecture and blast radius"
---
# Lesson 89 — Cell-based architecture and blast radius

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 88](88_data_and_scale_patterns.md)

**Phase:** 9 · **Prerequisites:** Lessons 29, 64 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. Why are replicas not fully independent?
2. What is a bulkhead?
3. What makes a shard hot?

<details markdown="1"><summary>Answers</summary>

1. They can share code, configuration, data, dependencies and zones.
2. A limit that isolates resources so one failure cannot consume everything.
3. A disproportionate share of traffic or data for one key or range.
</details>

## 1. Learning objectives

You will be able to:

- measure blast radius as a fraction of customers or requests;
- explain a cell and what must not be shared;
- design routing and tenant placement;
- compare cells, shards, regions and shuffle sharding;
- decide when cells are not worth it.

## 2. Context and intuition

Redundancy protects against a machine failing. It does little against a bad deploy, a poisonous request or a runaway tenant, because every replica receives the same thing. A **cell** is a complete, independent copy of the service that serves only some customers. Like separate compartments in a ship, a leak stays in one.

```mermaid
flowchart TB
  U[Clinic request] --> R[Thin cell router]
  M[(Tenant to cell map)] --> R
  R --> C1
  R --> C2
  subgraph C1[Cell 1]
    A1[API + workers] --> D1[(DB)]
    A1 --> Q1[Queue]
  end
  subgraph C2[Cell 2]
    A2[API + workers] --> D2[(DB)]
    A2 --> Q2[Queue]
  end
  CP[Control plane: create cells, move tenants, deploy] --> C1
  CP --> C2
  CP --> M
```

**Failure points:** the router and its map are shared, so keep them simple, cached and able to run when the control plane is down. An external provider, identity system or global database also crosses every cell.

## 3. Technical foundations

- **Partition key:** usually the tenant. Most requests must be answerable inside one cell.
- **Capacity:** give each cell a tested maximum. Grow by adding cells, not by growing one without limit.
- **Deployment:** one cell, wait, then more.
- **Placement:** a mapping table lets you pin a large clinic or move one.
- **Cross-cell work:** reports, global uniqueness and search need events or a separate pipeline.

| Term | Splits | Main purpose |
|---|---|---|
| Shard | data | scale storage and writes |
| Cell | the whole stack for some tenants | contain failures |
| Region | geography | latency, disaster, residency |
| Shuffle shard | each tenant gets its own subset of resources | limit who shares a failure |

## 4. Implementation lab

A simulation of placement, not of real servers.

```js
import { createHash } from 'node:crypto';
const h = (s) => createHash('sha256').update(s).digest().readUInt32BE(0);
const clinics = Array.from({ length: 2000 }, (_, i) => `clinic-${i + 1}`);
const pct = (n) => `${((100 * n) / clinics.length).toFixed(1)}%`;

// 1. One poison clinic takes down whatever it runs on
console.log('clinics hit when one clinic crashes its servers');
console.log('  one shared fleet         ', pct(2000));
for (const cells of [4, 10]) {
  const of = (c) => h(c) % cells;
  console.log(`  ${String(cells).padStart(2)} cells                 `, pct(clinics.filter((c) => of(c) === of('clinic-42')).length));
}
// shuffle sharding: 8 workers, each clinic gets 2; a client can retry on the other
const pairs = [];
for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) pairs.push([a, b]);
const shard = (c) => pairs[h(c) % pairs.length];
const bad = new Set(shard('clinic-42'));
const hit = clinics.map((c) => shard(c).filter((w) => bad.has(w)).length);
console.log(`  shuffle shard, fully down  ${pct(hit.filter((n) => n === 2).length)} (${pairs.length} possible pairs)`);
console.log(`  shuffle shard, half down   ${pct(hit.filter((n) => n === 1).length)}`);

// 2. Why a plain hash is a poor cell router when cells are added
const moved = clinics.filter((c) => h(c) % 4 !== h(c) % 5).length;
console.log(`\nadding a 5th cell with hash % n moves ${pct(moved)} of clinics`);
const table = new Map(clinics.map((c) => [c, h(c) % 4]));
console.log(`with a mapping table it moves    ${pct(0)} until you choose to migrate`);

// 3. A bad deploy, one cell at a time
let healthy = true, updated = 0;
for (const cell of [0, 1, 2, 3]) {
  updated = [...table.values()].filter((v) => v <= cell).length;
  healthy = false; // the health gate fails on the first cell
  if (!healthy) break;
}
console.log(`\nbad release stopped after cell 0: ${pct(updated)} exposed`);
```

Output:

```
clinics hit when one clinic crashes its servers
  one shared fleet          100.0%
   4 cells                  25.5%
  10 cells                  10.3%
  shuffle shard, fully down  4.0% (28 possible pairs)
  shuffle shard, half down   43.1%

adding a 5th cell with hash % n moves 79.0% of clinics
with a mapping table it moves    0.0% until you choose to migrate

bad release stopped after cell 0: 25.5% exposed
```

Read it:

- Cells turn a total outage into a fraction; more cells give a smaller fraction and more to operate.
- With shuffle sharding, few clinics share **both** workers with the bad one. Others share one and survive **only if** clients retry elsewhere and the poison does not follow the retry. It suits stateless or replicated resources.
- `hash % n` moves most tenants when `n` changes. Moving a tenant moves data.
- The last line assumes a health gate that stops the rollout after the first cell. The lab only counts who was exposed; it does not implement the detection.

## 5. Moving a tenant

```mermaid
sequenceDiagram
  participant CP as Control plane
  participant S as Source cell
  participant T as Target cell
  participant M as Map
  CP->>T: copy snapshot
  S-->>T: stream later changes
  CP->>S: pause writes for this tenant
  CP->>T: wait until caught up and verify
  CP->>M: point tenant to target (new version)
  CP->>T: resume writes
  Note over S: keep read-only until retention ends
```

The source must reject writes after the switch, so a stale router cache cannot write to the old cell. This is fencing (Lesson 50). Jobs in the old queue need a plan too.

## 6. Failure scenario: the cells that fell together

Four cells exist, but all read a global configuration service on each request. It fails, and all four fail. Fix: cache the last good configuration, roll configuration out cell by cell like code, and test with that dependency removed.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| More, smaller cells | smaller blast radius | overhead per cell, less pooled capacity |
| Database per cell | real data isolation | migrations many times, cross-cell queries |
| Shared database, separate compute | cheaper | database remains a shared fate |
| Bulkheads in one deployment | simple first step | weaker isolation |

## 8. For your clinic SaaS

At 2,000 clinics and about 580 peak requests/s, full cells are probably **not justified**. Start with per-tenant rate limits, quotas, separate worker pools and gradual rollout. Reconsider when one failure's cost, contract terms, data residency or a tested scaling limit demands it. That is a judgment, to revisit with real incident data.

## 9. Production considerations and common mistakes

- Dashboards and alerts per cell, or a small cell's outage hides in global averages.
- Automate cell creation; hand-built cells drift.
- Mistakes: a smart router with business logic; shared database behind "cells"; deploying to all cells at once; no way to move a tenant.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** List what every tenant shares in a system you know.

**Level 2.** Change the lab to 16 workers and shard size 3, and explain the numbers.

**Level 3.** Design the router: map storage, caching, versioning and behavior when the map is unavailable.

**Level 4.** Write the decision for or against cells with cost, blast radius and triggers.

## 11. System design questions

1. One clinic is 30% of traffic. Where does it go?
2. How do you enforce a globally unique email across cells?
3. What is the blast radius of your deployment pipeline?

## 12. Interview preparation

Say what failure you are containing, what the partition key is, what stays global and how that global part survives. Offer the cheaper isolation steps first.

## 13. Key takeaways

- Measure the radius.
- A cell is complete and independent.
- Whatever is shared defines the real radius.
- Isolation costs capacity and operations.

## References

- [AWS: Reducing the scope of impact with cell-based architecture](https://docs.aws.amazon.com/wellarchitected/latest/reducing-scope-of-impact-with-cell-based-architecture/reducing-scope-of-impact-with-cell-based-architecture.html)
- [Amazon Builders' Library: shuffle sharding](https://aws.amazon.com/builders-library/workload-isolation-using-shuffle-sharding/)
- [Azure: Deployment Stamps pattern](https://learn.microsoft.com/azure/architecture/patterns/deployment-stamp)

**Source types:** cell and stamp designs are published vendor guidance; the recommendation for the clinic SaaS is personal judgment; the lab is a placement simulation that was run.

**Next:** Lesson 90 — Case study: booking and reservation.
