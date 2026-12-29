---
layout: default
title: "Lesson 59 — Data Tables and Forms"
---
# Lesson 59 — Data Tables and Forms

> Module 24 — Advanced patterns and real-world interface engineering · Lesson 2 of 4 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 58](58_app_shell_navigation.md) · Next: Lesson 60 — Dialogs, Menus, Tabs, Accordions, Tooltips *(say `next`)*

**Prerequisites:** [Lesson 58](58_app_shell_navigation.md) (required). Relevant: [Lesson 40](40_form_controls.md) (control styling, validation states), [Lesson 41](41_sizing_algorithms.md) (automatic minimum sizes), [Lesson 27](27_grid_areas_alignment_subgrid.md) (subgrid), [Lesson 19](19_positioning.md) (sticky), [Lesson 42](42_aspect_ratio_scroll_snap.md) (scroll padding), [Lesson 20](20_stacking_contexts.md) (stacking).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, 15px classic scrollbars), 2026-11-27. **In the page:** the playground in section 7 passes 16/16. It was mutation-tested with 34 deliberate breakages: 27 make at least one check fail, 6 make the page throw before it prints a total (counted as detected, listed below), and 1 is a weaker-assertion mutation that cannot fail on these data (see the end of this note). **Outside the page** (Playwright, once): a screenshot pixel test of sticky header borders with `border-collapse: separate` and `collapse`. **Not measured:** Safari and Firefox, touch, screen readers, large tables (thousands of rows, performance), virtualised tables, `contain` and `content-visibility` on rows (Lesson 51 covers them in general), print styles, right-to-left tables, native `<select>` rendering and the new customisable select. One check depends on an installed font and reports itself as skipped where the font is absent.
>
> **What went wrong, kept in view.** (1) The first mutation round left a real survivor: replacing the sticky header by `position: relative` in the invalid-field test still passed, because the test only looked at where the field landed, not at what covered it. The check now reads the element at that point (`HEADER` without scroll padding, `INPUT` with it). (2) Tabular figures did not work in the default font: in this environment `Arial` resolves to a substitute whose digits are proportional and which has no `tnum` feature, so `font-variant-numeric: tabular-nums` changed nothing (1111 stayed 32px against 35.6px for 8888). I then tried eight installed families: Fira Sans and Bitter equalised, DM Sans did not, Carlito, Cardo, Caladea and DejaVu Sans were already equal. The playground check therefore uses Fira Sans and skips itself if it is missing; the result is a statement about the *font file*, not about CSS. (3) The six "throwing" mutants are ones that delete a variant my checks index by name, so the page stops with an error instead of printing a total; I did not rewrite them to print a failing check. (4) The seventh, which loosened `a.w < 20` to `a.w < 200`, is not a defect of the checks: with these data the cell is 10.9px wide either way.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L58)* Why does a sticky grid item need `align-self: start`?
2. *(L58)* Why does `overflow-x: hidden` on an ancestor break sticky, and what replaces it?
3. *(L40)* At page load, does a required empty input match `:invalid`? `:user-invalid`? What makes the second match?
4. *(L41)* What is the automatic minimum size of a grid or flex item, and how do you remove it?
5. *(L27)* What does `subgrid` let a row of a form share with its parent grid?
6. *(L42)* What does `scroll-padding-top` change?

(Answers: 1. a stretched item is as tall as its row, so it has no room to move · 2. `hidden` creates a scroll container that the sticky element sticks to; `overflow: clip` clips without one · 3. yes; no; a user interaction such as a submit attempt · 4. its min-content size; set `min-width: 0` (or `overflow` other than `visible`) · 5. its column tracks · 6. the offset used when an element is scrolled into view)

---

## 1. Learning objectives

By the end you can:

- Choose between automatic and fixed table layout and say what each does to column widths.
- Build a table with a sticky header, a sticky first column and a correct corner cell, and explain what breaks each.
- Contain a wide table so the page does not scroll sideways.
- Lay out forms with aligned labels (subgrid), inputs that do not blow out their tracks, and fieldsets that shrink.
- Show validation messages with `:has()` and `:user-invalid` without showing them at load, and keep the invalid field visible under a sticky header.

---

## 2. Context and motivation

Tables and forms are where most business interfaces spend their time, and where the layout algorithms you have studied produce the most surprises: table layout is a third algorithm besides block and flex/grid; form controls are replaced-like elements with intrinsic sizes and their own font defaults; and both usually sit inside the scrolling shell of Lesson 58, so sticky and overflow rules interact.

This lesson measures the common problems in Chrome and gives each a mechanical cause: a table that ignores your widths, a header that does not stick or loses its border, a corner cell hidden by a column, an input that stretches its grid track, a label column that does not line up, a fieldset that overflows, an error message that shows too early, and a submit that scrolls the invalid field under the header.

