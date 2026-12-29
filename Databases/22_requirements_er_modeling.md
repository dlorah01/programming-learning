---
layout: default
title: "Lesson 22 — Requirements, ER Modeling and Conceptual/Logical/Physical Design"
---

# Lesson 22 — Requirements, ER Modeling and Conceptual / Logical / Physical Design

**Module 9 — Database Design and Data Modeling** · Lesson 1 of 3
**Prerequisites:** Lessons [01](01_database_foundations.md)–[04](04_sql_landscape_ddl_dml.md) (relational model, keys, DDL), [02](02_relational_algebra_set_theory.md) (relations), [13](13_join_fundamentals.md)–[14](14_outer_semi_anti_joins.md) (join cardinality, optional relationships). Meridian v1 and v2.1 loaded.
**Next:** Lesson 23 — Key Design, Constraints, Referential Actions, Junction Tables (see [roadmap](00_roadmap.md)).

**Scope:** the **process** that turns a business problem into tables: requirements analysis, finding entities, attributes and relationships, **cardinality and optionality**, ER diagrams, and the three levels of modelling (**conceptual → logical → physical**). A complete worked design (shipments for Meridian) is built and tested, and Meridian's existing schema is **reverse-engineered** and its cardinalities checked against the data. Deeper treatment of keys, constraints and referential actions is Lesson 23; audit columns, soft deletes, temporal data, multi-tenancy and schema evolution are Lesson 24; normal forms are Lessons 25–26.

Labels: **[Standard]**, **[PG]**, **[PG n+]**.

**About the outputs in this lesson:** SQL results and error messages were **produced by running the lab on PostgreSQL 16.15**, in throwaway schemas (`fulfil`, `rma`) that were dropped afterwards. The **ER diagrams are written as Mermaid text** (`erDiagram`); I did not render them here, so check them in a Mermaid-capable viewer. No performance claims are made.

---

## 0. Retrieval warm-up

1. What is the difference between a primary key and a unique constraint? Can a foreign key be NULL? (Lessons 01, 04)
2. In `order_items`, what is the primary key and why is it composite? (Lesson 13)
3. When a join is "one-to-many", which side holds the foreign key? (Lesson 13)
4. Predict: how can you tell, from the data alone, whether "every order has at least one line" is a **rule** or a **coincidence**? (Answer in Section 7.)

## 1. Why design before DDL

A schema is a set of **promises** the database will keep about the business: "a shipment belongs to exactly one order", "a tracking number is unique per carrier". Code can come and go; data outlives it. Mistakes in the model are the most expensive kind: they leak into every query, every report and every integration, and are painful to change once data exists (Lesson 24).

Design is a conversation with the business first, with notation second, with SQL last:

```
Requirements ──▶ Conceptual model ──▶ Logical model ──▶ Physical model ──▶ DDL, indexes, tests
 (what the         (what exists:        (how it is          (how this DBMS
  business needs)   entities,            organised as        stores and
                    relationships,       relations:          enforces it:
                    rules; no tables)    tables, keys,       types, constraints,
                                         attributes)         indexes, partitions)
```

| Level | Audience | Decides | Does **not** decide |
|---|---|---|---|
| **Conceptual** | business + analysts | entities, relationships, cardinality, optionality, business rules, vocabulary | keys, data types, tables |
| **Logical** | analysts + developers | relations (tables), attributes, primary and foreign keys, normalisation, which rules are structural | PostgreSQL types, index choices |
| **Physical** | developers + DBAs | data types, constraints and their names, indexes, partitioning, tablespaces, naming, privileges | the meaning of the business |

The levels are a **discipline**, not a bureaucracy: in a small project you may sketch the first two on a whiteboard in an hour, but you should still be able to say which decision belongs to which level.

## 2. Requirements analysis

**Inputs:** interviews, existing documents and spreadsheets, screens and reports the business already uses, existing data, regulations, and the questions the data must answer later (reports, dashboards, integrations).

Collect four kinds of statements:

| Kind | Example (Meridian fulfilment) |
|---|---|
| **Facts about things** | "A shipment has a tracking number and leaves from one warehouse." |
| **Business rules** | "A tracking number is unique per carrier." "An order may be shipped in several parcels." |
| **Processes and states** | "A shipment is packed, then in transit, then delivered (or returned)." |
| **Questions to answer** | "Which orders have items not yet shipped?" "How long does each carrier take?" |

Write a **glossary**: one word per concept, defined once ("order" vs "purchase" vs "basket"; "shipped" meaning *left the warehouse* or *delivered*?). Most modelling disputes are disputes about words.

### 2.1 From prose to testable statements

Convert each requirement into a sentence of the form **"Each X has [at least/at most] N Y"**: these are the cardinality statements that become constraints, and they are what you read back to the business to confirm.

Worked requirements for the case study (**Meridian Fulfilment**; the numbering is used below):

