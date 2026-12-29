---
layout: default
title: "Lesson 46 — Linearizable, sequential, causal and eventual consistency"
---
# Lesson 46 — Linearizable, sequential, causal and eventual consistency

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 45](45_clocks_causality_ordering.md)

**Phase:** 5 — Distributed systems · **Prerequisites:** Lesson 45 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. When are two events concurrent?
<details markdown="1"><summary>Answer</summary>When neither happens-before the other (Lesson 45).</details>

{:start="2"}
2. Why can a user miss their own update on a replica?
<details markdown="1"><summary>Answer</summary>Replication lag (Lesson 28).</details>

{:start="3"}
3. What does serializable isolation promise?
<details markdown="1"><summary>Answer</summary>The result equals some serial order of the transactions (Lesson 27).</details>

## 1. Learning objectives

You will be able to:

- Define four consistency models and place them in order of strength.
- Judge a history of reads and writes against a model.
- Use session guarantees for user-facing needs.
- Distinguish consistency models from transaction isolation.
- State the guarantee each feature of a product needs.

## 2. Context

"The system is eventually consistent" and "we need strong consistency" are both too vague to design from. A consistency model is a **contract**: which values may a read return, given the writes around it?

## 3. Intuition

A shared clinic whiteboard:

- **Linearizable:** one board. Once a marker stroke is finished, everyone who looks afterwards sees it.
- **Sequential:** everyone sees the same series of changes in the same order, but possibly late.
- **Causal:** a reply is never visible before the question; unrelated notes may appear in different orders.
- **Eventual:** if people stop writing, all copies end up equal. Nothing is promised meanwhile.

## 4. Technical foundations

```mermaid
flowchart TB
  L["Linearizable"] --> S["Sequential"]
  S --> C["Causal"]
  C --> E["Eventual"]
```

An arrow means "a history allowed by the upper model is also allowed by the lower one", for causal to eventual in the usual sense of replicas that converge. Higher is easier to program and generally costs more coordination.

**Linearizability** (Herlihy and Wing, 1990): each operation appears to take effect at one instant between its start and end, and the order respects real time.

**Sequential consistency** (Lamport, 1979): there is one total order for all clients that keeps each client's own order. Real time between different clients is not required.

**Causal consistency:** operations related by happens-before are seen in that order by everyone. Concurrent writes may be seen in different orders.

**Eventual consistency:** without new writes, replicas converge. It is a liveness promise: it says nothing about **when**, or what you read before then. "Strong eventual consistency" adds that replicas which received the same updates are in the same state, the goal of CRDTs.

### 4.1 Session guarantees

Terry et al. (1994) named guarantees for one client:

| Guarantee | Meaning |
|---|---|
| Read your writes | You see what you wrote |
| Monotonic reads | You do not go back in time |
| Monotonic writes | Your writes apply in order |
| Writes follow reads | What you write after reading is ordered after it |

They are often what a user interface actually needs.

### 4.2 Not the same as isolation

| | Consistency model | Isolation level |
|---|---|---|
| Unit | Single operations on an object | Transactions over many objects |
| Question | How fresh and ordered are reads? | How do concurrent transactions interfere? |

Serializable alone does not require real-time order. **Strict serializability** is serializability plus real-time order. The C in ACID (invariants hold) is a third meaning of "consistency".

## 5. Example: reading with a lagging replica

```mermaid
sequenceDiagram
  participant U as User
  participant API
  participant P as Primary
  participant R as Replica
  U->>API: move appointment to 11:00
  API->>P: write
  P-->>API: version 1
  API-->>U: ok, token 1
  P--)R: replicate (lagging)
  U->>API: read with token 1
  API->>R: replica at version 0
  API->>P: fall back
  P-->>U: 11:00
```

Components: the API routes by the token, the primary holds the truth, the replica serves cheap reads. Failure points: replication lag (handled by fallback), a lost token (the guarantee silently disappears), and primary overload if the replica lags for everyone.

## 6. Implementation labs

### 6.1 A small checker

```js
// A history of operations on one register, initially 0. c = client, s/e = real start/end time.
const w = (c, v, s, e) => ({ c, type: 'w', v, s, e });
const r = (c, v, s, e) => ({ c, type: 'r', v, s, e });

// Is there one legal order of all operations that respects mustPrecede?
function search(ops, mustPrecede, value = 0) {
  if (ops.length === 0) return true;
  return ops.some((op) => {
    if (ops.some((o) => o !== op && mustPrecede(o, op))) return false;
    if (op.type === 'r' && op.v !== value) return false;
    return search(ops.filter((o) => o !== op), mustPrecede, op.type === 'w' ? op.v : value);
  });
}
const sameClient = (a, b) => a.c === b.c && a.e <= b.s;   // program order
const realTime = (a, b) => a.e < b.s;                     // finished before the other began
const linearizable = (h) => search(h, realTime);
const sequential = (h) => search(h, sameClient);

const histories = {
  'fresh read':        [w('A', 1, 0, 10), r('B', 1, 20, 30)],
  'stale read':        [w('A', 1, 0, 10), r('B', 0, 20, 30)],
  'read during write': [w('A', 1, 0, 30), r('B', 0, 10, 20)],
  'new then old':      [w('A', 1, 0, 50), r('B', 1, 10, 20), r('C', 0, 30, 40)],
  'own write lost':    [w('A', 1, 0, 10), r('A', 0, 20, 30)],
  'observers disagree':[w('A', 1, 0, 10), w('B', 2, 0, 10),
                        r('C', 1, 20, 30), r('C', 2, 40, 50), r('D', 2, 20, 30), r('D', 1, 40, 50)],
};
for (const [name, h] of Object.entries(histories))
  console.log(`${name.padEnd(20)} linearizable=${String(linearizable(h)).padEnd(6)} sequential=${sequential(h)}`);
```

