---
layout: default
title: "Lesson 24 — Audit Columns, Soft Deletes, Temporal Data, Multi-Tenancy, Schema Evolution"
---

# Lesson 24 — Audit Columns, Soft Deletes, Temporal Data, Multi-Tenancy and Schema Evolution

**Module 9 — Database Design and Data Modeling** · Lesson 3 of 3 (module closes here)
**Prerequisites:** [Lesson 22](22_requirements_er_modeling.md), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints, partial unique indexes, exclusion, `NOT VALID`), [Lesson 07](07_temporal_types_time_zones.md) (timestamptz, ranges), [Lesson 08](08_uuid_json_array_enum_custom_types.md) (jsonb).
**Next:** Lesson 25 — Functional Dependencies and Normal Forms (see [roadmap](00_roadmap.md)).

**Scope:** five design concerns that cut across every table: **who changed what and when** (audit), **"deleted" rows that must stay** (soft delete), **data that changes meaning over time** (temporal modelling), **many customers in one database** (multi-tenancy), and **changing the schema while it is in use** (evolution). Triggers are used only as small, tested examples; trigger and function design is Lesson 29, row-level security is Lesson 48.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** all SQL results below were **produced by running the lab on PostgreSQL 16.15** in a throwaway schema dropped afterwards. "Rewrite" findings come from comparing `pg_class.relfilenode` before and after each `ALTER`. No timings or locking claims are made; check lock levels in the documentation for your version.

---

## 0. Retrieval warm-up

1. What does `now()` return inside a transaction that runs for ten seconds? (Lesson 07)
2. Why does a partial unique index `WHERE deleted_at IS NULL` let a deleted email be reused? (Lesson 23)
3. How does an exclusion constraint forbid overlapping ranges? (Lesson 23)
4. Predict: after `ALTER TABLE t ADD COLUMN c int DEFAULT 7` on a 100,000-row table, does PostgreSQL rewrite the table? (Answer in Section 5.2.)

## 1. Audit columns and audit logs

### 1.1 Level 1: audit columns on the row

| Column | Meaning | Maintained by |
|---|---|---|
| `created_at timestamptz NOT NULL DEFAULT now()` | when the row was inserted | default |
| `updated_at timestamptz NOT NULL DEFAULT now()` | last change | trigger (a default fires only on insert) |
| `created_by`, `updated_by` | actor | application or `current_user`/session setting |

Observed with a `BEFORE UPDATE` trigger that sets `NEW.updated_at := clock_timestamp()`, in one transaction:

```
INSERT ... ; pg_sleep(0.05); UPDATE ...;
created_at = updated_at          -> f
updated_at > created_at          -> t
created_at = now()               -> t   (now() is the transaction start time)
```

`now()` is the **transaction start time** (Lesson 07); inside one transaction every `now()` is identical. Use `clock_timestamp()` when you need the real instant. Choose deliberately: `now()` groups all changes of a transaction under one timestamp (often what auditors want), `clock_timestamp()` orders them.

Limits: audit **columns** keep only the last change and cannot say what changed. Updates that bypass the trigger path (`ALTER TABLE ... DISABLE TRIGGER`, `session_replication_role`) leave them stale: audit columns are a convenience, not a security control.

### 1.2 Level 2: an audit log table

```sql
CREATE TABLE doc_audit (
  audit_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name text, op text,
  at  timestamptz DEFAULT clock_timestamp(),
  who text DEFAULT current_user,
  old_row jsonb, new_row jsonb);

CREATE FUNCTION audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  INSERT INTO doc_audit (table_name, op, old_row, new_row)
  VALUES (TG_TABLE_NAME, TG_OP,
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL; END $$;
CREATE TRIGGER doc_aud AFTER INSERT OR UPDATE OR DELETE ON doc
  FOR EACH ROW EXECUTE FUNCTION audit();
```

Observed after `INSERT 'x'`, `UPDATE 'x' → 'y'`, `DELETE 'y'`:

| op | old title | new title |
|---|---|---|
| INSERT | | x |
| UPDATE | x | y |
| DELETE | y | |

Two further observations:
- A rolled-back insert left **0** audit rows: the audit insert is part of the same transaction and rolls back with it. That is usually right (the change never happened), but it means this log cannot record *attempts*.
- After `TRUNCATE doc`, the audit table still had its 3 rows and gained none: **row-level triggers do not fire for `TRUNCATE`** (a statement-level `TRUNCATE` trigger is needed).

