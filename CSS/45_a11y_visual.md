---
layout: default
title: "Lesson 45 — Accessible Visual Design in CSS"
---
# Lesson 45 — Accessible Visual Design in CSS

> Module 17 — Accessibility · Lesson 1 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [R06](R06_review_modern.md) · Next: Lesson 46 — Hiding Content, Order, and Accessibility Audits *(say `next`)*

**Prerequisites:** [Lesson 40](40_form_controls.md) (controls, forced-colors first seen, `accent-color`). Builds on [Lesson 10](10_color_and_gradients.md) (colour values), [Lesson 16](16_responsive_typography.md) (relative type), [Lesson 29](29_media_queries.md) (media features), [Lesson 35](35_property_tokens_theming.md) (`color-scheme`, `light-dark()`), [Lesson 37](37_keyframes_motion.md) (reduced motion) and [Lesson 39](39_generated_content_and_states.md) (`:focus-visible`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright, `getBoundingClientRect()`, `getComputedStyle()`, `matchMedia()`, `CSS.supports()` and iframes of a chosen width. The playground in section 7 is one page with a **self-checking console script**: it passes 26/26. It was mutation-tested with 33 deliberate breakages. **Six turned out to be tests that could not fail** and were repaired (a spacing check that counted any overflow as clipping, a grid minimum that was still narrower than the viewport, two audit branches never exercised, and two broken snippets) and three earlier checks were my own mistakes (a `body { font: 16px }` in my test frame froze the scaling I wanted to measure, a media-query text I expected to be rewritten was kept as written, and an audit counted hovers wrongly); all are fixed in the page. **Outside the page** (emulation or real input, so not repeatable by a script inside the page): forced-colors and reduced-motion emulation, `prefers-contrast` emulation, a browser default font size set through the DevTools protocol, and pixel counts of focus rings clipped by `overflow`. **Emulated forced colors is not Windows High Contrast**; I did not measure a real operating-system mode. **Chrome only was measured.** Support dates and WCAG numbers are *Reported* from the sources in section 17, retrieved 2026-11-26. This lesson describes how CSS behaves; it is not a legal compliance statement.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L39)* After a mouse click on a button, which of `:focus` and `:focus-visible` match?
2. *(L40)* What does `accent-color` tint, and what happened to a hex-only state change under emulated forced colours?
3. *(L35)* What does `color-scheme: light dark` change besides `light-dark()`?
4. *(L37)* Why does an infinite animation need an explicit reduced-motion override?
5. *(L29)* What does a media query ask about, and does it add specificity?
6. *(L16)* Why prefer `rem` for type sizes?

