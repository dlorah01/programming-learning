---
layout: default
title: "Lesson 42 — Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding"
---
# Lesson 42 — Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding

> Module 15 — Advanced sizing · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 41](41_sizing_algorithms.md) · Next: Lesson 43 — Logical Properties, Writing Modes, i18n, Multi-column *(say `next`)*

**Prerequisites:** [Lesson 11](11_box_model.md) (percentage padding, the old ratio hack), [Lesson 13](13_overflow_replaced_containing_blocks.md) (replaced elements, `object-fit`, `scrollbar-gutter`), [Lesson 19](19_positioning.md) (sticky and fixed boxes), [Lesson 30](30_fluid_layout_and_images.md) (fluid images), [Lesson 41](41_sizing_algorithms.md) (definite sizes, contributions).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getBoundingClientRect()`, `getComputedStyle()`, `scrollIntoView()`, real scrolling and `CSS.supports()`. Two kinds of measurement appear and I keep them apart. The playground in section 7 is one page with a **self-checking console script**: it passes 23/23 and covers what a script can observe about itself: how `aspect-ratio` derives a size, when it is ignored or overridden, how it feeds intrinsic sizes, image attributes, `object-fit` boxes, `scroll-padding` and `scroll-margin` through `scrollIntoView()` and fragment navigation, `mandatory` vs `proximity` vs none, the three alignments, an oversized snap area, snap events, `scroll-initial-target`, classic scrollbar widths and a stylesheet audit. Forty-four deliberate edits to it (changed values, removed declarations, swapped keywords, changed selectors and removed audit conditions) each make at least one check fail. Three were not real catches at first and I replaced or fixed them: an explicit `width` on a `flex: 1` item is ignored by flex, so that edit changed nothing (I changed the container width instead); one edit replaced a computed-style read with a literal, which tests nothing (I added `object-position: left` to the image instead); and the audit accepted *any* `scroll-padding` declaration, including `scroll-padding-inline` on a rail, as proof that a sticky header was handled, so removing the real `html { scroll-padding-top }` rule did not fail the page's own check. I tightened the audit's pattern and that edit now fails check 23. Three problems while measuring: Playwright's headless Chrome hides scrollbars by default, which made `scrollbar-gutter: stable` reserve space while real overflow reserved none, so I launch with that flag removed and the page measures the classic scrollbar width it actually has (with overlay scrollbars checks 19–20 pass vacuously, and I say so there); my first alignment test used 100px items in a 300px scrollport, where start, center and end all land on the same offsets, so I used 120px items; and the `End` key scrolls vertically, so I dropped it from the keyboard probe. A few facts came from separate probes **outside the page**, labelled "(outside the page)"; they are not self-checked. Only Chrome was measured; other browsers come from the sources cited.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L11)* What does `padding-top: 56.25%` refer to, and why was it a ratio hack?
2. *(L13)* Name the five `object-fit` keywords. Which elements does it apply to?
3. *(L13)* What does `scrollbar-gutter: stable` do, and when does it have no effect?
4. *(L19)* What does `position: sticky; top: 0` need in order to stick, and where does it stop?
5. *(L30)* Why does `img { max-width: 100%; height: auto }` keep an image fluid without distorting it?
6. *(L41)* Why does a `height: 50%` child do nothing in an auto-height parent?

(Answers: 1. the **width** of the containing block, so a box with `height: 0` and that padding has a height proportional to its width · 2. `fill` (default), `contain`, `cover`, `none`, `scale-down`; replaced elements such as `img`, `video`, `canvas` · 3. it reserves the scrollbar's space even when the box does not overflow, preventing a layout shift; it has no effect with overlay scrollbars · 4. an inset such as `top`, and a scrolling ancestor to stick within; it stops at the end of its containing block · 5. the width is capped at the container while `height: auto` keeps the image's own ratio · 6. the parent's height is not definite, so the percentage behaves as `auto`.)

---

## 1. Learning objectives

After this lesson you can:

1. Predict the box that `aspect-ratio` produces: which dimension it fills in, when it is ignored, and when content makes the box grow.
2. Explain how `aspect-ratio` interacts with `min-height: auto`, `overflow`, stretching in flex and grid, and intrinsic sizes.
3. Choose between `aspect-ratio: 16 / 9` and `aspect-ratio: auto 16 / 9`, and write image markup that reserves space before load.
4. Say what `object-fit` and `object-position` change (painting) and what they do not (the box), and compute what stays visible.
5. Configure scroll snapping: `scroll-snap-type` strictness, `scroll-snap-align`, and what `mandatory` and `proximity` do.
6. Use `scroll-padding` and `scroll-margin` to keep content out from under sticky headers, for snapping, `scrollIntoView()` and `#fragment` links.
7. Describe the snap events and `scroll-initial-target`, and their support.
8. Audit CSS with `mediaScrollReport()`.

---

## 2. Context and motivation

Two everyday problems share this lesson. First, **media boxes**: a card image, a video embed or an avatar must have a predictable shape before its bytes arrive (to avoid layout shift) and must fill that shape without distortion. Second, **scroll positions**: carousels that stop on a card, anchors that must not hide under a sticky header, "scroll to this item" buttons.

Both are about the box and the scroller telling the browser a *preferred* geometry and letting the browser reconcile it with content and constraints. Neither is a hard rule: a ratio gives way to two explicit sizes, and a `mandatory` snap yields to a snap area that is bigger than the viewport.

For Angular, React and Next.js, these are properties of a presentational component (`<Thumb>`, `<Carousel>`) that should hold in any parent: the thumb states a ratio and a fit, the carousel states its snap alignment, and the page, not the component, states the header offset with `scroll-padding`.

---

## 3. Conceptual explanation (mental model)

**Mental model: `aspect-ratio` is a missing-dimension provider, not a constraint; `object-fit` is a picture frame inside a fixed window; snapping is a magnet whose target positions are shrunk by `scroll-padding` and widened by `scroll-margin`.**

