---
layout: default
title: "Lesson 07 — Selectors III: `:is()`, `:where()`, `:not()`, `:has()` and Selector Strategy"
---
# Lesson 07 — Selectors III: `:is()`, `:where()`, `:not()`, `:has()` and Selector Strategy

> Module 2 — Selectors and selector logic · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [06 — Pseudo-classes and Pseudo-elements](06_pseudo_classes_and_elements.md) · Next: Lesson 08 — Length Units and Viewport Units *(say `next`)*

**Prerequisites:** [Lesson 03](03_specificity_and_importance.md) (specificity, layers), [Lesson 05](05_selectors_basic_and_combinators.md) (combinators, subject), [Lesson 06](06_pseudo_classes_and_elements.md) (pseudo-classes).

---

## 0. Warm-up retrieval (answer before reading on)

1. Specificity of `a:not([href]):hover::before`? Of `li:nth-child(2n+1 of .item)`?
2. What can combinators **not** select, and which pseudo-class is introduced here to fix that?
3. Why is `a:hover, a:fancy-new-pseudo { … }` dangerous?
4. What does `:focus-within` match?
5. *(L03)* Why can an ID inside a selector list (`.a, #b { & .c {} }`) raise the specificity of nested rules?

(Answers: `(0,2,2)` and `(0,2,1)` · parents and previous siblings; `:has()` · one unknown selector invalidates the whole rule · an element that is focused or has a focused descendant · `&` behaves like `:is(.a, #b)`, which takes the most specific argument.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what `:is()`, `:where()`, `:not()` and `:has()` do, their **specificity** rules, and their **error-handling** (forgiving vs unforgiving) behavior.
2. Choose `:is()` vs `:where()` deliberately to **raise or neutralize** specificity.
3. Write correct negations (`:not(A, B)` vs `:not(A):not(B)` vs `:not(A B)`) and predict what they match.
4. Use `:has()` as a **parent, previous-sibling and conditional-state selector**, with relative selectors (`> x`, `+ x`, `~ x`), and know its restrictions.
5. Detect support with `@supports selector()` and design **progressive enhancement** around these selectors.
6. Reason about **selector performance** realistically (measure first) and apply a practical **selector strategy**: low specificity, small vocabulary, stable hooks.
7. Recognize and fix the common selector mistakes from Module 2.

---

## 2. Context and motivation

Before these selectors existed (2010s), CSS had three recurring pains:

1. **Repetition.** Grouping needed full repetition: `header a, nav a, footer a { … }` → `.card h1:hover, .card h2:hover, .card h3:hover`. Preprocessors (Sass) papered over it at build time.
2. **Specificity wars.** You couldn't write a selector that was both *convenient* and *easy to override* (Lesson 03).
3. **No upward/backward selection.** "Style the card **if it contains an image**", "style the label **if its input is invalid**", "lock page scroll **if a dialog is open**" all required JavaScript to toggle a class on an ancestor.

Selectors Level 4 added:

| Feature | Fixes |
|---|---|
| `:is()` | grouping without repetition (specificity = most specific argument) |
| `:where()` | grouping with **zero specificity** |
| `:not(<list>)` | negation of lists and complex selectors |
| `:has()` | **relational** selection: select by what an element contains or what follows it |

Support (verified at the time of writing, check current data for your audience): `:is()` and `:where()` shipped across engines in 2021 (Chrome 88, Firefox 82, Safari 14); `:has()` shipped in Safari 15.4, Chrome 105 and Firefox 121 and is Baseline across browsers since **December 2023**.

---

## 3. Conceptual explanation

### Four functions, two questions

```
                        Does it change which elements match?     Does it change specificity?
 :is(A, B)              groups  ("A or B")                       + the most specific argument
 :where(A, B)           groups  ("A or B")                       + ZERO
 :not(A, B)             negates ("neither A nor B")              + the most specific argument
 :has(R)                RELATES ("has something matching R")     + the most specific argument
```

- `:is()` and `:where()` are **identical in matching**, different in **priority**.
- `:not()` flips the condition but its **argument still counts** toward specificity.
- `:has()` is the only one of the four that looks **down/forward** from the subject (anchored at the element itself, looking at descendants or following siblings).

### Mental model for `:has()`

`:has()` flips the usual direction. A normal selector says "this element, **given** its ancestors/previous siblings". `.card:has(img)` says "this `.card`, **given** its descendants". The *subject is still `.card`*; the argument is a **test the subject must pass**, expressed as a *relative selector* anchored on the subject:

```
 .card:has(img)          → "a .card that contains an <img> somewhere inside"        (descendant, default)
 .card:has(> img)        → "…that has an <img> as a direct child"
 h2:has(+ p)             → "an h2 whose immediately-next sibling is a <p>"
 .item:has(~ .item.is-active) → "an item that has an active item somewhere after it"
```
Think of it as a **pass/fail test** that `.card` runs on its neighborhood.

---

## 4. Technical explanation

### 4.1 `:is(<forgiving-selector-list>)`

```css
:is(h1, h2, h3):hover { text-decoration: underline; }
/* ≡ h1:hover, h2:hover, h3:hover */

.card :is(h2, h3, .title) { margin-block: 0; }
/* ≡ .card h2, .card h3, .card .title */
```

- **Matching:** the element matches if it matches **any** selector in the list.
- **Specificity:** equal to the **most specific** argument (even if that argument doesn't match the element):

| Selector | Specificity |
|---|---|
| `:is(h1, h2)` | `(0,0,1)` |
| `:is(.a, #b)` | `(1,0,0)` |
| `.card :is(h2, #x)` | `(1,1,0)` |

- **Forgiving list:** an invalid or unsupported selector **inside** `:is()` is dropped individually; the rest still work. `:is(div, :nonsense, span)` behaves like `:is(div, span)`. An empty `:is()` matches nothing. (Contrast Lesson 01: a bad selector in a normal list kills the whole rule.)
- **Restrictions:** the arguments **cannot contain pseudo-elements** (`:is(a::before)` is invalid → dropped). Pseudo-elements go *outside*: `:is(h1, h2)::before`.
- **Nested selectors:** `&` in native CSS nesting is evaluated like `:is()` of the parent list (Lesson 03, Lesson 33).

### 4.2 `:where(<forgiving-selector-list>)`

Matches exactly like `:is()` but contributes **zero specificity**, regardless of its arguments:

```css
:where(.btn, .link, [role="button"]) { cursor: pointer; }   /* (0,0,0) */
.btn { cursor: default; }                                    /* (0,1,0): trivially overrides */
```

Its purpose is *writing styles that are easy to override*: resets, base styles, library defaults, "base layer" rules inside design systems. Combine with prefixes: `:where(.prose) a` is `(0,0,1)`; `.prose :where(a)` is `(0,1,0)`; `:where(.prose a)` is `(0,0,0)`. Where you put it determines how much specificity remains: choose **how much weight the surrounding context should keep**.

`:where()` vs `@layer` (Lesson 03): `:where()` neutralizes specificity inside a **selector** and is supported everywhere `:is()` is; `@layer` assigns **priority between groups** of rules. They compose: library CSS in a low layer *and* with `:where()` selectors gives overrides in two ways.

### 4.3 `:not(<complex-selector-list>)`

```css
a:not([href])                    { color: gray; }          /* anchors that aren't links */
li:not(:last-child)              { border-bottom: 1px solid #eee; }
button:not(:disabled):hover      { background: var(--hover); }
:not(.a, .b)                     { … }                      /* neither .a nor .b */
```

- Selectors Level 3 allowed only a **simple selector** inside `:not()`. Selectors Level 4 allows a **list of complex selectors**. All current evergreen engines support the Level 4 form; check your audience if you must support very old browsers.
- **Semantics:** `:not(A, B)` = `:not(A):not(B)` in *matching*: "not A and not B". But the **specificity differs**: `:not(.a, #b)` is `(1,0,0)` (most specific argument), while `:not(.a):not(#b)` is `(1,1,0)` (each `:not()` counts separately).
- **Complex arguments:** `:not(.a .b)` matches elements that are **not** "`.b` inside `.a`": e.g. every `.b` that isn't in an `.a`, **and every non-`.b` element**. People often expect "`.b` that isn't in `.a`", which is `.b:not(.a .b)`.
- **Not forgiving:** an invalid selector inside `:not()` invalidates the whole rule (Lesson 01). Use `@supports selector()` or separate rules when relying on new syntax inside `:not()`.
- `:not()` doesn't make a selector "cheaper"; it adds specificity from its argument. Prefer positive hooks (`.is-disabled` or `[aria-disabled]`) over long negation chains.

### 4.4 `:has(<relative-selector-list>)`

A **relative selector** begins with an optional combinator (`>`, `+`, `~`; default is descendant) and is evaluated **from the subject**.

```css
.card:has(img)                { grid-template-columns: 1fr 2fr; }     /* any descendant img */
.card:has(> img)              { … }                                   /* direct child */
h2:has(+ p)                   { margin-block-end: 0; }                /* heading followed by paragraph */
.item:has(~ .item:hover)      { transform: translateY(-4px); }        /* items BEFORE the hovered one */
.field:has(:user-invalid)     { --field-color: var(--danger); }       /* ancestor state from child state */
html:has(dialog:modal)        { overflow: hidden; }                   /* lock scroll when a modal is open */
```

**Rules:**

- **Specificity:** the most specific argument in its list (`a:has(> img)` is `(0,0,2)`; `.card:has(.badge.new)` is `(0,3,0)`).
- **Not forgiving:** an invalid relative selector invalidates the whole rule, and in a browser without `:has()` support **the entire rule is dropped**, unless it's inside a forgiving list such as `:is()`/`:where()`.
- **No nesting:** `:has()` cannot contain another `:has()`.
- **No pseudo-elements:** pseudo-elements are not valid inside `:has()` and cannot be the anchor.
- **Live:** like all selectors, `:has()` re-evaluates when the DOM or state changes (e.g. when a descendant gains focus or an `open` attribute appears).
- **Subject vs argument:** styles apply to the **anchor** (the element before `:has`), not to the matched descendant. To style the child, write another rule.
- **Shadow DOM:** `:has()` doesn't see across shadow boundaries (it can't look into another tree scope).
- **Combining with `:not()`:** `:not(:has(img))` ("has no image") ≠ `:has(:not(img))` ("has at least one descendant that isn't an image"). The second matches an element with `<img>` **and** other content.

### 4.5 Feature detection

```css
/* only the has-capable branch applies the enhanced layout; others keep the base layout */
.card { display: block; }
@supports selector(:has(img)) {
  .card:has(> img) { display: grid; grid-template-columns: 8rem 1fr; gap: 1rem; }
}
```
`@supports selector(...)` is widely supported. Remember that **a rule using an unsupported selector is simply dropped**; so for pure enhancement you don't even need `@supports`. Use it when you want an explicit *else* branch (`@supports not selector(:has(*))`) or must reset something in unsupported browsers.

### 4.6 Selector performance: what is true and what is folklore

- **Engines match right-to-left** and index rules by their rightmost simple selector (ID/class/tag/universal), so a rule like `.sidebar .menu a` is "find all `a`, then check ancestors". Most selectors are cheap.
- **What can hurt:** very large DOMs combined with **broad right-most selectors** (`*`, `.container *`, `[class*="x"]`), **many** descendant combinators on huge trees, and dynamic changes that **invalidate** lots of elements (e.g. toggling an attribute on `<html>` that many selectors depend on).
- **`:has()`:** historically the cost concern. Engines implemented targeted invalidation, and in typical use anchored on specific components (`.card:has(img)`), cost is small. Avoid patterns that make *every* element a potential anchor with broad descendant arguments (`*:has(*)`, `:root:has(.x .y .z)` attached to frequently-mutating DOM) without measuring. Chrome's own blog described performance work done before shipping; still, **measure on your page**.
- **Don't micro-optimize selectors** (BEM-vs-descendant benchmarks are mostly irrelevant). Prefer *clarity and low specificity*. Look at style recalculation in the Performance panel (Lesson 51) and, where available, DevTools' selector statistics, **before** changing selectors.

### 4.7 Selector strategy (principles you can apply to any codebase)

1. **Prefer a small vocabulary**: one class per component part; attributes for state/variants; structural selectors only for documented contracts.
2. **Budget specificity**: base/library rules at `(0,0,0)`–`(0,1,0)` via `:where()` and layers; component rules `(0,1,0)`; state/variants `(0,2,0)`; avoid IDs and `!important`.
3. **Match the unit of change**: if markup changes often, avoid structural coupling; if a pattern is a *contract* (list → items), structural selectors are fine.
4. **Select by semantics** when possible: `[aria-*]`, `:disabled`, `:checked`, `:user-invalid`, `:has()` of a semantic condition rather than a styling class set by JS.
5. **Make overrides cheap**: `:where()` for defaults; custom-property hooks; layers.
6. **Write for readers**: `.card:has(> img)` reads as intent; `.card > div:first-child + div ~ span` does not.
7. **Progressive enhancement:** treat `:has()`, `of S`, `:user-invalid` as enhancements with sane baselines.

---

## 5. Syntax and examples

### Example A: Design-system base layer with `:where()` (React/Next/Angular agnostic)

```css
@layer base {
  :where(h1, h2, h3, h4, h5, h6) { margin-block: 0 .5em; line-height: 1.2; text-wrap: balance; }
  :where(ul, ol)                  { padding-inline-start: 1.25em; }
  :where(a:any-link)              { color: var(--link); text-decoration-thickness: .08em; }
  :where(button, [role="button"]) { cursor: pointer; }
}
/* Any component can override with a single class, no specificity fight. */
.nav__link { text-decoration: none; }
```

### Example B: Card layout that adapts to content with `:has()`

```html
<article class="card"><img src="x.jpg" alt=""><div><h3>Title</h3><p>Body</p></div></article>
<article class="card"><div><h3>Text only</h3><p>Body</p></div></article>
```
```css
.card                    { display: grid; gap: 1rem; padding: 1rem; border: 1px solid var(--border); }
.card:has(> img)         { grid-template-columns: minmax(6rem, 1fr) 3fr; }       /* media card */
.card:not(:has(> img))   { padding-block: 1.5rem; }                              /* text card */
```
Previously: the server/React component added `card--with-media`. Now the DOM *is* the state, so a content change can't desync the class.

### Example C: Form field validity at the wrapper level

```css
.field                         { --c: var(--border); }
.field:has(:user-invalid)      { --c: var(--danger); }
.field:has(:focus-visible)     { --c: var(--focus-ring); }
.field :is(input, select, textarea) { border: 1px solid var(--c); }
.field:has(:user-invalid) .error { display: block; }
.field:not(:has(:user-invalid)) .error { display: none; }
```
This replaces `isInvalid`/`touched` class plumbing in React/Angular for **presentation**; keep `aria-invalid`/`aria-describedby` for assistive technology (Lesson 06).

### Example D: Page-level state from a component (scroll lock, theme)

```css
html:has(dialog:modal)           { overflow: hidden; }                         /* no JS to toggle body class */
html:has(#theme-dark:checked)    { color-scheme: dark; }                       /* pure-CSS theme toggle */
```
In SSR frameworks (Next.js) this avoids hydration-time class mismatches, because the state lives in the DOM/CSS, not in React state used to produce class names. Verify support for `:modal` (newer) or use `dialog[open]`.

### Example E: The "dock/neighbor" effect (previous sibling)

```css
.dock > .item                 { transition: transform .15s; }
.dock > .item:hover           { transform: scale(1.4); }
.dock > .item:has(+ .item:hover),
.dock > .item:hover + .item   { transform: scale(1.2); }      /* neighbors before and after */
```
`:has(+ …)` is what enables the **previous**-sibling half.

### Example F: Negation pitfalls

```html
<div class="a"><p class="b">in a</p></div>
<p class="b">outside</p>
<p>plain</p>
```
```css
:not(.a .b)       { outline: 1px solid red; }   /* matches EVERYTHING except the first p.b (inside .a): incl. html, body, div.a, the outside p.b, plain p */
.b:not(.a .b)     { outline: 1px solid red; }   /* just the .b NOT inside .a → "outside" */
```

### Example G: Specificity bookkeeping

```css
.btn:is(:hover, :focus-visible):not(:disabled) { … }   /* .btn (0,1,0) + :is arg (0,1,0) + :not arg (0,1,0) = (0,3,0) */
:where(.btn):is(:hover, :focus-visible)        { … }   /* (0,0,0)+(0,1,0) = (0,1,0) */
```
Using `:is(:hover, :focus-visible)` removes repetition but each branch still contributes at most one pseudo-class level.

### Example H: Frameworks

- **Tailwind** exposes `has-[…]` and `group-has-[…]` variants wrapping `:has()`; they produce the same selectors, with the same support constraints.
- **Angular emulated encapsulation** rewrites compounds with component attributes. A `:has()` argument that targets elements from a **child component** follows the same attribute-matching constraints as descendant selectors (Lesson 05); inspect the compiled selector in DevTools.
- **CSS Modules:** `:global()`/hashing apply to class names inside `:has()`/`:is()` arguments as usual; check your build output.

---

## 6. Step-by-step behavior

### 6.1 How the browser decides `.card:has(> img)` for two cards

For each `<article class="card">` the engine:

1. Matches the **anchor** compound `.card`.
2. Evaluates the relative selector `> img` **with the card as the anchor**: look at the card's **children**; does any child match `img`?
3. Card 1: yes → the rule applies. Card 2: no → the rule doesn't.
4. **Invalidation:** if JavaScript inserts an `<img>` into card 2 later, the engine re-evaluates card 2 (and only elements whose `:has()` could be affected) and applies the rule. No JS class toggling needed.

### 6.2 How `:is()` specificity is computed

For `.card :is(h2, #x)`:

1. `.card` → `(0,1,0)`.
2. `:is(h2, #x)` → most specific argument among `h2` `(0,0,1)` and `#x` `(1,0,0)` → `(1,0,0)`.
3. Total → `(1,1,0)`, even for an `<h2>` that doesn't have `#x`.

Lesson: **don't mix a "heavy" selector into an `:is()` list** just to save lines; split it out or use `:where()` for the light ones.

---

## 7. Visual demonstration

```
                    matches...            specificity added
 :is(a, #b)         a OR #b               (1,0,0)   ← max
 :where(a, #b)      a OR #b               (0,0,0)   ← zero
 :not(a, #b)        neither a nor #b      (1,0,0)   ← max
 :has(> img, #x)    contains such         (1,0,0)   ← max of (0,0,1) and (1,0,0)

 .card:has(> img)        ┌ .card ────────────────┐      subject = .card
                         │ ┌ img ┐ …children…     │      test: "do I have a child img?"
                         └─┴─────┴───────────────┘

 h2:has(+ p)    [h2] [p]   → h2 passes (next sibling is p)
 h2:has(+ p)    [h2] [div] [p] → fails (+ means immediately next)

 forgiving vs not:
   :is(div, :nonsense, span)   → works as :is(div, span)      (forgiving)
   :not(div, :nonsense)        → whole rule invalid           (not forgiving)
   :has(:nonsense)             → whole rule invalid           (not forgiving)
```

---

## 8. Real-world applications

- **SaaS dashboards:** `.panel:has(.empty-state)` hides toolbar buttons; `tr:has(input:checked)` highlights selected rows; `.sidebar:has(.collapsed)` adjusts layout.
- **Forms:** wrapper-level validation styling (`.field:has(:user-invalid)`), required markers (`label:has(+ input:required)::after`), grouping `:is(input, select, textarea)`.
- **E-commerce:** product cards with/without badges, media, or sale price (`.card:has(.price--sale)`), sticky CTA bars that appear only if the cart has items (`body:has(.cart-item)`).
- **Design systems:** `:where()` for base/reset styles and "low-priority" defaults; `:is()` for grouped states; `:has()` for slot-aware layouts ("if the card has a `footer` slot").
- **Content sites:** CMS-authored HTML: `.prose :is(h2, h3):has(+ p)`, figure layouts `figure:has(figcaption)`.
- **Page-level state:** dialogs/menus/sidebars toggling scroll lock and layout via `html:has(...)`.
- **Dark mode/theming:** pure-CSS toggles with `:has(#toggle:checked)` (with the caveat that persistence needs JS/storage).

---

## 9. Alternatives and trade-offs

| Need | Modern selector | Alternative | Trade-off |
|---|---|---|---|
| Group selectors | `:is()` | Repeat selectors / Sass nesting | `:is()` is native and runtime-visible; specificity gotcha (max arg) |
| Low-priority defaults | `:where()` | `@layer`, single-class selectors | `:where()` works inside a layer or without; layers give group priority; use both |
| Parent state | `:has()` | JS class toggle; `:focus-within` | `:has()` is declarative and robust; `:focus-within` is simpler/cheaper for focus only; JS needed where `:has()` can't express state |
| Previous sibling | `:has(+ x)` | restructure DOM/JS | `:has()` is easiest; check support |
| "Everything except" | `:not()` | positive class | `:not()` chains grow brittle; positive hooks are clearer |
| Form validity at wrapper | `:has(:user-invalid)` | ARIA + JS state | CSS-only is simple; assistive tech still needs ARIA |
| Conditional layout by content | `:has()` | Container queries / component variants | `:has()` reacts to *content*; container queries react to *size*; variants are explicit but need plumbing |

---

## 10. Common mistakes and misconceptions

1. Treating `:is()`/`:where()` as equivalent: they differ in **specificity**.
2. Putting an ID in an `:is()` list and unintentionally raising specificity.
3. Assuming `:not(.a, .b)` has the same specificity as `:not(.a):not(.b)`.
4. Writing `:not(.a .b)` and expecting "`.b` not in `.a`".
5. Expecting forgiving behavior in `:not()` or `:has()` (they're **not** forgiving).
6. Putting pseudo-elements inside `:is()`, `:where()`, `:has()` or `:not()`.
7. Nesting `:has()` in `:has()`.
8. Confusing `:not(:has(x))` with `:has(:not(x))`.
9. Styling the *argument* instead of the *anchor* (`.card:has(img)` styles `.card`, not the `img`).
10. Using `*:has(...)`/very broad anchors without measuring.
11. Assuming `:has()` crosses shadow DOM boundaries.
12. Assuming `:has()` is "JS-free state management": for accessibility (ARIA) you still need attributes.
13. Using `:where()` for styles that *should* be hard to override (it makes them easy to override).
14. Piling up negations (`:not(:first-child):not(:last-child):not(.x)`) instead of a positive hook.
15. Prematurely "optimizing" selectors for speed without profiling.
16. Not providing a baseline when relying on newer selectors.

---

## 11. Debugging techniques

1. **Test matching quickly:** `document.querySelectorAll('.card:has(> img)')`, `$0.matches('.card:has(> img)')`. `querySelector` throws on invalid selectors, which also reveals typos.
2. **Check support:** `CSS.supports('selector(:has(*))')` in the console.
3. **Rule missing from Styles?** An unsupported/invalid selector (or unforgiving context) dropped the rule; check for `:has()` in unsupported browsers or an invalid argument inside `:not()`.
4. **Specificity audit:** write out `(A,B,C)` using the most-specific-argument rule; DevTools shows which rule wins; a tooltip on the selector in recent Chrome versions may show specificity (UI varies by version).
5. **Which part of `:is()` matched?** Test each argument separately with `matches()`.
6. **Performance:** use the Performance panel → *Recalculate Style* durations (Lesson 51); toggle suspected selectors off to compare. Selector statistics (opt-in in Chrome's Performance settings) list the slowest selectors where available.
7. **Layers/specificity interplay:** use the Styles pane's layer labels.
8. **State-driven `:has()`:** force states in DevTools (`:hov`) to see wrapper effects.

---

## 12. Best practices

- Use **`:where()`** for resets, base styles and library defaults; **`:is()`** for grouping where the heaviest member's specificity is acceptable.
- Never include IDs in `:is()`/`:not()`/`:has()` arguments unless you intend that weight.
- Prefer **positive, semantic hooks** (`[aria-*]`, `:disabled`, `:user-invalid`) to chains of `:not()`.
- Anchor `:has()` on **specific components**, with **narrow arguments** (`> img`, `+ .x`); avoid global anchors with deep descendant arguments unless measured.
- Always provide a **sensible baseline** where `:has()` is purely an enhancement; use `@supports selector()` for explicit fallbacks.
- Keep ARIA state in markup for assistive tech even when `:has()` can drive visuals.
- Keep selectors **short**, readable and aligned with component APIs; document structural contracts.
- Profile before optimizing selectors.

---

## 13. Exercises

**E1: Specificity.** Compute `(A,B,C)`: `:is(h1, #title) span` · `:where(#a) .b` · `:not(.a, #b)` · `:not(.a):not(#b)` · `a:has(> img)` · `.card:has(.badge.new)` · `h2:has(+ p, #x)` · `li:is(:first-child, :last-child)` · `:root:has(dialog[open])` · `button:is(:hover, :focus-visible):not(:disabled)`.

**E2: Forgiving or not?** In a browser that does **not** support `:has()` but supports `:is()`, what happens to each rule?
(a) `.a, .b:has(img) { color: red }` (b) `:is(.a, .b:has(img)) { color: red }` (c) `.a:not(:fancy) { color: red }` (d) `:where(.a, :fancy) { color: red }` (e) `.a:has(img) { color: red }` inside `@supports selector(:has(*)) { … }`.

**E3: Write the selector.**
a) A `.card` that contains an `<img>` (anywhere), and one that has it as a direct child.
b) A `.field` wrapper whose input has been interacted with and is invalid.
c) A heading `h2` immediately followed by a `p`.
d) The `.item` **before** the hovered `.item`.
e) Lock scrolling on the page while a modal dialog is open (two variants: modern and `[open]`-based).
f) External links (`https://`) not pointing to `example.com`.
g) All `li` except the last.
h) A zero-specificity rule giving every heading inside `article` a margin reset.
i) A `.grid` that has exactly one direct child; a `.grid` with 4 or more direct children.
j) A `label` whose next sibling is a required input.

