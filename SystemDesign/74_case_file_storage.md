---
layout: default
title: "Lesson 74 — Case study: file storage and sharing"
---
# Lesson 74 — Case study: file storage and sharing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 73](73_case_chat.md)

**Phase:** 7 · **Prerequisites:** Lessons 29, 70 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What belongs in object storage rather than PostgreSQL?
2. Why must a server authorize each object, not only the route?
3. What does an outbox solve?

<details markdown="1"><summary>Answers</summary>

1. Large immutable blobs, read by key.
2. A logged-in user can ask for someone else's ID.
3. The gap between committing data and publishing the event about it.
</details>

## 1. Learning objectives

You will be able to:

- separate metadata from bytes and keep the two consistent;
- design direct uploads with signed URLs and name their limits;
- gate downloads behind verification, scanning and authorization;
- design sharing links that can be revoked;
- handle deletion, orphans and cost.

**Practice first:** spend 30 minutes designing it before reading section 4.

## 2. Requirements

**Functional.** Clinic staff upload documents (lab results, images, PDFs) to a patient record, list and download them, and share one with a patient by link. Delete according to retention rules.

**Non-functional (assumptions).** Files up to 100 MB. No cross-clinic access. Nothing unscanned is served. No accepted file is lost. Metadata API p95 under 300 ms.

## 3. Estimation (assumptions, not measurements)

| Quantity | Assumption and result |
|---|---|
| Uploads | 2,000 clinics × 20 a day = 40,000/day ≈ 0.46/s |
| Average size | 2 MB, so 80 GB/day |
| Growth | about 29 TB/year before replicas and versions |
| Downloads | 3 per upload ≈ 240 GB/day ≈ 22 Mbit/s average |

Requests are few; **bytes** dominate. Proxying them through Node would spend memory, connections and bandwidth on copying. Storage and egress drive the bill.

## 4. Design

```mermaid
flowchart LR
  C[Client] -- "1 ask to upload" --> API[API]
  API --> DB[(PostgreSQL<br/>metadata, permissions)]
  C -- "2 PUT bytes, signed URL" --> Q[(Quarantine area)]
  Q -- "3 object created event" --> W[Verify and scan worker]
  W -- "4 copy verified bytes" --> R[(Ready area<br/>no client writes)]
  W --> DB
  C -- "5 ask to download" --> API
  API -- "short signed GET" --> C
  C --> R
```

| Component | Responsibility | If it fails |
|---|---|---|
| API | authorize, create metadata, sign | no new uploads or links |
| Object storage | durable bytes | files unavailable; metadata intact |
| Scan worker | size, type, checksum, malware | files wait in `scanning`; alert on age |
| Reconciler | repair missed events, remove orphans | stuck and orphaned objects accumulate |

**Why.** The database answers "who may see what". The store holds bytes it is good at holding. Clients never choose keys: the server generates them, with no file name or patient data inside. Keep the original name as metadata only.

### 4.1 States

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> scanning: object verified
  pending --> expired: no upload in time
  scanning --> ready: clean, copied
  scanning --> rejected: bad size, checksum, type or malware
  ready --> deleted: retention or request
  deleted --> [*]
```

There is no transaction across the database and the store. The state column, idempotent transitions and a reconciler take its place. Events from the store can be late, repeated or missed, so treat them as hints.

### 4.2 Schema (not run)

```sql
CREATE TABLE files (
  id uuid PRIMARY KEY,
  clinic_id int NOT NULL,
  patient_id uuid NOT NULL,
  object_key text NOT NULL UNIQUE,
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 104857600),
  sha256 bytea NOT NULL,
  state text NOT NULL CHECK (state IN ('pending','scanning','ready','rejected','expired','deleted')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON files (clinic_id, patient_id, created_at DESC) WHERE state = 'ready';
```

Apply RLS (Lesson 69).

## 5. Implementation lab

A small HTTP server imitates an object store with signed URLs. It teaches the properties; it is not S3's signing scheme.

```js
import { createServer } from 'node:http';
import { createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const secret = randomBytes(32), objects = new Map(), files = new Map();
const sha = (b) => createHash('sha256').update(b).digest('hex');
const mac = (s) => createHmac('sha256', secret).update(s).digest();
// Teaching model of a signed URL. Real object stores use their own scheme (for S3, SigV4).
const sign = (method, key, expires, maxBytes) =>
  `/o/${key}?expires=${expires}&max=${maxBytes}&sig=${mac([method, key, expires, maxBytes].join('\n')).toString('hex')}`;

const store = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), key = u.pathname.slice(3);
  const expires = Number(u.searchParams.get('expires')), max = Number(u.searchParams.get('max'));
  const given = Buffer.from(u.searchParams.get('sig') ?? '', 'hex'), want = mac([req.method, key, expires, max].join('\n'));
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  if (given.length !== want.length || !timingSafeEqual(given, want) || Date.now() > expires) return res.writeHead(403).end();
  if (req.method === 'PUT') { if (body.length > max) return res.writeHead(413).end(); objects.set(key, body); return res.end(); }
  return objects.has(key) ? res.end(objects.get(key)) : res.writeHead(404).end();
});
await new Promise((r) => store.listen(0, r));
const base = `http://127.0.0.1:${store.address().port}`;
const call = async (label, path, method = 'GET', body) => {
  const r = await fetch(base + path, { method, body });
  console.log(label.padEnd(36), r.status);
};

