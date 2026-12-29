---
layout: default
title: "Lesson 16 — Responsive Typography and Readability"
---
# Lesson 16 — Responsive Typography and Readability

> Module 5 — Typography · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow](15_text_layout.md) · Next: Lesson 17 — Backgrounds, Borders, Radius, Shadows *(say `next`)*

**Prerequisites:** [Lesson 08](08_units.md) (`rem`, `vw`, zoom vs default font size), [Lesson 09](09_sizing_keywords_and_math.md) (`min()`, `max()`, `clamp()`), [Lesson 10](10_color_and_gradients.md) (contrast), [Lesson 14](14_fonts_and_webfonts.md) (fonts, `font-size-adjust`) and [Lesson 15](15_text_layout.md) (line height, `text-wrap`, WCAG text spacing). This lesson closes Module 5.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux), 2026-11-24. "Measured" means I ran it. Zoom was **simulated**: at zoom *z* the CSS viewport width is the 100% width divided by *z*, and the visible size is the computed CSS size times *z*. Real browser zoom, mobile pinch-zoom and OS font scaling were not tested. Support claims come from MDN, web.dev, caniuse and the web-features explorer; re-check before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L08)* A user raises the browser's default font size from 16px to 32px. Which of `font-size: 18px`, `1rem`, `5vw` change? What does browser zoom to 200% do to each?
2. *(L09)* `clamp(1rem, 2vw, 2rem)`: write what `min()` and `max()` it equals, and say which of the three arguments wins at a 400px and at a 1200px viewport.
3. *(L15)* `line-height: 1.5` or `150%` on `body`: which one should a fluid heading inherit, and why?
4. *(L15)* Which `text-wrap` value is for headlines and which for paragraphs, and what limit does the first have?
5. *(L14)* What does `font-size-adjust` match between two fonts, and when does it matter for a fallback?
6. *(L10)* Name the WCAG AA contrast ratios for normal and large text.

