---
layout: default
title: "Lesson 92 — Case study: e-commerce platform"
---
# Lesson 92 — Case study: e-commerce platform

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 91](91_case_payments.md)

**Phase:** 9 (case study) · **Prerequisites:** Lessons 90, 91 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. Where should the no-oversell rule live?
2. What is the "unknown" payment state?
3. When is a partial answer acceptable?

<details markdown="1"><summary>Answers</summary>

1. In the data store that owns the stock or slot, as a constraint or conditional update.
2. The call may or may not have succeeded; it must be resolved, not assumed.
3. When the product says so and the user can see what is missing.
</details>

## 1. Learning objectives

You will be able to:

- split a shop into areas with different consistency needs;
- reserve several items without overselling or deadlocking;
- coordinate order, payment and fulfillment with a saga;
- protect checkout during a sale;
- say which parts may degrade.

Design it yourself for 40 minutes first.

## 2. Requirements

**Functional:** browse, search, cart, checkout, pay, fulfill, track, return.

**Non-functional (assumed):** checkout 99.9% and correct; browsing fast and tolerant of staleness; traffic spikes during sales.

**Ask:** reserve stock at cart or at checkout? One warehouse or many? Is backorder allowed? Which markets and taxes?

## 3. Estimation (assumptions, not measurements)

- 1 million product views/day ≈ 12/s average; assume 300/s in a sale.
- 20,000 orders/day ≈ 0.23/s average; assume 50/s at sale start.
- 100,000 products × 5 images × 500 KB ≈ 250 GB of originals.

Reads dominate and cache well. Orders are few but must be right.

## 4. Design

```mermaid
flowchart LR
  U[Shopper] --> CDN --> WEB[Next.js storefront]
  WEB --> CAT[Catalog] --> CDB[(Catalog DB)]
  CDB -- events --> SRCH[(Search index)]
  WEB --> SRCH
  WEB --> CART[Cart] --> KV[(Cart store)]
  WEB --> ORD[Ordering + inventory] --> ODB[(Orders, stock, outbox)]
  ORD --> PAY[Payments] --> PSP[Provider]
  ODB --> Q[Queue] --> FUL[Fulfillment]
  Q --> NOTIF[Notifications]
```

Draw these as **modules in one application first**. Split later for a reason (Lesson 84). Ordering and inventory stay together so reservation is one transaction.

| Area | Consistency | If it fails |
|---|---|---|
| Catalog, search | eventual | serve cached pages |
| Cart | read your own writes | keep shopping, retry |
| Stock reservation | strong | do not accept the order |
| Payment | strong record, unknown allowed | hold order, resolve |
| Recommendations, reviews | best effort | hide them |

**Failure points:** search index lag, hot products, provider outage, warehouse system down, duplicate events.

### 4.1 Order saga

```mermaid
stateDiagram-v2
  [*] --> reserved
  reserved --> paid: payment ok
  reserved --> cancelled: declined or expired, release stock
  reserved --> payment_unknown: timeout
  payment_unknown --> paid: resolved
  payment_unknown --> cancelled: resolved as not paid
  paid --> shipped
  paid --> refunded: cannot fulfill, compensate
  shipped --> returned
```

The order stores a **copy** of price, tax and product name at purchase. The catalog can change; the order must not.

## 5. Implementation lab

PostgreSQL 16, simplified to one unit per line.

