---
layout: default
title: "Lesson 04 — SQL Standards, Dialects, DDL/DML/DQL/DCL/TCL and Core Statements"
---

# Lesson 04 — SQL Standards, Dialects, DDL/DML/DQL/DCL/TCL and Core Statements

**Module 2 — SQL Language Fundamentals** · Lesson 1 of 2
**Prerequisites:** Lessons [01](01_database_foundations.md)–[03](03_null_three_valued_logic.md); Meridian v1 loaded.
**Next:** Lesson 05 — SELECT Anatomy, Expressions, CASE/COALESCE/NULLIF/CAST and Logical Processing Order (see [roadmap](00_roadmap.md)).

**Scope:** what "SQL" is as a standard and as dialects, the lexical rules of the language, the statement families (DDL, DML, DQL, DCL, TCL), and the semantics, pitfalls and PostgreSQL specifics of `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, `INSERT`, `UPDATE`, `DELETE`. `SELECT` in depth is Lesson 05; types are Module 3; transactions are Module 14 (only a safe-use preview here).

Labels: **[Standard]**, **[PG]** (PostgreSQL-specific), **[PG n+]** (version-specific).

---

## 0. Retrieval warm-up

1. Which truth values keep a row in `WHERE`, and which constraint accepts UNKNOWN?
2. Why is `id NOT IN (SELECT manager_id ...)` dangerous on Meridian v1?
3. Which Lesson 02 operator does `NOT EXISTS` implement?
4. Name two things an `UPDATE` in PostgreSQL does *physically* that surprised you in Lesson 01 (`ctid`).

## 1. Intuition

SQL is simultaneously (a) an **ISO/IEC standard**, (b) a family of **vendor dialects** that implement part of that standard plus extensions, and (c) a **language with distinct jobs**: define structures, change data, ask questions, grant access, control transactions. Knowing which job a statement does tells you what it locks, whether it can be rolled back, who may run it, and how risky it is.

## 2. Standards and dialects

SQL began at IBM as SEQUEL for System R. It was standardized by ANSI (1986) and ISO (1987), and the standard (ISO/IEC 9075) has grown in editions. A working timeline of **what each edition made standard** (the history of features you will meet):

| Edition | Notable additions (selected) |
|---|---|
| SQL-86 / 89 | Core `SELECT/INSERT/UPDATE/DELETE`, basic integrity constraints |
| SQL-92 | Explicit `JOIN` syntax, `CASE`, `CAST`, set operators, richer types and schemas; conformance levels (entry/intermediate/full) |
| SQL:1999 | Recursive queries (`WITH RECURSIVE`), triggers, user-defined types, procedural elements |
| SQL:2003 | Window functions, `MERGE`, identity/sequence generators, XML |
| SQL:2008 | `FETCH FIRST ... ROWS`, `TRUNCATE` standardized, `INSTEAD OF` triggers |
| SQL:2011 | Temporal (system-versioned and application-time) tables |
| SQL:2016 | JSON functions, row pattern recognition |
| SQL:2023 | Property graph queries (SQL/PGQ), further JSON additions |

(Edition-to-feature attributions above are a map, not a substitute for the standard; verify details before citing them in design documents. Many standard features were implemented by vendors years before or after standardization.)

**Conformance is partial everywhere.** The standard defines a "Core" and many optional features. PostgreSQL documents which features it supports in its *SQL Conformance* appendix; no major engine implements everything, and all add non-standard extensions.

**Dialect examples (do not memorize, observe the pattern):**

| Concern | Standard | PostgreSQL | Elsewhere |
|---|---|---|---|
| Row limiting | `FETCH FIRST n ROWS ONLY` | supports it and also `LIMIT n` **[PG]** | SQL Server `TOP`, Oracle `FETCH FIRST` (12c+) |
| Auto keys | `GENERATED ... AS IDENTITY` | supported; `serial` is legacy shorthand **[PG]** | MySQL `AUTO_INCREMENT` |
| Cast | `CAST(x AS t)` | also `x::t` **[PG]** | |
| Case-insensitive match | none | `ILIKE` **[PG]** | collation-dependent elsewhere |
| Return changed rows | (not in core) | `RETURNING` **[PG]** | Oracle, SQLite, MariaDB have forms of it |
| Upsert | `MERGE` (2003) | `INSERT ... ON CONFLICT` **[PG 9.5+]**, `MERGE` **[PG 15+]** | MySQL `ON DUPLICATE KEY UPDATE` |
| String concat | `\|\|` | `\|\|`; `concat()` | SQL Server `+` |
| Quoting identifiers | `"x"` | `"x"` | MySQL backticks (default mode) |

**Engineering rule:** SQL is *portable in shape, not in detail.* Anything beyond simple CRUD (types, dates, upsert, locking, pagination, JSON) differs. This course always states which dialect a behavior belongs to, and Module 21 compares engines in depth.

## 3. Lexical structure (how the text is read)

Applies to PostgreSQL; the standard differs in places.

- **Statements** end with `;` — this terminator belongs to the *client* (`psql`) separating statements; the server parses one statement at a time.
- **Keywords** (`SELECT`, `from`) are case-insensitive. Convention: uppercase keywords, lowercase identifiers.
- **Unquoted identifiers are folded to lowercase [PG]** (the standard folds to uppercase). `Employees`, `EMPLOYEES` and `employees` are the same table.
- **Quoted identifiers** `"Employees"` are exact and case-sensitive, and can contain spaces and keywords. Once you create `"Order Items"`, you must quote it forever. **Recommendation:** use unquoted lowercase `snake_case` names and never quote.
- **String literals** use single quotes: `'O''Brien'` (double the quote). Double quotes mean *identifier*, a frequent beginner bug. `E'...'` enables backslash escapes **[PG]**; dollar quoting `$$...$$` avoids escaping inside function bodies **[PG]**.
- **Comments:** `-- to end of line`, `/* block */`. PostgreSQL allows nested block comments.
- **Whitespace** is insignificant; one statement may span many lines.
- **Numeric literals:** `42`, `3.14`, `1e3`. **Constants** `TRUE`, `FALSE`, `NULL`.
- **Reserved words** cannot be used as bare identifiers (`user`, `order`, `table`, `group`): naming a table `order` forces quoting everywhere. Choose plural nouns or prefixes (`orders`).

## 4. Statement families

| Family | Purpose | Main statements | PG transactional? |
|---|---|---|---|
| **DDL** (Definition) | Create/alter/drop structure | `CREATE`, `ALTER`, `DROP`, `TRUNCATE`* , `COMMENT` | **Yes** (can roll back) |
| **DML** (Manipulation) | Change rows | `INSERT`, `UPDATE`, `DELETE`, `MERGE` | Yes |
| **DQL** (Query) | Read rows | `SELECT` (the standard counts it in DML; DQL is a common teaching label) | n/a |
| **DCL** (Control) | Permissions | `GRANT`, `REVOKE`, `CREATE ROLE` | Yes |
| **TCL** (Transaction) | Transaction boundaries | `BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT` | n/a |

*`TRUNCATE` is classified differently by different sources; it behaves like DDL (it takes strong locks and resets storage) but is *data-removing*.

**Transactional DDL [PG]** is a distinguishing PostgreSQL property: you can wrap schema changes in a transaction and roll the whole thing back. In MySQL and Oracle, most DDL implicitly commits. This makes PostgreSQL migrations safer and is a deliberate design strength (Module 18).

### How a statement is processed (conceptual map)

```
text ─▶ parse ─▶ analyze (names, types, privileges) ─▶ rewrite (views, rules)
     ─▶ plan/optimize (choose algorithms) ─▶ execute ─▶ results / command tag
