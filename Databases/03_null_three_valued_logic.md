---
layout: default
title: "Lesson 03 — NULL Semantics, Three-Valued Logic and Declarative Thinking"
---

# Lesson 03 — NULL Semantics, Three-Valued Logic and Declarative Thinking

**Module 1 — Database Foundations and Relational Theory** · Lesson 3 of 3 (closes the module)
**Prerequisites:** [Lesson 01](01_database_foundations.md), [Lesson 02](02_relational_algebra_set_theory.md); Meridian v1 loaded.
**Next:** Lesson 04 — SQL Standards, Dialects, DDL/DML/DQL/DCL/TCL and Core Statements (see [roadmap](00_roadmap.md)).

**Scope:** what `NULL` is and is not, SQL's three-valued logic (truth tables, where UNKNOWN is kept or discarded), NULL in comparisons, aggregates, set operations, constraints, ordering and `IN`/`NOT IN`, design guidance for nullable columns, and the declarative mindset (thinking in sets and grain) that ties Module 1 together.

Labels used: **[Standard]** = SQL standard behavior, **[PG]** = PostgreSQL-specific or version-specific.

---

## 0. Retrieval warm-up (from memory, then check)

1. Which Lesson 02 operator does `EXISTS` implement, and why does it not multiply rows?
2. `UNION` vs `UNION ALL` when a row appears twice on the left and once on the right?
3. Why does `WHERE department_id = 1` (Lesson 01 data) return 3 rows, and what do you predict `WHERE department_id <> 1` returns? (Check in 9.2.)
4. Does a foreign key create an index in PostgreSQL?

## 1. Intuition

Jordan Lee has no department. What should `d.name` be for Jordan? Not an empty string (that is a department with a blank name), not 0 (that is a number). The relational model needs a way to say "there is no value here." SQL uses **`NULL`**, a marker meaning *absence of a value*, whose reason (unknown, inapplicable, not yet assigned) the database does not record.

The catch: once a value can be missing, every operation must decide what to do with "missing." Is `NULL = NULL` true? Is `NULL > 5`? Is `NULL + 1`? SQL's answer is that the result is usually **"I don't know"**, a third truth value called **UNKNOWN**. The rest of this lesson is the consequences of that decision.

## 2. NULL is a marker, not a value

- `NULL` is **not** `0`, `''`, `false`, or "the string null". It belongs to *no* data type's value set; every nullable column simply may also hold it.
- It carries no type by itself; a typed context gives it one (`NULL::integer`).
- **[Standard]** `NULL` never equals anything, **including itself**.
- Codd's later work proposed distinguishing "missing but applicable" from "missing and inapplicable" marks. SQL has one marker for both, which is a recurring modeling ambiguity: does Jordan's NULL department mean "not yet assigned" or "will never have one"? Your schema documentation, not the engine, must say.
- Where NULLs come from in real queries: nullable columns; **outer joins** padding unmatched rows; aggregates over empty input; scalar subqueries returning no row; `NULLIF`; arithmetic on NULL. You cannot always tell a *stored* NULL from a *manufactured* one without checking.

## 3. Three-valued logic (3VL)

SQL predicates evaluate to **TRUE**, **FALSE** or **UNKNOWN**. (In PostgreSQL, UNKNOWN is represented by the SQL NULL of type `boolean`.) AND, OR, NOT follow Kleene's strong three-valued logic: UNKNOWN means "could be either."

| a | b | a AND b | a OR b |
|---|---|---|---|
| T | T | T | T |
| T | F | F | T |
| T | U | **U** | T |
| F | T | F | T |
| F | F | F | F |
| F | U | **F** | **U** |
| U | T | U | T |
| U | F | F | U |
| U | U | U | U |

| a | NOT a |
|---|---|
| T | F |
| F | T |
| U | U |

Intuition: `F AND anything = F` and `T OR anything = T` (the unknown cannot change the answer); otherwise unknown infects the result. De Morgan's laws still hold. **Classical laws that fail:** the law of excluded middle (`p OR NOT p` is UNKNOWN when `p` is), and reflexivity (`x = x` is UNKNOWN when `x` is NULL).

