---
layout: default
title: "Lesson 29 — Responsive Principles and Media Queries"
---
# Lesson 29 — Responsive Principles and Media Queries

> Module 10 — Responsive design · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R04 — Layout Systems](R04_review_layout.md) · Next: Lesson 30 — Fluid Layouts and Responsive Images *(say `next`)*

**Prerequisites:** [Lesson 28](28_flex_vs_grid_layouts.md) (layouts to adapt), [Lesson 26](26_grid_sizing_autoplacement.md) (`auto-fit`: layouts that adapt without queries), [Lesson 08](08_units.md) (`em`/`rem`, viewport units), [Lesson 03](03_specificity_and_importance.md) (specificity: media queries add none, so order decides ties).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1 unless stated), 2026-11-25, using Playwright viewport/emulation and `matchMedia()`. The playground in section 7 is one page with a **self-checking console script**: it passes 12/12 (each frame is its own viewport), and I verified that changing a breakpoint, changing the `em` query, and removing the resize each make the matching check fail. Mobile behaviour (viewport meta, touch media features) was measured with Chrome's mobile emulation, not on a physical phone, and OS-level preferences (dark mode, reduced motion, contrast) were measured through Playwright's emulation switches, not by changing OS settings. Only Chrome was measured; support facts from other browsers come from the sources cited.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L28)* Flex wrap vs grid `auto-fit`: what are the widths on the second line of five items in 700px?
2. *(L26)* Write the responsive card grid that needs no media query.
3. *(L28)* In an app shell, why does `1fr` not make `main` scroll, and what are two fixes?
4. *(L27)* What is the argument order of `place-self`?
5. *(L08)* `em` vs `rem` for `padding`; `vh` vs `dvh`?
6. *(L03)* Two rules with equal specificity, one inside `@media (min-width: 600px)`: which wins when the query matches, and why?

(Answers: 1. flex 350 / 350, grid 233.33 / 233.33 · 2. `repeat(auto-fit, minmax(min(100%, W), 1fr))` · 3. the row's floor is the content's minimum; `minmax(0, 1fr)` and/or `overflow: auto` on the scroller · 4. `<align> <justify>` · 5. `em` is the element's own font size for `padding` (parent's for `font-size`); `rem` is the root's; `vh` is the large viewport, `dvh` follows the dynamic toolbar state · 6. the later one in source order: `@media` adds no specificity, so order decides.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain what "responsive" means in layers: flexible layout, flexible media, **conditional rules** (media queries), and user-preference adaptation.
2. Configure the viewport correctly and say what a mobile browser does without the `<meta name="viewport">` tag.
3. Write media queries in both the legacy (`min-width`) and range (`width >= 600px`) syntax, combine them with `and`, `,`, `or`, `not`, and predict boundary behaviour exactly.
4. Choose breakpoints with a content-driven method, use mobile-first layering, and avoid the classic overlap/gap bugs.
5. Explain which unit a media query uses for `em`/`rem` and why.
6. Use user-preference and input media features (`prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`, `hover`, `pointer`, `resolution`, `orientation`) correctly.
7. Observe and react to query changes from JavaScript with `matchMedia` and its `change` event.
8. Audit a page's media rules with `mqReport()`.

---

## 2. Context and motivation

A page is read on screens from watches to ultrawide monitors, with mice, fingers or keyboards, in light or dark mode, with or without motion. A fixed layout fails on most of them. Responsive design is the set of techniques that keeps one document usable across that range.

Two layers matter for engineers working in Angular, React or Next.js:

- **The browser's environment** (viewport size, input devices, user preferences). Media queries answer questions about this; they work in CSS alone, so they work with server rendering and no hydration. (Container queries, L31, answer questions about a *component's* container instead.)
- **The component's own constraints** (intrinsic layouts from L25–L28, fluid type from L16, responsive images in L30).

Support (from sources fetched today): the **range syntax** shipped in Chrome 104, Edge 104, Firefox 102 and Safari 16.4 (web.dev), and is described as Baseline Widely available; **`prefers-reduced-motion`** is Baseline Widely available, available across browsers since January 2020 (MDN). I did not look up Baseline dates for the other features in this lesson; I measured in Chrome 153 that every query I used parses and evaluates.

---

## 3. Conceptual explanation (mental model)

**A media query is a yes/no question the browser asks about its environment, and re-asks whenever the environment changes.**

