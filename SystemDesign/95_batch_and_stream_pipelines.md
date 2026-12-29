---
layout: default
title: "Lesson 95 — ETL/ELT, batch, streams, Spark and Kafka Streams"
---
# Lesson 95 — ETL/ELT, batch, streams, Spark and Kafka Streams

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 94](94_analytical_storage.md)

**Phase:** 10 · **Prerequisites:** Lessons 55, 94 · **Study time:** 5 hours

## 0. Retrieval warm-up

1. What is a consumer offset?
2. Why can a message be processed twice?
3. What is the grain of a fact table?

<details markdown="1"><summary>Answers</summary>

1. The consumer's position in a partition.
2. A failure between doing the work and recording progress.
3. What one row represents.
</details>

## 1. Learning objectives

You will be able to:

- choose ETL or ELT, batch or streaming;
- use event time, windows and watermarks;
- design a pipeline that can restart and backfill;
- state what "exactly once" covers;
- decide when Spark or Kafka Streams is justified.

## 2. Context and intuition

A pipeline moves and reshapes data. The interesting part is not the happy path but the rerun: after a crash, a bug or a new definition.

- **ETL:** transform before loading.
- **ELT:** load raw data, then transform inside the analytical store, keeping the raw copy for reprocessing.
- **Batch:** bounded input, run periodically. **Stream:** unbounded input, run continuously.

Choose by how fresh the answer must be. A daily report does not need a stream processor.

## 3. Technical foundations

```mermaid
flowchart LR
  S[(Source)] --> L[(Durable log or raw files)]
  L --> P[Processor]
  P <--> CK[(Checkpoint: position + state)]
  P --> K[(Idempotent sink)]
  P --> D[Bad or late records]
  L -. replay for backfill .-> P2[New version of processor] --> K2[(New table)]
```

**Why.** A replayable input makes recovery possible, a checkpoint limits rework, and an idempotent sink makes rework harmless. **Failure points:** retention shorter than the outage, a poison record, state too large, uneven partitions and a changed input schema.

### 3.1 Time

**Event time** is when it happened; **processing time** is when you saw it. A **window** groups by time: tumbling (no overlap), sliding or session. A **watermark** is the processor's estimate that earlier events are unlikely to arrive. Waiting longer is more complete and less fresh. Late records must be dropped, corrected or reported, deliberately.

### 3.2 Recovery and "exactly once"

