---
layout: default
title: "Capstone P3 — Responsive E-commerce Interface"
---
# Capstone P3 — Responsive E-commerce Interface

> Module 26 — Capstone projects · Project 3 of 6
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Capstone P2](P2_component_library.md) · Next: Capstone P4 — Data-heavy admin interface *(say `next`)*

**Prerequisites:** Modules 10 and 19 (required): [Lesson 29](29_media_queries.md), [Lesson 30](30_fluid_layout_and_images.md) and [Lesson 31](31_container_queries.md) (Module 10), [Lesson 50](50_loading_performance.md) and [Lesson 51](51_rendering_performance.md) (Module 19). Useful: [Lesson 48](48_layout_paint_composite.md) and [Lesson 49](49_rendering_in_devtools.md) (rendering), [Lesson 63](63_interview_2.md) (sticky, `content-visibility`, targets), [Capstone P1](P1_saas_dashboard.md) (the same harness style).

> **How this project was checked.** Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless, 15px scrollbars), 2026-11-27. The starter page (markup, eight products, a recommendations list and a harness, no CSS) passes **0 / 12** of its own checks. The reference in section 9 passes **12 / 12**. I broke the reference **58 ways**: **58** fail at least one check and **0** fail none (section 9.1). **Not measured:** other engines, real devices and touch, real image loading over a network, screen readers, Core Web Vitals on real pages, real forced-colours themes. No web sources were used.
>
> **What went wrong, kept in view.** (1) My first check 10 returned `null` from `elementFromPoint` for cards below the fold of the 360px frame; it now scrolls each card into view first. (2) The first mutation run had survivors: a `will-change` mutation aimed at an element the check does not inspect, a half-height stretched link that only the image centre probe could not see (the harness now also probes the price), and a "focus" edit that was equivalent because the later layer already won. (3) Four mutation strings matched twice because the page also contains the harness text; the mutations now use longer, unique snippets. (4) I assumed removing an image's `src` would collapse its box; the box kept its size, because the `width` and `height` attributes still give the image an aspect ratio (section 5).

---

## 1. The brief

You are building the listing page of an online shoe shop. The markup is given: a sticky header, a filter column, eight products (images of three different ratios, one long title, one unbroken 80-character name, one sale, one sold out) and a "recommendations" list far below the fold. **You write only CSS.** A harness (do not edit it) renders your page at 1280, 960, 640 and 360px wide in hidden frames, measures twelve properties and prints `N / 12 checks pass` in the console and in the tab title.

**Time:** about 3 to 4 hours for a first pass, plus review.

## 2. What you practise

- A responsive grid with `auto-fill` and `minmax()`, and how the number of columns follows the width.
- Image boxes that do not shift the layout: `aspect-ratio`, `object-fit` and the `width` and `height` attributes.
- Equal-height cards with a bottom-aligned action, line clamping and long unbroken strings.
- A sticky header and a sticky sidebar that becomes a scrolling chip strip.
- The stretched-link pattern, focus rings on a pseudo-element, touch targets.
- Cheap performance work in CSS: `content-visibility`, no `transition: all`, no `will-change`.
- Hover effects gated by `(hover: hover)`, reduced motion and forced colours.

## 3. Rules

1. Edit the `<style id="shop-css">` only. Do not edit the markup or the harness.
2. One `@layer` order statement of at least five layers, every rule layered, no `!important`, no id selectors, 25 to 150 rules.
3. No JavaScript of your own and no external files.
4. Make the checks pass **for the right reason**, then do the manual checks of section 7.

## 4. Requirements and the check that measures each

| # | Requirement | Check | Measured how |
|---|---|---|---|
| R1 | An `auto-fill` grid with a 220px minimum: 4, 2, 2 and 1 cards per row at 1280, 960, 640 and 360; equal card widths of 200px or more; no sideways page scroll | 1 | rectangles of the cards, `scrollWidth` |
| R2 | Product images fill their card at 4:3 whatever their own ratio (1:1, 3:2, 4:3), with `object-fit: cover`, and keep their box with no `src` | 2 | rectangles, computed style |
| R3 | Cards in a row have equal height; the Add buttons share one bottom edge although the titles differ in length | 3 | rectangles per row |
| R4 | Titles clamp to two lines; a 120-character unbroken name does not overflow at 360px | 4 | height after a very long title, `scrollWidth` |
| R5 | A 240px filter column from 960px; below that one row of chips that scrolls sideways inside its own box | 5 | rectangles, `overflow-x`, `scrollWidth` |
| R6 | The header is sticky above everything; from 960px the filters stick 72px from the top; below they scroll away | 6 | `scrollTo(400)` and rectangles |
| R7 | The sale badge sits 8px from the image corner; prices use tabular numerals; the old price is struck through; badge, price and old price text have 4.5:1 | 7 | computed style, contrast |
| R8 | `.recs` uses `content-visibility: auto` with a 200px or larger placeholder; no card or button uses `transition: all` or `will-change` | 8 | computed style |
| R9 | A layer statement of five layers or more, 25 to 150 rules, none unlayered, none with `!important`, no ids | 9 | walks `cssRules` |
| R10 | The title link stretches over the card (a click on the image or the price lands on it) and the Add button stays on top | 10 | `elementFromPoint` |
| R11 | A 2px or thicker, visible focus outline on the title link (or its stretched box); targets of 44px below 960px and 32px from 960px; the skip link is off screen until focused | 11 | `focus()`, rectangles |
| R12 | A transition on cards; hover rules only inside `(hover: hover)`; reduced-motion and forced-colours rules with a declaration | 12 | computed style, static rule scan |

