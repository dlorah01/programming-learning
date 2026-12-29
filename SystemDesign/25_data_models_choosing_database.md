---
layout: default
title: "Lesson 25 — Data models, normalization and choosing a database"
---
# Lesson 25 — Data models, normalization and choosing a database

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 24](24_review_2_modular_design.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lessons 2 and 3 · **Study time:** 5 hours

---

## 0. Retrieval warm-up

1. What makes a quality requirement testable?
<details markdown="1"><summary>Answer</summary>A measurable response under a stated stimulus and environment (Lesson 2).</details>

{:start="2"}
2. 200,000 events a day is roughly how many per second on average?
<details markdown="1"><summary>Answer</summary>200,000 / 86,400 ≈ 2.3. Peaks matter more than the average (Lesson 3).</details>

{:start="3"}
3. Why is a shared table strong coupling?
<details markdown="1"><summary>Answer</summary>Every user of it depends on its structure and rules (Lesson 16).</details>

## Learning objectives

- Derive a data model from facts, rules and access patterns.
- Recognize redundancy anomalies and normalize them away.
- Denormalize deliberately, with a stated way to keep copies correct.
- Choose a storage family from requirements, not popularity.

## 1. Context

Code is rewritten often; data survives for years and is expensive to move. A weak model leaks into every layer above it.

## 2. Intuition

Write each fact in **one place**, like a single source of truth in a frontend store. When you cache a derived value, you take on the job of keeping it correct.

## 3. Two inputs to a model

1. **Facts and rules:** what is true and what must never happen.
2. **Access patterns:** what is read and written, how often, how fresh, how much.

| Access pattern (clinic SaaS) | Kind | Freshness |
|---|---|---|
| A doctor's day | Frequent read by clinic, doctor, date | Current |
| Book a slot | Write that must not double-book | Strict |
| A patient's history | Occasional read | Current |
| Revenue by month | Large scan | Hours old is acceptable |

```mermaid
erDiagram
  CLINIC ||--o{ PATIENT : has
  CLINIC ||--o{ APPOINTMENT : owns
  PATIENT ||--o{ APPOINTMENT : books
```

## 4. Normalization

### 4.1 The problem

```sql
CREATE TABLE bookings_flat (
  appointment_id int PRIMARY KEY,
  clinic_id int, clinic_name text, clinic_phone text,
  patient_name text, starts_at timestamptz);
INSERT INTO bookings_flat VALUES
  (1, 42, 'Norte', '111', 'Ana',  '2027-01-04 09:00Z'),
  (2, 42, 'Norte', '111', 'Luis', '2027-01-04 10:00Z');
UPDATE bookings_flat SET clinic_phone = '222' WHERE appointment_id = 1;  -- one row forgotten
SELECT clinic_id, count(DISTINCT clinic_phone) AS phones FROM bookings_flat GROUP BY clinic_id;
```

**Run:** clinic 42 now has **2** phone numbers. This is an **update anomaly**. The same design also has insert anomalies (no clinic without an appointment) and delete anomalies (deleting the last appointment loses the clinic).

### 4.2 The normal forms you will use

| Form | Informal rule | Violation |
|---|---|---|
| 1NF | One value per column position, no repeating groups | `phone1, phone2, phone3` |
| 2NF | Non-key columns depend on the whole key | In `(order_id, product_id)`, storing product name |
| 3NF | Non-key columns depend on the key, not on each other | `clinic_phone` depends on `clinic_id` |
| BCNF | Every determinant is a candidate key | Rarer overlapping-key cases |

A historical value is **not** redundancy. `price_cents` on an appointment is the price agreed then; the clinic's current price is a different fact.

### 4.3 A normalized schema with rules in the database

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE clinics (
  id int PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL);
CREATE TABLE patients (
  clinic_id int NOT NULL REFERENCES clinics,
  id bigint NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (clinic_id, id));
CREATE TABLE appointments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinic_id int NOT NULL,
  patient_id bigint NOT NULL,
  doctor_id int NOT NULL,
  during tstzrange NOT NULL,
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled','attended')),
  price_cents int NOT NULL CHECK (price_cents >= 0),   -- price agreed at booking time
  extra jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (clinic_id, patient_id) REFERENCES patients (clinic_id, id),
  EXCLUDE USING gist (clinic_id WITH =, doctor_id WITH =, during WITH &&) WHERE (status <> 'cancelled'));
