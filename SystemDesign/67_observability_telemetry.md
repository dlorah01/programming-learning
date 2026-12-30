---
layout: default
title: "Lesson 67 — Logs, metrics, traces, OpenTelemetry, RED and USE"
---
# Lesson 67 — Logs, metrics, traces, OpenTelemetry, RED and USE

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 66](66_disaster_recovery_chaos.md)

**Phase:** 7 · **Prerequisites:** Lesson 14 · **Study time:** 3–4 hours

## 0. Retrieval warm-up

1. Why is retrying at three layers dangerous?
2. What does RPO measure, and what measures downtime?
3. Why can a request succeed while the SMS it promised is never sent, if there is no outbox?

<details markdown="1"><summary>Answers</summary>

1. Attempts multiply: 3 × 3 × 3 = 27 calls to the failing dependency.
2. RPO is the data you may lose, measured in time. RTO is how long recovery may take.
3. The database commit and the publish are two writes. A crash between them loses the second.
</details>

## 1. Learning objectives

You will be able to:

- choose between a log, a metric and a span for a given question;
- propagate trace context across HTTP calls and queues;
- instrument a service with RED and its resources with USE;
- predict metric cost from label cardinality;
- explain why percentiles cannot be averaged, and how sampling biases what you see.

## 2. Context and intuition

A receptionist in one of the 2,000 clinics says "booking was slow this morning". Monitoring built around known failures can tell you the CPU was fine. **Observability** is the ability to answer a question you did not prepare for, such as "slow for which clinic, in which step, since which deploy?", from the data the system already emits.

A frontend analogy: DevTools shows one browser's network waterfall. Distributed tracing is that waterfall across every service, for any user, after the fact.

| Signal | Question it answers | Unit of data | Cost grows with |
|---|---|---|---|
| Metric | Is something wrong? How much? Since when? | Number aggregated over time | Number of label combinations |
| Trace | Where did the time or the error go? | Tree of timed spans for one request | Traffic × spans × sample rate |
| Log | What exactly happened? | One event record | Traffic × lines × size |

The usual path in an incident is metric (alert) → trace (locate) → log (explain). It only works if the three share identifiers. That is **correlation**, and it is worth more than any single signal.

## 3. Technical foundations

### 3.1 Logs

- Write structured records (JSON), one event each, with stable field names.
- Attach `trace_id`, `span_id`, service name and version.
- Use levels with a rule: `error` means a person may need to act.
- Never log passwords, tokens, message bodies or patient data. Log identifiers. In a clinic system, telemetry that holds health data becomes a second sensitive database with weaker access control.

### 3.2 Metrics

| Type | Meaning | Example |
|---|---|---|
| Counter | Only goes up; you graph its rate | requests, errors |
| Gauge | Goes up and down | pool connections in use, queue depth |
| Histogram | Counts observations in buckets | request duration |

A **time series** is one unique combination of metric name and label values. **Cardinality** is the number of them. Lab arithmetic (worst case, every combination occurs):

```
p99 node A 50 | p99 node B 3000 | average of the two p99s 1525 | true p99 50
series: route, method, status = 720 | plus clinic_id = 1440000
```

The first line of the output shows percentiles; the second shows that 30 routes × 4 methods × 6 status codes is 720 series, and adding `clinic_id` for 2,000 clinics makes 1,440,000. A histogram multiplies that again by its bucket count. Rule: IDs with unbounded or large value sets go in spans and logs, not in metric labels.

**Percentiles do not average.** Node A served 9,900 requests with p99 = 50 ms. Node B served 100 with p99 = 3,000 ms. The average of the two p99s is 1,525 ms; if none of node A's requests took longer than 50 ms, the p99 of all 10,000 requests is still 50 ms, because node B's 100 requests are only 1% of the total. Ship histogram buckets, add them across instances, then compute the percentile (with bucket-width error). Note the other lesson in the same numbers: the global p99 hides that everyone routed to node B had a bad time, so also break down by instance and by tenant tier.

