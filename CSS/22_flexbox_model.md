---
layout: default
title: "Lesson 22 — Flexbox I: The Model"
---
# Lesson 22 — Flexbox I: The Model

> Module 8 — Flexbox in depth · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R03](R03_review_visual_positioning.md) · Next: Lesson 23 — Flexbox II: The Flex Sizing Algorithm *(say `next`)*

**Prerequisites:** [Lesson 13](13_overflow_replaced_containing_blocks.md) (overflow, scroll containers, `min-width: auto` ideas), [Lesson 12](12_flow_and_formatting_contexts.md) (formatting contexts, margin collapsing), [Lesson 11](11_box_model.md) (box model, `auto` margins), [Lesson 19](19_positioning.md) (static position, containing blocks), [Lesson 20](20_stacking_contexts.md) (`z-index` on flex items).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, using `getBoundingClientRect()`, `getComputedStyle()`, `Range` rectangles, simulated Tab presses and `CSS.supports()`. Every number below comes from those runs unless it is marked "not measured". Only Chrome was measured: whenever a claim could differ between engines, it says so.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L12)* Name three things that stop a parent's and a child's vertical margins from collapsing.
2. *(L11)* A block has `width: 300px; margin-left: auto; margin-right: auto` in a 500px container. Where does it sit, and why?
3. *(L19)* An absolutely positioned child has no `top`/`left` set. Where is it placed?
4. *(L20)* Does `z-index` work on a `position: static` element? Is there an exception?
5. *(L13)* What does `overflow: hidden` do to an element's automatic minimum size when the element is a flex or grid item? *(Guess; you will measure it in Lesson 23.)*
6. *(L08/L09)* What does `width: auto` give a block, a float, and an absolutely positioned box?

(Answers: 1. padding or border between them, a new formatting context (e.g. `overflow` other than `visible`/`clip`, `flow-root`), clearance, flex/grid items, inline-blocks · 2. Centered: the two auto margins split the 200px of free space equally (L11) · 3. At its **static position**, where it would have been in normal flow (L19) · 4. No for ordinary static boxes; **flex and grid items honour `z-index` even when static** (L20), which this lesson uses · 5. Items whose `overflow` is not `visible` get an automatic minimum of 0 (spec statement from L13/R02; measured in L23) · 6. Fills the container (block), shrink-to-fit (float), shrink-to-fit or constrained by insets (absolute).)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what `display: flex` / `inline-flex` change for the container itself and for its children (blockification, anonymous items, ignored properties).
2. Name the **main axis** and **cross axis** for any `flex-direction`, `writing-mode` and `direction`, and predict where items start.
3. Distribute free space on the main axis with `justify-content` and **auto margins**, including what happens with *negative* free space and `safe` vs `unsafe`.
4. Align on the cross axis with `align-items`, `align-self`, `align-content`, and say when each has any effect (single-line vs multi-line, stretch conditions, baselines).
5. Use `flex-wrap`, `flex-flow` and `gap` correctly, including `wrap-reverse` and percentage gaps.
6. Use `order` safely: predict visual order, DOM/tab order, and what `reading-flow` changes.
7. Predict the container's own intrinsic size (block vs inline, row vs column, percent heights) and the absence of margin collapsing.
8. Read a flex layout in DevTools and with a small console helper, and map all of this to Tailwind, React and Angular.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Flex container/items, axes, `flex-direction`, `flex-wrap`, `justify-content`, `align-items`, `align-self`, `align-content`, `order` | **Standard** (CSS Flexible Box Layout Level 1 + CSS Box Alignment Level 3). web-features reports Flexbox as **Baseline widely available since 2018-03-30** |
| `gap` / `row-gap` / `column-gap` in flex layout | **Standard** (Box Alignment). **Baseline widely available since 2023-10-26**; Chrome 84, Firefox 63, Safari April 2021 (web.dev) |
| Percentage `gap` in flex | **Standard, behaviour depends on definiteness.** MDN's gap page says a percentage gap "always results in zero" in flex; I measured a non-zero resolved gap when the container size is definite (section 4.6). Treat MDN's sentence as too broad and test your case |
| `safe`/`unsafe` keywords, `first/last baseline` | **Standard** (Box Alignment). `CSS.supports()` returned true in Chrome 153; other engines **not checked** |
| `reading-flow` (and `reading-order`) | **Standard (CSS Display Level 4, Working Draft), limited availability.** Chrome/Edge 137; caniuse and web-features data show **no Firefox and no Safari** support (re-check) |
| `visibility: collapse` on flex items | **Standard says** it removes the item while keeping the line's cross size; **Chrome 153 behaved like `hidden`** (measured, section 10). Other engines not measured |
| Tab order following DOM order, not `order` | **Standard (HTML/CSS) and measured** in Chrome 153 |
| Tailwind / React / Angular details | **Framework behaviour**: verify in your version |

---

## 2. Context and motivation

Before flexbox, one-dimensional layout was a pile of workarounds: floats and `clear`, `display: inline-block` with whitespace gaps, `display: table-cell` for equal heights, negative margins for gutters, and absolute positioning with `margin-top: -50%` for centering. Each of them was repurposed from a feature that was designed for something else.

**Flexbox is a layout mode designed for one dimension at a time**: a *row* or *column* of items that can be aligned, spaced, reordered and (in Lesson 23) made to grow and shrink. It is the default tool for toolbars, navbars, button groups, form rows, card footers, media objects, tag lists and centering. This lesson is the **model**: what the container does, which axis is which, where free space goes, and how items align. The sizing algorithm (`flex-grow`, `flex-shrink`, `flex-basis`, automatic minimum size) is Lesson 23; patterns and debugging are Lesson 24.

If you already use `flex items-center justify-between gap-4` daily, the goal is that you can also *predict* the result without trying it.

---

## 3. Conceptual explanation (mental model)

