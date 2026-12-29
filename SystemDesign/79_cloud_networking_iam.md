---
layout: default
title: "Lesson 79 — Service models, regions, AZs, VPCs, subnets, security groups and IAM"
---
# Lesson 79 — Service models, regions, AZs, VPCs, subnets, security groups and IAM

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 78](78_kubernetes_traffic_scaling.md)

**Phase:** 8 · **Prerequisites:** Lessons 10, 64 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What does `/24` mean?
2. Why deploy across two availability zones?
3. What is least privilege?

<details markdown="1"><summary>Answers</summary>

1. The first 24 bits are the network; 8 bits remain, 256 addresses.
2. So one zone failure does not take every replica.
3. Each identity gets only the permissions it needs.
</details>

## 1. Learning objectives

You will be able to:

- place responsibility correctly across IaaS, PaaS and SaaS;
- choose region and zone layout;
- design a VPC address plan and routing;
- restrict traffic with security groups;
- write narrow IAM permissions and predict how they are evaluated.

Examples use AWS names. Azure and Google Cloud have equivalents with real differences (Lesson 80).

## 2. Context and intuition

The cloud is someone else's computers offered through an API. A **VPC** is your private network inside it. **IAM** decides which identity may call which API. A mistake in either can expose everything, and neither is visible in application code.

| Model | You manage | Provider manages | Example |
|---|---|---|---|
| IaaS | OS, runtime, app, data | hardware, virtualization | EC2 |
| Managed container or PaaS | app, data, configuration | hosts, much of the runtime | ECS on Fargate, Cloud Run |
| Functions | code, data, configuration | scaling and runtime | Lambda |
| SaaS | configuration, users, your data's use | the application | Supabase's hosted platform sits between PaaS and SaaS |

Under **shared responsibility**, the provider secures the cloud; you secure what you put in it and how you configure it.

## 3. Technical foundations

### 3.1 Regions and zones

A **region** is a geographic area. An **availability zone** is one or more data centers with independent power and networking inside it. Zones are close enough for synchronous replication; regions are not without a latency cost (Lesson 66). Choose a region by user latency, data residency rules, required services and price. Some global control planes and services can still be shared failure points.

### 3.2 The network

```mermaid
flowchart TB
  I[Internet] --> IGW[Internet gateway]
  subgraph VPC["VPC 10.20.0.0/16"]
    subgraph Pub["Public subnets, two AZs"]
      LB[Load balancer]
      NAT[NAT gateway]
    end
    subgraph App["Private app subnets"]
      API[API tasks]
      W[Workers]
    end
    subgraph Data["Private data subnets, no internet route"]
      DB[(Primary and standby)]
    end
  end
  IGW --> LB --> API --> DB
  W --> DB
  API --> NAT
  W --> NAT --> IGW
  API -. VPC endpoint .-> S3[(Object storage)]
```

A subnet lives in one zone. It is **public** because its route table points to an internet gateway, not because of its name. Private subnets reach out through **NAT**, which allows outbound connections without accepting inbound ones. NAT costs money per hour and per byte; a **VPC endpoint** reaches some provider services without it.

A zonal NAT gateway in only one zone is a hidden single point of failure. AWS also offers a [regional mode](https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-amazon-vpc-regional-nat-gateway) that spans zones; check availability and price.

### 3.3 Security groups and network ACLs

| | Security group | Network ACL |
|---|---|---|
| Attached to | resources | subnets |
| State | stateful: replies are allowed | stateless: allow both directions |
| Rules | allow only | allow and deny, ordered |

Reference **groups** as sources ("database accepts 5432 from the API group") rather than IP addresses that change.

### 3.4 IAM

Principals (people, workloads) assume **roles** and receive temporary credentials. A policy states effect, actions, resources and conditions. Basic evaluation: **an explicit deny wins; otherwise an allow is needed; otherwise denied**. Real evaluation also involves organization policies, permission boundaries, session and resource policies, which can further restrict or, for some resource policies, grant access.

Give each workload its own role. No long-lived keys in code or CI; use workload identity federation for pipelines. Protect the account root identity with MFA and do not use it daily. Separate production and non-production into different accounts.

## 4. Implementation lab

A local model; no cloud account was used.

```js
import { BlockList } from 'node:net';
// 1. address plan
const size = (prefix) => 2 ** (32 - prefix);
const toIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
let next = (10 << 24) | (20 << 16);                          // VPC 10.20.0.0/16
const plan = [];
for (const [tier, prefix] of [['public', 24], ['app', 20], ['data', 24]])
  for (const az of ['a', 'b']) {
    next = Math.ceil(next / size(prefix)) * size(prefix);     // blocks must be aligned
    plan.push({ name: `${tier}-${az}`, cidr: `${toIp(next)}/${prefix}`, usable: size(prefix) - 5 });
    next += size(prefix);
  }
console.log(plan.map((s) => `${s.name.padEnd(9)} ${s.cidr.padEnd(15)} usable ${s.usable}`).join('\n'));

// 2. security groups: allow rules only; the source can be another group
const rules = { lb: [{ port: 443, from: 'internet' }], api: [{ port: 3000, from: 'lb' }],
  worker: [], db: [{ port: 5432, from: 'api' }, { port: 5432, from: 'worker' }] };
const reach = (from, to, port) => rules[to].some((r) => r.port === port && r.from === from);
console.log('');
for (const [f, t, p] of [['internet', 'lb', 443], ['internet', 'api', 3000], ['api', 'db', 5432], ['lb', 'db', 5432]])
  console.log(`${f} -> ${t}:${p}`.padEnd(24), reach(f, t, p) ? 'allow' : 'deny');

// 3. policy evaluation, simplified: explicit deny, then allow, otherwise implicit deny
const match = (pattern, value) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`).test(value);
const decide = (policies, action, resource) => {
  const hits = policies.filter((s) => match(s.action, action) && match(s.resource, resource));
  return hits.some((s) => s.effect === 'deny') ? 'explicit deny' : hits.some((s) => s.effect === 'allow') ? 'allow' : 'implicit deny';
};
const broad = [{ effect: 'allow', action: 's3:*', resource: '*' }];
const narrow = [{ effect: 'allow', action: 's3:GetObject', resource: 'files/ready/*' },
  { effect: 'allow', action: 's3:PutObject', resource: 'files/quarantine/*' }];
