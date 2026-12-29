---
layout: default
title: "Lesson 77 — Kubernetes control plane, pods, deployments, jobs and stateful sets"
---
# Lesson 77 — Kubernetes control plane, pods, deployments, jobs and stateful sets

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 76](76_containers_docker.md)

**Phase:** 8 · **Prerequisites:** Lessons 49, 76 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What is a container?
2. Why does a Raft cluster of three tolerate one failure?
3. What happens if PID 1 ignores SIGTERM during a stop?

<details markdown="1"><summary>Answers</summary>

1. A process with a restricted view and limited resources on a shared kernel.
2. Two of three still form a majority.
3. It is killed after the grace period.
</details>

## 1. Learning objectives

You will be able to:

- explain reconciliation and why Kubernetes is declarative;
- name the control plane parts and what fails without each;
- choose among Deployment, StatefulSet, Job, CronJob and DaemonSet;
- predict rollout and rollback behavior;
- say what Kubernetes does **not** guarantee.

## 2. Context and intuition

Compose starts containers on one host. If that host dies, nothing moves them. Kubernetes manages containers across machines from a description of what you **want**. Controllers keep comparing that with what **is** and act on the difference.

A frontend analogy, with limits: you declare UI state and React reconciles the DOM. Kubernetes does this continuously, against machines that fail on their own, and convergence takes time.

It is **level-triggered**: a controller acts on the current difference, so a missed event is repaired on the next look. You saw the same idea in the reconciler of Lesson 74.

## 3. Technical foundations

### 3.1 Architecture

```mermaid
flowchart TB
  U[kubectl, CI, GitOps] --> API[API server<br/>authenticate, authorize, validate]
  API <--> E[(etcd<br/>Raft store)]
  S[Scheduler] <--> API
  CM[Controller manager] <--> API
  subgraph Node["Worker node (many)"]
    KL[kubelet] --> RT[Container runtime] --> P[Pods]
    KP[Service routing]
  end
  KL <--> API
```

| Part | Responsibility | If it is down |
|---|---|---|
| API server | the only door to cluster state | no changes; running pods keep running |
| etcd | stores state with consensus | losing quorum stops changes; back it up |
| Scheduler | picks a node for each new pod | new pods stay Pending |
| Controllers | reconcile objects | no self-healing or rollouts |
| kubelet | runs and probes pods on its node | node goes NotReady; pods are later replaced elsewhere |

The control plane can fail while traffic continues, but you lose the ability to repair. Managed services (EKS, GKE, AKS) run the control plane; the workloads, their configuration and upgrades of much else remain yours.

### 3.2 Objects

A **Pod** is one or more containers sharing a network address and optionally volumes, scheduled together. It is disposable: a replacement is a **new** pod with a new name and usually a new IP. Do not create bare pods for services.

| Controller | For | Note |
|---|---|---|
| Deployment (via ReplicaSet) | stateless services | your API and most workers |
| StatefulSet | stable names, order and per-replica volumes | databases, brokers |
| Job | work that must finish | retries, so make it idempotent |
| CronJob | scheduled Jobs | a run can be missed or happen more than once |
| DaemonSet | one per node | log and metric agents |

A **StatefulSet does not make a database replicated or safe**. It gives identity and storage. Replication, failover and backup come from the software or an **operator** (a controller with domain knowledge). For a small team, a managed database is usually the better choice.

Configuration goes in ConfigMaps and Secrets. A Secret is base64-encoded, which is not encryption; enable encryption at rest and restrict access.

### 3.3 From apply to running

```mermaid
sequenceDiagram
  participant CI
  participant API as API server
  participant C as Controllers
  participant S as Scheduler
  participant K as kubelet
  CI->>API: apply Deployment (3 replicas)
  C->>API: create ReplicaSet, then Pods
  S->>API: bind each Pod to a node
  K->>API: watch: pod assigned to me
  K->>K: pull image, start container
  K->>API: report ready when the probe passes
```

No component calls the next one directly; each watches the API and writes its result.

### 3.4 Requests and limits

The scheduler places pods by **requests**, not by actual use. Set them too low and nodes are overcommitted; too high and you pay for idle machines. Exceeding a memory limit kills the container; a CPU limit throttles (Lesson 76). Under node pressure, pods can be evicted. Lesson 78 covers probes and autoscaling.

## 4. Implementation lab

No cluster was available here, so the lab is a **toy model** of one control loop. It is not Kubernetes code and omits ReplicaSets, the API server and timing.

