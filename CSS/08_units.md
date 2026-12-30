---
layout: default
title: "Lesson 08 — Length Units and Viewport Units"
---
{% raw %}

# Lesson 08 — Length Units and Viewport Units

> Module 3 — Values, units, and CSS functions · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [07 — Selectors III](07_modern_selectors_and_strategy.md) · Next: Lesson 09 — Intrinsic Keywords and Math Functions *(say `next`)*

**Prerequisites:** [Lesson 04](04_value_processing.md) (computed vs used values; `em`/`rem` computation, percentages stay until layout). Everything here is an application of that lesson.

---

## 0. Warm-up retrieval (answer before reading on)

1. At which value stage does `1.5em` become pixels? And `50%`?
2. For which property is `em` relative to the *parent's* font-size, and what is it relative to everywhere else?
3. What does a child inherit: `font-size: 1.2em` or the resulting px value?
4. What does `getComputedStyle(el).width` return for `width: 50%` on a rendered element?
5. *(L07)* Specificity of `:where(.a) .b`? Of `:is(.a, #b) .c`?

(Answers: computed stage; `50%` becomes px at layout (used) · `font-size`; the element's own computed font-size · the computed px value · the used width in px · `(0,1,0)` and `(1,1,0)`.)

---

## 1. Learning objectives

After this lesson you can:

1. Classify CSS units into **absolute**, **font-relative**, **viewport-relative**, **container-relative** and **percentage-based**, and say what each one is relative to and at which stage it resolves.
2. Explain what a CSS `px` really is (and isn't), and why `1in = 96px` is not a physical measurement on screens.
3. Choose between `px`, `rem`, `em`, `ch`, `lh`, `%`, `vw/vh`, `svh/lvh/dvh` and `cq*` for a given design problem, with trade-offs and accessibility implications.
4. Explain the **small / large / dynamic viewport** units and why `100vh` misbehaves on mobile browsers.
5. Diagnose classic bugs: `100vw` horizontal scroll, `em` compounding, `62.5%` root hacks, viewport-only font sizes failing zoom.
6. Use the unit rules correctly (unitless zero, `calc()` unit mixing, required units on times).
7. Apply this in React (numeric style values), Angular (`[style.width.rem]`) and Tailwind (`h-dvh`, rem-based scale).

---

## 2. Context and motivation

Every length in CSS must be expressed *relative to something*. The unit you choose decides **what that something is**, and therefore what happens when the *context changes*: the user raises their default font size, rotates a phone, zooms to 200%, resizes a sidebar, nests a component in a bigger card, or switches to print.

The central design question is therefore not "what size?" but **"what should this size follow?"**

| If the size should follow… | use… |
|---|---|
| nothing (a fixed hairline, a 1px border) | `px` |
| the user's reading size preference | `rem` (global) / `em` (local to the component's own font-size) |
| the text itself (line length, icon next to text, spacing tied to line height) | `ch`, `em`, `lh` |
| the parent/containing block | `%` and layout algorithms (Grid `fr`, flex) |
| the viewport | `vw`, `vh`, `vmin`, `vmax` and the `s/l/d` variants |
| a component's own container | `cqw`, `cqi`, … (Lesson 31) |

---

## 3. Conceptual explanation (mental model)

### Units are "reference + multiplier"

`1.5em` means "1.5 × *the reference length em*". Each unit family has a different **reference** and is resolved at a different **time**:

```
 UNIT FAMILY          REFERENCE (what it follows)                      RESOLVED AT
 px, in, cm, pt…      fixed ratios to the CSS reference pixel          parse/computed (constant)
 em, ex, ch, lh       this element's font metrics (em: parent for font-size)   computed
 rem, rex, rch, rlh   the ROOT element's font metrics                  computed
 vw, vh, vi, vb, …    the viewport size (small/large/dynamic variants) computed (+ updates on resize)
 cqw, cqh, cqi, …     nearest container's content box                  computed/layout (with containment)
 %                    a property-specific reference (usually the containing block)   LAYOUT (used)
 fr                   leftover space in a grid                         LAYOUT (grid sizing)
```

Everything except `%` and `fr` becomes a **fixed length (px) at the computed stage** (Lesson 04); that's why *children inherit pixels, not `em` expressions*.

### The CSS pixel is an angle, not a hardware pixel

The CSS reference pixel is defined (by the spec) as **the visual angle of one pixel on a 96 dpi device at arm's length**, so that content looks roughly the same size across devices. On a 2× display, one CSS `px` is 2×2 device pixels (`window.devicePixelRatio === 2`). Browser **zoom** changes the ratio between CSS and device pixels, which is why `px` content *does* scale with zoom, but not with the user's *default font-size setting* (see 4.6).

---

## 4. Technical explanation

### 4.1 Absolute length units

| Unit | Definition | In px |
|---|---|---|
| `px` | CSS pixel | 1 |
| `in` | inch | 96 |
| `cm` | centimeter | 96 ÷ 2.54 ≈ 37.795 |
| `mm` | millimeter | ≈ 3.7795 |
| `Q` | quarter-millimeter | ≈ 0.945 |
| `pt` | point (1/72 in) | ≈ 1.333 |
| `pc` | pica (12pt) | 16 |

The relationships are **fixed by definition** (`1in = 96px` always) but only **physically accurate in print** (and approximately on screens). On screens `1cm` is *not* guaranteed to measure one centimeter with a ruler. Use `pt/cm/mm/in` in **print stylesheets**; use `px` on screen for things that should not scale with text: hairlines, borders, shadows, small offsets, bitmap-alignment.

`<length>` as a data type has been Baseline widely available since 2015 — the original absolute units are not a support concern.

### 4.2 Font-relative units

| Unit | Relative to | Notes |
|---|---|---|
| `em` | the element's own computed `font-size` (**for the `font-size` property: the parent's**) | compounds through nesting (Lesson 04) |
| `rem` | the **root** element's computed `font-size` | respects the browser's default size if root isn't set in `px` |
| `ex` | x-height of the element's font | rarely used; depends on font |
| `ch` | advance width of the glyph "0" (zero) in the element's font | classic for **measure** (`max-width: 65ch`), tabular alignment |
| `cap` | cap-height of the font | for aligning icons with capital letters |
| `ic` | advance of the CJK water ideograph "水" | CJK layouts |
| `lh` | the element's computed `line-height` | spacing/icon sizes tied to line rhythm: `block-size: 1lh` |
| `rlh`, `rem`, `rex`, `rch`, `rcap`, `ric` | the **root** equivalents | |