1. **A ratio fills in a dimension that is `auto`.** With a definite width it supplies the height; with a definite height it supplies the width. With two definite dimensions it has nothing to do.
2. **A ratio is a preference that content can break.** A box with `min-height: auto` and non-scrolling content grows past its ratio. Removing the automatic minimum (`min-height: 0`, or a non-visible `overflow`) restores it.
3. **Image attributes are a ratio.** `width` and `height` attributes become `aspect-ratio: auto W / H`, so the space is reserved before the image loads; the height attribute still sets a height unless CSS says `height: auto`.
4. **`object-fit` never changes layout.** The `img` box is whatever its CSS says; the fit decides how the picture is drawn inside it, and `object-position` decides which part stays.
5. **Snap positions are computed, not stored.** Each snap area (an element's border box plus `scroll-margin`) is aligned to the **snapport** (the scrollport reduced by `scroll-padding`). Change either and the resting offsets change.
6. **Strictness is a policy for the end of a scroll.** `mandatory` always ends on a snap position; `proximity` ends on one only if the scroll lands near it, where "near" is up to the browser.
7. **`scroll-padding` and `scroll-margin` are not only for snapping.** They also move where `scrollIntoView()` and `#fragment` navigation put the target.

---

## 4. Technical explanation

### 4.1 `aspect-ratio`: what it fills in (checks 1, 2)

| Declarations | Result (measured) |
|---|---|
| `width: 320px; aspect-ratio: 16 / 9` | 320 × **180** |
| `height: 100px; aspect-ratio: 2` (width `auto`) | **200** × 100 |
| `width: 320px; height: 100px; aspect-ratio: 16 / 9` | 320 × 100 (ratio ignored) |

A single number is `<number> / 1`, so `2` and `2 / 1` are the same. The property applies to all elements except inline boxes and some internal table and ruby boxes (MDN).

### 4.2 The automatic minimum: when content breaks the ratio (check 3)

A `100px` wide box with `aspect-ratio: 1` and a `150px` tall child:

| Extra declaration | Height |
|---|---|
| none | **150** (the box grew) |
| `min-height: 0` | 100 |
| `overflow: hidden` | 100 |

For a box with a ratio, the automatic minimum height is based on its content, so content can push it taller than the ratio asks. The two fixes are the same ones you know from flex items in [L23](23_flexbox_sizing.md): remove the automatic minimum, or make the box a scroll container or clipping box (`overflow` other than `visible`). Which to use depends on whether you want clipping.

### 4.3 Images: attributes, `auto`, and fallbacks (checks 4, 5)

```html
<img src="a.jpg" width="300" height="100" alt="" style="width:150px">
```

| Case (measured) | Size |
|---|---|
| `width="300" height="100"`, CSS `width: 150px; height: auto` | 150 × **50**; computed `aspect-ratio` is `auto 300 / 100` |
| same, CSS `width: 150px` only | 150 × **100** (the height attribute still applies) |
| a 2:1 image at `width: 160px`, `aspect-ratio: 16 / 9` | height **90** (the set ratio overrides the natural one) |
| same, `aspect-ratio: auto 16 / 9` | height **80** (the natural ratio wins once the image has data) |
| an image with no data, `aspect-ratio: auto 16 / 9`, `width: 160px` | height **90** (the fallback ratio) |

So `auto <ratio>` means: use the image's own ratio when it has one, and this ratio until then. The standard recipe for a fluid image is the attributes plus `img { max-width: 100%; height: auto }`.

### 4.4 A ratio box contributes to intrinsic sizes (check 6)

A child `height: 100px; aspect-ratio: 2` gives a parent a **200px** max-content width, a 200px min-content width and a 200px shrink-to-fit float width. The width is derived from the height, then reported upward as a contribution, as in [L41](41_sizing_algorithms.md). This is also why a ratio box with a definite height does not need a width: the parent will ask for one.

### 4.5 Stretching: a stretched size becomes a ratio input (check 7, measured only)

| Setup | Result (measured) |
|---|---|
| flex row, 400 × 300, one item with `aspect-ratio: 1`, no sizes | **300 × 300** (the stretched height produced the width) |
| grid 200 wide, 300 tall, one item with `aspect-ratio: 1` | **300 × 300**: the item is wider than the 200px grid |
| flex row 300 wide, item with `aspect-ratio: 1; flex: 1` | 300 × 300 |

The grid result surprised me and I did not establish why. I measured it; I do not have a source for the mechanism, so treat it as "ratio boxes in a grid with a definite height can grow wider than the grid" and give such items a definite inline size or test them. Applying check 2 as a guide: two definite sizes make the ratio inert.

### 4.6 `object-fit` and `object-position`: a frame inside the box (checks 8, 9)

The box is **200 × 200** for every keyword (check 8). What changes is the painted picture. Outside the page I counted pixels in a screenshot of a 300 × 100 SVG (left half red, right half blue) in a 200 × 200 box:

| `object-fit` | `object-position` | red | blue | white (empty) |
|---|---|---|---|---|
| `fill` | any | 20,000 | 20,000 | 0 (stretched, distorted) |
| `contain` / `scale-down` | `50% 50%` | 6,600 | 6,600 | 26,800 (letterboxed, 200 × 66) |
| `cover` | `50% 50%` | 20,000 | 20,000 | 0 (the middle 200px of a 600 × 200 picture) |
| `cover` | `left top` | **40,000** | 0 | 0 (only the red half survives) |
| `none` | `50% 50%` | 10,000 | 10,000 | 20,000 (natural 300 × 100, centred, cropped to 200 wide) |
| `none` | `left top` | 15,000 | 5,000 | 20,000 |

(`contain` with `left top` gave 6,700 / 6,700 / 26,600: one pixel row of rounding.) `scale-down` equals `contain` here because the picture is larger than the box; it would equal `none` for a smaller picture. The default `object-position` computes to `50% 50%` (check 9). `object-fit` applies to replaced elements; I did not test other elements, see [L13](13_overflow_replaced_containing_blocks.md).

### 4.7 `scroll-padding` and `scroll-margin` without any snapping (checks 10, 11)

`scrollIntoView({ block: 'start' })` on a target inside a 300px scroller:

| Declarations | Target's distance from the scroller's top |
|---|---|
| none | 0 |
| `scroll-padding-top: 40px` on the scroller | **40** |
| `scroll-margin-top: 10px` on the target | **10** |
| both | **50** (they add) |
| `scroll-padding-top: 10%` | **30** (10% of the 300px scrollport) |

`scroll-padding` goes on the **scroller** and shrinks the area used for positioning; `scroll-margin` goes on the **target** and grows its snap area. Neither needs `scroll-snap-type`. For `#fragment` links under a 60px sticky header (an iframe, check 11): no declaration lands the section at **0** (hidden under the header), `html { scroll-padding-top: 60px }` lands it at **60**, and `section { scroll-margin-top: 60px }` also at **60**. The page-level form is better when the header is a page concern, the target-level form when only some targets need it.

### 4.8 Snap strictness (checks 12, 13)

A 300px scroller with five 300px items (`scroll-snap-align: start`), jumped to 430, 100, 150 and 550:

| `scroll-snap-type` | Resting offsets |
|---|---|
| `x mandatory` | **300, 0, 0, 600** (always a snap position) |
| `x proximity` | 430, 0, 150, 600 |
| `none` | 430, 100, 150, 550 (untouched) |

With `proximity`, 430 (130 from a snap position) was left alone, 550 (50 away) snapped, and 100 snapped while 150 did not, so Chrome's threshold sits somewhere between 100 and 150 here. The specification leaves that to the browser (see 4.12), so do not hard-code it. A bare `x` computes the same offsets as `x proximity` in my probe (outside the page). `mandatory x` (keyword first) is invalid: `CSS.supports('scroll-snap-type', 'mandatory x')` is false (outside the page).

### 4.9 Alignment, padding and margin move the targets (checks 14, 15)

120px items in a 300px scroller, jumped to 100, 250 and 400:

| `scroll-snap-align` | Resting offsets |
|---|---|
| `start` | 120, 240, 360 |
| `center` | 150, 270, 390 |
| `end` | 60, 300, 420 |

With `scroll-padding-left: 50px` and 200px items, `start` snaps at `200k − 50`: jumped to 150 it rests at **150**, and an item with `scroll-margin-left: 20px` rests at **330** (400 − 50 − 20); the last target is clamped to the maximum scroll offset (700). The rule: snap offset = the area's edge (after margin) minus the padding, clamped to the scrollable range.

### 4.10 A snap area bigger than the snapport (check 16)

With 700px snap areas in a 300px scroller (`y mandatory`), jumped to 100, 300, 500, 650 and 900, the scroller rested at **100, 300, 400, 700, 900**. Offsets that still keep the port inside one area are left alone (100, 300), 500 moved to 400 (the last position where the first area still covers the port), and 650 jumped to the next area's start (700). So `mandatory` does not trap you in a tall section; it only snaps outside the covering range.

### 4.11 Snap events and `scroll-initial-target` (checks 17, 18)

Events (`scrollsnapchanging`, `scrollsnapchange`, both `SnapEvent` with `snapTargetInline` and `snapTargetBlock`) fire on the scroll container. For a programmatic scroll to 430, the order I measured was `scrollsnapchanging` (target `i1`), then `scrollsnapchange` (`i1`), then `scrollend`. Chrome's guide describes `scrollsnapchanging` as firing early and repeatedly during a gesture, and `scrollsnapchange` only when the snap target actually changes. I did not test a touch or wheel gesture. In an earlier probe, a listener attached right after the container was created also received one `scrollsnapchange` for item 0, the initial snap target; that was not a check.

`scroll-initial-target: nearest` on item 3 of five 300px items started the scroller at **900** with no script and no hash.

### 4.12 Scrollbars: what they take from the snapport (checks 19, 20)

The classic scrollbar in this Chrome is 15px. In a 200px-wide box:

| Declarations | `clientWidth` |
|---|---|
| overflow-y: auto, content fits | 200 |
| content overflows | **185** |
| `scrollbar-gutter: stable`, content fits | **185** |
| `scrollbar-gutter: stable both-edges` | **170** |
| `scrollbar-width: thin`, overflows | 190 |
| `scrollbar-width: none`, overflows | 200 |

The scrollbar also reduces the snapport. A 300px-tall `y mandatory` scroller with `end` alignment and 100px items, jumped to 120, rested at **115** with a 15px horizontal scrollbar (positions are `100k − 185`) and at **100** with `scrollbar-width: none`. With overlay scrollbars (most macOS and mobile setups) the widths are 0 and these checks pass vacuously; the page prints the measured width so you can tell.

### 4.13 Not reproduced: `scroll-snap-stop` and long gestures (outside the page)

`scroll-snap-stop: always` asks a gesture not to skip snap positions. In my synthetic tests, `ArrowRight` moved exactly one 100px item per press (100, then 200) with both `normal` and `always`, and a synthetic wheel of 800px landed at 800 with **both** values. So I could not show the difference between them, and I make no claim about `always` beyond what the sources say. Real touch flings and trackpads were not tested.

### 4.14 Support status (reported, retrieved 2026-11-25)

| Feature | Status |
|---|---|
| `aspect-ratio` | MDN: Baseline Widely available, across browsers since September 2021. Explorer: Widely available since 2024-03-20; Chrome 88, Edge 88, Firefox 89, Safari 15 |
| `object-fit`, `object-position` | covered in L13 (older sources) |
| `scroll-padding`, `scroll-margin` | MDN: Baseline Widely available; MDN lists scroll margin as available across browsers since July 2021 |
| `scroll-snap-type`, `scroll-snap-align`, `scroll-snap-stop` | Level 1 specification; support not re-researched here (measured working in Chrome 153) |
| `scrollbar-gutter`, `scrollbar-width` | Baseline Newly available since 2024-12-11 (web.dev, MDN, explorer) |
| `scrollbar-color` | explorer: Baseline Newly available since 2025-12-12 (Safari 26.2 completed the set) |
| `scrollsnapchange`, `scrollsnapchanging` | Chrome and Edge 129; Chrome's blog lists Firefox and Safari as not supported; MDN: Limited availability, experimental |
| `scroll-initial-target` | explorer: Limited availability; Chrome and Edge 133, Firefox and Safari not supported |
| `scroll-target-group` | Chrome and Edge 140, limited availability; not measured here |

### 4.15 Source classification

| Claim | Class | Basis |
|---|---|---|
| What `aspect-ratio` fills in, ignored with two definite sizes | Standard | measured in the page |
| Automatic minimum lets content grow a ratio box | Standard | measured in the page |
| Image attributes map to `auto W / H`; height attribute remains | Standard (HTML + CSS) | measured in the page |
| `auto <ratio>` natural-vs-fallback behaviour | Standard | measured with one SVG |
| Ratio box contributes to intrinsic sizes | Standard | measured in the page |
| Stretched flex and grid items with a ratio | Standard (flex) / **not understood** (grid width 300) | measured only |
| `object-fit` and `object-position` pixel results | Standard | outside the page (screenshot pixel counts) |
| `scroll-padding` and `scroll-margin` with `scrollIntoView()` and fragments | Standard | measured in the page |
| Snap strictness, alignment, padding, margin, oversized areas | Standard | measured in the page |
| `proximity` threshold | **Implementation-defined** | measured values only, no sources |
| Snap event order | Standard (Level 2 draft), **experimental** | measured for one programmatic scroll |
| `scroll-initial-target` | Standard (draft), **limited availability** | measured in Chrome only |
| Scrollbar widths and gutter | Standard + implementation (pixel widths) | measured in Chrome with classic scrollbars |
| `scroll-snap-stop` effect | **Not reproduced** | synthetic input could not show a difference |
| Support dates | Reported | MDN, explorer, web.dev, Chrome blog, caniuse |
| Where to put `scroll-padding`, snap-type choice | **Engineering judgment** | |
| Safari and Firefox behaviour | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. A card thumbnail that reserves its space and never distorts */
.thumb { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; object-position: center 30%; }

/* 2. Prefer the image's own ratio once loaded, a fallback before */
.hero { width: 100%; aspect-ratio: auto 16 / 9; }

/* 3. A square avatar and a circle */
.avatar { width: 3rem; aspect-ratio: 1; border-radius: 50%; object-fit: cover; }

/* 4. A ratio box that must not be pushed taller by its content */
.embed { aspect-ratio: 16 / 9; min-height: 0; }   /* or overflow: hidden */

/* 5. A carousel that stops on cards, with room for the left gutter */
.rail { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 1rem; gap: 1rem; }
.rail > * { flex: 0 0 80%; scroll-snap-align: start; }

/* 6. A softer snap for long reading content */
.doc { overflow-y: auto; scroll-snap-type: y proximity; }
.doc > section { scroll-snap-align: start; }

/* 7. Anchors and scrollIntoView() clear a sticky header */
html { scroll-padding-top: 4rem; }
.site-header { position: sticky; top: 0; height: 4rem; }
h2[id] { scroll-margin-top: .5rem; }   /* a little extra for headings */

/* 8. Start somewhere in the middle (Chromium; no script) */
.day.today { scroll-initial-target: nearest; }

/* 9. Smooth scrolling only for people who allow motion */
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
```

```html
<!-- Reserve space before the image arrives -->
<img src="photo.jpg" width="1200" height="675" alt="…" class="thumb">
```

In example 5, the `scroll-padding-inline` pushes snap positions inward so the first card sits `1rem` from the edge. In example 7, the header height and the padding must agree; put the value in a custom property ([L34](34_custom_properties.md)) so they cannot drift.

---

## 6. Step-by-step behavior: `<div style="width:320px; aspect-ratio:16/9"><div style="height:300px"></div></div>`

1. **The box has a definite width** (320) and `height: auto`, so the ratio is used to compute a height: 320 × 9 / 16 = **180**.
2. **Layout then asks the content.** The child is 300px tall. The box's `min-height` is `auto`, and for a ratio box that means the content size, so the minimum is **300**.
3. **The larger wins.** The box is 300px tall, not 180. Its ratio is now 320:300; the ratio never overrides a minimum.
4. **Change one thing.** Add `min-height: 0` or `overflow: hidden`: the automatic minimum disappears (the box becomes a scroll container or clipping box), the height is 180 and the child overflows or is clipped.
5. **Then add `height: 200px`.** Two definite dimensions: the ratio is ignored (320 × 200), as in check 2.

---

## 7. Visual demonstration: the playground and the audit

Save as `media-scroll-playground.html` and open it. It prints PASS/FAIL per check and `23 / 23` at the end (about ten seconds, because snapping scenes wait for scrolls to settle). The card rules at the top are the page's own CSS: a `.thumb` with a ratio and `object-fit`, a snap rail with `scroll-padding-inline`, a sticky header and `html { scroll-padding-top }`, which `mediaScrollReport()` audits in check 23. Use a browser with classic scrollbars to exercise checks 19–20.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L42 aspect ratio and scroll snap playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  .thumb { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; object-position: center 30%; }
  .rail { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 16px; }
  .rail > * { flex: 0 0 80%; scroll-snap-align: start; }
  .site-header { position: sticky; top: 0; }
  html { scroll-padding-top: 4rem; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const near = (a, b, t = 0.6) => Math.abs(a - b) <= t;
  const rect = (e) => e.getBoundingClientRect();
  const W = (e) => Math.round(rect(e).width * 100) / 100, H = (e) => Math.round(rect(e).height * 100) / 100;
  const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms));
  // One scenario = one shadow root at the viewport origin, removed afterwards. fn may be async.
  const scene = async (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;font:20px Georgia'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => 0)));
    const out = await fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  // Jump to 0, then to pos, wait for the snap to settle, return the resting offset.
  const rest = async (el, pos, axis = 'left') => {
    const k = axis === 'left' ? 'scrollLeft' : 'scrollTop';
    el.scrollTo({ [axis]: 0, behavior: 'instant' }); el.scrollTo({ [axis]: pos, behavior: 'instant' }); await settle(); return el[k];
  };
  const frame = (html, h = 300) => new Promise((res) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:400px;height:${h}px;border:0`;
    f.srcdoc = html; f.onload = () => res(f); lab.append(f); });
  const enc = (s) => `data:image/svg+xml,${encodeURIComponent(s)}`;
  const IMG2 = enc("<svg xmlns='http://www.w3.org/2000/svg' width='200' height='100'><rect width='200' height='100' fill='teal'/></svg>");
  const cells = (n, w, extra = '') => Array.from({ length: n }, (_, i) => `<div id=i${i} style="flex:0 0 ${w}px;${extra}">${i}</div>`).join('');

  // The audit works on strings so it can be pointed at any stylesheet and markup.
  const mediaScrollReport = (css, html = '') => {
    const imgs = html.match(/<img\b[^>]*>/gi) || [];
    return {
      paddingRatioHack: /padding-(top|bottom)\s*:\s*\d+(\.\d+)?%/.test(css) && /position\s*:\s*absolute/.test(css),
      imgsWithoutDimensions: imgs.filter((t) => !(/\bwidth\s*=/.test(t) && /\bheight\s*=/.test(t))).length,
      snapTypeWithoutAlign: /scroll-snap-type\s*:\s*(?!none)/.test(css) && !/scroll-snap-align/.test(css),
      mandatory: [...css.matchAll(/scroll-snap-type\s*:\s*([^;}]*mandatory[^;}]*)/g)].map((m) => m[1].trim()),
      stickyWithoutScrollPadding: /position\s*:\s*(sticky|fixed)/.test(css) && !/scroll-(padding|margin)(-top|-block(-start)?)?\s*:/.test(css),
      smoothWithoutReducedMotion: /scroll-behavior\s*:\s*smooth/.test(css) && !/prefers-reduced-motion/.test(css),
    };
  };
  window.mediaScrollReport = mediaScrollReport;

  (async () => {
    // 1. aspect-ratio supplies the missing dimension
    const c1 = await scene('', '<div id=a style="width:320px;aspect-ratio:16/9"></div><div id=b style="height:100px;aspect-ratio:2"></div>', (r, $) => [W($('a')), H($('a')), W($('b')), H($('b'))]);
    check('1 aspect-ratio derives height from width (320 wide at 16/9 is 180 tall) and width from height (100 tall at 2 is 200 wide)', eq(c1, [320, 180, 200, 100]), c1);

    // 2. Two definite sizes win; the ratio is ignored
    const c2 = await scene('', '<div id=a style="width:320px;height:100px;aspect-ratio:16/9"></div>', (r, $) => [W($('a')), H($('a'))]);
    check('2 with both width and height definite the ratio is ignored', eq(c2, [320, 100]), c2);

    // 3. min-height:auto lets content push a ratio box taller; overflow or min-height:0 restores the ratio
    const c3 = await scene('.k{height:150px}', '<div id=a style="width:100px;aspect-ratio:1"><div class=k></div></div><div id=b style="width:100px;aspect-ratio:1;min-height:0"><div class=k></div></div><div id=c style="width:100px;aspect-ratio:1;overflow:hidden"><div class=k></div></div>', (r, $) => [H($('a')), H($('b')), H($('c'))]);
    check('3 content taller than the ratio box makes it grow (150), while min-height:0 or overflow:hidden keep the ratio (100)', eq(c3, [150, 100, 100]), c3);

    // 4. Images: attributes map to an aspect-ratio, but the height attribute still applies unless height:auto
    const c4 = await scene('', '<img id=a width=300 height=100 alt="" style="width:150px;height:auto"><img id=b width=300 height=100 alt="" style="width:150px">', (r, $) => [W($('a')), H($('a')), W($('b')), H($('b')), getComputedStyle($('a')).aspectRatio]);
    check('4 width/height attributes become aspect-ratio "auto 300 / 100"; width:150px with height:auto gives 150×50, without height:auto the attribute keeps 100', eq(c4, [150, 50, 150, 100, 'auto 300 / 100']), c4);

    // 5. A set ratio overrides a loaded image's natural ratio; "auto <ratio>" prefers the natural one
    const c5 = await scene('img{width:160px}', `<img id=a src="${IMG2}" style="aspect-ratio:16/9"><img id=b src="${IMG2}" style="aspect-ratio:auto 16/9"><img id=d alt="" style="aspect-ratio:auto 16/9">`, (r, $) => [H($('a')), H($('b')), H($('d'))]);
    check('5 a 2:1 image at 160px wide: aspect-ratio:16/9 gives 90, auto 16/9 gives 80 (natural), and an image with no data falls back to 16/9 (90)', eq(c5, [90, 80, 90]), c5);

    // 6. A ratio box contributes to intrinsic sizes
    const c6 = await scene('', '<div id=a style="width:max-content"><div id=k style="height:100px;aspect-ratio:2"></div></div><div id=b style="width:min-content"><div style="height:100px;aspect-ratio:2"></div></div><div id=f style="float:left"><div style="height:100px;aspect-ratio:2"></div></div>', (r, $) => [W($('a')), W($('b')), W($('f'))]);
    check('6 a child with height:100px and ratio 2 gives its parent a 200px max-content, min-content and shrink-to-fit width', eq(c6, [200, 200, 200]), c6);

    // 7. Stretched items turn the stretched size into a ratio input (measured; reason not established)
    const c7 = await scene('', '<div style="display:flex;width:400px;height:300px"><div id=a style="aspect-ratio:1"></div></div><div style="display:grid;width:200px;height:300px"><div id=b style="aspect-ratio:1"></div></div><div style="display:flex;width:300px"><div id=c style="aspect-ratio:1;flex:1"></div></div>', (r, $) => [W($('a')), H($('a')), W($('b')), H($('b')), W($('c')), H($('c'))]);
    check('7 a stretched flex item gets width 300 from its 300 height, a stretched grid item in a 200-wide grid is 300×300 (it overflows), and flex:1 in 300px gives 300×300', eq(c7, [300, 300, 300, 300, 300, 300]), c7);

    // 8. object-fit changes painting, not the box
    const c8 = await scene('img{display:block;width:200px;height:200px}', ['fill', 'contain', 'cover', 'none', 'scale-down'].map((m, i) => `<img id=m${i} src="${IMG2}" style="object-fit:${m}">`).join(''), (r, $) => [0, 1, 2, 3, 4].map((i) => [W($('m' + i)), H($('m' + i))]));
    check('8 every object-fit keyword leaves the img box at 200×200; the keyword changes what is painted inside it', c8.every((x) => eq(x, [200, 200])), c8);
    const op = await scene('', `<img id=a src="${IMG2}">`, (r, $) => getComputedStyle($('a')).objectPosition);
    check('9 the default object-position computes to "50% 50%"', op === '50% 50%', op);

    // 10. scroll-padding and scroll-margin move where scrollIntoView lands, with no snap involved
    const land = (s, t) => scene('', `<div id=s style="height:300px;overflow-y:auto;${s}"><div style="height:400px"></div><div id=t style="height:50px;${t}">t</div><div style="height:800px"></div></div>`, (r, $) => { $('t').scrollIntoView({ block: 'start', behavior: 'instant' }); return Math.round(rect($('t')).top - rect($('s')).top); });
    const l = [await land('', ''), await land('scroll-padding-top:40px', ''), await land('', 'scroll-margin-top:10px'), await land('scroll-padding-top:40px', 'scroll-margin-top:10px'), await land('scroll-padding-top:10%', '')];
    check('10 scrollIntoView lands 0 from the top by default, 40 with scroll-padding-top:40px, 10 with scroll-margin-top:10px, 50 with both (additive) and 30 with 10% of a 300px scrollport', eq(l, [0, 40, 10, 50, 30]), l);

    // 11. Fragment navigation honours scroll-padding on the scroller and scroll-margin on the target
    const nav = async (extra) => {
      const f = await frame(`<!doctype html><style>*{margin:0}${extra}header{position:sticky;top:0;height:60px;background:#ccc}</style><header>H</header><div style="height:1500px"></div><section id=sec style="height:300px">S</section><div style="height:1500px"></div>`);
      f.contentWindow.location.hash = 'sec'; await settle(); const t = Math.round(f.contentDocument.getElementById('sec').getBoundingClientRect().top); f.remove(); return t;
    };
    const n = [await nav(''), await nav('html{scroll-padding-top:60px}'), await nav('section{scroll-margin-top:60px}')];
    check('11 jumping to #sec under a 60px sticky header lands at 0 with nothing, 60 with html{scroll-padding-top:60px}, 60 with section{scroll-margin-top:60px}', eq(n, [0, 60, 60]), n);

    // 12. mandatory vs proximity vs none
    const rail = (type) => scene('', `<div id=s style="display:flex;width:300px;height:100px;overflow-x:auto;scroll-snap-type:${type}">${cells(5, 300, 'scroll-snap-align:start')}</div>`, async (r, $) => { const o = []; for (const p of [430, 100, 150, 550]) o.push(await rest($('s'), p)); return o; });
    const m = await rail('x mandatory'), pr = await rail('x proximity'), no = await rail('none');
    check('12 mandatory always lands on a snap position [300,0,0,600]; none leaves every offset alone [430,100,150,550]', eq(m, [300, 0, 0, 600]) && eq(no, [430, 100, 150, 550]), [m, no]);
    check('13 proximity leaves 430 alone (far from any snap position) and snaps 550 to 600 (50px away); the threshold in between is the browser’s call', pr[0] === 430 && pr[3] === 600, pr);

    // 14. Alignment keywords pick different positions
    const al = {};
    for (const a of ['start', 'center', 'end']) al[a] = await scene('', `<div id=s style="display:flex;width:300px;height:100px;overflow-x:auto;scroll-snap-type:x mandatory">${cells(8, 120, 'scroll-snap-align:' + a)}</div>`, async (r, $) => { const o = []; for (const p of [100, 250, 400]) o.push(await rest($('s'), p)); return o; });
    check('14 with 120px items in a 300px scrollport, start snaps to multiples of 120, center to 150+120k and end to 120k−60', eq(al.start, [120, 240, 360]) && eq(al.center, [150, 270, 390]) && eq(al.end, [60, 300, 420]), al);

    // 15. scroll-padding shrinks the snapport and scroll-margin grows one snap area
    const sp = await scene('', `<div id=s style="display:flex;width:300px;height:100px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-left:50px">${cells(5, 200, 'scroll-snap-align:start').replace('id=i2 style="', 'id=i2 style="scroll-margin-left:20px;')}</div>`, async (r, $) => { const o = []; for (const p of [150, 420, 700]) o.push(await rest($('s'), p)); return o; });
    check('15 with scroll-padding-left:50px items snap at 200k−50; item 2 with scroll-margin-left:20px snaps at 330; the last is clamped to the maximum scroll (700)', eq(sp, [150, 330, 700]), sp);

    // 16. A snap area larger than the snapport allows free scrolling inside it
    const big = await scene('', `<div id=s style="width:200px;height:300px;overflow-y:auto;scroll-snap-type:y mandatory">${[0, 1, 2].map((i) => `<div style="height:700px;scroll-snap-align:start">${i}</div>`).join('')}</div>`, async (r, $) => { const o = []; for (const p of [100, 300, 500, 650, 900]) o.push(await rest($('s'), p, 'top')); return o; });
    check('17 in a 300px scrollport with 700px snap areas, offsets inside an area that still covers the port are kept, others move: [100,300,400,700,900]', eq(big, [100, 300, 400, 700, 900]), big);

    // 17. Events
    const ev = await scene('', `<div id=s style="display:flex;width:300px;height:100px;overflow-x:auto;scroll-snap-type:x mandatory">${cells(5, 300, 'scroll-snap-align:start')}</div>`, async (r, $) => {
      const s = $('s'), log = []; await settle();
      s.addEventListener('scrollsnapchanging', (e) => log.push('changing:' + e.snapTargetInline?.id));
      s.addEventListener('scrollsnapchange', (e) => log.push('change:' + e.snapTargetInline?.id));
      s.addEventListener('scrollend', () => log.push('end'));
      s.scrollTo({ left: 430, behavior: 'instant' }); await settle(500); return log; });
    check('18 a programmatic scroll to 430 fires scrollsnapchanging (i1), then scrollsnapchange (i1), then scrollend', !('SnapEvent' in window) || eq(ev, ['changing:i1', 'change:i1', 'end']), ev);

    // 18. scroll-initial-target
    const sup = CSS.supports('scroll-initial-target', 'nearest');
    const it = await scene('', `<div id=s style="display:flex;width:300px;height:100px;overflow-x:auto">${cells(5, 300, '').replace('id=i3 style="', 'id=i3 style="scroll-initial-target:nearest;')}</div>`, async (r, $) => { await settle(100); return $('s').scrollLeft; });
    check('19 scroll-initial-target:nearest on item 3 starts the scroller at 900 (where supported)', sup ? it === 900 : it === 0, [sup, it]);

    // 19. Scrollbar facts, relative to the measured classic scrollbar width
    const sb = await scene('', '<div id=p style="width:200px;height:100px;overflow-y:scroll"><div style="height:300px"></div></div>', (r, $) => $('p').offsetWidth - $('p').clientWidth);
    const gut = async (css, long) => scene('', `<div id=a style="width:200px;height:100px;overflow-y:auto;${css}"><div style="height:${long ? 300 : 20}px"></div></div>`, (r, $) => $('a').clientWidth);
    const g = { none: await gut('', false), long: await gut('', true), stable: await gut('scrollbar-gutter:stable', false), both: await gut('scrollbar-gutter:stable both-edges', false), thin: await gut('scrollbar-width:thin', true), hidden: await gut('scrollbar-width:none', true) };
    check('20 with classic scrollbars: no overflow leaves 200 of clientWidth, overflow loses one scrollbar width, gutter stable reserves it without overflow, both-edges reserves two, thin loses less, none loses nothing', sb === 0 ? true : (g.none === 200 && g.long === 200 - sb && g.stable === 200 - sb && g.both === 200 - 2 * sb && g.thin > g.long && g.thin < 200 && g.hidden === 200), { sb, ...g });

    // 20. The snapport excludes a scrollbar
    const snapSb = async (css) => scene('', `<div id=s style="width:300px;height:300px;overflow-y:auto;overflow-x:scroll;scroll-snap-type:y mandatory;${css}">${Array.from({ length: 10 }, (_, i) => `<div style="height:100px;scroll-snap-align:end">${i}</div>`).join('')}<div style="width:900px;height:1px"></div></div>`, async (r, $) => rest($('s'), 120, 'top'));
    const sn = [await snapSb(''), await snapSb('scrollbar-width:none')];
    check('21 an end-aligned snap in a 300px-tall scroller lands at 400−(scrollport height): 115 beside a 15px horizontal scrollbar, 100 without one', sb === 0 ? true : (sn[0] === 400 - (300 - sb) && sn[1] === 100), [sb, ...sn]);

    // 21. Audit helper
    const flawed = 'figure{position:relative;padding-top:56.25%}img{position:absolute}.rail{scroll-snap-type:x mandatory}.site{position:sticky;top:0}html{scroll-behavior:smooth}';
    const r1 = mediaScrollReport(flawed, '<img src="a.jpg"><img src="b.jpg" width="10" height="10">');
    check('22 the audit flags the padding hack, one image without dimensions, snap type without align, mandatory x, a sticky header without scroll-padding, and smooth scroll without a reduced-motion rule', r1.paddingRatioHack && r1.imgsWithoutDimensions === 1 && r1.snapTypeWithoutAlign && eq(r1.mandatory, ['x mandatory']) && r1.stickyWithoutScrollPadding && r1.smoothWithoutReducedMotion, r1);
    const clean = '.thumb{aspect-ratio:16/9}.rail{scroll-snap-type:x proximity}.rail>*{scroll-snap-align:start}.site{position:sticky;top:0}html{scroll-padding-top:4rem}@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}';
    const r2 = mediaScrollReport(clean, '<img src="a.jpg" width="10" height="10">');
    check('23 the audit reports nothing for the corrected sheet', !r2.paddingRatioHack && r2.imgsWithoutDimensions === 0 && !r2.snapTypeWithoutAlign && r2.mandatory.length === 0 && !r2.stickyWithoutScrollPadding && !r2.smoothWithoutReducedMotion, r2);
    const own = mediaScrollReport([...document.querySelectorAll('style')].map((s) => s.textContent).join('\n'), '');
    check('24 this page’s own sheet passes (snap rail has align, sticky header has scroll-padding on html, no padding hack)', !own.paddingRatioHack && !own.snapTypeWithoutAlign && !own.stickyWithoutScrollPadding && own.mandatory.length === 1, own);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })().catch((e) => { document.getElementById('sum').textContent = `error ${e.message}`; console.error(e); });
