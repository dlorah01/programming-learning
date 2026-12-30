---
layout: default
title: "Lesson 67 — Capstone 3: Financial Transaction System"
---

# Lesson 67 — Capstone 3: Financial Transaction System

**Module 23 — Professional Mastery and Capstone Projects** · Lesson 3 of 6
**Prerequisites:** [Lesson 6](06_numeric_text_boolean_types.md) (`numeric`, rounding), [Lesson 23](23_constraints_keys_referential_actions.md) (constraints, composite keys), [Lesson 29](29_functions_procedures_triggers.md) (triggers), [Lesson 39](39_transaction_design.md) (transaction design), [Lesson 40](40_anomalies_isolation_levels.md) (isolation), [Lesson 42](42_locking_deadlocks.md) (locks, deadlocks), [Lesson 48](48_roles_privileges_rls.md) (roles), [Lesson 49](49_injection_secure_functions_encryption.md) (`SECURITY DEFINER`, `search_path`), [Lesson 52](52_migrations_operations_troubleshooting.md) (migrations), [Lesson 64](64_reconciliation_state_reconstruction.md) (ledger, rounding, reconciliation), [Lesson 65](65_capstone_ecommerce.md) and [Lesson 66](66_capstone_multitenant_saas.md) (the previous capstones).
**Next:** Lesson 68 — Capstone 4: Analytics Platform (see [roadmap](00_roadmap.md)).

**Scope:** the core of a payments system: **a double-entry ledger** where money moves between accounts, nothing is ever edited, mistakes are corrected by **reversals**, every balance can be **proved** from the ledger, and the system stays correct under retries, overdraft races and deadlock-prone concurrency. Lesson 64 taught the techniques (ledger, rounding, reconciliation); this capstone builds a complete system out of them and attacks it.

**How to use this capstone.** Sections 1–13 are a tested reference design that states where it is weak. Section 14 contains open problems with acceptance criteria and **no worked solutions**; those are the real capstone work.

**About the outputs:** everything ran on the lab's **PostgreSQL 16.15** (the SQL scripts and the suite were later rerun on 18.1: 48 of 48 tests pass; the plans, buffer counts and shell or Python experiments were not repeated there), Unix socket, `trust` authentication, database `meridian`. Labels: **[Standard]**, **[PG]**, **[16.15]** (observed on this version). Disclosures:

- **Lab state.** The cluster was found stopped at the start of this lesson and was restarted with its start script. Meridian was intact (200,000 orders).
- **Side effects, all removed.** A schema `fin` and three `NOLOGIN` roles (`fin_owner`, `fin_app`, `fin_audit`). At the end I dropped the schema `CASCADE` and the roles and checked: no `fin` schema, no `fin_*` role, extensions back to `pageinspect, pg_buffercache, pgstattuple, plpgsql`, Meridian still **200,000** orders with `sum(total)` **50,992,320.00**, `wal_level = replica`, `session_replication_role = origin`, no other sessions. I set `max_parallel_workers_per_gather = 0` and, once, `enable_nestloop = off` in query sessions (section 5, labelled as a diagnostic) and reset both.
- **A bug that the first install and the whole first test suite did not catch** (found by the concurrency run, section 7.2): the deferred balance trigger, the balance-maintenance trigger and `reconcile()` had no pinned `search_path`, so any session whose `search_path` did not contain `fin` failed **at COMMIT** with `relation "ledger_line" does not exist`. The test suite always ran with `search_path = fin`, and the seed disabled the triggers, so nothing noticed. I fixed it with `ALTER FUNCTION ... SET search_path` on the live schema (the same text is in the appendix files, which therefore differ from the first install in those three lines), discarded the invalid concurrency results, cleaned the leftover committed rows of that run, added tests X01–X03, and reran everything. The first concurrency output, which showed "10 insufficient funds" and "0 entries", was **meaningless** and is not used.
- **Other wrong or weak tests, kept visible:** my invariant I06 assumed the fee is `line_no = 3` (wrong: the functions number lines by account id); my first mutant of the funds check removed the idempotency lookup too and crashed the script (redone as a single-line change); my first test of the search_path fix could not fail (section 11.1).
- **Synthetic data.** Seeded with `setseed(0.67)`, about **2 minutes**, triggers on the ledger tables **disabled during the load** and every invariant re-verified afterwards; so the seeded ledger was **not** produced by the functions it is then tested against.
- **No timings.** Costs are **buffer counts** (`hit + read`) and plan shapes.

---

## 0. Retrieval warm-up

1. In Lesson 64, why must a balance table be checked against the ledger?
2. In Lesson 6, how does `round(0.375, 2)` behave on `numeric`?
3. In Lesson 42, what makes two transactions deadlock, and what removes the possibility?
4. In Lesson 49, why does a `SECURITY DEFINER` function need a pinned `search_path`?
5. Predict: a wallet holds 100.00 and ten sessions each try to send 30.00 plus a 0.38 fee at the same moment. How many succeed, and what is left? (Answer in 7.2.)

---

## 1. Requirements

### 1.1 Functional

| # | Requirement |
|---|---|
| F1 | Accounts hold money in one currency; kinds: customer `wallet`, `fees`, `external` (the outside world). |
| F2 | Money moves only through **entries**. An entry has two or more **lines**; **the lines of an entry sum to zero** and share one currency. |
| F3 | **Deposit:** external → wallet. **Transfer:** wallet → wallet plus a **fee** to the fees account. |
| F4 | A wallet's balance **cannot go below zero**; external accounts may go negative (money that entered from outside). |
| F5 | **Retry-safe:** repeating a request with the same key does not move money twice; the same key with different parameters is an error. |
| F6 | **Nothing is edited or deleted.** A mistake is corrected by a **reversal** entry that negates the original; an entry can be reversed once. |
| F7 | A balance must always equal the sum of its account's lines; the sum of all lines must be zero per currency. |
| F8 | Fee policy: 1.25% of the amount, rounded half away from zero to 2 decimals, minimum 0.10. |
| F9 | The application can only call functions; auditors can read everything and run a reconciliation. |
| F10 | Statements (history with running balance), balance as of a date, trial balance and reconciliation must be answerable. |

### 1.2 Non-functional

Correctness before everything; concurrency without lost money or deadlocks; every number provable from the ledger; evolvable schema despite an append-only ledger.

### 1.3 Assumptions and exclusions

One payment per request; no card networks, authorisation holds, FX, partial reversals, disputes, interest or settlement files; amounts have two decimals; the application authenticates *who is paying* outside this database (the transfer function trusts its caller to have authorised the payer). These exclusions feed section 14.

---

## 2. Data modeling

### 2.1 ER diagram

```mermaid
erDiagram
  ACCOUNT ||--|| ACCOUNT_BALANCE : "cached balance"
  ACCOUNT ||--o{ LEDGER_LINE : "credited or debited by"
  JOURNAL_ENTRY ||--|{ LEDGER_LINE : "has lines"
  JOURNAL_ENTRY ||--o| JOURNAL_ENTRY : "reversed by"
  ACCOUNT ||--o{ JOURNAL_ENTRY : "initiates"
```

### 2.2 Design decisions

| Decision | Alternative | Why | Cost |
|---|---|---|---|
| **Signed lines** (credit +, debit −) summing to zero per entry | separate debit/credit columns | one number per line, one invariant (`sum = 0`) | the sign convention must be documented |
| **Append-only** ledger enforced by triggers | trust the application | the database refuses `UPDATE`/`DELETE` (`FN110`); corrections are new rows | even a legitimate migration must bypass it (section 10) |
| **Reversal** entries with `UNIQUE (reverses)` | delete or edit | history stays intact; "reversed twice" is impossible | a reversal can be refused (R06) |
| **Cached balance** in `account_balance`, maintained by a trigger on `ledger_line` | compute from lines each time | O(1) reads and a row to lock; the trigger means *no insert of lines can desynchronise it* | two representations; `reconcile()` proves they agree |
| `CHECK (balance >= min_balance)` | check only in functions | a backstop even if a function is wrong (F07 mutation, 11.2) | an error code (`23514`) instead of a friendly one |
| **Composite foreign key** `(account_id, currency) → account (id, currency)` | currency only on the account | a line cannot carry a currency different from its account | wider key |
| **Deferred constraint trigger** `entry_balanced` (checked at `COMMIT`) | check per statement | lines can be inserted one by one inside a transaction and the check happens once complete | the check runs under the caller's `search_path` unless pinned (the bug above) |
| `numeric(18,2)` and an explicit scale check | `float8`, `money` | exact; a third decimal is refused (`FN010`) | scale is a policy per currency (Lesson 6) |
| Idempotency key `UNIQUE (initiator, idempotency_key)` **plus a stored copy of the parameters** | key alone | a reused key with a different amount or payee is detected (`FN014`) | extra columns on the entry |
| Fee as a **separate line** to a fees account | netting the fee into the transfer | fee income is itself a ledger fact and reconciles | every transfer touches the fees row (a hot spot, 7.3) |

### 2.3 Accounting convention used

Positive line = credit to the account's balance (more money), negative = debit. A wallet's balance is `sum(lines)`. The external account is the mirror of everything that entered the system, so its balance is **minus** the total deposited; that is why the global sum is zero (seeded: external USD balance **−59,167,925.21**).

---

## 3. Schema design and constraints

The DDL is **Appendix A.1** (it includes the three trigger functions). The constraints and what each stops, with the test that proves it (section 11):

| Mechanism | Stops | Test |
|---|---|---|
| `CHECK (amount <> 0)` on lines | meaningless zero lines | C01 |
| composite FK `(account_id, currency)` | a line in the wrong currency | C02 |
| deferred constraint trigger `entry_balanced` | an entry whose lines do not sum to zero (`FN001`) or mix currencies (`FN002`) | C03, C04 |
| `immutable_guard` triggers | any `UPDATE` or `DELETE` on `ledger_line` or `journal_entry` (`FN110`) | C05, C06 |
| `CHECK (balance >= min_balance)` | a wallet below zero | C07 |
| `UNIQUE (initiator, idempotency_key)` | the same request recorded twice | C08 |
| `UNIQUE (reverses)` | reversing an entry twice | C09 |
| `reversal_has_target` | a reversal without a target (and a target on a non-reversal) | C10 |

**What no declarative constraint expresses**, and so lives in functions and checks: the fee amount, "the payer can afford amount + fee" (the CHECK is the backstop), "the entry's currency equals the wallet's", "a deposit comes from the *external* account", and "only transfers can be reversed".

---

## 4. SQL implementation

Appendix A.2 and A.3 are the executed code.

**`transfer(from, to, amount, key)`**, in order:

1. **Validate** the request: positive, at most two decimals, different accounts (`FN010`).
2. **Serialise duplicates:** `pg_advisory_xact_lock` on `(from, key)`; then look the key up. A repeat returns the original entry **only if** payee and amount match, otherwise `FN014`.
3. **Check accounts:** both must be `wallet`s of the same currency (`FN012`); find the fees account of that currency.
4. **Lock the three balance rows in one fixed order**, `ORDER BY account_id FOR UPDATE` (the deadlock defence, 7.4).
5. **Check funds** (`FN020`); this friendly check runs under the lock, so the answer cannot go stale before the insert.
6. **Insert** the entry and its three lines (payer −(amount + fee), payee +amount, fees +fee). The row trigger `apply_line` adds each line to its balance row; the deferred trigger `entry_balanced` verifies the sum at commit.

`deposit` has the same shape from the external account. **`reverse_entry(entry, key)`** refuses anything but a transfer (`FN022`), serialises on the entry, returns the existing reversal for a retry with the same key and `FN021` for another key, locks every account involved in order, **refuses to overdraw anyone** (`FN020`: a policy, 7.2), and inserts the **negated lines**. **`reconcile()`** returns accounts whose balance differs from their lines. **`fee_for(amount)`** is `greatest(0.10, round(amount * 0.0125, 2))`, `IMMUTABLE`.

Custom SQLSTATEs (**[PG]** accepts any five characters; `FN…` is my convention): `FN001` unbalanced, `FN002` mixed currencies, `FN010` bad request, `FN012` bad account, `FN014` key reused with other parameters, `FN020` insufficient funds, `FN021` already reversed, `FN022` not reversible, `FN110` append-only.

