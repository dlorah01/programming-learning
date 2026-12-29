---
layout: default
title: "Lesson 02 — Relational Algebra, Relational Calculus and Set Theory"
---

# Lesson 02 — Relational Algebra, Relational Calculus and Set Theory

**Module 1 — Database Foundations and Relational Theory** · Lesson 2 of 3
**Prerequisites:** [Lesson 01](01_database_foundations.md) (relations, keys, bag vs set, Meridian v1 loaded).
**Next:** Lesson 03 — NULL Semantics, Three-Valued Logic and Declarative Thinking (see [roadmap](00_roadmap.md)).

**Scope:** the operators that define what a relational query *is*, the two logical query formalisms (algebra and calculus) and why they are equivalent, how SQL maps onto them (and where bag semantics and extensions break the mapping), SQL's set operators, and the equivalence rules that an optimizer exploits.

---

## 0. Retrieval warm-up (answer from memory first, then check Lesson 01)

1. Why is a SQL table a bag, not a relation? Name two other deviations.
2. What does a foreign key *not* create in PostgreSQL?
3. Superkey vs candidate key vs primary key?

## 1. Intuition

Lesson 01 said the relational model is declarative. But *something* has to define precisely what a request means and which requests are possible. That something is **relational algebra**: a small set of operators, each taking relations and returning a relation. A query is an *expression* built from them, just like an arithmetic expression is built from `+` and `×`.

Two consequences matter for engineering:

1. **Meaning is separate from execution.** The expression says what the result is; many execution strategies produce it. The optimizer's job is to find a cheap one among algebraically equivalent forms (Module 13).
2. **Closure** (operators return relations) makes queries composable: every subquery, CTE and view is just a sub-expression.

Relational **calculus** is the other formalism: instead of building the result with operators, you state a *logical condition* the result tuples must satisfy. Codd showed they have the same expressive power (Section 7). SQL deliberately blends both: `SELECT ... FROM ... WHERE` reads like calculus, and the engine's plan is algebra.

## 2. The operators

Let `R`, `S` be relations. Throughout, **set semantics** (no duplicates) unless stated; Section 5 shows what changes under SQL's bag semantics.

### 2.1 Core (primitive) operators

| Operator | Notation | Meaning | Condition |
|---|---|---|---|
| Selection | σ<sub>p</sub>(R) | Tuples of R satisfying predicate p | p uses R's attributes |
| Projection | π<sub>A</sub>(R) | Keep only attributes A; **duplicates collapse** | A ⊆ attrs(R) |
| Rename | ρ<sub>x(A→B)</sub>(R) | Rename relation/attributes | needed for self-joins |
| Cartesian product | R × S | All pairs of tuples | attribute names disjoint (after rename) |
| Union | R ∪ S | Tuples in R or S | union-compatible |
| Difference | R − S | Tuples in R and not in S | union-compatible |

**Union-compatible** means same number of attributes with compatible domains (position-wise in SQL, name-wise in the pure model).

These six are sufficient to express everything else below. Each of the following is *derivable*:

### 2.2 Derived operators

| Operator | Definition | Notes |
|---|---|---|
| Intersection R ∩ S | R − (R − S) | |
| Theta join R ⋈<sub>θ</sub> S | σ<sub>θ</sub>(R × S) | θ is any predicate. Equi-join when θ is equality |
| Natural join R ⋈ S | equi-join on **all same-named attributes**, then drop the duplicate columns | Dangerous in SQL (Section 6) |
| Semi-join R ⋉ S | π<sub>attrs(R)</sub>(R ⋈ S): the tuples of R that have a match in S | Not a duplicate-multiplier. Basis of `EXISTS` |
| Anti-join R ▷ S | R − (R ⋉ S): tuples of R **with no** match | `NOT EXISTS` |
| Division R ÷ S | The values of the "extra" attributes of R that pair with **every** tuple of S | "For all" queries (Section 4) |

### 2.3 Common extensions (not in Codd's original core, but in every real system)

| Extension | Purpose | SQL |
|---|---|---|
| Left/right/full outer join | Keep unmatched tuples, pad with NULL | `LEFT/RIGHT/FULL JOIN` |
| Grouping/aggregation γ | Collapse groups to aggregate values | `GROUP BY`, aggregates |
| Sorting τ | Impose order | `ORDER BY` (note: output is then an ordered *list*, not a relation) |
| Recursion (fixpoint) | Transitive closure | `WITH RECURSIVE` (Lesson 18) |