(Answers: 1. Only `1rem` changes (to 32px); `18px` and `5vw` ignore the default size. Zoom 200% doubles the *visual* size of `18px` and `1rem`; `5vw` stays visually the same because zoom shrinks the CSS viewport · 2. `max(1rem, min(2vw, 2rem))`. At 400px, `2vw` = 8px, below the floor, so **1rem** (16px) wins; at 1200px, `2vw` = 24px is between 16px and 32px, so **2vw** wins; the cap (2rem) only wins above 1600px · 3. The number `1.5`, because it is recomputed from each element's own size; `150%` would be inherited as a fixed length · 4. `balance` for headlines (a few lines only; 6 in Chrome 153), `pretty` for paragraphs · 5. The x-height ratio (so a fallback looks the same size), a layout-shift and legibility tool · 6. 4.5:1 for normal text, 3:1 for large text (≥24px or ≥18.66px bold) and UI components.)

---

## 1. Learning objectives

After this lesson you can:

1. Model font size as a function of **three inputs**: the user's default size, the available space, and zoom, and say which units respect which.
2. Derive a **fluid `clamp()`** from a min size, a max size and two viewport widths, and write it with `rem` so the user preference survives.
3. Predict, by calculation or measurement, how a fluid size behaves under **zoom**, and apply the 200% rule safely (WCAG 1.4.4).
4. Use **container-query units** (`cqi`) for component-relative type and know their pitfalls.
5. Build a **type scale** with CSS math and custom properties.
6. Set a **measure** (line length) in `ch`, and know why `ch` is not "characters per line".
7. Combine size, leading, measure, weight, contrast and spacing into a readable text block, and test it.
8. Know what `text-size-adjust` is for, and when not to touch it.
9. Wire this into **Tailwind**, **React/Next.js** and **Angular**.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `rem`, `em`, `vw`, `vi`, `ch`, `lh`, `clamp()`, `min()`, `max()` | **Standard**, broadly supported |
| Container query units `cqw`, `cqi`, … | **Standard** (CSS Containment 3); Chrome/Edge 105, Firefox 110, Safari 16 (dev guide and caniuse) |
| `pow()` and other CSS math functions | **Standard**; measured working in Chrome 153; check older browsers on caniuse |
| WCAG 1.4.4 Resize Text (AA), 1.4.12 Text Spacing | **Accessibility standard** (W3C), the test is behavioural |
| "max ≤ 2.5 × min" for fluid sizes | **Convention/guideline** (cited by web.dev, OddBird, Chrome dev guide); not a normative rule, verify with zoom |
| `text-size-adjust` | **Standard (CSS Mobile Text Size Adjustment), limited availability** (MDN); behaviour is mobile-specific |
| `font-size-adjust` | Baseline newly available since July 2024 (web-features) |
| Type-scale ratios, 45–75 characters per line, leading numbers | **Convention** |
| Tailwind, Next.js, Angular details | **Framework behaviour**, verify in your version |

---

## 2. Context and motivation

Typography is the one part of a UI that every user needs to adjust: people raise the default size, zoom to 200–400%, read on a 320px phone or a 2560px monitor, and some take translations that lengthen text. A fixed `16px` ignores the first; a `5vw` heading ignores the second; a single column that is 1100px wide fails everyone's eyes.

The industry fix is **fluid typography** (sizes that interpolate between a minimum and a maximum) but it has a well-known trap: **viewport units do not respond to zoom the way `rem` does**, so careless fluid type can fail WCAG 1.4.4. The craft is to get fluid behaviour *and* respect user control. This lesson shows the formula, the measurement, and the guardrails.

---

## 3. Conceptual explanation (mental model)

**Font size = f(user preference, available space), with zoom as a multiplier on the result.**

```
 user default (root font size) ──┐
                                 ├─► your formula ─► computed font-size (CSS px) ─► × zoom ─► what the user sees
 viewport or container width ────┘
```

- **User preference** enters through `rem`/`em`/`%` (they scale with the root size) and not through `px`/`vw`.
- **Available space** enters through `vw`/`vi` (viewport) or `cqi` (container).
- **Zoom** doesn't change your formula; it changes the *inputs*: the CSS viewport narrows by the zoom factor, `rem` stays the same in CSS px, and the browser then magnifies everything.

That is why `rem` grows 2× at 200% zoom (CSS size constant, magnified 2×) while `5vw` doesn't grow at all (CSS size halves because the viewport halves, then magnification doubles it back). A fluid formula that mixes a `rem` floor with a *gentle* `vw` slope grows by *somewhere between* these extremes. **Your job is to keep that growth comfortably above 2× at some reachable zoom level.**

**The readability stack.** Size is one of six dials that act together:

| Dial | Rule of thumb (convention) | Where it lives |
|---|---|---|
| Size | ≥ user default for body; fluid within a limited range | this lesson |
| Leading | ≈1.4–1.6 body, 1.1–1.3 headings | L15 |
| Measure | ≈45–75 characters per line | this lesson |
| Contrast | 4.5:1 normal text (AA) | L10 |
| Weight/optical size | heavier or `opsz` for small text, lighter in dark mode | L14 |
| Spacing | survive WCAG 1.4.12 overrides | L15 |

---

## 4. Technical explanation

### 4.1 Which unit listens to what

| Unit | Responds to user's default size? | Responds to viewport? | Zoom (visual size) |
|---|---|---|---|
| `px` | no | no | grows with zoom |
| `rem` / `em` / `%` | **yes** (relative to the root or parent) | no | grows with zoom |
| `vw` / `vi` | no | **yes** | **constant** (viewport shrinks as zoom grows) |
| `cqi` | no | **its container** | depends on how the container is sized |
| `ch`, `ex`, `lh` | via the font size | no | grows with zoom |

**Measured** (iframes simulating zoom of a 1200px-wide viewport; "×" is visible-size growth relative to 100%):

| `font-size` | 100% (1200px) | 200% (600px) | 500% (240px) |
|---|---|---|---|
| `1rem` | 16px, ×1.00 | 16 CSS px, **×2.00** | **×5.00** |
| `5vw` | 60px, ×1.00 | 30 CSS px, **×1.00** | 12 CSS px, **×1.00** |
| `clamp(1rem, .5rem + 2vw, 3rem)` | 32px | 20 CSS px, **×1.25** | 16 CSS px, **×2.50** |
| `clamp(1rem, 1rem + .5vw, 1.25rem)` | 20px | 19 CSS px, **×1.90** | 17.2 CSS px, **×4.30** |
| `clamp(1rem, .9167rem + .4167vw, 1.25rem)` | 19.67px | 17.17 CSS px, **×1.75** | 16 CSS px, **×4.07** |

`5vw` **never** grows: that is the failure WCAG 1.4.4 targets (and a W3C technique documents it). The third row (max = 3× min) reaches only ×1.25 at a *real* 200% zoom and ×2.5 at 500%: it "passes" only in the lenient reading of the success criterion (scale to 200% by the 500% zoom limit), but a user at 200% sees 125%. The fourth and fifth (max = 1.25× min) grow ×1.9 / ×1.75 at 200% and ×4+ at 500%.

**Guardrails** found in the sources: Smashing Magazine, OddBird and Chrome's fluid-scaling guide say that if the **maximum is no more than 2.5× the minimum**, the size reliably passes 1.4.4 in modern browsers; Adrian Roselli's warning is that `vw` and capped `clamp()` can fail, so **always test with zoom**. Treat 2.5× as a rule of thumb for a fixed range; the real test is the table above for *your* numbers.

### 4.2 Respecting the user's default size

Measured with the iframe's root font size set to 16px vs 32px (simulating a user preference), at a 1000px viewport:

| Declaration | root 16px | root 32px |
|---|---|---|
| `font-size: 18px` | 18 | **18** (ignores preference) |
| `font-size: max(1em, 20px)` | 20 | **32** |
| `font-size: clamp(1rem, 16px + .25vw, 1.25rem)` | 18.5 | **32** |

`max(1em, 20px)` is the idiom from web.dev: "my preferred size or the user's, whichever is larger". The last row shows the subtlety of mixing `px` into the preferred value: the user's bigger default is honored only through the **rem floor** (32) and the text can't grow beyond it with their preference (the 1.25rem cap is 40, but the px-based middle value is 18.5, so the floor wins). A 2× user setting gave ×1.73, not ×2. Put `rem` in the preferred part too (`clamp(1rem, .9rem + .5vw, 1.25rem)`) so everything scales with the preference.

**Don't** set `html { font-size: 12px }` or `62.5%`-style hacks without resetting body text to a sensible `rem`; tiny roots make every `rem` tiny. Keep the root at `100%` (the user's choice) and put your design in `rem` values.

