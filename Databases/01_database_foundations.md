---
layout: default
title: "Lesson 01 — Database Foundations and the Relational Model"
---

# Lesson 01 — Database Foundations and the Relational Model

**Module 1 — Database Foundations and Relational Theory** · Lesson 1 of 3 in this module
**Prerequisites:** none beyond general programming experience.
**Next:** Lesson 02 — Relational Algebra, Relational Calculus and Set Theory (see [roadmap](00_roadmap.md)).

**Scope of this lesson:** what a database and a DBMS are, why they exist, the history that produced the relational model, the formal model (relations, tuples, attributes, domains), keys, foreign keys and referential integrity, schemas, logical versus physical models, and declarative versus imperative thinking. It also builds the practical environment and the first version of the sample database.

Deferred to later lessons: relational algebra/calculus and set theory (Lesson 02), NULL and three-valued logic (Lesson 03), full ER modeling (Module 9), normalization (Module 10).

---

## 1. Intuition: the problem databases solve

Suppose you store orders in a JSON file per customer. It works until:

1. **Two processes write at once.** Both read `balance = 100`, both write back `balance = 100 - 30`. One update is lost.
2. **The process crashes mid-write.** The file is half-written. Nothing tells you which half.
3. **You need "all orders over $500 from last March across all customers."** You open every file and write a loop. Next week the question changes and you write another loop.
4. **Someone deletes a customer.** Their orders still reference them. Nothing prevents it, nothing detects it.
5. **The file grows to 40 GB.** You can no longer read it all into memory, and every query is a full scan.
6. **You rename a field.** Every program that reads the file breaks.

A **database management system (DBMS)** is software that takes responsibility for these concerns so that application code does not re-implement them badly. A **database** is the organized, persistent collection of data that a DBMS manages.

The mental shift: **the data outlives and is shared among programs, so correctness rules must live with the data, not inside each program.**

## 2. What a DBMS actually provides

| Concern | What the DBMS does | Mechanism (preview) |
|---|---|---|
| Persistence | Data survives restarts and crashes | Write-ahead log, checkpoints (Module 16) |
| Atomicity / durability | A group of changes happens entirely or not at all | Transactions, WAL (Module 14) |
| Concurrency | Many clients read and write safely | MVCC, locks (Module 15) |
| Integrity | Invalid states are rejected | Constraints (this lesson, Module 11) |
| Query | Ask for *what* you want in a high-level language | SQL, planner, executor (Module 13) |
| Efficient access | Avoid scanning everything | Indexes, statistics (Modules 12–13) |
| Security | Control who can see and change what | Roles, privileges, RLS (Module 17) |
| Independence | Applications survive storage changes | Logical/physical separation (below) |

### Data independence

Codd's central architectural goal, and the reason SQL applications survive an index being added or a table being moved to different storage:

- **Physical data independence:** you can change how data is stored (indexes, file layout, partitioning) without changing queries.
- **Logical data independence:** you can change the logical schema in limited ways (add a column, introduce a view) without breaking existing applications.

This is the ancestor of the modern idea of a stable interface over a changing implementation. A view is to a table what an interface is to a class. Independence is never perfect: query *performance* does depend on physical design, which is why this course keeps returning to internals.

The classic **ANSI-SPARC three-level architecture** names the layers: *external* (per-application views), *conceptual* (the logical schema of the whole database), and *internal* (physical storage). Keep the names. They map directly onto "view / table / heap and index files".

## 3. Evolution of database systems

The relevant history is a history of **what the programmer had to specify**.

| Era | Model | How you got data | Consequence |
|---|---|---|---|
| 1960s | Hierarchical (e.g., IBM IMS), network (CODASYL) | **Navigate** pointers record by record: "get first child, get next sibling" | Programs encode the physical structure. Changing storage breaks programs |
| 1970 | Relational model (Codd) | **Describe** the result you want in terms of logical relations | Optimizer, not programmer, picks the access path |
| mid-1970s onward | Prototypes: IBM System R (which produced SQL, originally "SEQUEL") and Berkeley Ingres | Proved relational could be efficient | Commercial RDBMSs follow |
| 1986–87 | SQL standardized (ANSI, then ISO) | Portable-ish query language | Dialects diverge anyway (Module 21) |
| 1986 → 1996 | Berkeley POSTGRES → PostgreSQL | Extensible, object-relational features | Types, operators, index types are extensible |
| 2000s | "NoSQL": key-value, document, wide-column, graph | Scale-out, flexible schema, specific access patterns | Many trade away general queries or strong consistency |
| 2010s+ | NewSQL / distributed SQL; relational systems gain JSON, etc. | Convergence | The categories blur |

