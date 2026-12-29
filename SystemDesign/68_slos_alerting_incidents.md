---
layout: default
title: "Lesson 68 — SLIs, SLOs, error budgets, alerting, on-call and postmortems"
---
# Lesson 68 — SLIs, SLOs, error budgets, alerting, on-call and postmortems

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 67](67_observability_telemetry.md)

**Phase:** 7 · **Prerequisites:** Lesson 67 · **Study time:** 3–4 hours

## 0. Retrieval warm-up

1. Why can you not average two p99 values?
2. What do the letters in RED and USE stand for?
3. 99.9% over 30 days allows how much total downtime?

<details markdown="1"><summary>Answers</summary>

1. A percentile depends on the whole distribution. Merge histogram counts, then compute it.
2. Rate, errors, duration. Utilization, saturation, errors.
3. About 43.2 minutes (0.1% of 43,200 minutes).
</details>

## 1. Learning objectives

You will be able to:

- define an SLI as good events over eligible events, and set a defensible SLO;
- compute an error budget and a burn rate;
- design alerts that are fast for outages and still catch slow leaks;
- run an incident with clear roles;
- write a postmortem that changes the system.

## 2. Context and intuition

Lesson 67 gave you data. It does not say when to wake someone. "CPU above 80%" wakes people for harmless things and stays silent while patients get no reminders.

An **SLO** turns "be reliable" into a shared number. The **error budget** is the failure you have agreed to tolerate. While budget remains, ship. When it is gone, reliability work takes priority. It replaces an argument between speed and safety with a rule agreed in calm conditions.

| Term | Meaning | Example |
|---|---|---|
| SLI | Measured ratio of good to eligible | bookings answered without server error |
| SLO | Internal target for an SLI over a window | 99.9% over 30 days |
| SLA | Contract with consequences | credits if below 99.5% |
| Error budget | 1 − SLO | 0.1% of requests |

Keep the SLA looser than the SLO, so you react before you owe money.

## 3. Technical foundations

### 3.1 Choosing SLIs

Start from user journeys, not components.

| Journey | SLI | Example SLO (assumption) |
|---|---|---|
| Book an appointment | valid requests answered without 5xx or timeout | 99.9% |
| Book an appointment | successful requests under 300 ms | 95% |
| Receive a reminder | reminders sent within 5 minutes of due time | 99% |
| Data correctness | double-booked slots | zero tolerated; treat as an incident |

Decide what is **eligible**. A 400 for bad input is usually not your failure; a 429 you caused by under-provisioning may be. Measure close to the user (load balancer or client), because a process that is down reports nothing.

The average is 116 requests per second (an earlier assumption). Over 30 days that is about 300.7 M requests, so a 99.9% SLO allows about 300,000 failures.

### 3.2 Why 100% is the wrong target

Each extra nine costs more (redundancy, review, slower change), and users behind their own flaky networks cannot perceive the difference. Set the target where users stop being satisfied, check it against what you actually achieve, and confirm your dependencies allow it (Lesson 64: serial availabilities multiply).

### 3.3 Burn rate

**Burn rate = observed error ratio / budget ratio.** A rate of 1 spends exactly the budget in 30 days. Budget consumed = burn rate × elapsed time / window. So 14.4 for one hour uses 2%.

Google's [SRE workbook](https://sre.google/workbook/alerting-on-slos/) recommends these starting values for 99.9%:

| Severity | Long window | Short window | Burn rate | Budget used |
|---|---|---|---|---|
| Page | 1 h | 5 min | 14.4 | 2% |
| Page | 6 h | 30 min | 6 | 5% |
| Ticket | 3 d | 6 h | 1 | 10% |

Both windows must exceed the threshold. The long one shows the problem matters; the short one shows it is still happening, so the alert clears soon after recovery.

```mermaid
flowchart TD
  R[Request outcomes] --> C[Good and eligible counters]
  C --> F{1 h and 5 min burn at least 14.4?}
  C --> S{6 h and 30 min burn at least 6?}
  C --> T{3 d and 6 h burn at least 1?}
  F -- yes --> P[Page on-call]
  S -- yes --> P
  T -- yes --> K[Ticket, working hours]
  P --> I[Incident response]
  I --> M[Postmortem and actions]
  K --> M
```

**Failure points.** Missing telemetry makes the ratio undefined, which many tools treat as healthy: alert on absence and run a synthetic probe. The alerting system itself can fail: monitor it from outside.

### 3.4 Lab: how the rules behave

Simulation with steady traffic of 6,000 requests a minute and a healthy history before each scenario:

```js
const SLO = 0.999, budget = 1 - SLO, DAY = 1440;
const rules = [
  { name: 'page-fast', long: 60, short: 5, burn: 14.4 },
  { name: 'page-slow', long: 360, short: 30, burn: 6 },
  { name: 'ticket', long: 3 * DAY, short: 360, burn: 1 },
];
const RPM = 6000;                                   // assumed steady traffic, requests per minute

function run(label, errorRatioAt, minutes) {
  const start = 4 * DAY;                            // healthy history first, so long windows are full
  const sums = [0];
  for (let t = 0; t < start + minutes; t++) sums.push(sums[t] + (t < start ? 0 : errorRatioAt(t - start)) * RPM);
  const burn = (t, w) => (sums[t + 1] - sums[t + 1 - w]) / (w * RPM) / budget;
  const fired = {};
  let naive = null;
  for (let m = 0; m < minutes; m++) {
    const t = start + m;
    if (naive === null && errorRatioAt(m) > 0.01) naive = m + 1;
    for (const r of rules)
      if (!(r.name in fired) && burn(t, r.long) >= r.burn - 1e-9 && burn(t, r.short) >= r.burn - 1e-9) fired[r.name] = m + 1;
  }
  const spent = sums.at(-1) / (budget * RPM * 30 * DAY);
  const text = rules.map((r) => `${r.name}=${r.name in fired ? fired[r.name] + 'm' : '-'}`).join(' ');
  console.log(`${label.padEnd(26)} naive>1%=${naive === null ? '-' : naive + 'm'} ${text} budget=${(spent * 100).toFixed(1)}%`);
}

run('2-minute blip, 5% errors', (m) => (m < 2 ? 0.05 : 0), DAY);
run('full outage, 20 minutes', (m) => (m < 20 ? 1 : 0), DAY);
run('2% errors for 3 hours', (m) => (m < 180 ? 0.02 : 0), DAY);
run('0.8% errors for 12 hours', (m) => (m < 720 ? 0.008 : 0), DAY);
run('0.15% errors for 4 days', () => 0.0015, 4 * DAY);
```

```
2-minute blip, 5% errors   naive>1%=1m page-fast=- page-slow=- ticket=- budget=0.2%
full outage, 20 minutes    naive>1%=1m page-fast=1m page-slow=3m ticket=5m budget=46.3%
2% errors for 3 hours      naive>1%=1m page-fast=44m page-slow=108m ticket=- budget=8.3%
0.8% errors for 12 hours   naive>1%=- page-fast=- page-slow=270m ticket=540m budget=13.3%
0.15% errors for 4 days    naive>1%=- page-fast=- page-slow=- ticket=2880m budget=20.0%
```

The times are minutes until each rule first fired, and `budget` is the share of the 30-day budget the scenario spent.

- The blip makes a naive "more than 1% errors" alert fire; the burn-rate rules ignore it (0.2% of budget).
- The full outage pages in 1 minute.
- 2% errors pages after 44 minutes: slower than naive, on purpose.
- 0.8% errors never trips the naive threshold, yet spends 13.3%. The 6-hour rule catches it.
- 0.15% for four days only opens a ticket. That is correct: fix it this week, do not wake anyone.
- The 3-hour case spent 8.3% and left **no ticket**, because the 3-day average never reached 1. Alerts do not replace a weekly budget review.

This is a model with uniform traffic. Real detection also includes scrape and rule-evaluation delay.

### 3.5 Low traffic

At 3 a.m. this product may serve a few requests a minute, so one failure can look like a huge burn rate. The workbook's options include synthetic traffic (probes of real journeys), grouping related services, client-side retries, a lower SLO or a longer window. A minimum event count is a further common practice. Synthetic success can hide real failures, so keep the two visible separately.

## 4. Implementation: a business SLI in SQL

```sql
CREATE TABLE reminders (id int, due_at timestamptz, sent_at timestamptz);
INSERT INTO reminders VALUES
 (1, now() - interval '2 hours', now() - interval '2 hours' + interval '40 seconds'),
 (2, now() - interval '1 hour',  now() - interval '1 hour'  + interval '9 minutes'),
 (3, now() - interval '30 minutes', NULL),
 (4, now() - interval '1 minute', NULL);
SELECT count(*) FILTER (WHERE sent_at <= due_at + interval '5 minutes') AS good,
       count(*) AS eligible,
       round(100.0 * count(*) FILTER (WHERE sent_at <= due_at + interval '5 minutes') / nullif(count(*), 0), 1) AS sli_percent
FROM reminders
WHERE due_at >  now() - interval '30 days'
  AND due_at <= now() - interval '5 minutes';
```

Result on PostgreSQL 16:

```
 good | eligible | sli_percent 
------+----------+-------------
    1 |        3 |        33.3
(1 row)
```

Three reminders are old enough to judge and one was on time. Reminder 4 is not yet eligible; reminder 3 was never sent and still counts as bad. Filtering on `sent_at` instead would silently drop the failures that matter most.

In the API, the request SLI is two counters (`eligible_total`, `good_total`) incremented in a NestJS interceptor, with route labels only. Count at the load balancer too, to see requests that never reached Node. This interceptor is not written or run here.

