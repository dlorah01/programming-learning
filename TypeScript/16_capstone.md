---
layout: default
title: "Chapter 16 — Capstone: The Complete Mental Model & Mock Interview"
---
# Chapter 16 — Capstone: The Complete Mental Model & Mock Interview

## 16.1 The Complete Mental Model

Everything in this course reduces to a small number of load-bearing ideas. If you internalize these, you can derive almost everything else on the spot, even for questions you've never seen before.

```
┌──────────────────────────────────────────────────────────────────────────┐
│  0. FOUNDATION: TypeScript = JavaScript + a type-checking phase that      │
│     is fully erased before runtime (with rare, deliberate exceptions:     │
│     enums, namespaces-with-values, class fields, decorator metadata).     │
│     The compiler pipeline: Scan → Parse (AST) → Bind (Symbols) →          │
│     Check (types) → Emit (erase + downlevel). Checking and emitting are   │
│     independent — errors don't block output unless configured to.        │
└──────────────────────────────────────────────────────────────────────────┘
                                     │
        ┌────────────────────────────┼────────────────────────────┐
        ▼                            ▼                            ▼
┌───────────────┐          ┌──────────────────┐          ┌──────────────────┐
│ 1. THE TYPE    │          │ 2. ASSIGNABILITY  │          │ 3. INFERENCE &    │
│    UNIVERSE    │          │    (the master     │          │    NARROWING       │
│                │          │    relation)        │          │    (types change    │
│ every value's  │          │                     │          │    per program      │
│ type sits      │          │ structural, member- │          │    point via CFA)   │
│ between:       │          │ by-member           │          │                     │
│  unknown (top) │          │ comparison; width    │          │ bottom-up vs        │
│  and never     │          │ subtyping; governs    │          │ top-down/           │
│  (bottom)      │          │ EVERY function call,   │          │ contextual          │
│                │          │ assignment, return    │          │ inference;          │
│ literal types  │          │                       │          │ widening on         │
│ widen on       │          │ VARIANCE = how it     │          │ let/const;          │
│ let, stay      │          │ propagates through     │          │ narrowing via       │
│ narrow on      │          │ generics:              │          │ CFA (typeof,        │
│ const (unless  │          │  - covariant (return)  │          │ instanceof, in,     │
│ mutated)       │          │  - contravariant       │          │ discriminants,      │
│                │          │    (params, strict)     │          │ guards, asserts);   │
│ as const       │          │  - bivariant (methods,  │          │ exhaustiveness via   │
│ freezes deep   │          │    always, by design)   │          │ never                │
└───────┬────────┘          └──────────┬─────────────┘          └──────────┬──────────┘
        │                              │                                    │
        └──────────────┬────────────────┴──────────────┬────────────────────┘
                        ▼                                ▼
            ┌──────────────────────┐         ┌────────────────────────────┐
            │ 4. COMPOSITION         │         │ 5. TYPE-LEVEL PROGRAMMING    │
            │                        │         │                              │
            │ interface (mergeable,  │         │ keyof / typeof / indexed      │
            │ extends, checked       │         │ access = INTROSPECTION        │
            │ upfront) vs type       │         │ mapped types ([K in U])       │
            │ (closed, can alias      │         │   = TRANSFORMATION            │
            │ anything)               │         │ conditional types              │
            │                        │         │   (T extends U ? X : Y)        │
            │ & intersection          │         │   = BRANCHING (deferred        │
            │  (computed, can        │         │   until T is concrete)         │
            │  silently → never)      │         │ infer = PATTERN CAPTURE        │
            │ | union                │         │ distribution = implicit         │
            │  (only common-to-all    │         │   ITERATION over naked         │
            │  ops without narrowing) │         │   union type params            │
            │                        │         │ recursive types = LOOPING       │
            │ generics = type-level   │         │   (needs a base case)          │
            │ variables, linking      │         │ template literals =             │
            │ positions together      │         │   STRING-LEVEL computation      │
            └───────────┬────────────┘         └──────────────┬──────────────┘
                        │                                       │
                        └───────────────────┬───────────────────┘
                                             ▼
                              ┌────────────────────────────────┐
                              │ 6. EVERYTHING ELSE IS BUILT       │
                              │    FROM THESE SIX IDEAS:           │
                              │                                    │
                              │ • Every utility type (Ch.10) =      │
                              │   a named composition of #4 + #5    │
                              │ • Branded types (Ch.3/9) = #4's      │
                              │   intersection + an unsatisfiable    │
                              │   marker, faking nominal typing      │
                              │   atop a structural system (#2)      │
                              │ • Declaration merging (Ch.5/12) =    │
                              │   the BINDER combining multiple      │
                              │   declarations into one Symbol       │
                              │ • Modules/.d.ts (Ch.11) = how #0-5   │
                              │   cross file/package boundaries      │
                              │ • Frameworks (Ch.15) = #1-5 applied  │
                              │   to real domain problems            │
                              └────────────────────────────────┘
```

