---
layout: default
title: "Lesson 41 — MVCC and Tuple Visibility in PostgreSQL"
---

# Lesson 41 — MVCC and Tuple Visibility in PostgreSQL

**Module 15 — Concurrency** · Lesson 2 of 4
**Prerequisites:** [Lesson 30](30_index_fundamentals_btree.md) (heap pages, `ctid`), [Lesson 33](33_index_maintenance_bloat.md) (dead tuples, HOT), [Lesson 38](38_transactions_acid.md) (transaction ids), [Lesson 39](39_transaction_design.md) (long snapshots), [Lesson 40](40_anomalies_isolation_levels.md) (isolation levels).
**Next:** Lesson 42 — Locks, SELECT FOR UPDATE/SHARE, Deadlocks and Contention (see [roadmap](00_roadmap.md)).

**Scope:** **multiversion concurrency control (MVCC)** as PostgreSQL implements it: row versions in the heap; the system columns `xmin`, `xmax`, `cmin`, `ctid`; what `INSERT`, `UPDATE`, `DELETE`, `ROLLBACK` and row locks do to a tuple header (inspected with `pageinspect`); **snapshots** and the visibility rule; **hint bits**; when a snapshot is taken at each isolation level; why **index-only scans** need the visibility map and why `count(*)` must check visibility; and what `VACUUM` does to the versions. Lock modes and queues are Lesson 42; vacuum and autovacuum tuning are Lesson 45; WAL is Lesson 44.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs:** every output below was **produced on PostgreSQL 16.15** in a scratch schema `k` that I dropped afterwards (Meridian tables were not touched). Transaction ids (4279, 4281 …) are from my run and **will differ on your machine**. `pageinspect` bit tests use the flag values from PostgreSQL's source header `htup_details.h` (listed in section 3); I verified each by seeing it change as expected, not by reading the header at run time. Autovacuum was disabled on the small test tables so that nothing cleaned them behind my back. I make no timing claims.

---

## 0. Retrieval warm-up

1. In Lesson 33, what is a **dead tuple**, and what does `HOT` avoid?
2. In Lesson 38, when does a transaction get a transaction id?
3. In Lesson 39, what did an old snapshot do to `n_dead_tup` after a `VACUUM`?
4. In Lesson 40, at what moment does a `READ COMMITTED` statement see data? (Answer in 5.)

## 1. The idea

**MVCC:** instead of overwriting a row, PostgreSQL writes a **new version** and keeps the old one until no transaction can still need it. Each transaction reads with a **snapshot** that decides which versions it may see. Consequence: **readers do not block writers and writers do not block readers** (ordinary `SELECT` takes no row locks; Lesson 42).

The price: dead versions pile up until `VACUUM` removes them (Lesson 33, 39, 45).

## 2. System columns

Every table has hidden columns you can select explicitly:

| Column | Meaning |
|---|---|
| `xmin` | id of the transaction that **created** this row version |
| `xmax` | id of the transaction that **deleted or locked** it (0 if none) |
| `cmin`/`cmax` | command number inside the creating (or deleting) transaction |
| `ctid` | physical location `(page, line pointer)` of this version |

Observed: inserting two rows in one transaction gave both `xmin = 4279`, `xmax = 0`, `ctid = (0,1)` and `(0,2)`.

Within one transaction, `cmin` counted statements: after two inserts in a block I saw `cmin = 0` for the first row and `cmin = 1` for the second. Its purpose (documented) is to let a statement tell its own earlier commands' changes from its own current command's; I only showed the counter, not that behaviour.

## 3. Reading a tuple header with `pageinspect`

```sql
CREATE EXTENSION IF NOT EXISTS pageinspect;   -- needs superuser or trusted setup (Lesson 46)
SELECT lp, t_xmin, t_xmax, t_ctid, t_infomask, t_infomask2
FROM heap_page_items(get_raw_page('k.m', 0));
```

Bits I used (source: `htup_details.h`, **[PG]** internal and subject to change):