## 5. Alert design and on-call

A page must be **urgent, actionable and about user impact** (or an imminent threat to it, such as a disk that fills in two hours). Causes like CPU belong on dashboards.

Every page needs: what is affected, the burn rate, a dashboard link and a runbook with a first safe action (roll back, disable a flag, shed load).

On-call needs a primary, a secondary, an escalation time, a handover note, compensation and recovery time. If a page needs no action, fix or delete it. A single person on call for ever is a single point of failure.

### Incident roles

| Role | Does |
|---|---|
| Incident commander | decides, coordinates, delegates |
| Operations | is the one changing production |
| Communications | updates clinics and the company at set times |
| Scribe | records the timeline |

In a three-person team one person may hold several, but name the commander out loud. **Mitigate first, diagnose second**: rolling back beats finding the bug while clinics cannot book.

## 6. Postmortems

Blameless means assuming people acted reasonably on what they knew, and asking why the system let that action cause harm. It does not mean no accountability: actions have owners and dates.

```markdown
# Incident: reminders delayed (date)
Impact: who, how many, how long, budget spent
Detection: what told us, and how long after it started
Timeline: facts with times
Contributing factors: several, not one "root cause"
What went well / badly / where we were lucky
Actions: owner, date, type (prevent, detect, mitigate), tracked to closure
```

"Human error" is where the analysis starts. "Be more careful" is not an action.

### Error budget policy

Agree it in advance, with product. Example: above 50% remaining, normal releases; under 25%, riskier changes need review; exhausted, only reliability and security fixes until recovery; one incident taking over 20% requires a postmortem. The numbers are a team decision. Google publishes an [example policy](https://sre.google/workbook/error-budget-policy/).

## 7. Failure scenario

The SMS provider fails for 6 hours. The API SLO is perfect. The reminder SLO burns through its month. Who is paged? What can they do, if the cause is external? (Fail over to a second provider, send email, pause and replay, tell clinics.) If there is nothing to do, the design is the action item. A provider outage still counts against your user-facing SLO.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Stricter SLO | better experience | slower delivery, cost, more pages |
| Short windows | fast detection | false alarms |
| Long windows | precision | slow detection and reset |
| Server-side SLI | easy, detailed | misses network and total outage |
| Client-side SLI | real experience | noise you cannot control |

## 9. Common mistakes

1. An SLO nobody acts on.
2. Dozens of SLOs per service.
3. Targets copied from a cloud vendor's SLA.
4. Averaging latency into the SLI.
5. Paging on every cause.
6. Excluding "not our fault" errors until the graph is green.
7. Postmortem actions with no owner.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For 99.5% over 30 days, compute the allowed downtime, the budget used by 1 hour at burn rate 10, and the time to exhaust the budget at that rate.

**Level 2.** Run the simulation. Remove the short windows and find how long each alert keeps firing after the outage ends.

**Level 3.** Add a minimum-event condition and simulate 3 requests a minute at night with one failure. Choose the threshold and say what you might now miss.

**Level 4.** Write SLOs, alert rules, an error budget policy and the postmortem for this incident: a migration locks the appointments table for 12 minutes at 9 a.m. (580 RPS peak). State every assumption.

## 11. System design questions

1. How would you set SLOs for a brand-new service with no history?
2. One large clinic is broken while the global SLI is green. How do you see and alert on it without a label per clinic on every metric?
3. What SLO can a service promise if it calls two dependencies in series, each at 99.9%?

## 12. Interview preparation

- "Difference between SLI, SLO and SLA?" Give one example of each for the same journey.
- "How would you reduce alert fatigue?" Page on symptoms, use burn rate, delete non-actionable alerts, review pages weekly.
- "Tell me about an incident." Impact, detection, mitigation, contributing factors, what changed. Say "we" honestly and name your part.

Senior answers connect the number to a decision: what the team does differently when it is missed.

## 13. Key takeaways

- An SLI is good over eligible, measured near the user.
- The error budget is permission to take risk, with a limit.
- Alert on how fast the budget burns; pair long and short windows.
- Mitigate first; learn afterwards without blame.
- Watch outcomes, such as reminders on time, not only HTTP.

## References

- [SRE book: Service level objectives](https://sre.google/sre-book/service-level-objectives/)
- [SRE workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)
- [SRE workbook: Error budget policy](https://sre.google/workbook/error-budget-policy/)
- [SRE book: Managing incidents](https://sre.google/sre-book/managing-incidents/)
- [SRE book: Postmortem culture](https://sre.google/sre-book/postmortem-culture/)

**Source types:** SLOs, burn-rate alerting and blameless postmortems are industry conventions, here largely as Google describes them; the SLO targets, traffic and policy thresholds are assumptions; the simulation and SQL results were run.

**Next:** Lesson 69 — Threat modeling, attack surfaces and defense in depth.
