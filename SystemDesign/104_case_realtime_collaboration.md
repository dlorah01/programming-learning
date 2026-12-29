---
layout: default
title: "Lesson 104 — Case study: real-time collaboration"
---
# Lesson 104 — Case study: real-time collaboration

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 103](103_case_food_delivery.md)

**Phase:** 10 (case study) · **Prerequisites:** Lessons 45, 48 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. What does last write wins throw away?
2. When are two events concurrent?
3. What does eventual consistency promise?

<details markdown="1"><summary>Answers</summary>

1. The other concurrent writes, silently.
2. When neither could have known about the other: neither happened before the other.
3. If updates stop, replicas converge; it says nothing about when, or whether the result is meaningful.
</details>

## 1. Learning objectives

You will be able to:

- choose between locking, version checks, OT and CRDTs;
- design sync with offline edits and reconnection;
- separate document changes from presence;
- enforce permissions on a live session;
- recognize when convergence is not enough.

Design it yourself for 40 minutes first.

## 2. Requirements

**Functional:** several people edit a shared note; see cursors; work through short disconnections; history.

**Non-functional (assumed):** local typing feels instant; others see changes within 500 ms; no acknowledged edit lost; access revocation takes effect quickly.

**Ask:** text, shapes or form fields? How long offline? Must some fields never merge? Is history a legal record?

## 3. Choosing a concurrency approach

| Approach | Idea | Fits |
|---|---|---|
| Lock | one editor at a time | rare edits, clear ownership |
| Version check | reject stale saves | forms and records |
| Operational transformation (OT) | adjust operations against concurrent ones, usually through a server | central real-time editors |
| CRDT | data types whose replicas converge after exchanging updates | offline and peer-friendly editing |

Use the simplest that meets the need. Most business forms need only a version check.

## 4. Estimation (assumptions, not measurements)

10,000 active documents × 3 users = 30,000 connections. If each user types in 20% of seconds and updates are batched at 5 per second while typing, that is 30,000 × 0.2 × 5 = 30,000 incoming messages/s, and about 60,000 outgoing with two peers each. Presence traffic is extra, so throttle it.

## 5. Design

```mermaid
flowchart LR
  A[Editor A<br/>local replica] <-- WebSocket --> S1[Collab server<br/>owns some documents]
  B[Editor B] <-- WebSocket --> S1
  S1 --> LOG[(Update log)]
  LOG --> SNAP[Compactor] --> SS[(Snapshots)]
  S1 -. presence, not stored .-> B
  AUTH[Permissions] --> S1
  DIR[(Document to server map)] --> S1
```

**Why.** Routing all users of a document to one server makes fan-out simple. Updates are stored before acknowledgment; snapshots keep loading fast. **Failure points:** that server crashing, unbounded history, a huge document, clients running old schema versions and a revoked user who is still connected.

Reconnect by exchanging state: each side sends what the other lacks. Do not assume every message arrived.

## 6. Implementation lab