```
DDL mostly updates **system catalogs** (the database's own tables describing tables, columns, indexes, constraints) and storage files; DML/DQL go through the planner and executor. We unpack each stage in Module 13.

## 5. DDL in practice

### 5.1 CREATE TABLE (shape; types arrive in Module 3)

```sql
CREATE TABLE [IF NOT EXISTS] name (
  column_name type [column_constraint ...],
  ...,
  [table_constraint ...]
);
```
- `IF NOT EXISTS` makes scripts re-runnable but **silently skips** if a table of that name exists *with a different shape*. For learning scripts we use `DROP TABLE IF EXISTS` first; real systems use migrations (Module 18/20).
- Column constraints (`NOT NULL`, `DEFAULT`, `UNIQUE`, `PRIMARY KEY`, `REFERENCES`, `CHECK`) and table constraints (composite keys, multi-column checks) were used in Lesson 01. **Name important constraints** (`CONSTRAINT employees_salary_positive CHECK (...)`) so errors and migrations are readable; unnamed ones get generated names like `employees_salary_check`.
- Related forms: `CREATE TABLE ... (LIKE other INCLUDING ALL)`, `CREATE TABLE ... AS SELECT ...` (copies data, **not constraints or indexes**), `CREATE TEMP TABLE` (session-scoped).

### 5.2 ALTER TABLE

Common actions: `ADD COLUMN`, `DROP COLUMN`, `ALTER COLUMN ... TYPE | SET NOT NULL | SET DEFAULT`, `ADD/DROP CONSTRAINT`, `RENAME`.

Engineering implications (each is a migration-planning question):

| Action | Behavior to know |
|---|---|
| `ADD COLUMN c type DEFAULT constant` | **[PG 11+]** metadata-only for non-volatile defaults (no table rewrite). Older versions rewrote the table |
| `ADD COLUMN ... DEFAULT volatile_function()` | Needs a rewrite of every row |
| `ALTER COLUMN ... TYPE` | Usually **rewrites the table** under an `ACCESS EXCLUSIVE` lock (exceptions exist, e.g. some length increases). Verify per case |
| `SET NOT NULL` | Scans the table to verify; blocks readers and writers meanwhile (strategies in Module 18) |
| `ADD CONSTRAINT ... FOREIGN KEY` / `CHECK` | Validates existing rows; `NOT VALID` then `VALIDATE CONSTRAINT` lets you split the cost **[PG]** |
| `DROP COLUMN` | Marks the column dropped; space reclaimed lazily |
| `RENAME` | Cheap, but **breaks every client that uses the old name** |

The point is not memorizing these cases, but internalizing that **`ALTER` on a large live table is an operation with a lock and a cost**, not a free edit.

### 5.3 DROP, and dependency protection

```sql
DROP TABLE [IF EXISTS] name [CASCADE | RESTRICT];   -- RESTRICT is the default
```
`RESTRICT` refuses when other objects depend on the table; `CASCADE` drops the dependents (constraints, views, ...) too: **but not the rows of other tables**, only the dependent *objects*. Use `CASCADE` consciously.

### 5.4 TRUNCATE vs DELETE vs DROP

| | `DELETE FROM t` | `TRUNCATE t` | `DROP TABLE t` |
|---|---|---|---|
| Removes | Selected rows (all, if no `WHERE`) | All rows | Rows **and** the table definition |
| `WHERE` clause | Yes | No | n/a |
| Mechanism | Marks row versions dead one by one (MVCC), later reclaimed by vacuum | Replaces the table's storage with an empty file | Removes the object |
| Row triggers | Fire | Do **not** fire (`TRUNCATE` triggers do) | n/a |
| Lock | Row-level | **`ACCESS EXCLUSIVE`** on the table | `ACCESS EXCLUSIVE` |
| Transactional [PG] | Yes | **Yes** (but it blocks other sessions' access until you finish) | Yes |
| Identity reset | No | `RESTART IDENTITY` option | n/a |
| FK-referenced table | Allowed if no child rows | **Refused** unless child tables are included (`CASCADE`) | Needs `CASCADE` |

Rule of thumb (a design heuristic, not a benchmark): `TRUNCATE` avoids per-row work, so it suits emptying whole tables; `DELETE` is for subsets. We will measure real differences with `EXPLAIN`/timing in Module 13.

## 6. DML in practice

### 6.1 INSERT

```sql
INSERT INTO t (c1, c2) VALUES (v1, v2), (v3, v4);        -- multi-row
INSERT INTO t (c1, c2) SELECT x, y FROM s WHERE ...;     -- INSERT ... SELECT
INSERT INTO t DEFAULT VALUES;
INSERT ... RETURNING col, ...;                           -- [PG] return inserted rows
```
- **Always list columns.** `INSERT INTO t VALUES (...)` depends on column order (Lesson 01: SQL columns have ordinal positions), so a later `ALTER TABLE ADD COLUMN` can silently break it.
- Omitted columns receive their `DEFAULT` (or NULL if none, or an error if `NOT NULL`).
- A multi-row insert is **atomic** (one statement): all rows or none.
- `RETURNING` is how you read generated ids without a second query and without race conditions (do not use `SELECT max(id)`).
- Upsert (`ON CONFLICT`, `MERGE`) is covered in a later module after constraints and concurrency; do not improvise it with check-then-insert.

### 6.2 UPDATE

```sql
UPDATE t SET c1 = expr1, c2 = expr2 [FROM other WHERE join_condition AND ...] [WHERE ...] [RETURNING ...];
```
- **No `WHERE` means every row.** The most common destructive mistake in SQL.
- All `SET` expressions see the **old** row values: `SET a = b, b = a` swaps them.
- `FROM` lets you update from a join **[PG; the standard uses subqueries or `MERGE`]**. Each target row should match **at most one** `FROM` row; otherwise PostgreSQL uses an *arbitrary* match and does not warn.
- `UPDATE` writes a **new row version** (Lesson 01, `ctid`): an update of 1M rows creates 1M new versions plus index maintenance, which is why bulk updates have vacuum and bloat consequences (Modules 12, 16).

### 6.3 DELETE

```sql
DELETE FROM t [USING other] [WHERE ...] [RETURNING ...];
```
Same `WHERE` caveat. `USING` joins to other tables **[PG]**. Foreign keys (default `NO ACTION`) may block deletes (Lesson 01, 12.4); cascading behavior is configured on the FK (Module 9).

### 6.4 Command tags and row counts

`psql` prints the command tag: `INSERT 0 3` (`0` is a legacy OID field, then rows inserted), `UPDATE 2`, `DELETE 1`. **Checking affected-row counts in application code** is how you detect "updated nothing" (Module 20).

### 6.5 SELECT (preview)

`SELECT` is Lesson 05. For now: `SELECT cols FROM t WHERE ... ORDER BY ...;` is the read-only statement and never changes data.

## 7. DCL and TCL (preview; real treatment in Modules 17 and 14)

```sql
GRANT SELECT ON employees TO reporting_role;     -- DCL: privilege
REVOKE ALL ON employees FROM reporting_role;