Notes:

- `ch` is *exact* only for monospaced fonts; in proportional fonts "0" is an approximation of average width, so `65ch` ≈ 65–75 characters. Perfectly fine for measure.
- `lh`/`rlh` and the `cap`/`ic`/`rex`/`rch` family are newer than `em/rem/ch`; check your support matrix before relying on them without fallbacks.
- `em` is a **local** unit (follows the component's text size), `rem` is a **global** one (follows the user/root). Use each deliberately.
- A computed `line-height: normal` has no definite length for `lh`; engines use the font-derived value.

### 4.3 Viewport-relative units

`1vw` = 1% of the viewport width, `1vh` = 1% of the viewport height, `vmin`/`vmax` = the smaller/larger of the two; `vi`/`vb` = inline/block axis (writing-mode aware).

**The mobile problem and the `s/l/d` solution.** Mobile browsers have dynamic UI (URL bar, toolbars) that appears and disappears while scrolling, so "the viewport height" has no single value. CSS defines three families:

| Family | Meaning |
|---|---|
| `svh`, `svw`, `svi`, `svb`, `svmin`, `svmax` (**small**) | viewport with dynamic UI **expanded** (smallest viewport; content is never hidden behind bars) |
| `lvh`, `lvw`, … (**large**) | viewport with dynamic UI **retracted** (largest viewport) |
| `dvh`, `dvw`, … (**dynamic**) | the **current** size: changes as the UI shows/hides |
| `vh`, `vw`, … (**default**) | UA-chosen: on mobile, typically equals the **large** viewport |

Consequences:

- `height: 100vh` on a phone can be **taller than what is visible** while the toolbar is showing, so your bottom button hides behind the browser UI.
- `100svh` guarantees everything fits when bars are visible; `100lvh` fills the biggest area (backgrounds); `100dvh` tracks reality but **resizes during scroll**, which can cause layout changes/jank for layouts with expensive reflow.
- Support: the `sv*/lv*/dv*` viewport units are Baseline widely available (since June 2025) across the major engines; verify for older mobile browsers. Use a fallback by declaring the older value first:

```css
.app { min-height: 100vh; min-height: 100dvh; }   /* browsers that don't know dvh drop the 2nd line (Lesson 01) */
```

**Gotchas:**

- **`100vw` includes the vertical scrollbar's width** on platforms with classic (non-overlay) scrollbars, so `width: 100vw` on a page with a vertical scrollbar causes **horizontal overflow**. Prefer `width: 100%`/`inline-size: 100%` of a block container.
- Viewport units are **not accessible for font-size alone**: `font-size: 2vw` does not grow when the user zooms the page, because zooming *reduces the CSS viewport width* by the same factor. Combine with `rem` (`clamp(1rem, .9rem + 1vw, 2rem)`, Lesson 09) so zoom and font preferences still work.
- Viewport units ignore the **on-screen keyboard** (resize behavior differs between platforms); `visualViewport` (JS) and `env()`/`interactive-widget` viewport meta behaviors are separate topics (Lesson 29).
- `window.innerWidth` includes the scrollbar; `document.documentElement.clientWidth` doesn't.

### 4.4 Container query units

`cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax` are **1% of the query container's width, height, inline size, block size, and the smaller/larger of the two**. They need an ancestor with `container-type` (Lesson 31); **without one**, they fall back to the corresponding small viewport unit. They shipped in Chrome/Edge 105, Firefox 110 and Safari 16 (verify), i.e. they are broadly supported across current browsers. They let a component scale to *its own space* (`font-size: clamp(1rem, 4cqi, 2rem)`), not the page's.

### 4.5 Percentages: not a unit but a relationship

A `<percentage>` is resolved against a **property-specific reference**. It's computed as a percentage and **only becomes px at layout** (Lesson 04).

| Property | `%` refers to |
|---|---|
| `width`, `min/max-width` | containing block's **width** |
| `height`, `min/max-height` | containing block's **height** (only if that height is definite; otherwise behaves like `auto`) |
| `padding-*`, `margin-*` (all four sides) | containing block's **inline size (width)** (yes: even `padding-top`) |
| `top/right/bottom/left` (`inset`) | containing block's height/width respectively |
| `font-size` | the parent's font-size |
| `line-height` | the element's **own** font-size |
| `border-radius` | the element's own border box (width for horizontal, height for vertical radii) |
| `transform: translate(%)` | the element's **own** box size |
| `background-position`, `background-size` | the background positioning area / (box − image) rules |
| `flex-basis` | the flex container's inner main size |

Details and traps (percentage heights, aspect-ratio tricks with `padding-top: 56.25%`): Lesson 41.

### 4.6 Accessibility and zoom: why `rem` vs `px` matters

Two different user controls exist:

1. **Browser zoom (Ctrl/Cmd +/−):** scales **everything**, including `px`. Meets WCAG "resize to 200%" for most layouts.
2. **Default font size setting** (browser settings → font size): changes the **initial value of the root font-size** (default 16px). Only **relative units rooted in it** (`rem`, `em`, `%` of font-size, `ch`, `ex`, …) follow it. If you set `html { font-size: 16px }` or write `font-size: 14px`, you **override** the user's preference.

Guidance:

- Leave `html { font-size }` unset (or `100%`) and size type in `rem`.
- **The `62.5%` trick** (`html { font-size: 62.5% }` so `1rem = 10px` for the default 16px) *does* respect the user's setting (it's a percentage), but it changes the meaning of `rem` for every third-party stylesheet and component using `rem`/`em` assumptions, and means each body text declaration must be re-raised (`body { font-size: 1.6rem }`). Many teams now prefer leaving `rem` at 16px and using a token scale or `calc()`.
- Media queries in `em`/`rem` are relative to the **initial font size** (not your root rule), so breakpoints follow the user's setting (Lesson 29).
- Do **not** size text with `vw` alone; use `clamp()` with `rem`.

