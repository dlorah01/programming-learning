---
layout: default
title: "Lesson 50 — CSS Delivery and Loading Performance"
---
{% raw %}

# Lesson 50 — CSS Delivery and Loading Performance

> Module 19 — Performance · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 49](49_rendering_in_devtools.md) · Next: Lesson 51 — Rendering Performance, Containment, `content-visibility` *(say `next`)*

**Prerequisites:** [Lesson 49](49_rendering_in_devtools.md) (required: you can read what the browser did and observe it from the page) and [Lesson 47](47_parsing_dom_cssom_style.md) (what blocks what, and the blocking table this lesson extends). Relevant: [Lesson 14](14_fonts_and_webfonts.md) (`@font-face`, `font-display`), [Lesson 48](48_layout_paint_composite.md).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, headless), 2026-11-26. Two kinds of evidence are kept apart. **In the page:** the playground in section 7 passes 24/24 (first run 19/24, see "What went wrong" below) and was mutation-tested with 42 deliberate breakages, each failing at least one check; it tests what the page can see about itself (font faces, stylesheet states, CSSOM, sizes, a delivery audit). **Outside the page:** everything that needs a network delay (what blocks first paint, `font-display` timing, preload) was measured against a small local server that delays responses on purpose (`srv.py`), with Playwright and the DevTools protocol. Those numbers are medians of three to six runs on one machine, from `localhost`; they show *ordering and shape*, not what your users' network will do, and are not repeatable to the digit. Real networks add latency, congestion and HTTP/2 or HTTP/3 behaviour that I did not model.
>
> **What went wrong, kept in view.** (1) My first font-display run was invalid: Playwright's `screenshot()` waits for fonts to finish, so every sample reported the font as loaded. I redid it with the protocol's `Page.captureScreenshot`, which does not wait. (2) I assumed `insertRule('@import …')` would work on a constructed stylesheet; it throws `SyntaxError` there (check 17), so the lesson says so. (3) My audit first claimed `blocking="render"` makes a body link block first paint; measurement said it did not, so the claim was removed. (4) Two mutations survived (one only deleted a clause that was already true, one had no fixture); I replaced them with real ones. (5) Several results are **unexplained** and labelled so: a preloaded font delayed first paint by about 100 ms, and the body-link `blocking="render"` showed no effect.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L47)* In Chrome 153, which blocked first paint: a `<link rel=stylesheet>` in the head, one at the end of the body, one with `media=print`?
2. *(L47)* Does `async` on a script wait for a pending stylesheet?
3. *(L47)* Where does the browser look for a character encoding, in order?
4. *(L49)* What can the page observe about a late layout change, and what can it not attribute from `file://`?
5. *(L48)* Why does a font swap cost a layout, not only a repaint?
6. *(L14)* What are the five `font-display` keywords?

(Answers: 1. the head link, no for the others, though a late body link delayed DOMContentLoaded and the load event · 2. no, async did not wait · 3. BOM, HTTP charset, `@charset`, document, UTF-8 · 4. layout-shift entries for margin and relative offsets only, and no script attribution from `file://` · 5. glyph advances and line metrics change, so line boxes and everything below move · 6. `auto`, `block`, `swap`, `fallback`, `optional`.)

---

## 1. Learning objectives

By the end you can:

1. Say what a stylesheet blocks (first paint, DOMContentLoaded, the load event) from where and how it is attached, and show it with `renderBlockingStatus`.
2. Choose between inlined critical CSS, `media` splitting, `preload` swapping and plain links, and say what each costs.
3. Explain why `@import` makes a serial waterfall and what replaces it.
4. Read what `font-display` does on a timeline and choose a value for a given trade-off.
5. Make a fallback font take the same space as the web font (`size-adjust` and the overrides) and verify zero shift.
6. Preload a font correctly (including `crossorigin`) and detect a double fetch.
7. Estimate unused CSS with coverage, and say why the estimate is a lower bound on risk, not a delete list.
8. Run a delivery audit on a document.

---

## 2. Context and motivation

Lessons 47 to 49 followed CSS from bytes to pixels once the bytes had arrived. This lesson is about the arrival. The browser will not paint until it has the style information it needs, so how and when CSS reaches it decides how long a user sees a blank page. Fonts add a second wait: the text may be invisible, in the wrong font, or move when the right font lands.

You work with Angular, React and Next.js, where much of this is decided by the framework: Next.js inlines or links CSS per route and has a font helper that emits metric-adjusted fallbacks (reported in the Chrome article cited in section 17, not tested here). You still need to know what the browser does with what they emit, to read a waterfall and to find the two or three things that matter among the dozens a tool will list.

---

## 3. Conceptual explanation (mental model)

**Three clocks.** A page has first paint, DOMContentLoaded and the load event. CSS can hold each back differently, and they are not the same thing. Measuring the wrong one is the commonest mistake in this area.

**A stylesheet is a promise the browser must keep before painting.** Until a render-blocking stylesheet has loaded, painting could show wrongly styled content, so Chrome waits. The decision is made per stylesheet, from where it is and how it is attached, not from how big it is.

**Discovery is separate from blocking.** A resource can be needed early and found late. `@import` hides the second file inside the first; a font hides inside a stylesheet. The cure for late discovery is to say it earlier (a link, a preload), not to make anything faster.

**Fonts have their own timeline.** The browser decides whether to show text in a fallback, hide it, or give up on the web font, from a short sequence of periods set by `font-display`.

**Bytes are the third variable.** Compression removes most of the transfer cost; parsing and rule matching cost is separate and grows with rule count.

---

## 4. Technical explanation

### 4.1 What blocks what (outside the page, `t1.py`, medians of 3, 800 ms server delay on one CSS file)

| Attachment | First paint (ms) | DOMContentLoaded | Load event | `renderBlockingStatus` |
|---|---|---|---|---|
| no stylesheet (control) | 44 | 29 | 30 | |
| `<link>` in head | **852** | 26 | 830 | `blocking` |
| inline critical `<style>` + `media=print` link, `onload` sets `media=all` | 36 | 20 | 823 | `non-blocking` |
| inline critical + `rel=preload as=style`, `onload` sets `rel=stylesheet` | 36 | 22 | **23** | `non-blocking` |
| `<link>` at the end of the body | 40 | **824** | 824 | `blocking` |
| two head links, 400 ms each | 440 | 24 | 425 | both `blocking` |
| `@import` chain, 400 ms each | **848** | 22 | 827 | both `blocking` |

Reading it: only the head link held first paint, and it held it for the whole delay. A body link at the end held DOMContentLoaded but not first paint (consistent with L47). The `media=print` swap let the page paint at once but the load event still waited; the preload swap did not even hold the load event. Two parallel 400 ms links cost about 440 ms; the same two files chained by `@import` cost about 850 ms, the sum, because the second request starts only when the first response has been parsed (the first ended near 417 ms and the second started near 419 ms).

**`blocking="render"` and `rel=expect`.** Chrome 153 supports the `blocking` attribute (check 14). Measured: a body `<link blocking=render>` did not delay first paint (36 ms against 40 ms plain), nor did an `async` script with `blocking=render` (36 ms): the spec reading I expected from the WHATWG proposal did not show up, and I have no explanation. `<link rel=expect href="#p" blocking=render>` before a slow synchronous body script did hold first paint until the element `#p` had been parsed (832 to 844 ms in six runs, against 28 to 40 without it): a way to say "do not paint before this part exists".

