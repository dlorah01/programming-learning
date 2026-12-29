---
layout: default
title: "Lesson 17 — Backgrounds, Borders, Radius, Shadows"
---
# Lesson 17 — Backgrounds, Borders, Radius, Shadows

> Module 6 — Colors, backgrounds, borders, visual styling · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 16 — Responsive Typography and Readability](16_responsive_typography.md) · Next: Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping *(say `next`)*

**Prerequisites:** [Lesson 10](10_color_and_gradients.md) (colors, alpha, gradients are *images*), [Lesson 11](11_box_model.md) (the four boxes, `box-sizing`), [Lesson 13](13_overflow_replaced_containing_blocks.md) (ink overflow vs scrollable overflow, `overflow: hidden` clipping, what creates a containing block for `fixed`). Lesson 18 (effects) builds on the filter/stacking details here.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux, device pixel ratio 1), 2026-11-24. "Measured" means I ran it (hit-testing with `elementFromPoint`, computed styles, geometry). I did **not** compare rendered pixels, so blur extents, colors and exact painting order below are from the specs/MDN unless marked measured. Support claims come from MDN, caniuse and the web-features explorer; re-check before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L10)* Why can't `background-color` take a gradient, and what do you use instead?
2. *(L11)* An element has `width: 200px; padding: 10px; border: 5px solid`. What is its border-box width with `box-sizing: content-box` and with `border-box`?
3. *(L13)* A card has a large `box-shadow` and its parent has `overflow: hidden`. What happens to the shadow, and does the shadow add scrollable overflow when the parent is `overflow: auto`?
4. *(L13)* Name two properties that make an element the containing block for its `position: fixed` descendants.
5. *(L02)* After `.a { background-size: cover }` then `.a { background: red }`, what is `.a`'s `background-size`, and why?
6. *(L10)* `opacity: .5` vs `background-color: rgb(0 0 0 / .5)`: what is the difference for children?

(Answers: 1. A gradient is an `<image>` value, not a `<color>`; put it in `background-image` (or the `background` shorthand) · 2. content-box: 200 + 20 + 10 = **230px**; border-box: **200px** · 3. `overflow: hidden` on the parent clips the shadow (shadow is ink overflow that the clip applies to); with `overflow: auto` the shadow does **not** add scrollable overflow (I measure this below) · 4. `transform` (≠ none), `filter` (≠ none), `perspective`, `contain: layout/paint`, `will-change` of these, `backdrop-filter`, and others; I measure `filter: drop-shadow()` below · 5. `auto`: the `background` shorthand resets every background longhand not written · 6. `opacity` fades the element and **all its children** as a group (and creates a stacking context); alpha in the color affects only that paint.)

---

## 1. Learning objectives

After this lesson you can:

1. Name the **three boxes** a background uses (positioning area, painting area, image size) and their defaults, and predict where a background shows through a border.
2. Write multi-layer `background` shorthands correctly (order, `/`, the color-in-last-layer rule) and know what the shorthand resets.
3. Size and position images with `cover`, `contain`, percentages and edge offsets, and use `background-clip` (`text`, `border-area`) with sensible fallbacks.
4. Explain border widths (keywords, `none`, device-pixel snapping), `border-image` and the gradient-border pattern.
5. Predict `border-radius` results, including **overlap scaling**, pill shapes, elliptical radii, and when `corner-shape` is safe.
6. Write `box-shadow` (inset, spread, layers), and state exactly what it **does not** affect (layout, scroll overflow).
7. Choose between `box-shadow`, `filter: drop-shadow()` and `text-shadow`, knowing the side effect of `filter`.
8. Build **focus indicators** with `outline` and know when a shadow ring is not enough.
9. Apply this in Tailwind, React, Next.js and Angular, and design an elevation token set.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Background layers, `background-origin/clip/size/position/repeat`, shorthand, borders, `border-radius`, `box-shadow`, `outline` | **Standard** (CSS Backgrounds and Borders 3), widely available |
| Radius overlap scaling | **Standard** (the algorithm in CSS Backgrounds 3); measured in Chrome 153 |
| `background-clip: text` | **Standard** in CSS Backgrounds 4 (from a legacy `-webkit-` feature); Chrome 120 unprefixed; web-features lists it as **limited availability**; `-webkit-background-clip: text` works in Chrome, Safari and Firefox (caniuse) |
| `background-clip: border-area` | **Newer standard value**; `CSS.supports` true in Chrome 153; other engines not verified |
| `corner-shape` | **Standard** (CSS Borders 4); **limited availability**: Chrome/Edge 139+, Safari no, Firefox no (a caniuse row lists a future Firefox 161; treat as Chromium-only today) |
| `filter: drop-shadow()` | **Standard** (Filter Effects); follows the alpha of the rendered element |
| Elevation scales, radius scales, shadow recipes | **Conventions** |
| Tailwind utilities, `next/image` interplay | **Framework behaviour**, verify in your version |

---

## 2. Context and motivation

"Visual styling" looks like decoration, but these properties are full of layout-adjacent traps you hit in real interfaces:

- a gradient border that disappears behind a rounded corner;
- a card shadow clipped by a parent, or a sticky header's shadow that never appears;
- `border-radius: 9999px` that "works" for reasons nobody can explain (it does: section 4.6);
- a `position: fixed` toolbar that suddenly scrolls with its container after someone adds `filter: drop-shadow()`;
- a focus ring built from `box-shadow` that vanishes in forced-colors mode;
- `border: 1px red` that renders **nothing** because no style was given.

