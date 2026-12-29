---
layout: default
title: "Lesson 119 — Technical strategy, roadmaps, risk and migration planning"
---
# Lesson 119 — Technical strategy, roadmaps, risk and migration planning

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 118](118_mock_interview_staff.md)

**Phase:** 12 · **Prerequisites:** Lesson 86 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What is a strangler migration?
2. Why include stop criteria?
3. What share of capacity is really available for change?

<details markdown="1"><summary>Answers</summary>

1. Moving behavior piece by piece behind a stable interface while the old system keeps running.
2. To stop or redirect before sunk effort decides for you.
3. Less than all of it. Support, incidents and product work take their part, so measure it.
</details>

## 1. Learning objectives

You will be able to:

- write a strategy that makes choices;
- turn it into a roadmap with outcomes and dependencies;
- manage risk with owners and signals;
- plan migrations that finish.

## 2. Context and intuition

A wish list says where you would like to be. A strategy says what is wrong, how you will approach it and what you will therefore not do. Richard Rumelt calls the parts diagnosis, guiding policy and coherent actions.

```mermaid
flowchart TD
  D[Diagnosis:<br/>evidence about the problem] --> P[Guiding policy:<br/>the approach and the no list]
  P --> A[Actions with owners]
  A --> R[Roadmap: outcomes,<br/>dependencies, decision dates]
  R --> M[Measures and risk signals]
  M -- evidence disagrees --> D
```

**Failure points:** a diagnosis without data, a policy that excludes nothing and a roadmap nobody revisits.

## 3. Technical foundations

### 3.1 A one-page example

- **Diagnosis (assumed):** unmeasured slow queries, risky weekly releases and a renewal that needs regional data.
- **Policy:** improve the modular monolith; extract only with evidence; no new data technology this year.
- **Actions:** tracing, ownership, query fixes, progressive release, tenant placement.

### 3.2 Roadmap

State outcomes ("search p95 under 300 ms"), not only outputs ("add cache"). Commit firmly to the near term, loosely to the later one. Show dependencies and decision dates.

### 3.3 Risk

For each risk: cause, effect, probability, impact, owner, early signal and response (avoid, reduce, transfer, accept). Scores are rough. Treat rare catastrophic risks separately, since a small product of probability and impact can hide them.

### 3.4 Migration

Prefer stages that each deliver value and can be a place to stop. Track the share moved, fund the deletion of the old path and set an end date. A half-finished migration means paying for both.

## 4. Schedule and risk lab

Plain Node with a seeded random generator. Estimates are invented and tasks are assumed to vary independently with no staffing limit.

```js
// Estimates are invented: [optimistic, likely, pessimistic] in weeks
const tasks = {
  tracing:    { est: [2, 3, 6],   after: [] },
  owners:     { est: [1, 2, 3],   after: [] },
  queryFixes: { est: [3, 5, 10],  after: ['tracing'] },
  tenantMap:  { est: [3, 4, 8],   after: ['owners'] },
  region:     { est: [6, 9, 18],  after: ['tenantMap', 'tracing'] },
  rehearsal:  { est: [2, 3, 6],   after: ['region'] },
};
let seed = 42;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const triangular = ([a, m, b]) => { const u = rnd(), f = (m - a) / (b - a);
  return u < f ? a + Math.sqrt(u * (b - a) * (m - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - m)); };
function finish(durations) {
  const done = {};
  const end = (n) => (done[n] ??= durations[n] + Math.max(0, ...tasks[n].after.map(end)));
  return Math.max(...Object.keys(tasks).map(end));
}
const likely = finish(Object.fromEntries(Object.entries(tasks).map(([n, t]) => [n, t.est[1]])));
const runs = Array.from({ length: 20000 }, () =>
  finish(Object.fromEntries(Object.entries(tasks).map(([n, t]) => [n, triangular(t.est)])))).sort((a, b) => a - b);
const DEADLINE = 17; // about four months
console.log('sum of likely values on the longest path:', likely, 'weeks');
console.log('simulated median:', runs[10000].toFixed(1), '| 85th percentile:', runs[17000].toFixed(1));
console.log('chance of finishing within', DEADLINE, 'weeks:', (100 * runs.filter((r) => r <= DEADLINE).length / runs.length).toFixed(0) + '%');

const risks = [ // probability, impact in weeks of delay
  ['residency also covers logs and email', 0.5, 4],
  ['key engineer unavailable', 0.2, 6],
  ['data copy does not reconcile', 0.1, 8],
];
console.log('\nrisk exposure (probability x weeks):');
for (const [n, p, i] of risks.sort((a, b) => b[1] * b[2] - a[1] * a[2])) console.log(' ', (p * i).toFixed(1), n);
```

Output:

```
sum of likely values on the longest path: 18 weeks
simulated median: 21.4 | 85th percentile: 24.9
chance of finishing within 17 weeks: 4%

risk exposure (probability x weeks):
  2.0 residency also covers logs and email
  1.2 key engineer unavailable
  0.8 data copy does not reconcile
```

Read it:

- Adding the likely values gives 18 weeks. The simulated median is above 21, because pessimistic tails are long and parallel paths wait for the slower one.
- The chance of meeting a 17-week date is very low under these estimates. That is a conversation to have now: cut scope, add help or move the date.
- Real correlation between tasks and limited people would usually make it worse, not better.

A simulation is only as good as its estimates. Use it to find what to question.

## 5. Failure scenario: the migration at 80%

Most tenants moved; the hardest three did not. Two systems, two on-call runbooks and double fixes for a year. Fix: try a hard case early, make the last tenants part of the plan and give the old system a removal owner and date.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Big-bang cutover | short overlap | large risk, hard rollback |
| Incremental | learning and exits | coexistence cost |
| Fixed date | alignment | scope or quality pressure |
| Fixed scope | completeness | uncertain date |

## 7. Production considerations and common mistakes

- Review risks on a schedule and close the dead ones.
- Protect capacity for operations.
- Mistakes: a strategy that is a tool list; percent-complete without outcomes; no owner for removal; presenting one date as certain.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write the diagnosis for a problem you know, with its evidence.

**Level 2.** Add a two-engineer limit to the simulation.

**Level 3.** Build a risk register of eight items with signals.

**Level 4.** Write a three-page strategy with a no list and decision dates.

## 9. System design questions

1. Leadership wants a date and you have wide uncertainty. What do you say?
2. A new priority takes half the team. What do you drop?
3. How do you know a strategy is failing early?

## 10. Interview preparation

Tell one strategy story: diagnosis, the option you rejected, the result and what you would change. Use only real events.

## 11. Key takeaways

- Strategy excludes things.
- Give ranges and confidence.
- Finishing includes deleting.

## References

- [StaffEng: engineering strategy](https://staffeng.com/guides/engineering-strategy/)
- [Strangler fig application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- Richard Rumelt, *Good Strategy Bad Strategy* (2011)
- [Google SRE book: managing risk](https://sre.google/sre-book/embracing-risk/)

**Source types:** the diagnosis, policy and action structure is Rumelt's; the other planning advice is common practice and my recommendation; lab numbers are invented.

**Next:** Lesson 120 — RFCs, ADRs at scale, reviews, standards and governance.