---

## 3. Conceptual explanation (mental model)

| Component | Who decides the size | Typical failure |
|---|---|---|
| Table (`table-layout: auto`) | content: the browser negotiates column widths from every cell | a long token takes the whole table |
| Table (`table-layout: fixed`) | the first row and the table width | content overflows its column |
| Sticky cell | a scroll container ancestor and an inset | corner and borders |
| Input, select, textarea | intrinsic size, `width`, font defaults | blows out a `1fr` track |
| Fieldset | `min-width: min-content` by default | overflows narrow flex/grid parents |
| Error message | CSS state pseudo-classes (`:user-invalid`) plus `:has()` | shows at load or never |

Two ideas carry most of the lesson: **the automatic minimum size** (Lesson 41) is why inputs and fieldsets refuse to shrink, and **sticky needs a scroll container and stacking order** (Lessons 19, 20, 58) is why headers, columns and corners misbehave.

---

## 4. Technical explanation

### 4.1 Table layout: auto against fixed (measured)

A 400px table with two columns, first row `short | short`, second row `x | a very long unbreakable token…`:

| `table-layout` | Column widths | Why |
|---|---|---|
| `auto` | 35.6 and 364.4 | the browser sizes columns from the content of **all** rows |
| `fixed` | 200 and 200 | only the table width and the first row's widths count; the long token overflows its cell |

(check 1). Fixed layout is faster to compute and predictable (the widths you set on the first row or on `<col>` decide), at the price of overflowing content, which you then handle with `overflow-wrap`, `text-overflow: ellipsis` or clipping. Automatic layout is the default and the right choice when content decides.

### 4.2 Sticky headers, columns and the corner (measured)

- **Header cells.** `th { position: sticky; top: 0 }` inside a wrapper with `overflow: auto` and a fixed height pinned at y = 0 after scrolling 300px while the first body row moved up (check 2). `position: sticky` on the `<thead>` element itself also pinned in Chrome 153 (check 3); I did not test other engines, so cell-level sticky is the safer habit.
- **The corner.** With a sticky first column *and* a sticky header, the top-left cell has both insets. After scrolling both ways the corner was at (0, 0) but, **without `z-index`, a later sticky body cell painted over it** (the element at that point was a `TD`); with `z-index: 2` the corner was on top (check 4). All sticky cells are positioned, so they paint in tree order: body cells come after header cells. Give header cells a z-index above body cells and the corner one above both.
- **Backgrounds.** Sticky cells need an opaque background, or content scrolls visibly through them (a general property of sticky, not measured separately).
- **Borders with `border-collapse: collapse` (measured outside the page).** A header with a 4px red bottom border: with `border-collapse: separate` the red border stayed visible below the pinned header after scrolling (4 red pixel rows); with `collapse` there were **0** red rows, i.e. the border belongs to the table grid and scrolls away. If you need a visible border under a sticky header, use `separate` with `border-spacing: 0` and put the border on the cells, or draw it with `box-shadow` or a pseudo-element. Screenshot pixel test, one run.

### 4.3 Overflow: contain the table, not the page (measured)

A 900px table in a 500px page: **inside** a wrapper with `overflow-x: auto` the document stayed 500 wide and the wrapper scrolled (scroll width 900, client width 500); **bare**, the whole document became 900 wide (check 5). In a shell (Lesson 58) the wrapper is `main` or a dedicated region; give it a name for assistive technology (`role="region"` with a label and `tabindex="0"` is the usual advice; not tested here).

### 4.4 `display: block` on a table (measured)

Putting `display: block; overflow: auto; width: 300px` on the `<table>` itself seems a shortcut to scroll it. The table box became 300px wide, but its two cells stayed at their content widths (about 11px each) instead of sharing the 300px: the rows live in an anonymous table that is only as wide as its content (check 6). Use a wrapper element instead.

### 4.5 Numbers: tabular figures (measured, font-dependent)

`font-variant-numeric: tabular-nums` asks the font for tabular figures; it only works if the font **has** them. With Fira Sans, `1111` was 27px and `8888` 35.3px by default, and both 35.8px with `tabular-nums` (check 7). Other fonts here were already tabular by default (Carlito, Cardo, Caladea, DejaVu Sans) and DM Sans kept proportional digits even with the property. For a numeric column also right-align (`text-align: end`) and keep the same number of decimals. The check skips itself where Fira Sans is not installed.

### 4.6 Form controls in grid and flex (measured)