**Line numbers carry no meaning.** The functions number lines by account id (so the fees account, which has the lowest id, is line **1** of every function-made transfer), while the seed numbered them payer, payee, fees. My first invariant for the fee used `line_no = 3`; it failed on function-made entries. Identify lines by **account kind**, never by position.

---

## 5. Complex queries and how they behaved

Dataset **[16.15]**: **10,004** accounts (10,000 wallets, 100 of them EUR, plus external and fees accounts per currency); **313,000** entries (**10,000** deposits, **300,000** transfers, **3,000** reversals); **929,000** lines (about **931,000** at query time, after the tests' committed rows); `ledger_line` total size **137 MB**, `journal_entry` **54 MB**. Wallet balances range **1,811.74 – 10,221.15**; fees account USD **43,366.99**; the seeded entries are spaced 90 seconds apart (960 transfers per day). Seeded invariants: **0** unbalanced entries, **0** balance differences, global sum **0.00** for EUR and USD, **0** wallets below zero, **0** reversals that fail to negate their original, **0** wrong fees. The tables were `VACUUM`ed after loading.

Plans: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)`, serial; buffers are `hit + read` of the execution.

| | Query | Plan | Buffers |
|---|---|---|---:|
| Q1 | last 20 lines of an account with **running balance** (current balance minus the sum of later lines, window over the account's lines) | backward scan of `ledger_line_account`, lookups in `journal_entry`, window | **113** |
| Q2 | balance of one account **as of** 2024-06-30 (62 lines, 50 up to then) | index scan on the account's lines, **62** lookups in `journal_entry` for `created_at` | **283** |
| Q2b | the same with a covering index `(account_id, entry_id) INCLUDE (amount)` | index-only scan | **252** |
| Q3 | trial balance: sum of all lines by currency | sequential scan, hash aggregate | **7,783** (931,249 rows) |
| Q4 | `reconcile()`: every balance against its lines | function scan (the function's inner plan is not shown) | **7,975** |
| Q5 | daily transfer count and fee income through the two fees accounts | nested loop, **303,749** primary-key lookups in `journal_entry`, external-merge sort (5,624 kB to disk) | **1,221,595** |
| Q5 diag. | the same with `enable_nestloop = off` | hash joins and two sequential scans | **11,737** + temp (read 4,318, written 4,530) |
| Q5c | the same figures from `journal_entry` alone, computing the fee with `fee_for(amount)` | one sequential scan | **3,868** + temp (read 495, written 779) |
| Q6 | top 5 payers in the last 30 days of data | two sequential scans of `journal_entry` (the second for `max(created_at)`) | **7,739** |
| Q7 | one entry with lines and account owners | primary-key lookups | **19** |

Reading them:

- **Q1 and Q7 are the interactive queries** (113 and 19 buffers). The running balance is computed **backwards from the cached balance** (`balance − sum of later lines`), so a statement page never has to read the account's whole history; this is correct only while the cached balance equals the ledger, which `reconcile()` proves.
- **Q2 shows where the cost really is.** The covering index removed the heap visits to `ledger_line` (the line scan itself went from **35** to **4** buffers) but the total only fell from **283** to **252**, because **248** buffers are the 62 lookups into `journal_entry` for `created_at`. The right fix for an as-of query is not a bigger index on the lines; it is to carry the timestamp on the line or to keep periodic balance snapshots (task 3). I did not measure either. The covering index was **36 MB** against **40 MB** for the plain one; I did not investigate why the covering index is smaller (a fresh build against an index grown by incremental inserts is a candidate; this is a guess).
- **Q5 is a plan disaster that the data size creates.** Two accounts (the fees accounts) hold about **150,000 lines each**; the default plan joins them by 303,749 individual lookups: **1,221,595 buffers**. With nested loops disabled in the session (a **diagnostic**, not a setting to deploy) the same query cost **11,737**. Q5c answers the same question for **3,868** buffers and gave **identical** numbers for the first five days (759/110.79, 960/142.01, 960/140.81, 960/142.97, 960/139.09), but it is valid **only because the fee is a deterministic function of the amount**. The day the fee policy changes, historical fees recomputed with the new `fee_for` are **wrong** while the ledger lines stay right (task 8). Hot accounts make every "per-account" access path expensive; this is the reporting face of the hot-row problem in 7.3.
- **Q3 and Q4 are full scans** (7,783 and 7,975 buffers): perfectly fine as a nightly job and unusable per request.
- **Q6** reads the whole entry table twice (3,868 + 3,868 + 3 buffers); an index on `(kind, created_at)` would help, which I did not build or measure.

---

## 6. Indexing strategy

| Index | Serves |
|---|---|
| `ledger_line (entry_id, line_no)` primary key | entry detail (Q7), the foreign key from lines to entries, reversal copies |
| `ledger_line_account (account_id, entry_id)` | statements and per-account sums (Q1, Q2); the foreign key `(account_id, currency)` also relies on it for deletes |
| `journal_entry` primary key | every lookup by entry (the dominant cost in Q2 and Q5) |
| `UNIQUE (initiator, idempotency_key)` | retry detection |
| `UNIQUE (reverses)` | one reversal per entry |
| `account_balance` primary key | the row the transfer locks |

- `ledger_line_account` **40 MB**; the covering variant **36 MB** (section 5).
- **Missing on purpose or by omission:** `(kind, created_at)` on `journal_entry` for Q5/Q6; a timestamp on lines (Q2); any partitioning. I did not measure the write cost of the indexes on the append-heavy path.
- **Foreign keys need their own indexes** ([PG] does not create them): the `ledger_line.entry_id` side is the primary key; `journal_entry.initiator`/`counterparty` have none, so deleting an account (which this system never does) would scan.

---

## 7. Transaction design and concurrency

### 7.1 Design

`READ COMMITTED` **[PG default]**. Each money movement is **one short transaction** that (a) locks the balance rows it will change **in a fixed order**, (b) checks funds under those locks, (c) inserts the entry and lines, and (d) lets the deferred trigger verify the sum at commit. Safety does not rely on a snapshot staying stable (Lesson 40); it relies on **row locks taken before the check** and on constraints as backstops. *Not run:* the same design at `REPEATABLE READ` or `SERIALIZABLE`, where the lock-then-check pattern would be replaced by retry loops.

### 7.2 Real concurrent sessions [16.15]

Each experiment started separate `psql` sessions from a shell at the same time, each as `fin_app`, each writing its own output file; I counted the files. I did not capture proof that the transactions overlapped; the database state is what is reported.

| Experiment | Result |
|---|---|
| **A. Overdraft race:** one wallet holding exactly **100.00**, **10** sessions, each sending **30.00** (fee 0.38, so 30.38) to a different payee | **3** succeeded, **7** failed with `insufficient funds`; the wallet ended at **8.86** (100 − 3 × 30.38). A fourth would need 121.52. |
| **B. Idempotency:** **8** sessions, same payer, same key, 25.00 | all **8** returned the **same entry id**; **1** entry with that key. |
| **C. Conservation stress:** **20** sessions × **40** random transfers (1.00–60.00) among **12** shared wallets | **730** succeeded, **0** insufficient funds, **0** deadlocks, **0** other errors; **730** entries committed. Afterwards: `reconcile()` **0** differences, global sum **0.00** (EUR and USD), **0** unbalanced entries, **0** wallets below zero. |
| **D. Deadlock:** **5** pairs of opposite transfers (A→B and B→A started together), with the `transfer` function **and** with a deliberately broken variant that locks the payer, sleeps 0.3 s, then locks the rest | broken variant: **5** sessions failed with `deadlock detected`, **5** succeeded (one victim per pair); real `transfer`: **10 of 10** succeeded. |

So the answer to warm-up question 5 is **3 succeed, 8.86 left**. Notes:

- **C did not exercise the overdraft path** (0 insufficient-funds results, because the 12 wallets held about 1,800–10,000 each); A is the experiment that does. C proves conservation under contention, not funds checking.
- **D's broken variant used `pg_sleep` to force the interleaving**; it proves the unordered locking is *capable* of deadlocking, not how often it would in production. The cost of a deadlock is real: one transaction is aborted after the deadlock timeout and must be retried by the caller.
- **Reversal policy:** `reverse_entry` refuses (`FN020`) when the payee has already spent the money (test R06). That is a **business decision**: the alternatives are letting the payee go negative (a debt) or opening a dispute process (task 7).

### 7.3 The hot account

Every transfer updates the **fees account's balance row**, so **all transfers serialise on that one row**. Experiment C ran 20 sessions without error, but I did **not** measure lock waits or throughput, so I can say the design is *correct* under that contention and nothing about its *speed*. Options (not built): several fee sub-accounts chosen by hash, a deferred fee posting batch, or no cached balance for fee accounts (compute on demand). Each changes the reconciliation story (task 4).

### 7.4 Why the lock order works

Two transfers A→B and B→A both need the same three rows. If each locks "my payer first", they wait on each other. Locking **all rows in `account_id` order** means whoever gets the lowest row first holds it while the other waits; a cycle cannot form. Experiment D shows both outcomes. The rule applies to **every** function that locks several accounts (`deposit`, `reverse_entry` do the same).

### 7.5 Not tested

Concurrent **reversal vs transfer** on the same accounts; concurrent `deposit`s; a long transaction holding a balance lock; behaviour when the deferred check fails at commit **after** other statements of the same transaction (the whole transaction aborts); a failover in the middle of a transfer.

---

## 8. Security

**Model [PG]:** three `NOLOGIN` roles. `fin_owner` owns the schema and the functions. `fin_app` can `SELECT` the four tables and `EXECUTE` `deposit`, `transfer`, `reverse_entry` and `fee_for`; it has **no** write privilege on any table. `fin_audit` can `SELECT` everything and `EXECUTE` `reconcile()` and `fee_for`, and cannot move money. `deposit`, `transfer` and `reverse_entry` are **`SECURITY DEFINER`** with `SET search_path = fin, pg_temp` ([Lesson 49](49_injection_secure_functions_encryption.md)); `PUBLIC` has `EXECUTE` revoked on them. The full script is Appendix A.3.

| Property | Test |
|---|---|
| the app cannot insert lines, update balances or delete entries directly | S01, S02, S03 (all `42501`) |
| the app cannot run the reconciliation | S04 |
| the app **can** move money through the function | S05 |
| the auditor cannot move money; can read and reconcile | S06, S07 |

**The pinned `search_path` finding.** `SECURITY DEFINER` functions had it from the start; the **trigger functions did not**. A deferred constraint trigger runs **at `COMMIT`**, under whatever `search_path` the session has *then*; a session with the default path got `relation "ledger_line" does not exist` at commit, and nothing was written. Tests X01–X03 now run a transfer in deferred mode and force the check from `search_path = public`. Mutation: removing the pin from `entry_balanced` makes X02 fail by name with `42P01` (11.2). **Lesson:** a trigger function is code that runs in someone else's session; pin its path like any privileged function, and test from a *different* path than the one you develop under.

**Layers and what is still missing.** Two layers stop an application from writing lines directly: no `INSERT` privilege and, behind it, the append-only triggers. The mutation that granted `INSERT` on `ledger_line` to `fin_app` produced **no test failure** because the balance trigger (which runs as the invoker) then failed on `account_balance` with the same `42501`; the layered design masked the mutation (11.2). Not covered: **who is allowed to pay from which wallet** (the function trusts its caller, section 1.3), `fin_owner`/superuser powers (a superuser can `session_replication_role = replica` and bypass every trigger, as the migration in section 10 does deliberately), row-level security for per-customer reads, encryption of owners' names, and rate limiting.

---

## 9. Performance analysis

Everything measurable is in section 5 (buffers, plan shapes) and section 7.2 (counts). Summary of conclusions the numbers support:

1. **The write path is short and bounded:** one entry, three lines, three balance rows locked, a handful of index insertions. I did not time it.
2. **Interactive reads are cheap** (Q1 113, Q7 19 buffers) as long as the cached balance is trusted.
3. **Reporting queries over hot accounts are expensive** and can be catastrophic under the default plan (Q5: **1,221,595** buffers versus **11,737** with nested loops disabled and **3,868** for the rewrite).
4. **As-of queries are limited by the entry lookups**, not by the line index (Q2/Q2b).
5. **Full scans** (Q3, Q4, Q6) belong to scheduled jobs.

What I did **not** measure: throughput, latency, lock wait time on the fees row, index write overhead, `VACUUM` behaviour of the balance table (which is updated on every transfer; a cause for HOT updates and `fillfactor` thinking, Lesson 41, untested here), and any parallel plan (all runs had `max_parallel_workers_per_gather = 0`).

---

## 10. Migrations

The ledger is **append-only**, so ordinary migrations meet an obstacle: even a legitimate `UPDATE` is refused. The measured sequence ([16.15], superuser, Appendix A.8):

1. **`ADD COLUMN memo text`** on `journal_entry` (nullable, no default): the table's file (`relfilenode`) and size were **unchanged**; metadata-only ([Lesson 52](52_migrations_operations_troubleshooting.md)).
2. **`ADD COLUMN entry_kind text`** on `ledger_line`, then a plain `UPDATE` to fill it: **refused with `FN110`**. The guard does not know it is a migration.
3. **Controlled backfill.** A procedure that processes **25,000 entry ids per transaction**, committing between batches, with `SET LOCAL session_replication_role = replica` (it disables user triggers **and** foreign-key triggers; **superuser only**). Result: **13 batches**, **931,249** rows, **0** left null, largest batch **75,000** rows (batches are by entry-id range and the transfers have three lines each), `session_replication_role` back to `origin`, and the heap grew from **61 MB to 129 MB** (every row was rewritten: the append-only table doubled).
4. **Verification after the bypass:** `reconcile()` **0** differences, **0** unbalanced entries, **0** rows with a wrong kind.
5. **`CHECK (entry_kind IN (...)) NOT VALID`**, then `VALIDATE CONSTRAINT` (`convalidated = t`).
6. **Hazard, rolled back:** `SET NOT NULL` on the new column **before** the functions fill it made `transfer` fail with `23502` on the fee line. The order is: add nullable, deploy writers that fill it, backfill, validate, only then `SET NOT NULL`.

Things to take from it: the bypass **removes every guarantee for the duration** (it was safe here because nothing else ran and the invariants were rechecked after); a backfill of an immutable table costs a full rewrite of its space; and a better design avoids the situation by deriving "kind" from existing facts or by storing new facts in a **new** append-only table instead of rewriting old rows (task 9).

*Not run:* the backfill under concurrent load; a table-rewriting `ALTER`; rollback of the migration; replication of a bypassed backfill.

---

## 11. Testing

### 11.1 The suite

**48 tests, 48 pass** (Appendix A.5; the whole suite runs inside a transaction that is rolled back, and the lab's other rows are untouched). Groups: **C01–C10** constraints, **F01–F16** transfer and deposit, **R01–R06** reversal, **X01–X03** the search_path defect, **S01–S07** privileges, **I01–I06** whole-ledger invariants.

History, as it happened:

- First run: **1 failure**, I06 (my invariant, wrong: it assumed the fee is line 3). I rewrote it to find the fee line by `account.kind = 'fees'`.
- The suite then passed and **I believed the system was right**; the concurrency run exposed the `search_path` defect because it was the first thing that committed from a default-path session. X01–X03 were added after.
- My first X01 used `expect_err` with state `00000` to assert *success* (a hack that cannot be right); I added `expect_ok`. The first rewrite also ran the transfer in **immediate** mode, where the trigger fires inside the function's own pinned path and the test could never fail; the final version defers the check and forces it from `search_path = public`.

### 11.2 Mutation checks

Each mutation was applied inside the rolled-back suite and I checked that it **actually applied**.

| Mutation | Failing tests | Comment |
|---|---|---|
| drop the deferred balance trigger | **7** (C03, C04, F01, R01, I01, I03, I06) | some are knock-on failures |
| drop the `ledger_line` immutability trigger | **1** (C05) | |
| drop the `journal_entry` immutability trigger | **1** (C06) | the error became `23503` from the foreign key on lines; **a lineless entry could still be deleted**, which no test covers |
| drop the balance-maintenance trigger | **6** (F01, F15, R01, R06, S07, I02) | |
| drop `CHECK (balance >= min_balance)` | no FAIL line; the script **aborted** (**40** aborted lines) | the harness cannot grade a mutation that crashes it |
| drop the currency foreign key | **1** (C02) | the error became `FN002` from the mixed-currency trigger |
| drop `UNIQUE (reverses)` | **1** (C09) | |
| `GRANT INSERT ON ledger_line TO fin_app` | **0** | **masked** by the invoker's missing `UPDATE` on balances (same `42501`) |
| `fee_for` rounds to 1 decimal | **3** (F01, F03, I06) | |
| remove the funds check from `transfer` only | **1** (F07, error `23514` from the CHECK) | two layers; only the code differs |
| remove the funds check **and** the CHECK | script aborted (**26** aborted lines) | |
| remove the pinned `search_path` from `entry_balanced` | **1** (X02, `42P01`) | |

Three mutations were not graded by a failing test (aborted scripts and the masked grant). The integrity audit (section 17) catches the grant mutation by inspecting privileges directly.

### 11.3 Not covered

Property-based or randomized comparison against a model; the idempotency retry after a **crash between the commit and the response** (the exact case idempotency exists for); reversal vs transfer concurrency; behaviour with `READ UNCOMMITTED`-style expectations; restore of a backup (does `reconcile()` pass after PITR, Lesson 51?); migrations on a copy of production.

---

## 12. Production considerations

*Documented, not run.*

- **Idempotency scope and lifetime.** The key is unique per initiator forever here; production needs retention rules and an agreed key format. A client that retries after a timeout relies on exactly this.
- **Balance-row contention.** Hot fees accounts (7.3). Decide before launch.
- **Partitioning** the ledger by month ([Lesson 47](47_partitioning_advisory_notify_tuning.md), [Lesson 53](53_scaling_partitioning_sharding.md)): partition keys must be in every unique constraint, which interacts with `UNIQUE (reverses)` and the primary keys; not designed here (task 6).
- **Backups and PITR** ([Lesson 51](51_backup_pitr_replication.md)); synchronous replication for a ledger (a lost acknowledged commit is lost money); a restore drill that ends with `reconcile()`.
- **Monitoring** ([Lesson 50](50_connections_pooling_monitoring.md)): deadlocks (should be zero with ordered locking), `FN020` rate, `FN014` rate (a client bug), long transactions holding balance locks, the audit job's result.
- **Reconciliation against the outside world.** `reconcile()` proves the ledger agrees with *itself*; it says nothing about the bank (task 10).
- **Period close and legal retention**, **GDPR vs immutability** (owner names are personal data inside an immutable record; separate identity from the ledger and delete the identity side).
- **Pooling.** The deferred trigger and advisory locks are transaction-scoped; `transfer` is safe in transaction pooling because it uses `pg_advisory_xact_lock`, not session locks ([Lesson 50](50_connections_pooling_monitoring.md)).

---

## 13. Architectural trade-offs

| Choice | You gain | You pay | Alternative |
|---|---|---|---|
| Ledger plus cached balance | O(1) reads, a lockable row | two truths; the invariant must be proved | compute from lines (slow reads, no hot row) |
| Triggers enforce invariants | no code path can bypass them | hidden logic; the `search_path` trap; migrations need a bypass | enforce in application code only |
| Pessimistic locking in a function | no overdraft, no stale checks | serialisation on hot rows | `SERIALIZABLE` with retries (not run) |
| Append-only plus reversals | auditability, simple reasoning | space, awkward migrations, reversal policy | mutable rows with an audit table |
| Signed single-column lines | one invariant | convention to remember | debit/credit columns |
| Function API only | small attack surface | every operation needs a function; testing through functions | table privileges plus RLS |
| Fee as a ledger line | fee income reconciles | hot rows, bigger entries | netting or periodic fee posting |
| One currency per entry | no FX complexity | FX needs clearing accounts (task 5) | multi-currency lines with rates |

---

## 14. Independent problems (no worked solution)

Rebuild the schema from Appendix A. For each task, write a design note (what, why, rejected alternatives), the code, and **tests that fail when the change is wrong** (mutation-check yourself). Acceptance criteria are the minimum.

1. **Authorisation of the payer.** Today `transfer` trusts its caller. Design how the database can enforce "this session may pay from this wallet" without breaking the function-only API. *Accept when:* a session for customer A cannot pay from B's wallet, the test proves it from a **different `search_path`**, and a superuser path is documented.
2. **Holds and capture.** Add authorisations: reserve an amount, later capture (maybe a smaller amount) or release. *Accept when:* available balance = balance − holds is checked under the same locks; expiry works; reconcile still holds for balances and for holds.
3. **Daily balance snapshots.** Make Q2 (as-of balance) cheap. *Accept when:* the as-of query for a 62-line account reads **fewer buffers than Q2** (measure it), snapshots are verified against the ledger, and a late-arriving reversal is handled.
4. **Hot fees account.** Remove the serialisation point (sub-accounts, deferred posting, or another design). *Accept when:* experiment C and D still pass, `reconcile()` still returns 0 rows, fee income is still reportable per day, and you can state what got worse.
5. **Foreign exchange.** Allow a wallet-to-wallet transfer across currencies through clearing accounts. *Accept when:* each entry still balances **per currency**, the FX rate is stored on the entry, rounding differences post to a named account, and the global sum per currency stays zero.
6. **Partitioning.** Partition the ledger by month. *Accept when:* uniqueness of `(initiator, idempotency_key)` and `(reverses)` is preserved or consciously relaxed with a documented compensating check; Q1 and Q7 do not get slower (compare buffers); old partitions can be detached.
7. **Reversal policy.** R06 refuses a reversal if the payee has spent the money. Design the dispute path (debt account, negative balance with limits, manual review). *Accept when:* money is never created, every state transition is a ledger entry, and the invariants I01–I06 pass.
8. **Fee on the entry.** Store the applied fee (and policy version) instead of recomputing. *Accept when:* changing the fee policy in the function does not change any historical report (prove with a before/after), and Q5c-style reporting remains cheap.
9. **Migration without rewrite.** Add the `entry_kind` information **without** rewriting 931,249 lines. *Accept when:* no row of `ledger_line` is updated, reports can use the new information for old and new rows, and you explain the cost.
10. **External reconciliation.** Import a bank statement (file or table) and match it to ledger entries. *Accept when:* unmatched items on both sides are listed, matching is idempotent, and nothing in the ledger is edited to make it match.
11. **Idempotency crash test.** Kill a session between the commit and the client's receipt of the answer (script it) and show the retry returns the original entry. *Accept when:* run for at least 100 randomized crash points with 0 duplicates.
12. **Move the check.** Replace the deferred trigger with a design where balance is enforced differently (for example one `INSERT` of all lines through a function with a set-based check). *Accept when:* you list exactly which attacks the new design no longer stops.

---

## 15. Exercises

Solutions are collapsed. **Ran** means executed in this lesson's lab; **Not run** means reasoning or code I did not execute.

### Beginner

**B1.** A transfer of 30.00 charges what fee? And 1.00?
**B2.** Why does the external account have a negative balance?
**B3.** What does `FN110` mean, and which two tables does it protect?

### Predict

**P1.** A wallet has 100.00. Four sessions each try to send 30.00 (fee 0.38) at the same instant. How many succeed and what remains?
**P2.** Entry E is a transfer of 20.00 (fee 0.25) from A to B. B has since spent everything. What does `reverse_entry(E, 'k')` do?
**P3.** Two sessions run `transfer(A, B, ...)` and `transfer(B, A, ...)` at the same time with the function's lock order. Can they deadlock?

### Query correction

**Q1.** This is meant to report *every* balance that disagrees with the ledger. Which account can it never report, and why?
```sql
SELECT b.account_id FROM account_balance b
JOIN ledger_line l USING (account_id)
GROUP BY b.account_id, b.balance HAVING b.balance <> sum(l.amount);
```
**Q2.** The fee line of a transfer is selected with `WHERE line_no = 3`. Fix it.

### Intermediate

**I1.** Write a statement query for one account: the last 20 lines with a running balance, **without** scanning the whole history.
**I2.** Write the query that finds entries reversed more than once. Why can the table already prevent it?
**I3.** Write the check that every reversal negates its original.

### Advanced

**A1.** Explain why Q5 cost 1,221,595 buffers by default and 3,868 with the rewrite, and when the rewrite is wrong.
**A2.** Design the lock order for a `reverse_entry`.
**A3.** A backfill must update `ledger_line`. List what the bypass disables and what you check afterwards.

### Debugging challenges

**D1.** After deployment every transfer from the web app fails at commit with `relation "ledger_line" does not exist`, yet the same call works in `psql` as the owner. Find the cause.
**D2.** A mutation that grants `INSERT` on `ledger_line` to the app role leaves the whole suite green. Is the system safe? What test would catch it?
**D3.** Under load the log shows `deadlock detected` involving two transfers. What do you check first?

<details markdown="1"><summary>Solutions</summary>

**B1.** *Ran (F03).* 30.00 → **0.38** (1.25% = 0.375, rounded half away from zero); 1.00 → **0.10** (the minimum).
**B2.** *Ran (seed).* It mirrors everything that entered; the global sum per currency is zero, so the external balance is minus the deposits (USD seed: **−59,167,925.21**).
**B3.** *Ran (C05, C06).* Append-only violation; protects `ledger_line` and `journal_entry`.

**P1.** *Ran (experiment A, with ten sessions).* 100 / 30.38 = 3.29, so **3** succeed and **8.86** remains (100 − 3 × 30.38); the rest fail with `FN020`.
**P2.** *Ran (R06).* It raises `FN020`: reversing would overdraw B.
**P3.** *Ran (experiment D).* No: both lock the same rows in `account_id` order; 10 of 10 succeeded.

**Q1.** *Not run (the query itself); the corrected approach ran as `reconcile()`.* The inner join drops accounts with **no lines**, so a non-zero balance on an account without lines is never reported. Use a left join with `coalesce(sum(l.amount), 0)`; `reconcile()` (A.2) is written to cover that case, and the audit's section 2 caught a hand edit of **+1.00** on account 5 (9872.64 vs ledger 9871.64).
**Q2.** *Ran (I06).* Join the lines to `account` and filter `a.kind = 'fees'`; line numbers have no meaning.

**I1.** *Ran (Q1, Appendix A.7)*, **113** buffers. Join the account's lines to its cached balance and compute `b.balance - coalesce(sum(l.amount) OVER (ORDER BY l.entry_id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)` with `ORDER BY l.entry_id DESC LIMIT 20`, so the backward scan of `ledger_line_account` stops after 20 rows.
**I2.** *Ran as part of the audit (section 3).* `SELECT reverses FROM journal_entry WHERE reverses IS NOT NULL GROUP BY 1 HAVING count(*) > 1`. `UNIQUE (reverses)` already makes it impossible (C09).
**I3.** *Ran (I05 and audit section 3).* Join reversal lines to the original on `(entry_id = reverses, line_no)` and compare `amount = -amount` and the account.

**A1.** *Ran.* The default plan joins ~150,000 lines of each fees account to `journal_entry` by individual primary-key lookups (303,749 of them). With a hash join the same data is read in sequential scans. The rewrite reads `journal_entry` once and recomputes the fee, which is **wrong whenever the fee policy changes** (task 8).
**A2.** *Ran (reverse_entry).* Lock **every account touched by the original entry** in `account_id` order, then check that no wallet would go negative, then insert the negated lines.
**A3.** *Ran (section 10).* It disables **all** user and FK triggers (balance maintenance, balance check, immutability); afterwards run `reconcile()`, the unbalanced-entry check, and a domain check on the new column.

**D1.** *Ran (X01–X03).* The deferred trigger function runs at commit under the session's `search_path` and had none pinned; in `psql` as owner the path included `fin`.
**D2.** *Ran (mutation).* The balance trigger still fails with `42501` so money cannot move **today**, but the layer protecting you is gone silently; catch it by **inspecting privileges** (audit section 7) rather than by trying to write.
**D3.** *Reasoning for the check; the contrast ran (experiment D).* Whether some function takes the same locks in a different order (a new code path that locks the payer first).

</details>

---

## 16. Interview preparation

1. **Why a double-entry ledger instead of just updating balances?** Every change is a fact with a counterpart; sums are provable; history is the audit trail; errors are corrected, not erased.
2. **How do you prevent overdrafts under concurrency?** Lock the balance rows first, check under the lock, keep a `CHECK` as a backstop. Here: 10 concurrent sessions on a 100.00 wallet gave 3 successes and a balance of 8.86.
3. **How do you avoid deadlocks between opposite transfers?** Acquire all row locks in one global order (`account_id`). The unordered variant deadlocked 5 of 5 pairs.
4. **What is idempotency and how did you build it?** A unique key per initiator plus a stored copy of the parameters, so a retry returns the original and a reused key with other parameters is an error; an advisory transaction lock serialises simultaneous duplicates.
5. **Why are `float` and `money` wrong for this?** Binary rounding and locale/scale issues; `numeric` plus an explicit scale check and a rounding rule.
6. **How do you correct a mistaken payment?** A reversal entry that negates it; it can be refused when it would overdraw someone.
7. **What does a deferred constraint trigger buy you, and what did it cost here?** It checks an invariant over multiple rows once at commit; it runs under the committing session's `search_path`, which caused a real defect.
8. **How do you prove the ledger is correct?** Invariants: every entry sums to zero in one currency, every balance equals its lines, the global sum is zero per currency, no wallet below zero; run them continuously and against restores.
9. **Why not rely on `SERIALIZABLE`?** It could work with retry loops; I did not test it, so I cannot compare.
10. **What would you worry about at 100× the volume?** The hot fees rows, as-of queries, partitioning, retention, and the backfill cost of an immutable table.

---

## 17. Practical challenge

**Challenge.** You are on call for the ledger. Write **one SQL script** that an auditor runs nightly and that returns rows **only when something is wrong or needs a human decision**. It must catch, at least: (a) an entry that does not balance or mixes currencies; (b) a balance that differs from its lines; (c) a reversal that does not negate its original, or an original reversed twice; (d) a ledger table that lost its append-only trigger; (e) functions in the schema without a pinned `search_path`; (f) `SECURITY DEFINER` functions executable by `PUBLIC`; (g) any role other than the owner holding write privileges on the ledger tables. Then **prove it**: run it on the healthy schema (it should report only what you can justify) and against mutations.

<details markdown="1"><summary>Solution (separated)</summary>

The script is **Appendix A.9**. **Ran** on the healthy schema before cleanup:

- Sections 1–4, 6, 7 returned **0 rows**.
- Section 5 returned **2 rows**: `fee_for` and `immutable_guard`, both **without** a pinned path and not `SECURITY DEFINER`. They are **pure** (a formula and a trigger that only raises an error), so a human decides it is acceptable; the section is *designed* to produce rows that need a decision, not only failures.

Mutations, each applied in a rolled-back transaction (**Ran**):

| Mutation | Section that reported it |
|---|---|
| `ALTER FUNCTION entry_balanced() RESET search_path` | 5 (`entry_balanced` appeared in the list) |
| `GRANT EXECUTE ON FUNCTION transfer(...) TO PUBLIC` | 6 (`transfer`) |
| `DROP TRIGGER ledger_line_immutable` | 4 (`ledger_line`) |
| `GRANT UPDATE ON account_balance TO fin_app` | 7 (`fin_app`, `account_balance`, `UPDATE`) |
| `UPDATE account_balance SET balance = balance + 1` (account 5) | 2 (balance 9872.64 vs ledger 9871.64) |

My first display of the output cut sections 6 and 7 for the two grant mutations (a `head` filter), so I reran those two sections alone to confirm them.

**Limits of this solution:** section 4 checks that *a* trigger calling `immutable_guard` exists and is enabled for update or delete events; it does not prove the trigger fires `BEFORE` rather than `AFTER`, nor that it covers both events on both tables. Section 7 looks at table privileges only: column privileges, default privileges and membership in other roles are not examined. No section checks a role's `BYPASSRLS` or superuser attribute.

</details>

---

## 18. Key takeaways

1. A ledger is **facts that sum to zero**; a balance is a cache you must be able to prove.
2. Make bad states **unrepresentable** (constraints, triggers, privileges) and make the **good path a function** that is easy to test.
3. Lock **before** you check, and lock in a **fixed order**.
4. Idempotency needs the key **and** the parameters.
5. A trigger runs in someone else's session: **pin its `search_path`**, and test from another path. This system had that bug and its first suite did not see it.
6. Layers hide each other's failures in tests; mutate each layer separately and inspect privileges directly.
7. Immutability makes migrations expensive: the backfill doubled the table.
8. Hot rows and hot accounts decide both write contention and report cost.
9. Say what you did not test.

---

## 19. References

- PostgreSQL documentation (check the version-specific page): `CREATE TRIGGER` (constraint triggers, `DEFERRABLE`), `SET CONSTRAINTS`, explicit locking (`SELECT ... FOR UPDATE`, advisory locks), `CREATE FUNCTION` (`SECURITY DEFINER`, `SET`), `session_replication_role`, `ALTER TABLE` (`NOT VALID`, `VALIDATE CONSTRAINT`), error codes appendix (class `23`, `40P01`, `42P01`, `42501`).
- Earlier lessons: [64](64_reconciliation_state_reconstruction.md), [42](42_locking_deadlocks.md), [49](49_injection_secure_functions_encryption.md), [52](52_migrations_operations_troubleshooting.md), [66](66_capstone_multitenant_saas.md).
- General double-entry bookkeeping texts for the accounting vocabulary; I did not consult or quote any in this lesson.

---

## Appendix A — Scripts (verbatim)

Order to rebuild: create the three roles (`fin_owner`, `fin_app`, `fin_audit`, all `NOLOGIN`; as superuser), then A.1, A.2, A.3, A.4 (seed, about 2 minutes), then run A.5–A.9 as needed. In the lab the files were run with `psql -h /tmp -p 5433 -U postgres -X -d meridian -f FILE`.

### A.1 `01_schema.sql` — schema, constraints, trigger functions

```sql
-- Capstone 3: double-entry ledger. PostgreSQL 16.
CREATE ROLE fin_owner NOLOGIN;
CREATE ROLE fin_app   NOLOGIN;     -- the payment application
CREATE ROLE fin_audit NOLOGIN;     -- read-only auditors

CREATE SCHEMA fin AUTHORIZATION fin_owner;
SET search_path = fin, public;
SET ROLE fin_owner;

CREATE TABLE account (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind     text    NOT NULL CHECK (kind IN ('wallet','fees','external')),
  owner    text    NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  UNIQUE (id, currency)                      -- target of the composite foreign keys below
);

CREATE TABLE account_balance (
  account_id  bigint        PRIMARY KEY,
  currency    char(3)       NOT NULL,
  balance     numeric(18,2) NOT NULL DEFAULT 0,
  min_balance numeric(18,2) NOT NULL DEFAULT 0,
  version     bigint        NOT NULL DEFAULT 0,
  FOREIGN KEY (account_id, currency) REFERENCES account (id, currency),
  CONSTRAINT balance_not_below_minimum CHECK (balance >= min_balance)
);

CREATE TABLE journal_entry (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind            text        NOT NULL CHECK (kind IN ('deposit','transfer','reversal')),
  initiator       bigint      NOT NULL REFERENCES account (id),
  counterparty    bigint      REFERENCES account (id),
  amount          numeric(18,2) NOT NULL CHECK (amount > 0),     -- the requested amount (fee excluded)
  idempotency_key text        NOT NULL,
  reverses        bigint      UNIQUE REFERENCES journal_entry (id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (initiator, idempotency_key),
  CONSTRAINT reversal_has_target CHECK ((kind = 'reversal') = (reverses IS NOT NULL))
);

-- signed lines: positive credits the account, negative debits it
CREATE TABLE ledger_line (
  entry_id   bigint        NOT NULL REFERENCES journal_entry (id),
  line_no    int           NOT NULL,
  account_id bigint        NOT NULL,
  currency   char(3)       NOT NULL,
  amount     numeric(18,2) NOT NULL CHECK (amount <> 0),
  PRIMARY KEY (entry_id, line_no),
  FOREIGN KEY (account_id, currency) REFERENCES account (id, currency)   -- a line must carry its account's currency
);
CREATE INDEX ledger_line_account ON ledger_line (account_id, entry_id);

-- 1. the ledger is append-only
CREATE FUNCTION immutable_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only (use a reversal)', TG_TABLE_NAME USING ERRCODE = 'FN110'; END $$;
CREATE TRIGGER ledger_line_immutable BEFORE UPDATE OR DELETE ON ledger_line  FOR EACH ROW EXECUTE FUNCTION immutable_guard();
CREATE TRIGGER journal_entry_immutable BEFORE UPDATE OR DELETE ON journal_entry FOR EACH ROW EXECUTE FUNCTION immutable_guard();

-- 2. every entry balances to zero, in a single currency; checked at COMMIT (deferred), so lines may be inserted one by one
CREATE FUNCTION entry_balanced() RETURNS trigger LANGUAGE plpgsql SET search_path = fin, pg_temp AS $$
DECLARE v_sum numeric; v_cur int;
BEGIN
  SELECT sum(amount), count(DISTINCT currency) INTO v_sum, v_cur FROM ledger_line WHERE entry_id = NEW.entry_id;
  IF v_cur > 1 THEN RAISE EXCEPTION 'entry % mixes currencies', NEW.entry_id USING ERRCODE = 'FN002'; END IF;
  IF v_sum <> 0 THEN RAISE EXCEPTION 'entry % does not balance (sum %)', NEW.entry_id, v_sum USING ERRCODE = 'FN001'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_line_balanced AFTER INSERT ON ledger_line
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION entry_balanced();

-- 3. the balance row follows the lines (so a direct insert of lines cannot desynchronise it)
CREATE FUNCTION apply_line() RETURNS trigger LANGUAGE plpgsql SET search_path = fin, pg_temp AS $$
BEGIN
  UPDATE account_balance SET balance = balance + NEW.amount, version = version + 1 WHERE account_id = NEW.account_id;
  RETURN NULL;
END $$;
CREATE TRIGGER ledger_line_apply AFTER INSERT ON ledger_line FOR EACH ROW EXECUTE FUNCTION apply_line();

RESET ROLE;
```

### A.2 `02_functions.sql` — `fee_for`, `deposit`, `transfer`, `reverse_entry`, `reconcile`

```sql
SET search_path = fin, public;
SET ROLE fin_owner;

-- Custom SQLSTATEs: FN001 entry not balanced, FN002 mixed currencies, FN110 ledger append-only,
-- FN010 bad request (amount, same account), FN012 unknown or incompatible account, FN014 idempotency key reused with other parameters,
-- FN020 insufficient funds, FN021 already reversed, FN022 not reversible
CREATE FUNCTION fee_for(p_amount numeric) RETURNS numeric LANGUAGE sql IMMUTABLE
AS $$ SELECT greatest(0.10, round(p_amount * 0.0125, 2)) $$;

CREATE FUNCTION deposit(p_account bigint, p_amount numeric, p_key text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = fin, pg_temp AS $$
DECLARE v_cur char(3); v_ext bigint; v_id bigint; v_old record;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN RAISE EXCEPTION 'invalid amount' USING ERRCODE = 'FN010'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('dep:' || p_account || ':' || p_key, 0));
  SELECT * INTO v_old FROM journal_entry WHERE initiator = p_account AND idempotency_key = p_key;
  IF FOUND THEN
    IF v_old.kind <> 'deposit' OR v_old.amount <> p_amount THEN RAISE EXCEPTION 'idempotency key reused with different parameters' USING ERRCODE = 'FN014'; END IF;
    RETURN v_old.id;
  END IF;
  SELECT currency INTO v_cur FROM account WHERE id = p_account AND kind = 'wallet';
  IF NOT FOUND THEN RAISE EXCEPTION 'account % is not a wallet', p_account USING ERRCODE = 'FN012'; END IF;
  SELECT id INTO v_ext FROM account WHERE kind = 'external' AND currency = v_cur;
  PERFORM 1 FROM account_balance WHERE account_id IN (p_account, v_ext) ORDER BY account_id FOR UPDATE;
  INSERT INTO journal_entry (kind, initiator, amount, idempotency_key) VALUES ('deposit', p_account, p_amount, p_key) RETURNING id INTO v_id;
  INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
  SELECT v_id, row_number() OVER (ORDER BY account_id), account_id, v_cur, amt
  FROM (VALUES (v_ext, -p_amount), (p_account, p_amount)) x (account_id, amt);
  RETURN v_id;
END $$;

CREATE FUNCTION transfer(p_from bigint, p_to bigint, p_amount numeric, p_key text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = fin, pg_temp AS $$
DECLARE v_cur char(3); v_cur2 char(3); v_fees bigint; v_fee numeric; v_id bigint; v_old record; v_bal numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) OR p_from = p_to THEN
    RAISE EXCEPTION 'invalid request' USING ERRCODE = 'FN010';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('xfer:' || p_from || ':' || p_key, 0));
  SELECT * INTO v_old FROM journal_entry WHERE initiator = p_from AND idempotency_key = p_key;
  IF FOUND THEN
    IF v_old.kind <> 'transfer' OR v_old.counterparty <> p_to OR v_old.amount <> p_amount THEN
      RAISE EXCEPTION 'idempotency key reused with different parameters' USING ERRCODE = 'FN014';
    END IF;
    RETURN v_old.id;
  END IF;
  SELECT currency INTO v_cur  FROM account WHERE id = p_from AND kind = 'wallet';
  SELECT currency INTO v_cur2 FROM account WHERE id = p_to   AND kind = 'wallet';
  IF v_cur IS NULL OR v_cur2 IS NULL OR v_cur <> v_cur2 THEN RAISE EXCEPTION 'unknown or incompatible accounts' USING ERRCODE = 'FN012'; END IF;
  SELECT id INTO v_fees FROM account WHERE kind = 'fees' AND currency = v_cur;
  v_fee := fee_for(p_amount);
  -- lock the three balance rows in ONE fixed order (account id): two opposite transfers can never wait for each other
  PERFORM 1 FROM account_balance WHERE account_id IN (p_from, p_to, v_fees) ORDER BY account_id FOR UPDATE;
  SELECT balance INTO v_bal FROM account_balance WHERE account_id = p_from;
  IF v_bal < p_amount + v_fee THEN RAISE EXCEPTION 'insufficient funds' USING ERRCODE = 'FN020'; END IF;
  INSERT INTO journal_entry (kind, initiator, counterparty, amount, idempotency_key) VALUES ('transfer', p_from, p_to, p_amount, p_key) RETURNING id INTO v_id;
  INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
  SELECT v_id, row_number() OVER (ORDER BY account_id), account_id, v_cur, amt
  FROM (VALUES (p_from, -(p_amount + v_fee)), (p_to, p_amount), (v_fees, v_fee)) x (account_id, amt);
  RETURN v_id;
END $$;

-- reverse_entry: a compensating entry; the original is never touched. Only transfers can be reversed.
CREATE FUNCTION reverse_entry(p_entry bigint, p_key text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = fin, pg_temp AS $$
DECLARE o journal_entry; v_id bigint; v_old record; v_bal numeric; v_acc bigint[];
BEGIN
  SELECT * INTO o FROM journal_entry WHERE id = p_entry;
  IF NOT FOUND THEN RAISE EXCEPTION 'entry % not found', p_entry USING ERRCODE = 'FN012'; END IF;
  IF o.kind <> 'transfer' THEN RAISE EXCEPTION 'only transfers can be reversed' USING ERRCODE = 'FN022'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('rev:' || p_entry, 0));
  SELECT * INTO v_old FROM journal_entry WHERE reverses = p_entry;
  IF FOUND THEN
    IF v_old.initiator = o.initiator AND v_old.idempotency_key = p_key THEN RETURN v_old.id; END IF;
    RAISE EXCEPTION 'entry % is already reversed', p_entry USING ERRCODE = 'FN021';
  END IF;
  SELECT array_agg(DISTINCT account_id) INTO v_acc FROM ledger_line WHERE entry_id = p_entry;
  PERFORM 1 FROM account_balance WHERE account_id = ANY (v_acc) ORDER BY account_id FOR UPDATE;
  -- policy: a reversal never overdraws anyone; if the payee has spent the money the reversal is refused
  IF EXISTS (SELECT 1 FROM ledger_line l JOIN account_balance b ON b.account_id = l.account_id
             WHERE l.entry_id = p_entry AND b.balance - l.amount < b.min_balance) THEN
    RAISE EXCEPTION 'insufficient funds to reverse' USING ERRCODE = 'FN020';
  END IF;
  INSERT INTO journal_entry (kind, initiator, counterparty, amount, idempotency_key, reverses)
  VALUES ('reversal', o.initiator, o.counterparty, o.amount, p_key, p_entry) RETURNING id INTO v_id;
  INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
  SELECT v_id, line_no, account_id, currency, -amount FROM ledger_line WHERE entry_id = p_entry ORDER BY account_id;
  RETURN v_id;
END $$;

-- reconciliation: accounts whose balance row differs from the sum of their lines
CREATE FUNCTION reconcile() RETURNS TABLE (account_id bigint, balance numeric, ledger_sum numeric)
LANGUAGE sql STABLE SET search_path = fin, pg_temp AS $$
  SELECT b.account_id, b.balance, coalesce(s.total, 0)
  FROM account_balance b LEFT JOIN (SELECT l.account_id, sum(l.amount) AS total FROM ledger_line l GROUP BY 1) s ON s.account_id = b.account_id
  WHERE b.balance <> coalesce(s.total, 0)
$$;

RESET ROLE;
```

### A.3 `03_security.sql` — privileges (roles are created first, as superuser)

```sql
SET search_path = fin, public;
GRANT USAGE ON SCHEMA fin TO fin_app, fin_audit;
GRANT SELECT ON account, account_balance, journal_entry, ledger_line TO fin_app, fin_audit;
REVOKE ALL ON FUNCTION deposit(bigint, numeric, text), transfer(bigint, bigint, numeric, text), reverse_entry(bigint, text), reconcile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION deposit(bigint, numeric, text), transfer(bigint, bigint, numeric, text), reverse_entry(bigint, text), fee_for(numeric) TO fin_app;
GRANT EXECUTE ON FUNCTION reconcile(), fee_for(numeric) TO fin_audit;
```

### A.4 `04_seed.sql` — synthetic data (triggers disabled during the load)

```sql
-- Seed (superuser). Triggers on ledger_line are disabled while loading (the per-row checks would dominate the load);
-- every invariant is re-verified set-based afterwards.
SET search_path = fin, public;
SELECT setseed(0.67);
ALTER TABLE ledger_line DISABLE TRIGGER USER;
ALTER TABLE journal_entry DISABLE TRIGGER USER;

INSERT INTO account (kind, owner, currency) VALUES ('external','external USD','USD'), ('fees','fees USD','USD'), ('external','external EUR','EUR'), ('fees','fees EUR','EUR');
INSERT INTO account (kind, owner, currency)
SELECT 'wallet', 'customer ' || g, CASE WHEN g % 100 = 0 THEN 'EUR' ELSE 'USD' END FROM generate_series(1, 10000) g;

CREATE TEMP TABLE w AS
SELECT a.id AS account_id, a.currency, row_number() OVER (PARTITION BY a.currency ORDER BY a.id) - 1 AS n,
       count(*) OVER (PARTITION BY a.currency) AS cnt
FROM account a WHERE a.kind = 'wallet';

-- 10,000 deposits (entries 1..10000)
CREATE TEMP TABLE dep AS
SELECT row_number() OVER (ORDER BY account_id) AS id, account_id, currency, round((2000 + random() * 8000)::numeric, 2) AS amt FROM w;
INSERT INTO journal_entry (id, kind, initiator, amount, idempotency_key, created_at) OVERRIDING SYSTEM VALUE
SELECT id, 'deposit', account_id, amt, 'seed-dep-' || id, timestamptz '2024-01-01+00' + id * interval '90 seconds' FROM dep;
INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
SELECT d.id, 1, (SELECT id FROM account WHERE kind = 'external' AND currency = d.currency), d.currency, -d.amt FROM dep d
UNION ALL SELECT d.id, 2, d.account_id, d.currency, d.amt FROM dep d;

-- 300,000 transfers (entries 10001..310000); 3,000 of them in EUR
CREATE TEMP TABLE xf AS
SELECT 10000 + row_number() OVER () AS id, s.currency, p.account_id AS payer, q.account_id AS payee,
       round((1 + random() * 19)::numeric, 2) AS amt
FROM (SELECT g, CASE WHEN g <= 3000 THEN 'EUR' ELSE 'USD' END AS currency FROM generate_series(1, 300000) g) s
JOIN LATERAL (SELECT cnt, floor(random() * cnt)::int AS pn, random() AS r FROM w WHERE w.currency = s.currency LIMIT 1) c ON true
JOIN w p ON p.currency = s.currency AND p.n = c.pn
JOIN w q ON q.currency = s.currency AND q.n = (c.pn + 1 + floor(c.r * (c.cnt - 1))::int) % c.cnt;
INSERT INTO journal_entry (id, kind, initiator, counterparty, amount, idempotency_key, created_at) OVERRIDING SYSTEM VALUE
SELECT id, 'transfer', payer, payee, amt, 'seed-xf-' || id, timestamptz '2024-01-01+00' + id * interval '90 seconds' FROM xf;
INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
SELECT x.id, 1, x.payer, x.currency, -(x.amt + fee_for(x.amt)) FROM xf x
UNION ALL SELECT x.id, 2, x.payee, x.currency, x.amt FROM xf x
UNION ALL SELECT x.id, 3, (SELECT id FROM account WHERE kind = 'fees' AND currency = x.currency), x.currency, fee_for(x.amt) FROM xf x;

-- 3,000 reversals of distinct transfers (entries 310001..313000)
CREATE TEMP TABLE rv AS
SELECT 310000 + row_number() OVER () AS id, t.id AS target FROM (SELECT id FROM xf ORDER BY random() LIMIT 3000) t;
INSERT INTO journal_entry (id, kind, initiator, counterparty, amount, idempotency_key, reverses, created_at) OVERRIDING SYSTEM VALUE
SELECT r.id, 'reversal', j.initiator, j.counterparty, j.amount, 'seed-rv-' || r.id, r.target, timestamptz '2024-01-01+00' + r.id * interval '90 seconds'
FROM rv r JOIN journal_entry j ON j.id = r.target;
INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount)
SELECT r.id, l.line_no, l.account_id, l.currency, -l.amount FROM rv r JOIN ledger_line l ON l.entry_id = r.target;

