---
layout: default
title: "Lesson 13 — Overflow, Scroll Containers, Replaced Elements, Containing Blocks"
---
# Lesson 13 — Overflow, Scroll Containers, Replaced Elements, Containing Blocks

> Module 4 — Box model and fundamental layout behavior · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [12 — Normal Flow, Formatting Contexts, Margin Collapsing](12_flow_and_formatting_contexts.md) · Next: Review R02 — Values and Box Model *(say `next`)*

**Prerequisites:** [Lesson 11](11_box_model.md) (box areas, percentages, replaced vs non-replaced) and [Lesson 12](12_flow_and_formatting_contexts.md) (BFCs, what creates them, `display: contents` / `none`). This lesson finishes Module 4 and prepares you for positioning (Lessons 19–21) and flex/grid min-size behavior (Lessons 23, 27).

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L12)* List five things that establish a new block formatting context. Which one is the cleanest?
2. *(L12)* Compute the collapsed margin for `30, 20, −10` and say which situations never collapse.
3. *(L12)* `display: none` vs `visibility: hidden` vs `opacity: 0`: which keep their space, which stay in the accessibility tree?
4. *(L11)* What do percentage `padding-top` and `height` refer to?
5. *(L11)* An `<img>` has `width: 100%; padding: 0 16px; border: 1px solid` under `content-box`. What happens, and what's the fix?
6. *(L09)* What does `fit-content` equal in terms of `min-content`, `max-content` and available space?

