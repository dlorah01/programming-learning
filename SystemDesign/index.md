---
layout: default
title: "Software Architecture & System Design"
---
# Software Architecture & System Design

A progressive program from foundations to Staff/Principal-level judgment, for an experienced full-stack TypeScript engineer.

## Start here

- [Roadmap](00_roadmap.md) — sequence, objectives, prerequisites, progress, projects and milestones
- [Learning journal](learning_journal.md) — cumulative principles, models, trade-offs and formulas

## Lessons

### Phase 0 — Orientation and the architect's toolkit

1. [What architecture and system design are; how engineers approach design](01_software_architecture_fundamentals.md)
2. [Requirements, constraints and quality attribute scenarios](02_requirements_quality_attributes.md)
3. [Back-of-the-envelope estimation](03_estimation_fundamentals.md)
4. [Diagrams, ADRs, technical debt and evolutionary architecture](04_diagrams_adrs_documentation.md)
5. [A first repeatable design method](05_design_method_v1.md)
6. [Review 0 and design challenge](06_review_phase_0.md)

### Phase 1 — Machine and network foundations

{:start="7"}
7. [Processes, threads, the event loop, concurrency and parallelism](07_processes_threads_concurrency.md)
8. [CPU, memory, storage, filesystems and I/O](08_memory_cpu_io_filesystems.md)
9. [Race conditions, locks, deadlocks and resource limits](09_synchronization_races_deadlocks.md)
10. [Latency, throughput, complexity and backpressure](10_latency_throughput_backpressure.md)
11. [TCP/IP, addressing, NAT, DNS, TCP and UDP](11_networking_ip_dns_tcp_udp.md)
12. [HTTP/1.1, HTTP/2, HTTP/3, TLS and certificates](12_http_tls.md)
13. [Long polling, SSE, WebSockets, gRPC and REST transport](13_realtime_and_rpc.md)
14. [Proxies, pooling, keep-alive, firewalls, packet loss, timeouts and retries](14_network_failures_timeouts.md)
15. [Review 1: debug a slow request path](15_review_phase_1.md)

### Phase 2 — Application and interface architecture
16. [Modularity, coupling, cohesion and separation of concerns](16_modularity_coupling_cohesion.md)
17. [Layered, N-tier, hexagonal, onion and Clean Architecture](17_layered_hexagonal_clean.md)
18. [Domain-Driven Design and bounded contexts](18_domain_driven_design.md)
19. [Monolith, modular monolith, SOA, microservices, events, serverless](19_architecture_styles.md)
20. [REST, HTTP semantics, resources, errors, pagination and filtering](20_rest_api_design.md)
21. [Idempotency, versioning, OpenAPI and contract testing](21_idempotency_versioning_contracts.md)
22. [GraphQL, gRPC, event interfaces, gateways and BFF](22_interface_styles_gateways_bff.md)
23. [Authentication, authorization and rate limiting at the API edge](23_authn_authz_rate_limiting.md)
24. [Review 2: critique a modular design](24_review_2_modular_design.md)

### Phase 3 — Data architecture and caching
25. [Data models, normalization and choosing a database](25_data_models_choosing_database.md)
26. [Storage engines, indexes and query performance](26_storage_engines_indexes_queries.md)
27. [ACID, isolation levels, MVCC and locking](27_acid_isolation_mvcc_locking.md)
28. [Replication, read replicas, failover, backup and recovery](28_replication_failover_backup.md)
29. [Partitioning, sharding and distributed databases](29_partitioning_sharding_distributed.md)
30. [Schema evolution, zero-downtime migrations and pooling](30_schema_migrations_pooling.md)
31. [Multi-tenant data models: a first look](31_multitenant_data_models.md)
32. [Cache hierarchy, browser, HTTP and CDN caching](32_cache_hierarchy_http_cdn.md)
33. [Cache-aside, write strategies, TTL, eviction, Redis and Memcached](33_caching_patterns_redis.md)
34. [Invalidation, stampede, penetration, poisoning and hot keys](34_invalidation_stampede_hot_keys.md)
35. [Case study: URL shortener](35_case_study_url_shortener.md)
36. [Review 3: data and cache incident clinic](36_review_3_data_cache_incidents.md)

