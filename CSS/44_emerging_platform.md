---
layout: default
title: "Lesson 44 — Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features"
---
# Lesson 44 — Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features

> Module 16 — Modern platform · Lesson 1 of 1 in this module (the module review is R06)
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 43](43_logical_writing_multicol.md) · Next: R06 — Review: Motion, Interaction, Sizing, Modern CSS *(say `next`)*

**Prerequisites:** [Lesson 21](21_overlays_and_top_layer.md) (popover, top layer, first anchor example) and [Lesson 38](38_scroll_and_view_transitions.md) (scroll-driven animation, a feature that changed support tier while this course ran). Builds on [Lesson 19](19_positioning.md) (absolute and fixed positioning), [Lesson 31](31_container_queries.md) (container types), [Lesson 40](40_form_controls.md) (`field-sizing`, `appearance: base-select`) and [Lesson 41](41_sizing_algorithms.md) (`calc-size()`, `interpolate-size` first measured).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright, `getBoundingClientRect()`, `getComputedStyle()`, `getAnimations()`, `matches()` and `CSS.supports()`. The playground in section 7 is one page with a **self-checking console script**: it passes 33/33. It was mutation-tested with 39 deliberate breakages; **three were equivalent at first** (a manual popover changed to auto, an `if(media())` threshold that was still true, and a `@supports` guard placed before the rule it should lose to) and were fixed in the test, so now every mutation makes at least one check fail. Two of my own probes were wrong before they were right: a first interpolation probe set the height inline so the class could never win (0 animations everywhere), and the scene host had zero height so `position-area: bottom` was measured against an empty containing block. Both are in the page's final form. A third error was in this lesson's first draft and was caught while building R06: I had written that `position-area` needs a reset of the popover's `inset` and `margin`. Check 33 measured it and the claim was **wrong for `position-area` and right for `anchor()` offsets**; the text below is corrected. **Outside the page** (real mouse and real keyboard, not repeatable by a script inside the page): hover and focus on `interestfor`, and a real click on a `popovertarget` button. **Chrome only was measured.** Everything about Firefox, Safari and dates is labelled *Reported* with its source, retrieved 2026-11-26.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L19)* What is the containing block of an `absolute` box, and what happens to `top: 50%` inside it?
2. *(L21)* Which attribute makes an element a popover, and which pseudo-class matches it while open?
3. *(L21)* What user-agent `inset` and `margin` does an open popover have?
4. *(L38)* What does `animation-timeline: scroll()` change about an animation?
5. *(L40)* What does `field-sizing: content` do to a textarea?
6. *(L41)* What did `calc-size(auto, size)` give you that plain `height: auto` does not?

