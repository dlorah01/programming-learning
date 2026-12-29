---
layout: default
title: "Lesson 29 — Functions, Procedures, Triggers and Rules"
---

# Lesson 29 — Functions, Procedures, Triggers and Rules

**Module 11 — Database Objects and Programmability** · Lesson 3 of 3 (module closes here)
**Prerequisites:** [Lesson 17](17_ctes_materialization.md) (inlining, volatility intuition), [Lesson 22](22_requirements_er_modeling.md) (rules a `CHECK` cannot enforce), [Lesson 23](23_constraints_keys_referential_actions.md) (deferrable constraints), [Lesson 24](24_audit_soft_delete_temporal_multitenant.md) (audit triggers), [Lesson 26](26_higher_normal_forms_denormalization.md) (trigger-maintained counters), [Lesson 27](27_views_materialized_views.md) (`INSTEAD OF`), [Lesson 28](28_sequences_generated_schemas.md) (`search_path`).
**Next:** Lesson 30 — Scans, B-tree Structure and Why Indexes Exist (see [roadmap](00_roadmap.md)).

**Scope:** user-defined **functions** (SQL and PL/pgSQL), their **volatility** and how it affects plans and indexes, **procedures** with transaction control, **`SECURITY DEFINER`**, **triggers** (row/statement, `BEFORE`/`AFTER`, transition tables, **constraint triggers**), **event triggers** and the legacy **rule system**. Only the SQL and PL/pgSQL languages are used. Injection attacks in depth are Lesson 49; locking and concurrency are Lessons 40–43.

Labels: **[Standard]** (SQL/PSM concepts), **[PG]**, **[PG n+]**.

**About the outputs:** every result below was **produced by running the lab on PostgreSQL 16.15** in throwaway schemas and roles that I dropped afterwards. "Number of calls" counts come from `RAISE NOTICE` lines. No timings are claimed. Where something is documented behaviour I did not test, I say so.

---

## 0. Retrieval warm-up

1. In Lesson 24, why did the audit log have no rows for a rolled-back insert, and which statement did row triggers miss?
2. In Lesson 23, what does `DEFERRABLE INITIALLY DEFERRED` change about when a constraint is checked?
3. In Lesson 28, why must privileged code fix its `search_path`?
4. Predict: a function is declared `VOLATILE` and used as `WHERE id = f(5)` on a table with a primary key on `id`. Can the planner use the index? (Answer in 2.1.)

## 1. Routines: functions and procedures

| | Function | Procedure **[PG 11+]** |
|---|---|---|
| Invoked by | inside an expression or `SELECT f(...)` | `CALL p(...)` |
| Returns | a value, a row, or a set | nothing (only `INOUT` parameters) |
| Transaction control (`COMMIT`/`ROLLBACK`) | **not allowed** | allowed when `CALL` is not inside an open transaction block |
| Typical use | computations, predicates, triggers | batch jobs, multi-step maintenance |

Languages: `sql` and `plpgsql` are built in and used here; others (PL/Python, PL/Perl, ...) are extensions I did not test. Definitions are stored in `pg_proc` (`provolatile`, `proisstrict`, `prosecdef`, `proconfig`).

### 1.1 SQL functions are inlined; PL/pgSQL functions are not (observed)

```sql
CREATE FUNCTION add_tax(n numeric) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT n * 1.19 $$;
CREATE FUNCTION add_tax_pl(n numeric) RETURNS numeric LANGUAGE plpgsql IMMUTABLE AS $$ BEGIN RETURN n * 1.19; END $$;
EXPLAIN (VERBOSE, COSTS OFF) SELECT add_tax(price)    FROM public.products WHERE id = 1;   -- Output: (price * 1.19)
EXPLAIN (VERBOSE, COSTS OFF) SELECT add_tax_pl(price) FROM public.products WHERE id = 1;   -- Output: add_tax_pl(price)
```

A simple SQL function disappears into the calling query (the planner sees `price * 1.19`); a PL/pgSQL function stays an opaque call. Inlining has conditions (documented; not explored here), so the lesson is: **prefer a plain SQL function for pure expressions**, PL/pgSQL for procedural logic.

## 2. Volatility and strictness

| Label | Promise | Consequence |
|---|---|---|
| `VOLATILE` (default) | may change data or return different results for the same arguments within a statement | evaluated for every row; cannot drive an index condition |
| `STABLE` | same arguments give the same result within **one statement**; no data modification | evaluated once per scan for an index condition |
| `IMMUTABLE` | same arguments always give the same result, forever | may be evaluated at planning time; allowed in index expressions |

### 2.1 Observed effect on plans (60-row `products`, primary key on `id`)

