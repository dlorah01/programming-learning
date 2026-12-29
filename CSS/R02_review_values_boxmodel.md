---
layout: default
title: "Review R02 — Values and Box Model (Lessons 05–13)"
---
# Review R02 — Values and Box Model (Lessons 05–13)

> Modules 2–4 — Selectors, values and units, box model and fundamental layout · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [05](05_selectors_basic_and_combinators.md) · [06](06_pseudo_classes_and_elements.md) · [07](07_modern_selectors_and_strategy.md) · [08](08_units.md) · [09](09_sizing_keywords_and_math.md) · [10](10_color_and_gradients.md) · [11](11_box_model.md) · [12](12_flow_and_formatting_contexts.md) · [13](13_overflow_replaced_containing_blocks.md) · Previous review: [R01](R01_review_foundations.md) · Next: Lesson 14 — Fonts, Web Fonts, Variable Fonts *(say `next`)*

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3–3.5 hours. **Split it across two or three sittings** (A+B, then C+D, then E+F+G): spacing improves retention, and the second sitting doubles as a delayed retrieval test of the first.

Nothing in this document is marked as "done" until you tell me you completed it.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Selector anatomy, attribute selectors, combinators, escaping | 05 | A, B, D, F |
| Pseudo-classes, pseudo-elements, `:nth-*`, form and focus states | 06 | A, B, C, D |
| `:is()`/`:where()`/`:not()`/`:has()`, specificity, selector strategy | 07 | A, B, G |
| Units, percentages, viewport units, zoom and font settings | 08 | A, B, C, D, E, F |
| Intrinsic sizing keywords, `calc()`/`min()`/`max()`/`clamp()` | 09 | A, B, C, G |
| Color spaces, `color-mix()`, `light-dark()`, contrast, gradients | 10 | A, B, C, D, G |
| Box areas, `box-sizing`, constraint equation, min/max resolution | 11 | A, B, C, E, F, G |
| `display`, BFC, margin collapsing, inline gaps | 12 | A, B, C, E, F, G |
| `overflow`, replaced elements, containing blocks, sticky | 13 | A, B, C, E, G |
| **Spiral back to Module 1** (origins, IACVT, specificity) | 02–04 | A (last block), C, D |

---

## Part A — Closed-book retrieval (≈ 40 min)

Answer each in 1–3 sentences, from memory. Blocks A1–A4 are separated so you can take a break between them.

### A1 — Selectors (Lessons 05–07)

1. Define *simple selector*, *compound selector*, *complex selector* and *subject*. In which direction does the browser read a complex selector, and why does that matter?
2. List the six attribute operators and the two case flags. What do `[a^=""]`, `[a$=""]` and `[a*=""]` match?
3. What is the difference between `.a .b`, `.a.b`, `.a > .b`, `.a + .b` and `.a ~ .b`? Name one thing no combinator can do.
4. Write the selectors for `class="md:flex"`, `class="2xl:p-4"` and `id="7up"`. Which JavaScript function builds a safe selector for you?
5. Pseudo-class vs pseudo-element: syntax, specificity weight, and where each may appear in a compound selector.
6. Which child positions match `:nth-child(3n+2)`, `:nth-child(-n+3)` and `:nth-child(n+4)`? What is the difference between `:nth-child` and `:nth-of-type`, and what does `of S` add?
7. `:focus` vs `:focus-visible` vs `:focus-within`: what does each match? Why guard `:hover` styles with `@media (hover: hover)`?
8. Why is `input:invalid { border-color: red }` poor UX, and what are two alternatives?
9. A `::before` rule is written correctly but nothing shows. Give three reasons. What are pseudo-elements *not*?
10. State the specificity contribution and forgiving-list behavior of `:is()`, `:where()`, `:not()` and `:has()`.
11. Write selectors for: (a) a card that contains an image, (b) a label that comes right before a required input, (c) the list item *before* the hovered one.
12. How do you feature-detect `:has()` and progressively enhance? Name one selector-performance claim that is folklore.

### A2 — Values, units and color (Lessons 08–10)

{:start="13"}
13. What is a CSS `px`? What are `em`, `rem`, `ch` and `lh` relative to?
14. What do `svh`, `lvh` and `dvh` mean, and why do `100vh` and `100vw` misbehave?
15. What does `%` refer to for `padding-top`, `height`, `line-height` and `translate`? When does a percentage `height` behave like `auto`?
16. Browser zoom vs the user's default-font-size setting: which units follow which? Why is `html { font-size: 16px }` an accessibility bug?
17. Define `min-content`, `max-content` and `fit-content` (give the formula). What does `width: auto` do for a block, a float and an absolutely positioned box?
18. Which of `min()` and `max()` is the *upper* bound? Write `clamp()` in terms of `min()` and `max()`. List three `calc()` syntax traps.
19. Derive a fluid `clamp()` for 1rem at 20rem viewport to 2rem at 80rem viewport. Why must the preferred value include a `rem` term?
20. Color space vs gamut: why prefer OKLCH over HSL for building scales? What does `@media (color-gamut: p3)` ask?
21. How does `color-mix()` normalize percentages that sum to less than 100%? Why must you always write `in <space>`?
22. `color-scheme` vs `light-dark()` vs `prefers-color-scheme`: what does each do?
23. State the WCAG 2.x contrast thresholds for normal text, large text and UI components. How does alpha differ from `opacity`?
24. Gradient stop fix-up: what happens with no positions, with a position smaller than an earlier one, and with a bare percentage between two colors?

### A3 — Box model and flow (Lessons 11–13)

{:start="25"}
25. Name the four box areas. What does `box-sizing: border-box` change, and which properties does it apply to?
26. Write the horizontal constraint equation for a block-level, non-replaced box. What happens when it is over-constrained (ltr)?
27. In what order are `width`, `min-width` and `max-width` resolved? Who wins when `min-width > max-width`?
28. Why does a border need `border-style`? Which properties do not apply to a non-replaced inline box?
29. Outer vs inner `display`: write the two-value forms of `inline-block`, `flex` and `flow-root`.
30. What creates a block formatting context (name five triggers)? What are its three effects?
31. Give the margin-collapsing rule for adjacent siblings, parent–first-child and an empty block. What is the collapsed value of `30px`, `20px` and `-10px`? Name three ways to prevent collapsing.
32. Why is there a gap under an inline `<img>` and between inline-blocks? Give the fixes.
33. How are `overflow-x` and `overflow-y` converted when only one is `visible`? What does `overflow: clip` do differently from `hidden`?
34. Why can a `position: sticky` header fail to stick? Give the three most common causes.
35. What size does a replaced element get when CSS gives none? What do `width` and `height` attributes on `<img>` contribute besides pixels? Contrast `object-fit: cover` and `contain`.
36. For `static`, `relative`, `absolute`, `fixed` and `sticky`: what is the containing block? Name three properties that make an ancestor the containing block for `fixed` descendants.

### A4 — Spiral back to Module 1 (Lessons 02–04)

{:start="37"}
37. `li { display: flex }` is in your stylesheet and `<li hidden>` is still visible. Which cascade criterion explains it? What is the least-escalating fix?
38. `:root { --gap: 1 rem } .x { padding: var(--gap) }`. What is the used padding, and which stage of the pipeline "fails late"?
39. Compute the specificity of `.card:not(#a, .b) .t`, `:where(.card) .t` and `#hero :is(.a, .b)`.

---

## Part B — Predict the result (closed-book, ≈ 40 min)

For each: write the final value **and the rule that decides it**. Name the lesson concept (specificity, value stage, box area, formatting context, containing block…).

**B1.** `<div class="card" id="hero"><p class="t">x</p></div>`. Color of the paragraph?
```css
.card:not(.x, #y) .t   { color: red; }
#hero .t               { color: blue; }
:is(#hero, .z) p       { color: green; }
```

