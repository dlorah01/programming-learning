---
layout: default
title: "Lesson 49 — Consensus, Raft and Paxos"
---
# Lesson 49 — Consensus, Raft and Paxos

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 48](48_replication_topologies_quorums.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 48 · **Study time:** 7–8 hours

---

## 0. Retrieval warm-up

1. Why is quorum overlap alone not linearizability?
<details markdown="1"><summary>Answer</summary>Failed partial writes, concurrency and sloppy quorums (Lesson 48).</details>

{:start="2"}
2. Why can failure never be detected with certainty?
<details markdown="1"><summary>Answer</summary>Slow and dead look the same (Lesson 44).</details>

{:start="3"}
3. Which invariants need coordination?
<details markdown="1"><summary>Answer</summary>Uniqueness and other "only one" rules.</details>

## 1. Learning objectives

You will be able to:

- State what consensus guarantees and what it needs.
- Trace Raft elections, replication and commit.
- Compute fault tolerance for a cluster size.
- Relate Paxos to Raft.
- Decide when to use an existing consensus service.

## 2. Context

Failover (Lesson 28) asks: who is primary now? If two monitors answer differently, you have two primaries. **Consensus** lets a group agree on values, and keep that agreement through crashes and message loss. You will rarely implement it. You constantly depend on it: etcd behind Kubernetes, ZooKeeper, and replicated databases.

## 3. Intuition

A committee keeps one numbered minute book. A chair proposes each line. A line is official once **most members** have written it down. A new chair must be voted in by most members, and members refuse a candidate whose book is older than theirs. Since any two majorities share a member, official lines are never forgotten.

## 4. Technical foundations

### 4.1 The problem

| Property | Meaning |
|---|---|
| Agreement | No two correct nodes decide differently |
| Validity | The decided value was proposed |
| Termination | Correct nodes eventually decide |

Safety (the first two) must hold even with arbitrary delays. Termination needs timing to be well behaved often enough, which is how practical protocols live with the FLP result.

With crash faults, `2f + 1` nodes tolerate `f` failures:

| Nodes | Majority | Failures tolerated |
|---|---|---|
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |

Raft and classic Paxos assume nodes do not lie. Byzantine consensus is a different family.

### 4.2 Raft

Raft (Ongaro and Ousterhout, 2014) was designed to be understandable.

```mermaid
stateDiagram-v2
  [*] --> Follower
  Follower --> Candidate: election timeout
  Candidate --> Leader: majority of votes
  Candidate --> Candidate: split vote, retry
  Candidate --> Follower: sees current leader or newer term
  Leader --> Follower: sees newer term
```

- **Term:** a logical election number. A node that sees a higher term steps down.
- **Election:** randomized timeouts make repeated split votes unlikely. Each node votes once per term, and only for a candidate whose log is **at least as up to date** (higher last term, or same term and at least as long).
- **Replication:** the leader appends and sends entries. A follower rejects entries whose preceding entry does not match, and the leader backs up until logs agree.
- **Commit:** an entry from the **leader's current term** stored on a majority is committed, together with all before it.

```mermaid
sequenceDiagram
  participant C as Client
  participant L as Leader
  participant F1 as Follower 1
  participant F2 as Follower 2
  C->>L: command
  L->>L: append and persist
  L->>F1: AppendEntries
  L--xF2: AppendEntries lost
  F1-->>L: stored
  L->>L: majority, commit and apply
  L-->>C: result
```

Responsibilities: the leader orders, followers persist, each node applies committed entries to its state machine in order. Failure points: a lost message (retried), the leader dying before replying (the client gets an unknown outcome and must retry idempotently), and slow disks, since votes and entries must be persisted before answering.

**Reads:** a partitioned old leader may not know it was replaced. A linearizable read must confirm leadership with a majority, or rely on a lease with timing assumptions ([Lesson 50](50_leader_election_leases_fencing.md)).

### 4.3 Paxos

Lamport's Paxos decides one value in two phases: **prepare** (get a majority to promise to ignore older proposal numbers, and learn any accepted value) and **accept** (ask them to accept a value, which must be the previously accepted one if there was any). **Multi-Paxos** keeps a stable leader to skip the first phase and builds a log, which makes it close in spirit to Raft. Real implementations differ in details; Raft specifies more of them.

## 5. Example: what consensus is for

| Use it for | Do not use it for |
|---|---|
| Cluster metadata, leader choice | Every row of your appointment data |
| Configuration, locks with fencing | High-volume logs or metrics |
| Ordering for a replicated database (inside it) | Cross-service business workflows |

For the clinic SaaS: PostgreSQL plus a managed failover mechanism. The slot rule stays a database constraint on one primary. You do not build Raft.

## 6. Implementation lab

```js
// A teaching subset of Raft: elections, log replication and the commit rule. No timers, no persistence.
const nodes = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, term: 0, votedFor: null, log: [], commit: 0 }));
const [A, B, C, D, E] = nodes;
const majority = 3;
const lastTerm = (n) => n.log.at(-1)?.term ?? 0;
const show = (n) => `${n.id}[${n.log.map((e) => `${e.cmd}@${e.term}`).join(' ')}] commit=${n.commit}`;

function elect(c, peers) {
  c.term++; c.votedFor = c.id;
  let votes = 1;
  for (const p of peers) {
    if (c.term > p.term) { p.term = c.term; p.votedFor = null; }
    const upToDate = lastTerm(c) > lastTerm(p) || (lastTerm(c) === lastTerm(p) && c.log.length >= p.log.length);
    if (c.term === p.term && p.votedFor === null && upToDate) { p.votedFor = c.id; votes++; }
  }
  console.log(`${c.id} campaigns in term ${c.term}: ${votes} votes -> ${votes >= majority ? 'LEADER' : 'not elected'}`);
}

function replicate(leader, peers) {
  let copies = 1;
  for (const p of peers) {
    if (p.term > leader.term) continue;                       // stale leader is refused
    p.term = leader.term;
    let i = 0;                                                // first position that differs
    while (i < leader.log.length && p.log[i]?.term === leader.log[i].term) i++;
    if (i < leader.log.length) p.log.splice(i, Infinity, ...leader.log.slice(i));
    copies++;
  }
  // Only an entry of the current term is committed by counting copies.
  if (copies >= majority && lastTerm(leader) === leader.term) {
    leader.commit = leader.log.length;
    for (const p of peers) if (p.term === leader.term) p.commit = leader.commit;
  }
  console.log(`${leader.id} replicates (term ${leader.term}): ${copies} copies, ${show(leader)}`);
}
const append = (n, cmd) => n.log.push({ term: n.term, cmd });

elect(A, [B, C, D, E]);
append(A, 'x=1'); replicate(A, [B, C, D, E]);

console.log('--- partition {A,B} | {C,D,E}');
append(A, 'x=2'); replicate(A, [B]);
elect(C, [D, E]);
append(C, 'x=3'); replicate(C, [D, E]);

console.log('--- heal');
replicate(A, [B, C, D, E]);                                   // old leader, old term
replicate(C, [A, B, D, E]);
console.log(nodes.map(show).join('\n'));

console.log('--- a node that missed entries campaigns');
E.log.length = 1;                                             // pretend E lost its later entry
elect(E, [A, B, C, D]);
```

Run `node raft.mjs`, predicting each line first:

```text
A campaigns in term 1: 5 votes -> LEADER
A replicates (term 1): 5 copies, A[x=1@1] commit=1
--- partition {A,B} | {C,D,E}
A replicates (term 1): 2 copies, A[x=1@1 x=2@1] commit=1
C campaigns in term 2: 3 votes -> LEADER
C replicates (term 2): 3 copies, C[x=1@1 x=3@2] commit=2
--- heal
A replicates (term 1): 2 copies, A[x=1@1 x=2@1] commit=1
C replicates (term 2): 5 copies, C[x=1@1 x=3@2] commit=2
A[x=1@1 x=3@2] commit=2
B[x=1@1 x=3@2] commit=2
C[x=1@1 x=3@2] commit=2
D[x=1@1 x=3@2] commit=2
E[x=1@1 x=3@2] commit=2
--- a node that missed entries campaigns
E campaigns in term 3: 1 votes -> not elected
```

- The minority leader `A` stored `x=2` but **could not commit** it.
- The majority side elected `C` and made progress.
- After healing, `x=2` was overwritten. That is correct, because it was never acknowledged as committed.
- A node with a shorter log could not get elected.

This is **not** a correct Raft: no timers, persistence, message loss, or stepping down of the old leader. It only shows three rules.

**Extend:** remove the up-to-date check in `elect`, then construct a sequence where a committed entry is lost.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| 5 nodes over 3 | Survives two failures | More messages, cost |
| Spread across regions | Survives region loss | Every commit pays cross-region latency |
| Leader-based | Simple ordering | Leader is a throughput limit; pause during election |
| Managed service | Proven implementation | Dependency and its limits |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Majority lost | No writes | Place nodes in independent failure domains; recovery runbook |
| Slow disk on leader | Latency, spurious elections | Monitor fsync latency |
| Timeouts too short | Election storms | Tune to measured network and pauses |
| Two nodes in one zone of three | One zone loss stops the cluster if it held the majority | One voter per zone |
| Forced recovery from a minority | Committed data can be lost | Last resort, documented |

## 9. Production considerations

- Use a maintained, well-tested implementation.
- Watch leader changes, commit latency, fsync latency and storage size.
- Keep the data small; snapshots and compaction matter.
- Change membership one controlled step at a time, as your product documents.

## 10. Common mistakes

- Using an even number of voters and expecting more tolerance.
- Treating a timeout from the leader as "not committed".
- Reading from a follower and assuming it is current.
- Writing your own consensus.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain term, election restriction and commit rule.

**Level 2 — Apply.** Five nodes, two down, then the leader partitioned with one follower. What can proceed?

**Level 3 — Explore.** Use the visualization at raft.github.io, or run a three-node etcd cluster, stop the leader and record what clients see and for how long.

**Level 4 — Architect.** Where does your stack already rely on consensus? For each, what happens to your users when it loses quorum?

## 12. System design questions

1. Three data centres or two plus a witness: what changes?
2. Which operations should continue when the coordination service is down?
3. How would a client safely retry after a leader change?

## 13. Interview preparation

**"Explain Raft."** Terms, election, replication, commit, and why majorities overlap. Then give one partition scenario.

**Follow-up:** "Why not commit old-term entries by counting?" A later leader could still overwrite them; committing a current-term entry secures them (section 5.4.2 of the paper).

## 14. Key takeaways

- Consensus gives agreement that survives a minority of crashes.
- Majorities overlap; that is the core.
- A minority side cannot commit.
- Safety never depends on timing; progress does.

## 15. References

- Ongaro and Ousterhout, Raft (extended): https://raft.github.io/raft.pdf
- Raft site and visualization: https://raft.github.io/
- Lamport, "Paxos Made Simple": https://lamport.azurewebsites.net/pubs/paxos-simple.pdf
- Howard et al., Flexible Paxos: https://arxiv.org/abs/1608.06696
- etcd documentation: https://etcd.io/docs/

**Source types:** consensus properties and protocols are research. Deployment guidance is recommendation. The lab is a partial teaching model, run once on Node 22; etcd was not run.

**Next:** Lesson 50 — Leader election, leases, fencing tokens and split-brain.
