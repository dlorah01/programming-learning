---
layout: default
title: "Lesson 4 — Diagrams, ADRs, Technical Debt and Evolutionary Architecture"
---
# Lesson 4 — Diagrams, ADRs, Technical Debt and Evolutionary Architecture

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 3](03_estimation_fundamentals.md)

**Phase 0 · Prerequisites:** Lessons 1 and 2 · **Study time:** about 3 hours, plus exercises

## 0. Retrieval warm-up

1. State Little's Law and what `W` must be.
2. 2 million requests per day is about how many per second?
3. Why did a one-hour email outage determine the worker's size?
4. What are the six parts of a quality attribute scenario?
5. What is the difference between a constraint and a preference?

<details markdown="1">
<summary>Check your answers</summary>

1. L = λ × W; `W` is the mean time in the system.
2. About 23.
3. The backlog had to drain within 15 minutes while new messages kept arriving.
4. Source, stimulus, environment, artifact, response, response measure.
5. A constraint limits the solutions and has an owner; a preference is a choice still open to argument.
</details>

## 1. Learning objectives

1. Choose the diagram that answers a given question.
2. Draw context, container, sequence, deployment and data flow views.
3. Read a diagram for failure points and trust boundaries.
4. Write, supersede and maintain ADRs.
5. Classify and prioritize technical debt.
6. Protect architectural properties while the system evolves.

## 2. Context

A design lives in several heads. Without shared records, each person holds a different system, and six months later nobody remembers why a choice was made. Then the team either repeats the debate or fears changing anything.

Documentation earns its cost when it helps someone **decide, change or operate** the system.

## 3. Intuition: maps at different zoom

A road map, a floor plan and a wiring diagram describe one city, each for a different question. One diagram showing everything answers nothing.

```mermaid
flowchart TD
  Q{What is the question?}
  Q -->|What is in scope and who uses it?| A[Context]
  Q -->|What runs and what stores data?| B[Container]
  Q -->|How is one part organized?| C[Component]
  Q -->|In what order do things happen?| D[Sequence]
  Q -->|Where does it run and what fails together?| E[Deployment]
  Q -->|Where does sensitive data go?| F[Data flow]
```

## 4. The views, using the booking system