**1. A flex container is a "track" with a start and an end.** Items are laid along one **main axis** in a **line**. If `flex-wrap` allows it, items that don't fit start a new line along the perpendicular **cross axis**. Everything else is two questions: *how is the free space on the main axis shared?* and *how is each item aligned in the cross space of its line?*

**2. Two axes, two property families.**

| | Main axis | Cross axis |
|---|---|---|
| Align all items as a group | `justify-content` | `align-content` (distributes **lines**) |
| Align each item | *(none: use `margin: auto`)* | `align-items` / `align-self` |

`justify-*` always works along the main axis in flex; `align-*` along the cross axis. That is why `flex-direction: column` "swaps" them: the property didn't change, the axis did.

**3. Free space is a number.** `free space = container's inner main size − sum of item outer main sizes − gaps`. `justify-content` and auto margins decide where it goes. If it is negative, items overflow (or shrink: Lesson 23) and most distribution values fall back to start alignment (measured below).

**4. The container is a new formatting context for its items.** Its children become **flex items** (blockified, margins that never collapse, `float`/`vertical-align` ignored). Text directly inside becomes **anonymous items**.

**5. Visual order and DOM order are separate.** `order` and `*-reverse` change painting position, not the DOM, not the Tab order (measured), and not what assistive technology reads unless `reading-flow` says so.

**6. The container has its own size rules.** `display: flex` is block-level (fills the line like a block, measured 800 of 800), `inline-flex` is shrink-to-fit (measured 102 for a 100px item plus 2px of borders).

---

## 4. Technical explanation

### 4.1 Flex container and flex items

`display: flex` makes a **block-level** flex container, `display: inline-flex` an **inline-level** one. In both cases the *children* (not further descendants) participate in flex layout.

What becomes a flex item (all measured unless noted):

| Child | Result |
|---|---|
| Element, in flow | A flex item, **blockified**: `span` with `display: inline` computes to `block`; `inline-block` → `block`; `inline-flex` → `flex`; `display: table` stays `table` |
| `float` on the child | Computed value stays (`right`), **no effect**: the item stayed at `left: 0` |
| `vertical-align` on the child | No effect (the test item sat at the start of the row) |
| Contiguous text | Wrapped in an **anonymous flex item**. In `one <b>two</b> three <i>four</i>` with `gap: 40px`, the text run `"one "` and the `<b>` were separate items, 40px apart |
| Whitespace-only text | **Not rendered as an item** (the real child sat at `left: 0`) |
| `position: absolute/fixed` child | **Not a flex item**: out of flow (Lesson 19). Its static position is computed as if it were the sole item (section 4.8) |
| `display: contents` child | The child generates no box; **its children become flex items** (measured: two grandchildren plus one sibling, `gap: 30px`, third item at `left: 160`) |

Per the spec, `::first-line` and `::first-letter` do not apply to a flex container (not measured here). The container's own `float`, `position` and `overflow` still apply to it as a box (standard behaviour, not measured).

### 4.2 Main axis and cross axis

`flex-direction` chooses the main axis and its start side:

| `flex-direction` | Main axis | Main start | Measured lefts/tops (3 items 50×30 in 400×200) |
|---|---|---|---|
| `row` (default) | inline axis | inline-start | lefts 0, 50, 100 |
| `row-reverse` | inline axis | inline-end | lefts 350, 300, 250 |
| `column` | block axis | block-start | tops 0, 30, 60 |
| `column-reverse` | block axis | block-end | tops 170, 140, 110 |

The **cross axis is perpendicular**, and its start is the block-start for `row*` (top in horizontal writing) or the inline-start for `column*`.

Two modifiers rotate everything because "row" means *inline* axis, not "horizontal":

- **`direction: rtl`**: `row` starts at the right. Measured lefts: 350, 300 for two 50px items in 400. `row-reverse` + `rtl` goes back to the left: 0, 50.
- **`writing-mode: vertical-rl`**: the inline axis is vertical. For two 30×50 items in a 200×400 container, `row` placed them at tops 0 and 50 with `left: 170` (the block axis runs right-to-left, so the cross axis start is the right).

Practical consequence: `justify-content: flex-start` means "inline-start" for `row`, "block-start" for `column`, and flips in `rtl`. If you want physical sides, use `left`/`right` (see 4.4).

### 4.3 Flex lines: `flex-wrap`, `flex-flow`, `wrap-reverse`

- `nowrap` (default): a **single line**; items stay on it, so they must shrink or overflow. Measured: three `width: 150px` items in a 300px container each became **100px** (default `flex-shrink: 1`; Lesson 23) and with `flex-shrink: 0` they overflowed at lefts 0, 150, 300.
- `wrap`: items that don't fit move to the next line along the cross axis. Same 3×150 in 300: two items on line one, one on line two.
- `wrap-reverse`: lines stack in the opposite cross direction. With 5 items 150×30 in 400×200: first-line tops were **170**, then 140, 110 with `align-content: flex-start` (flex-start now means the *bottom*).
- `flex-flow` is a shorthand: `flex-flow: column wrap` computed to `flex-direction: column`, `flex-wrap: wrap`.

**Each line is a mini flex container** for main-axis distribution: `justify-content` is applied per line (measured: three 150px items wrapped in 400px with `center` gave lefts 50 and 200 on line one and **125** on line two). Cross-axis alignment of an item happens inside its **line's cross size** (4.5).

### 4.4 Main-axis alignment: `justify-content` and auto margins

Free space (3 items of 50px in a 400px container = 250px free). Measured left edges:

| `justify-content` | Lefts | Rule |
|---|---|---|
| `flex-start`, `start`, `normal`, `stretch` | 0, 50, 100 | `normal` and `stretch` behave as start in a flex container |
| `flex-end` / `end` | 250, 300, 350 | |
| `center` | 125, 175, 225 | 250/2 each side |
| `space-between` | 0, 175, 350 | 125 between items, none at the ends |
| `space-around` | 41.7, 175, 308.3 | 250/3 = 83.3 per item, half on each side |
| `space-evenly` | 62.5, 175, 287.5 | 250/4 = 62.5 in all four spaces |