**Relational completeness** (Codd, 1972): a query language is relationally complete if it can express every query expressible in the algebra. SQL is complete and *more*: basic relational algebra cannot compute transitive closure (e.g., "all direct and indirect reports of Ada"), which is why recursion and aggregates were added.

### 2.4 Query as an expression tree

"Names of employees earning over 100,000 along with their department name":

```
π_{e.name, d.name}
        │
 σ_{salary > 100000}
        │
  ⋈_{e.department_id = d.id}
    /               \
 ρ_e(Employee)    ρ_d(Department)
```

Read bottom-up: inputs are relations, each node produces a relation, and the root is the answer. A database **logical plan** is this tree. A **physical plan** replaces each node with a concrete algorithm (sequential scan, hash join, ...). `EXPLAIN` (Module 13) shows the physical tree, and you will recognize this shape.

## 3. Mapping algebra to SQL (and its seams)

| Algebra | SQL | Seam |
|---|---|---|
| σ<sub>p</sub> | `WHERE p` | SQL keeps a row only if p is **TRUE**; FALSE *and UNKNOWN* are discarded (Lesson 03) |
| π<sub>A</sub> | `SELECT DISTINCT A` | Plain `SELECT A` **does not remove duplicates** (bag). Only `DISTINCT` matches algebraic π |
| ρ | `AS` aliases | Required for self-joins |
| × | `CROSS JOIN` / comma in `FROM` | Accidental when a join condition is forgotten |
| ⋈<sub>θ</sub> | `JOIN ... ON θ` | |
| ⋈ natural | `NATURAL JOIN` | Joins on *every* common column name, including ones you did not intend |
| ∪, ∩, − | `UNION`, `INTERSECT`, `EXCEPT` | Default is set semantics; `ALL` variants are bag semantics |
| ⋉ / ▷ | `EXISTS` / `NOT EXISTS` (also `IN`/`NOT IN`, with a NULL trap) | |
| ÷ | double `NOT EXISTS`, or `GROUP BY ... HAVING count` | No division operator in SQL |
| γ | `GROUP BY` + aggregates | |
| τ | `ORDER BY` | Result is no longer a relation |

## 4. Worked examples on Meridian v1

Make sure the v1 script from Lesson 01 has been run on a clean state (re-run it to reset). Reference data: `employees` ids 1–6 (Ada, Alan, Grace, Don, Peggy, Jordan); `departments` 1–4 (Legal has no employees); `projects` Atlas (1), Beacon (2); `assignments` = (1,1), (2,1), (3,1), (3,2), (5,2).

### 4.1 Selection σ and projection π

σ<sub>salary>100000</sub>(Employee), then project `id, name`:

```sql
SELECT id, name FROM employees WHERE salary > 100000 ORDER BY id;
```
```
 id |     name
----+--------------
  1 | Ada Lovelace
  2 | Alan Turing
  3 | Grace Hopper
  4 | Don Draper
(4 rows)
```

Projection and duplicates, on `assignments.role`:

```sql
SELECT role FROM assignments ORDER BY role;            -- bag
SELECT DISTINCT role FROM assignments ORDER BY role;   -- algebraic π
```
```
  role              role
---------         ---------
 analyst           analyst
 dev               dev
 dev               lead
 lead
 lead
```
(Left: 5 rows, `dev` and `lead` twice. Right: 3 rows. They are two separate result sets.)

### 4.2 Cartesian product and its size

```sql
SELECT count(*) FROM departments CROSS JOIN projects;
```
```
 count
-------
     8
```
|R × S| = |R|·|S| = 4·2. With 1,000,000 × 1,000,000 rows the product has 10¹² tuples. A forgotten join condition in a real query is a common cause of "the query never finishes."

### 4.3 Theta/equi join and the unmatched tuples that disappear

```sql
SELECT e.name, d.name AS dept
FROM employees e JOIN departments d ON d.id = e.department_id
ORDER BY e.id;
```
```
     name     |    dept
--------------+-------------
 Ada Lovelace | Engineering
 Alan Turing  | Engineering
 Grace Hopper | Engineering
 Don Draper   | Sales
 Peggy Olson  | Sales
(5 rows)
```
Jordan (no department) and Legal (no employees) vanish: an inner join keeps only matching pairs. That is exactly σ<sub>θ</sub>(R × S). Outer joins (Lesson 14) are the extension that keeps them.

