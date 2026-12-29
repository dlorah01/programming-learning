---
layout: default
title: "Lesson 03 — Specificity, Source Order, `!important` and Cascade Layers (Introduction)"
---
# Lesson 03 — Specificity, Source Order, `!important` and Cascade Layers (Introduction)

> Module 1 — CSS foundations and mental models · Lesson 3 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [02 — The Cascade and Inheritance](02_cascade_and_inheritance.md) · Next: Lesson 04 — The Value Processing Model *(say `next`)*

**Prerequisites:** [Lesson 02](02_cascade_and_inheritance.md) (the cascade sort order, origins, importance, defaulting). This lesson zooms into criteria 5–8 of that sort and the `!important` flag.

---

## 0. Warm-up retrieval (from Lessons 01–02, answer before reading on)

1. State the cascade sort criteria in order.
2. Which beats which: a normal inline `style`, or a stylesheet declaration with `!important`?
3. What does a *declaration with an unknown value* do to the cascade?
4. Name the three origins.

(Answers: relevance → origin/importance → context → inline → layers → specificity → scope proximity → order · the important stylesheet declaration · it is dropped at parse time and never becomes a candidate · UA, user, author.)

---

## 1. Learning objectives

You will be able to:

1. Compute the specificity of any selector by hand, including `:is()`, `:where()`, `:not()`, `:has()`, `:nth-child(… of S)`, pseudo-elements, and nested selectors.
2. Explain *why* specificity is compared as columns, not as a single number.
3. Explain when **source order** decides, and what counts as "order" across files, `@import` and dynamically injected styles.
4. Explain exactly what `!important` does and does not do (shorthands, keyframes, layers, origins), and when it is a legitimate tool.
5. Use `@layer` to make cascade priority **explicit and independent of specificity**, including layer order, nested layers, anonymous layers, importing into layers, and the **important-reversal** rule.
6. Diagnose and refactor specificity conflicts without escalating.

---

## 2. Context and motivation

### The problem specificity solves
Selectors can be generic (`p`) or precise (`#checkout .summary p.total`). A *general* rule written for the whole site shouldn't override a rule written for a specific component, even if the general one appears later in the file. Specificity makes "more targeted selector wins" **a property of the selector**, so that rule order isn't the only lever.

### The problem specificity *creates*
Specificity is a one-way ratchet: to override a high-specificity selector you need an equal or higher one. Teams escalate (`.a .b .c .d`, IDs, then `!important`), producing a stylesheet that can only be changed by adding more weight. Most "CSS is hard to maintain" stories are escalation stories.

### The modern answer
- Keep specificity **low and flat** (Lesson 02, best practices).
- Use `:where()` to *write* zero-specificity defaults (Lesson 07).
- Use **cascade layers** so priority between *groups* of styles (reset, vendor, base, components, utilities, overrides) is declared explicitly and is not decided by specificity at all.

You need both halves: the specificity rules (because you inherit legacy code and third-party CSS) and layers (because they let you stop playing the specificity game).

---

## 3. Conceptual explanation

### Specificity = "how targeted is this selector?"

Think of three counters, ordered by how precisely they pin down an element:

```
   ( A ,  B ,  C )
     │    │    └── "What kind of thing?"   type selectors, pseudo-elements        (div, p, ::before)
     │    └─────── "What features?"        classes, attributes, pseudo-classes    (.btn, [type=text], :hover)
     └──────────── "Which exact one?"      ID selectors                           (#checkout)
```

You compare two selectors by looking at **A first**. Only if A ties do you look at B, then C. It is exactly like comparing words alphabetically: the first differing letter decides, even if the later letters of the other word are "bigger".

> **Why not just add them up (a number like 1·100 + 1·10 + 1)?** Because there is no cap: a selector can have 11 classes. As a base-10 number `(0,11,0)` would become `110`, which would beat an ID `(1,0,0)` = `100`. The spec compares the columns independently, so **no number of classes ever beats a single ID**. (Historic browsers had bugs that let 256 classes "overflow" into the ID column. Don't rely on that, and don't be surprised by old folklore.)

### Source order = "the final tiebreaker"
If two declarations are tied through **every** earlier criterion, the later one in the document wins. It's the only criterion that never "ties" (two declarations can't occupy the same position).

### `!important` = "this declaration is in a stronger tier"
It doesn't make a rule more *specific*; it moves the declaration to a **different importance tier** that is compared **before** layers and specificity. Think of it as a separate, reversed league table.

### Layers = "explicit chapters in the cascade"
An `@layer` is a named bucket. You decide the bucket order once. When two declarations are in different layers, **the layer order decides, and specificity is not consulted.**

---

## 4. Technical explanation

### 4.1 Calculating specificity

