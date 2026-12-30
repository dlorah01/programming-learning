---
layout: default
title: "Lesson 43 — Logical Properties, Writing Modes, i18n, Multi-column"
---
# Lesson 43 — Logical Properties, Writing Modes, i18n, Multi-column

> Module 15 — Advanced sizing · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 42](42_aspect_ratio_scroll_snap.md) · Next: Lesson 44 — Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features *(say `next`)*

**Prerequisites:** [Lesson 41](41_sizing_algorithms.md) (percentages, definite sizes). Builds on [Lesson 08](08_units.md) (`vi`, `vb`), [Lesson 11](11_box_model.md) (the logical mapping table), [Lesson 15](15_text_layout.md) (`text-align`, `lang`, `hyphens`), [Lesson 22](22_flexbox_model.md) (flex axes), [Lesson 26](26_grid_sizing_autoplacement.md) (grid tracks) and [Lesson 42](42_aspect_ratio_scroll_snap.md) (scroll padding).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright, `getBoundingClientRect()`, `getClientRects()`, `getComputedStyle()`, `matches()` and `CSS.supports()`. The playground in section 7 is one page with a **self-checking console script**: it passes 34/34 and covers, in seven writing-mode and direction combinations, which physical side every logical margin, inset, size and radius lands on; percentages; the cascade between logical and physical longhands; alignment, float and flex and grid behaviour under `rtl` and vertical modes; orthogonal flows; viewport logical units; `:dir()` and `:lang()`; bidirectional isolation; vertical text; multi-column counts, balancing, spanning, breaks, direction, writing mode, overflow, wrapping and rules; and a stylesheet audit. Forty-nine deliberate edits to it (changed values, removed declarations, swapped keywords or selectors, removed audit conditions) each make at least one check fail. Four were not real catches at first and I fixed them: changing the root to horizontal in the viewport-unit frame cannot fail a check that says the root does not matter (I changed the child instead); replacing `unicode-bidi: isolate` with `embed` changes nothing in my scene, because an embedding also closes before the following text (I replaced it with `normal`); and two audit edits changed nothing because my flawed sheet held only one `text-align` and one physical radius, so I added a second of each (and of `float`). One problem while building: the scene host had zero width, so the first sentence wrapped one word per line and the bidi check read 0 for every position; the host now has a width. A few facts came from separate probes **outside the page**, labelled "(outside the page)". Only Chrome was measured; other browsers come from the sources cited.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L08)* What are `vi` and `vb`?
2. *(L11)* In `writing-mode: vertical-rl`, what physical properties are `inline-size`, `block-size` and `margin-inline-start`?
3. *(L11)* What does `padding-top: 10%` refer to?
4. *(L15)* Why prefer `text-align: start` to `left` for text that may be RTL?
5. *(L15)* What does `hyphens: auto` need from the markup?
6. *(L42)* Which element gets `scroll-padding` and which gets `scroll-margin`?

(Answers: 1. the viewport's size in the inline and block axis, as percentages (1vi = 1% of the viewport's inline size) · 2. `height`, `width` and `margin-top` · 3. the **width** of the containing block (today you will see that this is really its **inline size**) · 4. `start` follows the direction, so it is the right edge in RTL, while `left` stays left · 5. a `lang` attribute on the element or an ancestor · 6. `scroll-padding` on the scroller, `scroll-margin` on the target.)

---

## 1. Learning objectives

After this lesson you can:

1. Map any logical property to its physical side for a given `writing-mode` and `direction`, and say why the two attributes are independent.
2. Explain why percentages on padding and margin refer to the containing block's **inline** size, and predict the result in a vertical box.
3. Predict how flex rows, grid columns, floats, `text-align` and `overflow-inline` follow direction and writing mode.
4. Explain orthogonal flows: how a vertical box inside a horizontal one gets its available size.
5. Choose between `dir`, `direction`, `unicode-bidi`, `<bdi>`, `:dir()` and `:lang()`, and isolate user-generated text in a sentence.
6. Style vertical text with `writing-mode`, `text-orientation` and `text-combine-upright`.
7. Build multi-column layouts: counts and widths, balancing, spanners, breaks, direction and writing mode, overflow and wrapping.
8. Audit CSS with `i18nReport()`.

---

## 2. Context and motivation

A site that works in English can break in Arabic, Hebrew, Japanese or in a long German label. The layout is the same; the **direction** changed. Physical properties (`margin-left`, `float: left`, `text-align: left`) describe a screen; logical properties describe the flow of the text. For a component library, the difference is the cost of supporting a language: with physical properties every component needs an RTL override; with logical properties, setting `dir="rtl"` on `<html>` is the override.

Multi-column layout is the other half of this lesson because it is a flow feature: columns run in the **inline** direction, so they follow the same rules. It is also the one place where content fragments across boxes, which you will meet again in print and in fragmentation-aware code.

For Angular, React and Next.js, this means: write spacing in logical terms from the start, put `lang` and `dir` on `<html>` from the router's locale, mark user-generated names with `<bdi>`, and test every component with `dir="rtl"` once.

---

## 3. Conceptual explanation (mental model)

**Mental model: a box has two axes, not four sides. The inline axis is the direction text runs; the block axis is the direction lines stack. `writing-mode` chooses which physical direction each axis points, `direction` chooses which end of the inline axis is the start, and logical properties name the axes instead of the sides.**

1. **Inline and block are axes.** In English, inline is left to right and block is top to bottom. In vertical Japanese, inline is top to bottom and block is right to left.
2. **`writing-mode` rotates the axes; `direction` flips the inline one.** Seven combinations are measured below. `direction` does not rotate anything, it only says which end the text starts from.
3. **A logical property is a name for a physical one.** `margin-inline-start` is *the same property* as `margin-left` or `margin-top`, depending on the mode, so the cascade treats them as one.
4. **Percentages are logical too.** Padding and margin percentages use the containing block's inline size, not its width.
5. **Layout algorithms are written in flow terms.** A flex row follows the inline axis; a grid's columns follow it too. Setting `dir="rtl"` flips them with no other change.
6. **Orthogonal flows are a negotiation.** A vertical box in a horizontal parent cannot use the parent's width as its inline size; it takes an available size from elsewhere.
7. **Bidirectional text is a separate algorithm.** The Unicode bidi algorithm orders runs of text; `<bdi>` and `unicode-bidi: isolate` stop one run from reordering its neighbours.
8. **Columns are inline boxes in a row.** A multicol container fragments its block-axis content into column boxes laid out along the inline axis, so they follow `direction` and `writing-mode` automatically.

---

## 4. Technical explanation

### 4.1 Which side is "start"? Seven modes measured (checks 1–4)

A 100 × 50 abs-positioned box in a 400 × 300 container with `margin-inline-start: 11px; margin-block-start: 22px; inset-inline-start: 7px; inset-block-start: 9px; border-start-start-radius: 30px`:

| `writing-mode`, `direction` | inline-start is | block-start is | `border-start-start-radius` rounds | box (w × h) |
|---|---|---|---|---|
| `horizontal-tb`, `ltr` | left | top | top-left | 100 × 50 |
| `horizontal-tb`, `rtl` | right | top | top-right | 100 × 50 |
| `vertical-rl`, `ltr` | top | right | top-right | 50 × 100 |
| `vertical-rl`, `rtl` | bottom | right | bottom-right | 50 × 100 |
| `vertical-lr`, `ltr` | top | left | top-left | 50 × 100 |
| `sideways-rl`, `ltr` | top | right | top-right | 50 × 100 |
| `sideways-lr`, `ltr` | bottom | left | bottom-left | 50 × 100 |

