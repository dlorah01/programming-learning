---
layout: default
title: "Lesson 19 — Positioning Schemes"
---
# Lesson 19 — Positioning Schemes

> Module 7 — Positioning and stacking · Lesson 1 of 3 in this module (then Review R03)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping](18_effects_filters_masks.md) · Next: Lesson 20 — Stacking Contexts and `z-index` *(say `next`)*

**Prerequisites:** [Lesson 13](13_overflow_replaced_containing_blocks.md) (containing blocks, overflow, what makes a `fixed` descendant's containing block), [Lesson 12](12_flow_and_formatting_contexts.md) (normal flow, out-of-flow boxes), [Lesson 11](11_box_model.md) (padding box, margins, `box-sizing`), [Lesson 18](18_effects_filters_masks.md) (properties that create stacking contexts). This lesson answers *where a box goes*; Lesson 20 answers *what paints on top*; Lesson 21 covers the browser's top layer.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux, DPR 1), 2026-11-24, with `getBoundingClientRect()`, `elementFromPoint()`, `scrollTop`/`scrollLeft` sweeps and `CSS.supports()`. "Measured" means I ran it in that one engine. Support claims come from MDN, web.dev, caniuse and W3C pages found while preparing this lesson; re-check before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L13)* Name properties that make an element the containing block of `position: fixed` descendants. Is `opacity: .5` one of them?
2. *(L18)* Does `position: relative` alone create a stacking context? Does `filter: grayscale(0)`?
3. *(L12)* An absolutely positioned child is the only child of a block with `height: auto`. What is the parent's height, and why?
4. *(L11)* Percentage padding and margins resolve against what?
5. *(L18)* Which of `opacity: 0`, `visibility: hidden`, `display: none` still receives pointer events?
6. *(L13)* A scroll container has `overflow: auto` and no `position`. An absolutely positioned child sits inside it. Does the child scroll with the content? (Predict first; §4.3 measures it.)

