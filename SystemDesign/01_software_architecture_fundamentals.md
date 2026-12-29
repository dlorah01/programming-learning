---
layout: default
title: "Lesson 1 — What Software Architecture and System Design Are, and How Engineers Approach Design"
---
# Lesson 1 — What Software Architecture and System Design Are, and How Engineers Approach Design

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md)

**Phase 0 · Prerequisites:** none · **Study time:** about 2–3 hours, plus exercises

## 1. Learning objectives

After this lesson you should be able to:

1. Distinguish architecture, system design, high-level design, low-level design and implementation.
2. Separate functional requirements, quality attributes and constraints.
3. Turn a vague quality ("it must be fast") into a testable statement.
4. Reason from requirements to a simple design, and name what it costs.
5. Do a first capacity and availability estimate.
6. Record a decision in an ADR.

## 2. Context: why this exists

You already build features: a component, an endpoint, a table. Those answer **"how do I make this behavior happen?"** Architecture adds harder questions:

- What happens when 500 people do it at once?
- What happens when the email provider takes 30 seconds to answer?
- Can two teams change it without blocking each other?
- What will be painful to change in two years?

A feature can be correct on your machine and still fail in production because of concurrency, partial failure, data growth, cost or team structure. Architecture is the discipline of handling those forces deliberately.

## 3. Intuition: what "architecture" means

There is no single official definition. Three useful views:

| View | Idea | Practical test |
|---|---|---|
| Structure | The components, their responsibilities and how they communicate | Can you draw it and explain each arrow? |
| Decisions | The choices that are expensive to change | Would reversing this take days or quarters? |
| Shared understanding | What the builders agree is important about the system | Would two engineers describe it the same way? |

Martin Fowler's guide, drawing on Ralph Johnson, emphasizes the last view: architecture concerns whatever is important, as the experienced developers understand it.

**Analogy.** In a city, the road network and water pipes are architecture; the paint in one apartment is not. The analogy breaks in one way that matters: software can be restructured while running, so good architecture plans for change.

### Related terms

| Term | Main question | Example for a booking system |
|---|---|---|
| **Architecture** | Which structures and decisions shape the system's qualities? | One deployable app with isolated modules; PostgreSQL is the source of truth |
| **System design** | How do components, data and infrastructure work together to meet requirements? | API, database, worker, email provider, capacity, failure handling |
| **High-level design** | What are the major parts and flows? | Component and deployment diagrams |
| **Low-level design** | How does one part work inside? | Classes, table schema, the algorithm to find free slots |
| **Implementation** | What is the code? | The NestJS service and SQL |

These overlap. A "low-level" detail becomes architectural when a system quality depends on it. A single database constraint (section 7) can be one of the most important decisions you make.

## 4. Technical foundations

### 4.1 Four kinds of input

| Kind | Answers | Example |
|---|---|---|
| **Functional requirement** | What must it do? | Patients book, reschedule and cancel appointments |
| **Quality attribute** (non-functional requirement) | How well? | 99.9% monthly availability for booking |
| **Constraint** | What is already fixed? | Team of 4; must use AWS; budget of USD 3,000/month |
| **Assumption** | What do we believe but have not verified? | Peak traffic is 5× average |

Constraints come in several flavors: **technical** (existing PostgreSQL), **business** (launch in 3 months), **operational** (nobody is on call at night), **cost**, **organizational** (another team owns identity) and **legal** (health data rules).

Always label assumptions. An estimate built on assumptions is useful; one presented as measured data is dangerous.

### 4.2 The core quality attributes

| Attribute | Question | Example measure |
|---|---|---|
| Performance | How quickly does it respond under a stated load? | p95 latency of search under 300 ms at 500 RPS |
| Scalability | Can it handle growth by adding resources, at acceptable cost? | 10× tenants with similar latency |
| Availability | Is it usable when needed? | 99.9% of valid requests succeed |
| Reliability | Does it keep doing the *correct* thing over time, despite faults? | No confirmed booking is lost or doubled |
| Maintainability | How safely and cheaply can we change it? | A change usually touches one module |
| Security | Who can do what, and what resists abuse? | A clinic can never read another clinic's data |

**Availability is not reliability.** A service that always answers but sometimes double-books is available and unreliable.

**Performance is not scalability.** A system can be fast for 10 users and collapse at 1,000.