### 3.1 Where UNKNOWN is kept or discarded (memorize)

| Context | Rule |
|---|---|
| `WHERE`, `HAVING`, `JOIN ... ON` | Row kept **only if TRUE**; FALSE and UNKNOWN are both discarded |
| `CHECK` constraint | Row accepted unless **FALSE**; **UNKNOWN passes** |
| `CASE WHEN p` | Branch taken only if `p` is TRUE; otherwise next branch/`ELSE` |
| `NOT NULL` | NULL rejected outright |
| `UNIQUE` | By default NULLs never conflict (Section 6) |
| `EXISTS` | Always TRUE or FALSE, **never UNKNOWN** |
| RLS policy (`USING`) **[PG]** | NULL/UNKNOWN treated as not visible (fail closed), Module 17 |

The WHERE-versus-CHECK asymmetry is deliberate and surprising: a `CHECK (x > 0)` accepts a NULL `x` (the constraint is not *violated*), while `WHERE x > 0` rejects it. If a value must be present, say so with `NOT NULL`.

## 4. Operators and functions with NULL

| Expression | Result | Why |
|---|---|---|
| `NULL = NULL`, `NULL <> NULL`, `x = NULL` | UNKNOWN | Comparison with an unknown |
| `NULL + 1`, `NULL * 0`, `-NULL` | NULL | Arithmetic propagates (even `* 0`) |
| `'a' \|\| NULL` | NULL | Standard concatenation propagates |
| `concat('a', NULL)` **[PG]** | `'a'` | `concat` ignores NULL arguments |
| `x IS NULL`, `x IS NOT NULL` | TRUE/FALSE | The only correct NULL tests (never UNKNOWN) |
| `a IS DISTINCT FROM b` | TRUE/FALSE | Null-safe `<>`: two NULLs are *not* distinct |
| `a IS NOT DISTINCT FROM b` | TRUE/FALSE | Null-safe `=` |
| `p IS TRUE`, `p IS NOT TRUE`, `p IS UNKNOWN` | TRUE/FALSE | Test a boolean's three-state value |
| `COALESCE(a, b, ...)` | first non-NULL | Defaulting (Lesson 05) |
| `NULLIF(a, b)` | NULL if `a = b`, else `a` | Turn sentinels (e.g., `''`) into NULL (Lesson 05) |

`IS DISTINCT FROM` is how you express what you usually *mean* by "different." For `department_id <> 1`, Jordan's NULL row is dropped; `department_id IS DISTINCT FROM 1` keeps him.

### 4.1 Aggregates

**[Standard]** Aggregates (other than `count(*)`) **ignore NULL inputs**. With no non-null input, `sum`, `avg`, `min`, `max` return NULL; `count` returns 0.

| Expression | Counts / computes |
|---|---|
| `count(*)` | Rows |
| `count(col)` | Rows where `col IS NOT NULL` |
| `count(DISTINCT col)` | Distinct **non-NULL** values |
| `avg(col)` | `sum(col) / count(col)`, so it is *not* sum divided by the row count |
| `sum(col)` over zero rows | NULL (use `COALESCE(sum(col), 0)` when 0 is the business meaning) |

### 4.2 Places where NULLs *are* treated as equal (the inconsistency)

Despite `NULL = NULL` being UNKNOWN, the following group or deduplicate NULLs together: `DISTINCT`, `GROUP BY` (one NULL group), `UNION`/`INTERSECT`/`EXCEPT` (Lesson 02). The engine uses "not distinct" here because these operations need a definite yes or no. Equi-joins and `IN` use real `=`, so NULLs never match there.

## 5. `IN`, `NOT IN` and the NULL trap

`x IN (a, b, c)` means `x = a OR x = b OR x = c`.
`x NOT IN (a, b, c)` means `x <> a AND x <> b AND x <> c`.

If the list contains a NULL:

- `2 IN (1, NULL)` → `F OR U` = **UNKNOWN** (not TRUE; discarded).
- `2 NOT IN (1, NULL)` → `T AND U` = **UNKNOWN** for *every* `x` not present in the list, so **`NOT IN` can never be TRUE once the list contains a NULL.** A single NULL silently empties your result.

