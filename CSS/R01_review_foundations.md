---
layout: default
title: "Review R01 — Foundations (Lessons 01–04)"
---
# Review R01 — Foundations (Lessons 01–04)

> Module 1 — CSS foundations and mental models · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [01](01_how_css_works.md) · [02](02_cascade_and_inheritance.md) · [03](03_specificity_and_importance.md) · [04](04_value_processing.md) · Next: Lesson 05 — Selectors I *(say `next`)*

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning), and add it to your own notes.
4. Total time: about 90–120 minutes. You can split it across two days; spacing improves retention.

Nothing in this document is marked as "done" until you tell me you completed it.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Syntax, parsing, error recovery, delivery, pipeline | 01 | A, C, D |
| Cascade sort, origins, importance, inheritance | 02 | A, B, C |
| Specificity, order, `!important`, layers | 03 | A, B, C, D, G |
| Value stages, `em`/`rem`, CSS-wide keywords, IACVT | 04 | A, B, E, G |

---

## Part A — Closed-book retrieval (≈ 20 min)

Answer each in 1–3 sentences, from memory.

1. Name the three style-sheet origins and the priority order for **normal** and **important** declarations.
2. What happens to (a) an unknown property, (b) a known property with an invalid value, (c) a rule whose selector list contains one unknown selector?
3. Why is `@import` slower than `<link>`? Does `<link rel="stylesheet">` block rendering? Scripts?
4. Name the pipeline stages that run after the CSSOM exists and one bug type per stage.
5. State the cascade sort criteria in order (all eight).
6. Why is the origin order reversed for `!important`? Where do animations and transitions sit?
7. What is "defaulting"? What are its two outcomes?
8. Which value does a child inherit: declared, specified, or computed? Give an example where it matters.
9. Why don't `<input>`s use your `body` font? What's the one-line fix?
10. How is specificity compared? Give the specificity of `#a .b:hover::before`, `:is(#a, .b)`, `:where(#a)`, `:root`, `html`.
11. Does an ancestor's `#sidebar { color: red }` beat a descendant `p { color: blue }` for the paragraph? Why?
12. Layers: for normal declarations, which wins, a later or earlier layer? Where do unlayered styles fall? What changes for important?
13. List the six value stages in order and say which belong to the style, layout and paint stages.
14. Computed vs used vs resolved value, with an example of each.
15. `padding: 1em` vs `font-size: 1.2em` vs `margin: 1rem`: what is each relative to?
16. What is "invalid at computed-value time" and what does the property do afterwards?
17. What are the resulting `display` values on a `<div>` for `initial`, `unset`, `revert`?
18. What does a missing doctype do?

---

## Part B — Predict the result (closed-book, ≈ 25 min)

For each: write the final value **and the rule that decides it**, naming the cascade criterion or value stage.

**B1.** Color of the paragraph?
```html
<section id="s" class="box"><p class="t" style="color: green">x</p></section>
```
```css
#s p            { color: red; }
.box .t         { color: blue !important; }
p               { color: orange !important; }
```

**B2.** Color of `<p id="x">`?
```css
@layer a, b;
@layer b { p  { color: red; } }
@layer a { #x { color: blue; } }
```

**B3.** `.wrap { font-size: 20px; line-height: 1.5 }`, `.small { font-size: 10px }`. What is `getComputedStyle(.small).lineHeight` for `<div class="wrap"><span class="small">`? What if the wrap had `line-height: 150%`?

**B4.** `html { font-size: 10px }` and `.a { font-size: 2em; padding: .5em 1em; margin: 1rem }` (`.a` is a direct child of `body`, which declares nothing). Computed `font-size`, `padding-top`, `padding-left`, `margin-top`?

**B5.** `:root { --w: 10 px }` `.x { width: 100px; width: var(--w); }`. What is the computed `width` of `.x`? Why not `100px`?

**B6.** On a `<div>`, a `<span>`, and an `<li>`, what is the result of `display: revert`?

**B7.**
```css
h1, h2:fancy-pseudo { margin: 0; }
h1 { color: red; }
```
In a browser that doesn't know `:fancy-pseudo`: what is `h1`'s margin and color?

**B8.**
```css
.btn        { background: gray; transition: background .3s; }
.btn:hover  { background: blue !important; }
```
Does hovering animate gray → blue, or snap? Why?