- **Blow-out.** An `<input>` in the first of two `1fr` columns of a 240px grid made the track 185px instead of 120, because the input's intrinsic width is its minimum size; `min-width: 0; width: 100%` brought it back to 120 (check 8). The same rule applies to flex items.
- **Box model.** With the universal `*{box-sizing: border-box}` rule, `width: 100%` plus padding and border on an input measured exactly the container (800); with `content-box` forced it was 824 (checks 9 and 10). Chrome 153's default for these controls was `border-box` for `input`, `select` and `textarea` in my first probe; it is cheap and safer to state the rule yourself.
- **Fonts.** Controls do not inherit the page font: in a 20px page an input and a button were 13.3333px, and `font: inherit` made the input 20px (check 15).
- **Labels that line up.** Rows each with their own `max-content 1fr` grid put the inputs at x = 43, 101 and 46 (the label widths differ); rows that use `grid-template-columns: subgrid` under one parent grid put all three at x = 101 (check 11). Subgrid is the answer to "align the label column across independent rows".
- **Fieldset.** `fieldset` has `min-width: min-content` by default: with a 400px input it was 428px wide in a 200px flex container; `min-width: 0` made it 200 (check 14).
- **Auto-growing textarea.** `field-sizing: content` grew a one-row textarea from 20px to 100px for five lines; the default one stayed at 20px (check 13). Supported in this Chrome; not checked elsewhere.

### 4.7 Validation messages with `:has()` (measured)

`.field:has(:user-invalid) .err { display: block }` kept the message hidden until the form was submitted (`requestSubmit()`), then showed it; the same rule with `:invalid` showed the message at load, before the user did anything (check 12). This is the Lesson 40 behaviour applied to the field wrapper: the message belongs to the field, the state comes from the control, and `:has()` connects them.

### 4.8 Submit, focus and the sticky header (measured)

With an invalid required field above the viewport and a 60px sticky header, `requestSubmit()` focused the field and scrolled it to y = 0 — the element at that point was the **header**, so the field was hidden; with `html { scroll-padding-top: 60px }` it landed at y = 60 and the element at that point was the input (check 16). The same variable used for the header height should drive `scroll-padding-top` (Lesson 58).

### 4.9 What this lesson cannot tell you

- Performance of very large tables and whether `content-visibility` or virtualisation is needed (Lesson 51).
- Other engines, including their sticky behaviour on `thead`.
- Accessibility semantics of tables (headers, scope, captions) and of error messages (live regions, `aria-describedby`): CSS cannot supply them.
- Native `<select>` and date inputs, whose rendering varies by platform.
- Print layouts and repeated table headers on each page.

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| `auto` vs `fixed` column widths | Standard (CSS 2.1 table layout), measured | Check 1 |
| Sticky `th`, `thead` | Standard for cells; `thead` is implementation behaviour (Chrome 153) | Checks 2, 3 |
| Corner cell stacking and `z-index` | Standard (paint order of positioned boxes), measured | Check 4 |
| Border lost under `border-collapse: collapse` | Implementation behaviour (Chrome 153), measured outside the page | Section 4.2 |
| Wrapper contains a wide table | Standard, measured | Check 5 |
| `display: block` on a table | Standard (anonymous boxes), measured | Check 6 |
| `tabular-nums` needs a font feature | Font-dependent, measured with installed fonts | Check 7 |
| Input and fieldset minimum sizes, `min-width: 0` | Standard (automatic minimum size), measured | Checks 8, 14 |
| Default `box-sizing` of controls; font defaults | Implementation behaviour (Chrome 153), measured | Checks 9, 10, 15 |
| Subgrid aligns labels | Standard, measured | Check 11 |
| `:has(:user-invalid)` message timing | Standard, measured | Check 12 |
| `field-sizing: content` | Implementation behaviour (Chrome 153), measured | Check 13 |
| Submit scrolls the invalid field; `scroll-padding-top` | Implementation behaviour plus standard, measured | Check 16 |
| Other engines, performance, accessibility, print | Not measured | Section 4.9 |

---

## 5. Syntax and examples

```css
/* table that scrolls inside its wrapper, with a pinned header and first column */
.table-wrap { overflow: auto; max-height: 60vh; }
.table-wrap table { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; }
.table-wrap thead th { position: sticky; top: 0; z-index: 2; background: var(--surface); border-bottom: 1px solid var(--line); }
.table-wrap tbody th, .table-wrap tbody td:first-child { position: sticky; left: 0; z-index: 1; background: var(--surface); }
.table-wrap thead th:first-child { left: 0; z-index: 3; }   /* the corner */
td.num { text-align: end; font-variant-numeric: tabular-nums; }
```

```css
/* form */
:where(input, select, textarea, button) { font: inherit; box-sizing: border-box; }
.form { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 12px 16px; }
.field { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
.field input, .field select, .field textarea { min-width: 0; width: 100%; }
fieldset { min-width: 0; }
.error { display: none; color: var(--danger); grid-column: 2; }
.field:has(:user-invalid) .error { display: block; }
textarea { field-sizing: content; }
:root { --header-h: 56px; scroll-padding-top: var(--header-h); }
```

