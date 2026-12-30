---
layout: default
title: "Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping"
---
# Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping

> Module 6 — Colors, backgrounds, borders, visual styling · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 17 — Backgrounds, Borders, Radius, Shadows](17_backgrounds_borders_shadows.md) · Next: Lesson 19 — Positioning Schemes *(say `next`)*

**Prerequisites:** [Lesson 17](17_backgrounds_borders_shadows.md) (shadows as ink, `filter` as containing block, clip-path clipping shadows), [Lesson 10](10_color_and_gradients.md) (alpha vs `opacity`, gradients), [Lesson 13](13_overflow_replaced_containing_blocks.md) (overflow, containing blocks, stacking-context-like triggers). This lesson closes Module 6 and sets up Module 7 (positioning, z-index, stacking contexts), because most effects below **create stacking contexts**.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux, DPR 1), 2026-11-24. This time I used **pixel sampling from headless screenshots** (stacking contexts, opacity groups, blending, filters, backdrop blur, masks) plus `elementFromPoint` and geometry for hit-testing and layout. "Measured" means I ran it; support claims come from MDN, web.dev, caniuse and the web-features explorer, so re-check before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L17)* A `position: fixed; top: 0` child sits inside a wrapper that has `filter: drop-shadow(...)`. Where does the child end up, and why?
2. *(L17)* You put `box-shadow` on an element that also has `clip-path`. Do you see the shadow? Where must the shadow go?
3. *(L10)* `opacity: .5` on a card versus `background: rgb(0 0 0 / .5)`: what is different for the card's text?
4. *(L13)* Does a shadow or a blurred element add scrollable overflow to a scroll container? Does `overflow: hidden` on an ancestor clip it?
5. *(L17)* Which rectangle does a background get clipped to by default, and what does `border-radius` do to hit-testing?
6. *(L13)* Name three properties that make an element the containing block of `position: fixed` descendants.

(Answers: 1. At the wrapper's corner, not the viewport's: any `filter` other than `none` makes the wrapper the containing block for fixed descendants (measured 100,100 vs 0,0) · 2. No: `clip-path` clips the element's own painted output, shadow included (pixel-measured 0 shadow pixels); put the shadow/filter on a **wrapper** · 3. `opacity` fades the whole element and its descendants as one group (and creates a stacking context); alpha in the background colour only affects that paint, so text stays opaque · 4. No (ink, not scrollable overflow; measured), and yes, an `overflow` clip on an ancestor clips it · 5. `border-box`; the rounded corners are excluded from hit-testing · 6. `transform`, `filter`, `perspective`, `contain: layout/paint`, `will-change` of those, `backdrop-filter`.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain the **group model** behind `opacity`, `filter`, `mask`, `clip-path` and blending: the element and its descendants are painted as one unit, then post-processed, then composited.
2. Predict the visual difference between `opacity` on a parent and alpha on each child, and between `opacity: 0`, `visibility: hidden` and `display: none` (rendering, hit-testing, layout).
3. Compose **filter** functions in the right order and know their side effects (stacking context, containing block, no layout change, cost).
4. Build glass/frosted surfaces with **`backdrop-filter`** with a safe fallback.
5. Use **`mix-blend-mode`**, **`background-blend-mode`** and **`isolation`**, and say when a blend "does nothing".
6. Use **`mask-image`** (alpha/luminance, gradients, SVG) for fades and icon colouring, and know that masks don't change hit-testing in Chrome 153 (measured).
7. Use **`clip-path`** (`inset`, `circle`, `polygon`, `path`, `shape()`), and say how clipping differs from `overflow` and `mask`.
8. List which of these properties create a **stacking context** (measured), and why that matters before Module 7.
9. Apply this in Tailwind, React, Next.js and Angular without breaking `fixed` UI.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `opacity`, `filter` functions, `clip-path` basic shapes, `mix-blend-mode`, `isolation`, `mask-image` | **Standard**; `isolation` Baseline widely available since Jan 2020 and `mix-blend-mode` widely available (MDN); `mask` unprefixed Baseline widely available since June 2026 (Chrome 120) |
| `backdrop-filter` | **Standard** (Filter Effects 2); Baseline 2024 newly available since 2024-09-16 (web-features) |
| `clip-path: shape()` | **Standard**; web-features lists it as Baseline newly available since 2026-02-24 (Chrome 135); check your support floor |
| `background-blend-mode`, `mask-composite`, `mask-mode` | **Standard**; `CSS.supports` true in Chrome 153; check caniuse for older engines |
| Application order of effects (filter, clip, mask, opacity) | **Standard** (Filter Effects / CSS Masking); consistent with my L17 measurement of `filter` + `clip-path` |
| Pointer events through masked/clipped/hidden areas | **Spec + implementation**: I measured Chrome 153 only |
| Performance advice | **Convention/reported**; measure for your case |
| Tailwind utilities and framework wrappers | **Framework behaviour**, verify in your version |

---

## 2. Context and motivation

These properties make an interface feel finished: dimmed disabled states, frosted headers, image fades, shaped avatars, hover tints. They are also the usual source of "impossible" bugs:

- a `position: fixed` toolbar that scrolls with its parent after someone added `filter`;
- a `z-index: 9999` modal that still sits behind a card because the card has `opacity: .99`;
- a faded overlay that blocks clicks, or an `opacity: 0` button that still gets focus;
- a blend mode that "does nothing" because the parent isolated it;
- a frosted header that shows no blur because the background is opaque.

All of them follow from one model: **effects operate on a rendered group, and most of them create a stacking context and a new coordinate/compositing scope.** This lesson gives you the model, a measured table of what creates a stacking context, and the hit-testing rules.

---

## 3. Conceptual explanation (mental model)

**1. Group, then post-process, then composite.** For an element with an effect, the browser paints the element **and all its descendants** into an offscreen group, applies the effects in a fixed order, then composites the result onto what's behind it:

```
descendants + element  ─►  filter  ─►  clip-path  ─►  mask  ─►  opacity  ─►  blend with backdrop
        (the group)        (pixels)    (shape)       (alpha)    (fade)         (mix-blend-mode)
```

That is why `clip-path` removed the drop-shadow in Lesson 17 (the filter ran first, then the clip cut its output) and why `opacity` on a parent can't be undone by a child.

**2. Effects change *painting*, not *layout*.** None of these change the box's size or its neighbours (measured: a `blur(20px)` element is still 100×100; ink doesn't add scrollable overflow). They do change **hit-testing** in some cases (clip-path yes, mask/opacity no; measured).

