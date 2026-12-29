---
layout: default
title: "Lesson 30 — Fluid Layouts and Responsive Images"
---
# Lesson 30 — Fluid Layouts and Responsive Images

> Module 10 — Responsive design · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 29 — Responsive Principles and Media Queries](29_media_queries.md) · Next: Lesson 31 — Container Queries and Adaptive Components *(say `next`)*

**Prerequisites:** [Lesson 29](29_media_queries.md) (what queries see), [Lesson 26](26_grid_sizing_autoplacement.md) (`auto-fit` grids), [Lesson 16](16_responsive_typography.md) (`clamp()` and measure), [Lesson 13](13_overflow_replaced_containing_blocks.md) (replaced elements), [Lesson 09](09_sizing_keywords_and_math.md) (`min()`, `max()`, `clamp()`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright. Images were generated SVGs served through request interception on a fake origin, so file names told me exactly which candidate the browser requested; layout shift was read with a `PerformanceObserver` on `layout-shift`; `object-fit` was read by sampling screenshot pixels. The playground in section 7 is a single page with a **self-checking console script**: it passes 15/15 at DPR 1 and DPR 2, and I verified that six deliberate edits (a changed `<picture>` breakpoint, a changed `sizes` condition, removed `width`/`height`, a changed wrapper formula, a changed `sizes` value, a changed measure) each make a check fail. Only Chrome was measured, with no network throttling and no physical device; support facts for other browsers come from the sources cited, and behaviour I did not measure is labelled.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L29)* What does a mobile browser do without the viewport meta tag, and what does `innerWidth` become?
2. *(L26)* Write the card grid that adapts without a media query.
3. *(L29)* Which unit does `em` use in a media query?
4. *(L16)* What does `clamp(1rem, 2.5vw, 2rem)` do at a 320px and a 1600px viewport?
5. *(L13)* Name two properties that make a replaced element such as `<img>` stay inside its container.
6. *(L11)* A `<div>` has `padding-top: 56.25%` and `width: 800px`. How tall is its padding box, and what is the percentage relative to?