---

## 6. Step-by-step behaviour: "my sticky header hides behind the first column"

1. The header cells and the first-column cells are all `position: sticky`; none has a `z-index`.
2. Positioned elements without a z-index are painted in tree order, so later siblings are on top: body cells (in `tbody`) come after header cells (in `thead`).
3. Scrolling both ways, the first-column cells slide **under the header** only where they overlap vertically, but at the corner a body cell is painted over the corner cell.
4. Give header cells `z-index: 2`, first-column cells `z-index: 1`, and the corner `z-index: 3` so the order is corner, header, column, body.
5. Give every sticky cell an opaque background, or content shows through.
6. If you use `border-collapse: collapse`, the header's bottom border does not travel with it; switch to `separate` and `border-spacing: 0`.

---

## 7. Visual demonstration: the playground and the outside-the-page probe

### 7.1 Playground

Save as `play.html` and open it in Chrome. It builds every table and form scenario in an iframe of known size and reads rectangles, computed styles and the element at a point. Check 7 depends on an installed font and says so when it is skipped.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L59 Tables and forms playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: tables and forms executed in Chrome inside iframes of known size: <code>table-layout</code>, sticky header cells, the sticky corner cell and its stacking, overflow wrappers, <code>display: block</code> on a table, tabular figures (conditional on installed fonts), inputs in grid tracks, fieldset <code>min-width</code>, subgrid label alignment, <code>:has(:user-invalid)</code> error messages, <code>field-sizing</code> and scrolling to an invalid field under a sticky header. The border-collapse and sticky border behaviour was measured outside the page.</p>
<div id="out"></div><div id="sum">running…</div>
<script>

  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail === undefined ? '' : JSON.stringify(detail)}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
    let uid = 0;
  // a shadow-root scene: returns the root so audits can run on it
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const scene = async (html, fn, hostCss = '', width = 600) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:' + width + 'px;font:16px Arial;' + hostCss; document.body.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style data-scene>*{box-sizing:border-box;margin:0}</style>' + html;
    try { return await fn(root); } finally { host.remove(); }
  };



  // ================= helpers (course tooling) =================
  const fr = async (html, css = '', w = 800, h = 600) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;font:16px/1.25 Arial}${css}</style>${html}`;
    document.body.append(f); await new Promise((r) => (f.onload = r)); await frames(2);
    const d = f.contentDocument, w2 = f.contentWindow; const rnd = (n) => Math.round(n * 10) / 10;
    return { d, w: w2, $: (s) => d.querySelector(s), r: (s) => { const b = d.querySelector(s).getBoundingClientRect(); return { x: rnd(b.x), y: rnd(b.y), w: rnd(b.width), h: rnd(b.height) }; }, cs: (s, p) => w2.getComputedStyle(d.querySelector(s))[p], done: () => f.remove() };
  };
  const rows = (n, cols = 2) => Array.from({ length: n }, (_, i) => `<tr>${Array.from({ length: cols }, (_, j) => `<td>r${i}c${j}</td>`).join('')}</tr>`).join('');
  const para = (n) => Array.from({ length: n }, () => '<p style="margin:0;height:40px">row</p>').join('');

  // ================= checks =================
  (async () => {
    // ---- table layout ----
    {
      const res = {};
      for (const tl of ['auto', 'fixed']) { const f = await fr(`<table style="table-layout:${tl};width:400px;border-collapse:collapse"><tr><td id=a>short</td><td id=b>short</td></tr><tr><td>x</td><td>a very very long unbreakable-token-that-is-wide-wide-wide-wide</td></tr></table>`, 'td{padding:0}'); res[tl] = { a: f.r('#a').w, b: f.r('#b').w }; f.done(); }
      check('table-layout: auto sizes columns from content (the column with the long token takes most of the 400px: 35.6 and 364.4), fixed ignores content and splits the width equally from the first row (200 and 200)', res.auto.b > 300 && res.auto.a < 60 && res.fixed.a === 200 && res.fixed.b === 200, res);
    }
    // ---- sticky header cells ----
    {
      const f = await fr(`<div id=s style="height:200px;overflow:auto"><table style="width:100%"><thead><tr><th>A</th><th>B</th></tr></thead><tbody>${rows(30)}</tbody></table></div>`, 'th{position:sticky;top:0;background:#ddd}td,th{height:30px;padding:0}');
      const before = f.r('th').y, rowBefore = f.r('td').y; f.$('#s').scrollTop = 300; await sleep(50); const after = f.r('th').y, rowAfter = f.r('td').y; f.done();
      check('sticky th cells inside a scrolling wrapper pin at the wrapper top (y = 0) after scrolling 300, while the first body row moved up', before > 0 && after === 0 && rowAfter < rowBefore - 250, [before, after, rowBefore, rowAfter]);
      const g = await fr(`<div id=s style="height:200px;overflow:auto"><table style="width:100%"><thead style="position:sticky;top:0;background:#ddd"><tr><th>A</th><th>B</th></tr></thead><tbody>${rows(30)}</tbody></table></div>`, 'td,th{height:30px;padding:0}');
      g.$('#s').scrollTop = 300; await sleep(50); const ty = g.r('thead').y; g.done();
      check('position: sticky on the thead element itself also pins it in Chrome 153 (y = 0)', ty === 0, ty);
    }
    {
      const res = {};
      for (const z of ['', 'z-index:2;']) {
        const f = await fr(`<div id=s style="height:200px;width:200px;overflow:auto"><table style="width:600px;border-collapse:separate;border-spacing:0"><thead><tr><th style="position:sticky;top:0;left:0;${z}background:#bbb" id=corner>H</th><th style="position:sticky;top:0;background:#ddd">B</th><th style="position:sticky;top:0;background:#ddd">C</th></tr></thead><tbody>${Array.from({ length: 30 }, (_, i) => `<tr><td style="position:sticky;left:0;background:#eee">r${i}</td><td>b</td><td>c</td></tr>`).join('')}</tbody></table></div>`, 'td,th{height:30px;padding:0;width:200px}');
        f.$('#s').scrollTop = 300; f.$('#s').scrollLeft = 100; await sleep(50); const c = f.r('#corner'); const el = f.d.elementFromPoint(c.x + 5, c.y + 5); res[z || 'none'] = { corner: [c.x, c.y], top: el.tagName }; f.done();
      }
      check('the sticky corner cell (top and left) is at (0, 0) after scrolling both ways, and without z-index a later sticky body cell paints over it (TD on top), with z-index: 2 the corner is on top (TH)', eq(res.none.corner, [0, 0]) && res.none.top === 'TD' && res['z-index:2;'].top === 'TH', res);
    }
    // ---- overflow ----
    {
      const a = await fr('<div id=w style="overflow-x:auto"><table style="width:900px"><tr><td>x</td></tr></table></div>', '', 500, 300);
      const b = await fr('<table style="width:900px"><tr><td>x</td></tr></table>', '', 500, 300);
      const r = { wrapped: [a.d.documentElement.scrollWidth, a.$('#w').scrollWidth, a.$('#w').clientWidth], bare: b.d.documentElement.scrollWidth }; a.done(); b.done();
      check('a 900px table in a 500px page: inside an overflow-x: auto wrapper the page stays 500 and the wrapper scrolls (900 over 500); bare, the whole page becomes 900 wide', eq(r.wrapped, [500, 900, 500]) && r.bare === 900, r);
    }
    {
      const f = await fr('<table id=t style="display:block;overflow:auto;width:300px"><tr><td id=a>a</td><td id=b>b</td></tr></table>');
      const t = f.r('#t'), a = f.r('#a'), b = f.r('#b'); f.done();
      check('display: block on a table breaks table layout: the table is 300px wide but its two cells stay at their content width (about 11px each) instead of sharing the 300px', t.w === 300 && a.w < 20 && b.w < 20, [t.w, a.w, b.w]);
    }
    // ---- tabular figures (depends on installed fonts) ----
    {
      const w = async (fam, feat) => { const f = await fr(`<span id=a style="font-family:'${fam}',monospace${feat ? ';font-variant-numeric:tabular-nums' : ''}">1111</span><br><span id=b style="font-family:'${fam}',monospace${feat ? ';font-variant-numeric:tabular-nums' : ''}">8888</span>`); const o = [f.r('#a').w, f.r('#b').w]; f.done(); return o; };
      const mono = await w('NoSuchFontXYZ', false), fira = await w('Fira Sans', false), firaT = await w('Fira Sans', true);
      const installed = !eq(fira, mono) && fira[0] !== fira[1];
      check(installed ? 'with a font that has proportional default digits and a tnum feature (Fira Sans here): 1111 is narrower than 8888 by default, and font-variant-numeric: tabular-nums makes them equal' : 'SKIPPED (the font Fira Sans is not installed on this machine, so this check proves nothing here)', !installed || (fira[0] < fira[1] && firaT[0] === firaT[1]), [fira, firaT]);
    }
    // ---- forms ----
    {
      const res = {};
      for (const fix of ['', 'min-width:0;width:100%;']) { const f = await fr(`<div style="display:grid;grid-template-columns:1fr 1fr;width:240px"><div><input id=i style="${fix}"></div><div></div></div>`); res[fix || 'default'] = f.r('#i').w; f.done(); }
      check('an input in a 1fr grid track forces the track wider than its share (185px in a 240px grid of two 1fr columns); min-width: 0 with width: 100% keeps it at 120', res.default > 120 && res['min-width:0;width:100%;'] === 120, res);
    }
    {
      const f = await fr('<input id=i style="width:100%;padding:10px;border:2px solid"><select id=s></select><textarea id=t></textarea>');
      const bs = ['#i', '#s', '#t'].map((s) => f.cs(s, 'boxSizing')), w = f.r('#i').w; f.done();
      check('with the universal border-box rule in the page, width: 100% on an input with padding and border is exactly the container width (800)', w === 800 && eq(bs, ['border-box', 'border-box', 'border-box']), [bs, w]);
      const g = await fr('<style>*{box-sizing:content-box}</style><input id=i style="width:100%;padding:10px;border:2px solid">');
      const gw = g.r('#i').w; g.done();
      check('with content-box forced, the same input is 24px wider than its container (824): padding and border are added to the 100%', gw === 824, gw);
    }
    {
      const res = {};
      for (const sub of [false, true]) {
        const html = `<form class=f>${['Name', 'Email address', 'Phone'].map((l) => `<div class=row><label>${l}</label><input></div>`).join('')}</form>`;
        const css = sub ? '.f{display:grid;grid-template-columns:max-content 1fr;width:500px}.row{display:grid;grid-template-columns:subgrid;grid-column:1/-1}' : '.f{width:500px}.row{display:grid;grid-template-columns:max-content 1fr}';
        const f = await fr(html, css); res[sub] = [...f.d.querySelectorAll('input')].map((i) => Math.round(i.getBoundingClientRect().x)); f.done();
      }
      check('label/field rows: with one grid per row the inputs start at different x positions (labels have different widths); with subgrid they all start at the same x', new Set(res[false]).size > 1 && new Set(res[true]).size === 1, res);
    }
    {
      const f = await fr('<form id=f><div class=field><input id=i required><p class=err>Required</p></div></form>', '.err{display:none}.field:has(:user-invalid) .err{display:block}');
      const b = f.cs('.err', 'display'); f.$('#f').requestSubmit(); await sleep(50); const a = f.cs('.err', 'display'); f.done();
      const g = await fr('<form id=f><div class=field><input id=i required><p class=err>Required</p></div></form>', '.err{display:none}.field:has(:invalid) .err{display:block}');
      const c = g.cs('.err', 'display'); g.done();
      check('.field:has(:user-invalid) shows its error only after the form is submitted (none, then block), whereas :has(:invalid) shows it at load (block)', b === 'none' && a === 'block' && c === 'block', [b, a, c]);
    }
    {
      const f = await fr('<textarea id=a style="field-sizing:content;width:200px;padding:0;border:0;font:16px/20px Arial" rows=1></textarea><textarea id=b style="width:200px;padding:0;border:0;font:16px/20px Arial" rows=1></textarea>');
      const h0 = [f.r('#a').h, f.r('#b').h]; for (const id of ['#a', '#b']) f.$(id).value = '1\n2\n3\n4\n5'; await sleep(50); const h1 = [f.r('#a').h, f.r('#b').h]; f.done();
      check('field-sizing: content grows a one-row textarea from 20px to 100px for five lines; the default textarea stays at 20px', CSS.supports('field-sizing', 'content') && eq(h0, [20, 20]) && eq(h1, [100, 20]), [h0, h1]);
    }
    {
      const a = await fr('<div style="display:flex;width:200px"><fieldset id=fs style="margin:0"><input style="width:400px"></fieldset></div>');
      const b = await fr('<div style="display:flex;width:200px"><fieldset id=fs style="margin:0;min-width:0"><input style="width:400px"></fieldset></div>');
      const r = { mw: a.cs('#fs', 'minWidth'), w: a.r('#fs').w, w0: b.r('#fs').w }; a.done(); b.done();
      check('a fieldset has min-width: min-content by default, so it overflows a 200px flex container (428px wide); min-width: 0 lets it shrink to 200', r.mw === 'min-content' && r.w > 400 && r.w0 === 200, r);
    }
    {
      const f = await fr('<input id=i><button id=b>x</button><input id=j style="font:inherit">', 'body{font:20px Georgia}');
      const r = [f.cs('#i', 'fontSize'), f.cs('#b', 'fontSize'), f.cs('#j', 'fontSize')]; f.done();
      check('form controls do not inherit the page font: an input and a button are 13.3333px in a 20px page, and font: inherit brings the input to 20px', eq(r, ['13.3333px', '13.3333px', '20px']), r);
    }
    {
      const res = {};
      for (const sp of ['0', '60px']) {
        const f = await fr(`<header style="position:sticky;top:0;height:60px;background:#ddd">H</header><form id=f><div style="height:300px"></div><input id=i required>${para(40)}</form>`, `html{scroll-padding-top:${sp}}`);
        f.w.scrollTo(0, 1200); await sleep(100); const before = f.r('#i').y; f.$('#f').requestSubmit(); await sleep(400); const ir = f.r('#i'); const top = f.d.elementFromPoint(ir.x + 5, ir.y + 5); res[sp] = { before, after: ir.y, focus: f.d.activeElement.id, top: top.tagName }; f.done();
      }
      check('submitting a form with an invalid field above the viewport focuses and scrolls to it: it lands at y = 0, hidden under a 60px sticky header (the header is the element at that point), unless scroll-padding-top: 60px puts it at y = 60, visible', res['0'].before < 0 && res['0'].after === 0 && res['60px'].after === 60 && res['0'].focus === 'i' && res['0'].top === 'HEADER' && res['60px'].top === 'INPUT', res);
    }
    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })();
</script>
```

