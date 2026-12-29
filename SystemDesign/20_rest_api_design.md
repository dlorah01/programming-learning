---
layout: default
title: "Lesson 20 — REST, HTTP semantics, resources, errors, pagination and filtering"
---
# Lesson 20 — REST, HTTP semantics, resources, errors, pagination and filtering

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 19](19_architecture_styles.md)

**Phase:** 2 — Application and interface architecture · **Prerequisites:** Lesson 12 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. Which methods are idempotent by HTTP's definition?
<details markdown="1"><summary>Answer</summary>Among the common ones: GET, HEAD, OPTIONS, PUT and DELETE. POST and PATCH are not by definition (Lesson 12).</details>

{:start="2"}
2. What does a 504 tell you about whether the work happened?
<details markdown="1"><summary>Answer</summary>Nothing (Lesson 12).</details>

{:start="3"}
3. Why should integration events differ from internal domain events?
<details markdown="1"><summary>Answer</summary>So internal refactoring does not break consumers (Lesson 18). The same applies to API representations and database rows.</details>

## Learning objectives

By the end you can:

- Model an API around resources and state transitions.
- Choose methods and status codes by their meaning.
- Return errors that a client can act on.
- Paginate and filter without slow queries or unstable results.
- Prevent lost updates with conditional requests.

## 1. Context

An API is the boundary you can least easily change: other people's code depends on it, including old mobile apps. Design it as a contract, not as a dump of your tables.

## 2. Intuition

Think of a public service counter with numbered files. You ask for a file, submit a form to open one, and get a clear slip saying why a form was refused and whether trying again makes sense.

## 3. REST in brief

REST (Roy Fielding, 2000) is an architectural style: client-server, stateless requests, cacheable responses, a uniform interface, layering. The uniform interface includes hypermedia, which many "REST" APIs omit. That is a pragmatic choice; call it HTTP+JSON if precision matters.

### 3.1 Resources

```mermaid
flowchart TD
  C["/clinics/{clinicId}"] --> D["/clinics/{clinicId}/doctors"]
  C --> A["/clinics/{clinicId}/appointments"]
  A --> A1["/appointments/{appointmentId}"]
  A1 --> X["/appointments/{appointmentId}/cancellation"]
```

- Use nouns for resources; nest only where the parent is part of the identity or scope.
- A business transition with rules deserves its own operation: `PUT /appointments/{id}/cancellation` with a reason is clearer than patching `status`.
- Prefer identifiers that do not reveal volume, but **never** rely on unguessability: check authorization on every object. Broken object level authorization leads the OWASP API Security Top 10.
- Representations are not table rows.

## 4. Methods and status codes

| Intent | Request | Success |
|---|---|---|
| Read | `GET /appointments/{id}` | 200, or 304 if unchanged |
| Create, server picks ID | `POST /appointments` | 201 + `Location` |
| Replace or create at a known URI | `PUT` | 200, 201 or 204 |
| Partial change | `PATCH` | 200 or 204 |
| Remove | `DELETE` | 204 |
| Long-running work | `POST /reports` | 202 + a status resource |

`PATCH` needs a defined format. JSON Merge Patch (RFC 7396) is simple, but `null` means delete and arrays are replaced whole.

**QUERY.** RFC 10008 (June 2026) defines a method that is safe and idempotent like `GET` but carries its input in the body, useful for large search criteria. Check support in your clients, proxies, gateways and framework before relying on it; `POST /searches` remains common.

| Status | Use |
|---|---|
| 400 | Malformed request |
| 401 / 403 | Not authenticated / not permitted |
| 404 | Not found, also used to hide existence |
| 409 | Conflicts with current state (slot taken) |
| 412 / 428 | Precondition failed / precondition required |
| 422 | Well-formed but cannot be processed, such as a broken validation rule |
| 429 | Rate limited, ideally with `Retry-After` |
| 503 / 504 | Unavailable / upstream timeout |

Returning `200` with `{"success": false}` blinds caches, retries, metrics and clients.

