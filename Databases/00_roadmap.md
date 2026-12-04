---
layout: default
title: "SQL & Database Engineering — Roadmap"
---

# 00 — Roadmap

**Current position:** Lesson 70 delivered (exercises pending your attempt). Module 23 is complete and **the course is complete**.
**Next lesson:** none.
**Progress:** 70 of 70 lessons delivered.

## Status legend

- Lesson: ⬜ not started · 🟦 delivered
- Exercises: ⬜ pending · ✅ completed by you (only marked on your input)

## Initial assessment

### Competencies required for professional database engineering
1. **Relational theory:** relations, keys, algebra, normalization, NULL logic.
2. **Query fluency:** joins, aggregation, subqueries/CTEs, windows, recursion.
3. **Modeling:** requirements → entities → schema with correct constraints and evolution plans.
4. **Engine knowledge:** storage, WAL, MVCC, planner, statistics, indexes.
5. **Performance diagnosis:** read `EXPLAIN (ANALYZE, BUFFERS)`, form hypotheses, measure.
6. **Concurrency reasoning:** isolation anomalies, locking, deadlocks, retries.
7. **Operations:** pooling, backup/PITR, replication, migrations, incident response.
8. **Security:** roles, RLS, injection, secrets, auditing.
9. **Architecture judgment:** when relational fits, how to scale and integrate (outbox, CDC, OLAP).
10. **Application integration:** drivers, ORMs, N+1, transactions in code, testing against real databases.

### Estimated starting point (a working hypothesis, not a verdict)
From a frontend/backend TypeScript background with Supabase and some SQL exposure, the likely profile is: comfortable with `SELECT`/`JOIN`/`INSERT`/ORM usage and API-level thinking; **probable gaps** in the areas below. The first lessons include quick self-check prompts so we can correct this estimate from evidence. Tell me where it is wrong and I will compress or skip material.

### Major knowledge gaps this curriculum targets
- **Theory:** why SQL looks the way it does (bags vs sets, 3-valued logic, closure). Often absent in practitioners.
- **Semantics traps:** `NULL` in `NOT IN`, join fan-out, `LEFT JOIN` + `WHERE`, `timestamp` vs `timestamptz`, `numeric` vs `float`.
- **Execution:** how plans are chosen; why identical-looking queries differ by orders of magnitude.
- **Indexing judgment:** multicolumn order, partial/expression indexes, FK indexes, write cost.
- **Concurrency:** Read Committed behavior in PostgreSQL, lost updates, write skew, lock queues.
- **Operations and security:** pooling, vacuum health, PITR, RLS and `SECURITY DEFINER` pitfalls.

### Practical learning environment
- PostgreSQL 17+ in Docker (Compose), `psql` as the primary client, pgAdmin or another GUI introduced later.
- Every lesson ships re-runnable SQL; `EXPLAIN (ANALYZE, BUFFERS)` becomes routine from Module 12.
- Setup is in [Lesson 01](01_database_foundations.md), Section 10.

### Sample database strategy: "Meridian"
One company evolves across the course. Each version is a re-runnable script and later lessons state the version they require.

| Version | Domain | Introduced |
|---|---|---|
| v1 | HR: departments, employees, projects, assignments | Lesson 01 |
| v2 | Commerce: customers, orders (Lesson 09, 10k/200k rows); v2.1 adds products, order_items (Lesson 13); inventory in later lessons | Modules 4–7 |
| v3 | Payments, ledger, accounts | Modules 9, 14–15 |
| v4 | SaaS: tenants, subscriptions, events, large generated datasets | Modules 12–13, 19, 22 |

Larger synthetic datasets (via `generate_series`) are generated when performance matters, so execution plans are real, never invented.

## Cadence and method
- `next` / `continua` produces exactly one lesson, updates this roadmap, `index.md`, and the continuous document.
- Each lesson interleaves earlier material (spaced repetition) and every few lessons includes a cumulative challenge combining prior topics.
- Exercises are not marked complete until you submit them or tell me to.

## Curriculum

