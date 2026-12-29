---
layout: default
title: "Lesson 9 — Race Conditions, Locks, Deadlocks and Resource Limits"
---
# Lesson 9 — Race Conditions, Locks, Deadlocks and Resource Limits

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 8](08_memory_cpu_io_filesystems.md)

**Phase 1 · Prerequisites:** Lesson 7 · **Study time:** about 3–4 hours, plus exercises

## 0. Retrieval warm-up

1. Why is `await` a point of danger for shared state?
2. What does a successful `write()` not guarantee?
3. How did the booking design prevent overlapping appointments?
4. What is the difference between atomic and durable?

<details markdown="1">
<summary>Check your answers</summary>

1. Other code runs before you resume and may change the state.
2. That the data survives power loss.
3. A database exclusion constraint, enforced for all app instances.
4. Atomic: all or nothing is observed. Durable: it survives failures.
</details>

## 1. Learning objectives

1. Recognize race conditions in code and data flows.
2. Choose between atomic operations, constraints, pessimistic and optimistic locking.
3. Explain, reproduce and prevent deadlocks.
4. Identify exhaustible resources and bound them.

## 2. Context

Concurrency bugs pass tests, then appear under load: money counted twice, stock oversold, a service frozen with idle CPU. They depend on timing, so prevention by design beats debugging.

## 3. Intuition

Two people edit a shared paper tally. Both read 10, both write 11. One change vanished. Nobody did anything wrong individually; the **interleaving** was wrong.

```mermaid
sequenceDiagram
  participant A as Request A
  participant D as Database
  participant B as Request B
  A->>D: read value (10)
  B->>D: read value (10)
  A->>D: write 11
  B->>D: write 11
  Note over D: Two increments, value grew by one
```

## 4. Technical foundations

### 4.1 Vocabulary

| Term | Meaning |
|---|---|
| Race condition | Correctness depends on timing |
| Data race | Unsynchronized concurrent memory access, at least one a write |
| Critical section | Steps that must not interleave |
| Mutex | One holder at a time |
| Semaphore | Up to N holders |
| Atomic operation | Happens indivisibly |

A program can have a race condition without a data race: the Node examples of Lesson 7 do.

### 4.2 Common shapes

- **Lost update:** read, compute, write.
- **Check then act:** "is it free?" then "take it".
- **Write skew:** two transactions read the same facts, update *different* rows, and jointly break a rule. Example: two on-call doctors each see another is on duty and both sign off.

### 4.3 The ladder of solutions

Prefer the highest rung that fits.

| Rung | Technique | Use when | Cost |
|---|---|---|---|
| 1 | Avoid shared mutable state | Work can be partitioned | Design effort |
| 2 | One atomic statement | The change is expressible in it | Limited logic |
| 3 | Database constraint | A rule over rows | Handle violations |
| 4 | Optimistic version check | Conflicts are rare | Retries |
| 5 | Pessimistic lock | Conflicts are common, logic spans reads | Waiting, deadlocks |
| 6 | Serializable isolation | Rules span many rows (write skew) | Aborts and retries |
| 7 | Distributed lock or lease | Coordinating outside one database | Subtle failures (Lesson 50) |

**Critical limit:** an in-process mutex protects one process only.

### 4.4 Deadlock

```mermaid
flowchart LR
  T1[Transaction 1] -->|holds| R1[(Row 1)]
  T2[Transaction 2] -->|holds| R2[(Row 2)]
  T1 -.waits for.-> R2
  T2 -.waits for.-> R1
```

It needs four conditions together: **mutual exclusion**, **hold and wait**, **no preemption** and **circular wait**. Break any one.

| Prevention | Breaks |
|---|---|
| Always lock in one global order | Circular wait |
| Take everything at once | Hold and wait |
| Give up after a timeout | No preemption |

PostgreSQL detects deadlocks between its own locks and aborts one transaction with error `40P01`. It cannot see a cycle that runs through your application, such as a connection pool.

**Related:** *starvation* (someone never gets a turn) and *livelock* (everyone keeps reacting, nobody progresses, for example synchronized retries).

### 4.5 Resource limits

| Resource | When exhausted | Bound it with |
|---|---|---|
| Database connections | Requests wait or fail | Pool size and acquire timeout |
| File descriptors (sockets too) | Cannot accept or open | Limits, closing, reuse |
| Memory | Process killed | Bounded queues and payloads |
| Threads or pool slots | Queuing | Bulkheads |
| Third-party quota | Rejected calls | Rate limiter |

