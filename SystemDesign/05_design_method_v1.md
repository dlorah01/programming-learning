---
layout: default
title: "Lesson 5 — A First Repeatable Design Method"
---
# Lesson 5 — A First Repeatable Design Method

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 4](04_diagrams_adrs_documentation.md)

**Phase 0 · Prerequisites:** Lessons 2, 3 and 4 · **Study time:** about 3 hours, plus exercises

## 0. Retrieval warm-up

1. Which view shows that a send may be duplicated?
2. When should you write an ADR?
3. How do you estimate the "interest" on technical debt?
4. What are expand and contract used for?
5. How many cores are busy at 200 RPS with 20 ms of CPU each?
6. What is an invariant?

<details markdown="1">
<summary>Check your answers</summary>

1. The sequence diagram.
2. When a decision is costly to reverse, affects several parts, trades qualities or will be questioned.
3. Changes per month × extra hours per change.
4. Changing a schema or contract without breaking running versions.
5. 4 busy cores.
6. A rule that must always hold.
</details>

## 1. Learning objectives

1. Apply one process to a problem you have not seen.
2. Decide how deep to go at each step.
3. Start simple and justify each addition.
4. Stress a design for load, failure, abuse and cost.
5. Present it in 45 minutes.

## 2. Context

Lessons 1–4 gave you parts: drivers, scenarios, estimates, diagrams and records. Under ambiguity, people tend to skip to their favorite technology. A method is a guard against that. It does not produce the answer; it stops you from missing the questions.

## 3. The method

```mermaid
flowchart TD
  S1[1. Frame<br/>users, scope, non-goals] --> S2[2. Drivers<br/>requirements, targets, constraints]
  S2 --> S3[3. Estimate<br/>traffic, data, concurrency]
  S3 --> S4[4. Model<br/>entities, invariants, API]
  S4 --> S5[5. Simplest design<br/>components and critical flows]
  S5 --> S6[6. Stress<br/>bottlenecks, failures, security, cost]
  S6 --> S7[7. Decide and evolve<br/>trade-offs, ADRs, triggers]
  S6 -- target missed --> S5
  S6 -- question uncovered --> S2
```

Your curriculum's 18 steps fit inside these seven. Lesson 115 returns to the full version.

| Stage | Covers | Exit question | 45-minute budget |
|---|---|---|---|
| 1. Frame | Clarify requirements | What are we *not* building? | 4 min |
| 2. Drivers | Functional, non-functional, constraints, targets | Which 3 qualities decide the design? | 5 min |
| 3. Estimate | Traffic and volume | What is large and what is not? | 5 min |
| 4. Model | Entities, data model, APIs | What must never be violated? | 8 min |
| 5. Design | Architecture and data flows | Does every requirement have a path? | 10 min |
| 6. Stress | Bottlenecks, scaling, failure, security, observability, cost | What breaks first? | 10 min |
| 7. Decide | Trade-offs, evolution | What would change my mind? | 3 min |

### Adapting it

| Situation | Spend more on | Spend less on |
|---|---|---|
| Internal tool | Workflow, maintainability | Scale math |
| Money or health data | Invariants, audit, security | Peak throughput |
| Consumer feed | Scale, caching, tail latency | Complex transactions |
| Changing an existing system | Current behavior, migration | Greenfield diagrams |

## 4. Worked example: assignment submissions

**Request:** "Students must be able to hand in assignments online. It always crashes near deadlines."

### Stage 1 — Frame

| Question | Assumed answer |
|---|---|
| Who uses it? | Students submit; teachers download and grade |
| File limits? | One file per submission, up to 100 MB |
| Resubmission? | Allowed; the latest on-time version counts |
| Late work? | Accepted and marked late |
| What does "on time" mean? | Upload started before the deadline and confirmed within 15 minutes after it |
| Out of scope | Grading, plagiarism detection |

The last rule is a **business decision**. An engineer should expose it, not invent it silently.

Because a system already exists, you would also ask what exactly crashes. Measure before replacing.

### Stage 2 — Drivers

1. No confirmed submission is ever lost.
2. Submission works during deadline spikes: 99.95% of valid attempts succeed in those windows.
3. Students cannot read each other's work.
4. Lateness is decided by server time.

Constraints: 3 engineers, AWS, TypeScript.

### Stage 3 — Estimate (all assumed)

- 30,000 students × 5 submissions/week = **150,000 per week**.
- 10% arrive in the last 10 minutes of one shared deadline: 15,000 / 600 = **25 per second**.
- Average file 5 MB: 25 × 5 MB = **125 MB/s ≈ 1 Gb/s** of incoming data.
- At 10 Mb/s per student, one upload takes 4 s; about **100 uploads in flight**.
- Storage: 750 GB/week; 40 teaching weeks ≈ **30 TB/year**, before any old versions.
- Ordinary page traffic: 30,000 × 20 per day ≈ 7 RPS average; × 20 peak ≈ 140 RPS.