**B9.**
```css
.card, #hero { & .title { color: red; } }
.card .title { color: blue; }
```
`<div class="card"><h2 class="title">`: which color? Compute the specificity of the first rule.

**B10.**
```css
.a { color: red; }
@media (min-width: 0) { .a { color: blue; } }
.a { color: green; }
```
Color of `<p class="a">` at any viewport width? Why does the `@media` wrapper not help?

**B11.** `border: 6px none red` → computed `border-top-width`? And with `solid`?

**B12.** A `<span>` with `float: left` and no explicit `display`. What is its computed `display`? Which lesson 04 rule is that?

---

## Part C — Debug a broken stylesheet (≈ 25 min, in the browser)

Save as `r01-debug.html` and `r01-debug.css`. The page is intended to look like: a card with a blue "Save" button (white text, padding), a red "Delete" button, a nav whose *active* link is bold black, comfortable line spacing, form fields in the same font as the page, and hover/active link colors working.

```html
<html>
<head>
  <link rel="stylesheet" href="r01-debug.css">
</head>
<body>
  <nav id="main-nav" class="nav">
    <a href="#" class="link">Home</a>
    <a href="#" class="link active">Billing</a>
  </nav>
  <div class="card">
    <h2>Invoice</h2>
    <p>Total due: $48.00</p>
    <input class="field" value="Acme Inc.">
    <button class="btn">Save</button>
    <button class="btn danger">Delete</button>
    <ul class="menu"><li><a href="#">Profile</a></li></ul>
  </div>
</body>
</html>
```
```css
body { font-family: Inter, sans-serif; margin: 0 }
@import url("theme.css");
:root { --gap: 1 rem; }

.btn { background: #2563eb; color: white
       padding: 8px 12px; border: 0; }
// danger variant
.btn.danger { background: red }

#main-nav .link { color: #555; }
.link.active    { color: black; font-weight: bold; }

.card  { line-height: 150%; padding: var(--gap); }
.field { font-size: 1.1em; }

a:hover { color: red; }
a:link  { color: blue; }
.menu a, .menu a:focus-ring { text-decoration: none; }
```

**Tasks**

1. List **every** defect you can find *before* fixing anything (there are at least 9; some produce several symptoms). For each: the symptom, the lesson-level rule that explains it, and the fix.
2. Fix them using the **least** escalation (no `!important`, no new IDs).
3. Verify in DevTools that each fix works, and capture which pane (Styles vs Computed) proved it.
4. Bonus: wrap the stylesheet in a layer structure `base, components, utilities` and explain what changes for the unlayered leftovers.

---

## Part D — Code review (≈ 10 min)