### 3.3 Traces

- A **trace** is one request's journey. A **span** is one timed operation with a name, attributes, status, and a parent.
- **Context propagation** carries the trace identity to the next process. The [W3C Trace Context](https://www.w3.org/TR/trace-context/) standard defines the `traceparent` header: `version-traceid-parentid-flags`.
- Inside one Node process, the context follows your `await` chain through `AsyncLocalStorage`.
- A queue breaks the chain unless you carry it. Store `traceparent` in the outbox row or message headers. The consumer extracts it and either continues the trace or starts a new one with a **span link** (better when one batch handles many requests, or work runs much later).

### 3.4 OpenTelemetry

OpenTelemetry (OTel) is a vendor-neutral standard: APIs, SDKs, semantic naming conventions, the OTLP wire protocol and the Collector. It is not a storage or dashboard product. You instrument once and choose backends separately.

```mermaid
flowchart LR
  subgraph App["Booking API and worker (Node)"]
    Code[Your code and auto-instrumentation] --> API[OTel API] --> SDK[OTel SDK<br/>sample, batch]
  end
  SDK -- OTLP --> Col[Collector<br/>filter, redact, sample, route]
  Col --> M[(Metrics store)]
  Col --> T[(Trace store)]
  Col --> L[(Log store)]
  M --> D[Dashboards and alerts]
  T --> D
  L --> D
```

**Responsibilities.** The API is what code calls and does nothing without an SDK. The SDK decides what to keep and ships it. The Collector is one place to redact and route, so changing vendor does not mean redeploying apps.

**Failure points.** A full SDK buffer drops data; an overloaded Collector drops data; a slow backend must never slow a booking. Export asynchronously, bound the queues, and alert on dropped telemetry.

**Versions to verify.** JS SDK 3.0 was [announced on 5 November 2026](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/): it requires Node 22.15.0 or later, merges tracing packages into `@opentelemetry/sdk-trace`, and reports the Logs signal as stable. Some documentation pages may still describe the earlier state. This lab ran with `@opentelemetry/sdk-trace` 3.2.0 and `@opentelemetry/api` 1.10.0 on Node 22.24.0. Most tutorials online still show the 2.x setup. On an older Node (22.13), npm installs 2.12.2 instead; the lab gives the same result there.

### 3.5 RED and USE

**RED**, for every request-driven service: **R**ate, **E**rrors, **D**uration (as a distribution).

**USE**, for every resource, from [Brendan Gregg](https://www.brendangregg.com/usemethod.html): **U**tilization, **S**aturation (work waiting), **E**rrors.

| Resource | Utilization | Saturation | Errors |
|---|---|---|---|
| CPU | busy % | run queue | — |
| DB pool | in use / max | callers waiting | acquire timeouts |
| Event loop | loop utilization | loop delay | — |
| Queue worker | busy slots | oldest message age | failures, DLQ count |
| Disk | busy %, space used | I/O queue | I/O errors |

RED says users are hurting. USE helps say which resource is why. Google's [SRE book](https://sre.google/sre-book/monitoring-distributed-systems/) offers a close relative, the four golden signals: latency, traffic, errors and saturation.

### 3.6 Sampling

| Method | Decides | Gains | Pays |
|---|---|---|---|
| Head | when the trace starts | cheap, simple, consistent if children follow the parent | drops most rare errors and slow requests |
| Tail | after the trace finishes | can keep all errors and slow traces | Collector must buffer, and all spans of a trace must reach the same instance |

Estimate (assumptions, not measurements): if all API traffic averages 116 RPS, that is about 10 M requests a day (116 × 86,400). At 6 spans each and 500 bytes a span, unsampled traces are about 30 GB a day before indexes. At 10% head sampling, 3 GB, but an error that happens 20 times a day is then expected to appear about twice. Metrics must count every request, never the sampled ones.

## 4. Implementation lab

A booking service calls a second HTTP "sms" service. Run with `@opentelemetry/api`, `sdk-trace`, `context-async-hooks` and `core` installed. The in-memory exporter and `SimpleSpanProcessor` are for the lab; production uses a batch processor and an OTLP exporter.

```js
import { createServer } from 'node:http';
import { context, propagation, trace, SpanStatusCode } from '@opentelemetry/api';
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';

const exporter = new InMemorySpanExporter();
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
propagation.setGlobalPropagator(new W3CTraceContextPropagator());
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }));
const tracer = trace.getTracer('lab');
const log = (msg, fields = {}) => {
  const c = trace.getActiveSpan()?.spanContext();
  console.log(JSON.stringify({ level: 'info', msg, ...fields, trace_id: c?.traceId.slice(0, 8) }));
};
const spanned = (name, parent, work) => tracer.startActiveSpan(name, {}, parent, async (span) => {
  try { return await work(); }
  catch (e) { span.setStatus({ code: SpanStatusCode.ERROR }); throw e; }
  finally { span.end(); }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const sms = createServer((req, res) => {                     // second "service"
  const parent = propagation.extract(context.active(), req.headers);
  spanned('sms.send', parent, async () => { await sleep(120); log('sms accepted'); res.end('ok'); });
});
await new Promise((r) => sms.listen(0, r));

await spanned('POST /bookings', context.active(), async () => {
  await spanned('db.insert', context.active(), () => sleep(15));
  await spanned('call sms', context.active(), async () => {
    const headers = {};
    propagation.inject(context.active(), headers);            // writes the traceparent header
    console.log('outgoing', Object.keys(headers).join(), headers.traceparent.replace(/-[0-9a-f]{32}-[0-9a-f]{16}-/, '-<trace>-<span>-'));
    await (await fetch(`http://127.0.0.1:${sms.address().port}`, { headers })).text();
  });
  log('booking created', { booking_id: 'b1' });
});