### 4.4 Rename ρ and self-join

"Each employee with their manager": the same relation twice, so rename is mandatory.

```sql
SELECT e.name AS employee, m.name AS manager
FROM employees e JOIN employees m ON m.id = e.manager_id
ORDER BY e.id;
```
```
   employee   |   manager
--------------+--------------
 Alan Turing  | Ada Lovelace
 Grace Hopper | Ada Lovelace
 Peggy Olson  | Don Draper
(3 rows)
```
Note: algebra can only express **one** level of this. "All direct and indirect reports" needs recursion (Lesson 18).

### 4.5 Semi-join and anti-join

Semi-join, "employees who manage someone" (this is also the calculus example in Section 7):

```sql
SELECT e.name FROM employees e
WHERE EXISTS (SELECT 1 FROM employees x WHERE x.manager_id = e.id)
ORDER BY e.id;
```
```
     name
--------------
 Ada Lovelace
 Don Draper
```
Anti-join, "employees with no assignment" (Employee ▷ Assignment):

```sql
SELECT e.name FROM employees e
WHERE NOT EXISTS (SELECT 1 FROM assignments a WHERE a.employee_id = e.id)
ORDER BY e.id;
```
```
    name
------------
 Don Draper
 Jordan Lee
```
A semi-join **never multiplies** rows of the left side. An inner join would return Ada once per matching assignment. That difference (join fan-out) is why `EXISTS` is the correct tool when you only need existence.

### 4.6 Division: the "for all" query

"Employees who work on **every** project."
Algebra: `π_{employee_id, project_id}(Assignment) ÷ π_{project_id}(Project)`. Intuition: an employee qualifies if there is **no project for which there is no assignment**: a double negation.

```sql
SELECT e.name FROM employees e
WHERE NOT EXISTS (
  SELECT 1 FROM projects p
  WHERE NOT EXISTS (
    SELECT 1 FROM assignments a
    WHERE a.employee_id = e.id AND a.project_id = p.id))
ORDER BY e.id;
```
```
     name
--------------
 Grace Hopper
```
Equivalent counting form (valid here because the FK guarantees every `assignments.project_id` exists, and the PK guarantees no duplicate pairs):

```sql
SELECT a.employee_id
FROM assignments a
GROUP BY a.employee_id
HAVING count(DISTINCT a.project_id) = (SELECT count(*) FROM projects);
```
```
 employee_id
-------------
           3
```
Two subtle points: (1) if `projects` were **empty**, every employee would qualify in the `NOT EXISTS` form (vacuous truth; "for all" over nothing is true), yet the counting form returns only employees who have assignments, and none could. They differ at the boundary. (2) The counting form depends on *constraints* for correctness, while the double negation expresses the logic directly. Both facts matter in production code review.

### 4.7 Set operators

Define `P1` = employees on Atlas = {1,2,3}, `P2` = employees on Beacon = {3,5}.

```sql
-- INTERSECT: on both projects
SELECT employee_id FROM assignments WHERE project_id = 1
INTERSECT
SELECT employee_id FROM assignments WHERE project_id = 2;          -- {3}

-- UNION (set): on either, duplicates removed
SELECT employee_id FROM assignments WHERE project_id = 1
UNION
SELECT employee_id FROM assignments WHERE project_id = 2
ORDER BY employee_id;                                                -- 1, 2, 3, 5

-- UNION ALL (bag): concatenation, 5 rows, employee 3 appears twice
SELECT employee_id FROM assignments WHERE project_id = 1
UNION ALL
SELECT employee_id FROM assignments WHERE project_id = 2
ORDER BY employee_id;                                                -- 1, 2, 3, 3, 5

-- EXCEPT: on Atlas but not Beacon
SELECT employee_id FROM assignments WHERE project_id = 1
EXCEPT
SELECT employee_id FROM assignments WHERE project_id = 2
ORDER BY employee_id;                                                -- 1, 2
```

