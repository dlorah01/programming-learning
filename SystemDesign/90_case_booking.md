---
layout: default
title: "Lesson 90 — Case study: booking and reservation"
---
# Lesson 90 — Case study: booking and reservation

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 89](89_cells_and_blast_radius.md)

**Phase:** 9 (case study) · **Prerequisites:** Lessons 27, 58 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. Why does check-then-insert race?
2. What can a caller conclude from a timeout?
3. What does a saga compensate?

<details markdown="1"><summary>Answers</summary>

1. Two transactions can both see "free" before either writes.
2. Nothing about whether the work happened.
3. Earlier committed steps whose overall operation cannot complete.
</details>

## 1. Learning objectives

You will be able to:

- state the invariant and put it where it cannot be bypassed;
- design temporary holds with expiry;
- connect payment without one distributed transaction;
- handle retries, late confirmations and demand spikes;
- defend consistency choices per operation.

Design it yourself for 30 minutes before reading further.

## 2. Requirements

**Functional:** search availability, hold a slot, confirm (with deposit for some clinics), cancel, remind.

**Invariant:** a doctor never has two active bookings that overlap.

**Non-functional (assumed):** 99.9% availability, p95 300 ms, tenant isolation, audit of changes.

**Ask:** can a doctor see two patients at once? Is a deposit required? How long is a hold? Is overbooking deliberate policy?

## 3. Estimation (assumptions, not measurements)

- 200,000 bookings/day ≈ 2.3/s average; assume a peak of 23/s.
- Peak requests 580/s, mostly reads.
- With 2-minute holds, concurrent holds at peak ≈ 23 × 120 ≈ 2,760.
- 73 million bookings a year at about 500 bytes ≈ 37 GB a year before indexes.

One well-designed PostgreSQL primary is a reasonable start for this write rate. **The hard part is contention on popular slots, not volume.**

## 4. Design

```mermaid
flowchart LR
  U[Patient] --> API[Booking API]
  API --> DB[(PostgreSQL<br/>bookings + constraint + outbox)]
  API -. availability .-> C[(Cache or replica<br/>may be stale)]
  API --> PAY[Payment provider]
  PAY -- webhook --> API
  DB --> R[Outbox relay] --> QU[Queue] --> W[Workers] --> N[SMS]
  SW[Expiry sweeper] --> DB
```

| Operation | Consistency |
|---|---|
| Show availability | stale allowed; it is a hint |
| Hold and confirm | strong, on the primary |
| Reminder, analytics | eventual |

**Failure points:** provider timeout, repeated or missing webhook, sweeper stopped, stale availability, hot slot.

### 4.1 States

```mermaid
stateDiagram-v2
  [*] --> held
  held --> confirmed: payment ok and not expired
  held --> expired: time passed
  held --> cancelled
  confirmed --> cancelled
```

### 4.2 Why an exclusion constraint

A unique index on `(doctor, start)` misses overlapping slots of different lengths. An [exclusion constraint](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT) rejects any overlapping range. Half-open ranges `[start, end)` let 09:00–09:30 and 09:30–10:00 touch.

The constraint cannot depend on `now()`, so an expired hold still blocks until its status changes. The hold transaction expires overdue rows for that slot first; a sweeper cleans the rest.

## 5. Implementation lab

PostgreSQL 16, 50 concurrent connections. Single doctor, simplified schema; a real one includes `tenant_id` in the constraint and row-level security.

```js
import pg from 'pg';
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres', max: 50 });
const q = (sql, p) => pool.query(sql, p);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await q(`CREATE EXTENSION btree_gist;
  CREATE TABLE naive (id serial, doctor int, during tstzrange);
  CREATE TABLE booking (
    id serial PRIMARY KEY, doctor int NOT NULL, patient int NOT NULL, during tstzrange NOT NULL,
    status text NOT NULL CHECK (status IN ('held','confirmed','expired','cancelled')),
    expires_at timestamptz, request_key text NOT NULL UNIQUE,
    EXCLUDE USING gist (doctor WITH =, during WITH &&) WHERE (status IN ('held','confirmed')))`);
const slot = '[2027-01-05 09:00-05,2027-01-05 09:30-05)';

// 1. Check, then insert
await Promise.all(Array.from({ length: 50 }, async () => {
  const db = await pool.connect();
  try {
    const { rowCount } = await db.query('SELECT 1 FROM naive WHERE doctor = 1 AND during && $1', [slot]);
    await sleep(20);
    if (!rowCount) await db.query('INSERT INTO naive (doctor, during) VALUES (1, $1)', [slot]);
  } finally { db.release(); }
}));
console.log('check-then-insert, 50 users :', (await q('SELECT count(*)::int n FROM naive')).rows[0].n, 'bookings');

// 2. The database decides
async function hold(patient, key, ttlMs, during = slot) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const prior = await db.query('SELECT id, patient, status FROM booking WHERE request_key = $1', [key]);
    if (prior.rowCount) { await db.query('COMMIT'); return { id: prior.rows[0].id, replay: true }; }
    await db.query(`UPDATE booking SET status = 'expired' WHERE doctor = 1 AND status = 'held' AND expires_at <= clock_timestamp() AND during && $1`, [during]);
    const r = await db.query(`INSERT INTO booking (doctor, patient, during, status, expires_at, request_key)
      VALUES (1, $1, $2, 'held', clock_timestamp() + $3 * interval '1 millisecond', $4) RETURNING id`, [patient, during, ttlMs, key]);
    await db.query('COMMIT');
    return { id: r.rows[0].id };
  } catch (e) { await db.query('ROLLBACK'); return { error: e.code }; } finally { db.release(); }
}
const all = await Promise.all(Array.from({ length: 50 }, (_, i) => hold(i, `req-${i}`, 300)));
const won = all.filter((r) => r.id);
const codes = {}; for (const r of all) if (r.error) codes[r.error] = (codes[r.error] ?? 0) + 1;
console.log('constraint, 50 users        :', won.length, 'hold; rejected', JSON.stringify(codes));

const winner = all.findIndex((r) => r.id);
console.log('same request key again      :', JSON.stringify(await hold(winner, `req-${winner}`, 300)));

const confirm = async (id) => (await q(`UPDATE booking SET status = 'confirmed', expires_at = NULL
  WHERE id = $1 AND status = 'held' AND expires_at > clock_timestamp()`, [id])).rowCount;
await sleep(350);
const second = await hold(99, 'req-late', 5000);
console.log('after expiry, new hold      :', second.id ? 'ok' : second.error);
console.log('late confirm of old hold    :', await confirm(won[0].id), 'rows');
console.log('confirm new hold            :', await confirm(second.id), 'rows');
console.log('adjacent slot 09:30         :', (await hold(100, 'req-next', 5000, '[2027-01-05 09:30-05,2027-01-05 10:00-05)')).id ? 'ok' : 'rejected');

// 3. A counted resource: 10 places, 100 requests
await q('CREATE TABLE session (id int PRIMARY KEY, seats_left int NOT NULL CHECK (seats_left >= 0)); INSERT INTO session VALUES (1, 10)');
const res = await Promise.all(Array.from({ length: 100 }, () => q('UPDATE session SET seats_left = seats_left - 1 WHERE id = 1 AND seats_left > 0')));
console.log('10 seats, 100 requests      :', res.filter((r) => r.rowCount).length, 'sold');
await pool.end();
```

