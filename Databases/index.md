---
layout: default
title: "SQL & Database Engineering — From Beginner to Expert"
---

# SQL & Database Engineering

A rigorous, PostgreSQL-centered course that builds from relational theory to production database engineering: modeling, advanced SQL, indexing and the query planner, transactions and MVCC, security, operations, architecture and capstone projects.

**Start here:** [Lesson 01 — Database Foundations and the Relational Model](01_database_foundations.md)

**Planning and progress:** [Roadmap](00_roadmap.md) · **Consolidated notes and mental models:** [Continuous Learning Document](continuous_learning.md)

## How to use the course

1. Read a lesson, run its SQL in your own PostgreSQL (setup in Lesson 01).
2. Attempt the exercises before looking at solutions.
3. Return to the continuous document to review mental models.
4. Ask for `next` / `continua` to advance.

## Modules

| Module | Topic | Lessons |
|---|---|---|
| 1 | Database Foundations and Relational Theory | [01](01_database_foundations.md), [02](02_relational_algebra_set_theory.md), [03](03_null_three_valued_logic.md) |
| 2 | SQL Language Fundamentals | [04](04_sql_landscape_ddl_dml.md), [05](05_select_expressions_functions.md) |
| 3 | Data Types and Type Systems | [06](06_numeric_text_boolean_types.md), [07](07_temporal_types_time_zones.md), [08](08_uuid_json_array_enum_custom_types.md) |
| 4 | Filtering, Sorting and Query Logic | [09](09_filtering_predicates_pattern_matching.md), [10](10_sorting_and_pagination.md) |
| 5 | Aggregations and Grouping | [11](11_aggregates_group_by_having.md), [12](12_filter_grouping_sets_rollup_cube.md) |
| 6 | Joins and Relationships | [13](13_join_fundamentals.md), [14](14_outer_semi_anti_joins.md), [15](15_join_algorithms.md) |
| 7 | Subqueries, CTEs and Advanced Query Composition | [16](16_subqueries_correlated_exists.md), [17](17_ctes_materialization.md), [18](18_recursive_ctes_lateral.md) |
| 8 | Window Functions | [19](19_window_function_basics.md), [20](20_window_frames.md), [21](21_window_analytics_patterns.md) |
| 9 | Database Design and Data Modeling | [22](22_requirements_er_modeling.md), [23](23_constraints_keys_referential_actions.md), [24](24_audit_soft_delete_temporal_multitenant.md) |
| 10 | Normalization and Database Theory | [25](25_functional_dependencies_normal_forms.md), [26](26_higher_normal_forms_denormalization.md) |
| 11 | Constraints, Views and Database Objects | [27](27_views_materialized_views.md), [28](28_sequences_generated_schemas.md), [29](29_functions_procedures_triggers.md) |
| 12 | Indexing and Index Architecture | [30](30_index_fundamentals_btree.md), [31](31_composite_partial_expression_indexes.md), [32](32_gin_gist_brin_hash.md), [33](33_index_maintenance_bloat.md) |
| 13 | Query Execution and Optimization | [34](34_query_processing_pipeline.md), [35](35_explain_and_cost_model.md), [36](36_statistics_cardinality_estimation.md), [37](37_optimization_prepared_statements.md) |
| 14 | Transactions and ACID | [38](38_transactions_acid.md), [39](39_transaction_design.md) |
| 15 | Concurrency Control and Isolation | [40](40_anomalies_isolation_levels.md), [41](41_mvcc_internals.md), [42](42_locking_deadlocks.md), [43](43_optimistic_pessimistic_patterns.md) |
| 16 | PostgreSQL Internals and Advanced Features | [44](44_postgres_architecture_wal.md), [45](45_storage_toast_vacuum.md), [46](46_catalogs_extensions_json_fts.md), [47](47_partitioning_advisory_notify_tuning.md) |
| 17 | SQL Security | [48](48_roles_privileges_rls.md), [49](49_injection_secure_functions_encryption.md) |
| 18 | Database Administration and Reliability | [50](50_connections_pooling_monitoring.md), [51](51_backup_pitr_replication.md), [52](52_migrations_operations_troubleshooting.md) |
| 19 | Advanced Data Architecture | [53](53_scaling_partitioning_sharding.md), [54](54_cqrs_events_outbox_cdc.md), [55](55_oltp_olap_dimensional_modeling.md) |
| 20 | SQL in Real Software Engineering | [56](56_node_typescript_drivers_pools.md), [57](57_orms_query_builders_n_plus_1.md), [58](58_migrations_testing_supabase.md) |
| 21 | SQL Dialects and Database Comparisons | [59](59_mysql_sqlite_comparison.md), [60](60_sqlserver_oracle_comparison.md) |
| 22 | Advanced SQL Problem Solving | [61](61_hierarchies_gaps_islands_dedup.md), [62](62_sessionization_time_series.md), [63](63_cohort_retention_funnel.md), [64](64_reconciliation_state_reconstruction.md) |
| 23 | Professional Mastery and Capstone Projects | [65](65_capstone_ecommerce.md), [66](66_capstone_multitenant_saas.md), [67](67_capstone_financial_system.md), [68](68_capstone_analytics.md), [69](69_capstone_event_processing.md), [70](70_capstone_production_backend.md) |

