---
layout: default
title: "Lesson 100 — Case study: image processing service"
---
# Lesson 100 — Case study: image processing service

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 99](99_case_news_feed.md)

**Phase:** 10 (case study) · **Prerequisites:** Lesson 61 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. Why upload straight to object storage with a signed URL?
2. Why can a queue job run twice?
3. What does a dead-letter queue need besides existing?

<details markdown="1"><summary>Answers</summary>

1. Large bytes do not pass through your API, and permission is narrow and temporary.
2. A failure or timeout between the work and the acknowledgment.
3. Monitoring, ownership and a way to replay or discard.
</details>

## 1. Learning objectives

You will be able to:

- design an asynchronous CPU-heavy pipeline;
- size workers from measured processing time;
- protect decoders from hostile input;
- make jobs idempotent;
- serve derived images through a CDN with access control.

Design it yourself for 30 minutes first.

## 2. Requirements

**Functional:** upload a photo, produce several sizes, show status, delete.

**Non-functional (assumed):** 95% processed within 30 seconds at peak; originals durable; private images stay private; malicious files cannot harm the service.

**Ask:** which formats and maximum size? Are sizes fixed or arbitrary? Are images public? How long are originals kept?

## 3. Estimation (assumptions, plus one measurement)

- 500,000 uploads/day ≈ 5.8/s average; assume 30/s peak.
- The lab took about 0.7 s of one thread for three sizes of a 12-megapixel image. So peak needs about 30 × 0.7 = 21 busy cores; with a 60% target utilization, about 35.
- 500,000 × 5 MB = 2.5 TB of originals a day, roughly 900 TB a year. Retention is the biggest cost question.

Measure on the target instance type with real photos; this figure came from a small shared machine and synthetic noise.

## 4. Design

```mermaid
flowchart LR
  C[Client] -- ask to upload --> API
  API -- signed URL --> C
  C -- bytes --> IN[(Incoming bucket)]
  IN -- event --> Q[Queue]
  Q --> W[Isolated workers<br/>validate, decode, resize]
  W --> OUT[(Derived bucket)]
  W --> DB[(Image records)]
  Q -. repeated failure .-> D[DLQ]
  V[Viewer] --> CDN --> OUT
```

**Why.** The queue absorbs bursts and workers scale on the age of the oldest job. Untrusted files stay apart from served files. **Failure points:** crafted files, memory exhaustion, poison jobs, duplicate events, a lost event and stale CDN copies.

States: `pending → processing → ready | rejected | failed`. A sweeper finds uploads that never got an event.

## 5. Implementation lab

Real image work with the `sharp` library.

```js
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import os from 'node:os';
sharp.concurrency(1); // one thread per image, so the timing is easy to reason about

const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#888',
  noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).jpeg({ quality: 85 })
  .withExif({ IFD0: { Copyright: 'patient name here' } }).toBuffer();
const flat = await sharp({ create: { width: 12000, height: 12000, channels: 3, background: '#000' } }).png().toBuffer();
const MB = (n) => (n / 1e6).toFixed(2) + ' MB';

// 1. Read the header before decoding
async function admit(buf, maxPixels = 40e6) {
  const m = await sharp(buf).metadata();
  const pixels = m.width * m.height;
  return `${m.format} ${MB(buf.length)} file, ${MB(pixels * 3)} decoded RGB -> ${pixels <= maxPixels ? 'accept' : 'reject'}`;
}
console.log('photo     :', await admit(photo));
console.log('flat image:', await admit(flat));

// 2. Deterministic output key, so a repeated job does no extra work
const store = new Map();
let encodes = 0;
async function job(buf, width) {
  const key = `${createHash('sha256').update(buf).digest('hex').slice(0, 12)}/v1/w${width}.webp`;
  if (!store.has(key)) { encodes++; store.set(key, await sharp(buf, { limitInputPixels: 40e6 }).rotate().resize({ width }).webp({ quality: 80 }).toBuffer()); }
  return key;
}
const t = performance.now();
for (const w of [200, 800, 1600]) await job(photo, w);
const ms = performance.now() - t;
for (const w of [200, 800, 1600]) await job(photo, w); // redelivered
console.log(`\n3 sizes: ${encodes} encodes after 6 jobs, about ${Math.round(ms / 50) * 50} ms on this machine (${os.cpus().length} CPUs)`);
for (const [k, v] of store) console.log('  ', k.split('/')[2].padEnd(10), (v.length / 1e3).toFixed(1) + ' kB');
console.log('metadata kept in input :', Boolean((await sharp(photo).metadata()).exif));
console.log('metadata kept in output:', Boolean((await sharp([...store.values()][0]).metadata()).exif));
```