### 4.7 Numbers, zero and unit-mixing rules

- `0` may omit its unit **only for lengths** (`margin: 0`). **Times** need units (`transition-duration: 0s`; `0` is invalid), as do angles inside functions in many cases.
- A `<number>` is not a `<length>`: `width: 10` is invalid; `calc(1px + 0)` is invalid (a bare `0` is a number inside `calc`, not a length) – write `calc(1px + 0px)`.
- Mixing units is allowed in `calc()` for lengths/percentages (`calc(100% - 2rem)`), but spaces around `+` and `-` are required (Lesson 01).
- Unitless numbers are valid for `line-height`, `opacity`, `flex-grow/shrink`, `z-index`, `font-weight`, `order`, `scale`.
- Negative lengths are allowed for some properties (`margin`) and invalid for others (`padding`, `width`).

### 4.8 Other value families (preview)

`fr` (Grid flexible length, Lesson 25), `deg/rad/grad/turn` (angles), `s/ms` (times), `dppx/dpi/x` (resolutions), `%` as described, `<ratio>` (`16/9`). Math functions (`calc/min/max/clamp`) and intrinsic keywords are Lesson 09.

---

## 5. Syntax and examples

### Example A: A scalable component (React/Next/Angular identical CSS)

```css
:root { --space-1: .25rem; --space-2: .5rem; --space-3: 1rem; }       /* global, follows user font size */

.btn {
  font-size: 1rem;                         /* follows the user's default size */
  padding: .5em 1em;                       /* local: scales if the component's font-size changes */
  border: 1px solid currentcolor;          /* hairline: should not scale */
  border-radius: .375em;
  gap: .5ch;                               /* space tied to text width */
}
.btn svg { inline-size: 1.25em; block-size: 1.25em; }   /* icon follows text size */
.btn--lg { font-size: 1.25rem; }          /* padding & icon scale automatically */
```

