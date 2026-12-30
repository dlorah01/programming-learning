---
layout: default
title: "Chapter 13 — Type Inference & Control Flow Internals"
---

# Chapter 13 — Type Inference & Control Flow Internals

This chapter goes underneath everything from Chapters 2, 6, and 8 to explain the actual mechanism the checker uses to infer and narrow types — the "how," not just the "what."

## 13.1 How Inference Actually Works — The Big Picture

**Intuition.** The checker never asks "what type is this variable" as an isolated question — it asks "what type is this variable **at this exact point in the program**," because a variable's type can legitimately be different at different points (before/after narrowing, before/after reassignment). Inference and narrowing are really the same underlying machine, applied continuously.

**Technical explanation — the two inference "modes."**
1. **Bottom-up (synthesized) inference**: computing a type from an expression's own structure, working outward from literals/operators (`5 + 3` → `number`, `{x: 1}` → `{x: number}`). This is what produces a value's "natural" type with no external expectation involved.
2. **Top-down (contextual) inference**: a surrounding context provides an *expected type*, which gets pushed down into an expression to help resolve ambiguity (Ch. 4.1's contextual typing for callback parameters is exactly this — the expected function-type parameter positions flow down into the callback literal being checked).

**Internal behavior.** These two modes **cooperate**, not compete: the checker first looks for a contextual type from the surrounding position (a parameter's declared type, a variable's annotation, a `satisfies` expression, Ch. 14); if one exists, it's used to help resolve otherwise-ambiguous parts of the expression (letting object literals, array literals, and callback parameters be typed more precisely than bottom-up inference alone could manage); if no contextual type exists, pure bottom-up/synthesized inference takes over, following the widening rules from Ch. 2.8.

**Compiler behavior.** This is why the exact same object literal can be inferred completely differently depending on where it appears:
```ts
const a = { status: "active" };                    // bottom-up: { status: string } (widened)
const b: { status: "active" | "inactive" } = { status: "active" }; // top-down: literal preserved via context
function f(x: { status: "active" | "inactive" }) {}
f({ status: "active" });                              // top-down (contextual typing at call site): literal preserved
```

**Real-world use cases.** Understanding this distinction is *the* practical skill for debugging "why isn't my type as narrow as I expected" — the answer is almost always "there was no contextual type available at that position, so bottom-up widening rules applied."

**Good practices.** When you want a literal/narrow type preserved but there's no natural contextual type at the declaration site, either add an explicit annotation, use `as const` (Ch. 2.7), or restructure so the value flows directly into a context that already expects the narrow type (e.g., pass it straight into a function call rather than through an intermediate untyped variable).
**Common mistakes.** Assuming a value's inferred type is some fixed, singular thing independent of where it's declared — inference is fundamentally *positional*, not just structural.
**Edge case.** `satisfies` (Ch. 14) is specifically designed to get contextual-type-like validation *without* losing bottom-up literal inference — a genuinely important, relatively recent addition that resolves a long-standing tension between "I want type-checking against a shape" and "I don't want to lose the precise inferred type," covered fully next chapter.

### Interview Q&A — §13.1
- *Junior:* What's the difference between "bottom-up" and "top-down" type inference in plain terms?

  <details markdown="1">
  <summary>Answer</summary>

  Bottom-up infers a type purely from an expression's own content (e.g., a literal's value); top-down uses an expected type from the surrounding context (a parameter type, a variable annotation) to help resolve the expression's type, often preserving more precision than bottom-up alone would.

  </details>

- *Mid:* Why does `const a = { status: "active" }` widen `status` to `string`, while `f({ status: "active" })` (where `f` expects a literal union) doesn't?

  <details markdown="1">
  <summary>Answer</summary>

  In the first case there's no contextual type available at the point the object literal is being checked, so pure bottom-up inference applies, following Ch. 2.8's widening rules; in the second case, `f`'s declared parameter type provides a contextual type that's pushed down into the object literal, letting the checker validate/preserve the literal `"active"` against the expected union directly, rather than first widening and then checking.

  </details>

