---
layout: default
title: "Chapter 3 — Functions"
---

# Chapter 3 — Functions

> Depends on: Ch.2 §2.2 (scope chain), §2.3 (hoisting).
> Feeds into: Ch.4 (methods are functions attached to objects), Ch.5 (classes are sugar over functions + prototypes), Ch.6 (callbacks/promises are just functions passed around).

---

## 3.1 Function Declarations vs. Function Expressions vs. Arrow Functions

**Intuitive version:** Three ways to write "a reusable block of code," each with different hoisting behavior, different `this` binding, and different intended uses.

**Formal version:**
```js
function declaration() {}           // Function Declaration — fully hoisted (Ch.2 §2.3)
const expr = function () {};         // Function Expression — not hoisted (var name is, value isn't)
const named = function inner() {};   // Named Function Expression — name only visible inside itself (useful for recursion/stack traces)
const arrow = () => {};              // Arrow Function — no own `this`, no own `arguments`, cannot be a constructor
```

**Why arrow functions exist (ES6):** the single biggest pain point in pre-ES6 JS was `this` losing its intended value inside callbacks (`setTimeout`, array methods, event handlers), forcing everyone to write `const self = this;` or `.bind(this)` everywhere. Arrow functions solve this by **not having their own `this` at all** — they lexically inherit it from the enclosing scope, exactly like a normal variable would.

```js
// Pre-ES6 pain:
function Timer() {
  this.seconds = 0;
  setInterval(function () {
    this.seconds++; // `this` is NOT the Timer here — browsers set it to `window` (even in strict mode), Node to its `Timeout` object
  }, 1000);
}

// Fixed with arrow:
function Timer() {
  this.seconds = 0;
  setInterval(() => {
    this.seconds++; // `this` is lexically inherited from Timer's `this` — correct
  }, 1000);
}
```

**Key differences table:**

| | Declaration | Expression | Arrow |
|---|---|---|---|
| Hoisted with body | Yes | No | No |
| Has own `this` | Yes (dynamic) | Yes (dynamic) | No (lexical) |
| Has own `arguments` | Yes | Yes | No |
| Usable as constructor (`new`) | Yes | Yes | No — throws |
| Has `prototype` property | Yes | Yes | No |

**When NOT to use arrow functions:** object methods that need `this` to refer to the object, and any function that needs to be a constructor or use `arguments`.
```js
const obj = {
  value: 42,
  getValue: () => this.value, // BUG: `this` is NOT obj — it's whatever enclosing scope has (often undefined/window)
  getValueCorrect() { return this.value; } // shorthand method — `this` correctly bound to obj at call time
};
```

**Interview questions:**
- *Beginner:* Name three ways to define a function in JS.

  <details markdown="1">
  <summary>Answer</summary>

  A function declaration (`function f() {}`), a function expression (`const f = function () {}`) and an arrow function (`const f = () => {}`).

  </details>

- *Mid:* Why do arrow functions not have their own `this`?

  <details markdown="1">
  <summary>Answer</summary>

  By design: they were added so callbacks would keep the surrounding `this`. An arrow function resolves `this` through the scope chain, like any other variable, so `call`, `apply` and `bind` can't change it.

  </details>

- *Senior/FAANG:* Given the `Timer` example above, explain exactly what `this` resolves to in the non-arrow version, in both non-strict and strict mode.

  <details markdown="1">
  <summary>Answer</summary>

  The callback is a regular function called by the timer, not as `timer.something()`, so `this` is never the `Timer` instance and `this.seconds++` updates the wrong object.

  By the default binding rule, `this` is the global object in sloppy mode and `undefined` in strict mode. There is a catch: real timers set `this` themselves. Browsers call the callback with `this` set to `window`, even in strict mode, and Node uses its `Timeout` object. An arrow function avoids all of it.

  </details>

---

## 3.2 `this` — the Most Misunderstood Keyword in JS

**Intuitive version:** `this` is not fixed by *where* a function is written (unlike scope) — it's determined by **how the function is called**. Same function, called differently, gets a different `this`. Arrow functions are the one exception (§3.1).

**Formal version — the 4 (5) binding rules, in precedence order:**

