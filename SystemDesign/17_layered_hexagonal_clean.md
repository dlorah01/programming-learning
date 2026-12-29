---
layout: default
title: "Lesson 17 — Layered, N-tier, hexagonal, onion and Clean Architecture"
---
{% raw %}

# Lesson 17 — Layered, N-tier, hexagonal, onion and Clean Architecture

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 16](16_modularity_coupling_cohesion.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 16 · **Study time:** 3–4 hours

---

## 0. Retrieval warm-up

1. What did Parnas propose hiding inside a module?
<details markdown="1"><summary>Answer</summary>A design decision likely to change (Lesson 16).</details>

{:start="2"}
2. Why is a shared writable table expensive coupling?
<details markdown="1"><summary>Answer</summary>Any owner change can break the other writer or reader, and rules can be bypassed (Lesson 16).</details>

{:start="3"}
3. Where did the booking system enforce "no double booking"?
<details markdown="1"><summary>Answer</summary>In PostgreSQL, with a constraint, because an application-level check alone can race (Lessons 1 and 9).</details>

## Learning objectives

By the end you can:

- Distinguish **layers** (code organization) from **tiers** (deployment).
- Explain dependency inversion and draw the direction of dependencies in each style.
- Build a use case that runs without a framework or database.
- Decide, per feature, whether ports and adapters pay for themselves.

## 1. Context

NestJS gives you controller, service and repository. That is a good default and often enough. Problems appear when business rules live in controllers, decorators and SQL at once, so they cannot be tested or changed alone.

## 2. Intuition

A layered design is a building where each floor uses the floor below. A hexagonal design is a device with standard sockets: the core declares the sockets it needs, and databases, web frameworks and SMS providers are plugs.

## 3. Layers and tiers

- **Layer:** a logical grouping with a rule about who may call whom.
- **Tier:** a separately running part, usually across a network.

Three layers can run in one process. A three-tier web system (browser, application server, database) is about where code **runs**. Adding tiers adds network failure (Lesson 14); adding layers adds indirection.

### 3.1 Traditional layered

```mermaid
flowchart TD
  P["Presentation: controllers, DTOs"] --> A["Application / service"]
  A --> D["Data access: repositories, ORM"]
  D --> DB[("Database")]
```

- **Flow and dependency point the same way**, down.
- **Strengths:** familiar, little ceremony.
- **Failure points:** business rules drift into the database layer or controllers; the service depends on ORM types, so persistence changes reach the rules; "sinkhole" layers that only pass calls through.

## 4. Dependency inversion

The **Dependency Inversion Principle** (Robert Martin): high-level policy should not depend on low-level detail; both depend on an abstraction. The key is that the **policy owns** the abstraction and states it in its own words.

Do not confuse it with **dependency injection**, which is a way of supplying objects. NestJS can inject a concrete class everywhere and invert nothing.

```mermaid
flowchart LR
  subgraph Core
    U["bookAppointment use case"] --> R["domain rule: canBook"]
    U --> Port{{"Appointments port"}}
  end
  HTTP["HTTP controller"] -->|calls| U
  CLI["Import job"] -->|calls| U
  PG["PostgreSQL adapter"] -.->|implements| Port
  MEM["In-memory adapter"] -.->|implements| Port
  PG --> DB[("PostgreSQL")]
```

- **Driving (inbound) adapters** call the core: HTTP, CLI, queue consumer.
- **Driven (outbound) adapters** are called by it: database, SMS, clock.
- **Source dependencies point inward**, although the runtime call goes out to the database.
- **Failure points:** a port that mirrors one vendor's API; an in-memory fake that is more forgiving than the real database.

## 5. Three related styles

| Style | Origin | Picture | Emphasis |
|---|---|---|---|
| Hexagonal (ports and adapters) | Alistair Cockburn | Core with sockets | Inside versus outside; symmetry of inbound and outbound |
| Onion | Jeffrey Palermo | Concentric rings | Domain model at the center |
| Clean Architecture | Robert Martin | Concentric rings | Entities, use cases, interface adapters, frameworks; the dependency rule |

They share one rule: **business code does not import infrastructure**. The differences are mostly vocabulary and how finely the inside is divided. Choose the rule, then name folders as your team understands them. The six-sided shape has no meaning of its own.

## 6. Implementation

### 6.1 Core: domain, ports and use case

Shown in one file for reading; split by the comments in a real project.

```ts
// domain.ts — no framework, no SQL
export interface Slot { id: string; startsAt: Date; taken: boolean }

export type BookingError = 'slot-taken' | 'slot-in-past' | 'slot-not-found';

export function canBook(slot: Slot, now: Date): BookingError | null {
  if (slot.taken) return 'slot-taken';
  if (slot.startsAt <= now) return 'slot-in-past';
  return null;
}

// ports.ts — what the use case needs, in its own words
export interface Appointments {
  findSlot(slotId: string): Promise<Slot | null>;
  /** Atomically takes the slot. Returns null if someone else got it first. */
  reserve(slotId: string, patientId: string): Promise<{ appointmentId: string } | null>;
}
export interface Clock { now(): Date }

// book-appointment.ts — the use case
export type BookResult = { ok: true; appointmentId: string } | { ok: false; error: BookingError };

export function bookAppointment(deps: { appointments: Appointments; clock: Clock }) {
  return async (command: { slotId: string; patientId: string }): Promise<BookResult> => {
    const slot = await deps.appointments.findSlot(command.slotId);
    if (!slot) return { ok: false, error: 'slot-not-found' };
    const error = canBook(slot, deps.clock.now());
    if (error) return { ok: false, error };
    const reserved = await deps.appointments.reserve(command.slotId, command.patientId);
    return reserved ? { ok: true, ...reserved } : { ok: false, error: 'slot-taken' };
  };
}
```

The clock is a port because time affects the rule and tests need to control it.

The check in `canBook` gives a good error message. The **guarantee** that two people cannot take one slot comes from `reserve` being atomic. State that in the port's contract, because every adapter must honor it.

### 6.2 Tests without infrastructure

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookAppointment, type Appointments, type Slot } from './booking.ts';