(Answers: root element, floats, absolutely positioned boxes, `inline-block`, `overflow` other than `visible`/`clip`, `display: flow-root`, `contain: layout/paint`, flex/grid items, table cells; `flow-root` is cleanest · **20**; never: floats, abspos, flex/grid items, BFC boundaries, horizontal margins · `none`: no space, not accessible; `visibility: hidden`: keeps space, not accessible; `opacity: 0`: keeps space, stays accessible and clickable · the containing block's **width**; the containing block's **height** (only if definite) · it overflows by padding + border; use `box-sizing: border-box` · `min(max-content, max(min-content, available))`.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what **overflow** is, distinguish *ink overflow* from *scrollable overflow*, and say which edge content is clipped to.
2. Use `overflow` values (`visible`, `hidden`, `clip`, `scroll`, `auto`) correctly, including the **computed-value conversion** when the two axes differ, and know that `hidden` and `auto` create **scroll containers** and BFCs while `clip` does not.
3. Explain **scrollbar behavior** in layout (classic vs overlay scrollbars, `scrollbar-gutter`, `scrollbar-width`) and avoid layout shift.
4. Build the common recipes: single-line **ellipsis truncation**, scrolling panels, and clipped media.
5. Explain what makes an element **replaced**, how its **intrinsic dimensions and ratio** produce its default size, and use `object-fit`, `object-position`, `width`/`height` attributes and `aspect-ratio` to avoid layout shift.
6. State precisely how the **containing block** is determined for `static`/`relative`/`sticky`, `absolute` and `fixed` boxes, including the properties (`transform`, `filter`, `contain`, …) that *create* a containing block.
7. Predict what percentages and offsets resolve against for positioned elements (padding box vs content box).
8. Diagnose the classic bugs: sticky not sticking, `position: fixed` not fixed, clipped dropdowns, scrollbar layout jump, stretched or squashed images, and flex children refusing to shrink.
9. Apply this in React (portals), Angular (CDK overlay) and Tailwind (`truncate`, `object-cover`, `aspect-video`).

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `overflow-x/y`, `visible/hidden/scroll/auto`, scrollable overflow, scroll containers | **Standard** (CSS2.1, CSS Overflow 3) |
| `overflow: clip` and `overflow-clip-margin` | **Standard** (CSS Overflow 3); `clip` widely implemented (not separately verified); full `overflow-clip-margin` support is uneven: check |
| `scrollbar-gutter`, `scrollbar-width` | **Standard**; Baseline newly available since December 2024 (MDN, web.dev) |
| Replaced elements, intrinsic sizes, default 300×150, `object-fit` | **Standard** (CSS2.1, CSS Images 3); `object-fit` supported since Chrome 32, Firefox 36, Safari 10, Edge 79 (web.dev) |
| `width`/`height` attributes as `aspect-ratio` hint | **Standard** (HTML rendering section) |
| Containing block rules for `absolute`/`fixed` and the list of properties that create one | **Standard** with **cross-engine inconsistencies** noted by the CSSWG; verify in your targets |
| `overscroll-behavior`, `scroll-behavior` | **Standard**; `scroll-behavior` works in Chrome 61, Firefox 36, Safari 15.4. `overscroll-behavior` is not Baseline: the compat data of 2026-12-17 counts Safari as partial |
| React portals, Angular CDK Overlay, Tailwind utilities | **Framework-specific** |

---

## 2. Context and motivation

Lessons 11–12 assumed content *fits*. Reality: text gets longer than designers expected, images arrive in odd sizes, dropdowns must escape their cards, and mobile viewports are small. Three mechanisms govern what happens next:

1. **Overflow**: what to do with content that doesn't fit its box (let it spill, clip it, or make it scroll).
2. **Replaced elements**: boxes whose content is an external resource (image, video, canvas, iframe) with its **own intrinsic size**, which behaves differently from text-filled boxes.
3. **Containing blocks**: the rectangle that percentages and offsets are measured against. For positioned elements it is **not** the parent.

| Symptom | Concept |
|---|---|
| Text pokes out of a fixed-height card | overflow (4.1) |
| Page gets a horizontal scrollbar | scrollable overflow of the viewport (4.1, Lesson 08's `100vw`) |
| Layout jumps 15px when a modal opens | scrollbar gutter (4.3) |
| `position: sticky` does nothing | an ancestor became the scroll container (4.2) |
| Dropdown is cut off by its card | `overflow: hidden` on an ancestor (4.1, 4.9) |
| Image stretched or squashed; page shifts when images load | replaced element sizing (4.5–4.6) |
| `position: absolute` box lands in the wrong place | wrong containing block (4.7) |
| `position: fixed` header scrolls away | an ancestor with `transform`/`filter` is the containing block (4.8) |
| Flex child refuses to shrink | scroll containers have automatic minimum size 0 (4.4; Lesson 23) |

---

## 3. Conceptual explanation (mental model)

### Overflow = content outside a box's edge

Every box has a **padding box** (inside the border). Content that extends beyond it is **overflow**. The `overflow` property decides the fate of that content:

```
 ┌──────── border ───────┐
 │ ┌── padding box ───┐  │         visible: content paints outside, layout of others unaffected
 │ │ content content co│ntent…     hidden / clip: clipped at the padding edge
 │ │ content           │  │        scroll / auto: clipped + scrollable (a scroll container)
 │ └───────────────────┘  │
 └─────────────────────────┘
```

Two different regions:

- **Ink overflow:** where things *paint* (shadows, outlines, transformed children).
- **Scrollable overflow:** the area a scroll container lets you scroll to. It is the union of the padding box and the boxes of descendants (border boxes, plus related margin/padding rules), **but only in the "end" directions**: content that overflows to the **top/left** (in LTR horizontal writing) is cut off and **cannot be scrolled to**.

### Replaced vs non-replaced

- **Non-replaced** boxes get their size from the *content flowing inside them* (text, children).
- **Replaced** boxes get their content from *outside CSS*: the pixels/vector of an image, the frames of a video. They have **intrinsic dimensions** (and/or an intrinsic **aspect ratio**) and CSS positions and sizes the box that holds them.

### Containing block = the measuring frame

```
 For each box, ask: "What rectangle do my percentages and offsets refer to?"

   in normal flow (static/relative/sticky): the content box of the nearest block-container ancestor
   position: absolute: the PADDING box of the nearest ancestor that is "positioned" (or has transform/filter/…)
   position: fixed:    the viewport (unless a transform/filter/… ancestor intervenes)
   the root element:   the initial containing block (viewport-sized, anchored at the canvas origin)
```

---

## 4. Technical explanation

### 4.1 `overflow`: values and effects

| Value | Clips? | Scrollable (user)? | Scroll container? | Notes |
|---|---|---|---|---|
| `visible` (initial) | no | no | no | Content paints outside; doesn't change layout of siblings; may cause an ancestor (or the viewport) to scroll |
| `hidden` | yes, at the **padding edge** | no scrollbars; **but programmatically scrollable** (`scrollTo`, focus, anchors, find-in-page) | **yes** | Creates a BFC |
| `clip` | yes, at the padding edge (can be expanded with `overflow-clip-margin`) | **no, not even programmatically** | **no** | Does *not* establish a BFC; can be combined with `visible` on the other axis |
| `scroll` | yes | scrollbars always shown (if classic scrollbars) | yes | BFC |
| `auto` | yes | scrollbars only when needed | yes | BFC |

- **Longhands:** `overflow-x`, `overflow-y` (and logical `overflow-inline`, `overflow-block`); the shorthand `overflow: <x> <y>?` accepts one or two values.
- **Computed-value rule (the surprise):** if one axis is `visible` or `clip` and the other is **neither**, then `visible` computes to `auto` and `clip` computes to `hidden`. So `overflow-x: hidden; overflow-y: visible` becomes `overflow-y: auto`: you can't have one axis clipped and the other overflowing visibly. (`overflow-x: clip; overflow-y: visible` is allowed.) **The `clip` half of this rule now differs by engine.** Measured with `overflow-x: clip; overflow-y: hidden`: Firefox 162 computes `hidden` / `hidden` and both axes scroll from script; Chrome 159 keeps `clip` / `hidden` and only the y axis scrolls. Don't design around either result. The `visible` → `auto` half is the same in both.
- **Clipping edge:** the **padding box**. Borders aren't clipped by their own element's overflow. The box's own `outline` and `box-shadow` are painted outside and are not clipped by its own overflow, but descendants' shadows, outlines and any content that crosses the padding edge are.
- **Viewport propagation:** the root element's `overflow` applies to the **viewport**; if the root's value is `visible`, `body`'s value is propagated to the viewport instead (and `body` then behaves as `visible`). That's why `body { overflow: hidden }` can lock page scrolling.
- **Replaced elements:** the current Overflow 4 draft says overflow applies to replaced elements and recommends a UA default that clips to the content box (images keep the traditional behavior); details are still being worked out.

### 4.2 Scroll containers and what they imply

A box with `overflow` of `hidden`, `scroll` or `auto` (on either axis) is a **scroll container**. Consequences:

- It **establishes a BFC** (Lesson 12): contains floats, stops margin collapsing with children.
- It **clips** descendants whose containing block is inside it (see 4.9).
- It becomes the **scrollport** (the padding box viewport onto its scrollable content) for descendants' `position: sticky` and scroll-linked features.
- Its **automatic minimum size is 0** when it's a flex or grid item: a scroll container child can shrink below its content size (Lessons 23 and 27). That is why `overflow: auto/hidden` "fixes" flex children that refuse to shrink (although `min-width: 0` is the more honest fix).
- It creates the possibility of **scroll chaining** (`overscroll-behavior`) and **scroll anchoring**.

**`position: sticky` and overflow.** A sticky element sticks relative to its **nearest scroll-container ancestor**. If a wrapper has `overflow: hidden` (or `auto`/`scroll`) you've made *it* the scroller; since it usually doesn't scroll, sticky "does nothing". The common culprit is `overflow-x: hidden` added to a wrapper or `body` to hide a horizontal overflow bug. `overflow: clip` doesn't create a scroll container, so by spec it doesn't hijack sticky (verify in your target browsers); the better fix is to remove the *cause* of the overflow.

### 4.3 Scrollbars and layout

- **Classic scrollbars** occupy layout space *inside the border, outside the padding*: they reduce the content area (that's the `100vw` bug source: `vw` ignores them, Lesson 08). **Overlay scrollbars** (macOS default, mobile) take no space.
- **`scrollbar-gutter: stable`** reserves space for a classic scrollbar even when none is needed, preventing layout shift when content grows past the box; `both-edges` mirrors the gutter on the other side. **Baseline newly available since December 2024.** It only matters for classic scrollbars.
- **`scrollbar-width: auto | thin | none`** (hide visually without disabling scrolling, though hiding the scrollbar hurts discoverability) and **`scrollbar-color`** (Lesson 06) are likewise Baseline newly available (Dec 2024).
- **Scroll lock layout jump.** Setting `overflow: hidden` on `html`/`body` for a modal removes the classic scrollbar → content widens by ~15px → jump. Fix: `html { scrollbar-gutter: stable }`, or compensate with padding.
- **`overscroll-behavior: contain`** stops scroll chaining (a scrolling modal won't scroll the page behind it); **`scroll-behavior: smooth`** animates programmatic/anchor scrolling (respect `prefers-reduced-motion`). (Both standard; not re-verified in this lesson: check support for your targets.)

### 4.4 Recipes

**Single-line truncation with an ellipsis** needs *three* things on a block container with a constrained width:

```css
.truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
```

- `text-overflow` only works on boxes whose overflow is not `visible`, and only for inline content that overflows the **inline-end** edge.
- **In a flex row**, the text's parent item must be allowed to shrink: `min-width: 0` on the flex item (or on the truncating element if it's the item). Otherwise the item's automatic minimum size is its content width and nothing truncates (Lesson 23).

**Scrolling panel:** `max-block-size: 20rem; overflow: auto;` with `overscroll-behavior: contain`.

**Prevent accidental horizontal scroll:** find the cause (`100vw`, wide `pre`, long URL, images without `max-inline-size: 100%`) instead of hiding it with `overflow-x: hidden` on `body`.

**Clip rounded corners:** `border-radius` + `overflow: hidden` (or `clip`) clips children to the rounded padding edge.

### 4.5 Replaced elements and intrinsic dimensions

**Replaced elements** include `<img>`, `<video>`, `<canvas>`, `<iframe>`, `<embed>`, `<object>`, and (in practice) many form controls and inline `<svg>` roots. Their key traits:

- They have **intrinsic dimensions** (width/height, from the resource) and/or an **intrinsic aspect ratio**. Some have **none** until loaded.
- Their content is not styled by CSS (only positioned/sized/clipped); pseudo-elements `::before`/`::after` generally don't apply to them.
- CSS2.1 default sizing when `width` and `height` are `auto`: use the intrinsic size; with only one dimension specified, derive the other from the intrinsic ratio; if there is **no intrinsic size or ratio**, use **300px × 150px** (as for `<canvas>`/`<iframe>`; and if 300px is too wide for the device, the largest 2:1 rectangle that fits).
- Display defaults: `<img>` is `inline` (so the baseline gap from Lesson 12 applies); `<video>`, `<canvas>`, `<iframe>` are inline-level too.

### 4.6 Sizing images and avoiding layout shift

```css
img { max-inline-size: 100%; block-size: auto; }   /* never wider than the container; keep ratio */
```

- **HTML `width`/`height` attributes** are mapped by UAs to a **presentational hint** for `aspect-ratio: auto w / h` (zero-specificity, like an internal inline style). With `height: auto` in CSS, the browser can reserve the correct **aspect ratio before the image loads**, preventing layout shift (CLS). So: **always include `width` and `height` attributes** with the image's intrinsic pixel dimensions, then size with CSS.
- **`aspect-ratio`** (CSS) sets a preferred ratio for any box when at least one dimension is `auto`. For replaced elements with a natural ratio, `aspect-ratio: auto 16/9` uses the natural ratio when known, else 16/9. Full treatment: Lesson 41.
- **`object-fit`** controls how a replaced element's content fits *its content box*:

| `object-fit` | Result |
|---|---|
| `fill` (initial) | stretched to fill; **distorts** the ratio |
| `contain` | scaled to fit entirely; letterboxing |
| `cover` | scaled to cover; **crops** |
| `none` | natural size; may be cropped |
| `scale-down` | the smaller of `none` and `contain` |

`object-position` (default `50% 50%`) chooses which part stays visible, e.g. `object-position: top center` for portraits.

- `object-fit` is an old, stable feature (Chrome 32, Firefox 36, Safari 10, Edge 79 per web.dev).
- Typical card image: `aspect-ratio: 16 / 9; width: 100%; object-fit: cover;`.
- Background images are **not** replaced elements; use `background-size: cover/contain` and `background-position` (Lesson 17). Use `<img>` for content that needs alternative text.

### 4.7 The containing block: determination rules

The **containing block** is the rectangle used to resolve a box's percentages (width/height/padding/margin, and offsets for positioned boxes). It is *not* simply the parent.

| The box's `position` | Its containing block is… |
|---|---|
| `static`, `relative`, `sticky` | the **content box** of the nearest **block container** ancestor (or ancestor that establishes a formatting context: flex/grid container, table cell…) |
| `absolute` | the **padding box** of the nearest ancestor that is **positioned** (`position` ≠ `static`) **or** has a property that creates an absolute containing block (see below); if none, the **initial containing block** |
| `fixed` | the **viewport** (for continuous media); or the nearest ancestor that creates a **fixed** containing block (see below) |
| the root `<html>` | the **initial containing block (ICB)**: viewport-sized, anchored at the canvas origin |

**Properties that make an element the containing block for `absolute` and `fixed` descendants** (MDN's list; the spec text differs slightly per property and **engines have had inconsistencies**: test your targets):

- `transform`, `perspective`, `filter`, `backdrop-filter`, and the individual transform properties `rotate`, `scale`, `translate`: any value other than `none`
- `contain: layout | paint | strict | content`
- `container-type` other than `normal`
- `will-change` naming a property that would create one (such as `transform` or `filter`)
- `content-visibility: auto` (listed by MDN)

An ancestor with `position: relative` is **enough for `absolute`** but **not for `fixed`** (a `fixed` box ignores `relative` ancestors).

**What percentages refer to for positioned boxes** (CSS2.1): for an absolutely positioned box whose containing block is built from a block element, a percentage `width` (and `left/right/top/bottom` percentages, and padding/margin percentages) are computed against the **padding box** of that block, because the padding box is the containing block.

`inset: 0` on an absolutely positioned box makes it fill the containing block's **padding box** (just inside the border).

**JavaScript note:** `offsetParent` approximates the containing block for positioned elements but isn't identical.

### 4.8 The transform / filter containing-block trap

Because `transform` (and friends) creates a containing block for **both** `absolute` and `fixed` descendants, this classic bug appears:

```html
<div class="page" style="transform: translateZ(0)">   <!-- or filter, will-change: transform, contain: paint … -->
  <header style="position: fixed; top: 0">…</header>
</div>
```

The header is "fixed" relative to `.page`, not the viewport: it scrolls with the content. Modals, tooltips and dropdowns inside animated/transformed ancestors suffer the same. **Fixes:** remove the property from the ancestor (animate a different element), move the fixed UI **out** of that subtree (portal/teleport to `body`), or restructure. Framework-wise: React `createPortal`, Angular CDK Overlay, Vue `Teleport`.

### 4.9 Overflow vs containing blocks (who gets clipped)

An `overflow` ancestor clips a descendant only if that ancestor **lies in the descendant's containing-block chain**, loosely: if the descendant's containing block is *the overflow element or inside it*. An absolutely positioned box whose containing block is an ancestor **outside** (above) the `overflow: hidden` element is **not clipped** by it; a `position: fixed` box is clipped only by overflow of a containing block ancestor (e.g., a transformed ancestor), not by ordinary scroll containers between it and the viewport. This is why:

- A dropdown inside `overflow: hidden` card is clipped **if** the card (or something inside it) is its containing block. Making an *outer* ancestor the positioned one (and the card non-positioned) lets the menu escape: but that is fragile; a **portal** is robust.
- Sticky and absolute behaviors depend on *which ancestor is the scroller and which is the containing block*: name both before debugging.

### 4.10 Support summary (checked at time of writing; re-check)

| Feature | Status |
|---|---|
| `overflow: visible/hidden/scroll/auto` | universal |
| `overflow: clip` | widely implemented (not separately verified) |
| `scrollbar-gutter`, `scrollbar-width` | Baseline newly available (Dec 2024) |
| `object-fit`, `object-position` | supported since Chrome 32 / Firefox 36 / Safari 10 / Edge 79 |
| `width`/`height` → `aspect-ratio` hint | implemented in modern engines (Chromium, Firefox, WebKit adopted it per bug reports) |
| Containing-block creation by `transform`/`filter`/`contain`/`will-change` | implemented with known per-property inconsistencies |
| `overflow-clip-margin` (all longhands) | not Baseline: Chrome 90 (partial), Firefox 102, no Safari |

---

## 5. Syntax and examples

### Example A: Truncation (plain and in a flex row)

```css
.title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* inside a flex row: let the item shrink below its content width */
.row   { display: flex; gap: .5rem; }
.row .title { min-width: 0; flex: 1; }
```

### Example B: Scrollable panel with stable gutter

```css
.panel {
  max-block-size: 20rem;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;        /* no layout shift when the scrollbar appears */
}
```

### Example C: Sticky header that survives (and the overflow trap)

```css
/* Broken: .layout is now the scroll container; the header sticks to IT (which doesn't scroll) */
.layout { overflow-x: hidden; }
.header { position: sticky; top: 0; }

/* Better: fix the cause of the overflow; or clip without creating a scroll container */
.layout { overflow-x: clip; }       /* verify in your target browsers */
```

### Example D: Images that never shift the layout

```html
<img src="hero.jpg" width="1200" height="675" alt="Mountain lake at sunrise">
```

```css
img { max-inline-size: 100%; block-size: auto; display: block; }
.card img { inline-size: 100%; aspect-ratio: 16 / 9; object-fit: cover; object-position: center 30%; }
```

### Example E: Absolute badge in a card (containing block done right)

```css
.card  { position: relative; }                 /* establishes the containing block for the badge */
.badge { position: absolute; inset-block-start: .5rem; inset-inline-end: .5rem; }
```

### Example F: The transform trap and the portal fix

```jsx
// React: render fixed overlays into document.body so no transformed ancestor can capture them
import { createPortal } from 'react-dom';
function Modal({ children }) {
  return createPortal(<div className="modal">{children}</div>, document.body);
}
```

```css
.modal { position: fixed; inset: 0; display: grid; place-items: center; }
```

### Example G: Frameworks

```css
/* Angular: component styles are scoped, but the containing block rules are global DOM/box behavior */
:host { display: block; position: relative; }   /* host as a positioning context for its absolute children */
```

```html
<!-- Tailwind -->
<p class="truncate">Very long title…</p>                      <!-- overflow-hidden text-ellipsis whitespace-nowrap -->
<img class="aspect-video w-full object-cover" src="…" alt="…">  <!-- aspect-ratio: 16/9; object-fit: cover -->
<div class="relative"><span class="absolute top-2 right-2">New</span></div>
<div class="overflow-clip">…</div>                             <!-- overflow: clip -->
```

*Framework-specific notes:*
- Angular CDK Overlay and React portals exist precisely because of 4.8–4.9: overlays render in a top-level container to avoid clipping and transformed containing blocks.
- Tailwind's `truncate` includes all three declarations; in a flex row you still need `min-w-0` on the flex item.
- Animating a wrapper with `transform` (e.g., page transitions, Framer Motion) silently changes the containing block of any `fixed` descendants.

---

## 6. Step-by-step behavior

### 6.1 Resolving an absolutely positioned child

```css
.card  { position: relative; width: 300px; height: 200px; padding: 20px; border: 5px solid; /* content-box */ }
.child { position: absolute; inset: 0; }
```

1. `.child`'s containing block = the **padding box** of `.card`: `300 + 20 + 20` = **340px** wide, `200 + 40` = **240px** tall, starting just inside the border.
2. `inset: 0` → the child fills that padding box: **340 × 240**.
3. With `.child { width: 50%; left: 10%; padding-top: 10% }`: `width` = **170px**, `left` = **34px**, `padding-top` = **34px** (percent padding and margin refer to the containing block's *width*: here the 340px padding-box width).

### 6.2 Where overflow is clipped, and what's scrollable

For `.box { width: 200px; height: 100px; padding: 10px; border: 2px solid; overflow: auto }`:

1. Scrollport = the **padding box**: 220 × 120.
2. Content taller than 100px extends past the content box into the end padding; the **scrollable overflow area** = union of the padding box and descendants' boxes (it grows downward and rightward).
3. A child with `margin-left: -50px` overflows to the **left**: that part is clipped and **unreachable** by scrolling (in LTR).

### 6.3 `position: fixed` inside a transformed ancestor

1. The browser walks up from the header looking for a fixed-position containing block.
2. It meets `.page { transform: translateZ(0) }` → this is the containing block.
3. The header's `top: 0` is measured from `.page`'s **padding box**, and it **moves with `.page`**. Remove the transform (or portal the header) and the walk continues to the viewport.

### 6.4 Sizing an `<img width="400" height="250">` (intrinsic 400 × 250)

| CSS | Result in a 300px-wide container |
|---|---|
| none | 400 × 250 (overflows the container) |
| `width: 100%` | 300 × 187.5 (height derived from the ratio; `height: auto` default for the box) |
| `max-width: 100%; height: auto` | 300 × 187.5 |
| `width: 100%; height: 100px` | 300 × 100: **distorted** (`object-fit: fill`) |
| `width: 100%; height: 100px; object-fit: cover` | 300 × 100, ratio kept, **cropped** |
| before the image loads (attributes + `height: auto` + `max-width: 100%`) | the box reserves 300 × 187.5 via the aspect-ratio hint |

---

## 7. Visual demonstration

### Overflow values on a 3-line box with 5 lines of content

```
 visible            hidden             clip               auto/scroll
 ┌────────┐         ┌────────┐         ┌────────┐         ┌────────┐▲
 │ line 1 │         │ line 1 │         │ line 1 │         │ line 1 ││
 │ line 2 │         │ line 2 │         │ line 2 │         │ line 2 │▼
 │ line 3 │         │ line 3 │         │ line 3 │         └────────┘ scrolls
 └────────┘         └────────┘         └────────┘
  line 4  ← spills  (4,5 clipped;      (4,5 clipped;      scroll container + BFC
  line 5            scroll container)   NOT a scroller)
```

### Which rectangle is the containing block?

```
 <html>                       ← ICB (viewport-sized)
  └ .page (transform!)        ← containing block for abs AND fixed descendants below
     └ .card (position: relative)   ← containing block for abs descendants (padding box)
        ├ .badge (absolute)  → measured from .card's padding box
        └ .menu  (fixed)     → measured from .page (because of the transform), not the viewport
```

### Replaced element sizing with `object-fit`

```
 box 300×100, image 400×250
 fill:    [██████████████]  stretched
 contain: [   ████████   ]  whole image, side gaps
 cover:   [██████████████]  cropped top/bottom
 none:    [   ████████   ]  natural size, centered, clipped to the box
```

**Try it:** DevTools → Elements: hover an absolutely positioned element to see its offsets; in the Styles pane toggle `position`/`transform` on ancestors and watch the element jump. Use the Layout/Elements badges for scroll containers (where available) and the **Computed → Layout** section for used sizes.

---

## 8. Real-world applications

- **Cards and lists:** single-line truncation, rounded media clipping, scrollable lists with `scrollbar-gutter`.
- **Dashboards:** nested scroll containers (sidebar, main, table body) with sticky headers; careful `overflow` placement.
- **Modals, popovers, dropdowns, tooltips:** top-layer/portal placement to escape clipping and transformed ancestors.
- **Media-heavy pages:** `width`/`height` attributes + `aspect-ratio` + `object-fit` for stable image grids (CLS).
- **Chat/code UIs:** scrollable regions, `overscroll-behavior`, stick-to-bottom behaviors.
- **Positioned UI inside components:** badges, ribbons, close buttons relative to a `position: relative` host.
- **Animations:** understanding that `transform` creates containing blocks and stacking contexts (next module).

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Clip content | `overflow: hidden` | `overflow: clip` | `hidden` creates a scroll container and BFC (programmatically scrollable; can break sticky); `clip` doesn't, but disables all scrolling and is newer |
| Hide a horizontal overflow bug | `overflow-x: hidden` on body | fix the cause | hiding masks the bug and can break sticky and a11y; fixing the cause is correct |
| Prevent scrollbar jump | `scrollbar-gutter: stable` | padding compensation | gutter is declarative (Baseline Dec 2024); padding works in older engines but is fragile |
| Fit images | `object-fit: cover` on `<img>` | `background-size: cover` | `<img>` keeps semantics/alt, lazy loading and `srcset`; backgrounds are decorative |
| Reserve image space | `width`/`height` attrs | CSS `aspect-ratio` | attrs map automatically from the file's dimensions; CSS ratio is useful for art-directed crops |
| Position overlay | portal to `body` | `position: absolute` inside the card | portal escapes clipping/transforms; inline is simpler but fragile |
| Truncate | single-line ellipsis recipe | multi-line clamp (`line-clamp`; later lesson) | single-line is stable everywhere; multi-line support/behavior differs |
| Make flex children shrink | `min-width: 0` | `overflow: hidden` | `min-width: 0` states intent; `overflow` also clips |

---

## 10. Common mistakes and misconceptions

1. **Thinking `overflow: hidden` on one axis leaves the other `visible`.** It computes to `auto`.
2. **Using `overflow-x: hidden` on `body`/wrappers to hide a stray overflow**, and then losing `position: sticky` or hiding real content.
3. **Expecting `text-overflow: ellipsis` to work without `overflow` ≠ `visible` and `white-space: nowrap`**, or inside a flex item without `min-width: 0`.
4. **Assuming the containing block is the parent.** For `absolute` it's the nearest *positioned* (or transform/filter/contain) ancestor's **padding box**.
5. **Putting `position: relative` on the wrong element** (or none), so a badge anchors to the page.
6. **Expecting `position: fixed` to ignore `transform`/`filter`/`contain` ancestors.** It doesn't.
7. **Percent `top/left/width` on absolutely positioned boxes measured against the content box.** It's the padding box.
8. **Scrolling to content that overflowed to the top/left**: it's unreachable.
9. **Using `overflow: hidden` to create a BFC** and clipping shadows, dropdowns, focus rings.
10. **Omitting `width`/`height` on images** and letting them cause layout shift; or setting `height: 100px; width: 100%` and distorting them (default `object-fit: fill`).
11. **Treating `scrollbar-width: none` as harmless**: hiding scrollbars can remove an affordance.
12. **Believing `overflow: clip` allows programmatic scrolling.** It doesn't.
13. **Expecting an `overflow: hidden` ancestor to clip every descendant:** boxes whose containing block is *outside* it aren't clipped.
14. **Forgetting classic scrollbars take layout space** (and `100vw` doesn't include that).

---

## 11. Debugging techniques

- **Find the overflowing element:** run in the console:
  `[...document.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth)` (scroll containers or overflowing boxes), or compare `document.documentElement.scrollWidth` with `clientWidth` to detect horizontal page overflow.
- **Outline everything** (`* { outline: 1px solid rgb(255 0 0 / .4) }`) to see who's wider than the viewport.
- **Who is the scroll container?** Walk up from the sticky element: any ancestor with `overflow` ≠ `visible/clip` on either axis (the Computed pane shows `overflow-x/y`).
- **Who is the containing block?** Toggle `position`, `transform`, `filter`, `contain`, `will-change` on ancestors in the Styles pane; watch the absolutely/fixed positioned child jump. Use the element's offsets overlay and `el.offsetParent` as a hint.
- **Clipped dropdown?** Temporarily set `overflow: visible` on ancestors; if it appears, you've found the clipper. Fix with a portal.
- **Image problems:** inspect the Computed `width/height`, the **intrinsic size** (hover in DevTools shows rendered vs intrinsic), `object-fit`, and whether `width/height` attributes exist.
- **Scroll jumps:** toggle `scrollbar-gutter: stable` on `html`.
- **Flex child not shrinking:** add `min-width: 0` and see if it truncates.

---

## 12. Best practices

- Put `overflow` on the element that *should* scroll or clip; don't sprinkle `overflow-x: hidden` to hide bugs.
- Prefer `overflow: clip` when you only want clipping and no scroll container (check support), `hidden` when you need a BFC/scroll container semantics.
- Add `scrollbar-gutter: stable` to scrollable regions (and `html` if you toggle scroll locks).
- Always set `width` and `height` attributes on `<img>`/`<video>` and use `max-inline-size: 100%; block-size: auto`; use `object-fit` for fixed-ratio crops.
- Make **positioning context explicit**: put `position: relative` on the component host that owns absolute children.
- Don't animate `transform`/`filter` on ancestors of `fixed` UI; portal overlays to a top-level container.
- Provide `min-width: 0` on flex/grid children that must truncate or shrink.
- Never hide scrollbars on content where scrolling is the only way to reach controls.
- Test with long strings, tiny viewports, large text settings and RTL.
- When debugging positioned elements, **name both** the containing block and the nearest scroll container.

---

## 13. Exercises

**E1: Computed overflow.** What are the computed `overflow-x` and `overflow-y` for: (a) `overflow-x: hidden; overflow-y: visible` (b) `overflow-x: clip; overflow-y: visible` (c) `overflow-x: clip; overflow-y: auto` (d) `overflow: scroll hidden`?

**E2: Truncation.** Write the CSS for a one-line title that truncates with an ellipsis; then make it work as a flex item next to a 2rem icon in a row.

**E3: Sticky bug.** A `position: sticky; top: 0` header inside `.layout { overflow-x: hidden }` doesn't stick. Explain the mechanism and give two fixes.

**E4: Containing blocks.** For an `absolute` `.pop`, name its containing block in each case: (a) parent is `position: relative` (b) no ancestor is positioned (c) grandparent has `transform: translateX(0)` and the parent is static (d) parent is `display: flex` but static, grandparent `position: relative` (e) ancestor has `contain: layout`. And for a `fixed` `.bar`: (f) no special ancestor (g) ancestor has `filter: blur(0)`.

**E5: Compute.** `.card { position: relative; width: 300px; height: 200px; padding: 20px; border: 5px solid; box-sizing: content-box }` and `.child { position: absolute; width: 50%; left: 10%; top: 0; padding-top: 10% }`. Give the child's `width`, `left` offset and `padding-top` in px. Where does `top: 0` measure from?

**E6: Fixed bar bug.** A `position: fixed; bottom: 0` toolbar scrolls with the page after wrapping the app in a div with `transform: scale(1)`. Explain and give two fixes.

**E7: Images.** `<img width="400" height="250">` (intrinsic 400×250) in a 300px container. Give the rendered size for (a) `width: 100%` (b) `max-width: 100%; height: auto` (c) `width: 100%; height: 100px` (d) the same as (c) plus `object-fit: cover` (e) before loading, with attributes and `max-width: 100%; height: auto`.

**E8: Layout jump.** Opening a modal sets `document.body.style.overflow = 'hidden'`, and the page content shifts 15px right. Explain and fix without JavaScript measurement.

**E9: Which creates what?** For each: `overflow: hidden`, `overflow: clip`, `overflow: auto`, `display: flow-root`, `contain: paint`: does it (i) create a scroll container, (ii) establish a BFC, (iii) become the containing block for `absolute`/`fixed` descendants? (State uncertainties.)

**E10: Interview-style.** In four sentences: why isn't an absolutely positioned child positioned relative to its parent by default, what three things make an ancestor its containing block, and why do dropdowns inside `overflow: hidden` cards get clipped?

**Self-check answers**

<details markdown="1">
<summary>Show answers (try first!)</summary>

**E1.** (a) `overflow-x: hidden`, `overflow-y: auto` (visible becomes auto). (b) both stay: `clip` / `visible`. (c) By the classic rule `overflow-x: hidden`, `overflow-y: auto` (clip becomes hidden because the other axis is neither visible nor clip); Firefox 162 gives this, Chrome 159 keeps `clip` / `auto` (4.1). (d) `overflow-x: scroll`, `overflow-y: hidden`.

**E2.** `.title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`. In a flex row: `.row { display: flex; align-items: center; gap: .5rem } .icon { flex: none; inline-size: 2rem } .title { min-width: 0; flex: 1 }`: `min-width: 0` lets the item shrink below its content width so the truncation can occur.

**E3.** `overflow-x: hidden` makes `.layout` a scroll container, and `sticky` sticks relative to the nearest scroll-container ancestor (its scrollport), which doesn't scroll. Fixes: remove the `overflow-x: hidden` and fix the true cause of overflow; or use `overflow-x: clip` (no scroll container; verify in targets); or move the overflow rule to an element that is not an ancestor of the sticky header.

**E4.** (a) parent's padding box. (b) the initial containing block. (c) the grandparent (transform creates the containing block). (d) grandparent (flex doesn't make a containing block for abspos by itself; the nearest positioned ancestor does). (e) the ancestor with `contain: layout`. (f) the viewport. (g) the ancestor with the filter (per MDN's list; filter inconsistencies exist: test).

**E5.** Containing block = `.card`'s padding box: 340 × 240. `width` = 50% × 340 = **170px**; `left` = 10% × 340 = **34px** from the padding edge's left; `padding-top` = 10% of the containing block **width** = **34px**. `top: 0` measures from the **top edge of the padding box** (just inside the top border).

**E6.** `transform` (even `scale(1)`) makes the wrapper the containing block for `fixed` descendants, so the toolbar is positioned relative to it and scrolls with it. Fixes: remove the `transform` from the wrapper (or from anything that doesn't need it, and animate a child instead), or render the toolbar outside the transformed subtree (portal to `body`).

**E7.** (a) 300 × 187.5. (b) 300 × 187.5. (c) 300 × 100: distorted (`fill`). (d) 300 × 100 with the ratio kept; the image is scaled to cover and cropped. (e) The box reserves 300 × 187.5 using the aspect-ratio hint from the attributes.

**E8.** Removing the page scrollbar (a classic scrollbar occupies ~15px) widens the viewport's content area, so centered or fluid content moves. Fix: `html { scrollbar-gutter: stable }` (Baseline newly available since Dec 2024) so the space is reserved whether or not the scrollbar is present; with overlay scrollbars there is no shift.

**E9.** `overflow: hidden`: (i) yes (ii) yes (iii) no. `overflow: clip`: (i) no (ii) no (iii) no. `overflow: auto`: yes / yes / no. `display: flow-root`: no / yes / no. `contain: paint`: (i) no (ii) yes (iii) yes (layout and paint containment create containing blocks per MDN's list; engine consistency varies: verify).

**E10.** The containing block for `absolute` is the nearest *positioned* ancestor, not the parent, so an unpositioned parent isn't a reference frame. Anything with `position` ≠ `static`, or a `transform`/`filter`/`perspective`/`backdrop-filter`, or `contain: layout/paint` (or `container-type`, `will-change` of those) can be the containing block. `overflow: hidden` clips descendants whose containing block is inside the clipping box, so a menu positioned relative to the card is cut at the card's padding edge; a portal gives it a containing block outside.

</details>

---

## 14. Active recall (without looking)

1. What's the difference between ink overflow and scrollable overflow? Which direction of overflow is unreachable?
2. List `overflow` values and say which create a scroll container and a BFC.
3. What does `overflow-x: hidden; overflow-y: visible` compute to?
4. Name the three declarations for single-line ellipsis and the extra rule needed in a flex row.
5. What are the default sizing rules for a replaced element with auto width/height? What is the 300×150 rule?
6. How do `width`/`height` attributes prevent layout shift? What is `object-fit: cover`?
7. Give the containing-block rules for `static`, `absolute`, `fixed`. What does the percentage refer to for absolute boxes?
8. List five properties that make an ancestor a containing block for `fixed` descendants.
9. Why can `overflow-x: hidden` break `position: sticky`?
10. What does `scrollbar-gutter: stable` do, and what is its Baseline status?
11. *(L12)* What are the three effects of a BFC?
12. *(L11)* What do percentage margins and padding refer to?

*(Re-asked in Review R02.)*

---

## 15. Interview preparation

**Q1. What's the difference between `overflow: hidden` and `overflow: clip`?**
*Model answer:* Both clip at the padding edge. `hidden` creates a scroll container (still programmatically scrollable), establishes a BFC and can affect sticky; `clip` doesn't create a scroll container or BFC and forbids any scrolling (and supports `overflow-clip-margin`). It's newer, so check support.

**Q2. A `position: sticky` header doesn't stick. Why?**
*Model answer:* Sticky sticks to the nearest scroll-container ancestor; an ancestor with `overflow: hidden/auto/scroll` (often `overflow-x: hidden` added to hide a horizontal overflow) became the scroller, but it doesn't scroll. Fix the cause of overflow, remove or move the overflow rule, or use `clip`; also make sure the sticky element has an offset (`top`) and room to travel within its parent.

**Q3. How is the containing block of an absolutely positioned element determined?**
*Model answer:* The padding box of the nearest ancestor that is positioned, or that creates one via `transform`, `filter`, `perspective`, `backdrop-filter`, `contain: layout/paint`, `container-type`, or `will-change` for those; otherwise the initial containing block. Percentages and `inset` refer to that padding box.

**Q4. Why does my `position: fixed` header scroll?**
*Model answer:* An ancestor with `transform` (or `filter`, `contain`, etc.) becomes the containing block for fixed descendants, so "fixed" is relative to it. Remove the property or portal the fixed element outside.

**Q5. How do you prevent image layout shift and distortion?**
*Model answer:* Provide `width`/`height` attributes (browsers map them to an aspect-ratio hint), use `max-inline-size: 100%; block-size: auto`, and if you force a box ratio use `aspect-ratio` plus `object-fit: cover|contain` and `object-position`.

**Q6. (Senior) A modal opening causes a layout jump and the dropdown inside a card is clipped. Diagnose both and fix them robustly.**
*Model answer:* The jump comes from `body { overflow: hidden }` removing the classic scrollbar: reserve the gutter with `scrollbar-gutter: stable` on `html`. The dropdown is clipped because the card (an `overflow: hidden` ancestor) is in its containing-block chain: render it in a portal/popover layer outside, or use top-layer features (later lessons), instead of fighting with `z-index`/`overflow`.

**Q7. (Senior) A flex child with long text overflows the row instead of shrinking. Why and what are the options?**
*Model answer:* A flex item's automatic minimum size is its min-content size, so it can't shrink below its longest unbreakable run. Options: `min-width: 0` on the item (the honest fix), `overflow: hidden/auto` on the item (scroll containers have automatic minimum size 0), or `overflow-wrap: anywhere` (Lesson 14). Then add truncation or wrapping as appropriate.

---

## 16. Key takeaways

- **Overflow** spills past the padding edge; `visible` paints outside, `hidden`/`auto`/`scroll` clip and create **scroll containers + BFCs**, `clip` only clips. One axis non-visible converts the other `visible` → `auto`.
- Scrollable overflow only extends to the **end** sides (right/bottom in LTR); top/left overflow is unreachable.
- Scrollbars take layout space (classic): use **`scrollbar-gutter: stable`** (Baseline Dec 2024) to prevent jumps; don't hide overflow bugs with `overflow-x: hidden` (breaks sticky).
- **Replaced elements** have intrinsic size/ratio (default 300×150 when none); use `width`/`height` attributes + `max-inline-size: 100%; block-size: auto`, `aspect-ratio`, `object-fit`, `object-position`.
- **Containing block**: static → nearest block container's **content box**; absolute → nearest positioned/transformed ancestor's **padding box**; fixed → viewport, unless `transform`/`filter`/`contain`/… ancestor; root → initial containing block.
- `transform`, `filter`, `backdrop-filter`, `perspective`, `contain: layout/paint`, `container-type`, and `will-change` for those create containing blocks: engines differ in details.
- Overlays belong in a **portal** or top layer, outside clipping and transformed ancestors.
- Name **both** the scroll container and the containing block when debugging positioned UI.

---

## 17. References

- CSS 2.1 §10.1 Containing block, §10.3.2/10.3.4 replaced widths, §11 Visual effects (overflow, clip): <https://www.w3.org/TR/CSS21/visudet.html> · <https://www.w3.org/TR/CSS21/visufx.html>
- CSS Overflow Module Level 3 (overflow, `clip`, `scrollbar-gutter`): <https://www.w3.org/TR/css-overflow-3/> · Level 4 (replaced elements, `overflow-clip-margin`): <https://www.w3.org/TR/css-overflow-4/>
- CSS Positioned Layout Module Level 3 (containing blocks): <https://www.w3.org/TR/css-position-3/>
- CSS Images Module Level 3 (`object-fit`, `object-position`, default object size): <https://www.w3.org/TR/css-images-3/>
- MDN: Layout and the containing block: <https://developer.mozilla.org/docs/Web/CSS/Containing_block>
- MDN: `scrollbar-gutter`: <https://developer.mozilla.org/docs/Web/CSS/scrollbar-gutter>
- web.dev: CSS `scrollbar-gutter` and `scrollbar-width` are Baseline newly available: <https://web.dev/blog/baseline-scrollbar-props>
- web.dev: Responsive images (`object-fit`, `aspect-ratio`): <https://web.dev/learn/design/responsive-images>
- Jake Archibald: Avoiding `<img>` layout shifts: `aspect-ratio` vs `width` and `height` attributes: <https://jakearchibald.com/2022/img-aspect-ratio/>
- CSSWG thread on containing-block-creating properties (inconsistencies): <https://lists.w3.org/Archives/Public/public-css-archive/2025Apr/0564.html>
- Support data (re-check before shipping): <https://caniuse.com/>

---

*Say `next` for Review R02: Values and Box Model.*