BEGIN;                    -- TCL: start a transaction block
  ...statements...
COMMIT;                   -- or ROLLBACK;
```
**Autocommit:** outside `BEGIN ... COMMIT`, each statement is its own transaction and commits immediately. That is why an unconstrained `DELETE` is instantly permanent in a bare `psql` session. For anything destructive, practice: `BEGIN;` → statement → verify with `SELECT`/`RETURNING` → `COMMIT` or `ROLLBACK`.

---

## 8. Hands-on (Meridian v1, freshly run script)

**8.1 Case folding and quoting**

```sql
CREATE TEMP TABLE "Order Items" (id integer);
SELECT * FROM Order Items;         -- syntax error (space)
SELECT * FROM "order items";       -- ERROR:  relation "order items" does not exist
SELECT * FROM "Order Items";       -- works
CREATE TEMP TABLE Foo (id integer);
SELECT * FROM "Foo";               -- ERROR:  relation "Foo" does not exist  (it was folded to foo)
SELECT * FROM FOO;                 -- works
```

**8.2 INSERT ... RETURNING**

```sql
INSERT INTO departments (name) VALUES ('Support') RETURNING id, name;
```
```
 id |  name
----+---------
  5 | Support
INSERT 0 1
```
(On a freshly loaded v1 database; id depends on the identity sequence.)

**8.3 Safe destructive work: transaction + RETURNING + ROLLBACK**

```sql
BEGIN;
UPDATE employees SET salary = salary * 1.05 WHERE department_id = 2 RETURNING id, salary;
```
```
 id |  salary