Design questions to settle before building an audit log:

| Question | Notes |
|---|---|
| Whole row (`jsonb`) or changed columns only? | whole row is simple, large; diffs are compact, harder to query |
| Who is "who"? | `current_user` is the database role; with a connection pool it is the pool's role, so pass the application user explicitly (for example via a custom setting read in the trigger) |
| Is the log tamper-resistant? | the table owner or superuser can edit it; revoke `UPDATE`/`DELETE` from application roles, consider a separate schema/owner (Lessons 48–49) |
| Volume and retention | the log grows faster than the data; partition by time (Lesson 47) and set a retention policy |
| Performance | every audited write also writes a log row and runs trigger code; measure on your workload |

Extensions and logical decoding are alternatives for large systems; I do not cover them here.

## 2. Soft deletes

A soft delete marks a row as deleted instead of removing it: `deleted_at timestamptz` (NULL = live), sometimes `deleted_by`.

**Why:** undo, history, legal retention, references from rows that must stay (invoices).
**What it costs:** every query must remember the filter, uniqueness gets conditional, foreign keys do not know about it, and personal data may remain when the law requires erasure.

### 2.1 Observed behaviour

```sql
CREATE UNIQUE INDEX acct_email_live ON acct (lower(email)) WHERE deleted_at IS NULL;
CREATE VIEW acct_live AS SELECT * FROM acct WHERE deleted_at IS NULL;
INSERT INTO acct (email) VALUES ('a@x'), ('b@x');
UPDATE acct SET deleted_at = now() WHERE email = 'a@x';
INSERT INTO acct (email) VALUES ('A@x');   -- accepted: the old a@x is outside the index predicate
INSERT INTO acct (email) VALUES ('a@X');   -- ERROR: duplicate key value violates unique constraint "acct_email_live"
                                           --        Key (lower(email))=(a@x) already exists.
```

Counts: 2 rows through the view `acct_live` (`b@x` and the new `A@x`), 3 rows in the table.

| Issue | Observed |
|---|---|
| Child rows still point at the soft-deleted parent | an order referencing the deleted account **still joins** to it through the table (`owner_deleted = t`), and **disappears** from a join through `acct_live` (0 rows) |
| Hard `DELETE` of that parent | `ERROR: ... violates foreign key constraint "acct_order_acct_id_fkey"` (the foreign key still protects the row) |
| Partial index and the view filter | `WHERE lower(email) = 'b@x'` on the view used `Index Scan using acct_email_live`, because the view's predicate `deleted_at IS NULL` implies the index predicate |

### 2.2 Design rules

1. Use `deleted_at` (a timestamp), not a boolean: it records when.
2. **Conditional uniqueness** with a partial unique index (Lesson 23); rewrite every business-unique key the same way.
3. Give application code a **view** (or the discipline of a shared query layer) for live rows; direct table access is the exception, and forgetting the filter is the most common bug (Section 8).
4. Decide **what happens to children**: cascade the soft delete (a trigger or application logic) or keep them visible. Foreign keys do not do this for you.
5. Index for the filter: a partial index `WHERE deleted_at IS NULL` is smaller than a full one if most rows are deleted; if most rows are live it saves little (Lesson 31).
6. **Soft delete is not erasure.** If a person's data must be removed (privacy law), a flag is not enough; plan an anonymisation or purge job and test it.
7. Alternatives: move deleted rows to an archive table (`DELETE ... RETURNING` into it, in a CTE: Lesson 17), or keep only the audit log (Section 1.2).

## 3. Temporal data

Two independent time axes (the vocabulary is standard in temporal-database literature):

| Axis | Question | Example |
|---|---|---|
| **Valid time** (application time) | when was it true **in the real world**? | the price was 10 from January to March |
| **Transaction time** (system time) | when did **the database know** it? | we recorded that on 2026-02-03 |
| **Bitemporal** | both | "what did we believe on 15 February about the price in effect on 1 February?" |

PostgreSQL provides range types and exclusion constraints, and you build the model with them. This lesson does not cover newer built-in temporal syntax; check the release notes of your version before assuming it exists.

### 3.1 Valid-time with a range and an exclusion constraint

