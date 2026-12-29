---
layout: default
title: "Lesson 78 — Services, ingress, probes, resources, autoscaling and alternatives"
---
# Lesson 78 — Services, ingress, probes, resources, autoscaling and alternatives

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 77](77_kubernetes_core.md)

**Phase:** 8 · **Prerequisites:** Lessons 37, 77 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What does a controller compare?
2. By what does the scheduler place a pod?
3. Why does adding application instances sometimes hurt the database?

<details markdown="1"><summary>Answers</summary>

1. Desired state with observed state.
2. Resource requests and constraints, not live usage.
3. Each instance has its own connection pool; connections multiply.
</details>

## 1. Learning objectives

You will be able to:

- follow a request from the internet to a pod;
- write probes that help instead of causing outages;
- set requests and limits and read their consequences;
- predict how an autoscaler behaves in a sudden peak;
- decide whether Kubernetes is justified.

## 2. Context and intuition

Pods come and go with new addresses. Something stable must stand in front, only healthy pods must receive traffic, and capacity should follow demand. Each mechanism is a feedback loop, and feedback loops have **delays**. Most surprises come from the delay.

## 3. Technical foundations

### 3.1 The path of a request

```mermaid
flowchart LR
  C[Client] --> D[DNS] --> LB[Cloud load balancer]
  LB --> GW[Gateway or Ingress controller<br/>TLS, host and path routing]
  GW --> S[Service: stable name]
  S --> P1[Ready pod]
  S --> P2[Ready pod]
  S -. excluded .-> P3[Unready pod]
```

A **Service** gives a stable virtual address and DNS name and selects pods by label. `ClusterIP` is internal; `LoadBalancer` asks the provider for an external one.

For HTTP routing there are two APIs. **Ingress** remains but is frozen. **Gateway API** is its successor, separating the platform's gateway from application routes. Either needs a controller. The popular community **ingress-nginx** controller was [retired in March 2026](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/), so do not start new work from older tutorials that install it.

With long-lived connections (HTTP/2, gRPC, WebSocket), balancing per **connection** can pin load to old pods (Lesson 38).

### 3.2 Probes

| Probe | Question | On failure |
|---|---|---|
| Startup | has it finished starting? | holds the other probes; restarts if it never succeeds |
| Readiness | should it get traffic now? | removed from the Service |
| Liveness | is it stuck beyond repair? | container restarted |

Rules:

- Liveness checks **only the process**. If it checks the database, a database outage restarts every pod and adds a reconnect storm.
- Readiness may check what this instance needs to serve, but a shared dependency makes **all** pods unready at once. Often it is better to stay ready and return a clear error or degraded response.
- No liveness probe is better than a wrong one.
- On shutdown, traffic removal is asynchronous. Keep serving briefly after SIGTERM, then drain.

### 3.3 Resources

CPU is compressible (throttled); memory is not (killed). Requests also decide eviction order through quality-of-service classes. A common starting point, to be replaced by measurements: request typical CPU and peak memory, set a memory limit, and be careful with CPU limits on latency-sensitive services.

### 3.4 Autoscaling

The Horizontal Pod Autoscaler computes, per the [documentation](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/):

`desired = ceil(current × currentMetric / targetMetric)`

It ignores ratios within 10% of 1 by default and, by default, waits out a 5-minute window before scaling down. CPU utilization is relative to the **request**.

| Autoscaler | Changes |
|---|---|
| HPA | number of pods |
| VPA | requests of pods |
| Cluster or node autoscaler | number of nodes |
| KEDA (add-on) | pods from event sources, such as queue length |

Scale workers on **oldest message age** or backlog per worker rather than CPU when they mostly wait on I/O.

## 4. Implementation lab

A simplified simulation: load jumps from 100 to 580 RPS; one pod serves 50 RPS at full CPU request; a new pod needs 60 s.

```js
// HPA core rule on a toy workload. One step = 15 s. All figures are assumptions.
const PER_POD = 50;                        // RPS one pod can serve at 100% of its CPU request
const TARGET = 0.6, MIN = 3, MAX = 20, STARTUP = 4, WINDOW = 20;   // 60 s to become ready, 5 min down-window
const load = (t) => (t < 8 ? 100 : 580);   // step to the peak after 2 minutes
function run(label, min) {
  let ready = min, starting = [], history = [], dropped = 0, offered = 0, peak = min;
  const log = [];
  for (let t = 0; t < 48; t++) {
    ready += starting.filter((s) => s === t).length;
    starting = starting.filter((s) => s > t);
    const rps = load(t), util = Math.min(rps / (ready * PER_POD), 1);
    offered += rps * 15; dropped += Math.max(0, rps - ready * PER_POD) * 15;
    const ratio = util / TARGET;
    let want = Math.abs(ratio - 1) <= 0.1 ? ready : Math.ceil(ready * ratio);
    want = Math.min(MAX, Math.max(min, want));
    history.push(want); if (history.length > WINDOW) history.shift();
    const total = ready + starting.length;
    if (want > total) for (let i = total; i < want; i++) starting.push(t + STARTUP);
    else if (Math.max(...history) < ready) ready = Math.max(...history);
    peak = Math.max(peak, ready);
    if (t % 4 === 0 && t >= 8 && t <= 24) log.push(`t=${t * 15}s ready=${ready} starting=${starting.length} util=${Math.round(util * 100)}%`);
  }
  console.log(`# ${label}\n${log.join('\n')}\nrequests over capacity: ${(100 * dropped / offered).toFixed(1)}%  peak pods: ${peak}\n`);
}
run('minReplicas 3', 3);
run('minReplicas 10', 10);
```

Output:

```
# minReplicas 3
t=120s ready=4 starting=3 util=100%
t=180s ready=7 starting=5 util=100%
t=240s ready=12 starting=8 util=97%
t=300s ready=20 starting=0 util=58%
t=360s ready=20 starting=0 util=58%
requests over capacity: 10.2%  peak pods: 20