### Module 1 — Database Foundations and Relational Theory

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 01 | [Database Foundations and the Relational Model](01_database_foundations.md) | [`01_database_foundations.md`](01_database_foundations.md) | 🟦 delivered | ⬜ |
| 02 | [Relational Algebra, Relational Calculus and Set Theory](02_relational_algebra_set_theory.md) | [`02_relational_algebra_set_theory.md`](02_relational_algebra_set_theory.md) | 🟦 delivered | ⬜ |
| 03 | [NULL Semantics, Three-Valued Logic and Declarative Thinking](03_null_three_valued_logic.md) | [`03_null_three_valued_logic.md`](03_null_three_valued_logic.md) | 🟦 delivered | ⬜ |

### Module 2 — SQL Language Fundamentals

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 04 | [SQL Standards, Dialects, DDL/DML/DQL/DCL/TCL and Core Statements](04_sql_landscape_ddl_dml.md) | [`04_sql_landscape_ddl_dml.md`](04_sql_landscape_ddl_dml.md) | 🟦 delivered | ⬜ |
| 05 | [SELECT Anatomy, Expressions, CASE/COALESCE/NULLIF/CAST and Logical Processing Order](05_select_expressions_functions.md) | [`05_select_expressions_functions.md`](05_select_expressions_functions.md) | 🟦 delivered | ⬜ |

### Module 3 — Data Types and Type Systems

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 06 | [Numeric, Text and Boolean Types; Precision, Collation and Encoding](06_numeric_text_boolean_types.md) | [`06_numeric_text_boolean_types.md`](06_numeric_text_boolean_types.md) | 🟦 delivered | ⬜ |
| 07 | [DATE/TIME/TIMESTAMP/TIMESTAMPTZ/INTERVAL and Time Zone Pitfalls](07_temporal_types_time_zones.md) | [`07_temporal_types_time_zones.md`](07_temporal_types_time_zones.md) | 🟦 delivered | ⬜ |
| 08 | [UUID, JSON/JSONB, Arrays, Enums, Binary and Custom Types; Coercion](08_uuid_json_array_enum_custom_types.md) | [`08_uuid_json_array_enum_custom_types.md`](08_uuid_json_array_enum_custom_types.md) | 🟦 delivered | ⬜ |

### Module 4 — Filtering, Sorting and Query Logic

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 09 | [Predicates, Operator Precedence, Pattern Matching and Filtering at Scale](09_filtering_predicates_pattern_matching.md) | [`09_filtering_predicates_pattern_matching.md`](09_filtering_predicates_pattern_matching.md) | 🟦 delivered | ⬜ |
| 10 | [Sorting, NULL Ordering, Offset vs Keyset Pagination, Deterministic Ordering](10_sorting_and_pagination.md) | [`10_sorting_and_pagination.md`](10_sorting_and_pagination.md) | 🟦 delivered | ⬜ |

### Module 5 — Aggregations and Grouping

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 11 | [Aggregates, GROUP BY, HAVING, DISTINCT Aggregates](11_aggregates_group_by_having.md) | [`11_aggregates_group_by_having.md`](11_aggregates_group_by_having.md) | 🟦 delivered | ⬜ |
| 12 | [Conditional Aggregation, FILTER, GROUPING SETS, ROLLUP, CUBE, Statistics](12_filter_grouping_sets_rollup_cube.md) | [`12_filter_grouping_sets_rollup_cube.md`](12_filter_grouping_sets_rollup_cube.md) | 🟦 delivered | ⬜ |

### Module 6 — Joins and Relationships

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 13 | [INNER/CROSS/SELF Joins, Cardinality and Duplicate Rows](13_join_fundamentals.md) | [`13_join_fundamentals.md`](13_join_fundamentals.md) | 🟦 delivered | ⬜ |
| 14 | [Outer, Semi and Anti Joins; EXISTS vs IN; NULL Behavior](14_outer_semi_anti_joins.md) | [`14_outer_semi_anti_joins.md`](14_outer_semi_anti_joins.md) | 🟦 delivered | ⬜ |
| 15 | [Nested Loop, Hash and Merge Joins in PostgreSQL](15_join_algorithms.md) | [`15_join_algorithms.md`](15_join_algorithms.md) | 🟦 delivered | ⬜ |

### Module 7 — Subqueries, CTEs and Advanced Query Composition

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 16 | [Scalar, Correlated and Non-Correlated Subqueries; ANY/ALL](16_subqueries_correlated_exists.md) | [`16_subqueries_correlated_exists.md`](16_subqueries_correlated_exists.md) | 🟦 delivered | ⬜ |
| 17 | [CTEs, Derived Tables, Materialization and Composition Patterns](17_ctes_materialization.md) | [`17_ctes_materialization.md`](17_ctes_materialization.md) | 🟦 delivered | ⬜ |
| 18 | [Recursive CTEs and LATERAL Joins](18_recursive_ctes_lateral.md) | [`18_recursive_ctes_lateral.md`](18_recursive_ctes_lateral.md) | 🟦 delivered | ⬜ |

