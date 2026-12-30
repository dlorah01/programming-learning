---
layout: default
title: "Review R05 — Responsive, Architecture, Variables (Lessons 29–35)"
---
# Review R05 — Responsive, Architecture, Variables (Lessons 29–35)

> Modules 10–12 — Responsive design, CSS architecture, custom properties and theming · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [29](29_media_queries.md) · [30](30_fluid_layout_and_images.md) · [31](31_container_queries.md) · [32](32_architecture_methodologies.md) · [33](33_layers_nesting_scope.md) · [34](34_custom_properties.md) · [35](35_property_tokens_theming.md)

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running the snippet in Chrome for Testing 153.0.8010.12 (Linux, Playwright) on 2026-11-25, in a 1000×700 viewport at DPR 1 and with the browser's colour scheme set to light, except where the question states otherwise (B1–B3 change the viewport width, B5 uses a 390px viewport at DPR 2, B14 runs in both colour schemes). B5 used intercepted image requests on a fake origin. The Part C page was run three ways: the broken page fails all 8 checks; fixing exactly one defect makes exactly that one check pass; the fully fixed page passes all 8. Six defects have a second valid fix, which I also ran (see the answers). The Part G starter fails all 8 checks and my reference solution passes all 8, with the browser's colour scheme set to light and to dark; I also edited single rules in the reference to see which checks react (listed in the answers). Part A answers restate the lessons' own measurements and reported support data; they were not re-measured here. Only Chrome was tested.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Viewport meta, media queries, boundaries, range syntax, `em` in queries, mobile-first | 29 | A, B, C, D, F |
| Fluid wrappers, `clamp()`/`min()`, image shape and reserved space, `srcset`/`sizes`/`<picture>`, `object-fit`, lazy loading | 30 | A, B, C, D, F |
| Container queries, containment costs, `cq*` units, style queries | 31 | A, B, C, D, G |
| Architecture: naming, specificity, source order, layers vs methodologies, shadow roots | 32 | A, C, D, E, F |
| `@layer`, `!important` reversal, nesting, `@scope`, specificity toolbox | 33 | A, B, C, D, G |
| Custom properties: scope, fallbacks, IACVT, where `var()` resolves, JS API | 34 | A, B, C, D, F |
| `@property`, tokens, theming, `color-scheme`, `light-dark()` | 35 | A, B, D, E, G |
| **Spiral back to Lessons 02–28** (cascade, box model, flex, grid, stacking) | 02–28 | A (last block), D, F |

---

## Part A — Closed-book retrieval (≈ 45 min)

Answer in your own words, in one to three sentences. Aim for the mechanism, not the definition.

### A1 — Media queries (Lesson 29)

1. What kind of question is a media query, and what does it add to specificity?
2. What does a missing viewport meta change on a phone, and what must you never put in it?
3. At exactly 600px, which of `(min-width: 600px)`, `(max-width: 600px)`, `(width < 600px)`, `(width >= 600px)` match? Which syntax avoids the overlap?
4. In `@media (min-width: 40em)`, what does an `em` mean when `html { font-size: 20px }`?
5. What happens to a query with no parentheses, and to one with an unknown feature?
6. When does a `matchMedia` `change` event fire, and how do you read the user's preference for reduced motion?

### A2 — Fluid layouts and images (Lesson 30)

{:start="7"}
7. Give a one-line fluid wrapper that is centred, never wider than 60rem and keeps 1rem gutters. What are its widths at 320 and 1400px?
8. Why does `img { max-width: 100% }` alone distort an image that has `width` and `height` attributes, and what fixes it?
9. How do the `width` and `height` attributes prevent layout shift?
10. How does the browser pick a file from `srcset` with `w` descriptors and `sizes`? What does it mean that `sizes` is "a promise"?
11. Which `<source>` in a `<picture>` wins? What do `object-fit: cover` and `contain` do, and does either change the box?
12. What does `loading="lazy"` do for a `display: none` image?

### A3 — Container queries (Lesson 31)

{:start="13"}
13. What must an ancestor declare to be a container, and which element does `@container` style?
14. Which container answers when there are several ancestors, and how do you reach one further out?
15. What happens to the width of an `inline-size` container that is a flex item with no `flex` or width?
16. What box do `cqw` and `cqi` measure, and what does `em` mean inside a container query?
17. Which query kinds are Baseline Widely available, and which are not?

### A4 — Architecture (Lesson 32)

{:start="18"}
18. Which three properties of CSS does an architecture manage?
19. Two rules have equal specificity: the BEM modifier is written before its element rule. Who wins?
20. Why does a plain unlayered rule beat a layered utility?
21. What crosses a shadow-root boundary, and what does not?
22. What is the specificity of an Angular emulated-encapsulation selector `.btn[_ngcontent-a]`?

### A5 — Layers, nesting, scope (Lesson 33)

{:start="23"}
23. How is layer order decided, and does re-opening a layer move it?
24. Layered `!important` against unlayered `!important`: who wins, and what about `!important` in three layers?
25. What is the specificity of `.a, #nope { & .c {} }`?
26. Does `.card { &__title {} }` style `.card__title`?
27. In `@scope (.card)`, does a bare `div` match `<div class="card">`? What do `:scope` and `&` mean?
28. In which order do specificity, scope proximity and source order apply? Where do layers sit?
29. What does `@import url(legacy.css) layer(legacy)` do for old CSS?