## 5. Errors

RFC 9457 **Problem Details** defines `application/problem+json`:

```json
{
  "type": "https://api.example.com/problems/slot-taken",
  "title": "The slot is no longer available",
  "status": 409,
  "detail": "Choose another time.",
  "instance": "/requests/01J9Z",
  "code": "slot_taken",
  "requestId": "01J9Z"
}
```

`code` and `requestId` are extensions. Clients branch on `type` or `code`, never on the human text. Do not expose stack traces, SQL or whether another patient exists. For validation, return all field errors at once in an extension array.

## 6. Pagination

| | Offset (`?page=8001`) | Cursor / keyset (`?after=...`) |
|---|---|---|
| Jump to page N | Yes | No |
| Cost of deep pages | Grows with offset | About constant with a matching index |
| Concurrent inserts and deletes | Items skipped or repeated | Stable relative to the cursor |

**Measured** on PostgreSQL 16 with 500,000 rows for one clinic and an index on `(clinic_id, starts_at, id)`, fetching 50 rows after position 400,000:

| Query | Rows the index scan produced | Execution time |
|---|---|---|
| `OFFSET 400000` | 400,050 | 80–94 ms |
| Keyset | 50 | under 0.1 ms |

```sql
SELECT id, starts_at FROM appointments
 WHERE clinic_id = $1 AND (starts_at, id) > ($2, $3)
 ORDER BY starts_at, id
 LIMIT $4;  -- ask for limit + 1 to learn whether there is a next page
```

The sort must be **total**: add the unique `id` as a tie-breaker. If `starts_at` itself changes between requests, a row can still be missed or seen twice.