----+-----------
  4 | 115500.00
  5 |  94500.00
UPDATE 2
```
(Row order from `RETURNING` is not guaranteed.) Notice the new values are coerced to `numeric(10,2)`. Now:

```sql
ROLLBACK;
SELECT id, salary FROM employees WHERE department_id = 2 ORDER BY id;   -- 110000.00 and 90000.00 again
```

**8.4 UPDATE with FROM**

```sql
BEGIN;
UPDATE employees e SET salary = e.salary * 1.10
FROM departments d
WHERE d.id = e.department_id AND d.name = 'Engineering';
-- UPDATE 3
ROLLBACK;
```

**8.5 Transactional DDL**

```sql
BEGIN;
CREATE TABLE scratch (id integer);
INSERT INTO scratch VALUES (1);
ROLLBACK;
-- expected: Did not find any relation named "scratch".
\d scratch
```

**8.6 What TRUNCATE refuses, and DROP's dependency protection**

```sql
TRUNCATE employees;
-- ERROR:  cannot truncate a table referenced in a foreign key constraint
-- DETAIL:  Table "assignments" references "employees".
-- HINT:  Truncate table "assignments" at the same time, or use TRUNCATE ... CASCADE.

DROP TABLE departments;
-- ERROR:  cannot drop table departments because other objects depend on it
-- DETAIL:  constraint employees_department_id_fkey on table employees depends on table departments
-- HINT:  Use DROP ... CASCADE to drop the dependent objects too.