Per the Selectors specification, count:

| Column | Counts |
|---|---|
| **A** | ID selectors (`#id`) |
| **B** | Class selectors (`.x`), attribute selectors (`[a]`, `[a=b]`), pseudo-classes (`:hover`, `:root`, `:first-child`, `:focus-visible`, …) |
| **C** | Type selectors (`div`) and pseudo-elements (`::before`, `::marker`) |

Things that contribute **zero**: the universal selector `*`, combinators (` `, `>`, `+`, `~`), and `:where()` (always zero, whatever its arguments). The `:not()`, `:is()`, `:has()` pseudo-classes contribute **nothing themselves** but take the specificity of **their most specific argument**.

Special cases worth memorizing:

| Selector | Specificity | Explanation |
|---|---|---|
| `:is(#a, .b, p)` | `(1,0,0)` | Takes the **most specific** argument *even if that argument doesn't match the element* |
| `:not(.x, #y)` | `(1,0,0)` | Same rule as `:is()` |
| `:where(#a, .b)` | `(0,0,0)` | Always zero: the reason it's used for defaults |
| `:has(> img)` | `(0,0,1)` | Most specific argument (here, the complex selector `> img`) |
| `li:nth-child(2 of .item)` | `(0,2,1)` | `:nth-child()` counts as a pseudo-class (B=1) **plus** the most specific selector in its `of S` list (`.item` B=1) **plus** `li` |
| `li:nth-child(2n+1)` | `(0,1,1)` | Without `of S`, just the pseudo-class |
| `a::before` | `(0,0,2)` | Type + pseudo-element |
| `a:before` | `(0,0,2)` | Legacy single-colon syntax is still a pseudo-element |
| `[id="x"]` | `(0,1,0)` | An attribute selector is **not** an ID selector. `#x` is `(1,0,0)` |
| `.a.a.a` | `(0,3,0)` | Repeating a class is a (hacky) way to raise specificity |
| `:root` | `(0,1,0)` | A pseudo-class, **higher** than `html` `(0,0,1)`. This is why custom properties on `:root` can beat those on `html` |
| `*`, `* > *` | `(0,0,0)` | |
| `style=""` | (not part of specificity) | Handled earlier by "element-attached styles" (Lesson 02, criterion 4) |
| `@media`, `@supports`, `@layer`, `@container` wrappers | adds **nothing** | At-rules decide *whether* a rule applies, not its weight |

> **Standards note:** details for `:is()`, `:not()`, `:where()`, `:has()` and `:nth-*(of S)` are in the Selectors Level 4 specification. Browser behavior is interoperable in current evergreen browsers for these, but verify support before relying on a specific newer selector.

**Nested rules** (native CSS nesting, Lesson 33): the `&` in a nested rule behaves like `:is(parent selector list)`:
```css
.card, #hero {          /* parent list */
  & .title { }          /* ≡ :is(.card, #hero) .title  →  (1,1,0)  — the ID counts even when the element is in .card */
}
```
This is a common surprise when migrating from Sass (which just concatenates strings and gives each expansion its own specificity).

### 4.2 Worked specificity table

| Selector | A | B | C | Result |
|---|---|---|---|---|
| `p` | 0 | 0 | 1 | `(0,0,1)` |
| `ul li a` | 0 | 0 | 3 | `(0,0,3)` |
| `.btn.btn--primary` | 0 | 2 | 0 | `(0,2,0)` |
| `#nav .item:hover` | 1 | 2 | 0 | `(1,2,0)` |
| `a[href^="https"]::after` | 0 | 1 | 2 | `(0,1,2)` |
| `html body main .card > h2 + p` | 0 | 1 | 5 | `(0,1,5)` |
| `.card:not(.disabled):hover` | 0 | 3 | 0 | `(0,3,0)` |
| `:where(.card) .title` | 0 | 1 | 0 | `(0,1,0)` |
| `:is(.card, #x) .title` | 1 | 1 | 0 | `(1,1,0)` |

### 4.3 Specificity only matters among declarations *on the same element and property*

A high-specificity rule on an **ancestor** has no power over a **child's own declaration**:

```css
#sidebar { color: red; }     /* (1,0,0) on the ancestor */
p        { color: blue; }    /* (0,0,1) on the child   */
```
For `<p>` inside `#sidebar`, the paragraph is **blue**. The `p` rule *is a declaration on the paragraph*, so inheritance (defaulting) never happens. Specificity is compared only between candidates for *the same element*. This is one of the most common misunderstandings (Lesson 02 mistake list).

### 4.4 Order of appearance, precisely

