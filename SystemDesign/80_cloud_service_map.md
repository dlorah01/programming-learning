---
layout: default
title: "Lesson 80 — AWS compute, storage, data and messaging, with Azure and GCP equivalents"
---
# Lesson 80 — AWS compute, storage, data and messaging, with Azure and GCP equivalents

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 79](79_cloud_networking_iam.md)

**Phase:** 8 · **Prerequisites:** Lessons 55, 79 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. Queue versus publish/subscribe?
2. What makes a subnet public?
3. Why must a consumer be idempotent?

<details markdown="1"><summary>Answers</summary>

1. A queue gives each message to one of the competing consumers; pub/sub gives each subscriber a copy.
2. A route to an internet gateway.
3. Delivery can repeat.
</details>

## 1. Learning objectives

You will be able to:

- map a requirement to a category of managed service before naming a product;
- choose compute, storage, database and messaging on AWS;
- find the nearest Azure and Google Cloud service and say where "equivalent" misleads;
- check limits, lifecycle status and exit cost before committing.

## 2. Context and intuition

Do not memorize catalogs. Learn a method:

```mermaid
flowchart LR
  R[Requirement and numbers] --> C[Category<br/>e.g. durable work queue]
  C --> K[Constraints<br/>order, size, latency, residency]
  K --> S[Candidate service]
  S --> Q{Limits, price, status,<br/>team skill, exit?}
  Q -- no --> C
  Q -- yes --> D[Decision record]
```

A managed service removes some operations, not the responsibility for data modeling, access, cost or recovery.

## 3. The map

The rows are approximate. Semantics, limits and price differ.

| Need | AWS | Azure | Google Cloud |
|---|---|---|---|
| Virtual machines | EC2 | Virtual Machines | Compute Engine |
| Managed containers | ECS with Fargate | Container Apps | Cloud Run |
| Kubernetes | EKS | AKS | GKE |
| Functions | Lambda | Functions | Cloud Run functions |
| Object storage | S3 | Blob Storage | Cloud Storage |
| Block storage | EBS | Managed Disks | Persistent Disk, Hyperdisk |
| File shares | EFS | Azure Files | Filestore |
| PostgreSQL | RDS, Aurora | Azure Database for PostgreSQL | Cloud SQL, AlloyDB |
| Key-value or document | DynamoDB | Cosmos DB | Firestore, Bigtable |
| Cache | ElastiCache | Azure Managed Redis | Memorystore |
| Work queue | SQS | Service Bus queues, Queue Storage | Cloud Tasks, Pub/Sub |
| Fan-out and events | SNS, EventBridge | Service Bus topics, Event Grid | Pub/Sub, Eventarc |
| Event streaming | Kinesis, MSK | Event Hubs | Pub/Sub, Managed Service for Apache Kafka |
| Analytics warehouse | Redshift | Fabric, Synapse | BigQuery |
| Secrets and keys | Secrets Manager, KMS | Key Vault | Secret Manager, Cloud KMS |

### 3.1 Lifecycle status matters

