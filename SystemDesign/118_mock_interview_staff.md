---
layout: default
title: "Lesson 118 — Mock interview: staff level with migration and ambiguity"
---
# Lesson 118 — Mock interview: staff level with migration and ambiguity

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 117](117_mock_interview_senior.md)

**Phase:** 12 · **Prerequisites:** Lesson 117 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. Name the stages of a safe database change.
2. What signs justify extracting a service?
3. What is a distributed monolith?

<details markdown="1"><summary>Answers</summary>

1. Expand, migrate, contract.
2. Clear ownership plus an independent need to scale, release or isolate, with operational capacity to run it.
3. Services that must still change and deploy together and fail together.
</details>

## 1. Learning objectives

You will be able to:

- turn an ambiguous complaint and a proposed solution into a problem statement;
- plan a multi-quarter migration with exit points;
- include people, cost and risk;
- say what you would not do.

## 2. How this differs from the senior mock

| Senior | Staff |
|---|---|
| designs a given feature | decides which problem is worth solving |
| target system | path from today, with intermediate states |
| technical trade-offs | technical, organizational and timing |
| one team | several teams and stakeholders |

These are common expectations, not a standard. Companies define levels differently.

Run it live by writing `start mock staff`, or alone with a 60-minute timer. A live run does not advance the course.

## 3. The prompt

> "Our platform is getting slow and enterprise customers are unhappy. We think we should move to microservices. Tell us what to do over the next 18 months."

Start your timer.

| Minutes | Stage |
|---|---|
| 0–12 | discover the problem and constraints |
| 12–25 | diagnosis plan and target principles |
| 25–45 | sequence, migration and risks |
| 45–55 | organization, cost, measures |
| 55–60 | summary for an executive |

## 4. Interviewer facts (reveal only when asked)

<details markdown="1"><summary>Situation</summary>

Assumed: three teams, 14 engineers. NestJS modular monolith, one PostgreSQL. p95 of the booking search rose from 250 ms to 900 ms in six months; the target is 300 ms. Releases are weekly, with one in five causing an incident. Two large chains take 30% of revenue; one renews in nine months and asks for regional data residency and 99.95%. There is no tracing. Nobody owns the database. Hiring is frozen.
</details>

<details markdown="1"><summary>Follow-up pressure</summary>

1. The CTO has already announced microservices.
2. The renewal moves to four months.
3. One team refuses the shared migration tooling.
4. Halfway through, the first extraction is slower than before.
5. You may have only two engineers for this.
6. How do you stop if it is not working?
</details>

## 5. Reference reasoning (open after your attempt)

<details markdown="1"><summary>One defensible path</summary>

The complaint holds three problems: latency, release safety and enterprise requirements. Microservices are a proposed means, not a problem.

Capacity: 14 engineers × 18 months = 252 engineer-months. If 30% is available, that is about 76. A broad rewrite does not fit that.

```mermaid
flowchart LR
  A[Months 0-2:<br/>trace, measure,<br/>name owners] --> B[Months 1-4:<br/>fix slow queries,<br/>safer releases]
  B --> C[Months 3-9:<br/>residency and isolation<br/>for the renewal]
  C --> D{Month 9:<br/>evidence for<br/>extraction?}
  D -- yes --> E[Extract one module<br/>behind a stable interface]
  D -- no --> F[Keep the modular monolith,<br/>enforce boundaries]
  E --> G{Better on the<br/>agreed measures?}
  G -- no --> F
```

**Exit points** are the two decisions. **Failure points:** measuring too late, residency discovered to cover more than the database, two sources of truth during extraction and the renewal work starving reliability.

Residency is likely a placement and data-flow problem (Lesson 108), which microservices alone do not solve. 99.95% needs an explicit scope and cost. If the date cannot be met, say so early and offer a narrower commitment.

**To the CTO:** "Keep the goal of independent, safe delivery. We will earn the first extraction with evidence, and here is the date we decide."
</details>

## 6. Rubric

Score 1–4: missing, mentioned, sound, anticipates consequences.

| Area | What a 3 looks like |
|---|---|
| Problem framing | separates symptoms, goals and proposed solutions |
| Evidence | says what to measure before committing |
| Sequencing | early value, dependencies, reversible steps |
| Migration mechanics | data ownership, coexistence, rollback |
| Organization | owners, capacity, resistance |
| Cost and risk | engineer time, run cost, top risks |
| Stopping | criteria to change course |
| Executive message | one page, a recommendation and an ask |

## 7. Common mistakes

- Accepting the proposed solution as the requirement.
- A target diagram with no path.
- Plans that need more people than exist.
- Treating disagreement as ignorance.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write the problem statement in five sentences.

**Level 2.** Answer all six pressures.

**Level 3.** Write a two-page plan with decision dates and measures.

**Level 4.** Present it to someone playing the CTO, then revise.

## 9. System design questions

1. Which first step produces value even if the whole plan is cancelled?
2. How do you move one table's ownership without downtime?
3. What would make microservices the right answer here?

## 10. Interview preparation

Prepare three true stories from your work: an ambiguous problem, a disagreement and a change you reversed. State your own part accurately.

## 11. Key takeaways

- Diagnose before prescribing.
- Show intermediate states and ways out.
- Capacity is an architectural constraint.

## References

- [Strangler fig application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [Monolith first](https://martinfowler.com/bliki/MonolithFirst.html)
- [StaffEng: staff archetypes](https://staffeng.com/guides/staff-archetypes/)
- [Anti-patterns and migration](86_antipatterns_and_migration.md)

**Source types:** level expectations vary by company; strangler fig and monolith-first are published advice, not laws; the scenario and figures are invented.

**Next:** Lesson 119 — Technical strategy, roadmaps, risk and migration planning.
