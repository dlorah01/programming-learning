---
layout: default
title: "Lesson 109 — Inference, tokens, streaming, routing, caching and cost limits"
---
# Lesson 109 — Inference, tokens, streaming, routing, caching and cost limits

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 108](108_case_saas_platform.md)

**Phase:** 11 · **Prerequisites:** Lessons 13, 65 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. State Little's law.
2. Why bound a queue?
3. What belongs in a cache key?

<details markdown="1"><summary>Answers</summary>

1. Work in the system = arrival rate × time in the system.
2. An unbounded queue turns overload into ever-growing delay and memory use.
3. Everything that can change the answer or who may see it.
</details>

## 1. Learning objectives

You will be able to:

- explain how a model call differs from an ordinary API call;
- estimate latency, concurrency and cost;
- stream, cancel and time out correctly;
- route and cache safely;
- enforce spending limits.

## 2. Context and intuition

A model call is a **slow, metered, variable dependency whose output can be wrong**. It takes seconds, not milliseconds, costs in proportion to text length, has provider rate limits and can answer the same input differently.

Like a consultant paid by the word: give a clear brief, cap the length, and check the work.

```mermaid
flowchart TD
  C[Client] --> API[NestJS API:<br/>auth, tenant, input limits]
  API --> B{Budget and<br/>rate limit}
  B -- denied --> F[Fallback: plain UI or later]
  B -- ok --> K{Scoped cache}
  K -- hit --> C
  K -- miss --> R[Router]
  R --> S[Smaller model]
  R --> L[Larger model]
  S --> V[Validate output]
  L --> V
  V --> C
  V --> M[(Usage and cost records)]
```

**Responsibilities:** one gateway module owns keys, limits, routing and records. **Failure points:** provider throttling or outage, long streams holding connections, invalid output, a leaking cache and runaway loops.

## 3. Technical foundations

### 3.1 Tokens and latency

Models read and write **tokens**, pieces of text. The count depends on the model's tokenizer and on language, so measure with the provider's counter or reported usage instead of assuming a ratio. The **context window** limits how much fits in one request.

Track **time to first token** and **total time**. Output length usually dominates total time. At 5 requests per second and 4 seconds each you hold 20 calls at once.

### 3.2 Streaming

Stream with server-sent events so users see progress. Then:

- pass cancellation through: a closed tab should abort the upstream call;
- set a timeout for first token, idle gaps and total;
- remember that the status code was already sent, so report later errors inside the stream;
- do not act on partial structured output.

What a provider bills for a cancelled request varies. Check it.

### 3.3 Routing

Send easy, high-volume tasks to a cheaper model and hard ones to a stronger one. Decide with rules first. Verify each route on your own examples (Lesson 113). A fallback to another model changes behavior, so test it before you need it.

### 3.4 Caching

- **Response cache:** reuse a whole answer. Safe only when the key covers tenant, permissions, data version, model and prompt version.
- **Semantic cache:** reuse answers for similar questions. Similar is not identical, so I avoid it for personal or factual data.
- **Prompt caching:** some providers reuse an identical prompt prefix at a different price. For Claude, the [prompt caching documentation](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) describes the rules and lifetimes. Put stable content first. This is vendor-specific.

### 3.5 Limits

Combine input size limits, maximum output tokens, per-user and per-tenant budgets, concurrency limits, a maximum number of steps in any loop and a global stop switch. OWASP lists [unbounded consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/) as a risk of LLM applications.

Provider calls also need timeouts, retries with backoff that respect rate-limit responses, and no blind retry of anything with side effects.

## 4. Implementation lab

Plain Node with a fake model. No API is called and prices are invented.

