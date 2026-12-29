---
layout: default
title: "Lesson 25 — Functional Dependencies, Attribute Closure, 1NF–BCNF"
---

# Lesson 25 — Functional Dependencies, Attribute Closure and Normal Forms 1NF–BCNF

**Module 10 — Normalization and Denormalization** · Lesson 1 of 2
**Prerequisites:** [Lesson 02](02_relational_algebra_set_theory.md) (relations, projection, join), [Lesson 13](13_join_fundamentals.md), [Lesson 18](18_recursive_ctes_lateral.md) (recursive CTEs), [Lessons 22](22_requirements_er_modeling.md)–[23](23_constraints_keys_referential_actions.md) (design, keys). Meridian v2.1 loaded.
**Next:** Lesson 26 — 4NF, 5NF, Lossless Decomposition, Denormalization Trade-offs (see [roadmap](00_roadmap.md)).

**Scope:** why redundancy causes **anomalies**, **functional dependencies** (FDs), **attribute closure** and **candidate keys** (computed in SQL), the normal forms **1NF, 2NF, 3NF and BCNF**, **lossless** vs **lossy** decomposition, and the **3NF-vs-BCNF** trade-off. Multivalued and join dependencies (4NF, 5NF) and denormalization are Lesson 26.

Labels: **[Standard]** (relational theory and SQL), **[PG]**, **[PG n+]**. The normal forms are theory, not PostgreSQL features: PostgreSQL does not check them, it only enforces the keys and constraints you declare.

**About the outputs:** every result below was **produced by running the lab on PostgreSQL 16.15** (Meridian v2.1: 4,001 order lines, 2,000 orders with lines, 60 products) in a throwaway schema dropped afterwards. The theory statements (definitions, axioms) are standard; I did not run proofs. No performance claims are made.

---

## 0. Retrieval warm-up

1. Which Meridian columns identify an `order_items` row? (Lesson 13)
2. `orders.total` vs the sum of its lines: what did Lesson 22 find, and why is that a design smell?
3. What is a lossless join? Which property of the common column makes a join of two projections reproduce the original rows? (Think before reading Section 5.)
4. Predict: if `customer_id → country` holds, how many different countries can one customer have in a flat table that repeats customers per line?

## 1. Why normalize: anomalies

Take a **flat** relation that stores everything about each order line: order, customer, product, quantity. I built it from Meridian (`flat`, 4,001 rows: line + order + customer + product columns, primary key `(order_id, line_no)`) and observed the three classic anomalies:

| Anomaly | What I did | Observed |
|---|---|---|
| **Update** | changed `country` on **one** line of order 1 | customer 7920 now has `2` different countries (`XX` on line 1, `CO` on line 2). Nothing in the schema prevents it. |
| **Insert** | add customer 99999 who has no order yet | `ERROR: null value in column "order_id" ... violates not-null constraint` (the key requires an order line) |
| **Delete** | delete order 5 (its only lines) | **0** rows left for that customer: the customer's name, email and country vanished with the order |

All three come from **one fact stored in several places** (or tied to a key it does not depend on). Normalization is the discipline of storing each fact once, driven by **functional dependencies**.

## 2. Functional dependencies

### 2.1 Definition **[Standard]**

For attribute sets X and Y of a relation R, **X → Y** ("X determines Y") holds when any two rows that agree on X also agree on Y. It is a statement about **all possible data** (a business rule), not about the rows currently stored.

- **Trivial:** Y ⊆ X (`{a,b} → a`).
- **Superkey:** X → all attributes. **Candidate key:** a minimal superkey.
- **Prime attribute:** belongs to some candidate key. **Non-prime:** otherwise.

### 2.2 Inference: Armstrong's axioms **[Standard]**

| Rule | Statement |
|---|---|
| Reflexivity | Y ⊆ X ⇒ X → Y |
| Augmentation | X → Y ⇒ XZ → YZ |
| Transitivity | X → Y and Y → Z ⇒ X → Z |

