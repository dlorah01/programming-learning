---
layout: default
title: "Lesson 113 — Cost models, egress, FinOps, lock-in and total cost of ownership"
---
# Lesson 113 — Cost models, egress, FinOps, lock-in and total cost of ownership

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 112](112_case_rag_application.md)

**Phase:** 11 · **Prerequisites:** Lesson 80 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What does managed mean you still own?
2. What drives model cost?
3. Why is an average tenant misleading?

<details markdown="1"><summary>Answers</summary>

1. Data, access, configuration, schema, cost and recovery testing.
2. Input and output tokens, their prices, request volume, retries and escalations.
3. Tenant sizes are skewed, so a few drive much of the load.
</details>

## 1. Learning objectives

You will be able to:

- build a cost model with stated assumptions;
- find the real cost drivers, including people and data transfer;
- compute unit economics;
- run a cost feedback loop;
- reason about lock-in without slogans.

## 2. Context and intuition

Architecture decides most of the bill before anyone reads it. A cheap car that lives in the garage for repairs is not cheap: count everything you pay and everything you do.

```mermaid
flowchart LR
  D[Design choices] --> U[Usage: compute, storage,<br/>requests, transfer, tokens]
  U --> B[Bill]
  D --> P[People: build, operate,<br/>on-call, upgrades]
  B --> A[Allocation by team,<br/>service, tenant]
  P --> A
  A --> UE[Cost per appointment<br/>and per tenant]
  UE --> D
```

**Failure points:** untagged resources nobody owns, a bill reviewed too late and savings that move cost into engineering time or incidents.

## 3. Technical foundations

### 3.1 Total cost of ownership

TCO over a period = build + run + operate + change + leave. Include licences, support plans, environments other than production, backups, observability data and the time of people. State the period and assumptions.

### 3.2 Cost drivers

- **Fixed or per unit:** idle capacity against pay per use. Compare at your real load shape.
- **Commitments:** a discount in exchange for a promise to use. Commit to the stable base only.
- **Transfer:** data leaving a provider or crossing zones or regions is often charged. Check the price list for each path.
- **Hidden growth:** logs, metric cardinality, old snapshots, unattached disks.

### 3.3 FinOps