**E4: Negation semantics.** For `<p class="a">`, `<p class="b">`, `<p class="a b">`, `<p>`: which match `:not(.a, .b)`, `p:not(.a):not(.b)`, `p:not(.a .b)`? Then for `<div class="a"><p class="b"></p></div>` and `<p class="b"></p>`, which `p` match `p:not(.a .b)` and `.b:not(.a .b)`?

**E5: `:not(:has())` vs `:has(:not())`.** For cards `A = [img, p]` and `B = [h2, p]`: which cards match `.card:not(:has(img))`? `.card:has(:not(img))`? Explain.

**E6: Refactor.** Reduce the specificity and repetition (target: every selector at most `(0,1,0)` for base styles, `(0,2,0)` for state):
```css
div.page div.content div.sidebar ul.menu li.item a.link { color: #333 }
div.page div.content div.sidebar ul.menu li.item a.link:hover { color: #000 }
div.page div.content div.sidebar ul.menu li.item.active a.link { font-weight: bold }
.page h1, .page h2, .page h3, .page h4 { margin: 0 }
```
Explain what you changed in the markup contract.

**E7: Code review.**
```css
:is(#nav, .menu) a { color: red }
li:not(:last-child):not(:first-child):not(.x) { margin: 0 }
.card:has(*) { padding: 1rem }
*:has(> .tooltip) { position: relative }
.field:has(:has(input:invalid)) { color: red }
:where(.btn:hover) { background: blue }
a:not(::before) { color: red }
```