**p95 = 300 ms** means 95% of requests finish in 300 ms or less and 5% take longer. Averages hide that slow tail.

### 4.3 Make qualities testable

Use a **quality attribute scenario**: source, stimulus, conditions, expected response and measure.

- Weak: "The system must be fast and reliable."
- Strong: "When 500 requests per second search for free slots during the Monday morning peak, p95 latency is at most 300 ms and fewer than 0.1% of requests fail."
- Strong: "If the email provider is unavailable for one hour, bookings keep succeeding and every confirmation is sent within 15 minutes after it recovers."

The second scenario nearly designs the system for you: email cannot be a required step inside the booking request.

### 4.4 Trade-offs

Improving one quality usually costs another:

| Decision | Improves | Costs |
|---|---|---|
| Add a cache | Read latency, database load | Stale data, invalidation logic |
| Add a second copy of a server | Availability, capacity | Money, shared-state handling |
| Split into services | Independent deployment and scaling | Network failures, distributed data, operations |
| Encrypt and audit everything | Security, traceability | Latency, complexity, storage |

Richards and Ford state as their first law that everything in software architecture is a trade-off. The working consequence: "Which is best?" is incomplete. Ask "best for which requirements, at what cost?"

### 4.5 Reversibility

Spend effort in proportion to the cost of being wrong.

- **Easy to reverse:** a logging library behind a small wrapper, a cache TTL.
- **Hard to reverse:** the tenancy model, a public API contract, the partition key, splitting data across services.

## 5. A repeatable way to approach design

```mermaid
flowchart TD
  A[1. Clarify the problem and users] --> B[2. Functional requirements]
  B --> C[3. Quality targets and constraints]
  C --> D[4. Estimate load and data]
  D --> E[5. Core data model and invariants]
  E --> F[6. API and critical flows]
  F --> G[7. Simplest architecture that works]
  G --> H[8. Stress it: bottlenecks, failures, abuse, cost]
  H --> I{Meets targets?}
  I -- No --> G
  I -- Yes --> J[9. Record decisions and evolution triggers]
```

It is a loop, not a form. For a small internal tool, steps 1–4 may take ten minutes. For a payment system, step 8 may take weeks.

An **invariant** is a rule that must always hold, such as "a practitioner never has two overlapping active appointments". Find invariants early: they decide where you need strong guarantees and where you can relax.

For every box in a diagram, ask three questions:

1. **Load:** how much work reaches it?
2. **State:** what does it remember, and who else depends on that?
3. **Failure:** what happens if it is slow, wrong or gone?

## 6. Worked example: a clinic booking SaaS

### 6.1 Requirements

**Functional:** clinics publish schedules; patients search free slots, book and cancel; the system sends a confirmation.

**Quality targets (assumed for this exercise):** 99.9% availability; p95 under 300 ms for search and booking; zero double bookings; strict isolation between clinics.

**Constraints:** 4 engineers, TypeScript, AWS, launch in 3 months.

### 6.2 Estimate (all inputs are assumptions)

- 2,000 clinics × 100 appointments per clinic per day = **200,000 appointments/day**.
- About 50 API requests per appointment (searching, viewing) = **10,000,000 requests/day**.
- Average: 10,000,000 / 86,400 ≈ **116 RPS**.
- Peak factor 5: ≈ **580 RPS**.
- Writes: 3 per appointment lifecycle = 600,000/day ≈ **7 per second**, ≈ **35 per second** at peak.
- Storage: 2 KB per appointment including indexes and history = 400 MB/day ≈ **146 GB/year** (decimal units).

**What this tells us**

- Request traffic is mostly reads, roughly 16 per write (10,000,000 requests, 600,000 of them writes).
- These write rates are modest for a well-designed relational database. Sharding is not justified by these numbers.
- Storage is manageable, though history will eventually need a retention or partitioning policy.

It does **not** prove that one server is enough: query cost matters as much as request count. Load testing does that.

### 6.3 Simplest adequate architecture

```mermaid
flowchart LR
  U[Patients and staff<br/>browser] -->|HTTPS| LB[Load balancer]
  LB --> A1[App instance 1<br/>NestJS]
  LB --> A2[App instance 2<br/>NestJS]
  A1 --> DB[(PostgreSQL primary)]
  A2 --> DB
  DB -.replication.-> S[(Standby)]
  W[Notification worker] -->|polls outbox| DB
  W -->|HTTPS| E[Email provider]
```