```sql
SELECT * FROM public.products WHERE id = f_vol(5);   -- Seq Scan, Filter: (id = f_vol(5))
SELECT * FROM public.products WHERE id = f_stb(5);   -- Index Scan using products_pkey, Index Cond: (id = f_stb(5))
SELECT * FROM public.products WHERE id = f_imm(5);   -- Filter: (id = 5)   (the call was folded into a constant)
```

Number of times each function ran (counted from `RAISE NOTICE`) when executing `SELECT count(*) ... WHERE id = f(5)`:

| Function | Calls |
|---|---|
| `f_vol` (VOLATILE) | **60** (once per row) |
| `f_stb` (STABLE) | **2** |
| `f_imm` (IMMUTABLE) | **1** |

(For `f_imm` the planner already replaced the call by `5`; plain `EXPLAIN` of the STABLE and IMMUTABLE queries also printed one notice each, so some calls happen during planning.) On a table this small the planner chose a sequential scan for the immutable case; the point is the **constant folded** and the volatile function runs 60 times and blocks the index.

### 2.2 Index expressions require `IMMUTABLE` (observed)

```sql
CREATE INDEX ON ix (f_stb(id));        -- ERROR: functions in index expression must be marked IMMUTABLE
CREATE INDEX ON ix (f_imm(id));        -- ok
CREATE INDEX ON ix (to_char(d, 'YYYY'));   -- ERROR (same message): to_char on a date is not immutable
CREATE INDEX ON ix ((d::text));            -- ERROR (same message): date-to-text depends on DateStyle
```

### 2.3 Lying about volatility corrupts results (observed)

```sql
CREATE TABLE rate (r numeric);  INSERT INTO rate VALUES (1.0);
CREATE FUNCTION rate_now(n numeric) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$ SELECT n * r FROM rate $$;  -- reads a table: NOT immutable
CREATE TABLE amt (a numeric);  INSERT INTO amt VALUES (10), (20);
CREATE INDEX amt_idx ON amt (rate_now(a));
UPDATE rate SET r = 2.0;
SELECT a, rate_now(a) FROM amt ORDER BY a;          -- 10 -> 20.0, 20 -> 40.0   (real values)
SET enable_seqscan = off;
SELECT a FROM amt WHERE rate_now(a) = 20;           -- returns a = 20   WRONG: the index still holds the old value 20; the real value is 40
SELECT a FROM amt WHERE rate_now(a) = 10;           -- returns a = 10   WRONG: real value is 20
```

The index stored values computed when the rate was 1.0; the planner trusted the `IMMUTABLE` label and used them. **Never label a function IMMUTABLE unless it truly depends only on its arguments.** (Documented rule; this is the failure it prevents.)

### 2.4 `STRICT`

`RETURNS NULL ON NULL INPUT` / `STRICT` makes the function return NULL without running when any argument is NULL. Observed: `s1(1, NULL)` (non-strict, uses `coalesce`) → **1**; `s2(1, NULL)` (strict) → **NULL**.

## 3. Parameters, results and overloading

```sql
CREATE FUNCTION f_named(a int, b int DEFAULT 10, c int DEFAULT 100) RETURNS int LANGUAGE sql AS $$ SELECT a+b+c $$;
SELECT f_named(1), f_named(1, c => 5), f_named(c => 1, a => 2);        -- 111 | 16 | 13

CREATE FUNCTION f_args(a int, b int DEFAULT 10, VARIADIC rest int[] DEFAULT '{}') RETURNS int ...;
SELECT f_args(1), f_args(1,2), f_args(1,2,3,4);                         -- 11 | 3 | 10
SELECT f_args(a => 1, b => 5);   -- ERROR: function f_args(a => integer, b => integer) does not exist   (observed; use positional notation with VARIADIC)

CREATE FUNCTION f_out(IN a int, OUT dbl int, OUT sq int) LANGUAGE sql AS $$ SELECT a*2, a*a $$;
SELECT * FROM f_out(4);                                                  -- 8 | 16

CREATE FUNCTION top_customers(n int) RETURNS TABLE (customer_id int, orders bigint) LANGUAGE sql STABLE AS
  $$ SELECT customer_id, count(*) FROM public.orders GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT n $$;
SELECT * FROM top_customers(2);                                          -- customers 1 and 2 with 20 orders each
```

- `RETURNS TABLE (...)` / `RETURNS SETOF` produce rows and are used in `FROM`.
- **`CREATE OR REPLACE`** cannot change the return type (observed): `ERROR: cannot change return type of existing function  HINT: Use DROP FUNCTION add_tax(numeric) first.`
- **Overloading:** `ov(int)`, `ov(bigint)`, `ov(text)`: observed `ov(1)` → `int`, `ov(1::bigint)` → `bigint`, `ov('x')` → `text`, and the untyped literal `ov('1')` → `text`. Overloads make behaviour depend on argument types; keep them few and cast explicitly.