### A6 — Custom properties (Lesson 34)

{:start="30"}
30. When does a `var()` fallback apply, and what counts as "missing"?
31. `--pad: banana; padding: 10px; padding: var(--pad)`. Result, and why?
32. Where is `--a: var(--b)` resolved?
33. Is an empty custom property value valid? What does `--c: ;` do to `color: var(--c, red)`?
34. Where can `var()` not be used?
35. How do you set, read and remove a custom property in JavaScript?

### A7 — `@property` and theming (Lesson 35)

{:start="36"}
36. Which descriptors does `@property` need? Name four reasons a registration is ignored.
37. What does an invalid value do on a registered property, depending on `inherits`?
38. Why can a registered property be animated and an unregistered one not?
39. What do you need for `light-dark()` to follow the user's colour scheme? What does `color-scheme: dark` change besides your own colours?
40. Where is `light-dark()` evaluated in an unregistered variable, and in a registered `<color>`?
41. Why does overriding only a primitive token leave a semantic token stale, and how do you fix it?
42. What are the support levels of `@property`, `light-dark()`, `color-scheme` and `prefers-color-scheme`?

### A8 — Spiral back (Lessons 02–28)

{:start="43"}
43. State the cascade ladder from importance down to source order, without layers or scope.
44. What does `box-sizing: border-box` change in the width calculation?
45. Why does a flex child not shrink below its content, and how do you allow it?
46. What does `1fr` really mean in a grid track, and what is the safe form?
47. Name four things that create a stacking context.
48. Why does a sticky sidebar in a grid or flex row never stick, and what fixes it?

---

## Part B — Predict the result (closed-book, ≈ 45 min)

Write your prediction before reading the answers. All examples are snippets you can run in a blank page; assume a 1000×700 viewport, DPR 1 and a light browser colour scheme unless stated. `* { box-sizing: border-box }` and `body { margin: 0 }` apply to every snippet.

**B1.** The viewport is exactly 600px wide. Which of these match: `(min-width: 600px)`, `(max-width: 600px)`, `(width < 600px)`, `(width >= 600px)`, `(max-width: 599.98px)`?

**B2.** `html { font-size: 20px }`. Does `@media (min-width: 40em)` match at viewport widths 630, 650 and 700px?

**B3.** `#w { width: min(100% - 2rem, 60rem); margin-inline: auto }` as a block in `body`. Width and left edge at viewport widths 320, 600 and 1400px?

**B4.** An `<img width="800" height="400">` (the file is 800×400) in a 300px-wide box, with only `img { max-width: 100% }`. What size is the image box?

**B5.** `<img srcset="/400.png 400w, /800.png 800w, /1600.png 1600w">` in a 390px-wide viewport at DPR 2. Which file is chosen (a) with `sizes="50vw"`, (b) with no `sizes`, (c) with `sizes="300px"`?

**B6.** Two boxes, both `container-type: inline-size; width: 400px`. `#c` has `padding: 20px`; `#d` has none. Each holds `<p class="k">`. The rules are `@container (width >= 400px) { #c, #d, .k { color: red } }`, with `.k` blue by default. Which of `#c`, `#c .k`, `#d`, `#d .k` are red?

**B7.** `#c { container-type: inline-size; width: 300px; padding: 30px }` with a child `width: 50cqw; margin: 0`. Child width? And what is the width of `<div style="container-type: inline-size">text</div>` as a flex item in a row `display: flex`?

**B8.** `@layer a, b; @layer b { .s { color: red } } @layer a { .s { color: blue } } .s { color: green }`. Colour of `<p class="s">`? Now every `color` in all three rules gets `!important`. Colour?

**B9.** (a) `.a, #nope { & .c { color: red } }` and a later `.a.a.a .c { color: blue }` on `<div class="a"><p class="c">`. (b) `.q { .r { color: red } }` and a later `.r { color: blue }`. (c) `.m { &__t { font-weight: 700 } }` on `<div class="m"><p class="m__t">`. Results?

**B10.** `@scope (.card) to (.slot) { p { color: red } }`. The markup is `<div class="card"><p id="in"><div class="slot"><p id="hole"></div></div><p id="out">`. Colours of `#in`, `#hole`, `#out`? And `@scope (.card) { p.y { color: red } }` written *before* an unscoped `p.y { color: blue }`, with `<p class="y">` inside `.card`?

**B11.** `p { --pad: banana; padding: 10px }` then `p { padding: var(--pad, 4px) }`. Padding?

**B12.** `.root { --b: blue; --a: var(--b) } .dark { --b: red } p { color: var(--a) }` with `<div class="root"><div class="dark"><p>`. Colour?

**B13.** `@property --n { syntax: '<number>'; inherits: true; initial-value: 7 }` and `@property --m { syntax: '<number>'; inherits: false; initial-value: 7 }`. A `div` sets `--n: 3; --m: 3`; its child `p` sets both to `banana`. Computed `--n` and `--m` on the `p`? And with `@property --w { syntax: '<length>'; inherits: true; initial-value: 0px }`, `div { font-size: 10px; --w: 2em }`, `p { font-size: 20px; width: var(--w) }`: the width?

