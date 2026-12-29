---
layout: default
title: "Lesson 56 — Node.js/TypeScript Drivers, Pools, Parameterization and Transactions"
---

# Lesson 56 — Node.js/TypeScript Drivers, Pools, Parameterization and Transactions

**Module 20 — SQL in Real Software Engineering** · Lesson 1 of 3
**Prerequisites:** [Lesson 37](37_optimization_prepared_statements.md) (prepared statements, generic plans), [Lesson 38](38_transactions_acid.md) (transactions), [Lesson 39](39_transaction_design.md) (short transactions, retries, idempotency), [Lesson 40](40_anomalies_isolation_levels.md) (serialization failures), [Lesson 49](49_injection_secure_functions_encryption.md) (injection), [Lesson 50](50_connections_pooling_monitoring.md) (connections, pooling, session state), [Lesson 54](54_cqrs_events_outbox_cdc.md) (outbox, idempotent consumers).
**Next:** Lesson 57 — ORMs, Query Builders, N+1 and Raw SQL Trade-offs (see [roadmap](00_roadmap.md)).

**Scope:** where the database meets application code, in **Node.js and TypeScript** with the **`pg` (node-postgres)** driver: how PostgreSQL types arrive in JavaScript (and where they silently go wrong); **parameterized queries** and what they cannot do; **named prepared statements**; the **connection pool** (sizing, leaks, state that survives a checkout, idle clients that die); **transactions** in code (the helper pattern, savepoints, aborted transactions, retry on serialization failures); **timeouts**; **error handling** by SQLSTATE code; and why a TypeScript type on a query result is a **claim, not a check**. ORMs and query builders are Lesson 57; migrations and test strategies are Lesson 58.