- Across files/elements: **document order of the stylesheets**.
- `@import`ed sheets act as if their contents appeared **at the point of the `@import`** (which must come first), so imported rules are *earlier* than the rest of the importing sheet.
- Dynamically inserted `<style>`/`<link>` (CSS-in-JS runtimes, micro-frontends, A/B scripts, dev-server HMR) change relative order.
- Within a media-conditional block, order is still the position in the sheet, not "inside `@media` wins".
- `adoptedStyleSheets` order = array order, and they come **after** document stylesheets in the cascade order.

Source order matters most for equal-specificity pairs like `a:hover` vs `a:active`, the long-standing "LVHA" ordering (`:link`, `:visited`, `:hover`, `:active`) exists because all four have specificity `(0,1,1)` with `a`: the **last** matching one wins, so `:active` must come after `:hover`.

### 4.5 `!important`: exact semantics

```css
selector { property: value !important; }
```

- Syntax: `!` then `important`, ASCII case-insensitive, whitespace allowed between (`! important`). It is part of the **declaration**, not the value.
- It moves that single declaration into the **important tier** of its origin. Important declarations are compared **before** context, inline style, layers and specificity (Lesson 02, criteria 2→).
- **Within the important tier, the usual criteria still apply**: two important declarations from the author origin are decided by (context reversed →) inline → layers (reversed) → specificity → order. So `!important` doesn't end arms races: it just starts a second one at a higher tier.
- **Shorthands:** `margin: 0 !important` makes *all* longhands important. A later normal `margin-top: 10px` with a more specific selector still loses.
- **Custom properties:** `--x: 1 !important` is allowed and wins as an important declaration; it doesn't make `var(--x)` usages important.
- **`@keyframes`:** a declaration marked `!important` **inside a keyframe is ignored** (invalid).
- **Origin reversal:** author important < user important < UA important (accessibility rationale, Lesson 02).
- **Layers reverse too** (4.8).
- **Inline `!important`** (`style="color: red !important"`) beats a stylesheet `!important` of the same origin because inline (criterion 4) is compared before specificity.
- **Animations/transitions:** important author beats a running animation; a running transition beats all.

**Legitimate uses:**
1. Utility classes whose *single job* is to win (`.hidden { display: none !important }`), ideally in a high-priority layer so you don't need it.
2. Accessibility overrides in `@media (prefers-reduced-motion: reduce)` blocks that must beat component animations.
3. Overriding **inline styles you can't change** (third-party scripts setting `style`).
4. Print stylesheets.

**Illegitimate use:** "my rule didn't apply, so I added `!important`." That's debugging by escalation.

### 4.6 Cascade layers: syntax

```css
/* 1. Declare the order up front (one line; the single source of truth) */
@layer reset, vendor, base, components, utilities;

/* 2. Add rules to a layer (anywhere, any file, any number of times) */
@layer base {
  a { color: var(--link); }
}

/* 3. Nested layers */
@layer components {
  @layer buttons { .btn { padding: .5rem 1rem; } }     /* components.buttons */
  @layer forms   { .field { margin-block: 1rem; } }    /* components.forms   */
}
/* Reopen a nested layer */
@layer components.buttons { .btn--ghost { background: none; } }

/* 4. Anonymous layer: unnamed, can't be reopened */
@layer { .one-off { color: red; } }

/* 5. Import a stylesheet into a layer (e.g. third-party CSS) */
@import url("vendor/datepicker.css") layer(vendor);
```

