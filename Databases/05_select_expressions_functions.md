---
layout: default
title: "Lesson 05 — SELECT Anatomy, Expressions, CASE/COALESCE/NULLIF/CAST and Logical Processing Order"
---

# Lesson 05 — SELECT Anatomy, Expressions, CASE/COALESCE/NULLIF/CAST and Logical Processing Order

**Module 2 — SQL Language Fundamentals** · Lesson 2 of 2 (closes the module)
**Prerequisites:** Lessons [01](01_database_foundations.md)–[04](04_sql_landscape_ddl_dml.md). Run the Meridian v1 script fresh before the hands-on (earlier lessons committed and rolled back different things).
**Next:** Lesson 06 — Numeric, Text and Boolean Types; Precision, Collation and Encoding (see [roadmap](00_roadmap.md)).

**Scope:** the clauses of `SELECT`, how a query is parsed and executed conceptually, the **logical processing order** and what it explains (alias visibility, `WHERE` vs `HAVING`), expressions and operators (arithmetic, string, date/time, numeric), conditional expressions (`CASE`, `COALESCE`, `NULLIF`, `GREATEST/LEAST`), `CAST` and type conversion, and a first look at `DISTINCT`, `ORDER BY`, `LIMIT`/`FETCH`. Filtering depth (`LIKE`, `BETWEEN`, `IN`, precedence) is Lesson 09; sorting/pagination depth is Lesson 10; types in depth are Module 3.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

---

## 0. Retrieval warm-up

1. Which statement families does `INSERT ... RETURNING` combine, and what does an error inside a transaction block do? (Lesson 04)
2. What does `WHERE` keep, TRUE only or TRUE and UNKNOWN? What does `CHECK` accept? (Lesson 03)
3. `SELECT DISTINCT` corresponds to which algebra operator, and why is plain `SELECT` not it? (Lesson 02)
4. Why does `'a' || NULL` yield NULL while `concat('a', NULL)` yields `a`? (Lesson 03)

## 1. Intuition

`SELECT` does not "loop over a table." It describes a **new relation** derived from existing ones: which rows (`WHERE`), which computed columns (the select list), in what grouping, and finally how to present it (`ORDER BY`, `LIMIT`). The mental trap for programmers is reading the clauses top to bottom as steps. They are not executed in the order written. Understanding the *logical order* removes most "why can't I use this alias here?" confusion and is the foundation for grouping (Module 5), joins (Module 6) and windows (Module 8).

## 2. Anatomy of SELECT

```sql
[ WITH cte_name AS (...) ]                      -- named subqueries         (Lesson 17)
SELECT [ DISTINCT | DISTINCT ON (...) ]
       expression [ [AS] output_name ], ...     -- the select list
[ FROM  source [ [AS] alias ] [ join ... ] ]    -- relations to combine
[ WHERE condition ]                             -- row filter
[ GROUP BY expression, ... ]                    -- form groups               (Lesson 11)
[ HAVING condition ]                            -- group filter
[ WINDOW name AS (...) ]                        -- named windows             (Lesson 19)
[ UNION | INTERSECT | EXCEPT ... ]              -- set operators              (Lesson 02)
[ ORDER BY expression [ASC|DESC] [NULLS FIRST|LAST], ... ]
[ LIMIT n ] [ OFFSET m ]  |  [ OFFSET m ROWS ] [ FETCH FIRST n ROWS { ONLY | WITH TIES } ]
[ FOR UPDATE | FOR SHARE ... ]                  -- row locking              (Lesson 42)
```
`FROM` is optional in PostgreSQL: `SELECT 1 + 1;` returns a one-row relation (a *table with no FROM* is conceptually a relation with one empty tuple). `WITH TIES` is **[PG 13+]**; `LIMIT` is **[PG]** (and common elsewhere), `FETCH FIRST` is **[Standard]**.

## 3. How a SELECT is parsed and executed (conceptual)

| Stage | What happens | Typical errors raised here |
|---|---|---|
| Lexing / parsing | Text → tokens → a raw parse tree by grammar only (no knowledge of your tables) | `syntax error at or near "FORM"` |
| Analysis | Names resolved against the catalogs; types and operators resolved; privileges checked; `*` expanded; query tree built | `column "annual" does not exist`, `operator does not exist: text + integer`, `permission denied` |
| Rewrite | Views expanded, rules applied | (rare) |
| Planning | Cost-based choice of scans/joins/order from many equivalent plans (Lesson 02, Section 8) | none, but may **fold constants**, evaluating pure expressions early |
| Execution | A tree of nodes pulls rows upward; expressions evaluated per row | `division by zero`, `invalid input syntax for type integer`, constraint violations |