</script>
```

How to use it: in the console, run `mediaScrollReport('.x{scroll-snap-type:x mandatory}')` to see a snap container with no align flagged; change `scroll-padding-top: 4rem` in the page's `html` rule and watch check 23 fail; change `x mandatory` to `x proximity` in the 430-offset scene and predict the new offsets before you reload. The audit is a regular-expression pass over text, so it cannot see rules that come from other files, and its "sticky or fixed without scroll-padding" flag is a hint, not a proof.

---

## 8. Real-world applications

- **Image grids and cards** with `aspect-ratio` and `object-fit: cover`, plus `width` and `height` attributes to stop layout shift.
- **Embeds** (video, maps) as `aspect-ratio: 16 / 9` boxes instead of the percentage-padding hack from L11.
- **Avatars and logos** as square or circular ratio boxes.
- **Carousels, galleries and story rails** with `scroll-snap-type: x mandatory` and `scroll-snap-align`.
- **Sticky headers** with `html { scroll-padding-top }` so `#fragment` links, `scrollIntoView()` and the browser's find-in-page results do not hide under the header (find-in-page was not tested).
- **Long documents** with a gentle `proximity` snap per section.
- **"Open at today"** calendars and feeds with `scroll-initial-target`, as an enhancement.
- **Angular/React/Next.js**: put the ratio and fit in the media component, the snap alignment in the list-item component, and the header offset on `html` in global styles; avoid JavaScript offset math (`getBoundingClientRect().top - 64`) when `scroll-padding` does the job. In routers that scroll to a hash after render, the browser's own fragment scroll honours `scroll-padding`; a framework that calls `scrollIntoView()` does too (measured with `scrollIntoView()`).

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| `aspect-ratio` | one line, works for any element | content can grow it; ignored with two definite sizes |
| Percentage padding hack | works in very old engines | needs an absolute child; not needed in current browsers |
| `width` and `height` attributes | reserve space before load | need real numbers; need `height: auto` when CSS sets a width |
| `object-fit: cover` | fills without distortion | crops; needs `object-position` for faces |
| `object-fit: contain` | shows everything | letterboxing |
| `mandatory` snap | always ends on an item | can feel strict; a snap area larger than the port is free inside |
| `proximity` snap | gentle | threshold is the browser's choice |
| `scroll-padding` on `html` | one rule for the whole page | applies to every scroll to a target on that scroller |
| `scroll-margin` on targets | per-target control | repeated per component |
| JavaScript offset math | flexible | reimplements what the browser does; breaks when the header changes |
| `scrollsnapchange` | exact state, no observers | Chromium only today |