**Bag semantics of the `ALL` variants.** If a row appears *m* times on the left and *n* times on the right: `UNION ALL` gives *m+n*, `INTERSECT ALL` gives min(*m*,*n*), `EXCEPT ALL` gives max(*m*−*n*, 0).

```sql
(SELECT department_id FROM employees WHERE department_id IS NOT NULL)   -- {1,1,1,2,2}
EXCEPT ALL
(SELECT department_id FROM employees WHERE id IN (1, 4))                -- {1,2}
ORDER BY department_id;
```
```
 department_id
---------------
             1
             1
             2
```

**NULL in set operators.** Unlike `=`, `DISTINCT` and set operators treat two NULLs as *not distinct* (the same). Jordan's `department_id` is NULL:

```sql
SELECT department_id FROM employees
INTERSECT
SELECT department_id FROM employees WHERE id = 6;
```
```
 department_id
---------------

(1 row)
```
`NULL = NULL` would be UNKNOWN in a join condition, so an equi-join would not match them. This is a deliberate inconsistency inside SQL, and Lesson 03 explains it.

**Rules to remember** (PostgreSQL documentation, *Combining Queries*): both queries must have the same number of columns with compatible types; output column names come from the **first** query; a trailing `ORDER BY` applies to the whole combined result; `INTERSECT` binds more tightly than `UNION` and `EXCEPT`; `UNION` and `EXCEPT` associate left to right. Use parentheses whenever you mix them.

## 5. Set versus bag: what carries over and what breaks

Many set-algebra identities hold only under set semantics:

| Identity | Sets | Bags (SQL `ALL` / no `DISTINCT`) |
|---|---|---|
| R ∪ R = R | ✓ | ✗ (`UNION ALL` doubles it) |
| π<sub>A</sub>(R) has ≤ \|R\| tuples | ✓ | Same count as R unless `DISTINCT` |
| (R ∪ S) − S ⊆ R | ✓ | Holds with different multiplicities |
| Join/selection rewrites (Section 8) | ✓ | ✓ (these remain valid for bags) |
| Commutativity/associativity of ∪ | ✓ | ✓ |

Engineering consequence: the optimizer's rewrites are valid for bags because SQL's semantics were defined so they stay valid, but *you* cannot assume a `DISTINCT`-style simplification is behavior-preserving. Removing a `DISTINCT` or changing `UNION` to `UNION ALL` is a **semantic change** unless uniqueness is guaranteed by constraints.

## 6. Incorrect examples

```sql
-- 1. NATURAL JOIN on columns that merely share a name
SELECT * FROM employees NATURAL JOIN departments;
-- Joins on id AND name. employees.id = departments.id and employees.name = departments.name
-- never hold together here -> 0 rows, silently. Also breaks if a column is later added/renamed.
-- Prefer explicit JOIN ... ON.

-- 2. Forgotten join condition (accidental ×)
SELECT e.name, d.name FROM employees e, departments d;
-- 6 x 4 = 24 rows, each employee paired with every department. No error.

-- 3. Mismatched set-operator shape
SELECT id, name FROM employees UNION SELECT id FROM departments;
-- ERROR: each UNION query must have the same number of columns

-- 4. Assuming DISTINCT is free and harmless to drop
SELECT department_id FROM employees;   -- 6 rows
-- vs SELECT DISTINCT department_id ... -> 3 rows (1, 2, NULL). Different result, not an optimization.
```

## 7. Relational calculus

Calculus describes the result by a **logical formula** over tuples or domain values; there are no operators saying how to build it.

**Tuple relational calculus (TRC)**: variables range over tuples.

```
{ t | t ∈ Employee ∧ t.salary > 100000 }                        -- selection
{ t.name | t ∈ Employee ∧ ∃ x ∈ Employee (x.manager_id = t.id) }  -- "manages someone"
{ t | t ∈ Employee ∧ ¬∃ a ∈ Assignment (a.employee_id = t.id) }    -- no assignment
```

**Domain relational calculus (DRC)**: variables range over attribute *values*: `{ ⟨n⟩ | ∃i,s ( Employee(i, n, s, …) ∧ s > 100000 ) }`. DRC is the formal ancestor of QBE-style languages.

**Safety.** The formula `{ t | ¬(t ∈ Employee) }` describes an infinite set. A calculus expression is **safe** if it yields a finite result that depends only on values present in the database (domain independence). Only safe expressions count.