(Answers: 1. `:focus` yes, `:focus-visible` no · 2. checkbox, radio, range and progress; it was invisible, system colours differed · 3. it switches the UA colours (canvas, text, form controls, scrollbars) to the used scheme · 4. it keeps running under `reduce` unless you turn it off · 5. the environment; no specificity · 6. it follows the user's default font size, `px` does not.)

---

## 1. Learning objectives

After this lesson you can:

1. Compute a WCAG 2 contrast ratio, apply the 4.5:1, 3:1 and large-text tiers, and say what `contrast-color()` does and does not decide.
2. Build a focus indicator that survives `overflow`, forced colors and dark mode, and say why `outline: none` alone is a defect.
3. Explain what forced-colors mode rewrites, what survives (a transparent outline becomes visible) and what vanishes (`box-shadow`, gradients).
4. Use `forced-color-adjust`, system colours and `prefers-contrast` without overriding the user.
5. Make text scale: `rem`, unitless `line-height`, no `px` on the root, no fixed-height text boxes.
6. Reflow to 320 CSS px without two-dimensional scrolling.
7. Size targets to at least 24 × 24 CSS px and keep focused items visible under sticky UI.
8. Honour `prefers-reduced-motion`, and know the other preference queries.
9. Audit a stylesheet with `a11yVisualReport()`.

---

## 2. Context and motivation

Visual accessibility is mostly CSS decisions the author makes by default: a colour pair, a focus style, a font size, a breakpoint. They are also the decisions that automated scanners find most often. Two facts shape the work:

- The user can **override** you (forced colours, a larger default font size, zoom, text-spacing extensions). Your CSS has to survive being rewritten, not just look right as authored.
- Most of this is measurable. A contrast ratio is arithmetic, a reflow failure is a `scrollWidth`, a clipped line is `scrollHeight > clientHeight`. This lesson measures them.

Standards references (WCAG success criteria) are quoted from sources I retrieved; the lesson says *Reported* where it does.

---

## 3. Conceptual explanation (mental model)

**You propose, the user disposes.** Think of four user levers, each with a CSS surface:

| Lever | What the user changes | What your CSS must not do |
|---|---|---|
| Colours | forced colors, `prefers-contrast`, dark mode | rely on `box-shadow`, gradients or background images for meaning |
| Size | default font size, browser zoom | fix sizes in `px`, fix heights of text boxes |
| Space | text-spacing overrides | clip text in a fixed-height box |
| Motion | `prefers-reduced-motion` | start unstoppable animation |

**Contrast is a ratio of relative luminances**, `(L1 + 0.05) / (L2 + 0.05)` with `L` computed from linearised sRGB. It is a property of a *pair*, so it is checked per pair, per state (hover, focus, disabled, dark).

**A focus indicator is a pixel-level contract**: something must change visibly and survive every override. In forced colours the browser keeps `outline` and drops `box-shadow`; in a clipped container neither survives.

---

## 4. Technical explanation

### 4.1 Contrast arithmetic (checks 1–4)

The WCAG 2 formula (implemented in the playground; the specification text itself was **not retrieved** in this session, and the numbers below are what the implementation returns):

| Pair | Ratio |
|---|---|
| black on white | 21.00 |
| `#767676` on white | 4.54 |
| `#777777` on white | 4.48 |
| red on white | 4.00 |

Thresholds (Reported, W3C quick reference and WCAG 2.2 listings): text **4.5:1**, large text **3:1** (large means 24px, or 18.66px bold, in the implementation above; the 18pt / 14pt bold wording is the standard's), UI components and graphical objects **3:1** (1.4.11). Check 2: `#777` on white fails body text, passes large text, bold 18.66px and UI parts; `#767676` passes body text, and that one-step difference is a common review surprise.

**`contrast-color()`** returned black or white for all 24 sample colours, and in all 24 it chose the one with the higher ratio under this formula (check 3). For `#2277d3` it chose black (4.65 against 4.52 for white, check 4). MDN warns that for this blue the black text is not readable for small text; **under the WCAG 2 formula both choices pass 4.5**, so that warning is not reproduced by this arithmetic (a different contrast model may be what it refers to; not researched). The function only picks black or white, so mid-tones can still produce a poor pair: check the result.

### 4.2 Focus indicators (checks 5–8)

A button focused by script with no author CSS matched `:focus-visible` and computed `outline: auto 1px` (check 5). Then:

| Author CSS | Outline | Notes |
|---|---|---|
| `outline: none` | style `none` | no indicator unless you add one (check 6) |
| `outline: 2px solid transparent` | style `solid`, 2px, transparent colour | invisible normally; **visible in forced colors** (4.4) (check 7) |
| `outline: none; box-shadow: 0 0 0 3px #00f` | `none` plus a shadow | the shadow is the only indicator, and forced colours removes it (check 8, 4.4) |

**Clipping** (outside the page, pixel counts of 3px red rings): a focused button in an `overflow: hidden` parent that is exactly its size showed **0** ring pixels at offset 0 (816 without the clip); a **negative** `outline-offset: -3px` kept 744 pixels visible; `overflow: clip` also 0. So rings can be removed by a parent; use an inset ring or pad the parent.

Reported criteria: 2.4.7 Focus Visible (AA); 2.4.11 Focus Not Obscured (Minimum) (AA, WCAG 2.2: not entirely hidden by author content); 2.4.13 Focus Appearance is **AAA** in WCAG 2.2 (3:1 change and a size rule). `scroll-padding` (L42) is the CSS tool for sticky headers; here, a Tab focus scrolled the target to the middle of the viewport with or without it (339 versus 369 px from the top with 60px of padding), so I **did not reproduce an obscured case in that test** and did not claim one. *Correction added in Lesson 46:* the case is reproducible when the target is already on screen, under the header, when focus arrives (the browser then does not scroll); see [Lesson 46](46_a11y_structure_audits.md), section 4.7.

### 4.3 Target size (check 9)

A default 16px Arial `<button>` measured 22.7 × 21 CSS px (under 24 in both), a checkbox 13 × 13, and `min-width: 24px; min-height: 24px` gave at least 24 × 24. The 24 × 24 minimum is WCAG 2.5.8 (Reported); it has exceptions (spacing, inline text) not tested here.

### 4.4 Forced colors and `prefers-contrast` (outside the page; emulated)

With emulated `forced-colors: active` (light palette), an element authored with `background #357`, `color #fff`, `border #f00`, `box-shadow`, `text-shadow` and `outline: 2px solid transparent` computed:

| Property | Normal | Forced (emulated) |
|---|---|---|
| background-color | `rgb(51,85,119)` | `rgb(255,255,255)` (Canvas) |
| color | white | `rgb(0,0,0)` (CanvasText) |
| border colour | red | black |
| box-shadow | the shadow | **none** |
| text-shadow | the shadow | **none** |
| background-image gradient | gradient | **none** |
| `outline: 2px solid transparent` | transparent | **solid 2px black** |
| link colour | `rgb(0,0,255)` (authored) | `rgb(0,0,159)` |
| button background | `rgb(239,239,239)` | white |

An element with `forced-color-adjust: none` kept all its authored colours and the shadow. Palettes (computed system colours): light forced: Canvas white, CanvasText black, LinkText `rgb(0,0,159)`, Highlight `rgba(5,0,73,0.8)`, GrayText `rgb(96,0,0)`; dark forced: Canvas black, CanvasText white, LinkText yellow, Highlight `rgba(0,230,255,0.8)`, GrayText `rgb(63,242,63)`. Without forced colors the same keywords give the normal palette (check 18: `color-scheme` switches them).

`@media (forced-colors: active)` matched only in the emulated mode. `@media (prefers-contrast: more)` matched only under `contrast: more` emulation, and under emulated forced colors `prefers-contrast` stayed `no-preference`, so **do not assume the two imply each other** (real operating systems may differ; not measured). `prefers-contrast: custom`, `prefers-reduced-transparency`, `inverted-colors` and `forced-colors` all parse in Chrome 153 (check 17). Practical consequences: a transparent outline is the standard trick to keep a focus ring in forced colors; meaning carried only by a shadow, gradient or background image disappears; a `forced-color-adjust: none` opt-out is for content whose colour *is* the content (a colour swatch) and needs your own contrast care.

### 4.5 Text that scales (checks 10, 11; outside-the-page default-size probe)

With a 200% root: `1rem` and `1em` computed 32px, `16px` stayed 16px, and a `px` font on `body` froze `em` descendants at 16px while `rem` still gave 32 (check 10). With the browser's *default* font size really set to 32px through the DevTools protocol, `1rem` became 32px and `16px` stayed 16px. Unitless `line-height: 1.5` gave 48px at 32px text; `line-height: 24px` stayed 24 (check 11), so text overlaps. Reported: 1.4.4 Resize text (200%, AA).

### 4.6 Text spacing (check 12)

WCAG 1.4.12 (Reported; values from a third-party list of the criterion) requires no loss of content when users apply line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em (and paragraph spacing 2em). A 200px-wide box with `height: 60px; overflow: hidden` held its text at first (`scrollHeight` 58 = `clientHeight`) and clipped 94px of it after the overrides; a `min-height: 60px` box grew to fit (152). The check requires `overflow` not visible, so it measures clipping and not mere overflow.

### 4.7 Reflow at 320 CSS px (checks 13–16)

At 320px (Reported: 320 CSS px is 1280 at 400% zoom): a non-wrapping flex row of three 200px items scrolled the document to **624px**; an `auto-fit` grid with `minmax(min(100%, 200px), 1fr)` stayed 304px wide in one column (and three columns at 1280); a fixed `width: 400px` overflowed unless `max-width: 100%`; a 34-letter word overflowed a 100px box unless `overflow-wrap: anywhere`; a `min-width: 600px` media query flipped between 320 and 1280. Reflow is therefore mostly flexible tracks, wrapping and `max-width`, as in L30 and L31.

### 4.8 Motion

Under emulated `prefers-reduced-motion: reduce`, `matchMedia('(prefers-reduced-motion)')` was true, an infinite animation with `animation: none` inside the query had **0** animations and the same animation without the override still had **1** (the L37 result again). Reported: `prefers-reduced-transparency` is Limited (Chrome 119, Firefox no).

### 4.9 Support (reported, retrieved 2026-11-26)

| Feature | Status |
|---|---|
| `forced-colors` | MDN: Baseline Widely available, across browsers since September 2022; explorer: Widely available since 2025-03-12 (Chrome 89, Firefox 89, Edge 79) |
| `forced-color-adjust` | caniuse: Chromium 79+, Firefox 113+; a translated MDN page labels it Limited availability; Safari not retrieved |
| `prefers-contrast` | explorer: Widely available since 2024-11-30 (Chrome 96, Firefox 101); caniuse lists Safari 14.5+ |
| `prefers-reduced-transparency` | explorer: Limited (Chrome 119, Firefox no) |
| `contrast-color()` | **conflict:** web.dev (April 2026) says Baseline Newly available (Chrome 147, Firefox 146, Safari 26); MDN and the explorer snippets say Limited availability. Chrome 153 parses it (check 19) |
| `prefers-reduced-motion` | see L37 |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Contrast ratios and tiers | Standard (WCAG 2; formula text **not retrieved**) | arithmetic measured in the page; thresholds Reported |
| `contrast-color()` result | Standard draft (CSS Color 5) | measured in Chrome 153 |
| UA focus ring, `outline` computed values | Implementation behaviour | measured in the page |
| Ring clipping and `outline-offset` | Implementation behaviour | pixel counts outside the page |
| Forced colors rewriting | Standard (CSS Color Adjustment) | **emulated** in Chrome, not a real OS mode |
| `prefers-contrast` vs forced colours independence | Implementation behaviour | emulation only |
| Rem/em/px scaling and line-height | Standard | measured in iframes and via DevTools protocol |
| Text-spacing clipping, reflow at 320 | Standard behaviour of the properties | measured in the page |
| Target size 24 px, 2.4.11, 2.4.13 levels | **Reported** | W3C pages and third-party lists |
| Support dates and conflicts | **Reported** | MDN, explorer, caniuse, web.dev, Firefox docs |
| Firefox and Safari behaviour | **Not measured** | |
| Whether a focused item is obscured by sticky UI | **Not reproduced in this lesson's test; reproduced in Lesson 46** | |

---

## 5. Syntax and examples

```css
/* Focus that survives forced colors, dark mode and a shadow style */
:focus-visible { outline: 2px solid transparent; box-shadow: 0 0 0 3px var(--focus); outline-offset: 2px; }
@media (forced-colors: active) { :focus-visible { outline-color: Highlight; } }

/* Type that scales */
html { font-size: 100%; }
body { line-height: 1.5; }
h1 { font-size: 2rem; }

/* Reflow */
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 1rem; }
.media, img { max-width: 100%; }
.long { overflow-wrap: anywhere; }

/* Targets */
.icon-btn { min-inline-size: 24px; min-block-size: 24px; }

/* Preferences, kept in their own blocks */
@media (prefers-reduced-motion: reduce) { * { animation: none !important; scroll-behavior: auto; } }
@media (prefers-contrast: more) { :root { --border: 2px solid CanvasText; } }
@media (forced-colors: active) { .swatch { forced-color-adjust: none; } }

/* Progressive contrast */
.chip { background: var(--bg); color: #fff; }
@supports (color: contrast-color(red)) { .chip { color: contrast-color(var(--bg)); } }
```

---

## 6. Step-by-step behavior: a keyboard user in forced colors tabs to `.btn:focus-visible { outline: none; box-shadow: 0 0 0 3px blue }`

1. Tab moves focus; `:focus-visible` matches.
2. `outline: none` computes outline style `none`.
3. Forced colors rewrites backgrounds, borders and text colours and **drops `box-shadow`**.
4. Nothing is left to draw: no visible focus indicator.
5. Fix: `outline: 2px solid transparent` is rewritten to a solid system-colour outline, so the ring shows.

---

## 7. Visual demonstration: the playground and the audit

Save as `a11y-visual-playground.html` and open it. It prints PASS/FAIL per check and `26 / 26` at the end. Scenes are in shadow roots and iframes of chosen widths (320 and 1280); the audit runs on a bad and a good sheet.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L45 accessible visual design playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: every check builds a scene in a shadow root or an iframe, measures it, and removes it.</p>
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
  const R = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
  const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:16px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  // An iframe in standards mode at a chosen width; fn gets the iframe's window.
  const frame = (w, html, fn, h = 400) => new Promise((res) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}</style>${html}`;
    f.onload = async () => { const out = await fn(f.contentWindow, f.contentDocument); f.remove(); res(out); }; lab.append(f); });

  // ---- WCAG 2 contrast ----
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.slice(0, 3); };
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => { const [r, g, b] = parse(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
  const need = (kind) => (kind === 'text' ? 4.5 : 3);
  const passes = (fg, bg, { sizePx = 16, bold = false, ui = false } = {}) => ratio(fg, bg) >= (ui ? 3 : (sizePx >= 24 || (bold && sizePx >= 18.66)) ? 3 : 4.5);
  window.ratio = ratio;

  // ---- audit over CSS (and viewport meta) text ----
  const a11yVisualReport = (css, meta = '') => {
    const count = (re) => (css.match(re) || []).length;
    const rules = css.split('}').map((r) => r.trim()).filter(Boolean);
    const focusRules = rules.filter((r) => /:focus(?!-)/.test(r.split('{')[0]) || /:focus-visible/.test(r.split('{')[0]));
    return {
      removedOutline: rules.filter((r) => /outline\s*:\s*(none|0)\b/.test(r) && !/(box-shadow|outline-color\s*:\s*transparent|border)/.test(r.split('{')[1] || '')).length,
      hoverWithoutFocusTwin: rules.filter((r) => { const sel = r.split('{')[0]; return /:hover/.test(sel) && !/:focus/.test(sel); }).length,
      pxRootFont: count(/(^|[}\s])(html|:root|body)\s*\{[^}]*font(-size)?\s*:\s*[^;}]*\d+px/g),
      zoomBlocked: /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(meta) ? 1 : 0,
      infiniteWithoutReducedMotion: /infinite/.test(css) && !/prefers-reduced-motion/.test(css) ? 1 : 0,
      shadowOnlyFocus: focusRules.filter((r) => /box-shadow/.test(r) && !/outline\s*:\s*(\d|auto|solid|[^;]*transparent)/.test(r)).length,
      forcedColorAdjustNone: count(/forced-color-adjust\s*:\s*none/g),
      hasForcedColorsQuery: /forced-colors/.test(css) ? 1 : 0,
    };
  };
  window.a11yVisualReport = a11yVisualReport;

  (async () => {
    // 1-3 contrast arithmetic
    const W = 'rgb(255, 255, 255)', K = 'rgb(0, 0, 0)';
    const r1 = [ratio(K, W), ratio(hex('#767676'), W), ratio(hex('#777777'), W), ratio(hex('#ff0000'), W)].map((x) => R(x, 2));
    check('1 the WCAG 2 formula: black on white 21, #767676 4.54, #777777 4.48, red 4.0', eq(r1, [21, 4.54, 4.48, 4]), r1);
    const g = hex('#777777');
    const r2 = [passes(g, W), passes(g, W, { sizePx: 24 }), passes(g, W, { sizePx: 18.66, bold: true }), passes(g, W, { ui: true }), passes(hex('#767676'), W)];
    check('2 #777 on white fails 4.5 for body text and passes the 3:1 tier for large text, bold 18.66px and UI parts; #767676 passes body text', eq(r2, [false, true, true, true, true]), r2);
    const sweep = ['#2277d3', '#ffffff', '#000000', '#777777', '#767676', '#808080', '#ff0000', '#1a1a1a', '#f0f0f0', '#00ff00', '#0000ff', '#ffff00', '#800000', '#008000', '#000080', '#ff8800', '#88ff00', '#0088ff', '#8800ff', '#ff0088', '#555555', '#999999', '#aaaaaa', '#333333'];
    const cc = scene('', '<div id=x></div>', (r, gt) => sweep.map((h) => { const e = gt('x'); e.style.color = ''; e.style.color = `contrast-color(${h})`; return [h, e.style.color === '' ? 'unparsed' : getComputedStyle(e).color]; }));
    const mism = cc.filter(([h, c]) => c === 'unparsed' || (ratio(c, hex(h)) < ratio(c === K ? W : K, hex(h)) - 1e-9));
    check('3 contrast-color() returned the higher-ratio of black and white (WCAG 2 formula) for 24 colours', mism.length === 0 && cc.every(([, c]) => c === K || c === W), { mismatches: mism });
    const blue = cc.find(([h]) => h === '#2277d3')[1];
    check('4 for #2277d3 it chose black (4.65) over white (4.52): both pass 4.5 under the WCAG 2 formula', blue === K && R(ratio(K, hex('#2277d3'))) === 4.65 && R(ratio(W, hex('#2277d3'))) === 4.52, [blue, R(ratio(K, hex('#2277d3'))), R(ratio(W, hex('#2277d3')))]);

    // 5-8 focus indicators
    const ring = (css, extra = '') => scene(`button{width:100px;height:30px;${css}}`, `<button id=b>b</button>${extra}`, (r, gt) => { const b = gt('b'); b.focus(); const c = getComputedStyle(b); return [b.matches(':focus-visible'), c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow === 'none' ? 'none' : 'shadow']; });
    const r5 = ring(''), r6 = ring('outline:none'), r7 = ring('outline:2px solid transparent'), r8 = ring('outline:none;box-shadow:0 0 0 3px #00f');
    check('5 a script-focused button with no author CSS gets the UA ring (auto, 1px) and matches :focus-visible', r5[0] === true && r5[1] === 'auto' && r5[2] === '1px', r5);
    check('6 outline:none leaves no outline at all', r6[1] === 'none', r6);
    check('7 outline: 2px solid transparent computes as a real solid outline whose colour is transparent', r7[1] === 'solid' && r7[2] === '2px' && /rgba\(0, 0, 0, 0\)|transparent/.test(r7[3]), r7);
    check('8 a box-shadow ring alone leaves outline-style none (nothing for forced colors to keep)', r8[1] === 'none' && r8[4] === 'shadow', r8);

    // 9 target size
    const ts = scene('.t{min-width:24px;min-height:24px}', '<button id=a>x</button><input type=checkbox id=c><button id=m class=t>x</button>', (r, gt) => { const s = (i) => { const b = gt(i).getBoundingClientRect(); return [R(b.width, 1), R(b.height, 1)]; }; return { button: s('a'), checkbox: s('c'), padded: s('m') }; });
    check('9 a default button (16px Arial) is under 24 CSS px in one dimension, a checkbox is 13 × 13, and min 24 fixes the button', (ts.button[0] < 24 || ts.button[1] < 24) && eq(ts.checkbox, [13, 13]) && ts.padded[0] >= 24 && ts.padded[1] >= 24, ts);

    // 10-11 text scaling
    const sc = await frame(600, '<style>html{font-size:200%}body{font:inherit}#r{font-size:1rem}#p{font-size:16px}#e{font-size:1em}</style><p id=r>r</p><p id=p>p</p><p id=e>e</p>', (w, d) => ['r', 'p', 'e'].map((i) => w.getComputedStyle(d.getElementById(i)).fontSize));
    const sc2 = await frame(600, '<style>html{font-size:200%}body{font:16px Arial}#e{font-size:1em}#r{font-size:1rem}</style><p id=e>e</p><p id=r>r</p>', (w, d) => ['e', 'r'].map((i) => w.getComputedStyle(d.getElementById(i)).fontSize));
    check('10 with a 200% root, rem and em follow (32px), px does not (16px); a px font on body freezes em but not rem', eq(sc, ['32px', '16px', '32px']) && eq(sc2, ['16px', '32px']), [sc, sc2]);
    const lh = await frame(300, '<style>html{font-size:200%}body{font:inherit}p{width:100px;margin:0}#u{line-height:1.5}#f{line-height:24px}</style><p id=u>aa bb cc</p><p id=f>aa bb cc</p>', (w, d) => ['u', 'f'].map((i) => { const e = d.getElementById(i); return [R(e.getBoundingClientRect().height, 0), w.getComputedStyle(e).lineHeight]; }));
    check('11 unitless line-height grows with the text (48px per line at 32px), a 24px line-height does not', lh[0][1] === '48px' && lh[1][1] === '24px' && lh[0][0] > lh[1][0], lh);

    // 12 text spacing (WCAG 1.4.12 overrides)
    const TXT = '<p style="margin:0">One two three four five six seven eight nine ten eleven twelve thirteen fourteen</p>';
    const spacing = (box) => scene(`.b{width:200px;line-height:1.2;border:1px solid}${box}`, `<div class=b id=b>${TXT}</div>`, (r, gt) => { const e = gt('b'), m = () => [e.clientHeight, e.scrollHeight]; const o = { before: m(), clips: getComputedStyle(e).overflowY !== 'visible' }; const s = document.createElement('style'); s.textContent = '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important}'; r.append(s); o.after = m(); return o; });
    const sp1 = spacing('.b{height:60px;overflow:hidden}'), sp2 = spacing('.b{min-height:60px}');
    check('12 with WCAG 1.4.12 spacing overrides a fixed-height overflow:hidden box clips its text; a min-height box grows', sp1.clips && sp1.before[1] === sp1.before[0] && sp1.after[1] > sp1.after[0] + 20 && sp2.after[0] === sp2.after[1] && sp2.after[0] > sp2.before[0], { sp1, sp2 });

    // 13-16 reflow
    const RF = '<style>.row{display:flex;gap:8px}.row>div{width:200px;flex:none}.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:8px}.fix{width:400px;height:10px}.fix.m{max-width:100%}.w{width:100px;border:1px solid}.w.a{overflow-wrap:anywhere}@media (min-width:600px){.mq{color:rgb(0,128,0)}}</style><div class=g id=g><div>a</div><div>b</div><div>c</div></div><div class=row id=r><div>1</div><div>2</div><div>3</div></div><div class=fix id=f></div><div class="fix m" id=fm></div><div class=w id=w1>Supercalifragilisticexpialidocious</div><div class="w a" id=w2>Supercalifragilisticexpialidocious</div><p class=mq id=mq>q</p>';
    const rf = (w) => frame(w, RF, (win, d) => { const s = (i) => d.getElementById(i).scrollWidth; return { root: d.documentElement.scrollWidth, grid: s('g'), cols: win.getComputedStyle(d.getElementById('g')).gridTemplateColumns.split(' ').filter((x) => parseFloat(x) > 0).length, row: s('r'), fixW: d.getElementById('f').getBoundingClientRect().width, fmW: d.getElementById('fm').getBoundingClientRect().width, w1: [d.getElementById('w1').scrollWidth, d.getElementById('w1').clientWidth], w2: [d.getElementById('w2').scrollWidth, d.getElementById('w2').clientWidth], mq: win.getComputedStyle(d.getElementById('mq')).color }; });
    const f320 = await rf(320), f1280 = await rf(1280);
    check('13 at 320 CSS px (400% zoom of 1280) the fixed flex row forces a horizontal scroll (root 624) and the auto-fit grid does not (one 304px column)', f320.root > 320 && f320.row > 320 && f320.grid <= 320 && f320.cols === 1 && f1280.cols === 3, { f320, f1280: { root: f1280.root, cols: f1280.cols } });
    check('14 a 400px fixed width overflows at 320 and max-width:100% shrinks it to the available width', f320.fixW === 400 && f320.fmW === 320 && f1280.fmW === 400, [f320.fixW, f320.fmW, f1280.fmW]);
    check('15 a 34-letter word overflows a 100px box unless overflow-wrap:anywhere is set', f320.w1[0] > f320.w1[1] && f320.w2[0] <= f320.w2[1], [f320.w1, f320.w2]);
    check('16 a min-width:600px media query is off at 320 and on at 1280', f320.mq !== 'rgb(0, 128, 0)' && f1280.mq === 'rgb(0, 128, 0)', [f320.mq, f1280.mq]);

    // 17-19 media features and system colors
    const mq = ['(prefers-contrast: custom)', '(prefers-contrast: nonsense)', '(forced-colors: none)', '(prefers-reduced-transparency: reduce)', '(inverted-colors: inverted)'].map((q) => matchMedia(q).media);
    const mqm = matchMedia('(prefers-contrast: nonsense)').matches;
    check('17 Chrome 153 parses prefers-contrast: custom, forced-colors, prefers-reduced-transparency and inverted-colors; an unknown prefers-contrast value keeps its text and never matches', eq(mq, ['(prefers-contrast: custom)', '(prefers-contrast: nonsense)', '(forced-colors: none)', '(prefers-reduced-transparency: reduce)', '(inverted-colors: inverted)']) && mqm === false, [mq, mqm]);
    const sys = (scheme) => scene(`#x{color-scheme:${scheme}}`, '<div id=x></div>', (r, gt) => Object.fromEntries(['Canvas', 'CanvasText', 'LinkText', 'ButtonFace', 'GrayText'].map((n) => { const e = gt('x'); e.style.color = n; return [n, getComputedStyle(e).color]; })));
    const sl = sys('light'), sd = sys('dark');
    check('18 system colours follow color-scheme when no forced-colors mode is active (light vs dark)', sl.Canvas === 'rgb(255, 255, 255)' && sl.CanvasText === 'rgb(0, 0, 0)' && sd.Canvas !== sl.Canvas && sd.CanvasText !== sl.CanvasText, { sl, sd });
    const sup = ['forced-color-adjust: none', 'forced-color-adjust: preserve-parent-color', 'accent-color: auto', 'color-scheme: light dark'].map((d) => CSS.supports(d)).concat([CSS.supports('color', 'CanvasText'), CSS.supports('color', 'contrast-color(red)')]);
    check('19 Chrome 153 parses forced-color-adjust (none and preserve-parent-color), accent-color, color-scheme, CanvasText and contrast-color()', sup.every(Boolean), sup);

    // 20-30 audit
    const BAD = 'html{font-size:14px}a:hover{color:red}.btn:hover{background:#357}.b:focus{outline:none}.e:focus{outline:0}.c:focus-visible{box-shadow:0 0 0 3px #00f}.d{animation:s 1s infinite}.fx{forced-color-adjust:none}';
    const GOOD = 'html{font-size:100%}a:hover,a:focus-visible{color:red}.b:focus-visible{outline:2px solid transparent;box-shadow:0 0 0 3px #00f}.d{animation:s 1s infinite}@media (prefers-reduced-motion:reduce){.d{animation:none}}@media (forced-colors:active){.k{border:1px solid CanvasText}}';
    const rb = a11yVisualReport(BAD, '<meta name="viewport" content="width=device-width, user-scalable=no">'), rg = a11yVisualReport(GOOD, '<meta name="viewport" content="width=device-width, initial-scale=1">');
    check('20 audit: a clean sheet reports nothing but a forced-colors query', eq(rg, { removedOutline: 0, hoverWithoutFocusTwin: 0, pxRootFont: 0, zoomBlocked: 0, infiniteWithoutReducedMotion: 0, shadowOnlyFocus: 0, forcedColorAdjustNone: 0, hasForcedColorsQuery: 1 }), rg);
    check('21 audit: removed outline counted', rb.removedOutline === 2, rb);
    check('22 audit: hover rules without a focus twin counted', rb.hoverWithoutFocusTwin === 2 && rg.hoverWithoutFocusTwin === 0, [rb.hoverWithoutFocusTwin, rg.hoverWithoutFocusTwin]);
    const zb = a11yVisualReport('', '<meta name="viewport" content="width=device-width, maximum-scale=1">').zoomBlocked, zok = a11yVisualReport('', '<meta name="viewport" content="width=device-width, maximum-scale=5">').zoomBlocked;
    check('23 audit: a px root font size, user-scalable=no and maximum-scale=1 are flagged; maximum-scale=5 is not', rb.pxRootFont === 1 && rb.zoomBlocked === 1 && zb === 1 && zok === 0, [rb, zb, zok]);
    check('24 audit: an infinite animation without a reduced-motion query is flagged and the guarded one is not', rb.infiniteWithoutReducedMotion === 1 && rg.infiniteWithoutReducedMotion === 0);
    check('25 audit: a shadow-only focus rule is flagged and a shadow plus transparent outline is not', rb.shadowOnlyFocus === 1 && rg.shadowOnlyFocus === 0, [rb.shadowOnlyFocus, rg.shadowOnlyFocus]);
    check('26 audit: forced-color-adjust: none is counted', rb.forcedColorAdjustNone === 1);

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
  })().catch((e) => { document.getElementById('sum').textContent = `error ${e.message}`; console.error(e); });