// API side: metadata first, bytes go straight to the store
const start = (clinic, size, checksum) => {
  const id = randomUUID(), key = `c${clinic}/${id}`;
  files.set(id, { clinic, key, size, checksum, state: 'pending' });
  return { id, key, url: sign('PUT', key, Date.now() + 60_000, size) };
};
const finalize = (id) => {
  const f = files.get(id), o = objects.get(f.key);
  if (!o) return 'still pending: no object';
  if (o.length !== f.size || sha(o) !== f.checksum) { f.state = 'rejected'; return 'rejected: size or checksum mismatch'; }
  f.state = 'scanning'; return 'scanning';
};
const download = (user, id) => {
  const f = files.get(id);
  if (!f || f.clinic !== user.clinic || f.state !== 'ready') return null;     // same answer for all three
  return sign('GET', f.key, Date.now() + 60_000, 0);
};

const content = Buffer.from('lab result: all normal');
const up = start(10, content.length, sha(content));
await call('upload with the signed URL', up.url, 'PUT', content);
await call('same URL used to read', up.url);
await call('same signature, another key', up.url.replace(up.key, 'c20/other'), 'PUT', content);
await call('size limit raised by client', up.url.replace(/max=\d+/, 'max=999999'), 'PUT', content);
await call('body larger than signed', up.url, 'PUT', Buffer.concat([content, content]));
await call('expired URL', sign('PUT', up.key, Date.now() - 1, 100), 'PUT', content);
console.log('finalize:', finalize(up.id));
console.log('download while scanning:', download({ clinic: 10 }, up.id));
files.get(up.id).state = 'ready';                                   // the scanner would do this
const link = download({ clinic: 10 }, up.id);
console.log('download by another clinic:', download({ clinic: 20 }, up.id));
await call('owner clinic downloads', link);
await call('link forwarded to a stranger', link);
await call('PUT again after ready (same URL)', up.url, 'PUT', Buffer.from('lab result: ALL BAD!!!'));
console.log('stored bytes still match checksum:', sha(objects.get(up.key)) === files.get(up.id).checksum);
// fix: finalize copies the verified bytes to a key for which no upload URL is ever signed
const up2 = start(10, content.length, sha(content));
await call('\nupload file 2', up2.url, 'PUT', content);
const f2 = files.get(up2.id);
const verified = Buffer.from(objects.get(f2.key));                  // verify and copy the same bytes
if (sha(verified) === f2.checksum) { f2.key = `ready/${up2.id}`; objects.set(f2.key, verified); f2.state = 'ready'; }
await call('old URL used again', up2.url, 'PUT', Buffer.from('lab result: ALL BAD!!!'));
console.log('served bytes still match checksum:', sha(objects.get(f2.key)) === f2.checksum);
store.closeAllConnections(); store.close();
```

Output:

```
upload with the signed URL           200
same URL used to read                403
same signature, another key          403
size limit raised by client          403
body larger than signed              413
expired URL                          403
finalize: scanning
download while scanning: null
download by another clinic: null
owner clinic downloads               200
link forwarded to a stranger         200
PUT again after ready (same URL)     200
stored bytes still match checksum: false

