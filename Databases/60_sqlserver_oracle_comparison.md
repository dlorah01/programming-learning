---
layout: default
title: "Lesson 60 — PostgreSQL vs SQL Server vs Oracle"
---

# Lesson 60 — PostgreSQL vs SQL Server vs Oracle

**Module 21 — SQL Dialects and Database Comparisons** · Lesson 2 of 2 (**Module 21 complete**)
**Prerequisites:** [Lesson 6](06_numeric_text_boolean_types.md) (types), [Lesson 7](07_temporal_types_time_zones.md) (time types), [Lesson 10](10_sorting_and_pagination.md) (sorting, NULL order, pagination), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints), [Lesson 38](38_transactions_acid.md) (transactions), [Lesson 40](40_anomalies_isolation_levels.md) (isolation), [Lesson 41](41_mvcc_internals.md) (MVCC), [Lesson 42](42_locking_deadlocks.md) (locks), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 59](59_mysql_sqlite_comparison.md) (the same comparison for MySQL and SQLite).
**Next:** Lesson 61 — Hierarchies, Gaps and Islands, Deduplication, Top-N per Group (see [roadmap](00_roadmap.md)).

**Scope:** the two big commercial engines, **Microsoft SQL Server (T-SQL)** and **Oracle Database (SQL and PL/SQL)**, compared with PostgreSQL on the points that bite people who move between them: **NULL versus the empty string**, string concatenation, **types** (dates, booleans, string limits), **row limiting and NULL ordering**, **identifier case**, **collation**, **locking and isolation defaults**, **DDL and transactions**, **writes that return rows** (`OUTPUT`, `RETURNING`), **clustered tables**, and what happens when you **paste one dialect's SQL into PostgreSQL**. The goal is to read another dialect's SQL critically and plan a port, **not to rank products**.

**Important: I could not run SQL Server or Oracle.** Neither is in the lab, and the lab's network blocks the vendors' download hosts and the container registries that carry their images (I checked: `packages.microsoft.com`, `mcr.microsoft.com`, `container-registry.oracle.com`, `download.oracle.com`, `ghcr.io` and Docker Hub all refused the connection, and there is no running Docker daemon). So this lesson uses **three evidence classes**, marked throughout:

- **[Observed]**: I ran it on the lab's **PostgreSQL 16.15**.
- **[Documented]**: stated in the vendor's official documentation page that I read while preparing this lesson (URLs in the references). I report what the page says; **I did not verify it by running the product**, and documentation changes between versions.
- **[Not verified]**: widely repeated background, or something a documentation page I read did **not** itself state (in a few cases my reading tool supplied general knowledge and said so). Treat these as **leads to check in the vendor docs or on a real server before relying on them**.

Labels also include **[Standard]**, **[PG]**, **[SQL Server]** and **[Oracle]** for dialect-specific behavior.