**Direction-aware vs physical.** In `dir="rtl"` with the same three items: `flex-start` and `start` gave lefts 350, 300, 250; `left` packed to the physical left (100, 50, 0, still in DOM order from the right); `right` gave 350, 300, 250; `end` gave 100, 50, 0.

**Negative free space** (3 items of 150px with `flex-shrink: 0` in 300px, so −150px free; lefts reported):

| Value | Lefts | |
|---|---|---|
| `flex-start` | 0, 150, 300 | overflows at the end |
| `center` | **−75**, 75, 225 | overflows **both** sides; overflow on the start side generally cannot be scrolled to (not measured here) |
| `flex-end` | **−150**, 0, 150 | overflows at the start |
| `space-between`, `space-around`, `space-evenly` | 0, 150, 300 | fall back to start alignment |
| `safe center` | 0, 150, 300 | `safe` falls back to start when the item would overflow |

The same thing happens on the cross axis: a 200px-tall item in a 100px container with `align-items: center` had `top: −50`; with `align-items: safe center` it had `top: 0`. On the main axis, a 200px item in a 100px container with `justify-content: center` had `left: −50`; `safe center`: 0.

**Auto margins beat `justify-content`.** Auto margins absorb free space *before* `justify-content` runs (measured, 400px container, items 50px):

- `margin-left: auto` on the 2nd of three items → lefts 0, **300**, 350 (items 2 and 3 pushed to the end).
- `justify-content: center` plus `margin-right: auto` on the first of two items → lefts 0 and **350**: the auto margin took all the free space, so `center` had nothing left to distribute.
- `margin: auto` on the only item of a 400×100 container → left 175, top 35: centered on **both** axes.
- `margin-top: auto` with `align-items: flex-start` → top 70 (pushed to the bottom).
- With negative free space auto margins resolve to **0**: a 200px item in a 100px container with `margin: auto` sat at left 0.

`justify-self` and `justify-items` have **no effect** on flex items (measured: `justify-self: end` left the item at 0).

### 4.5 Cross-axis alignment: `align-items`, `align-self`, `align-content`

**Within a line** (`align-items`, overridden per item by `align-self`). Container 100px tall, two items: A has `height: auto` and no content, B has `height: 30px`:

| `align-items` | A (top, height) | B (top) |
|---|---|---|
| `normal` (default) and `stretch` | 0, **100** | 0 |
| `flex-start` | 0, 0 | 0 |
| `flex-end` | 100, 0 | 70 |
| `center` | 50, 0 | 35 |

Notes (all measured):

- **Stretch applies only to items whose cross size is `auto`.** B with `height: 30px` didn't stretch. Margins are subtracted (an item with `margin: 10px 0` stretched to 80 in a 100px line), `max-height: 40px` capped the stretch at 40, and an `auto` margin on the cross axis disables stretching (the item kept its content height and moved to the bottom).
- `align-self` beats `align-items`: `flex-end` → top 70, `center` → top 35 in a 100px line.
- **Baseline alignment.** With `align-items: baseline`, the first baselines of items with different font sizes lined up (all three measured baselines at 44px). With `flex-start` they didn't. `first baseline` aligned the first lines, `last baseline` aligned the last lines of multi-line items. `CSS.supports('align-items','last baseline')` is true in Chrome 153.
- `place-items: center` is the shorthand for `align-items: center` + `justify-items: center`; `justify-items` is ignored in flex, so in effect only `align-items` applied (item at top 35, left 0).

**Across lines** (`align-content`, multi-line only). Five 150×30 items wrapped in a 400×200 container give three lines:

| `align-content` | Tops of the 1st item of each line |
|---|---|
| `normal`, `stretch` | 0, 66.7, 133.3 (each line grew from 30 to 66.7; items kept their own heights because they had fixed heights) |
| `flex-start` | 0, 30, 60 |
| `flex-end` | 110, 140, 170 |
| `center` | 55, 85, 115 |
| `space-between` | 0, 85, 170 |
| `space-around` | 18.3, 85, 151.7 |
| `space-evenly` | 27.5, 85, 142.5 |

**`align-content` does nothing on a single-line (`nowrap`) container** in Chrome 153: with `align-content: center` and `flex-end` the item stayed at top 0; with `place-content: center` only the `justify-content` half had an effect (left 175, top 0). In a single line, the line *is* the whole cross size, and an `auto`-height item stretched to it (200).

**A line's cross size** is the tallest item (plus margins) in it for `wrap` containers: items of heights 20, 50 | 30, 10 | 40 (two per line in 320px) produced lines of 50, 30, 40, a container of 120px, and with `align-items: flex-end` the item tops 30, 0 | 50, 70 | 80.

### 4.6 `gap`, `row-gap`, `column-gap`

`gap` adds space **only between** items and lines, never at the container's edges. `column-gap` is between items of a row container, `row-gap` between items of a column container; for wrapped containers `row-gap` also separates lines in a `row` container (`gap: 10px 20px`: row-gap first). Measured:

- `gap: 20px`, items 50px: lefts 0, 70, 140. Column direction: tops 0, 50, 100 with 30px items.
- Wrapped with `gap: 10px 20px` in 130px: first line lefts 0, 70, third item on line two at top 40 (30 + 10).
- **`gap` is a minimum; `justify-content: space-between` adds to it, and negative space still shrinks items.** 3×50px items, `gap: 100px`, 300px container: items shrank to 33.3px each (lefts 0, 133.3, 266.7).
- Percentages: `gap: 10%` in a 400px-wide row container resolved to **40px** (item lefts 0, 90, 180). In a column container with `height: 300px`, `gap: 10%` gave 30px steps. In a column container with **auto height**, the row-gap resolved to **0** (the computed value still reads `10%`). So percentage gaps depend on whether the container's size in that axis is definite. (MDN says percentage gaps in flex "always" resolve to zero; that contradicts the definite-size cases here.)
- Computed values: `gap: 10px 20%` → `"10px 20%"`; `gap: normal` stays `normal` (0 in flex).