- *Senior:* Why is understanding contextual typing essential for correctly diagnosing "unexpectedly widened" type bugs in a real codebase?

  <details markdown="1">
  <summary>Answer</summary>

  The overwhelming majority of "why isn't this type narrow enough" issues stem from a value being constructed or passed through a position that has no contextual type available (an untyped intermediate variable, a generic function whose parameter type doesn't pin down the specific literal shape needed) — recognizing this pattern lets you fix the *actual* cause (add an annotation, restructure the code to flow directly into a typed context, or use `as const`/`satisfies`) instead of reaching for `as` assertions as a blunt workaround.

  </details>

---

## 13.2 Control Flow Analysis (CFA) — Internals

**Intuition.** The checker doesn't compute one type per variable declaration and stop — it builds something like a flowchart of your function's execution paths and recomputes the variable's type at every meaningfully different point along that flowchart, based on everything provably true so far on the path that reaches that point.

**Technical explanation — the control flow graph.** Internally, `tsc` constructs a **Control Flow Graph (CFG)** for each function/module body: nodes represent points in the code (before/after statements, branch points, loop bodies), edges represent possible execution paths between them (including the "true" and "false" edges out of an `if`, loop-back edges, `try`/`catch`/`finally` edges). This is a real, standard compiler-construction technique (not TS-specific) — TS applies **type narrowing** as a data-flow analysis over this graph, similar in spirit to how traditional compilers perform reaching-definitions or liveness analysis, just computing *types* instead of variable liveness/definite-assignment.

**Internal behavior — how a type at a point is computed.** For a given variable reference at a given CFG node, the checker walks backward along the graph's edges leading to that node, collecting every **type guard** (narrowing condition — `typeof`, `instanceof`, equality, truthiness, discriminant property checks, user-defined type guards, assignments) that's provably true along *every* path reaching that point, and intersects/refines the variable's declared type accordingly. If two different paths reach the same point with different narrowed types for the same variable (e.g., after an `if/else` where each branch narrowed differently), the types are **unioned** back together at the merge point — this is exactly why a variable's narrowed type inside an `if` branch reverts to something wider immediately after the branch closes (unless both branches happened to leave it narrowed the same way).

**Compiler behavior — why assignments reset narrowing.** A plain reassignment (`x = someNewValue`) is itself a CFA node the checker tracks — it doesn't just forget everything about `x`, it recomputes `x`'s type at that point based on the assigned value's type, and this becomes the new "known type" flowing forward from that node, potentially wider or narrower than whatever was true immediately before.

**Real-world use cases.** This is the actual mechanism behind every narrowing example from Ch. 2.9 and 3.7 — understanding CFA explicitly is what lets you correctly predict *why* narrowing survives, gets lost, or merges back to a union in genuinely non-obvious real code (nested conditionals, loops, early returns, closures).

**Good practices.** When narrowing seems to "disappear" unexpectedly, mentally reconstruct the CFG: is there a path reaching this point where the guard *wasn't* true (e.g., a loop iteration, a closure that could run later)? If so, the checker is being correctly conservative, not buggy.
**Bad practices.** Reaching for `as`/non-null assertions the instant narrowing doesn't behave as hoped, without first reasoning through why — often a small, correct restructuring (assigning to a new `const`, adding an explicit guard) resolves it without an unsafe assertion.
**Common mistakes.** Expecting narrowing to survive into a **closure** defined inside the narrowed branch but invoked later (Ch. 2.9's exact gotcha) — when the variable is assigned again somewhere after the closure is created, the assignment could happen between the closure's *creation* and its *invocation*, so inside the closure the checker goes back to the declared type. It keeps the narrowing if the variable is `const`, or (since TypeScript 5.4) if it's a `let` or parameter with no assignment after that point. Hoisted `function` declarations never keep it.
**Edge case.** Loops present a genuinely harder CFA case: the checker must account for the possibility that a loop body runs **zero or many** times, and that narrowing established in one iteration might not hold at the start of the next (if the narrowed variable could be reassigned somewhere in the loop body) — this is why narrowing behavior inside loops can feel less "sticky" than in straight-line code, and is worth testing explicitly rather than assuming.
**Performance.** CFA cost scales with the size and branching complexity of a function (more branches, more variables tracked, more merge points to union together) — this is a real, if usually modest, contributor to overall check time, and is part of why extremely long, deeply-branching functions are a genuine (if secondary, compared to type-level generic complexity) compile-time concern, beyond the usual code-quality/readability arguments against them.

### Interview Q&A — §13.2
- *Junior:* Why does a variable's narrowed type (e.g., narrowed to `string` inside an `if (typeof x === "string")` block) revert to the wider original type immediately after the `if` block ends?

  <details markdown="1">
  <summary>Answer</summary>

  Because the narrowing guard (`typeof x === "string"`) is only provably true along the path *inside* that branch; once execution passes the branch (merging with the path that skipped it, or continues past it), the checker unions the possible types from every path that could reach that point, which includes paths where the guard wasn't true.

  </details>

- *Mid:* Mechanically, what is a "Control Flow Graph" and why does TS build one for type checking?

  <details markdown="1">
  <summary>Answer</summary>

  A representation of a function/program's possible execution paths as nodes (points in the code) connected by edges (branches, loops, exception paths); TS builds one specifically so it can perform narrowing as a data-flow analysis — computing, at each point, the type of a variable based on everything provably true along every path that could reach that point, rather than relying on a single static type per declaration.

  </details>

- *Senior:* Why is narrowing generally weaker/less reliable inside loop bodies compared to straight-line code, and what's the underlying reason?

  <details markdown="1">
  <summary>Answer</summary>

  A loop body can execute zero, one, or many times, and a narrowing guard checked at the top of an iteration doesn't necessarily still hold at the same point in a *later* iteration if the narrowed variable is reassigned anywhere within the loop body — the CFA must soundly account for the loop-back edge (execution returning to the top of the loop) potentially invalidating a narrowing that was true earlier in the same iteration, so the checker is more conservative about what it can assume stays true across iterations.

  </details>

- *CFA trace exercise:* Trace every path that reaches the `console.log`.

  ```ts
  function process(x: string | number) {
    if (typeof x === "string") {
      x = 5; // reassignment inside the narrowed branch
    }
    console.log(x); // what's x's type here?
  }
  ```

  <details markdown="1">
  <summary>Answer</summary>

  `number`. Two paths reach the `console.log`. In the first, the guard was true, `x` was narrowed to `string`, and the assignment then set its tracked type to `number`. In the second, the guard was false, so `x` was already narrowed to `number`. The merge point unions the two: `number | number` = `number`. The declared type is still `string | number`, so assigning a string after the `if` would be legal.

  </details>

---

## 13.3 Narrowing Mechanisms — Full Catalog

Beyond the `typeof`/`instanceof`/`in`/discriminant patterns from Ch. 2.9, the full narrowing toolkit:

- **User-defined type guards**: `function isString(x: unknown): x is string { return typeof x === "string"; }` — the `x is string` return type annotation tells the checker "if this function returns `true`, treat the argument as narrowed to `string` at the call site," a manual escape hatch for narrowing logic too complex for the checker to infer automatically from the function body alone.
- **Assertion functions**: `function assertIsString(x: unknown): asserts x is string { if (typeof x !== "string") throw new Error(); }` — narrows the argument for the rest of the *current* control flow after the call (not just inside a conditional), because throwing is itself a control-flow-terminating event the CFA understands.
- **`assert(condition)` generic assertion**: `function assert(condition: unknown): asserts condition { if (!condition) throw new Error(); }` — narrows based on an arbitrary boolean condition rather than a specific type check, useful for general invariant assertions.
- **Discriminant property narrowing** (Ch. 2.9): the most important pattern for real-world union modeling.
- **`in` operator narrowing**: `if ("bark" in animal)` narrows a union to members that actually declare a `bark` property.
- **Tuple length narrowing**: checking `t.length === 2` narrows a *union of tuples* (`[number] | [number, number]`), because `length` is a literal type there and works as a discriminant. It does nothing for a plain `number[]`.

**Inferred type predicates (TypeScript 5.5+).** If a function has no return annotation, a single `return`, and its result is a check on a parameter it doesn't modify, the checker infers the predicate for you: `const isString = (x: unknown) => typeof x === "string"` has type `(x: unknown) => x is string`. That's why `[1, null].filter(x => x !== null)` is now `number[]`. It's only inferred when `false` also rules the type out, so `(x: string | null) => !!x` gets no predicate (`""` is a string too).

**Internal behavior — how user-defined type guards differ from automatic narrowing.** A type guard function's `x is T` annotation is a **manual override** — the checker doesn't verify that the function body actually, correctly implements that narrowing (it type-checks the body normally, but the `is` claim itself is trusted, similar in spirit to a type assertion, Ch. 3.4's discussion of `as`) — an incorrectly implemented type guard is a real, silent unsoundness hole a developer can introduce, unlike automatic `typeof`/`instanceof` narrowing which the checker verifies is sound by construction.

**Real-world use cases.** Type guards for validating/narrowing data from untyped boundaries (`unknown` from `JSON.parse`, Ch. 2.1) into application-specific shapes; assertion functions for precondition-checking utility functions used throughout a codebase (`assertDefined(value)` patterns).

**Good practices.** Keep user-defined type guard function bodies simple and obviously correct — since the checker trusts the `is` claim without independently verifying it matches the body's actual logic, a mismatched guard is a genuine, hard-to-catch source of unsoundness; consider covering type guards with unit tests specifically because the compiler can't catch a wrong one for you.
**Bad practices.** Writing a type guard whose body doesn't actually correspond to its claimed `is` type (e.g., `function isString(x: unknown): x is string { return x !== null; }` — compiles fine, is completely wrong) — a real, dangerous anti-pattern precisely because it looks and behaves like a normal, trusted narrowing mechanism everywhere it's used.
**Common mistakes.** Forgetting that assertion functions narrow the *rest of the current scope's control flow* after the call, not just within a conditional block — a distinct, sometimes-surprising narrowing shape compared to `if`-based type guards.
**Edge case.** A type guard can be an arrow function in a `const`. An **assertion function** can too, but only if the variable itself has an explicit type annotation: `const assertStr: (x: unknown) => asserts x is string = x => { … }`. With the annotation only on the arrow, calling it fails with TS2775 (`Assertions require every name in the call target to be declared with an explicit type annotation`), because control flow analysis needs to know about the assertion before types are inferred. A `function` declaration has no such problem.
**Performance.** Negligible — same cost class as ordinary narrowing.

### Interview Q&A — §13.3
- *Junior:* What does `function isString(x: unknown): x is string {...}` let you do that the same function annotated as `: boolean` doesn't?

  <details markdown="1">
  <summary>Answer</summary>

  When used in a conditional, the checker narrows the checked variable's type based on the function's `true`/`false` result, exactly as if you'd written the equivalent `typeof`/`instanceof` check inline. With an explicit `boolean` return type there's no narrowing, even if the body does the same check. (With *no* annotation, TypeScript 5.5+ can infer the predicate for simple one-expression functions.)

  </details>

- *Mid:* What's the practical difference between a user-defined type guard (`x is T`) and an assertion function (`asserts x is T`) in terms of where narrowing applies?

  <details markdown="1">
  <summary>Answer</summary>

  A type guard narrows within the branch where it's used as a condition (e.g., inside an `if`); an assertion function narrows the variable for the remainder of the *current control flow* after the call site (since the function either returns normally, meaning the assertion held, or throws, terminating that path) — no surrounding `if` is needed for the narrowing to take effect.

  </details>

- *Senior/FAANG:* Why are user-defined type guards considered a real, non-obvious unsoundness risk compared to built-in narrowing mechanisms like `typeof`?

  <details markdown="1">
  <summary>Answer</summary>

  The compiler independently, structurally verifies that `typeof x === "string"` genuinely corresponds to `x` being a `string` — it's sound by construction. A user-defined type guard's `x is T` return annotation is instead a **manual claim** the developer makes; the checker type-checks the function body on its own terms but does not verify that the body's actual logic is truly equivalent to "is this an instance of `T`" — an incorrectly implemented guard (e.g., checking the wrong condition, or a condition that happens to be true for other cases too) silently introduces real unsoundness that behaves, everywhere it's used, exactly like trusted, sound narrowing, making it a particularly dangerous class of bug to have slip into a codebase.

  </details>

---

## 13.4 Exhaustiveness Checking — Full Treatment

**Intuition.** Once you have a discriminated union (Ch. 2.9/5.4), exhaustiveness checking is the technique for making the compiler **prove** every variant is handled — turning "did we forget a case" from a runtime discovery into a compile-time guarantee, and critically, one that **stays** a guarantee as the union evolves.

**Technical explanation — the canonical pattern (revisited with full mechanism).**
```ts
type Shape =
  | { kind: "circle"; radius: number }
  | { kind: "square"; side: number }
  | { kind: "triangle"; base: number; height: number };

function area(shape: Shape): number {
  switch (shape.kind) {
    case "circle": return Math.PI * shape.radius ** 2;
    case "square": return shape.side ** 2;
    case "triangle": return 0.5 * shape.base * shape.height;
    default:
      const _exhaustive: never = shape;
      throw new Error(`Unhandled shape kind: ${(_exhaustive as Shape).kind}`);
  }
}
```

**Internal behavior — why this works precisely.** After the last handled `case`, CFA (§13.2) has narrowed `shape`'s type, along the path reaching `default`, by successively **removing** each already-checked discriminant value from the union (this is exactly the discriminant narrowing mechanism from Ch. 2.9, applied cumulatively across the `switch`'s cases) — if all three variants were handled, the type remaining at `default` is the empty union, `never`. Assigning `shape` (typed `never` at that point) to a variable explicitly annotated `never` succeeds *only* because there's genuinely nothing left it could be; if a new variant (`{ kind: "hexagon", ... }`) is added to `Shape` and forgotten in the `switch`, the type reaching `default` becomes `{ kind: "hexagon", ... }` (not `never`), and the assignment to the `never`-typed `_exhaustive` variable becomes a **compile error**, precisely and specifically flagging the missing case.

**Compiler behavior — alternative exhaustiveness idioms.**
```ts
function assertNever(x: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(x)}`);
}
// used as: default: return assertNever(shape);
```
A small reusable `assertNever` helper (rather than an inline `const _exhaustive: never = ...`) is a common, slightly more ergonomic real-world convention — same underlying mechanism, packaged as a one-line call at each exhaustiveness site instead of a repeated inline pattern.

**Real-world use cases.** Reducer functions (Redux-style action handling), state machine transition handlers, API response variant handling, AST/parser node visitors, form-field-type-specific rendering logic — anywhere a fixed, evolving set of variants must be handled completely and reliably as the codebase grows.

**Good practices.** Apply exhaustiveness checking to **every** `switch`/`if`-chain over a discriminated union in domain-critical code — the cost (one extra `default` case) is trivial relative to the value (guaranteed detection of unhandled-variant bugs at the moment a union grows, rather than discovering the gap in production).
**Bad practices.** Adding a "catch-all" `default` case that silently does something generic (e.g., `default: return 0;`) instead of the `never`-based exhaustiveness check — this defeats the entire purpose, since it makes an unhandled-variant bug compile silently and fail (or misbehave) only at runtime, exactly the failure mode exhaustiveness checking exists to prevent.
**Common mistakes.** Using `if/else if` chains without a final `else` that performs the same `never` check — `switch`-based exhaustiveness checking is the most commonly demonstrated form, but the identical technique applies equally to an `if/else if/.../else` chain's final `else` branch.
**Edge case.** The `never` check works with anything that narrows, not only a discriminant: a `string | number | Date` handled with `typeof` and `instanceof` also reaches `never`, and so does a plain literal union. For a union of *object* types, though, a discriminant is what makes it reliable. Without a tag you'd fall back to `"prop" in x`, which stops separating the variants as soon as two of them share that property.
**Performance.** Zero runtime cost (the `never`-typed branch is provably unreachable and can even be optimized away or left as defensive dead code); the compile-time cost is the same as ordinary discriminant narrowing across a `switch`, negligible.

### Interview Q&A — §13.4
- *Junior:* What does assigning a variable to a `never`-typed local variable inside a `switch`'s `default` case accomplish?

  <details markdown="1">
  <summary>Answer</summary>

  If every case of a discriminated union has genuinely been handled, the type remaining at `default` is `never` (nothing left it could be), so the assignment compiles; if a new union variant is added and its case is forgotten, the remaining type at `default` is no longer `never`, and the assignment becomes a compile error — precisely flagging the missing case.

  </details>

- *Mid:* Does exhaustiveness checking require a *discriminated* union (a shared literal tag property)?

  <details markdown="1">
  <summary>Answer</summary>

  No. It needs each check to remove members from the union, so that `never` is what remains. `typeof` does that for `string | number`, `instanceof` for classes, `===` for literal unions. For unions of plain object types a tag is the practical choice: a `switch` on it removes exactly one variant per case, while `"prop" in x` checks depend on which properties the variants happen to have and break when a new variant shares one.

  </details>

- *Senior:* Why is exhaustiveness checking considered a higher-leverage practice than a comprehensive runtime test suite covering every current union variant?

  <details markdown="1">
  <summary>Answer</summary>

  A test suite only verifies behavior for variants that exist and are tested for *today* — it provides no automatic protection when the union itself changes (a new variant added, an old one renamed) unless someone remembers to write a new test for it. Exhaustiveness checking is enforced by the compiler on every build, automatically, for every future change to the union — it converts "did we remember to update every switch statement when this type changed" from a process/discipline problem (relying on developers remembering, and code review catching lapses) into a structural guarantee the type system enforces unconditionally, which is strictly stronger and doesn't degrade as a codebase grows and changes hands across a team over time.

  </details>

**Coding challenge — capstone exercise**
```ts
type ApiResponse<T> =
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; message: string };

