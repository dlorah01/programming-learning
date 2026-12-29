---
layout: default
title: "Lesson 21 — Idempotency, versioning, OpenAPI and contract testing"
---
# Lesson 21 — Idempotency, versioning, OpenAPI and contract testing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 20](20_rest_api_design.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 20 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. A `POST` times out. Why is a blind retry dangerous?
<details markdown="1"><summary>Answer</summary>The first attempt may have succeeded, so the retry can create a second effect (Lessons 11 and 14).</details>

{:start="2"}
2. What does `If-Match` protect against, and how is it different from deduplication?
<details markdown="1"><summary>Answer</summary>Lost updates from concurrent edits. It does not recognize that two creation requests are the same intention (Lesson 20).</details>

{:start="3"}
3. What made the consumer in Lesson 19 idempotent?
<details markdown="1"><summary>Answer</summary>A marker for the processed event, committed in the same transaction as the effect.</details>

## Learning objectives

By the end you can:

- Implement idempotent creation that holds under concurrency.
- Classify a change as compatible or breaking.
- Deprecate and remove safely.
- Use an OpenAPI description as a checkable contract.
- Test that a change will not break real consumers.

## 1. Context

Mobile apps stay installed for months, partners deploy on their own schedule, and networks retry. An API has to survive **repetition** and **change**.

## 2. Intuition

An idempotency key is a ticket number on your request: showing the same ticket twice gets you the same answer, not a second meal. A contract test is a customer telling you which dishes they actually order, so you know what you may change.

## 3. Idempotency

**Idempotent** means repeating the operation has the same intended effect as doing it once. For `POST`, you add this with a client-chosen **idempotency key**. The `Idempotency-Key` header is widely used; at the time of writing it is an IETF draft, not an RFC.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as API
  participant DB as PostgreSQL
  C->>S: POST, key K
  S->>DB: BEGIN, claim K
  S->>DB: insert appointment, store response, COMMIT
  S--xC: response lost
  C->>S: POST again, key K
  S->>DB: claim K fails: exists
  S->>DB: read stored response
  S-->>C: same 201
```

### 3.1 Design decisions

| Decision | Guidance |
|---|---|
| Who creates the key | The client, once per **user intention**, reused across retries |
| Scope | Per tenant or account, so keys cannot collide or leak across customers |
| Same key, different body | Reject (the draft uses 422); store a fingerprint |
| Concurrent duplicate | Wait briefly or reject with 409 |
| What to store | Status and body, minimal personal data |
| Retention | Longer than any client's retry window; document it |
| Which failures to store | Deterministic outcomes; not transient errors you want retried |

A key generated anew on each retry is useless.

### 3.2 Implementation

```sql
CREATE TABLE idempotency_keys (
  tenant_id   text NOT NULL,
  key         text NOT NULL,
  fingerprint text NOT NULL,
  status      int,
  body        jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);
CREATE TABLE appointments (id serial PRIMARY KEY, slot_id text NOT NULL);
```

```ts
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export interface Stored { status: number; body: unknown }
export type Outcome =
  | ({ kind: 'executed' | 'replayed' } & Stored)
  | { kind: 'key-reused' }      // same key, different request -> 422
  | { kind: 'in-progress' };    // first attempt still running -> 409

// Caller must build `request` with a stable field order.
export const fingerprint = (request: unknown) =>
  createHash('sha256').update(JSON.stringify(request)).digest('hex');

