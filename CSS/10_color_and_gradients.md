---
layout: default
title: "Lesson 10 — Color, Color Spaces, and Gradients"
---
{% raw %}

# Lesson 10 — Color, Color Spaces, and Gradients

> Module 3 — Values, units, and CSS functions · Lesson 3 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [09 — Intrinsic Sizing Keywords and CSS Math Functions](09_sizing_keywords_and_math.md) · Next: Lesson 11 — The Box Model and Sizing *(say `next`)*

**Prerequisites:** [Lesson 04](04_value_processing.md) (computed values, IACVT), [Lesson 09](09_sizing_keywords_and_math.md) (math-function thinking, `clamp()`), and the cascade lessons (inheritance of `color`, specificity of `:where()`).

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L09)* Which of `min()` / `max()` is an upper bound? Write `clamp()` in terms of them.
2. *(L09)* Why is `clamp(0, 2vw, 1rem)` invalid, and how do you fix it?
3. *(L09)* In a 300px container, what width does `width: fit-content` give a child with min-content 90px and max-content 800px?
4. *(L02)* `color` inherits and `background-color` doesn't. What does a child's `background-color` compute to when nothing sets it?
5. *(L04)* If `--c: 12px` and a rule says `color: var(--c)`, what does `color` become and by which mechanism?
6. *(L08)* Which unit is the right one for a readable line length, and relative to what?

(Answers: `min()` · `max(MIN, min(VAL, MAX))` · `0` is a number, not a length: use `0px` · `min(800, max(90, 300))` = 300px · `transparent` (the initial value), so the parent's background shows through · invalid at computed-value time → `color` behaves as `unset` → inherits from the parent (because `color` is inherited) · `ch`, the advance of "0" in the element's font.)

---

## 1. Learning objectives

After this lesson you can:

1. Name every place a `<color>` is accepted, and read all the major notations: named, hex (3/4/6/8 digits), `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`, `currentColor`, system colors.
2. Explain what a **color space** and a **gamut** are, why HSL "lightness" is not perceptual lightness, and why OKLCH is the practical choice for building palettes.
3. Convert by hand between hex, `rgb()` and `hsl()` for simple cases, and read an `oklch(L C H)` triple.
4. Write progressive-enhancement color declarations (fallback then wide-gamut) and use `@media (color-gamut: p3)` and `@supports` correctly.
5. Use `color-mix()`, **relative color syntax**, `light-dark()` and `color-scheme` to derive states and themes from a few tokens.
6. Distinguish **alpha in a color** from the **`opacity` property**, and say what each does to descendants.
7. Compute the WCAG 2.x contrast ratio and know the thresholds for text, large text and non-text UI.
8. Write `linear-gradient()`, `radial-gradient()` and `conic-gradient()` (and `repeating-*`) with correct stop syntax, hints, hard stops and the stop-fix-up rules, and control the **interpolation color space and hue direction**.
9. Explain why gradients are `<image>` values, not `<color>` values, and what that implies (where they are valid, no intrinsic size, no direct transition).
10. Apply this in React, Angular and Tailwind.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Named colors, hex, `rgb()`, `hsl()`, `hwb()`, `currentColor`, `transparent` | **Standard** (CSS Color 3/4), long-available |
| `lab()`, `lch()`, `oklab()`, `oklch()`, `color()` | **Standard** (CSS Color 4); `oklch()` is Baseline widely available (May 2023 per MDN) |
| `color-gamut` media feature | **Standard**; Baseline widely available since Feb 2023 (MDN) |
| `color-mix()` | **Standard** (CSS Color 5, still a Working Draft); Baseline 2023 (web.dev) |
| Relative color syntax (`from`) | **Standard** (CSS Color 5 WD); listed in web-platform-dx release notes (May 2024); re-check status |
| `light-dark()` | **Standard** (CSS Color 5 WD); Baseline widely available since 2026-11-13 |
| Gradient color-space interpolation (`in oklch …`) | **Standard**; Baseline widely available since 2026-12-11 |
| `contrast-color()` | **CSS Color 5 Working Draft**; Baseline newly available since 2026-04-10 (Chrome 147, Firefox 146, Safari 26) |
| How out-of-gamut colors are mapped | Spec gives an algorithm; **implementation details vary** |
| WCAG 2.x contrast thresholds | **Standard** (W3C Recommendation); APCA is a **proposal** for a future WCAG, not a standard |
| Palette tooling advice, "use OKLCH for scales" | **Convention/recommendation** |
| Tailwind classes, Angular/React usage | **Framework-specific** |

---

## 2. Context and motivation

Color looks like the simplest CSS topic and hides the most subtle bugs:

- A "lighter blue" made by adding 10% to HSL lightness is *not* equally lighter as a "lighter yellow": the numbers lie.
- A gradient from `blue` to `yellow` can pass through a muddy gray.
- `transparent` once produced gray fringes in gradients; modern gradients interpolate differently.
- A brand color from a P3 design file clipped to sRGB looks dull in the browser.
- A palette that passes contrast in light mode fails in dark mode.
- `opacity: .5` fades the *text inside the button* too, and creates a stacking context (Lesson 21).

The shift in modern CSS is from **device-oriented** color (`rgb`: "how much of each LED") toward **perceptual and wide-gamut** color (`oklch`, `display-p3`: "how it looks to a human") plus **computation** (`color-mix()`, relative colors) so that a design system stores *three or four tokens* and *derives* the rest.

| If you need… | Use… |
|---|---|
| a fixed brand color that must match a design file in sRGB | hex or `rgb()` |
| a scale of tints/shades with even perceived steps | `oklch()` |
| a wide-gamut accent on P3 screens | `oklch()` or `color(display-p3 …)` with an sRGB fallback |
| hover/active/disabled variants derived from a token | `color-mix()` or relative color syntax |
| light and dark values for one property | `light-dark()` with `color-scheme` |
| text that follows the element's text color (icons, borders) | `currentColor` |
| a smooth gradient without gray mud | `in oklab` / `in oklch` interpolation |

---

## 3. Conceptual explanation (mental model)

### A color = (space, coordinates, alpha)

`rgb(51 102 153)` and `hsl(210 50% 40%)` are **the same color** written in two coordinate systems. A **color space** defines what the coordinates *mean*; a **gamut** is the set of colors a space (or a screen) can represent.