Notes:
- `<link rel="stylesheet">` cannot assign a layer itself. Use `@import … layer(name)`, put the contents in an `@layer` block via your build tool, or declare layers in your own CSS and rely on the build step. (A `<link>` file's rules are unlayered unless the file itself uses `@layer`.)
- `@import` with `layer()` has the usual `@import` performance cost (Lesson 01); for production, prefer having your bundler wrap vendor CSS in `@layer`.
- `@layer` statements (the ordering line) are the only rules allowed before `@import`, besides `@charset`.

### 4.7 Layer ordering rules (normal declarations)

1. **Order = first appearance** of each layer name in the document (the statement `@layer a, b, c;` is the cleanest way to fix it).
2. **Later layer beats earlier layer**, regardless of specificity.
3. **Unlayered styles belong to an implicit final layer** → they beat **all** layered styles (for normal declarations).
4. **Within** a layer, the usual rules apply: specificity, then source order.
5. **Nested layers** are ordered within their parent; the parent's position determines the group's priority relative to other top-level layers. Unlayered rules *inside* a layer (those directly in `@layer components { … }` outside any nested layer) beat the nested layers of that parent.

```css
@layer base, components, utilities;

@layer base       { #page .card { margin-top: 1rem; } }   /* (1,1,0) */
@layer components { .card       { margin-top: 2rem; } }   /* (0,1,0) → wins over base (later layer) */
@layer utilities  { .mt-0       { margin-top: 0;    } }   /* wins over components */
```
A `(0,1,0)` rule in `components` beats a `(1,1,0)` in `base`: layers are decided **before** specificity.

### 4.8 Importance reversal with layers

For **important** declarations the layer order is **reversed**, mirroring the origin reversal:

```
Normal declarations (low → high):   layer 1 < layer 2 < … < last layer < unlayered
Important declarations (low → high): unlayered !important < last layer !important < … < layer 1 !important
```
So an earlier layer's `!important` beats a later layer's, and *all* layered important declarations beat unlayered important ones. The design rationale: a foundational layer (e.g. a reset or a design-token layer) can declare "this is non-negotiable" and no later layer can undo it.

Two interactions to remember (from the cascade sort in Lesson 02): inline `style` is compared **before** layers, so a normal inline declaration beats every layer and unlayered rule, and an **important inline declaration beats layered important ones**. When in doubt, build a three-line test.

### 4.9 Browser support (verify before shipping)

Cascade layers have shipped in all current evergreen engines since early 2022 (Chrome 99, Firefox 97, Safari 15.4); check current data on MDN's compatibility table or Can I Use for your audience. Where you must support older browsers, layers can't be polyfilled by duplication tricks because an old browser would drop the whole `@layer` block's rules; either avoid layers or provide an unlayered fallback build.

---

## 5. Syntax and examples

### Example A: The classic escalation (and the cure)

Legacy:
```css
/* legacy.css */
#main .content .article p.intro { color: #333; font-size: 1.1rem; }   /* (1,3,1)? count: #main(A) .content .article .intro(B=3) p(C) → (1,3,1) */
```
Your component:
```css
.intro { font-size: 1.5rem; }   /* (0,1,0): loses */
```
Cures, best first:
1. **Fix the source** (remove the id-chain), if you own it.
2. **Wrap the legacy CSS in a low layer** so any layered/unlayered component CSS wins:
   ```css
   @layer legacy, components;
   @import url("legacy.css") layer(legacy);
   @layer components { .intro { font-size: 1.5rem; } }  /* wins: later layer */
   ```
3. Use matching specificity with an intentional hook (`#main .intro`). Quick, increases coupling.
4. `!important`: last resort.

### Example B: Zero-specificity defaults with `:where()`

```css
:where(.btn) { padding: .5rem 1rem; border-radius: .375rem; background: var(--btn-bg, #e5e7eb); }
.btn-primary { --btn-bg: #2563eb; }       /* any single class overrides the base, no matter where it appears */
```
`:where(.btn)` is `(0,0,0)`; consumers never need to out-specify a library default.

### Example C: A design-system layer architecture

```css
@layer reset, tokens, base, components, utilities, overrides;

@layer reset      { *, *::before, *::after { box-sizing: border-box; } body { margin: 0; } }
@layer tokens     { :root { --space-2: .5rem; --color-fg: #111827; } }
@layer base       { body { color: var(--color-fg); font: 1rem/1.5 system-ui, sans-serif; } }
@layer components { .btn { padding: var(--space-2) 1rem; } }
@layer utilities  { .p-0 { padding: 0; } .sr-only { /* … */ } }
/* Third-party and app-specific one-offs: */
@layer overrides  { .legacy-widget .btn { padding: 0; } }
```
Rules in `utilities` beat `components` without `!important` and without specificity tricks. In React/Next/Angular, the **global stylesheet** declares the layer order once; component CSS (Modules / emulated encapsulation) wraps its rules in `@layer components { … }`. Verify your tooling preserves the layer statement order (bundlers that reorder or dedupe CSS can reorder layer *first appearance*; declare the order at the very top of the global CSS to make it robust).

### Example D: `!important` inside layers

```css
@layer base, theme;
@layer base  { .btn { color: black !important; } }   /* earlier layer's important wins */
@layer theme { .btn { color: white !important; } }
```
Result: `black`. Reversing the layer order flips it.

### Example E: LVHA, order as the tiebreaker

```css
a:link    { color: blue; }     /* (0,1,1) */
a:visited { color: purple; }   /* (0,1,1) */
a:hover   { color: red; }      /* (0,1,1) */
a:active  { color: orange; }   /* (0,1,1) — last, so it wins while pressed */
```
Reorder them and `:hover` never shows on visited links: the same specificity means position decides. (Real-world note: modern link styling uses `:any-link`/`a` + `:hover` + `:focus-visible`; privacy rules also restrict which properties `:visited` can change.)

---

## 6. Step-by-step: how the browser decides one case

```html
<button id="buy" class="btn btn-primary">Buy</button>
```
```css
@layer base, components;
@layer base       { #buy      { background: gray; } }               /* (1,0,0) */
@layer components { .btn      { background: #ddd; }                 /* (0,1,0) */
                    .btn.btn-primary { background: blue; } }        /* (0,2,0) */
button { background: red; }                                         /* unlayered (0,0,1) */
```
Candidates for `background-color` (via `background` shorthand's longhand):

1. Relevance: all four match.
2. Origin/importance: all author-normal → tie.
3. Context: same tree → tie.
4. Inline: none.
5. **Layers (normal):** unlayered beats layered → the **`button { background: red }`** rule wins immediately. Specificity `(0,0,1)` is **never compared**.

Remove the unlayered rule: layers: `components` > `base` → the `components` candidates remain; 6. specificity `(0,2,0)` > `(0,1,0)` → `blue`. The `#buy` ID rule loses despite its specificity, because it's in an earlier layer.

---

## 7. Visual demonstrations

### Specificity columns (compare left → right)

```
                         A    B    C
 #buy                    1    0    0
 .btn.btn-primary        0    2    0     ← loses to #buy, even with 20 classes
 button                  0    0    1
 :where(#buy)            0    0    0
 :is(#buy, .x)           1    0    0
```

### The whole decision ladder (normal author declarations)

```
        winner ▲
               │  inline style                                  (criterion 4)
               │  unlayered  (higher specificity → later order)
               │  layer N (last)   ─ specificity inside layer, then order
               │  …
               │  layer 1 (first)
               │  UA / user (lower origins)
        loser  │
```

### Important ladder (reverse inside the author origin)

```
        winner ▲
               │  inline !important    (element-attached is compared before layers)
               │  layer 1 !important   ← earliest layer is strongest
               │  layer 2 !important
               │  …
               │  unlayered !important ← weakest of the important author tier
               │  (then animations, normal author declarations)
        loser  │
```

---

## 8. Real-world applications

- **Taming third-party CSS** (date pickers, rich-text editors, UI kits): import into a low layer; your app CSS wins without specificity hacks.
- **Design systems**: layer *reset → tokens → base → components → utilities → overrides*; Tailwind v4 emits its CSS inside cascade layers, which matters when you mix it with your own or a component library's CSS (Tailwind v3's `@layer` directive was a *compile-time* Tailwind feature, not native CSS layers: don't conflate them).
- **Admin panels/data tables**: row-state styling (`:hover`, `[aria-selected="true"]`, `.is-error`) are all `(0,1,x)` conflicts; deliberate ordering or layers avoid flicker bugs.
- **React/Next.js**: CSS Modules produce single-class selectors (flat specificity), but chunk order is outside your control, so don't rely on order across modules; use layers or tokens/hooks for cross-component dependencies.
- **Angular**: emulated encapsulation appends an attribute selector to component rules (`.btn[_ngcontent-abc]` → `(0,2,0)`), silently raising component specificity above equivalent global rules. A global `.btn` override will lose; solve through layers or documented custom properties, and treat `::ng-deep` as a last resort (Lesson 55).
- **Micro-frontends**: each team's CSS in its own named layer, order declared by the shell.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Weakness |
|---|---|---|
| Flat selectors + naming (BEM) | Works everywhere, no new syntax | Relies on discipline; third-party CSS not covered |
| Raising specificity | Immediate | Arms race, hard to unwind |
| `:where()` for library defaults | Easy overrides | Doesn't fix legacy CSS you don't control |
| `@layer` | Declarative, specificity-independent, handles third-party | Must be adopted consistently; unlayered-beats-layered surprises; needs modern browsers; tooling must preserve order |
| CSS Modules / scoped CSS | Prevents accidental collisions | Doesn't define cross-component priority |
| `!important` | Overrides anything *non-important* | Starts a second arms race; reversed in layers; hard to override |
| `@scope` | Proximity-based resolution | Newer feature (Lesson 33), support must be checked |

---

## 10. Common mistakes and misconceptions

1. Adding specificity as a base-10 number.
2. Believing **inherited** values compete on specificity with direct declarations (4.3).
3. Thinking `:is(#a, .b)` has the specificity of whichever branch *matched*; it always takes the **max**.
4. Thinking `:where()` and `:not()` behave alike: `:where()` is always `0`; `:not()` takes its argument's specificity.
5. Confusing `[id="x"]` with `#x`.
6. Thinking `@media` or `@layer` wrappers change specificity.
7. Forgetting that **unlayered beats layered** (normal), so adding `@layer` to *some* of your CSS can unintentionally make it *weaker* than leftover unlayered CSS.
8. Forgetting the **reversal** for important in layers.
9. Using `!important` in a shorthand and being surprised that it covers all longhands.
10. Assuming `!important` in `@keyframes` works (it's ignored).
11. Misusing IDs for styling, then needing `!important` or more IDs to override.
12. Relying on stylesheet order across bundled chunks.
13. Migrating Sass nesting to native nesting and assuming `&` concatenates strings (it behaves like `:is()`).

---

## 11. Debugging techniques

1. In the **Styles pane**, a struck-through declaration lost *some* criterion; find the winner just above it and compare the criteria in order (importance → inline → layer → specificity → order).
2. **Hover the selector** in DevTools: current Chrome and Firefox show information such as specificity/rule origin in tooltips or the rule header (the exact UI varies by version; check yours). Layer names appear next to the rule in recent Chrome and Firefox.
3. **Compute specificity** with a calculator tool or write it out by hand (A,B,C) and write it as a comment while debugging.
4. **Layer view:** Chrome's Styles pane groups rules by layer, and a dedicated layer tree is available in recent versions. Check Elements → Styles → "Layers" if available. (Feature availability varies across versions.)
5. **Search for `!important`** in the cascade: `grep -rn "!important" src/`; then see whether any lives in layered vs unlayered CSS.
6. **Linting:** Stylelint rules such as `selector-max-specificity`, `selector-max-id`, `declaration-no-important`, enforce limits in CI.
7. **Minimal reproduction:** copy the element's HTML and the two conflicting rules into a fresh file and test candidate fixes there.
8. **Console check:**
   ```js
   const rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } });
   rules.filter(r => r.selectorText && $0.matches(r.selectorText)).map(r => [r.selectorText, r.style.color]);
   ```
   (Doesn't show layered/nested rules inside grouping rules; it's a rough aid, not a substitute for DevTools.)

---

## 12. Best practices

- **One class per concept**, flat selectors; reserve IDs for fragment links and JS hooks.
- **Declare your layer order first**, in the global CSS. Put third-party CSS in a low layer.
- Decide on a convention for **unlayered CSS** (ideally none, or a clearly-owned `overrides` layer).
- Use `:where()` for base/library defaults and **don't** use it for styles intended to be hard to override.
- Make `!important` a **documented, linted exception**.
- Don't write selectors longer than needed: `.card-title` > `.card .header .title`.
- Don't depend on file concatenation order for correctness; encode it in layers or tokens.
- Keep modifiers at the **same** specificity as the base (BEM `.btn--primary`, not `.btn.btn--primary` unless needed), so *order within a layer* behaves predictably.

---

## 13. Exercises

*(Predict first; write down A,B,C values; then verify in a browser.)*

**E1: Compute specificity** for each:
a) `ul li a`  b) `#nav .item:hover`  c) `a[href^="https"]::after`  d) `:is(#a, .b) p`  e) `:where(#a, .b) p`  f) `:not(.x, #y)`  g) `li:nth-child(2n+1)`  h) `li:nth-child(2 of .item)`  i) `.a.a.a`  j) `[id="x"]` vs `#x`  k) `html body main .card > h2 + p`  l) `a:has(> img)`  m) `*`

