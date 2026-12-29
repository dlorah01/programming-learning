---
layout: default
title: "Lesson 72 — TLS, encryption, keys, secrets, Zero Trust, audit and privacy"
---
# Lesson 72 — TLS, encryption, keys, secrets, Zero Trust, audit and privacy

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 71](71_common_attacks.md)

**Phase:** 7 · **Prerequisites:** Lessons 12, 69 · **Study time:** 4 hours

## 0. Retrieval warm-up

1. Why is a string blocklist a weak SSRF defense?
2. What does TLS give you that a private network does not?
3. Which layer did RLS add in Lesson 69?

<details markdown="1"><summary>Answers</summary>

1. The same address has many spellings, and a name can resolve to it.
2. Encryption, integrity and server identity on each connection, whoever is on the network.
3. A database-side tenant check that catches a forgotten filter.
</details>

## 1. Learning objectives

You will be able to:

- say what encryption in transit and at rest protect against, and what they do not;
- design envelope encryption with key rotation;
- manage secrets so that rotation is routine;
- apply Zero Trust ideas without buying a product;
- design an audit trail and minimize personal data.

## 2. Context and intuition

Encryption moves the problem from protecting data to protecting keys. It is useful only against someone who has the data and **not** the key. So the first question is always: who can decrypt, and from where?

| Layer | Protects against | Does not protect against |
|---|---|---|
| TLS | reading or changing traffic | a compromised endpoint |
| Disk or volume encryption | a stolen disk or snapshot medium | anyone who can query the database |
| Application field encryption | database readers and leaked dumps | a compromised application that can decrypt |
| Hashing with a password KDF | recovering passwords from a dump | weak passwords guessed online |

## 3. Technical foundations

### 3.1 TLS in practice

- Use TLS 1.3 where possible, on every hop that carries sensitive data, including API to database. Verify the certificate and host name: for PostgreSQL that is `sslmode=verify-full`.
- **mTLS** also identifies the client. Useful between services; it authenticates a workload, not a user's right to an object.
- Automate certificates. Under the [CA/Browser Forum schedule](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/), public certificates issued from 15 March 2026 last at most 200 days, falling to 100 days in March 2027 and 47 days in March 2029. Alert on expiry.

### 3.2 Envelope encryption

```mermaid
flowchart LR
  A[API] -- "new data key per record" --> E[Encrypt field with AES-GCM]
  A -- wrap data key --> K[KMS holds the<br/>key encryption key]
  E --> DB[(Row: ciphertext,<br/>wrapped key, key version)]
  K --> DB
  K -. every unwrap .-> L[Key usage log]
```

**Responsibilities.** The KMS never releases the wrapping key. The database holds nothing usable alone. **Failure points:** the KMS is now on the read path (availability, latency, quota); losing the key means losing the data; an application identity allowed to unwrap everything is the real target.

Authenticated encryption (AES-GCM or similar) also detects change. **Associated data** binds the ciphertext to its context, so a row cannot be copied to another patient. Never reuse a nonce with the same key. Use a vetted library or a KMS SDK; do not design algorithms.

**Cost.** Encrypted fields cannot be searched or sorted normally. Equality search can use a keyed HMAC ("blind index"), which still reveals which rows share a value.

**Deletion.** Destroying a per-subject key (crypto-shredding) makes old ciphertext unreadable, including in backups, if no copy of the key or plaintext survives. Whether that satisfies a legal deletion duty is a legal question.

### 3.3 Passwords are different