The [C4 model](https://c4model.com) provides context, container, component and code levels, plus supporting dynamic and deployment views. Context and container are enough for many teams. The Mermaid below follows C4 ideas using plain flowcharts.

### 4.1 Context

```mermaid
flowchart LR
  P[Patient] -->|books and cancels| S[Booking system]
  C[Clinic staff] -->|manages schedules| S
  S -->|requests delivery| E[[Email provider]]
  E -->|email| P
```

- **Components and responsibilities:** two kinds of user, our system, one external dependency.
- **Flow:** users act on the system; the system asks the provider to deliver.
- **Failure points:** the provider is outside our control.
- **Why:** it fixes the scope. Payments are absent because they are a non-goal.

### 4.2 Container

A C4 "container" is a runnable application or data store.

```mermaid
flowchart LR
  subgraph Internet
    B[Web app<br/>Next.js in browser]
    E[[Email provider]]
  end
  subgraph System[Booking system]
    API[API<br/>NestJS]
    W[Worker<br/>Node.js]
    DB[(PostgreSQL)]
  end
  B -->|JSON over HTTPS| API
  API -->|SQL over TLS| DB
  W -->|claims outbox rows| DB
  W -->|HTTPS| E
```

- **Responsibilities:** the API enforces authorization and use cases; the database holds truth and the overlap rule; the worker handles slow external work.
- **Failure points:** the database is shared by both processes, so it is the most critical.
- **Trust boundary:** everything from the browser is untrusted.
- **Why:** the worker is separate so provider delays do not consume API capacity.

### 4.3 Sequence: the uncertain outcome

```mermaid
sequenceDiagram
  participant W as Worker
  participant DB as PostgreSQL
  participant E as Email provider
  W->>DB: claim row with a lease
  W->>E: send
  E--xW: response lost
  Note over W,E: Was it sent? Unknown
  W->>DB: lease expires, row claimable again
  W->>E: send again
  E-->>W: accepted
  W->>DB: mark sent
```

This shows what a structure diagram cannot: a duplicate is possible. It also reveals a requirement on the schema: the outbox needs a claim or lease field, which Lesson 1's table did not have.

### 4.4 Deployment

```mermaid
flowchart TB
  U[Users] --> LB[Managed load balancer]
  subgraph Region
    LB --> A1
    LB --> A2
    subgraph Z1[Zone A]
      A1[API instance]
      P[(Primary)]
    end
    subgraph Z2[Zone B]
      A2[API instance]
      S[(Standby)]
      W[Worker]
    end
    A1 --> P
    A2 --> P
    W --> P
    P -.replication.-> S
  end
```

- **Components:** instances placed in two zones.
- **Failure points:** losing zone A loses the primary until failover; losing zone B loses the only worker until restarted. A region failure loses everything.
- **Why:** zones limit shared physical failure. Capacity after losing one instance must still be checked, as Lesson 3 showed.

### 4.5 Data flow with trust boundaries

```mermaid
flowchart LR
  subgraph Untrusted
    B[Browser]
  end
  subgraph Ours
    API[API] --> DB[(Health and contact data)]
    API --> L[Logs]
    DB --> W[Worker]
  end
  subgraph ThirdParty[Third party]
    E[Email provider]
  end
  B -->|name, contact, slot| API
  W -->|email address, time, no diagnosis| E
```

Ask at every arrow: what data, is it needed, who can read it, how long is it kept? Here the question "do logs contain contact data?" becomes a task.

### 4.6 Diagram checklist

- Title, scope and date or version.
- Every box has a name, type and responsibility.
- Every arrow has a direction and a label. State whether it means call or data.
- Solid and dashed lines have a legend.
- External systems and trust boundaries are visible.
- Current state and proposed state are never mixed without marking.

Keep diagrams as text in the repository so they are reviewed with the code.

## 5. Architecture Decision Records

Lesson 1 introduced the format. Now the lifecycle.

```mermaid
stateDiagram-v2
  [*] --> Proposed
  Proposed --> Accepted
  Proposed --> Rejected
  Accepted --> Superseded
  Accepted --> Deprecated
```

**Write one when** the decision is hard to reverse, affects several parts or teams, trades one quality for another, or will likely be questioned. Skip trivial, local choices.

**Example of a change forced by new evidence:**

```markdown
# ADR-002: Run six small API instances instead of two

Status: Proposed
Date: 2026-12-28
Related: ADR-001

## Context
The first deployment sketch had two instances. An estimate with an ASSUMED
10 ms CPU per request gives about 10 cores at 60% utilization at peak.
Two instances cannot lose one and keep that capacity at 2 cores each.

## Decision
Plan for six instances of 2 cores. Do not buy until a load test
measures CPU per request.

## Alternatives
Two instances of 10 cores; autoscaling from a smaller base.

## Consequences
+ Losing one instance removes a sixth of capacity.
- More processes and database connections to manage.

## Revisit when
The load test reports CPU per request.
```

A good ADR states the status of its evidence. Accepted records are not edited to say something else; write a new one and link both ways. Store them as `docs/adr/0002-api-capacity.md`.

| Document | Answers | Lifetime |
|---|---|---|
| RFC / design doc | What should we do? Invites discussion | Until decided |
| ADR | What did we decide and why? | Permanent history |
| Runbook | What do I do when it breaks? | Kept current |
| Diagram | What does it look like? | Kept current |

## 6. Technical debt

Ward Cunningham's metaphor: shortcomings cost **interest**, the extra effort on each later change. Fixing them is the **principal**.

Martin Fowler's quadrant:

| | Reckless | Prudent |
|---|---|---|
| **Deliberate** | "No time for design" | "Ship now, and we know the consequence" |
| **Inadvertent** | "What is layering?" | "Now we see how we should have done it" |

Prudent, inadvertent debt is normal: you learn by building.

**Prioritize by interest, not ugliness:**

`monthly interest ≈ changes touching it × extra hours per change`

| Item | Changes/month | Extra hours | Interest | Fix cost | Payback |
|---|---|---|---|---|---|
| Tangled booking rules | 8 | 3 | 24 h | 60 h | 2.5 months |
| Old report script | 0.5 | 2 | 1 h | 40 h | 40 months |

These figures are invented for illustration. Risk matters too: rarely changed code with a security hole is urgent although its "interest" looks low. A defect users hit today is a bug to fix, and calling it debt hides that.

Record each item with owner, interest, risk and trigger.

## 7. Evolutionary architecture

Requirements change, so design for **guided, incremental change**: small reversible steps, with automated checks protecting what matters. Ford, Parsons, Kua and Sadalage call such checks *fitness functions*.

| Property | Fitness function |
|---|---|
| Module boundaries | Dependency rule in CI |
| Latency | Load test threshold |
| Tenant isolation | Cross-tenant tests |
| API compatibility | Contract diff in CI |
| Recoverability | Scheduled restore drill |

### 7.1 Implementation: a boundary rule

Suppose modules live in `src/modules/<name>/` and others may import only their `index.ts`.

```js
// .dependency-cruiser.cjs
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-module-internals',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/[^/]+/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
  ],
};
```

```bash
npx depcruise --config .dependency-cruiser.cjs src
```

The rule reads: a file inside one module may not import from another module's insides. It does not cover code outside `modules/`, or coupling through shared database tables.

### 7.2 Changing a live design: expand and contract

To replace `outbox.sent_at` with richer delivery state:

1. **Expand:** add the new columns; old code still works.
2. **Migrate:** write both, backfill, then read the new ones.
3. **Contract:** after all instances use the new form and rollback no longer needs the old, remove it.

For replacing whole parts, the **Strangler Fig** approach routes one capability at a time to the new implementation (Lesson 87).

## 8. Trade-off analysis

| Choice | Gains | Costs |
|---|---|---|
| Diagrams as code | Reviewable, versioned | Less layout control |
| Visual whiteboard | Fast collaboration | Drifts from the code |
| Generated from infrastructure or code | Accurate structure | Shows what, not why; often noisy |
| Detailed documentation | Helps audits and onboarding | Maintenance, staleness |
| Strict fitness functions | Stops erosion | Friction; bad rules get bypassed |

My recommendation for a small team: a context diagram, a container diagram, a few critical sequences, ADRs and two or three checks.

## 9. Failure scenarios

| Failure | Effect | Countermeasure |
|---|---|---|
| Diagram out of date | Wrong diagnosis during an incident | Update in the same pull request |
| Decision lives in chat | Debate repeats | Turn the outcome into an ADR |
| "Temporary" shortcut with no trigger | Permanent | Owner and review condition |
| Rewrite justified by disliking the code | Long delay, lost behavior | Quantify, migrate incrementally |
| Check disabled after one false alarm | Silent erosion | Fix the rule; record exceptions |

## 10. Production considerations

- Link diagrams and runbooks from alerts.
- Include what is needed at 3 a.m.: dependencies, data stores, failover steps, owners.
- Do not put secrets or sensitive hostnames in widely shared documents.
- Review debt and ADR triggers on a regular schedule, and after incidents.

## 11. Common mistakes

1. One giant diagram.
2. Unlabeled arrows.
3. Drawing the intended design and calling it current.
4. ADRs listing no alternatives or no downsides.
5. Writing ADRs after the fact to justify a choice.
6. Calling every dislike "technical debt".

## 12. Exercises

**Level 1**

1. For each question pick a view: "Why are some emails duplicated?"; "What breaks if a zone fails?"; "Who can see patient data?"
2. Place in the quadrant: skipping tests to hit a demo, with a ticket to add them; a schema mistake discovered after a year of learning.

**Level 2**

{:start="3"}
3. Review this diagram description: boxes "Frontend", "Backend", "Data", two unlabeled double-headed arrows. List what is missing and redraw it for any app you know.
4. Draw the sequence for two patients booking the same slot.
5. Write ADR-003 for adding the outbox lease fields, with two alternatives.

**Level 3**

{:start="6"}
6. A module imports another module's repository "just for one report". Argue for and against allowing it, then propose a rule.
7. Given the debt table, what would you say to a product manager who wants features only this quarter?

**Level 4**

{:start="8"}
8. Create two modules, add the dependency rule, break it on purpose and watch CI fail.
9. **Project P0:** brief, context diagram and two ADRs for a SaaS you know. Send them for review.

## 13. System design questions

1. Which diagram would you draw first in an interview, and why?
2. Where are the single points of failure in the deployment view?
3. What would you simplify in this documentation for a two-person team?
4. How would you detect that the code no longer matches the container diagram?

## 14. Interview preparation

- Start with a context view, then containers, then one critical sequence.
- Narrate while drawing: responsibility, then connection, then failure.
- "How do you manage technical debt?" — give a measurable example and a trade-off.
- "Tell me about a decision that was reversed." — describe the new evidence and the migration.

## 15. Key takeaways

- One diagram answers one question.
- Sequences expose failures that structure hides.
- ADRs preserve reasons, evidence and triggers.
- Prioritize debt by interest and risk.
- Evolve in small reversible steps, guarded by automated checks.

## 16. References

- Simon Brown, [C4 model](https://c4model.com/diagrams).
- Michael Nygard, [Documenting Architecture Decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions).
- Martin Fowler, [Technical Debt](https://martinfowler.com/bliki/TechnicalDebt.html) and [Technical Debt Quadrant](https://martinfowler.com/bliki/TechnicalDebtQuadrant.html).
- Ford, Parsons, Kua and Sadalage, *Building Evolutionary Architectures*, 2nd ed.
- [dependency-cruiser rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md).

**Source types:** C4, ADRs and the debt quadrant are industry conventions; debt figures are invented; documentation choices are recommendations.

---

**Next:** Lesson 5 — A first repeatable design method.