The 44px and 32px targets are **engineering judgment** (44 is the larger touch size of WCAG 2.5.5, a level AAA criterion; WCAG 2.5.8 level AA asks 24); the 220px minimum and the 72px sticky offset are values of this brief, not rules.

## 5. Measured reference numbers (Chrome 153, reference solution, 15px scrollbars)

| Viewport | Cards per row | Card width | Image box |
|---|---|---|---|
| 1280 | 4 | 230 | 204 × 153 |
| 960 | 2 | 317 | 290 × 218 |
| 640 | 2 | 289 | 262 × 197 |
| 360 | 1 | 313 | 287 × 215 |

- Titles: one line is 22px high; a clamped title is 45px high while its content is 90 to 112px (the rest is hidden).
- **Broken-image box.** At 360px, with the first three images' `src` removed: the reference kept 287 × 215. With the CSS `aspect-ratio` removed, the boxes were 287 × 287, 287 × 191 and 287 × 215, which are the ratios of the `width` and `height` attributes (1:1, 3:2, 4:3). So the attributes already reserve the space; the CSS rule is what makes the three ratios the same. The boxes are the same before and after `src` is removed, so a failing image does not move the page in this fixture.
- The filters were at `top: 72px` after scrolling 400px at 1280 (the header is 56px plus a 16px gap).

## 6. The starter file

Save as `catalog.html`, open it in Chrome and open the console. It scores 0 / 12.

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>P3 — Responsive product catalog</title>
<style id="shop-css">
/* TODO: your CSS, and only CSS (the markup and the harness are given). Requirements:
   - one @layer order statement of at least five layers, every rule inside a layer, no !important, no id selectors, 25 to 150 rules;
   - a product grid with auto-fill columns (min 220px): 4, 2, 2, 1 cards per row at 1280, 960, 640, 360; equal card widths;
   - product images 4:3 with object-fit: cover, holding their box even if the image fails to load;
   - cards as flex columns: equal heights per row, the Add button on one bottom edge; titles clamped to two lines, long names do not overflow;
   - filters: a 240px sticky column (72px from the top) from 960px; a one-row scrolling chip strip below 960px; a sticky header above everything;
   - a corner badge at 8px 8px; tabular prices, struck old price, 4.5:1 text;
   - content-visibility: auto with a 200px+ placeholder on the recommendations; no transition: all, no will-change;
   - the title link stretched over the whole card, Add stays clickable; visible focus (2px+); targets 44px below 960px, 32px from 960px; a skip link;
   - hover effects only inside @media (hover: hover); media rules for prefers-reduced-motion: reduce and forced-colors: active. */
</style>
<a class="skip" href="#grid">Skip to products</a>
<header class="site">
  <strong class="brand">Shopwell</strong>
  <input type="search" aria-label="Search products" placeholder="Search…">
  <button class="cart" type="button">Cart (2)</button>