**E8: Interleaving (L03/L05/L06).** (a) `a:link` vs `:where(.nav) a:link`: which wins on an unvisited link in `.nav` and what are the specificities? (b) You want library link styles to be trivially overridable by any class: rewrite `.lib a:any-link { … }`. (c) Why does `:focus-within` often beat `:has(:focus)` for focus highlighting?

**E9: Progressive enhancement.** Write a `.card` layout with a media variant using `:has()`, with a baseline that works in browsers without support and an explicit `@supports not` branch that adds a modifier class fallback note.

**E10: Design.** For a `Layout` component with optional `<aside>` and optional `<header>` slots, write the CSS grid so that the template columns/areas change based on which slots exist, using only `:has()`, no JS and no modifier classes. State your baseline.

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** `:is(h1,#title) span` → `(1,0,1)` · `:where(#a) .b` → `(0,1,0)` · `:not(.a, #b)` → `(1,0,0)` · `:not(.a):not(#b)` → `(1,1,0)` · `a:has(> img)` → `(0,0,2)` · `.card:has(.badge.new)` → `(0,3,0)` · `h2:has(+ p, #x)` → `(1,0,1)` (max of `(0,0,1)` and `(1,0,0)`, plus `h2`) · `li:is(:first-child, :last-child)` → `(0,1,1)` · `:root:has(dialog[open])` → `(0,2,1)` (`:root` + `dialog[open]` = `(0,1,1)`) · `button:is(:hover, :focus-visible):not(:disabled)` → `(0,2,1)`.
- **E2:** (a) Entire rule dropped (not a forgiving list: `.b:has(img)` unsupported invalidates it, including `.a`). (b) `:is()` is forgiving: `.b:has(img)` is dropped, `.a` still matches → `.a` becomes red. (c) `:not()` isn't forgiving, so the whole rule is invalid. (d) forgiving: `.a` works. (e) Not applied (the `@supports` is false), harmless.
- **E3:** a) `.card:has(img)` and `.card:has(> img)` · b) `.field:has(:user-invalid)` (or `.field:has([aria-invalid="true"])`) · c) `h2:has(+ p)` · d) `.item:has(+ .item:hover)` · e) `html:has(dialog:modal)` and `html:has(dialog[open])` · f) `a[href^="https://"]:not([href*="example.com"])` · g) `li:not(:last-child)` · h) `:where(article h1, article h2, article h3, article h4, article h5, article h6) { margin: 0 }` · i) `.grid:has(> :only-child)` and `.grid:has(> :nth-child(4))` · j) `label:has(+ input:required)`.
- **E4:** `:not(.a, .b)` and `p:not(.a):not(.b)`: only the plain `<p>`. `p:not(.a .b)`: all four `<p>` in the first group (none is inside `.a`). In the second group: the `p.b` inside `div.a` does **not** match; the outside `p.b` does. `.b:not(.a .b)`: only the outside `p.b`.
- **E5:** `.card:not(:has(img))` → B only. `.card:has(:not(img))` → both A and B (A has `p`, which is not an `img`). Different questions: "contains no image" vs "contains something that isn't an image".
- **E6 (one answer):** give the elements stable hooks: `.menu__link { color: #333 }` `(0,1,0)`; `.menu__link:hover { color: #000 }` `(0,2,0)`; `.menu__item[aria-current="page"] .menu__link` → better `.menu__link[aria-current="page"] { font-weight: 700 }`; headings: `:where(.page) :is(h1, h2, h3, h4) { margin: 0 }` or `:where(.page h1, .page h2, .page h3, .page h4) { margin: 0 }`. Markup contract: the link carries `aria-current="page"` rather than a parent `.active`.
- **E7:** `:is(#nav, .menu) a` → ID weight `(1,0,1)` for both branches; split or use a class. Chained `:not`s: use a positive class/attribute. `.card:has(*)` is true for any card with any child; pointless. `*:has(> .tooltip)`: a broad anchor; anchor at a class/attribute instead. `:has(:has())` invalid (no nesting) → whole rule dropped. `:where(.btn:hover)` zero-weight hover is almost never what you want for component styling (maybe okay for a *base layer*; document). `:not(::before)` invalid: pseudo-elements aren't allowed inside `:not()`.
- **E8:** (a) `a:link` `(0,1,1)` vs `:where(.nav) a:link` `(0,1,1)` (`:where` adds 0): tie → source order decides. (b) `:where(.lib) a:any-link { … }` → `(0,1,1)`: `:any-link` adds one class-level; or `.lib :where(a:any-link)` → `(0,1,0)`; or `:where(.lib a:any-link)` → `(0,0,0)`. Pick by how much weight you want. (c) `:focus-within` is built for this, simpler and cheaper; `:has(:focus)` can also express "descendant focused" but is more general and heavier; also `:has(:focus-visible)` is the only way to get "descendant has *visible* focus".
- **E9 (sample):**
  ```css
  .card { display: block; }
  .card > img { inline-size: 100%; }
  @supports selector(:has(img)) {
    .card:has(> img) { display: grid; grid-template-columns: 8rem 1fr; gap: 1rem; }
    .card:has(> img) > img { inline-size: 100%; }
  }
  @supports not selector(:has(img)) {
    /* fallback: components add .card--media when they know an image is present */
    .card--media { display: grid; grid-template-columns: 8rem 1fr; gap: 1rem; }
  }
  ```
