---
layout: default
title: "Lesson 46 — System Catalogs, Extensions, JSONB, Arrays and Full-Text Search"
---

# Lesson 46 — System Catalogs, Extensions, JSONB, Arrays and Full-Text Search

**Module 16 — PostgreSQL Internals and Operations** · Lesson 3 of 4
**Prerequisites:** [Lesson 08](08_uuid_json_array_enum_custom_types.md) (JSON/JSONB basics, arrays), [Lesson 28](28_sequences_generated_schemas.md) (schemas, `search_path`, generated columns), [Lesson 32](32_gin_gist_brin_hash.md) (GIN, `tsvector` indexing), [Lesson 45](45_storage_toast_vacuum.md) (TOAST, extensions used so far).
**Next:** Lesson 47 — Partitioning, Inheritance, Advisory Locks, LISTEN/NOTIFY and Tuning (see [roadmap](00_roadmap.md)).

**Scope:** **system catalogs** (`pg_catalog`, `information_schema`) and how to query them; **extensions** (how they install, where their objects live, what protects them); **JSONB beyond the basics** (expanding to rows, SQL/JSON path, `jsonb_set` traps, validation, generated columns, when not to use JSONB); **arrays beyond the basics** (indexing, `NULL` traps, `unnest`); and **full-text search as a feature** (query parsers, ranking, highlighting, weights, configurations). Basic JSONB/array operators are Lesson 08 and their indexes are Lesson 32; they are not repeated.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema `k` that I dropped afterwards. Two notes on side effects in the `meridian` database: **three extensions I installed in earlier lessons remain installed** (`pageinspect` in Lesson 41, `pg_buffercache` in 44 and `pgstattuple` in 45, alongside the default `plpgsql`), and in this lesson I created and dropped `hstore` (in `k`) and `unaccent` (the latter in `public`), leaving nothing behind. Counts of catalog objects (47 extensions, 29 text-search configurations, 64 catalog tables) are version- and package-specific. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 08, which operator returns JSON and which returns text, and what do they return for a JSON `null`?
2. In Lesson 28, what decides which schema an unqualified name resolves to?
3. In Lesson 32, why did `'t42' = ANY(tags)` not use a GIN index?
4. Predict: what does `1 NOT IN (2, NULL)` return? (Answer in 5.)

## 1. System catalogs

The catalogs are ordinary tables in the **`pg_catalog`** schema that describe the database itself: tables, columns, types, functions, constraints, indexes. Two views of the same facts:

| Source | Standard? | Use |
|---|---|---|
| `information_schema` (views) | **[Standard]** | portable metadata queries; fewer details |
| `pg_catalog` (tables and views) | **[PG]** | complete, PostgreSQL-specific; may change between versions |

On this cluster `pg_catalog` held **64 tables and 76 views** (version-specific; do not rely on the numbers).

**Observed on Meridian** (`public` schema): `pg_class` grouped by `relkind` gave **8 tables (`r`), 13 indexes (`i`), 6 sequences (`S`), 1 view (`v`)**. The employees table's columns from `pg_attribute` (`attnum > 0 AND NOT attisdropped`) with `format_type` gave 7 columns (`id integer`, … `salary numeric(10,2)`, `hired_on date`), the same number as `information_schema.columns` (7).

| Catalog / function | What it gives you |
|---|---|
| `pg_class` | every relation: tables, indexes, sequences, views (`relkind`), `relpersistence`, `reltoastrelid`, `relhasindex`, `reltuples`, `relpages` |
| `pg_attribute` | columns (skip `attisdropped` and `attnum <= 0` system columns) |
| `pg_type`, `format_type()` | types; observed: `int4` length 4, `text`/`jsonb`/`numeric` length −1 (variable), `_int4` is the array type with category `A` |
| `pg_index`, `pg_get_indexdef()` | indexes; observed on `orders`: `orders_pkey` unique, primary, valid, definition `CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (id)` |
| `pg_constraint`, `pg_get_constraintdef()` | constraints; observed on `orders`: one foreign key (`contype f`), the primary key (`p`) and two checks (`c`) |
| `pg_proc` | functions and aggregates (`prokind` `f`/`a`/`p`/`w`) |
| `pg_namespace` | schemas |
| `pg_depend` | dependencies between objects (what extensions and `DROP ... CASCADE` use) |
| `pg_stat_*` views | statistics (Lessons 33, 39, 45) |