**E2: Winners.** In each pair, who wins and why? (1) `#x` vs eleven chained classes. (2) `.a.b` vs `div.a`. (3) `:root` vs `html` both setting `--gap`. (4) `a:hover` placed *before* `a:link` (both `(0,1,1)`) on an unvisited link being hovered.

**E3: Layers.**
```css
@layer base, components, utilities;
@layer utilities  { .mt-0 { margin-top: 0 } }
@layer components { .card.card.card { margin-top: 2rem } }
@layer base       { #page .card { margin-top: 1rem } }
.card { margin-top: 3rem }
```
(a) What is `margin-top` for `<div id="page"><div class="card mt-0">`? (b) Remove the unlayered rule: now? (c) Add `!important` to the `base` rule only: now? (d) Also add `!important` to the unlayered `.card` rule: now?

**E4: `!important` and shorthands.**
```css
.box { margin: 0 !important; }
#container .box { margin-top: 20px; }
```
What is `margin-top`? What if the second rule is inline `style="margin-top: 20px"`? And if the inline value is `20px !important`?

**E5: The ancestor myth.** `#sidebar { color: red; }` and `p { color: blue; }`: the `<p>` is inside `#sidebar`. Color? Now change `p { color: blue }` to `p { font-size: 1rem }`. Color? Explain both with the *defaulting* concept from Lesson 02.