SELECT setval(pg_get_serial_sequence('fin.journal_entry', 'id'), 313000);

INSERT INTO account_balance (account_id, currency, balance, min_balance)
SELECT a.id, a.currency, coalesce(s.total, 0), CASE WHEN a.kind = 'external' THEN -999999999999.99 ELSE 0 END
FROM account a LEFT JOIN (SELECT account_id, sum(amount) AS total FROM ledger_line GROUP BY 1) s ON s.account_id = a.id;

ALTER TABLE ledger_line ENABLE TRIGGER USER;
ALTER TABLE journal_entry ENABLE TRIGGER USER;
VACUUM (ANALYZE) ledger_line; VACUUM (ANALYZE) journal_entry; VACUUM (ANALYZE) account_balance;
```

### A.5 `05_tests.sql` — the 48-test suite (rolled back)

```sql
-- Capstone 3 tests: one transaction, rolled back at the end.
\set ON_ERROR_STOP off
BEGIN;
SET search_path = fin, public;
CREATE TEMP TABLE results (n serial, name text, ok boolean, detail text);
GRANT ALL ON results TO PUBLIC;
GRANT USAGE ON SEQUENCE results_n_seq TO PUBLIC;
CREATE FUNCTION pg_temp.check_(p_name text, p_ok boolean, p_detail text DEFAULT NULL) RETURNS void
  LANGUAGE sql AS $$ INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, coalesce(p_ok, false), p_detail) $$;