**Helpers worth knowing:** `'orders'::regclass` converts a name to an `oid` (and errors if it does not exist); `to_regclass('public.nope')` returns **NULL** instead of an error (observed: `orders` for the real one, empty for the missing one). Use the `pg_get_*def` functions rather than rebuilding DDL from catalog columns.

**psql is just a catalog client.** With `\set ECHO_HIDDEN on`, a single `\d departments` printed its internal queries: I counted **18** lines containing `FROM pg_catalog` in the output (`pg_class`, `pg_attrdef`, and others). That is the quickest way to learn which catalogs answer a question.

**Rules:**

- **Read, never write.** Changing catalogs by hand can corrupt the database; use DDL.
- Prefer `information_schema` for portable code and `pg_catalog` when you need PostgreSQL details; check column names for your version.
- Catalog queries show only objects you may see (`information_schema` filters by privilege, documented; I did not test as a restricted role).
- Do not build application logic that depends on `oid` values; they are not stable across dump/restore.

## 2. Extensions

An **extension** packages SQL objects (types, functions, operators, index operator classes) with a version, installed by `CREATE EXTENSION`. **[PG]** Not **[Standard]**.

**Observed:**

- `pg_available_extensions` listed **47** extensions on this installation. Defaults: `hstore 1.8`, `pageinspect 1.12`, `pg_stat_statements 1.10`, `pg_trgm 1.6`, `unaccent 1.1`.
- `pg_extension` (installed in `meridian`): `pageinspect 1.12`, `pg_buffercache 1.4`, `pgstattuple 1.5`, `plpgsql 1.0`.
- `pg_available_extension_versions` flagged `hstore`, `pg_trgm` and `unaccent` as **trusted** and `pageinspect` as **not trusted**. **[PG 13+, documented]** A trusted extension can be installed by a non-superuser who has `CREATE` privilege on the database; an untrusted one needs a superuser. (I ran everything as superuser, so I tested the flag, not the privilege behaviour.)
- `CREATE EXTENSION nonexistent_ext` failed: `extension "nonexistent_ext" is not available` with `Could not open extension control file ...`: the extension must be installed on the **server** (OS packages) before the SQL command works.

**Where the objects go.** I installed `hstore` into schema `k` (`CREATE EXTENSION hstore SCHEMA k`). `pg_extension` showed it in `k`; `pg_depend` held **93** objects with dependency type `e` ("extension member") on it. Then `'a=>1,b=>2'::k.hstore -> 'b'` failed: `operator does not exist: k.hstore -> unknown`, because the operator also lives in `k`, which was not on the `search_path` (Lesson 28). Install extensions in a schema that is on your search path (or schema-qualify operators with `OPERATOR(k.->)`), and avoid `public` for shared databases if your security policy says so (Lesson 49).

**Members are protected.** `DROP FUNCTION k.hstore(text,text)` failed with `cannot drop function ... because extension hstore requires it` and the hint `You can drop extension hstore instead`. A pitfall I hit: `ALTER EXTENSION hstore DROP FUNCTION k.akeys(k.hstore)` **succeeded** (it detaches the function from the extension), after which `DROP EXTENSION hstore` **failed** with `cannot drop extension hstore because other objects depend on it`, naming that function. I then dropped the scratch schema with `CASCADE`. Detaching members is rarely what you want.

**Versions:** `ALTER EXTENSION name UPDATE` moves to the default version after you upgrade the server packages (documented; I tried it on an extension that was not installed in this database and got `extension "pg_trgm" does not exist`). Dump/restore recreates extensions by name; pin versions in migrations (Lesson 52).