**E6: Nesting.**
```css
.card, #hero { & .title { color: red; } }
.card .title { color: blue; }
```
For `<div class="card"><h2 class="title">`: which color and what is the specificity of the first rule?

**E7: Refactor.** The legacy CSS below fights itself with an ID and `!important`s:
```css
#app .btn { padding: 8px 12px !important; }
.btn { padding: 4px 8px; }
.btn.compact { padding: 2px 4px !important; }
.table .btn { padding: 0; }
```
The *intended* priority (low → high) is: default `.btn` < `.table .btn` context < `.btn.compact` modifier. The `#app` forced padding was a mistake and should disappear. Rewrite using layers, with **no `!important` and no ID selectors**, and state your layer order and why.

**E8: Debug scenario.** After adding `@layer components { … }` around *some* components, a teammate's old unlayered `.btn` styles now override all of them. Explain why and give two fixes.

**E9: Code review.**
```css
a:hover { color: red; }
a:link  { color: blue; }
.nav #menu li.active a.link:not(.disabled) { color: green !important; }
.tooltip { z-index: 99999 !important; }
```
Find at least four problems.

**E10: Interleaving (Lessons 01–02).** (a) Does wrapping a rule in `@media (min-width: 40rem)` change its specificity? (b) A property has two declarations in one rule, `width: 100%; width: stretch;`. If the engine doesn't know `stretch`, which survives and at which stage is the other dropped? (c) What's the difference between `revert` and `unset` for `display` on a `div`?

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** a `(0,0,3)` · b `(1,2,0)` · c `(0,1,2)` · d `(1,0,1)` · e `(0,0,1)` · f `(1,0,0)` · g `(0,1,1)` · h `(0,2,1)` · i `(0,3,0)` · j `[id="x"]` `(0,1,0)` vs `#x` `(1,0,0)` · k `(0,1,5)` · l `(0,0,2)` · m `(0,0,0)`.
- **E2:** (1) `#x`: A column decides first. (2) `.a.b` is `(0,2,0)`, `div.a` is `(0,1,1)`: the B column decides (2 > 1) → `.a.b` wins. (3) `:root` `(0,1,0)` beats `html` `(0,0,1)`. (4) Same specificity; later wins: `a:link` (later) overrides `a:hover` → hover styling doesn't show. (This is why LVHA order exists.)
- **E3:** (a) `3rem`: unlayered beats all layered normal declarations. (b) `0`: `utilities` is the last layer, so `.mt-0` wins (specificity is not compared across layers). (c) `1rem`: the only important declaration. (d) Still `1rem`: layered important beats unlayered important.
- **E4:** `0` (important shorthand covers `margin-top`; the normal rule loses at the importance step regardless of specificity). Inline normal: still `0`. Inline `!important`: `20px` (both important, same origin → inline beats selectors).
- **E5:** Blue: `p` has its own declaration for `color`, so no defaulting; the ancestor's specificity is irrelevant. After the change, `p` has no `color` declaration → defaulting → inherits `red` from the `#sidebar` computed value.
- **E6:** The first rule behaves like `:is(.card, #hero) .title` = `(1,1,0)`, so it **wins** → `red` even though the element isn't in `#hero`.
- **E7:**
  ```css
  @layer base, components, overrides;
  @layer base       { .btn { padding: 4px 8px; } }
  @layer components { .table .btn { padding: 0; } }
  @layer overrides  { .btn.compact { padding: 2px 4px; } }
  ```
  The intended priority is now encoded by layer order, not by weight, so each selector could even be a single class (e.g. `.btn--compact`). The ID and the `!important`s disappear because nothing needs to out-shout anything.