The key transition is **navigational → declarative**. Codd's 1970 paper, *A Relational Model of Data for Large Shared Data Banks* (Communications of the ACM 13(6)), argued that users should be shielded from internal representation and should query via a mathematical model. Relational systems won not because tables are nicer than trees, but because declarative access plus data independence lets the system optimize.

## 4. Relational versus non-relational: a fair comparison

"Non-relational" is not one thing. Compare by **what the model optimizes for**:

| Family | Unit of data | Strength | Typical cost |
|---|---|---|---|
| Relational | Relation (table) of typed tuples | Arbitrary queries and joins, constraints, transactions across rows/tables | Schema upfront; horizontal write scaling needs effort |
| Key-value | Opaque value by key | Very fast point access, simple scaling | No queries beyond the key; integrity is yours |
| Document | Nested JSON-like document | Aggregates read/written together; flexible shape | Cross-document integrity and joins are weaker or manual |
| Wide-column | Rows with sparse column families | Write-heavy, partitioned access by designed key | Query patterns must be designed upfront |
| Graph | Nodes and edges | Deep relationship traversal | Not optimized for bulk set aggregation |

Two precise points:

- **"Schemaless" means the schema moved into application code**, where it is unenforced and implicit. Reading data written under an older shape is still your problem. PostgreSQL's `jsonb` (Module 3) lets you mix both deliberately.
- **Relational does not mean "doesn't scale."** It means the model is general-purpose. Whether a relational engine fits depends on workload (Module 19 revisits this honestly). Do not choose a store by slogan.

## 5. The relational model, formally

Everything in SQL is an imperfect implementation of these definitions. Knowing the perfect version lets you predict where SQL deviates.

**Domain.** A set of atomic values of one kind (the integers, the set of valid email strings, the set `{'draft','paid','shipped'}`). In SQL, a *data type* approximates a domain; a `CHECK` constraint or enum narrows it.

**Attribute.** A named role played by a domain within a relation: `salary : Money`. Two attributes can share a domain with different roles (`manager_id` and `employee_id` are both employee identifiers).

**Relation schema.** A set of attributes with domains: `Employee(id: Int, name: Text, salary: Money, ...)`.

**Tuple.** A set of attribute-name/value pairs, one value for each attribute of the schema. A tuple is conceptually **unordered by attribute**; values are addressed by name, not position.

**Relation.** A schema plus a **finite set of tuples** conforming to it. Because it is a *set*:

1. **No duplicate tuples.**
2. **No tuple ordering.** "The first row" is meaningless.
3. (Codd's *first normal form* requirement) **Each value is atomic** with respect to the model. Lesson on normalization (Module 10) sharpens this.

**Degree** = number of attributes. **Cardinality** = number of tuples. (Beware: "cardinality" also means something different in join estimation and in modeling relationships. Context decides.)

### Where SQL deviates (memorize this table)

| Relational model | SQL / PostgreSQL |
|---|---|
| Relation is a **set** | Table is a **bag (multiset)** unless a key/unique constraint prevents duplicates |
| Tuples unordered | Rows unordered **unless `ORDER BY`**; results are otherwise in unspecified order |
| Attributes unordered, accessed by name | Columns have ordinal positions (`INSERT` without a column list, `SELECT *`, `ORDER BY 1`) |
| No missing values in the pure model | `NULL` exists, with three-valued logic (Lesson 03) |
| Relation values are first-class | Tables are named storage; query results are not directly reusable without `WITH`/views |

Consequence: **a query result is itself a relation (or a bag).** This closure property, "operations take relations and return relations," is why SQL composes (subqueries, CTEs, views).

### Programming analogy

```ts
// Domain      ~ a type
type Money = number;  // (imperfectly)

// Relation schema ~ a record type
interface Employee { id: number; name: string; departmentId: number | null; salary: Money }

// Relation ~ Set<Employee>, with a uniqueness rule defined by keys
// A table in SQL ~ Employee[] (a bag: order and duplicates are possible)
// Key ~ the function that decides when two elements are "the same entity"
// Constraint ~ an invariant that the data structure enforces on every mutation
```

The difference that matters in practice: in application code an invariant is enforced only on code paths that remember to enforce it. In a database it is enforced on **every** path, including the script someone runs at 2 a.m.

## 6. Keys

Let `R` be a relation schema.

- **Superkey:** a set of attributes whose values uniquely identify each tuple.
- **Candidate key:** a *minimal* superkey (remove any attribute and uniqueness is lost).
- **Primary key:** the candidate key chosen as the main identifier. The model treats all candidate keys as equals; "primary" is a design choice. SQL allows exactly one `PRIMARY KEY` per table, which is `UNIQUE` plus `NOT NULL`, plus other candidate keys declared `UNIQUE`.
- **Composite key:** a key with more than one attribute, e.g. `(employee_id, project_id)`.
- **Prime attribute:** an attribute that belongs to some candidate key (used in Module 10).

Keys are properties of the **data's meaning**, not of what happens to be unique in today's rows. "No two employees currently share a name" is a coincidence; "no two employees share an email" is a rule you decide and enforce.

### Natural versus surrogate keys

| | Natural key | Surrogate key |
|---|---|---|
| Definition | Derived from real-world data (email, ISBN, country code) | Meaningless generated value (identity integer, UUID) |
| For | Self-describing, no extra column, enforces a real rule | Stable if the real-world value changes, compact for joins, uniform pattern |
| Against | Real-world values change, collide, or turn out not to be unique (names, emails, SSNs) | Does not by itself prevent duplicate real-world entities, so you still need a unique constraint on the natural key |

Professional default: **surrogate primary key + `UNIQUE` constraint on the natural candidate key.** That is what `employees` does with `id` and `email`. The surrogate is for references; the unique constraint is for meaning. Counter-case: stable, standardized, small natural keys (e.g. ISO 4217 currency code) are legitimate primary keys. Integer identity versus UUID is a storage/index/locality trade-off covered in Modules 3 and 9.

## 7. Foreign keys and referential integrity

A **foreign key** is an attribute (or set) in one relation whose values must match a candidate key value in another (or the same) relation.

**Referential integrity:** every non-null foreign key value refers to an existing tuple. There are no dangling references.

Why enforce this in the database rather than the application? A check-then-insert in application code has a race:

```
App A: SELECT department exists?  -> yes
App B: DELETE department
App A: INSERT employee(department_id = that department)   -> orphan
```

Only the DBMS, which sees all writers and serializes the check with the write, can close this window. Application-level validation remains useful for friendly errors; it is not a substitute (Module 20).

PostgreSQL specifics:

- The referenced columns must be covered by a `PRIMARY KEY` or `UNIQUE` constraint, otherwise `ERROR: there is no unique constraint matching given keys for referenced table`.
- **Declaring a foreign key does not create an index on the referencing column.** Primary/unique constraints create indexes on their own columns; FK columns are on you. This matters for joins and for `DELETE`/`UPDATE` on the parent (the engine must find child rows). This is one of the most common real performance mistakes, and we will measure it in Module 12.
- Default matching is `MATCH SIMPLE`: for a multi-column FK, if **any** referencing column is `NULL`, the constraint is not checked for that row.
- A nullable FK models an *optional* relationship (an employee with no department). `NOT NULL` models a mandatory one.
- Referential actions (`ON DELETE CASCADE | SET NULL | RESTRICT | NO ACTION ...`) change what happens to children; the default is `NO ACTION`. Full treatment in Module 9.

### Relationship cardinality via keys (preview)

| Relationship | Implementation |
|---|---|
| One-to-many (department → employees) | FK on the "many" side |
| Many-to-many (employees ↔ projects) | **Junction table** with FKs to both; its PK is usually the composite of the two FKs |
| One-to-one | FK that is also `UNIQUE` (or shared primary key) |
| Optional vs mandatory | Nullability of the FK |

## 8. Schemas and models: three meanings, three levels

The word **schema** is overloaded. Disambiguate every time:

1. **Relation schema / database schema (theory):** the structure definition: attributes, types, constraints.
2. **PostgreSQL schema:** a *namespace* inside a database that holds tables, functions and so on (`public` by default). Covered in Module 11.
3. In casual speech, "the schema" means the set of `CREATE` statements.

Modeling happens at three levels (Module 9 covers each in depth):

| Level | Concern | Example artifact |
|---|---|---|
| Conceptual | Business entities and relationships, no technology | ER sketch: Employee works-in Department |
| Logical | Relations, attributes, keys, constraints, DBMS-neutral | Relational schema |
| Physical | Types, indexes, partitions, storage parameters | `CREATE TABLE ... ; CREATE INDEX ...` |

Physical layer glimpse: PostgreSQL stores table rows in a **heap** of fixed-size **pages** (8 kB by default). A row version's physical address is its **`ctid`** `(page, offset)`. You will observe this below. It is an implementation detail you must never rely on in application logic, but it is the first window into why `UPDATE` in PostgreSQL does not modify a row in place (MVCC, Module 15).

## 9. Declarative versus imperative

**Imperative:** you specify *how*, the steps and their order.
**Declarative:** you specify *what* the result must satisfy; the system chooses how.

```ts
// Imperative: you choose the algorithm (nested loops) and the data layout
const result = [];
for (const e of employees) {
  if (e.salary > 100000) {
    const d = departments.find(d => d.id === e.departmentId); // O(n) lookup per employee
    result.push({ name: e.name, dept: d?.name });
  }
}
```

```sql
-- Declarative: you describe the result; the planner chooses scan, join algorithm and order
SELECT e.name, d.name AS dept
FROM employees e
LEFT JOIN departments d ON d.id = e.department_id
WHERE e.salary > 100000;
```

What declarative buys you: the engine can switch from nested loop to hash join as data grows, use an index when one appears, and reorder joins, **without you changing the query**. What it costs you: you cannot directly control execution, so you must learn to *read* what the planner chose (`EXPLAIN`, Module 13) and to give it good information (statistics, indexes, constraints).

Nuance: SQL is declarative about *retrieval* but has imperative corners (procedural extensions, `FOR UPDATE`, ordering of side effects). And "declarative" does not mean "all equivalent formulations perform the same." Logically equivalent queries can produce very different plans. Keep both facts in mind.

## 10. Environment setup (reproducible)

Target engine: **PostgreSQL 17 or later** (version-sensitive features will be labeled). Verify what you are running with `SELECT version();`.

**Why the outputs say 16.15.** From Lesson 09 on, most outputs come from real runs on PostgreSQL **16.15**, and each lesson says so. The SQL is the same on newer versions; a few results are not. These are the differences that matter in this course:

| Topic | On 16 (the outputs) | On newer versions | Lesson |
|---|---|---|---|
| `EXPLAIN` text | `InitPlan 1 (returns $0)`, `Filter: (x > $0)`, `rows=5` | 17+: `InitPlan 1`, `(InitPlan 1).col1`. 18+: `ANALYZE` includes `BUFFERS` by default and prints `rows=5.00` | 35 |
| B-tree skip scan | none | 18+: can use an index without its first column when that column has few distinct values | 31 |
| Generated columns | `STORED` only | 18+: `VIRTUAL` exists and is the **default** | 28 |
| `RETURNING` | new values; not in `MERGE` | 17+: `MERGE ... RETURNING`. 18+: `old.col`, `new.col` | 60 |
| Transaction time limit | none | 17+: `transaction_timeout` | 39 |
| `NOT NULL` without a scan | validated `CHECK` first | 18+: `ADD CONSTRAINT ... NOT NULL col NOT VALID`, then `VALIDATE` | 52 |
| Page checksums | off unless requested | 18+: `initdb` turns them on by default | 44, 52 |
| Statistics after an upgrade | lost | 18+: `pg_upgrade` keeps them, except extended statistics | 52 |
| Checkpoint counters | `pg_stat_bgwriter` | 17+: `pg_stat_checkpointer` | 44 |

PostgreSQL 19 (November 2026) adds, among others, `IGNORE NULLS` for `lag`/`lead` and the `*_value` functions, and `NOT IN` planned as an anti join when no NULLs are possible (Lessons 14, 21). Those two come from its release notes and were not run here.

Create a working directory with this `docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:17
    container_name: sqlcourse-db
    environment:
      POSTGRES_USER: course
      POSTGRES_PASSWORD: course
      POSTGRES_DB: meridian
    ports:
      - "127.0.0.1:5432:5432"   # reachable from this machine only
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

If you use the `postgres:18` image or newer, mount the volume at `/var/lib/postgresql` instead: the data directory moved into a per-version subfolder.

Start it, wait a few seconds, and open `psql` inside the container:

```bash
docker compose up -d
docker compose exec db psql -U course -d meridian
```

Useful `psql` meta-commands (these are `psql` client commands, not SQL): `\d table` (describe), `\dt` (list tables), `\timing` (show timings), `\x` (expanded output), `\i file.sql` (run a script), `\q` (quit). To run a script from your host: `docker compose exec -T db psql -U course -d meridian < script.sql`.

Security note: the password above is for a local learning container bound to your machine. Never reuse such credentials or expose port 5432 publicly. Module 17 treats this properly.

Optional GUI: pgAdmin or any client. Introduced in a later lesson; `psql` is enough for now and teaches you the tool you will have on every server.

## 11. The sample database: "Meridian"

A single company, **Meridian**, grows throughout the course. Planned evolution: HR (this lesson) → customers/orders/products (Modules 5–9) → payments (Module 14) → SaaS subscriptions and events (Modules 19, 22). Each addition is delivered as a re-runnable script, and later lessons state which version of the schema they expect.

**Version 1 (HR core).** Save as `01_meridian_hr.sql` and run it. It is re-runnable: it drops and recreates its own tables.

```sql
DROP TABLE IF EXISTS assignments, projects, employees, departments CASCADE;

CREATE TABLE departments (
  id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE employees (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text          NOT NULL,
  email         text          NOT NULL UNIQUE,
  department_id integer       REFERENCES departments (id),
  manager_id    integer       REFERENCES employees (id),
  salary        numeric(10,2) NOT NULL CHECK (salary > 0),
  hired_on      date          NOT NULL
);

CREATE TABLE projects (
  id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE assignments (
  employee_id integer NOT NULL REFERENCES employees (id),
  project_id  integer NOT NULL REFERENCES projects (id),
  role        text    NOT NULL,
  PRIMARY KEY (employee_id, project_id)
);

INSERT INTO departments (name) VALUES
  ('Engineering'), ('Sales'), ('Finance'), ('Legal');

INSERT INTO employees (name, email, department_id, manager_id, salary, hired_on) VALUES
  ('Ada Lovelace', 'ada@meridian.example',    1, NULL, 150000.00, '2019-03-01'),
  ('Alan Turing',  'alan@meridian.example',   1, 1,    130000.00, '2020-06-15'),
  ('Grace Hopper', 'grace@meridian.example',  1, 1,    140000.00, '2021-01-10'),
  ('Don Draper',   'don@meridian.example',    2, NULL, 110000.00, '2018-09-01'),
  ('Peggy Olson',  'peggy@meridian.example',  2, 4,     90000.00, '2022-02-20'),
  ('Jordan Lee',   'jordan@meridian.example', NULL, NULL, 70000.00, '2023-05-05');

INSERT INTO projects (name) VALUES ('Atlas'), ('Beacon');

INSERT INTO assignments (employee_id, project_id, role) VALUES
  (1, 1, 'lead'), (2, 1, 'dev'), (3, 1, 'dev'), (3, 2, 'lead'), (5, 2, 'analyst');
```

Design notes worth reading, not skipping:

- `GENERATED ALWAYS AS IDENTITY` is the SQL-standard way to declare auto-generated keys (PostgreSQL 10+). It rejects explicit values unless you use `OVERRIDING SYSTEM VALUE`, which prevents the classic bug of manually inserted ids colliding with the sequence later. That is why the inserts omit `id`.
- `employees.manager_id` is a **self-referencing** foreign key (a recursive relationship), nullable because top-level people have no manager. The multi-row insert works even though Alan references Ada in the same statement because FK checks run at the end of the statement.
- `Jordan Lee` has no department and `Legal` has no employees, on purpose: they exercise optionality, `NULL`, and later join behavior.

## 12. Hands-on: observe the theory

Run each, compare to the expected output, and answer the "why" before reading on.

**12.1 The table is a bag; order is not guaranteed**

```sql
SELECT department_id FROM employees WHERE department_id IS NOT NULL ORDER BY department_id;
```
```
 department_id
---------------
             1
             1
             1
             2
             2
```
Duplicates appear: this is a bag. Contrast with `SELECT DISTINCT department_id ...`, which returns `1` and `2`. Without `ORDER BY`, the first query's order would be unspecified, even if it looks stable today.

**12.2 Keys reject duplicates**

```sql
INSERT INTO assignments (employee_id, project_id, role) VALUES (1, 1, 'dev');
```
```
ERROR:  duplicate key value violates unique constraint "assignments_pkey"
DETAIL:  Key (employee_id, project_id)=(1, 1) already exists.
```
Ada may hold one role per project. If the business allowed multiple roles per project, the key would have to include `role`: key design is requirements design.

**12.3 Referential integrity on insert (child without parent)**

```sql
INSERT INTO employees (name, email, department_id, salary, hired_on)
VALUES ('Ghost', 'ghost@meridian.example', 99, 1000, '2024-01-01');
```
```
ERROR:  insert or update on table "employees" violates foreign key constraint "employees_department_id_fkey"
DETAIL:  Key (department_id)=(99) is not present in table "departments".
```

**12.4 Referential integrity on delete (parent with children)**

```sql
DELETE FROM departments WHERE id = 1;
```
```
ERROR:  update or delete on table "departments" violates foreign key constraint "employees_department_id_fkey" on table "employees"
DETAIL:  Key (id)=(1) is still referenced from table "employees".
```
```sql
DELETE FROM departments WHERE name = 'Legal';   -- no employees reference it
```
```
DELETE 1
```
Re-run the script afterwards to restore `Legal`.

**12.5 Surrogate keys are not gap-free.** After the failed insert in 12.3, run `INSERT INTO employees (name, email, salary, hired_on) VALUES ('Real', 'real@meridian.example', 1000, '2024-01-01') RETURNING id;`. You should typically see an `id` greater than 7: identity values come from a sequence that is **not rolled back** with failed statements. Never assume contiguous ids.

**12.6 A peek at physical storage.** On a freshly created database right after the script:

```sql
SELECT ctid, id FROM employees ORDER BY id;
```
You will typically see `(0,1)` through `(0,6)`: page 0, line pointers 1–6. Now:

```sql
UPDATE employees SET salary = salary WHERE id = 1;
SELECT ctid, id FROM employees ORDER BY id;
```
Ada's `ctid` typically becomes `(0,7)`: the "update" wrote a **new row version** instead of overwriting. The exact values depend on prior activity in your database; the concept is what to verify. This is a first look at MVCC (Module 15).

**12.7 Inspect what you declared**

```sql
\d employees
```
Check the "Indexes" and "Foreign-key constraints" sections. You should find indexes for the primary key and the unique `email`, and **no index on `department_id` or `manager_id`.**

## 13. Incorrect examples

```sql
-- 1. FK to a column with no uniqueness guarantee
CREATE TABLE t_bad (code text);
CREATE TABLE c_bad (code text REFERENCES t_bad (code));
-- ERROR: there is no unique constraint matching given keys for referenced table "t_bad"
-- Why: a reference must identify exactly one parent tuple.

-- 2. Treating a PK as "just an index"
CREATE TABLE emp_bad (id integer PRIMARY KEY, name text);
INSERT INTO emp_bad VALUES (NULL, 'x');
-- ERROR: null value in column "id" of relation "emp_bad" violates not-null constraint
-- Why: PK = UNIQUE + NOT NULL. A key containing NULL identifies nothing.

-- 3. Using name as a key
CREATE TABLE person_bad (name text PRIMARY KEY);
-- Accepted by the engine, wrong for the domain: two different people named "Alex Kim"
-- cannot coexist. The DBMS enforces what you declare, not what is true.
```

## 14. Common misconceptions

1. **"A table is a relation."** Close, not equal: tables are bags with order-observable results, NULLs and ordinal columns (Section 5).
2. **"The primary key is the only unique thing."** Every candidate key matters; declare each with `UNIQUE`.
3. **"Foreign keys make joins fast / create indexes."** They create neither. They enforce integrity.
4. **"Relational databases can't store flexible data."** `jsonb` exists; the real question is whether the data's *structure* is part of what you need to query and constrain.
5. **"Row order in a table is insertion order."** Not guaranteed, and updates and vacuum change physical placement.
6. **"Surrogate keys remove the need to think about natural keys."** The natural key still needs a unique constraint or you will store duplicate customers.
7. **"Declarative means the database always finds the best plan."** It finds a plan it estimates to be cheap from statistics, and estimates can be wrong (Module 13).

## 15. Performance and security implications

- **Performance:** PK and `UNIQUE` create B-tree indexes automatically (it is how uniqueness is enforced efficiently). FK enforcement costs a lookup in the parent on child writes, and a lookup in the child on parent delete/update, which is a full scan of the child if the FK column is unindexed. Key width affects every index and every FK column that references it.
- **Security:** Constraints are a trust boundary. They hold even if an API validation is bypassed, and they limit the blast radius of a bug or injected statement (though they are not a defense against SQL injection itself, Module 17). The learning container credentials above are intentionally trivial and local only.

## 16. Connections

- Lesson 02 formalizes the operations on relations (selection, projection, join, union...) and shows that SQL clauses are those operators.
- Lesson 03 explains `NULL`, which this lesson showed as an optional FK and which breaks the two-valued logic assumed by the pure model.
- Module 9 turns "pick keys and FKs" into a design process; Module 10 explains *why* these key choices prevent anomalies.
- Module 12 will measure the unindexed FK consequence you identified in 12.7.

---

## 17. Exercises

Attempt these before asking for review. Submit answers (or ask for hints). Nothing here is marked complete until you do it.

**Beginner**
- B1. List three differences between a mathematical relation and a SQL table.
- B2. For `employees`, list every candidate key and justify why `name` is not one.
- B3. Which of the four tables has a composite key, and why can't it have a single-column surrogate-free key?

**Predict the output** (write your prediction first, then run)
- P1. `SELECT count(*), count(department_id), count(DISTINCT department_id) FROM employees;`
- P2. `SELECT e.name FROM employees e JOIN assignments a ON a.employee_id = e.id WHERE a.project_id = 2 ORDER BY e.id;`
- P3. `SELECT name FROM employees WHERE department_id = NULL;` Predict, then explain (Lesson 03 will formalize it).

**Intermediate**
- I1. Without running it, predict whether `DELETE FROM employees WHERE id = 1;` succeeds. Identify *two* separate constraints that matter.
- I2. Explain why the self-referencing multi-row `INSERT` into `employees` works, and under what condition it would fail.
- I3. Explain what `MATCH SIMPLE` implies for a hypothetical FK `(a, b)` when `a = 5` and `b IS NULL`.

**Schema design**
- S1. A library has books (with several physical copies), members and loans. Identify entities, relationships, candidate keys, primary keys, and every FK. State assumptions about whether a member can borrow the same copy twice over time. Is `loan` a junction table, and what is its key?

**Performance diagnosis**
- D1. `\d employees` shows no index on `department_id`. Describe, step by step, the work PostgreSQL must do for `DELETE FROM departments WHERE id = 4;` and why that cost grows with the size of `employees`. (You will verify with `EXPLAIN` in Module 13.)

**Advanced**
- A1. Design an experiment using two `psql` sessions that demonstrates why check-then-insert in application code can produce an orphan, and why the FK prevents it. Describe the statements and their interleaving.

**Expert**
- E1. Argue both sides for using ISO 3166 country codes as a natural primary key. Include what happens when a code changes or is reassigned, how many tables would carry it as an FK, and a mitigation.

**Debugging challenge.** This schema is meant to model "each employee has exactly one badge, and each badge belongs to one employee." Find at least three problems.

```sql
CREATE TABLE badges (
  badge_no   text,
  employee   text,
  issued_on  date
);
```
Hints: keys, references, types, nullability.

## 18. Interview preparation

**Q1. "Why use a primary key at all? Can't I just have a unique index?"**
Model answer: a primary key is a declared identity: unique and non-null, and the default target of foreign keys. Technically PostgreSQL enforces uniqueness through a unique index, but the PK adds the `NOT NULL` guarantee, signals the entity's identity to tools and ORMs, and gives other tables a clear reference target. *Interviewer evaluates:* do you distinguish semantics from implementation?

**Q2. "What is referential integrity and why not enforce it in the application?"**
Answer: every non-null FK must match an existing parent. Application checks race with concurrent writers and are bypassed by other clients, scripts, and migrations; only the database can serialize the check with the write. Keep app validation for UX. *Evaluates:* concurrency awareness, systems thinking.

**Q3. "Surrogate versus natural keys?"**
Answer: use a stable surrogate for references and joins; keep a `UNIQUE` constraint on the natural candidate key so business duplicates are rejected. Natural primary keys are fine when truly stable, standardized and small. *Evaluates:* trade-off reasoning rather than a dogma.

**Q4. "Is a SQL table a set?"**
Answer: no, it is a bag. Duplicates are allowed unless a key prevents them, and `DISTINCT` or set operators change that. Result order is undefined without `ORDER BY`. *Evaluates:* whether you know the theory-practice gap.

**Q5. "Does creating a foreign key create an index in PostgreSQL?"**
Answer: no. It's a common cause of slow parent deletes and joins; index the referencing column when queries or deletes need it. *Evaluates:* real PostgreSQL experience.

## 19. Practical challenge

Extend Meridian with **skills**: each employee can have many skills, each skill has a name, and an employee has a proficiency from 1 to 5 in each skill they hold.

Requirements:
1. Create the tables with correct keys, FKs, `NOT NULL`, and a `CHECK` on proficiency.
2. An employee must not be recorded twice for the same skill.
3. A skill name must be unique regardless of letter case. (Hint: think about what a plain `UNIQUE` on `text` does with `'SQL'` and `'sql'`; you will meet the proper tool, an expression index, in Module 12, so for now document the limitation and pick a defensible stopgap.)
4. Insert skills for at least two employees.
5. Demonstrate three rejected statements: duplicate pairing, proficiency 6, and a nonexistent employee.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
CREATE TABLE skills (
  id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE employee_skills (
  employee_id integer  NOT NULL REFERENCES employees (id),
  skill_id    integer  NOT NULL REFERENCES skills (id),
  proficiency smallint NOT NULL CHECK (proficiency BETWEEN 1 AND 5),
  PRIMARY KEY (employee_id, skill_id)
);

INSERT INTO skills (name) VALUES ('SQL'), ('TypeScript');
INSERT INTO employee_skills VALUES (1, 1, 5), (2, 1, 4), (2, 2, 3);

INSERT INTO employee_skills VALUES (1, 1, 2);   -- duplicate PK
INSERT INTO employee_skills VALUES (3, 2, 6);   -- CHECK violation
INSERT INTO employee_skills VALUES (99, 2, 3);  -- FK violation
```

Design reasoning: this is a many-to-many between employees and skills, so it needs a junction table whose composite PK expresses requirement 2. `proficiency` is an attribute *of the relationship*, so it lives in the junction table, not in `employees` or `skills`. `smallint` plus `CHECK` approximates a domain of 1..5.

Requirement 3: a plain `UNIQUE (name)` treats `'SQL'` and `'sql'` as different values (default collations compare case-sensitively). Stopgaps: normalize to lower case in the application (fragile: bypassable) or use a `CHECK (name = lower(name))` constraint, which forces consistent storage at the cost of display casing. The right solution, a unique index on `lower(name)`, comes in Module 12.

</details>

## 20. Key takeaways

- A DBMS centralizes persistence, integrity, concurrency, querying and security; its core architectural idea is **data independence**.
- The relational model separates *what* (logical relations, declared by you) from *how* (physical access, chosen by the engine). That is why SQL is declarative.
- A relation is a set of tuples over typed attributes; SQL tables are bags with order, NULLs and positional columns. Know the deviations.
- Keys express **business identity**, so they are requirements decisions. Prefer surrogate PK + unique natural key unless a natural key is stable and small.
- Foreign keys enforce referential integrity under concurrency; in PostgreSQL they do **not** create indexes.
- `ctid` and the unchanged-looking `UPDATE` show that physical storage is a separate layer with its own rules.

## 21. References

- Codd, E. F. (1970). *A Relational Model of Data for Large Shared Data Banks*. Communications of the ACM 13(6). DOI: 10.1145/362384.362685
- PostgreSQL documentation, Data Definition: <https://www.postgresql.org/docs/current/ddl.html>
- PostgreSQL documentation, Constraints (including foreign keys): <https://www.postgresql.org/docs/current/ddl-constraints.html>
- PostgreSQL documentation, `CREATE TABLE` (identity columns, `MATCH` clauses, referential actions): <https://www.postgresql.org/docs/current/sql-createtable.html>
- PostgreSQL documentation, Database Page Layout (heap pages, line pointers, `ctid`): <https://www.postgresql.org/docs/current/storage-page-layout.html>
- Official Docker image: <https://hub.docker.com/_/postgres>
