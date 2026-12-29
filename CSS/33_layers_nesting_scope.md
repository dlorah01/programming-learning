---
layout: default
title: "Lesson 33 — `@layer`, Nesting, `@scope`, Managing Specificity"
---
# Lesson 33 — `@layer`, Nesting, `@scope`, Managing Specificity

> Module 11 — CSS architecture · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 32 — Architecture Methodologies](32_architecture_methodologies.md) · Next: Lesson 34 — Custom Properties *(say `next`)*

**Prerequisites:** [Lesson 32](32_architecture_methodologies.md) (what the methodologies need from the cascade), [Lesson 03](03_specificity_and_importance.md) (specificity, layers, `!important`), [Lesson 07](07_modern_selectors_and_strategy.md) (`:is()`, `:where()`), [Lesson 31](31_container_queries.md) (`@container`, which can also be nested).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getComputedStyle()` and the CSSOM. The playground in section 7 is one page with a **self-checking console script**: it passes 15/15, and I verified that nine deliberate edits (a reversed layer statement, removed specificity, a removed `!important`, a flipped legacy layer order, `&.b` turned into `& .b`, a selector list that lost `#nope`, a mismatched donut boundary, an equalised specificity, and a scoped rule moved into a higher layer) each make a check fail. Only Chrome was measured; support for other browsers comes from the sources cited. The `@import … layer()` check used a request-intercepted stylesheet on a fake origin; the playground itself avoids network by using blocks in separate shadow roots.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L32)* Why does an unlayered rule beat a layered utility?
2. *(L32)* A BEM modifier is written before its element rule. Who wins and why?
3. *(L07)* What does `:where(.a, .b) .c` contribute, and what does `:is(#x, .b) .c`?
4. *(L03)* Layered `!important` vs unlayered `!important`: which wins?
5. *(L32)* What gets through a shadow root?
6. *(L31)* Can `@container` appear inside a style rule?

(Answers: 1. unlayered rules sit above every layer in the normal cascade · 2. the element rule, because specificity is equal and the later rule wins · 3. (0,1,0); (1,1,0), because `:is()` takes its most specific argument and `:where()` contributes zero · 4. the layered one: importance reverses layer order · 5. inheritance, custom properties and `::part()`; selectors do not · 6. yes; this lesson measures it again for `@media`, `@container` and `@layer`.)

---

## 1. Learning objectives

After this lesson you can:

1. State the order in which Chrome compares competing declarations and which steps I measured: layer, specificity, scope proximity, order of appearance.
2. Declare, nest, reopen and import layers; predict the winner among layers, sublayers, anonymous layers and unlayered rules; use `revert-layer`.
3. Predict the `!important` reversal across layers and against inline styles.
4. Write nested rules with `&`, predict their specificity (including `&` over a selector list) and know what native nesting cannot do compared with Sass.
5. Use `@scope` with a root, a lower boundary (donut), `:scope`, `&` and an inline `<style>`; predict proximity.
6. Choose the right specificity tool: `:where()`, `:is()`, layers, nesting, `@scope`, or an `!important` policy.
7. Plan the migration of a legacy stylesheet into layers and audit it with `layerReport()`.
8. State the support status of layers, nesting and `@scope`.

---

## 2. Context and motivation

L32 showed that every architecture fights the same three properties of CSS: global names, specificity, and source order. L03 gave the cascade a new step, **layers**, that sits above specificity. L33 turns that into a working toolbox:

| Problem (from L32) | Tool |
|---|---|
| "Which group of styles should win?" without specificity wars | **`@layer`** |
| Writing long, repetitive selectors that still describe one component | **nesting** |
| Styling a component without class-name gymnastics, and stopping at a boundary | **`@scope`** |
| Giving defaults a weight that anything can override | **`:where()`** |
| Moving a legacy codebase to this without a rewrite | **`@import url() layer(legacy)`** |

These are all plain CSS: no build tool, no naming convention required. For an Angular, React or Next.js codebase they are the standard way to make third-party CSS, design-system CSS and application CSS coexist without `!important`.

---

## 3. Conceptual explanation (mental model)

**Mental model: a ladder of questions, asked in order, stopping at the first that has an answer.**

For two competing declarations of the same property on the same element, the browser asks (for normal, non-`!important` declarations):

1. Is one an inline `style` attribute? (it wins; measured below)
2. Is one **unlayered**? (unlayered beats layered)
3. Otherwise, which **layer** is later?
4. Which selector has the higher **specificity**?
5. Which is **closer to its scope root**? (only `@scope` rules compete here)
6. Which comes **later**?

`!important` reverses the order of steps 2 and 3 (the earliest layer wins, and layered beats unlayered). Steps 4–6 are unchanged.

I measured each adjacent pair of steps below. The full official ordering has more steps (origins, contexts, transitions) that are out of scope here (L02, L03).

Two sentences to remember:

1. **A layer is a rung on the ladder above specificity: rules in a later layer win without having to be heavier.**
2. **Nesting and scoping do not give you new priority; they change what a selector costs (specificity) and where it applies (scope).**

---

## 4. Technical explanation

### 4.1 Cascade layers: what decides the order