- **E8:** Unlayered normal declarations beat layered ones, so leftover unlayered `.btn` rules outrank the new layered components. Fixes: wrap the legacy CSS in a lower layer (`@layer legacy, components;`), or move the legacy rules into a layer/remove them; or put the new components unlayered temporarily. (Avoid `!important`.)
- **E9:** `a:hover` before `a:link` → `:link` overrides hover (LVHA order); `.nav #menu li.active a.link:not(.disabled)` has an ID, 5 selectors `(1,3,3)` plus `!important`; `!important` for a normal color; `.tooltip` `z-index: 99999 !important` (arms race, and z-index depends on stacking contexts, Lesson 20); missing `:visited`/`:focus-visible` states; the `:not()` adds specificity.
- **E10:** (a) No: at-rules decide applicability, not weight. (b) `width: 100%` survives; the unknown value is dropped at parse time (unless the engine supports it, in which case `stretch` wins by order). (c) `unset` → `inline` (initial); `revert` → `block` (UA).
</details>

---

## 14. Active recall (without looking)

1. How is specificity compared, and why isn't it a single number?
2. Specificity of `:is()`, `:not()`, `:where()`, `:has()`?
3. What contributes zero?
4. Why can an ancestor's ID selector not beat a child's class selector for `color`?
5. When does source order decide? What counts as "order" with `@import`?
6. What does `!important` really do in terms of the cascade criteria?
7. What happens with `!important` in `@keyframes`? with a shorthand?
8. Describe layer ordering for normal and important declarations. Where do unlayered styles fall?
9. Why do layers beat specificity?
10. Why does LVHA order exist?
11. *(From Lesson 02)* What is defaulting, and what two outcomes can it have?

