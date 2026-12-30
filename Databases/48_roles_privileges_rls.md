---
layout: default
title: "Lesson 48 — Authentication, Roles, Privileges and Row-Level Security"
---

# Lesson 48 — Authentication, Roles, Privileges and Row-Level Security

**Module 17 — SQL Security** · Lesson 1 of 2 (Lesson 49 closes the module)
**Prerequisites:** [Lesson 42](42_locking_deadlocks.md) (what a lock is: privileges are a different layer), [Lesson 46](46_catalogs_extensions_json_fts.md) (catalogs, `search_path`), [Lesson 47](47_partitioning_advisory_notify_tuning.md) (settings contexts, `pg_settings`).
**Next:** Lesson 49 — SQL Injection, SECURITY DEFINER, search_path, TLS, Encryption and Auditing (see [roadmap](00_roadmap.md)).

**Scope:** the **layers of access control** in PostgreSQL and which one answers which question: **authentication** (`pg_hba.conf`, passwords, role attributes), **roles and membership** (inheritance, `SET ROLE`), **privileges** (`GRANT`/`REVOKE` on databases, schemas, tables, columns, sequences, functions; defaults; `PUBLIC`; grant option; predefined roles) and **row-level security** (policies, `USING` versus `WITH CHECK`, permissive versus restrictive, `FORCE`, bypass, views, foreign keys). Injection, `SECURITY DEFINER`, TLS, encryption and auditing are Lesson 49.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** on a throwaway cluster, in a scratch schema `k` and with roles named `k_*`, all dropped afterwards. Meridian's tables were only read (one `SELECT count(*)` on `orders`) plus one `INSERT` into `departments` that was **denied**, so **none were modified** (I did not re-check the `departments` identity value after the denied insert). The lab cluster uses `trust` authentication by default. For the authentication tests I **temporarily replaced `pg_hba.conf`**, reloaded, ran the tests, then restored the original file and reloaded again (I confirmed 6 rules, all `trust`). Statements I only quote from the documentation are labeled **documented, not run**. Behaviors that changed between versions are labeled by version, but I only ran 16.

---

## 0. Retrieval warm-up

1. In Lesson 42, what is the difference between a table lock and a row lock, and does either have anything to do with who may read a table?
2. In Lesson 46, what does `search_path` decide, and why was it a hazard for extensions?
3. In Lesson 47, what does the `postmaster` context mean for a setting?
4. Predict: you `GRANT SELECT ON t TO app` and later create table `t2`. Can `app` read `t2`? (Answer in 3.4.)

## 1. Four questions, four layers

Access control is not one switch. Each layer answers a different question, and a "no" at any layer stops the request.

| Layer | Question | Where it lives |
|---|---|---|
| Authentication | Who are you, and may you connect from here? | `pg_hba.conf`, password, role attributes (`LOGIN`, `VALID UNTIL`, `CONNECTION LIMIT`) |
| Role identity | Which role is acting right now, and what does it inherit? | `pg_roles`, `pg_auth_members`, `current_user`, `SET ROLE` |
| Privileges | May this role do this *kind* of thing to this *object* (or column)? | ACLs (`relacl`, `nspacl`, `proacl`, …) |
| Row-level security | Which *rows* may it see or write? | policies, `relrowsecurity` |

A superuser skips the last two entirely; a table owner skips row-level security unless it is forced (section 5).

## 2. Authentication and role attributes

### 2.1 What `pg_hba.conf` does

**[PG]** Each incoming connection is matched, top to bottom, against `pg_hba.conf` lines (connection type, database, user, address, method). The **first matching line decides**; if its method fails, there is no fall-through to later lines. You can read the parsed file from SQL:

```sql
SELECT line_number, type, user_name, address, auth_method, error
FROM pg_hba_file_rules ORDER BY line_number;
```

I replaced the lab's all-`trust` file with five lines:

```
local   all  postgres                         trust
host    all  k_login     127.0.0.1/32         scram-sha-256
host    all  k_reader    127.0.0.1/32         reject
host    all  k_group     127.0.0.1/32         scram-sha-256
host    all  postgres    127.0.0.1/32         trust
```

After `SELECT pg_reload_conf()`, `pg_hba_file_rules` showed those five lines with an empty `error` column (it is also the tool to check a file **before** you rely on it). Then, over TCP:

| Attempt | Observed result |
|---|---|
| `k_login`, correct password | connected (`current_user` = `k_login`) |
| `k_login`, wrong password | `FATAL: password authentication failed for user "k_login"` |
| `k_reader` (rule `reject`) | `FATAL: pg_hba.conf rejects connection for host "127.0.0.1", user "k_reader", database "meridian", no encryption` |
| `k_writer` (no matching line) | `FATAL: no pg_hba.conf entry for host "127.0.0.1", user "k_writer", ...` |
| `nobody_here` (role does not exist; no matching line) | the same "no pg_hba.conf entry" message |
| `k_group` (`NOLOGIN`, **no password**) | `password authentication failed`; the **server log** (not the client message) said `User "k_group" has no password assigned.` |
| `k_group` (`NOLOGIN`, password set) | `FATAL: role "k_group" is not permitted to log in` |
| `k_login` with `VALID UNTIL '2020-01-01'` and the right password | `password authentication failed` |
| `k_login` with `CONNECTION LIMIT 1` while one session was open | `FATAL: too many connections for role "k_login"` |