- **R1.** An order is shipped in zero or more shipments; a shipment belongs to exactly one order.
- **R2.** A shipment contains one or more lines; each line ships some quantity of one **order line** of that same order.
- **R3.** Each shipment is handled by exactly one carrier and leaves exactly one warehouse.
- **R4.** A carrier's tracking number identifies a shipment (unique per carrier). Different carriers may reuse the same number.
- **R5.** A shipment is `packed`, `in_transit`, `delivered` or `returned`; the business wants the **history** of status changes.
- **R6.** An order line may be split across several shipments, but the total shipped must not exceed the quantity ordered.

R6 is a deliberate trap: it is a rule **across rows of different tables**. Section 6.5 shows that a declarative constraint cannot express it in PostgreSQL.

## 3. Finding entities, attributes and relationships

**Heuristic:** nouns are candidate entities or attributes; verbs are candidate relationships. Then test each candidate.

### 3.1 Entity or attribute?

| Test | Entity if... | Attribute if... |
|---|---|---|
| Does it have its **own identity** the business tracks? | yes (a carrier is tracked, with its own data) | no (a colour name) |
| Does it have **properties of its own**? | yes (a warehouse has a code, a country) | no |
| Can **many** of them relate to one thing, or vice versa? | yes (several lines per shipment) | a single value per thing |
| Does it **change independently** over time? | yes | tied to the owner |
| Is it **shared** by many things (reuse, consistency)? | yes (carrier names) | single-use |

A *country* on a customer is an attribute while Meridian only prints it; it becomes an entity when countries have their own data (currency, tax rules) or the list must be controlled.

### 3.2 Kinds of entities

- **Strong (independent) entity:** identified on its own (`customers`, `products`, `carriers`).
- **Weak (dependent) entity:** identified through its owner (`order_items` is identified by `(order_id, line_no)`; a line has no meaning without its order). The relationship is **identifying**.
- **Associative entity** (association entity): turns a many-to-many relationship into its own entity when the relationship has attributes or its own life (`assignments`: employee ↔ project with the attribute `role`; `shipment_lines`: shipment ↔ order line with `quantity`).

### 3.3 Attributes

Classify before you type them: **simple vs composite** (an address: street, city, postal code: model as separate attributes if you ever query or validate the parts), **single-valued vs multi-valued** (several phone numbers: that is another entity, not a comma-separated column), **stored vs derived** (age from a birth date; an order total from its lines: Section 8), **required vs optional** (optional → NULL, with its three-valued-logic costs: Lesson 03), and **identifying vs descriptive**.

### 3.4 Relationships and their sentence

A relationship is read as two sentences, one per direction:

> Each **order** *is shipped in* zero or more **shipments**.  Each **shipment** *ships* exactly one **order**.

If you cannot say both sentences, the relationship is not yet understood.

## 4. Cardinality and optionality

Two numbers per side of a relationship:

| Term | Meaning | Values |
|---|---|---|
| **Cardinality (maximum)** | at most how many related instances | one, many |
| **Optionality (minimum)** | at least how many | zero (optional), one (mandatory) |

Together they give four combinations per side: **0..1**, **1..1** (exactly one), **0..N** (zero or more), **1..N** (one or more).

| Type | Typical implementation |
|---|---|
| **1:N** (order → shipments) | foreign key on the "many" side (`shipments.order_id`) |
| **1:1** | foreign key with a `UNIQUE` constraint (or sharing the primary key) on the dependent side |
| **M:N** (order lines ↔ shipments) | resolve into an **associative entity** (`shipment_lines`) with two foreign keys |
| **Recursive** (employee → manager) | foreign key to the same table, nullable at the top (`employees.manager_id`) |

**What PostgreSQL can declare** (details in Lesson 23):

| Rule | Declarative? |
|---|---|
| "exactly one parent" (1..1 on the child side) | `NOT NULL` foreign key |
| "at most one parent" (0..1) | nullable foreign key |
| "at most one child" (1:1) | foreign key + `UNIQUE` |
| "**at least one** child" (the 1..N minimum on the parent side) | **no**: needs triggers/deferred checks or application logic (observed in 6.5) |
| a value from a fixed list | `CHECK (... IN (...))` or a lookup table + foreign key |
| rules across rows/tables (R6) | not with `CHECK`; triggers, or a design that makes them structural |

This asymmetry matters: **maximum** cardinality and **mandatory parent** are easy; **minimum children** and **cross-row sums** are hard. A good model turns hard rules into structural ones whenever it can (Section 6.4, the same-order rule).

## 5. ER diagrams

Common notations: **Chen** (diamonds for relationships), **crow's foot** (the common industry form), **UML class diagrams**. These lessons use **crow's foot** because it prints cardinality and optionality on the line ends.

Crow's-foot symbols (read at the end next to the entity):

| Symbol (Mermaid) | Meaning |
|---|---|
| `\|\|` | exactly one |
| `\|o` / `o\|` | zero or one |
| `}o` / `o{` | zero or more |
| `}\|` / `\|{` | one or more |