```
   all colors a human can see  (CIE XYZ / Lab / LCH / OKLab / OKLCH can describe ALL of them)
   ┌──────────────────────────────────────────────────┐
   │      Rec. 2020 (HDR/UHD gamut)                   │
   │    ┌──────────────────────────────┐              │
   │    │   Display P3  (~+50% vs sRGB) │             │
   │    │   ┌──────────────────┐        │             │
   │    │   │  sRGB (the web's  │       │             │
   │    │   │  historical gamut)│       │             │
   │    │   └──────────────────┘        │             │
   │    └──────────────────────────────┘              │
   └──────────────────────────────────────────────────┘
```

Two independent questions always exist:

1. **How do I *specify* the color?** (which notation / space)
2. **How do I *interpolate or mix* colors?** (which space do blends happen in)

Old CSS tied both to sRGB. Modern CSS lets you choose each separately.

### Device spaces vs perceptual spaces

- **Device-oriented** (`rgb`, `hsl`, `hwb`): coordinates are about *mixing light or a convenient re-parameterization of sRGB*. Equal steps in a coordinate don't give equal *perceived* steps. The spec itself notes that colors of very different perceived lightness, like yellow and blue, can have the same HSL lightness.
- **Perceptual** (`lab`/`lch`, `oklab`/`oklch`): `L` tracks *perceived lightness*, so changing only `L` changes brightness without shifting hue. OKLab/OKLCH is a refinement that behaves better for hue (notably blues) than CIELAB/LCH.

### Rectangular vs polar (cylindrical)

```
 rectangular: (L, a, b)   — two opponent axes (green↔red, blue↔yellow)
 polar:       (L, C, H)   — C = chroma (colorfulness), H = hue angle

   H=90°  yellow-ish
      │
 H=180° ─┼─ H=0° (magenta/red-ish side)     C = distance from the center (gray axis)
      │
   H=270° blue-ish                             L = height (vertical axis)
```

(Exact hue angles differ per space. MDN notes that angles for the same hue differ in `hsl()`, `lch()` and `oklch()`.)

### Gradients are *images made from color stops*

A gradient is not a color. It's an `<image>` generated by the browser, with no intrinsic size, painted wherever an `<image>` is allowed (`background-image`, `border-image`, `mask-image`, `list-style-image`, `content`). The browser (1) fixes up the stops, (2) interpolates between neighbors in a chosen color space, and (3) paints per pixel.

---

## 4. Technical explanation

### 4.1 Where `<color>` appears

`color`, `background-color`, `border-*-color`, `outline-color`, `text-decoration-color`, `caret-color`, `accent-color`, `column-rule-color`, `scrollbar-color`, SVG `fill`/`stroke` and `stop-color`, and *inside* `box-shadow`, `text-shadow`, `drop-shadow()` and gradient stops. Properties with a `color` component take `currentColor` by default (for example `border-color`, `outline-color`, `text-decoration-color` and shadow colors), which means "the element's computed `color`".

**Inheritance:** `color` is inherited (Lesson 02); `background-color`, `border-color` etc. are not.

### 4.2 The familiar notations

| Notation | Example | Notes |
|---|---|---|
| Named | `rebeccapurple`, `tomato`, `transparent`, `currentColor` | 148 named keywords in CSS Color 4 (plus `transparent`, `currentColor`); names are case-insensitive |
| Hex | `#36c`, `#3366cc`, `#3366cc80`, `#36c8` | 3 or 6 digits = opaque; 4 or 8 digits include alpha. `#abc` = `#aabbcc` (each digit is doubled) |
| `rgb()` | `rgb(51 102 153)`, `rgb(51 102 153 / 50%)`, legacy `rgb(51, 102, 153)`, `rgba(…)` | Modern syntax uses spaces and `/ alpha`; `rgba()`/`hsla()` are legacy aliases; commas can't be mixed with `/` |
| `hsl()` | `hsl(210 50% 40%)` | hue angle (unitless = degrees), saturation, lightness |
| `hwb()` | `hwb(210 20% 40%)` | hue, whiteness, blackness: closer to how people mix paint |
| System colors | `Canvas`, `CanvasText`, `LinkText`, `ButtonFace`, `Highlight` | Follow the OS/user theme and **forced-colors** mode |

**Alpha** is a number `0–1` or percentage; hex alpha is two hex digits (`80` = 128/255 ≈ 50.2%).

**Hand conversion example.** `hsl(210 50% 40%)`: chroma `C = (1 − |2L − 1|) × S = (1 − |0.8 − 1|) × 0.5 = 0.4`; hue sector 3.5 (180–240°) gives `(R,G,B) = (0, X, C)` with `X = C × (1 − |3.5 mod 2 − 1|) = 0.2`; add `m = L − C/2 = 0.2` → `(0.2, 0.4, 0.6)` → `rgb(51 102 153)` = **`#336699`**.

### 4.3 Lab, LCH, OKLab, OKLCH

| Function | Coordinates | Percent references (per CSS Color 4) | Notes |
|---|---|---|---|
| `lab(L a b)` | CIELAB, D50 white | `L` 0–100; `a`,`b`: 100% = 125 | covers the full visible spectrum |
| `lch(L C H)` | polar form of Lab | `C`: 100% = 150 | hue unstable in blues |
| `oklab(L a b)` | Oklab | `L` 0–1 (or %); `a`,`b`: 100% = 0.4 | better perceptual uniformity |
| `oklch(L C H)` | polar form of Oklab | `L` 0–1 (or %); **`C`: 100% = 0.4** (MDN); `H` angle | **the practical default for palettes** |

Each channel can be `none` (a "missing component" used mainly in interpolation, e.g. gray has no meaningful hue).

```css
color: oklch(60% 0.15 250);        /* a medium blue */
color: oklch(0.6 0.15 250 / 0.5);  /* with alpha */
```

Why OKLCH for palettes: hold `C` and `H` constant and step `L` → tints/shades that *look* evenly spaced and don't drift in hue. In HSL, the same steps change perceived hue/brightness unevenly.

### 4.4 The `color()` function and predefined spaces

```css
color: color(srgb 1 0 0);
color: color(display-p3 1 0 0);      /* a red outside sRGB */
color: color(rec2020 0.9 0.2 0.2);
```

