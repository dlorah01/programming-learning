---
layout: default
title: "Learning Journal — cumulative"
---
# Learning Journal — cumulative

[Course index](index.md) · [Roadmap](00_roadmap.md)

New material is appended under each heading; earlier entries are kept.

## Architectural principles

| Principle | Meaning | From |
|---|---|---|
| Requirements before technology | Name the problem and its measurable target first | [L1](01_software_architecture_fundamentals.md) |
| Everything trades something | If you see no cost, you have not found it yet | [L1](01_software_architecture_fundamentals.md) |
| Simplest adequate design | Meet current needs with a credible path to the next stage | [L1](01_software_architecture_fundamentals.md) |
| Spend effort on reversibility | Deliberate longest on decisions that are expensive to undo | [L1](01_software_architecture_fundamentals.md) |
| Enforce invariants where concurrency meets | Put correctness at the shared authority, often the database | [L1](01_software_architecture_fundamentals.md) |
| A quality needs a measure and conditions | Otherwise it cannot be designed or tested | [L2](02_requirements_quality_attributes.md) |
| Targets per operation | Booking, search and reports need different guarantees | [L2](02_requirements_quality_attributes.md) |
| Own your assumptions | Give each a check and state what changes if false | [L2](02_requirements_quality_attributes.md) |
| An estimate must inform a decision | Aim for the order of magnitude, state what it means | [L3](03_estimation_fundamentals.md) |
| Size for peak, failure and recovery | Averages hide the binding case | [L3](03_estimation_fundamentals.md) |
| One diagram, one question | Mixed views hide answers | [L4](04_diagrams_adrs_documentation.md) |
| Record why, evidence and triggers | Lets a later team change a decision safely | [L4](04_diagrams_adrs_documentation.md) |
| Surface ambiguous business rules | A rule such as "on time" shapes the data and failure design | [L5](05_design_method_v1.md) |
| Know whether work waits or computes | It decides the concurrency model | [L7](07_processes_threads_concurrency.md) |
| Bound all concurrency and queues | Unbounded work moves failure elsewhere | [L7](07_processes_threads_concurrency.md) |
| Say what survives which failure | Success is only as strong as what was made durable | [L8](08_memory_cpu_io_filesystems.md) |
| Prefer atomic statements and constraints to locks | Fewer ways to get timing wrong | [L9](09_synchronization_races_deadlocks.md) |
| Every wait has a deadline, every queue a maximum | Breaks hidden cycles and limits overload | [L9](09_synchronization_races_deadlocks.md) |
| Refuse work you cannot finish usefully | Protects goodput under overload | [L10](10_latency_throughput_backpressure.md) |
| A broken connection means unknown outcome | Transport acknowledgement is not proof the application acted | L11 |
| Every network hop has state, limits and lifetimes | Know the idle timeouts and port limits on the path | L11 |
| Every hop is its own connection | Protocol, encryption, timeout and trust are decided per hop | L12 |
| Expiry is designed out, not remembered | Automate renewal and check what is served | L12 |
| The transport is not the delivery guarantee | Sequence, store, replay and deduplicate what matters | L13 |
| Bound time and concurrency on every hop | Unbounded waiting turns a slow dependency into your outage | L14 |
| Retry at one layer | Layered retries multiply load | L14 |
| Do not hold a scarce resource across a remote call | The remote latency becomes your capacity limit | L15 |
| Hide the decisions likely to change | Limits how far change spreads | L16 |
| Business code does not import infrastructure, where rules are worth protecting | Testable core, replaceable edges | L17 |
| One model has one meaning within one boundary | Prevents blurred, contested models | L18 |
| Start as simple as the drivers allow and record what would change it | Avoids paying for unneeded distribution | L19 |
| Design the API as a contract, not a table dump | Clients depend on it longer than on your code | L20 |
| Design for repetition and change | Retries and old clients are certain | L21 |
| Choose interfaces from consumer needs | Release control and waiting needs differ | L22 |
| Authorize the specific object, default deny | A valid login is not permission | L23 |
| One fact, one owner | Copies drift | L25 |
| Replicate for availability, back up for recovery | A replica copies mistakes | L28 |
| Schema changes must suit old and new code | Both run during a deploy | L30 |
| Plan for the cache being empty | It becomes a critical dependency | L33 |
| Say what you will not build, and what would reopen it | Avoids premature complexity | L35 |
| Size for the failure case | One instance will be missing | L37 |
| Bound every queue, in time | Stale work destroys useful throughput | L40 |
| Treat remote outcomes as three-valued | Store and reconcile `unknown` | L44 |
| Order by causality, not wall clock | Use versions, not client timestamps | L45 |
| State the guarantee per read path | Not one label for the whole system | L46 |
| Decide partition behavior per operation | Include the user message | L47 |
| Prefer ownership to merging | One home per record avoids conflicts | L48 |
| Buy consensus, do not build it | Use proven implementations for coordination | L49 |
| Enforce exclusivity at the resource | Do not trust a holder to know it expired | L50 |
| Keep an invariant in one store | Avoid distributed transactions by design | L51 |
| Commit the dedup record with the effect | One atomic step | L52 |
| Synchronous only for what the user needs now | Defer the rest with status and retries | L54 |
| Classify failures before retrying | Transient, permanent, dependency down | L56 |
| Never dual-write | Outbox or log capture | L57 |
| Put irreversible steps after the pivot | Compensate only what can be undone | L58 |
| Prefer an audit table unless history is the domain | Event sourcing is a costly default | L59 |
| Isolate work by urgency and tenant | Reserve capacity per class | L60 |
| Treat customer URLs as hostile input | Check addresses and isolate egress | L62 |
| Remove hard dependencies from critical paths | Series availability multiplies | L64 |
| Retry at one layer, with a budget | Retries multiply across layers | L65 |
| Prove recovery with drills | RPO and RTO are measured, not declared | L66 |
| Instrument the outcome the user cares about, then the parts | A green API can hide a broken product | L67 |
| Page on user impact and budget burn, not on causes | Pages stay actionable | L68 |
| Deny by default and layer independent controls | One bug must not expose everything | L69 |
| Authorize every object on the server, deny by default | Being logged in is not permission | L70 |
| Keep data separate from instructions, per context | Root of injection attacks | L71 |
| Keep only the personal data you need, and know every copy | Data not kept cannot leak | L72 |
| Persist first, push second | A lost push is repaired by sync | L73 |
| Never serve from a place the uploader can still write | Verification must stay true | L74 |
| Keep state and secrets out of images and containers | Containers are disposable and layers persist | L76 |
| Describe desired state and reconcile continuously | Missed events repair themselves | L77 |
| Choose the smallest platform that meets the need | Operating a platform is a cost | L78 |
| Give each workload its own narrow, temporary identity | Limits the blast radius of a compromise | L79 |
| Choose the requirement and category before the product | Products change and differ | L80 |
| Build once and promote the same digest | What you test is what you run | L81 |
| Tolerate a new value before producing it | Rollback and mixed versions stay safe | L82 |
| Choose the smallest platform that meets the requirements, and name the trigger to change | Operational labor is a cost | L83 |
| One fact has one owner | Clear responsibility and safe change | L84 |
| Pass one deadline down the call chain | No work that nobody will wait for | L85 |
| Finish and delete each slice before the next | Avoid living with two systems | L86 |
| Translate at the boundary | Legacy concepts stay out of the new model | L87 |
| Say what is missing from a partial answer | Users and callers can decide safely | L88 |
| Whatever is shared sets the real blast radius | Isolation claims must be tested | L89 |
| Enforce the invariant where it cannot be bypassed | App checks race and have bugs | L90 |
| Unknown is not failed | Retrying blindly can charge twice | L91 |
| Choose consistency per area, not per system | Cost goes where correctness matters | L92 |
| Fix user harm before changing structure | Value and safety come first | L93 |
| State the grain and define each metric once | Numbers that agree | L94 |
| Design every pipeline to be rerun | Recovery and backfill are normal | L95 |
| A search index is derived and disposable | The database stays the truth | L96 |
| Treat permissions as part of the query | Search must not leak | L97 |
| Keep raw events and derive the rest | Definitions and bugs can be reprocessed | L98 |
| Store references and filter at read time | Deletes and blocks take effect | L99 |
| Bound pixels, memory, time and retries for untrusted files | File size does not limit cost | L100 |
| Publish segments before the manifest | Readers never see missing files | L101 |
| Separate ephemeral from durable data | Each gets the store and guarantees it needs | L102 |
| Guard each transition by actor and current state | Conflicts are decided in one place | L103 |
| Choose concurrency control by the meaning of the data | Some values must never auto-merge | L104 |
| Name the dominant difficulty before choosing a pattern | Effort goes where the risk is | L105 |
| Isolate data and capacity, per resource | Leaks and starvation are different failures | L106 |
| Keep usage events and derive totals | Bills can be explained and recomputed | L107 |
| Treat an enterprise requirement as a claim to demonstrate | Forces evidence and scope | L108 |
| Treat a model call as a slow, metered, fallible dependency | Drives limits, fallback and checks | L109 |
| Enforce permissions inside retrieval | The model must never see what the user may not | L110 |
| The model proposes, code authorizes | Injection cannot grant permissions | L111 |
| Prefer abstaining to answering from stale or missing sources | A confident wrong answer causes harm | L112 |
| Include people and exit in total cost | The bill alone misleads | L113 |
| Set design depth by cost of error and reversibility | Effort goes where it matters | L115 |
| Ask only questions whose answers change the design | Time goes to decisions | L116 |
| Treat a proposed solution as a hypothesis | The problem may need something else | L118 |
| A strategy states what will not be done | Focus is a choice | L119 |
| Match the decision process to the risk | Speed for small changes, scrutiny for costly ones | L120 |
| State the outcome and baseline before the change | Success can be checked | L122 |