```css
@layer reset, base, components, utilities;   /* statement: fixes the order, holds no rules */
@layer components { .btn { … } }             /* block: adds rules to a layer */
```

Measured results (Chrome 153). Colours name the winner:

| Scenario | Winner |
|---|---|
| `@layer a,b,c;` then rules written in the order c, b, a | **c** (declared order, not written order) |
| No statement; layers first mentioned as c, then a | **a** (the later *first mention* wins) |
| `@layer a{green} @layer b{red} @layer a{blue}` | **b**: reopening `a` does not move it |
| Inside one layer: `#t{red}` and `p{blue}` | **red**: specificity works normally inside a layer |
| Layer `a`: `#t.x.y{red}`; later layer `b`: `p{blue}` | **blue**: a later layer beats a heavier selector |
| `@layer x { @layer a{red} @layer b{blue} }` | **blue** (later sublayer) |
| `@layer x { @layer b{red}  p{blue} }` | **blue**: rules directly in `x` beat its sublayers |
| `@layer{red} @layer{blue}` (anonymous) | **blue**: each anonymous layer is its own layer, ordered by appearance |
| Value inherited from a parent vs a layered declaration on the element | the **declaration** (inheritance is weaker than any declaration) |
| Layer `a`: `p{color:red!important}`; `b`; `c` each with `!important` | **a**: first layer wins |
| Layered `!important` vs unlayered `!important` | **layered** |
| `@media` or `@layer` inside a layer or a style rule | works as expected |

**Declare the order once, first.** The statement at the top of the entry stylesheet (`@layer reset, base, components, utilities;`) is the whole architecture in one line. If a framework or library adds layers before yours, its names come first in order of first mention.

### 4.2 `revert-layer`, imports and inline styles

`revert-layer` rolls a property back to the value that the layers below would give it. Measured: in a layer `b` above layer `a{color:green}`, `p{color:revert-layer}` gave **green**; the same keyword in an **unlayered** rule also gave green (the layered value).

```css
@import url("legacy.css") layer(legacy);   /* all of legacy.css goes into the legacy layer */
```

Measured with an intercepted stylesheet `#nav .btn.primary { color: red }`:

| How legacy.css is imported | `.btn { color: blue }` in a later layer |
|---|---|
| `@import … layer(legacy)` after `@layer legacy, app;` | **blue** (the plain app rule wins) |
| `@import …` with **no** `layer()` | **red** (unlayered legacy beats layered app) |

Inline `style` attributes:

| Competitors | Winner |
|---|---|
| inline normal vs unlayered `#id` rule | inline |
| inline normal vs layered normal rule | inline |
| inline normal vs unlayered `!important` | the `!important` rule |
| inline `!important` vs unlayered `!important` | inline |
| inline normal vs layered `!important` | the layered `!important` rule |

Layers therefore do not remove inline styles from the picture, and `!important` in a stylesheet can still beat them.

### 4.3 Nesting

```css
.card {
  padding: 1rem;
  .title { font-weight: 700; }      /* .card .title */
  &:hover { background: #f4f7ff; }  /* .card:hover */
  &.featured { border: 2px solid; } /* .card.featured */
  .dark & { color: white; }         /* .dark .card */
  @media (width >= 600px) { padding: 1.5rem; }
}
```

Measured forms (all worked in Chrome 153): descendant (`.a { .b }`), a bare element selector (`.a { p }`, the "relaxed" syntax), `&.b` compound, `.b &` parent-after, `&[data-x]` attribute, `@media` and `@container` nested directly in a rule, and `@layer` nested in a rule.

**Native nesting does not concatenate strings.** `.card { &__title { … } }` (the Sass pattern used with BEM) had **no effect** on `<h1 class="card__title">`. If you use BEM with native nesting, write the full class names, or nest only descendants and states.

**Specificity.** A nested rule behaves as if `&` were `:is(parent-selector-list)`:

| Rule | Measured |
|---|---|
| `.a { .b { red } }` vs later `.b { blue }` | **red**: it is (0,2,0) |
| `.a, #nope { & .c { red } }` vs `.a.a.a .c { blue }` | **red**: (1,1,0), because `&` takes the **most specific** item of the list, even though only `.a` matches |
| `.a { & .c { red } }` vs `.a.a .c { blue }` | **blue**: (0,2,0) loses to (0,3,0) |

**Source order of declarations.** `.a { color: blue; & { color: green } color: red }` gave **red**: a declaration after a nested rule applies in the order written. (Chrome 130 added the `CSSNestedDeclarations` interface that makes this behaviour consistent; the support dates are in section 4.5.)

**Costs (judgment):** every nesting level adds a term to the selector, so deep nesting recreates the specificity creep of L32, and output size grows with the number of selectors produced. A depth limit (two or three) is a team rule, not a spec requirement.

### 4.4 `@scope`

```css
@scope (.card) to (.content) {
  :scope { border: 1px solid; }     /* the root itself */
  img { border-radius: 4px; }       /* inside .card, outside .content */
  & > p { margin: 0; }              /* & is the scope root */
}
```

Measured:

| Test | Result |
|---|---|
| `@scope (.card) { p }` | matches `p` inside `.card`; not a `p` outside |
| bare `div { }` on the root `<div class="card">` | **not** matched (a bare selector selects descendants, not the root) |
| `:scope { }` | matches the root |
| `& > p` | `&` is the scope root |
| donut `@scope (.card) to (.content)` | a `p` inside `.content` is **not** matched; one outside it is |
| `<style>@scope { p { … } }</style>` inside an element | styles only that element's subtree |
| CSSOM | `CSSScopeRule` with `.start` and `.end` properties |

**Where `@scope` sits in the cascade (the ladder):**

| Test | Winner |
|---|---|
| unscoped `.x.x` (0,2,0) (earlier) vs scoped `.x` (0,1,0) (later) | **unscoped**: specificity comes first |
| scoped `.x` (earlier) vs unscoped `.x` (later), same specificity | **scoped**: proximity beats order of appearance |
| `@scope (.light)` and `@scope (.dark)` nested either way round | the **nearest** root wins, whatever order the rules are written in |
| scoped rule in layer `a`; unscoped rule in later layer `b` | **unscoped**: layers come before scope |

So `@scope` replaces long selectors and gives *theme nesting* "for free" (the nearest root wins), but it does not override layers or specificity.

### 4.5 Support status

| Feature | Status (reported) |
|---|---|
| Cascade layers | Baseline Widely available since 2024-09-14 (web-features explorer) |
| CSS nesting | Baseline Newly available since 2023-12-11; the explorer's expected Widely-available date was 2026-06-11, which has passed. I did not find a page showing the updated label, so treat it as "should now be Widely available". Relaxed syntax: Chrome 120, Edge 120, Firefox 117, Safari 17.2 (Chrome blog). `CSSNestedDeclarations`: Chrome 130, Firefox 132 (BCD) |
| `@scope` | Baseline Newly available (explorer pages give 2025-12-09 and 2025-12-12, so they disagree on the day); Chrome and Edge from 118 (caniuse), Firefox 146 (web.dev), Safari 26.2 (explorer, web.dev) |

### 4.6 The specificity toolbox

| Tool | What it does to specificity / priority | Measured |
|---|---|---|
| `:where(sel)` | contributes **zero** | `:where(#nope,.b) .c` lost to a later `.c` |
| `:is(sel)` / `&` | takes the **most specific** argument | `:is(#nope,.b) .c` beat `.b.b.b .c` |
| `@layer` | priority above specificity, among layered rules | section 4.1 |
| nesting | multiplies terms: `.a { .b }` is (0,2,0) | section 4.3 |
| `@scope` | a scoped `.x` weighed (0,1,0) (it lost to an unscoped `.x.x`); proximity breaks ties after specificity | section 4.4 |
| `!important` | flips layer order; use only in a utilities layer | section 4.1 |
| ids | (1,0,0) beats ten classes (L32) | L32 |

Rules of thumb (judgment): keep specificity **flat and low**; let layers decide between *groups*; use `:where()` for base and reset selectors; reserve `!important` for utilities that are meant to win and place them in the last layer.

### 4.7 Migrating a legacy codebase

A sequence that follows from the measurements (the sequence itself is judgment):

1. **Inventory** with `layerReport()` and L32's `archReport()`: how many unlayered rules, ids, `!important`, nested rules.
2. **Declare the order**: `@layer legacy, vendor, base, components, utilities;` at the top of the entry file.
3. **Wrap the legacy CSS** with `@import url(...) layer(legacy)` (measured: a plain `.btn` in a later layer now beats `#nav .btn.primary`). Without `layer()` the legacy rules keep beating everything layered.
4. **Put third-party CSS** in `vendor` the same way.
5. **Write new components** in `components` with nesting or `@scope`; no ids, no `!important`.
6. **Delete legacy rules** as each component is migrated; the `legacy` layer should shrink to nothing.
7. **Lint** (a tool choice): ban ids and `!important` outside `utilities`, and require `@layer`.

### 4.8 Source classification

| Claim | Class | Basis |
|---|---|---|
| Layer order, nested/anonymous layers, `revert-layer`, `!important` reversal | Standard | measured |
| `@import … layer()` result | Standard | measured with an intercepted stylesheet |
| Inline style vs layers table | Standard | measured |
| Nesting forms; `&__title` has no effect; `&` takes the maximum specificity of its list; declaration order after nested rules | Standard | measured |
| `@scope` matching, donut, `:scope`, `&`, inline `@scope`, proximity | Standard | measured |
| Specificity first, then proximity, then order; layers above scope | Standard | measured |
| Layers Widely available since 2024-09-14 | Reported | web-features explorer, fetched today |
| Nesting Newly available since 2023-12-11; relaxed syntax versions; `CSSNestedDeclarations` versions | Reported | explorer, Chrome blog and BCD, fetched today; the current Widely-available label was **not** found |
| `@scope` Baseline Newly available; Chrome/Edge 118, Firefox 146, Safari 26.2 | Reported | explorer (two dates), caniuse, web.dev, fetched today |
| The official cascade has more steps than the ladder in section 3 | **Spec statement, not re-measured** | L02/L03 |
| Depth limits, ordering recipes, migration steps | **Engineering judgment** | not measured |
| Output size effects of nesting | **Not measured** | |