Predefined spaces include `srgb`, `srgb-linear`, `display-p3`, `a98-rgb`, `prophoto-rgb`, `rec2020`, `xyz`, `xyz-d50`, `xyz-d65` (all rectangular; channels are numbers 0–1 for the RGB-like ones).

### 4.5 Gamut: out-of-range colors and how to detect screens

- A color can be *valid CSS* yet **outside the screen's gamut** (e.g. a P3 red on an sRGB monitor). The browser must **gamut-map or clip** it. Chrome's guidance: if the display isn't wide-gamut, the browser gamut-maps or clamps to sRGB; you may not love the result. CSS Color 4 specifies a recommended gamut-mapping algorithm; *how a given engine converts or clips can vary*, so check in your target browsers. Chrome DevTools shows a warning when converting a color clips it.
- **Detect hardware:** `@media (color-gamut: srgb | p3 | rec2020)` means "approximately this gamut or more" (Baseline widely available since Feb 2023). `@media (dynamic-range: high)` hints at HDR-capable displays.
- **Detect parsing:** `@supports (color: oklch(0 0 0))`, `CSS.supports('background: oklch(0 0 0)')`.

**Progressive enhancement by duplication** (Lesson 01 error recovery):

```css
.brand {
  color: #0a5bd6;                         /* every engine */
  color: oklch(52% 0.2 262);              /* engines that parse oklch() */
}
@media (color-gamut: p3) {
  .brand { color: color(display-p3 0.05 0.35 0.9); }   /* only P3 screens */
}
```

The second declaration is dropped *at parse time* by engines that don't know `oklch()`. A `var()` is different: unresolvable `var()` is invalid only at computed-value time (no fallback line), so for custom properties use `@supports`.

### 4.6 Alpha, `transparent`, and `opacity`

| | Alpha in the color | `opacity` property |
|---|---|---|
| Affects | only that paint (that text, that background) | the **whole element and all descendants** as a group |
| Stacking context | no | yes when `< 1` (Lesson 21) |
| Typical use | translucent backgrounds, borders, shadows | fading an entire component |
| Cascade/inherit | alpha belongs to the color value | `opacity` is **not inherited**, but the visual effect composes |

`transparent` is `rgb(0 0 0 / 0)`. In legacy non-premultiplied interpolation it caused a gray-ish look when fading to "transparent"; the spec now interpolates with **premultiplied alpha**, so `red → transparent` fades red away without a gray midpoint.

### 4.7 `color-mix()`

```css
color-mix(in <color-space>, <color> [<percentage>], <color> [<percentage>])
```

- **Always write `in <space>`.** The current Working Draft makes it optional with an Oklab default, but older engines/draft versions require it.
- Percentages are normalized: if both are given and sum to 100%, they're used as is; if only one is given the other is `100% − p`; if both are given and sum **less than 100%**, they are scaled up to 100% **and the result's alpha is multiplied by the sum**. Example from the spec: `color-mix(in lch, purple 30%, plum 30%)` gives the 50/50 mix with alpha 0.6.
- **Choice of space changes the result.** The spec compares mixing white and blue: LCH, OKLCH and sRGB give visibly different "light blue" results (LCH can drift to purple for blues).

```css
--hover: color-mix(in oklab, var(--brand) 85%, black);
--tint:  color-mix(in srgb, var(--brand) 12%, white);
```

Hand check: `color-mix(in srgb, white 20%, black)` = `0.2×255 = 51` per channel = `#333333`. `color-mix(in srgb, red 50%, blue)` = `rgb(127.5 0 127.5)` → `≈ #800080` (engines round 127.5).

### 4.8 Relative color syntax (RCS)

Modify channels of an **origin color**:

```css
--brand: oklch(55% 0.2 262);
--brand-hover:  oklch(from var(--brand) calc(l - 0.08) c h);
--brand-subtle: oklch(from var(--brand) l calc(c * 0.4) h / 0.15);
--brand-text:   oklch(from var(--brand) 0.35 c h);
```

- The origin is **converted into the function's own space** (so `oklch(from #123456 …)` converts the hex to OKLCH first), then channel **keywords** (`l c h alpha`, or `r g b`, etc.) become numbers you can use in `calc()`.
- Channel keywords are numbers in that space's *reference ranges* (in `oklch()`: `l` 0–1, `c` ~0–0.4, `h` degrees).
- Out-of-range results are allowed and then gamut-handled; `calc(l - 0.08)` can go below 0 and gets clamped.
- A `var()` origin must resolve to a *valid color* or the declaration is invalid at computed-value time (Lesson 04).
- Use it to derive states from **one** source token instead of storing every shade.

### 4.9 Dark mode and system integration

- `color-scheme: light dark;` (on `:root`) tells the browser the page supports both; the UA then adjusts **UA defaults**: system colors, form controls, scrollbars, `Canvas`, and so on. It does **not** restyle your own colors.
- `light-dark(<color>, <color>)` returns the first color in light mode and the second in dark mode, based on the *used* `color-scheme` of the element: `color: light-dark(#111, #eee)`. **Baseline widely available since November 2026.** It only works if `color-scheme` makes light/dark meaningful; without it, it follows the default (`normal` → light).
- `@media (prefers-color-scheme: dark)` reads the user's OS/browser preference. Use it to *switch tokens*, or let `light-dark()` do it per property.
- **Forced colors** (`@media (forced-colors: active)`, e.g. Windows High Contrast): the UA overrides most author colors with system colors. Don't encode meaning only in color; use borders/outlines that survive (`outline` is kept; `box-shadow` is not).

### 4.10 Contrast and accessibility

WCAG 2.x contrast ratio between two colors with relative luminances `L1 ≥ L2`:

```
ratio = (L1 + 0.05) / (L2 + 0.05)
L = 0.2126 R + 0.7152 G + 0.0722 B   where each channel c in [0,1] is linearized:
    c ≤ 0.04045 ? c/12.92 : ((c + 0.055)/1.055)^2.4
```

| Requirement (WCAG 2.x) | Minimum ratio |
|---|---|
| Normal text, AA (1.4.3) | **4.5 : 1** |
| Large text (≥ 24px, or ≥ 18.66px bold), AA | **3 : 1** |
| Normal text, AAA (1.4.6) | 7 : 1 |
| UI components and graphical objects (1.4.11) | 3 : 1 against adjacent colors |
| Don't use color alone to convey information (1.4.1) | add text, icon, pattern, underline |