</header>
<div class="shop">
  <aside class="filters" aria-label="Filters">
    <h2 class="filters-title">Filters</h2>
    <ul class="chips">
        <li><button class="chip" type="button" aria-pressed="true">All</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Running</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Boots</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Sneakers</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Sandals</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Loafers</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Sale</button></li>
        <li><button class="chip" type="button" aria-pressed="false">New</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Kids</button></li>
        <li><button class="chip" type="button" aria-pressed="false">Wide fit</button></li>
    </ul>
  </aside>
  <main id="main">
    <h1>Shoes</h1>
    <p class="count">8 products</p>
    <ul class="grid" id="grid">
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Crect width='100%25' height='100%25' fill='%239bd0c9'/%3E%3Ccircle cx='100' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='100' y='186' font-size='14' text-anchor='middle' fill='black'%3EP1%3C/text%3E%3C/svg%3E" width="200" height="200" alt="Photo of Trail Runner" loading="eager" fetchpriority="high" decoding="async"><span class="badge">-20%</span></div>
        <h3 class="title"><a href="#p1">Trail Runner</a></h3>
        <p class="price"><del>$120.00</del> <strong>$96.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='200' viewBox='0 0 300 200'%3E%3Crect width='100%25' height='100%25' fill='%23f0c987'/%3E%3Ccircle cx='150' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='150' y='186' font-size='14' text-anchor='middle' fill='black'%3EP2%3C/text%3E%3C/svg%3E" width="300" height="200" alt="Photo of Studio Sneaker Low Top Canvas " loading="eager" fetchpriority="high" decoding="async"></div>
        <h3 class="title"><a href="#p2">Studio Sneaker Low Top Canvas Edition Limited Run in Washed Natural with Contrast Stitching and Recycled Laces</a></h3>
        <p class="price"><strong>$85.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'%3E%3Crect width='100%25' height='100%25' fill='%23c9a79b'/%3E%3Ccircle cx='200' cy='150' r='75' fill='white' fill-opacity='.55'/%3E%3Ctext x='200' y='286' font-size='14' text-anchor='middle' fill='black'%3EP3%3C/text%3E%3C/svg%3E" width="400" height="300" alt="Photo of City Boot" loading="eager" fetchpriority="high" decoding="async"></div>
        <h3 class="title"><a href="#p3">City Boot</a></h3>
        <p class="price"><strong>$150.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Crect width='100%25' height='100%25' fill='%23a9b8e8'/%3E%3Ccircle cx='100' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='100' y='186' font-size='14' text-anchor='middle' fill='black'%3EP4%3C/text%3E%3C/svg%3E" width="200" height="200" alt="Photo of Court Classic" loading="eager" fetchpriority="high" decoding="async"><span class="badge">-20%</span></div>
        <h3 class="title"><a href="#p4">Court Classic</a></h3>
        <p class="price"><del>$90.00</del> <strong>$70.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='200' viewBox='0 0 300 200'%3E%3Crect width='100%25' height='100%25' fill='%23c6e2a4'/%3E%3Ccircle cx='150' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='150' y='186' font-size='14' text-anchor='middle' fill='black'%3EP5%3C/text%3E%3C/svg%3E" width="300" height="200" alt="Photo of Supercalifragilisticexpialidoc" loading="lazy" decoding="async"></div>
        <h3 class="title"><a href="#p5">Supercalifragilisticexpialidocious_Runner_Model_ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789</a></h3>
        <p class="price"><strong>$110.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'%3E%3Crect width='100%25' height='100%25' fill='%23e8a9c4'/%3E%3Ccircle cx='200' cy='150' r='75' fill='white' fill-opacity='.55'/%3E%3Ctext x='200' y='286' font-size='14' text-anchor='middle' fill='black'%3EP6%3C/text%3E%3C/svg%3E" width="400" height="300" alt="Photo of Slide" loading="lazy" decoding="async"><span class="badge badge-muted">Sold out</span></div>
        <h3 class="title"><a href="#p6">Slide</a></h3>
        <p class="price"><strong>$35.00</strong></p>
        <button class="add" type="button" disabled>Sold out</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Crect width='100%25' height='100%25' fill='%23b5b5b5'/%3E%3Ccircle cx='100' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='100' y='186' font-size='14' text-anchor='middle' fill='black'%3EP7%3C/text%3E%3C/svg%3E" width="200" height="200" alt="Photo of Hiker Mid" loading="lazy" decoding="async"></div>
        <h3 class="title"><a href="#p7">Hiker Mid</a></h3>
        <p class="price"><strong>$130.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
      <li class="product">
        <div class="media"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='200' viewBox='0 0 300 200'%3E%3Crect width='100%25' height='100%25' fill='%23e6d79c'/%3E%3Ccircle cx='150' cy='100' r='50' fill='white' fill-opacity='.55'/%3E%3Ctext x='150' y='186' font-size='14' text-anchor='middle' fill='black'%3EP8%3C/text%3E%3C/svg%3E" width="300" height="200" alt="Photo of Loafer" loading="lazy" decoding="async"></div>
        <h3 class="title"><a href="#p8">Loafer</a></h3>
        <p class="price"><strong>$99.00</strong></p>
        <button class="add" type="button">Add to cart</button>
      </li>
    </ul>
    <section class="recs" aria-labelledby="recs-h">
      <h2 id="recs-h">You may also like</h2>
      <ul class="rec-list">
      <li class="rec"><h3>Recommendation 1</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 2</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 3</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 4</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 5</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 6</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 7</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 8</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 9</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 10</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 11</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      <li class="rec"><h3>Recommendation 12</h3>
        <p>Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. Soft sole, breathable upper and a wide toe box. </p><p>Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. Free returns within 30 days on every order. </p></li>
      </ul>
    </section>
  </main>