---

## 10. Common mistakes and misconceptions

1. **Setting both width and height and expecting the ratio to apply.** It is ignored.
2. **A ratio box whose content is taller** growing past its ratio; reach for `min-height: 0` or `overflow`.
3. **`width="300" height="100"` and CSS `width: 150px`** without `height: auto`: the height attribute still wins (150 × 100).
4. **Believing `object-fit` changes the box.** It changes painting only.
5. **`aspect-ratio: 16 / 9` on an image with a different natural ratio** when you wanted the natural one; use `auto 16 / 9`.
6. **Putting `scroll-padding` on the target and `scroll-margin` on the scroller.** Padding belongs on the scroller, margin on the target.
7. **Thinking snapping is required for `scroll-padding`.** It also moves `scrollIntoView()` and `#fragment` navigation.
8. **`scroll-snap-type: mandatory x`.** The axis comes first.
9. **`scroll-snap-type` with no `scroll-snap-align`** anywhere: there are no snap positions.
10. **`mandatory` on content with items larger than the viewport**, expecting items to be unreachable in the middle; they are not.
11. **Hard-coding a `proximity` threshold.** It is the browser's choice.
12. **A fixed header height repeated in three places** (header, `scroll-padding`, `scroll-margin`); they drift.
13. **`scroll-behavior: smooth` with no reduced-motion guard.**
14. **Relying on `scrollsnapchange` or `scroll-initial-target`** without a fallback.
15. **Testing scrollbar-dependent layout on an overlay-scrollbar machine only.**