Derived: union (X → Y, X → Z ⇒ X → YZ), decomposition (X → YZ ⇒ X → Y and X → Z), pseudotransitivity.

### 2.3 Where FDs come from, and testing them against data

FDs come from the **business** (Lesson 22 requirements): "an order has one customer" is `order_id → customer_id`. Data can **refute** an FD but never prove it. A group of rows with the same X and different Y is a counterexample. I wrote a helper that counts determinant groups with more than one distinct dependent value:

```sql
SELECT count(*) FROM (
  SELECT 1 FROM flat GROUP BY <X> HAVING count(DISTINCT <Y>) > 1) s;   -- 0 = no counterexample in this data
```

Observed on Meridian's flat relation (violating groups; 0 means no counterexample):

| Candidate FD | Violating groups | Reading |
|---|---|---|
| `order_id → customer_id` | 0 | a real rule (an order has one customer) |
| `order_id → total`, `order_id → status` | 0 | real: order-level facts |
| `customer_id → country`, `→ cust_name` | 0 | real: customer facts |
| `email → customer_id` | 0 | real: email is a candidate key of customers (`UNIQUE`) |
| `product_id → category`, `product_id → price` | 0 | real: product facts |
| `sku → product_id` | 0 | real: `sku` is unique |
| `(order_id, line_no) → product_id` | 0 | real: the key |
| `category → price` | **4** | refuted: a category does not determine a price |
| `country → customer_id` | **5** | refuted |
| `order_id → product_id` | **1,334** | refuted: an order has several products |
| `customer_id → order_id` | 0 | **a coincidence of the lab**: each customer here has exactly one order with lines (orders 1–2000 belong to distinct customers) |
| `product_id → unit_price` | 0 | holds **today** because the generator copied prices; `unit_price` is a **snapshot** (Lesson 22) and must not be treated as an FD |

The last two rows are the lesson: **zero violations is not an FD**. Normalise from business rules, and use data only to find rules to ask about.

## 3. Attribute closure and candidate keys

The **closure** X⁺ of X under a set of FDs F is every attribute determined by X. Algorithm **[Standard]**: start with X⁺ = X; repeat: for each FD L → R with L ⊆ X⁺, add R; until nothing changes. X is a superkey iff X⁺ = all attributes.

PostgreSQL can compute it with a recursive CTE (Lesson 18): the state is the current attribute set, and each step adds the right-hand sides of FDs whose left side is already contained:

```sql
CREATE TABLE fd (lhs text[], rhs text[]);

CREATE FUNCTION closure(attrs text[]) RETURNS text[] LANGUAGE sql STABLE AS $$
 WITH RECURSIVE c(s) AS (
   SELECT (SELECT array_agg(DISTINCT a ORDER BY a) FROM unnest(attrs) a)
   UNION ALL
   SELECT n.s
   FROM c, LATERAL (SELECT array_agg(DISTINCT x ORDER BY x) AS s
                    FROM (SELECT unnest(c.s) AS x
                          UNION
                          SELECT unnest(f.rhs) FROM fd f WHERE f.lhs <@ c.s) u) n
   WHERE n.s <> c.s)                    -- stop when nothing was added
 SELECT s FROM c ORDER BY cardinality(s) DESC LIMIT 1 $$;
```

Test on the textbook relation R(A,B,C,D,E) with `A → B`, `BC → D`, `D → E`:

```sql
INSERT INTO fd VALUES ('{A}','{B}'), ('{B,C}','{D}'), ('{D}','{E}');
SELECT closure('{A}'), closure('{A,C}'), closure('{B,C}');
-- {A,B} | {A,B,C,D,E} | {B,C,D,E}
```

So `{A,C}` is a superkey; `{A}` and `{B,C}` are not. Candidate keys by brute force over all subsets (31 for five attributes; `m >> (i-1) & 1` selects members of subset `m`): **only `{A,C}`**.