```js
// A toy control loop: compare desired state with observed state, act on the difference.
let desired = { version: 'v1', replicas: 3 }, pods = [], nextId = 1;
const create = () => pods.push({ name: `api-${desired.version}-${nextId++}`, version: desired.version, ready: false });
function reconcile() {
  const current = pods.filter((p) => p.version === desired.version);
  const old = pods.filter((p) => p.version !== desired.version);
  const maxSurge = 1, maxUnavailable = 0;
  if (current.length < desired.replicas && pods.length < desired.replicas + maxSurge) return create(), 'create';
  // an unready old pod adds no capacity, so it can always go; a ready one only if enough remain
  const spare = pods.filter((p) => p.ready).length > desired.replicas - maxUnavailable;
  const victim = old.find((p) => !p.ready) ?? (spare ? old[0] : undefined);
  if (victim) {
    pods = pods.filter((p) => p !== victim); return `delete ${victim.name}`;
  }
  return 'wait';
}
const becomeReady = (healthy) => pods.forEach((p) => { if (healthy(p)) p.ready = true; });
const state = () => pods.map((p) => `${p.name}${p.ready ? '' : '(not ready)'}`).join(' ');
function converge(label, healthy = () => true, steps = 12) {
  console.log(`\n# ${label}`);
  let quiet = 0;
  for (let i = 0; i < steps && quiet < 2; i++) {
    const action = reconcile();
    quiet = action === 'wait' ? quiet + 1 : 0;
    console.log(`${String(action).padEnd(18)} ${state()}`);
    becomeReady(healthy);
  }
}
converge('start with 3 replicas');
pods.splice(1, 1); converge('a pod disappears');
desired = { version: 'v2', replicas: 3 }; converge('rollout of v2');
desired = { version: 'v3', replicas: 3 }; converge('rollout of v3, which never becomes ready', (p) => p.version !== 'v3');
desired = { version: 'v2', replicas: 3 }; converge('roll back to v2');
```

Output:

```

# start with 3 replicas
create             api-v1-1(not ready)
create             api-v1-1 api-v1-2(not ready)
create             api-v1-1 api-v1-2 api-v1-3(not ready)
wait               api-v1-1 api-v1-2 api-v1-3
wait               api-v1-1 api-v1-2 api-v1-3

# a pod disappears
create             api-v1-1 api-v1-3 api-v1-4(not ready)
wait               api-v1-1 api-v1-3 api-v1-4
wait               api-v1-1 api-v1-3 api-v1-4

# rollout of v2
create             api-v1-1 api-v1-3 api-v1-4 api-v2-5(not ready)
delete api-v1-1    api-v1-3 api-v1-4 api-v2-5
create             api-v1-3 api-v1-4 api-v2-5 api-v2-6(not ready)
delete api-v1-3    api-v1-4 api-v2-5 api-v2-6
create             api-v1-4 api-v2-5 api-v2-6 api-v2-7(not ready)
delete api-v1-4    api-v2-5 api-v2-6 api-v2-7
wait               api-v2-5 api-v2-6 api-v2-7
wait               api-v2-5 api-v2-6 api-v2-7

# rollout of v3, which never becomes ready
create             api-v2-5 api-v2-6 api-v2-7 api-v3-8(not ready)
wait               api-v2-5 api-v2-6 api-v2-7 api-v3-8(not ready)
wait               api-v2-5 api-v2-6 api-v2-7 api-v3-8(not ready)

# roll back to v2
delete api-v3-8    api-v2-5 api-v2-6 api-v2-7
wait               api-v2-5 api-v2-6 api-v2-7
wait               api-v2-5 api-v2-6 api-v2-7
```

Read it:

- A lost pod is replaced without any "pod lost" event handler: the next comparison sees two instead of three.
- With `maxSurge: 1` and `maxUnavailable: 0`, a new pod must be ready before a ready old one is removed.
- The broken v3 **stalls**: three v2 pods keep serving and one v3 pod never becomes ready. A real Deployment reports a failed progress deadline but **does not roll back by itself**.
- Rollback is just a new desired state.
- Both versions ran together during the v2 rollout. APIs, events and database schema must tolerate that.

Readiness is the gate. A probe that always returns 200 would have replaced every v2 pod with the broken v3.

### Manifests

Parsed as YAML, **not applied to a cluster**. The image digest is a placeholder.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 3
  selector:
    matchLabels: { app: api }
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
  template:
    metadata:
      labels: { app: api }
    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: api
          image: registry.example.test/booking-api@sha256:<digest>
          ports: [{ containerPort: 3000 }]
          readinessProbe:
            httpGet: { path: /ready, port: 3000 }
          resources:
            requests: { cpu: 250m, memory: 256Mi }
            limits: { memory: 512Mi }
---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: reminder-sweep
spec:
  schedule: "*/5 * * * *"
  concurrencyPolicy: Forbid
  jobTemplate:
    spec:
      backoffLimit: 3
      activeDeadlineSeconds: 240
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: sweep
              image: registry.example.test/booking-api@sha256:<digest>
              command: ["node", "dist/sweep.js"]
```

