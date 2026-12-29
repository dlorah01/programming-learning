---
layout: default
title: "Lesson 59 — PostgreSQL vs MySQL vs SQLite"
---

# Lesson 59 — PostgreSQL vs MySQL vs SQLite

**Module 21 — SQL Dialects and Database Comparisons** · Lesson 1 of 2
**Prerequisites:** [Lesson 6](06_numeric_text_boolean_types.md) (numeric, text, boolean types), [Lesson 7](07_temporal_types_time_zones.md) (time types), [Lesson 9](09_filtering_predicates_pattern_matching.md) (comparisons, `LIKE`), [Lesson 10](10_sorting_and_pagination.md) (sorting, NULL order), [Lesson 11](11_aggregates_group_by_having.md) (`GROUP BY`), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints), [Lesson 31](31_composite_partial_expression_indexes.md) (partial and covering indexes), [Lesson 35](35_explain_and_cost_model.md) (plans), [Lesson 38](38_transactions_acid.md) (transactions), [Lesson 40](40_anomalies_isolation_levels.md) (isolation), [Lesson 42](42_locking_deadlocks.md) (locks), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations).
**Next:** Lesson 60 — PostgreSQL vs SQL Server vs Oracle (see [roadmap](00_roadmap.md)).

**Scope:** the three most widely used open-source SQL engines, **compared by running the same statements on all three**. **PostgreSQL 16.15**, **MySQL 8.0.46 (InnoDB)** and **SQLite 3.53.1**: value semantics (division, comparison, NULL order, concatenation), **type strictness** (what each engine does with `'abc'` in an integer column), **text, collation and time** traps, **transactions and DDL**, **isolation defaults and locking** (including MySQL gap locks and SQLite's single writer), **constraints** (the MySQL foreign key that is silently ignored), a **feature matrix**, and the **same table and plans** in all three. The goal is **not a ranking**: it is to know which of your PostgreSQL habits are portable, which are traps in the other engines, and when each engine is the right tool. Lesson 60 does the same for SQL Server and Oracle.

Labels: **[Standard]**, **[PG]**, **[MySQL]**, **[SQLite]**, and **observed** (I ran it) versus **documented, not run**.

**About the outputs:** every output below was **produced by running the statement** on: the lab's **PostgreSQL 16.15** (Unix socket, `postgres`, `trust`); **MySQL 8.0.46** (Ubuntu's `mysql-server-core-8.0` package, `utf8mb4` / `utf8mb4_0900_ai_ci`, `REPEATABLE-READ`, **default `sql_mode`**: `ONLY_FULL_GROUP_BY, STRICT_TRANS_TABLES, NO_ZERO_IN_DATE, NO_ZERO_DATE, ERROR_FOR_DIVISION_BY_ZERO, NO_ENGINE_SUBSTITUTION`); and **SQLite 3.53.1**, the version linked into the Python 3 `sqlite3` module (the system package, 3.45.1, was not used). **Side effects, all reversed:** I installed the MySQL server and client packages with `apt`, ran the server by hand (`--no-defaults`, data directory under `/tmp`, TCP port 3307 on localhost, run as the OS user `postgres` because the package created no `mysql` user), set its `local_infile` to `ON` for a CSV load, then **shut it down, deleted its files and purged both packages**; I also created and removed a temporary `policy-rc.d` file so `apt` would not start a service. In PostgreSQL I used a scratch schema `k` (dropped). **No PostgreSQL setting changed; Meridian's tables were only read** (still 200,000 orders). The cluster was **found stopped again** at the start of this lesson and restarted with the lab's start script (data intact). Because the MySQL server was a **plain default build, not tuned, not replicated, not behind a proxy**, results describe **defaults**; production installs often change `sql_mode`, collations and engine settings. **MariaDB, MySQL 5.7 or 9.x, other SQLite versions and other PostgreSQL versions were not run**; MariaDB is a separate project whose behavior differs in places, so do **not** assume the MySQL results hold for it. Results are single runs; I report **values, error messages, counts and plan shapes, no timings**, so nothing here is a benchmark, and sizes in section 9 are **not like-for-like** (different types and layouts).

---

## 0. Retrieval warm-up

1. In Lesson 40, what are the default isolation level and the main anomaly allowed at that level in PostgreSQL?
2. In Lesson 11, what does PostgreSQL do with `SELECT cat, name, max(price) FROM g GROUP BY cat`, and why?
3. In Lesson 31, when can an index answer a query without visiting the table?
4. Predict: `SELECT 5/2` in PostgreSQL returns what, and what type is it? What would you expect in MySQL? (Answer in 1.)

---

## 1. Value semantics: the same text, different answers

Each row is a statement I ran on all three engines.

| Statement | PostgreSQL 16.15 | MySQL 8.0.46 | SQLite 3.53.1 |
|---|---|---|---|
| `SELECT 5/2` | `2` (integer) | `2.5000` | `2` |
| `SELECT 5.0/2` type | `numeric` | not probed | `real` |
| `SELECT 0.1+0.2=0.3` | `t` (`numeric` literals) | `1` (`decimal` literals) | `0` (the sum is `0.30000000000000004`, a float) |
| `SELECT 1/0` | **error** `division by zero` | `NULL` plus **warning 1365** `Division by 0` | `NULL` |
| `'a' = 'A'` | `f` | **`1`** | `0` |
| `'a' = 'a '` | `f` | `0` | `0` |
| `'abc' LIKE 'ABC'` | `f` | **`1`** | **`1`** (ASCII only) |
| `'a' \|\| 'b'` | `ab` | **`0`** plus warning 1287 (`\|\|` is a deprecated synonym for `OR`) | `ab` |
| sort ascending `2, NULL, 1` | `1, 2, NULL` (nulls **last**) | `NULL, 1, 2` (nulls **first**) | `NULL, 1, 2` (nulls first) |
| `1 = '1abc'` | **error** `invalid input syntax for type integer: "1abc"` | `1` plus warning 1292 `Truncated incorrect DOUBLE value` | `0` |
| `'abc' + 1` | **error** `invalid input syntax for type integer` | `1` plus warning 1292 | `1` |
| `TRUE + TRUE` | **error** `operator does not exist: boolean + boolean` | `2` | `2` |
| `'10' < '9'` and `10 < 9` | `t`, `f` | `1`, `0` | `1`, `0` |

What this shows:

