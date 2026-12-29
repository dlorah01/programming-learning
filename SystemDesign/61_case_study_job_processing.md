---
layout: default
title: "Lesson 61 — Case study: distributed job processing"
---
# Lesson 61 — Case study: distributed job processing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 60](60_case_study_notification_service.md)

**Phase:** 6 — Messaging and event-driven systems (case study) · **Prerequisites:** Lessons 50 and 56 · **Study time:** 6–8 hours

---

## 0. Retrieval warm-up

1. What protects a resource from a holder whose lease expired?
<details markdown="1"><summary>Answer</summary>A fencing token the resource checks (Lesson 50).</details>

{:start="2"}
2. Does `FOR UPDATE SKIP LOCKED` keep strict order?
<details markdown="1"><summary>Answer</summary>No (Lesson 45).</details>

{:start="3"}
3. What happens to a poison message without an attempt limit?
<details markdown="1"><summary>Answer</summary>It is retried forever (Lesson 56).</details>

Before reading, spend 20 minutes designing a job system: how work is claimed, how a dead worker is noticed and what runs twice.

## 1. Learning objectives

You will be able to schedule, lease and recover background work, state its execution guarantee and size a worker pool.

## 2. Requirements

**Functional:** delayed and recurring jobs, priorities, retries, cancellation, status.

**Non-functional (assumed):** accepted jobs are not lost; a job starts within 30 s of its due time; a dead worker's job is retried within 1 minute; execution is **at least once**.

## 3. Estimation

Assume 50 jobs/s arriving, mean duration 2 s. By Little's Law, 50 × 2 = **100 jobs in progress** on average. Targeting 60% utilization gives about 167 slots; with 20 concurrent I/O-bound jobs per worker, about 9 workers, plus headroom for one failing. CPU-bound jobs need far lower concurrency per worker.

## 4. Design

```mermaid
flowchart LR
  A["API / scheduler"] -- insert --> J[("job table")]
  W1["Worker 1"] -- "claim, heartbeat, complete" --> J
  W2["Worker 2"] -- "claim, heartbeat, complete" --> J
  W1 --> E["External effect"]
  W2 --> E
  J --> D["Dead jobs and alerts"]
```

Responsibilities: producers insert, ideally in their business transaction; the table holds state; workers lease, execute and report; dead jobs go to people. Failure points: a worker crashing or stalling mid-job, the effect succeeding before completion is recorded, the database being unavailable, and two schedulers creating the same recurring run.

```mermaid
stateDiagram-v2
  [*] --> ready
  ready --> running: claim (attempt + 1)
  running --> done: complete with same attempt
  running --> ready: failure, backoff
  running --> running: lease expired, reclaimed
  running --> dead: attempts exhausted
```

Three mechanisms: a **lease** detects abandonment, a **heartbeat** extends it for long jobs, and the **attempt number** fences late reports.

Recurring jobs: make each run a row with a unique key such as `(schedule_id, scheduled_for)`, so several schedulers can run safely. Store local schedules with a time zone and decide what happens to missed or skipped hours.

## 5. Lab