**So:** request counts are small; **bytes** are the problem. Do not push files through the API if you can avoid it.

### Stage 4 — Model

```mermaid
erDiagram
  ASSIGNMENT ||--o{ UPLOAD_INTENT : receives
  UPLOAD_INTENT ||--o| SUBMISSION : becomes
```

Invariants:

- An intent becomes at most one submission.
- A submission points to one fixed file version.
- Submissions are never overwritten; "current" is derived from them.

```sql
CREATE TABLE assignments (
  id       uuid PRIMARY KEY,
  deadline timestamptz NOT NULL
);

CREATE TABLE upload_intents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES assignments(id),
  student_id    uuid NOT NULL,
  object_key    text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE submissions (
  intent_id      uuid PRIMARY KEY REFERENCES upload_intents(id),
  object_version text NOT NULL,
  size_bytes     bigint NOT NULL,
  received_at    timestamptz NOT NULL DEFAULT now(),
  is_late        boolean NOT NULL
);
```

API:

| Call | Purpose | Notes |
|---|---|---|
| `POST /assignments/:id/uploads` | Create intent, return upload form | Authorize enrollment |
| `POST /uploads/:id/complete` | Confirm and record | Safe to repeat |
| `GET /assignments/:id/submissions` | List | Teacher sees all, student sees own |

### Stage 5 — Simplest design

```mermaid
flowchart LR
  B[Browser] -->|1. intent and 3. complete| API[API instances]
  B -->|2. file bytes| S3[(Object storage<br/>versioned)]
  API --> DB[(PostgreSQL)]
  API -->|check object| S3
  W[Worker] --> DB
  W -->|receipts| E[[Email]]
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant S as Object storage
  participant D as PostgreSQL
  B->>A: request upload
  A->>D: save intent
  A-->>B: signed form, size limit
  B->>S: upload file
  S-->>B: stored
  B->>A: complete
  A->>S: read size and version
  A->>D: insert submission
  A-->>B: receipt with server time
```

The student sees "submitted" only after the last step.

### Implementation

```ts
import { S3Client, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import type { Pool } from 'pg';

const s3 = new S3Client({});
const Bucket = process.env.BUCKET!;
const MAX_BYTES = 100 * 1024 * 1024;

export function uploadForm(objectKey: string) {
  return createPresignedPost(s3, {
    Bucket,
    Key: objectKey, // chosen by the server, never by the client
    Conditions: [['content-length-range', 1, MAX_BYTES]],
    Expires: 900,
  });
}

export async function complete(db: Pool, intentId: string, studentId: string) {
  const { rows } = await db.query(
    'SELECT object_key FROM upload_intents WHERE id = $1 AND student_id = $2',
    [intentId, studentId],
  );
  if (rows.length === 0) throw new Error('NOT_FOUND');

  // Throws if the object does not exist.
  const head = await s3.send(new HeadObjectCommand({ Bucket, Key: rows[0].object_key }));
  if (!head.VersionId) throw new Error('Bucket versioning must be enabled');

  await db.query(
    `INSERT INTO submissions (intent_id, object_version, size_bytes, is_late)
     SELECT i.id, $2, $3,
            NOT (i.created_at <= a.deadline
                 AND now() <= a.deadline + interval '15 minutes')
     FROM upload_intents i JOIN assignments a ON a.id = i.assignment_id
     WHERE i.id = $1
     ON CONFLICT (intent_id) DO NOTHING`,
    [intentId, head.VersionId, head.ContentLength],
  );
  const result = await db.query('SELECT * FROM submissions WHERE intent_id = $1', [intentId]);
  return result.rows[0];
}
```

Why the version matters: a signed form can be reused until it expires, so the same key could be overwritten after confirmation. Recording the version fixes which bytes were submitted. A production version would also write the receipt outbox row in the same transaction, and check enrollment when creating the intent.

### Stage 6 — Stress it

**Bottlenecks**

| Point | Why | Check |
|---|---|---|
| Student's own network | Large files | Show progress; consider multipart upload for big files |
| `complete` calls at the deadline | 25/s plus retries | Load test; size the pool |
| Database | Small inserts | Unlikely first limit; measure |

**Failures**

| Failure | Effect | Response |
|---|---|---|
| Upload succeeds, `complete` never arrives | File stored, no submission | Retry in the browser; reconciliation job or storage event |
| Database down | Cannot create intents or confirm | Clear message; standby; do not claim success |
| Storage unavailable | Cannot upload | Teachers can extend deadlines; this is a process fallback |
| `complete` retried | Same row returned | Primary key on `intent_id` |
| API instance dies | Uploads in progress continue to storage | Another instance completes |

