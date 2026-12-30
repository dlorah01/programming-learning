---
layout: default
title: "Lesson 51 — Two-phase commit and its alternatives"
---
# Lesson 51 — Two-phase commit and its alternatives

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 50](50_leader_election_leases_fencing.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lessons 27 and 49 · **Study time:** 5–6 hours

---

## 0. Retrieval warm-up

1. What does a database transaction make atomic, and where does that stop?
<details markdown="1"><summary>Answer</summary>Its own reads and writes; not other systems or external calls (Lesson 27).</details>

{:start="2"}
2. What can a consensus group do after losing a minority?
<details markdown="1"><summary>Answer</summary>Keep committing (Lesson 49).</details>

{:start="3"}
3. What does a timeout tell you?
<details markdown="1"><summary>Answer</summary>The outcome is unknown (Lesson 44).</details>

## 1. Learning objectives

You will be able to:

- Trace two-phase commit and its failure cases.
- Explain why it can block.
- Compare it with outbox, saga and reservation approaches.
- Decide when cross-system atomicity is worth its cost.

## 2. Context

Booking with a deposit touches your database and a payment provider. Splitting into services adds a billing database. "Both or neither" was free inside one transaction. Across systems it is expensive or impossible.

## 3. Intuition

A wedding: the officiant asks each person "do you?" Only when both have said yes is it declared. After saying yes you cannot walk away on your own. If the officiant faints before declaring, both stand waiting.

## 4. Technical foundations

### 4.1 The protocol

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant B as Booking DB
  participant P as Billing DB
  C->>B: prepare
  C->>P: prepare
  B-->>C: yes (durably recorded)
  P-->>C: yes (durably recorded)
  C->>C: write decision: commit
  C->>B: commit
  C->>P: commit
```

Responsibilities: the coordinator collects votes and durably records the decision; participants must, once they vote yes, be able to commit **or** abort even after a restart. Failure points:

| Failure | Result |
|---|---|
| Participant fails before voting | Abort |
| Coordinator fails before deciding | Prepared participants wait |
| Coordinator fails after deciding, before telling all | Some committed, others wait |
| Participant fails after voting yes | It must learn the decision on recovery |

A prepared participant that has not heard the decision is **in doubt**. It cannot safely decide alone, and it keeps its locks. This is why 2PC is called blocking.

Three-phase commit adds a phase to reduce blocking but depends on timing assumptions, and is rarely used. Replicating the coordinator and participants with consensus removes single points of failure; Gray and Lamport's Paxos Commit formalizes this, and some distributed databases run 2PC over consensus groups internally.

2PC gives atomic **commit**. It does not by itself give isolation across participants: a reader may see one side committed before the other.

### 4.2 Alternatives

| Approach | How | Guarantee | Cost |
|---|---|---|---|
| Keep it in one database | Modular monolith, one transaction | Full ACID | Coupled storage |
| Outbox | Write state and message atomically; deliver later | Eventual, at-least-once | Consumers must deduplicate ([Lesson 57](57_outbox_cdc_schema_evolution.md)) |
| Saga | Local transactions plus compensations | Eventual; intermediate states visible | Compensation design ([Lesson 58](58_sagas_choreography_orchestration.md)) |
| Reservation (try, confirm, cancel) | Hold resource with expiry, then confirm | No oversell, temporary holds | Expiry and confirm races |
| Reconciliation | Compare and repair | Detects what others miss | Delay, manual cases |

A compensation is a **new** action, such as a refund, not an erasure of the past.

## 5. Example: booking with a deposit

A payment provider will not join your two-phase commit. Use reservation plus idempotency:

```mermaid
stateDiagram-v2
  [*] --> Held: slot reserved for 10 min
  Held --> Paying: charge with idempotency key
  Paying --> Confirmed: success
  Paying --> Released: definite decline
  Paying --> Unknown: timeout
  Unknown --> Confirmed: provider says charged
  Unknown --> Released: provider says not charged
  Confirmed --> Refunded: cancellation
  Held --> Released: expired
```

```sql
UPDATE slot SET status = 'held', held_by = $1, held_until = now() + interval '10 minutes'
WHERE id = $2 AND (status = 'free' OR (status = 'held' AND held_until < now()));
```

The status condition prevents two holders. Decide what happens when a charge succeeds after the hold expired: usually an automatic refund and a clear message. The `Paying` and `Unknown` states must not expire blindly.

## 6. Implementation lab

Use a disposable PostgreSQL with `max_prepared_transactions = 10` (the default 0 disables the feature). Create databases `booking` and `billing`:

```sql
-- booking
CREATE TABLE slot(id int PRIMARY KEY, patient text);
INSERT INTO slot VALUES (1, NULL), (2, NULL);
-- billing
CREATE TABLE account(id int PRIMARY KEY, balance int CHECK (balance >= 0));
INSERT INTO account VALUES (1, 100);
```

Phase 1, with you as the coordinator:

```sql
-- in booking
BEGIN; UPDATE slot SET patient = 'Ana' WHERE id = 1; PREPARE TRANSACTION 'b-1';
-- in billing
BEGIN; UPDATE account SET balance = balance - 30 WHERE id = 1; PREPARE TRANSACTION 'p-1';
```

Now "crash" (close the sessions). Predict, then check:

```sql
SELECT gid, database FROM pg_prepared_xacts;
SET lock_timeout = '1s';
UPDATE slot SET patient = 'Luis' WHERE id = 1;     -- in booking
```

Measured on PostgreSQL 16:

| Check | Result |
|---|---|
| `pg_prepared_xacts` | `b-1` and `p-1` present |
| Reading slot 1 | still free |
| Updating slot 1 | cancelled by lock timeout |
| After a server restart | both still prepared |
| `COMMIT PREPARED` on each | patient `Ana`, balance 70 |

No session owns these transactions, yet they hold locks, survive restarts and wait for a decision. A forgotten one also holds back vacuum cleanup.

**Extend:** commit only `b-1`, then describe what each reader sees and what your recovery process needs to have recorded to finish correctly.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| 2PC | Atomic commit | Blocking, latency, all participants must be available |
| Saga | Availability, loose coupling | Visible intermediate states, compensations |
| Outbox | No dual write, simple | Delay and duplicates |
| One database | Simplest and strongest | Less independence |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Orphaned prepared transaction | Locks, bloat | Alert on age; recovery process |
| Operator resolves one side by hand | Permanent inconsistency | Decide from the coordinator's log |
| Compensation fails | Stuck saga | Retries, then a human queue |
| Expiry races confirmation | Charge without booking | Conditional update, refund path |

## 9. Production considerations

- Prefer to move the boundary so that the invariant lives in one store.
- If you use prepared transactions, monitor `pg_prepared_xacts.prepared` and own a recovery runbook.
- Give every distributed operation an ID, a state record and a reconciliation job.

## 10. Common mistakes

- Calling an API inside a database transaction and believing it is atomic.
- Treating a compensation as a rollback.
- Using 2PC across services with independent uptime.
- Splitting services through the middle of an invariant.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain the in-doubt state.

**Level 2 — Apply.** For each step of the deposit state machine, give the effect of a crash just before and just after it.

**Level 3 — Implement.** Write a tiny coordinator that logs its decision before committing and recovers prepared transactions on startup. Kill it at each point.

**Level 4 — Architect.** Billing must become a separate service. Argue for or against, then design the booking flow and its reconciliation.

## 12. System design questions

1. Which of your operations truly need all-or-nothing?
2. Which intermediate states may a user see?
3. What is the manual procedure when automation gives up?

## 13. Interview preparation

**"Why not 2PC in microservices?"** Blocking, coupled availability, limited support in APIs and brokers. Then give an alternative and admit what it loses.

## 14. Key takeaways

- 2PC is atomic but can block with locks held.
- External providers need idempotency, states and reconciliation.
- Alternatives trade atomicity and isolation for availability.
- The cheapest distributed transaction is the one you avoid.

## 15. References

- PostgreSQL, `PREPARE TRANSACTION`: https://www.postgresql.org/docs/current/sql-prepare-transaction.html
- Gray and Lamport, "Consensus on Transaction Commit": https://www.microsoft.com/en-us/research/publication/consensus-on-transaction-commit/
- Helland, "Life beyond Distributed Transactions": https://queue.acm.org/detail.cfm?id=3025012
- Garcia-Molina and Salem, "Sagas": https://dl.acm.org/doi/10.1145/38713.38742

**Source types:** protocol properties are theory and research. The lab was run once on PostgreSQL 16. The booking design is recommendation and was not implemented.

**Next:** Lesson 52 — Idempotency, deduplication and the limits of exactly-once.