```sql
WITH attrs AS (SELECT ARRAY['A','B','C','D','E'] AS u),
subsets AS (SELECT (SELECT array_agg(a ORDER BY a) FROM unnest(u) WITH ORDINALITY t(a,i)
                    WHERE (m >> (i-1)::int) & 1 = 1) AS s
            FROM attrs, generate_series(1,31) m),
supers  AS (SELECT s FROM subsets, attrs WHERE closure(s) @> u)
SELECT s AS candidate_key FROM supers x
WHERE NOT EXISTS (SELECT 1 FROM supers y WHERE y.s <> x.s AND y.s <@ x.s);
```

This brute force is exponential in the number of attributes: fine for teaching and small relations, not for 30 attributes. (Smarter algorithms exist; I do not cover them.)

## 4. The normal forms

Each form removes a class of redundancy. Their definitions are cumulative: BCNF ⊂ 3NF ⊂ 2NF ⊂ 1NF.

### 4.1 First normal form (1NF)

Every attribute holds **one atomic value** per row and the relation has a key (no repeating groups, no lists in cells). Stricter or looser readings exist; what matters in practice is that values are used **as single values**.

PostgreSQL nuance **[PG]**: arrays, `jsonb` and ranges are legitimate column types (Lesson 08). A column is "non-atomic" when the **application meaning** is a collection you query or constrain by element. Observed with a comma-list column:

```sql
INSERT INTO tg VALUES (1,'a,b,c'), (2,'ab');
SELECT id FROM tg WHERE tags LIKE '%a%';                                   -- ids 1 AND 2  (wrong: 'ab' is not the tag 'a')
SELECT id FROM tg WHERE 'a' = ANY(string_to_array(tags, ','));             -- id 1 only (correct, but unindexable and unconstrained)
```

Use a child table (with a foreign key and a uniqueness rule) when elements need constraints, joins or independent lifetimes; use an array only for small, element-wise read-mostly sets (Lesson 08).

### 4.2 Second normal form (2NF)

1NF and **no partial dependency**: no non-prime attribute depends on **part of** a composite candidate key. Only relevant when a candidate key is composite.

In the flat relation (key `(order_id, line_no)`), `order_id → customer_id, status, total, placed_at`: order facts depend on part of the key → **2NF violation**. A small observed instance:

```sql
CREATE TABLE ol_bad (order_id int, product_id int, qty int, product_name text, PRIMARY KEY (order_id, product_id));
INSERT INTO ol_bad VALUES (1,1,2,'Widget'), (2,1,1,'Widgit');
SELECT product_id, count(DISTINCT product_name) FROM ol_bad GROUP BY 1;     -- product 1 has 2 names
```

`product_id → product_name` depends on part of the key `(order_id, product_id)`; the schema cannot stop two spellings. Fix: move `product_name` to `products`.

### 4.3 Third normal form (3NF)

2NF and **no transitive dependency** of a non-prime attribute on the key. Equivalent formulation **[Standard]**: for every non-trivial FD X → A, **X is a superkey or A is prime**.

In the flat relation: `customer_id → cust_name, email, country` and `product_id → sku, prod_name, category, price` are determinants that are **not** keys of the flat relation: **3NF violations**.

### 4.4 Boyce–Codd normal form (BCNF)

For every non-trivial FD X → Y, **X is a superkey**. BCNF drops the "or A is prime" escape of 3NF. It is the stricter form, and it can cost you an FD (Section 6).

### 4.5 Summary

| Form | Forbids | Question to ask |
|---|---|---|
| 1NF | lists/repeating groups in a cell | is each value used as one value? |
| 2NF | non-key attribute depends on part of a composite key | does every fact depend on the **whole** key? |
| 3NF | non-key attribute depends on another non-key attribute | ...and on **nothing but** the key? |
| BCNF | any determinant that is not a superkey | does **every** determinant identify the row? |

The mnemonic "the key, the whole key, and nothing but the key" covers 1NF–3NF (BCNF adds "so help me Codd").

## 5. Decomposition: lossless or lossy

Normalizing means **projecting** a relation into smaller ones. A decomposition is **lossless** when joining the pieces gives back **exactly** the original rows.