**Managed services** allow only some extensions; check before designing around one.

## 3. JSONB beyond the basics

Test data (`k.ev(doc jsonb)`): three documents, e.g. `{"user":"ana","items":[{"sku":"A1","qty":2,"price":9.5},{"sku":"B2","qty":1,"price":20}],"tags":["new","vip"],"meta":{"src":"web"}}`.

### 3.1 Turning JSON into rows

```sql
-- one row per line item
SELECT e.id, i->>'sku' AS sku, (i->>'qty')::int AS qty
FROM k.ev e, jsonb_array_elements(e.doc->'items') AS i;

-- typed columns in one step
SELECT e.id, x.sku, x.qty
FROM k.ev e, jsonb_to_recordset(e.doc->'items') AS x(sku text, qty int, price numeric);
```

Both returned the same three line items (A1×2 and B2×1 for `ana`, A1×5 for `bo`; `cy` has an empty array and produced **no** rows, because the lateral set-returning function is an implicit inner join). `jsonb_array_length(doc->'items')` gave 2, 1, 0. Aggregates then work as usual: `sum((i->>'qty')::int * (i->>'price')::numeric)` over all lines gave **86.5**, and `jsonb_object_agg(sku, total_qty)` built `{"A1": 7, "B2": 1}`.

### 3.2 SQL/JSON path **[PG 12+]**

```sql
SELECT jsonb_path_query_array(doc, '$.items[*] ? (@.qty > 1).sku') FROM k.ev;  -- ["A1"], ["A1"], []
SELECT id FROM k.ev WHERE doc @? '$.items[*] ? (@.price > 15)';                  -- 1
SELECT id FROM k.ev WHERE doc @@ '$.items[0].qty > 3';                           -- 2
```

`@?` asks "does the path return anything"; `@@` evaluates a path predicate. (`@@` here is the JSON operator, not the full-text one in section 5; the right-hand type decides.) Path queries can use a GIN index in some forms (Lesson 32); I did not test index use for these.

### 3.3 `jsonb_set` and `null` traps

| Call | Result observed |
|---|---|
| `jsonb_set(doc, '{meta,src}', '"app"')` on a document where `meta` is an object | works: `"meta": {"src": "app"}` |
| the same on a document where `meta` is a JSON **null** | **unchanged** (no error) |
| `jsonb_set(doc, '{a,b}', '1', true)` where `a` does not exist | **unchanged**: only the **last** path element is created, not missing parents |
| `doc->'meta'` where `meta` is JSON null | **not** SQL NULL (`IS NULL` false), but `= 'null'::jsonb` is true |
| `doc->>'note'` where `note` is JSON null | SQL NULL |
| `jsonb_typeof` on array / string / null | `array`, `string`, `null` |
| `jsonb_strip_nulls` | removed `"note": null` |

So silent no-ops are possible: check `jsonb_typeof` or the row count of your update, and build nested documents explicitly (`jsonb_build_object`).

### 3.4 Validation and structure

```sql
ALTER TABLE k.ev ADD CONSTRAINT doc_is_object CHECK (jsonb_typeof(doc) = 'object');
ALTER TABLE k.ev ADD CONSTRAINT user_required CHECK (doc ? 'user' AND jsonb_typeof(doc->'user') = 'string');
```

Observed: inserting `[1,2]` violated `doc_is_object`; `{"user":5}` and `{"name":"x"}` violated `user_required`; the malformed text `{"user": ` was rejected by the parser (`invalid input syntax for type json`) before any constraint ran. **[PG 16+]** `pg_input_is_valid('{a:1}', 'jsonb')` returned **false** (and `true` for `{"a":1}`), a way to validate text without raising an error.

**Promote hot keys to columns:** `ALTER TABLE k.ev ADD COLUMN usr text GENERATED ALWAYS AS (doc->>'user') STORED` plus a B-tree index gave `usr` values `ana`, `bo`, `cy` and an ordinary, typed, indexable column (Lessons 28, 31). I did not compare plans.

