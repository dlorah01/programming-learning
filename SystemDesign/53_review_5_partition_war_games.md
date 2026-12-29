---
layout: default
title: "Lesson 53 — Review 5: partition war games"
---
# Lesson 53 — Review 5: partition war games

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 52](52_idempotency_deduplication_exactly_once.md)

**Phase:** 5 — Distributed systems (review) · **Prerequisites:** Lessons 44–52 · **Study time:** 8 hours plus the project

---

## 1. Purpose and objectives

No new theory. You will defend guarantees under failure: state them, attack them, and say what a user sees.

## 2. Part A — Rapid recall (20 minutes, closed book)

1. Name the three outcomes of a remote call.
<details markdown="1"><summary>Answer</summary>Success, failure, unknown (Lesson 44).</details>

{:start="2"}
2. Vector clocks detect something Lamport clocks cannot. What?
<details markdown="1"><summary>Answer</summary>Concurrency (Lesson 45).</details>

{:start="3"}
3. Which model forbids reading an old value after someone else read the new one?
<details markdown="1"><summary>Answer</summary>Linearizability (Lesson 46).</details>

{:start="4"}
4. What do C and A mean in the CAP proof?
<details markdown="1"><summary>Answer</summary>Linearizability; every request to a non-failed node gets a non-error response (Lesson 47).</details>

{:start="5"}
5. Why is `R + W > N` not enough for linearizability?
<details markdown="1"><summary>Answer</summary>Failed partial writes, concurrency, sloppy quorums (Lesson 48).</details>

{:start="6"}
6. How many failures do 5 voters tolerate?
<details markdown="1"><summary>Answer</summary>Two (Lesson 49).</details>

{:start="7"}
7. Who must check a fencing token?
<details markdown="1"><summary>Answer</summary>The protected resource (Lesson 50).</details>

{:start="8"}
8. What can a prepared participant do without the coordinator?
<details markdown="1"><summary>Answer</summary>Not decide safely on its own; it waits and holds locks (Lesson 51).</details>

{:start="9"}
9. Where must the dedup record be committed?
<details markdown="1"><summary>Answer</summary>Atomically with the effect (Lesson 52).</details>

## 3. Part B — War game 1: three designs (90 minutes)

```js
// Three replicas, random one-node partitions and failovers. Usage: node war.mjs [seeds]
const newer = (a, b) => (a.log.at(-1)?.epoch ?? 0) - (b.log.at(-1)?.epoch ?? 0) || a.log.length - b.log.length;

function game(seed, { writeQuorum, confirmReads }) {
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (n) => Math.floor(rand() * n);
  const nodes = [0, 1, 2].map(() => ({ epoch: 1, log: [] }));
  let leader = 0, previous = 0, epoch = 1, isolated = null, nextId = 0;
  const acked = [], stats = { stale: 0, refused: 0 };

  const reaches = (a, b) => a === b || (a !== isolated && b !== isolated);
  const followers = (l) => nodes.filter((n, i) => i !== l && reaches(l, i) && n.epoch <= nodes[l].epoch);
  const replicate = (l) => {
    const fs = followers(l);
    for (const f of fs) Object.assign(f, { epoch: nodes[l].epoch, log: [...nodes[l].log] });
    return 1 + fs.length;                                        // number of copies
  };

  for (let step = 0; step < 300; step++) {
    const r = rand();
    if (r < 0.08) { isolated = isolated === null ? pick(3) : null; if (isolated === null) replicate(leader); }
    else if (r < 0.14 && isolated === leader) {                  // the other two elect a leader
      const side = [0, 1, 2].filter((i) => i !== isolated);
      previous = leader;
      leader = newer(nodes[side[0]], nodes[side[1]]) >= 0 ? side[0] : side[1];
      nodes[leader].epoch = ++epoch;
      nodes[leader].log.push({ epoch, id: 'noop' });
      replicate(leader);
    } else {
      const target = rand() < 0.3 ? previous : leader;           // some clients route to an old leader
      const believesLeader = target === leader || nodes[target].epoch < epoch;
      if (!believesLeader) { stats.refused++; continue; }
      if (r < 0.6) {
        const id = ++nextId;
        nodes[target].log.push({ epoch: nodes[target].epoch, id });
        if (replicate(target) >= writeQuorum) acked.push(id); else stats.refused++;
      } else {
        if (confirmReads && 1 + followers(target).length < 2) { stats.refused++; continue; }
        const seen = new Set(nodes[target].log.map((e) => e.id));
        if (acked.length && !seen.has(acked.at(-1))) stats.stale++;
      }
    }
  }
  isolated = null; replicate(leader);
  const final = new Set(nodes[leader].log.map((e) => e.id));
  return { lost: acked.filter((id) => !final.has(id)).length, ...stats };
}

const seeds = Number(process.argv[2] ?? 500);
const designs = {
  'ack after 1 copy': { writeQuorum: 1, confirmReads: false },
  'ack after 2 copies': { writeQuorum: 2, confirmReads: false },
  '2 copies + confirmed reads': { writeQuorum: 2, confirmReads: true },
};
for (const [name, design] of Object.entries(designs)) {
  const sum = { lost: 0, stale: 0, refused: 0 };
  for (let s = 1; s <= seeds; s++) for (const [k, v] of Object.entries(game(s * 7919, design))) sum[k] += v;
  console.log(`${name.padEnd(27)} lost acknowledged writes ${String(sum.lost).padStart(5)}  stale reads ${String(sum.stale).padStart(5)}  refused ${sum.refused}`);
}
```

