---
layout: default
title: "Lesson 87 — Sidecar, ambassador, anti-corruption layer, Strangler Fig, gateway and BFF"
---
# Lesson 87 — Sidecar, ambassador, anti-corruption layer, Strangler Fig, gateway and BFF

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 86](86_antipatterns_and_migration.md)

**Phase:** 9 · **Prerequisites:** Lessons 22, 85 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What is an adapter in ports and adapters?
2. What makes a migration slice finished?
3. Why pass a deadline downstream?

<details markdown="1"><summary>Answers</summary>

1. Code that translates between your port and a concrete technology.
2. All traffic moved and the old code and data path removed.
3. So no one works on a request the caller has abandoned.
</details>

## 1. Learning objectives

You will be able to:

- recognize each pattern from its problem;
- protect a new model from a legacy one;
- route traffic gradually from old to new;
- choose between one gateway and BFFs;
- name what each pattern adds that can fail.

## 2. Context and intuition

All six put something **between** two parties. What differs is why.

| Pattern | Sits where | Solves |
|---|---|---|
| [Sidecar](https://learn.microsoft.com/azure/architecture/patterns/sidecar) | beside an app instance | shared concern without changing the app |
| [Ambassador](https://learn.microsoft.com/azure/architecture/patterns/ambassador) | beside the app, outbound | connection, retry, TLS to remote services |
| [Anti-corruption layer](https://learn.microsoft.com/azure/architecture/patterns/anti-corruption-layer) | between two models | legacy concepts leaking in |
| [Strangler Fig](https://learn.microsoft.com/azure/architecture/patterns/strangler-fig) | in front of old and new | gradual replacement |
| [API gateway](https://learn.microsoft.com/azure/architecture/patterns/gateway-routing) | edge | one entry, routing and common policy |
| [BFF](https://samnewman.io/patterns/architectural/bff/) | per client type | client-specific shaping |

A BFF is familiar ground: Next.js route handlers or server components that compose APIs for one web app play that role.

## 3. How they fit

```mermaid
flowchart LR
  W[Web] --> BW[Web BFF]
  M[Mobile] --> BM[Mobile BFF]
  BW --> GW[Gateway or facade]
  BM --> GW
  GW -- not migrated --> ACL[Anti-corruption layer] --> L[Legacy billing]
  GW -- migrated --> N[New billing]
  N --> SC[Sidecar: telemetry] --> O[(Collector)]
```

**Why.** Each client gets the shape it needs; the facade moves traffic without client changes; the ACL keeps legacy names out of new code. **Failure points:** the facade is in every request, translation errors, a slow sidecar, and two sources of truth for data.

### 3.1 Sidecar and ambassador

In Kubernetes, a sidecar shares the pod's network and can share volumes. [Native sidecar containers](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/) are init containers with `restartPolicy: Always`, which start before the app and stay running. Each sidecar costs memory and CPU **per instance**: 50 MB across 200 pods is about 10 GB.

### 3.2 Gateway and BFF

A gateway handles coarse policy: TLS, routing, rate limits, token validation. Services still authorize. Business rules in the gateway turn it into a second monolith. A BFF belongs to the client team.

### 3.3 Strangler Fig

Put a facade in front, move one slice at a time, then delete the old part. **Routing is the easy half; data is the hard half.** Choose who owns writes for each slice and do not let both write freely.

## 4. Implementation lab

Real HTTP servers on localhost. It demonstrates reads only.

```js
import http from 'node:http';
import { createHash } from 'node:crypto';
const serve = (fn) => new Promise((ok) => {
  const s = http.createServer(async (req, res) => {
    try { res.end(JSON.stringify(await fn(new URL(req.url, 'http://x'), req))); }
    catch { res.writeHead(502).end(JSON.stringify({ error: 'upstream failed' })); }
  });
  s.listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}` }));
});
const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(200) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

// Legacy system, with its own vocabulary
const legacy = await serve((u) => ({ APPT_NO: Number(u.searchParams.get('id')), ST: 'C',
  FEE: u.searchParams.get('id') === '3' ? '80000.50' : '80000.00' }));
// New service: has a rounding difference, and can be switched off
let newUp = true;
const modern = await serve((u) => {
  if (!newUp) throw new Error('down');
  const id = Number(u.searchParams.get('id'));
  return { id, status: 'completed', feeMinor: id === 3 ? 8000000 : 8000000 };
});

// Anti-corruption layer: the only code that knows legacy names
const STATUS = { C: 'completed', X: 'cancelled' };
const translate = (l) => {
  if (!STATUS[l.ST]) throw new Error(`unknown legacy status ${l.ST}`);
  return { id: l.APPT_NO, status: STATUS[l.ST], feeMinor: Math.round(Number(l.FEE) * 100) };
};

let percent = 0;
const mismatches = [], served = { legacy: 0, new: 0 };
const bucket = (clinic) => createHash('sha256').update(`billing:${clinic}`).digest().readUInt32BE(0) % 100;

const facade = await serve(async (u) => {
  const q = u.search;
  if (bucket(u.searchParams.get('clinic')) < percent) { served.new++; return get(modern.url + q); }
  const answer = translate(await get(legacy.url + q));
  served.legacy++;
  // shadow read: compare, never affect the answer (awaited here to keep the lab deterministic)
  try {
    const other = await get(modern.url + q);
    if (JSON.stringify(other) !== JSON.stringify(answer)) mismatches.push({ id: answer.id, old: answer.feeMinor, new: other.feeMinor });
  } catch { mismatches.push({ id: answer.id, error: 'new service unavailable' }); }
  return answer;
});

const run = async (label) => {
  served.legacy = served.new = 0; mismatches.length = 0;
  let errors = 0;
  for (let clinic = 1; clinic <= 100; clinic++) {
    const r = await fetch(`${facade.url}/appointment?id=${clinic % 5}&clinic=${clinic}`);
    if (!r.ok) errors++;
    await r.arrayBuffer();
  }
  console.log(label.padEnd(24), `legacy=${served.legacy} new=${served.new} errors=${errors} mismatches=${mismatches.length}`,
    mismatches.length ? JSON.stringify(mismatches[0]) : '');
};
await run('0%, shadow only');
percent = 20; await run('20% to new');
newUp = false; await run('20%, new is down');
percent = 0; await run('rolled back to 0%');
for (const x of [legacy, modern, facade]) x.s.close();
```

Output:

```
0%, shadow only          legacy=100 new=0 errors=0 mismatches=20 {"id":3,"old":8000050,"new":8000000}
20% to new               legacy=85 new=15 errors=0 mismatches=17 {"id":3,"old":8000050,"new":8000000}
20%, new is down         legacy=85 new=15 errors=15 mismatches=85 {"id":1,"error":"new service unavailable"}
rolled back to 0%        legacy=100 new=0 errors=0 mismatches=100 {"id":1,"error":"new service unavailable"}
```

Read it:

- Shadow comparison found a rounding difference before any user saw the new service: the legacy fee `80000.50` against `80000.00`.
- The team still raised traffic to 20% in the script, which is the mistake. **A mismatch should block the increase.**
- With the new service down, the routed clinics got errors. Decide in advance whether reads may fall back.
- After rollback, shadow calls kept failing. Shadowing needs its own switch, and in production it must not add latency (do it asynchronously).

Never shadow writes or external effects without isolating them, or a patient is charged or messaged twice.

## 5. A gateway route in NestJS (not run)

```ts
@Get('appointments/:id')
get(@Param('id') id: string, @CurrentTenant() tenant: Tenant) {
  return this.flags.useNewBilling(tenant.id)
    ? this.newBilling.find(tenant.id, id)
    : this.legacyBillingAcl.find(tenant.id, id); // returns the same domain type
}
```

## 6. Failure scenario: the gateway that knows everything

Teams add discounts, validation and workflows to the gateway because it is convenient. Every release needs it, and one bad rule stops all traffic. Move rules back to their owners; keep the gateway boring, redundant and well observed.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Sidecar over library | language independent, separate updates | resources, another process |
| One gateway | one place for policy | bottleneck and shared change |
| BFF per client | fit for each client | duplicated logic |
| ACL | clean new model | mapping to maintain |
| Strangler | reversible replacement | temporary double system |

## 8. Production considerations and common mistakes

- Set timeouts at each layer consistently; the outer one must not be shorter than the work below without cancellation.
- Make unknown legacy values fail loudly.
- Version and test translation mappings.
- Mistakes: a mesh or sidecar for one service; BFFs with domain rules; an ACL that leaks legacy codes; a strangler facade that is never removed.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Name the pattern for three integrations you have built.

**Level 2.** Fix the rounding difference and make the script refuse to raise traffic while mismatches exist.

**Level 3.** Add writes: decide the owner, synchronization and rollback.

**Level 4.** Plan strangling a legacy clinic system you cannot modify, with data migration and exit criteria.

## 10. System design questions

1. Gateway or BFF for a web app, a mobile app and partners?
2. How do you stop the facade becoming permanent?
3. What would you not put in a sidecar?

## 11. Interview preparation

Name the problem first, then the pattern. Say what it costs and what breaks if it is down. Pattern names alone earn little.

## 12. Key takeaways

- Choose by the problem, not the shape.
- Translate at the boundary.
- Move gradually, compare, then delete.
- Intermediaries are dependencies.

## References

- [Azure Architecture Center: cloud design patterns](https://learn.microsoft.com/azure/architecture/patterns/)
- [Sam Newman: Backends For Frontends](https://samnewman.io/patterns/architectural/bff/)
- [Martin Fowler: Strangler Fig Application](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [Kubernetes sidecar containers](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/)

**Source types:** pattern names are established industry catalog entries; Kubernetes sidecar behavior is version-dependent; the memory figure is an assumption; the lab was run; the NestJS code was not.

**Next:** Lesson 88 — Repository, Unit of Work, materialized views, fan-out/fan-in and scatter-gather.
