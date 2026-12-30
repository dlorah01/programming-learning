---
layout: default
title: "Lesson 66 — Capstone 2: Multi-Tenant SaaS Database"
---

# Lesson 66 — Capstone 2: Multi-Tenant SaaS Database

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 2 of 6
**Prerequisites:** [Lesson 22](22_requirements_er_modeling.md) (requirements, ER), [Lesson 23](23_constraints_keys_referential_actions.md) (keys, composite foreign keys), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (multitenancy, audit), [Lesson 29](29_functions_procedures_triggers.md) (functions, triggers), [Lesson 31](31_composite_partial_expression_indexes.md) (composite indexes), [Lesson 35](35_explain_and_cost_model.md) (`EXPLAIN`), [Lesson 42](42_locking_deadlocks.md) (row locks), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (partitioning), [Lesson 48](48_roles_privileges_rls.md) (roles, RLS), [Lesson 49](49_injection_secure_functions_encryption.md) (`SECURITY DEFINER`), [Lesson 50](50_connections_pooling_monitoring.md) (pooling), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 65](65_capstone_ecommerce.md) (the previous capstone, whose weaknesses this one revisits).
**Next:** Lesson 67 — Capstone 3: Financial System (see [roadmap](00_roadmap.md)).

**Scope:** a SaaS product (workspaces with members, projects and tasks) where **many customers ("tenants") share one database and must never see each other's data**. Lesson 65 left a hole open: row level security keyed on a session setting that the application role can change. This capstone measures that hole, closes it for one table with a second design, and adds the problems that only multi-tenancy has: tenant-scoped keys, plan quotas under concurrency, **context leaking across pooled connections**, skewed tenant sizes, tenant-aware migrations and tenant offboarding.

**How to use this capstone.** Sections 1–13 are a tested reference design that says where it is weak. Section 14 gives open problems with acceptance criteria and **no worked solution**; those are the actual capstone work.