**Codd's theorem:** relational algebra, safe TRC and safe DRC are equivalent in expressive power. Practical meaning: the "two ways to say it", operators or logic, are interchangeable, so a system can accept a logic-style query and translate it into algebra to optimize.

**SQL's lineage.** `SELECT x.a FROM R x WHERE ...` is tuple-variable calculus (`x` ranges over tuples of `R`). `EXISTS` and `NOT EXISTS` are the quantifiers ∃ and ¬∃. `FOR ALL` has no keyword; ∀x P(x) ≡ ¬∃x ¬P(x), which is exactly the double `NOT EXISTS` of Section 4.6. Recognizing the quantifier hidden in a request ("every", "no", "at least one") is the core skill for translating business questions into SQL.

## 8. Equivalence rules: what the optimizer exploits

Because many expressions have the same meaning, the planner can rewrite to a cheaper form. Key rules (valid for bags too):

1. **Cascade of selections:** σ<sub>p∧q</sub>(R) = σ<sub>p</sub>(σ<sub>q</sub>(R)); selections commute.
2. **Selection into a join:** σ<sub>p</sub>(R × S) = R ⋈<sub>p</sub> S (this is how `FROM a, b WHERE a.x = b.y` becomes a join).
3. **Selection pushdown:** if p mentions only R's attributes, σ<sub>p</sub>(R ⋈ S) = σ<sub>p</sub>(R) ⋈ S. Filtering before joining shrinks the join's input.
4. **Projection cascade / early projection:** π<sub>A</sub>(π<sub>B</sub>(R)) = π<sub>A</sub>(R) when A ⊆ B; drop columns not needed upstream.
5. **Inner joins are commutative and associative**, so the planner can search join orders. In PostgreSQL this search is bounded by settings such as `join_collapse_limit` and `from_collapse_limit` (documented in *Query Planning* configuration).

**Where rewrites stop being free:** pushing a `WHERE` predicate across an **outer** join changes the result (a filter on the nullable side after a `LEFT JOIN` effectively turns it into an inner join). Outer joins are not freely reorderable. This is the algebraic reason for the `LEFT JOIN` + `WHERE` trap in Lesson 14.

Note what this does *not* say: that logically equivalent SQL always performs equally. The planner explores a bounded space of rewrites using estimated costs. Equivalent text can yield different plans, and we verify with `EXPLAIN` in Module 13, never by assumption.

## 9. Programming connections

```ts
type Emp = { id: number; name: string; salary: number; departmentId: number | null };

// σ  → filter          π (bag) → map          π (set) → map + dedupe
const rich   = emps.filter(e => e.salary > 100000);
const names  = emps.map(e => e.name);                   // like SELECT name (bag)
const unique = [...new Set(emps.map(e => e.departmentId))]; // like SELECT DISTINCT

// ⋈ (nested loop) → flatMap; real engines use index or hash lookup instead
const joined = emps.flatMap(e =>
  depts.filter(d => d.id === e.departmentId).map(d => ({ emp: e.name, dept: d.name })));

// ∪ (set) → dedupe(concat);   UNION ALL → concat
// − → filter(x => !other.has(x));   ⋉ → filter(e => other.some(...)) (no fan-out)
// ÷ → every(): emps.filter(e => projects.every(p => assigns.some(a => a.e === e.id && a.p === p.id)))
```

`every` over a possibly-empty array is `true`, the same vacuous-truth behavior as the double `NOT EXISTS`. The language you already know encodes the same quantifiers.

## 10. Performance and security implications

- **Performance.** `UNION`, `INTERSECT`, `EXCEPT` and `DISTINCT` must detect duplicates, which requires comparing whole rows (typically through sorting or hashing; the plan will show the node). `UNION ALL` does no such work but also does no deduplication. The cost depends on volume and memory, so measure (Module 13) rather than assume. A Cartesian product's output size is multiplicative regardless of algorithm.
- **Security.** `UNION`-based SQL injection works because set operators only require matching column count and compatible types; an attacker appends `UNION SELECT ...` to a vulnerable query to read other tables. The fix is parameterized queries, not type tricks (Module 17).

## 11. Common misconceptions

