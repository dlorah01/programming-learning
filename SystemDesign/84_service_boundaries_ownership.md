---
layout: default
title: "Lesson 84 — Service boundaries, data ownership and independent deployment"
---
# Lesson 84 — Service boundaries, data ownership and independent deployment

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 83](83_review_8_deployment_defense.md)

**Phase:** 9 · **Prerequisites:** Lessons 19, 58 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What is a bounded context?
2. What are coupling and cohesion?
3. Why can a transaction not span two databases for free?

<details markdown="1"><summary>Answers</summary>

1. A boundary within which a model and its terms have one meaning.
2. How much parts depend on each other; how strongly the contents of one part belong together.
3. It needs a distributed commit protocol, with blocking and failure cases; otherwise you use a saga and accept intermediate states.
</details>

## 1. Learning objectives

You will be able to:

- propose boundaries from business capabilities and change patterns;
- assign every piece of data one owner;
- test whether something can be deployed independently;
- decide between a module and a service;
- recognize a distributed monolith.

## 2. Context and intuition

A service boundary is mainly a boundary of **responsibility**: who decides, who stores, who changes it and who is called at night. The network is the expensive part, not the point.

In frontend terms: splitting an Angular app into libraries gives module boundaries. Micro-frontends add independent release, along with version and runtime coordination. Backend services are similar.

## 3. Technical foundations

### 3.1 Where to cut

Good signals: different business language, different rules, things that change together, different teams, very different scale or security needs. Weak signals: one service per table, per entity or per technical layer.

A candidate map for the clinic SaaS:

```mermaid
flowchart LR
  subgraph Sch[Scheduling: owns appointments, availability]
    S[API + DB]
  end
  subgraph Bil[Billing: owns invoices, payments]
    B[API + DB]
  end
  subgraph Not[Notifications: owns templates, delivery attempts]
    N[Worker + DB]
  end
  S -- AppointmentCompleted --> B
  S -- AppointmentBooked --> N
  B -- payment provider --> P[(External)]
```

**Why.** Booking must stay transactional, so availability and appointments stay together. Notifications can lag and fail separately. Billing has audit rules. **Failure points:** a lost or repeated event, a stale copy of clinic data, and a provider outage.

### 3.2 Data ownership

One owner writes each fact. Others get it through:

| Way | Fresh | Coupling |
|---|---|---|
| Call the owner | yes | runtime dependency |
| Consume events into a local copy | delayed | event contract, rebuild logic |
| Read a published view (same database) | yes | database is shared |
| Read the owner's tables | yes | **hidden and tight** |

A copy is fine when everyone knows it is a copy. A price on an issued invoice is not even a copy: it is billing's own historical fact.

### 3.3 The independent deployment test

Ask: can this team release a change to production today, without releasing anything else at the same time, and without breaking others? Usual blockers: a shared table, a shared library with business rules, lockstep API changes, and end-to-end tests that require every service.

### 3.4 Module or service?

```mermaid
flowchart TB
  A{Clear owner and data?} -- no --> M[Find the boundary inside the monolith]
  A -- yes --> B{Need independent release, scale or isolation?}
  B -- no --> MOD[Keep a module]
  B -- yes --> C{Team can operate it?}
  C -- no --> MOD
  C -- yes --> SVC[Extract a service]
```

## 4. Implementation lab

Ownership enforced inside one PostgreSQL database, before any extraction. It was run on PostgreSQL 16.

```js
import pg from 'pg';
const c = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' });
await c.connect();
const tryq = async (label, sql) => {
  try { const r = await c.query(sql); console.log(label.padEnd(34), JSON.stringify(r.rows ?? 'ok')); }
  catch (e) { console.log(label.padEnd(34), 'ERROR:', e.message); }
};

await c.query(`
  CREATE ROLE scheduling_app; CREATE ROLE billing_app;
  CREATE SCHEMA scheduling AUTHORIZATION scheduling_app;
  CREATE SCHEMA billing AUTHORIZATION billing_app;
  SET ROLE scheduling_app;
  CREATE TABLE scheduling.appointments (id int PRIMARY KEY, clinic_id int, patient_note text, status text);
  INSERT INTO scheduling.appointments VALUES (1, 7, 'private clinical note', 'completed');
  CREATE VIEW scheduling.billable_v1 AS
    SELECT id AS appointment_id, clinic_id FROM scheduling.appointments WHERE status = 'completed';
  GRANT USAGE ON SCHEMA scheduling TO billing_app;
  GRANT SELECT ON scheduling.billable_v1 TO billing_app;