### 4.3 Deriving a fluid `clamp()`

Goal: `min` size at viewport `vMin`, `max` size at `vMax`, linear in between.

```
slope     = (max − min) / (vMax − vMin)        // px per px of viewport width
intercept = min − slope × vMin                 // px
font-size: clamp(min, intercept + (slope × 100)vw, max)
```

Worked example: 16px at 320px → 20px at 1280px. slope = 4/960 = 0.004167 → **0.4167vw**; intercept = 16 − 0.004167 × 320 = **14.667px = 0.9167rem**.

```css
font-size: clamp(1rem, 0.9167rem + 0.4167vw, 1.25rem);
```

**Measured:** 320px → 16.00, 800px → **18.00**, 1280px → 20.00, 1600px → 20.00 (capped). The numbers match the hand calculation.

Notes:

- Use `rem` for min/max and the intercept so user preference scales them; the `vw` slope is the only viewport-driven part.
- Use **`vi`** instead of `vw` if you care about vertical writing modes (`vi` is the inline-axis unit).
- Keep ratios small: a body font shouldn't vary more than ~25%; headings can vary 1.5–2.5× (convention + the 2.5× guideline above).
- Prefer a **few tokens** (step −1…5) computed once, not a custom clamp on every element.
- Tools (Utopia, generators) output exactly this; understand the formula so you can review the output.

### 4.4 Container-relative type: `cqi`

If a component's width, not the viewport's, should drive its text, use container query length units. The container must declare `container-type`:

```css
.card { container-type: inline-size; }
.card h3 { font-size: clamp(1rem, 4cqi, 2rem); }   /* 1cqi = 1% of the card's inline size */
```

**Measured** (`clamp(1rem, 4cqi, 2rem)` on a child): container 300px → **16**, 400px → **16** (exactly 4cqi = 16), 600px → **24**, 900px → **32** (4cqi would be 36, capped).

Pitfalls:

- **A container's own `cqi` resolves against its *ancestor* container**, not itself. Measured: `container-type: inline-size; width: 400px; font-size: 10cqi` computed **100px**: 10% of the 1000px viewport, not 40px. Put the text in a child.
- With **no** container ancestor, `cqi` falls back to the (small) viewport: measured `10cqi` = 100px in a 1000px-wide window.
- `container-type: inline-size` applies inline-size containment: the element's width can no longer depend on its content (it needs a width from layout), which surprises people in shrink-to-fit contexts (flex/inline-block).
- `cqi` ignores user preference like `vw` does: keep a `rem` floor and a gentle slope, and test with zoom (zoom changes container width only if the container is viewport-driven).
- web.dev's pattern: `clamp(1rem, .875rem + .5cqi, 1.25rem)` (floor = user preference, small slope, small cap).

### 4.5 Type scales with CSS math

A modular scale multiplies a base by a ratio per step. With `pow()`:

```css
:root {
  --ratio: 1.25;
  --step-0: 1rem;
  --step-1: calc(var(--step-0) * pow(var(--ratio), 1));   /* 1.25rem */
  --step-2: calc(var(--step-0) * pow(var(--ratio), 2));   /* 1.5625rem */
  --step-3: calc(var(--step-0) * pow(var(--ratio), 3));   /* 1.953rem */
}
```

**Measured:** `calc(1rem * pow(1.25, 3))` computes **31.25px** and `CSS.supports` is true in Chrome 153 (check caniuse for your support floor, or precompute the numbers). Fluid scales (the Utopia approach) compute each step at two viewports with two ratios (e.g. 1.2 at 320px, 1.25 at 1280px) and emit one `clamp()` per step. Store results as **custom properties** so components say `font-size: var(--step-2)`; this is also the natural Tailwind/Angular token boundary.

### 4.6 Measure (line length) and `ch`

`1ch` is the advance width of the **"0" glyph** in the element's font. Measured (Open Sans 18px): "0" = **10.30px (0.572em)**, so `65ch` = **668.97px**. But in real lowercase English text, with narrower average glyphs (and spaces), that line held **76.4 characters on average** in my test, not 65.