**`gap` vs margins.** Gaps don't need `:first-child`/`:last-child` rules, don't collapse (neither do flex margins) and don't leave a trailing space. Margins can still be right for a single special item (auto margins, 4.4).

### 4.7 `order`, visual order, tab order and `reading-flow`

`order` (integer, default 0) sorts items **before** layout: lower first, ties keep DOM order. Four items with orders 3, 1, 2, −1 landed at lefts 150, 50, 100, 0 (visual 4, 2, 3, 1). Orders 1, 0, 1 gave `b, a, c`.

Everything that isn't painting stays in **DOM order**:

- Pressing Tab through three buttons with orders 3, 1, 2 focused them in DOM order **1, 2, 3**, although they appear as 2, 3, 1 (measured). `row-reverse` also left Tab in DOM order.
- `reading-flow: flex-visual` on the container changed Tab order to **2, 3, 1** (visual); with `row-reverse` + orders 3, 1, 2 it gave **1, 3, 2** (visual left-to-right). `reading-flow: source-order` restored 1, 2, 3. Chrome 153 kept the computed value `flex-visual` even on a `display: block` element (any effect there was not measured).
- Availability: Chrome/Edge 137 only in the data I found, so don't *rely* on it: keep DOM order meaningful and use `order` for small visual adjustments.

### 4.8 Margins, formatting context and absolute children

- **Flex items' margins never collapse**: in a column container, a 20px bottom margin and the next item's 30px top margin produced a 50px gap (second item at 80); the same markup in block flow collapsed to 30px (second item at 60).
- **They don't collapse through the container either**: an item with `margin-top: 40px` in a flex container made the container 70px tall with the item at top 40.
- **Absolutely positioned children** are out of flow, but their *static position* follows the container's alignment as if the child were the only item: in a 400×200 container with `justify-content: center; align-items: center` the box landed at (190, 90); with `flex-end` on both axes at (380, 180); with `justify-content: center` and an explicit `top: 10px` at (190, 10).
- A flex item that is **itself a flex container** (`display: flex` on the item) is sized by its own content: an inner container of two 30px items with `gap: 5px` took **65px** as a row flex item.

### 4.9 The container's own size

- **Block-level `flex`**: width = available inline size (800 of 800 measured); `inline-flex`: shrink-to-fit (102 = 100 + 2 borders). Like `inline-block`, two `inline-flex` siblings separated by whitespace get a gap (measured 4.45px for a 16px sans-serif space), and the line box grew to 33px for a 30px box.
- **Row container, height `auto`**: the height is the tallest line. **Column container, height `auto`**: the sum of item heights and gaps. A column container whose height is `auto` has **no free space**, so `justify-content: center` does nothing (item at top 0); with `height: 200px` and a 30px item it sat at top 85.
- **Percentage heights on items** resolve only against a **definite** container height: in a 200px-tall column container `height: 50%` and `25%` gave 100px and 50px. In an auto-height container (and in one with only `min-height: 200px`) the percentage behaved like `auto` (0 for the empty item).
- **Column + `align-items: center`**: the item shrinks to its max-content width (`short text` was narrower than the 400px container); the default `stretch` made it 400px. This is the most common "why is my column not full width" cause.
- A teaser for Lesson 23: with the default `min-width: auto`, a flex item with an unbreakable 34-letter word in a 100px container overflowed the container; with `min-width: 0` it was exactly 100px.

### 4.10 Defaults at a glance (computed in Chrome 153)

| On the container | Default | On an item | Default |
|---|---|---|---|
| `flex-direction` | `row` | `order` | `0` |
| `flex-wrap` | `nowrap` | `flex-grow` | `0` |
| `justify-content` | `normal` (acts as `flex-start`) | `flex-shrink` | **`1`** |
| `align-items` | `normal` (acts as `stretch`) | `flex-basis` | `auto` |
| `align-content` | `normal` (acts as `stretch` for lines) | `align-self` | `auto` (use the container's `align-items`) |
| `gap` | `normal` (0) | `min-width`/`min-height` | `auto` (Lesson 23) |

---

## 5. Syntax and examples

```css
/* 1. Center anything, both axes */
.center { display: flex; justify-content: center; align-items: center; }
/* Grid alternative */
.center-grid { display: grid; place-items: center; }  /* grid: place-items centers both axes. In FLEX, place-content/place-items do not: see 4.5 */
.center-auto > * { margin: auto; }                  /* auto margins on a lone item */

/* 2. Navbar: logo left, actions right */
.nav { display: flex; align-items: center; gap: 1rem; }
.nav .actions { margin-inline-start: auto; }        /* auto margin eats the free space */

/* 3. Wrapping tag list with uniform spacing */
.tags { display: flex; flex-wrap: wrap; gap: .5rem; }

/* 4. Column card with the footer pinned to the bottom */
.card { display: flex; flex-direction: column; min-height: 20rem; }
.card .footer { margin-top: auto; }

/* 5. Icon + label that sits in a line of text */
.label { display: inline-flex; align-items: center; gap: .375rem; }

/* 6. Baseline-aligned price and unit */
.price { display: flex; align-items: baseline; gap: .25rem; }

/* 7. Grouped controls: space-between with a minimum gap */
.toolbar { display: flex; justify-content: space-between; gap: 1rem; }

/* 8. Visual reorder with a matching reading order (Chrome/Edge 137 only) */
.hero { display: flex; flex-direction: row-reverse; reading-flow: flex-visual; }
```

```html
<nav class="nav">
  <a class="logo" href="/">Brand</a>
  <a href="/docs">Docs</a>
  <div class="actions"><button>Sign in</button></div>
</nav>
```

---

## 6. Step-by-step behavior (a simplified model of the algorithm)

The real algorithm has more steps (Lesson 23 covers the sizing ones). For the **model** this order is enough to predict most layouts:

1. **Find the items.** In-flow element children, anonymous items for text runs, children of `display: contents` children. Out-of-flow children are excluded.
2. **Sort by `order`**, ties by DOM order. Pick the main axis from `flex-direction`, `writing-mode`, `direction`.
3. **Collect items into lines.** `nowrap`: one line. `wrap`: add items to the line until the next one's *hypothetical main size* (plus margins and gaps) would not fit.
4. **Resolve flexible lengths per line.** Items grow or shrink (Lesson 23). After this each item has a final main size; **free space** is what is left (≥ 0, or negative if items overflow).
5. **Distribute free space on the main axis per line:** auto margins first, then `justify-content`.
6. **Compute each line's cross size** (the tallest item in a multi-line container; the whole container's inner cross size when the container is single-line with a definite cross size). Stretch items with `auto` cross size.
7. **Align items within their line** (`align-self`/`align-items`, baselines).
8. **Distribute the lines** across the container's cross size (`align-content`; no effect in a single line).