| Mask | Meaning |
|---|---|
| `t_infomask & 256` | `HEAP_XMIN_COMMITTED` (hint) |
| `& 512` | `HEAP_XMIN_INVALID` (hint: inserter aborted) |
| `& 1024` | `HEAP_XMAX_COMMITTED` (hint) |
| `& 2048` | `HEAP_XMAX_INVALID` (no valid xmax, or deleter aborted) |
| `& 128` | `HEAP_XMAX_LOCK_ONLY` (xmax is only a row lock) |
| `& 64` | `HEAP_XMAX_EXCL_LOCK` |
| `t_infomask2 & 16384` | `HEAP_HOT_UPDATED` |
| `t_infomask2 & 32768` | `HEAP_ONLY_TUPLE` |

## 4. What each command does to the heap

Table `k.m(id, v)` with rows `1/'a'` and `2/'b'` inserted by transaction 4279.

### 4.1 UPDATE writes a new version

`UPDATE k.m SET v = 'a2' WHERE id = 1` (transaction 4281). Query result: row 1 now had `ctid = (0,3)`, `xmin = 4281`; row 2 unchanged. In the page:

| lp | t_xmin | t_xmax | t_ctid | note |
|---|---|---|---|---|
| 1 | 4279 | **4281** | (0,3) | old version, `HOT_UPDATED` set, xmax committed |
| 2 | 4279 | 0 | (0,2) | untouched |
| 3 | **4281** | 0 | (0,3) | new version, `HEAP_ONLY_TUPLE` set |

The old version's `t_ctid` points to the new one: a **version chain**. Because `v` is not indexed, this was a **HOT** update (Lesson 33): the index needed no new entry.

### 4.2 DELETE sets `xmax`; ROLLBACK leaves it, flagged invalid

In a block: `DELETE FROM k.m WHERE id = 2`, then `ROLLBACK`. After the rollback, row 2 was visible again, still with `xmax = 4282` stored in the header, but with `HEAP_XMAX_INVALID` set (**true**, observed after a read). So the stale `xmax` of an aborted deleter is **ignored**, not erased.

### 4.3 Row locks also use `xmax`

`SELECT ... FROM k.m WHERE id = 2 FOR UPDATE` in an open block put that transaction's id in `t_xmax` of row 2 with `HEAP_XMAX_LOCK_ONLY` and `HEAP_XMAX_EXCL_LOCK` both **set**. `FOR NO KEY UPDATE` showed the same two bits in my test; I did not look for any bit that distinguishes the two. A lock needs no separate lock table entry per row: it lives in the row (Lesson 42).

### 4.4 INSERT then ROLLBACK

An aborted insert leaves a dead tuple whose `xmin` never committed; readers ignore it until `VACUUM` reclaims it (Lesson 33). Not shown separately here.

## 5. Snapshots and the visibility rule

A snapshot is three things: `xmin` (oldest still-running transaction), `xmax` (first transaction id **not yet** completed; everything ≥ it is invisible) and `xip` (running ids between them). `pg_current_snapshot()` prints `xmin:xmax:xip`.

**Simplified visibility rule [PG, documented]:** a version is visible if its `xmin` committed **before** my snapshot (and is not in the in-progress set), and its `xmax` is either unset/aborted, or not visible to my snapshot. Plus special cases for my own changes (that is what `cmin` is for).

**Observed:**

