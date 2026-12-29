---
layout: default
title: "Lesson 112 — Case study: AI-powered RAG application"
---
# Lesson 112 — Case study: AI-powered RAG application

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 111](111_agents_evaluation_security.md)

**Phase:** 11 · **Prerequisites:** Lessons 106, 111 · **Study time:** 6 hours

## 0. Retrieval warm-up

1. How can a filtered vector search return too little?
2. Who authorizes a tool call?
3. Why reserve budget before a model call?

<details markdown="1"><summary>Answers</summary>

1. The filter is applied after the approximate scan has picked candidates.
2. Code outside the model, using the authenticated user.
3. Parallel calls can all pass a check and overspend.
</details>

## 1. Learning objectives

You will be able to:

- scope an AI feature to a measurable problem;
- design ingestion and answering with isolation;
- split a latency and cost budget;
- define quality gates and fallbacks.

## 2. The case

**Retrieval-augmented generation (RAG)** retrieves passages and gives them to a model to answer from. Clinics want patients and staff to ask questions about preparation, policies and procedures.

**Assumptions:** 2,000 clinics, 20,000 questions a day, answers from documents the clinic published. **Out of scope:** diagnosis, medical advice and changing appointments. Questions about symptoms get a clear handoff to the clinic or emergency services.

| Quality | Target to validate |
|---|---|
| Right passage in top results | recall@5 on real questions |
| Answer supported by its sources | graded sample |
| Correct refusal | safety set |
| First token | p95 under 2 s |
| Isolation | zero cross-tenant retrievals in tests |
| Cost | budget per tenant |

Targets are proposals until measured.

## 3. Architecture

```mermaid
flowchart TD
  subgraph Ingest
    UP[Clinic publishes document] --> TX[(Source + version + outbox)]
    TX --> W[Worker: parse, chunk, embed] --> IX[(PostgreSQL + pgvector)]
  end
  subgraph Answer
    U[User] --> API[API: authn, tenant, limits]
    API --> RET[Hybrid retrieval<br/>tenant + role + version filter]
    IX --> RET
    RET -- nothing good --> AB[Abstain + contact clinic]
    RET --> GW[Model gateway: budget, timeout]
    GW --> CK[Check citations and policy] --> U
    GW -- down --> FB[Show the passages]
  end
  API --> TR[(Traces, feedback)]
```

**Responsibilities:** the source table is the truth; the index is derived; the API owns identity; the gateway owns spend. **Failure points:** ingestion lag, a lost filter, provider outage, unsupported answers and sensitive data in traces.

Streaming and post-checks conflict: you cannot withdraw text already shown. Choose to buffer a short answer, or stream and label the sources, and accept the trade-off deliberately.

## 4. Controls and budget lab

Plain Node, toy retrieval and a fake model.

```js
// Fake model and toy retrieval: this shows the controls around them.
const chunks = [
  { id: 'c1', tenant: 't1', role: 'patient', version: 2, text: 'Fasting of 8 hours is required before a blood test.' },
  { id: 'c2', tenant: 't1', role: 'staff', version: 1, text: 'Staff override code for the fasting check is 4411.' },
  { id: 'c3', tenant: 't2', role: 'patient', version: 1, text: 'Fasting of 12 hours is required before a blood test.' },
  { id: 'c4', tenant: 't1', role: 'patient', version: 1, text: 'Parking is behind the clinic.' },
];
const current = { c1: 2, c2: 1, c3: 1, c4: 1 };
const words = (s) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);
function retrieve(user, question) {
  const q = words(question);
  return chunks
    .filter((c) => c.tenant === user.tenant && (c.role === 'patient' || user.role === 'staff'))
    .filter((c) => c.version === current[c.id])
    .map((c) => ({ ...c, score: [...words(c.text)].filter((w) => q.has(w)).length }))
    .filter((c) => c.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
const honest = (ctx) => ({ text: ctx[0].text, cites: [ctx[0].id] });
const inventive = () => ({ text: 'No fasting is needed.', cites: ['c9'] });
function answer(user, question, model) {
  const ctx = retrieve(user, question);
  if (!ctx.length) return 'ABSTAIN: nothing relevant found';
  const out = model(ctx);
  const valid = out.cites.length && out.cites.every((id) => ctx.some((c) => c.id === id));
  return valid ? `${out.text} [${out.cites}]` : 'REJECTED: citation not in retrieved context';
}
const q = 'Is fasting required before a blood test?';
console.log('patient t1        :', answer({ tenant: 't1', role: 'patient' }, q, honest));
console.log('patient t2        :', answer({ tenant: 't2', role: 'patient' }, q, honest));
console.log('patient sees staff:', retrieve({ tenant: 't1', role: 'patient' }, q).some((c) => c.role === 'staff'));
console.log('off topic         :', answer({ tenant: 't1', role: 'patient' }, 'What is the capital of France?', honest));
console.log('invented citation :', answer({ tenant: 't1', role: 'patient' }, q, inventive));
current.c1 = 3; // source updated, index not yet
console.log('stale index       :', answer({ tenant: 't1', role: 'patient' }, q, honest));

// Budgets: every figure below is assumed
const stages = { auth: 20, embed: 80, search: 60, rerank: 150, firstToken: 700 };
const sum = Object.values(stages).reduce((a, b) => a + b, 0);
console.log('\ntime to first token, sum of stage budgets:', sum, 'ms | without rerank:', sum - stages.rerank, 'ms');
const PER_DAY = 20_000, IN = 3_000, OUT = 250, P_IN = 2, P_OUT = 10; // units per million tokens
const month = (inTok, hit = 0) => PER_DAY * 30 * (1 - hit) * (inTok * P_IN + OUT * P_OUT) / 1e6;
console.log('monthly model cost: base', month(IN).toFixed(0), '| half the context', month(IN / 2).toFixed(0), '| base with 20% cache hits', month(IN, 0.2).toFixed(0));
```