### Module 8 — Window Functions

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 19 | [OVER, PARTITION BY, Ranking and Offset Functions](19_window_function_basics.md) | [`19_window_function_basics.md`](19_window_function_basics.md) | 🟦 delivered | ⬜ |
| 20 | [Frames: ROWS, RANGE, GROUPS; Running Totals and Moving Averages](20_window_frames.md) | [`20_window_frames.md`](20_window_frames.md) | 🟦 delivered | ⬜ |
| 21 | [Advanced Analytical Window Patterns](21_window_analytics_patterns.md) | [`21_window_analytics_patterns.md`](21_window_analytics_patterns.md) | 🟦 delivered | ⬜ |

### Module 9 — Database Design and Data Modeling

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 22 | [Requirements, ER Modeling and Conceptual/Logical/Physical Design](22_requirements_er_modeling.md) | [`22_requirements_er_modeling.md`](22_requirements_er_modeling.md) | 🟦 delivered | ⬜ |
| 23 | [Key Design, Constraints, Referential Actions, Junction Tables](23_constraints_keys_referential_actions.md) | [`23_constraints_keys_referential_actions.md`](23_constraints_keys_referential_actions.md) | 🟦 delivered | ⬜ |
| 24 | [Audit Columns, Soft Deletes, Temporal Data, Multi-Tenancy, Schema Evolution](24_audit_soft_delete_temporal_multitenant.md) | [`24_audit_soft_delete_temporal_multitenant.md`](24_audit_soft_delete_temporal_multitenant.md) | 🟦 delivered | ⬜ |

### Module 10 — Normalization and Database Theory

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 25 | [Functional Dependencies, Attribute Closure, 1NF-BCNF](25_functional_dependencies_normal_forms.md) | [`25_functional_dependencies_normal_forms.md`](25_functional_dependencies_normal_forms.md) | 🟦 delivered | ⬜ |
| 26 | [4NF, 5NF, Lossless Decomposition, Denormalization Trade-offs](26_higher_normal_forms_denormalization.md) | [`26_higher_normal_forms_denormalization.md`](26_higher_normal_forms_denormalization.md) | 🟦 delivered | ⬜ |

### Module 11 — Constraints, Views and Database Objects

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 27 | [Views, Materialized Views and Refresh Strategies](27_views_materialized_views.md) | [`27_views_materialized_views.md`](27_views_materialized_views.md) | 🟦 delivered | ⬜ |
| 28 | [Sequences, Identity, Generated Columns, Temp/Unlogged Tables, Schemas, search_path](28_sequences_generated_schemas.md) | [`28_sequences_generated_schemas.md`](28_sequences_generated_schemas.md) | 🟦 delivered | ⬜ |
| 29 | [Functions, Procedures, Triggers and Rules](29_functions_procedures_triggers.md) | [`29_functions_procedures_triggers.md`](29_functions_procedures_triggers.md) | 🟦 delivered | ⬜ |

### Module 12 — Indexing and Index Architecture

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 30 | [Scans, B-tree Structure and Why Indexes Exist](30_index_fundamentals_btree.md) | [`30_index_fundamentals_btree.md`](30_index_fundamentals_btree.md) | 🟦 delivered | ⬜ |
| 31 | [Composite, Covering, Partial, Expression and Unique Indexes](31_composite_partial_expression_indexes.md) | [`31_composite_partial_expression_indexes.md`](31_composite_partial_expression_indexes.md) | 🟦 delivered | ⬜ |
| 32 | [GIN, GiST, BRIN, Hash and Full-Text Indexes](32_gin_gist_brin_hash.md) | [`32_gin_gist_brin_hash.md`](32_gin_gist_brin_hash.md) | 🟦 delivered | ⬜ |
| 33 | [Selectivity, Statistics, Bloat, Write Amplification and When Indexes Hurt](33_index_maintenance_bloat.md) | [`33_index_maintenance_bloat.md`](33_index_maintenance_bloat.md) | 🟦 delivered | ⬜ |