- The question is built from a **media type** (`all`, `screen`, `print`) and **media features** (`width`, `hover`, `prefers-color-scheme`, …) joined by logic.
- The answer is a boolean. While it is true, the rules inside the `@media` block take part in the cascade; when it becomes false they stop. Nothing else changes: **no specificity is added** (so order and specificity still decide conflicts).
- The environment is the **viewport / device / user**, not the element. A component placed in a narrow sidebar on a wide screen cannot ask "am I narrow?" with a media query: that is the job of container queries (L31).

A second mental model, for breakpoints: **a breakpoint is where your content stops working, not where a device starts.** Resize the window until the layout breaks (a line gets too long, items collide, a column is too narrow), and put the breakpoint there.

---

## 4. Technical explanation

### 4.1 The viewport and the meta tag

On a mobile browser, a page without a viewport declaration is laid out in a wide **layout viewport** and then scaled down to fit. Measured with Chrome's mobile emulation (390 × 844 device, DPR 2):

| `<meta name="viewport" content="…">` | `innerWidth` | `(min-width: 600px)` | Visual viewport scale |
|---|---|---|---|
| none | **980** | true | (scaled down) |
| `width=device-width` | **390** | false | 1 |
| `width=device-width, initial-scale=1` | **390** | false | 1 |
| `width=600` | **600** | true | **0.65** (390 / 600) |
| `width=device-width, initial-scale=0.5` | **780** | true | 0.5 |
| `initial-scale=1` (no width) | **390** | false | 1 |

So without the tag, **every mobile-width media query is evaluated against 980px**, and your "mobile layout" never appears. The standard declaration is:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Do not add `user-scalable=no` or `maximum-scale=1`: they block pinch zoom, which users with low vision rely on (accessibility principle; I did not measure the zoom behaviour). The `initial-scale=1`-only row is what Chrome did; I would not rely on it in other browsers.

### 4.2 Syntax

```css
@media <type>? and? <condition> { … }
```

- **Types:** `all` (default), `screen`, `print`. In my run `screen` matched, `print` did not, and `speech` did not. With print emulation on, `print` matched and `screen` did not.
- **Legacy features:** `(min-width: 600px)`, `(max-width: 600px)`, `(min-height: …)`, `(orientation: portrait)`.
- **Range syntax (Media Queries Level 4):** `(width >= 600px)`, `(width < 600px)`, `(400px <= width <= 800px)`, `(600px < width)`.
- **Logic:** `and`; **comma** = or between whole queries (`screen and (min-width: 600px), print`); **`or`** between conditions (`(width < 400px) or (width > 800px)`); `not` before a whole query or before a parenthesised condition (`not (width > 600px)`); `only` hides a query from very old browsers (`only screen`).

Measured parse behaviour (the `.media` string a browser gives back, and whether it matched at width 500):

| Query | Result |
|---|---|
| `(width < 400px) or (width > 800px)` | valid, kept as written, false at 500 |
| `not (width > 600px)` | valid, **true** at 500 |
| `screen and (min-width:600px), print` | valid (normalised to `screen and (min-width: 600px), print`), false |
| `only screen` | valid, true |
| `(min-width:600px) and (foo)` | kept as written, **false** (unknown feature) |
| `not (foo)` | kept as written, **false** (an unknown feature is neither true nor false, so `not` does not turn it true) |
| `min-width:600px` (no parentheses) | **`not all`** (invalid: never matches) |
| `(min-width: 600px) and not (hover: hover)` | **`not all`** (invalid: write `and (not (hover: hover))`) |

Two practical consequences: a typo or a missing parenthesis silently disables the whole block, and `matchMedia` cannot tell you whether a browser *supports* a feature (an unknown feature and a non-matching one both return `matches: false` with the text preserved).

### 4.3 Boundaries: exact behaviour at 599 / 600 / 601px

Measured:

| Query | 599 | 600 | 601 |
|---|---|---|---|
| `(min-width: 600px)` | false | **true** | true |
| `(max-width: 600px)` | true | **true** | false |
| `(width >= 600px)` | false | true | true |
| `(width < 600px)` | true | **false** | false |
| `(width > 600px)` | false | false | true |
| `(400px <= width <= 800px)` | true | true | true |
| `(max-width: 599.98px)` | true | **false** | false |
| `(width: 600px)` | false | true | false |