Output:

```
check-then-insert, 50 users : 14 bookings
constraint, 50 users        : 1 hold; rejected {"23P01":49}
same request key again      : {"id":1,"replay":true}
after expiry, new hold      : ok
late confirm of old hold    : 0 rows
confirm new hold            : 1 rows
adjacent slot 09:30         : ok
10 seats, 100 requests      : 10 sold
```

Read it:

- Check-then-insert double-booked. The exact number changes between runs.
- With the constraint, one request won. Code `23P01` becomes "slot just taken" (HTTP 409).
- A repeated request key returned the same hold.
- A late confirmation changed nothing. If money was taken, you must refund or offer another slot.
- A counted resource uses one conditional update. That row becomes the point of contention.

Two simultaneous requests with the **same** key can both miss the first lookup. One then fails with a constraint error; catch it, read by key and return the stored result. In production, scope keys to the caller and compare the request body.

## 6. Payment

```mermaid
sequenceDiagram
  participant P as Patient
  participant A as API
  participant D as DB
  participant Y as Provider
  P->>A: hold slot (request key)
  A->>D: insert held
  A->>Y: create payment (idempotency key = booking id)
  Y-->>A: webhook: paid (may repeat)
  A->>D: record event once, confirm if still held
  alt confirmed
    A-->>P: booked
  else hold expired
    A->>Y: refund
  end
```

Never call the provider inside the database transaction. Verify webhook signatures, deduplicate by event id and reconcile with the provider daily for lost webhooks.

## 7. Demand spikes

For a popular release of slots: rate limit per user, cache availability for a few seconds, and if needed admit users through a virtual queue at the rate the database can handle. Do not put a distributed lock in front of the constraint as the source of truth; a lock can expire while its holder is still working.

## 8. Failure scenario: the sweeper that stopped

Holds were never expired, so calendars looked full. The expire-on-demand step in `hold` limits the damage, but availability reads still show held slots. Fix: availability ignores holds past `expires_at`, and alert on the age of the oldest overdue hold.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Database constraint | cannot be bypassed by app bugs | tied to one database for that invariant |
| Holds | time to pay | inventory blocked by abandoned users |
| Short hold | fewer blocked slots | more late payments |
| Deliberate overbooking | fills no-shows | sometimes two patients arrive |
| Queue admission | protects the database | waiting, more parts |

## 10. Common mistakes

1. Trusting the cache for the final decision.
2. Expiry only in a cron job.
3. Times without time zones.
4. Retrying payment without an idempotency key.
5. Sharding by date, which puts today's traffic on one shard.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Add cancellation and show the slot can be booked again.

**Level 2.** Make concurrent identical requests return the same booking.

**Level 3.** Extend to hotel rooms: 20 identical rooms over date ranges. Compare one row per room with a counter per date.

**Level 4.** Design concert ticketing with 100,000 users and 5,000 seats. Include fairness and bots.

## 12. System design questions

1. How would you shard when one database is not enough, keeping the invariant?
2. What happens in a failover just after "booked" was shown?
3. A clinic works offline for an hour. What breaks?

## 13. Interview preparation

Say the invariant first, then where it is enforced, then holds, payment and failure. Separate the stale read path from the strict write path.

## 14. Key takeaways

- Put the invariant in the database that owns the data.
- Availability is a hint; booking is a decision.
- Holds need expiry and late-arrival handling.
- External money needs idempotency and reconciliation.

## References

- [PostgreSQL range types and exclusion constraints](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)
- [PostgreSQL btree_gist](https://www.postgresql.org/docs/current/btree-gist.html)
- [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
- [Stripe: idempotent requests](https://docs.stripe.com/api/idempotent_requests)

**Source types:** constraint behavior is PostgreSQL-specific and was run; provider behavior varies, with Stripe as one example; all volumes are assumptions; the design is judgment.

**Next:** Lesson 91 — Case study: payment processing.