Recovery replays from the last checkpoint, so work repeats. [Spark Structured Streaming](https://spark.apache.org/docs/latest/streaming/index.html) uses checkpoints and write-ahead logs; end-to-end results also depend on the source being replayable and the sink tolerating replays. [Kafka Streams](https://kafka.apache.org/documentation/streams/) `exactly_once_v2` covers consuming, state and producing **within Kafka**. It does not stop a repeated email or external API call.

## 4. Implementation lab

A small Node simulation of windows, watermarks and recovery. It is not Spark or Kafka.

```js
// A tiny event-time window job: count bookings per minute. Times are in seconds.
const events = [
  [1, 5], [2, 20], [3, 50], [4, 70], [5, 58], // 58 is out of order
  [6, 95], [7, 130], [8, 40], [9, 150],       // 40 arrives very late
].map(([id, at]) => ({ id, at }));

function run({ lateness, crashAfter, checkpointEvery = 3, sinkMode }) {
  const sink = new Map();              // survives crashes (an external table)
  let checkpoint = { offset: 0, open: {}, seen: -Infinity };
  const dropped = new Set();
  const emit = (w, n) => sink.set(w, sinkMode === 'upsert' ? n : (sink.get(w) ?? 0) + n);
  let crashed = false;
  for (;;) {
    let { offset, open, seen } = structuredClone(checkpoint);
    let restart = false;
    for (; offset < events.length; offset++) {
      const e = events[offset], w = Math.floor(e.at / 60);
      seen = Math.max(seen, e.at);
      const watermark = seen - lateness;
      if ((w + 1) * 60 <= watermark) dropped.add(e.id);
      else open[w] = (open[w] ?? 0) + 1;
      for (const k of Object.keys(open)) if ((+k + 1) * 60 <= watermark) { emit(+k, open[k]); delete open[k]; }
      if (!crashed && offset + 1 === crashAfter) { crashed = true; restart = true; break; }
      if ((offset + 1) % checkpointEvery === 0) checkpoint = structuredClone({ offset: offset + 1, open, seen });
    }
    if (restart) continue;             // resume from the last checkpoint
    for (const [k, n] of Object.entries(open)) emit(+k, n); // end of input
    return { counts: [...sink].sort((a, b) => a[0] - b[0]).map(([w, n]) => `m${w}=${n}`).join(' '), dropped: [...dropped] };
  }
}
const show = (name, r) => console.log(name.padEnd(32), r.counts.padEnd(20), 'dropped:', JSON.stringify(r.dropped));
console.log('truth: m0=5 m1=2 m2=2');
show('lateness 0s', run({ lateness: 0, sinkMode: 'upsert' }));
show('lateness 30s', run({ lateness: 30, sinkMode: 'upsert' }));
show('lateness 120s', run({ lateness: 120, sinkMode: 'upsert' }));
show('crash after 5, upsert sink', run({ lateness: 0, sinkMode: 'upsert', crashAfter: 5 }));
show('crash after 5, additive sink', run({ lateness: 0, sinkMode: 'add', crashAfter: 5 }));
```

Output:

```
truth: m0=5 m1=2 m2=2
lateness 0s                      m0=3 m1=2 m2=2       dropped: [5,8]
lateness 30s                     m0=4 m1=2 m2=2       dropped: [8]
lateness 120s                    m0=5 m1=2 m2=2       dropped: []
crash after 5, upsert sink       m0=3 m1=2 m2=2       dropped: [5,8]
crash after 5, additive sink     m0=6 m1=2 m2=2       dropped: [5,8]
```

Read it:

- With no lateness allowance, two records were dropped and the first minute was wrong. More allowance fixed it, at the cost of waiting.
- After a crash, the upsert sink gave the same result as without the crash. The additive sink counted a window twice.
- A wrong total of 6 looks as believable as a right one. Reconcile against the source.

Real engines differ: for example, the output is often written inside a transaction or with a batch id, and watermarks are tracked across partitions.

## 5. Choosing tools

| Need | Start with |
|---|---|
| Hourly or daily reports on modest data | SQL and a scheduled job |
| Large joins and backfills beyond one machine | a distributed engine such as Spark |
| Continuous per-key processing from Kafka, inside your service | Kafka Streams (JVM; your Scala helps) |
| Simple per-message side effects in Node | an idempotent consumer |

For the clinic SaaS, SQL over change data is probably enough for a long while.

## 6. Failure scenario: the backfill that hurt production

A two-year backfill reads the primary database at full speed; booking latency rises and reminders for old appointments are sent again.

Prevention: read from the raw copy or a replica, throttle, write to a new table and swap after checks, and **disable external side effects** in replay mode.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Batch | simple, easy reruns | stale results |
| Stream | fresh | state, time semantics, operations |
| ELT | raw data for reprocessing | storage and governance of raw data |
| Longer watermark | completeness | delay and more state |
| Lambda (batch plus stream paths) | correction by batch | two implementations |

## 8. Production considerations and common mistakes

- Monitor consumer lag, data age, rejected and late counts, and row-count checks.
- Make every job rerunnable for a given time range.
- Mistakes: processing time used as event time; additive writes; no quarantine for bad records; time zones ignored; assuming order across partitions.

## 9. Exercises

No answers are given. Send yours for feedback.

**Level 1.** For three reports, choose batch or stream and give the freshness need.

**Level 2.** Add a correction path that updates a window when a late record arrives.

**Level 3.** Write an incremental SQL job that is safe to run twice for the same day.

**Level 4.** Design reprocessing for a fixed bug in revenue logic: input, isolation, verification, switch and rollback.

## 10. System design questions

1. The source keeps seven days and the consumer was down for ten. Now what?
2. How do you handle a phone that syncs yesterday's events today?
3. What does your pipeline promise to its users?

## 11. Interview preparation

State source, replay, state, time semantics, sink idempotency and how you detect wrong results. Say where "exactly once" ends.

## 12. Key takeaways

- Design for rerun.
- Event time differs from arrival time.
- Checkpoints repeat work; sinks must tolerate it.
- Use the smallest tool that meets freshness.

## References

- [Spark Structured Streaming](https://spark.apache.org/docs/latest/streaming/index.html)
- [Kafka Streams documentation](https://kafka.apache.org/documentation/streams/)
- Akidau et al., "The Dataflow Model", VLDB 2015
- Kleppmann, *Designing Data-Intensive Applications* (O'Reilly)

**Source types:** engine guarantees are vendor-specific and version-dependent; watermark concepts come from stream-processing research and practice; tool choices are judgment; the lab is a simplified simulation that was run.

**Next:** Lesson 96 — Inverted indexes, Elasticsearch and OpenSearch.