Practical classification: a *syntax* error means the grammar failed; a *does not exist / cannot match types* error means analysis failed; a *division by zero / out of range* error comes from evaluating a value. You will see this progression again in `EXPLAIN` (Module 13). PostgreSQL source layout mirrors this (`src/backend/parser`, `rewrite`, `optimizer`, `executor`), useful if you ever read the code.

## 4. Logical processing order

Written order: `SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT`.
**Logical evaluation order:**

```
1. FROM (and JOINs)         build the input relation (cartesian/joins, Lesson 02)
2. WHERE                    keep rows where predicate is TRUE
3. GROUP BY                 partition remaining rows into groups
4. HAVING                   keep groups where predicate is TRUE
5. Window functions         computed over the result of steps 1–4        (Module 8)
6. SELECT list              compute output expressions, assign aliases
7. DISTINCT                 remove duplicate output rows
8. Set operators            UNION / INTERSECT / EXCEPT combine results
9. ORDER BY                 sort (may refer to output names)
10. LIMIT / OFFSET / FETCH  truncate
```
This is a **logical model of meaning**, not an implementation. The planner reorders physical work freely (pushes filters down, uses indexes to avoid sorting, stops early on `LIMIT`) as long as results equal what this order would give.

### Consequences you can derive from the order

| Observation | Explanation |
|---|---|
| An alias defined in `SELECT` cannot be used in `WHERE` or `HAVING` | Those run *before* step 6 |
| `ORDER BY` can use an alias | It runs *after* step 6 |
| `GROUP BY` accepts an output alias **[PG]** (not standard) | Convenience extension; an input column name wins if ambiguous |
| An alias cannot be used in another expression of the same select list | No left-to-right visibility; compute in a subquery/CTE or repeat the expression |
| `ORDER BY alias + 1` fails; `ORDER BY alias` works **[PG]** | An output name is allowed only as a bare name, not inside an expression |
| `WHERE` filters rows, `HAVING` filters groups | Steps 2 vs 4; aggregates cannot appear in `WHERE` because groups do not exist yet |
| `SELECT DISTINCT` + `ORDER BY` needs the ordered expression in the select list | Duplicates are removed (step 7) before sorting (step 9) |
| `LIMIT` without `ORDER BY` returns an arbitrary subset | Step 9 did not define an order |

**Evaluation order inside expressions is *not* guaranteed.** `a AND b` / `a OR b` are not required to short-circuit left to right; the planner may evaluate cheaper conditions first. Do not put a guard and the guarded expression in the same `AND` and expect the guard to protect (`WHERE x <> 0 AND 10/x > 1` may still error). `CASE` evaluates branches in order and is the tool for guarding, with the caveat that *constant* subexpressions may be folded at plan time. Rule: **make expressions safe in themselves** (e.g., `NULLIF`, see 6.3) rather than depending on evaluation order.

## 5. The select list and expressions

### 5.1 Select list rules

- `*` expands to all columns **in table order**; `t.*` to one table's columns. In application code and views prefer an **explicit column list**: adding a column then does not change result shape, wide columns are not shipped needlessly, and index-only scans (Module 12) become possible only when you ask for covered columns.
- **Aliases:** `expr AS name`. `AS` is optional but write it (a missing comma then silently becomes an alias: `SELECT id name FROM t` aliases `id` as `name`). Aliases containing spaces or capitals need double quotes and then must always be quoted by consumers.
- Every select-list item is an **expression** evaluated once per row (or per group). A bare column, a literal, an operator expression, a function call, a `CASE`, a subquery returning one value are all expressions.
- Table aliases (`FROM employees e`) shorten names and are mandatory for self-joins (Lesson 02).
- Duplicate output names are allowed in a plain query but break `ORDER BY name` (ambiguous) and any client that maps results by name.

### 5.2 Operators and their types