### Example B: Readable measure and rhythm

```css
.prose { max-inline-size: 65ch; margin-inline: auto; padding-inline: 1rem; }
.prose :where(h2, h3) { margin-block: 1.5lh .5lh; }     /* spacing tied to line height (lh) */
```
`ch` ties the column width to the *font*, so changing the font/size keeps the line length right; `lh` ties vertical spacing to the *line box*.

### Example C: Full-height app shell with mobile-safe units

```css
.app {
  min-height: 100vh;            /* fallback */
  min-height: 100dvh;           /* tracks the visible viewport; use svh for stability */
  display: grid;
  grid-template-rows: auto 1fr auto;
}
.hero { min-block-size: 80svh; }        /* never taller than what's visible with bars showing */
.splash-bg { min-block-size: 100lvh; }  /* background fills the maximum area */
```

### Example D: The `100vw` bug and fixes

```css
/* ✗ page with a vertical scrollbar: 100vw is wider than the available width → horizontal scrollbar */
.banner { width: 100vw; }

/* ✓ */
.banner { inline-size: 100%; }
/* ✓ full-bleed inside a centered column (still careful with scrollbar width): */
.full-bleed { margin-inline: calc(50% - 50vw); }       /* only if overflow-x is clipped on a wrapper */
body { overflow-x: clip; }                             /* or on the wrapper; see Lesson 13 for caveats */
```
Alternative robust pattern: let the page container be full width and constrain content with padding and a `max-inline-size` wrapper (no viewport units).

### Example E: Container-relative typography (preview of Lesson 31)

```css
.card-wrap { container-type: inline-size; }
.card h2   { font-size: clamp(1.125rem, 4cqi, 1.75rem); }   /* scales with the card, not the page */
```

### Example F: Frameworks

```jsx
// React: numbers on most properties are px; unitless-number properties stay unitless
<div style={{ width: 200, padding: 16, lineHeight: 1.5, opacity: .8 }} />   // width:200px; padding:16px; line-height:1.5
<div style={{ width: '20rem', height: '100dvh' }} />                       // strings for other units
```
```html
<!-- Angular: unit suffix in style bindings -->
<div [style.width.rem]="widthRem" [style.min-height.dvh]="100"></div>
```
```html
<!-- Tailwind: spacing scale is rem-based (4 = 1rem); height utilities include dynamic viewport variants -->
<main class="min-h-dvh px-4 py-6 max-w-prose">…</main>
```
Tailwind's default `max-w-prose` is `65ch`, an example of a `ch`-based measure; confirm the utility names in your Tailwind version.

---

## 6. Step-by-step behavior

### 6.1 Resolving a mix of units

```css
html   { font-size: 100%; }              /* user default → 16px (if unchanged) */
.card  { font-size: 1.125rem;            /* 18px */
         padding: 1.5em 1em;             /* 27px 18px */
         width: 50%; max-width: 40ch;    /* % → used width at layout; ch from the card's font */
         margin-block: 2rem; }           /* 32px */
```
1. **Computed stage:** `rem`, `em`, `ch` and `rem` margins become px: `font-size: 18px`, `padding-top/bottom: 27px`, `padding-left/right: 18px`, `margin-block: 32px`; `max-width: 40ch` → `40 × width("0" in the card's font)` (e.g. ~360px for a font whose zero is 9px wide); `width: 50%` stays `50%`.
2. **Layout stage:** parent's content width, say 800px → `width: 400px`; then `max-width` clamps: `min(400px, 360px)` → **used width = 360px**.
3. `getComputedStyle(card).width` → `"360px"` (used).

If the user raises the default font size to 20px, `rem`, `em` and `ch` values grow proportionally; the `50%` calculation and the clamp still happen at layout.

### 6.2 `100vh` vs `100svh` on a phone

Large viewport height 844px; small viewport height 750px (toolbars shown):

| Unit | While toolbars shown | After scrolling (toolbars hidden) |
|---|---|---|
| `100vh` (default; large on most mobiles) | 844px (taller than visible area by 94px) | 844px |
| `100svh` | 750px | 750px |
| `100lvh` | 844px | 844px |
| `100dvh` | 750px | 844px (changes during scroll) |

---

## 7. Visual demonstration

