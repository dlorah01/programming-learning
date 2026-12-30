---
layout: default
title: "Roadmap — Software Architecture & System Design"
---
# Roadmap — Software Architecture & System Design

[Course index](index.md) · [Learning journal](learning_journal.md)

**Current position:** all 123 lessons delivered (exercises, projects and milestones pending your confirmation).
**Progress:** 123 of 123 lessons delivered.

**Re-check (30 December 2026):** the runnable Node, SQL and shell labs were run again on macOS with Node 22.13, PostgreSQL 16 and 18, and Redis. Results matched the lessons; timings depend on the machine. The Docker lab, and the Kubernetes, Terraform, k6 and NestJS samples, were not run.

## How this roadmap works

- **Next lesson** = the lowest-numbered lesson with status `Pending`.
- `next`, `continua` or `siguiente` produces exactly one lesson, then updates this file, the index and the journal. Existing content is preserved.
- A question or clarification does not advance the course.
- Statuses: `Pending` (not written), `Delivered` (written, yours to study), `Completed` (only after you confirm it).
- Exercises, projects and milestones stay unchecked until you confirm them.

## Sequencing logic

The order follows dependencies rather than the original module numbering:

```mermaid
flowchart LR
  A["Requirements<br/>and estimation"] --> B["Machine and<br/>network"] --> C["Application<br/>and API design"] --> D["Data and<br/>caching"]
  D --> E["Traffic and<br/>capacity"] --> F["Distributed<br/>systems"] --> G["Messaging"] --> H["Reliability,<br/>observability, security"]
  H --> I["Cloud and<br/>delivery"] --> J["Services and<br/>patterns"] --> K["Data-intensive,<br/>SaaS, AI, cost"] --> L["Interviews and<br/>Staff practice"]
```

- Estimation and a first design method come early so every later lesson can use them; the full method returns in Phase 12.
- Data precedes distributed systems, so replication lag and transactions are concrete before the theory.
- Microservices come after distributed systems, messaging and observability, which they depend on.
- Case studies are spread across phases for spaced and interleaved practice.

The **Module** column maps each lesson to your original 27 modules. **Prerequisites** are lesson numbers.

## Phase 0 — Orientation and the architect's toolkit

Think in requirements, trade-offs and numbers before touching technology.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 1 | [What architecture and system design are; how engineers approach design](01_software_architecture_fundamentals.md) | 1 | Explain architecture drivers and reason through a first design | — | Delivered |
| 2 | [Requirements, constraints and quality attribute scenarios](02_requirements_quality_attributes.md) | 1 | Turn vague wishes into testable scenarios | 1 | Delivered |
| 3 | [Back-of-the-envelope estimation](03_estimation_fundamentals.md) | 5, 11 | Estimate RPS, storage, bandwidth and connections | 1 | Delivered |
| 4 | [Diagrams, ADRs, technical debt and evolutionary architecture](04_diagrams_adrs_documentation.md) | 1, 6 | Communicate and record decisions | 1, 2 | Delivered |
| 5 | [A first repeatable design method](05_design_method_v1.md) | 24 | Apply a structured process to an unfamiliar problem | 2, 3, 4 | Delivered |
| 6 | [Review 0 and design challenge](06_review_phase_0.md) | review | Retrieve and combine Phase 0 ideas | 1-5 | Delivered |

- [ ] **Project** — P0: Write a one-page design brief, two ADRs and a context diagram for a SaaS you know.
- [ ] **Review milestone** — M0: Turn a vague request into measurable requirements and a first estimate.

## Phase 1 — Machine and network foundations

Know what physically happens when software runs and communicates.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 7 | [Processes, threads, the event loop, concurrency and parallelism](07_processes_threads_concurrency.md) | 2 | Choose a concurrency model for a workload | 1 | Delivered |
| 8 | [CPU, memory, storage, filesystems and I/O](08_memory_cpu_io_filesystems.md) | 2 | Explain where time goes and what is durable | 7 | Delivered |
| 9 | [Race conditions, locks, deadlocks and resource limits](09_synchronization_races_deadlocks.md) | 2 | Find and prevent concurrency bugs | 7 | Delivered |
| 10 | [Latency, throughput, complexity and backpressure](10_latency_throughput_backpressure.md) | 2 | Reason about queues and saturation | 3, 7, 8 | Delivered |
| 11 | [TCP/IP, addressing, NAT, DNS, TCP and UDP](11_networking_ip_dns_tcp_udp.md) | 3 | Follow a connection through its lifecycle | 8 | Delivered |
| 12 | [HTTP/1.1, HTTP/2, HTTP/3, TLS and certificates](12_http_tls.md) | 3 | Choose and tune application protocols | 11 | Delivered |
| 13 | [Long polling, SSE, WebSockets, gRPC and REST transport](13_realtime_and_rpc.md) | 3 | Select a communication style | 12 | Delivered |
| 14 | [Proxies, pooling, keep-alive, firewalls, packet loss, timeouts and retries](14_network_failures_timeouts.md) | 3 | Design calls that survive a bad network | 10-13 | Delivered |
| 15 | [Review 1: debug a slow request path](15_review_phase_1.md) | review | Diagnose across layers | 7-14 | Delivered |