Uses [Yjs](https://docs.yjs.dev/), a CRDT library.

```js
import * as Y from 'yjs';
const base = 'Patient arrived. Follow up in May.';

// 1. Whole-document last write wins
const ana = base.replace('arrived', 'arrived late');
const ben = base.replace('May', 'June');
console.log('last write wins :', ben);

// 2. Version check: nothing is lost, but someone must redo work
let doc = { version: 1, text: base };
const save = (from, text) => from === doc.version ? (doc = { version: from + 1, text }, 'saved') : 'conflict (409)';
console.log('version check   :', 'ana', save(1, ana), '| ben', save(1, ben));

// 3. CRDT: each replica edits offline, then exchanges updates
const a = new Y.Doc(), b = new Y.Doc();
a.getText('note').insert(0, base);
Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
const ta = a.getText('note'), tb = b.getText('note');
ta.insert(base.indexOf('arrived') + 7, ' late');
const at = base.indexOf('May');
tb.delete(at, 3); tb.insert(at, 'June');
const fromA = Y.encodeStateAsUpdate(a), fromB = Y.encodeStateAsUpdate(b);
Y.applyUpdate(a, fromB); Y.applyUpdate(b, fromA); Y.applyUpdate(b, fromA); // duplicate delivery
console.log('CRDT replica A  :', ta.toString());
console.log('CRDT replica B  :', tb.toString());

// 4. Converging is not the same as being right
const x = new Y.Doc(), y = new Y.Doc();
x.getText('dose').insert(0, 'Dose: 5 mg');
Y.applyUpdate(y, Y.encodeStateAsUpdate(x));
for (const [d, value] of [[x, '10'], [y, '20']]) { const t = d.getText('dose'); t.delete(6, 1); t.insert(6, value); }
Y.applyUpdate(x, Y.encodeStateAsUpdate(y)); Y.applyUpdate(y, Y.encodeStateAsUpdate(x));
console.log('\nboth change dose:', JSON.stringify(x.getText('dose').toString()), '| replicas equal:', x.getText('dose').toString() === y.getText('dose').toString());
```

Output:

```
last write wins : Patient arrived. Follow up in June.
version check   : ana saved | ben conflict (409)
CRDT replica A  : Patient arrived late. Follow up in June.
CRDT replica B  : Patient arrived late. Follow up in June.

both change dose: "Dose: 1020 mg" | replicas equal: true
```

Read it:

- Last write wins silently dropped Ana's edit.
- The version check lost nothing but returned the work to Ben.
- The CRDT kept both edits, and a duplicated update changed nothing.
- **Both dose edits were kept, giving a dangerous value that neither person typed.** The order of the two numbers can differ between runs; both replicas still agree with each other.

For medication, money or status fields, use single-value fields with a version check or show the conflict to a person.

## 7. Permissions and history

Check permission on connect and on **every update**, and disconnect users when access is removed. A replica already on a device cannot be taken back. Keep an audit of who changed what. Deleted content can remain in CRDT history, which matters for erasure requests.

## 8. Failure scenario: the server dies after "saved"

The server acknowledged updates held only in memory, then crashed. Fix: acknowledge after durable append, let clients keep unacknowledged updates and resend them, and make applying them idempotent. When another server takes over a document, make sure the old one can no longer write (Lesson 47).

## 9. Trade-offs, production and mistakes

| Choice | Gains | Pays |
|---|---|---|
| CRDT | offline merge, simple transport | metadata, compaction, merged meaning may be wrong |
| OT | compact, mature for text | complex algorithm, central coordination |
| One server per document | simple ordering and fan-out | failover and hot documents |
| Long offline support | usability | old schemas and large merges |

Measure sync delay, document size and reconnect rate. Mistakes: storing cursor positions durably; trusting the client's identity in updates; writing your own merge algorithm without a strong reason; no compaction.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For five screens of a product, choose lock, version check or CRDT.

**Level 2.** Represent `dose` as a single value and detect the conflict instead of merging characters.

**Level 3.** Connect two Angular or React clients through a small WebSocket server with a Yjs document.

**Level 4.** Design offline clinical notes with signatures: what may merge, what must not, and the audit trail.

## 11. System design questions

1. How do you shard documents across servers and move one?
2. A user was offline for a month. What happens?
3. How do you roll back a destructive edit?

## 12. Interview preparation

Ask what is being edited before naming CRDTs. State what converges, what needs human judgment, where updates are durable and how permissions work.

## 13. Key takeaways

- Choose by the data's meaning.
- Converged is not correct.
- Acknowledge after durability.
- Presence is temporary.

## References

- [Yjs documentation](https://docs.yjs.dev/)
- [Automerge](https://automerge.org/)
- [Ink & Switch: Local-first software](https://www.inkandswitch.com/essay/local-first/)
- Shapiro et al., "Conflict-free Replicated Data Types", 2011

**Source types:** CRDT convergence is established research; library behavior is version-dependent and was observed; volumes are assumptions; the guidance on sensitive fields is judgment.

**Next:** Lesson 105 — Review 10: interleaved case challenge.
