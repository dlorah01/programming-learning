---
layout: default
title: "Lesson 45 — Physical, logical and vector clocks; causality and ordering"
---
# Lesson 45 — Physical, logical and vector clocks; causality and ordering

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 44](44_partial_failure_and_detection.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 44 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. Why can a paused node still write after being replaced?
<details markdown="1"><summary>Answer</summary>It does not know time passed or that it was suspected (Lesson 44).</details>

{:start="2"}
2. What can you conclude from silence?
<details markdown="1"><summary>Answer</summary>Only that no message arrived in time.</details>

{:start="3"}
3. What did optimistic concurrency use to detect a lost update?
<details markdown="1"><summary>Answer</summary>A version number checked in the write (Lesson 27).</details>

## 1. Learning objectives

You will be able to:

- Separate wall-clock time from elapsed time.
- Define happens-before and concurrency.
- Use Lamport and vector clocks and state what each cannot tell you.
- Spot ordering bugs caused by timestamps and sequence numbers.
- Choose the weakest ordering mechanism that is correct.

## 2. Context

A receptionist edits an appointment on the desk computer; the patient edits it on a phone. Which edit is later? "Compare `updatedAt`" sounds enough. It assumes that two clocks agree and that "later" means "should win". Both can be false.

## 3. Intuition

Two people in different cities keep their own watches. If Ana sends a letter and Luis replies to it, the reply certainly came after the letter, whatever the watches say. If both write without having read each other, neither is "after" in any meaningful sense. Distributed ordering is about **who could have known what**.

## 4. Technical foundations

### 4.1 Physical clocks

| Clock | Good for | Danger |
|---|---|---|
| Wall clock (`Date.now()`) | Timestamps for humans | Drifts; can be stepped backward or forward |
| Monotonic (`performance.now()`, `process.hrtime.bigint()`) | Measuring durations on one machine | Meaningless across machines |

NTP keeps clocks close but with error that depends on network and configuration. Do not assume a bound you have not measured and monitored. Google's Spanner is a well-known design that exposes an uncertainty interval (TrueTime) and waits it out before making a commit visible; that relies on specialized time infrastructure.

Use the monotonic clock for timeouts. Store instants as `timestamptz`. A future local appointment also needs its time-zone name, because offset rules can change.

PostgreSQL detail, measured in the lab: `now()` is the **transaction start** time, so after `pg_sleep(1)` `clock_timestamp() - now()` was 1.0 s.

### 4.2 Happens-before

Lamport (1978) defined `a → b` if:

1. `a` precedes `b` in the same process, or
2. `a` sends a message and `b` receives it, or
3. there is a chain of such steps.

If neither `a → b` nor `b → a`, the events are **concurrent**. Concurrent does not mean simultaneous. It means neither could have influenced the other.

```mermaid
sequenceDiagram
  participant A as Desk
  participant S as Server
  participant B as Phone
  Note over A,B: both read version 1
  A->>S: edit e1
  B->>S: edit e2 (never saw e1)
  S->>B: e1 and e2
```

Components: two clients that write and a server that holds the record. The failure point is the second write: it was based on version 1, so applying it silently discards `e1`, even though it arrived later.

### 4.3 Lamport clocks

Each process keeps a counter: increment before each event and on send; on receive set it to `max(own, received) + 1`.

Guarantee: if `a → b` then `L(a) < L(b)`. The converse is **false**: a smaller number does not prove causality. Adding a node ID as tie-breaker gives a total order that respects causality, which is consistent but arbitrary for concurrent events.

### 4.4 Vector clocks

Keep one counter per node. Increment your own; on receive take the element-wise maximum, then increment. `X` is before `Y` if every entry of `X` is ≤ `Y` and they differ. If each has some larger entry, they are **concurrent**.

```mermaid
flowchart LR
  V1["A:1"] --> V2["A:2 (desk)"]
  V1 --> V3["A:1, B:1 (phone)"]
  V2 --> M["A:3, B:1 (resolved)"]
  V3 --> M
```

The fork is a detected conflict; the merge node records that both were seen. Cost: size grows with the number of writers, so use one entry per replica, not per browser tab. Vector clocks **detect** conflicts; they do not resolve them.

### 4.5 Other tools

| Mechanism | Gives | Does not give |
|---|---|---|
| Version number on one record | Conflict detection with one authority | Order across records |
| Single log or partition | Total order within it | Order across partitions |
| Hybrid logical clock | Causality, close to physical time | Conflict detection |
| Time-ordered IDs (UUIDv7, RFC 9562) | Index locality, rough creation order | Commit or causal order |
| Fencing token | Rejects stale writers | Time ([Lesson 50](50_leader_election_leases_fencing.md)) |

## 5. Example: the appointment edit

You have one primary database, so do not build vector clocks. Use the version:

```sql
UPDATE appointment
SET starts_at = $1, version = version + 1
WHERE id = $2 AND version = $3;   -- 0 rows: someone else changed it
```

```ts
if (result.rowCount === 0) throw new ConflictException('Appointment changed; reload');
```

With HTTP this is `ETag` and `If-Match`, answered with `412 Precondition Failed`. Vector clocks become relevant when more than one replica accepts writes, such as an offline-capable app.

## 6. Implementation labs

### 6.1 Clocks in code

```js
// 1. Last-write-wins with a skewed clock
const lww = (a, b) => (b.ts > a.ts ? b : a);
const trueTime = 1_000_000;
const first  = { value: '10:00 slot', ts: trueTime + 5_000 };      // node A, clock 5 s fast
const second = { value: '11:00 slot', ts: trueTime + 1_000 };      // node B, correct, 1 s LATER
console.log('LWW keeps:', lww(first, second).value);

// 2. Lamport clock
class Lamport {
  t = 0;
  tick() { return ++this.t; }
  receive(remote) { this.t = Math.max(this.t, remote) + 1; return this.t; }
}
const a = new Lamport(), b = new Lamport();
const send = a.tick(), recv = b.receive(send);
const other = new Lamport(); other.tick();
console.log('Lamport: send', send, '< receive', recv, '; unrelated event', other.t, '(smaller, but not "before")');

// 3. Vector clocks
const inc = (v, n) => ({ ...v, [n]: (v[n] ?? 0) + 1 });
const merge = (x, y) => Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])]
  .map((k) => [k, Math.max(x[k] ?? 0, y[k] ?? 0)]));
function compare(x, y) {
  let less = false, more = false;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if ((x[k] ?? 0) < (y[k] ?? 0)) less = true;
    if ((x[k] ?? 0) > (y[k] ?? 0)) more = true;
  }
  return less && more ? 'concurrent' : less ? 'before' : more ? 'after' : 'equal';
}
const base = inc({}, 'A');
const deskEdit = inc(base, 'A');
const phoneEdit = inc(base, 'B');
console.log('base vs desk:', compare(base, deskEdit));
console.log('desk vs phone:', compare(deskEdit, phoneEdit));
const resolved = inc(merge(deskEdit, phoneEdit), 'A');
console.log('resolved', JSON.stringify(resolved), 'vs phone:', compare(resolved, phoneEdit));
```

Predict the output, then run `node clocks.mjs`. Measured output:

```text
LWW keeps: 10:00 slot
Lamport: send 1 < receive 2 ; unrelated event 1 (smaller, but not "before")
base vs desk: before
desk vs phone: concurrent
resolved {"A":3,"B":1} vs phone: after
```

Line 1 is the important one. The second write happened later, but a clock 5 s fast made **last-write-wins** keep the older value and discard the new one without any error.

### 6.2 Sequence order is not commit order

```sql
CREATE TABLE outbox (id bigserial PRIMARY KEY, note text,
                     created_at timestamptz NOT NULL DEFAULT now());
```

Session 1: `BEGIN; INSERT INTO outbox(note) VALUES ('slow transaction'); SELECT pg_sleep(2); COMMIT;`
Session 2, half a second later: `INSERT INTO outbox(note) VALUES ('fast transaction');`
Then poll with `SELECT id, note FROM outbox WHERE id > $last ORDER BY id`.

Result on PostgreSQL 16:

| Poll | Returned | Watermark after |
|---|---|---|
| While session 1 is open (`id > 0`) | `2 fast transaction` | 2 |
| After both commit (`id > 2`) | nothing | 2 |

Row 1, `slow transaction`, is **skipped forever**. Its ID was assigned first and committed last. The same applies to `created_at`.

Fix for a work queue: select by state, not by position.

```sql
SELECT id, note FROM outbox
WHERE published_at IS NULL          -- add this column
ORDER BY id
FOR UPDATE SKIP LOCKED
LIMIT 100;
```

This does not skip late commits, but it also gives **no strict order**, especially with several workers. If order matters per appointment, serialize per appointment or carry its version and let consumers ignore older ones.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Last-write-wins | Simple, converges | Silently loses data |
| Version check | No silent loss | Client must handle conflict |
| Lamport order | Cheap total order | Cannot detect concurrency |
| Vector clocks | Detects concurrency | Metadata and merge logic |
| Single sequencer | Real total order | Bottleneck and availability point |

## 8. Failure scenarios

| Scenario | Symptom | Mitigation |
|---|---|---|
| Clock stepped backward | Negative durations, odd expiries | Monotonic clock for durations |
| Skewed client clock | Stale edit wins | Server-assigned versions |
| Watermark polling | Lost events, no error | State column, or a log-based change feed ([Lesson 57](57_outbox_cdc_schema_evolution.md)) |
| Token expiry with skew | Random rejections | Small documented leeway, monitor offset |
| Cross-partition events | Cancel processed before create | Same partition key, versions, tolerant consumers |

## 9. Production considerations

- Monitor clock offset on every host and alert on it.
- Never trust a client's timestamp for conflict resolution.
- Include entity ID and version in every event.
- Check your database's documented conflict rule before enabling multi-writer replication.
- Test with a deliberately skewed clock and with out-of-order delivery.

## 10. Common mistakes

- Sorting events from different machines by timestamp and calling it history.
- Reading `L(a) < L(b)` as "a caused b".
- Assuming auto-increment IDs appear in order.
- Using `Date.now()` to measure latency.
- Building vector clocks where one row version is enough.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define happens-before and give a pair of concurrent events in a booking system.

**Level 2 — Apply.** By hand: A does an event and sends to B; B does two events and sends to C; C did one event before receiving. Write all Lamport and vector values.

**Level 3 — Implement.** Reproduce lab 6.2, add `published_at`, and show no row is skipped with two concurrent publishers. Then show an ordering violation.

**Level 4 — Architect.** Design offline editing for clinic notes: what metadata each change carries, how conflicts are detected, which fields merge automatically and which need a person.

## 12. System design questions

1. Where does your system rely on timestamps for correctness?
2. What order do consumers of appointment events actually need: global, per clinic or per appointment?
3. What would change if two regions accepted writes?

## 13. Interview preparation

**"Order events in a distributed system."** Ask which order is needed and why. Offer a single log per key first; explain Lamport and vector clocks and their limits; say why wall-clock time is risky.

**Follow-up:** "Can Lamport clocks detect conflicts?" No; vector clocks can.

## 14. Key takeaways

- Wall clocks tell approximate time, not causality.
- Lamport clocks respect causality; vector clocks also detect concurrency.
- Sequence assignment order is not commit order.
- Order per key is usually enough and much cheaper than global order.

## 15. References

- Lamport, "Time, Clocks, and the Ordering of Events": https://dl.acm.org/doi/10.1145/359545.359563
- Kulkarni et al., hybrid logical clocks: https://cse.buffalo.edu/tech-reports/2014-04.pdf
- Corbett et al., Spanner (OSDI 2012): https://research.google/pubs/pub39966/
- RFC 9562, UUIDs: https://www.rfc-editor.org/rfc/rfc9562
- PostgreSQL, date/time functions: https://www.postgresql.org/docs/current/functions-datetime.html
- PostgreSQL, sequence functions: https://www.postgresql.org/docs/current/functions-sequence.html

**Source types:** happens-before and logical clocks are theory and research. PostgreSQL and HTTP behavior is product and standard behavior; the labs were run once on Node 22 and PostgreSQL 16. Design advice is recommendation.

**Next:** Lesson 46 — Linearizable, sequential, causal and eventual consistency.
