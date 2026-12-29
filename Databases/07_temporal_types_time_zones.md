---
layout: default
title: "Lesson 07 — DATE, TIME, TIMESTAMP, TIMESTAMPTZ, INTERVAL and Time Zone Pitfalls"
---

# Lesson 07 — DATE, TIME, TIMESTAMP, TIMESTAMPTZ, INTERVAL and Time Zone Pitfalls

**Module 3 — Data Types and Type Systems** · Lesson 2 of 3
**Prerequisites:** Lessons [05](05_select_expressions_functions.md) (casts, `now()`), [06](06_numeric_text_boolean_types.md) (types as domains). Run Meridian v1 fresh.
**Next:** Lesson 08 — UUID, JSON/JSONB, Arrays, Enums, Binary and Custom Types; Coercion (see [roadmap](00_roadmap.md)).

**Scope:** PostgreSQL's temporal types and their exact semantics, time zones and `AT TIME ZONE`, DST and calendar arithmetic, intervals, current-time functions, input/output formats, range-query patterns, and the standard bugs. Index/partitioning strategies for time-series come in later modules.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

---

## 0. Retrieval warm-up

1. What is the difference between `numeric(10,2)` and `float8` for money, and which collation setting affects index order? (Lesson 06)
2. In a transaction, does `now()` advance? (Lesson 05)
3. `WHERE ts BETWEEN a AND b`: inclusive or exclusive at each end? What bug does that suggest for timestamps?
4. Why is casting a column in `WHERE` an index risk? (Lesson 05)

## 1. Intuition

"Time" in software is three different things that people constantly mix:

1. **An instant**: a single point on the universal timeline ("the payment was captured at this moment"). Everyone agrees on it regardless of where they live.
2. **A civil (wall-clock) time**: what a clock on a wall in some place shows ("the shop opens at 09:00"; "the meeting is on 2026-03-30 at 10:00 in Madrid"). It only identifies an instant **given a time zone and its rules**, and those rules are made by governments and change.
3. **A duration or calendar offset**: "30 minutes", "one month", "two business days". Some are fixed lengths of time; some (day, month) depend on the calendar and the zone.

Every temporal bug comes from storing one of these as another. PostgreSQL gives you separate types for each; the discipline is choosing correctly.

## 2. The types

| Type | Stores | Size | Resolution / range note |
|---|---|---|---|
| `date` | A calendar date | 4 bytes | Day; roughly 4713 BC to 5874897 AD |
| `time [without time zone]` | A time of day | 8 bytes | Microsecond; `00:00:00` to `24:00:00` |
| `timetz` (`time with time zone`) | Time + zone offset | 12 bytes | **Discouraged by the PostgreSQL docs**: a bare offset without a date is ambiguous under DST |
| `timestamp [without time zone]` | A wall-clock reading, **no zone** | 8 bytes | Microsecond |
| `timestamptz` (`timestamp with time zone`) | **An instant** | 8 bytes | Microsecond |
| `interval` | A duration with months, days and microseconds components | 16 bytes | |

Fractional-second precision can be limited: `timestamptz(3)` rounds to milliseconds (0–6 digits).

### 2.1 The most misunderstood fact

**`timestamptz` does not store a time zone.** It stores an *instant* (internally an offset from a fixed UTC epoch). Zone information in the input is used to compute the instant and then **discarded**. On output, the instant is rendered in the **session's `TimeZone` setting**. `timestamp` (without zone) stores exactly the digits it was given and attaches no meaning.

```sql
SET TIME ZONE 'UTC';
SELECT '2024-06-01 12:00:00+00'::timestamptz AS t;     -- 2024-06-01 12:00:00+00

SET TIME ZONE 'America/Bogota';
SELECT '2024-06-01 12:00:00+00'::timestamptz AS t;     -- 2024-06-01 07:00:00-05   (same instant, rendered in -05)

SELECT '2024-06-01 12:00:00'::timestamptz AS t;        -- 2024-06-01 12:00:00-05   (no offset in input -> interpreted in the session zone: a DIFFERENT instant, 17:00 UTC)
```
Three consequences:

- The same stored value looks different to sessions with different `TimeZone`; that is *by design*.
- Input without an explicit offset is interpreted in the **session zone**, so the meaning of a bare string depends on session configuration. Always send explicit offsets or set the zone deliberately in your connection.
- You **cannot** recover "which zone the user was in" from a `timestamptz`. If that matters (e.g., "show the local time at which the user booked"), store the zone name in a separate column.

### 2.2 Which type for what

| Fact | Type | Why |
|---|---|---|
| Something that happened (`created_at`, payment captured, log time) | **`timestamptz`** | An instant: unambiguous, comparable, sortable across zones |
| A calendar date (birthday, hire date, due date, invoice date) | **`date`** | No time-of-day, no zone. `hired_on` is a `date` for this reason |
| Time of day (opening hours) | `time` | No date, no zone |
| A **future local appointment** ("every Monday 09:00 in Madrid", "2026-03-30 10:00 Madrid") | `timestamp` (or `date` + `time`) **plus an IANA zone name column** | Government rules may change before the event; store the *intent* (local time + zone) and compute the instant when needed |
| Durations / offsets | `interval` | Calendar-aware components |
| Elapsed time between two instants | `interval` from subtraction, or `extract(epoch from ...)` seconds | |

The widely repeated advice is correct: **use `timestamptz` for instants; use `timestamp` without zone only when you truly mean civil time.** PostgreSQL's own "Don't Do This" wiki page lists `timestamp` without time zone and `timetz` as things to avoid for ordinary instant data.

## 3. Time zones in PostgreSQL

- Zones come from the **IANA time zone database** (names like `America/Bogota`, `Europe/Madrid`). PostgreSQL uses its own copy or the system's, depending on how it was built; **government rule changes arrive as tzdata updates**, so the *future* meaning of a local time can change after a database upgrade, while *past instants* never change.
- Specify zones by **IANA name**, not by abbreviation (`EST`, `IST` are ambiguous or fixed-offset) and not by hand-written offset when DST matters. Beware: POSIX-style offset strings use the **opposite sign** to ISO-style offsets in some contexts; prefer names or explicit ISO `+hh:mm` in literals.
- `SHOW TimeZone;` shows the session zone; `SET TIME ZONE 'UTC';` changes it for the session; set it per connection in application config and prefer **UTC** for application sessions unless there is a strong reason otherwise. The server default comes from `postgresql.conf` / the database / the role.
- `SELECT * FROM pg_timezone_names;` lists recognized names.

### 3.1 `AT TIME ZONE`: the operator everyone reverses

It converts **between the two timestamp types**:

| Input | `ts AT TIME ZONE 'Z'` returns | Meaning |
|---|---|---|
| `timestamptz` | `timestamp` (no zone) | "What does the wall clock in zone Z show at this instant?" |
| `timestamp` | `timestamptz` | "Interpret these wall-clock digits as being in zone Z, and give me the instant" |

```sql
SET TIME ZONE 'UTC';
SELECT '2024-06-01 12:00:00+00'::timestamptz AT TIME ZONE 'America/New_York' AS wall_ny;
-- 2024-06-01 08:00:00          (a timestamp: New York was UTC-4 in June)

SELECT '2024-06-01 08:00:00'::timestamp AT TIME ZONE 'America/New_York' AS instant;
-- 2024-06-01 12:00:00+00       (a timestamptz, shown in the UTC session)
```
Rule of thumb: the result type tells you which direction you went. If you apply it and the result type is not what you expected, you reversed it.

## 4. DST, gaps and ambiguity

Daylight-saving transitions make some local times **not exist** (clocks jump forward) and others **occur twice** (clocks fall back). In `America/New_York` in 2024: the clocks jumped from 02:00 to 03:00 on 10 March, and fell back from 02:00 to 01:00 on 3 November. Therefore:

- `2024-03-10 02:30` local does not exist; `2024-11-03 01:30` local happens twice.
- `timestamp AT TIME ZONE` must choose an interpretation for these. PostgreSQL has defined rules (see the Date/Time appendix of the documentation for your version), but the results surprise people, so **treat gap/overlap inputs as validation errors in your application** and verify the behavior experimentally (exercise A1).
- Past instants stored as `timestamptz` are never ambiguous. The problems arise when converting from **local civil time** to an instant.

## 5. Intervals and calendar arithmetic

An `interval` has **three independent fields: months, days, microseconds.** It does not collapse them, because they are not fixed lengths relative to each other.

