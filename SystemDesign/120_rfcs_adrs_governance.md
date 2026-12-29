---
layout: default
title: "Lesson 120 — RFCs, ADRs at scale, reviews, standards and governance"
---
# Lesson 120 — RFCs, ADRs at scale, reviews, standards and governance

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 119](119_technical_strategy.md)

**Phase:** 12 · **Prerequisites:** Lessons 4, 119 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. What does an ADR record?
2. What is a fitness function?
3. What makes a strategy different from a wish list?

<details markdown="1"><summary>Answers</summary>

1. A decision, its context and its consequences.
2. An automated check that an architectural property still holds.
3. It diagnoses a problem and excludes options.
</details>

## 1. Learning objectives

You will be able to:

- choose between a talk, an RFC and an ADR;
- run reviews that improve decisions without queueing them;
- write standards with exceptions and expiry;
- keep records alive;
- influence without becoming the bottleneck.

## 2. Context and intuition

An **RFC** asks for comment before a decision. An **ADR** records the decision. Governance is how an organization decides who may choose what.

Good governance works like road rules: most trips need no permission, a few dangerous ones need inspection.

```mermaid
flowchart TD
  C[Change proposed] --> Q{Costly or hard to undo,<br/>or crosses teams?}
  Q -- no --> T[Team decides<br/>within standards]
  Q -- yes --> R[Short RFC,<br/>named decider, deadline]
  R --> V[Review by affected people]
  V --> A[ADR]
  T --> A2[ADR if it will be asked about]
  A --> G[Automated checks]
  G -- repeated exceptions --> S[Revisit the standard]
```

**Failure points:** every change waits for one board, a deciding person nobody named, silent exceptions and standards nobody can explain.

## 3. Technical foundations

### 3.1 RFC content

Problem, goals and non-goals, proposal, alternatives including doing nothing, impact on security, operations and cost, migration, open questions, decider and comment deadline. Keep it as short as the risk allows.

### 3.2 Reviews

Invite those who will operate it or are affected. Separate **blocking** concerns from suggestions. The decider records dissent and the reason. Silence is not proof of agreement.

### 3.3 Standards

Say the rule, the reason, the easy way to follow it and how to get an exception. An exception has an owner and an expiry. A paved road, a ready template that already follows the rules, usually gets more adoption than a document.

### 3.4 At scale

One searchable index, stable ids, status (proposed, accepted, superseded), links between records and owners. Never rewrite an accepted decision: add a new record that supersedes it.

## 4. Governance check lab

Plain Node with invented records.

```js
// A small governance check that could run in CI
const today = new Date('2026-12-29');
const adrs = [
  { id: 1, title: 'Modular monolith', status: 'accepted', owner: 'platform', review: '2027-06-01' },
  { id: 2, title: 'Outbox for side effects', status: 'accepted', owner: null, review: '2027-03-01' },
  { id: 3, title: 'Cron reminders', status: 'superseded', owner: 'booking', supersededBy: 9 },
  { id: 4, title: 'Shared database access', status: 'accepted', owner: 'data', review: '2026-05-01' },
  { id: 5, title: 'Exception: direct SQL in reports', status: 'exception', owner: 'reports', expires: '2026-10-31' },
];
const ids = new Set(adrs.map((a) => a.id));
const rules = [
  ['owner missing', (a) => a.status === 'superseded' || a.owner],
  ['replacement record missing', (a) => a.status !== 'superseded' || ids.has(a.supersededBy)],
  ['review overdue', (a) => !a.review || new Date(a.review) >= today],
  ['exception expired', (a) => a.status !== 'exception' || new Date(a.expires) >= today],
];
const problems = adrs.flatMap((a) => rules.filter(([, ok]) => !ok(a)).map(([n]) => `ADR-${a.id} "${a.title}": ${n}`));
console.log(problems.join('\n'));
console.log(`${problems.length} problems in ${adrs.length} records`);
```

Output:

```
ADR-2 "Outbox for side effects": owner missing
ADR-3 "Cron reminders": replacement record missing
ADR-4 "Shared database access": review overdue
ADR-5 "Exception: direct SQL in reports": exception expired
4 problems in 5 records
```

The check finds missing ownership and expired dates. It cannot tell whether a decision is still wise. It turns forgetting into a visible task, and in a real repository it would read the files and run in CI.

Start as a warning. A build that fails for an expired date in an unrelated change teaches people to bypass checks.

## 5. Failure scenario: the architecture board

Every change needs approval at a fortnightly meeting. Teams batch changes, hide small ones and releases get bigger. Fix: publish what teams may decide alone, review only the risky class, decide asynchronously with a deadline and measure decision time.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Central approval | consistency | queue, distance from the work |
| Team autonomy | speed | divergence |
| Few strong standards | clarity | some poor fits |
| Automated checks | cheap enforcement | only what can be measured |

My recommendation: standardize what crosses teams (identity, telemetry, event contracts) and leave internals to owners.

## 7. Production considerations and common mistakes

- Link records from code and runbooks.
- Review superseded and overdue records on a schedule.
- Mistakes: an RFC written after the code; no alternatives; a comment thread with no decider; standards without an exit.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write an ADR for a real past decision.

**Level 2.** Make the lab read Markdown files with front matter.

**Level 3.** Write an RFC for introducing event versioning.

**Level 4.** Design decision rights for three teams, including disagreement.

## 9. System design questions

1. Two teams want incompatible approaches. Who decides, and how?
2. A standard is widely ignored. What do you learn first?
3. How do you know governance is helping?

## 10. Interview preparation

Describe a time you changed minds without authority: what you wrote, who you asked and what you conceded. Use a real case.

## 11. Key takeaways

- Match process to risk.
- Name the decider and the deadline.
- Exceptions expire.
- Supersede, do not rewrite.

## References

- [Documenting architecture decisions (Nygard)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- [ADR community resources](https://adr.github.io/)
- [IETF RFC 7282, on consensus and humming](https://www.rfc-editor.org/rfc/rfc7282)
- [Martin Fowler: scaling the practice of architecture, conversationally](https://martinfowler.com/articles/scaling-architecture-conversationally.html)
- [Diagrams, ADRs and documentation](04_diagrams_adrs_documentation.md)

**Source types:** ADRs and RFCs are conventions; the decision-rights flow and standards advice are my recommendations; the lab data is invented.

**Next:** Lesson 121 — Platforms, developer portals, cross-team dependencies and Conway's law.