Every queue needs a maximum and a policy for when it is full: **wait with a deadline, reject or drop**.

## 5. Experiments

Run against a disposable PostgreSQL with `npm i pg`. Set the usual `PG*` environment variables.

### 5.1 One hundred concurrent increments

```js
// races.mjs
import pg from 'pg';
const pool = new pg.Pool({ max: 20 });
const reset = () => pool.query(`DROP TABLE IF EXISTS counters;
  CREATE TABLE counters(id int PRIMARY KEY, value int NOT NULL, version int NOT NULL DEFAULT 0);
  INSERT INTO counters VALUES (1,0,0),(2,0,0)`);

async function tx(work) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const result = await work(c);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

const strategies = {
  naive: () => tx(async (c) => {
    const { rows } = await c.query('SELECT value FROM counters WHERE id=1');
    await c.query('UPDATE counters SET value=$1 WHERE id=1', [rows[0].value + 1]);
  }),
  atomic: () => pool.query('UPDATE counters SET value=value+1 WHERE id=1'),
  pessimistic: () => tx(async (c) => {
    const { rows } = await c.query('SELECT value FROM counters WHERE id=1 FOR UPDATE');
    await c.query('UPDATE counters SET value=$1 WHERE id=1', [rows[0].value + 1]);
  }),
  optimistic: async () => {
    for (;;) {
      const { rows } = await pool.query('SELECT value, version FROM counters WHERE id=1');
      const r = await pool.query(
        'UPDATE counters SET value=$1, version=version+1 WHERE id=1 AND version=$2',
        [rows[0].value + 1, rows[0].version]);
      if (r.rowCount === 1) return;
    }
  },
};

for (const [name, run] of Object.entries(strategies)) {
  await reset();
  await Promise.all(Array.from({ length: 100 }, run));
  const { rows } = await pool.query('SELECT value FROM counters WHERE id=1');
  console.log(name.padEnd(12), rows[0].value);
}

// Deadlock: two transactions lock the same rows in opposite order
await reset();
const move = (first, second) => tx(async (c) => {
  await c.query('UPDATE counters SET value=value+1 WHERE id=$1', [first]);
  await new Promise((r) => setTimeout(r, 100));
  await c.query('UPDATE counters SET value=value+1 WHERE id=$1', [second]);
});
const out = await Promise.allSettled([move(1, 2), move(2, 1)]);
console.log(out.map((o) => o.status === 'fulfilled' ? 'committed' : `aborted ${o.reason.code}`));
await pool.end();
```

Observed with PostgreSQL 16 at its default isolation (Read Committed):

| Strategy | Final value |
|---|---|
| naive (inside a transaction!) | **7** |
| atomic | 100 |
| pessimistic | 100 |
| optimistic | 100 |
| opposite lock order | one aborted with `40P01`, one committed |

The naive value varies between runs. **A transaction alone did not prevent lost updates.**

The optimistic loop here retries without limit or delay. Production code needs a maximum and jittered backoff.

### 5.2 A deadlock the database cannot see

```js
// poolhang.mjs
import pg from 'pg';
const pool = new pg.Pool({ max: 2, connectionTimeoutMillis: 1000 });
async function handler() {
  const outer = await pool.connect();
  try {
    await new Promise((r) => setTimeout(r, 50));
    await pool.query('SELECT 1'); // needs a second connection
    return 'ok';
  } finally { outer.release(); }
}
const out = await Promise.allSettled([handler(), handler()]);
console.log(out.map((o) => o.status === 'fulfilled' ? o.value : o.reason.message));
await pool.end();
```

Observed: one `ok`, one `timeout exceeded when trying to connect`. Both held one connection and waited for another. The acquire timeout broke the cycle. Without it, both would wait indefinitely.

**Rule:** inside a transaction, pass the same client to every query. With an ORM, check that repositories really use the transaction's connection.

## 6. Implementation patterns

### 6.1 Claiming work

The outbox worker needs several instances that do not take the same row:

```sql
UPDATE outbox
SET locked_until = now() + interval '1 minute'
WHERE id IN (
  SELECT id FROM outbox
  WHERE sent_at IS NULL AND (locked_until IS NULL OR locked_until < now())
  ORDER BY id
  LIMIT 10
  FOR UPDATE SKIP LOCKED
)
RETURNING id, appointment_id;
```