(Answers: 1. the padding box of the nearest positioned ancestor (or the initial containing block); the percentage resolves against that box's height · 2. `popover`; `:popover-open` · 3. `inset: 0; margin: auto`, which centres it; (corrected in this lesson) that matters for `anchor()` offsets and not for `position-area` · 4. the progress comes from scroll position, not time · 5. the control grows and shrinks with its content · 6. a value `auto` that can be transitioned and computed with.)

---

## 1. Learning objectives

After this lesson you can:

1. Position a box against another box with `anchor-name`, `position-anchor`, `anchor()`, `anchor-size()` and `position-area`, and predict the coordinates.
2. Explain the 3×3 grid behind `position-area` and the difference between that and `anchor()` offsets.
3. Scope repeated anchor names with `anchor-scope` and say what happens without it.
4. Say which popovers get an implicit anchor, and which do not.
5. Use `position-try-fallbacks`, `@position-try` and `@container anchored(fallback: …)` so an overlay survives the viewport edge.
6. Choose among `popover=auto`, `hint` and `manual`, and describe what `interestfor` adds.
7. Animate to `auto` with `interpolate-size` and `calc-size()` and say who it does not animate.
8. Classify any feature into a **support tier** and a **failure mode**, and pick a progressive-enhancement pattern from the pair.
9. Audit a stylesheet with `emergingReport()`.

---

## 2. Context and motivation

For a decade the answer to "put a menu under this button" was JavaScript: measure the button, measure the menu, check the viewport, set `top` and `left`, listen to scroll and resize. Libraries such as Floating UI exist for it. The platform now has native answers to several such problems: anchor positioning, popovers with light dismiss, animating to `auto`.

Native does not mean usable everywhere. These features sit at different points of the same journey, and the journey moves while you work: three features reached *Baseline newly available* during 2026 alone (anchor positioning in January, `field-sizing` in June, scroll-driven animations in October; sources in 4.10). A senior engineer needs two things: knowing how each feature behaves, and a **repeatable way to decide how to ship it**. This lesson gives both. The decision framework (section 3 and 4.10) is the backbone; the features are the worked examples.

---

## 3. Conceptual explanation (mental model)

**Two questions for every new feature.**

1. **Tier: who has it?** *Widely available* (every core engine for years) · *Newly available* (every core engine, recently) · *Limited* (some engines) · *Experimental* (flag, origin trial or a single vendor's draft). Tiers come from sources, not from your memory, and they have a date.
2. **Failure mode: what does a browser without it show?**
   - **Cosmetic**: the page looks plainer (`corner-shape`, `text-box-trim`).
   - **Degraded**: it still works, differently (an `interpolate-size` height snaps instead of sliding).
   - **Broken**: layout or function is lost (an anchored menu that lands at the page origin, a popover that cannot open).

The pair decides the pattern: tier says *whether* to ship, failure mode says *how much fallback you owe*.

**Anchor positioning mental model.** An absolutely positioned box normally measures itself from its containing block. Anchor positioning adds a second reference: *another element's box*. Two ways to use it:

- **Edges**: `anchor(bottom)` is "the y coordinate of the anchor's bottom edge", usable in `top`, `left`, `bottom`, `right`. You do the arithmetic.
- **Cells**: `position-area` slices the containing block into a 3×3 grid whose middle cell is the anchor, and puts the box in the cells you name. The browser does the arithmetic and the alignment.

**Overlay mental model.** Three independent jobs: *where* (anchor positioning), *when it exists* (popover, `hint`, `interestfor`), *how it appears* (`@starting-style`, transitions from L21 and `interpolate-size`). Keep them separate and each can degrade on its own.

---

## 4. Technical explanation

### 4.1 Edges: `anchor()` and `anchor-size()` (checks 1, 2, 6)

An anchor at (300, 200) sized 100 × 40, a box 80 × 30, `position: absolute`, `position-anchor: --a`:

| Declaration | Box position (measured) |
|---|---|
| `top: anchor(bottom); left: anchor(left)` | (300, 240) |
| `bottom: anchor(top); right: anchor(right)` | (320, 170) |
| `width: anchor-size(width); height: anchor-size(height)` | 100 × 40 |
| `width: calc(anchor-size(width) * 2)` | 200 wide |

`anchor()` is a **length**, so it composes with `calc()`. The name can be implicit (from `position-anchor`) or explicit (`anchor(--a bottom)`), so one box can use two anchors.

### 4.2 Cells: `position-area` (checks 3, 4, 5)

With the same anchor, `inset: auto` and the 80 × 30 box (top-left corner shown):

| `position-area` | Box position |
|---|---|
| `top` | (310, 170): above, centred |
| `bottom` | (310, 240) |
| `left` | (220, 205): left, vertically centred |
| `right` | (400, 205) |
| `top left` | (220, 170) |
| `bottom right` | (400, 240) |
| `center` | (310, 205) |
| `top span-right` | (300, 170): observed at the anchor's left edge, not centred in the wider span (rule not verified) |
| `span-all` | (310, 205), same as `center` for this box |

Logical names follow the box: `block-end` equals `bottom` and `inline-start` equals `left` in horizontal LTR (check 4), and `inline-start` becomes the **right** side under `direction: rtl` (check 5). The default alignment centres the box in its cell, which is why `top` gave x = 310 and not 300.

**Popover reset (check 33, corrected).** A popover has user-agent `inset: 0; margin: auto`. With `position-area: bottom` and that UA rule left alone, Chrome 153 placed the box at (310, 240), exactly as with a reset. With `top: anchor(bottom); left: anchor(left)` and the UA `margin: auto` left alone the box was displaced; adding `inset: auto; margin: 0` gave (300, 240). So the reset matters for **`anchor()` offsets**, not for `position-area`; resetting anyway is harmless defensive style. (The playground scene has `*{margin:0}`, which would hide the UA margin, so check 33 re-declares `margin: auto` to stand in for it.)

### 4.3 `anchor-center` (check 7)

`align-self: anchor-center` centres an offset-positioned box on the anchor along that axis: with `top: 0; bottom: 0; left: anchor(right)` and a 30px box, y = 205 (the anchor's centre 220 minus half 30). Without it the same box sits at y = 0.

### 4.4 Repeated names and `anchor-scope` (check 8)

Give every list item an anchor named `--item` and a box anchored to `--item`. Measured tops of the three boxes:

- without `anchor-scope`: **195, 195, 195**, all three resolve to the **last** anchor with that name;
- with `li { anchor-scope: --item }`: **115, 155, 195**, each box follows its own item's anchor.

This is the single most common surprise when converting a tooltip to a list. The alternative is a unique name per item (`anchor-name: --item-3`, usually via a custom property), which works everywhere anchor positioning works and is more verbose.

### 4.5 Which popovers are implicitly anchored? (checks 9, 10)

- A popover opened by its **invoker** (`popovertarget` button, clicked) has that button as implicit anchor, so `position-area: bottom` works without any `anchor-name`: box at (310, 240) under a button at (300, 200).
- The same popover opened by **`showPopover()`** has no implicit anchor: it stayed at (0, 0).

So scripts that open popovers must set `anchor-name` / `position-anchor` explicitly (or use `showPopover({ source: button })` if your target browsers support it; that option was **not measured** here).

### 4.6 Staying on screen: fallbacks (checks 11–14)

An anchor 20px from the top of the viewport, a fixed 80 × 60 box with `position-area: top`:

| `position-try-fallbacks` | Box position |
|---|---|
| none | (310, 0): the box is held at the viewport edge, **overlapping the anchor** (mechanism not verified) |
| `flip-block` | (310, 60): flipped to below the anchor |
| `--b` with `@position-try --b { position-area: right }` | (400, 10) |

`@container anchored(fallback: flip-block)` (needs `container-type: anchored` on the anchored box) matched when the fallback was in use and not when the box had room (check 14). That lets the **content** change, for example an arrow that points the other way.

### 4.7 Scrolling and visibility (checks 15, 16)

A fixed anchored box followed its anchor inside a scroller: 140 before and 80 after `scrollTop = 60` (check 15). `position-visibility: anchors-visible`, `always` and `no-overflow` parse in Chrome 153; **`anchors-valid`, `anchor-valid` and `anchor-visible` do not** (check 16). In Chrome 159 `anchor-valid` and `anchor-visible` parse (shipped in 157) and `anchors-valid` still does not; Firefox 162 accepts all six. The names have changed in the specification more than once, which is exactly why you gate them.

### 4.8 Popover kinds and `interestfor` (checks 17–19)

Measured stacking (A = `auto`, B = second `auto`, H = `hint`, M = `manual`):

| Step | Result |
|---|---|
| open A, then H | **both open** |
| open B | A **and** H close, B open |
| open H | B and H open |
| open M, then A | M **stays open**, A open |
| open H, then H2 (both `hint`) | H closes, H2 open |

`hint` is the kind for tooltips: it does not close an open menu, but a new hint replaces the old hint. An unknown value of the `popover` attribute reflects as `manual` (check 18).

**Interest invokers** (`interestfor` on a link or button pointing at a popover id): the IDL property `interestForElement`, the selectors `:interest-source` and `:interest-target` and `interest-delay` parse (check 19); the older `interest-show-delay` name does not, and the first Chrome blog on `popover=hint` called the attribute `interesttarget` (the intent to ship names `interestfor`). Outside the page, with a real mouse over a link and no custom delay: closed at 0.1s, **open at 1.3s**, at the anchored position (310, 240), closed again 1.5s after leaving. With `interest-delay: 0s` and keyboard focus (Tab), it opened within 0.4s and both pseudo-classes matched.

### 4.9 `interpolate-size` and `calc-size()` (checks 20–23)

Height transition of 1s linear, content 100px, sampled at 500ms:

| From → to | Setup | Result |
|---|---|---|
| 0 → `auto` | `interpolate-size: allow-keywords` | animates, 50 at the midpoint |
| 0 → `max-content`, 0 → `fit-content` | same | animates, 50 |
| 0 → `auto` | `numeric-only` or default | **no animation**, jumps to 100 |
| 0 → `calc-size(auto, size)` | nothing set | animates, 50 |
| 0 → `calc-size(auto, size + 50px)` | nothing set | 75 (the arithmetic is interpolated) |
| 50px → `auto` | allow-keywords | 75 |
| `auto` → 0 | allow-keywords | 50 |
| `auto` → `max-content` | allow-keywords | **no animation** (two keywords) |

`<details>`: with `::details-content { height: 0; … }`, `details[open]::details-content { height: auto }` and `interpolate-size: allow-keywords` on the host, the details height was mid-way (46px in a probe, between 18 and 118; the check accepts 22 to 114) 300ms into a 1s transition; **without** the property it was 118 at once (check 23, a timing-bounded check).

A **reduced-motion** media query should wrap any opt-in (section 12): an animation to `auto` moves a lot of layout.

### 4.10 Support: tiers and sources (reported, retrieved 2026-11-26)

| Feature | Tier (reported) | Evidence |
|---|---|---|
| Anchor positioning core (`anchor-name`, `position-anchor`, `anchor()`, `position-area`) | **Newly available** | MDN: Baseline newly available since January 2026; Chrome docs list Chrome/Edge 125, Firefox 147, Safari 26 |
| `position-try-fallbacks` | Newly available | MDN: Baseline 2026 newly available. caniuse: Chromium 125–127 partial, 128 on supported; Safari 26.0 on supported |
| `anchor-scope` | Newly available core, **with engine bugs** | OddBird: Chromium 131; WebKit triage bug lists anchor-scope defects |
| `anchor()` across shadow trees | **Mixed** | Adobe's shadow-DOM report advises a fallback library |
| `position-visibility` new values | Newer names, uneven | `anchor-valid`, `anchor-visible`: Chrome 157, Firefox 162, Safari 27; `anchors-valid`: not in Chrome |
| `@container anchored(fallback)` | Limited | Chrome 143 only; no Firefox or Safari |
| `popover` (auto, manual) | see L21 | |
| `popover=hint` | Newly available (2026-12-14) | first in Chrome 133; the compat data of 2026-12-17 lists Chrome 151, Firefox 153, Safari 27.3 |
| Interest invokers (`interestfor`) | **Limited / experimental** | Chrome intent to ship (September 2025); Chrome guidance says to load a polyfill conditionally |
| `interpolate-size`, `calc-size()` | **Limited** | explorer: Limited availability, Chrome 129; MDN: not Baseline, experimental; caniuse: Edge 129+, Firefox and Safari not supported (Firefox through 155, Safari through 26.5) |
| `field-sizing` | Newly available (June 2026) | web.dev: Chrome 123, Firefox 152, Safari 26.2 |
| Scroll-driven animations | Newly available (October 2026) | web.dev: Firefox 159 enables by default |
| `sibling-count()` | Newly available (August 2026) | web-features: Chrome 138, Firefox 154, Safari 26.2; the same versions for `sibling-index()` |
| `if()`, `@function`, `@supports at-rule()` | `if()`, `@function`: Limited. `at-rule()`: Newly available (2026-12-14) | `if()`: Chrome 137, Safari 27.3; `@function`: Chrome 139, Safari 27.3; neither in Firefox. `at-rule()`: Chrome 148, Firefox 157, Safari 27.3 |
| Container scroll-state queries | Limited | caniuse: Chromium 133+, Firefox not supported through 156 |
| `corner-shape` | Limited | Chrome 139, Safari 27.3; no Firefox |
| `::scroll-marker`, `:target-current` | Chrome (Smashing, December 2025) | Chrome 135 only in the compat data of 2026-12-17 |
| `display: grid-lanes` | **Limited** | Safari only (26.4 in BCD, 27.2 in web-features); `CSS.supports('display','grid-lanes')` is false in Chrome 153 (check 25), Chrome 159 and Firefox 162 |

Three notes. First, the tier column is a **reading of other people's tables**; the only thing *measured* is that Chrome 153 parses the syntax (check 25). Second, **parsing is not behaviour**: `CSS.supports` says the engine knows the syntax, not that every case works (the WebKit and Adobe notes above are about behaviour). Third, the same feature appears with different dates in different sources (the Chrome blog gives `anchor-positioning` Chrome 125 in 2024 and MDN gives "Baseline 2026" because Baseline waits for the last core engine).

### 4.11 The decision framework

| | Cosmetic loss | Degraded | Broken |
|---|---|---|---|
| **Widely** | ship | ship | ship |
| **Newly** | ship | ship with a fallback you tested | ship with `@supports` and a tested fallback; check your analytics |
| **Limited** | ship as enhancement | ship as enhancement with base behaviour defined | library or polyfill, or do not ship |
| **Experimental** | do not ship (demos only) | do not ship | do not ship |

*This matrix is engineering judgment, not a standard.* Your audience's browser share can move any cell.

### 4.12 Patterns, from simplest to heaviest (checks 24, 27)

1. **Cascade fallback**: an unknown value is dropped, so write the old declaration first and the new one after it (L02, L04). Works for properties and values, **not** for at-rules and selectors.
2. **`@supports (property: value)`** (`@supports (position-area: top) { … }`). Also `not`, `selector()` and `at-rule(@function)`: the last parsed in Chrome 153 and selected the right branch (check 24). A failing guard never applies, so the base rule is the fallback (check 27, with the guard placed **after** the base rule on purpose).
3. **`if(supports(...))`**, inline per value; Chrome-first.
4. **JS gate**: `CSS.supports(...)` decides whether to run the measuring code.
5. **Polyfill or library**: OddBird publishes an anchor positioning polyfill; its README (version 0.9.0, read in a search snippet only) lists unsupported items including `anchor-center`, `position-visibility` and dynamically added or removed anchors, and the OddBird post says the polyfill does not support partial polyfilling. Chrome's guidance for hover cards says to load the `interestfor` polyfill conditionally.

### 4.13 Computed, not just parsed (check 26)

`width: calc(sibling-index() * 10px)` gave 10, 20, 30 for three list items, and `if(media(width > 100px): 70px; else: 20px)` gave 70 at a 1200px viewport. These are the kind of values you can only trust after measuring.

### 4.14 Source classification

| Claim | Class | Basis |
|---|---|---|
| Edge, cell, size and center geometry of anchor positioning | Standard (CSS Anchor Positioning, Working Draft retrieved in a search result) | measured in the page |
| `anchor-scope` behaviour | Standard | measured in the page |
| Implicit anchor from the invoker, none from `showPopover()` | **Implementation behavior, not researched in the spec** | measured in Chrome |
| Fallback results and the clamped no-fallback case | Standard for flip and custom options; clamp **mechanism not verified** | measured in Chrome |
| `@container anchored(fallback)` | Standard draft, Chrome 143 | measured in Chrome |
| `position-visibility` new names | Newer names, uneven support | measured: none in Chrome 153; two of three in Chrome 159; all in Firefox 162 |
| Popover UA reset needed for `anchor()` offsets, not for `position-area` | Implementation behaviour | measured in Chrome 153 (check 33) |
| Popover `auto`/`hint`/`manual` stacking | Standard (HTML) for auto/manual; `hint` Chrome 133 | measured in the page |
| `interestfor` behaviour and delays | **Experimental / Chrome** | measured outside the page, real mouse and keyboard |
| `interpolate-size` and `calc-size()` interpolation | Standard (CSS Values 5) | measured in the page |
| `details::details-content` animation | Implementation behaviour | measured, timing-bounded |
| Support tiers and dates | **Reported** | MDN, caniuse, web-features explorer, web.dev, Chrome blog |
| `grid-lanes` support | Limited | measured false in Chrome 153, 159 and Firefox 162; Safari from compat data |
| Firefox and Safari behaviour | **Not measured** | |
| The decision matrix | **Engineering judgment** | |

---

## 5. Syntax and examples

```css
/* Progressive anchored tooltip: base = static, enhancement = anchored */
.tip { position: absolute; inset-block-start: 100%; inset-inline-start: 0; }   /* works everywhere */

@supports (position-area: top) {
  .has-tip   { anchor-name: --tip; }                 /* give each its own name, or anchor-scope */
  .tip       { position: fixed; inset: auto; margin: 0;
               position-anchor: --tip; position-area: top;
               position-try-fallbacks: flip-block; }
}

/* Popover kinds */
<div popover>menu</div>             /* auto: light dismiss, one open at a time */
<div popover=hint>tooltip</div>     /* hint: may coexist with an auto popover */
<div popover=manual>toast</div>     /* manual: you close it */

/* Animate to auto, opted in, only for people who allow motion */
@media (prefers-reduced-motion: no-preference) { :root { interpolate-size: allow-keywords; } }
.panel { height: 0; overflow: clip; transition: height .3s; }
.panel.open { height: auto; }
/* or per use: height: calc-size(auto, size) */

/* Detecting at-rules */
@supports at-rule(@function) { /* … */ }
```

---

## 6. Step-by-step behavior: `<button popovertarget=m>` with `#m { position-area: bottom }`

1. The button is clicked; the invoker activation opens `#m` into the top layer.
2. The popover is given the button as its **implicit anchor** (not when opened by script).
3. With `position-area` the UA `inset: 0; margin: auto` does not stop the placement (check 33); with `anchor()` offsets it does, so those need `inset: auto; margin: 0`.
4. Layout builds the 3×3 grid around the button; `bottom` selects the bottom-centre cell; the box is aligned to the cell's centre.
5. If the box overflows its containing block, the listed fallbacks are tried in order; the first that fits is used.
6. On scroll, the box is moved with the anchor (check 15); `position-visibility` may hide it.
7. If a container query `anchored(fallback: …)` matches, its content restyles.

---

## 7. Visual demonstration: the playground and the audit

Save as `emerging-playground.html` and open it. It prints PASS/FAIL per check and `33 / 33` at the end. It runs everything in a hidden shadow-root scene at the viewport origin (the scene host is 600 × 800 so the containing block is real), then calls `emergingReport()` on a naive and a guarded stylesheet.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L44 anchor positioning, popover, interpolate-size and support tiers playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: every check builds a scene in a shadow root, measures it, and removes it.</p>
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
  const R = (n) => Math.round(n * 10) / 10;
  const xy = (e) => { const r = e.getBoundingClientRect(); return [R(r.left), R(r.top)]; };
  const box = (e) => { const r = e.getBoundingClientRect(); return [R(r.left), R(r.top), R(r.width), R(r.height)]; };
  const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  const raf2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // One scenario = one shadow root at the viewport origin, removed afterwards. Page is in standards mode.
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;height:800px;font:16px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const ascene = async (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;height:800px;font:16px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = await fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };

  // The audit works on CSS text so it can be pointed at any stylesheet.
  const emergingReport = (css) => {
    const stripped = css.replace(/@supports[^{]*\{([^{}]*\{[^{}]*\})*[^{}]*\}/g, (m) => '/*guarded*/');
    const guarded = (css.match(/@supports/g) || []).length;
    const anchorUse = (s) => (s.match(/(position-area|anchor-name|position-anchor)\s*:|anchor(-size)?\(/g) || []).length;
    const popAnchored = /\[popover\][^{]*\{[^}]*(position-area|position-anchor)/.test(css) || /popover[^{]*\{[^}]*position-area/.test(css);
    return {
      guardedBlocks: guarded,
      unguardedAnchorUse: anchorUse(stripped),
      anchoredPopoverWithoutReset: popAnchored && !/(inset\s*:\s*auto|margin\s*:\s*0)/.test(css),
      interpolateWithoutReducedMotion: /interpolate-size\s*:\s*allow-keywords/.test(css) && !/prefers-reduced-motion/.test(css),
      anchorWithoutFallbacks: anchorUse(css) > 0 && !/position-try(-fallbacks)?\s*:/.test(css),
    };
  };
  window.emergingReport = emergingReport;

  (async () => {
    const BASE = '#a{position:absolute;left:300px;top:200px;width:100px;height:40px;anchor-name:--a}#t{position:absolute;position-anchor:--a;width:80px;height:30px}';
    const AT = (css) => scene(BASE + css, '<div id=a></div><div id=t></div>', (r, g) => box(g('t')));

    // 1-2: anchor() function
    check('1 anchor() edges: top:anchor(bottom) left:anchor(left) puts the box under the anchor start', eq(AT('#t{top:anchor(bottom);left:anchor(left)}'), [300, 240, 80, 30]), AT('#t{top:anchor(bottom);left:anchor(left)}'));
    check('2 anchor() works from the far side too: bottom:anchor(top) right:anchor(right)', eq(AT('#t{bottom:anchor(top);right:anchor(right)}'), [320, 170, 80, 30]));

    // 3: position-area 3x3 grid
    const PA = (v) => AT(`#t{inset:auto;position-area:${v}}`).slice(0, 2);
    const grid = { top: PA('top'), bottom: PA('bottom'), left: PA('left'), right: PA('right'), tl: PA('top left'), br: PA('bottom right'), center: PA('center'), tsr: PA('top span-right'), all: PA('span-all') };
    check('3 position-area picks cells of a 3x3 grid around the anchor', eq(grid, { top: [310, 170], bottom: [310, 240], left: [220, 205], right: [400, 205], tl: [220, 170], br: [400, 240], center: [310, 205], tsr: [300, 170], all: [310, 205] }), grid);
    check('4 logical position-area names map to physical ones in horizontal ltr', eq([PA('block-end'), PA('inline-start')], [[310, 240], [220, 205]]));
    const rtl = scene('#w{direction:rtl;position:absolute;left:0;top:0;width:600px}' + BASE + '#t{inset:auto;position-area:inline-start}', '<div id=w><div id=a></div><div id=t></div></div>', (r, g) => xy(g('t')));
    check('5 inline-start flips to the right of the anchor under direction:rtl', eq(rtl, [400, 205]), rtl);

    // 6: anchor-size
    const as1 = AT('#t{top:anchor(bottom);left:anchor(left);width:anchor-size(width);height:anchor-size(height)}');
    const as2 = AT('#t{top:anchor(bottom);left:anchor(left);width:calc(anchor-size(width) * 2)}');
    check('6 anchor-size() copies and scales the anchor size', eq([as1, as2], [[300, 240, 100, 40], [300, 240, 200, 30]]), [as1, as2]);

    // 7: anchor-center
    const ac = scene(BASE + '#t{top:0;bottom:0;left:anchor(right);right:auto;align-self:anchor-center}', '<div id=a></div><div id=t></div>', (r, g) => xy(g('t')));
    const ac0 = scene(BASE + '#t{top:0;bottom:0;left:anchor(right);right:auto}', '<div id=a></div><div id=t></div>', (r, g) => xy(g('t')));
    check('7 align-self:anchor-center centres on the anchor; without it the box sits at the top', eq([ac, ac0], [[400, 205], [400, 0]]), [ac, ac0]);

    // 8: anchor-scope
    const LIS = [0, 1, 2].map((i) => `<li style="height:30px;width:100px;margin:10px"><b class=an id=a${i}>x</b><i class=tt id=t${i}></i></li>`).join('');
    const LC = 'ul{list-style:none;padding:0;position:relative;top:100px;left:50px}.an{anchor-name:--item;display:inline-block;width:40px;height:20px}.tt{position:absolute;position-anchor:--item;position-area:right;width:20px;height:10px;display:block}';
    const tops = (extra) => scene(LC + extra, `<ul>${LIS}</ul>`, (r, g) => [0, 1, 2].map((i) => R(g('t' + i).getBoundingClientRect().top)));
    const unscoped = tops(''), scoped = tops('li{anchor-scope:--item}');
    check('8 repeated anchor names all resolve to the last anchor unless anchor-scope limits them', eq([unscoped, scoped], [[195, 195, 195], [115, 155, 195]]), [unscoped, scoped]);

    // 9-10: implicit anchor of popovertarget
    const POP = '#a{position:absolute;left:300px;top:200px;width:100px;height:40px}#t{inset:auto;margin:0;width:80px;height:30px;position-area:bottom}';
    const viaClick = await ascene(POP, '<button id=a popovertarget=t>b</button><div id=t popover>t</div>', async (r, g) => { g('a').click(); await raf2(); return [g('t').matches(':popover-open'), xy(g('t'))]; });
    const viaScript = await ascene(POP, '<button id=a popovertarget=t>b</button><div id=t popover>t</div>', async (r, g) => { g('t').showPopover(); await raf2(); return [g('t').matches(':popover-open'), xy(g('t'))]; });
    check('9 a popover opened through its popovertarget invoker is implicitly anchored to it', eq(viaClick, [true, [310, 240]]), viaClick);
    check('10 the same popover opened with showPopover() has no implicit anchor and stays at the origin', eq(viaScript, [true, [0, 0]]), viaScript);

    // 11-13: try fallbacks
    const FL = '#a{position:absolute;left:300px;top:20px;width:100px;height:40px;anchor-name:--a}#t{position:fixed;position-anchor:--a;inset:auto;width:80px;height:60px;position-area:top}';
    const FT = (extra, inner = '') => scene(FL + extra, `<div id=a></div><div id=t>${inner}</div>`, (r, g) => xy(g('t')));
    const noflip = FT(''), flip = FT('#t{position-try-fallbacks:flip-block}'), custom = FT('#t{position-try-fallbacks:--b}@position-try --b{position-area:right}');
    check('11 with no fallback an overflowing top placement stays clamped to the viewport edge', eq(noflip, [310, 0]), noflip);
    check('12 flip-block moves the box below the anchor when the top cell is too small', eq(flip, [310, 60]), flip);
    check('13 a custom @position-try option is applied as a fallback', eq(custom, [400, 10]), custom);
    const aq = (top) => scene(FL.replace('top:20px', `top:${top}px`) + '#t{position-try-fallbacks:flip-block;container-type:anchored}#c{background:red}@container anchored(fallback:flip-block){#c{background:rgb(0,128,0)}}', '<div id=a></div><div id=t><i id=c>x</i></div>', (r, g) => getComputedStyle(g('c')).backgroundColor);
    check('14 @container anchored(fallback: …) matches only when that fallback was chosen', eq([aq(20), aq(300)], ['rgb(0, 128, 0)', 'rgb(255, 0, 0)']), [aq(20), aq(300)]);

    // 15: scrolling anchor
    const sc = await ascene('#s{position:absolute;left:0;top:0;width:300px;height:200px;overflow:auto}#a{position:absolute;left:50px;top:100px;width:100px;height:40px;anchor-name:--a}#t{position:fixed;inset:auto;width:80px;height:30px;position-anchor:--a;position-area:bottom}', '<div id=s><div id=a></div><div style="height:1000px"></div></div><div id=t></div>', async (r, g) => { const a = xy(g('t')); g('s').scrollTop = 60; await raf2(); return [a, xy(g('t'))]; });
    check('16 a fixed anchored box follows its anchor while the scroller scrolls', eq(sc, [[60, 140], [60, 80]]), sc);

    // 17: position-visibility values in this build
    const pv = ['anchors-visible', 'always', 'no-overflow', 'anchors-valid', 'anchor-valid', 'anchor-visible'].map((v) => CSS.supports('position-visibility', v));
    check('17 position-visibility: anchors-visible/always/no-overflow parse; the last three depend on the version (all false in Chrome 153)', eq(pv.slice(0, 3), [true, true, true]), pv);

    // 18-19: popover hint
    const pop = await ascene('', '<div id=A popover>A</div><div id=B popover>B</div><div id=H popover=hint>H</div><div id=M popover=manual>M</div><div id=H2 popover=hint>H2</div>', async (r, g) => {
      const o = (i) => g(i).matches(':popover-open'); const log = [];
      g('A').showPopover(); g('H').showPopover(); log.push([o('A'), o('H')]);
      g('B').showPopover(); log.push([o('A'), o('B'), o('H')]);
      g('H').showPopover(); log.push([o('B'), o('H')]);
      g('M').showPopover(); g('A').showPopover(); log.push([o('B'), o('A'), o('M')]);
      g('H').showPopover(); g('H2').showPopover(); log.push([o('A'), o('H'), o('H2')]);
      return log; });
    check('18 a hint opens beside an auto popover; a new auto closes both; manual survives; a second hint replaces the first', eq(pop, [[true, true], [false, true, false], [true, true], [false, true, true], [true, false, true]]), pop);
    const pv2 = scene('', '<div id=h popover=hint></div><div id=x popover=bogus></div>', (r, g) => [g('h').popover, g('x').popover]);
    check('19 popover=hint is a recognised value in this build; an unknown value falls back to manual', eq(pv2, ['hint', 'manual']), pv2);

    // 20: interest invokers surface
    const iv = { idl: 'interestForElement' in HTMLAnchorElement.prototype, src: CSS.supports('selector(:interest-source)'), tgt: CSS.supports('selector(:interest-target)'), delay: CSS.supports('interest-delay', '0.2s'), old: CSS.supports('interest-show-delay', '0.2s') };
    check('20 interestfor surface exists (IDL, :interest-source/:interest-target, interest-delay); the old interest-show-delay does not', eq(iv, { idl: true, src: true, tgt: true, delay: true, old: false }), iv);

    // 21-22: interpolate-size
    const tr = (css, from, to) => scene(`#a{overflow:clip;height:${from};transition:height 1s linear;${css}}#a.o{height:${to}}`, '<div id=a><div style="height:100px"></div></div>', (r, g) => {
      const a = g('a'); a.getBoundingClientRect(); a.classList.add('o'); a.getBoundingClientRect();
      const an = a.getAnimations(); if (!an.length) return { n: 0, h: R(a.getBoundingClientRect().height) };
      an[0].pause(); an[0].currentTime = 500; return { n: an.length, mid: R(a.getBoundingClientRect().height) }; });
    const AK = 'interpolate-size:allow-keywords';
    const T = { allow: tr(AK, '0', 'auto'), numeric: tr('interpolate-size:numeric-only', '0', 'auto'), dflt: tr('', '0', 'auto'), maxc: tr(AK, '0', 'max-content'), fit: tr(AK, '0', 'fit-content'), from50: tr(AK, '50px', 'auto'), toZero: tr(AK, 'auto', '0'), kwkw: tr(AK, 'auto', 'max-content') };
    check('21 allow-keywords animates 0 to auto/max-content/fit-content; numeric-only and the default jump', eq([T.allow, T.maxc, T.fit, T.numeric, T.dflt], [{ n: 1, mid: 50 }, { n: 1, mid: 50 }, { n: 1, mid: 50 }, { n: 0, h: 100 }, { n: 0, h: 100 }]), T);
    check('22 from 50px to auto passes 75; auto to 0 passes 50; keyword to keyword never animates', eq([T.from50, T.toZero, T.kwkw], [{ n: 1, mid: 75 }, { n: 1, mid: 50 }, { n: 0, h: 100 }]), [T.from50, T.toZero, T.kwkw]);
    const cs1 = tr('', '0', 'calc-size(auto, size)'), cs2 = tr('', '0', 'calc-size(auto, size + 50px)');
    check('23 calc-size() animates on its own (no interpolate-size) and keeps its arithmetic: size+50 passes 75', eq([cs1, cs2], [{ n: 1, mid: 50 }, { n: 1, mid: 75 }]), [cs1, cs2]);

    // 24: details-content with and without interpolate-size
    const det = async (root) => ascene(`${root}details::details-content{height:0;overflow:clip;transition:height 1s linear,content-visibility 1s allow-discrete}details[open]::details-content{height:auto}`, '<details id=d><summary>s</summary><div style="height:100px">c</div></details>', async (r, g) => { const d = g('d'); const h = () => R(d.getBoundingClientRect().height); const c = h(); d.open = true; h(); await settle(300); const mid = h(); return { closed: c, mid }; });
    const dOn = await det(':host{interpolate-size:allow-keywords}'), dOff = await det('');
    check('24 details::details-content animates open only when interpolate-size allows keywords', dOn.mid > dOn.closed + 3 && dOn.mid < 115 && dOff.mid === 118, { dOn, dOff });

    // 25-27: @supports patterns and detection
    const sup = await ascene('.x{width:100px}@supports (position-area: top){.x{width:200px}}@supports not (position-area: top){.x{width:300px}}@supports at-rule(@function){.y{width:150px}}@supports at-rule(@nonsense){.y{width:250px}}', '<div class=x id=x></div><div class=y id=y></div>', async (r, g) => [g('x').getBoundingClientRect().width, g('y').getBoundingClientRect().width]);
    check('25 @supports property, not(), and at-rule() queries select the expected branch', eq(sup, [200, 150]), sup);
    const D = { anchor: CSS.supports('top', 'anchor(bottom)'), area: CSS.supports('position-area', 'top'), tryf: CSS.supports('position-try-fallbacks', 'flip-block'), interp: CSS.supports('interpolate-size', 'allow-keywords'), calcsize: CSS.supports('width', 'calc-size(auto, size)'), anchored: CSS.supports('container-type', 'anchored'), sibling: CSS.supports('order', 'sibling-index()'), iffn: CSS.supports('width', 'if(media(width > 1px): 1px; else: 2px)'), corner: CSS.supports('corner-shape', 'squircle'), scrollstate: CSS.supports('container-type', 'scroll-state'), marker: CSS.supports('selector(::scroll-marker)'), current: CSS.supports('selector(:target-current)'), contrast: CSS.supports('color', 'contrast-color(red)'), trim: CSS.supports('text-box-trim', 'trim-both'), fieldsizing: CSS.supports('field-sizing', 'content'), fn: CSS.supports('at-rule(@function)'), scope: CSS.supports('at-rule(@scope)'), random: CSS.supports('width', 'random(1px, 2px)'), lanes: CSS.supports('display', 'grid-lanes'), mixin: CSS.supports('at-rule(@mixin)') };
    window.DETECT = D;
    check('26 detection map: the 17 features of this lesson parse; random(), grid-lanes and @mixin depend on the version (all false in Chrome 153)', Object.entries(D).every(([k, v]) => v || ['random', 'lanes', 'mixin'].includes(k)), D);
    const si = scene('li{display:block;height:10px;width:calc(sibling-index() * 10px)}', '<ul style="list-style:none;padding:0"><li id=l1></li><li id=l2></li><li id=l3></li></ul>', (r, g) => [1, 2, 3].map((i) => g('l' + i).getBoundingClientRect().width));
    const ifw = scene('#i{height:10px;width:if(media(width > 100px): 70px; else: 20px)}', '<div id=i></div>', (r, g) => g('i').getBoundingClientRect().width);
    check('27 sibling-index() and if(media()) compute real values, not just parse', eq([si, ifw], [[10, 20, 30], 70]), [si, ifw]);

    // 28: guard falls through when unsupported (a fake feature stands in for an old browser)
    const fb = scene('.x{width:100px}@supports (anchor-name: --a){.x{width:200px}}@supports (position-area: nonsense-value){.x{width:300px}}', '<div class=x id=x></div>', (r, g) => g('x').getBoundingClientRect().width);
    check('28 a guarded override never applies when the guard fails, so the base rule is the fallback', fb === 200, fb);

    // 29-33: the audit
    const GOOD = '@supports (position-area: top){[popover]{inset:auto;margin:0;position-area:bottom;position-try-fallbacks:flip-block}.tip{anchor-name:--a}}@media (prefers-reduced-motion:no-preference){:root{interpolate-size:allow-keywords}}';
    const BAD = '[popover]{position-area:bottom}.tip{anchor-name:--a;top:anchor(bottom)}:root{interpolate-size:allow-keywords}';
    const rg = emergingReport(GOOD), rb = emergingReport(BAD);
    check('29 audit: a guarded, reset, fallback-equipped sheet is clean', rg.unguardedAnchorUse === 0 && !rg.anchoredPopoverWithoutReset && !rg.interpolateWithoutReducedMotion && !rg.anchorWithoutFallbacks && rg.guardedBlocks === 1, rg);
    check('30 audit: counts unguarded anchor use in a naive sheet', rb.unguardedAnchorUse === 3, rb);
    check('31 audit: flags an anchored popover with no inset/margin reset', rb.anchoredPopoverWithoutReset === true && rg.anchoredPopoverWithoutReset === false);
    check('32 audit: flags interpolate-size without a reduced-motion guard', rb.interpolateWithoutReducedMotion === true && rg.interpolateWithoutReducedMotion === false);
    check('33 audit: flags anchor use without any position-try fallback', rb.anchorWithoutFallbacks === true && rg.anchorWithoutFallbacks === false);

    // 33: what the UA popover rules (inset:0, margin:auto; the scene's *{margin:0} would hide them, so margin:auto is re-declared) do to each placement method
    const popAt = (css) => ascene(BASE + '#t{position:fixed;margin:auto}' + css, '<div id=a></div><div id=t popover></div>', async (r, g) => { g('t').showPopover(); await raf2(); return xy(g('t')); });
    const paUA = await popAt('#t{position-area:bottom}'), offUA = await popAt('#t{top:anchor(bottom);left:anchor(left)}'), offReset = await popAt('#t{inset:auto;margin:0;top:anchor(bottom);left:anchor(left)}');
    check('33 with the UA popover reset left alone, position-area still lands correctly, anchor() offsets do not, and a reset repairs them', eq(paUA, [310, 240]) && !eq(offUA, [300, 240]) && eq(offReset, [300, 240]), { paUA, offUA, offReset });

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })().catch((e) => { document.getElementById('sum').textContent = `error ${e.message}`; console.error(e); });
</script>
```

How to use it: change `position-area: top` in the fallback scene to `bottom` and predict whether the box still needs a fallback; try `interpolate-size: numeric-only` on the `<details>` host and watch check 23 fail. Run `emergingReport('...')` on your own stylesheet text. The audit is a regular-expression heuristic over text: it removes simple `@supports` blocks, counts the anchor-related declarations left, and misses anchors set from JavaScript or inside deeply nested at-rules.

---

## 8. Real-world applications

- **Tooltips and hover cards**: `popover=hint` plus `interestfor` plus `position-area: top` with `flip-block`; gate with `@supports` and keep a JS hover handler as the base.
- **Dropdown menus and comboboxes**: `popover` plus anchor positioning, with `position-anchor` set explicitly when opened by script.
- **Accordions and disclosure widgets**: `interpolate-size` or `calc-size()` on `details::details-content`.
- **Data tables with row-action menus**: one popover, anchored to whichever row button opened it (invoker gives the anchor).
- **Design-system release notes**: a support-tier table with a date (section 4.10) in each component's documentation.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| Native anchor positioning | no JS measuring; follows scroll; handles flip | newly available only; engine bugs in `anchor-scope` and shadow DOM |
| Floating UI / Popper | works in every browser; middleware (shift, arrow, size) | JS and layout reads; extra bytes |
| `position: absolute` under a `position: relative` parent | universal | no flip, no top layer, clipped by overflow |
| Native `popover` without anchoring | light dismiss, focus, top layer | position is up to you |
| `interpolate-size` | tiny CSS | Chromium only; layout animation |
| `grid-template-rows: 0fr → 1fr` | see L26; support not rechecked here | extra wrapper, different semantics |
| JS measuring `scrollHeight` | universal | forced layout, timing code |

---

## 10. Common mistakes and misconceptions

1. **Forgetting `inset: auto; margin: 0` on a popover placed with `anchor()` offsets**: the UA margin displaces it (check 33). For `position-area` it is not needed in Chrome 153.
2. **Reusing an anchor name in a list without `anchor-scope`**: every box sticks to the last item (check 8).
3. **Opening with `showPopover()` and expecting the button anchor** (check 10).
4. **Believing `CSS.supports` proves a feature works** (parsing is not behaviour; 4.10).
5. **Treating "Baseline newly available" as "safe for everyone"**: it means every core engine's *latest* versions have it; your users may not be on the latest.
6. **Copying a tier from a blog post without a date**: two lessons in this course changed status within months.
7. **Using `position-visibility` new names unguarded**: Chrome 153 drops the declaration, and 159 still drops `anchors-valid` (4.7).
8. **Expecting `interpolate-size` to animate keyword to keyword** (check 21: no).
9. **Putting a `@supports` guard before the rule it must override**: the later base rule wins at equal specificity; the guard belongs after (check 27).
10. **Assuming Firefox and Safari behave like Chrome** because they are listed as supporting: the sources list engine bugs.

---

## 11. Debugging techniques

- If the box is at (0, 0): no anchor resolved. Check `position-anchor`, the name spelling (`--` prefix), scope, and how the popover was opened.
- If an `anchor()`-offset popover is displaced: the UA `margin: auto` is still there (check 33).
- If it is on the wrong item in a list: scope (check 8).
- `getComputedStyle(el).positionArea` and `CSS.supports()` in the console tell you whether the engine parsed it.
- For a transition that does not run: `el.getAnimations()` after one forced style flush; zero animations means the value pair is not interpolable (check 21).
- Run `emergingReport()` on the stylesheet before code review.

---

## 12. Best practices

1. Write the **base experience first**, then enhance inside `@supports`.
2. Put a **date and source** next to every tier claim you document.
3. Give each anchored box a **fallback** (`flip-block`, `flip-inline`) and test at the viewport edge.
4. Set `inset: auto; margin: 0` on popovers placed with `anchor()` offsets; with `position-area` it is optional.
5. Opt into `interpolate-size` under `prefers-reduced-motion: no-preference`.
6. Prefer **unique anchor names** or `anchor-scope` in repeated components.
7. For script-opened popovers, set the anchor explicitly.
8. Gate Limited and Experimental features, and run a polyfill only if its README limits are acceptable.
9. Re-check support when you upgrade your browser targets, not only at feature time.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153 (each is a case in the playground, except E8's numbers, which are from a probe outside the page).

**E1.** Anchor at (300, 200) 100 × 40; box 80 × 30 with `position-area: left`. Where is the box's top-left corner?
<details markdown="1"><summary>Answer</summary>(220, 205).</details>

**E2.** Same anchor, `position-area: top span-right`. Why x = 300 and not 310?
<details markdown="1"><summary>Answer</summary>Observed: with the span, the box starts at the anchor's left edge instead of being centred in the single cell. I measured it; I did not look up the alignment rule that produces it.</details>

**E3.** Three list items each have an anchor `--item` and a box anchored to `--item`. All three boxes are at the third item. Fix?
<details markdown="1"><summary>Answer</summary>`li { anchor-scope: --item }` (tops go from 195, 195, 195 to 115, 155, 195), or unique names.</details>

**E4.** A popover is opened with `el.showPopover()` and styled `position-area: bottom`. Where does it appear?
<details markdown="1"><summary>Answer</summary>At the origin (0, 0) unless an anchor is set explicitly; the implicit anchor comes from an invoker.</details>

**E5.** `height: 0` to `height: auto` with `transition: height 1s linear` and no `interpolate-size`. How many animations are created?
<details markdown="1"><summary>Answer</summary>None; the height jumps to the content height.</details>

**E6.** Same transition to `calc-size(auto, size + 50px)` with no `interpolate-size`, sampled at 500ms. Height?
<details markdown="1"><summary>Answer</summary>75 (content 100 + 50 = 150, half of it).</details>

**E7.** An auto popover and a hint are open; a second auto popover opens. What is left open?
<details markdown="1"><summary>Answer</summary>Only the second auto popover; hint and first auto close.</details>

**E8.** Hover a `interestfor` link with default delays and read the popover state at 0.1s and 1.3s.
<details markdown="1"><summary>Answer</summary>Closed, then open (outside the page).</details>

**E9 (design).** Choose a tier, failure mode and pattern for: (a) `corner-shape`, (b) anchored account menu, (c) `interpolate-size` on a FAQ accordion.
<details markdown="1"><summary>Suggested answer (judgment)</summary>(a) Experimental, cosmetic: ship only as enhancement behind `@supports`. (b) Newly, broken without it: `@supports` plus a base absolute layout, flip fallbacks, tested at the edge. (c) Limited, degraded: opt in under reduced-motion, snaps elsewhere.</details>

**E10 (audit).** Run `emergingReport()` on a sheet with an unguarded `position-area` popover rule. What do you expect?
<details markdown="1"><summary>Answer</summary>`unguardedAnchorUse` greater than 0, `anchoredPopoverWithoutReset: true` (a defensive flag: the reset is only required for `anchor()` offsets, check 33), and `anchorWithoutFallbacks: true` if no `position-try` is present.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. Name the two ways to position against an anchor and one benefit of each.
2. Why do three tooltips land on the last item without `anchor-scope`?
3. Which popover kind may coexist with an open menu?
4. Which transitions does `interpolate-size: allow-keywords` not animate?
5. What is the difference between a tier and a failure mode?
6. Why is `CSS.supports()` not a proof of behaviour?
7. Where must a `@supports` guard sit relative to the base rule?
8. What opens a popover with an implicit anchor?

---

## 15. Interview preparation

1. *How would you ship a tooltip with anchor positioning today?* Base layout first, `@supports (position-area: top)` enhancement, `position-try-fallbacks`, explicit anchor for scripted opening, polyfill or library if your audience requires it, with a documented tier and date.
2. *Why not just use JS positioning?* Native positioning follows scroll without layout reads and handles flipping; the cost is support tiers and engine bugs. A library is still reasonable for older targets.
3. *What does Baseline "newly available" mean and not mean?* Latest versions of all core engines; not older installs.
4. *How do you animate to `auto`?* `interpolate-size: allow-keywords` or `calc-size()`, or the `grid-template-rows` trick for wider support.
5. *Anchor with a list of items?* `anchor-scope` or unique names.
6. *How do you decide whether to adopt a new CSS feature?* Tier plus failure mode plus audience data, with a tested fallback.

---

## 16. Key takeaways

- Two ways to anchor: `anchor()` edges (lengths) and `position-area` cells (3×3).
- Repeated names resolve to the **last** anchor unless scoped.
- Only invoker-opened popovers have an implicit anchor.
- Fallbacks (`flip-block`, `@position-try`) and `anchored(fallback)` keep overlays on screen.
- `hint` popovers coexist with `auto`; `manual` ignores light dismiss.
- `interpolate-size` and `calc-size()` animate length ↔ keyword, not keyword ↔ keyword.
- A feature is a **tier** (who has it) plus a **failure mode** (what the others see); the pair picks the pattern.
- Parsing is not behaviour; tiers are reported, dated, and change.

---

## 17. References

- Specifications: [CSS Anchor Positioning](https://www.w3.org/TR/css-anchor-position-1/), [HTML Popover API](https://html.spec.whatwg.org/multipage/popover.html), [Interest invokers explainer](https://open-ui.org/components/interest-invokers.explainer/)
- MDN: [`anchor-name`](https://developer.mozilla.org/en-US/docs/Web/CSS/anchor-name), [`position-try-fallbacks`](https://developer.mozilla.org/en-US/docs/Web/CSS/position-try-fallbacks), [Fallback options and conditional hiding](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning/Try_options_hiding), [`interpolate-size`](https://developer.mozilla.org/docs/Web/CSS/Reference/Properties/interpolate-size)
- Chrome: [The CSS anchor positioning API](https://developer.chrome.com/docs/css-ui/anchor-positioning-api), [Popover = hint](https://developer.chrome.com/blog/popover-hint), [Animate to height: auto](https://developer.chrome.com/docs/css-ui/animate-to-height-auto), [What's new in web UI (I/O 2026)](https://developer.chrome.com/blog/new-in-web-ui-io26), [Build an interactive hovercard](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/hovercard)
- web.dev: [New to the web platform in June 2026](https://web.dev/blog/web-platform-06-2026), [in October 2026](https://web.dev/blog/web-platform-10-2026), [in December 2025](https://web.dev/blog/web-platform-12-2025), [Baseline digest, August 2026](https://web.dev/blog/baseline-digest-aug-2026)
- Support: [caniuse: `position-try-fallbacks`](https://caniuse.com/mdn-css_properties_position-try-fallbacks), [caniuse: `interpolate-size`](https://caniuse.com/wf-interpolate-size), [explorer: `interpolate-size`](https://web-platform-dx.github.io/web-features-explorer/features/interpolate-size), [caniuse: scroll-state queries](https://caniuse.com/wf-container-scroll-state-queries)
- Polyfills and reports: [OddBird anchor positioning polyfill](https://cdn.jsdelivr.net/npm/@oddbird/css-anchor-positioning@0.9.0/README.md), [WebKit bug 289743](https://bugs.webkit.org/show_bug.cgi?id=289743), [Adobe shadow-DOM report](https://shadow-dom-css.adobe.com/features/anchor-positioning)
- In this course: [Lesson 21](21_overlays_and_top_layer.md), [Lesson 38](38_scroll_and_view_transitions.md), [Lesson 40](40_form_controls.md), [Lesson 41](41_sizing_algorithms.md), [Lesson 43](43_logical_writing_multicol.md)

*Say `next` for R06 — Review: Motion, Interaction, Sizing, Modern CSS.*
