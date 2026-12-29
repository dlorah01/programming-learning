---
layout: default
title: "Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging"
---
# Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging

> Module 8 — Flexbox in depth · Lesson 3 of 3 in this module (then Module 9: CSS Grid)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 23 — Flexbox II: The Flex Sizing Algorithm](23_flexbox_sizing.md) · Next: Lesson 25 — Grid I: Tracks, Lines, Placement *(say `next`)*

**Prerequisites:** [Lesson 23](23_flexbox_sizing.md) (sizing loop, automatic minimum size), [Lesson 22](22_flexbox_model.md) (axes, free space, alignment, `gap`), [Lesson 19](19_positioning.md) (sticky and its failure modes), [Lesson 13](13_overflow_replaced_containing_blocks.md) (scroll containers).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, in a 1000×800 viewport, using `getBoundingClientRect()`, `scrollTop` and `getComputedStyle()`. Every pattern in this lesson is in one page (section 7) with a **self-checking console script**: the shipped page passes all 12 checks, and I verified that removing the key line of a pattern makes the matching check fail (for example removing `margin-top: auto` fails check 5). Text-dependent pixel values come from my environment's fallback sans-serif font; the lesson reports patterns and relationships, not those digits. Only Chrome was measured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L23)* Expand `flex: 1`. What basis does it use, and what does that do to widths?
2. *(L23)* A flex item holds a long unbreakable word in a narrow row. Name three ways to stop it from forcing the row wider.
3. *(L23)* A scrolling area inside a column layout grows instead of scrolling. What are the two lines that fix it?
4. *(L22)* Which comes first when free space exists: `justify-content`, auto margins, or `flex-grow`?
5. *(L22)* `align-content: center` on a single-line container: effect?
6. *(L19)* Give three reasons a `position: sticky` element does not stick. Which one is specific to flex and grid items?
7. *(L22)* What is the difference between `gap` and margins for spacing flex items?

(Answers: 1. `1 1 0%`: all the width is split by grow factors, subject to automatic minimums · 2. `min-width: 0` on the item; `overflow: hidden/auto` on the item; let the text wrap (`overflow-wrap: anywhere`, L15) · 3. `flex: 1; min-height: 0` on the flexible item (and `overflow: auto` on whatever scrolls) · 4. `flex-grow` first, then auto margins, then `justify-content` (L22/L23) · 5. None (measured) · 6. no inset; an ancestor with `overflow` other than `visible`/`clip`; a parent that is too short; a **stretched** flex/grid item, fixed with `align-self: start` · 7. `gap` only between items and lines, no first/last rules; margins are per item and can be `auto`.)

---

## 1. Learning objectives

After this lesson you can:

1. Build the standard flex patterns from memory and say which line of each one carries the weight: navbar, sticky footer, equal-height cards with pinned footers, media object, input group, wrapping lists, responsive switch, app shell.
2. Diagnose any flex layout bug with a fixed **ladder**: axes → item list → free space → sizes (basis, minimums) → container definiteness → alignment.
3. Fix nested scroll areas by chaining `min-height: 0` through every flex ancestor.
4. Predict when `position: sticky` fails inside a flex row, and the one-line fix.
5. Recognize the wrapped `space-between` last-row problem and the "columns don't line up across rows" limit, and choose grid instead.
6. Use a small console **audit helper** to find overflowing items and the likely cause.
7. Decide *when not to use flex*: two-dimensional alignment, text flow, overlays, and plain vertical stacks.
8. Apply the patterns in Tailwind, React/Next.js and Angular.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| The patterns themselves (navbar, cards, input group…) | **Conventions** built from standard properties. Each one was measured in Chrome 153 on the page in section 7 |
| Flex sizing, automatic minimum size, `gap`, `order`, alignment | **Standard**; see Lessons 22–23 for the classification and Baseline data (Flexbox widely available since 2018-03-30, `gap` since 2023-10-26) |
| Sticky positioning inside flex containers | **Standard** (sticky positioning + flex stretch); measured in Chrome 153 only |
| The "holy albatross" `flex-basis: calc((40rem - 100%) * 999)` switch | **Convention/technique** (not a standard feature): relies on clamping a huge computed value, measured in Chrome 153 only |
| Percentage heights of children of flexed items | **Standard rules with engine history**; measured in Chrome 153 only |
| Audit helper `flexAudit()` | **My tool**, tested on a fixture with 3 defects; heuristics, not a standard |
| Tailwind / React / Next.js / Angular details | **Framework behaviour**: verify in your version |

---

## 2. Context and motivation

Lessons 22–23 gave you the model and the algorithm. In real code, the same dozen layouts appear again and again, and the same dozen bugs break them. Knowing the *recipes* saves time; knowing which line of each recipe carries the weight tells you what to check when it breaks. And knowing when flex is the wrong tool saves even more time: a large share of "flexbox hacks" are two-dimensional problems wearing the wrong tool.

This lesson is a pattern book plus a debugging manual: nine recipes with measured behaviour, a list of pitfalls with their measured symptoms, a diagnosis ladder, an audit helper, and a decision guide for flex vs grid vs normal flow.

---

## 3. Conceptual explanation (mental model)

**1. Five moves build almost everything.**

| Move | Code | Used for |
|---|---|---|
| **Fixed + fluid split** | `flex: none` (or `0 0 X`) next to `flex: 1; min-width: 0` | sidebars, icons + text, input + button |
| **Push** | `margin-inline-start: auto` | navbar actions, "last item to the end" |
| **Pin** | column container + `margin-top: auto` | card footers, sticky footer |
| **Wrap** | `flex-wrap: wrap; gap` (+ bases with `calc()`) | tags, card lists, toolbars on small screens |
| **Chain** | `min-height: 0` on **every** flex ancestor between the fixed-height box and the scroller | app shells, split panes |