This assumes a `locked_until timestamptz` column, the lease Lesson 4 identified. `SKIP LOCKED` lets workers pass over rows others are claiming. The lease releases work if a worker dies. A slow worker can outlive its lease, so duplicates remain possible.

### 6.2 A semaphore for a fragile dependency

```ts
export class Semaphore {
  private waiting: (() => void)[] = [];
  private active = 0;
  constructor(private readonly limit: number, private readonly maxQueue: number) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      if (this.waiting.length >= this.maxQueue) throw new Error('OVERLOADED');
      await new Promise<void>((resolve) => this.waiting.push(resolve)); // slot handed over
    } else {
      this.active++;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
```

It limits one process. With 12 processes and a limit of 5, the dependency can see 60. A production version also needs a waiting deadline.

## 7. Trade-offs

| | Optimistic | Pessimistic |
|---|---|---|
| Low contention | Cheap | Unnecessary waiting |
| High contention | Many wasted retries | Orderly queue |
| Long user editing | Good: no lock held while thinking | Bad: locks held for minutes |
| Failure mode | Conflict shown or retried | Blocking and deadlock |

For a web form, send the `version` to the client and reject a stale update with `409 Conflict`.

A **hot row** (a single global counter) serializes all writers whatever the method. Splitting it into several rows raises write throughput but makes reads sum them.

## 8. Failure scenarios

| Symptom | Cause | Response |
|---|---|---|
| Stock goes negative | Check then act | Conditional update plus `CHECK` constraint |
| All requests time out, CPU idle | Pool exhaustion or lock queue | Inspect pool waits and `pg_locks`, `pg_stat_activity` |
| Sporadic `40P01` | Inconsistent lock order | Order locks; retry the whole transaction |
| Throughput collapses on one key | Hot row | Shorten transaction; redesign |
| Retries make it worse | Synchronized retrying | Limit, backoff, jitter |

Retrying is safe only if repeating the **whole** transaction is safe, including any external side effects.

## 9. Production considerations

- Keep transactions short; no network calls or user waits inside.
- Set `lock_timeout`, `statement_timeout` and `idle_in_transaction_session_timeout`.
- Monitor lock waits, deadlock count, pool waiting and file descriptors.
- Test concurrency deliberately: many parallel requests, then check invariants.

## 10. Common mistakes

1. Assuming a transaction prevents all races.
2. Using an in-memory lock with several instances.
3. Using Redis as a lock for data the database could protect itself.
4. Fixing a race by adding a delay.
5. Unbounded waiting.

## 11. Exercises

**Level 1**

1. Name the four deadlock conditions and break one in a money transfer.
2. Find the race: `if (!await users.findByEmail(e)) await users.create(e);` Fix it.

**Level 2**

{:start="3"}
3. Write one statement that reserves a seat only if one remains.
4. Two users edit the same invoice. Design the API responses with optimistic locking.

**Level 3**

{:start="5"}
5. Design a rule "at least one doctor on call" safe against write skew. Compare two methods.
6. Debug: after adding audit logging through a second repository call inside transactions, the service freezes at peak. Explain and fix.

**Level 4**

{:start="7"}
7. Run both experiments. Change the deadlock to use one lock order. Then add `CHECK (value <= 50)` and handle the failures.

## 12. System design questions

1. 10,000 users want 100 tickets at 10:00. Where is the contention? What would you shed?
2. When would you accept overselling and compensate afterwards?
3. Which parts of the booking system have shared mutable state?

## 13. Interview preparation

- "How do you prevent double booking?" — state the invariant, then constraint or conditional write, then behavior on conflict.
- "Optimistic or pessimistic?" — ask about contention and how long the user holds the data.
- "A service hangs with low CPU. What do you check?" — pools, locks, downstream calls, queue depth.

## 14. Key takeaways

- Correctness must not depend on timing.
- Prefer atomic statements and constraints to application locks.
- A transaction's isolation level decides what it prevents.
- Deadlocks can span pools and services.
- Bound every resource and every wait.

## 15. References

- PostgreSQL, [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html), including deadlocks.
- PostgreSQL, [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html).
- PostgreSQL, [SELECT: the locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE).
- Arpaci-Dusseau, [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): concurrency.

**Source types:** deadlock conditions are theory; error codes and locking clauses are PostgreSQL-specific; results are from one test run.

---

**Next:** Lesson 10 — Latency, throughput, complexity and backpressure.