Labels: **[Standard]**, **[PG]**, **[PG n+]**, and **[Node]**/**[pg]** for driver behavior.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** (the lab cluster, connected over a Unix socket as `postgres` with `trust` authentication) from scripts I ran with **Node.js v22.23.5**, **`pg` 8.23.1** and **`@types/pg` 8.23.1**, written in TypeScript and executed with `tsx`. I installed the packages in a scratch directory **outside the course folder** and deleted it afterwards. Side effects, all reversed: a scratch schema `k` (dropped), a few sessions I **terminated on purpose** with `pg_terminate_backend` (only ones my own scripts had opened, tagged by `application_name`), and nothing else: **no server setting was changed, there was no restart, and Meridian's tables were only read** (still 200,000 orders). Because the connection is a local socket, **TLS, passwords, network latency and a real pooler were not exercised**. Results come from single runs; where a number depends on timing I report the **counts** (backends, waiting clients), not durations, so nothing is a benchmark. Anything from documentation that I did not run is labeled **documented, not run**.

---

## 0. Retrieval warm-up

1. In Lesson 50, what happened to a `SET` made on one pooled connection when the next user got that connection?
2. In Lesson 49, which two things made a query safe from injection, and which one cannot be a parameter?
3. In Lesson 39, why must a retry loop wrap the **whole** transaction, not a single statement?
4. Predict: `SELECT id FROM orders WHERE id = 1` returns `id` as a bigint. In JavaScript, what type is it? (Answer in 1.)

## 1. Types: what JavaScript actually receives

`pg` parses each column from PostgreSQL's text form into a JavaScript value according to its type. I selected one Meridian order and a set of literals:

| PostgreSQL | Example | JavaScript received (observed) |
|---|---|---|
| `bigint` (`id`) | `1` | **string** `"1"` |
| `count(*)` (a `bigint`) | 200,000 | **string** `"200000"` |
| `integer` | 7920 | number |
| `numeric` (`total`) | `10.37` | **string** `"10.37"` |
| `numeric` sum | `0.1 + 0.2` | `"0.3"` (exact, as a string) |
| `float8` sum | `0.1 + 0.2` | `0.30000000000000004` |
| `timestamptz` | `placed_at` | a `Date` (`2024-01-01T00:02:00.000Z`) |
| `text`, `boolean`, `NULL` | | string, boolean, `null` |
| `json`/`jsonb` | `{"a":1}` | parsed object / array |
| `integer[]` | `ARRAY[1,2,3]` | JavaScript array `[1,2,3]` |
| `interval` | `1 day 2 hours` | an object `{days: 1, hours: 2}` |

The reason for the strings: a JavaScript `number` is a double and is exact only up to 2^53. `9007199254740993::bigint` arrived as the string `"9007199254740993"` (exact); `Number("9007199254740993")` gave **9007199254740992** (wrong by one). `numeric` is a string for the same reason (money must not become a float). The consequence is practical: **`o.id + 1` on a bigint id is string concatenation** (section 1.3), and `count(*)` needs `Number(...)` or `::int` in the SQL if you know it is small.

### 1.1 Dates and time zones: the boundary bugs

- A `timestamp` **without** time zone, `timestamp '2024-03-01 00:00:00'`, arrived as `2024-03-01T05:00:00.000Z` in my Bogota-zone process: the driver treated it as **local time** and converted it to an instant. PostgreSQL stored no zone; JavaScript invented one. (Documented: `pg` parses `timestamp` as local time by default. Prefer `timestamptz`; Lesson 7 covers the types and Lesson 53's partition-bound trap shows the same hazard.)
- A `date`, `date '2024-03-01'`, arrives as a `Date` at **local midnight**. The same query gave `toISOString()` values of **`2024-03-01T05:00:00.000Z`** under `TZ=America/Bogota`, **`2024-03-01T00:00:00.000Z`** under `TZ=UTC`, and **`2024-02-29T15:00:00.000Z`** under `TZ=Asia/Tokyo`: so `toISOString().slice(0, 10)`, a very common way to print the date, gives **February 29** on a server in Tokyo. (`getDate()` was 1 in all three, because it also uses local time.) Casting in SQL, `date '2024-03-01'::text`, returned `"2024-03-01"` in every case.

### 1.2 Type parsers

`pg.types.setTypeParser(oid, fn)` replaces how a type is parsed (OIDs: `bigint` 20, `date` 1082, `numeric` 1700). I set `bigint` to `BigInt` and `date` to return the string unchanged: the results were a `bigint` (value `9007199254740993`, exact) and a `string` `"2024-03-01"`; `numeric` stayed a string `"1.10"`. Two caveats: the parsers are **global to the process** (set them once at startup, before any query), and **a `BigInt` cannot be passed to `JSON.stringify`** (observed: `Do not know how to serialize a BigInt`), so an API layer needs its own conversion.

### 1.3 A TypeScript type is a claim, not a check

```ts
interface OrderRow { id: number; total: number; customer_id: number }
const r = await pool.query<OrderRow>('SELECT id, total, customer_id FROM orders WHERE id = 1');
const o = r.rows[0];
console.log(typeof o.id, typeof o.total, typeof o.customer_id, o.id + 1);
```

`tsc` reported **no errors**. At runtime: `string string number`, and **`o.id + 1` printed `11`**: string concatenation of `"1"` and `1`, the very bug the type was supposed to prevent. The generic parameter of `query<T>` only **tells the compiler what to believe**; nothing checks it. Defenses: write the interface to match what `pg` delivers (`id: string`, `total: string`), cast in SQL (`id::int`, `total::float8` when precision is not at stake), install type parsers deliberately (1.2), or validate rows with a runtime schema at the boundary (a validation library; **not run here**). This is the same lesson as Lesson 54's "an event shape is a contract": types describe an agreement, not the data.

## 2. Parameterized queries

`pool.query(text, values)` sends the SQL and the values **separately** (PostgreSQL's extended protocol, Lesson 37): placeholders are `$1, $2, …`, and the values are never parsed as SQL.

### 2.1 Injection, again

For `name = x' OR '1'='1`: the **concatenated** query `... WHERE name = '${evil}'` returned **10,000** (every customer); the **parameterized** one returned **0**. (Lesson 49 showed the full range of attacks.)

### 2.2 What a parameter is and is not

A parameter stands for a **value**, never an identifier or a keyword:

- `SELECT count(*) FROM $1` with `['orders']` failed: `42601 syntax error at or near "$1"`.
- `SELECT id FROM orders ORDER BY $1 DESC LIMIT 1` with `['total']` **did not error and did not sort by `total`**: it returned `id` **1**, whereas `ORDER BY total DESC` returned **94027**. The parameter is the constant string `'total'`, so every row sorts the same: **a silent wrong answer**.
- For identifiers (table, column, sort direction) use an **allow-list** in application code, or `format('%I', ...)` inside SQL (Lesson 49); never pass user text into the SQL string.

### 2.3 Types of parameters

- **Untyped placeholders can be ambiguous:** `SELECT $1 + $2` failed with `42725 operator is not unique: unknown + unknown`; `SELECT $1::int + $2::int` returned 3. **Cast placeholders** where the context does not decide the type.
- A string `'42'` for `$1::int` worked (`42`); `'4x2'` failed with `22P02 invalid input syntax for type integer: "4x2"`.
- `undefined` and `null` both became SQL `NULL` (`$1::int IS NULL` was true both times): an accidentally missing field **becomes NULL silently**.
- A JavaScript `Date` is sent as a timestamp with its instant (`2024-03-01T12:00:00.000Z` came back unchanged for `$1::timestamptz`).
- **Arrays:** `WHERE id = ANY($1::bigint[])` with `[1, 2, 3, 99999999]` returned a count of **3**; `WHERE id IN ($1)` with an array failed (`22P02 invalid input syntax for type bigint: "{"1","2","3"}"`): the array is one value. **`= ANY($1)` is the way to pass a list**, and it scaled: **100,000 ids in one array parameter** returned 100,000 matches.
- **JSON:** an **object** works for `$1::jsonb` (`{a: 'x'}` gave `'x'` from `->>'a'`), but a **JavaScript array** is converted to a PostgreSQL **array literal**, not JSON: `[{a:1},{a:2}]` and `[1,2]` both failed for `$1::jsonb` (`22P02 invalid input syntax for type json`). **For a JSON array, pass `JSON.stringify(value)`.**
- **Counts:** the wrong number of values failed on the server (`08P01 bind message supplies 1 parameters, but prepared statement "" requires 2`, and the mirror case with too many). The protocol caps parameters at **65,535**: a query with 65,535 placeholders ran; with 65,536 it failed (`08P01`, `bind message supplies 0 parameters, but prepared statement "" requires 65536`). Do not build giant `VALUES ($1,$2,…)` lists; send arrays and `unnest` them (Lesson 39's batching).

### 2.4 One statement per call

With parameters, two statements in one text failed: `42601 cannot insert multiple commands into a prepared statement`. **Without** parameters, the driver uses the **simple protocol**, which accepts several statements and returns an **array of results** (the code that read `r.rows` got `undefined`). Keep each call to one statement, and treat "multi-statement text" as a smell (Lesson 49's stacked-statement injection depended on it).

### 2.5 Named prepared statements

`pool.query({ name: 'get_order', text: '...$1', values: [1] })` asks `pg` to **prepare once per connection and reuse** (Lesson 37). Observed: after two executions, `pg_prepared_statements` on that backend listed `get_order`; another connection from the pool listed **0** (prepared statements are **per backend**, not per pool); reusing the name with different text failed (`Prepared statements must be unique - 'get_order' was used for a different statement`). Benefits are skipped parse and planning (documented, not measured); the cost is memory per connection and a hazard behind a **transaction-mode pooler**, which can give consecutive statements to different backends (documented, not run: Lesson 50 had no pooler available). Unnamed queries are re-parsed each time but are safe everywhere.

## 3. The connection pool

`new pg.Pool({...})` keeps up to `max` connections (default 10) and hands them out. `pool.query()` checks out a client, runs one statement, and returns it. `pool.connect()` gives you a client you must **`release()`**.

### 3.1 Concurrency is capped by `max`

With `max: 3`, I started **8 concurrent** `pg_sleep(0.5)` queries and sampled `pg_stat_activity` (clients tagged by `application_name`):

- backends before any query: **0** (connections open lazily);
- **peak backends: 3**, **peak `pool.waitingCount`: 5** (the other five waited **in the application**, not at PostgreSQL);
- afterwards: `totalCount`/`idleCount`/`waitingCount` = **3 / 3 / 0** and **3 backends still open** (idle) until `pool.end()` brought them to **0**.

So pool size is the **concurrency limit toward the database**. Total connections = `max` × number of application processes, and must stay under `max_connections` minus reserved slots (Lesson 50 showed the two `FATAL` messages when it does not); a pooler in front (documented, not run) multiplies what the server sees.

### 3.2 Leaks

With `max: 2` and `connectionTimeoutMillis: 700`, I checked out **both** clients and did not release them. A third request failed after the timeout: `timeout exceeded when trying to connect`. After releasing both, queries worked. A path that returns early or throws **without releasing** (a missing `finally`) shrinks the pool until the application stalls, with PostgreSQL itself idle. Always `release()` in `finally` (section 4.1). Without `connectionTimeoutMillis` the default is to **wait forever** (documented), so set one.

### 3.3 State survives a checkout

The pool does not reset the session between users (Lesson 50's "session-state leak", now from the application side):

- After `SET app.tenant_id = '42'` on a client and `release()`, the next checkout got **the same backend** and `current_setting('app.tenant_id')` was **`42`**.
- A client released after `BEGIN` (a temp table created and a row inserted, no `COMMIT`) left its backend **`idle in transaction`** (from `pg_stat_activity`), and the **next user of that connection read the first user's uncommitted row** (count 1) because it was the same transaction.
- `client.release(true)` **destroys** the connection instead of returning it: the next checkout had `app.tenant_id` **null** and a different backend pid.

So: never leave a transaction open at release; reset or avoid session state; set tenant context **per transaction** with `SET LOCAL`/`set_config(..., true)` (Lesson 55); use `release(true)` when a client may be in an unknown state (for example after a failed `ROLLBACK`).

### 3.4 Idle clients and dead clients

- With `idleTimeoutMillis: 400`, after a burst of 4 queries the pool held **4 total / 4 idle**; after about a second, **0 / 0**: idle connections are closed. (A maximum lifetime option exists in recent `pg-pool` versions; documented, not run.)
- **An idle connection can die** (a failover, a firewall, an administrator). I terminated the backend of an idle pooled client from another session. **Without** a `pool.on('error', …)` listener, the Node process **crashed**: `Unhandled 'error' event`, `terminating connection due to administrator command`, **exit code 1**. **With** a listener, it logged the message and **kept running** (`totalCount` and `idleCount` 0), and the **next query succeeded** on a new connection. Always register the `'error'` handler on the pool.

### 3.5 Timeouts

- `statement_timeout: 300` (a server-side setting sent at connect) made `pg_sleep(2)` fail with **`57014 canceling statement due to statement timeout`**: the server stopped the work.
- `query_timeout: 300` (**client-side**) made `pg_sleep(4)` fail with `Query read timeout`, and **right afterwards `pg_stat_activity` still showed that statement `active`**: the client gave up but **the server kept working**. Prefer server-side limits (`statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`, Lesson 39) and treat client timeouts as a second line. (I did not test cancelling a query through the driver's `pg_cancel_backend` path.)

## 4. Transactions in code

### 4.1 The helper pattern

```ts
async function withTx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>, iso = 'READ COMMITTED'): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`BEGIN ISOLATION LEVEL ${iso}`);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch {}
    throw e;
  } finally {
    c.release();
  }
}
```

(`iso` is interpolated into SQL, so it must come from code, never from users; it is an identifier-like keyword.) With `acct(1: 100, 2: 100)`: a transfer of 30 committed (**1: 70, 2: 130**). A transfer that pushed account 1 below zero failed with **`23514`** (constraint **`acct_bal_check`**, table `acct`) and **both updates were rolled back** (balances unchanged). One client, one transaction: every statement of the transaction must run on **the `c` you hold**, not on the pool.

### 4.2 `BEGIN` through `pool.query` is a trap

`pool.query('BEGIN')`, then `pool.query('UPDATE ...')`, then `pool.query('ROLLBACK')`, run **one after another**, happened to work (balance back to 100): the pool handed out **the same idle connection each time**. With **another request in flight** (`Promise.all` of a `pg_sleep` and the `UPDATE`), the update ran on **another connection in autocommit**, and the later `ROLLBACK` could not undo it: **balance 70**. Code that works in a quiet test and loses atomicity under load is the worst kind; use `pool.connect()` (4.1).

### 4.3 Errors inside a transaction

- The error object carries SQLSTATE and context: for a duplicate owner it had `code: '23505'`, `constraint: 'acct_owner_key'`, `detail: 'Key (owner)=(a) already exists.'`, `table: 'acct'`, `severity: 'ERROR'`. **Branch on `code`/`constraint`, never on `message`.**
- With a `SAVEPOINT` (Lesson 38), I caught the duplicate, ran `ROLLBACK TO s1`, and inserted a different row: the transaction committed (**row 3 present**).
- Without a savepoint, catching `1/0` in JavaScript and running another statement failed with **`25P02 current transaction is aborted, commands ignored until end of transaction block`**: **catching an error in JavaScript does not un-abort the transaction.**

### 4.4 Retrying serialization failures

Two `SERIALIZABLE` transactions each read "how many doctors are on call" (2), waited 200 ms, and each took its own doctor off call (the write-skew pattern of Lesson 40). One of them failed with **`40001 could not serialize access due to read/write dependencies...`**, the retry loop re-ran the **whole** transaction (attempts: **1** for `d1`, **2** for `d2`), and **one doctor stayed on call**: the invariant held. The retry wrapper catches `40001` (serialization failure) and `40P01` (deadlock) only. Rules from Lesson 39 that matter here: the transaction function must be **safe to re-run** (no external side effects inside it; use an outbox, Lesson 54; carry an idempotency key), and the retry count should be **bounded with backoff** (I did not bound it in this demonstration; do in real code).

### 4.5 Forgetting `await`

I issued `c.query('INSERT ... VALUES (9, -1 ...)')` (violating a check) **without `await`**. The statement was queued behind `BEGIN` on that client, failed, and the failure surfaced as an **unhandled promise rejection** (`23514 new row ... violates check constraint "acct_bal_check"`, which I caught with a `process.on('unhandledRejection')` handler for the demonstration); row 9 was **absent**. In a separate process **without** any handler, an un-awaited failing query (`pool.query('SELECT 1/0')`) **terminated Node with exit code 1**. An un-awaited statement hides errors from the surrounding `try`/`catch`, so the `COMMIT` can run as if all was well (here the failed statement had left the transaction aborted, so the commit became a rollback; do not rely on that).

## 5. SQLSTATE codes an application should know

| Code | Meaning | Seen in this lesson | Typical handling |
|---|---|---|---|
| `23505` | unique violation | duplicate owner | conflict response; idempotent create |
| `23503` | foreign-key violation | (Lessons 23, 53) | validation error |
| `23514` | check violation | negative balance | validation error |
| `22P02` | invalid text representation | `'4x2'` as int; array as jsonb | bad input / programming error |
| `42601` / `42725` | syntax / ambiguous operator | `$1` as table name; `$1 + $2` | programming error |
| `08P01` | protocol violation | wrong number of parameters | programming error |
| `25P02` | in failed transaction | statement after an error | roll back; use a savepoint |
| `40001` / `40P01` | serialization failure / deadlock | write skew | **retry the whole transaction** |
| `57014` | query canceled | `statement_timeout` | timeout response; investigate |
| `53300` | too many connections | (Lesson 50 for the server text) | back off; fix pool sizing |

(`23503`, `40P01` and `53300` were **not** printed by this lesson's scripts: they come from documentation and earlier lessons; the others in the "seen" column were.) Map codes to application errors at **one place**; log the SQLSTATE, `constraint` and `table`, but **do not return `detail` to clients** (it can contain values, Lesson 49).

## 6. Putting it together: a transactional use case (sketch)

The "place an order" use case from Lesson 39 and the outbox from Lesson 54, as application code. **This composition is a sketch I did not run end to end**; each ingredient was tested above:

```ts
type Item = { productId: number; quantity: number };
export async function placeOrder(pool: pg.Pool, customerId: number, items: Item[], key: string) {
  return withRetry(() => withTx(pool, async c => {
    const dup = await c.query('SELECT id FROM orders_requests WHERE idempotency_key = $1', [key]);   // hypothetical table
    if (dup.rowCount) return { id: dup.rows[0].id, replay: true };
    const o = await c.query(
      `INSERT INTO orders (customer_id, status, total, placed_at)
       SELECT $1, 'pending', sum(p.price * i.quantity), now()
       FROM unnest($2::int[], $3::int[]) AS i(product_id, quantity) JOIN products p ON p.id = i.product_id
       RETURNING id, total`, [customerId, items.map(i => i.productId), items.map(i => i.quantity)]);
    await c.query(`INSERT INTO outbox (aggregate_id, type, payload) VALUES ($1, 'OrderPlaced', $2::jsonb)`,
                  [o.rows[0].id, JSON.stringify({ total: o.rows[0].total })]);                       // hypothetical outbox
    return { id: o.rows[0].id, replay: false };
  }, 'READ COMMITTED'));
}
```

Points to notice: the lists are passed as arrays and `unnest`ed (2.3); the JSON is `JSON.stringify`ed (2.3); `total` comes back as a **string** (1); the retry wraps the whole transaction (4.4); the idempotency key makes a retried or replayed request safe (Lesson 39). The tables `orders_requests` and `outbox` do not exist in Meridian; adding them is a migration (Lesson 58).

## 7. Meridian applications

- **Meridian has no application code** in the course data; the examples above use its tables as the target. A real service would use **one pool per process**, sized from `max_connections` and the number of processes (Lesson 50), and a **dedicated, least-privilege role** (Lesson 48) rather than the superuser I used for the lab.
- **ids and totals** are the first things an API layer must decide: `orders.id` is `bigint` (string in JavaScript by default) and `orders.total` is `numeric` (string): choose parsers or explicit casts **once**, and document them in the interface types (1.3).
- **Dates:** `placed_at` is `timestamptz`, which is safe; `customers.created_at` too. A Meridian `date` column would need the 1.1 treatment.
- **Reports** that scan `orders` (Lesson 55) belong on a separate pool with a short `statement_timeout` and a lower `max`, so they cannot starve the transactional pool (documented design; not run).

## 8. Hands-on

**8.1** Select a bigint, a count, a numeric, a timestamptz, a jsonb and an interval; print `typeof` and the value of each.
**8.2** Read a bigint beyond 2^53 and compare it with `Number(...)` of the same text.
**8.3** Read a `date` under three `TZ` values and print `toISOString()` and `getDate()`.
**8.4** Install a `bigint` and a `date` type parser; try `JSON.stringify` on a `BigInt`.
**8.5** Type a query result with `query<T>` claiming `number`; print the runtime types and `id + 1`.
**8.6** Compare a concatenated and a parameterized query with a hostile string.
**8.7** Try parameters as a table name and in `ORDER BY`; compare with the real sort.
**8.8** Pass `undefined`, an array in `IN ($1)`, an array in `ANY($1::bigint[])`, an object and a JavaScript array as `jsonb`.
**8.9** Send the wrong number of values; send 65,535 and 65,536 parameters; send two statements with and without parameters.
**8.10** Run a named prepared statement twice; list `pg_prepared_statements` on that and on another connection; reuse the name with other text.
**8.11** Run 8 concurrent queries on a pool of 3; sample backends and `waitingCount`.
**8.12** Check out all clients and request one more with a `connectionTimeoutMillis`.
**8.13** Show a `SET`, an open transaction and `release(true)` across checkouts.
**8.14** Kill an idle pooled client's backend with and without a pool `'error'` listener.
**8.15** Compare `statement_timeout` and `query_timeout` and look at `pg_stat_activity` afterwards.
**8.16** Write `withTx`; run a transfer, then a failing transfer, and compare balances.
**8.17** Use `BEGIN`/`ROLLBACK` through `pool.query` once alone and once with a concurrent request.
**8.18** Trigger a unique violation, print the error fields, recover with a savepoint; then make a query after an error without one.
**8.19** Reproduce the on-call write skew at `SERIALIZABLE` with a bounded retry loop.
**8.20** Issue an un-awaited failing query inside a transaction, with and without an `unhandledRejection` handler.
**8.21** Clean up: drop the scratch schema, end the pools, confirm no tagged sessions remain.

## 9. Incorrect examples

```ts
// 1. Concatenating user input into SQL
pool.query(`SELECT * FROM customers WHERE name = '${name}'`);          // 10,000 rows for x' OR '1'='1
```

```ts
// 2. A parameter used as an identifier or sort column
pool.query('SELECT id FROM orders ORDER BY $1 DESC LIMIT 1', ['total']);   // silently sorts by a constant
```

```ts
// 3. An array in IN ($1)
pool.query('SELECT ... WHERE id IN ($1)', [[1, 2, 3]]);                // 22P02; use = ANY($1::bigint[])
```

```ts
// 4. Typing a bigint as number
pool.query<{ id: number }>('SELECT id FROM orders');                   // runtime: string; id + 1 === "11"
```

```ts
// 5. BEGIN/COMMIT through pool.query
await pool.query('BEGIN'); await pool.query('UPDATE ...'); await pool.query('COMMIT');   // may run on different connections
```

```ts
// 6. Releasing a client inside a transaction (or never releasing it)
const c = await pool.connect(); await c.query('BEGIN'); /* throw */ ;   // idle in transaction / leaked
```

```ts
// 7. No 'error' listener on the pool
const pool = new pg.Pool(config);                                      // a killed idle client crashes the process
```

```ts
// 8. Catching a statement error and carrying on in the same transaction
try { await c.query('SELECT 1/0'); } catch {} await c.query('SELECT 1');   // 25P02
```

```ts
// 9. A retry loop around one statement instead of the transaction; side effects inside the retried function
```

```ts
// 10. Forgetting await on a query
c.query('INSERT ...');                                                 // unhandled rejection; the process can exit
```

## 10. Common misconceptions

- "`pool.query` is a connection": it checks out a connection for **one statement** (4.2).
- "Parameters make any part of a query dynamic": only **values** (2.2).
- "`undefined` is an error": it becomes `NULL` (2.3).
- "A bigint is a number in JavaScript": it is a string (1).
- "TypeScript types guarantee the shape of rows": they are claims (1.3).
- "Releasing a client resets it": the session continues, including `SET` and open transactions (3.3).
- "A client timeout cancels the query": the server kept the statement running (3.5).
- "A pool of 100 is faster than a pool of 10": past the point the database can use, extra connections queue at the server instead of in the app (Lesson 50; not measured here).
- "The retry loop can wrap a statement": it must wrap the whole transaction and the transaction must be safe to repeat (4.4).
- "Prepared statements are global": they live per connection (2.5).

## 11. Performance and security implications

- **Pool size** bounds concurrency and server memory; set it from measurements and `max_connections` (Lesson 50), not from habit; give long reports a separate pool.
- **Named prepared statements** save repeated planning but add per-connection memory and can break behind a transaction-mode pooler (documented, not run).
- **Round trips** matter more than most query costs for chatty code: batch with arrays and `unnest` (2.3), do work in one statement where possible (Lesson 39), and avoid one query per row (Lesson 57's N+1).
- **Parameterization is necessary, not sufficient**: identifiers need allow-lists, `LIKE` patterns still need escaping of `%` and `_` for literal matches (Lesson 9), and a dynamic `iso` or column name must never come from a user.
- **Secrets:** read connection strings from the environment or a secret store, never commit them; use a **least-privilege role per service**, not the superuser used here (Lesson 48); use **TLS** with certificate verification on any network (`sslmode` results in Lesson 49; **not exercised here** because the lab uses a Unix socket).
- **Logging:** log SQL text and SQLSTATE; **do not log parameter values** for personal or secret data (Lesson 49's key-in-the-log finding).
- **Error responses:** return stable application errors, not `message` or `detail` from the driver (they can expose values and schema).
- **Timeouts and backpressure:** server-side `statement_timeout`, `lock_timeout` and `idle_in_transaction_session_timeout` are the real limits (3.5); a bounded `connectionTimeoutMillis` and request-level limits stop a stalled database from stalling the whole service (documented design).
- **Shutdown:** `pool.end()` closed every connection in the test (0 backends afterwards); call it on shutdown so connections do not linger until the server notices.

## 12. Connections

- Lesson 6 (numeric and text types) · Lesson 7 (temporal types, time zones) · Lesson 8 (JSON, arrays) · Lesson 9 (`LIKE` patterns) · Lesson 29 (functions) · Lesson 37 (prepared statements, generic plans) · Lesson 38 (transactions, savepoints) · Lesson 39 (short transactions, batching, retry, idempotency, timeouts) · Lesson 40 (serialization failures) · Lesson 41 (what an open transaction holds) · Lesson 48 (roles) · Lesson 49 (injection, TLS, logging) · Lesson 50 (connection limits, pooling, session state) · Lesson 53 (read replicas, `target_session_attrs` routing) · Lesson 54 (outbox, idempotent consumers) · Lesson 55 (tenant context) · Lesson 57 (ORMs and query builders) · Lesson 58 (migrations, retries, testing).

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** Why does `count(*)` arrive as a string in `pg`?
- **B2.** What does `release()` do, and what does `release(true)` do?
- **B3.** Name the two things you cannot pass as a `$1` parameter.

**Predict the output**
- **P1.** `const r = await pool.query('SELECT id FROM orders WHERE id = 1'); console.log(r.rows[0].id + 1)`.
- **P2.** `pool.query('SELECT $1::int IS NULL AS n', [undefined])`.
- **P3.** A pool has `max: 2`; you check out two clients and call `pool.query('SELECT 1')` with no `connectionTimeoutMillis`. What happens?
- **P4.** Inside a transaction you catch a failed statement in JavaScript and run `SELECT 1` on the same client. What is the result?

**Query correction**
- **Q1.** Fix `pool.query('SELECT * FROM orders WHERE id IN ($1)', [[1, 2, 3]])`.
- **Q2.** Fix `pool.query('SELECT * FROM orders ORDER BY $1', [req.query.sort])`.
- **Q3.** Fix this transaction code: `await pool.query('BEGIN'); await pool.query('UPDATE ...'); await pool.query('COMMIT');`.

**Intermediate**
- **I1.** Write `withRetry(fn, { max, baseMs })` that retries on `40001` and `40P01` only, with bounded exponential backoff and jitter, and explain what `fn` must guarantee.
- **I2.** Design the type layer for Meridian rows: which columns need parsers or casts, and where do you validate?
- **I3.** Write the pool configuration for a service with 4 instances against a server with `max_connections = 100` and a separate reporting pool.

**Advanced**
- **A1.** Design tenant isolation for a pooled service using RLS (Lessons 48 and 55): where is the tenant set, how is it cleared, and how do you test for leaks?
- **A2.** Explain how a graceful shutdown should treat in-flight transactions, the pool and the `'error'` listener.
- **A3.** A service behind a transaction-mode pooler uses named prepared statements and sees intermittent errors. Explain why and list two fixes.

**Debugging challenges**
- **D1.** The service stops responding but PostgreSQL shows only idle connections and low CPU. What do you check?
- **D2.** Orders occasionally appear with someone else's tenant context. What do you check?
- **D3.** A nightly job doubles its work after a deployment; the logs show serialization failures. What happened and what do you change?

<details markdown="1">
<summary>Solutions (try first)</summary>

**B1.** `count(*)` is a `bigint`; JavaScript numbers are exact only to 2^53, so `pg` returns a string (1).
**B2.** `release()` returns the client to the pool (session state and any open transaction remain); `release(true)` destroys it (3.3).
**B3.** Identifiers (table and column names) and keywords such as sort direction (2.2).

**P1.** `"11"`: `"1" + 1` concatenates (1.3).
**P2.** `[{ n: true }]`: `undefined` becomes `NULL` (2.3).
**P3.** The call waits indefinitely (the default has no connect timeout; observed as a timeout only because I set one, 3.2).
**P4.** `25P02 current transaction is aborted...` (4.3).

**Q1.** `pool.query('SELECT * FROM orders WHERE id = ANY($1::bigint[])', [[1, 2, 3]])` (2.3).
**Q2.** Allow-list: `const col = { id: 'id', total: 'total' }[sort] ?? 'id'; pool.query(\`SELECT * FROM orders ORDER BY ${col}\`)` (2.2).
**Q3.** `const c = await pool.connect(); try { await c.query('BEGIN'); ...; await c.query('COMMIT'); } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }`, or `withTx` (4.1).

**I1.** Loop up to `max` attempts; on `e.code` of `40001` or `40P01`, wait `baseMs * 2^attempt` plus random jitter and re-run `fn`; throw anything else and the last error after the limit. `fn` must run the **whole transaction**, have **no external side effects** (or make them idempotent through keys/outbox), and be safe to run again (4.4; the demonstration in this lesson did not bound the loop).
**I2.** Parsers or casts for `bigint` ids (string, `BigInt`, or `::int` where safe), `numeric` money (keep strings or a decimal library), counts (`::int`); `date` as string; validate rows at the repository boundary with a runtime schema (not run); never trust `query<T>` (1.3).
**I3.** With 4 instances and 100 connections, leave headroom for admin and monitoring (Lesson 50), for example transactional `max: 15` and reporting `max: 3` per instance (**72** total), `connectionTimeoutMillis` set, an `'error'` listener, `statement_timeout` per pool (shorter for transactional, longer for reporting), `application_name` per service. (Reasoned sizing, not measured.)

**A1.** Authenticate the tenant in the application; in each transaction run `SELECT set_config('app.tenant_id', $1, true)` (transaction-local) on the client that runs the queries; non-owner role without `BYPASSRLS`; policies that fail closed; tests that run two tenants through one pooled connection and assert no overlap (3.3, Lesson 55).
**A2.** Stop accepting requests; let in-flight transactions finish or time out; `await pool.end()`; keep the `'error'` listener until then; verify no tagged sessions remain (as in this lesson's cleanup).
**A3.** A pooler in transaction mode can give each statement to a different server connection, and a named prepared statement exists only on one backend (2.5: 0 on another connection); use unnamed statements or a pooler mode/version that supports prepared statements (documented, not run).

**D1.** Pool exhaustion by leaked clients (3.2): look at `pool.totalCount`/`idleCount`/`waitingCount`, search for missing `release()`/`finally`, add `connectionTimeoutMillis` and log checkout holders.
**D2.** Context leaked through a pooled session (3.3): a session-level `SET` instead of `SET LOCAL`, or a transaction left open at release; check the code path that sets it and whether it is cleared; test with `release(true)` as a stopgap.
**D3.** The retry loop re-runs a transaction with side effects (4.4), or the isolation level was raised without a bound on retries; make the transaction idempotent, bound retries with backoff, and reconsider whether `SERIALIZABLE` is needed (Lesson 40).

</details>

## 14. Interview preparation

**Q1. "Why parameterize queries, and what can't you parameterize?"** Values travel separately from SQL, so they cannot change its structure; identifiers and keywords cannot be parameters and need allow-lists. *Evaluates:* security basics.
**Q2. "Why is `id` a string in node-postgres?"** A bigint can exceed 2^53; the driver preserves exactness by returning text; parsers or casts are your choice. *Evaluates:* type handling.
**Q3. "How do you run a transaction safely with a pool?"** Check out one client, run every statement on it, commit or roll back, release in `finally`. *Evaluates:* correctness.
**Q4. "What happens if you forget to release a client?"** The pool shrinks until requests time out or hang, while the database sits idle. *Evaluates:* operations.
**Q5. "How do you retry serialization failures?"** Wrap the entire transaction, catch `40001`/`40P01`, bound attempts with backoff, make the work idempotent. *Evaluates:* concurrency design.
**Q6. "Is a client timeout enough?"** No: the server may keep running the statement; use `statement_timeout` and friends. *Evaluates:* resilience.
**Q7. "What does a TypeScript row type guarantee?"** Nothing at runtime; validate or cast at the boundary. *Evaluates:* engineering judgment.
**Q8. "How do you size a pool?"** From `max_connections`, process count and measured concurrency, with headroom and a separate pool for reports. *Evaluates:* capacity planning.

## 15. Practical challenge

In a scratch directory (outside the course folder) build a **small TypeScript data-access module** for Meridian and break it on purpose:

1. A `pg.Pool` with an `'error'` listener, `connectionTimeoutMillis`, `statement_timeout`, a tagged `application_name`, and `pool.end()` on shutdown.
2. A `withTx` helper and a `withRetry` wrapper for `40001`/`40P01`.
3. Repository functions for customers and orders that return **correctly typed** rows: choose and document parsers or casts for `bigint` and `numeric`, and show that `id + 1` is correct.
4. A search function with a dynamic sort column (allow-list) and a list filter using `= ANY($1)`.
5. A transfer-style use case that must be atomic, with a savepoint-based partial recovery.
6. Tests that: show a hostile string cannot inject; show the `ORDER BY $1` silent failure; leak a client and see the timeout; kill an idle client with and without the listener; run two tenants through one connection with `SET` and then with `SET LOCAL`.
7. A write-skew test at `SERIALIZABLE` with the retry wrapper, counting attempts.
8. A short README: pool size per process, timeouts, which errors are retried, which are mapped to which application errors.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** type delivery for the common PostgreSQL types; `date` and `timestamp` under three time zones; `bigint`/`date` type parsers and the `BigInt` JSON error; the `query<T>` type lie with `tsc`; concatenation versus parameter injection; parameter-as-identifier failures including the silent `ORDER BY $1`; `undefined`/`null`, arrays (`IN` versus `ANY`, 100,000 ids), `jsonb` objects versus arrays, wrong parameter counts, the 65,535 limit, multi-statement behavior; named prepared statements per connection; pool concurrency with `max: 3`, leak and timeout, session state across checkouts, `release(true)`, idle timeout, killed idle clients with and without a listener; `statement_timeout` versus `query_timeout`; `withTx` commit and rollback; `BEGIN` through `pool.query` alone and under concurrency; error fields, savepoint recovery and `25P02`; a `SERIALIZABLE` write-skew test with retry; an un-awaited failing query with and without an `unhandledRejection` handler.

**Not run:** TLS and passwords (local socket and `trust` only); a real pooler (pgbouncer, Lesson 50: unavailable) and named statements behind it; `maxLifetimeSeconds`; streaming/cursors for large results; `LISTEN/NOTIFY` from Node; runtime row validation libraries; connection-string parsing options; the composed `placeOrder` use case (a sketch); bounded retry with jitter; graceful shutdown under load; other drivers (postgres.js and others); any timing, latency or throughput measurement.

A good answer: every transaction uses one checked-out client and releases it in `finally`; the pool has an `'error'` listener and connect timeout; identifiers come from allow-lists; id and money handling is **decided once** and tested (`id + 1`); retries wrap the whole transaction, are bounded, and the work is idempotent; session state is transaction-local; server-side timeouts are set; and the numbers you quote are **your own** (expect them to differ in detail).

</details>

## 16. Key takeaways

- `pg` returns **`bigint`, `count(*)` and `numeric` as strings** (`9007199254740993` stayed exact; `Number()` of it gave `...992`); `timestamptz` as `Date`; `jsonb` parsed; `interval` as an object.
- **Dates:** `date '2024-03-01'` became a `Date` whose `toISOString()` was `...T05:00` (Bogota), `...T00:00` (UTC) or **`2024-02-29T15:00`** (Tokyo); a `timestamp` without zone was read as local time.
- `pool.query<OrderRow>` with `id: number` compiled with no error and printed **`11` for `id + 1`**: types are claims.
- Parameters: injection returned **10,000 rows** concatenated and **0** parameterized; `ORDER BY $1 DESC` returned id **1** instead of **94027** (a constant, no error); `undefined` became `NULL`; `IN ($1)` with an array failed while `= ANY($1::bigint[])` handled **100,000 ids**; a JS array for `jsonb` needs `JSON.stringify`; **65,535** parameters worked and **65,536** failed; named prepared statements exist **per connection** (0 on another).
- Pool: 8 concurrent queries with `max: 3` gave **peak 3 backends and 5 waiting**; backends stayed open until `pool.end()` (then **0**); unreleased clients caused `timeout exceeded when trying to connect`; a `SET` and an **open transaction survived `release()`** (the next user read the uncommitted row); `release(true)` destroyed the session.
- A killed idle client **crashed the process (exit 1) without a pool `'error'` listener** and was handled with one (next query ok).
- `statement_timeout` gave `57014` and stopped the work; client `query_timeout` gave `Query read timeout` while the statement stayed **`active`** on the server.
- Transactions: `withTx` made a transfer atomic (a `23514` / `acct_bal_check` failure left **1:70 2:130** unchanged); `BEGIN` via `pool.query` worked alone (same idle connection) and **failed under concurrency (balance 70 after "rollback")**; catching an error without a savepoint gave **`25P02`**; a `SERIALIZABLE` write-skew race gave **`40001`**, a **retry (attempts 1 and 2)**, and **one doctor still on call**; an un-awaited failing query became an unhandled rejection and, without a handler, **exit code 1**.

## 17. References

- node-postgres (`pg`) documentation: queries and parameters <https://node-postgres.com/features/queries>, pooling <https://node-postgres.com/features/pooling>, transactions <https://node-postgres.com/features/transactions>, data types <https://node-postgres.com/features/types>, connecting and SSL <https://node-postgres.com/features/connecting>, `pg-types` <https://github.com/brianc/node-pg-types>
- PostgreSQL frontend/backend protocol (simple and extended query): <https://www.postgresql.org/docs/current/protocol-flow.html>; `PREPARE` and `pg_prepared_statements`: <https://www.postgresql.org/docs/current/sql-prepare.html>, <https://www.postgresql.org/docs/current/view-pg-prepared-statements.html>
- Error codes (SQLSTATE appendix): <https://www.postgresql.org/docs/current/errcodes-appendix.html>
- Transaction isolation and serialization failures: <https://www.postgresql.org/docs/current/transaction-iso.html>; `SAVEPOINT`: <https://www.postgresql.org/docs/current/sql-savepoint.html>
- Client connection defaults (`statement_timeout`, `lock_timeout`, `idle_in_transaction_session_timeout`): <https://www.postgresql.org/docs/current/runtime-config-client.html>; connection limits: <https://www.postgresql.org/docs/current/runtime-config-connection.html>
- `pg_stat_activity`, `pg_terminate_backend`: <https://www.postgresql.org/docs/current/monitoring-stats.html>, <https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SIGNAL>
- Node.js `process` events (`unhandledRejection`): <https://nodejs.org/api/process.html#event-unhandledrejection>; TypeScript handbook (type assertions and the limits of static types): <https://www.typescriptlang.org/docs/handbook/>
- Other Node drivers and poolers (separate projects, **not run here**): postgres.js <https://github.com/porsager/postgres>, pgbouncer <https://www.pgbouncer.org>