- **E10 (sample):**
  ```css
  .layout { display: grid; grid-template-areas: "main"; gap: 1rem; }
  .layout > header { grid-area: header; }
  .layout > aside  { grid-area: aside; }
  .layout > main   { grid-area: main; }
  .layout:has(> header)                 { grid-template-areas: "header" "main"; }
  .layout:has(> aside)                  { grid-template-columns: 16rem 1fr; grid-template-areas: "aside main"; }
  .layout:has(> header):has(> aside)    { grid-template-areas: "header header" "aside main"; }
  ```
  Baseline (no `:has()`): a single column of stacked content (`main` only); the areas are only referenced when present. The combined rule is `(0,1,2)` (`.layout` plus two `:has()` arguments of `(0,0,1)` each), which beats `.layout:has(> header)` `(0,1,1)` and `.layout:has(> aside)` `(0,1,1)` by specificity, so its position doesn't matter.
</details>

---

## 14. Active recall (without looking)

1. Difference between `:is()` and `:where()`?
2. Specificity of `:not(.a, #b)` vs `:not(.a):not(#b)`?
3. Which of `:is`, `:where`, `:not`, `:has` are forgiving?
4. What does `:has()` accept as an argument? What can't it contain?
5. What is the "subject" in `.card:has(> img)`?
6. `:not(:has(x))` vs `:has(:not(x))`?
7. How do you feature-detect `:has()`?
8. What happens in a browser without `:has()` support to a rule that uses it?
9. Name three real uses of `:has()` that previously needed JS.
10. What actually makes selectors slow? What's folklore?
11. *(L06)* `:focus` vs `:focus-visible` vs `:focus-within`?
12. *(L05)* What can combinators not select?

