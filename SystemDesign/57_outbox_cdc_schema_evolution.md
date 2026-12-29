---
layout: default
title: "Lesson 57 — Transactional outbox, CDC and event schema evolution"
---
# Lesson 57 — Transactional outbox, CDC and event schema evolution

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 56](56_consumers_ordering_retries_dlq.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lesson 56 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Why did polling with `id > last_seen` skip a row?
<details markdown="1"><summary>Answer</summary>IDs are assigned before commit; a lower ID can commit later (Lesson 45).</details>

{:start="2"}
2. What does an outbox make atomic?
<details markdown="1"><summary>Answer</summary>The state change and the record of the message to publish.</details>

{:start="3"}
3. Who must tolerate duplicates?
<details markdown="1"><summary>Answer</summary>Consumers (Lesson 52).</details>

## 1. Learning objectives

You will be able to:

- Explain the dual-write problem and solve it.
- Compare polling relays with change data capture.
- Operate a replication slot safely.
- Change event schemas without breaking consumers.

## 2. Context

```ts
await db.query('UPDATE appointment ...');   // committed
await broker.publish('BookingMoved', ...);  // crash here: the event never exists
```

Swapping the order publishes events for changes that may roll back. No ordering of two separate writes is safe.

## 3. Intuition

Put the letter in your own out-tray in the same motion as updating the file. A courier empties the tray later. The courier may deliver twice, but never forgets a letter that is in the tray.

## 4. Technical foundations

```mermaid
flowchart LR
  API --> TX
  subgraph TX["One database transaction"]
    A[("appointment")]
    O[("outbox")]
  end
  O --> W["WAL"]
  W --> R["Relay: poller or CDC"]
  R --> B[["Broker"]]
  B --> C["Idempotent consumers"]
```

Responsibilities: the API writes both rows; the relay publishes and records its position; consumers deduplicate. Failure points: a relay crash after publishing and before recording (duplicate), a stopped relay (backlog, retained WAL), and a relay that treats a failed publish as done (loss).

| Relay | Gains | Pays |
|---|---|---|
| Poll rows by state | Simple SQL | Query load, latency, no strict order |
| CDC (log-based) | Commit order, low lag, no polling | Slot and connector to operate |

**CDC** reads the database's change log. PostgreSQL offers logical decoding; Debezium is a widely used connector. Capturing your **business tables** directly exposes your schema as a public contract; capturing an **outbox table** publishes deliberate events.

## 5. Event design and evolution

```json
{ "id": "0192f1c4", "type": "booking.moved", "version": 1,
  "occurredAt": "2027-01-05T14:00:00Z", "aggregateId": "a1", "aggregateVersion": 7,
  "data": { "startsAt": "2027-01-06T15:00:00Z" } }
```

| Compatibility | Meaning | Upgrade first |
|---|---|---|
| Backward | New readers handle old data | Consumers |
| Forward | Old readers handle new data | Producers |
| Full | Both | Either |

Events stay in logs, outboxes and dead-letter queues, so old versions live long after a deploy.

Safe by default: add optional fields that have defaults; ignore unknown fields. Unsafe: rename, retype, remove required fields, or **change meaning** while keeping the shape. For a breaking change, publish both forms or a new type, migrate consumers, then stop the old one (expand and contract, Lesson 30).

## 6. Implementation labs

### 6.1 Logical decoding

Start a disposable PostgreSQL with `wal_level=logical`, then:

```sql
CREATE TABLE outbox(id bigserial PRIMARY KEY, type text, aggregate_id int);
SELECT pg_create_logical_replication_slot('relay', 'test_decoding');
```

Session 1: `BEGIN; INSERT INTO outbox(type,aggregate_id) VALUES ('slow',1); SELECT pg_sleep(2); COMMIT;`
Session 2: insert `'fast'`, then another insert that you `ROLLBACK`.
Read with `pg_logical_slot_get_changes` (consumes) or `pg_logical_slot_peek_changes` (does not).

Measured on PostgreSQL 16:

| Observation | Result |
|---|---|
| Read while `slow` is open | only `fast` (id 2) |
| Read after it commits | `slow` (id 1) appears; **not skipped** |
| Rolled-back insert | never appears |
| Peek twice | same changes |
| Get, then get | changes, then nothing |
| Retained WAL with idle consumer | 912 bytes → 51 MB after unrelated writes |

A relay that uses `get` before publishing loses events if publishing fails. Peek, publish, then advance with `pg_replication_slot_advance`, and accept duplicates. `test_decoding` is a demonstration plugin.

The last row is the operational trap: **an abandoned slot keeps WAL** and can fill the disk. Monitor it; `max_slot_wal_keep_size` limits retention at the price of invalidating the slot.

### 6.2 Compatibility

```js
// Can each reader version handle each event version?
const events = {
  v1:            { id: 'e1', appointmentId: 'a1', startsAt: '2027-01-05T15:00:00Z' },
  'v2 add field':{ id: 'e2', appointmentId: 'a1', startsAt: '2027-01-05T15:00:00Z', channel: 'web' },
  'v2 rename':   { id: 'e3', appointmentId: 'a1', startTime: '2027-01-05T15:00:00Z' },
  'v2 retype':   { id: 'e4', appointmentId: 'a1', startsAt: 1799161200 },
};
const need = (e, k) => { if (typeof e[k] !== 'string') throw new Error(`bad ${k}`); return e[k]; };
const readers = {
  'old reader':         (e) => ({ at: need(e, 'startsAt') }),
  'new reader, strict': (e) => ({ at: need(e, 'startsAt'), channel: need(e, 'channel') }),
  'new reader, default':(e) => ({ at: need(e, 'startsAt'), channel: e.channel ?? 'unknown' }),
};
for (const [reader, read] of Object.entries(readers))
  for (const [version, e] of Object.entries(events)) {
    let result = 'ok';
    try { read(e); } catch (err) { result = err.message; }
    console.log(`${reader.padEnd(20)} ${version.padEnd(13)} ${result}`);
  }
```

```text
old reader           v1            ok
old reader           v2 add field  ok
old reader           v2 rename     bad startsAt
old reader           v2 retype     bad startsAt
new reader, strict   v1            bad channel
new reader, strict   v2 add field  ok
new reader, strict   v2 rename     bad startsAt
new reader, strict   v2 retype     bad startsAt
new reader, default  v1            ok
new reader, default  v2 add field  ok
new reader, default  v2 rename     bad startsAt
new reader, default  v2 retype     bad startsAt
```

The strict new reader fails on **old** data: it is not backward compatible. A rename or retype breaks every reader here. These checks catch shape, not meaning.

**Extend:** write a CI test that runs every consumer against saved samples of every published version.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Thin event (IDs) | Small, little personal data | Consumers call back; see newer state |
| Fat event (state) | Autonomous consumers | Coupling, data spread |
| Schema registry | Enforced compatibility | Another dependency |
| Outbox | Atomic intent | Table cleanup, relay |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Relay down | Delayed side effects | Alert on oldest unpublished |
| Slot abandoned | Disk full | Monitor retention, drop unused slots |
| Failover | Slot position may be missing on the new primary | Check your version's slot failover support; be ready to replay |
| Incompatible producer deploy | Consumers dead-letter everything | Contract tests in CI |
| Outbox never pruned | Bloat | Partition or batch delete |

## 9. Production considerations

- Partition broker messages by `aggregateId`, and include `aggregateVersion`.
- Record an owner and a schema for each event type.
- Keep secrets and unnecessary personal data out of events.
- Plan backfill: CDC connectors have snapshot modes; read their semantics.

## 10. Common mistakes

- Publishing inside a transaction and assuming atomicity.
- Exposing table rows as your public events.
- Renaming a field "because all services deploy together".
- Forgetting old messages in retention.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain the dual-write problem.

**Level 2 — Apply.** Evolve `booking.moved` to carry a time zone without breaking anyone; give the deploy order.

**Level 3 — Implement.** Write a NestJS relay with peek, publish and advance; kill it between steps and count duplicates.

**Level 4 — Architect.** Design an event contract policy: naming, versioning, ownership, registry or tests, and deprecation.

## 12. System design questions

1. Which consumers would break if you renamed a column today?
2. How would a new service obtain history?
3. What is your response to a full outbox or a stuck slot?

## 13. Interview preparation

**"How do you update the database and publish an event reliably?"** Outbox plus relay, at-least-once, idempotent consumers. Mention ordering and monitoring.

## 14. Key takeaways

- Never dual-write.
- Log-based capture follows commit order.
- Slots need monitoring.
- Events are long-lived public contracts.

## 15. References

- Richardson, transactional outbox: https://microservices.io/patterns/data/transactional-outbox.html
- PostgreSQL, logical decoding: https://www.postgresql.org/docs/current/logicaldecoding.html
- Debezium, outbox event router: https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html
- Confluent, schema evolution and compatibility: https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html
- CloudEvents specification: https://cloudevents.io/

**Source types:** the outbox is an established pattern. The PostgreSQL results come from one run on version 16; Debezium and schema registries were not run. Event design advice is recommendation.

**Next:** Lesson 58 — Sagas: choreography and orchestration.