</div>
<script id="harness">
  /* given: self-checking harness. It clones this page into iframes of four widths and runs twelve checks. Do not edit. */
  const W = [1280, 960, 640, 360], H = 800;
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const F = {};
  const q = (w, s) => F[w].d.querySelector(s), qa = (w, s) => [...F[w].d.querySelectorAll(s)];
  const cs = (w, s, p, pe) => F[w].win.getComputedStyle(q(w, s), pe)[p];
  const rc = (w, s) => q(w, s).getBoundingClientRect();
  const allRules = (w) => { const out = []; const walk = (rs, layered, media) => { for (const r of rs) { out.push({ r, layered, media }); if (r.cssRules) walk(r.cssRules, layered || r instanceof F[w].win.CSSLayerBlockRule, media || (r instanceof F[w].win.CSSMediaRule ? r.conditionText : '')); } }; for (const s of F[w].d.styleSheets) walk(s.cssRules, false, ''); return out; };
  const styleRules = (w) => allRules(w).filter((x) => x.r.selectorText !== undefined);
  const rows = (w, s) => { const m = new Map(); for (const e of qa(w, s)) { const t = Math.round(e.getBoundingClientRect().top); (m.get(t) || m.set(t, []).get(t)).push(e); } return [...m.values()]; };
  const bgOf = (w, el) => { let e = el; while (e) { const c = rgb(F[w].win.getComputedStyle(e).backgroundColor); if (c[3] > 0) return c; e = e.parentElement; } return [255, 255, 255, 255]; };
  const checks = [
    ['1 the product grid uses auto-fill columns: 4, 2, 2 and 1 cards per row at 1280, 960, 640 and 360 (never more than the width allows), equal card widths of 200px or more, no sideways page scroll', async () => {
      const per = W.map((w) => Math.max(...rows(w, '.product').map((r) => r.length)));
      return W.every((w) => {
        const cards = qa(w, '.product'), de = F[w].d.documentElement;
        const widths = cards.map((c) => c.getBoundingClientRect().width);
        return cs(w, '.grid', 'display') === 'grid' && de.scrollWidth <= w && widths.every((x) => x >= 200 && Math.abs(x - widths[0]) < 1.5);
      }) && per[0] === 4 && per[1] === 2 && per[2] === 2 && per[3] === 1;
    }],
    ['2 every product image fills its card at 4:3 whatever its own ratio (1:1, 3:2, 4:3), uses object-fit: cover, and keeps its box when the image fails to load', async () => {
      const ok = W.every((w) => qa(w, '.media img').every((i) => { const r = i.getBoundingClientRect(), m = i.parentElement.getBoundingClientRect(); return Math.abs(r.width / r.height - 4 / 3) < 0.02 && Math.abs(r.width - m.width) < 1.5 && F[w].win.getComputedStyle(i).objectFit === 'cover'; }));
      const w = 360, i = q(w, '.media img'); const before = i.getBoundingClientRect().height; const src = i.getAttribute('src'); i.removeAttribute('src'); await settle(60);
      const after = i.getBoundingClientRect(); i.setAttribute('src', src); await settle(30);
      return ok && Math.abs(after.height - before) < 1.5 && Math.abs(after.width / after.height - 4 / 3) < 0.02;
    }],
    ['3 cards in the same row have equal heights and their Add buttons share one bottom edge although the titles differ in length', async () => {
      return [1280, 960, 640].every((w) => rows(w, '.product').every((row) => {
        const hs = row.map((c) => c.getBoundingClientRect().height), bs = row.map((c) => c.querySelector('.add').getBoundingClientRect().bottom), cb = row.map((c) => c.getBoundingClientRect().bottom - c.querySelector('.add').getBoundingClientRect().bottom);
        return Math.max(...hs) - Math.min(...hs) < 1.5 && Math.max(...bs) - Math.min(...bs) < 1.5 && cb.every((x) => x > 4 && x < 30);
      })) && rows(1280, '.product').length === 2;
    }],
    ['4 titles clamp to two lines with an ellipsis box, and a 120-character unbroken name breaks nothing at 360px', async () => {
      const w = 360, t = q(w, '.title'), a = t.querySelector('a'), old = a.textContent;
      const lh = parseFloat(F[w].win.getComputedStyle(t).lineHeight) || 22.4;
      a.textContent = 'Very long product name '.repeat(12); await settle(40); const h2 = t.getBoundingClientRect().height;
      const s = F[w].win.getComputedStyle(t); const clamp = (s.webkitLineClamp === '2' || s.lineClamp === '2') && s.overflow === 'hidden';
      a.textContent = 'W'.repeat(120); await settle(40); const card = t.closest('.product'), de = F[w].d.documentElement;
      const fits = card.scrollWidth <= card.clientWidth + 1 && de.scrollWidth <= w && t.scrollWidth <= t.clientWidth + 1;
      a.textContent = old; await settle(20);
      return clamp && h2 <= lh * 2 + 2 && h2 >= lh * 2 - 2 && fits;
    }],
    ['5 filters: a 240px column beside the products from 960px; below 960px a single row of chips that scrolls sideways inside its own box (the page does not)', async () => {
      return [1280, 960].every((w) => Math.abs(rc(w, '.filters').width - 240) < 1.5 && rc(w, '.filters').right < rc(w, 'main').left + 1 && rc(w, '.chip').left < rc(w, 'main').left)
        && [640, 360].every((w) => {
          const c = q(w, '.chips'), tops = new Set(qa(w, '.chip').map((e) => Math.round(e.getBoundingClientRect().top))).size, de = F[w].d.documentElement;
          return tops === 1 && ['auto', 'scroll'].includes(cs(w, '.chips', 'overflowX')) && c.scrollWidth > c.clientWidth + 20 && de.scrollWidth <= w && rc(w, '.filters').bottom <= rc(w, '.grid').top;
        });
    }],
    ['6 the header is sticky at the top (above the cards), and from 960px the filters stick 72px from the top while the page scrolls; below 960px they scroll away', async () => {
      const out = [];
      for (const w of [1280, 360]) { F[w].win.scrollTo(0, 400); await settle(80); out.push([rc(w, '.site').top, rc(w, '.filters').top, parseInt(cs(w, '.site', 'zIndex'), 10) || 0, F[w].d.documentElement.scrollHeight > H + 400]); F[w].win.scrollTo(0, 0); }
      await settle(40);
      return Math.abs(out[0][0]) < 1 && Math.abs(out[0][1] - 72) < 1.5 && out[0][2] >= 2 && out[0][3] && Math.abs(out[1][0]) < 1 && out[1][1] < 0 && out[1][3];
    }],
    ['7 the sale badge sits 8px from the top and left corner of its image; prices use tabular numerals, the old price is struck through, and badge and price text have 4.5:1 contrast', async () => {
      return W.every((w) => {
        const card = qa(w, '.product')[0], m = card.querySelector('.media').getBoundingClientRect(), b = card.querySelector('.badge'), br = b.getBoundingClientRect();
        const pos = Math.abs(br.left - m.left - 8) < 1.5 && Math.abs(br.top - m.top - 8) < 1.5 && F[w].win.getComputedStyle(b).position === 'absolute';
        const p = card.querySelector('.price'), ps = F[w].win.getComputedStyle(p), del = F[w].win.getComputedStyle(card.querySelector('.price del')), st = F[w].win.getComputedStyle(card.querySelector('.price strong'));
        const bs = F[w].win.getComputedStyle(b);
        return pos && /tabular-nums/.test(ps.fontVariantNumeric) && /line-through/.test(del.textDecorationLine) && parseInt(st.fontWeight, 10) >= 600
          && ratio(rgb(bs.color), bgOf(w, b)) >= 4.5 && ratio(rgb(st.color), bgOf(w, p)) >= 4.5 && ratio(rgb(del.color), bgOf(w, p)) >= 4.5;
      });
    }],
    ['8 performance: the below-the-fold list uses content-visibility: auto with a placeholder size of 200px or more, and no card or button uses transition: all or will-change', async () => {
      const w = 1280, r = q(w, '.recs'), s = F[w].win.getComputedStyle(r);
      const cis = s.containIntrinsicBlockSize || ''; const px = parseFloat((cis.match(/(\d+(\.\d+)?)px/) || [0, 0])[1]);
      const bad = ['.product', '.add', '.chip', '.media img'].some((sel) => { const t = F[w].win.getComputedStyle(q(w, sel)); return (t.transitionProperty === 'all' && parseFloat(t.transitionDuration) > 0) || t.willChange !== 'auto'; });
      return s.contentVisibility === 'auto' && px >= 200 && !bad;
    }],
    ['9 governance: a layer order statement of at least five layers, 25 to 150 rules, none unlayered, none with !important, no id selectors', async () => {
      const rs = styleRules(1280), st = allRules(1280).filter((x) => x.r instanceof F[1280].win.CSSLayerStatementRule);
      return st.some((x) => x.r.nameList.length >= 5) && rs.length >= 25 && rs.length <= 150 && rs.every((x) => x.layered) && rs.every((x) => !/!important/.test(x.r.cssText)) && rs.every((x) => !/#/.test(x.r.selectorText));
    }],
    ['10 the whole card is one link target: the title link stretches over the card (a click on the image or the price lands on it), while the Add button stays clickable on top', async () => {
      const res = [];
      for (const w of [1280, 360]) for (const c of qa(w, '.product').slice(0, 3)) {
        c.scrollIntoView({ block: 'center' }); await settle(30);
        const m = c.querySelector('.media').getBoundingClientRect(), a = c.querySelector('.title a'), b = c.querySelector('.add'), br = b.getBoundingClientRect(), d = F[w].d;
        const pr = c.querySelector('.price').getBoundingClientRect(), hit3 = d.elementFromPoint(pr.left + 10, pr.top + pr.height / 2), hit = d.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2), hit2 = d.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        res.push(F[w].win.getComputedStyle(c).position !== 'static' && !!hit && (hit === a || a.contains(hit)) && !!hit3 && (hit3 === a || a.contains(hit3)) && (b.disabled ? true : hit2 === b));
      }
      for (const w of [1280, 360]) F[w].win.scrollTo(0, 0);
      return res.length === 6 && res.every(Boolean);
    }],
    ['11 focus and targets: a 2px or thicker outline appears on the title link (or its stretched box); Add, chip and cart buttons are at least 44px high below 960px and 32px from 960px; the skip link is off screen until focused', async () => {
      return W.every((w) => {
        const need = w >= 960 ? 32 : 44;
        const btn = [...qa(w, '.add:not(:disabled)'), ...qa(w, '.chip'), ...qa(w, '.cart')];
        const sk = q(w, '.skip'), r0 = sk.getBoundingClientRect(), hidden = r0.bottom <= 0 || r0.right <= 0;
        sk.focus(); const r1 = sk.getBoundingClientRect(); const shown = r1.top >= 0 && r1.bottom <= H && r1.width >= 24; sk.blur();
        const a = q(w, '.title a'); a.focus({ focusVisible: true }); const ow = (e, pe) => { const s = F[w].win.getComputedStyle(e, pe); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && rgb(s.outlineColor)[3] > 0; };
        const ring = ow(a) || ow(a, '::after') || ow(a.closest('.product')); a.blur();
        return btn.every((b) => b.getBoundingClientRect().height >= need - 0.5) && hidden && shown && ring;
      });
    }],
    ['12 motion: a transition on the cards, hover effects only inside (hover: hover), and rules for prefers-reduced-motion: reduce and forced-colors: active, each with a declaration', async () => {
      const w = 1280, rs = styleRules(w); const has = (re) => rs.some((x) => re.test(x.media) && x.r.style.length > 0);
      const hov = rs.filter((x) => /:hover/.test(x.r.selectorText));
      const t = F[w].win.getComputedStyle(q(w, '.product'));
      return parseFloat(t.transitionDuration) > 0 && t.transitionProperty !== 'all' && hov.length > 0 && hov.every((x) => /hover:\s*hover/.test(x.media) || /prefers-reduced-motion/.test(x.media)) && has(/prefers-reduced-motion:\s*reduce/) && has(/forced-colors:\s*active/);
    }],
  ];
  addEventListener('load', async () => {
    const clone = document.documentElement.cloneNode(true); clone.querySelectorAll('script').forEach((s) => s.remove());
    const html = '<!doctype html>' + clone.outerHTML;
    for (const w of W) {
      const f = document.createElement('iframe'); f.style.cssText = `position:absolute;left:-20000px;top:0;border:0;width:${w}px;height:${H}px`; f.srcdoc = html; document.body.append(f);
      await new Promise((r) => (f.onload = r)); F[w] = { f, d: f.contentDocument, win: f.contentWindow };
    }
    await settle(300);
    let ok = 0;
    for (const [n, fn] of checks) { let v = false; try { v = await fn(); } catch (e) { console.log(e.message); } ok += v ? 1 : 0; console.log(v ? 'PASS' : 'FAIL', n); }
    console.log(ok + ' / ' + checks.length + ' checks pass');
    document.title = ok + ' / ' + checks.length;
  });