| Group | Operators | Notes |
|---|---|---|
| Arithmetic | `+ - * / % ^` (and `div` via functions) | `integer / integer` **truncates toward zero** |
| Comparison | `= <> != < > <= >=`, `BETWEEN`, `IN`, `LIKE`/`ILIKE` **[PG]**, `IS [NOT] NULL`, `IS [NOT] DISTINCT FROM` | `!=` is accepted and equals `<>` ([Standard] is `<>`) |
| Logical | `AND OR NOT` | Three-valued (Lesson 03). Precedence: `NOT` > `AND` > `OR` |
| String | `\|\|`, `LIKE`, `~` (regex) **[PG]** | `\|\|` with NULL → NULL |
| Date/time | `+`, `-` with intervals/integers; `date - date` → integer days | Lesson 07 |

Selected scalar functions you will use constantly (full catalogs in the documentation, linked below):

| Family | Examples |
|---|---|
| Numeric | `abs`, `round(x, n)`, `trunc`, `ceil`, `floor`, `mod`, `power`, `sqrt`, `greatest`, `least` |
| String | `length`, `lower`, `upper`, `trim`, `substring(s FROM i FOR n)`, `left`, `right`, `position(sub IN s)`, `replace`, `split_part`, `concat`, `format` |
| Date/time | `current_date`, `now()`, `extract(field FROM x)`, `date_trunc('month', x)`, `age(a, b)`, `make_date` |

Two precision notes: `round(numeric, n)` rounds ties **away from zero**; `round(double precision)` uses the platform's rounding, in practice usually to-nearest-even (Module 3). And `integer / integer` is integer division: `7 / 2 = 3`, `-7 / 2 = -3` (toward zero), `-7 % 2 = -1`. Force fractional division with a numeric operand: `7 / 2.0`.

### 5.3 Date and time: first contact

`current_date` (a `date`), `now()` / `current_timestamp` (timestamptz, **fixed for the whole transaction**), `clock_timestamp()` (real current time). `date + integer` adds days; `date - date` returns days as an integer; `timestamp - timestamp` returns an `interval`. Time zones and the traps they create are Lesson 07; here, just remember that "now" is *transaction time* in PostgreSQL.

## 6. Conditional expressions

### 6.1 CASE [Standard]

```sql
CASE WHEN cond1 THEN r1 WHEN cond2 THEN r2 ... [ELSE rN] END         -- searched
CASE expr WHEN v1 THEN r1 WHEN v2 THEN r2 ... [ELSE rN] END          -- simple (uses =)
```
- First branch whose condition is **TRUE** wins (UNKNOWN and FALSE skip). Missing `ELSE` yields **NULL**, not an error.
- All result expressions are coerced to a **single common type**; incompatible branches fail at analysis (`CASE types integer and text cannot be matched`).
- The simple form uses `=`, so `CASE x WHEN NULL THEN ...` **never matches** (Lesson 03). Use the searched form with `IS NULL`.
- It is the standard tool to pivot/branch logic *inside* a query (and, with aggregates, for conditional aggregation in Lesson 12).

### 6.2 COALESCE [Standard]

`COALESCE(a, b, c)` returns the first non-NULL argument and **evaluates only as far as needed**. Arguments must unify to one type. Use it to supply display defaults or to fold NULL into a computation. It does not change stored data.

### 6.3 NULLIF [Standard]

`NULLIF(a, b)` returns NULL when `a = b`, else `a`. Two idioms:

- **Division guard:** `x / NULLIF(y, 0)` yields NULL instead of an error.
- **Sentinel cleanup:** `NULLIF(trim(phone), '')` converts empty strings to NULL (Lesson 03, the sentinel problem).

### 6.4 GREATEST / LEAST [PG deviation]

Return the largest/smallest argument. **In PostgreSQL, NULL arguments are ignored** and the result is NULL only if all arguments are NULL, which differs from several other engines and from a strict reading of the standard (documented by PostgreSQL). Another portability trap.

## 7. CAST and type conversion

Forms: `CAST(expr AS type)` **[Standard]**, `expr::type` **[PG]**, and typed literals `DATE '2024-01-01'`, `INTERVAL '1 day'`.

Concepts (deep dive in Lesson 08):

- **Explicit cast** you write; **implicit coercion** the engine inserts. PostgreSQL is deliberately stricter than some engines: `integer → numeric` is implicit, but `text → integer` is not.
- **Unknown-typed literals:** a bare `'5'` has type *unknown* and adapts to context (`SELECT '5' + 3` yields `8`), but a value already typed `text` does not (`SELECT '5'::text + 3` fails). A parameter without a type is also "unknown" until the planner resolves it, which matters for prepared statements (Module 13).
- Casts can **fail at runtime** (`'abc'::int`), **round** (`3.7::int` is `4`, since numeric→integer rounds, while `trunc(3.7)` is `3`) or **overflow** (`3000000000::int` is out of range).
- Casting a *column* in a `WHERE` (`WHERE salary::int = 100000`) usually makes an index on `salary` unusable (the expression differs from the indexed one); this "sargability" principle is Module 12.