BEGIN; TRUNCATE assignments; SELECT count(*) FROM assignments; ROLLBACK;   -- count 0 inside; 5 after rollback
```

**8.7 An error aborts the transaction**

```sql
BEGIN;
INSERT INTO departments (name) VALUES ('Finance');     -- ERROR: duplicate key ... "departments_name_key"
SELECT 1;
-- ERROR:  current transaction is aborted, commands ignored until end of transaction block
ROLLBACK;
```
Once any statement fails inside a transaction block, PostgreSQL rejects further commands until `ROLLBACK` (or rolls back to a savepoint, Module 14). Application code that catches an error and continues in the same transaction hits this.

**8.8 ALTER and its cost model (observe the metadata)**

```sql
BEGIN;
ALTER TABLE employees ADD COLUMN phone text;
-- phone appears last; existing rows read NULL
\d employees
ROLLBACK;
```
Adding a nullable column without a default is a catalog change; existing rows are not rewritten.

## 9. Incorrect examples

```sql
-- 1. Missing WHERE
UPDATE employees SET salary = 0;                     -- ERROR here (CHECK salary > 0), but would corrupt data otherwise

-- 2. Positional INSERT that breaks after ALTER
INSERT INTO departments VALUES ('Ops');              -- ERROR: id is GENERATED ALWAYS (column order bites)

-- 3. Double quotes for a string
SELECT * FROM employees WHERE name = "Ada Lovelace";
-- ERROR:  column "Ada Lovelace" does not exist     (double quotes = identifier)

-- 4. Reserved word as a table name
CREATE TABLE order (id integer);                     -- syntax error; use orders

