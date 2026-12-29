---
layout: default
title: "Lesson 06 — Numeric, Text and Boolean Types; Precision, Collation and Encoding"
---

# Lesson 06 — Numeric, Text and Boolean Types; Precision, Collation and Encoding

**Module 3 — Data Types and Type Systems** · Lesson 1 of 3
**Prerequisites:** Lessons [01](01_database_foundations.md)–[05](05_select_expressions_functions.md) (especially casts and type unification in Lesson 05). Run Meridian v1 fresh.
**Next:** Lesson 07 — DATE/TIME/TIMESTAMP/TIMESTAMPTZ/INTERVAL and Time Zone Pitfalls (see [roadmap](00_roadmap.md)).

**Scope:** integer, `numeric`, floating-point, character, text and boolean types; precision and scale; overflow and rounding; `char`/`varchar`/`text`; collations; character encoding; how each choice affects correctness, storage, indexing and performance. Dates/times are Lesson 07; UUID, JSON, arrays, enums, binary and coercion rules are Lesson 08.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

---

## 0. Retrieval warm-up

1. What does `3.7::int` return, and what does `trunc(3.7)` return? (Lesson 05)
2. Why does `'5'::text + 3` fail while `'5' + 3` works?
3. A `CHECK (x > 0)` is given `NULL`. Accepted or rejected? Why? (Lesson 03)
4. Which clause can see a select-list alias: `WHERE` or `ORDER BY`? (Lesson 05)

## 1. Intuition

A type is more than a label on a column. It fixes four things at once:

1. **The domain**, the set of values that can exist (Lesson 01: a SQL type approximates a relational domain).
2. **The representation**, how many bytes, fixed or variable, which affects storage, memory, cache behavior and index size.
3. **The operators and functions** defined on it, including how comparison and ordering work (which decides what an index can do).
4. **The semantics**, such as exactness, rounding, and overflow, which decide whether your numbers are *correct*.

Picking `float` for money, `varchar(255)` "because that's what we always use," or `int` for an id on a table that will exceed 2.1 billion rows are not style choices; they are correctness and migration-cost decisions. PostgreSQL is strongly typed and does little silent coercion (Lesson 05), so type errors surface early; that strictness is your ally.

## 2. Integer types

| Type | Size | Range | Standard name |
|---|---|---|---|
| `smallint` | 2 bytes | −32,768 … 32,767 | SMALLINT |
| `integer` (`int`) | 4 bytes | −2,147,483,648 … 2,147,483,647 | INTEGER |
| `bigint` | 8 bytes | −9,223,372,036,854,775,808 … 9,223,372,036,854,775,807 | BIGINT |

- **PostgreSQL has no unsigned integers [PG].** Use a wider type or a `CHECK (x >= 0)`.
- **Overflow is an error, not wraparound**: `SELECT 2147483647 + 1;` → `ERROR: integer out of range`. (Contrast with languages and engines that wrap silently.)
- Typing of literals: `1` is `integer`, a literal that does not fit becomes `bigint`, and one that does not fit `bigint` becomes `numeric`.
- **Choosing a key type.** An `integer` identity key tops out at ~2.1 billion. Changing the type of a key later means rewriting a table and every referencing foreign key (Lesson 04: `ALTER COLUMN TYPE` rewrites and locks). For any table that could plausibly grow large (events, orders, logs) default to `bigint`; use `integer` only when the bound is real and small. The cost difference is 4 bytes per row and per index entry, a decision to make with measurements for huge tables (Module 12).
- `serial`, `bigserial`, `smallserial` are legacy **[PG]** shorthand for an integer column with a sequence default. Prefer `GENERATED ... AS IDENTITY` **[Standard]** (Lesson 01). Both are covered under sequences in Lesson 28.

## 3. Exact numbers: `numeric`

`numeric(p, s)` (alias `decimal`) stores **exact** decimal values: `p` = total significant digits (precision), `s` = digits after the decimal point (scale). `numeric(10,2)` holds up to `99,999,999.99`.

