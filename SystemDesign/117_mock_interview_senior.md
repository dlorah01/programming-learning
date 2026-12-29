---
layout: default
title: "Lesson 117 — Mock interview: senior level"
---
# Lesson 117 — Mock interview: senior level

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 116](116_communicating_design.md)

**Phase:** 12 · **Prerequisites:** Lesson 116 · **Study time:** 3 hours

## 0. Retrieval warm-up

1. What makes a clarifying question useful?
2. What are the four steps for handling a challenge?
3. What should a failure discussion include?

<details markdown="1"><summary>Answers</summary>

1. Its answer would change the design.
2. Restate, check the evidence, answer, record.
3. What breaks, who notices, what the user sees and how it recovers.
</details>

## 1. Learning objectives

You will be able to:

- run a 45-minute design interview under time pressure;
- show senior-level judgment: clear scope, sound core, real failure handling;
- score yourself and find one thing to improve.

## 2. How to run it

Two ways:

- **Live:** write `start mock`. I play the interviewer, one question at a time, and review you against the rubric at the end. This does not advance the course.
- **Alone:** set a timer, speak aloud, record yourself, and do not open the hidden sections until you finish.

| Minutes | Stage |
|---|---|
| 0–7 | clarify and scope |
| 7–12 | estimate |
| 12–22 | high-level design and data ownership |
| 22–35 | one or two deep areas |
| 35–42 | failures, security, operations |
| 42–45 | trade-offs, what you skipped |

## 3. The prompt

> "Patients need to upload documents before appointments, such as referrals and lab results, and clinic staff need to view them. Design it."

Stop reading here and start your timer.

## 4. Interviewer facts (open only when you ask for them, or afterwards)

<details markdown="1"><summary>Scale and requirements</summary>

Assumed: 2,000 clinics, 200,000 appointments a day, 10% with one upload, average 3 MB, maximum 20 MB, PDF and images. Each day there are 100,000 views. Staff should see a file within a minute of upload. Retention is set by clinic policy. The existing system is a NestJS modular monolith with PostgreSQL, an outbox and workers.
</details>

<details markdown="1"><summary>Follow-up challenges</summary>

1. A patient uploads a malicious file. What happens?
2. The upload succeeds but your database write fails.
3. A staff member guesses another clinic's document id.
4. The scanner is down for two hours.
5. Traffic grows 20 times. What changes first?
6. A patient asks to delete a document.
7. Why not store files in PostgreSQL?
</details>

## 5. Reference reasoning (open only after your attempt)

<details markdown="1"><summary>Estimates</summary>

- Uploads: 20,000 a day, about 0.23 per second on average, about 1.2 at an assumed 5× peak.
- Storage: 60 GB a day, about 21.9 TB a year before versions and copies.
- Views: about 5.8 per second at the same peak factor. Full-size transfer would be about 300 GB a day.

Request rate is small. Storage, security and transfer matter more.
</details>

<details markdown="1"><summary>One reasonable design and its failure points</summary>

```mermaid
sequenceDiagram
  participant P as Patient
  participant API
  participant DB as PostgreSQL
  participant S as Object storage
  participant W as Scanner worker
  P->>API: request upload (authorized for appointment)
  API->>DB: record PENDING, tenant and object key
  API-->>P: short-lived upload URL
  P->>S: upload to quarantine
  S-->>W: object created event
  W->>S: read and check type, size, malware
  W->>DB: CLEAN or REJECTED
  Note over API,S: view URLs only for CLEAN and authorized staff
```

Failures: lost events need a reconciliation job over PENDING rows and orphan objects; a scanner outage keeps files unavailable rather than serving them unchecked; a guessed id fails the tenant and role check before any URL is issued; an issued URL works until it expires. No new microservice is required by these numbers.

This is one defensible answer, not the only one.
</details>

## 6. Rubric

Score each 1–4. **1** missing, **2** mentioned, **3** sound and justified, **4** anticipates consequences.

| Area | What a 3 looks like |
|---|---|
| Scope | asks decisive questions, states non-goals |
| Estimate | right magnitude, says what it implies |
| Core design | files bypass the API, metadata has an owner |
| Deep dive | upload state machine or authorization in detail |
| Failures | partial failure and recovery, not only "add replicas" |
| Security and privacy | tenant checks, quarantine, expiry, deletion |
| Trade-offs | alternatives with costs |
| Communication | structure, time control, responds to hints |

As a practice bar, I would call it senior-level with mostly 3s and no 1 in core design, failures or security. Companies use their own bars.

## 7. Common mistakes

- Drawing services before asking anything.
- Sharding for one upload per second.
- "Use encryption" instead of saying who can read what.
- Forgetting the state between upload and scan.

## 8. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Do the first 12 minutes only.

**Level 2.** Answer the seven challenges in two minutes each.

**Level 3.** Run the full 45 minutes and score yourself.

**Level 4.** Repeat in a week with a change: files must stay in the patient's region.

## 9. System design questions

1. How would the design change for 500 MB imaging files?
2. How would you migrate existing files from a server disk?
3. Which measure shows that the feature works for clinics?

## 10. Interview preparation

Keep a log after each mock: one strength, one gap, one drill for next time.

## 11. Key takeaways

- Small numbers can still hide hard security problems.
- State machines explain partial failure.
- Practise aloud.

## References

- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [Amazon S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [Image processing case study](100_case_image_processing.md)
- [The design method](115_design_method.md)

**Source types:** the rubric and timing are my recommendations; figures are assumptions; storage URL behavior is vendor-specific.

**Next:** Lesson 118 — Mock interview: staff level with migration and ambiguity.