CREATE FUNCTION pg_temp.expect_err(p_name text, p_stmt text, p_state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'no error raised');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, SQLSTATE = p_state, 'got ' || SQLSTATE || ' expected ' || p_state);
END $$;
CREATE FUNCTION pg_temp.expect_ok(p_name text, p_stmt text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_stmt;
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, true, NULL);
EXCEPTION WHEN OTHERS THEN
  INSERT INTO pg_temp.results (name, ok, detail) VALUES (p_name, false, 'raised ' || SQLSTATE || ': ' || SQLERRM);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check_(text, boolean, text), pg_temp.expect_err(text, text, text), pg_temp.expect_ok(text, text) TO PUBLIC;

SELECT id AS a  FROM account WHERE owner = 'customer 1'   \gset
SELECT id AS b  FROM account WHERE owner = 'customer 2'   \gset
SELECT id AS c  FROM account WHERE owner = 'customer 3'   \gset
SELECT id AS e  FROM account WHERE owner = 'customer 100' \gset
SELECT balance AS a0 FROM account_balance WHERE account_id = :a \gset
SELECT balance AS b0 FROM account_balance WHERE account_id = :b \gset
SELECT balance AS f0 FROM account_balance WHERE account_id = 2 \gset
SELECT target AS rtarget FROM (SELECT reverses AS target FROM journal_entry WHERE reverses IS NOT NULL LIMIT 1) x \gset

