---
layout: default
title: "Review R04 — Layout Systems (Lessons 22–28)"
---
# Review R04 — Layout Systems (Lessons 22–28)

> Modules 8–9 — Flexbox and CSS Grid · Review session
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Covers: [22](22_flexbox_model.md) · [23](23_flexbox_sizing.md) · [24](24_flexbox_patterns.md) · [25](25_grid_fundamentals.md) · [26](26_grid_sizing_autoplacement.md) · [27](27_grid_areas_alignment_subgrid.md) · [28](28_flex_vs_grid_layouts.md)

**How to use this review (it only works if you do it *without* the lessons open):**

1. Set a timer. Parts A–B are closed-book: write answers on paper or in a scratch file. **Do not scroll to the answers.**
2. Parts C–G need a browser + DevTools. Predict first, then run.
3. Only then open the answers. For every miss, write *why you were wrong* (error-based learning) and keep that list; it is the raw material for the "Lessons learned from exercises" section of your notes.
4. Total time: about 3.5 hours. **Split it across three sittings** (A+B, then C+D, then E+F+G). The second and third sittings double as delayed retrieval tests of the earlier ones.

Nothing in this document is marked as "done" until you tell me you completed it.

**How this review was checked.** Every answer to Part B was produced by running the snippet in Chrome for Testing 153.0.8010.12 (Linux, DPR 1, Playwright) on 2026-11-25, in a 1000×700 viewport. The Part C page was run three ways: the broken page fails all 8 checks; fixing exactly one defect makes exactly that one check pass; the fully fixed page passes all 8. Two defects have a second valid fix, which I also ran (see the answers). The Part G starter fails all 8 checks and my reference solution passes all 8; I also removed single rules from the reference to see which checks react (listed in the answers). Numbers that depend on your fonts are not used as answers. Only Chrome was tested.

---

## 0. What this review is testing

| Skill | Lessons | Parts |
|---|---|---|
| Flex model: axes, blockification, free space, alignment, `gap`, `order` | 22 | A, B, D, F |
| Flex sizing: `flex` shorthand, basis, grow/shrink weights, automatic minimum | 23 | A, B, C, D |
| Flex patterns: push/pin/wrap/chain, equal-height cards, scroll chain | 24 | A, B, C, D, G |
| Grid fundamentals: lines, tracks, implicit grid, `fr`, spans, sparse/dense | 25 | A, B, C |
| Grid sizing: `minmax`, floors, `auto-fit`/`auto-fill`, content distribution | 26 | A, B, C, G |
| Areas, alignment, `place-*`, nested grids, subgrid | 27 | A, B, C, D, G |
| Choosing flex vs grid; app shells and dashboards | 28 | A, C, E, F, G |
| **Spiral back to Lessons 02–21** (cascade, specificity, box model, overflow, positioning, stacking) | 02–21 | A (last block), D, F |

---

## Part A — Closed-book retrieval (≈ 45 min)

Answer each in your own words in one to three sentences (code where asked). Do not look anything up.

### A1 — Flex model (Lesson 22)

1. What are the main and cross axes, and what changes them?
2. What does a flex container do to its children's `display`, and what happens to loose text between elements?
3. Free space exists on the main axis. In what order do `flex-grow`, auto margins and `justify-content` act?
4. Under what conditions does `align-items: stretch` actually stretch an item?
5. What does `align-content` do on a single-line flex container?
6. How does `gap` differ from margins for spacing flex items?
7. Does `order` change Tab order? What can change it, and where did I measure that?

### A2 — Flex sizing (Lesson 23)

{:start="8"}
8. Expand `flex: 1`, `flex: auto`, `flex: none`, `flex: initial`.
9. How is shrinking weighted between items? Give the formula in words.
10. What is the automatic minimum size of a flex item, and which values of `overflow` turn it into 0?

### A3 — Flex patterns (Lesson 24)

{:start="11"}
11. Name the five moves that build most flex layouts.
12. A scrolling child of a column flex container grows instead of scrolling. What are the two lines that fix it, and where must `min-height: 0` go in a deeper chain?
13. When does `height: 100%` on a child of a flexed item work?

### A4 — Grid fundamentals (Lesson 25)

{:start="14"}
14. A grid has 3 columns. How many column lines are there, and which tracks does `grid-column: 2 / 4` cover?
15. Define the explicit and implicit grid; which properties size each?
16. Write the `fr` formula, including gaps. Compute `100px 1fr 2fr` in 400px.
17. What does `grid-column: 1 / -1` span when the grid also has implicit columns?
18. Sparse vs `dense` auto-placement: what is the difference, and what is the accessibility cost?
19. What do percentage widths on a grid item resolve against? What is the containing block of an absolutely positioned grid child?

### A5 — Grid sizing (Lesson 26)

{:start="20"}
20. Write `1fr` in `minmax()` form. What is "blowout" and what is the fix?
21. `auto-fill` vs `auto-fit`: what happens to empty tracks?
22. Write the responsive card grid declaration and explain each part.
23. How do `auto` tracks share leftover space, and what stops them stretching?
24. What does `grid-template-columns: .25fr .25fr` do in a 400px container?