```js
import pg from 'pg';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await db.query(`DROP TABLE IF EXISTS job, result;
  CREATE TABLE job (id int PRIMARY KEY, kind text NOT NULL, state text NOT NULL DEFAULT 'ready',
    attempt int NOT NULL DEFAULT 0, locked_by text, lease_until timestamptz, run_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE result (job_id int, worker text, at timestamptz DEFAULT clock_timestamp());
  INSERT INTO job (id, kind) SELECT g, CASE g WHEN 3 THEN 'stall' WHEN 5 THEN 'long' WHEN 7 THEN 'poison' ELSE 'ok' END
    FROM generate_series(1, 12) g`);

const claim = async (w) => (await db.query(`
  UPDATE job SET state = 'running', attempt = attempt + 1, locked_by = $1, lease_until = now() + interval '300 ms'
  WHERE id = (SELECT id FROM job WHERE (state = 'ready' AND run_at <= now())
                 OR (state = 'running' AND lease_until < now() AND attempt < 3)
              ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING id, kind, attempt`, [w])).rows[0];
const owned = 'id = $1 AND attempt = $2 AND state = \'running\'';        // the fence
let rejected = 0;

async function worker(name) {
  for (let idle = 0; idle < 12;) {
    const j = await claim(name);
    if (!j) { idle++; await sleep(100); continue; }
    idle = 0;
    const beat = j.kind === 'long' && setInterval(() => db.query(
      `UPDATE job SET lease_until = now() + interval '300 ms' WHERE ${owned}`, [j.id, j.attempt]), 100);
    if (j.kind === 'poison') {                                           // fails every time
      await db.query(`UPDATE job SET state = CASE WHEN attempt >= 3 THEN 'dead' ELSE 'ready' END,
        run_at = now() + attempt * interval '100 ms' WHERE ${owned}`, [j.id, j.attempt]);
      continue;
    }
    await sleep(j.kind === 'long' ? 900 : j.kind === 'stall' && j.attempt === 1 ? 800 : 20);
    clearInterval(beat);
    await db.query('INSERT INTO result (job_id, worker) VALUES ($1,$2)', [j.id, name]);   // the side effect
    const done = await db.query(`UPDATE job SET state = 'done' WHERE ${owned}`, [j.id, j.attempt]);
    if (!done.rowCount) rejected++;
  }
}
await Promise.all(['w1', 'w2', 'w3'].map(worker));

const q = async (sql) => (await db.query(sql)).rows;
console.log('states     ', (await q('SELECT state, count(*) n FROM job GROUP BY state ORDER BY state')).map((r) => `${r.state}=${r.n}`).join(' '));
console.log('attempts   ', (await q('SELECT id, kind, attempt FROM job WHERE attempt > 1 OR kind <> \'ok\' ORDER BY id')).map((r) => `job${r.id}(${r.kind})=${r.attempt}`).join(' '));
console.log('effects    ', (await q('SELECT job_id, count(*) n FROM result GROUP BY job_id HAVING count(*) > 1')).map((r) => `job${r.job_id} ran its effect ${r.n} times`).join(', '));
console.log('stale completions rejected:', rejected);
await db.end();
```

Twelve jobs: one worker stalls past its lease on job 3, job 5 is long but heartbeats, job 7 always fails. Predict the output, then run with `DATABASE_URL` set to a disposable database (two tables are dropped). Measured on PostgreSQL 16, same in three runs:

```text
states      dead=1 done=11
attempts    job3(stall)=2 job5(long)=1 job7(poison)=3
effects     job3 ran its effect 2 times
stale completions rejected: 1
```

- The stalled worker's completion was **rejected**, yet its effect still happened: two effects for job 3.
- The heartbeat kept job 5 on one attempt.
- The poison job stopped after three attempts.

**Find the bug:** a worker dies during the third attempt. The claim query requires `attempt < 3`, so that job stays `running` forever. Fix it with a sweeper that marks it `dead`, and test it.

## 6. Failure scenarios

| Scenario | Behavior | Control |
|---|---|---|
| Worker killed | Reclaimed after lease | Shorter lease plus heartbeat |
| Event loop blocked | Heartbeat stops though job runs | Run CPU work in worker threads or processes |
| Database failover | Recent claims or completions may vanish | Idempotent effects |
| Deploy | Jobs cut off | Stop claiming, finish, release |
| Cancel during execution | Effect may already be done | Check at safe points; report honestly |
| Backlog | Start times missed | Alert on oldest ready job |

## 7. Trade-offs and alternatives

| Choice | Gains | Pays |
|---|---|---|
| PostgreSQL table | Transactional enqueue, easy inspection | Vacuum and connection load at high rates |
| BullMQ on Redis | Delays and retries built in | Separate durability settings, dual write |
| SQS | Managed, visibility timeout acts as lease | No rich queries; delay limit of 15 minutes |
| Workflow engine | Long, multi-step durability | A platform to adopt |

For longer delays with SQS, keep the due time in your database and enqueue when near.

## 8. Production considerations

- Metrics: oldest ready age, start latency, duration, retries, reclaims, dead jobs.
- Separate pools for long and short jobs (Lesson 60).
- Archive or delete finished rows; index only live states.
- Give operators retry, cancel and inspect actions with an audit trail.

## 9. Common mistakes

- Holding a database transaction open for the whole job.
- A lease shorter than a normal job with no heartbeat.
- Believing fencing undoes side effects.
- `@Cron` in every instance with no unique run key.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Explain lease, heartbeat and attempt fence.

**Level 2 — Apply.** Jobs last from 1 s to 2 h. Choose lease, heartbeat and pools.

**Level 3 — Implement.** Add the sweeper, graceful shutdown and a recurring schedule; kill workers at random.

**Level 4 — Architect.** Compare the table, BullMQ, SQS and a workflow engine for your workload in an ADR.

## 11. System design questions

1. Which jobs are unsafe to run twice?
2. What happens after a 1-hour database outage: do you run all missed schedules?
3. How do you stop one tenant taking every worker?

## 12. Interview preparation

**"Design a job scheduler."** State at-least-once early, then claiming, leases, fencing, retries, recurring-run uniqueness and observability.

## 13. Key takeaways

- A lease recovers abandoned work and allows duplicates.
- Fencing protects state, not external effects.
- Size the pool with Little's Law.
- Every terminal state needs a path, including abandonment.

## 14. References

- PostgreSQL, `SELECT ... SKIP LOCKED`: https://www.postgresql.org/docs/current/sql-select.html
- Amazon SQS, delay queues: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html
- BullMQ documentation: https://docs.bullmq.io/
- Node.js, worker threads: https://nodejs.org/api/worker_threads.html

**Source types:** a worked design with assumed figures. The lab was run on Node 22 and PostgreSQL 16. BullMQ and SQS were not run.

**Next:** Lesson 62 — Case study: webhook delivery platform.