**3. Most effects create a stacking context.** A stacking context is an isolated painting scope: descendants' `z-index` values only compete with each other, and the whole group paints as one layer. That makes `z-index` values "stop working" across contexts. Module 7 teaches the rules; this lesson gives you the checklist of triggers.

**4. Where the pixels come from.**

| Property | Operates on | Result |
|---|---|---|
| `opacity` | the group's alpha | uniform fade |
| `filter` | the group's pixels | blur, colour changes, shadow of alpha |
| `backdrop-filter` | what is *behind* the element | frosted/tinted glass (needs a see-through element) |
| `mix-blend-mode` | the group vs its backdrop | Photoshop-style blends |
| `background-blend-mode` | an element's own background layers | blend among them |
| `mask` | the group's alpha, using another image | soft/shaped transparency |
| `clip-path` | the group's *shape* | hard edge, also for hit-testing |

---

## 4. Technical explanation

### 4.1 `opacity`

`opacity: 0..1` applies to the whole subtree as a **group**. Two measured consequences:

**Group vs per-element alpha.** Two overlapping children (red 60×60 and blue 60×60 offset by 30px):

| Setup | Overlap pixel (R,G,B) |
|---|---|
| Parent `opacity: .5` (children opaque) | **(126, 126, 255)**: the blue square hides the red one, then the *group* is faded |
| Each child `rgb(... / .5)` | **(127, 63, 191)**: you see the red *through* the blue |

So "fade a card" must be `opacity` on the card, not alpha on every child. A child **cannot** be more opaque than its parent: `opacity: 1` on a child inside a `.5` parent computes to `1` but is still rendered at the parent's 50% (measured computed value `1`).

**Hiding is three different things** (hit-testing measured on a 100×100 box, 5 probe points):

| Technique | Painted | Hit-testable (pointer) | Layout space | Notes |
|---|---|---|---|---|
| `opacity: 0` | no | **yes** (`HHHHH`) | kept | still clickable/focusable; keep for fade-in/out animations, pair with `pointer-events: none` when "gone" |
| `visibility: hidden` | no | **no** (`.....`) | kept | not focusable; descendants can opt back in with `visibility: visible` |
| `display: none` | no | no | **removed** | no box at all; not in the accessibility tree |

Rules: use `opacity` only for **visual** states and animations; to remove from interaction use `visibility`/`display`/`inert`; don't hide interactive content with `opacity: 0` alone (it stays focusable; I did not test assistive-technology exposure).

**Stacking context:** any `opacity` **below 1** creates one (measured: `.99` yes, `1` no). Don't leave `opacity: .99` hacks on containers that have z-indexed descendants.

### 4.2 `filter`

```css
filter: blur(4px) grayscale(.5) drop-shadow(0 2px 4px #0004);
```

Functions: `blur()`, `brightness()`, `contrast()`, `drop-shadow()`, `grayscale()`, `hue-rotate()`, `invert()`, `opacity()`, `saturate()`, `sepia()`, and `url(#svgFilter)`. Computed values serialize as written with normalised numbers (measured: `blur(2px) grayscale(50%) drop-shadow(2px 2px 4px #000)` → `blur(2px) grayscale(0.5) drop-shadow(rgb(0, 0, 0) 2px 2px 4px)`).

- **Order matters** (measured on a red box): `grayscale(1) sepia(1)` → **(73, 65, 51)** (brown); `sepia(1) grayscale(1)` → **(90, 90, 90)** (grey). The list is applied left to right.
- **Layout is untouched:** a `blur(20px)` box is still **100×100**, and a child with `blur(30px) drop-shadow(80px 0 0 red)` adds **no scrollable overflow** (`scrollWidth` 100 = `clientWidth` 100).
- **`filter` ≠ `none` creates a stacking context and a containing block for `fixed` descendants** (measured in L17: child at 100,100 vs 0,0). `filter: none` and `filter: grayscale(0)` differ: **`grayscale(0)` still creates a stacking context** (measured), `none` doesn't.
- `drop-shadow()` follows alpha (L17); `opacity()` as a filter function is the same fade but can be ordered in a filter chain.
- **Cost:** blur is paint-heavy and scales with radius and area; filtering big or animated areas is a classic jank source (reported widely; measure with DevTools). Prefer small radii, small areas, and animate `opacity`/`transform` instead of changing blur radius per frame.

### 4.3 `backdrop-filter`

```css
.glass {
  background: rgb(255 255 255 / .25);          /* must be see-through */
  backdrop-filter: blur(12px) saturate(1.4);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);   /* older Safari; check your floor */
}
@supports not (backdrop-filter: blur(1px)) {
  .glass { background: rgb(255 255 255 / .9); }       /* opaque-ish fallback */
}
```