Computed examples (checked by script): black on white = **21:1**; `#767676` on white = **4.54:1** (the lightest neutral gray that passes AA for normal text); `#777777` = 4.48:1 (fails); `#595959` = 7.0:1; pure red `#ff0000` on white = **4.0:1** (fails normal text, passes large text).

**Opacity and alpha change contrast**: ratio is computed on the *composited* result, so a `rgb(0 0 0 / 50%)` text over a busy image can't be reasoned about statically. **APCA** (a perceptual contrast model) is a **proposal** under discussion for WCAG 3, not the legal/standard measure today. `contrast-color()` (pick black/white for contrast automatically) is still a Working Draft feature, but Baseline newly available since April 2026: give older browsers a fallback colour.

### 4.11 Gradients

```css
background-image: linear-gradient(<direction>?, <color-stop-list>);
```

**Linear.** Direction: an angle (`0deg` = to top, `90deg` = to right, `180deg` = to bottom, the default) or `to <side-or-corner>` (`to right` = `90deg`). A corner keyword such as `to top right` chooses the angle so the 50% line passes through the other two corners.

**Radial.** `radial-gradient(<shape> <size> at <position>, stops)`: shape `circle`/`ellipse` (ellipse default), size `closest-side | farthest-side | closest-corner | farthest-corner` (default), position `at 30% 40%`.

**Conic.** `conic-gradient(from <angle> at <position>, stops)`: stops are **angles** (or %) around the center; starts at the top and goes clockwise.

**Repeating** versions (`repeating-linear-gradient` etc.) tile the pattern from the *last stop distance*.

**Color stops**

- A stop is `<color> <position>?` (a length/percentage for linear and radial, an angle/% for conic). A stop may have **two positions**: `red 0 30%` ≡ `red 0, red 30%`.
- **Fix-up rules (unconditional):**
  1. If the first stop has no position, it's `0%`; if the last has none, `100%`.
  2. If a stop's position is **less than any earlier stop's**, it's **set to the largest earlier position** → a hard edge.
  3. Stops with no position are **evenly spaced** between the nearest positioned neighbors.
- **Hard stops:** two adjacent stops with the same position, e.g. `red 50%, blue 50%`, or `red 0 50%, blue 50% 100%`.
- **Color hints (midpoints):** a bare percentage between two colors moves the 50%-blend point: `linear-gradient(black, 25%, white)`.

**Interpolation color space (new)**

```css
linear-gradient(in oklch longer hue to right, blue, red)
linear-gradient(in oklab, #0af, #fa0)
```

- Syntax: `in <rectangular-space>` or `in <polar-space> [shorter | longer | increasing | decreasing] hue`. Polar spaces: `hsl`, `hwb`, `lch`, `oklch`. Hue method defaults to `shorter`.
- Interpolation uses **premultiplied alpha**.
- MDN notes the generic default interpolation color space is **Oklab**. For gradients without an `in` clause, long-standing behavior has been sRGB-based and I did **not** verify what current engines do: **always write `in <space>` explicitly** when it matters.
- **Gradient color-space interpolation is Baseline widely available since 2026-12-11** (newly since 2024-06-11). Write a plain gradient first as a fallback; an engine that doesn't parse `in …` drops the declaration.
- **Hue direction example.** Red (`oklch` hue ≈ 29°) → blue (≈ 264°): the *shorter* arc (≈ 125°) goes through magenta/purple; `longer hue` goes through orange → yellow → green → cyan → blue (the "rainbow" arc).

**Gradients are images.** They appear where `<image>` is allowed; they have **no intrinsic size** (fill the background positioning area, or follow `background-size`); they are **not interpolable** by `transition` directly (animate a registered custom property with `@property`, or stack layers and animate `opacity`: Lessons 36/38); and large smooth gradients can show **banding** (dither with a subtle noise layer or use wider-gamut/`in oklab` if appropriate).

### 4.12 Support summary (checked at time of writing; re-check for your audience)

| Feature | Status found |
|---|---|
| `oklch()` / `oklab()` / `lab()` / `lch()` / `color()` | Baseline widely available (`oklch()` since May 2023 per MDN; the family arrived together in 2022–2023) |
| `color-gamut` media query | Baseline widely available since Feb 2023 |
| `color-mix()` | Baseline 2023 (newly available April 2023; widely available Oct 2025 per web.dev) |
| Relative color syntax | Listed in the web-platform-dx May 2024 notes; confirm current status |
| `light-dark()` | Baseline widely available since 2026-11-13 (newly since May 2024) |
| Gradient `in <space>` interpolation | Baseline widely available since 2026-12-11 (newly since 2024-06-11) |
| `contrast-color()` | Baseline newly available since 2026-04-10; keep a fallback colour |

---

## 5. Syntax and examples

### Example A: One token, a full scale (OKLCH + RCS)

```css
:root {
  --brand-h: 262;
  --brand:     oklch(55% 0.20 var(--brand-h));
  --brand-50:  oklch(97% 0.02 var(--brand-h));
  --brand-100: oklch(93% 0.05 var(--brand-h));
  --brand-500: var(--brand);
  --brand-700: oklch(40% 0.17 var(--brand-h));
  --brand-900: oklch(25% 0.09 var(--brand-h));
}
.btn {
  background: var(--brand);
  color: white;
}
.btn:hover  { background: oklch(from var(--brand) calc(l - 0.06) c h); }
.btn:active { background: oklch(from var(--brand) calc(l - 0.12) c h); }
.btn:disabled { background: oklch(from var(--brand) l calc(c * 0.2) h / 0.5); }
```

### Example B: Fallbacks and wide gamut

```css
.cta { background: #1d5fd6; }
@supports (color: oklch(0 0 0)) {
  .cta { background: oklch(52% 0.21 262); }
}
@media (color-gamut: p3) {
  @supports (color: color(display-p3 0 0 0)) {
    .cta { background: color(display-p3 0.1 0.38 0.92); }
  }
}
```

### Example C: Light/dark theme with two systems

```css
:root { color-scheme: light dark; }
body {
  background: light-dark(#fff, #111);
  color:      light-dark(#1a1a1a, #eee);
}
a { color: light-dark(oklch(45% 0.18 262), oklch(75% 0.12 262)); }
```