`concurrencyPolicy: Forbid` avoids overlapping runs of this CronJob, but it is not an exactly-once guarantee; the sweep still needs idempotency. Try it locally with `kind` or `minikube`, then `kubectl get pods -w`, `kubectl describe pod`, `kubectl logs --previous` and `kubectl rollout undo deployment/api`.

As checked in December 2026, the newest minor release is [1.38, from 16 December 2026](https://kubernetes.io/releases/). Verify features against the version **your provider** runs.

## 5. Failure scenario: the node that vanished

A node loses network. Its three API pods were the only replicas, all on that node.

```mermaid
sequenceDiagram
  participant N as Node A (all 3 pods)
  participant CP as Control plane
  participant B as Node B
  N--xCP: heartbeats stop
  Note over CP: node marked NotReady
  Note over CP: waits before evicting, by default minutes
  CP->>B: replacement pods created
  B->>B: pull image, start, become ready
```

Self-healing is not instant, and here the service was down meanwhile. Fixes: spread replicas across nodes and zones with topology spread constraints, add a PodDisruptionBudget for **voluntary** disruptions (it does not stop crashes), and keep spare capacity.

For a StatefulSet pod the control plane is deliberately cautious: it cannot tell whether the unreachable node is still writing, so it does not simply start a second copy. That is Lesson 50's fencing problem.

## 6. Production considerations

- Use namespaces, RBAC and network policies (which need a network plugin that enforces them).
- Keep manifests in version control.
- Upgrade regularly; minor versions leave support and APIs are removed.
- Back up etcd or confirm your provider does, and back up persistent data separately.
- Watch restarts, Pending pods, rollout progress and node pressure.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Kubernetes | scheduling, healing, uniform deployment | a large system to learn and operate |
| Managed control plane | less operations | fee, provider limits, workloads still yours |
| Self-hosted stateful services | control, portability | backup, failover and upgrade work |

For your booking SaaS at 580 RPS peak, a managed container platform is likely enough. Lesson 78 makes that decision.

## 8. Common mistakes

1. Treating pods as long-lived servers.
2. No resource requests.
3. Readiness that checks nothing.
4. All replicas on one node.
5. Assuming a StatefulSet replicates data.
6. Non-idempotent Jobs.
7. Believing Secrets are encrypted by encoding.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For API, outbox relay, nightly report, log agent and PostgreSQL, choose the object and justify.

**Level 2.** Run the model. Set `maxSurge: 0`, `maxUnavailable: 1` and compare the rollout.

**Level 3.** On a local cluster, deploy an API, break the readiness probe in a new version and observe. Then roll back.

**Level 4.** Design the workloads for the booking SaaS: replicas, placement, requests, rollout settings, job semantics and what stays outside the cluster.

## 10. System design questions

1. What keeps working if the control plane is unavailable for an hour?
2. How do you run a database schema migration during a rolling update?
3. One consumer per partition is required. Which object and what protection?

## 11. Interview preparation

- "What happens when you apply a Deployment?" Walk the watch chain.
- "Deployment or StatefulSet?" Identity and storage needs, then who handles replication.
- "A pod is restarting. How do you debug?" Events, exit code, previous logs, probes, limits.

## 12. Key takeaways

- Desired state plus continuous reconciliation.
- Pods are replaceable; design for it.
- Healing takes time; redundancy covers the gap.
- Kubernetes schedules your software; it does not make it correct.

## References

- [Kubernetes: cluster architecture](https://kubernetes.io/docs/concepts/architecture/)
- [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/), [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/), [Jobs](https://kubernetes.io/docs/concepts/workloads/controllers/job/), [CronJobs](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/)
- [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)
- [Releases](https://kubernetes.io/releases/)

**Source types:** object behavior is Kubernetes-specific and version-dependent; managed-service boundaries are vendor-specific; the sizing advice is judgment; the lab is a simplified model that was run, the manifests were only parsed.

**Next:** Lesson 78 — Services, ingress, probes, resources, autoscaling and alternatives.
