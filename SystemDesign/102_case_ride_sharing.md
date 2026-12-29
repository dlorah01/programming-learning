---
layout: default
title: "Lesson 102 — Case study: ride sharing"
---
# Lesson 102 — Case study: ride sharing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 101](101_case_video_streaming.md)

**Phase:** 10 (case study) · **Prerequisites:** Lessons 29, 73 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. How does a server push messages to a phone?
2. What is a shard key for location data likely to suffer from?
3. Why is check-then-write unsafe?

<details markdown="1"><summary>Answers</summary>

1. Over a held connection such as a WebSocket, or a platform push service when the app is not connected.
2. Hot spots: dense areas and events.
3. Others can change the value between the check and the write.
</details>

## 1. Learning objectives

You will be able to:

- separate fast-changing location data from durable trip data;
- search nearby with a spatial index;
- assign a driver exactly to one trip at a time;
- model the trip lifecycle;
- degrade by area when something fails.

Design it yourself for 40 minutes first.

## 2. Requirements

**Functional:** drivers share location; riders request; match; track the trip; price; pay.

**Non-functional (assumed):** match offer within a few seconds; one driver on at most one active trip; trip records durable; location data may be briefly stale.

**Ask:** which cities? Pooled rides? Scheduled rides? Matching one by one or in batches? Legal limits on keeping location?

## 3. Estimation (assumptions, not measurements)

- 100,000 active drivers sending every 4 s = **25,000 updates/s**.
- At 100 bytes each, 2.5 MB/s and about 216 GB a day if all history were kept.
- 1 million trips a day ≈ 12/s average, perhaps 100/s peak.

Location is high-volume and disposable. Trips are low-volume and precious.

## 4. Design

```mermaid
flowchart LR
  D[Driver app] <--> GW[Connection gateway]
  R[Rider app] <--> GW
  GW --> LOC[Location service] --> IDX[(In-memory spatial index<br/>partitioned by area)]
  LOC --> LOG[(Location log, sampled)]
  GW --> TRIP[Trip service] --> DB[(Trips, driver state, outbox)]
  TRIP --> MATCH[Matching] --> IDX
  MATCH --> ETA[Routing / ETA]
  MATCH --> DB
  DB --> Q[Events] --> PAY[Payments, receipts, analytics]
```

**Why.** The newest position lives in memory with an expiry and can be rebuilt within seconds from the next updates. Assignment and trips are in a transactional store. **Failure points:** gateway restarts (mass reconnect), a hot area, stale positions, the routing provider and a lost offer response.

### 4.1 Spatial index

Divide the map into cells. To find neighbors, look in the rider's cell **and those around it**, expanding if too few. Libraries and tools include [H3](https://h3geo.org/) (hexagons), geohash, [PostGIS](https://postgis.net/documentation/) and [Redis geospatial](https://redis.io/docs/latest/develop/data-types/geospatial/) commands.

Straight-line distance only shortlists candidates. A river can make the nearest driver a long drive, so rank the shortlist by estimated arrival time.

### 4.2 Trip states

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> offered: driver reserved
  offered --> requested: declined or timed out
  offered --> accepted
  accepted --> in_progress
  in_progress --> completed
  requested --> cancelled
  accepted --> cancelled
```

## 5. Implementation lab

A flat square city with random drivers, and PostgreSQL 16 for assignment.

```js
import pg from 'pg';
// Positions in metres on a flat city square: a simplification of latitude/longitude
let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const drivers = Array.from({ length: 20000 }, (_, id) => ({ id, x: rnd() * 20000, y: rnd() * 20000 }));
const CELL = 500, key = (cx, cy) => `${cx}:${cy}`;
const grid = new Map();
for (const d of drivers) {
  const k = key(Math.floor(d.x / CELL), Math.floor(d.y / CELL));
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(d);
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const nearest = (p, list) => list.reduce((best, d) => (!best || dist(p, d) < dist(p, best) ? d : best), null);
const around = (p, r) => {
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL), out = [];
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) out.push(...(grid.get(key(cx + i, cy + j)) ?? []));
  return out;
};
let wrongOwn = 0, wrongRing = 0, own = 0, ring = 0;
const riders = Array.from({ length: 1000 }, () => ({ x: 1000 + rnd() * 18000, y: 1000 + rnd() * 18000 }));
for (const p of riders) {
  const truth = nearest(p, drivers);
  const a = around(p, 0), b = around(p, 1);
  own += a.length; ring += b.length;
  if (nearest(p, a)?.id !== truth.id) wrongOwn++;
  if (nearest(p, b)?.id !== truth.id) wrongRing++;
}
console.log(`own cell only   : ${(own / 1000).toFixed(0).padStart(4)} candidates, nearest missed ${wrongOwn}/1000`);
console.log(`cell + 8 around : ${(ring / 1000).toFixed(0).padStart(4)} candidates, nearest missed ${wrongRing}/1000`);
console.log(`full scan       : ${drivers.length} candidates`);