### 3.5 When JSONB is the wrong tool

- Fields you filter, join, constrain or aggregate on constantly should be **columns** with types and constraints; JSONB gives no foreign keys and no per-key statistics (the planner has few statistics inside a document, Lesson 36).
- Any change to a JSONB value **rewrites the whole value** (documented; Lesson 45 observed that updating a toasted column writes new chunks). Large, frequently updated documents bloat.
- JSONB is good for **sparse, variable, externally defined** attributes, audit payloads (Lesson 24), and API snapshots.

## 4. Arrays beyond the basics

Observed:

| Expression | Result |
|---|---|
| `(ARRAY[10,20,30])[1]` | `10` (indexes start at **1**) |
| `(ARRAY[10,20,30])[0]` and `[4]` | `NULL` (out of range returns NULL, no error) |
| `(ARRAY[10,20,30,40])[2:3]` | `{20,30}` (slice, inclusive) |
| `array_length('{}'::int[], 1)` / `cardinality(...)` / `array_ndims(...)` | `NULL` / `0` / `NULL` |
| `unnest(ARRAY['x','y','z']) WITH ORDINALITY` | rows `(x,1) (y,2) (z,3)` |
| `array_agg(v ORDER BY v DESC)` | `{3,2,1}` |
| `array_position(ARRAY['a','b','c'],'b')`, `array_remove(ARRAY[1,2,1],1)`, `array_cat` | `2`, `{2}`, `{1,2,3}` |
| `2 = ANY(ARRAY[1,2,3])` | true |
| `5 = ANY('{}'::int[])` / `5 <> ALL('{}'::int[])` | **false** / **true** (empty array) |
| `1 = ANY(ARRAY[2,NULL])` and its `NOT (...)` | **NULL** and **NULL** |
| `1 NOT IN (2, NULL)` | **NULL** (so a `WHERE` with it returns no rows) |
| `ARRAY[1,2] = ARRAY[1,2]`, `ARRAY[1,2] <@ ARRAY[1,2,3]` | true, true |
| `ARRAY[1,NULL] = ARRAY[1,NULL]` | **true** (array comparison treats NULLs as equal, unlike scalar `=`) |
| `string_to_array('a,b,,c', ',')` | `{a,b,"",c}` |
| `array_to_string(ARRAY['a',NULL,'c'], ',')` / with `'?'` | `a,c` / `a,?,c` |
| `ARRAY[1,2,3] || NULL::int` | `{1,2,3,NULL}` (the NULL is appended) |

(Warm-up answer 4: `NULL`.) The **three-valued logic traps** (Lesson 03) all reappear with arrays: use `COALESCE`, `IS DISTINCT FROM` and `EXISTS`/`NOT EXISTS` instead of `NOT IN` with possible NULLs.

**When arrays fit:** short, ordered or unordered lists owned by one row, queried with `@>`/`&&` and a GIN index (Lesson 32). **When they do not:** many-to-many relationships you need to constrain, join or count per element: use a junction table (Lesson 01).

## 5. Full-text search as a feature

(Indexing was Lesson 32; here the **language**.)

**Documents:** `to_tsvector('english', 'The quick brown foxes jumped over the lazy dogs')` gave `'brown':3 'dog':9 'fox':4 'jump':5 'lazi':8 'quick':2`: **stop words dropped** (`the`, `over`), words **stemmed** (`lazi`, `fox`, `jump`), **positions** kept. With the `simple` configuration the same words stayed unstemmed and `the` stayed in (`'foxes':4 'the':1 …`).

**Queries** (observed):

| Function | Input | Result |
|---|---|---|
| `plainto_tsquery('english','quick brown fox')` | words | `'quick' & 'brown' & 'fox'` |
| `phraseto_tsquery('english','quick brown fox')` | words | `'quick' <-> 'brown' <-> 'fox'` (adjacent, in order) |
| `websearch_to_tsquery('english','"quick fox" -lazy or dog')` | search-box syntax | `'quick' <-> 'fox' & !'lazi' \| 'dog'` |
| `to_tsquery('english','fox & !lazy')` | tsquery syntax | `'fox' & !'lazi'` |