```

**Verified** on PostgreSQL 16: an overlapping booking for the same doctor was rejected by the exclusion constraint, and an appointment using another clinic's patient was rejected by the composite foreign key.

Rules in the database hold for every writer, including scripts and future services. Rules that need external calls or complex workflows stay in the domain layer. `doctor_id` has no foreign key here only to keep the example short.

### 4.4 Denormalization

Copy or precompute when a measured read is too slow or a boundary requires it. For every copy, write down: the source of truth, how it is updated (same transaction, event, scheduled rebuild), acceptable staleness, and how to detect and repair drift.

### 4.5 JSONB

Good for optional, varying attributes and stored external payloads. Poor for values you join on, constrain or update often. You lose most type and foreign key guarantees. A practical rule: core fields in columns, the long tail in `jsonb`.

## 5. Database families

| Family | Shaped for | Typical cost | Example products |
|---|---|---|---|
| Relational | Integrity, joins, ad hoc queries, transactions | Scaling writes beyond one node takes work | PostgreSQL, MySQL |
| Document | Aggregates read and written whole | Cross-document rules and joins | MongoDB |
| Key-value | Lookup by key, very fast | Little querying | Redis, DynamoDB |
| Wide column | High write volume with known queries | Model designed per query | Cassandra |
| Graph | Many-hop relationships | Another system and skill set | Neo4j |
| Search engine | Text relevance and facets | Usually a derived copy | OpenSearch, Elasticsearch |
| Columnar analytics | Aggregates over many rows | Poor at single-row updates | ClickHouse, BigQuery |
| Time series | Time-ordered measurements | Narrow purpose | TimescaleDB |
| Object storage | Large files | Not a query engine | S3 |

Categories overlap: several products support transactions, documents or search to some degree. Check the specific product and version.

## 6. How to choose

1. List access patterns and invariants.
2. Estimate size and rates over two or three years.
3. State consistency and freshness needs per operation.
4. Consider operations: backups, upgrades, team skill, cost.
5. Prefer **one general database** until a requirement clearly fails there.
6. Test the doubtful pattern with realistic volume.

```mermaid
flowchart TB
  S["System of record: PostgreSQL"] -->|changes| Se["Search index"]
  S -->|changes| A["Analytics store"]
  S -->|invalidate| C["Cache"]
```

Extra stores are **derived copies**: each needs a pipeline, lag monitoring, rebuild procedure and deletion handling.

## 7. Quantitative example

**Measured** with the schema above, one million appointments with empty `extra` (PostgreSQL 16): about **101 bytes** of table and **129 bytes** of indexes per row.

**Assumption:** 200,000 appointments per day.

- 200,000 × 365 = **73 million rows/year**.
- 73M × 230 bytes ≈ **16.8 GB/year**.

This excludes other tables, WAL, dead row versions, replicas and backups. It suggests that size alone does not force a distributed database here. Index bytes exceeding table bytes is a reminder that every index costs space and write work.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Normalized | One place to change, integrity | Joins |
| Denormalized | Cheaper reads | Drift and write complexity |
| `jsonb` | Flexibility | Weaker guarantees |
| Specialized store | Fits one workload | Operations and sync |
| Database constraints | Always enforced | Harder to evolve some rules |

## 9. Failure scenarios

**A. Reports disagree.** Two copies, no owner. *Fix:* name the source and reconcile.

**B. Deleted patient still appears in search.** Deletion not propagated. *Fix:* treat deletes as changes and verify.

**C. Money is off by cents.** Floating point. *Fix:* integer minor units or `numeric`, with currency.

**D. Appointments shift by an hour.** Local time without zone. *Fix:* store instants as `timestamptz`; keep the clinic's zone name for future local appointments.

**E. Document grows without limit.** Unbounded array inside one record. *Fix:* separate records.

## 10. Production considerations

- Classify personal data and set retention before collecting it.
- Test restores, not only backups.
- Give each table an owning module.
- Monitor table and index growth.

## 11. Common mistakes

1. Choosing the database before the access patterns.
2. "NoSQL scales" as a full argument.
3. No constraints because "the application checks".
4. Storing lists as comma-separated text.
5. Adding a second store without a rebuild plan.

## 12. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. Normalize `orders(id, customer_email, customer_name, items_csv, total)`. Say which anomaly each change removes.

**Level 2**
2. Run the schema. Add a `doctors` table with the correct composite foreign key and try to break it.
3. Load one million rows and measure "a doctor's day" with and without a suitable index.

**Level 3**
4. Clinic dashboards are slow. Compare an index, a summary table and an analytics store, with staleness and cost for each.

**Level 4**
5. Write an ADR choosing storage for appointments, attachments, search and reporting. State the evidence that would change your decision.

## 13. System design questions

1. Model a chat system: which access patterns decide the store?
2. A team wants to move appointments to a document database. What would you ask?

## 14. Interview preparation

**"SQL or NoSQL?"** Replace the question with access patterns, invariants, scale and operations.

**"When would you denormalize?"** After measuring, with a source of truth and a repair path.

## 15. Key takeaways

- One fact, one owner.
- Model rules and access patterns together.
- Constraints protect against every writer.
- Every copy has a maintenance cost.
- Estimate before you distribute.

## References

- E. F. Codd, "A Relational Model of Data for Large Shared Data Banks" (1970): https://doi.org/10.1145/362384.362685
- PostgreSQL, Constraints: https://www.postgresql.org/docs/current/ddl-constraints.html
- PostgreSQL, JSON Types: https://www.postgresql.org/docs/current/datatype-json.html
- PostgreSQL, Range Types: https://www.postgresql.org/docs/current/rangetypes.html
- Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly).
- AWS, DynamoDB design best practices: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/best-practices.html

**Source types:** normal forms are theory; database families are conventions with vendor-specific limits. Row sizes come from one sandbox and one schema. The daily volume is an assumption. Recommendations are judgment.

**Next:** Lesson 26 — Storage engines, indexes and query performance.