</script>
</html>
```

## 7. How to work, and the manual checks the harness cannot do

Suggested order (judgment): layer statement and reset → tokens → the shell (header, `.shop`, filters) → the grid and the card → image box → title clamp → badge and price → stretched link and focus → performance → motion and forced colours.

After the harness reports 12 / 12, do these by hand:

1. **Tab through the page:** the skip link appears first; each product is one stop; the ring is not clipped by the grid; the disabled button is skipped.
2. **Click the card in empty areas** and watch the URL hash; then click Add and confirm the hash does not change.
3. **DevTools throttling:** set the network to Slow 3G and reload. Do the images shift the layout when they arrive? (The harness cannot see real loading; this is the real test of R2.)
4. **Rendering panel:** emulate reduced motion, forced colours, and `hover: none` (touch). Is the lift gone, are borders visible, do chips stay usable?
5. **Zoom to 200%** and make the browser font larger; does the title clamp still leave readable names?
6. **Read your CSS as a reviewer** ([Lesson 63](63_interview_2.md)): `transition: all`, `outline: none`, a fixed height on a card, a colour literal repeated.

## 8. Hints (open one at a time)

<details markdown="1"><summary>Hint 1 — the grid</summary>

`repeat(auto-fill, minmax(220px, 1fr))` makes the column count follow the container. The container is the main column, which is narrower than the viewport from 960px; make that column `minmax(0, 1fr)` so a long name cannot widen it ([Capstone P1](P1_saas_dashboard.md)).
</details>

<details markdown="1"><summary>Hint 2 — the card</summary>

A flex column with `margin-top: auto` on the button pushes it to the bottom. The grid already stretches items to the row height. A grid item with `align-items: start` would break equal heights.
</details>

<details markdown="1"><summary>Hint 3 — the image</summary>

`width: 100%` plus `aspect-ratio: 4 / 3` plus `object-fit: cover` makes three ratios into one. The `.media` wrapper is the positioning context for the badge.
</details>

<details markdown="1"><summary>Hint 4 — the stretched link</summary>

`.product { position: relative }` and `.title a::after { content: ""; position: absolute; inset: 0 }`. The button needs `position: relative` and a `z-index` to stay clickable. The focus ring must be drawn on the pseudo-element, because the link itself is only one line of text.
</details>

<details markdown="1"><summary>Hint 5 — the filters</summary>

Below 960px the filters are a normal block with a flex row of chips and `overflow-x: auto`. From 960px a two-column grid with `align-items: start` lets the filter column be `position: sticky` (a stretched grid item has no room to stick in).
</details>

## 9. Reference solution (open after you have tried)

<details markdown="1"><summary markdown="span">CSS that passes 12 / 12 (replace the contents of `<style id="shop-css">` in the starter)</summary>

```css
@layer reset, tokens, base, layout, components, utilities;

