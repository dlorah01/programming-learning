---
layout: default
title: "Lesson 58 — Sagas: choreography and orchestration"
---
# Lesson 58 — Sagas: choreography and orchestration

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 57](57_outbox_cdc_schema_evolution.md)

**Phase:** 6 — Messaging and event-driven systems · **Prerequisites:** Lessons 51 and 57 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Why is 2PC called blocking?
<details markdown="1"><summary>Answer</summary>A prepared participant cannot decide alone and keeps its locks (Lesson 51).</details>

{:start="2"}
2. How do you publish an event atomically with a state change?
<details markdown="1"><summary>Answer</summary>Outbox or log capture (Lesson 57).</details>

{:start="3"}
3. Is a compensation a rollback?
<details markdown="1"><summary>Answer</summary>No; it is a new action that semantically counteracts the earlier one.</details>

## 1. Learning objectives

You will be able to:

- Model a long business transaction as local steps.
- Choose choreography or orchestration.
- Design compensations and the point of no return.
- Handle the missing isolation.

## 2. Context

Booking with a deposit: hold the slot, charge, confirm, notify. It can take minutes, crosses a third party and must end in a sensible state whatever crashes.

## 3. Intuition

Booking a trip: flight, hotel, car. If the hotel fails you cancel the flight. The cancellation does not erase that you booked it, may cost a fee, and someone must remember it still needs doing.

## 4. Technical foundations

A **saga** (Garcia-Molina and Salem, 1987) is a sequence of local transactions, each with a compensation for when a later one fails.

### 4.1 Two styles

```mermaid
flowchart LR
  subgraph CH["Choreography"]
    B1["Booking"] -- SlotHeld --> P1["Payments"]
    P1 -- DepositPaid --> B2["Booking"]
    B2 -- Confirmed --> N1["Notify"]
  end
  subgraph OR["Orchestration"]
    O["Saga orchestrator + state"] --> BK["Booking"]
    O --> PY["Payments"]
    O --> NT["Notify"]
  end
```

Responsibilities: in choreography each service reacts to events and owns the next move; in orchestration one component records progress and sends commands. Failure points: an event nobody handles (the saga silently stops), an orchestrator that crashes between effect and record, and a compensation that fails.

| | Choreography | Orchestration |
|---|---|---|
| Fits | Few steps, independent reactions | Many steps, branches, deadlines |
| Flow visible | Spread across services | In one place |
| Coupling | Through events | Orchestrator knows participants |
| Risk | Cycles, hidden flow | Business logic piling into the orchestrator |

### 4.2 Step types

```mermaid
flowchart LR
  H["Hold slot (compensatable)"] --> C["Charge (compensatable: refund)"]
  C --> F["Confirm (pivot)"]
  F --> N["Notify (retriable)"]
```

**Compensatable** steps can be counteracted. The **pivot** is where the saga commits to finishing. **Retriable** steps after it must eventually succeed. Put steps that cannot be undone, such as sending an email, **after** the pivot.

### 4.3 No isolation

Other requests see intermediate states. Countermeasures:

| Countermeasure | Example |
|---|---|
| Semantic lock | Status `held` blocks other bookings |
| Commutative updates | Ledger entries instead of overwriting a balance |
| Reread and verify version | Confirm only if the hold is still yours |
| Reorder steps | Least reversible last |

## 5. Example: orchestrator state

```sql
CREATE TABLE saga (
  id          uuid PRIMARY KEY,
  type        text NOT NULL,
  state       text NOT NULL CHECK (state IN ('running','compensating','completed','aborted','stuck')),
  step        int  NOT NULL,
  data        jsonb NOT NULL,
  deadline_at timestamptz,
  version     int  NOT NULL DEFAULT 0,     -- optimistic concurrency between workers
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

Each transition updates this row and writes the next command to the outbox in **one transaction**. Commands carry `sagaId + step` as the idempotency key. An unknown payment result is resolved by querying, not by compensating blindly: a refund for a charge still in flight can arrive too early.

## 6. Implementation lab

```js
// Orchestrated saga: hold slot -> charge deposit -> confirm. Every crash point is tried.
function world() {
  return { slot: 'free', charges: new Map(), saga: { step: 0, state: 'running' } };
}
const steps = [
  { name: 'hold',    run: (w) => { w.slot = 'held'; },                    undo: (w) => { if (w.slot === 'held') w.slot = 'free'; } },
  { name: 'charge',  run: (w, o) => { const id = o.useKey ? 'pay-1' : `pay-${w.charges.size + 1}`; w.charges.set(id, w.charges.get(id) ?? 'charged'); },
                     undo: (w) => { for (const id of w.charges.keys()) w.charges.set(id, 'refunded'); } },
  { name: 'confirm', run: (w, o) => { if (o.confirmFails) throw new Error('clinic closed'); w.slot = 'booked'; }, undo: () => {} },
];