</script>
```

How to use it: change `minmax(min(100%,200px),1fr)` to `minmax(400px,1fr)` and watch check 13 fail; change the text-spacing box to `height: auto` and check 12 fails (nothing clips). Run `a11yVisualReport('...css...', '<meta ...>')` on your own stylesheet. The audit is a heuristic over text: it splits on `}`, so nested rules (native nesting, `@media` blocks) are only partly seen, and it cannot see styles set from JavaScript.

---

## 8. Real-world applications

- **Design tokens with a contrast gate**: check pairs per theme in CI with the same arithmetic.
- **Component focus style**: one `:focus-visible` rule in the base layer, using a transparent outline plus a ring colour token.
- **Data tables and cards**: `auto-fit` grids and `overflow-wrap` so nothing needs two-dimensional scrolling at 320.
- **Icon buttons**: a 24px minimum hit area with padding, independent of the icon size.
- **Charts and swatches**: `forced-color-adjust: none` only where colour is the data, with a text label.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| Transparent outline + shadow ring | works normally and in forced colors | two declarations |
| Shadow-only ring | pretty | vanishes in forced colors |
| `contrast-color()` | no pair maintenance | black/white only; support conflict; mid-tones |
| Authored token pairs checked in CI | full control | maintenance |
| `px` type | exact | ignores the user's default size |
| `rem` type | follows the user | layouts must tolerate growth |
| `forced-color-adjust: none` | exact colours | you carry the contrast duty |
| Fixed-height text boxes | tidy | clip under larger text or spacing |

---

## 10. Common mistakes and misconceptions

1. **`outline: none` with nothing in its place** (check 6).
2. **A shadow-only focus ring** (check 8, 4.4).
3. **A fixed height on text** (check 12).
4. **`px` on `html` or `body`** (check 10).
5. **Fixed widths and non-wrapping rows at 320** (check 13, 14).
6. **A hover style with no focus twin**: keyboard users never see it.
7. **Assuming `forced-colors` implies `prefers-contrast: more`** (4.4, emulation).
8. **Using `forced-color-adjust: none` on a whole page**: it removes the user's protection.
9. **Trusting `contrast-color()` blindly**: it picks the better of two colours, not a good one.
10. **Treating Baseline or a tool score as conformance**: criteria and exceptions are in the WCAG text, which this lesson mostly cites rather than reproduces.

---

## 11. Debugging techniques

- DevTools rendering emulation (forced colors, `prefers-contrast`, reduced motion, colour scheme) reproduces the `matchMedia` side; I measured the same switches through Playwright's emulation, not a real OS mode.
- Compute contrast in the console with the playground's `ratio(a, b)` on computed colours.
- To find a clipped ring, tab through the page and look for focus that "disappears" inside scrollers.
- To test text spacing, inject the four WCAG overrides as `!important` and look for clipped boxes (check 12 does this).
- To test reflow, set the viewport to 320 wide (or zoom to 400%) and read `document.documentElement.scrollWidth`.
- Run `a11yVisualReport()` on the stylesheet text.

---

## 12. Best practices

1. Pick colour pairs by ratio per state and theme, and record the ratios.
2. One global `:focus-visible` rule with a transparent outline plus a ring.
3. Never remove an outline without a replacement that survives forced colors.
4. Keep root size at `100%`; type in `rem`; line-height unitless.
5. No fixed heights on text containers; use `min-height`.
6. Layouts that wrap: `flex-wrap`, `auto-fit` with `min(100%, …)`, `max-width: 100%`, `overflow-wrap`.
7. 24px minimum target size, more for primary touch actions.
8. Put reduced-motion and contrast adjustments in their own media blocks.
9. Date your support claims; re-check `contrast-color()` before relying on it.
10. Test with real assistive setups, not only emulation.

---

## 13. Exercises

Predict first, then check. E1–E8 were measured in Chrome 153 (cases in the playground, except E5 and E7, which come from probes outside the page).

**E1.** What is the contrast of `#777777` on white and does it pass for 16px body text? For 24px text?
<details markdown="1"><summary>Answer</summary>4.48; no; yes for the 3:1 large-text tier.</details>