- [ ] **Project** — P1: Load-test a small NestJS + PostgreSQL API; find and explain its first bottleneck.
- [ ] **Review milestone** — M1: Trace one browser request to disk and back, naming every queue and timeout.

## Phase 2 — Application and interface architecture

Structure one deployable system well before distributing it.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 16 | [Modularity, coupling, cohesion and separation of concerns](16_modularity_coupling_cohesion.md) | 4 | Judge boundary quality | 1 | Delivered |
| 17 | [Layered, N-tier, hexagonal, onion and Clean Architecture](17_layered_hexagonal_clean.md) | 4 | Apply dependency inversion only where it pays | 16 | Delivered |
| 18 | [Domain-Driven Design and bounded contexts](18_domain_driven_design.md) | 4 | Find boundaries from the domain | 16 | Delivered |
| 19 | [Monolith, modular monolith, SOA, microservices, events, serverless](19_architecture_styles.md) | 4 | Compare styles against drivers | 17, 18 | Delivered |
| 20 | [REST, HTTP semantics, resources, errors, pagination and filtering](20_rest_api_design.md) | 5 | Design a clear API contract | 12 | Delivered |
| 21 | [Idempotency, versioning, OpenAPI and contract testing](21_idempotency_versioning_contracts.md) | 5 | Change APIs without breaking clients | 20 | Delivered |
| 22 | [GraphQL, gRPC, event interfaces, gateways and BFF](22_interface_styles_gateways_bff.md) | 5 | Pick an interface style | 13, 21 | Delivered |
| 23 | [Authentication, authorization and rate limiting at the API edge](23_authn_authz_rate_limiting.md) | 5 | Protect an API | 21 | Delivered |
| 24 | [Review 2: critique a modular design](24_review_2_modular_design.md) | review | Defend boundaries and contracts | 16-23 | Delivered |

- [ ] **Project** — P2: Build a modular monolith for appointment booking with enforced module boundaries.
- [ ] **Review milestone** — M2: Review a flawed codebase structure and propose a migration.

## Phase 3 — Data architecture and caching

Data outlives code: model, protect, grow and speed it up.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 25 | [Data models, normalization and choosing a database](25_data_models_choosing_database.md) | 6 | Select storage from access patterns | 2, 3 | Delivered |
| 26 | [Storage engines, indexes and query performance](26_storage_engines_indexes_queries.md) | 6 | Explain and fix slow queries | 8, 25 | Delivered |
| 27 | [ACID, isolation levels, MVCC and locking](27_acid_isolation_mvcc_locking.md) | 6 | Prevent anomalies | 9, 26 | Delivered |
| 28 | [Replication, read replicas, failover, backup and recovery](28_replication_failover_backup.md) | 6 | Handle lag and data loss windows | 27 | Delivered |
| 29 | [Partitioning, sharding and distributed databases](29_partitioning_sharding_distributed.md) | 6 | Choose a partition key | 28 | Delivered |
| 30 | [Schema evolution, zero-downtime migrations and pooling](30_schema_migrations_pooling.md) | 6 | Change a live schema safely | 27 | Delivered |
| 31 | [Multi-tenant data models: a first look](31_multitenant_data_models.md) | 6, 21 | Compare isolation models | 29, 30 | Delivered |
| 32 | [Cache hierarchy, browser, HTTP and CDN caching](32_cache_hierarchy_http_cdn.md) | 7 | Set correct cache policies | 12, 25 | Delivered |
| 33 | [Cache-aside, write strategies, TTL, eviction, Redis and Memcached](33_caching_patterns_redis.md) | 7 | Choose a caching pattern | 32 | Delivered |
| 34 | [Invalidation, stampede, penetration, poisoning and hot keys](34_invalidation_stampede_hot_keys.md) | 7 | Keep caches safe under load | 33 | Delivered |
| 35 | [Case study: URL shortener](35_case_study_url_shortener.md) | 25 | Design a read-heavy system | 24-34 | Delivered |
| 36 | [Review 3: data and cache incident clinic](36_review_3_data_cache_incidents.md) | review | Debug consistency and performance | 25-35 | Delivered |

