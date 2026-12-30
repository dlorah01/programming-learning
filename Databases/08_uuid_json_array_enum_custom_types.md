---
layout: default
title: "Lesson 08 — UUID, JSON/JSONB, Arrays, Enums, Binary and Custom Types; Coercion"
---

# Lesson 08 — UUID, JSON/JSONB, Arrays, Enums, Binary and Custom Types; Coercion

**Module 3 — Data Types and Type Systems** · Lesson 3 of 3 (closes the module)
**Prerequisites:** Lessons [05](05_select_expressions_functions.md)–[07](07_temporal_types_time_zones.md). Run Meridian v1 fresh.
**Next:** Lesson 09 — Predicates, Operator Precedence, Pattern Matching and Filtering at Scale (see [roadmap](00_roadmap.md)).

**Scope:** `uuid`, `json` vs `jsonb`, arrays, enumerated types, `bytea`, domains/composite/range types, and PostgreSQL's type-conversion (coercion) rules: implicit vs assignment vs explicit casts, unknown literals, and operator/function/`UNION` resolution. GIN indexing of JSONB/arrays is Module 12; generated columns are Lesson 28.

Labels: **[Standard]**, **[PG]**, **[PG n+]**. Features newer than PostgreSQL 17 are marked; verify in your version's documentation.

---

## 0. Retrieval warm-up

1. What does `timestamptz` store, and what does `AT TIME ZONE` return for a `timestamp` input? (Lesson 07)
2. `varchar(n)` vs `text` in PostgreSQL? (Lesson 06)
3. Why can `'5' + 3` work but `'5'::text + 3` fail? (Lesson 05)
4. What is a candidate key vs a surrogate key? (Lesson 01)

## 1. Intuition

Module 3 so far covered values that map cleanly onto relational domains: numbers, text, instants. This lesson covers the types that **stretch the relational model**: structured values inside a column (JSON, arrays), values with special identity or ordering (UUID, enum), opaque bytes, and **user-defined** types that package constraints. Each is a trade: convenience and flexibility against the database's ability to enforce structure, index precisely and estimate costs. Then we make the invisible visible: *how PostgreSQL decides which type a literal or an operator argument is*, which explains many "operator does not exist" errors and some silent index misses.

## 2. UUID

`uuid` is a 16-byte value, written as 32 hex digits in the form `550e8400-e29b-41d4-a716-446655440000`.