**About the outputs:** every **[Observed]** output was produced on **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`) in `psql`. Side effects, all reversed: a scratch schema `k` and temporary tables (dropped); two short sessions with `pg_sleep` that ended on their own; **no setting changed, no restart this time** (the cluster was found stopped at the start of the lesson, as in the last few lessons, and restarted with the lab's start script; data intact). Meridian's tables were only read (still 200,000 orders). I made **no timing or performance measurements** and did not compare any engine's speed. **Versions matter**: the Oracle pages are the **23ai (Release 23)** documentation; the SQL Server pages are Microsoft Learn's current pages (version-specific notes are mentioned where the page gave them). Older and newer releases may differ.

---

## 0. Retrieval warm-up

1. In Lesson 59, which two engines returned `NULL` for `1/0` and which raised an error?
2. In Lesson 10, where do NULLs sort in PostgreSQL's ascending order?
3. In Lesson 41, why does a PostgreSQL reader not block a writer?
4. Predict: in PostgreSQL, is the empty string `''` the same as `NULL`? (Answer in 2.)

---

## 1. NULL, the empty string and concatenation

| | PostgreSQL 16.15 **[Observed]** | Oracle 23ai **[Documented]** | SQL Server **[Documented]** |
|---|---|---|---|
| `'' IS NULL` | `f` | **A zero-length character value is treated as NULL** (the page warns this may change in a future release and not to rely on it) | not covered by the pages I read |
| `'abc' \|\| NULL` | **NULL** (`coalesce(...)` showed `<NULL>`) | `||` is the exception to "NULL in, NULL out": the NULL operand is effectively ignored, so `'abc' \|\| NULL` is `'abc'` | `+` with NULL returns NULL when `CONCAT_NULL_YIELDS_NULL` is ON |
| NULL-safe concatenation | `concat('abc', NULL)` = `abc` (ignores NULLs) | `\|\|` itself | the setting treats NULL as empty when OFF, but **since SQL Server 2017 it is always ON**, and Microsoft deprecates the option |
| comparing to NULL | `= NULL` is never true (Lesson 9) | same: only `IS [NOT] NULL` test for NULL; `DECODE` treats two NULLs as equal | (standard behavior; not re-checked) |
| `NVL`-style helper | `COALESCE` | `NVL` and the standard `COALESCE` | `ISNULL` and `COALESCE` (**[Not verified]**) |

In PostgreSQL I also loaded the values `''`, `NULL`, `'x'` into a text column: `count(v)` was **2** (the empty string and `x` count), `count(*)` **3**, and the NULL count **1**; and a `NOT NULL` column **accepted `''`**.

**What follows (reasoning from the Oracle statement, not run):** on Oracle, a `NOT NULL` text column cannot hold an empty string (it would be NULL), `count(v)` would **not** count empty strings, and data copied from PostgreSQL with `''` values arrives as NULL. A unique or check constraint, a `WHERE v = ''` filter and an `IS NULL` report can all behave differently after a port. **Audit empty strings before migrating to Oracle** and decide what they mean.

**[Standard]** SQL treats `''` and NULL as different; PostgreSQL follows it.

---

## 2. Types

### 2.1 Dates and times

- **Oracle `DATE` includes a time** (year to second, **no fractional seconds and no time zone**; range 4712 BC to 9999 AD). `TIMESTAMP WITH TIME ZONE` stores the zone region or offset, with default fractional precision 6 (0 to 9) **[Documented]**. A column named `birth_date` of type `DATE` may therefore hold a time of day.
- **SQL Server** has `datetime`, `datetime2` and `datetimeoffset`. My reading tool reported that the overview page did not give these details and supplied from general knowledge: `datetime` covers 1753 to 9999 with about 3.33 ms steps and **rounds** fractions to .000, .003 or .007; `datetime2` covers year 1 to 9999 with up to 7 fractional digits; `datetimeoffset` adds an offset **[Not verified]**. Check the individual type pages before relying on the ranges.
- **PostgreSQL [Observed]:** `timestamp` keeps **microseconds** and rounds beyond that (`'2024-01-01 10:00:00.9999996'` became `10:00:01`, and `::timestamp(3)` turned `.1234567` into `.123`); the range check `0001-01-01` to `9999-12-31 23:59:59` worked; `timestamptz` stores an **instant**, not the offset you typed (`+09` input read back at `UTC` as `01:00:00`; Lesson 7).

### 2.2 Booleans and strings

- **Oracle:** the built-in type table lists `BOOLEAN`, and the Release **23ai** "what's new" pages list a **SQL `BOOLEAN` data type** and `SELECT` without `FROM` as new features **[Documented]**. Before 23ai, SQL had no boolean column type (PL/SQL did); code written for older releases uses numbers or characters instead **[Not verified for older releases]**.
- **Oracle strings:** use `VARCHAR2` (the page says `VARCHAR` has the same meaning today but may be redefined with different comparison semantics); the maximum is **4000 bytes** with `MAX_STRING_SIZE = STANDARD` or **32767 bytes** with `EXTENDED`, and sizes can be given in bytes or characters **[Documented]**. `NUMBER` has precision 1 to 38 and scale -84 to 127 **[Documented]**.
- **PostgreSQL [Observed]:** `VARCHAR2`, `NUMBER`, `NVARCHAR`, `DATETIME2` and `BIT` are **not types** here (`type "varchar2" does not exist`, `type "nvarchar" does not exist`, `type "number" does not exist`). Use `varchar`/`text`, `numeric`, `timestamp(p)` and `boolean`.

---

## 3. Limiting rows and ordering NULLs

| | PostgreSQL **[Observed]** | SQL Server **[Documented]** | Oracle **[Documented / Not verified]** |
|---|---|---|---|
| first *n* rows | `FETCH FIRST 2 ROWS ONLY` worked **even without `ORDER BY`** (returned 2 rows, unspecified which); `LIMIT` is PostgreSQL's own spelling | `TOP (n)`; Microsoft advises pairing it with `ORDER BY` because otherwise the rows are unpredictable | `FETCH FIRST n ROWS ONLY` in the modern row-limiting clause (I could not confirm from the page I read in which release it first appeared); the older `ROWNUM` pseudocolumn is assigned before `ORDER BY` is applied **[Not verified]** |
| skip *m*, take *n* | `ORDER BY id OFFSET 5 ROWS FETCH NEXT 2 ROWS ONLY` returned ids 6 and 7 | `ORDER BY ... OFFSET m ROWS FETCH NEXT n ROWS ONLY`: the clauses are part of `ORDER BY`; **cannot be combined with `TOP`** in one scope; Microsoft recommends a unique `ORDER BY` for paging | same `OFFSET ... FETCH` form **[Not verified for the exact release]** |
| NULL order | ascending: **last** (`1,2,NULL`); descending: **first** (`NULL,2,1`) | NULLs are the **lowest** values: ascending **first**, descending **last** | NULLs are treated as larger than any value, so ascending **last** and descending first; `NULLS FIRST/LAST` overrides **[Not verified from the page]** |
| `SELECT` without `FROM` | `SELECT 1` works | works (**[Not verified]**) | older releases need `FROM dual`; **23ai** adds `SELECT` without `FROM` **[Documented]** |

So PostgreSQL's default NULL order is the **same as Oracle's and the opposite of SQL Server's** (the Oracle side is not verified from the page). **Always write `NULLS FIRST` or `NULLS LAST`** (where supported) or sort on an explicit flag, as in Lesson 10.

**Pasted syntax in PostgreSQL [Observed]:** `SELECT TOP 3 * FROM orders` → `syntax error at or near "3"`; `SELECT 1 FROM dual` → `relation "dual" does not exist`; `WHERE ROWNUM <= 3` → `column "rownum" does not exist`.

---

## 4. Functions, operators and syntax pasted from other dialects

Each statement was run on PostgreSQL 16.15 **[Observed]**:

| Pasted construct | PostgreSQL result |
|---|---|
| `NVL(NULL, 1)` (Oracle) | `function nvl(unknown, integer) does not exist` |
| `ISNULL(NULL, 1)` (SQL Server) | `function isnull(unknown, integer) does not exist` |
| `COALESCE(NULL, 1)` (standard) | `1` |
| `GETDATE()` (SQL Server) | `function getdate() does not exist` |
| `SYSDATE` (Oracle) | `column "sysdate" does not exist` |
| `DECODE(1,1,'a','b')` (Oracle) | `function decode(integer, integer, unknown, unknown) does not exist` |
| `'a' + 'b'` (SQL Server concatenation) | `operator is not unique: unknown + unknown` |
| `LEN('abc')` (SQL Server) | `function len(unknown) does not exist` |
| `SELECT 1 AS [x]` (SQL Server brackets) | `syntax error at or near "["` |
| `DECLARE @n int = 1; SELECT @n` (T-SQL variables) | `syntax error at or near "@"` |
| `CAST('1' AS number)` (Oracle) | `type "number" does not exist` |

The PostgreSQL spellings: `COALESCE`, `CASE` (for `DECODE`), `now()` / `current_timestamp`, `length()` / `char_length()`, `||` or `concat()`, double quotes for quoted identifiers, `$1` parameters and PL/pgSQL `DECLARE` blocks (Lesson 29). **Procedural code (PL/SQL, T-SQL) is a separate, larger porting job** that this lesson does not run.

---

## 5. Identifiers and collation

- **Oracle:** unquoted identifiers are **case-insensitive and folded to UPPER case**; quoted identifiers keep their exact case and are case-sensitive (`"employees"`, `"Employees"` and `"EMPLOYEES"` can be three different objects). The maximum length is **128 bytes** at `COMPATIBLE` 12.2 or higher and **30 bytes** below that. Oracle recommends avoiding quoted identifiers **[Documented]**.
- **PostgreSQL [Observed]:** unquoted identifiers fold to **lower** case (`CREATE TABLE Employees` then `SELECT ... FROM EMPLOYEES` worked); a quoted `"Employees"` created a **second, distinct table** next to it (both then existed: two entries in `pg_tables`). The folding direction is **opposite to Oracle's**, which matters for the system catalogs and for tools that expect upper case.
- **SQL Server:** the default server collation depends on the operating-system locale; for English (United States) it is **`SQL_Latin1_General_CP1_CI_AS`**, case-**in**sensitive and accent-sensitive (Microsoft calls it kept for compatibility and suggests `Latin1_General_100_CI_AS_SC` instead). The collation decides comparisons and `ORDER BY`, and can be overridden per expression with `COLLATE` **[Documented]**. The page did **not** address uniqueness; a unique constraint is expected to use the column's collation, so under a case-insensitive collation `'Smith'` and `'SMITH'` would conflict, **but verify this** **[Not verified]**. Compare MySQL's behavior in Lesson 59.
- **PostgreSQL [Observed in Lesson 59]:** text comparison and unique indexes are case-sensitive by default.

---

## 6. Transactions, isolation and locking

### 6.1 What a reader does to a writer

**PostgreSQL [Observed]** (two sessions, the second with `lock_timeout = '1s'`):

```text
open READ in A, UPDATE in B    -> ok immediately
open UPDATE in A, SELECT in B  -> returned the old value immediately (A's uncommitted change not visible)
open UPDATE in A, UPDATE in B  -> ERROR: canceling statement due to lock timeout (after about 1 s)
```

Readers do not block writers and writers do not block readers (MVCC, Lesson 41); **writers block other writers on the same row**.

**SQL Server [Documented]:** the default level is `READ COMMITTED`, and what it means depends on the database option `READ_COMMITTED_SNAPSHOT`: **OFF** (the SQL Server default) means readers take **shared locks** and **can wait on writers**, and writers can wait on readers; **ON** makes each statement read a snapshot of committed data using row versions, with no read locks (Azure SQL Database enables it by default; turning it on needs no other open connections in the database). `SNAPSHOT` isolation gives a transaction-level snapshot but needs `ALLOW_SNAPSHOT_ISOLATION` first. Writers take exclusive locks at every level.

**Oracle:** default isolation is **read committed with statement-level read consistency** (each statement sees data committed when it began); **serializable** gives transaction-level consistency; there is also a read-only transaction mode. Oracle's multiversion design generally means readers do not wait for writers, using undo data to rebuild earlier row versions; writers still block other writers on the same rows. The transactions page I read **did not itself state** the isolation levels (my reading tool supplied them from general documentation), so mark this **[Documented in the concepts guide, not verified on that page]**; check the "Data Concurrency and Consistency" chapter.

**Consequence:** the **same application code** can behave differently by default. Code written for SQL Server's locking `READ COMMITTED` may rely on readers waiting for writers (it may even use `NOLOCK` hints to avoid the waiting **[Not verified]**); on PostgreSQL or Oracle no such wait exists. In the other direction, code that never saw a reader/writer deadlock on PostgreSQL can meet one on SQL Server with the default option.

### 6.2 DDL inside a transaction

- **PostgreSQL [Observed]:** `BEGIN; CREATE TABLE ddl_t (i int); INSERT ...; ROLLBACK;` left **no table** (`table_exists = f`) and **no inserted row** (`row9 = 0`). DDL is transactional (also Lessons 38, 52, 59).
- **Oracle [Documented]:** the database issues an **implicit `COMMIT` before and after every DDL statement** (`CREATE`, `DROP`, `RENAME`, `ALTER`); pending DML is committed first and the DDL then runs as its own transaction. So **a `ROLLBACK` after a `CREATE TABLE` undoes nothing**, and a half-finished migration stays half-finished (as in MySQL, Lesson 59).
- **SQL Server:** my reading tool reported that the `BEGIN TRANSACTION` page does not say whether DDL can be rolled back, and supplied from general knowledge that most DDL, such as `CREATE TABLE`, **is** transactional and that some statements (`CREATE DATABASE`) cannot run in a user transaction **[Not verified]**; the page does describe `SET XACT_ABORT ON` as turning run-time errors into an automatic rollback.

**Consequence for migrations (Lessons 52 and 58):** on Oracle, write small, idempotent, verifiable steps and a repair path; on PostgreSQL, a failed multi-statement migration can be fully rolled back.

---

## 7. Writes that return rows

**PostgreSQL [Observed]:**

```text
DELETE FROM r WHERE id = 5 RETURNING *            -> 5|5
UPDATE r SET v = v + 1 WHERE id = 2 RETURNING id, v  -> 2|2        (new values only)
old and new together (a CTE with FOR UPDATE and a self-join) -> 1|2
MERGE INTO r ... USING (VALUES ...) ...           -> MERGE 2        (PG 15+; worked on 16)
MERGE ... RETURNING                                -> syntax error on 16.15
```

**Newer versions close this gap.** On 18.1, `MERGE ... RETURNING merge_action(), r.*` works (PG 17+), and `UPDATE ... RETURNING old.v, new.v` returned `1 | 2` without the CTE (PG 18+).

(My first attempt at the old-and-new CTE failed with `column reference "v" is ambiguous`; I fixed the `SET v = r.v + 1` and reran.)

**SQL Server [Documented]:** the **`OUTPUT` clause** returns information about each row affected by `INSERT`, `UPDATE`, `DELETE` or `MERGE`, to the caller or into a table (`OUTPUT INTO`). Inside it, **`INSERTED`** holds the new values (not for `DELETE`) and **`DELETED`** the old values (not for `INSERT`), and in `MERGE` `$action` reports what happened to each row. This gives **old and new values at once**, which `RETURNING` in PostgreSQL 16 does not. Restrictions from the page: without `INTO` the target cannot have an enabled trigger for that action; `OUTPUT INTO` cannot target a table in a foreign key, with check constraints or enabled triggers; the order of output rows is **not guaranteed**; and **rows are returned to the client even if the statement later fails and rolls back, so do not use them after an error**.

**Oracle:** `RETURNING ... INTO` variables is the long-standing form **[Not verified here]**; the 23ai new-features list names "SQL UPDATE RETURN clause enhancements" **[Documented as a title only; I did not read the details]**. `MERGE` exists in all three **[Not verified for Oracle and SQL Server here; PostgreSQL observed]**.

Porting `RETURNING` to `OUTPUT` (or the reverse) is mostly mechanical, but **old-value access, triggers on the target and error behavior differ**, so test the cases above.

---

## 8. Clustered tables and primary keys

**SQL Server [Documented]:** a `PRIMARY KEY` constraint creates a **clustered index by default** (unless the table already has one, in which case the key is enforced by a nonclustered index); a table can have **one** clustered index; a table without one is a **heap**; and each **nonclustered index entry** locates its row through the **clustering key** (in a clustered table) or a direct row pointer (in a heap). So the table **is** its primary-key B-tree, and wide or random keys make every other index larger and cause page splits **[reasoned from the design; not measured]**. This is the same family of design as MySQL InnoDB (Lesson 59) and unlike PostgreSQL's heap, where indexes point to physical row locations (Lesson 30). Oracle's default table is also a heap, with an index-organized table as an option **[Not verified here]**.

---

## 9. Choosing and porting (guidance, not measured)

- **PostgreSQL** gives open source, strict typing, transactional DDL, rich SQL and extensions (the course's default); you operate it yourself or use a managed service (Lessons 44-52).
- **SQL Server** and **Oracle** are commercial products with their own tool chains, procedural languages (T-SQL, PL/SQL), enterprise features and licensing models. **I did not evaluate their features, editions, licensing or performance**, and make no claims about them; choose with your organization's requirements and the vendors' current documentation.
- **Porting checklist (derived from sections 1-8; each item a risk to test, not a proof):**
  1. **Empty strings** (Oracle): find them, decide NULL or a value.
  2. **Concatenation:** `||` / `+` / `concat()`, NULL behavior.
  3. **NULL ordering:** state it.
  4. **Row limiting:** `LIMIT`/`FETCH`, `TOP`, `ROWNUM`; `OFFSET` paging needs a unique order.
  5. **Types:** dates with time (Oracle `DATE`), `datetime` rounding, booleans (Oracle before 23ai), string byte/char limits.
  6. **Identifier case:** upper (Oracle) vs lower (PostgreSQL); avoid quoted identifiers.
  7. **Collation and uniqueness:** case sensitivity of comparisons and unique keys.
  8. **Isolation default and reader/writer blocking:** test concurrency on the target engine (Lesson 58: test on the real engine).
  9. **DDL in transactions:** migrations' atomicity.
  10. **`RETURNING` vs `OUTPUT`:** old values, triggers, error behavior.
  11. **Clustered key choice** (SQL Server) and its effect on indexes.
  12. **Procedural code, sequences/identity, hints, jobs, security model:** a separate effort (not covered).
- **Do not trust an automatic converter's output without a test suite on the target**; tools for converting schemas and data exist for both directions, but I did **not** run any, and the behavior differences above are exactly what a conversion can miss.

---

## 10. Meridian applications

- **Meridian on Oracle (hypothetical):** `orders.status` and `customers.name` empty strings would become NULL (audit first); `customers.email` uniqueness and comparisons should be re-decided; `orders.total` (`numeric(10,2)`) becomes `NUMBER(10,2)`; `placed_at timestamptz` becomes `TIMESTAMP WITH TIME ZONE`; booleans need 23ai or a numeric flag; `||` is fine, `COALESCE` is portable, `LIMIT` becomes `FETCH FIRST`; the migrations must tolerate implicit commits.
- **Meridian on SQL Server (hypothetical):** `||` becomes `+` or `CONCAT`; `LIMIT` becomes `TOP` / `OFFSET FETCH`; `ORDER BY` NULL order flips; `timestamptz` becomes `datetimeoffset`; `RETURNING` becomes `OUTPUT`; the primary key `id` becomes the **clustered** key (choose it deliberately); decide `READ_COMMITTED_SNAPSHOT` before moving a workload that assumed non-blocking reads.
- **Reasoned from this lesson's evidence; no port was attempted or run.**

---

## 11. Hands-on

**11.1** On PostgreSQL, check `'' IS NULL`, `'abc' || NULL`, `concat('abc', NULL)`, and the counts of `''` and NULL in a column.
**11.2** Sort `2, NULL, 1` ascending and descending; try `FETCH FIRST`, `OFFSET ... FETCH` and `LIMIT`.
**11.3** Paste an Oracle query and a T-SQL query into PostgreSQL; list every error and rewrite each to PostgreSQL.
**11.4** Create `Employees` and `"Employees"` in a scratch schema; query with different case.
**11.5** Show the reader-writer behavior with two `psql` sessions and `lock_timeout`.
**11.6** Run `BEGIN; CREATE TABLE ...; INSERT ...; ROLLBACK;` and check both.
**11.7** Write the old-and-new-value `UPDATE ... RETURNING` pattern with a CTE and compare it with T-SQL's `OUTPUT DELETED.x, INSERTED.x`.
**11.8** If you have SQL Server or Oracle, run every probe in sections 1-8 there and compare with the tables here; note the version and the settings (`READ_COMMITTED_SNAPSHOT`, `COMPATIBLE`, `MAX_STRING_SIZE`).
**11.9** Clean up scratch objects.

---

## 12. Incorrect examples

| Practice | Problem | Fix |
|---|---|---|
| Porting Oracle data with `''` values to PostgreSQL logic unchanged | Oracle stored them as NULL; PostgreSQL stores real empty strings | clean data; decide NULL vs `''` |
| Counting non-empty strings with `count(col)` on Oracle | empty strings (NULL) are not counted | explicit predicates |
| `'a' + 'b'` in PostgreSQL | `operator is not unique` | `'a' \|\| 'b'` or `concat` |
| `'abc' + NULL` assumed to be `'abc'` | NULL in SQL Server (always, since 2017) | `CONCAT` or `COALESCE` |
| `SELECT TOP 3` / `ROWNUM <= 3` in PostgreSQL | syntax error / unknown column | `LIMIT` or `FETCH FIRST` with `ORDER BY` |
| Paging without a unique `ORDER BY` | duplicate or missing rows across pages | add a unique tiebreaker |
| `ORDER BY` assuming the same NULL position everywhere | PostgreSQL and Oracle (ascending) last, SQL Server first | `NULLS FIRST/LAST` or a flag |
| Unquoted vs quoted mixed case | Oracle folds to upper, PostgreSQL to lower; quoted names are separate objects | lower-case, unquoted names |
| `READ_COMMITTED_SNAPSHOT` ignored on a port to SQL Server | readers block writers by default there | decide and test the option |
| Assuming a `ROLLBACK` undoes DDL on Oracle | implicit commit | small, idempotent steps (Lesson 58) |
| Using `OUTPUT` rows after a failed statement | rows are returned even if it later rolls back | ignore results on error |
| Treating Oracle `DATE` as a calendar date | it holds a time | `TRUNC` or a date-only convention, or a timestamp type |
| Trusting a converter | misses semantics (NULLs, collation, isolation) | tests on the target engine |

---

## 13. Common misconceptions

- "SQL is SQL": NULL/empty-string rules, concatenation, row limiting, NULL order, case folding and transaction behavior differ.
- "`''` is an empty value everywhere": it is NULL in Oracle (documented).
- "`||` means concatenation everywhere": it did in PostgreSQL and Oracle (and not by default in MySQL, Lesson 59); SQL Server uses `+`.
- "Readers never block writers": true in PostgreSQL (observed); in SQL Server it depends on `READ_COMMITTED_SNAPSHOT`.
- "DDL can be rolled back": PostgreSQL yes; Oracle no (implicit commit).
- "NULLs sort the same everywhere": SQL Server differs from PostgreSQL.
- "A port is a syntax translation": the semantic differences are the risk.
- "I read it in the docs, so it is true on my server": versions, editions and settings change behavior; this lesson's **[Documented]** claims were **not** run.

---

## 14. Performance and security implications

- **Locking defaults** change throughput under contention; test concurrency on the target engine (Lessons 42, 50, 58). I measured **no performance** here.
- **Clustered keys** (SQL Server, InnoDB) make key choice a physical design decision; random wide keys can enlarge every secondary index (**reasoned**, Lesson 59 measured the MySQL case).
- **Case-insensitive collation** affects login names, email uniqueness and account takeover risk (decide and enforce deliberately).
- **Empty-string-as-NULL** can silently bypass `NOT NULL` or `UNIQUE` expectations during a port, so validate constraints after migration.
- **`OUTPUT`/`RETURNING` before commit:** returned rows may belong to a transaction that later rolls back (the SQL Server warning); do not trigger external effects from them (Lesson 54: outbox).
- **Hint-based workarounds** (e.g. no-lock hints on SQL Server **[Not verified]**) trade correctness for speed; prefer the snapshot options where available.
- **Security models differ** (roles, row-level security, auditing, encryption features); I did not compare them here: see Lessons 48 and 49 for PostgreSQL and check the vendors' documentation.

---

## 15. Connections

- Lesson 6 (types) · Lesson 7 (time) · Lesson 9 (NULL comparisons) · Lesson 10 (ordering, paging) · Lesson 23 (constraints) · Lesson 29 (PL/pgSQL) · Lesson 30 (heap vs index) · Lesson 38 (transactions, DDL) · Lesson 40-42 (isolation, MVCC, locks) · Lesson 48-49 (roles, RLS, security) · Lesson 52 and 58 (migrations, testing on the real engine) · Lesson 54 (outbox) · Lesson 59 (MySQL and SQLite).

---

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What is `'' IS NULL` in PostgreSQL, and what does the Oracle documentation say about a zero-length character value?
- **B2.** What does `'abc' + NULL` return in SQL Server (current versions) and `'abc' || NULL` in PostgreSQL?
- **B3.** Name three pieces of Oracle or T-SQL syntax that fail in PostgreSQL, and their PostgreSQL replacements.

**Predict the output**
- **P1.** On PostgreSQL: `SELECT count(v) FROM (VALUES (''), (NULL), ('x')) t(v)`.
- **P2.** On PostgreSQL: ascending order of `2, NULL, 1`.
- **P3.** Two sessions on PostgreSQL: A updates row 1 and holds the transaction; B runs `SELECT` on row 1, then `UPDATE` on row 1.
- **P4.** `BEGIN; CREATE TABLE t (i int); ROLLBACK;` on PostgreSQL and on Oracle (per the documentation).

**Query correction**
- **Q1.** Rewrite for PostgreSQL: `SELECT TOP 5 name + ' ' + city FROM customers ORDER BY name`.
- **Q2.** Rewrite for PostgreSQL: `SELECT NVL(phone, 'n/a'), SYSDATE FROM customers WHERE ROWNUM <= 5`.
- **Q3.** Write the PostgreSQL equivalent of T-SQL `UPDATE t SET v = v + 1 OUTPUT DELETED.v, INSERTED.v WHERE id = 2`.

**Intermediate**
- **I1.** List the checks you would run on Meridian data before loading it into Oracle.
- **I2.** Explain why the same code can deadlock on SQL Server (default) and not on PostgreSQL, and give two ways to change that on SQL Server (per the documentation).
- **I3.** Design a migration framework rule set for Oracle given its DDL behavior.

**Advanced**
- **A1.** Plan the port of a PostgreSQL service with `RETURNING`, arrays, partial indexes and transactional-DDL migrations to SQL Server. List what you can verify from this lesson, and what you must research or test.
- **A2.** An ORM generates `LIMIT/OFFSET` for PostgreSQL. What changes to paging correctness must you check when the target is SQL Server or Oracle?
- **A3.** You are asked "which is faster, PostgreSQL, SQL Server or Oracle?" Explain why this lesson does not answer it and what a fair test would require.

**Debugging challenges**
- **D1.** After loading data from PostgreSQL to Oracle, a report that counts customers with a phone number is too low. Why?
- **D2.** A ported report shows NULL dates first on SQL Server but last on PostgreSQL. Why, and how do you fix it?
- **D3.** A migration script on Oracle failed halfway and rerunning it errors with "already exists". Why did the earlier statements persist?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** `false` in PostgreSQL (observed); Oracle's documentation says a zero-length character value is treated as NULL (1).
**B2.** NULL in SQL Server (always ON since 2017); NULL in PostgreSQL (use `concat` for NULL-safe) (1).
**B3.** `NVL` → `COALESCE`; `SELECT TOP n` → `LIMIT n`/`FETCH FIRST n ROWS ONLY`; `GETDATE()`/`SYSDATE` → `now()`; `+` string concat → `||`; `DECODE` → `CASE` (4).

**P1.** `2` (empty string and `x`) (1).
**P2.** `1, 2, NULL` (3).
**P3.** The `SELECT` returns immediately with the old value; the `UPDATE` waits until A commits or rolls back (6.1).
**P4.** PostgreSQL: the table does not exist after the rollback. Oracle: it exists (implicit commit after DDL, per the documentation) (6.2).

**Q1.** `SELECT name || ' ' || city FROM customers ORDER BY name LIMIT 5` (3, 4).
**Q2.** `SELECT COALESCE(phone, 'n/a'), now() FROM customers LIMIT 5` (or `ORDER BY` with a key; the `ROWNUM` form picks arbitrary rows) (3, 4).
**Q3.** `WITH old AS (SELECT id, v FROM t WHERE id = 2 FOR UPDATE), upd AS (UPDATE t SET v = t.v + 1 FROM old WHERE t.id = old.id RETURNING t.id, t.v AS new_v) SELECT old.v AS old_v, upd.new_v FROM old JOIN upd USING (id)` (7; the pattern was run on a one-row table).

**I1.** Empty strings in text columns (and what they should mean), `date`/`timestamptz` handling, uniqueness and case rules for emails, identifier names (case, length, reserved words), numeric precision, boolean columns, any `NOT NULL` columns that currently hold `''` (1, 2, 5).
**I2.** With `READ_COMMITTED_SNAPSHOT` OFF readers take shared locks and can wait on writers (and form lock cycles); PostgreSQL's MVCC readers take no such locks. On SQL Server: turn `READ_COMMITTED_SNAPSHOT` ON, or use `SNAPSHOT` isolation after enabling `ALLOW_SNAPSHOT_ISOLATION` (6.1; documented, not run).
**I3.** Because DDL implicitly commits: small single-purpose migration files, idempotent guards where available, post-checks, an explicit repair or restore path, no reliance on rollback, record the history in a table in a separate transaction (6.2, Lessons 52 and 58).

**A1.** Verifiable here: `RETURNING` becomes `OUTPUT` with `INSERTED`/`DELETED` (documented), `||` becomes `+`/`CONCAT`, `LIMIT` becomes `TOP`/`OFFSET FETCH`, NULL order differs, case-insensitive default collation, clustered primary key by default, locking `READ COMMITTED` unless the snapshot option is on. Must research or test: arrays (no equivalent verified), partial indexes (filtered indexes, **not verified**), transactional-DDL behavior and migration tooling, procedural code, constraint and trigger differences, performance.
**A2.** Paging needs a unique `ORDER BY`; `OFFSET ... FETCH` requires `ORDER BY` on SQL Server and cannot be combined with `TOP`; NULL placement changes the page contents; `OFFSET` deep paging still reads and discards rows (Lesson 59 measured it on PostgreSQL); consider keyset paging (7).
**A3.** Nothing in this lesson measured performance, and speed depends on workload, schema, indexes, configuration, hardware and version. A fair test needs the same data and queries, tuned configurations for each engine, warm and cold runs, concurrency, repeated runs and published methodology, plus license terms that permit publishing results (some products restrict this: **[Not verified]**, check the license).

**D1.** On the PostgreSQL side empty strings counted; on Oracle they are NULL and `count(phone)` skips them (1).
**D2.** SQL Server sorts NULLs as the lowest values, so ascending puts them first; PostgreSQL's ascending puts them last. Use an explicit sort flag, or `CASE WHEN col IS NULL THEN 1 ELSE 0 END` first (3).
**D3.** Oracle commits implicitly before and after each DDL statement, so the earlier statements are permanent (6.2).

</details>

---

## 17. Interview preparation

**Q1. "What happens with an empty string in Oracle?"** It is treated as NULL, so `NOT NULL`, `count` and comparisons behave differently from PostgreSQL. *Evaluates:* porting awareness.
**Q2. "How do you concatenate with NULLs across the three engines?"** PostgreSQL `||` gives NULL (use `concat`); Oracle's `||` ignores NULL; SQL Server `+` gives NULL (always, since 2017). *Evaluates:* precision.
**Q3. "How do the defaults for reader/writer blocking differ?"** PostgreSQL MVCC readers do not block writers; SQL Server `READ COMMITTED` by default uses shared locks and can block (snapshot option changes it); Oracle uses multiversion read consistency. *Evaluates:* concurrency.
**Q4. "Which of the three can roll back DDL?"** PostgreSQL yes (observed); Oracle no, implicit commits (documented); SQL Server mostly yes per general knowledge (verify). *Evaluates:* migration design.
**Q5. "How do you limit rows portably?"** `OFFSET ... FETCH` with a unique `ORDER BY` where supported, otherwise the dialect's form (`LIMIT`, `TOP`); state NULL order. *Evaluates:* paging.
**Q6. "What is `OUTPUT` in T-SQL?"** The clause that returns old (`DELETED`) and new (`INSERTED`) values of affected rows; rows can be returned even if the statement later rolls back. *Evaluates:* dialect knowledge.
**Q7. "Why is a clustered primary key a design decision?"** The table is stored in key order and every other index carries the key. *Evaluates:* physical design.
**Q8. "How do you responsibly compare engines?"** Define workload and fairness, use each engine's documented tuning, repeat, publish methodology, verify claims by running them. *Evaluates:* rigor.

---

## 18. Practical challenge

Write a **porting report** for moving Meridian (200,000 orders, 10,000 customers, 60 products, 4,001 order items) from PostgreSQL to **one** of SQL Server or Oracle:

1. A **data audit on PostgreSQL** (run it): empty strings per text column, NULL counts, maximum text lengths in bytes and characters, duplicate emails ignoring case, timestamp ranges and precision, numeric scales.
2. A **type mapping table** for every Meridian column (with the target-engine documentation page cited for each non-obvious mapping).
3. A **SQL translation table** for ten of your own PostgreSQL queries (limit, concatenation, `RETURNING`, NULL order, date arithmetic, upsert, `ILIKE`, arrays if any, window functions, recursive CTEs), marking each translation **verified on a target server** or **unverified**.
4. A **concurrency note**: the target's default isolation and reader/writer behavior with the setting you would choose.
5. A **migration-script rule set** reflecting the target's DDL transaction behavior.
6. A **risk list** ranked by silent-corruption potential (empty strings, collation, rounding, truncation, NULL order) with a test for each.
7. A short statement of **what you could not verify** without a target server.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson (PostgreSQL 16.15 only):** NULL and empty-string checks and counts, concatenation with NULL, NULL ordering, `FETCH FIRST`, `OFFSET ... FETCH`, pasted-dialect error messages (`TOP`, `dual`, `ROWNUM`, `NVL`, `ISNULL`, `GETDATE`, `SYSDATE`, `DECODE`, `+`, `LEN`, brackets, `@var`, `number`, `varchar2`, `nvarchar`), identifier folding and quoted identifiers, timestamp rounding and range, reader/writer blocking with two sessions, transactional DDL, `DELETE/UPDATE ... RETURNING`, the old-and-new CTE, `MERGE` and `MERGE ... RETURNING` on 16.15.

**Read in vendor documentation, not run:** Oracle empty string and NULL, `||` with NULL, `DATE` with time, `VARCHAR2` limits, `NUMBER` ranges, `BOOLEAN` and `SELECT` without `FROM` in 23ai, identifier folding and length, implicit commit around DDL; SQL Server default isolation and `READ_COMMITTED_SNAPSHOT`, `SNAPSHOT`, `OUTPUT`, `CONCAT_NULL_YIELDS_NULL`, `OFFSET/FETCH` and `TOP`, NULL ordering, default collation, clustered primary keys.

**Not verified or not covered:** every item marked **[Not verified]**; SQL Server's transactional DDL, `datetime` details and filtered indexes; Oracle NULL order from the page, row-limiting release, `RETURNING INTO`, index-organized tables, `MERGE`; stored procedure languages; sequences and identity; hints; security and licensing features; performance of any engine; behavior on older or newer releases than those documented.

A good answer: audit data on the source first; cite the documentation for each mapping and **mark each claim run or not run**; test the risky behaviors (empty strings, collation, NULL order, isolation) on a real target before cutover; and never present documented behavior as measured.

</details>

---

## 19. Key takeaways

- **I could not run SQL Server or Oracle** (their download hosts and registries were blocked, no Docker daemon): PostgreSQL results are **observed**, the others are **documented, not run**, and some background is **not verified**.
- **NULL vs empty string:** PostgreSQL `'' IS NULL` is `f` (and a `NOT NULL` column accepted `''`; `count(v)` over `'', NULL, 'x'` was **2**); Oracle documents a zero-length string as **NULL**; `'abc' || NULL` is **NULL** in PostgreSQL and `'abc'` in Oracle; SQL Server's `+` with NULL is NULL, **always** since 2017.
- **Types:** Oracle `DATE` includes time (no fraction or zone); Oracle `BOOLEAN` and `SELECT` without `FROM` are 23ai features; Oracle `VARCHAR2` is 4000 bytes (standard) or 32767 (extended); PostgreSQL rounded `.9999996` to the next second and rejected `varchar2`, `number`, `nvarchar`.
- **Rows and NULLs:** PostgreSQL ascending NULLs **last**; SQL Server NULLs are lowest (ascending **first**); `FETCH FIRST` and `OFFSET ... FETCH` worked in PostgreSQL; `TOP`, `dual` and `ROWNUM` failed there.
- **Pasted syntax:** `NVL`, `ISNULL`, `GETDATE`, `SYSDATE`, `DECODE`, `'a' + 'b'`, `LEN`, `[x]` and `@n` all failed on PostgreSQL; `COALESCE` worked.
- **Identifiers:** Oracle folds unquoted names to **upper** case (documented); PostgreSQL to **lower** (observed, and a quoted `"Employees"` was a second table).
- **Collation:** SQL Server's default for English (US) is **case-insensitive** (documented); uniqueness impact not verified.
- **Locking:** in PostgreSQL a reader did not block a writer and vice versa (**ok immediately**), while two writers waited (lock timeout after about **1 s**); SQL Server's default `READ COMMITTED` takes shared locks unless `READ_COMMITTED_SNAPSHOT` is ON (documented).
- **DDL:** PostgreSQL rolled back a `CREATE TABLE` and an insert; **Oracle implicitly commits around DDL** (documented).
- **Returning rows:** PostgreSQL `RETURNING` gives new values (old and new via a CTE gave **1|2**); `MERGE ... RETURNING` was a syntax error on 16.15; SQL Server `OUTPUT` gives `INSERTED`/`DELETED` and may return rows even if the statement later fails.
- **Clustered keys:** a SQL Server primary key is **clustered by default** (documented), like InnoDB (Lesson 59) and unlike PostgreSQL's heap.
- **A port is a semantic project, not a syntax conversion: audit data, test behaviors on the real target, and mark what you did and did not verify.**

---

## 20. References

- PostgreSQL: `SELECT` (`FETCH FIRST`, `OFFSET`, `NULLS FIRST/LAST`) <https://www.postgresql.org/docs/current/sql-select.html>; `INSERT/UPDATE/DELETE ... RETURNING` <https://www.postgresql.org/docs/current/dml-returning.html>; `MERGE` <https://www.postgresql.org/docs/current/sql-merge.html>; explicit locking <https://www.postgresql.org/docs/current/explicit-locking.html>; identifiers <https://www.postgresql.org/docs/current/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS>; date/time types <https://www.postgresql.org/docs/current/datatype-datetime.html>
- Oracle Database 23ai SQL Language Reference: NULLs <https://docs.oracle.com/en/database/oracle/oracle-database/23/sqlrf/Nulls.html>; data types <https://docs.oracle.com/en/database/oracle/oracle-database/23/sqlrf/Data-Types.html>; database object names and qualifiers <https://docs.oracle.com/en/database/oracle/oracle-database/23/sqlrf/Database-Object-Names-and-Qualifiers.html>; `SELECT` <https://docs.oracle.com/en/database/oracle/oracle-database/23/sqlrf/SELECT.html>; changes in release 23ai <https://docs.oracle.com/en/database/oracle/oracle-database/23/sqlrf/Changes-in-This-Release-for-Oracle-Database-SQL-Language-Reference.html>
- Oracle Database 23ai Concepts: transactions <https://docs.oracle.com/en/database/oracle/oracle-database/23/cncpt/transactions.html>; data concurrency and consistency <https://docs.oracle.com/en/database/oracle/oracle-database/23/cncpt/data-concurrency-and-consistency.html> (**the second page I did not read; named for follow-up**)
- Microsoft Learn (SQL Server): `SET TRANSACTION ISOLATION LEVEL` <https://learn.microsoft.com/en-us/sql/t-sql/statements/set-transaction-isolation-level-transact-sql>; `OUTPUT` clause <https://learn.microsoft.com/en-us/sql/t-sql/queries/output-clause-transact-sql>; `SET CONCAT_NULL_YIELDS_NULL` <https://learn.microsoft.com/en-us/sql/t-sql/statements/set-concat-null-yields-null-transact-sql>; collation and Unicode support <https://learn.microsoft.com/en-us/sql/relational-databases/collations/collation-and-unicode-support>; `ORDER BY` (`OFFSET/FETCH`, NULL ordering) <https://learn.microsoft.com/en-us/sql/t-sql/queries/select-order-by-clause-transact-sql>; clustered and nonclustered indexes <https://learn.microsoft.com/en-us/sql/relational-databases/indexes/clustered-and-nonclustered-indexes-described>; date and time types <https://learn.microsoft.com/en-us/sql/t-sql/data-types/date-and-time-types>; `BEGIN TRANSACTION` <https://learn.microsoft.com/en-us/sql/t-sql/language-elements/begin-transaction-transact-sql>
