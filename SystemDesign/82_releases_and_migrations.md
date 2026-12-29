---
layout: default
title: "Lesson 82 — Feature flags, rolling, blue-green, canary, rollbacks and data migrations"
---
# Lesson 82 — Feature flags, rolling, blue-green, canary, rollbacks and data migrations

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 81](81_delivery_pipelines_iac.md)

**Phase:** 8 · **Prerequisites:** Lessons 30, 81 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. Why build once and promote a digest?
2. What does a readiness probe control?
3. Why must an outbox consumer tolerate duplicates?

<details markdown="1"><summary>Answers</summary>

1. So production runs exactly what was tested.
2. Whether a pod receives Service traffic.
3. A crash between publishing and marking can publish again.
</details>

## 1. Learning objectives

You will be able to:

- separate deploying code from releasing behavior;
- choose rolling, blue-green or canary;
- change a schema with expand–migrate–contract;
- avoid lock queues during DDL;
- say what a rollback can and cannot undo.

## 2. Context and intuition

During almost every release, **two versions run at the same time**. Even a browser tab opened yesterday is an old client. So every change to an API, message or table must work with the previous version.

- **Deploy:** put code into an environment.
- **Release:** let users experience the behavior.

## 3. Strategies

```mermaid
flowchart TB
  subgraph Rolling
    R1[old old old] --> R2[new old old] --> R3[new new new]
  end
  subgraph BlueGreen[Blue-green]
    LB1[Router] --> B[Blue: old]
    LB1 -. switch .-> G[Green: new]
  end
  subgraph Canary
    LB2[Router] -- 95% --> O[old]
    LB2 -- 5% --> N[new]
    N --> M{Metrics OK?}
    M -- yes --> MORE[increase]
    M -- no --> BACK[route back]
  end
```

| Strategy | Gains | Pays | Watch |
|---|---|---|---|
| Rolling | cheap, default | mixed versions, slower reversal | capacity during surge |
| Blue-green | fast switch back | roughly double capacity during release | shared database is not doubled |
| Canary | limits blast radius | routing and analysis | enough traffic to judge |

**Failure points:** a shared database both colors depend on, sticky sessions, queued messages in a new format, and workers that a traffic router does not control.

### 3.1 How long should a canary run?

To detect errors rising from 0.1% to 0.5% (one-sided 5% significance, 80% power, independent requests), you need about 2,311 requests per group. At 5% of 116 requests/s that is about 6.6 minutes. At night, or for a rare endpoint, it can take hours. Errors often come in clusters, so treat this as a lower bound. Also compare latency and business results, such as bookings completed.

### 3.2 Feature flags

A flag releases behavior without deploying. Rules:

- Evaluate on the server for anything protected.
- Use a stable key, such as clinic id, so a user does not flip between versions.
- Define the safe default if the flag store is unreachable.
- Give every release flag an owner and removal date.
- A flag is not authorization.

## 4. Database changes: expand, migrate, contract

```mermaid
flowchart LR
  E[Expand<br/>add nullable column] --> S[Keep in sync<br/>new writes] --> BF[Backfill<br/>small batches] --> VF[Verify] --> SW[Switch reads] --> C[Contract<br/>remove old, later]
```

For a `phone` to `phone_e164` change:

1. Add the column.
2. Keep it in sync for every writer (a trigger here; dual writes are easy to miss).
3. Backfill in batches, then verify.
4. Deploy code that reads the new column but still writes `phone`.
5. When old versions are gone, write both from the application, then remove the trigger.
6. Make `phone` optional, stop writing it, and drop it in a later release.

Each step must be safe with the step before it.

## 5. Implementation lab

It ran on a local PostgreSQL 16 with a throwaway database. The phone rule (`+57` prefix) is a simplification.