```js
// Fake model: no real API. Prices are invented units per million tokens.
const PRICE = { small: { in: 1, out: 5 }, large: { in: 5, out: 25 } };
const cost = (m, i, o) => (i * PRICE[m].in + o * PRICE[m].out) / 1e6;

// 1. Budget: reserve the worst case, settle with actual usage
const budget = { limit: 0.07, spent: 0, held: 0 };
function reserve(model, inTok, maxOut) {
  const worst = cost(model, inTok, maxOut);
  if (budget.spent + budget.held + worst > budget.limit) return null;
  budget.held += worst;
  return (usedIn, usedOut) => { budget.held -= worst; budget.spent += cost(model, usedIn, usedOut); };
}
async function call(model, inTok, maxOut, realOut) {
  const settle = reserve(model, inTok, maxOut);
  if (!settle) return 'rejected';
  await new Promise((r) => setTimeout(r, 5));
  settle(inTok, Math.min(realOut, maxOut));
  return 'ok';
}
const r = await Promise.all(Array.from({ length: 8 }, () => call('large', 2000, 500, 200)));
console.log('parallel burst :', r.filter((x) => x === 'ok').length, 'ok,', r.filter((x) => x !== 'ok').length, 'rejected, spent', budget.spent.toFixed(4), 'of', budget.limit);

// 2. Streaming with cancellation
async function* model(maxOut, signal) {
  for (let i = 0; i < maxOut; i++) {
    if (signal.aborted) return;
    await new Promise((res) => setTimeout(res, 1));
    yield 'tok ';
  }
}
const ac = new AbortController();
let produced = 0;
for await (const _ of model(500, ac.signal)) if (++produced === 20) ac.abort(); // user closed the tab
console.log('stream         :', produced, 'of 500 tokens produced after abort at 20');

// 3. Response cache: what goes into the key
const store = new Map();
function cached(keyParts, make) {
  const k = JSON.stringify(keyParts);
  if (!store.has(k)) store.set(k, make());
  return store.get(k);
}
const q = 'When is my next appointment?';
cached([q], () => 'Ana: Tuesday 09:00');
console.log('\nkey = question only    :', cached([q], () => 'Luis: Friday 15:00'), '(asked by Luis)');
const key = (tenant, user, dataVersion) => [tenant, user, dataVersion, 'small', 'prompt-v3', q];
cached(key('t1', 'ana', 1), () => 'Ana: Tuesday 09:00');
console.log('key with scope         :', cached(key('t1', 'luis', 1), () => 'Luis: Friday 15:00'), '(asked by Luis)');
console.log('after data changed     :', cached(key('t1', 'ana', 2), () => 'Ana: Wednesday 11:00'));

// 4. Monthly estimate: 40,000 requests a day, 2,000 input and 300 output tokens (assumed)
const month = (m) => 40_000 * 30 * cost(m, 2000, 300);
const routed = 0.8 * month('small') + 0.2 * month('large');
console.log('\nall large :', month('large').toFixed(0), '| all small :', month('small').toFixed(0), '| 80/20 routed :', routed.toFixed(0));
const esc = routed + 0.8 * 0.15 * month('large');
console.log('routed, 15% of small answers retried on large :', esc.toFixed(0));
console.log('concurrency at 5 req/s and 4 s each           :', 5 * 4);
```

Output:

```
parallel burst : 3 ok, 5 rejected, spent 0.0450 of 0.07
stream         : 20 of 500 tokens produced after abort at 20

key = question only    : Ana: Tuesday 09:00 (asked by Luis)
key with scope         : Luis: Friday 15:00 (asked by Luis)
after data changed     : Ana: Wednesday 11:00

all large : 21000 | all small : 4200 | 80/20 routed : 7560
routed, 15% of small answers retried on large : 10080
concurrency at 5 req/s and 4 s each           : 20
```

Read it:

- Reserving the worst case kept a parallel burst inside the budget. It also rejected requests although money remained after settlement. That is the price of a hard limit.
- Aborting stopped the fake model. A real integration must forward the signal to the provider.
- Keyed by question only, Luis received Ana's appointment. That is a data leak, not a stale cache.
- Routing cut the estimate from 21,000 to 7,560. Retrying 15% of small answers on the large model raised it to 10,080. Measure the retry rate.

In a fleet, the budget needs a shared atomic store, not a variable in one process. The lab also assumes input tokens are known before the call.

## 5. Failure scenario: the Friday loop

A summarizing job retries on invalid output with no limit, and one record always fails. It runs all weekend. Fix: bounded attempts, a dead-letter state, a per-job budget and an alert on spend rate, not only on the monthly total.

## 6. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Streaming | feels faster | harder validation and error handling |
| Small model first | lower cost | evaluation and escalation logic |
| Response cache | cheap, fast | invalidation and leak risk |
| Self-hosted model | control, data location | accelerators, operations, idle cost |
| Provider API | quick start | rate limits, dependency, model retirement |

## 7. Production considerations and common mistakes

- Record model, prompt version, token usage, latency, tenant and outcome.
- Treat prompts and outputs as possibly sensitive; set retention.
- Keep booking usable when the model is down.
- Mistakes: API key in the browser; no output limit; synchronous calls in the booking path; caching across tenants; hard-coding one model everywhere.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Estimate monthly cost for your own assumed volume and two output lengths.

**Level 2.** Add idle and total timeouts to the stream.

**Level 3.** Build a NestJS SSE endpoint over the fake model that aborts when the client disconnects.

**Level 4.** Design a model gateway for 2,000 clinics with budgets, fallback and records.

## 9. System design questions

1. The provider returns rate-limit errors at peak. What do users see?
2. How do you change models without breaking features?
3. When would self-hosting pay off, and what must you measure?

## 10. Interview preparation

Estimate tokens, concurrency and cost aloud. Then give limits, fallback and how you would know quality dropped.

## 11. Key takeaways

- A model call is slow, metered and fallible.
- Cancel, time out and cap.
- Cache keys carry permissions.
- Budgets are reserved, not hoped for.

## References

- [Prompt caching (Claude)](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [OWASP LLM10:2025 Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)
- [HTML standard: server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
- [Azure architecture: rate limiting pattern](https://learn.microsoft.com/azure/architecture/patterns/rate-limiting-pattern)

**Source types:** caching rules, prices and limits are vendor-specific and change often; the avoidance of semantic caching is my recommendation; the lab uses a fake model and invented prices.

**Next:** Lesson 110 — Embeddings, vector stores, chunking, hybrid search, reranking and filtering.