export async function idempotent(
  pool: Pool,
  scope: { tenantId: string; key: string; request: unknown },
  effect: (tx: PoolClient) => Promise<Stored>,
): Promise<Outcome> {
  const hash = fingerprint(scope.request);
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    await tx.query(`SET LOCAL lock_timeout = '2s'`);
    // Waits here if another transaction holds the same uncommitted key.
    const claim = await tx.query(
      `INSERT INTO idempotency_keys (tenant_id, key, fingerprint) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id, key) DO NOTHING`, [scope.tenantId, scope.key, hash]);

    if (claim.rowCount === 0) {
      const { rows } = await tx.query(
        'SELECT fingerprint, status, body FROM idempotency_keys WHERE tenant_id = $1 AND key = $2',
        [scope.tenantId, scope.key]);
      await tx.query('COMMIT');
      if (rows[0].fingerprint !== hash) return { kind: 'key-reused' };
      return { kind: 'replayed', status: rows[0].status, body: rows[0].body };
    }

    const result = await effect(tx); // only database work belongs here
    await tx.query('UPDATE idempotency_keys SET status = $3, body = $4 WHERE tenant_id = $1 AND key = $2',
      [scope.tenantId, scope.key, result.status, JSON.stringify(result.body)]);
    await tx.query('COMMIT');
    return { kind: 'executed', ...result };
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => {});
    if ((error as { code?: string }).code === '55P03') return { kind: 'in-progress' };
    throw error;
  } finally {
    tx.release();
  }
}
```

**Why it works:** the unique constraint decides the winner, and the key, effect and stored response commit together. If the winner rolls back, a waiting duplicate proceeds. If the effect returns a business failure, make sure it has not written partial data before you store that result.

**Measured** on PostgreSQL 16: 20 concurrent requests with one key produced 1 `executed`, 19 `replayed` and **1** appointment. The same key with another slot gave `key-reused`. A duplicate arriving while the first ran longer than `lock_timeout` gave `in-progress`.

**Cost:** duplicates hold a pool connection while waiting.

**External effects** (payment, SMS) cannot be in this transaction. Then: commit an `in_progress` record, call the provider with **its** idempotency key, record the result, and reconcile records stuck in progress. "Unknown" is a real state.

## 4. Change and compatibility

| Change | Usually |
|---|---|
| Add an optional request field | Compatible |
| Add a response field | Compatible **if** clients ignore unknown fields |
| Add an enum value in responses | Breaking for strict clients |
| Make an optional request field required | Breaking |
| Remove or rename a field | Breaking |
| Tighten validation or lower a limit | Breaking |
| Change meaning, units, time zone or default ordering | Breaking, and invisible to schema tools |
| Change error codes clients branch on | Breaking |

"Compatible" depends on what consumers actually do. State the rules for them: ignore unknown fields, handle unknown enum values.

### 4.1 Versioning options

| Option | Gains | Pays |
|---|---|---|
| Evolve additively, no versions | One implementation | Discipline; old fields linger |
| Path (`/v2/`) | Visible, easy to route | Coarse; duplicate surface |
| Header or media type | Stable URLs | Harder to see, test and cache |
| Date-based per client | Fine-grained changes | Translation layers to maintain |

**Recommendation (judgment):** evolve additively; create a new version only for a change that cannot be expressed that way, and keep versions few.

### 4.2 Expand, migrate, contract

```mermaid
flowchart LR
  E["Expand: add the new form, keep the old"] --> M["Migrate consumers, measure old usage"]
  M --> D["Deprecate with a date"]
  D --> C["Contract: remove when usage is gone"]
```

Signal it at runtime too: `Deprecation` (RFC 9745) and `Sunset` (RFC 8594) headers, plus a link to the migration guide. Headers do not replace contacting owners. Old mobile builds may need a minimum-version mechanism designed **before** you need it.

## 5. OpenAPI

A machine-readable description of an HTTP API, used for review, documentation, client generation, mocks and checks. The current line is 3.2; many tools are still most solid on 3.1, so verify yours.

```yaml
openapi: 3.1.0
info:
  title: Clinic API
  version: 1.0.0
paths:
  /appointments:
    post:
      operationId: createAppointment
      parameters:
        - name: Idempotency-Key
          in: header
          required: true
          schema: { type: string, minLength: 16, maxLength: 128 }
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NewAppointment' }
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Appointment' }
        '409': { $ref: '#/components/responses/Problem' }
        '422': { $ref: '#/components/responses/Problem' }
components:
  schemas:
    NewAppointment:
      type: object
      required: [slotId, patientId]
      properties:
        slotId: { type: string }
        patientId: { type: string }
    Appointment:
      type: object
      required: [appointmentId, status]
      properties:
        appointmentId: { type: string }
        status: { type: string, description: 'Known values: booked, cancelled, attended. Clients must tolerate others.' }
  responses:
    Problem:
      description: Problem details
      content:
        application/problem+json:
          schema:
            type: object
            properties:
              type: { type: string }
              title: { type: string }
              status: { type: integer }
```

This document validates with `@apidevtools/swagger-parser`.

- **Design first:** write and review the description, then implement. Good for several consumers.
- **Code first:** generate it from decorators, as `@nestjs/swagger` does. Stays close to code, but review the generated diff.
- In CI, **lint** it and **diff** it against the released version with a breaking-change detector such as `oasdiff`.

A description is only true if something checks the implementation against it.

## 6. Contract testing

```mermaid
flowchart LR
  Con["Consumer tests: what I send and read"] -->|publishes contract| Broker["Contract store"]
  Broker -->|verify| Pro["Provider pipeline"]
  Pro -->|result| Gate["Safe to deploy?"]