**E2.** A button has `outline: none; box-shadow: 0 0 0 3px #00f`. What does it show in forced colors?
<details markdown="1"><summary>Answer</summary>Nothing for focus: the shadow is dropped (emulated). Add `outline: 2px solid transparent`.</details>

**E3.** What does `outline: 2px solid transparent` compute to normally?
<details markdown="1"><summary>Answer</summary>Style `solid`, width 2px, colour transparent.</details>

**E4.** With the root at 200%, what are `1rem`, `1em` (body inherits), and `16px`? And with `body { font: 16px }` for `1em` and `1rem`?
<details markdown="1"><summary>Answer</summary>32, 32, 16; then `1em` is 16 and `1rem` is 32.</details>

**E5.** A 3px ring on a button exactly filling an `overflow: hidden` parent: how many ring pixels show, and with `outline-offset: -3px`?
<details markdown="1"><summary>Answer</summary>0, and 744 (816 unclipped); outside the page.</details>

**E6.** At 320px wide, which of a flex row of three 200px items and an `auto-fit` grid with `minmax(min(100%, 200px), 1fr)` forces horizontal scrolling?
<details markdown="1"><summary>Answer</summary>The flex row (document 624px); the grid stays 304px.</details>

**E7.** Under emulated forced colors, what do `background: #357` and a `linear-gradient` background compute to?
<details markdown="1"><summary>Answer</summary>`#357` becomes white (Canvas); the gradient becomes `none` (outside the page).</details>

