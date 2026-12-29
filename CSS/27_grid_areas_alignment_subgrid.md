---
layout: default
title: "Lesson 27 — Grid III: Areas, Alignment, Subgrid"
---
# Lesson 27 — Grid III: Areas, Alignment, Subgrid

> Module 9 — CSS Grid · Lesson 3 of 4 in this module (then Review R04)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 26 — Grid II: Track Sizing and Auto-Placement](26_grid_sizing_autoplacement.md) · Next: Lesson 28 — Flexbox vs Grid and Application Layouts *(say `next`)*

**Prerequisites:** [Lesson 26](26_grid_sizing_autoplacement.md) (floor/ceiling sizing, `auto-fit`, content distribution), [Lesson 25](25_grid_fundamentals.md) (lines, implicit grid, placement, stretch), [Lesson 22](22_flexbox_model.md) (alignment keywords, baselines).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()` and `getComputedStyle()`. The playground in section 7 is one page with a **self-checking console script**: it passes 15/15, and I verified that making the area non-rectangular, removing `align-items: baseline`, removing `margin: auto`, replacing `subgrid` for columns, and replacing `subgrid` for rows each make the matching check fail. Font-dependent numbers (baseline offsets) are reported as relationships, not digits. Only Chrome was measured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L26)* Write `1fr` in `minmax()` form and give the safe replacement for content columns.
2. *(L26)* `auto-fill` vs `auto-fit`: what happens to empty tracks?
3. *(L26)* Which properties move the whole track set, and which move items inside their areas?
4. *(L25)* What does `grid-column: 1 / -1` span when implicit columns exist?
5. *(L22)* `align-items: baseline` in flex: what is aligned, and which item decides the baseline position?
6. *(L25)* Give two reasons an item in a grid does not fill its cell.

(Answers: 1. `minmax(auto, 1fr)`; `minmax(0, 1fr)` · 2. `auto-fill` keeps them, `auto-fit` collapses them to 0 · 3. `justify-content`/`align-content` move tracks; `justify-items`/`align-items` (and `*-self`) align items in areas · 4. only the explicit grid · 5. the first-line text baselines of the items are aligned; the item with the largest distance from its cross-start edge to its baseline sets the line's baseline · 6. it has an explicit width/height (or aspect-ratio/replaced sizing), or `justify-self`/`align-self` is not `stretch`, or auto margins absorb the space.)

---

## 1. Learning objectives

After this lesson you can:

1. Define a layout with `grid-template-areas`, place items with `grid-area: name`, and explain the rules for valid area strings (rectangles, `.` for empty cells).
2. Use the `grid-template` shorthand and know what it resets.
3. Align items in their cells with `justify-/align-items`, `place-items`, `*-self`, auto margins and baselines; explain which one wins.
4. Distinguish **item alignment** (`*-items`, `*-self`) from **track distribution** (`*-content`, `place-content`).
5. Change visual order with `order` and explain the accessibility cost.
6. Explain why a nested grid does not align with its parent, and fix it with `subgrid`.
7. Use subgrid for aligned card internals (header/body/footer rows), predict the gap behaviour, and check support.
8. Debug unknown area names and invalid area strings (`areaReport()`).

---

## 2. Context and motivation

Lessons 25 and 26 gave you tracks and sizing. Real layouts add three needs: **readable structure** (name the regions instead of counting lines), **fine alignment** inside each region, and **nesting**: a card inside a grid cell is itself a layout, and its internal rows rarely line up with the neighbouring cards unless the tracks are shared.

For Angular/React/Next.js engineers: page shells in design systems are usually `grid-template-areas`; "equal-height cards with aligned footers" is the subgrid use-case that used to need fixed heights or JavaScript; and layout components that swap `grid-template-areas` per breakpoint are the common way to reflow without touching the DOM.

Browser status (web-features explorer, fetched today): **subgrid is Baseline Widely available since 2026-03-15.** First releases listed there: Firefox 71, Safari 16, Chrome 117, Edge 117. CSS Grid itself is Baseline Widely available since 2020-04-17 (L25).

---

## 3. Conceptual explanation (mental model)

**Mental model: names, alignment boxes, and shared tracks.**

1. **Named areas are labels on rectangles of cells.** `grid-template-areas` draws a picture of the grid with strings; `grid-area: m` says "put me in rectangle `m`." The browser turns every name into four lines (`m-start`, `m-end` for rows and for columns), so areas and line placement are the same system.
2. **Every item sits in an alignment box (its grid area).** Inside it, `justify-*` aligns along the inline axis and `align-*` along the block axis. Defaults stretch; explicit sizes, auto margins and `*-self` change that.
3. **Content distribution is a different layer.** `justify-content`/`align-content` position the *tracks* inside the container; they only matter when tracks do not fill it.
4. **A grid item can itself be a grid, but its tracks are independent.** `subgrid` makes the child's tracks the *same tracks* as the parent's, so items in different nested containers align.

Everything in this lesson maps onto one of those four ideas.

---

## 4. Technical explanation

### 4.1 `grid-template-areas`

```css
.page {
  display: grid;
  grid-template-columns: 100px 1fr;
  grid-template-rows: 20px 40px 20px;
  grid-template-areas:
    "h h"
    "s m"
    "f f";
}
.page > header { grid-area: h; }
.page > aside  { grid-area: s; }
.page > main   { grid-area: m; }
.page > footer { grid-area: f; }
```

Measured (container 400px wide): `h` = 400 × 20 at (0, 0); `s` = 100 × 40 at (0, 20); `m` = 300 × 40 at (100, 20); `f` = 400 × 20 at (0, 60). The computed `grid-template-areas` returns the strings (`"h h" "s m" "f f"`).

Rules:

- Each string is a row; names are separated by whitespace; **every row must have the same number of cells**.
- `.` (or a run of dots) is an **empty cell**. Measured: `"a ." ". b"` with 100px tracks placed `a` at (0, 0) and `b` at (100, 20).
- **Each name must form a single filled rectangle.** A non-rectangular name (for example `"a b" "a a"`, where `a` is an L-shape) makes the **whole `grid-template-areas` declaration invalid**: measured computed value `none`, and the items fell into implicit tracks (both items ended up at x = 300 in a four-column implicit grid in my test).
- Per spec the area strings also set the minimum size of the explicit grid (at least that many rows and columns); I measured only cases where the strings matched the declared tracks.
- Areas generate lines: `grid-column: m-start / m-end; grid-row: m-start / m-end` placed an item exactly where `grid-area: m` does (measured: (100, 20, 300, 40)).
- **An unknown area name does not error.** `grid-area: zzz` makes the browser create implicit lines named `zzz`; in my test the template grew from 3 to **5 row tracks** and 4 column tracks, and the item landed in a zero-size cell at (400, 80). That is the symptom of a typo in a name.

### 4.2 The `grid-template` shorthand

`grid-template: "h h" 20px "s m" 40px / 100px 1fr;` sets areas, rows (the length after each string) and columns (after the `/`) in one declaration. Measured: columns `100px 300px`, rows `20px 40px`, areas `"h h" "s m"`, and the three placed items at the same positions as the longhand version. It also resets the **template** longhands you do not mention (and the `grid` shorthand additionally resets `grid-auto-*`, L25 5.2); I did not measure what is reset, so in application code prefer the longhands or only use `grid-template` when you write all three parts.

### 4.3 Aligning items in their area

Measured with a 200 × 40 cell and a 50 × 10 item:

| Declaration | Item position (x, y) |
|---|---|
| `place-items: center` (container) | 75, 15 |
| `justify-items: start; align-items: start` | 0, 0 |
| `justify-items: end; align-items: end` | 150, 30 |
| `place-self: end center` (item) | 75, 30 (`end` on the block axis, `center` on the inline axis) |
| `margin: auto` (item) | 75, 15, still 50 × 10 |
| `margin-left: auto` (item) | 150, 0 |

Order of values: `place-items` and `place-self` are **`<align> <justify>`**. Auto margins win over alignment: they absorb free space before `justify-self`/`align-self` apply, and an item with auto margins is not stretched.

An item with its own `width`/`height` does not stretch on that axis. Measured: a 40 × 20 SVG in a 200 × 100 cell stayed 40 × 20 at (0, 0).

### 4.4 Baseline alignment

`align-items: baseline` (or `align-self: baseline`) aligns the first-line text baselines of items in the **same row**. Measured with 12px and 40px text: with `baseline`, both baseline ticks had the same y and the smaller item was pushed down (it started at y = 29 against 0); with `start`, the ticks differed. The exact pixel values depend on the font, so the lesson reports the relationship only. `last baseline` exists in the spec; I did not measure it.

### 4.5 `place-content`: distributing the track set

`place-content: <align-content> <justify-content>`. Unlike flex, it works on both axes in grid. Measured: tracks `100px 100px` × rows `20px 20px` in a 400 × 200 container with `place-content: center` → tracks at x = 100 and 200, y = 80 and 100 (L26 4.8 lists the other values).

### 4.6 `order` and accessibility

`order` is honored by the auto-placement algorithm: items are placed in `order`-modified document order. Measured: DOM order a, b, c with `order: -1` on c in a 3 × 50px grid → c at x = 0, a at 50, b at 100. As in L25 4.9, Tab and reading order stay in DOM order (Chrome-only `reading-flow` can change that); keep visual reordering rare.

### 4.7 Nested grids are independent

A grid item that is itself `display: grid` has its own tracks. Parent `100px 200px 100px` with `column-gap: 10px` (total 420px), child spanning all columns with `repeat(3, 1fr)` and `column-gap: 10px`: child items at x = **0, 143.33, 286.66**, widths 133.33 each. They ignore the parent's tracks.

### 4.8 Subgrid

```css
.parent { display: grid; grid-template-columns: 100px 200px 100px; column-gap: 10px; }
.child  { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; }
```

With `subgrid`, the child's tracks are the parent's tracks it spans. Measured: child items at x = **0, 110, 320** with widths **100, 200, 100**, exactly the parent's columns. Computed `grid-template-columns` on the child returned `subgrid [] [] [] []` in Chrome 153 (a list of empty line-name slots).

Facts to know:

- `subgrid` works per axis: `grid-template-columns: subgrid` only, or `grid-template-rows: subgrid` only, or both. The other axis stays an ordinary grid (my card test: computed columns were `200px`, rows `subgrid`).
- **The subgrid inherits the parent's gaps by default; setting its own `gap` changes the gutter inside it.** Measured: `column-gap: 30px` on the child with the parent gap at 10px gave item widths **90, 180, 90** at x = 0, 120, 330. The tracks keep their start lines, but the extra 20px of gap is taken out of the track edges (10px from each side of an inner gutter).
- The subgrid item must **span** the tracks it wants to share (`grid-column`/`grid-row` span).
- Line names declared on the parent are visible inside (spec); I did not measure naming rules.
- Sizing: the subgrid's items contribute to the parent's track sizes, which is what makes the card trick below work.

**Aligned card rows.** Two cards in a 2-column grid, each spanning three parent rows with `grid-template-rows: subgrid`:

| | Card 1 (header 10, body 50, footer 10) | Card 2 (header 30, body 20, footer 10) |
|---|---|---|
| With subgrid rows | body at y = **30**, footer at y = **80**, card height **90** | body at y = **30**, footer at y = **80**, card height **90** |
| Without (each card is its own `auto 1fr auto` grid) | body at y = **10**, footer at 60, height 70 | body at y = **30**, footer at 60, height 70 |

The parent's rows became `30px 50px 10px`, the tallest item in each row, so the headers, bodies and footers line up across cards. Without subgrid the body tops differ (10 vs 30).

### 4.9 Support and fallback

`CSS.supports('grid-template-columns', 'subgrid')` was true in Chrome 153. For older browsers, wrap in `@supports (grid-template-columns: subgrid) { … }`; without subgrid, the child falls back to its ordinary grid (so the layout still works, only the cross-card alignment is lost). Given the Baseline status above, the fallback is a conservative extra, not a requirement.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Areas, `.`, rectangle rule, `grid-area` and generated lines | Standard | CSS Grid Layout Module Level 1; measured |
| Invalid non-rectangular string → `none` | Standard | measured |
| Unknown area name creates implicit lines/tracks | Standard behaviour | measured (3 → 5 rows) |
| Alignment table, auto margins | Standard | measured |
| Baseline alignment | Standard | measured as a relationship |
| `place-content` works on both axes | Standard | measured |
| Subgrid tracks shared; gap override 90/180/90 | Standard (Grid Level 2) | measured |
| `subgrid [] [] [] []` computed string | Implementation behaviour | Chrome 153 only |
| What `grid-template` resets | **Not measured** | spec only |
| `last baseline`, subgrid line-name rules | **Not measured** | spec only |
| Subgrid Baseline status | Reported by web-features explorer | fetched today |

---

## 5. Syntax and examples

```css
/* 1. Responsive page shell by redefining areas */
.shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "header" "main" "aside" "footer";
}
@media (min-width: 48rem) {
  .shell {
    grid-template-columns: 16rem minmax(0, 1fr);
    grid-template-areas: "header header" "aside main" "footer footer";
  }
}