## Mental models

- **Drivers → decisions → consequences.** Requirements and constraints force choices; choices create new obligations. ([L1](01_software_architecture_fundamentals.md))
- **Load, state, failure.** For any box ask: how much work, what does it remember, what if it is slow or gone? ([L1](01_software_architecture_fundamentals.md))
- **A network call is not a function call.** It can succeed, fail, or leave you not knowing. ([L1](01_software_architecture_fundamentals.md))
- **Goal → capability → requirement → scenario → decision → evidence.** ([L2](02_requirements_quality_attributes.md))
- **Six-part scenario:** source, stimulus, environment, artifact, response, response measure. ([L2](02_requirements_quality_attributes.md))
- **Chain of multiplications:** users → actions → rates → resources, every input visible. ([L3](03_estimation_fundamentals.md))
- **Technical debt:** principal to fix, interest paid on each change. ([L4](04_diagrams_adrs_documentation.md))
- **Design loop:** frame → drivers → estimate → model → design → stress → decide. ([L5](05_design_method_v1.md))
- **Is the problem requests or bytes?** They lead to different designs. ([L5](05_design_method_v1.md))
- **Retrieve, check, restudy gaps, retry later.** ([L6](06_review_phase_0.md))
- **Concurrency is managing; parallelism is executing at once.** ([L7](07_processes_threads_concurrency.md))
- **Every await is a door:** shared state can change while you are away. ([L7](07_processes_threads_concurrency.md))
- **Distance hierarchy:** registers, cache, RAM, SSD, network; farther is slower. ([L8](08_memory_cpu_io_filesystems.md))
- **Atomic is not durable.** ([L8](08_memory_cpu_io_filesystems.md))
- **Deadlock needs four conditions;** break one. ([L9](09_synchronization_races_deadlocks.md))
- **A queue buys time, not capacity.** ([L10](10_latency_throughput_backpressure.md))
- **Goodput, not busyness, is what counts.** ([L10](10_latency_throughput_backpressure.md))
- A cold request pays DNS + TCP + TLS round trips before the server does any work.
- TCP is a byte stream (you add framing); UDP is separate datagrams (you add reliability).
- HTTP semantics stay; versions change the wire format.
- TLS proves which server you reached, not what the caller may do.
- Choose by direction, frequency, freshness and tolerance for loss.
- A long-lived connection is server state: memory, heartbeat, limit, drain.
- The requester should drop an idle connection before the responder does.
- A timeout stops waiting, not necessarily working.
- Predict, change one variable, measure; fixing one bottleneck reveals the next.
- A folder is not a boundary; ask what changes together.
- Coupling also lives in data, time, meaning and teams.
- Layers organize code; tiers distribute it.
- A port is a behavioral contract, not only a signature.
- Listen for words with two meanings; that is often a boundary.
- A bounded context is a model boundary, not a deployment unit.
- Code division, deployment units and communication are three separate choices.
- Methods and status codes are instructions to caches, proxies and retrying clients.
- One idempotency key per user intention, not per attempt.
- Compatibility is defined by what consumers do.
- Gateway holds policy, BFF shapes data, services own rules.
- An event is an API with unknown readers.
- Who are you, may you do this to this thing, how much: three separate checks.
- A migration is a sequence of safe, deployable states.
- A model comes from facts and rules plus access patterns.
- Query performance is mostly about pages touched versus rows returned.
- Atomic is not the same as isolated.
- Lock duration caps throughput on contended data.
- RPO is what you may lose; RTO is how long you may be down.
- Replication copies, partitioning divides on one server, sharding divides across servers.
- A waiting strong lock queues everyone behind it.
- Separate names are not separate capacity.
- Freshness avoids requests; validation avoids bytes.
- TTL is about staleness; eviction is about memory.
- Cache failures come from traffic shape and timing, not averages.
- A requirement like takedown time bounds every cache lifetime.
- Fix the cost of the work before caching it.
- Balancing connections is not balancing requests.
- Traffic handling is tested by change: removal, failover, deploy, surge.
- Stateless means any instance can take the next request.
- Shared and serial parts set the ceiling.
- L = λ × W holds for stable systems.
- Fan-out turns rare slowness into common slowness.
- A test result is valid only for its conditions.
- Ask what a limit protects before choosing how exact it must be.
- Compute every limit; the smallest one binds, and fixing it reveals the next.
- Silence is not information about what happened; slow and dead look alike.
- Ordering is about who could have known what.
- A consistency model is a contract about which read results are legal.
- During a partition: refuse, or risk disagreeing. Otherwise: latency or consistency.
- Uniqueness needs coordination; merge functions cannot create it.
- Any two majorities share a member.
- A lease is a promise about time; a fencing token is a check at the door.
- After voting yes, a participant may not decide alone.
- You cannot prevent repetition; you can make it harmless.
- Write the guarantee first, then try to break it.
- A queue moves work in time; it does not add capacity.
- Ask what happens to a message after it is read: retained or removed.
- The partition key decides both order and load.
- Published events are long-lived public contracts.
- A saga has no isolation; others see the middle.
- The event stream is the consistency boundary; views are derived.
- External quotas often set the capacity, not your compute.
- Every non-terminal state needs a way out when its owner disappears.
- Slow receivers, not event volume, set delivery capacity.
- Loss and duplication live on the edges between durable steps.
- Redundancy helps only against failures that are not shared.
- A system can stay down because of its own recovery traffic.
- A chaos test is a hypothesis with a blast radius and an abort.
- **Detect, locate, explain (L67).** Metrics say something is wrong, traces say where, logs say what; shared IDs join them.
- **Error budget (L68):** agreed failure to spend; when gone, reliability work comes first.
- **Trust boundary (L69):** wherever trust changes, validate, authenticate and authorize.
- **Four questions (L70):** who, delegation, session, permission are separate decisions.
- **Borrowed authority (L71):** CSRF borrows the cookie, SSRF the network, a package your secrets.
- **Encryption moves the problem to keys (L72):** ask who can decrypt and from where.
- **The socket is a hint (L73):** truth is in the database; clients converge by cursor.
- **Signed URL (L74):** a short bearer key limited to a method and object, reusable until it expires.
- **Slow is worse than down (L75):** slow calls hold slots; slots needed = rate × time.
- **Container (L76):** a process with a restricted view and limited resources, sharing the host kernel.
- **Level-triggered control (L77):** act on the current difference, not on the event that caused it.
- **Feedback loops have delays (L78):** probes and autoscalers act after the fact; keep headroom.
- **Public is a route (L79):** a subnet is public because of its route table, not its name.
- **Equivalent is not equal (L80):** similar purpose, different semantics and limits.
- **Configuration, state, reality (L81):** a plan is the difference between them, and a proposal to review.
- **Deploy is not release (L82):** code can be present while behavior is off.
- **Shared state defeats isolation (L83):** a canary does not contain a database lock.
- **Independent deployment test (L84):** can one team release today without releasing anything else?
- **Shape is not meaning (L85):** a unit change passes a type check.
- **Conway (L86):** the system tends to mirror communication paths.
- **Cell (L89):** a complete copy of the service for some tenants.
- **Availability is a hint, booking is a decision (L90).**
- **An order is history (L92):** copy price and names at purchase.
- **Evidence of coupling (L93):** joint releases, long call chains, shared writes.
- **Rows for records, columns for scans (L94).**
- **Event time vs processing time (L95):** a watermark trades completeness for freshness.
- **Inverted index (L96):** term to documents; analysis decides what matches.
- **Additive or not (L98):** counts add; distinct users and percentiles do not.
- **Human steps time out (L103):** design what happens when nobody answers.
- **Converged is not correct (L104).**
- **Derived data contract (L105):** owner, freshness, correctness, rebuild.
- **Control plane vs data plane (L107):** the product keeps working when administration is down.
- **Consultant paid by the word (L109):** clear brief, capped length, checked work.
- **Temporary worker who believes every note (L111):** limited keys and signatures for what matters.
- **Cuts have owners and risks (L114):** each saving needs evidence, a rollback and a stated loss.
- **Method as a checklist for attention (L115):** same habits, different depth.
- **Design explanation as a guided tour (L116):** where we are, why it matters, what we skip.
- **Two cooks, one pan (L121):** shared ownership creates waiting.
- **Judgment is reviewed decisions (L123):** record the choice, then check what happened.