Do not encrypt them. Store a salted, slow hash (Argon2id, or scrypt or bcrypt) with parameters from current [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

### 3.4 Secrets

- Prefer **no long-lived secret**: workload identity and short-lived credentials.
- Otherwise use a secret manager. Not in git, images or logs. Environment variables are a delivery method and can leak through crash reports and process inspection.
- Design rotation with two valid versions: add new, deploy consumers, remove old.
- One secret per service and environment, so a leak has a known scope.
- If a secret leaks, **rotate first**. Deleting the commit does not undo the exposure.

### 3.5 Zero Trust

[NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) describes an approach where network location grants no trust by itself: each access is authenticated and authorized. For this product that means services and people have identities, the worker's database role differs from the API's, administrative access is temporary and logged, and network segmentation remains as one layer.

### 3.6 Audit logs

Record who, did what, to which object, when, from where and with what result, including **reads** of sensitive records and support access. Keep them separate from debug logs, append-only for the application, access-controlled, with a retention period. Do not copy the sensitive content into them.

### 3.7 Privacy

| Practice | Booking example |
|---|---|
| Collect only what you need | no diagnosis in the booking form |
| State a purpose | phone for reminders, not marketing |
| Set retention | delete or anonymize on a schedule, including copies |
| Know every copy | logs, traces, backups, analytics, the SMS provider |
| Support rights | find, export, correct and delete one person's data |

Pseudonymized data is still personal data if it can be linked back. Legal duties depend on jurisdiction (in Colombia, start with Law 1581 of 2012) and need legal advice.

## 4. Implementation lab

Node 22, built-in `crypto`. The key dictionary stands in for a KMS.

```js
import { randomBytes, createCipheriv, createDecipheriv, createHmac, createHash } from 'node:crypto';

const seal = (key, plaintext, aad) => {
  const iv = randomBytes(12);                                   // never reuse with the same key
  const c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
  const data = Buffer.concat([c.update(plaintext), c.final()]);
  return { iv, data, tag: c.getAuthTag() };
};
const open = (key, box, aad) => {
  const d = createDecipheriv('aes-256-gcm', key, box.iv, { authTagLength: 16 }).setAAD(Buffer.from(aad));
  d.setAuthTag(box.tag);
  return Buffer.concat([d.update(box.data), d.final()]);
};
const attempt = (label, work) => {
  try { console.log(label.padEnd(38), String(work())); }
  catch { console.log(label.padEnd(38), 'REFUSED (authentication failed)'); }
};

// envelope encryption: a data key per record, wrapped by a key that would live in a KMS
const kek = { 1: randomBytes(32), 2: randomBytes(32) };
const aad = 'clinic:10/patient:7/notes';
const dek = randomBytes(32);
const row = { body: seal(dek, 'allergic to penicillin', aad), wrapped: seal(kek[1], dek, aad), kekVersion: 1 };
const read = (r, context) => open(open(kek[r.kekVersion], r.wrapped, context), r.body, context);

attempt('read with correct context', () => read(row, aad));
attempt('row copied to another patient', () => read(row, 'clinic:20/patient:9/notes'));
attempt('one byte changed', () => {
  const data = Buffer.from(row.body.data); data[0] ^= 1;
  return read({ ...row, body: { ...row.body, data } }, aad);
});
const bodyBefore = row.body.data.toString('hex');
row.wrapped = seal(kek[2], open(kek[1], row.wrapped, aad), aad); row.kekVersion = 2; delete kek[1];
attempt('after rotating the wrapping key', () => read(row, aad));
console.log('body re-encrypted during rotation:', row.body.data.toString('hex') !== bodyBefore);

// tamper-evident audit log
const auditKey = randomBytes(32);
const link = (prev, e) => createHmac('sha256', auditKey).update(prev).update(JSON.stringify(e)).digest('hex');
const log = [];
for (const e of [{ who: 'u1', did: 'read', what: 'patient:7' }, { who: 'u2', did: 'export', what: 'clinic:10' }, { who: 'u1', did: 'logout' }])
  log.push({ e, mac: link(log.at(-1)?.mac ?? '', e) });
const firstBad = (l) => l.findIndex((r, i) => r.mac !== link(i ? l[i - 1].mac : '', r.e));
console.log('\naudit intact, first bad index:', firstBad(log));
console.log('entry 1 edited, first bad index:', firstBad(log.with(1, { ...log[1], e: { ...log[1].e, did: 'read' } })));
console.log('entry 1 removed, first bad index:', firstBad(log.toSpliced(1, 1)));
console.log('last entry removed, first bad index:', firstBad(log.slice(0, -1)));

// why a plain hash does not hide a low-entropy value
const phone = '3001234567';
const h = createHash('sha256').update(phone).digest('hex');
let found, t = Date.now();
for (let n = 3001000000; n < 3002000000; n++)
  if (createHash('sha256').update(String(n)).digest('hex') === h) { found = n; break; }
console.log('\nphone recovered from plain SHA-256:', found, `(search took ${Date.now() - t} ms)`);
```

Output:

```
read with correct context              allergic to penicillin
row copied to another patient          REFUSED (authentication failed)
one byte changed                       REFUSED (authentication failed)
after rotating the wrapping key        allergic to penicillin
body re-encrypted during rotation: false

audit intact, first bad index: -1
entry 1 edited, first bad index: 1
entry 1 removed, first bad index: 1
last entry removed, first bad index: -1

phone recovered from plain SHA-256: 3001234567 (search took 272 ms)
```

Read it:

- Copying a row or flipping a byte is refused.
- Rotation re-wrapped the data key without re-encrypting the body. If the **data key or plaintext** had leaked, rewrapping would not help.
- The chain caught an edit and a removal in the middle but **not removal of the last entry**. Publish the latest MAC, or a count, somewhere the writer cannot change. Someone holding the audit key can also rewrite the whole chain.
- A plain hash of a phone number fell to a search of a million candidates in under a third of a second. Real number ranges are larger but still searchable. Hashing is not anonymization; a keyed HMAC resists this only while the key is secret.

## 5. Failure scenario: the helpful backup

A developer copies a production dump to a laptop to debug. Disk encryption on the server was on, so the team believed the data was "encrypted at rest". The dump is plaintext. The laptop is stolen unlocked.

```mermaid
sequenceDiagram
  participant D as Developer
  participant DB as Production DB
  participant L as Laptop
  participant T as Thief
  D->>DB: pg_dump
  DB-->>L: plaintext rows
  Note over L: no retention, no record
  T->>L: reads patient data
```

Controls: no standing production read for developers; masked or synthetic data for debugging; time-limited, logged access; field encryption for the most sensitive columns; device encryption; and a tested incident process.

## 6. Production considerations

- Inventory data classes, keys, secrets and certificates, each with an owner.
- Practice rotating each secret before you must.
- Test restoring encrypted backups with the keys (Lesson 66).
- Decide what happens when the KMS is unreachable, and how long plaintext data keys may be cached.
- Alert on unusual decrypt or export volume.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Field encryption | dump leaks expose less | no normal search, key operations |
| Caching data keys | latency, fewer KMS calls | longer exposure in memory |
| mTLS everywhere | workload identity | certificate operations |
| Long audit retention | investigations | cost, and more personal data to guard |

## 8. Common mistakes

1. "Encrypted at rest" offered as protection from application bugs.
2. Keys stored next to the data.
3. TLS with certificate verification disabled.
4. Secrets in images, frontend bundles or `NEXT_PUBLIC_` variables.
5. Hashing identifiers and calling them anonymous.
6. Audit logs the application can edit.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For phone, appointment time and clinical note: who needs to read it, and which layer protects it?

**Level 2.** Run the lab. Add a blind index for phone lookup with HMAC and say what an attacker with the table learns.

**Level 3.** Write a zero-downtime rotation procedure for the SMS provider key and for the database password.

**Level 4.** A patient asks for deletion. Trace every copy in the booking SaaS and design the process, including backups and the audit trail.

## 10. System design questions

1. Design per-clinic encryption keys for 2,000 clinics. What does it buy and cost?
2. The KMS region fails. What still works?
3. Prove to a customer who accessed one record last month.

## 11. Interview preparation

- "What does encryption at rest protect?" Name the threat, then the ones it misses.
- "How do you manage secrets?" Short-lived identity first, manager, rotation, leak response.
- "What is Zero Trust?" A principle about per-access decisions, with a concrete change you would make.

## 12. Key takeaways

- Ask who holds the key and who can ask it to decrypt.
- Envelope encryption makes rotation cheap; it adds a dependency.
- Rotation that is rehearsed is rotation that works.
- The safest personal data is data you never kept.

## References

- [NIST SP 800-207: Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final)
- [CA/Browser Forum ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/)
- [OWASP cryptographic storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- [OWASP secrets management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

**Source types:** NIST 800-207 is guidance; certificate limits are industry requirements that can change; OWASP is community practice; legal points are not legal advice; the lab was run.

**Next:** Lesson 73 — Case study: chat application.