### A6 — Areas, alignment, subgrid (Lesson 27)

{:start="25"}
25. What makes a `grid-template-areas` declaration invalid, and what happens when `grid-area` names an area that does not exist?
26. What is the argument order of `place-items`, `place-self` and `place-content`? Which beats which: auto margins or `justify-self`?
27. Why does a nested grid not align with its parent, and what fixes it? What happens to gaps?
28. What is the Baseline status of subgrid, and where did you read it?

### A7 — Flex vs grid (Lesson 28)

{:start="29"}
29. Give the one question that decides between flex and grid.
30. How do you build an app shell where only `main` scrolls?
31. Five items wrap in a 700px container with `flex: 1 1 200px`. What are the widths on the second line, and what does grid `auto-fit` do instead?

### A8 — Spiral back (Lessons 02–21)

{:start="32"}
32. Name four things that create a stacking context.
33. What is the containing block of an absolutely positioned element?
34. Compare the specificity of `#a .b` and `.c.d.e`.
35. When do a parent's and its first child's vertical margins collapse?
36. Why does `height: 100%` often compute to `auto`?
37. What does `box-sizing: border-box` change?
38. Name three ways to create a block formatting context.
39. What does `margin-inline-start` map to in a right-to-left page?
40. Why does `position: sticky` fail inside an ancestor with `overflow: hidden`?
41. `em` vs `rem` for `padding` and for `font-size`?

---

## Part B — Predict the result (closed-book, ≈ 45 min)

Write your prediction before reading the answers. All examples are one-line snippets you can run in a blank page; assume a 1000×700 viewport, `box-sizing: border-box`, `margin: 0` on `body`, DPR 1 unless stated. "Container" means the element carrying `display: flex` or `display: grid`.

**B1.** Flex row, width 300px, children `flex: 1`, `flex: 2`, and `flex: none; width: 60px`. Widths?

**B2.** (a) Flex row 450px, three children `flex: 0 1 200px`. Widths? (b) Flex row 300px, children `flex: 0 1 200px`, `flex: 0 1 100px`, `flex: 0 1 100px`. Widths?

**B3.** Flex row 300px, two children `flex: 1`. The first holds a 400px-wide box. (a) Widths? (b) The same with `min-width: 0` on the first child.

**B4.** Flex row 400px, `justify-content: space-evenly`, three 50px items. X positions?

**B5.** Grid 300×300, rows `50px 1fr`; the second item holds 1000px of content. Height of the second item when: (a) the item has `overflow: auto`; (b) no overflow property; (c) no overflow on the item, but it contains a child with `height: 100%; overflow: auto` (1000px content inside); (d) as (c) but rows are `50px minmax(0, 1fr)`?

**B6.** Grid 400px, `repeat(3, 1fr)`, `gap: 20px`. An item has `grid-column: 2 / span 2`. Its x and width?

**B7.** Grid 300px, columns `100px 100px`, rows 20px. Item 1 has `grid-column: 3`; item 2 has `grid-column: 1 / -1`. (a) Computed `grid-template-columns`? (b) Position and size of both items?

**B8.** Grid 400px with 3 items. (a) `repeat(auto-fit, minmax(100px, 1fr))`; (b) `repeat(auto-fill, minmax(100px, 1fr))`. Computed columns and item widths?

**B9.** Grid 300px, `1fr 1fr`, children 50px and 250px wide. (a) Track widths? (b) The same with `minmax(0, 1fr)` twice? (c) Children 50px and 350px, `1fr 1fr`: track widths and the grid's `scrollWidth`?

**B10.** A 50×10 item in a 200×40 cell with `place-self: end center`. Its x and y?

**B11.** `grid-template-areas: "a b" "a a"`. Computed value?

**B12.** Parent `grid-template-columns: 100px 200px 100px; column-gap: 10px` (420px wide). A child spans all three with `grid-template-columns: subgrid; column-gap: 30px` and holds three items. Their x and width?

**B13.** Flex row 300px, `flex-wrap: wrap`, four children `flex: 1 1 100px`, 10px tall. Widths and rows?

**B14.** Flex row 300×100, `align-items: center`. Item 1: 20px tall, `margin-top: auto`. Item 2: 30px tall, `align-self: flex-end`. Their y positions?

---

## Part C — Debug a broken page (≈ 45 min, in the browser)

An admin-console page was assembled by several people and has **eight defects**, one per numbered CSS rule. Save it as `broken.html`, open it in Chrome (1000×700), read the console and fix the page until every check passes. **Keep each fix minimal and explain it in a comment.**

**Rules of the exercise**

