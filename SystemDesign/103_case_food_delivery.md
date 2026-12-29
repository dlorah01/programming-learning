---
layout: default
title: "Lesson 103 — Case study: food delivery"
---
# Lesson 103 — Case study: food delivery

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 102](102_case_ride_sharing.md)

**Phase:** 10 (case study) · **Prerequisites:** Lessons 58, 102 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. How do you stop two dispatchers claiming one driver?
2. What is a saga compensation?
3. What does the outbox solve?

<details markdown="1"><summary>Answers</summary>

1. An atomic conditional claim in the data store that owns the driver's state.
2. A new action that offsets an earlier committed step.
3. Saving a change and reliably publishing that it happened.
</details>

## 1. Learning objectives

You will be able to:

- coordinate customer, restaurant, courier and platform;
- guard state changes by actor and current state;
- handle conflicting and late actions;
- use timeouts for people who do not answer;
- plan for the physical world disagreeing with your data.

Design it yourself for 40 minutes first.

## 2. Requirements

**Functional:** browse menus, order, pay, restaurant accepts, courier is assigned, track, deliver, refund.

**Non-functional (assumed):** an order is never lost or charged twice; status reaches users within seconds; a restaurant with poor connectivity still works; sharp meal-time peaks.

**Ask:** when is the customer charged? Until when can they cancel? Who pays if food is made and no courier comes?

## 3. Estimation (assumptions, not measurements)

- 500,000 orders/day; if 40% arrive in 4 hours: 200,000 / 14,400 s ≈ 14 orders/s, with short bursts of perhaps 50/s.
- About 10 events per order → 5 million events a day.
- 20,000 active couriers reporting every 5 s = 4,000 location updates/s.

The load is moderate. The difficulty is coordination.

## 4. Design

```mermaid
flowchart LR
  C[Customer] --> API
  RT[Restaurant tablet] <--> API
  CO[Courier app] <--> API
  API --> ORD[Order service<br/>state + history + outbox] --> DB[(PostgreSQL)]
  API --> CAT[Menus] --> CACHE[(Cache)]
  ORD --> PAY[Payments]
  DB --> Q[Events] --> DSP[Dispatch] --> GEO[(Courier index)]
  Q --> NOTIF[Push / SMS]
  Q --> ETA[Time estimates]
  SW[Timeout sweeper] --> ORD
```

**Why.** One component owns the order state; the others react. **Failure points:** tablet offline, no courier, payment unknown, lost notification, stale menu price and estimates that are wrong.

### 4.1 Order states

```mermaid
stateDiagram-v2
  [*] --> placed
  placed --> accepted: restaurant
  placed --> cancelled: customer or timeout
  accepted --> ready: restaurant
  ready --> picked_up: courier
  picked_up --> delivered: courier
```

Courier assignment is a **separate** state machine that runs beside preparation. Merging them multiplies states. A real system also needs exception paths: cannot deliver, restaurant closed, support override, each with its own audit.

## 5. Implementation lab

PostgreSQL 16; payments and couriers are left out.

```js
import pg from 'pg';
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' });
await pool.query(`CREATE TABLE ord (id int PRIMARY KEY, status text NOT NULL, deadline timestamptz);
  CREATE TABLE history (id serial, ord int, actor text, event text, result text)`);

// Who may move an order from which state to which
const rules = {
  accept:  { actor: 'restaurant', from: ['placed'], to: 'accepted' },
  cancel:  { actor: 'customer',   from: ['placed'], to: 'cancelled' },
  ready:   { actor: 'restaurant', from: ['accepted'], to: 'ready' },
  pickup:  { actor: 'courier',    from: ['ready'], to: 'picked_up' },
  deliver: { actor: 'courier',    from: ['picked_up'], to: 'delivered' },
  timeout: { actor: 'system',     from: ['placed'], to: 'cancelled' },
};
async function command(id, actor, event) {
  const r = rules[event];
  let result = 'forbidden';
  if (r.actor === actor) {
    const u = await pool.query('UPDATE ord SET status = $2, deadline = NULL WHERE id = $1 AND status = ANY($3) RETURNING status', [id, r.to, r.from]);
    if (u.rowCount) result = 'ok';
    else result = (await pool.query('SELECT status FROM ord WHERE id = $1', [id])).rows[0].status === r.to ? 'already done' : 'conflict';
  }
  await pool.query('INSERT INTO history (ord, actor, event, result) VALUES ($1,$2,$3,$4)', [id, actor, event, result]);
  return result;
}
const place = (id) => pool.query(`INSERT INTO ord VALUES ($1, 'placed', now() - interval '1 second')`, [id]);
const status = async (id) => (await pool.query('SELECT status FROM ord WHERE id = $1', [id])).rows[0].status;

const winners = {};
for (let id = 1; id <= 100; id++) {
  await place(id);
  const calls = [() => command(id, 'restaurant', 'accept'), () => command(id, 'customer', 'cancel')];
  if (id % 2) calls.reverse();
  const res = await Promise.all(calls.map((c) => c()));
  const k = `${await status(id)} with ${res.filter((x) => x === 'ok').length} winner`;
  winners[k] = (winners[k] ?? 0) + 1;
}
console.log('accept vs cancel, 100 orders:', JSON.stringify(winners));

await place(200);
for (const [a, e] of [['courier', 'pickup'], ['restaurant', 'accept'], ['restaurant', 'accept'], ['customer', 'deliver'],
  ['restaurant', 'ready'], ['courier', 'pickup'], ['customer', 'cancel'], ['courier', 'deliver']])
  console.log(`  ${a.padEnd(10)} ${e.padEnd(8)} -> ${(await command(200, a, e)).padEnd(12)} now ${await status(200)}`);

await place(300);
console.log('\nsweeper on unanswered order:', await command(300, 'system', 'timeout'), '| restaurant answers late:', await command(300, 'restaurant', 'accept'));
await pool.end();
```