### Module 13 — Query Execution and Optimization

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 34 | [Parsing, Rewriting, Planning and Execution](34_query_processing_pipeline.md) | [`34_query_processing_pipeline.md`](34_query_processing_pipeline.md) | 🟦 delivered | ⬜ |
| 35 | [EXPLAIN, EXPLAIN ANALYZE, Buffers and the Cost Model](35_explain_and_cost_model.md) | [`35_explain_and_cost_model.md`](35_explain_and_cost_model.md) | 🟦 delivered | ⬜ |
| 36 | [Statistics, Histograms and Cardinality Estimation](36_statistics_cardinality_estimation.md) | [`36_statistics_cardinality_estimation.md`](36_statistics_cardinality_estimation.md) | 🟦 delivered | ⬜ |
| 37 | [Optimization Practice, Prepared Statements, Generic vs Custom Plans, Slow Query Analysis](37_optimization_prepared_statements.md) | [`37_optimization_prepared_statements.md`](37_optimization_prepared_statements.md) | 🟦 delivered | ⬜ |

### Module 14 — Transactions and ACID

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 38 | [Transactions, ACID, Savepoints and Rollback Behavior](38_transactions_acid.md) | [`38_transactions_acid.md`](38_transactions_acid.md) | 🟦 delivered | ⬜ |
| 39 | [Transaction Design, Long-Running Transactions and Application Management](39_transaction_design.md) | [`39_transaction_design.md`](39_transaction_design.md) | 🟦 delivered | ⬜ |

### Module 15 — Concurrency Control and Isolation

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 40 | [Anomalies and Isolation Levels](40_anomalies_isolation_levels.md) | [`40_anomalies_isolation_levels.md`](40_anomalies_isolation_levels.md) | 🟦 delivered | ⬜ |
| 41 | [MVCC and Tuple Visibility in PostgreSQL](41_mvcc_internals.md) | [`41_mvcc_internals.md`](41_mvcc_internals.md) | 🟦 delivered | ⬜ |
| 42 | [Locks, SELECT FOR UPDATE/SHARE, Deadlocks and Contention](42_locking_deadlocks.md) | [`42_locking_deadlocks.md`](42_locking_deadlocks.md) | 🟦 delivered | ⬜ |
| 43 | [Optimistic vs Pessimistic Concurrency Patterns; Vacuum and Visibility](43_optimistic_pessimistic_patterns.md) | [`43_optimistic_pessimistic_patterns.md`](43_optimistic_pessimistic_patterns.md) | 🟦 delivered | ⬜ |

### Module 16 — PostgreSQL Internals and Advanced Features

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 44 | [Architecture, Processes, Shared Buffers, WAL and Checkpoints](44_postgres_architecture_wal.md) | [`44_postgres_architecture_wal.md`](44_postgres_architecture_wal.md) | 🟦 delivered | ⬜ |
| 45 | [Heap, Pages, TOAST, VACUUM, ANALYZE and Autovacuum](45_storage_toast_vacuum.md) | [`45_storage_toast_vacuum.md`](45_storage_toast_vacuum.md) | 🟦 delivered | ⬜ |
| 46 | [System Catalogs, Extensions, JSONB, Arrays and Full-Text Search](46_catalogs_extensions_json_fts.md) | [`46_catalogs_extensions_json_fts.md`](46_catalogs_extensions_json_fts.md) | 🟦 delivered | ⬜ |
| 47 | [Partitioning, Inheritance, Advisory Locks, LISTEN/NOTIFY and Tuning](47_partitioning_advisory_notify_tuning.md) | [`47_partitioning_advisory_notify_tuning.md`](47_partitioning_advisory_notify_tuning.md) | 🟦 delivered | ⬜ |

### Module 17 — SQL Security

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 48 | [Authentication, Roles, Privileges and Row-Level Security](48_roles_privileges_rls.md) | [`48_roles_privileges_rls.md`](48_roles_privileges_rls.md) | 🟦 delivered | ⬜ |
| 49 | [SQL Injection, SECURITY DEFINER, search_path, TLS, Encryption and Auditing](49_injection_secure_functions_encryption.md) | [`49_injection_secure_functions_encryption.md`](49_injection_secure_functions_encryption.md) | 🟦 delivered | ⬜ |