```js
import pg from 'pg';
import { createHash } from 'node:crypto';
const cfg = { host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' };
const open = async () => { const c = new pg.Client(cfg); await c.connect(); return c; };
const a = await open(), b = await open(), c = await open();
const tryq = async (client, sql) => { try { await client.query(sql); return 'ok'; } catch (e) { return e.message; } };

await a.query(`CREATE TABLE patients (id int PRIMARY KEY, phone text NOT NULL);
  INSERT INTO patients SELECT g, '300' || lpad(g::text, 7, '0') FROM generate_series(1, 10000) g`);
const oldApp = `SELECT phone FROM patients WHERE id = 1`;

// 1. A direct rename breaks the version that is still running
await a.query('BEGIN; ALTER TABLE patients RENAME COLUMN phone TO phone_e164');
console.log('old app after rename   :', await tryq(a, oldApp));
await a.query('ROLLBACK');

// 2. A waiting ALTER TABLE blocks the queries behind it
await a.query('BEGIN; SELECT count(*) FROM patients'); // long report
const ddl = b.query('ALTER TABLE patients ADD COLUMN note text');
await new Promise((r) => setTimeout(r, 200));
await c.query(`SET statement_timeout = '500ms'`);
console.log('read behind waiting DDL:', await tryq(c, oldApp));
await a.query('COMMIT'); await ddl;
await a.query('BEGIN; SELECT count(*) FROM patients');
await b.query(`SET lock_timeout = '100ms'`);
console.log('DDL with lock_timeout  :', await tryq(b, 'ALTER TABLE patients ADD COLUMN note2 text'));
console.log('read after it gave up  :', await tryq(c, oldApp));
await a.query('COMMIT');
await b.query('RESET lock_timeout'); await c.query('RESET statement_timeout');

// 3. Expand, sync, backfill, verify
await a.query(`ALTER TABLE patients ADD COLUMN phone_e164 text`);
await a.query(`CREATE FUNCTION sync_phone() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN NEW.phone_e164 := '+57' || NEW.phone; RETURN NEW; END $$;
  CREATE TRIGGER sync_phone BEFORE INSERT OR UPDATE OF phone ON patients
  FOR EACH ROW EXECUTE FUNCTION sync_phone()`);
await a.query(`INSERT INTO patients (id, phone) VALUES (10001, '3010000000')`); // old app writes
let batches = 0, last = 0;
for (;;) { // each statement commits on its own
  const { rows } = await a.query(`WITH n AS (SELECT id FROM patients WHERE id > $1 ORDER BY id LIMIT 2000),
    u AS (UPDATE patients p SET phone_e164 = '+57' || phone FROM n WHERE p.id = n.id AND p.phone_e164 IS NULL)
    SELECT max(id) AS last FROM n`, [last]);
  if (rows[0].last === null) break;
  last = rows[0].last; batches++;
}
await a.query(`ALTER TABLE patients ADD CONSTRAINT phone_e164_set CHECK (phone_e164 IS NOT NULL) NOT VALID`);
await a.query(`ALTER TABLE patients VALIDATE CONSTRAINT phone_e164_set`);
const v = await a.query(`SELECT count(*)::int AS bad FROM patients WHERE phone_e164 IS DISTINCT FROM '+57' || phone`);
console.log(`backfill               : ${batches} batches, ${v.rows[0].bad} mismatches`);
console.log('old app still reads    :', await tryq(c, oldApp));

// 4. Stable percentage rollout
const bucket = (flag, id) => createHash('sha256').update(`${flag}:${id}`).digest().readUInt32BE(0) % 100;
const clinics = Array.from({ length: 2000 }, (_, i) => i + 1);
const at = (p) => clinics.filter((id) => bucket('new-reminders', id) < p);
const five = at(5), twenty = new Set(at(20));
console.log(`\nflag 5% -> ${five.length} clinics, 20% -> ${twenty.size}; all of the 5% still on: ${five.every((id) => twenty.has(id))}`);

// 5. How long must a canary run to see errors go from 0.1% to 0.5%?
const p1 = 0.001, p2 = 0.005, pm = (p1 + p2) / 2;
const n = Math.ceil((1.645 * Math.sqrt(2 * pm * (1 - pm)) + 0.8416 * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p2 - p1) ** 2);
console.log(`requests per group: ${n}; 5% of 116 req/s -> ${(n / (116 * 0.05) / 60).toFixed(1)} min`);
await Promise.all([a.end(), b.end(), c.end()]);
```

Output:

```
old app after rename   : column "phone" does not exist
read behind waiting DDL: canceling statement due to statement timeout
DDL with lock_timeout  : canceling statement due to lock timeout
read after it gave up  : ok
backfill               : 6 batches, 0 mismatches
old app still reads    : ok

flag 5% -> 99 clinics, 20% -> 397; all of the 5% still on: true
requests per group: 2311; 5% of 116 req/s -> 6.6 min
```