function render<T>(response: ApiResponse<T>, renderData: (data: T) => string): string {
  switch (response.status) {
    case "loading": return "Loading...";
    case "success": return renderData(response.data);
    case "error": return `Error: ${response.message}`;
    default:
      const _exhaustive: never = response;
      return _exhaustive;
  }
}
// Exercise: add a fourth variant { status: "cancelled" } to ApiResponse and observe
// the exact compile error that appears at the `never` assignment — then fix it.
```

---

## Practical Exercises — Chapter 13

1. **CFA trace-through:** Take a real function from a project with nested `if`/`else` and at least one reassignment, and manually annotate, at each line, what the checker's tracked type for each relevant variable is — then verify against actual editor tooltips.
2. **Closure-narrowing bug hunt:** Deliberately construct the "narrowing lost inside a closure" scenario from §13.2, observe the resulting error, then fix it two different ways (copy to a new `const`, re-narrow inside the closure).
3. **Build `assertNever`:** Write the reusable `assertNever` helper from §13.4 and retrofit it into at least two `switch` statements over discriminated unions in existing code, then deliberately add an unhandled variant to confirm it's caught.
4. **Unsound guard hunt:** Deliberately write an incorrect user-defined type guard (claims `x is string` but the body checks something else), demonstrate that it compiles without error, then show a concrete downstream bug it silently enables.
5. **Loop narrowing edge case:** Construct a small example where narrowing established at the top of a loop body does *not* reliably hold on a later iteration (due to an in-loop reassignment), and explain precisely why the checker is right to be conservative there.

---

**Next:** Chapter 14 — Architecture & Best Practices: API design, type-safe patterns, error handling, scaling TypeScript in large codebases.
