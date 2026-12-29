---
layout: default
title: "Lesson 16 — Modularity, coupling, cohesion and separation of concerns"
---
# Lesson 16 — Modularity, coupling, cohesion and separation of concerns

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 15](15_review_phase_1.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 1 · **Study time:** 3–4 hours

---

## 0. Retrieval warm-up

1. What makes an architectural decision different from an implementation detail?
<details markdown="1"><summary>Answer</summary>Mainly its effect on quality attributes and the cost of changing it later (Lesson 1).</details>

{:start="2"}
2. What is an architectural fitness function?
<details markdown="1"><summary>Answer</summary>An automated or repeatable check that a chosen quality still holds, such as a rule forbidding imports of another module's internals (Lesson 4).</details>

{:start="3"}
3. From the last lab: why was releasing a connection early so effective?
<details markdown="1"><summary>Answer</summary>The connection was held, but idle, during a remote call, so the call's latency capped throughput (Lesson 15).</details>

## Learning objectives

By the end you can:

- Judge a module boundary by what it **hides** and what **changes together**.
- Name the kinds of coupling and say which are expensive.
- Find hidden coupling: shared data, timing and history.
- Enforce boundaries in a TypeScript and PostgreSQL codebase.
- Recognize when splitting costs more than it returns.

## 1. Context

You already split Angular apps into features and NestJS apps into modules. A folder is not a boundary. The test is practical: **when a requirement changes, how many places and people must change?**

## 2. Intuition

A good module is like a wall socket. You depend on the plug shape, not on how the power station works. A bad module is like wiring your appliance straight into the building's cables: it works, until someone rewires.

## 3. Technical foundations

### 3.1 The terms

- **Module:** a unit with a public interface and hidden internals. It may be a function, package, NestJS module or service.
- **Separation of concerns:** different reasons to think about the system live in different places.
- **Information hiding** (David Parnas, 1972): decompose by **design decisions likely to change**, and hide each inside one module. This is a different split from "one module per processing step".
- **Cohesion:** how strongly the things inside a module belong together.
- **Coupling:** how much one module depends on another, so that change spreads.

Aim for high cohesion and **low, explicit** coupling. Zero coupling means the parts are not one system.

### 3.2 Cohesion, from weak to strong

| Grouped because | Example | Verdict |
|---|---|---|
| Nothing in particular | `utils/` | Weak |
| Same technical kind | `controllers/`, `services/`, `entities/` for the whole app | Weak for change |
| Run at the same time | Everything done at startup | Weak |
| Same data | All operations on `Appointment` | Often good |
| Same business capability | Booking: rules, data, API, events | Usually strong |

Organizing only by technical layer means one feature change touches every folder.

### 3.3 Coupling, from worst to mildest

| Kind | What is shared | Example |
|---|---|---|
| Content | Internals | Importing another module's repository or private field |
| Common / data store | Mutable global state | Two modules writing the same table |
| Control | Flags steering behavior | `save(appt, { fromImport: true, skipEmail: true })` |
| Stamp | A large structure, few fields used | Passing the whole `Patient` to send a reminder |
| Data | Only what is needed | `sendReminder(phone, startsAt)` |
| Message / event | A published contract | `AppointmentBooked` |

The ordering comes from structured design (Stevens, Myers and Constantine); the last row extends it. Events remove a direct call, **not** the dependency on the message's meaning.

**Other dimensions that matter:**

- **Temporal:** A only works if B is available **now**.
- **Semantic:** both assume something unwritten, such as "times are in clinic local time".
- **Deployment:** they must be released together.
- **Team:** a change needs two teams to coordinate. **Conway's law** observes that system structure tends to mirror communication structure.

A related vocabulary is **connascence** (Meilir Page-Jones): two parts are connascent if changing one requires changing the other. Agreeing on a **name** is milder than agreeing on **argument position**, **meaning**, **algorithm** or **timing**. Strong connascence is acceptable when close together and costly when far apart.

### 3.4 Dependency direction

```mermaid
flowchart TD
  subgraph Before["Before: tangled"]
    B1["Booking"] --> N1["Notifications"]
    N1 --> B1
    B1 --> PT1[("patients tables")]
    N1 --> BT1[("booking tables")]
  end
  subgraph After["After: one direction, public interfaces"]
    B2["Booking"] -->|public API| P2["Patients"]
    B2 -->|AppointmentBooked| O[("outbox")]
    O --> N2["Notifications"]
    N2 -->|public API| P2
  end
```

- **Before:** a cycle means neither module can be understood, tested or extracted alone; table access bypasses every rule.
- **After:** booking owns booking rules; notifications reacts to a fact; patients alone reads patient data.
- **Failure points after:** the event can be delayed or delivered twice, so the consumer must be idempotent; the event schema is now a contract.
- **Why:** booking no longer waits for, or fails with, the SMS path.

### 3.5 Deep and shallow modules

John Ousterhout's heuristic: a **deep** module offers a small interface over substantial behavior; a **shallow** one exposes nearly as much as it does. A class per method, each with an interface and a factory, adds names to learn without hiding anything.

## 4. Measuring, carefully

- **Possible directed dependencies** among n modules: n(n − 1). Five modules: 20. Ten: 90. The point of rules is that only a few are allowed.
- **Instability** (Robert Martin): I = Ce / (Ca + Ce), where Ca is the number of modules depending on this one and Ce the number it depends on. A module with Ca = 4, Ce = 1 has I = 0.2: many rely on it, so change it carefully. It is a heuristic, not a quality score.
- **Change coupling:** how often two modules change in the same commit. It reveals dependencies that imports do not.

None of these has a universal threshold. Use trends and outliers to start a conversation.

## 5. Implementation examples

### 5.1 A public interface in NestJS

```ts
// src/modules/patients/patients.module.ts
import { Injectable, Module } from '@nestjs/common';

export interface ContactCard {
  phone: string;
  language: 'es' | 'en';
}

export abstract class PatientContacts {
  abstract contactCard(patientId: string): Promise<ContactCard | null>;
}

@Injectable()
class SqlPatientContacts extends PatientContacts {
  async contactCard(_patientId: string): Promise<ContactCard | null> {
    return null; // query the patients schema here
  }
}

@Module({
  providers: [{ provide: PatientContacts, useClass: SqlPatientContacts }],
  exports: [PatientContacts], // nothing else is injectable from outside
})
export class PatientsModule {}
```

`index.ts` then exports only `PatientsModule`, `PatientContacts` and `ContactCard`. NestJS `exports` limits **injection**, not TypeScript **imports**, so you also need the lint rule from Lesson 4:

```bash
npx depcruise --config .dependency-cruiser.cjs src
```

### 5.2 Data ownership in PostgreSQL

```sql
CREATE SCHEMA booking;
CREATE SCHEMA notifications;
CREATE ROLE booking_app LOGIN;
CREATE ROLE notifications_app LOGIN;

CREATE TABLE booking.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL,
  starts_at timestamptz NOT NULL
);
CREATE TABLE notifications.deliveries (
  id bigserial PRIMARY KEY,
  appointment_id uuid NOT NULL,
  sent_at timestamptz
);

GRANT USAGE ON SCHEMA booking TO booking_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA booking TO booking_app;
GRANT USAGE ON SCHEMA notifications TO notifications_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA notifications TO notifications_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA notifications TO notifications_app;
```

On PostgreSQL 16, `notifications_app` selecting from `booking.appointments` fails with `permission denied for schema booking`.

This is real enforcement only if each module connects with its own role. In one process with one pool it is not. Separate pools cost connections (Lesson 14), so many modular monoliths rely on schemas plus code rules, and add roles where the risk justifies it. In Supabase, also check which schemas are exposed through its APIs and what row-level security applies.

Note that `ON ALL TABLES` covers existing tables only; set default privileges or grant in each migration.

### 5.3 Find change coupling

```js
import { execFileSync } from 'node:child_process';

const log = execFileSync('git', ['log', '--since=12 months ago', '--no-merges', '--name-only', '--pretty=format:--commit--'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const touched = new Map(); // module -> commits
const pairs = new Map();   // "a|b" -> commits touching both
for (const commit of log.split('--commit--')) {
  const modules = [...new Set(
    commit.split('\n').map((f) => f.match(/^src\/modules\/([^/]+)\//)?.[1]).filter(Boolean),
  )].sort();
  if (modules.length > 8) continue; // skip bulk renames and formatting
  modules.forEach((a, i) => {
    touched.set(a, (touched.get(a) ?? 0) + 1);
    for (const b of modules.slice(i + 1)) pairs.set(`${a}|${b}`, (pairs.get(`${a}|${b}`) ?? 0) + 1);
  });
}

console.table([...pairs].map(([key, together]) => {
  const [a, b] = key.split('|');
  const share = together / Math.min(touched.get(a), touched.get(b));
  return { a, b, together, share: `${Math.round(share * 100)}%` };
}).sort((x, y) => y.together - x.together).slice(0, 10));
```

On a small synthetic repository, `booking` and `notifications` came out with 3 shared commits (75%). Read results with care: squashed pull requests, large commits and renames distort them.

### 5.4 Remove control coupling

```ts
// Before: the caller steers the internals.
declare function save(a: unknown, o: { fromImport?: boolean; skipEmail?: boolean }): Promise<void>;

// After: two intentions, each with its own rules.
export interface Booking {
  book(command: { slotId: string; patientId: string }): Promise<{ appointmentId: string }>;
  importHistorical(record: { externalId: string; startsAt: Date }): Promise<void>;
}
```

## 6. Trade-offs

| Move | Gains | Pays |
|---|---|---|
| Split a module | Independent change and testing | Interfaces to design, indirection |
| Merge modules | Simple calls and transactions | Larger blast radius of change |
| Duplicate a small rule | Independence | Risk of divergence |
| Share a library | One definition | Coordinated upgrades, hidden coupling |
| Events instead of calls | No waiting on the consumer | Delay, duplicates, harder tracing |
| Read through public API instead of joins | Ownership preserved | Extra queries; batch to avoid N+1 |

Duplicated **code** is not always duplicated **knowledge**. Two functions that look alike but change for different reasons should stay apart.

**Reporting** often needs joins across modules. Options: a documented read-only view owned by each module, or a separate reporting projection. Choose deliberately and record it.

## 7. Failure scenarios

**A. A column rename breaks another team at night.** Someone read the table directly. *Prevent:* ownership rules and published views.

**B. "Small change" takes three weeks.** The rule about cancellation fees is spread across UI, API, worker and SQL. *Fix:* give the rule one owner.

**C. The shared `common` package forces everyone to redeploy.** *Fix:* keep shared code small and stable; move domain types back to their owners.

**D. Services that must deploy together.** A **distributed monolith**: network failures without independence. *Fix:* merge, or repair the contract.

**E. A consumer breaks on a new status value.** Semantic coupling through an enum. *Prevent:* define how unknown values are handled and test the contract (Lesson 21).

## 8. Production considerations

- Introduce rules incrementally: record existing violations, forbid new ones, reduce the list.
- Give each module a named owner and a short statement of what it hides.
- Track change lead time and cross-module pull requests as signals.
- Refactor boundaries where change is frequent; stable ugly code may not be worth it.

## 9. Common mistakes

1. Folders named after layers, presented as modules.
2. A `shared` directory that grows forever.
3. Adding interfaces with one implementation and no reason to vary or isolate.
4. Believing events remove coupling.
5. Splitting into services to force modularity.
6. Letting every module query every table.

## 10. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify each: two services writing `users`; a boolean parameter that selects a code path; passing a whole request object to a formatter; publishing `InvoicePaid`.
2. A module has Ca = 1, Ce = 6. Compute I and say what you would watch.

**Level 2**
3. Run the change-coupling script on a repository of yours (adjust the path pattern). Explain the top two pairs.
4. Refactor one feature so that other modules can only use its public interface; add the dependency rule.

**Level 3**
5. Booking calls Notifications, and Notifications calls Booking to get appointment details. Remove the cycle in two different ways and compare.
6. A monthly report joins six modules' tables and blocks every schema change. Propose a path out without a big rewrite.

**Level 4**
7. Define modules for the clinic system (scheduling, patients, billing, notifications, identity). For each: what it hides, public interface, owned data, events. Write an ADR for the one boundary you are least sure about.

## 11. System design questions

1. How would you decide that a module should become a separate service? List evidence, not preferences.
2. Two teams both need "customer". One model or two? What flows between them? (Lesson 18 goes further.)
3. How do you keep boundaries intact across a year of deadline pressure?

## 12. Interview preparation

**"What is coupling and why care?"** Strong answers define it through the spread of change, give examples beyond imports (data, time, meaning), and say which they would accept.

**"Your codebase is a big ball of mud. What now?"** Find where change hurts, draw current dependencies, pick one seam, enforce it, repeat. No rewrite by default.

**"DRY or decoupled?"** Depends on whether the duplication is the same knowledge with the same reason to change.

## 13. Key takeaways

- Draw boundaries around decisions likely to change.
- Judge coupling by how change spreads, including data, time and meaning.
- Shared writable tables are among the most expensive couplings.
- A boundary that is not enforced will erode.
- Modularity comes before distribution.

## References

- D. L. Parnas, *On the Criteria To Be Used in Decomposing Systems into Modules*, CACM, 1972: https://dl.acm.org/doi/10.1145/361598.361623
- W. Stevens, G. Myers, L. Constantine, *Structured Design*, IBM Systems Journal, 1974.
- M. Page-Jones, *What Every Programmer Should Know About Object-Oriented Design*, 1995 (connascence).
- J. Ousterhout, *A Philosophy of Software Design*.
- R. C. Martin, *Clean Architecture*, 2017 (stability metrics).
- A. Tornhill, *Your Code as a Crime Scene* (change coupling).
- NestJS, modules: https://docs.nestjs.com/modules
- PostgreSQL, privileges: https://www.postgresql.org/docs/current/ddl-priv.html

**Source types:** information hiding, coupling taxonomies and connascence are design theory; the metrics are heuristics; NestJS and PostgreSQL behavior is product-specific. Recommendations are judgment.

**Next:** Lesson 17 — Layered, N-tier, hexagonal, onion and Clean Architecture.