## Design patterns

| Pattern | Problem | Cost | From |
|---|---|---|---|
| Ports and adapters (preview) | Business rules tied to vendors and frameworks | Indirection | [L1](01_software_architecture_fundamentals.md) |
| Transactional outbox (preview) | Saving data and requesting a side effect atomically | Worker, duplicates, cleanup | [L1](01_software_architecture_fundamentals.md) |
| Fitness function | Requirements silently stop being true | Tests and environments to maintain | [L2](02_requirements_quality_attributes.md) |
| Expand and contract | Changing a live schema or contract | Temporary duplication, several releases | [L4](04_diagrams_adrs_documentation.md) |
| Direct upload with signed form | Large files through the API | Two-step confirmation, orphans, versioning | [L5](05_design_method_v1.md) |
| Bounded concurrency | Many independent I/O calls | Tuning the limit, partial failure | [L7](07_processes_threads_concurrency.md) |
| Worker pool | CPU work blocking an event loop | Data transfer, queue management | [L7](07_processes_threads_concurrency.md) |
| Write-ahead log | Crash recovery without flushing every data page | Log storage and replay | [L8](08_memory_cpu_io_filesystems.md) |
| Temp file, flush, rename | Replace a file safely | Extra flushes, cleanup | [L8](08_memory_cpu_io_filesystems.md) |
| Optimistic concurrency (version) | Rare conflicting edits | Retries, conflict UX | [L9](09_synchronization_races_deadlocks.md) |
| Claim with lease and SKIP LOCKED | Several workers, one queue table | Duplicates after lease expiry | [L9](09_synchronization_races_deadlocks.md) |
| Semaphore | Protect a fragile dependency | Per-process only | [L9](09_synchronization_races_deadlocks.md) |
| Backpressure and load shedding | Demand above capacity | Slower or rejected callers | [L10](10_latency_throughput_backpressure.md) |
| Connection reuse with bounded lifetime | Handshake latency and port churn | Stale sockets, slower pickup of topology changes | L11 |
| TLS termination at the edge | Certificate management and distant handshakes | Plaintext at the edge; inner hops need protection | L12 |
| Notify then refetch | Keeping clients fresh without fragile message replay | Extra request, herd risk | L13 |
| Cursor-based resume | Messages missed while disconnected | Durable event log, deduplication | L13 |
| Retry with backoff, jitter and budget | Transient faults | Extra load, duplicates if unsafe | L14 |
| External connection pooler | Too many database clients | Extra hop, lost session features | L14 |
| Public module interface with enforced imports | Boundary erosion | Indirection, rule upkeep | L16 |
| Ports and adapters | Rules tangled with infrastructure | Indirection, fake drift | L17 |
| Aggregate | Protecting invariants in one transaction | Eventual consistency outside it | L18 |
| Anticorruption layer | External models leaking in | Translation code | L18 |
| Idempotent consumer | At-least-once delivery | Deduplication storage | L19 |
| One codebase, API and worker processes | Isolating heavy work cheaply | Shared releases remain | L19 |
| Keyset pagination with opaque cursor | Slow, unstable deep pages | No page jumping | L20 |
| Conditional requests with ETag | Lost updates | Clients must handle 412 | L20 |
| Idempotency key with fingerprint | Duplicate effects from retries | Storage, expiry, waiting duplicates | L21 |
| Expand, migrate, contract | Breaking changes | A period with two forms | L21 |
| Request-scoped batching (DataLoader) | N+1 round trips | Per-request wiring | L22 |
| Backend for frontend | Divergent client needs | More deployables, duplication | L22 |
| Row-level security as a second barrier | A forgotten tenant filter | Bypass roles, pooling care | L23 |
| Token bucket | Overuse with legitimate bursts | Shared state, hot keys | L23 |
| Database constraints for invariants | Invalid data from any writer | Harder rule changes | L25 |
| Composite, covering or partial index | Reading far more than returned | Writes and space | L26 |
| Atomic conditional update | Lost updates | Only fits SQL-computable changes | L27 |
| Serializable with retry | Write skew | Aborts and repeat work | L27 |
| LSN read-your-writes token | Stale reads after write | Plumbing and fallback | L28 |
| Consistent hashing or fixed logical partitions | Mass data movement on resize | Does not fix hot keys | L29 |
| Staged migration with batched backfill | Downtime and breakage | Several deploys | L30 |
| Transaction-mode pooler | Too many connections | Session features unavailable | L30 |
| Tenant catalog with hybrid placement | Uneven tenant needs | Routing component, two paths | L31 |
| Content-hashed URLs with long lifetime | Invalidation of assets | Old files must stay for a while | L32 |
| Cache-aside with delete after commit | Read load | Stale race, needs TTL | L33 |
| Single flight | Stampede | Per process only | L33 |
| Soft and hard expiry | Stampede | Serves old data | L34 |
| Bloom filter before lookup | Penetration | False positives, upkeep | L34 |
| Random id with unique-constraint retry | Coordination-free unique codes | Collision handling | L35 |
| Least requests or two choices | Uneven servers | Fast-failing servers attract load | L37 |
| Graceful draining with deadline | Dropped requests on deploy | Slower rollouts | L38 |
| Load shedding | Overload collapse | Some requests refused | L38 |
| Target-tracking autoscaling | Changing demand | Lag and overshoot | L39 |
| Concurrency limit per dependency | One slow dependency taking everything | Rejections when full | L40 |
| Hedged requests | Tail latency | Extra load; needs independence and safety | L40 |
| Leased token batches | Round trips to a central limiter | Stranded tokens | L42 |
| Unknown state with reconciliation | Ambiguous remote outcomes | Status checks and an extra state | L44 |
| State-based outbox polling | Late commits skipped by watermarks | No strict ordering | L45 |
| Session token (read your writes) | Stale replica reads | Token handling, primary fallback load | L46 |
| Accept as pending | Availability without false promises | Extra state and notification | L47 |
| Home region per tenant | Multi-region write conflicts | Remote latency, ownership moves | L48 |
| Replicated log (consensus) | Agreement despite crashes | Majority latency, no progress without quorum | L49 |
| Lease with fencing token | Stale leaders | Resource must verify atomically | L50 |
| Reservation with expiry | Holding a resource across an external call | Expiry and confirm races | L51 |
| Inbox (processed messages) | Redelivery | Storage and retention policy | L52 |
| Competing consumers / publish-subscribe | Buffering and fan-out | Duplicates, ordering, lag | L54 |
| Topic to per-service queues | Durable fan-out with isolation | More queues to monitor | L55 |
| Park by key | Retrying without reordering | Held-key state and release logic | L56 |
| Outbox with CDC relay | Atomic publication in commit order | Slot and connector operations | L57 |
| Orchestrated saga | Long cross-service transactions | State, compensations, visible intermediates | L58 |
| Event sourcing / CQRS | History and shaped reads | Versioning, projections, lag | L59 |
| Priority classes with reserved shares | Urgent work stuck behind bulk | Slower bulk, more queues | L60 |
| Leased job table with attempt fence | Recover abandoned work | At-least-once effects, sweeper | L61 |
| Signed webhooks with per-endpoint limits | Untrusted, slow receivers | Delivery state and fairness logic | L62 |
| Circuit breaker and bulkhead | Cascading failure | Tuning, idle capacity, deliberate errors | L65 |
| Context propagation through messages | A queue breaks the trace | Extra field; choose child span or link | L67 |
| Multiwindow burn-rate alerts | Need fast and precise detection | Several rules; weak at low traffic | L68 |
| Tenant isolation with row-level security | Forgotten tenant filter | Transaction-scoped context; owner and key checks bypass it | L69 |
| Backend for frontend with code flow and PKCE | Tokens exposed to browser code | Server session and CSRF defense | L70 |
| Egress control for user-supplied URLs | SSRF | Allowlist or proxy upkeep | L71 |
| Envelope encryption | Protect fields and rotate keys cheaply | KMS dependency, no normal search | L72 |
| Per-conversation sequence with cursor sync | Ordering, gaps, offline clients | Serialized writes per conversation | L73 |
| Quarantine, verify, promote | Untrusted uploads | Extra copy, state machine, reconciler | L74 |
| Multi-stage image with dependency layer first | Slow builds, bloated images | A longer Dockerfile | L76 |
| Reconciliation loop | Drift and failed machines | Eventual, not instant, convergence | L77 |
| Separate liveness from readiness | Restart storms and bad routing | Two endpoints with different rules | L78 |
| Public, app and data subnet tiers | Unneeded exposure | NAT cost and more configuration | L79 |
| GitOps reconciliation | Drift between declared and running state | An agent to operate and secure | L81 |
| Expand, migrate, contract | Schema change with old and new code running | Several releases and temporary duplication | L82 |
| Published view or contract | Consumers coupled to private schema | A contract to version | L84 |
| Consumer-driven contract | Breaking a consumer unknowingly | Contracts to maintain | L85 |
| Strangler Fig | Risk of replacing a system at once | Temporary double system and facade | L87 |
| Anti-corruption layer | Foreign model leaking in | Mapping to maintain | L87 |
| Backend for frontend | One API serving unlike clients | Duplicated logic, more services | L87 |
| Unit of Work | Partial business writes | Transaction held open; one database only | L88 |
| Materialized view | Expensive repeated reads | Staleness and refresh cost | L88 |
| Scatter-gather | Answers spread across responders | Tail latency and partial results | L88 |
| Cell-based architecture | One failure affects everyone | Routing, placement, per-cell operations | L89 |
| Shuffle sharding | Tenants sharing the same failing resources | Placement logic; needs retry elsewhere | L89 |
| Expiring hold | Time needed between choosing and paying | Blocked inventory and late payments | L90 |
| Double-entry ledger | Unexplainable balances | Modeling care; snapshots at scale | L91 |
| Webhook inbox | Lost or repeated provider events | Extra table and worker | L91 |
| Consistent lock order | Deadlocks between multi-item transactions | Discipline in every writer; still retry | L92 |
| Checkpoint plus idempotent sink | Restart without double counting | State storage and sink design | L95 |
| Two-stage ranking | Expensive ranking over huge sets | Recall limited by the first stage | L97 |
| Hybrid fan-out | Skewed follower counts | Two paths and a merge | L99 |
| Spatial cell index | Finding nearby items without a full scan | Border and density handling | L102 |
| Guarded state machine | Conflicting actions from several parties | Explicit exception paths to maintain | L103 |
| Fair scheduling per tenant | One tenant starving others | Scheduling state and weights | L106 |
| Signed webhook with delivery id | Forged or replayed notifications | Secret rotation and dedupe storage | L107 |
| Reserve then settle a budget | Parallel calls overspending | Some requests rejected early | L109 |
| Hybrid search with rank fusion | Keywords and vectors miss different things | Two searches to run and tune | L110 |
| Policy check between model and tools | Unsafe or injected actions | Schemas, rules and confirmations to maintain | L111 |
| Exception with owner and expiry | Silent permanent deviations | Someone must review them | L120 |