- [ ] **Project** — P3: Tune PostgreSQL with realistic volume, add a read replica and Redis cache-aside, and measure staleness.
- [ ] **Review milestone** — M3: Choose storage for four workloads and justify each.

## Phase 4 — Traffic, capacity and scale

Spread load and predict where the system breaks.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 37 | [L4 and L7 load balancing, algorithms, health checks and sessions](37_load_balancing.md) | 8 | Choose a balancing strategy | 12, 14 | Delivered |
| 38 | [Consistent hashing, global routing, TLS termination, draining and spikes](38_routing_tls_draining_spikes.md) | 8 | Route traffic safely | 37 | Delivered |
| 39 | [Vertical and horizontal scale, state and autoscaling](39_scaling_state_autoscaling.md) | 11 | Choose what to scale and how | 37 | Delivered |
| 40 | [Little's Law, queueing, tail latency and concurrency limits](40_littles_law_queueing_tail_latency.md) | 11 | Size pools and predict saturation | 10, 39 | Delivered |
| 41 | [Load, stress, spike and soak testing; profiling and bottlenecks](41_load_testing_profiling.md) | 11 | Measure instead of guessing | 40 | Delivered |
| 42 | [Case study: distributed rate limiter](42_case_study_distributed_rate_limiter.md) | 25 | Balance accuracy, latency and availability | 34, 38, 40 | Delivered |
| 43 | [Review 4: find the bottleneck](43_review_4_find_the_bottleneck.md) | review | Quantify and prioritize | 37-42 | Delivered |

- [ ] **Project** — P4: Put three API instances behind a reverse proxy; test draining, health checks and overload.
- [ ] **Review milestone** — M4: Produce a capacity plan for 10x traffic.

## Phase 5 — Distributed systems

The core of the course: reason about partial failure, time, agreement and consistency.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 44 | [Partial failure, partitions, unreliable networks and failure detection](44_partial_failure_and_detection.md) | 9 | Model what can go wrong | 14, 28 | Delivered |
| 45 | [Physical, logical and vector clocks; causality and ordering](45_clocks_causality_ordering.md) | 9 | Order events correctly | 44 | Delivered |
| 46 | [Linearizable, sequential, causal and eventual consistency](46_consistency_models.md) | 9 | Name the guarantee you need | 45 | Delivered |
| 47 | [CAP and PACELC with their assumptions](47_cap_and_pacelc.md) | 9 | Discuss trade-offs precisely | 46 | Delivered |
| 48 | [Leader, multi-leader and leaderless replication; quorums and conflicts](48_replication_topologies_quorums.md) | 9 | Predict replica behavior | 46 | Delivered |
| 49 | [Consensus, Raft and Paxos](49_consensus_raft_paxos.md) | 9 | Explain how agreement survives failures | 48 | Delivered |
| 50 | [Leader election, leases, fencing tokens and split-brain](50_leader_election_leases_fencing.md) | 9 | Coordinate safely | 49 | Delivered |
| 51 | [Two-phase commit and its alternatives](51_two_phase_commit_alternatives.md) | 9 | Decide when atomicity across systems is worth it | 27, 49 | Delivered |
| 52 | [Idempotency, deduplication and the limits of exactly-once](52_idempotency_deduplication_exactly_once.md) | 9 | Make retries safe | 21, 51 | Delivered |
| 53 | [Review 5: partition war games](53_review_5_partition_war_games.md) | review | Defend guarantees under failure | 44-52 | Delivered |

- [ ] **Project** — P5: Build a small replicated key-value store and break it with delays and partitions.
- [ ] **Review milestone** — M5: State the exact guarantees of a design and what happens during a partition.

## Phase 6 — Messaging and event-driven systems

Decouple in time without losing or corrupting work.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 54 | [Sync vs async, queues, pub/sub and delivery guarantees](54_sync_async_queues_pubsub.md) | 10 | Decide when to go asynchronous | 52 | Delivered |
| 55 | [Kafka, RabbitMQ, SQS, SNS and EventBridge internals](55_broker_internals.md) | 10 | Choose a broker from its model | 54 | Delivered |
| 56 | [Partitions, consumer groups, ordering, retries, DLQs and poison messages](56_consumers_ordering_retries_dlq.md) | 10 | Run consumers reliably | 55 | Delivered |
| 57 | [Transactional outbox, CDC and event schema evolution](57_outbox_cdc_schema_evolution.md) | 10 | Publish changes without dual writes | 56 | Delivered |
| 58 | [Sagas: choreography and orchestration](58_sagas_choreography_orchestration.md) | 10 | Manage long business transactions | 51, 57 | Delivered |
| 59 | [Event sourcing and CQRS](59_event_sourcing_cqrs.md) | 10 | Judge when they justify their cost | 57 | Delivered |
| 60 | [Case study: notification service](60_case_study_notification_service.md) | 25 | Design fan-out with retries | 54-58 | Delivered |
| 61 | [Case study: distributed job processing](61_case_study_job_processing.md) | 25 | Schedule, lease and recover work | 50, 56 | Delivered |
| 62 | [Case study: webhook delivery platform](62_case_study_webhook_platform.md) | 25 | Deliver to unreliable receivers | 56, 57 | Delivered |
| 63 | [Review 6: lost and duplicated messages](63_review_6_lost_duplicated_messages.md) | review | Debug asynchronous flows | 54-62 | Delivered |

- [ ] **Project** — P6: Outbox + RabbitMQ or Kafka pipeline with retries, dead-lettering and idempotent consumers.
- [ ] **Review milestone** — M6: Draw every failure point between a database commit and a side effect.

## Phase 7 — Reliability, observability and security

Keep the system working, visible and safe.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 64 | [Availability math, redundancy, failure domains and SPOFs](64_availability_redundancy_spofs.md) | 12 | Set realistic targets | 3, 44 | Delivered |
| 65 | [Backoff, jitter, circuit breakers, bulkheads, load shedding and degradation](65_retries_breakers_shedding.md) | 12 | Contain failures | 64 | Delivered |
| 66 | [RTO, RPO, multi-region and chaos engineering](66_disaster_recovery_chaos.md) | 12 | Plan and test recovery | 28, 64 | Delivered |
| 67 | [Logs, metrics, traces, OpenTelemetry, RED and USE](67_observability_telemetry.md) | 17 | Instrument to answer new questions | 14 | Delivered |
| 68 | [SLIs, SLOs, error budgets, alerting, on-call and postmortems](68_slos_alerting_incidents.md) | 17 | Operate by objectives | 67 | Delivered |
| 69 | [Threat modeling, attack surfaces and defense in depth](69_threat_modeling.md) | 13 | Analyze a design for threats | 1 | Delivered |
| 70 | [OAuth 2.0, OpenID Connect, JWT, sessions, RBAC and ABAC](70_identity_and_access.md) | 13 | Design identity and access | 23, 69 | Delivered |
| 71 | [SQL injection, XSS, CSRF, SSRF and supply-chain risk](71_common_attacks.md) | 13 | Prevent common attacks | 69 | Delivered |
| 72 | [TLS, encryption, keys, secrets, Zero Trust, audit and privacy](72_data_protection.md) | 13 | Protect data and services | 12, 69 | Delivered |
| 73 | [Case study: chat application](73_case_chat.md) | 25 | Scale stateful connections | 13, 45, 56 | Delivered |
| 74 | [Case study: file storage and sharing](74_case_file_storage.md) | 25 | Separate metadata from blobs | 29, 70 | Delivered |
| 75 | [Review 7: production failure analysis](75_review_7_production_failures.md) | review | Respond to incidents | 64-74 | Delivered |

- [ ] **Project** — P7: Add OpenTelemetry, an SLO dashboard, a circuit breaker, a threat model and a failure-injection run.
- [ ] **Review milestone** — M7: Run an incident simulation and write its postmortem.

## Phase 8 — Infrastructure, cloud and delivery

Run the design on real platforms and ship it safely.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 76 | [Containers vs VMs, Docker internals, images, networking, storage, Compose](76_containers_docker.md) | 15 | Explain what a container is | 8 | Delivered |
| 77 | [Kubernetes control plane, pods, deployments, jobs and stateful sets](77_kubernetes_core.md) | 15 | Explain reconciliation | 49, 76 | Delivered |
| 78 | [Services, ingress, probes, resources, autoscaling and alternatives](78_kubernetes_traffic_scaling.md) | 15 | Decide whether Kubernetes is justified | 37, 77 | Delivered |
| 79 | [Service models, regions, AZs, VPCs, subnets, security groups and IAM](79_cloud_networking_iam.md) | 14 | Design a cloud network | 10, 64 | Delivered |
| 80 | [AWS compute, storage, data and messaging, with Azure and GCP equivalents](80_cloud_service_map.md) | 14 | Map needs to managed services | 55, 79 | Delivered |
| 81 | [Pipelines, artifacts, configuration, Terraform and GitOps](81_delivery_pipelines_iac.md) | 18 | Make delivery repeatable | 76, 80 | Delivered |
| 82 | [Feature flags, rolling, blue-green, canary, rollbacks and data migrations](82_releases_and_migrations.md) | 15, 18 | Release without downtime | 30, 81 | Delivered |
| 83 | [Review 8: deployment architecture defense](83_review_8_deployment_defense.md) | review | Weigh operational cost | 76-82 | Delivered |

- [ ] **Project** — P8: Deploy the booking system to AWS with Terraform, CI/CD, canary release and a cost estimate.
- [ ] **Review milestone** — M8: Justify the smallest platform that meets the requirements.

## Phase 9 — Service decomposition and modern patterns

Distribute only when the benefits pay for the costs.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 84 | [Service boundaries, data ownership and independent deployment](84_service_boundaries_ownership.md) | 16 | Decompose by domain | 19, 58 | Delivered |
| 85 | [Discovery, inter-service calls, tracing, versioning and testing](85_inter_service_communication.md) | 16 | Control coupling at runtime | 67, 84 | Delivered |
| 86 | [Anti-patterns, organization and monolith migration](86_antipatterns_and_migration.md) | 16 | Plan an incremental migration | 85 | Delivered |
| 87 | [Sidecar, ambassador, anti-corruption layer, Strangler Fig, gateway and BFF](87_integration_patterns.md) | 20 | Apply integration patterns | 22, 85 | Delivered |
| 88 | [Repository, Unit of Work, materialized views, fan-out/fan-in and scatter-gather](88_data_and_scale_patterns.md) | 20 | Apply data and scale patterns | 29, 59 | Delivered |
| 89 | [Cell-based architecture and blast radius](89_cells_and_blast_radius.md) | 20 | Limit the impact of failure | 29, 64 | Delivered |
| 90 | [Case study: booking and reservation](90_case_booking.md) | 25 | Prevent overselling | 27, 58 | Delivered |
| 91 | [Case study: payment processing](91_case_payments.md) | 25 | Design for correctness and audit | 52, 58 | Delivered |
| 92 | [Case study: e-commerce platform](92_case_ecommerce.md) | 25 | Combine many consistency needs | 90, 91 | Delivered |
| 93 | [Review 9: redesign a distributed monolith](93_review_9_distributed_monolith.md) | review | Simplify a flawed design | 84-92 | Delivered |

- [ ] **Project** — P9: Extract one service from the monolith with the Strangler Fig pattern and measure the added cost.
- [ ] **Review milestone** — M9: Argue for and against splitting a real system.

## Phase 10 — Data-intensive systems

Handle analytics, search and large data flows.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 94 | [OLTP, OLAP, columnar storage, warehouses, lakes and lakehouses](94_analytical_storage.md) | 19 | Separate analytical from transactional work | 26 | Delivered |
| 95 | [ETL/ELT, batch, streams, Spark and Kafka Streams](95_batch_and_stream_pipelines.md) | 19 | Build recoverable pipelines | 55, 94 | Delivered |
| 96 | [Inverted indexes, Elasticsearch and OpenSearch](96_search_indexes.md) | 19 | Design search and keep it in sync | 57 | Delivered |
| 97 | [Case study: search engine](97_case_search_engine.md) | 25 | Index and rank at scale | 96 | Delivered |
| 98 | [Case study: analytics platform](98_case_analytics_platform.md) | 25 | Ingest and query large volumes | 95 | Delivered |
| 99 | [Case study: social news feed](99_case_news_feed.md) | 25 | Choose fan-out strategy | 34, 88 | Delivered |
| 100 | [Case study: image processing service](100_case_image_processing.md) | 25 | Scale compute-heavy async work | 61 | Delivered |
| 101 | [Case study: video streaming](101_case_video_streaming.md) | 25 | Use CDNs and pipelines | 32, 100 | Delivered |
| 102 | [Case study: ride sharing](102_case_ride_sharing.md) | 25 | Handle geospatial real-time data | 29, 73 | Delivered |
| 103 | [Case study: food delivery](103_case_food_delivery.md) | 25 | Coordinate multiple parties | 58, 102 | Delivered |
| 104 | [Case study: real-time collaboration](104_case_realtime_collaboration.md) | 25 | Resolve concurrent edits | 45, 48 | Delivered |
| 105 | [Review 10: interleaved case challenge](105_review_10_case_challenge.md) | review | Transfer patterns across domains | 94-104 | Delivered |

- [ ] **Project** — P10: Stream application changes into an analytics store and a search index.
- [ ] **Review milestone** — M10: Define freshness and correctness for a data pipeline.

## Phase 11 — SaaS, AI and economics

Connect everything into products with tenants, models and budgets.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 106 | [Tenant isolation, routing, authorization and noisy neighbors](106_tenant_isolation.md) | 21 | Choose isolation per tier | 31, 70, 89 | Delivered |
| 107 | [Quotas, metering, billing, domains, branding, webhooks and audit](107_saas_control_plane.md) | 21 | Design the SaaS control plane | 62, 106 | Delivered |
| 108 | [Case study: multi-tenant SaaS platform](108_case_saas_platform.md) | 25 | Meet enterprise requirements | 107 | Delivered |
| 109 | [Inference, tokens, streaming, routing, caching and cost limits](109_inference_cost_control.md) | 22 | Design around model behavior | 13, 65 | Delivered |
| 110 | [Embeddings, vector stores, chunking, hybrid search, reranking and filtering](110_retrieval_and_vector_search.md) | 22 | Design retrieval | 96, 109 | Delivered |
| 111 | [Agents, tools, evaluation, observability, prompt injection and privacy](111_agents_evaluation_security.md) | 22 | Make AI workflows safe and measurable | 59, 72, 110 | Delivered |
| 112 | [Case study: AI-powered RAG application](112_case_rag_application.md) | 25 | Balance quality, latency, cost and isolation | 106, 111 | Delivered |
| 113 | [Cost models, egress, FinOps, lock-in and total cost of ownership](113_cost_and_lock_in.md) | 23 | Treat cost as a design driver | 80 | Delivered |
| 114 | [Review 11: cost and tenancy challenge](114_review_11_cost_tenancy.md) | review | Optimize under constraints | 106-113 | Delivered |

- [ ] **Project** — P11 (capstone): A multi-tenant SaaS with a RAG feature, quotas, metering, SLOs and cost per tenant.
- [ ] **Review milestone** — M11: Present the capstone to a skeptical review.

## Phase 12 — Interviews and Staff/Principal practice

Lead design discussions, under time pressure and across teams.

| # | Lesson | Module | Learning objective | Prerequisites | Status |
|---|---|---|---|---|---|
| 115 | [The full design method and how to adapt it](115_design_method.md) | 24 | Scope and drive an ambiguous design | 114 | Delivered |
| 116 | [Clarifying, prioritizing, diagramming and handling feedback](116_communicating_design.md) | 26 | Communicate reasoning clearly | 115 | Delivered |
| 117 | [Mock interview: senior level](117_mock_interview_senior.md) | 26 | Perform and get a rubric-based review | 116 | Delivered |
| 118 | [Mock interview: staff level with migration and ambiguity](118_mock_interview_staff.md) | 26 | Show judgment across constraints | 117 | Delivered |
| 119 | [Technical strategy, roadmaps, risk and migration planning](119_technical_strategy.md) | 27 | Plan multi-year change | 86 | Delivered |
| 120 | [RFCs, ADRs at scale, reviews, standards and governance](120_rfcs_adrs_governance.md) | 27 | Influence without bottlenecking | 4, 119 | Delivered |
| 121 | [Platforms, developer portals, cross-team dependencies and Conway's law](121_platforms_conway.md) | 27 | Design for the organization | 120 | Delivered |
| 122 | [Stakeholder communication and measuring architectural success](122_stakeholders_and_success.md) | 27 | Show outcomes | 121 | Delivered |
| 123 | [Final cumulative assessment](123_final_assessment.md) | review | Integrate the whole course | 1-122 | Delivered |

- [ ] **Project** — P12: Write an organization-level RFC with a phased migration plan.
- [ ] **Review milestone** — M12: Pass a full staff-level mock and an RFC review.

## Spaced review schedule

- Each lesson opens with retrieval questions on earlier material (from Lesson 2).
- Revisit a lesson's questions about 1 day, 1 week and 1 month after studying it.
- Each phase ends with a cumulative review lesson.