### 4.2 Critical CSS and deferral (Reported, then measured above)

Reported: web.dev describes CSS as render-blocking and recommends extracting the CSS needed for the first view into an inline `<style>`, then loading the rest without blocking; the Coverage tab finds what is unused. Its extraction guide suggests keeping the above-the-fold content under about 14 KB compressed to save round trips. What I measured is the mechanism, not the rule of thumb: inline critical CSS plus a non-blocking link painted at 36 ms with an 800 ms stylesheet pending.

Costs of the technique, all engineering judgment, not measured: duplicated bytes (the critical part is in the HTML on every page view and cannot be cached separately), a build step that must know what "above the fold" means at every viewport, the flash of unstyled content for the deferred part, and CSP: inline `onload` needs a policy that allows it (web.dev says the loader helpers avoid this).

### 4.3 Compression, minification, rule count (outside the page, `t3.py`; in the page, checks 19 and 20)

| CSS | Transfer | Decoded | Time from response end to FCP |
|---|---|---|---|
| 10,000 pretty rules | 648,890 B | 648,890 B | 25 ms |
| same, minified | 478,890 B | 478,890 B | 24 ms |
| pretty, gzip | **85,611 B** | 648,890 B | 19 ms |
| minified, gzip | 83,664 B | 478,890 B | 18 ms |
| 100,000 minified rules | 4,888,890 B | 4,888,890 B | **105 ms** |

Gzip took 87% off the pretty file; minifying took 26% off the raw file but only 2.3% off the gzipped one, so on a compressed connection the minifier's win is small (check 19 reproduces the shape in the page with `CompressionStream`). Pretty and minified text give the same CSSOM (check 20). Parse and style cost grows with rule count: ten times the rules took about four times as long after the bytes arrived (one machine, simple class selectors; not a general rate). Brotli was not available in my environment and is **not measured**.

### 4.4 Unused CSS

The protocol's `CSS.startRuleUsageTracking` / `stopRuleUsageTracking` returned only the **used** rules in my run: 3 entries for a page with 304 rules, no entry marked unused. Unused is therefore total rules (from `cssRules.length`) minus used. It records what matched while tracking ran; it cannot know about states you did not reach (hover, other routes, dialogs, other viewport widths). In the page you can do an approximation (check 22 uses `ruleUse`): a selector that matches nothing right now is *unused*, a selector with a state is *indeterminate*. Treat unused as "ask why" and delete only after checking every route and state, or with a tool that records them.

### 4.5 `@import`

`@import` is a `CSSImportRule` with its own sheet, and the outer link's `load` waits for it (check 16). It must come before other rules: an `@import` written after a style rule is dropped by the parser (check 18), and `insertRule` throws `HierarchyRequestError` for a late one (check 17). A constructed stylesheet refuses `@import` anywhere with `SyntaxError` (check 17). Reported (web.dev): style sheets loaded with `@import` cannot be found by the preload scanner, so they are late-discovered render-blocking resources; the measured chain above shows the cost. Replace with parallel `<link>`s or a build-time bundle.

### 4.6 Web fonts: the timeline (outside the page, `t2.py`)

A font that is slow (1.5 s and 4.5 s) used for 4 glyphs at 40 px; the fallback is 80 px wide, the web font 160 px. Ink is whether dark pixels were present (protocol screenshot).

| `font-display` | Font arrives at 1.5 s | Font arrives at 4.5 s |
|---|---|---|
| `auto` | invisible until it loads, then web font | invisible until about 3 s, then fallback, then web font at arrival |
| `block` | same as `auto` | same as `auto` (text invisible at 2.0 s, fallback visible at 3.4 s, web font at 5.2 s) |
| `swap` | fallback at once, web font on arrival | fallback at once, web font on arrival |
| `fallback` | fallback at once, web font on arrival | fallback at once and **never** swapped (width still 80 at 5.2 s although the font had loaded) |
| `optional` | fallback at once, **never** swapped though loaded | same |

Chrome treated `auto` as `block`. The `block` period ended somewhere between 2.0 and 3.4 s (my sampling is that coarse); for `fallback` the swap period ended somewhere between 1.5 s and 4.5 s. Reported (MDN, Chrome blog): the spec gives `block` a short block period and infinite swap, `swap` an extremely small block period and infinite swap, `fallback` an extremely small block period and a short swap, `optional` an extremely small block period and none; the exact durations are up to the user agent, and Chrome's older behaviour was a 3-second timeout (matches what I saw). I did not measure the small block periods (about 100 ms is commonly reported; not resolved here).

`document.fonts` and `FontFace` show the lifecycle: a face built from a URL is `unloaded` and unused until it is loaded and added (check 1); once added, text uses it (check 2); `FontFace.display` defaults to `auto` (check 3); an invalid `font-display` in `@font-face` is dropped from the CSSOM (check 5).

### 4.7 Preloading fonts (outside the page, `t4.py`, `t5.py`)

| Case | Font request starts / ends | First paint |
|---|---|---|
| font found via the stylesheet (CSS 400 ms, font 600 ms) | 434 / 1047 | 436 to 484 |
| `preload as=font crossorigin` | **24** / 639 | **528 to 544** |
| preload **without** `crossorigin` | two requests: 12 / 617 and 419 / 1221 | ~540 |
| preload with a different query string | two requests (the preload is not reused) | ~536 |

Preload brought the font in about 400 ms sooner (it was ready at 639 instead of 1047 ms). It also delayed first paint by about 100 ms in all six runs, which I **cannot explain**; an untested guess is that with `swap` the extremely short block period only starts when the font is already in flight. Without `crossorigin`, or with a URL that differs from the one the CSS asks for, the font is fetched twice (the server counted two requests), wasting bandwidth and giving the late copy nothing. Reported (MDN, web.dev): font preloads need `crossorigin` even for same-origin files because fonts are fetched in anonymous CORS mode, and preload is for late-discovered critical resources.

### 4.8 Layout stability of the swap (in the page, checks 6 to 9)

When the fallback differs from the web font in width and line height, the swap moves the content below it. With the test fonts: unadjusted fallback differs in width and height (check 6); `size-adjust: 200%` fixed the width only (check 7); adding `ascent-override: 40%; descent-override: 10%; line-gap-override: 0%` (stated before scaling, so 0.8 / 2 and 0.2 / 2) matched width and height (check 8) and the content below did not move when the swap happened (check 9). Reported (Chrome blog): the overrides are expressed relative to the scaled size, and tools such as Capsize or `next/font` compute them; support was reported as Chrome 92 for `size-adjust`, Safari 17, with older web.dev tables showing Safari missing for the vertical overrides: **verify before relying on them in Safari**; I did not test other engines.

### 4.9 Other engines (Reported; not measured)