## Trade-off comparisons

| Choice | Gains | Pays |
|---|---|---|
| Modular monolith vs services | Local calls, one transaction, one deploy | Shared release and scaling unit |
| Synchronous vs asynchronous side effect | Immediate result | Coupled latency and availability |
| Cache vs direct read | Latency, database relief | Staleness, invalidation, another dependency |
| Read replica vs primary only | Read capacity | Stale reads, more to operate |
| Higher availability target | Less downtime | Redundancy, operations, slower change |
| RPO of zero | No lost confirmed writes | Write latency, possible blocking |
| Allowing stale search | Cheaper, faster reads | Users may pick a taken slot |
| Direct-to-storage upload vs through the API | API avoids file traffic | Extra confirmation step and reconciliation |
| Flush before acknowledging vs later | Durability | Latency |
| Stream vs buffer | Bounded memory | More careful error handling |
| Optimistic vs pessimistic locking | No held locks | Wasted retries under contention |
| Short vs long queue | Predictable latency | More rejections in bursts |
| Low DNS TTL | Faster redirection | More queries, resolver dependence |
| TCP over UDP | Ordering and retransmission | Head-of-line blocking, connection state |
| HTTP/2 | Multiplexing on one connection | Shared TCP loss stalls, L4 balancing skew |
| HTTP/3 | 1 RTT setup, independent streams | UDP fallback, CPU, tooling |
| SSE | Simple push over HTTP | One direction, replay is yours |
| WebSocket | Two-way, low overhead | Stateful servers, own protocol |
| Short timeouts | Fast failure | False failures and retry load |
| Large pool | Burst absorption | Database contention |
| Split module | Independent change | Interfaces and indirection |
| Shared library | One definition | Coordinated upgrades |
| Ports and adapters over layered | Isolation and testability | More files and mapping |
| Model per context | Clarity | Translation and lag |
| Conform to upstream | Cheap integration | Their changes become yours |
| Microservices | Independent release and scaling | Operations, consistency, network failure |
| Serverless | Less server operation | Limits, cold starts, connection storms |
| Keyset over offset | Constant cost, stability | No page numbers |
| Additive evolution over new versions | One implementation | Old fields linger |
| GraphQL over fixed endpoints | Client-chosen fields | Query cost control and caching design |
| Self-contained tokens over sessions | No session lookup | Slower revocation |
| Denormalization over normalization | Cheaper reads | Drift and write complexity |
| B-tree vs LSM | Predictable reads vs write ingestion | Page updates vs compaction |
| Optimistic vs pessimistic control | No held locks vs no late conflicts | Retries vs waiting |
| Synchronous over asynchronous replication | Smaller loss window | Latency and write availability |
| Hash over range sharding | Even spread of keys | Range queries fan out |
| Staged migration over maintenance window | No downtime | Temporary dual code |
| Pooled over dedicated tenancy | Low cost, one migration | Isolation rests on code and policy |
| Long over short cache lifetime | Higher hit ratio | Staleness that may not be retractable |
| Explicit invalidation over TTL only | Fresher data | Every writer must participate |
| Serve stale over wait for fresh | Stable load and latency | Old data |
| 302 over 301 redirect | Revocation and counting | More requests |
| L7 over L4 balancing | Per-request routing | CPU and configuration |
| Multi-region over single region | Latency and resilience | Data conflicts and lag |
| Horizontal over vertical scale | Availability and growth | State discipline and coordination |
| Short over long queue | Fresh work under stress | More rejections in bursts |
| Open over closed load model | Stalls show in the tail | Generator must keep up with a backlog |
| Fail open vs fail closed per limit class | Availability vs protection | Decide before the outage |
| Short failure timeout | Fast detection | False suspicions |
| Vector clocks vs version number | Detects multi-writer conflicts | Metadata and merge logic |
| Linearizable vs eventual | One-copy behavior | Coordination and partition unavailability |
| Refuse vs accept-and-reconcile during partition | No conflicting promises vs keeps working | Errors vs merge and compensation |
| Larger write quorum | Durability and fresher reads | Latency and write availability |
| 3 vs 5 voters | Tolerates 2 failures instead of 1 | Messages and cost |
| Short vs long lease | Fast takeover | False takeovers and renewal load |
| 2PC vs saga | Atomic commit vs availability | Blocking vs visible intermediate states |
| At-most-once vs at-least-once | No duplicates vs no loss | Silent loss vs deduplication work |
| Database table vs broker | One transaction, one system | Database load and hand-built retries |
| Log vs queue | Replay and many readers | Partition planning; no per-message removal |
| Retry in place vs retry queue | Order vs throughput | Stalls vs reordering |
| Thin vs fat events | Less data spread vs consumer autonomy | Callbacks vs coupling |
| Choreography vs orchestration | Loose reactions vs visible flow | Hidden flow vs central coupling |
| State table vs event store | Simplicity vs full history | Lost history vs rebuild and versioning |
| Table-as-queue vs broker | One system | Database load vs dual-write handling |
| Job table vs Redis or SQS queue | Transactional enqueue | Database load vs dual write |
| Thin vs full webhook payload | Less exposure vs simple receivers | Fetch load vs stale data |
| More redundancy vs faster recovery | Survives faults vs shortens them | Standby cost vs automation and drills |
| Warm standby vs backup and restore | Short RTO | Running cost |
| Tail sampling over head sampling | Keeps errors and slow traces | Buffering and trace-aware routing |
| Stricter SLO | Better experience | Slower delivery, more cost and pages |
| Shared tables with RLS over database per tenant | Simple operations | Weaker isolation, pooling discipline |
| Self-contained token over server session | Local verification | Delayed revocation, stale claims |
| Dependency update cooldown | Avoids some fresh malicious releases | Slower fixes |
| Field encryption | Leaked dumps expose less | Search and key operations |
| WebSocket over polling | Low latency push | Connection state and reconnect handling |
| Direct upload over API proxy | Bytes bypass the API | Two-system consistency |
| Container over VM | Light, dense packaging | Weaker isolation |
| Kubernetes over a simpler platform | Scheduling and healing | Operational complexity |
| Higher minimum replicas | Absorbs spikes | Idle cost |
| Separate accounts per environment | Smaller blast radius | More setup |
| Managed service over self-hosted | Less operations | Price, limits, less control |
| Push deploy vs GitOps | Fewer parts | Drift seen later; CI needs deploy rights |
| Blue-green over rolling | Fast switch back | Extra capacity; shared data still shared |
| Service with own data over module | Independent release and isolation | Network failures, events, operations |
| Synchronous call over event | Immediate answer | Shared availability and latency |
| Incremental migration over rewrite | Early feedback, reversible | A long period with two paths |
| Sidecar over library | Language independent | Resources per instance |
| Smaller cells | Smaller blast radius | Overhead and less pooled capacity |
| Warehouse over read replica | Fast analytics | A pipeline and its cost |
| Stream over batch | Freshness | State, time semantics, operations |
| Search engine over PostgreSQL search | Richer relevance and facets | Sync and operations |
| CRDT over version check | Offline merge | Metadata, compaction, possibly wrong meaning |
| Silo over pooled | Stronger isolation | Cost and fleet operations |
| Dedicated tenant tier | isolation customers can see | idle capacity and upgrade work |
| Vectors in the main database | one permission model | shared load with bookings |
| Paying for portability | cheaper exit | cost today, maybe never used |
| Design up front | fewer irreversible mistakes | delay and stale assumptions |
| Incremental migration | learning and exits | coexistence cost |
| Platform team | less repeated work | dedicated people and a possible queue |