```
  Phone, toolbars visible                  Phone, toolbars retracted
  ┌──────────────────────┐                 ┌──────────────────────┐
  │  URL bar  (UI)       │                 │                      │
  ├──────────────────────┤ ─┐              │                      │
  │                      │  │ svh = 750    │   (large viewport)   │  lvh = 844
  │  visible page        │  │              │                      │  dvh = 844 now
  │                      │  │              │                      │
  ├──────────────────────┤ ─┘              │                      │
  │  bottom toolbar (UI) │                 │                      │
  └──────────────────────┘                 └──────────────────────┘
   100vh (≈lvh) = 844 → bottom 94px hidden behind the toolbar here
```

Units and what they follow when the user changes things:

```
 change →            browser zoom   default font size   viewport resize   container resize   component font-size
 px                  scales         —                   —                 —                  —
 rem                 scales         scales              —                 —                  —
 em                  scales         scales              —                 —                  scales (local)
 ch/lh               scales         scales              —                 —                  scales (local)
 vw/vh               (viewport↓)    —                   scales            —                  —
 %                   —              —                   (via parent)      (via parent)       —
 cqi                 —              —                   (via container)   scales             —
```

---

## 8. Real-world applications

- **SaaS dashboards:** app shell `min-height: 100dvh`, sidebar width `16rem` (follows text preferences), table cell padding in `em/rem`, borders `1px`.
- **Marketing pages:** hero `min-height: 80svh`, fluid type with `clamp()` (Lesson 09), section spacing in `rem` scale tokens.
- **E-commerce:** product-card grids using `minmax(14rem, 1fr)`; image aspect ratios via `aspect-ratio` rather than padding hacks; sticky buy bar using `env()` safe areas (Lesson 09).
- **Design systems:** spacing/size tokens in `rem`; component internals in `em` so a `size="lg"` prop only changes `font-size`.
- **Reading experiences:** `max-inline-size: 65ch`, spacing in `lh`.
- **Print stylesheets:** `pt`, `cm`, `mm` for physical output.
- **Embedded/third-party widgets:** avoid `62.5%` root hacks; widgets often assume `1rem = 16px`.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Font sizing | `rem` | `px` | `rem` respects user preference; `px` ignores the default-size setting but is predictable |
| Component spacing | `em` | `rem` | `em` scales with the component's text (good for buttons/badges); `rem` stays global (good for page layout) |
| Full-height | `100dvh` | `100svh`/`100lvh`/`100vh` | `dvh` tracks the UI but resizes during scroll; `svh` is stable and safe; `lvh` fills max |
| Root size | leave default | `62.5%` | Leaving it avoids mental/ecosystem mismatch; `62.5%` simplifies arithmetic at a cost |
| Text measure | `ch` | `%`/`px` | `ch` follows the font; `%` follows the container; `px` is arbitrary |
| Vertical rhythm | `lh` | `rem` | `lh` follows the actual line height; `rem` is independent of font choices |
| Fluid sizing | viewport `clamp()` | container `cqi` `clamp()` | viewport = page-wide scaling; container = component-aware scaling (support check) |
| Hairlines | `1px` | `0.0625rem`/`thin` | `px` stays crisp & fixed; relative hairlines scale with zoom/font size |

---

## 10. Common mistakes and misconceptions