-- ---------- constraints (deferred triggers made immediate so they fire inside the test) ----------
SET CONSTRAINTS ALL IMMEDIATE;
SELECT pg_temp.expect_err('C01 a zero line is rejected', format($$INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount) VALUES (1, 98, %s, 'USD', 0)$$, :a), '23514');
SELECT pg_temp.expect_err('C02 a line must carry its account''s currency', format($$INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount) VALUES (1, 98, %s, 'EUR', 5)$$, :a), '23503');
SELECT pg_temp.expect_err('C03 an unbalanced entry is rejected (FN001)', format($$WITH e AS (INSERT INTO journal_entry (kind, initiator, counterparty, amount, idempotency_key) VALUES ('transfer', %1$s, %2$s, 5, 'c03') RETURNING id)
  INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount) SELECT id, 1, %1$s, 'USD', -5 FROM e UNION ALL SELECT id, 2, %2$s, 'USD', 6 FROM e$$, :a, :b), 'FN001');
SELECT pg_temp.expect_err('C04 an entry cannot mix currencies (FN002)', format($$WITH e AS (INSERT INTO journal_entry (kind, initiator, counterparty, amount, idempotency_key) VALUES ('transfer', %1$s, %2$s, 5, 'c04') RETURNING id)
  INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount) SELECT id, 1, %1$s, 'USD', -5 FROM e UNION ALL SELECT id, 2, %2$s, 'EUR', 5 FROM e$$, :a, :e), 'FN002');