### 6.1 An opaque cursor

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface Cursor { startsAt: string; id: string }

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function encodeCursor(c: Cursor, secret: string): string {
  const body = Buffer.from(JSON.stringify([c.startsAt, c.id])).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function decodeCursor(token: string, secret: string): Cursor | null {
  const [body, mac, extra] = token.split('.');
  if (!body || !mac || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const [startsAt, id] = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as [string, string];
  return { startsAt, id };
}
```

Opacity lets you change the contents later. The signature detects tampering but does **not** hide the values and does **not** authorize: still filter by the caller's clinic. In a real API also bind the cursor to the filters and sort it was issued for.

## 7. Filtering and sorting

- Allow a **documented list** of filters and sort keys; map them to fixed SQL fragments and parameterize values.
- Every allowed combination has an index cost. Do not promise arbitrary filtering.
- Cap `limit` and date ranges.
- Use RFC 3339 timestamps with offsets; state whether ranges are inclusive. A half-open range `[from, to)` composes cleanly.
- Send money as integer minor units with a currency, and large identifiers as strings, because JavaScript numbers lose integer precision above 2⁵³ − 1.

## 8. Concurrency: conditional requests

```mermaid
sequenceDiagram
  participant A as Receptionist A
  participant S as API
  participant B as Receptionist B
  A->>S: GET appointment
  S-->>A: 200, ETag "7"
  B->>S: GET appointment
  S-->>B: 200, ETag "7"
  A->>S: PATCH, If-Match "7"
  S-->>A: 200, ETag "8"
  B->>S: PATCH, If-Match "7"
  S-->>B: 412 Precondition Failed
```

The server performs the check in the write itself (`UPDATE ... WHERE id = $1 AND version = $2`), as in Lesson 18. A read followed by a separate write would race. Require the header with 428 where lost updates matter.

## 9. NestJS: one error shape

```ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const requestId = randomUUID();
    if (status >= 500) {
      this.logger.error(`${requestId} ${req.method} ${req.path}`, error instanceof Error ? error.stack : String(error));
    }
    res.status(status).type('application/problem+json').send(JSON.stringify({
      type: 'about:blank',
      title: error instanceof HttpException ? error.message : 'Internal Server Error',
      status,
      requestId,
    }));
  }
}
```

A real filter maps domain errors to stable `type` and `code` values, adds field errors, and checks that exception messages are safe to show. Errors raised before Nest (for example by a proxy) will not pass through it.

## 10. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Resource design | Predictable, cacheable | Some workflows need invented resources |
| Coarse responses | Fewer round trips | Over-fetching, coupling |
| Fine resources | Reuse | Chatty clients |
| Keyset pagination | Stable and fast | No page numbers |
| Flexible filters | Client freedom | Unpredictable query cost |
| Total counts | Familiar UI | Potentially expensive query |

## 11. Failure scenarios

**A. Duplicate appointments after a timeout.** A client retried a `POST`. *Fix:* idempotency keys, next lesson.

**B. Export job takes the database down.** It walks offsets to the end. *Fix:* keyset or a dedicated export.

**C. One clinic reads another's data by changing an ID.** *Fix:* scope every query by the authenticated tenant; test it.

**D. Times shift by five hours.** Local times sent without offset. *Fix:* RFC 3339 with offset; store the clinic's time zone for scheduling rules.

**E. Two edits, one silently lost.** *Fix:* `If-Match`.

## 12. Production considerations

- Publish limits (page size, body size, rate) as part of the contract.
- Log a request ID and return it.
- Set cache headers deliberately; personal data should not sit in shared caches.
- Keep personal data out of URLs, which land in logs.
- Measure per route template, not per raw URL.

## 13. Common mistakes

1. Verbs for everything (`/getAppointments`).
2. One status code for all failures.
3. Returning ORM entities.
4. Unbounded lists.
5. Sorting without a tie-breaker.
6. String-building SQL from filter parameters.

## 14. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose method and status for: book, reschedule, cancel, mark attended, request a monthly report.
2. Write a problem document for "cancellation too late".

**Level 2**
3. Implement the list endpoint with cursor, `from`, `to`, `status` and a capped `limit`. Show the query plan.
4. Add `ETag` and `If-Match`, then write a test with two concurrent writers.

**Level 3**
5. Users report missing rows when scrolling while others book. Explain both pagination styles' behavior and fix it.
6. A list endpoint is fast for most clinics and slow for one. Find the likely causes.

**Level 4**
7. Write the API contract for appointments: resources, methods, errors, pagination, filters, concurrency, authorization per operation, and an ADR on URL structure.

## 15. System design questions

1. Design search across 2,000 clinics for a patient-facing app. Where does REST-style listing stop being enough?
2. An export of two million rows must be downloadable. Design the interface.

## 16. Interview preparation

**"PUT versus PATCH versus POST?"** Speak about semantics and idempotency, then give a case where your implementation could break them.

**"Offset or cursor?"** Cost, stability and product needs such as page numbers.

**"How do you design errors?"** Stable machine codes, safe human text, correlation ID, retry guidance.

## 17. Key takeaways

- The contract outlives the implementation.
- Status codes and methods carry behavior that intermediaries act on.
- Errors are part of the interface.
- Bound every list and give it a total order.
- Check preconditions and authorization in the same operation that acts.

## References

- Roy Fielding, dissertation, chapter 5: https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm
- RFC 9110, HTTP Semantics: https://www.rfc-editor.org/rfc/rfc9110
- RFC 9457, Problem Details: https://www.rfc-editor.org/rfc/rfc9457
- RFC 10008, The HTTP QUERY Method: https://www.rfc-editor.org/rfc/rfc10008
- RFC 6585 (428, 429) and RFC 7396 (Merge Patch): https://www.rfc-editor.org/rfc/rfc6585 and https://www.rfc-editor.org/rfc/rfc7396
- OWASP API Security Top 10: https://owasp.org/API-Security/
- Markus Winand, *No Offset*: https://use-the-index-luke.com/no-offset
- RFC 3339, timestamps: https://www.rfc-editor.org/rfc/rfc3339

**Source types:** RFCs are standards; support for newer ones varies. Resource naming is convention. The pagination figures are measurements from one sandbox. Recommendations are judgment.

**Next:** Lesson 21 — Idempotency, versioning, OpenAPI and contract testing.