| Component | Responsibility | If it fails |
|---|---|---|
| Load balancer | Spread requests, stop sending to unhealthy instances | Entry point is lost; use a redundant managed one |
| Two app instances | Business rules; keep no session state in memory | The other continues, if it can carry the whole load |
| PostgreSQL primary | Source of truth and invariants | Writes stop until failover completes |
| Standby | Copy ready for promotion | Redundancy is lost; asynchronous copies may also lag |
| Worker | Send confirmations outside the request | Messages wait in the database |
| Email provider | External delivery | Confirmations are delayed; bookings continue |

**Deliberately absent:** Redis, Kafka, Kubernetes and microservices. None yet solves a demonstrated problem here.

### 6.4 The critical flow

```mermaid
sequenceDiagram
  participant P as Patient
  participant API as API
  participant DB as PostgreSQL
  participant W as Worker
  participant E as Email
  P->>API: POST /appointments
  API->>DB: BEGIN, insert appointment and outbox row
  alt slot is free
    DB-->>API: COMMIT
    API-->>P: 201 Created
  else overlaps
    DB-->>API: constraint violation
    API-->>P: 409 Conflict
  end
  W->>DB: claim unsent outbox row
  W->>E: send confirmation
  W->>DB: mark sent
```

## 7. Implementation: where an architectural rule lives

### 7.1 The tempting bug

```ts
const taken = await repo.findOverlap(practitionerId, start, end);
if (taken) throw new ConflictException();
await repo.insert({ practitionerId, start, end }); // another request may have inserted
```

Two requests can both see "free" and both insert. It passes unit tests and fails under concurrency. An in-memory lock does not fix it, because there are two app instances.

### 7.2 Let the shared authority enforce it

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE appointments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid NOT NULL,
  practitioner_id uuid NOT NULL,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL CHECK (ends_at > starts_at),
  status          text NOT NULL DEFAULT 'booked'
                  CHECK (status IN ('booked', 'cancelled')),
  CONSTRAINT no_overlap EXCLUDE USING gist (
    practitioner_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status <> 'cancelled')
);

CREATE TABLE outbox (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id uuid NOT NULL REFERENCES appointments(id),
  type           text NOT NULL,
  sent_at        timestamptz
);
```

The default range includes the start and excludes the end, so 10:00–10:30 and 10:30–11:00 do not overlap. This is a PostgreSQL-specific feature; other databases need another technique. Tenant isolation is not solved by the `clinic_id` column alone: queries and authorization must enforce it.

### 7.3 Keep business rules independent of delivery details

```ts
// The application states what it needs (a "port").
export interface BookingStore {
  /** Saves the appointment and its confirmation request atomically. */
  book(input: NewAppointment): Promise<BookingResult>;
}

export interface NewAppointment {
  clinicId: string;
  practitionerId: string;
  startsAt: Date;
  endsAt: Date;
}

export type BookingResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'SLOT_TAKEN' };

export class BookAppointment {
  constructor(private readonly store: BookingStore) {}

  execute(input: NewAppointment): Promise<BookingResult> {
    if (input.endsAt <= input.startsAt) throw new Error('Invalid time range');
    return this.store.book(input);
  }
}
```

A PostgreSQL adapter implements `BookingStore` with one transaction and maps error code `23P01` (exclusion violation) to `SLOT_TAKEN`. The controller maps that to HTTP 409.

**Cost:** more files and indirection. It is worthwhile around important rules and external dependencies, and overkill for trivial CRUD.

## 8. Trade-off analysis

### 8.1 How should the confirmation email be sent?

| Option | Gains | Costs | Reasonable when |
|---|---|---|---|
| Call the provider inside the request | Simplest; immediate error | Provider latency and outages affect booking | Low-stakes internal tool |
| Fire-and-forget after commit | Fast and small | Lost if the process crashes | Losing a message is acceptable |
| Outbox table and worker | Intent survives crashes; no new infrastructure | Worker, polling, duplicates, cleanup | **Our case** |
| Outbox plus message broker | Higher throughput, many consumers | Another system to operate | Volume or fan-out demands it |

### 8.2 How does an architecture evolve?

```mermaid
flowchart LR
  A[Single app and database] -->|need redundancy| B[Two instances, standby]
  B -->|slow reads, measured| C[Indexes, then cache or replica]
  C -->|teams block each other| D[Stronger modules]
  D -->|module needs own scaling or ownership| E[Extract one service]