- Storage: **16 bytes** (as `text` it would be 36 characters plus header: never store UUIDs as text).
- Generation: `gen_random_uuid()` (random UUIDv4) is built in **[PG 13+]**; the `uuid-ossp` extension offers other versions; **[PG 18+]** adds a built-in time-ordered `uuidv7()` (verify in your version's docs). Applications can also generate UUIDs client-side, which allows ids to exist before the insert (useful for idempotency and distributed writes).
- **Why choose UUIDs:** ids can be generated anywhere without coordination; not guessable by counting; safe to merge across systems/shards.
- **Costs of random UUIDs as primary keys:** a 16-byte key vs 4/8 for integers means larger indexes and larger foreign keys everywhere; *random* values insert at random positions in the B-tree, touching many index pages, causing page splits and poor cache locality and more WAL (Module 12/16). **Time-ordered UUIDs (v7)** restore insertion locality. Measure for your workload; don't assume either way.
- **Security note:** unguessable ids are not authorization. Enumeration resistance is a defense in depth; every access must still check ownership (Module 17).

```sql
SELECT gen_random_uuid() AS id;                       -- e.g. 3f1c...  (different every call)
SELECT 'not-a-uuid'::uuid;
-- ERROR:  invalid input syntax for type uuid: "not-a-uuid"
SELECT pg_typeof('550e8400-e29b-41d4-a716-446655440000'::uuid), length('550e8400-e29b-41d4-a716-446655440000');   -- uuid, 36
```

## 3. JSON and JSONB

### 3.1 The two types

| | `json` | `jsonb` |
|---|---|---|
| Storage | Exact text copy | Decomposed binary |
| Whitespace, key order, duplicate keys | **Preserved** | Discarded: keys deduplicated (**last value wins**), order not kept |
| Reparsed on each use | Yes | No (faster to process) |
| Indexable (GIN) | No | **Yes** |
| Containment / existence operators | No | **Yes** (`@>`, `?`, ...) |
| Numbers | As written | Stored as `numeric` (exact; trailing zeros kept) |

Use **`jsonb`** unless you must preserve the exact original text (rare: signatures over raw payload bytes, audit of unparsed input).

```sql
SELECT '{"a": 1, "a": 2, "b":  [1,2]}'::json  AS j,
       '{"a": 1, "a": 2, "b":  [1,2]}'::jsonb AS jb;
--  j  = {"a": 1, "a": 2, "b":  [1,2]}          (verbatim)
--  jb = {"a": 2, "b": [1, 2]}                  (normalized; later "a" wins)
```

### 3.2 Operators and functions

| Operator / function | Result | Meaning |
|---|---|---|
| `data -> 'k'` / `data -> 0` | `jsonb` | Object field / array element **as JSON** |
| `data ->> 'k'` | `text` | Same, **as text** (SQL NULL if the value is JSON null or missing) |
| `data #> '{a,b}'` / `#>>` | `jsonb` / `text` | Path access |
| `a @> b` | boolean | `a` **contains** `b` |
| `a ? 'k'`, `?\|`, `?&` | boolean | Key/element existence (any/all) |
| `a \|\| b`, `a - 'k'`, `jsonb_set(a, path, v)` | `jsonb` | Merge, delete key, update at path |
| `jsonb_build_object(...)`, `jsonb_agg(...)`, `to_jsonb(row)` | `jsonb` | Construct |
| `jsonb_array_elements(...)`, `jsonb_each(...)`, `jsonb_to_recordset(...)` | set | Expand to rows |
| `jsonb_path_query(...)`, `@?`, `@@` | | SQL/JSON path language |

**[PG 17+]** adds SQL-standard SQL/JSON query functions: `JSON_EXISTS`, `JSON_QUERY`, `JSON_VALUE`, and `JSON_TABLE` (verify availability and syntax in your version).

Essential semantics:

```sql
SELECT '{"name":"Ada","skills":["sql","ts"]}'::jsonb -> 'name'          AS as_json,   -- "Ada"   (with quotes: jsonb)
       '{"name":"Ada","skills":["sql","ts"]}'::jsonb ->> 'name'         AS as_text,   -- Ada
       '{"name":"Ada","skills":["sql","ts"]}'::jsonb -> 'skills' -> 0   AS first;     -- "sql"

SELECT ('{"a":null}'::jsonb -> 'a')  IS NULL AS arrow_is_sql_null,    -- f : it is the JSON value null
       ('{"a":null}'::jsonb ->> 'a') IS NULL AS text_is_sql_null,     -- t
       ('{"a":1}'::jsonb -> 'missing') IS NULL AS missing_is_null;    -- t : absent key -> SQL NULL

SELECT '{"a":1,"b":2}'::jsonb @> '{"a":1}'::jsonb AS contains;        -- t
```
**JSON `null` and SQL `NULL` are different things**, and `->` and `->>` disagree about them. Three ways "no value" can appear: key missing, key present with JSON null, SQL NULL column. Decide which your data uses.

Typing trap: `->>` returns **text**. `WHERE data->>'age' > 30` is a type error, and `WHERE data->>'age' > '30'` compares *as text* (`'9' > '30'`). Write `(data->>'age')::int > 30` (and accept that bad data raises a cast error at runtime, which is a data-quality symptom).

### 3.3 When to use JSONB (and when not)

Good fits: sparse or variable attributes (per-customer settings, product attributes that differ by category), third-party payloads you store and later query selectively, audit snapshots, prototypes.

Poor fits for core facts: anything you need to **constrain, join, aggregate or index heavily**. In JSONB you lose per-field types, `NOT NULL`, foreign keys, and most planner statistics (the planner has little knowledge of value distribution inside documents, so row estimates for JSON predicates are often crude: Module 13). Updating one field rewrites the whole value (TOAST, Module 16). A document that is "really a row" is an under-modeled table.

**Hybrid pattern (recommended):** promote fields you filter/join/constrain on to real columns (possibly **generated columns** from the JSON, Lesson 28), keep the remainder as `jsonb`, and index with GIN (`jsonb_ops` or the smaller `jsonb_path_ops` for containment) or expression indexes on specific paths (Module 12).

```sql
SELECT jsonb_build_object('id', id, 'name', name, 'dept', department_id) FROM employees WHERE id IN (1, 6) ORDER BY id;
-- {"id": 1, "dept": 1, "name": "Ada Lovelace"}
-- {"id": 6, "dept": null, "name": "Jordan Lee"}          (SQL NULL becomes JSON null)

SELECT jsonb_agg(name ORDER BY id) FROM employees WHERE department_id = 1;
-- ["Ada Lovelace", "Alan Turing", "Grace Hopper"]
```
(jsonb prints keys ordered by length, then bytes: not insertion order.)

## 4. Arrays

Any base type can be an array: `integer[]`, `text[]`. Arrays are **1-indexed**.

```sql
SELECT (ARRAY[10,20,30])[1] AS first, (ARRAY[10,20,30])[0] AS zero, (ARRAY[10,20,30])[4] AS beyond;
-- 10 | NULL | NULL        (out-of-range subscript yields NULL, not an error)
SELECT '{1,2,3}'::int[] = ARRAY[1,2,3] AS same;            -- t  (two literal forms)
SELECT ARRAY[1,2] || 3 AS appended, array_length(ARRAY[1,2,3], 1) AS n, cardinality(ARRAY[1,2,3]) AS c;   -- {1,2,3} | 3 | 3
SELECT 20 = ANY (ARRAY[10,20,30]) AS member,
       ARRAY[1,2,3] @> ARRAY[2] AS contains,
       ARRAY[1,2] && ARRAY[2,9] AS overlaps;               -- t, t, t
SELECT unnest(ARRAY['a','b']);                              -- two rows: a, b
SELECT array_agg(name ORDER BY id) FROM employees WHERE department_id = 2;   -- {"Don Draper","Peggy Olson"}
```
Facts and limits:

- Declared sizes (`int[3]`) and dimensions are **not enforced**; arrays can be multidimensional but must be rectangular.
- Elements may be NULL; `x = ANY(arr)` follows 3-valued logic (Lesson 03): `NULL`-containing arrays can produce UNKNOWN.
- **Arrays violate first normal form in spirit** (non-atomic values): you cannot put a **foreign key** on array elements, and updating one element rewrites the array. Use them for small, self-contained lists (tags, a fixed set of flags) that you don't need to join on; use a junction table (Lesson 01) for real relationships.
- **Practical gold:** passing a list parameter as one array, `WHERE id = ANY($1::int[])`, instead of building `IN (?, ?, ?...)` strings. One parameter, one cached plan shape, no injection surface (Module 20).
- GIN indexes accelerate `@>`, `<@`, `&&` on arrays (Module 12).

## 5. Enumerated types

```sql
CREATE TYPE invoice_status AS ENUM ('draft', 'sent', 'paid', 'void');
```
- Labels are **ordered** by declaration (so `<`, `>`, `ORDER BY` follow declared order, not alphabetical) and **case-sensitive**; storage is 4 bytes; invalid labels error at input: `invalid input value for enum invoice_status: "shipped"`.
- `ALTER TYPE ... ADD VALUE` is allowed, with caveats: **you cannot remove or reorder values** (you must create a new type and migrate), and the new value cannot be *used* until the transaction that added it commits **[PG 12+ allows ADD VALUE inside a transaction block; earlier versions did not]**. `RENAME VALUE` is available.
- **Enum vs `text` + `CHECK` vs lookup table with FK:**

| | Enum | `text` + `CHECK (x IN (...))` | Lookup table + FK |
|---|---|---|---|
| Enforced in DB | Yes | Yes | Yes |
| Add a value | `ADD VALUE` (simple) | Replace the constraint (validates rows) | `INSERT` (no DDL) |
| Remove/reorder | Hard | Easy | Easy (but referenced rows block deletion) |
| Extra metadata per value (label, sort, active flag) | No | No | **Yes** |
| Clear errors, compact, ordered | Yes | Moderate | Join needed for display |

Rule of thumb: enums for **small, stable, closed** sets (a fixed state machine); lookup table when values carry data, change often, or are managed by business users. Whichever you choose, **model state transitions** (which status may follow which) with constraints or application logic; a type only constrains the *set* of values.

## 6. Binary data: `bytea`

`bytea` holds arbitrary bytes (up to ~1 GB per value). Output default is hex: `\x616263`.

```sql
SELECT convert_to('abc', 'UTF8') AS bytes,                     -- \x616263
       encode(sha256(convert_to('abc', 'UTF8')), 'hex') AS sha;
-- sha = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad   (the standard SHA-256 test vector for "abc")
SELECT length('\xDEADBEEF'::bytea);                              -- 4
```
Storing files in the database is a trade-off: transactional consistency and one backup vs. bloated tables/backups, memory pressure, and weaker streaming. Common practice stores **large files in object storage** and keeps a key plus checksum in the table. Modest blobs (small images, keys) in `bytea` are fine. (PostgreSQL also has a separate "large objects" API for very large streams.) For passwords, never store raw hashes of your own design: use a vetted scheme (Module 17).

## 7. Custom types

### 7.1 Domains: constrained aliases (the most useful one)

A **domain** is a base type plus constraints (and optional default/`NOT NULL`), reusable across tables:

```sql
BEGIN;
CREATE DOMAIN email_address AS text
  CHECK (VALUE = lower(VALUE) AND VALUE ~ '^[^@[:space:]]+@[^@[:space:]]+$');
SELECT 'ada@meridian.example'::email_address;      -- ok
SELECT 'ADA@meridian.example'::email_address;
-- ERROR:  value for domain email_address violates check constraint "email_address_check"
ROLLBACK;
```
Domains centralize a rule once (instead of repeating a `CHECK` per column), but note: `CHECK` passes on NULL (Lesson 03; add `NOT NULL` if needed), and **changing a domain constraint later validates every column using it**, which can be costly. Domains are also how you fix a regex or format in one place.

### 7.2 Composite and row types

`CREATE TYPE address AS (street text, city text, zip text);` defines a composite type. **Every table automatically defines a composite type of its rows** (`employees` is also a type, so `SELECT e FROM employees e` yields one composite value per row, and `to_jsonb(e)` converts it). Composite columns are rarely better than separate columns or a table; they are useful for function arguments/returns (Lesson 29).

### 7.3 Range and multirange types

Built in: `int4range`, `int8range`, `numrange`, `daterange`, `tsrange`, `tstzrange` (+ multirange variants). They model **periods** with explicit bound inclusivity, normally half-open `[ )`:

```sql
SELECT '[2024-01-01,2024-02-01)'::daterange @> DATE '2024-01-15' AS inside,    -- t
       upper('[2024-01-01,2024-02-01)'::daterange) AS end_exclusive;            -- 2024-02-01
```
With **exclusion constraints** (Module 9) the database can guarantee "no two bookings for the same room overlap." This is far more reliable than application checks and ties to Lesson 07's half-open period rule.

### 7.4 Other built-ins and extensions (awareness)

`inet`/`cidr`/`macaddr` (network addresses: use them instead of text), `money` (avoid), `bit`, geometric types, `tsvector`/`tsquery` (full-text search, Module 16), `xml`, `ltree`/`hstore`/`citext`/PostGIS via extensions (Module 16). Prefer a purpose-built type when one exists because it validates input and brings operators and index support.

## 8. Type conversion (coercion) in PostgreSQL

PostgreSQL does not coerce by "whatever works." It follows documented resolution rules over the system catalogs (`pg_cast`, `pg_operator`, `pg_proc`).

### 8.1 Three kinds of casts

| Context | When it applies | Example |
|---|---|---|
| **Implicit** | Anywhere, automatically | `integer → bigint → numeric → double precision`; `date → timestamp(tz)` |
| **Assignment** | Only when storing into a column (`INSERT`/`UPDATE`) | `numeric → integer` (rounds), `integer → text` is **not** implicit in expressions but works in assignment |
| **Explicit** | Only when you write `CAST`/`::` | `text → integer`, `integer → boolean` |

Each cast is registered with one of these levels (`pg_cast.castcontext`: `i`, `a`, `e`). PostgreSQL deliberately made many cross-category casts non-implicit (since 8.3) to prevent surprising behavior.

### 8.2 Type categories and preferred types

Types belong to categories (numeric, string, datetime, ...); within a category one type is *preferred* (e.g., `double precision` among numerics, `timestamptz` among date/time). Resolution rules use these to pick candidates.

### 8.3 Literals: the `unknown` type

A quoted literal without a type has the pseudo-type **unknown** and takes whatever type the context needs; this is why `WHERE id = '3'` works and why two bare literals can be ambiguous:

```sql
SELECT '1'::int + '2' AS ok;                          -- 3    ('2' becomes integer)
SELECT '1' + '2';
-- ERROR:  operator is not unique: unknown + unknown
-- HINT:  Could not choose a best candidate operator. You might need to add explicit type casts.
SELECT pg_typeof(1 + 1.5)      AS int_numeric,        -- numeric
       pg_typeof(1 + 1::bigint) AS int_bigint,        -- bigint
       pg_typeof(1.5 + 1::float8) AS num_float;        -- double precision
```
### 8.4 Resolution rules (summary of the documented algorithm)

1. **Operators:** find candidates by name and argument count; keep those that match with the fewest implicit conversions; prefer exact matches; use categories and preferred types; treat `unknown` as matching the other side's type. If it cannot choose: *"operator is not unique"* or *"operator does not exist: text + integer"*.
2. **Functions:** same idea across overloads (`round(numeric)`, `round(double precision)`).
3. **`UNION`, `CASE`, `COALESCE`, `ARRAY[...]`:** all branches are resolved to **one common type**: if one side is `unknown` it takes the other's type; otherwise it starts with the first non-`unknown` type and moves to another branch's type when the conversion is implicit only in that direction (`integer`, then `numeric` → `numeric`). If the branches end up with no common type, it fails: that is why `CASE` with integer and text fails (Lesson 05).

```sql
SELECT 1 UNION SELECT 1.5;           -- numeric: 1, 1.5
SELECT 1 UNION SELECT 'a';
-- ERROR:  invalid input syntax for type integer: "a"      ('a' (unknown) is forced to integer)
```

### 8.5 Why this matters for performance and correctness

- **Cross-type comparisons and indexes.** B-tree operator families include cross-type comparison for related integer types (`int4 = int8` can still use an index on the `int4` column). But comparing an indexed `numeric` column with a `double precision` value resolves to a float operator, so the **column** is cast and a plain index on it can't be used. Likewise `WHERE varchar_col = $1` with an incorrectly typed parameter can cause a cast on the column. We prove it with `EXPLAIN` in Module 12–13; the rule is to **make the parameter's type match the column**.
- **Driver parameters** are often sent untyped (`unknown`) and resolved by the server; explicit `$1::int` or typed binding removes ambiguity (Module 20).
- **Silent semantic changes:** assignment casts can round (`INSERT ... VALUES (1.7)` into an integer column stores `2`); explicit casts can truncate or fail at runtime.
- **Never** create implicit custom casts to "make errors go away." They change resolution for every query in the database.

---

## 9. Hands-on (fresh Meridian v1)

**9.1 UUIDs:** run the three queries in Section 2; call `gen_random_uuid()` twice in one query and confirm the values differ; confirm `pg_column_size('550e8400-e29b-41d4-a716-446655440000'::uuid)` is `16` while the same string as text is larger.

**9.2 json vs jsonb:** run Section 3.1; then `SELECT '{"a":1,"b":2}'::json = '{"a":1,"b":2}'::json;` → `ERROR: operator does not exist: json = json` (json has no equality operator; `jsonb` does).

**9.3 Navigating and the NULL trap:** run the three blocks in 3.2. Then:

```sql
CREATE TEMP TABLE webhooks (id int PRIMARY KEY, payload jsonb NOT NULL);
INSERT INTO webhooks VALUES
 (1, '{"type":"invoice.paid","data":{"amount":120.50,"currency":"USD"},"tags":["vip","eu"]}'),
 (2, '{"type":"invoice.created","data":{"amount":80.00,"currency":"EUR"},"tags":["eu"]}'),
 (3, '{"type":"invoice.paid","data":{"amount":19.99,"currency":"USD"},"tags":[]}');

SELECT id FROM webhooks WHERE payload->>'type' = 'invoice.paid' ORDER BY id;            -- 1, 3
SELECT payload->'data'->>'amount' FROM webhooks WHERE id = 1;                           -- 120.50  (trailing zero preserved)
SELECT id FROM webhooks WHERE payload->'data'->>'amount' > '100' ORDER BY id;           -- text comparison! '80.00' > '100' is true
SELECT id FROM webhooks WHERE (payload->'data'->>'amount')::numeric > 100 ORDER BY id;  -- 1   (numeric comparison)
```
The third query returns **ids 1, 2 and 3**, because it compares strings (`'80.00'` and `'19.99'` both sort after `'100'`): a silent text-vs-number bug. The fourth returns only **1**.

**9.4 Arrays:** run Section 4's queries; confirm out-of-range subscripts return NULL; compare `WHERE id = ANY(ARRAY[1,3,5])` with `WHERE id IN (1,3,5)` on `employees` (same rows, 3).

**9.5 Enum behavior** (transactional DDL so you leave nothing behind)

```sql
BEGIN;
CREATE TYPE invoice_status AS ENUM ('draft', 'sent', 'paid', 'void');
SELECT 'paid'::invoice_status > 'sent'::invoice_status AS ordered;       -- t   (declaration order)
SELECT enum_range(NULL::invoice_status);                                  -- {draft,sent,paid,void}
SELECT 'Paid'::invoice_status;
-- ERROR:  invalid input value for enum invoice_status: "Paid"            (case-sensitive)
ROLLBACK;
```

**9.6 Domain** (Section 7.1) and **range** (Section 7.3) queries.

**9.7 Coercion:** run the queries in 8.3 and 8.4 and note which fail at analysis ("does not exist"/"not unique") versus at execution ("invalid input syntax").

## 10. Incorrect examples

```sql
-- 1. UUID as text
CREATE TABLE bad1 (id text PRIMARY KEY DEFAULT gen_random_uuid()::text);   -- 36+ bytes per key instead of 16

-- 2. JSON as a dumping ground for core, constrained facts
CREATE TABLE orders_bad (id bigint PRIMARY KEY, data jsonb);   -- no FKs, no NOT NULL on customer_id, no types

-- 3. ->> compared as text / ->> assumed to return a number (9.3)

-- 4. Array as relationship
CREATE TABLE posts_bad (id int PRIMARY KEY, tag_ids int[]);    -- no FK to tags; cannot cascade; cannot join cheaply

-- 5. Expecting to remove or reorder an enum value
ALTER TYPE invoice_status DROP VALUE 'void';                   -- ERROR: dropping an enum value is not implemented

-- 6. Relying on unknown-literal behavior with two literals
SELECT '1' + '2';                                              -- operator is not unique

-- 7. Comparing a numeric column to a float parameter (cast lands on the column)
```

## 11. Common misconceptions

1. **"`json` and `jsonb` are interchangeable."** Different storage, semantics, operators, indexing.
2. **"JSONB means I don't need a schema."** The schema moved into your application, unenforced.
3. **"`->>` returns the right type."** It returns text.
4. **"JSON null is SQL NULL."** They differ; `->` and `->>` expose it differently.
5. **"UUIDs make a good PK for free."** They cost key width and (if random) index locality.
6. **"Unguessable ids secure my API."** Authorization does.
7. **"Arrays are just a compact join table."** No FK, no element-level updates, not normalized.
8. **"Enums are fully flexible."** Add: easy. Remove/reorder: not possible without a migration.
9. **"Implicit casts will fix my type mismatches."** PostgreSQL is strict by design; an implicit cast on the *column* side can silently kill an index.
10. **"Domains are only syntax sugar."** They centralize constraints, but altering them revalidates data.

## 12. Performance and security implications

- **Performance:** UUID key width and randomness (index size, page splits, WAL); JSONB read cost is low but whole-value rewrite on update and weak statistics for planning; GIN indexes accelerate containment but cost write time and space (Module 12); arrays large enough to be TOASTed; enum comparisons are cheap integer-like operations; coercion that casts a column defeats indexes. All such claims are verified with measurement in Module 13 rather than assumed.
- **Security:** JSON/array parameters still need binding, not string-built SQL; storing user JSON invites **stored injection** into other systems that later interpolate it. Validate JSON against a schema in the application (or with `CHECK (jsonb_typeof(payload) = 'object')`/`IS JSON` constraints), and don't treat unguessable UUIDs as access control. `bytea` blobs from users can be large: bound sizes with constraints.

## 13. Connections

- Lesson 03: JSON null vs SQL NULL; 3-valued logic in `= ANY`. Lesson 05: `CAST`, `COALESCE` type unification now explained by resolution rules. Lesson 06: domains as the *real* domains of Lesson 01 (`CHECK` + type); canonical-form email constraint → `email_address` domain. Lesson 07: half-open periods → range types and exclusion constraints (Module 9).
- Lesson 09 uses these in predicates (`IN`, `ANY`, pattern matching). Lesson 24 (modeling) revisits when to denormalize into JSONB. Module 12: GIN/GiST/BRIN for JSONB, arrays, ranges. Module 16: JSONB internals, TOAST, full-text, extensions. Module 20: how drivers map these types.

---

## 14. Exercises

Attempt first; nothing is marked complete until you submit.

**Beginner**
- B1. State three differences between `json` and `jsonb`.
- B2. What does `(ARRAY[5,6,7])[0]` return, and why?
- B3. Which three conversion levels exist for casts and where does each apply?

**Predict the output**
- P1. `SELECT '{"a":{"b":[10,20]}}'::jsonb #>> '{a,b,1}', '{"a":{"b":[10,20]}}'::jsonb -> 'a' -> 'b' -> 5;`
- P2. `SELECT '{"x":1}'::jsonb || '{"y":2,"x":3}'::jsonb, '{"x":1,"y":2}'::jsonb - 'x';`
- P3. `SELECT 3 = ANY(ARRAY[1,2,NULL]), 3 <> ALL(ARRAY[1,2,NULL]), 1 = ANY(ARRAY[1,NULL]);` (use Lesson 03's 3VL).
- P4. `SELECT 1 + '2', pg_typeof(1 + '2'), pg_typeof(1 + 2::bigint + 3.5);`
- P5. `SELECT 2 UNION SELECT 2.0;` (how many rows? which type?)

**Query correction**
- Q1. `SELECT * FROM webhooks WHERE payload->'data'->>'amount' >= 100;` Explain the failure and fix it.
- Q2. `SELECT id FROM webhooks WHERE payload->'tags' = 'vip';` Fix to "tags contain vip" (use `@>`) and to "has any tag" (use `jsonb_array_length`).

**Intermediate**
- I1. Write the query that expands each webhook's `tags` into one row per tag (`jsonb_array_elements_text`), keeping webhooks with no tags (hint: `LEFT JOIN LATERAL` is a preview of Lesson 18; or reason about what a plain cross-expansion drops and why).
- I2. Convert `webhooks.payload->>'type'` into a promoted column using a generated column concept; state what you gain and what you must keep consistent (Lesson 28).
- I3. Design a domain for `iso_currency` (three uppercase letters) and a table using it. What happens to existing rows if you later tighten the domain?

**Schema design**
- S1. Model product attributes where categories differ (laptops: RAM/CPU; shirts: size/color). Compare (a) wide table with NULLs, (b) EAV rows, (c) JSONB, (d) table-per-category, and (e) a hybrid; recommend one and justify with query patterns (filter by attribute, report across categories).

**Performance diagnosis**
- D1. A `uuid` PK (random v4) table shows high write amplification compared to a `bigint` identity PK on identical data. Explain the mechanism and name two mitigations (including a time-ordered UUID). Describe the measurements you would take.

**Advanced**
- A1. A query compares an indexed `numeric(10,2)` column with a bound parameter that the driver sends as `double precision`. Explain what cast occurs, why the index is not used, and two fixes (cast the parameter, or change the driver binding).

**Expert**
- E1. Argue for JSONB versus normalized tables for an event-sourcing payload store that must support (a) ad hoc queries by payload fields and (b) schema evolution over years. Include indexing, statistics, constraint validation, and migration cost.

**Debugging challenge.** Find five problems:

```sql
CREATE TABLE tickets (
  id        text PRIMARY KEY DEFAULT gen_random_uuid(),
  status    text,
  labels    text,
  meta      json,
  priority  int
);
INSERT INTO tickets (status, labels, meta, priority)
VALUES ('open', 'a,b,c', '{"owner": null}', '3');
SELECT * FROM tickets WHERE meta->>'owner' = NULL AND priority > '10';
```

## 15. Interview preparation

**Q1. "JSON or JSONB, and when would you use JSONB at all?"** `jsonb` for processing and indexing; `json` only to preserve exact text. Use JSONB for sparse/variable attributes and external payloads; keep core, constrained, joined facts in columns; promote hot fields. *Evaluates:* judgment, not fashion.

**Q2. "UUID vs bigint primary keys?"** UUID: decentralized generation, unguessable, mergeable; cost: width and (random) index locality; v7 improves locality. bigint: compact, ordered, centralized sequence. Measure; consider hybrid (bigint internal + UUID public). *Evaluates:* trade-off reasoning.

**Q3. "Enum vs lookup table?"** Enum for small closed sets; lookup table for metadata/changing sets; enums can't drop/reorder values. *Evaluates:* evolution cost thinking.

**Q4. "Why does `WHERE data->>'n' > 5` fail, and what does `WHERE data->>'n' > '5'` do?"** Text vs integer; second compares lexicographically. *Evaluates:* type-system precision.

**Q5. "When do arrays make sense?"** Small self-contained lists, parameter passing (`= ANY`), tags with GIN; not relationships needing FKs. *Evaluates:* normalization awareness.

**Q6. "How does PostgreSQL decide the type of `1 + '2'`?"** `unknown` literal adopts the other operand's type; operator resolution via candidates, implicit casts, categories/preferred types. *Evaluates:* depth beyond "it just works."

## 16. Practical challenge

Using the `webhooks` table from 9.3: (a) list paid invoices' ids; (b) total paid amount in USD (numeric, exact); (c) ids whose tags **contain** `"vip"`; (d) the count of webhooks per currency using `->>`; (e) propose two indexes (types and expressions) for (a)–(c) and say how you would verify they help without claiming speedups beforehand.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
-- (a)
SELECT id FROM webhooks WHERE payload->>'type' = 'invoice.paid' ORDER BY id;           -- 1, 3

-- (b)
SELECT sum((payload->'data'->>'amount')::numeric) AS usd_paid
FROM webhooks
WHERE payload->>'type' = 'invoice.paid' AND payload->'data'->>'currency' = 'USD';       -- 140.49

-- (c) containment, the JSONB-native test
SELECT id FROM webhooks WHERE payload->'tags' @> '["vip"]'::jsonb ORDER BY id;          -- 1

-- (d) preview of GROUP BY (Lesson 11)
SELECT payload->'data'->>'currency' AS currency, count(*) FROM webhooks GROUP BY 1 ORDER BY 1;
-- EUR 1, USD 2
```
(b): 120.50 + 19.99 = 140.49; the cast to `numeric` keeps exactness (a `float` cast would not). (c): `@>` is index-supported, while `->>`-style string tests on arrays are not.

(e) Indexes (proposals to *test*, not promises):
- GIN on the document for containment, e.g. `CREATE INDEX ON webhooks USING gin (payload jsonb_path_ops);` supports `@>` queries like (c).
- B-tree expression index for equality on a hot field: `CREATE INDEX ON webhooks ((payload->>'type'));` supports (a) when the query uses exactly the same expression.
Verification: load a realistic volume with `generate_series`, run `EXPLAIN (ANALYZE, BUFFERS)` before and after, compare plan nodes and timings, and also measure write cost and index size (Module 12/13). On three rows the planner will rightly prefer a sequential scan.

</details>

## 17. Key takeaways

- `uuid` is a 16-byte type; random v4 keys cost index locality, v7 (PG 18+) is time-ordered; unguessable ids are not authorization.
- Use `jsonb` (not `json`) for queryable documents; `->>` returns text; JSON null ≠ SQL NULL; keep constrained, joined facts as columns and promote hot fields.
- Arrays: 1-indexed, no FKs on elements, great for `= ANY($1)` and small lists; enums: ordered, add-only; domains centralize constraints; ranges model periods with exclusion constraints.
- `bytea` for bytes; large files usually belong in object storage.
- PostgreSQL's coercion is rule-based and strict: implicit/assignment/explicit casts, `unknown` literals, one common type for `CASE`/`UNION`. Mismatched types can silently put a cast on the column and defeat an index.
- Module 3 outcome: choose types as **domain + representation + operators + semantics**, and verify with `pg_typeof`, `EXPLAIN` and constraints.

## 18. References

- PostgreSQL documentation, UUID Type: <https://www.postgresql.org/docs/current/datatype-uuid.html>
- JSON Types: <https://www.postgresql.org/docs/current/datatype-json.html> · JSON Functions and Operators: <https://www.postgresql.org/docs/current/functions-json.html>
- Arrays: <https://www.postgresql.org/docs/current/arrays.html> · Array Functions and Operators: <https://www.postgresql.org/docs/current/functions-array.html>
- Enumerated Types: <https://www.postgresql.org/docs/current/datatype-enum.html>
- Binary Data Types: <https://www.postgresql.org/docs/current/datatype-binary.html>
- Domain Types: <https://www.postgresql.org/docs/current/domains.html> · `CREATE DOMAIN`: <https://www.postgresql.org/docs/current/sql-createdomain.html>
- Range Types: <https://www.postgresql.org/docs/current/rangetypes.html>
- Type Conversion: <https://www.postgresql.org/docs/current/typeconv.html> · `CREATE CAST`: <https://www.postgresql.org/docs/current/sql-createcast.html>
- Network Address Types: <https://www.postgresql.org/docs/current/datatype-net-types.html>