```

In **consumer-driven contract testing** (for example with Pact), each consumer records expectations, and the provider verifies them before deploying. It catches breaks without running the whole system. It does not prove business correctness, performance, or anything about consumers that publish no contract.

A minimal illustration of a **tolerant reader**, runnable with `node --test`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The consumer states only what it actually reads.
function parseAppointment(body) {
  assert.equal(typeof body.appointmentId, 'string');
  assert.equal(typeof body.status, 'string');
  const label = { booked: 'Reservada', cancelled: 'Cancelada', attended: 'Atendida' }[body.status] ?? 'Desconocido';
  return { id: body.appointmentId, label };
}

test('tolerates added fields', () => {
  assert.equal(parseAppointment({ appointmentId: 'a1', status: 'booked', room: '2' }).label, 'Reservada');
});
test('tolerates a new status', () => {
  assert.equal(parseAppointment({ appointmentId: 'a1', status: 'no_show' }).label, 'Desconocido');
});
test('fails on a renamed field', () => {
  assert.throws(() => parseAppointment({ id: 'a1', status: 'booked' }));
});
```

All three tests pass. A real contract test also runs the expectations **against the provider**.

For public APIs you cannot collect contracts from everyone. Use schema diffing, usage telemetry and a conservative compatibility policy.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Idempotency keys | Safe retries | Storage, a write per request, expiry rules |
| Natural unique constraint | Simple | Only fits some operations; no stored response |
| Long version support | Happy consumers | Maintenance and security surface |
| Strict request validation | Early errors | Less room to evolve |
| Generated clients | Type safety | Regeneration and possible strictness on unknown values |

## 8. Failure scenarios

**A. Double charge despite keys.** The key was generated per attempt. *Fix:* per intention, persisted by the client.

**B. Duplicate after two days.** A queued client retried after the key expired. *Fix:* align retention with retry windows.

**C. Mobile app crashes after a release.** New enum value. *Fix:* unknown-value handling shipped before you emit it.

**D. Silent wrong data.** A field changed from local time to UTC with the same type. *Fix:* add a new field; never change meaning in place.

**E. Check-then-insert race.** `SELECT` for the key, then `INSERT`. *Fix:* let the constraint decide.

## 9. Production considerations

- Purge expired keys in batches.
- Watch replay rate, `key-reused` count and stuck `in_progress` records.
- Record API version and client identifier in logs so you know who still uses old behavior.
- Treat keys as untrusted input: limit length.

## 10. Common mistakes

1. Idempotency check outside the transaction.
2. Keys not scoped to tenant.
3. Caching a transient 500 forever.
4. Calling a change compatible because the schema still validates.
5. Deprecating without measuring usage.
6. Publishing a specification nobody verifies.

## 11. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Classify as compatible or not: new optional query parameter; `maxLength` reduced; default page size changed; new error `code`.
2. Explain idempotent versus safe with your own endpoints.

**Level 2**
3. Add the module above to a NestJS create endpoint, mapping outcomes to HTTP responses. Write the concurrency test.
4. Run an OpenAPI diff between two versions of your API and review every finding.

**Level 3**
5. A partner reports occasional duplicates although they send keys. List at least four causes and the evidence for each.
6. Rename `startsAt` to `startTime` with 3 consumers, one of which updates twice a year. Write the plan.

**Level 4**
7. Write an API evolution policy and ADR: compatibility rules, versioning, deprecation timeline, contract checks in CI, and exceptions for security fixes.

## 12. System design questions

1. Design idempotency for a payment API across two regions. What breaks if each region has its own key table?
2. How would you evolve webhook payloads that thousands of customers consume?

## 13. Interview preparation

**"How do you implement idempotency?"** Key, scope, fingerprint, atomic claim, stored response, expiry, external calls. Mention the race.

**"How do you version APIs?"** Start with compatibility rules and additive change, then versioning, deprecation and telemetry.

## 14. Key takeaways

- Retries are certain; design for them.
- Let a constraint decide concurrent duplicates.
- Compatibility is about consumer behavior, not only schemas.
- Remove only what you have measured as unused.
- Contracts are worth what you verify.

## References

- IETF draft, *The Idempotency-Key HTTP Header Field*: https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- RFC 9745, Deprecation: https://www.rfc-editor.org/rfc/rfc9745
- RFC 8594, Sunset: https://www.rfc-editor.org/rfc/rfc8594
- OpenAPI Specification: https://spec.openapis.org/oas/latest.html
- Pact documentation: https://docs.pact.io/
- oasdiff: https://github.com/oasdiff/oasdiff
- PostgreSQL, `INSERT ... ON CONFLICT`: https://www.postgresql.org/docs/current/sql-insert.html

**Source types:** RFCs are standards; the idempotency header is a draft that can change. Versioning styles are conventions. Measurements come from one sandbox. Recommendations are labelled judgment.

**Next:** Lesson 22 — GraphQL, gRPC, event interfaces, gateways and BFF.