**2. The weight-bearing line.** In each pattern one declaration makes it work and another stops the most common failure: `flex: 1` on `main` (sticky footer), `margin-top: auto` (pinned footers), `min-width: 0` (truncation, inputs), `min-height: 0` (scrolling), `align-items: flex-start`/`align-self: start` (sticky sidebars, images).

**3. A diagnosis ladder** (always in this order; the first "no" is your bug):

1. **Axes:** which axis is main (direction, writing mode, `dir`)?
2. **Items:** which children are items (text runs, `display: contents`, absolute)?
3. **Free space:** is there any (container size definite? items already full?)?
4. **Sizes:** basis, grow/shrink, `min-width/height: auto`, `max-*`?
5. **Container definiteness:** auto height column? percent bases?
6. **Alignment:** stretch, `align-self`, margins, `align-content` (multi-line only)?

**4. Flex is for content-driven, one-dimensional layout.** If the design says "these columns line up across rows", "this area is at row 2, column 3", or "the layout is the same whatever the content", that is **grid** (Lessons 25–28).

---

## 4. Technical explanation: the patterns

All numbers in this section come from the page in section 7 and its checks.

### 4.1 Navbar: logo, links, actions

```css
.nav { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; }
.nav .links   { display: flex; gap: 1rem; }
.nav .actions { margin-inline-start: auto; }
```

- **Weight-bearing:** `margin-inline-start: auto` eats the free space, so the actions end at the inline end (measured: the actions' right edge equals the container's inner right edge, 800px container).
- **Wide (800px):** one line, all items share a vertical centre. **Narrow (200px):** the items wrap onto **three lines** with nothing overflowing (check 2). Without `flex-wrap: wrap` the same container overflowed its right edge (the variant failed the check).
- `margin-inline-start: auto` instead of `justify-content: space-between` is better when only one item should be pushed: `space-between` also moves the middle item (L22: it ended 25px off-centre).

### 4.2 Sticky footer and full-height pages

```css
.page { display: flex; flex-direction: column; min-height: 100dvh; }   /* 100dvh: see Lesson 08 */
.page > main { flex: 1; }
```

Measured with `min-height: 300px` standing in for the viewport: a short page's footer bottom equalled the container's bottom (footer pinned at the bottom) and the container stayed 300px; a page with 500px of content grew taller and the footer followed the content. Removing `flex: 1` from `main` fails the check (the footer sits right after the short content).

### 4.3 Equal-height cards with pinned footers

```css
.cards  { display: flex; gap: 16px; }
.card   { flex: 1; display: flex; flex-direction: column; }
.card footer { margin-top: auto; }
```

- The row's default `align-items: stretch` makes all cards the same height (measured: three equal heights with very different text lengths).
- Each card is *itself* a column flex container, so `margin-top: auto` on the footer absorbs the card's free space: all three footers' bottom edges matched. Without `margin-top: auto` the footers sat right under their text, at different heights (check 5 failed).
- Remember L23: `flex: 1` is `1 1 0%`, so long unbreakable content could still make a card wider than its share (add `min-width: 0` if cards hold code or URLs).

### 4.4 Media object (avatar + text, with truncation)

```css
.media  { display: flex; gap: 12px; align-items: flex-start; }
.media img   { flex: none; width: 40px; height: 40px; }
.media .text { flex: 1; min-width: 0; }
.media .title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
```

Measured, 300px container: the text column was **248px** (300 − 40 − 12) and the ellipsis was active (`scrollWidth > clientWidth`). `flex: none` keeps the avatar rigid; `align-items: flex-start` stops it from stretching; `min-width: 0` **on the flex item** (`.text`), not on `.title`, is what makes the ellipsis work (L23). With `min-width: auto` the check failed.

### 4.5 Input group (input + button)

```css
.ig input  { flex: 1; min-width: 0; }
.ig button { flex: none; }
```

In a 200px group an `<input>` has an intrinsic width (about 185px in my run, from its default size), so with the default `min-width: auto` the input held its intrinsic width and the button overflowed the group's right edge by about **27px**. With `min-width: 0` the input shrank to the leftover (158px here) and the button's right edge matched the group's. Form controls have intrinsic sizes: always give them `min-width: 0` as flex items.

### 4.6 Wrapped lists: the `space-between` last-row problem

Five 100px items in a 340px container with `flex-wrap: wrap; justify-content: space-between; gap: 10px`: row one at lefts **0, 120, 240**, row two at **0, 240**: the last row spreads to the ends because each line is justified on its own (L22). Use `gap` + start alignment, or switch to **grid** for column alignment: `display: grid; grid-template-columns: repeat(auto-fill, 100px); justify-content: space-between; gap: 10px` gave **0, 120, 240** and **0, 120**.

### 4.7 Sticky sidebar in a flex row

```css
.layout { display: flex; gap: 16px; align-items: flex-start; }
.layout aside { position: sticky; top: 0; }
```

In a 200px scroller with a 800px-tall content column and a short aside, at `scrollTop: 300` the aside's top was **0** relative to the scroller with `align-items: flex-start`, and **−300** (scrolled away) with the default `stretch`: a stretched item is as tall as its line, so sticky has no room to move (L19). The fix is `align-self: flex-start` (or `start`) on the item, or `align-items: flex-start` on the row.

### 4.8 Responsive switch without media queries ("holy albatross")

```css
.switch { display: flex; flex-wrap: wrap; }
.switch > * { flex-grow: 1; flex-basis: calc((40rem - 100%) * 999); }
```

When the container is **wider than 40rem (640px)** the basis computes to a hugely negative number, which clamps to 0 so items sit side by side and grow; **narrower**, the basis is huge and positive, so each item takes a full line. Measured: a 700px container put both items on one line; a 500px container stacked them. It is a *technique* that depends on that clamping; prefer container queries (Lesson 29–31) where available and keep this for simple two-state switches.