Chrome is the only engine measured. Every timing here is Chrome-only; preload scanner behaviour, the `blocking` attribute, and `font-display` periods differ in detail between engines (MDN notes Firefox has preferences for the short and extremely small periods).

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Font and stylesheet lifecycle, `@import` rules, size and audit behaviour (checks 1–24) | Implementation behaviour / web-exposed API, Chrome 153 | measured in the page |
| What blocks first paint, DCL, load; the waterfall | Implementation behaviour | **outside the page**, medians of 3 |
| `font-display` timelines | Implementation behaviour; periods defined by spec, durations by browser | **outside the page**, one run per cell |
| Preload gains, double fetch | Implementation behaviour | **outside the page**, 1 to 6 runs |
| Preload delaying first paint ~100 ms | **Measured, unexplained** | six runs |
| Body `blocking=render` showing no effect | **Measured, unexplained** | one run |
| 14 KB rule, critical-CSS technique, `next/font` metric overrides, Safari support | **Reported** | web.dev, Chrome blog |
| Brotli, real networks, HTTP/2 and 3, other engines | **Not measured** | |

---

## 5. Syntax and examples

```html
<head>
  <!-- 1. critical CSS inline -->
  <style>/* only what the first view needs */</style>

  <!-- 2. rest of the CSS without blocking first paint (measured: FP 36 ms with an 800 ms file) -->
  <link rel="stylesheet" href="/app.css" media="print" onload="this.media='all'">
  <noscript><link rel="stylesheet" href="/app.css"></noscript>

  <!-- 3. a font the first view needs, discovered early -->
  <link rel="preload" as="font" type="font/woff2" href="/fonts/body.woff2" crossorigin>
</head>
```

```css
@font-face {
  font-family: "Body";
  src: url("/fonts/body.woff2") format("woff2");
  font-display: swap;           /* or optional, to avoid the swap altogether */
}
@font-face {                    /* a fallback that occupies the same space */
  font-family: "Body Fallback";
  src: local("Arial");
  size-adjust: 104%;            /* values come from the font files; these are placeholders */
  ascent-override: 92%;
  descent-override: 24%;
  line-gap-override: 0%;
}
body { font-family: "Body", "Body Fallback", sans-serif; }
```

Never `@import` for the main stylesheet. Put `@import` first if you must have one.

---

## 6. Step-by-step behaviour: one slow page, three decisions

1. The HTML arrives with `<link rel=stylesheet href=app.css>` in the head. The parser sees the link, starts the request, and goes on parsing (the scanner may find the link early). First paint is now held until the sheet loads (row 2 of the table).
2. app.css arrives and is parsed; it contains an `@font-face`. Only now is the font file discoverable (row 1 of 4.7), and only when text uses it does the request start.
3. The font request takes another 600 ms; with `font-display: swap` the text shows in the fallback meanwhile, and the swap moves things if the metrics differ.

Fixes in order of payoff, all labelled judgment: shorten the first chain (inline the critical part, or make the file small and cached), start the font request at the time of the HTML (preload with `crossorigin`), and make the swap invisible (`size-adjust` and overrides, or `optional`).

---

## 7. Visual demonstration: the playground and the outside-the-page probes

### 7.1 Playground