## 4. PL/pgSQL essentials

### 4.1 Exceptions create a subtransaction (observed)

```sql
CREATE FUNCTION try_ins(i int) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO lg VALUES ('before ' || i);
  INSERT INTO t VALUES (i, 'x');
  RETURN 'ok';
EXCEPTION WHEN unique_violation THEN
  RETURN 'dup';
END $$;
SELECT try_ins(1), try_ins(1);        -- ok | dup
SELECT msg FROM lg;                    -- only 'before 1'
```

When the second call raised `unique_violation`, **everything the block had done was rolled back**, including its `INSERT INTO lg`. A block with an `EXCEPTION` clause runs in a subtransaction (documented; I did not measure its cost, but avoid wrapping tight per-row loops in exception blocks without checking).

### 4.2 Diagnostics and raising errors (observed)

```sql
GET DIAGNOSTICS n = ROW_COUNT;                         -- rows affected by the last statement
IF NOT FOUND THEN RAISE EXCEPTION 'no row %', i USING ERRCODE = 'P0002'; END IF;
-- upd_count(99):  ERROR:  no row 99   CONTEXT:  PL/pgSQL function upd_count(integer) line 2 at RAISE
SELECT v INTO STRICT r FROM t WHERE id <= i;
-- 2 matching rows:  ERROR:  query returned more than one row
-- 0 matching rows:  ERROR:  query returned no rows
```

`SELECT ... INTO` without `STRICT` silently takes the first row (or NULL); `STRICT` turns "not exactly one row" into an error.

### 4.3 Dynamic SQL

```sql
EXECUTE format('SELECT count(*) FROM %I', tbl) INTO n;
SELECT cnt('t');                    -- 2
SELECT cnt('t; DROP TABLE lg');     -- ERROR: relation "t; DROP TABLE lg" does not exist   (the whole string was quoted as ONE identifier)
SELECT count(*) FROM lg;            -- table still exists
SELECT format('%I', 'My Table'), format('%L', 'O''Brien');   -- "My Table" | 'O''Brien'
```

`format()` with `%I` (identifier) and `%L` (literal), or `quote_ident`/`quote_literal`/`EXECUTE ... USING`, keeps data as data. Building the statement by plain **string concatenation** (`'SELECT ... FROM ' || tbl`) is the injection pattern; I defined such a function but did not attack it here (Lesson 49).

## 5. Procedures and transaction control

```sql
CREATE PROCEDURE load_batches(parts int) LANGUAGE plpgsql AS $$
BEGIN
  FOR i IN 1..parts LOOP
    INSERT INTO batch SELECT i*10 + g FROM generate_series(1,3) g;
    COMMIT;
  END LOOP;
END $$;
CALL load_batches(3);                         -- 9 rows committed, in three transactions
BEGIN; CALL load_batches(2); ROLLBACK;
-- ERROR:  invalid transaction termination   CONTEXT:  PL/pgSQL function load_batches(integer) line 5 at COMMIT
-- still 9 rows (the failed call's first insert was rolled back)
```

Observed rules:

- `COMMIT` inside a procedure works only when `CALL` is **not** inside an explicit transaction block; otherwise `invalid transaction termination`.
- A **function** cannot commit at all: `SELECT fn_commit()` → `ERROR: invalid transaction termination`.
- A procedure that commits and then fails keeps what it committed: `p_fail()` inserted 1000, committed, inserted 2000, raised `boom`: afterwards only **1000** existed.
- `INOUT` parameters return values: `CALL p_out(2, 5)` → `b = 7`.

Use procedures for **long batch work** that should commit in chunks (smaller transactions, Lessons 38–39, 43). They must be re-runnable: a failure leaves earlier chunks committed.

## 6. `SECURITY DEFINER`

A `SECURITY DEFINER` function runs with the **owner's** privileges (like a view, Lesson 27); `SECURITY INVOKER` (default) uses the caller's. Observed with role `r29` and a table `secret` it cannot read:

```sql
CREATE FUNCTION get_secret_count() RETURNS bigint LANGUAGE sql SECURITY DEFINER SET search_path = k, pg_temp
  AS $$ SELECT count(*) FROM k.secret $$;
SET ROLE r29;
SELECT count(*) FROM secret;        -- ERROR: permission denied for table secret
SELECT get_secret_count();          -- 1
REVOKE EXECUTE ON FUNCTION get_secret_count() FROM PUBLIC;
SELECT get_secret_count();          -- ERROR: permission denied for function get_secret_count
```

Three points: (1) functions are **executable by `PUBLIC` by default** (observed: `r29` could call it before the `REVOKE`); (2) always pin the **`search_path`** with `SET` (observed in `pg_proc.proconfig = {"search_path=k, pg_temp"}`), and qualify names, to prevent hijacking by objects the caller creates (Lesson 28 and 49); (3) keep definer functions small and audited.

