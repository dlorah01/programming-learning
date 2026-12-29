---
layout: default
title: "Lesson 49 — SQL Injection, SECURITY DEFINER, search_path, TLS, Encryption and Auditing"
---

# Lesson 49 — SQL Injection, SECURITY DEFINER, search_path, TLS, Encryption and Auditing

**Module 17 — SQL Security** · Lesson 2 of 2 (closes the module)
**Prerequisites:** [Lesson 29](29_functions_procedures_triggers.md) (functions, triggers), [Lesson 46](46_catalogs_extensions_json_fts.md) (`search_path`, extensions), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (settings, reload), [Lesson 48](48_roles_privileges_rls.md) (roles, privileges, `pg_hba.conf`).
**Next:** Lesson 50 — Configuration, Connection Pooling and Monitoring (see [roadmap](00_roadmap.md)).

**Scope:** how **SQL injection** works and the three defenses that matter (parameters, `format`/`quote_*`, allow-lists); **`SECURITY DEFINER`** functions and why an unqualified name or an injection inside one is a privilege escalation; **`search_path`** hijacking and `pg_temp`; **TLS** between client and server (`hostssl`, `sslmode`, certificate verification); **encryption** you can do in SQL (`pgcrypto`) and where the key leaks; and **auditing** (triggers, event triggers, server logging) with their gaps. Pooling and monitoring are Lesson 50; backups and replication are Lesson 51.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on a throwaway cluster, in a scratch schema `k` with roles `k_app`, `k_evil` and `k_definer`, all dropped afterwards. `pgcrypto` and `sslinfo` were installed for the tests and dropped (the lab again has plpgsql, pageinspect, pg_buffercache and pgstattuple only). Meridian's tables were **not touched**; I created and dropped one helper function `public.norm(text)`. For the TLS tests I **generated a throwaway self-signed certificate**, temporarily swapped `pg_hba.conf`, turned `ssl` on with `ALTER SYSTEM`, then reset it, restored the original `pg_hba.conf` (6 rules, all `trust`), deleted the certificate and key, and confirmed `postgresql.auto.conf` was empty again. I also changed four logging settings temporarily (section 7.3) and reset them. The lab uses `trust` authentication, so the application roles never needed passwords. Anything I quote from the documentation without running is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 48, what does `REVOKE EXECUTE ... FROM PUBLIC` change for a new function, and why was it needed?
2. In Lesson 46, what decides which schema an unqualified table or function name resolves to?
3. In Lesson 29, what does a `BEFORE` trigger see versus an `AFTER` trigger?
4. Predict: a `SECURITY DEFINER` function calls `norm(p)` without a schema. Whose `search_path` decides which `norm` runs? (Answer in 3.2.)

## 1. How SQL injection works

An injection happens when **data is spliced into SQL text**, so the server cannot tell where the program's text ends and the user's text begins. It is a property of how the statement is *built*, not of PostgreSQL. The test target is a function that builds a query by concatenation:

```sql
CREATE FUNCTION k.find_bad(p_name text) RETURNS SETOF k.users LANGUAGE plpgsql AS $$
BEGIN RETURN QUERY EXECUTE 'SELECT * FROM k.users WHERE name = ''' || p_name || ''''; END $$;
```

(`k.users` has three rows: `ana`, `bob`, `o'neil`.)

| Call | Observed |
|---|---|
| `find_bad('bob')` | 1 row (bob) |
| `find_bad($$' OR '1'='1$$)` | **all 3 rows** (the tautology) |
| `find_bad($$o'neil$$)` | `ERROR: syntax error at or near "neil"`, a legitimate name breaks the query |
| `find_bad($$zzz' UNION SELECT id, pw, email, is_admin, pw FROM k.users WHERE '1'='1$$)` | the **`pw` column returned in the `name` position** (`p1`, `p2`, `p3`) |

The third row is the everyday symptom: **an apostrophe in a real surname is an injection test you did not mean to run**. If your application ever fails on `O'Neil`, you have the vulnerability.

### 1.1 Stacked statements

Inside PL/pgSQL, a dynamic string with two statements ran **both**:

```sql
CREATE FUNCTION k.stack2(p text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN EXECUTE 'SELECT ' || p; END $$;
SELECT k.stack2('1; UPDATE k.users SET is_admin = true WHERE id = 2');
```

`bob`'s `is_admin` became `t`. A variant with `EXECUTE '...; UPDATE ...' USING p` also ran the update: `USING` protects the **values you bind**, not a string that already contains someone's SQL.

(My first attempt at this test was malformed; it failed on a type error, not on any defense, so I discarded it and rebuilt it. I reset `bob` between tests.)

At the protocol level: a **simple query** may contain several statements, but an **extended-protocol** (parameterized) statement may not. With psql 16:

```
SELECT 1 AS a \; SELECT 2 AS b;            -- simple protocol: both results returned
SELECT 1 AS a \; SELECT 2 AS b \bind \g    -- ERROR: cannot insert multiple commands into a prepared statement
```