*(Re-asked in Lesson 04 and Review R01.)*

---

## 15. Interview preparation

**Q1. How is specificity calculated?**
*Model answer:* Count IDs, then classes/attributes/pseudo-classes, then types/pseudo-elements, giving `(A,B,C)`; compare left to right. `*`, combinators and `:where()` are zero; `:is()`, `:not()`, `:has()` take their most specific argument. It isn't a decimal number: no quantity of classes beats an ID.

**Q2. When does source order matter?**
*Model answer:* Only as the final tiebreaker when origin/importance, context, inline style, layers, specificity (and scope proximity) are all equal. Document order of stylesheets plus position within them define order; `@import` content comes first. It's fragile in bundled/code-split apps, so I avoid depending on it across modules.

**Q3. What's wrong with `!important`?**
*Model answer:* It moves a declaration into a higher tier, so overriding it requires another `!important` with higher priority in that tier, and layer/origin ordering is reversed there, which is non-obvious. It's acceptable for utilities, accessibility overrides and defeating inline styles from code you don't control, but overuse makes CSS un-overridable.

**Q4. Explain cascade layers and when you'd use them.**
*Model answer:* `@layer` creates named priority buckets whose order is declared once; layer order is compared before specificity, so I don't have to out-specify earlier layers. I use them to place resets/vendor CSS below the design system and utilities above components. Unlayered styles beat layered normal styles, and important declarations reverse layer priority.

**Q5. Does `.a.b` beat `#x`?** *No. `(0,2,0)` vs `(1,0,0)`; A decides.*

**Q6. (Senior) You inherit a codebase with 400 `!important`s and ID selectors. How do you reduce risk while cleaning it up?**
*Model answer:* First measure (Stylelint report for ids/`!important`/max specificity; coverage tools). Introduce layers: wrap legacy CSS in a low `legacy` layer and put new code in higher layers so new work never needs escalation. Migrate component by component to flat selectors, removing `!important` where the layer order now provides the priority, with visual regression tests per migration step. Add lint rules in CI to prevent regressions and document the layer order and the few sanctioned `!important` uses.

**Q7. Why is `:root` stronger than `html`?** *`:root` is a pseudo-class (B) → `(0,1,0)`; `html` is a type selector (C) → `(0,0,1)`.*

---

## 16. Key takeaways

- Specificity is `(A,B,C)`, compared **left to right by column**; IDs > classes/attrs/pseudo-classes > types/pseudo-elements.
- `*`, combinators, `:where()` = 0; `:is()/:not()/:has()` = most specific argument; at-rules add nothing.
- Specificity only applies between declarations **on the same element/property**; inheritance never competes with it.
- **Source order** is the last tiebreaker; it's fragile across bundles; LVHA is the classic example.
- `!important` is a **tier jump**, not a specificity boost, and it's **reversed** across origins and layers.
- **Layers** are decided before specificity: later layer wins for normal declarations; unlayered beats layered; important flips it.
- Prefer architecture (flat selectors, `:where()`, layers, custom-property hooks) to escalation.

---

## 17. References

- Selectors Level 4: specificity rules: <https://www.w3.org/TR/selectors-4/#specificity-rules>
- CSS Cascading and Inheritance (cascade sorting, layers): <https://drafts.csswg.org/css-cascade/>
- CSS Cascade Level 5 / layers overview: <https://www.w3.org/TR/css-cascade-5/>
- MDN: Specificity: <https://developer.mozilla.org/en-US/docs/Web/CSS/Specificity>
- MDN: `@layer`: <https://developer.mozilla.org/en-US/docs/Web/CSS/@layer>
- MDN: `!important`: <https://developer.mozilla.org/en-US/docs/Web/CSS/important>
- web.dev: Learn CSS: Specificity: <https://web.dev/learn/css/specificity>
- web.dev: Learn CSS: Layers: <https://web.dev/learn/css/layers>
- Chrome for Developers: cascade layers: <https://developer.chrome.com/blog/cascade-layers>
- Stylelint rules: <https://stylelint.io/user-guide/rules/>

**Source classification:** 4.1, 4.3–4.8 *Standard*; 4.9 *Browser support (verify current data)*; section 8 framework remarks (Tailwind, Angular encapsulation) *Framework-specific*; sections 9 and 12 *Recommendations/conventions*; DevTools UI details in section 11 *Implementation details (vary by version)*.

---

*Say `next` for Lesson 04 — The Value Processing Model.*