**Before running**, fill this table with yes or no:

| Design | Can lose acknowledged writes? | Can serve stale reads? |
|---|---|---|
| Ack after 1 copy | | |
| Ack after 2 copies | | |
| 2 copies + confirmed reads | | |

<details markdown="1"><summary>Measured result (open after predicting)</summary>

`node war.mjs`, 500 seeded games:

```text
ack after 1 copy            lost acknowledged writes  3929  stale reads  2108  refused 18649
ack after 2 copies          lost acknowledged writes     0  stale reads  1044  refused 26012
2 copies + confirmed reads  lost acknowledged writes     0  stale reads     0  refused 32192
```

- One-copy acknowledgement loses confirmed writes on failover.
- Two copies kept every acknowledged write here, but an isolated old leader still serves old data.
- Confirming with a majority before reading removed stale reads.
- Each stronger guarantee **refused more requests**: that is the availability price.

Zero violations in random tests is evidence, not proof. The model omits message delay and reordering, partial writes in flight, disks, clocks and membership changes. Counts depend on the invented fault rates.

</details>

**Attack it:** (a) remove the `noop` entry written after election and search for a violation; (b) add message delay; (c) make a follower lose its log on restart. Record which guarantee breaks and give the shortest seed that shows it.

## 4. Part C — War game 2: design review (60 minutes)

```mermaid
flowchart LR
  U["User"] --> A1["API zone 1"]
  U --> A2["API zone 2"]
  A1 --> R[("Redis lock")]
  A2 --> R
  A1 --> P[("Primary DB")]
  A2 --> RR[("Async replica")]
  A1 --> Pay["Payment provider"]
  A2 --> Pay
```

Claimed: "No double booking, no double charge." Components: two API zones, a lock store, a primary, a replica read for availability checks, and a provider. Find at least four ways the claim fails, then fix them.

<details markdown="1"><summary>Discussion</summary>

- A lock with expiry does not exclude a paused holder.
- Availability checked on a lagging replica is stale.
- No constraint in the primary means the lock is the only protection.
- A provider timeout retried without a stable key can charge twice.
- A crash between charge and database commit leaves money without a booking.

Fix: constraint or conditional update on the primary; lock optional; idempotency key per payment attempt; pending and unknown states; reconciliation.

</details>

## 5. Part D — Incidents (45 minutes)

Invented. For each: hypotheses, evidence, containment, fix.

**1.** After a zone outage heals, some patients say their confirmed booking is gone.
<details markdown="1"><summary>Discussion</summary>Failover to a replica lacking recent commits. Compare the old primary's log before reusing it; contact affected patients; reconsider synchronous replication for bookings.</details>

**2.** Reminders sent twice every few days, always near deploys.
<details markdown="1"><summary>Discussion</summary>Messages redelivered when workers stop before acknowledging, or two leaders during rollout. Drain workers; deduplicate by business key.</details>

**3.** A table stays locked for hours; no session shows a long query.
<details markdown="1"><summary>Discussion</summary>Check <code>pg_prepared_xacts</code> for orphaned prepared transactions (Lesson 51). Resolve from the coordinator's record, not by guessing.</details>

## 6. Review milestone M5

For one design of yours, submit:

1. Each operation's consistency guarantee.
2. Behavior during a partition, per side, with the user message.
3. Failure model: crash, pause, loss, one-way cut.
4. Where uniqueness is enforced.
5. How unknown outcomes are resolved.
6. Which claims you tested and which you assume.

It stays open until you confirm completion.

## 7. Phase 5 project (P5)

Build a small replicated key-value store and break it with delays and partitions.

**Acceptance criteria**

- Three separate processes communicating over a network, not one in-memory object.
- A documented guarantee written **before** testing.
- Fault injection: delay, loss, one-way partition, crash and restart.
- A recorded history checked automatically (extend the checker from Lesson 46).
- A report of at least one violation found, its cause and the fix.

You are not expected to implement production consensus.

## 8. Common weaknesses to check

- Guarantees described only for the healthy case.
- "Strong consistency" without a model.
- Locks used where a constraint was possible.
- Ignoring the client's view after a timeout.

## 9. Interview preparation

**"What happens to your design during a partition?"** Draw it, cut a link, narrate each side, then heal it and reconcile.

## 10. Spaced review plan

| When | Do |
|---|---|
| In 2 days | Part A closed book |
| In 1 week | Redo War game 2 with a different cut |
| In 3 weeks | Explain Raft and fencing aloud in five minutes each |
| In Phase 6 | Apply unknown outcomes and dedup to every consumer |

## 11. Key takeaways

- Write the guarantee first, then try to break it.
- Stronger guarantees refuse more.
- Testing finds violations; it does not prove their absence.
- Healing is part of the design.

## 12. Further reading

- Jepsen analyses: https://jepsen.io/analyses
- Kingsbury, the Maelstrom workbench for learning distributed systems: https://github.com/jepsen-io/maelstrom

**Source types:** the simulation is a simplified model run once per size with fixed seeds. The design and incidents are invented. Maelstrom was not run here.

**Next:** Lesson 54 — Sync vs async, queues, pub/sub and delivery guarantees.
