---
layout: default
title: "Lesson 25 — Grid I: Tracks, Lines, Placement"
---
# Lesson 25 — Grid I: Tracks, Lines, Placement

> Module 9 — CSS Grid · Lesson 1 of 4 in this module (then Review R04)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging](24_flexbox_patterns.md) · Next: Lesson 26 — Grid II: Track Sizing and Auto-Placement *(say `next`)*

**Prerequisites:** [Lesson 22](22_flexbox_model.md) (formatting contexts, alignment keywords, `gap`), [Lesson 23](23_flexbox_sizing.md) (free space, automatic minimum size), [Lesson 24](24_flexbox_patterns.md) (what flex cannot do: two-dimensional alignment).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()` and `getComputedStyle()`. The playground in section 7 is one page with a **self-checking console script**: it passes 8/8, and I verified that removing `column-gap`, `grid-auto-flow: dense` or `position: relative` makes the matching check fail. Text-dependent pixel values come from my environment's fallback font and are not reported as facts. Only Chrome was measured; the spec text is the reference for everything I did not measure, and I label those claims.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L23)* Expand `flex: 1`. Which basis does it use?
2. *(L24)* A scrolling child of a column flex container grows instead of scrolling. Which two lines fix it?
3. *(L22)* `align-content: center` on a single-line flex container: effect?
4. *(L24)* Why do the columns of two separate flex rows not line up, and what does that tell you about when to leave flexbox?
5. *(L22)* Name two things a flex container does to its children's `display`.
6. *(L19)* A `position: sticky` item in a flex/grid container does not stick although everything else is right. Which default is the cause?

(Answers: 1. `1 1 0%` · 2. `flex: 1; min-height: 0` on the flexible item, `overflow: auto` on what scrolls · 3. none (measured in L22) · 4. each flex line sizes itself from its own content, there is no shared track, so you need a grid (L24 measured 85 vs 235 in flex against 133 in grid) · 5. blockifies it, and wraps loose text into anonymous items · 6. `align-self: stretch`, which makes the item as tall as the row, so there is nothing to scroll past; use `align-self: start`.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain the grid mental model: a container that owns **lines**, **tracks** and **areas**, and items that are *placed* into them.
2. Define the **explicit grid** (`grid-template-*`) and the **implicit grid** (`grid-auto-*`), and predict when an implicit track is created.
3. Compute `fr` tracks by hand: fixed tracks and gaps first, then split what is left.
4. Place items with line numbers, negative lines, `span`, named lines and the shorthands `grid-column`, `grid-row`, `grid-area`.
5. Predict the auto-placement result for the default **sparse** algorithm and for `dense`.
6. Predict stretch and alignment of items inside their grid area (`justify-*` and `align-*` both work in grid).
7. Read a grid with a console helper (`gridReport()`), because computed styles return sizes, not line numbers.

---

## 2. Context and motivation

Flexbox (L22–L24) lays out items along one axis. Each flex line sizes itself, which is why the columns of two flex rows never align (L24). Grid does the opposite: the **container defines the tracks first**, and items are placed into them. That makes it the tool for page layouts, card galleries, forms with aligned labels, dashboards, and anything where rows and columns must agree.

For a Next.js/Angular/React engineer: the component library's `Grid`/`Stack` primitives and Tailwind's `grid-cols-*`, `col-span-*` utilities are thin wrappers over exactly the properties in this lesson. Knowing the underlying model lets you debug any of them.

Browser status (web-features explorer, looked up today): **CSS Grid is Baseline Widely available since 2020-04-17.** Subgrid and the finer points belong to L27.

---

## 3. Conceptual explanation (mental model)

**Mental model: a spreadsheet you define in CSS, then place items into.**

- **Grid lines** are the numbered dividers. A grid with 3 columns has 4 column lines, numbered `1 2 3 4` from the start edge and `-1 -2 -3 -4` from the end edge.
- **Grid tracks** are the rows and columns between two adjacent lines.
- **Grid cells** are the intersections of one row track and one column track.
- **Grid areas** are rectangles made of one or more cells; an **item is placed in an area** and then sized/aligned inside it.
- **Gaps** are fixed gutters between tracks, not tracks themselves.

Two sets of tracks:

| | Explicit grid | Implicit grid |
|---|---|---|
| Defined by | `grid-template-columns/rows` (and `grid-template-areas`) | created on demand when items fall outside the explicit grid |
| Sized by | the template | `grid-auto-columns` / `grid-auto-rows` (default `auto`) |

The key idea for debugging: **everything about a grid is decided in two phases: (1) placement (which cells each item occupies), (2) track sizing (how big each track is, given what is in it).** Placement never depends on sizes; sizes depend on placement.

---

## 4. Technical explanation

### 4.1 What `display: grid` does

`display: grid` makes the element a **grid container** and its in-flow children **grid items**. Measured defaults on a fresh grid container with one child (Chrome 153):

| Property | Computed value |
|---|---|
| `grid-template-columns` | one used size, the container's content width (e.g. `800px`) |
| `grid-template-rows` | the content height (e.g. `30px`) |
| `grid-auto-flow` | `row` |
| `grid-auto-rows` / `grid-auto-columns` | `auto` |
| `gap` | `normal` (acts as 0 between grid tracks) |
| `justify-items`, `align-items` | `normal` (behaves like `stretch` for items without an aspect ratio) |
| item `grid-column`, `grid-row` | `auto` |
| item `justify-self`, `align-self` | `auto` |

So with no template at all you already have **one column** that fills the container, and one implicit row per item. Floats do not apply to grid items (measured: a `float: right` span in a grid stayed in its cell and its computed `display` became `block`); per spec the same holds for `clear` and `vertical-align`, which I did not measure.

Like flex, grid **blockifies** items, and loose text between elements becomes an **anonymous grid item**. Measured: `text one <b>…</b> text two` in a 2-column grid made three items (text in cell 1, the `<b>` in cell 2, the second text in row 2).

### 4.2 Defining tracks

```css
.grid {
  display: grid;
  grid-template-columns: 100px 1fr 2fr;   /* three explicit columns */
  grid-template-rows: auto 1fr;           /* two explicit rows */
  gap: 12px 20px;                         /* row-gap column-gap */
}
```

Track sizes you can write now (the rest comes in L26): lengths and percentages, `auto`, `fr`, `repeat()`, `minmax()`, `fit-content()`, `min-content`, `max-content`.

**`fr` arithmetic (the rule to memorize):** subtract fixed tracks **and gaps** from the container's content size, then split the remainder in proportion to the `fr` numbers. Measured, width 400: `100px 1fr 2fr` gives **100 / 100 / 200**; `repeat(3, 1fr)` with `gap: 20px` gives **120 / 120 / 120** at x = 0, 140, 280. With `column-gap: 20px` in the playground, `100px 1fr 2fr` gives 100 / 86.67 / 173.33 (260 left, split 1:2).

`fr` rows need a definite height to mean much: in an auto-height container, measured `1fr 2fr` rows came out 50 / 100 and I did not trace why. Do not rely on this; give the container a height when you want `fr` rows.

Other measured sizing facts: `fit-content(60px)` resolved to 60 for content wider than 60; `minmax(100px, 200px)` resolved to 200 when space was available; `auto` tracks stretch to absorb leftover space (spec: `justify-content: normal` behaves as `stretch` for `auto` tracks).

### 4.3 The implicit grid

An item that asks for a line outside the explicit grid creates implicit tracks to reach it. Measured: a 2-column grid (`100px 100px`) with an item on `grid-column: 3` reports **three** tracks in `getComputedStyle().gridTemplateColumns` (`100px 100px 100px`), the third sized by `grid-auto-columns` (default `auto`).

Two traps:

1. **`1 / -1` means "to the end of the explicit grid."** Measured: an item with `grid-column: 1 / -1` in that same grid spanned only 200px (the two explicit tracks), not the implicit third column.
2. Implicit rows are the common case: with more items than template rows, new rows are created with `grid-auto-rows` (default `auto`, sized to content). Set `grid-auto-rows` to control them.

### 4.4 Placement by line

An item's area is chosen by four lines: column-start, column-end, row-start, row-end.

```css
.item {
  grid-column: 2 / 4;        /* column-start / column-end   (lines, not tracks) */
  grid-row: 1 / span 2;      /* start line 1, span two tracks */
  /* longhands: grid-column-start, grid-column-end, grid-row-start, grid-row-end */
}
```

- Numbers count **lines**, from 1. `2 / 4` covers tracks 2 and 3.
- Negative numbers count from the explicit end: `-1` is the last explicit line.
- `span N` means "N tracks from the other line". `span 2` alone in `grid-column` = start auto, span 2.
- If start is after end the browser swaps them (measured: `grid-column: 2 / 1` placed the item in column 1, same as `1 / 2`). If both are the same line, the span is 1.
- Measured: in a 4-column grid with 20px rows, `grid-column: 2 / span 2; grid-row: 1 / 3` is **200 wide × 40 tall at x = 100, y = 0**, and four auto-placed items then fill around it at the four remaining corners of rows 1–2.

`grid-area` is the shorthand `row-start / column-start / row-end / column-end` (note the order), or a single name for a named area (L27).

### 4.5 Named lines (and implicit named areas)

You can name lines inside the template with brackets:

```css
.layout {
  display: grid;
  grid-template-columns:
    [full-start] 1fr
    [content-start] min(60ch, 100% - 2rem)
    [content-end] 1fr
    [full-end];
}
.layout > *       { grid-column: content; }       /* uses content-start / content-end */
.layout > .bleed  { grid-column: full; }
```

Giving a pair of lines the names `X-start` and `X-end` creates an **implicit named area/span `X`**, so `grid-column: content` works (spec rule; I used it for the full-bleed layout in section 8). Computed `grid-template-columns` returns the **used sizes together with the line names**, in the form `[name] <px> [name] <px> …` (I did not record a full sample).

### 4.6 Auto-placement (the algorithm you actually live with)

Items without a position are placed by the **auto-placement algorithm**, controlled by `grid-auto-flow`:

- `row` (default): fill row 1 left to right, then row 2 and so on.
- `column`: fill column by column.
- `dense`: after the cursor, also try to backfill earlier holes.

Default (**sparse**) placement keeps a cursor that only moves forward. Measured in a 3-column grid with 20px rows and three items asking for columns **3, 2, 1**:

| `grid-auto-flow` | Item tops (y) |
|---|---|
| `row` (sparse) | 0, 20, 40 (each item is earlier than the cursor, so it starts a new row) |
| `row dense` | 0, 0, 0 (all three share row 1) |

`dense` can change **visual order away from DOM order**, which has accessibility cost (4.9).

### 4.7 Item sizing and alignment inside the area

After placement the item is sized inside its **grid area**:

- Default `align-self`/`justify-self` is `stretch` (via `normal`), so an item with `auto` width and height fills the whole area. Measured: an item with `justify-self: start; width: 30px` in a 100px × 40px area was **30 × 40** (stretched vertically only); with `align-self: end; height: 10px` an item in a 200px × 40px area sat at **y = 30, width 200**.
- **`justify-*` works in grid** (it does not in block layout): `justify-items` on the container sets the default for all items on the inline axis; `align-items` on the block axis; `place-items: <align> <justify>` is the shorthand. `justify-self`/`align-self` override per item.
- **Percentages on an item resolve against its grid area, not the container.** Measured: `width: 50%` gave **50** in a 100px column and **100** in a 200px column.

### 4.8 Containing blocks and other formatting facts

- **Absolutely positioned child of a grid container:** if the grid container is positioned, its containing block is the **grid area** named by the child's `grid-column`/`grid-row` (spec: if `auto`, the padding edge of the container). Measured: with `grid-column: 2; grid-row: 2` and `top: 0; left: 0`, the child sat at the origin of area (2, 2) (x=100, y=40 in the playground). Without `position: relative` on the grid, it fell back to the nearest positioned ancestor (it ended up far outside the grid in my test), which is the usual "my badge is in the wrong place" bug.
- **`direction: rtl`** (or `dir="rtl"`) starts tracks on the right. Measured: first item at x = 300, second at x = 100 in a 400px content box with `100px 200px` tracks (the 300px of tracks are right-aligned because `justify-content: normal` is start, and start is right in rtl). Line **numbers** do not change; `1` is the line at the inline-start side.
- **Gap** accepts lengths and percentages. Measured: `gap: 10px 20px` put the second column at x = 120 and the third item at y = 30 (row 20 + 10). A **percentage `column-gap`** resolves against the container's width (`10%` of 300 gave 30). I measured an odd value for a percentage **row-gap** in an auto-height grid (the third item sat at y = 24, i.e. a 4px gap that I could not explain), so **avoid percentage row-gaps**; use lengths.

### 4.9 Order, tab order and accessibility

- Placement does not change DOM order, so **Tab order and screen-reader order stay in DOM order** (measured: three buttons placed in columns 3, 2, 1 were tabbed in DOM order).
- Chrome 153 supports `reading-flow: grid-rows | grid-columns | grid-order` on grid containers (all three are accepted by `CSS.supports`). Measured on a 2×2 grid whose DOM order differs from visual order: `grid-rows` tabbed 3 → 2 → 1 → 4 (visual row by row), `grid-columns` tabbed 3 → 1 → 2 → 4 (visual column by column), `grid-order` kept DOM order. I only checked Tab order in Chrome; I did not check screen readers or other browsers.

---

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Lines, tracks, areas, implicit vs explicit grid, `1 / -1` meaning | Standard | CSS Grid Layout Module Level 1; behavior measured |
| `fr` split after fixed tracks and gaps | Standard | spec; measured (100/100/200, 120×3, 86.67/173.33) |
| Sparse vs `dense` placement results | Standard algorithm | measured (0,20,40 vs 0,0,0) |
| Percentages resolve against the grid area | Standard | measured (50 and 100) |
| Containing block of abs-pos child is the grid area | Standard | measured |
| `reading-flow` on grid | Newer standard, Chrome-measured | measured in Chrome 153 only |
| Percentage `row-gap` in auto-height grid | **Unexplained** | measured 4px in one case; avoid |
| Computed `gridTemplateColumns` returns used px + line names | Implementation behavior | measured in Chrome |
| Subgrid, `masonry`/grid-lanes | Out of scope | L27 / later |

Baseline status: CSS Grid is Baseline Widely available since 2020-04-17 (web-features explorer).

---

## 5. Syntax and examples

### 5.1 The six lines you will write most

```css
.cards   { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
.page    { display: grid; grid-template-columns: 240px 1fr; grid-template-rows: auto 1fr auto; min-height: 100dvh; }
.hero    { grid-column: 1 / -1; }                    /* full width of the explicit grid */
.wide    { grid-column: span 2; }                    /* two columns, wherever the cursor is */
.sidebar { grid-row: 1 / -1; }                       /* all explicit rows */
.center  { display: grid; place-items: center; }     /* centers one child */
```

### 5.2 Shorthands and what they reset

- `grid-column: a / b` sets start and end; `grid-row` the same. `grid-area: rs / cs / re / ce`.
- `gap: <row> <column>` (one value sets both).
- `place-items: <align-items> <justify-items>`, `place-self`, `place-content` (L26–L27 cover the content-distribution part).
- `grid-template: <rows> / <columns>` and the large `grid` shorthand reset many properties at once, including `grid-auto-*`. I did not measure either shorthand in this lesson; prefer longhands in application CSS.

### 5.3 A worked placement

```css
.g { display: grid; grid-template-columns: repeat(4, 100px); grid-auto-rows: 20px; }
.big { grid-column: 2 / span 2; grid-row: 1 / 3; }
```

Four plain siblings plus `.big`: `.big` takes columns 2–3, rows 1–2 (200×40 at x=100). The cursor then fills the remaining cells in order: (col 1,row 1), (col 4,row 1), (col 1,row 2), (col 4,row 2). Measured positions of those four: (0,0), (300,0), (0,20), (300,20).

---

## 6. Step-by-step behavior: a grid from CSS to pixels

1. **Container:** `display: grid`. Children become items (blockified, text wrapped in anonymous items).
2. **Explicit grid:** read `grid-template-columns/rows` (and areas) to know the explicit lines.
3. **Placement (phase 1):** resolve items that name lines/areas; if they point beyond the explicit grid, add implicit tracks. Then auto-place the rest with the cursor (sparse) or backfill (dense).
4. **Track sizing (phase 2):** size tracks using the track sizing algorithm: fixed first, intrinsic (`auto`, `min-content`, `max-content`) from item contents, then `fr` from what is left (L26 details this).
5. **Item sizing and alignment (phase 3):** each item gets its area; `stretch`, `justify-self`, `align-self` finalize the box.
6. **Positioned descendants** use their grid area as containing block (if the grid container is positioned).

Trace example (section 7 playground, grid 4): 2 explicit columns, item A asks for `grid-column: 3`. Step 3 creates an implicit third column. Item B `1 / -1` resolves to the **explicit** span (columns 1–2), it is placed after the cursor, so it starts row 2 because A already moved the cursor past row 1's end. Measured in the playground's 20px rows: A at (200, 0), B at (0, 20).

---

## 7. Visual demonstration: the playground and the console helper

Save as `grid-playground.html` and open it. It prints PASS/FAIL per check and `8 / 8` at the end.

```html
<!doctype html>
<meta charset="utf-8">
<title>L25 grid playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  .g { display: grid; width: 400px; padding: 4px; border: 2px solid #444; background: #eef; margin: 0 0 6px; }
  .g > * { background: #9bd; outline: 1px solid #035; }
  h3 { margin: 14px 0 4px; font-size: 14px; }
  #pass { font-weight: 700; }
</style>

<h3>1 · fr and gap: <code>100px 1fr 2fr</code>, column-gap 20px (expect 100 / 86.67 / 173.33)</h3>
<div class="g" id="g1" style="grid-template-columns:100px 1fr 2fr; column-gap:20px">
  <div>a</div><div>b</div><div>c</div>
</div>

<h3>2 · sparse placement: items asked for columns 3, 2, 1 (each starts a new row)</h3>
<div class="g" id="g2" style="grid-template-columns:repeat(3,60px); grid-auto-rows:20px">
  <div style="grid-column:3">1</div><div style="grid-column:2">2</div><div style="grid-column:1">3</div>
</div>

<h3>3 · the same with <code>grid-auto-flow: dense</code> (all three share row 1)</h3>
<div class="g" id="g3" style="grid-template-columns:repeat(3,60px); grid-auto-rows:20px; grid-auto-flow:dense">
  <div style="grid-column:3">1</div><div style="grid-column:2">2</div><div style="grid-column:1">3</div>
</div>

<h3>4 · implicit column: 2 explicit columns, one item on line 3 (a third track appears)</h3>
<div class="g" id="g4" style="grid-template-columns:100px 100px; grid-auto-rows:20px">
  <div style="grid-column:3">x</div><div style="grid-column:1/-1">spans explicit only</div>
</div>

<h3>5 · span and row span: <code>grid-column: 2 / span 2; grid-row: 1 / 3</code></h3>
<div class="g" id="g5" style="grid-template-columns:repeat(4,100px); grid-auto-rows:20px">
  <div style="grid-column:2 / span 2; grid-row:1 / 3">big</div><div>1</div><div>2</div><div>3</div><div>4</div>
</div>

<h3>6 · absolute child: containing block is the grid area (grid is positioned)</h3>
<div class="g" id="g6" style="position:relative; grid-template-columns:100px 200px; grid-auto-rows:40px">
  <div>a</div><div>b</div>
  <i style="position:absolute; top:0; left:0; width:10px; height:10px; background:red; grid-column:2; grid-row:2"></i>
</div>

<h3>7 · direction: rtl puts column 1 on the right</h3>
<div class="g" id="g7" dir="rtl" style="grid-template-columns:100px 200px">
  <div>first</div><div>second</div>
</div>

<p id="pass">running checks…</p>
<script>
  const box = (el, root) => { const r = el.getBoundingClientRect(), o = root.getBoundingClientRect(); const cs = getComputedStyle(root);
    const ox = o.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft), oy = o.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop);
    return { x: +(r.left - ox).toFixed(2), y: +(r.top - oy).toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) }; };
  const kids = id => [...document.getElementById(id).children].map(e => box(e, document.getElementById(id)));
  const near = (a, b) => Math.abs(a - b) < 0.05;
  const checks = [
    ['1 fr tracks share what is left after fixed tracks and gaps', () => { const k = kids('g1'); return near(k[0].w, 100) && near(k[1].w, 86.67) && near(k[2].w, 173.33); }],
    ['2 sparse placement moves the cursor forward only', () => kids('g2').map(k => k.y).join() === '0,20,40'],
    ['3 dense packing backfills row 1', () => kids('g3').map(k => k.y).join() === '0,0,0'],
    ['4 an item on line 3 creates an implicit third column', () => getComputedStyle(g4).gridTemplateColumns.split(' ').length === 3],
    ['4b 1 / -1 spans only the explicit tracks', () => { const k = kids('g4'); return near(k[1].w, 200); }],
    ['5 span 2 columns x 2 rows = 200 x 40 at x=100', () => { const k = kids('g5')[0]; return k.x === 100 && k.y === 0 && k.w === 200 && k.h === 40; }],
    ['6 absolute child is placed at its grid area origin', () => { const k = kids('g6')[2]; return k.x === 100 && k.y === 40; }],
    ['7 rtl: tracks start at the right edge (first item x=300, second x=100)', () => { const k = kids('g7'); return k[0].x === 300 && k[1].x === 100; }],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let r = false; try { r = f(); } catch (e) {} ok += r; console.log(r ? 'PASS' : 'FAIL', n); });
  document.getElementById('pass').textContent = ok + ' / ' + checks.length + ' checks pass';
  console.log(ok + ' / ' + checks.length);
