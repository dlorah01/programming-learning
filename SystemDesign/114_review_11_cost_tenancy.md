---
layout: default
title: "Lesson 114 — Review 11: cost and tenancy challenge"
---
# Lesson 114 — Review 11: cost and tenancy challenge

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 113](113_cost_and_lock_in.md)

**Phase:** 11 · **Covers:** Lessons 106–113 · **Study time:** 6 hours

## 0. How to use this review

Answer from memory, on paper, before opening any answer. Mark each item: solid, shaky or missed. Return to the lesson for shaky and missed items, then retry them in three days and again in two weeks.

## 1. Learning objectives

You will be able to:

- recall the tenancy, SaaS, AI and cost ideas without notes;
- apply them together under a budget;
- defend what you cut.

## 2. Rapid recall

1. Why can a tenant setting leak through a connection pool?
2. What does round robin across tenant queues fix?
3. Where should a quota be reserved?
4. Why keep raw usage events?
5. What must happen to a custom domain at offboarding?
6. Why is a dedicated cell not necessarily about capacity?
7. Why scope a response cache by data version?
8. How can a filtered approximate search mislead?
9. What does a citation check fail to prove?
10. Who authorizes a model's tool call?
11. Name three parts of total cost beyond the bill.

<details markdown="1"><summary>Answers</summary>

1. A session-level setting stays on the connection for the next request. Use a transaction-local setting.
2. One large tenant's backlog no longer delays everyone behind it.
3. Before the work, atomically, then settled or released.
4. To explain, recompute and correct bills.
5. Remove the host mapping and ask the customer to remove DNS records pointing to you.
6. It may be sold for isolation while staying lightly loaded.
7. Otherwise an old answer survives a change in the source.
8. The filter runs after candidate selection and returns few or none without an error.
9. That the cited passage supports the sentence.
10. Your code, using the authenticated user.
11. People's time, change and migration work, and exit.
</details>

## 3. Interleaved problems

Each mixes several lessons. Write the decision and its trade-off.

**A.** A large clinic chain's nightly import makes small clinics' reminders late. Name two controls and one measurement.

**B.** The AI assistant's spend doubled with flat question volume. List four hypotheses and how you would test each.

**C.** A tenant moves to a dedicated cell. Which state is easy to forget?

**D.** An enterprise asks for proof that its documents never reach another tenant's answers.

<details markdown="1"><summary>One reasonable line of thought</summary>

**A.** Per-tenant queues or fair scheduling, and a per-tenant concurrency limit; measure reminder delay by tenant.

**B.** Longer contexts (tokens per request), more retries (attempts per question), fewer cache hits (hit ratio), more escalations to the larger model (route share). Traces need these fields.

**C.** Scheduled jobs, queued messages, files, search and vector indexes, webhook settings, caches, keys, audit history.

**D.** Show the enforcement point in retrieval, cross-tenant tests in the release gate, scoped caches and traces with source ids. Evidence, not a statement.
</details>

## 4. Quantitative drill

Assume 20,000 questions a day, 3,000 input and 250 output tokens, prices of 2 and 10 units per million, 30 days, 2,000 clinics.

1. Monthly model cost?
2. Average per clinic?
3. If one clinic sends 8% of questions, its share?
4. At 5 questions per second lasting 3 seconds, concurrent calls?
5. Raw size of 4 million vectors of 1,536 four-byte values?

<details markdown="1"><summary>Answers</summary>

1. 600,000 × (6,000 + 2,500) / 1,000,000 = **5,100**.
2. **2.55**.
3. **408**.
4. **15**.
5. About **24.6 GB**, before indexes and replicas.
</details>

## 5. Main challenge

```mermaid
flowchart LR
  R[Router] --> C1[Shared cell]
  R --> C2[Dedicated cell]
  C1 --> DB1[(DB + vectors)]
  C2 --> DB2[(DB + vectors)]
  C1 --> GW[Model gateway]
  C2 --> GW
  GW --> P[Provider]
```

The clinic SaaS has two shared cells, one dedicated cell for a chain and an assistant. Finance requires **30% lower monthly run cost within one quarter**. Sales promises the chain 99.95%. Assumed monthly run cost, in units:

| Line | Cost |
|---|---|
| Shared cells | 9,000 |
| Dedicated cell | 4,000 |
| Model usage | 5,100 |
| Logs and traces | 3,900 |
| Transfer and files | 1,000 |
| **Total** | **23,000** |

Find 6,900 units. Deliver:

1. your cuts, each with expected saving, evidence needed, risk and rollback;
2. what you refuse to cut and why;
3. a view of the dedicated cell's price and the 99.95% promise;
4. the failure points in the diagram, including the shared gateway;
5. a one-page message to finance and sales.

No solution is given. Send yours for feedback.

### Self-check rubric

| Area | Strong answer |
|---|---|
| Measurement | says what is unknown and how to find out |
| Arithmetic | savings add up and do not double count |
| Reliability | does not trade a promise silently |
| Isolation and privacy | no weakened boundary |
| People | includes engineering time to get the saving |
| Communication | finance can decide from it |

## 6. Common mistakes to look for in your answer

- Assuming a cheaper model keeps quality without an evaluation.
- Removing logs needed for audit.
- Merging the dedicated cell despite a contract.
- Counting a discount that requires a multi-year commitment as free.

## 7. Interview preparation

Practise the challenge aloud in 20 minutes: clarify, find the drivers, rank by saving and risk, then state what you would not do.

## 8. Key takeaways

- Tenancy shapes cost, and cost cuts can weaken tenancy.
- Measure before cutting.
- A refusal with a reason is part of the design.

## References

- [Tenant isolation](106_tenant_isolation.md)
- [SaaS control plane](107_saas_control_plane.md)
- [Multi-tenant SaaS case](108_case_saas_platform.md)
- [Inference and cost limits](109_inference_cost_control.md)
- [Retrieval](110_retrieval_and_vector_search.md)
- [Agents and security](111_agents_evaluation_security.md)
- [RAG case](112_case_rag_application.md)
- [Cost and lock-in](113_cost_and_lock_in.md)

**Source types:** all figures are invented for practice; this review introduces no new external facts.

**Next:** Lesson 115 — The full design method and how to adapt it.