Mermaid syntax: `ENTITY_A <left> -- <right> ENTITY_B : "verb"`, for example `ORDER ||--o{ SHIPMENT : "is shipped in"` ("one order ... zero or more shipments"). Use `--` for identifying relationships and `..` for non-identifying ones.

**Conceptual model** (Meridian Fulfilment, no keys, no types):

```mermaid
erDiagram
    ORDER          ||--o{ SHIPMENT       : "is shipped in"
    CARRIER        ||--o{ SHIPMENT       : "handles"
    WAREHOUSE      ||--o{ SHIPMENT       : "dispatches"
    SHIPMENT       ||--|{ SHIPMENT_LINE  : "contains"
    ORDER_ITEM     ||--o{ SHIPMENT_LINE  : "is shipped as"
    SHIPMENT       ||--|{ SHIPMENT_EVENT : "records"
    ORDER          ||--|{ ORDER_ITEM     : "has"
```

Reading `SHIPMENT ||--|{ SHIPMENT_LINE`: each shipment contains **one or more** lines; each line belongs to **exactly one** shipment. `ORDER_ITEM ||--o{ SHIPMENT_LINE`: an order line may be shipped zero times (not yet) or many (split).

Rules for good diagrams: name entities in the singular, name relationships with verbs, show optionality on every end, keep one diagram per subject area (10–15 entities), and keep attributes for the logical level.

## 6. Worked case: Meridian Fulfilment, from requirements to PostgreSQL

### 6.1 Conceptual decisions (what the model says)

- R1: `ORDER ||--o{ SHIPMENT`.
- R2, R6: **M:N** between `ORDER_ITEM` and `SHIPMENT` resolved by the associative entity `SHIPMENT_LINE` with the attribute *quantity*.
- R3, R4: `CARRIER` and `WAREHOUSE` are entities (shared, with their own properties); *tracking number* is an attribute of the shipment that is unique **within a carrier**.
- R5: statuses with history → a dependent entity `SHIPMENT_EVENT` (a status log), plus the **current** status on the shipment for quick reading (a deliberate, documented redundancy to be kept consistent; Lesson 24 discusses history patterns).

### 6.2 Logical model (tables, keys, attributes; DBMS-neutral)

| Table | Primary key | Foreign keys | Other attributes |
|---|---|---|---|
| `carriers` | `id` | none | `name` (unique), `tracking_url_template` |
| `warehouses` | `id` | none | `code` (unique), `name`, `country` |
| `shipments` | `id` | `order_id` → orders, `carrier_id` → carriers, `warehouse_id` → warehouses | `tracking_number`, `status`, `packed_at`; unique `(carrier_id, tracking_number)` |
| `shipment_lines` | `(shipment_id, line_no)` | `(shipment_id, order_id)` → shipments, `(order_id, line_no)` → order_items | `quantity` |
| `shipment_events` | `(shipment_id, event_no)` | `shipment_id` → shipments | `status`, `at` |

Two logical decisions deserve a sentence each:

- **Surrogate keys** (`id`) for `carriers`, `warehouses`, `shipments`; **composite** keys for dependent entities (`shipment_lines`, mirroring `order_items`). Lesson 23 compares surrogate and natural keys.
- **Same-order rule:** a shipment's lines must belong to the shipment's own order. The shipment line carries `order_id` and has two composite foreign keys, one to `shipments (id, order_id)` and one to `order_items (order_id, line_no)`. Both must hold, so the line's order is forced to be the same in both places (Section 6.4 demonstrates it).

### 6.3 Physical model (PostgreSQL 16 DDL)

```sql
CREATE SCHEMA fulfil;
SET search_path = fulfil, public;

CREATE TABLE carriers (
  id                    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name                  text NOT NULL UNIQUE,
  tracking_url_template text NOT NULL
);
CREATE TABLE warehouses (
  id      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code    text NOT NULL UNIQUE,
  name    text NOT NULL,
  country text NOT NULL
);
CREATE TABLE shipments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id        bigint  NOT NULL REFERENCES public.orders (id),
  carrier_id      integer NOT NULL REFERENCES carriers (id),
  warehouse_id    integer NOT NULL REFERENCES warehouses (id),
  tracking_number text    NOT NULL,
  status          text    NOT NULL DEFAULT 'packed'
                  CHECK (status IN ('packed', 'in_transit', 'delivered', 'returned')),
  packed_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (carrier_id, tracking_number),        -- R4
  UNIQUE (id, order_id)                         -- target for the same-order foreign key
);
CREATE TABLE shipment_lines (
  shipment_id bigint  NOT NULL,
  line_no     integer NOT NULL,
  order_id    bigint  NOT NULL,
  quantity    integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (shipment_id, line_no),
  FOREIGN KEY (shipment_id, order_id) REFERENCES shipments (id, order_id),
  FOREIGN KEY (order_id, line_no)     REFERENCES public.order_items (order_id, line_no)
);
CREATE TABLE shipment_events (
  shipment_id bigint  NOT NULL REFERENCES shipments (id),
  event_no    integer NOT NULL,
  status      text    NOT NULL CHECK (status IN ('packed', 'in_transit', 'delivered', 'returned')),
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shipment_id, event_no)
);
```