---

## 5. Syntax and examples

**Architecture in one statement**

```css
@layer reset, vendor, base, layout, components, state, utilities;
```

**Layered component with nesting and a media query**

```css
@layer components {
  .card {
    display: grid; gap: .75rem;
    .title { font-size: 1.25rem; }
    &:where(:hover, :focus-within) { box-shadow: 0 2px 8px #0003; }
    &.is-open { background: #f4f7ff; }
    @container (width >= 30rem) { grid-template-columns: 10rem 1fr; }
  }
}
```

**Importing third-party and legacy CSS into layers**

```css
@layer reset, vendor, legacy, app;
@import url("normalize.css") layer(reset);
@import url("datepicker.css") layer(vendor);
@import url("legacy.css") layer(legacy);
```

**Scoped component with a boundary**

```css
@scope (.card) to (.card__slot) {
  :scope { container-type: inline-size; }
  img { border-radius: 4px; }
  a { text-decoration: none; }
}
```

**Theme nesting that needs no order discipline**

```css
@scope (.light) { :scope { color: #111; background: #fff; } }
@scope (.dark)  { :scope { color: #eee; background: #111; } }
/* the nearest root wins, whichever is written first */
```

**Zero-specificity defaults**

```css
@layer base { :where(a) { color: var(--link, #357); } }
```

---

## 6. Step-by-step behavior: how a conflict is resolved

For `<p class="x">` inside `.card` with a layered rule, an unlayered rule, a scoped rule and a nested rule all setting `color`:

1. Collect all matching declarations (a nested `.card { .x }` becomes a (0,2,0) candidate; `@scope (.card) { .x }` a (0,1,0) candidate with proximity).
2. If an inline `style` sets `color` (and nobody uses `!important`), it wins.
3. Otherwise the unlayered candidates beat all layered ones; among layered candidates the **later layer** wins.
4. Among the survivors the **highest specificity** wins.
5. If still tied and some candidates are `@scope` rules, the **nearest scope root** wins.
6. If still tied, the **later** declaration in source order wins.
7. With `!important` the same ladder runs, but steps 2–3 are reversed (earlier layer wins; layered beats unlayered), as measured.

---

## 7. Visual demonstration: the playground and the layer audit