**Rule for a binary split [Standard]:** R(X, Y, Z) with an FD X → Y splits losslessly into R1(X, Y) and R2(X, Z). In general: the common attributes of the two parts must be a superkey of at least one part.

### 5.1 A lossless decomposition (observed)

Splitting the flat relation along its FDs:

| New table | Contents | Rows |
|---|---|---|
| `d_cust` | `customer_id, cust_name, email, country` (key `customer_id`) | 2,000 |
| `d_ord` | `order_id, customer_id, status, total, placed_at` (key `order_id`) | 2,000 |
| `d_prod` | `product_id, sku, prod_name, category, price` (key `product_id`) | 60 |
| `d_line` | `order_id, line_no, product_id, quantity, unit_price` (key `(order_id, line_no)`) | 4,001 |

Joining the four back and comparing with `flat` using `EXCEPT` in **both** directions returned **0 rows each way**: the decomposition is lossless on this data (and, by the rule above, in general, because every join column is a key of one side). This is Meridian's own schema: the design that Lesson 22 reverse-engineered **is** the normalized form of the flat relation.

### 5.2 A lossy decomposition (observed)

Project the flat relation on `(order_id, category)` and on `(customer_id, category)`, joined on `category`, which is **not** a key of either part:

| | Rows |
|---|---|
| Distinct `(order_id, customer_id, category)` in the original | **4,001** |
| Result of joining the two projections on `category` | **4,002,003** |