You are reviewing this pull request into a design system. Write the review comments you would leave (as concrete as possible: what's wrong, why, and what to do).

```css
/* sidebar.css */
.sidebar { width: 250px !important; }
#app .content .row .col .btn { padding: 4px; }

/* button.css */
.btn { padding: 8px 16px !important; }
.modal { z-index: 99999 !important; }

/* components.css */
@layer components { .btn { padding: 12px; } }

/* typography.css */
.title { font-size: 120%; line-height: 120%; }
```

---

## Part E — Explain it (Feynman, ≈ 10 min)

Write 4–6 sentences for each, as if teaching a junior colleague. No jargon you can't define.

1. "Why does my CSS rule not apply even though the selector is correct?" (Give them a **checklist**, in order.)
2. "What does `getComputedStyle(el).width` return and why isn't it what I wrote?"
3. "Why do some teams hit `!important` wars and how do layers help?"

---

## Part F — Interview rapid fire (≈ 10 min, out loud)

Answer each in under 45 seconds, aloud, as in an interview.

1. What is the cascade?
2. `.a.b` vs `#x`: who wins?
3. What does `unset` do?
4. Why `rem` over `em` for font sizes? When is `em` better?
5. How do you ship a new color function safely?
6. What blocks rendering in CSS?
7. What's the difference between `revert` and `initial`?
8. How do you debug a style that "isn't applying"?
9. What changes when you wrap vendor CSS in a low layer?
10. Which stage of the pipeline would a wrong `width` come from? A wrong `background`?

---

## Part G — Cumulative build with self-checking tests (≈ 30 min)

Create `r01-lab.html` with the markup below. Write **only the CSS** (in a `<style>` element, so the assertions can read it) to satisfy all requirements. Then paste the test script in the console.

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>R01 lab</title>
<style>
  /* YOUR CSS HERE */
</style>
</head>
<body>
  <div class="wrap">
    <span id="child" class="small">small</span>
    <button id="primary" class="btn" style="--btn-bg: rebeccapurple">Save</button>
    <button id="plain" class="btn p-0">Plain</button>
    <input id="field" value="text">
  </div>
</body>
</html>
```

**Requirements**

1. Standards mode (the doctype is already there).
2. Declare the layer order **first**, in one statement: `reset, base, components, utilities`.
3. `reset`: box-sizing and margin reset on all elements.
4. `base`: `body` sets `font: 16px/1.5 Georgia, serif` (unitless line-height). Form controls (`input, button`) inherit `font` and `color` from their parent.
5. `components`: `.wrap { font-size: 20px }`, `.small { font-size: 10px }`, and a button that exposes a custom-property hook: `background: var(--btn-bg, #2563eb)`, `padding: .5em 1em`. Write the button rule with a **deliberately higher specificity** than a single class (e.g. `.wrap .btn`).
6. `utilities`: `.p-0 { padding: 0 }` must beat the button's padding **without** `!important` and **without** matching its specificity.
7. No `!important` anywhere in the stylesheet.

**Test script (paste in the console):**

```js
(() => {
  const q = s => document.querySelector(s);
  const cs = (s, p) => getComputedStyle(q(s))[p];
  const css = document.querySelector('style').textContent;
  const t = (name, ok) => console[ok ? 'log' : 'error'](`${ok ? 'PASS' : 'FAIL'}  ${name}`);

  t('standards mode',                         document.compatMode === 'CSS1Compat');
  t('layer order declared first',             /@layer\s+reset\s*,\s*base\s*,\s*components\s*,\s*utilities\s*;/.test(css));
  t('no !important',                          !css.includes('!important'));
  t('unitless line-height inherited (15px)',  cs('#child', 'lineHeight') === '15px');
  t('input inherits body font',               cs('#field', 'fontFamily') === cs('body', 'fontFamily'));
  t('button inherits wrap font-size (20px)',  cs('#primary', 'fontSize') === '20px');
  t('button padding-left = 1em = 20px',       cs('#primary', 'paddingLeft') === '20px');
  t('button padding-top = .5em = 10px',       cs('#primary', 'paddingTop') === '10px');
  t('utility beats component (0px)',          cs('#plain', 'paddingLeft') === '0px');
  t('custom property hook works',             cs('#primary', 'backgroundColor') === 'rgb(102, 51, 153)');
  t('default hook fallback works',            cs('#plain', 'backgroundColor') === 'rgb(37, 99, 235)');
})();
```

**After it passes, answer in writing:**
(a) Which value stage produced `20px` for the button's padding? (b) Why does the utility win even though it has *lower* specificity? (c) What would happen to the result if you moved `.p-0` outside any layer, and if you moved the *component* rule outside any layer? (d) What does `font: inherit` do in terms of the defaulting step?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

1. UA, user, author. Normal: author > user > UA. Important (reversed): UA > user > author.
2. (a) Dropped; the rest of the block applies. (b) Dropped (an earlier valid declaration, if any, remains). (c) The **entire rule** is invalid and ignored.
3. `<link>` is discovered by the HTML parser/preload scanner and downloads in parallel; `@import` is discovered only after the importing sheet is fetched and parsed (serial chain). `<link rel="stylesheet">` blocks rendering and delays later scripts (a non-matching `media` doesn't block rendering).
4. Style calculation (cascade/specificity/inheritance bugs), layout (overflow, sizing, margin collapse), paint (expensive effects, clipping), composite (layering/animation issues).
5. Relevance → origin & importance → context → element-attached (inline) → layers → specificity → scope proximity → order of appearance.
6. Reversal lets users/UA enforce accessibility needs over author styles. Animations sit above normal author declarations (below important author); transitions are above everything.
7. When no declaration wins: inherited property → parent's computed value; otherwise → initial value.
8. Computed. Example: `line-height: 1.5` is inherited as a number, `150%` as a resolved length; `font-size: 1.2em` is inherited as px.
9. The UA stylesheet declares font properties on form controls, which beats inheritance. Fix: `input, button, select, textarea { font: inherit; }`.
10. By column `(IDs, classes/attrs/pseudo-classes, types/pseudo-elements)`, left to right. `#a .b:hover::before` = `(1,2,1)`; `:is(#a, .b)` = `(1,0,0)`; `:where(#a)` = `(0,0,0)`; `:root` = `(0,1,0)`; `html` = `(0,0,1)`.
11. No. `p` has its own declaration for `color`, so no defaulting/inheritance happens; ancestor specificity is irrelevant.
12. Normal: later layer wins; unlayered beats all layered. Important: reversed: earliest layer wins, and layered important beats unlayered important. Layers are compared before specificity.
13. Declared → cascaded → specified → computed (style stage) → used (layout) → actual (paint/device).
14. Computed: `font-size: 1.25em` → `20px`, `width: 50%` → `50%`. Used: `width: 50%` → `200px` after layout. Resolved: what `getComputedStyle` returns: computed for most; used for layout-dependent properties on rendered elements (`200px`).
15. `padding: 1em` → the element's own computed font-size; `font-size: 1.2em` → parent's computed font-size; `margin: 1rem` → the root element's computed font-size.
16. A `var()` declaration parsed fine, but after substitution the value is invalid for the property. The property behaves as `unset` (inherit if inherited, else initial), not the earlier declaration.
17. `initial` → `inline`; `unset` → `inline`; `revert` → `block`.
18. Quirks mode: legacy rendering behaviors, including case-insensitive class/ID matching.
</details>

<details markdown="1">
<summary><strong>Part B answers</strong></summary>

- **B1: `blue`.** Important declarations are in a higher tier (criterion 2), eliminating `#s p` and the inline normal. Between the two important ones, specificity `(0,2,0)` beats `(0,0,1)`.
- **B2: `red`.** Layer `b` is later; layers are compared before specificity, so `#x` loses.
- **B3:** `15px` (number inherited, 1.5 × 10px). With `150%`: `30px` (a length resolved on `.wrap`, inherited).
- **B4:** `font-size: 20px` (2 × 10px inherited from `html` via `body`); `padding-top: 10px` (.5 × 20); `padding-left: 20px`; `margin-top: 10px` (`1rem` × 10px root).
- **B5:** `auto` (initial). `10 px` is not a valid `<length>` (a space). The `var()` declaration is valid at parse time, wins the cascade, then is invalid at computed-value time → `unset` → initial `auto`. It doesn't fall back to `100px`.
- **B6:** `div` → `block`; `span` → `inline`; `li` → `list-item` (the UA stylesheet's declarations).
- **B7:** The whole first rule is dropped, so `h1`'s margin is the UA default (`0.67em` block margins); `color: red` applies (separate rule).
- **B8:** It animates. A running transition outranks all declarations (even important), and it interpolates computed values (`gray` → `blue`). `!important` only decides the end value.
- **B9:** `red`. In native nesting `&` behaves like `:is(.card, #hero)`, so the rule's specificity is `(1,1,0)`, higher than `.card .title` `(0,2,0)`, even though the element isn't in `#hero`.
- **B10:** `green`: same specificity throughout; the last declaration wins. At-rules (`@media`) don't add specificity or priority.
- **B11:** `0px` with `none`; `6px` with `solid`.
- **B12:** `block` (blockification: floated or absolutely positioned elements get a blockified computed `display`).
</details>

<details markdown="1">
<summary><strong>Part C answers (defects, symptoms, fixes)</strong></summary>

1. **No `<!DOCTYPE html>`** → quirks mode. Fix: add the doctype (and `<meta charset="utf-8">` + viewport meta).
2. **`@import` after a rule** (`body {…}`) → ignored. Fix: move it to the very top, or better, link `theme.css` with `<link>`.
3. **`--gap: 1 rem`** (space) → invalid length; `padding: var(--gap)` is IACVT → `padding: unset` → initial `0`. Fix: `1rem`.
4. **Missing `;` after `color: white`** → `color` and `padding` of `.btn` dropped (the merged declaration is invalid); `background` and `border` survive. Fix: add `;`.
5. **`//` comment** → the text becomes part of the next rule's selector → `.btn.danger` rule invalid and dropped. Fix: `/* … */`.
6. **`.link.active` `(0,2,0)` vs `#main-nav .link` `(1,1,0)`** → the ID rule wins, so the active link isn't black/bold *color-wise* (the bold still applies since no conflict). Fix without escalation: drop the ID (`.nav .link` or `.link`), and put `.link.active` after/with higher specificity than the base link rule (`.link { color:#555 } .link.active { color: black }`).
7. **`line-height: 150%`** → fixed length inherited by children with different font sizes. Fix: `1.5`.
8. **`.field` doesn't inherit `body`'s font** (UA sets form-control fonts). Fix: `input, button, select, textarea { font: inherit; }`. (Also `font-size: 1.1em` is then relative to the parent's font-size, not compounding with itself.)
9. **LVHA order**: `a:hover` before `a:link` (both `(0,1,1)`) → `:link` always overrides `:hover` on unvisited links. Fix: `a:link`, `a:visited`, `a:hover`, `a:active`/`a:focus-visible` in that order.
10. **`.menu a:focus-ring`** isn't a valid selector → the whole rule (including `.menu a`) is dropped. Fix: use `:focus-visible` or drop the pseudo-class; keep new selectors in separate rules when support is uncertain.
11. *(Bonus)* **Layers:** after declaring `@layer base, components, utilities;`, any leftover unlayered rules outrank all layered ones (normal declarations). Either layer everything or keep a deliberate `overrides` layer; never mix by accident.
</details>

<details markdown="1">
<summary><strong>Part D model review comments</strong></summary>

- `!important` on `.sidebar { width }`: it makes the width impossible to override from layout variants or media queries without another `!important`. Remove it; if something is beating it, fix the cause (specificity/order/layer) and document it.
- `#app .content .row .col .btn` `(1,4,0)`: an ID plus a long chain couples the button to page structure and sets a specificity every other button rule must now beat. Use a single class (`.btn`/`.btn--dense`), or a documented hook (`--btn-padding`).
- `.btn { padding: … !important }` plus an `@layer components { .btn { padding: 12px } }`: the same property is controlled in three places with three priorities; the layered one can never win (unlayered beats layered; important beats normal). Pick one location and layer, remove the others.
- Mixing unlayered with layered CSS silently inverts intent: the unlayered `.btn` overrides the layer. Move everything into layers (`base, components, utilities`).
- `.modal { z-index: 99999 !important }`: arms-race value; z-index only works within a stacking context (Lesson 20). Use a z-index scale (tokens) and fix the stacking context.
- `.title { font-size: 120%; line-height: 120% }`: percent line-height becomes a fixed length inherited by children. Use unitless `1.2`.
</details>

<details markdown="1">
<summary><strong>Part E: what a good answer contains</strong></summary>

1. **Checklist (in order):** Is the file loaded (Network)? Is the declaration flagged invalid/parse error (struck-through with warning)? Does the selector match (`$0.matches(...)`, state, DOM)? Is the `@media`/`@supports` active? Does a higher-priority declaration win (importance → inline → layers → specificity → order)? Is `var()` resolving (IACVT)? Does the property inherit/does a UA rule exist? Is it a *layout* issue rather than a style issue (Computed vs Styles)?
2. It returns the **resolved** value: for layout-dependent properties on a rendered element that is the **used** value in px (e.g. `50%` → `200px`, `auto` → real size, `box-sizing` and min/max effects included). For `display: none` it falls back to the computed value.
3. `!important` and specificity escalate because each override must out-shout the previous; important is a separate tier that's also reversed across origins/layers. Layers make the priority between groups explicit and independent of specificity (later layer wins; unlayered beats layered), so utilities/overrides don't need `!important` and vendor CSS can sit below everything.
</details>

<details markdown="1">
<summary><strong>Part F: what a good answer contains</strong></summary>

1. The algorithm that picks one declaration per property per element by origin/importance, context, inline, layers, specificity, order. 2. `#x`; A column beats any number of classes. 3. Inherit if inheritable, otherwise initial. 4. `rem` doesn't compound and respects the root/user setting; `em` is good when a component should scale with its own text (button padding, icon sizes). 5. Progressive enhancement: baseline value first, enhanced after (works for plain values), or `@supports`; `var()` breaks the duplicate-declaration trick. 6. `<link rel="stylesheet">` (and `@import` chains) block rendering; they also block later scripts. 7. `initial` = spec value (`display` → `inline`), `revert` = previous origin (UA) value (`block` for div). 8. Inspect: Styles vs Computed, check validity, selector match, media state, cascade criteria in order, `var()` resolution, then minimal repro. 9. Vendor CSS always loses to your layered/unlayered styles without specificity hacks. 10. Wrong width → layout stage (but cascade can supply the wrong *declared* value); wrong background → style stage (declared/cascaded) if the value is wrong, or paint if the value is right but rendering is off (clipping, blend).
</details>

<details markdown="1">
<summary><strong>Part G: reference solution and explanations</strong></summary>

```css
@layer reset, base, components, utilities;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; margin: 0; }
}

@layer base {
  body { font: 16px/1.5 Georgia, serif; }
  input, button, select, textarea { font: inherit; color: inherit; }
}

@layer components {
  .wrap  { font-size: 20px; }
  .small { font-size: 10px; }
  .wrap .btn {                              /* (0,2,0): deliberately heavier than a utility class */
    background: var(--btn-bg, #2563eb);
    padding: .5em 1em;
    border: 0;
  }
}

@layer utilities {
  .p-0 { padding: 0; }                      /* (0,1,0) but a later layer → wins */
}
```
(a) **Computed** stage: `1em` → own computed font-size (20px, inherited via `font: inherit`) → `20px`; `.5em` → `10px`.
(b) Layer order is compared before specificity; `utilities` is the last layer.
(c) `.p-0` unlayered → still wins (unlayered beats layered). **Component** rule unlayered → it would beat `utilities`' `.p-0` (unlayered beats layered), and `.p-0` would lose — the classic accident of mixing layered and unlayered CSS.
(d) `font: inherit` is a declaration with `inherit`, resolved at the specified stage to the parent's computed font values; it overrides the UA stylesheet's font declaration on form controls.
</details>

---

## Score yourself and plan the next review

| Result | What to do |
|---|---|
| ≥ 85% of Part A/B right without hints | Move on. You'll see these concepts again in R02 and the capstones. |
| 60–85% | Redo the missed items after 2 days (spaced repetition), re-reading only the relevant lesson sections. |
| < 60% | Re-read Lessons 02–04 *actively* (predict before reading each example), then redo Parts B and G in 3 days. |

**Misses by theme → re-read:** parsing/error recovery → Lesson 01 §4.3 · cascade order/importance → Lesson 02 §4.1–4.2 · inheritance → Lesson 02 §4.9 · specificity/layers → Lesson 03 §4.1, 4.6–4.8 · value stages → Lesson 04 §4.1–4.7.

**Key takeaways of Module 1**

- CSS is a declarative, error-tolerant rule system; **invalid things are dropped at the smallest unit** (except `var()`, which fails late).
- The cascade is a **lexicographic sort per element and property**: importance/origin → context → inline → layers → specificity → scope → order.
- **Layers come before specificity**; important reverses origins and layers; unlayered beats layered for normal declarations.
- Values move through **declared → cascaded → specified → computed → used → actual**; inheritance and animations use computed values; `getComputedStyle` returns resolved values.
- Debug by **naming the stage** and by comparing **Styles (declarations)** with **Computed (results)**.

## References

- CSS Cascading and Inheritance: <https://drafts.csswg.org/css-cascade/>
- CSS Syntax Module Level 3: <https://www.w3.org/TR/css-syntax-3/>
- Selectors Level 4 (specificity): <https://www.w3.org/TR/selectors-4/#specificity-rules>
- CSSOM (resolved values): <https://drafts.csswg.org/cssom/#resolved-values>
- MDN: CSS cascade and specificity: <https://developer.mozilla.org/en-US/docs/Web/CSS/Cascade>
- web.dev: Learn CSS: <https://web.dev/learn/css>
- Chrome for Developers: CSS DevTools: <https://developer.chrome.com/docs/devtools/css>

---

*Say `next` for Lesson 05 — Selectors I: Basic, Attribute, Combinators.*