## 7. Triggers

A **trigger** runs a function automatically on an event **[Standard]** (the syntax and the trigger-function convention are **[PG]**).

| Choice | Options |
|---|---|
| Timing | `BEFORE`, `AFTER`, `INSTEAD OF` (views) |
| Event | `INSERT`, `UPDATE [OF cols]`, `DELETE`, `TRUNCATE` |
| Level | `FOR EACH ROW`, `FOR EACH STATEMENT` |
| Filter | `WHEN (condition)` on rows |
| Variables in the function | `NEW`, `OLD`, `TG_OP`, `TG_NAME`, `TG_WHEN`, `TG_LEVEL`, `TG_TABLE_NAME` |
| Return | `BEFORE ROW`: the row to write (modified `NEW`) or `NULL` to skip; `AFTER`: ignored |

### 7.1 Order and effects (observed)

Six triggers on `t` for `INSERT` (names chosen to show ordering): `b_stmt` (BEFORE STATEMENT, logs), `b_aa` (BEFORE ROW, upper-cases `v`), `b_mm` (BEFORE ROW, returns NULL when `v = 'skip'`), `b_zz` (BEFORE ROW, logs), `a_row` (AFTER ROW, logs), `a_stmt` (AFTER STATEMENT, logs). `INSERT INTO t (id, v) VALUES (1,'abc'), (2,'skip')`:

| Event log (in order) |
|---|
| `b_stmt BEFORE STATEMENT INSERT` |
| `b_zz BEFORE ROW INSERT` (twice, once per row) |
| `a_row AFTER ROW INSERT` (twice) |
| `a_stmt AFTER STATEMENT INSERT` |

Result: rows `(1, 'ABC')` and **`(2, 'SKIP')`**. The second row was **not skipped**: `b_aa` runs **before** `b_mm` (**triggers of the same kind fire in alphabetical order by name**, observed), so by the time `b_mm` looked, `v` was already `'SKIP'`. Trigger order is a hidden coupling; name triggers deliberately and keep them few.

More observed behaviours:

| Behaviour | Observed |
|---|---|
| `BEFORE DELETE ... FOR EACH ROW` returning `NULL` | `NOTICE: delete blocked`; the row remained (`still_there = 2`) |
| `AFTER UPDATE OF v ... WHEN (OLD.v IS DISTINCT FROM NEW.v)` with three updates: `n = 5` (other column), `v` set to the same value, `v` set to a new value | fired **once** (only the last) |
| Row trigger doing `UPDATE cnt SET c = c + 1`, inserting 50 rows with one `INSERT ... SELECT` | `c = 50` (**50** firings) |
| Statement trigger with `REFERENCING NEW TABLE AS newtab`, inserting 10 rows | **one** firing; the function read all 10 rows from `newtab` (count 10, sum 145) |
| Recursive `AFTER INSERT` trigger that stops at depth 3 | 4 rows in total |
| Same trigger without a stop | `ERROR: stack depth limit exceeded  HINT: Increase ... max_stack_depth (currently 2048kB)` |
| `BEFORE TRUNCATE ... FOR EACH STATEMENT` | fired (`NOTICE: truncate seen: TRUNCATE`); row triggers do not fire on `TRUNCATE` (Lesson 24) |

**Row vs statement:** a row trigger costs one function call per row; for bulk statements a statement trigger with a **transition table** processes the set once (I counted calls, not time; measure your own workload).

### 7.2 Constraint triggers: rules `CHECK` cannot express

Lesson 22 left two rules unenforced: *a shipment must have at least one line* and *shipped quantity must not exceed ordered quantity*. A **constraint trigger** is an `AFTER ... FOR EACH ROW` trigger that can be `DEFERRABLE`, so it fires **at commit** after all the transaction's rows are in place **[PG]**.

```sql
CREATE FUNCTION chk_ship_has_lines() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM ship s WHERE s.id = NEW.id)
     AND NOT EXISTS (SELECT 1 FROM ship_line l WHERE l.ship_id = NEW.id) THEN
    RAISE EXCEPTION 'shipment % has no lines', NEW.id USING ERRCODE = '23514';
  END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ship_min_lines AFTER INSERT ON ship
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chk_ship_has_lines();

CREATE FUNCTION chk_not_over() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE shipped bigint; ordered int;
BEGIN
  SELECT sum(qty) INTO shipped FROM ship_line WHERE order_id = NEW.order_id AND line_no = NEW.line_no;
  SELECT qty INTO ordered FROM ol WHERE order_id = NEW.order_id AND line_no = NEW.line_no;
  IF shipped > ordered THEN
    RAISE EXCEPTION 'order line (%,%): shipped % > ordered %', NEW.order_id, NEW.line_no, shipped, ordered USING ERRCODE = '23514';
  END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER line_not_over AFTER INSERT OR UPDATE ON ship_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chk_not_over();
```