### 7.2 Outside the page

A Playwright script rendered a 300×200 scrolling wrapper with a sticky `th` having a 4px red bottom border, once with `border-collapse: separate` and once with `collapse`, scrolled it 300px, took a screenshot and counted red pixels in the column under the header (4 against 0).

---

## 8. Real-world applications

- **Admin tables:** sticky header in a scrolling region, numeric columns with tabular figures and end alignment, wide tables inside a labelled wrapper.
- **Data grids with a first column that identifies the row:** sticky column plus corner with explicit stacking.
- **Long forms:** subgrid rows for aligned labels, `min-width: 0` on every control, `field-sizing: content` for free text, errors tied to fields by `:has()` and `:user-invalid`.
- **Settings pages in a shell:** fieldsets that shrink, `scroll-padding-top` matching the sticky bar so validation focus does not hide behind it.
- **Framework components:** a table or form component should own its wrapper and its stacking, and take its colours from tokens (Lesson 35).

---

## 9. Alternatives and trade-offs

| Choice | Gain | Cost |
|---|---|---|
| `table-layout: auto` | content decides | slow on huge tables, surprises with long tokens |
| `table-layout: fixed` | predictable and fast | overflow handling needed |
| Grid or flex "table" (`div`s) | full layout control | lose table semantics unless ARIA roles are added; not measured here |
| `border-collapse: collapse` | tidy shared borders | borders do not stick |
| Sticky first column | context while scrolling | stacking and backgrounds to manage |
| Subgrid labels | alignment without fixed widths | needs support (Chrome 153 here; not checked elsewhere) |
| `field-sizing: content` | no script for growing fields | limited support (Chrome 153 here) |