The legacy pair `min-width: 600px` / `max-width: 600px` **overlaps at exactly 600** (both true), which is the source of "my two layouts apply at once" bugs. The classic workaround, `max-width: 599.98px`, works but looks like a typo. The range syntax removes the problem: `(width < 600px)` and `(width >= 600px)` are exact complements. Use `<`/`>=` pairs for mutually exclusive ranges.

### 4.4 Units in media queries

`em` and `rem` in a media query are **not** the page's font size: they use the browser's initial value (16px by default), so changing `html { font-size: 20px }` in your CSS does not move the breakpoint. Measured at a 700px viewport with `html { font-size: 20px }`: `(min-width: 40em)` was **true** (a 640px breakpoint; with 20px it would be 800px and false). The same was true for `rem`.

Why it matters: a breakpoint in `em`/`rem` scales with the user's *default* font-size setting (the spec says the initial value is the user's default); a breakpoint in `px` does not. I measured the first half (CSS font-size is ignored) but I did not change the browser's default font-size setting, so the second half is spec-based. The usual guidance (engineering judgment) is to write breakpoints in `em` or `rem` so text-heavy layouts switch earlier for users who enlarge their default text; keep a single convention across the codebase.

### 4.5 Mobile-first layering

Write the base styles for the smallest layout, then add rules as space grows:

```css
.g { display: grid; grid-template-columns: 1fr; }
@media (width >= 600px) { .g { grid-template-columns: 1fr 1fr; } }
@media (width >= 900px) { .g { grid-template-columns: repeat(3, 1fr); } }
```

Measured in three frames: width 500 → **1** column, 700 → **2**, 1000 → **3**. Because each rule only *adds*, the cascade stays simple (later rules override earlier ones at equal specificity), small screens download and parse no overrides they do not need, and an unmatched query leaves a usable layout. Desktop-first (`max-width`) works too but forces you to undo desktop styles at every smaller step, and it makes the overlap issue of 4.3 more likely.

### 4.6 Choosing breakpoints

Engineering judgment (not a measurement):

1. Start with the intrinsic tools (flex wrap, `auto-fit`, `clamp()`, `minmax()`); they remove many breakpoints.
2. Add a breakpoint **where the content breaks**: line length, collisions, tap targets, a column that becomes too narrow.
3. Keep few (often 2–4) and name them by purpose (`--bp-nav`, `--bp-sidebar`), not by device.
4. Use ranges/`min-width` in `em`/`rem`.
5. When the problem belongs to one component, use a container query (L31) instead of a viewport query.

(CSS custom properties cannot be used inside a media query condition: that is a specified limitation I did not re-measure; define breakpoints in a design-token file or the build tool.)

### 4.7 Feature families and what I measured

| Family | Features | Measured in Chrome 153 |
|---|---|---|
| Viewport | `width`, `height`, `aspect-ratio`, `orientation`, `device-width` (legacy) | orientation: 800 × 600 → landscape; 600 × 800 → portrait; **600 × 600 → portrait** (square counts as portrait) |
| Display | `resolution`, `color-gamut`, `dynamic-range`, `display-mode` | DPR 2: `(min-resolution: 2dppx)`, `(min-resolution: 192dpi)` and `(-webkit-min-device-pixel-ratio: 2)` true; `(min-resolution: 3dppx)` false |
| Input | `hover`, `any-hover`, `pointer`, `any-pointer` | desktop: `hover: hover`, `pointer: fine`; touch mobile emulation: **`hover: none`, `pointer: coarse`**, `any-pointer: coarse` |
| User preferences | `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast`, `forced-colors`, `prefers-reduced-data`, `prefers-reduced-transparency`, `inverted-colors` | emulated: `dark` true / `light` false when dark; `(prefers-reduced-motion)` with no value equals `reduce` (true when reduce is set); `forced-colors: active` true; `prefers-contrast: more` true |
| Environment | `scripting`, `update`, `overflow-block`, `overflow-inline` | `(scripting: enabled)`, `(update: fast)`, `(overflow-block: scroll)` true on desktop |

Rules of thumb:

- **`hover`/`pointer` describe the *primary* input; `any-hover`/`any-pointer` describe all inputs.** On hybrid devices, gate hover-only UI with `(hover: hover)` but do not remove touch affordances based on `pointer: fine` alone (judgment).
- **Preferences are requests, not facts:** respect `prefers-reduced-motion` by removing non-essential motion, not by breaking function.
- `resolution` is how you target high-density images in CSS (`image-set()` and `srcset` are L30).

