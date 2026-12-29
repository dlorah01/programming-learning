---
layout: default
title: "Lesson 28 — Flexbox vs Grid and Application Layouts"
---
# Lesson 28 — Flexbox vs Grid and Application Layouts

> Module 9 — CSS Grid · Lesson 4 of 4 in this module (then Review R04)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 27 — Grid III: Areas, Alignment, Subgrid](27_grid_areas_alignment_subgrid.md) · Next: Review R04 — Layout Systems *(say `next`)*

**Prerequisites:** [Lesson 24](24_flexbox_patterns.md) (flex patterns and the scroll chain), [Lesson 27](27_grid_areas_alignment_subgrid.md) (areas, alignment, subgrid), [Lesson 26](26_grid_sizing_autoplacement.md) (track sizing, `minmax(0, 1fr)`), [Lesson 23](23_flexbox_sizing.md) (automatic minimum size), [Lesson 19](19_positioning.md) (sticky).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()`, `scrollHeight`, `scrollTop` and `getComputedStyle()`. The playground in section 7 is one page with a **self-checking console script**: it passes 14/14, and I verified that removing `align-self: start` from the sticky aside, and replacing the shell's `minmax(0, 1fr)` row while removing its `overflow`, each make the matching check fail. The "decision framework" in section 4.1 is engineering judgment, not a measurement; I label it that way. Only Chrome was measured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L26)* `1fr` in `minmax()` form, and the safe replacement.
2. *(L27)* What do `place-items`, `place-self` and `place-content` each move, and in what argument order?
3. *(L24)* A scrolling area inside a column flex container grows instead of scrolling. What fixes it?
4. *(L27)* Why do card footers not line up in separate nested grids, and what fixes it?
5. *(L25)* Items in a grid cell: what do percentage widths resolve against?
6. *(L24)* Why does a sticky sidebar not stick when it is a flex or grid item?
7. *(L26)* `auto-fill` vs `auto-fit`?

(Answers: 1. `minmax(auto, 1fr)`; `minmax(0, 1fr)` · 2. items, one item, the track set; `<align> <justify>` · 3. `flex: 1; min-height: 0` on the flex item (and `overflow: auto` on what scrolls) · 4. each nested grid has its own tracks; `grid-template-rows: subgrid` on cards spanning the parent's rows · 5. the grid area · 6. `align-self: stretch` makes it as tall as the row; use `align-self: start` · 7. `auto-fill` keeps empty tracks, `auto-fit` collapses them.)

---

## 1. Learning objectives

After this lesson you can:

1. Apply a decision framework to choose flex, grid, or a nesting of both, and justify the choice in terms of *who decides the sizes*.
2. Predict the practical differences: wrapped rows (ragged vs aligned columns), percentage resolution, overlap, auto-minimum behaviour.
3. Build the standard **application shell** (header, nav, main, optionally aside) with grid, and make the main area scroll correctly in every variant.
4. Build a **dashboard** on a 12-column grid with spans and row spans, and predict track and item sizes.
5. Combine them: grid for regions, flex for the rows of content inside each region, subgrid when children must share tracks.
6. Fix the classic failures: vertical blowout, non-sticking sticky, ragged wrap, overflowing cards, wrongly nested scroll.
7. Audit any container with `layoutCheck()` and say whether the right tool was used.

---

## 2. Context and motivation

Lessons 22–27 taught two layout engines. Real interfaces use both, usually several levels deep, and teams argue about which to reach for. The useful answer is not a preference but a method: ask who is in charge of sizes, whether lines must align, and what the container does when content changes.

For engineers using Angular Material, Tailwind, shadcn/ui, Chakra or CSS Modules: their layout primitives (`Stack`, `HStack`, `Grid`, `SimpleGrid`, `flex`, `grid-cols-*`) are these two engines under different names. Choosing the wrong one shows up as the symptoms measured in this lesson.

Browser status (checked in earlier lessons): flexbox gap is Baseline Widely available since 2023-10-26 (L22); CSS Grid since 2020-04-17 (L25); subgrid since 2026-03-15 (L27, web-features explorer). I did not re-check them today.

---

## 3. Conceptual explanation (mental model)

**Flex is content-out; grid is layout-in.**

- In **flex**, the items arrive with sizes (content or `flex-basis`), and the container distributes leftover space or shrinks them along one line. Each wrapped line is its own flex line and sizes itself.
- In **grid**, the container declares tracks first; items are placed into them and then sized to their areas. Rows and columns are shared by everything in the grid.

One-dimensional vs two-dimensional is the shorthand, but the deeper difference is **where the sizing authority lives**. If you want the content to decide (a row of buttons, tags, a toolbar), the authority belongs to the items: flex. If you want the layout to decide (a page shell, a gallery, a form), the authority belongs to the container's tracks: grid.

They compose: any grid item can be a flex container, any flex item can be a grid container, and the rules from L22–L27 apply independently at each level.

---

## 4. Technical explanation

### 4.1 A decision framework (engineering judgment)

Ask in this order and stop at the first decisive answer:

1. **Do rows and columns both matter, and must lines align across them?** (forms, galleries, dashboards, page shells, card internals) → **grid** (subgrid if the alignment crosses components).
2. **Do items overlap or layer in the same cell?** → **grid** (`grid-area: 1 / 1`).
3. **Is it a single row or column whose items should size from their content, with leftover space shared or pushed (toolbars, nav bars, chips, button groups, media objects)?** → **flex**.
4. **Do you need the "push" idiom** (`margin-inline-start: auto`), `flex-grow` ratios, or shrinking by weight? → **flex**.
5. **Does a wrapping set of items need aligned columns on every line, including a ragged last line?** → **grid** (`auto-fill`/`auto-fit`). If a ragged, stretched last line is acceptable, flex wrap is fine.
6. **Is it just centering one child?** → either; `display: grid; place-items: center` is the shortest.
7. **Still unsure?** Use grid for the outer structure and flex inside components; refactor when a symptom appears.

### 4.2 Measured differences

**Wrapped rows: independent lines vs shared columns.** Five items, container 700px. With flex (`flex: 1 1 200px`, wrap), the first line has three items at **233.33** each, the second line two items at **350** each (x = 0 and 350). With grid `repeat(auto-fit, minmax(200px, 1fr))`, all five items are **233.33** wide and the second row sits at x = 0 and 233.33, under the first row's columns. (L24 measured the same effect with varied content: second column at 85 vs 235 in flex rows and 133/133 in grid.)

**Percentages: container vs area.** In a 300px flex container, two items with `width: 50%` are **150** each (percentage of the flex container). In a 300px grid with tracks `100px 200px`, the same items are **50** and **100** (percentage of the grid area).

**Layering.** Two children with `grid-area: 1 / 1` share one cell: both start at the same x; the container's height is the taller child plus its margin (80 + 5 = **85** here). Flex has no equivalent without positioning.

**Automatic minimum and scroll containers (shell).** In both engines a **scroll container has an automatic minimum of 0**, but a plain content box does not:

| Shell rows | Main area | Main height (container 300px, header 50px) |
|---|---|---|
| `50px minmax(0, 1fr)` | `overflow: auto`, content 1500px | **250** |
| `50px 1fr` | `overflow: auto` | **250** (scroll container: minimum 0) |
| `50px 1fr` | no overflow, content 1500px | **1500** (the row grew; shell `scrollHeight` 1550) |
| `50px 1fr` | scroller is a *child* of main with `height: 100%` | **1500** (blowout again) |
| `50px minmax(0, 1fr)` | same child scroller | **250**, scroller `scrollHeight` 1500 |

So: put `overflow: auto` on the grid item itself, **or** use `minmax(0, 1fr)` when the scroller is deeper. Using both is the most robust. This is the grid twin of the flex scroll chain (`min-height: 0` on every ancestor, L24).

**Sticky.** In a scroller 150px tall, scrolled 200px: a `position: sticky; top: 0` aside that stretches (no height, `align-self: normal`) ended at **top −200**: it scrolled away because it is as tall as the row. With `align-self: start; height: 50px` it stayed at **top 0**. (An explicit `height` also stops the stretch, so either one solves it; `align-self: start` states the intent.)

### 4.3 The application shell

```css
.shell {
  display: grid;
  height: 100dvh;                                   /* or any definite height */
  grid-template-columns: 16rem minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas:
    "header header"
    "nav    main";
}
.shell > header { grid-area: header; }
.shell > nav    { grid-area: nav;    overflow: auto; }
.shell > main   { grid-area: main;   overflow: auto; }
```

Why each piece:

- `minmax(0, 1fr)` on the **column** stops wide tables/code in `main` from widening the shell (L26 blowout).
- `minmax(0, 1fr)` on the **row** plus `overflow: auto` makes `main` scroll instead of growing the row (table above).
- `height: 100dvh` gives the grid a definite height (I measured with a fixed pixel height); without a definite height the `fr` row is sized by content and nothing scrolls.
- `auto` header row = its content height.

Variants: add an `aside` column (`16rem minmax(0, 1fr) 18rem`), collapse nav on small screens by redefining `grid-template-areas` (L27 5), or make the header sticky by taking it out of the scroll area exactly as above (it is a separate row, so nothing needs `position: sticky`).

### 4.4 The dashboard

```css
.dash {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 20px;
  grid-auto-rows: minmax(100px, auto);
}
.w4 { grid-column: span 4; }  .w8 { grid-column: span 8; }
.w6 { grid-column: span 6; }  .tall { grid-row: span 2; }
```

Measured at 1200px width: a 12-column track is 81.67px; `span 4` items are **386.66** wide (4 × 81.67 + 3 × 20), `span 8` are **793.34**, `span 6` are about **590**. A `span 2` row item is **220** tall (2 × 100 + 20 gap). Rows are `minmax(100px, auto)`, so widgets keep a minimum height and grow with content.

Notes:

- Widgets are flex or grid containers themselves (header row, body, footer), with `min-width: 0` or `minmax(0, 1fr)` where they hold charts and tables.
- `grid-auto-flow: dense` can pack mixed spans but reorders visually (L26 4.7).
- For responsive behaviour, change the spans in media or container queries (L29–L31) or use `auto-fit` columns.

### 4.5 Combining the engines

- **Grid outside, flex inside:** the shell's `header` is a flex row (logo, nav, push-right actions); cards are flex columns with `margin-top: auto` pins.
- **Flex outside, grid inside:** a toolbar (flex) that contains a small icon grid.
- **Grid items that are grids:** independent tracks, unless you use `subgrid` (L27).
- **Same fixes, different spelling:** flex `min-width: 0` / `min-height: 0` ↔ grid `minmax(0, 1fr)`; flex `align-self: flex-start` ↔ grid `align-self: start`; flex `margin-inline-start: auto` ↔ grid auto margin inside a cell (it pushes within the cell, not across the row).

### 4.6 Symptom table

| Symptom | Likely cause | Fix |
|---|---|---|
| Page scrolls instead of `main` | `1fr` row with non-scrolling content | `minmax(0, 1fr)` plus `overflow: auto` (4.2) |
| Columns overflow with long content | `1fr` has automatic minimum | `minmax(0, 1fr)` or `min-width: 0` |
| Wrapped last row stretches (flex) | `flex-grow` on a partial line | grid `auto-fill` or a max width |
| Sticky sidebar scrolls away | stretched item | `align-self: start` |
| Cards' footers do not line up | independent nested grids | subgrid rows |
| Card grid overflows at 320px | `minmax(W, 1fr)` without `min()` | `min(100%, W)` (L26) |
| Item will not shrink | flex automatic minimum | `min-width: 0` (L23) |

### 4.7 Source classification

| Claim | Class | Basis |
|---|---|---|
| Wrap vs auto-fit second-line widths | Standard behaviour | measured |
| Percent resolution (container vs area) | Standard | measured |
| Scroll-container minimum 0 in grid rows | Standard | measured |
| Sticky and stretch | Standard | measured |
| 12-column numbers | Standard | measured |
| Decision framework | **Engineering judgment** | not a measurement |
| Container-query variants of the shell/dashboard | **Not measured here** | L29–L31 |
| Performance differences between flex and grid | **Not measured** | I make no claim |

---

## 5. Syntax and examples

```css
/* Toolbar (flex): content decides, push the last item */
.toolbar { display: flex; align-items: center; gap: .5rem; }
.toolbar .spacer { margin-inline-start: auto; }