---

## 11. Debugging techniques

1. In DevTools, check the **computed** `aspect-ratio` and the used width and height; a box that is taller than its ratio has content-driven `min-height: auto`.
2. Add `min-height: 0` or `overflow: hidden` temporarily to see whether content is growing the box.
3. For an image that jumps on load: check for `width` and `height` attributes, a computed `auto W / H`, and `height: auto` in CSS.
4. For a crop that cuts the wrong part: inspect `object-fit` and `object-position`; try `object-position: left top` to see which side you lose.
5. DevTools shows scroll snap overlays in some browsers; otherwise log `scroller.scrollLeft` after a scroll and compare it with the computed positions (`item.offsetLeft - padding`).
6. For an anchor hidden under a header: set `html { scroll-padding-top: <header height> }` and check that the header's height matches.
7. For snap that "doesn't work": confirm the container has `overflow` set, a `scroll-snap-type`, and children with `scroll-snap-align`.
8. `CSS.supports('scroll-initial-target', 'nearest')` and `typeof SnapEvent` before relying on newer features.
9. Test with classic scrollbars (Windows, or macOS "Always show scroll bars") as well as overlay ones.
10. Run `mediaScrollReport()` on your CSS and markup text.

---

## 12. Best practices

- Give every content image `width` and `height` attributes and `img { max-width: 100%; height: auto }`; use `aspect-ratio` on wrappers and non-image boxes.
- Use `auto <ratio>` only when you want the natural ratio to win after load.
- Pair `aspect-ratio` with `object-fit: cover` for thumbnails and set `object-position` where the subject is not centred.
- Decide per ratio box whether content may grow it; if not, use `min-height: 0` or clip.
- Put `scroll-snap-align` on the items and `scroll-padding` on the scroller; use `proximity` unless every position must be a stop.
- Put the sticky header's offset on `html` as `scroll-padding-top`, driven by the same custom property as the header height.
- Treat snap events and `scroll-initial-target` as progressive enhancements with sensible default behaviour.
- Guard `scroll-behavior: smooth` with `prefers-reduced-motion: no-preference` (see L37).
- Check with both classic and overlay scrollbars.