```css
/* Alternative: tokens switched by media query (works where light-dark() isn't available) */
:root { --bg: #fff; --fg: #1a1a1a; }
@media (prefers-color-scheme: dark) { :root { --bg: #111; --fg: #eee; } }
```

### Example D: Gradients: hero, hard stops, stripes, pie, spotlight

```css
/* 1. Smooth, no gray mud */
.hero { background: linear-gradient(to right, #1d5fd6, #f59e0b);                 /* fallback */
        background: linear-gradient(in oklab to right, #1d5fd6, #f59e0b); }

/* 2. Hard stops: a flag */
.flag { background: linear-gradient(#e63946 0 33.33%, #fff 0 66.66%, #1d3557 0); }

/* 3. Stripes */
.stripes { background: repeating-linear-gradient(45deg, #fff 0 10px, #eee 10px 20px); }

/* 4. Pie chart (later stops at 0 get clamped to the previous max → hard edges) */
.pie { width: 10rem; aspect-ratio: 1; border-radius: 50%;
       background: conic-gradient(#e63946 0 40%, #457b9d 0 70%, #a8dadc 0); }

/* 5. Spotlight */
.spot { background: radial-gradient(circle at 30% 20%, rgb(255 255 255 / .35), transparent 60%),
                    #0f172a; }
```

### Example E: Readable text over a gradient/image (accessible overlay)

```css
.card { position: relative; color: white; }
.card::before {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(to top, rgb(0 0 0 / .75), rgb(0 0 0 / 0) 60%);
}
```

Check contrast at the *worst* pixel behind the text, not the average.

### Example F: `currentColor` for self-theming icons and borders

```css
.icon   { width: 1.25em; fill: currentColor; }      /* follows the text color */
.badge  { color: #1d5fd6; border: 1px solid currentColor; }
```

### Example G: Frameworks

```jsx
// React: strings pass through untouched
<div style={{ background: 'linear-gradient(in oklab to right, #1d5fd6, #f59e0b)', color: 'light-dark(#111, #eee)' }} />
```

```css
/* Angular: put tokens on :root (global styles) and consume them in component styles */
:host { background: var(--surface); color: var(--on-surface); }
```

```html
<!-- Tailwind: arbitrary values and opacity modifier -->
<div class="bg-[oklch(55%_0.2_262)] text-white/90">…</div>
<div class="bg-linear-to-r from-blue-600 to-amber-500">…</div>  <!-- v4 spelling; v3: bg-gradient-to-r -->
```

*Framework-specific notes:* Tailwind v4's default palette is defined in OKLCH (check your version), and its `/90`-style opacity modifiers are implemented with `color-mix()` or alpha depending on version, so inspect the generated CSS. In arbitrary values, spaces are written with underscores. In CSS-in-JS, keep the gradient string identical, because the browser parses it, not the library. In Angular emulated encapsulation, global tokens on `:root` still reach component styles because custom properties inherit.

---

## 6. Step-by-step behavior

### 6.1 `linear-gradient(red, yellow 30%, green 20%, blue)`

1. First stop `red` has no position → `0%`; last stop `blue` → `100%`.
2. `yellow` is at 30%.
3. `green` at 20% is **less than** an earlier position (30%) → set to **30%**.
4. Result: red→yellow from 0–30%, then an **instant** jump yellow→green at 30%, green→blue from 30–100%.

### 6.2 `color-mix(in srgb, red 30%, blue 30%)`

1. Percentages sum to 60% (< 100%) → normalize to 50% / 50% and set alpha multiplier = 0.6.
2. Mix in sRGB: `(255,0,0)×0.5 + (0,0,255)×0.5` = `(127.5, 0, 127.5)`.
3. Multiply alpha: `rgb(127.5 0 127.5 / 0.6)`: a 60%-opaque purple.

### 6.3 Contrast for `#767676` on white

1. Linearize `0x76 = 118` → `118/255 = 0.4627` → `((0.4627 + 0.055)/1.055)^2.4 ≈ 0.1812`. All channels equal → `L ≈ 0.1812`.
2. White `L = 1`.
3. `ratio = (1 + 0.05)/(0.1812 + 0.05) ≈ 4.54`. **Pass** for AA normal text.

### 6.4 Parsing `color: oklch(60% 0.15 250)` in a browser without `oklch()`

1. Tokenizer produces a function token; the property's value grammar doesn't accept it → **declaration dropped at parse time** (Lesson 01).
2. The cascade uses the previous valid declaration, for example `color: #3a6ea5`.

---

## 7. Visual demonstration

### HSL lightness vs perceived lightness (same `L=50%`)

```
 hsl(60 100% 50%)   yellow   ████████████  looks very light
 hsl(120 100% 50%)  green    ███████████   light
 hsl(240 100% 50%)  blue     ███           looks very dark
                    ↑ same HSL L, wildly different brightness

 oklch(70% 0.15 60)  ████████  ← L is perceptual: same L ⇒ similar brightness
 oklch(70% 0.15 140) ████████
 oklch(70% 0.15 260) ████████
```

### Gradient angle compass

```
              0deg / to top
                   ↑
 270deg  ←─────────┼─────────→ 90deg / to right
 to left           ↓
              180deg / to bottom (default)
```

### Hue direction in `in oklch`

```
 hue circle:  0° ─ 29° red ─ 110° yellow ─ 142° green ─ 195° cyan ─ 264° blue ─ 330° magenta ─ 360°
 red → blue, shorter:  29° ← 0° ← 330° ← 264°   (through magenta/purple, ≈125°)
 red → blue, longer :  29° → 110° → 142° → 195° → 264°   (through yellow/green/cyan, ≈235°)
```

**Try it:** in DevTools, click the color swatch next to any color: the picker shows the color space, a **gamut boundary line** between sRGB and P3, and lets you convert between notations (Shift-click the swatch to cycle). Open a gradient and edit it live.

---

## 8. Real-world applications

