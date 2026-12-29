---
layout: default
title: "Lesson 121 — Platforms, developer portals, cross-team dependencies and Conway's law"
---
# Lesson 121 — Platforms, developer portals, cross-team dependencies and Conway's law

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 120](120_rfcs_adrs_governance.md)

**Phase:** 12 · **Prerequisites:** Lesson 120 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. What makes a module boundary good?
2. What is a paved road?
3. Why name a decider?

<details markdown="1"><summary>Answers</summary>

1. It hides a decision and lets one owner change it without coordinating widely.
2. A supported, easy way that already follows the standards.
3. Otherwise discussion continues without a decision.
</details>

## 1. Learning objectives

You will be able to:

- apply Conway's law to boundaries;
- recognize costly team dependencies;
- decide when a platform team is justified;
- treat a platform as a product;
- say what a developer portal does and does not solve.

## 2. Context and intuition

[Conway observed in 1968](https://www.melconway.com/Home/Committees_Paper.html) that systems tend to mirror the communication structure of the organizations that design them. Boundaries in code and in teams push on each other.

Think of kitchens: if two cooks share one pan, the recipe design does not matter much.

```mermaid
flowchart TD
  subgraph Stream[Teams owning user journeys]
    B[Booking]
    BI[Billing]
  end
  subgraph Plat[Platform team]
    P[Templates, pipelines,<br/>telemetry, identity]
  end
  B -- self-service --> P
  BI -- self-service --> P
  B -- versioned contract --> BI
  PORTAL[Portal: catalog, owners, docs] --> B
  PORTAL --> P
```

**Failure points:** tickets to the platform team, a contract changed without notice, unowned shared components and a portal with stale data.

## 3. Technical foundations

### 3.1 Dependencies

A dependency costs most when it requires **waiting**: a meeting, a ticket or a coordinated release. Reduce it by moving ownership, publishing a stable contract, providing self-service or merging teams.

The "inverse Conway maneuver" shapes teams to encourage the architecture you want. A reorganization alone does not fix tangled data.

### 3.2 Team shapes

[Team Topologies](https://teamtopologies.com/key-concepts) describes stream-aligned, platform, enabling and complicated-subsystem teams, and ways they interact. It is a model to think with, not a law.

### 3.3 Platforms

A platform is a product whose users are developers. It needs users' problems, documentation, support, an SLO and a way to measure benefit, such as time from new service to first safe deploy. The [CNCF platforms white paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/) covers this.

With three teams and one monolith, a shared template and a part-time owner is usually enough. That is my judgment.

### 3.4 Developer portals

A portal shows the service catalog, ownership, documentation and templates. [Backstage](https://backstage.io/docs/overview/what-is-backstage) is one open-source example. It does not fix slow pipelines or missing owners, and it needs upkeep. Generate catalog facts from repositories where possible.

## 4. Dependency lab

Plain Node with an invented graph.

```js
// Ownership and runtime/build dependencies (invented)
const owner = { booking: 'A', reminders: 'A', billing: 'B', identity: 'C', reports: 'B', tenancy: 'C' };
const deps = [['booking','identity'], ['booking','tenancy'], ['reminders','booking'], ['billing','booking'],
  ['booking','billing'], ['reports','booking'], ['billing','tenancy'], ['reports','billing']];
const cross = deps.filter(([a, b]) => owner[a] !== owner[b]);
console.log(`cross-team dependencies: ${cross.length} of ${deps.length}`);
const pairs = {};
for (const [a, b] of cross) { const k = `team ${owner[a]} -> team ${owner[b]}`; pairs[k] = (pairs[k] ?? 0) + 1; }
console.log(pairs);
// team-level cycles
const g = {};
for (const [a, b] of cross) (g[owner[a]] ??= new Set()).add(owner[b]);
const cycles = new Set();
const walk = (n, path) => { for (const m of g[n] ?? []) {
  if (m === path[0]) cycles.add([...path].sort().join(' <-> '));
  else if (!path.includes(m)) walk(m, [...path, m]); } };
Object.keys(g).forEach((n) => walk(n, [n]));
console.log('team cycles:', [...cycles]);
```

Output:

```
cross-team dependencies: 6 of 8
{
  'team A -> team C': 2,
  'team B -> team A': 2,
  'team A -> team B': 1,
  'team B -> team C': 1
}
team cycles: [ 'A <-> B' ]
```

Six of eight dependencies cross teams and teams A and B depend on each other. Ask why booking calls billing: perhaps an entitlement check that could be cached or replaced by an event. The count does not show cost. A stable, self-service dependency on identity can be harmless, while one weekly coordinated release can be expensive.

## 5. Failure scenario: the platform nobody uses

A platform team spends a year on a deployment system. Product teams keep their scripts because it cannot run migrations. Fix: start with one team's painful path, ship a thin version, measure use and keep adoption voluntary where safety allows.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Platform team | less repeated work | dedicated people, possible queue |
| Each team builds | fit and speed | duplication |
| Merge teams | less coordination | larger cognitive load |
| Buy a portal | quicker start | integration and upkeep |

## 7. Production considerations and common mistakes

- Platform outages stop many teams: give it reliability targets and an exit hatch.
- Ask developers regularly and watch delivery measures.
- Mistakes: a renamed operations queue; mandate without quality; team charts ignored in design; using delivery metrics to rank people.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Draw your teams and what each waits for.

**Level 2.** Add a weight for waiting days to the lab.

**Level 3.** Break the A–B cycle and describe the contract.

**Level 4.** Write a product plan for a platform serving three teams.

## 9. System design questions

1. Twelve teams release together every two weeks. What would you change first?
2. When would you not create a platform team?
3. Who owns a shared library with no owner?

## 10. Interview preparation

Connect architecture to team ownership in your answers: who is paged, who approves a change, who waits.

## 11. Key takeaways

- Teams and architecture shape each other.
- Waiting is the expensive dependency.
- A platform must earn its users.

## References

- [Conway, How Do Committees Invent?](https://www.melconway.com/Home/Committees_Paper.html)
- [Team Topologies key concepts](https://teamtopologies.com/key-concepts)
- [CNCF platforms white paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/)
- [Backstage overview](https://backstage.io/docs/overview/what-is-backstage)
- [DORA](https://dora.dev/)

**Source types:** Conway's law is an observation from 1968; Team Topologies is a published model; sizing advice is mine; the graph is invented.

**Next:** Lesson 122 — Stakeholder communication and measuring architectural success.