The [FinOps Framework](https://www.finops.org/framework/phases/) cycles through Inform (see and allocate), Optimize (find improvements) and Operate (make them routine). For engineers: tag resources, show each team its cost, alert on anomalies and review unit cost with reliability.

### 3.4 Lock-in

Lock-in is the cost of leaving. It comes from data volume, proprietary APIs, skills, contracts and operational habits. Portability has its own price. Protect what is cheap to protect: standard SQL where it serves, containers, infrastructure as code, a tested data export.

In the EU, the [Data Act](https://eur-lex.europa.eu/eli/reg/2023/2854/oj) removes switching charges, including transfer charges connected with switching, from 12 January 2027. It does not remove your migration work, ordinary usage fees or possible early termination penalties. Whether it applies to you is a legal question.

## 4. Implementation lab

Plain Node. All prices are invented units.

```js
// All prices are invented units. Replace with your provider's current price list.
const P = { hour: 0.10, gbStored: 0.10, gbOut: 0.09, engineerMonth: 12_000 };
function monthly({ instances, storedGB, outGB, managedFee = 0, opsFraction }) {
  const parts = {
    compute: instances * 730 * P.hour,
    storage: storedGB * P.gbStored,
    egress: outGB * P.gbOut,
    managedFee,
    people: opsFraction * P.engineerMonth,
  };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
}
const options = {
  'self-run database': monthly({ instances: 3, storedGB: 2000, outGB: 0, opsFraction: 0.35 }),
  'managed database ': monthly({ instances: 3, storedGB: 2000, outGB: 0, managedFee: 600, opsFraction: 0.08 }),
};
for (const [n, c] of Object.entries(options))
  console.log(n, Object.entries(c).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' | '));

// Egress: 3 million file views a month
const gb = (mb) => (3_000_000 * mb) / 1000;
console.log('\negress per month: 2 MB originals', (gb(2) * P.gbOut).toFixed(0), '| 200 kB resized', (gb(0.2) * P.gbOut).toFixed(0));

// Unit cost and margin per tenant size
const shared = 9000, perAppt = 0.004;
console.log('\nappointments/month | cost | price 29 | margin');
for (const a of [300, 3000, 30000]) {
  const cost = shared / 2000 + a * perAppt;
  console.log(String(a).padStart(18), '|', cost.toFixed(2).padStart(6), '|    29.00 |', (29 - cost).toFixed(2));
}

// Lock-in as expected value: pay to stay portable, or pay if you leave
const portabilityCost = 60_000, exitIfCoupled = 200_000, exitIfPortable = 60_000;
const breakEven = portabilityCost / (exitIfCoupled - exitIfPortable);
console.log('\nportability pays off only if P(leaving) >', (breakEven * 100).toFixed(0) + '%');
```

Output:

```
self-run database compute 219 | storage 200 | egress 0 | managedFee 0 | people 4200 | total 4619
managed database  compute 219 | storage 200 | egress 0 | managedFee 600 | people 960 | total 1979

egress per month: 2 MB originals 540 | 200 kB resized 54

appointments/month | cost | price 29 | margin
               300 |   5.70 |    29.00 | 23.30
              3000 |  16.50 |    29.00 | 12.50
             30000 | 124.50 |    29.00 | -95.50

portability pays off only if P(leaving) > 43%
```

Read it:

- In the self-run option, people are about 90% of the cost. The managed fee buys back time, **if** the assumed time saving is true.
- Serving 200 kB images instead of 2 MB originals cut transfer cost tenfold. A design change beat a discount.
- A flat price loses money on the largest tenant. Price tiers or usage charges follow from the cost model.
- Under these numbers, paying for portability makes sense only if the chance of leaving exceeds 43%. The figure ignores bargaining power and regulation, so treat it as one input.

The model treats the whole fixed cost as equal per tenant and leaves out support and transfer. Say so when you present it.

## 5. Failure scenario: the bill that tripled

A debug flag logs full request bodies. Ingestion volume grows for three weeks. Fix: daily anomaly alerts, log volume budgets per service, retention by value and a review of logging changes. It also reduced exposure of personal data.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Managed service | less operation | fee, less control |
| Commitment | lower rate | paying for unused capacity |
| Autoscaling to zero | no idle cost | cold starts |
| Multi-cloud | bargaining, choice | duplicated skill and lowest common features |
| Shorter retention | storage cost | less evidence later |

## 7. Production considerations and common mistakes

- Put a cost estimate in design documents, with the growth case.
- Track cost per appointment next to latency and errors.
- Mistakes: optimizing the smallest line; ignoring people; cutting backups or redundancy without stating the new risk; multi-cloud by default.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** List the cost lines of a system you know.

**Level 2.** Add observability and non-production environments to the model.

**Level 3.** Find the load at which pay per use costs more than fixed instances, using your provider's prices.

**Level 4.** Write a three-year TCO for two options with sensitivity to growth.

## 9. System design questions

1. The budget must fall 30%. What do you examine first, and what do you refuse to cut?
2. When is self-hosting justified?
3. How would you give teams cost ownership without blame?

## 10. Interview preparation

Give drivers, an order of magnitude, the biggest lever and what it risks.

## 11. Key takeaways

- People are a cost.
- Unit cost links architecture to business.
- Transfer paths belong on the diagram.
- Portability is bought, so price it.

## References

- [FinOps Framework phases](https://www.finops.org/framework/phases/)
- [FOCUS specification](https://focus.finops.org/)
- [AWS Well-Architected cost optimization pillar](https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html)
- [Regulation (EU) 2023/2854, Data Act](https://eur-lex.europa.eu/eli/reg/2023/2854/oj)

**Source types:** FinOps is a community framework; the Data Act is law and needs legal reading; all prices and time estimates are invented.

**Next:** Lesson 114 — Review 11: cost and tenancy challenge.