- **Design-system tokens:** a handful of OKLCH base colors; hover/focus/disabled/tint derived with RCS or `color-mix()`.
- **Dark mode:** `color-scheme` plus `light-dark()` per token; or two token sets switched by `prefers-color-scheme` or a `data-theme` attribute.
- **Data visualization:** perceptually even categorical/sequential palettes in OKLCH; conic gradients for lightweight pie/donut charts; contrast against both themes.
- **Marketing pages:** hero gradients, glow/spotlight layers, wide-gamut accents with sRGB fallback.
- **Form and status UI:** error/success/warning colors verified at 4.5:1 *and* backed by icons/text (not color alone).
- **Skeleton loaders and shimmer:** moving `linear-gradient` backgrounds.
- **Image overlays:** scrims behind text, built from `rgb(0 0 0 / α)` gradients.
- **Theming third-party widgets:** `currentColor`, custom properties, `accent-color` and `color-scheme` to blend native controls.

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Palette authoring | OKLCH | HSL | OKLCH has perceptual lightness and consistent steps; HSL is familiar, tooling is ubiquitous, but steps are uneven and can hide contrast failures |
| Derived states | `color-mix()` | relative color syntax | `color-mix()` is simple for tint/shade toward a color; RCS can change any channel (chroma, alpha, lightness) precisely |
| Derived states | CSS computation | precomputed tokens (build step) | CSS keeps one source of truth and reacts to runtime theme changes; precomputed values are the most compatible and easiest to audit |
| Theming | `light-dark()` | custom properties switched by media/attribute | `light-dark()` is per-property and concise; token switching supports more than two themes and user toggles |
| Wide gamut | `color(display-p3 …)` / OKLCH beyond sRGB | stay sRGB | richer color on P3 screens vs consistency/predictable gamut mapping |
| Fade | alpha in color | `opacity` | alpha is local and cheap; `opacity` fades the whole subtree and creates a stacking context |
| Gradients | `in oklab`/`oklch` | default interpolation | perceptually smoother vs identical results across old engines |
| Gradient art | CSS gradient | raster/SVG image | CSS is resolution-independent and tiny; complex art or noise/dither is easier in images |
| Contrast model | WCAG 2.x ratio | APCA | WCAG 2.x is the current standard and legally referenced; APCA is perceptually better but not a standard yet |

---

## 10. Common mistakes and misconceptions

1. **Believing HSL lightness equals perceived lightness**, then building a "same lightness" palette with uneven brightness and failing contrast.
2. **Mixing legacy comma syntax with `/` alpha**: `rgb(0, 0, 0 / 50%)` is invalid; use `rgb(0 0 0 / 50%)` or `rgba(0, 0, 0, .5)`.
3. **Using `opacity` to make a translucent background**, which also fades the text and children; use alpha in the color.
4. **Writing `color-mix()` without `in <space>`** and relying on a default that older engines may not apply.
5. **Assuming `transparent` is "no color"**: it is `rgb(0 0 0 / 0)`, and its channels can matter in non-premultiplied contexts and when mixing.
6. **Ignoring gamut**: using P3/OKLCH values beyond sRGB with no fallback and no check of how the target browser maps them.
7. **Using `var()` in a "fallback line" pattern** (`color: red; color: var(--c)`): an invalid `var()` isn't dropped at parse time; the fallback line won't save you (Lesson 04). Use `@supports`/defaults in the variable instead.
8. **Passing contrast in light mode only**, or checking contrast on the *token* instead of the composited result.
9. **Color as the only signal** (red/green status without text or icon).
10. **Gradients in `transition`**: `background-image` doesn't interpolate between gradients; the change is a hard swap.
11. **Mis-ordering stops**: later stops with smaller positions create hard edges (fix-up rule), sometimes by accident.
12. **Assuming `color-scheme` recolors your content.** It only changes UA-provided colors and defaults.
13. **Using `oklch()` hue numbers from `hsl()` intuition**: `hsl(240)` blue ≠ `oklch(… 240)`; angles differ per space.

---

## 11. Debugging techniques

- **Which color won?** DevTools Styles pane; struck-through declarations show cascade losers or invalid values; a **warning icon** on a declaration means parse failure.
- **What did the browser compute?** Computed pane (for example, `rgb()`/`color()` serialization). `getComputedStyle(el).color` returns the resolved color string, and its form may differ from what you wrote (for example, modern spaces may serialize in their own function).
- **Inspect gamut:** click the swatch; look for the sRGB/P3 boundary line; convert notations and note any clipping warning.
- **Test support:** `CSS.supports('color', 'oklch(0.6 0.15 250)')`, `CSS.supports('background-image', 'linear-gradient(in oklab, red, blue)')`, `@supports`.
- **Contrast:** DevTools shows the contrast ratio in the color picker and flags failures; also use the Accessibility panel and the Rendering tab's **emulate vision deficiencies**, `prefers-color-scheme`, `forced-colors` and `prefers-contrast` emulation.
- **Gradient weirdness:** temporarily give each stop a distinct position and a vivid color to see the fix-up result; try `in oklab` to rule out muddy mid-tones.
- **Dark mode bugs:** emulate `prefers-color-scheme: dark`; confirm `color-scheme` is set where `light-dark()` is used.

---

## 12. Best practices

- Keep a **small set of source tokens**; derive hover/active/disabled/tints with `color-mix()` or RCS.
- Author palettes in **OKLCH**; verify the sRGB-clipped result and **contrast in both themes**.
- Always provide an **sRGB fallback line** (or `@supports` block) for newer syntax if your support matrix includes older engines.
- Always write `in <space>` for `color-mix()` and gradients where the result matters.
- Use **alpha in colors** for translucency, `opacity` only for fading a whole component.
- Put `color-scheme` on `:root` (and in a `<meta name="color-scheme">` for earlier hints) so native controls match.
- Use `currentColor` so icons and borders follow text color automatically.
- Never rely on color alone; test under forced-colors and with color-vision simulators.
- Document **WCAG targets** per token pair (for example, text/surface ≥ 4.5:1) and automate the check in CI.
- Avoid animating gradients directly; animate a registered custom property or overlay layers (later lessons).

---

## 13. Exercises

**E1: Convert.** (a) `#f80` → full hex and `rgb()`. (b) `#ff800080` → `rgb()` with alpha as a percentage (nearest whole %). (c) `rgb(51 102 153)` → hex. (d) What does `#abcd` mean?