const spans = exporter.getFinishedSpans();
const ms = (s) => s.duration[0] * 1000 + s.duration[1] / 1e6;
const show = (parentId, depth) => spans
  .filter((s) => s.parentSpanContext?.spanId === parentId)
  .forEach((s) => { console.log(`${'  '.repeat(depth)}${s.name} ${Math.round(ms(s))} ms`); show(s.spanContext().spanId, depth + 1); });
show(undefined, 0);
console.log('distinct trace ids:', new Set(spans.map((s) => s.spanContext().traceId)).size);
sms.closeAllConnections(); sms.close();
```

Output (trace IDs differ on each run):

```
outgoing traceparent 00-<trace>-<span>-01
{"level":"info","msg":"sms accepted","trace_id":"c316bf7f"}
{"level":"info","msg":"booking created","booking_id":"b1","trace_id":"c316bf7f"}
POST /bookings 159 ms
  db.insert 16 ms
  call sms 142 ms
    sms.send 122 ms
distinct trace ids: 1
```

Read it: 159 ms in total, of which the SMS call took 142 ms and the database 16 ms. The 20 ms gap between `call sms` and `sms.send` is time the caller spent outside the server's handler (connection setup and transfer on a first request; the lab did not split it further). One trace ID across both services, and on both log lines.

### In NestJS

Start the SDK in a file loaded **before** the application (for example `node --import ./instrumentation.mjs dist/main.js`), because auto-instrumentation patches libraries as they load; ES module apps need the loader hook described in the [OTel JS docs](https://opentelemetry.io/docs/languages/js/). Then add manual spans only for business steps (`slot.reserve`, `reminder.schedule`). This NestJS setup was not run.

For the outbox, add a column and carry the header (not run):

```sql
ALTER TABLE outbox ADD COLUMN traceparent text;
```

The API fills it with `propagation.inject` in the same transaction as the booking; the worker calls `propagation.extract` before starting its span.

## 5. Failure scenario: the dashboard was green

```mermaid
sequenceDiagram
  participant U as Clinic
  participant A as API
  participant DB as PostgreSQL
  participant W as Worker
  participant S as SMS provider
  U->>A: POST /bookings
  A->>DB: booking + outbox row (traceparent)
  A-->>U: 201 in 160 ms
  Note over A: RED for the API is healthy
  W->>DB: poll outbox
  W->>S: send
  S--xW: slow, then errors
  Note over W,S: oldest message age grows, patients get no reminder