The script ran without errors on 16.15. Physical choices to notice: `integer` vs `bigint` ids sized to expected volume (`shipments` is `bigint` like `orders`), `timestamptz` for instants (Lesson 07), `text` plus `CHECK` for a small closed list (a lookup table is the alternative; Lesson 23), `GENERATED ALWAYS AS IDENTITY` over `serial` (Lesson 28), explicit `NOT NULL` wherever the rule is "mandatory". **Not yet designed:** indexes on foreign-key columns (`shipments.order_id`, `shipments.carrier_id`, ...). PostgreSQL does **not** create them automatically (Lesson 15); Module 12 decides them from the query workload.

### 6.4 The model enforces its own rules (observed)

After inserting two carriers, a warehouse, a shipment for order 1 and a first line (`shipment_lines (1, 1, 1, 1)`):

| Attempt | Result on 16.15 |
|---|---|
| Same carrier, same tracking number again | `duplicate key value violates unique constraint "shipments_carrier_id_tracking_number_key"` (`Key (carrier_id, tracking_number)=(1, FS-0001) already exists`) |
| Same tracking number, **different carrier** | accepted (R4: unique **per carrier**) |
| status `'lost'` | `violates check constraint "shipments_status_check"` |
| shipment for unknown order 999999999 | `violates foreign key constraint "shipments_order_id_fkey"` |
| a line of **order 2** on shipment 1 (an order-1 shipment) | `violates foreign key constraint "shipment_lines_shipment_id_order_id_fkey"`, `Key (shipment_id, order_id)=(1, 2) is not present in table "shipments"` |
| a line for order line `(1, 9)` that does not exist | `violates foreign key constraint "shipment_lines_order_id_line_no_fkey"` |
| quantity 0 | `violates check constraint "shipment_lines_quantity_check"` |
| the same `(shipment_id, line_no)` twice | `duplicate key value violates unique constraint "shipment_lines_pkey"` |

The fifth row is the point of the logical decision: "a shipment's lines belong to the shipment's own order" is enforced **structurally**, without triggers, because `order_id` appears in both composite keys.

Also observed: a **failed** insert still consumes an identity value: after a rejected shipment, the next accepted shipments received ids 1 and 3, never 2 (identity values are not gap-free: Lesson 28).

### 6.5 What the model does **not** enforce (observed)

| Requirement | What happened |
|---|---|
| R2 minimum: "a shipment contains **one or more** lines" | a shipment with **no** lines was accepted; a `NOT EXISTS` query found it |
| R6: "total shipped must not exceed the ordered quantity" | order 1, line 2 has `quantity = 4`; inserting a shipment line with **quantity 999** was accepted: the join showed shipped 999 vs ordered 4 |

Neither rule can be written as a `CHECK` (a `CHECK` sees only its own row). Options, to be developed in later modules: triggers (a statement-level or deferred constraint trigger that totals the lines), a `SERIALIZABLE`/locking protocol in the application (Lessons 40–43), or moving the rule into a controlled stored procedure (Lesson 29). Whatever you choose, **write the rule down** in the model documentation as "enforced by X" or "not enforced". Silence implies the database guarantees it.

## 7. Reverse-engineering Meridian and testing cardinality against data

Modelling is not only forward. Given an existing database you read the catalog (`\d`) to draw the diagram, then use **data profiling** to check the rules you assume. The diagram below was drawn from the Meridian v2.1 catalog:

```mermaid
erDiagram
    CUSTOMER   ||--o{ ORDER       : "places"
    ORDER      ||--o{ ORDER_ITEM  : "has"
    PRODUCT    ||--o{ ORDER_ITEM  : "appears in"
    DEPARTMENT |o--o{ EMPLOYEE    : "employs"
    EMPLOYEE   |o--o{ EMPLOYEE    : "manages"
    EMPLOYEE   ||--o{ ASSIGNMENT  : "works through"
    PROJECT    ||--o{ ASSIGNMENT  : "staffed by"
```

What the **catalog** tells you (declared rules): `orders.customer_id` is `NOT NULL` with a foreign key, so every order has exactly one customer; `employees.department_id` and `manager_id` are nullable, so the parent side is optional (`|o`); `assignments` has the composite key `(employee_id, project_id)` and an attribute `role`, an associative entity for the M:N between employees and projects.

What the **data** tells you (observed on this lab; counts you can reproduce):