Lessons shown as links are available; others are generated as the course progresses.

## Available lessons

- [01 — Database Foundations and the Relational Model](01_database_foundations.md)
- [02 — Relational Algebra, Relational Calculus and Set Theory](02_relational_algebra_set_theory.md)
- [03 — NULL Semantics, Three-Valued Logic and Declarative Thinking](03_null_three_valued_logic.md)
- [04 — SQL Standards, Dialects, DDL/DML/DQL/DCL/TCL and Core Statements](04_sql_landscape_ddl_dml.md)
- [05 — SELECT Anatomy, Expressions, CASE/COALESCE/NULLIF/CAST and Logical Processing Order](05_select_expressions_functions.md)
- [06 — Numeric, Text and Boolean Types; Precision, Collation and Encoding](06_numeric_text_boolean_types.md)
- [07 — DATE/TIME/TIMESTAMP/TIMESTAMPTZ/INTERVAL and Time Zone Pitfalls](07_temporal_types_time_zones.md)
- [08 — UUID, JSON/JSONB, Arrays, Enums, Binary and Custom Types; Coercion](08_uuid_json_array_enum_custom_types.md)
- [09 — Predicates, Operator Precedence, Pattern Matching and Filtering at Scale](09_filtering_predicates_pattern_matching.md)
- [10 — Sorting, NULL Ordering, Offset vs Keyset Pagination, Deterministic Ordering](10_sorting_and_pagination.md)
- [11 — Aggregates, GROUP BY, HAVING, DISTINCT Aggregates](11_aggregates_group_by_having.md)
- [12 — Conditional Aggregation, FILTER, GROUPING SETS, ROLLUP, CUBE, Statistics](12_filter_grouping_sets_rollup_cube.md)
- [13 — INNER/CROSS/SELF Joins, Cardinality and Duplicate Rows](13_join_fundamentals.md)
- [14 — Outer, Semi and Anti Joins; EXISTS vs IN; NULL Behavior](14_outer_semi_anti_joins.md)
- [15 — Nested Loop, Hash and Merge Joins in PostgreSQL](15_join_algorithms.md)
- [16 — Scalar, Correlated and Non-Correlated Subqueries; ANY/ALL](16_subqueries_correlated_exists.md)
- [17 — CTEs, Derived Tables, Materialization and Composition Patterns](17_ctes_materialization.md)
- [18 — Recursive CTEs and LATERAL Joins](18_recursive_ctes_lateral.md)
- [19 — OVER, PARTITION BY, Ranking and Offset Functions](19_window_function_basics.md)
- [20 — Frames: ROWS, RANGE, GROUPS; Running Totals and Moving Averages](20_window_frames.md)
- [21 — Advanced Analytical Window Patterns](21_window_analytics_patterns.md)
- [22 — Requirements, ER Modeling and Conceptual/Logical/Physical Design](22_requirements_er_modeling.md)
- [23 — Key Design, Constraints, Referential Actions, Junction Tables](23_constraints_keys_referential_actions.md)
- [24 — Audit Columns, Soft Deletes, Temporal Data, Multi-Tenancy, Schema Evolution](24_audit_soft_delete_temporal_multitenant.md)
- [25 — Functional Dependencies, Attribute Closure, 1NF-BCNF](25_functional_dependencies_normal_forms.md)
- [26 — 4NF, 5NF, Lossless Decomposition, Denormalization Trade-offs](26_higher_normal_forms_denormalization.md)
- [27 — Views, Materialized Views and Refresh Strategies](27_views_materialized_views.md)
- [28 — Sequences, Identity, Generated Columns, Temp/Unlogged Tables, Schemas, search_path](28_sequences_generated_schemas.md)
- [29 — Functions, Procedures, Triggers and Rules](29_functions_procedures_triggers.md)
- [30 — Scans, B-tree Structure and Why Indexes Exist](30_index_fundamentals_btree.md)
- [31 — Composite, Covering, Partial, Expression and Unique Indexes](31_composite_partial_expression_indexes.md)
- [32 — GIN, GiST, BRIN, Hash and Full-Text Indexes](32_gin_gist_brin_hash.md)
- [33 — Selectivity, Statistics, Bloat, Write Amplification and When Indexes Hurt](33_index_maintenance_bloat.md)
- [34 — Parsing, Rewriting, Planning and Execution](34_query_processing_pipeline.md)
- [35 — EXPLAIN, EXPLAIN ANALYZE, Buffers and the Cost Model](35_explain_and_cost_model.md)
- [36 — Statistics, Histograms and Cardinality Estimation](36_statistics_cardinality_estimation.md)
- [37 — Optimization Practice, Prepared Statements, Generic vs Custom Plans, Slow Query Analysis](37_optimization_prepared_statements.md)
- [38 — Transactions, ACID, Savepoints and Rollback Behavior](38_transactions_acid.md)
- [39 — Transaction Design, Long-Running Transactions and Application Management](39_transaction_design.md)
- [40 — Anomalies and Isolation Levels](40_anomalies_isolation_levels.md)
- [41 — MVCC and Tuple Visibility in PostgreSQL](41_mvcc_internals.md)
- [42 — Locks, SELECT FOR UPDATE/SHARE, Deadlocks and Contention](42_locking_deadlocks.md)
- [43 — Optimistic vs Pessimistic Concurrency Patterns; Vacuum and Visibility](43_optimistic_pessimistic_patterns.md)
- [44 — Architecture, Processes, Shared Buffers, WAL and Checkpoints](44_postgres_architecture_wal.md)
- [45 — Heap, Pages, TOAST, VACUUM, ANALYZE and Autovacuum](45_storage_toast_vacuum.md)
- [46 — System Catalogs, Extensions, JSONB, Arrays and Full-Text Search](46_catalogs_extensions_json_fts.md)
- [47 — Partitioning, Inheritance, Advisory Locks, LISTEN/NOTIFY and Tuning](47_partitioning_advisory_notify_tuning.md)
- [48 — Authentication, Roles, Privileges and Row-Level Security](48_roles_privileges_rls.md)
- [49 — SQL Injection, SECURITY DEFINER, search_path, TLS, Encryption and Auditing](49_injection_secure_functions_encryption.md)
- [50 — Configuration, Connection Pooling and Monitoring](50_connections_pooling_monitoring.md)
- [51 — Backups, PITR, WAL Archiving and Replication](51_backup_pitr_replication.md)
- [52 — Migrations, Schema Versioning, Maintenance and Production Troubleshooting](52_migrations_operations_troubleshooting.md)
- [53 — Partitioning, Sharding and Read/Write Scaling](53_scaling_partitioning_sharding.md)
- [54 — CQRS, Event Sourcing, Outbox, CDC and Distributed Consistency](54_cqrs_events_outbox_cdc.md)
- [55 — OLTP vs OLAP, Warehouses, Star/Snowflake Schemas, Multi-Tenant Architectures](55_oltp_olap_dimensional_modeling.md)
- [56 — Node.js/TypeScript Drivers, Pools, Parameterization and Transactions](56_node_typescript_drivers_pools.md)
- [57 — ORMs, Query Builders, N+1 and Raw SQL Trade-offs](57_orms_query_builders_n_plus_1.md)
- [58 — Migrations, Idempotency, Retries, Integration Testing and Supabase](58_migrations_testing_supabase.md)
- [59 — PostgreSQL vs MySQL vs SQLite](59_mysql_sqlite_comparison.md)
- [60 — PostgreSQL vs SQL Server vs Oracle](60_sqlserver_oracle_comparison.md)
- [61 — Hierarchies, Gaps and Islands, Deduplication, Top-N per Group](61_hierarchies_gaps_islands_dedup.md)
- [62 — Sessionization, Running Calculations and Time-Series](62_sessionization_time_series.md)
- [63 — Cohort, Retention and Funnel Analysis](63_cohort_retention_funnel.md)
- [64 — Inventory, Financial Calculations, Historical State and Data Reconciliation](64_reconciliation_state_reconstruction.md)
- [65 — Capstone 1 — E-commerce Relational Database](65_capstone_ecommerce.md)
- [66 — Capstone 2 — Multi-Tenant SaaS Database](66_capstone_multitenant_saas.md)
- [67 — Capstone 3 — Financial Transaction System](67_capstone_financial_system.md)
- [68 — Capstone 4 — Analytics and Reporting Database](68_capstone_analytics.md)
- [69 — Capstone 5 — High-Volume Event Processing System](69_capstone_event_processing.md)
- [70 — Capstone 6 — Production-Grade PostgreSQL Backend](70_capstone_production_backend.md)
