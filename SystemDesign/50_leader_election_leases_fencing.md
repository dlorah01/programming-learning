---
layout: default
title: "Lesson 50 — Leader election, leases, fencing tokens and split-brain"
---
# Lesson 50 — Leader election, leases, fencing tokens and split-brain

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 49](49_consensus_raft_paxos.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 49 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Why can a minority leader not commit?
<details markdown="1"><summary>Answer</summary>It cannot reach a majority (Lesson 49).</details>

{:start="2"}
2. What can a paused process not know?
<details markdown="1"><summary>Answer</summary>That time passed and it was replaced (Lesson 44).</details>

{:start="3"}
3. Which clock measures durations?
<details markdown="1"><summary>Answer</summary>The monotonic clock of one machine (Lesson 45).</details>

## 1. Learning objectives

You will be able to:

- Decide whether you need a single leader at all.
- Explain leases and their timing assumptions.
- Use fencing tokens so stale holders cannot do damage.
- Prevent and recover from split-brain.

## 2. Context

Your NestJS service runs three instances, each with a `@Cron` job that sends appointment reminders. Patients get three reminders. "Let one instance do it" is a leader election problem, and the naive solution fails quietly.

## 3. Intuition

A hotel key card that expires. The holder may still believe the room is theirs after checkout time. Safety comes not from the guest remembering to leave, but from **the door refusing the old card**.

## 4. Technical foundations

### 4.1 First ask whether you need one

| Need | Without a leader |
|---|---|
| Send each reminder once | Claim rows with `FOR UPDATE SKIP LOCKED` (Lesson 45) |
| No double booking | Database constraint |
| Run a periodic job | External scheduler, plus an idempotent job |

Remember: claiming rows still allows a repeat if a worker crashes after sending and before recording. Idempotency remains necessary.

### 4.2 Election and leases

A **lease** is a lock that expires, so a dead holder cannot block forever. The holder renews it. Elections build on a consensus store (etcd, ZooKeeper, Kubernetes Lease objects) or, for modest needs, one database row.

```mermaid
sequenceDiagram
  participant A as Worker A
  participant S as Lease store
  participant B as Worker B
  participant R as Resource
  A->>S: acquire
  S-->>A: token 33, 300 ms
  Note over A: pause
  Note over S: lease expires
  B->>S: acquire
  S-->>B: token 34
  B->>R: write with 34
  A->>R: write with 33
  R-->>A: rejected
```

Responsibilities: the store grants one lease at a time and issues increasing tokens; workers renew and attach the token; the resource enforces it. Failure points: the pause, a lost renewal, the store being unavailable (nobody can lead), and a resource that ignores tokens.

A lease gives **mutual exclusion only under timing assumptions**. "Check the lease, then write" is not atomic: the pause can happen between the two.

### 4.3 Fencing tokens

A **fencing token** is a number that increases with each grant (an epoch, a Raft term, a revision). The protected resource rejects older ones. The check and the write must be atomic, in the resource.

A random lock value, as in a typical Redis `SET key value NX PX` lock, lets you release only your own lock but does not order holders, so it is not a fencing token. Kleppmann's critique of Redlock and Antirez's reply are worth reading together. A lock used only to avoid duplicate work (efficiency) can tolerate occasional failure; a lock protecting correctness cannot.

### 4.4 Split-brain

Two nodes both act as primary. Defenses, combined:

- Require a **majority** to elect.
- **Fence** the old primary: revoke its storage or network access, or power it off.
- Make the old primary **step down** when it cannot renew.
- Have clients or storage reject the old epoch.

## 5. Example: the reminder job

```ts
const epoch = await lease.tryAcquire('reminders', instanceId);   // undefined if held
if (!epoch) return;
for (const r of await claimDueReminders(epoch)) {
  await sms.send(r.phone, r.text, { idempotencyKey: r.id });     // if the provider supports it
}
```

The SMS provider knows nothing about your epochs. **Fencing cannot protect an external side effect**; only the provider's idempotency can. `lease`, `claimDueReminders` and `sms` are illustrative interfaces.

## 6. Implementation lab

```js
import pg from 'pg';
const db = () => new pg.Client({ connectionString: process.env.DATABASE_URL });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const a = db(), b = db(); await a.connect(); await b.connect();

await a.query(`DROP TABLE IF EXISTS lease, report;
  CREATE TABLE lease  (name text PRIMARY KEY, holder text, epoch bigint NOT NULL, expires_at timestamptz NOT NULL);
  CREATE TABLE report (id int PRIMARY KEY, written_by text, fence bigint NOT NULL);
  INSERT INTO lease  VALUES ('reminders', NULL, 0, '-infinity');
  INSERT INTO report VALUES (1, NULL, 0)`);

// Take the lease only if it has expired. The database clock decides; every takeover gets a higher epoch.
const acquire = async (c, me) => (await c.query(
  `UPDATE lease SET holder = $1, epoch = epoch + 1, expires_at = clock_timestamp() + interval '300 ms'
   WHERE name = 'reminders' AND expires_at < clock_timestamp() RETURNING epoch`, [me])).rows[0]?.epoch;

const writes = {
  unfenced: (c, me) => c.query('UPDATE report SET written_by = $1 WHERE id = 1', [me]),
  // the resource remembers the highest token it has seen
  seenToken: (c, me, t) => c.query('UPDATE report SET written_by = $1, fence = $2 WHERE id = 1 AND fence <= $2', [me, t]),
  // the resource asks the lease itself, locking it for the duration of the statement
  currentEpoch: (c, me, t) => c.query(
    `WITH l AS (SELECT epoch FROM lease WHERE name = 'reminders' AND epoch = $2 FOR SHARE)
     UPDATE report SET written_by = $1, fence = l.epoch FROM l WHERE id = 1`, [me, t]),
};

for (const [name, write] of Object.entries(writes)) {
  for (const newLeaderWritesFirst of [true, false]) {
    await a.query(`UPDATE lease SET expires_at = '-infinity'; UPDATE report SET written_by = NULL`);
    const ta = await acquire(a, 'A');
    await sleep(500);                                  // A "pauses" past its lease
    const tb = await acquire(b, 'B');
    if (newLeaderWritesFirst) await write(b, 'B', tb);
    const stale = await write(a, 'A', ta);             // A wakes up and carries on
    console.log(`${name.padEnd(13)} B wrote first=${String(newLeaderWritesFirst).padEnd(5)} tokens A=${ta} B=${tb}  ` +
      `stale write ${stale.rowCount ? 'ACCEPTED' : 'rejected'}`);
  }
}
await a.end(); await b.end();
```

Run with `DATABASE_URL=... node lease.mjs` against a disposable database (it drops its two tables). Measured on PostgreSQL 16:

```text
unfenced      B wrote first=true  tokens A=1 B=2  stale write ACCEPTED
unfenced      B wrote first=false tokens A=3 B=4  stale write ACCEPTED
seenToken     B wrote first=true  tokens A=5 B=6  stale write rejected
seenToken     B wrote first=false tokens A=7 B=8  stale write ACCEPTED
currentEpoch  B wrote first=true  tokens A=9 B=10  stale write rejected
currentEpoch  B wrote first=false tokens A=11 B=12  stale write rejected
```

- **Unfenced:** the paused holder overwrites the new one.
- **Highest token seen:** rejects the stale write only if the new leader **already wrote**. In the gap before that, the stale write is accepted. Fix it by having a new leader record its token on the resource **before** doing anything else.
- **Current epoch:** works here because lease and data share one database. An external resource cannot do this, so it relies on tokens it has seen.

The database clock decides expiry, so application clock differences do not matter. A database clock step still would.

**Extend:** add renewal every 100 ms that only succeeds for the current holder and epoch, and stop working when it fails. Explain why this narrows but does not close the window.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Short lease | Fast takeover | False takeovers, renewal load |
| Long lease | Stability | Long gap after a crash |
| Database row lease | No new infrastructure | Tied to database availability |
| etcd or ZooKeeper | Majority-based, watch support | Another system to operate |
| No leader (claim work) | Scales, no election | Needs per-item idempotency |

PostgreSQL **advisory locks** are another option: a session lock is released when the connection ends. A transaction-mode connection pooler breaks session-level locks (Lesson 30).

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Holder pauses | Two actors | Fencing, idempotency |
| Lease store unreachable | No leader; work waits | Alert on work age, not only process health |
| Renewal thread alive, worker stuck | Lease held forever, nothing done | Renew only as progress is made |
| Failover of an asynchronously replicated lock store | Lock granted twice | Consensus store, or tolerate duplicates |
| Token reset after restore | Old tokens look new | Persist and never reuse epochs |

## 9. Production considerations

- Alert on "no leader", on leader churn and on oldest unprocessed item.
- Log the epoch with every action.
- Test by pausing a process (`kill -STOP`, then `-CONT`), not only by killing it.
- Release the lease on graceful shutdown (Lesson 38).

## 10. Common mistakes

- Treating a lock with a TTL as guaranteed exclusion.
- Checking the lease in the application and writing afterwards.
- Using a fencing token nobody verifies.
- Building election when `SKIP LOCKED` was enough.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define lease, fencing token and split-brain.

**Level 2 — Apply.** Lease 10 s, renewal every 3 s, longest observed pause 12 s. What can happen? Is a 30 s lease a fix?

**Level 3 — Implement.** Solve the multi-instance cron with three processes, then `kill -STOP` the leader and report duplicates.

**Level 4 — Architect.** Design primary failover for a database: detection, decision, fencing, client rerouting, and return of the old primary.

## 12. System design questions

1. Which jobs in your system assume only one runner?
2. What harm would two runners do, and what prevents it?
3. How long can each job go without a leader?

## 13. Interview preparation

**"Design a distributed lock."** Ask whether it is for efficiency or correctness. Cover expiry, ownership, fencing and store failover, and offer a design that needs no lock.

## 14. Key takeaways

- A lease expires; the holder may not notice.
- Protect correctness at the resource with fencing.
- External effects need idempotency.
- Often the best election is none.

## 15. References

- Kleppmann, "How to do distributed locking": https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html
- Antirez, "Is Redlock safe?": http://antirez.com/news/101
- Redis, distributed locks: https://redis.io/docs/latest/develop/use/patterns/distributed-locks/
- Burrows, the Chubby lock service: https://research.google/pubs/pub27897/
- Kubernetes, Leases: https://kubernetes.io/docs/concepts/architecture/leases/
- PostgreSQL, advisory locks: https://www.postgresql.org/docs/current/explicit-locking.html

**Source types:** leases and fencing are established patterns and research. The lab was run once on Node 22 and PostgreSQL 16. Redis, etcd and Kubernetes behavior was not tested here.

**Next:** Lesson 51 — Two-phase commit and its alternatives.