1. **`new` binding** — `new Foo()` — `this` is the newly created object.
2. **Explicit binding** — `fn.call(obj)`, `fn.apply(obj)`, `fn.bind(obj)()` — `this` is whatever you pass.
3. **Implicit binding** — `obj.method()` — `this` is `obj` (whatever is left of the dot at call time).
4. **Default binding** — plain `fn()` call — `this` is `undefined` in strict mode, or the global object in sloppy mode.
5. **Arrow functions** — ignore all of the above; inherit `this` lexically from the enclosing scope.

```js
function show() { console.log(this.name); }

const a = { name: "A", show };
const b = { name: "B", show };

a.show();               // "A" — implicit binding
b.show();                // "B" — implicit binding
const detached = a.show;
detached();               // undefined / TypeError (strict) — default binding, lost the object!
detached.call(b);         // "B" — explicit binding overrides
const bound = a.show.bind(b);
bound();                   // "B" — bind is permanent, cannot be overridden even by later .call()
```

**Classic real-world bug — losing `this` when passing a method as a callback:**
```js
class Counter {
  count = 0;
  increment() { this.count++; }
}
const c = new Counter();
button.addEventListener("click", c.increment); // BUG: called as plain fn, `this` is undefined
button.addEventListener("click", () => c.increment()); // fix: arrow preserves `this` via closure
button.addEventListener("click", c.increment.bind(c));  // fix: explicit bind
```

**Mental model:** `this` is like a pronoun ("I", "me") — its meaning depends entirely on who is speaking (how the function was invoked) at that moment, not where the sentence (function) was written. Arrow functions are the exception: they always refer back to whoever was speaking in the surrounding context, like an unchangeable quote.

**Interview questions:**
- *Beginner:* What determines the value of `this` in a regular function?

  <details markdown="1">
  <summary>Answer</summary>

  How the function is **called**, not where it is written: with `new`, with `call`/`apply`/`bind`, as `obj.method()`, or as a plain `fn()`.

  </details>

- *Mid:* Rank `new`, `bind`, implicit, and default binding by precedence and prove it with an example.

  <details markdown="1">
  <summary>Answer</summary>

  `new` > explicit (`bind`/`call`/`apply`) > implicit (`obj.method()`) > default (`fn()`).

  ```js
  function Show(name) { if (name) this.name = name; return this?.name; }
  const a = { name: "a", Show };
  const bound = Show.bind({ name: "bound" });

  console.log(a.Show());                       // "a": implicit
  console.log(a.Show.call({ name: "call" }));  // "call": explicit beats implicit
  console.log(bound.call(a));                  // "bound": bind can't be overridden by call
  console.log(new bound("new").name);          // "new": new beats bind
  ```

  </details>

- *Senior/FAANG:* Why does destructuring a method off an object (`const { method } = obj`) break `this`, and what are three ways to fix it?

  <details markdown="1">
  <summary>Answer</summary>

  It copies only the function reference. Calling `method()` afterwards has nothing to the left of a dot, so default binding applies. Fixes:

  1. Bind it: `const method = obj.method.bind(obj)`.
  2. Wrap the call: `() => obj.method()`.
  3. In a class, define it as an arrow-function field, so it captures `this` lexically.

  </details>

---

## 3.3 `call`, `apply`, `bind`

**Intuitive version:** Three tools for explicitly controlling what `this` a function runs with.

**Formal version:**
```js
fn.call(thisArg, arg1, arg2);     // invokes immediately, args listed individually
fn.apply(thisArg, [arg1, arg2]);  // invokes immediately, args as an array
const bound = fn.bind(thisArg, arg1); // returns a NEW function, permanently bound, not invoked yet
```