### 4.9 App shell with a scrolling main (nested flex)

```css
.app  { display: flex; flex-direction: column; height: 300px; }
.app > header { flex: none; }
.app > .body  { flex: 1; min-height: 0; display: flex; }
.app > .body > main { flex: 1; overflow: auto; }
```

Measured: main was **260px** tall (300 − 40) and scrolled its 1000px of content. **Every flex ancestor between the fixed-height box and the scroller needs `min-height: 0`**: with `.body { min-height: auto }` (the default) the same markup made `main` **1000px** tall, because `.body`'s automatic minimum height became its content height (the scroller's content), so nothing could shrink.

### 4.10 Percentage heights inside flexed items

A child with `height: 100%` inside a flexed item works when the container's main size is **definite** (Chrome 153): in a 300px column with `flex: 1` the child was **300px**; in a row whose height came from a 120px sibling, a stretched item's child was **120px**. In an **auto-height column** the percentage fell back to auto (the child with `min-height: 10px` measured 10px). Don't rely on percentage heights where the container height is auto.

### 4.11 When flex is not the tool

| Situation | Better tool | Why / measured evidence |
|---|---|---|
| Columns must line up across rows | **Grid** | two rows of `flex: 1 1 auto` items with different text put the 2nd column at different lefts (85 vs 235 in my run); `repeat(3, minmax(0, 1fr))` gave 133 and 133 |
| Rows of a wrapped list must align | **Grid** (`auto-fill`) | last row of wrapped `space-between` (4.6) |
| Stack of blocks with spacing only | **Normal flow** + `gap` on a grid/flex wrapper or margins | flex adds nothing (and margins don't collapse in flex) |
| Text with inline pieces | **Inline flow** | flex splits text runs into anonymous items (L22) |
| Overlap, anchoring, overlays | **Positioning, top layer** (L19–L21) | |
| Equal columns regardless of content | **Grid** with `minmax(0, 1fr)` | flex `1` is subject to automatic minimums (L23) |
| Two-dimensional app layout (header, sidebar, content, footer) | **Grid** (outer), flex for rows inside | Lesson 28 |

---

## 5. Syntax and examples

Short forms of the recipes (the full, tested page is in section 7):

```css
/* Center */           .center { display: flex; justify-content: center; align-items: center; }
/* Push to the end */  .toolbar > .last { margin-inline-start: auto; }
/* Rigid + fluid */    .side { flex: none; width: 16rem; }  .main { flex: 1; min-width: 0; }
/* Pin footer */       .card { display: flex; flex-direction: column; }  .card footer { margin-top: auto; }
/* Wrap with gap */    .tags { display: flex; flex-wrap: wrap; gap: .5rem; }
/* Sticky in a row */  .row { display: flex; align-items: flex-start; }  .row aside { position: sticky; top: 1rem; }
/* Scroll chain */     .shell, .shell > .body { min-height: 0; }  /* every flex ancestor */
```

Framework mapping (verify the exact utilities in your version):

```html
<!-- Tailwind: navbar -->
<nav class="flex flex-wrap items-center gap-x-4 gap-y-2">
  <a class="font-bold">Brand</a>
  <div class="flex gap-4"><a>Docs</a><a>Blog</a></div>
  <div class="ms-auto"><button>Sign in</button></div>
</nav>
<!-- Tailwind: page shell, truncating row, rigid icon, sticky aside -->
<body class="min-h-dvh flex flex-col"> <main class="flex-1">…</main> </body>
<div class="flex gap-3"> <img class="shrink-0" …> <div class="min-w-0 flex-1 truncate">…</div> </div>
<aside class="self-start sticky top-4">…</aside>
```

```ts
// Angular: a component host is a custom element, display: inline by default
@Component({ selector: 'app-row', styles: [`:host { display: flex; gap: .5rem; align-items: center; }`], template: `<ng-content/>` })
```

In React and Next.js these are plain class names or CSS modules (`className`); in the Next.js App Router, put the page shell classes on `<body>` in `app/layout.tsx` and let `main` be `flex-1`.

---

## 6. Step-by-step behavior: tracing a failure

**Case: the avatar-and-title row overflows (media object without `min-width: 0`).**

1. `.text` is a flex item with `flex: 1` → basis `0%`, grow 1, shrink 1 (L23).
2. Its `min-width` is `auto`, and it is not a scroll container, so its automatic minimum is the content's min-content: the unbroken `nowrap` title (L23).
3. Hypothetical size = max(0, min-content) = the title's width, far larger than the free space.
4. The flexible-length loop would shrink it, but the minimum **clamps** it at the title's width (total violation positive → it is frozen at its min).
5. The row overflows. The ellipsis never shows, because the title's box is exactly as wide as its text.
6. Fix: `min-width: 0` on `.text` makes the minimum 0; the loop assigns the leftover (248px in the test), and `.title`'s ellipsis applies.

**Case: sticky aside does not stick (stretched item).**

1. Row container, `align-items: stretch` (default).
2. The aside's cross size is `auto`, so it stretches to the line's height (the 800px content).
3. Sticky moves an element only within its containing block's free room; the aside already fills it (L19).
4. Measured: aside top −300 at `scrollTop: 300`. With `align-items: flex-start` it keeps its own 50px height and sticks at 0.

---

## 7. Visual demonstration

Save as `flex-patterns.html`, open it in Chrome (or any browser), then paste the checks into the console. It should print 12 `PASS` rows.

```html
<!doctype html>
<meta charset="utf-8">
<title>Flexbox patterns</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { font: 14px/1.3 system-ui, sans-serif; margin: 1rem; width: 900px; }
  section { margin: 0 0 1.5rem; }
  h2 { font-size: 13px; margin: 0 0 .25rem; }
  .box { background: #eef; outline: 1px dashed #99c; }

  /* P1 navbar */
  .nav { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; padding: .5rem; }
  .nav .links { display: flex; gap: 1rem; }
  .nav .actions { margin-inline-start: auto; }

  /* P2 sticky footer */
  .page { display: flex; flex-direction: column; min-height: 300px; }
  .page > main { flex: 1; }
  .page > header, .page > footer { background: #cde; padding: .5rem; }

  /* P3 equal-height cards, pinned footers */
  .cards { display: flex; gap: 16px; }
  .card { flex: 1; display: flex; flex-direction: column; background: #fff; border: 1px solid #99c; padding: 8px; }
  .card footer { margin-top: auto; background: #cfc; }

  /* P4 media object with truncation */
  .media { display: flex; gap: 12px; width: 300px; align-items: flex-start; }
  .media img { flex: none; width: 40px; height: 40px; background: #e99; }
  .media .text { flex: 1; min-width: 0; }
  .media .title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

  /* P5 input group */
  .ig { display: flex; gap: 8px; width: 200px; }
  .ig input { flex: 1; min-width: 0; }
  .ig button { flex: none; }

  /* P6 wrapped space-between vs grid */
  .wrapsb { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; width: 340px; }
  .wrapsb > * { width: 100px; height: 20px; background: #99c; }
  .gridsb { display: grid; grid-template-columns: repeat(auto-fill, 100px); justify-content: space-between; gap: 10px; width: 340px; }
  .gridsb > * { height: 20px; background: #99c; }

  /* P7 sticky sidebar */
  .scroller { height: 200px; overflow: auto; width: 400px; }
  .layout { display: flex; gap: 16px; align-items: flex-start; }
  .layout.stretch { align-items: stretch; }
  .layout aside { position: sticky; top: 0; width: 100px; background: #fc9; height: 50px; }
  .layout.stretch aside { height: auto; }
  .layout .content { flex: 1; height: 800px; background: #eef; }

  /* P8 "holy albatross" switch */
  .switch { display: flex; flex-wrap: wrap; }
  .switch > * { flex-grow: 1; flex-basis: calc((40rem - 100%) * 999); background: #9c9; min-height: 20px; }

  /* P9 nested scroll */
  .app { display: flex; flex-direction: column; height: 300px; width: 300px; }
  .app > header { flex: none; height: 40px; background: #cde; }
  .app > .body { flex: 1; min-height: 0; display: flex; }
  .app > .body > main { flex: 1; overflow: auto; }
  .app.broken > .body { min-height: auto; }
</style>

<section><h2>P1 navbar</h2>
  <div class="box" id="nav-wide" style="width:800px"><nav class="nav"><a class="logo">Brand</a><div class="links"><a>Docs</a><a>Blog</a><a>Pricing</a></div><div class="actions"><button>Sign in</button></div></nav></div>
  <div class="box" id="nav-narrow" style="width:200px"><nav class="nav"><a class="logo">Brand</a><div class="links"><a>Docs</a><a>Blog</a><a>Pricing</a></div><div class="actions"><button>Sign in</button></div></nav></div>
</section>

<section><h2>P2 sticky footer</h2>
  <div class="page box" id="page-short" style="width:300px"><header>H</header><main>short</main><footer>F</footer></div>
  <div class="page box" id="page-long" style="width:300px"><header>H</header><main><div style="height:500px"></div></main><footer>F</footer></div>
</section>

<section><h2>P3 cards</h2>
  <div class="cards" id="cards" style="width:600px">
    <div class="card"><h3>One</h3><p>Short.</p><footer>Buy</footer></div>
    <div class="card"><h3>Two</h3><p>A much longer description that wraps over several lines in a narrow card, so this card is taller than the others.</p><footer>Buy</footer></div>
    <div class="card"><h3>Three</h3><p>Medium length text for the third card.</p><footer>Buy</footer></div>
  </div>
</section>

<section><h2>P4 media object</h2>
  <div class="media box" id="media"><img alt=""><div class="text"><div class="title">A very long title that must be truncated with an ellipsis instead of widening the row</div><div>Secondary line</div></div></div>
</section>

<section><h2>P5 input group</h2>
  <div class="ig box" id="ig"><input id="ig-input"><button>Go</button></div>
  <div class="ig box" id="ig-bad" style="margin-top:.5rem"><input id="ig-bad-input" style="min-width:auto"><button>Go</button></div>
</section>

<section><h2>P6 wrapped space-between vs grid</h2>
  <div class="wrapsb box" id="wrapsb"><i></i><i></i><i></i><i></i><i></i></div>
  <div class="gridsb box" id="gridsb" style="margin-top:.5rem"><i></i><i></i><i></i><i></i><i></i></div>
</section>

<section><h2>P7 sticky sidebar</h2>
  <div class="scroller box" id="sc-start"><div class="layout"><aside>aside</aside><div class="content"></div></div></div>
  <div class="scroller box" id="sc-stretch" style="margin-top:.5rem"><div class="layout stretch"><aside>aside</aside><div class="content"></div></div></div>
</section>

<section><h2>P8 holy albatross</h2>
  <div style="width:700px" id="alb-wide"><div class="switch"><div>A</div><div>B</div></div></div>
  <div style="width:500px" id="alb-narrow"><div class="switch"><div>A</div><div>B</div></div></div>
</section>

<section><h2>P9 nested scroll</h2>
  <div class="app box" id="app-ok"><header>h</header><div class="body"><main><div style="height:1000px"></div></main></div></div>
  <div class="app broken box" id="app-bad" style="margin-top:.5rem"><header>h</header><div class="body"><main><div style="height:1000px"></div></main></div></div>
</section>
```

**Console checks (paste after the page has loaded):**

```js
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const r = el => el.getBoundingClientRect(), round = n => Math.round(n * 10) / 10;
  const out = [];
  const check = (n, name, ok, note) => out.push({ n, name, ok: !!ok, note });
  // P1
  { const w = $('#nav-wide'), logo = $('#nav-wide .logo'), act = $('#nav-wide .actions');
    const mids = [...w.querySelectorAll('.nav > *')].map(e => Math.round(r(e).top + r(e).height / 2));
    check(1, 'navbar wide: one line (same vertical centre), actions at the end', Math.max(...mids) - Math.min(...mids) <= 1 && Math.abs(r(act).right - (r(w).right - 8)) < 1, `centres ${mids}, actions.right ${round(r(act).right)} vs ${round(r(w).right - 8)}`);
    const n = $('#nav-narrow'); const t2 = [...n.querySelectorAll('.nav > *')].map(e => Math.round(r(e).top));
    const rights = [...n.querySelectorAll('.nav > *')].map(e => r(e).right);
    check(2, 'navbar narrow: wraps to several lines without overflowing', new Set(t2).size > 1 && Math.max(...rights) <= r(n).right + .5, `tops ${t2}, max right ${round(Math.max(...rights))} vs ${round(r(n).right)}`); }
  // P2
  { const s = $('#page-short'), f = s.querySelector('footer'); const l = $('#page-long'), lf = l.querySelector('footer');
    check(3, 'sticky footer: short page, footer at the bottom', Math.abs(r(f).bottom - r(s).bottom) < 1 && r(s).height === 300, `footer.bottom ${round(r(f).bottom)} page.bottom ${round(r(s).bottom)}`);
    check(4, 'sticky footer: long page grows, footer after content', r(l).height > 500 && Math.abs(r(lf).bottom - r(l).bottom) < 1, `page height ${round(r(l).height)}`); }
  // P3
  { const cards = $$('#cards .card'); const h = cards.map(c => round(r(c).height)); const fb = cards.map(c => round(r(c.querySelector('footer')).bottom));
    check(5, 'cards: equal heights and footers on one baseline', new Set(h).size === 1 && new Set(fb).size === 1, `heights ${h}, footer bottoms ${fb}`); }
  // P4
  { const m = $('#media'), t = $('#media .text'); const expect = 300 - 40 - 12;
    check(6, 'media object: text column is container − avatar − gap, ellipsis active', Math.abs(r(t).width - expect) < 1 && $('#media .title').scrollWidth > $('#media .title').clientWidth, `text width ${round(r(t).width)} (expected ${expect})`); }
  // P5
  { const g = $('#ig'), i = $('#ig-input'), b = g.querySelector('button'); const gb = $('#ig-bad'), ib = $('#ig-bad-input'), bb = gb.querySelector('button');
    check(7, 'input group: input shrinks with min-width: 0', r(b).right <= r(g).right + .5 && r(i).width < r($('#ig-bad-input')).width - 10, `input ${round(r(i).width)}, button.right ${round(r(b).right)} vs ${round(r(g).right)}`);
    check(8, 'input group without min-width: 0 overflows the 200px group', r(bb).right > r(gb).right + .5, `button.right ${round(r(bb).right)} vs ${round(r(gb).right)}, input ${round(r(ib).width)}`); }
  // P6
  { const a = $$('#wrapsb > *').map(e => Math.round(r(e).left - r($('#wrapsb')).left)); const b = $$('#gridsb > *').map(e => Math.round(r(e).left - r($('#gridsb')).left));
    check(9, 'wrapped space-between: last-row items go to the ends; grid keeps the columns', JSON.stringify(a) === JSON.stringify([0, 120, 240, 0, 240]) && JSON.stringify(b) === JSON.stringify([0, 120, 240, 0, 120]), `flex ${a} grid ${b}`); }
  // P7
  { const test = id => { const s = $(id); s.scrollTop = 300; const top = r(s.querySelector('aside')).top - r(s).top; s.scrollTop = 0; return round(top); };
    const a = test('#sc-start'), b = test('#sc-stretch');
    check(10, 'sticky aside sticks with align-items: flex-start, not when stretched', Math.abs(a) < 1 && b < -100, `start ${a}, stretch ${b}`); }
  // P8
  { const wide = [...$('#alb-wide .switch').children].map(e => Math.round(r(e).top)); const nar = [...$('#alb-narrow .switch').children].map(e => Math.round(r(e).top));
    check(11, 'albatross: side by side when wide, stacked when narrow', wide[0] === wide[1] && nar[0] !== nar[1], `wide tops ${wide}, narrow tops ${nar}`); }
  // P9
  { const ok = $('#app-ok main'), bad = $('#app-bad main'); const okH = round(r(ok).height), badH = round(r(bad).height);
    check(12, 'nested scroll: main is 260 with min-height: 0 on the body, grows without', okH === 260 && badH > 900, `ok ${okH}, broken ${badH}`); }
  console.table(out.map(({ n, name, ok, note }) => ({ n, name, result: ok ? 'PASS' : 'FAIL', note })));
  return out;
})();
```

**Try these (predict first):**

1. Delete `margin-top: auto` from `.card footer`: which check fails and what happens to the footers?
2. Change `.page > main { flex: 1 }` to `flex: none`.
3. Remove `min-width: 0` from `.media .text`, then from `.ig input`.
4. Set `.layout { align-items: stretch }` and `aside { height: auto }`.
5. Remove `min-height: 0` from `.app > .body`.
6. Resize the viewport: nothing should change, because each pattern has its own fixed-width wrapper. Now remove the wrapper widths and see which patterns react.

---

## 8. Real-world applications

- **Application chrome:** top bar with a pushed user menu; app shell with scrolling main; split panes (a chain of `min-height: 0`).
- **Marketing pages:** feature cards with pinned CTAs, logo walls (wrapping flex with `gap`), pricing tables built with stretch + `margin-top: auto`.
- **Forms:** label/control/hint rows, input groups with a rigid button or icon, inline validation messages that truncate.
- **Lists:** media objects (avatar, text, actions), notification rows with truncation, breadcrumbs, tag/chip lists.
- **Components:** buttons with icon + label (`inline-flex`), alerts, toasts, tabs bars (`flex` + `overflow-x: auto`), pagination.
- **Responsive switches:** the albatross for "row until this container width, then column".

---

## 9. Alternatives and trade-offs

| Need | Flex recipe | Alternative | Trade-off |
|---|---|---|---|
| Sticky footer | column + `main { flex: 1 }` | Grid `grid-template-rows: auto 1fr auto; min-height: 100dvh` | Grid is more explicit and avoids the `min-height: 0` chain; flex needs fewer lines |
| Cards with pinned footers | column cards + `margin-top: auto` | Grid with `grid-template-rows: subgrid` (Lesson 27) so headings/bodies/footers align *across* cards | Subgrid aligns rows across cards; flex only aligns the bottoms |
| Wrapping list | `flex-wrap` + `gap` | Grid `repeat(auto-fill, minmax(X, 1fr))` | Grid keeps columns aligned and avoids the last-row stretch/spread |
| Responsive switch | albatross `calc()` basis | Container queries (Lessons 29–31), grid `auto-fit` | Albatross is a hack on clamping; container queries are explicit |
| Truncating rows | `min-width: 0` + ellipsis | Grid `grid-template-columns: auto minmax(0, 1fr) auto` | Same minimum trap exists in grid (`minmax(0, …)`) |
| Sidebar layout | `flex: none` + `flex: 1; min-width: 0` | Grid `16rem minmax(0, 1fr)` | Equivalent; grid expresses the template in one line |

---

## 10. Common mistakes and misconceptions

1. **Fixing overflow with `overflow-x: hidden` on the container** instead of the item. It hides the symptom (and breaks sticky, L19). Find the item that won't shrink.
2. **Missing `min-width: 0`/`min-height: 0` in a chain.** One missing link breaks the whole scroll area (measured: main 1000px instead of 260px).
3. **Stretched sticky items** (measured: −300 instead of 0). Use `align-self: flex-start`.
4. **Form controls as flex items without `min-width: 0`** (measured: the button overflowed by about 27px).
5. **`justify-content: space-between` on a wrapped list** (measured: last row at 0 and 240).
6. **Using `flex: 1` and expecting equal widths** with unbreakable content (L23).
7. **Percentage heights in auto-height columns** (measured: fell back to auto).
8. **`order` for layout changes** that are really content-order decisions (L22).
9. **Nested flex everywhere.** Each wrapper adds a formatting context and another place for `min-*` traps; prefer a flat structure plus `gap`. (Performance of deep flex nesting was not measured here.)
10. **Reaching for flex when grid is the answer**: columns that must line up (measured: second column at 85 vs 235 in flex, 133 vs 133 in grid).
11. **Hard-coding `100vh` for full-height shells** on mobile browsers (L08): use `dvh`, and test.
12. **Treating the albatross as magic.** It works by clamping the huge basis to 0 or to a full line; with other `flex-grow`, `min-width` or `max-width` values it can behave differently (the original technique adds `min-width`/`max-width`).
13. **Assuming `flex` on a component's host works.** Custom elements and Angular hosts are `display: inline` by default; set `:host { display: flex }` (or `block`).

---

## 11. Debugging techniques

1. **Walk the ladder** (section 3): axes → items → free space → sizes → container definiteness → alignment. Write the answer to each in one line before editing CSS.
2. **Run `flexAudit()`** (below): it lists every flex item that extends past its container's content edge and guesses the reason (`flex-shrink: 0`, automatic minimum size, nowrap).
3. **Run `flexReport($0)`** (L22) on the suspect container to see directions, gaps, bases and used sizes.
4. **DevTools:** the flex badge overlay highlights free space; the Computed pane shows `min-width: auto` (used value 0 for scroll containers is *not* shown, L23).
5. **Temporarily add `min-width: 0` / `min-height: 0`** to each flex ancestor, one at a time, from the scroller upward.
6. **Temporarily outline everything:** `* { outline: 1px solid rgb(255 0 0 / .4) }` shows which box is overflowing.
7. **Check engines** for anything beyond the basics (sticky in flex, images in flex, percentage heights): this lesson measured Chrome only.

```js
function flexAudit(root = document) {
  const px = v => parseFloat(v) || 0, found = [];
  root.querySelectorAll('*').forEach(c => {
    const cs = getComputedStyle(c);
    if (!/flex$/.test(cs.display)) return;
    const isRow = !cs.flexDirection.startsWith('column'), cr = c.getBoundingClientRect();
    const end = isRow ? cr.right - px(cs.borderRightWidth) - px(cs.paddingRight)
                      : cr.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom);
    [...c.children].forEach(el => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.position === 'absolute' || s.position === 'fixed') return;
      const r = el.getBoundingClientRect(), over = (isRow ? r.right : r.bottom) - end;
      if (over <= 0.5) return;
      const minProp = isRow ? s.minWidth : s.minHeight, ov = isRow ? s.overflowX : s.overflowY;
      let hint = 'check size and flex-basis';
      if (s.flexShrink === '0') hint = 'flex-shrink is 0: it cannot shrink';
      else if (minProp === 'auto' && (ov === 'visible' || ov === 'clip')) hint = 'automatic minimum size (min-' + (isRow ? 'width' : 'height') + ': auto) is holding it open: try min-' + (isRow ? 'width' : 'height') + ': 0 or overflow: auto/hidden on the item';
      else if (cs.flexWrap === 'nowrap' && isRow) hint = 'nowrap container: consider flex-wrap: wrap';
      found.push({ container: c.id || c.className || c.tagName.toLowerCase(), item: el.id || el.className || el.tagName.toLowerCase(), axis: isRow ? 'row' : 'column', overflowPx: Math.round(over), basis: s.flexBasis, shrink: s.flexShrink, min: minProp, overflow: ov, hint });
    });
  });
  console.table(found);
  return found;
}
```

Limits of the helper: it only looks at direct children, one axis, and non-wrapped overflow; a 1px overflow from gaps can show up as noise.

---

## 12. Best practices

- Start from the recipe, then check the **weight-bearing line** (`flex: 1`, `margin-top: auto`, `min-width: 0`, `min-height: 0`, `align-self`).
- **One `min-width: 0` per truncating item**, put on the flex item; **one `min-height: 0` per flex ancestor** in a scroll chain.
- Prefer `gap` and auto margins over spacer elements and per-item margins.
- Keep the DOM order meaningful; use `order` sparingly (L22).
- Use grid when columns must align (cards with subgrid, galleries, dashboards).
- Keep the component's outer size in the *parent* (`flex: none`, `flex: 0 0 X`) and its internals in the component.
- Put `display: flex` on the **host** of components in Angular/Web Components.
- Test: long text, RTL, large root font size, narrow container, zoom, and an empty state.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Navbar.** Your navbar (logo, links, actions with `margin-inline-start: auto`) overflows at 200px. What single property fixes it, what does the layout look like afterwards, and why is `margin-inline-start: auto` better than `justify-content: space-between` here?

**E2 — Sticky footer.** `.page { display: flex; flex-direction: column; min-height: 300px }` with a header, `main` and a footer. Where is the footer with 20px of content in `main` if `main` has `flex: 1`? With `flex: none`? With 500px of content?

**E3 — Cards.** Three cards in a row with very different text lengths. Which two declarations make the card heights equal and the footers line up? What happens to the footers if you remove only `margin-top: auto`?

**E4 — Input group.** In a 200px `display: flex; gap: 8px` group, `<input style="flex: 1">` + `<button style="flex: none">`. Does the button fit? Fix it and explain, including what an `<input>`'s `min-width: auto` is based on.

**E5 — Wrapped list.** Five 100px items, `flex-wrap: wrap; justify-content: space-between; gap: 10px` in 340px. Give the lefts. Give a grid replacement and its lefts.

**E6 — Sticky.** A scroller (200px) contains `.layout { display: flex }` with a 50px sticky aside (`top: 0`) and an 800px content column. At `scrollTop: 300`, where is the aside relative to the scroller for `align-items: stretch` and for `flex-start`?

**E7 — Switch.** With `flex-grow: 1; flex-basis: calc((40rem - 100%) * 999)` on two items, predict the layout in containers 700px and 500px wide, and say what the threshold is.

**E8 — Scroll chain.** `.app { display: flex; flex-direction: column; height: 300px }` > `header { flex: none; height: 40px }` > `.body { flex: 1; display: flex }` > `main { flex: 1; overflow: auto }` with 1000px content. How tall is `main`? Fix it and give the new height.

**E9 — Audit.** Run `flexAudit()` mentally on this page and list the defects with their fixes:

```html
<div id="r1" style="display:flex;width:200px;gap:8px"><div class="label">Supercalifragilisticexpialidocious</div><button>Go</button></div>
<div id="r2" style="display:flex;width:200px"><div class="a" style="flex:none;width:150px">a</div><div class="b" style="flex:none;width:150px">b</div></div>
<div id="r3" style="display:flex;flex-direction:column;height:100px"><div class="tall"><div style="height:300px"></div></div></div>
```

**E10 — Choose.** For each, pick flex, grid, normal flow or positioning and justify in one line: (a) a three-column pricing table whose rows must align across plans; (b) a toolbar with a pushed "Help" button; (c) a blog article with a floated image; (d) a dashboard with header, sidebar and content; (e) a tag list; (f) a tooltip; (g) a photo gallery with equal tracks; (h) icon + label in a button.

<details markdown="1">
<summary>Self-check answers (open only after attempting)</summary>

- **E1:** `flex-wrap: wrap` (with `gap`). At 200px the items wrapped onto three lines with nothing overflowing; without it the items overflowed the right edge (measured). `margin-inline-start: auto` moves only the actions; `space-between` also moves the middle item (L22 measured it 25px off-centre).
- **E2:** With `flex: 1`: the footer is at the **bottom** of the 300px container (footer bottom = container bottom). With `flex: none`: the footer sits directly under the short content, leaving empty space below it. With 500px of content: the page grows past 300px and the footer follows the content (measured).
- **E3:** `.card { display: flex; flex-direction: column }` (cards are also stretched by the row's default `align-items: stretch`) and `.card footer { margin-top: auto }`. Without the margin the footers sit right under each card's text at different heights (check 5 fails).
- **E4:** No: the input's default minimum is its intrinsic width (about 185px in my run), so the button overflowed by about 27px. Fix: `min-width: 0` on the input. Then the input shrank to the leftover (158px here) and the button's right edge matched the group's.
- **E5:** Flex: **0, 120, 240 / 0, 240** (each line justified separately). Grid: `grid-template-columns: repeat(auto-fill, 100px); justify-content: space-between; gap: 10px` → **0, 120, 240 / 0, 120**.
- **E6:** `stretch`: aside top **−300** (scrolled away; it is as tall as its line, so it can't stick). `flex-start`: **0** (sticks). Measured.
- **E7:** 700px: **side by side** (both on the same line, growing); 500px: **stacked**, each on its own line. Threshold: the container's width equals 40rem (640px at a 16px root): the basis is `(640 − width) × 999` px. Measured at 700 and 500 only.
- **E8:** `main` is **1000px** (the `.body` item has `min-height: auto` = its content, so nothing shrinks; the app overflows). Fix: `min-height: 0` on `.body` → `main` is **260px** and scrolls (measured).
- **E9:** (1) `#r1`: the `.label` (and the button) overflow: automatic minimum size (`min-width: auto`) holds the long word open → `min-width: 0` on `.label` (plus `overflow: hidden; text-overflow: ellipsis` if you want truncation). (2) `#r2`: `.b` overflows because `flex: none` forbids shrinking (150 + 150 > 200) → allow shrinking (`flex: 0 1 150px`), wrap, or enlarge the container. (3) `#r3`: `.tall` overflows the 100px column because `min-height: auto` equals its 300px content → `min-height: 0` plus `overflow: auto` on `.tall`. The helper reported exactly these hints in my fixture (`r1` also reported the button, which was pushed out by the label).
- **E10:** (a) **grid** (or subgrid): rows must align across columns; (b) **flex**: `margin-inline-start: auto`; (c) **normal flow** with `float` (text wraps around it); (d) **grid** for the page shell, flex inside regions; (e) **flex** wrap + gap (or grid `auto-fill`); (f) **positioning / top layer + anchors** (L19–L21); (g) **grid** with `repeat(auto-fill, minmax(…, 1fr))`; (h) **inline-flex** with `align-items: center; gap`.

</details>

---

## 14. Active recall (without looking)

1. Name the five moves (fixed+fluid, push, pin, wrap, chain) and the declaration that carries each.
2. Why do equal-height cards need the card itself to be a column flex container?
3. Why must `min-height: 0` be on every flex ancestor in the scroll chain?
4. Why does a stretched flex item fail to stay sticky, and what are two fixes?
5. What is wrong with `justify-content: space-between` on a wrapped list, and what replaces it?
6. Why do `<input>` elements overflow flex rows, and what is the fix?
7. How does the albatross switch work, and what is its threshold?
8. When does `height: 100%` on a child of a flexed item work?
9. List the diagnosis ladder in order.
10. Give three situations where grid is better than flex.
11. Why does Angular need `:host { display: flex }`?
12. What does `flexAudit()` check, and what does it not?

---

## 15. Interview preparation

**Q1. How do you build a sticky footer with flexbox?** Page container `display: flex; flex-direction: column; min-height: 100dvh`; `main { flex: 1 }` pushes the footer down and the page grows with content (measured).

**Q2. How do you push the last item in a navbar to the end?** `margin-inline-start: auto` on it; auto margins absorb free space before `justify-content`.

**Q3. Why does my text ellipsis not work in a flex row?** The flex item has `min-width: auto`; put `min-width: 0` on the **item** (not only the text element).

**Q4. How do you make a main area scroll inside a flex column layout?** Give the container a definite height, `flex: 1; min-height: 0; overflow: auto` on the scroller, and `min-height: 0` on every flex ancestor between them.

**Q5. Why doesn't `position: sticky` work in my two-column flex layout?** The aside is stretched to the row's height; use `align-self: flex-start` (L19).

**Q6. Flexbox or grid?** Flex for one-dimensional, content-driven layout (toolbars, rows, wrapping lists); grid when rows and columns must align or the layout is template-driven (Lessons 25–28).

**Q7. How do you make equal-height cards with the buttons at the bottom?** Stretch (default) in the row; each card is a column flex container with `margin-top: auto` on the button area.

**Q8. How would you debug a flex item that overflows?** Use the ladder; check `flex-shrink`, `min-width: auto`, `flex-basis`; temporarily set `min-width: 0`; use the audit helper.

**Q9. What is the albatross?** `flex-basis: calc((threshold - 100%) * 999)` with `flex-wrap: wrap; flex-grow: 1`: items go side by side above the container-width threshold and stack below it, without media queries.

---

## 16. Key takeaways

- Five moves cover most layouts: fixed + fluid, push (auto margin), pin (`margin-top: auto` in a column), wrap (+ `gap`), chain (`min-height: 0` on every flex ancestor).
- The weight-bearing lines: `flex: 1` (shell), `margin-top: auto` (pinned footers), `min-width: 0` (truncation, inputs, wide content), `min-height: 0` (scrolling), `align-self: flex-start` (sticky, images).
- Measured: media text 248px = 300 − 40 − 12; input button overflow without `min-width: 0`; wrapped `space-between` → 0, 240 on the last row; sticky aside −300 stretched vs 0; scroll chain 260px vs 1000px; albatross side-by-side at 700px, stacked at 500px.
- Percentage heights work inside flexed items only when the container size is definite.
- Diagnose in order: axes → items → free space → sizes → container definiteness → alignment.
- If columns must line up across rows, use grid.

---

## 17. References

- W3C: CSS Flexible Box Layout Module Level 1: <https://www.w3.org/TR/css-flexbox-1/>
- MDN: Basic concepts of flexbox: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Basic_concepts_of_flexbox>
- MDN: Typical use cases of flexbox: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Typical_use_cases_of_flexbox>
- Heydon Pickering: The Flexbox Holy Albatross Reincarnated: <https://heydonworks.com/article/the-flexbox-holy-albatross-reincarnated/>
- Jonathan Snook: Understanding the Albatross: <https://snook.ca/archives/html_and_css/understanding-the-flexbox-albatross>
- Lesson 19 (sticky failure modes) and Lessons 22–23 (model and algorithm), linked above
- Web platform features explorer: Flexbox: <https://web-platform-dx.github.io/web-features-explorer/features/flexbox>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 25 — Grid I: Tracks, Lines, Placement (the first lesson of Module 9).*