**B2.**
```html
<ul>
  <li>A</li>
  <li class="item">B</li>
  <li>C</li>
  <li class="item">D</li>
  <li class="item">E</li>
</ul>
```
Which elements match: (a) `li:nth-child(2 of .item)`, (b) `li.item:nth-child(2)`, (c) `li:nth-child(-n+2 of .item)`?

**B3.**
```html
<div class="a"><p class="b">1</p><p>2</p><p class="b">3</p></div>
```
Which paragraphs match: (a) `.b + p`, (b) `.b ~ .b`, (c) `p:has(+ .b)`?

**B4.** `html { font-size: 20px }`. `<body>` declares nothing. `<div id="w">` is a direct child of `body`.
```css
#w { font-size: .5em; }
#w .a { font-size: 2em; line-height: 1.5; padding-top: 1em; margin-left: 1.5rem; height: 2lh; }
```
Computed `font-size`, `padding-top`, `margin-left` and `height` of `.a`?

**B5.** `.p { width: 400px; height: 200px }` and its only child:
```css
.c { padding-top: 10%; height: 50%; margin-left: 5%; }
```
Used `padding-top`, `height` and `margin-left` of `.c`?

**B6.** A block `.p` is 400px wide; the viewport is 1000px wide. Resolved widths of: (a) `width: min(100%, 600px)`, (b) `width: max(100%, 600px)`, (c) `width: clamp(200px, 50vw, 400px)`. What is (c) in a 300px-wide viewport?

**B7.** (a) `.b { width: 300px; padding: 20px; border: 5px solid; margin: 10px }` with `content-box`, then with `border-box`: what are `offsetWidth` and `getComputedStyle(el).width` in each case? (b) In a 500px-wide parent, `.c { width: 300px; margin-left: 50px; margin-right: 50px }`: how far is the child's right border edge from the parent's right content edge, and which rule decides?

**B8.** `.x { width: 500px; max-width: 300px; min-width: 400px }`. Used width?

**B9.** Parent P (`margin-bottom: 30px`, `height: auto`, no padding or border) contains one child (`height: 50px; margin-bottom: -10px`). P's next sibling S has `margin-top: 20px`. (a) What is the distance from P's bottom border edge to S's top border edge, and what is P's height? (b) Same questions after adding `display: flow-root` to P.

**B10.** Computed `overflow-x` / `overflow-y` for: (a) `overflow-x: hidden; overflow-y: visible`, (b) `overflow-x: clip; overflow-y: hidden`, (c) `overflow-x: clip; overflow-y: visible`.

**B11.**
```html
<div id="a" style="position: relative; padding: 10px; height: 200px">
  <div id="b" style="padding: 10px">
    <div id="c" style="position: absolute; top: 0; left: 0; width: 50%; height: 50%"></div>
  </div>
</div>
```
`#a` is a block in a 600px-wide container, no border. (a) What are `#c`'s width and height, and where is its top-left corner? (b) A different page: `<div style="transform: translateX(0); width: 300px; height: 100px; margin: 20px"><span style="position: fixed; top: 0; left: 0">F</span></div>`. Where does the span appear?

**B12.** `<img width="400" height="200" src="…">` (an image with a 2:1 intrinsic ratio) inside `<figure style="width: 300px; margin: 0">`. Rendered size with (a) `img { max-width: 100% }` only, (b) `img { max-width: 100%; height: auto }`?

**B13.** Computed colors: (a) `color-mix(in srgb, red 30%, blue 30%)`, (b) `color-mix(in srgb, red 80%, blue 80%)`.

---

## Part C — Debug a broken page (≈ 40 min, in the browser)

Save the HTML as `r02-debug.html` and the CSS as `r02-debug.css` in the same folder. Intended design: a dark sticky header bar with a fluid-size title; a 320px-wide card (border included in the 320px) with a "New" tip pinned to its top-right corner, a circular 64×64 avatar sitting snugly in a gray wrapper, a one-line name with an ellipsis and a small red dot before it, a link that turns red on hover/keyboard focus and shows a visible focus ring; readable gray bio text; a roster list with zebra stripes over the **visible** rows only; and a layout that does not scroll sideways.

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>R02 debug</title>
<link rel="stylesheet" href="r02-debug.css">
</head>
<body>
<div class="page">
  <header class="bar">
    <h1>Team directory</h1>
  </header>
  <main class="grid">
    <article class="card">
      <span class="tip">New</span>
      <div class="avatar-wrap">
        <img class="avatar" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'%3E%3Crect width='96' height='96' fill='%2338bdf8'/%3E%3Ccircle cx='48' cy='38' r='16' fill='white'/%3E%3Crect x='20' y='60' width='56' height='36' rx='18' fill='white'/%3E%3C/svg%3E" width="96" height="96" alt="">
      </div>
      <div class="head">
        <h2 class="name">Ada Lovelace, Principal Analytical Engine Researcher</h2>
        <a class="link" href="https://example.com" data-kind="external">Site</a>
      </div>
      <p class="bio">Writes the first published program. Prefers notes longer than the article.</p>
    </article>
    <ul class="roster">
      <li>Ada</li>
      <li hidden>Bob</li>
      <li>Cyd</li>
      <li>Dee</li>
    </ul>
    <div style="height: 1500px"></div>
  </main>
</div>
</body>
</html>
```
```css
:root { --gap: 1rem; }
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; }

.page { overflow-x: hidden; }