| Question | Result | What you may conclude |
|---|---|---|
| Orders **without** any `order_items` | 198,000 of 200,000 | the relationship is **optional in practice** here (lines were loaded only for orders 1–2000); the catalog does not forbid it |
| Lines per order, when present | min 1, max 3 | consistent with 1..N, but the max of 3 is **not a rule** |
| Customers without orders | 0 | consistent with "every customer ordered", **not** proof |
| Orders per customer | exactly 20 each | an artefact of the generator |
| Products never ordered | 0 | coincidence of the generator |
| Employees without manager / without department | 3 / 1 | optional sides are real |
| Departments without employees | 2 | optional on that side |
| Employees without any assignment | 2 | optional on that side |
| Same product twice in one order | 0 | **not enforced**: the key is `(order_id, line_no)`, not `(order_id, product_id)`; if "one line per product" is a rule, a `UNIQUE (order_id, product_id)` would state it |

Two lessons:

1. **Data can refute a hypothesis, never prove a rule.** "Every customer has an order" holds today; only a requirement plus a constraint makes it a rule. When you find a pattern, take it back to the business as a question, not as a constraint.
2. **Redundancy shows up in profiling.** Compare `orders.total` with the sum of its lines: for all 2,000 orders that have lines, the two **differ** (0 equal, 2,000 different). `orders.total` is a stored aggregate that the model does not keep consistent (a deliberate lab trap that Lesson 64 reconciles). `order_items.unit_price` equals `products.price` for all 4,001 lines today, but it is **correctly** a stored copy: a price on a line must remember what the customer was charged when prices change (a *snapshot attribute*), unlike `orders.total`, which is derivable.

## 8. Stored vs derived data

| Pattern | Keep it when | Risk |
|---|---|---|
| **Snapshot** of a value at an event time (`unit_price` on a line, a tax rate, an address on an invoice) | the business needs the value **as it was** | none if the meaning is "as of then" |
| **Derived aggregate** (`orders.total`, a running balance) | it is read far more often than written and cost matters | goes stale or inconsistent (as in the lab); needs one writer path, a trigger, or periodic reconciliation (Lesson 64) |
| **Derived from the row itself** (age from birth date) | never store | recomputing is cheap; stored values rot |

Rule of thumb: store a derived value only with a named owner of the update and a check query that proves it consistent.

## 9. Common design problems (spot them in reviews)

| Problem | Why it hurts | Better |
|---|---|---|
| Comma-separated list in a column (`tags = 'a,b,c'`) | cannot index, constrain or join; violates atomic values (Lesson 25) | child table or array with a clear query strategy |
| One generic "entity-attribute-value" table for everything | no types, no constraints, hard queries | model the real entities; keep EAV (or `jsonb`) for truly open-ended attributes |
| A foreign key column that points at "any table" (type + id) | cannot be a real foreign key | one FK column per target, or a supertype table |
| Status as free text | typos, no list | `CHECK`/lookup table/enum with an owner |
| Same fact stored in two places | updates diverge | one place, or an owned derivation |
| Meaningless names (`data`, `type2`, `flag`) | unreadable queries | domain words from the glossary |
| NULL meaning three different things | three-valued logic surprises (Lesson 03) | separate columns, or make absence an explicit state |
| No natural uniqueness declared | duplicates creep in | `UNIQUE` on what the business calls unique (R4) |

## 10. Naming and conventions (a consistent choice beats a clever one)

Meridian uses: plural `snake_case` table names (`order_items`), singular column names, `id` for surrogate keys, `<entity>_id` for foreign keys, `*_at` for instants (`placed_at`), unquoted lower-case identifiers (so no quoting is ever needed: Lesson 04). Constraint names generated by PostgreSQL (`shipments_status_check`) are readable; name constraints explicitly (`CONSTRAINT shipments_status_chk CHECK (...)`) when error messages are shown to users or when migrations must refer to them (Lesson 24). Avoid reserved words as names (`order` is a keyword, which is why the table is `orders`).

## 11. Hands-on

**11.1 Requirements:** rewrite R1–R6 as "Each X has at least/at most N Y" statements; list the questions they leave open and who would answer them.

**11.2 Diagram:** paste the conceptual Mermaid diagram into a Mermaid viewer; change `SHIPMENT ||--|{ SHIPMENT_LINE` to `||--o{` and write which rule changed.

**11.3 Physical:** run the Section 6.3 script (in a scratch schema); then run each row of the 6.4 table and compare the error messages.

**11.4 Limits:** reproduce the two non-enforced rules of 6.5 and write a query that **detects** each violation after the fact.

**11.5 Reverse engineering:** `\d` every Meridian table; draw the diagram; compare with Section 7.

**11.6 Profiling:** reproduce the Section 7 counts with `NOT EXISTS` queries and `GROUP BY` min/max.

**11.7 Derived data:** reproduce the `orders.total` vs sum of lines comparison; write the reconciliation query that lists the first 5 differing orders with both values.

**11.8 Snapshot:** change one product's price in a transaction (roll it back) and show that existing `order_items.unit_price` does not change.