### Module 18 — Database Administration and Reliability

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 50 | [Configuration, Connection Pooling and Monitoring](50_connections_pooling_monitoring.md) | [`50_connections_pooling_monitoring.md`](50_connections_pooling_monitoring.md) | 🟦 delivered | ⬜ |
| 51 | [Backups, PITR, WAL Archiving and Replication](51_backup_pitr_replication.md) | [`51_backup_pitr_replication.md`](51_backup_pitr_replication.md) | 🟦 delivered | ⬜ |
| 52 | [Migrations, Schema Versioning, Maintenance and Production Troubleshooting](52_migrations_operations_troubleshooting.md) | [`52_migrations_operations_troubleshooting.md`](52_migrations_operations_troubleshooting.md) | 🟦 delivered | ⬜ |

### Module 19 — Advanced Data Architecture

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 53 | [Partitioning, Sharding and Read/Write Scaling](53_scaling_partitioning_sharding.md) | [`53_scaling_partitioning_sharding.md`](53_scaling_partitioning_sharding.md) | 🟦 delivered | ⬜ |
| 54 | [CQRS, Event Sourcing, Outbox, CDC and Distributed Consistency](54_cqrs_events_outbox_cdc.md) | [`54_cqrs_events_outbox_cdc.md`](54_cqrs_events_outbox_cdc.md) | 🟦 delivered | ⬜ |
| 55 | [OLTP vs OLAP, Warehouses, Star/Snowflake Schemas, Multi-Tenant Architectures](55_oltp_olap_dimensional_modeling.md) | [`55_oltp_olap_dimensional_modeling.md`](55_oltp_olap_dimensional_modeling.md) | 🟦 delivered | ⬜ |

### Module 20 — SQL in Real Software Engineering

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 56 | [Node.js/TypeScript Drivers, Pools, Parameterization and Transactions](56_node_typescript_drivers_pools.md) | [`56_node_typescript_drivers_pools.md`](56_node_typescript_drivers_pools.md) | 🟦 delivered | ⬜ |
| 57 | [ORMs, Query Builders, N+1 and Raw SQL Trade-offs](57_orms_query_builders_n_plus_1.md) | [`57_orms_query_builders_n_plus_1.md`](57_orms_query_builders_n_plus_1.md) | 🟦 delivered | ⬜ |
| 58 | [Migrations, Idempotency, Retries, Integration Testing and Supabase](58_migrations_testing_supabase.md) | [`58_migrations_testing_supabase.md`](58_migrations_testing_supabase.md) | 🟦 delivered | ⬜ |

### Module 21 — SQL Dialects and Database Comparisons

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 59 | [PostgreSQL vs MySQL vs SQLite](59_mysql_sqlite_comparison.md) | [`59_mysql_sqlite_comparison.md`](59_mysql_sqlite_comparison.md) | 🟦 delivered | ⬜ |
| 60 | [PostgreSQL vs SQL Server vs Oracle](60_sqlserver_oracle_comparison.md) | [`60_sqlserver_oracle_comparison.md`](60_sqlserver_oracle_comparison.md) | 🟦 delivered | ⬜ |

### Module 22 — Advanced SQL Problem Solving

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 61 | [Hierarchies, Gaps and Islands, Deduplication, Top-N per Group](61_hierarchies_gaps_islands_dedup.md) | [`61_hierarchies_gaps_islands_dedup.md`](61_hierarchies_gaps_islands_dedup.md) | 🟦 delivered | ⬜ |
| 62 | [Sessionization, Running Calculations and Time-Series](62_sessionization_time_series.md) | [`62_sessionization_time_series.md`](62_sessionization_time_series.md) | 🟦 delivered | ⬜ |
| 63 | [Cohort, Retention and Funnel Analysis](63_cohort_retention_funnel.md) | [`63_cohort_retention_funnel.md`](63_cohort_retention_funnel.md) | 🟦 delivered | ⬜ |
| 64 | [Inventory, Financial Calculations, Historical State and Data Reconciliation](64_reconciliation_state_reconstruction.md) | [`64_reconciliation_state_reconstruction.md`](64_reconciliation_state_reconstruction.md) | 🟦 delivered | ⬜ |

### Module 23 — Professional Mastery and Capstone Projects