SET CONSTRAINTS ALL DEFERRED;
SELECT pg_temp.expect_err('C05 a ledger line cannot be updated', $$UPDATE ledger_line SET amount = amount WHERE entry_id = 1 AND line_no = 1$$, 'FN110');
SELECT pg_temp.expect_err('C06 a journal entry cannot be deleted', $$DELETE FROM journal_entry WHERE id = 1$$, 'FN110');
SELECT pg_temp.expect_err('C07 a balance cannot go below its minimum', format($$UPDATE account_balance SET balance = -1 WHERE account_id = %s$$, :a), '23514');
SELECT pg_temp.expect_err('C08 an idempotency key is unique per initiator', $$INSERT INTO journal_entry (kind, initiator, amount, idempotency_key) SELECT kind, initiator, amount, idempotency_key FROM journal_entry WHERE id = 1$$, '23505');
SELECT pg_temp.expect_err('C09 an entry can be reversed only once (unique)', format($$INSERT INTO journal_entry (kind, initiator, amount, idempotency_key, reverses) SELECT 'reversal', initiator, amount, 'c09', id FROM journal_entry WHERE id = %s$$, :rtarget), '23505');
SELECT pg_temp.expect_err('C10 a reversal must name its target', format($$INSERT INTO journal_entry (kind, initiator, amount, idempotency_key) VALUES ('reversal', %s, 1, 'c10')$$, :a), '23514');

-- ---------- transfer ----------
SELECT transfer(:a, :b, 30.00, 'k1') AS t1 \gset
SELECT balance AS a1 FROM account_balance WHERE account_id = :a \gset
SELECT balance AS b1 FROM account_balance WHERE account_id = :b \gset
SELECT balance AS f1 FROM account_balance WHERE account_id = 2 \gset
SELECT pg_temp.check_('F01 transfer moves amount and fee (30.00 + 0.38 fee)', :a1 = :a0 - 30.38 AND :b1 = :b0 + 30 AND :f1 = :f0 + 0.38, format('%s %s %s', :a1 - :a0, :b1 - :b0, :f1 - :f0));
SELECT pg_temp.check_('F02 the entry has 3 lines and sums to zero', (SELECT count(*) = 3 AND sum(amount) = 0 FROM ledger_line WHERE entry_id = :t1));
SELECT pg_temp.check_('F03 fee policy: 30.00 -> 0.38, 10.00 -> 0.13 (half away from zero), 1.00 and 0.40 -> 0.10 minimum, 1000 -> 12.50',
  fee_for(30) = 0.38 AND fee_for(10) = 0.13 AND fee_for(1) = 0.10 AND fee_for(0.40) = 0.10 AND fee_for(1000) = 12.50);
SELECT transfer(:a, :b, 30.00, 'k1') AS t1b \gset
SELECT pg_temp.check_('F04 retry with the same key returns the same entry and moves nothing',
  :t1b = :t1 AND (SELECT balance FROM account_balance WHERE account_id = :a) = :a1 AND (SELECT count(*) FROM journal_entry WHERE idempotency_key = 'k1') = 1);
SELECT pg_temp.expect_err('F05 the same key with another amount is refused (FN014)', format($$SELECT transfer(%s, %s, 31.00, 'k1')$$, :a, :b), 'FN014');
SELECT pg_temp.expect_err('F06 the same key with another payee is refused (FN014)', format($$SELECT transfer(%s, %s, 30.00, 'k1')$$, :a, :c), 'FN014');
SELECT pg_temp.expect_err('F07 insufficient funds (FN020)', format($$SELECT transfer(%s, %s, 999999.00, 'k3')$$, :a, :b), 'FN020');
SELECT pg_temp.check_('F08 a refused transfer leaves no entry and no balance change',
  NOT EXISTS (SELECT 1 FROM journal_entry WHERE idempotency_key = 'k3') AND (SELECT balance FROM account_balance WHERE account_id = :a) = :a1);
SELECT pg_temp.expect_err('F09 cross-currency transfer refused (FN012)', format($$SELECT transfer(%s, %s, 5.00, 'k4')$$, :a, :e), 'FN012');
SELECT pg_temp.expect_err('F10 transfer to oneself refused (FN010)', format($$SELECT transfer(%1$s, %1$s, 5.00, 'k5')$$, :a), 'FN010');
SELECT pg_temp.expect_err('F11 a third decimal is refused (FN010)', format($$SELECT transfer(%s, %s, 5.001, 'k6')$$, :a, :b), 'FN010');
SELECT pg_temp.expect_err('F12 zero and negative amounts are refused (FN010)', format($$SELECT transfer(%s, %s, -5.00, 'k7')$$, :a, :b), 'FN010');
SELECT pg_temp.expect_err('F13 an unknown account is refused (FN012)', format($$SELECT transfer(%s, 99999999, 5.00, 'k8')$$, :a), 'FN012');
SELECT pg_temp.expect_err('F14 an external account cannot be a payer (FN012)', format($$SELECT transfer(1, %s, 5.00, 'k9')$$, :a), 'FN012');
SELECT deposit(:a, 50.00, 'd1') AS d1 \gset
SELECT deposit(:a, 50.00, 'd1') AS d1b \gset
SELECT pg_temp.check_('F15 deposit credits the wallet once, retries return the same entry', :d1 = :d1b AND (SELECT balance FROM account_balance WHERE account_id = :a) = :a1 + 50);
SELECT pg_temp.expect_err('F16 deposit to a non-wallet refused (FN012)', $$SELECT deposit(2, 5.00, 'd2')$$, 'FN012');