### Phase 4 — Traffic, capacity and scale
37. [L4 and L7 load balancing, algorithms, health checks and sessions](37_load_balancing.md)
38. [Consistent hashing, global routing, TLS termination, draining and spikes](38_routing_tls_draining_spikes.md)
39. [Vertical and horizontal scale, state and autoscaling](39_scaling_state_autoscaling.md)
40. [Little's Law, queueing, tail latency and concurrency limits](40_littles_law_queueing_tail_latency.md)
41. [Load, stress, spike and soak testing; profiling and bottlenecks](41_load_testing_profiling.md)
42. [Case study: distributed rate limiter](42_case_study_distributed_rate_limiter.md)
43. [Review 4: find the bottleneck](43_review_4_find_the_bottleneck.md)

### Phase 5 — Distributed systems
44. [Partial failure, partitions, unreliable networks and failure detection](44_partial_failure_and_detection.md)
45. [Physical, logical and vector clocks; causality and ordering](45_clocks_causality_ordering.md)
46. [Linearizable, sequential, causal and eventual consistency](46_consistency_models.md)
47. [CAP and PACELC with their assumptions](47_cap_and_pacelc.md)
48. [Leader, multi-leader and leaderless replication; quorums and conflicts](48_replication_topologies_quorums.md)
49. [Consensus, Raft and Paxos](49_consensus_raft_paxos.md)
50. [Leader election, leases, fencing tokens and split-brain](50_leader_election_leases_fencing.md)
51. [Two-phase commit and its alternatives](51_two_phase_commit_alternatives.md)
52. [Idempotency, deduplication and the limits of exactly-once](52_idempotency_deduplication_exactly_once.md)
53. [Review 5: partition war games](53_review_5_partition_war_games.md)

### Phase 6 — Messaging and event-driven systems
54. [Sync vs async, queues, pub/sub and delivery guarantees](54_sync_async_queues_pubsub.md)
55. [Kafka, RabbitMQ, SQS, SNS and EventBridge internals](55_broker_internals.md)
56. [Partitions, consumer groups, ordering, retries, DLQs and poison messages](56_consumers_ordering_retries_dlq.md)
57. [Transactional outbox, CDC and event schema evolution](57_outbox_cdc_schema_evolution.md)
58. [Sagas: choreography and orchestration](58_sagas_choreography_orchestration.md)
59. [Event sourcing and CQRS](59_event_sourcing_cqrs.md)
60. [Case study: notification service](60_case_study_notification_service.md)
61. [Case study: distributed job processing](61_case_study_job_processing.md)
62. [Case study: webhook delivery platform](62_case_study_webhook_platform.md)
63. [Review 6: lost and duplicated messages](63_review_6_lost_duplicated_messages.md)

### Phase 7 — Reliability, observability and security
64. [Availability math, redundancy, failure domains and SPOFs](64_availability_redundancy_spofs.md)
65. [Backoff, jitter, circuit breakers, bulkheads, load shedding and degradation](65_retries_breakers_shedding.md)
66. [RTO, RPO, multi-region and chaos engineering](66_disaster_recovery_chaos.md)
67. [Logs, metrics, traces, OpenTelemetry, RED and USE](67_observability_telemetry.md)
68. [SLIs, SLOs, error budgets, alerting, on-call and postmortems](68_slos_alerting_incidents.md)
69. [Threat modeling, attack surfaces and defense in depth](69_threat_modeling.md)
70. [OAuth 2.0, OpenID Connect, JWT, sessions, RBAC and ABAC](70_identity_and_access.md)
71. [SQL injection, XSS, CSRF, SSRF and supply-chain risk](71_common_attacks.md)
72. [TLS, encryption, keys, secrets, Zero Trust, audit and privacy](72_data_protection.md)
73. [Case study: chat application](73_case_chat.md)
74. [Case study: file storage and sharing](74_case_file_storage.md)
75. [Review 7: production failure analysis](75_review_7_production_failures.md)

### Phase 8 — Infrastructure, cloud and delivery

{:start="76"}
76. [Containers vs VMs, Docker internals, images, networking, storage, Compose](76_containers_docker.md)
77. [Kubernetes control plane, pods, deployments, jobs and stateful sets](77_kubernetes_core.md)
78. [Services, ingress, probes, resources, autoscaling and alternatives](78_kubernetes_traffic_scaling.md)
79. [Service models, regions, AZs, VPCs, subnets, security groups and IAM](79_cloud_networking_iam.md)
80. [AWS compute, storage, data and messaging, with Azure and GCP equivalents](80_cloud_service_map.md)
81. [Pipelines, artifacts, configuration, Terraform and GitOps](81_delivery_pipelines_iac.md)
82. [Feature flags, rolling, blue-green, canary, rollbacks and data migrations](82_releases_and_migrations.md)
83. [Review 8: deployment architecture defense](83_review_8_deployment_defense.md)

### Phase 9 — Service decomposition and modern patterns

{:start="84"}
84. [Service boundaries, data ownership and independent deployment](84_service_boundaries_ownership.md)
85. [Discovery, inter-service calls, tracing, versioning and testing](85_inter_service_communication.md)
86. [Anti-patterns, organization and monolith migration](86_antipatterns_and_migration.md)
87. [Sidecar, ambassador, anti-corruption layer, Strangler Fig, gateway and BFF](87_integration_patterns.md)
88. [Repository, Unit of Work, materialized views, fan-out/fan-in and scatter-gather](88_data_and_scale_patterns.md)
89. [Cell-based architecture and blast radius](89_cells_and_blast_radius.md)
90. [Case study: booking and reservation](90_case_booking.md)
91. [Case study: payment processing](91_case_payments.md)
92. [Case study: e-commerce platform](92_case_ecommerce.md)
93. [Review 9: redesign a distributed monolith](93_review_9_distributed_monolith.md)

### Phase 10 — Data-intensive systems

{:start="94"}
94. [OLTP, OLAP, columnar storage, warehouses, lakes and lakehouses](94_analytical_storage.md)
95. [ETL/ELT, batch, streams, Spark and Kafka Streams](95_batch_and_stream_pipelines.md)
96. [Inverted indexes, Elasticsearch and OpenSearch](96_search_indexes.md)
97. [Case study: search engine](97_case_search_engine.md)
98. [Case study: analytics platform](98_case_analytics_platform.md)
99. [Case study: social news feed](99_case_news_feed.md)
100. [Case study: image processing service](100_case_image_processing.md)
101. [Case study: video streaming](101_case_video_streaming.md)
102. [Case study: ride sharing](102_case_ride_sharing.md)
103. [Case study: food delivery](103_case_food_delivery.md)
104. [Case study: real-time collaboration](104_case_realtime_collaboration.md)
105. [Review 10: interleaved case challenge](105_review_10_case_challenge.md)

### Phase 11 — SaaS, AI and economics

{:start="106"}
106. [Tenant isolation, routing, authorization and noisy neighbors](106_tenant_isolation.md)
107. [Quotas, metering, billing, domains, branding, webhooks and audit](107_saas_control_plane.md)
108. [Case study: multi-tenant SaaS platform](108_case_saas_platform.md)
109. [Inference, tokens, streaming, routing, caching and cost limits](109_inference_cost_control.md)
110. [Embeddings, vector stores, chunking, hybrid search, reranking and filtering](110_retrieval_and_vector_search.md)
111. [Agents, tools, evaluation, observability, prompt injection and privacy](111_agents_evaluation_security.md)
112. [Case study: AI-powered RAG application](112_case_rag_application.md)
113. [Cost models, egress, FinOps, lock-in and total cost of ownership](113_cost_and_lock_in.md)
114. [Review 11: cost and tenancy challenge](114_review_11_cost_tenancy.md)

### Phase 12 — Interviews and Staff/Principal practice

{:start="115"}
115. [The full design method and how to adapt it](115_design_method.md)
116. [Clarifying, prioritizing, diagramming and handling feedback](116_communicating_design.md)
117. [Mock interview: senior level](117_mock_interview_senior.md)
118. [Mock interview: staff level with migration and ambiguity](118_mock_interview_staff.md)
119. [Technical strategy, roadmaps, risk and migration planning](119_technical_strategy.md)
120. [RFCs, ADRs at scale, reviews, standards and governance](120_rfcs_adrs_governance.md)
121. [Platforms, developer portals, cross-team dependencies and Conway's law](121_platforms_conway.md)
122. [Stakeholder communication and measuring architectural success](122_stakeholders_and_success.md)
123. [Final cumulative assessment](123_final_assessment.md)

## How to study

1. Attempt the retrieval questions and exercises **before** rereading.
2. Write or draw your answers; send them for critique.
3. Say which exercises you completed if you want the roadmap updated.
4. Write `next` (or `continua` / `siguiente`) for the following lesson.