- Arbitrary-precision implementation, so very large `p` is allowed (documented limits are far beyond practical use). Unconstrained `numeric` stores whatever you give it.
- **On assignment, scale is rounded; precision is enforced.** Rounding is half away from zero: `100000.005` stored in `numeric(10,2)` becomes `100000.01`. A value that needs more integer digits than `p − s` fails: `ERROR: numeric field overflow` with a `DETAIL` saying the value must round to an absolute value less than 10^(p−s).
- `numeric` arithmetic is exact within its scale rules and **slower and larger** than integers and floats (software arithmetic, variable-length storage). Use it where exactness matters and measure before trading it away.
- Special values: `NaN` is supported; **[PG 14+]** also `Infinity`. **[PG 15+]** scale may be negative (rounding to tens/hundreds).

### Money

Binary floating point cannot represent most decimal fractions exactly; money needs exactness. Two sound designs:

| Design | Pros | Cons |
|---|---|---|
| `numeric(p, 2)` (or the currency's minor-unit scale) | Readable, exact | Variable-width; you still choose rounding rules explicitly |
| Integer minor units (`bigint amount_cents`) | Fast, compact, exact | Conversion/format code everywhere; per-currency exponents (JPY 0, KWD 3) must be handled |

PostgreSQL's `money` type is locale-dependent in input/output and best avoided for application data. Whichever you choose, **decide the rounding policy once** (when to round, half-up vs half-even, per line vs per total); the database will not decide it for you, and `sum(round(x))` ≠ `round(sum(x))`.

## 4. Floating point: `real` and `double precision`

| Type | Size | Precision (approx.) | Alias |
|---|---|---|---|
| `real` | 4 bytes | 6 decimal digits | `float4` |
| `double precision` | 8 bytes | 15 decimal digits | `float8` |

IEEE 754 binary floating point: fast, compact, **inexact** for most decimal fractions.

```sql
SELECT 0.1::float8 + 0.2::float8 AS f, 0.1::numeric + 0.2::numeric AS n;
```
```
          f          |  n
---------------------+-----
 0.30000000000000004 | 0.3
```
- Never compare floats with `=` for computed values; compare with a tolerance or use `numeric`.
- Large + small loses the small: `(1e16::float8 + 1) - 1e16::float8` is `0`.
- **Summation is order-dependent** (floating addition is not associative), so the same `sum(x)` over the same rows can differ between plans or runs in the last digits. For reproducible totals use `numeric`.
- Special values `NaN`, `Infinity`; PostgreSQL treats `NaN = NaN` as **true** and sorts `NaN` above everything, deliberately deviating from raw IEEE comparison so that indexes and sorting work.
- Good fits: measurements, scientific values, statistics, ML features, where tolerance is inherent. Bad fits: money, quantities that must reconcile exactly.
- Output uses the shortest representation that round-trips **[PG 12+]**.

### Literal typing (verify with `pg_typeof`)

```sql
SELECT pg_typeof(1) AS t_int, pg_typeof(1.5) AS t_dec, pg_typeof(1e3) AS t_exp, pg_typeof(3000000000) AS t_big;
```
```
  t_int  |  t_dec  |  t_exp  | t_big
---------+---------+---------+--------
 integer | numeric | numeric | bigint
```
A decimal point or exponent makes a literal `numeric`, not float. Floating-point values require an explicit cast or a float-typed column.

### Choosing numeric types (cheat sheet)

| Need | Type |
|---|---|
| Counters, ids, quantities (whole) | `integer`, or `bigint` if it can grow |
| Currency, tax, anything audited | `numeric(p,s)` or integer minor units |
| Measurements, ratios, scientific | `double precision` |
| Very large exact values | `numeric` |

## 5. Character types

| Type | Meaning | Notes |
|---|---|---|
| `text` | Variable length, no declared limit | **[PG]** (not in the standard). Practical limit about 1 GB per value |
| `varchar(n)` / `character varying(n)` | Variable length, **at most n characters** | **[Standard]** |
| `varchar` (no n) | Same as `text` in PostgreSQL | |
| `char(n)` / `character(n)` | **Blank-padded** to exactly n characters | **[Standard]**; trailing spaces insignificant in comparison |

Facts to internalize:

- **In PostgreSQL, `text`, `varchar` and `varchar(n)` have no performance difference** in storage or speed beyond the length check; `char(n)` is *not* faster (the documentation says it is usually slower because of padding). Do **not** use `char(n)` except for genuinely fixed-width standardized codes, and even then prefer `text` + `CHECK`.
- `n` counts **characters, not bytes** (in a multibyte encoding, Section 8). Use `char_length()` for characters and `octet_length()` for bytes.
- **`varchar(n)` is a constraint in disguise.** Use it when a real business or protocol limit exists; otherwise `text` avoids artificial limits (`varchar(255)` is folklore from engines where it mattered). Changing `n` later is an `ALTER`; increasing the limit is cheap in recent PostgreSQL, decreasing it requires validating all rows (Lesson 04: check the exact cost for your version).
- **Over-limit values: assignment errors, explicit cast truncates.**

```sql
SELECT 'abcdef'::varchar(3);                    -- abc   (explicit cast truncates silently)
CREATE TEMP TABLE v (c varchar(3));
INSERT INTO v VALUES ('abcdef');
-- ERROR:  value too long for type character varying(3)
```
- `char(n)` quirks: `length('ab'::char(5))` is `2` (trailing spaces not counted) but `octet_length('ab'::char(5))` is `5`; casting to `text` strips the padding. Mixed `char`/`text` comparisons surprise people.
- Empty string `''` is a value and is **not** NULL in PostgreSQL (Oracle treats it as NULL; Module 21). Do not use `''` as a "missing" sentinel (Lesson 03).
- Long values are compressed and/or moved out of line automatically (**TOAST**, Module 16); you do not manage that, but very wide text columns in `SELECT *` have a real cost.

## 6. Boolean

`boolean` has three states: `TRUE`, `FALSE`, `NULL` (UNKNOWN, Lesson 03). 1 byte.

- Input accepts `TRUE/FALSE`, and text forms such as `'t'`, `'f'`, `'yes'`, `'no'`, `'on'`, `'off'`, `'1'`, `'0'` (case-insensitive, unambiguous prefixes); anything else fails: `invalid input syntax for type boolean: "maybe"`. Output is `t`/`f` in `psql`.
- Use `IS TRUE`, `IS NOT TRUE`, `IS UNKNOWN` to test all three states explicitly; `WHERE flag` keeps only TRUE.
- **Design:** if a flag must be two-state, declare `boolean NOT NULL DEFAULT false`. A nullable boolean is a tri-state column and every query inherits the fork (Lesson 03). Think twice about boolean "status" columns that will later need a third value (an enum or lookup table is more evolvable, Lesson 08).
- Indexing: a boolean index has very low selectivity; a **partial index** on the rare value (`WHERE NOT processed`) is the usual solution (Module 12).

## 7. Collation: how strings compare and sort

A **collation** defines how strings are compared and ordered: letter ordering, case sensitivity, accent handling, locale rules. It governs `ORDER BY`, `<`/`>`, `=` (for non-deterministic collations), `DISTINCT`/`GROUP BY` (via equality), `LIKE`/pattern behavior in places, **and the ordering inside B-tree indexes**.

- A database has a default collation (set at creation), a column can override it, and an expression can: `ORDER BY w COLLATE "C"`.
- **Providers [PG]:** the operating system's C library (libc), **ICU** (if compiled in), and, **[PG 17+]**, a built-in provider (e.g., `C.UTF-8`) that does not depend on external libraries.
- `"C"` collation sorts by **byte value**: fast, deterministic, locale-independent, but not linguistically sensible (all capital letters before all lowercase). Linguistic collations (`en_US`, ICU) sort the way users expect and are slower.

```sql
SELECT w FROM (VALUES ('apple'), ('Banana'), ('cherry'), ('Apple')) AS v(w) ORDER BY w;
SELECT w FROM (VALUES ('apple'), ('Banana'), ('cherry'), ('Apple')) AS v(w) ORDER BY w COLLATE "C";
```
Under a typical `en_US` database: `apple, Apple, Banana, cherry`. Under `"C"`: `Apple, Banana, apple, cherry`. (Check your database's collation with `\l`; results depend on it.)

**Why collation is an engineering concern, not trivia:**

1. **Indexes encode the collation order.** If the operating system's library changes its sort rules (an OS upgrade, or restoring a physical copy onto a different OS version), existing B-tree indexes on text can become **inconsistent with the new ordering**, causing wrong query results or missed uniqueness checks. PostgreSQL records collation versions to warn you (`ALTER COLLATION ... REFRESH VERSION`; `REINDEX`). ICU or the built-in provider reduce this risk, and that is a real reason to choose them.
2. **Case-insensitive uniqueness is not what `UNIQUE` gives you.** In the default deterministic collations `'ADA@x.com'` and `'ada@x.com'` are different values. Options: a unique index on `lower(email)` (Module 12), the `citext` extension, or a nondeterministic ICU collation (with documented limitations on some operations, so check the manual for your version).
3. **Pattern matching and sort order** depend on collation; `ILIKE` **[PG]** and `lower()` are common, but have index implications (Module 12).

## 8. Character encoding

An **encoding** maps characters to bytes. PostgreSQL stores text in the database's encoding, chosen at `CREATE DATABASE` and **not changeable in place** (migration requires dump/restore). Use **`UTF8`**. Clients may use another encoding (`client_encoding`), and the server converts.

```sql
SELECT length('é') AS chars, octet_length('é') AS bytes,
       length('😀') AS emoji_chars, octet_length('😀') AS emoji_bytes;
-- chars = 1, bytes = 2, emoji_chars = 1, emoji_bytes = 4     (UTF8 database)
```
- `varchar(n)` limits **characters**; storage and network use **bytes**.
- **Invalid byte sequences are rejected** at input: `invalid byte sequence for encoding "UTF8": 0xe9`. The NUL character (`\0`) cannot be stored in `text`.
- **Unicode normalization.** "é" can be one code point (U+00E9) or `e` + combining accent (U+0065 U+0301). They look identical and compare **unequal**:

```sql
SELECT 'é' = E'é' AS raw_equal,
       normalize(E'é', NFC) = 'é' AS normalized_equal;      -- f, t   [normalize(): PG 13+, UTF8]
```
  Normalize user-visible identifiers (usernames, emails) at the boundary or with a constraint, or distinct-looking duplicates will coexist.

## 9. How type choices affect the system

| Decision | Correctness | Storage / indexing | Performance |
|---|---|---|---|
| `float` for money | Wrong totals | small | fast but incorrect |
| `integer` vs `bigint` key | Overflow later | 4 bytes per row, per index entry, per FK reference | smaller indexes are faster; but migration cost later is large |
| `numeric` vs integer minor units | Both exact | numeric variable-width | integer arithmetic faster; measure |
| `varchar(n)` vs `text` | Limit is a constraint | same | same |
| `char(n)` | padding surprises | wasted bytes | not faster |
| Collation `"C"` vs linguistic | Different sort order & equality rules | index order differs | `"C"` is cheaper to compare |
| Boolean flag | Tri-state if nullable | 1 byte | needs partial index to be useful |
| Column order in table | none | alignment padding can waste bytes (put wide fixed types first; minor, but real on huge tables) | minor |

---

## 10. Hands-on (fresh Meridian v1; use transactions, then roll back)

**10.1 Overflow and widening**

```sql
SELECT 2147483647 + 1;
-- ERROR:  integer out of range
SELECT 2147483647::bigint + 1;       -- 2147483648
SELECT pg_typeof(2147483647 + 1::bigint);   -- bigint
```

**10.2 numeric rounding and overflow against `employees.salary` (`numeric(10,2)`)**

```sql
BEGIN;
INSERT INTO employees (name, email, salary, hired_on)
VALUES ('Round Test', 'round@meridian.example', 100000.005, '2024-01-01')
RETURNING id, salary;                 -- salary = 100000.01  (rounded to scale 2, half away from zero)
ROLLBACK;

BEGIN;
INSERT INTO employees (name, email, salary, hired_on)
VALUES ('Big Test', 'big@meridian.example', 123456789.99, '2024-01-01');
-- ERROR:  numeric field overflow
-- DETAIL:  A field with precision 10, scale 2 must round to an absolute value less than 10^8.
ROLLBACK;
```

**10.3 The case-sensitive UNIQUE gap (the Lesson 01 challenge, revisited)**

```sql
BEGIN;
INSERT INTO employees (name, email, salary, hired_on)
VALUES ('Ada Clone', 'ADA@meridian.example', 1, '2024-01-01');     -- INSERT 0 1: accepted!
SELECT count(*) FROM employees WHERE lower(email) = 'ada@meridian.example';   -- 2
ROLLBACK;
```
`UNIQUE (email)` compares exactly, so a second "Ada" with different casing is a different value. The proper fix is an expression index (Module 12); until then a `CHECK (email = lower(email))` forces canonical storage.

**10.4 Float versus numeric**

```sql
SELECT 0.1::float8 + 0.2::float8 = 0.3::float8 AS float_eq,
       0.1::numeric + 0.2::numeric = 0.3::numeric AS numeric_eq;      -- f, t
SELECT (1e16::float8 + 1) - 1e16::float8 AS lost;                     -- 0
SELECT round(2.5::numeric) AS n, round(2.5::float8) AS f;             -- 3 and (usually) 2: platform dependent for float
```

**10.5 Character types**

```sql
SELECT length('ab'::char(5)) AS len, octet_length('ab'::char(5)) AS bytes;    -- 2, 5
SELECT 'ab '::char(5) = 'ab'::char(5) AS padded_equal;                          -- t
SELECT 'ab '::varchar(5) = 'ab'::varchar(5) AS varchar_equal;                   -- f (trailing space is significant)
```

**10.6 Boolean input**

```sql
SELECT 'yes'::boolean, 'T'::boolean, '0'::boolean;       -- t, t, f
SELECT 'maybe'::boolean;
-- ERROR:  invalid input syntax for type boolean: "maybe"
```

**10.7 Collation and encoding** (run the queries in Sections 7 and 8; compare your results with the stated expectation and check `\l`).

## 11. Incorrect examples

```sql
-- 1. Float for money
CREATE TABLE bad_invoice (total double precision);      -- accumulates representation error

-- 2. int key on an unbounded table
CREATE TABLE events (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY);   -- ~2.1B limit; rewrite later

-- 3. char(n) for variable data
CREATE TABLE users_bad (name char(50));    -- padded values; surprising comparisons; no speed benefit

-- 4. varchar(255) by habit
-- Arbitrary limit; use text, or a CHECK with a real limit.

-- 5. Comparing computed floats with =
SELECT * FROM t WHERE a * 0.1 = 0.3;

-- 6. Assuming UNIQUE(email) is case-insensitive
-- See 10.3.

-- 7. Sentinel instead of NULL
-- Using '' or 0 or -1 to mean "unknown" (Lesson 03).
```

## 12. Common misconceptions

1. **"`varchar(n)` is faster/smaller than `text` in PostgreSQL."** No meaningful difference; `char(n)` can be slower.
2. **"Floats are fine if I round at the end."** Accumulated error, non-associative sums and comparison issues remain.
3. **"`numeric(10,2)` means 10 digits before the decimal point."** It means 10 *total* digits, 2 after.
4. **"A longer integer type just costs more disk."** It also costs index size, cache, and memory on every join, so choose deliberately both ways.
5. **"Encoding and collation are the same thing."** Encoding = bytes↔characters; collation = comparison/order rules.
6. **"`'é' = 'é'` is always true."** Not across different Unicode normalization forms.
7. **"`UNIQUE` on text is case-insensitive."** It follows the column's (deterministic) collation.
8. **"`''` and `NULL` are interchangeable."** Different values; Oracle's behavior is not PostgreSQL's.
9. **"My sort order will be the same on every server."** Collation and library versions matter.

## 13. Security implications

- **Case/normalization variants of identifiers** (usernames, emails, domains) enable account confusion and duplicate-account attacks; canonicalize (lowercase + Unicode normalization) and enforce uniqueness on the canonical form.
- **Client-encoding mismatches** historically enabled SQL injection through multibyte sequences in naive escaping; parameterized queries (Module 17, 20) make this moot. Never build SQL by concatenation or hand-written escaping.
- **Numeric overflow/rounding in financial paths** is an integrity problem: reject out-of-range values at the database (constraints, correct types) rather than trusting clients.
- Wide text columns affect resource exhaustion: unbounded user input needs a length limit (a `CHECK (char_length(x) <= N)` is the most explicit form).

## 14. Connections

- Lesson 01: types approximate domains; `CHECK` narrows them. Lesson 03: boolean tri-state and `''`/NULL.
- Lesson 05: casts and coercion rules; `integer / integer`; `round`.
- Lesson 07 (next): temporal types and time-zone semantics. Lesson 08: UUID, JSON/JSONB, arrays, enums, binary, and the general coercion rules.
- Module 12: expression and partial indexes (`lower(email)`, boolean partial indexes), collation in index order. Module 16: TOAST and page layout. Module 21: how other engines differ on all of this.

---

## 15. Exercises

Attempt first; nothing is marked complete until you submit.

**Beginner**
- B1. Give the ranges of `smallint`, `integer`, `bigint`, and name what happens on overflow.
- B2. What is the maximum value that fits `numeric(6,3)`? What happens when you store `1234.5678`?
- B3. Name two reasons `float8` is wrong for invoice totals.

**Predict the output** (write answers first)
- P1. `SELECT 5 / 2, 5.0 / 2, 5::numeric / 2, 5 % 3, -5 % 3;`
- P2. `SELECT 1.5::numeric(2,1) + 0.25, pg_typeof(1.5::numeric(2,1) + 0.25);`
- P3. `SELECT 'abc'::varchar(2), 'abc  '::char(5) = 'abc'::char(5), length('abc  '::char(5));`
- P4. `SELECT 2147483648, pg_typeof(2147483648), pg_typeof(9223372036854775808);`
- P5. `SELECT 'a' < 'B', 'a' < 'B' COLLATE "C";` (state your assumed database collation).

**Query/DDL correction**
- Q1. `CREATE TABLE payments (id int PRIMARY KEY, amount float, currency char(10), paid boolean);` List every improvement and justify each.
- Q2. `ALTER TABLE employees ALTER COLUMN name TYPE varchar(10);` What goes wrong on Meridian v1 and what does it cost on a 200M-row table?

**Intermediate**
- I1. Design the types for `invoice_lines(quantity, unit_price, tax_rate, line_total)`. State the rounding policy and show why `sum(round(line))` can differ from `round(sum(lines))` with a three-row example.
- I2. A table stores `username text UNIQUE`. Describe two ways an attacker can register a visually identical username, and design a constraint that blocks both.
- I3. Explain why restoring a physical backup of a database onto a server with a different glibc version can break text indexes, and what you would check.

**Schema design**
- S1. Model a `products` table: SKU (fixed format `AB-1234`), name, price, weight in grams, a "discontinued" flag, and a description up to 5,000 characters. Choose and defend every type and constraint.

**Performance diagnosis**
- D1. A 4-byte `integer` foreign key is replaced by `bigint` across 12 tables. List every place storage grows (rows, indexes, FK columns, and any index on them) and how you would estimate the total with catalog queries (`pg_total_relation_size`) rather than guessing.

**Advanced**
- A1. Show that `float8` `sum()` can depend on row order, using a constructed dataset of three values, and explain why this makes float totals unfit for reconciliation.

**Expert**
- E1. Argue for or against `bigint` minor units versus `numeric(p,2)` for a multi-currency ledger (JPY, USD, KWD). Include rounding, indexing, reporting, and migration costs.

**Debugging challenge.** Find five problems:

```sql
CREATE TABLE accounts (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email varchar(255) UNIQUE,
  balance real,
  active boolean,
  country char(2)
);
```

## 16. Interview preparation

**Q1. "Why shouldn't you store money in `float`?"** Binary floating point cannot represent most decimal fractions exactly; errors accumulate and comparisons fail. Use `numeric` or integer minor units and define a rounding policy. *Evaluates:* correctness reasoning.

**Q2. "`char`, `varchar`, `text` in PostgreSQL?"** `text`/`varchar` have no performance difference; `varchar(n)` adds a length constraint; `char(n)` pads and is rarely appropriate. *Evaluates:* engine-specific knowledge vs folklore.

**Q3. "What are the risks of `integer` primary keys?"** 2.1B ceiling; changing later rewrites the table and all referencing FK columns under strong locks. *Evaluates:* forward planning and migration cost.

**Q4. "What is collation and how can it break an index?"** Rules for comparing/sorting strings; B-tree order depends on them, and library changes can invalidate existing index order. *Evaluates:* operational depth.

**Q5. "Is `UNIQUE(email)` enough to stop duplicate accounts?"** No: case, Unicode forms, whitespace; canonicalize and index on the canonical form. *Evaluates:* security/data-quality thinking.

**Q6. "UTF-8: how many bytes is a character, and what does `varchar(10)` limit?"** 1–4 bytes; `n` counts characters. *Evaluates:* encoding fundamentals.

## 17. Practical challenge

Design `invoices` for Meridian (SaaS billing): invoice number (`INV-2025-000123`), customer email (case-insensitively unique per customer is out of scope; just store it canonically), amount with two decimals up to 99,999,999.99, tax rate as a percentage with two decimals (0–100), currency (ISO code, three uppercase letters), status in `draft/sent/paid/void`, a paid flag, and a free-text note up to 1,000 characters. Write the DDL with correct types and constraints, then write three INSERTs that must be rejected (bad currency, tax rate 100.5, amount overflow) and one that must be accepted.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
CREATE TEMP TABLE invoices (
  id            bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_no    text          NOT NULL UNIQUE
                CHECK (invoice_no ~ '^INV-[0-9]{4}-[0-9]{6}$'),
  customer_email text         NOT NULL CHECK (customer_email = lower(customer_email)),
  amount        numeric(10,2) NOT NULL CHECK (amount >= 0),
  tax_rate      numeric(5,2)  NOT NULL CHECK (tax_rate BETWEEN 0 AND 100),
  currency      text          NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status        text          NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','sent','paid','void')),
  paid          boolean       NOT NULL DEFAULT false,
  note          text          CHECK (char_length(note) <= 1000)
);

-- accepted
INSERT INTO invoices (invoice_no, customer_email, amount, tax_rate, currency)
VALUES ('INV-2025-000123', 'ops@acme.example', 1250.50, 19.00, 'USD');

-- rejected: bad currency (violates currency check)
INSERT INTO invoices (invoice_no, customer_email, amount, tax_rate, currency)
VALUES ('INV-2025-000124', 'ops@acme.example', 10, 19, 'usd');
-- rejected: tax_rate 100.5 (violates tax_rate check)
INSERT INTO invoices (invoice_no, customer_email, amount, tax_rate, currency)
VALUES ('INV-2025-000125', 'ops@acme.example', 10, 100.5, 'USD');
-- rejected: ERROR:  numeric field overflow
INSERT INTO invoices (invoice_no, customer_email, amount, tax_rate, currency)
VALUES ('INV-2025-000126', 'ops@acme.example', 123456789.00, 19, 'USD');
```
Reasoning:
- `bigint` identity: invoices grow and are referenced widely.
- `numeric(10,2)` amount: exact, bounded at 99,999,999.99 by type; `numeric(5,2)` for tax_rate fits 100.00 (5 digits, 2 after) and the `CHECK` bounds 0–100. Note `BETWEEN` is inclusive; tax rate 100 is allowed by design here, and you should state that decision.
- `text` + `CHECK` for the formatted invoice number, currency and status (these are enforceable domains; Lesson 08 shows enums as an alternative, with their trade-offs).
- `customer_email = lower(...)` check: stopgap for case canonicalization (expression index in Module 12).
- `paid` duplicates information in `status`; this is intentional only to practice booleans. In real design it is a **denormalization** that can contradict `status` (Module 10): prefer deriving it or adding a cross-column `CHECK`.
- Each rejected statement fails for a different reason: pattern check, range check, type overflow. Run them one at a time; an error aborts any surrounding transaction (Lesson 04).

</details>

## 18. Key takeaways

- A type fixes the domain, representation, operators and semantics at once. Choose for correctness first, then size.
- PostgreSQL integers overflow with an error and have no unsigned types; default to `bigint` for keys that may grow.
- Use `numeric` (or integer minor units) for money; floats are for tolerant measurements. Decide a rounding policy explicitly.
- `text` and `varchar` are performance-equivalent; `varchar(n)` is a constraint; `char(n)` is almost never right.
- `boolean` is tri-state unless `NOT NULL`.
- Collation defines comparison and ordering **and index order**; encoding defines bytes. Prefer UTF8 and consider ICU or the built-in provider to reduce library-version risk.
- `UNIQUE` is exact-match: canonicalize case and Unicode form for identifiers.

## 19. References

- PostgreSQL documentation, Data Types overview: <https://www.postgresql.org/docs/current/datatype.html>
- Numeric Types: <https://www.postgresql.org/docs/current/datatype-numeric.html>
- Character Types: <https://www.postgresql.org/docs/current/datatype-character.html>
- Boolean Type: <https://www.postgresql.org/docs/current/datatype-boolean.html>
- Collation Support: <https://www.postgresql.org/docs/current/collation.html>
- Character Set Support: <https://www.postgresql.org/docs/current/multibyte.html>
- Mathematical Functions and Operators: <https://www.postgresql.org/docs/current/functions-math.html>
- String Functions and Operators (including `normalize`): <https://www.postgresql.org/docs/current/functions-string.html>
- IEEE 754 (floating-point arithmetic standard) for background on `real`/`double precision`.