---

## 13. Exercises

Predict first, then check. E1–E12 were measured in Chrome 153 (each is a case in the playground; E12 assumes the 15px classic scrollbar measured there).

**E1.** `width: 320px; aspect-ratio: 16 / 9`, `height: auto`. Height?
<details markdown="1"><summary>Answer</summary>180.</details>

**E2.** `height: 100px; aspect-ratio: 2`, `width: auto`. Width?
<details markdown="1"><summary>Answer</summary>200.</details>

**E3.** `width: 100px; aspect-ratio: 1` with a 150px tall child. Height? With `overflow: hidden`?
<details markdown="1"><summary>Answer</summary>150; 100.</details>

**E4.** `<img width="300" height="100">` with CSS `width: 150px`. Height? With `height: auto` added?
<details markdown="1"><summary>Answer</summary>100; 50.</details>

**E5.** A 2:1 image at `width: 160px`: height with `aspect-ratio: 16 / 9`, and with `auto 16 / 9`?
<details markdown="1"><summary>Answer</summary>90; 80.</details>

**E6.** A `width: max-content` parent contains a child with `height: 100px; aspect-ratio: 2`. Parent width?
<details markdown="1"><summary>Answer</summary>200.</details>

**E7.** A 400 × 300 flex row with one item `aspect-ratio: 1` and no other size. Item size?
<details markdown="1"><summary>Answer</summary>300 × 300.</details>