For each history, decide both answers on paper **first**. Then run `node checker.mjs`:

| History | Linearizable | Sequential |
|---|---|---|
| fresh read | yes | yes |
| stale read | no | yes |
| read during write | yes | yes |
| new then old | no | yes |
| own write lost | no | no |
| observers disagree | no | no |

- A read overlapping a write may return either value.
- "New then old": once any client has seen the new value, linearizability forbids a later read of the old one.
- "Observers disagree": C sees 1 then 2, D sees 2 then 1. The writes are concurrent, so a causal system may allow this.

The checker tries all orders, so it only suits tiny histories. Real tools such as Jepsen's checkers analyze recorded histories with far better methods. Passing tests never proves a system linearizable.

### 6.2 Read your writes

```js
const primary = { version: 0, value: '10:00' };
const replica = { ...primary };
const write = (value, lagMs) => {
  primary.value = value; primary.version++;
  const copy = { ...primary };
  setTimeout(() => Object.assign(replica, copy), lagMs);
  return primary.version;                                   // the session token
};
const read = (minVersion = 0) => (replica.version >= minVersion
  ? { from: 'replica', ...replica } : { from: 'primary', ...primary });

const token = write('11:00', 100);
console.log('no token   ', read());
console.log('with token ', read(token));
console.log('other user ', read());
setTimeout(() => console.log('after 150ms', read(token)), 150);
```

Measured with `node session.mjs`: without a token the read returned the old `10:00`; with the token it went to the primary and returned `11:00`; **another user still saw `10:00`**; after 150 ms the replica served `11:00`. The token gives a per-session guarantee, not linearizability.

In PostgreSQL, the token can be the WAL position (`pg_current_wal_lsn()` after commit, compared with `pg_last_wal_replay_lsn()` on the replica). Setting `synchronous_commit = remote_apply` with a synchronous standby makes commit wait until that standby has applied the change, at the price of write latency and availability. It says nothing about other, asynchronous replicas.

## 7. Trade-offs

| Model or guarantee | Gains | Pays |
|---|---|---|
| Linearizable | Behaves like one copy | Coordination latency; unavailable for some nodes during partitions |
| Sequential | One agreed order | Reads may be old |
| Causal | No effect before cause, can stay available | Dependency tracking |
| Session guarantees | Good user experience cheaply | Only for that session |
| Eventual | Low latency, high availability | Application handles staleness and conflicts |

## 8. Failure scenarios

| Scenario | Symptom | Mitigation |
|---|---|---|
| Booking checks availability on a replica | Double booking | Decide inside a primary transaction with a constraint |
| Refresh hits another replica | Data appears, disappears | Monotonic reads via token or stickiness |
| Cache over a strong database | Path is no longer strong | State the guarantee end to end |
| Event arrives before the row is visible | "Not found" in consumer | Carry state or version, retry |
| Failover to a lagging replica | Acknowledged write gone | Synchronous replication for that data |

## 9. Production considerations

Write the guarantee next to each read path:

| Clinic feature | Needed guarantee |
|---|---|
| Claim a slot | Linearizable decision on the primary (constraint) |
| Patient sees own booking | Read your writes |
| Comment thread | Causal |
| Analytics dashboard | Eventual, with a shown "as of" time |
| Permission revocation | Fresh read, or a stated maximum staleness |

Measure staleness. A claim such as "within 5 seconds" is a service objective you monitor, not a property of "eventual".

## 10. Common mistakes

- Saying "strong" without naming the model.
- Confusing linearizable with serializable.
- Assuming one database means every read is fresh, while a cache or replica is in the path.
- Believing eventual consistency promises a time bound.
- Using a stale read to make a write decision.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define the four models in your own words.

**Level 2 — Apply.** Write two histories: one sequential but not linearizable with two writers, and one that violates monotonic reads. Check them with the tool.

**Level 3 — Implement.** Extend `session.mjs` with two replicas of different lag, and provide monotonic reads by updating the token after **each read**.

**Level 4 — Architect.** For every read path in a booking product, give the guarantee, the mechanism, the cost and the behavior during a partition.

## 12. System design questions

1. Which features must stop working rather than show stale data?
2. How would you keep read-your-writes across phone and desktop?
3. How does adding a CDN change your guarantees?

## 13. Interview preparation

**"Strong or eventual consistency?"** Refuse the global choice. Go per operation, name the model, and give the failure behavior.

**Follow-up:** "Linearizable versus serializable?" Single-object real-time behavior versus multi-object transaction equivalence.

## 14. Key takeaways

- A consistency model states which read results are legal.
- Linearizable respects real time; sequential only one agreed order.
- Session guarantees solve many user-visible problems.
- The guarantee of a path is limited by its weakest step.

## 15. References

- Jepsen, consistency models: https://jepsen.io/consistency
- Herlihy and Wing, linearizability: https://dl.acm.org/doi/10.1145/78969.78972
- Lamport, sequential consistency: https://doi.org/10.1109/TC.1979.1675439
- Ahamad et al., causal memory: https://doi.org/10.1007/BF01784241
- Terry et al., session guarantees: https://doi.org/10.1109/PDIS.1994.331722
- PostgreSQL, `synchronous_commit`: https://www.postgresql.org/docs/current/runtime-config-wal.html

**Source types:** the models are theory and research. PostgreSQL behavior is product documentation and was not tested here. The labs are in-memory models run on Node 22. The feature table is recommendation.

**Next:** Lesson 47 — CAP and PACELC with their assumptions.