Two lessons from the table. The **client-side messages are deliberately uniform** (a wrong password and a missing password look the same), so the real reason is in the server log, which is where you debug. And the "no entry" message was identical for a real role without a line and for a role that does not exist, so the message does not leak which roles exist.

### 2.2 Password storage

```sql
SHOW password_encryption;   -- scram-sha-256
SELECT left(rolpassword, 14) FROM pg_authid WHERE rolname = 'k_login';   -- SCRAM-SHA-256$
```

**[PG 14+]** the default is SCRAM. Setting `password_encryption = 'md5'` in a session before `CREATE ROLE ... PASSWORD` stored a value starting `md5` on 16.15, so older formats still work on this version; whether you should allow them is an operational decision (documented guidance is to prefer SCRAM; check the release notes of the version you run). **[PG 18+]** it still works but warns: `MD5 password support is deprecated and will be removed in a future release of PostgreSQL`. `pg_authid` holds the hash and is **not readable by ordinary roles** (`permission denied for table pg_authid`); the `pg_roles` view shows `********` in `rolpassword`.

### 2.3 Role attributes

```sql
CREATE ROLE k_login LOGIN PASSWORD 'secret1';
CREATE ROLE k_group NOLOGIN;
SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolconnlimit
FROM pg_roles WHERE rolname IN ('k_login','k_group');
```

Both rows showed `rolinherit = t`, `rolsuper = f`, `rolcreatedb = f`, `rolcreaterole = f`, `rolbypassrls = f`, `rolconnlimit = -1`; only `rolcanlogin` differed (`t` for `k_login`, `f` for `k_group`). **A "user" and a "group" are both roles**; the only difference is convention and the `LOGIN` attribute. **[Standard]** SQL has roles too; most attributes here are **[PG]**.

## 3. Roles, membership and privileges

### 3.1 Membership and inheritance

```sql
GRANT k_group TO k_reader;                 -- k_reader: LOGIN, default INHERIT
GRANT k_group TO k_noinh;                  -- k_noinh : LOGIN NOINHERIT
SELECT roleid::regrole, member::regrole, inherit_option, set_option, admin_option
FROM pg_auth_members WHERE roleid = 'k_group'::regrole;
```

| member | inherit_option | set_option | admin_option |
|---|---|---|---|
| k_reader | t | t | f |
| k_noinh | f | t | f |

(**[PG 16+]** `pg_auth_members` has `inherit_option` and `set_option`; the inheritance flag is per grant. The role attribute `NOINHERIT` set the default for the grant.)

With `k_group` holding `USAGE` on schema `k` and `SELECT` on `k.t`:

```
SET ROLE k_reader;  SELECT count(*) FROM k.t;   -- 2
SET ROLE k_noinh;   SELECT count(*) FROM k.t;   -- ERROR: permission denied for schema k
SET ROLE k_noinh;   SET ROLE k_group; SELECT count(*) FROM k.t;   -- 2
```

`pg_has_role('k_noinh','k_group','MEMBER')` was true and `'USAGE'` was false: a member that does not inherit has the **right to switch** into the role but does **not** automatically hold its privileges. `has_table_privilege('k_noinh','k.t','SELECT')` was false for the same reason. Note that this is not a "membership" versus "no membership" difference; it is "acts as the group" versus "may become the group".

`current_user` is the role whose privileges are checked now; `session_user` is the role that logged in. After `SET ROLE k_reader` from a `postgres` session the pair was (`k_reader`, `postgres`). **Anyone who can `SET ROLE` can become that role for privilege checks**, which is why role membership is itself a privilege to be granted carefully.

### 3.2 `CREATEROLE` is narrower in 16

**[PG 16+]** a role with `CREATEROLE` that is not a superuser, run as `k_admin`:

| Statement | Result |
|---|---|
| `CREATE ROLE k_created` | worked; `pg_auth_members` showed `k_admin` as a member of `k_created` with `admin_option = t` (the creator gets `ADMIN` on the new role) |
| `CREATE ROLE k_super SUPERUSER` | `permission denied to create role`, only superusers may create superusers |
| `ALTER ROLE k_login CREATEDB` | `permission denied to alter role`, needs `ADMIN` on `k_login` |
| `GRANT k_group TO k_created` | `permission denied to grant role "k_group"`, needs `ADMIN` option on `k_group` |

In earlier versions `CREATEROLE` was much broader (documented in the release notes; not run here). Treat it as a powerful privilege anyway.

### 3.3 Table, column and sequence privileges

```sql
GRANT SELECT (id), UPDATE (secret) ON k.t TO k_writer;   -- column-level
```

As `k_writer` on `k.t(id, secret)`:

| Statement | Result |
|---|---|
| `SELECT id FROM k.t` | works |
| `SELECT secret FROM k.t` | `permission denied for table t` |
| `SELECT * FROM k.t` | `permission denied for table t` |
| `UPDATE k.t SET secret='x' WHERE id = 1` | works (`id` is selectable) |
| `UPDATE k.t SET secret='y'` (no `WHERE`) | works |
| `UPDATE ... RETURNING id` | works |
| `UPDATE k.t SET secret='q' WHERE secret='a'` | `permission denied`: **reading** `secret` in the `WHERE` needs `SELECT` on it |