**Worked example (measured in 4.5).** Container `display: flex; flex-wrap: wrap; width: 320px; align-items: flex-end`, five items of width 150px and heights 20, 50, 30, 10, 40.

1. Five items, no reordering.
2. Main axis horizontal, cross axis vertical.
3. 150 + 150 = 300 ≤ 320, the third doesn't fit → lines `[20, 50]`, `[30, 10]`, `[40]`.
4. Nothing flexes (no grow/shrink needed); free space 20px per line, `justify-content: normal` leaves it at the end.
5. Line cross sizes: 50, 30, 40; the container's auto height is 120.
6. Items are not stretched (explicit heights).
7. With `flex-end`: tops 30 and 0 in line one, 50 and 70 in line two (relative to the container, line two starts at 50), 80 in line three.
8. The container is as tall as its content, so `align-content` has no space to distribute.

---

## 7. Visual demonstration

Save as `flex-playground.html` and open it in any browser. Change one control at a time **after predicting** where items 1–5 land; the pane prints each item's rectangle.

```html
<!doctype html><meta charset="utf-8">
<title>Flexbox model playground</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { font: 14px system-ui; margin: 1rem; }
  .controls { display: flex; flex-wrap: wrap; gap: .5rem 1rem; margin-bottom: 1rem; }
  label { display: grid; gap: .2rem; font-size: 12px; }
  #box { display: flex; width: 420px; height: 260px; background: #eef; outline: 2px dashed #99c; }
  #box > div { background: #5b8def; color: #fff; padding: .25rem; min-width: 2.5rem; text-align: center; }
  #box > div:nth-child(1) { height: 50px; }
  #box > div:nth-child(2) { height: 90px; font-size: 24px; }
  #box > div:nth-child(3) { height: 30px; }
  #box > div:nth-child(4) { height: 70px; font-size: 12px; }
  #box > div:nth-child(5) { height: 40px; }
  pre { background: #f6f6f6; padding: .5rem; width: 420px; }
</style>
<div class="controls">
  <label>flex-direction <select data-p="flexDirection"><option>row<option>row-reverse<option>column<option>column-reverse</select></label>
  <label>flex-wrap <select data-p="flexWrap"><option>nowrap<option>wrap<option>wrap-reverse</select></label>
  <label>justify-content <select data-p="justifyContent"><option>normal<option>flex-start<option>flex-end<option>center<option>space-between<option>space-around<option>space-evenly</select></label>
  <label>align-items <select data-p="alignItems"><option>normal<option>flex-start<option>flex-end<option>center<option>baseline<option>stretch</select></label>
  <label>align-content <select data-p="alignContent"><option>normal<option>flex-start<option>flex-end<option>center<option>space-between<option>space-around<option>space-evenly<option>stretch</select></label>
  <label>gap (px) <input data-p="gap" type="number" value="0" min="0" max="60"></label>
  <label>direction <select data-p="direction"><option>ltr<option>rtl</select></label>
</div>
<div id="box"><div>1</div><div>2</div><div>3</div><div>4</div><div>5</div></div>
<pre id="out"></pre>
<script>
  const box = document.getElementById('box'), out = document.getElementById('out');
  function report() {
    const c = box.getBoundingClientRect();
    out.textContent = [...box.children].map((e, i) => {
      const r = e.getBoundingClientRect();
      return `item ${i + 1}: x=${Math.round(r.left - c.left)} y=${Math.round(r.top - c.top)} w=${Math.round(r.width)} h=${Math.round(r.height)}`;
    }).join('\n');
  }
  document.querySelectorAll('[data-p]').forEach(el => el.addEventListener('input', () => {
    const p = el.dataset.p;
    box.style[p] = p === 'gap' ? el.value + 'px' : el.value;
    report();
  }));
  report();
</script>
```

**Things to try (predict first):**

1. `column` + `justify-content: center`, then add `align-items: flex-end`.
2. `row-reverse` + `direction: rtl`: which side do items start from?
3. `wrap` with `align-content: space-between`; then set `align-content: center` with `nowrap`.
4. `gap: 30`, then `justify-content: space-between`.
5. `align-items: baseline`: items 2 and 4 have different font sizes.

---

## 8. Real-world applications