function drive(w, opts, crash) {
  const s = w.saga;                                             // the only thing that survives besides side effects
  const maybeCrash = () => { if (crash.at-- === 0) throw new Error('CRASH'); };
  while (s.state === 'running' && s.step < steps.length) {
    try { steps[s.step].run(w, opts); }
    catch (e) { s.state = 'compensating'; break; }
    maybeCrash();                                               // effect done, progress not yet saved
    s.step++;
    maybeCrash();
  }
  if (s.state === 'running') s.state = 'completed';
  while (s.state === 'compensating' && s.step >= 0) {
    steps[s.step]?.undo(w);
    maybeCrash();
    s.step--;
  }
  if (s.state === 'compensating') s.state = 'aborted';
}

function check(name, opts) {
  let runs = 0, bad = 0, example = '';
  for (let point = 0; point < 12; point++) {
    const w = world(), crash = { at: point };
    try { drive(w, opts, crash); } catch { drive(w, opts, { at: -1 }); }   // restart and resume
    runs++;
    const charged = [...w.charges.values()].filter((v) => v === 'charged').length;
    const ok = (w.saga.state === 'completed' && w.slot === 'booked' && charged === 1)
            || (w.saga.state === 'aborted' && w.slot === 'free' && charged === 0);
    if (!ok) { bad++; example ||= `crash ${point}: ${w.saga.state}, slot ${w.slot}, live charges ${charged}`; }
  }
  console.log(`${name.padEnd(30)} ${runs - bad}/${runs} consistent ${example}`);
}
check('success path, with key', { useKey: true });
check('success path, no key', { useKey: false });
check('confirm fails, with key', { useKey: true, confirmFails: true });
check('confirm fails, no key', { useKey: false, confirmFails: true });
```

The code crashes at every point, restarts and checks the invariants. Predict, then run `node saga.mjs`:

```text
success path, with key         12/12 consistent 
success path, no key           11/12 consistent crash 2: completed, slot booked, live charges 2
confirm fails, with key        12/12 consistent 
confirm fails, no key          12/12 consistent
```

Without a stable key, a crash after charging but before saving progress charges **twice**, and the saga still reports `completed`. The failure path looks safe only because the compensation refunds every charge.

The model assumes state survives, effects are instantaneous and compensations always succeed.

**Extend:** make the refund fail a few times, then permanently. Add `stuck` and say who is told. Then add a slow charge that lands after compensation began.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Saga | No long locks, services stay available | Intermediate states, compensation code |
| Orchestrator you write | No new platform | Timers, retries, versioning by hand |
| Workflow engine (Temporal, Step Functions) | Durable state and retries | Platform to learn, run or pay for; its own rules |
| Single database transaction | Simplest | Only while data stays together |

## 8. Failure scenarios

| Scenario | Effect | Mitigation |
|---|---|---|
| Lost or unhandled event | Saga stuck forever | Deadlines and a sweeper |
| Compensation fails | Money held | Retry, then human queue |
| Late success after timeout | Charge without booking | Query first; reconcile |
| Deploy changes steps mid-flight | Wrong step executed | Version saga definitions |
| Two workers drive one saga | Duplicate commands | Version check, idempotency |

## 9. Production considerations

- Dashboard sagas by state and age; alert on `stuck` and past-deadline.
- Give support a view and safe manual actions.
- Keep an audit of each transition.
- Keep one in the database you already have until it is clearly not enough.

## 10. Common mistakes

- No timeout for waiting states.
- Non-idempotent steps or compensations.
- Sending irreversible messages before the pivot.
- Using a saga where one transaction would do.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define compensatable, pivot and retriable.

**Level 2 — Apply.** Draw the cancellation saga with refund rules.

**Level 3 — Implement.** Build the orchestrator on the table above with an outbox; kill it at random and verify invariants.

**Level 4 — Architect.** Compare building it with adopting a workflow engine, for three and for thirty workflows. Write the ADR.

## 12. System design questions

1. What may a patient see while the saga runs?
2. Where is your pivot, and why there?
3. How does support repair a stuck booking?

## 13. Interview preparation

**"How do you keep consistency across services?"** Sagas with idempotent steps, compensations, persisted state and reconciliation. Say clearly that it is not isolated.

## 14. Key takeaways

- Local commits plus compensations.
- Persist progress; assume every step repeats.
- Order steps around the point of no return.
- Stuck is a state you design for.

## 15. References

- Garcia-Molina and Salem, "Sagas": https://dl.acm.org/doi/10.1145/38713.38742
- Richardson, saga pattern: https://microservices.io/patterns/data/saga.html
- Azure Architecture Center, compensating transaction: https://learn.microsoft.com/en-us/azure/architecture/patterns/compensating-transaction
- Temporal documentation: https://docs.temporal.io/
- AWS Step Functions: https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html

**Source types:** sagas are research and an established pattern. The lab is an in-memory model run on Node 22. No workflow engine was run.

**Next:** Lesson 59 — Event sourcing and CQRS.