Observed (order line `(1,1)` ordered 4; shipment tables as in Lesson 22, simplified):

| Transaction | Result |
|---|---|
| `INSERT INTO ship VALUES (1,1); COMMIT;` (no lines) | `ERROR: shipment 1 has no lines` at commit |
| `INSERT INTO ship VALUES (2,1); INSERT INTO ship_line VALUES (2,1,1,3); COMMIT;` | committed |
| `INSERT INTO ship VALUES (3,1); INSERT INTO ship_line VALUES (3,1,1,2); COMMIT;` (3 + 2 = 5 > 4) | `ERROR: order line (1,1): shipped 5 > ordered 4` |

Afterwards only shipment 2 with its line existed. The deferral is what lets the shipment be inserted **before** its lines inside one transaction.

**Limits (honest list):** the second check reads other rows, so two **concurrent** transactions that each stay under the limit but together exceed it can both pass unless you also lock or serialize (Lessons 40–43); I did **not** test that race. Deleting or updating lines also needs triggers on those events (the first trigger above covers inserts of `ship` only; removing the last line later is not caught). Constraint triggers are enforcement code you must test like application code.

### 7.3 Event triggers **[PG]**

Event triggers fire on DDL (`ddl_command_start/end`, `sql_drop`, `table_rewrite`). Observed: an `ON ddl_command_end` trigger that read `pg_event_trigger_ddl_commands()` logged `CREATE TABLE k.zz` and `ALTER TABLE k.zz`. Creating them requires superuser; use them for DDL auditing and guardrails, and remember a broken event trigger can block all DDL (disable with `ALTER EVENT TRIGGER ... DISABLE`; drop it from a superuser session).

## 8. Rules (legacy)

The **rule system** rewrites queries before planning. Views are implemented with rules; user rules (`CREATE RULE`) are mostly superseded by triggers and `INSTEAD OF` views. Their classic trap, observed:

```sql
CREATE RULE r_log AS ON INSERT TO rt DO ALSO INSERT INTO rlog VALUES (NEW.id);
INSERT INTO rt VALUES (nextval('rs'), 'a');
SELECT rt.id, (SELECT id FROM rlog) FROM rt;      -- 1 | 2   (the table got 1, the log got 2)
```

The rule **copies the expression** `nextval('rs')` into the second statement, so it ran **twice**. A trigger sees the already-computed row: with `CREATE TRIGGER ... AFTER INSERT ... INSERT INTO tlog VALUES (NEW.id)` the same experiment gave `3 | 3`. Use triggers; learn rules only to read old schemas.

## 9. Design guidance: where should logic live?

| Put it in the database when | Put it in the application when |
|---|---|
| it protects **integrity** for every client (constraint triggers, same-row defaults) | it is business workflow that changes often |
| it must run **next to the data** (batch with commits, set-based work) | it needs external services, retries, human interaction |
| it is a **reusable expression** (a SQL function) | it is easier to test and deploy in the app's pipeline |
| it implements **audit/derived-value upkeep** (Lessons 24, 26) | it could be an explicit visible step instead of a hidden trigger |

Costs of database logic: hidden control flow (trigger order, cascades), harder debugging, deployment through migrations (Lesson 52), per-row overhead, and portability. Document triggers, test them with violating inputs (as above), and keep them idempotent and short.

## 10. Hands-on

**10.1** Create `add_tax` (SQL) and `add_tax_pl` (PL/pgSQL); compare `EXPLAIN (VERBOSE)` output.
**10.2** Create `f_vol`, `f_stb`, `f_imm` with `RAISE NOTICE`; run the three queries against `public.products` and count notices.
**10.3** Try to index each function; then reproduce the mislabelled `IMMUTABLE` wrong-result experiment.
**10.4** Write `try_ins`, call it twice, and inspect the log table.
**10.5** Write `cnt(tbl text)` with `format('%I')`; try it with `'t; DROP TABLE lg'`.
**10.6** Write `load_batches`; call it normally and inside `BEGIN ... ROLLBACK`.
**10.7** Create the six triggers of 7.1 and read the event log; swap names to change the order.
**10.8** Build the transition-table trigger and the per-row trigger and compare call counts for a 50-row insert.
**10.9** Build the two constraint triggers and run the three transactions of 7.2.
**10.10** Reproduce the rule vs trigger `nextval` experiment.

## 11. Incorrect examples