So `ch` is an **approximation tied to the font**; it is good because it scales with font size and family, but calibrate it: to land near 65 characters in this font I'd choose about **55ch** (65/76.4 × 65 ≈ 55). Measure with the per-line widths snippet from Lesson 15 or count characters per line in DevTools.

Practical rules (convention): body text ≈ 45–75 characters per line; narrower for small screens (the viewport does that), capped on wide ones (`max-inline-size: 65ch`); longer measure → a bit more leading (e.g. 1.6 instead of 1.5); put the cap on the **text container** (`article`, `.prose`), not on the page wrapper if you also need wide figures or tables.

### 4.7 Readability beyond size

- **Contrast** (L10): AA 4.5:1 for normal text; fluid size doesn't change that, but light text on dark backgrounds often needs slightly more weight or leading.
- **Weight and optical size** (L14): at small sizes, heavier weights or `font-optical-sizing: auto` with an `opsz` axis improve legibility; at large sizes a lighter, tighter design looks better.
- **Leading** (L15): unitless; reduce for large headings; never use `px` line-height on a fluid size.
- **Spacing overrides** (L15): content must survive WCAG 1.4.12 values; avoid fixed heights.
- **Alignment:** left-align (start) body text; centered text is for short blocks; justified text needs hyphenation and care (L15).
- **Fallback consistency:** `font-size-adjust` (Baseline newly available since July 2024) keeps the x-height steady if the web font fails; combine with the fallback tools from L14.
- **Language and scripts:** CJK, Arabic and Devanagari need different leading and sizes than Latin; set `lang` and test (convention).

### 4.8 `text-size-adjust` (mobile text inflation)

Some mobile browsers **inflate** text on pages that weren't designed for small screens. `text-size-adjust: none | auto | <percentage>` controls that. MDN lists it as **limited availability**; caniuse shows Chromium-based mobile browsers support it, and the unprefixed property is not in Firefox. On a properly responsive page (with `<meta name="viewport" content="width=device-width, initial-scale=1">`) inflation shouldn't happen, so **leave it alone**. Don't use `none` to hide a layout problem; it also removes a safeguard for users on poorly adapted content. Measured: `CSS.supports('text-size-adjust','none')` is true on desktop Chrome 153 (it has no effect there).