Read it:

- The rename broke the old query at once.
- The `ALTER TABLE` waited for a long report, and **a simple read queued behind the waiting ALTER**. A quick DDL statement can still cause an outage.
- With `lock_timeout`, the DDL gave up and reads continued. Retry later.
- The backfill committed in small batches. With `NOT VALID` then `VALIDATE`, the long check runs under a [weaker lock](https://www.postgresql.org/docs/current/sql-altertable.html).
- Raising the flag from 5% to 20% kept the first clinics enabled.

On large tables also consider [`CREATE INDEX CONCURRENTLY`](https://www.postgresql.org/docs/current/sql-createindex.html). It cannot run inside a transaction block, and a failed build can leave an invalid index to remove.

## 6. A flag in NestJS (not run)

```ts
@Injectable()
export class ReminderService {
  constructor(private readonly flags: FlagClient, private readonly oldPath: OldSender,
              private readonly newPath: NewSender) {}

  async send(clinicId: string, reminder: Reminder) {
    const useNew = await this.flags.isEnabled('new-reminders', { clinicId }, false);
    return (useNew ? this.newPath : this.oldPath).send(reminder);
  }
}
```

`FlagClient` is your own port. A vendor SDK or [OpenFeature](https://openfeature.dev/) can sit behind it. If a queued job may be retried, record which path handled it, or a flag change can send it twice through different paths.

## 7. Rollback

| Change | Can you go back? |
|---|---|
| Stateless code | usually, redeploy the previous digest |
| Flag | usually, turn it off |
| Added column | keep it; old code ignores it if written to be tolerant |
| Dropped column or destructive update | only from a copy or backup, with loss or repair work |
| Message already published | no; consumers need compatibility or a correction |
| SMS sent, payment charged | no; compensate |

Often **roll forward** is safer after data has changed. Decide before the release.

## 8. Failure scenario: rollback that makes it worse

Version 2 writes a new appointment status, `waitlisted`. After an unrelated bug the team rolls back. Version 1 does not know the status and its calendar page crashes.

Prevention: first release code that **tolerates** the new value, then release code that **produces** it. This order also applies to events and API enums.

## 9. Trade-offs and production considerations

- Automate abort criteria, but choose metrics that are trustworthy at small volume.
- Watch database locks, replication lag and dead rows during backfills.
- Canary by clinic when one clinic's data must stay on one path.
- Mobile and cached web clients can stay old for a long time.
- More flags mean more combinations to test.

## 10. Common mistakes

1. Renaming or dropping in the same release as the code change.
2. DDL without `lock_timeout`.
3. One huge `UPDATE`.
4. Calling a rollback tested when it was never tried.
5. Canary judged on averages or on too few requests.
6. Flags that live forever.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Classify your last five releases: could each be reversed?

**Level 2.** Run the lab, remove `lock_timeout`, and add retries with backoff to the DDL.

**Level 3.** Plan splitting `full_name` into two columns with a NestJS API, a Next.js client and a worker. List every release.

**Level 4.** Plan moving appointments to a new table with no downtime. Include sync, verification, cut-over, abort criteria and the point of no return.

## 12. System design questions

1. How do you canary a queue consumer?
2. When is blue-green misleading?
3. How would you release a change that alters how money is calculated?

## 13. Interview preparation

State the compatibility window first. Then walk the releases in order, name the metric that aborts each one, and say which step cannot be undone.

## 14. Key takeaways

- Old and new run together.
- Deploy and release are different events.
- Expand first, contract last.
- Tolerate before you produce.
- Some effects cannot be rolled back.

## References

- [PostgreSQL ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html)
- [PostgreSQL CREATE INDEX](https://www.postgresql.org/docs/current/sql-createindex.html)
- [Martin Fowler: Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)
- [Pete Hodgson: Feature Toggles](https://martinfowler.com/articles/feature-toggles.html)
- [OpenFeature](https://openfeature.dev/)

**Source types:** locking behavior is PostgreSQL-specific and was observed on version 16; expand–contract and flag practices are established convention; the sample size uses a standard two-proportion approximation; thresholds are assumptions; the NestJS code was not run.

**Next:** Lesson 83 — Review 8: deployment architecture defense.