```sql
-- 1. VOLATILE function in a hot predicate
WHERE id = f_vol(5)                       -- 60 calls, no index (observed)

-- 2. IMMUTABLE label on a function that reads a table
CREATE FUNCTION f(n numeric) ... IMMUTABLE AS $$ SELECT n * r FROM rate $$;   -- wrong index results (observed)

-- 3. Index on a non-immutable expression
CREATE INDEX ON ix (to_char(d,'YYYY'));   -- ERROR: functions in index expression must be marked IMMUTABLE

-- 4. Changing a function's return type with OR REPLACE
CREATE OR REPLACE FUNCTION add_tax(...) RETURNS int ...;   -- ERROR: cannot change return type

-- 5. COMMIT inside a function, or a procedure called inside BEGIN
CREATE FUNCTION f() ... BEGIN COMMIT; END      -- ERROR: invalid transaction termination

-- 6. Dynamic SQL by concatenation
EXECUTE 'SELECT count(*) FROM ' || tbl;       -- injection pattern; use format('%I')

-- 7. SECURITY DEFINER without a pinned search_path, executable by PUBLIC
CREATE FUNCTION ... SECURITY DEFINER AS ...;  -- hijackable; REVOKE EXECUTE ... FROM PUBLIC

-- 8. Depending on trigger order by accident
b_aa upper-cases, b_mm tests 'skip'           -- row (2,'SKIP') was not skipped (observed)

-- 9. Self-triggering row trigger without a stop
AFTER INSERT ON r -> INSERT INTO r ...        -- ERROR: stack depth limit exceeded

-- 10. DO ALSO rule with a volatile expression
INSERT INTO rt VALUES (nextval('rs'), 'a');   -- nextval ran twice (1 | 2)
```

## 12. Common misconceptions

- "SQL and PL/pgSQL functions perform alike." A simple SQL function is inlined; PL/pgSQL is an opaque call (observed).
- "Volatility is only documentation." It decides plans (index condition, folding) and call counts (60 / 2 / 1) and can corrupt indexes when wrong.
- "A procedure is just a function that returns nothing." It can commit and roll back inside itself; a function cannot (observed).
- "An `EXCEPTION` block is free." It starts a subtransaction and rolls back the block's work on error (observed).
- "Triggers run in the order I defined them." Same-kind triggers run alphabetically by name (observed).
- "`FOR EACH ROW` is always fine." It is one call per row; use statement triggers with transition tables for set work.
- "`CHECK` can enforce any rule." Not cross-row rules; constraint triggers can, with concurrency caveats.
- "Triggers fire for every change." Not `TRUNCATE` for row triggers, not when disabled (observed in Lesson 26), and, per the documentation, not under `session_replication_role = replica`.
- "Rules and triggers are interchangeable." Rules rewrite the query text and can double-evaluate expressions (observed).
- "`SECURITY DEFINER` is safe because the function is small." Without a fixed `search_path` and a revoked `PUBLIC` execute it is an escalation path.

## 13. Performance and security implications

1. **Per-row calls multiply:** a row trigger or a VOLATILE function in a predicate runs once per row (observed 50 and 60 calls); prefer set-based SQL and statement triggers.
2. **Inlining and folding** (SQL functions, IMMUTABLE) let the planner use indexes; volatile PL/pgSQL hides cost from the optimizer (give honest `COST`/`ROWS` hints; documented, not explored).
3. **Subtransactions** from `EXCEPTION` blocks have overhead and can interact with long transactions (Lessons 41–45); I did not measure it.
4. **Trigger fan-out** (triggers writing to tables with triggers) obscures what a statement does; recursion is limited only by stack depth (observed error).
5. **Hot rows:** trigger-maintained counters serialize writers (Lesson 26).
6. **Security:** `SECURITY DEFINER` + fixed `search_path` + `REVOKE ... FROM PUBLIC`; validate and quote dynamic SQL; never build identifiers by concatenation (Lesson 49).
7. **Auditing the auditors:** event triggers can log DDL; the log and the functions need protection.
8. **Deployment:** routines and triggers are part of the schema: version them in migrations and test them (Lesson 52).

## 14. Connections

- Lesson 17 (inlining) · Lesson 22 (rules `CHECK` cannot express) · Lesson 23 (deferrable constraints) · Lesson 24 (audit triggers, `TRUNCATE`) · Lesson 26 (trigger-maintained counters) · Lesson 27 (`INSTEAD OF`, views as rules) · Lesson 28 (`search_path`, privileges) · Lessons 31–33 (index expressions, immutability) · Lessons 38–39 (transaction control) · Lessons 40–43 (concurrency races in constraint triggers) · Lessons 48–49 (privileges, `SECURITY DEFINER`, injection) · Lesson 52 (migrations).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. Function vs procedure: three differences.
- B2. What do `VOLATILE`, `STABLE` and `IMMUTABLE` promise?
- B3. Which trigger variables identify the table, the operation and the timing?

