---
layout: default
title: "Lesson 99 — Case study: social news feed"
---
# Lesson 99 — Case study: social news feed

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 98](98_case_analytics_platform.md)

**Phase:** 10 (case study) · **Prerequisites:** Lessons 34, 88 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. Fan-out on write versus on read?
2. What is a hot key?
3. Why prefer a cursor to an offset?

<details markdown="1"><summary>Answers</summary>

1. Prepare each follower's list when posting, versus gather and merge when reading.
2. A key that receives a disproportionate share of load.
3. It costs less at depth and stays stable when items are inserted.
</details>

## 1. Learning objectives

You will be able to:

- choose a fan-out strategy from numbers;
- separate candidate generation from ranking;
- page a changing feed;
- handle deletes, blocks and privacy changes;
- degrade gracefully.

Design it yourself for 40 minutes first.

## 2. Requirements

**Functional:** post, follow, read a feed, like, delete, block.

**Non-functional (assumed):** feed p95 300 ms; a new post visible to followers within seconds; a deleted or blocked item never shown; high availability over perfect ordering.

**Ask:** chronological or ranked? How skewed are follower counts? How much history?

## 3. Estimation (assumptions, not measurements)

1 million readers, 10 feed opens a day each ≈ 116 reads/s average. Each follows 100 authors. The model in section 5 uses an invented author population with ten accounts of 800,000 followers.

## 4. Design

```mermaid
flowchart LR
  A[Author] --> P[Post service] --> PDB[(Posts)]
  P --> OB[Outbox] --> Q[Queue] --> FW[Fan-out workers]
  FW --> TL[(Timelines:<br/>post ids per reader)]
  R[Reader] --> F[Feed service]
  F --> TL
  F -- large authors --> PDB
  F --> RK[Rank + filter<br/>deleted, blocked, private]
  RK --> HY[Hydrate from cache] --> R
```

**Why.** Store **ids** in timelines, not copies, so edits and deletes apply at read time. **Failure points:** fan-out backlog, a very popular author, a hot post, timeline cache loss (rebuild from posts and follows) and ranking service failure.

## 5. Implementation lab

```js
// Invented population: 1,000,000 readers; authors grouped by follower count
const groups = [
  { authors: 100_000, followers: 100, posts: 0.5 },
  { authors: 5_000, followers: 2_000, posts: 2 },
  { authors: 10, followers: 800_000, posts: 20 },
];
const reads = 1_000_000 * 10;                         // feed opens per day
const follows = 100;                                   // authors followed per reader
const followsBig = 3;                                  // of which very large accounts
const perDay = (n) => Math.round(n).toLocaleString('en-US');
function cost(threshold) {
  let writes = 0;
  for (const g of groups) if (g.followers <= threshold) writes += g.authors * g.posts * g.followers;
  const pulled = threshold === 0 ? follows : threshold >= 800_000 ? 0 : followsBig;
  const lookups = reads * (1 + pulled);               // 1 = own precomputed list
  return { writes, lookups: threshold === 0 ? reads * follows : lookups };
}
for (const [name, t] of [['fan-out on read', 0], ['fan-out on write', Infinity], ['hybrid (> 10,000 pulled)', 10_000]]) {
  const c = cost(t);
  console.log(name.padEnd(26), 'timeline writes/day', perDay(c.writes).padStart(13), '| read lookups/day', perDay(c.lookups).padStart(13));
}
console.log('\none post by a large account under fan-out on write:', perDay(800_000), 'inserts;',
  `at 100,000 inserts/s that is ${800_000 / 100_000} s`);

// Offset paging repeats items when new posts arrive; a cursor does not
let timeline = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const page1 = timeline.slice(0, 4);
timeline = [12, 11, ...timeline];
console.log('\npage 1             :', page1.join(' '));
console.log('offset page 2      :', timeline.slice(4, 8).join(' '));
console.log('cursor page 2 (< 7):', timeline.filter((id) => id < page1.at(-1)).slice(0, 4).join(' '));
```

Output:

```
fan-out on read            timeline writes/day             0 | read lookups/day 1,000,000,000
fan-out on write           timeline writes/day   185,000,000 | read lookups/day    10,000,000
hybrid (> 10,000 pulled)   timeline writes/day    25,000,000 | read lookups/day    40,000,000

one post by a large account under fan-out on write: 800,000 inserts; at 100,000 inserts/s that is 8 s

page 1             : 10 9 8 7
offset page 2      : 8 7 6 5
cursor page 2 (< 7): 6 5 4 3
```

Read it:

- Pure read fan-out costs a billion author lookups a day; pure write fan-out costs 185 million timeline writes, mostly from ten accounts.
- **Hybrid** pushes ordinary authors and pulls the large ones. Here both numbers become moderate.
- A lookup and a write do not cost the same, and lookups can be batched. Use the model to compare shapes, then measure.
- With offset paging, two new posts made the reader see `8 7` again. The cursor did not.

The threshold is a tuning value, not a law. A ranked feed needs a more complex cursor, for example a saved snapshot of ranked ids for the session.

## 6. Ranking

1. **Candidates:** recent posts from followed authors, perhaps recommendations.
2. **Filter:** deleted, blocked, not permitted.
3. **Score:** recency, affinity, engagement.
4. **Diversify** and page.

If ranking fails, fall back to newest first. Never fall back on the permission filter: if it cannot be checked, do not show the item.

## 7. Failure scenario: the celebrity post

A large account posts; fan-out jobs fill the queue and ordinary posts arrive twenty minutes late. Fix: separate queues and worker pools by author size, pull large authors at read time, and alert on the **age** of the oldest job, not only queue length.

## 8. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Fan-out on write | cheap reads | write amplification, storage, wasted work for inactive readers |
| Fan-out on read | cheap writes, fresh | expensive reads, tail latency |
| Hybrid | balances both | two paths and a merge |
| Ranked feed | relevance | evaluation, pagination, explanation |
| Skip inactive readers | less work | rebuild when they return |

## 9. Production considerations and common mistakes

- Make fan-out idempotent: a unique pair of reader and post.
- Trim timelines to a bounded length.
- Plan moderation, abuse limits and personal-data deletion.
- Mistakes: copying post content into every timeline; offset paging; one queue for all authors; filtering blocks only at fan-out time.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Change the threshold to 1,000 and explain the numbers.

**Level 2.** Simulate fan-out only to readers active in the last week.

**Level 3.** Design unfollow, block and account deletion.

**Level 4.** Design a ranked feed with stable paging, experiments and fallback.

## 11. System design questions

1. How do you count likes on a viral post?
2. How would you serve two regions?
3. When is a simple database query enough for a feed?

## 12. Interview preparation

Ask about skew and ratio of reads to writes. Present both pure strategies, then the hybrid, then what happens on delete and block.

## 13. Key takeaways

- Choose where to pay: on write or on read.
- Skew decides.
- Store references, filter at read.
- Page with a cursor.

## References

- [AWS Builders' Library: avoiding insurmountable queue backlogs](https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/)
- [Redis sorted sets](https://redis.io/docs/latest/develop/data-types/sorted-sets/)
- Kleppmann, *Designing Data-Intensive Applications*, the Twitter timeline example

**Source types:** the population and costs are invented for comparison; the strategies are established design patterns; the lab is arithmetic and a paging demonstration that was run.

**Next:** Lesson 100 — Case study: image processing service.
