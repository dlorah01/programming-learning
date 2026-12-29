---
layout: default
title: "Lesson 69 — Threat modeling, attack surfaces and defense in depth"
---
# Lesson 69 — Threat modeling, attack surfaces and defense in depth

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 68](68_slos_alerting_incidents.md)

**Phase:** 7 · **Prerequisites:** Lesson 1 · **Study time:** 3–4 hours

## 0. Retrieval warm-up

1. What is a burn rate?
2. Why should a webhook or job handler be idempotent?
3. Which quality attribute does "a clinic must never see another clinic's patients" describe?

<details markdown="1"><summary>Answers</summary>

1. Observed error ratio divided by the ratio the SLO allows.
2. Delivery can repeat; the effect must not.
3. Confidentiality (security), and here it is a hard requirement, not a target with a budget.
</details>

## 1. Learning objectives

You will be able to:

- draw a data flow diagram with trust boundaries;
- find threats systematically with STRIDE;
- rank them and choose a response;
- layer controls so one bug does not expose everything;
- use PostgreSQL row-level security (RLS) as a second layer, knowing its limits.

## 2. Context and intuition

As a frontend engineer you know that a hidden button is not a permission check: anyone can call the API. Threat modeling extends that instinct to the whole system. Ask, at design time, who could make it do something it should not.