**Predict the output**
- P1. `SELECT count(*) FROM products WHERE id = f_vol(5)` on a 60-row table: how many times is `f_vol` called?
- P2. `try_ins(1)` is called twice on an empty `t(id primary key)`, with an `INSERT INTO lg` before the `INSERT INTO t`. What does `lg` contain?
- P3. Triggers `b_a` (BEFORE ROW, upper-cases `v`) and `b_b` (BEFORE ROW, skips rows where `v = 'skip'`). What happens to `('skip')`? Swap the names: what now?

**Query correction**
- Q1. A function reading a `rates` table is declared `IMMUTABLE` and used in an index. Describe the failure and fix.
- Q2. `SELECT cnt(tbl)` built with `'SELECT count(*) FROM ' || tbl` is called with user input. Rewrite it safely.
- Q3. A procedure commits in a loop but is called from an application inside `BEGIN`. What error appears and how do you fix the call?

**Intermediate (lab)**
- I1. Write a statement-level trigger with a transition table that keeps `orders_per_customer` in a summary table for inserts and deletes on a copy of `orders`; compare its call count with a row-level version for a 1,000-row insert.
- I2. Add to the Section 7.2 design a trigger that rejects **deleting** the last line of a shipment (deferred), and test.
- I3. Write an event trigger that forbids `DROP TABLE` in schema `public` unless a setting is on; test, then disable it safely.
- I4. Convert `add_tax_pl` to SQL and show with `EXPLAIN (VERBOSE)` the difference; then make a version that is inlined and one that is not because of a volatile subexpression.

**Schema/design**
- S1. Design `SECURITY DEFINER` functions for "open a support ticket" and "list my tickets" so that application roles have no direct table privileges. Specify owner, `search_path`, privileges and tests.
- S2. Decide which of these belong in triggers, which in procedures and which in the app: audit log, updated_at, counter, email notification, nightly archive.

**Performance diagnosis**
- D1. A bulk `UPDATE` of 5 million rows is 20 times slower after a row-level audit trigger was added. List what you would measure (call count, statement-level alternative, write volume) and two alternative designs.

**Advanced**
- A1. Explain, with a two-session timeline, how two concurrent transactions can both pass the `chk_not_over` trigger and exceed the ordered quantity, and name two ways to prevent it (Lessons 40–43).
- A2. Explain why the rule version logged `2` while the table got `1`, and what that tells you about the rewriter versus the executor.

**Expert**
- E1. Design a guardrail for a multi-tenant schema using an event trigger: new tables in tenant schemas must include `tenant_id` and an RLS policy. Say what you can and cannot detect from `pg_event_trigger_ddl_commands()`.

**Debugging challenge.** Find at least six problems:

```sql
CREATE FUNCTION tenant_total(t int) RETURNS numeric
LANGUAGE sql IMMUTABLE SECURITY DEFINER AS $$
  SELECT sum(total) FROM orders WHERE tenant_id = t $$;
CREATE INDEX ON invoices (tenant_total(tenant_id));

CREATE FUNCTION audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log VALUES (TG_TABLE_NAME || ':' || NEW.id);   -- fails on DELETE
  EXECUTE 'UPDATE ' || TG_TABLE_NAME || ' SET touched = now() WHERE id = ' || NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER a AFTER INSERT OR UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION audit();
```

## 16. Interview preparation

**Q1. "Function vs procedure?"** Functions return values and run inside a statement; procedures are called with `CALL` and can control transactions. *Evaluates:* fundamentals.
**Q2. "What are volatility categories for?"** Planner optimisation and index safety; IMMUTABLE required for index expressions; mislabelling gives wrong results. *Evaluates:* planner awareness.
**Q3. "What is a BEFORE vs AFTER trigger?"** BEFORE can modify or skip the row; AFTER sees the final row and its return is ignored. *Evaluates:* trigger mechanics.
**Q4. "Row vs statement triggers?"** One call per row vs once per statement with transition tables. *Evaluates:* performance judgment.
**Q5. "How do you enforce 'at least one child row'?"** A deferrable constraint trigger (with concurrency caveats) or a controlled write path. *Evaluates:* integrity design.
**Q6. "What are the risks of `SECURITY DEFINER`?"** Privilege escalation via `search_path` hijacking and `PUBLIC` execute; fix the path, revoke, keep small. *Evaluates:* security.
**Q7. "Why avoid rules?"** Query rewriting duplicates expressions (observed double `nextval`); triggers or `INSTEAD OF` views are clearer. *Evaluates:* experience.
**Q8. "When should logic stay out of the database?"** Fast-changing workflow, external side effects, anything hard to test or deploy as schema. *Evaluates:* architecture judgment.

## 17. Practical challenge

Implement **fulfilment integrity** on the simplified tables of Section 7.2 and extend it:

1. A shipment needs at least one line (deferred constraint trigger), including when its **last line is later deleted**.
2. Shipped quantity per order line must not exceed ordered quantity, on insert **and** update.
3. A statement-level audit trigger (with a transition table) that records, per statement, the operation and the number of rows affected on `ship_line`.
4. A `SECURITY DEFINER` function `ship_order_line(...)` that application roles call instead of writing to the tables, with a fixed `search_path` and no `PUBLIC` execute.
5. A test script with at least six transactions: three valid, three violating (name the expected error for each).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** the insert-time "at least one line" trigger, the "not over ordered" trigger on insert/update, the three-transaction test (no lines → error; valid; over-limit → error), the transition-table pattern (10 rows in one firing), and a `SECURITY DEFINER` function with `SET search_path` plus `REVOKE ... FROM PUBLIC`. **Not run:** the "last line deleted" trigger, the audit trigger on `ship_line`, the combined `ship_order_line` function and the six-transaction script.

**Design hints:**

- (1) Add `AFTER DELETE` and `AFTER UPDATE OF ship_id` constraint triggers on `ship_line` that re-check the parent: `IF EXISTS (SELECT 1 FROM ship WHERE id = OLD.ship_id) AND NOT EXISTS (SELECT 1 FROM ship_line WHERE ship_id = OLD.ship_id) THEN RAISE ...`. The existence test on the parent lets a cascading delete of the whole shipment pass.
- (2) The observed trigger already covers insert/update on the line; consider `OLD` and `NEW` when `order_id`/`line_no` change (the old order line's total also changes).
- (3) `CREATE TRIGGER ... AFTER INSERT OR UPDATE OR DELETE ... REFERENCING ...` with transition tables you will probably need **separate** triggers per event; the `CREATE TRIGGER` documentation states the restrictions on `REFERENCING`, so read it and test.
- (4) The function inserts into `ship`/`ship_line` in one transaction and relies on the deferred checks at commit; qualify all names.
- (5) Document in the test script that two concurrent sessions can still defeat the quantity rule unless you add locking (Lessons 40–43); test that explicitly in the next module.

</details>

## 18. Key takeaways

- **SQL functions** are inlined (observed `price * 1.19`); **PL/pgSQL** is opaque. **Procedures** can commit; functions cannot (observed errors).
- **Volatility** drives plans and correctness: VOLATILE in a predicate ran **60** times with a seq scan; STABLE gave an `Index Scan` (2 calls); IMMUTABLE folded to a constant (1 call). Index expressions need IMMUTABLE; a **mislabelled IMMUTABLE** function returned **wrong rows** through an index.
- An **`EXCEPTION` block rolls back its own work** (subtransaction): the `lg` insert vanished on `dup`.
- **Dynamic SQL:** `format('%I')`/`%L` keeps data as data (the `'t; DROP TABLE lg'` attempt failed harmlessly); concatenation is the injection pattern.
- **`SECURITY DEFINER`** lets a role use data it cannot read; pin `search_path` and `REVOKE EXECUTE ... FROM PUBLIC` (observed defaults).
- **Triggers** fire alphabetically within a kind (the `'skip'` row was not skipped because an earlier trigger upper-cased it); row triggers fire per row (50 for 50), statement triggers with **transition tables** once; unbounded recursion hits `stack depth limit exceeded`.
- **Deferred constraint triggers** enforce "at least one line" and "shipped ≤ ordered" (observed errors at commit), with **concurrency caveats** I did not test.
- **Rules** copy expressions (`nextval` ran twice: 1 | 2); prefer triggers.

## 19. References

- PostgreSQL documentation, `CREATE FUNCTION` (volatility, `STRICT`, `SECURITY DEFINER`, `SET`): <https://www.postgresql.org/docs/current/sql-createfunction.html>
- User-defined functions and function volatility: <https://www.postgresql.org/docs/current/xfunc.html>, <https://www.postgresql.org/docs/current/xfunc-volatility.html>
- `CREATE PROCEDURE` and `CALL`: <https://www.postgresql.org/docs/current/sql-createprocedure.html>, <https://www.postgresql.org/docs/current/sql-call.html>
- PL/pgSQL (control structures, errors, dynamic commands, transaction management): <https://www.postgresql.org/docs/current/plpgsql.html>
- `CREATE TRIGGER`, trigger behavior, and trigger functions: <https://www.postgresql.org/docs/current/sql-createtrigger.html>, <https://www.postgresql.org/docs/current/trigger-definition.html>, <https://www.postgresql.org/docs/current/plpgsql-trigger.html>
- Event triggers: <https://www.postgresql.org/docs/current/event-triggers.html>
- The rule system: <https://www.postgresql.org/docs/current/rules.html>
- `format()` and quoting functions: <https://www.postgresql.org/docs/current/functions-string.html>