1. **"Joins are Venn diagrams."** Venn diagrams depict set operations on *membership*. Joins pair rows and can multiply them (fan-out). `INNER JOIN` is not `INTERSECT`: an intersection requires identical whole rows and removes duplicates.
2. **"`SELECT` is projection."** Only `SELECT DISTINCT` is algebraic projection.
3. **"`UNION` and `UNION ALL` differ only in speed."** They differ in **results**.
4. **"`NATURAL JOIN` is a convenient safe default."** It couples query meaning to column names you may later add or rename.
5. **"`IN` and `EXISTS` are always interchangeable."** They are equivalent for semi-joins on non-NULL data; `NOT IN` and `NOT EXISTS` differ when NULLs are present (Lesson 14).
6. **"Algebra is academic."** Every `EXPLAIN` output is an algebra tree with algorithms attached.

## 12. Connections

- Lesson 01's **closure** and **bag/set** distinction are now operational: `DISTINCT` ↔ π, `UNION` vs `UNION ALL`.
- **Foreign keys** guarantee that joins from child to parent never lose tuples *except* through NULL FKs (Jordan above).
- Lesson 03 explains the UNKNOWN truth value behind the "WHERE keeps only TRUE" seam in Section 3.
- Module 6 builds join strategies as **physical implementations** of ⋈; Module 13 shows how selection pushdown appears in plans; Module 22 uses division and recursion in real problems.

---

## 13. Exercises

Attempt before asking for review. Nothing is marked complete until you submit.

**Beginner**
- B1. Write the algebra expression for "names of employees hired after 2020-01-01" and then the SQL.
- B2. How many rows does `SELECT * FROM employees CROSS JOIN projects` return? Explain with |R|·|S|.
- B3. Which SQL keyword gives you set projection, and what does the plain `SELECT` give you?

**Predict the output** (write the answer first, then run)
- P1. `SELECT employee_id FROM assignments WHERE role = 'dev' UNION ALL SELECT employee_id FROM assignments WHERE project_id = 1 ORDER BY employee_id;`
- P2. The same with `UNION`. Why do the row counts differ?
- P3. `SELECT e.name FROM employees e WHERE e.id NOT IN (SELECT manager_id FROM employees);` Predict, run, and explain (this is a preview trap; Lesson 03 formalizes it).

**Query correction**
- Q1. This is meant to list each employee with their department; find the bug and fix it: `SELECT e.name, d.name FROM employees e, departments d WHERE e.salary > 0;`

**Intermediate**
- I1. Express "employees who share **at least one** project with Alan (id 2), excluding Alan" in algebra (using ρ for a self-join of Assignment) and in SQL.
- I2. Show that R ∩ S = R − (R − S) using Meridian: take R = project-1 employees, S = project-2 employees, and compute with `EXCEPT` only.
- I3. Rewrite the `HAVING count(...)` division query so it does not depend on the FK and PK constraints. What extra condition do you need?

**Schema/modeling-flavored**
- S1. In a table `enrollments(student_id, course_id)` and `required_courses(course_id)`, write the query for "students who completed all required courses" in both double-`NOT EXISTS` and counting forms. State the precise assumptions each needs.

**Performance diagnosis**
- D1. A teammate replaces `UNION` with `UNION ALL` "for speed" in a report that joins two sources that can overlap. Explain what is wrong and what evidence you would collect before and after.

**Advanced**
- A1. Translate to TRC and to SQL: "departments in which **every** employee earns over 85,000." Decide, and justify, how a department with no employees (Legal) should be treated and whether your SQL matches.

**Expert**
- E1. Prove (or give a counterexample) that selection pushdown through a `LEFT JOIN` is valid when the predicate references only the **left** table and invalid when it references only the **right** table. Use Meridian for the counterexample.

**Debugging challenge.** Find the three problems:

```sql
SELECT name, salary FROM employees
UNION
SELECT id, name FROM departments
ORDER BY employees.name;
```

## 14. Interview preparation

**Q1. "What is the difference between `UNION` and `UNION ALL`?"**
`UNION` returns the set union, deduplicating whole rows (which costs a sort or hash), `UNION ALL` concatenates. Results differ if duplicates exist; choose `UNION ALL` only when duplicates are impossible or acceptable. *Evaluates:* semantic vs performance thinking.