```js
import pg from 'pg';
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres', max: 25 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await pool.query(`CREATE TABLE stock (sku text PRIMARY KEY, available int NOT NULL CHECK (available >= 0), price int NOT NULL);
  CREATE TABLE orders (id serial PRIMARY KEY, status text NOT NULL, total int NOT NULL, lines jsonb NOT NULL);
  INSERT INTO stock VALUES ('A', 100, 40000), ('B', 100, 25000)`);

// Reserve every line or none. Price is copied into the order at this moment.
async function reserve(cart, sortLines) {
  const lines = sortLines ? [...cart].sort() : cart;
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    let total = 0;
    for (const sku of lines) {
      const r = await db.query('UPDATE stock SET available = available - 1 WHERE sku = $1 AND available > 0 RETURNING price', [sku]);
      if (!r.rowCount) { await db.query('ROLLBACK'); return { error: `sold out ${sku}` }; }
      total += r.rows[0].price;
      await sleep(30);
    }
    const o = await db.query(`INSERT INTO orders (status, total, lines) VALUES ('reserved', $1, $2) RETURNING id`, [total, JSON.stringify(lines)]);
    await db.query('COMMIT');
    return { id: o.rows[0].id, total };
  } catch (e) { await db.query('ROLLBACK'); return { error: e.code }; } finally { db.release(); }
}
const carts = (sort) => Promise.all(Array.from({ length: 10 }, (_, i) => reserve(i % 2 ? ['B', 'A'] : ['A', 'B'], sort)));
for (const sort of [false, true]) {
  const r = await carts(sort);
  console.log(sort ? 'sorted lock order  :' : 'cart order         :', `ok=${r.filter((x) => x.id).length} deadlocked=${r.filter((x) => x.error === '40P01').length}`);
}

// Orchestrated saga: each step is recorded and repeatable
const release = async (id) => pool.query(`WITH o AS (UPDATE orders SET status = 'cancelled' WHERE id = $1 AND status = 'reserved' RETURNING lines)
  UPDATE stock s SET available = available + 1 FROM o WHERE s.sku IN (SELECT jsonb_array_elements_text(o.lines))`, [id]);
async function checkout(paymentResult) {
  const order = await reserve(['A'], true);
  if (paymentResult === 'declined') await release(order.id);
  else await pool.query('UPDATE orders SET status = $2 WHERE id = $1', [order.id, paymentResult === 'ok' ? 'paid' : 'payment_unknown']);
  return order.id;
}
const state = async (id) => `${(await pool.query('SELECT status FROM orders WHERE id = $1', [id])).rows[0].status.padEnd(16)} stock A=${(await pool.query(`SELECT available FROM stock WHERE sku = 'A'`)).rows[0].available}`;
console.log();
console.log('payment ok         :', await state(await checkout('ok')));
const declined = await checkout('declined');
console.log('payment declined   :', await state(declined));
await release(declined);
console.log('compensation again :', await state(declined));
console.log('payment timed out  :', await state(await checkout('timeout')));

const before = (await pool.query('SELECT total FROM orders ORDER BY id LIMIT 1')).rows[0].total;
await pool.query(`UPDATE stock SET price = 99000 WHERE sku = 'A'`);
console.log('\norder total after a price change:', (await pool.query('SELECT total FROM orders ORDER BY id LIMIT 1')).rows[0].total, '(was', before + ')');
await pool.end();
```

Output:

```
cart order         : ok=1 deadlocked=9
sorted lock order  : ok=10 deadlocked=0

payment ok         : paid             stock A=88
payment declined   : cancelled        stock A=88
compensation again : cancelled        stock A=88
payment timed out  : payment_unknown  stock A=87

order total after a price change: 65000 (was 65000)
```

Read it:

- Carts that locked A then B and B then A [deadlocked](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS). Updating rows in one consistent order removed it in this run. Still retry on `40P01`.
- A declined payment released the stock, and repeating the compensation changed nothing.
- A timeout kept the stock reserved. A resolver must settle it and an expiry policy must bound it.
- The order kept its total after the price changed.

The lab omits the outbox, idempotency keys and quantities that Lessons 90 and 91 cover.

## 6. Flash sales

The busiest product is one row, so all buyers queue on its lock. Options, in order of added complexity: keep the transaction tiny; admit buyers through a waiting room; split stock into several buckets; put a fast counter in front and reconcile with the database. Each later option adds ways to be wrong. Measure before moving on.

## 7. Failure scenario: the retry storm at checkout

The provider slows. Users click "Pay" again, the client retries, and threads and connections fill, so browsing fails too.

Prevention: idempotency key per order, disabled button plus server-side check, deadline on the provider call, circuit breaker, separate resource pools for checkout and browsing, and a clear "we are confirming your payment" state.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Reserve at checkout | stock not blocked by idle carts | disappointment late in the flow |
| Reserve at add to cart | early certainty | needs expiry, invites hoarding |
| Orchestrated saga | visible flow and state | central coordinator |
| Choreography | loose coupling | hard to follow and change |
| Buy a commerce platform | fast start | limits and fees |

For many businesses the last row is the right answer. Build what differentiates you.

## 9. Common mistakes

1. Selling from the search index or cache.
2. A distributed transaction across payment and stock.
3. Orders that join to current product prices.
4. No expiry for reservations.
5. Non-critical widgets able to break checkout.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Add quantities and reject an order atomically if one line is short.

**Level 2.** Add the outbox and an idempotency key to `checkout`.

**Level 3.** Add two warehouses: choose, split shipments and handle cancellation.

**Level 4.** Design a sale with 500,000 waiting users and 1,000 items, including bots, fairness, degradation and a rehearsal plan.

## 11. System design questions

1. What do you turn off first under overload?
2. Stock in the database disagrees with the warehouse. What is the process?
3. Which boundary would you extract first, and on what evidence?

## 12. Interview preparation

Do not design every box. Name the areas, pick checkout, and go deep: invariant, states, failure and recovery. Then say how reads scale.

## 13. Key takeaways

- One shop, several consistency levels.
- Lock in a consistent order.
- An order is a historical record.
- Protect checkout from everything optional.

## References

- [PostgreSQL deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-DEADLOCKS)
- [microservices.io: Saga](https://microservices.io/patterns/data/saga.html)
- [Azure: Queue-Based Load Leveling](https://learn.microsoft.com/azure/architecture/patterns/queue-based-load-leveling)

**Source types:** locking behavior is PostgreSQL-specific and was run; volumes and availability targets are assumptions; the design and buy-versus-build advice are judgment.

**Next:** Lesson 93 — Review 9: redesign a distributed monolith.