(Answers: 1. lays out at about 980px and scales down; `innerWidth` is 980 · 2. `repeat(auto-fit, minmax(min(100%, W), 1fr))` · 3. the initial 16px, not your CSS `font-size` · 4. 16px at 320px, 32px at 1600px (measured: 16 at 320 and 600, 25 at 1000, 32 at 1600) · 5. `max-width: 100%` and `height: auto` (this lesson's section 4.1 measures the pair) · 6. 450px; percentage padding is relative to the containing block's **width**.)

---

## 1. Learning objectives

After this lesson you can:

1. Build layouts that adapt **without queries**: fluid widths, `min()`/`max()`/`clamp()` wrappers, a readable measure, and the intrinsic grid from L26.
2. Explain why `max-width: 100%` alone distorts an image and why `height: auto` (or the `width`/`height` attributes) completes it.
3. Prevent layout shift by reserving space with `width`/`height` attributes or `aspect-ratio`, and say what each does.
4. Write `srcset` with **width descriptors** and `sizes`, and predict which file Chrome requests for a given viewport and DPR.
5. Write `srcset` with **density descriptors** and say when it is the right tool.
6. Use `<picture>` for art direction and format switching, and explain the order in which it evaluates `<source>` elements.
7. Choose between `object-fit` and `object-position` values by predicting what is cropped or letterboxed.
8. Apply `loading="lazy"` correctly (and where not to), and pick `image-set()` for CSS backgrounds.
9. Audit a page's images with `imgReport()`.

---

## 2. Context and motivation

Lesson 29 asked "which rules apply at this width?". Most layouts need fewer answers to that question than people think: a layout built from fluid widths, `min()`/`max()`/`clamp()` and `auto-fit` grids already adapts continuously, and queries only handle the places where the *structure* changes.

Images are the other half. A photo is a fixed-size grid of pixels; the box it fills is fluid; the screen's pixel density varies. Three problems follow, and each has its own tool:

| Problem | Tool |
|---|---|
| Image must not overflow or distort in a fluid box | `max-width: 100%; height: auto`, `object-fit` |
| Page must not jump when images arrive | `width`/`height` attributes, `aspect-ratio` |
| Right *amount* of pixels for this box and screen (resolution switching) | `srcset` + `sizes` |
| Different *picture* or format at different sizes (art direction) | `<picture>` + `<source>` |

For a senior frontend engineer the stakes are practical: images are usually the largest bytes on a page and the usual cause of layout shift. Frameworks (`next/image`, Angular's `NgOptimizedImage`) generate `srcset`/`sizes` for you, and they are only correct when you give them an accurate `sizes`. Knowing the underlying rules is how you debug them.

---

## 3. Conceptual explanation (mental model)

**Mental model: a layout is a question the browser answers continuously; an image is an answer you pre-compute for a few widths.**

- *Fluid layout* means no number in your CSS is a finished answer. `min(100% - 2rem, 60rem)` is a *formula*; the browser evaluates it at every width.
- *Responsive image* means you hand the browser a **menu** (candidates and how wide each is) plus **a promise about layout** (`sizes`). The browser picks from the menu using the promise and the screen's density.
- `sizes` is a promise, not a command. If it does not match the real layout, the browser still believes it (measured, section 4.4).
- Reserving space is separate from loading. The browser can know the *shape* of an image (aspect ratio) long before it knows the *pixels*.

Two sentences to remember:

1. **`srcset` chooses the file; CSS chooses the size.** They never talk to each other except through `sizes`, which *you* write.
2. **Art direction changes what is shown; resolution switching changes how sharp it is.** Use `<picture>` for the first and `srcset`/`sizes` for the second.

---

## 4. Technical explanation

### 4.1 Making images fluid

An `<img>` is a replaced element with an intrinsic size. Measured in a 300px-wide container with an 800×400 image (attributes `width=800 height=400` where noted):

| CSS | Rendered |
|---|---|
| none | **800 × 400** (overflows) |
| `max-width: 100%; height: auto` | **300 × 150** |
| `max-width: 100%` only (with the attributes) | **300 × 400** (distorted: the attribute height still applies) |

So the standard rule is the pair, and `height: auto` is what keeps the ratio when the attributes are present:

```css
img { max-width: 100%; height: auto; }
```

(The 300 × 400 result is the reason `height: auto` is not optional once you add `width`/`height` attributes.)

### 4.2 Fluid wrappers and measure

Measured with `width: min(100% - 2rem, 60rem); margin-inline: auto`:

| Viewport | Left edge | Width |
|---|---|---|
| 320 | 16 | 288 |
| 600 | 16 | 568 |
| 1000 | 20 | 960 |
| 1400 | 220 | 960 |

That one declaration gives a gutter on small screens, a maximum width on large ones and centring, with no query. `max-width: 65ch` measured **520px** at 16px text (1000px viewport) and 320px at a 320px viewport (the container wins when it is smaller). `padding-inline: clamp(1rem, 2.5vw, 2rem)` measured 16, 16, 25 and 32 at 320, 600, 1000 and 1600.

`aspect-ratio: 16/9` at 800px wide gave a 450px height, identical to the old `padding-top: 56.25%; height: 0` hack (also 450). Prefer `aspect-ratio`: no zero-height box and no absolutely positioned child needed.

### 4.3 Reserving space and layout shift

`width` and `height` attributes on an image map to the presentational hints for those properties **and** give the image a ratio. Measured with an image that never loads (so the reserved box is what you see):

| Markup | Box at `width: 300px; height: auto` | Computed `aspect-ratio` |
|---|---|---|
| no attributes | not reserved (the broken-image inline box, 16px high here) | `auto` |
| `width=800 height=400` | **300 × 150** | `auto 800 / 400` |
| CSS `aspect-ratio: 2/1` only | **300 × 150** | `2 / 1` |

Layout shift measured with a 400ms-delayed 800×400 image above a paragraph, 1000px viewport:

| Markup | Cumulative shift |
|---|---|
| no dimensions | **0.0571** |
| `width`/`height` attributes | **0** |
| CSS `aspect-ratio: 2/1` | **0** |

The attribute form reserves space *before CSS is known* and travels with the HTML, which is why web.dev recommends it for every `<img>` and `<source>`. The `auto` in `auto 800 / 400` is the point: once the real image loads, its own ratio is used.

**Gotcha: data URIs.** My first playground used `data:image/svg+xml,…` candidates inside `srcset`. Selection came out wrong (1600w at a 390px viewport), and a second small test fell back to `src`. I did not isolate the parser rule; the lesson is **do not put `data:` URIs in `srcset`** (they contain a comma, the candidate separator). Use real URLs or `blob:` URLs.

### 4.4 Resolution switching: `srcset` with `w` descriptors and `sizes`

```html
<img src="img-800.jpg"
     srcset="img-400.jpg 400w, img-800.jpg 800w, img-1600.jpg 1600w"
     sizes="(width >= 800px) 50vw, 100vw"
     width="1600" height="800" alt="…">
```

The algorithm (Standard; confirmed by measurement below):

1. Evaluate `sizes` left to right; the first matching condition gives the **slot width**; the last entry has no condition and is the default (100vw when `sizes` is absent).
2. Candidate density = descriptor ÷ slot width.
3. Choose the smallest candidate whose density is ≥ the device pixel ratio; otherwise the largest.

Measured (candidates 400/800/1600w, `sizes="100vw"`, image `width:100%`):

| Viewport | DPR 1 | DPR 2 | DPR 3 |
|---|---|---|---|
| 390 | 400w | 800w | 1600w |
| 800 | 800w | 1600w | – |
| 1200 | 1600w | – | – |

With `sizes="(width >= 800px) 50vw, 100vw"`: viewport 390 → 400w; 800 (slot 400) → **400w**; 1200 (slot 600) → **800w** at DPR 1 and **1600w** at DPR 2.

**`sizes` is a promise.** An image CSS-sized at 300px at a 1000px viewport:

| `sizes` | File requested |
|---|---|
| `100vw` | **1600w** (the browser believed you; 5× the pixels needed) |
| *absent* (defaults to 100vw) | **1600w** |
| `300px` | **400w** |

Order matters because the browser chooses *before layout* (so it cannot measure the image). `sizes` must therefore describe your CSS: if you change the grid, change `sizes`.

`sizes="auto"` (used with `loading="lazy"`, where layout is known before the request) was honoured in Chrome 153: with `width:300px` it requested 400w. I did not research support in other browsers; do not rely on it without checking.

**Candidate reuse (not isolated).** In my first playground, frames that shared the same candidate URLs kept getting the 1600w file requested by an earlier frame. A same-page test with network URLs did **not** reproduce it (second image with `sizes=300px` after a 1600px one requested 400w). I do not know the cause; I gave each frame its own URLs. Treat "the browser may reuse an already-available candidate" as spec-allowed but unmeasured here.

### 4.5 Density descriptors

```html
<img src="logo-1x.png" srcset="logo-1x.png 1x, logo-2x.png 2x, logo-3x.png 3x" width="400" height="200" alt="…">
```

For an image whose CSS width does not change (logos, avatars), `x` descriptors are enough. Measured at CSS width 400px: DPR 1 → 400w file, DPR 2 → 800w, DPR 3 → 1200w. Per the HTML spec (not measured here), you cannot mix `x` and `w` descriptors in one `srcset`, and `x` descriptors do not use `sizes`.

### 4.6 Art direction with `<picture>`

```html
<picture>
  <source media="(width >= 800px)" srcset="wide.jpg">
  <source media="(width >= 500px)" srcset="medium.jpg">
  <img src="narrow.jpg" width="400" height="600" alt="…">
</picture>
```

The browser takes the first `<source>` whose `media` and `type` match; the `<img>` is both the fallback and the element that is styled and laid out. Measured: viewport 499 → narrow; 500 → medium; 799 → medium; 800 → wide. A `<source type="image/foo">` before a supported one was skipped (the next source was used). Source order is the decision: put the most specific condition first.

`<source>` also accepts `srcset` with `w` descriptors and `sizes`, so one `<picture>` can switch *crop* and *resolution*. It also accepts `width`/`height` (web.dev). If the crop changes the ratio, give each `<source>` its own `width`/`height` so reserved space matches (judgment based on the web.dev guidance, not measured).

### 4.7 `object-fit` and `object-position`

An image in a fixed box is stretched by default. Measured with a 400×200 image (left half red, right half blue) in a 200×200 box; pixels at left, right, top, bottom, centre:

| CSS | L | R | T | B | C | What you see |
|---|---|---|---|---|---|---|
| (default) / `fill` | red | blue | blue | blue | blue | stretched |
| `contain` | red | blue | **white** | **white** | blue | letterboxed |
| `cover` | red | blue | blue | blue | blue | cropped sides |
| `cover` + `object-position: left` | red | red | red | red | red | left half only |
| `cover` + `object-position: right` | blue | blue | blue | blue | blue | right half only |
| `none` | red | blue | blue | blue | blue | natural size, centre crop |
| `scale-down` | red | blue | white | white | blue | smaller of `none`/`contain` |

`object-fit` changes what is painted, never the box (the playground checks the box stays 200×200). `object-position` picks the focal point of a crop; it is the cheap way to keep a face in frame.

### 4.8 `loading="lazy"` and `fetchpriority`

Measured in a 1000×700 viewport with an image at various offsets (no throttling): requested at **700px and 1500px**, **not requested at 2500, 3500 and 5000px**; requested after scrolling to it; a lazy image with `display: none` was **never requested**; an `eager` image at 5000px was requested. I did not locate the exact threshold, and it depends on the browser and connection, so do not design around a number.

Rules of thumb: lazy for images below the fold; **never** for the likely LCP image; `fetchpriority="high"` for the single LCP image (web.dev: only one). Lazy images should still carry dimensions so the placeholder is the right size.

### 4.9 `image-set()` for CSS backgrounds

Measured with `background: image-set(url(a-200.svg) 1x, url(a-400.svg) 2x)`: DPR 1 → the 200px file, DPR 2 → the 400px file. It is `srcset` for backgrounds, density-only (no `sizes`). Content images belong in `<img>` so they have alt text and participate in `srcset`/`sizes`.

### 4.10 Bridging to layout

A fluid image inside a grid or flex item inherits the sizing rules from L22–L26: a grid item's `min-width: auto` can be set by the image's natural width, which is the same overflow trap as the blowout in L26. Give the item `min-width: 0` (or the track `minmax(0, 1fr)`) and keep `max-width: 100%` on the image.

### 4.11 Source classification

| Claim | Class | Basis |
|---|---|---|
| `srcset`/`sizes` selection table | Standard | HTML algorithm; measured at DPR 1/2/3 |
| `sizes` is a promise (1600w vs 400w) | Standard | measured |
| `x` descriptors | Standard | measured |
| `<picture>` source order and `type` skip | Standard | measured |
| `width`/`height` → `auto 800 / 400` and 0 vs 0.0571 shift | Standard / Implementation | measured; CLS value depends on layout and delay |
| `object-fit` table | Standard | measured by pixel sampling |
| Lazy-loading distances | **Implementation behaviour** | measured at two points, threshold not found |
| `sizes="auto"` | **Implementation behaviour** | measured in Chrome 153 only; support not researched |
| Candidate reuse across frames | **Observed, cause unknown** | not isolated |
| `data:` URIs in `srcset` | **Observed, cause unknown** | avoid |
| `srcset`/`sizes` Widely available since 2019-09-27 | Reported | web-features explorer, fetched today |
| `<picture>` Widely available | Reported | web-features explorer / MDN-derived page, fetched today |
| `loading=lazy` Newly available since 2023-12-19 | Reported | web-features explorer, fetched today |
| Preloading responsive images (`imagesrcset`) Newly available since 2023-12-11 | Reported | web-features explorer; not measured here |
| `object-fit` support (Chrome 32, Edge 79, Firefox 36, Safari 10) | Reported | web.dev, fetched today |
| Set `width`/`height` on `<img>` and `<source>`; `sizes` evaluated before download; `fetchpriority` for one image only | Reported | web.dev / MDN, fetched today |
| Framework image components choose `sizes` for you | **Engineering judgment** | not measured |

---

## 5. Syntax and examples

**Fluid page wrapper**

```css
.wrap { width: min(100% - 2rem, 60rem); margin-inline: auto; }
.prose { max-width: 65ch; }
.section { padding-inline: clamp(1rem, 2.5vw, 2rem); }
```

**Safe image defaults**

```css
img, video { max-width: 100%; height: auto; }
```

**Hero with accurate sizes**

```html
<img src="hero-800.jpg"
     srcset="hero-400.jpg 400w, hero-800.jpg 800w, hero-1600.jpg 1600w"
     sizes="min(100vw, 60rem)" width="1600" height="900"
     fetchpriority="high" alt="…">
```

(`sizes` takes lengths, so `min()`/`calc()` work; the playground does not measure this form, so treat it as spec-based.)

**Card thumbnail that fills a fixed ratio**

```css
.card img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; object-position: 50% 30%; }
```

**Art-directed hero**

```html
<picture>
  <source media="(width >= 800px)" srcset="hero-wide.avif" type="image/avif">
  <source media="(width >= 800px)" srcset="hero-wide.jpg">
  <img src="hero-narrow.jpg" width="800" height="1000" alt="…">
</picture>
```

**Retina background**

```css
.logo { background: image-set(url(logo.png) 1x, url(logo@2x.png) 2x) no-repeat center / contain; }
```

---

## 6. Step-by-step behavior: what the browser does

1. HTML parser meets `<img>`; the **preload scanner** (spec-allowed; Chrome's behaviour per web.dev, not measured here) evaluates `srcset`/`sizes`/`<source media>` **before layout** and starts the request.
2. `width`/`height` attributes become a presentational hint and the **ratio** (`auto W / H`); space is reserved.
3. CSS arrives; the used width comes from your layout. The file was chosen from `sizes`, not from the rendered width; per the spec, a later viewport or DPR change re-runs the selection (not measured here).
4. The image decodes; `object-fit`/`object-position` position its content in the box; if the box has the same ratio, nothing moves.
5. For `loading="lazy"`, steps 1 and 3 swap: the request waits until layout shows the image is near the viewport.

---

## 7. Visual demonstration: the playground and the image audit

Save as `fluid-playground.html` and open it. It prints PASS/FAIL per check and `15 / 15` at the end. Candidates are `blob:` URLs created at load, so it works from a local file with no network. Run `imgReport()` in the console to audit any page's images.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L30 fluid layout and responsive images playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  iframe { border: 0; outline: 1px solid #357; background: #fff; margin: 0 8px 8px 0; vertical-align: top; }
  #out div { font-family: ui-monospace, monospace; font-size: 12px; }
  .pass { color: #070; } .fail { color: #b00; font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<h3>Each frame is its own viewport (its width is what <code>sizes</code>, <code>media</code> and <code>vw</code> see)</h3>
<div id="frames"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const DPR = window.devicePixelRatio;
  const frames = document.getElementById('frames');
  // Candidate images are blob: URLs (a data: URI contains a comma, which breaks srcset parsing: see section 4.3).
  const WIDTHS = new Map();
  const img = (w, h = w / 2) => {
    const u = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#58c"/></svg>`], { type: 'image/svg+xml' }));
    WIDTHS.set(u, w); return u;
  };
  const wOf = u => WIDTHS.get(u) ?? null;
  const mkSet = () => [400, 800, 1600].map(w => `${img(w)} ${w}w`).join(', ');  // fresh URLs per frame: see section 4.4 (cache reuse)
  const make = (w, body, css = '') => new Promise(res => {
    const f = document.createElement('iframe');
    f.style.width = w + 'px'; f.style.height = '120px'; f.scrolling = 'no';
    f.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0}${css}</style>${body}`;
    f.onload = () => res(f); frames.append(f);
  });
  const q = (f, s) => f.contentDocument.querySelector(s);
  const rect = (f, s) => q(f, s).getBoundingClientRect();
  // Browser rule for w descriptors: smallest candidate >= slot * DPR, else the largest.
  const pick = slot => ([400, 800, 1600].find(c => c >= slot * DPR) ?? 1600);
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const settle = () => new Promise(r => setTimeout(r, 400));

  (async () => {
    // 1. w descriptors + sizes="100vw": chosen file follows viewport width x DPR
    for (const vw of [390, 800, 1200]) {
      const f = await make(vw, `<img srcset="${mkSet()}" sizes="100vw" src="${img(400)}" style="width:100%">`);
      await settle();
      check(`1 sizes=100vw @${vw}`, wOf(q(f, 'img').currentSrc) === pick(vw), `got ${wOf(q(f, 'img').currentSrc)}w, expected ${pick(vw)}w (DPR ${DPR})`);
    }
    // 2. sizes with a media condition: 50vw from 800px up
    const SZ = '(width >= 800px) 50vw, 100vw';
    for (const vw of [600, 900, 1200]) {
      const f = await make(vw, `<img srcset="${mkSet()}" sizes="${SZ}" src="${img(400)}" style="width:100%">`);
      await settle();
      const slot = vw >= 800 ? vw / 2 : vw;
      check(`2 sizes media @${vw}`, wOf(q(f, 'img').currentSrc) === pick(slot), `slot ${slot}px -> ${wOf(q(f, 'img').currentSrc)}w`);
    }
    // 3. sizes is a promise about layout: a 300px-wide image with sizes=100vw wastes bytes
    const f3a = await make(1000, `<img srcset="${mkSet()}" sizes="100vw" src="${img(400)}" style="width:300px">`);
    const f3b = await make(1000, `<img srcset="${mkSet()}" sizes="300px" src="${img(400)}" style="width:300px">`);
    await settle();
    check('3 wrong sizes picks a larger file', wOf(q(f3a, 'img').currentSrc) === pick(1000) && wOf(q(f3b, 'img').currentSrc) === pick(300),
      `100vw -> ${wOf(q(f3a, 'img').currentSrc)}w, 300px -> ${wOf(q(f3b, 'img').currentSrc)}w`);
    // 4. <picture> art direction by media
    const PIC = `<picture><source media="(width >= 800px)" srcset="${img(1600, 600)}"><source media="(width >= 500px)" srcset="${img(800, 600)}"><img src="${img(400, 600)}" style="width:100%"></picture>`;
    const got = [];
    for (const vw of [499, 500, 799, 800]) { const f = await make(vw, PIC); await settle(); got.push(wOf(q(f, 'img').currentSrc)); }
    check('4 picture source media 499/500/799/800', got.join() === '400,800,800,1600', got.join('/'));
    // 5. unsupported type is skipped
    const f5 = await make(600, `<picture><source type="image/foo" srcset="${img(800)}"><source type="image/svg+xml" srcset="${img(200)}"><img src="${img(100)}"></picture>`);
    await settle();
    check('5 unsupported type skipped', wOf(q(f5, 'img').currentSrc) === 200, `got ${wOf(q(f5, 'img').currentSrc)}`);
    // 6/7. reserved space before load (a broken src never loads)
    const f6 = await make(600, `<img src="/x-missing.png" width="800" height="400" style="display:block;width:300px;height:auto">`);
    const f7 = await make(600, `<img src="/x-missing.png" style="display:block;width:300px;height:auto">`);
    check('6 width/height attrs reserve 300x150', rect(f6, 'img').height === 150 && f6.contentWindow.getComputedStyle(q(f6, 'img')).aspectRatio === 'auto 800 / 400', `h=${rect(f6, 'img').height}`);
    check('7 no attrs reserves nothing', rect(f7, 'img').height !== 150, `h=${rect(f7, 'img').height}`);
    // 8. image overflow vs max-width
    const f8a = await make(600, `<div style="width:300px"><img src="${img(800)}"></div>`);
    const f8b = await make(600, `<div style="width:300px"><img src="${img(800)}" width="800" height="400" style="max-width:100%;height:auto"></div>`);
    const f8c = await make(600, `<div style="width:300px"><img src="${img(800)}" width="800" height="400" style="max-width:100%"></div>`);
    await settle();
    check('8 no max-width 800 / max-width+height:auto 300x150 / max-width only 300x400',
      rect(f8a, 'img').width === 800 && rect(f8b, 'img').width === 300 && rect(f8b, 'img').height === 150 && rect(f8c, 'img').height === 400,
      `${rect(f8a, 'img').width} / ${rect(f8b, 'img').width}x${rect(f8b, 'img').height} / ${rect(f8c, 'img').width}x${rect(f8c, 'img').height}`);
    // 9. fluid wrapper
    const W = 'width:min(100% - 2rem, 60rem); margin-inline:auto';
    const ws = [];
    for (const vw of [320, 1000, 1400]) { const f = await make(vw, `<div id="c" style="${W}">x</div>`); ws.push(Math.round(rect(f, '#c').width)); }
    check('9 min(100% - 2rem, 60rem) at 320/1000/1400', ws.join() === '288,960,960', ws.join('/'));
    // 10. measure, clamp padding, aspect ratio
    const f10 = await make(1000, '<div id="a" style="max-width:65ch">x</div><div id="b" style="padding-inline:clamp(1rem,2.5vw,2rem)">x</div><div id="d" style="aspect-ratio:16/9;width:800px"></div>');
    const pad = parseFloat(f10.contentWindow.getComputedStyle(q(f10, '#b')).paddingLeft);
    check('10 65ch=520 / clamp padding=25 / 16:9 of 800 = 450', Math.round(rect(f10, '#a').width) === 520 && pad === 25 && rect(f10, '#d').height === 450,
      `${Math.round(rect(f10, '#a').width)} / ${pad} / ${rect(f10, '#d').height}`);
    // 11. object-fit changes only the painted content, not the box
    const f11 = await make(400, `<img src="${img(400, 200)}" style="display:block;width:200px;height:200px;object-fit:cover">`);
    await settle();
    check('11 object-fit keeps the 200x200 box', rect(f11, 'img').width === 200 && rect(f11, 'img').height === 200 && f11.contentWindow.getComputedStyle(q(f11, 'img')).objectFit === 'cover');
    const n = results.filter(Boolean).length;
    document.getElementById('sum').textContent = `${n} / ${results.length}`;
    console.log(`L30 checks: ${n} / ${results.length}`);
  })();

  // Console helper: audit every <img> in the page.
  window.imgReport = (root = document) => {
    const rows = [...root.querySelectorAll('img')].map(i => {
      const r = i.getBoundingClientRect(), flags = [];
      if (!i.hasAttribute('alt')) flags.push('no alt');
      if (!(i.getAttribute('width') && i.getAttribute('height')) && getComputedStyle(i).aspectRatio === 'auto') flags.push('no reserved space');
      if (/\d\s*w/.test(i.getAttribute('srcset') || '') && !i.hasAttribute('sizes')) flags.push('w without sizes (assumes 100vw)');
      if (i.loading === 'lazy' && r.top < innerHeight) flags.push('lazy but in first viewport');
      if (r.width && i.naturalWidth && i.naturalWidth < r.width * devicePixelRatio) flags.push('blurry: natural < css x DPR');
      if (r.width && i.naturalWidth > 2 * r.width * devicePixelRatio) flags.push('oversized: >2x needed');
      return { src: (i.currentSrc || '').slice(0, 40), natural: i.naturalWidth, rendered: Math.round(r.width), dpr: devicePixelRatio, loading: i.loading, flags: flags.join('; ') || 'ok' };
    });
    console.table(rows); return rows;
  };
</script>
```

How to use it: open it at DPR 1 and then in DevTools device emulation at DPR 2 (checks recompute for your DPR). Edit a `sizes` or `media` value and reload to see which check fails. Run `imgReport()` on any page you maintain: it flags missing `alt`, no reserved space, `w` descriptors without `sizes`, lazy images in the first viewport, blurry images (natural width below CSS width × DPR) and oversized ones (more than 2× needed).

---

## 8. Real-world applications

- **Marketing/editorial pages**: wrapper + measure + `clamp()` padding replaces most breakpoints.
- **Product grids**: `auto-fit` grid (L26) with `srcset`/`sizes` that mirror the column count; `aspect-ratio` + `object-fit: cover` for uniform tiles.
- **Hero images**: `<picture>` for a different crop on phones; `fetchpriority="high"`, no lazy.
- **Design systems**: an `<Image>` component that *requires* `width`/`height` (or a ratio) and a `sizes` string.
- **Next.js / Angular**: `next/image` and `NgOptimizedImage` generate `srcset` from a loader and rely on the `sizes` you pass; a wrong `sizes` reproduces the 1600w problem above (judgment, not measured with those libraries).

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| `max-width: 100%; height: auto` only | trivial | no space reservation without attributes |
| attributes + CSS | no shift, works before CSS | must know the intrinsic size |
| `aspect-ratio` | works for any box, art-directed ratios | not tied to the file |
| `srcset`+`sizes` | fewer bytes, one `<img>` | `sizes` must be maintained |
| `<picture>` | art direction, formats | more markup; source order matters |
| `x` descriptors | simple | no layout awareness |
| CSS background + `image-set()` | decorative images | no alt text, not in `srcset`/`sizes` |
| JS image libraries | full control | runs after parsing; late requests |

---

## 10. Common mistakes and misconceptions

1. **`max-width: 100%` without `height: auto`**: 300 × 400 distortion once the attributes exist.
2. **No `width`/`height`**: 0.0571 shift in my test versus 0.
3. **`srcset` `w` descriptors without `sizes`**: the browser assumes 100vw (measured: 1600w for a 300px image).
4. **`sizes` copied from a tutorial**: it describes someone else's layout.
5. **Lazy-loading the LCP image.**
6. **`data:` URIs in `srcset`.**
7. **Using `<picture>` where `srcset` is enough**, or the reverse: art direction needs `<picture>`.
8. **Mixing `x` and `w` descriptors.**
9. **`object-fit: cover` without a box ratio**: the box then follows the image and nothing is cropped.
10. **Believing the browser measures the rendered size to pick the file**: it uses `sizes`.

---

## 11. Debugging techniques

1. `imgReport()` for a table of `currentSrc`, natural vs rendered width, DPR and flags.
2. DevTools → Network → filter **Img**; resize the window and check what is requested; throttle to see space reservation.
3. Inspect an `<img>`: the computed `aspect-ratio` should read `auto W / H`.
4. DevTools → Performance → Layout Shift track (or `PerformanceObserver` with `layout-shift`) to find the element that moved.
5. Compare `img.currentSrc` with `img.naturalWidth × 1/DPR` and `getBoundingClientRect().width`.
6. If the file is too big, test the `sizes` string by setting it to the real CSS width and re-reading `currentSrc`.
7. If a grid/flex item overflows, check `min-width: auto` (L26).

---

## 12. Best practices

- Always give `<img>` `width` and `height` (intrinsic size) and `max-width: 100%; height: auto`.
- Make `sizes` mirror the real layout and update it when the layout changes.
- Use `<picture>` only for art direction or format switching.
- Lazy-load below the fold only; `fetchpriority="high"` on one LCP image.
- Build wrappers from `min()`/`clamp()` and set a measure (`ch`) on text.
- Use `aspect-ratio` + `object-fit: cover` for uniform tiles and set `object-position` for the focal point.
- Test at DPR 1 and 2 and at the widths where the layout changes.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** Candidates 400/800/1600w, `sizes="100vw"`, image `width:100%`. File at viewport 800 for DPR 1 and DPR 2?
<details markdown="1"><summary>Answer</summary>800w and 1600w.</details>

**E2.** Same candidates, `sizes="(width >= 800px) 50vw, 100vw"`. File at 800 and 1200 (DPR 1), and at 1200 (DPR 2)?
<details markdown="1"><summary>Answer</summary>400w (slot 400), 800w (slot 600), 1600w.</details>

**E3.** An image CSS-sized at 300px in a 1000px viewport. File with `sizes="100vw"`, with no `sizes`, with `sizes="300px"`?
<details markdown="1"><summary>Answer</summary>1600w, 1600w, 400w.</details>

**E4.** `srcset="a 1x, b 2x, c 3x"` for a 400px-wide image. Which file at DPR 1, 2, 3?
<details markdown="1"><summary>Answer</summary>The 400px, 800px and 1200px files respectively (a, b, c).</details>

**E5.** `<picture>` with sources `(width >= 800px)` then `(width >= 500px)`, fallback `<img>`. Which at 499, 500, 799, 800? What changes if you swap the two sources?
<details markdown="1"><summary>Answer</summary>fallback, medium, medium, wide. Swapped: the 500px source matches at 800 too, so the wide image is never chosen (first match wins; spec rule, same mechanism as the measured order).</details>

**E6.** `<source type="image/foo">` then `<source type="image/svg+xml">`: which is used?
<details markdown="1"><summary>Answer</summary>The second.</details>

**E7.** In a 300px container: size of an 800×400 `<img width=800 height=400>` with (a) no CSS, (b) `max-width:100%; height:auto`, (c) `max-width:100%` only?
<details markdown="1"><summary>Answer</summary>800 × 400, 300 × 150, 300 × 400.</details>

**E8.** A not-yet-loaded `<img width=800 height=400>` is `width:300px; height:auto`. Reserved height? Same with CSS `aspect-ratio: 2/1` and no attributes? With neither?
<details markdown="1"><summary>Answer</summary>150, 150; with neither nothing is reserved (the box was 16px high in my broken-image test).</details>

**E9.** A 400ms-late image above a paragraph: layout shift with no dimensions, with attributes, with CSS aspect-ratio?
<details markdown="1"><summary>Answer</summary>0.0571, 0, 0 (value specific to this layout).</details>

**E10.** 400×200 image (left half red, right half blue) in a 200×200 box. What is visible with `contain`, `cover; object-position: left`, `none`?
<details markdown="1"><summary>Answer</summary>`contain`: the whole image with white bars top and bottom; `cover` + `left`: only red; `none`: the centre 200px (red left half of the box, blue right half).</details>

---

## 14. Active recall (without looking)

1. Why is `height: auto` needed when you add `width`/`height` attributes?
2. State the three steps of `srcset`/`sizes` selection.
3. Why did `sizes="100vw"` on a 300px image request the 1600w file?
4. When do you use `<picture>` rather than `srcset`?
5. What does `width="800" height="400"` do to the computed `aspect-ratio`?
6. Which `object-fit` value letterboxes, which crops?
7. Which images should never be lazy-loaded, and what should they have instead?
8. What replaces `srcset` for CSS backgrounds?
9. Why must `srcset` not contain `data:` URIs?

---

## 15. Interview preparation

1. **How do you prevent layout shift from images?** `width`/`height` attributes (giving `auto W / H`) or `aspect-ratio`; measured 0.0571 → 0 in a delayed-image test.
2. **`srcset` vs `sizes` vs `picture`?** `srcset` lists candidates; `sizes` tells the browser the slot width before layout; `picture` selects among sources (art direction/format).
3. **What happens if `sizes` is wrong?** The browser trusts it; a 300px image with `sizes=100vw` loaded the 1600w file.
4. **`x` or `w` descriptors?** `x` for fixed-size images; `w` + `sizes` for fluid ones.
5. **How do you handle the LCP image?** No lazy loading; `fetchpriority="high"`; dimensions; responsive `srcset`.
6. **`object-fit: cover` vs `contain`?** Crop vs letterbox; combine with `object-position` and a box ratio.
7. **Where does `sizes="auto"` apply?** With lazy images, where layout is known; measured in Chrome 153; check support before relying on it.
8. **How do Next/Angular image components help?** They generate `srcset` and size hints; correctness still depends on your `sizes` (judgment).

---

## 16. Key takeaways

- Fluid layouts are formulas (`min()`, `max()`, `clamp()`, `ch`, `fr`), not breakpoints.
- `max-width: 100%; height: auto` is the image baseline; add `width`/`height` for reserved space.
- `srcset` chooses the file; CSS chooses the size; `sizes` is your promise connecting them, and it is believed.
- `<picture>` is for art direction/format; first matching `<source>` wins.
- `object-fit` changes painting, not the box; `object-position` sets the focal point.
- Lazy-load below the fold only; give lazy images dimensions; do not lazy-load LCP.
- Do not put `data:` URIs in `srcset`; audit with `imgReport()`.

---

## 17. References

- MDN: [Responsive images](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Responsive_images), [`<img>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img), [`<picture>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/picture), [`object-fit`](https://developer.mozilla.org/en-US/docs/Web/CSS/object-fit), [`aspect-ratio`](https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio), [`image-set()`](https://developer.mozilla.org/en-US/docs/Web/CSS/image/image-set).
- Specifications: [HTML: images](https://html.spec.whatwg.org/multipage/images.html), [HTML: lazy loading attributes](https://html.spec.whatwg.org/multipage/urls-and-fetching.html#lazy-loading-attributes), [CSS Images Level 3](https://www.w3.org/TR/css-images-3/), [CSS Sizing Level 4](https://www.w3.org/TR/css-sizing-4/).
- Support and guidance: [web-features explorer: srcset and sizes](https://web-platform-dx.github.io/web-features-explorer/features/srcset), [`<picture>`](https://web-platform-dx.github.io/web-features-explorer/features/picture), [lazy loading](https://web-platform-dx.github.io/web-features-explorer/features/loading-lazy), [preloading responsive images](https://web-platform-dx.github.io/web-features-explorer/features/preloading-responsive-images), [web.dev: responsive images](https://web.dev/learn/design/responsive-images), [web.dev: responsive images and art direction](https://web.dev/patterns/web-vitals-patterns/images/responsive-images).

*Say `next` for Lesson 31 — Container Queries and Adaptive Components.*