```sql
CREATE EXTENSION btree_gist;
CREATE TABLE price (
  product int NOT NULL,
  valid   tstzrange NOT NULL,
  amount  numeric(10,2) NOT NULL,
  EXCLUDE USING gist (product WITH =, valid WITH &&));
INSERT INTO price VALUES (1, '[2026-01-01,2026-03-01)', 10), (1, '[2026-03-01,)', 12);
INSERT INTO price VALUES (1, '[2026-02-15,2026-04-01)', 11);
-- ERROR:  conflicting key value violates exclusion constraint "price_product_valid_excl"
```

Use **half-open ranges** `[from, to)`: adjacent periods share a boundary without overlapping (observed: the two rows above were accepted). The unbounded `[2026-03-01,)` means "until further notice".

As-of queries use `@>` (contains):

| Query | Observed amount |
|---|---|
| `valid @> '2026-02-28 23:59:59+00'` | 10.00 |
| `valid @> '2026-03-01 00:00:00+00'` | 12.00 (the boundary belongs to the **next** period) |
| `valid @> '2026-12-01'` | 12.00 (open-ended) |

**Changing the current price:** close the open row and insert the new one in **one transaction** (the exclusion constraint forbids overlapping, so order matters: close first):

```sql
BEGIN;
UPDATE price SET valid = tstzrange(lower(valid), '2026-06-01') WHERE product = 1 AND upper_inf(valid);
INSERT INTO price VALUES (1, '[2026-06-01,)', 15);
COMMIT;
```

Result: three rows 2026-01-01 → 2026-03-01 (10), 2026-03-01 → 2026-06-01 (12), 2026-06-01 → open (15).

**What the exclusion constraint does not give you:** it forbids **overlaps**, not **gaps**. If "a product always has a price" is a rule, check for gaps with a window query (comparing each `lower(valid)` with the previous `upper(valid)`, Lesson 19; the lab output showed no gaps) or enforce it in a controlled write path. Also, a foreign key from a child to a valid-time row cannot point at "the row valid at that time" declaratively; reference the stable entity (`product`) and resolve the period in queries.

### 3.2 Transaction-time (history) tables