The join produces about a thousand times as many rows as the original: **spurious tuples**. Information (which customer's order contained which category) was lost by the decomposition, even though no row was deleted. Hence the rule: **never decompose on a column that is not a key of one side**.

Aside: my first attempt used `(order_id, customer_id)` and `(customer_id, product_id)` joined on `customer_id`. It reproduced exactly 4,001 rows, not a loss, but only because in this lab each customer has one order (`customer_id → order_id` coincidence from Section 2.3). The decomposition is still **unsafe by design**; the data hid it.

### 5.3 Dependency preservation

A decomposition **preserves dependencies** when every original FD can be enforced by a key or constraint **inside one table** (no cross-table check). Lossless-join is mandatory; dependency preservation is desirable and not always achievable together with BCNF.

## 6. 3NF vs BCNF: the enrolment example (observed)

Rules: a student takes a course with **one** teacher; each teacher teaches **one** course.

- `(student, course) → teacher`
- `teacher → course`

Candidate keys: `(student, course)` and `(student, teacher)`. Because `course` is prime, `teacher → course` is allowed by **3NF**, but its determinant `teacher` is not a superkey, so the relation is **not BCNF**.

**Single table (3NF):** `enr (student, course, teacher, PRIMARY KEY (student, course))`

```sql
INSERT INTO enr VALUES ('S1','DB','T1'), ('S2','DB','T1'), ('S1','OS','T2');
INSERT INTO enr VALUES ('S3','OS','T1');     -- accepted
-- teacher T1 now teaches 2 courses (DB, OS): teacher -> course is violated and nothing complained
```

**BCNF decomposition:** `t_course (teacher PRIMARY KEY, course)` and `s_teacher (student, teacher REFERENCES t_course, PRIMARY KEY (student, teacher))`.

```sql
INSERT INTO t_course VALUES ('T1','DB'), ('T2','OS'), ('T3','DB');
INSERT INTO t_course VALUES ('T1','OS');      -- ERROR: duplicate key ... t_course_pkey  Key (teacher)=(T1) already exists.
INSERT INTO s_teacher VALUES ('S1','T1'), ('S1','T3');      -- accepted
-- S1 now has two DB teachers: (student, course) -> teacher is violated, and no key forbids it
```

Observed final check (the query you must now run **by hand** to detect it): student S1 / course DB has **2 teachers**.

| | Single table (3NF) | Decomposed (BCNF) |
|---|---|---|
| `teacher → course` | **not enforced** (T1 teaches 2 courses) | enforced by `PRIMARY KEY (teacher)` |
| `(student, course) → teacher` | enforced by the primary key | **not enforceable** by a key (needs a trigger/assertion; PostgreSQL has no `CREATE ASSERTION`) |
| Redundancy | course repeated per student row | none |

There is no free lunch: in this case BCNF removes the redundancy but loses an enforceable dependency. 3NF is always achievable with lossless join **and** dependency preservation (the textbook **3NF synthesis** algorithm); BCNF is always achievable losslessly but not always with dependency preservation. Many practitioners stop at 3NF; the relevant question is which dependency you can afford to enforce procedurally.

## 7. Normalizing a design: a procedure

1. Write the FDs from the **requirements** (Lesson 22): who determines what.
2. Compute the **candidate keys** (closure, Section 3).
3. For each FD X → Y, test whether X is a superkey and whether Y is prime: classify the violations (2NF, 3NF, BCNF).
4. **Decompose** along violating FDs (keep X with Y; leave X in the remainder as the foreign key), checking the join column is a key of one side.
5. **Check dependency preservation**; if an FD is lost, decide between a trigger, a composite key tweak, or accepting 3NF.
6. Declare **keys and foreign keys** (Lesson 23): normalization on paper is worthless if the constraints are missing.
7. Reconcile with the **conceptual model**: normalization of a good ER model usually changes little.

Note on **derived data**: `orders.total` is **determined by order_id** (an FD, observed, 0 violations), so it is *not* a normal-form violation, yet it is redundant with the lines (observed in Lesson 22: 0 of 2,000 totals equal the line sum). Normal forms analyse FDs **between stored attributes**; derived values that disagree with their sources are a separate problem (Lesson 64).

## 8. Hands-on

**8.1** Build the flat relation from Meridian (4-way join) and reproduce the three anomalies.
**8.2** Write the FD tester (dynamic SQL or four copy-pasted queries) and reproduce the Section 2.3 table.
**8.3** Create the `fd` table and `closure()` function; reproduce `{A}⁺`, `{A,C}⁺`, `{B,C}⁺`.
**8.4** Compute the candidate keys of R(A,B,C,D,E) with FDs `A→B, BC→D, D→E` and then with the extra FD `E→A`.
**8.5** Decompose `flat` into the four tables; verify losslessness with `EXCEPT` both ways.
**8.6** Reproduce the lossy join (`category` as join column) and explain the row explosion.
**8.7** Build the enrolment example in both forms and write the query that detects `(student, course) → teacher` violations in the BCNF version.
**8.8** Reproduce the `LIKE '%a%'` vs `ANY(string_to_array(...))` comparison, then rewrite with a child table.

## 9. Incorrect examples

```sql
-- 1. Normalizing from data patterns
-- "customer_id determines order_id because the query returned 0 violations"   -- a lab coincidence

-- 2. Decomposition on a non-key column
-- R(order_id, customer_id, category) -> (order_id, category) + (customer_id, category)   -- 4,001 -> 4,002,003 rows

-- 3. Partial dependency kept for convenience
PRIMARY KEY (order_id, product_id), product_name text     -- two spellings of one product

-- 4. Transitive dependency kept
employees (id, department_id, department_name)            -- department_name repeated; update anomaly

-- 5. List in a cell
tags text -- 'a,b,c'                                      -- LIKE '%a%' matches 'ab'

-- 6. Normalized on paper, no constraints
CREATE TABLE d_cust (...)  -- without PRIMARY KEY/UNIQUE  -- the FD customer_id -> ... is not enforced

-- 7. Treating a snapshot as an FD
-- "product_id -> unit_price, so move unit_price to products"   -- loses the price charged at order time

-- 8. Forcing BCNF without checking lost dependencies
-- decomposing enrolment into (teacher, course) + (student, teacher)  -- (student, course) -> teacher unenforceable

-- 9. Using DISTINCT to hide redundancy instead of fixing the model
SELECT DISTINCT customer_id, country FROM flat             -- works today; the flat table still allows inconsistent copies
```

## 10. Common misconceptions

- "If no row violates X → Y, then X → Y holds." Data refutes, never proves (observed: `customer_id → order_id`, `product_id → unit_price`).
- "Normalizing means more tables." It means each fact once; the number of tables follows from the FDs.
- "3NF and BCNF are the same." They differ when a determinant is not a key but its dependent is prime (the enrolment example).
- "BCNF is always better." It may lose an enforceable dependency.
- "Normalization makes queries slower." It changes the queries (joins); cost depends on indexes and workload (Lesson 26 discusses when to denormalize with evidence).
- "A surrogate id puts a table in normal form." Normal forms are about dependencies among **all** attributes; a surrogate key adds a candidate key, it does not remove other determinants.
- "`DISTINCT` fixes duplicates." It hides redundancy at read time.
- "A table with a single-column key is automatically 2NF." Yes for 2NF (no partial dependencies are possible), but it can still violate 3NF/BCNF.
- "Arrays always violate 1NF." Only when elements are queried, constrained or related independently.

## 11. Performance and security implications

1. **Redundancy costs writes and risks inconsistency:** an update must touch every copy; the lab's update anomaly shows how easily copies diverge.
2. **Normalized designs need joins;** their cost depends on keys and indexes (Lessons 13–15, 31). Evidence, not habit, decides denormalization (Lesson 26).
3. **Narrow tables are cheaper to scan and cache** than wide flat tables; but I did not measure it here.
4. **Constraints are the payoff:** a decomposed schema can express `PRIMARY KEY (teacher)`; the flat one cannot.
5. **Security:** separating sensitive attributes (emails, national ids) into their own table lets you grant privileges separately (Lessons 48–49).
6. **Auditing:** one authoritative copy simplifies audit trails (Lesson 24).
7. **Lost FDs become code:** when BCNF forces an FD out of the schema, document the trigger or check query that replaces it and test it (Lesson 29).

## 12. Connections

- Lesson 02 (projection, join) · Lesson 08 (arrays, jsonb vs child tables) · Lesson 18 (recursive CTE used for closure) · Lessons 22–24 (keys, constraints, snapshots, derived data) · Lesson 26 (4NF, 5NF, denormalization) · Lessons 29 (triggers for lost FDs) · Lesson 31 (indexing join columns) · Lesson 64 (reconciling derived data).

## 13. Exercises

Attempt first; nothing is marked complete until you submit them.

**Beginner**
- B1. State in words: what does `customer_id → country` mean, and what does it forbid?
- B2. List the three anomalies and give one example of each from an `employees` table that stores `department_name`.
- B3. Is `{a,b} → a` trivial? Why?

**Predict the output**
- P1. R(A,B,C) with `A → B`, `B → C`. What is `{A}⁺`? Is `A` a key?
- P2. In `ol_bad (order_id, product_id, qty, product_name, PK (order_id, product_id))`, which normal form is violated and why?
- P3. `SELECT DISTINCT order_id, category` and `SELECT DISTINCT customer_id, category` joined on `category`: more or fewer rows than the original triples? Why?

**Query correction**
- Q1. A teammate "verifies" that `category → price` is an FD by running `SELECT category, count(DISTINCT price) FROM products GROUP BY 1` and seeing it returns only one-value groups in a 5-row test table. What is wrong with the conclusion?
- Q2. `SELECT id FROM tg WHERE tags LIKE '%a%'` is used to find rows tagged `a`. Name two wrong results and the proper design.
- Q3. A flat table is split into `(order_id, product_name)` and `(customer_id, product_name)` "to save space". Explain why it is lossy.

**Intermediate (lab)**
- I1. Using the FD tester, find whether `customers.name → customers.id`, `customers.country → customers.name` and `(customer_id, status) → order_id` hold in Meridian and interpret each.
- I2. Add the FD `E → A` to the closure example and recompute the candidate keys (expect more than one).
- I3. Build `d_ord` and `d_cust` from `flat` and verify with `EXCEPT` (both directions) that `d_ord JOIN d_cust` reproduces the order and customer columns of `flat` restricted to distinct orders.
- I4. Show a case where adding a surrogate key to `flat` does **not** remove the update anomaly.

**Schema/design**
- S1. Normalize `invoice_flat (inv, line, prod, pname, qty, cust, cname, zip, city)` with FDs `inv→cust`, `cust→cname,zip`, `zip→city`, `prod→pname`, `(inv,line)→prod,qty` to 3NF. List keys and every table with its foreign keys.
- S2. Decide whether `zip → city` justifies its own table in a customer-address design, and what changes if zip codes span several cities.

**Performance diagnosis**
- D1. A report joins five normalized tables and is slow. Before denormalizing, list the evidence you would gather (plan, row estimates, indexes on join columns). (Lessons 31, 35.)

**Advanced**
- A1. Prove (or argue informally) that a binary decomposition R → R1(X,Y), R2(X,Z) is lossless when X → Y. Use the join-back argument.
- A2. Show with the enrolment example that BCNF decomposition can lose an FD, and propose two ways to enforce the lost FD in PostgreSQL.

**Expert**
- E1. Extend the `closure` function to return all candidate keys for an arbitrary FD table, but avoid enumerating all subsets: start from attributes that never appear on a right-hand side. State what you could not guarantee.

**Debugging challenge.** Find at least six normalization problems:

```sql
CREATE TABLE enrollment (
  student_id    int,
  student_name  text,
  student_email text,
  course_code   text,
  course_title  text,
  teacher_id    int,
  teacher_name  text,
  term          text,
  grade         text,
  hobbies       text,         -- 'chess,rowing'
  PRIMARY KEY (student_id, course_code)
);
```

## 14. Interview preparation

**Q1. "What is a functional dependency?"** X → Y: rows equal on X are equal on Y; a business rule, not a data pattern. *Evaluates:* precision.
**Q2. "Explain 1NF, 2NF, 3NF in one sentence each."** Atomic values and a key; every fact depends on the whole key; and on nothing but the key. *Evaluates:* fundamentals.
**Q3. "3NF vs BCNF?"** BCNF requires every determinant to be a superkey; 3NF allows a determinant whose dependent is prime; BCNF may lose an FD. *Evaluates:* depth.
**Q4. "How do you find candidate keys?"** Compute attribute closures; minimal sets whose closure is everything. *Evaluates:* method.
**Q5. "What makes a decomposition lossless?"** The join attributes are a key of at least one part; otherwise spurious tuples. *Evaluates:* correctness.
**Q6. "Can data prove an FD?"** No; only refute. *Evaluates:* epistemic care.
**Q7. "Would you always normalize to BCNF?"** No: weigh lost dependencies, query patterns and evidence; 3NF is the usual target. *Evaluates:* judgment.
**Q8. "How do you spot a design problem in a flat table?"** Repeated values that must change together, NULLs forced by missing parents, groups of columns that depend on part of the key. *Evaluates:* diagnostic skill.

## 15. Practical challenge

Normalize this relation, then prove your work in PostgreSQL:

`invoice_flat (inv, line, prod, pname, qty, cust, cname, zip, city)` with the FDs:

- `inv → cust`
- `cust → cname, zip`
- `zip → city`
- `prod → pname`
- `(inv, line) → prod, qty`

Deliver: (1) all candidate keys (use `closure()`); (2) the normal form of the original and the violating FDs; (3) a 3NF decomposition with keys and foreign keys as PostgreSQL DDL; (4) a lossless-join check method; (5) one anomaly each that the original allowed and your design prevents, with an observed error or query.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

**(1) Keys.** With the five FDs loaded in `fd`, brute force over all 511 non-empty attribute subsets (run on 16.15) returned **one** candidate key: **`{inv, line}`**. Observed closures: `closure({inv}) = {city, cname, cust, inv, zip}`, `closure({cust}) = {city, cname, cust, zip}`, `closure({zip}) = {city, zip}`. `inv` alone misses `line, prod, pname, qty`.

**(2) Normal form.** Key `{inv, line}`:
- `inv → cust` (and, transitively, `cname, zip, city`) depends on **part** of the key → **2NF violation**; the relation is only in 1NF.
- `prod → pname`: a non-key determinant (transitive through `(inv, line) → prod`) → 3NF violation.
- `cust → cname, zip` and `zip → city` are non-key determinants (3NF violations).

**(3) Decomposition (3NF, also BCNF here):** every determinant becomes a key in its own table.

```sql
CREATE TABLE zips      (zip  text PRIMARY KEY, city text NOT NULL);
CREATE TABLE customers (cust int  PRIMARY KEY, cname text NOT NULL, zip text NOT NULL REFERENCES zips);
CREATE TABLE products  (prod int  PRIMARY KEY, pname text NOT NULL);
CREATE TABLE invoices  (inv  int  PRIMARY KEY, cust int NOT NULL REFERENCES customers);
CREATE TABLE invoice_lines (inv int NOT NULL REFERENCES invoices, line int NOT NULL,
                            prod int NOT NULL REFERENCES products, qty int NOT NULL CHECK (qty > 0),
                            PRIMARY KEY (inv, line));
```

All five FDs are preserved: each is enforced by a primary key in one table (`inv→cust` by `invoices`, `cust→cname,zip` by `customers`, `zip→city` by `zips`, `prod→pname` by `products`, `(inv,line)→prod,qty` by `invoice_lines`). The DDL above is the direct translation of the FDs; I derived the keys and closures by running the lab, but I did not run this DDL here, so run it and test it yourself.

**(4) Lossless check.** Join the five tables back and compare with the original with `EXCEPT` in both directions (as in Section 5.1); each join column (`zip`, `cust`, `inv`, `prod`) is a key of one side, so the decomposition is lossless by the rule of Section 5.

**(5) Anomalies prevented.** *Update:* a city can no longer differ between two invoices of the same zip (one row in `zips`). *Insert:* a customer or product can exist without an invoice. *Delete:* deleting an invoice line no longer deletes the product name or customer. Try each and report the errors.

</details>

## 16. Key takeaways

- Redundancy causes **update, insert and delete anomalies** (observed: one customer with two countries; a customer who cannot exist without an order; a customer erased with their last order).
- A **functional dependency** is a business rule. **Data can refute an FD, never prove it** (observed: `customer_id → order_id` and `product_id → unit_price` held by coincidence/snapshot).
- **Closure** finds keys: `X⁺ = all attributes` ⇒ superkey. It is computable with a recursive CTE (`{A,C}` is the only key of the example).
- **1NF:** atomic values; **2NF:** no partial dependency on a composite key; **3NF:** no transitive dependency (or the dependent is prime); **BCNF:** every determinant is a superkey.
- A **lossless** decomposition joins on a key of at least one side (observed: 0 differing rows each way); a non-key join column produces **spurious tuples** (4,001 → 4,002,003 rows).
- **BCNF may lose an enforceable dependency** (enrolment example: `(student, course) → teacher` can no longer be a key); 3NF is the pragmatic default.
- Derived values (`orders.total`) are redundancy that FD analysis alone does not remove (Lesson 64).

## 17. References

- C. J. Date, *An Introduction to Database Systems* (functional dependencies, normalization). Standard textbook; consult an edition you have.
- E. F. Codd, "A Relational Model of Data for Large Shared Data Banks", CACM 13(6), 1970 (relations, keys).
- Silberschatz, Korth, Sudarshan, *Database System Concepts* (Armstrong axioms, closure, BCNF/3NF decomposition algorithms).
- PostgreSQL documentation, Constraints: <https://www.postgresql.org/docs/current/ddl-constraints.html>
- PostgreSQL documentation, `WITH` queries (recursive CTEs): <https://www.postgresql.org/docs/current/queries-with.html>
- PostgreSQL documentation, Array functions and operators (`<@`, `unnest`, `array_agg`): <https://www.postgresql.org/docs/current/functions-array.html>