**The one-sentence version, if you only remember one thing:**
*TypeScript layers a structural, gradually-narrowable, fully-erased type system on top of JavaScript, where almost every advanced feature is one of six primitives (assignability, variance, inference/narrowing via control-flow analysis, composition via unions/intersections/generics, or type-level introspection/transformation/branching) combined in a new way — and the compiler is honest about being deliberately, documented-ly unsound in a handful of specific places for the sake of real-world JS ergonomics.*

**The "deliberately unsound" list — worth having memorized as a set:**
1. Array covariance (mutable `Cat[]` usable as `Animal[]`, Ch. 3.5–3.6)
2. Bivariant method parameters (Ch. 3.7) — always, regardless of `strictFunctionTypes`
3. Numeric enums accept any value typed `number` (out-of-range literals are rejected since 5.0, Ch. 2.6)
4. `any` breaks the entire subtype lattice on purpose (Ch. 2.1/3.4)
5. Excess property checking is a heuristic, bypassable via an intermediate variable (Ch. 2.3)
6. User-defined type guards are trusted, not verified (Ch. 13.3)
7. `as` assertions only require some overlap between the types, and check nothing at runtime (Ch. 3.4/14.1)

Knowing this list cold — and being able to explain *why* each exists (ergonomics vs. soundness tradeoff) rather than just that it exists — is a genuinely reliable signal of senior-level depth in an interview.

---

## 16.2 Full Mixed Mock Interview

Answer each out loud before opening its answer. Mix of levels, mixed order — like a real interview.

- *Q1 (Junior):* What's the difference between `interface` and `type` in one sentence?

  <details markdown="1">
  <summary>Answer</summary>

  `interface` supports declaration merging and is used for object/callable/constructable shapes; `type` can alias anything (unions, tuples, primitives, computed types) but can't be redeclared/merged.

  </details>

- *Q2 (Mid):* Why does `let x = 5` have type `number` but `const x = 5` has type `5`?

  <details markdown="1">
  <summary>Answer</summary>

  `let` allows reassignment, so TS widens to the general type to permit future compatible values; `const` guarantees the binding never changes, so the precise literal type is preserved.

  </details>

- *Q3 (Senior):* What does `Omit<A | B, "key">` do with the properties that only `A` or only `B` has, and why?

  <details markdown="1">
  <summary>Answer</summary>

  It drops them silently. `Omit` is implemented via `Pick<T, Exclude<keyof T, K>>`, and `keyof` on a union gives only the keys *common* to every member, so the result is one object type with the common keys minus `"key"`. If the discriminant was the only common key, you get `{}`, which accepts almost anything. Fix: `DistributiveOmit<T,K> = T extends unknown ? Omit<T,K> : never`, forcing distribution over each member first.

  </details>

- *Q4 (FAANG/tricky):* What does `Exclude<never, string>` evaluate to, and why?

  <details markdown="1">
  <summary>Answer</summary>

  `never` — a distributive conditional type applied to `never` (the empty union) distributes over zero members, so the result is the empty union (`never`) regardless of what the branches compute.

  </details>

- *Q5 (Junior):* Both `unknown` and `any` accept every value. What's the difference when you use the value?

  <details markdown="1">
  <summary>Answer</summary>

  `unknown` forces narrowing before any operation is allowed on the value; `any` disables checking entirely, silently allowing any operation, even unsafe ones.

  </details>

- *Q6 (Mid):* Why does a numeric `enum` produce real JavaScript at runtime, while an `interface` produces nothing?

  <details markdown="1">
  <summary>Answer</summary>

  Regular (non-`const`) enums compile to an actual runtime object with a bidirectional value↔name mapping, because that mapping is genuinely useful/expected JS behavior; interfaces are purely compile-time structural contracts with no runtime existence at all.

  </details>