### 4.8 `matchMedia` and the `change` event

```js
const mq = window.matchMedia('(min-width: 800px)');
mq.matches;                                   // boolean now
mq.addEventListener('change', e => { /* e.matches, e.media */ });
```

Measured: a listener on `(min-width: 800px)` while the viewport went 1000 → 700 → 900 → 950 received exactly **two** events: `false` at 700 and `true` at 900. The event fires **only when the result flips**, not on every resize. So use `resize` observers for continuous values and `matchMedia` for threshold logic.

For Next.js/React (judgment, not measured): the server does not know the viewport, so a hook that returns `matchMedia(...).matches` during render cannot match the server HTML and can cause hydration mismatches and layout flashes. Prefer CSS (`@media`) for layout and style, and use JS only for behaviour that truly needs it, reading the value after mount.

### 4.9 Viewport width and the scrollbar

The media `width` is the **viewport width including a classic (non-overlay) scrollbar**. Measured with a visible scrollbar in my environment: `innerWidth` was **800**, `document.documentElement.clientWidth` was **785** (a 15px scrollbar), `(width: 800px)` was true and `(width: 785px)` was false. The usable layout width is therefore smaller than the number the query tests; keep a margin when a breakpoint is tight. I expect no such gap with overlay scrollbars, but I did not measure it (my default headless run hides scrollbars).

### 4.10 Print and other media types

`@media print { … }` applies when printing. Measured: with print emulation, `matchMedia('print')` matched and `screen` did not. Typical rules: hide navigation, remove backgrounds, show link URLs. `@page` rules and print layout details are outside this lesson (not measured).

### 4.11 Source classification

| Claim | Class | Basis |
|---|---|---|
| Boundary table (599/600/601) | Standard | Media Queries Level 4; measured |
| Range syntax support (Chrome 104, Edge 104, Firefox 102, Safari 16.4) | Reported | web.dev, fetched today |
| `prefers-reduced-motion` Baseline Widely available since January 2020 | Reported | MDN, fetched today |
| `em`/`rem` use the initial font size in queries | Standard | measured (CSS font-size ignored); the user-default part is spec-based |
| Viewport meta table | Implementation behaviour | Chrome mobile emulation only |
| Preference queries | Standard | measured through Playwright emulation |
| Hover/pointer on touch | Standard | measured with mobile emulation, not a real phone |
| `matchMedia` fires `change` on flips only | Standard | measured |
| Scrollbar vs `width` | Implementation/OS | measured with a classic 15px scrollbar |
| Hydration problems with `useMediaQuery` | **Engineering judgment** | not measured |
| Breakpoint advice, naming | **Engineering judgment** | not a measurement |
| Custom properties not usable in media conditions | **Spec statement, not re-measured** | |

---

## 5. Syntax and examples