Engineering judgment for the choice in your product; the numbers above are what each choice does.

---

## 10. Common mistakes and misconceptions

1. **Setting widths on cells of an auto table and expecting them to hold.** Content negotiates (check 1).
2. **Sticky cells without a z-index.** The corner hides behind a later cell (check 4).
3. **Collapsed borders on a sticky header.** The border scrolls away (4.2).
4. **`display: block` on the table.** The cells stop sharing the width (check 6).
5. **Expecting `tabular-nums` to work in any font.** It needs the font's feature (check 7).
6. **Inputs in `1fr` tracks without `min-width: 0`.** The track grows (check 8).
7. **Forgetting `font: inherit` on controls.** They stay at 13.3333px (check 15).
8. **Showing errors with `:invalid`.** They appear at load (check 12).
9. **A sticky header and a validation scroll.** The field lands under the bar (check 16).
10. **Fieldset overflow.** It has a min-content minimum (check 14).

---

## 11. Debugging techniques

- **Column widths wrong?** Toggle `table-layout`, find the cell with the widest unbreakable content, and check `<col>` widths.
- **Sticky not pinning?** Apply the Lesson 58 list (inset, scroller, overflow ancestors, stretch), then check the cell's `z-index` and background.
- **Header border missing while scrolling?** Check `border-collapse`.
- **Input pushes a column?** Inspect the track size and give the control `min-width: 0`.
- **Label column ragged?** Check whether each row has its own grid; switch to subgrid.
- **Error appears early?** Replace `:invalid` with `:user-invalid` in the selector.
- **Focus hidden under a bar?** Read `elementFromPoint` at the field's position, then set `scroll-padding-top`.