/* 2. Centering and pinning inside a cell */
.cell        { display: grid; place-items: center; }
.badge       { place-self: start end; }       /* block start, inline end */
.pinned      { margin-top: auto; }            /* auto margins win */

/* 3. Equal card internals with subgrid */
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1rem; }
.card  { display: grid; grid-row: span 3; grid-template-rows: subgrid; row-gap: 0; }

/* 4. Fallback */
@supports not (grid-template-columns: subgrid) {
  .card { grid-template-rows: auto 1fr auto; grid-row: auto; }
}
```

Notes:

- In example 3, the card spans three **implicit or explicit** rows of the parent; with `auto-fit` columns there are as many card rows as needed; each card's three children occupy those three rows. If a card has more than three children, set `span` to match. I measured two cards in one row only; wrapped card rows follow the same rule by the spec but were not measured.
- In example 4, I did not test the `@supports not` fallback; it follows the rule in 4.9.
- `gap` on the card (`row-gap: 0`) prevents the parent row gap from doubling inside the card; set it deliberately.

---

## 6. Step-by-step behavior: tracing the card rows

Parent: `grid-template-columns: 1fr 1fr`; two cards with `grid-row: span 3; grid-template-rows: subgrid; row-gap: 0`.

1. **Placement:** card 1 takes column 1, rows 1–3; card 2 takes column 2, rows 1–3 (implicit rows, because the parent declares none).
2. **Track sizing, row 1:** the parent asks "how tall must row 1 be?" It collects the contribution of the items in that row from **inside the subgrids**: card 1's header is 10, card 2's header is 30, so row 1 = **30**.
3. **Rows 2 and 3:** body contributions 50 and 20 → **50**; footers 10 and 10 → **10**.
4. **Result:** rows `30px 50px 10px` (measured), each card 90px tall, bodies at y = 30, footers at y = 80 in both cards.
5. **Without subgrid:** each card sizes itself (card 1 body at 10, card 2 body at 30), and the parent row height is 70 (the tallest card's content), so headers do not share a line.

---

## 7. Visual demonstration: the playground and the area helper

Save as `grid-areas-playground.html` and open it. It prints PASS/FAIL per check and `15 / 15` at the end.

```html
<!doctype html>
<meta charset="utf-8">
<title>L27 areas, alignment, subgrid playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  .g { display: grid; background: #eef; outline: 2px solid #444; margin: 0 0 6px; }
  .g div, .g i.b { background: #9bd; outline: 1px solid #035; }
  h3 { margin: 14px 0 4px; font-size: 14px; }
  #pass { font-weight: 700; }
</style>

<h3>1 · named areas: header / side + main / footer</h3>
<div class="g" id="areas" style="width:400px; grid-template-areas:'h h' 's m' 'f f'; grid-template-columns:100px 1fr; grid-template-rows:20px 40px 20px">
  <div style="grid-area:h"></div><div style="grid-area:s"></div><div style="grid-area:m"></div><div style="grid-area:f"></div>
</div>
<h3>2 · a non-rectangular area is invalid (the whole declaration is dropped); an unknown area name creates implicit tracks</h3>
<div class="g" id="bad" style="width:400px; grid-template-areas:'a b' 'a a'; grid-template-columns:100px 100px; grid-auto-rows:20px"><div style="grid-area:a"></div><div style="grid-area:b"></div></div>
<div class="g" id="unk" style="width:400px; grid-template-areas:'h h' 's m' 'f f'; grid-template-columns:100px 1fr; grid-template-rows:20px 40px 20px"><div style="grid-area:zzz"></div><div></div></div>

<h3>3 · alignment in a 200 × 40 cell: <code>place-items:center</code>, <code>margin:auto</code>, <code>place-self:end center</code></h3>
<div class="g" id="ctr" style="width:200px; grid-template-columns:200px; grid-auto-rows:40px; place-items:center"><div style="width:50px;height:10px"></div></div>
<div class="g" id="mar" style="width:200px; grid-template-columns:200px; grid-auto-rows:40px"><div style="width:50px;height:10px;margin:auto"></div></div>
<div class="g" id="self" style="width:200px; grid-template-columns:200px; grid-auto-rows:40px"><div style="width:50px;height:10px;place-self:end center"></div></div>

<h3>4 · <code>place-content: center</code> moves the whole track set on both axes (works in grid, unlike flex)</h3>
<div class="g" id="pc" style="width:400px; height:200px; grid-template-columns:100px 100px; grid-template-rows:20px 20px; place-content:center"><div></div><div></div><div></div><div></div></div>

<h3>5 · <code>align-items: baseline</code> lines up text baselines (red ticks at the baseline)</h3>
<div class="g" id="base"  style="width:300px; grid-template-columns:100px 100px; align-items:baseline"><div style="font-size:12px">a<i class="b" style="display:inline-block;width:1px;height:1px"></i></div><div style="font-size:40px;padding-top:5px">b<i class="b" style="display:inline-block;width:1px;height:1px"></i></div></div>
<div class="g" id="nobase" style="width:300px; grid-template-columns:100px 100px; align-items:start"><div style="font-size:12px">a<i class="b" style="display:inline-block;width:1px;height:1px"></i></div><div style="font-size:40px;padding-top:5px">b<i class="b" style="display:inline-block;width:1px;height:1px"></i></div></div>

<h3>6 · <code>order</code> changes auto-placement order</h3>
<div class="g" id="ord" style="width:150px; grid-template-columns:repeat(3,50px); grid-auto-rows:20px"><div>a</div><div>b</div><div style="order:-1">c</div></div>

<h3>7 · nested grid (independent tracks) vs <code>subgrid</code> (parent's tracks), parent <code>100px 200px 100px</code>, gap 10px</h3>
<div class="g" id="nest" style="width:420px; grid-template-columns:100px 200px 100px; column-gap:10px"><div style="grid-column:1/-1; display:grid; grid-template-columns:repeat(3,1fr); column-gap:10px"><div style="min-height:10px"></div><div></div><div></div></div></div>
<div class="g" id="sub"  style="width:420px; grid-template-columns:100px 200px 100px; column-gap:10px"><div style="grid-column:1/-1; display:grid; grid-template-columns:subgrid"><div style="min-height:10px"></div><div></div><div></div></div></div>
<div class="g" id="subgap" style="width:420px; grid-template-columns:100px 200px 100px; column-gap:10px"><div style="grid-column:1/-1; display:grid; grid-template-columns:subgrid; column-gap:30px"><div style="min-height:10px"></div><div></div><div></div></div></div>

<h3>8 · cards whose header / body / footer rows line up: with <code>subgrid</code> rows (left) and without (right)</h3>
<div class="g" id="cs" style="width:400px; grid-template-columns:1fr 1fr">
  <div style="grid-row:span 3; display:grid; grid-template-rows:subgrid; row-gap:0"><div style="height:10px"></div><div style="height:50px"></div><div style="height:10px"></div></div>
  <div style="grid-row:span 3; display:grid; grid-template-rows:subgrid; row-gap:0"><div style="height:30px"></div><div style="height:20px"></div><div style="height:10px"></div></div>
</div>
<div class="g" id="cn" style="width:400px; grid-template-columns:1fr 1fr">
  <div style="display:grid; grid-template-rows:auto 1fr auto"><div style="height:10px"></div><div style="height:50px"></div><div style="height:10px"></div></div>
  <div style="display:grid; grid-template-rows:auto 1fr auto"><div style="height:30px"></div><div style="height:20px"></div><div style="height:10px"></div></div>
</div>

<p id="pass">running checks…</p>
<script>
  const $ = id => document.getElementById(id);
  const rect = (e, root) => { const r = e.getBoundingClientRect(), c = root.getBoundingClientRect(); return [r.left - c.left, r.top - c.top, r.width, r.height].map(v => +v.toFixed(2)); };
  const kids = id => [...$(id).children].map(e => rect(e, $(id)));
  const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);
  const comp = (id, p) => getComputedStyle($(id))[p];
  const tick = id => [...$(id).querySelectorAll('i')].map(e => rect(e, $(id))[1]);
  const inner = id => [...$(id).firstElementChild.children].map(e => rect(e, $(id)));
  const checks = [
    ['1 area m = 300 x 40 at (100,20); header spans 400', () => same(kids('areas')[2], [100, 20, 300, 40]) && same(kids('areas')[0], [0, 0, 400, 20])],
    ['2a non-rectangular area: template-areas computes to none', () => comp('bad', 'gridTemplateAreas') === 'none'],
    ['2b unknown area name: implicit tracks appear (5 rows)', () => comp('unk', 'gridTemplateRows').split(' ').length === 5],
    ['3a place-items:center puts a 50x10 item at (75,15)', () => same(kids('ctr')[0], [75, 15, 50, 10])],
    ['3b margin:auto centers and stops stretching', () => same(kids('mar')[0], [75, 15, 50, 10])],
    ['3c place-self:end center = (75,30)', () => same(kids('self')[0], [75, 30, 50, 10])],
    ['4 place-content:center: tracks at x=100,200 and y=80,100', () => { const k = kids('pc'); return k[0][0] === 100 && k[1][0] === 200 && k[0][1] === 80 && k[2][1] === 100; }],
    ['5a baseline: both ticks share one y', () => { const t = tick('base'); return Math.abs(t[0] - t[1]) < 0.05; }],
    ['5b start: ticks differ', () => { const t = tick('nobase'); return Math.abs(t[0] - t[1]) > 5; }],
    ['6 order:-1 moves c to the first cell', () => kids('ord')[2][0] === 0 && kids('ord')[0][0] === 50],
    ['7a nested grid has its own tracks: x = 0, 143.33, 286.66', () => same(inner('nest').map(r => r[0]), [0, 143.33, 286.66])],
    ['7b subgrid uses the parent tracks: x = 0, 110, 320; w = 100, 200, 100', () => same(inner('sub').map(r => r[0]), [0, 110, 320]) && same(inner('sub').map(r => r[2]), [100, 200, 100])],
    ['7c subgrid gap 30px: widths 90, 180, 90', () => same(inner('subgap').map(r => r[2]), [90, 180, 90])],
    ['8a subgrid rows align across cards (body tops 30 and 30)', () => { const a = [...$('cs').children].map(c => rect(c.children[1], $('cs'))[1]); return a[0] === 30 && a[1] === 30; }],
    ['8b without subgrid they do not (10 vs 30)', () => { const a = [...$('cn').children].map(c => rect(c.children[1], $('cn'))[1]); return a[0] === 10 && a[1] === 30; }],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let r = false; try { r = f(); } catch (e) {} ok += r; console.log(r ? 'PASS' : 'FAIL', n); });
  $('pass').textContent = ok + ' / ' + checks.length + ' checks pass';
  console.log(ok + ' / ' + checks.length);
</script>
```

`areaReport($0)` lists each named area with its resolved row/column lines and the first item's box, and warns when an item uses an area name the template does not define. Measured on the playground: the `areas` grid reported `m` as rows `2 / 3`, columns `2 / 3`, box `100, 20, 300, 40`; the `unk` grid printed "item 0 uses unknown area name: zzz".

```js
function areaReport(g) {
  const cs = getComputedStyle(g);
  const rows = cs.gridTemplateAreas === 'none' ? [] : cs.gridTemplateAreas.match(/"[^"]*"/g).map(r => r.slice(1, -1).trim().split(/\s+/));
  const spans = {};
  rows.forEach((cells, r) => cells.forEach((n, c) => {
    if (n === '.') return;
    const s = spans[n] ??= { r1: r + 1, r2: r + 1, c1: c + 1, c2: c + 1 };
    s.r1 = Math.min(s.r1, r + 1); s.r2 = Math.max(s.r2, r + 1); s.c1 = Math.min(s.c1, c + 1); s.c2 = Math.max(s.c2, c + 1);
  }));
  const gr = g.getBoundingClientRect();
  console.table(Object.entries(spans).map(([name, s]) => {
    const users = [...g.children].filter(e => getComputedStyle(e).gridArea.split(' / ')[0] === name);
    return { area: name, rowLines: s.r1 + ' / ' + (s.r2 + 1), colLines: s.c1 + ' / ' + (s.c2 + 1), items: users.length,
      box: users.length ? (r => [r.left - gr.left, r.top - gr.top, r.width, r.height].map(v => +v.toFixed(1)).join(', '))(users[0].getBoundingClientRect()) : '(unused)' };
  }));
  [...g.children].forEach((e, i) => { const a = getComputedStyle(e).gridArea.split(' / ')[0];
    if (a !== 'auto' && !/^-?\d|^span/.test(a) && !spans[a]) console.warn('item', i, 'uses unknown area name:', a); });
}
```

It reads computed `grid-template-areas` (which stays as the strings you wrote) and computed `grid-area` (for a named item it returns just the name, measured as `h`). Use it with `gridReport()` (L25) and `trackAudit()` (L26).

---

## 8. Real-world applications

- **Page shells and dashboards:** areas for header, sidebar, main, aside, footer; redefine areas per breakpoint or container query (L29–L31).
- **Card grids with consistent internals:** subgrid rows (image, title, text, button) so every card's footer lines up.
- **Forms:** a parent grid with label and field columns; each field group is a subgrid spanning both columns so rows still align when a group has an error message.
- **Article layouts:** nested content grids that reuse the full-bleed lines of the outer grid via subgrid columns.
- **Overlays:** several items in the same area (`grid-area: 1 / 1`) with `place-self` to pin badges to corners (stacking per L20).
- **Design systems:** `place-items`/`place-content` utility classes.

---

## 9. Alternatives and trade-offs

| Need | Choice | Trade-off |
|---|---|---|
| Named regions | `grid-template-areas` | rectangles only; names live in two places (container and children) |
| Few special items on a regular grid | line numbers / `span` (L25) | less readable than names |
| Center one child | `place-items: center` (grid) or flex | grid is shortest |
| Align internals of sibling cards | `subgrid` | needs parent rows/columns to span; both axes need care |
| Align internals without subgrid | fixed heights, JS, or `min-height` hacks | brittle |
| Nested layout that should be independent | ordinary nested grid | no cross-alignment |
| Different visual order | `order` or area placement | accessibility cost; prefer DOM order = visual order |

---

## 10. Common mistakes and misconceptions

1. **Non-rectangular or mismatched area rows.** The declaration is dropped; computed value `none`.
2. **Misspelled area name.** No error; implicit tracks appear (3 → 5 rows).
3. **Confusing `*-items` with `*-content`.** Items vs tracks.
4. **Writing `place-self: center end` for "end then center".** The order is `<align> <justify>`.
5. **Expecting stretch with an explicit size** (an item with `height` does not stretch).
6. **Forgetting auto margins disable stretch** and win over `*-self`.
7. **Expecting a nested grid to align with its parent.** Use `subgrid`.
8. **Forgetting the subgrid item must span** the tracks it shares.
9. **Doubling gaps inside a subgrid** without setting `gap` there (the parent's gap is inherited; override deliberately).
10. **Relying on `order`** for reading order.

---

## 11. Debugging techniques

1. Run `areaReport($0)`: names, lines, and unknown names.
2. In DevTools, turn on "Display area names" for the grid overlay; items without an area stand out.
3. If an item is in a zero-size cell off to the side, check the area name spelling and look for extra implicit tracks in computed `gridTemplateRows/Columns`.
4. If `grid-template-areas` seems ignored, check the console/styles pane for an invalid-value strike-through (non-rectangular names, uneven rows).
5. If an item will not align, check its own `width`/`height`, auto margins, and `align-self`/`justify-self`.
6. If cards do not align, confirm each card **spans** the parent rows (`grid-row: span 3`) and uses `grid-template-rows: subgrid`.
7. For subgrid support, check `CSS.supports('grid-template-columns', 'subgrid')`.

---

## 12. Best practices

- Name areas semantically (`header`, `nav`, `main`), and keep the picture readable in the CSS.
- Use `minmax(0, 1fr)` for main columns (L26) and redefine `grid-template-areas` for breakpoints rather than moving DOM nodes.
- Use `place-items`/`place-self` instead of margins to align inside cells; reserve auto margins for "push" behaviour.
- Use subgrid for cross-card alignment; set `row-gap: 0` or an intentional gap inside the card.
- Keep DOM order = visual order wherever possible.
- Wrap subgrid in `@supports` only if you still target old browsers.

---

## 13. Exercises

Predict first, then check in the playground. All answers were measured in Chrome 153.

**E1.** Areas `"h h" "s m" "f f"`, columns `100px 1fr`, rows `20px 40px 20px`, width 400. Rectangle of `m`?
<details markdown="1"><summary>Answer</summary>x = 100, y = 20, 300 × 40. (`h` is 400 × 20 at (0, 0); `f` is 400 × 20 at (0, 60).)</details>

**E2.** Areas `"a b" "a a"`. What is the computed `grid-template-areas`, and why?
<details markdown="1"><summary>Answer</summary>`none`: `a` is not a rectangle, so the declaration is invalid.</details>

**E3.** A template defines `h`, `s`, `m`, `f`. An item has `grid-area: zzz`. What happens to the track counts?
<details markdown="1"><summary>Answer</summary>Implicit lines named `zzz` are created: rows went from 3 to 5 tracks, and the item sat in a zero-size cell at (400, 80).</details>

**E4.** 200 × 40 cell, 50 × 10 item: positions for `place-items: center`, `place-self: end center`, `margin: auto`, `margin-left: auto`.
<details markdown="1"><summary>Answer</summary>(75, 15), (75, 30), (75, 15), (150, 0).</details>

**E5.** 400 × 200 container, tracks `100px 100px` × `20px 20px`, `place-content: center`. Track positions?
<details markdown="1"><summary>Answer</summary>Columns at x = 100 and 200; rows at y = 80 and 100.</details>

**E6.** Two items with 12px and 40px text in one row. With `align-items: baseline` vs `start`, what happens to the baselines?
<details markdown="1"><summary>Answer</summary>Baseline: both baselines share one y (the smaller item moves down). Start: baselines differ.</details>

**E7.** DOM order a, b, c in a 3 × 50px grid, `order: -1` on c. x positions of a, b, c?
<details markdown="1"><summary>Answer</summary>a = 50, b = 100, c = 0.</details>

**E8.** Parent `100px 200px 100px`, `column-gap: 10px`. Child spanning all three: x of its three items with `repeat(3, 1fr)` and with `subgrid`?
<details markdown="1"><summary>Answer</summary>Nested: 0, 143.33, 286.66. Subgrid: 0, 110, 320 (widths 100, 200, 100).</details>

**E9.** Same subgrid with `column-gap: 30px` on the child. Item widths?
<details markdown="1"><summary>Answer</summary>90, 180, 90 (x = 0, 120, 330).</details>

**E10.** Two cards spanning three rows with header/body/footer of 10/50/10 and 30/20/10. With and without `grid-template-rows: subgrid`: body tops and card heights?
<details markdown="1"><summary>Answer</summary>With subgrid: body tops 30 and 30, card height 90 (parent rows 30 / 50 / 10). Without: body tops 10 and 30, card height 70.</details>

---

## 14. Active recall (without looking)

1. State the three rules of `grid-template-areas` strings.
2. What happens with a typo in an area name?
3. What is the argument order of `place-items`, `place-self`, `place-content`?
4. What wins: auto margins or `justify-self`? Does an item with `width` stretch?
5. Which properties align items, and which distribute tracks?
6. Why does a nested grid not align with its parent?
7. What must a subgrid item do, and what does it inherit?
8. How does subgrid help card footers line up?
9. What is the Baseline status of subgrid, and where did you read it?

---

## 15. Interview preparation

1. **Explain `grid-template-areas`.** Strings draw the layout; names must be rectangles; `.` is empty; items use `grid-area: name`; names create `-start/-end` lines.
2. **How do you make a page shell responsive?** Redefine columns and areas in media/container queries; DOM unchanged.
3. **Difference between `justify-items` and `justify-content` in grid?** Items inside areas vs the whole track set inside the container.
4. **What is subgrid and why does it exist?** A child grid that adopts the parent's tracks, enabling alignment across nested components (card rows, form rows).
5. **How do you align card footers without fixed heights?** `grid-row: span 3; grid-template-rows: subgrid` on cards in a parent grid.
6. **What happens to gaps in a subgrid?** Inherited by default; a subgrid-level `gap` overrides the gutter, and the tracks' edges adjust (90/180/90 measured).
7. **Accessibility concerns with grid reordering?** DOM order is what screen readers and Tab follow; `order`/areas change only visuals; `reading-flow` is limited.
8. **How would you feature-detect subgrid?** `@supports (grid-template-columns: subgrid)` or `CSS.supports`; today it is Baseline Widely available.

---

## 16. Key takeaways

- Areas are labels on **rectangles**; typos and non-rectangles fail quietly (implicit tracks, `none`).
- `grid-area: name` = the four generated lines; `grid-template` bundles areas, rows, columns.
- Item alignment (`*-items`, `*-self`, auto margins, baseline) is separate from track distribution (`*-content`).
- `place-*` order is `<align> <justify>`; auto margins beat alignment and stop stretch.
- `place-content` works in grid on both axes.
- Nested grids are independent; **`subgrid` shares the parent's tracks** (and gaps, with an override).
- Subgrid rows align card internals: parent rows become the max of each row's contributions.
- Keep DOM order meaningful; `order` is visual only.
- Subgrid is Baseline Widely available (explorer date 2026-03-15).

---

## 17. References

- MDN: [`grid-template-areas`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-template-areas), [`grid-area`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-area), [`grid-template`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-template), [Grid template areas](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Grid_template_areas), [Box alignment in grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Box_alignment_in_grid_layout), [Subgrid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid), [`place-items`](https://developer.mozilla.org/en-US/docs/Web/CSS/place-items), [`place-content`](https://developer.mozilla.org/en-US/docs/Web/CSS/place-content).
- Specifications: [CSS Grid Layout Module Level 1](https://www.w3.org/TR/css-grid-1/), [CSS Grid Layout Module Level 2 (subgrid)](https://www.w3.org/TR/css-grid-2/), [CSS Box Alignment Level 3](https://www.w3.org/TR/css-align-3/).
- Baseline status: [web-features explorer: subgrid](https://web-platform-dx.github.io/web-features-explorer/features/subgrid).

*Say `next` for Lesson 28 — Flexbox vs Grid and Application Layouts.*