Save as `layers-playground.html` and open it. The page styles itself with layers, nesting and `@scope` (the bold title, the coloured paragraph and the uncoloured paragraph inside the donut hole), prints PASS/FAIL per check and `15 / 15` at the end. Run `layerReport()` in the console: it lists the layers in effective order with rule counts, and a summary with unlayered rules, nested rules, `!important` count, `@scope` rules and `@import layer()` imports. On this page it reports four layers and warns that the page's unlayered rules (the result log styles) beat every layer.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L33 layers, nesting and scope playground</title>
<style>
  /* Page styles use all three tools, so layerReport() has something real to report. */
  @layer reset, base, components, utilities;
  @layer reset { * { box-sizing: border-box; } }
  @layer base { body { font: 14px system-ui, sans-serif; margin: 16px; } }
  @layer components {
    .demo { border: 1px solid #357; padding: 8px; margin: 8px 0;
      .title { font-weight: 700; }
      &:hover { background: #f4f7ff; }
      @media (width >= 600px) { padding: 12px; }
    }
  }
  @layer utilities { .mono { font-family: ui-monospace, monospace; font-size: 12px; } }

  #out div { font-family: ui-monospace, monospace; font-size: 12px; }
  .pass { color: #070; } .fail { color: #b00; font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }

  /* A scoped component: @scope with a lower boundary (donut) */
  @scope (.demo) to (.slot) { p { color: #357; } }
</style>

<div class="demo"><div class="title">Scoped card (title styled by nesting)</div>
  <p>This paragraph is inside <code>.demo</code> and outside <code>.slot</code>: coloured by <code>@scope (.demo) to (.slot)</code>.</p>
  <div class="slot"><p>This one is inside <code>.slot</code>: the donut hole, not coloured.</p></div>
</div>

<div id="lab" style="position: absolute; left: -9999px; top: 0"></div>
<div id="out" class="mono"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const RED = 'rgb(255, 0, 0)', BLUE = 'rgb(0, 0, 255)', GREEN = 'rgb(0, 128, 0)', BLACK = 'rgb(0, 0, 0)';
  // Every scenario runs in its own shadow root so rules cannot leak between scenarios.
  const run = (css, html, sel = '#t', prop = 'color') => {
    const host = document.createElement('div'); lab.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${css}</style>${html}`;
    return getComputedStyle(root.querySelector(sel))[prop];
  };
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const P = '<p id=t>x</p>';

  // 1. Layer order comes from the first mention, not from where the rules are written
  const a1 = run('@layer a,b,c;@layer c{p{color:red}}@layer b{p{color:blue}}@layer a{p{color:green}}', P);
  const a2 = run('@layer c{p{color:red}}@layer a{p{color:green}}', P);
  const a3 = run('@layer a{p{color:green}}@layer b{p{color:red}}@layer a{p{color:blue}}', P);
  check('1 declared order wins over written order; first mention fixes order; re-opening a layer does not reorder', a1 === RED && a2 === GREEN && a3 === RED, [a1 === RED, a2 === GREEN, a3 === RED].join(' '));

  // 2. Layers beat specificity across layers; specificity still works inside one
  const b1 = run('@layer a,b;@layer a{#t.x.y{color:red}}@layer b{p{color:blue}}', '<p id=t class="x y">x</p>');
  const b2 = run('@layer a{#t{color:red}p{color:blue}}', P);
  check('2 a later layer beats a heavier selector in an earlier layer; inside a layer specificity decides', b1 === BLUE && b2 === RED, `${b1 === BLUE} ${b2 === RED}`);

  // 3. Nested and anonymous layers
  const c1 = run('@layer x{@layer a{p{color:red}}@layer b{p{color:blue}}}', P);
  const c2 = run('@layer x{@layer b{p{color:red}}p{color:blue}}', P);
  const c3 = run('@layer{p{color:red}}@layer{p{color:blue}}', P);
  check('3 later sublayer wins; rules directly in the parent layer beat its sublayers; anonymous layers are distinct and ordered', c1 === BLUE && c2 === BLUE && c3 === BLUE, `${c1 === BLUE} ${c2 === BLUE} ${c3 === BLUE}`);

  // 4. revert-layer
  const d1 = run('@layer a,b;@layer a{p{color:green}}@layer b{p{color:revert-layer}}', P);
  const d2 = run('@layer a{p{color:green}}p{color:revert-layer}', P);
  check('4 revert-layer falls back to the value from the layer below (also from an unlayered rule)', d1 === GREEN && d2 === GREEN, `${d1 === GREEN} ${d2 === GREEN}`);

  // 5. !important reverses layer order
  const e1 = run('@layer a,b,c;@layer a{p{color:red!important}}@layer b{p{color:blue!important}}@layer c{p{color:green!important}}', P);
  const e2 = run('@layer a{p{color:red!important}}p{color:blue!important}', P);
  check('5 !important: the FIRST layer wins; a layered !important beats an unlayered !important', e1 === RED && e2 === RED, `${e1 === RED} ${e2 === RED}`);

  // 6. Unlayered beats every layer; wrapping legacy CSS in a low layer removes the fight
  const f1 = run('@layer legacy,app;@layer legacy{#nav .btn.primary{color:red}}@layer app{.btn{color:blue}}', '<div id=nav><button id=t class="btn primary">x</button></div>');
  const f2 = run('@layer app{.btn{color:blue}}#nav .btn.primary{color:red}', '<div id=nav><button id=t class="btn primary">x</button></div>');
  check('6 legacy in a low layer loses to a plain app rule; the same legacy rule unlayered beats the layered app rule', f1 === BLUE && f2 === RED, `${f1 === BLUE} ${f2 === RED}`);

  // 7. Nesting forms
  const g = [
    run('.a{.b{color:red}}', '<div class=a><p id=t class=b>x</p></div>'),
    run('.a{p{color:red}}', '<div class=a><p id=t>x</p></div>'),
    run('.a{&.b{color:red}}', '<div id=t class="a b">x</div>'),
    run('.a{.b &{color:red}}', '<div class=b><div id=t class=a>x</div></div>'),
    run('.a{&[data-x]{color:red}}', '<div id=t class=a data-x>x</div>'),
  ];
  const g6 = run('.card{&__title{color:red}}', '<h1 id=t class=card__title>x</h1>');
  check('7 nesting: descendant, bare element, &.b compound, .b & parent-prefix, &[attr] all work; Sass-style &__title does NOT', g.every(v => v === RED) && g6 === BLACK, `${g.map(v => v === RED).join(' ')} | &__title: ${g6 === BLACK ? 'no effect' : 'applied'}`);

  // 8. Nesting specificity
  const h1 = run('.a{.b{color:red}}.b{color:blue}', '<div class=a><p id=t class=b>x</p></div>');
  const h2 = run('.a,#nope{& .c{color:red}}.a.a.a .c{color:blue}', '<div class=a><p id=t class=c>x</p></div>');
  const h3 = run('.a{& .c{color:red}}.a.a .c{color:blue}', '<div class=a><p id=t class=c>x</p></div>');
  check('8 nested .a{.b} is (0,2,0); & takes the MAX of its selector list ((1,1,0) even though #nope does not match)', h1 === RED && h2 === RED && h3 === BLUE, `${h1 === RED} ${h2 === RED} ${h3 === BLUE}`);

  // 9. Declarations after a nested rule keep their source order
  const i1 = run('.a{color:blue;&{color:green}color:red}', '<div id=t class=a>x</div>');
  const i2 = run('.a{color:blue;@media (min-width:1px){color:red}}', '<div id=t class=a>x</div>');
  check('9 a declaration written after a nested rule applies in order; @media nests directly', i1 === RED && i2 === RED, `${i1 === RED} ${i2 === RED}`);

  // 10. @scope basics
  const j = [
    run('@scope (.card){p{color:red}}', '<div class=card><p id=t>x</p></div>') === RED,
    run('@scope (.card){p{color:red}}', '<div class=card></div><p id=t>x</p>') === BLACK,
    run('@scope (.card){div{color:red}}', '<div id=t class=card>x</div>') === BLACK,
    run('@scope (.card){:scope{color:red}}', '<div id=t class=card>x</div>') === RED,
    run('@scope (.card){& > p{color:red}}', '<div class=card><p id=t>x</p></div>') === RED,
    run('@scope (.card) to (.content){p{color:red}}', '<div class=card><p id=t>x</p><div class=content><p>y</p></div></div>') === RED,
    run('@scope (.card) to (.content){p{color:red}}', '<div class=card><div class=content><p id=t>y</p></div></div>') === BLACK,
  ];
  check('10 @scope: matches inside, not outside, not the root by bare selector, :scope and & are the root, donut excludes the hole', j.every(Boolean), j.map(Boolean).join(' '));

  // 11. Order of cascade steps: specificity, then proximity, then order
  const k1 = run('.x.x{color:blue}@scope (.card){.x{color:red}}', '<div class=card><p id=t class=x>x</p></div>');
  const k2 = run('@scope (.card){.x{color:red}}.x{color:blue}', '<div class=card><p id=t class=x>x</p></div>');
  check('11 specificity beats scope proximity; at equal specificity a scoped rule beats a later unscoped one', k1 === BLUE && k2 === RED, `${k1 === BLUE} ${k2 === RED}`);

  // 12. Proximity: the nearest scope root wins, whatever the order
  const l1 = run('@scope (.light){p{color:red}}@scope (.dark){p{color:blue}}', '<div class=dark><div class=light><p id=t>x</p></div></div>');
  const l2 = run('@scope (.dark){p{color:blue}}@scope (.light){p{color:red}}', '<div class=light><div class=dark><p id=t>x</p></div></div>');
  check('12 nearest scope root wins in both orders (theme nesting)', l1 === RED && l2 === BLUE, `${l1 === RED} ${l2 === BLUE}`);

  // 13. An inline <style> with a prelude-less @scope scopes to its parent element
  const host13 = document.createElement('div'); lab.append(host13);
  const r13 = host13.attachShadow({ mode: 'open' });
  r13.innerHTML = '<div class=box><style>@scope{p{color:red}}</style><p id=in>x</p></div><p id=out>y</p>';
  check('13 <style>@scope { … }</style> inside an element styles only that element\'s subtree',
    getComputedStyle(r13.querySelector('#in')).color === RED && getComputedStyle(r13.querySelector('#out')).color === BLACK);

  // 14. Layers sit above scope proximity
  const m1 = run('@layer a,b;@layer a{@scope (.card){.x{color:red}}}@layer b{.x{color:blue}}', '<div class=card><p id=t class=x>x</p></div>');
  check('14 a scoped rule in a lower layer still loses to an unscoped rule in a higher layer', m1 === BLUE);

  // 15. The page itself: nesting + layers + scope took effect
  const demo = document.querySelector('.demo'), title = demo.querySelector('.title');
  const ps = demo.querySelectorAll('p');
  check('15 the page\'s own nested rule bolds the title; its own @scope colours the paragraph outside .slot only',
    getComputedStyle(title).fontWeight === '700' && getComputedStyle(ps[0]).color === 'rgb(51, 85, 119)' && getComputedStyle(ps[1]).color !== 'rgb(51, 85, 119)');

  const n = results.filter(Boolean).length;
  document.getElementById('sum').textContent = `${n} / ${results.length}`;
  console.log(`L33 checks: ${n} / ${results.length}`);

  // Console helper: layers, nesting and scope in the document's stylesheets (CSSOM-based).
  window.layerReport = () => {
    const order = [], count = {}, info = { unlayered: 0, nested: 0, scopes: [], important: 0, imports: [] };
    const add = n => { if (!order.includes(n)) order.push(n); };
    const walk = (list, path) => {
      for (const r of list) {
        const T = r.constructor.name;
        if (T === 'CSSLayerStatementRule') r.nameList.forEach(n => add(path ? path + '.' + n : n));
        else if (T === 'CSSLayerBlockRule') { const n = r.name ? (path ? path + '.' + r.name : r.name) : 'anonymous#' + order.length; add(n); walk(r.cssRules, n); }
        else if (T === 'CSSImportRule' && r.layerName !== null && r.layerName !== undefined) { add(r.layerName || 'anonymous-import'); info.imports.push(r.href.slice(-30) + ' -> layer ' + r.layerName); }
        else if (T === 'CSSScopeRule') { info.scopes.push(`@scope (${r.start}) to (${r.end ?? 'none'})`); walk(r.cssRules, path); }
        else if (T === 'CSSStyleRule') {
          if (path) count[path] = (count[path] || 0) + 1; else info.unlayered++;
          if (/!important/.test(r.cssText)) info.important++;
          if (r.cssRules && r.cssRules.length) { info.nested += r.cssRules.length; walk(r.cssRules, path); }
        } else if (r.cssRules) walk(r.cssRules, path);
      }
    };
    for (const ss of document.styleSheets) { try { walk(ss.cssRules, ''); } catch (e) {} }
    const rows = order.map((n, i) => ({ position: i + 1, layer: n, rules: count[n] || 0, flag: (count[n] || 0) === 0 ? 'empty or only sublayers' : 'ok' }));
    const summary = { layers: order.length, unlayeredRules: info.unlayered, nestedRules: info.nested, importantInDocument: info.important, scopes: info.scopes.join(' | ') || 'none', imports: info.imports.join(' | ') || 'none',
      warning: order.length && info.unlayered ? 'unlayered rules beat every layer' : 'none' };
    console.table(rows); console.table([summary]); return { rows, summary };
  };
</script>
```

How to use it: swap two layer names in the first check's statement and watch it fail; move the legacy `@layer` statement order; change the donut boundary. Run `layerReport()` on a production page to see whether anything unlayered is quietly winning.

---

## 8. Real-world applications

- **Tailwind v4 + your CSS**: put your own CSS in layers that sit below `utilities`, or utilities will lose to your unlayered rules (L32).
- **Design systems**: ship components in a named layer so consumers can override them without specificity battles.
- **Angular/React with third-party UI libraries**: import the library's stylesheet with `layer(vendor)` (the Material UI documentation describes a similar layer arrangement for Tailwind v4).
- **Theming**: `@scope` with nested theme roots, or custom properties (L34–L35).
- **Legacy refactoring**: section 4.7.
- **Design-token pipelines**: layer `tokens` below `base`.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| `@layer` | explicit group priority, no `!important` | unlayered CSS silently wins; library CSS needs `layer()` |
| Naming conventions (BEM) | no tooling | relies on discipline (L32) |
| Nesting | shorter, grouped CSS | specificity creep; no `&__x` concatenation |
| `@scope` | short selectors, boundaries, proximity | newer (Baseline Newly available); step order surprises |
| CSS Modules / shadow roots | isolation | build step or design for `::part` (L32) |
| `:where()` | zero-weight defaults | easy to be overridden by accident |
| `!important` | simple | reverses layers, blocks overrides |

---

## 10. Common mistakes and misconceptions

1. **Forgetting that unlayered rules beat all layers.**
2. **Importing third-party CSS without `layer()`.**
3. **Believing a later layer needs a heavier selector** (it does not) or that a heavier selector in an earlier layer helps (it does not).
4. **Declaring layers in several files without one statement** (order then follows first mention, which depends on load order).
5. **Using `!important` in a layer and expecting normal order** (the first layer wins).
6. **Using Sass-style `&__title` or `&-suffix`** (no effect).
7. **Deep nesting** that recreates specificity wars.
8. **Forgetting `&` takes the maximum specificity of a selector list.**
9. **Expecting bare selectors in `@scope` to match the root.**
10. **Expecting `@scope` to beat a layer or higher specificity.**
11. **Assuming inline styles are beyond reach of `!important` in a stylesheet.**

---

## 11. Debugging techniques

1. DevTools Styles pane: check which layer each rule belongs to and whether the winner is unlayered.
2. `layerReport()`: order, unlayered count, `!important`, scopes, imports.
3. If a layered rule "does nothing", look for an unlayered rule or an inline style first, then `!important`.
4. If a nested rule is too strong, expand it mentally with `&` as `:is(list)` and take the maximum.
5. If an `@scope` rule does not apply, check the root, the boundary and whether the target is the root (use `:scope`).
6. Reduce: copy the elements and rules into a blank page with the layer statement first.
7. Check `CSSScopeRule.start/.end` and `CSSLayerStatementRule.nameList` in the console.

---

## 12. Best practices

- One layer statement at the top of the entry stylesheet; every file and import goes into a named layer.
- Reset and vendor in the lowest layers; utilities last; no unlayered application CSS.
- Keep selectors one or two classes deep; use `:where()` for base styles.
- Nest at most two or three levels (team rule) and write full class names when using BEM.
- Use `@scope` for component-local selectors and theme nesting; provide a boundary where slots exist.
- Reserve `!important` for the utilities layer.
- Audit with `layerReport()` and `archReport()` (L32) on every release.
- Check support before shipping `@scope` to browsers older than the Baseline target.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** `@layer a, b, c;` then `c { red }`, `b { blue }`, `a { green }` written in that order. Winner? What if there is no statement and the layers are first written c, then a?
<details markdown="1"><summary>Answer</summary>c (red); a (green).</details>

**E2.** `@layer a { green } @layer b { red } @layer a { blue }` on one element. Winner?
<details markdown="1"><summary>Answer</summary>b (red): reopening `a` does not move it.</details>

**E3.** Layer `a` has `#t.x.y { red }`; later layer `b` has `p { blue }`. Winner?
<details markdown="1"><summary>Answer</summary>Blue: a later layer beats a heavier selector.</details>

**E4.** `@layer x { @layer b { red } p { blue } }`: which wins? And two anonymous layers, red then blue?
<details markdown="1"><summary>Answer</summary>Blue (rules directly in the parent beat sublayers); blue.</details>

**E5.** Layers `a`, `b`, `c` each set `color` with `!important` (red, blue, green). Winner? Layered `!important` vs unlayered `!important`?
<details markdown="1"><summary>Answer</summary>`a` (red); the layered one.</details>

**E6.** Legacy `#nav .btn.primary { red }` and app `.btn { blue }` in a later layer: winner when legacy is imported with `layer(legacy)`, and when imported with no layer?
<details markdown="1"><summary>Answer</summary>Blue; red.</details>

**E7.** `.card { &__title { color: red } }` and `<h1 class="card__title">`: red?
<details markdown="1"><summary>Answer</summary>No: native nesting does not concatenate; the heading stays black.</details>

**E8.** `.a, #nope { & .c { red } }` against a later `.a.a.a .c { blue }`, for `<div class="a"><p class="c">`: winner? And with `.a { & .c { red } }` against `.a.a .c { blue }`?
<details markdown="1"><summary>Answer</summary>Red ((1,1,0) because `&` takes the maximum); blue ((0,2,0) vs (0,3,0)).</details>

**E9.** `@scope (.card) { .x { red } }` written first, `.x { blue }` later, same specificity, element inside `.card`: winner? What if the later rule is `.x.x`?
<details markdown="1"><summary>Answer</summary>Red (proximity beats order); blue (specificity comes first).</details>

**E10.** `<div class="light"><div class="dark"><p>`: `@scope (.light) { p { red } }` then `@scope (.dark) { p { blue } }`. Colour? Swap which div is outer and the order of the rules?
<details markdown="1"><summary>Answer</summary>Blue (nearest root is `.dark`). With `.dark` outer and `.light` inner, the nearest root is `.light`, so red, whatever the rule order.</details>

---

## 14. Active recall (without looking)

1. Where does a layer sit relative to specificity and order of appearance?
2. How is layer order determined when several files declare layers?
3. What does `revert-layer` do?
4. What does `@import url() layer(x)` change?
5. Why does `&__title` not work, and what does `&` do to specificity?
6. What does a bare selector in `@scope` not match?
7. In what order do specificity, proximity and source order apply?
8. Which tool gives zero specificity, and which takes the maximum?
9. List the steps of a safe legacy migration.

---

## 15. Interview preparation

1. **What problem do cascade layers solve?** They set priority between groups of styles without specificity or `!important`; later layers win, and unlayered rules beat all layers.
2. **What are common layer mistakes?** Unlayered app CSS beating layered utilities; third-party CSS imported without `layer()`; `!important` reversing order.
3. **How does nesting affect specificity?** A nested rule is like `& ` expanded to `:is(parent list)`, so `.a { .b }` is (0,2,0) and a list takes its most specific item.
4. **Is native nesting the same as Sass?** Not entirely: no string concatenation (`&__x`); selectors can be bare elements (relaxed syntax); at-rules nest directly.
5. **What is `@scope` for?** Component-local selectors with a boundary (donut) and proximity-based tie-breaking; it does not beat layers or specificity.
6. **How do you migrate legacy CSS?** Declare layer order, import legacy and vendor CSS into low layers, write new components in higher layers, delete legacy as you go.
7. **How do you keep specificity low?** Single-class selectors, `:where()` for defaults, layers for groups, `!important` only in utilities.
8. **What is the support status?** Layers Widely available; nesting Baseline since December 2023 (check the current label); `@scope` Baseline Newly available since December 2025.

---

## 16. Key takeaways

- The ladder: inline/importance, unlayered vs layered, layer order, specificity, scope proximity, source order; `!important` reverses the layer steps.
- Declare the layer order once; unlayered CSS beats every layer, so layer everything, including imports.
- Later layers win without heavier selectors; specificity still decides inside a layer.
- Nesting: `&` behaves like `:is()` (maximum specificity); no `&__x`; declarations keep source order.
- `@scope`: root, `:scope`, `&`, donut boundary and nearest-root proximity; it ranks below specificity and layers.
- `:where()` is zero, `:is()`/`&` take the maximum; keep specificity flat.
- Migrate legacy CSS by wrapping it in a low layer, not by rewriting it.

---

## 17. References

- MDN: [`@layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [Cascade layers guide](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Cascade_layers), [CSS nesting](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting), [`@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/@scope), [`revert-layer`](https://developer.mozilla.org/en-US/docs/Web/CSS/revert-layer).
- Specifications: [CSS Cascading and Inheritance Level 5](https://www.w3.org/TR/css-cascade-5/) (layers), [CSS Cascading and Inheritance Level 6](https://www.w3.org/TR/css-cascade-6/) (`@scope`), [CSS Nesting Module](https://www.w3.org/TR/css-nesting-1/).
- Support: [web-features explorer: cascade layers](https://web-platform-dx.github.io/web-features-explorer/features/cascade-layers), [nesting](https://web-platform-dx.github.io/web-features-explorer/features/nesting), [`@scope`](https://web-platform-dx.github.io/web-features-explorer/features/scope), [Chrome: CSS nesting relaxed syntax](https://developer.chrome.com/blog/css-nesting-relaxed-syntax-update), [web.dev: December 2025 platform update](https://web.dev/blog/web-platform-12-2025), [caniuse: `@scope`](https://caniuse.com/mdn-css_at-rules_scope).

*Say `next` for Lesson 34 — Custom Properties.*