It filters **what is painted behind the element** (inside the same stacking context scope) and shows it through the element's own transparent areas. MDN notes the element or its background must be transparent/partially transparent for the effect to be visible. **Measured:** behind a black/white stripe pattern, at a stripe edge the pixel under a blurred element was **(108, 108, 108)** (blurred grey) while outside it stayed sharp **(255, 255, 255)**. It also **creates a stacking context** (measured).

Support: **Baseline 2024 newly available since 2024-09-16** (web-features; Chrome 76, Safari with prefix earlier, Firefox later). Treat it as an enhancement and always give a readable fallback; check text contrast **against the blurred content**, which varies as the page scrolls (L10): use a tinted translucent background strong enough for 4.5:1 in the worst case.

### 4.4 Blending: `mix-blend-mode`, `background-blend-mode`, `isolation`

`mix-blend-mode` blends the element's group with the **backdrop within the same stacking context**. Applying a mode other than `normal` creates a stacking context (measured; spec). `background-blend-mode` blends an element's own background layers with each other and with its background colour. `isolation: isolate` forces a new stacking context so blending inside doesn't reach outside.

**Measured (yellow `multiply` over cyan):**

| Structure | Result pixel |
|---|---|
| yellow (255,255,0) `multiply` directly over cyan (0,255,255) | **(0, 255, 0)** (green, multiply) |
| same, but the yellow is inside a wrapper with `isolation: isolate` | **(255, 255, 0)** (the blend never sees the cyan: the isolated group's backdrop is transparent) |

So a blend that "does nothing" is usually a **sibling/ancestor boundary** problem: some ancestor between the element and the backdrop creates a stacking context (opacity < 1, transform, filter, isolation, etc.). Fix the structure or move the backdrop inside the same context. Use `isolation: isolate` deliberately on a component to **contain** blends and to contain `z-index` values (a clean alternative to `z-index: 0` + `position: relative`).

Typical uses: `difference`/`exclusion` for text over unknown images (quirky and contrast-unpredictable; not an accessibility guarantee), `multiply` to tint images, `plus-lighter` for cross-fades (listed by MDN; check support), `background-blend-mode: multiply` to colourise a photo via `background-color`.

### 4.5 Masks

```css
.fade-bottom {
  -webkit-mask-image: linear-gradient(#000 calc(100% - 2rem), transparent);
          mask-image: linear-gradient(#000 calc(100% - 2rem), transparent);
}
```

- **Alpha vs luminance:** for gradients and PNG/SVG images, the default `mask-mode: match-source` uses **alpha** for images and gradients (luminance for SVG `<mask>` references; MDN documents both types). Opaque parts show, transparent parts hide.
- Longhands mirror backgrounds: `mask-image`, `mask-position`, `mask-size`, `mask-repeat`, `mask-origin`, `mask-clip` (default `border-box`), plus `mask-composite` (`add | subtract | intersect | exclude`) and `mask-mode`. A layer with only `mask-image` implies defaults: position `0% 0%`, size `auto`, repeat `repeat`, origin/clip `border-box`, composite `add` (MDN).
- The `mask` shorthand **resets** the `mask-border-*` longhands, so declare those after it (MDN).
- **Measured:** a red 100×60 box with `mask-image: linear-gradient(to right, transparent, #000)` sampled at x = 5, 50, 95: **(255,241,241)**, **(255,126,126)**, **(255,11,11)**: alpha rising from ~5% to ~95%.
- **Hit-testing is *not* affected by the mask in Chrome 153** (measured: the fully masked-out left 40% still returned the element, `HHHHH`). A mask-faded overlay can still **block clicks** where it is invisible; add `pointer-events: none` when the overlay must be click-through.
- A mask **creates a stacking context** (measured).
- **Support:** unprefixed `mask-*` shipped in Chrome 120; MDN labels `mask` Baseline 2023 newly available (widely available for `mask-image` since December 2023). `-webkit-mask-*` prefixed forms remain common in tooling output; shipping both is harmless.
- **Icon colouring pattern:** `background-color: currentcolor; mask: url(icon.svg) center / contain no-repeat;` lets one monochrome SVG take the text colour (note: forced-colors modes may need `forced-color-adjust` care; test).

### 4.6 Clipping: `clip-path`

```css
clip-path: inset(0 round 12px);                 /* rectangle with radius */
clip-path: circle(40% at 50% 40%);
clip-path: polygon(50% 0, 100% 100%, 0 100%);
clip-path: path("M0 0 L100 0 L100 100 Z");       /* fixed coordinates in px */
clip-path: shape(from 0 0, line to 100% 0, ...); /* responsive, newer syntax */
clip-path: url(#clip);                           /* SVG <clipPath> */
```

Facts (measured unless noted):

- **Hit-testing follows the clip** (inset(0 50% 0 0): only the left half is hit; `circle(20%)`: only the centre is hit).
- It clips the element's **own** shadows/outlines (pixel-measured in L17: 0 shadow pixels on the same element; a wrapper's filter works).
- It **creates a stacking context** (measured) and does not change layout.
- It clips **descendants too** (group model), unlike `border-radius` + `overflow` which also affects scroll behaviour.
- `shape()`: Baseline newly available since 2026-02-24 per web-features (Chrome 135); `CSS.supports('clip-path','shape(from 0 0, line to 10px 10px)')` is true in Chrome 153. `path()` uses fixed pixel coordinates (doesn't scale with the box), which is why `shape()` or `polygon()` with percentages is preferred for responsive shapes.
- Shape transitions: browsers interpolate between **compatible** shapes (same function, same point counts); mismatched shapes snap (spec behaviour; not re-measured here).

**`clip-path` vs `overflow` vs `mask`:**

| | `overflow: hidden/clip` | `clip-path` | `mask` |
|---|---|---|---|
| Shape | rounded rectangle (padding box) | any shape | any alpha |
| Edge | hard | hard (anti-aliased) | soft |
| Affects scroll/layout | **yes** (scroll container for `hidden`) | no | no |
| Hit-testing | clipped parts not hit | **clipped parts not hit** | **still hit (measured)** |
| Stacking context | no | **yes** | **yes** |
| Clips own shadow | n/a | yes | yes |

### 4.7 Which properties create a stacking context (measured)

Test: a blue parent (80×80) with a red child (`z-index: -1`) inside. If the parent **is** a stacking context, the child paints **above the parent's background** (we see red); if not, the child goes **below** the parent's background (we see blue).

| Parent declaration | Creates a stacking context? |
|---|---|
| (none) | no |
| `opacity: .99` | **yes** |
| `opacity: 1` | no |
| `filter: grayscale(0)` | **yes** |
| `filter: none` | no |
| `mask-image: linear-gradient(...)` | **yes** |
| `clip-path: inset(0)` | **yes** |
| `mix-blend-mode: multiply` | **yes** |
| `mix-blend-mode: normal` | no |
| `isolation: isolate` | **yes** |
| `backdrop-filter: blur(1px)` | **yes** |
| `transform: translateZ(0)` | **yes** |
| `transform: none` | no |
| `will-change: opacity` / `will-change: filter` | **yes** |
| `contain: paint` | **yes** |
| `perspective: 100px` | **yes** |
| `position: relative` | no |
| `position: relative; z-index: auto` | no |
| `position: relative; z-index: 0` | **yes** |
| `position: sticky; top: 0` | **yes** |
| a flex item with `z-index: 0` (and `position: relative` in my test) | **yes** |
| `overflow: hidden` | no |

Keep this table for Module 7. The practical rule: **`z-index` is only meaningful relative to the nearest stacking context**, and effects silently introduce new ones.

### 4.8 Putting effects together

```css
.card { isolation: isolate; border-radius: 12px; overflow: hidden; }            /* contain z-index & blends */
.card img { filter: saturate(1.1); transition: filter .2s; }
.card:hover img { filter: saturate(1.3) brightness(1.05); }
.card .scrim { background: linear-gradient(#0000, #000a); }                       /* gradient overlay, no filter needed */
.header { position: sticky; top: 0; background: rgb(255 255 255 / .6); backdrop-filter: blur(12px); }
.scroller { overflow: auto; mask-image: linear-gradient(transparent, #000 1.5rem, #000 calc(100% - 1.5rem), transparent); }
.avatar { clip-path: circle(50%); }                                               /* or border-radius: 50% */
```

For a plain circular avatar prefer `border-radius: 50%` (cheaper, lets shadows work, no stacking context); use `clip-path` when the shape isn't a rounded rectangle.

### 4.9 Frameworks

- **Tailwind:** `opacity-*`, `blur-*`, `brightness-*`, `drop-shadow-*`, `backdrop-blur-*`, `mix-blend-*`, `bg-blend-*`, `isolate`, `isolation-auto`, and `clip-path`/`mask` utilities depending on version; filter utilities **compose** into one `filter` value via CSS variables, so the order is fixed by the framework rather than by class order (verify in your version's generated CSS).
- **React/Next.js:** don't put `filter`, `transform`, `backdrop-filter` or `opacity < 1` on a wrapper that contains your portal-less `fixed` UI (modals, toolbars); render them in a portal at the document root (React portals) or move the effect inward. Animation wrappers that apply `transform`/`opacity` during route transitions can temporarily change the containing block of `fixed` children.
- **Angular:** animation triggers on `opacity`/`transform` of a host element do the same; place overlays with the CDK overlay container (outside the animated tree).
- **Design tokens:** `--blur-*`, `--scrim`, `--surface-glass` and their `@supports` fallbacks belong in the theme, not scattered in components.

---

## 5. Syntax and examples

```css
/* Disabled state: fade whole control */
.btn[disabled] { opacity: .5; pointer-events: none; }

/* Grayscale until hover */
.logo { filter: grayscale(1) contrast(.9); transition: filter .2s; }
.logo:hover { filter: none; }

/* Frosted header with fallback */
.nav { background: rgb(255 255 255 / .9); }
@supports (backdrop-filter: blur(1px)) {
  .nav { background: rgb(255 255 255 / .55); backdrop-filter: blur(10px) saturate(1.3); }
}

/* Blend: tint a photo through its background colour */
.tinted { background: url(photo.jpg) center / cover; background-color: #3a6; background-blend-mode: multiply; }

/* Contain blends and z-index inside a component */
.widget { isolation: isolate; }

/* Mask: fade a list's end; mask an icon */
.list  { mask-image: linear-gradient(#000 calc(100% - 3rem), transparent); }
.icon  { background: currentcolor; mask: url(star.svg) center / contain no-repeat; -webkit-mask: url(star.svg) center / contain no-repeat; }

/* Clip: reveal animation */
.reveal { clip-path: inset(0 100% 0 0); transition: clip-path .4s; }
.reveal.on { clip-path: inset(0 0 0 0); }
```

**Counter-examples:**

```css
.a { opacity: 0; }                              /* invisible but clickable and focusable */
.b { opacity: .99; z-index: 1; }                /* creates a stacking context: children can't escape */
.c { filter: drop-shadow(0 2px 4px #0004); }    /* on a wrapper of fixed UI: breaks fixed positioning */
.d { backdrop-filter: blur(12px); background: #fff; }   /* opaque background: nothing to see */
.e { mix-blend-mode: multiply; } .e-parent { opacity: .9; } /* parent isolates the group: blend sees a transparent backdrop */
.f { mask-image: linear-gradient(#000, transparent); }  /* still intercepts clicks where invisible */
.g { box-shadow: 0 4px 8px #0004; clip-path: circle(50%); }   /* shadow clipped away */
```

---

## 6. Step-by-step behavior

**Case: a sticky frosted header over a scrolling page.**

1. The header is `position: sticky; top: 0` (creates a stacking context, measured) with `background: rgb(255 255 255 / .55)` and `backdrop-filter: blur(10px)`.
2. On each frame the browser paints the page content **behind** the header (everything earlier in the same stacking-context scope), captures that region, blurs it, and paints it inside the header's box, then paints the header's translucent background and content on top.
3. Because the header is translucent, the blurred content shows through; if an ancestor of the header has `opacity < 1`, `filter`, or `isolation`, the "backdrop" is only what's inside *that* ancestor's context, which can make the blur look empty.
4. Text in the header is composited over blurred, moving content: contrast varies; the 0.55 alpha tint is your contrast guarantee.

**Case: `mix-blend-mode: multiply` that "doesn't work".** The element is inside `.card { opacity: .98 }`. `opacity < 1` makes `.card` a stacking context (measured), so the card is an isolated group; the element blends only with other things *inside* `.card` (transparent where nothing is painted), so multiply has no visible effect. Removing the `opacity` (or moving the backdrop inside the card) restores the blend. Measured analogue: yellow over cyan = (0,255,0) directly, (255,255,0) when wrapped in `isolation: isolate`.

---

## 7. Visual demonstration

Save as a file and open it. Each swatch demonstrates one claim.

```html
<!doctype html><meta charset="utf-8">
<style>
  body { font: 14px system-ui; margin: 1rem; display: grid; grid-template-columns: repeat(4, 150px); gap: 1.5rem; }
  .cell { position: relative; width: 120px; height: 120px; outline: 1px dashed #999; }
  .a, .b { position: absolute; width: 70px; height: 70px; }
  .a { left: 0; top: 0; background: #e33; } .b { left: 40px; top: 40px; background: #36e; }
  .g  { opacity: .5; }                              /* group fade: overlap is blue-ish, red not visible through */
  .pa .a { background: rgb(238 51 51 / .5); } .pa .b { background: rgb(51 102 238 / .5); }  /* per-element alpha */
  .stripes { background: repeating-linear-gradient(90deg, #000 0 10px, #fff 10px 20px); }
  .glass { position: absolute; inset: 20px; background: rgb(255 255 255 / .15); backdrop-filter: blur(8px); }
  .cyan { background: #0ff; } .yel { position: absolute; inset: 20px; background: #ff0; mix-blend-mode: multiply; }
  .iso { isolation: isolate; position: absolute; inset: 0; }   /* wrap .yel to see the blend vanish */
  .mask { background: #e33; mask-image: linear-gradient(to right, transparent, #000); }
  .clip { background: #e33; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
</style>
<div class="cell g"><div class="a"></div><div class="b"></div></div>
<div class="cell pa"><div class="a"></div><div class="b"></div></div>
<div class="cell stripes"><div class="glass"></div></div>
<div class="cell cyan"><div class="yel"></div></div>
<div class="cell cyan"><div class="iso"><div class="yel"></div></div></div>
<div class="cell mask"></div>
<div class="cell clip"></div>
<script>
  // Hit-test probes (where does a click land?)
  const probe = (el, x, y) => document.elementFromPoint(el.getBoundingClientRect().left + x, el.getBoundingClientRect().top + y) === el;
  const m = document.querySelector('.mask'), c = document.querySelector('.clip');
  console.log('masked-out left edge still hit:', probe(m, 3, 60), '| clipped corner hit:', probe(c, 3, 3));
</script>
```

What to notice: swatch 1 vs 2 differ at the overlap (group fade vs per-element alpha); swatch 3 shows a soft blur band; swatch 4 is green where yellow overlaps cyan, swatch 5 stays yellow; the mask swatch's left edge is invisible yet still hit (`true`), the clipped corner is not (`false`).

---

## 8. Real-world applications

- **Disabled and loading states:** `opacity` on the whole control; skeleton shimmer using gradient + `mask` or `background-position` animation.
- **Navigation bars and modals:** frosted headers (`backdrop-filter`) with opaque fallbacks; scrims via gradient/alpha rather than `filter`.
- **Images:** `filter` for hover polish, `mix-blend-mode`/`background-blend-mode` for duotones, `clip-path` for non-rectangular crops, `mask` for fades.
- **Scrollers:** mask fades at the edges instead of overlays (no `pointer-events` fiddling for the *content*).
- **Icon systems:** `mask` + `currentcolor` to theme monochrome SVGs.
- **Component isolation:** `isolation: isolate` on widgets so inner `z-index` values never leak.
- **Dark mode:** `filter: invert()` hacks are brittle; prefer real tokens (L10, L26).

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Fade element | `opacity` | Group fade, stacking context, still hit-testable |
| | alpha colours | Per-paint, no group effect; doesn't fade children |
| Hide | `visibility`/`display`/`inert` | Remove interaction; `opacity: 0` doesn't |
| Soft edge | `mask-image` | Soft, hit-testing unaffected, stacking context |
| | gradient overlay | Simple, but blocks clicks unless `pointer-events: none`; needs a matching background |
| Hard shape | `clip-path` | Any shape, hit-tests the shape, clips own shadows |
| | `overflow: hidden` + `border-radius` | Rounded rects only, affects scroll |
| Frosted glass | `backdrop-filter` | Cost, contrast, needs fallback |
| | semi-opaque colour | Zero cost, no blur |
| Tinted images | `background-blend-mode` | Cheap, same element only |
| | `mix-blend-mode` | Blends with backdrop, structure-sensitive |
| Z-index scoping | `isolation: isolate` | Explicit, no side effects besides the context |
| | `position: relative; z-index: 0` | Works, but positioned |
| Dark mode recolor | tokens/`color-scheme` | Robust |
| | `filter: invert(1) hue-rotate(180deg)` | Quick, brittle (images, shadows, gradients) |

---

## 10. Common mistakes and misconceptions

1. **Using `opacity` to hide interactive things** (measured: hit-testable; also focusable).
2. **Thinking a child can override the parent's `opacity`** (it can't).
3. **Fading with per-child alpha and expecting a group fade** (measured overlap differs).
4. **Adding `filter`/`transform`/`opacity<1`/`backdrop-filter` to a wrapper of `fixed` or z-indexed UI** (new stacking context; for `filter`/`transform` also a containing block; measured).
5. **`opacity: .99`, `will-change: opacity` as "performance" sprinkles** (each creates a stacking context; measured).
6. **Expecting `backdrop-filter` to show without a translucent element**, or without a fallback (Baseline 2024 only).
7. **Blend modes that "do nothing"** because an ancestor isolates (measured: isolation turns green into yellow).
8. **Believing `mask` blocks pointer events only where visible** (measured: masked-out areas still receive events in Chrome 153).
9. **Using `box-shadow` or `drop-shadow` on the same element as `clip-path`** (clipped away; L17).
10. **`clip-path: path()` for responsive shapes** (fixed px coordinates).
11. **Animating `filter: blur()` on large areas** (paint cost).
12. **Filter order assumptions** (measured: `grayscale sepia` ≠ `sepia grayscale`).
13. **`filter: grayscale(0)` thinking it's "no filter"** (it still creates a stacking context; use `none`).
14. **Relying on `mix-blend-mode: difference` for text contrast** (unpredictable; not an accessibility technique).
15. **Using a gradient overlay as a click blocker or forgetting `pointer-events: none` on decorative overlays.**
16. **Using `clip-path` where `border-radius: 50%` would do** (loses shadows, adds a stacking context).
17. **`mask` shorthand after `mask-border-*` longhands** (shorthand resets them).

---

## 11. Debugging techniques

- **`z-index` ignored or content behind the wrong thing:** walk up the ancestors in *Computed* and check `opacity`, `filter`, `transform`, `mask-image`, `clip-path`, `mix-blend-mode`, `isolation`, `backdrop-filter`, `will-change`, `contain`, `position` + `z-index` (use the table in 4.7). The nearest ancestor with one of them is your stacking context.
- **Fixed element scrolling with its parent:** read the ancestors' `filter`/`transform`/`perspective`/`backdrop-filter`/`contain` (L13 recipe).
- **Blend not working:** temporarily add `isolation: isolate` to the element's parent; if the result changes, a context boundary was in the way; remove the offending `opacity`/`transform`/`filter` between the element and its backdrop.
- **Hit-testing questions:** `document.elementFromPoint(x, y)` (what I used) and DevTools' element picker; pointer events on masked or `opacity: 0` content are expected.
- **Backdrop not blurring:** is the element's background translucent? Is an ancestor creating an isolated context? `CSS.supports('backdrop-filter','blur(1px)')`?
- **Paint cost:** DevTools *Rendering → Paint flashing*, *Layers*, and a Performance recording while interacting; reduce blur radius/area first.
- **Pixel truth:** headless screenshot + a pixel read (as in this lesson) settles "does this render?" questions that computed styles can't.

---

## 12. Best practices

1. Use `opacity` for visual fades, **`visibility`/`display`/`inert`** for removal from interaction.
2. Put effects on **leaf or component-internal elements**, not on page-level wrappers that contain `fixed`/overlay UI.
3. Use `isolation: isolate` to scope `z-index` and blends deliberately.
4. Always provide a **fallback** for `backdrop-filter` and `clip-path: shape()`/newer syntax via `@supports` or a graceful baseline.
5. Ensure text contrast **over the worst-case** backdrop for frosted surfaces.
6. Prefer `mask` for soft edges and `clip-path` for hard shapes; know which blocks clicks.
7. Keep blur radii small and areas limited; animate `opacity`/`transform`, not blur radius.
8. Prefer `border-radius` for rounded shapes; reserve `clip-path` for non-rounded shapes.
9. Use `filter: none` (not `grayscale(0)`) to reset.
10. Test effects with `forced-colors` and `prefers-reduced-motion` in mind (effects shouldn't carry information).
11. Document the stacking-context triggers in the design system's overlay guidance.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Group vs alpha.** Two overlapping squares (red, then blue on top, overlapping in a 30×30 area). Predict the overlap colour (approximately, on white) for (a) parent `opacity: .5` with opaque children, and (b) each child at 50% alpha. Which would you use for a "disabled card", and why?

**E2 — Stacking-context checklist.** For each declaration say whether it creates a stacking context: `opacity: 1`, `opacity: .99`, `filter: none`, `filter: grayscale(0)`, `mask-image: linear-gradient(#000,#000)`, `clip-path: inset(0)`, `mix-blend-mode: normal`, `isolation: isolate`, `transform: none`, `will-change: filter`, `position: relative`, `position: relative; z-index: 0`, `overflow: hidden`, `contain: paint`.

**E3 — Hit-testing.** A 100×100 element. Predict whether a click at (10,50), (50,50), (90,50) lands on it for: `opacity: 0`; `visibility: hidden`; `filter: blur(10px)`; `mask-image: linear-gradient(to right, transparent 40%, #000 40%)`; `clip-path: inset(0 50% 0 0)`; `clip-path: circle(20%)`.

**E4 — Filter chains.** Predict the colour of a red box under `grayscale(1) sepia(1)` and under `sepia(1) grayscale(1)` (one is grey). What does `getComputedStyle().filter` return for `blur(2px) grayscale(50%)`? Does `blur(20px)` change the element's bounding box or scrollable overflow?

**E5 — Blend or not.** Yellow (255,255,0) with `mix-blend-mode: multiply` over cyan (0,255,255): what colour? What if the yellow sits in a parent with `isolation: isolate`? And in a parent with `opacity: .98`? Explain each in terms of stacking contexts.

**E6 — Frosted header.** Write a sticky header with `backdrop-filter`, an `@supports` fallback, and a contrast plan. List three reasons the blur might not appear.

**E7 — Fade scroller.** Make a scrolling list that fades at the top and bottom edges. Compare the `mask-image` solution with a gradient-overlay solution regarding clicks, background dependency and stacking.

**E8 — Shape and shadow.** Create a triangular card with a shadow. Which element gets `clip-path` and which gets `filter: drop-shadow()`? What is the hit area of the card? Why is `box-shadow` on the clipped element useless?

**E9 — The broken toolbar.** A page's header wrapper has `filter: drop-shadow(0 2px 6px #0003)`; its `position: fixed; bottom: 0` toolbar child now scrolls with the wrapper. Explain the cause (measured) and give three fixes.

**E10 — Choose and map.** (a) For each of: disabled button, hidden dialog, soft image edge, circular avatar, hard diagonal crop, tint a photo, scope z-index in a component: pick the tool. (b) Map two of them to Tailwind utilities. (c) Name two ways to keep a blur effect cheap.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** (a) group fade: the blue square hides the red one, then the group is faded: overlap ≈ **(126, 126, 255)** (measured); (b) per-child alpha: overlap ≈ **(127, 63, 191)**, a purple where red shows through blue. Disabled card → **(a) `opacity` on the card** (uniform, text fades with it, no see-through artefacts).
- **E2:** `opacity: 1` **no**; `opacity: .99` **yes**; `filter: none` **no**; `filter: grayscale(0)` **yes**; `mask-image: …` **yes**; `clip-path: inset(0)` **yes**; `mix-blend-mode: normal` **no**; `isolation: isolate` **yes**; `transform: none` **no**; `will-change: filter` **yes**; `position: relative` **no**; `position: relative; z-index: 0` **yes**; `overflow: hidden` **no**; `contain: paint` **yes** (all measured).
- **E3:** `opacity: 0` → `HHHHH` (clicks land); `visibility: hidden` → none land; `blur(10px)` → all land; the mask → **all land** (masked-out area still receives events in Chrome 153); `inset(0 50% 0 0)` → only the left side: of your three points only **(10,50)** lands (measured pattern `H....` over my five probes); `circle(20%)` → only the centre point lands.
- **E4:** `grayscale(1) sepia(1)` → brownish **(73, 65, 51)**; `sepia(1) grayscale(1)` → grey **(90, 90, 90)**. Computed: `blur(2px) grayscale(0.5)`. `blur(20px)` does **not** change the bounding box (100×100) or the scrollable overflow (measured).
- **E5:** Directly over cyan: **(0, 255, 0)**. In an `isolation: isolate` parent: **(255, 255, 0)**: the isolated group's backdrop is transparent, so multiply has nothing to multiply with. In an `opacity: .98` parent: the same situation (opacity < 1 creates a stacking context and an isolated group), so no blend with the cyan outside; I measured the isolation case and the stacking-context creation separately, and I did not pixel-test this combined `.98` case.
- **E6:**
  ```css
  .header { position: sticky; top: 0; background: rgb(255 255 255 / .9); }
  @supports (backdrop-filter: blur(1px)) {
    .header { background: rgb(255 255 255 / .55); backdrop-filter: blur(10px) saturate(1.3); }
  }
  ```
  Contrast plan: text must meet 4.5:1 against the *worst* content behind a 55% white tint (test with dark and busy images); raise the alpha if it doesn't. No blur because: opaque background; an ancestor creates an isolated context so there's nothing behind it in scope; unsupported browser (fallback applies).
- **E7:** `.list { overflow: auto; mask-image: linear-gradient(transparent, #000 1.5rem, #000 calc(100% - 1.5rem), transparent); }`: works over any background, adds no extra elements, content stays clickable (masks don't affect hit-testing in Chrome 153), and creates a stacking context. Because the mask is on the scroll container it should stay fixed relative to the box while the content scrolls (expected behaviour; I did not pixel-test the scrolling case). A gradient overlay needs a matching background colour, an extra element, and `pointer-events: none` so it doesn't block clicks.
- **E8:** Wrapper gets `filter: drop-shadow(...)`, the inner card gets `clip-path: polygon(50% 0, 100% 100%, 0 100%)`. The hit area is the **triangle** (clip-path hit-tests the shape, measured). `box-shadow` on the clipped element is clipped away along with the rest of the element's overflow (pixel-measured: 0 shadow pixels in L17).
- **E9:** `filter ≠ none` makes the wrapper the containing block for `fixed` descendants (measured: child at 100,100 instead of 0,0), so "fixed" is relative to the wrapper and it scrolls with it. Fixes: (1) move the toolbar outside the filtered wrapper (sibling or portal at the root); (2) put the filter on an inner element that doesn't contain the toolbar (e.g., on the header itself, or use `box-shadow` instead); (3) replace `filter: drop-shadow` with `box-shadow` if the shape is rectangular.
- **E10:** (a) disabled button: `opacity` (+ `pointer-events`/`disabled`); hidden dialog: `display: none`/`visibility`/`inert` (not `opacity: 0` alone); soft image edge: `mask-image`; circular avatar: `border-radius: 50%`; hard diagonal crop: `clip-path: polygon()`; tint a photo: `background-blend-mode: multiply` with a background colour; scope z-index: `isolation: isolate`. (b) e.g. `opacity-50`, `isolate`, `backdrop-blur-md`, `mix-blend-multiply` (verify names). (c) Keep radius/area small and animate `opacity`/`transform` instead of blur values; limit `backdrop-filter` to small, static surfaces.
</details>

---

## 14. Active recall (without looking)

1. Describe the group model and the order in which effects are applied.
2. What's the visual difference between parent `opacity: .5` and children at 50% alpha?
3. How do `opacity: 0`, `visibility: hidden` and `display: none` differ for painting, hit-testing and layout?
4. Name six properties/values that create a stacking context, and two that don't (`opacity: 1`, `position: relative`).
5. What two side effects does `filter` have besides its visual effect?
6. Does a mask block clicks where it is transparent (in Chrome 153)? Does `clip-path`?
7. When does `backdrop-filter` show nothing?
8. Why can `mix-blend-mode` "do nothing", and how does `isolation` relate?
9. What's the difference between `mask` and `clip-path` for hit-testing and edges?
10. Why prefer `border-radius: 50%` over `clip-path: circle()` for avatars?
11. Why is `filter: grayscale(0)` not equivalent to `filter: none`?
12. Which three techniques fix a fixed toolbar broken by a `filter` on its wrapper?

---

## 15. Interview preparation

**Q1. Why did my `z-index: 9999` modal render behind a card?** The card (or an ancestor) creates a stacking context (`opacity < 1`, `transform`, `filter`, `isolation`, etc.), so its descendants are scoped; compare the stacking contexts of the modal's ancestors, or portal the modal to the root.

**Q2. `opacity` vs alpha colour?** Group vs paint; stacking context; children can't be more opaque.

**Q3. How do you make a frosted-glass header safely?** `backdrop-filter` with a translucent background, an `@supports` fallback to an opaque-ish background, contrast against worst-case content, avoid wrapping ancestors that isolate the backdrop.

**Q4. `mask` vs `clip-path`?** Soft alpha vs hard shape; clip-path hit-tests the shape and masks (Chrome) don't; both create stacking contexts.

**Q5. A fixed footer scrolls with its parent after adding a shadow. Why?** `filter: drop-shadow()` on the ancestor makes it the containing block for fixed descendants; use `box-shadow` or move the element.

**Q6. How do blend modes interact with stacking contexts?** A blend mode blends within its stacking context and itself creates one; isolation boundaries stop blends reaching outside.

**Q7. How do you hide something properly?** `display: none` or `visibility: hidden`/`inert` for interaction; `opacity` only for visual transitions, combined with state changes.

**Q8. Performance rules for effects?** Small radii and areas, avoid animating blur, animate opacity/transform, limit `backdrop-filter`, measure with DevTools.

---

## 16. Key takeaways

- Effects work on a **painted group** (element + descendants) in the order filter → clip → mask → opacity → blend; they change painting, not layout.
- `opacity < 1`, non-`none` `filter`, `mask`, `clip-path`, non-normal blend, `isolation: isolate`, `backdrop-filter`, `transform`, `will-change` (opacity/filter), `contain: paint`, `perspective`, `position` + `z-index`/`sticky` **create stacking contexts** (all measured); `overflow: hidden`, `opacity: 1`, `filter: none`, `position: relative` alone don't.
- `filter`/`transform` also make **containing blocks for fixed descendants**.
- `opacity: 0` stays clickable; `visibility: hidden` doesn't; `display: none` leaves layout.
- `clip-path` hit-tests the shape and clips its own shadows; a mask is soft and (Chrome 153) doesn't change hit-testing.
- `backdrop-filter` needs a translucent element, creates a stacking context and needs a fallback; Baseline 2024 newly available.
- Blends are scoped by stacking contexts: `isolation: isolate` contains them (measured green → yellow).
- Keep cost and contrast in mind; use `border-radius` before `clip-path`, `box-shadow` before `drop-shadow` when the shape is a box.

---

## 17. References

- Filter Effects Module Level 1 (`filter`, `drop-shadow()`): <https://www.w3.org/TR/filter-effects-1/>
- Filter Effects Module Level 2 (`backdrop-filter`): <https://www.w3.org/TR/filter-effects-2/>
- Compositing and Blending Level 1/2 (`mix-blend-mode`, `isolation`, `background-blend-mode`): <https://www.w3.org/tr/compositing-1/> · <https://drafts.csswg.org/compositing/>
- CSS Masking Module Level 1 (`mask-*`, `clip-path`): <https://www.w3.org/TR/css-masking-1/>
- MDN: `backdrop-filter`: <https://developer.mozilla.org/docs/Web/CSS/backdrop-filter>
- Web platform features explorer: `backdrop-filter` (newly available since 2024-09-16): <https://web-platform-dx.github.io/web-features-explorer/features/backdrop-filter>
- MDN: `mask` / `mask-image` / `mask-composite` / multiple masks: <https://developer.mozilla.org/en/CSS/mask> · <https://developer.mozilla.org/docs/Web/CSS/mask-image> · <https://developer.mozilla.org/docs/Web/CSS/mask-composite> · <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_masking/Multiple_masks>
- Chrome (blink-dev): intent to unprefix CSS masking (shipping in Chrome 120): <https://groups.google.com/a/chromium.org/g/blink-dev/c/ihw9gYY2ko0>
- MDN: `isolation` (Baseline widely available since Jan 2020): <https://developer.mozilla.org/en-US/docs/web/css/isolation>
- MDN: `mix-blend-mode`: <https://developer.mozilla.org/en-US/docs/Web/CSS/mix-blend-mode>
- Web platform features explorer: newly available features (`shape()` for `clip-path`): <https://web-platform-dx.github.io/web-features-explorer/newly-available>
- MDN: The stacking context (properties that create one): <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Understanding_z-index/Stacking_context>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 19 — Positioning Schemes.*