**E2: Predict (cascade).** `.a { color: #36c; color: oklch(0.6 0.15 250); }` in an engine without `oklch()`; and `.b { color: red; color: var(--missing); }` in every engine. What is the final `color` of each, and why do they differ?

**E3: Mix by hand.** (a) `color-mix(in srgb, white 20%, black)` (b) `color-mix(in srgb, red 50%, blue)` (c) `color-mix(in srgb, red 30%, blue 30%)`. Give the result in `rgb()`.

**E4: Gradient fix-up.** Write the effective stops (with positions) for `linear-gradient(red, orange, yellow 40%, green 30%, blue)`.

**E5: Gradient design.** (a) A pie chart: 50% `#e63946`, 30% `#457b9d`, 20% `#a8dadc`. (b) A 10px-red/10px-white diagonal stripe pattern. (c) A bar that's red for the first third, white the second, blue the last.

**E6: Contrast.** Compute whether `#595959`, `#767676`, `#777777` pass AA for normal text on white, and whether red `#ff0000` on white passes AA for 24px text.

**E7: Opacity vs alpha.** A button has `background: blue; color: white; opacity: .5`. Another has `background: rgb(0 0 255 / .5); color: white`. Describe the visual difference and the stacking-context difference. Which one keeps the text at full contrast against the page?

**E8: Fix.** This gradient looks muddy gray in the middle: `linear-gradient(to right, blue, yellow)`. Give two fixes and name what each changes.

**E9: Hue direction.** In `in oklch`, which arc does `red → blue` take with `shorter hue` (the default) vs `longer hue`? Why is the shorter one not the numerically smaller one in the other direction?

**E10: Design a theme.** Given `--brand: oklch(55% 0.2 262)`, write (a) hover and active states that are 6% and 12% darker in lightness, (b) a disabled state with chroma reduced to 20% and 50% alpha, (c) a dark-mode link color using `light-dark()`.

**Self-check answers**

<details markdown="1">
<summary>Show answers (try first!)</summary>

**E1.** (a) `#f80` → `#ff8800` → `rgb(255 136 0)`. (b) `#ff800080`: `rgb(255 128 0 / 50%)` (`0x80 = 128`, `128/255 ≈ 50.2%` → 50%). (c) `51 = 0x33`, `102 = 0x66`, `153 = 0x99` → **`#336699`**. (d) 4-digit hex = `#aabbccdd`: `rgb(170 187 204 / 87%)` (`0xdd = 221`, `221/255 ≈ 86.7%`).

**E2.** `.a`: engines without `oklch()` drop the second declaration **at parse time** → `#36c`. `.b`: `var(--missing)` is syntactically valid, so the second declaration **survives parsing and wins the cascade**; at computed-value time it's invalid (undefined custom property, no fallback) → `color` behaves as `unset` → inherits from the parent, **not `red`**.

**E3.** (a) `0.2×255 = 51` → `rgb(51 51 51)` = `#333`. (b) `rgb(127.5 0 127.5)` ≈ `rgb(128 0 128)` (`#800080`). (c) Sum 60% → 50/50 mix with alpha 0.6 → `rgb(127.5 0 127.5 / 0.6)`.

**E4.** red 0%, orange 20% (evenly spaced between 0% and 40%), yellow 40%, green **30% → fixed up to 40%** (hard edge yellow→green at 40%), blue 100%. (Evenly spaced stops are computed after the fix-up of explicitly positioned stops, between the nearest positioned neighbors: only `orange` lacks a position and sits between `red` 0% and `yellow` 40%.)

**E5.** (a) `conic-gradient(#e63946 0 50%, #457b9d 0 80%, #a8dadc 0)` (with `border-radius: 50%`). (b) `repeating-linear-gradient(45deg, red 0 10px, white 10px 20px)`. (c) `linear-gradient(to right, red 0 33.33%, white 0 66.66%, blue 0)`.

**E6.** `#595959` = 7.0:1 pass (AA and AAA). `#767676` = 4.54:1 pass. `#777777` = 4.48:1 **fails** normal text. Red on white = 4.0:1 fails normal text but **passes large text** (24px ≥ 24px threshold, needs 3:1).

**E7.** The first button fades *everything* (background and text) as a group; white text over a 50% blue-faded background loses contrast with the page, and `opacity < 1` creates a **stacking context** (Lesson 21). The second only fades the background; text stays pure white (contrast then depends on the composite behind it) and no stacking context is created.

**E8.** (1) `linear-gradient(in oklab to right, blue, yellow)`: mixes in a perceptual space (blue→yellow passes through a lighter neutral, not a dull sRGB gray). (2) Add a hand-picked midpoint stop (for example a light green/white) so you control the middle. (Or `in oklch` to go through hues instead of the gray axis, with the hue-direction caveat.)

**E9.** With `shorter hue` the path is the ≤180° arc: red ≈29° to blue ≈264° is 235° one way and **125°** the other (29° → 0° → 330° → 264°), so the default passes through magenta/purple. `longer hue` takes the 235° arc through orange, yellow, green and cyan. The "shorter" is defined by arc length on the hue circle, not by numeric order.

**E10.** (a) `--brand-hover: oklch(from var(--brand) calc(l - 0.06) c h); --brand-active: oklch(from var(--brand) calc(l - 0.12) c h);` (b) `--brand-disabled: oklch(from var(--brand) l calc(c * 0.2) h / 0.5);` (c) `a { color: light-dark(oklch(45% 0.18 262), oklch(78% 0.12 262)); }` with `:root { color-scheme: light dark; }`.

</details>

---

## 14. Active recall (without looking)

1. What is the difference between a color space and a gamut? Name three gamuts in increasing size.
2. Why is HSL lightness a poor basis for palettes? What do `L`, `C`, `H` mean in `oklch()`?
3. How do hex digits expand (`#abc`, `#abcd`)? What's the modern `rgb()` alpha syntax?
4. What does `@media (color-gamut: p3)` mean? What is the fallback pattern for `oklch()`?
5. How does `color-mix()` normalize percentages? What happens when they sum to less than 100%?
6. Write a relative color that darkens `--brand` by 8% lightness. What does `from` do first?
7. What does `color-scheme` do vs `light-dark()` vs `prefers-color-scheme`?
8. State the WCAG 2.x thresholds (normal text, large text, UI components) and the formula shape.
9. Alpha vs `opacity`: three differences.
10. Gradient stop fix-up: what happens when a stop's position is less than an earlier one? What do `red 0 50%` and a bare `25%` between colors mean?
11. What does `in oklch longer hue` do? Why should you write `in <space>` explicitly?
12. Why can't `transition` interpolate between two gradients directly?
13. *(L04)* What is the computed value of a property whose `var()` is invalid at computed-value time?
14. *(L09)* `clamp(MIN, VAL, MAX)` as `min`/`max`.

