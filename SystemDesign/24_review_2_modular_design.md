---
layout: default
title: "Lesson 24 — Review 2: critique a modular design"
---
# Lesson 24 — Review 2: critique a modular design

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 23](23_authn_authz_rate_limiting.md)

**Phase:** 2 — Application and interface architecture (review) · **Prerequisites:** Lessons 16–23 · **Study time:** 4–5 hours

---

## 1. Purpose and objectives

No new theory. You will:

- Find defects in boundaries, contracts and security, and rank them by risk.
- Propose a migration that keeps the system running.
- Defend decisions with trade-offs, not preferences.

## 2. How to run this review

Answer closed-book, then open the answers. Mark each **solid**, **shaky** or **missed**, and reread the lesson for anything not solid.

## 3. Part A — Rapid recall (15 minutes)

1. Which is worse coupling: sharing a table, or calling a published function?
<details markdown="1"><summary>Answer</summary>Sharing a table: each module depends on the other's internal structure and rules (Lesson 16).</details>

{:start="2"}
2. In hexagonal architecture, which way do dependencies point?
<details markdown="1"><summary>Answer</summary>Toward the domain. It defines ports; adapters implement or call them (Lesson 17).</details>

{:start="3"}
3. What is a bounded context?
<details markdown="1"><summary>Answer</summary>The scope in which one model and its terms have one consistent meaning (Lesson 18).</details>

{:start="4"}
4. What does a modular monolith give up compared with services?
<details markdown="1"><summary>Answer</summary>Independent deployment, scaling and fault isolation; in exchange it avoids network and distributed-data costs (Lesson 19).</details>

{:start="5"}
5. Why keyset rather than offset pagination for a deep list?
<details markdown="1"><summary>Answer</summary>Offset still reads and discards the skipped rows, and pages shift under concurrent changes (Lesson 20).</details>

{:start="6"}
6. What must commit together for idempotent creation?
<details markdown="1"><summary>Answer</summary>The key claim, the effect and the stored response (Lesson 21).</details>

{:start="7"}
7. When does a BFF earn its cost?
<details markdown="1"><summary>Answer</summary>When clients' data needs diverge and a client team can own the adaptation (Lesson 22).</details>

{:start="8"}
8. Why is a valid token not enough to return a record?
<details markdown="1"><summary>Answer</summary>The caller must be allowed to act on that specific object (Lesson 23).</details>

## 4. Part B — Teach it back (10 minutes)

Two minutes each, to a product manager:

1. Why "we split it into services" may make changes slower.
2. Why adding one response value can break a mobile app.
3. Why two clinics can share a database and still be isolated, and what could break that.

## 5. Part C — Review the codebase (60 minutes)

This is a small, deliberately flawed slice of the booking system.

`src/booking/controller.ts`
```ts
import { pool } from '../billing/db';
import { sendSms } from '../notifications/sms';

export async function create(req: any, res: any) {
  const { tenantId, slotId, patientId } = req.body;
  const seen = await pool.query('SELECT 1 FROM keys WHERE key = $1', [req.headers['idempotency-key']]);
  if (seen.rowCount) return res.status(200).send();
  const price = await pool.query('SELECT price FROM billing_plans WHERE tenant_id = $1', [tenantId]);
  const a = await pool.query('INSERT INTO appointments (tenant_id, slot_id, patient_id) VALUES ($1,$2,$3) RETURNING *', [tenantId, slotId, patientId]);
  await sendSms(patientId, `Booked. Fee ${price.rows[0].price}`);
  await pool.query('INSERT INTO keys (key) VALUES ($1)', [req.headers['idempotency-key']]);
  return res.status(200).json(a.rows[0]);
}

export async function show(req: any, res: any) {
  const a = await pool.query('SELECT * FROM appointments WHERE id = $1', [req.params.id]);
  return res.json(a.rows[0]);
}
```

`src/billing/db.ts`
```ts
import { Pool } from 'pg';
export const pool = new Pool({ max: 10 });
```

`src/notifications/sms.ts`
```ts
import { pool } from '../billing/db';

export async function sendSms(patientId: string, text: string) {
  const p = await pool.query('SELECT phone FROM patients WHERE id = $1', [patientId]);
  await fetch('https://sms.example/send', { method: 'POST', body: JSON.stringify({ to: p.rows[0].phone, text }) });
}
```

**Task.** List every defect you can. For each, record: evidence (line), consequence, severity, fix, and how you would test the fix. Cover boundaries, correctness under concurrency, security, API contract and operations. Aim for at least ten.

Write your list **before** running the checker or opening the hints.

### 5.1 A boundary checker

Save as `boundaries.mjs` next to `src` and run `node boundaries.mjs src` (Node 20 or later).