Output:

```
photo     : jpeg 5.61 MB file, 36.00 MB decoded RGB -> accept
flat image: png 0.42 MB file, 432.00 MB decoded RGB -> reject

3 sizes: 3 encodes after 6 jobs, about 700 ms on this machine (2 CPUs)
   w200.webp  0.2 kB
   w800.webp  22.6 kB
   w1600.webp 400.0 kB
metadata kept in input : true
metadata kept in output: false
```

Read it:

- A 0.42 MB file expands to 432 MB when decoded. **File size does not bound memory**; check dimensions first and set [`limitInputPixels`](https://sharp.pixelplumbing.com/api-constructor).
- The deterministic key (content, pipeline version, size) turned redelivery into no work. Changing the pipeline means changing `v1`.
- The input carried metadata; the output did not. Apply orientation before dropping it, as `rotate()` does here. Uploaded photos can hold location data.
- The lab's store is a `Map`; concurrent workers can both encode the same key, which is wasteful but harmless because the result is the same object.

## 6. Security

Follow the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html): allow few formats, check content and not only the extension, limit bytes and pixels, keep decoders patched, run workers without network access or broad credentials, and serve user content from a separate domain.

## 7. Failure scenario: the poison image

One file crashes the decoder and the process. The job returns to the queue, and crashes the next worker, and the next. Fix: limit delivery attempts, send it to the DLQ, mark the image failed, isolate decoding in a process with memory and time limits, and alert.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Precompute sizes | fast, predictable reads | storage and wasted sizes |
| Resize on request | only what is used | latency; abuse through arbitrary sizes |
| Containers | steady load, control | capacity management |
| Functions | scale to bursts | limits, cold starts, per-use cost |
| Managed image service | little to operate | cost and lock-in |

If resizing on request, allow only a fixed list of sizes or signed URLs.

## 9. Production considerations and common mistakes

- Separate queues for interactive uploads and bulk backfills.
- Delete original, derivatives, records and CDN copies together.
- Mistakes: processing in the API request; trusting the content type; public originals; no job version; scaling only on CPU while the queue grows.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Recalculate workers for 100/s peak.

**Level 2.** Run the lab with a pool limited to two concurrent jobs and measure memory.

**Level 3.** Build the worker with retries, DLQ and a status endpoint in NestJS.

**Level 4.** Design reprocessing of one billion images for a new format without delaying new uploads.

## 11. System design questions

1. How does a private image stay private behind a CDN?
2. What if the storage event is lost?
3. When would you use a GPU?

## 12. Interview preparation

Draw upload, queue, worker, storage and delivery. Then discuss idempotency, backpressure and hostile input. Show the core calculation.

## 13. Key takeaways

- Keep heavy work out of the request.
- Bound pixels, memory, time and retries.
- Derive output names from input and version.
- Retention dominates cost.

## References

- [sharp: constructor options](https://sharp.pixelplumbing.com/api-constructor)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [AWS Builders' Library: avoiding insurmountable queue backlogs](https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/)

**Source types:** library behavior is version-dependent and was observed; the security list follows OWASP; volumes and utilization are assumptions; the timing is one measurement on a small machine.

**Next:** Lesson 101 — Case study: video streaming.