- `to_tsvector('english','quick brown fox') @@ phraseto_tsquery('english','quick fox')` is **false** (not adjacent) but `... 'brown fox'` is **true**.
- `to_tsquery('english','fox dog')` (two words, no operator) raised `syntax error in tsquery`. `websearch_to_tsquery('english','fox AND (dog')`, with an unbalanced parenthesis, returned `'fox' & 'dog'` **without error**; it is meant for untrusted user input (documented).
- A query of only stop words produced a NOTICE (`text-search query contains only stop words or doesn't contain lexemes, ignored`) and an empty query: it matches nothing.

**Weights and ranking.** Table `k.docs(title, body)` with a stored column `setweight(to_tsvector('english', title),'A') || setweight(to_tsvector('english', body),'B')` and a GIN index. A row's vector looked like `'autovacuum':3A,8B … 'vacuum':1A,6B` (the letter after a position is the weight). For `websearch_to_tsquery('english','indexing tables')` the only match (document 1) had `ts_rank = 0.5576` and `ts_rank_cd = 0.1000`. (Only one document matched, so this shows the functions, not a comparison of rankings; ranking quality depends on your data and weights, and I did not evaluate it.) Ranking needs the `tsvector` of every matching row, so ranking a huge result set is expensive (documented, not measured).

**Highlighting:** `ts_headline('english', body, query, 'StartSel=<<, StopSel=>>, MaxWords=8, MinWords=3')` returned `<<indexes>> speed up queries` and `<<index>> of recipes`: it re-parses the **original text**, so use it only on the few rows you display.

**Configurations:** `pg_ts_config` listed **29** (language) configurations; `default_text_search_config` was `pg_catalog.english`. Always name the configuration explicitly (queries and indexes must use the same one, Lesson 32).

**Accents:** `to_tsvector('english','café Résumé')` kept `café` and `résumé`. After `CREATE EXTENSION unaccent`, `unaccent('café Résumé')` gave `cafe Resume` and `to_tsvector('simple', unaccent(...))` gave `'cafe':1 'resume':2`. Accent-insensitive search needs a deliberate choice (extension, configuration, or `unaccent` in the generated column).

**Limits [documented, not tested]:** a `tsvector` has a size limit (about 1 MB) and positions are capped; for typo-tolerant or relevance-heavy search, PostgreSQL FTS is not a full search engine (trigram similarity in Lesson 32 helps with typos).

## 6. Meridian applications