**E8.** Why does a fixed-height box clip under WCAG text spacing and a `min-height` box does not?
<details markdown="1"><summary>Answer</summary>Taller lines make the content higher than the fixed box; `min-height` lets the box grow (58 → 152 measured).</details>

**E9 (design).** Choose a focus style, a type-scale approach and a reflow strategy for a card grid, and say what you would test.
<details markdown="1"><summary>Suggested answer (judgment)</summary>Transparent outline plus token ring; `rem` type with unitless line-height; `auto-fit` grid with `min(100%, …)`; test forced colors, 200% text, text-spacing overrides and 320px.</details>

**E10 (audit).** Run `a11yVisualReport()` on `html{font-size:14px} .b:focus{outline:none}` with a viewport meta that has `user-scalable=no`.
<details markdown="1"><summary>Answer</summary>`pxRootFont` 1, `removedOutline` 1, `zoomBlocked` 1.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. What is the formula for contrast and what are the three thresholds?
2. Why is a shadow-only focus ring a defect?
3. What survives forced colors and what does not?
4. Why does `px` on `html` break user text settings?
5. Which CSS tools make a layout reflow at 320px?
6. What does `contrast-color()` return and what can still go wrong?
7. Which preference queries exist and which are Limited?
8. What does `overflow: hidden` do to a focus ring?