upload file 2                       200
old URL used again                   200
served bytes still match checksum: true
```

Read it:

- The signature binds method, key, expiry and size, so none can be changed.
- A signed URL is a **bearer token**: the forwarded link worked for a stranger.
- **The serious one:** after verification, the same upload URL replaced the file. The checksum no longer matched what was served. [S3 documents](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) that a presigned URL can be reused until it expires and that an upload to an existing key replaces the object.
- The fix serves a copy under a key that was never signed for upload. Against a real store, make sure you copy the **same version** you verified (a version ID or a conditional copy), or the race remains.

Real stores differ in how they enforce size limits; check yours. For S3, use multipart upload for large files (parts of 5 MiB to 5 GiB, per the [limits table](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html)) and add a lifecycle rule that aborts incomplete ones. Supabase Storage offers signed URLs too; its policies and service key behavior need the same review.

## 6. Sharing

Two kinds of link:

| | Signed storage URL | Your own share link |
|---|---|---|
| Who checks | the store, by signature | your API on every use |
| Revocation | hard before expiry | delete the row |
| Audit | store logs | yours |

For patients, send your own link: a random token, stored **hashed**, with expiry, use limit, rate limit and an extra check (such as a one-time code) for sensitive documents. After checking, the API issues a signed GET lasting seconds to a minute. Serve with `Content-Disposition: attachment` and the correct content type, from a domain separate from the application, so uploaded HTML cannot run in your origin.

## 7. Failure scenario: the missing event

The upload succeeds, the notification is lost, and the file stays `pending`. The patient's result never appears.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Store
  participant W as Worker
  participant Rc as Reconciler
  C->>S: PUT file
  S--xW: event lost
  Rc->>Rc: find pending older than 10 min
  Rc->>S: does the object exist?
  S-->>Rc: yes
  Rc->>W: enqueue verification
```

The client may also call "complete" as a second hint. Without an object, the reconciler marks the row `expired`.

## 8. Production considerations

- Encrypt at rest, block public access, and give the API and worker separate least-privilege roles.
- Versioning and replication protect against mistakes, but they also keep deleted data. Retention rules must cover old versions and backups (Lesson 72).
- Delete in order: mark deleted (access stops), then remove bytes asynchronously.
- Scanning reduces risk; it does not prove a file is safe. Do not open uploads in privileged contexts.
- A CDN helps repeated public content. For private medical files, caching needs signed access and careful headers.
- Track pending age, scan failures, orphan count, storage growth and egress.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Direct upload | API not on the byte path | two-phase consistency, reconciliation |
| Proxy through API | full inspection, one request | memory, bandwidth, long connections |
| Deduplicate by hash | storage | reference counting; across tenants it can leak that a file exists |
| Colder storage class | lower storage price | retrieval delay and fees |

## 10. Common mistakes

1. Public buckets.
2. Client-chosen keys or paths.
3. Trusting the file extension or `Content-Type`.
4. Serving the object the client can still overwrite.
5. Long-lived signed URLs stored in the database or logs.
6. Deleting the row and forgetting the bytes, or the reverse.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Redo the estimate for 20 MB average size. Which component or cost changes most?

**Level 2.** Run the lab. Remove the size from the signed string and exploit it.

**Level 3.** Implement the schema, the state transitions and the reconciler against PostgreSQL, with duplicate events.

**Level 4.** Add folders shared between clinics with revocation. Design the permission model and say how fast revocation takes effect.

## 12. System design questions

1. Design resumable uploads for a 2 GB file on a poor connection.
2. How do you move 29 TB to another region without downtime?
3. A file is found to be malicious after download. What can you do and tell?

## 13. Interview preparation

Lead with numbers that show bytes dominate, then metadata versus blobs, signed URLs, the state machine, scanning and authorization. Volunteer the overwrite race and orphans; they show operational judgment.

## 14. Key takeaways

- Metadata decides; storage only holds.
- A signed URL is a short, limited, reusable key.
- Never serve from a location the uploader can still write.
- With two systems and no transaction, reconcile.

## References

- [Amazon S3: presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
- [Amazon S3: multipart upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html)
- [OWASP file upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

**Source types:** S3 behavior is vendor-specific; OWASP is community practice; traffic figures are assumptions; the lab was run against a local imitation, not a real object store.

**Next:** Lesson 75 — Review 7: production failure analysis.