**Why they exist:** before arrow functions and classes, these were the primary mechanisms for explicit `this` control and for function borrowing (using one object's method on another object without copying code).

```js
function greet(greeting) { return `${greeting}, ${this.name}`; }
const person = { name: "Ana" };
greet.call(person, "Hi");     // "Hi, Ana"
greet.apply(person, ["Hi"]);  // "Hi, Ana"  (same, array form)
const greetAna = greet.bind(person);
greetAna("Hi");                 // "Hi, Ana"
```

**Real-world pattern — function borrowing:**
```js
function sum() {
  return Array.prototype.reduce.call(arguments, (a, b) => a + b, 0);
  // borrowing Array's reduce on the array-like `arguments` object
}
```

**Performance note:** `apply` with a spread of large arrays used to have call-stack-size limits and slight perf overhead vs `call`; in modern engines the difference is negligible for most code — don't over-optimize this without profiling.

**Interview questions:**
- *Beginner:* What's the difference between `call` and `apply`?

  <details markdown="1">
  <summary>Answer</summary>

  Both call the function immediately with the `this` you give. `call` takes the arguments one by one; `apply` takes them as an array.

  </details>

- *Mid:* Why does `bind` return a new function instead of invoking immediately?

  <details markdown="1">
  <summary>Answer</summary>

  It is meant for functions that will run **later**, such as callbacks and event handlers. It fixes `this`, and optionally some leading arguments, now; whoever receives the new function decides when to call it. For an immediate call you already have `call` and `apply`.

  </details>

- *Senior:* Implement your own `myBind` from scratch (classic FAANG live-coding question):
  ```js
  Function.prototype.myBind = function (thisArg, ...boundArgs) {
    const fn = this;
    return function (...args) {
      return fn.apply(thisArg, [...boundArgs, ...args]);
    };
  };
  ```

---

## 3.4 Closures

**Intuitive version:** A closure is a function that "remembers" the variables from the scope it was created in, even after that outer scope has finished executing. It's the scope chain (Ch.2 §2.2) made persistent.

**Formal version:** When a function is created, it retains a reference to its lexical environment. As long as any inner function still references an outer variable, that variable is kept alive in memory (not garbage collected) even after the outer function returns — this is a closure.

```js
function makeCounter() {
  let count = 0;              // this variable would normally die when makeCounter() returns
  return function () {
    count++;                   // but this returned function "closes over" it, keeping it alive
    return count;
  };
}
const counter = makeCounter();
counter(); // 1
counter(); // 2
counter(); // 3 — count persists between calls, private to this counter instance
```

**Why closures exist:** they're a direct, unavoidable consequence of lexical scoping (Ch.2) combined with functions being first-class values that can be returned/passed around. JS didn't "add" closures as a feature — they fall out naturally once you have first-class functions + lexical scope + garbage collection that respects live references.

**Real-world uses:** data privacy/encapsulation (before private class fields existed), memoization (Ch.11), currying (§3.6), event handler state, the module pattern, debounce/throttle implementations (Ch.11).

**Classic interview trap — closures in loops (same root cause as Ch.2's `var`/`let` example):**
```js
function attachHandlers() {
  const buttons = document.querySelectorAll("button");
  for (var i = 0; i < buttons.length; i++) {
    buttons[i].addEventListener("click", () => console.log(i));
  }
  // Every handler logs the SAME final value of i — one shared closure variable
}
// Fix: use `let` (new binding per iteration) or an IIFE to create a new scope per iteration
```

**Common misconception:** "closures copy the variable's value at creation time." False — closures capture a *live reference* to the variable, not a snapshot. This is exactly why the loop bug above happens.

**Memory implication (ties to Ch.7):** closures are a common source of memory leaks — if a long-lived closure holds a reference to a large object that's no longer needed, that object can't be garbage collected.

**Interview questions:**
- *Beginner:* What is a closure? Give a simple example.

  <details markdown="1">
  <summary>Answer</summary>

  A function together with the scope it was created in, so it can still use those variables after the outer function has returned.

  ```js
  function makeCounter() {
    let count = 0;
    return () => ++count;
  }
  const next = makeCounter();
  console.log(next(), next()); // 1 2
  ```

  </details>

- *Mid:* Why does the `var` loop example log the same number for every handler?

  <details markdown="1">
  <summary>Answer</summary>

  `var` creates one `i` for the whole function, and every handler closes over that same variable. By the time anyone clicks, the loop has finished and `i` equals `buttons.length`, so they all log that. `let` gives each iteration its own binding.

  </details>

- *Senior:* Do closures capture values or references? Prove it with code.

  <details markdown="1">
  <summary>Answer</summary>

  They capture the **variable itself**, not a snapshot of its value:

  ```js
  let x = 1;
  const read = () => x;
  x = 2;
  console.log(read()); // 2
  ```

  </details>

- *FAANG-style:* Implement a `once(fn)` function that ensures `fn` only ever runs one time, using a closure:
  ```js
  function once(fn) {
    let called = false, result;
    return (...args) => {
      if (!called) { called = true; result = fn(...args); }
      return result;
    };
  }
  ```

---

## 3.5 Higher-Order Functions & Callbacks

**Intuitive version:** A higher-order function (HOF) either takes a function as an argument, returns a function, or both. `map`, `filter`, `reduce`, `setTimeout`, and `addEventListener` are all HOFs.

**Formal version:** possible because functions are **first-class citizens** in JS — they can be assigned to variables, passed as arguments, returned from other functions, and stored in data structures, just like any other value.

```js
const double = x => x * 2;
const isEven = x => x % 2 === 0;

[1,2,3,4,5].map(double).filter(isEven); // [2, 4, 6, 8, 10] -> filter -> [2,4,6,8,10] all even actually
```

**`reduce` as the "universal" HOF (senior-level insight):** `map` and `filter` can both be implemented in terms of `reduce` — a favorite "prove you understand the abstraction" interview question:
```js
const map = (arr, fn) => arr.reduce((acc, x) => [...acc, fn(x)], []);
const filter = (arr, fn) => arr.reduce((acc, x) => fn(x) ? [...acc, x] : acc, []);
```

**Interview questions:**
- *Beginner:* What makes a function "higher-order"?

  <details markdown="1">
  <summary>Answer</summary>

  It takes a function as an argument, returns a function, or both. `map` takes one, and `debounce` does both.

  </details>

- *Mid:* Implement `Array.prototype.map` from scratch without using any built-in iteration method other than a loop.

  <details markdown="1">
  <summary>Answer</summary>

  ```js
  Array.prototype.myMap = function (fn, thisArg) {
    const result = new Array(this.length);
    for (let i = 0; i < this.length; i++) {
      if (i in this) result[i] = fn.call(thisArg, this[i], i, this); // skip holes, like map
    }
    return result;
  };
  console.log([1, 2, 3].myMap((x, i) => x * i)); // [0, 2, 6]
  ```

  Points to mention: the callback receives `(value, index, array)`, the original isn't changed, and holes are preserved.

  </details>

- *Senior:* Implement `filter` using only `reduce`.

  <details markdown="1">
  <summary>Answer</summary>

  ```js
  const filter = (arr, fn) =>
    arr.reduce((acc, x, i) => {
      if (fn(x, i, arr)) acc.push(x);
      return acc;
    }, []);
  console.log(filter([1, 2, 3, 4], x => x % 2 === 0)); // [2, 4]
  ```

  `push` keeps it O(n). The `[...acc, x]` version is shorter, but copies the accumulator at each match, which makes it O(n²).

  </details>

---

## 3.6 Currying, Partial Application, and Composition

**Intuitive version:** Currying transforms a function that takes multiple arguments into a sequence of functions that each take one argument. Partial application pre-fills *some* arguments now, leaving the rest for later. Composition chains functions so the output of one feeds into the next.

**Formal version:**
```js
// Normal
function add3(a, b, c) { return a + b + c; }

// Curried
const curriedAdd3 = a => b => c => a + b + c;
curriedAdd3(1)(2)(3); // 6

// Partial application (fixes some args, not necessarily one at a time)
function partial(fn, ...fixedArgs) {
  return (...rest) => fn(...fixedArgs, ...rest);
}
const add5 = partial(add3, 2, 3);
add5(10); // 15

// Generic curry (handles any arity)
function curry(fn) {
  return function curried(...args) {
    if (args.length >= fn.length) return fn(...args);
    return (...more) => curried(...args, ...more);
  };
}
```

**Why they exist / when to use:** currying enables clean function reuse and configuration — e.g., `const double = multiply(2)` reads like a specialized, reusable function rather than a generic one you re-supply arguments to every time. It's central to functional-programming-style JS (Ramda, lodash/fp, Redux middleware signatures like `store => next => action => {}` are curried functions).

**Composition:**
```js
const compose = (...fns) => x => fns.reduceRight((acc, fn) => fn(acc), x);
const pipe = (...fns) => x => fns.reduce((acc, fn) => fn(acc), x);

const shout = s => s.toUpperCase() + "!";
const exclaim = s => s + "!!!";
pipe(shout, exclaim)("hello"); // "HELLO!!!!"
```

**When NOT to use heavy currying:** in typical imperative/OOP codebases, over-currying hurts readability and debuggability for teams unfamiliar with FP style — use judiciously, not everywhere.

**Interview questions:**
- *Mid:* What's the difference between currying and partial application?

  <details markdown="1">
  <summary>Answer</summary>

  **Currying** turns `f(a, b, c)` into `f(a)(b)(c)`: a chain of one-argument functions. **Partial application** fixes some arguments now and returns one function that takes all the rest at once: `partial(f, a)(b, c)`.

  </details>

- *Senior:* Implement a generic `curry` that works for any function arity (shown above) — very common FAANG live-coding question.

  <details markdown="1">
  <summary>Answer</summary>

  The implementation is above. What to explain:

  - `fn.length` is the number of declared parameters, so it tells you when there are enough arguments.
  - Until then, each call returns a function that remembers the arguments so far, through a closure.
  - The limit: `fn.length` ignores rest parameters and anything from the first default value on, so those functions need an explicit arity.

  </details>

- *FAANG-style:* Implement `pipe`/`compose` and explain the difference in evaluation order between them.

  <details markdown="1">
  <summary>Answer</summary>

  ```js
  const pipe = (...fns) => x => fns.reduce((acc, fn) => fn(acc), x);
  const compose = (...fns) => x => fns.reduceRight((acc, fn) => fn(acc), x);
  const inc = n => n + 1, double = n => n * 2;
  console.log(pipe(inc, double)(3));    // 8: inc, then double
  console.log(compose(inc, double)(3)); // 7: double, then inc
  ```

  `pipe` runs left to right, in reading order. `compose` runs right to left, like the mathematical `f(g(x))`.

  </details>

---

## 3.7 Recursion

**Intuitive version:** A function that calls itself to break a problem into smaller identical subproblems, until a base case stops the recursion.

**Formal version:** every recursive call adds a new frame to the **call stack** (Ch.1 §1.7). Without a correctly reached base case, this grows unbounded → **"Maximum call stack size exceeded"** (stack overflow).

```js
function factorial(n) {
  if (n <= 1) return 1;       // base case
  return n * factorial(n - 1); // recursive case
}
```

**Tail Call Optimization (TCO) — important nuance:** the ES6 spec *requires* that tail-position calls in strict mode don't grow the stack, but **V8 has never shipped this** (Safari's JavaScriptCore has) — so in practice, deep recursion in Node/Chrome can still overflow the stack even in "tail call" form. Know this for interviews: it's a commonly cited "spec says X, but real engines do Y" gotcha.

```js
// "Tail-recursive" form — in strict mode the spec requires TCO here, but V8 does NOT do it
function factorialTCO(n, acc = 1) {
  if (n <= 1) return acc;
  return factorialTCO(n - 1, n * acc); // tail position, but still overflows in V8 for large n
}
```

**Interview questions:**
- *Beginner:* What is a base case and why is it required?

  <details markdown="1">
  <summary>Answer</summary>

  The input the function answers without calling itself. Without one that is actually reached, each call adds a stack frame until the stack overflows.

  </details>

- *Mid:* What causes "Maximum call stack size exceeded"?

  <details markdown="1">
  <summary>Answer</summary>

  Too many nested calls: each one adds a frame, and stack memory is limited. The usual causes are a missing or unreachable base case, functions that call each other forever, a getter that reads itself, or correct recursion over data that is simply too deep.

  </details>

- *Senior/FAANG:* Does V8 implement tail call optimization? What does that mean for writing deeply recursive code in production Node apps? (Answer: convert to iteration, or use trampolining, for anything with unbounded depth.)

---

## Practical exercises — Chapter 3

1. Predict the `this` value in each case, then verify:
   ```js
   const obj = {
     name: "X",
     regular: function () { return this.name; },
     arrow: () => this.name,
   };
   const { regular, arrow } = obj;
   console.log(obj.regular(), obj.arrow(), regular(), arrow());
   ```
2. **Debugging exercise:** a React-style class component has `this.handleClick` passed directly to an event listener and `this` is `undefined` inside it at runtime. Give two idiomatic fixes.
3. **Small challenge:** implement `debounce(fn, delay)` using a closure (preview of Ch.11, but the core mechanism is pure closures):
   ```js
   function debounce(fn, delay) {
     let timer;
     return (...args) => {
       clearTimeout(timer);
       timer = setTimeout(() => fn(...args), delay);
     };
   }
   ```
4. **Advanced challenge:** implement `curry` (as above) AND a `memoize(fn)` HOF that caches results by stringified arguments, then combine them: a curried, memoized `add(a)(b)(c)`.

---

**Next:** Chapter 4 — Objects & Prototypes (property descriptors, the prototype chain, `Object.create`, `Proxy`/`Reflect`). This is where "everything in JS is an object" gets its real mechanical explanation. Say **"next"** when ready.