---

## 15. Interview preparation

1. *How do you design a focus indicator?* A transparent outline plus a ring colour, offset so a parent does not clip it, tested in forced colors and dark mode.
2. *What happens to your CSS in Windows High Contrast?* Colours are replaced by system colours, shadows and gradients are dropped, transparent outlines become visible; opt out only where colour is content.
3. *How do you support users who enlarge text?* `rem` type, unitless line-height, no fixed text heights, flexible layouts.
4. *How do you check contrast at scale?* Compute ratios for each token pair and state in CI; use `contrast-color()` only where black or white is acceptable and support is gated.
5. *What is 24 × 24?* The WCAG 2.2 minimum target size, with exceptions.
6. *Does a green Lighthouse score mean accessible?* No: automated tools cover a subset; manual keyboard, zoom and assistive-technology testing is needed (judgment).

---

## 16. Key takeaways

- Accessibility CSS must survive user overrides: colours, size, spacing, motion.
- Contrast is a per-pair, per-state ratio; 4.5:1 text, 3:1 large text and UI.
- A focus ring needs an outline that survives forced colors and parent clipping.
- Forced colors rewrites colours and drops shadows and gradients; a transparent outline becomes visible.
- Scale with `rem` and unitless line-height; never fix text heights.
- Reflow at 320 with flexible tracks, wrapping and `max-width`.
- Targets of at least 24 × 24; reduced motion needs an explicit override.
- Support claims are reported and dated; `contrast-color()` support sources conflict.