To keep **what the database used to say**, write superseded versions to a history table (a trigger like Section 1.2's, storing the old row plus `sys_from`/`sys_to`), then query the union. I created the structure (`CREATE TABLE price_hist (LIKE price, sys_from ..., sys_to ...)`) but did not build and test a full versioning trigger here; Exercise S1 asks you to. Keep these facts in mind: `now()` is transaction start, so versions written in one transaction share a timestamp; and concurrent writers need the isolation/locking techniques of Lessons 40–43 to avoid two "current" versions.

### 3.3 Choosing a pattern

| Need | Pattern |
|---|---|
| Last change only | audit columns |
| Who did what | audit log |
| Value that varies over real time (price, address, tariff) | valid-time ranges with `EXCLUDE` |
| Prove what we knew | transaction-time history (append-only) |
| Both | bitemporal (two ranges); expect complex queries and constraints |
| Fact at a moment (invoice line price) | **snapshot** the value on the row (Lesson 22), no temporal table needed |

## 4. Multi-tenancy

A **tenant** is a customer organisation whose data must be isolated from others in the same application.

| Model | Isolation | Cost / operations |
|---|---|---|
| **Database per tenant** | strongest (separate catalogs, backups, connections) | many databases to migrate, monitor and connect to |
| **Schema per tenant** | good (separate namespaces, shared database) | schema count grows; migrations repeat per schema; catalog size grows |
| **Shared tables with `tenant_id`** | logical only, enforced by constraints, queries and RLS | one migration, best density; a missing filter is a data leak |

Most SaaS systems start with shared tables. The design question is how to make **cross-tenant mistakes structurally impossible**.

### 4.1 Tenant id in every key (observed)

```sql
CREATE TABLE cust (tenant_id int NOT NULL REFERENCES tenant, id int NOT NULL, name text NOT NULL,
                   PRIMARY KEY (tenant_id, id));
CREATE TABLE ord (tenant_id int NOT NULL, id int NOT NULL, cust_id int NOT NULL,
                  PRIMARY KEY (tenant_id, id),
                  FOREIGN KEY (tenant_id, cust_id) REFERENCES cust (tenant_id, id));
INSERT INTO cust VALUES (1,1,'c1'), (2,1,'c1b');
INSERT INTO ord VALUES (1,1,1);   -- ok
INSERT INTO ord VALUES (1,2,2);   -- ERROR: ... "ord_tenant_id_cust_id_fkey"  Key (tenant_id, cust_id)=(1, 2) is not present in table "cust".
INSERT INTO ord VALUES (2,1,1);   -- ok: tenant 2 has its own customer 1
```

This is the same-parent trick of Lesson 22 applied to tenants: an order of tenant 1 **cannot** reference a customer of tenant 2. Contrast the single-column design (`cust2.id` primary key, `ord2.cust_id REFERENCES cust2(id)`), where the lab accepted an order with `tenant_id = 2` pointing to a customer of tenant 1.

Consequences: ids are unique **per tenant** (so `id` alone is never a global identifier), every join must include `tenant_id`, and `tenant_id` should lead the indexes that serve tenant queries (Lesson 31). Foreign keys must be `NOT NULL` composite or use `MATCH FULL` (Lesson 23).

### 4.2 Enforcing the filter

| Layer | Idea | Weakness |
|---|---|---|
| Application | always add `WHERE tenant_id = $1` | one forgotten filter leaks |
| Views or functions that take the tenant | central place for the filter | callers can bypass |
| **Row-level security (RLS)** **[PG 9.5+]** | the database adds the predicate per role/setting | needs careful role design and testing; owner/superuser roles bypass it by default (Lesson 48) |

I do not demonstrate RLS here; Lesson 48 does, with tests.

### 4.3 Other multi-tenant concerns

- **Noisy neighbours:** one tenant's heavy queries slow all (shared tables) or consume connections (database per tenant).
- **Data distribution:** a few huge tenants skew statistics (Lessons 35–36); partitioning by tenant is an option (Lesson 47).
- **Per-tenant customisation:** extra attributes tempt EAV/`jsonb` (Lesson 22 Section 9); keep typed columns for core data.
- **Tenant deletion and export:** design them early; with composite foreign keys and a `tenant` parent you can delete by tenant, with `ON DELETE CASCADE` only if that is truly intended (Lesson 23).
- **Migrations:** shared tables migrate once; schema-per-tenant migrations must be scripted and be resumable.

## 5. Schema evolution

A live schema changes: new columns, new types, new constraints. Two questions for every change: **does it rewrite the table**, and **can old and new application versions run at the same time**?

### 5.1 Which `ALTER`s rewrite the table? (observed on 16.15)

I compared `pg_class.relfilenode` before and after each statement on a 100,000-row table (a new file number means the heap was rewritten):

| Statement | Rewrite? |
|---|---|
| `ADD COLUMN c3 int` (nullable, no default) | **no** (same file) |
| `ADD COLUMN c1 int DEFAULT 7` (constant) | **no**; all 100,000 rows read back `7` |
| `ADD COLUMN c2 double precision DEFAULT random()` (volatile) | **yes** (new file); values differ per row |
| `ADD CONSTRAINT ... CHECK (...) NOT VALID` | no |
| `UPDATE ev SET c3 = 0` (all rows) | no new file, but it creates a new row version for every row (dead rows to clean up: Lessons 43 and 45) |
| `VALIDATE CONSTRAINT` + `SET NOT NULL` | no |
| `ALTER COLUMN id TYPE bigint` (int → bigint) | **yes** |
| `ALTER COLUMN c1 TYPE bigint` | **yes** |
| `ALTER COLUMN c3 TYPE varchar(10) USING c3::text` (int → varchar) | **yes** |
| `varchar(10)` → `varchar(20)` (widening) | **no** |

Constant-default `ADD COLUMN` without a rewrite is **[PG 11+]** (documented behaviour; the observation above confirms it on 16.15). A rewrite holds a strong lock and needs space for a second copy of the table; consult the `ALTER TABLE` documentation for the lock each form takes. **Do not assume** an operation is cheap because the syntax looks small: test on a copy of production-sized data.

### 5.2 Adding `NOT NULL` safely

In steps, as observed:

```sql
ALTER TABLE ev ADD COLUMN c3 int;                                         -- no rewrite
-- application starts writing c3
ALTER TABLE ev ADD CONSTRAINT c3_nn CHECK (c3 IS NOT NULL) NOT VALID;     -- new rows only
UPDATE ev SET c3 = 0;                                                      -- backfill (in batches on big tables)
ALTER TABLE ev VALIDATE CONSTRAINT c3_nn;
ALTER TABLE ev ALTER COLUMN c3 SET NOT NULL;
ALTER TABLE ev DROP CONSTRAINT c3_nn;
```

The final `\d` showed `c3 ... not null`. The documentation describes that a validated `CHECK (col IS NOT NULL)` lets `SET NOT NULL` skip the full-table scan; I did not measure this.

### 5.3 Other operations

- **Indexes:** `CREATE INDEX CONCURRENTLY` builds without blocking writes in the way a plain `CREATE INDEX` does, but **cannot run inside a transaction block** (observed: `ERROR: CREATE INDEX CONCURRENTLY cannot run inside a transaction block`). A failed concurrent build can leave an invalid index to drop (Lesson 31).
- **Dropping a column** is metadata-only: observed `attisdropped = t` for the dropped attribute (`........pg.dropped.2........`); the space is reclaimed gradually as rows are rewritten. Dropping is irreversible and breaks old application versions.
- **Renaming** is instant but breaks every query using the old name. A compatibility **view** can bridge: observed `CREATE VIEW ev_v AS SELECT id, c3_new AS c3 FROM ev` kept `SELECT c3 FROM ev_v` working after the rename.
- **Foreign keys:** `ADD FOREIGN KEY ... NOT VALID` then `VALIDATE CONSTRAINT` (Lesson 23); remember to index the referencing columns.
- **Enums and domains:** altering them affects every user; prefer lookup tables for lists that change (Lesson 08).

### 5.4 The expand / contract pattern

For changes that old and new code must survive together:

1. **Expand:** add the new column/table/index (nullable or constant default); keep the old structure.
2. **Dual write / backfill:** the application writes both; backfill old rows in small batches.
3. **Switch reads** to the new structure; verify with reconciliation queries.
4. **Contract:** stop writing the old structure; add constraints (`NOT NULL`, `UNIQUE`) via the staged forms above; finally drop the old structure in a later deployment.

Every step must be **reversible or at least safe to stop halfway**. Keep migrations in version control, numbered, applied by a tool (Lesson 52), and rehearsed on a copy.

### 5.5 Batching a backfill

An all-row `UPDATE` is one transaction, one set of locks, one burst of dead tuples (the `UPDATE ev SET c3 = 0` above created 100,000 new row versions). On large tables backfill by key ranges in small committed batches (each `UPDATE ... WHERE id BETWEEN ... AND ...`), from a script that can resume, and watch replication lag and vacuum (Lessons 43 and 45).

## 6. Hands-on

**6.1** Create the `doc` table, the touch trigger and the audit trigger; reproduce the three-row audit table; then `TRUNCATE` and check.
**6.2** Create `acct`, the partial unique index and view; delete, re-register and attempt a case-variant duplicate.
**6.3** Create `price`, load the three rows, run the three as-of queries, then change the price in one transaction.
**6.4** Write the gap-detection query for `price` and test it by deleting the middle row.
**6.5** Build the shared-table tenant design with composite FKs and try the three inserts of 4.1; build the single-column variant and show the leak.
**6.6** Run the relfilenode experiment of 5.1 on your own table, adding one more statement of your choice.
**6.7** Run the staged `NOT NULL` migration of 5.2 on a copy of a Meridian table.
**6.8** Try `CREATE INDEX CONCURRENTLY` inside `BEGIN ... ROLLBACK` and then outside.

## 7. Incorrect examples

```sql
-- 1. updated_at with only a DEFAULT
updated_at timestamptz DEFAULT now()                 -- set on insert only; never changes on update

-- 2. Soft delete with a global unique
email text UNIQUE                                    -- a deleted row blocks re-registration

-- 3. Forgetting the filter
SELECT count(*) FROM acct;                           -- counts deleted rows too

-- 4. Boolean soft delete
is_deleted boolean                                   -- loses when, by whom

-- 5. Overlap allowed in a valid-time table
PRIMARY KEY (product, valid_from)                    -- two overlapping periods with different starts are accepted

-- 6. Closed-closed ranges
'[2026-01-01, 2026-03-01]' and '[2026-03-01, ...]'   -- overlap on 03-01; use half-open [from, to)

-- 7. Single-column FK in a shared-table tenant design
cust_id int REFERENCES cust2 (id)                    -- cross-tenant reference accepted (observed)

-- 8. Volatile default on a big table
ALTER TABLE big ADD COLUMN x double precision DEFAULT random();   -- rewrites the table (observed)

-- 9. Online index inside a migration transaction
BEGIN; CREATE INDEX CONCURRENTLY ...;                -- ERROR: cannot run inside a transaction block

-- 10. Assuming row triggers audit TRUNCATE
CREATE TRIGGER ... AFTER DELETE ... FOR EACH ROW     -- TRUNCATE fires none (observed: audit table unchanged)
```

## 8. Common misconceptions

- "Soft delete is just a flag." It changes uniqueness, foreign keys, every query, indexes and privacy obligations.
- "`updated_at DEFAULT now()` tracks updates." It tracks inserts only.
- "`now()` is the current time." It is the transaction start time.
- "An exclusion constraint prevents gaps." It prevents overlaps only.
- "An audit log is tamper-proof." It is as strong as the privileges around it.
- "Row-level triggers see everything." Not `TRUNCATE`, and not changes made with triggers disabled.
- "`ADD COLUMN` with a default always rewrites." Not for constant defaults since PG 11; it does for volatile ones (observed).
- "Schema-per-tenant isolates data." It separates namespaces; privileges and `search_path` still decide who sees what.
- "A type change is metadata-only." `int → bigint` rewrote the table (observed); widening a `varchar` did not.

## 9. Performance and security implications

1. **Triggers add work to every write:** audit logging adds a second write per audited change; measure it and partition the log (Lesson 47).
2. **Soft-deleted rows stay in tables and indexes:** scans and index sizes grow; partial indexes and archiving keep hot data small.
3. **Valid-time tables multiply rows:** one logical entity has many physical rows; `GiST` exclusion indexes cost more than btree on writes.
4. **Rewriting `ALTER`s need space and strong locks;** test on production-sized data, schedule, and prefer expand/contract.
5. **Backfills create dead tuples:** batch them and watch vacuum (Lessons 43 and 45).
6. **Privacy:** audit logs and soft-deleted rows retain personal data; include them in retention and erasure policies, and restrict who can read them (Lessons 48–49).
7. **Tenant isolation is a security property:** composite keys prevent structural leaks, RLS enforces row visibility, but both need tests that attempt a cross-tenant read and write.
8. **Do not trust `current_user` behind a pool;** pass the application identity explicitly and validate it.

## 10. Connections

- Lesson 07 (`now()`, ranges) · Lesson 17 (`DELETE ... RETURNING` into an archive) · Lesson 19 (gap detection with `lag`) · Lessons 22–23 (snapshots, same-parent composite keys, partial/expression unique indexes, exclusion, `NOT VALID`) · Lesson 29 (functions and triggers) · Lesson 31 (partial indexes, concurrent builds) · Lessons 43 and 45 (dead tuples, vacuum) · Lessons 40–43 (concurrent writers to versioned rows) · Lessons 48–49 (RLS, privileges, injection) · Lesson 47 (partitioning logs and tenants) · Lesson 52 (migrations).

## 11. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Which timestamp does `created_at DEFAULT now()` store for a row inserted in a transaction that began 10 seconds earlier?
- B2. Give two advantages of `deleted_at timestamptz` over `is_deleted boolean`.
- B3. Name the three multi-tenancy models and one weakness of each.

**Predict the output**
- P1. `INSERT INTO price VALUES (1,'[2026-03-01,2026-03-15)', 99);` into the table of 3.1 (before the June change). Does it succeed? Which constraint decides?
- P2. `valid @> '2026-03-01 00:00:00+00'::timestamptz` with rows `[01-01,03-01)` and `[03-01,)`: which amount?
- P3. After `TRUNCATE doc`, how many audit rows exist if the log trigger is `AFTER INSERT OR UPDATE OR DELETE ... FOR EACH ROW`?

**Query correction**
- Q1. A soft-delete table has `email text UNIQUE`. A user deletes the account and tries to re-register with the same email. Describe the failure and fix the schema.
- Q2. `UPDATE price SET valid = '[2026-06-01,)' WHERE product = 1 AND upper_inf(valid); INSERT INTO price VALUES (1,'[2026-06-01,)',15);` fails. Why, and what is the correct two-statement order?
- Q3. A migration runs `BEGIN; CREATE INDEX CONCURRENTLY ...; COMMIT;`. What happens and how do you fix the runner?

**Intermediate (lab)**
- I1. Add `created_at`, `updated_at` and the touch trigger to a copy of `employees`; update a row and show the timestamps.
- I2. Build the audit trigger on a copy of `orders`; update the status of one order and display old/new status from the log with `jsonb` operators.
- I3. Design a `salary_history` valid-time table for employees (exclusion constraint) and answer "what was employee 1's salary on a given date?".
- I4. Using the relfilenode technique, determine whether `ALTER TABLE orders_copy ADD COLUMN note text DEFAULT 'n/a'` and `ALTER COLUMN total TYPE numeric(12,2)` rewrite.

**Schema/design**
- S1. Complete 3.2: create `price_hist` and a trigger that, on `UPDATE`/`DELETE` of `price`, stores the old row with `sys_from`/`sys_to`. Test two updates and write the "as we knew it on date D" query. List the races that remain with concurrent writers.
- S2. Convert Lesson 22's `fulfil` schema to multi-tenant (shared tables). Show every primary and foreign key that changes.

**Performance diagnosis**
- D1. A table of 500 million rows needs `ADD COLUMN status text NOT NULL DEFAULT 'new'`. Explain what you expect from the constant default, what you would verify first on a copy, and how you would add a later `CHECK` constraint without a long block.

**Advanced**
- A1. Explain why `tenant_id` must be part of every foreign key in a shared-table design, and what breaks if only the parent table's primary key includes it.
- A2. Design an expand/contract migration to split `customers.name` into `first_name` and `last_name` with old and new application versions running simultaneously. Write each step as SQL or a sentence, and the reconciliation query.

**Expert**
- E1. A bitemporal `price` table has `valid` and `recorded` ranges. Write the exclusion constraint that forbids two rows for the same product that overlap in **both** ranges, and the as-of query for "valid on V, as known on R". State what you could not enforce.

**Debugging challenge.** Find at least six problems:

```sql
CREATE TABLE subscription (
  id          serial PRIMARY KEY,
  tenant_id   int,
  user_id     int REFERENCES app_user (id),
  plan        text,
  starts_on   date,
  ends_on     date,
  is_deleted  boolean DEFAULT false,
  updated_at  timestamp DEFAULT now(),
  UNIQUE (user_id, plan)
);
```

## 12. Interview preparation

**Q1. "How do you track changes to rows?"** Audit columns for last change; an audit log (trigger-based, `jsonb` old/new) for history; transaction-time tables when you must reconstruct what was known; privileges and retention for the log. *Evaluates:* breadth and honesty about limits.
**Q2. "Soft delete: trade-offs?"** Undo/history vs filters in every query, conditional uniqueness (partial unique index), foreign keys unaware, privacy not satisfied. *Evaluates:* practical judgment.
**Q3. "Valid time vs transaction time?"** Real-world validity vs database knowledge; bitemporal has both. *Evaluates:* temporal concepts.
**Q4. "How do you prevent overlapping periods?"** Range column + exclusion constraint with `btree_gist`; half-open ranges; gaps need separate checks. *Evaluates:* PostgreSQL features.
**Q5. "Design multi-tenancy."** Compare database/schema/shared; tenant id in all keys, composite FKs, RLS, noisy neighbours, per-tenant ops. *Evaluates:* system design.
**Q6. "Which `ALTER TABLE`s are dangerous on a big table?"** Rewrites (volatile defaults, many type changes), full validations, index builds; check locks in docs and test on a copy. *Evaluates:* operations.
**Q7. "Explain expand/contract."** Add new, dual-write, backfill, switch, remove old, in separate deployments. *Evaluates:* migration strategy.
**Q8. "Why can't `CREATE INDEX CONCURRENTLY` be in a transaction?"** It runs as multiple transactions internally (documented), so it must be issued outside a transaction block. *Evaluates:* knowing the rule.

## 13. Practical challenge

Add **soft delete, audit and tenant safety** to a customer/order model:

1. Tables `tenant`, `cust (tenant_id, id, email, deleted_at)`, `ord (tenant_id, id, cust_id, total)`; an order may only reference a customer of the same tenant.
2. Email is unique per tenant among live customers, case-insensitively.
3. A view `cust_live` for live customers.
4. An audit log fed by a trigger on `cust` (insert/update/delete) that records old and new rows as `jsonb`.
5. Test: cross-tenant order → error; same email in two tenants → ok; soft-delete then re-create the same email → ok; duplicate live email in the same tenant (different case) → error; audit rows for each operation.
6. A migration plan to add `cust.phone text NOT NULL` to a 50-million-row table with old and new application versions live.

<details markdown="1">
<summary>Solution outline (try it first)</summary>

I ran each building block in Sections 1–5; the combined script is yours to write and test.

- (1) `cust` PK `(tenant_id, id)`; `ord` FK `(tenant_id, cust_id) REFERENCES cust (tenant_id, id)`, both `NOT NULL`.
- (2) `CREATE UNIQUE INDEX cust_email_live ON cust (tenant_id, lower(email)) WHERE deleted_at IS NULL;`
- (3) `CREATE VIEW cust_live AS SELECT * FROM cust WHERE deleted_at IS NULL;`
- (4) The `audit()` function of 1.2 attached `AFTER INSERT OR UPDATE OR DELETE ... FOR EACH ROW`. Note the soft delete is an `UPDATE` in the log, not a `DELETE`.
- (5) Expect: FK error for the cross-tenant order; two inserts succeed; after `UPDATE ... SET deleted_at = now()` the re-create succeeds; the case-variant duplicate fails with `Key (tenant_id, lower(email))=...`; the log shows INSERT, UPDATE (soft delete) and INSERT rows.
- (6) Expand: `ADD COLUMN phone text` (nullable, no rewrite). Deploy code that writes phone. Backfill in batches by `(tenant_id, id)` ranges. Add `CHECK (phone IS NOT NULL) NOT VALID`; `VALIDATE CONSTRAINT`; `SET NOT NULL`; drop the check. Verify no rewrite on a copy with `relfilenode`, and check lock levels in the `ALTER TABLE` documentation before scheduling.

</details>

## 14. Key takeaways

- **Audit columns** record the last change (`updated_at` needs a trigger); an **audit log** records what changed (observed: rolled-back changes leave no log rows; `TRUNCATE` fires no row triggers). `now()` is transaction start; `clock_timestamp()` is the real instant.
- **Soft delete** needs `deleted_at`, partial unique indexes, a view for live rows, and a decision about children; it is **not** erasure.
- **Temporal modelling:** valid time vs transaction time; use `tstzrange` + `EXCLUDE` with half-open ranges (adjacent periods accepted, overlap rejected); gaps need a separate check.
- **Multi-tenancy:** put `tenant_id` in every key and composite foreign key so cross-tenant references are structurally impossible (observed leak with a single-column FK); add RLS (Lesson 48) and tests.
- **Schema evolution:** constant-default `ADD COLUMN` and nullable `ADD COLUMN` did not rewrite; volatile defaults and `int → bigint`/`int → varchar` did; `varchar` widening did not (all observed on 16.15). Use `NOT VALID` + `VALIDATE`, `CREATE INDEX CONCURRENTLY` (outside transactions), batched backfills and **expand/contract**.

## 15. References

- PostgreSQL documentation, Triggers: <https://www.postgresql.org/docs/current/triggers.html>
- Trigger functions in PL/pgSQL (`TG_OP`, `OLD`, `NEW`): <https://www.postgresql.org/docs/current/plpgsql-trigger.html>
- Date/time functions (`now()`, `clock_timestamp()`): <https://www.postgresql.org/docs/current/functions-datetime.html>
- Range types and exclusion constraints: <https://www.postgresql.org/docs/current/rangetypes.html>, <https://www.postgresql.org/docs/current/ddl-constraints.html>
- `btree_gist`: <https://www.postgresql.org/docs/current/btree-gist.html>
- Row security policies: <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>
- `ALTER TABLE` (rewrite behaviour, `NOT VALID`, locks): <https://www.postgresql.org/docs/current/sql-altertable.html>
- `CREATE INDEX` (`CONCURRENTLY`): <https://www.postgresql.org/docs/current/sql-createindex.html>
- System catalogs `pg_class` and `pg_attribute`: <https://www.postgresql.org/docs/current/catalog-pg-class.html>