Related: viewport meta values that **block pinch zoom** (`user-scalable=no`, a low `maximum-scale`) work against WCAG 1.4.4 (verify the criterion's current wording); don't ship them.

### 4.9 Testing checklist (do all of these)

1. Browser **zoom 200%**, then 400%: no loss of content, text visibly 2× (WCAG 1.4.4 and the related reflow criterion; verify details in the W3C docs).
2. Change the browser's **default font size** to 24–32px (not just zoom): body text must follow.
3. **Text-only zoom** where available (Firefox has this option) for the spacing side of the story.
4. 320px and 1920px viewports: measure and line lengths in range; no horizontal scroll.
5. Long translated strings (German, Finnish) and CJK text.
6. Print `getComputedStyle(el).fontSize` at three widths (the iframe snippet in section 7 automates the zoom simulation).

---

## 5. Syntax and examples

```css
/* Root: respect the user */
html { font-size: 100%; }

/* Fluid body: 1rem at 320 → 1.25rem at 1280 (derived in 4.3) */
body {
  font-size: clamp(1rem, 0.9167rem + 0.4167vw, 1.25rem);
  line-height: 1.5;
}

/* Fluid scale tokens */
:root {
  --step-0: clamp(1rem,    0.9167rem + 0.4167vw, 1.25rem);
  --step-2: clamp(1.5rem,  1.2rem + 1.2vw,       2.25rem);   /* max 1.5× min */
  --step-4: clamp(2rem,    1.4rem + 2.4vw,       3.5rem);    /* max 1.75× min */
}
h1 { font-size: var(--step-4); line-height: 1.1; text-wrap: balance; }
h2 { font-size: var(--step-2); line-height: 1.2; }

/* Measure on the text container */
.prose { max-inline-size: 60ch; }
.prose :where(p, ul, ol) { margin-block: 1em; }

/* Component-relative */
.card { container-type: inline-size; }
.card .title { font-size: clamp(1.125rem, 0.875rem + 2cqi, 1.75rem); }

/* Floor = user preference, preferred design size */
.note { font-size: max(1em, 0.875rem); }
```

**Counter-examples:**

```css
h1 { font-size: 6vw; }                         /* never grows with zoom: fails 1.4.4 */
html { font-size: 12px; }                      /* overrides the user; every rem is tiny */
h1 { font-size: clamp(1rem, 2vw, 4rem); }      /* max = 4× min: reaching 2x at 200% zoom is unlikely; test */
p  { font-size: 14px; line-height: 20px; }     /* px leading breaks when text is enlarged/overridden */
```

---

## 6. Step-by-step behavior

**Case: `font-size: clamp(1rem, 0.9167rem + 0.4167vw, 1.25rem)` on a 1200px laptop viewport, user default 16px, then the user zooms to 200%.**

1. At 100%: viewport 1200px → `0.4167vw` = 5px; `0.9167rem` = 14.67px; preferred = 19.67px; between 16 and 20 → **19.67px**.
2. User presses zoom to 200%: the browser narrows the **CSS viewport** to 600px and will magnify rendering by 2×.
3. Recompute: `0.4167vw` = 2.5px; preferred = 17.17px; between 16 and 20 → **17.17 CSS px**.
4. Magnified: 17.17 × 2 = **34.3px visible**, which is ×1.75 the original 19.67: the text grew, but less than 2× because the `vw` part shrank while the floor didn't.
5. At 500%: viewport 240px → 16 (floor) → ×5 = 80px visible: ×4.07.
6. Conclusion: it grows monotonically but sub-linearly at 200%; whether that is acceptable depends on your policy (many teams add: *test at 200% and require ≥ ×1.75–2*, or reduce the `vw` slope). With a *smaller* slope the result approaches the pure-`rem` ×2.

**Case: user sets the default to 32px, page uses `max(1em, 20px)`** → computed `max(32, 20)` = **32px**; the page honors the preference but your design preference loses.

---

## 7. Visual demonstration

This page runs the zoom simulation for any CSS value; paste your `font-size` candidates into `cases`.

```html
<!doctype html><meta charset="utf-8"><pre id="o"></pre><div id="w"></div>
<script>
const w = document.getElementById('w'), out = [];
const frame = (width, css, root = '100%') => new Promise(res => {
  const f = document.createElement('iframe');
  f.style.cssText = `width:${width}px;height:100px;border:0`;
  f.srcdoc = `<!doctype html><html style="font-size:${root}"><body style="margin:0"><div id=t style="${css}">x</div></body></html>`;
  w.append(f);
  const tick = () => {
    const d = f.contentDocument, t = d && d.getElementById('t');
    if (t && f.contentWindow.innerWidth === width) {
      const v = parseFloat(f.contentWindow.getComputedStyle(t).fontSize); f.remove(); res(v);
    } else setTimeout(tick, 20);
  };
  tick();
});
const cases = {
  '5vw': 'font-size:5vw',
  '1rem': 'font-size:1rem',
  'fluid': 'font-size:clamp(1rem,.9167rem + .4167vw,1.25rem)'
};
(async () => {
  for (const [name, css] of Object.entries(cases)) {
    let base, row = [];
    for (const z of [1, 2, 5]) {            // zoom factors; base viewport 1200px
      const px = await frame(1200 / z, css); const visible = px * z;
      if (z === 1) base = visible;
      row.push(`z${z}: ${px.toFixed(2)} css → ×${(visible / base).toFixed(2)}`);
    }
    out.push(name + '  ' + row.join(' | '));
  }
  document.getElementById('o').textContent = out.join('\n');
})();
</script>
```

Expected output matches the table in 4.1. Use it as a **unit test** for your type tokens.

---

## 8. Real-world applications

- **Design systems:** a token file with `--step-*` fluid sizes, a `.prose` measure class, and a documented zoom test in the contributing guide.
- **Marketing pages:** large hero headlines with `clamp()` and `text-wrap: balance`, a cap of ~1.75–2.5× min, plus container-based sizing for cards in a CMS grid.
- **Dashboards:** mostly **fixed `rem` sizes** (dense UI doesn't want fluid body text) with fluid headings only; `tabular-nums` (L14); respect user default size.
- **Docs/articles:** `max-inline-size: 60–70ch`, `line-height: 1.6`, `hyphens` where appropriate, larger body on large screens via a small `vw` slope.
- **Embedded widgets/microfrontends:** `cqi` so the widget reacts to its slot, not the page.

---

## 9. Alternatives and trade-offs

| Approach | Pros | Cons |
|---|---|---|
| Fixed `rem` scale + media/container breakpoints | Predictable, fully zoom-friendly, easy review | Steps at breakpoints; more rules |
| Fluid `clamp()` with `vw` slope | Smooth, few rules | Zoom growth <2× if the slope is large; harder to reason; needs testing |
| Fluid with `cqi` | Component-relative, reusable | Needs `container-type`; own-`cqi` pitfall; containment side-effects |
| `vw` only | Simplest | Fails zoom; never use for text |
| `px` only | Precise | Ignores user preference |
| `max(1em, X)` | Honors user preference as a floor | The design size can lose if the user's setting is larger |
| JS-driven sizing | Arbitrary logic | Layout thrash, FOUC, avoid for typography |

---

## 10. Common mistakes and misconceptions

1. **`font-size: Nvw`** alone (measured: ×1.00 at every zoom).
2. **Mixing `px` into the preferred value and calling it accessible.** The preference then enters only via the rem floor (measured: user 2× gave ×1.73).
3. **Believing "clamp is always safe for zoom".** The max/min ratio and slope matter (measured: max 3× min gave ×1.25 at 200%).
4. **Setting `html { font-size: 62.5% }` and forgetting to restore body text.** Tiny text for everyone.
5. **`html { font-size: 12px }` or 14px** (overrides the user).
6. **Using `cqi` on the container itself** (resolves against its ancestor: measured 100px, not 40px).
7. **Using `ch` as "characters per line".** It is the width of "0" (measured 0.572em; 65ch held ~76 characters).
8. **Fluid line-height in `px`.** Use unitless.
9. **Fluid type on dense UI** (tables, forms) where predictable sizes matter more.
10. **Testing only by resizing the window.** Window resize changes width *without* the zoom magnification; test zoom and default size separately.
11. **Disabling pinch zoom** with viewport meta.
12. **Using `text-size-adjust: none` to "fix" inflation** instead of fixing the layout/viewport meta.
13. **No upper cap** on fluid sizes (huge text on ultrawide screens) or **no floor** (tiny on phones).
14. **Not accounting for translations**: longer words need `overflow-wrap`/`hyphens` and flexible containers (L15).

---

## 11. Debugging techniques

- **Print computed sizes** at a few widths (the snippet in section 7) rather than eyeballing.
- **DevTools:** *Computed* pane → `font-size`; in the Styles pane hover a `clamp()` to see the resolved value; toggle the device toolbar and zoom (Ctrl/Cmd +) separately.
- **Change the browser default font size** (not zoom): if text doesn't change, you have `px` or `vw` sizing.
- **Highlight growth:** compute `visibleSize(zoom 2) / visibleSize(zoom 1)`; if < 1.75 for body text, reduce the `vw` slope.
- **Check which container `cqi` resolves against:** `getComputedStyle` a child, and look for `container-type` on ancestors (and don't use `cqi` on the container itself).
- **Find fixed leading:** search for `line-height` values in `px` on fluid text.
- **Use the 320px test** (narrow viewport) for overflow of long words (L15).

---

## 12. Best practices

1. Leave the root at `100%`; define sizes in `rem` (or `em` for component-relative).
2. Make fluid sizes **`clamp(<rem>, <rem> + <slope>vw, <rem>)`**, derive them from a formula (4.3), and store them as tokens.
3. Keep **max ≤ ~2.5× min**, and for body text keep the range small (≈1–1.25×). Verify with the zoom test.
4. Use **unitless** line-height; set a **measure** in `ch` (calibrated) on the text container.
5. Use container units only inside a declared container, on children.
6. Keep dense UI on fixed `rem` steps; use fluid for headings and marketing content.
7. Test: zoom 200%/400%, default font size 24–32px, 320px and wide viewports, translated strings, CJK.
8. Don't block zoom; don't touch `text-size-adjust` on a responsive page.
9. Document the **policy** (min growth at 200%, ratio cap) in the design system, so reviews are mechanical.
10. Combine with text layout rules from L15 (`text-wrap`, wrapping, no fixed heights).

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Zoom growth.** For `clamp(1rem, 1rem + .5vw, 1.25rem)`, starting from a 1200px viewport at 100%, compute the CSS size and visible growth at 200% (600px) and 500% (240px). Then do the same for `4vw`. Which one passes the 200% test?

**E2 — Derive a clamp.** 18px at 375px → 24px at 1440px. Compute slope, intercept in px and rem, write the `clamp()`, and evaluate it at 768px. Does it satisfy the 2.5× rule?

**E3 — Repair.** Rewrite `h1 { font-size: 6vw; line-height: 52px }` so it respects user preference, has sensible limits and unitless leading, with a 2rem floor and a 4rem cap at the largest sizes. Check the ratio.

**E4 — User default 32px.** Predict the computed `font-size` at a 1000px viewport with root 32px for `18px`, `max(1em, 20px)`, `clamp(1rem, 16px + .25vw, 1.25rem)`. Then fix the third so the user's preference scales everything.

**E5 — `cqi`.** `.card { container-type: inline-size }`. Predict the child's `clamp(1rem, 4cqi, 2rem)` for card widths 300, 400, 600, 900. Then explain why `.card { font-size: 10cqi }` in a 1000px viewport with `.card` 400px wide computes to 100px, and fix it.

**E6 — Measure.** In Open Sans, "0" is 0.572em wide. How many pixels is `65ch` at 18px? Real text averaged 76 characters per line at `65ch`. What `ch` value gives ≈65 characters per line, and why can't you rely on `ch` equal to characters?

**E7 — Type scale.** Base 1rem, ratio 1.25. Compute steps 1–5 in rem, write them with `pow()`, and say what you would do if you must support a browser without `pow()`.

**E8 — Audit.** List every accessibility/readability problem: `html { font-size: 12px } h1 { font-size: 6vw } .hero { font-size: clamp(1rem, 2vw, 4rem) } p { line-height: 18px; width: 900px } <meta name="viewport" content="width=device-width, maximum-scale=1">`.

**E9 — Component type.** Design a card title that scales with its container, with a floor equal to the user's size and a cap, and a fallback for browsers without container units. Say which parts could fail zoom.

**E10 — Framework and test plan.** (a) Tailwind: expose `--step-*` tokens as `text-*` utilities. (b) Angular: where does `container-type` go for a component's host? (c) React/Next.js: how do you apply tokens without inline `vw`? (d) Write a 6-item manual test plan for a new typography token set.

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** `clamp(1rem, 1rem + .5vw, 1.25rem)`: 100% → 20px (cap); 200% → 16 + 3 = **19 CSS px**, visible 38 → **×1.90**; 500% → 16 + 1.2 = **17.2 CSS px**, visible 86 → **×4.30**. `4vw`: 48px at 100%; 200% → 24 CSS px, visible 48 → **×1.00**; never grows. The clamp passes the 500% criterion and is close to ×2 at 200%; `4vw` fails.
- **E2:** slope = 6/1065 = 0.005634 → **0.5634vw**; intercept = 18 − 0.005634 × 375 = **15.887px = 0.9929rem**. `clamp(1.125rem, 0.9929rem + 0.5634vw, 1.5rem)`. At 768px: 15.887 + 4.327 = **20.21px**. Ratio 24/18 = 1.33 ≤ 2.5 ✓.
- **E3:** `h1 { font-size: clamp(2rem, 1.5rem + 2vw, 4rem); line-height: 1.1; }`. Ratio 4rem/2rem = 2 ≤ 2.5 ✓. (`6vw` never zooms; `52px` leading breaks proportion.) Verify with the zoom test; at a 1200px viewport the middle term is 24 + 24 = 48px (3rem), above the floor and below the cap.
- **E4:** `18px` → **18**; `max(1em, 20px)` → **32**; `clamp(1rem, 16px + .25vw, 1.25rem)` → **32** (the floor; measured). Fix: `clamp(1rem, 0.9rem + 0.25vw, 1.25rem)`, so the preferred part scales with the root too.
- **E5:** 300 → **16**, 400 → **16**, 600 → **24**, 900 → **32**. `font-size: 10cqi` on the container itself resolves against the **nearest ancestor container (or the viewport)**, so 10% of 1000 = 100px (measured). Fix: put text in a child, `.card > .title { font-size: clamp(1rem, 4cqi, 2rem) }`.
- **E6:** 65 × 0.572 × 18 = **668.97px**. For ≈65 characters, scale 65/76.4 → ≈ **55ch** (569px). `ch` is the width of "0", which is wider than the average lowercase letter, so characters-per-line depends on the font and the text; calibrate by measuring.
- **E7:** 1.25, 1.5625, 1.953125, 2.44140625, 3.0517578125 rem. `--step-n: calc(1rem * pow(1.25, n))`. Without `pow()`: precompute the literals (or multiply in a build step / Sass), or write `calc(var(--step-2) * 1.25)` chaining.
- **E8:** `html { font-size: 12px }` overrides the user; `6vw` never grows with zoom (fails 1.4.4); the `.hero` clamp has max 4× min and a `vw` slope, so growth at 200% is poor (test); `line-height: 18px` breaks with larger text and WCAG spacing; `width: 900px` doesn't reflow at 320px (use `max-inline-size` + `ch`); `maximum-scale=1` blocks pinch zoom.
- **E9:**
  ```css
  .card { container-type: inline-size; }
  .card .title { font-size: 1.25rem; }                                     /* fallback */
  @supports (font-size: 1cqi) {
    .card .title { font-size: clamp(1rem, 0.75rem + 2.5cqi, 1.75rem); }    /* floor = user size; ratio 1.75 */
  }
  ```
  Zoom risk: the `cqi` part shrinks if the card shrinks with the viewport; keep the slope small and the floor in `rem`, then test at 200%.
- **E10:** (a) Tailwind v4: `@theme { --text-step-2: clamp(...); }` creates a `text-step-2` utility (v3: `theme.extend.fontSize`); verify naming in your version. (b) In the component's styles: `:host { display: block; container-type: inline-size; }`, so the host element is the container for children. (c) Define tokens in a global stylesheet/CSS module and use classes or CSS variables; avoid inline `vw` strings in JSX/templates. (d) Test plan: 200% zoom; 400% zoom; default font 24px and 32px; 320px and 1920px; a long German/Finnish string; a CJK string; WCAG 1.4.12 spacing override; confirm line length 45–75 characters.
</details>

---

## 14. Active recall (without looking)

1. Which three inputs determine what size the user sees?
2. Which units follow the user's default size, and which don't?
3. Why does `5vw` never grow with zoom?
4. Write the slope/intercept formula for a fluid `clamp()`.
5. What does "max ≤ 2.5× min" guard against, and what is the real test?
6. Why use `rem` in the preferred part of the clamp?
7. What does `max(1em, 20px)` do with a user default of 32px?
8. Where must `container-type` be declared for `cqi`, and what does `cqi` resolve to on the container itself?
9. What does `1ch` measure, and why is 65ch not 65 characters?
10. Why unitless line-height for fluid text?
11. When should you leave `text-size-adjust` alone?
12. Name four checks in your typography test plan.

---

## 15. Interview preparation

**Q1. How do you make fluid typography accessible?** `rem` floor/cap and a `rem` intercept, a gentle `vw` slope, max ≤ ~2.5× min, no `vw`-only sizes, and verify by zoom (200%/500%) and by changing the default font size.

**Q2. Why can `vw` fail WCAG 1.4.4?** Zoom shrinks the CSS viewport, so `vw` sizes shrink by the same factor the zoom magnifies: the visual size doesn't change.

**Q3. Derive a clamp for 16px→20px between 320px and 1280px.** slope 4/960 → 0.4167vw; intercept 14.667px = 0.9167rem; `clamp(1rem, .9167rem + .4167vw, 1.25rem)`.

**Q4. Viewport units or container units?** Page-level headings tied to the screen → viewport; reusable components in variable slots → `cqi` inside a declared container (support: Chrome/Edge 105, Firefox 110, Safari 16).

**Q5. How long should a line be, and how do you set it?** ≈45–75 characters; `max-inline-size` in `ch`, calibrated for the font (ch is the "0" width).

**Q6. What is `text-size-adjust` for?** Controlling mobile text inflation; on responsive pages leave it alone.

**Q7. Design-system policy for type.** Tokens as `clamp()` custom properties, a ratio cap, a documented zoom test and default-size test, unitless leading, `.prose` measure.

---

## 16. Key takeaways

- User sees size = (your formula of **user default** and **space**) × **zoom**. `rem` respects the default; `vw`/`cqi` respond to space; `px` and `vw` ignore the default; `vw` cancels zoom.
- Fluid size: `clamp(min, intercept + slope·vw, max)`, intercept and slope from two points; keep `rem` in all parts; derived example 16→20px gave 18.00px at 800px (measured).
- Zoom growth is a number you can compute: `5vw` ×1.00; capped clamps range ×1.25–×1.90 at 200% depending on ratio and slope (measured). Test it; the 2.5× rule is a guideline, not a proof.
- A user's bigger default survives only through `rem`; `max(1em, X)` honors it.
- `cqi` resolves against the nearest container ancestor, never the element itself (measured 100px, not 40px).
- `ch` ≠ characters per line (0.572em for "0"; 65ch held ≈76 characters); calibrate.
- Readability is a stack: size, leading, measure, contrast, weight, spacing. Keep dense UI fixed, headings and marketing fluid.
- Don't block zoom; don't touch `text-size-adjust` on responsive pages.

---

## 17. References

- web.dev: Responsive and fluid typography with Baseline CSS features (Dec 2025): <https://web.dev/articles/baseline-in-action-fluid-type>
- web.dev: Container queries and units in action (`cqi` typography): <https://web.dev/articles/baseline-in-action-container-queries>
- Chrome for Developers: Fluid scaling (container query units, `clamp()` and the 2.5× guideline): <https://developer.chrome.com/docs/modern-web-guidance/guides/css/fluid-scaling>
- Smashing Magazine: Addressing accessibility concerns with using fluid type: <https://smashingmagazine.com/2023/11/addressing-accessibility-concerns-fluid-type>
- Adrian Roselli: Responsive type and zoom: <https://adrianroselli.com/2019/12/responsive-type-and-zoom.html>
- OddBird: type visual (fluid font-size calculations): <https://www.oddbird.net/2025/08/26/type-visual/>
- W3C Understanding SC 1.4.4 Resize Text: <https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html>
- W3C Understanding SC 1.4.12 Text Spacing: <https://www.w3.org/WAI/WCAG21/Understanding/text-spacing.html>
- MDN: `text-size-adjust` (limited availability): <https://developer.mozilla.org/en/CSS/text-size-adjust>
- Can I use: `text-size-adjust`: <https://caniuse.com/text-size-adjust>
- Web platform features explorer: `font-size-adjust` (newly available since 2024-07-25): <https://web-platform-dx.github.io/web-features-explorer/features/font-size-adjust>
- Can I use: container query length units: <https://caniuse.com/mdn-css_types_length_container_query_length_units>
- CSS Values and Units Level 4 (`clamp()`, `pow()`, `ch`, `lh`): <https://www.w3.org/TR/css-values-4/>
- CSS Containment Level 3 (container query units): <https://www.w3.org/TR/css-contain-3/>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 17 — Backgrounds, Borders, Radius, Shadows.*