```css
/* Mobile-first layout with exact, non-overlapping ranges */
.nav            { display: grid; }
@media (width >= 48em)          { .nav { display: flex; gap: 1rem; } }

/* A bounded range */
@media (40em <= width < 64em)   { .sidebar { display: none; } }

/* Motion and contrast preferences */
.card           { transition: transform .2s; }
@media (prefers-reduced-motion: reduce) { .card { transition: none; } }
@media (prefers-contrast: more)         { .card { border: 2px solid; } }

/* Dark mode via media query (a manual toggle needs more: L34) */
:root           { color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg: #111; --fg: #eee; } }

/* Hover-only affordances where hover exists */
@media (hover: hover) and (pointer: fine) { .row:hover { background: #eef; } }

/* High-density asset */
@media (min-resolution: 2dppx) { .logo { background-image: url(logo@2x.png); } }

/* Print */
@media print { nav, .ads { display: none; } a[href]::after { content: " (" attr(href) ")"; } }
```

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="wide.css" media="(width >= 64em)">
```

Notes:

- A stylesheet with a `media` attribute may still be downloaded even when it does not apply; do not use it as a performance trick without measuring (I did not measure it here).
- A rule written outside the right query by accident is the most common bug: use `mqReport()` (section 7).
- `color-scheme` and a manual theme switch are covered with custom properties in L34.

---

## 6. Step-by-step behavior: what the browser does

1. **Parse:** each `@media` prelude is parsed into a media query list. Invalid queries become `not all` (measured), so their rules never apply.
2. **Evaluate:** each query is evaluated against the current environment (viewport in CSS px including a classic scrollbar, device features, user preferences). A comma list is true if any query is true.
3. **Cascade:** rules from true queries join the cascade like any other rule. No specificity is added; source order breaks ties.
4. **Style, layout, paint:** normal pipeline (L01).
5. **Observe:** when the environment changes (resize, rotation, zoom, preference toggled), the browser re-evaluates; if any result flips, styles are recalculated and `MediaQueryList` `change` listeners run once per flipped list.

Trace (playground, frame 700px wide, mobile-first block above): `(width >= 600px)` is true, `(width >= 900px)` is false → the grid has two columns (measured 2). Widen the frame to 1000 → the second query flips and the grid has three.

---

## 7. Visual demonstration: the playground and the media-rule audit

Save as `media-playground.html` and open it. It prints PASS/FAIL per check and `12 / 12` at the end, and shows live preference queries for your window.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L29 media query playground</title>
<style>
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  iframe { border: 0; outline: 1px solid #357; background: #fff; margin: 0 8px 8px 0; vertical-align: top; }
  #pass { font-weight: 700; }
  #prefs span { display: inline-block; margin-right: 12px; }
  .on { color: #070; font-weight: 700; }
</style>

<h3>Each frame is its own viewport: its width is the number the media queries see</h3>
<div id="frames"></div>

<h3>Live user-preference and input queries for <em>this</em> window (toggle them in DevTools → Rendering → Emulate)</h3>
<p id="prefs"></p>

<p id="pass">running checks…</p>
<script>
  const frames = document.getElementById('frames');
  const make = (w, h, css = '', html = '<div class="g"><i>1</i><i>2</i><i>3</i></div>') => new Promise(res => {
    const f = document.createElement('iframe');
    f.style.width = w + 'px'; f.style.height = h + 'px'; f.scrolling = 'no';
    f.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0}${css}</style>${html}`;
    f.onload = () => res(f); frames.append(f);
  });
  const mm = (f, q) => f.contentWindow.matchMedia(q).matches;
  const cols = f => getComputedStyle(f.contentDocument.querySelector('.g')).gridTemplateColumns.split(' ').length;
  const MOBILE_FIRST = `.g{display:grid;grid-template-columns:1fr}
    @media (width >= 600px){.g{grid-template-columns:1fr 1fr}}
    @media (width >= 900px){.g{grid-template-columns:repeat(3,1fr)}}`;

  (async () => {
    const [m500, m700, m1000] = await Promise.all([500, 700, 1000].map(w => make(w, 40, MOBILE_FIRST)));
    const [b599, b600, b601] = await Promise.all([599, 600, 601].map(w => make(w, 20)));
    const em = await make(700, 20, 'html{font-size:20px}');
    const land = await make(300, 200), port = await make(200, 300), sq = await make(200, 200);
    const grow = await make(500, 20);
    const checks = [
      ['1 mobile-first: 500 → 1 column, 700 → 2, 1000 → 3', () => cols(m500) === 1 && cols(m700) === 2 && cols(m1000) === 3],
      ['2a at 600: min-width:600 and max-width:600 are both true (the ranges overlap)', () => mm(b600, '(min-width:600px)') && mm(b600, '(max-width:600px)')],
      ['2b at 600: (width < 600px) is false, (width >= 600px) is true', () => !mm(b600, '(width < 600px)') && mm(b600, '(width >= 600px)')],
      ['2c at 599 and 601: (width >= 600px) is false then true', () => !mm(b599, '(width >= 600px)') && mm(b601, '(width >= 600px)')],
      ['2d max-width:599.98px is the old way to say "below 600" (true at 599, false at 600)', () => mm(b599, '(max-width:599.98px)') && !mm(b600, '(max-width:599.98px)')],
      ['3 em in a media query is the initial 16px, not html{font-size:20px}', () => mm(em, '(min-width:40em)')],
      ['4a unknown feature in a list never matches but keeps its text', () => { const q = matchMedia('(min-width: 600px) and (foo)'); return q.matches === false && q.media.includes('foo'); }],
      ['4b a query without parentheses is "not all"', () => matchMedia('min-width:600px').media === 'not all'],
      ['4c "and not (...)" is invalid: "not all"', () => matchMedia('(min-width: 600px) and not (hover: hover)').media === 'not all'],
      ['4d level-4 "or" parses', () => matchMedia('(width < 400px) or (width > 800px)').media !== 'not all'],
      ['5 orientation: 300x200 landscape, 200x300 portrait, 200x200 portrait', () => mm(land, '(orientation: landscape)') && mm(port, '(orientation: portrait)') && mm(sq, '(orientation: portrait)')],
    ];
    let result = 0;
    const list = grow.contentWindow.matchMedia('(min-width: 600px)');
    const changed = new Promise(res => { list.addEventListener('change', e => res(e.matches)); setTimeout(() => res(null), 1500); });
    grow.style.width = '700px';
    checks.push(['6 resizing a viewport across the breakpoint fires one "change" event with matches = true', async () => (await changed) === true]);
    let ok = 0;
    for (const [n, f] of checks) { let r = false; try { r = await f(); } catch (e) {} ok += r; console.log(r ? 'PASS' : 'FAIL', n); }
    document.getElementById('pass').textContent = ok + ' / ' + checks.length + ' checks pass';
    console.log(ok + ' / ' + checks.length);

    const prefs = ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)', '(prefers-contrast: more)', '(forced-colors: active)',
      '(hover: hover)', '(pointer: coarse)', '(any-pointer: fine)', '(orientation: landscape)', '(min-resolution: 2dppx)'];
    const out = document.getElementById('prefs'), draw = () => out.innerHTML = prefs.map(q => `<span class="${matchMedia(q).matches ? 'on' : ''}">${q} → ${matchMedia(q).matches}</span>`).join('<br>');
    draw(); prefs.forEach(q => matchMedia(q).addEventListener('change', draw));
  })();
