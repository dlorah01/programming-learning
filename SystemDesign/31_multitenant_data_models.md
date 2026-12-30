---
layout: default
title: "Lesson 31 — Multi-tenant data models: a first look"
---
# Lesson 31 — Multi-tenant data models: a first look

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 30](30_schema_migrations_pooling.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lessons 29 and 30 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. Who bypasses PostgreSQL row-level security by default?
<details markdown="1"><summary>Answer</summary>Superusers, roles with BYPASSRLS and the table owner (unless forced) (Lesson 23).</details>

{:start="2"}
2. Why is `clinic_id` a natural shard key, and when does it fail?
<details markdown="1"><summary>Answer</summary>Most work stays within one clinic; it fails for cross-clinic queries and one very large clinic (Lesson 29).</details>

{:start="3"}
3. What does a migration have to satisfy during a rolling deploy?
<details markdown="1"><summary>Answer</summary>Both the old and the new code (Lesson 30).</details>

## Learning objectives

- Compare shared-table, schema-per-tenant and database-per-tenant designs.
- Name the isolation you actually get from each.
- Plan for noisy neighbors, per-tenant restore and tenant moves.

## 1. Context

A tenant is a customer whose data and experience must be separated from others. The clinic SaaS has 2,000. The model affects security, cost, operations and what you can sell.

## 2. Intuition

An apartment block with shared plumbing (shared tables), separate flats with one building manager (schemas), or separate houses (databases). More separation usually costs more to maintain.

## 3. The models

```mermaid
flowchart TB
  subgraph Pool["Shared tables"]
    T["appointments (tenant_id)"]
  end
  subgraph Bridge["Schema per tenant"]
    A["clinic_a.appointments"]
    B["clinic_b.appointments"]
  end
  subgraph Silo["Database or cluster per tenant"]
    D1[(clinic_a)]
    D2[(clinic_b)]
  end
```

| | Shared tables | Schema per tenant | Database per tenant |
|---|---|---|---|
| Separation | Logical: queries and policies | Namespaces and grants | Separate databases; hardware only if separate servers |
| Cost per tenant | Lowest | Low to medium | Highest |
| Migrations | Once | N times | N times, N connections |
| Noisy neighbor | Shared | Shared | Reduced if resources are separate |
| Restore one tenant | Hard | Moderate | Straightforward |
| Cross-tenant analytics | Easy | Awkward | Needs a pipeline |
| Typical fit | Many small tenants | Moderate count, some customization | Few large or regulated tenants |

Databases on the same server still share CPU, memory, disk and WAL. **Separate name does not mean separate capacity.** Compliance needs depend on the contract and law; verify them rather than assuming they require a given model.

## 4. Shared tables done properly

```sql
CREATE TABLE appointments (
  tenant_id uuid NOT NULL,
  id        uuid NOT NULL,
  patient_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, patient_id) REFERENCES patients (tenant_id, id)
);
CREATE INDEX ON appointments (tenant_id, starts_at);
```

This fragment assumes `patients` has primary key `(tenant_id, id)`. Then:

- `tenant_id` leads keys, foreign keys, unique constraints and most indexes.
- Tenant comes from verified identity; add row-level security (Lesson 23).
- Cache keys, search filters, file paths, queue messages and logs carry it too.
- Automated tests use at least two tenants.

## 5. Schema per tenant: the hidden cost

```bash
# Run as the postgres user: 1,000 tenants, 5 tables each, then one "add column" migration.
set -e
B=/usr/lib/postgresql/16/bin; D=$(mktemp -d)
$B/initdb -D $D/data -A trust >/dev/null
$B/pg_ctl -D $D/data -o "-p 5531 -k $D" -l $D/log -w start >/dev/null
q() { psql -h $D -p 5531 -d postgres -Atq -c "$1"; }
size() { q "SELECT pg_size_pretty(pg_database_size('postgres'))"; }
relations() { q "SELECT count(*) FROM pg_class"; }
echo "empty: $(size), $(relations) relations"
for i in $(seq 1 1000); do
  echo "CREATE SCHEMA t$i;"
  for t in clinics patients appointments invoices events; do
    echo "CREATE TABLE t$i.$t (id bigint PRIMARY KEY, data text);"
  done
done | psql -h $D -p 5531 -d postgres -q
echo "1000 schemas: $(size), $(relations) relations"
start=$(date +%s%N)
for i in $(seq 1 1000); do echo "ALTER TABLE t$i.appointments ADD COLUMN note text;"; done |
  psql -h $D -p 5531 -d postgres -q
echo "migration across 1000 schemas: $(( ($(date +%s%N)-start)/1000000 )) ms"
$B/pg_ctl -D $D/data stop >/dev/null; rm -rf $D
```

**Run** on PostgreSQL 16, empty tables. On macOS with the EDB installer, set `B=/Library/PostgreSQL/18/bin` and add it to `PATH`; PostgreSQL 18 gave nearly the same figures there.

| | Database size | Rows in `pg_class` |
|---|---|---|
| New database | 7.6 MB | 413 |
| 1,000 schemas × 5 tables | 123 MB | 20,413 |

One `ADD COLUMN` across all 1,000 took about 0.2 s with no data and no traffic. In production the same loop meets locks, large tables and partial failure: track the version of **every** tenant and make the run resumable. Catalog growth also affects backup tools, autovacuum and connection memory.

## 6. Hybrid and tiering

Keep most tenants pooled and move a few large or demanding ones to dedicated databases.

```mermaid
flowchart LR
  Req["Request with verified tenant"] --> Cat["Tenant catalog: placement, tier, schema version"]
  Cat --> Shared[(Shared database)]
  Cat --> Dedicated[(Dedicated database)]
```

Build the **tenant catalog** and routing early enough that moving a tenant is possible. One codebase must serve both; avoid per-tenant forks.

## 7. Noisy neighbors

One tenant's import slows everyone. Controls: per-tenant rate and concurrency limits, separate worker queues or fair scheduling, statement timeouts, page maximums, per-tenant metrics, and moving the tenant. Lesson 106 returns to this in depth.

## 8. Quantitative example

**Assumption:** 2,000 tenants; dedicated small database costs 30 USD/month; one shared highly available cluster costs 1,500 USD/month. These are **illustrative**, not quotes.

- Silo: 2,000 × 30 = **60,000 USD/month**, without high availability.
- Pool: **1,500 USD/month**, about 0.75 USD per tenant.
- Hybrid with 20 dedicated: 1,500 + 600 = **2,100 USD/month**, if the shared cluster stays the same size.

Also count operational time: a 1-minute-per-tenant manual task is 33 hours.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Pool | Cost and simplicity of fleet | Isolation depends on your code and policies |
| Silo | Smaller blast radius, restore, placement | Cost and fleet automation |
| Hybrid | Fit per customer | Two paths to test |

## 10. Failure scenarios

**A. Leak through a cache.** Key lacks tenant. *Fix:* include it, and test.

**B. Restore one clinic after a mistake.** Pooled data. *Fix:* restore to a side copy and extract that tenant's rows in dependency order; rehearse.

**C. Some tenants on an old schema.** Migration loop failed midway. *Fix:* tracked versions, resumable runner, compatible code.

**D. Background job processes the wrong tenant.** Context held in a global. *Fix:* pass tenant in the message and set it per transaction.

## 11. Production considerations

- Label metrics and traces with tenant, watching metric cardinality.
- Define onboarding, export and **deletion** per tenant, including backups and derived stores.
- Know your top tenants by load.
- Meter usage if you bill for it.

## 12. Common mistakes

1. Adding `tenant_id` later.
2. Globally unique constraints that should be per tenant, such as patient email.
3. Choosing database-per-tenant without fleet automation.
4. Believing schemas isolate performance.
5. Custom columns per customer as schema forks.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Choose a model for: a free tier with 50,000 users; a hospital group with residency demands; 100 mid-size firms.

**Level 2**
2. Add tenant keys and policies to your booking schema and write leak tests.
3. Write a script that exports and deletes exactly one tenant, then verify.

**Level 3**
4. One tenant causes 60% of load. Compare four responses.

**Level 4**
5. Write an ADR for tenancy with tiers, migration path, restore procedure and cost model.

## 14. System design questions

1. Design moving a tenant from pooled to dedicated with minimal downtime.
2. How would you support customer-specific fields without per-tenant schemas?

## 15. Interview preparation

**"How would you design multi-tenancy?"** Ask about tenant count, size skew, isolation demands, restore and budget, then pick and state the risks.

## 16. Key takeaways

- Tenancy is a security, cost and operations decision at once.
- Logical separation is only as good as every access path.
- Automate anything multiplied by tenant count.
- Keep the ability to move a tenant.

## References

- AWS Well-Architected SaaS Lens: https://docs.aws.amazon.com/wellarchitected/latest/saas-lens/saas-lens.html
- Microsoft, multitenant architecture guidance: https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview
- PostgreSQL, Schemas: https://www.postgresql.org/docs/current/ddl-schemas.html
- PostgreSQL, Row Security Policies: https://www.postgresql.org/docs/current/ddl-rowsecurity.html

**Source types:** model names are industry conventions. Measurements come from one sandbox with empty tables. Prices are invented for arithmetic. Recommendations are judgment.

**Next:** Lesson 32 — Cache hierarchy, browser, HTTP and CDN caching.