---

## 12. Best practices

- Wrap wide tables, label the wrapper, and keep the page from scrolling sideways.
- Use cell-level sticky with explicit z-indices and opaque backgrounds; avoid collapsed borders on sticky headers.
- Right-align numbers, use tabular figures in a font that has them, and verify the font.
- Reset form controls with `font: inherit` and `box-sizing: border-box`, and give them `min-width: 0` in grids and flex rows.
- Use subgrid for labels, `fieldset { min-width: 0 }`, and `:has(:user-invalid)` for messages.
- Drive `top` and `scroll-padding-top` from one custom property.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in the playground.

**E1.** Auto table, 400px wide, one cell holds a 60-character token. What widths do the two columns get?
<details markdown="1"><summary>Answer</summary>Most of the width goes to the column with the token (about 364 against 36) (check 1).</details>

**E2.** The corner cell of a sticky header and column is hidden by a body cell. Fix?
<details markdown="1"><summary>Answer</summary>Give the corner a higher `z-index` than header and column cells (check 4).</details>

**E3.** A sticky header loses its bottom border when scrolled. Likely cause?
<details markdown="1"><summary>Answer</summary>`border-collapse: collapse` (section 4.2).</details>

**E4.** A 900px table makes the whole page scroll sideways. Fix?
<details markdown="1"><summary>Answer</summary>Put it in an `overflow-x: auto` wrapper (check 5).</details>