## Quantitative estimation

- Seconds per day: 86,400 (≈ 10^5 for rough work).
- Average RPS = requests per day / 86,400. Peak RPS = average × peak factor (state it as an assumption).
- Storage = items per day × bytes per item × retention days.
- Serial availability = A1 × A2 × … (independent, all required).
- Redundant availability = 1 − (1 − A)^n (only if failures are independent).
- Chance a fan-out of n calls hits a slow one = 1 − (1 − p)^n (independent calls).

| Availability | Downtime per 365 days | Per 30 days |
|---|---|---|
| 99% | 3.65 days | 7.2 h |
| 99.9% | 8.76 h | 43.2 min |
| 99.95% | 4.38 h | 21.6 min |
| 99.99% | 52.6 min | 4.3 min |

- Error budget (requests) = total requests × (1 − SLO). Example: 300 million × 0.001 = 300,000. ([L2](02_requirements_quality_attributes.md))
- A measure = indicator, threshold, population, window, measurement point.
- Utility tree rating: (business importance, technical difficulty). Drive design with 3–5 scenarios.
- 1 million per day ≈ 12 per second. 1 byte = 8 bits. ([L3](03_estimation_fundamentals.md))
- Little's Law: L = λ × W (stable system, mean time). ([L3](03_estimation_fundamentals.md))
- Busy cores = RPS × CPU seconds per request; divide by target utilization.
- Physical storage = logical × copies / target fill.
- Backend reads = reads × (1 − hit ratio).
- Drain time = backlog / (capacity − arrival rate).
- Debt interest ≈ changes per month × extra hours per change; payback = fix cost / interest. ([L4](04_diagrams_adrs_documentation.md))
- Amdahl: speedup = 1 / (s + (1 − s)/n). ([L7](07_processes_threads_concurrency.md))
- Ceiling per event loop ≈ 1 / CPU seconds per request.
- Total DB connections = instances × processes × pool size.
- Throughput = IOPS × operation size. ([L8](08_memory_cpu_io_filesystems.md))
- M/M/1 mean time = S / (1 − ρ). ([L10](10_latency_throughput_backpressure.md))
- Queue limit ≈ allowed wait × processing rate.
- Complexity: ten times the data means about 100 times the work for O(n²).
- Cold vs warm at 100 ms RTT, 50 ms DNS (assumed): 350 ms vs 100 ms.
- Bandwidth × RTT = data needed in flight (100 Mb/s × 100 ms = 1.25 MB).
- Conservative port bound: 28,232 ports / 60 s ≈ 470 new connections/s per destination and source IP (Linux defaults).
- 12 independent 100 ms calls at 100 ms RTT (assumed): HTTP/1.1 ×1 = 2.4 s, ×6 = 400 ms, HTTP/2 = 200 ms.
- 10,000 clients polling every 5 s = 2,000 requests/s.
- Idle SSE stream measured at 12–13 KiB of server memory (Node 22, no TLS).
- Busy connections ≈ query rate × query time (1,160/s × 5 ms ≈ 5.8).
- Total connections = pool max × instances; compare with the database limit.
- Three layers × 3 attempts = up to 27 calls.
- Hold time ≈ pool size / throughput (2 / 58 per s ≈ 34 ms in the L15 lab).
- L15 lab: releasing the connection before a 30 ms call raised throughput from 58 to 454 requests/s.
- n modules allow n(n − 1) directed dependencies (10 → 90).
- Instability I = Ce / (Ca + Ce): a heuristic.
- Serial availability multiplies: 0.999⁵ ≈ 99.5%.
- Concurrency = rate × duration (580 × 0.1 = 58; at 2 s = 1,160).
- Deep page on 500k rows (L20 measurement): OFFSET 80–94 ms, keyset under 0.1 ms.
- L21 test: 20 concurrent requests, one key → 1 execution, 19 replays.
- L22: 4 dependencies, each slow 1% of the time, if independent → about 3.9% of responses affected.
- L23: 2,000 tenants × 10/s limit = 20,000/s of permission against an assumed 600/s capacity: fairness is not overload protection.
- L25 (measured, one schema): ~101 B table + ~129 B index per appointment; assumed 73M rows/year → ~16.8 GB/year.
- L26 (measured): one query 30,800 → 5 buffers with a covering index; 500k inserts 0.35 s → 3.8 s with four indexes.
- L27 (assumed): a 5 ms lock on one row caps it near 200 tx/s; 300 ms caps it near 3/s.
- L28 (assumed): 500 GB at 200 MB/s ≈ 42 min to copy, ≈ 62 min with replay.
- L29 (measured, synthetic): 4→5 shards moves 79.9% with modulo, 19.8% with consistent hashing.
- L30 (assumed): 580 rps × 8 ms = 4.6 busy connections; at 200 ms = 116.
- L31 (measured): 1,000 empty schemas × 5 tables → 7.6 MB to 123 MB, 20,000 more catalog rows.
- L32 (assumed): at 1,000 rps, 90% hit → 100 rps at origin; 99% → 10 rps.
- L33 (assumed): 580 reads/s at 90% hit → 58/s on the database; cache loss → 580/s.
- L34 (measured): Bloom filter, 10 bits per item and 7 hashes → 0.86% false positives, 125 kB per 100k items.
- L35 (assumed): 10M links/month → ≈3.9 writes/s, ≈386 redirects/s, ≈300 GB of links in 5 years.
- L37 (assumed): 580 rps at 200 rps per instance → 3 minimum, 4 for N+1 (97% after a loss), 5 to keep headroom.
- L38 (assumed): 300/s excess for a 90 s scale-up = 27,000 requests to queue or refuse.
- L39: 5% serial work limits 20 units to 10.3× speedup (Amdahl).
- L40 (simulated): 20% overload, unbounded queue → 10% useful; queue of 100 → 83%.
- L41 (measured): same stalling server, closed p99 13 ms vs open p99 963 ms.
- L42 (measured): batch 50 cut central calls from 104 to 6; an idle lease left 49 of 100 tokens unused.
- L43 (measured, simulated query): 400/s offered → 212/s (pool 5), 312/s (pool 20), 399/s (pool 20, 1 ms CPU).
- L44 (simulated, invented noise): false suspicions per 10 h fell 1,157 → 106 → 0 at 150 ms, 1 s, 3 s timeouts.
- L48: N=3 stale read combinations: W=1,R=1 6/9; W=2,R=1 3/9; R+W>N 0.
- Crash-fault consensus: 2f+1 nodes tolerate f failures.
- L53 (simulated, 500 games): lost acked writes 3929 / 0 / 0; stale reads 2108 / 1044 / 0 for 1-copy, 2-copy, confirmed reads.
- L54 (assumed): 580/s in, 400/s out for 10 min → 108,000 backlog, ~380 s to drain at 116/s.
- L55 (assumed): 5,800 events/s ÷ 200 per consumer → ≥29 partitions for a classic consumer group.
- L56 (assumed): 1 s doubling, 5 attempts → at most 15 s of waiting.
- L60 (simulated): single FIFO expired 999/1,800 codes; reserved shares expired none, campaign 999 → 1,123 s.
- L61 (assumed): 50 jobs/s × 2 s = 100 in progress; ~167 slots at 60% utilization.
- L62 (simulated): healthy endpoint 1,515 delivered with shared slots vs 5,995 with a per-endpoint cap.
- L63 (model, one crash): at-least-once with inbox still duplicates at 1 point; mark-first loses at 1 point.
- 99.9% allows 43.2 min per 30 days; series multiply; parallel is 1 − (1 − A)ⁿ only if independent.
- 3 attempts at 3 layers → up to 27 calls.
- L66 (assumed): 500 GB at 200 MB/s ≈ 42 min before log replay.
- **Series (L67):** product of label value counts; 30 × 4 × 6 = 720, × 2,000 clinics = 1.44 M.
- **Trace volume (L67, assumed):** 10 M requests × 6 spans × 500 B ≈ 30 GB/day unsampled.
- **Burn rate (L68):** error ratio / (1 − SLO); budget used = burn × elapsed / window. 14.4 for 1 h of 30 d = 2%.
- **Heartbeats (L73, assumed):** connections / interval = 50,000 / 30 s ≈ 1,667/s, far above 11.6 messages/s.
- **File growth (L74, assumed):** 40,000 uploads × 2 MB = 80 GB/day ≈ 29 TB/year.
- **Retry hold time (L75):** slot time = timeout × attempts; 2 s × 4 = 8 s cuts 200 slots to 25 requests/s.
- **HPA (L78):** desired = ceil(current × metric / target); 580 RPS / (50 × 0.6) → 20 pods.
- **Subnet capacity (L79, AWS):** usable = 2^(32 − prefix) − 5; /24 → 251, /20 → 4,091.
- **Function concurrency (L80):** rate × duration; 580 req/s × 2 s = 1,160.
- **Canary length (L82):** 0.1% vs 0.5% errors needs about 2,311 requests per group (5% one-sided, 80% power).
- **Availability (L83, assumed parts):** two API tasks help a lot, a third barely; one extra synchronous 99.9% dependency breaks 99.9% overall.
- **Tail amplification (L88, independent calls):** 1 − 0.99ⁿ; n=20 gives 18%, n=100 gives 63%.
- **Outstanding holds (L90, assumed):** 23/s × 120 s ≈ 2,760.
- **Ledger growth (L91, assumed):** 60,000 payments/day × 4 lines ≈ 88 million lines/year.
- **Columnar lab (L94, synthetic):** 71.8 MB CSV vs 22.5 MB Parquet; 2 of 9 row groups for one month when sorted.
- **Search sizing (L97, assumed):** 100M × 2 KB ≈ 200 GB primary; 2,000 q/s × 7 shards = 14,000 shard searches/s.
- **Ingest (L98, assumed):** 1B events/day × 500 B = 500 GB/day raw; ≈ 25 TB compressed over 13 months at 8:1.
- **Feed model (L99, invented):** write fan-out 185M writes/day; hybrid 25M writes and 40M lookups.
- **Image workers (L100):** 30/s × 0.7 s = 21 busy cores; about 35 at 60% utilization (measured time, assumed load).
- **Video delivery (L101, assumed):** 100,000 viewers × 3 Mbit/s = 300 Gbit/s; 95% byte hit leaves 15 Gbit/s at origin.
- **Location updates (L102, assumed):** 100,000 drivers / 4 s = 25,000/s.
- **Tenant skew (L108, assumed 1/rank^0.9):** 1% of 2,000 tenants produce about 34% of load. 99.95% leaves 21.6 minutes per 30 days.
- **Model cost (L109):** requests × (input tokens × input price + output tokens × output price); add the retry and escalation rate.
- **Raw vector size (L110):** 1M × 1,536 × 4 bytes ≈ 6.1 GB, before indexes and replicas.
- **Portability break-even (L113):** P(leaving) > portability cost / exit cost avoided.
- **Document uploads (L117, assumed):** 20,000 a day ≈ 0.23/s; at 3 MB, 60 GB a day ≈ 21.9 TB a year.
- **Change capacity (L118, assumed):** 14 engineers × 18 months × 30% ≈ 76 engineer-months.
- **Schedule ranges (L119):** likely values summed along the longest path understate the date when tails are long and paths merge.

