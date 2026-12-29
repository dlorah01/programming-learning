---
layout: default
title: "Lesson 18 — Domain-Driven Design and bounded contexts"
---
# Lesson 18 — Domain-Driven Design and bounded contexts

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 17](17_layered_hexagonal_clean.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 16 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. What makes cohesion strong?
<details markdown="1"><summary>Answer</summary>Things grouped by the same business capability and reason to change (Lesson 16).</details>

{:start="2"}
2. What does dependency inversion require of the abstraction?
<details markdown="1"><summary>Answer</summary>That the policy side owns it and states it in its own terms (Lesson 17).</details>

{:start="3"}
3. Two teams both need "customer". Before reading on, would you share one model? Why?

## Learning objectives

By the end you can:

- Build a shared language with domain experts and notice where it forks.
- Classify subdomains and spend design effort accordingly.
- Draw a context map with the relationship between contexts.
- Design small aggregates around invariants.
- Protect your model from external ones with an anticorruption layer.

## 1. Context

Most expensive mistakes in business software are not about frameworks. They come from a wrong or blurred model: one `Patient` class that means a person receiving care, a billing payer and a marketing contact, changed by three teams. Domain-Driven Design (Eric Evans, 2003) is a set of practices for finding boundaries from the domain.

## 2. Intuition

The word "ticket" means one thing at a cinema, another on a help desk and another to a traffic officer. No dictionary entry serves all three well. A **bounded context** is the area within which a word has one meaning and one model.

## 3. Strategic design

### 3.1 Ubiquitous language

Use the same terms in conversation, code, APIs and tables **within a context**. Listen for trouble:

- "Booking" versus "appointment" versus "visit": synonyms, or different things?
- "Cancelled": does a no-show count? Does a clinic-initiated change?

In a Spanish-speaking domain, decide deliberately how terms like *cita*, *turno* and *consulta* map to code, and keep a glossary.

### 3.2 Subdomains

| Type | Meaning | Clinic example | Approach |
|---|---|---|---|
| Core | Where the product competes | Scheduling that reduces empty slots (assumed) | Best people, rich model |
| Supporting | Needed, specific, not differentiating | Clinic onboarding | Simple and adequate |
| Generic | Solved elsewhere | Authentication, payments, email | Buy or adopt |

The classification is a **business** judgment and changes over time.

### 3.3 Bounded contexts and the context map

```mermaid
flowchart LR
  ID["Identity (generic, vendor)"]
  SCH["Scheduling (core)"]
  BIL["Billing (supporting)"]
  NOT["Notifications (supporting)"]
  EXT["Partner calendar (external)"]
  PAY["Payment provider (external)"]
  EXT -->|anticorruption layer| SCH
  ID -->|conformist| SCH
  SCH -->|"published language: AppointmentAttended"| BIL
  SCH -->|"published language: AppointmentBooked"| NOT
  BIL -->|anticorruption layer| PAY
```

Arrows show the direction the **model or data** flows.

- **Responsibilities:** each context owns its model and data.
- **Failure points:** translation errors at boundaries, delayed events, an upstream change that downstream did not expect.
- **Why it matters:** the map exposes who can force change on whom, which is as much organizational as technical.

### 3.4 Relationship patterns

| Pattern | Meaning | Cost or risk |
|---|---|---|
| Partnership | Two teams succeed or fail together | Heavy coordination |
| Shared kernel | A small model both own | Every change needs agreement |
| Customer/supplier | Upstream plans for downstream needs | Negotiation |
| Conformist | Downstream adopts upstream's model | Their concepts leak into yours |
| Anticorruption layer | Downstream translates | Code to maintain |
| Open host service | Upstream offers a stable protocol to many | Compatibility burden |
| Published language | A documented shared format | Versioning |
| Separate ways | No integration | Duplication |

A bounded context is a **model boundary**, not automatically a microservice. A modular monolith can hold several. One context split across services usually hurts.

## 4. Tactical design

Use these where rules are rich; skip them for plain CRUD.

| Building block | Definition | Example |
|---|---|---|
| Entity | Identity persists as attributes change | `Appointment` |
| Value object | Defined by its values, immutable by design | `TimeRange`, `Money` |
| Aggregate | Cluster changed as one consistency unit, entered through its root | `Appointment` |
| Domain event | A fact that happened, named in past tense | `AppointmentCancelled` |
| Repository | Loads and saves aggregates | `Appointments` port |
| Domain service | A rule that belongs to no single object | Fee calculation across policies |

### 4.1 Aggregates and invariants

An **invariant** is a rule that must always hold. The aggregate is the boundary within which you enforce it in one transaction.

Guidelines popularized by Vaughn Vernon:

1. Protect true invariants inside the boundary.
2. Keep aggregates small.
3. Reference other aggregates by identity.
4. Update others eventually, usually through events.

These are guidelines. If two things truly must change atomically and live in one database, one transaction is legitimate; record why.

**The double-booking case.** "A doctor has no overlapping appointments" spans many appointments. Making the whole doctor calendar one aggregate would serialize every booking for that doctor and grow without bound. A practical choice is to keep `Appointment` as the aggregate and let a database exclusion constraint enforce the set rule, as in earlier lessons. The invariant lives in the database; the model should say so.

### 4.2 Domain events and integration events

A **domain event** is internal to the context. An **integration event** is a published contract for others. Translate between them, so that refactoring your model does not break consumers, and leave sensitive details out.

```mermaid
sequenceDiagram
  participant U as Use case
  participant A as Appointment
  participant DB as PostgreSQL
  participant W as Publisher
  participant B as Billing
  U->>DB: load (version 1)
  U->>A: cancel(now, noticeHours)
  A-->>U: AppointmentCancelled
  U->>DB: update where version = 1, insert outbox
  W->>DB: read outbox
  W->>B: integration event
```

## 5. Discovering the model

**Event storming** (Alberto Brandolini) is a workshop: place events on a timeline, then add the commands that cause them, the actors, policies and open questions. Boundaries tend to appear where vocabulary changes, ownership changes or a different team cares.

Ask experts for **examples and exceptions**: "Tell me about the last time a cancellation was disputed."

## 6. Implementation examples

### 6.1 Value object and aggregate

```ts
export class TimeRange {
  readonly start: Date;
  readonly end: Date;
  constructor(start: Date, end: Date) {
    if (!(start < end)) throw new Error('end must be after start');
    this.start = new Date(start);
    this.end = new Date(end);
  }
  overlaps(other: TimeRange): boolean { return this.start < other.end && other.start < this.end; }
}

export type Status = 'booked' | 'cancelled' | 'attended';
export type DomainEvent =
  | { type: 'AppointmentCancelled'; appointmentId: string; lateCancellation: boolean; occurredAt: Date };

export class Appointment {
  readonly id: string;
  readonly time: TimeRange;
  private current: Status;
  private events: DomainEvent[] = [];

  constructor(id: string, time: TimeRange, status: Status = 'booked') {
    this.id = id;
    this.time = time;
    this.current = status;
  }

  get status(): Status { return this.current; }

  /** The clinic's notice period is passed in: it is policy, not a constant. */
  cancel(now: Date, noticeHours: number): void {
    if (this.current !== 'booked') throw new Error(`cannot cancel a ${this.current} appointment`);
    if (now >= this.time.start) throw new Error('appointment already started');
    this.current = 'cancelled';
    const hoursLeft = (this.time.start.getTime() - now.getTime()) / 3_600_000;
    this.events.push({ type: 'AppointmentCancelled', appointmentId: this.id, lateCancellation: hoursLeft < noticeHours, occurredAt: now });
  }

  pullEvents(): DomainEvent[] { return this.events.splice(0); }
}
```

The notice period arrives from outside because clinics differ. Time is passed in so the rule can be tested.

### 6.2 Anticorruption layer

```ts
// Anticorruption layer: a partner calendar's vocabulary stops here.
export interface PartnerEvent { uid: string; begin: string; finish: string; st: 'C' | 'X' | string }

export interface BusyPeriod { externalId: string; start: Date; end: Date }

export function translate(event: PartnerEvent): BusyPeriod | { rejected: string } | null {
  if (event.st === 'X') return null; // cancelled on their side: not busy
  if (event.st !== 'C') return { rejected: `unknown status ${event.st}` };
  if (!/(Z|[+-]\d\d:\d\d)$/.test(event.begin) || !/(Z|[+-]\d\d:\d\d)$/.test(event.finish)) {
    return { rejected: 'timestamp without offset' };
  }
  const start = new Date(event.begin);
  const end = new Date(event.finish);
  if (!(start < end)) return { rejected: 'invalid range' };
  return { externalId: event.uid, start, end };
}
```

It rejects what it does not understand instead of guessing. A timestamp without an offset is ambiguous across time zones.

With Node 22 (`node --experimental-strip-types`), cancelling five hours ahead under a 24-hour policy marks it late, a second cancel throws `cannot cancel a cancelled appointment`, and the offset-less partner event is rejected.

### 6.3 Saving with optimistic concurrency

```sql
CREATE TABLE appointments (id text PRIMARY KEY, status text NOT NULL, version int NOT NULL);
CREATE TABLE outbox (id bigserial PRIMARY KEY, type text NOT NULL, payload jsonb NOT NULL);
INSERT INTO appointments VALUES ('a1', 'booked', 1);

-- First writer: loaded version 1
WITH changed AS (
  UPDATE appointments SET status = 'cancelled', version = version + 1
   WHERE id = 'a1' AND version = 1
  RETURNING id
)
INSERT INTO outbox (type, payload)
SELECT 'AppointmentCancelled', jsonb_build_object('appointmentId', id) FROM changed;

-- Second writer: also loaded version 1, so nothing changes and no event is written
WITH changed AS (
  UPDATE appointments SET status = 'attended', version = version + 1
   WHERE id = 'a1' AND version = 1
  RETURNING id
)
INSERT INTO outbox (type, payload)
SELECT 'AppointmentAttended', jsonb_build_object('appointmentId', id) FROM changed;

SELECT status, version, (SELECT count(*) FROM outbox) AS events FROM appointments;
```

On PostgreSQL 16 the second writer inserted zero rows: final state `cancelled`, version 2, one event. The application must check the affected row count and then reload, retry or report a conflict.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Separate models per context | Each stays clear | Translation, duplication, lag |
| One shared model | No translation | Everyone coupled to every change |
| Rich aggregates | Rules in one place | Mapping and learning cost |
| Small aggregates | Less contention | Eventual consistency between them |
| Anticorruption layer | Model protected | Extra code and tests |
| Conforming | Cheap now | Their changes become yours |

## 8. Failure scenarios

**A. God entity.** `Patient` has 80 columns and everyone writes it. *Fix:* separate contexts, one owner per fact.

**B. Giant aggregate.** Saving a clinic loads thousands of appointments and concurrent edits conflict. *Fix:* split by invariant.

**C. Leaked external model.** A partner renames a status and your rules break in five places. *Fix:* translate at the edge; alert on unknown values.

**D. Anemic model with scattered rules.** Cancellation is checked differently in API and import job. *Fix:* put the rule with the state it protects.

**E. Contexts drawn from the database.** One context per table gives chatty, tightly coupled parts. *Fix:* draw from capabilities and language.

## 9. Production considerations

- Keep the glossary and context map in the repository; review them when terms change.
- Version integration events and test consumers (Lesson 21).
- Monitor rejected translations and outbox age.
- Health data needs stricter handling: decide which context owns it and what leaves it. Legal obligations depend on jurisdiction; get qualified advice.

## 10. Common mistakes

1. Starting with tactical patterns and never talking to the domain.
2. One canonical enterprise model.
3. Equating bounded context with microservice.
4. Aggregates shaped like the ORM's relations.
5. Publishing internal events as public contracts.
6. Full DDD ceremony on a settings screen.

## 11. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Write a ten-term glossary for a domain you know. Mark words with two meanings.
2. Entity or value object: email address, patient, price, invoice line, appointment time?

**Level 2**
3. Add `markAttended` with its invariants and tests.
4. Run a solo event storm for "patient reschedules": events, commands, policies, open questions.

**Level 3**
5. Billing needs the price at booking time, but clinics change price lists. Who owns which data, and what travels in the event?
6. A rule says a patient may hold at most three future appointments. Where do you enforce it, and what happens under concurrency?

**Level 4**
7. Produce a context map for a marketplace with search, booking, payments, reviews and support. Label each relationship, pick the core domain and defend it in an ADR.

## 12. System design questions

1. You acquire a competitor with a different scheduling model. Integrate, conform or separate?
2. How would you extract Billing from a monolith whose tables join everything?

## 13. Interview preparation

**"What is a bounded context?"** A boundary where a model and its language are consistent, with an example of one word meaning two things.

**"How big should an aggregate be?"** As small as its true invariants allow. Discuss contention and what becomes eventual.

**"When would you not use DDD?"** Simple data entry, prototypes, generic subdomains you should buy.

## 14. Key takeaways

- Language reveals boundaries.
- Invest modelling effort in the core domain.
- Aggregates protect invariants; keep them small.
- Translate at boundaries.
- Model boundaries and deployment boundaries are separate decisions.

## References

- Eric Evans, *Domain-Driven Design*, 2003; and the *DDD Reference*: https://www.domainlanguage.com/ddd/reference/
- Vaughn Vernon, *Effective Aggregate Design*: https://www.dddcommunity.org/library/vernon_2011/
- Martin Fowler, *Bounded Context*: https://martinfowler.com/bliki/BoundedContext.html
- Alberto Brandolini, *Event Storming*: https://www.eventstorming.com/

**Source types:** DDD patterns are design practice from their authors, not standards. Vernon's aggregate rules are guidelines. The subdomain classification of the clinic is an assumption. Code results come from one sandbox.

**Next:** Lesson 19 — Monolith, modular monolith, SOA, microservices, events, serverless.