- **Schema discovery:** a catalog query listing every foreign key without an index on the referencing column (Lesson 23's missing-index check) is a good job for `pg_constraint` and `pg_index` (not run as written).
- **`products` name search:** `websearch_to_tsquery` over a stored, weighted vector; 60 rows are too few to show index effects.
- **Order attributes** that vary by channel: JSONB with constraints, promoting `source` to a generated column if you filter on it.
- **Tag-like lists** on customers: array with GIN, or a junction table if tags need metadata.

## 7. Hands-on

**7.1** Count objects in `public` by `relkind`.
**7.2** List an index's and a constraint's definitions with `pg_get_indexdef` and `pg_get_constraintdef`.
**7.3** Run `\d` with `ECHO_HIDDEN` on and read two of the queries.
**7.4** List available and installed extensions and their trusted flags.
**7.5** Install an extension into a scratch schema and reproduce the missing-operator error; fix it with `OPERATOR(...)` or the search path.
**7.6** Expand a JSONB array with `jsonb_array_elements` and `jsonb_to_recordset`.
**7.7** Reproduce the three `jsonb_set` no-ops.
**7.8** Add `CHECK` constraints and a generated column to a JSONB table and test each failure.
**7.9** Run the array NULL traps and write down which are NULL.
**7.10** Compare `plainto_`, `phraseto_`, `websearch_to_tsquery` on the same input.
**7.11** Add weights, rank and highlight a small corpus.

## 8. Incorrect examples

```sql
-- 1. Updating catalogs by hand
UPDATE pg_class SET relname = 'x' WHERE relname = 'orders';
```
Can corrupt the database; use `ALTER TABLE ... RENAME`.

```sql
-- 2. Assuming jsonb_set creates missing parents
SELECT jsonb_set('{}'::jsonb, '{a,b}', '1');   -- unchanged
```
Build with `jsonb_build_object` or set parent first.

```sql
-- 3. NOT IN with a nullable subquery or array literal
SELECT * FROM t WHERE x NOT IN (SELECT y FROM u);   -- u.y may contain NULL
```
Returns nothing if any `y` is NULL; use `NOT EXISTS`.

```sql
-- 4. to_tsquery on raw user input
SELECT * FROM docs WHERE sv @@ to_tsquery('english', $1);   -- 'fox dog' -> syntax error
```
Use `websearch_to_tsquery` for search boxes.

```sql
-- 5. Extension in a schema that is not on the search_path, then using its operators unqualified
```
`operator does not exist` (observed).

## 9. Common misconceptions

- "`information_schema` and `pg_catalog` show the same things": different coverage and different permission filtering.
- "JSONB can enforce structure": only through `CHECK` constraints you write; it has no foreign keys.
- "`jsonb_set` always sets the value": silent no-ops (section 3.3).
- "Arrays compare NULLs like scalars": array equality treats NULL elements as equal.
- "A tsvector is just a lowercase word list": stemming, stop words and positions change what matches.
- "`CREATE EXTENSION` is enough": the server needs the extension's files installed first.

## 10. Performance and security implications

- Catalog queries are cheap, but `pg_stat_*` and `pgstattuple` can be costly; know which you run on production (Lesson 45).
- JSONB documents that change often are rewritten whole; large ones live in TOAST (Lesson 45).
- Ranking and `ts_headline` are computed per row; limit to the rows you display.
- Extensions run code inside the server: **untrusted extensions need a superuser for a reason**; review what you install, keep them in a controlled schema, and watch the `search_path` hazards (Lesson 49).
- `ts_headline` output is built from stored text with markers; escape it before inserting into HTML (a document can contain markup).
- Catalog privileges: ordinary roles can see much of the catalog (object names), which can leak schema information; restrict roles and schemas as your policy requires (Lesson 48).

## 11. Connections

- Lesson 01 (junction tables) · Lesson 03 (NULL logic) · Lesson 08 (JSONB/arrays basics) · Lesson 23 (constraints, FK index check) · Lesson 24 (audit payloads) · Lesson 28 (search_path, generated columns) · Lesson 31 (indexes on generated columns) · Lesson 32 (GIN, FTS indexing, trigrams) · Lesson 36 (statistics) · Lesson 45 (TOAST, `pgstattuple`) · Lesson 48 (privileges) · Lesson 49 (`search_path`, extensions) · Lesson 52 (migrations).

## 12. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Which catalog lists columns, and which flag excludes dropped columns?
- **B2.** What does `to_regclass('x.y')` return for a missing table?
- **B3.** What is the difference between `plainto_tsquery` and `websearch_to_tsquery`?

**Predict the output**
- **P1.** `SELECT 5 = ANY('{}'::int[]), 5 <> ALL('{}'::int[]);`
- **P2.** `jsonb_set('{"meta": null}'::jsonb, '{meta,src}', '"x"')`: what is returned?
- **P3.** `SELECT ARRAY[1,NULL] = ARRAY[1,NULL];`

**Query correction**
- **Q1.** `SELECT * FROM t WHERE tag NOT IN (SELECT tag FROM banned)` returns nothing because `banned.tag` has a NULL. Fix it.
- **Q2.** A search box calls `to_tsquery('english', $1)` and crashes on `fox dog`. Fix it.
- **Q3.** `SELECT doc->'a'->'b' FROM t` returns JSON with quotes; the app wants text.

**Intermediate (lab)**
- **I1.** Write a catalog query that lists the foreign keys of `orders` with their definitions.
- **I2.** Reproduce the `search_path` operator error with `hstore` in a scratch schema and fix it two ways.
- **I3.** Build a table with a JSONB `doc`, two `CHECK` constraints and a generated column; show each failing insert.

**Advanced**
- **A1.** Design a catalog query that finds foreign keys whose referencing columns are not the leading columns of any index. State which catalogs and columns you use.
- **A2.** Decide for three attributes (a status, a free-form note, a list of tags) whether each is a column, JSONB or an array, with a reason.

**Debugging**
- **D1.** `jsonb_set` in an `UPDATE` ran with 1,000 rows affected, but nothing changed. List three possible causes.
- **D2.** A search for "café" misses documents containing "cafe". Diagnose and propose two fixes.

**Interview**
- **V1.** What is the difference between `information_schema` and `pg_catalog`?
- **V2.** When would you choose JSONB, and what do you give up?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** `pg_attribute`; `attisdropped` (and `attnum > 0` for system columns).
**B2.** `NULL` (no error), observed.
**B3.** `plainto` ANDs the words; `websearch` understands quotes, `-`, `or`, and never raises a syntax error (observed).
**P1.** `false, true` (observed).
**P2.** The document unchanged (observed with a JSON null parent).
**P3.** `true` (observed).
**Q1.** `... WHERE NOT EXISTS (SELECT 1 FROM banned b WHERE b.tag = t.tag)`.
**Q2.** Use `websearch_to_tsquery('english', $1)`.
**Q3.** Use `doc->'a'->>'b'` or `#>>`.
**I1.** `SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.orders'::regclass AND contype = 'f';`
**I2.** Add `k` to the `search_path`, or write `OPERATOR(k.->)`; or install the extension in a schema on the path.
**I3.** Expect check-constraint errors for an array, a missing key and a wrong-typed key, and a parser error for malformed text (observed).
**A1.** Join `pg_constraint` (`contype = 'f'`, `conkey`) with `pg_index` (`indkey`, `indrelid`) and compare the leading key positions; handle multi-column keys. (Not run as written.)
**A2.** Status: column (constrained, filtered). Free-form note: column or JSONB depending on structure (plain `text` if it is only displayed). Tags: array with GIN if only containment is needed, junction table if tags need attributes or constraints.
**D1.** The path went through a JSON null or a missing parent (no-op), the `WHERE` matched rows whose value was already the same, or the column was not the one you expected; check `jsonb_typeof` of each path element.
**D2.** The `english` configuration keeps accents as distinct tokens (observed). Fix 1: `unaccent` in the indexed/generated expression and in the query; fix 2: a configuration with an unaccent dictionary (documented, not tested), or trigram search for tolerant matching.
**V1.** `information_schema` is the portable SQL-standard view layer; `pg_catalog` is complete and PostgreSQL-specific.
**V2.** JSONB suits sparse, variable attributes; you give up typed columns, foreign keys, easy constraints and good statistics, and updates rewrite the value.

</details>

## 13. Interview preparation

**Q1. "How do you find all tables with a given column?"** `pg_attribute` or `information_schema.columns`. *Evaluates:* catalog literacy.
**Q2. "What is an extension and where do its objects live?"** Packaged objects with a version; in a chosen schema; protected as members. *Evaluates:* operations.
**Q3. "What are `jsonb_set` pitfalls?"** No-ops through nulls or missing parents; creates only the last key. *Evaluates:* detail.
**Q4. "Why can `NOT IN` return no rows?"** A NULL in the list makes the result NULL. *Evaluates:* NULL logic.
**Q5. "How do you build a search box on PostgreSQL FTS?"** Stored weighted tsvector + GIN, `websearch_to_tsquery`, `ts_rank`, `ts_headline` on displayed rows. *Evaluates:* feature knowledge.
**Q6. "JSONB or columns?"** Columns for queried, constrained fields; JSONB for sparse, variable data. *Evaluates:* design judgment.
**Q7. "Are catalogs safe to modify?"** No; use DDL. *Evaluates:* safety.

## 14. Practical challenge

On a scratch schema build a **small document catalogue with search**:

1. A table `items(id, title text, body text, attrs jsonb, tags text[])` with `CHECK` constraints on `attrs` (must be an object, must contain a string `kind`).
2. A generated, weighted `tsvector` (title weight A, body weight B), a GIN index, and a search query using `websearch_to_tsquery`, `ts_rank` and `ts_headline` returning the top 5 rows with highlighted snippets.
3. A generated column for `attrs->>'kind'` with a B-tree index.
4. A query that expands `attrs->'lines'` (an array of objects with `sku` and `qty`) into rows and totals `qty` per `sku`.
5. A catalog query that lists the table's columns, indexes and constraints with their definitions.
6. Tests for: a malformed JSON insert, a non-object, a missing `kind`, a search containing unbalanced quotes, and an accent-insensitive search using `unaccent`.
7. A note on what you would move from JSONB to columns if usage grows.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the ingredients separately on small tables: catalog queries on Meridian, extension install/dependency behaviour, JSONB expansion, path queries, `jsonb_set` traps, `CHECK` and generated-column behaviour, array NULL traps, tsvector/tsquery construction, weights, rank, headline and `unaccent`. **Not run:** the `items` table as a whole, the top-5 search query combining rank and headline in one statement, the `lines` aggregation as written for this schema, and the combined test script. A good answer names the exact error text of each rejected insert from your own run, and states that ranking on a four-row corpus says nothing about relevance quality. Expect your numbers and rank values to differ.

</details>

## 15. Key takeaways

- `public` had **8 tables, 13 indexes, 6 sequences, 1 view**; `pg_attribute` and `information_schema.columns` both gave 7 columns for `employees`; `psql \d` is itself a set of catalog queries (18 `FROM pg_catalog` lines).
- Extensions: 47 available; `hstore` created 93 member objects; members are protected from `DROP`, `ALTER EXTENSION ... DROP` can detach them, and an extension in a non-search-path schema causes `operator does not exist`.
- JSONB: expansion to rows (3 lines, revenue 86.5), path queries, and silent no-ops in `jsonb_set` through a JSON null or a missing parent; `CHECK` constraints and a generated column enforced structure; `pg_input_is_valid` is available in 16.
- Arrays: 1-based, out-of-range gives NULL, `NOT IN` with NULL gives NULL, array equality treats NULLs as equal.
- FTS: stemming and stop words (`lazi`, `jump`), `websearch_to_tsquery` never errored on odd input, `to_tsquery` did; weights appear as `A`/`B`; `ts_headline` marks the original text; the `english` configuration keeps accents unless you use `unaccent`.

## 16. References

- System catalogs: <https://www.postgresql.org/docs/current/catalogs.html>; `information_schema`: <https://www.postgresql.org/docs/current/information-schema.html>
- System information functions (`pg_get_indexdef`, `pg_get_constraintdef`, `to_regclass`, `format_type`): <https://www.postgresql.org/docs/current/functions-info.html>
- Extensions and `CREATE EXTENSION`: <https://www.postgresql.org/docs/current/extend-extensions.html>, <https://www.postgresql.org/docs/current/sql-createextension.html>
- JSON types, functions and SQL/JSON path: <https://www.postgresql.org/docs/current/datatype-json.html>, <https://www.postgresql.org/docs/current/functions-json.html>
- Arrays: <https://www.postgresql.org/docs/current/arrays.html>, <https://www.postgresql.org/docs/current/functions-array.html>
- Full-text search: <https://www.postgresql.org/docs/current/textsearch.html>
- `unaccent`: <https://www.postgresql.org/docs/current/unaccent.html>
- `hstore` (used as the extension example): <https://www.postgresql.org/docs/current/hstore.html>