---

## 8. Hands-on (fresh Meridian v1)

**8.1 No FROM, integer vs numeric arithmetic**

```sql
SELECT 7 / 2 AS int_div, 7 / 2.0 AS num_div, 7 % 2 AS rem,
       -7 / 2 AS neg_div, -7 % 2 AS neg_rem;
```
```
 int_div |      num_div       | rem | neg_div | neg_rem
---------+--------------------+-----+---------+---------
       3 | 3.5000000000000000 |   1 |      -3 |      -1
```
Integer division truncates toward zero, and `%` takes the sign of the dividend. Predict these before running them.

**8.2 Alias visibility and the processing order**

```sql
SELECT name, salary * 12 AS annual FROM employees WHERE annual > 1000000;
-- ERROR:  column "annual" does not exist

SELECT name, salary * 12 AS annual FROM employees WHERE salary * 12 > 1000000 ORDER BY annual DESC;
```
```
     name     |   annual
--------------+------------
 Ada Lovelace | 1800000.00
 Grace Hopper | 1680000.00
 Alan Turing  | 1560000.00
 Don Draper   | 1320000.00
 Peggy Olson  | 1080000.00
(5 rows)
```
`WHERE` cannot see `annual` (the select list has not been computed yet), but `ORDER BY` can. Jordan (70000 × 12 = 840,000) is the only employee excluded.

**8.3 CASE bands**

```sql
SELECT name, salary,
       CASE WHEN salary >= 140000 THEN 'senior'
            WHEN salary >= 100000 THEN 'mid'
            ELSE 'junior' END AS band
FROM employees ORDER BY id;
```
```
     name     |  salary   |  band
--------------+-----------+--------
 Ada Lovelace | 150000.00 | senior
 Alan Turing  | 130000.00 | mid
 Grace Hopper | 140000.00 | senior
 Don Draper   | 110000.00 | mid
 Peggy Olson  |  90000.00 | junior
 Jordan Lee   |  70000.00 | junior
```
Branch order matters: `>= 100000` alone would also be true for 150000, so the more restrictive test comes first.

**8.4 Strings and dates**

```sql
SELECT upper(name) AS up, length(name) AS len, left(name, 3) AS l3,
       position(' ' IN name) AS space_at, split_part(email, '@', 1) AS handle
FROM employees WHERE id = 1;
-- up = ADA LOVELACE, len = 12, l3 = Ada, space_at = 4, handle = ada

SELECT name, extract(year FROM hired_on)::int AS hired_year FROM employees ORDER BY id;
-- 2019, 2020, 2021, 2018, 2022, 2023

SELECT DATE '2024-03-01' - DATE '2024-02-01' AS days;   -- 29 (2024 is a leap year)
SELECT date_trunc('month', DATE '2024-03-15');          -- 2024-03-01 00:00:00 (a timestamp)
```

**8.5 NULLIF, COALESCE and CASE with NULL**

```sql
SELECT 10 / 0;                       -- ERROR:  division by zero
SELECT 10 / NULLIF(0, 0) AS guarded; -- NULL
SELECT COALESCE(NULL, NULL, 'x');    -- x
SELECT CASE NULL WHEN NULL THEN 'match' ELSE 'no match' END;   -- no match  (simple CASE uses =)
SELECT CASE WHEN NULL IS NULL THEN 'match' ELSE 'no match' END; -- match
SELECT greatest(1, NULL, 3), least(NULL, NULL);                 -- 3, NULL  [PG: NULLs ignored]
```

**8.6 Casting**

```sql
SELECT '5' + 3;                 -- 8      (unknown literal adapts)
SELECT '5'::text + 3;
-- ERROR:  operator does not exist: text + integer
-- HINT:  No operator matches the given name and argument types. You might need to add explicit type casts.
SELECT 'abc'::int;
-- ERROR:  invalid input syntax for type integer: "abc"
SELECT 3.7::int AS cast_rounds, trunc(3.7) AS trunc;   -- 4, 3
SELECT 3000000000::int;
-- ERROR:  integer out of range
SELECT 0.1::float8 + 0.2::float8 = 0.3::float8 AS float_eq,
       0.1::numeric + 0.2::numeric = 0.3::numeric AS numeric_eq;   -- f, t   (Module 3)
```