-- ---------- reversal ----------
SELECT reverse_entry(:t1, 'r1') AS r1 \gset
SELECT pg_temp.check_('R01 a reversal restores payer, payee and fees account',
  (SELECT balance FROM account_balance WHERE account_id = :a) = :a0 + 50 AND (SELECT balance FROM account_balance WHERE account_id = :b) = :b0 AND (SELECT balance FROM account_balance WHERE account_id = 2) = :f0);
SELECT pg_temp.check_('R02 the original entry is untouched and the reversal negates it',
  (SELECT count(*) = 3 AND sum(amount) = 0 FROM ledger_line WHERE entry_id = :t1)
  AND NOT EXISTS (SELECT 1 FROM ledger_line o JOIN ledger_line r ON r.entry_id = :r1 AND r.line_no = o.line_no WHERE o.entry_id = :t1 AND (r.amount <> -o.amount OR r.account_id <> o.account_id)));
SELECT reverse_entry(:t1, 'r1') AS r1b \gset
SELECT pg_temp.check_('R03 retrying the reversal with the same key returns the same entry', :r1b = :r1);
SELECT pg_temp.expect_err('R04 a second reversal with another key is refused (FN021)', format($$SELECT reverse_entry(%s, 'r2')$$, :t1), 'FN021');
SELECT pg_temp.expect_err('R05 a deposit cannot be reversed (FN022)', format($$SELECT reverse_entry(%s, 'r3')$$, :d1), 'FN022');
SELECT transfer(:a, :b, 100.00, 'k10') AS t2 \gset
SELECT trunc((balance - 50) / 1.0125, 2) AS spend FROM account_balance WHERE account_id = :b \gset
SELECT transfer(:b, :c, :spend, 'k11');
SELECT pg_temp.expect_err('R06 a reversal is refused when the payee has spent the money (FN020)', format($$SELECT reverse_entry(%s, 'r4')$$, :t2), 'FN020');

-- ---------- the functions must not depend on the caller's search_path ----------
-- the deferred balance trigger fires at COMMIT under the CALLER's search_path, so the transfer runs in deferred mode
-- and the check is forced afterwards, from a session whose search_path does not contain fin
SET LOCAL search_path = public;
SELECT pg_temp.expect_ok('X01 transfer works when fin is not in the caller''s search_path', format($$SELECT fin.transfer(%s, %s, 2.00, 'x01')$$, :c, :b));
SELECT pg_temp.expect_ok('X02 the deferred balance check runs correctly from that search_path', 'SET CONSTRAINTS ALL IMMEDIATE');
SET CONSTRAINTS ALL DEFERRED;
SELECT count(*) AS x01_entries FROM fin.journal_entry WHERE idempotency_key = 'x01' \gset
SELECT count(*) AS x01_recon FROM fin.reconcile() \gset
SET LOCAL search_path = fin, public;
SELECT pg_temp.check_('X03 the entry exists and reconcile() works from another search_path', :x01_entries = 1 AND :x01_recon = 0);

-- ---------- privileges ----------
SET LOCAL ROLE fin_app;
SELECT pg_temp.expect_err('S01 the application cannot insert ledger lines', format($$INSERT INTO ledger_line (entry_id, line_no, account_id, currency, amount) VALUES (1, 97, %s, 'USD', 1)$$, :a), '42501');
SELECT pg_temp.expect_err('S02 the application cannot update balances', format($$UPDATE account_balance SET balance = 0 WHERE account_id = %s$$, :a), '42501');
SELECT pg_temp.expect_err('S03 the application cannot delete entries', $$DELETE FROM journal_entry$$, '42501');
SELECT pg_temp.expect_err('S04 the application cannot call reconcile()', $$SELECT * FROM reconcile()$$, '42501');
SELECT transfer(:c, :b, 5.00, 'k12') AS t3 \gset
RESET ROLE;
SELECT pg_temp.check_('S05 the application can transfer through the function', :t3 IS NOT NULL);
SET LOCAL ROLE fin_audit;
SELECT count(*) AS audit_sees FROM journal_entry WHERE id <= 10 \gset
SELECT count(*) AS recon FROM reconcile() \gset
SELECT pg_temp.expect_err('S06 the auditor cannot move money', format($$SELECT transfer(%s, %s, 1.00, 'k13')$$, :a, :b), '42501');
RESET ROLE;
SELECT pg_temp.check_('S07 the auditor can read the ledger and run reconcile() (0 differences)', :audit_sees = 10 AND :recon = 0);

-- ---------- invariants over all data (including everything above) ----------
SELECT pg_temp.check_('I01 every entry balances to zero in one currency', NOT EXISTS (SELECT 1 FROM ledger_line GROUP BY entry_id HAVING sum(amount) <> 0 OR count(DISTINCT currency) > 1));
SELECT pg_temp.check_('I02 every balance equals the sum of its lines (reconcile() is empty)', NOT EXISTS (SELECT 1 FROM reconcile()));
SELECT pg_temp.check_('I03 the global sum of lines is zero per currency', NOT EXISTS (SELECT 1 FROM ledger_line GROUP BY currency HAVING sum(amount) <> 0));
SELECT pg_temp.check_('I04 no wallet is below zero', NOT EXISTS (SELECT 1 FROM account_balance b JOIN account a ON a.id = b.account_id WHERE a.kind = 'wallet' AND b.balance < 0));
SELECT pg_temp.check_('I05 every reversal negates its original, line by line', NOT EXISTS (SELECT 1 FROM journal_entry r JOIN ledger_line rl ON rl.entry_id = r.id LEFT JOIN ledger_line ol ON ol.entry_id = r.reverses AND ol.line_no = rl.line_no WHERE r.kind = 'reversal' AND (ol.amount IS NULL OR ol.amount <> -rl.amount OR ol.account_id <> rl.account_id)));
SELECT pg_temp.check_('I06 every transfer has exactly one fee line (to a fees account) equal to fee_for(amount)', NOT EXISTS (SELECT 1 FROM journal_entry e WHERE e.kind = 'transfer' AND (SELECT count(*) FROM ledger_line f JOIN account a ON a.id = f.account_id AND a.kind = 'fees' WHERE f.entry_id = e.id) <> 1) AND NOT EXISTS (SELECT 1 FROM journal_entry e JOIN ledger_line f ON f.entry_id = e.id JOIN account a ON a.id = f.account_id AND a.kind = 'fees' WHERE e.kind = 'transfer' AND f.amount <> fee_for(e.amount)));

