---
layout: default
title: "Review R08 — Real-world Engineering (Lessons 53–61)"
---
{% raw %}

# Review R08 — Real-world Engineering (Lessons 53–61)

> Modules 21–24 — Compatibility and tooling, frameworks and ecosystem, design-system patterns, real-world interface engineering · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [53](53_compat_and_tooling.md) · [54](54_css_in_react_nextjs.md) · [55](55_css_in_angular_and_libraries.md) · [56](56_ecosystem_comparison.md) · [57](57_utility_first_and_decisions.md) · [58](58_app_shell_navigation.md) · [59](59_tables_and_forms.md) · [60](60_overlay_components.md) · [61](61_theming_and_primitives.md)

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running its snippet in Chrome for Testing 153.0.8010.12 (Linux, Playwright) on 2026-11-27 in a 1000×700 viewport at DPR 1 (B11 with the browser's dark colour scheme emulated); the numbers are one-machine results, not a standard. My first run of B4 gave "stuck" for the stretched aside because I had written an explicit `height` on it (a stretched item needs `height: auto`); the snippet now uses `min-height`. The Part A answers restate what Lessons 53–61 measured or what the standards say; they were **not** re-run today, apart from the items that reappear in Part B. The Part C page was run three ways: as given it passes **0 / 8** of its own checks; applying any single fix on its own passes exactly **1 / 8** (the check for that defect); applying all eight passes **8 / 8**; and nine plausible wrong fixes each pass **0 / 8**. My first version of defect 1 did not fail: tokens declared only on `:root` never conflict with a layered override on another element, so the unlayered tokens now sit on `:root, [data-theme]`. Part C also showed that `width: 100%` on the inputs alone fixes defect 6, while `min-width: 0` alone does not (the input still overflows its label). Part G's reference passes 8 / 8 and the starter 0 / 8; I broke the reference 30 ways: 25 fail at least one check and 5 fail none (listed in the answers). One check bug turned up on the way: check 2 read a button colour in the middle of its `background-color` transition after check 1 had switched the theme, so it now waits 350 ms. **Not measured here:** other engines, screen readers, real operating-system high-contrast themes, touch, and the performance of anything.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Feature fallbacks, `@supports`, targets, minifiers, Sass | 53 | A, B, F |
| CSS Modules, layers for global CSS, hydration, runtime values | 54 | A, B, D, E |
| Encapsulation, ownership, shadow roots, design-system CSS | 55 | A, B, E, F |
| Comparing approaches by output, size and order | 56 | A, D, F |
| Utility-first generators and decision-making | 57 | A, B, F |
| App shells, sticky, grid tracks, container queries | 58 | A, B, C, D |
| Tables and forms: layout algorithms, sticky cells, validation | 59 | A, B, C, D, G |
| Dialogs, popovers, accordions, anchored menus | 60 | A, B, D, G |
| Tokens, hooks, layers, themes, contrast, forced colours | 61 | A, B, C, D, G |
| **Spiral back to Lessons 02–52** (cascade, stacking, accessibility, performance, debugging) | 02–52 | A (last block), F |

---

## Part A — Closed-book retrieval (≈ 50 min)

Answer in your own words. One or two sentences each.

### A1 — Compatibility and tooling ([53](53_compat_and_tooling.md))

1. Name the four mechanisms for a feature that some browsers lack, from cheapest to most expensive.
2. `color: red; color: var(--missing);` — which colour, and why does the first declaration not rescue it?
3. When does `@supports` need parentheses?
4. What are Browserslist or Baseline "targets", and what do tools do with them?
5. Why can a minifier undo your fallback, and what do you give it?
6. What is Sass still for?

### A2 — React and Next.js ([54](54_css_in_react_nextjs.md))

1. What do CSS Modules change about the cascade?
2. How do you keep global CSS and component CSS predictable?
3. Why should you not rely on stylesheet order in a Next.js app?
4. How do you pass a runtime value into CSS?
5. What happens at a class or style mismatch during hydration in production?

### A3 — Angular, design systems, third-party components ([55](55_css_in_angular_and_libraries.md))

1. What does emulated encapsulation add to a selector, and what does that do to specificity?
2. Which nodes can a component's styles reach?
3. What do `::ng-deep` and `ViewEncapsulation.None` do, and what do you prefer?
4. What crosses a shadow root, and who wins a conflict?
5. Why does an overlay not get the component's styles?
6. How should a design system ship its CSS?

### A4 — Comparing approaches ([56](56_ecosystem_comparison.md))

1. How does the lesson group approaches?
2. What did nine builds of one button show?
3. What do runtime CSS-in-JS libraries add?
4. How do you handle a dynamic value in any approach?
5. Where do approaches differ in specificity?
6. Which claims are not measured?

### A5 — Utility-first and decisions ([57](57_utility_first_and_decisions.md))

1. What does a utility generator read, and what produces rules?
2. What drives stylesheet size and what drives markup size?
3. What do `@apply`, `!` and `dark:` do?
4. How are theme values and arbitrary values emitted?
5. How do you decide between approaches?

### A6 — App shells and navigation ([58](58_app_shell_navigation.md))

1. Why can a `1fr` row grow past its container, and what bounds it?
2. What does sticky need in a grid, and which overflow value breaks it?
3. Fixed versus sticky: what happens to the space? What clears fragment jumps?
4. Container query or media query for a nav that lives in a slot?
5. Name three guards: for overflow in a card grid, for the scrollbar shift, for scroll chaining.

### A7 — Tables and forms ([59](59_tables_and_forms.md))

1. How do `table-layout: auto` and `fixed` size columns?
2. What do sticky table cells need?
3. Where should a wide table scroll?
4. Why do inputs and fieldsets overflow, and what frees them?
5. `:invalid` or `:user-invalid` for messages, and what are `tabular-nums` and `field-sizing` for?

### A8 — Dialogs, menus, tabs, accordions, tooltips ([60](60_overlay_components.md))

1. How does `<details name>` become exclusive, and what animates its height?
2. What does `showModal()` do and not do?
3. Which popovers close when another opens?
4. Why does `flip-block` fail on a popover?
5. Are radio or `:target` tabs accessible tab widgets? What is the status of `interestfor`?

### A9 — Theming systems and primitives ([61](61_theming_and_primitives.md))

1. What is the lookup order of a component's public hook, and what does the semantic token do?
2. When does a variant's variable leak into nested instances, and how do you stop it?
3. Why must tokens be in a layer if a later layer overrides them?
4. What is the stale-token pitfall?
5. What does a style query style, and what does `if()` style?
6. What happens to token colours in forced colours, and what keeps them?

### A10 — Spiral back (Lessons 02–52)

1. What does `:where()` contribute to specificity, and what does `:is(#a, .b)` contribute?
2. Name the order in which the cascade compares two normal declarations.
3. What changes for a `position: fixed` child inside a transformed ancestor?
4. Where is an unregistered custom property resolved, and a registered one?
5. How do you stop an image from shifting the layout while it loads?
6. Why is `outline: none` on a button a review finding?
7. Which two things stop margin collapse between a parent and its first child?
8. What does `container-type: inline-size` apply to the element?

---

## Part B — Predict the result (closed-book, ≈ 50 min)

Write the result for each snippet, then check. Give numbers where numbers are asked.

**B1.** ([53](53_compat_and_tooling.md))
```html
<style>
  p { color: black; }
  #a { width: bogus; width: 100px; }
  #b { color: red; color: var(--missing); }
  @supports (display: grid) and (not (foo: bar)) { #c { color: green; } }
  @supports not (foo: bar) and (display: grid) { #d { color: green; } }
  @supports unknown-fn(x) { #e { color: green; } }
  @supports not (unknown-fn(x)) { #f { color: green; } }
</style>
<p id="a">a</p><p id="b">b</p><p id="c">c</p><p id="d">d</p><p id="e">e</p><p id="f">f</p>
```
Give the width of `#a` and the colour of each paragraph, and say why.

**B2.** ([54](54_css_in_react_nextjs.md), [57](57_utility_first_and_decisions.md))
```html
<style>
  @layer components, utilities;
  @layer utilities { .mt-0 { margin-top: 0; } }
  @layer components { .panel { margin-top: 20px; } }
  .card { margin-top: 20px; }
</style>
<div class="card mt-0" id="a">a</div><div class="panel mt-0" id="b">b</div>
```
Give the computed `margin-top` of `#a` and `#b`, and say why they differ.

**B3.** ([55](55_css_in_angular_and_libraries.md))
```html
<style>
  .t[_ngcontent-c1] { color: red; }          /* what Angular's emulated encapsulation emits */
  .box .t { color: green; }                  /* a global rule, later in the document */
  x-a { color: green; } x-b { color: green; } x-c { color: green !important; }
</style>
<div class="box"><span class="t" _ngcontent-c1>t</span></div>
<x-a>a</x-a><x-b>b</x-b><x-c>c</x-c>
<script>
  for (const [tag, css] of [['x-a', ':host{color:red}'], ['x-b', ':host{color:red !important}'], ['x-c', ':host{color:red !important}']]) {
    customElements.define(tag, class extends HTMLElement { constructor(){ super(); this.attachShadow({mode:'open'}).innerHTML = '<style>'+css+'</style><slot></slot>'; } });
  }
</script>
```
Give the colour of `.t` and of each custom element, and name which rule wins in each case.

**B4.** ([58](58_app_shell_navigation.md))
```html
<style>
  body { margin: 0; }
  .wrap { display: grid; grid-template-columns: 100px 1fr;  }
  aside { position: sticky; top: 0; min-height: 80px; background: #cde;  }
  main { height: 1500px; background: #eee; }
</style>
<div class="wrap"><aside id="s">aside</aside><main>main</main></div>
```
Four variants of one page, each with a 1500px `main`, scrolled by 300px. In every variant the aside is `position: sticky; top: 0; min-height: 80px`. (a) as shown with no `align-self`; (b) with `align-self: start`; (c) `align-self: start` plus `overflow-x: hidden` on `.wrap`; (d) `align-self: start` plus `overflow-x: clip` on `.wrap`. Where is the top of the aside after the scroll in each?

**B5.** ([58](58_app_shell_navigation.md))
```html
<style>
  * { box-sizing: border-box; } body { margin: 0; }
  .app { display: grid; grid-template-rows: 50px 1fr; height: 400px; }
  header { background: #cde; } main { background: #eee;  }
  .tall { height: 1000px; }
</style>
<div class="app"><header>head</header><main id="m"><div class="tall">content</div></main></div>
```
A 400px-high grid with rows `50px 1fr`, and 1000px of content in `main`. Give `main`'s height, its `scrollHeight`, and the document's `scrollHeight` for: (a) as shown; (b) `main { overflow: auto }`; (c) rows `50px minmax(0, 1fr)` and no overflow rule.

**B6.** ([59](59_tables_and_forms.md))
```html
<style>
  table { width: 300px; table-layout: auto; border-collapse: collapse; }
  td { padding: 0; border: 1px solid #999; }
</style>
<table id="t"><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>wwwwwwwwwwwwwwwwwwwwwwwww</td><td>x</td><td>y</td></tr></table>
```
A 300px-wide table with a long word in the second row. Give the three first-row cell widths and the table width for `table-layout: auto` and `table-layout: fixed`.

**B7.** ([59](59_tables_and_forms.md))
```html
<style>
  * { box-sizing: border-box; } body { margin: 0; }
  .g { display: grid; grid-template-columns: 1fr 1fr; width: 200px; }
  .g2 { display: grid; grid-template-columns: 1fr 1fr; width: 200px; }
  .g2 > * { min-width: 0; } .g2 input { width: 100%; }
  .f { display: flex; width: 100px; }
</style>
<div class="g" id="g1"><input><input></div>
<div class="g2" id="g2"><input><input></div>
<div class="f" id="f"><fieldset id="fs"><input style="width:150px"></fieldset></div>
```
Give the computed `grid-template-columns` of `#g1` and `#g2`, the `scrollWidth` of `#g1`, the width of the fieldset and the `scrollWidth` of its flex parent.

**B8.** ([59](59_tables_and_forms.md))
```html
<form id="f"><input id="i" required><p class="err">msg</p><button>Send</button></form>
<style>.err{display:none} form:has(:user-invalid) .err{display:block}</style>
```
For a required, empty input: at load, which of `:invalid` and `:user-invalid` match, and what does `.err` display? What changes after `form.requestSubmit()`?

**B9.** ([60](60_overlay_components.md))
```html
<details name="g" id="d1" open><summary>1</summary>one</details>
<details name="g" id="d2"><summary>2</summary>two</details>
<details name="g" id="d3"><summary>3</summary>three</details>
<details id="d4"><summary>4</summary>four</details>
<div id="p1" popover>p1</div><div id="p2" popover>p2</div>
<div id="m1" popover="manual">m1</div><div id="m2" popover="manual">m2</div>
<dialog id="dlg"><button id="in">in</button></dialog><button id="out">out</button>
```
After clicking the summaries of `#d3` and then `#d4`, which `<details>` are open? After `showPopover()` on `p1` then `p2`, and on `m1` then `m2`, which are open? After `showModal()` and a script call `#out.focus()`, which element is active, and what is `body`'s `overflow`?

**B10.** ([61](61_theming_and_primitives.md))
```html
<style>
  .c { padding: var(--card-pad, 16px); } .c[data-size=lg] { --card-pad: 24px; }
  .p { --_pad: var(--card-pad, 16px); padding: var(--_pad); } .p[data-size=lg] { --_pad: 24px; }
  @property --rp { syntax: '<length>'; inherits: false; initial-value: 16px; }
  .r { padding: var(--rp); } .r[data-size=lg] { --rp: 24px; }
  .wrap { --card-pad: 4px; --rp: 4px; }
</style>
<div class="c" data-size="lg"><div class="c" id="n1">n</div></div>
<div class="p" data-size="lg"><div class="p" id="n2">n</div></div>
<div class="r" data-size="lg"><div class="r" id="n3">n</div></div>
<div class="wrap"><div class="c" id="w1">w</div><div class="p" id="w2">w</div><div class="r" id="w3">w</div></div>
```
Give the padding of the nested card in each of the three patterns, and the padding of each pattern's card inside `.wrap` (which sets `--card-pad` and `--rp` to 4px).

**B11.** (L35, [61](61_theming_and_primitives.md))
```html
<style>
  p { margin: 0; color: light-dark(red, blue); }
  #a { }                                   /* color-scheme not set */
  #b { color-scheme: light dark; }
  #c { color-scheme: light; }
  #d { color-scheme: dark; }
  #e { color-scheme: only light; }
  #f { color-scheme: light dark; } #f p { color-scheme: dark; }
</style>
<div id="a"><p>a</p></div><div id="b"><p>b</p></div><div id="c"><p>c</p></div><div id="d"><p>d</p></div><div id="e"><p>e</p></div><div id="f"><p>f</p></div>
```
The browser is set to **dark** mode. Give the colour of each paragraph.

**B12.** ([61](61_theming_and_primitives.md))
```html
<style>
  .t { --tone: danger; }
  @container style(--tone: danger) { #a { color: red; } #b { color: blue; } }
  #c, #d { color: if(style(--v: danger): red; else: blue); }
</style>
<div id="a" class="t"><span id="b">b</span></div><div id="c" style="--v: danger">c</div><div id="d">d</div>
```
Give the colour of `#a`, `#b`, `#c` and `#d`.

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

Save this as `broken.html`. It has **eight defects**, one numbered CSS rule each. The script at the bottom lists a check for each; they print PASS or FAIL in the console, and the last line is `N / 8 checks pass`. Find each defect with DevTools, fix it in CSS only, and aim for 8 / 8. Open it in a window about 1000 px wide and at most 800 px high.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R08 — Broken settings console</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 Arial, sans-serif; background: var(--surface); color: var(--ink); }

  /* 1 */ :root, [data-theme] { --surface: #fff; --ink: #111; --accent: #0645ad; }
  @layer base, theme, utilities;
  @layer theme { [data-theme="dark"] { --surface: #000; --ink: #eee; } }
  .panel { background: var(--surface); color: var(--ink); padding: 8px; }

  /* 2 */ .card { padding: var(--card-pad, 16px); border: 1px solid #999; }
  .card[data-size="lg"] { --card-pad: 24px; }

  /* 3 */ .preview { display: grid; grid-template-rows: 40px 1fr; height: 300px; }
  .preview header { background: #cde; }
  .preview .body { background: #eee; }

  /* 4 */ .docs { display: grid; grid-template-columns: 120px 1fr; margin-top: 24px; }
  .docs aside { position: sticky; top: 0; min-height: 60px; background: #fed; }
  .docs .long { height: 1200px; background: #efe; }

  /* 5 */ .tw { }
  table { border-collapse: collapse; white-space: nowrap; }
  td, th { border: 1px solid #999; padding: 4px 12px; }

  /* 6 */ .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 260px; }

  /* 7 */ .err { display: none; color: #b00; }
  form:has(:invalid) .err { display: block; }

  /* 8 */ .card.mt-0 { }
  .card { margin-top: 20px; }
  @layer utilities { .mt-0 { margin-top: 0; } }
</style>

<div class="panel" id="light">light panel</div>
<div class="panel" id="dark" data-theme="dark">dark panel</div>

<div class="card" data-size="lg" id="lg"><div class="card" id="nested">nested card</div></div>
<div id="wrap" style="--card-pad: 4px"><div class="card" id="wrapped">wrapped card</div></div>

<div class="preview" id="preview"><header>header</header><div class="body" id="body"><div style="height: 900px">long content</div></div></div>

<div class="docs" id="docs"><aside id="aside">aside</aside><div class="long" id="long">long article</div></div>

<div class="tw" id="tw"><table id="table"><tr><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th><th>F</th><th>G</th><th>H</th></tr>
<tr><td>some long cell text 1</td><td>some long cell text 2</td><td>some long cell text 3</td><td>some long cell text 4</td><td>some long cell text 5</td><td>some long cell text 6</td><td>some long cell text 7</td><td>some long cell text 8</td></tr></table></div>

<form id="form"><div class="fields" id="fields"><label>First <input id="f1" required></label><label>Last <input id="f2"></label></div><p class="err" id="err">Please fill in the required field.</p><button>Save</button></form>

<div class="card mt-0" id="mt0">utility card</div>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const rules = (rs, out = []) => { for (const r of rs) { out.push(r); if (r.cssRules) rules(r.cssRules, out); } return out; };
  const all = () => [...document.styleSheets].flatMap((s) => rules(s.cssRules));
  const important = (prop) => all().some((r) => r.style && r.style.getPropertyPriority(prop) === 'important');
  const checks = [
    ['1 a dark theme scope paints its own background, with no !important', async () => cs($('#dark')).backgroundColor === 'rgb(0, 0, 0)' && cs($('#light')).backgroundColor === 'rgb(255, 255, 255)' && !important('--surface') && !important('--ink')],
    ['2 a nested card is 16px, a large card 24px, and a wrapper override still reaches a card (4px)', async () => cs($('#lg')).paddingTop === '24px' && cs($('#nested')).paddingTop === '16px' && cs($('#wrapped')).paddingTop === '4px'],
    ['3 the preview body is bounded by its grid row, scrolls, and the page does not grow', async () => { const b = $('#body'); return Math.round(b.getBoundingClientRect().height) === 260 && b.scrollHeight > b.clientHeight && ['auto', 'scroll'].includes(cs(b).overflowY); }],
    ['4 the docs aside sticks, stays in its column and does not cover the article', async () => { const d = $('#docs'); window.scrollTo(0, d.getBoundingClientRect().top + scrollY + 200); await settle(50); const a = $('#aside').getBoundingClientRect(), l = $('#long').getBoundingClientRect(); const ok = Math.abs(a.top) < 1 && a.right <= l.left + 0.5 && cs($('#aside')).position === 'sticky'; window.scrollTo(0, 0); return ok; }],
    ['5 a wide table scrolls inside its wrapper and the page has no sideways scroll', async () => { const w = $('#tw'); return document.documentElement.scrollWidth <= innerWidth && ['auto', 'scroll'].includes(cs(w).overflowX) && w.scrollWidth > w.clientWidth && cs(document.body).overflowX === 'visible'; }],
    ['6 both inputs end inside the form grid', async () => { const g = $('#fields').getBoundingClientRect(); return [...document.querySelectorAll('#fields input')].every((i) => i.getBoundingClientRect().right <= g.right + 0.5) && $('#fields').scrollWidth <= $('#fields').clientWidth + 1; }],
    ['7 the error message is hidden at load and visible after a failed submit', async () => { const hidden = cs($('#err')).display === 'none'; $('#form').requestSubmit(); await settle(50); return hidden && cs($('#err')).display !== 'none'; }],
    ['8 the utility beats the component without !important', async () => cs($('#mt0')).marginTop === '0px' && !important('margin-top')],
  ];
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
  });
</script>
```

**Rules of the game:** fix the CSS, not the checks. After each fix reload and watch the count. Write the cause in one sentence before you look at the answers.

---

## Part D — Code review (≈ 20 min)

Each snippet came from a pull request. Say what is wrong, what it costs, and give the smallest fix.

**D1.** `.card { padding: var(--pad, 16px); } .card[data-size="lg"] { --pad: 24px; }`, used for cards that can be nested.

**D2.** `:root, [data-theme] { --surface: #fff; }` with no layer, and `@layer theme { [data-theme="dark"] { --surface: #000; } }`. The dark theme never applies.

**D3.** `.app { display: grid; grid-template-rows: auto 1fr; height: 100vh; }` with a long `main` inside; the whole page scrolls and the header leaves the screen.

**D4.** `.layout { display: grid; grid-template-columns: 220px 1fr; overflow-x: hidden; } .toc { position: sticky; top: 0; }` and the table of contents scrolls away.

**D5.** `table { display: block; overflow-x: auto; }` to make a wide table scroll.

**D6.** `form:has(:invalid) .error { display: block; }`

**D7.** A styled component `const Bar = styled.div` with `width: ${(p) => p.pct}%;` rendered with a hundred different values.

**D8.** `#menu { position-anchor: --btn; top: anchor(bottom); left: anchor(left); position-try-fallbacks: flip-block; }` on a `popover` element near the bottom of the viewport: the menu never flips.

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain each to a colleague who writes components but has never read a cascade-layer declaration. Two minutes each, no jargon you have not defined.

1. Why a token override in a "later" layer can still lose, and how you would find out. ([61](61_theming_and_primitives.md), [54](54_css_in_react_nextjs.md))
2. How a design system can let your app change a component without `!important` or `::ng-deep`. ([55](55_css_in_angular_and_libraries.md), [61](61_theming_and_primitives.md))
3. Why a `1fr` row can make the whole page scroll, and what the fix is. ([58](58_app_shell_navigation.md))
4. How you decide between Tailwind, CSS Modules and a runtime library for a new project. ([56](56_ecosystem_comparison.md), [57](57_utility_first_and_decisions.md))

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

Thirty seconds each.

1. A colleague wants to ship `if()` or `@function` to production. What do you ask?
2. How do you serve a modern CSS feature to browsers that lack it?
3. CSS Modules or Tailwind in a new Next.js app: how do you decide?
4. A third-party widget's styles clash with yours. What are your levers, in order?
5. Why does a dynamic width in a CSS-in-JS library cost more than a custom property?
6. Sticky header, sticky sidebar, sticky table header: what do they have in common when they fail?
7. A wide table breaks the mobile layout. Where do you put the scroll?
8. `:invalid` or `:user-invalid`, and why?
9. Native `<dialog>` or a library modal? What do you still have to write?
10. How do you build dark mode and high contrast without duplicating components?
11. A variant leaks into nested components. Two fixes and their costs?
12. How would you prove a theme meets contrast requirements?

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build the CSS for a themeable settings area. The page and the checks are given; only the CSS block is yours. The starter passes **0 / 8**. Use the token names `--bg`, `--fg`, `--muted`, `--accent`, `--on` and `--danger`, because the checks read them.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R08 — Themeable settings</title>
<style>
  /* given by a component library: do not edit */
  dialog { padding: 16px; }
  table { width: auto; }
  /* TODO: your CSS. Required: layered tokens with a dark theme switched by one attribute and a light island, a button with a public hook,
     variants and a derived hover, a contrast-safe palette, a card that does not leak its size into nested cards, a scroll lock under the modal,
     a table that scrolls in a wrapper with a sticky header, a form grid that holds its inputs, an error message driven by user interaction,
     a forced-colours border and a reduced-motion path. */

</style>
<div id="app" data-theme="light">
  <div class="card" id="cardA"><button class="btn" id="b1">Save</button> <button class="btn" data-variant="danger" id="b2">Delete</button> <button class="btn" data-variant="ghost" id="b3">Cancel</button></div>
  <div id="hook" style="--btn-bg: rgb(0, 128, 0)"><button class="btn" id="b4">Hooked</button></div>
  <section data-theme="light" id="island"><div class="card" id="cardI">Island</div></section>
  <div class="card" data-size="lg" id="big"><div class="card" id="inner">Nested</div></div>
  <div class="tw" id="tw"><table id="tbl"><thead><tr><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th><th>F</th><th>G</th><th>H</th></tr></thead><tbody><tr><td>some long cell text 1</td><td>some long cell text 2</td><td>some long cell text 3</td><td>some long cell text 4</td><td>some long cell text 5</td><td>some long cell text 6</td><td>some long cell text 7</td><td>some long cell text 8</td></tr></tbody></table></div>
  <button class="btn" id="open">Open settings</button>
  <dialog id="dlg"><form id="form"><div class="fields" id="fields"><label>Name <input id="name" required></label><label>Email <input id="email" type="email"></label></div><p class="err" id="err">Name is required.</p><button class="btn">Save</button></form></dialog>
</div>

<script>
  const $ = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e);
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const rules = (rs, out = []) => { for (const r of rs) { out.push(r); if (r.cssRules) rules(r.cssRules, out); } return out; };
  const all = () => [...document.styleSheets].flatMap((s) => rules(s.cssRules));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (e) => rgb(cs(e).backgroundColor);
  const pairsOk = (scope) => { const col = (v) => { const e = document.createElement('i'); e.style.background = `var(--${v})`; scope.append(e); const c = rgb(cs(e).backgroundColor); e.remove(); return c; };
    return [['fg', 'bg'], ['muted', 'bg'], ['on', 'accent'], ['accent', 'bg']].every(([a, b]) => ratio(col(a), col(b)) >= 4.5); };
  const checks = [
    ['1 one attribute re-themes the app, an island stays light, and no theme token uses !important', async () => { const app = $('#app'); const before = lum(bgOf(app)); app.dataset.theme = 'dark'; await settle(30); const dark = lum(bgOf(app)), island = lum(bgOf($('#island'))); app.dataset.theme = 'light'; const bad = all().some((r) => r.style && ['--bg', '--fg', '--accent'].some((p) => r.style.getPropertyPriority(p) === 'important')); return before > 0.9 && dark < 0.1 && island > 0.9 && !bad; }],
    ['2 buttons: token default, danger variant, ghost variant, a public hook from an ancestor, and a hover derived with color-mix', async () => { await settle(350); const g = (s) => cs($(s)).backgroundColor; const acc = cs($('#app')).getPropertyValue('--accent').trim(); return acc !== '' && eq3(rgb(g('#b1')), rgb(acc)) && lum(rgb(g('#b2'))) !== lum(rgb(g('#b1'))) && g('#b2') !== g('#b1') && g('#b3') === 'rgba(0, 0, 0, 0)' && g('#b4') === 'rgb(0, 128, 0)' && all().some((r) => r.selectorText && r.selectorText.includes(':hover') && r.cssText.includes('color-mix')); }],
    ['3 every text pair reaches 4.5 in the light and the dark theme', async () => { const d = document.createElement('div'); d.dataset.theme = 'dark'; $('#app').append(d); const ok = pairsOk($('#app')) && pairsOk(d); d.remove(); return ok; }],
    ['4 a card does not pass its size to a nested card, and an ancestor can still set the size', async () => { const w = document.createElement('div'); w.style.setProperty('--card-pad', '4px'); w.innerHTML = '<div class="card" id="w1">w</div>'; $('#app').append(w); const ok = cs($('#big')).paddingTop === '24px' && cs($('#inner')).paddingTop === '16px' && cs($('#w1')).paddingTop === '4px'; w.remove(); return ok; }],
    ['5 the modal locks page scroll and releases it on close', async () => { $('#dlg').showModal(); await settle(30); const locked = [document.documentElement, document.body].some((e) => cs(e).overflow === 'hidden'); $('#dlg').close(); await settle(30); const free = [document.documentElement, document.body].every((e) => cs(e).overflow !== 'hidden'); return locked && free; }],
    ['6 the table scrolls in its wrapper, the page does not, and the header is sticky and opaque', async () => { const w = $('#tw'), th = $('#tbl th'); return document.documentElement.scrollWidth <= innerWidth && ['auto', 'scroll'].includes(cs(w).overflowX) && w.scrollWidth > w.clientWidth && cs(th).position === 'sticky' && cs(th).top === '0px' && cs(th).backgroundColor !== 'rgba(0, 0, 0, 0)'; }],
    ['7 the inputs stay in the grid, the message is hidden at load and shown after a failed submit', async () => { $('#dlg').showModal(); await settle(30); const g = $('#fields').getBoundingClientRect(); const inside = [...document.querySelectorAll('#fields input')].every((i) => i.getBoundingClientRect().right <= g.right + 0.5); const hidden = cs($('#err')).display === 'none'; $('#form').requestSubmit(); await settle(50); const shown = cs($('#err')).display !== 'none'; $('#dlg').close(); return inside && hidden && shown; }],
    ['8 forced colours keep a border on buttons, and reduced motion removes the motion', async () => { const media = all().filter((r) => r.conditionText !== undefined && r.media); const fc = media.some((m) => /forced-colors/.test(m.conditionText) && [...m.cssRules].some((r) => r.selectorText && /btn/.test(r.selectorText) && r.style.borderColor && r.style.borderColor !== 'transparent')); const rm = media.some((m) => /prefers-reduced-motion/.test(m.conditionText) && [...m.cssRules].some((r) => r.style && (r.style.transition === 'none' || r.style.animation === 'none'))); const motion = all().some((r) => r.style && !r.parentRule?.conditionText?.includes('reduced') && ((r.style.transition && r.style.transition !== 'none' && r.style.transition !== '') || (r.style.animation && r.style.animation !== 'none' && r.style.animation !== ''))); return fc && rm && motion; }],
  ];
  function eq3(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }
  addEventListener('load', async () => {
    let ok = 0;
    for (const [n, f] of checks) { let v = false; try { v = await f(); } catch (e) { console.log(e.message); } ok += v; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
  });
</script>
```

The checks verify behaviour: one attribute re-themes the app while the island stays light and no theme token uses `!important`; the buttons use the accent token, a danger variant, a transparent ghost variant, an ancestor's `--btn-bg` hook and a `color-mix()` hover; every text pair reaches 4.5 in both themes; a large card does not pass its size to a nested card but an ancestor can still set it; the modal locks and releases page scroll; the table scrolls in a wrapper with a sticky, opaque header; the inputs stay in their grid and the message appears only after a failed submit; and the stylesheet carries a forced-colours border and a reduced-motion path (those last two are checked as declarations, not emulated).

**Written questions (4):**

- **G-W1.** Why does the contrast check read computed colours through a canvas instead of comparing token text?
- **G-W2.** Why must the light tokens be declared on `:root, [data-theme]` rather than on `:root` only?
- **G-W3.** What does `html:has(dialog:modal) { overflow: hidden; }` need no script for, and what does it not do?
- **G-W4.** Check 8 reads the stylesheet. How would you test forced colours for real?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1 — Compatibility and tooling**

1. Plain use (no mechanism), a cascade fallback (an earlier declaration), a feature query (`@supports`), and a build transform.
2. The element inherits (here black): `var(--missing)` is valid at parse time and invalid only at computed-value time, so no earlier declaration is tried. A bogus value (`width: bogus`) is dropped at parse time and the earlier one stays.
3. Around each operand of `not`, and when `and` and `or` are mixed; an unknown function evaluates to false.
4. Data that tools read (not the browser you run); a tool turns the CSS and the targets into output CSS, so read the output.
5. It can remove a declaration it thinks redundant; give it the same targets as the transformer.
6. What native CSS cannot do; do not use it for what plain CSS now does.

**A2 — React and Next.js**

1. They rename classes; they do not change specificity or order.
2. Layer the global CSS and keep component CSS unlayered: the unlayered tier is the strong one.
3. The document order of stylesheets depends on navigation history.
4. As a custom property set on the element, consumed by one rule.
5. It is silent and the server's values are kept; make the first render server-known or let CSS choose.

**A3 — Angular, design systems, third-party components**

1. An attribute on elements, and an attribute on every compound selector: +1 specificity per compound.
2. Ownership decides: its own nodes yes; projected nodes, child components' internals and host elements differ.
3. Make styles global; prefer tokens, parts and layers.
4. Inherited properties, custom properties and named parts. For normal declarations the outer wins; for `!important` the inner wins.
5. It carries the attribute but not the ancestry (it is attached elsewhere).
6. In a layer, exposing tokens.

**A4 — Comparing approaches**

1. By when the CSS is generated: author, build or run time.
2. All equivalent in rendering; CSS from 247 to 1869 bytes gzip and class attributes from 76 to 938 bytes.
3. 6 to 11 KB gzip of JavaScript and one rule per distinct dynamic value.
4. One rule plus a custom property.
5. The ceilings were equal (0,2,0); order is where they differ.
6. Maintenance, scale and runtime speed (Reported or judgment).

**A5 — Utility-first and decisions**

1. Text; only complete valid class strings produce rules (no `bg-${x}`).
2. Distinct utilities drive the stylesheet; the number of elements drives markup.
3. `@apply` copies declarations; `!` is `!important`; `dark:` is `prefers-color-scheme` by default.
4. Theme values as custom properties; arbitrary values as literals.
5. Hard constraints first, then explicit weights, then a measurement; label what is judgment.

**A6 — App shells and navigation**

1. Its minimum is `auto` (content); use `minmax(0, 1fr)` and `overflow: auto` on main.
2. An inset, a scroller and room; the item needs `align-self: start` when it would stretch; `overflow-x: hidden` on an ancestor breaks it, `clip` does not.
3. Fixed leaves the flow; sticky keeps its space. `scroll-padding-top`.
4. Container query: a component in a slot responds to its container; frames respond to the viewport.
5. `auto-fit` with `min(100%, …)`; `scrollbar-gutter: stable`; `overscroll-behavior: contain`.

**A7 — Tables and forms**

1. Auto is content-driven; fixed is driven by the first row (and the table width).
2. A scroll wrapper, opaque backgrounds, explicit z-indices and non-collapsed borders.
3. In a wrapper; making the table itself the scroller (`display: block`) breaks column sharing.
4. They have minimum sizes; `min-width: 0` (and `width: 100%` on the input) frees them.
5. `:user-invalid`, so nothing shows at load; `tabular-nums` depends on the font; `field-sizing: content` removes the grow-textarea script (Chrome 153).

**A8 — Dialogs, menus, tabs, accordions, tooltips**

1. Same `name` makes the group exclusive; `::details-content` with `interpolate-size` (without it the height snaps).
2. Top layer, backdrop, inert page, focus in and back, Escape; it does not lock scroll.
3. Auto closes the previous one, manual does not, and a nested child keeps its parent.
4. Its computed `top` is `0px`, which over-constrains the flipped `bottom`; set `inset: auto`.
5. No, they lack roles and keyboard behaviour; `interestfor` shipped in Chromium 142 and had no Firefox or Safari support in the table read (Reported).

**A9 — Theming systems and primitives**

1. The hook first, then the semantic token: `var(--btn-bg, var(--color-accent))`; the token changes the brand, the hook changes one component.
2. When the base reads it and the variant declares it. Re-derive a private variable on every instance, or register the property with `inherits: false` (at the cost of ancestor overrides).
3. An unlayered declaration beats every layer, so unlayered tokens defeat a layered theme or contrast override.
4. A semantic token declared only on the root keeps the old primitive in a theme scope; declare it on `:root, [data-theme]`.
5. A style query styles descendants of the element that has the variable; `if(style())` styles the element itself.
6. The browser replaces them; keep a border or outline in a system colour, or opt out with `forced-color-adjust: none` where you must.

**A10 — Spiral back**

1. Zero; the specificity of its most specific argument (an id).
2. Origin and importance, layers (unlayered above layered), specificity, then order.
3. The ancestor becomes its containing block (R07 measured it for `transform`, `filter`, `will-change`, `contain: paint` and others).
4. Unregistered: where used; registered: where declared (L35).
5. Give it dimensions or `aspect-ratio`.
6. Keyboard users lose the focus indicator; use `:focus-visible` with a visible outline.
7. Padding or border on the parent, or a new formatting context (for example `display: flow-root`).
8. Inline-size containment (and a container for queries): the element's inline size cannot depend on its content.

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

1. **B1.** `#a` is **100px** (the invalid `bogus` is dropped at parse time, the next declaration applies). `#b` is **black** `rgb(0, 0, 0)`: `var(--missing)` is valid when parsed and invalid at computed-value time, so the property is unset and inherits, and the earlier `red` is not used. `#c` is **green** (parenthesised operands). `#d` is **black**: `not (…) and (…)` mixes `not` with `and` without parentheses, which is invalid, so the whole rule is dropped. `#e` is **black** (an unknown function is false). `#f` is **green**: `not (unknown-fn(x))` is `not false`.
2. **B2.** `#a` is **20px**, `#b` is **0px**. The component rule for `.card` is unlayered, so it beats the utility in `@layer utilities` despite the utility's later layer; `.panel` is in `@layer components`, declared before `utilities`, so the utility wins. Component CSS that must be overridable by utilities belongs in an earlier layer.
3. **B3.** `.t` is **green**: the emulated-encapsulation rule `.t[_ngcontent-c1]` and `.box .t` both have specificity (0,2,0), so the later global rule wins (by the same rule it would be red if the global rule came first; I did not run that order). `x-a` is **green** (outer normal beats inner normal), `x-b` is **red** (inner `!important` beats outer normal) and `x-c` is **red** (inner `!important` beats even an outer `!important`).
4. **B4.** (a) **-300**: a stretched grid item has no room to move inside its own area, so it scrolls away with the page; (b) **0**: `align-self: start` gives it room; (c) **-300**: `overflow-x: hidden` makes `.wrap` the scroll container that sticky uses, and it does not scroll; (d) **0**: `clip` does not create a scroll container.
5. **B5.** (a) main **1000**, scrollHeight 1000, document 1050: the `1fr` row grew to the content (its minimum is `auto`), so the page scrolls. (b) main **350** (400 − 50), scrollHeight 1000, document 700: `overflow: auto` makes its minimum zero, so main scrolls and the page does not grow. (c) main **350**, scrollHeight 1000, document 1050: the track is bounded, but the content overflows visibly and the page still scrolls.
6. **B6.** `auto`: columns **290, 9, 9**, table **309px** (the long word drives the first column and the table is wider than 300px). `fixed`: columns **100, 100, 100**, table **300px** (the width and the first row decide; the long word overflows its cell).
7. **B7.** `#g1` is **185px 185px** with `scrollWidth` **370**: each input's intrinsic width stretches its `1fr` track. `#g2` is **100px 100px**. The fieldset is **178px** wide inside a 100px flex row whose `scrollWidth` is **180** (its minimum width is `min-content`). Measured afterwards on a plain 200px grid: `min-width: 0` on the items alone, or `width: 100%` on the inputs alone, each freed the tracks (100px each); when the items were labels around the inputs, `min-width: 0` alone left the input overflowing its label (`scrollWidth` 285) and `width: 100%` alone was enough.
8. **B8.** At load: `:invalid` **true**, `:user-invalid` **false**, `form:has(:invalid)` true, `form:has(:user-invalid)` false, `.err` **none**. After `requestSubmit()`: `:invalid` true, `:user-invalid` **true**, `.err` **block**.
9. **B9.** Details open: **[false, false, true, true]** for d1 to d4 (opening d3 closed d1; d4 has no name so it was independent). Auto popovers: **[false, true]** (p1 closed when p2 opened). Manual: **[true, true]**. After `showModal()` the outside `focus()` call did not move focus: active element **`in`**; `body` overflow is **`visible`** (no scroll lock).
10. **B10.** Nested: **["24px", "16px", "16px"]** (public hook leaks; private variable and registered non-inheriting property do not). In `.wrap`: **["4px", "4px", "16px"]** (public hook and private pattern take the 4px; the registered non-inheriting property ignores the ancestor and stays 16px).
11. **B11.** In dark mode: `a` **red** (no `color-scheme`, so `light-dark()` returns the light value), `b` **blue** (`light dark` follows the browser), `c` **red** (`light`), `d` **blue** (`dark`), `e` **red** (`only light`), `f` **blue** (an inner `color-scheme: dark` scope). All six values were read in one dark-mode page.
12. **B12.** `#a` **black** (`rgb(0, 0, 0)`: the style query matches descendants of the element that has the variable, not the element), `#b` **blue** (the descendant matches), `#c` **red** and `#d` **blue** (`if(style(--v: danger))` styles the element that has the variable).

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

| # | Defect | Cause | Fix |
|---|---|---|---|
| 1 | The dark panel stays white | Tokens declared on `:root, [data-theme]` outside any layer beat the layered dark override on the same element | Put the tokens in `@layer tokens` and list it before `theme` |
| 2 | The nested card is 24px | The base rule reads `--card-pad`, the variant declares it, so it inherits | A private `--_pad` re-derived on every card; the variant sets `--_pad` |
| 3 | The preview body is taller than its row | A `1fr` row grows to its content | `minmax(0, 1fr)` and `overflow: auto` on the body |
| 4 | The aside scrolls away | A stretched grid item has no room to stick | `align-self: start` |
| 5 | The page scrolls sideways | The wrapper has no overflow rule | `.tw { overflow-x: auto }` |
| 6 | The inputs poke out of the grid | The inputs keep their intrinsic width (and the tracks grow) | `.fields input { width: 100% }` (with `.fields > * { min-width: 0 }` for the tracks) |
| 7 | The error shows at load | `:invalid` matches before the user interacts | `:user-invalid` |
| 8 | The utility does not win | The component rule is unlayered and beats every layer | Move the component into `@layer components` declared before `utilities` |

**Fully fixed CSS (changed lines only):**

```css
/* 1 */ @layer tokens, base, components, theme, utilities;
        @layer tokens { :root, [data-theme] { --surface: #fff; --ink: #111; --accent: #0645ad; } }
/* 2 */ .card { --_pad: var(--card-pad, 16px); padding: var(--_pad); border: 1px solid #999; }
        .card[data-size="lg"] { --_pad: 24px; }
/* 3 */ .preview { display: grid; grid-template-rows: 40px minmax(0, 1fr); height: 300px; }
        .preview .body { background: #eee; overflow: auto; }
/* 4 */ .docs aside { position: sticky; top: 0; align-self: start; min-height: 60px; background: #fed; }
/* 5 */ .tw { overflow-x: auto; }
/* 6 */ .fields > * { min-width: 0; } .fields input { width: 100%; }
/* 7 */ form:has(:user-invalid) .err { display: block; }
/* 8 */ @layer components { .card { margin-top: 20px; } }
```

**Plausible wrong fixes, each tested at 0 / 8:** `!important` on the dark tokens (1); re-declaring `--card-pad: 16px` on `.card` (2: it kills the ancestor override); `overflow: hidden` on `.preview` (3); `position: fixed` on the aside (4: it leaves the grid); `overflow-x: hidden` on `body` (5); `overflow: hidden` on the form grid, or `min-width: 0` alone (6); `.err { display: none !important }` (7); `margin-top: 0 !important` on the utility (8).

</details>

<details markdown="1">
<summary><strong>Part D answers</strong></summary>

1. **D1.** The nested card inherits `--pad: 24px` from the large card (measured in B10). Fix: `.card { --_pad: var(--pad, 16px); padding: var(--_pad) } .card[data-size="lg"] { --_pad: 24px }`. Cost: two variables, and the underscore is only a convention.
2. **D2.** An unlayered declaration beats every layer, so the unlayered tokens defeat the layered dark override on the same element (Part C defect 1). Fix: put the tokens in a layer that precedes `theme`.
3. **D3.** The `1fr` row has an `auto` minimum and grows to the content. Fix: `grid-template-rows: auto minmax(0, 1fr)` and `overflow: auto` on `main` (B5).
4. **D4.** `overflow-x: hidden` on the grid makes it the scroll container that sticky sticks within, and it does not scroll; and a stretched item has no room. Fix: `overflow-x: clip` (or remove it) and `align-self: start` on `.toc` (B4).
5. **D5.** `display: block` on a table removes its table layout, so columns no longer share width (L59). Fix: a wrapper `div` with `overflow-x: auto` and leave the table a table.
6. **D6.** `:invalid` matches at load, so every empty required field shows its error before the user does anything (B8). Fix: `:has(:user-invalid)`.
7. **D7.** One distinct value makes one rule, so a hundred values make a hundred rules (L56). Fix: `width: var(--pct)` in one rule and pass `style={{ "--pct": p.pct + "%" }}`.
8. **D8.** A popover's computed `top` is `0px`, so the flipped `bottom: anchor(top)` over-constrains and is ignored (L60). Fix: `inset: auto` before the anchored insets.

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

1. Layers are compared before specificity and order, and an unlayered declaration beats every layer; so a "later" layer loses to any unlayered rule. Find out in DevTools by reading the cascade list for the property and seeing which rule is crossed out and which layer each belongs to.
2. Through documented hooks: custom properties (tokens and component hooks), named parts, and layers so the app's CSS wins by tier rather than by specificity or piercing.
3. A grid row's `1fr` has an automatic minimum, the size of its content; give the scrolling child `overflow: auto` or use `minmax(0, 1fr)` so the track is bounded and the content scrolls inside it.
4. Hard constraints first (framework, runtime budget, team skills), then explicit weights, then a small measurement; say which parts are judgment. Do not claim maintenance or scale numbers you did not measure.

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1. Where it is supported (December 2026: `if()` Chrome 137 and Safari 27.3, `@function` Chrome 139 and Safari 27.3, neither in Firefox), whether a fallback exists, what the support policy is. 2. A cascade fallback, then `@supports`, then a build transform with the right targets. 3. By constraints, not taste: CSS Modules are plain CSS with renamed classes, Tailwind trades markup for stylesheet size. 4. Tokens and hooks, parts, layers, and only then piercing. 5. One rule per distinct value against one rule with a custom property. 6. A scroll container or overflow ancestor in the way, a stretched item, or no room. 7. In a wrapper, not on the table. 8. `:user-invalid`, so nothing is flagged before the user acts. 9. Native; scroll lock and animation are yours. 10. `color-scheme`, tokens, a scope attribute, a contrast override in a later layer, a forced-colours border. 11. Private variable (ancestor hooks still work) or registered `inherits: false` (they do not). 12. A contrast contract per theme over token pairs, tested with a deliberately weak token.

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference CSS (paste it into the TODO slot of the starter above; the page then passes 8 / 8):**

```css
  @layer tokens, base, components, theme;
  @layer tokens {
    :root, [data-theme] { color-scheme: light; --bg: #ffffff; --fg: #111111; --muted: #595959; --accent: #0645ad; --on: #ffffff; --danger: #b00020; }
  }
  @layer theme {
    [data-theme="dark"] { color-scheme: dark; --bg: #111111; --fg: #eeeeee; --muted: #a0a0a0; --accent: #8ab4f8; --on: #111111; --danger: #ff8a80; }
  }
  @layer base {
    * { box-sizing: border-box; }
    body { margin: 0; font: 16px/1.4 Arial, sans-serif; }
    [data-theme] { background: var(--bg); color: var(--fg); }
    html:has(dialog:modal) { overflow: hidden; }
    .tw { overflow-x: auto; }
    table { border-collapse: separate; border-spacing: 0; white-space: nowrap; }
    th, td { padding: 4px 12px; border-bottom: 1px solid var(--muted); }
    thead th { position: sticky; top: 0; z-index: 1; background: var(--bg); }
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 280px; }
    .fields > * { min-width: 0; }
    .fields input { width: 100%; }
    .err { display: none; color: var(--danger); }
    form:has(:user-invalid) .err { display: block; }
  }
  @layer components {
    .card { --_pad: var(--card-pad, 16px); padding: var(--_pad); border: 1px solid var(--muted); }
    .card[data-size="lg"] { --_pad: 24px; }
    .btn { --_bg: var(--btn-bg, var(--accent)); background: var(--_bg); color: var(--on); border: 1px solid transparent; padding: 8px 12px; transition: background-color .2s; }
    .btn[data-variant="danger"] { --_bg: var(--danger); }
    .btn[data-variant="ghost"] { --_bg: transparent; color: var(--fg); border-color: var(--muted); }
    .btn:hover { background: color-mix(in oklab, var(--_bg), black 12%); }
    dialog { animation: pop .2s; background: var(--bg); color: var(--fg); }
    @keyframes pop { from { opacity: 0; } to { opacity: 1; } }
    @media (forced-colors: active) { .btn { border-color: ButtonText; } }
    @media (prefers-reduced-motion: reduce) { .btn { transition: none; } dialog { animation: none; } }
  }
```

I broke the reference in 30 ways and ran the checks each time. "Reacted" lists the failing checks.

| Break | Score | Reacted |
|---|---|---|
| tokens outside a layer | 7 / 8 | 1 |
| light tokens not re-declared per scope | 7 / 8 | 1 |
| remove the theme layer from the statement | 8 / 8 | none |
| dark muted too light | 7 / 8 | 3 |
| light muted too light | 7 / 8 | 3 |
| light muted at 4.48 | 7 / 8 | 3 |
| danger button reads accent | 7 / 8 | 2 |
| button ignores the hook | 7 / 8 | 2 |
| ghost not transparent | 7 / 8 | 2 |
| card variant declares the public hook | 7 / 8 | 4 |
| card ignores the ancestor hook | 7 / 8 | 4 |
| no scroll lock | 7 / 8 | 5 |
| lock never released | 7 / 8 | 5 |
| no table wrapper style | 7 / 8 | 6 |
| header not sticky | 7 / 8 | 6 |
| header transparent | 7 / 8 | 6 |
| inputs blow out the grid | 8 / 8 | none |
| inputs not full width | 7 / 8 | 7 |
| error uses :invalid | 7 / 8 | 7 |
| error always hidden | 7 / 8 | 7 |
| forced-colours rule removed | 7 / 8 | 8 |
| reduced-motion rule removed | 7 / 8 | 8 |
| reduced-motion rule empty of none | 7 / 8 | 8 |
| no motion at all | 8 / 8 | none |
| no motion at all and no dialog animation | 8 / 8 | none |
| !important on the dark theme | 7 / 8 | 1 |
| island not isolated | 7 / 8 | 1 |
| hover without derived colour | 7 / 8 | 2 |
| add size-agnostic extra rule (equivalent) | 8 / 8 | none |
| Remove the transition **and** the dialog animation together | 7 / 8 | 8 |

Five breaks fail no check, and I do not count them as defects in the reference: removing `theme` from the layer statement changes nothing because `@layer theme` blocks appear after the others anyway (the statement only matters when the blocks appear in a different order than you want); removing `min-width: 0` changes nothing because `width: 100%` on the inputs already frees the tracks (B7 note); removing either the transition or the dialog animation alone leaves the other motion in place, and the check only requires that some motion exists; adding an unused `@keyframes` is a deliberate control.

- **G-W1.** Token values can be `light-dark()`, `color-mix()`, or colours in other spaces, and computed values serialise as `oklab()` or `oklch()`; a canvas converts any of them to RGB for the ratio.
- **G-W2.** An island inside a dark scope has no tokens of its own if they were declared on `:root` only, so it inherits the dark values. With `[data-theme]` in the selector the island re-declares the light tokens (the mutation that removed it fails check 1).
- **G-W3.** The `:has()` rule reacts to the dialog's modal state without script and releases when it closes. It does not reserve the scrollbar width (add `scrollbar-gutter: stable`), and I did not test it on mobile viewports.
- **G-W4.** Run the page with forced colours emulated (the test runner has an option, as in L61 section 4.11) and read the computed border colour of a button; or look at it in the devtools rendering panel.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (57 items) | 57 | |
| B (12 items) | 12 | |
| C (8 defects) | 8 | |
| D (8 problems) | 8 | |
| G (8 checks + 4 written) | 12 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** `@supports`, fallbacks, targets → [53](53_compat_and_tooling.md) · CSS Modules, layers for global CSS, hydration → [54](54_css_in_react_nextjs.md) · encapsulation, shadow roots, design-system CSS → [55](55_css_in_angular_and_libraries.md) · comparing approaches → [56](56_ecosystem_comparison.md) · utility-first and decisions → [57](57_utility_first_and_decisions.md) · grid shells, sticky → [58](58_app_shell_navigation.md) · tables and forms → [59](59_tables_and_forms.md) · dialogs, popovers, details → [60](60_overlay_components.md) · tokens, hooks, layers, themes → [61](61_theming_and_primitives.md).

**Key takeaways of Modules 21–24**

- Choose the cheapest compatibility mechanism, and give tools the same targets.
- Framework boundaries are rules about who owns which nodes; tokens, parts and layers are the stable levers.
- Compare styling approaches by output, size and order, and label maintenance claims as judgment.
- Grid and sticky failures are usually about minimum sizes, stretching and scroll containers.
- Tables and forms have their own sizing rules; validate with `:user-invalid`.
- Native overlays give focus, inertness and light dismiss; scroll lock, animation and keyboard patterns beyond Tab are yours.
- A component API is a hook with a semantic default; variants set private variables; tokens belong in a layer.
- Themes are tested, not trusted: contrast contracts, forced colours, dark mode, and the test of the test.
- Not measured across Modules 21–24: other engines, assistive technology, persistence and flash on load, performance at scale.

---

## References

- Lessons [53](53_compat_and_tooling.md) · [54](54_css_in_react_nextjs.md) · [55](55_css_in_angular_and_libraries.md) · [56](56_ecosystem_comparison.md) · [57](57_utility_first_and_decisions.md) · [58](58_app_shell_navigation.md) · [59](59_tables_and_forms.md) · [60](60_overlay_components.md) · [61](61_theming_and_primitives.md)
- MDN: [Cascade layers](https://developer.mozilla.org/en-US/docs/Web/CSS/@layer), [`:user-invalid`](https://developer.mozilla.org/en-US/docs/Web/CSS/:user-invalid), [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`table-layout`](https://developer.mozilla.org/en-US/docs/Web/CSS/table-layout), [`<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog), [`light-dark()`](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark)
- WCAG 2.2: <https://www.w3.org/TR/WCAG22/>

---

*Say `next` for Lesson 62 — Interview Challenges I (see the roadmap).*
{% endraw %}