Save as `play.html` and open it from a local server (it uses `Blob` URLs and `CompressionStream`; both work from `file://` in my runs). It prints `24 / 24`. Its `deliveryReport(root)` is the audit.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L50 CSS delivery from inside the page playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: what the page can observe about how its CSS and fonts arrive. Network timing is not testable here (see the lesson).</p>
<div id="out"></div><div id="sum">running…</div>
<script>
  const WEB = 'AAEAAAAKAIAAAwAgT1MvMkUARf4AAAEoAAAAYGNtYXABpgGPAAACEAAAAFxnbHlm1M0NAAAAAvQAAAYAaGVhZDCSyTwAAACsAAAANmhoZWEGQgPqAAAA5AAAACRobXR4A+gAAAAAAYgAAACGbG9jYTL0MXQAAAJsAAAAhm1heHAARAAGAAABCAAAACBuYW1lZ4q8UQAACPQAAABdcG9zdPOuY2wAAAlUAAABwQABAAAAAQAA3FWd918PPPUAAwPoAAAAAOcuQp4AAAAA5y5CngAAAAADIAMgAAAAAwACAAAAAAAAAAEAAAMg/zgAAAPoAAAAyAMgAAEAAAAAAAAAAAAAAAAAAAABAAEAAABCAAQAAQAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwPoAZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAPz8/PwAAACAAegMg/zgAAAMgAMgAAAAAAAAAAAAAAAAAAAAgAAAD6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAMAAAAUAAMAAQAAABQABABIAAAADgAIAAIABgAgACwALgA5AFoAev//AAAAIAAsAC4AMABBAGH//wAfABUAEgAF/8D/ugABAAAAAAAAAAAAAAAAAAAAAAAAAAwAGAAkADAAPABIAFQAYABsAHgAhACQAJwAqAC0AMAAzADYAOQA8AD8AQgBFAEgASwBOAFEAVABXAFoAXQBgAGMAZgBpAGwAbwByAHUAeAB7AH4AgQCEAIcAigCNAJAAkwCWAJkAnACfAKIApQCoAKsArgCxALQAtwC6ALoAvQDAAAAAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAEAAAAAAyADIAADAAAxESERAyADIPzgAAAABAA2AAEAAAAAAAEABgAAAAEAAAAAAAIABwAGAAMAAQQJAAEADAANAAMAAQQJAAIADgAZTDUwV2ViUmVndWxhcgBMADUAMABXAGUAYgBSAGUAZwB1AGwAYQByAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQgAAAQIBAwEEAQUBBgEHAQgBCQEKAQsBDAENAQ4BDwEQAREBEgETARQBFQEWARcBGAEZARoBGwEcAR0BHgEfASABIQEiASMBJAElASYBJwEoASkBKgErASwBLQEuAS8BMAExATIBMwE0ATUBNgE3ATgBOQE6ATsBPAE9AT4BPwFAAUEBQgNnNjUDZzY2A2c2NwNnNjgDZzY5A2c3MANnNzEDZzcyA2c3MwNnNzQDZzc1A2c3NgNnNzcDZzc4A2c3OQNnODADZzgxA2c4MgNnODMDZzg0A2c4NQNnODYDZzg3A2c4OANnODkDZzkwA2c5NwNnOTgDZzk5BGcxMDAEZzEwMQRnMTAyBGcxMDMEZzEwNARnMTA1BGcxMDYEZzEwNwRnMTA4BGcxMDkEZzExMARnMTExBGcxMTIEZzExMwRnMTE0BGcxMTUEZzExNgRnMTE3BGcxMTgEZzExOQRnMTIwBGcxMjEEZzEyMgNnNDgDZzQ5A2c1MANnNTEDZzUyA2c1MwNnNTQDZzU1A2c1NgNnNTcDZzMyA2c0NgNnNDQAAAA=';   // test font: every glyph a square, advance 1em, ascent .8em, descent .2em
  const FB = 'AAEAAAAKAIAAAwAgT1MvMkXIRAoAAAEoAAAAYGNtYXABpgGPAAACEAAAAFxnbHlmBswsAAAAAvQAAAYAaGVhZC8CyaAAAACsAAAANmhoZWEFFgEuAAAA5AAAACRobXR4AfQAAAAAAYgAAACGbG9jYTL0MXQAAAJsAAAAhm1heHAARAAGAAABCAAAACBuYW1l+ZcuTgAACPQAAABacG9zdPOuY2wAAAlQAAABwQABAAAAAQAAXA6EnF8PPPUAAwPoAAAAAOcuQp4AAAAA5y5CngAAAAABkAOEAAAAAwACAAAAAAAAAAEAAAOE/tQAAAH0AAAAZAGQAAEAAAAAAAAAAAAAAAAAAAABAAEAAABCAAQAAQAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwH0AZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAPz8/PwAAACAAegOE/tQAAAOEASwAAAAAAAAAAAAAAAAAAAAgAAAB9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAAMAAAAUAAMAAQAAABQABABIAAAADgAIAAIABgAgACwALgA5AFoAev//AAAAIAAsAC4AMABBAGH//wAfABUAEgAF/8D/ugABAAAAAAAAAAAAAAAAAAAAAAAAAAwAGAAkADAAPABIAFQAYABsAHgAhACQAJwAqAC0AMAAzADYAOQA8AD8AQgBFAEgASwBOAFEAVABXAFoAXQBgAGMAZgBpAGwAbwByAHUAeAB7AH4AgQCEAIcAigCNAJAAkwCWAJkAnACfAKIApQCoAKsArgCxALQAtwC6ALoAvQDAAAAAAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAEAAAAAAZADhAADAAAxESERAZADhPx8AAAABAA2AAEAAAAAAAEABQAAAAEAAAAAAAIABwAFAAMAAQQJAAEACgAMAAMAAQQJAAIADgAWTDUwRmJSZWd1bGFyAEwANQAwAEYAYgBSAGUAZwB1AGwAYQByAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCAAABAgEDAQQBBQEGAQcBCAEJAQoBCwEMAQ0BDgEPARABEQESARMBFAEVARYBFwEYARkBGgEbARwBHQEeAR8BIAEhASIBIwEkASUBJgEnASgBKQEqASsBLAEtAS4BLwEwATEBMgEzATQBNQE2ATcBOAE5AToBOwE8AT0BPgE/AUABQQFCA2c2NQNnNjYDZzY3A2c2OANnNjkDZzcwA2c3MQNnNzIDZzczA2c3NANnNzUDZzc2A2c3NwNnNzgDZzc5A2c4MANnODEDZzgyA2c4MwNnODQDZzg1A2c4NgNnODcDZzg4A2c4OQNnOTADZzk3A2c5OANnOTkEZzEwMARnMTAxBGcxMDIEZzEwMwRnMTA0BGcxMDUEZzEwNgRnMTA3BGcxMDgEZzEwOQRnMTEwBGcxMTEEZzExMgRnMTEzBGcxMTQEZzExNQRnMTE2BGcxMTcEZzExOARnMTE5BGcxMjAEZzEyMQRnMTIyA2c0OANnNDkDZzUwA2c1MQNnNTIDZzUzA2c1NANnNTUDZzU2A2c1NwNnMzIDZzQ2A2c0NAAAAA==';     // test font: advance .5em, ascent .9em, descent .3em
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail === undefined ? '' : JSON.stringify(detail)}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const frames = (n = 2) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); });
  const buf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const blobUrl = (text, type = 'text/css') => URL.createObjectURL(new Blob([text], { type }));
  const loaded = (el) => new Promise((res) => { el.addEventListener('load', () => res('load')); el.addEventListener('error', () => res('error')); });
  let uid = 0;
  // a shadow-root scene: returns the root so audits can run on it
  const scene = async (html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:16px Arial'; document.body.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = '<style data-scene>*{box-sizing:border-box;margin:0}</style>' + html;
    try { return await fn(root); } finally { host.remove(); }
  };

  // ---- audit: what a stylesheet set costs the first paint ----
  const parts = (sel) => sel.split(',').map((s) => s.trim());
  const stripStates = (s) => s.replace(/::?(hover|focus|active|visited|focus-visible|focus-within|checked|disabled|before|after|placeholder|selection|first-line|first-letter|-webkit-[\w-]+)/g, '');
  const ruleUse = (root, rules) => {
    const o = { used: 0, unused: 0, indeterminate: 0 };
    for (const r of rules) {
      if (r.type === CSSRule.STYLE_RULE) {
        const hasState = /:(hover|focus|active|visited|checked|disabled|focus-visible|focus-within)|::/.test(r.selectorText);
        let any = false; let bad = false;
        for (const s of parts(r.selectorText)) { try { if (root.querySelector(stripStates(s) || '*')) any = true; } catch { bad = true; } }
        if (any) o.used++; else if (hasState || bad) o.indeterminate++; else o.unused++;
      } else if (r.type === CSSRule.MEDIA_RULE) { const sub = ruleUse(root, [...r.cssRules]); for (const k in o) o[k] += sub[k]; }
    }
    return o;
  };
  const importDepth = (sheet, seen = new Set()) => {
    if (!sheet || seen.has(sheet)) return 0; seen.add(sheet); let d = 0;
    try { for (const r of sheet.cssRules) if (r.type === CSSRule.IMPORT_RULE) d = Math.max(d, 1 + importDepth(r.styleSheet, seen)); } catch { return 0; }
    return d;
  };
  const fontRules = (sheet) => { const o = []; try { for (const r of sheet.cssRules) if (r.type === CSSRule.FONT_FACE_RULE) o.push({ family: r.style.getPropertyValue('font-family'), display: r.style.getPropertyValue('font-display') || '(none = auto)' }); } catch {} return o; };
  const deliveryReport = (root) => {
    const out = [];
    for (const el of root.querySelectorAll('link[rel~=stylesheet],link[rel~=preload],style:not([data-scene])')) {
      const isLink = el.localName === 'link'; const sheet = el.sheet;
      const rel = isLink ? [...el.relList].join(' ') : 'inline';
      const media = isLink ? el.media : '';
      const matches = !media || matchMedia(media).matches;
      const inHead = !!el.closest('head') || el.hasAttribute('data-head');
      let blocks = 'none';
      if (isLink && el.relList.contains('stylesheet')) blocks = !matches ? 'load event only' : inHead ? 'first paint' : 'load event and DOMContentLoaded';
      else if (isLink) blocks = 'none (preload)';
      out.push({ kind: isLink ? rel : 'inline', blocks, rules: sheet ? sheet.cssRules.length : null, importDepth: importDepth(sheet), use: sheet ? ruleUse(root, [...sheet.cssRules]) : null, fonts: sheet ? fontRules(sheet) : [] });
    }
    return out;
  };
  window.deliveryReport = deliveryReport; window.ruleUse = ruleUse;

  (async () => { try {
    // ---- fonts: FontFace lifecycle ----
    const fam = (n) => `L50-${n}-${++uid}`;
    const measure = (family, text = 'ABCD', extra = '') => { const s = document.createElement('span'); s.style.cssText = `position:absolute;white-space:nowrap;font:40px ${family}, monospace;${extra}`; s.textContent = text; document.body.append(s); const r = s.getBoundingClientRect(); s.remove(); return { w: r.width, h: r.height }; };
    const fWeb = fam('web'); const ff = new FontFace(fWeb, 'url(' + blobUrl('', 'font/ttf') + ')');
    check('1 a FontFace made from a URL starts unloaded and is not used until added to document.fonts', ff.status === 'unloaded' && measure(fWeb).w !== 160, ff.status);
    const web = new FontFace(fam('w2'), buf(WEB)); await web.loaded; document.fonts.add(web);
    const fb = new FontFace(fam('f2'), buf(FB)); await fb.loaded; document.fonts.add(fb);
    check('2 once loaded and added, the face is used: 4 glyphs are 160px wide in the 1em font and 80px in the 0.5em font', measure(web.family).w === 160 && measure(fb.family).w === 80, [measure(web.family).w, measure(fb.family).w]);
    check('3 FontFace.display defaults to auto and reflects the constructor descriptor', new FontFace('x', 'local(Arial)').display === 'auto' && new FontFace('x', 'local(Arial)', { display: 'optional' }).display === 'optional', new FontFace('x', 'local(Arial)').display);
    let bad; try { const f = new FontFace('x', 'local(Arial)'); f.display = 'bogus'; bad = f.display; } catch (e) { bad = e.name; }
    check('4 an invalid display value is rejected, not stored', bad === 'auto' || bad === 'SyntaxError', bad);
    const inv = new CSSStyleSheet(); inv.replaceSync('@font-face{font-family:q;src:local(Arial);font-display:bogus}@font-face{font-family:r;src:local(Arial);font-display:swap}');
    check('5 an invalid font-display in @font-face is dropped from the CSSOM, a valid one is kept', inv.cssRules[0].style.getPropertyValue('font-display') === '' && inv.cssRules[1].style.getPropertyValue('font-display') === 'swap', [inv.cssRules[0].style.getPropertyValue('font-display'), inv.cssRules[1].style.getPropertyValue('font-display')]);

    // ---- fallback metrics ----
    const nat = measure(fb.family); const webM = measure(web.family);
    const adj = fam('adj'); const sh = new CSSStyleSheet(); sh.replaceSync(`@font-face{font-family:'${adj}';src:local(${JSON.stringify(fb.family)})}`);
    // size-adjust and overrides need a real @font-face whose src is the loaded data: use a blob URL font
    const fbUrl = URL.createObjectURL(new Blob([buf(FB)], { type: 'font/ttf' }));
    const st = document.createElement('style');
    const a1 = fam('plain'), a2 = fam('size'), a3 = fam('full');
    st.textContent = `@font-face{font-family:'${a1}';src:url(${fbUrl})}@font-face{font-family:'${a2}';src:url(${fbUrl});size-adjust:200%}@font-face{font-family:'${a3}';src:url(${fbUrl});size-adjust:200%;ascent-override:40%;descent-override:10%;line-gap-override:0%}`;
    document.head.append(st); await Promise.all([a1, a2, a3].map((f) => document.fonts.load(`40px '${f}'`)));
    const m1 = measure(a1), m2 = measure(a2), m3 = measure(a3);
    check('6 without overrides the fallback differs from the web font in width and in line height', m1.w !== webM.w && m1.h !== webM.h, [m1, webM]);
    check('7 size-adjust 200% fixes the width but not the line height', m2.w === webM.w && m2.h !== webM.h, [m2, webM]);
    check('8 size-adjust plus ascent and descent overrides (stated before scaling) match both', m3.w === webM.w && m3.h === webM.h, [m3, webM]);
    // swap shift
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:300px;font-size:40px'; host.innerHTML = '<div id=t style="font-family:A,monospace">AB</div><div id=b>below</div>'; document.body.append(host);
    const shift = (from, to) => { host.firstChild.style.fontFamily = `'${from}', monospace`; const y0 = host.lastChild.getBoundingClientRect().top; host.firstChild.style.fontFamily = `'${to}', monospace`; return host.lastChild.getBoundingClientRect().top - y0; };
    const s1 = shift(a1, web.family), s3 = shift(a3, web.family); host.remove();
    check('9 swapping the plain fallback for the web font moves content below it; the adjusted fallback moves nothing', s1 !== 0 && s3 === 0, [s1, s3]);

    // ---- stylesheet loading states ----
    await scene('<p>x</p>', async (root) => {
      const url = blobUrl('p{color:rgb(1,2,3)}'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url; root.append(l);
      const before = l.sheet; const r = await loaded(l);
      const inl = document.createElement('style'); inl.textContent = 'p{margin:0}'; root.append(inl);
      check('10 a link has no sheet until it loads, an inline style has one immediately', before === null && r === 'load' && !!l.sheet && !!inl.sheet, [before, r, !!inl.sheet]);
      check('11 once loaded the link rule applies', getComputedStyle(root.querySelector('p')).color === 'rgb(1, 2, 3)', getComputedStyle(root.querySelector('p')).color);
    });
    await scene('<p>x</p>', async (root) => {
      const url = blobUrl('p{color:rgb(9,9,9)}'); const l = document.createElement('link'); l.rel = 'preload'; l.as = 'style'; l.href = url; root.append(l);
      const r = await loaded(l); const sheetAfterPreload = l.sheet; const col1 = getComputedStyle(root.querySelector('p')).color;
      l.rel = 'stylesheet'; const r2 = await loaded(l);
      check('12 preload as=style fires load but gives no sheet and applies nothing; switching rel to stylesheet applies it', r === 'load' && sheetAfterPreload === null && col1 !== 'rgb(9, 9, 9)' && r2 === 'load' && !!l.sheet && getComputedStyle(root.querySelector('p')).color === 'rgb(9, 9, 9)', [r, sheetAfterPreload, col1]);
    });
    await scene('<p>x</p>', async (root) => {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.media = 'print'; l.href = blobUrl('p{color:rgb(7,7,7)}'); root.append(l);
      await loaded(l); const off = getComputedStyle(root.querySelector('p')).color; const had = !!l.sheet;
      l.media = 'all'; const on = getComputedStyle(root.querySelector('p')).color;
      check('13 a media=print link still downloads and has a sheet, but applies nothing until the media attribute matches', had && off !== 'rgb(7, 7, 7)' && on === 'rgb(7, 7, 7)', [had, off, on]);
    });
    {
      const l = document.createElement('link'); l.blocking = 'render';
      check('14 the blocking attribute reflects as a token list that supports render', [...l.blocking].join() === 'render' && l.blocking.supports('render') && !l.blocking.supports('x'), [...l.blocking]);
      check('15 relList knows preload, modulepreload and prefetch', ['preload', 'modulepreload', 'prefetch', 'stylesheet'].every((k) => l.relList.supports(k)) && !l.relList.supports('nope'));
    }
    // ---- @import ----
    await scene('', async (root) => {
      const inner = blobUrl('.in{color:rgb(5,5,5)}'); const outer = blobUrl(`@import url("${inner}");.out{color:red}`);
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = outer; root.append(l); await loaded(l);
      const imp = l.sheet.cssRules[0];
      check('16 an @import is a CSSImportRule with its own sheet, and the outer load waits for it', imp.type === CSSRule.IMPORT_RULE && imp.styleSheet && imp.styleSheet.cssRules.length === 1 && importDepth(l.sheet) === 1, importDepth(l.sheet));
    });
    {
      const hs = document.createElement('style'); hs.textContent = 'a{color:red}'; document.head.append(hs); const s = hs.sheet; let e1, e2, e3;
      try { s.insertRule('@import url("data:text/css,b%7B%7D")', 1); } catch (e) { e1 = e.name; }
      try { s.insertRule('@import url("data:text/css,b%7B%7D")', 0); e2 = 'ok'; } catch (e) { e2 = e.name; }
      const cs = new CSSStyleSheet(); try { cs.insertRule('@import url("data:text/css,b%7B%7D")', 0); e3 = 'ok'; } catch (e) { e3 = e.name; } hs.remove();
      check('17 insertRule refuses an @import after a style rule but accepts it first, and a constructed stylesheet refuses @import anywhere', e1 === 'HierarchyRequestError' && e2 === 'ok' && e3 === 'SyntaxError', [e1, e2, e3]);
      const t = new CSSStyleSheet(); t.replaceSync('a{color:red}@import url("data:text/css,b%7B%7D");');
      check('18 an @import written after a style rule is dropped by the parser', [...t.cssRules].every((r) => r.type !== CSSRule.IMPORT_RULE) && t.cssRules.length === 1, t.cssRules.length);
    }
    // ---- size ----
    const gz = async (str) => new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then((b) => b.byteLength);
    const pretty = Array.from({ length: 600 }, (_, i) => `.c${i} {\n  color: #${((i * 2654435761) & 0xffffff).toString(16).padStart(6, '0')};\n  margin: ${i % 9}px;\n}\n\n`).join('');
    const mini = Array.from({ length: 600 }, (_, i) => `.c${i}{color:#${((i * 2654435761) & 0xffffff).toString(16).padStart(6, '0')};margin:${i % 9}px}`).join('');
    const [gp, gm] = [await gz(pretty), await gz(mini)];
    check('19 minifying removes bytes and gzip removes most of what is left, with little left for minification to win', mini.length < pretty.length && gp < pretty.length / 3 && gm < mini.length / 3 && (gp - gm) < (pretty.length - mini.length) / 2, { pretty: pretty.length, mini: mini.length, gzPretty: gp, gzMini: gm });
    const parsed = new CSSStyleSheet(); parsed.replaceSync(pretty);
    check('20 pretty and minified text produce the same CSSOM', parsed.cssRules.length === 600 && (() => { const m = new CSSStyleSheet(); m.replaceSync(mini); return [...m.cssRules].every((r, i) => r.cssText === parsed.cssRules[i].cssText); })());

    // ---- audit ----
    await scene('<p class="a">x</p><div id="d"></div>', async (root) => {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.setAttribute('data-head', ''); l.href = blobUrl('@font-face{font-family:Z;src:local(Arial)}@font-face{font-family:Y;src:local(Arial);font-display:swap}.a{color:red}.b{color:blue}#d{margin:0}.nope .x{margin:0}a:hover{color:red}@media print{.a{color:#000}.zz{x:y}}'); root.append(l); await loaded(l);
      const late = document.createElement('link'); late.rel = 'stylesheet'; late.href = blobUrl('p{}'); late.media = '(min-width: 99999px)'; root.append(late); await loaded(late);
      const body = document.createElement('link'); body.rel = 'stylesheet'; body.href = blobUrl('p{}'); root.append(body); await loaded(body);
      const pre = document.createElement('link'); pre.rel = 'preload'; pre.as = 'style'; pre.href = blobUrl('p{}'); root.append(pre); await loaded(pre);
      const rep = deliveryReport(root);
      check('21 the audit classifies what each stylesheet blocks', eq(rep.map((r) => r.blocks), ['first paint', 'load event only', 'load event and DOMContentLoaded', 'none (preload)']), rep.map((r) => r.blocks));
      check('22 the audit counts used, unused and indeterminate rules (state selectors cannot be judged from the DOM)', eq(rep[0].use, { used: 3, unused: 3, indeterminate: 1 }), rep[0].use);
      check('23 the audit lists @font-face rules and flags the one without font-display', eq(rep[0].fonts.map((f) => f.display), ['(none = auto)', 'swap']), rep[0].fonts);
    });
    await scene('<p>x</p>', async (root) => {
      const i2 = blobUrl('p{}'); const i1 = blobUrl(`@import url("${i2}");`); const top = blobUrl(`@import url("${i1}");`);
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = top; l.setAttribute('data-head', ''); root.append(l); await loaded(l);
      check('24 the audit measures an @import chain of three files as depth 2', deliveryReport(root)[0].importDepth === 2, deliveryReport(root)[0].importDepth);
    });
  } catch (e) { check('crash ' + e.name + ': ' + e.message, false); }
  document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`; })();
</script>
```

### 7.2 Outside the page: blocking patterns (`t1.py`)

```python
# CSS delivery: first paint / first contentful paint for different ways of attaching a slow stylesheet
import sys, statistics as st
sys.path.insert(0,'/tmp/l50'); import srv
from playwright.sync_api import sync_playwright
srv.start(8770)
B="http://127.0.0.1:8770"
BODY="<h1 id=h>Hello</h1><p>text</p>"
CRIT="<style>body{margin:0;font:20px Arial}h1{color:#c00}</style>"
SLOW=f"{B}/slow.css?d=0.8&body=p{{color:blue}}"
CASES={
 'no stylesheet':CRIT+BODY,
 'blocking <link> (800 ms)':CRIT+f'<link rel=stylesheet href="{SLOW}">'+BODY,
 'critical inline + media=print swap':CRIT+f'<link rel=stylesheet href="{SLOW}" media=print onload="this.media=\'all\'">'+BODY,
 'critical inline + preload as=style swap':CRIT+f'<link rel=preload as=style href="{SLOW}" onload="this.rel=\'stylesheet\'">'+BODY,
 'blocking <link> at end of body':CRIT+BODY+f'<link rel=stylesheet href="{SLOW}">',
 'two <link>s, 400 ms each':CRIT+f'<link rel=stylesheet href="{B}/a.css?d=0.4&body=p{{color:blue}}"><link rel=stylesheet href="{B}/b.css?d=0.4&body=h1{{font-size:30px}}">'+BODY,
 '@import chain, 400 ms each':CRIT+f'<link rel=stylesheet href="{B}/m.css?d=0.4&body=@import url({B}/c.css?d=0.4%26body=h1{{font-size:30px}});p{{color:blue}}">'+BODY,
}
JS="""()=>new Promise(r=>setTimeout(()=>{const p=Object.fromEntries(performance.getEntriesByType('paint').map(e=>[e.name,Math.round(e.startTime)]));
 const n=performance.getEntriesByType('navigation')[0];const res=performance.getEntriesByType('resource').filter(e=>e.name.includes('.css')).map(e=>[e.name.split('/').pop().split('?')[0],Math.round(e.startTime),Math.round(e.responseEnd),e.renderBlockingStatus]);
 r({fp:p['first-paint'],fcp:p['first-contentful-paint'],dcl:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),css:res})},1800))"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,html in CASES.items():
        srv.PAGES['x']=html; runs=[]
        for i in range(4):
            pg=b.new_page(); srv.T0[0]=__import__('time').time(); pg.goto(B+'/page/x'); runs.append(pg.evaluate(JS)); pg.close()
        runs=runs[1:]
        print(f"{name:40s} FP {st.median(r['fp'] for r in runs):>5.0f}  FCP {st.median(r['fcp'] for r in runs):>5.0f}  DCL {st.median(r['dcl'] for r in runs):>5.0f}  load {st.median(r['load'] for r in runs):>5.0f}  css {runs[0]['css']}")
    b.close()
```

Output (median of 3; times in ms):

```
no stylesheet                            FP    44  FCP    44  DCL    29  load    30
blocking <link> (800 ms)                 FP   852  FCP   852  DCL    26  load   830  [['slow.css', 23, 828, 'blocking']]
critical inline + media=print swap       FP    36  FCP    36  DCL    20  load   823  [..., 'non-blocking']
critical inline + preload as=style swap  FP    36  FCP    36  DCL    22  load    23  [..., 'non-blocking']
blocking <link> at end of body           FP    40  FCP    40  DCL   824  load   824  [..., 'blocking']
two <link>s, 400 ms each                 FP   440  FCP   440  DCL    24  load   425
@import chain, 400 ms each               FP   848  FCP   848  DCL    22  load   827  (second request starts at 419, after the first ended at 417)
```

### 7.3 Outside the page: font-display (`t2.py`)

```python
import sys,time,io
sys.path.insert(0,'/tmp/l50'); import srv
from playwright.sync_api import sync_playwright
from PIL import Image
srv.start(8770); B="http://127.0.0.1:8770"
def page(disp,delay):
    return f"""<style>@font-face{{font-family:W;src:url({B}/web.ttf?d={delay}&cors=1);font-display:{disp}}}
@font-face{{font-family:F;src:url({B}/fb.ttf)}}
body{{margin:0;background:#fff}}#t{{position:absolute;left:0;top:0;font:40px W,F;color:#000;white-space:nowrap}}</style><div id=t>ABCD</div>
<script>document.fonts.load('40px F')</script>"""
def sample(pg,cdp):
    w=pg.evaluate("document.getElementById('t').getBoundingClientRect().width")
    import base64
    r=cdp.send('Page.captureScreenshot',{'format':'png','clip':{'x':0,'y':0,'width':300,'height':80,'scale':1}})
    im=Image.open(io.BytesIO(base64.b64decode(r['data']))).convert('L')
    dark=sum(1 for v in im.tobytes() if v<128)
    st=pg.evaluate("[...document.fonts].map(f=>f.family+':'+f.status).join(',')")
    return w,dark,st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for disp in ['auto','block','swap','fallback','optional']:
      for delay in [1.5,4.5]:
        srv.PAGES['f']=page(disp,delay); pg=b.new_page(viewport={'width':400,'height':100}); cdp=pg.context.new_cdp_session(pg); t0=time.time(); pg.goto(B+'/page/f',wait_until='commit')
        out=[]
        for at in [0.4,1.2,2.0,3.4,5.2]:
            time.sleep(max(0,at-(time.time()-t0))); w,d,st=sample(pg,cdp); out.append(f"{at}s w={w:.0f} ink={'Y' if d>50 else 'n'} [{st.replace('normal','')}]")
        print(disp,delay,' | '.join(out)); pg.close()
    b.close()
```

Excerpt of the output (`w` is the element width, `ink` whether text was drawn, status of `document.fonts`):

```
block 4.5   0.4s w=80 ink=n [W:loading] | 2.0s w=80 ink=n | 3.4s w=80 ink=Y | 5.2s w=160 ink=Y [W:loaded]
swap 1.5    0.4s w=80 ink=Y [W:loading] | 2.0s w=160 ink=Y [W:loaded]
fallback 4.5  ... 5.2s w=80 ink=Y [W:loaded]        <- loaded but never swapped in
optional 1.5  ... 2.0s w=80 ink=Y [W:loaded]        <- loaded but never swapped in
```

### 7.4 Outside the page: size and coverage (`t3.py`) and preload (`t4.py`, `t5.py`)

The scripts are in the working folder (`/tmp/l50`); their results are the tables in 4.3, 4.4 and 4.7. `t5.py` repeats the preload and `rel=expect` cases six times each because the first single run looked odd.

```python
import sys,time,statistics as st
sys.path.insert(0,'/tmp/l50'); import srv
from playwright.sync_api import sync_playwright
srv.start(8770); B="http://127.0.0.1:8770"
# size / compression
JS="""()=>new Promise(r=>setTimeout(()=>{const e=performance.getEntriesByType('resource').find(e=>e.name.includes('.css'));const p=performance.getEntriesByType('paint').find(x=>x.name=='first-contentful-paint');
 r({enc:e.encodedBodySize,dec:e.decodedBodySize,xfer:e.transferSize,rEnd:Math.round(e.responseEnd),fcp:Math.round(p.startTime)})},700))"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for label,q in [('pretty 10k rules','n=10000'),('minified 10k rules','n=10000&min=1'),('pretty gzip','n=10000&gz=1'),('minified gzip','n=10000&min=1&gz=1'),('minified 100k rules','n=100000&min=1'),]:
        srv.PAGES['s']=f"<link rel=stylesheet href='{B}/big.css?{q}'><p class=c5>x</p>"
        rs=[]
        for i in range(4):
            pg=b.new_page(); pg.goto(B+'/page/s'); rs.append(pg.evaluate(JS)); pg.close()
        rs=rs[1:]; r=rs[0]
        print(f"{label:22s} encoded {r['enc']:>8} decoded {r['dec']:>8}  responseEnd->FCP median {st.median(x['fcp']-x['rEnd'] for x in rs):.0f} ms")
    # coverage
    srv.PAGES['c']=f"<link rel=stylesheet href='{B}/big.css?n=300&min=1'><style>.a{{color:red}}.b{{color:blue}}@media print{{.p{{color:#000}}}}.c5{{margin:1px}}</style><p class='a c5'>x</p>"
    pg=b.new_page(); cdp=pg.context.new_cdp_session(pg); cdp.send('DOM.enable'); cdp.send('CSS.enable'); cdp.send('CSS.startRuleUsageTracking')
    pg.goto(B+'/page/c'); time.sleep(.4)
    heads={}
    cdp.on('CSS.styleSheetAdded',lambda e:heads.__setitem__(e['header']['styleSheetId'],e['header']['sourceURL'] or 'inline'))
    res=cdp.send('CSS.stopRuleUsageTracking')['ruleUsage']
    by={}
    for r in res: by.setdefault(r['styleSheetId'],[0,0]); by[r['styleSheetId']][0 if r['used'] else 1]+=1
    print('coverage (used, unused) per sheet:',by, 'n rules',len(res))
    # in-page rule count
    print(pg.evaluate("[...document.styleSheets].map(s=>[s.href?'link':'inline',s.cssRules.length])"))
    b.close()
```

Server (`srv.py`) used by all of them: it sleeps for the `d` query parameter before answering, serves generated CSS (`n` rules, `min`, `gz`), two generated test fonts and registered pages.

---

## 8. Real-world applications

1. A marketing site with one 400 KB stylesheet: gzip takes most of it; the real fix is splitting the part for the first view.
2. An app shell: the framework's per-route CSS makes one blocking link per route; check the waterfall for `@import` introduced by a component library.
3. Brand fonts: preload one or two files, `swap` or `optional`, and adjusted fallbacks.
4. Third-party CSS (a fonts or widget host): a blocking link to another origin adds a connection setup; preconnect is the hint (reported in web.dev; not measured here).
5. CI: fail the build if a stylesheet in the head exceeds a size budget (judgment).

---

## 9. Alternatives and trade-offs

| Option | Gain | Cost |
|---|---|---|
| Inline critical CSS | no request for first view | not cacheable; build complexity; duplication |
| `media=print` / `preload` swap | first paint not held | needs JS; flash of unstyled content; CSP |
| One bundled file | one request | the whole file blocks first paint |
| Many small files | cache granularity | more requests; chained discovery if `@import` |
| `font-display: swap` | text visible now | shift unless metrics match |
| `font-display: optional` | no shift | a first visit may never show the web font (measured) |
| Preload | font early | double fetch if wrong; delayed first paint (unexplained) |
| System fonts | zero font cost | no brand typeface |

---

## 10. Common mistakes and misconceptions

1. Treating "render-blocking" as one thing: it can mean first paint, DOMContentLoaded or load.
2. `@import` in the main stylesheet (serial waterfall).
3. Preloading a font without `crossorigin`, or with a URL that differs from the CSS (two fetches).
4. Preloading everything; preload competes with other requests (reported).
5. Deleting "unused" CSS that a state or another route needs.
6. Minifying as the main fix on a compressed connection (2.3% in the measurement).
7. Using Playwright `screenshot()` to observe font loading: it waits for fonts.
8. Assuming `font-display: swap` is free: it moves layout unless the fallback is matched.
9. Expecting `optional` to show the web font on the first visit.

---

## 11. Debugging techniques

- Network panel waterfall: look for a request that starts only after another ended (chains).
- Performance panel: the timings for FP/FCP and the render-blocking marks; in the page, `performance.getEntriesByType('resource')` has `renderBlockingStatus`.
- `document.fonts.status` and `[...document.fonts].map(f => f.status)` for font state.
- Coverage (DevTools) for unused rules; remember its limits (4.4).
- Layout shift entries (L49) to confirm a font swap shifts.
- Throttle the network in DevTools to see the effect of a 3 s font timeout; the effect is Chrome-specific.

---

## 12. Best practices

1. Know which clock you are optimizing.
2. Keep the render-blocking CSS small and cacheable; inline only what is critical.
3. No `@import` in production CSS.
4. Preload only late-discovered critical fonts, with `crossorigin` and the exact URL.
5. Choose `font-display` deliberately; match the fallback metrics.
6. Compress with gzip or brotli; do not rely on minification alone.
7. Measure on a throttled network, on real devices, in more than one browser.
8. Treat unused-CSS numbers as leads, not deletions.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153.

**E1.** A 800 ms stylesheet in the head against one at the end of the body: which holds first paint, and what does the other hold?
<details markdown="1"><summary>Answer</summary>The head one holds first paint (852 ms); the body one held DOMContentLoaded and load (824 ms) but not first paint (40 ms).</details>

**E2.** Two 400 ms stylesheets as parallel links against chained by `@import`: first paint?
<details markdown="1"><summary>Answer</summary>About 440 ms against about 848 ms.</details>

**E3.** What happens to the load event in the `media=print` swap, and in the `preload` swap?
<details markdown="1"><summary>Answer</summary>The `media=print` swap still waited (about 823 ms); the preload swap did not (23 ms).</details>

**E4.** With `font-display: fallback` and a font that arrives after the swap period, what do you see?
<details markdown="1"><summary>Answer</summary>The fallback forever on that page view, although the font loaded (width stayed 80).</details>

**E5.** A preloaded font without `crossorigin`: how many requests?
<details markdown="1"><summary>Answer</summary>Two (the server counted two; the second started at 419 ms).</details>

**E6.** Does `size-adjust` alone make a fallback match a web font in height?
<details markdown="1"><summary>Answer</summary>No; width matched, height did not (check 7). Add the ascent and descent overrides (check 8).</details>

**E7.** What does the rule-usage tracking return for unused rules?
<details markdown="1"><summary>Answer</summary>Nothing: only used rules were listed; unused is total minus used.</details>

**E8.** Where can an `@import` appear, and what happens elsewhere?
<details markdown="1"><summary>Answer</summary>Before other rules; later it is dropped by the parser (check 18), and `insertRule` throws `HierarchyRequestError` (check 17).</details>

**E9 (project; you run it).** Take one of your Next.js or Angular pages. Record first paint, DOMContentLoaded and load; list every blocking stylesheet; find one chain; check whether the font preload has `crossorigin`. Report which change you would make first and why. *Not marked complete until you confirm.*

---

## 14. Active recall (without looking)

1. Which three clocks can CSS hold back, and what holds each?
2. Why did the `@import` chain take the sum of its parts?
3. Which `font-display` values can leave the fallback permanently, and why?
4. Why does preload need `crossorigin` for fonts?
5. What do you need to match a fallback font in both directions?
6. What does the rule-usage tracking report, and what can it not know?
7. How much did gzip and minification each save in the measurement?
8. What is unexplained in this lesson?

---

## 15. Interview preparation

1. *What does "render-blocking" mean for CSS?* Distinguish first paint from DOMContentLoaded and load; head links block first paint.
2. *How do you load non-critical CSS?* Inline critical, `media` or `preload` swap, with the costs.
3. *Why is `@import` bad?* Late discovery and serial requests; show the chain.
4. *Explain `font-display`.* Block, swap and failure periods; keyword differences; the `optional` and `fallback` consequences.
5. *How do you avoid font-swap layout shift?* Metric-matched fallback or `optional`; verify with layout-shift entries.
6. *How do you find unused CSS safely?* Coverage with states and routes; treat as leads.
7. *What would you not claim?* Network numbers from a localhost test.

---

## 16. Key takeaways

- The head link blocks first paint; the body link blocks DOMContentLoaded; `media` and preload swaps do not hold first paint.
- `@import` is serial: two 400 ms files cost about 850 ms against about 440 ms in parallel.
- Gzip removed 87% of the bytes; minification added little on top.
- `auto` behaved as `block`; `fallback` and `optional` can leave the fallback in place although the font loaded.
- Preload without `crossorigin` or with a different URL fetches twice.
- `size-adjust` fixes width; the overrides fix height.
- Unused-CSS numbers are leads, not a delete list.
- Unexplained: preload delaying first paint; `blocking=render` in the body; `translateZ(0)` layer reason (L48).

---

## 17. References

- web.dev: [Defer non-critical CSS](https://web.dev/articles/defer-non-critical-css), [Extract critical CSS](https://web.dev/articles/extract-critical-css), [Optimize resource loading](https://web.dev/learn/performance/optimize-resource-loading), [Eliminate render-blocking resources](https://web.dev/render-blocking-resources), [Preload critical assets](https://web.dev/articles/preload-critical-assets), [Resource hints](https://web.dev/learn/performance/resource-hints), [CSS size-adjust](https://web.dev/articles/css-size-adjust).
- MDN: [font-display](https://developer.mozilla.org/docs/Web/CSS/@font-face/font-display), [`rel="preload"`](https://developer.mozilla.org/docs/Web/HTML/Link_types/preload), [`FontFace.display`](https://developer.mozilla.org/docs/Web/API/FontFace/display).
- Chrome: [Controlling font performance with font-display](https://developer.chrome.com/blog/font-display), [Improved font fallbacks](https://developer.chrome.com/blog/font-fallbacks).
- In this course: [Lesson 14](14_fonts_and_webfonts.md), [Lesson 47](47_parsing_dom_cssom_style.md), [Lesson 48](48_layout_paint_composite.md), [Lesson 49](49_rendering_in_devtools.md).

*Say `next` for Lesson 51 — Rendering Performance, Containment, `content-visibility`.*
{% endraw %}