- With another session's transaction **open and holding an uncommitted insert**, my snapshot printed `4289:4289:` (nothing in `xip`; the open transaction had id 4289, which is **≥ xmax**, so invisible), and its row was not counted.
- A different arrangement: session A opened a transaction with id **4294** and inserted row 30; then session B inserted row 31 in autocommit; my snapshot printed **`4294:4296:4294`** (A's id appears in `xip`). I saw row **31** but not row **30**. After A committed, a new query returned **both**.

**Commit status** lives in a separate structure (`pg_xact`), which is why the visibility check needs to look up each xid. `pg_xact_status(xid8)` returned `committed` for the xmin of an old row.

### 5.1 Hint bits

Checking commit status for every row on every read would be costly, so the first reader that finds out writes the answer into the tuple header. Observed: right after `INSERT` + commit (no select yet), `xmin_committed` was **false** (`HEAP_XMIN_COMMITTED` clear); after one `SELECT * FROM k.h`, it was **true**. So an ordinary `SELECT` can **dirty a page** (documented; I did not measure the I/O consequences).

### 5.2 When is the snapshot taken?

| Level | Snapshot |
|---|---|
| `READ COMMITTED` | at the start of **each statement** (Lesson 40: 100 → 101) |
| `REPEATABLE READ` / `SERIALIZABLE` | once, at the **first query** of the transaction |

I tested the second row: a session did `BEGIN ISOLATION LEVEL REPEATABLE READ`, then waited 2 seconds with **no query** (psql's `\! sleep`), then counted rows; a different session inserted a row during the wait. The count included the new row (**5**, versus 4 before). A variant where the session ran `SELECT count(*)` **before** the insert did **not** see the insert in a later count in the same transaction (3 and 3). So the snapshot is **not** taken at `BEGIN`; it is taken at the first query. (A first test of mine used `pg_sleep` as the delay and was wrong: `pg_sleep` is a query and took the snapshot. I discarded it.)

## 6. Visibility and indexes

An index entry says "a version with this key may exist at this `ctid`". It does **not** say whether *you* may see that version. So a plain index scan must **visit the heap** to check visibility.

**Index-only scans** can skip the heap for pages that the **visibility map** marks all-visible. Observed on a 20,000-row table with a primary key on `id`:

| State | Plan | Heap Fetches | Shared buffer hits (top plan node) |
|---|---|---|---|
| after load, before `VACUUM` | Bitmap Heap Scan + Bitmap Index Scan | n/a | 9 |
| after `VACUUM` | Index Only Scan | **0** | **5** |
| after `UPDATE ... WHERE id <= 500` (non-indexed column) | Index Only Scan | **1178** | **1008** |

So the same query went from 5 buffers to 1,008 once the updated pages lost their all-visible bits. I did not investigate why the fetch count (1,178) exceeds the 1,000 rows returned, so I make no claim about it. `pg_class.relallvisible` still showed 89 of 89 pages right after the update: it is a statistic refreshed by vacuum/analyze, not a live value.

**Consequence for `count(*)`:** the engine must check visibility of each row version, so `count(*)` over a large table reads the table (or an index with a good visibility map) and has no stored shortcut (Lesson 34/35). `pg_class.reltuples` is only an estimate.

## 7. What VACUUM does

After `VACUUM k.m`, the page showed:

| lp | lp_flags | t_xmin | t_xmax | t_ctid |
|---|---|---|---|---|
| 1 | **2** (redirect) | empty | empty | empty |
| 2 | 1 (normal) | 4279 | 4286 (stale lock id) | (0,2) |
| 3 | 1 (normal) | 4281 | 0 | (0,3) |

The dead old version's storage was reclaimed and its line pointer became a **redirect** to the live version at `lp 3` (so indexes that pointed at `lp 1` still work).

Space: a `k.big` table of 20,000 rows was **91 pages**; after `UPDATE k.big SET pad = 'z'` of every row it was **180 pages**; after `VACUUM` it was still **180 pages**. Plain `VACUUM` makes space reusable **inside** the file; it generally does not shrink it (documented; `VACUUM FULL` rewrites the table with an exclusive lock, Lesson 45). The old versions' space is free for later inserts and updates, not returned to the operating system in my test.

Vacuum can only remove versions **no snapshot can still see** (Lesson 39: 2,000 dead tuples stayed while a snapshot was open).

## 8. Wraparound, briefly

Transaction ids are 32-bit counters that wrap, so old rows must eventually be **frozen** by vacuum. `pg_current_xact_id()` returns a 64-bit `xid8` that includes an epoch (documented). I did not test freezing or wraparound in this lesson (Lesson 45).

## 9. Meridian applications

- **`orders` (200,000 rows):** an `UPDATE orders SET status = ...` creates new versions; if `status` is indexed, HOT is lost (Lesson 33). Check with `n_tup_hot_upd`.
- **Reporting on a replica or a short read-only snapshot:** keeps `backend_xmin` young (Lesson 39).
- **Counting:** `SELECT count(*) FROM orders` is a scan; a maintained counter table or an estimate is a design choice (Lesson 43).
- **Index-only scans** on `customers (id)`-style lookups benefit from regular vacuuming (section 6).

## 10. Hands-on

**10.1** Insert two rows and select `ctid, xmin, xmax`.
**10.2** `UPDATE` one and compare `ctid`/`xmin`; read the page with `heap_page_items`.
**10.3** `DELETE` in a block, `ROLLBACK`, and inspect `t_xmax` and the invalid bit.
**10.4** Take `FOR UPDATE` and inspect the lock bits.
**10.5** Read the hint bit before and after the first `SELECT`.
**10.6** Print `pg_current_snapshot()` while another transaction is open.
**10.7** Show that a `REPEATABLE READ` transaction takes its snapshot at the first query.
**10.8** Compare buffers of an index-only scan before and after an `UPDATE`.
**10.9** `VACUUM` and re-read the page; note `lp_flags`.

## 11. Incorrect examples

```sql
-- 1. Treating ctid as an identifier
SELECT ctid FROM k.m WHERE id = 1;   -- store it and use it later
```
`ctid` changes on every update (4.1: `(0,1)` then `(0,3)`). Use a key.

```sql
-- 2. "My SELECT cannot write"
```
Hint bits (5.1) mean a read can dirty a page.

```sql
-- 3. Waiting after BEGIN to "pin" the data version
BEGIN ISOLATION LEVEL REPEATABLE READ;  -- snapshot is NOT taken yet
```
It is taken at the first query (5.2).

```sql
-- 4. Using xmin/xmax as business data
SELECT * FROM orders WHERE xmin::text::bigint > 100000;
```
Ids wrap and are internal.

```sql
-- 5. Expecting VACUUM to shrink the file
VACUUM big;   -- pages_after_vacuum: 180, same as before
```
It frees space for reuse; `VACUUM FULL` or other rewrites return it.

## 12. Common misconceptions

- "Updates change the row in place": they write a new version (4.1).
- "A delete removes the row": it sets `xmax`; removal happens in vacuum.
- "`xmax = 0` means unlocked and `xmax != 0` means deleted": `xmax` can be a lock, or an aborted deleter's id (4.2, 4.3).
- "`count(*)` is free": no stored count; visibility must be checked (6).
- "Snapshots are taken at BEGIN": not at `REPEATABLE READ` (5.2).

## 13. Performance and security implications

- Heavy updates produce dead versions and bloat; HOT updates reduce index growth (Lesson 33).
- Old snapshots block cleanup (Lesson 39) and also keep index-only scans from staying cheap (I observed the effect of *updates*, not of old snapshots on the visibility map).
- `pageinspect` shows raw data, including deleted values; restrict it to administrators (Lesson 48). Dead tuples may contain data you believed deleted until vacuum runs, and backups include them.

## 14. Connections

- Lesson 30 (heap pages, `ctid`) · Lesson 33 (bloat, HOT) · Lesson 34/35 (visibility in plans, index-only scans) · Lesson 38 (xids) · Lesson 39 (long snapshots) · Lesson 40 (isolation) · Lesson 42 (row locks in `xmax`) · Lesson 43 (counters, optimistic patterns) · Lesson 44 (WAL) · Lesson 45 (vacuum, freezing, TOAST) · Lesson 46 (extensions) · Lesson 48 (privileges).

## 15. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- **B1.** What do `xmin` and `xmax` mean?
- **B2.** What does `UPDATE` do to the old row version?
- **B3.** Why does a plain `SELECT` not block a writer?

**Predict the output**
- **P1.** A table has one row inserted by transaction 100. Transaction 101 updates it. What are the `xmin` values of the two versions, and the old version's `xmax`?
- **P2.** A `READ COMMITTED` statement starts, then another session commits an insert, then the statement finishes. Is the new row in the result? Why?
- **P3.** A `REPEATABLE READ` transaction does `BEGIN`, waits, then runs its first query. Another session committed a row during the wait. Does it see it?

**Query correction**
- **Q1.** `SELECT ctid FROM t WHERE ...` is stored as the row's "address" in another table. What goes wrong?
- **Q2.** `SELECT count(*) FROM big` is run every second for a dashboard. Suggest two alternatives.
- **Q3.** `WHERE xmax = 0` is used to find "undeleted" rows. Why is it wrong?

**Intermediate (lab)**
- **I1.** Reproduce 4.1 on a scratch table and draw the version chain from the `t_ctid` values.
- **I2.** Reproduce the hint bit change (5.1).
- **I3.** Reproduce the index-only scan table in section 6 on your machine; report your own numbers.

**Advanced**
- **A1.** Explain why an index with a non-HOT update must add an entry, and what that does to a covering index scan.
- **A2.** Design a test that shows the snapshot `xip` list contains a running transaction below `xmax`.

**Debugging**
- **D1.** A table is 5 GB and `VACUUM` runs, but its size does not shrink. Is this a bug? What do you check?
- **D2.** A long report on `REPEATABLE READ` makes an index-only scan slow on another session. Explain two possible mechanisms and which one I actually measured here.

**Interview**
- **V1.** Explain MVCC in PostgreSQL in one minute.
- **V2.** Why can `count(*)` be slow, and what are the alternatives?

<details markdown="1">
<summary>Solutions (try the exercises first)</summary>

**B1.** `xmin`: creating transaction id; `xmax`: deleting or locking transaction id (0 if none).
**B2.** It keeps it and sets its `xmax` to the updater; the new version has `xmin` = updater; the old `t_ctid` points to the new (observed).
**B3.** Readers use a snapshot and take no row locks; old versions stay readable.
**P1.** Old `xmin` 100, new `xmin` 101, old `xmax` 101 (pattern observed).
**P2.** No: the statement's snapshot was taken at its start (Lesson 40, 5.2).
**P3.** Yes: the snapshot is taken at the first query (observed: 5 vs 4).
**Q1.** `ctid` changes after updates and vacuum; use the primary key.
**Q2.** A maintained counter (Lesson 43) or `reltuples` for an estimate; label it approximate.
**Q3.** `xmax` can be a lock or an aborted deleter's id (4.2, 4.3).
**I1.** Expect the old version's `t_ctid` to point to the new one.
**I2.** Expect false then true.
**I3.** Expect similar behaviour (0 fetches after vacuum, many after an update); numbers will differ.
**A1.** A non-HOT update creates a new index entry per index; the index-only scan then needs the visibility check for the pages with changes (observed effect on buffers after the update; the HOT/non-HOT distinction I did not isolate here).
**A2.** Do what 5 does: open transaction A and write, then commit a later autocommit write in B, then print the snapshot.
**D1.** Not a bug; plain vacuum reuses space in place (observed 180 → 180); check dead tuples, then consider `VACUUM FULL` or a rewrite (Lesson 45), and what is holding the snapshot.
**D2.** (a) The held snapshot prevents vacuum from cleaning and updating visibility; (b) the updates themselves clear visibility-map bits. I measured (b) only.
**V1.** Row versions with `xmin`/`xmax`; snapshots decide visibility; readers don't block writers; vacuum removes dead versions.
**V2.** Visibility checks require scanning; alternatives: counter table, estimate, or an index-only scan on a vacuumed table.

</details>

## 16. Interview preparation

**Q1. "How does PostgreSQL implement MVCC?"** Versions in the heap, `xmin`/`xmax`, snapshots, vacuum. *Evaluates:* core understanding.
**Q2. "What happens physically on an UPDATE?"** New tuple, old `xmax` set, `t_ctid` chain, HOT if possible. *Evaluates:* internals.
**Q3. "What is a hint bit?"** Cached commit status in the tuple header; reads can dirty pages. *Evaluates:* detail.
**Q4. "When is the snapshot taken?"** Per statement at read committed; at the first query at repeatable read. *Evaluates:* precision.
**Q5. "Why do index-only scans sometimes touch the heap?"** Visibility map not all-visible. *Evaluates:* index and MVCC link.
**Q6. "Why doesn't a plain VACUUM shrink the file?"** It reuses space inside; observed 180 → 180 pages. *Evaluates:* operations.
**Q7. "Where are row locks stored?"** In the tuple's `xmax` with lock bits (observed). *Evaluates:* lock design.

## 17. Practical challenge

On a scratch schema, write a **version viewer** for a small table:

1. Create `t(id int primary key, note text)` with autovacuum off and insert five rows in one transaction.
2. Perform: an update (HOT), a delete that is rolled back, a committed delete, and a `FOR UPDATE` in an open session.
3. Produce one query over `heap_page_items(get_raw_page(...))` that outputs, per line pointer, a **plain-English status** (`live`, `dead (deleted)`, `old version of <lp>`, `aborted delete ignored`, `locked`) using the bits in section 3.
4. Run it before and after `VACUUM`, and explain each difference.
5. Add a note about what `pageinspect` can **not** tell you (for example whether a given session can see a version).

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**Ran in this lesson:** each ingredient separately: insert, HOT update and chain, aborted delete with the invalid bit, `FOR UPDATE` bits, hint bits, vacuum redirect. **Not run:** the combined five-row scenario, the status-classifying query, and the committed-delete case (its post-vacuum line pointer flags were not observed here). Your classification should use: `t_ctid <> (page, lp)` with `HOT_UPDATED` for an old version; `XMAX_INVALID` for aborted; `LOCK_ONLY` for locked; `XMAX_COMMITTED` without lock-only for deleted; and `lp_flags` 2 as redirect, 3 as dead, 0 as unused (flag values are from the source and documented for `heap_page_items`; I observed only `1` and `2`). Visibility for a particular session depends on its snapshot and cannot be read from the page alone.

</details>

## 18. Key takeaways

- An `UPDATE` wrote a new version (`ctid (0,1)` → `(0,3)`); the old one got `xmax` and a `t_ctid` pointer; with no indexed column changed it was a HOT update.
- A rolled-back delete leaves the `xmax` in place, flagged invalid; row locks also live in `xmax` with lock-only and exclusive bits.
- Snapshot `xmin:xmax:xip` (e.g. `4294:4296:4294`) decides visibility: I saw row 31 but not the in-progress row 30.
- Hint bits are written by the first reader (false → true after one `SELECT`).
- `REPEATABLE READ` takes its snapshot at the **first query**, not at `BEGIN`.
- An index-only scan went from 0 heap fetches and 5 buffers to 1,178 fetches and 1,008 buffers after updates cleared visibility.
- `VACUUM` turned the dead version into a redirect and kept the file at 180 pages.

## 19. References

- MVCC introduction and transaction isolation: <https://www.postgresql.org/docs/current/mvcc-intro.html>, <https://www.postgresql.org/docs/current/transaction-iso.html>
- System columns: <https://www.postgresql.org/docs/current/ddl-system-columns.html>
- Database page layout and heap tuple header: <https://www.postgresql.org/docs/current/storage-page-layout.html>
- `pageinspect`: <https://www.postgresql.org/docs/current/pageinspect.html>
- Transaction id and snapshot functions (`pg_current_snapshot`, `pg_xact_status`): <https://www.postgresql.org/docs/current/functions-info.html>
- Routine vacuuming, visibility map, wraparound: <https://www.postgresql.org/docs/current/routine-vacuuming.html>, <https://www.postgresql.org/docs/current/storage-vm.html>
- Heap-only tuples (HOT): <https://www.postgresql.org/docs/current/storage-hot.html>
- Index-only scans: <https://www.postgresql.org/docs/current/indexes-index-only-scans.html>