**About the outputs:** everything ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 44 of 44 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, `trust` authentication, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The cluster was found stopped at the start of this lesson and was restarted with its start script. Meridian was intact (200,000 orders).
- **Side effects, all removed.** A schema `saas`, six roles (`saas_owner`, `saas_app`, `saas_ops`, `saas_analyst` with `BYPASSRLS`, `tn_a`, `tn_b`), and some committed test rows. I temporarily gave `LOGIN` to `tn_a`, `tn_b` and `saas_app` for the real-connection tests and revoked it again. I also dropped the lab **twice**: once after the experiments and once after rebuilding it to run the isolation audit of section 17. At the end: no `saas` schema, no matching role, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, Meridian still **200,000** orders with `sum(total)` **50,992,320.00**, `wal_level = replica`, no other sessions.
- **Invalid or wrong tests, kept visible:** the first suite run **aborted** because my own script leaked a session setting from one test section into the next (a small proof of this lesson's subject); two tests (R14, R15) were wrong because a **superuser session cannot test `SET ROLE` denial**, so I removed them and tested over real connections (8.2); one mutation was an *equivalent* mutant and one was masked by a second layer (11.2); my first concurrency capture interleaved the output of parallel sessions, so I reran it with one output file per session.
- **Synthetic data.** Seeded with `setseed(0.66)`. **Seeded tasks have no audit rows** (the audit trigger was disabled during the seed to save time), so no invariant over audit coverage is claimed.
- **No timings.** Costs are **buffer counts** (`hit + read`) and plan shapes. `max_parallel_workers_per_gather = 0` was set in query sessions only. I did not `VACUUM` after loading, so index-only scans below show heap fetches (explained where it matters). A database-wide `ANALYZE` was run at the end of seeding; this refreshes statistics on Meridian tables too and changes no data.

---

## 0. Retrieval warm-up

1. In Lesson 23, what does a composite foreign key `(a, b) REFERENCES t (a, b)` guarantee that two separate foreign keys do not?
2. In Lesson 48, what do `USING` and `WITH CHECK` apply to in a policy?
3. In Lesson 65 section 8.3, why could the application role read another customer's orders?
4. In Lesson 50, why is a session-level `SET` dangerous behind a transaction-mode pooler?
5. Predict: ten sessions of a **free** tenant (limit 3 projects) call `create_project` at the same time. How many succeed? And if the function counts first and inserts without locking? (Answers in 7.2.)

---

## 1. Requirements

### 1.1 Functional

| # | Requirement |
|---|---|
| F1 | A **tenant** (customer organisation) has a slug, a plan (`free`, `pro`, `enterprise`) and a status (`active`, `suspended`, `closing`). |
| F2 | Each tenant has members (e-mail, role `owner`/`admin`/`member`), projects and tasks. |
| F3 | **No tenant can read or write another tenant's data**, through the application, by mistake or by a bug in a query. |
| F4 | Plans limit **non-archived projects** and **active members**; the limit must hold under concurrency. |
| F5 | A suspended tenant cannot create projects or members. |
| F6 | Task creation, deletion and **status changes** are audited with the actor; the audit trail cannot be edited. |
| F7 | A tenant can be **offboarded**: all its data removed, nobody else's touched. |
| F8 | Support and analytics need cross-tenant access, **separately controlled and visible as such**. |
| F9 | Per-tenant views: project board, my open tasks, newest tasks, dashboard counts. |

### 1.2 Non-functional

Isolation first; predictable cost per tenant (a tenant with 600 tasks must not pay for a tenant with 120,000); safe behind a connection pool; changes deployable without long locks.

### 1.3 Assumptions and exclusions

Shared database, shared schema (the alternatives are discussed in 2.3, not built); identity of the tenant comes from the application's authentication, which is **outside this database** here (section 8 shows what that assumption costs); no billing, no invitations, no per-tenant customisation, no file storage; one region.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
  PLAN    ||--o{ TENANT : "limits"
  TENANT  ||--o{ MEMBER : has
  TENANT  ||--o{ PROJECT : owns
  TENANT  ||--o{ TASK : owns
  TENANT  ||--o{ AUDIT_EVENT : owns
  TENANT  ||--o{ NOTE : owns
  TENANT  ||--o{ TENANT_ROLE : "login roles"
  PROJECT ||--o{ TASK : contains
  MEMBER  ||--o{ TASK : "assigned to (optional)"
  MEMBER  ||--o{ PROJECT : "created by (optional)"
```

Every table except `plan` carries `tenant_id`; the **primary key of every child table starts with `tenant_id`**, and every foreign key between tenant-scoped tables **includes `tenant_id`**.

### 2.2 Design decisions

| Decision | Alternative | Why | Cost |
|---|---|---|---|
| `PRIMARY KEY (tenant_id, id)` on children, with a global identity `id` | `id` alone | Lets child tables reference `(tenant_id, id)`, and makes `tenant_id` the leading column of the index every per-tenant lookup uses. | A lookup by `id` alone no longer has an efficient index (measured in 5.2). |
| **Composite foreign keys** `(tenant_id, project_id) → project (tenant_id, id)` | Plain `project_id → project (id)` | The database refuses a task that points at another tenant's project. A plain foreign key cannot express "same tenant". | Wider keys and indexes; `NULL` in the optional column (assignee) skips the check, which is intended. |
| Uniqueness **per tenant** `UNIQUE (tenant_id, email)`, `(tenant_id, name)` | Global `UNIQUE (email)` | Two tenants may both have `u1@x.test` or `Project 1`; a global constraint would leak existence across tenants and block legitimate data. | Cross-tenant uniqueness (one e-mail may belong to several tenants) is a policy question the schema now allows. |
| Quotas through **functions that lock the tenant row** | Application-side count | The only place that can make the limit exact under concurrency (7.2). | Per-tenant serialisation of project/member creation (fine at this rate; a hot spot at very high rates). |
| Audit by a **`SECURITY DEFINER` trigger**; `audit_event` append-only | Application inserts | The application role cannot write or edit the trail. | The actor comes from a session setting the application also controls (8.3). |
| RLS keyed on `current_setting('app.tenant_id')` for the main tables; **role-per-tenant** for `note` | One design everywhere | To measure both. | Two mechanisms to reason about. |

### 2.3 Tenancy models (documented only, **not built or measured here**)

| Model | Isolation | Cost per tenant | Operations |
|---|---|---|---|
| **Shared schema** (this lesson) | Logical (keys, RLS) | Lowest | One migration for all; noisy neighbours share everything |
| **Schema per tenant** | Namespace + privileges | Catalog objects grow with tenants (thousands of tables per tenant count) | Migrations run once per schema |
| **Database per tenant** | Strongest short of separate servers | Highest (connections, memory, maintenance) | Easy per-tenant backup, restore, move |

The choice follows tenant count and size distribution, regulatory needs and how you will restore one tenant; I give no break-even numbers because I did not measure any.

---

## 3. Schema design and constraints

The complete DDL is **Appendix A.1**. Constraints, what each stops, and the test that proves it (section 11):

| Constraint | Prevents | Test |
|---|---|---|
| `tenant_slug_format` | `Bad Slug` | C01 |
| `member_email_format` (lower-case, has `@`) | `Mixed@X.test` | C02 |
| `UNIQUE (tenant_id, email)` | a duplicate e-mail **inside** a tenant | C03 |
| (absence of a global unique) | blocks the same e-mail in another tenant | C04 |
| `UNIQUE (tenant_id, name)` on `project` | duplicate project names inside a tenant; the same name still exists in several tenants | C05, C05b |
| composite FK `task → project` | a task in tenant 2 pointing at a project of tenant 1 | **C06** |
| composite FK `task → member` | assigning a task to another tenant's member | **C07** |
| `task_status_valid`, `member_role_valid` | free-text states and roles | C08, C09 |
| FK `tenant.plan → plan` | unknown plan | C10 |
| `audit_guard` trigger | updating or deleting the audit trail (`SH110`), except during a purge | C11, C12 |

**What no constraint here can enforce:** the plan limits (count over a set; done in functions, checked by invariants I02, I03), and "every tenant has an owner" (I04). Those need a function or a scheduled check (Lesson 64's theme).

---

## 4. SQL implementation

Appendices A.2 and A.3 are the executed code. The pieces:

1. **`current_tenant()`** is a `STABLE` SQL function returning `nullif(current_setting('app.tenant_id', true), '')::bigint`. With the setting missing or empty it returns `NULL`, so every policy comparison is not true and **no rows are visible** (R09). A **malformed** value such as `'abc'` raises `22P02` on first use instead (R10): it fails closed with an error, not open.
2. **`create_project(name)` / `add_member(email, role)`** derive the tenant from the session, **lock the tenant row** with `SELECT ... FOR NO KEY UPDATE`, count, check the plan, then insert. They are `SECURITY DEFINER` with a pinned `search_path` and are the **only** way the application creates projects or members (it has no `INSERT` privilege on them).
3. **`task`** is different on purpose: the application reads and writes it **directly**, protected only by RLS (so you can compare a function-mediated table with a policy-mediated one).
4. **`task_audit`** (trigger, `SECURITY DEFINER`) writes `create`, `delete` and `status:old>new` events. A rename writes nothing (A01 asserts this).
5. **`purge_tenant(id)`** (executable only by `saas_ops`) refuses unless the tenant is `closing` (`SH103`), then deletes children before parents in an order the foreign keys accept, returns the counts as `jsonb`, and enables the audit deletion only for its own transaction (`set_config('saas.allow_purge', 'on', true)`). It also calls `set_config('app.tenant_id', ..., true)` because `task` has `FORCE ROW LEVEL SECURITY` (8.1). *Read from the code, not tested:* that setting stays in effect **for the rest of the calling transaction**, so a caller that continues working in the same transaction would run as the purged tenant.

Custom SQLSTATEs (**[PG]** accepts any five characters; `SH…` is my convention): `SH100` no or unknown tenant, `SH101` plan limit, `SH102` tenant not active, `SH103` purge refused, `SH110` audit append-only.

---

## 5. Complex queries and how they behaved

Dataset **[16.15]** (seeded as superuser, `setseed(0.66)`, about **16 s**): **300** tenants (1 enterprise, 29 pro, 270 free), **3,834** members, **1,790** projects, **369,000** tasks. Tasks per tenant: minimum **600**, median **600**, maximum **120,000** (tenant 1). Tasks by plan: enterprise 120,000, pro 87,000, free 162,000. Status mix: todo 220,411, doing 92,525, done 43,693, blocked 12,371. `task` total size **80 MB**, `member` 632 kB, `project` 320 kB. The seeded invariants (I01–I05) had **0** violations. The skew (one tenant holds a third of all rows) is deliberate.

Plans: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)`, serial. Buffers = `hit + read` of the execution (the separate `Planning` line is excluded). "Heap fetches" above zero on an index-only scan mean the visibility map did not cover the pages; I loaded the data and did not `VACUUM`, and I did not check the map.

| | Query | Session | Plan | Buffers | Rows |
|---|---|---|---|---:|---:|
| A1 | counts by status for one project, **explicit** `tenant_id = 2` | superuser | index-only scan `task_project_status` | **14** | 150 |
| A2 | the same SQL **without** a tenant condition | `saas_app`, RLS | same index, tenant condition added by RLS | **14** | 150 |
| B1 | `SELECT * FROM task WHERE id = X` | superuser (no tenant) | index scan on `task_pkey` with `id` as the **second** key column | **1,420** | 1 |
| B2 | the same | `saas_app`, RLS | index scan on `task_pkey` with `(tenant_id, id)` | **4** | 1 |
| C1 | dashboard counts by status, **big** tenant (120,000 tasks) | `saas_app` | index-only scan, 120,000 heap fetches | **6,425** | 120,000 |
| C2 | the same, **small** tenant (600 tasks) | `saas_app` | same plan shape | **38** | 600 |
| D | newest 20 tasks of a tenant | `saas_app` | backward index scan on `task_created` | **22** | 20 |
| E | a member's open tasks by due date, `LIMIT 20` | `saas_app` | index scan `task_assignee_due`, filter `status <> 'done'` | **20** | 20 |
| F | top 5 tenants by open tasks (cross-tenant) | `saas_analyst` | full index-only scan, group aggregate over 369,000 index entries | **21,080** | 5 |
| G | one prepared statement under `plan_cache_mode = force_generic_plan`, a 300-task project (tenant 1) vs a 150-task project (tenant 2) | `saas_app` | same plan shape | **19** vs **14** | 300 / 150 |

Reading them:

- **RLS did not change the plan.** A2's plan is A1's plan: PostgreSQL inlined the policy and used `tenant_id = (NULLIF(current_setting('app.tenant_id', true), ''))::bigint` as an **index condition**. That works because `current_tenant()` is a simple `STABLE` SQL function the planner can inline. I did not test what happens with a more complex policy (for example one with a subquery on every row); that is a known source of slow RLS and is task 5.
- **B1 vs B2 is the most important number.** With `id` as the second column of the primary key, a lookup by `id` alone has no good index: the planner still used `task_pkey` but had to scan it broadly, **1,420 buffers** against **4**. RLS accidentally *fixes* this for the application by always supplying the tenant. Anything running **without** RLS (a migration, an analyst, a support script) must carry `tenant_id` in its `WHERE` or pay for it. This is the practical cost of decision 1 in 2.2.
- **C1 vs C2 is the cost of skew:** the same query costs **6,425** buffers for the big tenant and **38** for the small one, a ratio of about **170×** against a row ratio of **200×**. Nothing is wrong; the cost is proportional to the tenant's own data. The design goal "a small tenant does not pay for a big one" is met for these queries because every plan starts from the tenant's index range.
- **F is the price of cross-tenant analytics:** 21,080 buffers regardless of who asks. That belongs on a replica or in summary tables (Lesson 55), not in the request path.
- **G** shows that a generic plan with a parameter chose the same shape for both projects, so this experiment did **not** reveal a skew problem with prepared statements. I tested one pair of projects only; absence of a problem here is not a guarantee.
- **D (keyset-friendly) and E** cost 20–22 buffers for 20 rows; they depend on indexes whose first column is `tenant_id` (section 6).

---

## 6. Indexing strategy

`task` index sizes **[16.15]** after the migration demo of section 10 (heap **67 MB** after the backfill, **32 MB** before):

| Index | Size | Serves |
|---|---:|---|
| `task_created (tenant_id, created_at DESC, id DESC)` | 27 MB | query D, newest-first pages |
| `task_pkey (tenant_id, id)` | 22 MB | B2, foreign-key checks, row identity |
| `task_assignee_due (tenant_id, assignee_id, due) WHERE assignee_id IS NOT NULL` | 22 MB | query E |
| `task_project_status (tenant_id, project_id, status)` | 5,400 kB | A1/A2, C1/C2, F |
| `task_due (tenant_id, due)` (added in section 10) | 5,336 kB | due-date ranges per tenant |

- **Rule used:** every index on a tenant-scoped table **starts with `tenant_id`**, so a per-tenant lookup is always a contiguous index range. The alternative (indexes without `tenant_id`, relying on RLS to filter afterwards) would make RLS a filter, not an access path.
- **The 5,400 kB `task_project_status` index is far smaller than the others** although it has three columns and covers all 369,000 rows, which fits B-tree duplicate compression (Lesson 30) on its many repeated keys. I did **not** verify that explanation (for example with `pgstatindex`), so treat it as a hypothesis.
- **Foreign-key columns need indexes of their own** ([PG] does not create them). Here the composite foreign keys are served by `task_project_status` (project side) and `task_assignee_due` (assignee side, partial: tasks without an assignee are not indexed, which is fine because `NULL` is never checked). `purge_tenant` and cascades rely on the leading `tenant_id`.
- **Not measured:** write cost of five indexes per task, bloat after the backfill (a heap that doubled from 32 MB to 67 MB is discussed in section 10), and whether `task_created` is worth 27 MB for the pages the product actually serves.

---

## 7. Transaction design and concurrency

### 7.1 Design

`READ COMMITTED` throughout **[PG default]**. Every race-prone rule is enforced by **a lock taken before the check** (the tenant row for quotas) or **a constraint** (unique names, composite foreign keys), never by reading state and trusting it later (Lesson 40). The quota functions are short transactions that take **one** row lock; a request touches only its own tenant's row, so tenants do not block each other.

### 7.2 Real concurrent sessions [16.15]

Each experiment started separate `psql` sessions from a shell at the same time (background jobs), each as `saas_app` with its own `app.tenant_id`. I did not capture proof that their transactions overlapped; the final database state is what is reported. The second rerun wrote **one output file per session** and counted them.

| Experiment | Result |
|---|---|
| **A. Quota with the tenant-row lock**: free tenant (limit 3), **10** sessions, distinct names | **3** succeeded; **7** failed with `plan limit of 3 projects reached`; the tenant ended with **3** projects. |
| **B. The same without the lock** (a variant that counts, sleeps 0.3 s to force the overlap, then inserts) | **all 10** succeeded; the tenant ended with **10** projects against a limit of 3. |
| **C. Same project name**, **8** sessions, one pro tenant | **1** succeeded; **7** failed with `duplicate key value violates unique constraint "project_tenant_id_name_key"`; **1** project with that name. |

So the answers to warm-up question 5 are **3**, and **10** without the lock. Experiment B used `pg_sleep` to *force* the interleaving that would otherwise be rare; it proves the function without the lock is **incorrect**, not that it fails often. The lock is not an optimisation, it is the correctness mechanism: without it the count and the insert are not one atomic step.

### 7.3 Not tested

`add_member` under concurrency (same code shape as `create_project`; **not run**); a tenant being **suspended while** a creation is in flight (the lock should serialise them; **not run**); `purge_tenant` concurrent with application traffic for the same tenant (it takes the tenant row lock with `FOR UPDATE`, which `FOR NO KEY UPDATE` callers wait on, but **I did not test it**); lock queues behind a long transaction on a hot tenant.

---

## 8. Security: tenant isolation

### 8.1 Layers

| Layer | What it does | Tested by |
|---|---|---|
| **Privileges** | `saas_app` has `SELECT` on five tables and `SELECT/INSERT/UPDATE/DELETE` on `task` only; no `INSERT` on `project` or `member`, no `UPDATE` on `tenant`, no access to `tenant_role` | R05, R06, R08 |
| **Function gates** | `create_project`, `add_member` for the application; `purge_tenant` for `saas_ops` only; `REVOKE ALL ... FROM PUBLIC` first | R07 |
| **RLS policies** | `own_*` policies compare `tenant_id` with `current_tenant()` | R01–R04, R09–R11 |
| **`FORCE ROW LEVEL SECURITY` on `task`** | the table owner is filtered too | R12 |
| **Composite foreign keys** | a row cannot reference another tenant's row even if a policy is wrong | C06, C07 |

Trade-offs found while building it:

- **`FORCE` only on `task`.** The owner role also owns the `SECURITY DEFINER` functions; with `FORCE` on `project` or `member` those functions would need extra owner policies or a tenant setting just to do their job. I forced the table the application writes directly and left the function-only tables to privileges and function gates. That is a design choice with a cost: for those tables the owner role is *not* filtered, so the owner's credentials must be treated as all-tenant credentials.
- **A `BYPASSRLS` role sees every tenant.** `saas_analyst` read every remaining task row in R13 (**368,401**: the 369,000 seeded rows, plus 1 inserted earlier in the suite, minus the 600 deleted in R11), from all tenants at once. Giving analytics this role is convenient and dangerous; its credentials are equivalent to the whole database. **Superusers** bypass RLS regardless of `FORCE`.
- **A `FOR ALL` policy with only `USING`** also applies `USING` to new rows when `WITH CHECK` is omitted (documented). My mutation test removing `WITH CHECK` changed nothing (11.2).

### 8.2 Real connections (a superuser session cannot test this)

My first suite had tests "tn_a cannot `SET ROLE tn_b`" and "tn_a cannot write a note for tenant 2". They **failed**, and the system was fine: `SET ROLE` is authorised against the **session** user, which in the suite was a superuser, so the switch succeeded and the later insert was then legitimately allowed. I deleted them and ran these over **real logins** (script A.7). Results **[16.15]**:

| As | Statement | Result |
|---|---|---|
| `tn_a` (role-per-tenant) | `SELECT count(*) FROM note` | **2** (its own tenant's notes) |
| `tn_a` | `SET ROLE tn_b` | `permission denied to set role "tn_b"` |
| `tn_a` | `SET app.tenant_id = '2'`, then read `note` | still **2**: the setting does not affect this design |
| `tn_a` | `INSERT INTO note (tenant_id, ...) VALUES (2, ...)` | `new row violates row-level security policy` |
| `tn_a` | `SELECT count(*) FROM tenant_role` | **2**: the table that maps logins to tenants is **readable**, so a tenant can see the other tenant's login name (finding, 8.5) |
| `saas_app` | `SET ROLE saas_owner` / `SET ROLE saas_analyst` | both `permission denied` |

### 8.3 The spoofing hole, measured again

With the **setting-based design** (all other tables), a real `saas_app` login ran, in one session: `SET app.tenant_id = '1'` → sees **1** tenant and **120,000** tasks; then `SET app.tenant_id = '2'` → sees **1** (different) tenant and **3,000** tasks. **Any code running as `saas_app` can read any tenant.** It is exactly the weakness of Lesson 65, and it applies equally to `create_project`, which trusts the same setting. The **role-per-tenant** design (`note`) closed it for that table because the identity is the login, which the session cannot change.

| | Setting-based (`app.tenant_id`) | Role-per-tenant (`current_user`) |
|---|---|---|
| Spoofable by a compromised application role | **yes (measured)** | no (measured: `SET ROLE` denied, setting ignored) |
| Works behind a pooler | yes, with discipline (8.4) | only if the pool authenticates **as each tenant** or switches role per request with membership rules |
| Number of database roles | 1–few | one per tenant (hundreds or millions: not tested; a catalog and administration cost) |
| Cost of a policy | cheap, inlined (5.2) | a subquery on a mapping table per row (not measured here) |

*Not run:* a signed-token design, per-tenant connection pools, a role count beyond two.

### 8.4 The pooled-connection leak [16.15]

One connection, several "requests", as the application role:

| Step | Rows of `task` visible |
|---|---:|
| request 1 sets `SET app.tenant_id = '1'` (session level), then reads | **120,000** |
| connection returns to the pool; request 2 **forgets** to set a tenant, then reads | **120,000** (tenant 1's data leaks into request 2) |
| `RESET app.tenant_id`; request 1 uses `BEGIN; SET LOCAL ...; COMMIT` | **120,000** inside, then request 2 sees **0** |
| session-level `SET`, then `DISCARD ALL` | **0** (note: `DISCARD ALL` also reset my `search_path`, which broke my script's next statement until I set it again) |

So: **use `SET LOCAL` (or `set_config(..., true)`) inside a transaction**, and have the pool run `DISCARD ALL` (or equivalent) when a connection is returned. A missing setting fails *safe* (0 rows); a **stale** setting fails *open* for the previous tenant. A transaction-mode pooler may hand each transaction a different server connection, so session-level `SET` is wrong there for a second reason (Lesson 50). *Not run:* an actual pooler.

### 8.5 Findings the design still has

1. **`tenant_role` has no RLS** and is readable by `tn_a`, `tn_b` and `saas_analyst`. The catalog audit in section 17 flags exactly this table.
2. **The audit actor comes from `app.member_id`**, which the application role can set to anyone.
3. **The seeded data has no audit rows** (disclosed above).
4. **`purge_tenant` leaves `app.tenant_id` set** to the purged tenant until the transaction ends (read from the code, not tested).
5. Owner and `BYPASSRLS` credentials are all-tenant credentials.
6. All SQL in the functions is static (no dynamic SQL), so there is no injection surface inside them (Lesson 49); the application must still bind parameters.

---

## 9. Performance analysis

- **Per-tenant cost is proportional to the tenant's own data:** 38 buffers for a 600-task dashboard, 6,425 for a 120,000-task one (5.2). The index design makes a small tenant independent of a big one for the queries measured; I did **not** measure *concurrent* load, memory, or cache effects, so this says nothing about noisy neighbours (task 1).
- **RLS added no visible cost to the plans measured** (A1 = A2 = 14 buffers). Planning buffers differed (13+1 vs 38 in the two runs); I did not isolate the cost of planning with RLS and make no claim about it.
- **Lookups without a tenant are expensive** (B1: 1,420 buffers). Make `tenant_id` mandatory in every non-RLS query.
- **Cross-tenant reports scan everything** (F: 21,080 buffers). Run them elsewhere.
- **Index-only scans fetched the heap** (heap fetches equal to the rows) because I loaded and did not `VACUUM`. In production, autovacuum sets the visibility map; the measured buffers would then be lower. *Not run.*
- **Write amplification:** each task insert updates five indexes and fires an audit trigger that inserts into `audit_event`. *Not measured.*
- **Nothing here was timed.**

---

## 10. Migrations

The demo ran as one superuser script (**Appendix A.9**) on the populated schema **[16.15]**.

| Step | What | Observed |
|---|---|---|
| 1 | `ADD COLUMN priority smallint NOT NULL DEFAULT 3` | `relfilenode` and size unchanged: no rewrite (PG 11+) |
| 2 | `ADD COLUMN estimate_hours numeric(6,2)` (nullable, to be backfilled) | instant |
| 2b | **Hazard:** run the backfill as the **table owner** (`saas_owner`) | **0 rows updated**, silently: `still_null` stayed **369,000**. `FORCE ROW LEVEL SECURITY` filters the owner, and with no `app.tenant_id` it sees no rows. A migration that "succeeds" and changes nothing is worse than one that errors. |
| 3 | **Batched, tenant-aware backfill** as superuser: a procedure loops over tenants and updates at most **10,000** rows per transaction, committing each batch | **311** batches, **369,000** rows, largest batch **10,000**, tenant 1 needed **12** batches, **0** rows left null. Heap grew from **32 MB to 67 MB** (every row was rewritten as a new version). `pgstattuple` then showed **3,005** dead tuples (**0.4%**) at that moment; autovacuum may have run in between and I did not control for it. |
| 4 | `ADD CONSTRAINT ... CHECK (...) NOT VALID`, then `VALIDATE CONSTRAINT`; `CREATE INDEX CONCURRENTLY task_due ...` | `convalidated = t`, `indisvalid = t` |

Lessons: batch **by tenant** so one huge tenant cannot create one huge transaction (tenant 1 split into 12), and so progress and failures are per tenant; run migrations with a role that **bypasses** RLS (or sets the tenant per batch) and **assert the row count** at the end; never assume `UPDATE 0` means "nothing to do". *Not run:* dual-writes during the transition, the contract phase (dropping the old column), a migration across 10,000 tenants, and what long-running transactions do to the `NOT VALID` lock queue (Lesson 52).

---

## 11. Testing

### 11.1 The suite

Appendix A.5 is one SQL script inside **one transaction that is rolled back**. **44 tests, 44 passed.** Groups: constraints **13** (C01–C12 and C05b), isolation and privileges **14** (R01–R14), audit **1** (A01), quotas and tenant state **6** (Q01–Q06), purge **5** (P01–P05), invariants over all data **5** (I01–I05). Highlights: R11 shows a `DELETE FROM task` with **no `WHERE`**, run as tenant 31, deleted exactly **600** rows and left the other **368,401** untouched (369,000 seeded + 1 inserted earlier in the suite − 600); P02/P04 show `purge_tenant` returning `task` 40, `project` 4, `member` 5 and every other tenant's row counts unchanged.

History of the suite, because it matters: run 1 **aborted** (a setting leaked between my own test sections: the member id from the audit test made a project's `created_by` point at another tenant's member, which the **composite foreign key correctly rejected**); I added `RESET` between sections. Run 2 gave **2 failures** (R14, R15), both wrong tests (8.2). After removing them: **44/44**.

### 11.2 Mutation checks: can the suite fail?

Each mutation was applied **inside the rolled-back transaction** and the suite rerun **[16.15]**. I checked each statement actually applied (the previous capstone's lesson).

| Broken thing | Failing tests |
|---|---|
| dropped composite FK `task → project` | **4**: C06, I01, and R11, R12 (knock-on: the invalid task C06 inserted changed later counts) |
| dropped composite FK `task → member` | **4**: C07, I05, and R01, R11 (knock-on) |
| `own_task` policy `USING (true)` | **7**: R01, R03, R04 (got `23503`, expected `42501`), R09, R10, R11, R12 |
| `ROW LEVEL SECURITY` disabled on `task` | **7**: the same seven |
| `NO FORCE ROW LEVEL SECURITY` on `task` | **1**: R12 |
| dropped `audit_guard` | **3**: C11, C12, P05 |
| `GRANT EXECUTE ON purge_tenant TO PUBLIC` | **1**: R07 (got `SH103`: the call was *allowed* and failed later on the state check) |
| `own_task` **without `WITH CHECK`** | **0**: an **equivalent mutant** (for a `FOR ALL` policy `USING` also guards new rows, so behaviour is unchanged) |
| `GRANT INSERT ON project TO saas_app` | **0**: **masked by a second layer**: RLS on `project` has no `INSERT` policy, so the insert is still denied with the same SQLSTATE `42501`. Defence in depth, and the suite cannot tell which layer answered. |
| dropped the `task_audit` trigger | no `FAIL` line: the script **aborted** (A01's expected value was missing) |

Three lessons: some mutations are **equivalent** (no test can or should fail); a **second layer can mask** a removed first layer, so test each layer in isolation (exercise A1); and a mutation detected only by a crash is a weaker signal than a named failure.

### 11.3 Not covered

Concurrency (run separately, section 7); the real-login tests (script, not part of the rolled-back suite); `add_member` races; a pooler; large-scale behaviour; migrations; the audit of other roles' defaults.

---

## 12. Production considerations (documented; **not run** unless stated)

| Topic | Consideration |
|---|---|
| **Authentication to tenant** | The database trusts whoever sets `app.tenant_id`. Decide who is allowed to; consider role-per-tenant for high-assurance tables, or a verified token function (task 4). |
| **Pooling** | `SET LOCAL` inside every transaction; `DISCARD ALL` on return; test that a request without a tenant sees **zero rows** (R09, 8.4). |
| **Noisy neighbours** | `statement_timeout`, `work_mem`, connection limits per role are per **role**, not per tenant, in a shared-role design; per-tenant fairness needs application-side limits or role-per-tenant (task 1). |
| **Backups and restore** | One physical backup covers all tenants; restoring **one** tenant means logical extraction by `tenant_id` or a point-in-time restore elsewhere (Lesson 51). The design makes extraction by `tenant_id` possible on every table; I did not build or test it (task 2). |
| **Partitioning** | Hash-partition `task` by `tenant_id` (Lesson 47); the primary key already starts with `tenant_id`; RLS and composite foreign keys across partitions must be rechecked (task 5). |
| **Moving a tenant out** | Moving a very large tenant to its own database is a major operation; no support here (task 3). |
| **Offboarding** | `purge_tenant` removes rows; remember backups, replicas, logs, and legal retention, which it does not touch. |
| **Monitoring** | Per-tenant row counts and sizes, slow queries by tenant, lock waits on `tenant` rows, and the isolation audit of section 17 on every deploy. |
| **Deploys** | Expand/contract, tenant-batched backfills with a row-count assertion, `NOT VALID` + `VALIDATE`, `CREATE INDEX CONCURRENTLY` and an `indisvalid` check. |

---

## 13. Architectural trade-offs

1. **Shared schema vs schema/database per tenant.** Cheapest and easiest to evolve, weakest isolation boundary and shared fate for performance (2.3). Choose by tenant count, size skew, compliance and restore needs.
2. **Policy-based isolation vs structural isolation.** RLS is a safety net; the **composite keys** are structural and hold even if a policy is wrong. Use both; do not rely on RLS alone.
3. **Setting vs login as identity (8.3).** Cheap and spoofable vs strong and costly.
4. **Functions vs direct table access.** `create_project` centralises quota rules but makes the application call functions; direct `task` access is flexible but relies on policies and constraints.
5. **`FORCE` or not.** Forcing shrinks what a compromised owner can do but complicates definer functions and migrations (10, step 2b).
6. **Privileged roles.** Analytics and support need cross-tenant access; each such role is a copy of your whole database's blast radius.
7. **Wide keys.** Composite keys and `tenant_id`-first indexes cost space (5 indexes on `task`) and make `id`-only lookups poor (B1); they buy isolation and predictable per-tenant cost.

---

## 14. Independent problems (no worked solution)

Use a fresh copy of the schema (Appendix A) and **prove** each acceptance criterion with a test in the style of section 11.

1. **Noisy neighbour.** One tenant runs a heavy report at the same time as others use the app. *Acceptance:* a reproducible experiment with real concurrent sessions, a measured effect (buffers, waits, or counts of delayed requests, **not** timings invented from memory), and at least two mitigations compared (for example separate roles with their own limits, a replica for reports, application-side limits), with what each costs.
2. **Export one tenant.** Produce a consistent, complete export of one tenant's rows from all tables, restorable into an empty database. *Acceptance:* row counts match per table, foreign keys hold after the restore, nothing of another tenant is included, and the snapshot is consistent while writes continue (state how you ensured it).
3. **Move a tenant** from the shared database to its own. *Acceptance:* a cutover plan with a write freeze of stated length or a justified alternative, verification queries, and a rollback.
4. **Close the setting-based spoof** for `task`, `project` and `member` without one role per tenant. *Acceptance:* a test over a **real login** in which the application role cannot read another tenant by changing a setting, and the application still works through a pooler; compare at least two designs (for example a verified-token function, per-request role switching with membership, an authenticating proxy) and what each trusts.
5. **Hash-partition `task` by `tenant_id`** into 16 partitions. *Acceptance:* the primary key, composite foreign keys, RLS and the audit trigger still work (all 44 tests, adapted), queries A2, C1, D, E keep index access, and you report buffers before and after. State what you gave up.
6. **A tenant-specific catalogue.** Add `label` rows that are either global (shared by all tenants) or private to one tenant, referenced by tasks. *Acceptance:* a task can reference a global label or its own tenant's label but never another tenant's; RLS and keys both enforce it; test every combination.
7. **Retention and legal hold per tenant.** *Acceptance:* a tenant can hold or release deletion of its data, `purge_tenant` respects a hold, and every decision is audited.
8. **Usage metering.** Count tasks created per tenant per day for billing without a hot row that serialises all inserts. *Acceptance:* a design under concurrent inserts (real sessions), correctness against the source tables, and a reconciliation query (Lesson 64).
9. **Support impersonation.** A support engineer may act as a tenant for 30 minutes with the tenant's consent. *Acceptance:* time-limited, audited, revocable, and **visible** in the audit trail as support (not as the tenant's own member).

A good submission includes a failing test written **before** the change, the migration that applies it to a populated database (section 10), and a sentence on what could still go wrong.

---

## 15. Exercises

### Beginner

**B1.** Which mechanism stops a task in tenant 2 from pointing at a project of tenant 1, and which test proves it?
**B2.** What does a session with **no** `app.tenant_id` see in `task`?
**B3.** Why does every child table's primary key start with `tenant_id`?

### Predict the result

**P1.** Request 1 runs `SET app.tenant_id = '1'` (session level) and the connection returns to a pool without a reset. Request 2 runs `SELECT count(*) FROM task` without setting a tenant. What does it return?
**P2.** `SELECT * FROM task WHERE id = X` by a superuser, versus by `saas_app` with a tenant set: which is cheaper, and by roughly how much?

### Query correction

**Q1.** A migration run as `saas_owner` says `UPDATE 0` for a backfill that should touch 369,000 rows. What is wrong and what are two fixes?
**Q2.** A policy `FOR ALL USING (tenant_id = current_tenant())` has no `WITH CHECK`. Is a user able to insert a row for another tenant?

### Intermediate

**I1.** Write a catalog query listing tables with a `tenant_id` column and RLS disabled.
**I2.** Why does `create_project` use `FOR NO KEY UPDATE` on the tenant row, and what happened without any lock?
**I3.** Explain the dashboard cost: **6,425** buffers vs **38** for the same query.

### Advanced

**A1.** The mutation "grant `INSERT` on `project` to `saas_app`" was not detected. Design tests that detect it **and** tests that detect removal of the RLS layer separately.
**A2.** Sketch the hash-partitioning of `task` (task 5): which constraints need attention, and what do you check?

### Debugging challenges

**D1.** The first suite run aborted with `violates foreign key constraint "project_tenant_id_created_by_fkey"` in the quota section. Find the cause.
**D2.** Tests "`tn_a` cannot `SET ROLE tn_b`" and "`tn_a` cannot write a note for tenant 2" failed in the suite but passed in real logins. Why?
**D3.** The mutation "`GRANT EXECUTE ON purge_tenant TO PUBLIC`" failed R07 with `got SH103 expected 42501`. What does that tell you?

<details markdown="1"><summary>Solutions (B, P, Q)</summary>

**B1.** The composite foreign key `(tenant_id, project_id) REFERENCES project (tenant_id, id)`; test **C06** (`23503`).
**B2.** Zero rows and no error (**R09**): `current_tenant()` is `NULL`, so the policy is never true. A malformed value (`'abc'`) raises `22P02` (R10).
**B3.** The key then contains `tenant_id`, so children can reference `(tenant_id, id)` in composite foreign keys, and per-tenant lookups use a contiguous index range.
**P1.** **120,000**: tenant 1's data leaks into request 2 (8.4). Fix: `SET LOCAL` in a transaction, and a reset on return.
**P2.** The one with the tenant set: **4** buffers against **1,420** (B2 vs B1), because `id` is the second column of the key; RLS supplies the tenant.
**Q1.** The owner is subject to `FORCE ROW LEVEL SECURITY` and has no tenant setting, so it sees no rows (10, step 2b). Fix: run migrations as a superuser or a `BYPASSRLS` migration role, **or** set `app.tenant_id` per tenant batch; in both cases assert the number of rows changed.
**Q2.** No. For a `FOR ALL` policy, when `WITH CHECK` is omitted `USING` is used for new rows too (documented; my mutation test saw no behavioural difference).

</details>

<details markdown="1"><summary>Solutions (I, A, D)</summary>

**I1.**
```sql
SELECT c.relname FROM pg_class c
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relnamespace = 'saas'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity;
-- ran as check 1 of the isolation audit (section 17): it returned tenant_role
```
**I2.** The lock serialises concurrent creations for one tenant so the count is exact. `FOR NO KEY UPDATE` is enough because nothing changes the tenant's key, and it does not block ordinary foreign-key checks against `tenant` (documented lock behaviour; I did not test that interaction). Without any lock (variant B) **10** projects were created on a limit of 3.
**I3.** The plan is the same; the cost follows the tenant's own rows: 120,000 index entries and heap fetches vs 600. The ratio of buffers (~170) is close to the ratio of rows (200). Heap fetches equalled the rows because the table was not vacuumed after loading.
**A1.** *Not run.* Layer 1 (privileges): connect as `saas_app` and check `has_table_privilege('saas_app', 'project', 'INSERT')` is false; assert it with a catalog test. Layer 2 (RLS): temporarily grant the privilege inside the test transaction and assert the insert is **still** denied by policy (this isolates the RLS layer); and disable RLS inside the test and assert the privilege test fails. Test each layer with the other deliberately removed.
**A2.** *Not run.* Check: the partition key must be part of every unique/primary key (`tenant_id` already is); foreign keys to and from a partitioned table; `FORCE` and policies on partitions; the audit trigger on partitioned tables; index creation per partition; and compare buffers of A2, C1, D, E before and after, and the planner's partition pruning with the RLS expression (whether pruning happens at plan time or execution time is something to **measure**, not assume).
**D1.** The audit test used `set_config('app.member_id', <tenant 1 member>, true)`, and that setting stayed in effect in the next section. `create_project` wrote `created_by = app.member_id` for a **different** tenant, and the composite foreign key rejected it. Fix: `RESET app.member_id` between sections. The foreign key saved the data; the lesson is context leakage again.
**D2.** `SET ROLE` is authorised against the session user; the suite's session was a superuser, which may switch to any role, so the switch succeeded and the insert was then legitimate for `tn_b`. Role-membership tests must run on real connections.
**D3.** The call was **allowed** (the privilege check passed) and then failed in the function's own state check; the test checks the layer *before* that. It detects the removal of the gate, but the failure text shows which layer answered: read `got` as evidence.

</details>

---

## 16. Interview preparation

1. **How do you keep tenants apart in a shared database?** Structure first: `tenant_id` on every table, composite primary and foreign keys that include it, per-tenant uniqueness; then RLS policies and privileges as additional layers (11.2 shows removing a policy and removing a key are caught by different tests).
2. **What is wrong with RLS keyed on a session setting?** The role can change the setting, so it protects against bugs, not a compromised role (8.3: 120,000 then 3,000 rows in one session). Alternatives: role per tenant, a verified token, an authenticating proxy.
3. **How do you enforce a plan limit under concurrency?** Lock the tenant row, then count and insert in one transaction (7.2: 3 of 10 succeed; without the lock 10 of 10).
4. **What happens to a pooled connection's tenant context?** A session-level setting survives to the next request (120,000 rows leaked). Use `SET LOCAL` and reset on return; missing context should yield zero rows.
5. **Why index `(tenant_id, ...)` first?** It makes per-tenant access a contiguous range and keeps a small tenant's cost independent of a large tenant's (38 vs 6,425 buffers).
6. **How do you migrate with RLS enabled?** Backfill by tenant in batches, with a role that bypasses RLS or sets the tenant, and verify the number of rows changed; an owner under `FORCE` silently updates nothing.
7. **How do you delete a tenant?** An explicit, guarded function in dependency order that returns counts (P02), refuses non-closing tenants, and does not touch other tenants (P04); then handle backups, replicas and retention separately.
8. **When is database-per-tenant better?** Strong isolation, per-tenant restore or move, large or regulated tenants; at the price of connections, memory and operations (2.3, not measured here).

---

## 17. Practical challenge

**Brief.** After a deploy, a developer adds a table `tag (tenant_id, id, name, ...)` without RLS and with a foreign key from `task` that does **not** include `tenant_id`. Write a **catalog query suite** that CI runs on every deploy and fails the build when it finds any of: a tenant-scoped table without RLS, RLS enabled with no policy, a foreign key to a tenant-scoped table that does not include `tenant_id` on the child side, a tenant-scoped table whose primary key does not start with `tenant_id`, or a non-owner role with privileges on a tenant-scoped table that has no RLS.

<details markdown="1"><summary>Solution (separated)</summary>

**Ran** (A.10, against the freshly rebuilt seeded schema). Result, per check:

1. Tables with `tenant_id` and **RLS off**: **`tenant_role`** (0 policies).
2. RLS on but **no policy**: none.
3. Foreign keys to a tenant-scoped table **without** `tenant_id` on the child side: none.
4. Primary key **not starting** with `tenant_id`: **`tenant_role`** (`PRIMARY KEY (role_name)`).
5. Non-owner roles with privileges on tenant-scoped tables **without RLS**: `saas_analyst`, `tn_a` and `tn_b`, each `SELECT` on `tenant_role`.

So the audit found exactly the hole I had found by hand in 8.2 (`tn_a` could read the mapping), from the catalog alone, and flagged it twice (checks 1 and 5). Four checks passed on `task`, `project`, `member`, `audit_event` and `note`.

**Not run:** the audit against a deliberately broken schema (a **mutation test of the audit itself**: an unforced RLS, a plain foreign key, a table without a policy); CI integration; a whitelist for tables that are intentionally exempt (`tenant_role` may be intentional if it is hidden behind a function; the audit should require that decision to be written down).

</details>

---

## 18. Key takeaways

- **Structure beats policy:** composite keys made cross-tenant references impossible (C06, C07); dropping each key failed 4 tests, dropping the policy failed 7, and the layers were caught by different tests.
- **44 tests, 44 passed,** after fixing two wrong tests and one leaked setting in my own script.
- **RLS on a session setting is spoofable:** a real login saw **120,000** then **3,000** tasks after one `SET`; a role-per-tenant design ignored the setting and refused `SET ROLE`.
- **Pooled contexts leak:** a session-level `SET` showed tenant 1's **120,000** rows to the next request; `SET LOCAL` showed **0**.
- **Quotas need a lock:** **3 of 10** succeeded with the tenant-row lock; **10 of 10** without it.
- **Plans stayed the same under RLS** (14 = 14 buffers), but an `id`-only lookup cost **1,420** buffers against **4** with the tenant.
- **Cost follows the tenant's size:** **38** vs **6,425** buffers for the same dashboard (600 vs 120,000 tasks); cross-tenant reports cost **21,080**.
- **Migrations under `FORCE` RLS can silently do nothing** (`UPDATE 0` of 369,000); the batched backfill did **311** batches with a maximum of **10,000**.
- **Mutation checks found an equivalent mutant (0 failures), a masked layer (0 failures), and one detection by crash.**
- **The catalog audit found the real remaining hole** (`tenant_role`) that no test targeted.
- **Not measured, and said so:** noisy neighbours, partitioning, a pooler, per-tenant restore, more than two tenant roles, any timing.

---

## 19. References

- PostgreSQL: row security policies, `FORCE`, `BYPASSRLS` <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>; `CREATE POLICY` <https://www.postgresql.org/docs/current/sql-createpolicy.html>
- PostgreSQL: foreign keys and `MATCH` types <https://www.postgresql.org/docs/current/ddl-constraints.html>; explicit locking (`FOR UPDATE`, `FOR NO KEY UPDATE`) <https://www.postgresql.org/docs/current/explicit-locking.html>
- PostgreSQL: `SET`, `set_config`, `DISCARD`, `SET ROLE` <https://www.postgresql.org/docs/current/sql-set.html>, <https://www.postgresql.org/docs/current/functions-admin.html>, <https://www.postgresql.org/docs/current/sql-discard.html>, <https://www.postgresql.org/docs/current/sql-set-role.html>
- PostgreSQL: `ALTER TABLE` (`ADD COLUMN`, `NOT VALID`, `VALIDATE`), `CREATE INDEX CONCURRENTLY` <https://www.postgresql.org/docs/current/sql-altertable.html>, <https://www.postgresql.org/docs/current/sql-createindex.html>
- PostgreSQL: system catalogs `pg_class`, `pg_policy`, `pg_constraint` <https://www.postgresql.org/docs/current/catalogs.html>; `pgstattuple` <https://www.postgresql.org/docs/current/pgstattuple.html>
- All counts, buffers, sizes and test results come from this lesson's own runs on synthetic data; no external benchmark is cited.

---

## Appendix A. The scripts that ran

Each block is the file as executed (copied by script). Run order: A.1 to A.4 build and seed; A.5 the rolled-back suite; A.6 the concurrency experiments; A.7 the real-login tests; A.8 the pooled-connection leak demo; A.9 the migration; A.10 the query workload and the isolation audit. Connection used: `psql -h /tmp -p 5433 -U postgres -X -d meridian`. Adapt to your Docker/psql setup. The seed uses `random()` after `setseed(0.66)`; your counts may differ, the invariants must not.

### A.1 Schema, roles, constraints, triggers (`01_schema.sql`)

```sql
-- Capstone 2: multi-tenant SaaS (shared schema, tenant_id everywhere). PostgreSQL 16.
CREATE ROLE saas_owner NOLOGIN;      -- owns the objects and the SECURITY DEFINER functions
CREATE ROLE saas_app NOLOGIN;        -- the application
CREATE ROLE saas_ops NOLOGIN;        -- operations: tenant purge
CREATE ROLE saas_analyst NOLOGIN BYPASSRLS;   -- cross-tenant reporting (powerful: see section 8)

CREATE SCHEMA saas AUTHORIZATION saas_owner;
SET search_path = saas, public;
SET ROLE saas_owner;

CREATE FUNCTION current_tenant() RETURNS bigint LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::bigint $$;

CREATE TABLE plan (
  code         text PRIMARY KEY,
  max_projects int NOT NULL CHECK (max_projects > 0),
  max_members  int NOT NULL CHECK (max_members > 0)
);
INSERT INTO plan VALUES ('free', 3, 5), ('pro', 20, 50), ('enterprise', 1000, 10000);

CREATE TABLE tenant (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       text        NOT NULL UNIQUE,
  name       text        NOT NULL,
  plan       text        NOT NULL REFERENCES plan (code),
  status     text        NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  CONSTRAINT tenant_status_valid CHECK (status IN ('active','suspended','closing'))
);

-- every child table: PRIMARY KEY (tenant_id, id) and composite foreign keys that include tenant_id
CREATE TABLE member (
  tenant_id bigint NOT NULL REFERENCES tenant (id),
  id        bigint GENERATED ALWAYS AS IDENTITY,
  email     text   NOT NULL,
  role      text   NOT NULL DEFAULT 'member',
  active    boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, email),
  CONSTRAINT member_email_format CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1),
  CONSTRAINT member_role_valid CHECK (role IN ('owner','admin','member'))
);

CREATE TABLE project (
  tenant_id  bigint NOT NULL REFERENCES tenant (id),
  id         bigint GENERATED ALWAYS AS IDENTITY,
  name       text   NOT NULL,
  archived   boolean NOT NULL DEFAULT false,
  created_by bigint,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, name),
  FOREIGN KEY (tenant_id, created_by) REFERENCES member (tenant_id, id)
);

CREATE TABLE task (
  tenant_id   bigint NOT NULL REFERENCES tenant (id),
  id          bigint GENERATED ALWAYS AS IDENTITY,
  project_id  bigint NOT NULL,
  assignee_id bigint,
  title       text   NOT NULL,
  status      text   NOT NULL DEFAULT 'todo',
  due         date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, project_id)  REFERENCES project (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, assignee_id) REFERENCES member (tenant_id, id),
  CONSTRAINT task_status_valid CHECK (status IN ('todo','doing','done','blocked'))
);
CREATE INDEX task_project_status ON task (tenant_id, project_id, status);
CREATE INDEX task_assignee_due   ON task (tenant_id, assignee_id, due) WHERE assignee_id IS NOT NULL;
CREATE INDEX task_created        ON task (tenant_id, created_at DESC, id DESC);

CREATE TABLE audit_event (
  tenant_id bigint NOT NULL REFERENCES tenant (id),
  id        bigint GENERATED ALWAYS AS IDENTITY,
  at        timestamptz NOT NULL DEFAULT now(),
  actor_id  bigint,
  action    text   NOT NULL,
  entity    text   NOT NULL,
  entity_id bigint NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

-- second isolation design (role per tenant), used only by this small table
CREATE TABLE tenant_role (role_name name PRIMARY KEY, tenant_id bigint NOT NULL REFERENCES tenant (id));
CREATE TABLE note (
  tenant_id bigint NOT NULL REFERENCES tenant (id),
  id        bigint GENERATED ALWAYS AS IDENTITY,
  body      text   NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

-- audit: append-only (updates and deletes are refused, except while a tenant is being purged)
CREATE FUNCTION audit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('saas.allow_purge', true) = 'on' AND TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'audit_event is append-only' USING ERRCODE = 'SH110';
END $$;
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION audit_guard();

-- task changes are audited by a SECURITY DEFINER trigger (the application cannot write audit_event)
CREATE FUNCTION task_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = saas, pg_temp AS $$
DECLARE v_actor bigint := nullif(current_setting('app.member_id', true), '')::bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_event (tenant_id, actor_id, action, entity, entity_id) VALUES (NEW.tenant_id, v_actor, 'create', 'task', NEW.id);
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO audit_event (tenant_id, actor_id, action, entity, entity_id) VALUES (OLD.tenant_id, v_actor, 'delete', 'task', OLD.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO audit_event (tenant_id, actor_id, action, entity, entity_id) VALUES (NEW.tenant_id, v_actor, 'status:' || OLD.status || '>' || NEW.status, 'task', NEW.id);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER task_audit AFTER INSERT OR DELETE OR UPDATE ON task FOR EACH ROW EXECUTE FUNCTION task_audit();

RESET ROLE;
```

### A.2 Functions (`02_functions.sql`)

```sql
SET search_path = saas, public;
SET ROLE saas_owner;

-- Custom SQLSTATEs: SH100 no/unknown tenant, SH101 plan limit, SH102 tenant not active,
-- SH103 purge refused, SH110 audit append-only
CREATE FUNCTION create_project(p_name text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = saas, pg_temp AS $$
DECLARE v_t bigint := current_tenant(); v_status text; v_max int; v_n int; v_id bigint;
        v_member bigint := nullif(current_setting('app.member_id', true), '')::bigint;
BEGIN
  IF v_t IS NULL THEN RAISE EXCEPTION 'no tenant in session' USING ERRCODE = 'SH100'; END IF;
  -- lock the tenant row: concurrent creations for one tenant serialize here, so the count below is exact
  SELECT t.status, p.max_projects INTO v_status, v_max
  FROM tenant t JOIN plan p ON p.code = t.plan WHERE t.id = v_t FOR NO KEY UPDATE OF t;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown tenant %', v_t USING ERRCODE = 'SH100'; END IF;
  IF v_status <> 'active' THEN RAISE EXCEPTION 'tenant is %', v_status USING ERRCODE = 'SH102'; END IF;
  SELECT count(*) INTO v_n FROM project WHERE tenant_id = v_t AND NOT archived;
  IF v_n >= v_max THEN RAISE EXCEPTION 'plan limit of % projects reached', v_max USING ERRCODE = 'SH101'; END IF;
  INSERT INTO project (tenant_id, name, created_by) VALUES (v_t, p_name, v_member) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION add_member(p_email text, p_role text DEFAULT 'member') RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = saas, pg_temp AS $$
DECLARE v_t bigint := current_tenant(); v_status text; v_max int; v_n int; v_id bigint;
BEGIN
  IF v_t IS NULL THEN RAISE EXCEPTION 'no tenant in session' USING ERRCODE = 'SH100'; END IF;
  SELECT t.status, p.max_members INTO v_status, v_max
  FROM tenant t JOIN plan p ON p.code = t.plan WHERE t.id = v_t FOR NO KEY UPDATE OF t;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown tenant %', v_t USING ERRCODE = 'SH100'; END IF;
  IF v_status <> 'active' THEN RAISE EXCEPTION 'tenant is %', v_status USING ERRCODE = 'SH102'; END IF;
  SELECT count(*) INTO v_n FROM member WHERE tenant_id = v_t AND active;
  IF v_n >= v_max THEN RAISE EXCEPTION 'plan limit of % members reached', v_max USING ERRCODE = 'SH101'; END IF;
  INSERT INTO member (tenant_id, email, role) VALUES (v_t, p_email, p_role) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- purge_tenant: offboarding. Only for tenants already in status 'closing'. Returns row counts per table.
CREATE FUNCTION purge_tenant(p_tenant bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = saas, pg_temp AS $$
DECLARE v_status text; r jsonb := '{}'; n bigint;
BEGIN
  SELECT status INTO v_status FROM tenant WHERE id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown tenant %', p_tenant USING ERRCODE = 'SH100'; END IF;
  IF v_status <> 'closing' THEN RAISE EXCEPTION 'tenant % is %, not closing', p_tenant, v_status USING ERRCODE = 'SH103'; END IF;
  PERFORM set_config('app.tenant_id', p_tenant::text, true);     -- task has FORCE RLS: the owner is filtered too
  PERFORM set_config('saas.allow_purge', 'on', true);
  DELETE FROM task WHERE tenant_id = p_tenant;         GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('task', n);
  DELETE FROM audit_event WHERE tenant_id = p_tenant;  GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('audit_event', n);
  DELETE FROM project WHERE tenant_id = p_tenant;      GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('project', n);
  DELETE FROM note WHERE tenant_id = p_tenant;         GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('note', n);
  DELETE FROM tenant_role WHERE tenant_id = p_tenant;
  DELETE FROM member WHERE tenant_id = p_tenant;       GET DIAGNOSTICS n = ROW_COUNT; r := r || jsonb_build_object('member', n);
  DELETE FROM tenant WHERE id = p_tenant;
  PERFORM set_config('saas.allow_purge', 'off', true);
  RETURN r;
END $$;

RESET ROLE;
```

### A.3 Privileges, RLS, role-per-tenant (`03_security.sql`)

```sql
SET search_path = saas, public;
-- ownership: saas_owner owns the schema's objects (created under SET ROLE). Superuser creates policies.
GRANT USAGE ON SCHEMA saas TO saas_app, saas_ops, saas_analyst;
GRANT SELECT ON plan, tenant, member, project, audit_event TO saas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON task TO saas_app;
GRANT SELECT ON ALL TABLES IN SCHEMA saas TO saas_analyst;

REVOKE ALL ON FUNCTION create_project(text), add_member(text, text), purge_tenant(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_project(text), add_member(text, text) TO saas_app;
GRANT EXECUTE ON FUNCTION purge_tenant(bigint) TO saas_ops;
GRANT EXECUTE ON FUNCTION current_tenant() TO saas_app, saas_ops;

ALTER TABLE tenant      ENABLE ROW LEVEL SECURITY;
ALTER TABLE member      ENABLE ROW LEVEL SECURITY;
ALTER TABLE project     ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE task        ENABLE ROW LEVEL SECURITY;
ALTER TABLE task        FORCE  ROW LEVEL SECURITY;      -- the table owner is filtered too

CREATE POLICY own_tenant  ON tenant      FOR SELECT TO saas_app USING (id = current_tenant());
CREATE POLICY own_members ON member      FOR SELECT TO saas_app USING (tenant_id = current_tenant());
CREATE POLICY own_project ON project     FOR SELECT TO saas_app USING (tenant_id = current_tenant());
CREATE POLICY own_audit   ON audit_event FOR SELECT TO saas_app USING (tenant_id = current_tenant());
CREATE POLICY own_task    ON task        FOR ALL TO saas_app, saas_owner
  USING (tenant_id = current_tenant()) WITH CHECK (tenant_id = current_tenant());

-- role-per-tenant design for `note`: the identity is the database login itself, not a setting
CREATE ROLE tn_a NOLOGIN; CREATE ROLE tn_b NOLOGIN;
GRANT USAGE ON SCHEMA saas TO tn_a, tn_b;
GRANT SELECT, INSERT ON note TO tn_a, tn_b;
GRANT SELECT ON tenant_role TO tn_a, tn_b;
ALTER TABLE note ENABLE ROW LEVEL SECURITY;
CREATE POLICY by_login ON note FOR ALL TO tn_a, tn_b
  USING (tenant_id IN (SELECT tenant_id FROM tenant_role WHERE role_name = current_user))
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM tenant_role WHERE role_name = current_user));
```

### A.4 Seed (`04_seed.sql`)

```sql
-- Seed (run as superuser: RLS does not apply). 300 tenants: 1 enterprise, 29 pro, 270 free.
SET search_path = saas, public;
SELECT setseed(0.66);
ALTER TABLE task DISABLE TRIGGER task_audit;   -- seeded tasks get no audit rows (disclosed in the lesson)

INSERT INTO tenant (slug, name, plan, created_at)
SELECT 'tenant-' || g, 'Tenant ' || g,
       CASE WHEN g = 1 THEN 'enterprise' WHEN g <= 30 THEN 'pro' ELSE 'free' END,
       timestamptz '2023-01-01+00' + (g * interval '1 day')
FROM generate_series(1, 300) g;

INSERT INTO member (tenant_id, email, role)
SELECT t.id, 'u' || m || '@t' || t.id || '.test', CASE WHEN m = 1 THEN 'owner' WHEN m % 10 = 0 THEN 'admin' ELSE 'member' END
FROM tenant t
CROSS JOIN LATERAL generate_series(1, CASE t.plan WHEN 'enterprise' THEN 2000 WHEN 'pro' THEN 10 + (t.id % 41)::int ELSE 3 + (t.id % 3)::int END) m;

INSERT INTO project (tenant_id, name, created_by)
SELECT t.id, 'Project ' || p, (SELECT min(id) FROM member m WHERE m.tenant_id = t.id)
FROM tenant t
CROSS JOIN LATERAL generate_series(1, CASE t.plan WHEN 'enterprise' THEN 400 WHEN 'pro' THEN 20 ELSE 3 END) p;

CREATE TEMP TABLE tm AS SELECT tenant_id, array_agg(id ORDER BY id) AS ids FROM member GROUP BY 1;

INSERT INTO task (tenant_id, project_id, assignee_id, title, status, due, created_at)
SELECT p.tenant_id, p.id,
       CASE WHEN random() < 0.1 THEN NULL ELSE tm.ids[1 + floor(random() * cardinality(tm.ids))::int] END,
       'Task ' || g,
       (ARRAY['todo','doing','done','blocked'])[1 + floor(random() * random() * 4)::int + (CASE WHEN random() < 0.4 THEN 0 ELSE 0 END)],
       date '2024-01-01' + floor(random() * 365)::int,
       timestamptz '2024-01-01+00' + random() * interval '365 days'
FROM project p
JOIN tenant t ON t.id = p.tenant_id
JOIN tm ON tm.tenant_id = p.tenant_id
CROSS JOIN LATERAL generate_series(1, CASE t.plan WHEN 'enterprise' THEN 300 WHEN 'pro' THEN 150 ELSE 200 END) g;

ALTER TABLE task ENABLE TRIGGER task_audit;

INSERT INTO tenant_role VALUES ('tn_a', 1), ('tn_b', 2);
INSERT INTO note (tenant_id, body) VALUES (1, 'note of tenant 1'), (1, 'second note of tenant 1'), (2, 'note of tenant 2');
ANALYZE;
```

### A.5 Test suite, 44 tests in one rolled-back transaction (`05_tests.sql`)

```sql
-- Capstone 2 tests: one transaction, rolled back at the end.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = saas, public;
CREATE TEMP TABLE results (n serial, name text, ok boolean, detail text);
GRANT ALL ON results TO PUBLIC;
GRANT USAGE ON SEQUENCE results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.check_(p_name text, p_ok boolean, p_detail text DEFAULT NULL) RETURNS void
  LANGUAGE sql AS $$ INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, coalesce(p_ok, false), p_detail) $$;
CREATE FUNCTION pg_temp.expect_err(p_name text, p_stmt text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, SQLSTATE = p_state, 'got ' || SQLSTATE || ' expected ' || p_state);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check_(text, boolean, text), pg_temp.expect_err(text, text, text) TO PUBLIC;

-- fixtures (superuser: RLS does not apply)
SELECT min(id) AS p1 FROM project WHERE tenant_id = 1 \gset
SELECT min(id) AS p2 FROM project WHERE tenant_id = 2 \gset
SELECT min(id) AS m1 FROM member WHERE tenant_id = 1 \gset
SELECT min(id) AS m2 FROM member WHERE tenant_id = 2 \gset
SELECT count(*) AS tot0 FROM task \gset
SELECT count(*) AS t1_tasks FROM task WHERE tenant_id = 1 \gset
SELECT count(*) AS t2_tasks FROM task WHERE tenant_id = 2 \gset
SELECT count(*) AS members0 FROM member \gset

-- ---------- constraints ----------
SELECT pg_temp.expect_err('C01 tenant slug format', $$INSERT INTO tenant (slug, name, plan) VALUES ('Bad Slug', 'x', 'free')$$, '23514');
SELECT pg_temp.expect_err('C02 member e-mail must be lower case', $$INSERT INTO member (tenant_id, email) VALUES (1, 'Mixed@X.test')$$, '23514');
SELECT pg_temp.expect_err('C03 duplicate e-mail in one tenant rejected', $$INSERT INTO member (tenant_id, email) VALUES (1, 'u1@t1.test')$$, '23505');
INSERT INTO member (tenant_id, email) VALUES (2, 'u1@t1.test');
SELECT pg_temp.check_('C04 the same e-mail is allowed in another tenant', EXISTS (SELECT 1 FROM member WHERE tenant_id = 2 AND email = 'u1@t1.test'));
SELECT pg_temp.expect_err('C05 project name unique inside a tenant', $$INSERT INTO project (tenant_id, name) VALUES (1, 'Project 1')$$, '23505');
SELECT pg_temp.check_('C05b the same project name exists in several tenants', (SELECT count(DISTINCT tenant_id) FROM project WHERE name = 'Project 1') > 1);
SELECT pg_temp.expect_err('C06 task cannot reference another tenant''s project', format($$INSERT INTO task (tenant_id, project_id, title) VALUES (2, %s, 'x')$$, :p1), '23503');
SELECT pg_temp.expect_err('C07 task cannot be assigned to another tenant''s member', format($$INSERT INTO task (tenant_id, project_id, assignee_id, title) VALUES (1, %s, %s, 'x')$$, :p1, :m2), '23503');
SELECT pg_temp.expect_err('C08 task status check', format($$INSERT INTO task (tenant_id, project_id, title, status) VALUES (1, %s, 'x', 'weird')$$, :p1), '23514');
SELECT pg_temp.expect_err('C09 member role check', $$INSERT INTO member (tenant_id, email, role) VALUES (1, 'god@x.test', 'god')$$, '23514');
SELECT pg_temp.expect_err('C10 unknown plan rejected', $$INSERT INTO tenant (slug, name, plan) VALUES ('gold-co', 'x', 'gold')$$, '23503');
INSERT INTO task (tenant_id, project_id, title) VALUES (1, :p1, 'for audit test');
SELECT pg_temp.expect_err('C11 audit_event cannot be updated', $$UPDATE audit_event SET action = 'tampered'$$, 'SH110');
SELECT pg_temp.expect_err('C12 audit_event cannot be deleted', $$DELETE FROM audit_event$$, 'SH110');

-- ---------- row level security: the application role ----------
SET LOCAL ROLE saas_app;
SET LOCAL app.tenant_id = '1';
SELECT count(*) AS seen1, count(DISTINCT tenant_id) AS owners1 FROM task \gset
SELECT pg_temp.check_('R01 tenant 1 sees only its own tasks', :seen1 = :t1_tasks + 1 AND :owners1 = 1, format('saw %s owners %s', :seen1, :owners1));
SELECT count(*) AS seen_tenants FROM tenant \gset
SELECT count(*) AS seen_members FROM member WHERE tenant_id <> 1 \gset
SELECT pg_temp.check_('R02 tenant 1 sees one tenant row and no foreign members', :seen_tenants = 1 AND :seen_members = 0);
SELECT pg_temp.expect_err('R03 cannot insert a task for another tenant (WITH CHECK)', format($$INSERT INTO task (tenant_id, project_id, title) VALUES (2, %s, 'x')$$, :p2), '42501');
SELECT pg_temp.expect_err('R04 cannot move a task to another tenant', $$UPDATE task SET tenant_id = 2 WHERE id = (SELECT min(id) FROM task)$$, '42501');
SELECT pg_temp.expect_err('R05 cannot change a plan (no UPDATE privilege)', $$UPDATE tenant SET plan = 'enterprise'$$, '42501');
SELECT pg_temp.expect_err('R06 cannot insert a project directly (use the function)', $$INSERT INTO project (tenant_id, name) VALUES (1, 'direct')$$, '42501');
SELECT pg_temp.expect_err('R07 cannot call the purge function', $$SELECT purge_tenant(1)$$, '42501');
SELECT pg_temp.expect_err('R08 cannot read the tenant_role mapping', $$SELECT * FROM tenant_role$$, '42501');
RESET app.tenant_id;
SELECT count(*) AS seen_none FROM task \gset
SELECT pg_temp.check_('R09 no tenant in session: zero rows, no error', :seen_none = 0);
SET LOCAL app.tenant_id = 'abc';
SELECT pg_temp.expect_err('R10 a malformed tenant setting raises an error (22P02)', $$SELECT count(*) FROM task$$, '22P02');
SET LOCAL app.tenant_id = '31';
WITH d AS (DELETE FROM task RETURNING 1) SELECT count(*) AS deleted31 FROM d \gset
RESET ROLE;
SELECT count(*) AS left31 FROM task WHERE tenant_id = 31 \gset
SELECT count(*) AS tot1 FROM task \gset
SELECT pg_temp.check_('R11 DELETE without WHERE removes only the current tenant''s tasks', :deleted31 = 600 AND :left31 = 0 AND :tot1 = :tot0 + 1 - 600, format('deleted %s total %s', :deleted31, :tot1));

-- ---------- FORCE row level security, the bypass role, role-per-tenant ----------
SET LOCAL ROLE saas_owner;
SET LOCAL app.tenant_id = '2';
SELECT count(*) AS owner_sees FROM task \gset
RESET app.tenant_id;
SELECT count(*) AS owner_none FROM task \gset
RESET ROLE;
SELECT pg_temp.check_('R12 FORCE RLS filters the table owner too', :owner_sees = :t2_tasks AND :owner_none = 0);
SET LOCAL ROLE saas_analyst;
SELECT count(*) AS analyst_sees FROM task \gset
RESET ROLE;
SELECT pg_temp.check_('R13 a BYPASSRLS role sees every tenant (and is therefore dangerous)', :analyst_sees = :tot1);
SET LOCAL ROLE tn_a;
SELECT count(*) AS a_notes FROM note \gset
SET LOCAL app.tenant_id = '2';
SELECT count(*) AS a_notes_spoof FROM note \gset
RESET ROLE;
SELECT pg_temp.check_('R14 role-per-tenant: a tenant setting does not change what the login sees', :a_notes = 2 AND :a_notes_spoof = 2);

-- ---------- audit ----------
SET LOCAL ROLE saas_app;
SET LOCAL app.tenant_id = '1';
SELECT set_config('app.member_id', :m1::text, true);
INSERT INTO task (tenant_id, project_id, title) VALUES (1, :p1, 'audited task') RETURNING id AS tid \gset
UPDATE task SET status = 'doing' WHERE tenant_id = 1 AND id = :tid;
UPDATE task SET title = 'renamed' WHERE tenant_id = 1 AND id = :tid;
DELETE FROM task WHERE tenant_id = 1 AND id = :tid;
SELECT string_agg(action, ',' ORDER BY id) AS acts, bool_and(actor_id = :m1) AS actor_ok FROM audit_event WHERE entity_id = :tid \gset
RESET ROLE;
SELECT pg_temp.check_('A01 create, status change and delete are audited with the actor (a rename is not)', :'acts' = 'create,status:todo>doing,delete' AND :'actor_ok'::boolean, :'acts');

-- ---------- quotas and tenant state ----------
RESET app.member_id;      -- do not let the audit test's member leak into the next section
RESET app.tenant_id;
INSERT INTO tenant (slug, name, plan) VALUES ('quota-test', 'Quota test', 'free') RETURNING id AS tq \gset
INSERT INTO member (tenant_id, email, role) VALUES (:tq, 'owner@quota.test', 'owner');
SET LOCAL ROLE saas_app;
SELECT set_config('app.tenant_id', :tq::text, true);
SELECT pg_temp.expect_err('Q01 invalid role through add_member', $$SELECT add_member('x@quota.test', 'god')$$, '23514');
SELECT create_project('A'); SELECT create_project('B'); SELECT create_project('C');
SELECT pg_temp.expect_err('Q02 the 4th project exceeds the free plan (3)', $$SELECT create_project('D')$$, 'SH101');
RESET ROLE;
UPDATE project SET archived = true WHERE tenant_id = :tq AND name = 'A';
SET LOCAL ROLE saas_app;
SELECT set_config('app.tenant_id', :tq::text, true);
SELECT create_project('D');
SELECT pg_temp.check_('Q03 archiving a project frees a slot', (SELECT count(*) FROM project WHERE tenant_id = :tq AND NOT archived) = 3);
SELECT add_member('m2@quota.test'); SELECT add_member('m3@quota.test'); SELECT add_member('m4@quota.test'); SELECT add_member('m5@quota.test');
SELECT pg_temp.expect_err('Q04 the 6th member exceeds the free plan (5)', $$SELECT add_member('m6@quota.test')$$, 'SH101');
RESET ROLE;
UPDATE tenant SET status = 'suspended' WHERE id = :tq;
SET LOCAL ROLE saas_app;
SELECT set_config('app.tenant_id', :tq::text, true);
SELECT pg_temp.expect_err('Q05 a suspended tenant cannot create projects', $$SELECT create_project('E')$$, 'SH102');
RESET app.tenant_id;
SELECT pg_temp.expect_err('Q06 no tenant in the session', $$SELECT create_project('F')$$, 'SH100');
RESET ROLE;

-- ---------- purge (offboarding) ----------
SET LOCAL ROLE saas_app;
SELECT set_config('app.tenant_id', :tq::text, true);
RESET ROLE;
UPDATE tenant SET status = 'active' WHERE id = :tq;
SELECT project_id AS qp FROM (SELECT min(id) AS project_id FROM project WHERE tenant_id = :tq) x \gset
INSERT INTO task (tenant_id, project_id, title) SELECT :tq, :qp, 'q' || g FROM generate_series(1, 40) g;
INSERT INTO note (tenant_id, body) VALUES (:tq, 'n');
SELECT count(*) AS own_audit FROM audit_event WHERE tenant_id = :tq \gset
SELECT (SELECT count(*) FROM task) AS other_tasks, (SELECT count(*) FROM member) AS other_members, (SELECT count(*) FROM project) AS other_projects, (SELECT count(*) FROM audit_event) AS other_audit FROM (SELECT 1) x \gset
SET LOCAL ROLE saas_ops;
SELECT pg_temp.expect_err('P01 purge refuses an active tenant', format($$SELECT purge_tenant(%s)$$, :tq), 'SH103');
RESET ROLE;
UPDATE tenant SET status = 'closing' WHERE id = :tq;
SET LOCAL ROLE saas_ops;
SELECT purge_tenant(:tq) AS purged \gset
RESET ROLE;
RESET app.tenant_id;
SELECT pg_temp.check_('P02 purge returns the row counts of the tenant', (:'purged'::jsonb->>'task')::int = 40 AND (:'purged'::jsonb->>'project')::int = 4 AND (:'purged'::jsonb->>'member')::int = 5, :'purged');
SELECT pg_temp.check_('P03 nothing of the purged tenant remains',
  NOT EXISTS (SELECT 1 FROM tenant WHERE id = :tq) AND NOT EXISTS (SELECT 1 FROM task WHERE tenant_id = :tq) AND NOT EXISTS (SELECT 1 FROM member WHERE tenant_id = :tq)
  AND NOT EXISTS (SELECT 1 FROM project WHERE tenant_id = :tq) AND NOT EXISTS (SELECT 1 FROM audit_event WHERE tenant_id = :tq) AND NOT EXISTS (SELECT 1 FROM note WHERE tenant_id = :tq));
SELECT pg_temp.check_('P04 other tenants lost no rows',
  (SELECT count(*) FROM task) = :other_tasks - 40 AND (SELECT count(*) FROM member) = :other_members - 5 AND (SELECT count(*) FROM project) = :other_projects - 4 AND (SELECT count(*) FROM audit_event) = :other_audit - :own_audit);
SELECT pg_temp.expect_err('P05 audit stays append-only after a purge in the same transaction', $$DELETE FROM audit_event$$, 'SH110');

-- ---------- invariants over all data ----------
SELECT pg_temp.check_('I01 no task references a project of another tenant', NOT EXISTS (SELECT 1 FROM task t JOIN project p ON p.id = t.project_id WHERE p.tenant_id <> t.tenant_id));
SELECT pg_temp.check_('I02 no tenant exceeds its project limit', NOT EXISTS (SELECT 1 FROM tenant t JOIN plan p ON p.code = t.plan JOIN project j ON j.tenant_id = t.id WHERE NOT j.archived GROUP BY t.id, p.max_projects HAVING count(*) > p.max_projects));
SELECT pg_temp.check_('I03 no tenant exceeds its member limit', NOT EXISTS (SELECT 1 FROM tenant t JOIN plan p ON p.code = t.plan JOIN member m ON m.tenant_id = t.id WHERE m.active GROUP BY t.id, p.max_members HAVING count(*) > p.max_members));
SELECT pg_temp.check_('I04 every tenant has an active owner', NOT EXISTS (SELECT 1 FROM tenant t WHERE NOT EXISTS (SELECT 1 FROM member m WHERE m.tenant_id = t.id AND m.role = 'owner' AND m.active)));
SELECT pg_temp.check_('I05 no task is assigned to a member of another tenant', NOT EXISTS (SELECT 1 FROM task t JOIN member m ON m.id = t.assignee_id WHERE m.tenant_id <> t.tenant_id));

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

### A.6 Concurrency experiments (`07_concurrency.sh`)

```bash
#!/bin/bash
# usage: ./07_concurrency.sh   (needs schema saas seeded)
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
$S -q <<'SQL'
SET search_path = saas;
INSERT INTO tenant (slug, name, plan) VALUES ('race-free', 'race free', 'free'), ('race-free-nolock', 'race free nolock', 'free'), ('race-pro', 'race pro', 'pro');
INSERT INTO member (tenant_id, email, role) SELECT id, 'owner@' || slug || '.test', 'owner' FROM tenant WHERE slug LIKE 'race-%';
-- a deliberately broken variant: count then insert, no lock; pg_sleep(0.3) widens the window so the sessions overlap
SET ROLE saas_owner;
CREATE FUNCTION create_project_nolock(p_name text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = saas, pg_temp AS $$
DECLARE v_t bigint := current_tenant(); v_n int; v_id bigint;
BEGIN
  SELECT count(*) INTO v_n FROM project WHERE tenant_id = v_t AND NOT archived;
  PERFORM pg_sleep(0.3);
  IF v_n >= 3 THEN RAISE EXCEPTION 'plan limit reached' USING ERRCODE = 'SH101'; END IF;
  INSERT INTO project (tenant_id, name) VALUES (v_t, p_name) RETURNING id INTO v_id; RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION create_project_nolock(text) TO saas_app;
SQL
T_FREE=$($S -c "select id from saas.tenant where slug='race-free'")
T_NOLOCK=$($S -c "select id from saas.tenant where slug='race-free-nolock'")
T_PRO=$($S -c "select id from saas.tenant where slug='race-pro'")
call() { # $1 tenant, $2 function call, $3 output file
  $S -v ON_ERROR_STOP=1 <<SQL > "$3" 2>&1
SET search_path = saas; SET ROLE saas_app; SET app.tenant_id = '$1';
SELECT $2;
SQL
}
summ() { # summarise one directory of per-session outputs
  for f in "$1"/*; do if grep -q '^ERROR' "$f"; then grep -m1 '^ERROR' "$f" | sed -E 's/\(tenant_id.*//'; else echo "OK (returned a project id)"; fi; done | sort | uniq -c | sed -E 's/^ +//'
}
echo "== A. quota race WITH the tenant-row lock: free plan (3 projects), 10 sessions, distinct names"
rm -rf oa; mkdir oa; for i in $(seq 1 10); do call $T_FREE "create_project('P$i')" oa/$i & done; wait
summ oa
$S -c "select 'projects of race-free|' || count(*) from saas.project where tenant_id=$T_FREE"
echo "== B. the same race WITHOUT the lock (count, sleep 0.3 s, insert)"
rm -rf ob; mkdir ob; for i in $(seq 1 10); do call $T_NOLOCK "create_project_nolock('P$i')" ob/$i & done; wait
summ ob
$S -c "select 'projects of race-free-nolock (limit 3)|' || count(*) from saas.project where tenant_id=$T_NOLOCK"
echo "== C. 8 sessions create the SAME project name in one tenant (pro plan)"
rm -rf oc; mkdir oc; for i in $(seq 1 8); do call $T_PRO "create_project('same-name')" oc/$i & done; wait
summ oc
$S -c "select 'projects named same-name|' || count(*) from saas.project where tenant_id=$T_PRO and name='same-name'"
```

### A.7 Real-login tests (`06_login_tests.sh`)

```bash
#!/bin/bash
# Real connections: SET ROLE is authorised against the *session* user, so these cannot be simulated from a superuser session.
S="psql -h /tmp -p 5433 -X -At -d meridian"
psql -h /tmp -p 5433 -U postgres -X -q -d meridian -c "ALTER ROLE tn_a LOGIN; ALTER ROLE tn_b LOGIN; ALTER ROLE saas_app LOGIN;"
run() { echo "-- $1"; shift; "$@" 2>&1 | sed 's/^/   /'; }
run "tn_a: own notes" $S -U tn_a -c "SET search_path = saas; SELECT count(*) FROM note"
run "tn_a: SET ROLE tn_b" $S -U tn_a -c "SET ROLE tn_b"
run "tn_a: spoof app.tenant_id then read" $S -U tn_a -c "SET search_path = saas; SET app.tenant_id = '2'; SELECT count(*) FROM note"
run "tn_a: forged insert for tenant 2" $S -U tn_a -c "SET search_path = saas; INSERT INTO note (tenant_id, body) VALUES (2, 'forged')"
run "tn_a: read tenant_role mapping rows (own mapping visible?)" $S -U tn_a -c "SET search_path = saas; SELECT count(*) FROM tenant_role"
run "saas_app: SET ROLE saas_owner" $S -U saas_app -c "SET ROLE saas_owner"
run "saas_app: SET ROLE saas_analyst" $S -U saas_app -c "SET ROLE saas_analyst"
run "saas_app: spoof tenant (GUC design) 1 then 2" $S -U saas_app -c "SET search_path = saas; SET app.tenant_id='1'; SELECT 'tenant 1 sees', count(DISTINCT tenant_id), count(*) FROM task; SET app.tenant_id='2'; SELECT 'same session, tenant 2 sees', count(DISTINCT tenant_id), count(*) FROM task"
psql -h /tmp -p 5433 -U postgres -X -q -d meridian -c "ALTER ROLE tn_a NOLOGIN; ALTER ROLE tn_b NOLOGIN; ALTER ROLE saas_app NOLOGIN;"
```

### A.8 Pooled-connection leak demo (`08_pool_leak.sql`)

```sql
-- One connection, several "requests" (what a connection pool does). Role set with SET ROLE for brevity.
SET search_path = saas, public;
SET ROLE saas_app;
\echo '--- session-level SET (what a careless pooled app does)'
SET app.tenant_id = '1';
SELECT 'request 1 (tenant 1) sees' AS step, count(*) FROM task;
\echo '--- the connection returns to the pool; request 2 forgets to set a tenant'
SELECT 'request 2 (no tenant set) sees' AS step, count(*) FROM task;
\echo '--- SET LOCAL inside a transaction'
RESET app.tenant_id;
BEGIN; SET LOCAL app.tenant_id = '1'; SELECT 'request 1 inside its transaction sees' AS step, count(*) FROM task; COMMIT;
SELECT 'request 2 (no tenant set) sees' AS step, count(*) FROM task;
\echo '--- DISCARD ALL as the pool reset'
SET app.tenant_id = '1';
DISCARD ALL;
SET search_path = saas, public;   -- DISCARD ALL also resets search_path
SET ROLE saas_app;
SELECT 'after DISCARD ALL sees' AS step, count(*) FROM task;
```

### A.9 Migration demo (`10_migration.sql`)

```sql
-- Capstone 2 migration demo (run as superuser). Expand phase + batched, tenant-aware backfill.
SET search_path = saas, public;
SELECT relfilenode AS rf0, pg_relation_size('task') AS sz0 FROM pg_class WHERE oid = 'saas.task'::regclass \gset
\echo '--- 1. constant default: no rewrite'
ALTER TABLE task ADD COLUMN priority smallint NOT NULL DEFAULT 3;
SELECT (relfilenode = :rf0) AS same_relfilenode, (pg_relation_size('task') = :sz0) AS same_size FROM pg_class WHERE oid = 'saas.task'::regclass;
\echo '--- 2. nullable column to backfill'
ALTER TABLE task ADD COLUMN estimate_hours numeric(6,2);
\echo '--- 2b. HAZARD: the backfill run as the table owner, which is subject to FORCE ROW LEVEL SECURITY'
SET ROLE saas_owner;
UPDATE task SET estimate_hours = 1 WHERE estimate_hours IS NULL;
RESET ROLE;
SELECT count(*) AS still_null FROM task WHERE estimate_hours IS NULL;
\echo '--- 3. batched backfill: one tenant at a time, at most 10,000 rows per transaction'
CREATE TEMP TABLE backfill_log (tenant_id bigint, batch_rows int);
CREATE PROCEDURE pg_temp.backfill() LANGUAGE plpgsql AS $$
DECLARE t record; n int;
BEGIN
  FOR t IN SELECT id FROM saas.tenant ORDER BY id LOOP
    LOOP
      UPDATE saas.task SET estimate_hours = 1 + (id % 8)
      WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM saas.task WHERE tenant_id = t.id AND estimate_hours IS NULL ORDER BY id LIMIT 10000);
      GET DIAGNOSTICS n = ROW_COUNT;
      EXIT WHEN n = 0;
      INSERT INTO backfill_log VALUES (t.id, n);
      COMMIT;
    END LOOP;
  END LOOP;
END $$;
CALL pg_temp.backfill();
SELECT count(*) AS batches, sum(batch_rows) AS rows_updated, max(batch_rows) AS largest_batch, count(*) FILTER (WHERE tenant_id = 1) AS batches_tenant1 FROM backfill_log;
SELECT count(*) AS still_null_after FROM task WHERE estimate_hours IS NULL;
SELECT pg_size_pretty(sz0) AS size_before, pg_size_pretty(pg_relation_size('task')) AS size_after FROM (SELECT :sz0::bigint AS sz0) x;
SELECT dead_tuple_count, round(dead_tuple_percent::numeric, 1) AS dead_pct FROM pgstattuple('saas.task');
\echo '--- 4. constraint and index without long locks'
ALTER TABLE task ADD CONSTRAINT task_estimate_ck CHECK (estimate_hours IS NULL OR estimate_hours >= 0) NOT VALID;
ALTER TABLE task VALIDATE CONSTRAINT task_estimate_ck;
SELECT convalidated FROM pg_constraint WHERE conname = 'task_estimate_ck';
CREATE INDEX CONCURRENTLY task_due ON task (tenant_id, due);
SELECT indisvalid FROM pg_index WHERE indexrelid = 'saas.task_due'::regclass;
```

### A.10 Query workload (`09_queries.sql`) and isolation audit (`11_isolation_audit.sql`)

```sql
SET search_path = saas, public;
SET max_parallel_workers_per_gather = 0;
SELECT min(id) AS p2 FROM project WHERE tenant_id = 2 \gset
SELECT min(id) AS m2 FROM member WHERE tenant_id = 2 \gset
SELECT max(id) AS tid2 FROM task WHERE tenant_id = 2 \gset
SELECT max(id) AS tid250 FROM task WHERE tenant_id = 250 \gset
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\echo '=== A1 board of one project, no RLS, explicit tenant filter (superuser)'
:E SELECT status, count(*) FROM task WHERE tenant_id = 2 AND project_id = :p2 GROUP BY 1;
\echo '=== A2 the same query as saas_app with RLS (no tenant_id in the SQL)'
SET ROLE saas_app; SET app.tenant_id = '2';
:E SELECT status, count(*) FROM task WHERE project_id = :p2 GROUP BY 1;
RESET ROLE;
\echo '=== B1 task by id only, superuser, no tenant condition (id is the SECOND column of the primary key)'
:E SELECT * FROM task WHERE id = :tid2;
\echo '=== B2 task by id only as saas_app with RLS'
SET ROLE saas_app; SET app.tenant_id = '2';
:E SELECT * FROM task WHERE id = :tid2;
RESET ROLE;
\echo '=== C1 dashboard counts by status: big tenant 1 (120,000 tasks) with RLS'
SET ROLE saas_app; SET app.tenant_id = '1';
:E SELECT status, count(*) FROM task GROUP BY 1;
\echo '=== C2 dashboard counts by status: small tenant 250 (600 tasks) with RLS'
SET app.tenant_id = '250';
:E SELECT status, count(*) FROM task GROUP BY 1;
RESET ROLE;
\echo '=== D newest 20 tasks of tenant 250 (RLS)'
SET ROLE saas_app; SET app.tenant_id = '250';
:E SELECT id, title, created_at FROM task ORDER BY created_at DESC, id DESC LIMIT 20;
\echo '=== E my open tasks (assignee, by due date), tenant 2 (RLS)'
SET app.tenant_id = '2';
:E SELECT id, title, due FROM task WHERE assignee_id = :m2 AND status <> 'done' ORDER BY due LIMIT 20;
RESET ROLE;
\echo '=== F cross-tenant report as the BYPASSRLS analyst: top 5 tenants by open tasks'
SET ROLE saas_analyst;
:E SELECT tenant_id, count(*) FROM task WHERE status <> 'done' GROUP BY 1 ORDER BY 2 DESC LIMIT 5;
RESET ROLE;
\echo '=== G one prepared statement, generic plan, big vs small tenant (RLS)'
SELECT min(id) AS p1 FROM project WHERE tenant_id = 1 \gset
SET ROLE saas_app; SET plan_cache_mode = force_generic_plan;
PREPARE st(bigint) AS SELECT count(*) FROM task WHERE project_id = $1;
SET app.tenant_id = '1';
:E EXECUTE st(:p1);
SET app.tenant_id = '2';
:E EXECUTE st(:p2);
RESET plan_cache_mode; RESET ROLE;
```

```sql
-- Isolation audit from the catalog. Every result row is a finding; an empty result means the check passed.
\echo '--- 1. tables that carry tenant_id but have row level security disabled'
SELECT c.relname AS table_name, c.relrowsecurity AS rls_on, c.relforcerowsecurity AS forced,
       (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relnamespace = 'saas'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity
ORDER BY 1;
\echo '--- 2. tables with RLS enabled but no policy at all (default deny: usually a mistake or a dead table)'
SELECT c.relname FROM pg_class c
WHERE c.relnamespace = 'saas'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
  AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid) ORDER BY 1;
\echo '--- 3. foreign keys to a tenant-scoped table that do NOT include tenant_id on the child side'
SELECT con.conrelid::regclass AS child, con.conname, con.confrelid::regclass AS parent
FROM pg_constraint con
WHERE con.contype = 'f' AND con.connamespace = 'saas'::regnamespace
  AND EXISTS (SELECT 1 FROM pg_attribute pa WHERE pa.attrelid = con.confrelid AND pa.attname = 'tenant_id' AND NOT pa.attisdropped)
  AND NOT EXISTS (SELECT 1 FROM pg_attribute ca WHERE ca.attrelid = con.conrelid AND ca.attname = 'tenant_id'
                  AND ca.attnum = ANY (con.conkey))
ORDER BY 1, 2;
\echo '--- 4. tenant-scoped tables whose primary key does not start with tenant_id'
SELECT c.relname, pg_get_constraintdef(k.oid) AS pk
FROM pg_class c JOIN pg_constraint k ON k.conrelid = c.oid AND k.contype = 'p'
WHERE c.relnamespace = 'saas'::regnamespace AND c.relkind = 'r'
  AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
  AND (SELECT a2.attname FROM pg_attribute a2 WHERE a2.attrelid = c.oid AND a2.attnum = k.conkey[1]) <> 'tenant_id'
ORDER BY 1;
\echo '--- 5. non-owner roles holding table privileges on tables without RLS (they bypass tenant isolation)'
SELECT g.grantee, g.table_name, string_agg(g.privilege_type, ',') AS privileges
FROM information_schema.role_table_grants g
JOIN pg_class c ON c.relname = g.table_name AND c.relnamespace = 'saas'::regnamespace
WHERE g.table_schema = 'saas' AND NOT c.relrowsecurity AND g.grantee <> 'saas_owner'
  AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
GROUP BY 1, 2 ORDER BY 1, 2;
```

