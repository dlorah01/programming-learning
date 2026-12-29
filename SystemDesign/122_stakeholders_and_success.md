---
layout: default
title: "Lesson 122 — Stakeholder communication and measuring architectural success"
---
# Lesson 122 — Stakeholder communication and measuring architectural success

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 121](121_platforms_conway.md)

**Phase:** 12 · **Prerequisites:** Lesson 121 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. What is Conway's law about?
2. What makes a quality target testable?
3. Why can an average tenant mislead?

<details markdown="1"><summary>Answers</summary>

1. Systems tend to mirror the communication structure of their makers.
2. A measurable condition in a stated situation.
3. Skewed sizes mean the typical tenant differs from where the load is.
</details>

## 1. Learning objectives

You will be able to:

- tailor one message to different listeners;
- report status, risk and bad news clearly;
- connect architecture to outcomes;
- choose measures that are hard to fool.

## 2. Context and intuition

Stakeholders buy outcomes, not diagrams. A pilot tells passengers the arrival time and what to do, not the engine readings.

```mermaid
flowchart LR
  W[Architecture work] --> M[System measures:<br/>latency, errors, lead time]
  M --> O[Outcomes:<br/>completed bookings,<br/>renewals, cost per appointment]
  O --> D[Decisions: continue,<br/>change or stop]
  D --> W
  X[Other causes:<br/>pricing, season, marketing] --> O
```

**Failure points:** no baseline, a measure that becomes the target and credit claimed for what something else caused.

## 3. Communication

| Listener | Wants | Lead with |
|---|---|---|
| Executive | decision, risk, money, date | recommendation and ask |
| Product | user effect, trade-offs | what changes and when |
| Engineers | design and reasons | constraints and contracts |
| Support and operations | what will happen to them | symptoms, runbook, contacts |

**Bad news template:** what happened or will happen, who is affected, what we are doing, what we need, when you hear next.

> "The regional move will not be ready for the March date. We can offer it for new data by March and migrate history by May. I need a decision on that by Friday."

## 4. Measuring success

Use a small set in layers, each with a baseline, target, owner and review date.

- **Outcome:** booking completion, renewal, support contacts.
- **Quality:** SLOs per journey, incidents, recovery time.
- **Delivery:** [DORA's metrics](https://dora.dev/guides/dora-metrics/) cover speed and instability of software delivery. DORA advises against setting them as goals or comparing unlike applications.
- **Economy:** cost per appointment and per tenant.
- **Guardrails:** things that must not get worse.

## 5. Lab: an aggregate hides a group

Plain Node with invented latencies. The chain is 10% of requests.

```js
// Invented data: search latency (ms) before and after a change
const before = { small: Array(900).fill(120), chain: Array(100).fill(900) };
const after  = { small: Array(900).fill(80),  chain: Array(100).fill(1100) };
const all = (d) => [...d.small, ...d.chain];
const p = (xs, q) => [...xs].sort((a, b) => a - b)[Math.ceil(q * xs.length) - 1];
const mean = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
for (const [label, f] of [['mean', mean], ['p50', (x) => p(x, 0.5)], ['p95', (x) => p(x, 0.95)]])
  console.log(label.padEnd(5), 'all users', f(all(before)), '->', f(all(after)));
console.log('p95   chain only', p(before.chain, 0.95), '->', p(after.chain, 0.95));
```

Output:

```
mean  all users 198 -> 182
p50   all users 120 -> 80
p95   all users 900 -> 1100
p95   chain only 900 -> 1100
```

The mean and median improved while the chain's requests got slower. A p50 report would call it a success. The p95 exposed it here only because the slow group is large enough. A group under 5% could worsen without moving p95 at all, so segment by the groups you care about.

## 6. Failure scenario: the successful project

A team reports "migrated to services" on time. Releases are slower and cost is higher. The goal had been independent delivery, never measured. Fix: state the outcome and baseline before starting, review after, and be willing to report that it did not work.

## 7. Trade-offs, production and mistakes

| Choice | Gains | Pays |
|---|---|---|
| Few measures | focus | blind spots |
| Many | coverage | noise, nobody reads |
| Targets | alignment | gaming |
| Frequent updates | trust | time |

- Keep definitions fixed, or note when they change.
- Say when evidence is weak: before and after is not proof of cause.
- Mistakes: vanity numbers; jargon to executives; surprising people late; no recommendation.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Rewrite a technical update for an executive in five sentences.

**Level 2.** Add a 3% group to the lab and check p95.

**Level 3.** Build a one-page scorecard with baselines and guardrails.

**Level 4.** Write a post-project review for work that missed its goal.

## 9. System design questions

1. How do you justify reliability work that prevents events nobody saw?
2. Which measure would you show a clinic chain?
3. Latency improved and complaints rose. What do you check?

## 10. Interview preparation

For each story give the outcome, how you measured it, your confidence and what else could explain it.

## 11. Key takeaways

- Lead with the decision.
- Baseline before change.
- Segment before celebrating.
- Report misses too.

## References

- [DORA metrics](https://dora.dev/guides/dora-metrics/)
- [SRE book: service level objectives](https://sre.google/sre-book/service-level-objectives/)
- [The SPACE of developer productivity](https://queue.acm.org/detail.cfm?id=3454124)

**Source types:** DORA and SPACE are research-based; message templates and layers are my recommendations; lab data is invented.

**Next:** Lesson 123 — Final cumulative assessment.