- **Navbars and toolbars:** logo | links | actions with `margin-inline-start: auto`, `align-items: center`, `gap`.
- **Form rows and input groups:** label + control + button on one line; baseline alignment for label and input text.
- **Cards:** a column container with `margin-top: auto` on the footer (equal-height cards come from a *parent* row with the default `align-items: stretch`).
- **Media objects:** avatar + text with `align-items: flex-start` so the avatar does not stretch.
- **Tags, chips, breadcrumbs:** `flex-wrap: wrap; gap`.
- **Centering:** modals, empty states, icon buttons (`inline-flex` + `justify-content: center; align-items: center`).
- **Sticky-footer page shells:** a column on `body` with `min-height` (Lesson 24 develops the sizing part).

---

## 9. Alternatives and trade-offs

| Need | Flexbox | Alternatives |
|---|---|---|
| One-dimensional row/column with alignment | Best fit | `inline-block` (whitespace gaps, no equal heights), floats (clearing), tables |
| Two-dimensional alignment (rows and columns line up) | Wrapped flex lines are independent: columns don't align between lines | **Grid** (Lessons 25–28) |
| Spacing between children | `gap` (Baseline widely available since 2023-10-26) | margins with `:not(:last-child)`, negative-margin gutters, `> * + *` (the "lobotomized owl") |
| Centering one thing | `justify-content` + `align-items`, or auto margins | `margin: auto` with `position: absolute; inset: 0` and a size (L19), `display: grid; place-items: center` |
| Text flow around an image | Not suited | `float` (and `shape-outside`) |
| Reordering for visual reasons | `order`, `*-reverse` | Change the DOM; `reading-flow` where supported |
| Items that must wrap and keep aligned rows | Wrap + fixed widths (fragile) | Grid with `auto-fill`/`auto-fit` (Lesson 26) |

Rule of thumb: **content decides the layout → flex; the layout decides where content goes → grid.** Lesson 28 turns that into a decision framework.

---

## 10. Common mistakes and misconceptions

1. **"`justify-content` is horizontal."** It is the *main* axis; in `flex-direction: column` it is vertical. `align-*` follows the other axis.
2. **Centering in an auto-height column.** `justify-content: center` has no free space to distribute when the column's height is `auto` (measured: item stayed at top 0; with `height: 200px` it moved to 85). Give the container a height or use `min-height`.
3. **Expecting `align-content` to work in a single line.** Measured: no effect on `nowrap` containers. Use `align-items` (or wrap).
4. **`align-items: center` in a column makes items shrink-wrap**, not full width. Use `align-self: stretch` for the full-width ones.
5. **Percent heights inside auto-height flex containers.** They behave like `auto` (measured). Give the container a definite height, or avoid the percentage.
6. **Using `order` to fix a layout and leaving keyboard users behind.** Tab order stays in DOM order (measured). Reorder the DOM, or use `reading-flow` where it exists and keep a fallback.
7. **Using margins for gutters.** Leads to extra first/last rules, and `gap` handles wrapping lines for free.
8. **Putting `display: flex` on an `li`** and expecting the bullet to stay: the list marker belongs to `display: list-item` (CSS Lists), so a flex `li` has none (spec statement, not measured here); wrap content in an inner flex element.
9. **`space-between` with a single item** puts it at the start (measured: left 0), while `space-around` and `space-evenly` center it (left 175 in 400px). Use `margin-inline-start: auto` for end alignment.
10. **Thinking `visibility: collapse` removes a flex item like a table row.** In Chrome 153 the item kept its size and its place in the line (measured: with a 50px collapsed item and `gap: 10px` the next item sat at left 120, same as with `visibility: hidden`), although the spec describes a removal that keeps the line's cross size. Don't rely on `collapse`; use `display: none` or `[hidden]` (R02: a `display` rule can override `[hidden]`).
11. **`gap` with percentages in an auto-height column** (resolves to 0 in the measurement). Use lengths.
12. **Text directly inside a flex container** is split into anonymous items, so `gap` and `justify-content` act on the text runs too (4.1). Wrap text in an element when you need it as one item.
13. **Forgetting `align-items` stretch** when a child's cross size is explicit: the item won't stretch (measured: `height: 30px` stayed 30 in a 100px line).

---

## 11. Debugging techniques

1. **DevTools:** the `flex` badge next to the container in the Elements panel toggles the **flex overlay** (axes, gaps, free space). The Layout panel lists the container's flex properties. In the Styles pane, the flex editor icon next to `display: flex` shows direction/align controls. (Panel names change by version.)
2. **Name the axes before touching a property:** read computed `flex-direction`, `writing-mode`, `direction`. Then decide whether the property you reached for works on main or cross.
3. **Check the free space:** if `justify-content` does nothing, either the items already fill the line (free space 0) or an item has an `auto` margin.
4. **Check who is an item:** text runs, `display: contents`, absolute children and `display: none` change the item list.
5. **Console helper** (tested in Chrome 153): prints container properties and a table of each item's rectangle and flex properties.

```js
function flexReport(c) {
  const cs = getComputedStyle(c), cr = c.getBoundingClientRect();
  console.log(`${c.tagName.toLowerCase()}${c.id ? '#' + c.id : ''}`, {
    display: cs.display, direction: cs.flexDirection, wrap: cs.flexWrap,
    justify: cs.justifyContent, alignItems: cs.alignItems, alignContent: cs.alignContent,
    gap: cs.gap, writingMode: cs.writingMode, dir: cs.direction,
    size: [Math.round(cr.width), Math.round(cr.height)],
  });
  console.table([...c.children].map((e, i) => {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    return { i, tag: e.tagName.toLowerCase(), display: s.display,
      x: +(r.left - cr.left).toFixed(1), y: +(r.top - cr.top).toFixed(1),
      w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      order: s.order, grow: s.flexGrow, shrink: s.flexShrink, basis: s.flexBasis,
      alignSelf: s.alignSelf, margin: s.margin };
  }));
}
// flexReport($0)   // $0 = the element selected in the Elements panel
```