## 12. Incorrect examples

```sql
-- 1. Storing a list in a column
CREATE TABLE shipments (id bigint, line_nos text);         -- '1,2,5': cannot join, index or constrain

-- 2. M:N without an associative table
ALTER TABLE shipments ADD COLUMN order_item_id int;        -- a shipment would ship exactly one line

-- 3. Unique tracking number globally when it is unique per carrier
tracking_number text NOT NULL UNIQUE                        -- rejects valid data from different carriers

-- 4. Mandatory relationship left nullable
order_id bigint REFERENCES public.orders (id)              -- NULL allowed: a shipment without an order

-- 5. Optional relationship forced NOT NULL
employees.department_id NOT NULL                            -- the consultant with no department cannot be stored

-- 6. Same-order rule missing: foreign keys only to shipments(id) and order_items
FOREIGN KEY (shipment_id) REFERENCES shipments (id)         -- a line of order 2 could be put on an order-1 shipment

-- 7. Derived value stored without an owner
orders.total                                                -- differs from the lines for all 2,000 orders in the lab

-- 8. Status text with no constraint
status text NOT NULL                                        -- 'delivered', 'Delivered', 'deliverd' ...

-- 9. Using data patterns as rules
ALTER TABLE orders ADD CHECK (...)  -- "20 orders per customer": an artefact of the generator
```

## 13. Common misconceptions

- "ER modelling is drawing boxes." It is agreeing on **rules**; the boxes record the agreement.
- "The database will enforce what the diagram says." Only what you declare. Minimum child counts and cross-row sums need extra machinery.
- "Foreign keys are indexed automatically." Only the referenced primary/unique key has an index; the referencing column does not (Lesson 15).
- "One-to-many and many-to-many are different kinds of table." M:N is always two 1:N relationships plus an associative table.
- "Conceptual, logical and physical are three diagrams to produce every time." They are three **kinds of decisions**, often drawn together on small systems.
- "If the data satisfies a pattern, it is a rule." Data refutes, never proves.
- "Surrogate ids make natural uniqueness unnecessary." You still declare what is unique in the business (carrier + tracking number).
- "Denormalising from the start is faster." It trades update safety for read speed; decide with evidence (Lesson 26).

## 14. Performance and security implications

1. **Design determines the cheapest plans.** Composite keys that mirror access paths (`(order_id, line_no)`) give single index lookups; missing FK indexes make joins and deletes on the parent expensive (Lessons 15, 31).
2. **Width and types matter:** `bigint` vs `integer` and `text` vs fixed lengths affect index and table size (Lesson 06); choose from expected volume, not habit.
3. **Constraints are cheap protection:** declared rules prevent whole classes of bad data and give the planner information (e.g. uniqueness).
4. **Redundant data costs writes and risks inconsistency:** every stored aggregate is a maintenance obligation.
5. **Security by design:** put sensitive attributes in separate tables or columns with different privileges (Lessons 48–49), design ownership (`customer_id`, tenant id) into keys early (Lesson 24), and never use meaningful secrets as keys.
6. **Auditability:** decide which entities need history before the first row is stored (Lesson 24).

## 15. Connections

- Lesson 01 (relational model, keys) · Lesson 03 (NULL and optionality) · Lesson 04 (DDL, constraints) · Lessons 13–14 (join cardinality; optional sides need outer joins) · Lesson 15 (FK indexes) · Lesson 28 (identity gaps).
- Lesson 23 (keys, constraints, referential actions, junction tables in depth) · Lesson 24 (audit, soft deletes, temporal data, multi-tenancy, schema evolution) · Lessons 25–26 (normal forms, denormalisation) · Lessons 30–33 (indexing) · Lessons 40–43 (enforcing cross-row rules under concurrency) · Lesson 64 (reconciling derived data).

## 16. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. For each pair, state the cardinality and optionality in words, from the catalog: `customers`/`orders`, `orders`/`order_items`, `departments`/`employees`.
- B2. Identify one strong entity, one weak entity and one associative entity in Meridian.
- B3. Rewrite "A customer can place many orders" as two sentences (both directions).

**Predict the output**
- P1. With the Section 6.3 schema, what happens on `INSERT INTO shipments (order_id, carrier_id, warehouse_id, tracking_number) VALUES (1, 2, 1, 'FS-0001');` after a carrier-1 shipment with that number exists?
- P2. Same schema: `INSERT INTO shipment_lines (shipment_id, line_no, order_id, quantity) VALUES (1, 1, 2, 5);` where shipment 1 belongs to order 1. Which constraint fails?
- P3. What does `SELECT count(*) FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)` return on Meridian v2.1, and what does it say about the diagram?