.bar { position: sticky; top: 0; width: 100vw; background: #1e293b; color: white; }
.bar h1 { margin-top: 1.5rem; font-size: 4vw; }

.grid { max-width: calc(100%-2rem); margin-inline: auto; padding: var(--gap); }

.card { width: 320px; padding: 20px; border: 2px #cbd5e1; }
.tip { position: absolute; top: 8px; right: 8px; }

.avatar-wrap { background: #e2e8f0; }
.avatar { width: 64px; border-radius: 50%; }

.head { display: flex; gap: 12px; }
.name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name::before { content: ""; background: #ef4444; border-radius: 50%; }

.link:hover, .link:focus-visble { color: #dc2626; }
.link:focus { outline: none; }

.bio { color: #999; }

.roster li { display: flex; }
.roster li:nth-child(even) { background: #f1f5f9; }
```

**Tasks**

1. List **every** defect you can find *before* fixing anything. There are at least 14 real ones, **and one line that looks wrong but is not a defect**. For each real defect give the symptom, the lesson-level rule, and the fix.
2. Fix them with the **least** escalation: no `!important`, no new IDs.
3. Verify each fix in DevTools (Computed pane, box model diagram, Layout overlays) and note which pane proved it.
4. Resize to ~375px, then zoom to 200%, and re-check the header title and the layout.
5. Bonus: identify the one line that is not a defect, explain *why* it works, and say what would change if the `overflow` on it were removed.

---

## Part D — Code review (≈ 15 min)

You are reviewing this pull request into a shared stylesheet. Write the review comments you would leave: what is wrong, why (name the rule), and what to do instead. There are at least 11 issues.

```css
/* layout.css */
.container { width: 100vw; padding: 0 20px; }
.hero      { height: 100vh; overflow: hidden; }
.card      { width: 100%; padding: 16px; border: 1px solid #ddd; }
.card img  { width: 100%; height: 200px; }
.title     { font-size: 3vw; }
.row > * + * { margin-left: 16px; }

/* interaction.css */
.btn:hover   { background: #1d4ed8; }
input:invalid { border-color: red; }
body.modal-open { overflow: hidden; }
.meta { color: #aaa; background: #fff; }

/* effects.css */
.page  { will-change: transform; }
.toast { position: fixed; bottom: 16px; right: 16px; }
.tooltip { position: absolute; top: 100%; left: 0; }
```

---

## Part E — Explain it (Feynman, ≈ 20 min)

Write 4–6 sentences for each, as if teaching a junior colleague. Each answer must contain a **checklist or a rule they can reuse**.

1. "Why does my `width: 100%` element overflow its parent?"
2. "Why does my `position: sticky` header not stick?"
3. "Why is there a mysterious gap under my image (or between my inline-blocks)?"
4. "I have `px`, `rem`, `em`, `%`, `vw`, `ch`, `lh`, and `dvh`: how do I choose?"

---

## Part F — Interview rapid fire (≈ 15 min, out loud)

Answer each in under 45 seconds, aloud, as in an interview.

1. What does `box-sizing: border-box` change, and why do most resets set it?
2. What does `margin: auto` do horizontally and vertically in normal flow?
3. Explain margin collapsing and how to stop it without hacks.
4. What is a block formatting context? Name three ways to create one and what each costs you.
5. `min-width` and `max-width` conflict: who wins, and why?
6. What is wrong with `height: 100vh` on mobile, and what are the options?
7. When would you use `clamp()`? Give an example and say what the middle term must contain.
8. `:is()` vs `:where()`: when do you pick each in a design system?
9. How do you decide between `px`, `rem` and `em` for a component?
10. What are the side effects of `overflow: hidden`?
11. Can I use `:has()` in production? How do you answer *and* verify?
12. What is a containing block and what breaks when a parent has `transform`?

---

## Part G — Cumulative build with self-checking tests (≈ 45 min)

Create `r02-lab.html` with the markup below. Write **only the CSS** (in the `<style>` element, so the assertions can read it) to satisfy every requirement, then paste the test script in the DevTools console. The test script needs a browser with `:has()`, `lh` units, `color-mix()` and `light-dark()` (all current evergreen browsers).

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>R02 lab</title>
<style>
/* YOUR CSS HERE */
</style>
</head>
<body>
  <ul id="list" class="list">
    <li>One</li>
    <li hidden>Hidden</li>
    <li>Two</li>
    <li>Three</li>
    <li>Four</li>
  </ul>

  <div id="stage" class="stage" style="width: 500px">
    <p id="lead" class="lead">Lead</p>
    <div id="box" class="box">Box</div>
    <div id="fluid" class="fluid">Fluid</div>
    <div id="clip" class="clip"><div class="wide">A very wide child</div></div>
    <figure id="fig" class="fig">
      <img id="pic" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 200'%3E%3Crect width='400' height='200' fill='%230d9488'/%3E%3C/svg%3E" width="400" height="200" alt="">
    </figure>
    <div id="host" class="host"><span id="badge" class="badge">!</span></div>
    <input id="bad" aria-invalid="true" value="x">
    <div id="swatch" class="swatch">swatch</div>
    <div id="ld" class="ld">light-dark</div>
  </div>
</body>
</html>
```

**Requirements**

1. **No `!important` anywhere.**
2. **List.** `ul` and `ol` reset with **zero specificity** (`list-style: none; padding: 0; margin: 0`), written *after* a `.list { list-style: square }` rule that must still win. Every `li` in `.list` is a flex container, but `li[hidden]` must still be hidden **without** raising specificity above `(0,1,1)` and without `!important`. Odd-numbered **visible** items (One, Three) get background `#eee`, even ones stay transparent.
3. **Flow.** `.stage` must contain its children's margins (no collapse through it) **without** padding, border or `overflow`. `.lead` has `font-size: 2em` and a top margin of exactly one line of its own text, written with the unit that tracks that. (`body` is `16px/1.5`.)
4. **Box.** `.box` is exactly 300px wide **including** a 4px solid border and 20px padding, written with `width: 300px`.
5. **Math.** `.fluid` is 50% of its container, never below 200px or above 400px, in a **single** declaration (no media queries).
6. **Overflow.** `.clip` clips horizontally but does **not** become a scroll container and does not change its vertical behavior.
7. **Replaced.** `#fig` is 300px wide with no margin; the image fills it, keeps its ratio, never overflows, and leaves **no gap** under it.
8. **Containing block.** `.badge` is pinned 8px from the top and right edges of `.host` (60px tall) using `position: absolute`.
9. **`:has()`.** `.stage` gets `outline: 2px solid rgb(220, 38, 38)` while it contains any element with `aria-invalid="true"`, and loses it when that attribute is removed.
10. **Color.** `.swatch` is `color-mix()` in sRGB of `red 30%` and `blue 30%`. `.ld` uses `color-scheme: light dark` and `light-dark(#111, #eee)`.

**Test script (paste in the console):**

```js
(() => {
  const q = s => document.querySelector(s);
  const cs = (s, p) => getComputedStyle(q(s))[p];
  const R = s => q(s).getBoundingClientRect();
  const css = document.querySelector('style').textContent;
  const t = (name, ok) => console[ok ? 'log' : 'error'](`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  const items = [...document.querySelectorAll('#list li')];
  const bg = el => getComputedStyle(el).backgroundColor;

  // Selectors, display
  t('no !important',                                   !css.includes('!important'));
  t('uses :where() for the list reset',                /:where\(/.test(css));
  t('.list wins over the zero-specificity reset',      cs('#list', 'listStyleType') === 'square');
  t('visible items are flex containers',               cs('#list li:nth-child(3)', 'display') === 'flex');
  t('hidden item is still hidden',                     getComputedStyle(items[1]).display === 'none');
  t('zebra: One (1st visible) striped',                bg(items[0]) === 'rgb(238, 238, 238)');
  t('zebra: Two (2nd visible) plain',                  bg(items[2]) === 'rgba(0, 0, 0, 0)');
  t('zebra: Three (3rd visible) striped',              bg(items[3]) === 'rgb(238, 238, 238)');
  t('zebra: Four (4th visible) plain',                 bg(items[4]) === 'rgba(0, 0, 0, 0)');

  // Flow, units
  t('lead margin-top = 1lh of its own line (48px)',    cs('#lead', 'marginTop') === '48px');
  t('stage contains the lead margin (no collapse)',    Math.round(R('#lead').top - R('#stage').top) === 48);

  // Box model
  t('box border box = 300px',                          q('#box').offsetWidth === 300);
  t('box padding box = 292px (4px borders)',           q('#box').clientWidth === 292);
  t('box content = 252px',                             q('#box').clientWidth - 40 === 252);
  t('box border drawn (4px)',                          cs('#box', 'borderTopWidth') === '4px');

  // Math
  const stage = q('#stage'); const old = stage.style.width;
  const w = px => { stage.style.width = px; return q('#fluid').offsetWidth; };
  t('fluid: 50% of 500 = 250px',                       w('500px') === 250);
  t('fluid: floor 200px at stage 300',                 w('300px') === 200);
  t('fluid: ceiling 400px at stage 1000',              w('1000px') === 400);
  stage.style.width = old;

  // Overflow, replaced
  t('clip: overflow-x is clip',                        cs('#clip', 'overflowX') === 'clip');
  t('clip: overflow-y stays visible (not converted)',  cs('#clip', 'overflowY') === 'visible');
  t('image width 300 (max-width: 100% of figure)',     q('#pic').offsetWidth === 300);
  t('image height 150 (ratio kept)',                   q('#pic').offsetHeight === 150);
  t('figure height 150 (no descender gap)',            q('#fig').offsetHeight === 150);

  // Containing block
  t('badge is positioned against #host',               q('#badge').offsetParent === q('#host'));
  t('badge 8px from host top',                         Math.round(R('#badge').top - R('#host').top) === 8);
  t('badge 8px from host right',                       Math.round(R('#host').right - R('#badge').right) === 8);

  // :has(), color
  t(':has() outline when invalid child exists',        cs('#stage', 'outlineStyle') === 'solid' && cs('#stage', 'outlineColor') === 'rgb(220, 38, 38)');
  q('#bad').removeAttribute('aria-invalid');
  t(':has() outline gone when attribute removed',      cs('#stage', 'outlineStyle') === 'none');
  q('#bad').setAttribute('aria-invalid', 'true');
  const ref = document.createElement('i'); ref.style.color = 'color(srgb 0.5 0 0.5 / 0.6)'; document.body.append(ref);
  t('color-mix 30%+30% = 50/50 mix at alpha .6',       cs('#swatch', 'color') === getComputedStyle(ref).color);
  ref.remove();
  const ld = q('#ld');
  ld.style.colorScheme = 'light'; const a = getComputedStyle(ld).color;
  ld.style.colorScheme = 'dark';  const b = getComputedStyle(ld).color;
  ld.style.colorScheme = '';
  t('light-dark(): light → rgb(17, 17, 17)',           a === 'rgb(17, 17, 17)');
  t('light-dark(): dark → rgb(238, 238, 238)',         b === 'rgb(238, 238, 238)');
})();
```

*On an empty stylesheet six guard assertions pass vacuously (hidden item hidden, two "plain" zebra rows, `overflow-y` visible, `:has()` outline gone, no `!important`). A correct solution passes all 30.*

**After it passes, answer in writing:**
(a) Why does `li { display: flex }` un-hide `<li hidden>`, and why does `li:where([hidden])` fix it without escalation? (b) Why is `nth-child(odd of :not([hidden]))` correct and `nth-child(odd)` wrong here? (c) Which formatting-context behavior makes `.stage` contain the lead margin, and name two other triggers you did **not** use and why they would be worse. (d) What does the browser do with the `1lh` margin and the `2em` font-size, step by step (which value stage resolves each)? (e) Why is `overflow-x: clip` safe next to `overflow-y: visible`, but `overflow-x: hidden` is not? (f) Which part of the test for `.fluid` proves the `clamp()` is evaluated at layout time, not computed time?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1 — Selectors**

1. *Simple* = one type/universal/class/ID/attribute/pseudo-class (`.a`, `[x]`, `:hover`). *Compound* = simple selectors with no combinator between them (`a.btn[href]:hover`). *Complex* = compounds joined by combinators. The *subject* is the element the rightmost compound selects (the one that gets styled). Matching reads **right to left**: find candidates for the subject, then check the ancestors/siblings. So the *rightmost* compound should be the specific one, and descendant chains are checked upward.
2. `=` exact, `~=` whitespace-separated word, `|=` exact or prefix followed by `-`, `^=` starts with, `$=` ends with, `*=` contains. Flags: `i` (ASCII case-insensitive), `s` (case-sensitive). `[a^=""]`, `[a$=""]`, `[a*=""]` (and `[a~=""]`) match **nothing** (an empty substring never matches).
3. `.a .b` any `.b` descendant of `.a`; `.a.b` one element with both classes; `.a > .b` direct child; `.a + .b` the **next** sibling immediately after `.a`; `.a ~ .b` any **later** sibling. Combinators can't walk *up* or select a previous sibling (that is what `:has()` adds).
4. `.md\:flex`, `.\32 xl\:p-4` (`\32 ` is the hex code of `2` plus a terminating space), `#\37 up`. In JS: `` `.${CSS.escape('2xl:p-4')}` ``.
5. Pseudo-class: one colon, a state of the element, specificity `(0,1,0)`, anywhere in a compound. Pseudo-element: `::`, a generated/sub part of the element, specificity `(0,0,1)`, **only at the end of the compound** (nothing after it except a few user-action pseudo-classes).
6. `3n+2` → 2, 5, 8, … ; `-n+3` → 1, 2, 3 ; `n+4` → 4, 5, 6, … . `-child` counts among **all element siblings**; `-of-type` counts among siblings of the same *tag*. `of S` counts only siblings that match `S` (`li:nth-child(odd of :not([hidden]))`), and its specificity is the pseudo-class plus the most specific selector in `S`.
7. `:focus` = the element has focus (any method). `:focus-visible` = it has focus *and* the browser's heuristic says the indicator should show (keyboard, programmatic after keyboard, text fields). `:focus-within` = the element **or any descendant** has focus. Guard `:hover` because on touch devices a tap triggers a sticky hover state; `@media (hover: hover)` limits it to devices where hover exists.
8. It paints every empty `required` field red **on page load**, before the user touched anything. Alternatives: `:user-invalid` (only after interaction; verify support), `input:not(:placeholder-shown):invalid`, or a `data-touched`/`aria-invalid` attribute that your JS sets after blur or submit.
9. (1) `content` is missing (`content: ""` is enough, but `content` must be declared); (2) the generated box is empty and inline, so it has no width/height (needs `display: inline-block|block` and a size, or text); (3) the element is a replaced/void element (`img`, `input`) which doesn't get `::before/::after` in most engines; also an ancestor's `overflow`/`clip` or a z-index/stacking problem can hide it. Pseudo-elements are **not in the DOM**: JavaScript can't select them and `querySelector` can't find them; you reach their styles with `getComputedStyle(el, '::before')`.
10. `:is()` and `:not()` take the specificity of their **most specific argument** (even if that argument doesn't match); `:has()` also takes the most specific argument of its relative selector list; `:where()` is always `0`. `:is()`, `:where()` use **forgiving** selector lists (an invalid entry is ignored); `:not()` and `:has()` are **not** forgiving in the current spec (an invalid entry invalidates the whole rule, Lesson 01).
11. (a) `.card:has(img)` or `.card:has(> img)`; (b) `label:has(+ input:required)`; (c) `li:has(+ li:hover)`.
12. `@supports selector(:has(a)) { … }` (or write a baseline rule first and the `:has()` enhancement after it). Folklore: "descendant selectors are slow, so keep chains short" and "`*` is slow" as a day-to-day concern: selector matching is rarely the bottleneck compared with layout and paint (measure before optimizing). Broad `:has()` on frequently invalidated subtrees *can* cost more, so scope it.

**A2 — Values, units and color**

{:start="13"}
13. A CSS pixel is a unit defined by a visual angle (the reference pixel at 96 dpi at arm's length), not a hardware pixel: one CSS px is several device pixels on high-density screens. `em` = the element's own computed `font-size` (for `font-size` itself: the parent's); `rem` = the root element's font-size; `ch` = the advance width of `0` in the element's font; `lh` = the element's computed line-height.
14. `svh` = *small* viewport (browser UI shown), `lvh` = *large* viewport (UI retracted), `dvh` = *dynamic* (changes as the UI moves). `100vh` equals the large viewport, so on a phone with a visible toolbar content is cut off; `100vw` includes the vertical scrollbar, so a full-width element overflows by the scrollbar width (and causes a horizontal scroll).
15. `padding-top` (and all padding/margin sides) → the containing block's **width**; `height` → the containing block's height (only if it is *definite*, otherwise the percentage behaves as `auto`); `line-height` → the element's **own** font-size; `translate` → the element's **own** border-box size.
16. Browser zoom scales everything (`px` included); the default-font-size setting only moves **root-relative** units (`rem`, and `em` through inheritance), not `px`. `html { font-size: 16px }` ignores a user who set a larger default; use `100%` (or leave it) and size in `rem`.
17. `min-content` = the narrowest size without overflowing the content (longest unbreakable word/inline-block); `max-content` = the size with no soft wraps; `fit-content = min(max-content, max(min-content, available))`. `width: auto`: a block **fills** the available width (solving the margin equation); a float and an absolutely positioned box **shrink to fit** (the fit-content formula).
18. `min()` returns the **smaller** value, so it acts as an **upper bound**; `max()` returns the larger, so it's a **lower bound**. `clamp(MIN, VAL, MAX)` = `max(MIN, min(VAL, MAX))`. Traps: `+`/`-` need surrounding spaces (`calc(100% - 2rem)`; `100%-2rem` is invalid); `*`/`/` need a number on one side (no unit × unit; no division by a length); a `var()` that is not a length fails at computed time; `%` inside `calc()` waits for layout.
19. slope = (2 − 1)/(80 − 20) = 1/60 rem per rem of viewport = 1.6667vw; intercept = 1 − 20/60 = 0.6667rem: `clamp(1rem, 0.6667rem + 1.6667vw, 2rem)`. The `rem` term keeps the **user's font setting** in the formula; a `vw`-only size ignores that setting and (under zoom) doesn't grow since zoom shrinks the CSS viewport in step.
20. A *color space* is the model/coordinates (sRGB, Display-P3, OKLCH…); the *gamut* is the range of colors a space/device can show. OKLCH is perceptually uniform: changing `L` changes perceived lightness evenly across hues and `C` behaves predictably, so scales and states look consistent; HSL's "50% lightness" is a different brightness for yellow and blue. `@media (color-gamut: p3)` asks whether the display can show (at least) the P3 gamut.
21. If both percentages are given and sum < 100%, they are scaled up to 100% for the mixing and the **alpha** of the result is multiplied by the original sum (30% + 30% → 50/50 mix at alpha 0.6). With one percentage the other is the complement. `in <space>` is mandatory in the function (and the space changes the result, so state it).
22. `color-scheme` tells the browser which schemes the element supports (affects UA colors, scrollbars and form controls). `light-dark(a, b)` returns `a` or `b` depending on the element's **used** color scheme. `prefers-color-scheme` is a media feature that reflects the user's OS/browser preference (which you can use to choose the scheme).
23. Normal text 4.5:1 (AA), large text (≥ 24px, or ≥ 18.66px bold) 3:1, UI components and graphical objects 3:1 (AAA for text: 7:1/4.5:1). Alpha is part of the color (only that color's pixels are translucent); `opacity` applies to the **whole element** including children, borders and text, and creates a stacking context.
24. No positions → first 0%, last 100%, the others evenly spaced. A position smaller than an earlier one is raised to the largest earlier position (this creates a *hard stop*). A bare `%` between two colors is a **transition midpoint hint** (where the 50% blend sits), not a stop.

**A3 — Box model and flow**

{:start="25"}
25. Content, padding, border, margin (the margin area is the outermost). `border-box` makes `width`/`height` (and `min-`/`max-`) refer to the **border box**; padding and border come out of that size instead of being added to it. It does not affect margin.
26. `margin-left + border-left + padding-left + width + padding-right + border-right + margin-right = width of the containing block`. If over-constrained in ltr, **`margin-right` is recomputed** (the ignored one); `auto` margins absorb the free space: both `auto` → centered.
27. `width` is resolved first; then `max-width` is applied (clamps down); then `min-width` (clamps up). So **`min-width` wins** over `max-width`.
28. `border-style` defaults to `none`, and with `none` (or `hidden`) the computed border width is `0`. For non-replaced inline boxes `width`, `height` (and `min-`/`max-` variants) don't apply, vertical `margin` doesn't affect layout, and vertical `padding`/`border` paint but don't change line-box height.
29. `inline-block` = `inline flow-root`, `flex` = `block flex`, `flow-root` = `block flow-root` (`inline flex` = `inline-flex`).
30. Triggers: the root element, floats, absolutely positioned boxes, `display: inline-block`/`flow-root`/table cells/`flex`/`grid` items (as new contexts), `overflow` other than `visible`/`clip`, `contain: layout/paint/content`. Cleanest: `display: flow-root`. Effects: the BFC **contains its floats**, it **excludes floats from outside**, and **margins don't collapse through its edge** with its children.
31. Adjoining vertical margins collapse: adjacent siblings; a parent and its first/last in-flow child (if no padding/border/BFC/height separates them); an empty block's top and bottom margins. Positive margins → the **largest**; with negatives → **largest positive + most negative**; all negative → the most negative. For `30, 20, −10` → `30 + (−10) = 20`. Prevent: padding or border, a new BFC (`flow-root`, `overflow`), flex/grid containers (their items' margins don't collapse), or use `gap`/one-sided "owner" margins.
32. Inline replaced elements sit on the baseline of a line box, and the line box reserves space for the font's descender below the baseline (the *strut*), so there's a gap. Inline-blocks are separated by the whitespace character between them in the markup. Fixes: `img { display: block }` (or `vertical-align: middle/top`), `line-height: 0`/flex on the parent; for inline-blocks use flex/grid with `gap`, or remove the whitespace.
33. If one axis is non-`visible`, a `visible` in the other axis computes to `auto` (and `clip` computes to `hidden`). `overflow: hidden` creates a scroll container (it can be scrolled programmatically, creates a BFC, and acts as the scrollport for `sticky`); `clip` clips at the overflow clip edge **without** creating a scroll container or BFC and it forbids scrolling (`clip` + `visible` on the other axis stays as written).
34. (1) An ancestor between the header and the viewport has `overflow` other than `visible`/`clip` (it becomes the scrollport, which doesn't scroll); (2) the sticky element has no `top`/`bottom`/inset set; (3) it can only move within its **parent's** box, so a short parent (or the header as the parent's only child) gives no room.
35. 300×150 CSS px (the default object size) when there is no intrinsic size/ratio. The `width`/`height` attributes map to presentational hints and give an **aspect-ratio hint** (`aspect-ratio: auto 400 / 200`), so the layout reserves space before the image loads and prevents layout shift. `cover` scales to **fill** the box and crops; `contain` scales to **fit** inside and letterboxes.
36. static/relative/sticky → the nearest block container's **content box**; absolute → the nearest **positioned** ancestor's **padding box** (or one that creates a containing block, else the initial containing block); fixed → the viewport, unless an ancestor creates one; transform, filter, perspective (and `contain`, and `will-change` of those properties; the exact list varies by engine, test your targets) make that ancestor the containing block for fixed and absolute descendants.

**A4 — Spiral back**

{:start="37"}
37. **Origin**: the UA stylesheet's `[hidden] { display: none }` is in the user-agent origin; your `li { display: flex }` is in the author origin and normal author declarations beat normal UA declarations (specificity isn't even compared). Least escalation: `li:where([hidden]) { display: none }` (or scope your `display` to `li:not([hidden])`).
38. `1 rem` has a space, so `--gap` holds two tokens; `var(--gap)` substitutes fine at parse time, the declaration is "valid", and the failure is detected at computed-value time: **invalid at computed-value time (IACVT)**, so `padding` behaves as `unset` (initial `0`; padding isn't inherited). It "fails late", in the style-calculation stage.
39. `.card:not(#a, .b) .t` = `(1,2,0)` (`.card` + `:not` takes the most specific argument `#a` + `.t`); `:where(.card) .t` = `(0,1,0)`; `#hero :is(.a, .b)` = `(1,1,0)`.
</details>

<details markdown="1">
<summary><strong>Part B answers</strong></summary>

*(All were run in headless Chrome 153 while writing this review; where a browser deviates from the spec I say so.)*

- **B1: `red`.** `:not(.x, #y)` counts its most specific argument even though `#y` never matches: `(0,1,0) + (1,0,0) + (0,1,0) = (1,2,0)`. `#hero .t` is `(1,1,0)`, `:is(#hero, .z) p` is `(1,0,1)`.
- **B2:** (a) **D**: of the `.item` siblings (B, D, E) the 2nd is D. (b) **B**: B is the 2nd child overall *and* has `.item`. (c) **B and D**: the first two of the `.item` siblings.
- **B3:** (a) paragraph **2** (immediately after a `.b`). (b) paragraph **3** (a `.b` that follows another `.b`). (c) paragraph **2** (the `p` whose next sibling is a `.b`; paragraph 1's next sibling has no `.b` class).
- **B4:** `font-size: 20px` (`#w` = .5 × 20px = 10px, then 2 × 10px); `padding-top: 20px` (1em of its own 20px); `margin-left: 30px` (`1.5rem` × 20px root); `height: 60px` (`lh` = 1.5 × 20px = 30px, so `2lh` = 60px).
- **B5:** `padding-top: 40px` (10% of the containing block's **width** 400), `height: 100px` (50% of the definite height 200), `margin-left: 20px` (5% of the width).
- **B6:** (a) `400px` (the smaller of 400 and 600); (b) `600px` (the larger, so it overflows the 400px parent); (c) at 1000px: `50vw = 500`, so clamped to **`400px`**; at 300px: `50vw = 150`, so raised to **`200px`**.
- **B7:** (a) `content-box`: `offsetWidth = 350` (300 + 2×20 + 2×5), `getComputedStyle().width = "300px"` (content width). `border-box`: `offsetWidth = 300` and `getComputedStyle().width = "300px"` (now the border-box width; the content width is 250). (b) **150px**: the equation `50 + 300 + 50 + … = 500` is over-constrained (ltr), so the used `margin-right` becomes `500 − 50 − 300 = 150`. *Observed in Chrome 153: `getComputedStyle(el).marginRight` still reports `50px` here, although the box really sits 150px from the edge; measure with `getBoundingClientRect()` instead of trusting that readout, and check your own browser.*
- **B8: `400px`.** `width` 500 → clamped by `max-width` to 300 → raised by `min-width` to 400; **min wins**.
- **B9:** (a) **20px**; P's height is **50px**. The child's `−10` bottom margin collapses *through* P (no padding, border or BFC) with P's `30` and S's `20`: `30 + (−10) = 20`; the child's margin doesn't shorten P. (b) With `flow-root` the child's `−10` stays **inside** P, so P is **40px** tall, and only P's `30` and S's `20` collapse to **30px**.
- **B10:** (a) `hidden` / `auto` (the `visible` becomes `auto`); (b) `hidden` / `hidden` (`clip` becomes `hidden` when the other axis is not `visible`/`clip`); (c) `clip` / `visible` (the one allowed mix).
- **B11:** (a) `#c`'s containing block is **`#a`'s padding box** (the nearest positioned ancestor; `#b` is static and ignored): 600 × 220 (200 + 10 + 10). So `#c` is **300px × 110px**, and its top-left corner sits at `#a`'s top-left border corner (`top: 0; left: 0` are measured from the padding edge). It does not sit inside `#b` or inside `#a`'s padding. (b) The span appears at the **top-left corner of the transformed div** (offset by its 20px margin), **not** at the viewport's top-left; a transform makes the div the containing block for fixed descendants, and the fixed span now scrolls with the page.
- **B12:** (a) **300 × 200**: width is capped to 300 by `max-width`, but `height: 200` from the attribute still applies, so the image is distorted. (b) **300 × 150**: `height: auto` lets the ratio (from the attributes/intrinsic size) set the height.
- **B13:** (a) `color(srgb 0.5 0 0.5 / 0.6)`: both percentages sum to 60%, so the mix is 50/50 and the alpha is 0.6. (b) `color(srgb 0.5 0 0.5)` (opaque): the sum is 160%, which is normalized down to 100% (50/50), with no alpha reduction.
</details>

<details markdown="1">
<summary><strong>Part C answers (defects, symptoms, fixes)</strong></summary>

Numbers in brackets are what the broken page measured in headless Chrome 153 at a 1000px window with classic scrollbars; the fixed page's values follow the arrow.

1. **`.page { overflow-x: hidden }`** (L13). Any `overflow` other than `visible`/`clip` computes the other axis to `auto` and makes `.page` a **scroll container**; the sticky `.bar` now sticks to `.page`, which never scrolls, so it scrolls away with the page (`bar.top` after scrolling 400px: `-376` → `0`). It was added as a band-aid for defect 2. Fix: delete it. (If you must clip horizontal overflow, `overflow-x: clip` creates no scroll container.)
2. **`.bar { width: 100vw }`** (L08/L09/L11). `100vw` includes the vertical scrollbar, so the bar is wider than the layout viewport (`1000` vs `clientWidth 985` → `985`) and is the reason someone added defect 1. Fix: remove `width`; a block's `auto` width fills the line exactly.
3. **`.bar h1 { margin-top: 1.5rem }`** (L12). The h1's top margin collapses **through** `.bar` (no padding, border or BFC), so the dark bar itself is pushed down 24px with a white strip above it (`bar.top 24` → `0`, `h1.top 24`). Fix: `.bar { display: flow-root }` (or give the bar padding).
4. **`font-size: 4vw`** (L08/L09). The size depends only on the viewport (`40px` at 1000px, ~15px at 375px) and ignores the user's font setting. Zoom shrinks the CSS viewport, so the text doesn't grow. Fix: `clamp(1.5rem, 1rem + 2vw, 2.5rem)`.
5. **`max-width: calc(100%-2rem)`** (L09). Without spaces around `-` this is not a valid `calc()`, so the declaration is dropped (`max-width: none` → `calc(100% - 32px)`). Fix: `calc(100% - 2rem)` (or `min(100% - 2rem, 70rem)`).
6. **`.card { border: 2px #cbd5e1 }`** and the default `content-box` (L11). Two defects on one line: no `border-style`, so the border is `none` and its width computes to `0` (no border is drawn); and under `content-box` the 40px of padding is added to the `320px` width (`offsetWidth 360` → `320`). Fix: `border: 2px solid #cbd5e1; box-sizing: border-box` (or a global reset).
7. **`.tip { position: absolute }` with no positioned ancestor** (L13). Its containing block is the initial containing block (`offsetParent` is `BODY`), so "New" lands in the page's top-right corner instead of the card's. Fix: `.card { position: relative }` (`offsetParent` → the card).
8. **`.avatar { width: 64px }`** while the HTML has `height="96"` (L13). The attribute's presentational height still applies, so the image is `64 × 96` and distorted (an oval, not a circle). Fix: `height: auto` (the ratio hint from the attributes gives `64 × 64`), or `aspect-ratio: 1; object-fit: cover`.
9. **The avatar is an inline image** (L12). It sits on the baseline of a line box, so the gray wrapper is taller than the image by the descender gap (`6px` → `0`). Fix: `.avatar { display: block }` (or `vertical-align: middle`).
10. **`.name::before { content: "" }`** is empty and inline (L06). A zero-width inline box with no content paints nothing. Fix: `display: inline-block; width: .5em; height: .5em` (and a small margin).
11. **`.link:hover, .link:focus-visble { … }`** (L01/L06/L07). `:focus-visble` is a typo (an unknown pseudo-class), and a normal selector list is **not forgiving**: the whole rule is dropped, **including the valid `:hover`** (the hover rule is absent from the style sheet). Fix: spell it correctly. Trade-off: `:is(:hover, :focus-visible)` is forgiving and would have silently ignored just the typo, so the hover would have worked while the keyboard style stayed broken, and you'd notice later.
12. **`.link:focus { outline: none }`** (L06). Removes the focus indicator for keyboard users with no replacement. Fix: delete it (the default ring stays) and style `:focus-visible` with a visible outline.
13. **`.bio { color: #999 }` on white** (L10). The contrast ratio is **2.85:1**, below the 4.5:1 AA threshold for normal text. Fix: a darker gray, e.g. `#595959` (**7.0:1**; `#767676` is the lightest gray that still passes 4.5:1 on white).
14. **`.roster li { display: flex }` un-hides `<li hidden>`** (L12 + L02). The UA stylesheet's `[hidden] { display: none }` is in the user-agent origin; your author `display` wins (`hidden` row `display: flex` → `none`). Fix: `.roster li:where([hidden]) { display: none }` placed after the `display: flex` rule (specificity ties, source order decides).
15. **`.roster li:nth-child(even)` counts the hidden row** (L06). The visible sequence is Ada, Cyd, Dee but the stripes land on position 2 and 4 of the *DOM* (`Bob` hidden, `Dee` striped), so Ada and Cyd are both plain and `Cyd` isn't striped. Fix: `li:nth-child(even of :not([hidden]))` (now Cyd is striped).

**Not a defect — `.name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }` inside `.head { display: flex }`** (L13). A flex item whose `overflow` is not `visible` has an automatic minimum size of **0**, so it is allowed to shrink and the ellipsis works. The well-known `min-width: 0` fix is needed when the overflow lives on a *child* of the flex item, not on the item itself. If you remove `overflow: hidden` from `.name`, the item's automatic minimum size becomes its `min-content` (the full unwrapped text), the ellipsis disappears and the row overflows the card (then `min-width: 0` becomes necessary).

**Fixed stylesheet (one valid solution):**
```css
:root { --gap: 1rem; }
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; }

.bar { position: sticky; top: 0; display: flow-root; background: #1e293b; color: white; }
.bar h1 { margin-top: 1.5rem; font-size: clamp(1.5rem, 1rem + 2vw, 2.5rem); }

.grid { max-width: calc(100% - 2rem); margin-inline: auto; padding: var(--gap); }

.card { position: relative; box-sizing: border-box; width: 320px; padding: 20px; border: 2px solid #cbd5e1; }
.tip { position: absolute; top: 8px; right: 8px; }

.avatar-wrap { background: #e2e8f0; }
.avatar { display: block; width: 64px; height: auto; border-radius: 50%; }

.head { display: flex; gap: 12px; }
.name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name::before { content: ""; display: inline-block; width: .5em; height: .5em; margin-inline-end: .4em; background: #ef4444; border-radius: 50%; }

.link:is(:hover, :focus-visible) { color: #dc2626; }
.link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }

.bio { color: #595959; }

.roster li { display: flex; }
.roster li:where([hidden]) { display: none; }
.roster li:nth-child(even of :not([hidden])) { background: #f1f5f9; }
```
After fixing: resize to 375px (title ≈ `1.5rem` floor, grid never overflows), zoom to 200% (title keeps growing since the `clamp()` has a `rem` term), and tab to the link (focus ring shows; hover and focus turn it red).
</details>

<details markdown="1">
<summary><strong>Part D model review comments</strong></summary>

1. `.container { width: 100vw; padding: 0 20px }`: two bugs. `100vw` includes the scrollbar (horizontal scroll), and under `content-box` the padding is added on top of the width. Use `inline-size: min(100% - 2rem, 70rem); margin-inline: auto`, or `width: auto` + padding.
2. `.hero { height: 100vh; overflow: hidden }`: on mobile `vh` is the *large* viewport, so the bottom is hidden behind the browser UI; `overflow: hidden` then clips content that doesn't fit (and creates a BFC/scroll container). Use `min-height: 100svh` (or `dvh` with a `vh` fallback) and don't clip by default; a min-height lets content grow.
3. `.card { width: 100%; padding: 16px; border }` under `content-box` is 100% + 34px wide: overflow. Add the `border-box` reset (`*, *::before, *::after { box-sizing: border-box }`) or use `width: auto`.
4. `.card img { width: 100%; height: 200px }` distorts every image whose ratio isn't the box's. Use `aspect-ratio` (or the attributes) with `height: auto`, or keep the fixed box and add `object-fit: cover` (+ `object-position`).
5. `.title { font-size: 3vw }`: ignores zoom and user font settings, tiny on phones, huge on desktops. Use `clamp(1.5rem, 1rem + 2vw, 3rem)`.
6. `.row > * + * { margin-left: 16px }`: a physical property in an RTL-capable app, and "owner" margins that break when items wrap or reorder. Use `gap` on a flex/grid container, or `margin-inline-start`.
7. `.btn:hover` with no `:focus-visible` counterpart leaves keyboard users without feedback and gives touch devices a sticky hover. Wrap the hover style in `@media (hover: hover)` and style `:focus-visible` too.
8. `input:invalid { border-color: red }`: every required empty field is red on load. Use `:user-invalid` (verify support) or flag fields after interaction.
9. `body.modal-open { overflow: hidden }`: removing the classic scrollbar shifts the layout by its width. Reserve it with `scrollbar-gutter: stable` on `html`, and make sure your modal handles focus separately.
10. `.meta { color: #aaa }` on white is ~2.3:1: fails WCAG AA 4.5:1. Pick a darker gray (e.g. `#595959`, 7:1) and check contrast for the state variants too.
11. `.page { will-change: transform }` makes `.page` the containing block for fixed (and absolute) descendants, so `.toast { position: fixed }` now sits at the bottom of the page box and scrolls with it. Remove the `will-change` (it is a hint, not a "performance default"), or render the toast outside the transformed ancestor (a portal).
12. `.tooltip { position: absolute; top: 100% }` is only correct if some ancestor is positioned. Make the trigger `position: relative` (and say so in a comment), or the tooltip anchors to the initial containing block.
</details>

<details markdown="1">
<summary><strong>Part E: what a good answer contains</strong></summary>

1. **Overflowing `width: 100%`.** Cause: under `content-box`, `width` is the *content* width, so padding + border are added on top (and `100vw` also includes the scrollbar). Checklist: (1) is `box-sizing: border-box` applied? (2) can you drop `width` entirely, since a block's `auto` fills the parent? (3) do the margins/borders belong to the box? (4) is the parent narrower than you think (flex/grid items with `min-width: auto`)? Rule: *let `auto` do the arithmetic; use `100%` only with `border-box`*.
2. **Sticky not sticking.** Sticky is "relative until a threshold, then pinned inside its **containing block** and relative to the nearest **scrollport**". Checklist: does it have `top` (or another inset)? Does an ancestor have `overflow: hidden/auto/scroll` (it becomes the scrollport and doesn't scroll; use `clip` or remove it)? Is the parent tall enough (a sticky box can't leave its parent)? Debug by walking ancestors in DevTools and checking `overflow` in Computed.
3. **Gap under an image.** Images are inline by default: they sit on the baseline of a line box, and the line box reserves room below the baseline for descenders (the strut). Same family: whitespace between `inline-block`s. Fixes: `display: block` on images (best default: `img { display: block; max-inline-size: 100%; block-size: auto }`), `vertical-align`, flex/grid with `gap`. Rule: *an inline thing lives in a line; a line has its own height*.
4. **Choosing units.** Ask: "what should this size follow?" Text and rhythm → `rem`/`em`/`lh`/`ch` (user setting; the component's own text); parent → `%`; the viewport → `vw`/`svh`/`dvh` (and `clamp()` with a `rem` term for type); the container → `cq*`; fixed hairlines/shadows → `px`. Never pure `vw` for text; never `100vh` for full-height on mobile (use `svh/dvh`); `em` for padding that should scale with a component's text, `rem` for global spacing.
</details>

<details markdown="1">
<summary><strong>Part F: what a good answer contains</strong></summary>

1. `width`/`height` then describe the **border box** (padding and border come out of them), so declared sizes are the sizes you see and percentages plus padding don't overflow; resets set it globally so that components compose predictably (not applicable to margin).
2. Horizontally: `auto` margins absorb free space (centering a block with a width). Vertically in normal flow: `auto` computes to `0` (no vertical centering); use flex/grid `margin: auto` or `align-*` for that.
3. Adjoining vertical margins (siblings, parent–first/last child, empty box) merge into one: largest positive + most negative. Stop it with padding/border, a new BFC (`flow-root`), flex/grid containers; better, avoid it by spacing with `gap` or one-directional ("owner") margins.
4. A region where block layout is self-contained: floats contained, outside floats excluded, margins don't collapse through. `flow-root` (no side effects), `overflow: hidden/auto` (clips/scrolls), float or `position: absolute` (changes layout), `inline-block` (shrink-wraps), `display: flex/grid` (changes children layout), `contain: layout`.
5. `min-width` wins (the resolution order is `width` → `max-width` → `min-width`), which is why a stray `min-width` can force overflow on small screens.
6. `100vh` is the *large* viewport, so on phones part of the page hides behind the toolbar. Options: `100svh` (always visible), `100dvh` (tracks the UI, may reflow), `min-height` instead of `height`, with a `vh` fallback line for older browsers.
7. For fluid values between a minimum and a maximum (type, spacing, container widths): `clamp(1rem, 0.667rem + 1.667vw, 2rem)`. The preferred value must include a **`rem` (or other font-relative) term** so zoom and font-size settings still affect it.
8. `:is()` keeps the specificity of its most specific argument (grouping); `:where()` is zero specificity: use it for base/reset styles you want any class to override and for design-system defaults.
9. `rem` for global scale and spacing (respects the root setting, doesn't compound); `em` when something should scale with its own text (button padding, icons next to text); `px` only for hairlines/borders/shadows that must not scale.
10. It creates a scroll container (and clips), establishes a BFC, converts a `visible` other axis to `auto`, clips focus rings and shadows, breaks `sticky` descendants, and makes the element programmatically scrollable. Prefer `overflow: clip` when you only need clipping.
11. `:has()` has shipped in all three engines since Firefox 121 (Dec 2023), so it counts as Baseline; verify the current status on the Baseline feature explorer for your support matrix, write the baseline style first, and enhance inside `@supports selector(:has(a))` where an older browser must remain usable.
12. The block that resolves a box's percentages and offsets (`static/relative` → parent content box; `absolute` → nearest positioned ancestor's padding box; `fixed` → viewport). An ancestor with `transform`/`filter`/`perspective`/`contain` (check the list per engine) becomes the containing block for **fixed and absolute descendants**, so modals, toasts and tooltips rendered inside it are positioned and clipped relative to it; the usual fix is a portal or removing the property.
</details>

<details markdown="1">
<summary><strong>Part G: reference solution and explanations</strong></summary>

```css
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; }

.list { list-style: square; }
:where(ul, ol) { list-style: none; padding: 0; margin: 0; }
.list li { display: flex; }
.list li:where([hidden]) { display: none; }
.list li:nth-child(odd of :not([hidden])) { background: #eee; }

.stage { display: flow-root; }
.stage:has([aria-invalid="true"]) { outline: 2px solid rgb(220, 38, 38); }

.lead { font-size: 2em; margin-top: 1lh; margin-bottom: 0; }

.box { box-sizing: border-box; width: 300px; padding: 20px; border: 4px solid #334155; }

.fluid { width: clamp(200px, 50%, 400px); }

.clip { overflow-x: clip; }

.fig { margin: 0; width: 300px; }
.fig img { display: block; max-width: 100%; height: auto; }

.host { position: relative; height: 60px; }
.badge { position: absolute; top: 8px; right: 8px; }

.swatch { color: color-mix(in srgb, red 30%, blue 30%); }
.ld { color-scheme: light dark; color: light-dark(#111, #eee); }
```
(a) The UA stylesheet's `[hidden] { display: none }` is in the **UA origin**; any normal author declaration for `display` beats it, regardless of specificity. `.list li:where([hidden])` has specificity `(0,1,1)` (`:where()` adds nothing), the same as `.list li`, so written **after** it the tie goes to source order: no escalation and no `!important`.
(b) `nth-child(odd)` counts the hidden `<li>` as position 2, so the DOM positions are One 1, Hidden 2, Two 3, Three 4, Four 5, and the stripes would land on One, **Two** and Four (two adjacent stripes, Three plain). `of :not([hidden])` counts only the visible siblings: One (1st), Two (2nd), Three (3rd), Four (4th), so One and Three are striped.
(c) `display: flow-root` creates a BFC, and margins don't collapse through a BFC's edge, so `.lead`'s top margin stays *inside* `.stage`. Alternatives: padding/border (changes the box), `overflow: hidden` (clips and makes a scroll container), flex/grid (changes how children lay out), float/absolute (change the layout role).
(d) `2em` resolves at the **computed** stage against the parent's computed `font-size` (16px → 32px); the line-height is the inherited **number** `1.5`, recomputed on this element (48px); `1lh` is resolved at the computed stage into `48px` using that line-height; so `margin-top: 48px`. Nothing waits for layout.
(e) `overflow-x: hidden` + `overflow-y: visible` computes `overflow-y` to `auto`, so the box would become a scroll container (scrollbars/clipping on y). `clip` is the only value that can sit next to `visible` unchanged: no scroll container, no BFC.
(f) The test changes the stage's width and re-reads `offsetWidth` (250 → 200 → 400): the `50%` term can only be resolved once the containing block's width is known, which happens during layout; `getComputedStyle().width` would report the used px, never the `clamp()` string.
</details>

---

## Score yourself and plan the next steps

| Result | What to do |
|---|---|
| ≥ 85% of Part A/B right without hints, Part G all green | Move on. These concepts return in Lessons 14–16, 22–31 and the capstones. |
| 60–85% | Redo the missed items after 2 days (spaced repetition), re-reading only the relevant lesson sections. |
| < 60% | Re-read the lessons for your weakest themes *actively* (predict before reading each example), then redo Parts B and G in 3 days. |

**Misses by theme → re-read:** selectors/combinators/escaping → [Lesson 05](05_selectors_basic_and_combinators.md) · pseudo-classes/elements, `:nth-*`, form states → [Lesson 06](06_pseudo_classes_and_elements.md) · `:is/:where/:not/:has`, strategy → [Lesson 07](07_modern_selectors_and_strategy.md) · units, viewport units, zoom → [Lesson 08](08_units.md) · intrinsic sizing, `calc/min/max/clamp` → [Lesson 09](09_sizing_keywords_and_math.md) · color, gradients, contrast → [Lesson 10](10_color_and_gradients.md) · box areas, constraint equation, percentages → [Lesson 11](11_box_model.md) · BFC, margin collapsing, inline gaps → [Lesson 12](12_flow_and_formatting_contexts.md) · overflow, replaced elements, containing blocks, sticky → [Lesson 13](13_overflow_replaced_containing_blocks.md).

**Key takeaways of Modules 2–4**

- A selector is a **right-to-left path query**; strategy is to keep specificity low and flat (`:where()` for defaults, `:is()` for grouping, `:has()` for state) and to remember that invalid entries in a normal list drop the whole rule.
- Every size answers "**what should this follow?**": the user's font setting (`rem`), the text (`em/ch/lh`), the parent (`%`), the viewport (`vw/svh/dvh`), the container (`cq*`). Intrinsic keywords and math functions let content and formulas decide.
- The box is four areas; `border-box` makes declared sizes honest; **`auto` solves the horizontal equation for you**; `min-width` beats `max-width`.
- Normal flow has two worlds (block and inline); **formatting contexts** decide what is contained, excluded and collapsed. Inline things live in line boxes (hence the gaps).
- `overflow` is not just clipping: it creates scroll containers and BFCs; **sticky, fixed and absolute depend on which ancestor is the scrollport or containing block**.
- Color is a space plus a gamut: use OKLCH for scales, `color-mix()` for states, `light-dark()` for themes, and always check contrast.

## References

- Selectors Level 4: <https://www.w3.org/TR/selectors-4/>
- CSS Values and Units Level 4 (units, math functions): <https://www.w3.org/TR/css-values-4/>
- CSS Color Level 4 and 5 (`color()`, `color-mix()`, relative colors, `light-dark()`): <https://www.w3.org/TR/css-color-5/>
- CSS Box Model Level 3: <https://www.w3.org/TR/css-box-3/>
- CSS 2.1 Visual formatting model (constraint equation, margin collapsing, BFC): <https://www.w3.org/TR/CSS21/visuren.html>
- CSS Overflow Level 3 / Positioned Layout Level 3: <https://www.w3.org/TR/css-overflow-3/> · <https://www.w3.org/TR/css-position-3/>
- MDN: Box model, Block formatting context, Containing block, Stacking and scroll containers: <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Box_model>
- web.dev Learn CSS: <https://web.dev/learn/css>
- web-platform-dx Baseline feature explorer (support status): <https://web-platform-dx.github.io/web-features-explorer/>
- Chrome for Developers: DevTools CSS reference: <https://developer.chrome.com/docs/devtools/css>

---

*Say `next` for Lesson 14 — Fonts, Web Fonts, Variable Fonts.*