-- 5. CREATE TABLE AS expecting constraints
CREATE TABLE emp_copy AS SELECT * FROM employees;    -- no PK, FK, UNIQUE, CHECK, or indexes are copied

-- 6. UPDATE ... FROM with a one-to-many match
-- Each target row should match at most one source row; otherwise which one is used is arbitrary.
```

## 10. Common misconceptions

1. **"SQL is case-insensitive."** Keywords and *unquoted* identifiers are; quoted identifiers and string values (default collation) are case-sensitive.
2. **"DDL auto-commits."** In PostgreSQL it is transactional; in other engines often not.
3. **"TRUNCATE is just a fast DELETE."** Different locks, trigger behavior, FK rules and (in other engines) transactional behavior.
4. **"ALTER TABLE is quick."** Cost and locks depend on the exact change and table size.
5. **"`SELECT max(id)` after insert is the new id."** It races with concurrent inserts; use `RETURNING`.
6. **"`;` is part of SQL."** It is the client's statement separator.
7. **"Standard SQL is portable SQL."** Conformance is partial; extensions differ; identifier case folding differs.
8. **"`CASCADE` deletes rows."** `DROP ... CASCADE` drops dependent *objects*; `ON DELETE CASCADE` (a foreign-key option, Module 9) deletes *rows*. Different things.

## 11. Performance and security implications

- **Performance:** multi-row `INSERT` and `INSERT ... SELECT` reduce round trips versus one statement per row (the bulk-load path is `COPY`, Module 20); bulk `UPDATE`/`DELETE` create dead row versions and index churn (cost surfaces as bloat and vacuum work); `ALTER`/`TRUNCATE`/`DROP` take strong locks that can **queue behind long-running transactions and then block everyone behind them**. Quantify with measurements, never intuition (Module 13).
- **Security:** DDL privileges (`CREATE`, `DROP`, `ALTER`) belong to migration roles, not the application's runtime role (least privilege, Module 17). Values can be passed as parameters; **identifiers (table/column names) cannot**, so dynamically built identifiers are an injection risk and must be validated or quoted properly (Module 17). `GRANT`/`REVOKE` change blast radius. Treat unreviewed `DROP ... CASCADE` as a production-incident generator.

## 12. Connections

- Lesson 01: constraints and keys are declared here via `CREATE`/`ALTER`; `RETURNING` and `ctid` extend the "new row version" insight.
- Lesson 02: `UPDATE ... FROM` and `DELETE ... USING` are joins in disguise; `INSERT ... SELECT` writes a relational-algebra result into a table.
- Lesson 03: `NOT NULL` vs `CHECK` and NULL defaults decide what `INSERT` accepts; `UPDATE ... WHERE x <> y` skips NULL rows.
- Next: Lesson 05 covers the read side, `SELECT` expressions and logical processing order. Module 14 explains the transaction behavior previewed in 8.3, 8.5, 8.7.

---

## 13. Exercises

Attempt first; nothing is marked complete until you submit.

**Beginner**
- B1. Classify as DDL/DML/DQL/DCL/TCL: `TRUNCATE`, `MERGE`, `SAVEPOINT`, `COMMENT ON`, `REVOKE`, `SELECT`.
- B2. Why does `SELECT * FROM Employees;` work but `SELECT * FROM "Employees";` fail?
- B3. Write one statement inserting two projects, `Cirrus` and `Delta`, returning their ids.

**Predict the output**
- P1. After `BEGIN; DELETE FROM assignments WHERE role = 'dev'; SELECT count(*) FROM assignments; ROLLBACK; SELECT count(*) FROM assignments;` what two counts print?
- P2. `UPDATE employees SET salary = salary + 1000 WHERE manager_id = NULL;` What is the command tag, and why?
- P3. `UPDATE t SET a = b, b = a` with row `(a=1, b=2)`: resulting row?

**Query correction**
- Q1. `INSERT INTO employees VALUES ('Sam', 'sam@x.com', 1, NULL, 60000, '2024-01-01');` List every reason it fails or is fragile, then fix it.
- Q2. `DELETE FROM employees;` was run by accident in a plain `psql` session. What does autocommit imply, and what should the safe workflow have been?

**Intermediate**
- I1. Give a single `UPDATE` (using `FROM`) that sets each employee's salary to the department average for employees in Sales. State the assumptions. (Aggregation arrives in Module 5; use a subquery with a literal if needed, or leave it as a research question.)
- I2. Compare `DELETE FROM assignments` and `TRUNCATE assignments` on locks, triggers, MVCC effect and rollback; what would you check before choosing one on a live table?
- I3. Using transactional DDL, write a migration that adds `terminated_on date` with a `CHECK` that it is NULL or not before `hired_on`, tests the check with one passing and one failing update, and rolls everything back.

**Schema design / migration**
- S1. You must change `employees.name` from `text` to `varchar(100)` on a 200M-row table that serves live traffic. List the risks (rewrite, lock, long transaction queueing) and propose a safer sequence conceptually (details in Module 18).

**Performance diagnosis**
- D1. A nightly job runs `DELETE FROM events WHERE created_at < now() - interval '90 days'` on a very large table and the table keeps growing on disk. State at least two hypotheses connecting MVCC (Lesson 01 `ctid` observation) to this, and what you would measure.

**Advanced**
- A1. Show with two `psql` sessions that `TRUNCATE` on a table blocks while another session has an open transaction that has read it, and explain which lock is involved. (Hint: `pg_locks`/`pg_stat_activity` previewed; you will formalize in Module 15.)

**Expert**
- E1. A teammate writes `INSERT ... SELECT max(id)+1 ...` to generate ids. Describe the exact interleaving that produces a duplicate or a gap, and give two correct alternatives with their trade-offs.

**Debugging challenge.** Find four issues:

```sql
CREATE TABLE IF NOT EXISTS Customers (
  ID int primary key,
  "Name" text,
  group text
);
INSERT INTO customers VALUES (1, "Acme");
SELECT * FROM customers WHERE name = 'acme';
```

## 14. Interview preparation

**Q1. "Difference between DELETE, TRUNCATE and DROP?"** Rows with predicate and MVCC vs all rows by replacing storage with stronger locks vs removing the object; plus FK, trigger and transactional differences (Section 5.4). *Evaluates:* depth beyond "TRUNCATE is faster."

**Q2. "Is DDL transactional?"** In PostgreSQL yes; many engines implicitly commit. Consequence: safer migrations, but strong locks held until commit. *Evaluates:* engine-specific knowledge, caution about portability.

**Q3. "How do you get the generated id of an inserted row safely?"** `INSERT ... RETURNING` (or equivalent in the driver). Not `max(id)`. *Evaluates:* concurrency awareness.

**Q4. "What happens when an `UPDATE` has no WHERE, and how do you protect against it?"** Every row changes; autocommit makes it permanent. Use transactions, review with `SELECT`, restricted roles, and tooling that rejects unfiltered writes. *Evaluates:* operational maturity.

**Q5. "Why is `ALTER COLUMN TYPE` dangerous on big tables?"** Table rewrite and `ACCESS EXCLUSIVE` lock; blocks readers and writers and can queue behind long transactions. *Evaluates:* production thinking.

**Q6. "Is SQL portable across databases?"** Basic CRUD mostly; types, dates, upsert, pagination, locking, JSON and DDL behavior differ; conformance is partial. *Evaluates:* realism.

## 15. Practical challenge

Do **all** of this in one transaction on Meridian v1, then `ROLLBACK` so the database stays at v1:

1. Add `terminated_on date` to `employees` with a **named** check constraint allowing NULL or a date not before `hired_on`.
2. Insert a `Support` department (return its id), then insert one employee into it **resolving the department id by name** with `INSERT ... SELECT`, returning the new employee's id.
3. Set that employee's `terminated_on` to a valid date (returning the row), then try an invalid date and observe the error and aborted transaction state.
4. End the transaction in a way that discards all changes and prove the schema is unchanged.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
BEGIN;

ALTER TABLE employees
  ADD COLUMN terminated_on date,
  ADD CONSTRAINT employees_terminated_after_hire
      CHECK (terminated_on IS NULL OR terminated_on >= hired_on);

INSERT INTO departments (name) VALUES ('Support') RETURNING id;

INSERT INTO employees (name, email, department_id, salary, hired_on)
SELECT 'Sam Reyes', 'sam@meridian.example', d.id, 65000, DATE '2024-01-15'
FROM departments d
WHERE d.name = 'Support'
RETURNING id;

UPDATE employees SET terminated_on = DATE '2024-06-30'
WHERE email = 'sam@meridian.example'
RETURNING id, name, terminated_on;
-- UPDATE 1

UPDATE employees SET terminated_on = DATE '2020-01-01'
WHERE email = 'sam@meridian.example';
-- ERROR:  new row for relation "employees" violates check constraint "employees_terminated_after_hire"

SELECT 1;
-- ERROR:  current transaction is aborted, commands ignored until end of transaction block

ROLLBACK;

-- expected: no terminated_on column; the Support department and Sam do not exist
\d employees
SELECT name FROM departments ORDER BY id;
```
Reasoning: DDL and DML are in the same transaction, so a single `ROLLBACK` undoes the new column, constraint and rows (transactional DDL). `INSERT ... SELECT` resolves the id by name without a separate lookup or `max(id)`. The `CHECK` explicitly permits NULL (Lesson 03: UNKNOWN passes `CHECK`, and here NULL means "still employed"), so we write the intent rather than relying on it. The failed statement aborts the whole transaction block, and a savepoint (Module 14) is the way to recover without discarding everything.