const guard = { effect: 'deny', action: 's3:DeleteObject', resource: 'backups/*' };
console.log('');
for (const [label, p] of [['broad', broad], ['narrow', narrow], ['broad + guard', [...broad, guard]]])
  console.log(label.padEnd(14), 'delete backup:', decide(p, 's3:DeleteObject', 'backups/2026-12.dump').padEnd(14), '| read file:', decide(p, 's3:GetObject', 'files/ready/r1'));
```

Output:

```
public-a  10.20.0.0/24    usable 251
public-b  10.20.1.0/24    usable 251
app-a     10.20.16.0/20   usable 4091
app-b     10.20.32.0/20   usable 4091
data-a    10.20.48.0/24   usable 251
data-b    10.20.49.0/24   usable 251

internet -> lb:443       allow
internet -> api:3000     deny
api -> db:5432           allow
lb -> db:5432            deny

broad          delete backup: allow          | read file: allow
narrow         delete backup: implicit deny  | read file: allow
broad + guard  delete backup: explicit deny  | read file: allow
```

Read it:

- Blocks must be aligned, so the `/20` starts at `.16.0`, leaving a gap. Plan room to grow and avoid ranges that overlap offices or other VPCs you may connect.
- AWS reserves five addresses per subnet, so a `/24` offers 251. Managed services and containers consume addresses faster than you expect.
- The database is reachable only from the API and workers. The rule model ignores direction, connection state and port ranges.
- `s3:*` on `*` allows deleting the backups. The narrow policy denies it by omission; the guard denies it even when someone later adds a broad allow. A guard in a policy the same identity can edit is not a guard.

The `files/ready/*` rule has no write permission: it enforces the fix from Lesson 74 at the platform level for this role, though the worker that promotes files needs its own narrow write.

## 5. Failure scenario: the temporary rule

An engineer opens 5432 to `0.0.0.0/0` to debug from home, on a database with a public address. It is never removed. Scanners find it; a reused password lets them in.

```mermaid
sequenceDiagram
  participant E as Engineer
  participant SG as Security group
  participant X as Scanner
  participant DB as Database
  E->>SG: allow 5432 from anywhere
  Note over SG: forgotten
  X->>DB: password attempts
  DB-->>X: authenticated
```

Controls: no public address on the database; access through a session service or VPN that logs; infrastructure as code so manual drift is detected (Lesson 81); a policy check that rejects open database ports; alerts on changes.

## 6. Production considerations

- Enable audit logging of API calls (CloudTrail) and protect the logs.
- Tag resources with owner and environment; set budgets and cost alerts.
- Check service quotas before a launch.
- Watch cross-zone, NAT and egress data charges.
- Test what happens when one zone is removed.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Two or three zones | availability | more resources, cross-zone traffic |
| Private subnets with NAT | smaller exposure | cost, another component |
| Separate accounts | blast-radius limits | more setup |
| Very narrow policies | containment | maintenance and slower changes |

## 8. Common mistakes

1. `*` actions on `*` resources "for now".
2. Access keys in repositories or images.
3. One NAT gateway or one zone without noticing.
4. A subnet too small for growth.
5. Assuming "private subnet" means secure.
6. Creating production by hand in a console.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** How many usable addresses are in a `/26` AWS subnet? Which of your components belong in public subnets?

**Level 2.** Extend the lab to reject any database rule whose source is the internet.

**Level 3.** Write the roles for API, scan worker, promotion step and CI deploy, listing actions and resources.

**Level 4.** Draw the full network and identity design for the booking SaaS in one region, two zones. State what fails if a zone, the NAT or the identity provider is lost.

## 10. System design questions

1. A customer requires data to stay in one country. What changes?
2. How does a third-party contractor get temporary, audited access?
3. Your NAT bill tripled. How do you find out why?

## 11. Interview preparation

- "What makes a subnet public?" The route to an internet gateway, plus an address to be reached on.
- "Security group or NACL?" Stateful versus stateless, resource versus subnet.
- "How do services authenticate to AWS?" Roles and temporary credentials.

## 12. Key takeaways

- You own your configuration.
- Public exposure should be a short, deliberate list.
- Identity is the main boundary in the cloud.
- Deny wins; nothing is allowed by default.

## References

- [AWS VPC user guide](https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html)
- [Subnet sizing](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)
- [IAM policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html)
- [AWS shared responsibility model](https://aws.amazon.com/compliance/shared-responsibility-model/)
- [Regional NAT gateway](https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-amazon-vpc-regional-nat-gateway)

**Source types:** AWS specifics are vendor behavior that changes; the layout advice is judgment; the lab is a simplified local model that was run.

**Next:** Lesson 80 — AWS compute, storage, data and messaging, with Azure and GCP equivalents.