**B14.** `p { color: light-dark(red, blue) }`. Colour of (a) a plain `<p>`, (b) a `<p>` in a `div` with `color-scheme: light dark`, (c) a `<p>` in a `div` with `color-scheme: light dark` whose own `<p>` is inside `.f { color-scheme: light }`, when the browser is set to light and when it is set to dark?

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

A product page was assembled by several people and has **eight defects**, one per numbered CSS rule. Save it as `broken.html`, open it in Chrome (1000×700 viewport, light colour scheme), read the console and fix the page until every check passes. **Keep each fix minimal and explain it in a comment.**

**Rules of the exercise**

- Do not edit the test script; do not use `!important`.
- Fix the CSS, not the HTML structure (the markup is fine).
- Several defects have more than one valid fix; pick the one you can justify.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R05 — Product page (broken)</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 12px; font: 14px/1.4 system-ui, sans-serif; }
  section { margin: 0 0 14px; }
  h2 { font-size: 12px; margin: 0 0 4px; color: #555; }
  .box > * { background: #cde; outline: 1px solid #357; }

  /* 1. a column that should be half of its 400px wrapper from 700px up */
  #w1 { width: 400px; background: #eef; }
  @media (min-width: 700px) { #r1 { width: 50%; } }
  #r1 { width: 100%; background: #cde; height: 20px; }

  /* 2. a product photo (800x400 file) in a 300px column must keep its shape */
  #w2 { width: 300px; background: #eef; }
  #w2 img { max-width: 100%; display: block; }

  /* 3. a card that lays out as a row once its own box is 400px or wider */
  #c3 { container-type: inline-size; width: 500px; background: #eef; }
  #c3 .item { display: flex; flex-direction: column; gap: 4px; }
  #c3 .item > * { background: #cde; outline: 1px solid #357; padding: 2px; }
  @container (width >= 400px) { #c3 { flex-direction: row; } }

  /* 4. two columns of a toolbar; the second one is a container for its own children */
  #r4 { display: flex; width: 400px; background: #eef; }
  #r4 > div { background: #cde; outline: 1px solid #357; }
  #r4 .side { container-type: inline-size; }

  /* 5. a button with a utility class that should always win */
  @layer base, components, utilities;
  @layer utilities { .u-red { color: red; } }
  .btn { color: blue; padding: 4px 8px; }

  /* 6. BEM + nesting */
  .panel { padding: 4px; background: #eef;
    &__title { font-weight: 700; margin: 0; } }

  /* 7. spacing token */
  :root { --Gap: 12px; }
  #b7 { background: #eef; }
  #b7 .x { padding: var(--gap, 4px); background: #cde; }

  /* 8. a theme scope inside the page */
  .root8 { --b: blue; --a: var(--b); }
  .dark8 { --b: red; }
  #t8 { color: var(--a); }
</style>

<section><h2>1</h2><div id="w1"><div id="r1"></div></div></section>
<section><h2>2</h2><div id="w2"><img id="i2" width="800" height="400" alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='400'%3E%3Crect width='800' height='400' fill='%23357'/%3E%3C/svg%3E"></div></section>
<section><h2>3</h2><div id="c3"><div class="item"><b>title</b><span>text</span></div></div></section>
<section><h2>4</h2><div id="r4"><div class="main">main</div><div class="side">side</div></div></section>
<section><h2>5</h2><button id="b5" class="btn u-red">Buy</button></section>
<section><h2>6</h2><div class="panel"><p id="p6" class="panel__title">Title</p></div></section>
<section><h2>7</h2><div id="b7"><div class="x" id="x7">x</div></div></section>
<section><h2>8</h2><div class="root8"><div class="dark8"><p id="t8">themed text</p></div></div></section>

<script>
  const $ = s => document.querySelector(s), r = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e);
  const checks = [
    ['1 the column is half of its wrapper at a 1000px viewport', () => Math.abs(r($('#r1')).width - 200) < 0.5],
    ['2 the photo keeps its 2:1 shape in the 300px column', () => { const b = r($('#i2')); return Math.abs(b.width / b.height - 2) < 0.02; }],
    ['3 the card item is laid out as a row', () => cs($('#c3 .item')).flexDirection === 'row'],
    ['4 the second toolbar column is at least 100px wide', () => r($('#r4 .side')).width >= 100],
    ['5 the utility class makes the button red', () => cs($('#b5')).color === 'rgb(255, 0, 0)'],
    ['6 the panel title is bold (700)', () => cs($('#p6')).fontWeight === '700'],
    ['7 the spaced box has 12px padding', () => cs($('#x7')).paddingTop === '12px'],
    ['8 the text inside the dark scope is red', () => cs($('#t8')).color === 'rgb(255, 0, 0)'],
  ];
  addEventListener('load', () => {
    let ok = 0;
    checks.forEach(([n, f]) => { let v = false; try { v = f(); } catch (e) {} ok += v; console.log(v ? 'PASS' : 'FAIL', n); });
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title += ' ' + ok + '/' + checks.length;
  });
</script>
```

---

## Part D — Code review (≈ 20 min)

A teammate sent this stylesheet. Write review comments for every problem you can find (there are at least 14), each with a fix and the lesson that explains it.

```css
@media (max-width: 768px) { .nav { display: none; } }                                  /* 1 */
@media (min-width: 768px) { .nav { display: flex; } }                                  /* 2 */
/* <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no"> */ /* 3 */
img { width: 100%; }   /* <img width="800" height="400" src="…"> */                     /* 4 */
/* <img srcset="a.jpg 400w, b.jpg 800w" sizes="100vw"> used as a 120px avatar */         /* 5 */
.card { container-type: inline-size; }
@container (min-width: 400px) { .card { grid-template-columns: 1fr 2fr; } }             /* 6 */
.toolbar { display: flex; }  .toolbar .cell { container-type: inline-size; }           /* 7 */
.btn { background: blue; }   @layer utilities { .u-red { background: red; } }           /* 8 */
@import url("vendor.css");   @layer reset, base, components;                            /* 9 */
.card { &__title { margin: 0; } }                                                       /* 10 */
.a, #hero { & .b { color: red; } }                                                      /* 11 */
@scope (.card) { div { border: 1px solid; } }  /* expects the .card element itself */    /* 12 */
:root { --Space: 8px; }  .x { margin: var(--space); }                                   /* 13 */
@media (min-width: var(--bp)) { .x { display: none; } }                                 /* 14 */
@property --gap { syntax: '<length>'; inherits: false; }                                /* 15 */
:root { --blue: #357; --accent: var(--blue); }  [data-theme="dark"] { --blue: #8ab; }   /* 16 */
:root { --bg: light-dark(#fff, #111); }  body { background: var(--bg); }                /* 17 */
.hero { width: light-dark(100px, 200px); }                                              /* 18 */
```

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain each to an imaginary colleague who knows JavaScript but not CSS. Use a drawing and at most six sentences each, without jargon you have not defined.

1. Why does a rule inside `@layer utilities` lose to an ordinary rule that is not in any layer?
2. What is the difference between a registered and an unregistered custom property, with one example where it changes the result?
3. When would you use a container query instead of a media query?

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

One or two sentences each, in 30 seconds.

1. Mobile-first or desktop-first, and why?
2. How do you stop an image from distorting or from shifting the layout?
3. What does `sizes` tell the browser?
4. When does `@container` not match?
5. How do you migrate a legacy stylesheet to layers?
6. How does `&` change specificity in nesting?
7. What is IACVT, in one sentence?
8. How do you implement dark mode with a manual override?
9. How do you give a component a styling API through shadow DOM?
10. How do you keep specificity low in a large codebase?

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build a **themeable catalog**: a fluid page wrapper, a card that becomes two columns when its own container is wide enough, a button coloured by a registered `--accent`, a light/dark theme with a manual override, and a utility class, all organised with layers and native nesting. Start from the skeleton, write the CSS where marked, and use the test script to check yourself. Target: all 8 checks pass in Chrome. Run it with your operating system in light mode and again in dark mode; the result must be the same.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R05 — Themeable catalog</title>
<style>
  /* TODO: your CSS. Required: a layer statement, a registered --accent, components in a layer, nesting,
     a container query, light/dark theming, and a utilities layer. */
</style>

<div id="page">
  <header><h1>Catalog</h1></header>
  <div id="wrap">
    <article class="card" id="c1"><h2 class="card__title">Lamp</h2><p>A desk lamp.</p><button class="btn">Buy</button></article>
    <article class="card u-hidden" id="c2"><h2 class="card__title">Hidden</h2><p>Not shown.</p><button class="btn">Buy</button></article>
  </div>
  <div id="scope"><button class="btn" id="scoped">Scoped button</button></div>
</div>

<script>
  const $ = s => document.querySelector(s), cs = e => getComputedStyle(e);
  const rules = (list) => [...list].flatMap(r => [r, ...(r.cssRules ? rules(r.cssRules) : [])]);
  const all = () => [...document.styleSheets].flatMap(s => { try { return rules(s.cssRules); } catch (e) { return []; } });
  const tops = () => [...document.styleSheets].flatMap(s => [...s.cssRules]);
  const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const cols = (e) => cs(e).gridTemplateColumns.split(' ').filter(x => x && x !== 'none').length;
  const checks = [
    ['1 the layer statement is exactly reset, base, components, utilities', () => tops().some(r => r instanceof CSSLayerStatementRule && r.nameList.join() === 'reset,base,components,utilities')],
    ['2 --accent is registered as a <color>', () => { const d = document.documentElement; d.style.setProperty('--accent', '#357'); const v = cs(d).getPropertyValue('--accent'); d.style.removeProperty('--accent'); return v === 'rgb(51, 85, 119)'; }],
    ['3 .card and .btn rules live in the components layer and no unlayered rule names them', () => {
        const inComp = tops().filter(r => r instanceof CSSLayerBlockRule && r.name === 'components').flatMap(r => rules(r.cssRules)).filter(r => r.selectorText);
        const loose = tops().filter(r => r.selectorText && /\.(card|btn)\b/.test(r.selectorText));
        return inComp.some(r => /\.card\b/.test(r.selectorText)) && inComp.some(r => /\.btn\b/.test(r.selectorText)) && loose.length === 0; }],
    ['4 at least one rule uses native nesting', () => all().some(r => r instanceof CSSStyleRule && r.cssRules.length > 0)],
    ['5 the card is one column when #wrap is 300px and two when it is 500px', () => { const w = $('#wrap'); w.style.width = '300px'; const a = cols($('#c1')); w.style.width = '500px'; const b = cols($('#c1')); w.style.width = ''; return a === 1 && b === 2; }],
    ['6 data-theme="dark" gives a dark page, "light" a light one, in either OS setting', () => { const h = document.documentElement, o = h.getAttribute('data-theme'); h.setAttribute('data-theme', 'dark'); const d = lum(cs(document.body).backgroundColor);
        h.setAttribute('data-theme', 'light'); const l = lum(cs(document.body).backgroundColor); o === null ? h.removeAttribute('data-theme') : h.setAttribute('data-theme', o); return d < 0.2 && l > 0.8; }],
    ['7 setting --accent on #scope recolours the button inside it', () => { const s = $('#scope'); s.style.setProperty('--accent', 'rgb(255, 0, 0)'); const v = cs($('#scoped')).backgroundColor; s.style.removeProperty('--accent'); return v === 'rgb(255, 0, 0)'; }],
    ['8 .u-hidden hides a card, and #page is min(100% - 2rem, 60rem) wide and centred', () => { const p = $('#page').getBoundingClientRect(), W = document.documentElement.clientWidth, want = Math.min(W - 32, 960);
        return cs($('#c2')).display === 'none' && cs($('#c1')).display === 'grid' && Math.abs(p.width - want) < 1 && Math.abs(p.left - (W - p.width) / 2) < 1; }],
  ];
  addEventListener('load', () => {
    let ok = 0;
    checks.forEach(([n, f]) => { let v = false; try { v = f(); } catch (e) {} ok += v; console.log(v ? 'PASS' : 'FAIL', n); });
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title += ' ' + ok + '/' + checks.length;
  });
</script>
```

**Written questions (answer after the checks pass):**

1. Where is `light-dark()` evaluated in your solution, and what would change if `--bg` were registered as a `<color>`?
2. Why must `.btn` and `.card` be inside a layer, and what would happen to `.u-hidden` if they were not?
3. What would break in check 7 if your button read a semantic token such as `--btn-bg: var(--accent)` declared on `:root`?
4. Which single rule, if removed, would make check 5 fail, and why does check 4 still pass if only the `.card__title` nesting is removed?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1.** 1. A boolean question about the environment, re-evaluated when it changes; it adds **no specificity** (order decides ties). 2. With no meta, a phone uses a ~980px layout viewport; `width=device-width` uses the device width. Never put `user-scalable=no` (do not block zoom). 3. `min-width: 600` and `max-width: 600` and `(width >= 600px)` match; `(width < 600px)` and `max-width: 599.98px` do not. The range syntax (`(width < 600px)` / `(width >= 600px)`) avoids the overlap; support: Chrome 104, Edge 104, Firefox 102, Safari 16.4 (reported). 4. `em` and `rem` in queries use the initial 16px, not the page's font size: `40em` = 640px. 5. A query without parentheses is `not all`; an unknown feature is kept but false. 6. It fires only when the result flips; `(prefers-reduced-motion: reduce)` (or the bare feature).

**A2.** 7. `width: min(100% - 2rem, 60rem); margin-inline: auto` → 288px at 320 and 960px at 1400 (L30, measured; B3 repeats it). 8. The `height` attribute sets a fixed height, so a width capped at 300px keeps 400px of height (300×400); add `height: auto`. 9. They give the image an aspect ratio before it loads (`aspect-ratio: auto 800 / 400`), so the box does not jump (layout shift 0 vs 0.0571 in my L30 measurement). 10. The slot width comes from `sizes`; the browser takes the smallest candidate at least slot × DPR (else the largest). `sizes` is a promise: a 300px image declared `100vw` fetched 1600w. 11. The first matching `<source>`. `cover` crops and `contain` letterboxes; neither changes the box. 12. A `display: none` lazy image never loads (L30).

**A3.** 13. `container-type: inline-size` (or `size`), or the `container` shorthand; `@container` styles **descendants only**. 14. The nearest qualifying ancestor; a **named** query reaches past a nearer container. 15. Width **0**. 16. The container's **content box**; `em` is the container's font size (in a media query it is the initial 16px). 17. Size queries: Widely available since 2025-08-14. Style queries: Newly available since 2026-05-19. Scroll-state queries: limited availability (all reported in L31).

**A4.** 18. One global class namespace, specificity, and source order. 19. The element rule (equal specificity: later wins), so the modifier loses. 20. Unlayered rules sit above every layer in the normal cascade. 21. Inheritance, custom properties and `::part()`; selectors from outside do not. 22. (0,2,0): a class plus an attribute.

**A5.** 23. By declared order, or by first mention when there is no statement; reopening a layer does not move it. 24. Layered `!important` wins over unlayered `!important`; across three layers with `!important`, the **first** layer wins. 25. (1,1,0): `&` takes the most specific item of its list, even though only `.a` matches. 26. No: native nesting does not concatenate. 27. No: a bare selector selects descendants of the root; `:scope` and `&` are the root. 28. Specificity, then proximity, then source order; layers come before all of them, and specificity beats proximity. 29. It puts all of that stylesheet's rules into the `legacy` layer, so a plain rule in a later layer beats an `#nav .btn.primary` rule.

**A6.** 30. Only when the variable is missing: undeclared, set to `initial`, or in a cycle. 31. 0px: the declaration is invalid at computed-value time; the earlier `10px` is not used, and the fallback would not help either. 32. On the element that declares it. 33. Yes; `--c: ;` is valid, so the fallback is not used and `color` is IACVT (black, the inherited default). 34. In a media query, a selector, a property name, as a whole declaration, and inside `url()`. 35. `style.setProperty('--x', v)`, `getComputedStyle(el).getPropertyValue('--x')`, `style.removeProperty('--x')`; `el.style['--x']` is `undefined`.

**A7.** 36. `syntax`, `inherits` and `initial-value` (the last may be omitted only with `syntax: '*'`). Ignored: no initial value, a relative initial value such as `2em`, no `syntax`, and a rule inside a shadow root. 37. It behaves like `unset`: `inherits: true` takes the parent's value, `inherits: false` takes the initial value. 38. A registered property has a type, so the browser can interpolate it; an unregistered one is text and flips at the midpoint (and no transition is created). 39. `color-scheme: light dark` on an ancestor, plus a user preference for dark. `color-scheme: dark` also changes the default text colour, `Canvas` and `CanvasText` (Chrome values in L35). 40. Unregistered: where it is used. Registered `<color>`: where it is declared. 41. A semantic token such as `--a: var(--b)` is resolved on the element that declares it; re-declare it in the theme scope (`.root, .dark { --a: var(--b) }`). 42. `@property`: Baseline Newly available (2024-07-09); `light-dark()`: Widely available since 2026-11-13; `color-scheme` Widely available since 2024-08-03; `prefers-color-scheme` Widely available since 2022-07-15 (all reported in L35).

**A8.** 43. Importance (and origin), then specificity, then source order. 44. `width` includes padding and border, so the content box is what remains. 45. The automatic minimum size (`min-width: auto`) is the content's minimum; set `min-width: 0` or make the item a scroll container. 46. `1fr` is `minmax(auto, 1fr)`, so a content-based floor can blow out the grid; the safe form is `minmax(0, 1fr)`. 47. Any of `position` + `z-index`, `opacity < 1`, `transform`, `filter`, `isolation: isolate`, `contain: layout` or `paint`. 48. A stretched item is as tall as its row, so it has nothing to scroll past: `align-self: start`.

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

**B1.** `(min-width: 600px)` **true**; `(max-width: 600px)` **true**; `(width < 600px)` **false**; `(width >= 600px)` **true**; `(max-width: 599.98px)` **false**. The first two overlap at exactly 600. (L29)

**B2.** 630px **false**, 650px **true**, 700px **true**: `40em` is 640px, because queries use the initial 16px, not the 20px of `html`. (L29)

**B3.** 320px: **288px wide, left 16**. 600px: **568px, left 16**. 1400px: **960px, left 220**. (L30)

**B4.** **300 × 400**: the width is capped, but the height attribute keeps 400px. (L30)

**B5.** (a) **`/400.png`** (slot 195px × 2 = 390 → 400w). (b) **`/800.png`** (100vw = 390 × 2 = 780 → 800w). (c) **`/800.png`** (300 × 2 = 600 → 800w). (L30)

**B6.** Only **`#d .k`** is red; `#c .k` stays **blue**, and `#c` and `#d` themselves are never red. In `#c` (`box-sizing: border-box`, 20px padding) the container's content box is 360px, so `(width >= 400px)` is false; in `#d` it is 400px. A container never matches its own query. (L31)

**B7.** The child is **120px** (50cqw of the 240px content box). The `inline-size` container flex item is **0px** wide. (L31)

**B8.** Normal: **green** (unlayered beats layered). With `!important` everywhere: **blue**, the first layer `a`; layered `!important` also beats the unlayered `!important` one (measured separately: layer `b` red, layer `a` blue, unlayered green, all important, gave blue). (L32, L33)

**B9.** (a) **red**: `&` is (1,1,0) because of `#nope`. (b) **red**: the nested rule is (0,2,0) and beats the later `.r`. (c) **400**: `&__t` does not concatenate. (L33)

**B10.** `#in` **red**, `#hole` **black**, `#out` **black**. The scoped `p.y` written first against an unscoped `p.y` written later (same specificity, element inside `.card`): **red**, because proximity beats source order. (L33)

**B11.** **0px**: the variable exists, so the fallback is not used, and the declaration is invalid at computed-value time. (L34)

**B12.** **blue**: `--a` was resolved on `.root`. (L34, L35)

**B13.** `--n` is **3** (invalid value acts like `unset`; it inherits), `--m` is **7** (the initial value). The width is **20px**: the registered `--w` was computed at the 10px parent. (L35)

**B14.** Browser light: (a) red, (b) red, (c) red. Browser dark: (a) **red** (no `color-scheme`), (b) **blue**, (c) **red** (the inner `light` scope). (L35)

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

**Defects and fixes (each makes exactly one check pass; the fully fixed page passes 8/8).**

1. Source order: the base `#r1 { width: 100% }` came after the media query and won (a media query adds no specificity). Move the base rule before the query. Also valid, and run: keep the order but wrap the base width in `@media (width < 700px)` (L29).
2. `#w2 img { max-width: 100%; height: auto; }`: the `height` attribute kept 400px (300×400) (L30).
3. The container never matches its own query: select a descendant, `@container (width >= 400px) { #c3 .item { flex-direction: row; } }` (L31).
4. An `inline-size` container with no size as a flex item is 0 wide: `#r4 .side { flex: 1 }`. Also valid, and run: `flex: none; width: 150px` (L31).
5. The unlayered `.btn` beats the layered `.u-red`: put it in a layer, `@layer components { .btn { … } }` (declared before `utilities`). Also valid, and run: drop the layer from `.u-red` and write it after `.btn` (same specificity, later wins), though that gives up the architecture (L32, L33).
6. Native nesting does not concatenate: `& .panel__title { … }` (run), or write `.panel__title { … }` outside the block (run) (L33).
7. A typo in the name (`--Gap` against `var(--gap, 4px)`): rename the declaration to `--gap`; also valid: write `var(--Gap, 4px)` (names are case-sensitive) (L34).
8. The semantic token `--a` was resolved on `.root8`: re-declare it where `--b` changes, `.root8, .dark8 { --a: var(--b); }` (run), or put `--a: var(--b)` into `.dark8` (run) (L35).

</details>

<details markdown="1">
<summary><strong>Part D answers (at least these 18)</strong></summary>

1. A `max-width` desktop-first query hides the nav; prefer mobile-first with `min-width` and no overrides to undo (L29).
2. The two queries overlap at exactly 768px, and equal-weight rules then fall to source order; use range syntax, `(width <= 768px)` and `(width > 768px)` (L29).
3. `user-scalable=no` blocks zoom: remove it (L29).
4. `width: 100%` with a `height` attribute distorts the image: add `height: auto` (or `aspect-ratio`) (L30).
5. `sizes="100vw"` for a 120px avatar promises a full-width image, so the browser fetches too large a file: `sizes="120px"` (L30).
6. A container never matches its own query: style a descendant (L31).
7. An `inline-size` container flex item has no width: give it `flex: 1` or a width (L31).
8. The unlayered `.btn` beats the layered utility: layer everything and declare the order once (L32, L33).
9. `@import` without `layer()` brings in unlayered rules that beat every layer (and `@import` must precede other rules, a spec rule I did not re-measure); `@import url("vendor.css") layer(vendor)` with `vendor` in the statement (L33).
10. `&__title` does not concatenate: write the full class name (L33).
11. `#hero` in the list makes `&` (1,1,0) for all branches: drop the id or use `:where()` (L33).
12. A bare `div` in `@scope (.card)` does not match the `.card` element; use `:scope` (L33).
13. `--Space` and `var(--space)` differ in case, and with no fallback the margin is invalid at computed-value time: fix the name and add a fallback if the variable can be missing (L34).
14. `var()` does not work in a media query: use a literal value, a preprocessor or a container (L34).
15. A registration without `initial-value` is ignored (and a registration in a component's shadow root would be ignored too): add `initial-value: 0px`, and keep it in a global stylesheet (L35).
16. `--accent: var(--blue)` is resolved on `:root`, so the dark theme's `--blue` does not reach it: declare `--accent` on `:root, [data-theme]` (L35).
17. `light-dark()` needs `color-scheme: light dark` on an ancestor, or it always returns the first colour (L35).
18. `light-dark()` accepted colours only in my measurement, so the `width` declaration is invalid: use a media query or tokens (L35).
Spiral extra: a `data-theme` toggle should also set `color-scheme`, so that the browser's own UI follows (L35).

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

1. Must mention: unlayered rules sit above all layers in the normal cascade; layer order only ranks layered rules among themselves; fix by layering everything and declaring the order once; `!important` reverses it.
2. Must mention: registered = typed, validated, computed where declared, animatable, with an initial value; unregistered = text resolved where used; for instance `2em` (20px vs 40px) or `light-dark()` in a nested scheme.
3. Must mention: the component's own box, not the viewport; reuse in different places; descendants only; containment cost (width 0 for flex items).

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1. Mobile-first: base for the smallest case, `min-width` adds; fewer overrides. 2. `height: auto` and `max-width: 100%`; width and height attributes or `aspect-ratio`. 3. The slot width the image will have. 4. Self query, a non-container ancestor, an inline box. 5. Declare the order, `@import … layer(legacy)`, new code in higher layers, delete legacy as you go. 6. `&` takes the most specific item of its list. 7. A `var()` result invalid for its property: `unset` behaviour, no earlier fallback. 8. `color-scheme` + `light-dark()` tokens + a `data-theme` attribute that forces `color-scheme`. 9. Custom properties and `::part()`. 10. Single-class selectors, `:where()` for defaults, layers for groups, `!important` only in utilities.

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference solution** (replace the TODO comment in the starter's `<style>` with this; all 8 checks pass, with the browser in light and in dark mode):

```css
@layer reset, base, components, utilities;
  @property --accent { syntax: '<color>'; inherits: true; initial-value: #357; }

  @layer reset { *, *::before, *::after { box-sizing: border-box; } body { margin: 0; } }

  @layer base {
    :root { color-scheme: light dark; --bg: light-dark(#fff, #121212); --fg: light-dark(#222, #eee); }
    [data-theme="light"] { color-scheme: light; }
    [data-theme="dark"]  { color-scheme: dark; }
    body  { background: var(--bg); color: var(--fg); font: 14px/1.4 system-ui, sans-serif; }
    #page { width: min(100% - 2rem, 60rem); margin-inline: auto; }
    #wrap { container-type: inline-size; }
  }

  @layer components {
    .card { display: grid; gap: .5rem; padding: 1rem; border: 1px solid;
      .card__title { margin: 0; }
      @container (width >= 400px) { grid-template-columns: 8rem 1fr; } }
    .btn  { background: var(--accent); color: #fff; border: 0; padding: .5rem 1rem; }
  }

  @layer utilities { .u-hidden { display: none; } }
```

**What I changed in the reference, and which checks reacted:** removing the `@property` rule failed check 2; moving `.btn` out of the layer failed check 3; removing `container-type` failed check 5; removing the `[data-theme]` rules failed check 6; replacing `light-dark()` with a fixed colour failed check 6; removing the layer statement failed check 1; reordering the statement to `utilities, reset, base, components` failed checks 1 and 8; replacing the `width` of `#page` by `700px` failed check 8; flattening **both** nested rules (the title and the `@container`) failed check 4. Removing only the `.card__title` nesting still passes 8/8, because the nested `@container` also counts. Moving `.u-hidden` out of its layer **still passes** 8/8: an unlayered utility beats the layers, so check 8 does not enforce the layer, and nothing here would catch it later.

**Written answers.** 1. On `body`, using the used scheme there (`html[data-theme]` sets `color-scheme` and it inherits); a registered `<color>` would be computed once on `:root`, so a nested scope with another scheme would keep `:root`'s colour. 2. Unlayered rules beat every layer: an unlayered `.card { display: grid }` would beat the layered `.u-hidden` and the card would stay visible. 3. `--btn-bg` would be resolved on `:root` (stale): setting `--accent` on `#scope` would not reach it; declare the token where it is used or on `:root, #scope`. 4. Removing `container-type: inline-size` from `#wrap`: the query would have no container; check 4 passes because `.card` also contains a nested `@container`.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (48 items) | 48 | |
| B (14 items) | 14 | |
| C (8 defects) | 8 | |
| D (≥ 14 problems found) | 14 | |
| G (8 checks + 4 written) | 12 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** media queries and viewport → [Lesson 29](29_media_queries.md) · fluid layout and images → [Lesson 30](30_fluid_layout_and_images.md) · container queries → [Lesson 31](31_container_queries.md) · architecture and methodologies → [Lesson 32](32_architecture_methodologies.md) · layers, nesting and scope → [Lesson 33](33_layers_nesting_scope.md) · custom properties → [Lesson 34](34_custom_properties.md) · `@property`, tokens and dark mode → [Lesson 35](35_property_tokens_theming.md).

**Key takeaways of Modules 10–12**

- A media query asks about the environment and adds no specificity; a container query asks about the parent box, never the element itself.
- Say what an image will be (dimensions, `height: auto`, `sizes`) before it loads.
- Architecture manages names, specificity and order; layers rank groups, unlayered rules beat every layer, and `!important` reverses layers.
- Nesting does not concatenate, and `&` takes the maximum specificity; `@scope` ranks below specificity and layers.
- Custom properties are inherited text pasted at computed-value time; a fallback covers only a missing variable.
- Registered properties are typed, computed where declared and animatable; unregistered ones resolve where used.
- Theme by scope: re-declare semantic tokens in the scope, and give the scope a `color-scheme`.
- Diagnose by asking: which environment, which container, which layer, where was the variable resolved.

---

## References

- Lessons [29](29_media_queries.md) · [30](30_fluid_layout_and_images.md) · [31](31_container_queries.md) · [32](32_architecture_methodologies.md) · [33](33_layers_nesting_scope.md) · [34](34_custom_properties.md) · [35](35_property_tokens_theming.md) and their reference lists.
- MDN: [Media queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries), [Container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries), [Cascade layers](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Cascade_layers), [CSS nesting](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting), [`@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/@scope), [Custom properties](https://developer.mozilla.org/en-US/docs/Web/CSS/--*), [`@property`](https://developer.mozilla.org/en-US/docs/Web/CSS/@property).
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 36 — the first lesson of Module 13 (Motion; see the roadmap).*
