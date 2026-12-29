---
layout: default
title: "Lesson 59 — Event sourcing and CQRS"
---
# Lesson 59 — Event sourcing and CQRS

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 58](58_sagas_choreography_orchestration.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lesson 57 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. What is the difference between a command and an event?
<details markdown="1"><summary>Answer</summary>A command asks for action; an event states what happened (Lesson 54).</details>

{:start="2"}
2. How does optimistic concurrency reject a stale write?
<details markdown="1"><summary>Answer</summary>By checking the version it was based on (Lesson 27).</details>

{:start="3"}
3. Why can `position > checkpoint` miss rows?
<details markdown="1"><summary>Answer</summary>Late commits with lower positions (Lesson 45).</details>

## 1. Learning objectives

You will be able to:

- Distinguish event sourcing, CQRS and event-driven integration.
- Model streams, commands and projections.
- Operate projections and version events.
- Decide when the cost is justified.

## 2. Context

The `appointment` row says 11:00. A patient insists it was 10:00 and someone moved it. A current-state table has forgotten. You might need an **audit log**, or you might need events as the source of truth. These are different decisions.

## 3. Intuition

A bank statement lists movements; the balance is their sum. A whiteboard shows only the current total. A ledger can rebuild the whiteboard, never the reverse.

## 4. Technical foundations

| Idea | Meaning | Requires the others? |
|---|---|---|
| Event sourcing | Events are the source of truth; state is derived | No |
| CQRS | Separate write model from read model | No |
| Event-driven integration | Services react to published events | No |

```mermaid
flowchart LR
  CMD["Command"] --> H["Handler: load, fold, decide"]
  H -- "append with expected version" --> ES[("Event store")]
  ES --> P["Projector"]
  P --> RM[("Read model + checkpoint")]
  Q["Query"] --> RM
```

Responsibilities: the handler enforces rules using one stream; the store rejects a stale append; the projector builds views; queries read views. Failure points: concurrent appends (rejected), a lagging or broken projector (stale reads), and an event shape the code no longer understands.

- A **stream** holds the events of one aggregate. It is the consistency boundary.
- **Snapshots** cache folded state for long streams; they can always be discarded.
- **Upcasting** converts old event versions when reading. Stored history is not edited.

CQRS without event sourcing is often just a well-designed query table or view.

## 5. Example: rules across streams

"One appointment per slot" spans many appointment streams. Options: make the **slot** the stream, or keep a uniqueness table updated in the same transaction as the append. A check against a lagging projection is not a rule.

**Personal data:** an immutable log conflicts with deletion duties. Keep personal data outside events and reference it, or encrypt per subject and destroy the key. Get legal advice for your jurisdiction.

## 6. Implementation lab

```js
import pg from 'pg';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await db.query(`DROP TABLE IF EXISTS events, schedule, checkpoint;
  CREATE TABLE events (position bigserial UNIQUE, stream text, version int, type text NOT NULL, data jsonb NOT NULL,
                       PRIMARY KEY (stream, version));
  CREATE TABLE schedule (appointment text PRIMARY KEY, starts text, status text);
  CREATE TABLE checkpoint (name text PRIMARY KEY, position bigint NOT NULL);
  INSERT INTO checkpoint VALUES ('schedule', 0)`);

const load = async (s) => (await db.query('SELECT * FROM events WHERE stream = $1 ORDER BY version', [s])).rows;
const fold = (events) => events.reduce((st, e) => ({
  version: e.version,
  status: e.type === 'Cancelled' ? 'cancelled' : 'booked',
  starts: e.data.starts ?? st.starts,
}), { version: 0 });
const append = (s, expected, type, data = {}) =>
  db.query('INSERT INTO events (stream, version, type, data) VALUES ($1,$2,$3,$4)', [s, expected + 1, type, data]);

const move = (s, state, starts) => {             // command: decide from the history that was read
  if (state.status !== 'booked') throw new Error('not booked');
  return append(s, state.version, 'Moved', { starts });
};

await append('a1', 0, 'Booked', { starts: '10:00' });
const [desk, phone] = [fold(await load('a1')), fold(await load('a1'))];   // both read version 1
const results = await Promise.allSettled([move('a1', desk, '11:00'), move('a1', phone, '12:00')]);
console.log('concurrent moves:', results.map((r) => r.status === 'fulfilled' ? 'ok' : `conflict ${r.reason.code}`).join(', '));

async function project() {                             // read model + checkpoint change together
  const c = await db.connect();
  await c.query('BEGIN');
  const from = (await c.query("SELECT position FROM checkpoint WHERE name='schedule' FOR UPDATE")).rows[0].position;
  const { rows } = await c.query('SELECT * FROM events WHERE position > $1 ORDER BY position', [from]);
  for (const e of rows) {
    await c.query(`INSERT INTO schedule VALUES ($1,$2,$3) ON CONFLICT (appointment) DO UPDATE
      SET starts = coalesce(excluded.starts, schedule.starts), status = excluded.status`,
      [e.stream, e.data.starts ?? null, e.type === 'Cancelled' ? 'cancelled' : 'booked']);
  }
  if (rows.length) await c.query("UPDATE checkpoint SET position = $1 WHERE name='schedule'", [rows.at(-1).position]);
  await c.query('COMMIT'); c.release();
  return rows.length;
}
const view = async () => JSON.stringify((await db.query('SELECT * FROM schedule')).rows);
console.log('before projecting:', await view());
console.log('projected', await project(), 'events:', await view());
await append('a1', fold(await load('a1')).version, 'Cancelled');
console.log('written, not projected:', await view(), '| source says', fold(await load('a1')).status);
await project();
const live = await view();
await db.query("TRUNCATE schedule; UPDATE checkpoint SET position = 0");
console.log('rebuild replayed', await project(), 'events, identical:', live === await view());
console.log('positions:', (await db.query('SELECT position, type FROM events ORDER BY position')).rows.map((r) => `${r.position}:${r.type}`).join(' '));
await db.end();
```

Run with `DATABASE_URL` pointing at a disposable database (three tables are dropped). Measured on PostgreSQL 16:

```text
concurrent moves: ok, conflict 23505
before projecting: []
projected 2 events: [{"appointment":"a1","starts":"11:00","status":"booked"}]
written, not projected: [{"appointment":"a1","starts":"11:00","status":"booked"}] | source says cancelled
rebuild replayed 3 events, identical: true
positions: 1:Booked 2:Moved 4:Cancelled
```

- The second writer got `23505`: the primary key on `(stream, version)` is the concurrency control.
- The read model lagged the source until projected.
- Rebuilding gave an identical view.
- **Position 3 is missing**: the rejected insert consumed a sequence value. Gaps are normal, and a concurrent late commit with a lower position would be **skipped** by this projector. It is safe here only because the script is sequential. Serialize appends with a lock, order per stream, or feed projectors from log capture (Lesson 57).

A mistake while writing this lab: the first version started two `move` calls together and both succeeded, because one read history after the other had appended. A concurrency test must force both to read first.

**Extend:** add `Moved` version 2 with a time zone and an upcaster; then build a second projection (moves per clinic) from the same history.

## 7. Trade-offs

| Approach | Gains | Pays |
|---|---|---|
| State table | Simple, easy queries | History lost |
| State table + audit log | History for humans | Log may diverge unless written atomically |
| CQRS read model | Fast, shaped queries | Lag, rebuild tooling |
| Event sourcing | Full history, new views from the past | Versioning, projections, harder queries, deletion duties |

For this clinic product: a state table plus an audit table written in the same transaction. Event sourcing is not justified without a domain need for history as truth.

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Projector bug | Wrong views | Fix and rebuild into a new table, then switch |
| Projector stuck on one event | All views stale | Alert on lag; explicit policy, not silent skip |
| Rebuild takes hours | Long recovery | Measure rebuild time; snapshots, parallel by stream |
| User writes then reads | Change missing | Return the new state, or wait for the version |
| Side effect in replay | Emails sent again | Projectors must be pure; effects handled elsewhere |

## 9. Production considerations

- Monitor projection lag in events and time.
- Practice rebuilds with production-sized data.
- Back up the event store as the source of truth.
- Name events in domain language; avoid `RowUpdated`.

## 10. Common mistakes

- Applying event sourcing to the whole system.
- Publishing internal events directly as integration contracts.
- Editing history to fix a bug instead of appending a correction.
- Enforcing uniqueness against a projection.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain the three ideas and how they differ.

**Level 2 — Apply.** Model the events of an appointment, including corrections.

**Level 3 — Implement.** Add the slot uniqueness rule and prove it with two concurrent bookings.

**Level 4 — Architect.** Write an ADR for or against event sourcing for billing, with rebuild time and deletion handling.

## 12. System design questions

1. Which questions would you like to ask of the past?
2. How stale may each view be?
3. What happens if a rebuild fails halfway?

## 13. Interview preparation

**"When would you use event sourcing?"** When history is part of the domain (ledgers, audit-heavy workflows) and the team accepts versioning and projections. Say what you would use otherwise.

## 14. Key takeaways

- Event sourcing and CQRS are independent.
- The stream is the consistency boundary.
- Projections are disposable only if you can rebuild them in time.
- Most systems need an audit trail, not event sourcing.

## 15. References

- Fowler, Event Sourcing: https://martinfowler.com/eaaDev/EventSourcing.html
- Fowler, CQRS: https://martinfowler.com/bliki/CQRS.html
- Azure Architecture Center, event sourcing pattern: https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing
- Azure Architecture Center, CQRS pattern: https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs

**Source types:** both are established patterns, not standards. The lab was run on Node 22 and PostgreSQL 16. The recommendation for the clinic product is a judgment.

**Next:** Lesson 60 — Case study: notification service.