This is the classic production bug: a subquery that returned no NULLs yesterday starts returning one today, and a report goes blank without an error. The same trap applies to `<> ALL (subquery)`.

`NOT EXISTS` has no such problem because it tests for the *existence* of a matching row and never evaluates to UNKNOWN. Prefer `NOT EXISTS` (or an explicit `IS NOT NULL` filter inside the subquery) for anti-joins; this is the Lesson 02 anti-join, now with the reason it is safer.

## 6. NULL in constraints, ordering and storage

- **UNIQUE [Standard/PG]:** by default, multiple NULLs are allowed in a unique column (each NULL is "different"). **[PG 15+]** `UNIQUE NULLS NOT DISTINCT` treats NULLs as equal and permits at most one. Other engines differ (Module 21), which is a portability trap.
- **PRIMARY KEY** implies `NOT NULL`.
- **Foreign keys:** NULL FK = "no reference," not checked (Lesson 01, `MATCH SIMPLE`).
- **ORDER BY [PG]:** NULLs sort as if **larger** than any value: last in ascending, first in descending. Override with `NULLS FIRST` / `NULLS LAST`. (Other engines default differently.)
- **Indexes [PG]:** B-tree indexes store NULLs and can serve `IS NULL` predicates; partial indexes `WHERE col IS NOT NULL` are a common size optimization (Module 12).
- **Storage [PG, implementation detail]:** a heap tuple carries a *null bitmap*; NULL columns store no data. Do not model decisions on tiny storage savings; model on semantics.

## 7. Designing with and without NULL

NULL is not "bad," but every nullable column is a three-way fork in every query that touches it. Guidelines:

1. **Default to `NOT NULL`.** Allow NULL only when absence is a real, expected state of the business fact.
2. **Optional relationship → nullable FK** (Jordan's `department_id`). That is the idiomatic, legitimate use.
3. **Don't encode NULL as sentinels** (`''`, `0`, `-1`, `'N/A'`, `9999-12-31`). Sentinels pass `NOT NULL`, break aggregates and ranges silently, and are not caught by constraints. If you inherit them, convert with `NULLIF` at the edge.
4. **Many optional attributes that exist together → separate table** (e.g., `employee_contract_details` with a 1:1 PK-FK): rows exist only when the facts exist. This removes NULLs by modeling and ties into normalization (Module 10).
5. **Use `CHECK` to make "NULL or valid" explicit** when needed (e.g., `CHECK (terminated_on IS NULL OR terminated_on >= hired_on)`), keeping in mind UNKNOWN passes `CHECK`.
6. **Document what NULL means** for each nullable column.

Application mapping: `T | null` in TypeScript is the same forking; ORMs map NULL to `null`/`undefined` inconsistently, so verify (Module 20).

---

## 8. Declarative thinking: closing Module 1

Module 1 ends where it started, with *what vs. how*. Practical habits that distinguish SQL fluency from translating loops:

### 8.1 Think in sets, not rows

```ts
// Imperative: N statements, N round trips, per-row logic in app code
for (const e of employees) {
  if (e.departmentId === 2) await db.query('UPDATE employees SET salary = $1 WHERE id = $2', [e.salary * 1.05, e.id]);
}
```
```sql
-- Declarative: one statement, set-based, atomic, one plan
UPDATE employees SET salary = salary * 1.05 WHERE department_id = 2;
```
The loop makes *N+1* round trips (Module 20), holds no single atomic unit unless you add a transaction, and prevents the engine from choosing one efficient plan. Declarative does not guarantee speed (an unindexed `WHERE` still scans), but it exposes the whole problem to the optimizer.

### 8.2 The grain-first method

Before writing a query, answer in order:

1. **Grain:** what does *one output row* represent? ("one employee," "one department with its headcount," "one employee–project pair")
2. **Sources:** which relations hold the facts, and how do they relate (keys, cardinality)?
3. **Conditions:** which predicates select the rows, and what do they do with NULL and with empty?
4. **Edge cases:** NULLs, no matching rows, duplicates (fan-out), ties, empty input.
5. **Verify:** check row counts against what constraints imply (e.g., a join through a key should not change the count).

Grain mistakes (joining a 1:N table and then counting the parent) are the root of most wrong reports; Module 6 builds on this.

### 8.3 Logical reading order (preview)

You write `SELECT ... FROM ... WHERE ...`, but logically the clauses are evaluated in a different order: `FROM`/joins → `WHERE` → `GROUP BY` → `HAVING` → `SELECT` expressions → `DISTINCT` → `ORDER BY` → `LIMIT`. This explains why an alias defined in `SELECT` is not visible in `WHERE`, and why `WHERE` filters rows while `HAVING` filters groups. This is the *logical* order; the physical plan reorders freely as long as results are equivalent (Lesson 02, Section 8). Full treatment in Lesson 05.

### 8.4 Where SQL leaks imperative behavior

Row order only via `ORDER BY`; `LIMIT` without ordering is arbitrary; volatile functions (`random()`, `now()` variants) and locking reads (`FOR UPDATE`) make evaluation order and timing observable; PL/pgSQL is procedural. Declarative is the default mode, not an absolute.

---

## 9. Hands-on (Meridian v1, run the v1 script first)

**9.1 NULL comparison basics**

```sql
SELECT NULL = NULL AS eq,
       NULL IS NULL AS is_null,
       NULL IS NOT DISTINCT FROM NULL AS not_distinct,
       (NULL = NULL) IS NULL AS eq_is_unknown;
```
```
 eq | is_null | not_distinct | eq_is_unknown
----+---------+--------------+---------------
    | t       | t            | t
```
(The empty cell is NULL, psql's default NULL display.)

**9.2 The trichotomy fails**

```sql
SELECT count(*) FILTER (WHERE department_id = 1)        AS eq1,
       count(*) FILTER (WHERE department_id <> 1)       AS ne1,
       count(*) FILTER (WHERE department_id IS NULL)    AS nul,
       count(*)                                         AS total
FROM employees;
```
```
 eq1 | ne1 | nul | total
-----+-----+-----+-------
   3 |   2 |   1 |     6
```
(`FILTER` counts only rows satisfying the condition; Lesson 12.) Three rows are `= 1`, two are `<> 1`, and Jordan is neither: 3 + 2 ≠ 6. And:

```sql
SELECT count(*) FROM employees WHERE department_id IS DISTINCT FROM 1;   -- 3
```

**9.3 Reproduce the truth tables** and check against Section 3:

```sql
SELECT a, b, a AND b AS a_and_b, a OR b AS a_or_b, NOT a AS not_a
FROM (VALUES (true), (false), (NULL::boolean)) AS x(a)
CROSS JOIN (VALUES (true), (false), (NULL::boolean)) AS y(b)
ORDER BY a NULLS LAST, b NULLS LAST;
```

**9.4 Aggregates and NULL**

```sql
SELECT count(*)                       AS n_all,             -- 6
       count(department_id)           AS n_dept,            -- 5
       count(DISTINCT department_id)  AS n_dept_distinct,   -- 2
       sum(manager_id)                AS sum_mgr,           -- 6   (1+1+4)
       avg(manager_id)                AS avg_mgr            -- 2.0000000000000000 (6/3, not 6/6)
FROM employees;

SELECT sum(salary) AS s, count(*) AS c, COALESCE(sum(salary), 0) AS s0
FROM employees WHERE false;
-- s = NULL, c = 0, s0 = 0
```

**9.5 The `NOT IN` trap** (the Lesson 02 exercise P3)

```sql
-- manager_id contains NULLs (Ada, Don, Jordan have no manager)
SELECT name FROM employees WHERE id NOT IN (SELECT manager_id FROM employees);
```
```
 name
------
(0 rows)
```
Why: for `id = 2`, the list is `{NULL, 1, 1, NULL, 4, NULL}`; `2 <> NULL` is UNKNOWN, so the AND-chain is UNKNOWN, and the row is discarded. Correct versions:

```sql
SELECT name FROM employees
WHERE id NOT IN (SELECT manager_id FROM employees WHERE manager_id IS NOT NULL)
ORDER BY id;

SELECT e.name FROM employees e
WHERE NOT EXISTS (SELECT 1 FROM employees x WHERE x.manager_id = e.id)
ORDER BY e.id;
```
```
     name
--------------
 Alan Turing
 Grace Hopper
 Peggy Olson
 Jordan Lee
```
Positive `IN` is unaffected (UNKNOWN is discarded and TRUE matches still appear): `WHERE id IN (SELECT manager_id FROM employees)` returns Ada and Don.

**9.6 Ordering NULLs**

```sql
SELECT name, manager_id FROM employees ORDER BY manager_id, id;
```
```
     name     | manager_id
--------------+------------
 Alan Turing  |          1
 Grace Hopper |          1
 Peggy Olson  |          4
 Ada Lovelace |
 Don Draper   |
 Jordan Lee   |
```
Add `NULLS FIRST` to flip it.

**9.7 UNIQUE and NULL (and PG 15+ behavior)**

```sql
CREATE TEMP TABLE u1 (x integer UNIQUE);
INSERT INTO u1 VALUES (1), (NULL), (NULL);                 -- succeeds: 3 rows

CREATE TEMP TABLE u2 (x integer UNIQUE NULLS NOT DISTINCT); -- PostgreSQL 15+
INSERT INTO u2 VALUES (1), (NULL), (NULL);
-- ERROR:  duplicate key value violates unique constraint "u2_x_key"
-- DETAIL:  Key (x)=(null) already exists.
```

**9.8 CHECK accepts UNKNOWN; WHERE rejects it**

```sql
CREATE TEMP TABLE c (x integer CHECK (x > 0));
INSERT INTO c VALUES (NULL);   -- succeeds (UNKNOWN passes CHECK)
INSERT INTO c VALUES (-1);
-- ERROR:  new row for relation "c" violates check constraint "c_x_check"
SELECT count(*) FROM c WHERE x > 0;   -- 0: WHERE keeps only TRUE
```

**9.9 Concatenation**

```sql
SELECT 'a' || NULL AS op, concat('a', NULL) AS fn;
-- op = NULL, fn = a
```

## 10. Incorrect examples

```sql
-- 1. Comparing to NULL with =
SELECT * FROM employees WHERE manager_id = NULL;    -- always 0 rows; use IS NULL

-- 2. Assuming <> is the complement of =
SELECT name FROM employees WHERE department_id <> 1;  -- misses Jordan; use IS DISTINCT FROM

-- 3. count(col) as "number of rows"
SELECT count(manager_id) AS employees FROM employees;  -- 3, not 6

-- 4. NOT IN against a nullable subquery column (Section 5)

-- 5. Believing CHECK guarantees presence
-- CHECK (salary > 0) accepts NULL; add NOT NULL.
```

## 11. Common misconceptions

1. **"NULL is zero / empty string / false."** It is none of them; each behaves differently.
2. **"`x <> y` is the opposite of `x = y`."** Under 3VL, both can be UNKNOWN.
3. **"`count(col)` counts rows."** It counts non-NULL values.
4. **"`NOT IN` and `NOT EXISTS` are equivalent."** Not when NULLs are possible.
5. **"A NULL FK is a broken reference."** It is the legitimate encoding of an optional relationship.
6. **"UNIQUE prevents duplicate NULLs."** Not by default; version- and engine-dependent.
7. **"SQL's NULL handling is the same everywhere."** Oracle treats the empty string as NULL; other engines differ on ordering and unique behavior (Module 21). Never imply portability.
8. **"Avoiding NULL by using sentinels is cleaner."** It moves the three-way fork into silent wrong answers.

## 12. Performance and security implications

- **Performance:** NULL semantics change what a predicate means, and so what the planner can do. `x NOT IN (subquery)` has different semantics from `NOT EXISTS`, which limits the rewrites the planner may apply; the practical consequence (when it matters) is seen in `EXPLAIN` in Module 13, not assumed here. `IS NULL` can use a B-tree index; partial indexes on `IS NOT NULL` can shrink indexes (Module 12).
- **Security:** NULL in authorization logic is dangerous in the "fail open" direction when someone writes `NOT (owner_id = $1)` expecting the complement. NULL owner rows yield UNKNOWN and are *excluded* by WHERE (fail closed) but may be *included* by an application-side `!==` check. Keep access logic in one layer, test with NULL rows, and rely on RLS's fail-closed treatment of NULL (Module 17).

## 13. Connections

- Lesson 01: nullable FK = optional relationship; PK = UNIQUE + NOT NULL; `MATCH SIMPLE` ignores NULL FK columns.
- Lesson 02: "WHERE keeps only TRUE" is now precise; `EXISTS`/`NOT EXISTS` are the safe quantifier forms; set operators treat NULLs as equal; `NOT IN` NULL trap resolved.
- Lesson 04–05: DDL for `NOT NULL`/`CHECK`; `COALESCE`, `NULLIF`, `CASE`.
- Lesson 14: outer joins manufacture NULLs, and a `WHERE` on the nullable side turns a `LEFT JOIN` into an inner join.
- Module 10: NULLs interact with functional dependencies and motivate decomposition.

---

## 14. Exercises

Attempt before asking for review; nothing is marked complete until you submit.

**Beginner**
- B1. Evaluate by hand: `NULL OR TRUE`, `NULL AND FALSE`, `NOT NULL`, `NULL = NULL`, `NULL IS NULL`, `1 + NULL`.
- B2. What do `count(*)`, `count(manager_id)` and `count(DISTINCT manager_id)` return on Meridian v1, and why?
- B3. Write a query listing employees who have **no** manager, correctly.

**Predict the output**
- P1. `SELECT 2 IN (1, NULL), 2 NOT IN (1, NULL), 1 IN (1, NULL), 1 NOT IN (1, NULL);`
- P2. `SELECT avg(manager_id), sum(manager_id)::numeric / count(*) FROM employees;`
- P3. `SELECT name FROM employees WHERE department_id NOT IN (1, 2);` and the same with `OR department_id IS NULL`.
- P4. `SELECT COALESCE(NULLIF('', ''), 'n/a');`

**Query correction**
- Q1. "Employees not in Sales (including unassigned)": `SELECT name FROM employees WHERE department_id <> 2;` Fix it and explain.
- Q2. `SELECT department_id, count(*) FROM employees GROUP BY department_id;` How many groups, and what is the NULL group's count?

**Intermediate**
- I1. Write a `CHECK` on a new `terminated_on date` column so that, if present, it is not before `hired_on`. Does it accept `NULL`? Why is that what you want here?
- I2. Using the 3VL tables, prove `NOT (a AND b) = (NOT a) OR (NOT b)` for the case `a = U, b = F`.
- I3. A report does `WHERE status NOT IN (SELECT status FROM blocked_statuses)` and suddenly returns nothing after a data load. Diagnose and give two fixes.

**Schema design**
- S1. A `customers` table has `phone`, `phone_verified_at`, `phone_country`. Redesign to avoid three coordinated nullable columns, and state what constraint ensures the three facts exist together or not at all.

**Performance diagnosis**
- D1. `SELECT * FROM events WHERE processed_at IS NULL` is slow on a table where 99.9% of rows are processed. Propose an index design (concept only, we measure in Module 12) and explain why it should be small.

**Advanced**
- A1. Explain why `a = b OR (a IS NULL AND b IS NULL)` equals `a IS NOT DISTINCT FROM b`, and why using `=` in a join between two nullable key columns can lose rows.

**Expert**
- E1. Argue for or against: "Every column should be `NOT NULL` and optional facts should live in separate tables." Include cost to query complexity, join count, and what the answer says about the meaning of absence.

**Debugging challenge.** Three bugs:

```sql
SELECT department_id, count(manager_id) AS headcount
FROM employees
WHERE department_id <> 3
GROUP BY department_id;
```
(Intent: headcount per department, excluding Finance, including unassigned.)

## 15. Interview preparation

**Q1. "Why does `WHERE col = NULL` return nothing?"** Comparison with NULL yields UNKNOWN, `WHERE` keeps only TRUE. Use `IS NULL`. *Evaluates:* knows 3VL, not just the syntax rule.

**Q2. "`NOT IN` returns no rows although there should be some. Why?"** A NULL in the subquery makes `NOT IN` evaluate to UNKNOWN for every non-matching row. Use `NOT EXISTS` or filter NULLs. *Evaluates:* classic production-bug knowledge.

**Q3. "Difference between `count(*)`, `count(col)`, `count(DISTINCT col)`?"** Rows; non-null values; distinct non-null values. *Evaluates:* precision about aggregates.

**Q4. "Can a UNIQUE column hold multiple NULLs?"** By default in PostgreSQL yes; `NULLS NOT DISTINCT` (PG 15+) changes it; other engines differ. *Evaluates:* version-awareness, no false portability.

**Q5. "What is the difference between `CHECK` and `WHERE` regarding NULL?"** `CHECK` passes on UNKNOWN; `WHERE` requires TRUE. *Evaluates:* depth.

**Q6 (design). "When is a nullable column the right design?"** Optional relationships and genuinely optional single facts; otherwise prefer `NOT NULL` or a separate table, never sentinels. *Evaluates:* trade-off reasoning.

## 16. Practical challenge

HR wants **everyone not in Engineering, including people with no department**, showing the department name or `'Unassigned'`, ordered by id. Write it so it is correct if more departments or NULL departments are added later, and say which NULL pitfalls you avoided.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT e.name, COALESCE(d.name, 'Unassigned') AS dept
FROM employees e
LEFT JOIN departments d ON d.id = e.department_id
WHERE e.department_id IS DISTINCT FROM 1
ORDER BY e.id;
```
```
    name     |    dept
-------------+------------
 Don Draper  | Sales
 Peggy Olson | Sales
 Jordan Lee  | Unassigned
```
- `LEFT JOIN` keeps Jordan (an inner join would drop him; Lesson 02).
- `IS DISTINCT FROM 1` keeps NULL-department rows; `<> 1` would silently drop Jordan.
- The filter is on `e.department_id` (the left table's column). A filter on the nullable side (`d.name <> 'Engineering'`) would also discard the padded NULL row and defeat the `LEFT JOIN`.
- `COALESCE` supplies the display label only; the stored NULL stays NULL.
- Hard-coding the id `1` is for the exercise; production code would use the name or a parameter.

</details>

## 17. Key takeaways

- `NULL` marks absence of a value; it is not a value. SQL has three truth values, and `WHERE`/`HAVING`/`ON` keep only TRUE, while `CHECK` rejects only FALSE.
- Comparisons and arithmetic with NULL yield NULL/UNKNOWN. Use `IS NULL`, `IS [NOT] DISTINCT FROM`; `<>` is not the complement of `=`.
- Aggregates skip NULLs; `count(*)` ≠ `count(col)`; empty `sum` is NULL.
- `DISTINCT`, `GROUP BY` and set operators treat NULLs as equal; `=`, joins and `IN` do not.
- `NOT IN` with a NULL in the list never yields TRUE. Prefer `NOT EXISTS`.
- Default to `NOT NULL`; use nullable FKs for optional relationships; avoid sentinels; document what NULL means.
- Think in sets and grain: declare the result, check edge cases (NULL, empty, duplicates), and let the planner choose the how.

## 18. References

- PostgreSQL documentation, Comparison Functions and Operators (`IS DISTINCT FROM`, `IS NULL`): <https://www.postgresql.org/docs/current/functions-comparison.html>
- PostgreSQL documentation, Logical Operators (three-valued logic): <https://www.postgresql.org/docs/current/functions-logical.html>
- PostgreSQL documentation, Aggregate Functions: <https://www.postgresql.org/docs/current/functions-aggregate.html>
- PostgreSQL documentation, Constraints (`NOT NULL`, `CHECK`, `UNIQUE ... NULLS NOT DISTINCT`): <https://www.postgresql.org/docs/current/ddl-constraints.html>
- PostgreSQL documentation, Sorting Rows (`NULLS FIRST/LAST`): <https://www.postgresql.org/docs/current/queries-order.html>
- PostgreSQL documentation, Subquery Expressions (`IN`, `NOT IN`, `EXISTS`, `ALL`): <https://www.postgresql.org/docs/current/functions-subquery.html>
- Codd, E. F. (1970), *A Relational Model of Data for Large Shared Data Banks*, CACM 13(6). DOI: 10.1145/362384.362685