**Q2. "How would you find customers who bought *every* product in a category?"**
Relational division: double `NOT EXISTS` (no product in the category for which the customer has no purchase), or group and compare counts of distinct products, noting the assumptions and the empty-category edge case. *Evaluates:* recognizing ∀ and quantifier logic, handling edge cases.

**Q3. "Is `INNER JOIN` the same as `INTERSECT`?"**
No. Intersection compares entire rows of union-compatible inputs and deduplicates; a join pairs rows by a predicate, can multiply rows, and returns columns from both sides. *Evaluates:* rejects the Venn-diagram heuristic.

**Q4. "Why can the optimizer reorder joins but not always outer joins?"**
Inner joins are commutative and associative; outer joins are not in general, and moving filters across them can change results. *Evaluates:* link between theory and planner behavior.

**Q5. "What does it mean that SQL is relationally complete? Is it more?"**
It can express every algebra query; it adds aggregation, ordering and recursion (`WITH RECURSIVE`), which pure algebra lacks (e.g., transitive closure). *Evaluates:* depth of theory understanding.

## 15. Practical challenge

HR wants: **"Employees (other than Ada) who work on every project Ada works on."** Using only constructs from this lesson, write the query, then (a) state which algebra operator you used, (b) state what happens if Ada has no assignments, and (c) list the result on Meridian v1.

<details markdown="1">
<summary>Solution and explanation (try it first)</summary>

```sql
SELECT e.name
FROM employees e
WHERE e.id <> 1
  AND NOT EXISTS (
    SELECT 1 FROM assignments ada
    WHERE ada.employee_id = 1
      AND NOT EXISTS (
        SELECT 1 FROM assignments a
        WHERE a.employee_id = e.id AND a.project_id = ada.project_id))
ORDER BY e.id;
```
```
     name
--------------
 Alan Turing
 Grace Hopper
```
(a) **Division**, with the divisor being Ada's project set (a selection on `assignments`), expressed through the double `NOT EXISTS`; plus a selection excluding Ada.
(b) If Ada has no assignments, the inner `NOT EXISTS` is vacuously true for the outer condition, so **every** employee other than Ada qualifies. Whether that is the intended business meaning must be decided explicitly; add `AND EXISTS (SELECT 1 FROM assignments WHERE employee_id = 1)` if "no" is the correct answer.
(c) Ada works only on Atlas; Alan and Grace are on Atlas.

</details>

## 16. Key takeaways

- A query is an expression over relations; operators are closed, so queries compose. A plan is that expression with algorithms attached.
- Primitive operators: σ, π, ρ, ×, ∪, −. Everything else (joins, intersection, division) derives from them. SQL adds grouping, ordering and recursion.
- SQL deviates from the algebra in specific, predictable places: bag semantics, `SELECT` without `DISTINCT`, NULLs/UNKNOWN, ordering, `NATURAL JOIN`. Know the seam, then no result will surprise you.
- Calculus and algebra are equivalent (Codd). SQL's `EXISTS`/`NOT EXISTS` are ∃/¬∃, and "for all" is a double negation.
- Equivalence rules (pushdown, join reordering) are the basis of optimization, valid for bags too, but outer joins and set/bag differences limit them.
- Changing `UNION`↔`UNION ALL` or adding/removing `DISTINCT` changes results unless constraints guarantee uniqueness.

## 17. References

- Codd, E. F. (1970). *A Relational Model of Data for Large Shared Data Banks*. CACM 13(6). DOI: 10.1145/362384.362685
- Codd, E. F. (1972). *Relational Completeness of Data Base Sublanguages*. In Rustin (ed.), *Data Base Systems*, Courant Computer Science Symposia 6, Prentice-Hall. (Source of the algebra/calculus equivalence and relational completeness.)
- PostgreSQL documentation, Combining Queries (`UNION`, `INTERSECT`, `EXCEPT`): <https://www.postgresql.org/docs/current/queries-union.html>
- PostgreSQL documentation, Table Expressions (joins, `CROSS JOIN`, `NATURAL`): <https://www.postgresql.org/docs/current/queries-table-expressions.html>
- PostgreSQL documentation, `SELECT`: <https://www.postgresql.org/docs/current/sql-select.html>
- PostgreSQL documentation, Query Planning configuration (`join_collapse_limit`, `from_collapse_limit`): <https://www.postgresql.org/docs/current/runtime-config-query.html>
