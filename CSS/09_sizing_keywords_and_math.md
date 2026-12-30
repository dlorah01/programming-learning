---
layout: default
title: "Lesson 09 — Intrinsic Sizing Keywords and CSS Math Functions"
---
{% raw %}

# Lesson 09 — Intrinsic Sizing Keywords and CSS Math Functions

> Module 3 — Values, units, and CSS functions · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [08 — Length Units and Viewport Units](08_units.md) · Next: Lesson 10 — Color, Color Spaces, and Gradients *(say `next`)*

**Prerequisites:** [Lesson 04](04_value_processing.md) (computed vs used values; percentages stay symbolic until layout) and [Lesson 08](08_units.md) (units, `vw`, `rem`, `%`). This lesson adds *content-based* sizes, *arithmetic on lengths*, and *environment values supplied by the browser*.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L04)* At which value stage does `calc(1rem + 10px)` become a fixed number of pixels? And `calc(50% - 10px)` on `width`?
2. *(L04)* `width: var(--w)` where `--w: red`. What is the final `width` and which mechanism produced it?
3. *(L08)* Why does `width: 100vw` cause horizontal scrolling on a desktop page with a classic scrollbar?
4. *(L08)* The user raises the browser's *default font size* from 16px to 24px. Which of `font-size: 16px`, `font-size: 1rem`, `font-size: 2vw` follow? What changes if they use *browser zoom* instead?
5. *(L08)* Which unit is a good fit for line length (measure), and relative to what?
6. *(L07)* Does `:where(.a, .b) .c` have a higher or lower specificity than `.a .c`?