The catalogs show it: `pg_attribute.attacl` held `{k_writer=r/postgres}` on `id` and `{k_writer=w/postgres}` on `secret`, and `\dp k.t` printed the column privileges. Two traps appear: `SELECT *` is **an error**, not a shorter column list; and a write privilege does not imply the right to *filter* on that column.

Sequences are separate objects:

```sql
CREATE TABLE k.s  (id int GENERATED ALWAYS AS IDENTITY, v text);   -- identity
CREATE TABLE k.s2 (id serial, v text);                              -- serial
GRANT INSERT ON k.s, k.s2 TO k_writer;
```

As `k_writer`, `INSERT INTO k.s` **worked** and `INSERT INTO k.s2` failed with `permission denied for sequence s2_id_seq`. After `GRANT USAGE ON SEQUENCE k.s2_id_seq TO k_writer` it worked. (The identity column needed no sequence grant in this test; for `serial` you must grant the sequence.)

### 3.4 Default privileges are about the future

```sql
ALTER DEFAULT PRIVILEGES FOR ROLE k_owner IN SCHEMA k GRANT SELECT ON TABLES TO k_group;
```

`k_owner` created `k.before_default` (before the command) and `k.after_default` (after). Result: `relacl` was empty for `before_default` and `{k_group=r/k_owner, k_owner=arwdDxt/k_owner}` for `after_default`; `has_table_privilege('k_reader', ...)` was false and true respectively. So the answer to warm-up 4 is: **no**, unless a default privilege covers it, and a default privilege applies only to objects created **by the named role** after the command. `pg_default_acl` records it, and it does **not** touch existing tables.

### 3.5 `PUBLIC`, functions and databases

`PUBLIC` is a pseudo-role meaning "everyone", present and future.

- **Schema `public` on 16.** `nspacl` was `{pg_database_owner=UC/pg_database_owner, =U/pg_database_owner}`: everybody has `USAGE`, only the database owner has `CREATE`. As `k_reader`, `CREATE TABLE public.k_try` failed with `permission denied for schema public`. (The change that removed `CREATE` from `PUBLIC` is documented for **PG 15**; I only ran 16. Databases created by older versions and then upgraded can still carry the older grant; check `nspacl` rather than assume.)
- **Functions are executable by `PUBLIC` by default.** A new `k.f()` had `proacl` empty (meaning defaults), and `k_writer` could call it. After `REVOKE EXECUTE ON FUNCTION k.f() FROM PUBLIC`, `proacl` became `{postgres=X/postgres}` and `k_writer` got `permission denied for function f`.
- **Databases.** `pg_database.datacl` for `meridian` was empty (defaults). The documented default is that `PUBLIC` may `CONNECT` and create temporary tables; I **did not test** connection denial after a `REVOKE`.

### 3.6 Grant option, grantors and `CASCADE`

```sql
GRANT SELECT ON k.t TO k_reader WITH GRANT OPTION;
SET ROLE k_reader; GRANT SELECT ON k.t TO k_writer;   -- allowed
```

`aclexplode` showed `k_writer` with grantor `k_reader`. `REVOKE SELECT ON k.t FROM k_reader` failed with `dependent privileges exist` and a hint to use `CASCADE`; with `CASCADE` both rows disappeared and only `k_group` remained. **Privileges have provenance.** A revoke by the wrong grantor is not the same as a revoke by the right one, which is the usual reason "I revoked it but they still have it".

### 3.7 Owners, superusers and the predefined roles

- Owners can revoke their own rights: after `REVOKE ALL ON k.mine FROM k_owner`, `k_owner` got `permission denied` on its own table, and could `GRANT SELECT ... TO k_owner` to repair it. Owners always keep the right to change the ACL, even when the ACL says they can do nothing else. (For `postgres` as owner, `relacl` became `{}` after `REVOKE ALL`; a superuser ignores the ACL anyway.)
- **[PG 14+ for the data roles]** The lab had 14 predefined `pg_*` roles, including `pg_read_all_data`, `pg_write_all_data`, `pg_monitor`, `pg_read_all_settings`, `pg_read_server_files`, `pg_write_server_files`, `pg_execute_server_program`, `pg_signal_backend` and `pg_checkpoint`. After `GRANT pg_read_all_data TO k_reader`, `k_reader` counted `public.orders` (200,000 rows) but `INSERT INTO public.departments` was `permission denied`. Some of these are as dangerous as superuser (`pg_execute_server_program`, `pg_write_server_files`); grant them like keys.

## 4. Row-level security

### 4.1 The mechanism

**[PG 9.5+]** Enable RLS on a table, then define policies. Policies are `USING` (which existing rows are visible, and which rows `UPDATE`/`DELETE` can touch) and `WITH CHECK` (which new or changed rows may be written). The setup:

```sql
CREATE TABLE k.docs (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                     owner_name text NOT NULL DEFAULT current_user, body text);
-- rows: a1, a2 owned by k_rls_a; b1 owned by k_rls_b
GRANT SELECT, INSERT, UPDATE, DELETE ON k.docs TO k_rls_a, k_rls_b;
```

| Step | Observed |
|---|---|
| RLS off, `k_rls_a` counts rows | 3 |
| `ALTER TABLE k.docs ENABLE ROW LEVEL SECURITY` (no policy), `k_rls_a` counts | **0** (default deny) |
| same, as `postgres` (superuser, and owner) | 3 |
| `CREATE POLICY own_rows ON k.docs USING (owner_name = current_user)` | `k_rls_a` saw ids 1, 2; `k_rls_b` saw id 3 |

With a policy that has only `USING`, that expression also serves as the `WITH CHECK`. As `k_rls_b`:

```
INSERT ... ('k_rls_a','forged');                -- ERROR: new row violates row-level security policy
INSERT INTO k.docs(body) VALUES ('b2');          -- OK (owner_name defaults to k_rls_b)
UPDATE k.docs SET owner_name='k_rls_a' WHERE body='b1';   -- ERROR: new row violates ...
UPDATE ... WHERE id = 1 RETURNING id;            -- 0 rows: a's row is invisible
DELETE ... WHERE id = 1 RETURNING id;            -- 0 rows
```

Notice the **two failure shapes**. A row you may not see is **silently filtered** (zero rows, no error). A row you may see but may not *write in that form* is an **error**. Also, the forged insert consumed an identity value (the next visible id was 5, not 4): failed statements still advance sequences (Lessons 28 and 38).

`EXPLAIN` shows the policy as an ordinary filter:

```
Index Scan using docs_pkey on docs
  Index Cond: (id = 1)
  Filter: (owner_name = CURRENT_USER)
```

`pg_policies` lists policies and `pg_class.relrowsecurity` / `relforcerowsecurity` show the flags.

### 4.2 Owners and bypass

- **The table owner is exempt** unless the table is forced. After `ALTER TABLE ... OWNER TO k_rls_a`, the owner counted **4** rows (all of them); after `ALTER TABLE ... FORCE ROW LEVEL SECURITY` the same owner counted **2**. A superuser counted 4 even after `FORCE`.
- A role with `BYPASSRLS` also saw all 4 rows; the attribute is just another way to be exempt (I reset it with `NOBYPASSRLS`).

An application that connects **as the table owner** (common when the migration role is the runtime role) gets no RLS at all unless you use `FORCE`. Separate the owner from the runtime role.

**A surprise on ownership changes.** After the round trip `OWNER TO k_rls_a` and back to `postgres`, `relacl` was `{postgres=arwdDxt/postgres, k_rls_b=arwd/postgres}`: the `k_rls_a` entry was **gone**, and `k_rls_a` then failed with `permission denied for table docs` until I re-granted. I observed the result, not the rule behind it; the documented behavior is that ownership changes adjust the ACL entries that mention the old and new owner. Re-check privileges after any `OWNER TO`.

### 4.3 Per-command, permissive and restrictive policies