(Answers: 1. `transform`, `filter`, `perspective`, `backdrop-filter`, `contain: layout`/`paint`, `will-change` naming one of these, and (§4.1, measured) the individual `translate`/`rotate`/`scale` properties and `content-visibility: auto`. `opacity` is **not** one (measured: the fixed child stayed at the viewport corner) · 2. `position: relative` alone: **no**. `filter: grayscale(0)`: **yes** (L18, measured) · 3. 0. Out-of-flow boxes contribute nothing to the parent's content height (measured: 0, then 30 after adding a 30px in-flow child) · 4. The containing block's **inline size** (its width in horizontal writing modes), including the top/bottom ones · 5. `opacity: 0` only (L18, measured) · 6. **No.** The child's containing block is further out, so it stays put while the content scrolls (measured: top 500 → 500). With `position: relative` on the scroller it scrolls (500 → 400).)

---

## 1. Learning objectives

After this lesson you can:

1. State what each of the five `position` values does to **flow**, **offset reference**, **scroll behaviour** and **space reserved**.
2. Find the **containing block** of any positioned box, including the cases where a *non-positioned* ancestor captures it (`transform`, `filter`, `contain`, …) using a measured table.
3. Predict the size and position of an absolute box from its insets, `width`/`height` and `margin: auto`, including over-constrained cases and `direction`.
4. Explain why `position: sticky` "doesn't work" in five distinct ways and fix each.
5. Use **logical offsets** (`inset-inline-start`, `inset-block`, `inset`) and predict their mapping in `rtl` and vertical writing modes.
6. Explain which positioned boxes **create stacking contexts** (measured) and the basic paint-order rules that Lesson 20 builds on.
7. Build a tooltip with **CSS anchor positioning** (`anchor-name`, `position-anchor`, `position-area`, `position-try-fallbacks`) and say where it is safe to use.
8. Choose among positioning, grid/flex overlays, `transform`, and the top layer, and write Tailwind/React/Angular code without breaking `fixed` UI.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `position`, `top`/`right`/`bottom`/`left`, containing blocks, absolute sizing, `inset` | **Standard** (CSS Positioned Layout Module Level 3 and CSS 2.1). Behaviour measured in Chrome 153 only |
| `position: sticky` details (scrolling container, per-axis tracking) | **Standard but still being refined**: the CSSWG minuted a resolution that sticky tracks the nearest scrolling container *per axis* (csswg-drafts #865, March 2026). I did not test per-axis cases, only the single-axis cases below |
| Logical insets (`inset-inline-start`, `inset-block`, `inset-inline`) | **Standard**; MDN lists `inset-inline-start` as Baseline widely available (since April 2021) and caniuse shows Edge 87+ |
| CSS anchor positioning | **Standard (W3C Working Draft)**; web.dev reports it became Baseline newly available when Firefox 147 shipped (January 2026): Chrome/Edge 125, Safari 26, Firefox 147. web-features dates the whole group, including later sub-features, 2026-12-08 (Chrome 157, Firefox 162, Safari 27), so check the exact feature you use |
| Which properties become containing blocks / stacking contexts | **Standard + implementation**; the tables below are Chrome 153 measurements |
| Performance and "best practice" notes about fixed/sticky | **Convention/reported**; MDN notes repaint cost when scrolling sticky/fixed content |
| Tailwind utilities, React portals, Angular overlays | **Framework behaviour**; verify in your version |

---

## 2. Context and motivation

Normal flow (Lesson 12) puts boxes where their content says. Positioning lets you take a box out of that conversation or nudge it away from it. You use it constantly: badges on avatars, dropdowns, sticky headers, cookie banners, "back to top" buttons, map markers, tooltips. You also meet its classic failures:

- a dropdown that is cut off by a card's `overflow: hidden`;
- a `position: fixed` banner that scrolls with its parent after someone added `transform` for an animation;
- a sticky header that never sticks because a wrapper has `overflow-x: hidden`;
- a sticky sidebar in a flex row that is exactly as tall as the row and has nowhere to move;
- an absolute overlay that is 0×0 because nothing in its parent is positioned;
- "centered" modals that sit a few pixels off in `rtl` pages because someone used `left`.

All of these come from three questions you can answer for any box: **(1) is it in flow, (2) what rectangle are its offsets measured from, (3) what makes it move when something scrolls?**

---

## 3. Conceptual explanation (mental model)

**Every positioned box answers three questions.**

| Scheme | In flow? | Offsets are measured from… | Reacts to scroll of… | Space reserved in layout |
|---|---|---|---|---|
| `static` (default) | yes | offsets **ignored** | its normal flow position | yes |
| `relative` | yes | **its own** normal position (shifted visually) | its normal flow position | yes, at the *original* place |
| `absolute` | **no** | its **containing block**'s padding box | the scroller its containing block lives in | none |
| `fixed` | **no** | the **viewport** (or a transform-like ancestor's padding box) | none (stays in the viewport) unless captured | none |
| `sticky` | yes | its normal position, **clamped** by the scrollport and by its parent | nearest scrolling ancestor + its parent's bounds | yes, at the *original* place |

**The containing-block rule decides almost every surprise.** For `absolute` it is the padding box of the nearest ancestor that is positioned *or* has one of a short list of properties (§4.1). If none, it is the initial containing block (the viewport-sized box at the top of the page). For `fixed` it is the viewport, *unless* an ancestor has a transform-like property (§4.1).

**Relative = "visually shifted, layout unchanged".** The box still occupies its original place; its neighbours do not move (measured: next sibling stayed at y=800 while the relative box moved to 770). Its second job is more important: it makes the box a **reference rectangle** for absolute children.

**Sticky = three rectangles.** The box's normal position, its parent block (it can never leave it) and the scrollport shrunk by the insets (it stays inside that). It is *relative until it would leave the scrollport, then pinned, until the parent's end pushes it out*.

```
scrollport (nearest scrolling ancestor, minus insets)
┌──────────────────────────┐
│ ┌── parent block ──────┐ │   sticky box tries to stay inside the scrollport
│ │ ▒▒ sticky box        │ │   but is never allowed outside its parent block
│ │                      │ │
│ └──────────────────────┘ │
└──────────────────────────┘
```

**Logical offsets** (`inset-inline-start`, `inset-block-end`, …) map to physical sides through `writing-mode` and `direction`, so a badge placed at "inline end, block start" follows the text.

---

## 4. Technical explanation

### 4.1 Containing blocks

**For a `static` or `relative` box** the containing block is the content box of its nearest block container ancestor (L11/L12). **For `sticky`** it is the same.

**For `absolute`** it is the **padding box** of the nearest ancestor that is positioned (anything but `static`) or has a CB-forming property (below). **For `fixed`** it is the viewport unless an ancestor has a CB-forming property.

Measured (Chrome 153): put a candidate declaration on a *static* wrapper, add an absolute child and a fixed child at `left: 0; top: 0`, and see whether each lands on the wrapper's corner.

| Declaration on the wrapper | Becomes CB for **absolute** child | Becomes CB for **fixed** child |
|---|---|---|
| `position: relative` | **yes** | no |
| `transform: translateX(0)` | **yes** | **yes** |
| `translate: 0 0`, `rotate: 0deg`, `scale: 1` | **yes** | **yes** |
| `filter: blur(0)` (and, L18, `grayscale(0)`) | **yes** | **yes** |
| `backdrop-filter: blur(1px)` | **yes** | **yes** |
| `perspective: 100px` | **yes** | **yes** |
| `will-change: transform` / `will-change: filter` | **yes** | **yes** |
| `contain: layout`, `contain: paint`, `contain: content`, `contain: strict` | **yes** | **yes** |
| `content-visibility: auto` | **yes** | **yes** |
| `transform: none`, `filter: none` | no | no |
| `will-change: opacity` | no | no |
| `contain: size`, `contain: style` | no | no |
| `container-type: inline-size` / `size` | no | no |
| `opacity: .5`, `isolation: isolate`, `mix-blend-mode: multiply`, `mask`, `clip-path` | no | no |
| `overflow: hidden`, `z-index: 1` (static), `display: flex`/`grid` | no | no |

Read the table as: **everything that makes a fixed child captured also captures an absolute child**; `position` (other than `static`) captures only the absolute child. Compare with the stacking-context list from L18: *many* things create stacking contexts, only the transform-like/containment group captures positioned descendants. (`mask` and `clip-path` create stacking contexts but are **not** containing blocks, measured.)

**Percentages use the padding box.** With `box-sizing: content-box`, content 200×100, `padding: 20px`, `border: 5px`, the padding box is 240×140. An absolute child with `left: 0; top: 0; width: 50%; height: 50%` measured **120×70**, starting at the padding-box corner (5px inside the border-box). In a second test with a 10px border, a `left: 50%; top: 50%` child sat at **130,80** from the border-box corner (10 + 120 and 10 + 70).

**Inline containing blocks.** If the positioned ancestor is an inline element (`<span style="position: relative">`), the containing block is built from its inline boxes. Measured: an absolute child at `left: 0; top: 0` landed exactly on the span's first box corner (40.05, 701). Fine for badges on words; multi-line inline ancestors are a spec corner I did not test.

### 4.2 `static` and `relative`

- `static` ignores `top/right/bottom/left`, and also `z-index` (measured: `inset: 50px; z-index: 5` on a static box did nothing; computed `position` stayed `static`).
- `relative` shifts the box after layout. Space and neighbours are unchanged (measured, first sibling after stays put).
- **Percent offsets** use the containing block's size. `top: 50%` with a parent of `height: 200px` moved the box **100px**; with a parent of `height: auto` it moved **0** (the percentage behaves as `auto` when the height is not definite).
- **Over-constrained** (`left` and `right` both set): `left` wins in `ltr`, `right` wins in `rtl`. Measured: `left: 10px; right: 30px` → +10px (ltr) and −30px (rtl).
- A shifted relative box **does** extend scrollable overflow in the positive direction (measured `scrollWidth` 220 for `left: 200px` in a 100px scroller) but not in the negative one (`left: -200px` kept `scrollWidth` at 100).

### 4.3 `absolute`

**Out of flow.** The parent does not grow for it (measured: parent height 0 with only an absolute child; 30 after adding a 30px in-flow child). Its used `display` is **blockified** (measured: `inline` → `block`, `inline-flex` → `flex`; same for `float`).

**Sizing and placement rules (measured, 400×200 containing block, text child):**

| Declarations | Result (x, y, w, h relative to page, CB at 0,700) |
|---|---|
| none (`top/left` auto) | stays at its **static position** (0,700), shrink-to-fit width 73.33 |
| `left: 0; right: 0` | stretches: width **400** |
| `inset: 0; width: 100px; height: 50px` | at the top-left (0,700), 100×50 |
| `inset: 0; width: 100px; height: 50px; margin: auto` | **centered**: (150,775) |
| `inset: 0; margin: auto` with no size | stretches to **400×200** (nothing to center) |
| `left: 10px; right: 10px; width: 100px; margin-left: auto` | x = 290 (the auto margin absorbs the slack) |
| `left: 10px; right: 10px; width: 100px` | over-constrained: x = **10** in `ltr`, **290** in `rtl` (the start side wins) |
| `right: 0; bottom: 0` | shrink-to-fit, flush bottom-right: (326.67, 882) |
| `top: 50%; left: 50%; 20×20` | its **top-left** corner at the centre (200,800), so add `translate: -50% -50%` (190,790) to center it |
| `top: 10px; margin-top: 20px` | 30px from the top: margins add to the inset |
| `inset: 10px 20px` / `inset: 1px 2px 3px` | like `margin`: top/bottom 10 and left/right 20; and top 1, left/right 2, bottom 3 (measured rects) |

**Auto insets use the static position.** If `top`/`left` are `auto`, the box sits where it would have been in normal flow; that is why an absolute dropdown with no offsets appears right under its trigger.

**The far-away containing block traps (measured):**

- A **static** wrapper with `overflow: hidden` does **not** clip an absolute child whose containing block is further out. The child at 150px outside a 100px wrapper was still hit-testable. After adding `position: relative` to the wrapper, the same child was **clipped** (hit-test false).
- A **static** scroller does **not** scroll its absolute child: `top` stayed 500 → 500 when `scrollTop` went 0 → 100. With `position: relative` on the scroller: 500 → **400**.
- An absolute child extends the positioned scroller's scrollable overflow to the right/bottom (`scrollWidth` 220 for `left: 200px`; `scrollHeight` 320 for `top: 300px`) but not to the left/top (negative `left`/`top` left both at 100, and `scrollLeft` cannot go negative in `ltr`).

### 4.4 `fixed`

- The containing block is the viewport (for continuous media). It does not scroll with the page, and does not scroll with a scroller it sits in (measured: top 0 → 0 while the scroller scrolled).
- It is **captured** by the transform-like ancestors in §4.1. This is the origin of the "fixed toolbar scrolls with its parent" bug (L13/L17/L18 all hit it).
- `fixed` forms a **stacking context** (measured, §4.7).
- Anchors and fixed headers: a fixed header covers the target of `#hash` links. `scroll-margin-top` on the target fixes it (measured: `scrollIntoView({block: "start"})` put the target at y=50 with `scroll-margin-top: 50px`, y=0 without).
- MDN warns that scrolling pages with many fixed/sticky elements makes the browser repaint them repeatedly. I did not measure frame costs.

### 4.5 `sticky`

**Definition:** a sticky box is laid out in flow like a relative box, and then, while the page scrolls, shifted so it stays inside the **sticky view rectangle** (the nearest scrollport, shrunk by the inset values) without leaving its **parent**.

**Measured sweeps** (scroller 200px tall, section 400px, header 40px; value = header's y inside the scrollport after setting `scrollTop`):

| Setup | `scrollTop` → header y |
|---|---|
| `top: 0` | 0→0 · 100→0 · 350→0 · 400→**−40** · 500→−140 |
| `top: 20px` | 0→20 · 100→20 · 350→**10** · 400→−40 |
| `top: auto` (no inset) | 0→0 · 100→−100 · 350→−350 (**does nothing**) |
| parent only 60px tall | 0→0 · 20→0 · 30→**−10** · 100→−80 (barely moves) |
| `bottom: 0`, natural y=500 | 0→**160** · 300→160 · 400→100 |
| `left: 0` (horizontal), natural x=100 | scrollLeft 0→100 · 50→50 · 100→**0** · 500→0 |
| `inset-inline-start: 10px` | 0→100 · 150→**10** · 500→10 |

Observations: with `top: 20px` the header pinned at 20, then was pushed up to y=10 when its parent's end (50px from the top at scrollTop 350) came within reach. Sticky never leaves its parent.

**Five reasons sticky "doesn't work"** (all measured):

1. **No inset on that axis** (`top`/`bottom` both `auto`): nothing to stick to.
2. **An ancestor between it and the real scroller has `overflow: hidden` or `auto`.** The sticky box then binds to *that* ancestor, which doesn't scroll. Measured: with `visible` or `clip` the header stayed at 0; with `hidden` or `auto` it scrolled away (0 → −100 → −300).
3. **The viewport case:** a page wrapper with `overflow-x: hidden` has computed `overflow-y: auto` (measured), so sticky headers inside it never stick when the window scrolls (header y 100 → −200 at `scrollY` 300). `overflow-x: clip` computed `overflow-y: visible` and the header stuck at 0.
4. **The parent is too short.** The box can't leave its parent, so a tall sticky nav inside a short wrapper has no room (measured 60px parent).
5. **Stretching in flex/grid.** A sticky flex or grid item with the default `align-self` stretches to the row height (measured 600px tall), so it has no room to move; `align-self: flex-start`/`start` makes it 40px tall and it sticks (0 at every sweep point).

Other measurements:

- **Tables:** `position: sticky; top: 0` on `<th>` works in Chrome 153 (header stayed at 0 at `scrollTop` 100 and 300).
- **Scroller padding:** with `padding-top: 20px` on the scroller, a `top: 0` header (natural y=20) stayed at **20** while scrolling, i.e. Chrome pinned it to the scroller's *content-box* edge, not the padding edge. Adding `scroll-padding-top: 30px` changed nothing. (Chrome 153 only; I did not compare engines.)
- Sticky is a **positioned** box that creates a stacking context (§4.7).

### 4.6 Logical offsets

`top/right/bottom/left` are physical. Their flow-relative equivalents are `inset-block-start/end`, `inset-inline-start/end`, and the shorthands `inset-block`, `inset-inline`, `inset`. A `inset-inline-start: 10px; inset-block-start: 20px` box in a 300×200 containing block measured (x,y from the containing block's corner):

| Context | Result |
|---|---|
| `ltr`, `horizontal-tb` | (10, 20) |
| `direction: rtl` | x = 260, i.e. **10px from the right edge**; y = 20 |
| `writing-mode: vertical-rl` | **20px from the right** (block-start is the right side), y = **10** (inline-start is the top) |
| `writing-mode: vertical-lr` | (20, 10) |

`inset: 0` is shorthand for all four sides. The `inset-*` properties appear in both the CSS Logical Properties and Values spec and the CSS Positioned Layout spec (MDN's specification table). I did not measure percentage values of logical insets in vertical writing modes. Use them for UI that should mirror (badges, drawers, close buttons).

### 4.7 Positioned boxes and painting (preview of Lesson 20)

Measured paint order (two overlapping 100×100 boxes, the second pulled up 50px; which one is hit at the overlap):

| Case | On top |
|---|---|
| both static | the later box |
| earlier **positioned** (z auto), later static | **the earlier (positioned) box** |
| earlier static, later positioned | the later (positioned) box |
| both positioned, z auto | the later in DOM order |
| earlier positioned `z-index: 1`, later positioned z auto | **the earlier one** (`z-index` wins) |
| earlier positioned `z-index: -1`, later static | the later (static) box: the negative layer is behind in-flow content |
| earlier static with `z-index: 5` | the later box (`z-index` ignored on static) |
| earlier **float**, later static | the earlier (floats paint above in-flow block backgrounds) |
| earlier **sticky**, later static | the earlier (sticky counts as positioned) |

**Which schemes create stacking contexts** (test: a `z-index: -1` absolute child inside a parent with `z-index: auto`; if the child is hit, the parent is a stacking context):

| `position` of the parent (z-index auto) | Stacking context? |
|---|---|
| `static`, `relative`, `absolute` | **no** (the child went behind the parent) |
| `fixed` | **yes** |
| `sticky` | **yes** |

Lesson 20 explains the whole algorithm. For now: `relative`/`absolute` make a box *positioned* (painted in the positioned layer) without isolating its descendants; `fixed`/`sticky` also isolate them.

### 4.8 Anchor positioning (modern alternative to hand-placed dropdowns)

Anchor positioning positions an absolutely positioned box relative to **another element**, not to its containing block, using CSS only.

```css
.trigger { anchor-name: --tip; }
.tip {
  position: absolute;
  position-anchor: --tip;
  position-area: top;               /* place in the area above the anchor, centred */
  position-try-fallbacks: flip-block; /* if there is no room, flip below */
}
```

Measured in Chrome 153: `CSS.supports` is true for `anchor-name`, `position-area`, `position-try-fallbacks` and `anchor()`. For an anchor at (250,200) 100×40 and an 80×30 tooltip:

| Declarations | Tooltip rect (x,y,w,h) |
|---|---|
| `position-area: top` | 260,170,80,30 (centred above, bottom at the anchor's top) |
| `bottom: anchor(top); justify-self: anchor-center` | 260,170,80,30 (same, explicit) |
| `top: anchor(bottom); left: anchor(left)` | 250,240,80,30 (below, left-aligned) |
| anchor moved to y=10, `position-area: top` | 260,**0**,80,30 (no room above; the box sat at the container's top edge) |
| same + `position-try-fallbacks: flip-block` | 260,**50**,80,30 (**flipped below** the anchor) |
| anchor `display: none` | 0,0,80,30 (no anchor: the tooltip loses its anchoring) |

Support: Chrome/Edge 125, Safari 26, Firefox 147 for the core (web.dev reports it as Baseline newly available). Sub-features and fixes landed at different times in different engines, so check each one you use. Anchoring changes **position only**: it does not create an accessible relationship; use the proper roles/`aria-describedby` or the popover API (L21).

### 4.9 Frameworks

- **Tailwind:** `static relative absolute fixed sticky`; `inset-0`, `inset-x-0`, `inset-y-0`, `top-0`, … and the logical `start-*`/`end-*` utilities (verify they exist in your Tailwind version). Centering: `absolute inset-0 m-auto` needs a size; otherwise `absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2`.
- **React / Next.js:** a component's `position: relative` is the reference for its absolute children, so give "container" components a positioning context deliberately. Tooltips/menus rendered in a portal sit outside overflow-clipping ancestors but also lose the CSS relationship to their trigger; that is where anchor positioning (or a JS positioning library) comes in.
- **Angular:** Material/CDK overlays render into a container attached to `body`, again avoiding clipping ancestors; component styles are scoped (L7), so `position` rules apply per component, but the containing-block rules (§4.1) are about the **DOM**, not about components.
- **Animation libraries** often add `transform` or `filter` to wrappers; check for broken `fixed` descendants (§4.1).

---

## 5. Syntax and examples

```css
/* Badge on a card (physical vs logical) */
.card { position: relative; }
.badge { position: absolute; top: -8px; right: -8px; }                 /* physical */
.badge { position: absolute; inset-block-start: -8px; inset-inline-end: -8px; } /* mirrors in rtl */

/* Cover the parent */
.overlay { position: absolute; inset: 0; }

/* Centre a fixed-size box (needs a size, otherwise it stretches) */
.dialog { position: absolute; inset: 0; margin: auto; width: 20rem; height: 12rem; }
/* Centre an unknown-size box */
.pop { position: absolute; top: 50%; left: 50%; translate: -50% -50%; }

/* Sticky header (inside the scroller's content, with a parent tall enough) */
.page-header { position: sticky; top: 0; }

/* Sticky sidebar in a flex or grid layout */
.layout { display: flex; align-items: flex-start; }
.sidebar { position: sticky; top: 1rem; }   /* or align-self: flex-start on the sidebar */

/* Sticky table header and first column */
th { position: sticky; top: 0; background: Canvas; }
td:first-child, th:first-child { position: sticky; inset-inline-start: 0; background: Canvas; }

/* Fixed bar and anchor offset */
.toolbar { position: fixed; inset-inline: 0; bottom: 0; }
:target, h2[id] { scroll-margin-top: 4rem; }

/* Anchor positioned tooltip with fallback */
.tip { position: absolute; position-anchor: --tip; position-area: top; position-try-fallbacks: flip-block; }
```

```html
<!-- Where the containing block is decided -->
<div class="wrapper" style="transform: translateZ(0)">   <!-- captures fixed AND absolute descendants -->
  <div style="position: fixed; top: 0; left: 0">I am pinned to .wrapper, not to the viewport</div>
</div>
```

---

## 6. Step-by-step behavior

**Case: `<div class="card" style="position: relative"><span class="badge">3</span></div>` with `.badge { position: absolute; top: -8px; right: -8px }`.**

1. Layout the card normally. Because it is positioned, it becomes the containing block for absolute descendants.
2. The badge is removed from flow; it contributes no height or width to the card.
3. The badge's width is `auto` with only `right` set, so it is shrink-to-fit. Its right margin edge goes at the card's padding-box right edge minus `-8px` (i.e. outside by 8px); its top at −8px.
4. If the card or an ancestor has `overflow: hidden`, whether the badge is clipped depends on **which** element establishes the clipping and whether it is *between* the badge and its containing block: the card (the containing block itself) clips it; a wrapper outside the card whose CB the badge does *not* use does not (§4.3).

**Case: sticky header in a scroller.**

1. Layout puts the header in flow in its section; the scroller reads the section height as the header's allowed range.
2. At each scroll position the browser computes the header's offset from the sticky view rectangle (scrollport minus insets), clamps it so the header never leaves its parent, and paints it there.
3. When the parent's bottom edge reaches the header's bottom edge, the parent pushes the header up with it (measured 10 then −40 on the sweep).
4. Because the box stays in flow, its original space remains (no jump when it sticks).

---

## 7. Visual demonstration

Save as a file and open it. Each panel proves one claim; use the buttons.

```html
<!doctype html><meta charset="utf-8">
<style>
  body { font: 14px system-ui; margin: 1rem; display: grid; grid-template-columns: repeat(2, 340px); gap: 1.25rem; }
  .scroller { height: 160px; overflow: auto; border: 2px solid #444; position: relative; }
  .sec { height: 320px; background: #f2f2f2; }
  .stick { position: sticky; top: 0; background: #d33; color: #fff; padding: 4px 8px; }
  .wrap-hidden { overflow: hidden; }            /* breaks sticky inside */
  .wrap-clip { overflow: clip; }                /* does not */
  .card { position: relative; width: 140px; height: 70px; background: #ccd; margin: 20px; }
  .badge { position: absolute; inset-block-start: -10px; inset-inline-end: -10px; background: #36e; color: #fff; border-radius: 99px; padding: 1px 8px; }
  .captor { height: 120px; border: 2px dashed #999; }
  .captor.on { transform: translateX(0); }      /* captures fixed descendants */
  .pin { position: fixed; top: 0; left: 0; background: #0a0; color: #fff; padding: 2px 6px; }
  button { margin-top: .4rem; }
</style>

<section>
  <div class="scroller" id="s1"><div class="sec"><div class="stick">sticky top:0 (scroll me)</div>content…</div></div>
  <button onclick="s1.firstElementChild.classList.toggle('wrap-hidden')">toggle overflow:hidden on the wrapper</button>
</section>

<section>
  <div class="scroller" id="s2"><div class="wrap-clip"><div class="sec"><div class="stick">sticky inside overflow:clip</div>content…</div></div></div>
  <p>Same header; the wrapper uses <code>overflow: clip</code> and keeps sticking.</p>
</section>

<section>
  <div class="card" id="c"><span class="badge">3</span></div>
  <button onclick="c.dir = c.dir === 'rtl' ? 'ltr' : 'rtl'">toggle dir=rtl (badge follows inline-end)</button>
</section>

<section>
  <div class="captor" id="k"><div class="pin">position: fixed; top:0; left:0</div></div>
  <button onclick="k.classList.toggle('on')">toggle transform on the wrapper</button>
</section>
```

Expected: panel 1 sticks, then stops sticking when you toggle `overflow: hidden` on the wrapper (the wrapper becomes the sticky's scroll container); panel 2 sticks regardless; the badge jumps from the top-right to the top-left corner in `rtl`; the green label pins to the viewport corner until the wrapper gets a `transform`, then it pins to the wrapper's corner.

---

## 8. Real-world applications

- **Badges, close buttons, ribbons:** absolute on a relative container with logical insets.
- **Overlays on images/cards:** `position: absolute; inset: 0` or the grid-stacking alternative (§9).
- **Sticky UI:** page headers, table headers, "sticky add-to-cart", sticky ToC with `align-self: start`, section headings in long scrollers.
- **Fixed UI:** cookie banners, chat widgets, toolbars on mobile; keep them outside animated wrappers.
- **Menus and tooltips:** absolute under a relative trigger wrapper for simple cases; anchor positioning or the popover API for the overflow/clipping-free versions.
- **Maps, charts, drag-and-drop:** absolute coordinates on a relative stage (usually with `translate` for movement).
- **Framework layouts:** app shells with a fixed sidebar/header (`position: fixed` or sticky) and a scrolling main area.

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Layer two things in the same cell | grid with both children in `grid-area: 1 / 1` | In flow, sizes the cell to the larger; no containing-block surprises; no offsets |
| | `position: absolute; inset: 0` | Out of flow; needs a positioned parent; parent doesn't size to it |
| Nudge/animate a box | `translate`/`transform` | Doesn't affect layout, but creates a containing block for `fixed`/absolute descendants (§4.1) |
| | `position: relative` offsets | Also layout-free; animating `top/left` is more costly than transforms (reported; not measured here) |
| Stick on scroll | `sticky` | In flow, bounded by its parent; fragile with `overflow` ancestors |
| | `fixed` | Always visible; reserves no space (add padding/scroll margin) |
| Dropdown/tooltip | absolute under a relative parent | Clipped by a clipping parent *that is its containing block* |
| | portal + JS positioning library | Escapes clipping, extra JS, positioning on scroll/resize |
| | anchor positioning | CSS-only anchoring and fallback flips; check support floors and accessibility wiring |
| | popover/`<dialog>` top layer | Escapes clipping and stacking contexts (Lesson 21) |

---

## 10. Common mistakes and misconceptions

1. **"`absolute` is relative to the parent."** It is relative to the nearest positioned or CB-capturing ancestor, which may be far up the tree (measured).
2. **Forgetting `position: relative` on the container,** so the badge/overlay positions against the page.
3. **Adding `transform`/`filter`/`contain` to a wrapper of fixed or absolute UI** (§4.1).
4. **`overflow: hidden` on the sticky's wrapper or on `body`/page wrappers** (`overflow-x: hidden` makes `overflow-y: auto`, measured).
5. **Sticky without an inset, or inside a parent just as tall as itself,** or as a stretched flex/grid item.
6. **Centering with `top: 50%; left: 50%` and forgetting the translate** (the corner is centered, measured 200,800 vs 190,790).
7. **`inset: 0; margin: auto` without a size:** it stretches instead of centering (measured 400×200).
8. **Using physical `left/right` in components that must work in `rtl`.**
9. **Believing `z-index` works on any element:** it is ignored on `static` boxes (measured). Lesson 20 covers flex/grid items.
10. **Relying on `opacity`-style tricks to "bring forward".** Positioned elements already paint above non-positioned siblings (§4.7).
11. **Using fixed headers without `scroll-margin-top` on anchor targets.**
12. **Thinking `position: relative` creates a stacking context.** It does not (measured). `fixed`/`sticky` do.

---

## 11. Debugging techniques

- **Where did my absolute/fixed element go?** Walk up the ancestors and check `position` and the CB-forming properties of §4.1. This function mirrors the measured table (a diagnostic helper, not a spec algorithm):

```js
function whyPositioned(el) {
  const pos = getComputedStyle(el).position;
  const makesCB = s =>
    s.transform !== 'none' || s.translate !== 'none' || s.rotate !== 'none' || s.scale !== 'none' ||
    s.perspective !== 'none' || s.filter !== 'none' || s.backdropFilter !== 'none' ||
    /layout|paint|strict|content/.test(s.contain) || s.contentVisibility === 'auto' ||
    /transform|perspective|filter/.test(s.willChange);
  const scrolls = s => !['visible', 'clip'].includes(s.overflowX) || !['visible', 'clip'].includes(s.overflowY);
  const out = { position: pos };
  for (let a = el.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (pos === 'absolute' && !out.containingBlock && (s.position !== 'static' || makesCB(s))) out.containingBlock = a;
    if (pos === 'fixed' && !out.containingBlock && makesCB(s)) out.containingBlock = a;
    if (pos === 'sticky' && !out.scrollContainer && scrolls(s)) out.scrollContainer = a;
  }
  if (pos === 'fixed' && !out.containingBlock) out.containingBlock = 'viewport';
  if (pos === 'absolute' && !out.containingBlock) out.containingBlock = 'initial containing block';
  if (pos === 'sticky' && !out.scrollContainer) out.scrollContainer = 'viewport';
  return out;
}
```

  I ran it on six cases in Chrome 153 and it returned the expected answers (absolute in a static wrapper → initial containing block; fixed inside `filter: blur(0)` → the wrapper; fixed inside `opacity: .5` → viewport; sticky inside `overflow: hidden` → the wrapper; inside `overflow: clip` → viewport).
- **Sticky checklist:** inset set? Parent taller than the box? Any ancestor with `overflow` other than `visible`/`clip` (the helper reports the first)? Flex/grid stretch? `display: contents`/table quirks in your markup?
- **Overlay is 0×0:** the container isn't positioned (the overlay is covering the page) or the overlay has no size and no `inset`.
- **DevTools:** the Elements panel shows the computed `position`; hovering a positioned element highlights its box; check "Layout" and "Computed" for `top/left` resolved values. For stacking order questions, see Lesson 20.
- **Quick experiment:** set `outline: 2px solid red` on the suspected containing block and watch where the absolute child lands relative to it.

---

## 12. Best practices

1. Give containers an explicit `position: relative` (or use grid stacking) instead of hoping an ancestor is positioned.
2. Prefer `inset` (and logical inset properties for mirrored UI) over four physical declarations.
3. Prefer `translate`/`transform` for movement, but keep them off wrappers that contain fixed UI or put those elements outside.
4. For sticky: set an inset, keep the parent tall, use `overflow: clip` (not `hidden`) on wrappers that must not scroll, and `align-self: start` in flex/grid.
5. Add `scroll-margin-top` for anchor targets under sticky/fixed headers.
6. Keep fixed/sticky elements few and small (MDN notes the repaint cost) and give mobile safe areas some thought (not measured here).
7. For tooltips/menus, choose by constraint: simple in-flow dropdown → absolute; clipping or stacking trouble → popover/top layer (L21) or anchor positioning; check support floors.
8. Never rely on `z-index` to fix a *containing block* or *overflow* problem; diagnose which of the three (position, overflow, stacking) is the actual cause.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Containing block arithmetic.** A relative box has content 200×100, `padding: 20px`, `border: 5px solid`, `box-sizing: content-box`. An absolute child has `left: 0; top: 0; width: 50%; height: 50%`. What size is the child, and where is its top-left corner relative to the parent's border-box corner?

**E2 — Who captures?** For each declaration on a *static* wrapper say whether it captures (a) an absolute child and (b) a fixed child: `position: relative`, `transform: none`, `translate: 10px 0`, `opacity: .9`, `contain: layout`, `contain: style`, `will-change: opacity`, `container-type: inline-size`, `filter: blur(0)`, `overflow: hidden`.

**E3 — Centering.** A 100×50 absolute box in a 400×200 positioned parent. Predict its position for (a) `inset: 0; margin: auto`, (b) the same without `width`/`height`, (c) `top: 50%; left: 50%`, (d) (c) plus `translate: -50% -50%`.

**E4 — Over-constrained.** Absolute box, `left: 10px; right: 10px; width: 100px` in a 400px parent. Where is it in `ltr` and in `rtl`? What changes if you add `margin-left: auto`?

**E5 — The dead sticky header.** A page has `<div class="page" style="overflow-x: hidden">` wrapping everything and a `position: sticky; top: 0` header inside it. The header scrolls away. Explain with the computed `overflow-y`, give two fixes and one caveat for each.

**E6 — The flat sidebar.** A two-column flex layout has a `position: sticky; top: 1rem` sidebar that never moves. Diagnose and fix. Then do the same for a CSS grid layout.

**E7 — Sticky sweep.** Scroller 200px tall; section 400px; header 40px with `top: 20px`. Predict the header's y inside the scrollport at `scrollTop` 0, 100, 350 and 400.

**E8 — Logical badge.** A badge uses `inset-block-start: 8px; inset-inline-end: 8px` in a 300×200 container. Where is it (from which physical sides) in `ltr`, in `rtl`, and in `writing-mode: vertical-rl`?

**E9 — The clipped menu.** A dropdown is `position: absolute` inside `.card { overflow: hidden }` and is cut off. (a) Why is it clipped *only* when `.card` is positioned, or when it contains the containing block? (b) Give three fixes, ordered from smallest to largest change, with one trade-off each.

**E10 — Choose and map.** For each: back-to-top button, table header, image caption overlay, cookie banner, TOC beside an article, tooltip over a button. (a) Pick a scheme or tool, (b) write the Tailwind classes for two of them, (c) name one situation where your choice breaks.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** The padding box is 240×140, so the child is **120×70** (50% of the padding box). Its top-left is the padding-box corner: **5px right and 5px down** from the border-box corner (the border width). Measured 120×70 at that corner.
- **E2:** (a absolute / b fixed): `position: relative` **yes / no**; `transform: none` no / no; `translate: 10px 0` **yes / yes**; `opacity: .9` no / no; `contain: layout` **yes / yes**; `contain: style` no / no; `will-change: opacity` no / no; `container-type: inline-size` no / no; `filter: blur(0)` **yes / yes**; `overflow: hidden` no / no (all measured).
- **E3:** (a) centered: (150,75) inside the parent (measured (150,775) in the test parent at y=700); (b) with no size the box **stretches** to 400×200; (c) the box's top-left corner is at the centre (200,100); (d) with the translate the box is centered: its corner moves back by half its own size, to (150,75) for this 100×50 box (measured with a 20×20 box: 200,800 → 190,790).
- **E4:** `ltr`: x = **10** (left wins). `rtl`: x = **290** (right wins). With `margin-left: auto` the auto margin absorbs the slack and the box sits at x = **290** (measured) in `ltr`, so with a start-aligned layout the result looks flush to the right; this is the "push to the end" trick.
- **E5:** `overflow-x: hidden` forces `overflow-y` to compute as `auto` (measured), so the wrapper becomes the header's scroll container, and the wrapper doesn't scroll (it grows with content), so nothing triggers sticking. Fixes: (1) `overflow-x: clip` (computed `overflow-y: visible`, measured sticking); caveat: `clip` creates no scroll container and prevents programmatic scrolling, and I did not check the support floor of `overflow: clip`, so check caniuse. (2) Remove the `overflow` rule and prevent the horizontal overflow at its source (find the element that is too wide); caveat: takes debugging effort.
- **E6:** In a flex row with default `align-items: stretch` the sidebar is as tall as the row, so it has no room (measured: 600px tall, scrolled with the page). Fix: `align-self: flex-start` (or `align-items: flex-start` on the row), then it is its content height and sticks. In grid the default `align-self` stretches in the same way; use `align-self: start`. Also confirm no ancestor has `overflow` other than `visible`/`clip`.
- **E7:** y = **20** at 0, **20** at 100, **10** at 350, **−40** at 400 (measured).
- **E8:** `ltr`: 8px from the **top** and the **right**. `rtl`: 8px from the **top** and the **left** (inline-end flips). `vertical-rl`: `block-start` is the **right** side, `inline-end` is the **bottom**, so it sits at the **right**, 8px from the **bottom** (the mapping for `inset-inline-start`/`block-start` was measured: right and top; the `inline-end` = bottom half is the mirror, inferred, not separately measured).
- **E9:** (a) An absolute box is clipped by an ancestor's overflow only if that ancestor is in its containing-block chain: with a **static** `.card` the containing block is further out, so the card's overflow clip doesn't apply (measured: hit-testable outside); once `.card` is the containing block, it clips. (b) Smallest first: (1) make the containing block *not* the card: remove `position` from the card and position the menu against an outer wrapper (trade-off: you now depend on that wrapper's geometry); (2) apply `overflow: hidden` only to the inner element that needs clipping (for example the image wrapper) instead of the whole card (trade-off: markup restructuring); (3) move the menu to the top layer with popover/`<dialog>` or anchor positioning (Lesson 21; trade-off: new semantics and API).
- **E10:** (a) Back-to-top: `position: fixed` (+ `inset-inline-end`, `bottom`). Table header: `position: sticky; top: 0` on `th`. Image caption: grid stacking or absolute `inset-inline: 0; bottom: 0` in a relative figure. Cookie banner: fixed, bottom, outside animated wrappers. TOC: sticky + `align-self: start`. Tooltip: anchor positioning, or absolute under a relative trigger wrapper. (b) Example: `fixed end-4 bottom-4`; `sticky top-0` (Tailwind class names: verify in your version). (c) Fixed breaks under a `transform` ancestor; sticky breaks under `overflow: hidden`/short parents; the absolute tooltip breaks inside a clipping CB; anchored tooltips break where anchor positioning isn't supported (provide a fallback).
</details>

---

## 14. Active recall (without looking)

1. What does each of the five `position` values do about flow, space, and scroll?
2. How do you find the containing block of an absolute box? Of a fixed box?
3. Name six properties that capture a fixed child. Name three stacking-context creators that don't.
4. How do percentage offsets resolve for a relative box in an auto-height parent?
5. Which declarations center an absolute box, and what does `margin: auto` require to center rather than stretch?
6. How does an over-constrained absolute box (`left`, `right`, `width`) resolve in `ltr` and `rtl`?
7. Why does an absolute child of a static `overflow: hidden` wrapper escape the clip?
8. State the five reasons a sticky header "doesn't work".
9. Why does `overflow-x: hidden` break sticky, and what is the replacement?
10. How do `inset-inline-start` and `inset-block-start` map in `rtl` and `vertical-rl`?
11. Which `position` values create a stacking context?
12. Name two ways anchor positioning differs from a normal absolute box.

---

## 15. Interview preparation

**Q1. Absolute vs fixed vs sticky?** Absolute: out of flow, relative to the nearest positioned/CB-capturing ancestor's padding box. Fixed: out of flow, relative to the viewport unless captured by transform-like ancestors. Sticky: in flow, relative until it would leave its scrollport, bounded by its parent.

**Q2. My `position: fixed` element is in the wrong place after I added an animation.** A `transform` (or `filter`, `perspective`, `contain`, `backdrop-filter`, `will-change` of these) on an ancestor made it the containing block; move the element out of that subtree or avoid the property.

**Q3. Why doesn't `position: sticky` work?** Check inset, parent height, ancestor `overflow` (not `visible`/`clip`), and flex/grid stretching.

**Q4. How do you center an absolute element?** `inset: 0; margin: auto` with explicit width/height, or `top/left: 50%` + `translate: -50% -50%`, or put it in a grid/flex container with `place-items: center` (a different mechanism, in flow).

**Q5. Does `position: relative` create a stacking context?** No (by itself, measured); `fixed` and `sticky` do; `z-index` + positioned creates one (L20).

**Q6. Why use logical insets?** To mirror correctly in `rtl` and vertical writing modes without extra rules.

**Q7. Dropdown clipped by `overflow: hidden`: explain and fix.** The container is the containing block and clips; restructure, change the CB, or use top-layer/anchor positioning.

**Q8. What is anchor positioning and when would you not use it?** CSS API to place a box relative to an anchor element with fallbacks; avoid it where your support floor predates Chrome 125/Safari 26/Firefox 147 or where you need a JS fallback you already maintain.

---

## 16. Key takeaways

- Ask three questions: in flow? offsets relative to what? what moves it on scroll?
- `absolute` → nearest positioned **or** transform-like/containment ancestor's padding box; `fixed` → viewport unless captured by the transform-like group (measured table in §4.1).
- Absolute sizing: `left`+`right` stretch; `inset: 0` + size + `margin: auto` centers; over-constrained resolves by direction.
- A static scroller or clipper doesn't affect an absolute child whose CB is further out (measured both).
- Sticky = relative → pinned → pushed out by its parent; five common failures (inset, overflow ancestor, viewport `overflow-x`, short parent, flex/grid stretch).
- Logical insets mirror with `direction` and writing mode (measured mappings).
- `fixed` and `sticky` create stacking contexts; `relative` and `absolute` don't (by themselves).
- Anchor positioning is Baseline newly available (Jan 2026) with sub-feature caveats; accessibility wiring is still your job.

---

## 17. References

- MDN: `position`: <https://developer.mozilla.org/en-US/docs/Web/CSS/position>
- CSS Positioned Layout Module Level 3 (W3C): <https://www.w3.org/TR/css-position-3/>
- MDN: Inset properties glossary: <https://developer.mozilla.org/docs/Glossary/Inset_properties>
- MDN: Logical properties for floating and positioning: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values/Floating_and_positioning>
- MDN: `inset-inline-start` (Baseline widely available since April 2021): <https://developer.mozilla.org/docs/Web/CSS/inset-inline-start>
- web.dev: Logical layout enhancements with flow-relative shorthands: <https://web.dev/logical-property-shorthands/>
- CSS Anchor Positioning Module Level 1 (W3C): <https://www.w3.org/TR/css-anchor-position/>
- web.dev, "New to the web platform in January" (anchor positioning becomes Baseline newly available with Firefox 147): <https://web.dev/blog/web-platform-01-2026>
- Firefox 147 release notes: <https://developer.mozilla.org/en-US/Firefox/Releases/147>
- Chrome for Developers: anchor positioning API (Chrome 125): <https://developer.chrome.com/blog/anchor-positioning-api>
- CSSWG: sticky tracks the nearest scrolling container per axis (csswg-drafts #865, March 2026 minutes): <https://lists.w3.org/Archives/Public/public-css-archive/2026Mar/0368.html>
- MDN: The stacking context: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index/Stacking_context>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 20 — Stacking Contexts and `z-index`.*