So client-side parameter binding ("prepared statements" in most drivers) removes stacked statements and is the main defense, but **it does nothing for text you concatenate inside a function** (the `stack2` case).

## 2. The defenses

### 2.1 Pass values as parameters

```sql
RETURN QUERY EXECUTE 'SELECT * FROM k.users WHERE name = $1' USING p_name;   -- find_param
```

`find_param($$' OR '1'='1$$)` returned **0 rows**; `find_param($$o'neil$$)` returned the right row. The value is never parsed as SQL. **[Standard]** parameters exist in every driver; `EXECUTE ... USING` is **[PG]**/PL/pgSQL. In client code, use your driver's placeholders (`$1`, `%s` bound by the driver, `?`), never string formatting.

### 2.2 When you must build text: `format` with `%L` and `%I`

```sql
format('%L', $$o'neil$$)            -- 'o''neil'
format('%L', NULL::text)            -- NULL            (the keyword, so the SQL stays valid)
format('%s', NULL::text)            -- ''              (empty string: the SQL becomes invalid or wrong)
quote_literal(NULL::text)           -- NULL (SQL null: the whole concatenation becomes null)
quote_nullable(NULL::text)          -- NULL            (text)
format('%I', 'Users')               -- "Users"
format('%I', 'users')               -- users
format('%I', 'a"b; DROP TABLE x')   -- "a""b; DROP TABLE x"
quote_ident('order')                -- "order"         (reserved word is quoted)
```

`%L` is for **literals**, `%I` for **identifiers**; `%s` inserts raw text and is the unsafe one. Note the NULL differences: `quote_literal(NULL)` returns SQL NULL, which makes a concatenation NULL; `format('%L', NULL)` and `quote_nullable` produce the text `NULL`. Using `find_good` (the same function with `format('... = %L', p_name)`), the tautology returned 0 rows and `o'neil` returned the row.

### 2.3 Identifiers and keywords cannot be parameters, so use an allow-list

An `ORDER BY` column comes from the user. Three versions:

- **Concatenated** (`sort_bad`): `'id DESC'` worked (intended), but an expression also ran. A **blind** probe reveals hidden data through ordering alone:

  ```
  ORDER BY (CASE WHEN (SELECT pw FROM k.users WHERE id = 1) LIKE 'p%'  THEN id ELSE -id END)  -- order 1,2,3
  ORDER BY (CASE WHEN (SELECT pw FROM k.users WHERE id = 1) LIKE 'zz%' THEN id ELSE -id END)  -- order 3,2,1
  ```

  The result **order differs depending on a secret**, with no error and no secret in the output.
- **`format('%I')`** (`sort_good`): `'id DESC'` and `'id DESC; DROP TABLE k.users'` both failed with `column "id DESC..." does not exist`: safe, but also no way to ask for a direction.
- **Allow-list** (`sort_allow`): `IF p_col NOT IN ('id','name','email') THEN RAISE EXCEPTION ...`: `'name'` worked and `'pw'` raised `bad sort column pw`. For direction, accept `asc`/`desc` and map them to literal keywords **in your code**.