- *Q7 (Senior):* A class method override with a narrower parameter type compiles under `strict: true`. Why doesn't `strictFunctionTypes` catch this?

  <details markdown="1">
  <summary>Answer</summary>

  `strictFunctionTypes` only applies sound, contravariant parameter checking to *standalone function types* (arrow-type aliases, function-typed properties) — method-shorthand signatures are deliberately, always checked bivariantly regardless of the flag, a documented ergonomics-over-soundness tradeoff for common OOP override patterns.

  </details>

- *Q8 (FAANG):* Trace through: why does this compile but crash at runtime?

  ```ts
  class Shelter { handle(a: Animal) {} }
  class CatShelter extends Shelter { handle(c: Cat) { c.meow(); } }
  const shelters: Shelter[] = [new CatShelter()];
  shelters[0].handle(new Dog());
  ```

  <details markdown="1">
  <summary>Answer</summary>

  Method bivariance (Q7) lets `CatShelter.handle` narrow its parameter to `Cat` without error. At runtime, `shelters[0]` is a real `CatShelter` instance; calling `.handle(new Dog())` through the `Shelter[]`-typed array invokes `CatShelter.handle` with an actual `Dog`, and `dog.meow()` doesn't exist — a `TypeError` at runtime, demonstrating the documented unsoundness concretely.

  </details>

- *Q9 (Junior):* What's the difference between `?:` (optional parameter) and `= value` (default parameter) inside the function body?

  <details markdown="1">
  <summary>Answer</summary>

  Inside the body, an optional parameter's type includes `undefined` (must be narrowed before use as the base type); a default parameter's type excludes `undefined`, because the compiler knows the default guarantees a value by the time the body executes.

  </details>

- *Q10 (Mid):* What does `keyof (A | B)` evaluate to, in terms of `keyof A` and `keyof B`?

  <details markdown="1">
  <summary>Answer</summary>

  `keyof A & keyof B` — the intersection, not the union — because only keys guaranteed to exist on every possible union member are safe to access without first narrowing to a specific member.

  </details>

- *Q11 (Senior):* Why is `readonly T[]` a "free" safety improvement to add to a function parameter?

  <details markdown="1">
  <summary>Answer</summary>

  A mutable `T[]` is freely assignable to a `readonly T[]`-typed parameter (arrays are covariant, and read-only access is always safe from a wider-capability type), so it costs callers nothing while compile-time-enforcing that the function won't mutate their array — pure upside with no downside for legitimate callers.

  </details>