Each of these follows from a small, precise model. This lesson gives you the model first and the measurements second.

---

## 3. Conceptual explanation (mental model)

**Every element has a stack of paint layers inside and around one box, in a fixed order.** From bottom to top (CSS 2.1 painting order plus Backgrounds 3):

1. outer `box-shadow` (outside the border box only)
2. `background-color`
3. `background-image` layers (the **last** listed is lowest, the **first** listed is on top)
4. `border` / `border-image`
5. inset `box-shadow` (above the background, below content)
6. content (text, children, etc. in normal painting order)
7. `outline` (drawn on top, outside layout)

Three **rectangles** control a background image:

| Rectangle | Property | Default | Question it answers |
|---|---|---|---|
| Positioning area | `background-origin` | `padding-box` | where does `0 0` / `100% 100%` refer to? |
| Painting area | `background-clip` | `border-box` | where is the background allowed to show? |
| Image size | `background-size` | `auto` | how big is each tile? |

**Measured defaults:** `background-origin: padding-box`, `background-clip: border-box`. That mismatch explains why a dashed or transparent border shows the background *through* its gaps (clip = border-box) while the image starts inside the border (origin = padding-box).

**Shadows and outlines live outside the box model.** They paint, but they don't take part in layout, scrollable overflow or (for outer shadows) hit-testing. They are *ink*.

```
        ┌─ outer box-shadow (outside border box only) ─┐
        │  ┌ border ─────────────────────────────────┐ │
        │  │ ┌ padding box ──────────────────────┐   │ │
        │  │ │  background origin (0 0 is here)  │   │ │
        │  │ │  ┌ content box ───────────────┐   │   │ │
        │  │ │  └────────────────────────────┘   │   │ │
        │  │ └───────────────────────────────────┘   │ │
        │  └─ background is clipped to this outer edge ┘ │
        └─ outline sits outside, outline-offset moves it ─┘
```

---

## 4. Technical explanation

### 4.1 Layers, color and the shorthand

`background` is a shorthand for eight longhands: `background-image`, `-position`, `-size`, `-repeat`, `-origin`, `-clip`, `-attachment`, `-color`.

```css
background:
  url(dots.svg) top 8px right 8px / 24px no-repeat,    /* top layer */
  linear-gradient(#0003, #0000) border-box,             /* middle */
  url(photo.jpg) center / cover no-repeat,              /* bottom image */
  #223;                                                 /* color: final layer only */
```

Rules:

- Layers are comma-separated; **the first is painted on top**. Each layer has its own position, size, repeat, origin, clip, attachment.
- **The color may appear only in the final layer.** Measured: `CSS.supports('background','red, blue')` is **false**; `linear-gradient(red, blue), red` is true. The color is painted *below* all image layers.
- Inside one layer, `<position> / <size>` need the slash and the position first (`center / cover`).
- A **single** box keyword in a layer (`content-box`) sets **both** origin and clip; two keywords set origin then clip (CSS Backgrounds 3; not re-measured here).
- Omitted longhands get their **initial** values. **Measured** after `background-size: cover; background-position: 10px 20px; background-repeat: no-repeat` followed by `background: red`: size `auto`, position `0% 0%`, repeat `repeat`, origin `padding-box`, clip `border-box`. Same trap as the `font` shorthand in Lesson 14.
- Mixed lists with missing layers repeat: if `background-size` lists fewer values than layers, the list repeats cyclically (spec rule).

### 4.2 Sizing, positioning, repeating

- `background-size`: `auto`, `cover` (smallest scale that **covers** the area, crops), `contain` (largest that **fits**, letterboxes), lengths, percentages (of the **positioning area**).
- `background-position`: percentages align the **same point** on image and area, so `100%` puts the image's right edge at the area's right edge (not "100% of the box width" from the left). Edge-offset syntax: `right 10px bottom 20px` computes to **`calc(100% - 10px) calc(100% - 20px)`** (measured), which stays correct as the box resizes.
- `background-repeat`: `repeat`, `no-repeat`, `repeat-x/y`, `space` (tiles without clipping, gaps between), `round` (rescales tiles to fit a whole number).
- `background-attachment: scroll | local | fixed`. `fixed` anchors to the viewport and is **not reliable on mobile browsers**; test on target devices before using it, or build parallax some other way (later module).
- Gradients are images: hard stops (`red 50%, blue 50%`) make stripes, `repeating-linear-gradient` makes patterns (L10).
- A background image has **no intrinsic accessibility**: it can't have `alt` text and doesn't print by default. Content images belong in `<img>`; backgrounds are decoration.
- CSS background images are **not** processed by framework image optimizers (see 4.10).

### 4.3 `background-clip`: `text` and `border-area`

```css
.gradient-text {
  background: linear-gradient(90deg, #f06, #48f);
  -webkit-background-clip: text;
          background-clip: text;
  color: transparent;            /* or -webkit-text-fill-color: transparent */
}
```

The background is painted only where glyphs are; the text colour must be transparent (or partly) for it to show. **Support:** Chrome has the unprefixed form since version 120 and `-webkit-background-clip: text` works in Chrome, Safari and Firefox (caniuse); web-features still labels the feature *limited availability* because of Firefox's unprefixed status, so **ship both declarations**. Risks:

- If the clip isn't supported but `color: transparent` is, **the text disappears**. Guard it:

```css
.gradient-text { color: #08f; }
@supports (background-clip: text) or (-webkit-background-clip: text) {
  .gradient-text { background: linear-gradient(90deg, #f06, #48f); -webkit-background-clip: text; background-clip: text; color: transparent; }
}
```

- Contrast checkers can't evaluate it; use colors that pass against the surface (L10), and don't apply to small body text.
- caniuse notes quirks (stacking context, `<button>` in Safari); test on target browsers.

`background-clip: border-area` paints the background only where the **border** is (so a gradient can colour a transparent border without layer tricks). `CSS.supports('background-clip','border-area')` is true in Chrome 153; I have not verified other engines, so use `@supports` and keep the layered fallback from 4.4.

### 4.4 Borders

`border` = `border-width` + `border-style` + `border-color`.

- **`border-style` defaults to `none`, and `none` forces the computed width to 0.** Measured: `border: 5px none red` → **0px**; `border: 1px red` (no style) → **0px**. The most common "my border doesn't render" bug.
- Width keywords: `thin` = **1px**, `medium` = **3px** (the initial width), `thick` = **5px** (all measured).
- **Device-pixel snapping.** At device pixel ratio 1 (measured): `0.5px` → **1px**, `1.5px` → **1px**, `2.7px` → **2px**. Used border widths are floored to whole device pixels, but never to zero if > 0. On a 2× display the snapping steps are different (not measured here), so don't design with fractional widths and expect identical results everywhere. Hairlines: `1px` is the dependable minimum; thinner "retina hairlines" are device-dependent.
- `border-color` defaults to `currentcolor`.
- `border-image`: slices an image/gradient into 9 regions around the box (`border-image: linear-gradient(...) 1`). It is mutually unfriendly with `border-radius` (the image isn't clipped to the radius; spec/common knowledge, not re-measured), so rounded gradient borders use layers instead.
- `border-width` participates in layout (it's part of the box: L11). `outline` doesn't (4.7).
- Per-side/logical: `border-block-start`, `border-inline-end-width`, etc.

**Gradient border with radius (layers pattern):**

```css
.card {
  border: 2px solid transparent;                       /* reserves the space; clip=border-box lets the bottom layer show */
  border-radius: 12px;
  background:
    linear-gradient(#fff, #fff) padding-box,           /* top: fills the inside only (origin+clip = padding-box) */
    linear-gradient(135deg, #f06, #48f) border-box;    /* bottom: fills everything, visible only in the border area */
}
```

It works because a layer can have its own clip: the white layer is clipped to the padding box, leaving the border ring to the gradient below. It depends on `background-clip` per layer and a **solid** (non-transparent) top layer, so it fails on a transparent/image card background. `background-clip: border-area` (above) is the simpler future route.

### 4.5 Border radius

`border-radius` is a shorthand for four corner radii; each corner can be elliptical:

```css
border-radius: 8px;                  /* all corners */
border-radius: 8px 16px;             /* TL+BR, TR+BL */
border-radius: 50% / 30%;            /* horizontal radii / vertical radii */
border-radius: 10px 20px 30px 40px / 5px 10px 15px 20px;
```

Percentages are of the **border box** (horizontal radii of the width, vertical radii of the height), so `50%` on a non-square box is an **ellipse**, not a circle or pill.

**Overlap scaling (the reason `9999px` works).** If adjacent radii would overlap, the browser scales **all** radii down by the same factor `f = min(sideLength / sumOfRadiiOnThatSide)` (CSS Backgrounds 3). **Measured with hit-testing** (points inside the box tested at (15,15), (10,10), (3,3), (50,2), (95,95)):

| Box | Radius | Hit pattern | Reading |
|---|---|---|---|
| 100×100 | 50px | `H..H.` | circle |
| 100×100 | 80px | `H..H.` | **identical to 50px**: scaled by 100/160 → 50 |
| 100×100 | 9999px | `H..H.` | identical (scaled to 50) |
| 200×40 | 20px / 9999px / 100vmax | `H.HHH` | identical: a pill |
| 200×40 | 50% | `...HH` | **different**: an ellipse (radii 100×20) |

So `border-radius: 9999px` (or `100vmax`) is a pill for any size because overlap scaling reduces it to half the shorter side. It is spec-defined behaviour, not a hack.

Other rules:

- **Nested radii:** inner radius ≈ outer radius − the distance (padding/border) between them, otherwise corners look pinched or fat (geometry convention).
- `overflow: hidden` clips children to the **padding edge's** rounded shape (L13).
- Backgrounds, borders, outer **and** inset shadows follow the radius; `outline` follows it in current browsers (verify your support floor); `border-image` doesn't.
- **`corner-shape`** (`round | squircle | bevel | scoop | notch | square`, per corner or shorthand) changes the curve shape. It needs `border-radius` to do anything. It is **Chromium-only for now** (Chrome/Edge 139+; Safari no; Firefox no per web-features), so design the baseline with plain radius and upgrade with `@supports (corner-shape: squircle)`. `CSS.supports('corner-shape','squircle')` is true in Chrome 153.

### 4.6 Box shadows

```css
box-shadow: [inset]? <offset-x> <offset-y> [<blur> [<spread>]]? <color>;
box-shadow: 0 1px 2px #0003, 0 8px 24px -8px #0004;   /* layers: first is on top */
```

**Measured computed form:** `0 1px 2px rgb(0 0 0/.2), inset 0 0 0 3px #08f` → `rgba(0, 0, 0, 0.2) 0px 1px 2px 0px, rgb(0, 136, 255) 0px 0px 0px 3px inset`.

What a shadow is and isn't (measured unless noted):

| Fact | Result |
|---|---|
| Changes the element's box size | **No** (100×50 with and without a `0 0 30px 20px` shadow) |
| Adds scrollable overflow | **No**: a 200px parent with `overflow: auto` and a child shadow of `100px` offset + `50px` spread has `scrollWidth` 200 = `clientWidth` 200 |
| Clipped by `overflow: hidden` on an ancestor | **Yes** (ink is clipped by the clip; L13) |
| Creates a containing block for `fixed` descendants | **No** (`0,0` vs `100,100` for `filter`, section 4.7) |
| Painted inside the border box (outer shadow) | **No**: outer shadows are clipped out of the border box (spec) |
| Follows `border-radius` | **Yes** (spec) |
| Blur | The blur radius B produces a Gaussian-like blur with standard deviation B/2 (spec text; not measured) |
| Spread | Grows (or with negative values shrinks) the shadow shape before blur |

Design notes (convention): real elevation uses **two or three layered shadows** (a tight contact shadow plus a larger soft one) with low alpha, and a **negative spread** on the large layer to avoid a halo on the sides. Shadows get less visible on dark surfaces; there, use lighter surfaces, borders or an inset highlight to communicate elevation.

**Animating `box-shadow` repaints a large area each frame** (widely reported; measure for your case). A common cheaper pattern is a pseudo-element with the final shadow whose `opacity` you animate.

### 4.7 `drop-shadow()`, `text-shadow`, outlines

**`filter: drop-shadow(x y blur color)`** casts the shadow of what was **actually painted** (the alpha channel), not the box. For a transparent PNG, an SVG icon, a `clip-path` shape or a rounded shape with transparent regions, the shadow follows the visible shape; `box-shadow` on the same element stays rectangular (or radius-shaped). It takes no `spread` and no `inset` (Filter Effects spec). For a plain rectangle the two look almost the same.

The hidden cost (**measured**): `filter` other than `none` creates a stacking context **and a containing block for fixed-position descendants**.

| Parent declaration | `position: fixed; top: 0; left: 0` child's top-left (parent at 100,100) |
|---|---|
| none | 0,0 (viewport) |
| `box-shadow` | 0,0 |
| `filter: drop-shadow(...)` | **100,100** |
| `filter: none` | 0,0 |
| `transform: translateZ(0)` | **100,100** |

So adding `filter` to a wrapper can pin its "fixed" toolbar to the wrapper (L13 and L18).

**`text-shadow`**: `x y blur color` per layer, no spread, applies to text (and its decorations in current engines), follows the glyphs. Use for low-key legibility on images, not for large visual effects.

**`outline`**: `outline-width | style | color`, `outline-offset`. **Measured:** a `10px` outline with `5px` offset leaves the box at 100×50: it doesn't affect layout. Outlines are drawn on top, may overlap neighbours, and may be clipped by an ancestor's `overflow`. Use them for **focus**:

```css
:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
```

A `box-shadow: 0 0 0 3px` ring looks similar but is **ink only**, not an outline: forced-colors/high-contrast modes drop author shadows while keeping outlines (MDN on `forced-colors`; verify in your target browsers), so a shadow-only focus ring can vanish for exactly the users who need it. Never write `outline: none` without a visible replacement (WCAG focus-visibility criteria; verify the exact wording in the W3C docs).

### 4.8 Hit-testing and pointer events

Outer shadows and outlines don't receive pointer events; the element's border box (with radius) does. **Measured**: `elementFromPoint` ignores the area outside the rounded corner (the (10,10) probes above), so a "circular button" is circular for clicks too. This is why invisible padding hit areas (L11) should be real padding, not shadows.

### 4.9 Putting a card together

```css
.card {
  --radius: 12px;
  padding: 1rem;
  border: 1px solid color-mix(in srgb, currentcolor 15%, transparent);
  border-radius: var(--radius);
  background: Canvas;
  box-shadow: 0 1px 2px #0002, 0 8px 24px -12px #0004;   /* contact + soft layer */
}
.card:focus-within { outline: 2px solid Highlight; outline-offset: 2px; }
.card > img { border-radius: calc(var(--radius) - 1px); }   /* inner radius = outer − border */
```

### 4.10 Frameworks

- **Tailwind:** `bg-*`, `bg-[url(...)]`, `bg-clip-text text-transparent`, `border`, `rounded-*` (use `rounded-full` for pills), `shadow-*`, `drop-shadow-*`, `ring-*`, `outline-*`. Tailwind composes `shadow-*` and `ring-*` through CSS custom properties; `ring` is a `box-shadow`, so the forced-colors caveat applies; verify in generated CSS for your version.
- **React/Next.js:** set `WebkitBackgroundClip` and `backgroundClip` both in inline style objects. CSS `background-image` is **not** optimized by `next/image`; for content images use `<Image>`, for decorative backgrounds ship appropriately sized/modern-format assets yourself.
- **Angular:** component styles are fine for all of this; remember `overflow: hidden` on host elements will clip shadows of children (L13), and `ViewEncapsulation` doesn't change painting.
- **Design tokens:** keep `--radius-*`, `--shadow-*` (full layered values), `--ring-*` as variables so themes (dark mode) can swap them.

---

## 5. Syntax and examples

```css
/* Cover image with a readability overlay and a color fallback */
.hero {
  background:
    linear-gradient(#0008, #0000 60%),
    url(hero.avif) center / cover no-repeat,
    #223;
}

/* Corner badge using edge-offset position, no extra element */
.panel { background: url(badge.svg) no-repeat right 8px top 8px / 24px; }

/* Pill, circle */
.pill   { border-radius: 9999px; }
.circle { aspect-ratio: 1; border-radius: 50%; }

/* Elliptical radius */
.blob { border-radius: 60% 40% 30% 70% / 60% 30% 70% 40%; }

/* Inset field + focus ring */
.field { box-shadow: inset 0 1px 2px #0003; }
.field:focus-visible { outline: 2px solid Highlight; outline-offset: 1px; }

/* Shadow that follows a transparent PNG/SVG */
.logo { filter: drop-shadow(0 2px 4px #0004); }

/* Enhancement only where supported */
@supports (corner-shape: squircle) { .tile { border-radius: 24px; corner-shape: squircle; } }
```

**Counter-examples:**

```css
.a { border: 1px red; }                       /* no style → no border (0px) */
.b { background: red, blue; }                 /* invalid: color only in the last layer */
.c { background-size: cover; } .c { background: url(x.png); }   /* size reset to auto */
.d { color: transparent; background-clip: text; }  /* invisible text if clip unsupported */
.e { outline: none; }                         /* no focus indicator */
.f { filter: drop-shadow(0 2px 4px #0004); }  /* now a fixed-position containing block */
```

---

## 6. Step-by-step behavior

**Case: the gradient-border card in 4.4.**

1. `border: 2px solid transparent` reserves 2px on each side; the border paints nothing of its own (transparent), but the **background-clip** default is `border-box`, so backgrounds extend under it.
2. The bottom layer (`linear-gradient(...) border-box`) paints the whole border box with the gradient, clipped to the rounded border-box shape.
3. The top layer (`linear-gradient(#fff,#fff) padding-box`) paints a solid white fill only inside the padding edge. Its **origin** and **clip** are `padding-box`.
4. Result: white interior, gradient ring. The radius clips both layers (the inner edge uses the *inner* radius = outer − border width).
5. If the top layer were `rgba(255,255,255,.5)`, the gradient would show through the interior too; if the card had a `box-shadow`, the shadow would paint outside, below everything.

**Case: `border-radius: 80px` on a 100×100 box.** The browser sums the radii on each side: 80 + 80 = 160 > 100, computes `f = 100/160 = 0.625`, and multiplies **all four** radii by it: 50px each. The result is a circle, identical to `50px` (measured by hit-test).

---

## 7. Visual demonstration

Save as a file and open it; each box probes one claim of this lesson.

```html
<!doctype html><meta charset="utf-8">
<style>
  body { font: 16px/1.4 system-ui; padding: 2rem; display: grid; gap: 2rem; grid-template-columns: repeat(3, 160px); }
  .box { width: 120px; height: 120px; background: #8cf; }
  .r80    { border-radius: 80px; }                       /* looks like a circle: scaled to 60px */
  .pill   { width: 160px; height: 48px; border-radius: 9999px; }
  .bs     { box-shadow: 0 0 0 10px #f06a, 20px 20px 0 0 #0004; }
  .tri    { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
  .ds     { filter: drop-shadow(10px 10px 0 #0006); }   /* on a WRAPPER of .tri: shadow visible */
  .tri-ds { clip-path: polygon(50% 0, 100% 100%, 0 100%); filter: drop-shadow(10px 10px 0 #0006); }   /* same element: shadow clipped */
  .tri-bs { clip-path: polygon(50% 0, 100% 100%, 0 100%); box-shadow: 10px 10px 0 #0006; }          /* same element: shadow clipped */
  .gb     { border: 6px solid transparent; border-radius: 16px;
            background: linear-gradient(#fff,#fff) padding-box, linear-gradient(135deg,#f06,#48f) border-box; }
  .nb     { border: 6px red; }                           /* no style: no border */
  .ol     { outline: 6px solid #f06; outline-offset: 6px; }
</style>
<div class="box r80"></div><div class="box pill"></div><div class="box bs"></div>
<div class="ds"><div class="box tri"></div></div><div class="box tri-ds"></div><div class="box tri-bs"></div>
<div class="box gb"></div>
<div class="box nb"></div><div class="box ol"></div>
<script>
  // Print geometry facts: shadows/outlines don't change the box
  document.querySelectorAll('.box').forEach(b => console.log(b.className, b.getBoundingClientRect().width, getComputedStyle(b).borderTopWidth));
</script>
```

What to notice: `.r80` renders as a circle; the wrapper `.ds` shows a triangle-shaped shadow, but `.tri-ds` and `.tri-bs` (shadow on the **same** element as the `clip-path`) show **no** shadow: I confirmed this by counting shadow-coloured pixels in a headless screenshot (0 for both same-element variants, 1335 for the wrapper). The clip applies to the element's whole painted output, shadow included. `.nb` shows no border; `.ol` has a gap between box and ring but the same box size.

---

## 8. Real-world applications

- **Cards, popovers, menus:** radius tokens + layered shadows + a 1px low-alpha border (a border survives forced-colors and low-contrast screens better than a shadow).
- **Hero sections:** image + gradient overlay for text contrast (L10) with a solid color fallback.
- **Pills, avatars, chips:** `9999px` / `50%` + `aspect-ratio`.
- **Form controls:** inset shadow for fields, `outline` for focus, `accent-color` for native controls.
- **Brand effects:** gradient text, gradient borders, squircle corners as progressive enhancement.
- **Icons/logos from transparent assets:** `drop-shadow` to follow the shape.
- **Dark mode:** swap shadow tokens for borders/lighter surfaces; re-check contrast of text over gradients.

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Gradient border | layered backgrounds (padding-box/border-box) | Works everywhere; needs a solid top layer |
| | `border-image` | Simple, ignores radius |
| | `background-clip: border-area` | Cleanest; not widely available yet |
| | pseudo-element with mask | Flexible; more code (L18) |
| Shadow of a shape | `filter: drop-shadow()` | Follows alpha; creates stacking context/containing block; no spread/inset |
| | `box-shadow` | Cheap, supports spread/inset; box-shaped |
| Focus ring | `outline` | Layout-free, robust in forced colors |
| | `box-shadow` ring | Easy to compose; vanishes in forced colors |
| | `border` change | Shifts layout unless reserved |
| Rounded images | `border-radius` on `<img>` | Simple |
| | wrapper `overflow: hidden` | Clips shadows/outlines of children |
| Pill | `9999px` | Works (overlap scaling); `50%` doesn't |
| Hairline | `1px` | Dependable; sub-pixel widths snap (measured) |
| Decorative images | `background-image` | No `alt`, no optimizer; ideal for decoration |
| | `<img>` + `object-fit` | Accessible, optimizable (L13) |

---

## 10. Common mistakes and misconceptions

1. **`border: 1px red` without a style** → 0px (measured).
2. **`background: red, blue`**: color is allowed only in the last layer (measured invalid).
3. **A `background` shorthand after longhands** resets size/position/repeat (measured).
4. **Thinking `background-position: 100%` means "100% from the left".** It aligns the image's right edge with the area's right edge.
5. **`background-size: cover` on a container with an unknown aspect ratio and expecting no cropping.**
6. **`color: transparent` with `background-clip: text` and no fallback.**
7. **Using `border-radius: 50%` for a pill** on a non-square box (an ellipse; measured).
8. **Believing `9999px` is a hack.** It is overlap scaling; but it only gives the *expected* result when all corners share it.
9. **Shadows inside `overflow: hidden` parents** that clip them; **shadows that "don't scroll"** (measured: no scrollable overflow).
10. **`filter` on a wrapper of a `fixed` element** (measured: containing block).
11. **`box-shadow` on a `clip-path`/transparent shape** (shadow is clipped or box-shaped).
12. **Shadow-only focus rings** (forced-colors) and `outline: none`.
13. **Large animated blurs** (repaint cost); animate a pseudo-element's opacity instead.
14. **Fractional border widths** expecting exact rendering (measured snapping).
15. **Using background images for content** (no alt text, no optimization).
16. **Using `corner-shape` without `border-radius`** (no effect), or as the only styling (Chromium-only).
17. **Dark-mode shadows copied from light mode** (invisible).
18. **Assuming `outline` always follows the radius in your support floor** without checking.

---

## 11. Debugging techniques

- **Which box?** In DevTools hover the element: the overlay shows margin, border, padding and content boxes; compare with `background-origin`/`background-clip` in *Computed*.
- **Missing border:** read the computed `border-top-style` and `border-top-width`; width `0px` with style `none` is the culprit.
- **Overridden background longhands:** in *Styles*, look for a later `background:` shorthand striking through your earlier longhands.
- **Shadow clipped:** walk ancestors checking `overflow`, `clip-path`, `contain: paint` (L13). A shadow that doesn't scroll is expected.
- **Sticky/fixed misbehaving after adding `filter`/`transform`:** read the ancestor's `filter`/`transform` in *Computed* (the L13 recipe, now with a measured example).
- **Radius not what you wrote:** compute sums per side; if > side length, everything scales.
- **Hit area vs paint area:** `document.elementFromPoint(x, y)` shows what receives the pointer (used for the radius measurements here).
- **Paint cost:** DevTools *Rendering → Paint flashing*, and the Performance panel's paint times while animating shadows.
- **Forced colors:** DevTools *Rendering → Emulate CSS media feature `forced-colors`* to see what disappears.

---

## 12. Best practices

1. Put the colour **last** in layered backgrounds; always provide a solid colour fallback under images.
2. Don't mix longhands and the shorthand carelessly: shorthand first, longhands after.
3. Use `background` for decoration and `<img>` for content.
4. Keep radius, shadow and ring values as **tokens**; choose a small scale (e.g. 4/8/12/16/full).
5. Use layered, low-alpha shadows with negative spread for elevation, and provide a border or surface change for dark mode.
6. Give every interactive element a visible **`outline`**-based `:focus-visible` style.
7. Use `filter: drop-shadow()` only for non-rectangular content and check what it does to `fixed` descendants.
8. Guard `background-clip: text` with `@supports`; keep text contrast checkable.
9. Treat `corner-shape` and `border-area` as enhancements with a baseline that already looks good.
10. Prefer `1px` hairlines; avoid fractional borders.
11. Test in forced-colors mode and with `overflow` ancestors.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Shorthand reset.** `.a { background-size: cover; background-position: 10px 20px; background-repeat: no-repeat; } .a { background: red; }`. What are the computed `background-size`, `-position`, `-repeat`, `-origin`, `-clip`? Fix the intent.

**E2 — Layers.** Which are valid, and why? (a) `background: red, blue;` (b) `background: linear-gradient(red, blue), red;` (c) `background: url(a.png) center / cover no-repeat, url(b.png) top left no-repeat, #eee;` (d) `background: url(a.png) red, url(b.png);`. For (c), which image is on top, and what is the computed `background-size` list?

**E3 — Gradient border.** Write a rounded card (12px) with a 3px gradient border and a white interior using only background layers. State the origin/clip of each layer, and name two situations where it breaks.

**E4 — Border widths.** Predict computed `border-top-width` (DPR 1) for: `5px none red`, `medium solid red`, `thin solid`, `thick solid`, `0.5px solid`, `1.5px solid`, `2.7px solid`, and `1px red`.

**E5 — Radius scaling.** A 100×100 box has `border-radius: 80px`. What is the effective radius and why? A 200×40 box with `9999px`, with `50%`, and with `20px`: which two match and what shape is the third? What if one corner is `0` and the others `9999px`?

**E6 — Shadow side effects.** A 200px-wide parent with `overflow: auto` contains a 200px-wide child with `box-shadow: 100px 0 0 50px red`. Predict the child's box width, the parent's `scrollWidth`, and what changes if the parent is `overflow: hidden`.

**E7 — Which shadow.** For (a) a rounded product card, (b) a transparent PNG logo, (c) a `clip-path` triangle (box-shadow or drop-shadow on the *same* element are both clipped: measured by pixels), (d) a floating toolbar that contains a `position: fixed` child: choose `box-shadow` or `drop-shadow()` and justify; flag the hidden cost for each.

**E8 — Focus ring.** Build a focus style with `:focus-visible`. Explain why `box-shadow: 0 0 0 3px` is a weaker choice, how `outline-offset` helps, and what you check in DevTools.

**E9 — Gradient text.** Write gradient text with an `@supports` guard and a plain-colour fallback. List three risks (support, contrast, rendering quirk).

**E10 — Tokens and frameworks.** (a) Define `--shadow-1/2/3` and `--radius-*` tokens and dark-mode overrides. (b) Map `shadow-*`, `rounded-*`, `ring-*` and `bg-clip-text` in Tailwind terms. (c) Where does a `background-image` hero sit relative to `next/image` optimization, and what do you do? (d) Give a cheaper hover animation for a large shadow.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** size **`auto`**, position **`0% 0%`**, repeat **`repeat`**, origin **`padding-box`**, clip **`border-box`** (all measured). Fix: put the longhands **after** `background: red`, or use `background-color: red`, or write them inside the shorthand: `background: red center / cover no-repeat`.
- **E2:** (a) **invalid** (color not in the last layer; measured false). (b) valid. (c) valid: **a.png is on top** (first listed), then b.png, then `#eee` underneath; sizes list: `cover, auto, auto` (a similar 3-layer rule measured as `auto, cover, auto`, one entry per layer including the colour layer). (d) **invalid**: the first layer has a color but is not the last, so it's rejected.
- **E3:**
  ```css
  .card { border: 3px solid transparent; border-radius: 12px;
    background: linear-gradient(#fff,#fff) padding-box, linear-gradient(135deg,#f06,#48f) border-box; }
  ```
  Top layer: origin and clip `padding-box`; bottom: `border-box`. Breaks if the interior must be transparent/semi-transparent or show a page image (the gradient shows through or the interior is white), and with `border-style` not painting but needing a non-`transparent` border color in forced-colors (the border disappears or is replaced). `border-area` or a masked pseudo-element covers those.
- **E4:** `0px`, `3px`, `1px`, `5px`, `1px`, `1px`, `2px`, `0px` (measured at DPR 1; snapping differs at other ratios).
- **E5:** Sum 80 + 80 = 160 > 100, `f = 100/160 = 0.625`, effective radius **50px** (hit-test pattern identical to `50px`; same for `9999px`). 200×40: `9999px` and `20px` match (a pill); `50%` is an **ellipse** (radii 100×20). With mixed corners (one `0`, others `9999px`) the spec uses one factor for **all** corners, computed from the most constrained side; I didn't measure that combination, so check it visually.
- **E6:** Child width **200px**; parent `scrollWidth` **200** (= `clientWidth`; shadows are ink, not scrollable overflow; measured); with `overflow: hidden` the shadow outside the 200px box is **clipped** (not visible at all since it extends beyond).
- **E7:** (a) `box-shadow` (box-shaped, cheap, supports spread/inset); (b) `drop-shadow()` (follows alpha; box-shadow would be a rectangle); (c) `drop-shadow()` on a **wrapper** of the clipped element (the element's own `box-shadow` is clipped by `clip-path`; the wrapper's filter applies after the clip); (d) `box-shadow`, since `filter` would make the toolbar the containing block of the `fixed` child (measured: 100,100 vs 0,0).
- **E8:** `:focus-visible { outline: 2px solid Highlight; outline-offset: 2px }`. A `box-shadow` ring is ink: it doesn't take part in layout (neither does outline), but forced-colors/high-contrast modes drop shadows and keep outlines; outlines also usually follow the radius now (verify). `outline-offset` separates the ring from the element's own border/background so it stays visible on matching colours. Check in DevTools: focus an element, confirm the ring isn't clipped by an `overflow: hidden` ancestor, and emulate `forced-colors`.
- **E9:** See section 4.3's `@supports` example. Risks: the unprefixed property's availability differs across engines, so keep the prefixed one; transparent text over a failed background is invisible; contrast checkers can't evaluate gradient clip; known quirks with stacking contexts/`<button>` in some browsers.
- **E10:** (a) e.g. `--shadow-1: 0 1px 2px #0002; --shadow-2: 0 4px 12px -2px #0003; --shadow-3: 0 12px 32px -8px #0004;` and `--radius-1: 4px; --radius-2: 8px; --radius-3: 12px; --radius-full: 9999px;`. Dark mode: `--shadow-*` lower alpha plus a border or lighter surface. (b) Tailwind `shadow-md`, `rounded-lg`/`rounded-full`, `ring-2`, `bg-clip-text text-transparent` (+ `bg-gradient`/`bg-linear` utilities); verify names in your version. (c) CSS `background-image` bypasses `next/image`; for content use `<Image>`, for decoration pre-size and compress assets (AVIF/WebP) yourself, optionally with `image-set()`. (d) Put the final shadow on a pseudo-element and animate its `opacity` (or `transform`) instead of the `box-shadow` values.
</details>

---

## 14. Active recall (without looking)

1. Name the three rectangles that control a background image and the defaults of origin and clip.
2. Where may the colour appear in a layered `background`, and which layer is on top?
3. What does the `background` shorthand reset?
4. Why does `border: 1px red` show nothing, and what are `thin`/`medium`/`thick`?
5. What does overlap scaling do, and why is `9999px` a pill?
6. Why is `50%` an ellipse on a non-square box?
7. Three things a `box-shadow` does **not** do.
8. Why does `filter: drop-shadow()` change `fixed` positioning of descendants?
9. When is `drop-shadow()` the right tool and what can't it do?
10. Why can a shadow-only focus ring fail, and what do you use instead?
11. How do you build a gradient border with radius using only backgrounds?
12. Which of `corner-shape` and `background-clip: text` is safe to rely on without a fallback?

---

## 15. Interview preparation

**Q1. Explain `background-origin` vs `background-clip`.** Origin sets where `0 0` and percentages refer to (default `padding-box`); clip sets where painting is cut (default `border-box`). Hence backgrounds show through transparent/dashed borders.

**Q2. `box-shadow` vs `filter: drop-shadow()`?** Box vs alpha shape; spread/inset only on box-shadow; `filter` creates a stacking context and a containing block for fixed descendants; drop-shadow suits PNG/SVG/clip-path shapes.

**Q3. Why does `border-radius: 9999px` work?** Overlap scaling shrinks all radii proportionally until adjacent radii fit; it's specified behaviour.

**Q4. A shadow disappears or doesn't scroll. Why?** Ink overflow is clipped by `overflow`/`clip-path`/containment but never adds scrollable overflow.

**Q5. Gradient border with a rounded corner?** Layered backgrounds with padding-box/border-box and a transparent border; or `border-area`/masks where supported.

**Q6. Accessible focus styles?** `:focus-visible` with `outline` and `outline-offset`; never `outline: none` alone; check forced-colors.

**Q7. How do you animate a large shadow efficiently?** Animate `opacity` of a pseudo-element with the final shadow; avoid animating blur/spread values.

---

## 16. Key takeaways

- Background = layers (first on top, colour only last) + three rectangles (origin `padding-box`, clip `border-box`, size `auto`). The shorthand **resets** the rest.
- `border-style: none` zeroes the width; keywords are 1/3/5px; fractional widths snap (measured).
- Radius overlap scaling makes `9999px` a pill; `50%` is an ellipse on non-square boxes; `corner-shape` is Chromium-only for now.
- Shadows and outlines are **ink**: no layout, no scrollable overflow, clipped by overflow/clip.
- `filter` (including `drop-shadow`) creates a containing block for `fixed` descendants (measured), `box-shadow` doesn't.
- Use `outline` for focus; shadow rings fail in forced colors.
- `background-clip: text` needs a guard; `border-area` and `corner-shape` are enhancements.
- Tokens for radius, shadow and ring make dark mode and theming tractable.

---

## 17. References

- CSS Backgrounds and Borders Module Level 3 (backgrounds, borders, radius overlap, shadows): <https://www.w3.org/TR/css-backgrounds-3/>
- CSS Backgrounds Module Level 4 (`background-clip: text`, `border-area`): <https://drafts.csswg.org/css-backgrounds-4/>
- CSS Borders and Box Decorations Module Level 4 (`corner-shape`): <https://drafts.csswg.org/css-borders-4/>
- MDN: `background-clip`: <https://developer.mozilla.org/en-us/docs/web/css/background-clip>
- Can I use: `background-clip: text`: <https://caniuse.com/background-clip-text>
- Web platform features explorer: `background-clip: text` (limited availability): <https://web-platform-dx.github.io/web-features-explorer/features/background-clip-text>
- Web platform features explorer: `corner-shape` (limited availability; Chrome 139): <https://web-platform-dx.github.io/web-features-explorer/features/corner-shape>
- Can I use: `corner-shape`: <https://caniuse.com/mdn-css_properties_corner-shape>
- Smashing Magazine: Beyond border-radius, what the CSS `corner-shape` property unlocks: <https://www.smashingmagazine.com/2026/03/beyond-border-radius-css-corner-shape-property-ui/>
- CSS-Tricks: `box-shadow` vs `filter: drop-shadow()`: <https://css-tricks.com/?p=261309>
- Filter Effects Module Level 1 (`drop-shadow()`): <https://www.w3.org/TR/filter-effects-1/>
- MDN: `outline`, `forced-colors`: <https://developer.mozilla.org/docs/Web/CSS/outline> · <https://developer.mozilla.org/docs/Web/CSS/@media/forced-colors>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping.*