*(Re-asked in Review R02 and in Lesson 33 (nesting).)*

---

## 15. Interview preparation

**Q1. `:is()` vs `:where()`?**
*Model answer:* Same matching (any of the list), but `:is()` takes the specificity of its most specific argument, whereas `:where()` is always zero. Use `:where()` for resets/library defaults that must be trivially overridable; `:is()` when grouping within normal component styling, being aware of the max-argument rule.

**Q2. What is `:has()` and why was it hard to ship?**
*Model answer:* A relational pseudo-class matching an element if a relative selector (descendant, child, next/subsequent sibling) matches from it. It enables parent and previous-sibling selection. It was hard because selector matching and invalidation engines were built around right-to-left, ancestor-based matching; supporting upward/forward dependencies without making DOM updates expensive required new invalidation strategies. It has been available across all major engines since December 2023.

**Q3. What are forgiving selector lists?**
*Model answer:* In `:is()` and `:where()`, an invalid argument is dropped without invalidating the rest, allowing graceful degradation. `:not()` and `:has()` use normal (unforgiving) parsing, as do ordinary selector lists, so an unsupported selector invalidates the whole rule.

**Q4. How do you write a selector to style a card differently when it contains an image, safely in browsers that lack `:has()`?**
*Model answer:* `.card:has(> img) { … }` as an enhancement; the baseline layout works without it, and if needed `@supports not selector(:has(*))` provides a class-based fallback.