The same side received the margin and the inset in every row, so the whole family (`margin-*`, `padding-*`, `border-*`, `inset-*`, the radii) shares one mapping. `inline-size` is the width in horizontal modes and the height in vertical ones; `block-size` is the other.

### 4.2 One property, two names (checks 7, 8)

`margin-left` and `margin-inline-start` in `ltr` are the same property: with `margin-left: 5px; margin-inline-start: 9px` the used left margin is **9px**; in the opposite order, **5px**. This is why mixing them in one rule is a bug waiting to happen (the later declaration wins, so the result depends on source order).

Shorthands list **start then end**: in `dir="rtl"`, `margin-inline: 1px 2px` gave `margin-right: 1px` and `margin-left: 2px`.

### 4.3 Percentages refer to the inline size (checks 5, 6)

A child with `padding-top: 10%; padding-left: 10%; margin-top: 5%`:

| Container | padding-top | padding-left | margin-top |
|---|---|---|---|
| 400 wide, 200 tall, `horizontal-tb` | 40 | 40 | 20 |
| 400 wide, 200 tall, `vertical-rl` | **20** | **20** | **10** |

In the vertical box the reference is the container's **height** (its inline size, 200), for every side. This replaces the L11 statement "percentages refer to the width": the accurate statement is "the containing block's inline size". For sizes, the logical forms resolve against their own axes: in a 400 × 200 `vertical-rl` box, `inline-size: 50%` is **100** (50% of the 200px inline size) and `block-size: 25%` is **100** (25% of the 400px block size).

### 4.4 Alignment and float follow direction (check 8)

In `dir="rtl"`, in a 400px box:

| Declaration | Where it lands |
|---|---|
| `text-align: start` | right edge (x = 400) |
| `text-align: end` | left edge (x = 0) |
| `text-align: left` | left edge (x = 0), it ignores direction |
| `float: inline-start` | right edge (x = 400) |

`start` and `end` are the values to write for text; `left` and `right` are for the rare case where the screen side is the point.

### 4.5 Flex, grid and overflow (checks 9–11)

A flex row of two 40px items in a 300 × 200 container:

| Mode | item a at (left, top) | item b at |
|---|---|---|
| `horizontal-tb`, `ltr` | (0, 0) | (40, 0) |
| `horizontal-tb`, `rtl` | (260, 0) | (220, 0) |
| `vertical-rl`, `ltr` | (260, 0) | (260, 40) |
| `vertical-lr`, `rtl` | (0, 160) | (0, 120) |

A flex row's **main axis is the inline axis**, so `row` runs top to bottom in `vertical-rl`, and right to left in `rtl`. A grid with `grid-template-columns: 40px 40px` in `direction: rtl` puts the first column on the right (260, then 220 in a 300px grid). `overflow-inline` is `overflow-x` in horizontal modes and `overflow-y` in vertical ones (with `overflow-inline: scroll; overflow-block: hidden`, `overflow-x` and `overflow-y` were scroll and hidden, then hidden and scroll). Most people never need `overflow-inline`, but it is the logical way to say "scroll along the text".

### 4.6 Orthogonal flows (checks 12, 13)

A `vertical-rl` child inside a horizontal, 400px-wide parent has its inline axis vertical, so its "width" is the parent's *height*, which may not be known yet. What I measured, with the text `Hello orthogonal` repeated:

| Parent height | Child (vertical-rl) |
|---|---|
| `auto` | as tall as its text on one line, and the parent grows to the same height |
| `100px` | 100 tall, wrapped into more lines (it gets wider) |
| `auto`, very long text | **stops at the viewport's height** (700 in my window; the check compares `clientHeight`) |

So an orthogonal box with `auto` height in an `auto`-height parent borrows the viewport's block size as its available inline size. I measured that; I did not retrieve the specification text that defines it. Practical consequence: a vertical label in a column of unknown height can grow up to the viewport height before it wraps, so give the parent a definite height when you need wrapping to be predictable.

### 4.7 `vi` and `vb` (checks 14, 15; unexpected result)

`10vi` and `10vb` on a horizontal box gave 10% of the viewport width and height; on a `vertical-rl` box they swapped (width = 10% of the viewport **height**). I expected these units to follow the root element's writing mode, so I tested a frame whose root is `vertical-rl` with a horizontal child: the child still got width 10% of the frame width (40) and height 10% of its height (30). So in Chrome 153 `vi` and `vb` followed **the element's own** writing mode in my tests. I did not research whether that matches the specification or other engines, so treat `vi` and `vb` as risky in mixed-mode pages and test them.

### 4.8 `dir`, `direction`, `:dir()`, `:lang()` and bidi isolation (checks 16, 17)