(Answers: computed → a pixel value (`26px`); `50%` stays symbolic until layout (used value) · `width` is non-inherited → IACVT makes it `unset` → initial `auto` · `100vw` includes the scrollbar gutter, `100%` doesn't · only `1rem` follows a default-size change (`16px` and `2vw` ignore it); under zoom, `16px` and `1rem` grow on screen but `2vw` doesn't, because the CSS viewport shrinks by the same factor · `ch`, the advance of "0" in the element's font · lower: `(0,1,0)` vs `(0,2,0)`.)

---

## 1. Learning objectives

After this lesson you can:

1. Define `min-content`, `max-content`, `fit-content` and `stretch` sizes, and predict the width a box gets from each in a given container.
2. Explain what `width: auto` *means* in different formatting contexts (block, float, absolutely positioned, inline-block, flex item, grid item), and why the answer is not always "fill the parent".
3. Write valid `calc()`, `min()`, `max()` and `clamp()` expressions, including the whitespace, unit and unitless-zero rules, and say which stage resolves each part.
4. Read `min()` and `max()` correctly as *upper bound* and *lower bound*, and derive `clamp()` as `max(MIN, min(VAL, MAX))`.
5. Build an accessible fluid type or spacing scale from two (viewport, size) points, with a `rem` term in the preferred value.
6. Use `env()` safe-area insets with `viewport-fit=cover`, a fallback value, and a progressive-enhancement declaration order.
7. Recognise the newer math functions (`round()`, `mod()`, `rem()`, constants such as `pi`) and judge their support before relying on them.
8. Apply this in React (inline style strings), Angular (component styles) and Tailwind (`w-fit`, `w-min`, `w-max`, arbitrary values).

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `min-content`, `max-content`, `fit-content` keyword, `width: auto` rules | **Standard** (CSS Box Sizing 3, CSS2.1); keyword widely implemented |
| `fit-content()` function in grid tracks | **Standard**, widely implemented |
| `fit-content()` function on `width`/`height`/`min-*`/`max-*` | **Standard (Box Sizing 3)** but **newer / uneven**: verify before use |
| `stretch` keyword | **Standard (Box Sizing 4 draft area)**, newer, prefixed history (`-webkit-fill-available`, `-moz-available`): verify |
| `calc()`, `min()`, `max()`, `clamp()` | **Standard**, long-available |
| `round()`, `mod()`, `rem()` | **Standard**, Baseline since May 2024 (checked below) |
| Typed arithmetic in `calc()` (e.g. length ÷ length → number) | **Standard (Values 4)**, newer: BCD lists Chrome 140, Firefox 158 and Safari 26; `calc(100px * (200px / 100px))` parses in Chrome 159 and Firefox 162 |
| `env()` and `safe-area-inset-*` | **Standard (CSS Env 1)**; originated in WebKit (iOS) |
| `viewport-fit` meta key | **Standard (CSS Round Display / Viewport)**; implementation details vary (see 4.10) |
| Fluid-type formulas, "max ≤ 2.5× min" | **Conventions** |
| `w-fit`, `pb-[env(...)]` | **Framework-specific (Tailwind)** |

---

## 2. Context and motivation

Lesson 08 gave you *units*: ways to say "this long". Real layouts need three more ideas:

1. **"Be as wide as your content wants."** A badge, a tooltip, a button, a table column, a caption under an image: none of these has a size you can pick in advance. The browser can *measure the content* and tell you.
2. **"Be this wide, but never beyond these limits."** `width: 70rem` fails on a 400px phone; `max-width: 70rem; width: 100%` works but is two declarations, and mixing `%` with margins needs `calc()`. Modern CSS expresses it in one: `width: min(100% - 2rem, 70rem)`.
3. **"Ask the device."** A phone has a notch and a home indicator. Neither the viewport units nor media queries know where they are. `env()` does.

The central design question moves from Lesson 08's *"what should this size follow?"* to **"who decides this size: me, the content, the container, or the device?"**

| Who decides | Tools |
|---|---|
| **You** (explicit) | `px`, `rem`, `%`, `vw`, … |
| **The content** (intrinsic) | `auto` (in shrink-to-fit contexts), `min-content`, `max-content`, `fit-content` |
| **The container** (extrinsic) | `auto` (block stretch), `%`, `stretch`, flex/grid distribution |
| **A formula mixing them** | `calc()`, `min()`, `max()`, `clamp()` |
| **The device/UA** | `env()`, viewport units, user font settings |

---

## 3. Conceptual explanation (mental model)

### Every box has three "natural widths"

Pretend the box lives in three imaginary containers:

```
 content: "Dashboard analytics overview for last quarter"

 min-content  ──  container so narrow that every legal line break is taken
 ┌─────────┐      width = the widest UNBREAKABLE piece (longest word, an image, a fixed-width child)
 │Dashboard│
 │analytics│
 │overview │
 │for last │
 │quarter  │
 └─────────┘

 max-content  ──  container so wide that nothing ever wraps
 ┌──────────────────────────────────────────────┐
 │Dashboard analytics overview for last quarter │   width = the whole line (hard breaks still break)
 └──────────────────────────────────────────────┘

 stretch / available  ──  what the parent actually offers (say 300px)
 ┌────────────────────────────┐
 │Dashboard analytics overview│
 │for last quarter            │
 └────────────────────────────┘
```

Three numbers, then: **min-content** (M), **max-content** (X) and **available space** (A, "stretch"). Everything else in the first half of this lesson is a *choice among them*:

| Keyword | Resulting inline size |
|---|---|
| `min-content` | M |
| `max-content` | X |
| `stretch` | A (minus the box's own margins) |
| `fit-content` | `min(X, max(M, A))`: "as wide as you want, up to A, never narrower than M" |
| `auto` | depends on **context**: stretch (block), fit-content (float, abspos, inline-block, …) |

### Math functions are *clamps on a number line*

`min()`, `max()` and `clamp()` are not exotic. Think of a slider position (the preferred value) between two fences:

```
 clamp(MIN, PREFERRED, MAX)

   MIN                            MAX
    |──────────────────────────────|
    ↑ preferred below MIN → MIN
                      ↑ preferred inside → preferred
                                       ↑ preferred above MAX → MAX
```

The one trap is naming: **`min()` gives an *upper bound* ("at most …")** and **`max()` gives a *lower bound* ("at least …")**, because `min(a, b)` can never exceed either argument.

### `env()` is "`var()` that the browser defines, globally"

`var(--x)` reads an author-defined value that cascades and inherits (Lesson 34). `env(name)` reads a value defined **by the user agent** and it is **document-global**: no element scope, no inheritance, nothing for the cascade to override. Use it for *facts about the device*.

---

## 4. Technical explanation

### 4.1 The intrinsic size vocabulary (CSS Box Sizing 3)

The spec defines (inline axis for horizontal writing modes):

- **min-content size:** the smallest size at which the box can lay out without *overflowing its own content* when it takes every soft wrap opportunity. For text: the longest word (or longest unbreakable run). For a replaced element like `<img>`: its natural width (with an important exception below). For a block with children: the maximum of its children's min-content contributions.
- **max-content size:** the box's "ideal" size given infinite space: for a paragraph, the width of all its text on one line (explicit `<br>` or preserved newlines still break). For a block with children: the maximum of its children's max-content contributions.
- **stretch-fit / available size:** the available space in the containing block minus the box's margins, borders and padding (what a normal block `width: auto` gets).
- **fit-content size:** `min(max-content, max(min-content, stretch-fit))`. This is the old CSS2.1 "shrink-to-fit".

> **Contribution vs size.** When a box sits *inside* another box that is being measured, what it *adds* to the parent's min/max-content is its **min-content contribution** / **max-content contribution**: roughly its own intrinsic size plus its margin, border and padding, and respecting its own `width`, `min-*` and `max-*`. A child with `width: 400px` contributes `400px` to both. A child with a `%` width has a cyclic dependency that the spec resolves by special rules (4.3).

**Applies to:** `width`, `height`, `min-*`, `max-*`, `inline-size`, `block-size` (and logical min/max), `flex-basis`, `column-width`, and grid track sizes (`min-content`, `max-content` as track sizes). **Not valid inside `calc()`.** `calc(max-content + 1rem)` is invalid; the `calc-size()` function (preview only; Lessons 38 and 44) exists to fill that gap.

**`fit-content` as a keyword** (e.g. `width: fit-content`) uses *available space*: it is `min(max-content, max(min-content, stretch))`. MDN states the same formula and describes it as never smaller than min-content nor larger than max-content. On `min-width`/`max-width` the keyword is legal but rarely useful: the spec-level meaning is the same formula, which often just re-states `auto`.

### 4.2 What `width: auto` means: it is context-dependent

The initial value `auto` is not one behavior:

| Context of the box | `width: auto` behaves as |
|---|---|
| Block-level, non-replaced, normal flow | **stretch**: fills the containing block's content width minus its own margin/border/padding |
| Float | **fit-content** (shrink-to-fit) |
| Absolutely positioned, `left`/`right` not both set | **fit-content** |
| Absolutely positioned, both `left` and `right` set | **stretch** between the insets |
| `display: inline-block` | **fit-content** |
| Table cell / table (auto layout) | content-based, using min/max-content contributions of the cells |
| Flex item, main axis | the **flex-basis** `auto` path → the item's **content size** (`max-content`-like) as the hypothetical size, then flexing; Lesson 22 |
| Flex item, cross axis | **stretch** if `align-self` resolves to `stretch` |
| Grid item | **stretch** for non-replaced items when `justify-self` is `normal`; Lesson 25 |
| Replaced elements (`<img>`, `<video>`) | their **natural size** (and ratio) |

This explains why a `<div>` fills its parent but a floated `<div>` or an `inline-block` shrinks to its content, and why `width: fit-content` is a way to make a *block* behave like a float without the float.

The classic **centered shrink-wrapped block**:

```css
.notice { width: fit-content; margin-inline: auto; }
```

`margin: auto` needs a *definite* width to divide the leftover space: `fit-content` supplies one.

### 4.3 Percentages and intrinsic sizes: the cyclic case

A child with `width: 50%` needs the parent's width to compute; if the parent is `width: min-content` or `max-content`, the parent needs the child's size. The spec breaks the cycle by **treating the percentage as `auto` when computing the intrinsic contribution**, then resolving the percentage against the final width. A special case is **compressible replaced elements**: an `<img>` with a percentage `width` or `max-width` contributes **zero** to min-content (it can shrink to anything), so the parent may collapse around other content. *(Spec behavior, CSS Box Sizing 3; this is the kind of thing to **test in your browser** instead of trusting from memory. See E7.)*

### 4.4 Block axis intrinsic sizes

For `height` and `block-size`, content-based keywords are less interesting: for block containers, tables and inline boxes the spec says the **min-content block size is equivalent to the max-content block size**: the height the content takes once laid out at the *already-determined* width. So `height: min-content`, `height: max-content` and `height: auto` usually agree for ordinary blocks. They matter more with writing modes, grid/flex, and with `calc-size()` animation (Lesson 38).

### 4.5 `fit-content()` the function

`fit-content(<length-percentage>)` is `min(max-content, max(min-content, <argument>))`: the *argument replaces the available space* as the target.

```css
/* Grid tracks: widely implemented */
.layout { display: grid; grid-template-columns: fit-content(20rem) 1fr; }
```

In a grid track `fit-content(20rem)` means "as wide as the content wants, but no wider than 20rem". As a **`width`/`height` value** the function is part of Box Sizing 3, but implementation arrived later and unevenly: a Chromium "intent to prototype" for sizing properties explains that the *keyword* always uses the available space as target while the *function* lets you choose the target. **Treat the function form on `width` as "check current support"**; the keyword form is safe.

### 4.6 `calc()`: rules that bite

`calc()` evaluates an expression with `+ − * /` and parentheses and returns a value of the property's type.

| Rule | Detail |
|---|---|
| **Whitespace around `+` and `−` is mandatory** | `calc(100% - 2rem)` valid; `calc(100%-2rem)` invalid (tokenizes as `100%` followed by a stray dimension `-2rem`); `calc(1rem+2px)` invalid. `*` and `/` don't require whitespace. |
| **`+` and `−` need compatible types** | length ± length, length ± percentage (where the property allows it), number ± number. `calc(1rem + 5)` is invalid. |
| **`*` needs at least one `<number>`** | `calc(2 * 1rem)` ok; `calc(1rem * 2rem)` invalid. |
| **`/` right-hand side is a number** (classic rule) | `calc(10px / 2)` ok; `calc(10 / 2px)` invalid for a length property. Level 4 allows *typed arithmetic* (e.g. length ÷ length → number); engine support is recent and uneven, and I did **not verify** per-engine versions. Don't depend on it without testing. |
| **Unitless `0` is a number, not a length** | `calc(0 + 1px)` invalid; write `0px`. Same for `min(0, 10px)`, `max(0, …)`, `clamp(0, …)`. |
| **Percentages** | allowed only where the property accepts them; the percentage is resolved at layout, so the computed value stays a `calc()` with a `%` inside. |
| **Nesting** | parentheses and nested `calc()`/`min()`/`max()`/`clamp()` are fine. Inside a math function, an inner `calc` keyword is optional: `min(100% - 2rem, 70rem)` is valid. |
| **Custom properties** | `calc(var(--gap) * 2)` is fine; to turn a unitless custom property into a length, multiply: `calc(var(--n) * 1px)`. |

### 4.7 `min()`, `max()`, `clamp()`

- `min(a, b, …)` → the smallest. **Use it as an upper bound.**
- `max(a, b, …)` → the largest. **Use it as a lower bound.**
- `clamp(MIN, VAL, MAX)` ≡ `max(MIN, min(VAL, MAX))`. If `MIN > MAX`, **MIN wins** (because `max` is applied last).
- Arguments may be any *calc-sums* and may mix compatible types (`px`, `rem`, `%`, `vw`, `cqi`, `env()`…). The *types must be compatible*: all lengths, or all numbers.
- `clamp()` also accepts the keyword `none` for MIN or MAX in the spec to mean "unbounded"; support for that spelling is newer. I haven't verified it: prefer the formulas above.

**Idioms**

```css
.container { width: min(100% - 2rem, 70rem); margin-inline: auto; }  /* gutter + max width in one */
.card      { padding: clamp(1rem, 4vw, 3rem); }                      /* fluid padding */
.sidebar   { width: clamp(12rem, 25%, 20rem); }                      /* proportional with limits */
.bar       { padding-bottom: max(1rem, env(safe-area-inset-bottom)); }/* at least 1rem, more if needed */
```

### 4.8 When do they resolve? (Lesson 04 applied)

- All **absolute and font-relative** parts become pixels at the **computed-value** stage. `calc(1rem + 10px)` has computed value `26px` with a 16px root.
- `%` parts **stay symbolic** until layout: `calc(50% - 10px)` on `width` has the computed value `calc(50% - 10px)` and a **used** value that is known only after the containing block has a width.
- Viewport units depend on the viewport and update on resize.
- `getComputedStyle(el).width` returns the **used** value for rendered elements, a number in px, never the `calc()` string. `getComputedStyle(el).getPropertyValue('--x')` returns the (unparsed) custom property text.
- `min()`, `max()`, `clamp()` are evaluated *after* each argument is resolved at its own stage: a mixed `clamp(1rem, 5%, 2rem)` on `width` can only be decided at layout.

### 4.9 Fluid values: the linear-interpolation formula

You want a value `S1` at viewport width `W1` and `S2` at `W2`, linear in between, constant outside.

```
slope     = (S2 − S1) / (W2 − W1)           (unitless: px per px)
intercept = S1 − slope × W1                 (px)
preferred = intercept + slope × 100vw       →   intercept (in rem) + (slope × 100)vw
```

Example: `16px` at `320px` → `24px` at `1280px`, root 16px.

```
slope     = 8 / 960 = 0.008333…       → 0.8333vw
intercept = 16 − 0.008333 × 320 = 13.333px = 0.8333rem
font-size: clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem);
```

Check: at 320px: `13.333 + 0.008333×320 = 16`; at 1280px: `13.333 + 10.667 = 24`. ✓

**Accessibility (the reason for the `rem` term).** A preferred value that is *only* `vw` (e.g. `font-size: 2.5vw`) doesn't grow when the user raises the default font size or uses text-only zoom, which is a failure risk for WCAG 1.4.4 *Resize Text*. Including a `rem` component and rem clamps keeps text responsive to preferences. A widely repeated **convention** (not a rule) is to keep MAX ≤ ~2.5 × MIN so zooming the page to 200% still produces at least a doubled size. Verify with a real zoom test.

Also: `vw` **includes the scrollbar** (Lesson 08), so the fluid interpolation ends slightly "early" on desktops with classic scrollbars, which is harmless for type, but visible for width-critical layouts.

### 4.10 Other math functions (preview)

| Family | Functions | Notes |
|---|---|---|
| Stepped | `round(strategy?, value, interval?)`, `mod(a, b)`, `rem(a, b)` | **Baseline widely available since 2026-11-17** (newly since May 2024; Chrome/Edge 125). `rem()` takes the sign of the dividend, `mod()` of the divisor; `margin: rem(18px, 5px)` → `3px`. |
| Constants | `e`, `pi`, `infinity`, `-infinity`, `NaN` | Valid **only inside math functions**: `line-height: e` is invalid, `calc(e)` is valid; `rotate(1rad * pi)` is invalid because `rotate()` is not a math function, while `rotate(calc(1rad * pi))` works. |
| Trig / exponential / sign | `sin() cos() tan() asin() acos() atan() atan2() pow() sqrt() hypot() log() exp() abs() sign()` | Part of Values 4. Baseline (compat data of 2026-12-17): trigonometric widely available since 2025-09-13, exponential widely available since 2026-06-07, `abs()`/`sign()` newly available since 2025-06-26 (Chrome 138, Firefox 118, Safari 15.4). |
| New / experimental | `calc-size()`, `sibling-index()`, `sibling-count()`, `if()`, `progress()`, `calc-mix()` | Listed in MDN's Values module. Treat as **preview only**; some are covered later (Lessons 38, 44). |

The names `rem()` and `mod()` are **functions**; they are unrelated to the `rem` *unit* from Lesson 08 (`rem(18px, 5px)` is a remainder; `1.5rem` is a length).

### 4.11 `env()`: environment variables

`env(<name> [<integer>]*, <fallback>?)` substitutes a **UA-defined value**. Like `var()`, it can appear *anywhere inside a value* (and in the spec, in more places over time), is substituted at computed-value time, and takes a fallback.

| Variable group | Meaning | Status |
|---|---|---|
| `safe-area-inset-top/right/bottom/left` | Rectangular safe area insets from the viewport edge so content avoids notches, rounded corners, home indicators | CSS Env 1; originated in iOS WebKit; **the one you'll use daily** |
| `safe-area-max-inset-*` | Static maxima of the dynamic insets (with dynamic UI retracted) | CSS Env 1 |
| `titlebar-area-*` | Window Controls Overlay (desktop PWAs) | Specialised; Chromium-centric |
| `viewport-segment-*` | Foldable/multi-segment displays | Specialised; experimental |
| `keyboard-inset-*`, `preferred-text-scale` | Virtual keyboard / text-scale hints | Appear in MDN's list; **treat as emerging, verify support** |

**Opting in on mobile:** to make the page extend under the notch and home indicator and to get non-zero insets, add `viewport-fit=cover`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

(Chrome's edge-to-edge docs and WebKit's "Designing Websites for iPhone X" both document this opt-in.) **Implementation details vary:** WebKit bug reports describe the insets reading `0` unless `viewport-fit=cover` is set, with differences in landscape and in standalone web apps. Treat the exact behavior as *implementation detail*, test on devices.

**Fallback patterns**

```css
/* 1. Provide a fallback VALUE */
padding-bottom: env(safe-area-inset-bottom, 0px);

/* 2. At least X, more if the device needs it (WebKit's own recommendation shape) */
padding-bottom: max(1rem, env(safe-area-inset-bottom));

/* 3. Add on top of your spacing */
padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));

/* 4. Fallback declaration for engines that drop the whole declaration (Lesson 01 error recovery) */
padding-bottom: 1rem;
padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
```

A browser that does not know the `env()` function *invalidates the whole declaration at parse time* and uses the previous one (pattern 4). A browser that knows `env()` but not the *variable name* substitutes the fallback.

Legacy: iOS 11.0 shipped the same feature as `constant()`; this is obsolete for any modern audience.

**Not usable in an `env()`-driven way:** you can't *set* or override `env()` values from CSS (unlike custom properties).

### 4.12 Support summary (checked at time of writing; re-check for your audience)

| Feature | Status found |
|---|---|
| `min-content` / `max-content` / `fit-content` keywords on `width` | Well supported across modern engines; Firefox needed `-moz-` prefixes historically for the keyword forms (2015–2017 era) |
| `fit-content()` in grid tracks | Widely supported |
| `fit-content()` on `width` etc. | Newer, engine-by-engine: check |
| `calc()`, `min()`, `max()`, `clamp()` | Widely available |
| `round()`, `mod()`, `rem()` | Baseline widely available since 2026-11-17 (Chrome 125, Firefox 118, Safari 17.2) |
| `env(safe-area-inset-*)` | Supported in modern WebKit, Chromium and Firefox; behavior tied to `viewport-fit` |

---

## 5. Syntax and examples

### Example A: Badges, tooltips and captions (intrinsic sizes)

```css
.badge   { width: max-content; max-width: 100%; }  /* hug the text; never exceed the parent */
.tooltip { width: max-content; max-width: 24ch; }  /* hug, but wrap past 24 characters */
figure   { width: min-content; }                   /* caption wraps to the image's width */
.notice  { width: fit-content; margin-inline: auto; }
```

```html
<figure>
  <img src="chart.png" width="400" height="250" alt="Quarterly revenue chart">
  <figcaption>Revenue by quarter, in millions of dollars, adjusted for inflation</figcaption>
</figure>
```

With `figure { width: min-content }` the figure's min-content is the **max** of its children's min-content: the image (400px) and the longest caption word. The caption wraps to the image's width. *(Caveat: an `img { max-width: 100% }` reset changes the image's min-content contribution: see 4.3 and E7.)*

### Example B: A page container in one declaration

```css
.page {
  width: min(100% - 2rem, 70rem);   /* 1rem gutters on small screens, max 70rem on large */
  margin-inline: auto;
}
```

On a 400px viewport: `min(100% - 2rem, 70rem)` = `min(368px, 1120px)` = **368px**. On a 1600px viewport: `min(1568px, 1120px)` = **1120px**.

### Example C: Fluid type with accessibility

```css
:root {
  --step-0: clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem);   /* 16px @320 → 24px @1280 */
  --step-1: clamp(1.25rem, 0.9rem + 1.6vw, 2.25rem);
}
body { font-size: var(--step-0); }
h1   { font-size: var(--step-1); }
```

Note the `rem` term in the preferred value, so user font settings still scale it.

### Example D: Safe-area aware fixed bottom bar

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

```css
.tabbar {
  position: fixed; inset-inline: 0; bottom: 0;
  padding: 0.75rem 1rem;
  padding-bottom: 0.75rem;                                           /* fallback */
  padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
  padding-left:  max(1rem, env(safe-area-inset-left, 0px));          /* landscape notch */
  padding-right: max(1rem, env(safe-area-inset-right, 0px));
}
```

### Example E: Fluid spacing and a proportional sidebar

```css
.section  { padding-block: clamp(2rem, 6vw, 5rem); }
.sidebar  { width: clamp(12rem, 25%, 20rem); }
.layout   { display: grid; grid-template-columns: fit-content(20rem) 1fr; gap: clamp(1rem, 3vw, 2rem); }
```

### Example F: Math beyond `clamp` (preview)

```css
/* Snap a measured width to a multiple of 8px grid (Baseline 2024) */
.snap { width: round(down, 100%, 8px); }

/* Alternating rotation using a unitless custom property */
.fan > * { rotate: calc(var(--i) * 3deg - 6deg); }
```

*(Feature-detect `round()` if you support older engines: `@supports (width: round(1px, 1px))`.)*

### Example G: Frameworks

```jsx
// React: inline style values are strings; numeric values get "px" only for unitless-px properties
<div style={{ width: 'min(100% - 2rem, 70rem)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }} />
```

```css
/* Angular component styles: same CSS; emulated encapsulation adds attribute selectors only */
:host { display: block; width: min(100% - 2rem, 70rem); margin-inline: auto; }
```

```html
<!-- Tailwind: w-fit = fit-content, w-min = min-content, w-max = max-content -->
<span class="w-fit max-w-full">Badge</span>
<nav class="pb-[env(safe-area-inset-bottom)]">…</nav>   <!-- arbitrary value; watch spaces in calc() → use underscores -->
```

*Framework-specific notes:*
- In Tailwind arbitrary values, **spaces are written as underscores** (`w-[min(100%_-_2rem,70rem)]`), and the class generator must see the full class string statically.
- Next.js configures the `<meta name="viewport">` through its own metadata/viewport API; check your version's docs for `viewport-fit`, or render the meta tag yourself.
- Older Sass versions evaluated `min()`/`max()` as *Sass* functions and failed on mixed units; modern Dart Sass passes CSS math functions through, but check your toolchain version and use interpolation (`#{…}`) when Sass variables go inside.

---

## 6. Step-by-step behavior

### 6.1 `width: fit-content` in a 300px container

Content: a paragraph whose longest word is 90px, full text 800px on one line. Padding/border 0, margins 0.

1. Compute **M** = 90px, **X** = 800px, **A** = 300px.
2. `max(M, A)` = `max(90, 300)` = 300.
3. `min(X, 300)` = `min(800, 300)` = **300px**. The text wraps inside.

Same box with short content (X = 120px): `min(120, max(90, 300))` = **120px**: shrinks to content.

### 6.2 `clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)` at 700px, root 16px

1. Preferred: `0.8333 × 16 = 13.333px`; `0.8333vw = 0.008333 × 700 = 5.833px`. Sum = **19.167px**.
2. `min(19.167, 24)` = 19.167. `max(16, 19.167)` = **19.167px**.

At 200px: preferred = `13.333 + 1.667 = 15px` → `max(16, 15)` = **16px**. At 2000px: preferred = `13.333 + 16.667 = 30px` → `min(30, 24)` = **24px**.

### 6.3 `env()` on a notched phone in portrait

1. The UA knows `safe-area-inset-bottom = 34px` (illustrative value for a home indicator) if the page opted in.
2. `calc(0.75rem + env(safe-area-inset-bottom, 0px))` → computed `12px + 34px` = `46px`.
3. In desktop Chrome the same variable is `0px` → `12px`.

---

## 7. Visual demonstration

### Which width do I get? (container 300px; text max-content X, min-content M = 90px)

```
 X = 800px (long text)                      X = 120px (short text)

 auto         [###################]  300     [###################]  300   (block: stretch)
 stretch      [###################]  300     [###################]  300
 fit-content  [###################]  300     [########]            120
 max-content  [#########################...  800 (overflows)         [########]  120
 min-content  [####]                  90     [####]                  90
```

### `clamp()` as a graph (viewport width → font-size)

```
 size
 24px |                         ___________________  ← MAX (1.5rem)
      |                     ___/
 20px |                 ___/                 slope = 0.8333vw
      |             ___/
 16px |____________/                                 ← MIN (1rem)
      +------+------+------+------+------+--------→ viewport
            320    600    900   1280   1600
```

**Try it:** open DevTools on any page, select an element, and set `width` to `min-content`, `max-content`, `fit-content`, `stretch` in turn (the Styles pane autocompletes these). Resize the window while the computed pane is open to watch `clamp()` results move.

---

## 8. Real-world applications

- **Design-system primitives:** `Badge`, `Tag`, `Tooltip`, `Chip` use `width: max-content; max-width: …`.
- **Layout shells:** `width: min(100% - 2rem, var(--content-max))` as the single container rule for the whole site.
- **Fluid type and spacing scales** (Utopia-style): a small set of `clamp()` tokens instead of media queries for font sizes.
- **Mobile web apps and PWAs:** bottom navigation, sticky buy bars, full-bleed headers with `env(safe-area-inset-*)`.
- **Data tables and grids:** `fit-content(…)` and `min-content` tracks keep label columns tight and let content columns flex.
- **Image captions and figures:** `width: min-content` to keep captions the width of their image.
- **Print/PDF layouts:** `round()` to snap measurements to a grid (when supported).

---

## 9. Alternatives and trade-offs

| Decision | Option A | Option B | Trade-off |
|---|---|---|---|
| Centered, capped container | `width: min(100% - 2rem, 70rem)` | `max-width: 70rem; width: 100%; padding-inline: 1rem` | `min()` is one declaration and keeps padding free; the classic form is more familiar and fits older tooling |
| Shrink-wrap a block | `width: fit-content` | `display: inline-block` / `float` | `fit-content` stays a block (margins, `auto` centering); `inline-block` brings inline whitespace and baseline effects |
| Fluid font | `clamp()` with `rem + vw` | media-query steps | `clamp()` is continuous and compact; steps are predictable and easier to review |
| Fluid font | viewport `clamp()` | container `cqi` `clamp()` | page-wide scaling vs component-aware scaling (Lesson 31) |
| Safe area | `env()` | JavaScript measurement | `env()` is declarative and updates on rotation; JS adds code and layout timing issues |
| Preferred value | `vw` only | `rem + vw` | `vw`-only breaks user text scaling; `rem + vw` respects it |
| Bounds | `min()`/`max()` | `min-width`/`max-width` | properties are readable and cascade separately; functions inline several bounds in one value (and work in places there is no `min-*` property: `padding`, `gap`, `font-size`) |

---

## 10. Common mistakes and misconceptions

1. **Swapping `min()` and `max()`.** `width: max(100%, 600px)` is a *lower bound* of 600px: it **forces** horizontal overflow on a 400px screen. For an upper bound, use `min()`.
2. **Forgetting whitespace around `+`/`-`.** `calc(100%-2rem)` is invalid, and the declaration is silently dropped (Lesson 01).
3. **Unitless `0` in math.** `clamp(0, 2vw, 1rem)` is invalid; use `0px`.
4. **Believing `width: auto` always fills the parent.** It does for block flow only; floats, abspos and inline-blocks shrink.
5. **Using `width: 100%` on a block that already stretches** and then adding padding or borders: `content-box` overflow (box model, Lesson 11). `auto` already accounts for them.
6. **`vw`-only fluid type** (`font-size: 2.2vw`). It breaks zoom/size preferences and can become unreadably small on phones.
7. **Reading `fit-content` as "shrink to content, always".** It is capped by the available space and floored by min-content.
8. **Expecting `width: min-content` to wrap an element with a very long unbreakable string.** It can't wrap; the min-content *is* that string and the box overflows its parent.
9. **Using `env()` without `viewport-fit=cover` and expecting non-zero values**, or using `viewport-fit=cover` without adding padding so content hides under the notch.
10. **Putting intrinsic keywords inside `calc()`.** `calc(100% - max-content)` is invalid.
11. **Assuming percentages inside `clamp()` mean the same everywhere.** `clamp(1rem, 5%, 2rem)` is relative to the containing block's width for `width`, but for `font-size` it is relative to the *parent's font-size*. Use the reference from Lesson 08.
12. **Assuming typed arithmetic or `round()` is safe everywhere.** Check support and provide a fallback.

---

## 11. Debugging techniques

- **Which size did I get?** DevTools computed pane shows the *used* width; compare with `min-content`/`max-content` by toggling `width` in the Styles pane.
- **Why isn't it shrinking?** Look for an unbreakable child (a long URL, a wide `<pre>`, a fixed-width image). Its width is your min-content. Try `overflow-wrap: anywhere` (Lesson 14) or `min-width: 0` on flex/grid items (Lessons 23, 27).
- **Invalid `calc()`:** the property shows with a strike-through or warning icon; or the rule is missing from the Styles pane. Check whitespace and unit mixes.
- **Check support in code:** `CSS.supports('width', 'round(down, 10px, 3px)')`, `CSS.supports('padding-bottom', 'env(safe-area-inset-bottom)')`, and `@supports (width: min(1px, 2px))`.
- **See an `env()` value:** make a probe element: `.probe { height: env(safe-area-inset-bottom, 0px); background: red; }` or read `getComputedStyle(probe).paddingBottom` after setting `padding-bottom: env(safe-area-inset-bottom, 0px)`. Test on a real device or a device-emulating simulator; desktop Chrome returns `0`.
- **`clamp()` surprises:** evaluate the three arms by hand at the failing viewport width (6.2). Remember `vw` includes the scrollbar.
- **Cyclic percentage surprise:** temporarily replace the `%` child size with `px` to confirm the cycle is the cause.

---

## 12. Best practices

- Prefer `width: min(100% - gutter, max)` for page containers.
- Use `max-content` + `max-width: 100%` for hug-the-text widgets; add `min-width: 0` in flex/grid parents when shrinking is needed.
- Give fluid sizes a `rem` component; keep MAX/MIN ratios modest (convention ≈ 2.5×) and test with 200% zoom and a larger default font size.
- Put `viewport-fit=cover` and `env(safe-area-inset-*)` **together**; always provide a fallback value or a prior declaration.
- Name the tokens (`--step-0`, `--space-m`) instead of repeating raw formulas.
- Generate the `clamp()` numbers from design points with a script or documented formula (4.9), not by eye.
- Use `@supports` for newer functions (`round()`, `fit-content()` on `width`) and provide a plain fallback.
- Don't animate `width` to or from intrinsic keywords expecting smooth transitions: they aren't interpolable (Lesson 38).

---

## 13. Exercises

**E1: Predict.** Container width 300px, no padding. Child text: max-content 800px, min-content 90px. Give the child's width for `auto`, `fit-content`, `max-content`, `min-content`, `max-content` + `max-width: 100%`. Repeat for a short child (max-content 120px).

**E2: Predict.** `clamp(1rem, 5vw, 2rem)`, root 16px, at viewports 300px, 480px and 1000px.

**E3: Valid or invalid? Explain each.**
(a) `calc(100%-2rem)` (b) `calc(2 * 1rem)` (c) `calc(1rem * 2rem)` (d) `max(0, 1rem)` (e) `min(100% - 2rem, 70rem)` (f) `calc(10px / 2)` (g) `width: calc(100% - max-content)`

**E4: Compute.** `.p { width: 600px }` `.c { width: calc(100% - 2rem - 10px); padding: 0 }`, root font size 16px. What is `.c`'s used width? What does `getComputedStyle(c).width` return?

**E5: Derive.** Padding should be `1rem` at a 400px viewport and `3rem` at a 1200px viewport, constant outside. Write the `clamp()`.

**E6: Fix.** `.wrap { width: max(100%, 40rem); }` causes horizontal scroll on phones. Why? Give two correct fixes (one with a math function, one without).

**E7: Debug and predict (test it in your browser).** `figure { width: min-content }` contains a 400px-wide `<img>` and a long caption. (a) What do you expect the figure's width to be? (b) What changes if the global reset `img { max-width: 100%; height: auto }` is present? Why?

**E8: Mobile bug.** A fixed bottom bar is partially hidden by the iPhone home indicator. Give the complete fix (HTML + CSS), including a fallback.

**E9: Explain the order.** Why does Example D put `padding-bottom: 0.75rem;` *before* `padding-bottom: calc(… env(…))`? What would happen in a browser that doesn't know `env()` if you reversed them?

**E10: Compare (interview-style).** In a 300px container, compare `width: auto`, `width: fit-content`, and `width: max-content` for a child whose max-content is 100px and for one whose max-content is 800px (min-content 90px).

**Self-check answers**

<details markdown="1">
<summary>Show answers (try first!)</summary>

**E1.** Long child (M=90, X=800, A=300): `auto` 300 · `fit-content` `min(800, max(90, 300))` = 300 · `max-content` 800 (overflows) · `min-content` 90 · `max-content` + `max-width:100%` → 300 (max-width caps it). Short child (X=120): `auto` 300 · `fit-content` 120 · `max-content` 120 · `min-content` 90 · with `max-width:100%` still 120.

**E2.** 300px: `5vw = 15px` → below 16 → **16px**. 480px: `24px` → within → **24px**. 1000px: `50px` → above 32 → **32px**.

**E3.** (a) invalid: no spaces around `-`. (b) valid. (c) invalid: both operands are lengths. (d) invalid: `0` is a number, `1rem` a length (write `0px`). (e) valid. (f) valid (right-hand side is a number). (g) invalid: intrinsic keywords can't appear in `calc()`.

**E4.** `600 − 32 − 10` = **558px**. `getComputedStyle(c).width` returns the used value `"558px"`, not the `calc()` expression.

**E5.** slope = `(48 − 16) / (1200 − 400)` = 0.04 → `4vw`; intercept = `16 − 0.04 × 400` = 0 → `padding: clamp(1rem, 4vw, 3rem)`. Check: 4vw at 400px = 16px ✓, at 1200px = 48px ✓.

**E6.** `max()` is a *lower bound*: the box is never narrower than 40rem (640px), so it overflows a 375px phone. Fixes: `width: min(100%, 40rem)` or `width: 100%; max-width: 40rem`.

**E7.** (a) Expected **400px**: the figure's min-content is the max of the image (400px) and the caption's longest word; the caption wraps to 400px. (b) Per the spec's "compressible replaced elements" rule, an image with a percentage `max-width` can contribute **0** to min-content, so the figure can collapse toward the caption's longest word. **Verify in your browser**, and then decide: set `figure img { max-width: none }` or give the figure an explicit `max-width`/`width`. (If your browser disagrees with what you read here, believe the browser and note the version.)

**E8.** HTML: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. CSS: `padding-bottom: 0.75rem; padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));` (and left/right with `max(1rem, env(…))` for landscape). The first declaration is the fallback for engines that don't parse `env()`.

**E9.** Later declarations win only if *valid*. An engine that can't parse `env()` drops the second declaration at parse time and keeps the first. Reversed, the valid fallback would come *last* and override the `env()` version in **every** browser, so you'd never get the safe-area padding.

**E10.** Short child (100px): `auto` 300 · `fit-content` 100 · `max-content` 100. Long child (800px): `auto` 300 · `fit-content` `min(800, max(90, 300))` = 300 · `max-content` 800 (overflow). So `fit-content` equals `max-content` when content is small and equals the available space when content is large; `auto` always fills (block context).

</details>

---

## 14. Active recall (without looking)

1. Define min-content, max-content and fit-content sizes. Give the formula for `fit-content`.
2. Name three contexts where `width: auto` does *not* fill the parent.
3. Which of `min()`/`max()` is an upper bound? How is `clamp()` defined from them?
4. Three syntax rules for `calc()` that cause silent invalid declarations.
5. At which stage does `calc(50% - 10px)` become pixels?
6. Why does a fluid font-size need a `rem` term in its preferred value?
7. Give the linear-interpolation recipe: slope and intercept.
8. What does `env(safe-area-inset-bottom)` need to return a non-zero value on an iPhone? Why do we write a fallback *declaration*?
9. What is the difference between the `rem` unit and the `rem()` function?
10. Why can't you animate `width` from `0` to `fit-content` today? *(preview of L38)*
11. *(L04)* What is the computed value of `width: var(--w)` if `--w` is invalid for `width`?
12. *(L08)* What do `svh`, `lvh`, `dvh` represent?

*(Re-asked in Lesson 10 and Review R02.)*

---

## 15. Interview preparation

**Q1. What's the difference between `width: auto`, `fit-content`, `max-content` and `min-content`?**
*Model answer:* For a block in normal flow, `auto` stretches to the available space; `max-content` is the content's ideal single-line width (can overflow); `min-content` is the narrowest the content can be without overflow (longest unbreakable piece); `fit-content` is `min(max-content, max(min-content, available))`, so it hugs content but never exceeds the container (unless min-content does). In floats, abspos and inline-blocks, `auto` itself behaves like `fit-content`.

**Q2. How do you build a centered container with side gutters and a max width in one line?**
*Model answer:* `width: min(100% - 2rem, 70rem); margin-inline: auto;`. `min()` is the upper bound; the `100% - 2rem` arm provides gutters on small screens.

**Q3. Explain `clamp(1rem, 0.8rem + 1vw, 2rem)` and why it contains `rem`.**
*Model answer:* The preferred value grows linearly with the viewport; it is bounded below by `1rem` and above by `2rem`. The `rem` part (and rem bounds) means user font-size preferences still affect the result; a `vw`-only value would ignore them and can fail resize-text accessibility checks.

**Q4. What is the output of `max(100%, 600px)` on a 400px-wide container's `width`?**
*Model answer:* `600px`. `max()` is a lower bound. It overflows the container.

**Q5. How do you handle the iPhone notch and home indicator in CSS?**
*Model answer:* Set `viewport-fit=cover`, then use `env(safe-area-inset-*)` with a fallback, usually combined with `max()` or `calc()`, and write a prior plain declaration as a fallback. Test on real devices because exact behavior differs by browser and display mode.

**Q6. (Senior) Your team wants `font-size` tokens as `clamp()`. How do you make them safe?**
*Model answer:* Derive each token from two design points with the slope/intercept formula, express the intercept in `rem`, include `rem` bounds, keep MAX/MIN ratio modest, test at 200% zoom and with a larger default font size, document the viewport range, generate tokens with a script, and consider container-based variants for components (Lesson 31).

**Q7. (Senior) `figure { width: min-content }` collapses after a CSS reset adds `img { max-width: 100% }`. Why?**
*Model answer:* A percentage `max-width` on a replaced element makes it *compressible*: it contributes zero to the parent's min-content. The caption's longest word then sets the width. Fix by exempting the image in that context or setting an explicit width.

---

## 16. Key takeaways

- Three natural sizes: **min-content**, **max-content** and **available (stretch)**. `fit-content = min(max, max(min, available))`.
- `width: auto` is **context-dependent**: stretch for blocks, shrink-to-fit for floats, abspos, inline-blocks.
- `min()` = **upper bound**, `max()` = **lower bound**, `clamp(MIN, VAL, MAX)` = `max(MIN, min(VAL, MAX))`.
- `calc()` needs spaces around `+`/`−`; unitless `0` is a number; intrinsic keywords can't go inside it.
- Fixed and font-relative parts resolve at **computed** time; `%` parts at **layout**; `getComputedStyle().width` shows the used px.
- Fluid values: `slope = Δsize/Δviewport`, `intercept = S1 − slope×W1`; always include a `rem` term.
- `env()` is UA-defined and global; pair `env(safe-area-inset-*)` with `viewport-fit=cover`, a fallback value and a fallback declaration.
- `round()`, `mod()`, `rem()` are Baseline since 2024; verify newer functions (typed arithmetic, `fit-content()` on `width`) before relying on them.

---

## 17. References

- CSS Box Sizing Module Level 3 (intrinsic sizes, `fit-content`): <https://www.w3.org/TR/css-sizing-3/>
- CSS Values and Units Module Level 4 (math functions, constants): <https://www.w3.org/TR/css-values-4/>
- CSS Environment Variables Module Level 1: <https://www.w3.org/TR/css-env-1/> · editor's draft: <https://drafts.csswg.org/css-env/>
- MDN: `fit-content` keyword: <https://developer.mozilla.org/docs/Web/CSS/fit-content>
- MDN: `fit-content()` function: <https://developer.mozilla.org/en-US/docs/Web/CSS/fit-content_function>
- MDN: `env()`: <https://developer.mozilla.org/en-US/docs/Web/CSS/env> · Using environment variables: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_environment_variables/Using_environment_variables>
- MDN: calc constants (`e`, `pi`, `infinity`, `NaN`): <https://developer.mozilla.org/en-US/docs/Web/CSS/calc-constant>
- MDN: CSS values and units (function index): <https://developer.mozilla.org/en-us/docs/Web/CSS/CSS_values_and_units>
- web.dev: The CSS stepped value math functions are now in Baseline 2024: <https://web.dev/blog/css-stepped-value-functions>
- WebKit: Designing Websites for iPhone X: <https://webkit.org/blog/7929/designing-websites-for-iphone-x/>
- Chrome: Edge-to-edge (`viewport-fit=cover`): <https://developer.chrome.com/docs/css-ui/edge-to-edge>
- WebKit bug reports on safe-area behavior: <https://bugs.webkit.org/show_bug.cgi?id=190771>, <https://bugs.webkit.org/show_bug.cgi?id=236445>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/features/round-mod-rem>

---

*Say `next` for Lesson 10: Color, Color Spaces, and Gradients.*
{% endraw %}