{:start="6"}
6. **Tab order check:** press Tab and compare with the visual order whenever `order`, `*-reverse` or `reading-flow` are involved.

---

## 12. Best practices

- Use **logical** thinking (`start`/`end`, `inset-inline-*`, `margin-inline-*`) so RTL and vertical writing modes work; use `left`/`right` only when you truly mean physical sides.
- Prefer `gap` over margins for spacing between siblings; prefer `margin-inline-start: auto` over `justify-content: space-between` when only one item should be pushed.
- Don't reorder with `order` for anything beyond a visual tweak; keep the DOM order meaningful for keyboard and screen readers.
- Make centering safe when content can overflow: `safe center` where supported, or `margin: auto` on the item (auto margins resolve to 0 on overflow, measured).
- Set `align-items` deliberately on rows with mixed heights (`flex-start` to stop stretching, `center` for icon+text, `baseline` for text).
- Keep flex containers shallow and purposeful: a container per axis of intent, not per element.
- Test at least RTL once (`dir="rtl"` on `html`) and a larger root font size.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Axis map.** `.f { display: flex; flex-direction: column-reverse; align-items: flex-end; justify-content: flex-start; width: 300px; height: 200px }` with three 50×30 items. Give each item's `left` and `top`.

**E2 — Free space.** Three 50px items in a 400px row container. For `space-around` and `space-evenly` compute the lefts without running anything.

**E3 — Negative free space.** Three `width: 150px; flex-shrink: 0` items in a 300px container. List the lefts for `center`, `flex-end`, `space-between`, `safe center`. Then say which one hides content you cannot scroll to.

**E4 — Which line?** A 400×200 `flex-wrap: wrap` container with five 150×30 items. Give the line tops for `align-content: center` and `space-between`. Then remove `flex-wrap` and say what `align-content: center` does to the single line.

**E5 — Gap and shrink.** Three 50px items, `gap: 100px`, in a 300px `justify-content: space-between` container. What are the item widths and lefts? Why?

**E6 — Auto margins.** Container 400px, three 50px items. (a) Put `margin-left: auto` on the second. (b) Put `margin-right: auto` on the first with `justify-content: center` and only two items. Give lefts, and explain why (b) ignores `center`.

**E7 — Order and keyboard.** Three buttons in DOM order 1, 2, 3 with `order: 3, 1, 2`. In what order do they appear, what is the Tab order, and what does `reading-flow: flex-visual` change? Which browsers can you rely on?

**E8 — What is an item?** `<div style="display:flex; gap:40px"> one <b>two</b> three <span style="position:absolute">abs</span></div>`: how many flex items are there, and where does `gap` apply? Where is the absolute span placed with `justify-content: center`?

**E9 — Debug.** A header is `display: flex; justify-content: space-between` with a 100px logo, a 300px links block and a 50px button in a 600px container. The links block should be **centered in the header**. Measure where it ends up, say why, and give two fixes.

**E10 — Frameworks.** Translate to Tailwind classes and say what an Angular component host needs: `display: flex; flex-direction: column; align-items: center; gap: 1rem; justify-content: space-between`. In which situation would `flex-wrap: wrap` plus `gap` replace a Tailwind `space-x-*` utility?

<details markdown="1">
<summary>Self-check answers (open only after attempting)</summary>

