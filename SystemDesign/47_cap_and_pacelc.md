---
layout: default
title: "Lesson 47 — CAP and PACELC with their assumptions"
---
# Lesson 47 — CAP and PACELC with their assumptions

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 46](46_consistency_models.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 46 · **Study time:** 4–5 hours

---

## 0. Retrieval warm-up

1. What does linearizability require that sequential consistency does not?
<details markdown="1"><summary>Answer</summary>Respect for real-time order across clients (Lesson 46).</details>

{:start="2"}
2. Name a partial partition.
<details markdown="1"><summary>Answer</summary>A reaches B and C, but B cannot reach C (Lesson 44).</details>

{:start="3"}
3. What does synchronous replication cost?
<details markdown="1"><summary>Answer</summary>Write latency, and availability when the replica is unreachable (Lesson 28).</details>

## 1. Learning objectives

You will be able to:

- State the CAP result with its exact definitions.
- Explain why "pick two of three" misleads.
- Use PACELC to discuss normal operation.
- Decide per operation how to behave during a partition.

## 2. Context

"Postgres is CA, Mongo is CP, Cassandra is AP" is a common interview answer and a weak one. The theorem is narrow. Its value is one question: **when replicas cannot talk, do we refuse, or risk disagreeing?**

## 3. Intuition

Two receptionists share one appointment book by phone. The line dies. A patient asks either of them for the 10:00 slot. She can say "I cannot book until the line is back" (consistent), or "Done" (available) and risk that the other gave the same slot away. No clever wording gives both.

## 4. Technical foundations

### 4.1 The precise statement

Gilbert and Lynch (2002) proved Brewer's conjecture under these definitions:

| Letter | Meaning in the proof |
|---|---|
| **C** | Linearizability (Lesson 46) |
| **A** | Every request received by a non-failed node eventually gets a non-error response |
| **P** | The network may lose arbitrarily many messages between nodes |

In an asynchronous network with partitions, no system can guarantee both C and A.

```mermaid
flowchart TB
  P{"Partition now?"}
  P -- yes --> Q{"For this operation"}
  Q -- "keep one-copy behavior" --> CP["Some nodes refuse or wait"]
  Q -- "keep answering" --> AP["Copies may diverge; reconcile later"]
  P -- no --> E{"Latency or consistency?"}
  E -- "coordinate" --> EC["Slower, fresher"]
  E -- "answer locally" --> EL["Faster, possibly stale"]
```

The diagram is a decision flow, not components. Its failure points: a partition you detect late, and a reconciliation step nobody built.

### 4.2 Why "pick two" misleads

- You do not choose whether partitions happen. The choice is what to do **during** one.
- Outside a partition, CAP forbids nothing.
- Its A is strict: a system that stops the minority side is not "available" in this sense, though users on the majority side are fine.
- Its A says nothing about response time. A reply after an hour counts.
- Its C is not the C of ACID.
- Many real systems meet neither definition: a single primary with asynchronous replicas is not linearizable for replica reads, and not CAP-available for writes on the cut-off side.

So labels on whole products are unreliable. Behavior depends on configuration and on the operation.

### 4.3 PACELC

Abadi (2012): **if Partition, choose Availability or Consistency; Else, choose Latency or Consistency.** The "else" branch is what you pay every day.

Illustrative arithmetic with **assumed** round trips (not measurements):

| Commit waits for | Assumed RTT | Added per write | If that peer is unreachable |
|---|---|---|---|
| Nobody | — | ~0 ms | Writes continue; recent ones can be lost |
| Replica in same region | 1–2 ms | about 1–2 ms | Writes stall unless reconfigured |
| Replica in another continent | 100+ ms | 100+ ms | Writes stall unless reconfigured |

A transaction with several sequential cross-region round trips multiplies this.

## 5. Example: decide per operation

| Operation | During a partition | Why |
|---|---|---|
| Confirm a slot | Refuse on the cut-off side | Double booking harms a patient |
| Read today's schedule | Serve cached, marked "as of 10:42" | Stale is better than blank |
| Add a clinic note | Accept, merge later, keep both versions | Losing it is worse than a duplicate |
| Revoke access | Refuse sensitive actions if permission cannot be checked | Security |
| Page-view counter | Accept and merge | Low stakes |

A useful third option: accept a **request**, not a result. "We received your request and will confirm" stays available without promising the slot.

## 6. Implementation lab

```js
// Three copies of "who holds the 10:00 slot". A toy: real systems need a consensus protocol.
function run(mode) {
  const node = () => ({ value: 'free', ts: 0 });
  const nodes = { A: node(), B: node(), C: node() };
  let groups = [['A', 'B', 'C']], clock = 0;
  const log = [];
  const reachable = (n) => groups.find((g) => g.includes(n));

  function claim(at, who) {
    const g = reachable(at);
    if (mode === 'cp' && g.length < 2) return log.push(`${who} at ${at}: ERROR (no majority)`);
    if (nodes[at].value !== 'free') return log.push(`${who} at ${at}: rejected, taken`);
    const ts = ++clock;
    for (const n of g) Object.assign(nodes[n], { value: who, ts });
    log.push(`${who} at ${at}: CONFIRMED`);
  }

  groups = [['A'], ['B', 'C']];                       // partition
  claim('A', 'Ana');
  claim('B', 'Luis');
  groups = [['A', 'B', 'C']];                         // heal: highest timestamp wins
  const winner = Object.values(nodes).reduce((x, y) => (y.ts > x.ts ? y : x));
  for (const n of Object.values(nodes)) Object.assign(n, winner);
  console.log(`--- ${mode.toUpperCase()}\n${log.join('\n')}\nafter heal the slot holder is ${winner.value}`);
}
run('cp');
run('ap');
```

Predict both outputs, then run `node partition.mjs`:

```text
--- CP
Ana at A: ERROR (no majority)
Luis at B: CONFIRMED
after heal the slot holder is Luis
--- AP
Ana at A: CONFIRMED
Luis at B: CONFIRMED
after heal the slot holder is Luis
```

In AP mode **Ana was told "CONFIRMED" and then her booking vanished**. That is the real cost: not divergence itself but a promise broken silently. In CP mode she got an honest error.

Limits of this toy: copying to a majority is **not** enough for linearizability. A real system also has to handle leadership, partial writes and recovery, which is consensus ([Lesson 49](49_consensus_raft_paxos.md)). The toy also assumes an instantaneous, clean partition.

**Extend:** replace the overwrite on heal with a conflict list that records both claims and picks who must be contacted.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Refuse during partition | No conflicting promises | Errors for some users |
| Accept and reconcile | Keeps working | Merge logic, apologies, compensation |
| Accept as pending | Honest availability | Extra state and notification flow |
| Synchronous cross-region | Survives region loss without losing writes | Latency on every write |
| Asynchronous cross-region | Fast | Loses recent writes on failover |

## 8. Failure scenarios

| Scenario | Symptom | Mitigation |
|---|---|---|
| Both sides promoted | Two primaries | Quorum and fencing ([Lesson 50](50_leader_election_leases_fencing.md)) |
| Synchronous standby down | All writes hang | Several candidate standbys; documented fallback |
| Flapping link | Repeated mode changes | Hysteresis before switching back |
| Reconciliation never tested | Corrupted data after heal | Partition drills, conflict metrics |
| Dependency is "AP" behind your "CP" database | Hidden weaker guarantee | Analyze the whole request path |

## 9. Production considerations

- Write down, per operation, the partition behavior and the user message.
- Put a time limit on waiting; a stalled write is an outage with worse diagnostics.
- A single-region, multi-zone deployment still has partitions.
- Record RPO and RTO (Lesson 28) next to the replication choice.

## 10. Common mistakes

- Calling any single-node database "CA".
- Labelling a product instead of an operation and configuration.
- Ignoring latency because partitions are rare.
- Saying "eventual consistency" with no reconciliation rule.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define C, A and P as used in the proof.

**Level 2 — Apply.** For a chat app, classify send, read history and block user using PACELC.

**Level 3 — Implement.** Add the "pending" mode to `partition.mjs` and resolve pending claims after heal with a deterministic rule.

**Level 4 — Architect.** The product wants clinics in two continents, under 200 ms writes and no double booking. Show the tension with numbers, then propose a design (hint: where must each clinic's data be decided?).

## 12. System design questions

1. What should the booking page show when the database quorum is lost?
2. Which data can be assigned a home region?
3. Who handles the conflicts your design permits?

## 13. Interview preparation

**"Explain CAP."** Give the three definitions, say the choice applies during partitions, add PACELC, then apply it to two operations. Avoid product labels.

**Follow-up:** "Is your system CP or AP?" "It depends on the operation," followed by the table.

## 14. Key takeaways

- CAP is about linearizability versus total availability during partitions.
- Latency against consistency is the everyday trade-off.
- Decide per operation, and design the user message.
- Availability bought by weak consistency must be paid back by reconciliation.

## 15. References

- Gilbert and Lynch, Brewer's conjecture and the feasibility of CAP: https://dl.acm.org/doi/10.1145/564585.564601
- Brewer, "CAP Twelve Years Later": https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/
- Abadi, consistency trade-offs and PACELC: https://doi.org/10.1109/MC.2012.33
- Kleppmann, "Please stop calling databases CP or AP": https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html

**Source types:** CAP is a proven result under its definitions. PACELC is a framework. The latency figures are assumptions; the lab is a toy model. The per-operation table is recommendation.

**Next:** Lesson 48 — Leader, multi-leader and leaderless replication; quorums and conflicts.