**Query correction**
- Q1. A teammate adds `UNIQUE (tracking_number)` to `shipments` "to be safe". Explain the failure it will cause and fix it.
- Q2. `shipment_lines` is defined with only `FOREIGN KEY (shipment_id) REFERENCES shipments (id)` and `FOREIGN KEY (order_id, line_no) REFERENCES order_items (...)`. Describe the bad data it admits and fix it.
- Q3. `employees.manager_id integer NOT NULL REFERENCES employees(id)` is proposed. Why can the first employee never be inserted?

**Intermediate (lab)**
- I1. Profile Meridian: write the queries for every row of the Section 7 table and keep the output.
- I2. List the five orders with the largest absolute difference between `orders.total` and the sum of their lines.
- I3. Write detection queries for the two non-enforced rules of Section 6.5 (shipments without lines; shipped quantity above ordered quantity per order line, summed across shipments).
- I4. Add `UNIQUE (order_id, product_id)` to a **copy** of `order_items` and say whether it succeeds on the data; then explain why that does not make it a business rule.

**Schema/design**
- S1. Design **Meridian Returns** from these requirements: a customer may return items from an order; a return request has a status; each return line refers to one order line of the same order, with quantity, a reason from a controlled list and a refund amount; the refund total of a request must not be stored as a free-standing number unless someone owns its update. Produce the conceptual diagram (Mermaid), the logical table list and the physical DDL; test it with at least three violating inserts.
- S2. Design a **SaaS subscription** model: organisations, users, plans, subscriptions with start/end, invoices. Write the cardinality sentences first, then the diagram; list three rules you cannot enforce declaratively.

**Performance diagnosis**
- D1. `DELETE FROM orders WHERE id = 5` is slow although the order has no shipments. The `shipments` table has 50 million rows and no index on `order_id`. Explain what the foreign key forces PostgreSQL to check, and what you would verify (`EXPLAIN` of the check, an index on the referencing column).

**Advanced**
- A1. Explain why the same-order rule needs `UNIQUE (id, order_id)` on `shipments`; show what the foreign key `(shipment_id, order_id) REFERENCES shipments (id, order_id)` requires from its target.
- A2. Give two designs that make R6 (shipped ≤ ordered) structurally easier to enforce (for example, store an immutable order-line quantity and a per-line "remaining" ledger written by one function) and the trade-offs of each.

**Expert**
- E1. A requirement says "an order's shipping address may change until the order is packed; after that it must stay as it was". Model it, say which attributes are snapshots, which are references, and how the model preserves history.

**Debugging challenge.** Find at least five modelling problems:

```sql
CREATE TABLE shipment (
  id            int PRIMARY KEY,
  order_id      int,
  carrier       text,
  tracking      text UNIQUE,
  items         text,              -- '12:2,15:1'
  status        text,
  customer_name text,
  total_value   numeric
);
```

## 17. Interview preparation

**Q1. "Walk me through designing a database for X."** Requirements and glossary → entities, attributes, relationships with cardinality/optionality → conceptual diagram reviewed with the business → logical tables, keys, normal form → physical types, constraints, indexes → tests and documentation of unenforced rules. *Evaluates:* process.

**Q2. "Conceptual vs logical vs physical?"** What exists and the rules; how it is organised as tables and keys; how this DBMS stores and enforces it. *Evaluates:* levels of abstraction.

**Q3. "How do you model many-to-many?"** An associative table with foreign keys to both sides and a key combining them (or a surrogate with a unique pair); attributes of the relationship live there. *Evaluates:* fundamentals.

**Q4. "Cardinality vs optionality?"** Maximum vs minimum count of related instances; mandatory parent = `NOT NULL` FK; optional = nullable. *Evaluates:* precision.

**Q5. "What rules can't a foreign key or CHECK express?"** Minimum children, cross-row sums, rules over several tables; use triggers, controlled write paths, or structural designs. *Evaluates:* honesty about limits.

**Q6. "Should you store `orders.total`?"** Only with a clear owner and reconciliation; line `unit_price` as a snapshot is different from a derivable total. *Evaluates:* denormalisation judgment.

**Q7. "How do you validate a model?"** Read the cardinality sentences back to the business, profile real data to find contradictions, load realistic volumes, attempt violating inserts. *Evaluates:* verification habit.

**Q8. "Why index foreign key columns?"** PostgreSQL doesn't, and joins, parent deletes and updates scan the child without one. *Evaluates:* PostgreSQL specifics.

## 18. Practical challenge

Design **Meridian Returns** (Exercise S1) end to end, using the Meridian v2.1 tables:

**Requirements.** (R1) A customer may open a return request for one order; an order may have several requests. (R2) A request has a status: `open`, `approved`, `rejected`, `refunded`. (R3) A request contains one or more lines; each line refers to one line of the **same** order and records quantity (positive), a reason from a controlled list, and an optional refund amount (not negative). (R4) The refund total of a request is needed in reports but must not be stored separately.