| # | Lesson | File | Lesson status | Exercises |
|---|---|---|---|---|
| 65 | [Capstone 1 — E-commerce Relational Database](65_capstone_ecommerce.md) | [`65_capstone_ecommerce.md`](65_capstone_ecommerce.md) | 🟦 delivered | ⬜ |
| 66 | [Capstone 2 — Multi-Tenant SaaS Database](66_capstone_multitenant_saas.md) | [`66_capstone_multitenant_saas.md`](66_capstone_multitenant_saas.md) | 🟦 delivered | ⬜ |
| 67 | [Capstone 3 — Financial Transaction System](67_capstone_financial_system.md) | [`67_capstone_financial_system.md`](67_capstone_financial_system.md) | 🟦 delivered | ⬜ |
| 68 | [Capstone 4 — Analytics and Reporting Database](68_capstone_analytics.md) | [`68_capstone_analytics.md`](68_capstone_analytics.md) | 🟦 delivered | ⬜ |
| 69 | [Capstone 5 — High-Volume Event Processing System](69_capstone_event_processing.md) | [`69_capstone_event_processing.md`](69_capstone_event_processing.md) | 🟦 delivered | ⬜ |
| 70 | [Capstone 6 — Production-Grade PostgreSQL Backend](70_capstone_production_backend.md) | [`70_capstone_production_backend.md`](70_capstone_production_backend.md) | 🟦 delivered | ⬜ |

## Planned cumulative checkpoints
Cumulative challenges are embedded in lessons 12, 21, 33, 45, 58 and 64; interview-focused sets appear at the end of Modules 6, 8, 12, 15 and 22. The curriculum may be expanded when a missing concept is identified (e.g., additional lessons on specific PostgreSQL features); changes will be recorded here.

## Change log
- Lesson 01 delivered; roadmap created.
- Lesson 02 delivered.
- Lesson 03 delivered (Module 1 complete).
- Lesson 04 delivered.
- Lesson 05 delivered (Module 2 complete).
- Lesson 06 delivered.
- Lesson 07 delivered.
- Lesson 08 delivered (Module 3 complete).
- Lesson 09 delivered; Meridian v2 (commerce) lab dataset introduced.
- Lesson 10 delivered (Module 4 complete).
- Lesson 11 delivered.
- Lesson 12 delivered (Module 5 complete).
- Lesson 13 delivered; Meridian v2.1 (products, order_items) added.
- Lesson 14 delivered.
- Lesson 15 delivered (Module 6 complete).
- Lesson 16 delivered.
- Lesson 17 delivered.
- Lesson 18 delivered (Module 7 complete).
- Lesson 19 delivered.
- Lesson 20 delivered.
- Lesson 21 delivered (Module 8 complete).
- Lesson 22 delivered.
- Lesson 23 delivered.
- Lesson 24 delivered (Module 9 complete).
- Lesson 25 delivered.
- Lesson 26 delivered (Module 10 complete).
- Lesson 27 delivered.
- Lesson 28 delivered.
- Lesson 29 delivered (Module 11 complete).
- Lesson 30 delivered.
- Lesson 31 delivered.
- Lesson 32 delivered.
- Lesson 33 delivered (Module 12 complete).
- Lesson 34 delivered.
- Lesson 35 delivered.
- Lesson 36 delivered.
- Lesson 37 delivered (Module 13 complete).
- Lesson 38 delivered.
- Lesson 39 delivered (Module 14 complete).
- Lesson 40 delivered.
- Lesson 41 delivered.
- Lesson 42 delivered.
- Lesson 43 delivered (Module 15 complete).
- Lesson 44 delivered.
- Lesson 45 delivered.
- Lesson 46 delivered.
- Lesson 47 delivered (Module 16 complete).
- Lesson 48 delivered.
- Lesson 49 delivered (Module 17 complete).
- Lesson 50 delivered.
- Lesson 51 delivered.
- Lesson 52 delivered (Module 18 complete).
- Lesson 53 delivered.
- Lesson 54 delivered.
- Lesson 55 delivered (Module 19 complete).
- Lesson 56 delivered.
- Lesson 57 delivered.
- Lesson 58 delivered (Module 20 complete).
- Lesson 59 delivered.
- Lesson 60 delivered (Module 21 complete).
- Lesson 61 delivered.
- Lesson 62 delivered.
- Lesson 63 delivered.
- Lesson 64 delivered (Module 22 complete).
- Lesson 65 delivered.
- Lesson 66 delivered.
- Lesson 67 delivered.
- Lesson 68 delivered.
- Lesson 69 delivered.
- Lesson 70 delivered (Module 23 complete; the course is complete).