Four questions, popularized by Adam Shostack and reflected in the [Threat Modeling Manifesto](https://www.threatmodelingmanifesto.org/):

1. What are we working on?
2. What can go wrong?
3. What are we going to do about it?
4. Did we do a good enough job?

| Term | Meaning | Booking example |
|---|---|---|
| Asset | what is worth protecting | patient data, the SMS budget |
| Threat actor | who might attack | stranger, curious clinic employee, compromised dependency |
| Attack surface | every place input or access enters | public API, webhooks, admin panel, CI pipeline |
| Trust boundary | where the level of trust changes | browser to API, API to provider |
| Vulnerability | a weakness | missing tenant check |
| Risk | likelihood and impact | high for cross-tenant reads |

## 3. Technical foundations

### 3.1 Data flow diagram

```mermaid
flowchart LR
  subgraph Internet["Untrusted: internet"]
    P[Patient browser]
    S[Clinic staff browser]
    X[SMS provider]
  end
  subgraph Edge["Boundary: edge"]
    G[Load balancer, TLS, rate limit]
  end
  subgraph Private["Private network"]
    A[NestJS API<br/>authenticate, authorize]
    W[Worker]
    DB[(PostgreSQL<br/>constraints, RLS)]
  end
  CI[CI/CD and dependencies]
  P --> G
  S --> G
  X -- delivery webhook --> G
  G --> A --> DB
  W --> DB
  W --> X
  CI -. deploys .-> A
  CI -. deploys .-> W
```

**Responsibilities.** The edge limits volume. The API decides who may do what. The database enforces invariants the code might forget. **Failure points** are each arrow that crosses a boundary, plus CI, which can change everything.

A private network is a layer, not a proof of identity: internal callers still authenticate.

### 3.2 STRIDE

Walk each element and boundary and ask:

| Threat | Violates | Booking example | Typical control |
|---|---|---|---|
| Spoofing | authentication | forged delivery webhook | signature and timestamp check |
| Tampering | integrity | patient changes `clinic_id` in the body | derive tenant from the session |
| Repudiation | accountability | "I never cancelled that" | append-only audit log |
| Information disclosure | confidentiality | `GET /appointments/{otherId}` | object-level authorization |
| Denial of service | availability | script books every slot, or triggers endless SMS | limits, quotas, verification |
| Elevation of privilege | authorization | receptionist calls an admin route | deny by default, role checks |

STRIDE is a prompt, not a proof of completeness. Also ask how **legitimate features can be abused**: a "resend code" button is a way to spend your money and harass a phone number.

### 3.3 Ranking and responding

Use a coarse scale: likelihood and impact as low, medium or high. Precise-looking scores are usually guesses. Then choose: **mitigate**, **eliminate** (remove the feature or data), **transfer** (a payment provider holds card data), or **accept**, with a named owner and a review date.

### 3.4 Principles

- **Defense in depth:** independent layers, so one failure is contained.
- **Least privilege:** each identity gets only what it needs. The API role cannot alter the schema.
- **Deny by default:** a new route is closed until opened.
- **Fail closed** for authorization. (Lesson 41's rate limiter may fail open; decide per control.)
- **Minimize data:** data you do not keep cannot leak.
- **Plan for detection and recovery,** not only prevention.

Layers are only independent if they can fail separately. Two checks reading the same user-supplied `clinic_id` are one layer.

### 3.5 Where the risk usually is

[OWASP Top 10:2025](https://owasp.org/Top10/2025/0x00_2025-Introduction/) ranks Broken Access Control first and lists Software Supply Chain Failures third. For APIs, the classic case is [broken object-level authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/): the caller is logged in and asks for someone else's object. The list is awareness material, not a checklist that proves safety. Lessons 70–75 treat the controls in depth.

## 4. Implementation lab: a second wall in the database

Run as a superuser on a throwaway PostgreSQL 16 database.

```sql
CREATE ROLE owner_role NOLOGIN;
CREATE ROLE app_role NOLOGIN;
GRANT CREATE ON SCHEMA public TO owner_role;
SET ROLE owner_role;
CREATE TABLE appointments (id int PRIMARY KEY, clinic_id int NOT NULL, patient text NOT NULL);
INSERT INTO appointments VALUES (1, 10, 'ana'), (2, 20, 'bruno');
GRANT SELECT, INSERT ON appointments TO app_role;
RESET ROLE;

\echo '-- 1. handler forgot the tenant filter, no RLS'
SET ROLE app_role;
SELECT * FROM appointments WHERE id = 2;
RESET ROLE;

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant ON appointments
  USING      (clinic_id = nullif(current_setting('app.clinic_id', true), '')::int)
  WITH CHECK (clinic_id = nullif(current_setting('app.clinic_id', true), '')::int);

\echo '-- 2. same query, caller is clinic 10'
SET ROLE app_role;
BEGIN;
SELECT set_config('app.clinic_id', '10', true);
SELECT * FROM appointments WHERE id = 2;
\echo '-- 3. write into another clinic'
INSERT INTO appointments VALUES (3, 20, 'mallory');
ROLLBACK;

\echo '-- 4. after the transaction, no tenant set'
SELECT count(*) AS visible FROM appointments;
\echo '-- 5. primary key checks ignore RLS: an existence leak'
BEGIN;
SELECT set_config('app.clinic_id', '10', true);
INSERT INTO appointments VALUES (2, 10, 'probe');
ROLLBACK;
\echo '-- 6. session-level setting survives on a pooled connection'
SELECT set_config('app.clinic_id', '10', false);
SELECT patient AS next_request_sees FROM appointments;
RESET app.clinic_id;
RESET ROLE;

\echo '-- 7. the table owner'
SET ROLE owner_role;
SELECT count(*) AS owner_sees FROM appointments;
RESET ROLE;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
SET ROLE owner_role;
SELECT count(*) AS owner_sees_with_force FROM appointments;
```

Output:

```
-- 1. handler forgot the tenant filter, no RLS
 id | clinic_id | patient 
----+-----------+---------
  2 |        20 | bruno
(1 row)

-- 2. same query, caller is clinic 10
 set_config 
------------
 10
(1 row)

 id | clinic_id | patient 
----+-----------+---------
(0 rows)

-- 3. write into another clinic
ERROR:  new row violates row-level security policy for table "appointments"
-- 4. after the transaction, no tenant set
 visible 
---------
       0
(1 row)

-- 5. primary key checks ignore RLS: an existence leak
 set_config 
------------
 10
(1 row)

ERROR:  duplicate key value violates unique constraint "appointments_pkey"
-- 6. session-level setting survives on a pooled connection
 set_config 
------------
 10
(1 row)

 next_request_sees 
-------------------
 ana
(1 row)

-- 7. the table owner
 owner_sees 
------------
          2
(1 row)

 owner_sees_with_force 
-----------------------
                     0
(1 row)
```

What it shows:

1. Without RLS, one forgotten `WHERE` clause leaks another clinic's patient.
2. With RLS, the same query returns nothing, and a cross-tenant insert fails.
3. With no tenant set, nothing is visible: fail closed. `nullif` matters because a custom setting can come back as an empty string after a transaction.
4. A duplicate key error still reveals that ID 2 exists. The [PostgreSQL documentation](https://www.postgresql.org/docs/16/ddl-rowsecurity.html) states that integrity checks bypass RLS.
5. A **session-level** setting leaks to whoever reuses the pooled connection. Set it with `set_config(..., true)` inside the transaction.
6. The table owner sees everything unless `FORCE ROW LEVEL SECURITY` is on. Superusers and `BYPASSRLS` roles bypass it regardless. In Supabase, the service role key bypasses RLS, so it must never reach a browser.

RLS does not protect against an attacker who can run arbitrary SQL as `app_role`: they can set `app.clinic_id` themselves. It guards against **bugs**, such as the forgotten filter. It also adds a predicate to queries, so index `clinic_id` and check plans.

### In NestJS (not run)

```ts
async function inTenant<T>(pool: Pool, clinicId: number, work: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.clinic_id', $1, true)", [String(clinicId)]);
    const result = await work(c);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
```

`clinicId` must come from the verified session, never from the request body or a client header.

## 5. Failure scenario: the export endpoint

A new CSV export is written for support staff. It uses the migration role "because it already had the permissions". RLS is bypassed, the clinic filter comes from a query parameter, and any logged-in user can download every clinic.

```mermaid
sequenceDiagram
  participant U as Staff of clinic 10
  participant A as Export endpoint
  participant DB as PostgreSQL
  U->>A: GET /export?clinic=20
  A->>A: logged in? yes (no ownership check)
  A->>DB: SELECT as table owner
  DB-->>A: all rows of clinic 20
  A-->>U: CSV with patient data
```

Three layers failed together: authorization, least privilege and RLS. Detection was the missing fourth: nothing flagged an unusual export. Prevent with a test that calls **every** route as the wrong tenant and expects a refusal.

## 6. Production considerations

- Model when a design changes: new integration, new data type, new role. Keep it to an hour and a page.
- Turn each accepted mitigation into a test or a ticket with an owner.
- Audit privileged actions; keep the log out of the application's write reach.
- Have an incident plan for leaks, including legal notification duties. Those depend on the jurisdiction (in Colombia, start with Law 1581 of 2012 on personal data) and need legal advice.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| RLS | catches forgotten filters | pooling discipline, harder debugging, plan cost |
| Database per tenant | strongest isolation | operations across 2,000 databases |
| Strict limits | less abuse | some legitimate users blocked |
| Full threat model | broad coverage | time, and it goes stale |

## 8. Common mistakes

1. Trusting IDs, roles or tenant from the client.
2. Treating authentication as authorization.
3. Using one powerful database role for everything.
4. Relying on unguessable IDs as access control.
5. Modeling once and filing it.
6. Forgetting CI, backups, logs and admin tools in the attack surface.
7. Error messages that reveal whether an account exists.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** List the assets, actors and entry points of the public booking flow.

**Level 2.** Run the lab. Add `UPDATE` and `DELETE` grants and check that clinic 10 cannot change or move rows of clinic 20.

**Level 3.** Apply STRIDE to the SMS delivery webhook. Rank the threats and give one test for each mitigation.

**Level 4.** Threat model "patients upload medical documents". Include the DFD, boundaries, at least eight threats, responses, residual risks and what you would refuse to build.

## 10. System design questions

1. Design tenant isolation for 2,000 clinics. Where is it enforced, and how is it tested?
2. Support staff need to see a clinic's data to debug. How do you grant and audit that?
3. A dependency is compromised and runs inside your API. What limits the damage?

## 11. Interview preparation

- "How do you approach security in a design?" Assets, boundaries, threats, ranked mitigations, detection.
- "What is defense in depth?" Give two independent layers and the failure each covers.
- "Authentication vs authorization?" Who you are, versus what you may do to this object.

Name residual risk. "It is secure" is a weak answer.

## 12. Key takeaways

- Draw trust boundaries; question every crossing.
- STRIDE prompts you; abuse cases complete it.
- Check authorization per object, on the server.
- Layers must fail independently, and you should know how each is bypassed.

## References

- [Threat Modeling Manifesto](https://www.threatmodelingmanifesto.org/)
- [OWASP Threat Modeling Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html)
- [OWASP Top 10:2025](https://owasp.org/Top10/2025/0x00_2025-Introduction/)
- [OWASP API1:2023 Broken Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/)
- [PostgreSQL 16: Row security policies](https://www.postgresql.org/docs/16/ddl-rowsecurity.html)

**Source types:** STRIDE and the four questions are industry methods; the OWASP lists are community guidance; RLS behavior is PostgreSQL-specific and the lab was run; the Supabase note is vendor-specific; risk ratings are judgment.

**Next:** Lesson 70 — OAuth 2.0, OpenID Connect, JWT, sessions, RBAC and ABAC.