Deliver: (a) the conceptual Mermaid diagram; (b) the logical table list; (c) the PostgreSQL DDL in a scratch schema; (d) three violating inserts with the observed errors; (e) a query for the refund total per request; (f) a list of two requirements the model does not enforce.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**(a) Conceptual:**
```mermaid
erDiagram
    ORDER          ||--o{ RETURN_REQUEST : "is the subject of"
    RETURN_REQUEST ||--|{ RETURN_LINE    : "contains"
    ORDER_ITEM     ||--o{ RETURN_LINE    : "is returned as"
    RETURN_REASON  ||--o{ RETURN_LINE    : "explains"
```

**(b) Logical:** `return_reasons (code PK, description)`; `return_requests (id PK, order_id FK → orders, status, opened_at; unique (id, order_id))`; `return_lines (return_id, line_no PK; order_id; quantity; reason_code FK → return_reasons; refund_amount NULL; FK (return_id, order_id) → return_requests; FK (order_id, line_no) → order_items)`. The refund total is **derived** (R4) and therefore has no column.

**(c) Physical (ran on 16.15):**
```sql
CREATE SCHEMA rma; SET search_path = rma, public;
CREATE TABLE return_reasons (code text PRIMARY KEY, description text NOT NULL);
CREATE TABLE return_requests (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id  bigint NOT NULL REFERENCES public.orders (id),
  status    text   NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','rejected','refunded')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, order_id));
CREATE TABLE return_lines (
  return_id     bigint  NOT NULL,
  line_no       integer NOT NULL,
  order_id      bigint  NOT NULL,
  quantity      integer NOT NULL CHECK (quantity > 0),
  reason_code   text    NOT NULL REFERENCES return_reasons (code),
  refund_amount numeric(10,2) CHECK (refund_amount >= 0),
  PRIMARY KEY (return_id, line_no),
  FOREIGN KEY (return_id, order_id) REFERENCES return_requests (id, order_id),
  FOREIGN KEY (order_id, line_no)   REFERENCES public.order_items (order_id, line_no));
```

**(d) Violations (observed):** reason `'CHANGED_MIND'` (not in the list) → `violates foreign key constraint "return_lines_reason_code_fkey"`; a line of order 2 on a request for order 1 → `violates foreign key constraint "return_lines_return_id_order_id_fkey"` (`Key (return_id, order_id)=(1, 2) is not present in table "return_requests"`); refund `-5` → `violates check constraint "return_lines_refund_amount_check"`.

**(e) Refund total:**
```sql
SELECT r.id, sum(l.refund_amount) AS refund_total
FROM return_requests r JOIN return_lines l ON l.return_id = r.id
GROUP BY r.id;
```
Observed: `NULL` while the single line's refund amount is NULL, and `19.99` after setting it. Use `coalesce(sum(...), 0)` if reports should show 0 for "not yet refunded", and decide whether NULL ("not decided") and 0 ("decided: nothing") are different states.

**(f) Not enforced:** at least one line per request (a request without lines is accepted), and returned quantity not exceeding the quantity ordered/shipped (a cross-row rule, like R6).

</details>

## 19. Key takeaways

- Design moves from **requirements** to **conceptual** (what exists, rules), **logical** (tables, keys, attributes) and **physical** (PostgreSQL types, constraints, indexes). Each level makes different decisions.
- Turn requirements into testable **"each X has at least/at most N Y"** sentences; these are your cardinality and optionality statements.
- Entities have identity and properties; **M:N** relationships become **associative entities** (`shipment_lines`, `assignments`); dependent entities are identified through their owner (`order_items`).
- PostgreSQL enforces **mandatory/optional parents, uniqueness, value lists and row-level rules**; it does **not** declaratively enforce **minimum children** or **cross-row sums** (observed: a shipment with no lines, and 999 shipped against 4 ordered, were accepted). Design rules structurally where you can (composite foreign keys for the same-order rule) and document what is not enforced.
- **Data profiling refutes, never proves**, a rule; catalog constraints are the declared truth.
- Store **snapshots** (`unit_price`) on purpose; store **derived aggregates** (`orders.total`) only with an owner and reconciliation (the lab's totals differ for all 2,000 orders with lines).
- Foreign key columns are **not indexed automatically**; failed inserts **consume identity values**.

## 20. References

- PostgreSQL documentation, Constraints (check, not-null, unique, primary and foreign keys): <https://www.postgresql.org/docs/current/ddl-constraints.html>
- `CREATE TABLE` (identity columns, constraints, foreign key options): <https://www.postgresql.org/docs/current/sql-createtable.html>
- Data types: <https://www.postgresql.org/docs/current/datatype.html>
- Schemas (`CREATE SCHEMA`, `search_path`): <https://www.postgresql.org/docs/current/ddl-schemas.html>
- Mermaid, Entity Relationship Diagrams (syntax and cardinality notation): <https://mermaid.js.org/syntax/entityRelationshipDiagram.html>
- `psql` meta-commands (`\d`): <https://www.postgresql.org/docs/current/app-psql.html>