</script>
```

`mqReport()` prints the environment (size, DPR, viewport meta, orientation, hover/pointer, dark mode, reduced motion) and a table of every `@media` rule in the document's readable stylesheets with whether it matches now. Nested `@media` rules are indented. Measured on a test page at 700px: `(width >= 600px)` matched, the nested `(hover: hover)` matched, `print` did not.

```js
function mqReport(doc = document) {
  const win = doc.defaultView, rows = [];
  const walk = (rules, sheet, depth) => [...rules].forEach(r => {
    if (r.media) rows.push({ sheet: sheet, query: ' '.repeat(depth * 2) + r.media.mediaText, matches: win.matchMedia(r.media.mediaText).matches, rules: r.cssRules ? r.cssRules.length : 0 });
    if (r.cssRules) walk(r.cssRules, sheet, depth + (r.media ? 1 : 0));
  });
  [...doc.styleSheets].forEach((s, i) => { try { walk(s.cssRules, s.href ? s.href.split('/').pop() : 'inline#' + i, 0); } catch (e) { rows.push({ sheet: s.href, query: '(cross-origin: cannot read rules)', matches: '?', rules: '?' }); } });
  console.log({ innerWidth: win.innerWidth, clientWidth: doc.documentElement.clientWidth, innerHeight: win.innerHeight, dpr: win.devicePixelRatio,
    meta: (doc.querySelector('meta[name=viewport]') || {}).content || '(no viewport meta)',
    orientation: win.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape',
    hover: ['hover', 'none'].find(v => win.matchMedia(`(hover: ${v})`).matches), pointer: ['fine', 'coarse', 'none'].find(v => win.matchMedia(`(pointer: ${v})`).matches),
    dark: win.matchMedia('(prefers-color-scheme: dark)').matches, reduceMotion: win.matchMedia('(prefers-reduced-motion: reduce)').matches });
  console.table(rows);
}
```

Cross-origin stylesheets cannot be read; the helper reports them as unreadable. For DevTools: the device toolbar emulates viewport and touch; Rendering → Emulate CSS media feature switches `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast`, `forced-colors` and print.

---

## 8. Real-world applications

- **Navigation:** stacked on small screens, a flex row when there is room (the nav example in 5).
- **Layout reflow:** grid column counts and shell areas (L27–L28) changed at content-driven breakpoints.
- **Dark mode and contrast:** `prefers-color-scheme` and `prefers-contrast` as defaults, with a manual override layered on top (L34).
- **Motion:** `prefers-reduced-motion` disables parallax and large transitions (L36–L38).
- **Touch vs mouse:** larger hit targets and no hover-only menus on `pointer: coarse` / `hover: none`.
- **Print stylesheets** for invoices and articles.
- **Frameworks:** Tailwind, Bootstrap and Angular Material expose mobile-first `min-width` prefixes/mixins; knowing the underlying query tells you what they compile to (I did not look up their default breakpoint values today).

---

## 9. Alternatives and trade-offs

| Need | Tool | Trade-off |
|---|---|---|
| Layout adapts to the viewport | media queries | global, simple, no JS |
| Component adapts to its container | container queries (L31) | needs a containment context |
| Adapt without any breakpoint | intrinsic layout (`auto-fit`, `clamp()`, flex wrap) | less art direction |
| Different image per viewport | `srcset`/`sizes`/`<picture>` (L30) | HTML, not CSS |
| React to a threshold in code | `matchMedia` | JS, SSR concerns |
| Continuous measurement | `ResizeObserver` | per-element, JS |

---

## 10. Common mistakes and misconceptions

1. **Missing viewport meta:** mobile queries see 980px (measured).
2. **`user-scalable=no`** to "fix" layout bugs; it removes zoom.
3. **Overlapping `min-width`/`max-width` at the same number** (both true at 600).
4. **Missing parentheses** or `and not (…)`: the query becomes `not all`.
5. **Assuming `em` in a query follows your CSS `font-size`** (it uses the initial 16px).
6. **Device-based breakpoints** instead of content-based.
7. **Desktop-first piles of overrides.**
8. **Hover-only functionality** with no touch path.
9. **Treating `prefers-*` as optional decoration**; they are accessibility requirements.
10. **Hydration mismatch** from `matchMedia` in render.

---

## 11. Debugging techniques

1. Run `mqReport()`: which queries match right now, what the viewport meta is, what the real `innerWidth` is.
2. Compare `innerWidth` and `documentElement.clientWidth` (scrollbar).
3. In DevTools, use the device toolbar and the Rendering panel's media emulation; the Styles pane groups rules under their `@media` condition.
4. If a block never applies, check the query's `.media` string with `matchMedia('...').media`: `not all` means a syntax error.
5. If two layouts apply at once, look for overlapping `min-`/`max-` boundaries or reversed order.
6. If mobile shows the desktop layout, check the viewport meta first.

---

## 12. Best practices

- Always include `<meta name="viewport" content="width=device-width, initial-scale=1">`; never block zoom.
- Mobile-first, with range syntax (or paired `min-width`/`<` ranges) and `em`/`rem` breakpoints.
- Few, content-driven breakpoints; prefer intrinsic layouts first.
- Respect `prefers-reduced-motion`, `prefers-contrast`, `prefers-color-scheme`, `forced-colors`.
- Gate hover effects on `(hover: hover)`; never make hover the only path.
- Use container queries for component-level adaptation.
- Keep breakpoint values in one place (tokens or build config).
- Test on real devices and at 200% zoom, not only with the emulator.

---

## 13. Exercises

Predict first, then check. E1–E10 were measured in Chrome 153.

**E1.** At a 600px viewport, which are true: `(min-width:600px)`, `(max-width:600px)`, `(width<600px)`, `(width>=600px)`, `(width>600px)`?
<details markdown="1"><summary>Answer</summary>True, true, false, true, false.</details>

**E2.** `(max-width: 599.98px)` at 599, 600 and 601? Rewrite `(min-width:400px) and (max-width:800px)` with the range syntax.
<details markdown="1"><summary>Answer</summary>True, false, false. `(400px <= width <= 800px)` (true at 599, 600 and 601, the three points I measured).</details>

**E3.** Mobile-first block: 1 column, 2 columns at `>= 600px`, 3 at `>= 900px`. Columns at 500, 700 and 1000?
<details markdown="1"><summary>Answer</summary>1, 2 and 3.</details>

**E4.** `html { font-size: 20px }`, viewport 700px, `(min-width: 40em)`: true or false, and what is the breakpoint in px?
<details markdown="1"><summary>Answer</summary>True; the breakpoint is 640px (16px × 40), not 800.</details>

**E5.** Mobile emulation, 390px device: `innerWidth` with no meta; with `width=device-width`; with `width=600`?
<details markdown="1"><summary>Answer</summary>980; 390; 600 (and the visual viewport scale is about 0.65).</details>

**E6.** Valid or `not all`: `min-width:600px`; `(min-width:600px) and not (hover:hover)`; `(width<400px) or (width>800px)`?
<details markdown="1"><summary>Answer</summary>`not all`; `not all`; valid.</details>

**E7.** Orientation at 800×600, 600×800 and 600×600?
<details markdown="1"><summary>Answer</summary>Landscape, portrait, portrait.</details>

**E8.** Touch mobile emulation at DPR 2: `(hover: none)`, `(pointer: coarse)`, `(min-resolution: 2dppx)`, `(min-resolution: 192dpi)`, `(min-resolution: 3dppx)`?
<details markdown="1"><summary>Answer</summary>True, true, true, true, false.</details>

**E9.** A `change` listener on `(min-width: 800px)`; the viewport goes 1000 → 700 → 900 → 950. How many events and with what values?
<details markdown="1"><summary>Answer</summary>Two: `false` (at 700) and `true` (at 900). 950 does not fire.</details>

**E10.** A visible 15px scrollbar and an 800px window: `innerWidth`, `clientWidth`, `(width: 800px)`?
<details markdown="1"><summary>Answer</summary>800, 785 and true. (The 15px scrollbar is specific to my environment.)</details>

---

## 14. Active recall (without looking)

1. What does a mobile browser do without the viewport meta tag, and what does `innerWidth` become?
2. Write `(min-width: 400px) and (max-width: 800px)` in range syntax. Which boundary values overlap in the legacy form?
3. What is `em` in a media query, and what did you measure?
4. What happens to a media query without parentheses or with `and not (…)`?
5. Why is mobile-first easier to maintain?
6. When does a `matchMedia` `change` event fire?
7. Name three user-preference features and one thing each should change.
8. What do `hover` and `any-hover` describe?
9. Why does the viewport `width` differ from `clientWidth`?

---

## 15. Interview preparation

1. **Why `<meta name="viewport">`?** Without it mobile browsers lay out at ~980px (measured) and scale down; `width=device-width` makes the layout viewport the device width so queries see the real width.
2. **Mobile-first vs desktop-first?** Base styles for small screens, `min-width` queries add layout; simpler cascade, fewer overrides.
3. **How do you choose breakpoints?** From the content: resize until it breaks; use few, in `em`/`rem`; prefer intrinsic layouts first.
4. **Difference between media and container queries?** Environment vs the component's container; container queries (L31).
5. **What does range syntax fix?** Exact complements (`<` vs `>=`) instead of overlapping `min-`/`max-` boundaries; support: Chrome 104, Firefox 102, Safari 16.4.
6. **How do you respect user preferences?** `prefers-reduced-motion`, `prefers-color-scheme`, `prefers-contrast`, `forced-colors`.
7. **Why not use `useMediaQuery` for layout in Next.js?** The server does not know the viewport; hydration mismatches and flashes; do layout in CSS.
8. **What does `(hover: hover)` solve?** Hover-only styling for devices that can hover; avoids sticky hover on touch.

---

## 16. Key takeaways

- A media query is a boolean question about the environment, re-evaluated on change; it adds **no specificity**.
- **No viewport meta = 980px layout** on mobile; `width=device-width` fixes it; never block zoom.
- Use the range syntax for exact, non-overlapping ranges; legacy `min`/`max` overlap at the boundary.
- `em`/`rem` in queries use the initial 16px, not your CSS font-size.
- Mobile-first with content-driven breakpoints; reach for intrinsic layouts first.
- Respect `prefers-*`; gate hover with `(hover: hover)`; `pointer: coarse` on touch.
- `matchMedia` `change` fires only on flips; do layout in CSS, not in render.
- The viewport `width` includes a classic scrollbar.
- Invalid queries become `not all`; audit with `mqReport()`.

---

## 17. References

- MDN: [Using media queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_media_queries/Using_media_queries), [`@media`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media), [`prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion), [`Window.matchMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/matchMedia), [Viewport meta](https://developer.mozilla.org/en-US/docs/Web/HTML/Viewport_meta_element).
- Specifications: [Media Queries Level 4](https://www.w3.org/TR/mediaqueries-4/), [Media Queries Level 5](https://www.w3.org/TR/mediaqueries-5/), [CSS Viewport Module](https://www.w3.org/TR/css-viewport-1/).
- Support: [web.dev: range syntax](https://web.dev/articles/media-query-range-syntax), [web-features explorer: media query range syntax](https://web-platform-dx.github.io/web-features-explorer/features/media-query-range-syntax), [web-features explorer: prefers-reduced-motion](https://web-platform-dx.github.io/web-features-explorer/features/prefers-reduced-motion).

*Say `next` for Lesson 30 — Fluid Layouts and Responsive Images.*