---

## 17. References

- Standards: [WCAG 2.2: what's new](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/), [Understanding 2.4.13 Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance-enhanced.html), [WCAG 2.1 quick reference](https://www.w3.org/WAI/wcag21/quickref/), [CSS Color Adjustment Module Level 1](https://drafts.csswg.org/css-color-adjust/)
- MDN: [`forced-colors`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors), [`forced-color-adjust`](https://developer.mozilla.org/docs/Web/CSS/forced-color-adjust), [`prefers-contrast`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-contrast), [`contrast-color()`](https://developer.mozilla.org/docs/Web/CSS/color_value/color-contrast)
- Guides: [Firefox: high contrast mode media queries](https://firefox-source-docs.mozilla.org/accessible/HCMMediaQueries.html), [web.dev: April 2026 Baseline digest](https://web.dev/blog/baseline-digest-apr-2026), [web.dev: new to the platform in April 2026](https://web.dev/blog/web-platform-04-2026), [Smashing: self-correcting colour systems with `contrast-color()`](https://smashingmagazine.com/2026/05/building-self-correcting-color-systems-contrast-color)
- Support: [explorer: forced colors](https://web-platform-dx.github.io/web-features-explorer/features/forced-colors), [explorer: `prefers-contrast`](https://web-platform-dx.github.io/web-features-explorer/features/prefers-contrast), [explorer: `prefers-reduced-transparency`](https://web-platform-dx.github.io/web-features-explorer/features/prefers-reduced-transparency), [explorer: `contrast-color()`](https://web-platform-dx.github.io/web-features-explorer/features/contrast-color/), [caniuse: `forced-color-adjust`](https://caniuse.com/mdn-css_properties_forced-color-adjust)
- In this course: [Lesson 29](29_media_queries.md), [Lesson 35](35_property_tokens_theming.md), [Lesson 37](37_keyframes_motion.md), [Lesson 39](39_generated_content_and_states.md), [Lesson 40](40_form_controls.md), [Lesson 42](42_aspect_ratio_scroll_snap.md)

*Say `next` for Lesson 46 — Hiding Content, Order, and Accessibility Audits.*