- **E1:** Main axis is vertical, reversed: the first item starts at the **bottom** and stacks upward. Cross axis horizontal with `flex-end` → right edge. Measured: (left 250, top 170), (250, 140), (250, 110).
- **E2:** Free space 250. `space-around`: 250/3 = 83.3 per item, 41.7 each side → lefts **41.7, 175, 308.3**. `space-evenly`: 250/4 = 62.5 in four spaces → **62.5, 175, 287.5**. (Both measured.)
- **E3:** `center`: −75, 75, 225; `flex-end`: −150, 0, 150; `space-between`: 0, 150, 300; `safe center`: 0, 150, 300. **`center`** and **`flex-end`** push items past the start edge (negative left), content you generally cannot scroll back to, so prefer `safe` or start alignment when content may overflow.
- **E4:** Three lines (2+2+1 items). `center`: tops **55, 85, 115**; `space-between`: **0, 85, 170** (measured). Without `flex-wrap` it is a single line: `align-content: center` has **no effect** in Chrome 153 (item stayed at top 0).
- **E5:** Items need 3 × 50 + 2 × 100 = 350 > 300, so they **shrink** (default `flex-shrink: 1`) to (300 − 200)/3 = **33.3px**: lefts **0, 133.3, 266.7**. The gap is a minimum that is subtracted from the line before items flex.
- **E6:** (a) lefts **0, 300, 350**: free space is 400 − 150 = 250, and the auto margin takes all of it, so item 2 starts at 50 + 250 = 300 and item 3 follows. (b) lefts **0, 350**: auto margins are resolved **before** `justify-content`, using all the free space, so `center` has nothing to distribute.
- **E7:** Visual order **2, 3, 1** (orders 1, 2, 3). Tab order stays DOM order **1, 2, 3** (measured). `reading-flow: flex-visual` makes Tab follow the visual order **2, 3, 1** (measured); with `row-reverse` it follows left-to-right visual order. Only Chrome/Edge 137+ in the data found; not Firefox or Safari, so don't depend on it.
- **E8:** The text run `"one "`, the `<b>`, and the text run `" three "` are **three items**; `gap` (40px) applies between them (measured: the `<b>` started at 27 + 40 = 67 after the first text run). The absolute `span` is **not** an item; with `justify-content: center` and no insets its static position is the centered position of a lone item (measured in a 400×200 container: a 20px box was centered at left 190).
- **E9:** Measured: the links block starts at **175**, so its center is at 325, not 300. `space-between` distributes the 150px of free space equally, but the first and last items have **different widths** (100 vs 50), so the middle item is off-center by 25px. Fixes: (1) give the logo and the button equal-width wrappers (`flex: 1` on both, Lesson 23) or equal `flex-basis`; (2) use `display: grid; grid-template-columns: 1fr auto 1fr` (measured: links at left **150**, centered; button `justify-self: end`). Auto side margins on the middle item gave the same 175 as `space-between`.
- **E10:** `flex flex-col items-center justify-between gap-4`. An Angular component's host element is a custom element and is `display: inline` by default (standard behaviour for unknown elements), so set `:host { display: flex; ... }` (or `display: block`) in the component styles. `flex-wrap` + `gap` replaces `space-x-*` whenever the row can wrap: `space-x-*` uses sibling margins, which don't wrap gracefully (spacing at the wrapped line's start), while `gap` handles both axes.

</details>

---

## 14. Active recall (without looking)

1. What does `display: flex` do to the container's own box and to its children? List four child-level effects.
2. How do `flex-direction`, `direction` and `writing-mode` interact to decide where items start?
3. Write the formula for free space on the main axis.
4. What does `justify-content: space-around` do compared with `space-evenly`?
5. What happens to `space-between` and `center` when free space is negative? What do `safe` and `unsafe` change?
6. Which properties align along the main axis, and which along the cross axis? What replaces `justify-self` in flex?
7. When does `align-items: stretch` not stretch?
8. When does `align-content` have any effect?
9. How does `gap` behave at the container edges, and how do percentage gaps resolve?
10. What does `order` change, and what does it not change?
11. Why don't margins collapse in a flex container?
12. Where is an absolutely positioned child of a flex container placed when it has no insets?

---

## 15. Interview preparation

**Q1. What is the difference between `justify-content` and `align-items`?** `justify-content` distributes free space along the main axis; `align-items` aligns items on the cross axis within each line. Their physical direction depends on `flex-direction`, `direction` and `writing-mode`.

**Q2. How do you center something both ways with flexbox?** `display: flex; justify-content: center; align-items: center` or `margin: auto` on the lone item. (`place-content: center` does **not** center vertically in a single-line flex container, measured: top stayed 0.). `margin: auto` is also safe against overflow because auto margins resolve to 0 when free space is negative (measured).

**Q3. Why does `align-content` not work on my one-row container?** It distributes **lines**; a single-line container has one line that fills the cross size (measured: no effect). Use `align-items`.

**Q4. What is the difference between `gap` and margins in flex?** `gap` is between items only, works on both axes and wrapped lines, never leaves edge spacing; margins are per item, need first/last handling, but can be `auto` and absorb free space.

**Q5. Why is my Tab order different from what I see?** `order` and `*-reverse` change only the visual order; focus and reading order follow the DOM (measured). Fix the DOM, or use `reading-flow` where supported (Chrome/Edge 137).

**Q6. How do you push one item to the end of a row?** `margin-inline-start: auto` on it (auto margins consume free space before `justify-content`).

**Q7. Why does my column of centered items shrink to the text width?** `align-items: center` removes stretch, so each item takes its max-content width. Use `align-self: stretch` or `align-items: stretch`.

**Q8. Is `gap` supported in flexbox?** Yes: Baseline widely available since 2023-10-26 (Chrome 84, Firefox 63, Safari April 2021).

**Q9. When would you choose grid over flex?** When columns must align across rows, or the layout is defined by tracks rather than by content (Lesson 28).

---

## 16. Key takeaways

- A flex container lays its children along a **main axis**, optionally wrapping into **lines** along the **cross axis**; `justify-*` is main, `align-*` is cross, and `flex-direction`/`direction`/`writing-mode` decide which physical side that is.
- Children become **blockified items**; text runs become **anonymous items**; absolute children are not items but use the container's alignment for their static position (measured).
- **Free space** = container − items − gaps. Auto margins take it first, then `justify-content`; negative free space makes `space-*` fall back to start and `center`/`flex-end` overflow (measured).
- `align-items: stretch` needs an `auto` cross size; `align-content` needs more than one line (measured in Chrome 153).
- `gap` is between items and lines only; percentages need a definite container size (measured).
- `order` is visual only; Tab and reading order follow the DOM unless `reading-flow` (Chrome/Edge 137) says otherwise (measured).
- Flex items' margins never collapse; a block-level flex container fills the line, `inline-flex` shrink-wraps (measured).

---

## 17. References

- W3C: CSS Flexible Box Layout Module Level 1: <https://www.w3.org/TR/css-flexbox-1/>
- W3C: CSS Box Alignment Module Level 3 (alignment, `gap`, `safe`/`unsafe`): <https://www.w3.org/TR/css-align-3/>
- Web platform features explorer: Flexbox (Baseline widely available since 2018-03-30): <https://web-platform-dx.github.io/web-features-explorer/features/flexbox>
- Web platform features explorer: Flexbox gap (widely available since 2023-10-26): <https://web-platform-dx.github.io/web-features-explorer/features/flexbox-gap>
- web.dev: Bridging the gap (flex `gap` shipping history): <https://web.dev/articles/bridging-the-gap>
- MDN: `gap`: <https://developer.mozilla.org/en-US/docs/Web/CSS/gap>
- MDN: `reading-flow` (limited availability): <https://developer.mozilla.org/en-US/docs/Web/CSS/reading-flow>
- Web platform features explorer: `reading-flow`: <https://web-platform-dx.github.io/web-features-explorer/features/reading-flow>
- caniuse: `reading-flow: flex-visual`: <https://caniuse.com/mdn-css_properties_reading-flow_flex-visual>
- Chrome for Developers: Use CSS `reading-flow` for logical sequential focus navigation: <https://developer.chrome.com/blog/reading-flow>
- MDN: Basic concepts of flexbox: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_flexible_box_layout/Basic_concepts_of_flexbox>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 23 — Flexbox II: The Flex Sizing Algorithm.*