**E8.** A scroller with `scroll-padding-top: 40px` and a target with `scroll-margin-top: 10px`. Where does `scrollIntoView({ block: 'start' })` leave the target?
<details markdown="1"><summary>Answer</summary>50px from the scroller's top.</details>

**E9.** `scroll-padding-top: 10%` on a 300px tall scroller. Offset?
<details markdown="1"><summary>Answer</summary>30px.</details>

**E10.** Five 300px items in a 300px `x mandatory` scroller (`align: start`). Where does a jump to 430 rest? With `proximity`?
<details markdown="1"><summary>Answer</summary>300; 430 (checks 12 and 13).</details>

**E11.** 120px items, 300px scroller, `scroll-snap-align: center`, jump to 250. Rest offset?
<details markdown="1"><summary>Answer</summary>270 (centres sit at 150 + 120k).</details>

**E12.** A 200px wide `overflow-y: auto` box with a 15px classic scrollbar: `clientWidth` with `scrollbar-gutter: stable both-edges` and content that fits?
<details markdown="1"><summary>Answer</summary>170.</details>

---

## 14. Active recall (without looking)

1. Which dimension does `aspect-ratio` fill in, and what happens when width and height are both definite?
2. Why can a ratio box end up taller than its ratio, and what are two ways to prevent it?
3. What does `aspect-ratio: auto 16 / 9` do differently from `16 / 9` on an image?
4. What do `width` and `height` attributes become, and why is `height: auto` needed?
5. Does `object-fit` change the layout box? What does `object-position: left top` do with `cover`?
6. What is a snap area, and what is the snapport?
7. What is the difference between `mandatory` and `proximity`, and who decides "near"?
8. Which element gets `scroll-padding` and which gets `scroll-margin`?
9. Why does `scroll-padding` fix `#fragment` links under a sticky header, with no snapping involved?
10. Which scroll-related features here are Chromium-only so far?