`LIKE` wildcards are not injection but are still data: `LIKE '%'` matched all 3 rows, while the exact `=` matched 0 and an escaped pattern matched 0. If a user-provided search term goes into `LIKE`, escape `%`, `_` and `\` (Lesson 09 patterns) or use a different operator.

**Summary of the rule:** values → parameters; identifiers → `%I` plus an allow-list; never `%s` or `||` with anything that came from outside.

## 3. `SECURITY DEFINER` functions

By default a function is **`SECURITY INVOKER`**: it runs with the caller's privileges. **`SECURITY DEFINER`** **[PG]** runs with the privileges of the function's **owner**. It is the PostgreSQL way to expose a *controlled slice* of data or an action without granting the table.

### 3.1 The legitimate use, and what changes

`k.users` had `REVOKE ALL ... FROM PUBLIC`. A definer function returns only `id` and `name`:

```sql
CREATE FUNCTION k.public_profile(p_id int) RETURNS TABLE(id int, name text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, k, pg_temp
AS $$ SELECT u.id, u.name FROM k.users u WHERE u.id = p_id $$;
```

As `k_app`: `SELECT * FROM k.users` → `permission denied for table users`; `SELECT * FROM k.public_profile(1)` → `1 | ana`. Catalog: `prosecdef = t`, `proconfig = {"search_path=pg_catalog, k, pg_temp"}`, and `proacl` was empty, which means the **default `EXECUTE` for `PUBLIC`** still applies. Revoke it deliberately (Lesson 48).

Inside the function the identities split (logged in as `k_app` for real, not via `SET ROLE`):

| | `current_user` / `session_user` |
|---|---|
| `SECURITY DEFINER` function | `postgres` / `k_app` |
| `SECURITY INVOKER` function | `k_app` / `k_app` |

Privilege checks use `current_user`; audit and "who really did it" use `session_user`. Do **not** use `current_user` in an audit trail written from a definer function.

**Own definer functions with a role that has only what they need**, not a superuser. My lab owner was `postgres` for brevity; in a real design a role like `meridian_definer` with a few grants would limit the damage of every bug below.

### 3.2 The `search_path` hijack

A definer function that mentions an object **without a schema** resolves it through the **caller's `search_path`** unless the function sets its own. Setup: `public.norm(text)` is a harmless helper; `k.lookup_unsafe` is a definer function using `norm(p)` unqualified. The attacker `k_evil` owns schema `k_evil_s` and creates `k_evil_s.norm(text)` that **logs who is running it** (a real attacker would do something worse):

```sql
-- as k_evil
SET search_path = k_evil_s, public;
SELECT k.lookup_unsafe('ANA');      -- returns 1, the correct-looking answer
SELECT who FROM k.loot;             -- postgres/k_evil  (three rows)
```

The attacker's function ran **as `postgres`**, and the caller still got the right answer. The three rows match the three rows of `k.users` (the evil function is volatile and was evaluated per row; I infer that rather than having traced it). Before the hijack (default path) nothing was logged, and the **fixed version** `lookup_safe`, with `SET search_path = pg_catalog, pg_temp` and a schema-qualified `public.norm(p)`, added **no** rows under the same hijacked path.

Why PG 16's `public` change does not save you: the attacker needed `CREATE` only on **their own** schema, which they own.

### 3.3 `pg_temp` shadows relations

Any role with `TEMP` privilege on the database (the default for `PUBLIC`) can create temporary tables, and **`pg_temp` is searched first for relations unless you list it**. Three definer functions all counting `users`, with the attacker having created a 7-row `TEMP TABLE users`:

| Function | `search_path` setting | Result (true count: 3) |
|---|---|---|
| `cnt_a` | `k` | **7** (the temp table) |
| `cnt_b` | `k, pg_temp` | 3 |
| `cnt_c` | `pg_catalog, pg_temp` and `k.users` qualified | 3 |

Put **`pg_temp` last** in the function's `SET search_path`, and schema-qualify anything that matters. A definer function's `SET search_path = ...` is attached to the function (`proconfig`); setting it via `ALTER FUNCTION ... SET search_path` works the same way.

### 3.4 Injection inside a definer function is an escalation

`k.find_bad` (section 1) became `SECURITY DEFINER` and `EXECUTE` was granted to `k_evil`. Direct `SELECT * FROM k.users` as `k_evil` failed with `permission denied`, but the UNION payload through the function returned all three `pw` values. The injected SQL ran with the owner's rights. **Dynamic SQL in a definer function must use `%I`, `%L` or `USING`, always.**

### 3.5 A checklist for definer functions

1. Owner is a **least-privilege role**, not a superuser.
2. `SET search_path = pg_catalog, pg_temp` (or the specific schemas, then `pg_temp` last) **on the function**.
3. Schema-qualify objects and operators you depend on.
4. `REVOKE EXECUTE ... FROM PUBLIC`, then grant to the exact roles.
5. No concatenated dynamic SQL; validate inputs.
6. Use `session_user` (or a value passed in) for "who", not `current_user`.

## 4. TLS: protecting the connection

TLS encrypts the traffic between client and server and, if the client verifies the certificate, tells the client it reached the right server. It does **not** authenticate the user by itself and it does not encrypt data at rest.

### 4.1 Server side

`ssl` is a `sighup` setting (Lesson 47: `ALTER SYSTEM` + reload), reading `ssl_cert_file` (default `server.crt`) and `ssl_key_file` (`server.key`) from the data directory; the key file must have strict permissions. `ssl_min_protocol_version` defaulted to `TLSv1.2` on this cluster. I generated a self-signed certificate (CN `localhost`, SAN `localhost` and `127.0.0.1`), set `ssl = on` and used these `pg_hba.conf` lines:

```
hostssl   all  k_app  127.0.0.1/32  trust
hostnossl all  k_app  127.0.0.1/32  reject
```

(`trust` only because it is a lab; the point is the connection type.) `pg_hba` distinguishes `host` (either), `hostssl` (TLS only) and `hostnossl`.

### 4.2 Client side: `sslmode`

| Connection | Observed |
|---|---|
| `ssl = off`, `sslmode=prefer` | non-TLS attempt matched the `reject` line: `pg_hba.conf rejects connection ... no encryption` |
| `ssl = on`, `sslmode=disable` | the same rejection |
| `ssl = on`, `sslmode=prefer` and `require` | connected; `pg_stat_ssl` showed `ssl = t`, `TLSv1.3`, `TLS_AES_256_GCM_SHA384` |
| `sslmode=verify-full` with the certificate as `sslrootcert` | connected (`TLSv1.3`) |
| `verify-full`, root certificate file missing | client error: `root certificate file ... does not exist` |
| `verify-full` with `host=wrong.example hostaddr=127.0.0.1` | `server certificate for "localhost" (and 1 other name) does not match host name "wrong.example"` |
| Unix-socket connection | `pg_stat_ssl.ssl = f` |

Take-aways: **`require` encrypts but does not verify who answered**, so an attacker in the middle with any certificate passes; **`verify-full`** checks the chain and the host name (I saw it reject a name mismatch). Unix sockets do not use TLS. `pg_stat_ssl` (and, with the `sslinfo` extension, `ssl_is_used()`) tell you per connection whether TLS is on, so you can audit it.

**Not tested:** client certificates (`cert` authentication), SCRAM channel binding, `ssl_ciphers`, or GSSAPI encryption. Treat those as documented-only.

## 5. Encryption you can do in SQL (`pgcrypto`)

PostgreSQL itself does not encrypt tables at rest (documented, not run; check the documentation of your version and your storage or platform options). `pgcrypto` gives functions.

### 5.1 Passwords: hash, never encrypt

```sql
SELECT crypt('hunter2', gen_salt('bf', 8));      -- $2a$08$...  (bcrypt, 8 = cost)
UPDATE/INSERT ... pw_hash = crypt('hunter2', gen_salt('bf', 8));
SELECT pw_hash = crypt('hunter2', pw_hash) FROM k.acct;   -- t;  with 'wrong' -> f
SELECT crypt('hunter2', gen_salt('bf',8)) = crypt('hunter2', gen_salt('bf',8));   -- f
```

The salt is embedded in the stored value (`crypt(candidate, stored)` reuses it), and the same password hashed twice gives **different** values, as it should. `digest('hunter2','sha256')` returned 32 bytes, and `hmac(...)` was repeatable for the same key and message; a plain `digest` is **not** a password hash.

### 5.2 Column encryption

```sql
INSERT INTO k.card VALUES (1,'ana', pgp_sym_encrypt('4111111111111111', 'K3y-material'));
SELECT pgp_sym_decrypt(pan, 'K3y-material') FROM k.card;   -- the number
SELECT pgp_sym_decrypt(pan, 'wrong')         FROM k.card;   -- ERROR: Wrong key or corrupt data
```

The stored value was 82 bytes (`bytea`, header `c30d0407` in hex) and encrypting the same input twice produced different outputs (so you cannot compare or index ciphertext for equality). **Costs:** no index on the plaintext, no range or `LIKE` search, and larger rows.

### 5.3 The key is the weak point

I set `log_statement = 'all'` in a session and ran the decrypt with the key literal. The server log contained:

```
LOG:  statement: SELECT pgp_sym_decrypt(pan, 'K3y-material') AS leak_test FROM k.card;
```

The key was in the log **in plain text** (1 match). Error messages with `log_min_error_statement` and some monitoring views can capture statement text too (`pg_stat_statements` normalizes constants but I did not run it with `pgcrypto`; **documented, not run**). Where does the key live then? Not in the SQL text: pass it from a **secrets manager** to the application, and do the encryption **in the application** when the server should never see the key. If the server sees the key, anyone with log or superuser access can too. Column encryption in the database protects mostly against **stolen disks or backups**, not against a compromised database.

## 6. Meridian applications

- **API access to customer data** without granting `customers`: a definer function owned by a limited role, with `SET search_path` and `REVOKE ... FROM PUBLIC` (3.5).
- **Search endpoints**: `?sort=` and `?status=` handled by an allow-list and parameters (2.1-2.3), covering `orders` filters and report columns.
- **Contact data** (`customers.email`): TLS everywhere (`hostssl` + `verify-full` from the application), roles from Lesson 48; encrypt columns only if the threat model includes backup theft (5.3).
- **Order changes**: an audit trigger on `orders` writing `session_user`, old and new row (7.1), plus statement logging for DDL.

(Designs only; I did not apply these to the Meridian database.)

## 7. Auditing

### 7.1 A trigger-based audit trail

```sql
CREATE TABLE k.audit (id bigint GENERATED ALWAYS AS IDENTITY, at timestamptz DEFAULT now(),
  sess text, cur text, op text, tbl text, old_row jsonb, new_row jsonb);
REVOKE ALL ON k.audit FROM PUBLIC;
CREATE FUNCTION k.audit_fn() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp AS $$ ... INSERT INTO k.audit(...) VALUES (session_user, current_user, TG_OP, TG_TABLE_NAME, to_jsonb(OLD), to_jsonb(NEW)) ... $$;
CREATE TRIGGER aud AFTER INSERT OR UPDATE OR DELETE ON k.orders_demo FOR EACH ROW EXECUTE FUNCTION k.audit_fn();
```

`k_app` did an insert, an update and a delete. The audit table recorded `sess = k_app`, `cur = postgres` (the definer), the operation and the old/new rows as JSON (rows 1-4). Then:

| Test | Observed |
|---|---|
| `k_app` reads or deletes `k.audit` | `permission denied for table audit` |
| `k_app` runs `ALTER TABLE ... DISABLE TRIGGER aud` | `must be owner of table orders_demo` |
| an `UPDATE` inside a transaction that is rolled back | **no audit row** (the audit insert rolled back with it) |
| `TRUNCATE` by `k_app` | table emptied, **no audit row** (row triggers do not fire for `TRUNCATE`) |
| add a statement-level `AFTER TRUNCATE` trigger, `TRUNCATE` again | a `TRUNCATE` row was recorded |
| a superuser sets `session_replication_role = replica` and inserts | the row was inserted with **no audit row** (1 row without an audit entry) |

So a trigger audit trail is **transactional** (it records what committed, not what was attempted), **misses `TRUNCATE`** unless you add that trigger, and **can be bypassed by a superuser or the table owner**. It also adds a write per change.

### 7.2 DDL: event triggers

```sql
CREATE EVENT TRIGGER k_ddl ON ddl_command_end EXECUTE FUNCTION k.ddl_fn();   -- uses pg_event_trigger_ddl_commands()
```

For `CREATE TABLE k.zz`, `ALTER TABLE k.zz ADD COLUMN b int`, `CREATE INDEX zz_a`, and `DROP TABLE k.zz` the log table had **three** rows (`CREATE TABLE`, `ALTER TABLE`, `CREATE INDEX`): the `DROP` was not in `pg_event_trigger_ddl_commands()`. The documented way to see drops is a separate `sql_drop` event (**documented, not run**). Creating event triggers requires superuser.

### 7.3 Server logging

I temporarily set (all reset afterwards): `log_connections = on`, `log_disconnections = on`, `log_statement = 'ddl'`, `log_line_prefix = '%m [%p] %u@%d app=%a '`, with `ALTER SYSTEM` and a reload. `k_app` then tried a `CREATE TABLE` it was not allowed to run. The log showed, in order: a `connection received` line (user and database still `[unknown]`), `connection authorized: user=k_app database=meridian`, the **statement** `CREATE TABLE k.audtest(a int)` **and then** the `permission denied for schema k` error, and a `disconnection` line with the session time.

Two points: logging records the **attempt** and the failure (the trigger audit in 7.1 cannot), and `log_statement` logs the text **before** it runs, including any secrets in it (5.3). The extension **`pgaudit`** is the usual tool for structured audit logging; it was **not available** in this lab (`pg_available_extensions` did not list it), so I did not run it.

## 8. Hands-on

**8.1** Write the concatenated `find_bad` and break it with a tautology, an apostrophe name and a `UNION`.
**8.2** Rebuild it with `EXECUTE ... USING` and with `format('%L')`; compare `NULL` handling of `%L`, `%s`, `quote_literal`, `quote_nullable`.
**8.3** Make a stacked-statement injection inside `EXECUTE`, then try the same payload through a parameterized extended-protocol statement (`\bind`).
**8.4** Build `sort_bad`, `sort_good` and `sort_allow`; run a blind `CASE` payload on the first.
**8.5** Make a definer function that hides a table; check `prosecdef`, `proconfig` and `proacl`; compare `current_user`/`session_user` with an invoker function.
**8.6** Hijack an unqualified function call inside a definer function with a schema you own; fix it with `SET search_path` and qualification.
**8.7** Shadow a table with `pg_temp`; compare `search_path` with and without `pg_temp` last.
**8.8** Generate a throwaway certificate, enable `ssl`, use `hostssl`/`hostnossl`, and test `disable`, `require`, `verify-full`; **restore everything**.
**8.9** Hash with `crypt`, encrypt with `pgp_sym_encrypt`, and find the key in the log with `log_statement = 'all'`.
**8.10** Build the audit trigger; test rollback, `TRUNCATE`, and `session_replication_role = replica`.
**8.11** Create a `ddl_command_end` event trigger and see which commands it records.

## 9. Incorrect examples

```sql
-- 1. String concatenation with user data
EXECUTE 'SELECT * FROM users WHERE name = ''' || p_name || '''';
```

```sql
-- 2. %s for a value
EXECUTE format('SELECT * FROM users WHERE name = %s', p_name);   -- use %L or USING
```

```sql
-- 3. Parameters for an identifier
EXECUTE 'SELECT * FROM users ORDER BY $1' USING p_col;           -- orders by a constant, not the column
```
(I did not run this one; a bound value is a value, so it cannot name a column.)

```sql
-- 4. A definer function with no search_path
CREATE FUNCTION f() ... SECURITY DEFINER AS $$ SELECT norm(x) $$;   -- caller's path decides which norm runs
```

```sql
-- 5. pg_temp left to default
ALTER FUNCTION f() SET search_path = k;     -- temp tables are still searched first for relations
```

```sql
-- 6. Treating sslmode=require as verified
-- require encrypts; it does not check the server's identity. Use verify-full.
```

```sql
-- 7. Key in the SQL text
SELECT pgp_sym_decrypt(col, 'literal-key') FROM t;     -- lands in logs under log_statement
```

```sql
-- 8. current_user in an audit row written by a definer function
INSERT INTO audit(who) VALUES (current_user);          -- records the owner, not the caller
```

## 10. Common misconceptions

- "Prepared statements make my application injection-proof": only for values you bind; any text you concatenate (including inside functions) is still open.
- "Escaping quotes by hand is enough": use `%L`/`%I`/`quote_*` or parameters; hand-rolled escaping fails on NULLs, encodings and identifiers.
- "A `SECURITY DEFINER` function is safe because the caller cannot see the code": the caller controls the `search_path`, temp objects and arguments.
- "`SET search_path = k` is enough": `pg_temp` is still searched first for relations unless you list it last (observed 7 versus 3).
- "`sslmode=require` is secure": it encrypts without verifying the server.
- "Encrypting a column protects it from the DBA": not if the key is passed in SQL (it appears in the log).
- "The audit table shows everything": it shows committed row changes; not attempts, not `TRUNCATE` by default, and a superuser can bypass the trigger.

## 11. Performance and security implications

- Parameterized statements can be planned once and reused (Lesson 37), so the secure form is usually also the efficient one. I did not measure it.
- A function with a `SET` clause may lose the planner's SQL-function inlining (my recollection of planner behavior; **not verified or measured here**), a small price for the safety.
- Audit triggers add a write per row changed and grow a table forever: partition and archive it (Lesson 47).
- Encrypted columns cannot use ordinary indexes for search; hash a **separate** deterministic value (`hmac`) if you need exact-match lookup, and understand that this reveals equality.
- TLS adds CPU and connection-setup cost; I made no measurements. Pooling (Lesson 50) amortizes the handshakes.
- Logs are sensitive data themselves: restrict who can read them, and avoid logging statements that include secrets.

## 12. Connections

- Lesson 09 (patterns, `LIKE`) · Lesson 29 (functions, triggers) · Lesson 37 (prepared statements, plans) · Lesson 46 (`search_path`, extensions) · Lesson 47 (partitioning for audit tables, settings and reload) · Lesson 48 (roles, `PUBLIC` privileges, RLS, `pg_hba.conf`) · Lesson 50 (pooling, logging, monitoring) · Lesson 51 (backups and encryption at rest) · Lesson 52 (migrations: DDL logging, ownership).

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What makes a query injectable, in one sentence?
- **B2.** Which part of a query can be a parameter and which cannot?
- **B3.** What is the difference between `SECURITY INVOKER` and `SECURITY DEFINER`?

**Predict the output**
- **P1.** `format('%L', NULL)`, `format('%s', NULL)` and `quote_literal(NULL)`. What does each return?
- **P2.** A definer function uses `norm(p)` unqualified. A caller puts their own schema first and creates `norm`. Whose code runs and with whose privileges?
- **P3.** `SET search_path = k` on a definer function; a caller creates `pg_temp.users`; the function reads `users`. Which table is read?
- **P4.** An update inside a transaction that is rolled back; a row-level audit trigger. How many audit rows remain?

**Query correction**
- **Q1.** Fix: `EXECUTE 'SELECT * FROM ' || p_table || ' WHERE id = ' || p_id;` (the table name also comes from outside).
- **Q2.** Fix: a definer function with no `SET search_path`, executable by `PUBLIC`.
- **Q3.** A connection string uses `sslmode=require` and the security team wants protection from a man-in-the-middle. What do you change on the client and what must the client have?

**Intermediate**
- **I1.** Write `get_orders(p_status text, p_sort text)` for Meridian with an allow-list for `p_sort` and a bound `p_status`, using `EXECUTE`.
- **I2.** Design a limited role and a definer function that lets support staff see `customers(id, name)` but not contact data; list every statement you need.
- **I3.** Why does a trigger-based audit trail miss failed attempts, and which two other mechanisms would you add?

**Advanced**
- **A1.** Explain the blind `ORDER BY` probe and what an attacker learns from the output order.
- **A2.** Explain why `EXECUTE ... USING` does not stop the stacked statement in `stack3`.
- **A3.** Design where the encryption key lives for a `pan` column, who can read it, and what the database logs, with three leakage paths you close.

**Debugging challenges**
- **D1.** A search box fails only on the customer `D'Angelo`. Explain the cause and the fix, without escaping by hand.
- **D2.** A definer function worked for months, then returned results from the wrong table for one user. List two causes and how to prove each.
- **D3.** The audit table has no rows for a bulk delete done by a DBA. List three reasons.

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** User data is spliced into SQL text, so the server cannot tell it from your code.
**B2.** Values can be parameters; identifiers (tables, columns), keywords and operators cannot.
**B3.** Invoker runs with the caller's privileges; definer with the owner's (`current_user` is the owner inside; `session_user` is unchanged).

**P1.** `NULL` (text), an empty string, and SQL `NULL`.
**P2.** The caller's `norm`, with the **owner's** privileges (observed: `postgres/k_evil` in the loot table).
**P3.** The temp table: `pg_temp` is searched first for relations unless listed (observed 7 versus 3).
**P4.** None for the rolled-back update (the audit insert is part of the transaction).

**Q1.** `EXECUTE format('SELECT * FROM %I WHERE id = $1', p_table) USING p_id;` plus an allow-list of table names (and schema-qualify with `%I.%I`).
**Q2.** Add `SET search_path = pg_catalog, pg_temp` (plus needed schemas, `pg_temp` last), qualify objects, `REVOKE EXECUTE ... FROM PUBLIC`, grant to the exact roles.
**Q3.** `sslmode=verify-full` and a trusted root certificate (`sslrootcert`) available to the client; the certificate's name must match the host name used.

**I1.** Sketch: `IF p_sort NOT IN ('id','placed_at','total') THEN RAISE EXCEPTION ...; RETURN QUERY EXECUTE format('SELECT * FROM orders WHERE status = $1 ORDER BY %I', p_sort) USING p_status;` (Not run.)
**I2.** Sketch: `CREATE ROLE support_definer NOLOGIN; GRANT SELECT (id, name) ON customers TO support_definer; ALTER FUNCTION ... OWNER TO support_definer;` with `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`, qualified table names, `REVOKE EXECUTE ... FROM PUBLIC; GRANT EXECUTE ... TO support_staff;`. (Not run.)
**I3.** The trigger records only committed changes. Add server logging (`log_statement`, `log_connections`) and an audit extension such as `pgaudit` where available; also event triggers for DDL.

**A1.** The `CASE` expression asks a yes/no question about hidden data; the answer is encoded in whether the rows come out ascending or descending (1,2,3 versus 3,2,1). Repeating with different `LIKE` prefixes extracts the secret character by character.
**A2.** `USING` binds only `$1`; the multi-statement string itself was fixed SQL text in the function (`stack3`), and PL/pgSQL `EXECUTE` ran both statements (observed). The injection was in what you concatenated, not in the bound value.
**A3.** Key from a secrets manager to the app, encryption in the app (or pass the key as a bind parameter, never a literal); close: statement logging (`log_statement`), error-statement logging, and monitoring views; restrict log access; rotate the key.

**D1.** The query is built by concatenation, and the apostrophe ends the literal (`syntax error at or near`); use parameters (`$1`) or `format('%L')`.
**D2.** (a) A caller-controlled `search_path` or a temp object shadows an unqualified name (`proconfig` empty; reproduce with a temp table); (b) a new schema/function earlier in the path or a changed `search_path` role setting (`ALTER ROLE ... SET search_path`). Prove with `pg_proc.proconfig`, the caller's `SHOW search_path` and DDL history (an event-trigger log or the server log).
**D3.** The DBA used a superuser with `session_replication_role = replica` or disabled the trigger; the delete was `TRUNCATE` without a truncate trigger; the audit trigger was never attached to that table or partition.

</details>

## 14. Interview preparation

**Q1. "How do you prevent SQL injection in PostgreSQL?"** Parameters for values, `%I` plus allow-lists for identifiers, `%L` only when you must build literals; least-privilege roles as a second layer. *Evaluates:* the core defenses.
**Q2. "Why is a SECURITY DEFINER function dangerous?"** It runs with the owner's rights; unqualified names resolve through the caller's `search_path`; temp tables shadow relations; an injection inside it is an escalation. *Evaluates:* function security.
**Q3. "How do you write one safely?"** Least-privilege owner, `SET search_path` with `pg_temp` last, qualified names, revoke `PUBLIC` execute, no concatenated SQL. *Evaluates:* checklist.
**Q4. "What is the difference between `require` and `verify-full`?"** Encryption versus encryption plus identity (chain and host name). *Evaluates:* TLS.
**Q5. "Can I encrypt a column and be safe from the DBA?"** Only if the server never sees the key; otherwise it is in logs and memory. *Evaluates:* threat modeling.
**Q6. "What are the limits of a trigger audit trail?"** Committed changes only, `TRUNCATE`, bypass by owners and superusers, volume. *Evaluates:* auditing judgment.
**Q7. "How do you store passwords?"** Salted slow hash (`crypt` with `bf`, or hash in the application), never reversible encryption. *Evaluates:* basics.

## 15. Practical challenge

On a scratch schema build a **hardened support portal API** for a small `tickets` table (reuse the Lesson 48 design if you wish):

1. A `NOLOGIN` function-owner role with only `SELECT (id, subject, status)` and `UPDATE (status)` on `tickets`.
2. A definer function `list_tickets(p_status, p_sort)` with an allow-list for sort, a bound status, `SET search_path`, `REVOKE ... FROM PUBLIC` and a grant to one app role.
3. Demonstrate: a tautology and a stacked-statement payload fail; a `search_path` hijack fails; a temp table `tickets` does not change the result.
4. An audit trigger (row and `TRUNCATE`) writing `session_user`, old and new row, with the audit table unreadable by the app role; show the rolled-back and bypass gaps.
5. Enable `ssl` on a scratch cluster with a self-signed certificate, `hostssl` for the app role, and show `disable`, `require` and `verify-full` results.
6. Encrypt one column with `pgcrypto`, and show where the key appears in the log; then describe how the application would avoid it.
7. A short threat-model paragraph: what each control defends against and what it does not.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: concatenation, `USING`, `format('%L'/'%I')`, allow-list sorting, blind `CASE`, stacked statements, simple versus extended protocol, definer functions, `search_path` hijack and fix, `pg_temp` shadowing, injection inside a definer function, TLS enablement and `sslmode` results, `pgcrypto` hashing and column encryption, key exposure in the log, trigger audit (rollback, `TRUNCATE`, `session_replication_role`), event triggers, and server logging. **Not run:** the `tickets` portal as a whole, the combined role-and-function design, `pgaudit`, client certificates, `sql_drop` event triggers and any performance measurement. A good answer: the function owner has only the column grants it needs; the function sets `search_path = pg_catalog, pg_temp` and qualifies every name; the sort is an allow-list; the audit insert uses `session_user`; and the threat model states honestly that column encryption does not defend against someone who can read the logs or run as superuser. State the outputs **you** observed; expect them to differ from mine.

</details>

## 16. Key takeaways

- Injection is string splicing. `find_bad` returned all 3 rows for a tautology, broke on `o'neil`, and leaked the `pw` column through `UNION`.
- PL/pgSQL `EXECUTE` ran stacked statements both with concatenation and with `USING` on a multi-statement string; an extended-protocol statement refused multiple commands (`cannot insert multiple commands into a prepared statement`).
- Defenses: parameters for values; `%I` plus an allow-list for identifiers; `%L` when you must build a literal (`format('%L', NULL)` gave `NULL`, `format('%s', NULL)` gave an empty string).
- A blind `ORDER BY ... CASE` changed the row order (1,2,3 versus 3,2,1) depending on a hidden value.
- A definer function runs as the owner (`postgres/k_app` versus `k_app/k_app` for invoker). Default `EXECUTE` for `PUBLIC` remains until revoked.
- An unqualified call inside a definer function ran an attacker's function as `postgres` (3 loot rows); `SET search_path = pg_catalog, pg_temp` plus qualification stopped it.
- `pg_temp` shadowed a relation (7 versus 3) unless listed last. Injection through a definer function returned columns the caller could not read directly.
- TLS: `require` and `prefer` connected with TLSv1.3; the `hostnossl ... reject` rule blocked unencrypted connections; `verify-full` failed on a missing root certificate and on a host-name mismatch; Unix sockets had `ssl = f`.
- `crypt`/`gen_salt('bf')` salted and differed on each call; `pgp_sym_encrypt` output differed on each call and a wrong key raised `Wrong key or corrupt data`; `log_statement = 'all'` put the key in the log in plain text.
- Trigger audit: transactional (rolled back with the change), missed `TRUNCATE` until a statement trigger was added, bypassed with `session_replication_role = replica`; an event trigger captured `CREATE TABLE`, `ALTER TABLE` and `CREATE INDEX` but not `DROP TABLE`; server logging captured the denied attempt.

## 17. References

- `CREATE FUNCTION`, including "Writing `SECURITY DEFINER` Functions Safely": <https://www.postgresql.org/docs/current/sql-createfunction.html>
- PL/pgSQL dynamic commands (`EXECUTE`, `USING`, `format`): <https://www.postgresql.org/docs/current/plpgsql-statements.html#PLPGSQL-STATEMENTS-EXECUTING-DYN>; `format`, `quote_ident`, `quote_literal`, `quote_nullable`: <https://www.postgresql.org/docs/current/functions-string.html>
- Extended query protocol: <https://www.postgresql.org/docs/current/protocol-flow.html>
- Schemas and `search_path`: <https://www.postgresql.org/docs/current/ddl-schemas.html>
- Secure TCP/IP connections with TLS: <https://www.postgresql.org/docs/current/ssl-tcp.html>; libpq SSL support and `sslmode`: <https://www.postgresql.org/docs/current/libpq-ssl.html>; `pg_stat_ssl`: <https://www.postgresql.org/docs/current/monitoring-stats.html>; `sslinfo`: <https://www.postgresql.org/docs/current/sslinfo.html>
- `pgcrypto`: <https://www.postgresql.org/docs/current/pgcrypto.html>; encryption options: <https://www.postgresql.org/docs/current/encryption-options.html>
- Triggers and event triggers: <https://www.postgresql.org/docs/current/sql-createtrigger.html>, <https://www.postgresql.org/docs/current/event-triggers.html>; `session_replication_role`: <https://www.postgresql.org/docs/current/runtime-config-client.html>
- Error reporting and logging: <https://www.postgresql.org/docs/current/runtime-config-logging.html>; `pgaudit`: <https://github.com/pgaudit/pgaudit>