*(Re-asked in Lesson 11 and Review R02.)*

---

## 15. Interview preparation

**Q1. Why would you author a palette in OKLCH instead of HSL?**
*Model answer:* OKLCH's `L` follows perceived lightness, so equal steps look equal and hue doesn't drift as lightness changes; HSL's lightness doesn't track brightness across hues (yellow and blue can share an HSL lightness yet look very different). That makes contrast and scale design predictable. Trade-offs: values outside sRGB need gamut handling, and older engines need an sRGB fallback.

**Q2. How do you ship a wide-gamut brand color safely?**
*Model answer:* Declare an sRGB fallback first, then the OKLCH/`color(display-p3 …)` value (older engines drop it at parse time); optionally gate by `@media (color-gamut: p3)` and `@supports`. Check how target browsers gamut-map or clip on sRGB screens.

**Q3. `opacity: .5` vs `rgba(0,0,0,.5)` backgrounds?**
*Model answer:* `opacity` is group compositing of the element and descendants and creates a stacking context; alpha in the color only affects that paint. Use alpha for translucent backgrounds so text keeps full contrast.

**Q4. How would you implement hover/active/disabled for a design-system button without extra tokens?**
*Model answer:* Derive them with relative color syntax (`oklch(from var(--brand) calc(l - .06) c h)`) or `color-mix()`, so changing one brand token updates all states. Mention support/fallback and verify contrast of each state.

**Q5. Explain `color-scheme`, `light-dark()` and `prefers-color-scheme`.**
*Model answer:* `color-scheme` declares which schemes the page/element supports so the UA adapts its own colors and controls; `light-dark()` selects between two author colors depending on the used scheme; `prefers-color-scheme` is a media feature reporting the user's preference, used to switch tokens or `color-scheme`. A toggle can set `color-scheme: light` or `dark` on `:root` and `light-dark()` follows.

**Q6. (Senior) A gradient from blue to yellow looks muddy and a designer's P3 red looks dull on a laptop. Diagnose.**
*Model answer:* Muddy: interpolation in sRGB passes near the gray axis; use `in oklab`/`oklch` (with a hue-direction choice) or add a midpoint, and keep an sRGB-compatible fallback. Dull red: the color is outside the display or the author's gamut and is clipped/mapped; check `color-gamut`, provide an in-gamut fallback, use DevTools gamut lines and clipping warnings, and decide design intent for sRGB screens.

**Q7. (Senior) How do you verify accessibility of a color system with translucent layers and gradients?**
*Model answer:* Check contrast on the *composited* result, at the worst pixel under text; ensure ≥ 4.5:1 for normal text and 3:1 for large text/UI; test both themes and forced-colors; don't use color alone; automate token-pair checks and manually audit overlays/gradients.

---

## 16. Key takeaways

- A color is **(space, coordinates, alpha)**; the **gamut** is what a space or screen can show. You choose the *specification* space and, separately, the *interpolation* space.
- **HSL/RGB are device-oriented; OKLCH/LCH are perceptual.** Prefer OKLCH for scales; check gamut clipping.
- **Progressive enhancement:** valid fallback first, newer syntax second (parse-time drop) or `@supports`; `var()` is the exception because invalidity is detected too late.
- **Derive, don't store:** `color-mix()` and relative color syntax; **theme:** `color-scheme` + `light-dark()` or switched tokens.
- **Alpha ≠ opacity.** Alpha is local; opacity is group fade + stacking context.
- **WCAG 2.x:** 4.5:1 normal text, 3:1 large text and UI; `#767676` on white is 4.54:1.
- **Gradients are images:** stop fix-up (earlier-max rule, even spacing), hard stops, hints, `in <space> [hue method]`, premultiplied alpha; not directly transitionable.
- Support is good for `oklch()`, `color-mix()`, gradient interpolation, `light-dark()`; check RCS and anything marked "Working Draft".

---

## 17. References

- CSS Color Module Level 4 (spaces, notations, gamut mapping, interpolation): <https://www.w3.org/TR/css-color-4/>
- CSS Color Module Level 5 (`color-mix()`, relative colors, `light-dark()`, `contrast-color()`; Working Draft): <https://www.w3.org/TR/css-color-5/>
- CSS Images Module Level 3/4 (gradients): <https://www.w3.org/TR/css-images-3/> · <https://www.w3.org/TR/css-images-4/>
- MDN: `oklch()`: <https://developer.mozilla.org/docs/Web/CSS/color_value/oklch>
- MDN: `<color-interpolation-method>`: <https://developer.mozilla.org/en-US/docs/Web/CSS/color-interpolation-method>
- MDN: `light-dark()`: <https://developer.mozilla.org/docs/Web/CSS/color_value/light-dark>
- MDN: `color-gamut`: <https://developer.mozilla.org/docs/Web/CSS/@media/color-gamut>
- MDN: CSS Color Module Level 4 overview: <https://developer.mozilla.org/en-US/blog/css-color-module-level-4>
- web.dev: Baseline 2023 (including `color-mix()` and trig functions): <https://web.dev/blog/baseline2023>
- web.dev: Color themes with Baseline CSS features: <https://web.dev/articles/baseline-in-action-color-theme>
- Chrome: Access more colors and new spaces: <https://developer.chrome.com/docs/css-ui/access-colors-spaces> · Migrate to HD CSS color: <https://developer.chrome.com/docs/css-ui/migrate-hd-color>
- web-platform-dx: gradient interpolation: <https://web-platform-dx.github.io/web-features-explorer/features/gradient-interpolation>
- WCAG 2.2 (contrast, 1.4.1, 1.4.3, 1.4.6, 1.4.11): <https://www.w3.org/TR/WCAG22/>
- Support data (re-check before shipping): <https://caniuse.com/>

---

*Say `next` for Lesson 11: The Box Model and Sizing.*
{% endraw %}