```sql
SET TIME ZONE 'America/New_York';
SELECT '2024-03-09 12:00:00-05'::timestamptz + interval '1 day'   AS plus_day,
       '2024-03-09 12:00:00-05'::timestamptz + interval '24 hours' AS plus_24h;
-- plus_day = 2024-03-10 12:00:00-04     (same wall-clock time next calendar day; only 23 hours elapsed)
-- plus_24h = 2024-03-10 13:00:00-04     (exactly 24 elapsed hours; wall clock shifted)
```
- **`1 day` is a calendar day; `24 hours` is elapsed time.** Across DST they differ.
- `1 month` adds a calendar month, clamping the day-of-month: `DATE '2024-01-31' + interval '1 month'` is `2024-02-29 00:00:00` (leap year), and note `date + interval` returns a **timestamp**. Adding months is not associative: (Jan 31 + 1 month) + 1 month ≠ Jan 31 + 2 months in general.
- **Comparison of intervals treats 1 month as 30 days and 1 day as 24 hours:** `SELECT interval '1 month' = interval '30 days';` is `true`. Equality of intervals is a convenience, not a statement that they are the same.
- `date - date` → integer (days). `date + integer` → date. `timestamp - timestamp` → interval (days and time, never months/years). `age(a, b)` → symbolic interval with years/months/days.

```sql
SELECT DATE '2025-01-01' - hired_on AS days_employed FROM employees WHERE id = 1;          -- 2133
SELECT age(DATE '2025-01-01', hired_on) AS tenure FROM employees WHERE id = 1;              -- 5 years 10 mons
```
- `extract(field FROM x)` / `date_part`: `year`, `month`, `dow` (0 = Sunday), `isodow` (1 = Monday), `week` (ISO week), `epoch` (seconds since 1970-01-01 UTC; for intervals, total seconds). `date_trunc('month', x)` rounds *down* to a boundary (for `timestamptz`, in the **session zone**).
- Formatting/parsing: `to_char(x, 'YYYY-MM-DD')`, `to_timestamp(text, fmt)`, `to_date`. These are **[PG]/Oracle-style** and non-standard.

## 6. "Now" and its variants

| Expression | Returns | Changes within a transaction? |
|---|---|---|
| `now()`, `current_timestamp`, `transaction_timestamp()` | `timestamptz` at **transaction start** | No |
| `statement_timestamp()` | start of the current statement | per statement |
| `clock_timestamp()` | actual wall clock | **every call** |
| `current_date`, `current_time`, `localtimestamp` | derived from transaction time | No |

Use `now()` for "stamp every row of this transaction with the same moment" (the usual `created_at`), and `clock_timestamp()` to measure elapsed real time. Because `now()` is the *transaction* start, a long transaction stamps new rows with a time possibly much earlier than their commit, which matters for "recent changes since X" polling and CDC (Module 19).

The string literals `'now'`, `'today'` are **special input values converted when parsed**. Hence the classic bug:

```sql
CREATE TABLE t_bad (created_at timestamptz DEFAULT 'now');   -- 'now' is resolved ONCE, at CREATE time -> every row gets the same timestamp
CREATE TABLE t_ok  (created_at timestamptz NOT NULL DEFAULT now());
```
Also special: `'infinity'` and `'-infinity'` for open-ended ranges (e.g., `valid_to`), which are legitimate and sort correctly.

## 7. Input and output formats

- **Always use ISO 8601** (`2024-06-01`, `2024-06-01 12:00:00+00`, `2024-06-01T12:00:00Z`). Ambiguous forms depend on the `DateStyle` setting: with the default `ISO, MDY`, `'01/02/2024'::date` is **2 January** 2024 (MDY) but the same string means 1 February in other settings.
- Output follows `DateStyle` and `TimeZone` (`IntervalStyle` for intervals). Your application should not parse `psql` display text; use the driver's typed values.
- Drivers: JavaScript `Date` is an instant at millisecond precision, whereas PostgreSQL stores microseconds, so round-trips truncate. Drivers may also map `date` and `timestamp` (no zone) into a `Date` using the **process's local zone**, producing off-by-one-day bugs for dates; verify your driver's conventions and configure it (Module 20). `timestamptz` is the type that round-trips safely.

## 8. Range queries and grouping by time

**Half-open ranges are the correct pattern** for timestamps:

```sql
-- March 2024, in an explicit zone
WHERE created_at >= TIMESTAMPTZ '2024-03-01 00:00:00-05'
  AND created_at <  TIMESTAMPTZ '2024-04-01 00:00:00-05'
```
`BETWEEN '2024-03-01' AND '2024-03-31'` is inclusive on both ends: it **excludes almost all of March 31** (only midnight at its start would match) if the column has time-of-day, and `BETWEEN ... AND '2024-04-01'` wrongly includes April 1 00:00:00. Half-open ranges also compose (adjacent periods never overlap or leave gaps) and are index-friendly. `BETWEEN` is formally covered in Lesson 09.

**Grouping by local day:** `created_at::date` converts using the **session zone**, so the same query run from different sessions groups differently. State the zone explicitly: `date_trunc('day', created_at AT TIME ZONE 'America/Bogota')`.

**Index friendliness:** `WHERE created_at::date = DATE '2024-03-01'` wraps the column in a cast, which usually prevents using a plain index on `created_at`; rewrite as a half-open range (Lesson 05, sargability; Module 12). Also note that `timestamptz → date` depends on the session zone, so it is not *immutable* and cannot be used in an index expression directly; `(created_at AT TIME ZONE 'UTC')::date` with a fixed zone can.

## 9. Design guidance

1. Instants → `timestamptz NOT NULL DEFAULT now()`. Keep application sessions in UTC and convert **at the edge** (UI/report layer).
2. Calendar dates → `date`. Do not store midnight timestamps to mean "a day".
3. Future local events → local `timestamp`/(`date`,`time`) + IANA zone column; compute instants at use time.
4. Validity periods → `[valid_from, valid_to)` half-open, with `'infinity'` for open ends; PostgreSQL range types and exclusion constraints can enforce non-overlap (Module 9).
5. Name columns by meaning and type (`created_at`, `hired_on`, `expires_at`), and keep **one** convention for what is an instant vs a date.
6. Add a `CHECK` for ordering invariants (`CHECK (valid_to > valid_from)`), remembering UNKNOWN passes (Lesson 03).
7. Don't use `timetz`. Don't store epoch integers unless interoperability demands it (you lose type safety and display).

---

## 10. Hands-on (fresh Meridian v1)

Run each in one `psql` session; `SET TIME ZONE` lasts for the session.

**10.1 Instant vs wall clock**

```sql
SET TIME ZONE 'UTC';
SELECT '2024-06-01 12:00:00+00'::timestamptz;                 -- 2024-06-01 12:00:00+00
SET TIME ZONE 'America/Bogota';
SELECT '2024-06-01 12:00:00+00'::timestamptz;                 -- 2024-06-01 07:00:00-05
SELECT '2024-06-01 12:00:00'::timestamptz;                    -- 2024-06-01 12:00:00-05
SELECT ('2024-06-01 12:00:00'::timestamptz = '2024-06-01 12:00:00+00'::timestamptz) AS same_instant;   -- f
```

**10.2 AT TIME ZONE in both directions** (Section 3.1; run both queries, check the result **types** with `pg_typeof`).

**10.3 Day vs 24 hours across DST** (Section 5; run in `America/New_York`).

**10.4 Month arithmetic and interval equality**

```sql
SELECT DATE '2024-01-31' + interval '1 month' AS m1,
       (DATE '2024-01-31' + interval '1 month') + interval '1 month' AS m2,
       DATE '2024-01-31' + interval '2 months' AS m_direct;
-- 2024-02-29 00:00:00 | 2024-03-29 00:00:00 | 2024-03-31 00:00:00
SELECT interval '1 month' = interval '30 days' AS eq;        -- t
```