**8.7 Order, LIMIT and DISTINCT**

```sql
SELECT name, salary FROM employees ORDER BY salary DESC LIMIT 3;
```
```
     name     |  salary
--------------+-----------
 Ada Lovelace | 150000.00
 Grace Hopper | 140000.00
 Alan Turing  | 130000.00
```
Add a unique tie-breaker (`ORDER BY salary DESC, id`) whenever salaries could tie, otherwise two runs may legally return different rows at the cut-off (Lesson 10). `SELECT DISTINCT department_id FROM employees ORDER BY department_id;` returns 1, 2, then NULL (NULL sorts last ascending in PostgreSQL).

**8.8 Look at a plan (no numbers to memorize)**

```sql
EXPLAIN SELECT name FROM employees WHERE salary > 100000;
```
You should see a `Seq Scan on employees` node with a `Filter: (salary > '100000'::numeric)` line. Cost numbers vary by statistics and version; what matters is recognizing the node. On six rows a sequential scan is the correct choice, not a defect (Module 13).

## 9. Incorrect examples

```sql
-- 1. Alias in WHERE/HAVING (Section 4)
-- 2. SELECT * in application queries: brittle shape, wasted I/O, blocks index-only scans.
-- 3. Mixed types in COALESCE/CASE
SELECT name, COALESCE(manager_id, 'top-level') FROM employees;
-- ERROR:  invalid input syntax for type integer: "top-level"   (fix: manager_id::text)
-- 4. Unguarded division / assuming AND short-circuits
SELECT salary / (manager_id - 1) FROM employees;     -- ERROR: division by zero for rows where manager_id = 1
-- 5. Selecting a non-grouped column
SELECT department_id, name FROM employees GROUP BY department_id;
-- ERROR:  column "employees.name" must appear in the GROUP BY clause or be used in an aggregate function
-- 6. Missing comma turns a column into an alias
SELECT id name FROM employees;                       -- one column, id aliased as "name"
-- 7. Integer division where fractions were intended
SELECT 1 / 3;                                        -- 0
```

## 10. Common misconceptions

1. **"SELECT executes top to bottom."** Logical order differs (Section 4).
2. **"I can reuse an alias anywhere."** Only after the select list is computed: `ORDER BY` (bare name) and, in PostgreSQL, `GROUP BY`.
3. **"`AND` short-circuits so my guard is safe."** No evaluation-order guarantee outside `CASE`.
4. **"`LIMIT 1` returns the 'first' row."** Only with a deterministic `ORDER BY`.
5. **"`SELECT *` is harmless."** It couples code to table shape and costs I/O.
6. **"A cast is free."** It can fail, change values, or defeat an index.
7. **"`now()` advances while a transaction runs."** It is fixed at transaction start; use `clock_timestamp()` for wall time.
8. **"`COALESCE` changes the data."** It changes only the result of the expression.
9. **"`greatest()` behaves the same everywhere."** NULL handling differs across engines (Module 21).

## 11. Performance and security implications

- **Performance:** the select list determines how much data leaves the executor and whether an index-only scan is possible; computing expressions per row is usually cheap relative to I/O but not free (especially with volatile functions or heavy casts); expressions on indexed columns inside predicates can prevent index use; `DISTINCT`, `ORDER BY` without a supporting index, and large `OFFSET` add work that scales with input size. We prove any such claim with `EXPLAIN (ANALYZE, BUFFERS)` in Module 13, never by assumption.
- **Security:** `ORDER BY`, column lists and table names are **identifiers**, which cannot be bound as parameters. Passing a user-supplied sort field into the SQL string is injection; validate against an allowlist and map to fixed fragments in code (Module 17, Module 20). Verbose errors (`column ... does not exist`) can leak schema; handle them server-side.

## 12. Connections