- **PostgreSQL is the strictest.** It raises errors where MySQL warns and SQLite coerces. A query that "works" in MySQL or SQLite may be hiding a wrong comparison (`1 = '1abc'` was **true** in MySQL).
- **Integer division:** PostgreSQL and SQLite truncate (`5/2 = 2`); MySQL's `/` returns a decimal (use `DIV` for integers, **documented, not run**).
- **Default text comparison** in MySQL is **case-insensitive** (`utf8mb4_0900_ai_ci`: accent- and case-insensitive); in PostgreSQL and SQLite it is **exact** (SQLite's `LIKE` is case-insensitive for ASCII while `=` is not). This matters for **uniqueness** (section 3).
- **`||`** concatenates in PostgreSQL and SQLite; in MySQL's default mode it is **logical OR** (returned `0`). Use `CONCAT()` in MySQL; `PIPES_AS_CONCAT` mode changes this (**documented, not run**).
- **NULL ordering** differs: Lesson 10's `NULLS LAST` default in PostgreSQL is not the MySQL or SQLite default. Always state it (`NULLS FIRST/LAST` exists in PostgreSQL and SQLite; MySQL does not accept it, **not run**).
- **Float versus exact:** PostgreSQL and MySQL treat `0.1` as an exact decimal; SQLite treats it as a **float** (`0.30000000000000004`), and its `NUMERIC` columns may store a float (section 9).

---

## 2. Type strictness: what each engine does with bad data

I created one table in each engine (`i int, v varchar(3), d date, n numeric(5,2) [decimal(5,2) in MySQL], s smallint`) and inserted one bad value at a time.

| Insert | PostgreSQL | MySQL (default, strict) | MySQL (`sql_mode=''`) | SQLite (ordinary table) |
|---|---|---|---|---|
| `'abc'` into `int` | error `invalid input syntax for type integer` | error 1366 `Incorrect integer value` | **stored `0`** + warning | **stored as text `abc`** |
| `3000000000` into `int` | error `integer out of range` | error 1264 | **stored `2147483647`** (clamped) | stored (integers are 64-bit) |
| `40000` into `smallint` | error `smallint out of range` | error 1264 | **stored `32767`** | stored `40000` |
| `'abcdef'` into `varchar(3)` | error `value too long for type character varying(3)` | error 1406 `Data too long` | **stored `abc`** (truncated) | stored `abcdef` (length 6; the `(3)` is ignored) |
| `'2024-02-30'` into `date` | error `date/time field value out of range` | error 1292 `Incorrect date value` | **stored `0000-00-00`** | stored as text |
| `12345.678` into `numeric(5,2)` | error `numeric field overflow` | error 1264 `Out of range` | **stored `999.99`** | stored as a float, `12345.678` |
| `123.456` into `numeric(5,2)` | stored **`123.46`** (rounded) | stored 123.46 + note 1265 `Data truncated` | same | stored as a float, `123.456` |
| `'0000-00-00'` into `date` | error | error 1292 | **stored; `d IS NULL` is false (`0`)** | text |

Observations:

- **MySQL's strictness is a setting, not a property of the engine.** With the default `sql_mode` it behaves like PostgreSQL (errors), but a client, a legacy config or a session that runs `SET sql_mode=''` turns errors into **silent clamping, truncation and zero dates** (warnings only). Check `@@sql_mode` on every environment (Lesson 58: environment drift).
- **SQLite is dynamically typed.** The declared type sets only an **affinity**: `VARCHAR(3)` is just text affinity and its length is **not enforced**, and a non-numeric value is stored as given in an `INTEGER` column; this is documented SQLite behavior ([datatype docs](https://www.sqlite.org/datatype3.html)). **`STRICT` tables** (added in SQLite 3.37.0) enforce types: in my test inserting `'abc'` into a `STRICT` integer column failed with `cannot store TEXT value in INTEGER column`. You must **opt in per table**.
- PostgreSQL **rounds** an over-precise numeric (`123.46`); MySQL also stores `123.46` but **reports a note**; neither complains in the way they do for overflow.

---

## 3. Text, collation, time and identifiers

### 3.1 Collation changes uniqueness

```sql
CREATE TABLE em (e varchar(30) UNIQUE);
INSERT INTO em VALUES ('Ann@x.com');
INSERT INTO em VALUES ('ann@x.com');
```

PostgreSQL and SQLite **accepted both**. MySQL failed: `ERROR 1062 (23000): Duplicate entry 'ann@x.com' for key 'em.e'` because the default collation treats them as equal. Neither is "right": decide whether emails are case-insensitive and enforce it **explicitly** (in PostgreSQL with `lower(e)` in a unique index, Lesson 31, or the `citext` extension, **not run**; in MySQL by collation).

### 3.2 Character sets and length

- **MySQL's `utf8` is the old 3-byte `utf8mb3`**: inserting an emoji into a `utf8mb3` column failed (`Incorrect string value: '\xF0\x9F\x98\x80'`); in a `utf8mb4` column it worked (`char_length` 1, `length` 4). The server default here was `utf8mb4`.
- **`LENGTH('é😀')`** returned **2** in PostgreSQL and SQLite (characters) and **6** in MySQL (**bytes**); MySQL's `CHAR_LENGTH` returned 2. The same function name means different things.

### 3.3 Time ranges

- MySQL `TIMESTAMP '2038-01-20 00:00:00'` **failed** (`Incorrect datetime value`), while `DATETIME` accepted the same value. PostgreSQL's `timestamptz` accepted 2038 (and `date '9999-12-31'`). **Time zones:** MySQL `TIMESTAMP` is converted to and from the session time zone, `DATETIME` is not; PostgreSQL's `timestamptz` and `timestamp` follow Lesson 7. **SQLite has no date or time type**: dates are text, numbers or Julian days, and `'2024-02-30'` was stored as text without complaint (section 2).

### 3.4 Quoting and identifier case

| Test | PostgreSQL | MySQL | SQLite |
|---|---|---|---|
| `SELECT "abc"` | **error** `column "abc" does not exist` (double quotes are identifiers) | returns the string `abc` | returns the string `abc` (a fallback when no such column exists) |
| `CREATE TABLE MixedCase` then `SELECT ... FROM mixedcase` | works (unquoted names fold to lower case) | **error 1146** `Table 'k.mixedcase' doesn't exist` (`lower_case_table_names = 0` on this Linux server) | works (case-insensitive) |

**[Standard]** says double quotes delimit identifiers and single quotes strings; MySQL's default treats double quotes as strings, and SQLite accepts the string fallback for compatibility. MySQL table-name case sensitivity **depends on the operating system and a startup setting**, so a schema that works on a Mac laptop can fail on Linux (the observed `lower_case_table_names = 0` here).

---

## 4. Transactions and DDL

**Transactional DDL.** `BEGIN; CREATE TABLE a (i int); ROLLBACK;` then check for the table:

```text
PostgreSQL: table does not exist (rolled back)
MySQL:      table exists            (the CREATE TABLE committed implicitly)
SQLite:     table does not exist (rolled back)
```

And in MySQL, `BEGIN; INSERT INTO ic VALUES (1); CREATE TABLE ic2 (i int); ROLLBACK;` left **1 row** in `ic`: the DDL **implicitly committed the open transaction** (the insert too), so the `ROLLBACK` undid nothing. SQLite's equivalent left **0 rows** (all rolled back). (My PostgreSQL version of this second test was invalid because `psql -c` with several statements already runs them as one implicit transaction, so I do not report it; transactional DDL in PostgreSQL is shown by the first test and Lessons 38 and 52.)

**Consequence for migrations (Lessons 52 and 58):** in PostgreSQL and SQLite a failed multi-statement migration can leave **nothing** behind; in MySQL each DDL statement commits, so a failure halfway leaves a **partially applied** migration that a migration tool must detect and repair. This changes how you write and test migrations for MySQL (smaller steps, explicit checks).

**Identity gaps** after a conflict (a `UNIQUE` violation ignored by `ON CONFLICT DO NOTHING` / `INSERT IGNORE` / `INSERT OR IGNORE`, then a new row): PostgreSQL gave id **3**, MySQL id **3**, SQLite id **2**. Sequences and auto-increment counters are not transactional in PostgreSQL and InnoDB (Lesson 38; gaps are normal); SQLite's `INTEGER PRIMARY KEY` without `AUTOINCREMENT` uses "largest rowid + 1" and did not skip.

---

## 5. Isolation and locking

### 5.1 Defaults differ

`SHOW default_transaction_isolation` gave **`read committed`** in PostgreSQL; `@@transaction_isolation` gave **`REPEATABLE-READ`** in MySQL.

I ran session A: `BEGIN; read row 10; sleep 3 s; read row 10 again; COMMIT`, and while A slept session B committed `UPDATE r SET v = v + 100 WHERE id = 10`:

```text
PostgreSQL (read committed): A sees first v=1, second v=101   <- non-repeatable read
MySQL (repeatable read):     A sees first v=1, second v=1     <- same snapshot
```

So **the same code can behave differently** because the **default level** differs: code written against MySQL's snapshot may break on PostgreSQL's default, and code that relies on seeing fresh data may break on MySQL's. Set the level explicitly where it matters (Lesson 40). Both engines are MVCC (Lesson 41); I did **not** inspect MySQL's undo-log implementation (**documented, not run**).

### 5.2 Gap locks (MySQL, repeatable read)

Table `r` has ids 10 and 20. Session A: `BEGIN; SELECT * FROM r WHERE id BETWEEN 11 AND 19 FOR UPDATE;` (no rows match). Session B (with a 2-second wait limit): `INSERT INTO r VALUES (15, 9)`.

```text
PostgreSQL: insert OK immediately (nothing was locked: the range was empty)
MySQL:      ERROR 1205: Lock wait timeout exceeded   (waited about 2 s)
```

InnoDB under `REPEATABLE READ` locks the **gap** to protect the range from phantoms; PostgreSQL's row locks lock rows that exist (Lesson 42), and its repeatable read uses a snapshot (and serializable adds predicate checks) to prevent phantoms without a gap lock (Lesson 40). In MySQL, `SELECT ... FOR UPDATE` on a range can block inserts of **new** keys and produce surprising deadlocks (**documented behavior; I ran only this one case**).

### 5.3 SQLite: one writer

SQLite allows **many readers but one writer at a time** per database file ([when to use SQLite](https://www.sqlite.org/whentouse.html)). Two connections to one file, with **no busy timeout** (I set `timeout=0` so the failure is immediate; the Python default waits 5 seconds):

```text
journal_mode = delete (the default)
  A: BEGIN IMMEDIATE; INSERT ...      (open write transaction)
  B reads                           -> returned (1,)        (A's uncommitted row not visible)
  B writes                          -> ERROR: database is locked
journal_mode = WAL (after PRAGMA journal_mode=WAL)
  A: BEGIN IMMEDIATE; INSERT ...
  B reads                           -> returned (2,)        (committed rows only)
  B writes                          -> ERROR: database is locked
deferred upgrade
  B: BEGIN; SELECT ...  (read snapshot);  A inserts and commits;  B INSERT -> ERROR: database is locked
```

So: writers queue (or fail) behind one another in both modes; WAL lets **readers continue** during a write; and a transaction that **read first and then writes** can fail if another writer committed in between, which is why SQLite code uses `BEGIN IMMEDIATE` for write transactions and a busy timeout (**documented**, I used only the defaults and `timeout=0`). SQLite has **no network protocol**: concurrency is between processes on one machine sharing a file.

---

## 6. Constraints

| Test | PostgreSQL | MySQL | SQLite |
|---|---|---|---|
| `c.pid int REFERENCES p(id)` (inline), then insert `pid = 99` (no parent) | **error** (`c_pid_fkey`) | **accepted: the inline `REFERENCES` was silently ignored** | accepted (foreign keys are **off** by default) |
| `CHECK (n > 0)` with `n = -5` | error (`c_n_check`) | error 3819 `Check constraint 'c_chk_1' is violated` | error `CHECK constraint failed: n > 0` |

**MySQL ignores a column-level `REFERENCES`.** I proved it with `SHOW CREATE TABLE c`: the output contained the primary key and the `CHECK`, and **no foreign key**. The MySQL documentation page for foreign keys covers only the **table-level** `FOREIGN KEY (...) REFERENCES ...` form ([MySQL reference](https://dev.mysql.com/doc/refman/8.0/en/create-table-foreign-keys.html)); with the table-level form the same orphan insert **failed** (`ERROR 1452 ... a foreign key constraint fails`). It also **created an index on the referencing column automatically** (I saw an index named `pid` I had not requested); PostgreSQL does **not** index the referencing column (the Lesson 52 / Lesson 57 finding). `CHECK` is enforced in this MySQL 8.0 build; in older MySQL versions it was parsed and ignored (**documented, not run**).

**SQLite foreign keys are enforced only if each connection runs `PRAGMA foreign_keys = ON`**; with it, the same insert failed (`FOREIGN KEY constraint failed`). A forgotten pragma means **no integrity**, silently, on that connection.

---

## 7. Feature matrix

I ran one probe per feature on each engine (`yes` means the statement ran; a few probes needed an engine's own spelling, listed in the notes):

| Feature | PostgreSQL | MySQL 8.0.46 | SQLite 3.53.1 |
|---|---|---|---|
| `INSERT/UPDATE ... RETURNING` | yes | **no** (syntax error) | yes |
| `FULL OUTER JOIN` | yes | **no** | yes |
| Partial index (`CREATE INDEX ... WHERE`) | yes | **no** | yes |
| Expression index | yes (`lower(cat)`) | yes (needs the extra parentheses `((lower(cat)))`) | yes |
| Window functions | yes | yes | yes |
| Recursive CTE | yes | yes | yes |
| `FILTER (WHERE ...)` on aggregates | yes | **no** | yes |
| `DISTINCT ON` | yes | **no** | **no** |
| `LATERAL` | yes | yes | **no** |
| `INTERSECT` / `EXCEPT` | yes | yes | yes |
| `generate_series` | yes | **no** | **no** (not built in) |
| Stored generated column (`GENERATED ALWAYS AS ... STORED`) | yes | yes (`ALTER TABLE ADD COLUMN`) | yes in `CREATE TABLE`; **`ALTER TABLE ADD COLUMN ... STORED` failed** (`cannot add a STORED column`) |
| Upsert `ON CONFLICT (...) DO UPDATE` | yes | **no** (MySQL spells it `ON DUPLICATE KEY UPDATE`, which worked) | yes (also `INSERT OR IGNORE`) |
| JSON field extraction | yes (`jsonb ->> 'a'`) | yes (`JSON_EXTRACT`; the `->>` shorthand on a literal was a syntax error) | yes (`->>`) |
| `ILIKE` | yes | **no** | **no** |
| Native array column (`int[]`) | yes | **no** (syntax error) | not a type (columns accept any value) |
| Data-modifying CTE (`WITH x AS (INSERT ... RETURNING ...)`) | yes | **no** | **no** |
| `MATERIALIZED VIEW` | yes | **no** | **no** |
| Non-blocking index build | `CREATE INDEX CONCURRENTLY` (ran alone; it fails inside a transaction block) | `ALTER TABLE ... ADD INDEX ..., ALGORITHM=INPLACE, LOCK=NONE` ran | `CREATE INDEX` (single-writer file; no concurrent mode) |
| `DELETE` joining another table | yes (`USING`) | yes (`DELETE t FROM t JOIN ...`) | yes (a subquery form) |
| `EXPLAIN ANALYZE` | yes | yes | no (`EXPLAIN QUERY PLAN` only) |

Caveats: a "no" means **the probe statement failed on this version**, not that the engine can never do it (MySQL and SQLite evolve; **check your version**); "yes" for generated columns, JSON and indexes does **not** mean the same semantics. Two of my first probes were **invalid** and I redid them: the MySQL `ON DUPLICATE KEY UPDATE` probe (an earlier `ALTER` had added a column, so `VALUES` had the wrong count) and PostgreSQL's `CREATE INDEX CONCURRENTLY` (my wrapper put it in a transaction block).

**Portability rules that follow:**

- Standard-ish SQL that ports: joins, `GROUP BY` with all non-aggregated columns listed, window functions, recursive CTEs, `CASE`, `COALESCE`, `INTERSECT/EXCEPT`.
- Spell out **explicitly**: `ORDER BY ... NULLS`, case sensitivity, string concatenation (`CONCAT` in MySQL), upserts, `LIMIT` placement, identity columns (`GENERATED ... AS IDENTITY`, `AUTO_INCREMENT`, `INTEGER PRIMARY KEY`).
- Do **not** assume features: `RETURNING`, `DISTINCT ON`, `FILTER`, `FULL JOIN`, partial indexes, arrays, `ILIKE` and data-modifying CTEs are not portable (the table above).

---

## 8. `GROUP BY` and "bare" columns

`SELECT cat, name, max(price) FROM g GROUP BY cat` over rows `(x,a,1), (x,b,2), (y,c,3)`:

```text
PostgreSQL:  ERROR: column "g.name" must appear in the GROUP BY clause or be used in an aggregate function
MySQL:       ERROR 1055 ... Expression #2 of SELECT list is not in GROUP BY clause and contains nonaggregated column 'k.g.name' ...
             with sql_mode = '':  x|a|2 ; y|c|3     <- name 'a' is NOT the row that holds the max price (2); an arbitrary row
SQLite:      x|b|2 ; y|c|3                          <- name 'b' comes from the max-price row
```

The default MySQL (via `ONLY_FULL_GROUP_BY`) matches PostgreSQL; with the mode off it returns an **arbitrary** value for `name`. SQLite returned the value from the row holding the maximum (I observed that behavior; I did not re-read its documentation for this special case, so treat it as **observed**). The portable rule: **list every non-aggregated column** or aggregate it.

---

## 9. The same data in all three

I exported the 200,000 Meridian `orders` to CSV (`id, customer_id, status, total, placed_at` with `placed_at` as UTC text) and loaded them into MySQL (`LOAD DATA LOCAL INFILE`, `bigint`, `int`, `varchar(20)`, `decimal(10,2)`, `datetime`) and SQLite (`integer`, `int`, `text`, `numeric`, `text`). Counts matched (200,000 each).

**Money.** `SELECT sum(total)`: PostgreSQL **50992320.00**, MySQL **50992320.00**, SQLite **50992320.0**. SQLite's `total numeric` stored the values with `typeof(total) = real`, a **float**: here the sum happened to print exactly, but `0.1 + 0.2` in SQLite is `0.30000000000000004` (section 1), so **money in SQLite needs integer cents** (or a deliberate decision), as in Lesson 6.

**Size** (bytes; **not like-for-like**: different types, row formats and what is counted):

```text
PostgreSQL  heap 12,607,488 (1,539 pages) + primary-key index 4,513,792
MySQL       data_length 11,026,432, index_length 0   (the primary key IS the table: a clustered index)
SQLite      file 9,273,344 (text for status and time)
after CREATE INDEX on customer_id:
PostgreSQL  index 1,564,672
MySQL       index_length 4,734,976
SQLite      file 11,452,416 (grew by 2,179,072)
```

The **MySQL secondary index is larger** because each entry carries the primary key value (InnoDB organizes the table by primary key; secondary index entries point to it: **documented behavior**, consistent with the plans below). I measured sizes **once, with default settings**; do not generalize them.

**Plans for `WHERE customer_id = 7` (20 rows):**

```text
no index
  PostgreSQL  Seq Scan on orders (actual rows=20); Rows Removed by Filter: 199980; Buffers: shared hit=1539
  MySQL       Filter: (customer_id = 7) over Table scan on orders (actual rows=200000)
  SQLite      SCAN orders
with an index on customer_id
  SELECT id ...
    PostgreSQL  Bitmap Heap Scan + Bitmap Index Scan (the index does not contain id, so the heap is visited)
    MySQL       Covering index lookup on orders using cust (customer_id=7)
    SQLite      SEARCH orders USING COVERING INDEX cust (customer_id=?)
  SELECT id, total ...
    PostgreSQL  Bitmap Heap Scan (Buffers: shared hit=22)
    MySQL       Index lookup on orders using cust (customer_id=7)
    SQLite      SEARCH orders USING INDEX cust (customer_id=?)
```

For `SELECT id`, MySQL and SQLite answered **from the index alone** because the table's key (`id`) is stored in or reachable from every secondary index entry (primary key in InnoDB; rowid in SQLite), while PostgreSQL's heap table needs `id` in the index (or `INCLUDE`, Lesson 31) to use an index-only scan. The MySQL `EXPLAIN ANALYZE` and SQLite `EXPLAIN QUERY PLAN` output formats differ from PostgreSQL's; **compare plan shape and row counts, not costs** (Lesson 35).

---

## 10. Choosing an engine (guidance, not measured)

- **PostgreSQL** fits systems of record that need strict typing, rich SQL (`RETURNING`, `FILTER`, partial indexes, arrays, `LATERAL`, CTEs that modify data), transactional DDL, extensions and many concurrent writers: the course's default. Costs: more to operate (vacuum, Lesson 45) and process-per-connection (Lesson 50).
- **MySQL (InnoDB)** fits workloads and teams already invested in it, with a large ecosystem and tooling. **Mitigate its traps**: set `sql_mode` strict on every environment, use `utf8mb4`, decide collation, use table-level foreign keys, expect implicit commit on DDL, know the gap-lock behavior, and avoid code that depends on PostgreSQL-only SQL.
- **SQLite** fits **embedded and local** use: mobile and desktop apps, tests, single-user tools, small sites, edge caches and file formats. The SQLite project describes good fits as embedded devices, application file formats, low- to medium-traffic sites, local analysis and caching, and says a client/server engine is better when many clients access one database over a network, when many writers must write at the same instant, or when data approaches the terabyte range ([when to use SQLite](https://www.sqlite.org/whentouse.html)). Use `STRICT` tables and `PRAGMA foreign_keys = ON`, store money as integers, and expect one writer at a time.
- **Testing with a different engine than production** (SQLite for tests, PostgreSQL in production) **hides the differences in this lesson**: type strictness, `sql_mode`, collation, foreign keys, isolation, locking and unsupported features. Lesson 58's rule stands: **test against the production engine and version**.

---

## 11. Meridian applications

- **Migrating Meridian to MySQL** (hypothetically) would require: `RETURNING` replaced by a second query or `LAST_INSERT_ID()`; `ON CONFLICT` by `ON DUPLICATE KEY UPDATE`; partial indexes by generated columns or full indexes; `FILTER` by `CASE`; foreign keys written table-level; `timestamptz` by `DATETIME` in UTC (and the `TIMESTAMP` 2038 limit avoided); the `numeric` money by `DECIMAL`; collation chosen for emails; migrations that tolerate implicit commit. (**Reasoned from this lesson's probes; the port itself was not done.**)
- **Meridian as an embedded SQLite file** (an offline field tool) would need `STRICT` tables, integer cents for money, `PRAGMA foreign_keys = ON`, text or integer timestamps with a convention, and a busy timeout (the 200,000-row load worked and a 20-row lookup used a covering index).
- **Lesson 52's unindexed foreign keys** would have been **indexed automatically** by MySQL (section 6) but not by PostgreSQL or SQLite.

---

## 12. Hands-on

**12.1** Run `SELECT 5/2`, `SELECT 0.1+0.2=0.3`, `SELECT 1/0`, `'a'='A'`, `'a'||'b'` and a NULL-ordering query on each engine you have.
**12.2** Try `1 = '1abc'`, `'abc' + 1` and `TRUE + TRUE` on each engine.
**12.3** Create `t(i int, v varchar(3), d date, n numeric(5,2), s smallint)` and insert the seven bad values on each engine; then repeat in MySQL with `SET SESSION sql_mode=''` and in SQLite with a `STRICT` table.
**12.4** Insert `'Ann@x.com'` and `'ann@x.com'` into a unique column in each engine.
**12.5** Compare `SELECT "abc"` and a mixed-case table name on each engine.
**12.6** Run `BEGIN; CREATE TABLE ...; ROLLBACK;` and `BEGIN; INSERT; CREATE TABLE; ROLLBACK;` and look at what remains.
**12.7** Run the `GROUP BY` bare-column query on each engine (and MySQL with `ONLY_FULL_GROUP_BY` off).
**12.8** Declare a foreign key inline and at table level in MySQL; use `SHOW CREATE TABLE`.
**12.9** In SQLite, insert an orphan row with and without `PRAGMA foreign_keys = ON`.
**12.10** Reproduce the non-repeatable-read test between two sessions in PostgreSQL and MySQL.
**12.11** Reproduce the gap-lock insert test; then try it in PostgreSQL.
**12.12** Open two SQLite connections to one file; try a write while the other has a write transaction open, in `delete` and in `WAL` mode.
**12.13** Run the feature-matrix probes for the features you use.
**12.14** Load Meridian `orders` into another engine; compare `sum(total)`, sizes and plans for `customer_id = 7` with and without an index.
**12.15** Clean up (drop scratch objects; stop and remove any server you started).

---

## 13. Incorrect examples

| Practice | Problem | Fix |
|---|---|---|
| Assuming `5/2 = 2` everywhere | MySQL returns `2.5000` | `DIV`, or cast explicitly |
| `a \|\| b` for concatenation in MySQL | logical OR (`0`) | `CONCAT(a, b)` |
| Relying on `'a' = 'A'` being false | true in MySQL's default collation | choose collation or compare `lower()` |
| Running MySQL with `sql_mode=''` | `'abc'` → `0`, `3000000000` → `2147483647`, `'abcdef'` → `abc`, zero dates | strict `sql_mode` everywhere |
| `utf8` in MySQL | 3-byte only; emoji rejected | `utf8mb4` |
| Column-level `REFERENCES` in MySQL | silently ignored, orphan row accepted | table-level `FOREIGN KEY` |
| SQLite without `PRAGMA foreign_keys = ON` | no referential integrity on that connection | set it on every connection |
| SQLite ordinary table for strict data | `'abc'` stored in an integer column, `varchar(3)` holds 6 chars | `STRICT` tables |
| Money as `numeric` in SQLite | stored as a float | integer cents |
| Migrations assuming transactional DDL on MySQL | DDL implicitly commits; partial apply | smaller steps, verification, repair path |
| `SELECT cat, name, max(price) ... GROUP BY cat` | error in PostgreSQL; arbitrary value in MySQL non-strict | list or aggregate every column |
| Tests on SQLite, production on PostgreSQL | hides types, locking, isolation, features | test on the production engine |
| `ORDER BY x` with NULLs, assuming order | nulls first (MySQL, SQLite) vs last (PostgreSQL) | state the NULL order |
| Assuming a range `FOR UPDATE` locks only existing rows | MySQL repeatable read blocked a new key (gap lock) | know the engine's locking |

---

## 14. Common misconceptions

- "SQL is portable": the basics are; types, NULL order, concatenation, quoting, upserts, locking and isolation defaults are not (sections 1-6).
- "MySQL is lax and PostgreSQL strict": MySQL's default mode is strict; its **setting** can make it lax (section 2).
- "SQLite is just a small PostgreSQL": it is dynamically typed, has a single writer, and enforces foreign keys only on request.
- "A declared `varchar(3)` limits length": not in SQLite.
- "Foreign keys always exist when declared": not an inline `REFERENCES` in MySQL, and not in SQLite without the pragma.
- "DDL rolls back": in PostgreSQL and SQLite; not in MySQL.
- "All engines default to the same isolation": read committed vs repeatable read.
- "If a query runs, it is right": `1 = '1abc'` was true in MySQL.
- "Tests on SQLite are good enough for a PostgreSQL service": they hide exactly the behaviors in this lesson.

---

## 15. Performance and security implications

- **Cross-engine plan comparisons** are about shape and row counts; I made no timing measurements (Lesson 35 still applies).
- **Clustered primary keys (InnoDB):** secondary indexes carry the primary key, so a wide or random primary key makes every secondary index larger (consistent with the 4.7 MB index above; **documented design, not otherwise tested**). PostgreSQL heap tables do not cluster by key (Lesson 30).
- **Silent coercion is a data-quality and security risk**: truncated values and clamped numbers can bypass validation (section 2); strict modes surface them.
- **Collation and case-insensitivity** affect login names, email uniqueness and account takeover risks (duplicate identities that differ only in case); decide and enforce deliberately.
- **Injection:** double-quote-as-string behavior in MySQL and SQLite can turn a mistyped identifier into a literal and change a query's meaning; parameterize values, allow-list identifiers (Lessons 49 and 56).
- **SQLite files** are ordinary files: protect them with filesystem permissions; they have no roles, row-level security or network authentication (documented design).
- **Locking behavior** (gap locks, a single writer) determines contention and deadlock patterns; load-test on the real engine (Lessons 42 and 50).

---

## 16. Connections

- Lesson 6 (types) · Lesson 7 (time) · Lesson 9 (comparison, `LIKE`) · Lesson 10 (NULL order, pagination) · Lesson 11 (`GROUP BY`) · Lesson 23 (constraints) · Lesson 28 (identity and sequences) · Lesson 30-31 (indexes, covering) · Lesson 35 (plans) · Lesson 38 (transactions, DDL) · Lesson 40-42 (isolation, MVCC, locks) · Lesson 49 (injection) · Lesson 50 (connections) · Lesson 52 (migrations, unindexed foreign keys) · Lesson 56-57 (drivers, ORMs) · Lesson 58 (testing against the real engine) · Lesson 60 (SQL Server and Oracle).

---

## 17. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What does `SELECT 5/2` return in PostgreSQL, MySQL and SQLite?
- **B2.** What does `'a' || 'b'` return in MySQL's default mode and why?
- **B3.** Name two things that differ between MySQL `utf8` and `utf8mb4`.

**Predict the output**
- **P1.** `SELECT 1 = '1abc'` in PostgreSQL and in MySQL.
- **P2.** `INSERT INTO t (i) VALUES ('abc')` into an `int` column in SQLite (ordinary table).
- **P3.** `BEGIN; CREATE TABLE a (i int); ROLLBACK;` Does `a` exist afterwards in PostgreSQL? In MySQL?
- **P4.** A column `pid int REFERENCES p(id)` in MySQL and an insert with `pid = 99` and no such parent.

**Query correction**
- **Q1.** Rewrite `SELECT first || ' ' || last FROM people` so it works in MySQL.
- **Q2.** Rewrite `SELECT cat, name, max(price) FROM g GROUP BY cat` so it is valid in all three engines and returns the name of the highest-priced row.
- **Q3.** Rewrite `INSERT ... ON CONFLICT (id) DO UPDATE SET v = EXCLUDED.v` for MySQL.

**Intermediate**
- **I1.** List the settings you would verify on a MySQL server before trusting its type checking.
- **I2.** Design the SQLite schema for an offline Meridian orders tool (types, keys, money, time, pragmas).
- **I3.** You must keep emails unique ignoring case in PostgreSQL, MySQL and SQLite. Give one approach per engine.

**Advanced**
- **A1.** A service runs on PostgreSQL in production and on SQLite in tests. List five bugs the tests cannot catch and how you would close each gap.
- **A2.** Explain why a range `SELECT ... FOR UPDATE` can block inserts in MySQL at `REPEATABLE READ` and not in PostgreSQL at `READ COMMITTED`, and what you would change in a port.
- **A3.** Plan a PostgreSQL → MySQL migration of a service that uses `RETURNING`, `FILTER`, partial indexes, arrays and transactional DDL migrations. List replacements and risks.

**Debugging challenges**
- **D1.** A user table has accounts `Ann@x.com` and `ann@x.com` in PostgreSQL but the MySQL replica import fails. What do you check?
- **D2.** After a deploy, MySQL silently stores truncated names. What changed and how do you find it?
- **D3.** A SQLite app shows orphan order rows in some installs only. What do you look for?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** `2`, `2.5000`, `2` (1).
**B2.** `0`: `||` is logical OR by default (with a deprecation warning) (1).
**B3.** `utf8` is 3 bytes per character (emoji rejected), `utf8mb4` is 4 bytes (emoji stored, `char_length` 1 and `length` 4) (3.2).

**P1.** PostgreSQL: error `invalid input syntax for type integer`; MySQL: `1` with warning 1292 (1).
**P2.** Stored as text `abc` (2).
**P3.** PostgreSQL: no. MySQL: yes (the DDL commits implicitly) (4).
**P4.** Accepted: the inline `REFERENCES` is ignored; use `FOREIGN KEY (pid) REFERENCES p(id)` (6).

**Q1.** `SELECT CONCAT(first, ' ', last) FROM people` (1).
**Q2.** A portable form: `SELECT g.cat, g.name, g.price FROM g WHERE g.price = (SELECT max(price) FROM g g2 WHERE g2.cat = g.cat)` (ties return several rows) or a window function `row_number() OVER (PARTITION BY cat ORDER BY price DESC)` (windows ran in all three) (8, 7).
**Q3.** `INSERT INTO t (id, v) VALUES (...) ON DUPLICATE KEY UPDATE v = VALUES(v)` (or the newer alias syntax, check your version) (7).

**I1.** `@@sql_mode` (strict, `ONLY_FULL_GROUP_BY`, no zero dates), `@@transaction_isolation`, character set and collation (server, database, table, column), `lower_case_table_names`, the version (2, 3, 5).
**I2.** `STRICT` tables; `INTEGER PRIMARY KEY` ids; money as integer cents; timestamps as integer epoch seconds or ISO text by convention; `PRAGMA foreign_keys = ON` per connection; a busy timeout; `BEGIN IMMEDIATE` for writes; WAL if readers must continue during writes (2, 5.3, 6, 9).
**I3.** PostgreSQL: a unique index on `lower(email)`; MySQL: the default case-insensitive collation (as observed) or an explicit collation; SQLite: `COLLATE NOCASE` on the column or a unique index on `lower(email)` (3.1, 7). (Only the MySQL collation behavior and the plain unique constraint were run.)

**A1.** Type strictness (`'abc'` in an integer column), foreign keys off, no row-level security or roles, single-writer locking vs row locks and isolation, missing features (`RETURNING` works but `LATERAL`, arrays, `FILTER`... differ), collation and time handling. Close the gaps by running integration tests on PostgreSQL (Lesson 58), and keep SQLite only for pure unit tests.
**A2.** InnoDB at repeatable read takes gap locks to prevent phantoms (5.2); PostgreSQL's read committed locks only existing rows. In a port, avoid range locking reads, use unique keys and `INSERT ... ON DUPLICATE KEY`, or lower the isolation level deliberately, and test with concurrent sessions.
**A3.** `RETURNING` → `LAST_INSERT_ID()` or a second `SELECT`; `FILTER` → `CASE` inside the aggregate; partial indexes → full indexes or generated columns; arrays → normalized tables or JSON; transactional DDL migrations → smaller idempotent steps with checks (Lesson 58); plus `sql_mode`, collation, `utf8mb4`, table-level foreign keys, `DATETIME` vs `TIMESTAMP` (7, 3, 4, 6). Risks: silent behavior changes, data truncation, lock behavior.

**D1.** The case-insensitive collation of the MySQL column treats them as duplicates (3.1); decide the rule, clean the data, or change the collation.
**D2.** A session or server `sql_mode` without strictness, or a client that `SET`s it; check `@@sql_mode`, the warnings, and compare environments (2).
**D3.** Connections that do not run `PRAGMA foreign_keys = ON` (6); also check for ordinary (non-`STRICT`) tables.

</details>

---

## 18. Interview preparation

**Q1. "What are the biggest behavioral differences between PostgreSQL and MySQL?"** Strictness and `sql_mode`, default isolation (read committed vs repeatable read), transactional DDL (not in MySQL), gap locks, collation and case-insensitivity, clustered primary keys, SQL features (`RETURNING`, partial indexes). *Evaluates:* breadth.
**Q2. "Is MySQL strict?"** By default in 8.0 yes (errors); it is a `sql_mode` setting, and with it off MySQL clamps and truncates silently. *Evaluates:* precision.
**Q3. "What is surprising about SQLite types?"** Dynamic typing and affinity: the declared type does not enforce anything unless the table is `STRICT`. *Evaluates:* SQLite knowledge.
**Q4. "Why can a foreign key fail to protect you?"** MySQL ignores inline `REFERENCES`; SQLite needs the pragma per connection. *Evaluates:* integrity.
**Q5. "When would you choose SQLite?"** Embedded, local, single-user or low write concurrency, one machine, modest data; not shared network access or heavy concurrent writers. *Evaluates:* judgment.
**Q6. "Why not test on SQLite and deploy on PostgreSQL?"** The engines differ in typing, constraints, isolation, locking and features; bugs hide. *Evaluates:* testing.
**Q7. "How do you write portable SQL?"** Stick to common constructs, be explicit about NULL order, case, concatenation and `GROUP BY`, wrap engine-specific syntax in a thin layer, and test on each engine you support. *Evaluates:* engineering.
**Q8. "What does DDL do inside a transaction in each engine?"** PostgreSQL and SQLite roll back; MySQL commits implicitly. *Evaluates:* migrations.

---

## 19. Practical challenge

Build a **cross-engine compatibility harness** (in a scratch directory, with a scratch database or file for each engine you can run):

1. A script that runs a list of probe statements on each engine and prints a side-by-side table (value semantics, type strictness, collation, quoting, constraints, transactional DDL, features).
2. A schema for a small orders domain (customers, orders, items) in **three dialects**, with money, timestamps, a unique email, foreign keys and a `CHECK`; list each dialect's differences and the **trap** each avoids (table-level foreign keys in MySQL, `STRICT` and pragmas in SQLite).
3. Tests that **prove integrity** in each engine (orphan insert, negative `CHECK`, case-duplicate email, bad types) and show which engine needs which setting.
4. A two-session test for isolation (non-repeatable read) and a lock test (range `FOR UPDATE` then insert; SQLite writer conflict).
5. The same 200,000-row table loaded into each engine with sizes, plans with and without an index, and a note on money handling.
6. A **porting guide**: ten PostgreSQL constructs you used (`RETURNING`, `FILTER`, `DISTINCT ON`, partial index, `ILIKE`, arrays, data-modifying CTE, `generate_series`, upsert, `||`) with the equivalent or workaround in the other two.
7. A README: which settings you verified (`sql_mode`, isolation, collation, pragmas, versions) and what you did **not** test.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** value semantics (division, exactness, comparison, concatenation, NULL order, coercion, boolean arithmetic); type strictness for seven bad inserts in PostgreSQL, MySQL strict, MySQL non-strict, SQLite ordinary and SQLite `STRICT`; collation uniqueness; `utf8mb3`/`utf8mb4`; `TIMESTAMP` and `DATETIME` at 2038; double-quote and identifier-case behavior; `LENGTH` semantics; transactional DDL and implicit commit; `GROUP BY` bare columns; foreign keys (inline and table-level) and `CHECK`; SQLite `foreign_keys`; identity after conflict; non-repeatable read; gap-lock insert; SQLite single-writer in two journal modes and the deferred upgrade; a 21-feature probe matrix with corrections; the 200,000-row load into MySQL and SQLite with sums, sizes and plans.

**Not run:** MariaDB, MySQL 5.7/9.x and other versions; PostgreSQL at repeatable read or serializable against MySQL (Lesson 40 covers PostgreSQL); MySQL replication, group replication, InnoDB tuning, undo logs, deadlock behavior beyond the one gap-lock case; PostgreSQL `citext`; SQLite's busy timeout, `BEGIN IMMEDIATE` in a multi-process workload, and WAL checkpointing; `NULLS FIRST/LAST` and `DIV` and `PIPES_AS_CONCAT` in MySQL; time-zone conversion behavior of MySQL `TIMESTAMP`; Unicode collations beyond the default; full-text search and JSON semantics beyond a field extraction; stored-procedure languages; performance, memory, throughput and latency of any engine.

A good answer: the harness **fails loudly** when an engine's setting is not what you expect; every integrity rule is **proved by a test on each engine**; engine-specific SQL lives in one layer; and the numbers you quote are **yours** (they will differ in detail).

</details>

---

## 20. Key takeaways

- **Same text, different answers:** `5/2` gave **2 / 2.5000 / 2**; `0.1+0.2=0.3` gave **t / 1 / 0**; `1/0` gave an **error / NULL with a warning / NULL**; `'a'='A'` gave **f / 1 / 0**; `'a'||'b'` gave **ab / 0 / ab**; ascending NULLs went **last / first / first**.
- **Coercion:** `1 = '1abc'` raised an error in PostgreSQL, was **true** in MySQL (warning 1292) and false in SQLite; `TRUE + TRUE` was an error only in PostgreSQL.
- **Type strictness:** PostgreSQL and default MySQL **reject** bad values; MySQL with `sql_mode=''` **stored** `0`, `2147483647`, `32767`, `abc`, `0000-00-00` and `999.99`; SQLite (ordinary tables) **stored** `'abc'` in an integer column and `abcdef` in a `varchar(3)`; a `STRICT` table rejected it.
- **Collation:** the default MySQL collation made `Ann@x.com` and `ann@x.com` **duplicates** (error 1062); PostgreSQL and SQLite accepted both.
- **MySQL `utf8` rejected an emoji; `utf8mb4` stored it; `TIMESTAMP` rejected `2038-01-20` while `DATETIME` accepted it; `LENGTH('é😀')` was 2, 6 (bytes), 2.**
- **Quoting and case:** `SELECT "abc"` was an error in PostgreSQL and a string in MySQL and SQLite; a mixed-case table name failed on this Linux MySQL.
- **DDL:** a rolled-back `CREATE TABLE` was undone in PostgreSQL and SQLite and **stayed** in MySQL, whose DDL also **committed a pending insert** (1 row left).
- **`GROUP BY`:** error in PostgreSQL and default MySQL; arbitrary `a` in non-strict MySQL; `b` in SQLite.
- **Foreign keys:** MySQL **ignored an inline `REFERENCES`** (orphan accepted; `SHOW CREATE TABLE` showed none) and enforced a table-level one (error 1452) with an **automatic index**; SQLite enforced foreign keys only after `PRAGMA foreign_keys = ON`; `CHECK` worked in all three.
- **Isolation:** read committed (PostgreSQL) gave **1 then 101**; repeatable read (MySQL) gave **1 then 1**; a range `FOR UPDATE` on an empty gap **blocked an insert in MySQL** (error 1205 after about 2 s) and not in PostgreSQL.
- **SQLite:** a second writer got `database is locked` in both `delete` and `WAL` modes; WAL let a reader continue; a read-then-write transaction failed after another writer committed.
- **Features that were not portable** in my probes: `RETURNING`, `FULL JOIN`, partial indexes, `FILTER`, `DISTINCT ON`, `generate_series`, `ON CONFLICT`, `ILIKE`, arrays, data-modifying CTEs, materialized views (each failed on at least one engine).
- **Same 200,000 rows:** sums matched (`50992320.00`, `50992320.00`, `50992320.0` as a float); sizes were 12.6 MB + 4.5 MB (PostgreSQL heap and key), 11.0 MB (MySQL), 9.3 MB (SQLite); the MySQL secondary index was **4.7 MB against PostgreSQL's 1.6 MB**; `SELECT id` was a **covering** lookup in MySQL and SQLite and a **bitmap heap scan** in PostgreSQL. Sizes are not like-for-like.
- **Choose by workload, test on the production engine, and verify settings (`sql_mode`, collation, isolation, pragmas) on every environment.**

---

## 21. References

- PostgreSQL: data types <https://www.postgresql.org/docs/current/datatype.html>; transaction isolation <https://www.postgresql.org/docs/current/transaction-iso.html>; `EXPLAIN` <https://www.postgresql.org/docs/current/sql-explain.html>; `INSERT ... ON CONFLICT` and `RETURNING` <https://www.postgresql.org/docs/current/sql-insert.html>; indexes <https://www.postgresql.org/docs/current/indexes.html>
- MySQL 8.0 reference manual: SQL modes <https://dev.mysql.com/doc/refman/8.0/en/sql-mode.html>; foreign key constraints <https://dev.mysql.com/doc/refman/8.0/en/create-table-foreign-keys.html>; InnoDB locking (gap locks) <https://dev.mysql.com/doc/refman/8.0/en/innodb-locking.html>; transaction isolation levels <https://dev.mysql.com/doc/refman/8.0/en/innodb-transaction-isolation-levels.html>; implicit commit <https://dev.mysql.com/doc/refman/8.0/en/implicit-commit.html>; character sets <https://dev.mysql.com/doc/refman/8.0/en/charset.html>; `INSERT ... ON DUPLICATE KEY UPDATE` <https://dev.mysql.com/doc/refman/8.0/en/insert-on-duplicate.html>; clustered and secondary indexes <https://dev.mysql.com/doc/refman/8.0/en/innodb-index-types.html>
- SQLite: datatypes and affinity <https://www.sqlite.org/datatype3.html>; STRICT tables <https://www.sqlite.org/stricttables.html>; foreign keys <https://www.sqlite.org/foreignkeys.html>; write-ahead logging <https://www.sqlite.org/wal.html>; file locking and concurrency <https://www.sqlite.org/lockingv3.html>; appropriate uses <https://www.sqlite.org/whentouse.html>; `EXPLAIN QUERY PLAN` <https://www.sqlite.org/eqp.html>
- MariaDB (a separate project, **not run here**): <https://mariadb.com/kb/en/>