`);

await c.query('SET ROLE billing_app');
await tryq('billing reads private table', 'SELECT * FROM scheduling.appointments');
await tryq('billing reads the contract', 'SELECT * FROM scheduling.billable_v1');

await c.query('SET ROLE scheduling_app');
await c.query('ALTER TABLE scheduling.appointments RENAME COLUMN status TO state');
await c.query('ALTER TABLE scheduling.appointments RENAME COLUMN clinic_id TO tenant_id');
console.log('-- owner renamed two private columns');
await c.query('SET ROLE billing_app');
await tryq('billing reads the contract', 'SELECT * FROM scheduling.billable_v1');
await c.query('SET ROLE scheduling_app');
await tryq('owner removes a contract column', `CREATE OR REPLACE VIEW scheduling.billable_v1 AS
  SELECT id AS appointment_id FROM scheduling.appointments WHERE state = 'completed'`);
await c.end();
```

Output:

```
billing reads private table        ERROR: permission denied for table appointments
billing reads the contract         [{"appointment_id":1,"clinic_id":7}]
-- owner renamed two private columns
billing reads the contract         [{"appointment_id":1,"clinic_id":7}]
owner removes a contract column    ERROR: cannot drop columns from view
```

Read it:

- Database permissions stopped billing from reading a clinical note. A code convention would not.
- `billable_v1` is a small published contract. The owner renamed private columns and the consumer saw no change, because the view follows the columns it was built on.
- PostgreSQL refused to remove a column with `CREATE OR REPLACE VIEW`. That protects only this path: someone can still drop the view or change what a column **means**.
- A view runs with its owner's rights on the tables by default, which is why this works. With row-level security, check [`security_invoker`](https://www.postgresql.org/docs/current/sql-createview.html) behavior carefully.

## 5. In NestJS (not run)

```ts
// scheduling/public.ts — the only file other modules may import
export interface AppointmentCompleted {
  eventId: string;
  appointmentId: string;
  clinicId: string;
  completedAt: string;
}

export abstract class SchedulingQueries {
  abstract isCompleted(clinicId: string, appointmentId: string): Promise<boolean>;
}
```

Enforce the import rule with a lint boundary rule. Note what the event does **not** carry: patient notes.

## 6. Quantitative check

Assume a booking request now calls three services in turn, each available 99.9% and adding 20 ms. Availability of those three is about 99.7%, and latency grows by about 60 ms before your own work. Independence is assumed (Lesson 83). Ask which calls can become events.

## 7. Failure scenario: the distributed monolith

Three services share one database and must be released together. A column change breaks two of them at 2 a.m., and no one knows who owns it.

Recovery: name an owner for each table, remove cross-writes first, replace cross-reads with contracts, then decide whether separate deployment is still worth it. Merging services back is a legitimate result.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Modular monolith | one deploy, local transactions | shared release and runtime |
| Services with own data | independent release and isolation | network failure, events, operations |
| Shared database | easy joins | hidden coupling |
| Local copies | autonomy | staleness and reconciliation |

## 9. Production considerations and common mistakes

- Cross-service reports need a read model or warehouse, not live joins.
- Plan reconciliation for every copy.
- Erasing personal data must reach every copy.
- Mistakes: cutting by entity; a "common" service everyone calls; shared domain libraries; extracting before the boundary is clean; more services than the team can operate.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For each table in a system you know, write its owner.

**Level 2.** Add a `scheduling` change that keeps the contract but changes a meaning. How would a test catch it?

**Level 3.** Draw the context map for the booking SaaS with sync calls, events and copies.

**Level 4.** Write the case for and against extracting Notifications, with numbers and a way back.

## 11. System design questions

1. Billing needs the clinic's name on invoices. How does it get it?
2. Two teams both want to write `patients`. What do you do?
3. Which operation in your design can no longer be atomic?

## 12. Interview preparation

Start from capabilities and data ownership. Say what stays in one transaction. Name the cost of the split and the evidence that would justify it.

## 13. Key takeaways

- One fact, one owner.
- Boundaries first inside the code, then on the network if needed.
- Independent deployment is the test.
- Shared tables are shared fate.

## References

- [Martin Fowler: Bounded Context](https://martinfowler.com/bliki/BoundedContext.html)
- [Martin Fowler: Monolith First](https://martinfowler.com/bliki/MonolithFirst.html)
- [microservices.io: Database per service](https://microservices.io/patterns/data/database-per-service.html)
- [PostgreSQL CREATE VIEW](https://www.postgresql.org/docs/current/sql-createview.html)

**Source types:** boundary guidance is convention and judgment; database behavior is PostgreSQL-specific and the lab was run; availability and latency figures are assumptions; the NestJS code was not run.

**Next:** Lesson 85 — Discovery, inter-service calls, tracing, versioning and testing.