Output:

```
accept vs cancel, 100 orders: {"cancelled with 1 winner":47,"accepted with 1 winner":53}
  courier    pickup   -> conflict     now placed
  restaurant accept   -> ok           now accepted
  restaurant accept   -> already done now accepted
  customer   deliver  -> forbidden    now accepted
  restaurant ready    -> ok           now ready
  courier    pickup   -> ok           now picked_up
  customer   cancel   -> conflict     now picked_up
  courier    deliver  -> ok           now delivered

sweeper on unanswered order: ok | restaurant answers late: conflict
```

Read it:

- In 100 races, each order had exactly one winner. Which side won varies.
- A repeated accept is reported as already done, so a retry from a weak tablet is harmless.
- The wrong actor and the wrong order of events were refused.
- A late answer after the timeout got a conflict. The tablet must show that clearly, or food is cooked for a cancelled order.

The lab writes history in a second statement. In production, write state, history and outbox in **one transaction**. The `actor` must come from authentication, not from the request body, and must be checked against this particular order.

## 6. Dispatch timing

Assign too early and the courier waits; too late and food goes cold. Start from the estimated preparation time, then adjust with the restaurant's signals. Offer, wait, reassign, and widen the area. Keep a limit after which a person or a policy decides.

## 7. Failure scenario: the silent tablet

A restaurant loses internet. Orders pile up as `placed`, customers wait and then are cancelled. Detect with a heartbeat from the tablet, stop accepting orders for that restaurant, call by phone as a fallback, and cancel with a refund and a clear message.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Charge at order | simple | refunds when rejected |
| Authorize then capture | fewer refunds | holds expire, provider rules |
| Central order state | one truth | central component to protect |
| Events only, no owner | loose coupling | unclear who decides |
| Batch two orders per courier | cheaper delivery | one customer waits longer |

## 9. Production considerations and common mistakes

- Snapshot menu prices into the order.
- Alert on orders stuck in any state longer than expected.
- Give support staff audited tools to repair orders.
- Limit who sees addresses and courier positions, and for how long.
- Mistakes: one boolean per status; trusting push delivery; no timeout for human steps; last write wins on state.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Add "restaurant rejects" with its refund.

**Level 2.** Make state, history and outbox one transaction and test a failure between them.

**Level 3.** Design the courier assignment state machine and how it meets the order.

**Level 4.** Design a rainy Friday peak with too few couriers: admission, estimates, pricing questions and communication.

## 11. System design questions

1. The courier marks delivered and the customer says no. What data helps?
2. How does the restaurant tablet work offline?
3. Which parts would you split into services, and why?

## 12. Interview preparation

List the actors and states first. Then show how a conflict is decided, what times out and what happens to the money.

## 13. Key takeaways

- One owner decides the state.
- Every transition has an actor and a precondition.
- People are slow and offline, so use timeouts.
- Plan exceptions, not only the happy path.

## References

- [microservices.io: Saga](https://microservices.io/patterns/data/saga.html)
- [microservices.io: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)

**Source types:** volumes are assumptions; the state model and policies are judgment and not any company's design; the lab was run on PostgreSQL.

**Next:** Lesson 104 — Case study: real-time collaboration.