## Common failure modes

- Check-then-insert race causes double booking.
- A slow third party holds request resources and spreads the slowness.
- A timeout is read as failure when the operation succeeded; a retry duplicates it.
- A worker crashes after sending and before recording, so it sends again.
- Averages hide the slow tail.
- An untested assumption hardens into a schema or capacity decision.
- A load test with a fixed user count sends less traffic as the system slows.
- A security test passes because the target record does not exist.
- Retries in layers multiply load: 3 × 3 × 3 = 27 attempts.
- More app instances exhaust database connections.
- A backlog drains too slowly to meet the recovery target.
- A lost response leaves a send in an unknown state; resending may duplicate.
- Stale diagrams mislead incident response.
- File uploaded but confirmation never arrives.
- A reusable signed upload overwrites a file after it was confirmed.
- A network call inside a transaction holds a connection while waiting; the pool fills although CPU is low. ([L6](06_review_phase_0.md))
- Clients acting on the same clock tick create bursts that averages hide; add jitter.
- A blocked event loop slows every endpoint, including health checks. ([L7](07_processes_threads_concurrency.md))
- A check-then-act across an await races even in one thread.
- Acknowledged data still in the page cache is lost on power failure. ([L8](08_memory_cpu_io_filesystems.md))
- Buffering large files exceeds the container memory limit.
- A transaction at Read Committed can still lose updates. ([L9](09_synchronization_races_deadlocks.md))
- Nested pool acquisition deadlocks without the database noticing.
- An unbounded queue keeps the server busy on work nobody awaits. ([L10](10_latency_throughput_backpressure.md))
- N+1 queries turn one request into hundreds of round trips.
- Idle pooled connection expired by a NAT or proxy, then reset on reuse.
- Port exhaustion from a new connection per call.
- Pool still pointing at the old address after DNS failover.
- Expired, or renewed but not reloaded, certificate.
- Missing intermediate certificate: browser works, service client fails.
- Replayed or retried unsafe request (early data, proxy retry).
- Idle timeout or buffering proxy breaks streams.
- Slow consumer grows server memory without bound.
- Reconnect storm after a deploy.
- Deadline exceeded while the server still commits.
- Sporadic 502 from a keep-alive timeout mismatch.
- Retry storm.
- Packet loss showing up only as high-percentile latency.
- Autoscaling adds pool demand to a database already at its connection limit.
- Direct table reads break when the owner changes schema.
- Distributed monolith: services that must deploy together.
- In-memory fake is more forgiving than the real database.
- Generic repository ports cause N+1 queries.
- God entity shared by many teams.
- Oversized aggregate causing contention.
- Function scale-out exhausting database connections.
- Services that must deploy together.
- Poison message blocking a queue.
- A changed object ID reads another tenant's data.
- Sort without tie-breaker skips or repeats rows.
- New key per retry defeats idempotency.
- A field changes meaning while keeping its type.
- A shared DataLoader leaks or serves stale data.
- An optional dependency takes down a whole screen.
- Lookup by id without tenant leaks data.
- Superuser tests hide broken row-level security.
- Import rules pass while modules still share tables.
- A derived store keeps data already deleted at the source.
- A function around an indexed column forces a full scan.
- Write skew passes under repeatable read.
- A query on the pool escapes the transaction.
- Acknowledged writes missing after asynchronous failover.
- A replication slot fills the primary disk.
- One large tenant overloads a shard despite even key hashing.
- A migration without lock_timeout freezes reads.
- A tenant migration loop stops midway and leaves mixed schema versions.
- A personalized response marked public reaches another user.
- A slow reader restores an old value after invalidation.
- A cold cache overloads the database.
- A cached "not found" hides a newly created record.
- A permanent redirect cannot be withdrawn from browsers.
- Periodic database spikes from synchronized expiry behind a high hit ratio.
- Deep health checks remove every instance together.
- A standby region that was never sized fails during failover.
- Scheduled jobs run once per instance.
- Workers busy on requests the client already abandoned.
- Fast errors make latency look good.
- A limiter without timeout takes the API down with it.
- Scaling out adds connections and makes a waiting problem worse.
- A paused node resumes and acts after being replaced (stale leader).
- `id > last_seen` polling permanently skips rows that commit late.
- Making a write decision from a stale read.
- A confirmed write silently discarded when partitioned copies merge.
- A failed quorum write stays on some replicas and appears and disappears on reads.
- A minority leader accepts commands it can never commit.
- "Highest token seen" accepts a stale write until the new leader has written.
- Orphaned prepared transactions hold locks across restarts.
- Marking a message processed before doing the work loses it.
- An isolated old leader serves stale reads even when it cannot commit.
- Pub/Sub silently drops messages when nobody is subscribed.
- Retries reorder messages; exhausted retries drop them when no DLQ exists.
- One poison message stalls a partition.
- An abandoned replication slot retains WAL until the disk fills.
- A crash after an effect and before saving progress repeats it.
- A concurrency test that does not force both reads first passes falsely.
- A campaign in a shared queue expires login codes.
- A job whose worker dies on the last attempt stays `running` forever.
- Verifying a signature on re-serialized JSON fails; verify raw bytes.
- Empty queues can hide a pipeline that publishes nothing.
- A shared deploy or configuration takes down every replica.
- Metastable failure: retries sustain overload after the trigger ends.
- A hanging node passes an error-rate check but ruins tail latency.
- **Green dashboard, broken product (L67):** API RED is healthy while the worker is stuck; watch oldest message age and on-time outcomes.
- **Silent slow leak (L68):** errors below a naive threshold or a ticket window still spend budget; review it weekly.
- **Privileged shortcut (L69):** a route uses the owner role and a client-supplied tenant; test every route as the wrong tenant.
- **Revoked but still valid (L70):** removal does not reach self-contained tokens; set a maximum exposure time.
- **URL string blocklist (L71):** other spellings of the same address pass; check parsed addresses and control the network.
- **Plaintext copy (L72):** disk encryption does not cover a database dump.
- **Cursor past an uncommitted ID (L73):** auto-increment order is not commit order; a message is skipped for ever.
- **Overwrite after scan (L74):** a still-valid upload URL replaces a verified object.
- **Long transaction in a request (L75):** pool exhaustion with low CPU; raising the pool only moves it.
- **Signal never reaches the app (L76):** stop waits for the grace period, then kills mid-request (exit 137).
- **All replicas on one node (L77):** healing takes minutes; the service is down meanwhile.
- **Liveness cascade (L78):** a probe that checks the database restarts every pod during a slowdown.
- **Temporary open port (L79):** a forgotten rule exposes the database; detect drift with code and policy checks.
- **Visibility timeout shorter than work (L80):** repeated deliveries and a dead-letter entry for work that succeeded.
- **Console hotfix reverted (L81):** a later apply restores the old value.
- **Moved tag (L81):** the same reference runs different code.
- **DDL lock queue (L82):** a waiting ALTER TABLE blocks reads behind it; set lock_timeout and retry.
- **Correlated redundancy (L83):** a bad deploy or exhausted pool fails every replica.
- **Distributed monolith (L84):** shared tables force joint releases and shared outages.
- **Unknown enum value (L85):** a strict consumer rejects and blocks processing.
- **Half migration (L86):** two systems and two-way sync indefinitely.
- **Fat gateway (L87):** business rules at the edge couple every team.
- **Shadowed side effects (L87):** duplicate charges or messages.
- **Silent stale view (L88):** refresh stops and numbers still look valid.
- **Shared dependency behind cells (L89):** all cells fail together.
- **Late payment after expired hold (L90):** refund or offer another slot.
- **New key per retry (L91):** duplicate charges.
- **Cart-order deadlock (L92):** opposite locking order aborts transactions.
- **Optional dependency in the critical path (L93):** an SMS outage stops booking.
- **Conflicting metric definitions (L94):** two dashboards, two revenues.
- **Additive sink on replay (L95):** windows counted twice.
- **Resurrected delete (L96):** an older update arrives after a delete.
- **Skewed local statistics (L97):** ranking differs from a single index.
- **Deep pagination (L97):** every shard returns offset + size.
- **Summed daily uniques (L98):** 834 reported for 100 real users in the lab.
- **Celebrity backlog (L99):** one large author delays everyone in a shared queue.
- **Decompression bomb (L100):** 0.42 MB file, 432 MB decoded.
- **Poison job (L100):** crashes worker after worker without a delivery limit.
- **Cold-cache premiere (L101):** many misses reach the origin together.
- **Own-cell search (L102):** misses the nearest item near a border (168 of 1,000 in the lab).
- **Silent tablet (L103):** orders wait on a party that is offline.
- **Character merge of a value (L104):** two dose edits produce a third number.
- **Session setting on a pooled connection (L106):** the next request inherits a tenant.
- **Cache key without tenant (L106):** cross-tenant data.
- **Check-then-count quota (L107):** concurrent sends exceed the limit.
- **Dangling domain (L107):** takeover after offboarding.
- **Fork per customer (L108):** every fix and upgrade multiplies.
- **Unscoped response cache (L109):** one user receives another user's answer.
- **Unbounded retry loop (L109):** spend grows unnoticed.
- **Filtered approximate search (L110):** a small tenant silently gets few or no results.
- **Orphan chunks (L110):** deleted content keeps answering.
- **Indirect prompt injection (L111):** text in data triggers actions.
- **Average hides a regression (L111):** a safety group gets worse while the total improves.
- **Valid citation, unsupported claim (L112):** an id check does not prove support.
- **Silent cost growth (L113):** logs and leftovers grow unnoticed.
- **Right design, wrong problem (L115):** the outcome was never written down.
- **Review that decides nothing (L116):** the highest risk is never discussed.
- **Unscanned file served (L117):** a missing state between upload and scan.
- **Migration stuck at 80% (L119):** two systems to run indefinitely.
- **Approval queue (L120):** changes are batched or hidden.
- **Platform nobody uses (L121):** built without its users.
- **Aggregate hides a group (L122):** overall latency improves while one customer segment gets worse.

