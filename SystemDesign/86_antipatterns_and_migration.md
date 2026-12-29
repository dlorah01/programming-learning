---
layout: default
title: "Lesson 86 — Anti-patterns, organization and monolith migration"
---
# Lesson 86 — Anti-patterns, organization and monolith migration

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 85](85_inter_service_communication.md)

**Phase:** 9 · **Prerequisites:** Lesson 85 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What is a distributed monolith?
2. Why is a change of unit a breaking change?
3. What does a contract test not prove?

<details markdown="1"><summary>Answers</summary>

1. Services that must change and be released together, with network costs added.
2. Consumers read the same type and get a different meaning.
3. Business correctness.
</details>

## 1. Learning objectives

You will be able to:

- recognize common service anti-patterns by their symptoms;
- use change history as evidence about boundaries;
- relate team structure to architecture;
- plan a migration in reversible steps with stop conditions.

## 2. Context and intuition

A migration is not a rewrite project with a finish date. It is a series of small bets, each of which should leave the system usable if the money stops tomorrow.

## 3. Anti-patterns

| Anti-pattern | Symptom | First move |
|---|---|---|
| Distributed monolith | joint releases | remove shared writes, add contracts |
| Nanoservices | one change touches many tiny services | merge |
| Shared database | schema changes need meetings | assign owners |
| Chatty calls | many round trips per request | coarser operation or local copy |
| God service | everything depends on it | split by capability |
| Entity services | workflows scattered in callers | move rules next to data |
| Big-bang rewrite | long period with nothing released | slice vertically |

These are symptoms to investigate, not verdicts.

## 4. Organization

[Conway's Law](https://martinfowler.com/bliki/ConwaysLaw.html): systems tend to mirror how the people building them communicate. If three services have one team, you pay the service costs without much autonomy. If one service has three teams, they queue for each other.

[Team Topologies](https://teamtopologies.com/key-concepts) names four team types: stream-aligned, platform, enabling and complicated-subsystem. Treat it as a useful vocabulary, not a required organization chart. With five engineers, you are probably one team, and a modular monolith fits.

## 5. Implementation lab

Files that change together suggest coupling. The script reads `git log`; the history below is **synthetic**.

```js
// Usage: git log --since=6.months --name-only --pretty=format:@ | node coupling.mjs
import { readFileSync } from 'node:fs';
const moduleOf = (f) => f.split('/').slice(0, 2).join('/'); // src/<module>
const commits = readFileSync(0, 'utf8').split('@')
  .map((c) => [...new Set(c.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('src/')).map(moduleOf))])
  .filter((m) => m.length);
const total = {}, pair = {};
for (const mods of commits) {
  for (const m of mods) total[m] = (total[m] ?? 0) + 1;
  for (const a of mods) for (const b of mods) if (a < b) pair[`${a} + ${b}`] = (pair[`${a} + ${b}`] ?? 0) + 1;
}
console.log(`commits: ${commits.length}`);
for (const [k, n] of Object.entries(pair).sort((x, y) => y[1] - x[1])) {
  const [a, b] = k.split(' + ');
  console.log(k.padEnd(40), `together ${String(n).padStart(2)}  coupling ${Math.round((100 * n) / Math.min(total[a], total[b]))}%`);
}
```

Output:

```
commits: 39
src/billing + src/scheduling             together 12  coupling 75%
src/notifications + src/scheduling       together  1  coupling 7%
```

Read it: scheduling and billing changed together in 12 of billing's 16 commits. Extracting billing now would probably mean coordinated releases; look at why first. Notifications rarely changes with the others, so it is a better candidate.

Limits: commit habits distort the result, a big refactor adds noise, and no history shows runtime or data coupling. Run it on a repository you know and compare with your intuition.

## 6. Migration plan

```mermaid
flowchart LR
  A[Measure the problem] --> B[Modularize inside the monolith]
  B --> C[Separate data ownership]
  C --> D[Extract one low-risk slice]
  D --> E{Benefit greater<br/>than cost?}
  E -- yes --> F[Next slice]
  E -- no --> G[Stop or merge back]
```

For each slice write:

| Item | Example: notifications |
|---|---|
| Goal and measure | releases without the main app; booking p95 unaffected by SMS |
| Data | templates, attempts; how they move |
| Contract | `AppointmentBooked` v1 |
| Switch | flag per clinic |
| Sending safety | exactly one path sends for each event; idempotency key |
| Comparison | new path runs without sending, results compared |
| Rollback | flag off; what happens to in-flight messages |
| Done | old code and tables removed |

**Failure points:** both paths sending, neither sending during a switch, data written only to the new store when you roll back.

The mechanics of routing traffic gradually, the Strangler Fig pattern, are Lesson 87.

## 7. Failure scenario: the half migration

Two years later, half the features are in the old system and half in the new, with data synchronized both ways. Every change is done twice.

Prevention: finish and delete each slice before starting the next, avoid two-way sync, give temporary code an owner and a date, and report remaining old traffic.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Incremental migration | early feedback, reversible | long period with two systems |
| Rewrite | clean design on paper | late feedback, lost behavior |
| Extract low-risk slice first | learning cheaply | small early benefit |
| Extract the painful part first | big value | big risk |

## 9. Production considerations and common mistakes

- Add observability before moving anything, so you have a baseline.
- Budget for on-call, pipelines and alerts per new service.
- Mistakes: no measurable goal; migrating code but not data; assuming old behavior is documented; never deleting the old path.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Find two anti-pattern symptoms in a system you know, with evidence.

**Level 2.** Improve the script to ignore commits that touch more than five modules, and explain the effect.

**Level 3.** Fill the slice table for billing.

**Level 4.** Write a six-month migration proposal with cost, measures, stop conditions and a version for leadership.

## 11. System design questions

1. Leadership wants microservices to hire faster. How do you respond?
2. How do you prove the new path behaves like the old one?
3. When do you stop a migration?

## 12. Interview preparation

Begin with the problem and its measure. Offer the cheaper alternative first. Describe one slice end to end, including data and rollback.

## 13. Key takeaways

- Symptoms first, patterns second.
- Architecture and teams shape each other.
- Change history is evidence, not proof.
- Each slice ends with deletion.

## References

- [Martin Fowler: Conway's Law](https://martinfowler.com/bliki/ConwaysLaw.html)
- [Team Topologies: key concepts](https://teamtopologies.com/key-concepts)
- [How to break a monolith into microservices](https://martinfowler.com/articles/break-monolith-into-microservices.html)
- Sam Newman, *Monolith to Microservices* (O'Reilly, 2019)

**Source types:** Conway's Law is an observation, not a guarantee; team types are one published model; the anti-pattern list is convention; the script was run on invented history.

**Next:** Lesson 87 — Sidecar, ambassador, anti-corruption layer, Strangler Fig, gateway and BFF.