// Two dispatchers must not give one driver two trips
const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres', max: 25 });
await pool.query(`CREATE TABLE driver (id int PRIMARY KEY, trip int); INSERT INTO driver VALUES (1, NULL), (2, NULL), (3, NULL)`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const naive = await Promise.all(Array.from({ length: 10 }, async (_, trip) => {
  const free = (await pool.query('SELECT trip FROM driver WHERE id = 1')).rows[0].trip === null;
  await sleep(20);
  if (free) await pool.query('UPDATE driver SET trip = $1 WHERE id = 1', [trip]);
  return free;
}));
console.log('\nread then write : riders told they got driver 1 =', naive.filter(Boolean).length);
await pool.query('UPDATE driver SET trip = NULL');
const claim = (trip) => pool.query(`UPDATE driver SET trip = $1
  WHERE id = (SELECT id FROM driver WHERE trip IS NULL AND id = ANY($2) ORDER BY array_position($2, id) FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING id`, [trip, [1, 2, 3]]);
const got = (await Promise.all(Array.from({ length: 10 }, (_, t) => claim(t)))).flatMap((r) => r.rows.map((x) => x.id));
console.log('atomic claim    : drivers assigned', JSON.stringify(got.sort()), '| riders without a driver =', 10 - got.length);
await pool.end();
```

Output:

```
own cell only   :   12 candidates, nearest missed 168/1000
cell + 8 around :  112 candidates, nearest missed 0/1000
full scan       : 20000 candidates

read then write : riders told they got driver 1 = 10
atomic claim    : drivers assigned [1,2,3] | riders without a driver = 7
```

Read it:

- Searching only the rider's cell missed the nearest driver 168 times in 1,000.
- Including the neighbors found it every time **in this dense sample**. In sparse areas the search must keep expanding until no unsearched cell could be closer.
- Reading then writing promised one driver to ten riders.
- The atomic claim with [`SKIP LOCKED`](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) gave each driver once. The rest must wait, retry or widen the search.

An offer also needs an expiry, and acceptance must check that the offer is still valid, as with booking holds (Lesson 90).

## 6. Scaling and hot areas

Partition by geography so matching stays local. Cells on partition borders need queries to neighbors. A stadium exit makes one cell hot: split it into finer cells, batch matching over a short window, and apply admission limits.

## 7. Failure scenario: a gateway restarts

Fifty thousand phones reconnect at once and overload authentication and the next gateway. Use randomized backoff, connection draining, spare capacity and resumable sessions. After reconnect, the client asks for the current trip state; it must not rely on missed messages.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Positions in memory | fast, cheap | lost on failure, rebuilt |
| Frequent updates | accurate matching | battery, load |
| Nearest first | simple | not globally best |
| Batched matching | better overall assignment | added wait |
| Small cells | fewer candidates | more cells and movement between them |

## 9. Production considerations and common mistakes

- Location is sensitive personal data: limit access, coarsen old points and set retention.
- Degrade per city; keep trips in progress working if matching fails.
- Mistakes: writing every ping to the trip database; no expiry on positions; matching on straight-line distance only; trusting client time and position without checks.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Change the cell size to 100 m and 2 km and explain the candidate counts.

**Level 2.** Make drivers sparse and implement an expanding search.

**Level 3.** Add offers that expire and reassignment.

**Level 4.** Design two cities and a border, a stadium surge and a region failure.

## 11. System design questions

1. What happens if the location index for one area is lost?
2. How do you stop a driver accepting an expired offer?
3. What would you change for pooled rides?

## 12. Interview preparation

Split location from trips at once. Show the update rate. Then cover the index, assignment correctness and one hot-spot case.

## 13. Key takeaways

- Treat ephemeral and durable data differently.
- Search neighbors, not only one cell.
- Claim atomically.
- Geography is a natural, uneven partition key.

## References

- [H3 documentation](https://h3geo.org/)
- [PostGIS documentation](https://postgis.net/documentation/)
- [Redis geospatial](https://redis.io/docs/latest/develop/data-types/geospatial/)
- [PostgreSQL locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE)

**Source types:** database behavior is PostgreSQL-specific and was run; volumes and targets are assumptions; the flat-square geometry is a simplification; the design is judgment and does not describe any company's system.

**Next:** Lesson 103 — Case study: food delivery.