**E5.** An input in a `1fr` column stretches it. Fix?
<details markdown="1"><summary>Answer</summary>`min-width: 0; width: 100%` (check 8).</details>

**E6.** Labels of different widths in separate row grids do not align. Fix?
<details markdown="1"><summary>Answer</summary>One parent grid and `subgrid` rows (check 11).</details>

**E7.** An error paragraph shows when the page loads. Selector fix?
<details markdown="1"><summary>Answer</summary>`.field:has(:user-invalid) .err` (check 12).</details>

**E8.** After submit, the invalid field is hidden under the sticky header. Fix?
<details markdown="1"><summary>Answer</summary>`scroll-padding-top` equal to the header height (check 16).</details>

**E9 (project; you run it).** Take a real table and a real form from your application; for each, run the debugging list in section 11, fix one problem found, and verify with a rectangle or `elementFromPoint` measurement. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. How do auto and fixed table layout size columns?
2. Why is the corner cell of a double-sticky table hidden without a z-index?
3. What happens to a header border under `border-collapse: collapse` when it sticks?
4. Why does `display: block` on a table break its columns?
5. When does `tabular-nums` do nothing?
6. Why does an input stretch its grid track, and what two declarations fix it?
7. What does subgrid give a form row?
8. Why does a fieldset overflow a narrow flex parent?
9. Why does `:has(:invalid)` show errors at load and `:has(:user-invalid)` not?
10. Why can the focused invalid field end up under a sticky header?

---

## 15. Interview preparation

1. "How do you make a sticky table header?" — Cell-level sticky in a scroll wrapper, background, z-index, separate borders.
2. "Why is my table wider than its container?" — Content minimum sizes; wrapper with overflow; fixed layout.
3. "How do you align labels in a form?" — Subgrid or a shared grid.
4. "How do you show validation errors without showing them at load?" — `:user-invalid` with `:has()`.
5. "Why does my input break the grid?" — Automatic minimum size; `min-width: 0`.
6. "How do you keep focus visible under a sticky header?" — `scroll-padding-top`.
7. Practical: given a broken table, name which of the three algorithms (table, block, grid) is deciding the width.

---

## 16. Key takeaways

- Tables have their own layout algorithm; auto is content-driven, fixed is first-row driven.
- Sticky cells need a scroll wrapper, opaque backgrounds, explicit z-indices and non-collapsed borders.
- Contain wide tables in a wrapper; do not make the table itself the scroller.
- Inputs and fieldsets have minimum sizes; `min-width: 0` frees them.
- Subgrid aligns labels; `:has(:user-invalid)` shows errors at the right time.
- `tabular-nums` depends on the font; `field-sizing: content` removes the grow-textarea script (Chrome 153).
- `scroll-padding-top` keeps focused fields clear of a sticky bar.
- Not measured: other engines, large tables, accessibility semantics, print.

---

## 17. References

- MDN (starting points, not opened this session; every claim above rests on measurements): [`table-layout`](https://developer.mozilla.org/en-US/docs/Web/CSS/table-layout), [`border-collapse`](https://developer.mozilla.org/en-US/docs/Web/CSS/border-collapse), [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`font-variant-numeric`](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric), [`field-sizing`](https://developer.mozilla.org/en-US/docs/Web/CSS/field-sizing), [`:user-invalid`](https://developer.mozilla.org/en-US/docs/Web/CSS/:user-invalid), [`:has()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:has), [`subgrid`](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid).
- In this course: [Lesson 19](19_positioning.md), [Lesson 20](20_stacking_contexts.md), [Lesson 27](27_grid_areas_alignment_subgrid.md), [Lesson 40](40_form_controls.md), [Lesson 41](41_sizing_algorithms.md), [Lesson 42](42_aspect_ratio_scroll_snap.md), [Lesson 51](51_rendering_performance.md), [Lesson 58](58_app_shell_navigation.md).

*Say `next` for Lesson 60 — Dialogs, Menus, Tabs, Accordions, Tooltips (see the roadmap).*