1. "`px` is a device pixel." (It's a CSS reference pixel; DPR varies.)
2. "`1cm` equals one centimeter on screen."
3. Setting `html { font-size: 16px }` (or `14px`) and overriding user preferences.
4. `font-size: 2vw` with no `rem` component (breaks zoom/accessibility).
5. `width: 100vw` causing horizontal scrollbars.
6. `height: 100vh` hiding content behind mobile toolbars.
7. Believing `dvh` is "just better" (it resizes during scroll).
8. `em` compounding in nested components.
9. Using `em` for `font-size` and expecting it to be relative to the element itself.
10. Expecting `padding-top: 10%` to be relative to height (it's the containing block's **width**).
11. Expecting `height: 50%` to work when the parent height is `auto` (it computes to `auto`).
12. `transition: 0` or `calc(1px + 0)`.
13. Using `ch` for exact character counts in proportional fonts.
14. Assuming container units work without `container-type` (they fall back to small viewport units).
15. Using viewport units for full-bleed layouts without considering scrollbars.
16. Hard-coding `px` in components and then "fixing" text-size preferences with JS.

---

## 11. Debugging techniques

1. **Computed pane:** read the px result; `getComputedStyle(el).fontSize` for the `em` basis; `getComputedStyle(document.documentElement).fontSize` for the `rem` basis.
2. **Test the user font-size setting:** Chrome → Settings → Appearance → Font size (or Firefox → Settings → Fonts → Size); reload and see which parts of the UI respond.
3. **Zoom tests:** zoom to 200–400% and check reflow and clipped text; Firefox has "Zoom text only".
4. **`100vw` overflow hunt:** in the console, `document.documentElement.scrollWidth > document.documentElement.clientWidth`; then find wide elements: `[...document.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth)`.
5. **Mobile viewport units:** DevTools device mode doesn't fully emulate dynamic browser toolbars; test on real devices or remote debugging, and use the DevTools *Rendering → Emulate* options for viewport tests where available.
6. **Percentages:** if `%` height doesn't work, walk up the ancestors in Elements and check for an `auto` height (Lesson 41).
7. **Unit fallback:** declare older then newer (`100vh; 100dvh`) and check the Styles pane for the struck-through one.
8. **Container units:** if `cqi` behaves like `svi`, there is no `container-type` ancestor.

---

## 12. Best practices

- **Type:** `rem` (+ `clamp()` with a `rem` term) for `font-size`; **unitless** `line-height`.
- **Components:** `em` for padding/icon sizes that should scale with the component's own text; `rem` for page-level spacing.
- **Borders/shadows/hairlines:** `px`.
- **Measure:** `ch`; **rhythm:** `lh` (where supported).
- **Full-height:** `min-height` (not `height`) with `svh`/`dvh` and a `vh` fallback.
- Avoid `100vw`; use `100%` and containers.
- Never override the root font size in `px`; avoid `62.5%` unless the whole codebase embraces it.
- Keep a **spacing/size token scale** in `rem` (e.g. 0.25, 0.5, 1, 1.5, 2…).
- Always test with **zoom, larger default font, and a real phone**.

---

## 13. Exercises

**E1: Compute.** `html { font-size: 20px }`. A parent has `font-size: 30px`. Its child `.c` has `font-size: .8em; padding: 1.5em; margin: 2rem; line-height: 1.5`. Give the computed `font-size`, `padding`, `margin`, and the child's used line-height in px. Then give the `font-size` of `.c`'s own child `<small style="font-size: .5em">`.

**E2: Absolute units.** In px: `1in`, `12pt`, `1pc`, `1cm` (≈), `10mm` (≈), `4Q` (≈).

**E3: Viewport.** A phone with 390 px CSS width, large viewport height 844 px, small 750 px. What are `100vh`, `100svh`, `100lvh`, `50vw`, and `100dvh` (toolbars shown / hidden)? On a desktop with a 1280px window and a 15px classic scrollbar, what is `100vw` and what is the available width of a block-level `body` with no margin?

**E4: Bug.** `.banner { width: 100vw }` produces a horizontal scrollbar on desktop only. Why, and give three fixes.

**E5: Accessibility.** The user sets their browser default font size to 20px. For each, state the resulting px and whether it responds to that setting: `font-size: 16px` · `1rem` · `100%` on `html` then `1em` on body · `1.2vw` at 1000px viewport · `clamp(1rem, .5rem + 1vw, 2rem)` at 1000px viewport · `html{font-size:62.5%}` then `body{font-size:1.6rem}`.

**E6: Percentages.** For a `.child` in a `.parent` (`width: 400px; height: auto; padding: 20px; box-sizing: border-box`, so the content width is 360px), name the reference and value for: `padding-top: 10%` · `width: 50%` · `height: 50%` · `font-size: 120%` (parent 20px) · `line-height: 120%` (own 18px) · `border-radius: 50%` · `transform: translateX(100%)` on a 120px-wide element.

**E7: Choose units.** Pick a unit (and justify) for: body text size, reading column width, button padding, icon next to text, card border, page gutter, breakpoint in `@media`, hero height on mobile, a component title that should scale with its card, spacing between paragraphs tied to line height.

**E8: Nesting.** `ul { font-size: .9em }` applies to nested lists. From a parent font-size of 16px, compute levels 1–3. Fix it two ways.

**E9: Interleaving (L04/L05).** (a) At which stage do `3rem` and `10vw` become px, and what does `getComputedStyle` return for `width: 50vw` vs `width: 50%`? (b) For `.btn[data-size="lg"] { font-size: 1.25rem }` and `.btn { padding: .5em 1em }`, how does the padding respond? (c) Select with CSS only the `<svg>` directly inside a `.btn` and size it `1.25em`.

**E10: Lab.** Build `hero.html` with: a hero `min-height` that never hides its CTA behind mobile toolbars; a headline that scales fluidly but still follows browser zoom and default font size; a 65-character paragraph measure. Provide fallbacks for browsers without `dvh`/`svh`. Explain what happens in an older browser.

<details markdown="1">
<summary><strong>Self-check answers (attempt first)</strong></summary>

- **E1:** `.c` `font-size: .8em` × 30px = **24px**; `padding: 1.5em` = **36px** (own font-size); `margin: 2rem` = **40px** (root 20px); `line-height: 1.5` → **36px** used. `<small>`: `.5em` × 24 = **12px**.
- **E2:** `1in` = 96px; `12pt` = 16px; `1pc` = 16px; `1cm` ≈ 37.8px; `10mm` ≈ 37.8px; `4Q` ≈ 3.78px (`1Q = 0.25mm`).
- **E3:** `100vh` → 844 (large on most mobile browsers); `100svh` → 750; `100lvh` → 844; `50vw` → 195px; `100dvh` → 750 (toolbars shown) / 844 (hidden). Desktop: `100vw` = 1280px (includes the scrollbar); the block-level body's available width = 1265px.
- **E4:** `100vw` includes the scrollbar → wider than the layout viewport's content area by 15px → overflow. Fixes: `inline-size: 100%`; remove the width (block elements fill by default); `overflow-x: clip` on an ancestor as a mask (symptom-only, mind clipped content); full-bleed via grid/padding instead of viewport math.
- **E5:** `16px` → stays 16px (**no**). `1rem` → 20px (**yes**). `html{font-size:100%}` + `body{1em}` → 20px (**yes**). `1.2vw` at 1000px = 12px (**no**: tied to the viewport). `clamp(1rem, .5rem + 1vw, 2rem)` → 20px min; middle `0.5rem(10px)+10px = 20px` → 20px; partially responds (the rem terms scale, the vw term doesn't; the min/max do). `62.5%` → root 12.5px; `1.6rem` = 20px (**yes**, it responds because it's a percentage of the user's setting; but every other `rem` is now relative to 12.5px).
- **E6:** `padding-top: 10%` → containing block **width** (content width = 400 − 40 = 360 → 36px, assuming content-box). `width: 50%` → of the parent's content width (360 → 180px). `height: 50%` → parent's height is `auto` → computes as `auto` (percentage ignored). `font-size: 120%` → 24px. `line-height: 120%` → 21.6px (own font-size). `border-radius: 50%` → half of the element's box (horizontal radius = 50% width, vertical = 50% height). `translateX(100%)` → 120px (the element's own width).
- **E7 (sample):** body `1rem`; column `max-inline-size: 65ch`; button padding `.5em 1em`; icon `1.25em` (or `1lh`); border `1px`; gutter `clamp(1rem, 4vw, 3rem)` or `rem` token; breakpoint `em`/`rem` (e.g. `48em`); hero `min-height: 80svh`; component title `clamp(…, cqi, …)` with `container-type: inline-size`; paragraph spacing `1lh`/`.75em`.
- **E8:** 16 → 14.4px → 12.96px → 11.664px (compounding). Fix: `ul { font-size: .9rem }` (no compounding) or `ul ul { font-size: 1em }` (reset nested lists) or set once on the top-level container.
- **E9:** (a) computed stage; `getComputedStyle` → `"195px"` for `50vw` on a 390px viewport (a px at computed time); `width: 50%` → used px after layout (`"…px"` once rendered). (b) padding is `em`, so it scales with the button's own font-size: lg → `.625rem 1.25rem` equivalent. (c) `.btn > svg { inline-size: 1.25em; block-size: 1.25em }`.
- **E10 (sample):**
  ```css
  .hero { min-block-size: 100vh; min-block-size: 80svh; display: grid; align-content: center; padding-inline: 1rem; }
  .hero h1 { font-size: clamp(2rem, 1.2rem + 3vw, 4rem); }
  .hero p  { max-inline-size: 65ch; }
  ```
  In a browser without `svh`, the second `min-block-size` is dropped at parse time (Lesson 01), leaving `100vh`; the CTA may sit under toolbars on that old mobile browser; acceptable degradation. The headline keeps a `rem` term and min/max in `rem`, so zoom and font preferences still influence it.
</details>

---

## 14. Active recall (without looking)

1. What is a CSS pixel? Is `1cm` physically one centimeter on a screen?
2. What is `em` relative to? What about for `font-size`? What is `rem` relative to?
3. What are `ch`, `lh`, `ex`, `cap` relative to?
4. Explain `svh`, `lvh`, `dvh`, and what `vh` means on mobile.
5. Why does `100vw` produce horizontal scroll?
6. Why is `font-size: 2vw` an accessibility problem?
7. What do `%` refer to for `padding-top`, `height`, `line-height`, `font-size`, `transform: translate`?
8. Which unit-related things fall back when there is no container for `cqi`?
9. Which values may omit the unit `0`? Which may not?
10. Why can `em` compound but `rem` can't?
11. *(L04)* At which stage does `50%` become px? Does a child inherit `1.2em` or the computed px?
12. *(L07)* How do you feature-detect new selectors, and what's the equivalent for units? (Hint: `CSS.supports`)

*(Re-asked in Lesson 09 and Review R02.)*

---

## 15. Interview preparation

**Q1. `px`, `em`, `rem`: when do you use each?**
*Model answer:* `rem` for typography and global spacing because it follows the root/user setting; `em` for component-internal sizes that should scale with the component's own font-size (button padding, icon size); `px` for hairlines, borders and shadows that shouldn't scale. Avoid overriding the root font-size in `px`.

**Q2. Why does `100vh` break on mobile and what do you use instead?**
*Model answer:* Mobile browsers' retractable UI means the visible viewport changes; `vh` usually maps to the large viewport so content can sit behind toolbars. Use `svh` for guaranteed visibility, `lvh` to fill the maximum, `dvh` to track the current size (accepting resize during scroll), with a `vh` fallback.

**Q3. What does `100vw` include and why is it a bug source?**
*Model answer:* It includes the vertical scrollbar width when the scrollbar takes layout space, so a `100vw` element is wider than the available width → horizontal overflow. Use `100%`.

**Q4. What's the difference between browser zoom and the default font-size setting?**
*Model answer:* Zoom scales CSS px relative to device pixels, so all units scale (viewport units effectively shrink the CSS viewport). The default font-size setting only changes the root's initial font-size, so only relative units based on it (rem/em/ch…) follow it; `px` font sizes ignore it.

**Q5. What does a percentage `padding-top` refer to?**
*Model answer:* The width of the containing block (inline size), not its height: the basis for padding-ratio hacks.

**Q6. (Senior) Your design system uses `html { font-size: 62.5% }`. A new third-party component uses `rem` with a 16px assumption. How do you evaluate and fix?**
*Model answer:* The component's `rem` values now resolve to 62.5% of expectations (everything 37.5% smaller). Options: remove the root hack and use tokens/`calc()`; wrap the third-party component and re-scale (`font-size: 160%`) which doesn't fix `rem`; override the component's CSS variables if exposed; or theme it. Long-term: standard rem scale at the default 16px, document tokens, and avoid root rewrites.

**Q7. How do container query units differ from viewport units?**
*Model answer:* They're 1% of a query container's dimensions (`cqi`, `cqw`, …), so components scale with their own space; they require `container-type` on an ancestor and fall back to small viewport units if none exists.

---

## 16. Key takeaways

- Units define **what a size follows**; pick based on what should change the size.
- Everything but `%`/`fr` resolves to px at the **computed** stage; `%` resolves at layout; children inherit computed px.
- `px` = CSS reference pixel (not device pixel); `rem` = root; `em` = own font-size (parent for `font-size`); `ch`/`lh` follow text metrics.
- Use `svh`/`lvh`/`dvh` instead of bare `vh` on mobile; avoid `100vw`; combine viewport units with `rem` in `clamp()`.
- Percentages are **property-specific relationships**; `padding-top: %` is relative to **width**.
- Respect the user's font settings: no `px` on the root; test with zoom and larger defaults.
- Container units (`cqi`…) make components scale to their container (needs `container-type`).

---

## 17. References

- CSS Values and Units Module Level 4 (lengths, viewport and font-relative units): <https://www.w3.org/TR/css-values-4/>
- CSS Conditional Rules / Containment Level 3 (container query units): <https://www.w3.org/TR/css-contain-3/>
- MDN: `<length>`: <https://developer.mozilla.org/en-US/docs/Web/CSS/length>
- MDN: CSS values and units: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Values_and_Units>
- web.dev: Learn CSS: Sizing units: <https://web.dev/learn/css/sizing>
- web.dev: The large, small, and dynamic viewport units: <https://web.dev/blog/viewport-units>
- Can I use: viewport units (small/large/dynamic): <https://caniuse.com/viewport-unit-variants>
- Can I use: container query units: <https://caniuse.com/css-container-query-units>
- WCAG 2.2 SC 1.4.4 Resize Text: <https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html>

**Source classification:** 4.1–4.5, 4.7 *Standard* (CSS Values 4, CSS Contain 3); the `s/l/d` units and `cq*` units: *standard, newer: support verified at time of writing, re-check for your audience*; the mobile `vh` ≈ large-viewport behavior is *browser implementation choice permitted by the spec*; the `62.5%` discussion and sections 9, 12 *Recommendations/conventions*; React/Angular/Tailwind notes *Framework-specific*.

---

*Say `next` for Lesson 09: Intrinsic Keywords and Math Functions.*
{% endraw %}