- Lesson 02: the select list is projection, `WHERE` is selection, `DISTINCT` is set projection; the logical order is the evaluation order of the algebra tree plus extensions.
- Lesson 03: `CASE`, `COALESCE`, `NULLIF`, `GREATEST` are the toolkit for NULL handling; `WHERE` keeps only TRUE.
- Lesson 04: `RETURNING` and `INSERT ... SELECT` reuse everything here.
- Next: Module 3 deepens every type that appeared in a cast. Module 5 uses the logical order for `GROUP BY`/`HAVING`; Module 6 for join placement of filters; Module 8 for the window step.

---

## 13. Exercises

Attempt first; nothing is marked complete until you submit.

**Beginner**
- B1. List the logical evaluation order of a `SELECT` with `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY`, `LIMIT`.
- B2. Why does `SELECT salary * 12 AS annual FROM employees WHERE annual > 1000000` fail?
- B3. Write a query returning each employee's `name` upper-cased and the length of the email.

**Predict the output** (write answers first)
- P1. `SELECT 7 / 2, 7 / 2.0, -7 / 2, -7 % 2, 2 ^ 3;`
- P2. `SELECT COALESCE(NULL::int, 0) + 5, NULLIF(5, 5) IS NULL, greatest(1, NULL, 3);`
- P3. `SELECT CASE WHEN NULL THEN 'a' WHEN FALSE THEN 'b' END;` and with `ELSE 'z'` added.
- P4. `SELECT 3.5::int, 2.5::int, round(2.5), round(2.5::float8), trunc(-3.7);` (state which results depend on type/platform).

**Query correction**
- Q1. Fix: `SELECT name, salary/12 AS monthly FROM employees WHERE monthly > 10000 ORDER BY monthly + 1;` (two defects).
- Q2. Fix: `SELECT name, CASE manager_id WHEN NULL THEN 'top' ELSE 'managed' END FROM employees;`

**Intermediate**
- I1. Produce a column `tenure_band` from `hired_on` relative to the fixed date `DATE '2025-01-01'`: `'<2y'`, `'2-5y'`, `'5y+'`. Justify boundary inclusivity and how you would verify the edges.
- I2. Rewrite `SELECT * FROM employees` in a way that is safe for an API response. List three reasons it is better.
- I3. Explain, with the processing order, why `SELECT DISTINCT department_id FROM employees ORDER BY name` is rejected.

**Schema/design flavored**
- S1. You store phone numbers where missing values were historically `''`, `'N/A'` or NULL. Write the expression that normalizes all three to NULL without altering the table, then describe the migration and constraint that would prevent the sentinels from returning.

**Performance diagnosis**
- D1. Two queries return the same rows: `WHERE salary::int = 100000` and `WHERE salary = 100000`. Explain which might prevent use of a B-tree index on `salary` and why, and design the `EXPLAIN` experiment (you will run it in Module 13).

**Advanced**
- A1. Construct a query where `WHERE x <> 0 AND 10 / x > 1` can raise `division by zero` although a guard is present, then fix it in two different ways (`CASE` and `NULLIF`).

**Expert**
- E1. Argue whether `GREATEST` ignoring NULLs is a defect or a design choice. Give a business scenario where each semantics is the right one and write the portable expression that forces "NULL if any argument is NULL."

**Debugging challenge.** Find four problems:

```sql
SELECT id name, salary/12 monthly, CASE WHEN salary > 100000 THEN 'high' END AS band
FROM employees
WHERE band = 'high' OR monthly > 8000
ORDER BY 5;
```

## 14. Interview preparation

**Q1. "In what order does SQL evaluate a SELECT, and why can't I use a column alias in WHERE?"** `FROM → WHERE → GROUP BY → HAVING → window → SELECT → DISTINCT → ORDER BY → LIMIT`; aliases are created at the select step, after `WHERE`. *Evaluates:* model of execution semantics.

**Q2. "`WHERE` vs `HAVING`?"** Row filter before grouping vs group filter after aggregation; aggregates cannot be used in `WHERE`. Filtering early reduces work. *Evaluates:* grouping understanding.

**Q3. "How would you guard against division by zero?"** `NULLIF(denominator, 0)` (result NULL) or `CASE`; not reliance on `AND` order. *Evaluates:* knows evaluation order is not guaranteed.

**Q4. "What does `CASE` return when no branch matches and there is no ELSE?"** NULL. *Evaluates:* attention to NULL.

**Q5. "Why avoid `SELECT *` in production code?"** Shape coupling, extra I/O and network, TOAST detoasting, blocks index-only scans, surprises after `ALTER TABLE`. *Evaluates:* production judgment.