/* Gallery (grid): layout decides */
.gallery { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); }

/* Media object inside a grid card (flex inside grid) */
.card   { display: grid; grid-template-rows: auto 1fr auto; }
.card > .meta { display: flex; gap: .5rem; align-items: center; }

/* Layered hero: image + text in the same cell */
.hero          { display: grid; }
.hero > *      { grid-area: 1 / 1; }
.hero > .text  { place-self: end start; padding: 1rem; }
```

---

## 6. Step-by-step behavior: why the shell main did not scroll

Setup: shell `height: 300px`, rows `50px 1fr`, `main` holds a 1500px child and has `overflow: visible`.

1. **Track sizing:** the `fr` row's floor is `auto`, i.e. the content's minimum contribution. For `main` (visible overflow) that is 1500.
2. **Result:** the row becomes 1500 (measured), the shell overflows (`scrollHeight` 1550), and the *page* scrolls.
3. **Fix 1:** `main { overflow: auto }`. A scroll container's automatic minimum is 0 (measured: 250), so the `fr` row fits the leftover 250 and the contents scroll inside `main`.
4. **Fix 2:** if the scroller is a child of `main` (case D), `main` itself still has visible overflow, so its contribution is 1500 → blowout. Use `minmax(0, 1fr)` on the row (case E: 250, the child scrolls).
5. **Robust version:** `minmax(0, 1fr)` row **and** `overflow: auto` on whichever element should scroll.

---

## 7. Visual demonstration: the playground and the layout audit

Save as `flex-vs-grid-playground.html` and open it. It prints PASS/FAIL per check and `14 / 14` at the end.

```html
<!doctype html>
<meta charset="utf-8">
<title>L28 flex vs grid playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  .box { background: #eef; outline: 2px solid #444; margin: 0 0 6px; }
  .box > div, .box > aside { background: #9bd; outline: 1px solid #035; }
  .shell { display: grid; width: 500px; height: 300px; grid-template-columns: 100px minmax(0, 1fr); grid-template-areas: "h h" "n m"; background: #eef; outline: 2px solid #444; margin: 0 0 6px; }
  .shell > div { background: #9bd; outline: 1px solid #035; }
  h3 { margin: 14px 0 4px; font-size: 14px; }
  #pass { font-weight: 700; }
</style>

<h3>1 · five items, <code>flex: 1 1 200px</code> wrapping (700px) vs <code>repeat(auto-fit, minmax(200px, 1fr))</code></h3>
<div class="box" id="fw" style="display:flex; flex-wrap:wrap; width:700px"><div style="flex:1 1 200px; height:20px"></div><div style="flex:1 1 200px; height:20px"></div><div style="flex:1 1 200px; height:20px"></div><div style="flex:1 1 200px; height:20px"></div><div style="flex:1 1 200px; height:20px"></div></div>
<div class="box" id="gf" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); width:700px"><div style="height:20px"></div><div style="height:20px"></div><div style="height:20px"></div><div style="height:20px"></div><div style="height:20px"></div></div>

<h3>2 · percentages: flex item <code>width:50%</code> in a 300px flex container (container), grid item in tracks 100px / 200px (area)</h3>
<div class="box" id="fp" style="display:flex; width:300px"><div style="width:50%; height:10px"></div><div style="width:50%; height:10px"></div></div>
<div class="box" id="gp" style="display:grid; width:300px; grid-template-columns:100px 200px"><div style="width:50%; height:10px"></div><div style="width:50%; height:10px"></div></div>

<h3>3 · application shell, 500 × 300, header 50px, main content 1500px tall</h3>
<h3>A · <code>50px minmax(0,1fr)</code>, main scrolls (<code>overflow:auto</code>)</h3>
<div class="shell" id="sa" style="grid-template-rows:50px minmax(0,1fr)"><div style="grid-area:h">header</div><div style="grid-area:n">nav</div><div id="ma" style="grid-area:m;overflow:auto"><div style='height:1500px'></div></div></div><h3>B · <code>50px 1fr</code>, main scrolls: a scroll container has automatic minimum 0</h3>
<div class="shell" id="sb" style="grid-template-rows:50px 1fr"><div style="grid-area:h">header</div><div style="grid-area:n">nav</div><div id="mb" style="grid-area:m;overflow:auto"><div style='height:1500px'></div></div></div><h3>C · <code>50px 1fr</code>, main does not scroll: the row grows to content (the grid blowout, vertical)</h3>
<div class="shell" id="sc" style="grid-template-rows:50px 1fr"><div style="grid-area:h">header</div><div style="grid-area:n">nav</div><div id="mc" style="grid-area:m;"><div style='height:1500px'></div></div></div><h3>D · <code>50px 1fr</code>, scroller is a <em>child</em> of main: blowout again</h3>
<div class="shell" id="sd" style="grid-template-rows:50px 1fr"><div style="grid-area:h">header</div><div style="grid-area:n">nav</div><div id="md" style="grid-area:m;"><div style='overflow:auto;height:100%'><div style='height:1500px'></div></div></div></div><h3>E · <code>50px minmax(0,1fr)</code>, scroller is a child of main: it scrolls</h3>
<div class="shell" id="se" style="grid-template-rows:50px minmax(0,1fr)"><div style="grid-area:h">header</div><div style="grid-area:n">nav</div><div id="me" style="grid-area:m;"><div style='overflow:auto;height:100%'><div style='height:1500px'></div></div></div></div>

<h3>4 · sticky aside in a grid inside a scroller (scrolled 200px): stretched vs <code>align-self:start</code></h3>
<div id="sn" style="width:300px; height:150px; overflow:auto; background:#eee"><div style="display:grid; grid-template-columns:100px 1fr"><aside id="an" style="position:sticky; top:0; background:#c99"></aside><div style="height:600px"></div></div></div>
<div id="ss" style="width:300px; height:150px; overflow:auto; background:#eee; margin-top:6px"><div style="display:grid; grid-template-columns:100px 1fr"><aside id="as" style="position:sticky; top:0; align-self:start; height:50px; background:#c99"></aside><div style="height:600px"></div></div></div>

<h3>5 · layering in one cell: both children <code>grid-area: 1 / 1</code> (heights 50 and 80 + 5px top margin)</h3>
<div class="box" id="st" style="display:grid; width:200px"><div style="grid-area:1/1; height:50px"></div><div style="grid-area:1/1; height:80px; width:100px; margin-top:5px"></div></div>

<h3>6 · 12-column dashboard, 1200px, gap 20px, rows <code>minmax(100px, auto)</code></h3>
<div class="box" id="db" style="display:grid; width:1200px; grid-template-columns:repeat(12, minmax(0, 1fr)); gap:20px; grid-auto-rows:minmax(100px, auto)">
  <div style="grid-column:span 4"></div><div style="grid-column:span 8"></div><div style="grid-column:span 6"></div><div style="grid-column:span 6; grid-row:span 2"></div><div style="grid-column:span 6"></div>
</div>

<p id="pass">running checks…</p>
<script>
  const $ = id => document.getElementById(id);
  const rect = (e, root) => { const r = e.getBoundingClientRect(), c = root.getBoundingClientRect(); return [r.left - c.left, r.top - c.top, r.width, r.height].map(v => +v.toFixed(2)); };
  const kids = id => [...$(id).children].map(e => rect(e, $(id)));
  const near = (a, b, t = 0.05) => Math.abs(a - b) < t;
  const mainH = k => $('m' + k).getBoundingClientRect().height;
  const topInScroller = (sc, el) => { $(sc).scrollTop = 200; return $(el).getBoundingClientRect().top - $(sc).getBoundingClientRect().top; };
  const checks = [
    ['1a flex wrap: second row items are 350 wide (ragged columns)', () => { const k = kids('fw'); return near(k[0][2], 233.33, 0.02) && near(k[3][2], 350) && near(k[4][0], 350); }],
    ['1b grid auto-fit: second row keeps the 233.33 columns', () => { const k = kids('gf'); return near(k[3][2], 233.33, 0.02) && near(k[3][0], 0) && near(k[4][0], 233.33, 0.02); }],
    ['2a flex 50% = 150 each (of the container)', () => { const k = kids('fp'); return k[0][2] === 150 && k[1][2] === 150; }],
    ['2b grid 50% = 50 and 100 (of the area)', () => { const k = kids('gp'); return k[0][2] === 50 && k[1][2] === 100; }],
    ['3a minmax(0,1fr) + scrolling main: main 250', () => mainH('a') === 250],
    ['3b 1fr + scrolling main: still 250 (scroll containers have minimum 0)', () => mainH('b') === 250],
    ['3c 1fr + non-scrolling main: row grows to 1500', () => mainH('c') === 1500 && $('sc').scrollHeight === 1550],
    ['3d 1fr + inner scroller: row grows to 1500', () => mainH('d') === 1500],
    ['3e minmax(0,1fr) + inner scroller: main 250, scroller scrolls', () => mainH('e') === 250 && $('m' + 'e').firstElementChild.scrollHeight === 1500],
    ['4a stretched sticky aside scrolls away (top -200)', () => topInScroller('sn', 'an') === -200],
    ['4b align-self:start sticky aside stays at 0', () => topInScroller('ss', 'as') === 0],
    ['5 layering: both children at the same origin; container height 85', () => { const k = kids('st'); return k[0][0] === 0 && k[1][0] === 0 && $('st').getBoundingClientRect().height === 85; }],
    ['6a 12-col: span 4 = 386.67, span 8 = 793.33', () => { const k = kids('db'); return near(k[0][2], 386.67, 0.02) && near(k[1][2], 793.33, 0.02); }],
    ['6b row span 2 = 2 x 100 + 20 = 220', () => kids('db')[3][3] === 220],
  ];
  let ok = 0;
  checks.forEach(([n, f]) => { let r = false; try { r = f(); } catch (e) {} ok += r; console.log(r ? 'PASS' : 'FAIL', n); });
  $('pass').textContent = ok + ' / ' + checks.length + ' checks pass';
  console.log(ok + ' / ' + checks.length);
</script>
```

`layoutCheck($0)` groups the children by line, prints each line's x/width pairs, and warns when later flex lines do not share the first line's column edges, or when the container scrolls horizontally. Measured: on the playground's flex-wrap row it printed the "lines size themselves independently" warning; on the grid it printed none.

```js
function layoutCheck(c) {
  const cs = getComputedStyle(c), kind = cs.display;
  const cr = c.getBoundingClientRect();
  const rows = new Map();
  [...c.children].forEach(e => { const r = e.getBoundingClientRect(), key = Math.round(r.top - cr.top);
    (rows.get(key) ?? rows.set(key, []).get(key)).push([+(r.left - cr.left).toFixed(1), +r.width.toFixed(1)]); });
  const lines = [...rows.values()];
  console.log(kind, kind.includes('flex') ? { wrap: cs.flexWrap, direction: cs.flexDirection, gap: cs.gap } : { columns: cs.gridTemplateColumns, rows: cs.gridTemplateRows, gap: cs.gap });
  console.table(lines.map((l, i) => ({ line: i, items: l.length, 'x/width': l.map(p => p.join('+')).join('  ') })));
  if (kind.includes('flex') && lines.length > 1) {
    const edges = l => l.map(p => p[0]).join();
    const first = edges(lines[0]);
    if (lines.some(l => l.length > 1 && !edges(l).split(',').every(x => first.split(',').includes(x))))
      console.warn('Items in later lines do not share the first line\'s column edges: the lines size themselves independently. If columns must align, use grid.');
  }
  if (c.scrollWidth > c.clientWidth + 0.5) console.warn('Container scrolls horizontally by', c.scrollWidth - c.clientWidth, 'px: look for a track or flex minimum (L23, L26).');
}
```

Combine with `gridReport()` (L25), `trackAudit()` (L26), `areaReport()` (L27) and `flexAudit()` (L24).

---

## 8. Real-world applications

- **SaaS shell:** grid shell (header/nav/main), flex header content, scrolling main.
- **Dashboards and admin tables:** 12-column grid, widgets as flex/grid cards, `minmax(0, 1fr)` everywhere content is unbounded.
- **Marketing pages:** grid for sections and galleries, flex for button rows and logos.
- **Forms:** grid for label/field alignment, flex for inline groups (input + button).
- **Mobile layouts:** one-column grids with `auto` rows; flex for tab bars.
- **Component libraries:** a `Stack` is flex with `gap`; a `Grid`/`SimpleGrid` is grid with `repeat(auto-fit, minmax(…))`.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| All flex | one mental model, great for rows | columns drift across lines; 2D shells need nested flex and fragile heights |
| All grid | explicit structure | verbose for simple rows; content-driven distribution is harder |
| Grid + flex (recommended default) | each engine where it fits | two sets of fixes to remember |
| Floats/tables/positioning | legacy or special cases | more hacks (L16, L19) |
| JS layout | rarely needed | complexity, resize handling |

---

## 10. Common mistakes and misconceptions

1. **"Grid replaced flex."** They solve different problems; most interfaces use both.
2. **Using flex wrap for galleries** and fighting ragged last rows.
3. **Using `1fr` rows without a definite container height** (the shell never scrolls).
4. **Putting `overflow` on the wrong element** (a child scroller inside a plain `1fr` row).
5. **Forgetting `minmax(0, 1fr)`** for content columns.
6. **Using margins for gaps** instead of `gap`.
7. **Percentages in grid** assuming container-relative values.
8. **Sticky sidebars that stretch.**
9. **Deep nesting of flex containers** to fake a grid.
10. **Assuming performance differences** without measuring.

---

## 11. Debugging techniques

1. Run `layoutCheck($0)` on the container: line structure, ragged columns, horizontal overflow.
2. Toggle the Flex/Grid overlays in DevTools.
3. For a non-scrolling main, walk up from the scroller and check every ancestor row/column (`minmax(0, 1fr)`, `overflow`, `min-height: 0`).
4. Compare computed `gridTemplateRows` (used sizes) with the container height: a row larger than expected is a content floor.
5. For sticky: check `align-self`, the ancestors' overflow, and whether the item is as tall as its area.
6. Reduce: remove children until the symptom disappears, then add back.

---

## 12. Best practices

- Grid for structure and two-dimensional alignment; flex for one-dimensional content rows.
- Give the app shell a definite height (`100dvh`) and `minmax(0, 1fr)` rows/columns.
- Put `overflow: auto` on the element that should scroll.
- Use `gap`, `place-items`, `minmax()` and `auto-fit` in preference to margins and magic numbers.
- Use subgrid when alignment must cross component boundaries.
- Keep DOM order meaningful; do not rely on areas or `order` for reading order.
- Document the layout in the component (which element scrolls, which tracks are fluid).

---

## 13. Exercises

Predict first, then check. E1–E9 were measured in Chrome 153. E10 is a design judgment: there is no single measured answer.

**E1.** Five items, `flex: 1 1 200px`, wrap, in 700px. Then `repeat(auto-fit, minmax(200px, 1fr))`. Item widths on the second line?
<details markdown="1"><summary>Answer</summary>Flex: two items at 350 (x = 0, 350). Grid: two items at 233.33 (x = 0, 233.33).</details>

**E2.** `width: 50%` on two items: in a 300px flex container; in a 300px grid with tracks `100px 200px`. Widths?
<details markdown="1"><summary>Answer</summary>Flex: 150 and 150. Grid: 50 and 100.</details>

**E3.** Shell 300px tall, rows `50px minmax(0, 1fr)`, main with `overflow: auto` holding 1500px of content. Main height? Same with `50px 1fr`?
<details markdown="1"><summary>Answer</summary>250 and 250 (a scroll container has automatic minimum 0).</details>

**E4.** Same `50px 1fr`, but main has no overflow. Main height and the shell's `scrollHeight`?
<details markdown="1"><summary>Answer</summary>1500 and 1550.</details>

**E5.** Rows `50px 1fr`, with a child scroller (`height: 100%`) inside a plain main: main height? With `minmax(0, 1fr)`?
<details markdown="1"><summary>Answer</summary>1500 (blowout). With `minmax(0, 1fr)`: 250, and the child scroller's `scrollHeight` is 1500.</details>

**E6.** A sticky aside (`top: 0`) in a grid inside a 150px scroller scrolled by 200. Its top when it stretches with no height; with `align-self: start; height: 50px`?
<details markdown="1"><summary>Answer</summary>−200 (scrolled away) and 0 (stuck).</details>

**E7.** Two children with `grid-area: 1 / 1`, heights 50 and 80 (the second has `margin-top: 5px`). Container height?
<details markdown="1"><summary>Answer</summary>85. Both children start at x = 0.</details>

**E8.** 1200px, `repeat(12, minmax(0, 1fr))`, gap 20. Width of a `span 4` and a `span 8` item?
<details markdown="1"><summary>Answer</summary>386.66 and 793.34 (the 12 tracks are 81.67 each).</details>

**E9.** Same grid, `grid-auto-rows: minmax(100px, auto)`, an item with `grid-row: span 2`. Its height?
<details markdown="1"><summary>Answer</summary>220 (2 × 100 + 20).</details>

**E10 (judgment).** Pick flex, grid or both and say why: (a) a row of filter chips; (b) a product gallery that must align on every row; (c) a navbar with a right-aligned avatar; (d) a form with labels and fields; (e) an admin shell.
<details markdown="1"><summary>Suggested answer</summary>(a) flex wrap (content-sized chips; ragged last line is fine). (b) grid `auto-fit`. (c) flex with `margin-inline-start: auto`. (d) grid (shared label column; subgrid if groups are components). (e) grid for the shell, flex inside header/cards. These follow the framework in 4.1; other reasonable answers exist if you can state which sizing authority you chose.</details>

---

## 14. Active recall (without looking)

1. Complete: flex is ____-out, grid is ____-in. What does that mean for sizing authority?
2. Give three signals that point to grid and three that point to flex.
3. What happens to the second line of a wrapping flex row, and how does grid differ?
4. What do percentages resolve against in flex vs grid?
5. List three ways to make the shell's `main` scroll, and say which is most robust.
6. Why does `1fr` fail to scroll when the scroller is a child?
7. Why does a sticky sidebar need `align-self: start`?
8. How do you layer two children in one cell?
9. How are flex `min-width: 0` and grid `minmax(0, 1fr)` related?

---

## 15. Interview preparation

1. **Flex vs grid: how do you choose?** Who decides sizes: items (flex) or tracks (grid); whether lines align across rows and columns; one vs two dimensions; combine them.
2. **How do you build an app shell where only the content scrolls?** Grid with a definite height, `auto minmax(0, 1fr)` rows, `minmax(0, 1fr)` main column, `overflow: auto` on main.
3. **Why does my grid page scroll instead of the main area?** The `1fr` row has an automatic minimum equal to content; fix with `minmax(0, 1fr)` and/or `overflow` on the item.
4. **How do you make a card gallery with aligned columns on every row?** `repeat(auto-fit, minmax(min(100%, W), 1fr))`; flex wrap sizes lines independently.
5. **When is nesting grid inside grid wrong?** When the children must align with the outer tracks: use subgrid.
6. **How would you implement a 12-column dashboard?** `repeat(12, minmax(0, 1fr))`, `gap`, spans, `grid-auto-rows: minmax(h, auto)`.
7. **What breaks sticky in grids?** Stretching to the row's height, overflow ancestors, no inset.
8. **Would you pick flex or grid for performance?** I would not decide on performance without measuring; I did not measure it.

---

## 16. Key takeaways

- **Flex: content-out, one dimension; grid: layout-in, two dimensions.**
- Wrapped flex lines size themselves (350/350 vs 233.33 columns); grid keeps shared columns.
- Percentages: flex resolves against the container; grid against the **area**.
- In the shell, `minmax(0, 1fr)` plus `overflow: auto` on the scroller; a scroll container has minimum 0, plain content does not.
- Sticky items need `align-self: start` (or a height) in flex/grid.
- Layering uses one cell (`grid-area: 1 / 1`).
- Dashboards: `repeat(12, minmax(0, 1fr))`, spans, `grid-auto-rows: minmax(h, auto)`.
- Use grid for regions, flex for content rows, subgrid for cross-component alignment.
- The framework is judgment; the numbers are measurements.

---

## 17. References

- MDN: [Relationship of grid layout to other layout methods](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Relationship_of_grid_layout_with_other_layout_methods), [Realizing common layouts using grid](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Realizing_common_layouts_using_grid_layout), [Basic concepts of flexbox](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Basic_concepts_of_flexbox), [`minmax()`](https://developer.mozilla.org/en-US/docs/Web/CSS/minmax), [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position#sticky_positioning).
- Specifications: [CSS Grid Layout Module Level 1](https://www.w3.org/TR/css-grid-1/), [CSS Flexible Box Layout Module Level 1](https://www.w3.org/TR/css-flexbox-1/).
- Baseline status: [web-features explorer: grid](https://web-platform-dx.github.io/web-features-explorer/features/grid), [subgrid](https://web-platform-dx.github.io/web-features-explorer/features/subgrid).

*Say `next` for Review R04 — Layout Systems (Lessons 22–28).*