**10.5 Employee tenure** (no dependence on today's date)

```sql
SELECT name, hired_on,
       DATE '2025-01-01' - hired_on AS days_employed,
       age(DATE '2025-01-01', hired_on) AS tenure
FROM employees ORDER BY hired_on;
```
Ada: `2133` days, `5 years 10 mons`. Verify the other rows yourself (see exercise P-set).

**10.6 DateStyle trap**

```sql
SHOW DateStyle;                        -- ISO, MDY
SELECT '01/02/2024'::date;             -- 2024-01-02
SET DateStyle = 'ISO, DMY';
SELECT '01/02/2024'::date;             -- 2024-02-01
RESET DateStyle;
```

**10.7 `now()` vs `clock_timestamp()`**

```sql
BEGIN;
SELECT now() AS t1;
SELECT pg_sleep(1);
SELECT now() AS t2, clock_timestamp() AS wall;     -- t2 = t1; wall is ~1s later
ROLLBACK;
```

**10.8 The `DEFAULT 'now'` bug**

```sql
CREATE TEMP TABLE t_bad (id int GENERATED ALWAYS AS IDENTITY, created_at timestamptz DEFAULT 'now');
INSERT INTO t_bad DEFAULT VALUES; SELECT pg_sleep(1); INSERT INTO t_bad DEFAULT VALUES;
SELECT count(DISTINCT created_at) FROM t_bad;      -- 1  (both rows share the CREATE-time value)
```
(Run the two inserts as separate statements if your client sends them together.)

**10.9 Half-open vs BETWEEN**

```sql
CREATE TEMP TABLE ev (ts timestamptz);
INSERT INTO ev VALUES ('2024-03-31 15:00:00+00'), ('2024-04-01 00:00:00+00');
SET TIME ZONE 'UTC';
SELECT count(*) FROM ev WHERE ts BETWEEN '2024-03-01' AND '2024-03-31';       -- 0  (misses the 15:00 row; strings expand to midnight)
SELECT count(*) FROM ev WHERE ts BETWEEN '2024-03-01' AND '2024-04-01';       -- 2  (includes April 1 00:00!)
SELECT count(*) FROM ev WHERE ts >= '2024-03-01' AND ts < '2024-04-01';       -- 1  (correct)
```

## 11. Incorrect examples

```sql
-- 1. timestamp without zone for instants
CREATE TABLE audit (at timestamp);              -- what zone was it? nobody knows

-- 2. now() assumed to advance / DEFAULT 'now'
-- 3. BETWEEN for timestamp periods (10.9)
-- 4. date_trunc / ::date on timestamptz without stating the zone in a multi-zone system
-- 5. Adding 24 hours when you mean "next calendar day" (and vice versa)
-- 6. Storing a future local appointment as a UTC instant, then a DST/rule change shifts it for users
-- 7. Using ambiguous text dates: '03/04/2024'
-- 8. Mixing types: comparing date to timestamptz silently casts (date -> midnight in the session zone)
SELECT * FROM events WHERE occurred_at = DATE '2024-03-01';    -- compares to midnight, not "that day"
```

## 12. Common misconceptions

1. **"`timestamptz` stores the zone."** It stores an instant; the zone is a display setting.
2. **"`timestamp` and `timestamptz` differ only in the name."** Different semantics, different casts, different results across sessions.
3. **"Store everything in UTC and you're done."** Right for instants; wrong for future local events and for date-only facts.
4. **"A month is 30 days."** Only in interval *comparison*; arithmetic is calendar-aware.
5. **"`AT TIME ZONE` converts a timestamptz to another timestamptz."** It flips between the two types.
6. **"`now()` is the current moment."** It is the transaction start time.
7. **"`BETWEEN` is fine for dates."** For `date` columns it is acceptable (both inclusive by design); for timestamps it is a bug magnet.
8. **"Timezone abbreviations are stable identifiers."** Use IANA names.
9. **"A day always has 24 hours."** Not under DST.

## 13. Performance and security implications

- **Performance:** `timestamptz` and `timestamp` are 8 bytes; time-ordered append-only columns correlate with physical order and suit **BRIN** indexes and **time partitioning** (Modules 12, 16, 19). Wrap-the-column predicates defeat indexes; half-open ranges do not. Expression indexes on date buckets need an explicit fixed zone (immutability).
- **Security/integrity:** token and session expiry comparisons must use instants (`timestamptz`) and the **database** clock or a consistently trusted clock, not client-supplied local times. Let user-provided zone names be validated against `pg_timezone_names` before `SET TIME ZONE` or `AT TIME ZONE`. Audit tables should record `timestamptz`; a naive local timestamp makes forensic ordering across systems unreliable.

## 14. Connections

- Lesson 05: casts, `now()`; Lesson 06: collation/encoding as another "environment-dependent meaning" problem like `TimeZone` and `DateStyle`.
- Lesson 09 formalizes `BETWEEN`/predicates; Lesson 10 uses timestamps for keyset pagination; Lessons 20–21 use ranges and frames over time; Lesson 24 covers audit, temporal modeling, soft-deletes; Module 12 BRIN/expression indexes; Module 19 CDC and "since" watermarks.

---

## 15. Exercises

Attempt first; nothing is marked complete until you submit.

**Beginner**
- B1. List the six temporal types and the one-line semantics of each.
- B2. A column is `hired_on date`. Why is that a better choice than `timestamptz`?
- B3. What is the type of `'2024-06-01 12:00'::timestamp AT TIME ZONE 'UTC'`?

**Predict the output**
- P1. For every employee: `SELECT name, DATE '2025-01-01' - hired_on, age(DATE '2025-01-01', hired_on) FROM employees ORDER BY hired_on;` Predict all six rows (Ada's is given in 10.5), then verify. For Alan, state the months and days components by hand.
- P2. `SELECT DATE '2024-02-29' + interval '1 year', DATE '2024-02-29' + 365;`
- P3. In `UTC`: `SELECT '2024-01-01 00:00:00+05'::timestamptz;`
- P4. `SELECT interval '1 day' = interval '24 hours', interval '1 month' < interval '31 days';`
- P5. In a transaction, `SELECT now() = now(), clock_timestamp() = clock_timestamp();`

**Query correction**
- Q1. "Orders placed on 2024-03-15" using `WHERE order_ts::date = '2024-03-15'` on a `timestamptz` column. State two problems and write the correct query with a stated zone.
- Q2. `WHERE created_at BETWEEN '2024-01-01' AND '2024-12-31'`: rewrite for a `timestamptz` column covering the whole year 2024 in `America/Bogota`.

**Intermediate**
- I1. Show that `(Jan 31 + 1 month) + 1 month ≠ Jan 31 + 2 months` for 2024 and explain the clamping rule.
- I2. A subscription "renews monthly on the 31st." Design the SQL expression and edge-case rule for the next renewal date. Why is this *business logic* more than a SQL question?
- I3. Compute, in SQL, the number of full years between a hire date and `DATE '2025-01-01'` using both `age()` and `extract(year FROM age(...))`, and compare with `(date - date) / 365`. Which is right and why?

**Schema design**
- S1. Model recurring weekly meetings: "every Tuesday 10:00 in Europe/Madrid", with exceptions and an "effective from/to" period. Which types? Why not store UTC instants for future occurrences?

**Performance diagnosis**
- D1. A dashboard filters `WHERE date_trunc('day', created_at) = '2024-03-01'` on a 500M-row table with an index on `created_at`. Explain why the index is not used, rewrite the predicate, and describe the `EXPLAIN` evidence you would compare (Module 13).

**Advanced**
- A1. In `America/New_York`, experimentally determine how `'2024-03-10 02:30:00'::timestamp AT TIME ZONE 'America/New_York'` and `'2024-11-03 01:30:00'::timestamp AT TIME ZONE 'America/New_York'` are interpreted. Record the results and compare with the documentation for your version. How would your application detect and reject such inputs?

**Expert**
- E1. A system must show each user "today's" usage, where "today" is in the **user's** zone, with data stored in `timestamptz`, and must be correct on DST change days (23/25-hour days). Design the query, the supporting index (conceptually), and how to handle users who move zones.

**Debugging challenge.** Find five problems:

```sql
CREATE TABLE bookings (
  id          int PRIMARY KEY,
  starts_at   timestamp,
  ends_at     timestamp,
  created_at  timestamp DEFAULT 'now',
  night_count int
);
SELECT * FROM bookings WHERE starts_at BETWEEN '2024-03-01' AND '2024-03-31';
```

## 16. Interview preparation

**Q1. "`timestamp` vs `timestamptz`: what's the difference, and which do you use?"** `timestamptz` stores an instant (converted to/from the session zone); `timestamp` stores a wall-clock reading with no meaning attached. Use `timestamptz` for events; `timestamp` only for civil time paired with a zone. *Evaluates:* the single most common temporal misunderstanding.

**Q2. "How would you store a meeting that happens every Monday at 9:00 in Madrid?"** Local time + IANA zone + recurrence rule; compute instants at use time, because zone rules can change. *Evaluates:* modeling intent vs instants.

**Q3. "Why does `BETWEEN` cause bugs on timestamps?"** Inclusive upper bound plus midnight expansion of date strings; use half-open ranges. *Evaluates:* boundary discipline.

**Q4. "`now()` vs `clock_timestamp()`?"** Transaction start vs actual wall clock. *Evaluates:* transaction semantics awareness.

**Q5. "What does `AT TIME ZONE` do?"** Converts between timestamp and timestamptz in the direction implied by the input type. *Evaluates:* precision.

**Q6. "Is a day always 24 hours? A month 30 days?"** No; `interval` keeps months, days and microseconds separately; comparison approximates, arithmetic is calendar-aware. *Evaluates:* practical calendar knowledge.

## 17. Practical challenge

HR wants a **work-anniversary report as of the fixed date `2025-01-01`**: for every employee, the date of their next anniversary (on or after that date, in 2025), the number of days until it, sorted soonest first. Handle a hypothetical 29 February hire date without raising an error, and state the rule you chose.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT name,
       hired_on,
       anniversary,
       anniversary - DATE '2025-01-01' AS days_until
FROM (
  SELECT name, hired_on,
         (hired_on + (2025 - extract(year FROM hired_on)::int) * INTERVAL '1 year')::date AS anniversary
  FROM employees
) AS a
ORDER BY anniversary, name;
```
```
     name     |  hired_on  | anniversary | days_until
--------------+------------+-------------+------------
 Grace Hopper | 2021-01-10 | 2025-01-10  |          9
 Peggy Olson  | 2022-02-20 | 2025-02-20  |         50
 Ada Lovelace | 2019-03-01 | 2025-03-01  |         59
 Jordan Lee   | 2023-05-05 | 2025-05-05  |        124
 Alan Turing  | 2020-06-15 | 2025-06-15  |        165
 Don Draper   | 2018-09-01 | 2025-09-01  |        243
```
Reasoning:
- `date + interval` yields a timestamp, so cast back to `date`.
- `n * INTERVAL '1 year'` is calendar-aware; for a 29 February hire date the result in a non-leap year is **28 February** (PostgreSQL clamps to the end of the month). That is a *choice* (some organizations use 1 March); state it. `make_date(2025, 2, 29)` would instead raise an error, which is why it was avoided.
- All six anniversaries fall in 2025 on or after 1 January by construction because the report date is the first day of the year; for an arbitrary report date you must also test "already passed this year?" and add a year, which is where most real implementations break.
- Alias the subquery (`AS a`): a derived table needs an alias in PostgreSQL versions before 16; in newer versions it is optional, but writing it keeps the query portable across versions and engines.
- `date - date` returns an integer number of days, so no interval arithmetic is needed for `days_until`.

</details>

## 18. Key takeaways

- Distinguish an **instant**, a **civil time**, and a **duration**; pick types accordingly: `timestamptz` / `date`+`time`(+zone) / `interval`.
- `timestamptz` stores an instant; zone information is converted at input and display; the session `TimeZone` setting is part of every bare-string interpretation.
- `AT TIME ZONE` flips between `timestamp` and `timestamptz`; check the result type.
- DST makes local times missing or duplicated; days are not always 24 hours; `interval` holds months, days and microseconds separately.
- `now()` is transaction start time; `DEFAULT 'now'` is a bug; use `DEFAULT now()`.
- Query periods with **half-open ranges** and explicit zones; avoid wrapping indexed columns in casts or `date_trunc`.
- Future local events need local time + IANA zone, because rules change.

## 19. References

- PostgreSQL documentation, Date/Time Types: <https://www.postgresql.org/docs/current/datatype-datetime.html>
- Date/Time Functions and Operators (including `AT TIME ZONE`): <https://www.postgresql.org/docs/current/functions-datetime.html>
- Date/Time Support appendix (input interpretation, time zone abbreviations, DST handling): <https://www.postgresql.org/docs/current/datetime-appendix.html>
- Client connection defaults (`TimeZone`, `DateStyle`, `IntervalStyle`): <https://www.postgresql.org/docs/current/runtime-config-client.html>
- IANA Time Zone Database: <https://www.iana.org/time-zones>
- PostgreSQL wiki, "Don't Do This": <https://wiki.postgresql.org/wiki/Don%27t_Do_This>
