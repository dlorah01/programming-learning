---
layout: default
title: "Lesson 48 — Leader, multi-leader and leaderless replication; quorums and conflicts"
---
# Lesson 48 — Leader, multi-leader and leaderless replication; quorums and conflicts

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 47](47_cap_and_pacelc.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 46 (builds on 28) · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. What happens to a confirmed write under merge-by-timestamp?
<details markdown="1"><summary>Answer</summary>It can be silently discarded (Lessons 45 and 47).</details>

{:start="2"}
2. What does a vector clock detect?
<details markdown="1"><summary>Answer</summary>Whether two versions are ordered or concurrent.</details>

{:start="3"}
3. During a partition, what two options exist for an operation?
<details markdown="1"><summary>Answer</summary>Refuse or wait, or answer and risk divergence (Lesson 47).</details>

## 1. Learning objectives

You will be able to:

- Compare three replication topologies.
- Apply the quorum overlap rule and explain its limits.
- Choose a conflict strategy.
- Predict what a client observes after failures.

## 2. Context

Lesson 28 covered one primary with replicas. Multiple regions, offline devices and always-writable stores need other shapes. The question that separates them: **who may accept a write?**

## 3. Intuition

- **Single leader:** one person writes in the ledger; others copy it.
- **Multi-leader:** each branch writes in its own ledger and they exchange pages later.
- **Leaderless:** you tell several clerks at once, and later ask several and compare notes.

## 4. Technical foundations

```mermaid
flowchart TB
  subgraph SL["Single leader"]
    C1["Client"] --> L["Leader"] --> F1["Follower"]
  end
  subgraph ML["Multi-leader"]
    C2["Client EU"] --> LE["Leader EU"]
    C3["Client US"] --> LU["Leader US"]
    LE <--> LU
  end
  subgraph LL["Leaderless"]
    C4["Coordinator"] --> R1["Replica 1"]
    C4 --> R2["Replica 2"]
    C4 --> R3["Replica 3"]
  end
```

Responsibilities: a leader orders writes; followers copy; in the leaderless form a coordinator (client or node) fans out. Failure points: the single leader itself, the link between leaders (divergence), and any replica that misses a leaderless write.

| | Single leader | Multi-leader | Leaderless |
|---|---|---|---|
| Write conflicts | None between replicas | Yes | Yes |
| Write during leader or region loss | After failover | Yes, locally | Yes, if enough replicas |
| Order | Leader's log | Per leader only | None globally |
| Typical use | Relational databases | Multi-region, offline apps | Dynamo-style stores |

### 4.1 Quorums

With `N` replicas, a write waits for `W` acknowledgements and a read asks `R`. If `R + W > N`, every read set shares at least one replica with every acknowledged write set.

`N=3, W=2, R=2` tolerates one unavailable replica for both.

Overlap alone does **not** give linearizability:

- A write reaching fewer than `W` replicas fails but is not rolled back.
- Concurrent writes may arrive in different orders.
- **Sloppy quorums** store writes on stand-in nodes, so the sets need not overlap until **hinted handoff** returns them.
- Timestamp-based resolution depends on clocks.

Replicas are repaired by **read repair** (fix stale copies seen during reads) and **anti-entropy** (background comparison, often with Merkle trees).

The original Dynamo paper (2007) describes these ideas. Amazon DynamoDB is a different system; check each product's documented behavior.

### 4.2 Conflicts

| Strategy | Idea | Risk |
|---|---|---|
| Avoid | Give each record one home leader | Routing and failover rules |
| Last-write-wins | Highest timestamp survives | Silent loss |
| Keep siblings | Return all versions | Application must merge |
| Domain merge | Rules per field | Rules must be correct in any order |
| CRDT | Merge is commutative, associative, idempotent | Limited shapes; cannot enforce "only one" |

No merge function can make two patients share one slot. **Uniqueness needs coordination.**

## 5. Example: clinics in two regions

Give each clinic a **home region**. All writes for that clinic go there, so there are no write conflicts, and it remains single leader per clinic.

```mermaid
sequenceDiagram
  participant P as Patient (EU travel)
  participant G as EU edge
  participant H as Home region US
  participant E as EU replica
  P->>G: book slot
  G->>H: forward write
  H-->>G: confirmed
  H--)E: replicate
  G-->>P: confirmed
```

The edge routes by clinic ID, the home region decides, the EU copy serves reads. Failure points: home region unreachable (writes for those clinics stop), and lag on the EU copy (use the session token from Lesson 46).

## 6. Implementation lab

```js
const N = 3;
const subsets = (k) => [...Array(2 ** N).keys()]
  .map((m) => [...Array(N).keys()].filter((i) => m & (1 << i))).filter((s) => s.length === k);

// 1. After a write acknowledged by exactly W replicas, how many R-subsets miss it?
for (const [W, R] of [[1, 1], [2, 1], [2, 2], [3, 1], [1, 3]]) {
  let stale = 0, total = 0;
  for (const ws of subsets(W)) for (const rs of subsets(R)) { total++; if (!rs.some((i) => ws.includes(i))) stale++; }
  console.log(`W=${W} R=${R} R+W>N=${String(R + W > N).padEnd(5)} stale reads: ${stale}/${total}`);
}

// 2. A W=2 write that only reached replica 0: the client gets an error. What do R=2 readers see?
const replicas = [{ v: 'new', ts: 2 }, { v: 'old', ts: 1 }, { v: 'old', ts: 1 }];
const read = (ids) => ids.map((i) => replicas[i]).reduce((a, b) => (b.ts > a.ts ? b : a)).v;
console.log('after failed write:', subsets(2).map((s) => `{${s}}=${read(s)}`).join('  '));

// 3. Concurrent updates: last-write-wins against a grow-only counter (CRDT)
const lww = (a, b) => (b.ts > a.ts ? b : a);
const merged = lww({ count: 10 + 1, ts: 100 }, { count: 10 + 1, ts: 101 });
console.log('LWW: two increments of 10 give', merged.count);

const merge = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])]
  .map((k) => [k, Math.max(a[k] ?? 0, b[k] ?? 0)]));
const sum = (c) => Object.values(c).reduce((x, y) => x + y, 0);
const base = { A: 10 };
const atA = { ...base, A: 11 }, atB = { ...base, B: 1 };
console.log('G-counter gives', sum(merge(atA, atB)), '; merged twice', sum(merge(merge(atA, atB), atB)));
```

Predict every line, then run `node quorum.mjs`:

```text
W=1 R=1 R+W>N=false stale reads: 6/9
W=2 R=1 R+W>N=false stale reads: 3/9
W=2 R=2 R+W>N=true  stale reads: 0/9
W=3 R=1 R+W>N=true  stale reads: 0/3
W=1 R=3 R+W>N=true  stale reads: 0/3
after failed write: {0,1}=new  {0,2}=new  {1,2}=old
LWW: two increments of 10 give 11
G-counter gives 12 ; merged twice 12
```

Read the middle result carefully: the client was told the write **failed**, yet two of the three read pairs return `new` and one returns `old`. A later read can see the value disappear. A failed quorum write is an **unknown** outcome (Lesson 44).

The counter shows that last-write-wins lost an increment, while the grow-only counter (each replica increments only its own entry, merge takes the maximum) keeps both and tolerates duplicate delivery.

**Extend:** add read repair and show what changes for the failed write. Then add decrements with a second counter (PN-counter) and explain why that still cannot guarantee a stock never goes below zero.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Larger W | Durability, fresher reads | Slower, less available writes |
| Larger R | Fresher reads | Slower reads |
| Multi-leader | Local write latency | Conflicts |
| Home region per tenant | No conflicts | Remote users pay latency |
| CRDT | Automatic convergence | Metadata, restricted semantics |

## 8. Failure scenarios

| Scenario | Symptom | Mitigation |
|---|---|---|
| Replica returns after long outage | Deleted data reappears | Tombstones and repair within their retention |
| Bidirectional replication of a unique value | Replication stops or diverges | Partition ownership, non-colliding IDs |
| Clock skew with LWW | Newer data lost | Versions, monitor clocks |
| Hot key | One replica set saturates | Split or cache (Lesson 34) |
| Repair never runs | Slow silent divergence | Schedule and monitor it |

## 9. Production considerations

- PostgreSQL logical replication is not a conflict-free multi-leader system; read its documented conflict behavior before writing on both sides.
- Model deletes explicitly (tombstones) in anything that merges.
- Monitor replica lag, hint backlog, repair status and conflict counts.
- Keep a way to inspect discarded versions for important data.

## 10. Common mistakes

- "`R + W > N` means strongly consistent."
- Choosing multi-leader for availability without a conflict plan.
- Treating a failed quorum write as not applied.
- Using CRDTs for constraints they cannot enforce.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain the three topologies and one failure for each.

**Level 2 — Apply.** For `N=5`, list `(W, R)` pairs with overlap and state the failures each tolerates.

**Level 3 — Implement.** Build an observed-remove set for clinic tags and test that merge order does not matter.

**Level 4 — Architect.** Design offline check-in for a clinic whose internet fails: what may be written locally, what may not, and how it merges.

## 12. System design questions

1. Which tables could safely be multi-leader?
2. How do you move a clinic to another home region without two leaders?
3. What would you show a user whose change lost a conflict?

## 13. Interview preparation

**"What does quorum guarantee?"** Overlap under strict quorums, then list failed writes, concurrency and sloppy quorums.

**Follow-up:** "Design multi-region writes." Start by asking which invariants exist, then prefer ownership over merging.

## 14. Key takeaways

- Topology is decided by who may accept writes.
- Quorum overlap is necessary for fresh quorum reads, not sufficient for linearizability.
- Avoiding conflicts beats resolving them.
- Invariants like uniqueness require coordination.

## 15. References

- DeCandia et al., Dynamo (SOSP 2007): https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf
- Shapiro et al., Conflict-free Replicated Data Types: https://inria.hal.science/inria-00609399
- Apache Cassandra, Dynamo-style architecture: https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html
- PostgreSQL, logical replication conflicts: https://www.postgresql.org/docs/current/logical-replication-conflicts.html

**Source types:** quorum and CRDT properties are theory; Dynamo is a published system design; product behavior is documentation and was not tested here. The lab is an in-memory model.

**Next:** Lesson 49 — Consensus, Raft and Paxos.