</details>

## 16. Key takeaways

- SQL is a standard plus dialects; portability exists for simple CRUD, not for details. Always label behavior as standard vs PostgreSQL vs version-specific.
- Unquoted identifiers fold to lowercase; quoted ones are exact; single quotes are strings. Use unquoted lowercase `snake_case`.
- Statement families determine locks, transactionality and risk. PostgreSQL DDL is transactional, so use it.
- `ALTER`, `TRUNCATE`, `DROP` are strong-lock operations, and `ALTER COLUMN TYPE` often rewrites the table.
- `DELETE` vs `TRUNCATE` vs `DROP` differ in scope, mechanism, triggers, locks and FK handling.
- Always list columns in `INSERT`; use `RETURNING` for generated values; remember `UPDATE`/`DELETE` without `WHERE` hit every row; wrap destructive work in a transaction.
- An error inside a transaction block aborts it until `ROLLBACK`.

## 17. References

- PostgreSQL documentation, SQL Commands index: <https://www.postgresql.org/docs/current/sql-commands.html>
- PostgreSQL documentation, Lexical Structure (identifiers, quoting, literals, comments): <https://www.postgresql.org/docs/current/sql-syntax-lexical.html>
- PostgreSQL documentation, Appendix D, SQL Conformance: <https://www.postgresql.org/docs/current/features.html>
- PostgreSQL documentation: `INSERT` <https://www.postgresql.org/docs/current/sql-insert.html> · `UPDATE` <https://www.postgresql.org/docs/current/sql-update.html> · `DELETE` <https://www.postgresql.org/docs/current/sql-delete.html> · `TRUNCATE` <https://www.postgresql.org/docs/current/sql-truncate.html> · `ALTER TABLE` <https://www.postgresql.org/docs/current/sql-altertable.html> · `DROP TABLE` <https://www.postgresql.org/docs/current/sql-droptable.html>
- PostgreSQL documentation, Data Manipulation (`RETURNING`): <https://www.postgresql.org/docs/current/dml.html>
- ISO/IEC 9075, *Information technology — Database languages — SQL* (the standard; purchased from ISO/national bodies).
