---
layout: default
title: "Lesson 66 — RTO, RPO, multi-region and chaos engineering"
---
# Lesson 66 — RTO, RPO, multi-region and chaos engineering

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 65](65_retries_breakers_shedding.md)

**Phase:** 7 — Reliability, observability and security · **Prerequisites:** Lessons 28 and 64 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. Why is a replica not a backup?
<details markdown="1"><summary>Answer</summary>It copies mistakes and deletions too (Lesson 28).</details>

{:start="2"}
2. What limits availability when replicas share configuration?
<details markdown="1"><summary>Answer</summary>The common cause (Lesson 64).</details>

{:start="3"}
3. What is a metastable failure?
<details markdown="1"><summary>Answer</summary>One that sustains itself after the trigger is gone (Lesson 65).</details>

## 1. Learning objectives

You will be able to:

- Set RPO and RTO per scenario and check them with arithmetic.
- Compare disaster recovery and multi-region strategies.
- Run a controlled failure experiment.
- Write a recovery runbook that has been exercised.

## 2. Context

"We have backups" is not a recovery plan. The questions are: how much data may we lose, how long may we be down, and **when did we last prove it**?

## 3. Intuition

A spare tyre helps only if it is inflated, you have the jack and you have changed one before.

## 4. Technical foundations

- **RPO** (recovery point objective): the largest tolerable data loss, measured in time.
- **RTO** (recovery time objective): the longest tolerable time to restore service.

```mermaid
flowchart LR
  L["Last recoverable point"] -->|data lost: RPO| I["Incident"]
  I --> D["Detect"] --> De["Decide"] --> R["Restore or fail over"] --> V["Verify"] --> S["Serving"]
```

RTO covers everything from the incident to serving, including detection and decision, which are often the longest steps.

**Example arithmetic (assumed):** restoring 500 GB at 200 MB/s takes 2,500 s, about 42 minutes, before log replay, checks and rerouting. A 30-minute RTO is impossible with this method, whatever the document says.

| Strategy | In the second site | Recovery | Cost |
|---|---|---|---|
| Backup and restore | Backups only | Hours | Low |
| Pilot light | Data replicated, compute off | Tens of minutes | Moderate |
| Warm standby | Small running copy | Minutes | Higher |
| Active-active | Full service in both | Near zero for site loss | Highest, plus conflicts |

Times are rough orders of magnitude; yours are what you measure.

## 5. Multi-region

```mermaid
flowchart TB
  U["Users"] --> G["Global routing"]
  G --> R1
  G -. "on failover" .-> R2
  subgraph R1["Region A: active"]
    A1["API"] --> P[("Primary")]
  end
  subgraph R2["Region B: standby"]
    A2["API"] --> S[("Async replica")]
  end
  P -. replication .-> S
  B[("Immutable backups, separate account")]
  P --> B
```

Responsibilities: routing sends users to a region; the replica limits data loss; the separate backup protects against deletion, corruption and compromise. Failure points: routing that depends on the failed region, replication lag at the moment of failure, secrets or quotas missing in region B, and a failover that creates two writers (Lesson 50).

Active-active requires an answer to conflicts (Lesson 48); home region per clinic is usually simpler. Data residency rules may restrict where copies can live. **Failback** needs its own plan.

For the clinic SaaS (recommendation): multi-zone in one region, point-in-time recovery, immutable copies in another region, a tested restore. Add warm standby only if the business accepts its cost for a region outage.

## 6. Chaos engineering

It is an experiment, not random breakage:

1. Define **steady state** with a user-facing metric.
2. State a **hypothesis**.
3. Inject a realistic fault with a **limited blast radius**.
4. Set an **abort condition** and have an owner watching.
5. Compare, fix, repeat.