Output:

```
patient t1        : Fasting of 8 hours is required before a blood test. [c1]
patient t2        : Fasting of 12 hours is required before a blood test. [c3]
patient sees staff: false
off topic         : ABSTAIN: nothing relevant found
invented citation : REJECTED: citation not in retrieved context
stale index       : ABSTAIN: nothing relevant found

time to first token, sum of stage budgets: 1010 ms | without rerank: 860 ms
monthly model cost: base 5100 | half the context 3300 | base with 20% cache hits 4080
```

Read it:

- The same question got each tenant's own rule. A wrong filter here would give a patient the wrong preparation.
- Off-topic questions abstained and an invented citation was rejected.
- When the source changed before reindexing, the old chunk was excluded and the system abstained. It preferred no answer to an old one.
- Stage budgets add up to about 1 s. Adding percentiles is not how real latency combines, so measure end to end.
- Halving context saved more than a 20% cache hit rate in this estimate. Check that recall survives the cut.

The citation check proves only that the id was retrieved, **not** that the passage supports the sentence. That needs evaluation.

## 5. Failure scenarios

| Failure | User sees | Design |
|---|---|---|
| Provider outage | relevant passages, no summary | fallback path |
| Ingestion backlog | "being updated" | lag alert, version filter |
| Two documents conflict | both, with dates | flag to the clinic |
| Injected text in a document | restricted answer | no tools, no external links rendered |
| Budget exhausted | plain search | quota message to the clinic |

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| pgvector in the main database | one copy of permissions | load shared with bookings |
| Separate database or replica | isolation of load | sync and lag |
| Reranker | better context | latency and cost |
| Abstain often | fewer wrong answers | less helpful |
| Fine-tuning | style or format | does not replace fresh, permissioned facts |

**Recommendation:** start with no tools, hybrid search in PostgreSQL, a model gateway and an evaluation set. Split the store when measurements show booking latency suffering.

## 7. Rollout and operations

Build the evaluation set first, then internal staff, then a few clinics behind a flag, then wider. Watch abstention rate, unsupported-answer samples, ingestion lag, p95, spend per tenant and user reports. Keep a kill switch.

**Common mistakes:** launching from a demo; one index without tenant tests; no deletion path; answering medical questions; measuring satisfaction but not correctness.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write 15 questions, including five that must be refused.

**Level 2.** Add conflicting documents to the lab and handle them.

**Level 3.** Build the pipeline with pgvector and a fake model, with cross-tenant tests.

**Level 4.** Write the design review: scope, architecture, evaluation, cost, risks, rollout.

## 9. System design questions

1. A clinic reports a wrong answer. How do you trace it?
2. Volume grows 20 times. What changes first?
3. How do you change the embedding model without downtime?

## 10. Interview preparation

Open with scope and the harm of a wrong answer. Then ingestion, retrieval with permissions, generation, checks, evaluation and cost.

## 11. Key takeaways

- RAG is a data pipeline plus a model.
- Permissions and freshness live in retrieval.
- Abstaining is a feature.
- A citation is not proof.

## References

- [Retrieval-augmented generation (Lewis et al., 2020)](https://arxiv.org/abs/2005.11401)
- [pgvector](https://github.com/pgvector/pgvector)
- [OWASP LLM01:2025 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- [NIST AI RMF Generative AI Profile](https://doi.org/10.6028/NIST.AI.600-1)

**Source types:** RAG originates in research; targets, volumes and prices are assumptions; the recommendation is mine; the lab uses a fake model.

**Next:** Lesson 113 — Cost models, egress, FinOps, lock-in and total cost of ownership.