</script>
```

For any grid in any page, paste this helper in the console and call `gridReport($0)` after selecting the container in DevTools. It prints container values and a table per item with the **resolved line numbers**, which computed styles do not give you (computed `grid-column` stays as authored, e.g. `2 / -1`).

```js
function gridReport(c) {
  const cs = getComputedStyle(c), cr = c.getBoundingClientRect();
  const px = v => parseFloat(v) || 0;
  const tracks = v => v.split(/\s+/).filter(t => /px$/.test(t)).map(px);   // used sizes (line names are skipped)
  const cols = tracks(cs.gridTemplateColumns), rows = tracks(cs.gridTemplateRows);
  const cg = px(cs.columnGap), rg = px(cs.rowGap);
  const edges = (sizes, gap, origin) => { let p = origin, out = []; sizes.forEach(s => { out.push([p, p + s]); p += s + gap; }); return out; };
  const colE = edges(cols, cg, cr.left + px(cs.borderLeftWidth) + px(cs.paddingLeft));
  const rowE = edges(rows, rg, cr.top + px(cs.borderTopWidth) + px(cs.paddingTop));
  const line = (e, a, b) => { const s = e.findIndex(t => Math.abs(t[0] - a) < 0.6), f = e.findIndex(t => Math.abs(t[1] - b) < 0.6); return s < 0 || f < 0 ? '?' : (s + 1) + ' / ' + (f + 2); };
  console.log(`${c.tagName.toLowerCase()}${c.id ? '#' + c.id : ''}`, {
    display: cs.display, columns: cs.gridTemplateColumns, rows: cs.gridTemplateRows,
    gap: cs.gap, autoFlow: cs.gridAutoFlow, autoRows: cs.gridAutoRows, autoCols: cs.gridAutoColumns,
    justifyItems: cs.justifyItems, alignItems: cs.alignItems, dir: cs.direction,
  });
  console.table([...c.children].map((e, i) => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    return { i, tag: e.tagName.toLowerCase(), gridColumn: s.gridColumn, gridRow: s.gridRow,
      resolvedColumnLines: line(colE, r.left, r.right), resolvedRowLines: line(rowE, r.top, r.bottom),
      x: +(r.left - cr.left).toFixed(1), y: +(r.top - cr.top).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      justifySelf: s.justifySelf, alignSelf: s.alignSelf };
  }));
}
```

How it works: it reads the used track sizes from computed `gridTemplateColumns/Rows` (the used px values, including implicit tracks), rebuilds each track's edge from the content box and the gaps, then matches each item's box to those edges. Measured on a 3-column grid with an item on column 5: tracks `100px 105.203px 100px 7px 7.79688px`, item `grid-column: 5` resolved to lines **5 / 6**, and `grid-column: 2 / -1` resolved to **2 / 4**.

---

## 8. Real-world applications

- **Page shell:** `grid-template-columns: 240px 1fr; grid-template-rows: auto 1fr auto;` header, sidebar, main, footer, with `min-height: 100dvh`.
- **Card gallery:** `repeat(3, 1fr)` now; auto-fitting columns come in L26.
- **Full-bleed article:** the named-line layout in 4.5 lets prose stay in a centered column while images use `grid-column: full`.
- **Form with aligned labels:** two-column grid, labels in column 1, fields in column 2; every row shares the column sizes (the thing flex rows cannot do).
- **Dashboard tiles:** `grid-column: span 2` and `grid-row: span 2` for featured tiles; set `grid-auto-rows` to a base row height.
- **Frameworks:** Tailwind `grid-cols-3`, `col-span-2`, `gap-4`; Angular Material and CSS-in-JS libraries emit these same declarations.

---

## 9. Alternatives and trade-offs

| Need | Use | Why |
|---|---|---|
| One-dimensional row/column of items that size themselves | Flex (L22–L24) | content-driven sizing along one axis |
| Rows **and** columns must align | Grid | tracks are shared |
| Center one thing | `display: grid; place-items: center` or flex | both fine; grid is shortest |
| Text flowing around an image | `float` (L16 legacy) or `shape-outside` | grid has no wrapping around |
| Pinterest-style masonry | Not this lesson | `grid-lanes` and similar are newer, check status before use |

Choose by **who decides the sizes**: the content (flex) or the container's tracks (grid). L28 compares them in depth.

---

## 10. Common mistakes and misconceptions

1. **"`grid-column: 1 / -1` always spans every column."** It spans the **explicit** grid only (measured: 200 of 300).
2. **Counting tracks instead of lines.** `grid-column: 2 / 4` covers 2 tracks, not 3.
3. **Forgetting gaps in `fr` arithmetic.** `fr` is computed after gaps are subtracted; forgetting that makes numbers off by the total gap.
4. **Expecting `justify-content` to work like flex's.** In grid it aligns the *whole track set* inside the container; item alignment is `justify-items`/`justify-self` (and `align-*`).
5. **Fighting stretch.** An item that "will not size" usually has `align-self: stretch` by default; set `align-self: start` or a height.
6. **Using `dense` and forgetting order.** Visual order may differ from DOM/Tab order (4.9).
7. **Forgetting `position: relative` on the grid** when positioning a child by grid lines (4.8).
8. **Assuming computed `grid-column` gives line numbers.** It returns what you wrote; use `gridReport()`.
9. **Putting a float on an item** hoping to take it out of the grid (floats are ignored).
10. **Text nodes becoming items.** Stray text between elements takes a cell (measured).

---

## 11. Debugging techniques

1. Chrome/Edge/Firefox DevTools: click the `grid` badge in Elements to overlay lines and numbers. Turn on "Display line numbers" and "Display area names" for the overlay.
2. Run `gridReport($0)` (section 7) to see resolved lines and used track sizes.
3. If a track is not the size you expect, ask which phase: placement (is the item where you think?) or sizing (what contributes to that track: fixed value, content, `fr`?).
4. If an item is "missing", it may be placed on top of another one (overlap is legal; later items stack on earlier ones unless `z-index` says otherwise).
5. If a gap looks wrong, check whether you used `margin` on items in addition to `gap`.
6. Check `grid-auto-flow` before debugging placement.

---

## 12. Best practices

- Name the structure: use `repeat()` and `gap`; avoid margins between items.
- Set `grid-auto-rows` when rows are implicit and you care about their size.
- Prefer line-based placement for a few special items; leave the rest to auto-placement.
- Use `1 / -1` only when the grid has an explicit template; otherwise it spans one track.
- Keep DOM order meaningful; avoid `dense` unless the visual reorder is harmless, and consider `reading-flow` only where its support suits your audience.
- Use longhands in application CSS; the `grid` shorthand resets a lot.

---

## 13. Exercises

Predict first, then check in the playground or console. Answers are in each `<details>`, all measured in Chrome 153.

**E1.** Width 400, `grid-template-columns: 100px 1fr 2fr`, no gap. Widths of the three columns?
<details markdown="1"><summary>Answer</summary>100 / 100 / 200.</details>

**E2.** Width 400, `repeat(3, 1fr)`, `gap: 20px`. Width and x of each item?
<details markdown="1"><summary>Answer</summary>120 wide each, x = 0, 140, 280.</details>

**E3.** 3 columns × 60px, rows 20px, three items asking for columns 3, 2, 1. Tops with the default flow? With `dense`?
<details markdown="1"><summary>Answer</summary>0, 20, 40 (sparse); 0, 0, 0 (dense).</details>

**E4.** 2 columns × 100px. Item A: `grid-column: 3`. Item B: `grid-column: 1 / -1`. How many tracks does `getComputedStyle(grid).gridTemplateColumns` list, how wide is B, and which row is B in?
<details markdown="1"><summary>Answer</summary>3 tracks. B is 200 wide (explicit grid only). B is in row 2 because the cursor already passed row 1's end (A at x=200, y=0; B at x=0, y=20 with 20px rows).</details>

**E5.** 4 × 100px columns, 20px rows, `.big { grid-column: 2 / span 2; grid-row: 1 / 3 }` followed by four plain items. Size and position of `.big`, and positions of the plain items?
<details markdown="1"><summary>Answer</summary>`.big`: x=100, y=0, 200×40. Plain items: (0,0), (300,0), (0,20), (300,20).</details>

**E6.** Columns `100px 200px`, each item `width: 50%`. Item widths?
<details markdown="1"><summary>Answer</summary>50 and 100 (percentages resolve against the grid area).</details>

**E7.** Columns `100px 200px`, 40px rows. Item 1: `justify-self: start; width: 30px`. Item 2: `align-self: end; height: 10px`. Item 1's size and item 2's y?
<details markdown="1"><summary>Answer</summary>Item 1 is 30×40 (still stretched vertically). Item 2 is 200 wide, y = 30.</details>

**E8.** `grid-column: 2 / 1` on an item in a 2-column grid. Where does it go, and where does a second item with `grid-column: 1 / span 1` go?
<details markdown="1"><summary>Answer</summary>Column 1 (start and end are swapped). The second item also targets column 1 and is placed in row 2.</details>

**E9.** `dir="rtl"` grid with `100px 200px` columns in a 300px content box. Item 1's x?
<details markdown="1"><summary>Answer</summary>200 (item 1 is on the right edge; item 2 at x = 0).</details>

**E10.** Three buttons are placed in columns 3, 2, 1 in DOM order 1, 2, 3 (button 1 is rightmost). Tab order by default? With `reading-flow: grid-columns`?
<details markdown="1"><summary>Answer</summary>Default: 1, 2, 3. With `reading-flow: grid-columns` in Chrome 153: 3, 2, 1 (visual left to right).</details>

---

## 14. Active recall (without looking)

1. What are the two phases that decide a grid's result, and which depends on which?
2. Define explicit and implicit grid, and name the properties that size each.
3. What does `grid-column: 1 / -1` mean when the template has 3 columns and an item sits in column 5?
4. Write the `fr` formula with gaps.
5. What does sparse placement do when an item asks for an earlier column?
6. Which properties align items inside their area, and which align the whole track set?
7. What does a percentage width resolve against in a grid item?
8. Why does Tab order differ from visual order after placement, and what can change that?
9. Name three reasons an absolutely positioned child of a grid lands in the wrong place.

---

## 15. Interview preparation

1. **Explain the difference between explicit and implicit grid.** Explicit: lines defined by the template. Implicit: tracks added when items fall outside; sized by `grid-auto-*`.
2. **What does `1fr` mean exactly?** A share of the free space after fixed tracks and gaps, with an automatic minimum for the track's content (L26 details the minimum).
3. **When would `grid-column: 1 / -1` fail to span everything?** When implicit columns exist; `-1` is the end of the explicit grid.
4. **Sparse vs dense auto-placement?** Sparse never goes back; dense backfills holes and can reorder items visually.
5. **How would you build a full-bleed article layout?** Named lines (`full`, `content`) in the template; children use `grid-column: content`, bleed children `grid-column: full`.
6. **How do you center a single child in both axes?** `display: grid; place-items: center`.
7. **What does `justify-content` do in grid?** Distributes/aligns the **tracks** inside the container when tracks are smaller than the container (L26–L27).
8. **Accessibility concern with grid placement?** Visual order can diverge from DOM order, which affects keyboard and screen reader order; keep DOM order meaningful.

---

## 16. Key takeaways

- A grid has **lines**, **tracks**, **areas**; you define tracks on the container and place items by line.
- **Placement first, sizing second**; sizes never change placement.
- `fr` = share of what is left after fixed tracks **and gaps**.
- `1 / -1` spans the **explicit** grid only.
- Default placement is **sparse** (cursor only moves forward); `dense` backfills and can reorder visually.
- Items stretch to their area by default; percentages resolve against the **area**.
- Positioned children use the **grid area** as containing block, if the grid is positioned.
- DOM order governs Tab order unless you opt into `reading-flow`.
- Computed styles give sizes, not line numbers: use `gridReport()`.

---

## 17. References

- MDN: [CSS grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout), [Basic concepts of grid layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Basic_concepts_of_grid_layout), [Grid layout using line-based placement](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Grid_layout_using_line-based_placement), [`grid-auto-flow`](https://developer.mozilla.org/en-US/docs/Web/CSS/grid-auto-flow), [`reading-flow`](https://developer.mozilla.org/en-US/docs/Web/CSS/reading-flow).
- Specification: [CSS Grid Layout Module Level 1](https://www.w3.org/TR/css-grid-1/).
- Baseline status: [web-features explorer: grid](https://web-platform-dx.github.io/web-features-explorer/features/grid).

*Say `next` for Lesson 26 — Grid II: Track Sizing and Auto-Placement.*