```js
// Usage: node boundaries.mjs src   — lists imports that reach into another module's internals.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, dirname, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'src');
const moduleOf = (file) => relative(root, file).split(sep)[0];
let violations = 0;
for (const entry of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.ts')).sort()) {
  const file = join(root, entry);
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(/from\s+'(\.[^']*)'/g)) {
    const target = resolve(dirname(file), spec);
    // Allowed across modules: only <module>/index
    if (moduleOf(target) !== moduleOf(file) && relative(root, target) !== join(moduleOf(target), 'index')) {
      console.log(`${entry} -> ${relative(root, target)}`);
      violations++;
    }
  }
}
console.log(`${violations} violation(s)`);
process.exitCode = violations ? 1 : 0;
```

**Run on these files:** 3 violations (`booking → billing/db`, `booking → notifications/sms`, `notifications → billing/db`), exit code 1.

It is a teaching tool: it only reads relative `from '...'` imports. It misses path aliases, dynamic imports and, importantly, **SQL that reads another module's tables**. Compare its output with your list to see what static import rules cannot find. For real projects consider `dependency-cruiser` or ESLint import rules.

<details markdown="1"><summary>Hints (categories only; open after your first pass)</summary>

Look at: where the tenant comes from; what happens with two identical requests at once; a missing idempotency header; who owns the database pool; which module reads whose tables; what happens when the SMS provider is slow or fails; input validation; the status code of a creation; behavior when a row is missing; what `SELECT *` exposes; double booking.

</details>

## 6. Part D — Review milestone M2: propose the migration

Using your findings, write at most three pages:

1. **Target structure:** modules, public interfaces, who owns which tables. One diagram.
2. **Order of work:** small steps, each deployable and reversible. Say why this order.
3. **Guardrails:** tests and CI rules that stop regression.
4. **Contract impact:** which changes clients can observe, and your compatibility plan.
5. **One ADR** for the most contested decision, with a rejected alternative.

A shape to check your plan against, not a solution:

```mermaid
flowchart LR
  F["Stop active harm"] --> T["Pin behavior with tests"]
  T --> B["Introduce module interfaces"]
  B --> O["Move data ownership"]
  O --> G["Enforce rules in CI"]
```

Send it for feedback. The milestone stays open on the roadmap until you confirm completion.

## 7. Part E — Incident (30 minutes)

After a release, support reports: some patients received two confirmations, one clinic saw another's appointment, and the older mobile app shows "Unknown" for some statuses. A new status `rescheduled` shipped that day.

For each symptom give: likely causes, the evidence that would confirm or refute each, immediate containment and permanent fix. Say which you would handle first and why.

<details markdown="1"><summary>Worked discussion</summary>

- **Cross-clinic data** first: it is a confidentiality breach and may carry legal notification duties. Contain by disabling or restricting the endpoint; then scope exposure from access logs.
- **Double messages:** check-then-act on the key, client retries with new keys, or a consumer redelivery. Compare keys, appointment ids and message ids. Note that two messages may or may not mean two appointments.
- **Unknown status:** the old client is behaving as a tolerant reader would. Decide whether to map `rescheduled` to an old value for old clients or accept the label until they update. A crash instead would be far more serious.

These are hypotheses until evidence supports them.

</details>

## 8. Part F — Design challenge (45 minutes, timed)

Partners want to book appointments through your API. Design it: resources, authentication, tenant resolution, idempotency, errors, limits, webhooks, versioning and contract checks. State assumptions and estimate peak load. Then name the two riskiest decisions and how you would validate them.

## 9. Phase 2 project (P2)

Build a modular monolith for appointment booking with enforced module boundaries.

**Acceptance criteria**

- Modules booking, billing and notifications, each with one public entry point and its own tables.
- The boundary check, or an equivalent, fails CI on a violation.
- Creation is idempotent, proven by a concurrency test.
- A two-tenant test proves isolation.
- An OpenAPI description, checked against the implementation.
- Notifications run outside the request, through an outbox.
- A short README with trade-offs and known limits.

## 10. Common weaknesses to check in your work

- Fixes listed without severity or order.
- "Use microservices" as the answer to a boundary problem.
- A rewrite where small steps would do.
- No way to verify that a fix worked.
- Contract changes that ignore old clients.

## 11. Interview preparation

**"Review this design."** Clarify goals, then go from highest risk to lowest. Say what you would keep.

**"How would you refactor a tangled codebase without stopping delivery?"** Tests around behavior, seams, incremental moves, automated rules.

## 12. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Redo Part A closed-book |
| In 1 week | Re-review Part C from memory of the categories |
| In 3 weeks | Redo Part F with a different consumer |
| Before Phase 3 ends | Revisit data ownership in your migration plan |

## 13. Key takeaways

- Rank by risk; fix active harm first.
- Tools catch import violations, not shared data or bad meaning.
- Migrations are sequences of safe states.
- Tenant isolation and retries deserve tests, not trust.

## 14. Further reading

- Michael Feathers, *Working Effectively with Legacy Code* (2004).
- dependency-cruiser: https://github.com/sverweij/dependency-cruiser
- OWASP API Security Top 10: https://owasp.org/www-project-api-security/

**Source types:** the codebase and incident are invented for practice. The checker output comes from running it on these files. Advice is judgment.

**Next:** Lesson 25 — Data models, normalization and choosing a database.