```

This is an illustration, not a mandatory ladder. Move when a **trigger** you can observe appears.

- **Why monoliths get hard to maintain:** usually not because they are one deployment, but because boundaries erode until every change can affect everything.
- **Why microservices are not automatically better:** they turn function calls into network calls and one transaction into several. If services must change and deploy together, you pay for distribution and get little independence.
- **Why more infrastructure can reduce reliability:** each *required* dependency multiplies into the total.

### 8.3 Availability arithmetic

Suppose a request needs a load balancer (99.95%), an app tier (99.9%) and a database (99.9%), failing independently:

`0.9995 × 0.999 × 0.999 ≈ 0.9975`, or about **99.75%**: below a 99.9% target although every part is 99.9% or better. These figures are illustrative, not vendor guarantees.

Redundancy helps: two independent 99% instances give `1 − 0.01² = 99.99%`. Real failures are often correlated (same bad deploy, same zone, same database), so treat that as an optimistic bound.

## 9. Failure scenarios

| Scenario | Effect | Response |
|---|---|---|
| Database primary fails | Bookings fail during failover | Automated failover, tested; clear error to users |
| Email provider is slow | Outbox grows | Worker timeout, backoff, alert on oldest unsent age |
| Response is lost after commit | Patient retries and sees "slot taken" for their own booking | Idempotency key (Lesson 21) |
| Worker crashes after send, before mark | Email sent twice | Accept, or use provider idempotency if offered |
| One instance dies at peak | Survivor may be overloaded | Size for N−1; load test it |
| Bad deployment | All instances fail together | Gradual rollout and rollback |

The lost response shows the key difference of distributed systems: a timeout tells you **that you do not know**, not that the operation failed.

## 10. Production considerations

- **Observability:** request rate, error rate, latency percentiles, database connections, oldest unsent outbox row.
- **Operations:** backups with *tested* restores. A standby is not a backup: a bad delete replicates too.
- **Security:** authorize every access by clinic; do not put health details in logs or email subjects.
- **Deployment:** schema changes must work with both old and new app versions during a rollout.
- **Cost:** a standby and second instance buy availability. State that price so the business can choose.

## 11. Communicating decisions

### 11.1 Architecture Decision Record

```markdown
# ADR-001: Deliver confirmations through a transactional outbox

Status: Proposed

## Context
Booking must succeed while the email provider is down, and confirmations
must not be silently lost. Team of 4; no broker in operation today.

## Decision
Write an outbox row in the booking transaction. A worker sends it.

## Alternatives
Synchronous call; fire-and-forget; message broker.

## Consequences
+ Booking no longer depends on the provider's availability.
+ No new infrastructure.
- Duplicate emails are possible.
- We must monitor backlog and delete old rows.