@layer reset {
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  img { display: block; max-width: 100%; height: auto; }
  ul { list-style: none; margin: 0; padding: 0; }
  h1, h2, h3, p { margin: 0; }
  button, input { font: inherit; }
}

@layer tokens {
  :root {
    --bg: #f6f6f4; --card: #ffffff; --ink: #1b1b1b; --muted: #595959; --line: #d9d9d4;
    --accent: #0b5cad; --on-accent: #ffffff; --sale: #b3261e; --on-sale: #ffffff;
    --gap: 16px; --header-h: 56px; --radius: 10px; --tap: 40px;
  }
  @media (max-width: 959px) { :root { --tap: 44px; } }
}

@layer base {
  body { background: var(--bg); color: var(--ink); font: 16px/1.4 system-ui, sans-serif; }
  a { color: inherit; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  h1 { font-size: 1.5rem; }
  .count { color: var(--muted); margin-block: 4px 16px; }
}

@layer layout {
  .site { position: sticky; top: 0; z-index: 10; height: var(--header-h); display: flex; align-items: center; gap: 12px; padding-inline: var(--gap); background: var(--card); border-bottom: 1px solid var(--line); }
  .site input { flex: 1; min-width: 0; height: 36px; padding-inline: 10px; border: 1px solid var(--line); border-radius: 6px; }
  .shop { display: block; padding: var(--gap); }
  .grid { display: grid; gap: var(--gap); grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
  .chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 8px; margin-bottom: 8px; }
  .filters-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .recs { margin-top: 32px; content-visibility: auto; contain-intrinsic-size: auto 900px; }
  .rec-list { display: grid; gap: var(--gap); }
  @media (min-width: 960px) {
    .shop { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 24px; align-items: start; }
    .filters { position: sticky; top: calc(var(--header-h) + var(--gap)); }
    .filters-title { position: static; width: auto; height: auto; clip-path: none; overflow: visible; font-size: 1.1rem; margin-bottom: 8px; }
    .chips { flex-direction: column; align-items: flex-start; overflow: visible; }
  }
}

@layer components {
  .brand { white-space: nowrap; }
  .cart, .add, .chip { min-height: var(--tap); padding-inline: 14px; border-radius: 8px; cursor: pointer; }
  .cart { border: 1px solid var(--line); background: var(--card); color: var(--ink); white-space: nowrap; }
  .chip { border: 1px solid var(--line); background: var(--card); color: var(--ink); white-space: nowrap; }
  .chip[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .add { margin-top: auto; border: 0; background: var(--accent); color: var(--on-accent); position: relative; z-index: 1; transition: background-color 150ms; }
  .add:disabled { background: var(--line); color: var(--muted); cursor: not-allowed; }
  .product { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); transition: transform 150ms, box-shadow 150ms; }
  .media { position: relative; }
  .media img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 6px; background: var(--line); }
  .badge { position: absolute; top: 8px; left: 8px; padding: 2px 8px; border-radius: 4px; background: var(--sale); color: var(--on-sale); font-size: 0.8rem; font-weight: 700; }
  .badge-muted { background: #2b2b2b; }
  .title { font-size: 1rem; font-weight: 600; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
  .title a { text-decoration: none; }
  .title a::after { content: ""; position: absolute; inset: 0; border-radius: var(--radius); }
  .title a:focus-visible { outline: none; }
  .title a:focus-visible::after { outline: 3px solid var(--accent); outline-offset: 2px; }
  .price { font-variant-numeric: tabular-nums; }
  .price del { color: var(--muted); margin-right: 6px; text-decoration: line-through; }
  .price strong { font-weight: 700; }
  .rec { padding: 12px; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); }
  @media (hover: hover) {
    .product:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgb(0 0 0 / 0.12); }
    .add:not(:disabled):hover { background: #094a8c; }
  }
}

@layer utilities {
  .skip { position: absolute; left: 8px; top: -100px; z-index: 20; padding: 8px 12px; background: var(--card); color: var(--ink); border-radius: 6px; }
  .skip:focus { top: 8px; }
  @media (prefers-reduced-motion: reduce) {
    .product, .add { transition: none; }
    .product:hover { transform: none; }
  }
  @media (forced-colors: active) {
    .product, .chip, .cart, .add { border: 1px solid CanvasText; }
    .badge { border: 1px solid CanvasText; }
  }
}
```

Design notes: the layers keep layout and component rules apart so the order of the files does not matter; `--tap` is a token that changes at 959px; the `.filters-title` heading is visually hidden on narrow screens (not `display: none`) and shown beside the column from 960px; hover is inside `(hover: hover)`, and the reduced-motion rule beats it because it is later in the last layer.
</details>

### 9.1 How the harness was tested

| Test | Result |
|---|---|
| Starter (no CSS) | 0 / 12 |
| Reference | 12 / 12 |
| 58 breakages of the reference | **58 caught**, 0 survivors |

Each mutation changes one thing in the reference and runs through the same harness. Groups: layer contract (4), grid (5), image (5), card and title (7), filters and chips (4), sticky (5), badge and price (7), performance (5), link and focus (7), targets and skip link (4), motion and media (5). Every one failed at least one check, and the failing check numbers match the intent (for example `transition: all` fails 8 and 12; the grid as flex fails 1, 2 and 3). **No survivors in the final run.** Earlier survivors (a `will-change` edit aimed at an element the check does not inspect, a half-height stretched link, an equivalent focus edit) were repaired in the harness or the mutation, as described at the top. One earlier focus mutation was equivalent (the later layer already won) and was replaced by one that changes the outline colour to transparent. **Not measured:** wrong implementations that are correct in Chrome and wrong elsewhere.

## 10. What the checks do not cover

- Real image loading: the images are data URIs and arrive at once, so layout shift while loading is not measured; section 7, step 3 is the real test.
- Responsive image selection (`srcset`, `sizes`, `<picture>`) is markup and is not part of a CSS-only brief; the harness cannot check which file the browser picks.
- Other engines (the line-clamp, `content-visibility` and sticky behaviour were measured in Chrome 153 only).
- Hover, touch and real devices; the `(hover: hover)` check is a static scan of the rule text.
- Whether `content-visibility` actually skips work on this short page, and real performance numbers.
- Visual quality, brand fit and screen readers.

## 11. Self-assessment rubric (judgment; you score yourself)

| Area | 0 | 1 | 2 |
|---|---|---|---|
| Harness | under 8 / 12 | 8–11 / 12 | 12 / 12 |
| Manual checks of section 7 | none done | some done | all six done and written down |
| Layout | breaks at one width | fine at the four widths | fine at 320px and 1600px too, by your own test |
| Images | distorted or shifting | fixed ratio | fixed ratio, tested with slow loading and failing images |
| Interaction | mouse only | keyboard works | keyboard, touch emulation and forced colours checked |
| Performance | not considered | `content-visibility` added | measured before and after in DevTools |
| Explanation | cannot say why | says what | says why, the cost and what would change the design |

Scoring: under 7 points, repeat the weak areas; 7–10, polish; 11–14, move on to P4. This project is **not marked complete** until you confirm.

## 12. Extensions (optional)

1. Add a list view below 960px (image left, text right) with a container query on the card.
2. Add a sort bar that sticks under the header and check it does not hide anchored targets (`scroll-margin-top`, Lesson 63).
3. Replace the data URIs with real `<picture>` elements and measure layout shift with and without the `width` and `height` attributes on a throttled network.
4. Add a dark theme with tokens and prove the contrast pairs with the harness' `ratio` function (Capstone P2).
5. Write a Lighthouse or DevTools performance trace before and after `content-visibility: auto` and record what changed (a number you measured, not one you expect).

## 13. Explaining it in an interview

Prepare a two-minute answer: the constraint ("images of unknown ratio, titles of unknown length, touch and mouse"), the mechanism (an `auto-fill` grid, one aspect-ratio box, a flex column card with an auto margin, a stretched link), the cost (a pseudo-element click area and a separate focus ring, a clamp that hides text), the check ("removing the aspect ratio gave 1:1, 3:2 and 4:3 boxes") and what you did not test (real loading, other engines, touch).

## 14. Reflection questions

1. What decided the number of columns at each width, and what would you change to get 3 at 960?
2. Which check could you have satisfied with a wrong implementation?
3. What does the clamp hide, and what would you do for a full name (title attribute, tooltip, detail page)?
4. Why does the focus ring live on `::after`? What would a keyboard user see otherwise?
5. Which requirement depends on markup you were not allowed to change?

## 15. Key takeaways

- `auto-fill` with `minmax()` lets the container decide the column count; make the track `minmax(0, 1fr)` so content cannot widen it.
- An image box needs a ratio from somewhere: attributes or CSS. A CSS ratio makes different images uniform; `object-fit: cover` crops them.
- A flex column with `margin-top: auto` aligns actions at the bottom of equal-height cards.
- Line clamps hide text; plan where the full text lives. Long strings need `overflow-wrap: anywhere`.
- A sticky sidebar needs `align-self: start` in a grid, and an offset that matches the sticky header.
- The stretched-link pattern needs the button above it and the ring on the pseudo-element.
- Gate hover effects with `(hover: hover)`; avoid `transition: all` and `will-change` without a measured reason.
- A passing harness is evidence, not proof; test real loading and real devices.

## 16. References

- In this course: [Lesson 29](29_media_queries.md), [Lesson 30](30_fluid_layout_and_images.md), [Lesson 31](31_container_queries.md), [Lesson 48](48_layout_paint_composite.md), [Lesson 49](49_rendering_in_devtools.md), [Lesson 50](50_loading_performance.md), [Lesson 51](51_rendering_performance.md), [Lesson 63](63_interview_2.md), [Capstone P1](P1_saas_dashboard.md), [Capstone P2](P2_component_library.md), [Review R08](R08_review_patterns.md).
- MDN (starting points, not opened this session): [`aspect-ratio`](https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio), [`object-fit`](https://developer.mozilla.org/en-US/docs/Web/CSS/object-fit), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility), [`@media (hover)`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/hover), [`position: sticky`](https://developer.mozilla.org/en-US/docs/Web/CSS/position), [`line-clamp`](https://developer.mozilla.org/en-US/docs/Web/CSS/line-clamp).

---

*Say `next` for Capstone P4 — Data-heavy admin interface (see the roadmap).*