- Do not edit the test script; do not use `!important`.
- Fix the CSS, not the HTML structure (the markup is fine).
- Several defects have more than one valid fix; pick the one you can justify.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R04 — Admin console (broken)</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 12px; font: 14px/1.4 system-ui, sans-serif; }
  section { margin: 0 0 14px; }
  h2 { font-size: 12px; margin: 0 0 4px; color: #555; }
  .box > * { background: #cde; outline: 1px solid #357; }

  /* 1. top bar: logo, search, two buttons */
  #nav { display: flex; align-items: center; gap: 8px; width: 360px; padding: 8px; background: #eef; }
  #nav input { flex: 1; }
  #nav button { flex: none; width: 70px; }

  /* 2. five cards that should share columns on every row */
  #cards { display: flex; flex-wrap: wrap; width: 700px; }
  #cards > div { flex: 1 1 200px; height: 24px; }

  /* 3. app shell: header + main; the main content must scroll inside the shell */
  #shell { display: grid; width: 400px; height: 300px; grid-template-columns: 100px minmax(0, 1fr); grid-template-rows: 50px 1fr;
           grid-template-areas: "h h" "n m"; background: #eef; }
  #shell > header { grid-area: h; background: #9bd; }
  #shell > nav    { grid-area: n; background: #bd9; }
  #shell > main   { grid-area: m; }
  #shell .scroller { height: 100%; overflow: auto; background: #fed; }

  /* 4. three equal columns, one holds an unbreakable string */
  #cols { display: grid; width: 400px; grid-template-columns: repeat(3, 1fr); background: #eef; }

  /* 5. sticky sidebar inside a scrolling panel */
  #panel { width: 300px; height: 150px; overflow: auto; background: #eee; }
  #panel .wrap { display: grid; grid-template-columns: 100px 1fr; }
  #panel aside { position: sticky; top: 0; background: #c99; }
  #panel .long { height: 600px; background: #dde; }

  /* 6. named areas */
  #layout { display: grid; width: 400px; grid-template-columns: 100px 1fr; grid-auto-rows: 24px;
            grid-template-areas: "head head" "side main"; background: #eef; }
  #layout > .h { grid-area: header; background: #9bd; }
  #layout > .s { grid-area: side;   background: #bd9; }
  #layout > .m { grid-area: main;   background: #fed; }

  /* 7. two cards: header / body / footer must line up across cards */
  #cardrow { display: grid; width: 400px; grid-template-columns: 1fr 1fr; gap: 0 12px; background: #eef; }
  #cardrow .card { display: grid; grid-template-rows: auto 1fr auto; }
  #cardrow .card > * { background: #cde; outline: 1px solid #357; }

  /* 8. four stat tiles that should fill the row */
  #stats { display: grid; width: 400px; grid-template-columns: repeat(4, .2fr); gap: 0; background: #eef; }
</style>

<section><h2>1</h2>
  <div id="nav"><b>Logo</b><input size="40" placeholder="search"><button>A</button><button>B</button></div></section>

<section><h2>2</h2>
  <div id="cards" class="box"><div></div><div></div><div></div><div></div><div></div></div></section>

<section><h2>3</h2>
  <div id="shell"><header>header</header><nav>nav</nav><main><div class="scroller"><div style="height:900px">long content</div></div></main></div></section>

<section><h2>4</h2>
  <div id="cols" class="box"><div>short</div><div>AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA</div><div>short</div></div></section>

<section><h2>5</h2>
  <div id="panel"><div class="wrap"><aside>aside</aside><div class="long"></div></div></div></section>

<section><h2>6</h2>
  <div id="layout"><div class="h">header</div><div class="s">side</div><div class="m">main</div></div></section>

<section><h2>7</h2>
  <div id="cardrow">
    <div class="card"><div style="height:10px">h</div><div style="height:50px">body</div><div style="height:10px">f</div></div>
    <div class="card"><div style="height:30px">h</div><div style="height:20px">body</div><div style="height:10px">f</div></div>
  </div></section>

<section><h2>8</h2>
  <div id="stats" class="box"><div>1</div><div>2</div><div>3</div><div>4</div></div></section>

<script>
  const $ = s => document.querySelector(s), r = e => e.getBoundingClientRect();
  const checks = [
    ['1 the top bar does not overflow', () => $('#nav').scrollWidth <= $('#nav').clientWidth],
    ['2 card 4 is as wide as card 1 and starts under it', () => { const c = [...$('#cards').children].map(r); return Math.abs(c[3].width - c[0].width) < 0.5 && Math.abs(c[3].left - c[0].left) < 0.5; }],
    ['3 the shell does not overflow and the inner scroller scrolls', () => { const s = $('#shell'), sc = $('#shell .scroller'); return s.scrollHeight <= s.clientHeight && sc.scrollHeight > sc.clientHeight && r(sc).height <= 250.5; }],
    ['4 the three columns are equal and the long cell does not overflow', () => { const w = getComputedStyle($('#cols')).gridTemplateColumns.split(' ').map(parseFloat); const cell = $('#cols').children[1];
        return Math.max(...w) - Math.min(...w) < 1 && cell.scrollWidth <= cell.clientWidth + 1; }],
    ['5 the sidebar stays stuck after scrolling 100px', () => { const p = $('#panel'); p.scrollTop = 100; return Math.abs(r($('#panel aside')).top - r(p).top) < 0.5; }],
    ['6 header spans the full width; side is 100px at x=0', () => { const L = r($('#layout')), h = r($('#layout .h')), s = r($('#layout .s')); return Math.abs(h.width - 400) < 0.5 && Math.abs(s.width - 100) < 0.5 && Math.abs(s.left - L.left) < 0.5; }],
    ['7 card bodies and footers start at the same y in both cards', () => { const c = [...document.querySelectorAll('#cardrow .card')]; const t = i => c.map(k => r(k.children[i]).top); return Math.abs(t(1)[0] - t(1)[1]) < 0.5 && Math.abs(t(2)[0] - t(2)[1]) < 0.5; }],
    ['8 the last tile ends at the container edge', () => Math.abs(r($('#stats').lastElementChild).right - r($('#stats')).right) < 0.5],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let v = false; try { v = f(); } catch (e) {} ok += v; console.log(v ? 'PASS' : 'FAIL', n); });
  console.log(ok + ' / ' + checks.length + ' checks pass');
</script>
```

---

## Part D — Code review (≈ 20 min)

A teammate sent this stylesheet. Write review comments for every problem you can find (there are at least 12), each with a fix and the lesson that explains it.

```css
.layout   { display: grid; grid-template-columns: 1fr 3fr; height: 100vh; }          /* 1 */
.sidebar  { position: sticky; top: 0; }                                              /* 2 */
.main     { overflow-y: scroll; }                                                    /* 3 */
.cards    { display: flex; flex-wrap: wrap; justify-content: space-between; }        /* 4 */
.card     { width: 30%; margin: 1%; }                                                /* 5 */
.gallery  { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; } /* 6 */
.row > *  { margin-right: 16px; }                                                    /* 7 */
.page     { display: grid; grid-template-areas: "head head" "side"; }                /* 8 */
.badge    { place-self: center end; }          /* intended: end of the block axis, centered inline */ /* 9 */
.promo    { order: -1; }                                                             /* 10 */
.tiles    { display: grid; grid-auto-flow: dense; }                                  /* 11 */
.toolbar  { display: flex; }  .toolbar .spacer { flex-grow: 1; }                     /* 12 */
.search   { flex: 1; }        /* an <input size="40"> inside .toolbar */             /* 13 */
.stats    { display: grid; grid-template-columns: repeat(4, .2fr); }                 /* 14 */
.chart    { height: 100%; }   /* inside a grid row declared as 1fr, no container height set */ /* 15 */
```

---

## Part E — Explain it (Feynman, ≈ 25 min)

Explain each to an imaginary colleague who knows JavaScript but not CSS layout. Use a drawing and at most six sentences each, without jargon you have not defined.

1. Why does a `1fr 1fr 1fr` grid sometimes overflow its container, and how do you stop it?
2. How do you decide between flex and grid for a new component?
3. What problem does subgrid solve that a nested grid cannot?

---

## Part F — Interview rapid fire (≈ 20 min, out loud)

One or two sentences each, in 30 seconds.

1. `flex: 1` vs `flex: auto` vs `flex: none`?
2. Why does my flex child not shrink below its content?
3. Difference between `justify-content` and `justify-items` in grid?
4. `auto-fill` or `auto-fit`: which one and why?
5. How does grid decide the size of an `auto` track?
6. What makes a sticky sidebar stop sticking in a grid?
7. How would you make a card grid whose footers line up?
8. How would you center something both ways?
9. What does `grid-column: 1 / -1` do and where does it fail?
10. `gap` vs margins?

---

## Part G — Cumulative build with self-checking tests (≈ 60 min)

Build an **admin shell**: a fixed 800×500 `#app` containing a header, nav, scrolling main, and aside; main holds a responsive widget grid, a wide scrolling table, an empty state and a layered hero. Start from the skeleton, write the CSS where marked, and use the test script to check yourself. Target: all 8 checks pass in Chrome. Then answer the written questions below the code.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>R04 — Admin shell</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.4 system-ui, sans-serif; }
  #app { width: 800px; height: 500px; background: #f4f4f8; }   /* fixed so the checks are deterministic */
  header { background: #9bd; } nav { background: #bd9; } aside { background: #dbb; }
  #widgets > div { background: #cde; height: 60px; }
  #tbl td { white-space: nowrap; padding: 4px 8px; border: 1px solid #99a; }
  #empty { background: #eef; }
  .img { height: 120px; background: #8ab; }
  .cap { background: #fff; }
  /* TODO: your CSS: grid shell, header, scrolling main, widget grid, scrolling table, empty state, layered hero */
</style>

<div id="app">
  <header id="top"><span class="logo">Acme</span><span class="user">Ana</span></header>
  <nav id="nav">nav</nav>
  <main id="main">
    <div id="widgets"><div>1</div><div>2</div><div>3</div><div>4</div><div>5</div></div>
    <div id="tablewrap"><table id="tbl"><tr><td>Column 0 with some long cell text</td><td>Column 1 with some long cell text</td><td>Column 2 with some long cell text</td><td>Column 3 with some long cell text</td><td>Column 4 with some long cell text</td><td>Column 5 with some long cell text</td><td>Column 6 with some long cell text</td><td>Column 7 with some long cell text</td><td>Column 8 with some long cell text</td><td>Column 9 with some long cell text</td><td>Column 10 with some long cell text</td><td>Column 11 with some long cell text</td></tr></table></div>
    <div id="empty"><span id="dot">•</span></div>
    <div id="hero"><div class="img"></div><span class="cap">Caption</span></div>
  </main>
  <aside id="aside">aside</aside>
</div>

<script>
  const $ = s => document.querySelector(s), r = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e);
  const near = (a, b, t = 1) => Math.abs(a - b) <= t;
  const checks = [
    ['1 #app is a grid: columns 160 / 440 / 200 and rows 48 / 452', () => cs($('#app')).display === 'grid' && cs($('#app')).gridTemplateColumns === '160px 440px 200px' && cs($('#app')).gridTemplateRows === '48px 452px'],
    ['2 nav at x=0 (160 wide), aside at x=600 (200 wide), both 452 tall under the header', () => { const n = r($('#nav')), a = r($('#aside')); return near(n.left, 0) && near(n.width, 160) && near(n.top, 48) && near(n.height, 452) && near(a.left, 600) && near(a.width, 200) && near(a.top, 48) && near(a.height, 452); }],
    ['3 header: logo 16px from the left, user 16px from the right, both vertically centred', () => { const h = r($('#top')), l = r($('.logo')), u = r($('.user')); return near(l.left, h.left + 16) && near(u.right, h.right - 16) && near((l.top + l.bottom) / 2, (h.top + h.bottom) / 2) && near((u.top + u.bottom) / 2, (h.top + h.bottom) / 2); }],
    ['4 main scrolls: 452px tall, scrollHeight greater, and #app does not overflow', () => r($('#main')).height > 451 && r($('#main')).height < 453 && $('#main').scrollHeight > $('#main').clientHeight && $('#app').scrollHeight <= 500],
    ['5 widgets: two 196px columns, 16px gaps, the 5th widget is as wide as the 1st', () => { const w = [...$('#widgets').children].map(r); return near(w[0].width, 196) && near(w[1].left - w[0].right, 16) && near(w[2].left, w[0].left) && near(w[4].width, 196); }],
    ['6 the table scrolls inside its wrapper; neither #main nor #app scrolls sideways', () => $('#tablewrap').scrollWidth > $('#tablewrap').clientWidth && $('#main').scrollWidth <= $('#main').clientWidth && $('#app').scrollWidth <= $('#app').clientWidth],
    ['7 #empty is at least 120px tall and the dot is centred on both axes', () => { const e = r($('#empty')), d = r($('#dot')); return e.height >= 119.5 && near((d.left + d.right) / 2, (e.left + e.right) / 2) && near((d.top + d.bottom) / 2, (e.top + e.bottom) / 2); }],
    ['8 hero: 120px tall (image and caption share one cell); caption 8px from the left and bottom', () => { const h = r($('#hero')), c = r($('.cap')); return near(h.height, 120) && near(c.left, h.left + 8) && near(c.bottom, h.bottom - 8); }],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let v = false; try { v = f(); } catch (e) {} ok += v; console.log(v ? 'PASS' : 'FAIL', n); });
  console.log(ok + ' / ' + checks.length + ' checks pass');
</script>
```

**Written questions (answer after the checks pass):**

1. Which element scrolls vertically in your solution, and which rules make sure it is the only one?
2. Which of your tracks would break with long content if you used plain `1fr`, and why does it not in your solution?
3. If the widgets must keep their bottom rows aligned across cards with different heights, which feature do you add?
4. Which single rule, if removed, would make the hero's caption push the image down instead of overlapping it?

---

## Answers (open only after you have attempted every part)

<details markdown="1">
<summary><strong>Part A answers</strong></summary>

**A1.** 1. Main axis follows `flex-direction` (row = inline axis, column = block axis, and `writing-mode`/`direction` decide where the inline axis points); cross is perpendicular. 2. Children are blockified; loose text runs become anonymous flex items. 3. `flex-grow` and `flex-shrink` resolve first and may consume the free space; any positive free space left goes to auto margins before `justify-content`. 4. The item's cross size is `auto` and its cross-axis margins are not `auto`. 5. Nothing (measured in L22). 6. `gap` only appears between items/lines (no outer edge) and does not need first/last rules; margins are per item and can be `auto`. 7. No: Tab order follows the DOM; `reading-flow: flex-visual` can change it in Chrome/Edge 137+ only (L22).

**A2.** 8. `1 1 0%`, `1 1 auto`, `0 0 auto`, `0 1 auto`. 9. Each item's shrink is weighted by `flex-shrink × inner flex base size`. 10. `min-width: auto` resolves to the content-based minimum (min-content, capped by a specified size); scroll containers (`overflow` other than `visible`/`clip`) get 0; `overflow: clip` does not.

**A3.** 11. Fixed + fluid, push (auto margin), pin (column + `margin-top: auto`), wrap (`flex-wrap` + `gap`), chain (`min-height: 0` along the chain). 12. `flex: 1; min-height: 0` on the flexible item (with `overflow: auto` on what scrolls); `min-height: 0` on every flex ancestor between the fixed-height container and the scroller. 13. When the flex container's main size is definite (e.g. 300px column) or the item has been stretched in a definite row; in an auto-height column it falls back to `auto`.

**A4.** 14. Four lines; tracks 2 and 3. 15. Explicit: defined by `grid-template-*`; implicit: tracks created for items outside it, sized by `grid-auto-*` (default `auto`). 16. (container − fixed tracks − gaps) split by fr; 400px → 100 / 100 / 200. 17. Only the explicit grid (200 of 300 in L25). 18. Sparse moves a cursor forward only; dense backfills holes and can reorder visually, so Tab/reading order may differ from what users see. 19. The grid area; if the grid container is positioned, the grid area named by the child's lines.

**A5.** 20. `minmax(auto, 1fr)`. Blowout: the content-based floor exceeds the share, so a track grows and the grid overflows; use `minmax(0, 1fr)` (or `min-width: 0` / `overflow-wrap: anywhere` on the item). 21. `auto-fill` keeps empty tracks; `auto-fit` collapses them to 0 so `fr` tracks grow. 22. `repeat(auto-fit, minmax(min(100%, W), 1fr))`: `minmax(…, 1fr)` = at least W then grow; `auto-fit` = grow when there are few items; `min(100%, W)` = no overflow when the container is narrower than W. 23. Equal shares of the extra space on top of each track's content size; a non-default `justify-content`/`align-content` stops stretching (an empty `auto` track collapses to 0). 24. fr sum is 0.5, so only half the leftover is used: 100 / 100.

**A6.** 25. Rows of unequal length or a name that is not one filled rectangle make the whole declaration invalid (computed `none`); an unknown `grid-area` name creates implicit lines and tracks (3 → 5 rows in L27). 26. `<align> <justify>` for `place-items`/`place-self`; `place-content` is `<align-content> <justify-content>`. Auto margins win and stop stretch. 27. Nested grids have their own tracks; `subgrid` on the child (spanning the tracks) adopts the parent's tracks; the child inherits the parent's gap unless it sets its own (90/180/90 measured with a 30px gap). 28. Baseline Widely available since 2026-03-15 (web-features explorer, read in L27).

**A7.** 29. Who has the sizing authority: the items (flex) or the container's tracks (grid), together with whether lines must align across rows and columns. 30. Grid with a definite height, `auto minmax(0, 1fr)` rows, `minmax(0, 1fr)` main column, and `overflow: auto` on the element that scrolls. 31. Flex: two items of 350; grid `auto-fit`: two items of 233.33 aligned under the first row's columns.

**A8.** 32. `position` + `z-index`, `opacity < 1`, `transform`, `filter`, `isolation: isolate` (also `will-change` for stacking-context properties and `contain: layout`/`paint`). 33. The padding box of the nearest ancestor that is positioned (or has `transform`, `filter` and similar); otherwise the initial containing block. 34. `#a .b` = (1,1,0); `.c.d.e` = (0,3,0); the first wins. 35. They are adjoining (no padding, border, clearance, BFC between them) and in normal flow. 36. A percentage height against a parent whose height is auto (indefinite) behaves as `auto`. 37. `width`/`height` include padding and border. 38. `overflow` other than `visible`, `display: flow-root`, floats, absolutely positioned boxes, flex/grid items (also `contain`). 39. The right side. 40. Sticky is relative to the nearest scrolling ancestor; an `overflow: hidden` ancestor is that scroller, so there is no scrolling to stick against (and clipping can hide it).  41. `em` is relative to the element's own font size for `padding`, to the parent's for `font-size`; `rem` always to the root.

</details>

<details markdown="1">
<summary><strong>Part B answers (all run in Chrome 153)</strong></summary>

**B1.** **80 / 160 / 60**: 240px free after the fixed item, split 1:2 (basis 0%). (L23)

**B2.** (a) **150 / 150 / 150** (equal bases shrink equally). (b) **150 / 75 / 75**: shrink is weighted by basis (200 : 100 : 100 of 100px overflow = 50 / 25 / 25). (L23)

**B3.** (a) **400 / 0**: the first item's automatic minimum is 400, leaving nothing for the second. (b) **150 / 150**. (L23)

**B4.** **62.5 / 175 / 287.5**: 250px of free space in four equal gaps of 62.5. (L22)

**B5.** (a) **250**. (b) **1000**. (c) **1000**. (d) **250**. A scroll container's automatic minimum is 0 (a); plain content sets the floor (b); a *child* scroller does not help the grid item (c); `minmax(0, 1fr)` removes the floor (d). (L26, L28)

**B6.** **x = 140, width = 260** (tracks of 120; 120 + 20 + 120 = 260). (L25)

**B7.** (a) `100px 100px 100px` (an implicit third column). (b) Item 1 at (200, 0), 100 × 20; item 2 at (0, 20), 200 × 20: `1 / -1` spans only the explicit tracks, and the cursor was already past row 1. (L25)

**B8.** (a) `133.328px 133.328px 133.328px 0px` and three items 133.33 wide (the fourth track exists but is collapsed). (b) `100px 100px 100px 100px`, items 100 wide. (L26)

**B9.** (a) **50 / 250**. (b) **150 / 150** (the 250px child overflows its track). (c) **50 / 350**, `scrollWidth` **400**. (L26)

**B10.** **(75, 30)**: `end` on the block axis, `center` on the inline axis. (L27)

**B11.** `none`: `a` is not a rectangle, so the declaration is invalid. (L27)

**B12.** Items at x = **0, 120, 330** with widths **90, 180, 90**: the 20px of extra gap comes out of the tracks' inner edges. (L27)

**B13.** Three items of **100** on row 1; the fourth wraps and grows to **300**. (L22, L28)

**B14.** Item 1 at **y = 80** (auto margin pushes it to the bottom, beating `align-items: center`); item 2 at **y = 70** (`flex-end`, 30px tall). (L22)

</details>

<details markdown="1">
<summary><strong>Part C answers</strong></summary>

**Defects and fixes (each makes exactly one check pass; the fully fixed page passes 8/8).**

1. `#nav input { flex: 1; min-width: 0; }`: the input's automatic minimum (its intrinsic width, `size="40"`) was wider than the leftover space (L23).
2. `#cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }` and drop the flex basis: each flex line sized itself, so the second line was ragged (350 vs 233.33) (L24, L26, L28).
3. `grid-template-rows: 50px minmax(0, 1fr);`. Equally valid: `overflow: auto` on `main` (it becomes a scroll container with minimum 0; I ran this variant and it passes). The child scroller alone cannot help while `main` has visible overflow (L26, L28).
4. `grid-template-columns: repeat(3, minmax(0, 1fr))` **and** `overflow-wrap: anywhere` on the cells. `overflow-wrap: anywhere` alone also passes (the min-content contribution shrinks, so plain `1fr` works); `minmax(0, 1fr)` alone does not, because the long cell then overflows its track (L15, L26).
5. `#panel aside { align-self: start; }`: the stretched aside was as tall as the row, so there was nothing to scroll past (L19, L24, L28).
6. `grid-area: head;` (the template names it `head`; `header` created implicit tracks) (L27).
7. `.card { grid-row: span 3; grid-template-rows: subgrid; row-gap: 0; }` so the header, body and footer rows are the parent's rows (L27).
8. `repeat(4, 1fr)`: four `.2fr` tracks sum to 0.8, leaving 20% unused (L26).

</details>

<details markdown="1">
<summary><strong>Part D answers (at least these 15)</strong></summary>

1. `1fr 3fr` content columns can blow out: `minmax(0, 1fr) minmax(0, 3fr)`. `100vh` is wrong on mobile browsers with dynamic toolbars: `100dvh`. Also no `grid-template-rows`: the single implicit row is `auto`, so a tall `.main` grows the row instead of scrolling (the same mechanism as the shell table in L28).
2. A sticky sidebar that stretches never sticks: `align-self: start` (L24, L28).
3. `overflow-y: scroll` always shows a scrollbar gutter; use `auto`, and make sure the grid row is `minmax(0, 1fr)` (L28).
4. Wrapped `space-between` leaves a stretched/ragged last row; use grid `auto-fill`/`auto-fit` (L24, L28).
5. Percent widths plus percent margins on flex items are fragile (30% + 2% × 3 ≠ 100%); use `gap` and fr/minmax (L22, L26).
6. `minmax(300px, 1fr)` overflows containers narrower than 300px: `minmax(min(100%, 300px), 1fr)` (L26).
7. Margins for spacing leave a trailing margin and break in RTL; use `gap` (L22).
8. Uneven area rows (`"head head" "side"`) make the whole declaration invalid (L27).
9. `place-self` is `<align> <justify>`: `center end` centers on the block axis and ends on the inline axis, the opposite of the intent; write `end center` (L27).
10. `order: -1` changes visual order only; Tab and screen-reader order stay in the DOM (L22, L25).
11. `grid-auto-flow: dense` reorders visually; keep it for decorative collections or manage reading order (L25, L26).
12. `.spacer { flex-grow: 1 }` works, but the push idiom `margin-inline-start: auto` on the item needs no extra element (L22, L24).
13. A flex `input` with `size="40"` keeps its intrinsic minimum: add `min-width: 0` (L23).
14. Four `.2fr` tracks sum to 0.8 and leave free space: use `1fr` (L26).
15. `height: 100%` in an `fr` row without a container height resolves to `auto`; give the grid a definite height, or let the item stretch instead of using a percentage (L25, L28).
Spiral extra: `100vh` varies with browser toolbars, hence `dvh`.

</details>

<details markdown="1">
<summary><strong>Part E answers: check your explanations</strong></summary>

1. Must mention: `1fr` is `minmax(auto, 1fr)` (floor = content minimum); a long unbreakable item sets the floor; use `minmax(0, 1fr)` or let the content wrap.
2. Must mention: who has the sizing authority (items vs tracks), whether lines align across rows, one vs two dimensions, layering; combine them (grid outside, flex inside).
3. Must mention: nested grids have independent tracks; subgrid shares the parent's tracks so card headers, bodies and footers align across siblings; the child must span the tracks.

</details>

<details markdown="1">
<summary><strong>Part F answers: rapid-fire pointers</strong></summary>

1. `1 1 0%` / `1 1 auto` / `0 0 auto`. 2. Automatic minimum size; `min-width: 0`. 3. Tracks vs items. 4. `auto-fit` to grow, `auto-fill` to keep the rhythm. 5. Content min/max contributions, then equal share of the leftover. 6. Stretching (or an `overflow` ancestor, or no inset). 7. Subgrid rows. 8. `display: grid; place-items: center`. 9. Spans the explicit grid; fails with implicit columns. 10. `gap` only between items and does not need `:last-child` rules.

</details>

<details markdown="1">
<summary><strong>Part G answers</strong></summary>

**Reference solution** (replace the TODO comment in the starter's `<style>` with this; all 8 checks pass):

```css
#app { display: grid; grid-template-columns: 160px minmax(0, 1fr) 200px; grid-template-rows: 48px minmax(0, 1fr);
       grid-template-areas: "top top top" "nav main aside"; }
#top   { grid-area: top; display: flex; align-items: center; padding: 0 16px; }
.user  { margin-inline-start: auto; }
#nav   { grid-area: nav; }
#main  { grid-area: main; overflow: auto; padding: 16px; }
#aside { grid-area: aside; }
#widgets { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); }
#tablewrap { overflow-x: auto; margin-block: 16px; }
#empty { display: grid; place-items: center; min-height: 120px; }
#hero  { display: grid; }
#hero > * { grid-area: 1 / 1; }
.cap   { place-self: end start; margin: 8px; }
```

**What I removed from the reference, and which checks reacted:** removing `overflow: auto` from `#main` failed check 4; removing the wrapper's `overflow-x: auto` failed check 6; removing `margin-inline-start: auto` failed check 3; removing the `#hero > *` layering rule failed check 8. Replacing `minmax(0, 1fr)` by plain `1fr` in the columns or rows did **not** fail any check, because `#main` is itself a scroll container (minimum 0) and the table has its own scroller; `minmax(0, 1fr)` is the belt-and-braces version (L26, L28).

**Written answers.** 1. `#main` (rule `overflow: auto`), with the grid at a fixed height, row `minmax(0, 1fr)`, and the table wrapped in its own horizontal scroller so nothing else grows. 2. The middle column: a wide table would widen a plain `1fr` track; here it cannot because `#main` and `#tablewrap` are scroll containers, and the column is `minmax(0, 1fr)` anyway. 3. Subgrid rows on the widget cards (each card spanning the parent's rows). 4. `#hero > * { grid-area: 1 / 1; }`.

</details>

---

## Score yourself and plan the next steps

Count correct answers (give half credit for partly right). Be strict: a recognition ("oh yes, I knew that") is not a correct answer.

| Part | Max | Your score |
|---|---|---|
| A (41 items) | 41 | |
| B (14 items) | 14 | |
| C (8 defects) | 8 | |
| D (≥ 12 problems found) | 12 | |
| G (8 checks + 4 written) | 12 | |

- **≥ 85%:** move on; the spaced queue in the notes will re-ask the weak items.
- **65–85%:** redo the missed items after 48 hours (without notes), then continue.
- **< 65%:** re-read the lessons for the themes you missed, then redo Parts A and B before moving on.

**Misses by theme → re-read:** flex model → [Lesson 22](22_flexbox_model.md) · flex sizing → [Lesson 23](23_flexbox_sizing.md) · flex patterns and the scroll chain → [Lesson 24](24_flexbox_patterns.md) · grid lines/tracks/placement → [Lesson 25](25_grid_fundamentals.md) · grid sizing and `auto-fit` → [Lesson 26](26_grid_sizing_autoplacement.md) · areas, alignment, subgrid → [Lesson 27](27_grid_areas_alignment_subgrid.md) · choosing and app shells → [Lesson 28](28_flex_vs_grid_layouts.md).

**Key takeaways of Modules 8–9**

- Flex is content-out and one-dimensional; grid is layout-in and two-dimensional. Decide by who has the sizing authority.
- Floors decide overflow: automatic minimum sizes in flex, `1fr = minmax(auto, 1fr)` in grid. `min-width: 0`, `minmax(0, 1fr)` and scroll containers remove them.
- Placement first, sizing second (grid); resolve free space in a fixed order (flex).
- Items align in areas (`*-items`, `*-self`); tracks distribute in the container (`*-content`).
- Subgrid shares tracks across nested components.
- Diagnose by asking: which axis, which floor, which element scrolls.

---

## References

- Lessons [22](22_flexbox_model.md) · [23](23_flexbox_sizing.md) · [24](24_flexbox_patterns.md) · [25](25_grid_fundamentals.md) · [26](26_grid_sizing_autoplacement.md) · [27](27_grid_areas_alignment_subgrid.md) · [28](28_flex_vs_grid_layouts.md) and their reference lists.
- MDN: [CSS flexible box layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout), [CSS grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout), [Subgrid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid).
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 29 — the first lesson of Module 10 (Responsive design; see the roadmap).*