I replaced `own_rows` with four policies: `FOR SELECT USING (true)`, `FOR INSERT WITH CHECK (owner_name = current_user)`, `FOR UPDATE USING (...) WITH CHECK (...)`, `FOR DELETE USING (...)`. As `k_rls_b`: counted all 4 rows; the forged insert errored; `UPDATE ... WHERE owner_name='k_rls_a'` updated **0** rows (the `UPDATE` policy's `USING` hides them); `DELETE` of a's rows deleted **0**.

- **Permissive** policies (the default) are combined with **OR**: a row passes if any policy lets it through.
- **Restrictive** policies (`AS RESTRICTIVE`) are combined with **AND** with the permissive result. With a restrictive `SELECT` policy `body NOT LIKE 'secret%'`, `k_rls_b` saw ids 1, 2, 3, 5 and **not** the `secret-b` row (id 7).
- **Only restrictive policies grant nothing**: after dropping the permissive `SELECT` policy, `k_rls_b` counted **0**. Restrictive policies can only narrow.

I also confirmed that when `SELECT` is limited to own rows, an unfiltered `UPDATE ... SET body='x'` affected only the 3 rows visible to `k_rls_b`.

### 4.4 A "current user" from a setting: the trap

Application code often has one database role for all users and passes the end user through a setting. A policy using it:

```sql
CREATE POLICY tenant ON k.docs
  USING (owner_name = current_setting('app.user', true))
  WITH CHECK (owner_name = current_setting('app.user', true));
```

As the single application role `k_rls_a`: with the setting unset the count was **0** (`current_setting(..., true)` returns NULL when unset, and `owner_name = NULL` is not true, so deny, which is the right default); after `set_config('app.user','k_rls_a',false)` it was **2**; after `set_config('app.user','k_rls_b',false)` it was **3**. **The role itself changed its own identity.** A setting the client can set is **a claim, not a credential**. It is only safe if the SQL the client can run cannot call `SET`/`set_config` (for example, the app is fully trusted and builds all SQL, which is also what Lesson 49's injection section is about). With `set_config('app.user', ..., true)` (transaction-local), the value was visible inside the transaction (count 2) and gone after `COMMIT` (count 0), the correct pattern for a pooler (Lesson 50). The `user` word is reserved, so `app.user` as `SET app.user = ...` is a syntax error (use `set_config` or another name); that cost me one failed run.

### 4.5 Where RLS does *not* protect you

- **Views run with their owner's rights.** `k.v_docs` was owned by `postgres` (a superuser): `k_rls_a` counted **5** rows through it (everything). After `ALTER VIEW k.v_docs SET (security_invoker = true)` **[PG 15+]**, the same query counted **2**. If the view's owner were a normal role subject to RLS, the policy would apply as the owner; check who owns your views.
- **Foreign key checks ignore RLS.** `k_rls_b` could not see doc 1 (`count(*)` = 0), yet `INSERT INTO k.notes VALUES (1, 1)` referencing it **succeeded**, and inserting a reference to a non-existent id failed with `Key (doc_id)=(999999) is not present in table "docs"`. Success versus failure tells a user whether an id exists: **a covert channel**. The same applies to unique-constraint errors. If existence is secret, do not expose raw constraint errors.
- **Superusers, owners (unless forced) and `BYPASSRLS` roles** are exempt (4.2). `pg_dump` also needs care: the documented default is that it sets `row_security` off and fails if RLS would hide rows, rather than silently dumping a subset (documented; I did not run `pg_dump`).
- **Leaky functions.** Documented, not run: a user-defined function in a `WHERE` can be evaluated before the policy filter and reveal values through errors or notices unless it is marked `LEAKPROOF`. Do not mark your own functions `LEAKPROOF` (it needs superuser for that reason).

## 5. Meridian applications

- **Roles by job, not by person:** `meridian_reader` (reporting), `meridian_app` (inserts and updates on `orders`, `order_items`), `meridian_owner` (migrations; owns the tables). People are members; `NOLOGIN` group roles hold the grants.
- **Least privilege on `customers`:** grant `SELECT (id, name)`-style column lists to support tools and keep contact columns for a smaller role. Remember `SELECT *` becomes an error for them.
- **Tenant isolation:** if Meridian became multi-tenant, `orders` would get a `tenant_id` and a policy keyed on a transaction-local setting set by the application layer; the owner role would never be the runtime role.
- **Default privileges:** set `ALTER DEFAULT PRIVILEGES FOR ROLE meridian_owner` so a new table does not silently stay unreadable (or, worse, wide open).

(These are **designs for discussion**; I did not create these roles in the Meridian database.)

## 6. Hands-on

**6.1** Create a `NOLOGIN` group role and a `LOGIN` member; show `pg_auth_members` and test access with `INHERIT` and `NOINHERIT`.
**6.2** Grant column-level `SELECT` and `UPDATE`; try `SELECT *`, an unfiltered update and a `WHERE` on the unreadable column.
**6.3** Compare `serial` and `GENERATED ... AS IDENTITY` when granting only `INSERT`.
**6.4** Use `ALTER DEFAULT PRIVILEGES` and compare tables created before and after.
**6.5** Revoke `EXECUTE` on a function from `PUBLIC` and call it as another role.
**6.6** Grant with `WITH GRANT OPTION`, re-grant as the grantee, then revoke without and with `CASCADE`.
**6.7** Enable RLS with no policy; then add a `USING` policy; then split into per-command policies.
**6.8** Make the table owner a normal role; compare counts before and after `FORCE ROW LEVEL SECURITY`.
**6.9** Add a restrictive policy; then drop all permissive policies.
**6.10** Put a view over an RLS table with and without `security_invoker`.
**6.11** Show that a foreign key insert succeeds against a row you cannot see.
**6.12** Temporarily replace `pg_hba.conf` with `scram-sha-256`, `reject` and `trust` lines; check with `pg_hba_file_rules`; try right and wrong passwords; **restore the original file**.

## 7. Incorrect examples

```sql
-- 1. Granting on tables but not on the schema
GRANT SELECT ON k.t TO app;                 -- app still cannot read: no USAGE on schema k
```

```sql
-- 2. Believing default privileges are retroactive
ALTER DEFAULT PRIVILEGES ... GRANT SELECT ON TABLES TO reader;   -- existing tables unchanged
```

```sql
-- 3. SELECT * for a role with column privileges
SELECT * FROM k.t;                          -- error, not a narrower result
```

```sql
-- 4. Using the owner role for the application
-- RLS is skipped for the owner unless the table is FORCEd.
```

```sql
-- 5. A client-settable value as identity
SELECT set_config('app.user','someone_else',false);   -- changes the policy outcome
```

```sql
-- 6. A view over an RLS table owned by a superuser
-- shows everything to everyone who can SELECT the view (unless security_invoker).
```

```sql
-- 7. WITH CHECK forgotten
CREATE POLICY p ON docs FOR UPDATE USING (owner_name = current_user);
-- A role could change a visible row to look like someone else's? Check the behavior
-- of your version: here a USING-only policy was also applied to the new row.
```
Example 7 is the one to **verify rather than assume**: in my test a policy with only `USING` did reject the changed row, but write an explicit `WITH CHECK` so the intent is on the page.

## 8. Common misconceptions

- "A group role is a different kind of object": both are roles; `LOGIN` is the difference.
- "Being a member means having the privileges": only with `INHERIT` (or after `SET ROLE`). Observed.
- "`GRANT SELECT ON TABLE` is enough": the schema needs `USAGE`, sequences need their own grants, and functions are `PUBLIC` by default.
- "RLS hides rows with an error": reads are silently filtered; only writes that violate `WITH CHECK` error.
- "RLS protects me from the table owner": not unless `FORCE ROW LEVEL SECURITY`; superusers and `BYPASSRLS` are never subject to it.
- "A view hides what the policy hides": it uses the view owner's rights unless `security_invoker`.
- "Revoking from a user removes access they got through a group": it does not; check `pg_auth_members`.

## 9. Performance and security implications

- Policy expressions become filters on every query on that table (the `EXPLAIN` showed it). Keep them simple and index the columns they test; I did not measure the cost, so I make no performance claim.
- A function in a policy runs for many rows; make it cheap and `STABLE` (Lesson 29, if you wrote one).
- **Default-deny is the safe direction**: no policy means no rows, an unset tenant setting returned no rows. Design failures to land there.
- Keep `PUBLIC` privileges explicit: revoke `EXECUTE` on functions you do not want everyone to call; check `nspacl` on upgraded databases.
- Grant the **smallest** predefined role that does the job; some can read or write server files or run programs.
- Authentication errors seen by the client are vague by design; read the server log, and keep the log itself protected.
- `pg_hba.conf` is first-match: put `reject` lines **above** broader lines, and check the file with `pg_hba_file_rules` before reloading in production.

## 10. Connections

- Lesson 27 (views) · Lesson 23 (keys, foreign keys) · Lesson 28 and 38 (sequences, transactions) · Lesson 42 (locks versus privileges) · Lesson 46 (catalogs, `search_path`, extensions) · Lesson 47 (settings contexts, `pg_settings`) · Lesson 49 (injection, `SECURITY DEFINER`, TLS, auditing) · Lesson 50 (pooling and `SET LOCAL`) · Lesson 52 (migrations and ownership).

## 11. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Name the four layers in section 1 and one object each consults.
- **B2.** What does `NOLOGIN` do, and what is the practical difference between a "user" and a "group"?
- **B3.** Why does `GRANT SELECT ON k.t TO app` sometimes still give "permission denied for schema k"?

**Predict the output**
- **P1.** `SELECT * FROM t` for a role that has `SELECT (a)` but not `SELECT (b)` on `t(a, b)`.
- **P2.** RLS enabled on `docs`, no policies. A non-owner counts rows. And the owner?
- **P3.** Policy `USING (owner_name = current_user)` only. A user runs `UPDATE docs SET owner_name = 'someone_else'` on their own row. What happens?
- **P4.** Role `x` is a member of `g` with `NOINHERIT`; `g` can read `t`. Can `x` read `t`? After `SET ROLE g`?

**Query correction**
- **Q1.** A new table cannot be read by `meridian_reader` although a `GRANT SELECT ON ALL TABLES IN SCHEMA public` ran last month. Fix permanently.
- **Q2.** `INSERT INTO items(name) VALUES ('x')` fails with `permission denied for sequence items_id_seq` for the app role. Fix.
- **Q3.** An app role set `app.tenant` itself and read other tenants. Change the design so the identity is not a client-settable claim, or state the condition under which it is acceptable.

**Intermediate**
- **I1.** Design roles for Meridian: an owner, an app role, a reporting role, an analyst who may read all but contact columns. Write the `GRANT` statements and the defaults.
- **I2.** Write RLS policies so each employee sees only their own `assignments`, and a manager role sees everything. Which policies are permissive or restrictive and why?
- **I3.** Explain why a view over an RLS table can leak, and give two ways to prevent it.

**Advanced**
- **A1.** Explain, with the evidence from 4.5, how a user who can see no rows of `docs` can still learn that an id exists. Name one mitigation.
- **A2.** A table owner role is used by the app. List three ways to restore RLS enforcement and the trade-off of each.
- **A3.** Predict what `REVOKE ... FROM alice` does when `alice` also has the privilege through a group, and how you would audit it with `pg_auth_members` and `aclexplode`.

**Debugging challenges**
- **D1.** `FATAL: password authentication failed for user "app"` is the only client message and the password is correct. List what you check, in what order, and where.
- **D2.** After `ALTER TABLE ... OWNER TO new_owner` the app starts failing with `permission denied`. What do you inspect and what do you re-grant?
- **D3.** An RLS policy "works" in psql as `postgres` and does nothing for the app. List three reasons.

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** Authentication (`pg_hba.conf`, role attributes); role identity (`pg_auth_members`); privileges (ACLs); row-level security (policies).
**B2.** `NOLOGIN` forbids connecting with that role (observed: `role "k_group" is not permitted to log in`). Both are roles; convention and `LOGIN` differ.
**B3.** The role also needs `USAGE` on the schema (observed with `k_noinh`).

**P1.** An error (`permission denied for table t`), not a one-column result (observed).
**P2.** The non-owner counts **0**; the owner (and a superuser) counts all rows, unless `FORCE ROW LEVEL SECURITY` (then the owner counts per the policies; a superuser still sees all).
**P3.** Error: `new row violates row-level security policy`. (My test did exactly this with `UPDATE ... SET owner_name='k_rls_a'`.)
**P4.** No (privileges are not inherited). Yes after `SET ROLE g` (observed).

**Q1.** `ALTER DEFAULT PRIVILEGES FOR ROLE <the role that creates tables> IN SCHEMA public GRANT SELECT ON TABLES TO meridian_reader;` and one `GRANT SELECT ON ALL TABLES` for the existing ones.
**Q2.** `GRANT USAGE ON SEQUENCE items_id_seq TO app;` or use an identity column (in my test identity needed no sequence grant).
**Q3.** Do not let the client run `SET`; use a transaction-local `set_config` done by trusted code, or separate roles per tenant, or accept the claim only in a fully trusted middle tier that builds all SQL. State the condition.

**I1.** Sketch: `meridian_owner` owns the tables; `GRANT USAGE ON SCHEMA public` to the others; `meridian_app`: `SELECT, INSERT, UPDATE` on `orders`/`order_items` (+ sequences if `serial`); `meridian_reader`: `SELECT`; analyst: column-level `SELECT` on `customers` without contact columns; `ALTER DEFAULT PRIVILEGES FOR ROLE meridian_owner ...` for future tables. (Not run.)
**I2.** One permissive `SELECT` policy `USING (employee_name = current_user)` (or key-based), one permissive policy for the manager role (`TO manager_role USING (true)`); permissive policies OR together. Use a restrictive policy only to *narrow* everyone (for example hide archived rows).
**I3.** A view runs with its owner's rights: a superuser or owner-of-table view shows everything (observed: 5 versus 2). Use `security_invoker = true` (PG 15+), or own the view with a role that is subject to RLS, or revoke direct access and use `SECURITY DEFINER` functions with care (Lesson 49).

**A1.** The FK insert succeeded for a hidden id and failed for a non-existent one (4.5); the error message even echoed the key. Mitigate by not exposing raw constraint errors, using surrogate unguessable ids, or not putting a hidden table behind a user-writable FK.
**A2.** (a) `FORCE ROW LEVEL SECURITY` (the owner is then subject to policies, but a superuser still bypasses); (b) a separate non-owner runtime role (cleanest; needs privilege management); (c) have the app connect as a role subject to RLS and perform migrations with a different owner role. Trade-offs: (a) leaves the owner able to alter policies, (b) and (c) need role/default-privilege discipline.
**A3.** It removes only the direct grant; the group's grant remains. Audit with `pg_auth_members` (membership), `aclexplode(relacl)` (grants and grantors), and `has_table_privilege('alice', ...)` for the effective result.

**D1.** Server log first (the detail line says no password assigned, expired, wrong method or which `pg_hba.conf` line matched); then `pg_hba_file_rules` for the matching line and method; then `rolcanlogin`, `rolvaliduntil`, `rolconnlimit`; then whether the stored hash type matches the method (`SCRAM-SHA-256$` versus `md5`).
**D2.** `\dp` / `aclexplode(relacl)` on the table, sequences and the schema; the owner change altered ACL entries (observed: an entry vanished); re-grant, and review `pg_default_acl`.
**D3.** (1) `postgres` is a superuser and bypasses; (2) the app connects as the table owner and the table is not forced; (3) the app role has `BYPASSRLS`; also possible: RLS is not enabled (`relrowsecurity` false), or the app reads through a view owned by a superuser.

</details>

## 12. Interview preparation

**Q1. "What is the difference between a user and a group in PostgreSQL?"** Nothing structural: both are roles; `LOGIN` and convention. *Evaluates:* the role model.
**Q2. "Why can a member of a role still be denied?"** `NOINHERIT` (or per-grant `inherit_option`); the member can `SET ROLE` but does not hold the privileges. Observed. *Evaluates:* inheritance.
**Q3. "Which privileges does a plain `GRANT SELECT` on a table not cover?"** Schema `USAGE`, sequences, functions (`PUBLIC` by default), future tables. *Evaluates:* completeness of grants.
**Q4. "How do you give an app access to only some columns?"** Column-level grants; `SELECT *` then errors. *Evaluates:* least privilege.
**Q5. "How does RLS decide?"** Permissive policies OR together, restrictive AND; `USING` filters reads/targets, `WITH CHECK` validates writes; no policy means default deny; owners and superusers exempt unless forced. *Evaluates:* RLS semantics.
**Q6. "What are the limits of RLS?"** Views, FK checks, owners and bypass roles, leaky functions. *Evaluates:* security judgment.
**Q7. "How do you debug a failed login?"** Server log, `pg_hba_file_rules`, role attributes. *Evaluates:* operations.
**Q8. "How would you pass an application user into RLS safely?"** A transaction-local setting set by trusted code, or per-user roles; never a value the client can set. *Evaluates:* design under pooling.

## 13. Practical challenge

On a scratch schema build a **support-tickets service with least privilege and tenant isolation**:

1. Roles: `tk_owner` (owns tables), `tk_app` (runtime, `LOGIN`), `tk_report` (read-only), `tk_admin_group` (`NOLOGIN`) with one member.
2. Tables `tickets(id, tenant text, subject, body, status)` and `ticket_notes(id, ticket_id, note)`; the app may insert and update tickets but not delete; reporting may read `id, tenant, status` only.
3. Default privileges so future tables are readable by `tk_report` as designed.
4. RLS on `tickets`: tenant isolation from a **transaction-local** setting, unset means no rows; forced for the owner.
5. A restrictive policy hiding tickets with `status = 'legal_hold'` from the app role.
6. Prove with tests: wrong-tenant insert fails, cross-tenant select returns zero rows, `SELECT *` fails for `tk_report`, an FK note on a hidden ticket succeeds (and say whether that is acceptable here), and a view over `tickets` with and without `security_invoker`.
7. A short note on how you would add authentication rules (`pg_hba.conf`) for these roles.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: role attributes and membership, inheritance, column privileges, sequence grants, default privileges, grant option and `CASCADE`, `PUBLIC` function execute, `NOLOGIN`, expiry, connection limits, `pg_hba.conf` rules and results, RLS with `USING`/`WITH CHECK`, per-command, restrictive, `FORCE`, `BYPASSRLS`, a setting-based policy, views and FK checks. **Not run:** the `tickets` schema, the combined policy set (including the restrictive `legal_hold` policy), the ordering of default privileges with the real owner, the tests listed in step 6, and any `pg_dump` behavior. A good answer: grants the schema `USAGE` as well as the table rights; uses `current_setting('app.tenant', true)` so unset yields no rows; sets it with `set_config(..., true)` inside each transaction; `FORCE ROW LEVEL SECURITY`; makes the view `security_invoker`; notes the FK covert channel; and writes first-match `pg_hba.conf` lines with `reject` placed above broader ones. State the numbers **you** observed; expect them to differ from mine.

</details>

## 14. Key takeaways

- Four layers: authentication, role identity, privileges, rows. A "no" at any layer stops the request; superusers skip privileges and RLS.
- `pg_hba.conf` is first-match; client messages are vague by design, the **server log** has the reason (no password assigned, which line matched). `NOLOGIN`, `VALID UNTIL` and `CONNECTION LIMIT` each produced their own failure.
- Users and groups are both roles. A `NOINHERIT` member got `permission denied for schema k` and could read only after `SET ROLE k_group` (2 rows).
- Column privileges: `SELECT id` worked, `SELECT secret` and `SELECT *` failed, and a `WHERE` on an unreadable column failed even for an update.
- `serial` needed an explicit sequence grant; identity did not (in this test).
- Default privileges affect only future objects created by the named role (`before_default`: no, `after_default`: yes).
- `PUBLIC` has `EXECUTE` on new functions until you revoke it; on 16 the `public` schema gives everyone `USAGE` but not `CREATE`.
- Privileges have grantors: `REVOKE` without `CASCADE` failed with `dependent privileges exist`.
- RLS: no policy means 0 rows for non-owners; reads are silently filtered (0 rows), bad writes error; permissive policies OR, restrictive AND, only restrictive means 0 rows.
- Owners are exempt until `FORCE` (4 rows, then 2); `BYPASSRLS` and superusers are exempt.
- A client-settable setting is a claim: the app role read the other tenant's rows (3) by changing it; transaction-local values vanish at commit (2, then 0).
- A superuser-owned view returned 5 rows and `security_invoker` returned 2; a foreign key insert succeeded against a row the role could not see.
- Changing a table's owner changed its ACL (an entry disappeared): re-check privileges afterwards.

## 15. References

- Database roles: <https://www.postgresql.org/docs/current/user-manag.html>; role attributes: <https://www.postgresql.org/docs/current/role-attributes.html>; membership: <https://www.postgresql.org/docs/current/role-membership.html>; predefined roles: <https://www.postgresql.org/docs/current/predefined-roles.html>
- Privileges: <https://www.postgresql.org/docs/current/ddl-priv.html>; `GRANT`: <https://www.postgresql.org/docs/current/sql-grant.html>; `REVOKE`: <https://www.postgresql.org/docs/current/sql-revoke.html>; `ALTER DEFAULT PRIVILEGES`: <https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html>
- Schemas and the `public` schema: <https://www.postgresql.org/docs/current/ddl-schemas.html>
- Client authentication and `pg_hba.conf`: <https://www.postgresql.org/docs/current/client-authentication.html>, <https://www.postgresql.org/docs/current/auth-pg-hba-conf.html>, <https://www.postgresql.org/docs/current/view-pg-hba-file-rules.html>; password authentication: <https://www.postgresql.org/docs/current/auth-password.html>
- Row security policies: <https://www.postgresql.org/docs/current/ddl-rowsecurity.html>; `CREATE POLICY`: <https://www.postgresql.org/docs/current/sql-createpolicy.html>; `ALTER TABLE` (`ENABLE`/`FORCE ROW LEVEL SECURITY`): <https://www.postgresql.org/docs/current/sql-altertable.html>
- Views and `security_invoker`: <https://www.postgresql.org/docs/current/sql-createview.html>
- `pg_dump` and row security: <https://www.postgresql.org/docs/current/app-pgdump.html>