# minReplicas 10
t=120s ready=10 starting=7 util=100%
t=180s ready=17 starting=3 util=68%
t=240s ready=20 starting=0 util=58%
t=300s ready=20 starting=0 util=58%
t=360s ready=20 starting=0 util=58%
requests over capacity: 1.3%  peak pods: 20
```

Read it:

- From a floor of 3, about 10% of requests in the 12-minute run exceeded capacity, and the fleet grew to 20 pods: 580 / (50 × 0.6) ≈ 19.3 are needed to hold the 60% target, although 12 would cover raw demand with no headroom.
- CPU pinned at 100% hides the true demand, so the autoscaler climbs in steps.
- A floor of 10 cut the excess to 1.3%, at the price of idle pods all night.
- A known 9 a.m. peak is better handled by **scheduled** pre-scaling.

The model assumes new nodes are always available, ignores queueing and retries, and treats starting pods more crudely than the real controller, which adjusts for unready pods. Use it for the shape, not the numbers.

### Manifests (parsed, not applied)

```yaml
apiVersion: v1
kind: Service
metadata: { name: api }
spec:
  selector: { app: api }
  ports: [{ port: 80, targetPort: 3000 }]
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: api }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 60 }
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: api }
spec:
  minAvailable: 2
  selector: { matchLabels: { app: api } }
```

Note `maxReplicas: 12`. With a pool of 10 connections per pod, 12 pods open up to 120 connections, plus surge pods during a rollout. Derive the maximum from the database, not from hope (Lesson 36).

### In NestJS (not run)

Expose `/live` (returns 200 if the event loop answers) and `/ready` (fails during shutdown and while required setup is incomplete), for example with `@nestjs/terminus`.

## 5. Failure scenario: the liveness cascade

```mermaid
sequenceDiagram
  participant K as kubelet
  participant A as API pods
  participant DB as PostgreSQL
  DB--xA: slow for 40 s
  K->>A: liveness (queries DB)
  A--xK: timeout
  K->>A: restart all pods
  A->>DB: all reconnect at once
  Note over DB: slower still, probes fail again
```

A short slowdown becomes a restart loop. Fix: a process-only liveness check, sensible timeouts and failure thresholds, and breakers in the app (Lesson 65).

## 6. Do you need Kubernetes?

| Option | Fits when | Gives up |
|---|---|---|
| PaaS or managed containers (Cloud Run, ECS with Fargate, App Runner-style services) | few services, small team | some control, portability |
| Functions | spiky, short, event-driven work | long connections, runtime control; cold starts |
| One or two VMs with Compose | low scale, tolerant of downtime | healing across hosts |
| Kubernetes | many services and teams, custom scheduling, a platform owner | simplicity |

For the booking SaaS (one API, a few workers, 580 RPS peak, small team), I would choose managed containers. Reconsider when several teams need a shared platform. This is judgment, not a rule, and the service list and limits of each provider change.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Higher minimum replicas | absorbs spikes | idle cost |
| Lower utilization target | headroom | more pods |
| CPU limit | predictable sharing | throttling and tail latency |
| Service mesh | mTLS, traffic policy, telemetry | another system, latency, expertise |

## 8. Common mistakes

1. Liveness depending on other services.
2. Autoscaling without requests.
3. `maxReplicas` beyond what the database accepts.
4. Scaling I/O workers on CPU.
5. Expecting autoscaling to absorb an instant spike.
6. Adopting a mesh or Kubernetes to solve a problem you do not have.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** With 4 pods at 90% CPU and a target of 60%, what does the HPA request? And at 63%?

**Level 2.** Run the simulation. Change startup to 15 s and then 3 minutes.

**Level 3.** Write probes and shutdown handling for your API. Test by stopping the database for one minute.

**Level 4.** Write a one-page decision record: Kubernetes or managed containers for this product. Include team time, cost assumptions, exit path and what would change your mind.

## 10. System design questions

1. Traffic triples in 30 seconds at 9 a.m. every Monday. What do you do?
2. How do you deploy the chat gateway of Lesson 73 without a reconnect storm?
3. Which metric scales the reminder workers?

## 11. Interview preparation

- "Liveness versus readiness?" Include what goes wrong when confused.
- "Why did autoscaling not save us?" Detection delay, startup, node capacity, downstream limit.
- "Would you use Kubernetes here?" Ask about services, team and constraints before answering.

## 12. Key takeaways

- Only ready pods get traffic; make readiness honest.
- Restart is a strong medicine.
- Autoscaling reacts with a delay; keep headroom for it.
- Choose the smallest platform that meets the need.

## References

- [Kubernetes: Services](https://kubernetes.io/docs/concepts/services-networking/service/)
- [Gateway API](https://gateway-api.sigs.k8s.io/)
- [Ingress NGINX retirement](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/)
- [Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)

**Source types:** behavior and defaults are Kubernetes-specific and can change by version; platform advice is judgment; traffic figures are assumptions; the simulation was run, the manifests were only parsed.

**Next:** Lesson 79 — Service models, regions, AZs, VPCs, subnets, security groups and IAM.