- **AWS App Runner** is [closed to new customers since 30 April 2026](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html); AWS points to ECS Express Mode. Lesson 78 listed it as an option; do not start there.
- **Azure Cache for Redis** is [being retired](https://learn.microsoft.com/azure/azure-cache-for-redis/retirement-faq) in favor of Azure Managed Redis.

Tutorials and interview material lag behind. Check the official page before choosing.

### 3.2 Compute

Choose by duration, shape of load and control needed. Lambda suits short event work; one invocation runs at most 15 minutes, and concurrency is roughly **rate × duration**, which can overwhelm a relational database with connections. Containers suit steady services and long-lived connections. VMs suit special runtimes or full control.

### 3.3 Data

Start with PostgreSQL unless access patterns say otherwise. DynamoDB rewards knowing the queries in advance: partition key design is the architecture, and a hot key is a limit (Lesson 34). Multi-AZ is for availability; read replicas are for read scale; neither is a backup.

### 3.4 Messaging

| | SQS standard | SQS FIFO | SNS → SQS | EventBridge | Kinesis or Kafka |
|---|---|---|---|---|---|
| Shape | work queue | ordered per group | fan-out with durable queues | routing by event content | replayable log |
| Order | best effort | within message group | per queue type | not a general guarantee | within partition or shard |
| Duplicates | expect them | deduplication within a limited window | expect them | expect them | expect them on reprocessing |

SQS messages can be [up to 1 MiB](https://aws.amazon.com/about-aws/whats-new/2025/08/amazon-sqs-max-payload-size-1mib) since August 2025; older material says 256 KiB. Still prefer references for large payloads. The default visibility timeout is 30 seconds and the maximum 12 hours.

## 4. Implementation lab

A simplified, simulated visibility timeout. No AWS account was used.

```js
// A queue with a visibility timeout, the model behind SQS standard queues (simplified). Time is simulated.
function run(label, { visibility, work, idempotent, maxReceives = 3 }) {
  let msgs = [{ id: 'reminder-1', visibleAt: 0, receives: 0 }], dlq = [], sends = 0;
  const running = [], done = new Set();
  for (let t = 0; t <= 400; t++) {
    for (const job of running.filter((j) => j.end === t)) {
      if (!(idempotent && done.has(job.id))) sends++;
      done.add(job.id);
      msgs = msgs.filter((m) => !(m.id === job.id && m.receives === job.receipt));   // delete with a current receipt
    }
    for (const m of [...msgs].filter((m) => m.visibleAt <= t)) {
      if (m.receives >= maxReceives) { dlq.push(m.id); msgs = msgs.filter((x) => x !== m); continue; }
      m.receives++; m.visibleAt = t + visibility;
      running.push({ id: m.id, receipt: m.receives, end: t + work });
    }
  }
  console.log(label.padEnd(36), `deliveries=${running.length} sms=${sends} dlq=${dlq.length} left=${msgs.length}`);
}
run('work 10s, visibility 30s', { visibility: 30, work: 10 });
run('work 45s, visibility 30s', { visibility: 30, work: 45 });
run('work 45s, visibility 30s, dedupe', { visibility: 30, work: 45, idempotent: true });
run('work 45s, visibility 90s', { visibility: 90, work: 45 });
console.log('\nfunction concurrency at 580 req/s:', [0.1, 0.5, 2].map((s) => `${s}s -> ${Math.ceil(580 * s)}`).join(', '));
```

Output:

```
work 10s, visibility 30s             deliveries=1 sms=1 dlq=0 left=0
work 45s, visibility 30s             deliveries=3 sms=3 dlq=1 left=0
work 45s, visibility 30s, dedupe     deliveries=3 sms=1 dlq=1 left=0
work 45s, visibility 90s             deliveries=1 sms=1 dlq=0 left=0

function concurrency at 580 req/s: 0.1s -> 58, 0.5s -> 290, 2s -> 1160
```

Read it:

- When work outlasts the visibility timeout, the message is delivered again while the first worker is still busy: **three SMS messages**, and then a dead-letter entry for work that succeeded.
- Deduplication stops the extra SMS but not the noise in the DLQ.
- Set the timeout above the realistic maximum work time, or extend it with a heartbeat. The model assumes a delete with an old receipt has no effect; [AWS says](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_DeleteMessage.html) such a request may not delete the message.
- The last line shows why latency of a dependency matters for functions: the same traffic needs 58 or 1,160 concurrent executions.

## 5. Reference design for the booking SaaS

```mermaid
flowchart LR
  U[Users] --> CF[CDN] --> ALB[Load balancer]
  ALB --> API[ECS Fargate API]
  API --> RDS[(RDS PostgreSQL Multi-AZ<br/>booking + outbox)]
  R[Outbox relay task] --> RDS
  R --> SQS[SQS + DLQ] --> W[ECS workers] --> SMS[SMS provider]
  API --> S3[(S3 files)]
  API --> EC[(ElastiCache, optional)]
  RDS -. copies .-> B[(Backups in another account or region)]
```

**Why.** It reuses the patterns you know, needs no cluster to operate, and keeps PostgreSQL features such as the exclusion constraint. **Failure points:** the relay (watch oldest outbox age), database failover (retry with idempotency), SQS consumers, the SMS provider, and one region. Keeping Supabase instead is a valid choice; compare limits, recovery and residency.

## 6. Failure scenario: the portable abstraction

A team wraps every service in its own "cloud-neutral" interface to avoid lock-in. The interface offers only what all providers share, hides visibility timeouts, and nobody understands redelivery. Migration never happens; the incidents do.

Better: isolate **your domain** behind ports (Lesson 17), use the service honestly, keep data exportable, and write down the exit cost.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Managed service | less operations, built-in redundancy | price, limits, less control |
| Proprietary service | deep features | migration work |
| Open engine (PostgreSQL, Kafka) managed | portability of skills and data | provider differences remain |
| Self-hosted | control | you are the on-call |

## 8. Common mistakes

1. Choosing a product before the requirement.
2. Assuming equivalents behave the same.
3. Ignoring data transfer and per-request prices.
4. Functions against a database with no connection management.
5. Believing Multi-AZ is disaster recovery.
6. Using a retired service from an old tutorial.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Map each to a category, then a service: nightly report, patient file, reminder job, audit stream.

**Level 2.** Run the model. Add a visibility heartbeat and show the effect.

**Level 3.** Redraw section 5 on Azure or Google Cloud and list three semantic differences you verified in documentation.

**Level 4.** Write a decision record for messaging: SQS, Kafka or a PostgreSQL job table. Use numbers from this course and state your assumptions.

## 10. System design questions

1. The product must run on two clouds for one customer. What do you push back on?
2. When would you move reminders from containers to functions?
3. Your provider announces a service retirement. What is your process?

## 11. Interview preparation

Name the need and its constraints first, then a service, then one limit and one failure mode. "I would use SQS" is weak without saying what happens on redelivery. It is fine to say you would check a quota.

## 12. Key takeaways

- Requirement, category, constraints, then product.
- Equivalent means similar purpose, not equal behavior.
- Verify limits and lifecycle status.
- Managed does not mean unattended.

## References

- [SQS message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)
- [App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)
- [Azure Cache for Redis retirement](https://learn.microsoft.com/azure/azure-cache-for-redis/retirement-faq)
- [Google Cloud: AWS, Azure and Google Cloud service comparison](https://docs.cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison)

**Source types:** service names, limits and status are vendor-specific, change often and were partly checked in December 2026; table entries not linked are from general knowledge and should be verified; the design is judgment; the lab is a simplified model that was run.

**Next:** Lesson 81 — Pipelines, artifacts, configuration, Terraform and GitOps.