Note the first row. If reconciliation confirms a file later, which time counts? Deciding by the storage object's creation time may be fairer than `now()`. The code above does **not** do that. It is an open business rule to settle before launch.

**Security**

- Keep the bucket private; issue short-lived download links after an authorization check.
- Treat files as untrusted: scan them, and do not serve them as active content from your main domain.
- Limit how many intents a student may create.

**Observability**

- Intents created versus submissions completed (the gap is your early warning).
- Completion errors and latency during deadline windows.
- Age of the oldest unsent receipt.

**Cost**

At an assumed USD 0.023 per GB per month, 30 TB held is about USD 690 per month by the end of year one, and it keeps growing with retention. Ask how long submissions must be kept; move old files to a cheaper class; expire unconfirmed uploads and unused versions, without deleting submitted versions.

### Stage 7 — Decide and evolve

| Alternative | Why not now | When it wins |
|---|---|---|
| Upload through the API | API carries 1 Gb/s and many slow connections | Small files, or inline inspection is mandatory |
| Files in PostgreSQL | Grows database, backups and load | Tiny volumes where one transaction matters most |
| Queue for `complete` | Student needs an immediate answer | Heavy post-processing |
| Microservices | 3 engineers, one domain | Separate teams or very different scaling |

**Triggers:** add asynchronous processing when scanning is slow; revisit database capacity when load tests show saturation; add a second region only if the business requires surviving a regional outage.

## 5. Self-review rubric

Score each 0 (missing), 1 (present), 2 (justified with evidence or a number).

| Criterion | 2 points looks like |
|---|---|
| Framing | Non-goals and ambiguous rules are explicit |
| Drivers | Three to five measurable priorities |
| Estimation | A number changes a decision |
| Data | Invariants and where they are enforced |
| Design | Every requirement has a path; nothing unexplained |
| Failure | Partial success and retries are handled |
| Security and operations | Authorization, signals, recovery |
| Trade-offs | Real alternatives and triggers |

12 or more out of 16 is solid. This rubric is my teaching tool, not an industry standard.

## 6. Production considerations

- A rewrite should replace one path at a time and compare results.
- Load test the deadline spike before a real deadline; avoid releases just before one.
- Test recovery: restore the database and check that records still match stored files.

## 7. Common mistakes

1. Starting with boxes before drivers.
2. Spending 20 minutes on arithmetic.
3. Designing only the success path.
4. Adding components with no requirement.
5. Hiding business rules inside code.
6. Ending without saying what you would do next.

## 8. Exercises

**Level 1**

1. List the seven stages from memory with each exit question.
2. For which stage does "Can two students see each other's files?" matter most? Where else?

**Level 2**

{:start="3"}
3. Change one input: the average file becomes 500 MB. Redo the estimate and say what changes.
4. Change one rule: "on time" means the upload *finished* before the deadline. What must the system record, and who is the authority on that time?

**Level 3**

{:start="5"}
5. Review: "We will use Kafka, DynamoDB and 6 services for submissions." Ask five questions before judging.
6. Debug: intents 15,000, submissions 13,100, storage objects 14,900 after a deadline. What happened, what do you check, what do you tell teachers?

**Level 4 — timed**

{:start="7"}
7. In 45 minutes, design a **report export service** for a multi-tenant SaaS: users request CSV or PDF exports that can take minutes. Use the seven stages, then score yourself. Send it for review.

## 9. System design questions

1. What is the main bottleneck here, and what evidence would change your answer?
2. What happens at 10× students?
3. Which component would you remove for a school of 500?
4. What changes if availability must reach 99.99% during exams?

## 10. Interview preparation

- Say your plan first: "I will clarify, estimate, then design and stress it."
- Check in between stages: "Does this scope match what you have in mind?"
- When challenged, restate the requirement, compare options, then keep or change your choice.
- Reserve time for failures. Do not let the diagram consume the session.

## 11. Key takeaways

- Frame, drivers, estimate, model, design, stress, decide.
- The method is a loop; depth follows risk.
- Numbers can show that bytes, not requests, are the problem.
- Ambiguous business rules are design inputs.
- A design is incomplete until you have examined partial failure.

## 12. References

- Google, [Non-Abstract Large System Design](https://sre.google/workbook/non-abstract-design/).
- AWS SDK for JavaScript, [`@aws-sdk/s3-presigned-post`](https://www.npmjs.com/package/@aws-sdk/s3-presigned-post).
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html).
- Mark Richards and Neal Ford, *Fundamentals of Software Architecture*, 2nd ed.

**Source types:** the seven stages and rubric are teaching recommendations; signed uploads and versioning are vendor features; all workload and price figures are assumptions.

---

**Next:** Lesson 6 — Review 0 and design challenge.