- *Q12 (FAANG):* Implement `DeepReadonly<T>` and explain the one guard clause that prevents it from misbehaving on real-world data.

  <details markdown="1">
  <summary>Answer</summary>

  ```ts
  type DeepReadonly<T> = T extends Function ? T :
    T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
  ```

  Without the `T extends Function ? T : ...` guard, the recursion would try to treat function types as plain data objects to be mapped over, which is meaningless (functions don't have enumerable "properties" in the relevant sense) and can produce broken/nonsensical types; production-grade deep utilities also typically special-case `Date`, `Map`, `Set`, and other built-ins with the same reasoning.

  </details>

- *Q13 (Junior):* Does `tsc` still produce a `.js` file if there are type errors?

  <details markdown="1">
  <summary>Answer</summary>

  Yes, by default — unless `noEmitOnError: true` is set, type-checking and emitting are independent phases, and diagnostics don't block emit.

  </details>

- *Q14 (Mid):* Why can't a `static` method access a generic class's own instance type parameter `T`?

  <details markdown="1">
  <summary>Answer</summary>

  Static members belong to the class itself, independent of any specific instantiation — there's no concrete `T` bound for them to refer to, since `T` is only bound per-instance at construction time.

  </details>

- *Q15 (Senior):* You add `declare module "express" { interface Request { user?: User } }`. It compiles, but `req.user` still fails inside `app.get("/", (req, res) => …)`. Why?

  <details markdown="1">
  <summary>Answer</summary>

  Declaration merging (Ch. 5.2/11.5) is Symbol-based: you only extend the exact interface you name. `"express"` exports its own `Request`, which extends the one in `express-serve-static-core`, and route callbacks are typed with that second one. You changed a different Symbol. Augment the interface both extend: `declare global { namespace Express { interface Request { user?: User } } }`.

  </details>

- *Q16 (FAANG/tricky):* Why does `Function.prototype.bind`'s type definition need variadic tuple types rather than a plain `T[]` rest parameter?

  <details markdown="1">
  <summary>Answer</summary>

  `bind` must track exactly which specific parameter types are pre-filled (by the arguments passed to `bind` itself) and which remain, position by position, to compute the correctly-typed remaining function signature — collapsing all parameters into one unioned array type would destroy exactly the positional precision needed for that computation.

  </details>

- *Q17 (Junior):* What does the `?? ` nullish coalescing operator's presence in a codebase suggest about `strictNullChecks`?

  <details markdown="1">
  <summary>Answer</summary>

  It suggests `strictNullChecks` is likely enabled (or at least that the team cares about explicit null/undefined handling) — `??` is specifically useful for providing defaults only when a value is `null`/`undefined` (as opposed to `||`, which also triggers on other falsy values like `0` or `""`), a distinction that matters most when the type system is actually tracking nullability precisely.

  </details>

- *Q18 (Mid):* Why does `satisfies` preserve more type information than an equivalent type annotation?

  <details markdown="1">
  <summary>Answer</summary>

  An annotation (`const x: T = value`) makes `x`'s type *become* `T`, widening away any more specific literal/structural information the value's own bottom-up inference would have preserved; `satisfies` validates `value` against `T` (same error-catching power) but leaves `x`'s actual type as whatever was naturally inferred from `value` itself.

  </details>

- *Q19 (Senior):* Why is a `Result<T, E>` return type considered a stronger correctness guarantee than relying on `try`/`catch` with good documentation?

  <details markdown="1">
  <summary>Answer</summary>

  `Result<T,E>` makes the possibility of failure part of the function's *type signature*, and the union's structure forces callers to narrow before accessing the success value (Ch. 5.4/13.4) — the compiler enforces handling. A thrown exception is entirely invisible to the type system; nothing prevents a caller from simply forgetting to wrap a call in `try`/`catch`, and no compiler error results from that omission, no matter how well-documented the possible exception is.

  </details>

- *Q20 (FAANG, capstone):* Walk through, end to end, what happens when the compiler processes `const nums = [1, 2, 3].map(n => n * 2);` — name every stage/mechanism from this course that's involved.

  <details markdown="1">
  <summary>Answer</summary>

  **Scanner/Parser** (Ch. 1.3) tokenize and build the AST for the array literal, method call, and arrow function. **Binder** creates the Symbols for `nums` and `n` and links them to their scopes; it knows nothing about types. The **checker** does the rest. **Bottom-up inference** (Ch. 13.1) computes `[1,2,3]`'s type as `number[]`: array elements are mutable, so their literal types widen (Ch. 2.8). It then looks up `map` on `Array<number>`, declared in `lib.es5.d.ts`. **Contextual typing** (Ch. 4.1/13.1) pushes `Array<number>.map`'s callback parameter type down into the arrow function, typing `n` as `number` without explicit annotation. **Generic inference** (Ch. 6.1) resolves `map<U>`'s type parameter `U` from the callback's return type (`n * 2` → `number`), so `U = number`. The **checker** verifies the whole chain's assignability (Ch. 3.4) at each step. Finally `nums`'s inferred type is `number[]`, and the **emitter** (Ch. 1.3) strips all of this type information entirely, producing plain `[1, 2, 3].map(n => n * 2)` as the actual runtime JS.

  </details>

---

## 16.3 Closing: How to Keep Going

You now have the full conceptual map. From here, depth comes from **doing**, not reading further:
- Re-read a complex library's `.d.ts` file (React's, Express's, or a smaller focused library) and identify every mechanism from this course by name as you encounter it.
- Deliberately break things: remove a `strict` flag, weaken a type, introduce the "deliberately unsound" list's patterns on purpose, and observe exactly what stops being caught.
- Implement a small `Result<T,E>` or validation library from scratch, purely as a type-design exercise.
- Revisit Chapter 8/9 whenever you hit an unfamiliar library type definition full of `infer`/conditional types — it will now be legible instead of intimidating.

The roadmap file (`00_roadmap.md`) is fully checked off. This curriculum is complete — everything from "why does TypeScript exist" to tracing a single line of code through the entire compiler pipeline is now covered, cross-referenced, and drilled with interview material at every level.