```js
// Steady state -> hypothesis -> inject a fault -> observe -> abort if it goes too far.
import { createServer } from 'node:http';
const start = async () => {
  const s = createServer((req, res) => { if (s.mode !== 'hang') res.end('ok'); });
  s.mode = 'ok';
  await new Promise((r) => s.listen(0, r));
  return s;
};

async function experiment(name, fault, { retry }) {
  const nodes = [await start(), await start()];
  const urls = nodes.map((n) => `http://127.0.0.1:${n.address().port}/`);
  let next = 0, sent = 0, failed = 0, aborted = false;
  const latencies = [];
  const request = async () => {
    const t = performance.now(), first = next++ % 2;
    for (let a = 0; a < (retry ? 2 : 1); a++) {
      try { await fetch(urls[(first + a) % 2], { signal: AbortSignal.timeout(200) }); latencies.push(performance.now() - t); return; }
      catch { /* try the other node */ }
    }
    failed++;
  };
  const running = [];
  for (let i = 0; i < 300; i++) {
    if (i === 100) fault(nodes[0]);
    running.push(request()); sent++;
    await new Promise((r) => setTimeout(r, 5));
    if (failed > 30) { aborted = true; nodes[0].mode = 'ok'; break; }        // abort condition: stop the harm
  }
  await Promise.all(running);
  latencies.sort((a, b) => a - b);
  const rate = (100 * failed) / sent, p99 = latencies[Math.floor(latencies.length * 0.99)];
  const holds = rate < 1 && p99 < 100;
  console.log(`${name.padEnd(22)} errors ${rate.toFixed(1).padStart(4)}%  p99 ${p99.toFixed(0).padStart(3)} ms  ${aborted ? 'ABORTED ' : ''}hypothesis ${holds ? 'HOLDS' : 'FAILS'}`);
  for (const n of nodes) { n.closeAllConnections(); n.close(); }
}
const kill = (n) => { n.close(); n.closeAllConnections(); };
const hang = (n) => { n.mode = 'hang'; };
for (const retry of [false, true]) {
  await experiment(`kill, retry=${retry}`, kill, { retry });
  await experiment(`hang, retry=${retry}`, hang, { retry });
}
```

Hypothesis: with one of two nodes failing, errors stay under 1% and p99 under 100 ms. Predict the four outcomes, then run `node chaos.mjs`:

```text
kill, retry=false      errors 19.3%  p99   7 ms  ABORTED hypothesis FAILS
hang, retry=false      errors 24.6%  p99   3 ms  ABORTED hypothesis FAILS
kill, retry=true       errors  0.0%  p99   2 ms  hypothesis HOLDS
hang, retry=true       errors  0.0%  p99 203 ms  hypothesis FAILS
```

- Without retry, both faults trip the abort condition.
- Retry absorbs a killed node: refusal is fast.
- A **hanging** node gives no errors but pushes p99 to the 200 ms timeout: the hypothesis still fails. Testing only kills would have missed it. A breaker or outlier ejection is the next improvement.

p99 here counts successful requests only, so read it together with the error rate. The toy has no balancer health checks.

**Extend:** add ejection after three timeouts and rerun.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Automatic regional failover | Short RTO | False failovers, data loss without a human check |
| Manual decision | Judgment | Minutes to hours |
| Synchronous cross-region | RPO near zero | Latency and availability |
| Frequent drills | Real confidence | Engineering time and some risk |

## 8. Failure scenarios

| Scenario | Why plans fail | Mitigation |
|---|---|---|
| Restore needed | Never tested; key missing | Scheduled restore drills |
| Ransomware or bad script | Backups reachable with same credentials | Separate account, immutability |
| Region loss | Runbook stored in that region | Keep a copy elsewhere |
| Failover | Standby capacity or quota too small | Pre-provision, check quotas |
| Partial recovery | Database and object store at different times | Define reconciliation |

## 9. Production considerations

- Record measured RPO and RTO per drill.
- List every stateful thing: database, files, queues, secrets, DNS.
- Start experiments outside production; move in only with safeguards and agreement.
- Name who may declare a disaster.

## 10. Common mistakes

- Objectives chosen without cost discussion.
- Counting replication as backup.
- Testing failover but never restore.
- Chaos without a hypothesis or an abort.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1 — Recall.** Define RPO and RTO.

**Level 2 — Apply.** Set both for booking, attachments and analytics, and justify.

**Level 3 — Implement.** Restore your own PostgreSQL to a chosen time and measure every step.

**Level 4 — Architect.** Write a region-loss plan with decision criteria, order of recovery, failback and costs.

## 12. System design questions

1. Which failure would make your backups unusable?
2. What can run read-only during recovery?
3. How do you verify restored data is correct?

## 13. Interview preparation

**"Design disaster recovery."** Ask for RPO and RTO per data set, list threats including corruption, choose a strategy, show arithmetic and how you test it.

## 14. Key takeaways

- Objectives are numbers that must be demonstrated.
- Backups and replicas protect against different things.
- Slow failures differ from clean ones.
- Practice is part of the design.

## 15. References

- AWS whitepaper, disaster recovery options: https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html
- Principles of Chaos Engineering: https://principlesofchaos.org/
- Google SRE book, testing for reliability: https://sre.google/sre-book/testing-reliability/
- PostgreSQL, continuous archiving and PITR: https://www.postgresql.org/docs/current/continuous-archiving.html

**Source types:** definitions and strategy names follow common practice. The restore arithmetic is assumed. The experiment ran twice locally on Node 22 with similar results. The architecture advice is recommendation.

**Next:** Lesson 67 — Logs, metrics, traces, OpenTelemetry, RED and USE.