---

## 15. Interview preparation

1. **How do you keep an image from shifting the layout while it loads?** Give it `width` and `height` attributes (a ratio) or `aspect-ratio`, with `max-width: 100%; height: auto`.
2. **Why is my `aspect-ratio` box taller than expected?** Content pushed it past the ratio through the automatic minimum; use `min-height: 0` or `overflow`.
3. **`object-fit: cover` or `contain`?** `cover` fills and crops, `contain` shows everything and letterboxes; neither changes the box.
4. **How do you stop anchors hiding under a sticky header?** `scroll-padding-top` on the scroller (usually `html`), or `scroll-margin-top` on targets.
5. **`mandatory` or `proximity`?** `mandatory` always ends on a snap position; `proximity` only when near, with a browser-defined threshold.
6. **What does `scroll-padding` do besides snapping?** It moves where `scrollIntoView()` and fragment navigation place the target.
7. **How do you know which slide is snapped?** `scrollsnapchange` (Chromium), or an `IntersectionObserver` plus `scrollend` elsewhere.
8. **Why use `aspect-ratio` instead of the padding hack?** One declaration, no absolute child, and it participates in intrinsic sizing.

---

## 16. Key takeaways

- `aspect-ratio` supplies a missing dimension; two definite sizes make it inert; content can grow a ratio box unless the automatic minimum is removed.
- Image `width` and `height` attributes become `auto W / H`; add `height: auto` when CSS sets the width.
- `auto <ratio>` prefers the natural ratio after load; a bare ratio overrides it.
- `object-fit` and `object-position` change painting, never the box.
- Snap positions are the snap areas (border box plus `scroll-margin`) aligned to the snapport (scrollport minus `scroll-padding`).
- `mandatory` always ends on a snap position (except inside an oversized area); `proximity` leaves the threshold to the browser.
- `scroll-padding` and `scroll-margin` also position `scrollIntoView()` and `#fragment` jumps, without snapping.
- Snap events and `scroll-initial-target` are Chromium-only so far; use them as enhancements.

---

## 17. References

- Specifications: [CSS Box Sizing Module Level 4 (`aspect-ratio`)](https://drafts.csswg.org/css-sizing-4/), [CSS Scroll Snap Module Level 1](https://www.w3.org/TR/css-scroll-snap-1/), [CSS Scroll Snap Module Level 2 (events, `scroll-initial-target`)](https://drafts.csswg.org/css-scroll-snap-2/).
- MDN: [`aspect-ratio`](https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio), [Understanding aspect ratios](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Box_sizing/Aspect_ratios), [`scroll-padding`](https://developer.mozilla.org/docs/Web/CSS/scroll-padding), [`scroll-margin`](https://developer.mozilla.org/docs/Web/CSS/scroll-margin), [`scroll-initial-target`](https://developer.mozilla.org/docs/Web/CSS/Reference/Properties/scroll-initial-target), [`SnapEvent`](https://developer.mozilla.org/en-US/docs/Web/API/SnapEvent).
- Guides: [web.dev: the `aspect-ratio` property](https://web.dev/articles/aspect-ratio), [Chrome: scroll snap events](https://developer.chrome.com/blog/scroll-snap-events), [Chrome: set a scroll target for the initial render](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/scroll-target-on-load), [web.dev: `scrollbar-gutter` and `scrollbar-width` are Baseline Newly available](https://web.dev/blog/baseline-scrollbar-props).
- Support: [explorer: `aspect-ratio`](https://web-platform-dx.github.io/web-features-explorer/features/aspect-ratio), [explorer: `scrollbar-gutter`](https://web-platform-dx.github.io/web-features-explorer/features/scrollbar-gutter), [explorer: `scrollbar-color`](https://web-platform-dx.github.io/web-features-explorer/features/scrollbar-color), [explorer: `scroll-initial-target`](https://web-platform-dx.github.io/web-features-explorer/features/scroll-initial-target), [caniuse: `scrollsnapchanging`](https://caniuse.com/mdn-api_window_scrollsnapchanging_event).

*Say `next` for Lesson 43 — Logical Properties, Writing Modes, i18n, Multi-column.*