SELECT n, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE detail END AS detail FROM results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed, count(*) AS total FROM results;
ROLLBACK;
```

### A.6 `07_concurrency.sh` — experiments A–D

```bash
#!/bin/bash
# Needs schema fin seeded. Each session writes its own output file; results are counted afterwards.
S="psql -h /tmp -p 5433 -U postgres -X -At -d meridian"
summ() { for f in "$1"/*; do if grep -q 'ERROR' "$f"; then grep -m1 'ERROR' "$f" | sed -E 's/^ERROR: +//'; else echo "OK"; fi; done | sort | uniq -c | sed -E 's/^ +//'; }
acct() { $S -c "select id from fin.account where owner='customer $1'"; }

echo "== A. overdraft race: one wallet with exactly 100.00, 10 sessions each transfer 30.00 (fee 0.38) to a different payee"
$S -q -c "INSERT INTO fin.account (kind, owner, currency) VALUES ('wallet','race wallet','USD'); INSERT INTO fin.account_balance (account_id, currency, balance, min_balance) SELECT id,'USD',0,0 FROM fin.account WHERE owner='race wallet'"
RW=$($S -c "select id from fin.account where owner='race wallet'")
$S -q -c "SET ROLE fin_app; SELECT fin.deposit($RW, 100.00, 'race-dep')"
rm -rf oa; mkdir oa
for i in $(seq 1 10); do P=$(acct $((10+i))); $S -c "SET ROLE fin_app; SELECT fin.transfer($RW, $P, 30.00, 'race-$i')" > oa/$i 2>&1 & done; wait
summ oa
$S -c "select 'race wallet balance after|' || balance from fin.account_balance where account_id=$RW"

echo "== B. idempotency: 8 sessions, same payer and key, 25.00"
rm -rf ob; mkdir ob; P=$(acct 40)
for i in $(seq 1 8); do $S -c "SET ROLE fin_app; SELECT fin.transfer($(acct 41), $P, 25.00, 'dup-key')" > ob/$i 2>&1 & done; wait
for f in ob/*; do grep -E '^[0-9]+$' $f; done | sort | uniq -c | sed -E 's/^ +/distinct ids returned: /'
$S -c "select 'entries with that key|' || count(*) from fin.journal_entry where idempotency_key='dup-key'"

echo "== C. conservation stress: 20 sessions x 40 random transfers among 12 hot accounts (customers 21..32)"
rm -rf oc; mkdir oc
cat > /tmp/cap3/stress.sql <<'SQL'
SET ROLE fin_app;
DO $$
DECLARE ids bigint[]; i int; a bigint; b bigint; ok int := 0; insuf int := 0; dl int := 0; other int := 0;
BEGIN
  SELECT array_agg(id ORDER BY id) INTO ids FROM fin.account WHERE owner IN (SELECT 'customer ' || g FROM generate_series(21, 32) g);
  FOR i IN 1..40 LOOP
    a := ids[1 + floor(random() * 12)::int]; b := ids[1 + floor(random() * 12)::int];
    IF a = b THEN CONTINUE; END IF;
    BEGIN
      PERFORM fin.transfer(a, b, round((1 + random() * 59)::numeric, 2), 'stress-' || pg_backend_pid() || '-' || i);
      ok := ok + 1;
    EXCEPTION WHEN SQLSTATE 'FN020' THEN insuf := insuf + 1;
              WHEN deadlock_detected THEN dl := dl + 1;
              WHEN OTHERS THEN other := other + 1;
    END;
  END LOOP;
  RAISE NOTICE 'ok=% insufficient=% deadlock=% other=%', ok, insuf, dl, other;
END $$;
SQL
for i in $(seq 1 20); do $S -f /tmp/cap3/stress.sql > oc/$i 2>&1 & done; wait
cat oc/* | grep -o "ok=.*" | awk '{split($1,a,"=");split($2,b,"=");split($3,c,"=");split($4,d,"="); ok+=a[2]; ins+=b[2]; dl+=c[2]; ot+=d[2]} END {print "totals over 20 sessions: succeeded " ok ", insufficient funds " ins ", deadlocks " dl ", other errors " ot}'
$S <<'SQL'
select 'reconcile() differences|' || count(*) from fin.reconcile();
select 'global sum of lines by currency|' || string_agg(currency||':'||s, ', ') from (select currency, sum(amount) s from fin.ledger_line group by 1 order by 1) x;
select 'unbalanced entries|' || count(*) from (select entry_id from fin.ledger_line group by 1 having sum(amount)<>0) x;
select 'wallets below zero|' || count(*) from fin.account_balance b join fin.account a on a.id=b.account_id where a.kind='wallet' and b.balance<0;
select 'stress entries committed|' || count(*) from fin.journal_entry where idempotency_key like 'stress-%';
SQL

echo "== D. deadlocks: opposite transfers A->B and B->A at the same time, 5 pairs"
$S -q <<'SQL'
SET ROLE fin_owner;
SQL
python3 - <<'PY'
import re
f=open('/tmp/cap3/02_functions.sql').read()
fn=f[f.index("CREATE FUNCTION transfer("):f.index("-- reverse_entry:")]
a="  PERFORM 1 FROM account_balance WHERE account_id IN (p_from, p_to, v_fees) ORDER BY account_id FOR UPDATE;\n"
assert a in fn
fn=fn.replace(a,"  PERFORM 1 FROM account_balance WHERE account_id = p_from FOR UPDATE;\n  PERFORM pg_sleep(0.3);   -- widen the window so the two sessions interleave\n  PERFORM 1 FROM account_balance WHERE account_id IN (p_to, v_fees) ORDER BY account_id FOR UPDATE;\n")
fn=fn.replace("CREATE FUNCTION transfer(","CREATE FUNCTION fin.transfer_unordered(",1)
open('/tmp/cap3/unordered.sql','w').write("SET search_path = fin, public;\nSET ROLE fin_owner;\n"+fn+"\nGRANT EXECUTE ON FUNCTION fin.transfer_unordered(bigint,bigint,numeric,text) TO fin_app;\nRESET ROLE;\n")
PY
$S -q -f /tmp/cap3/unordered.sql
for variant in transfer_unordered transfer; do
  rm -rf od; mkdir od
  for p in 1 2 3 4 5; do
    X=$(acct $((50+2*p))); Y=$(acct $((51+2*p)))
    $S -c "SET ROLE fin_app; SELECT fin.$variant($X, $Y, 10.00, '$variant-$p-xy')" > od/$p-xy 2>&1 &
    $S -c "SET ROLE fin_app; SELECT fin.$variant($Y, $X, 10.00, '$variant-$p-yx')" > od/$p-yx 2>&1 &
  done; wait
  echo "-- $variant: 10 sessions (5 opposite pairs)"; summ od
done
$S -q -c "DROP FUNCTION fin.transfer_unordered(bigint,bigint,numeric,text)"
$S -c "select 'reconcile() differences at the end|' || count(*) from fin.reconcile()"
rm -rf oa ob oc od stress.sql
```

### A.7 `09_queries.sql` — Q1–Q7

```sql
SET search_path = fin, public;
SET max_parallel_workers_per_gather = 0;
SELECT id AS a FROM account WHERE owner = 'customer 1' \gset
\set E 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)'
\echo '=== Q1 statement: last 20 lines of one account with the running balance after each line'
:E SELECT l.entry_id, e.kind, e.created_at, l.amount,
          b.balance - coalesce(sum(l.amount) OVER (ORDER BY l.entry_id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS balance_after
   FROM ledger_line l JOIN journal_entry e ON e.id = l.entry_id JOIN account_balance b ON b.account_id = l.account_id
   WHERE l.account_id = :a ORDER BY l.entry_id DESC LIMIT 20;
\echo '=== Q2 balance of one account as of 2024-06-30 (sum of lines up to then), plain index (account_id, entry_id)'
:E SELECT sum(l.amount) FROM ledger_line l JOIN journal_entry e ON e.id = l.entry_id WHERE l.account_id = :a AND e.created_at <= timestamptz '2024-06-30+00';
\echo '=== Q2b same, after adding a covering index (account_id, entry_id) INCLUDE (amount)'
CREATE INDEX ledger_line_account_cover ON ledger_line (account_id, entry_id) INCLUDE (amount);
VACUUM ledger_line;
:E SELECT sum(l.amount) FROM ledger_line l JOIN journal_entry e ON e.id = l.entry_id WHERE l.account_id = :a AND e.created_at <= timestamptz '2024-06-30+00';
SELECT pg_size_pretty(pg_relation_size('ledger_line_account')) AS plain_index, pg_size_pretty(pg_relation_size('ledger_line_account_cover')) AS covering_index;
DROP INDEX ledger_line_account_cover;
\echo '=== Q3 trial balance: all lines by currency (must be zero)'
:E SELECT currency, sum(amount), count(*) FROM ledger_line GROUP BY 1;
\echo '=== Q4 reconciliation: every balance against the sum of its lines'
:E SELECT * FROM reconcile();
\echo '=== Q5 daily transfer count and fee income (day in America/Bogota)'
:E SELECT (e.created_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) AS transfers, sum(l.amount) AS fees
   FROM journal_entry e JOIN ledger_line l ON l.entry_id = e.id JOIN account a ON a.id = l.account_id AND a.kind = 'fees'
   WHERE e.kind = 'transfer' GROUP BY 1 ORDER BY 1 LIMIT 5;
\echo '=== Q6 top 5 payers by money sent in the last 30 days of data'
:E SELECT initiator, sum(amount) AS sent FROM journal_entry
   WHERE kind = 'transfer' AND created_at > (SELECT max(created_at) FROM journal_entry) - interval '30 days'
   GROUP BY 1 ORDER BY 2 DESC LIMIT 5;
\echo '=== Q7 one entry with its lines and account owners'
:E SELECT e.id, e.kind, l.line_no, a.owner, l.amount FROM journal_entry e JOIN ledger_line l ON l.entry_id = e.id JOIN account a ON a.id = l.account_id WHERE e.id = 150000 ORDER BY l.line_no;
```

### A.7b `09b_q5.sql` — Q5 diagnostic and Q5c

```sql
SET search_path = fin, public;
SET max_parallel_workers_per_gather = 0;
\echo '=== Q5 with nested loops disabled for this session (diagnostic only)'
SET enable_nestloop = off;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT (e.created_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) AS transfers, sum(l.amount) AS fees
FROM journal_entry e JOIN ledger_line l ON l.entry_id = e.id JOIN account a ON a.id = l.account_id AND a.kind = 'fees'
WHERE e.kind = 'transfer' GROUP BY 1 ORDER BY 1 LIMIT 5;
RESET enable_nestloop;
\echo '=== Q5c the same question without joining the 2 fees accounts through 300,000 lookups: fee per transfer is fee_for(amount)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT (created_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) AS transfers, sum(fee_for(amount)) AS fees
FROM journal_entry WHERE kind = 'transfer' GROUP BY 1 ORDER BY 1 LIMIT 5;
\echo '=== do the two agree for the first 5 days?'
SELECT (e.created_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) AS transfers, sum(l.amount) AS fees
FROM journal_entry e JOIN ledger_line l ON l.entry_id = e.id JOIN account a ON a.id = l.account_id AND a.kind = 'fees'
WHERE e.kind = 'transfer' GROUP BY 1 ORDER BY 1 LIMIT 5;
SELECT (created_at AT TIME ZONE 'America/Bogota')::date AS day, count(*) AS transfers, sum(fee_for(amount)) AS fees
FROM journal_entry WHERE kind = 'transfer' GROUP BY 1 ORDER BY 1 LIMIT 5;
```

### A.8 `10_migration.sql` — migration demo

```sql
-- Capstone 3 migration demo (superuser). The ledger is append-only, so even a backfill needs a deliberate, narrow bypass.
SET search_path = fin, public;
SELECT relfilenode AS rf0, pg_relation_size('journal_entry') AS sz0 FROM pg_class WHERE oid = 'fin.journal_entry'::regclass \gset
\echo '--- 1. add a nullable column to the entry table: no rewrite'
ALTER TABLE journal_entry ADD COLUMN memo text;
SELECT (relfilenode = :rf0) AS same_relfilenode, (pg_relation_size('journal_entry') = :sz0) AS same_size FROM pg_class WHERE oid = 'fin.journal_entry'::regclass;
\echo '--- 2. add a denormalised column to the ledger and try to backfill it: the append-only trigger refuses'
ALTER TABLE ledger_line ADD COLUMN entry_kind text;
SELECT pg_relation_size('ledger_line') AS lsz0 \gset
UPDATE ledger_line SET entry_kind = 'x' WHERE entry_id = 1;
\echo '--- 3. controlled backfill: per batch, in ONE transaction, bypass all user triggers (superuser only) for these statements'
CREATE TEMP TABLE bf_log (lo bigint, rows_updated bigint);
CREATE PROCEDURE pg_temp.backfill() LANGUAGE plpgsql AS $$
DECLARE lo bigint := 0; hi bigint; mx bigint; n bigint;
BEGIN
  SELECT max(id) INTO mx FROM fin.journal_entry;
  WHILE lo < mx LOOP
    hi := lo + 25000;
    SET LOCAL session_replication_role = replica;
    UPDATE fin.ledger_line l SET entry_kind = e.kind FROM fin.journal_entry e
    WHERE l.entry_id = e.id AND e.id > lo AND e.id <= hi AND l.entry_kind IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    INSERT INTO bf_log VALUES (lo, n);
    COMMIT;
    lo := hi;
  END LOOP;
END $$;
CALL pg_temp.backfill();
SELECT count(*) AS batches, sum(rows_updated) AS rows_updated, max(rows_updated) AS largest_batch FROM bf_log;
SELECT count(*) AS still_null FROM ledger_line WHERE entry_kind IS NULL;
SELECT pg_size_pretty(:lsz0::bigint) AS heap_before, pg_size_pretty(pg_relation_size('ledger_line')) AS heap_after;
SHOW session_replication_role;
\echo '--- 3b. the ledger is still sound after the bypass'
SELECT count(*) AS reconcile_differences FROM reconcile();
SELECT count(*) AS unbalanced_entries FROM (SELECT entry_id FROM ledger_line GROUP BY 1 HAVING sum(amount) <> 0) x;
SELECT count(*) AS wrong_kind FROM ledger_line l JOIN journal_entry e ON e.id = l.entry_id WHERE l.entry_kind IS DISTINCT FROM e.kind;
\echo '--- 4. constraint without a long lock'
ALTER TABLE ledger_line ADD CONSTRAINT ledger_line_kind_ck CHECK (entry_kind IN ('deposit','transfer','reversal')) NOT VALID;
ALTER TABLE ledger_line VALIDATE CONSTRAINT ledger_line_kind_ck;
SELECT convalidated FROM pg_constraint WHERE conname = 'ledger_line_kind_ck';
\echo '--- 5. HAZARD (rolled back): contract too early. NOT NULL before the functions fill the column'
BEGIN;
ALTER TABLE ledger_line ALTER COLUMN entry_kind SET NOT NULL;
SELECT fin.transfer(5, 6, 1.00, 'migration-hazard');
ROLLBACK;
```

### A.9 `11_integrity_audit.sql` — nightly audit

```sql
-- Ledger integrity audit. Each section returns rows only when something is wrong (or needs a human decision).
SET search_path = fin, public;
\echo '--- 1. entries that do not balance, or mix currencies'
SELECT entry_id, sum(amount) AS total, count(DISTINCT currency) AS currencies FROM ledger_line GROUP BY entry_id HAVING sum(amount) <> 0 OR count(DISTINCT currency) > 1;
\echo '--- 2. balances that differ from the sum of their lines'
SELECT * FROM reconcile();
\echo '--- 3. reversals that do not negate their original, or originals reversed more than once'
SELECT r.id AS reversal, r.reverses FROM journal_entry r JOIN ledger_line rl ON rl.entry_id = r.id
LEFT JOIN ledger_line ol ON ol.entry_id = r.reverses AND ol.line_no = rl.line_no
WHERE r.kind = 'reversal' AND (ol.amount IS NULL OR ol.amount <> -rl.amount OR ol.account_id <> rl.account_id)
UNION ALL SELECT min(id), reverses FROM journal_entry WHERE reverses IS NOT NULL GROUP BY reverses HAVING count(*) > 1;
\echo '--- 4. ledger tables WITHOUT the append-only trigger'
SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'fin'::regnamespace AND c.relname IN ('ledger_line', 'journal_entry')
AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgfoid = 'fin.immutable_guard()'::regprocedure AND t.tgenabled <> 'D' AND (t.tgtype & 16 = 16 OR t.tgtype & 8 = 8));
\echo '--- 5. functions in fin WITHOUT a pinned search_path (each needs a human decision: is it pure?)'
SELECT p.proname, p.prosecdef AS security_definer FROM pg_proc p
WHERE p.pronamespace = 'fin'::regnamespace AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%') ORDER BY 1;
\echo '--- 6. SECURITY DEFINER functions executable by PUBLIC'
SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'fin'::regnamespace AND p.prosecdef AND has_function_privilege('public', p.oid, 'EXECUTE');
\echo '--- 7. roles other than the owner holding write privileges on ledger tables'
SELECT grantee, table_name, string_agg(privilege_type, ',') AS privileges FROM information_schema.role_table_grants
WHERE table_schema = 'fin' AND grantee <> 'fin_owner' AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE') GROUP BY 1, 2;
```