function inMemory(slots: Slot[]): Appointments {
  return {
    async findSlot(id) { const s = slots.find((x) => x.id === id); return s ? { ...s } : null; },
    async reserve(id) {
      const s = slots.find((x) => x.id === id);
      if (!s || s.taken) return null;
      s.taken = true;
      return { appointmentId: `apt-${id}` };
    },
  };
}
const clock = { now: () => new Date('2027-01-04T12:00:00Z') };
const future = (): Slot => ({ id: 's1', startsAt: new Date('2027-01-05T12:00:00Z'), taken: false });

test('rejects a slot in the past', async () => {
  const book = bookAppointment({ clock, appointments: inMemory([{ ...future(), startsAt: new Date('2027-01-01T00:00:00Z') }]) });
  assert.deepEqual(await book({ slotId: 's1', patientId: 'p1' }), { ok: false, error: 'slot-in-past' });
});

test('only one of two concurrent requests wins', async () => {
  const book = bookAppointment({ clock, appointments: inMemory([future()]) });
  const results = await Promise.all(['p1', 'p2'].map((patientId) => book({ slotId: 's1', patientId })));
  assert.equal(results.filter((r) => r.ok).length, 1);
});
```

Run with `node --experimental-strip-types --test booking.test.ts` (Node 22): both pass.

The fake's `reserve` is atomic only because nothing awaits between its check and write. Passing this test says nothing about PostgreSQL.

### 6.3 The real adapter

```ts
import type { Pool } from 'pg';
import type { Appointments } from './booking.ts';

export function pgAppointments(pool: Pool): Appointments {
  return {
    async findSlot(slotId) {
      const { rows } = await pool.query(
        `SELECT id, starts_at, EXISTS (SELECT 1 FROM appointments a WHERE a.slot_id = s.id) AS taken
           FROM slots s WHERE id = $1`, [slotId]);
      return rows[0] ? { id: rows[0].id, startsAt: rows[0].starts_at, taken: rows[0].taken } : null;
    },
    async reserve(slotId, patientId) {
      const { rows } = await pool.query(
        `INSERT INTO appointments (slot_id, patient_id) VALUES ($1, $2)
         ON CONFLICT (slot_id) DO NOTHING RETURNING id`, [slotId, patientId]);
      return rows[0] ? { appointmentId: String(rows[0].id) } : null;
    },
  };
}
```

Test it against a real database. With 20 concurrent requests for one slot on PostgreSQL 16, this adapter produced **1** winner, relying on `appointments.slot_id UNIQUE`. This simple model is for the example; overlapping time ranges need the exclusion constraint from earlier lessons.

### 6.4 Wiring in NestJS

```ts
import { Module } from '@nestjs/common';
import { Pool } from 'pg';
import { bookAppointment } from './booking.js';
import { pgAppointments } from './pg-appointments.js';

export const BOOK_APPOINTMENT = Symbol('BOOK_APPOINTMENT');