## Revisit when
Several consumers need the event, or polling measurably loads the database.
```

Do not rewrite history: when a decision changes, add a new ADR that supersedes the old one.

### 11.2 Diagrams

- One diagram, one question (structure, sequence or deployment).
- Label arrows with protocol or purpose.
- Show the trust boundary and external systems.
- The [C4 model](https://c4model.com) offers useful zoom levels: context, containers, components, code. A C4 "container" is a runnable unit or data store, not necessarily a Docker container.

### 11.3 Technical debt and evolution

**Technical debt** is a shortcut or outdated choice that makes future change costlier. It can be a sound decision if it is deliberate, recorded and revisited. **Evolutionary architecture** protects important properties with automated checks (often called *fitness functions*), for example a test that fails if the booking module imports another module's internals.

## 12. The role of senior, staff and principal engineers

Titles vary between companies. As a common pattern:

| Level | Typical scope | Typical contribution |
|---|---|---|
| Senior | A system or team | Designs soundly, exposes risks, mentors |
| Staff | Several teams | Aligns designs, solves cross-cutting problems |
| Principal | Organization | Shapes technical direction and long-term bets |

Some organizations have a separate "architect" role. In all cases, a design nobody understands or follows has not succeeded.

## 13. Common mistakes

1. Starting with "Let's use Kafka" instead of the problem.
2. Designing for imaginary scale while ignoring a real race condition.
3. Listing qualities without numbers.
4. Treating a diagram as the architecture while the code says otherwise.
5. Assuming a redundant component removes every single point of failure.
6. Copying a large company's design without its load, team or budget.
7. Presenting one option, so there is no visible trade-off.
8. Believing "simple" means careless. The simple design above still protects its invariant.

## 14. Practical exercises

Answer in writing before looking back.

**Level 1 — Recall**

1. Explain architecture versus implementation in your own words, with an example from your work.
2. Give a system that is available but unreliable, and one that is performant but not scalable.

**Level 2 — Apply**

{:start="3"}
3. Rewrite as measurable scenarios: "uploads should be quick", "the dashboard must never go down".
4. **Estimate.** A SaaS has 50,000 daily active users. Each makes 40 requests per day, 10% of them writes. Each write stores 1.5 KB. Peak factor is 8. Calculate average RPS, peak RPS, peak write RPS and yearly storage. State two assumptions that could change your design.
5. A request requires four independent services at 99.9% each. What is the combined availability and the downtime per 30 days?

**Level 3 — Judge**

{:start="6"}
6. Review this design: "A 3-person startup with 200 users runs 9 microservices on Kubernetes with Kafka, all sharing one database." List the problems, what you would ask first, and a simpler alternative.
7. **Debug.** After adding a second app instance, some users are randomly logged out. Give a likely cause and two fixes with their trade-offs.

**Level 4 — Build**

{:start="8"}
8. Create the two tables from section 7 in a Dockerized PostgreSQL. Fire 100 concurrent bookings for the same slot from Node.js. Verify that exactly one succeeds. Then remove the constraint, add the check-then-insert code and compare.

## 15. System design questions

For the booking system, justify each answer with a requirement:

1. What is the likely first bottleneck, and how would you confirm it?
2. What happens when traffic grows 10×? Which estimate changes your design?
3. Search results may be how stale? What about the booking itself?
4. What would you simplify with one engineer? What would change at 99.99%?
5. How would you move from the outbox poller to a broker without losing messages?
6. Draw the design from memory and mark every single point of failure.

## 16. Interview preparation

Practice each aloud in 3 minutes.

1. "What is software architecture?" — *Strong answers connect structure and costly decisions to quality attributes, with an example.*
2. "Monolith or microservices?" — *Ask about team, domain, scaling and deployment needs before choosing.*
3. "Design a booking system." — *Clarify, quantify, state the invariant, then draw.*
4. "Tell me about a decision you would now make differently." — *Give context, options, outcome and what signal you missed.*
5. "How do you convince a team your design is right?" — *Explicit criteria, alternatives, a prototype or measurement, and willingness to change.*

## 17. Key takeaways

- Architecture is the structures and costly decisions that determine a system's qualities.
- Requirements, constraints and assumptions come before technology.
- A quality without a measure cannot be designed or tested.
- Every decision has a cost; name it.
- Numbers rule designs in or out, but only measurement proves performance.
- Choose the simplest design that meets the targets and protects the invariants.
- Ask about load, state and failure for every component.
- Record why, and what would make you change your mind.

## 18. References

- Mark Richards and Neal Ford, [*Fundamentals of Software Architecture*, 2nd ed.](https://www.oreilly.com/library/view/fundamentals-of-software/9781098175504/) (2025): chapters 1–2 and the chapter on architectural decisions.
- Martin Kleppmann and Chris Riccomini, [*Designing Data-Intensive Applications*, 2nd ed.](https://www.oreilly.com/library/view/designing-data-intensive/9781098119058/) (2026): the opening chapters on trade-offs and non-functional requirements.
- Martin Fowler, [Software Architecture Guide](https://martinfowler.com/architecture) and [Architecture Decision Record](https://martinfowler.com/bliki/ArchitectureDecisionRecord.html).
- Michael Nygard, [Documenting Architecture Decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (2011).
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html) (vendor guidance).
- [Google Cloud Well-Architected Framework](https://docs.cloud.google.com/architecture/framework) (vendor guidance).
- Google, [Site Reliability Engineering: Embracing Risk](https://sre.google/sre-book/embracing-risk/).
- PostgreSQL documentation, [Range Types](https://www.postgresql.org/docs/current/rangetypes.html), including exclusion constraints.

**Source types:** availability arithmetic is theory (under its independence assumption); ADRs and C4 are industry conventions; the exclusion constraint is vendor-specific; the design choices here are recommendations for the stated assumptions.

---

**Next:** Lesson 2 — Requirements, constraints and quality attribute scenarios. Write `next`, `continua` or `siguiente`.