```

API RED stays green while the product is broken. The missing signals are **oldest outbox message age** and a **business metric**: reminders sent on time divided by reminders due. Instrument the outcome the user cares about, then the parts.

## 6. Production considerations

- Set a telemetry budget and review the top series and top log producers monthly.
- Propagate context through every boundary, including cron jobs (which start new traces).
- Mark deploys on dashboards.
- Control access to telemetry and set retention per signal.
- Monitor the monitoring from outside: a synthetic booking probe catches "nothing is reporting".
- Missing data is not zero. Alert on absence separately.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Auto-instrumentation | broad coverage in minutes | noise, overhead, no business meaning |
| Manual spans | meaning | code to maintain |
| Collector | central redaction, routing | another service to run |
| Vendor SDK | integrated features | migration cost |
| Wide events with many fields | ask new questions | storage and query cost |

## 8. Common mistakes

1. User or clinic ID as a metric label.
2. Averaging percentiles, or graphing only the average.
3. Logs with no trace ID.
4. A dashboard per component and none per user journey.
5. Computing error rate from sampled traces.
6. Losing context at the queue.
7. Personal data in span attributes or URLs.
8. Never testing that an alert or a trace appears.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For each, choose metric, span or log and justify: share of bookings that fail; why booking `b1` failed; which step makes p95 high.

**Level 2.** Run the lab. Make the SMS handler answer HTTP 500 and set its span status to error. Is `call sms` marked as an error? Change the caller so that it is.

**Level 3.** Add a worker to the lab that reads `traceparent` from an in-memory outbox. Produce one version that continues the trace and one that uses a span link. Say when you would pick each.

**Level 4.** Design telemetry for the booking SaaS with a fixed budget of 100,000 active series and 10 GB of traces a day. State the labels, sampling policy, what you refuse to collect, and how you would find one clinic's slowness anyway.

## 10. System design questions

1. p99 doubled after a deploy, but CPU is flat. Which signals do you read, in what order?
2. How do you tail-sample with several Collector instances?
3. A customer asks you to prove their data never reached your telemetry. What must be true in the design?

## 11. Interview preparation

- "Monitoring or observability, what is the difference?" Answer with a question you could not have predicted.
- "Why not log everything?" Give cost, noise and privacy, then what you keep.
- "How does a trace cross a queue?" Context in the message, extract, then child span or link.

Weak answers name tools. Strong answers start from the question to be answered and state the cost.

## 12. Key takeaways

- Metrics detect, traces locate, logs explain; shared IDs connect them.
- RED for services, USE for resources, plus at least one business outcome.
- Cardinality multiplies. Percentiles do not average.
- Sampling changes what you can see; count before you sample.
- Telemetry must never break or slow the request, and must not leak data.

## References

- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry documentation](https://opentelemetry.io/docs/) and [JavaScript](https://opentelemetry.io/docs/languages/js/)
- [OpenTelemetry JS SDK 3.0 announcement](https://opentelemetry.io/blog/2026/otel-js-sdk-3-0/)
- [Google SRE book: Monitoring distributed systems](https://sre.google/sre-book/monitoring-distributed-systems/)
- [Brendan Gregg: The USE method](https://www.brendangregg.com/usemethod.html)

**Source types:** W3C Trace Context is a standard; OpenTelemetry is an open specification whose JS package details are version-specific; RED, USE and golden signals are industry conventions; the traffic and storage figures are assumptions; the lab output is measured on one machine.

**Next:** Lesson 68 — SLIs, SLOs, error budgets, alerting, on-call and postmortems.