## Useful diagrams

```mermaid
flowchart LR
  R[Requirements and constraints] --> D[Decision] --> C[Consequences] --> M[Measure in production] --> R
```

Choosing a view ([L4](04_diagrams_adrs_documentation.md)):

| Question | View |
|---|---|
| Scope and users | Context |
| Running parts and data stores | Container |
| Order and failure of one flow | Sequence |
| Placement and shared failure | Deployment |
| Movement of sensitive data | Data flow |
- Sequence diagram of DNS resolution and TCP lifecycle, to count round trips and locate failures (L11).
- Per-hop protocol and TLS map, to find plaintext segments and expiry points (L12).
- Fan-out: outbox, publisher, backplane, stream instances, with a replay path (L13).
- Hop-by-hop map with the timeout and pool of each component (L14).
- Before and after dependency direction map, to expose cycles (L16).
- Core with inbound and outbound adapters, arrows showing source dependencies (L17).
- Context map with relationship patterns, to see who can force change on whom (L18).
- Modular monolith with worker compared with services and a broker (L19).
- Lost-response retry sequence, to check that the second request is replayed (L21).
- Gateway → BFF → service map, to check where logic lives (L22).
- Edge-to-database check pipeline, to see which layer answers which question (L23).
- Stop harm → tests → interfaces → data ownership → CI rules, as a refactoring order to question (L24).
- System of record with derived copies, to check each copy has a sync and rebuild path (L25).
- B-tree to heap with caches, to reason about which pages a query touches (L26).
- Choosing a concurrency protection, from constraint to serializable (L27).
- Fence, promote, repoint sequence, to check no step is skipped (L28).
- Router, directory and shards, to see the new critical components (L29).
- Six-step expand and contract sequence, to find the last point where rollback works (L30).
- Tenant catalog routing to shared or dedicated database (L31).
- Cache hierarchy from browser to database, to find which layer served a stale value (L32).
- Cache-aside read and write sequence, to find the race window (L33).
- Invalidation from the change stream to cache and CDN (L34).
- Read-heavy redirect path with cache and asynchronous clicks (L35).
- List every copy from database to browser before debugging staleness (L36).
- Balancer, stateless instances and shared state (L37).
- Drain sequence: remove, signal, finish, exit (L38).
- Disposable instances and where each kind of state lives (L39).
- Bounded queue, limited workers, early rejection (L40).
- Measure, hypothesize, change one thing, measure again (L41).
- Edge limit, instance leases and shared buckets (L42).
- Capacity planning loop from target load to validated action (L43).
- Notification states including Unknown; stale-leader sequence (L44).
- Vector clock fork and merge (L45).
- Consistency model strength order; read-your-writes sequence (L46).
- PACELC decision flow (L47).
- Three replication topologies; home-region write path (L48).
- Raft node states and commit sequence (L49).
- Lease expiry, pause and rejected stale write (L50).
- Two-phase commit sequence; deposit state machine (L51).
- Redelivery handled by an inbox (L52).
- Booking design with four hidden guarantee failures (L53).
- Queue versus publish/subscribe (L54).
- Kafka, RabbitMQ and SNS/SQS topologies (L55).
- Retry and dead-letter flow (L56).
- Outbox, relay and consumer pipeline (L57).
- Choreography, orchestration and saga step types (L58).
- Command, event store, projector and read model (L59).
- Notification service pipeline and send sequence (L60).
- Job state machine (L61).
- Webhook pipeline and lost-response retry (L62).
- Seven failure edges from commit to acknowledge (L63).
- Multi-zone layout with shared-cause box (L64).
- Circuit breaker states and bulkheaded pools (L65).
- Recovery timeline; active-standby regions with separate backups (L66).
- Data flow with trust boundaries; cross-tenant export sequence (L69).
- Code flow with PKCE behind a BFF; former-employee access sequence (L70).
- Attack paths by component; SSRF to metadata sequence (L71).
- Envelope encryption flow; stolen dump sequence (L72).
- Chat gateways, service and pub/sub; send and gap-sync sequence (L73).
- Upload and download paths; file state machine; lost-event reconciliation (L74).
- VM versus container layers; unhandled SIGTERM sequence (L76).
- Kubernetes control plane; apply-to-running sequence (L77).
- Request path to ready pods; liveness cascade sequence (L78).
- VPC tiers across two zones; open-port attack sequence (L79).
- Service selection flow; AWS reference design for the booking SaaS (L80).
- Build-once promotion pipeline; Terraform plan/apply flow (L81).
- Rolling, blue-green and canary; expand-migrate-contract flow (L82).
- Clinic context map; module-or-service decision (L84).
- Deadline propagation sequence; test layers (L85).
- Measure, modularize, separate data, extract, evaluate (L86).
- BFF, facade, anti-corruption layer and sidecar together (L87).
- Materialized view refresh; scatter-gather with deadline (L88).
- Cell router and control plane; tenant move sequence (L89).
- Booking states; hold and payment sequence (L90).
- Payment intake and reconciliation; payment states (L91).
- Shop areas and order saga states (L92).
- Distributed monolith and a simpler target (L93).
- OLTP to raw, cleaned and modeled layers (L94).
- Replayable log, checkpoint and idempotent sink (L95).
- Source of truth to index with rebuild path (L96).
- Separate write and read paths with coordinator and re-ranker (L97).
- Ingest log, raw, detail, rollups and query service (L98).
- Post, fan-out, timeline and feed read path (L99).
- Signed upload, queue, isolated workers, CDN (L100).
- Upload, chunked transcode, packaging and CDN playback (L101).
- Location path vs trip path; trip states (L102).
- Order state machine and coordination components (L103).
- Collaboration server, update log and snapshots (L104).
- Source, derived store and reconciliation (L105).
- Trusted tenant context carried to every store (L106).
- SaaS control plane and data plane (L107).
- Regional cells behind a tenant router (L108).
- Model gateway with budget, cache and router (L109).
- Ingestion and query pipeline for retrieval (L110).
- Tool call with policy check and confirmation (L111).
- RAG ingestion and answering with fallbacks (L112).
- Cost feedback loop from design to unit cost (L113).
- Cells sharing one model gateway (L114).
- Nine-step design loop (L115).
- Reminder delivery sequence with unknown outcome (L116).
- Quarantined upload and scan sequence (L117).
- Migration plan with decision gates (L118).
- Diagnosis, policy, actions and feedback loop (L119).
- Decision routing from change to ADR and checks (L120).
- Stream teams, platform and contracts (L121).
- Work to measures to outcomes to decisions (L122).
- Capstone path from framing to communication (L123).

## Lessons learned from exercises

_Added after you submit answers._