@Module({
  providers: [
    { provide: Pool, useFactory: () => new Pool() },
    {
      provide: BOOK_APPOINTMENT,
      inject: [Pool],
      useFactory: (pool: Pool) =>
        bookAppointment({ appointments: pgAppointments(pool), clock: { now: () => new Date() } }),
    },
  ],
  exports: [BOOK_APPOINTMENT],
})
export class BookingModule {}
```

The framework appears only at the edge. (Import extensions depend on your TypeScript module settings.)

### 6.5 The hard part: transactions

If booking must also write an outbox row atomically, two independent repository calls are not enough. Options:

1. A port expressing the **whole atomic intention**: `reserveAndRecordEvent(...)`. Simple and honest.
2. A **unit of work** port that runs a function inside one transaction. Flexible, more machinery.
3. Passing ORM transaction objects through the core. This leaks infrastructure inward.

Prefer option 1 until several use cases need composition.

## 7. When does it pay?

| Situation | Suggestion |
|---|---|
| CRUD with validation | Layered; no extra ports |
| Real rules, state machines, money | Isolate domain and use cases |
| External provider that may change or is slow and flaky | Port around it |
| Several entry points (HTTP, jobs, imports) | A use case layer |
| Short-lived prototype | Keep it direct |

Mix styles: a modular monolith can use ports and adapters in scheduling and plain CRUD in settings. These are judgments, not rules.

**Cost, concretely:** for one operation, layered might be 3 files; a strict version with input port, output port, DTOs and mappers can be 8 or more. Multiply by 50 operations and ask what each extra file protects.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Layered | Speed, familiarity | Rules tied to persistence over time |
| Ports and adapters | Testable core, replaceable edges | Indirection and mapping |
| Domain objects separate from ORM entities | Model free to evolve | Mapping code and bugs |
| Fakes in tests | Fast feedback | Fakes drift from reality |

"We can swap the database later" is a weak reason on its own; database behavior (transactions, constraints, query shape) rarely swaps cleanly. Testability and isolating volatile rules are stronger reasons.

## 9. Failure scenarios

**A. Fake passes, production double-books.** The atomicity contract lived only in the fake. *Fix:* shared contract tests run against both adapters.

**B. Performance collapses.** A generic `findById` port forces N+1 queries. *Fix:* design ports around use case needs; allow dedicated read queries.

**C. A change to one field edits seven files.** Mapping ceremony without benefit. *Fix:* collapse layers that hide nothing.

**D. Vendor errors leak through.** The core catches a provider-specific code. *Fix:* the adapter translates into domain outcomes, including "unknown".

## 10. Production considerations

- Enforce the inward rule with a dependency check, as in Lesson 4: core folders may not import `pg`, `@nestjs/*` or provider SDKs.
- Put logging, metrics, timeouts and retries in adapters or at entry points, not inside domain rules.
- Keep authorization decisions that depend on business data in the use case, so every entry point gets them.
- Adopt incrementally: extract one painful rule, not the whole codebase.

## 11. Common mistakes

1. An interface for every class.
2. Ports named after technology (`IPostgresRepository`).
3. ORM entities passed to the UI.
4. Treating folder names as proof of architecture.
5. Business rules inside controllers or SQL triggers without a clear owner.
6. Calling dependency injection "inversion".

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. For a NestJS endpoint you know, draw the source dependency arrows. Which point outward from business code?
2. Explain layer versus tier with your own system.

**Level 2**
3. Add a `cancelAppointment` use case with a 24-hour rule. Test it without a database.
4. Write a contract test suite that runs the same cases against the fake and the PostgreSQL adapter.

**Level 3**
5. A team's "Clean Architecture" service takes a week for a new field. Diagnose and propose what to remove.
6. Booking plus outbox must be atomic. Implement option 1, then argue when you would move to option 2.

**Level 4**
7. Write an ADR choosing the internal style for each clinic module (Lesson 16). Include one module where you deliberately do **not** use ports.

## 13. System design questions

1. You must support a second SMS provider with failover. What does the port look like, and what behavior differences cannot be hidden?
2. How would you migrate a large layered codebase toward this without stopping features?

## 14. Interview preparation

**"Explain Clean Architecture."** State the dependency rule, give an example, then say when you would not use it.

**"Difference between hexagonal and layered?"** Direction of source dependencies and who owns the interfaces.

**"How do you test business logic?"** Pure domain tests, use cases with fakes, adapters against real infrastructure, a few end-to-end.

## 15. Key takeaways

- Layers organize code; tiers distribute it.
- Point source dependencies toward business rules where rules are worth protecting.
- A port includes behavior guarantees, not only method signatures.
- Fakes need the real thing as a check.
- Apply per module, and remove ceremony that hides nothing.

## References

- Alistair Cockburn, *Hexagonal Architecture*: https://alistair.cockburn.us/hexagonal-architecture/
- Jeffrey Palermo, *The Onion Architecture*: https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/
- Robert C. Martin, *The Clean Architecture*: https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
- Martin Fowler, *Presentation Domain Data Layering*: https://martinfowler.com/bliki/PresentationDomainDataLayering.html
- NestJS, custom providers: https://docs.nestjs.com/fundamentals/custom-providers

**Source types:** the styles are design conventions from their authors, not standards. The decision table and cost illustration are judgment. The test and concurrency results come from one sandbox.

**Next:** Lesson 18 — Domain-Driven Design and bounded contexts.

{% endraw %}