**Q5. Do selectors affect performance?**
*Model answer:* Rarely in practice. Engines match right to left with indexing, so the rightmost selector matters; broad universal/attribute-substring selectors on huge DOMs and expensive invalidations (toggling attributes on `<html>`) can hurt. Measure with the Performance panel/selector stats before changing anything; prefer clarity and low specificity.

**Q6. (Senior) Design a selector strategy for a large design system consumed by many teams.**
*Model answer:* Component-scoped classes (or CSS Modules) as the primary hook; `data-*`/ARIA attributes for variants and state; flat selectors at `(0,1,0)`–`(0,2,0)`; library base styles in a low layer using `:where()`; cascade layers for priority between reset/tokens/base/components/utilities/overrides; `:has()` for content-driven layout where baseline is acceptable; custom-property hooks for theming; lint rules for IDs, depth, `!important` and max specificity; and documented structural contracts.

**Q7. `:not(.a .b)` — what does it match?**
*Model answer:* Every element that is **not** a `.b` inside an `.a`, including all elements that aren't `.b` at all. To get "`.b` not inside `.a`" write `.b:not(.a .b)`.

---

## 16. Key takeaways

- `:is()` = group (max specificity, forgiving); `:where()` = group (zero specificity, forgiving); `:not(list)` = negate (max specificity, not forgiving); `:has(relative list)` = relate (max specificity, not forgiving, no nesting, no pseudo-elements).
- `:has()` makes **parent and previous-sibling** selection possible; the **anchor** (subject) is styled, the argument is a test.
- Use **`:where()`** for overridable defaults and **layers** for group priority; both keep specificity low.
- Avoid ID/heavy arguments in `:is()`/`:not()`/`:has()` unless you want that weight.
- `:not(:has(x))` ≠ `:has(:not(x))`; `:not(.a .b)` is broader than people expect.
- Feature-detect with `@supports selector()`; unsupported selectors drop the whole rule (except inside forgiving lists).
- Measure before optimizing selectors; clarity and low specificity beat micro-optimization.

---

## 17. References

- Selectors Level 4 (`:is()`, `:where()`, `:not()`, `:has()`, forgiving lists): <https://www.w3.org/TR/selectors-4/>
- MDN: `:has()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:has>
- MDN: `:is()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:is>
- MDN: `:where()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:where>
- MDN: `:not()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/:not>
- MDN: `@supports` / `selector()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/@supports>
- web.dev: `:is()` and `:where()`: <https://web.dev/articles/css-is-and-where>
- Chrome for Developers: `:has()`: the family selector: <https://developer.chrome.com/blog/has-m105>
- web.dev: Learn CSS: Selectors: <https://web.dev/learn/css/selectors>
- Can I use: `:has()`: <https://caniuse.com/css-has>

**Source classification:** 4.1–4.4 *Standard* (Selectors 4); support statements *verified against MDN/Baseline data at the time of writing, re-check for your audience*; 4.6 performance: *implementation behavior* (varies by engine, measure); 4.7 and sections 9, 12 *Recommendations*; Tailwind/Angular/CSS Modules notes *Framework-specific*.

---

*Say `next` for Lesson 08: Length Units and Viewport Units (Module 3 begins).*