| Selector on `<div dir="rtl"><p>`, etc. | Matches? |
|---|---|
| `p:dir(rtl)` where only the parent has `dir="rtl"` | **yes** (inherited) |
| `p[dir=rtl]` | no (the attribute is not on `p`) |
| `:dir(rtl)` on an element with only CSS `direction: rtl` | **no** (it reads the document's semantics, not the style) |
| `:lang(ja)` on a child of `lang="ja-JP"` | **yes** (inherited, with subtag matching) |
| `[lang|=ja]` on that child | no (the attribute is not on the child) |

So: set `dir` and `lang` on the elements that have them, use `:dir()` and `:lang()` in CSS, and avoid `direction` in CSS for document language (MDN's page for `<bdi>` makes the same point about using markup for semantics).

Isolation: the sentence `Best: <name> - 5 pts` with a Hebrew name. In a plain `<span>`, the weak characters after the name (the space, the hyphen and the digit of `- 5`) were pulled to the **left** of the name (x 51 against 80, a visual reordering). With `<bdi>` or `unicode-bidi: isolate` they stayed to the **right** (95 against 51), with identical positions in the two isolated cases. `<bdi>` is the HTML way (semantic; defaults to `dir=auto`), `unicode-bidi: isolate` the CSS way; MDN advises the element for authors because browsers may ignore the CSS for non-semantic purposes. Use it for any user-supplied text embedded in a sentence: names, usernames, product titles.

### 4.9 Vertical text (checks 18–21)

| `writing-mode`, `text-orientation` | `ABCD` box (w × h) |
|---|---|
| `horizontal-tb` | 55.6 × 23 |
| `vertical-rl`, `mixed` | 23 × 55.6 (Latin turned on its side) |
| `vertical-rl`, `sideways` | 23 × 55.6 (the same) |
| `vertical-rl`, `upright` | 23 × **88** (letters stacked upright) |

`text-combine-upright: all` squeezed `2026` into one em of a vertical line: **20px** tall, against 44.5 without it. Lines stack **right to left** in `vertical-rl` and `sideways-rl`, **left to right** in `vertical-lr` and `sideways-lr`. In `sideways-lr` text starts at the **bottom** edge: every line's end sat at 60 in a 60px-tall box, while in `vertical-rl` lines start at the top. `sideways-*` modes are the way to rotate whole labels (table headers) without a `transform`; support is a caveat, see 4.13.

### 4.10 Multi-column: counts and widths (checks 22, 23, 31)

A 600px box with three 25-word paragraphs:

| Declarations | Result |
|---|---|
| `column-count: 3` (gap `normal` = 1em = 20px) | 3 columns of **186.67** at x = 0, 206.67, 413.33 |
| `column-width: 150px; column-gap: 20px` | 3 columns of 186.67 |
| same in a **300px** box, with `column-count: 3` as well | **1** column of 300 (the count is a maximum) |
| `column-width: 150px; column-count: 2` | 2 columns of **290** |

These fit `n = min(count, floor((W + gap) / (width + gap)))` with the columns then stretched to fill; I fitted that to my measurements and did not retrieve the specification's wording. A `column-rule` of 4px red did not change the column width: the rule is drawn in the gap and takes no space of its own.

### 4.11 Balancing, spanning and breaks (checks 24–26)

- **Balance** (default `column-fill: balance`) in a 400px-tall, 3-column box gave three nearly equal columns, each shorter than 400. `column-fill: auto` filled the first column to **400** and then continued.
- **`column-span: all`** on a heading made it **600 wide**, and the three columns started below it, at the heading's height. It cannot span only some columns: MDN lists only `none` and `all`.
- **`break-inside: avoid`**: a 40-word paragraph that would straddle two columns split into two fragments; with `break-inside: avoid` it moved whole to the second column (one fragment at x = 310). MDN's guide to breaks lists `avoid-column` and others as values.

### 4.12 Columns follow direction and writing mode; overflow and wrapping (checks 27–30)

- **`direction: rtl`**: the first column was on the **right** (x = 413, then 207, then 0).
- **`writing-mode: vertical-rl`**: the columns were **stacked top to bottom**: two fragments at tops 0 and 210, each 190 tall, same left and width, with a 20px gap.
- **Overflow**: with a fixed height, `column-fill: auto` and 120 words in three 300px-tall columns, a **fourth** column started at x = 620, outside the 600px box (a horizontal scrollbar on a real page).
- **Wrapping**: with `column-height: 120px; column-wrap: wrap`, the columns that did not fit started a **second row** at top 140 (120 + the 20px gap) and nothing left the box. With `column-wrap: nowrap` the columns overflowed sideways instead. Chrome's blog says these properties arrived in Chrome 145 from Multicol Level 2; see 4.13 for the rest.

### 4.13 Support status (reported, retrieved 2026-11-26)

| Feature | Status |
|---|---|
| Logical properties and values | explorer: Baseline Widely available since 2024-03-20; Chrome 89 (core). web.dev: Chromium 69 shipped the base properties, 87 the shorthands and offsets |
| `writing-mode` | explorer: Widely available since 2019-09-27; MDN: since March 2017, with some parts varying |
| `writing-mode: sideways-rl`, `sideways-lr` | caniuse lists Edge supported from 132; a WebKit bug for them was still open in a 2020 comment, **current Safari status not verified**. Chrome 153 parses both (measured) |
| `text-orientation` | explorer: Widely available since 2023-03-16; MDN: across browsers since September 2020 (the two sources differ) |
| `:dir()` | Baseline Widely available since 2026-06-07 (Chrome 120, Firefox 49, Safari 16.4) |
| `<bdi>` | MDN: Baseline Widely available since January 2020 |
| `column-span` | MDN: Baseline Widely available since July 2020 |
| `column-wrap`, `column-height` | Chrome 145 only (no Firefox or Safari in the compat data of 2026-12-17) |
| `vi`, `vb` mapping with writing mode | not researched; see 4.7 |

### 4.14 Source classification

| Claim | Class | Basis |
|---|---|---|
| Logical-to-physical mapping in seven modes | Standard | measured in the page |
| Logical and physical longhands share a property; order wins | Standard | measured in the page |
| Percentage padding and margin use the inline size | Standard | measured in the page |
| `text-align`, `float`, flex, grid under rtl and vertical modes | Standard | measured in the page |
| Orthogonal flow sizing | Standard (spec text not retrieved) | measured in the page |
| `vi` and `vb` following the element’s writing mode | **Unexpected, not researched** | measured in Chrome only |
| `:dir()` and `:lang()` matching | Standard | measured in the page |
| Bidi isolation with `bdi` and `unicode-bidi: isolate` | Standard (Unicode bidi + CSS Writing Modes) | measured with one Hebrew string |
| Vertical text, `text-orientation`, `text-combine-upright`, sideways modes | Standard | measured with Latin text and digits only |
| Multicol counts, balance, span, breaks, direction, vertical, overflow | Standard (Multicol Level 1) | measured in the page |
| Count formula `min(count, floor((W+gap)/(width+gap)))` | **Fitted to measurements** | specification wording not retrieved |
| `column-wrap`, `column-height` | Standard (Level 2 draft), **Chromium 145+** | measured in Chrome 153 only |
| Support dates | Reported | explorer, MDN, caniuse, Chrome blog |
| Which properties stay physical (shadows, transforms, background offsets) | **Engineering judgment**, not measured | |
| Safari and Firefox behaviour | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. A card that works in every direction */
.card { padding-inline: 1rem; padding-block: .75rem; border-inline-start: 4px solid var(--accent); text-align: start; }
.card .badge { float: inline-end; margin-inline-start: .5rem; }

/* 2. Centre a block, and pin to the end edge */
.container { inline-size: min(100% - 2rem, 70rem); margin-inline: auto; }
.toast { position: fixed; inset-block-end: 1rem; inset-inline-end: 1rem; }

/* 3. Logical radius and border shorthands */
.tab { border-start-start-radius: .5rem; border-start-end-radius: .5rem; border-block-end: 1px solid; }

/* 4. Isolate names in sentences */
/* <p>Best: <bdi>سما</bdi> - 5 pts</p> */
bdi { unicode-bidi: isolate; }               /* already the browser default for bdi; shown for the CSS route */

/* 5. Language and direction aware styling */
:dir(rtl) .chevron { transform: scaleX(-1); }   /* icons with no logical form */
:lang(ja) { line-break: strict; }

/* 6. Vertical label */
.rotated { writing-mode: sideways-lr; }          /* or vertical-rl with text-orientation: sideways */
.year { writing-mode: vertical-rl; text-combine-upright: all; }

/* 7. Newspaper columns that adapt */
.prose { columns: 18rem 3; column-gap: 2rem; column-rule: 1px solid var(--rule); }
.prose h2 { column-span: all; }
.prose figure { break-inside: avoid; }

/* 8. Rows of columns instead of sideways overflow (Chromium 145+) */
@supports (column-wrap: wrap) { .gallery { columns: 3; column-height: 20rem; column-wrap: wrap; } }
```

```html
<html lang="ar" dir="rtl">
```

In example 5, `:dir(rtl)` reads the document's `dir`, not CSS `direction` (check 16), so set `dir` in HTML. In example 8, without `column-wrap` a fixed-height multicol overflows sideways (check 29).

---

## 6. Step-by-step behavior: `<div style="writing-mode:vertical-rl; width:400px; height:200px"><div style="margin-inline-start:11px; padding-top:10%">`

1. **`writing-mode: vertical-rl`** makes the inline axis vertical (top to bottom) and the block axis horizontal (right to left).
2. **`margin-inline-start: 11px`** is the start of the inline axis, so it is the **top** margin (check 1). With `direction: rtl` it would be the bottom one.
3. **`padding-top: 10%`** is a percentage on padding, so it refers to the containing block's **inline size**. In this box the inline axis is vertical, so that is its height, 200: the padding is **20px** (check 5).
4. **Change the container to horizontal** and the same declarations resolve against the width, 400: **40px**.
5. **A physical `margin-left: 11px`** would still be on the left in both boxes, which in the vertical one is the block-end side: not what a component author usually means. That is the argument for the logical form.

---

## 7. Visual demonstration: the playground and the audit

Save as `logical-playground.html` and open it. It prints PASS/FAIL per check and `34 / 34` at the end. The card and prose rules at the top are the page's own CSS (logical padding, margin, border and float, `columns`, `column-span`, `break-inside`), which `i18nReport()` audits in check 34. The page's `<meta charset>` matters: the Hebrew string in check 17 is written with escapes, but a missing charset would still break other text.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L43 logical properties, writing modes and multicol playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  /* The page's own rules, written flow-relative so i18nReport() has a real sheet to audit. */
  .card { padding-inline: 1rem; padding-block: .5rem; margin-inline: auto; border-inline-start: 4px solid #357; text-align: start; }
  .card .badge { float: inline-end; margin-inline-start: .5rem; }
  .prose { columns: 18rem 2; column-gap: 2rem; }
  .prose h2 { column-span: all; }
  .prose figure { break-inside: avoid; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p class="card">A card written with logical properties only.</p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail === undefined ? '' : JSON.stringify(detail)}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const near = (a, b, t = 0.6) => Math.abs(a - b) <= t;
  const rect = (e) => e.getBoundingClientRect();
  const R = (n) => Math.round(n * 10) / 10;
  // One scenario = one shadow root at the viewport origin, removed afterwards. Page is in standards mode.
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:20px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const frame = (html, h = 300) => new Promise((res) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:400px;height:${h}px;border:0`;
    f.srcdoc = html; f.onload = () => res(f); lab.append(f); });
  const frags = (el) => [...el.getClientRects()].map((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]);
  const words = (n) => 'word '.repeat(n);
  const HEB = 'שלום';
  const MODES = [['horizontal-tb', 'ltr'], ['horizontal-tb', 'rtl'], ['vertical-rl', 'ltr'], ['vertical-rl', 'rtl'], ['vertical-lr', 'ltr'], ['sideways-rl', 'ltr'], ['sideways-lr', 'ltr']];
  const SIDES = ['Left', 'Right', 'Top', 'Bottom'];

  // The audit works on CSS text so it can be pointed at any stylesheet.
  const i18nReport = (css) => {
    const count = (re) => (css.match(re) || []).length;
    return {
      physicalBoxSides: count(/(margin|padding|border)-(left|right)\s*:/g),
      physicalOffsets: count(/(^|[;{\s])(left|right)\s*:/g),
      textAlignLeftRight: count(/text-align\s*:\s*(left|right)/g),
      floatLeftRight: count(/float\s*:\s*(left|right)/g),
      physicalRadius: count(/border-(top|bottom)-(left|right)-radius/g),
      directionInCss: count(/(^|[;{\s])direction\s*:/g),
      fixedHeightColumns: /column(s|-count|-width)?\s*:[^;}]*/.test(css) && /(^|[;{\s])height\s*:\s*\d/.test(css) && !/column-wrap/.test(css),
    };
  };
  window.i18nReport = i18nReport;

  (async () => {
    // 1-4. Which physical side each logical declaration lands on, per writing mode
    const probe = (wm, dr) => scene(`.c{writing-mode:${wm};direction:${dr};width:400px;height:300px;position:relative}#a{position:absolute;margin-inline-start:11px;margin-block-start:22px;inset-inline-start:7px;inset-block-start:9px;inline-size:100px;block-size:50px;border-start-start-radius:30px}`, '<div class=c><div id=a></div></div>', (r, $) => {
      const s = getComputedStyle($('a'));
      const side = (prop, v) => SIDES.filter((k) => s[prop(k)] === v + 'px').map((k) => k.toLowerCase()).join('+');
      const corner = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].filter((k) => s[`border${k}Radius`] === '30px').join('+');
      return { mi: side((k) => 'margin' + k, 11), mb: side((k) => 'margin' + k, 22), ii: side((k) => k.toLowerCase(), 7), ib: side((k) => k.toLowerCase(), 9), wh: [Math.round(rect($('a')).width), Math.round(rect($('a')).height)], corner };
    });
    const P = MODES.map(([wm, dr]) => probe(wm, dr));
    check('1 margin-inline-start / margin-block-start land on: ltr left/top, rtl right/top, vertical-rl top/right (bottom/right with rtl), vertical-lr top/left, sideways-lr bottom/left', eq(P.map((x) => [x.mi, x.mb]), [['left', 'top'], ['right', 'top'], ['top', 'right'], ['bottom', 'right'], ['top', 'left'], ['top', 'right'], ['bottom', 'left']]), P.map((x) => [x.mi, x.mb]));
    check('2 inset-inline-start and inset-block-start follow the same mapping as the margins', eq(P.map((x) => [x.ii, x.ib]), [['left', 'top'], ['right', 'top'], ['top', 'right'], ['bottom', 'right'], ['top', 'left'], ['top', 'right'], ['bottom', 'left']]), P.map((x) => [x.ii, x.ib]));
    check('3 inline-size 100 and block-size 50 are 100×50 (width×height) in horizontal-tb and 50×100 in every vertical and sideways mode', eq(P.map((x) => x.wh), [[100, 50], [100, 50], [50, 100], [50, 100], [50, 100], [50, 100], [50, 100]]), P.map((x) => x.wh));
    check('4 border-start-start-radius rounds: top-left (ltr), top-right (rtl), top-right (vertical-rl), bottom-right (vertical-rl rtl), top-left (vertical-lr), top-right (sideways-rl), bottom-left (sideways-lr)', eq(P.map((x) => x.corner), ['TopLeft', 'TopRight', 'TopRight', 'BottomRight', 'TopLeft', 'TopRight', 'BottomLeft']), P.map((x) => x.corner));

    // 5. Percentages refer to the containing block's INLINE size
    const pc = (wm) => scene(`.c{writing-mode:${wm};width:400px;height:200px}#a{padding-top:10%;padding-left:10%;margin-top:5%;width:50px;height:50px}`, '<div class=c><div id=a></div></div>', (r, $) => { const s = getComputedStyle($('a')); return [s.paddingTop, s.paddingLeft, s.marginTop]; });
    const pcs = [pc('horizontal-tb'), pc('vertical-rl')];
    check('5 padding and margin percentages use the containing block’s inline size: 400 wide horizontal gives 40/40/20, 200 tall vertical-rl gives 20/20/10', eq(pcs, [['40px', '40px', '20px'], ['20px', '20px', '10px']]), pcs);

    // 6. Logical size percentages
    const ls = scene('.c{writing-mode:vertical-rl;width:400px;height:200px}#a{inline-size:50%;block-size:25%}', '<div class=c><div id=a></div></div>', (r, $) => [rect($('a')).width, rect($('a')).height]);
    check('6 inline-size: 50% and block-size: 25% in a 400×200 vertical-rl box are 100 wide (25% of 400) and 100 tall (50% of 200)', eq(ls, [100, 100]), ls);

    // 7. Logical and physical longhands share a property; the later declaration wins
    const cas = scene('', '<div id=a style="margin-left:5px;margin-inline-start:9px"></div><div id=b style="margin-inline-start:9px;margin-left:5px"></div>', (r, $) => ['a', 'b'].map((i) => getComputedStyle($(i)).marginLeft));
    check('7 margin-left and margin-inline-start share one property in ltr: whichever is written last wins', eq(cas, ['9px', '5px']), cas);

    // 8. Shorthand order, text-align and float values in rtl
    const rtl = scene('', '<div dir=rtl style="width:400px"><p id=a style="text-align:start"><span id=s>start</span></p><p style="text-align:end"><span id=e>end</span></p><p style="text-align:left"><span id=l>left</span></p><div id=f style="float:inline-start;width:50px;height:20px"></div><div id=m style="margin-inline:1px 2px;width:10px;height:5px;clear:both"></div></div>', (r, $) => {
      const q = (i) => [Math.round(rect($(i)).left), Math.round(rect($(i)).right)]; const s = getComputedStyle($('m'));
      return { start: q('s')[1], end: q('e')[0], left: q('l')[0], floatRight: q('f')[1], ml: s.marginLeft, mr: s.marginRight };
    });
    check('8 in dir=rtl: text-align:start sits at the right edge (400), end and left at the left edge (0), float:inline-start goes right, and margin-inline: 1px 2px gives margin-right 1 and margin-left 2', rtl.start === 400 && rtl.end === 0 && rtl.left === 0 && rtl.floatRight === 400 && rtl.ml === '2px' && rtl.mr === '1px', rtl);

    // 9. Flex rows and grid columns follow the inline direction
    const fg = (wm, dr) => scene(`.c{display:flex;writing-mode:${wm};direction:${dr};width:300px;height:200px}i{width:40px;height:40px;flex:none}`, '<div class=c><i id=a></i><i id=b></i></div>', (r, $) => [Math.round(rect($('a')).left), Math.round(rect($('a')).top), Math.round(rect($('b')).left), Math.round(rect($('b')).top)]);
    const fgs = [fg('horizontal-tb', 'ltr'), fg('horizontal-tb', 'rtl'), fg('vertical-rl', 'ltr'), fg('vertical-lr', 'rtl')];
    check('9 a flex row puts item a at: left (ltr), right (rtl), top of the right edge (vertical-rl), bottom of the left edge (vertical-lr rtl), with b following in the inline direction', eq(fgs, [[0, 0, 40, 0], [260, 0, 220, 0], [260, 0, 260, 40], [0, 160, 0, 120]]), fgs);
    const gd = scene('.g{display:grid;grid-template-columns:40px 40px;direction:rtl;width:300px}i{height:20px}', '<div class=g><i id=a></i><i id=b></i></div>', (r, $) => [Math.round(rect($('a')).left), Math.round(rect($('b')).left)]);
    check('10 in direction:rtl the first grid column is on the right: columns start at 260 and 220 of a 300px grid', eq(gd, [260, 220]), gd);

    // 11. overflow-inline / overflow-block
    const ov = ['horizontal-tb', 'vertical-rl'].map((wm) => scene(`#a{writing-mode:${wm};overflow-inline:scroll;overflow-block:hidden}`, '<div id=a></div>', (r, $) => { const s = getComputedStyle($('a')); return [s.overflowX, s.overflowY]; }));
    check('11 overflow-inline:scroll means overflow-x in horizontal-tb and overflow-y in vertical-rl', eq(ov, [['scroll', 'hidden'], ['hidden', 'scroll']]), ov);

    // 12. Orthogonal flows
    const T = 'Hello orthogonal '.repeat(3);
    const orth = (h, text) => scene(`#p{width:400px;height:${h}}#v{writing-mode:vertical-rl}`, `<div id=p><div id=v>${text}</div></div><span id=m style="white-space:nowrap;position:absolute;visibility:hidden">${text}</span>`, (r, $) => ({ vh: rect($('v')).height, vw: rect($('v')).width, ph: rect($('p')).height, one: rect($('m')).width }));
    const o1 = orth('auto', T), o2 = orth('100px', T), o3 = orth('auto', 'Hello orthogonal '.repeat(20));
    const vh = document.documentElement.clientHeight;
    check('12 a vertical-rl child of an auto-height parent is as tall as its text on one line, and the parent grows to match', near(o1.vh, o1.one, 1) && near(o1.ph, o1.vh), [o1.vh, o1.one, o1.ph]);
    check('13 with a 100px-tall parent the child is 100 tall and wraps into more lines (wider); with very long text and an auto-height parent it stops at the viewport height', o2.vh === 100 && o2.vw > o1.vw && near(o3.vh, vh, 1), { o2: [o2.vh, o2.vw], o1w: o1.vw, o3: o3.vh, vh });

    // 14. Viewport-relative logical units
    const vi = scene('#a{width:10vi;height:10vb;writing-mode:horizontal-tb}#b{width:10vi;height:10vb;writing-mode:vertical-rl}', '<div id=a></div><div id=b></div>', (r, $) => [R(rect($('a')).width), R(rect($('a')).height), R(rect($('b')).width), R(rect($('b')).height)]);
    check('15 in Chrome 153 10vi and 10vb follow the element’s own writing mode: a vertical-rl box gets width 10vh and height 10vw', eq(vi, [R(innerWidth / 10), R(innerHeight / 10), R(innerHeight / 10), R(innerWidth / 10)]), vi);
    const vf = await frame('<!doctype html><style>*{margin:0}html{writing-mode:vertical-rl}#a{width:10vi;height:10vb;writing-mode:horizontal-tb}</style><div id=a></div>');
    const vfr = vf.contentDocument.getElementById('a').getBoundingClientRect(); vf.remove();
    check('16 a vertical-rl root does not change that: a horizontal child still gets width 10% of the frame width (40) and height 10% of its height (30)', vfr.width === 40 && vfr.height === 30, [vfr.width, vfr.height]);

    // 15. :dir() and :lang() against attributes and CSS
    const sel = scene('', '<div dir=rtl><p id=a>x</p></div><p id=b style="direction:rtl">y</p><div lang="ja-JP"><span id=c>z</span></div>', (r, $) => [$('a').matches(':dir(rtl)'), $('a').matches('[dir=rtl]'), $('b').matches(':dir(rtl)'), $('c').matches(':lang(ja)'), $('c').matches('[lang|=ja]'), $('c').matches(':lang(en)')]);
    check('17 :dir(rtl) matches a descendant that only inherits dir=rtl, [dir=rtl] does not, CSS direction:rtl does not count, and :lang(ja) matches an inherited lang="ja-JP" where [lang|=ja] does not', eq(sel, [true, false, false, true, false, false]), sel);

    // 16. Bidi isolation
    const bidi = (tag) => scene('', `<p>Best: <${tag} id=n>${HEB}</${tag.split(' ')[0]}><b id=m> - 5</b> pts</p>`, (r, $) => [R(rect($('n')).left), R(rect($('m')).left)]);
    const b1 = bidi('span'), b2 = bidi('bdi'), b3 = bidi('span style="unicode-bidi:isolate"');
    check('18 an RTL name in an LTR sentence followed by " - 5": in a plain span the " - 5" is pulled to the left of the name, with bdi or unicode-bidi:isolate it stays to the right and the two isolated cases are identical', b1[1] < b1[0] && b2[1] > b2[0] && eq(b2, b3), { span: b1, bdi: b2, isolate: b3 });

    // 17. text-orientation, text-combine-upright, line progression
    const sz = (css, txt = 'ABCD') => scene(`#a{display:inline-block;${css}}`, `<span id=a>${txt}</span>`, (r, $) => [R(rect($('a')).width), R(rect($('a')).height)]);
    const mixed = sz('writing-mode:vertical-rl;text-orientation:mixed'), up = sz('writing-mode:vertical-rl;text-orientation:upright'), side = sz('writing-mode:vertical-rl;text-orientation:sideways'), hor = sz('writing-mode:horizontal-tb');
    check('19 vertical-rl with Latin text: mixed and sideways turn it on its side (a tall narrow box, the horizontal width is now the height), upright stacks the letters and is taller', eq(mixed, side) && up[1] > mixed[1] && up[0] === mixed[0] && near(hor[0], mixed[1], 0.2) && near(hor[1], mixed[0], 0.2), { mixed, up, side, hor });
    const tc = [sz('writing-mode:vertical-rl', '2026'), sz('writing-mode:vertical-rl;text-combine-upright:all', '2026')];
    check('20 text-combine-upright:all squeezes four digits into one em of a vertical line (20px tall) instead of their sideways width', tc[1][1] === 20 && tc[0][1] > tc[1][1], tc);
    const lines = (wm) => scene(`.c{writing-mode:${wm};height:60px;width:300px;line-height:30px}`, '<div class=c><span id=a>AAAA</span> <span id=b>BBBB</span> <span id=c>CCCC</span></div>', (r, $) => ['a', 'b', 'c'].map((i) => [Math.round(rect($(i)).left), R(rect($(i)).top + rect($(i)).height)]));
    const L = { vrl: lines('vertical-rl'), vlr: lines('vertical-lr'), srl: lines('sideways-rl'), slr: lines('sideways-lr') };
    const rtlLines = (l) => l[0][0] > l[1][0] && l[1][0] > l[2][0];
    const ltrLines = (l) => l[0][0] < l[1][0] && l[1][0] < l[2][0];
    check('21 lines stack right to left in vertical-rl and sideways-rl, left to right in vertical-lr and sideways-lr', rtlLines(L.vrl) && rtlLines(L.srl) && ltrLines(L.vlr) && ltrLines(L.slr), L);
    check('22 in sideways-lr every line ends at the bottom edge of the 60px box (text starts at the bottom); in vertical-rl lines start at the top', L.slr.every((x) => near(x[1], 60, 0.2)) && !L.vrl.every((x) => near(x[1], 60, 0.2)), [L.slr.map((x) => x[1]), L.vrl.map((x) => x[1])]);

    // 18. Multicol
    const mc = (css, inner, w = 600) => scene(`#c{width:${w}px;${css}}p{margin:0}`, `<div id=c>${inner}</div>`, (r, $) => ({ c: [Math.round(rect($('c')).width), Math.round(rect($('c')).height)], f: [...r.querySelectorAll('p')].map(frags) }));
    const P3 = [0, 1, 2].map(() => `<p>${words(25)}</p>`).join('');
    const m1 = mc('column-count:3', P3);
    check('23 column-count:3 in a 600px box with the default gap (1em = 20px) gives columns of 186.67 starting at 0, 206.67 and 413.33', m1.f.every((f) => f.length === 1 && f[0][2] === 187) && eq(m1.f.map((f) => f[0][0]), [0, 207, 413]), m1.f);
    const cw = (css, w) => mc(css, P3, w).f.flat().map((x) => x[2]);
    const c1 = cw('column-width:150px;column-gap:20px', 600), c2 = cw('column-width:150px;column-count:3;column-gap:20px', 300), c3 = cw('column-width:150px;column-count:2;column-gap:20px', 600);
    check('24 column-width:150px with a 20px gap makes 3 columns in 600px, 1 column in 300px even with column-count:3 (the count is a maximum), and 2 columns of 290 when column-count:2 is the limit', c1.every((x) => x === 187) && new Set(c1).size === 1 && c2.every((x) => x === 300) && c3.every((x) => x === 290), { c1, c2, c3 });
    const bal = mc('column-count:3;height:400px', `<p id=p>${words(90)}</p>`).f[0], aut = mc('column-count:3;height:400px;column-fill:auto', `<p id=p>${words(90)}</p>`).f[0];
    check('25 in a 400px-tall 3-column box, balance (default) gives near-equal columns shorter than 400, column-fill:auto fills the first column to 400', bal.length === 3 && bal.every((f) => f[3] < 400) && Math.max(...bal.map((f) => f[3])) - Math.min(...bal.map((f) => f[3])) < 30 && aut[0][3] === 400 && aut[1] && aut[1][3] <= 400, { bal, aut });
    const sp = scene('#c{width:600px;column-count:3}h2{column-span:all;margin:0}p{margin:0}', `<div id=c><h2 id=h>Title</h2><p id=p>${words(60)}</p></div>`, (r, $) => ({ hw: Math.round(rect($('h')).width), hh: Math.round(rect($('h')).height), f: frags($('p')) }));
    check('26 a column-span:all heading is 600 wide, and the three columns start below it at the heading’s height', sp.hw === 600 && sp.f.length === 3 && sp.f.every((f) => f[1] === sp.hh), sp);
    const av = (rule) => mc('column-count:2;height:200px;column-fill:auto', `<p>${words(30)}</p><p style="${rule}">${words(40)}</p>`).f[1];
    const a0 = av(''), a1 = av('break-inside:avoid');
    check('27 a 40-word paragraph that would straddle columns splits in two; with break-inside:avoid it moves whole to the second column (one fragment at x=310)', a0.length === 2 && a1.length === 1 && a1[0][0] === 310, { a0, a1 });
    const rt = mc('column-count:3;direction:rtl', P3);
    check('28 with direction:rtl the first column is on the right (x=413) and the others follow leftwards', eq(rt.f.map((f) => f[0][0]), [413, 207, 0]), rt.f);
    const vm = scene('#c{writing-mode:vertical-rl;column-count:2;height:400px;column-gap:20px}p{margin:0}', `<div id=c><p id=p>${words(60)}</p></div>`, (r, $) => frags($('p')));
    check('29 in vertical-rl the columns are stacked top to bottom (tops 0 and 210, each 190 tall, same left and width)', vm.length === 2 && vm[0][1] === 0 && vm[1][1] === 210 && vm[0][3] === 190 && vm[0][0] === vm[1][0] && vm[0][2] === vm[1][2], vm);
    const ov2 = mc('column-count:3;column-fill:auto;height:300px;column-gap:20px', `<p>${words(120)}</p>`);
    check('30 too much content for fixed-height columns overflows sideways: a fourth column starts at x=620, outside the 600px box', ov2.f[0].length === 4 && ov2.f[0][3][0] === 620, ov2.f[0]);
    const wr = mc('column-count:2;column-height:120px;column-wrap:wrap', P3);
    const nw = mc('column-count:2;column-height:120px;column-wrap:nowrap', P3);
    const wrapF = wr.f.flat();
    check('31 column-wrap:wrap with column-height:120px starts a second row (top 140 = 120 + the 20px gap) and nothing leaves the 600px box; nowrap overflows sideways instead', wrapF.some((f) => f[1] === 140) && wrapF.every((f) => f[0] + f[2] <= 600) && nw.f.flat().some((f) => f[0] + f[2] > 600) && wr.c[1] > nw.c[1], { wr: wr.f, nwMax: Math.max(...nw.f.flat().map((f) => f[0] + f[2])), h: [wr.c[1], nw.c[1]] });
    const rl = [mc('column-count:3;column-gap:20px', `<p>${words(40)}</p>`).f[0][0][2], mc('column-count:3;column-gap:20px;column-rule:4px solid red', `<p>${words(40)}</p>`).f[0][0][2]];
    check('32 a 4px column-rule is drawn in the gap and does not change the column width', rl[0] === rl[1], rl);

    // 19. Audit
    const flawed = '.a{margin-left:1rem;padding-right:2px;border-left:3px solid}.b{position:absolute;left:0;right:0}.c{text-align:left;float:right;border-top-left-radius:4px}.e{text-align:right;float:left;border-bottom-right-radius:2px}html{direction:rtl}.d{columns:3;height:300px}';
    const f1 = i18nReport(flawed);
    check('33 the audit counts physical box sides (3), offsets (2), left/right text-align (2) and float (2), physical radius (2), direction in CSS (1) and flags fixed-height columns', f1.physicalBoxSides === 3 && f1.physicalOffsets === 2 && f1.textAlignLeftRight === 2 && f1.floatLeftRight === 2 && f1.physicalRadius === 2 && f1.directionInCss === 1 && f1.fixedHeightColumns, f1);
    const clean = '.a{margin-inline-start:1rem;padding-inline-end:2px;border-inline-start:3px solid}.b{position:absolute;inset-inline:0}.c{text-align:start;float:inline-end;border-start-start-radius:4px}.d{columns:3;column-wrap:wrap;column-height:300px}';
    const f2 = i18nReport(clean);
    check('34 the audit reports nothing for the logical version', Object.values(f2).every((v) => v === 0 || v === false), f2);
    const own = i18nReport([...document.querySelectorAll('style')].map((s) => s.textContent).join('\n'));
    check('35 this page’s own sheet passes the audit', Object.values(own).every((v) => v === 0 || v === false), own);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })().catch((e) => { document.getElementById('sum').textContent = `error ${e.message}`; console.error(e); });
</script>
```

How to use it: in the console, run `i18nReport('.x{margin-left:1rem;text-align:left}')` to see physical sides counted; change `dir` or `writing-mode` in one of the scenes (for example in check 9, `fg('vertical-rl', 'ltr')`) and predict the new coordinates before you reload. The audit is a regular-expression pass over text: it cannot tell a deliberate `left` from an accidental one, and its fixed-height-columns flag is a hint.

---

## 8. Real-world applications

- **Internationalised design systems**: spacing, borders, alignment and floats in logical terms, so locale switching is `dir` on `<html>`.
- **Chat, comment and list UIs** that embed user names: `<bdi>` around each name.
- **Vertical labels** on tables, charts and tab strips with `sideways-lr` or `vertical-rl`, instead of rotated transforms.
- **Japanese, Chinese and Mongolian vertical text** with `vertical-rl`, `text-orientation` and `text-combine-upright` for years and short numbers.
- **Editorial layouts** with `columns`, spanning headings and `break-inside: avoid` on figures and cards.
- **Galleries and lists** that use `column-height` and `column-wrap` where supported, instead of horizontal overflow.
- **Angular/React/Next.js**: set `lang` and `dir` from the locale in the root layout; lint for physical properties in component CSS (the audit in this lesson, or a stylelint rule); test each component once with `dir="rtl"` and once with a long translation.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Logical properties | one stylesheet for all directions | physical thinking habit; a few features have no logical form |
| Physical properties | simple, familiar | per-direction overrides |
| `:dir(rtl)` overrides | flips what has no logical form (icons, transforms) | extra rules to maintain |
| `dir` attribute | semantic, inherited, drives `:dir()` | must be set on the right element |
| CSS `direction` | works | does not drive `:dir()`; mixes presentation and meaning |
| `<bdi>` | isolates user text | markup change |
| `unicode-bidi: isolate` | CSS-only isolation | not semantic |
| `writing-mode: vertical-*` | real vertical flow | a different layout model; orthogonal sizing |
| `sideways-*` | rotated labels without a transform | support not fully verified |
| `transform: rotate(...)` | works everywhere | does not change layout; wrong box size |
| Multicol | text flows across columns | fragmenting rules; overflow if height is fixed |
| Grid or flex columns | explicit control | content does not flow from one column to the next |

---

## 10. Common mistakes and misconceptions

1. **`margin-left` in a component** that will be shown in RTL.
2. **Mixing `margin-left` and `margin-inline-start`** in one rule; the later wins.
3. **`text-align: left` for text** that should follow the language.
4. **`direction: rtl` in CSS** and then expecting `:dir(rtl)` to match.
5. **`dir` on the wrong element**, so `:dir()` matches only part of the component.
6. **Forgetting `lang`**, so hyphenation, quotes and `:lang()` do not work.
7. **User names in a plain `span`**, so surrounding punctuation and numbers jump.
8. **Believing `direction` rotates anything.** Only `writing-mode` changes the axes.
9. **Percentage padding as a "width" ratio in a vertical box.** It is the inline size, which is the height there.
10. **Relying on `vi` and `vb` to mean the same in every mode**, see 4.7.
11. **Vertical text in a parent of unknown height** with `auto` size.
12. **A fixed-height multicol without `column-wrap`**, ending in a horizontal scrollbar.
13. **`column-span` on part of the columns.** It is `none` or `all`.
14. **Forgetting `break-inside: avoid`** on cards inside columns.
15. **Flipping with `scaleX(-1)` for everything.** Do it only for icons with no logical form.

---

## 11. Debugging techniques

1. In DevTools, switch the root `dir` to `rtl` (edit the attribute) and look for anything that did not flip.
2. Search your CSS for `left`, `right`, `margin-left`, `padding-right`, `float`, `text-align` and `border-*-radius` with physical corners (the audit in this lesson does it).
3. Read the **computed** `margin-*` and `padding-*` of an element in `vertical-rl` to see which physical side a logical property lands on.
4. For a percentage padding that looks wrong in a vertical box: it is the containing block's inline size (its height).
5. For `:dir()` not matching: check `dir` attributes, not CSS `direction`.
6. For jumping punctuation around a name: wrap the name in `<bdi>`.
7. For a vertical box that is too tall or wraps late: look at the parent's height (auto or definite).
8. For columns that overflow sideways: check for a fixed `height` and the `column-fill` value; try `column-wrap`.
9. `CSS.supports('column-wrap', 'wrap')`, `CSS.supports('writing-mode', 'sideways-lr')` before relying on them.
10. Run `i18nReport()` on your CSS text.

---

## 12. Best practices

- Write **logical** spacing, borders, alignment, floats, insets and sizes from the start; reserve physical ones for things tied to the screen.
- Put `lang` and `dir` on `<html>`, and on any embedded element in another language or direction.
- Wrap user-generated text embedded in sentences in `<bdi>`.
- Use `text-align: start` and `end`, `float: inline-start`, `inset-inline-*`.
- Flip icons and transforms with `:dir(rtl)` rules, not with new components.
- Keep `direction` out of CSS for document language; use `dir`.
- For vertical text, test with the real script, not Latin placeholder text; use `text-orientation` and `text-combine-upright` deliberately.
- Give vertical boxes a definite block-axis space when wrapping must be predictable.
- Use `columns` with a width (`columns: 18rem 3`) rather than a bare count; avoid fixed heights, or use `column-wrap` as an enhancement.
- Use `break-inside: avoid` on figures and cards, and `column-span: all` for headings.

---

## 13. Exercises

Predict first, then check. E1–E12 were measured in Chrome 153 (each is a case in the playground, except E12's number 44.5, which is from a probe outside the page).

**E1.** In `writing-mode: vertical-rl; direction: ltr`, which physical margin does `margin-inline-start` set?
<details markdown="1"><summary>Answer</summary>`margin-top`.</details>

**E2.** `inline-size: 100px; block-size: 50px` in a vertical mode: width and height?
<details markdown="1"><summary>Answer</summary>50 wide, 100 tall.</details>

**E3.** A child with `padding-top: 10%` in a 400 × 200 box: padding in `horizontal-tb`, and in `vertical-rl`?
<details markdown="1"><summary>Answer</summary>40px; 20px (10% of the 200px inline size).</details>

**E4.** `margin-left: 5px; margin-inline-start: 9px` in `ltr`: used left margin? Reversed order?
<details markdown="1"><summary>Answer</summary>9px; 5px.</details>

**E5.** In `dir="rtl"`, where do `text-align: start`, `text-align: left` and `float: inline-start` put things in a 400px box?
<details markdown="1"><summary>Answer</summary>Right edge; left edge; right edge.</details>

**E6.** A flex row of two 40px items in a 300 × 200 `vertical-rl` (ltr) container: where is the first item?
<details markdown="1"><summary>Answer</summary>At (260, 0): the top of the right edge; the second is at (260, 40).</details>

**E7.** `grid-template-columns: 40px 40px` with `direction: rtl` in a 300px grid: left edge of each column?
<details markdown="1"><summary>Answer</summary>260 and 220.</details>

**E8.** A Hebrew name followed by a space and `- 5` in an LTR sentence: where does the `- 5` go with a plain `span`, and with `bdi`?
<details markdown="1"><summary>Answer</summary>Left of the name; right of the name.</details>

**E9.** 600px box, `column-width: 150px; column-gap: 20px`: number and width of columns? The same in a 300px box with `column-count: 3` too?
<details markdown="1"><summary>Answer</summary>3 columns of 186.67; 1 column of 300.</details>

**E10.** 400px-tall, 3-column box with 90 words: heights with `column-fill: balance` and `auto`?
<details markdown="1"><summary>Answer</summary>`balance`: three near-equal columns under 400; `auto`: the first column is 400 tall.</details>

**E11.** 120 words in a 600px, 3-column, 300px-tall box with `column-fill: auto` and a 20px gap: where does the fourth column start?
<details markdown="1"><summary>Answer</summary>x = 620, outside the box.</details>

**E12.** `text-combine-upright: all` on `2026` in `vertical-rl` at 20px: height, against without it?
<details markdown="1"><summary>Answer</summary>20px; about 44.5px.</details>

---

## 14. Active recall (without looking)

1. What are the inline and block axes, and which property rotates them? Which flips the inline axis?
2. Where does `margin-inline-start` land in `ltr`, `rtl`, `vertical-rl`, `sideways-lr`?
3. What do padding and margin percentages refer to, and what is that in a vertical box?
4. Why do `margin-left` and `margin-inline-start` conflict?
5. Which axis is a flex row's main axis, and what does `rtl` do to it?
6. How does a vertical child in a horizontal parent get its available size?
7. What is the difference between `[dir=rtl]`, `:dir(rtl)` and CSS `direction: rtl`?
8. What does `<bdi>` fix, and what CSS does it correspond to?
9. How do `text-orientation: upright` and `text-combine-upright: all` differ?
10. What decides the number and width of columns? What do `column-span: all`, `break-inside: avoid` and `column-wrap` do?

---

## 15. Interview preparation

1. **Why use logical properties?** They follow the writing mode and direction, so one stylesheet serves LTR, RTL and vertical text.
2. **What is the difference between `writing-mode` and `direction`?** `writing-mode` sets the axes; `direction` sets which end of the inline axis is the start.
3. **What do percentage paddings refer to?** The containing block's inline size, which is its height in a vertical box.
4. **How do you support RTL in a component library?** Logical properties, `dir` on `<html>`, `:dir(rtl)` for the remainder, and a visual test in RTL.
5. **How do you embed a user name safely in a sentence?** `<bdi>` (or `unicode-bidi: isolate`).
6. **How do you make vertical text?** `writing-mode: vertical-rl` (or `sideways-*`), with `text-orientation` and `text-combine-upright` as needed.
7. **How do multi-column counts work?** `column-count` is a maximum, `column-width` an ideal; the browser fits as many as it can and stretches them.
8. **How do you stop a card splitting across columns?** `break-inside: avoid`.
9. **What happens to a fixed-height multicol that runs out of room?** The extra columns overflow sideways, unless `column-wrap` makes them a new row (Chromium 145+).

---

## 16. Key takeaways

- A box has an inline axis and a block axis; `writing-mode` points them, `direction` flips the inline one, and logical properties name the axes.
- Logical and physical longhands are the same property; do not mix them in one rule.
- Padding and margin percentages use the containing block's inline size.
- Flex rows, grid columns, `text-align: start` and `float: inline-start` follow the direction with no extra code.
- Orthogonal flows borrow the viewport's block size when the parent's height is not definite.
- Use `dir` and `lang`; `:dir()` reads `dir`, not CSS `direction`; `<bdi>` isolates embedded text.
- Vertical text takes `writing-mode`, `text-orientation` and `text-combine-upright`; `sideways-lr` starts at the bottom.
- `column-count` is a maximum, `column-width` a preference; columns follow direction and writing mode; fixed-height columns overflow sideways unless they wrap (Chromium 145+).

---

## 17. References

- Specifications: [CSS Logical Properties and Values Level 1](https://drafts.csswg.org/css-logical/), [CSS Writing Modes](https://www.w3.org/TR/css-writing-modes/), [CSS Multi-column Layout Level 1](https://www.w3.org/TR/css-multicol-1), [Level 2 (`column-wrap`, `column-height`)](https://drafts.csswg.org/css-multicol-2/).
- MDN: [CSS logical properties and values](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Logical_Properties), [`writing-mode`](https://developer.mozilla.org/en/docs/Web/CSS/writing-mode), [`text-orientation`](https://developer.mozilla.org/docs/Web/CSS/text-orientation), [`:dir()`](https://developer.mozilla.org/en-US/docs/Web/CSS/:dir), [`<bdi>`](https://developer.mozilla.org/en-US/Web/HTML/Element/bdi), [`unicode-bidi`](https://developer.mozilla.org/Web/CSS/unicode-bidi), [`column-span`](https://developer.mozilla.org/docs/Web/CSS/column-span), [handling content breaks in multicol](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_multicol_layout/Handling_content_breaks_in_multicol_layout).
- Guides: [W3C: styling vertical CJK and Mongolian text](https://www.w3.org/International/articles/vertical-text/), [web.dev: logical property shorthands](https://web.dev/articles/logical-property-shorthands), [Chrome: wrapped columns in multicol](https://developer.chrome.com/blog/multicol-wrapping).
- Support: [explorer: logical properties](https://web-platform-dx.github.io/web-features-explorer/features/logical-properties), [explorer: `writing-mode`](https://web-platform-dx.github.io/web-features-explorer/features/writing-mode), [explorer: `text-orientation`](https://web-platform-dx.github.io/web-features-explorer/features/text-orientation), [caniuse: `sideways-rl`](https://caniuse.com/mdn-css_properties_writing-mode_sideways-rl), [WebKit bug 166941: `sideways-*`](https://bugs.webkit.org/show_bug.cgi?id=166941), [blink-dev: column wrapping intent](https://groups.google.com/a/chromium.org/g/blink-dev/c/BHb4yTJLWbc).

*Say `next` for Lesson 44 — Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features.*
