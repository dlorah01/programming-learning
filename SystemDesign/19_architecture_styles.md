---
layout: default
title: "Lesson 19 — Monolith, modular monolith, SOA, microservices, events, serverless"
---
# Lesson 19 — Monolith, modular monolith, SOA, microservices, events, serverless

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 18](18_domain_driven_design.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lessons 17 and 18 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. Is a bounded context the same as a microservice?
<details markdown="1"><summary>Answer</summary>No. It is a model boundary; deployment is a separate decision (Lesson 18).</details>

{:start="2"}
2. What is a distributed monolith?
<details markdown="1"><summary>Answer</summary>Services that must change or deploy together: network costs without independence (Lesson 16).</details>

{:start="3"}
3. What did the Lesson 15 incident show about adding instances?
<details markdown="1"><summary>Answer</summary>Scaling one layer can push a shared dependency past its limit.</details>

## Learning objectives

By the end you can:

- Separate **how code is divided** from **how it is deployed** and **how parts communicate**.
- Compare styles against explicit drivers instead of fashion.
- Compute the availability and latency cost of synchronous chains.
- Choose a starting architecture and name the evidence that would change it.

## 1. Context

"Should we use microservices?" has no answer without drivers: team count, release independence, different scaling or isolation needs, compliance, operational skill and budget (Lesson 2).

## 2. Intuition

A monolith is one kitchen: fast to pass a plate, crowded as staff grows. A modular monolith is one kitchen with clear stations. Microservices are separate restaurants: independent, and now you need delivery drivers, contracts and a way to find a lost order.

## 3. Three independent questions

| Question | Options |
|---|---|
| How is the code divided? | Tangled, or modular |
| How many deployment units? | One, a few, many |
| How do parts communicate? | In-process calls, synchronous network calls, asynchronous messages |

"Event-driven" and "serverless" are not alternatives on the same axis: you can have an event-driven monolith or a serverless distributed monolith.

## 4. The styles

### 4.1 Monolith and modular monolith

One deployable unit. The modular version adds enforced boundaries and data ownership (Lesson 16).

```mermaid
flowchart LR
  LB["Load balancer"] --> API
  subgraph Unit["One codebase, one image"]
    API["API process: scheduling, patients, billing modules"]
    W["Worker process: notifications"]
  end
  API --> DB[("PostgreSQL: a schema per module")]
  W --> DB
  W --> SMS["SMS provider"]
```

- **Strengths:** local calls, one transaction when needed, simple debugging and deployment. It scales horizontally if instances are stateless.
- **Failure points:** one memory leak or bad deploy affects everything; heavy work competes with requests; all teams share one release.
- Running a **separate worker process from the same codebase** gives much of the isolation at little cost.

### 4.2 Service-oriented architecture

SOA organizes capabilities as services with contracts, often across an enterprise and historically around a central integration bus. The idea of contracts remains sound; business logic accumulating in the bus was a common problem.

### 4.3 Microservices

Small services aligned to business capabilities, **independently deployable**, owning their data.

```mermaid
flowchart LR
  GW["API gateway"] --> S["Scheduling service"] --> SDB[("scheduling db")]
  GW --> P["Patient service"] --> PDB[("patient db")]
  S -->|sync: contact card| P
  S -->|events| BR["Broker"]
  BR --> N["Notification service"]
  BR --> B["Billing service"] --> BDB[("billing db")]
```

- **Gains:** independent release, scaling and fault isolation, **if** designed for it.
- **New failure points:** every network hop, the broker, version skew, partial completion.
- **You now need:** automated delivery, central logs and tracing, contract testing, service identity, on-call ownership.
- There are no cross-service joins or single transactions; you design workflows with compensation.

A service should be owned by one team and deployable without coordinating with others. If not, ask what the split bought.

### 4.4 Event-driven architecture

Producers publish facts; consumers react.

| Variant | Event carries | Trade-off |
|---|---|---|
| Notification | An ID; consumer calls back | Small and fresh, but couples at runtime |
| State transfer | The data needed | Autonomy, but copies and staleness |
| Event sourcing | Events **are** the stored truth | History and replay; schema evolution and projections are hard |

Event sourcing is a separate, demanding choice. Using events between modules does not require it.

**Choreography** (each reacts) is loosely coupled but the workflow is hard to see. **Orchestration** (a coordinator directs) is visible but central. Delivery is commonly **at least once**, so consumers must be idempotent.

### 4.5 Serverless

The provider runs and scales your code per request or event; you pay mostly for use. It is a hosting model, and also covers managed databases and queues.

On AWS Lambda, for example, a standard function runs for at most 900 seconds, and the default concurrent execution quota is 1,000 per region (adjustable; new accounts may start lower). Other options exist with different limits, so read the current quotas.

- **Strengths:** little server operation, scale to zero, good for spiky and event work.
- **Failure points:** cold starts, concurrency limits, **database connection storms** (use a pooler, Lesson 14), long-lived connections, harder local reproduction, provider coupling.

## 5. Quantitative examples

**Synchronous chains multiply availability.** If a request needs 5 dependencies in series, each 99.9% and independent (an assumption rarely exact): 0.999⁵ ≈ **99.5%**, about 216 minutes of failure per 30 days against 43 for one. With 10: ≈ 99.0%.

**Latency adds.** Five sequential 20 ms calls are 100 ms before any work, and tails compound (Lesson 10).

**Serverless concurrency** (Little's Law): 580 requests/s × 0.1 s = **58** concurrent executions. If one dependency slows and duration becomes 2 s, it is 1,160: above a 1,000 limit, with no code change.

**Cost crossover.** Compare `requests × duration × memory × unit price + per-request price` with `instances needed × hourly price × hours`, plus people's time. Fill it with current prices; steady high load often favors provisioned capacity, spiky low load often favors per-use, but compute it.

## 6. Comparison

| Driver | Modular monolith | Microservices | Serverless |
|---|---|---|---|
| Small team, moving fast | Strong fit | Weak | Good for some parts |
| Many teams blocking each other on releases | Limits reached eventually | Strong fit | Depends on design |
| One part needs very different scale | Separate process may suffice | Strong | Strong |
| Strong multi-step consistency | Simple | Hard | Hard |
| Little operations capacity | Good | Poor | Good, within limits |
| Spiky, idle-heavy load | Pays for idle | Pays for idle | Strong fit |

These are tendencies, not rules.

**Recommendation for the clinic system (a judgment with assumed drivers: one or two teams, 580 peak requests/s):** modular monolith, separate worker, outbox, managed database. Reconsider when you can show one of: teams repeatedly blocked on shared releases; a module whose load or failure behavior harms others despite process separation; an isolation requirement such as a regulated data boundary.

## 7. Implementation examples

### 7.1 One image, two roles

```yaml
services:
  api:
    build: .
    command: node dist/main.js
    ports: ["3000:3000"]
  worker:
    build: .
    command: node dist/worker.js
```

Database settings are omitted. In NestJS, `worker.ts` can use `NestFactory.createApplicationContext` with only the modules it needs, without an HTTP server.

### 7.2 Idempotent consumer

```sql
CREATE TABLE processed_events (consumer text, event_id uuid, processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id));
CREATE TABLE reminders (appointment_id text NOT NULL);

-- The same event delivered twice. The marker and the effect commit together.
WITH first_time AS (
  INSERT INTO processed_events (consumer, event_id)
  VALUES ('reminders', '00000000-0000-0000-0000-000000000001')
  ON CONFLICT DO NOTHING RETURNING event_id
)
INSERT INTO reminders (appointment_id) SELECT 'a1' FROM first_time;

WITH first_time AS (
  INSERT INTO processed_events (consumer, event_id)
  VALUES ('reminders', '00000000-0000-0000-0000-000000000001')
  ON CONFLICT DO NOTHING RETURNING event_id
)
INSERT INTO reminders (appointment_id) SELECT 'a1' FROM first_time;

SELECT count(*) AS reminders FROM reminders;
```

On PostgreSQL 16 the duplicate inserted nothing: **1** reminder. This works when the effect is in the same database transaction. An external SMS cannot join that transaction, so some duplicate or uncertainty remains (Lesson 14).

### 7.3 Extracting a service safely

1. Enforce the module interface and data ownership **inside** the monolith.
2. Make callers tolerate latency and failure.
3. Move asynchronous interactions to events.
4. Deploy the module separately, routing a small share of traffic.
5. Move its data, then remove the old path.

This incremental replacement is the **Strangler Fig** approach (Lesson 87).

## 8. Trade-offs

| Move | Gains | Pays |
|---|---|---|
| Split a service | Independent release and scaling | Network failure, operations, consistency work |
| Merge services | Simplicity, transactions | Shared release |
| Sync calls | Immediate answer | Availability and latency coupling |
| Events | Decoupled timing | Eventual consistency, tracing |
| Serverless | Less operation | Limits, lock-in, cold start |

## 9. Failure scenarios

**A. One service down, everything down.** A synchronous chain without fallbacks. *Fix:* asynchronous paths, timeouts, degraded responses.

**B. Lost events.** Database committed, publish failed. *Fix:* outbox.

**C. Function scale exhausts the database.** *Fix:* pooler, concurrency cap, queue in front.

**D. A feature needs five coordinated deploys.** *Fix:* boundaries are wrong; merge or re-cut.

**E. A poison message blocks a queue.** *Fix:* bounded retries, a dead letter queue with an owner.

## 10. Production considerations

- Before splitting, require: automated deploys and rollback, tracing, ownership, on-call.
- Budget for the platform: each service needs pipelines, alerts, secrets and patching.
- Record the choice and its **revisit triggers** in an ADR.

## 11. Common mistakes

1. Splitting by technical layer or by table.
2. A shared database across "independent" services.
3. Choosing microservices to fix tangled code.
4. Treating events as fire and forget.
5. Assuming serverless means no capacity planning.
6. Copying a very large company's architecture without its drivers.

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Place a system you know on the three questions of section 3.
2. Compute the availability of 4 serial dependencies at 99.95%.

**Level 2**
3. Run the API and worker from one codebase and kill the worker under load. What still works, and what accumulates?
4. Deliver an event three times to your consumer and prove one effect.

**Level 3**
5. A team split into 12 services with 4 developers and releases got slower. Diagnose and propose a path.
6. A serverless API works in testing and fails at 09:00 with database errors. Explain with numbers.

**Level 4**
7. Write an ADR comparing three styles for the clinic product at 10× load with five teams. Include weighted drivers, a diagram, migration steps and revisit triggers.

## 13. System design questions

1. Which part of the clinic system would you extract first, and what evidence would you need?
2. Design booking, payment and confirmation across three services. What happens when payment succeeds and confirmation fails?

## 14. Interview preparation

**"Monolith or microservices?"** Ask about teams, drivers and operational maturity first; propose a default and the triggers to change it.

**"What do microservices cost?"** Name consistency, latency, availability, observability and people.

**"Orchestration or choreography?"** Visibility and control versus independence; match to the workflow.

## 15. Key takeaways

- Division, deployment and communication are separate choices.
- Synchronous chains compound failure and latency.
- Independence needs independent data, deployment and ownership.
- Start as simple as the drivers allow, with boundaries that permit change.

## References

- Martin Fowler and James Lewis, *Microservices*: https://martinfowler.com/articles/microservices.html
- Martin Fowler, *MonolithFirst*: https://martinfowler.com/bliki/MonolithFirst.html
- Martin Fowler, *What do you mean by "Event-Driven"?*: https://martinfowler.com/articles/201701-event-driven.html
- Sam Newman, *Building Microservices* and *Monolith to Microservices*.
- AWS Lambda quotas: https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html

**Source types:** style definitions are conventions. Lambda quotas are vendor-specific and change. Availability and concurrency figures are calculations from stated assumptions. The recommendation is judgment.

**Next:** Lesson 20 — REST, HTTP semantics, resources, errors, pagination and filtering.
