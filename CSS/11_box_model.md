---
layout: default
title: "Lesson 11 — The Box Model and Sizing"
---
{% raw %}

# Lesson 11 — The Box Model and Sizing

> Module 4 — Box model and fundamental layout behavior · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [10 — Color, Color Spaces, and Gradients](10_color_and_gradients.md) · Next: Lesson 12 — Normal Flow, Formatting Contexts, Margin Collapsing *(say `next`)*

**Prerequisites:** [Lesson 08](08_units.md) (percent references, `rem`, viewport units) and [Lesson 09](09_sizing_keywords_and_math.md) (`auto`, `min-content`, `fit-content`, `min()`/`max()`/`clamp()`). Lesson 04's *computed vs used* distinction matters again here: almost everything in this lesson is about **used values**.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L08)* For `padding-top: 10%`, what is the 10% of?
2. *(L09)* In a normal-flow block, what does `width: auto` give? What about on a float?
3. *(L09)* What is `clamp(MIN, VAL, MAX)` in terms of `min()` and `max()`? Which wins if MIN > MAX?
4. *(L10)* Why does `opacity: .5` change more than a `rgb(0 0 0 / .5)` background?
5. *(L04)* At which stage does `width: 50%` become a pixel value?
6. *(L03)* What is the specificity of `.card .title`? Does an inline `style=""` beat it?

(Answers: the **width** of the containing block · stretch to fill the containing block (minus its own margin/border/padding) · shrink-to-fit (`fit-content`) · `max(MIN, min(VAL, MAX))`; MIN wins · `opacity` fades the whole subtree (text, children) and creates a stacking context; alpha affects only that paint · at layout (used value) · `(0,2,0)`; yes, inline normal declarations win over any author selector.)

---

## 1. Learning objectives

After this lesson you can:

1. Draw the CSS box (content, padding, border, margin) and say what each edge/area does for **layout** and for **painting**.
2. Predict the rendered size of a box under `box-sizing: content-box` and `border-box`, including when `padding + border` exceeds the specified `width`.
3. Apply the **horizontal constraint equation** for block-level, non-replaced boxes in normal flow, including `auto` margins, centering, and the **over-constrained** rule.
4. Explain how `min-width`/`max-width` (and the height versions) combine with `width`, and who wins when they conflict.
5. State what percentage `width`, `height`, `padding` and `margin` refer to and why `height: 50%` often does nothing.
6. Explain why a border with no `border-style` doesn't render and why `outline` and `box-shadow` don't affect layout.
7. Use **logical properties** (`inline-size`, `margin-inline`, `padding-block`) and map them to physical sides under different writing modes.
8. Describe how inline (non-replaced) boxes differ: no `width`/`height`, vertical margins ignored.
9. Debug box-size issues with DevTools' box-model diagram and the computed pane.
10. Apply this in React, Angular and Tailwind (Preflight resets).

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Box areas, `box-sizing`, margin/padding/border semantics | **Standard** (CSS2.1, CSS Box Model 3, CSS Sizing 3); long-available |
| The horizontal constraint equation and over-constrained rule (CSS2.1 §10.3.3) | **Standard** (CSS2.1) and tested by cross-browser conformance tests |
| min/max resolution algorithm (CSS2.1 §10.4) | **Standard** |
| Logical properties (`inline-size`, `margin-inline`, …) | **Standard** (CSS Logical Properties 1); broadly supported |
| `margin-trim` | **Standard track (CSS Box 4)**, **implementation-limited and unstable**: see 4.10 |
| `box-sizing: padding-box` | **Removed**: don't use |
| "Reset everything to `border-box`" | **Convention** |
| Preflight, utility classes | **Framework-specific (Tailwind)** |

---

## 2. Context and motivation

Every visible thing on a page is a rectangle. Layout is the art of answering two questions about each rectangle: **how big is it?** and **where does it go?** This lesson is about *how big*, in the simplest layout mode (normal flow). Nearly every real-world "mystery overflow" comes from one of five misunderstandings:

- Which part of the box does `width` measure? (`content-box` vs `border-box`)
- What does `width: auto` do versus `width: 100%`?
- Which sizing rule wins when `width`, `min-width` and `max-width` disagree?
- What do percentages refer to?
- Which things are *in* the box (padding, border, margin) and which merely *paint near* it (outline, shadow)?

| If your problem is… | Look at… |
|---|---|
| "adding padding made it wider / overflow" | `box-sizing`, `width: 100%` vs `auto` |
| "I can't center this block" | `margin-inline: auto` needs a definite `width` (4.3) |
| "`height: 50%` does nothing" | containing block height isn't definite (4.7) |
| "a gap I can't remove between elements" | margins, margin collapsing (Lesson 12), inline whitespace |
| "my border doesn't show" | `border-style` (4.1) |
| "it's too wide on small screens" | `max-width`, `min()`, `min-width` (4.5) |

---

## 3. Conceptual explanation (mental model)

### Every element generates **boxes**; layout works on the box tree

The DOM tree is not what layout sees. Style resolution produces a **box tree**: `display: none` generates no box; `display: contents` generates none for the element itself (its children still get boxes); pseudo-elements generate boxes; block containers may generate **anonymous boxes** (Lesson 12). Each box has four nested rectangles:

```
 ┌───────────────────────── margin box ─────────────────────────┐
 │   margin (transparent; separates from neighbors)             │
 │   ┌───────────────────── border box ─────────────────────┐   │
 │   │  border (painted line)                                │   │
 │   │  ┌─────────────── padding box ────────────────────┐   │   │
 │   │  │  padding (inside space; background shows here)  │   │   │
 │   │  │  ┌──────────── content box ───────────────┐     │   │   │
 │   │  │  │ content: text, children, the image     │     │   │   │
 │   │  │  └─────────────────────────────────────────┘     │   │   │
 │   │  └──────────────────────────────────────────────────┘   │   │
 │   └────────────────────────────────────────────────────────┘   │
 └───────────────────────────────────────────────────────────────┘
```

### Three questions to ask of any box

1. **Which box does the number refer to?** (`width` measures the content box by default; `box-sizing` changes that.)
2. **Who decides the number?** (you, the content, or the container: Lesson 09.)
3. **What happens when constraints disagree?** (CSS defines an exact precedence: 4.3 and 4.5.)

### Used values again

`width: auto`, `margin: auto`, `%` and the min/max clamps are all resolved at layout. The browser first computes a **tentative** width, then **clamps** it with `max-width`, then with `min-width`, then solves the margin equation. DevTools' computed pane shows the result (the used value).

---

## 4. Technical explanation

### 4.1 The four areas and what each does

| Area | Controlled by | Affects layout? | Painting notes |
|---|---|---|---|
| **Content** | `width`, `height`, content | yes | children, text |
| **Padding** | `padding-*` | yes (adds to box size) | background paints under padding (`background-clip: border-box` default; `background-origin: padding-box` default) |
| **Border** | `border-*` | yes | painted line; the background also extends *under* the border by default |
| **Margin** | `margin-*` | yes (adds space *outside*) | always transparent; no background |
| **Outline** | `outline-*` | **no** | drawn outside the border edge; may overlap neighbors |
| **Box shadow** | `box-shadow` | **no** | painted outside (or inside with `inset`) |

Details that bite:

- **A border needs a style.** Initial `border-style` is `none` and, per the spec, a `none`/`hidden` border style makes the computed border width `0`. `border-width: 4px` alone shows nothing and `getComputedStyle(el).borderTopWidth` is `"0px"`. Initial `border-width` is `medium` (a UA-defined value, typically `3px`), initial `border-color` is `currentcolor`. Shorthand `border: 1px solid` fixes all three at once.
- **Padding can't be negative; margins can.** Negative margins pull a box toward/over neighbors, and with `width: auto` can make a box *wider* than its container (4.3).
- **Percentages in padding and margin (all four sides) refer to the containing block's width** (inline size). Lesson 08.
- **Border widths have no percentages**; they take lengths and the keywords `thin | medium | thick`.
- **`outline` is not part of the box.** It does not change layout or scroll size; it follows the border edge (and `outline-offset` can move it). This is why focus rings don't shift layout.
- **Backgrounds extend below the border** (so dashed or semi-transparent borders show the background behind them); control with `background-clip`.

### 4.2 `box-sizing`

`width`, `height` and the min/max properties set **a box**; `box-sizing` says **which box**:

| Value | `width` measures | Used total (border-box) width |
|---|---|---|
| `content-box` (initial) | the content box | `width + padding + border` |
| `border-box` | the border box | `width` (content shrinks to make room) |

(`padding-box` existed experimentally in one engine and was **removed**; ignore it.)

Rules of thumb:

- `box-sizing` affects `width`, `height`, `min-*` and `max-*` **together**; it does not affect margins (they're always outside).
- Under `border-box`, if `padding + border` is larger than the specified `width`, the **content width is clamped at 0** and the box is as wide as `padding + border`: the box can't be smaller than its own padding and border.
- **`box-sizing` is not inherited**; it is set per element. The universal pattern:

```css
*, *::before, *::after { box-sizing: border-box; }
```

or, to let a component opt back to another value inheritably:

```css
html { box-sizing: border-box; }
*, *::before, *::after { box-sizing: inherit; }
```

- Several UA stylesheets default some form controls (buttons, selects, some inputs) to `border-box`; check in your target browsers if you rely on the old default. Replaced elements like `<img>` keep `content-box` unless you reset them.
- **`width: auto` is unaffected** by `box-sizing`, because the width is *derived* so that padding, border and margins fill the container (4.3). The difference appears the moment you set an explicit `width`, `min-width` or `max-width`.

### 4.3 The horizontal constraint equation (block-level, non-replaced, normal flow)

For these boxes the used values must satisfy (CSS2.1 §10.3.3):

```
margin-left + border-left + padding-left + width + padding-right + border-right + margin-right
        =  width of the containing block (its content box)
```

Resolution rules (left-to-right text, `direction: ltr`), applied after `width` has been clamped by min/max (4.5):

| Which values are `auto` | Result |
|---|---|
| `width: auto` (margins `auto` count as `0`) | `width` takes whatever is left: the box **fills** |
| `width` fixed, both margins `auto` | margins are **equal** → box is **centered** |
| `width` fixed, one margin `auto` | that margin takes the leftover space |
| **Nothing is `auto`** (over-constrained) | in `ltr`, **`margin-right` is replaced** by whatever makes the equation true (it can end up negative). In `rtl`, `margin-left` is replaced. |

Key consequences:

- **Centering a block** requires a *definite* width that is smaller than the container: `width: 20rem; margin-inline: auto`, or `width: fit-content; margin-inline: auto` (Lesson 09), or `max-width: 20rem; margin-inline: auto` (which has an effective definite width once the clamp applies).
- **Over-constrained is not an error**: `width: 300px; margin-left: 50px; margin-right: 50px` in a 500px container gives `margin-right` a *used* value of `150px`. The "ignored" right margin is why you sometimes see a right margin "not working" on fixed-width blocks.
- **Negative margins + `width: auto`** make the box wider: with `margin-inline: -20px` in a 500px container, the used width is `500 + 20 + 20 = 540px` (bleeds out 20px on each side).
- **Vertical margins `auto`** in normal block flow compute to `0`: `margin: auto` does **not** vertically center in normal flow. It does in flex, grid and absolutely positioned boxes (later lessons).
- Conformance tests assert the `ltr` over-constrained rule explicitly (the specified `margin-right` is ignored and recomputed), which is why this is dependable across browsers.

Block-level **replaced** elements (`display: block; img`) use the same equation after determining the replaced width from intrinsic size/ratio. Floats, inline-blocks and absolutely positioned boxes have their own width rules (`fit-content`, Lesson 09; positioning, Lessons 19–21).

### 4.4 Heights: content decides unless told

- `height: auto` on a block container = the height needed to contain its in-flow children's margin boxes (after margin collapsing and with floats cleared appropriately: Lesson 12).
- **Percent heights** resolve only against a **definite** containing-block height; otherwise they behave as `auto`. That's why `height: 100%` on a child of an auto-height parent does nothing, and why `html, body { height: 100% }` was the historic hack (modern: `min-height: 100dvh`, Lesson 08).
- `min-height`/`max-height` clamp the same way as widths (4.5).
- Content can overflow a fixed height; that's Lesson 13.

### 4.5 `min-*` and `max-*`: the clamping algorithm (CSS2.1 §10.4)

For `width` (and equivalently `height`):

1. Compute the **tentative** used width from the normal rules (4.3) with the specified `width`.
2. If the tentative width is **greater than `max-width`** → recompute with `width = max-width`.
3. If the (possibly recomputed) width is **less than `min-width`** → recompute with `width = min-width`.

Hence **`min-width` beats `max-width`** when they conflict; and both beat `width`. The three properties' initial values: `min-width: auto` (computes to `0` for non-flex/grid boxes; special automatic-minimum behavior for flex/grid items in Lessons 23 and 27), `max-width: none`.

Examples (container 1000px):

```
width: 1200px; max-width: 800px;              → 800px
width: 300px;  min-width: 500px;              → 500px
width: 1200px; max-width: 800px; min-width: 900px  → 900px   (min wins)
width: auto;   max-width: 600px;              → 600px, and in LTR the leftover goes to margin-right
width: auto;   max-width: 600px; margin-inline: auto → centered 600px (auto margins split the leftover)
```

`box-sizing` applies to min/max too: with `border-box`, `max-width: 600px` caps the **border box**.

**Intrinsic keywords** (Lesson 09) work in min/max (`min-width: min-content`, `max-width: max-content`).

### 4.6 What the percentages refer to (recap + box model)

| Property | `%` refers to |
|---|---|
| `width`, `min-width`, `max-width` | containing block's **width** |
| `height`, `min-height`, `max-height` | containing block's **height**, only if definite; else `auto` / ignored |
| `padding-*`, `margin-*` (all four sides) | containing block's **width** |
| `border-width` | not allowed |
| `top/left/right/bottom` (positioned) | containing block's size in that axis (Lessons 19–21) |

"Containing block" is not always the parent's content box (positioned elements, Lesson 13). For normal-flow children it is the nearest block container ancestor's **content box**.

### 4.7 Inline boxes behave differently

- **Non-replaced inline** (`<span>`, `<a>`): `width`/`height` **do not apply**; horizontal margin, padding and border **do** take space; **vertical** padding and border *paint* but don't push lines apart; **vertical margins have no effect**.
- **Replaced inline** (`<img>`): width/height apply; vertical margins apply.
- **`display: inline-block`**: acts like an inline box to its neighbors but like a block inside, so all box properties apply.
- Whitespace between inline-level boxes in the source produces a space (a common "mystery gap").

### 4.8 Logical properties

Physical properties are tied to the screen (top/right/bottom/left). **Logical** ones follow the **writing mode and direction**:

| Logical | Physical in `horizontal-tb`, `ltr` | in `vertical-rl` (ltr) |
|---|---|---|
| `inline-size` / `min-inline-size` / `max-inline-size` | `width` / … | `height` / … |
| `block-size` | `height` | `width` |
| `margin-inline-start` / `-end` | `margin-left` / `-right` | `margin-top` / `-bottom` |
| `margin-block-start` / `-end` | `margin-top` / `-bottom` | `margin-right` / `-left` |
| `padding-inline`, `padding-block` (shorthands) | left+right / top+bottom | top+bottom / right+left |
| `border-inline-start` | `border-left` | `border-top` |
| `inset-inline`, `inset-block` | `left`+`right` / `top`+`bottom` | rotated accordingly |

- Each logical longhand and its physical counterpart **map to the same underlying property** for a given element, so they **compete in the cascade by ordinary rules** (the later/more specific wins); don't set both and expect both to apply.
- Use logical properties for components that should work in RTL (`dir="rtl"`, Arabic/Hebrew) and vertical writing modes (Japanese). `margin-inline: auto` is the idiomatic centering line.
- They are broadly supported by current engines (some newer logical additions, such as `overflow-block`/`overflow-inline`, arrived in Chrome 135 / Safari 26 per web.dev's September 2025 summary).

### 4.9 Replaced elements and `aspect-ratio` (preview)

Replaced elements (`img`, `video`, `canvas`, `svg`, `iframe`, form controls) have **intrinsic dimensions and/or an intrinsic ratio**. With `width: auto; height: auto` they size from those; if only one dimension is set, the other follows the ratio (that's why `<img width="400" height="250">` attributes reserve space and prevent layout shift). The `aspect-ratio` property gives non-replaced boxes a **preferred ratio** (`aspect-ratio: 16 / 9`) when at least one dimension is `auto`. Full treatment in Lessons 13 and 41.

### 4.10 Trimming margins: `margin-trim` (preview, unstable support)

`margin-trim` asks a *container* to trim its children's margins where they meet the container's edges (so `p { margin-block: 1lh }` doesn't leave extra space at the start/end of a card). **Status found:**

- Shipped in **Safari 16.4**; as of the September 2025 web.dev summary, Chrome, Edge and Firefox did **not** support it. A WebKit post confirms Safari was the only browser with support, and shows the `@supports not (margin-trim: block)` fallback with `:first-child`/`:last-child` rules.
- A caniuse page retrieved for this lesson lists `margin-trim: block` as supported in a recent Chromium version (155/156) and unsupported in Firefox. Treat it as **moving: re-check**.
- The spec grammar recently changed: a WebKit bug dated October 2026 says that after a css-box-4 grammar change, `margin-trim` no longer accepts the `inline*` values (current grammar `none | block | [block-start || block-end]`), which broke feature detection that Tailwind v4 relied on. Don't write `margin-trim: inline`.

Treat `margin-trim` as **progressive enhancement only**, with a fallback.

### 4.11 Support summary (checked at time of writing; re-check)

| Feature | Status |
|---|---|
| `box-sizing` (`content-box`, `border-box`) | universally supported |
| Logical properties | broadly supported (newer additions vary) |
| min/max sizing, `margin: auto`, constraint equation | universal; cross-browser conformance tests |
| `aspect-ratio` | widely implemented (not re-verified here) |
| `margin-trim` | unstable (see 4.10) |

---

## 5. Syntax and examples

### Example A: The modern reset

```css
*, *::before, *::after { box-sizing: border-box; }
img, video, svg { max-inline-size: 100%; block-size: auto; }   /* media never exceeds its container */
```

### Example B: A centered content column

```css
.page {
  inline-size: min(100% - 2rem, 70rem);   /* L09 */
  margin-inline: auto;                    /* auto margins split the leftover */
  padding-block: 2rem;
}
```

### Example C: Fixed width, over-constrained

```html
<div class="container"><div class="box">…</div></div>
```

```css
.container { width: 500px; }
.box { width: 300px; margin-left: 50px; margin-right: 50px; }
/* sum = 400 ≠ 500 → ltr: margin-right's USED value becomes 150px */
```

### Example D: `width: 100%` + padding vs `auto`

```css
/* BAD (content-box): overflows by padding + border */
.input-bad  { width: 100%; padding: 0 16px; border: 1px solid #888; }
/* GOOD: border-box */
.input-ok   { box-sizing: border-box; width: 100%; padding: 0 16px; border: 1px solid #888; }
/* BEST for block-level boxes: let auto do the math */
.panel      { padding: 0 16px; border: 1px solid #888; }   /* width: auto fills exactly */
```

### Example E: min/max precedence

```css
.card { width: 90%; max-width: 40rem; min-width: 16rem; }
/* 90% of a 1200px container = 1080px → capped at 640px. In a 200px container: 180px → raised to 256px (min wins; may overflow). */
```

### Example F: Full-bleed breakout inside a centered column (with its caveat)

```css
.bleed { margin-inline: calc(50% - 50vw); }   /* % of containing block width, 50vw of the viewport */
```

Works when the parent is horizontally centered; **`50vw` includes the scrollbar gutter** (Lesson 08), so on desktop with a classic scrollbar it can create horizontal scroll. Mitigate with `overflow-x: clip` on an outer wrapper or use `100%`-based layouts/grid (Lesson 25).

### Example G: Logical properties for RTL-safe components

```css
.alert {
  padding-inline: 1rem;
  padding-block: .75rem;
  border-inline-start: 4px solid currentColor;   /* the "leading" edge: left in LTR, right in RTL */
  margin-block-end: 1rem;
}
```

### Example H: Frameworks

```jsx
// React: numbers → px for most length properties; shorthand strings pass through
<div style={{ width: 300, padding: 20, border: '5px solid', boxSizing: 'border-box' }} />
```

```css
/* Angular component styles: reset in the global stylesheet so every component inherits the model */
:host { display: block; }       /* custom elements/components default to display: inline! */
```

```html
<!-- Tailwind: Preflight applies border-box and resets borders globally -->
<div class="w-full max-w-xl mx-auto px-4 border">…</div>
```

*Framework-specific notes:*
- **Angular components and custom elements are `display: inline` by default** (unknown elements are inline), so `width`, `height` and vertical margins won't apply until you set `:host { display: block }` (or `inline-block`/`flex`).
- **Tailwind's Preflight** sets `box-sizing: border-box` on everything and sets borders to `solid` with width `0`, which is why Tailwind's `border` utility (it only sets the width) gives a visible `1px` border there, while a bare `border-width: 1px` in plain CSS shows nothing. If you mix Tailwind with other CSS, expect box-model differences.
- React inline-style numbers become `px`, except for unitless properties (Lesson 08).

---

## 6. Step-by-step behavior

### 6.1 Sizing `.c { margin: 0 20px; padding: 0 10px; border: 5px solid }` (width `auto`) in a 600px container

1. `width: auto`; margins are not `auto`, so the equation is solved for `width`.
2. `600 = 20 + 5 + 10 + width + 10 + 5 + 20` → `width = 600 − 70 = 530px` (content width).
3. Border-box width is `530 + 20 + 10 = 560px`; margin box is 600px.
4. `box-sizing` makes no difference here because `width` wasn't set.

### 6.2 Same box with `width: 300px; padding: 20px; border: 5px solid`

| `box-sizing` | content | padding | border | **border-box width** |
|---|---|---|---|---|
| `content-box` | 300 | 20+20 | 5+5 | **350** |
| `border-box` | 250 | 20+20 | 5+5 | **300** |

### 6.3 Clamping `width: 1200px; max-width: 800px; min-width: 900px` in a 1000px container

1. Tentative width: 1200.
2. 1200 > max-width (800) → recompute with 800.
3. 800 < min-width (900) → recompute with 900.
4. Margins: all `0`, over-constrained (900 + 0 + 0 ≠ 1000) → `margin-right` becomes 100px (ltr).

### 6.4 `border-box` where `padding + border` > `width`

`width: 100px; padding: 0 60px; border: 0; box-sizing: border-box`: content would be `100 − 120 = −20` → clamped to `0`; used border-box width = **120px**.

---

## 7. Visual demonstration

### Same CSS, two box models

```
 .box { width: 300px; padding: 20px; border: 5px solid }

 content-box                                  border-box
 ┌ 5 ┬ 20 ┬──────── 300 ────────┬ 20 ┬ 5 ┐   ┌ 5 ┬ 20 ┬────── 250 ──────┬ 20 ┬ 5 ┐
 └───┴────┴──────────────────────┴────┴───┘   └───┴────┴─────────────────┴────┴───┘
   total rendered = 350px                       total rendered = 300px
```

### The horizontal equation (container 500px, `width: 300px`)

```
 |<──────────────── 500px (containing block content width) ─────────────────>|
 | ml |          300px (width)          |              mr (used)              |
 | 50 |                                 |              150  ← adjusted        |
   (both specified as 50: over-constrained → ltr: margin-right recomputed)
 | auto margins:  100 |            300                 |  100 | → centered
```

### DevTools box-model diagram

```
 ┌──────────── margin ────────────┐
 │  ┌──────── border ─────────┐   │
 │  │  ┌───── padding ─────┐  │   │
 │  │  │  ┌── content ──┐  │  │   │   Hover a box in the Computed pane to
 │  │  │  │ 530 × 24    │  │  │   │   highlight each area on the page.
 │  │  │  └─────────────┘  │  │   │
 │  │  └───────────────────┘  │   │
 │  └─────────────────────────┘   │
 └────────────────────────────────┘
```

**Try it:** inspect any element → Computed tab → box-model diagram; toggle `box-sizing` in the Styles pane and watch the content size change. Hover `width: auto` vs `width: 100%` while adding padding.

---

## 8. Real-world applications

- **Form controls:** `width: 100%` inputs with padding/border always need `border-box`.
- **Cards and panels:** `padding` for inner breathing room, `border`/`outline` for state, `margin`/`gap` for separation (prefer `gap`/container-owned spacing, later lessons).
- **Responsive containers:** `inline-size: min(100% - 2rem, 70rem); margin-inline: auto`.
- **Media:** `max-inline-size: 100%; block-size: auto` and width/height attributes for aspect-ratio reservation.
- **Internationalization:** logical properties so UI mirrors in RTL and adapts to vertical scripts.
- **Debugging layouts:** reading the box-model diagram to find which area is growing.
- **Design systems:** components with explicit `box-sizing`, min/max constraints (`min-width` for buttons), and tokens for spacing.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Sizing model | `border-box` everywhere | default `content-box` | `border-box` makes widths predictable, aligns with design tools; legacy/third-party CSS may assume `content-box` |
| Fill the container | `width: auto` | `width: 100%` | `auto` accounts for padding/border/margins; `100%` is a fixed target that overflows under `content-box` |
| Center a block | `margin-inline: auto` + width | flex/grid centering | margin-auto is minimal for a single block; flex/grid handle both axes and multiple items |
| Space between items | `margin` on items | `gap` on the container | margins collapse and need first/last handling; `gap` is container-owned and doesn't collapse (flex/grid: Lessons 22–28) |
| Max width | `max-width` | `width: min(…)` | `max-width` is readable; `min()` packs gutter logic into one value |
| Spacing direction | logical properties | physical | logical is RTL/vertical-safe; physical is explicit for effects tied to the screen (e.g., a drop shadow direction) |
| Visual outline | `outline` | `border` / `box-shadow` | `outline` doesn't shift layout and is accessible for focus; borders affect layout; shadows ignore forced-colors |
| Trim edge margins | fallback `:first-child/:last-child` | `margin-trim` | the selector fallback works everywhere; `margin-trim` is cleaner but unstable |

---

## 10. Common mistakes and misconceptions

1. **`width: 100%` plus padding/border under `content-box`**: the box is wider than its container.
2. **Thinking `width` always measures the visible box.** It measures whatever `box-sizing` says.
3. **Setting `border-width` without `border-style`**, and getting nothing.
4. **Expecting `margin-right` to shrink a fixed-width block.** In `ltr` an over-constrained `margin-right` is *recomputed*, not honored.
5. **`margin: auto` to center vertically** in normal flow (vertical `auto` margins compute to 0).
6. **`height: 100%` in an auto-height chain**: percent height needs a definite containing-block height.
7. **Putting `width`/`height` on `<span>`/`<a>`**: it doesn't apply to non-replaced inline boxes. Use `display: inline-block|block`.
8. **Using `outline` for layout** or expecting it to take space.
9. **Assuming `min-width` is weaker than `max-width`**: min wins.
10. **Forgetting percent padding refers to width**, so `padding-top: 50%` makes a box *width-proportional* tall (the old aspect-ratio hack).
11. **Setting both logical and physical versions** (`margin-left` and `margin-inline-start`) and being surprised by which wins: they map to the same property; cascade order decides.
12. **Using `width` on an Angular component host and nothing happens**, because it's `display: inline`.
13. **Using negative margins as a layout system.** Okay for bleeds, fragile as structure.
14. **Using `margin-trim: inline`** (removed from the grammar) or relying on `margin-trim` without a fallback.

---

## 11. Debugging techniques

- **Box-model diagram** (Computed tab) → numbers per area; hover to highlight on the page.
- **"Who is wider than the parent?"** Add `* { outline: 1px solid red }` (outlines don't shift layout) and look for the element protruding. In Chrome DevTools, the Elements panel highlights overflowing elements via the Layout tab / scroll-overflow badges where available.
- **Toggle `box-sizing`** on the offender, then toggle `width: 100%` ↔ `auto`.
- **Read the used values:** `getComputedStyle(el).width`, `marginRight`, and `el.getBoundingClientRect()` (border-box in CSS px, after transforms); `offsetWidth` is the border-box width rounded; `clientWidth` is padding-box minus scrollbar; `scrollWidth` is the content overflow width.
- **Over-constrained surprise:** check `getComputedStyle(el).marginRight`; if it differs from your declaration, the equation rewrote it.
- **Ghost gaps:** inline whitespace (`font-size: 0` on the parent or `display: flex`), collapsing margins (Lesson 12), or `inline-block` baseline gaps under images (set `display: block`).
- **Percentage height not working:** inspect each ancestor's height; find the first non-definite one.
- **`border` not appearing:** check Computed `border-top-style`.

---

## 12. Best practices

- Set `box-sizing: border-box` globally and know that third-party widgets may assume otherwise.
- Prefer `width: auto` (the default) for fill-the-container blocks; use `max-inline-size`/`min()` for caps.
- Make centered blocks explicit: definite `inline-size` or `max-inline-size` plus `margin-inline: auto`.
- Use `outline` (not `border`) for focus indication to avoid layout shift; never remove it without a replacement (Lesson 06).
- Prefer **logical properties** in new code; keep physical ones for genuinely directional visuals.
- Give media explicit `width`/`height` attributes (or `aspect-ratio`) and `max-inline-size: 100%; block-size: auto`.
- Use container-owned spacing (`gap`, padding) over per-item margins when you can (flex/grid lessons).
- Treat `margin-trim` as an enhancement with a `:first-child/:last-child` fallback.
- When debugging, read **used** values, not the declared ones.

---

## 13. Exercises

**E1: Compute.** Container content width 600px. `.c { margin: 0 20px; padding: 0 10px; border: 5px solid; }` with `width: auto`. Give the content width, border-box width, and margin-box width under `content-box` and `border-box`.

**E2: Compute.** `.b { width: 300px; padding: 20px; border: 5px solid; margin: 10px; }`. Give border-box width and margin-box width for `content-box` and for `border-box`.

**E3: Overflow.** In a 400px-wide container: `.f { width: 100%; padding: 0 16px; border: 1px solid }` (content-box). By how many px does it overflow? Give two fixes.

**E4: Over-constrained.** Container content width 500px, `ltr`. (a) `width: 300px; margin-left: 50px; margin-right: 50px` → used `margin-right`? (b) `width: 300px; margin: 0 auto` → used margins? (c) `width: 300px; margin-left: auto; margin-right: 50px` → used `margin-left`? (d) `width: auto; margin-inline: -20px` → used width?

**E5: Precedence.** Container 1000px. What is the used `width` for: (a) `width: 1200px; max-width: 800px` (b) `width: 300px; min-width: 500px` (c) `width: 1200px; max-width: 800px; min-width: 900px` (d) `width: 90%; max-width: 40rem; min-width: 16rem` with the container 200px and root 16px.

**E6: Percentages.** The containing block is 400px wide and has `height: 200px`. A child has `padding-top: 10%; height: 50%; width: 25%`. Give each in px. What changes if the container's height were `auto`?

**E7: Clamp.** `box-sizing: border-box; width: 100px; padding: 0 60px`. What is the rendered width and content width?

**E8: Invisible border.** `.x { border-width: 4px; border-color: red; }`. What does the element show and what does `getComputedStyle(x).borderTopWidth` return? Fix it in the shortest way.

**E9: Logical mapping.** For `writing-mode: vertical-rl; direction: ltr`, what physical property does each map to: `inline-size`, `block-size`, `margin-inline-start`, `padding-block-end`? Then say which of `margin-left` / `margin-inline-start` wins when both are set on the same element in `horizontal-tb`, `ltr`.

**E10: Interview-style.** Explain, in four sentences, why `width: 100%` with padding overflows but `width: auto` doesn't, and name two ways to make the `100%` version safe.

**Self-check answers**

<details markdown="1">
<summary>Show answers (try first!)</summary>

**E1.** Equation: `600 = 20 + 5 + 10 + width + 10 + 5 + 20` → content width **530px**. Border-box width = 530 + 20 + 10 = **560px**; margin-box = **600px**. Identical under `border-box` because `width` is `auto`.

**E2.** `content-box`: border-box width = 300 + 40 + 10 = **350px**; margin-box = 350 + 20 = **370px**. `border-box`: border-box width = **300px** (content 250px); margin-box = **320px**.

**E3.** Total = 400 + 32 + 2 = 434 → **34px** overflow. Fixes: `box-sizing: border-box`; or drop `width: 100%` and use `width: auto` (for block-level elements; inputs have intrinsic widths, so `border-box` + `100%` is the practical fix there).

**E4.** (a) `500 − 300 − 50 = 150px` (margin-right recomputed). (b) **100px** each (centered). (c) `500 − 300 − 50 = 150px` (auto margin takes the leftover). (d) `500 + 20 + 20 = 540px`.

**E5.** (a) **800px**. (b) **500px**. (c) **900px** (min wins: 1200 → 800 → 900). (d) `90% × 200 = 180px`; `max-width` 640px doesn't apply; `180 < 256px (16rem)` → **256px** (it overflows the 200px container).

**E6.** `padding-top: 10%` → **40px** (of the containing block's *width*, 400). `height: 50%` → **100px** (container height is definite). `width: 25%` → **100px**. If the container height were `auto`: `height: 50%` is treated as `auto` (content height); padding and width are unchanged.

**E7.** Content width would be `100 − 120 = −20` → clamped to **0**; the rendered border-box width is **120px**.

**E8.** Nothing is shown: initial `border-style` is `none`, which makes the computed border width `0`; `borderTopWidth` returns `"0px"`. Shortest fix: `border: 4px solid red` (or add `border-style: solid`).

**E9.** In `vertical-rl`: `inline-size` → **height**; `block-size` → **width**; `margin-inline-start` → **margin-top** (inline direction runs top-to-bottom); `padding-block-end` → **padding-left** (block flow runs right-to-left, so block-end is the left side). In `horizontal-tb`, `ltr`: `margin-left` and `margin-inline-start` are the **same property**; the cascade decides (later source order / higher specificity), not "physical vs logical".

**E10.** `width: 100%` sets the *content width* equal to the container's width (under `content-box`), and padding and border are added on top, so the box is wider than its container. `width: auto` doesn't pick a number; the browser solves the margin equation so margins, borders, padding and content together fill the container exactly. Safe versions: `box-sizing: border-box` (so `100%` includes padding/border), or `max-inline-size: 100%` with `box-sizing: border-box`, or simply drop the width for block boxes.

</details>

---

## 14. Active recall (without looking)

1. Name the four box areas from inside to outside. Which one never has a background? Which of `outline` and `box-shadow` affect layout?
2. What does `box-sizing: border-box` change? Which properties does it apply to?
3. Write the horizontal constraint equation. What happens when it is over-constrained (ltr)?
4. How are `margin: 0 auto` and `width` related for centering?
5. State the algorithm that combines `width`, `min-width` and `max-width`. Who wins in a conflict?
6. What do percent `padding`, `margin`, `width` and `height` refer to? When does percent `height` become `auto`?
7. Why does a border need `border-style`? What is `border-width`'s initial value?
8. What applies to non-replaced inline boxes and what doesn't?
9. What is the logical equivalent of `width`, `margin-left` and `border-top` in `horizontal-tb` `ltr`? In `vertical-rl`?
10. Why does `box-sizing` not affect `width: auto`?
11. *(L10)* Alpha vs `opacity`: name two differences.
12. *(L09)* `fit-content = ?` and what does `width: auto` do on a float?

*(Re-asked in Lesson 12 and Review R02.)*

---

## 15. Interview preparation

**Q1. What is the CSS box model and what does `box-sizing: border-box` change?**
*Model answer:* Each box has content, padding, border and margin areas. By default `width`/`height` set the content box so padding and border are added; `border-box` makes them set the border box, so the content area shrinks to fit padding and border. That makes component sizes predictable. It affects `width`, `height` and min/max, not margins.

**Q2. Why does `width: 100%` plus padding overflow, and what's a better way?**
*Model answer:* Under `content-box`, 100% is the *content* width, and padding and border are added on top. Use `border-box`, or let block elements use `width: auto`, which solves the margin equation so everything fits exactly.

**Q3. How do you center a block horizontally and why does it need a width?**
*Model answer:* `margin-inline: auto` with a definite inline size (`width`, `max-width`, `fit-content`). With `width: auto` the box fills the container and no leftover space exists; with a definite width, the used equation splits the leftover space equally between the auto margins.

**Q4. If `width`, `min-width` and `max-width` conflict, which wins?**
*Model answer:* The browser takes the tentative width, caps it with `max-width`, then raises it with `min-width`; so `min-width` beats `max-width`, and both beat `width`.

**Q5. Why doesn't `height: 50%` work?**
*Model answer:* A percentage height needs a definite containing-block height. If the parent's height is `auto`, depends on content, the percentage can't resolve and behaves as `auto`. Give the chain a definite height (or use `min-height` with viewport units, flex or grid).

**Q6. (Senior) A component library uses `content-box` and your app uses a global `border-box` reset; what breaks, and how do you isolate it?**
*Model answer:* Any explicit `width`/`height`/`min`/`max` in the library now measures the border box, so padded/bordered elements shrink or reflow. Isolate with a wrapper that restores the library's expectation (`.lib *, .lib *::before, .lib *::after { box-sizing: content-box }`), or use cascade layers to limit the reset, or fix the library's CSS to set its own `box-sizing` explicitly. Verify controls with UA defaults.

**Q7. (Senior) A right margin "isn't working" on a fixed-width block. Explain.**
*Model answer:* If all of `margin-left`, `width` and `margin-right` are non-auto the equation is over-constrained; in `ltr` CSS recomputes the used `margin-right` so the sum equals the containing block width, so the specified value is ignored. The block is placed from the left; to affect position use `margin-left`/`auto`, or switch layout to flex/grid.

---

## 16. Key takeaways

- A box = **content ⊂ padding ⊂ border ⊂ margin**; `outline` and `box-shadow` don't take layout space.
- `box-sizing` chooses **which box** `width`/`height`/`min`/`max` measure; `border-box` is the practical default; `width: auto` ignores the difference.
- **Equation:** margins + borders + paddings + width = containing block width. `auto` solves it; **over-constrained → `margin-right` is recomputed** (ltr); equal `auto` margins center a definite-width block.
- **Precedence:** tentative `width` → cap by `max-width` → raise by `min-width` (**min wins**).
- Percent `padding`/`margin` → containing block **width**; percent `height` needs a **definite** height.
- A border needs a **style** (initial `none` → width 0).
- Inline (non-replaced) boxes ignore `width`/`height` and vertical margins.
- Logical properties follow writing mode; logical and physical longhands are the **same property** in the cascade.
- `margin-trim` is unstable: enhance, don't depend.

---

## 17. References

- CSS 2.1 §8 Box model: <https://www.w3.org/TR/CSS21/box.html> · §10.3.3 and §10.4 (widths and min/max): <https://www.w3.org/TR/CSS21/visudet.html>
- CSS Box Model Module Level 3: <https://www.w3.org/TR/css-box-3/> · Level 4 (`margin-trim`): <https://drafts.csswg.org/css-box-4/>
- CSS Box Sizing Module Level 3 (`box-sizing`, intrinsic sizes): <https://www.w3.org/TR/css-sizing-3/>
- CSS Logical Properties and Values Level 1: <https://www.w3.org/TR/css-logical-1/>
- MDN: The box model: <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Box_model>
- MDN: `box-sizing`: <https://developer.mozilla.org/en-US/docs/Web/CSS/box-sizing>
- MDN: Logical properties: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values>
- WebKit: Easier layout with margin-trim: <https://webkit.org/blog/16854/margin-trim/>
- web.dev: New to the web platform in September 2025: <https://web.dev/blog/web-platform-09-2025>
- WebKit bug 327332 (margin-trim grammar change): <https://bugs.webkit.org/show_bug.cgi?id=327332>
- Conformance test for the over-constrained rule (WPT): `css/CSS2/normal-flow/block-non-replaced-width-003.xht`
- Support data (re-check before shipping): <https://caniuse.com/>

---

*Say `next` for Lesson 12: Normal Flow, Formatting Contexts, Margin Collapsing.*
{% endraw %}