**Q6. "`COALESCE` vs `NULLIF` vs `CASE`?"** First non-NULL; NULL on equality; general branching; each is a conditional expression with type unification. *Evaluates:* practical fluency.

## 15. Practical challenge

Write a "people directory" query for employees **hired before 2022-01-01**, ordered by hire date, with columns: `name`, `handle` (email local part), `hired_year` (integer), `band` (as in 8.3), and `reports_to` (manager id as text or `'top-level'`). Then explain which clause computes each column in the logical order, and say what would break if `reports_to` were `COALESCE(manager_id, 'top-level')`.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT name,
       split_part(email, '@', 1)            AS handle,
       extract(year FROM hired_on)::int     AS hired_year,
       CASE WHEN salary >= 140000 THEN 'senior'
            WHEN salary >= 100000 THEN 'mid'
            ELSE 'junior' END               AS band,
       COALESCE(manager_id::text, 'top-level') AS reports_to
FROM employees
WHERE hired_on < DATE '2022-01-01'
ORDER BY hired_on;
```
```
     name     | handle | hired_year |  band  | reports_to
--------------+--------+------------+--------+------------
 Don Draper   | don    |       2018 | mid    | top-level
 Ada Lovelace | ada    |       2019 | senior | top-level
 Alan Turing  | alan   |       2020 | mid    | 1
 Grace Hopper | grace  |       2021 | senior | 1
```
Logical order: `FROM employees` → `WHERE hired_on < ...` (can't use select aliases) → select list computes all five expressions (aliases created here) → `ORDER BY hired_on` (an input column, legal even though not selected, since no `DISTINCT`) . Peggy (2022-02-20) and Jordan (2023) are filtered out by `WHERE` before the select list is evaluated.
`COALESCE(manager_id, 'top-level')` fails before reading any row: `invalid input syntax for type integer: "top-level"`. The bare literal has no type yet, so PostgreSQL tries to read it as the other branch's type, `integer`. With a value already typed as text (`'top-level'::text`) the message is `COALESCE types integer and text cannot be matched`. Either way, the branches must unify to one type, so cast the integer to `text` first (the result column is then text, and any numeric meaning of the manager id is lost; keep the numeric column if you need to join on it).

</details>

## 16. Key takeaways

- A `SELECT` defines a relation. Clause order as written ≠ logical order: `FROM → WHERE → GROUP BY → HAVING → window → SELECT → DISTINCT → ORDER BY → LIMIT`. Aliases exist only from the select step on.
- Inside expressions, evaluation order is **not** guaranteed outside `CASE`; make expressions safe (`NULLIF`), do not rely on `AND` order.
- `integer / integer` truncates; casts can round, fail, overflow and defeat indexes. PostgreSQL's strict typing is a feature.
- `CASE` (no `ELSE` → NULL), `COALESCE` (first non-NULL), `NULLIF` (NULL on equality), `GREATEST/LEAST` (NULLs ignored in PostgreSQL) are the conditional toolkit; branches must unify types.
- Prefer explicit select lists; identifiers cannot be parameters, so allowlist dynamic sorts.
- Errors map to stages: syntax (parser), names/types (analysis), values (execution).
- Verify every expected output by computation, including the ones printed in lessons.

## 17. References

- PostgreSQL documentation, `SELECT` (syntax and processing notes): <https://www.postgresql.org/docs/current/sql-select.html>
- PostgreSQL documentation, Queries: <https://www.postgresql.org/docs/current/queries.html>
- PostgreSQL documentation, Value Expressions (including evaluation order): <https://www.postgresql.org/docs/current/sql-expressions.html>
- PostgreSQL documentation, Conditional Expressions (`CASE`, `COALESCE`, `NULLIF`, `GREATEST`, `LEAST`): <https://www.postgresql.org/docs/current/functions-conditional.html>
- PostgreSQL documentation, Mathematical Functions and Operators: <https://www.postgresql.org/docs/current/functions-math.html>
- PostgreSQL documentation, String Functions and Operators: <https://www.postgresql.org/docs/current/functions-string.html>
- PostgreSQL documentation, Date/Time Functions and Operators: <https://www.postgresql.org/docs/current/functions-datetime.html>
- PostgreSQL documentation, Type Conversion: <https://www.postgresql.org/docs/current/typeconv.html>
- PostgreSQL documentation, Using `EXPLAIN`: <https://www.postgresql.org/docs/current/using-explain.html>
