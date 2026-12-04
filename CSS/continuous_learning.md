---
layout: default
title: "Continuous Learning Notes"
---
{% raw %}

# Continuous Learning Notes

> This document **accumulates** across the whole course. Each lesson appends to it; nothing is replaced.
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md)

## Sections

1. [Essential concepts](#1-essential-concepts)
2. [Mental models](#2-mental-models)
3. [Rules worth remembering](#3-rules-worth-remembering)
4. [Common mistakes](#4-common-mistakes)
5. [Useful patterns](#5-useful-patterns)
6. [Important comparisons](#6-important-comparisons)
7. [Lessons learned from exercises](#7-lessons-learned-from-exercises)
8. [Retrieval queue (spaced repetition)](#8-retrieval-queue-spaced-repetition)

---

## 1. Essential concepts

### From Lesson 01 — How CSS Works
- **Ruleset** = selector list + declaration block. **Declaration** = property + value. **At-rule** = `@…` statement/block.
- CSS is **declarative and error-tolerant**: the parser follows fixed recovery rules instead of failing the whole stylesheet.
- A style sheet has an **origin**: user-agent, user, or author. The browser's default styles are just the lowest-priority origin.
- The browser builds a **CSSOM** from CSS the way it builds a **DOM** from HTML; style, layout, paint and composite then run on both.
- CSS enters a document through `<link>`, `<style>`, `style=""`, `@import`, constructed stylesheets (`adoptedStyleSheets`) and the CSSOM API.
- External stylesheets **block rendering** (and block later scripts), so delivery is a performance topic from day one.

### From Lesson 02 — The Cascade and Inheritance
- The **cascade** picks one **cascaded value** per element × property by sorting competing declarations.
- **Defaulting** applies only when no declaration wins: inherited property → parent's *computed* value; otherwise → initial value.
- **Inheritance** passes the *computed* value, not what you wrote.
- CSS-wide keywords: `inherit`, `initial`, `unset`, `revert`, `revert-layer` (detail in L04).
- `all` shorthand resets every property except `direction`, `unicode-bidi` and custom properties.

### From Lesson 03 — Specificity, Order, `!important`, Layers
- **Specificity** `(A,B,C)` measures how targeted a selector is; it only competes among declarations on the **same element and property**.
- **`!important`** is a jump to a different importance tier (compared before layers and specificity), not extra specificity.
- **Cascade layers** are named priority buckets; layer order is decided before specificity, so priority between groups of CSS can be explicit.

### From Lesson 04 — The Value Processing Model
- Six stages: **declared → cascaded → specified → computed → used → actual** (style stage → layout stage → paint stage).
- **Computed** = resolved as far as possible *without layout*; inheritance and animations/transitions operate on computed values.
- **Used** = layout finished the job (percentages, `auto`, flex/grid sizes). **Actual** = device adjustments (pixel snapping, font fallback).
- **Resolved value** (what `getComputedStyle` returns) = computed for most properties, used for layout-dependent ones on rendered elements.

### From Lesson 05 — Selectors I
- **Terminology:** simple selector → compound selector (same element) → complex selector (compounds + combinators) → selector list. The rightmost compound is the **subject**.
- Matching is **live** (re-evaluated when DOM/state changes) and conceptually evaluated right-to-left (implementation strategy).

### From Lesson 06 — Selectors II: Pseudo-classes and Pseudo-elements
- **Pseudo-class** (`:`) = a filter on real elements by state/position, specificity `(0,1,0)`. **Pseudo-element** (`::`) = a virtual part/generated box of an element, specificity `(0,0,1)`, last in the selector.
- The browser maintains interaction/form state (focus, validity, `:checked`) so CSS can react without JS mirroring it into classes.

### From Lesson 07 — Selectors III
- `:is()` / `:where()` group selectors (same matching); `:not(list)` negates; `:has(relative list)` relates (parent / previous-sibling / content-driven selection). Support: `:is/:where` since 2021; `:has()` Baseline since Dec 2023 (Chrome 105, Safari 15.4, Firefox 121).

### From Lesson 08 — Length Units and Viewport Units
- A unit = **reference + multiplier**; choosing a unit decides *what the size follows* (nothing, the user's font preference, the text, the parent, the viewport, or a container).
- Everything except `%`/`fr` computes to px at the computed stage; `%` resolves at layout; children inherit px.

### From Lesson 09 — Intrinsic Sizing Keywords and CSS Math Functions
- Every box has three natural inline sizes: **min-content** (longest unbreakable piece), **max-content** (everything on one line) and **available/stretch**. `fit-content = min(max-content, max(min-content, available))`.
- `width: auto` is **context-dependent**: stretch for normal-flow blocks (and grid items, stretched flex cross-size); shrink-to-fit (`fit-content`) for floats, abspos with auto insets, and inline-blocks.
- `calc()` evaluates typed arithmetic; `min()` = upper bound, `max()` = lower bound, `clamp(MIN, VAL, MAX) = max(MIN, min(VAL, MAX))` (MIN wins if MIN > MAX).
- `env()` = a **user-agent-defined, document-global** value (safe-area insets etc.), substituted like `var()`, with a fallback argument.
- `round()`, `mod()`, `rem()` are Baseline since May 2024; constants `e`, `pi`, `infinity`, `NaN` work only inside math functions.

### From Lesson 10 — Color, Color Spaces, and Gradients
- A color = **(space, coordinates, alpha)**; a **gamut** is the set a space/screen can show (sRGB ⊂ Display P3 ⊂ Rec.2020 ⊂ visible spectrum). Choose the *specification* space and, separately, the *interpolation* space.
- Device-oriented: `rgb`/`hsl`/`hwb`. Perceptual: `lab`/`lch`, `oklab`/`oklch` (`oklch(L C H)`: L 0–1, C ≈ 0–0.4, H angle). `color(<space> …)` accesses `display-p3`, `rec2020`, `xyz`, etc.
- Hex: `#abc` = `#aabbcc`; 4/8 digits carry alpha. Modern `rgb(r g b / a)` uses spaces and `/`; legacy commas can't use `/`.
- `color-mix(in <space>, c1 p1, c2 p2)`; relative color syntax `oklch(from <origin> calc(l - .06) c h / a)`; `light-dark(a, b)` + `color-scheme`; `currentColor`.
- Gradients are **`<image>`s** (no intrinsic size) built from color stops: `linear-gradient`, `radial-gradient`, `conic-gradient` and `repeating-*`; interpolation `in <space> [hue method]`.

### From Lesson 11 — The Box Model and Sizing
- Layout works on the **box tree**: content ⊂ padding ⊂ border ⊂ margin. `outline` and `box-shadow` don't take layout space; backgrounds extend under the border by default.
- `box-sizing` picks **which box** `width`/`height`/`min-*`/`max-*` measure (`content-box` default, `border-box` practical); it doesn't affect margins or `width: auto`; `padding-box` was removed.
- Block normal-flow equation: `margins + borders + paddings + width = containing block width`. `width: auto` solves for the width; equal `auto` margins center a definite-width box; **over-constrained (ltr) → `margin-right` is recomputed** (rtl → `margin-left`).
- Width resolution: tentative `width` → cap with `max-width` → raise with `min-width` (**min wins**); same for height.
- Percent `padding`/`margin` (all sides) and `width` → containing block **width**; percent `height` needs a **definite** containing-block height, else `auto`.
- A border needs `border-style` (initial `none` → computed width `0`); initial `border-width: medium`, `border-color: currentcolor`.
- Non-replaced inline boxes: no `width`/`height`, vertical margins ignored; use `inline-block`/`block`.
- Logical properties (`inline-size`, `block-size`, `margin-inline`, `padding-block`, `border-inline-start`, `inset-*`) map to physical sides via writing mode/direction; logical and physical longhands are the **same property** in the cascade.

### From Lesson 12 — Normal Flow, Formatting Contexts, Margin Collapsing
- `display` = **outer** type (role among siblings: block/inline) + **inner** type (how children are laid out: flow, flow-root, flex, grid…). `inline-block` = `inline flow-root`; `flex` = `block flex`; `flow-root` = `block flow-root`. Two-value syntax Baseline since 2023-07-21.
- A block container holds **only block-level** or **only inline-level** children; mixed content gets **anonymous boxes** (unstylable). Inline content flows into **line boxes** (each has an invisible **strut**: font + line-height of the container).
- **BFC**: block boxes stacked vertically, floats interact with it, independent of the outside. Created by root, floats, abspos, inline-block, table cells, `overflow` ≠ `visible/clip`, `display: flow-root`, `contain: layout/paint`, flex/grid items, multicol. Effects: **contains floats, excludes outside floats, stops margin collapsing with children**. Cleanest: `display: flow-root`.
- **Margin collapsing**: vertical, adjoining, in-flow, same BFC. Cases: adjacent siblings, parent/first child, parent/last child (needs `height: auto`), empty blocks (collapses through). Values: all positive → max; all negative → most negative; mixed → max positive + most negative. Applies even to zero margins. Never: floats, abspos, flex/grid items, BFC boundaries, horizontal margins, root element.
- `display: none` (no box, no space, not accessible) vs `visibility: hidden` (space kept, hidden, inert) vs `opacity: 0` (space kept, accessible, clickable) vs `display: contents` (no own box; children render; check a11y).

### From Lesson 13 — Overflow, Scroll Containers, Replaced Elements, Containing Blocks
- **Overflow** = content past the **padding edge**. `visible` (paints outside), `hidden` (clips; scroll container; programmatically scrollable; BFC), `clip` (clips; **not** a scroll container, no BFC, no scrolling at all), `scroll`/`auto` (scroll container + BFC). One axis non-visible → other `visible` computes to `auto` (`clip` → `hidden`).
- **Scrollable overflow** reaches only the *end* sides (right/bottom in LTR); top/left overflow is unreachable. Classic scrollbars take layout space (between border and padding); `scrollbar-gutter: stable` and `scrollbar-width` are Baseline newly available (Dec 2024).
- **Replaced elements** (img, video, canvas, iframe, svg…): intrinsic size/ratio; default 300×150 when none. `width`/`height` attributes → `aspect-ratio: auto w/h` hint (use with `height: auto`); `object-fit: fill|contain|cover|none|scale-down`, `object-position`.
- **Containing block**: static/relative/sticky → nearest block container's **content box**; `absolute` → nearest positioned or transform/filter/contain-creating ancestor's **padding box**, else the initial containing block; `fixed` → viewport unless such an ancestor intervenes. Percent width/left/padding on abspos refer to that padding box.
- Containing-block creators for abs/fixed: `transform`/`rotate`/`scale`/`translate`, `perspective`, `filter`, `backdrop-filter` ≠ `none`; `contain: layout|paint|strict|content`; `container-type` ≠ `normal`; `will-change` of those; `content-visibility: auto` (listed by MDN). Engines have per-property inconsistencies: test.
- An `overflow` ancestor clips only descendants whose containing block is at/inside it.

### From Lesson 14 — Fonts, Web Fonts, Variable Fonts
- **Family = request, face = file, glyph = result.** The browser picks a face **per character** (first family in the list that has the glyph); web fonts download **lazily**, only when rendered text needs them (a face with `unicode-range` loads only when a character in its range is used).
- **`@font-face`:** `font-family` is a *name you choose*; same-name rules form one family; declare weight/style/stretch (variable fonts: **ranges**, `300 800`, `75% 100%`); `src` is an ordered list with `format()`/`local()`; cross-origin fonts need CORS; `<link rel=preload as=font>` needs `crossorigin` even same-origin.
- **Loading timeline:** block period (invisible fallback) → swap period (visible fallback, swaps on arrival) → failure period. `font-display`: `auto | block | swap | fallback | optional` (`optional` = extremely small block, no swap). Durations are UA-defined; `font-display` is Baseline widely available (Jan 2020).
- **Layout-shift tools:** `size-adjust` (scales *all* metrics of a face; Baseline widely, Sept 2023), `ascent/descent/line-gap-override` (limited availability, not Safari when checked), `font-size-adjust` (x-height parity; Baseline newly, July 2024), plus preload, subsetting and self-hosting.
- **Variable fonts:** registered axes `wght`→`font-weight`, `wdth`→`font-stretch`, `slnt`→`font-style: oblique <angle>`, `ital`→`font-style: italic`, `opsz`→`font-optical-sizing`; custom axes are UPPERCASE and need `font-variation-settings`.
- **`font` shorthand** needs size **and** family and resets variant, variation, feature, optical-sizing, kerning and `font-size-adjust` (measured; `font-synthesis` was *not* reset in Chrome 153).
### From Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow
- **Line box = strut + every inline box**, each `line-height` tall and centered on the font's content area (half-leading, which can be negative). A bigger inline child grows the line only if its own line-height box is bigger (measured at 20px/1.5: plain 30, 40px span 60, span `line-height: 0` 30, span `line-height: 1` 43).
- **`line-height` values:** unitless = number inherited and recomputed per element; `%`/`em`/length = computed once and inherited as a length (parent 16px, child 32px: `1.5` → 48px, `150%`/`1.5em` → 24px); `normal` = font metrics (Open Sans 1.3618); `lh` unit = the element's computed line-height. The `font` shorthand resets it.
- **`white-space` = `white-space-collapse` + `text-wrap-mode`:** normal = collapse/wrap, nowrap = collapse/nowrap, pre = preserve/nowrap, pre-wrap = preserve/wrap, pre-line = preserve-breaks/wrap, break-spaces = break-spaces/wrap. `pre-wrap` trailing spaces hang; `break-spaces` spaces take room and wrap.
- **Break control by moment:** `white-space-collapse` (what survives) → `word-break`/`hyphens`/`<wbr>`/`&shy;` (where a break is allowed) → `text-wrap-*` (how breaks are chosen) → `overflow-wrap` (last resort) → `overflow`/`text-overflow`/`line-clamp` (what's left).
- **`overflow-wrap: anywhere` counts in min-content, `break-word` doesn't** (flex item with a URL in 240px: 546.63 vs 209.56). `word-break: break-all` breaks even when the word would fit on the next line; `word-break: break-word` is deprecated.
- **`text-wrap: balance`** evens lines but keeps the box width; limited to a few lines (Chrome 153 measured: effect up to 6 lines, none from 7). `pretty` avoids a short last line. `text-wrap` shorthand sets mode **and** style, so order with `white-space` matters.
- **Truncation:** single line = `overflow` + `nowrap` + `text-overflow`; multi-line = `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: n; overflow: hidden` (unprefixed `line-clamp` unsupported in Chrome 153). Clamped lines stay in the DOM (`scrollHeight` 181 vs `clientHeight` 60).
- **`hyphens: auto`** needs `lang` and a dictionary; it improves wraps but is no overflow guard (a 34-letter made-up word was not hyphenated). **`text-box: trim-both cap alphabetic`** trims to cap height (28.56px for 40px Open Sans); Baseline newly available since Firefox 154 (Aug 2026, web.dev).
### From Lesson 16 — Responsive Typography and Readability
- **Size the user sees = f(user default, available space) × zoom.** `rem`/`em`/`%` follow the default size; `vw`/`vi`/`cqi` follow space; `px` follows neither; zoom shrinks the CSS viewport, so `vw` sizes never grow (measured: `5vw` ×1.00 at 200% and 500%; `1rem` ×2 and ×5).
- **Fluid `clamp()` formula:** slope = (max − min)/(vMax − vMin); intercept = min − slope × vMin; `clamp(min, intercept + slope·100 vw, max)`. 16→20px over 320–1280px = `clamp(1rem, .9167rem + .4167vw, 1.25rem)` (measured 16 / 18 / 20 at 320 / 800 / 1280).
- **Zoom growth is computable:** `clamp(1rem, 1rem + .5vw, 1.25rem)` from 1200px → ×1.90 at 200%, ×4.30 at 500%; `clamp(1rem, .5rem + 2vw, 3rem)` → only ×1.25 at 200%, ×2.5 at 500%. Guideline: max ≤ ~2.5× min (web.dev, OddBird, Chrome guide); the real test is zoom.
- **User default survives only through `rem`:** root 32px → `18px` stays 18, `max(1em, 20px)` = 32, `clamp(1rem, 16px + .25vw, 1.25rem)` = 32 (floor only). Put rem in the preferred part too.
- **`cqi`** needs an ancestor with `container-type`; on the container itself it resolves against *its* ancestor/viewport (measured 100px, not 40px); `clamp(1rem, 4cqi, 2rem)` = 16/16/24/32 for containers 300/400/600/900.
- **`1ch` = width of "0"** (Open Sans 0.572em; `65ch` at 18px = 668.97px but ~76 characters per line of real text); calibrate. `pow()` works for type scales (`calc(1rem * pow(1.25, 3))` = 31.25px).
- **`text-size-adjust`** (limited availability) controls mobile text inflation; leave it alone on responsive pages. Blocking pinch zoom via viewport meta works against WCAG 1.4.4.
### From Lesson 17 — Backgrounds, Borders, Radius, Shadows
- **Background layers:** first listed on top; colour only in the **last** layer (`red, blue` invalid, measured); `background` shorthand resets every unlisted longhand (size `auto`, position `0% 0%`, repeat `repeat`, origin `padding-box`, clip `border-box`, measured). Defaults: **origin `padding-box`, clip `border-box`**, so backgrounds show through transparent/dashed borders.
- **Position/size:** percentage positions align the same point of image and area; `right 10px bottom 20px` computes to `calc(100% - 10px) calc(100% - 20px)`; `cover` crops, `contain` letterboxes. Decorative backgrounds only: no `alt`, not optimized by `next/image`.
- **Borders:** `border-style: none` forces width 0 (`border: 1px red` renders nothing); `thin`/`medium`/`thick` = 1/3/5px; widths snap to device pixels (DPR 1: 0.5→1, 1.5→1, 2.7→2). Gradient border = `linear-gradient(#fff,#fff) padding-box, linear-gradient(...) border-box` + transparent border.
- **Radius overlap scaling:** if adjacent radii exceed a side, all radii scale by `min(side/sum)`; so `80px` on 100×100 = `50px`, and `9999px`/`100vmax` make a pill (200×40 hit-tests identical to `20px`); `50%` on a non-square box is an ellipse (measured). Hit-testing follows the rounded shape. `corner-shape` is Chromium-only (139+) and needs a radius.
- **Shadows/outlines are ink:** no change to box size, no scrollable overflow (parent `scrollWidth` 200 = `clientWidth`), clipped by `overflow`/`clip-path`; outline leaves layout untouched (measured). Computed `box-shadow` form: `rgba(...) x y blur spread [inset]`.
- **`filter` (incl. `drop-shadow`) makes a containing block for `fixed` descendants** (child at 100,100 instead of 0,0; `box-shadow` doesn't; `transform` does). `drop-shadow` follows alpha, no spread/inset. Shadow on the same element as `clip-path` is clipped away (pixel-measured: 0 shadow pixels); put the filter on a wrapper.
- **`background-clip: text`:** ship `-webkit-background-clip` and unprefixed, guard with `@supports`, keep a solid colour fallback; `background-clip: border-area` is newer (Chrome 153 supports it; others unverified).
### From Lesson 18 — Opacity, Filters, Blend Modes, Masks, Clipping
- **Group model:** the element + descendants are painted as one group, then filter → clip-path → mask → opacity → blend with backdrop. Effects change painting, not layout (`blur(20px)` box still 100×100, no scrollable overflow; measured).
- **`opacity`:** group fade (overlap pixel (126,126,255)) vs per-child alpha ((127,63,191)); a child can't be more opaque than its parent; `opacity < 1` creates a stacking context (`1` doesn't). `opacity: 0` stays hit-testable; `visibility: hidden` isn't; `display: none` leaves layout.
- **`filter`:** applied left to right (`grayscale(1) sepia(1)` → (73,65,51), reversed → (90,90,90)); `≠ none` (even `grayscale(0)`) creates a stacking context and a containing block for `fixed` descendants; `none` resets. Blur cost scales with radius × area.
- **`backdrop-filter`:** Baseline 2024 newly (2024-09-16); needs a translucent element (blur measured: stripe edge → (108,108,108) vs sharp (255,255,255)); creates a stacking context; always provide an `@supports` fallback and contrast against worst-case content.
- **Blending:** `mix-blend-mode` blends within the stacking context and creates one; `isolation: isolate` contains it (yellow `multiply` over cyan: (0,255,0) directly, (255,255,0) isolated). `background-blend-mode` blends an element's own layers.
- **`mask-image`** = soft alpha (gradient/image/SVG), creates a stacking context, does **not** change hit-testing in Chrome 153 (masked-out area still clickable); unprefixed since Chrome 120 (Baseline 2023). **`clip-path`** = hard shape, hit-tests the shape, clips its own shadows, creates a stacking context; `shape()` Baseline newly since 2026-02-24 (web-features); `path()` uses fixed px.
- **Stacking-context triggers (all measured):** yes → `opacity<1`, `filter≠none`, `mask`, `clip-path`, `mix-blend-mode≠normal`, `isolation:isolate`, `backdrop-filter`, `transform≠none`, `will-change: opacity|filter`, `contain: paint`, `perspective`, `position`+`z-index≠auto`, `position: sticky`, flex item `z-index`; no → `opacity:1`, `filter:none`, `transform:none`, `mix-blend-mode:normal`, `position: relative` alone, `overflow: hidden`.

### From Lesson 19 — Positioning Schemes
- **Three questions per box:** in flow? offsets relative to what? what moves it on scroll? `static` ignores offsets and `z-index`; `relative` shifts visually and keeps its space (sibling stayed put); `absolute`/`fixed` leave flow (parent height 0); `sticky` stays in flow. Absolute/fixed/float blockify `display` (`inline` → `block`, `inline-flex` → `flex`); relative/sticky don't.
- **Absolute containing block** = padding box of the nearest ancestor that is positioned **or** has a CB-forming property; percentages use the padding box (240×140 → 50% = 120×70). **Fixed** = viewport unless an ancestor has `transform`/`translate`/`rotate`/`scale` (≠ none), `filter`, `backdrop-filter`, `perspective`, `will-change` naming those, `contain: layout|paint|content|strict`, or `content-visibility: auto` (measured). **Not** CBs: `opacity`, `isolation`, `mix-blend-mode`, `mask`, `clip-path`, `overflow`, `container-type`, `contain: size|style`, `will-change: opacity`.
- **Absolute sizing:** `left`+`right` stretch; `inset: 0` + size + `margin: auto` centers (150,775 in the test), without size it stretches; over-constrained → `left` wins in ltr, `right` in rtl; `top/left: 50%` centers the corner (needs `translate: -50% -50%`); margins add to insets; auto insets use the static position; `inset` shorthand follows margin's 1–4 value rules. Relative `top: 50%` is 0 in an auto-height parent, 100 in a 200px one.
- **Far-away CB traps:** an absolute child of a static `overflow: hidden` wrapper is not clipped (hit-testable); a static scroller doesn't scroll it (500 → 500, vs 500 → 400 with `position: relative`). Positive absolute/relative offsets extend scrollable overflow; negative ones don't.
- **Sticky = relative → pinned → pushed out by its parent.** Measured sweep (scroller 200, section 400, header 40): `top: 0` → 0,0,0,−40; `top: 20px` → 20,20,10,−40. Fails with no inset, `overflow: hidden/auto` ancestors (visible/`clip` are fine), `overflow-x: hidden` page wrappers (computes `overflow-y: auto`; fix `overflow-x: clip`), short parents, and stretched flex/grid items (`align-self: start`). `th` sticky works; Chrome pinned to the scroller's content edge when it had padding (Chrome 153 only).
- **Logical insets:** `inset-inline-start` → left in ltr, right in rtl; in `vertical-rl` block-start is right and inline-start is top; `vertical-lr` block-start is left.
- **Paint order basics:** positioned (z auto) above non-positioned; later positioned above earlier; `z-index` ignored on static; `z-index: -1` goes behind in-flow content (no SC between); floats above in-flow block backgrounds; `fixed` and `sticky` create stacking contexts, `relative`/`absolute` don't.
- **Anchor positioning:** `anchor-name`, `position-anchor`, `position-area: top`, `anchor()`, `position-try-fallbacks: flip-block` all work in Chrome 153 (tooltip 260,170 → flipped 260,50); Baseline newly available since Firefox 147 (Jan 2026); no anchor → no anchoring; accessibility wiring still manual.

### From Lesson 20 — Stacking Contexts and `z-index`
- **Paint order inside one context (back → front):** context root bg/borders → negative z → in-flow blocks → floats → inline content → positioned `auto`/`0` (DOM order) → positive z. Measured: float > block > negative box; inline-block > block; positioned > block; later of two positioned `auto`/`0` wins; `z-index: 1` beats a later `auto` (float vs inline-block order is from the standard, not measured).
- **`z-index` applies** to positioned boxes **and flex/grid items even when static** (measured); it is ignored on ordinary static blocks. Values: `auto` or integer; `1.5`/`1e3` rejected; Chrome 153 clamps to ±2147483647 (−2147483648).
- **`auto` vs `0` on a positioned box:** `auto` = no context; `0` = context (descendants sealed, box sorts in layer 6 by DOM order). A `z-index: 5` child of an `A z:0` loses to a later positioned `B`; with `A z:auto` the child wins.
- **Comparison rule:** find the nearest common context, compare the two direct children of it (layers, then z-index, then DOM order). A child `z:9999` inside a `z:1` context loses to a sibling context `z:2` (also with a `z:100` child); raising A to 3 or making it `auto` fixes it.
- **Creators (measured):** yes → `fixed`, `sticky`, positioned + `z-index≠auto` (incl. 0), flex/grid item + `z-index≠auto`, `opacity<1`, transform family (`transform`/`translate`/`rotate`/`scale`), `perspective`, `transform-style: preserve-3d`, `contain: layout|paint`, `will-change: transform|opacity|position`, `view-transition-name`, plus L18 effects. No → relative/absolute with `z:auto`, static+`z` (non-flex/grid), `overflow`, `flow-root`, `float`, `column-count`, `container-type`, `contain: style`, `will-change: z-index`, `content-visibility: auto`, `backface-visibility`, `offset-path`, `anchor-name`.
- **Negative z and the parent bg:** parent not a context → child goes behind the parent's background; parent a context (`z:0`/`isolation`) → above its bg, below its content (stack and pixel-counted: 5049 vs 2132 orange pixels).
- **Modal bug repro:** modal `z:9999` inside `card1 z:1` loses to `card2 z:2`; wins if card1 is `z:auto`; loses again with `opacity:.99`; wins when moved to `body`. A `z:2147483647` box loses to a modal `<dialog>` (top layer).
- **`isolation: isolate`** on a component root seals its z-index values (child `z:50` loses to a sibling `z:1` once the component is isolated).

### From Lesson 21 — Overlays and the Top Layer
- **Top layer** = an ordered list of elements painted above the whole stacking-context tree; `z-index` doesn't sort it (modal `z:-5` beat a `z:2147483647` box; `z:1` opened last beat `z:100`): **last entered is on top**. Top-layer elements escape ancestor `overflow`, `transform` containing blocks, `clip-path`, `opacity` and contexts (measured: modal 400×300 inside a 200×100 trap hit-testable at the far corner; a popover at `left:20; top:20` landed in viewport coordinates).
- **`<dialog>`:** `show()`/`open` = non-modal, **not** top layer (`position: absolute`, clipped by the trap, `:modal` false); `showModal()` = top layer, `position: fixed; inset: 0; margin: auto`, `:modal` true, rest inert (outside `focus()` leaves focus inside; first focusable inside gets focus), `::backdrop` (default `rgba(0,0,0,.1)`, fixed), Esc closes. `<form method="dialog">` closes with a return value.
- **`closedby`:** `closedBy` is `none` (closed/unset), `closerequest` (modal default), `any` (adds click-outside). Limited availability: Chrome/Edge 134, Firefox 141, no Safari in the data found. Fallback: compare click coordinates to the dialog rect.
- **`::backdrop`:** not a child; custom properties inherit from the originating element (measured `var(--bd)` → `rgb(255,0,0)`); clicks on it target the dialog.
- **Popover API:** `popover` (= `auto`), `manual`, (`hint` not measured); `popovertarget`, `showPopover()`, `:popover-open`; closed = `display: none`; open UA style `position: fixed; inset: 0; margin: auto; overflow: auto`; opening a sibling `auto` popover closes the other (`toggle` events); `manual` stays; always non-modal; Baseline newly available since 2025-01-27 (web.dev correction of the 2024 claim). A popover **inside** a modal opened later is on top and focusable; one outside the modal is inert.
- **Anchoring a popover:** reset `margin`/`inset`, then `position-anchor` + `position-area: bottom` → 410,140 for an anchor at 400,100 (100×40) with an 80×30 popover.
- **Animating exit:** need `@starting-style` (entry), `display` and `overlay` transitions with `allow-discrete`. Measured: opacity 0 at open → 1; after `close()` `display` stays `block`, `overlay: auto`, opacity fades (0.26 at ~120ms), then `none`/`none`; without `allow-discrete` `display` is `none` immediately. SSR-rendered `open` dialogs are non-modal.
### From Lesson 22 — Flexbox I: The Model
- **Container/items:** `flex` is block-level (filled 800 of 800), `inline-flex` shrink-to-fit (102 for 100 + borders). In-flow children become blockified items (`inline`→`block`, `inline-flex`→`flex`, `table` stays); `float` and `vertical-align` have no effect; text runs become **anonymous items** (gap applies around them); whitespace-only text isn't an item; absolute children aren't items; `display: contents` promotes grandchildren.
- **Axes:** main = `flex-direction` (`row` = inline axis), cross = perpendicular. `rtl` starts `row` at the right; `vertical-rl` makes `row` run top-to-bottom. `justify-*` = main, `align-*` = cross; no `justify-self` (ignored).
- **Free space** = container − items − gaps. `space-around` = half-space each side of every item (41.7/175/308.3), `space-evenly` = equal spaces (62.5/175/287.5). **Auto margins are resolved before `justify-content`**; with negative free space auto margins are 0 and `space-*` fall back to start, `center` overflows both sides (−75), `safe center` falls back to start.
- **Cross axis:** `stretch` only for `auto` cross size (margins subtracted, `max-*` caps, auto margins disable). Baselines: `baseline`/`first`/`last baseline` align text baselines. **`align-content` has no effect on a single-line container** (Chrome 153); `place-content: center` does not vertically center in flex.
- **Lines and gap:** `wrap-reverse` flips the cross axis (flex-start = bottom); each line is justified separately; `gap` is only between items/lines; `space-between` + `gap` still shrinks items when the minimum doesn't fit (33.3px); `%` gap resolves with a definite size (40px of 400), 0 in an auto-height column.
- **`order`:** visual only; Tab order stays DOM order; `reading-flow: flex-visual` (Chrome/Edge 137, not Firefox/Safari in the data found) makes Tab follow visual order.
- **Margins/sizes:** flex items' margins never collapse (20+30 → 50) or collapse through the container; absolute child with no insets uses the container's alignment as its static position; percent heights need a definite container height; auto-height column has no free space to center in.
- **Chrome 153 `visibility: collapse` on a flex item behaved like `hidden`** (kept its main size).
### From Lesson 23 — Flexbox II: The Flex Sizing Algorithm
- **`flex` shorthand (computed):** `1` → `1 1 0%`, `auto` → `1 1 auto`, `none` → `0 0 auto`, `initial` → `0 1 auto`, `0` → `0 1 0%`, `10px` → `1 1 10px`, `1 100px` → `1 1 100px`. **An omitted basis in the shorthand is `0%`**, so `flex-grow: 1` alone (basis `auto`) differs from `flex: 1`.
- **Base size:** `flex-basis` (≠ auto) → `width`/`height` → content (`content` keyword ignores `width`). Follows `box-sizing`. Percent basis against an indefinite container behaves as `content` (declared height ignored). **Hypothetical size** = base clamped by min/max; it picks grow vs shrink and breaks lines (an item `max-width: 100px` let three items fit on one line).
- **The loop:** sum of hypothetical < container → grow factors, else shrink. Freeze inflexible, distribute (`grow/Σgrow`; shrink weighted by `shrink × inner base`), clamp, freeze min violators if total violation > 0 or max violators if < 0, repeat. Measured: 166.7/233.3/100; 160/190 for grow .2+.3 (only 50% of free space used); 150/50, 120/80, 100/100 for shrink; 150/225/225 and 180/60/60 for frozen max/min; 150/150/100 leaves space unused. Inner weighting: A (border-box 200, padding 100) 166.7 vs B 133.3. A JS model of this matched Chrome on 300 random cases.
- **Automatic minimum size:** `min-width/height: auto` = min(definite size, min-content) for non-scroll containers, 0 for scroll containers (`hidden`/`auto`; **`clip` does not**; computed value still reads `auto`). Long word in a 100px container: default wide, `min-width:0` 100, `overflow:hidden/auto` 100, `clip` wide, `width:50px` 50, `width:500px` wide (not 500). Column: `min-height: auto` keeps a 300px child at 300 unless `overflow:auto` or `min-height:0`.
- **`flex: 1` isn't always equal** (103.9/192.1/104 with a nowrap long item); `auto` = content + equal share; `none`/`initial` = content widths. Ellipsis on the item itself works (150); on a child needs `min-width: 0` on the **item** (≈400 without, 150 with).
- **Order of consumption:** grow first, then auto margins, then `justify-content`. Wrapped lines flex independently (200/200/200/200/400). Auto-height column: `flex: 1 1 0` items collapse to 0; app shell `flex:1; min-height:0; overflow:auto` → 50/310/40, without → 0/2000/0.
- **Container intrinsic size:** nowrap min-content = sum of items' min-content, wrapped = largest, max-content = sum. **Images** stretch in a fixed-height row (100×50 → 400×200) unless `align-self`.
### From Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging
- **Five moves:** fixed + fluid (`flex: none` + `flex: 1; min-width: 0`), push (`margin-inline-start: auto`), pin (column + `margin-top: auto`), wrap (`flex-wrap` + `gap`), chain (`min-height: 0` on every flex ancestor of a scroller).
- **Measured patterns (Chrome 153):** navbar wraps to three lines at 200px (without `flex-wrap` it overflows); sticky footer: `main { flex: 1 }` pins the footer to the bottom of a short page; equal-height cards + `margin-top: auto` → equal footer bottoms; media text column 248 = 300 − 40 − 12 with ellipsis; `<input>` flex item overflows (~27px) without `min-width: 0`; wrapped `space-between` last row at 0 and 240 (grid: 0 and 120); sticky aside −300 when stretched vs 0 with `flex-start`; albatross: side by side at 700px, stacked at 500px; scroll chain `main` 260 vs 1000 without `min-height: 0` on `.body`.
- **Percent heights:** `height: 100%` in a flexed item works when the container's main size is definite (300 in a 300px column, 120 in a stretched row); in an auto-height column it falls back to auto.
- **Flex is the wrong tool** when columns must align across rows (second column at 85 vs 235 in flex rows, 133/133 in grid), for 2D shells, text flow, overlays.
- **Diagnosis ladder:** axes → items → free space → sizes (basis, minimums) → container definiteness → alignment. `flexAudit()` lists items overflowing their container's content edge with a guessed cause.
### From Lesson 25 — Grid I: Tracks, Lines, Placement
- **Vocabulary:** lines (numbered 1.. and -1..), tracks (between lines), cells, areas; gaps are not tracks. Explicit grid = `grid-template-*`; implicit tracks are created by items outside it and sized by `grid-auto-*` (default `auto`).
- **Two phases:** placement first, track sizing second; sizes never change placement.
- **`fr`** = share of what is left after fixed tracks **and gaps** (400px: `100px 1fr 2fr` → 100/100/200; `repeat(3,1fr)` + 20px gap → 120 each at x 0/140/280).
- **`1 / -1`** spans only the explicit grid (200 of 300 when a third implicit column existed). `2 / 1` swaps to `1 / 2`.
- **Auto-placement:** sparse cursor only moves forward (columns 3,2,1 → tops 0,20,40); `dense` backfills (0,0,0) and can reorder visually.
- **Item sizing:** stretch by default; `justify-*` works in grid; percentages resolve against the grid **area** (50% → 50 in a 100px track, 100 in a 200px track).
- **Positioned child** of a positioned grid uses its grid area as containing block; unpositioned grid → falls back to the ancestor. `rtl` starts tracks at the right.
- **Tab order** stays DOM order; `reading-flow: grid-rows | grid-columns | grid-order` measured in Chrome 153 only. Loose text becomes an anonymous grid item; floats are ignored. Avoid percentage `row-gap` (unexplained 4px result). Grid is Baseline Widely available since 2020-04-17.
### From Lesson 26 — Grid II: Track Sizing and Auto-Placement
- **Floor and ceiling:** every track is a (min, max) pair; floors first, then growth, then `fr`, then `auto` stretch. `1fr` = `minmax(auto, 1fr)`; **`minmax(0, 1fr)` is the safe column**.
- **Blowout (300px, `1fr 1fr`, 400px child):** tracks 400/0, `scrollWidth` 400; `minmax(0,1fr)` or `min-width:0` → 150/150. Children 50 and 250 → 50/250. `.25fr .25fr` in 400 → 100/100 (fr sum < 1 leaves space).
- **Intrinsic (floats 3×30px):** `min-content max-content auto` → 30/90/280. `fit-content(150px)`: 90 for 90 content, 150 for 300 content. `auto auto auto` with 50/150/0 content in 400 → 116.66/216.67/66.67 (equal share of extra space).
- **auto-fill vs auto-fit (400px, 2 items, `minmax(100px,1fr)`):** `100×4` vs `200 200 0 0`. Track count: width 399 → 3×133, 400 → 4×100. Card grid: `repeat(auto-fit, minmax(min(100%, W), 1fr))`; in a 150px container `min()` fits (150) while plain `minmax(200px,1fr)` overflows (200).
- **Implicit tracks:** `grid-auto-rows: minmax(40px, auto)` → 40 or 60 by content; `grid-auto-flow: column` with 2 rows → x 0,0,50,50,100. Spans: sparse puts item 3 at (200,20), `dense` at (200,0).
- **Distributing tracks:** `justify-content`/`align-content` values measured (center 100/200, end 200/300, between 0/300, around 50/250, evenly 66.7/233.3); `auto` tracks stretch only under `normal`/`stretch` (`center` collapsed an empty auto track to 0); `auto` rows stretched 100/100 in a 200px container. Percent tracks + gap overflow (scrollWidth 420).
### From Lesson 27 — Grid III: Areas, Alignment, Subgrid
- **Areas:** `grid-template-areas` strings = rows; names must form rectangles, `.` = empty. Non-rectangular → whole declaration invalid (computed `none`). Unknown `grid-area` name → implicit tracks (3 → 5 rows, item in a 0-size cell). Names create `-start/-end` lines (`m-start / m-end` = `grid-area: m`). Measured shell: `m` = 300×40 at (100,20).
- **Item alignment in a 200×40 cell, 50×10 item:** `place-items:center` → (75,15); `end end` → (150,30); `place-self: end center` → (75,30); `margin:auto` → (75,15); `margin-left:auto` → (150,0). `place-*` order is `<align> <justify>`. Auto margins beat alignment and stop stretch; explicit width/height stops stretch. Baseline aligns text baselines (smaller item moves down).
- **`place-content: center`** works on both axes in grid (tracks at x 100/200, y 80/100). `order:-1` moves an item first in auto-placement; Tab order stays DOM.
- **Nested grid vs subgrid** (parent `100 200 100`, gap 10): nested `repeat(3,1fr)` → x 0/143.33/286.66; `subgrid` → 0/110/320 (100/200/100). Subgrid gap 30 → widths 90/180/90. Computed value `subgrid [] [] [] []` (Chrome 153).
- **Subgrid rows for cards:** headers/bodies/footers 10/50/10 and 30/20/10 → parent rows 30/50/10, both bodies at y=30, height 90; without subgrid bodies at 10 and 30, height 70. Subgrid Baseline Widely available since 2026-03-15 (web-features explorer); first in Firefox 71, Safari 16, Chrome/Edge 117.
### From Lesson 28 — Flexbox vs Grid and Application Layouts
- **Flex is content-out, grid is layout-in:** the question is who has sizing authority. Framework (judgment): 2D/aligned lines → grid; layering → grid; single line with push/grow/shrink → flex; unsure → grid outside, flex inside.
- **Wrapped lines:** 5 items, 700px: flex `1 1 200px` → 233.33×3 then 350×2 (ragged); grid `auto-fit minmax(200px,1fr)` → 233.33 everywhere. Percentages: flex 50% = 150 (container); grid 50% = 50/100 (area).
- **Shell scrolling (300px, header 50):** `minmax(0,1fr)` + scroll main 250; `1fr` + scroll main 250 (scroll container minimum 0); `1fr` + non-scroll main 1500 (shell scrollHeight 1550); `1fr` + child scroller 1500; `minmax(0,1fr)` + child scroller 250.
- **Sticky aside:** stretched → top −200 after scrolling 200; `align-self:start; height:50px` → 0. **Layering:** `grid-area:1/1` children share a cell (container 85 = 80 + 5 margin). **12-col dashboard (1200, gap 20):** span 4 = 386.66, span 8 = 793.34, row span 2 = 220.
### From Lesson 29 — Responsive Principles and Media Queries
- **Media query = boolean question about the environment**, re-evaluated on change; adds **no specificity** (order decides ties). Container queries (L31) ask about a component's container instead.
- **Viewport meta (Chrome mobile emulation, 390px device):** none → `innerWidth` 980; `width=device-width` → 390; `width=600` → 600 (scale 0.65); `device-width, initial-scale=0.5` → 780. Never block zoom (`user-scalable=no`).
- **Boundaries at 599/600/601:** `min-width:600` F/T/T; `max-width:600` T/T/F (overlap at 600); `(width < 600px)` T/F/F; `(width >= 600px)` F/T/T; `max-width:599.98px` T/F/F. Range syntax: `(400px <= width <= 800px)`; support Chrome 104, Edge 104, Firefox 102, Safari 16.4 (web.dev).
- **Parsing:** no parentheses → `not all`; `(…) and not (…)` → `not all`; unknown feature → kept, false (and `not (foo)` also false); `or`, `not (…)`, comma lists valid. `matchMedia` cannot tell unsupported from non-matching.
- **`em`/`rem` in queries use the initial 16px**, not `html{font-size:20px}` (`(min-width:40em)` true at 700 = breakpoint 640). **Mobile-first** (500 → 1 col, 700 → 2, 1000 → 3).
- **Features measured:** orientation (600×600 → portrait); DPR 2: `2dppx` = `192dpi`, `3dppx` false; touch emulation: `hover: none`, `pointer: coarse`; `(prefers-reduced-motion)` bare = `reduce`; `prefers-color-scheme`, `forced-colors`, `prefers-contrast` respond to emulation. `prefers-reduced-motion` Baseline Widely available since Jan 2020 (MDN).
- **`matchMedia` `change` fires only on flips** (1000→700→900→950 on `(min-width:800px)`: 2 events). Viewport `width` includes a classic scrollbar (innerWidth 800, clientWidth 785). `mqReport()` audits media rules.
### From Lesson 30 — Fluid Layouts and Responsive Images
- **Fluid wrapper:** `width: min(100% - 2rem, 60rem); margin-inline: auto` → 288 / 568 / 960 / 960 wide at 320 / 600 / 1000 / 1400 (left edge 16 / 16 / 20 / 220). `max-width: 65ch` = 520px at 16px text. `clamp(1rem, 2.5vw, 2rem)` padding → 16 / 16 / 25 / 32. `aspect-ratio: 16/9` at 800 = 450 = the `padding-top: 56.25%` hack.
- **Image baseline:** in a 300px box an 800×400 image is 800×400 with no CSS, 300×150 with `max-width:100%; height:auto`, **300×400** with `max-width:100%` only (attributes present).
- **Reserved space:** `width=800 height=400` → computed `aspect-ratio: auto 800 / 400`, box 300×150 at `width:300px; height:auto`; CSS `aspect-ratio: 2/1` gives the same box. Layout shift (400ms-late image): no dimensions 0.0571, attributes 0, CSS aspect-ratio 0.
- **`srcset` with `w` + `sizes`:** slot width from `sizes`, then smallest candidate ≥ slot × DPR (else largest). 400/800/1600w with `100vw`: 390px → 400/800/1600w at DPR 1/2/3; 800px → 800w (DPR 1), 1600w (DPR 2). **`sizes` is a promise:** a 300px image with `100vw` or no `sizes` fetched 1600w; with `300px` fetched 400w. `x` descriptors at 400px: 400/800/1200px files at DPR 1/2/3. `sizes="auto"` (lazy) honoured in Chrome 153 only (support not researched).
- **`<picture>`:** first matching `<source>` wins (499 → fallback, 500/799 → medium, 800 → wide); unsupported `type` skipped. `object-fit` (400×200 into 200×200): `contain` letterboxes (white top/bottom), `cover` crops, `cover` + `object-position: left` shows only the left half, `none` shows the centre; the box never changes.
- **`loading="lazy"`:** requested at 700 and 1500px below a 700px viewport, not at 2500/3500/5000 (threshold not found); `display:none` lazy images never load. `image-set()` background: DPR 1 → 1x file, DPR 2 → 2x file. Avoid `data:` URIs in `srcset`. Support (reported): `srcset/sizes` Widely available 2019-09-27; `<picture>` Widely available; `loading=lazy` Newly available 2023-12-19; `object-fit` Chrome 32 / Edge 79 / Firefox 36 / Safari 10. `imgReport()` audits a page.
### From Lesson 31 — Container Queries and Adaptive Components
- **Container query = question to the parent box.** `container-type: inline-size` (or `size`) opts an ancestor in; `container: name / type` shorthand. `@container` styles **descendants only**: the container never matches its own query (measured). Nearest qualifying ancestor answers; a non-container ancestor is skipped; a named query (`@container outer (…)`) reaches past a nearer container. No container ancestor → never matches.
- **Boundaries:** 399/400/401 with `(width >= 400px)` and `(min-width: 400px)` → false/true/true. `em` in a container query is the **container's** font size (font 20px: `20em` = 400px threshold); in a media query it is the initial 16px (L29).
- **Units:** `10cqw`/`10cqi` of a 500px container = 50; `cqh`/`cqb` in an `inline-size` container fall back to a viewport length (70 at a 700px viewport); `size` container: `10cqh` of 300 = 30. No container: `cq` units behave like viewport units (100 at 1000px). Nested: nearest container (30 in a 300px inside 600px); a container's own `50cqw` refers to its ancestor (300). `clamp(1rem, 4cqi, 1.6rem)` = 16px in 300px, 24px in 600px.
- **Containment costs (Chrome 153):** inline-size container as flex item / inline-block / float / `auto` grid column → **width 0**; `size` container → height 0; child margins do not collapse through it; inline boxes and `display: contents` never match; no containing block for absolute/fixed (Chrome-only measurement).
- **Style queries:** `@container style(--v: compact)` matches descendants, not the element that sets the property; nearest ancestor's value wins; boolean `style(--on)` and range `style(--n > 5)` matched; `style(display: grid)` did **not** (Chrome 153). Every element is a style container by default (spec). Support: size queries Baseline Widely available since 2025-08-14 (Newly available Feb 2023); style queries Baseline Newly available since 2026-05-19 (Chrome 111, Edge 111, Firefox 151, Safari 18); scroll-state queries limited (Chrome/Edge 133+; `stuck: top` and `scrollable: top` measured). `cqReport()` audits containers and `@container` rules.
### From Lesson 32 — Architecture Methodologies
- **Architecture manages three CSS properties:** one global class namespace, specificity, and source order (which depends on bundling). Four levers: naming (BEM, SMACSS prefixes), flattening (single-class selectors), isolation (CSS Modules, emulated/native encapsulation), ordering (SMACSS categories, `@layer`).
- **Measured cascade facts (Chrome 153):** equal specificity → later rule wins and `class` attribute order is irrelevant; a BEM modifier placed **before** its element rule loses; `.card .title` (0,2,0) beats a later `.title--big`; two global `.title` rules collide (last wins); SMACSS `.card.is-open` beats a later `.card`; layered utilities beat a later or earlier components layer, but **any unlayered rule beats every layered utility** (even over a layered `#id`); `!important` flips layers (layered `!important` beats unlayered `!important`); emulated `.btn[_ngcontent-a]` is (0,2,0) and beats a global or layered single-class utility; `:where(.card) .title` is (0,1,0); `#id` beats ten classes.
- **Approaches in one line each:** BEM = naming convention (two dialects: canonical `_` modifier vs two-dash `--`). OOCSS = separate structure/skin and container/content (Sullivan, 2008–2009). SMACSS = base, layout, module, state, theme (Snook, 2011, archival site). Utility-first = single-purpose classes; Tailwind v4 emits `@layer theme, base, components, utilities` (reported). CSS Modules = local names by default, exported map, `:global`, `composes` (hashed names simulated, specificity unchanged). Angular: Emulated (default, `_ngcontent` attributes), ShadowDom, None.
- **Shadow root (measured):** outside selectors do not reach in; inherited properties and custom properties cross; `::part(x)` reaches; an outside `!important` does not beat an inner rule. `archReport()` audits specificity, layers, `!important`, duplicates (approximate). Comparison tables (team scaling, size, speed) are judgment, not measured.
### From Lesson 33 — `@layer`, Nesting, `@scope`, Managing Specificity
- **The ladder (normal declarations):** inline style → unlayered beats layered → later layer → specificity → scope proximity (only `@scope` rules) → source order. `!important` reverses the layer steps (earliest layer wins; layered beats unlayered). Inline normal beats unlayered/layered normal rules, but a stylesheet `!important` beats inline normal; inline `!important` beats unlayered `!important`.
- **Layers (measured):** order = declared order, or first mention if undeclared; reopening a layer does not move it; inside a layer specificity works normally; a later layer beats a heavier selector in an earlier layer; later sublayer wins, but rules directly in the parent layer beat its sublayers; each anonymous layer is distinct; `revert-layer` falls back to the layer below (also from an unlayered rule); `@import url() layer(legacy)` makes a plain later-layer `.btn` beat legacy `#nav .btn.primary`, and the same import without `layer()` makes legacy win.
- **Nesting (measured):** `.a { .b }`, `.a { p }` (relaxed), `&.b`, `.b &`, `&[attr]`, nested `@media`/`@container`/`@layer` all work; **`&__title` does not concatenate**; `.a { .b }` is (0,2,0); `&` behaves like `:is(list)`, so `.a, #nope { & .c }` is (1,1,0) even though only `.a` matches; declarations after a nested rule keep source order. Support: Baseline Newly available since 2023-12-11 (expected Widely 2026-06-11, current label not found); relaxed syntax Chrome 120 / Firefox 117 / Safari 17.2; layers Widely available since 2024-09-14.
- **`@scope` (measured):** bare selectors do not match the root; `:scope` is the root; `&` is the root; donut `to (.content)` excludes the hole; inline `<style>@scope { … }</style>` scopes to its parent; specificity beats proximity, proximity beats order, layers beat scope; the nearest root wins in nested themes whatever the order. Support: Baseline Newly available (explorer dates 2025-12-09 and 2025-12-12); Chrome/Edge 118, Firefox 146, Safari 26.2 (reported).
- **Legacy migration:** declare `@layer legacy, vendor, base, components, utilities;`, import old/third-party CSS with `layer()`, write new components higher, delete legacy rules as you migrate (steps are judgment). `layerReport()` audits layers, unlayered rules, nesting, scopes.
### From Lesson 34 — Custom Properties
- **Model:** an inherited, cascading, untyped string; `var()` pastes it at computed-value time, per element, after the cascade has chosen the declaration.
- **Scope/cascade (measured):** inherits; nearer declaration overrides; siblings do not see it; names are case-sensitive; specificity, layers and `!important` decide which declaration of `--c` wins; `--c: unset` inherits; `all: unset` does not reset custom properties.
- **Fallbacks (measured):** cover only a *missing* (guaranteed-invalid) variable: undeclared, `initial`, or in a cycle. Everything after the first comma is the fallback (`1px 2px`, `serif, monospace`); fallbacks nest. `--pad: banana` with `var(--pad, 4px)` gives 0px.
- **IACVT (measured):** padding → 0px; inherited `color` → parent's colour; the earlier declaration is not used. An empty `--c: ;` is valid (no fallback, pastes as nothing).
- **Resolution place (measured):** `--a: var(--b)` is resolved on the declaring element; unregistered `--s: 2em` stays text and is resolved where used (40px on a 20px-font element, declared at 10px).
- **Cannot use `var()`:** media query values, selectors, property names, whole declarations, inside `url()`. Works in `calc()`, shorthands and whole `url(...)` values.
- **JS:** `setProperty` trims, `getPropertyValue` reads (case-sensitive), `el.style['--x']` is `undefined`, setting on an ancestor restyles descendants, removing falls to IACVT. `tokenReport()` lists declared/used/undeclared/unused. Support: Widely available since 2019-10-05. Animation of variables not measured (L35).
### From Lesson 35 — `@property`, Tokens, Theming, Dark Mode
- **Model:** registered = typed, validated at declaration, resolved where declared, animatable; unregistered = text resolved where used. A theme is a scope that overrides values; the used colour scheme is one more inherited input.
- **Registration (measured):** `<length>` `2em` → `20px` where declared (unregistered `2em` → 40px at the user). Invalid value acts like `unset`: `inherits:true` takes the parent's value, `inherits:false` takes `initial-value`; `inherits:false` also hides the parent's value. `calc(1 + 2)` → `3`; `<color>` → `rgb()`; `10%` is not a `<length>`.
- **Ignored registrations (measured):** non-universal syntax without `initial-value`; relative `initial-value` (`2em`); no `syntax`; `@property` inside a shadow root. Last duplicate wins. `CSS.registerProperty`: duplicate → `InvalidModificationError`; missing/relative initial or bad name → `SyntaxError`.
- **Animation (measured):** registered `<number>` 0→10 is 2.5 at 250 ms and 4 at 400 ms; unregistered stays 0 until 500 ms then 10. Transition on a registered `<angle>` runs (50deg at 500 ms); on an unregistered property no transition is created.
- **Colour scheme (measured, Chrome):** `light-dark(a,b)` gives `b` only with `color-scheme: light dark` (browser dark) or `dark`; `normal` always gives `a`; `only light` gives `a`; a nested `color-scheme: dark` scope forces `b`. `color-scheme: dark` changes default text (white), `Canvas` (rgb 18,18,18) and `CanvasText`. `light-dark(1px,2px)` was invalid. `light-dark()` in an unregistered variable resolves at the use site; registered `<color>` at the declaring element.
- **Token pitfall (measured):** `.root{--b:blue;--a:var(--b)} .dark{--b:red}` leaves `--a` blue inside `.dark`; fix by redeclaring `--a` where `--b` changes (`.root,.dark{--a:var(--b)}`).
- **Support (reported):** `@property` Newly available since 2024-07-09; `light-dark()` Newly available since 2024-05-13 (Widely label after mid-Nov 2026 unconfirmed); `color-scheme` Widely since 2024-08-03; `prefers-color-scheme` Widely since 2022-07-15. `propertyReport()` audits registrations.
### From Lesson 36 — Transforms and Transitions
- **Model:** a transform is a matrix applied at paint time around an origin; a transition is a timeline created when a computed value changes between two style recalculations.
- **Transforms (measured):** layout, `offsetWidth` and siblings do not change (a `100×50` box with `translate(30,20) scale(2)` paints at `[-20,-5,200,100]`); scrollable overflow grows for positive translation (`scrollWidth` 250) but not negative (100). Order matters (`translate(100px) rotate(90deg)` → centre (210,110); reversed → (110,210)). Computed value is a matrix; `translateX(50%)` uses the element's own width. Origin default `50px 25px`; `rotate(90deg)` on 100×50 → `[25,-25,50,100]`, top left → `[-50,0,50,100]`. Non-replaced inline elements are not transformed; inline-block is.
- **Individual properties (measured):** `scale:2; transform:scale(3)` = 6× (600px); computed `transform` excludes `scale`; fixed order translate, rotate, scale, transform whatever the written order; they transition independently (`transition: rotate` ran only `rotate`).
- **Containing block:** a transformed ancestor contains `position: fixed` children (10px from the ancestor).
- **3D (measured):** `rotateY(45deg)` 100×100: 70.71 wide without perspective, 72.99×121.47 with `perspective(200px)`; `perspective` on the parent works, on a grandparent does nothing. `preserve-3d`: nearer sibling on top (k1) vs DOM order when flat (k2); `overflow: hidden` or `opacity: .99` on the parent flattens it (computed value still `preserve-3d`). `backface-visibility: hidden` also changes which element is hit.
- **Transitions (measured):** shorthand order property/duration/easing/delay; a short duration list repeats; `all` includes everything animatable. Values at 250/500 ms of 0→100px over 1 s: linear 25/50, ease 40.85/80.24, ease-in 9.35/31.54, ease-out 37.81/68.46, ease-in-out 12.92/50, `cubic-bezier(.5,-1,.5,2)` −18.23/50, `linear(0,1.2,1)` 60/120.
- **Start and stop (measured):** no transition on a new element, from `auto`, or from `display:none`; two values set in one task give one transition from the old value; negative delay starts partway; reversing at 400 of 1000 ms gives a 400 ms transition from 40px; `display:none` or `transition:none` mid-way gives `transitioncancel`, no `transitionend`. `allow-discrete` block→none keeps `display:block` to the end; `interpolate-size: allow-keywords` lets `height: 0 → auto` run (Chrome only measured; support not researched).
- **Transform lists:** matched function lists interpolate per function (`rotate(0)`→`rotate(360deg)` passes 180°); `none` is identity; mismatched lists interpolate as matrices (a 360° turn collapses to identity). `motionReport()` audits transitions.
- **Support (reported):** `transform` Widely since September 2015 (MDN); 3D transforms Widely since 2024-09-14; individual properties shipped in Chrome 104 (Baseline label not retrieved); `linear()` Newly available since 2023-12-11 (Widely label after 2026-06-11 unconfirmed). Performance of animated properties not measured.
### From Lesson 37 — Keyframe Animations and Motion Design
- **Model:** `@keyframes` is a named function from progress to values; `animation-*` attaches it and gives it a clock; while running it sits above normal declarations and inline style (only `!important` beats it).
- **Keyframes (measured):** an omitted `from`/`to` uses the underlying value (base 50px, only `to 100px`: 50, 75, then 50 after the end); a property missing from a middle keyframe interpolates between the keyframes that have it; duplicate names: the later wins and they do not merge; layers apply to `@keyframes` (later layer wins even if written first; unlayered beats layered).
- **Time (measured):** easing applies per keyframe interval (`0→100→0` with `ease-in-out`: 12.92 at 125 ms, not 25) and can be overridden inside a keyframe; `steps(4)`: 0, 0, 25, 50, 75 at 0, 249, 250, 500, 999 ms; negative delay starts part-way; `alternate`, `reverse`, `alternate-reverse` and fractional counts (1.5 with `forwards` ends at 50).
- **Fill (measured, base 20px, delay 1 s):** before/during/after: `none` 20/50/20, `forwards` 20/50/100, `backwards` 0/50/20, `both` 0/50/100. Without `backwards`, a delayed fade-in is visible during the delay, then jumps to 0 (the flash); stagger with `animation-delay: calc(var(--i) * 100ms)` works and needs `both`.
- **Several animations (measured):** later in the list wins on one property; two `transform` animations replace each other (`matrix(1, 0, 0, 1, 0, 50)`), `translate` + `rotate` animations combine; `animation-composition: add` on base 40px: 90 vs 50 for `replace`; two rotate animations `replace, add`: 75° vs 25°.
- **Life cycle (measured):** changing `animation-duration` keeps the `CSSAnimation` and its time; changing `animation-name` creates a new one; events `animationstart:0`, `animationiteration:60`, `animationend:120` for 60 ms × 2; `display:none` fires `animationcancel`, not `animationend`.
- **Reduced motion (measured with emulation):** the bare query equals `reduce`; an infinite animation with no override still runs (1 animation); `animation: none` inside the query gives 0. `animationReport()` audits keyframes, layout properties, infinite animations without a reduced-motion override, delays without `backwards`, undefined names.
- **Support (reported):** CSS animations Widely since 2018-03-30; `animation-composition` Newly since 2023-07-04, listed as Widely in the explorer's January 2026 notes (Safari not retrieved); Web Animations Widely since 2023-03-16; `prefers-reduced-motion` Widely since 2022-07-15; `animation-timeline` limited (L38).
### From Lesson 38 — Scroll-Driven Animations and View Transitions
- **Model:** an animation always has a timeline: the document clock, a scroll position, or (for view transitions) a browser-made animation between a before snapshot and the live after state; `@starting-style` supplies the missing before-change style.
- **`scroll()` (measured):** progress follows scroll, not the 1 s duration (0, 25, 50, 100 at 0/25/50/100% of the range; `ScrollTimeline`); `scroll(self inline)` and a named `scroll-timeline: --t block` work; `animation-timeline` written before the `animation` shorthand is reset to `auto` (`DocumentTimeline`); "nearest" follows the containing-block chain (a static scroller with an absolute child resolves to the root scroller); a scroller that cannot scroll gives no timeline time and the base value.
- **`view()` (measured):** 50px subject at 300px in a 100px scroller: cover 200–350 (16.7 at 225, 50 at 275); entry 200–250, contain 250–300, exit 300–350; lengths in `animation-range` count from the start of the cover range (`100px 200px`: 0, 50, 100 at 300, 350, 400); `25% 75%` starts at 237.5; without fill the effect applies only inside the range; a named view timeline reaches a sibling only with `timeline-scope` on a common ancestor.
- **Reduced motion (measured):** an unmodified scroll-driven animation still ran under emulated reduce; `animation: none` in the query removes it.
- **`@starting-style` (measured):** a new element gets a `CSSTransition` (0.5 at 500 ms) with `@starting-style { .e { opacity: 0 } }` or the nested form, none without; works from `display: none`; later changes use ordinary transitions.
- **`allow-discrete` (measured):** exit with `display 1s linear allow-discrete`: display `block` until the end (opacity 0.5 at 500 ms), then `none`; without it display flips at once and nothing transitions; `all … allow-discrete` works; `transition-behavior` before the shorthand is reset to `normal`; modal dialog: entry transitions opacity, `close()` starts display, opacity and overlay transitions.
- **View transitions (measured):** order call returns, update callback, `updateCallbackDone`, `ready`, `finished`; pseudo-element tree group/old/new for `root` and each named element, default 250 ms; `::view-transition-group(*) { animation-duration: 2s }` works; duplicate names: `ready` rejects with `InvalidStateError`, update runs, `finished` resolves; `skipTransition()`: `AbortError`; throwing callback rejects all three; types and `:active-view-transition-type()` in Chrome; `animation: none` on the three pseudo selectors leaves no animations (one `animation: none` on the group alone also did; not explained); cross-document needs `@view-transition { navigation: auto }` in both pages (`pagereveal` has `viewTransition`; one run).
- **Support (reported, 2026-11-25):** scroll-driven animations Newly available since 2026-10-27 (Chrome/Edge 115, Firefox 159, Safari 26; older snapshots said limited); same-document view transitions Newly since 2025-10-14; `@starting-style` and `allow-discrete` Newly since 2024-08-06; types, cross-document, `overlay` status not retrieved. `scrollMotionReport()` audits unguarded timelines, shorthand order, `display` transitions without `allow-discrete`, `@starting-style` count and reduced-motion overrides.
### From Lesson 39 — Generated Content and Interaction States
- **Model:** pseudo-elements are boxes the browser makes (in layout, painting, hit testing and the accessible name, not in the DOM); pseudo-classes are states it tracks; hit testing, focus and the accessibility tree are three separate questions.
- **`::before`/`::after` (measured):** a box exists only when `content` is not `none`/`normal` (`content:""` + `display:block` in a 300px box: 300px; otherwise `auto`); computed missing content is `none`; not a child node, not in `textContent`, `innerText` or the selection; inline by default; no box on `<img>` or `<input>` (the two tested); `attr()` resolves in the computed value, `counter()` does not; alt-text form kept as `"★" / "New:"`; `counters(n, ".")` prints `2.1` in a nested list.
- **Accessible names (Chrome tree):** `::before "★ "` + `Save` → `★ Save`; `/ ""` → `Save`; `/ "New:"` → `New: Save`; icon-only `"✖" / "Close"` → `Close`, without alt `✖`; an always-present `::after attr(data-tip)` → `?Help text`.
- **`::marker` / `::selection` (pixels):** marker colour, font-size and `content` apply, background does not; selection background and colour apply and the layout does not change.
- **Focus (real input):** click a button: `:focus` yes, `:focus-visible` no (outline `none`); Tab: both (outline `auto` 1px); click text input: both; click `div[tabindex]` or a link: `:focus` only; script `focus()` after a mouse click still matched `:focus-visible` (heuristic). `:focus-within` and `:has(:focus)` follow focus into descendants and never match `:focus` on the wrapper; `:has(:focus-visible)` matched after Tab and not after a click; `outline: none` leaves no indicator.
- **`pointer-events` (measured):** `none` is skipped by `elementFromPoint` and inherited, an `auto` child is hit; the element still takes `focus()`, `click()` and keyboard Enter and is not disabled; `:hover` does not match.
- **Tooltips:** a tooltip `::after` is part of its element for hit testing unless `pointer-events: none`; CSS tooltip: opacity 0 idle, 1 on hover and keyboard focus; `popover="hint"` leaves an open auto popover open, another auto popover closes it; interest invokers (`interestfor`, `interest-delay`) exist in Chrome 153: about 0.5 s to show on hover or focus, about 0.25 s to hide (one polled run).
- **Support (reported):** `content` Widely since 2015; alt text Newly since 2024-07-09; `:focus-visible` Widely since 2024-09-14; `::marker` explorer says limited availability (Safari) while a 2020 blink-dev post says Firefox and Safari shipped it (unresolved); interest invokers status not retrieved. `statesReport()` audits removed outlines, hover without `:focus-visible` twin, icon content without alt, `pointer-events: none` on interactive selectors.
### From Lesson 40 — Styling Form Controls
- **Model:** a control is a native widget with a skin switch (`appearance`); state pseudo-classes read its state; `:invalid` is current validity and `:user-invalid` adds "the user interacted". Anything you hide or un-skin you must rebuild (size, ring, states, forced colours).
- **UA defaults (Chrome 153, Linux probe):** controls compute `appearance: auto` (a `div` computes `none`); font is not inherited (`Arial 13.3333px`; textarea `monospace`); `box-sizing` is `content-box` on text input and textarea, `border-box` on select, button and checkbox; textarea `resize` is `both`. Reset: `font: inherit` and one `box-sizing`.
- **`appearance: none` (measured):** a checkbox with no size computes `0px` by `0px`; with `width` and `height` it is that size; label click, `:checked`, focus and `disabled` still work; a `::before` with `display:block` has a used width. A range thumb needs `appearance: none` on the input as well as the thumb (0 red pixels without it, 281 with); `::slider-thumb` does not parse in Chrome 153.
- **`accent-color`:** inherited, default `auto`, a bogus value does not parse; tints checkbox, radio, range and progress (15 129 near-red pixels with `rgb(200,0,0)`, 0 near the default blue); support snapshots conflict for Safari (unresolved).
- **State selectors (measured):** checked + indeterminate checkbox matches `:indeterminate` and not `:checked`; `indeterminate` is a script property cleared by a click; `:placeholder-shown` false once a value is set; `:read-only` also matches a `div`; `label:has(:checked)` follows the control.
- **Validation (page and real input):** at load `:invalid` yes, `:user-invalid` no; script `value`, `input`/`change` events and `blur()` do not trigger `:user-invalid`; `requestSubmit()` does; real typing does not while focused, leaving a changed field does; focus then blur without typing does not; a required select returning to empty via ArrowUp matched; fixing the value gives `:user-valid`.
- **Custom controls:** keep the real input; Tab matches `:focus-visible` on an `appearance: none` checkbox, a mouse click does not; `role="switch"` gives accessibility role `switch`; native `<input type="checkbox" switch>` was still a 13px `checkbox` in Chrome 153; a hex-only state change was invisible under emulated forced colours (identical colour counts), system colours differed.
- **`field-sizing` and `base-select`:** `content` grows an input and textarea with their value and `max-width` clamps it; `appearance: base-select` on the select and `::picker(select)`; plain select keeps one width, base-select follows the selected option; `<selectedcontent>` mirrors the selected option with its markup. Support (reported): `field-sizing` Newly since June 2026; `base-select` Chrome/Edge 135+, Safari 27.0, Firefox off (AWS Builder, 2026-09-22); `:user-invalid` Newly since late 2023. `controlsReport()` audits hidden native controls, missing focus ring or size on `appearance: none`, `:invalid` styling and a missing font reset.

### From Lesson 41 — Intrinsic vs Extrinsic Sizing and Percentage Resolution
- **Model:** sizing is a two-pass negotiation: first content-based questions (intrinsic: min-content, max-content, children's contributions), then context-based answers (extrinsic). A percentage is a promise about the second pass, so in the first pass it cannot be honoured.
- **Contributions (measured):** a child contributes its margin box (100px child with 10px padding, 2px border, 5px margin: parent 134 in content-box). Parents of 100, 150 and 80px children: block 150/150 (min/max); flex row `nowrap` 330/330; flex `wrap` 150/330; flex column 150/150; grid column flow 330/330; one-column grid 150/150; inline-blocks and floats 150/330.
- **Cyclic percentages:** `width: 50%` in a `max-content` parent: parent is text-wide, child half of it; `padding-inline: 10%` and `margin-inline: 10%` add nothing to the parent, so the text wraps afterwards; `min-width: 50%` does not widen and `max-width: 50%` does not narrow the parent. Spec (reported): preferred sizes treated as `auto`, margins, padding and min sizes against zero; engines reported to diverge on min sizes.
- **Compressible replaced:** a 300px image: floats are 300 whatever its percentages; in a `min-content` parent plain 300, `max-width: 100%` or `width: 100%` gives 0; `width: 50%` in a float resolves to 150.
- **Percentage heights (definite size):** parent `height: 200px` → 100; auto, `min-height` only or `max-height` only → auto; absolute with `top` and `bottom` → 150 of 300; only `top` → auto; stretched flex item in a 200px row → 100; stretched to a 100px sibling in an auto row → 50; auto-height column with `flex: 1` → auto; 100px grid row → 50. `min-height: 50%` in auto parent behaves as 0, `max-height: 50%` as none; percentage padding refers to width (10% of 400 = 40). `html, body { height: 100% }` gives the viewport, `body` alone does not; `min-height: 100vh` is not a reference. No doctype (`BackCompat`): `height: 50%` in an auto parent resolved against the viewport (150 of 300).
- **`stretch`:** in a 300px parent with 10px side margins `width: 100%` is 300 (margin box overflows), `stretch` and `-webkit-fill-available` 280, with padding and border still a 280 border box; `height: stretch` 178 vs `100%` 198 (200px parent, 1px padding, 10px margins). `width: fit-content(100px)` does not parse in Chrome 153.
- **Containment and keywords in math:** `contain: size` height 0; `contain-intrinsic-size: 200px 100px` gives height 100 on a block and 80 by 40 as an inline-block; `auto 300px` without `content-visibility` acts as 300; `content-visibility: auto` off-screen used 300 and 50 once visible (remembered `auto` size not reproduced). `calc-size(max-content, size + 20px)` = max-content + 20; `interpolate-size: allow-keywords` starts a transition to `height: auto`, `numeric-only` jumps.
- **Support (reported):** `stretch` limited (explorer), prefixed `-webkit-fill-available` long shipped in Blink and WebKit, Firefox intent 2025-09; `contain-intrinsic-size` Widely since 2023-09 (MDN); `calc-size()`/`interpolate-size` Chrome and Edge 129 only. `sizingReport()` audits percentage widths with padding and no border-box reset, prefixed fill with no `stretch`, `fit-content()` function and `body` height without `html`.

### From Lesson 42 — Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding
- **Model:** `aspect-ratio` provides a missing dimension and is a preference, not a constraint; `object-fit` is a frame inside a fixed box; snapping aligns each snap area (border box plus `scroll-margin`) to the snapport (scrollport minus `scroll-padding`).
- **`aspect-ratio` (measured):** width 320 at 16/9 → 180; height 100 at 2 → width 200; width 320 plus height 100 → ratio ignored. A 100px-wide ratio-1 box with a 150px child grows to 150; `min-height: 0` or `overflow: hidden` keeps 100. A ratio child with height 100 and ratio 2 gives a parent 200 max-content, min-content and float width.
- **Images:** `width="300" height="100"` computes `aspect-ratio: auto 300 / 100`; CSS `width: 150px` alone gives 150 × 100 (the attribute height still applies), with `height: auto` 150 × 50. A 2:1 image at 160 wide: `16 / 9` gives 90, `auto 16 / 9` gives 80, no data with `auto 16 / 9` gives 90.
- **Stretch with a ratio (measured only):** flex row 400 × 300 with a ratio-1 item → 300 × 300; ratio-1 item in a 200-wide, 300-tall grid → 300 × 300 (wider than the grid; mechanism not established).
- **`object-fit`:** the box stays put; pixel counts (outside the page) for a 300 × 100 red/blue picture in 200 × 200: `fill` 20,000/20,000; `contain` ≈6,600 each, 26,800 empty; `cover` centred 20,000 each; `cover` `left top` 40,000 red; `none` centred 10,000 each with 20,000 empty.
- **Scroll padding and margin:** with `scrollIntoView()` and no snapping: padding 40 → 40; margin 10 → 10; both → 50; `10%` of a 300px port → 30. Fragment jump under a 60px sticky header: 0 with nothing, 60 with `html { scroll-padding-top: 60px }` or `section { scroll-margin-top: 60px }`.
- **Snapping:** five 300px items, jumps to 430, 100, 150, 550: `mandatory` → 300, 0, 0, 600; `proximity` → 430, 0, 150, 600 (threshold is the browser's); `none` unchanged. 120px items in a 300px port: start 120/240/360, center 150/270/390, end 60/300/420. `scroll-padding-left: 50px` → positions `200k − 50`, with `scroll-margin-left: 20px` → 330. A 700px snap area in a 300px port is free inside its covering range (rests at 100, 300, 400, 700, 900 for jumps to 100, 300, 500, 650, 900).
- **Events and start position:** programmatic scroll to 430 fired `scrollsnapchanging` (i1), `scrollsnapchange` (i1), `scrollend`; `scroll-initial-target: nearest` on item 3 started at 900.
- **Scrollbars (15px classic):** clientWidth 200 fits, 185 overflowing, 185 with `scrollbar-gutter: stable`, 170 with `both-edges`, 190 with `scrollbar-width: thin`, 200 with `none`. An end-aligned snap in a 300px port rests at 115 with a 15px horizontal scrollbar, 100 without. Overlay scrollbars make these zero.
- **Not reproduced:** `scroll-snap-stop: always` made no difference to arrow keys (100, 200) or an 800px synthetic wheel (800).
- **Support (reported):** `aspect-ratio` Widely available (Chrome 88, Firefox 89, Safari 15); `scroll-padding` and `scroll-margin` Widely available; `scrollbar-gutter` and `scrollbar-width` Newly available 2024-12-11; `scrollbar-color` Newly available 2025-12-12; snap events Chrome and Edge 129 only; `scroll-initial-target` Chrome and Edge 133 only. `mediaScrollReport()` audits the padding hack, images without dimensions, snap type without align, mandatory axes, sticky headers without `scroll-padding`/`scroll-margin`, and smooth scroll without a reduced-motion rule.
### From Lesson 43 — Logical Properties, Writing Modes, i18n, Multi-column
- **Model:** a box has an inline axis and a block axis; `writing-mode` points them, `direction` flips the inline one, logical properties name axes instead of sides, and multicol columns are laid out along the inline axis.
- **Mapping (measured, `margin-inline-start` / `margin-block-start`):** `horizontal-tb` ltr left/top; rtl right/top; `vertical-rl` ltr top/right; `vertical-rl` rtl bottom/right; `vertical-lr` top/left; `sideways-rl` top/right; `sideways-lr` bottom/left. Insets and `border-start-start-radius` follow the same side; `inline-size` is the height in every vertical or sideways mode.
- **Cascade and shorthands:** `margin-left` and `margin-inline-start` are one property in ltr (later declaration wins); shorthands list start then end (`margin-inline: 1px 2px` in rtl: right 1, left 2).
- **Percentages:** padding and margin percentages use the containing block's inline size: 400 × 200 box gives 40/40/20 horizontal and 20/20/10 in `vertical-rl`; `inline-size: 50%` and `block-size: 25%` in vertical-rl give 100 and 100.
- **Direction-following layout:** in rtl `text-align: start` and `float: inline-start` go right, `end` and `left` go left; a flex row and grid columns start at the right; in `vertical-rl` a flex row runs top to bottom from the right edge; `overflow-inline` is x in horizontal, y in vertical.
- **Orthogonal flows:** a vertical child of an auto-height parent is as tall as its one-line text and the parent grows; with a 100px parent it is 100 tall and wraps; very long text stops at the viewport height (spec text not retrieved).
- **`vi`/`vb` (unexpected):** followed the element's own writing mode in Chrome 153 (vertical box: width 10vh); a vertical root did not change a horizontal child (40 × 30 in a 400-wide frame). Not researched.
- **Selectors and bidi:** `:dir(rtl)` matches inherited `dir`, not `[dir]` on the child, not CSS `direction`; `:lang(ja)` matches inherited `ja-JP`, `[lang|=ja]` does not. Hebrew name + ` - 5` in a plain span: ` - 5` jumps left of the name; `<bdi>` or `unicode-bidi: isolate` keep it right (identical positions).
- **Vertical text:** `ABCD`: horizontal 55.6 × 23, `vertical-rl` mixed and sideways 23 × 55.6, upright 23 × 88; `text-combine-upright: all` on `2026` is 20 tall (44.5 without); lines stack right to left in `vertical-rl`/`sideways-rl`, left to right in `vertical-lr`/`sideways-lr`; `sideways-lr` text starts at the bottom edge.
- **Multicol:** 600px, gap `normal` = 20px: `column-count: 3` gives 186.67 columns at 0, 206.67, 413.33; `column-width: 150px; gap 20px` gives 3; in 300px gives 1 even with `column-count: 3` (count is a maximum); `column-count: 2` gives 290 (formula fitted, spec text not retrieved); a 4px `column-rule` takes no space. Fixed height 400, 3 columns: balance near-equal under 400, `column-fill: auto` fills the first to 400. `column-span: all` heading 600 wide, columns start below it. `break-inside: avoid` moves a straddling paragraph whole to the next column. rtl: first column on the right (413); vertical-rl: columns stacked top to bottom (tops 0 and 210, 190 tall).
- **Overflow and wrapping:** fixed-height `column-fill: auto` columns overflow sideways (fourth at x = 620 of 600); `column-height: 120px; column-wrap: wrap` starts a second row at top 140 and nothing leaves the box (Chromium 145+).
- **Support (reported):** logical properties Widely available (2024-03-20, Chrome 89); `writing-mode` Widely available (2019-09-27); `sideways-*`: Edge 132+ per caniuse, Safari status not verified; `text-orientation` Widely available (explorer 2023-03-16 vs MDN September 2020); `:dir()` MDN Newly available Dec 2023; `<bdi>` Widely since 2020-01; `column-span` Widely since 2020-07; `column-wrap`/`column-height` Chrome 145. `i18nReport()` audits physical box sides, offsets, `text-align`/`float` left or right, physical radii, `direction` in CSS and fixed-height columns.

### From Lesson 44 — Anchor Positioning, Popover Styling, `interpolate-size`, Other Emerging Features
- **Model:** a feature is a **tier** (who has it, dated, from sources) plus a **failure mode** (cosmetic, degraded, broken); the pair picks the pattern. Anchoring is edges (`anchor()`, lengths) or cells (`position-area`, 3×3 grid around the anchor).
- **Geometry (anchor 300,200, 100×40; box 80×30):** `top:anchor(bottom);left:anchor(left)` gives (300,240); `bottom:anchor(top);right:anchor(right)` gives (320,170); `position-area` top (310,170), bottom (310,240), left (220,205), right (400,205), top left (220,170), center (310,205), `top span-right` x=300; `inline-start` is the right side under rtl; `anchor-size(width)` copies 100, `calc(anchor-size(width)*2)` gives 200; `align-self: anchor-center` gives y=205 (0 without).
- **Scope:** three same-named anchors in a list: all boxes at the last anchor (195,195,195) without `anchor-scope`; 115,155,195 with `li{anchor-scope:--item}`.
- **Implicit anchor:** only an invoker-opened popover is anchored to its button ((310,240)); `showPopover()` leaves it at (0,0).
- **Fallbacks:** no fallback clamps at the viewport edge overlapping the anchor (310,0, mechanism not verified); `flip-block` gives (310,60); `@position-try --b{position-area:right}` gives (400,10); `@container anchored(fallback: flip-block)` matches only when that fallback is used; fixed anchored boxes follow the anchor's scroller (140 to 80). `position-visibility` `anchors-visible`, `always`, `no-overflow` parse in Chrome 153; the 2026 names do not.
- **Popover kinds:** `hint` opens beside an open `auto`; a new `auto` closes `auto` and `hint`; `manual` stays; a second `hint` replaces the first; unknown value reflects as `manual`. `interestfor` (IDL, `:interest-source`, `:interest-target`, `interest-delay`) exists in Chrome 153; outside the page hover opened at 1.3s with default delay, focus with delay 0 opened within 0.4s.
- **`interpolate-size`:** `allow-keywords` animates 0 to `auto`, `max-content`, `fit-content` (midpoint 50 of 100), 50px to auto (75), auto to 0 (50); `numeric-only` and default jump; keyword to keyword never animates; `calc-size(auto, size + 50px)` animates without the property (75); `details::details-content` animates only with `allow-keywords`.
- **Support (reported, 2026-11-26):** anchor positioning core newly available since January 2026 (MDN; Chrome 125, Firefox 147, Safari 26 per Chrome docs); `anchor-scope` and shadow-tree anchoring have engine bugs reported; `popover=hint` Chrome 133; `interestfor` Chrome, polyfill advised; `interpolate-size` limited (Chrome/Edge 129, Firefox and Safari no); `field-sizing` newly available June 2026; scroll-driven animations October 2026; `sibling-count()` August 2026; scroll-state queries limited; `corner-shape` experimental; `grid-lanes` conflict between a third-party list and a Chrome 153 measurement. `CSS.supports` proves parsing, not behaviour.

### From Lesson 45 — Accessible Visual Design in CSS
- **Model:** you propose, the user disposes: colours (forced colors, contrast, dark), size (default font size, zoom), space (text spacing) and motion can all be overridden, so CSS must survive being rewritten; most failures are measurable.
- **Contrast (WCAG 2 formula, implemented, spec text not retrieved):** black on white 21; `#767676` 4.54; `#777777` 4.48; red 4.00; thresholds reported: text 4.5, large text 3 (24px or 18.66px bold), UI 3. `contrast-color()` picked the higher-ratio black or white for 24 samples; `#2277d3` gave black (4.65 vs 4.52 white); it cannot do mid-tones.
- **Focus (measured):** script focus with no CSS: `:focus-visible` and `outline: auto 1px`; `outline:none` gives none; `outline: 2px solid transparent` computes `solid 2px` transparent; a shadow-only ring leaves outline-style none. A 3px ring in an exactly-fitting `overflow: hidden` or `clip` parent shows 0 pixels (816 unclipped); `outline-offset: -3px` keeps 744.
- **Forced colors (emulated, not a real OS mode):** background `#357` becomes Canvas white, text black, border black; `box-shadow`, `text-shadow` and gradients become none; a transparent outline becomes solid black 2px; `forced-color-adjust: none` keeps authored colours; palettes: light LinkText `rgb(0,0,159)`, dark LinkText yellow. `prefers-contrast` stayed `no-preference` under emulated forced colors; `contrast: more` matches only `more`.
- **Scaling:** 200% root: `1rem` and inherited `1em` 32px, `16px` 16px; a px `body` font freezes `em` at 16 but not `rem`; with the default size set through the DevTools protocol `1rem` was 32px; unitless `line-height: 1.5` is 48px at 32px, `24px` stays 24. Text spacing overrides clip a fixed-height `overflow: hidden` box (58 → 152 content) and not a `min-height` box.
- **Reflow at 320:** a non-wrapping flex row scrolls the document (624); `auto-fit` with `minmax(min(100%, 200px), 1fr)` stays 304 in one column (three columns at 1280); `max-width: 100%` and `overflow-wrap: anywhere` fix fixed widths and long words. Targets: default button 22.7 × 21, checkbox 13 × 13; 24px minimum (2.5.8, reported). A Tab focus scrolled to mid-viewport with or without `scroll-padding`; an obscured case was not reproduced there (reproduced in L46: the target must already be on screen under the header).
- **Support (reported, 2026-11-26):** `forced-colors` Widely (Newly September 2022, Widely 2025-03-12); `prefers-contrast` Widely since 2024-11-30; `forced-color-adjust` Chromium 79+, Firefox 113+ (a translated MDN page says Limited); `prefers-reduced-transparency` Limited; `contrast-color()` conflict (web.dev Baseline Newly April 2026 vs MDN and explorer Limited).

### From Lesson 46 — Hiding Content, Order, and Accessibility Audits
- **Model:** hidden is five questions (space, paint, focus, findable, in the accessibility tree); layout moves boxes while focus and the tree follow the DOM unless `reading-flow` says otherwise; an audit finds measurable contradictions, not meaning.
- **Matrix (Chrome 153; wrapper around a button; tree and Tab measured outside the page):** `display:none`, `hidden`, closed popover or dialog: no box, no focus, not in `innerText`, not in the tree. `visibility:hidden`: keeps space, same; a `visibility:visible` child comes back. `opacity:0`: keeps space, still focusable, a Tab stop, in the tree, hit-testable. Visually-hidden (1×1, absolute, clip, nowrap): no space, focusable, in the tree, not hit-testable. `inert`: rendered and in `innerText`, not focusable, not hit-testable, not in the tree. `aria-hidden="true"`: nothing measurable in the page, absent from the tree, **still focusable and a Tab stop**. `content-visibility:hidden` wrapper: box kept (height 0, or the intrinsic size), no focus, no text. `hidden="until-found"`: `display:block` plus `content-visibility:hidden`, height 0, not focusable (the find reveal was not measured). `content-visibility:auto` off-screen: intrinsic-size box, not in `innerText`, `focus()` works, tree presence differs by state (absent by default, present with `--force-renderer-accessibility`): unresolved. A `display:contents` button: no box, cannot take focus, still listed in the tree. `aria-labelledby` reads names from `display:none` and `visibility:hidden` labels.
- **`[hidden]`** is the UA's `display:none`; any author `display` shows it (`flex`, `block`); `[hidden]{display:none!important}` restores it.
- **`inert` and `interactivity` (Chrome 153):** the attribute computes `interactivity:inert`; a child's `interactivity:auto` does not escape an inert ancestor (attribute or property), and an inline `auto` on the element that has the attribute lost (unexplained). Sources conflict (MDN: no override; the Chrome intent text: escapable). `interactivity` is Chrome 135+ only (caniuse); HTML `inert` is Baseline Widely (MDN).
- **Order (Tab and tree, outside the page):** `row-reverse` Tab 1 2 3 (visual 3 2 1); with `reading-flow:flex-visual` Tab and tree 3 2 1; the six-link grid with two items placed explicitly: Tab 1–6, with `grid-rows` 3 4 1 2 5 6, `grid-columns` 3 2 4 5 1 6, `grid-order` DOM order; `source-order` with `reading-order` 3, 0, 1 gives 2 3 1; `tabindex="2"` on the third link: Tab 3 1 2, tree 1 2 3. `reading-flow` changes neither the DOM nor the geometry.
- **Focus under sticky UI (corrects L45):** a 60px sticky header and a target 14px from the top: `focus()` and Tab leave it at 14px and a hit test returns the header; `scroll-padding-top: 60px` scrolls it to 268px (500px window) and the hit test returns the button.
- **Skip link:** a visually-hidden link with no `:focus` reveal changes 0 pixels when focused; with the reveal 1,362.
- **Audit `a11yStructureReport(root)`:** counts `ariaHiddenTabbable`, `invisibleFocus`, `positiveTabindex`, `orderInversions`, `orderNeedsManualCheck`, `hiddenButShown`, `displayContentsControl`; it cannot press Tab, read the tree, judge meaning, or see right-to-left or vertical order.
- **Support (reported, 2026-11-26):** `reading-flow` and `reading-order` MDN Limited, Chrome 137 per Chrome's post; `hidden="until-found"` conflict (MDN `beforematch` Baseline Dec 2025, explorer Limited, caniuse Firefox and Safari partial); `reading-order-items` is not recognised in 153.

### From Lesson 47 — From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc
- **Model:** HTML and CSS are parsed separately (DOM, CSSOM); style calculation joins them into computed style; parsers repair, APIs do not; recalculation is lazy and its scope follows what the selectors can reach.
- **HTML parser (checks 1–7):** `<p>a<div>` closes the `<p>`; `<table><tr>` gets a `<tbody>`; text in a table is foster-parented in front of it; a stray `</p>` makes an empty `<p>`; names lowercase, first duplicate attribute wins; hyphen means `HTMLElement`, none means `HTMLUnknownElement`; `append` through the DOM does not repair.
- **CSS parser and CSSOM (8–14):** a bad declaration drops itself, a bad selector in a plain list drops the rule, `:is()`/`:where()` forgive; the CSSOM stores normalised values (`#FFF` becomes `rgb(255, 255, 255)`); `insertRule` throws `SyntaxError`, `IndexSizeError`, `HierarchyRequestError`; `insertRule` does not change `textContent`, assigning it replaces the sheet.
- **Computed style (15–23):** sheet order and rule order break ties; `sheet.disabled` leaves the cascade; registered `inherits:false` custom properties do not inherit; invalid at computed-value time is `unset`; `getComputedStyle` is live and returns resolved values (200px for `auto` with a box, `auto` under `display:none`); a computed-style read between writes starts a second transition (batching).
- **Blocking (Chrome 153, local server, 800 ms CSS):** a classic script after the link ran at 846 and read red; `async` was not blocked; `defer` ran at 834; `media=print` or a non-matching media did not block first paint but the load event waited (about 830); a late-body link made DCL wait (827) while first paint did not (44), unexplained.
- **Encoding:** BOM, then HTTP `charset`, then `@charset` (first bytes only), then the document, then UTF-8; UTF-8 CSS on a windows-1252 page with no hint shows `Ã©`.
- **Invalidation (medians of 20, one machine, 30k visible elements):** leaf class 0.10 ms; root class with `.a .b` 30.1; with `.a .nomatch` 1.55; with `.a *` 33.75; inherited colour on root 18.5; custom property on root 20.7 unused, 37.4 used by every `.b`; `:root:has(.c)` leaf toggle 21.55 against `.b:has(.c)` 0.20; root font-size with rem padding 119 (includes layout); a changed parent of 10,000 `display:none` 0.00. Trace `elementCount` is not a reliable work measure. `insertRule` invalidation scope unresolved.
- **Audit `cssLossReport(css)`:** lists dropped rules and declarations in flat rules and grouping at-rules; cannot see `@font-face`, `@keyframes`, `@property`, nested declarations or wrong-but-valid values.
- **Support (reported, 2026-11-26):** encoding order from CSS Syntax 3; script-blocking on pending sheets (WHATWG list); Chromium parser-blocking stylesheets; `blocking="render"` (WHATWG issue 7131); invalidation sets (Chromium reviews). Firefox and Safari not researched.

### From Lesson 48 — Layout, Paint, Compositing
- **Model:** a frame is a pipeline run and a change pays only for the stages it reaches; compositor-driven means it keeps moving with the main thread blocked; a layer is a cache with a cost; `transform`, `filter`, `perspective`, their `will-change` and some `contain` values share a stacking context and a fixed containing block.
- **Geometry (Chrome 153, in the page):** `transform` leaves `offsetTop`, `offsetWidth` and siblings alone (only the rect moves; `scale(2)` keeps `offsetWidth` 100, rect 200); a positive translate grows `scrollWidth`, a negative one does not; margins move siblings; relative `top` moves the box but not the sibling; a read after a write forces layout. Changes layout: `left`, `top`, `width`, `height`, margins, `padding`, `border-width`, `font-size`, `line-height`, `letter-spacing`, `display`. No layout: `transform`, `translate`, `scale`, `rotate`, `opacity`, `background-color`, `color`, `box-shadow`, `filter`, `outline-offset`, `border-radius`, `clip-path`.
- **Stages per animated property (1.5 s, trace counts):** `transform`, `opacity`, `background-color` ran no style, layout, pre-paint, paint or commit events; `filter` 90 style, pre-paint and commit with no layout or paint events; `box-shadow` 91 style and pre-paint, 182 paint, no layout; `left` and `margin-left` 90 layout and 180 paint.
- **Blocked main thread (1 s, screencast):** `transform`, `opacity`, `background-color` kept producing 42 distinct frames; `left`, `margin-left`, `filter`, `box-shadow` produced none. This contradicts older web.dev advice that only transform and opacity qualify. GPU rasterisation not measured.
- **Layers (DevTools protocol labels):** `will-change` (transform, opacity, other), `translateZ(0)` (empty reason list), `fixed` and `sticky` (Overlap), scrolling overflow, `backface-visibility`, `backdrop-filter`, a running transform animation: own layer. Static `transform`, `opacity`, `filter`, `contain: paint`, a running `left` animation: none. 300 hinted boxes made 304 layers against 4.
- **Stacking context and fixed containing block:** `will-change: transform`, `filter`, `perspective`, `transform`, `contain: paint`, `contain: layout` trap a fixed child; `will-change: opacity`, `will-change: left`, `opacity: .99`, `position: relative` do not. `will-change: left` creates a layer but no stacking context.
- **Containment:** `paint` clips (hit tests change, rects do not); `size` ignores content (100 to 0, 70 with `contain-intrinsic-size`); `layout` makes an absolute containing block and stops margin collapse (parent 20 to 0); `content-visibility: auto` on-screen 400, far away 123 placeholder. Chrome serialises `size layout paint style` as `strict`; spec drafts disagree on whether strict includes style.
- **Thrash:** 3,000 elements: write and read each 4,989 ms; write all then read once 18.8 ms; read all then write all 27.5 ms.
- **Audits:** `animationCostReport(css)` measures layout per property in the page and attaches the outside class; flags `transition: all` and unknown properties; `containingBlockTraps(root)` names fixed elements and the trapping ancestor. Neither sees script-driven animation or untested properties.
- **Measured, unexplained:** `filter` shows no paint events yet stops under a blocked main thread; `translateZ(0)` has an empty reason list; what fixed and sticky overlap. `contain-intrinsic-size` reads the placeholder before the first render, even on screen.

### From Lesson 49 — Rendering Internals in DevTools
- **Model:** DevTools panels are views over three sources: trace events (Performance panel), protocol commands (Rendering tab overlays, emulation), introspection (layer tree). Observation has overhead; lab and field are different instruments. Everything numeric is Chrome 153, one machine.
- **Thrash in the trace:** 2,000 write+read pairs gave 1,957 Layout events (238 ms) and 1,967 style recalculations; 2,000 writes with one read gave 1 and 1.
- **Why recalculated (trace with invalidation tracking and selector stats):** a class change schedules an invalidation keyed on the class name; only elements reachable by rules mentioning it are recalculated (root class `a`: 50 elements, `.a .nomatch` never attempted); selector matching fast-rejects ancestor selectors (leaf case); `insertRule` of a no-match rule recalculated 0 elements. The L47 `insertRule` timing (3.8–5.7 ms) stays unexplained. L47 got an update note.
- **Rendering tab via the Overlay domain (screenshots):** paint flashing marked exactly the repainted box and faded; a transform on a promoted layer flashed nothing; a `left` change flashed old and new areas; layer borders appeared on the promoted box only; layout-shift regions changed 84,600 pixels. Documented colours not confirmed from pixels; Frame rendering stats not measured.
- **Emulation:** 4x CPU throttling slowed a loop 3.3x and 4.1x in two runs (main-thread only, not a phone); media features and achromatopsia emulation worked; the filter is applied to output only.
- **Layout shifts from the page:** growing the element above reports (value, node, 60 px move); `transform` reports nothing; a relative `top` offset reports; resizing the last element reports nothing; scripted changes have `hadRecentInput` false.
- **Long animation frames:** a 120 ms script gave a 137 ms frame, `blockingDuration` 70 (per task, script minus 50), script attributed; thrash gave over 200 ms with forced layout at least half the script time (`user-callback`); batched gave no long frame; a cheap script plus heavy style and layout gave a rendering-dominated frame. Use `styleAndLayoutStart`, not `renderStart` (which precedes rAF callbacks). From `file://` the entry lists no scripts (measured, unexplained): serve over http.
- **Reports:** `layoutShiftReport(entries)` (total, counted, ignored for input, worst sources, `(unknown)` for no node) and `frameReport(entries)` (`ok` under 50 ms, `forced-layout`, `script`, `rendering`, `other`). Blind to iframes, GPU and raster time, and frames under 50 ms.
- **Other engines (Reported only):** Safari Web Inspector Timelines (Layout & Rendering: red cascade/layout, green paint/composite; Rendering Frames), Elements tab compositing borders; Firefox Profiler; cross-browser FCP caution. `layout-shift` and `long-animation-frame` support elsewhere not researched.
### From Lesson 50 — CSS Delivery and Loading Performance
- **Three clocks:** a stylesheet can hold first paint, DOMContentLoaded or the load event, and they differ. Chrome 153, 800 ms CSS: head link FP 852 ms; link at end of body FP 40 but DCL 824; `media=print` swap FP 36 with load still waiting (823); `preload as=style` swap FP 36 and load 23. `renderBlockingStatus` reports `blocking` / `non-blocking`.
- **`@import` is serial:** two 400 ms files in parallel FP 440; chained by `@import` FP 848. It must precede other rules (later ones are dropped; `insertRule` throws `HierarchyRequestError`); constructed stylesheets refuse `@import` (`SyntaxError`).
- **Bytes:** gzip removed 87% of a 649 KB file; minifying gave 26% raw but 2.3% once gzipped. Ten times the rules took about four times as long to get to first paint after arrival (one machine). Brotli not measured.
- **Coverage:** rule-usage tracking listed only used rules; unused = total minus used; states and other routes are invisible to it.
- **`font-display` in Chrome 153:** `auto` behaved as `block` (invisible until about 3 s, then fallback); `swap` shows the fallback and swaps on arrival; `fallback` and `optional` can leave the fallback although the font loaded. Block-period lengths were not resolved.
- **Preload:** font ready 400 ms earlier; without `crossorigin` or with a different URL it was fetched twice; it delayed first paint by about 100 ms (unexplained). `rel=expect blocking=render` held first paint until the element was parsed; body `blocking=render` showed no effect (unexplained).
- **Fallback metrics:** `size-adjust` fixes width; ascent and descent overrides (stated before scaling) fix line height; together the swap moved nothing.
- **Audit:** `deliveryReport(root)` classifies what each sheet blocks, counts used/unused/indeterminate rules, import depth and fonts without `font-display`.

### From Lesson 51 — Rendering Performance, Containment, `content-visibility`
- **Measure-first loop:** symptom in a user-felt metric, fixed conditions, three or more runs with median and spread, locate the stage (L49), change one thing, re-measure, say what the number does not show.
- **Containment kinds (Chrome 153):** `size` collapses to 0 without `contain-intrinsic-size`; `layout` contains floats and stops margin collapse through the box; `paint` clips including hit testing; `container-type: inline-size` applies inline-size containment; `layout paint style` serialises as `content`, all four as `strict`, `layout paint` stays as written.
- **Cost (4,000 cards, one machine):** insert plus layout 492 ms plain, 490 `contain: content`, 480 `contain: layout`, 61 with `content-visibility: auto`. A click that changed `font-size` on all cards took 504 ms (median) of event duration against 56 ms with `auto`; handler time was about 1 ms: the cost is presentation.
- **`content-visibility: auto`:** skipped content stays in the DOM and queryable; `contentvisibilityautostatechange` gives `skipped` false then true; `checkVisibility({contentVisibilityAuto:true})` is about the content, not the container; placeholder needed (document height 101,102 px without, 568,571 with `auto 120px`, about 743,000 real) and it drifts while scrolling. Computed `contain-intrinsic-size` is `auto none` by default.
- **Unexplained:** a box rendered once and skipped again kept its rendered height with or without the `auto` keyword.
- **Reported:** CWV thresholds LCP 2,500/4,000 ms, INP 200/500 ms, CLS 0.1/0.25 at the 75th percentile; INP ignores outliers; `content-visibility` Baseline Newly available 2024-10-30.
- **Audits:** `containmentReport(root)` and `inpReport(entries)`.

### From Lesson 52 — A Systematic CSS Debugging Methodology
- **Loop:** state the disagreement, freeze the state, ask the browser (computed, matched, geometry), one hypothesis, change one thing or bisect, reduce to one-minimal, fix and verify, record the cause.
- **Cascade order confirmed against Chrome 153:** important beats normal; normal: unlayered beats layers and later layers beat earlier; important: the layer order reverses (earlier layer wins) and a layered important beats an unlayered one; inline `!important` beats layered important; then specificity, then order. `!important` on an unlayered rule cannot beat a layered important one.
- **Protocol view (one run):** `CSS.getMatchedStylesForNode` lists UA rules then author rules in ascending cascade order (layers first, unlayered last) and omits non-matching `@media` and `:hover` rules; every declaration appeared twice and important values carried the word in the text. `CSS.getLayersForNode` gives layer order numbers; `CSS.getPlatformFontsForNode` names the font actually used; `CSS.forcePseudoState` forces `:hover`.
- **In-page tracing cannot see:** adopted stylesheets, UA rules, animations and transitions, nested rules, `@scope`, cross-origin sheets.
- **Overflow:** check boxes and content (`scrollWidth`), skip clipped ancestors; Chrome computes `min-width` as `0px` for ordinary blocks and `auto` for flex and grid items.
- **Stacking:** `z-index` is compared only inside one stacking context; a flex item honours `z-index` without `position`; `elementsFromPoint` shows hit order.
- **Delta debugging (`ddmin`):** 16 items needing two reduced to `[3, 11]` in 49 calls; an overflow bug reduced eight CSS rules to `width:200px` plus `white-space:nowrap`.
- **Flex and grid:** an item at its min-content size with `min-width:auto` is stuck; resolved tracks come from computed `grid-template-columns`.
- **Unexplained:** duplicate declaration entries in the protocol output.
### From Lesson 53 — Compatibility, `@supports`, PostCSS, Sass and Build Tooling

- **Four mechanisms:** plain use, cascade fallback, `@supports`, build-time transform; pick by failure shape (harmless, layout differs, parses but misbehaves, whole feature missing).
- **Fallback chains:** `color: red; color: bogus` falls back (dropped at parse time); `color: red; color: var(--nope)` does not (survives parsing, becomes `unset`).
- **`@supports` (Chrome 153):** `not` needs parentheses; mixing `and` with `or` without parentheses drops the whole rule; an unknown function is false (so `not foo(bar)` is true); `selector()` tests syntax, not matching; `at-rule()` is true for `@keyframes`, `@container`, `@starting-style`; malformed strings give false and never throw; `@import … supports()` gates a whole sheet.
- **Property versus value:** `'display' in el.style` is true even after an invalid assignment; use `CSS.supports()`.
- **Targets are data:** Browserslist resolves against `caniuse-lite`; `last 2 Chrome versions` gave 158 and 157 while the installed Chrome was 153; Baseline is "newly" then "widely" (30 months later), Reported.
- **Tools (one run each, listed versions):** Autoprefixer adds prefixes from targets (Safari 12: `-webkit-` on `user-select`, `backdrop-filter`, `appearance`; Chrome 153: none); Lightning CSS and `postcss-preset-env` lower nesting and newer colours for old targets; Sass still builds `&-suffix` names, native nesting cannot.
- **Minifiers and fallbacks:** cssnano kept the fallback lines; Lightning CSS with no targets kept only the later value, and with Chrome 90 kept both for `dvh`, `stretch` and `oklch`; give the minifier the same targets.
- **Unexplained:** why Lightning CSS keeps a fallback only for older targets (inference only).

### From Lesson 54 — CSS in React and Next.js

- **Modules rename classes only:** `.card` became `.YjtzeW_card` in one module and `.bdB6Xq_card` in another (Next.js 16.4.6, Turbopack); `:global(.box)` became `.box`; keyframes and `@container` rules were renamed too; specificity and order are unchanged.
- **Layers:** a layered global (even with an id selector) loses to an unlayered module rule; layer the globals and leave modules unlayered.
- **Build output:** one `<link rel="stylesheet" data-precedence="next">` per CSS file a route needs; CSS was minified and declarations reordered; docs say order follows import order (Reported).
- **The navigation trap:** `.shared` red in `/a`, blue in `/b`: direct `/a` red; `/a` then `/b` then back `/a` blue (all three files stay in the document, `b` later).
- **Dynamic values:** class for states, inline custom property for one runtime value (`--hue`), numbers get `px` except unitless properties and never on custom properties; a unitless custom property needs `calc(var(--w) * 1px)`.
- **Hydration:** a text mismatch gave error #418 and a client re-render; an attribute-only mismatch gave no production error and the DOM kept the server's class and colour; `next dev` says "This won't be patched up". Fix by making the first render server-known or letting CSS choose.
- **Reported, not measured:** `cssChunking`, `suppressHydrationWarning`, styled-components RSC support (ThemeProvider is a no-op; use custom properties).
- **Unmeasured:** webpack builder, Pages Router, Tailwind, other libraries and engines.

### From Lesson 55 — CSS in Angular, Design Systems and Third-party Components

- **Emulated encapsulation (Angular 22.3.0):** every template element gets `_ngcontent-…`, the host gets `_nghost-…`, every compound selector gains the attribute (+1 class-level specificity): scoped `p{}` beat a global `.leaf{}`; `:host(.a) p` → `.a[h] p[c]`; `:host-context(.dark) p` → two selectors; keyframes renamed; native nesting flattened; `@media`/`@layer` kept.
- **Ownership decides reach:** child internals carry the child's attribute; projected nodes carry the projecting parent's; the host carries both; `::ng-deep` leaves the rest of the selector unscoped (Reported: strongly discouraged, kept for compatibility).
- **`None` leaks** (`p{text-decoration:underline}` underlined every paragraph); **`ShadowDom`** blocks global rules but lets custom properties and parts in.
- **Across a shadow boundary:** outer wins normal declarations, inner `!important` wins; `::part` is styled by name, no descendants; an outer rule beats `:host`.
- **Overlays:** CDK panel sits under `body`; a template portal node keeps its owner's attribute (scoped rule still applies) but loses host ancestry.
- **Design systems:** tokens as custom properties, library CSS in a layer (loses to any unlayered rule), per-instance override of one property; Angular Material `--mat-sys-*` variables and `theme-overrides` are Reported only.
- **Production build:** critical `:root` CSS inlined, `styles.css` loaded with `media="print"` flipped by script, `<noscript>` fallback.
- **Unexplained/not measured:** docs say emulated mode does not support `::part`, yet it styled a third-party element's parts; Material components, Sass, `ComponentPortal`, other engines.

### From Lesson 56 — Comparing Styling Approaches

- **One spec, nine builds (Chrome 153, Sass 1.108.2, Less 4.9.1, Lightning CSS, styled-components 6.7.0, Emotion 11, Tailwind 4.3.5, UnoCSS 66.13.0, Vanilla Extract 1.21.3):** all rendered the same computed styles at 500 and 800 px; hover equal after converting `oklab` to RGB; one run each.
- **Sizes (minified / gzip, 1 button):** plain, Sass, Less 403/253; Vanilla Extract 399/247; CSS Modules 403/264; Emotion 435/262; styled-components 1128/353 (17 rules, a full rule set per prop combination); Tailwind utilities 1776/858; UnoCSS with preflights 5345/1869. Class-attribute bytes: 76 for the build-time group, 938 for the utility versions (about 12x).
- **Build-time preprocessing leaves no trace:** Sass/Less variables, mixins and loops vanished from the output; CSS Modules added only a hash prefix; Vanilla Extract emitted plain CSS with short class names.
- **Tailwind v4 puts utilities in `@layer utilities`:** an unlayered rule beats any utility. **UnoCSS without preflights was not equivalent** (`border-style: outset`, text colour missing).
- **JS cost (esbuild, minified/gzip over React DOM client 222 758/68 880):** styled-components +27 386/+10 840; `@emotion/css` +15 545/+6 015; `@emotion/react` +19 190/+7 186.
- **Dynamic values:** 100 interpolated widths gave 100 rules (styled 3672 bytes, Emotion 2316, UnoCSS arbitrary 2540); a custom property gave 1 rule (151 bytes, values in the markup).
- **Specificity ceiling (0,2,0) in all nine;** the later rule in the sheet wins, not the later class in the attribute. Naive specificity readings were wrong four ways (escaped class, comma in `:where`, marker rule, unflattened nesting).
- **Reported only:** styled-components "maintenance mode" (2025; later posts say still shipping); Vanilla Extract "zero-runtime". **Not measured:** runtime speed, scale, Tailwind source scanning of dynamic class names, framework integrations.

### From Lesson 57 — Utility-first Deep Dive (Tailwind) and Decision Framework

- **Scanning (Tailwind CLI 4.3.5):** only complete, valid class strings produce rules; `text-{{c}}-500`, `bg-${color}-200`, `w-[${n}px]` and string concatenation produced nothing; five rules from the test file. The CLI also scanned other files in the working directory beyond the `@source` I listed.
- **Plateau (synthetic pool of 32 utilities, 8 per element):** CSS 1036 → 4185 → 4331 bytes at 1/10/100 elements and stayed 4331 at 1 000 and 5 000, while markup grew 112 → 469 875 bytes. Mechanism shown, not a real application.
- **Layers:** full import emits theme, base, components, utilities (utilities beat components); a reduced import (theme + utilities, then your components) emitted utilities before components, so component classes beat utilities. No order statement is printed; blocks appear in order.
- **Tokens:** `@theme` → custom properties; `bg-brand` → `var(--color-brand)`; subtree override re-themes `bg-brand` but not `bg-[#0a6]`; unused theme variables are not emitted (`@theme static` emits them).
- **`@apply`** copies declarations as `var()` references (not an alias; duplicates when combined with the utility). **`!p-2`** → `!important`. **`dark:`** → `prefers-color-scheme` media query; **`hover:`** wrapped in `@media (hover:hover)` (read from output).
- **Decision procedure:** hard constraints (RSC, no runtime, framework-neutral) → weights → measure; the function's scores are judgment (tested only for behaviour).
- **Not measured:** real codebases, framework plugins, UnoCSS beyond L56, performance.

### From Lesson 58 — App Shells, Navigation, Headers, Sidebars

- **Grid shell (Chrome 153, 800×600 iframe, 15px classic scrollbars):** a `1fr` row is `minmax(auto, 1fr)`: with 1600px of content the row, the sidebar and the page scroll height became 1600/1600/1648. `main{overflow:auto}` bounded the row to 552 and the page to 600; `minmax(0,1fr)` alone fixed the row but the content still spilled and the page scrolled; use `overflow:auto` (and `minmax(0,1fr)`).
- **Sticky:** a stretched grid item has no room (y −500 after scrolling 500); `align-self:start` pins it (0). A sticky header inside `main` pins to main, not the page (first row at −260 after scrollTop 300). `overflow-x:hidden` on an ancestor broke sticky (−300); `overflow-x:clip` did not.
- **Fixed vs sticky:** fixed leaves the flow (main at y 0 under the bar); sticky keeps space (main at 48). **Fragment jump under a 56px sticky header:** target at −0.1 without, 55.9 with `html{scroll-padding-top:56px}`.
- **Nav:** container query collapsed a nav in a 300px slot of an 800px viewport; the media query did not. Anchored popover (`anchor-name`, `anchor(bottom)`) opened under its button; `hidePopover()` closed it (Chrome 153 only).
- **Dashboard:** `repeat(auto-fit, minmax(min(100%,220px),1fr))` gave 1/2/4 columns at 300/700/1000 and a 208px track at 240 with no sideways scroll. **`scrollbar-gutter:stable`** removed a 15px shift (classic scrollbars only). `grid-template-columns` transitions (between 64 and 240 at 120ms, 64 at the end). `dvh`/`svh`/`lvh` all 600 on desktop; mobile toolbars not measured.
- **Outside the page:** wheel over a sidebar scroller chained 1500px to the page without `overscroll-behavior`, 0 with `contain`; landmark elements exposed as banner, navigation, complementary, main, contentinfo.
- **Not measured:** Safari/Firefox, touch, overlay scrollbars, RTL, screen readers, nested header/footer roles, real apps.

### From Lesson 59 — Data Tables and Forms

- **Table layout (400px table):** `auto` → columns 35.6/364.4 (content decides); `fixed` → 200/200 (first row and table width decide; long token overflows).
- **Sticky:** `th{position:sticky;top:0}` in an `overflow:auto` wrapper pinned (y 0 after scrolling 300); `thead` sticky also worked in Chrome 153. With a sticky corner and column, a later sticky body cell painted over the corner without `z-index` (element at that point was TD); `z-index:2` fixed it. **`border-collapse: collapse` loses the header's bottom border when it sticks** (0 red pixel rows against 4 with `separate`; screenshot, one run).
- **Overflow:** a 900px table in a 500px page: wrapper `overflow-x:auto` kept the page at 500 (wrapper scrolls 900/500); bare table made the page 900. `display:block` on a table left the cells at content width (≈11px) instead of sharing 300px.
- **Numbers:** `tabular-nums` only works if the font has `tnum`: Fira Sans 1111/8888 = 27/35.3 → 35.8/35.8; the Arial substitute and DM Sans did not change; Carlito, Cardo, Caladea, DejaVu Sans were already tabular.
- **Controls:** an input in a `1fr` track made it 185px (not 120) until `min-width:0;width:100%`; with `*{box-sizing:border-box}` `width:100%` + padding/border = 800 (824 with content-box); controls are 13.3333px until `font:inherit`; `fieldset` has `min-width:min-content` (428px in a 200px flex parent; 200 with `min-width:0`); `subgrid` rows aligned inputs at one x (43/101/46 without); `field-sizing:content` grew a textarea 20→100px.
- **Validation:** `.field:has(:user-invalid) .err` showed after `requestSubmit()` only; `:has(:invalid)` showed at load. A submit scrolled the invalid field to y 0 (under a 60px sticky header; the header was the element at that point); `scroll-padding-top:60px` put it at 60.
- **Not measured:** other engines, large tables, accessibility semantics, print, native select.

### From Lesson 60 — Dialogs, Menus, Tabs, Accordions, Tooltips

- **Accordion:** `<details name="g">` is exclusive (opening B closed A; a details without a name did not); Enter and Space on `<summary>` both toggle. `::details-content{height:0;overflow:clip;transition:height .5s,content-visibility .5s allow-discrete}` + `[open]::details-content{height:auto}` animated 20→120px (≈70 half-way) only with `:root{interpolate-size:allow-keywords}`; without it the height snapped. Reported: `details[name]` Baseline newly available since 2024-09-03; `::details-content` since September 2025 (page updated May 2026); exclusive accordions can hurt magnifier users (Chrome guidance).
- **Modal dialog:** `showModal()` moved focus inside, ignored `focus()` on an outside button, sent outside clicks to the dialog, returned focus to the opener on `close()`; it does **not** lock scrolling (`body:has(dialog:modal){overflow:hidden}` did). `inert` subtree: no focus, not hit-testable. Real input: Tab cycled `A→B→Close→(browser UI)→A` (not a strict trap); Escape closed and restored focus; backdrop click closed with `closedby="any"`, not by default.
- **Popovers:** auto closes the previous one, manual does not, a nested child keeps its parent. Menu: focus stays on the invoker; Tab → first item; Escape → invoker; outside click closes. Arrow-key navigation not tested.
- **Anchored menu trap:** a menu near the bottom edge overflowed (y 581); `position-try-fallbacks: flip-block` gave y 0 because the popover's computed `top` is `0px` (UA inset: 0, inferred); `inset:auto` → 460; `position-area: bottom span-right` squeezed to 500 and flipped to 460.
- **Tabs:** radio + `:has(:checked)` switches panels and ArrowRight selects/focuses the next radio, but lacks tab roles; `:target` tabs work with a default panel and change history. Not accessible tab widgets (no AT test).
- **Tooltip:** `interestfor` + `popover=hint`: closed at 100ms, open at 1300ms, closed after leave, opened on keyboard focus. Reported: shipped in Chromium 142 (October 2025); no Firefox/Safari support in the table read; a polyfill exists.
- **Chrome 153 supports:** `::details-content`, `::scroll-marker`, `::scroll-button()`, `:interest-source`, `closedBy`, `commandfor`, anchor fallbacks, `interpolate-size` (check 1). **Not measured:** other engines, AT, touch, menu arrows.

### From Lesson 61 — Theming Systems and Reusable UI Primitives

- **Component API:** `background: var(--btn-bg, var(--color-accent))`: the public hook beats the semantic token, even when the token is also changed on an ancestor. The underscore in `--_bg` is a convention, not privacy.
- **Variant leak:** a base rule that only reads `--card-pad` and a variant that declares it makes a nested plain card inherit 24px. Fixes: a private `--_pad: var(--card-pad, 16px)` re-declared on every instance (nested 16px, wrapper override still 4px), or `@property` with `inherits: false` (nested 16px, but a wrapper cannot reach it: stays 16px). My first probe re-declared the variable on each card and showed no leak at all.
- **Layers:** a later layer beat an id selector in an earlier one; unlayered beat every layer; `@layer a, b;` first fixes the order, otherwise first mention does. Tokens declared **outside any layer** defeated a layered theme override, in the page and for `prefers-contrast: more` (accent stayed `rgb(6, 69, 173)`); with tokens in `@layer tokens` the override gave `rgb(0, 0, 122)` (dark: `rgb(198, 218, 252)`).
- **Variants and states:** 3 variants × 3 sizes from five rules by setting only private tokens. `color-mix(in oklab, #3366cc, black 12%)` → `41, 85, 172`; `oklch(from … calc(l - .08) c h)` → `28, 77, 177` (not the same colour); both follow a scope's token. Computed values print as `oklab()`/`oklch()`, so convert through a canvas. `contrast-color()` gave only black or white on 15 greys (white at 110, black at 119) and met 4.5 on all; greys only.
- **Theme switch:** one `data-theme` attribute re-themed 20 components without touching their classes; a nested theme attribute made an island; the stale-token pitfall persisted unless semantics are declared on `:root, [data-theme]`; `light-dark()` tokens flip in a scope that only sets `color-scheme`. A registered `<color>` token on the theme scope animated every descendant to the same mid value at 200 ms; an unregistered one jumped.
- **New features (Chrome 153):** a style query styles descendants, not the element with the property; `if(style(--v: danger): red; else: blue)` styles the element itself; `@function --space(--n <number>: 2)` returned 12px and 8px; `attr(data-w px)` gave 40px. Reported: `if()` Chrome 137, limited availability; `@function` Chrome 139; relative colours Baseline newly available since 2024-09-16; sources disagree on Firefox for style queries.
- **Outside the page:** forced colours replaced token colours (button `255,255,255` / `0,0,0`, border `0,0,0`) unless `forced-color-adjust: none`; dark scheme gave accent `138, 180, 248`. Custom properties set on a host crossed the shadow root.
- **Contrast contract:** per-theme ratio test over token pairs; `#777777` on white (4.48) is reported, `#595959` passes; the test was tested with a weak token and an edge case. **Not measured:** other engines, persistence and flash on load, performance, screen readers, real OS high-contrast themes.

### From Lesson 62 — Interview Challenges I: Layout, Box Model, Specificity, Stacking

- **Routine (judgment):** restate, predict aloud with a number or winner, name the mechanism, verify with the cheapest probe (computed style, rectangle, `elementFromPoint`, cascade list), state the trade-off, say what was not tested.
- **Box model:** `content-box` + `width: 100%` + 20px padding + 5px border in a 400px parent → 450 (overflows by 50); `border-box` → 400; `width: auto` → 400; `border-box` `calc(100% + 10px)` → 410. My first run gave 400 for content-box because my iframe helper sets `border-box` on everything.
- **Margins:** parent 20 + child 30 collapse to **30**; 1px padding → **51**; `flow-root` → **50**; siblings 20/30 → 30; 30 and −10 → 20; −30 and −10 → **−30**.
- **Percentages:** `padding-top` and `margin-top: 10%` of a 400px parent → 40px; `height: 50%` → 100 in a 200px parent, 20 (content) in an auto parent.
- **Specificity:** `:is(#x, .q) p` (1,0,1) beats later class rules in either order; `:where()` adds 0; `p:not(#nope)` counts (1,0,1) and beat `.a .b` (0,2,0). **Layers:** layered `!important` beats unlayered `!important` and an inline normal; unlayered normal beats layered normal.
- **Stacking:** a `z-index: 999` dropdown inside `main { z-index: 0 }` loses to a `z-index: 1` header; `main { z-index: auto }` or `2` fixes it; `opacity: .99` re-creates the context; `z-index: 1` ties and the later element wins.
- **Containing block of a fixed child:** viewport (10,10); `transform`, `filter`, `contain: paint` → (110,110); `opacity` does not.
- **Flex:** two 200px items in 300px → 150/150; shrink factors 1 and 2 → 166.7/133.3; a long word keeps its item at min-content (614px, sibling 8px); `min-width: 0`, `overflow: hidden` or both → 150/150 (I had expected only `min-width: 0`).
- **Grid:** `auto-fill` keeps `150px ×4`, `auto-fit` gives `200px 200px 200px 0px`; `1fr 1fr` with a 500px item → `8.90625px 500px`; `minmax(0, 1fr)` → `150px 150px`.
- **Centring and cards:** five centring ways all at (150,125); plain grid footers at 52/112, flex column with `margin-top: auto` or subgrid 112/112; a tooltip clipped by `overflow: hidden` hit the element underneath, the popover version hit itself. **Not measured:** other engines, what interviewers ask.

### From Lesson 63 — Interview Challenges II: Debugging, Code Review, Performance, A11y

- **Routine (judgment):** restate the symptom, predict, probe with the cheapest tool, bisect, fix smallest, say what was not tested; for a review, replace the probe with a cost and use a comment template (where, problem, cost, fix, test).
- **Silent failures (Chrome 153):** `width: 200px; width: 10 px` stays 200px; an unknown property is ignored; `a, :unknown-thing {}` drops the whole rule (link stayed `rgb(0, 0, 238)`) while `:is(#m, :unknown-thing)` is forgiving; `width: var(--x)px` is invalid at computed-value time and acts as `unset` (800 in an 800px page, not the earlier 50px); `calc(var(--x) * 1px)` gives 10px. `CSS.supports('width', '10 px')` is false.
- **Sideways scroll:** `width: 100vw` overflows by exactly the scrollbar width (15px here); a right-edge scan names the offender; `width: 100%` does not. Overlay scrollbars would hide the bug (judgment, not measured).
- **Sticky:** `top: 0` → 0 after scrolling 200; no `top` → −200; an ancestor with `overflow: hidden` or `auto` → −200; `overflow: clip` → 0.
- **Height to `auto`:** no transition (0 animations, 60px at once); `interpolate-size: allow-keywords` or a pixel target → one animation, 22.5px at 150 ms. Reported (caniuse and Chrome docs, 2026-11-27): Chrome and Edge 129, Samsung 28, Opera 115; Firefox through 155 and Safari through 27 not supported.
- **Review patterns:** `transition: all` started five transitions (background-color, color, height, margin-left, width), a named list two, a list missing the changed properties none; a `min-width` query before the base rule loses (100 at 800px) and after it wins (300); in `dir=rtl`, `margin-left` leaves the box at 300, `margin-inline-start` and `margin-right` move it to 280.
- **`will-change` and containment:** `will-change: transform` and `contain: layout` move a fixed child's containing block to the card ((110,110)); `will-change: opacity` and `top` do not; `will-change: transform`, `contain: layout`, `contain: paint` and `content-visibility: auto` trap a `z-index: 999` child under a `z-index: 1` header; `will-change: z-index` on a static card does not.
- **Hiding a modal:** `opacity: 0` stays focusable and catches clicks; `visibility: hidden` and `display: none` do neither; `opacity: 0` with `pointer-events: none` is focusable but click-through; `inert` is not focusable even at opacity 0. **Focus ring:** `button:focus { outline: none }` gives `none` even for keyboard focus; `:focus:not(:focus-visible)` keeps `auto`.
- **`content-visibility`:** sections of two paragraphs are 56px; `flow-root` or `content-visibility: auto` makes them 88px (margins contained). With no `contain-intrinsic-size`, nothing was skipped (200 of 200 rendered); skipped counts were 0, 40, 168 and 181 for 1, 10, 50 and 100px placeholders. The reason (tiny skipped boxes keep later sections near the viewport) is an **inference**, not an isolated test; it may bear on the unresolved L51 observation.
- **Thrash:** 1,000 boxes, read-write loop 243.9 ms against 5.9 ms batched (about forty times; the check asserts ten). Timing, machine-dependent.
- **Focus under a sticky header:** `focus()` on a far button centres it (139), `scrollIntoView({ block: 'start' })` and `#b` put it at 0 under a 60px header; `scroll-padding-top: 60px` or `scroll-margin-top: 60px` gives 60.
- **Target size:** bare 12px button 6×14; 16×16 fails 24×24; `min-width/min-height: 24px` or 16px plus 4px padding gives 24×24. WCAG 2.2 SC 2.5.8 (24×24 CSS px, with exceptions) and 2.4.11 (Level AA) are Reported (W3C, 2026-11-27).
- **Outside the page (Playwright, pixel count):** a `box-shadow` ring with `outline: none` computes to `none` under emulated forced colours (no indicator); a real outline stays; a ring at the corner of an `overflow: hidden` wrapper leaves 0 red pixels above it (231 with `overflow: visible`); wrapper padding, a negative `outline-offset` or `overflow-clip-margin` restore it; a transition inside `prefers-reduced-motion: no-preference` ran 0 animations under `reduced_motion='reduce'`.
- **Mutation testing:** 69 mutations, 66 caught, 3 equivalent edits of mine replaced by three that were caught. **Not measured:** other engines, assistive technology, real devices, real pages, interview content.

### From Lesson 64 — Senior Interviews: CSS Architecture and System Design

- **Answer outline (judgment):** constraints, cascade contract, scoping and naming, tokens and theming, responsive model, stacking, delivery, governance and migration, risks and the exit condition; a decision record (decision, context, constraint, options, choice, cost, evidence, revisit-if).
- **Layers against vendor CSS (Chrome 153):** an unlayered `.btn` beats `@layer components`; the same rule in `@layer vendor` declared before components loses; with no order statement the later layer wins; with the statement a layer beats an `#a` selector in an earlier layer. A one-off probe: `@layer legacy, components;` before `@import url(…) layer(legacy)` loaded the import and components won; the import without `layer()` beat components; an `@import` after other rules is ignored.
- **Specificity budget:** `.card .t` red beats a later `.t` green; `:where(.card) .t` lets the later class win; `:where(.t)` loses to `.t` and to a type selector `p`; the ladder `.card .t` then `.card .t.x`.
- **`@scope`:** donut `to (.slot)` leaves the slot and the outside unstyled; nested scopes resolve to the nearer root in either order; specificity is compared before proximity; an outside `.l2 p` beats a scoped `p`.
- **Container versus media:** the same card in 600px and 200px columns of an 800px viewport: container query green/red, media query green/green.
- **Chunk order:** two equal-specificity style chunks give the winner of whichever arrives last; layers with the order statement repeated in each chunk give the same winner in either arrival order; without a statement the layer that appears later wins. **Not measured:** how any bundler orders chunks.
- **Shadow boundary:** a global `p` rule does not reach a shadow `p`; `color`, `font-family` and a custom property cross; `::part()` styles a part. **Collisions:** two global `.title` rules collide (red, red); two `@scope` blocks keep green and red.
- **Governance audit:** over the parsed `cssRules` tree, 6 rules, 2 layered, 4 unlayered, 2 rules with `!important`, 1 id, depth 3 on the fixture; counting declarations instead of rules inflated `!important` from 2 to 5 because shorthands expand to longhands in the CSSOM.
- **Stacking isolation:** an inner `z-index: 9999` beat a `z-index: 10` header; `isolation: isolate` or `z-index: 0` on the component root kept it under; root `z-index: 11` put the whole component above.
- **Mutation testing:** 47 run, 41 caught in round 1 (35) plus round 2 (6); 5 equivalent edits of mine and 1 quoting crash were replaced. **Not measured:** organisational effects, other engines, bundlers, real codebases.

### From Capstone P1 — Responsive SaaS Dashboard

- **Project shape:** markup and two seed scripts given; you write only CSS; a harness clones the page into seven iframes (1280, 1024, 1023, 900, 600, 599, 360 wide, 800 high), runs twelve checks and prints `N / 12`. Starter 0 / 12; reference 12 / 12; 48 breakages of the reference, 42 caught, 6 survivors explained (three redundant defences caught when removed together, three edits the requirements do not constrain).
- **Shell:** one grid with named areas and a `--nav-w` variable (240px from 1024, 64px rail 600–1023, bottom bar below 600); the content track is `minmax(0, 1fr)`; `height: 100dvh` on the shell and `main` is the scroller; labels in the rail and bar use the visually-hidden pattern, not `display: none`.
- **Container query measured against viewport:** the sparkline showed at 900, 599 and 360 and was hidden at 1280, 1024, 1023 and 600; the card's content width (210, 209, 190, 226, 211, 242, 287px) decided it, so a media query cannot reproduce the pattern. The cards per row were 4, 2, 4, 2, 2, 2, 1 (I had predicted 3 at 1024).
- **Blow-out defences hide each other:** `minmax(0, 1fr)` on `main` and `min-width: 0` on the panels each passed when the other was removed; both removed gave 9 / 12.
- **Harness lessons:** an assertion that the table overflows at every width was wrong (it fits at 1280); the clone must strip every script or the seed runs twice; a layered reduced-motion rule beats earlier layers without `!important`.
- **Not measured:** other engines, touch, assistive technology, real forced-colours themes, widths under 360px, visual quality.

### From Capstone P2 — Component Library with Tokens and Theming

- **Project shape:** markup and a third-party sheet (loaded after yours) given; you write only CSS; a harness prints `N / 12`. Starter 0 / 12; reference 12 / 12; 46 breakages of the reference, all 46 caught. Chrome 153, 2026-11-27.
- **Contract:** `@layer vendor, reset, tokens, base, components, utilities;` first; vendor below components so a later-loaded vendor sheet still loses; moving `vendor` last failed checks 3, 4, 5 and 6.
- **Tokens:** primitives on `:root`; semantic tokens on `:root, [data-theme]` with dark values on `[data-theme="dark"]`; `[data-theme]` also paints `background` and `color`, otherwise island text keeps the page ink (the island-ink mutation survived until island contrast was measured).
- **Component API:** private variables (`--_bg`, `--_fg`, `--_h`) read a public hook (`--btn-bg`, `--card-pad`); a variant that sets the public variable leaks to nested cards, so it sets the private one.
- **Density:** one unitless `--density` multiplied into heights; compact made the medium button 32px (from 40); a nested comfortable island resets it to 40. A density of 0.5 gave a 12px drop because content floors the height, so the accepted drop is 6 to 10px.
- **Contrast measured:** tightest light pair 4.64 (success badge); all 26 pairs at 4.5 or more.
- **Harness lessons:** a contrast check passes vacuously on an unstyled page unless the background must also change; a disabled button cannot be focused; static scans (hover, motion, forced colours) prove a rule exists, not that it works.
- **Not measured:** other engines, real hover, assistive technology, real forced-colours themes, visual quality.

### From Capstone P3 — Responsive E-commerce Interface

- **Project shape:** markup (eight products, a recommendations list) and a harness given; you write only CSS; four widths (1280, 960, 640, 360), twelve checks. Starter 0 / 12; reference 12 / 12; 58 breakages of the reference, all 58 caught. Chrome 153, 2026-11-27.
- **Grid:** `repeat(auto-fill, minmax(220px, 1fr))` gave 4, 2, 2, 1 cards per row at 1280, 960, 640 and 360 (card widths 230, 317, 289, 313px); the main column is `minmax(0, 1fr)` from 960px.
- **Image box:** `aspect-ratio: 4 / 3` with `object-fit: cover` made 1:1, 3:2 and 4:3 images one ratio. With the CSS ratio removed, boxes were 287×287, 287×191, 287×215 at 360px, the ratios of the `width` and `height` attributes. Removing `src` did not change a box in this fixture because the attributes still give a ratio. **Not measured:** real loading over a network.
- **Cards:** flex column with `margin-top: auto` on the button gave equal heights and one bottom edge; a one-line title was 22px, a clamped one 45px with 90 to 112px of content hidden.
- **Stretched link:** `.title a::after { position: absolute; inset: 0 }` inside a `position: relative` card; the button needs `position: relative` and a `z-index`; the focus ring is drawn on `::after`. A half-height stretch passed the image-centre probe and was caught only after probing the price.
- **Sticky:** header at `top: 0`; filters at 72px (56 header plus 16 gap) from 960px; a grid item needs `align-self: start` to stick.
- **Harness lessons:** `elementFromPoint` returns `null` outside the frame viewport, so scroll first; mutation strings must be unique in the page, which includes the harness text; a mutation must target the element the check inspects.
- **Not measured:** other engines, touch, real image loading, `content-visibility` savings, assistive technology.

### From Capstone P4 — Data-heavy Admin Interface

- **Project shape:** markup and a seed script (200 rows, 300 feed items) given; you write only CSS; frames of 1280, 900 and 600px, twelve checks. Starter 0 / 12; reference 12 / 12; 74 breakages of the reference, all caught in the final run; nine earlier mutations were equivalent and were removed with reasons. Chrome 153, 2026-11-27.
- **Shell:** `grid-template-rows: 56px minmax(0, 1fr); height: 100dvh`; the scroll box (`overflow: auto`) fills the rest and scrolled 907 × 703 over a 1170 × 8040 table at 1280. A scroll box has a minimum size of zero, so `1fr` instead of `minmax(0, 1fr)` and removing `min-height: 0` changed nothing here.
- **Table:** `table-layout: fixed` with pixel widths on `<col>`: the sum (1170px) decided the table width even when the table `width` was 800px or 100%. Ellipsis needs `nowrap`, `overflow: hidden` and `text-overflow` on each cell.
- **Sticky:** header `top: 0` (z 2), checkbox column `left: 0`, name column `left: 40px` (z 1), corner header cells z 3; `border-collapse: separate`. Sticky cells need opaque backgrounds; row-state colours are set on `td` so the sticky cells match; a translucent selected colour fails.
- **Density:** `--row-h` 40 to 32; the compact header measured 33px with `--head-h: 28px` because the 32px sort button plus a 1px border sets a floor.
- **Containment:** `content-visibility: auto` on 300 feed items with `contain-intrinsic-size: auto 56px` matching the real 56px: the feed height stayed 16800px; a wrong placeholder (40, 80) or a missing one fails.
- **Scroll padding:** focusing a link half hidden under the header left it at −0.3px from the header bottom with `scroll-padding-top` and −9.3px without.
- **Harness lessons:** parse computed colours explicitly (a regular expression read `rgb(233, 236, 241)` as alpha 233); hit-test only cells inside the scroll box; a mutation can be equivalent for a reason worth writing down.
- **Not measured:** other engines, thousands of rows, real scroll performance, hover and touch, horizontal scroll padding, assistive technology.

### From Capstone P5 — Accessible Form System

- **Project shape:** markup (sign-up form with ARIA and `for` associations) and a harness given; you write only CSS; frames of 1200, 600 and 360px, twelve checks. Starter 0 / 12; reference 12 / 12; 83 breakages of the reference, all caught in the final run; seven equivalent mutations were removed with reasons. Chrome 153, 2026-11-27.
- **Specificity trap:** a base rule `input:not([type=checkbox], [type=radio])` took the specificity of its argument and beat `[aria-invalid="true"]`, so invalid fields stayed at 2px; wrapping the base selector in `:where()` fixed it.
- **Text that grows:** a `px` body font ignored the root font size at 200% (the first harness passed anyway); the harness now needs 28px text at 200%, and the reference uses `rem`. Targets use `min-height`, never `height`.
- **Contrast measured (reference tokens):** ink 16.06, help 7.64, error 6.09, placeholder 5.74, button text 6.84; control border 4.97 and focus ring 6.38 against the page (3 needed for non-text).
- **Custom controls:** `appearance: none` 24px checkbox and radio, a 44 × 24 switch; the checkbox's `clip-path` check mark also shaped the switch knob until `clip-path: none`; a checked-state check must normalise `none` against an identity matrix and turn transitions off.
- **Forced colours (Playwright emulation, pixel counts):** with the reference's forced-colours rule a checked checkbox had 251 non-background pixels against 184 unchecked; without the rule both were 184, so the checked state vanished; the radio still differed (264 against 204) because of its thicker border.
- **Harness lessons:** a hyphen is a break opportunity, an underscore is not; mutations that remove one of two cues are equivalent; do not forget the skip link.
- **Not measured:** other engines, screen readers, real devices, real high-contrast themes, validation, dark palettes.

### From Capstone P6 — Light/Dark Design System

- **Project shape:** markup (docs page with buttons, alerts, cards in two slots, a form, code, an RTL block, ten filler sections) and a harness given; you write only CSS; frames of 1200, 600 and 360px, twelve checks. Starter 0 / 12; reference 12 / 12; 84 breakages of the reference, all caught in the final run; four equivalent mutations removed with reasons. Chrome 153, 2026-11-28.
- **Three modes from one token set:** `:root { color-scheme: light dark }` with semantic tokens written `light-dark(var(--a), var(--b))`; `[data-theme="light"|"dark"]` only set `color-scheme`. System light and system dark gave white and rgb(20, 24, 30) with no attribute; `data-theme` won over the system in both directions (Playwright emulation).
- **`light-dark()` with `var()` in nested islands works (resolves an open item of L61):** the custom property keeps its text and each element resolves it with its own `color-scheme`; the dark island's button was rgb(138, 180, 248), the light island inside it rgb(26, 95, 194), on light and on dark systems. One engine.
- **Print:** a print rule `:root, [data-theme] { color-scheme: light }` in the last layer made a `data-theme="dark"` page print light (white, toolbar `display: none`); it wins by layer order, not by specificity.
- **Containers and RTL:** `container-type: inline-size` on `.slot`; a card is a row from 480px of container width; `border-inline-start` and `padding-inline` mirror the nav marker, flex mirrors the alert icon; any physical `left`/`right` property fails the scan.
- **Theme transition:** page and cards were between their two luminances 60ms after the switch and at the dark values after 450ms (200ms transitions); a card with no transition is the common miss.
- **Fluid type:** `h1` 28px at 360, 33.6px at 600, 48px at 1200 (`clamp(1.75rem, 1.2rem + 2.4vw, 3rem)`); `px` bounds with a `rem` preferred value passed until the preferred value was `px` too.
- **Contrast:** the tightest reference pair was the dark control border at 3.67 against 3; an alert tone colour can escape a text-contrast list through its icon, so icons are measured at 3:1.
- **Harness lessons:** resolve tokens with a probe element, never by reading the custom property text; apply `opacity` to a placeholder before measuring; require `var()` in semantic tokens; mutations at the edge of the tested widths are equivalent and say what the harness cannot see.
- **Not measured:** other engines, screen readers, real forced-colours themes, real printing, viewports over 1200 or under 360.

**Review R07 (Lessons 45–52).** A "fix" can satisfy a check without fixing the defect (`outline: 2px solid transparent` passed a width-only focus check), so test checks against plausible wrong fixes. A pinned item with `z-index: 5` covers a sticky header with `z-index: 1` unless `isolation: isolate` on its container makes the 5 local. A statically parsed `content-visibility: auto` list kept real row heights without a placeholder in Chrome 153 (measured, unexplained); keep `contain-intrinsic-size` anyway.


**Review R08 (Lessons 53–61).** Every Part B answer was run in Chrome 153: `@supports not (a) and (b)` without parentheses drops the whole rule while `not (unknown-fn(x))` is true; an unlayered component rule beats a layered utility (margin 20px against 0px) unless the component sits in an earlier layer; Angular's emulated rule and a later global `.box .t` tie at (0,2,0) and the later wins; a stretched grid item does not stick, and a sticky probe with an explicit `height` instead of `min-height` falsely stuck (my mistake); a `1fr` row gave main 1000px, `overflow: auto` gave 350px; `table-layout: auto` gave columns 290/9/9 and `fixed` 100/100/100; two inputs in a 200px `1fr 1fr` grid made 185px tracks (`scrollWidth` 370), and `width: 100%` on the inputs alone freed the tracks while `min-width: 0` alone left an input overflowing its label. Method: a broken page is validated three ways (0/8 as given, each fix alone 1/8, all 8/8) plus plausible wrong fixes at 0/8; one defect did not fail until the tokens sat on `:root, [data-theme]`; a check that reads a colour after a theme switch must wait for the `background-color` transition; a build reference was broken 30 ways, 25 caught, and the five survivors were explained (the layer statement only matters when blocks arrive in a different order; two motions cover each other).

## 2. Mental models

- **Pipeline model:** `bytes → tokens → rules (CSSOM) → match + cascade (computed style) → layout (geometry) → paint (pixels per layer) → composite (layers to screen)`. Every later topic maps onto a stage.
- **CSS as a constraint system, not a script:** you describe *conditions and preferences*; the browser resolves them.
- **Two kinds of "invalid":** invalid *at parse time* (declaration dropped, fallback line wins) vs invalid *at computed-value time* (`var()` substitution failed → property behaves as `unset`).
- **The cascade is a tournament, per property (L02):** collect matching declarations → sort lexicographically → winner = cascaded value → if none, defaulting. One element can take `color` from one rule and `padding` from another.
- **Lexicographic, not additive (L02):** the first criterion that differs decides; later criteria are never consulted.
- **Layers as chapters (L03):** inside a chapter specificity/order apply; between chapters only chapter order does.
- **Important is a reversed league table (L03):** origins, shadow contexts and layers all invert for `!important`.

- **Assembly-line model (L04):** each stage resolves what it can and defers the rest; asking "which stage produced this number?" localizes most value bugs.

- **Selectors as path queries (L05):** the subject is the element styled; everything to the left is context it must have among ancestors/previous siblings.
- **CSS reads attributes, not properties (L05):** `input[value="x"]` doesn't follow typing; use live pseudo-classes.

- **Pseudo-class = adjective, pseudo-element = sub-part (L06).**
- **`an+b` model (L06):** positions are 1-based; selected when position = `a·n+b` for integer `n ≥ 0`; `odd`=`2n+1`, `even`=`2n`, `n+4` = 4th onward, `-n+3` = first three; `:nth-last-child` counts from the end.

- **`:has()` mental model (L07):** the anchor (subject) runs a pass/fail test on its descendants/following siblings; styles apply to the anchor, not to the matched argument.
- **Specificity budget (L07):** library/base at `(0,0,0)`–`(0,1,0)` via `:where()` + layers; components `(0,1,0)`; state/variants `(0,2,0)`; no IDs/`!important`.

- **"What should this size follow?" (L08):** `px` fixed hairlines; `rem` user/root; `em`/`ch`/`lh` the text; `%`/`fr` the parent/grid; `vw`/`svh`/`dvh` the viewport; `cq*` the container.
- **CSS px (L08)** = reference pixel (visual angle), not a device pixel; `1in = 96px` by definition (physically accurate only in print); `1pt = 1.333px`, `1pc = 16px`, `1cm ≈ 37.8px`.

- **Clamp mental model (L09):** a preferred value between two fences; `min()` caps (at most), `max()` floors (at least).
- **"Who decides this size?" (L09):** you (explicit units), the content (intrinsic keywords), the container (`%`, stretch), a formula (math functions), or the device (`env()`).

- **Perceptual vs device (L10):** same HSL lightness ≠ same brightness (yellow vs blue); in OKLCH, hold `C`,`H` and step `L` for even scales.
- **Alpha vs opacity (L10):** alpha is local to a paint; `opacity` fades the whole subtree and creates a stacking context.

- **Three questions for any box (L11):** which box does the number measure? who decides it (you/content/container)? what wins when constraints disagree?

- **Name the formatting context (L12):** when layout surprises you, ask which formatting context you're in (block, inline, flex, grid) and who owns the spacing.

- **Name both (L13):** when debugging positioned UI, name the containing block *and* the nearest scroll container (sticky sticks to the scroll container; abs/fixed measure from the containing block).
- **Fonts as a pipeline (L14):** computed font properties → faces per family → face matching (stretch, then style, then weight) → per-character glyph lookup → load/timeline → shaping → layout. Name the stage before debugging.
- **Layout shift from fonts = fallback metrics ≠ web-font metrics (L14).** Every mitigation (size-adjust, overrides, `font-size-adjust`, preload, `optional`) shrinks that difference or avoids the swap.
- **Text layout mental model (L15):** ask three questions: how tall is each line (strut + inline boxes + half-leading)? where *may* it break? what happens when nothing allowed fits (`overflow-wrap`, then clip/ellipsis/clamp)?
- **Readability stack (L16):** size, leading, measure, contrast, weight/optical size, spacing; change one and re-check the others. Dense UI = fixed `rem` steps; headings/marketing = fluid.
- **Painting order mental model (L17):** outer shadow → background colour → images (last at bottom) → border → inset shadow → content → outline. Ask which *rectangle* (origin/clip/border-box) and which *layer* before debugging a visual.
- **Stacking-context checklist (L18):** when `z-index` seems ignored, walk the ancestors and read `opacity`, `filter`, `transform`, `mask`, `clip-path`, `mix-blend-mode`, `isolation`, `backdrop-filter`, `will-change`, `contain`, `position`+`z-index`; the nearest hit is the scope. (Module 7 formalises this.)

- **Positioning mental model (L19):** a positioned box = (flow status) + (reference rectangle) + (scroll behaviour). Diagnose misplaced boxes by walking ancestors for `position` and CB-forming properties, sticky by walking for `overflow`. A `relative` container is the cheapest way to give absolute children a reference.

- **Stacking mental model (L20):** every context is a sealed bundle sorted as one item among its siblings; z-index is a local sort key. Debug by walking up for contexts, not by raising numbers.

- **Overlay mental model (L21):** normal tree (stacking contexts, L20) below; top layer above, ordered by entry. Prefer native `showModal()`/popover over portals + z-index when the support floor allows; keep the old approach as a fallback.
- **Flex mental model (L22):** a flex container is a track with a start and an end. Ask three questions in order: which axis is main (direction, writing mode, direction)? how is the *free space* shared (auto margins, then `justify-content`)? how is each item aligned in its *line's* cross space (`align-items`), and how are lines spread (`align-content`)?
- **Flex sizing mental model (L23):** each item has a base size, grow, shrink and a min/max window; the container pours (grow, by factor) or squeezes (shrink, by factor × base) and freezes items that hit their window, looping until none do. `min-width: auto` is a hidden window floor unless the item scrolls.
- **Flex recipe mental model (L24):** each pattern has one weight-bearing line (`flex: 1`, `margin-top: auto`, `min-width: 0`, `min-height: 0`, `align-self: flex-start`); when it breaks, check that line first, then walk the ladder.
- **Grid mental model (L25):** a spreadsheet you define on the container, then place items into; decide placement first, sizes second. `gridReport($0)` shows resolved lines, because computed `grid-column` keeps what you wrote.
- **Grid track sizing (L26):** use `minmax(0, 1fr)` for content columns; `min(100%, W)` inside `minmax()` for responsive card grids; `trackAudit($0)` reports overflowing or leftover track space.
- **Areas and subgrid (L27):** areas are rectangles of cells; use `areaReport($0)` to find unknown names; subgrid shares the parent's tracks, so spanning items align across nested components.
- **Flex vs grid (L28):** grid for regions and aligned lines, flex for content rows; app shell = definite height + `minmax(0, 1fr)` rows/columns + `overflow: auto` on the scroller; `layoutCheck($0)` flags ragged flex lines and horizontal overflow.
- **Responsive (L29):** always `<meta name="viewport" content="width=device-width, initial-scale=1">`; mobile-first with range syntax and `em`/`rem` breakpoints; content-driven breakpoints; respect `prefers-*`; gate hover with `(hover: hover)`; layout in CSS, not in `matchMedia` during render.
- Always set `width`/`height` (or `aspect-ratio`) on images; the pair `max-width: 100%; height: auto` is the baseline (L30).
- `sizes` is a promise the browser believes: write it from the real layout and update it with the layout (L30).
- Lazy-load below the fold only; never the LCP image (L30).
- Put `container-type` on a wrapper and query from inside; the container is never matched by its own `@container` rule (L31).
- Component adaptation → container query; page layout and user preferences → media query; column count only → intrinsic grid (L31).
- Put a BEM modifier after the rules it modifies; class attribute order never matters (L32).
- Put your own CSS and third-party CSS in layers, or utilities in a layer will lose to unlayered rules (L32).
- CSS Modules and shadow roots isolate names/trees; they do not change specificity or bundle-order effects (L32).
- Declare the layer order once at the top and layer every import, or unlayered CSS wins everything (L33).
- Native nesting does not concatenate (`&__x`); `&` takes the maximum specificity of its list (L33).
- In `@scope`, specificity beats proximity, proximity beats source order, layers beat scope (L33).
- A fallback covers only a missing variable, never a wrong one (L34).
- `var()` is resolved on the element that declares the custom property containing it (L34).
- `var()` cannot appear in media queries, selectors, property names or inside `url()` (L34).
- A registration needs an absolute initial value (unless syntax is `*`) and must be in the document, not a shadow root (L35).
- `light-dark()` needs `color-scheme: light dark` on an ancestor to follow the user (L35).
- Re-declare semantic tokens in theme scopes or the old value sticks (L35).
- A transform changes paint, not layout; a transformed ancestor contains fixed children and creates a stacking context (L36).
- A transition needs a before-change style and an interpolable value: none on new elements, from `auto` or from `display: none` (L36).
- `overflow: hidden` or `opacity < 1` flattens a `preserve-3d` scene (L36).

## 3. Rules worth remembering

- Whitespace is insignificant between tokens (but not inside strings/URLs, and required around `+`/`-` in `calc()`).
- Property names, keywords and at-rule names are ASCII case-insensitive; **class/ID matching is case-sensitive in standards mode**; custom property names are case-sensitive.
- Only `/* … */` comments exist. `//` is not a comment.
- An unrecognized declaration is dropped; the rest of the block still applies.
- An **invalid selector in a comma-separated list invalidates the entire rule** (except inside forgiving lists like `:is()`/`:where()`).
- Shorthands reset all of their longhands.
- Missing `<!DOCTYPE html>` triggers **quirks mode**.
- **Cascade order (L02):** relevance → origin & importance → context (shadow) → inline `style` → layers → specificity → scope proximity → order of appearance.
- **Origin/importance, low→high (L02):** normal UA < normal user < normal author < animations < important author < important user < important UA < transitions.
- `text-decoration` is not inherited but is drawn through inline descendants; `visibility` inherits; custom properties inherit.
- `display: initial` on a `div` → `inline` (spec initial value); `revert` → `block` (UA value).
- **Specificity (L03):** A = IDs; B = classes, attributes, pseudo-classes; C = types, pseudo-elements. Compare columns left to right; never add as one number.
- Zero contributors: `*`, combinators, `:where()`, at-rule wrappers (`@media`, `@layer`, `@supports`).
- `:is()`, `:not()`, `:has()` = specificity of their most specific argument (even a non-matching one); `:nth-child(n of S)` = pseudo-class + most specific `S`.
- `:root` `(0,1,0)` beats `html` `(0,0,1)`; `[id="x"]` is `(0,1,0)`, `#x` is `(1,0,0)`.
- Native nesting: `&` acts like `:is(parent list)`, so one ID in a parent list raises every nested rule.
- Source order is the last tiebreaker; `@import`ed content counts as earlier; `adoptedStyleSheets` come after document sheets. LVHA ordering exists because link states tie on specificity.
- `!important` covers all longhands of a shorthand; is ignored inside `@keyframes`; inline `!important` beats stylesheet important (same origin).
- Layers: order = first appearance (declare `@layer a, b, c;` first); later layer wins; **unlayered beats layered** (normal); important reverses (earliest layer wins; layered important beats unlayered important); inline is checked before layers; layers never change specificity.
- Cascade layers are widely available in evergreen browsers since early 2022 (verify current data for your audience).

- **`em` (L04):** for `font-size` it is relative to the parent's computed font-size; for every other property, to the element's own. `rem` = root computed font-size.
- Percentages and `auto` stay as-is when computed; `calc()` with a percentage stays a `calc()`; viewport units compute to lengths; URLs compute to absolute URLs.
- Computed `border-width` is `0` when `border-style` is `none`/`hidden`; `border-width: medium` computes to a length.
- Floated/absolutely-positioned elements get **blockified** computed `display`.
- `getComputedStyle` on `display: none` elements returns computed (not used) values for layout-dependent properties.
- **CSS-wide keywords (L04):** `initial` = spec initial (`display` → `inline`, `color` → `CanvasText`); `inherit` = parent's computed; `unset` = inherit if inherited else initial; `revert` = previous origin (UA default; if none, behaves as `unset`); `revert-layer` = previous layer.
- `var()` failure is IACVT → property behaves as `unset` (not the earlier declaration); `var(--x, fb)` covers only a *missing* variable.
- Transitions interpolate computed values, so `auto` can't be transitioned (workarounds: grid rows `0fr→1fr`, bounded `max-height`, `interpolate-size`/`calc-size()` where supported).

- Class matches whitespace-separated **tokens**; `[class="btn"]` is an exact whole-attribute match.
- Attribute operators: `=` exact · `~=` word in whitespace list · `|=` exact or `val-` prefix · `^=` prefix · `$=` suffix · `*=` substring; `[a^=""]`, `[a$=""]`, `[a*=""]` match nothing; `i`/`s` flags control case.
- Combinators: space = descendant, `>` = child, `+` = next element sibling, `~` = later sibling; forward-only, element-only; no parent/previous without `:has()`; whitespace around `> + ~` optional; `.a .b` ≠ `.a.b`.
- Identifiers can't start with a digit; escape `:`/`/` etc. (`.md\:flex`, `.\32 xl\:p-4`); `CSS.escape()` in JS.
- Attribute names are case-insensitive for HTML elements; some HTML attribute *values* are case-insensitive by spec (use `i` flag to be explicit).
- Selectors compound specificity: `.field input[aria-invalid="true"] + .error` = `(0,3,1)`; combinators add nothing.

- `:nth-child` counts **all element siblings** (any tag, including hidden ones); `-of-type` counts by tag; `:nth-child(n of S)` counts only siblings matching `S` (specificity = pseudo-class + `S`).
- `p:first-child` = paragraph that is the first child of *any* kind (not "first paragraph" → `p:first-of-type`).
- `:focus` matches after mouse clicks; `:focus-visible` = browser decides a ring is needed (keyboard, text fields); `:focus-within` = element or descendant focused; `:hover` includes ancestors and is unreliable on touch.
- `:visited` is limited to color-like properties; alpha ignored; `getComputedStyle` reports unvisited.
- `:invalid` flags required fields on load; use `:user-invalid`/`:user-valid` (newer; verify), or `:not(:placeholder-shown):invalid`, or `aria-invalid`/`data-touched`.
- `::before/::after` need `content`, are inline by default, aren't in the DOM, aren't event targets or combinator targets, don't apply to replaced elements (`img`, `input`); they inherit from the originating element.
- `::first-line`, `::first-letter`, `::marker`, `::selection` allow only limited property sets.
- Unknown pseudo → whole rule invalid: don't mix `::-webkit-*`/`::-moz-*` with standard pseudos in one list.
- Use double-colon for pseudo-elements; legacy `:before/:after/:first-line/:first-letter` still work.

- Specificity: `:is()`, `:not()`, `:has()` = most specific argument; `:where()` = 0; `:not(.a, #b)` = `(1,0,0)` but `:not(.a):not(#b)` = `(1,1,0)`; position of `:where()` decides how much weight the rest keeps (`:where(.p) a` vs `.p :where(a)`).
- Forgiving (invalid args dropped individually): `:is()`, `:where()`. **Not forgiving** (invalid arg or unsupported feature kills the rule): `:not()`, `:has()`, ordinary lists. No pseudo-elements inside `:is()/:where()/:not()/:has()`; no `:has()` inside `:has()`; `:has()` doesn't cross shadow boundaries.
- `:not(.a .b)` matches everything except `.b`-inside-`.a` (including non-`.b` elements); use `.b:not(.a .b)` for "`.b` not in `.a`". `:not(:has(x))` ≠ `:has(:not(x))`.
- Relative selectors in `:has()`: `:has(img)` descendant, `:has(> img)` child, `:has(+ p)` next sibling, `:has(~ p)` later sibling.
- Feature detection: `@supports selector(:has(img))`, `CSS.supports('selector(:has(*))')`; unsupported-selector rules are simply dropped.
- Selector performance: right-to-left matching with indexing; cost comes from broad right-most selectors, huge DOMs and expensive invalidations (toggling attributes on `<html>`); measure (Performance panel, selector stats) before changing anything.

- `em` = own font-size (parent for the `font-size` property); `rem` = root; `ch` = width of "0"; `lh` = element's line-height; `rlh`/`rem`-family = root equivalents; `ex`/`cap`/`ic` rarely needed.
- Viewport: `vh` on mobile ≈ large viewport; `svh` = toolbars shown (smallest); `lvh` = toolbars hidden (largest); `dvh` = current (resizes during scroll). `sv*/lv*/dv*` Baseline newly available since 2023. Fallback pattern: `min-height: 100vh; min-height: 100dvh;`.
- `100vw` includes the vertical scrollbar → horizontal overflow; use `100%`. `vw`-only font sizes ignore zoom; combine with `rem` in `clamp()`.
- Container units `cqw/cqh/cqi/cqb/cqmin/cqmax` need `container-type`; otherwise fall back to small viewport units.
- Percent references: `width` → containing block width; `height` → containing block height (only if definite); **all padding/margin sides → containing block width**; `font-size` → parent font-size; `line-height` → own font-size; `border-radius` and `translate()` → own box.
- `0` may drop its unit only for lengths (times need `0s`); `calc(1px + 0)` invalid; bare numbers aren't lengths.
- Browser zoom scales everything; the user's default font-size setting only moves root-relative units — never set `html { font-size: 16px }`; `62.5%` root respects the setting but changes `rem` meaning for all third-party CSS.
- Media queries in `em`/`rem` are relative to the browser's initial font size (L29).

- **`calc()` syntax (L09):** spaces required around `+`/`-`; unitless `0` is a number (write `0px` inside `min/max/clamp/calc`); `*` needs a number operand; intrinsic keywords (`min-content`…) are not allowed inside `calc()`.
- **Resolution stages (L09):** `rem`/`px` parts are pixels at computed time; `%` parts wait for layout; `getComputedStyle(el).width` returns the used px, never the `calc()` string.
- **Fluid type (L09):** slope = `(S2−S1)/(W2−W1)`; intercept = `S1 − slope×W1`; preferred = `intercept(rem) + (slope×100)vw`. Include a `rem` term; keep MAX/MIN modest (convention ≈ 2.5×); `vw` includes the scrollbar.
- **`env()` (L09):** non-zero insets generally need `viewport-fit=cover` (behavior varies by browser/display mode: test on devices); always give a fallback value and, for older engines, a prior plain declaration.

- **Fallback lines (L10):** a syntactically unknown color function is dropped at parse time (fallback line wins); `var()` is accepted at parse time and fails later, so the previous line does **not** save you.
- **`color-mix()` percentages (L10):** one given → other is the complement; both given and sum < 100% → scaled to 100% and alpha multiplied by the sum. Always write `in <space>`.
- **Gradient stop fix-up (L10):** no position → first 0%, last 100%, others evenly spaced; a position smaller than an earlier one is raised to the largest earlier position (hard stop); `red 0 50%` = two stops; a bare `%` between colors is a midpoint hint.
- **Hue direction (L10):** `shorter` (default) takes the ≤180° arc; `longer` the other; red→blue in OKLCH: shorter via magenta, longer via yellow/green/cyan.
- **Contrast (L10, WCAG 2.x):** normal text 4.5:1, large text 3:1, UI components 3:1, AAA text 7:1; `#767676` on white = 4.54:1; `#777` = 4.48:1 (fail); red on white = 4.0:1. Compute on the *composited* result; don't use color alone. APCA is a proposal, not the standard.
- **Support (L10):** `oklch()` Baseline widely (May 2023); `color-gamut` Feb 2023; `color-mix()` Baseline 2023; `light-dark()` May 2024; gradient `in <space>` 2024-06-11; relative color syntax and `contrast-color()`: re-check.

- **Sizing (L11):** `width: 100%` + padding/border under `content-box` overflows; prefer `border-box` or `width: auto`. `auto` margins don't center vertically in normal flow. `margin-right` on a fixed-width block is recomputed. `min-width` beats `max-width`.
- **`margin-trim` (L11):** Safari since 16.4; other engines moving (re-check); the `inline*` values were dropped from the current grammar. Use as enhancement with a `:first-child/:last-child` fallback.
- **Framework (L11):** Angular component hosts and unknown/custom elements are `display: inline` (set `:host { display: block }`); Tailwind Preflight sets `border-box` and `border: 0 solid` globally.
- **Debugging (L11):** read used values: `getComputedStyle(el).width/marginRight`, `getBoundingClientRect()` (border box), `offsetWidth`, `clientWidth`, `scrollWidth`; temporary `* { outline: 1px solid red }` doesn't shift layout.

- **Prevent parent/child collapse (L12):** `border` (even transparent), `padding` (even `1px`), BFC (`flow-root`, `overflow`, `contain: layout`), flex/grid parent; **not** `position: relative` or `opacity` (stacking context ≠ BFC). A definite `height`/`min-height` on the parent stops last-child bottom collapsing.
- **Image descender gap (L12):** inline replaced box on the baseline + strut descender space; fix with `display: block`, `vertical-align`, or `line-height: 0` on the container. **Inline-block gaps** come from collapsed whitespace; use flex + `gap`.
- **Float containment (L12):** floats leave flow, so the parent collapses; fix with `display: flow-root` (clean), `overflow` (side effects) or clearfix (legacy). Floats blockify `display`; today they're for text wrap (`shape-outside`).
- **Framework (L12):** wrapper `div`s and Angular hosts are real boxes (hosts default `display: inline`); Fragments add none; `display: contents` needs a11y testing; Tailwind `flow-root`, `space-y-*` (margin-based) vs `gap-*` (needs flex/grid).

- **Overflow (L13):** `overflow-x: hidden` on wrappers/body hides symptoms and breaks `position: sticky` (the wrapper becomes the scroller); fix the cause (`100vw`, wide `pre`, long URL) or use `clip` (verify). Ellipsis needs `overflow` ≠ `visible` + `white-space: nowrap` + `text-overflow: ellipsis`, and `min-width: 0` on a flex item. Scroll containers have automatic min size 0 in flex/grid.
- **Containing blocks (L13):** `position: fixed` inside a `transform`/`filter`/`contain` ancestor isn't fixed to the viewport; overlays belong in a portal (React `createPortal`, Angular CDK Overlay). Absolute children need `position: relative` on the intended host.
- **Images (L13):** always set `width`/`height` attributes + `max-inline-size: 100%; block-size: auto`; forcing both dimensions distorts (`object-fit: fill`), use `cover`/`contain`. Modal scroll lock (`body{overflow:hidden}`) causes a classic-scrollbar jump: `scrollbar-gutter: stable`.
- **(R02)** A flex item whose own `overflow` is not `visible` has an automatic minimum size of `0`, so ellipsis on the item itself works without `min-width: 0`; the `min-width: 0` fix is for when the overflow is on a *child* of the item.
- **(R02)** In an over-constrained block (`width` + margins ≠ container), the used `margin-right` is recomputed (ltr). Observed in Chrome 153: `getComputedStyle().marginRight` still reports the declared value; measure with `getBoundingClientRect()`.
- **Weight matching (L14):** request 400–500 → try up to 500 then down; below 400 → down first; above 500 → up first. `bolder`/`lighter` depend on the **parent** (measured: 400→700/100, 600→900/400, 900→900/700).
- **Names (L14):** generic keywords are **unquoted** (`"sans-serif"` is a family name); unquoted names must be identifier sequences (`2Fast` and `Red/Black` are invalid, `"2Fast"` is fine). `system-ui` is broadly supported; `ui-sans-serif` & co. are not in Chrome (caniuse, ≤154).
- **Variable-font precedence (L14):** `font-variation-settings` beats the high-level property for that axis (measured: weight 300 + `"wght" 800` = the 800 width); it is all-or-nothing, so drive axes with custom properties. Always declare `@font-face` ranges, even if one browser is lenient.
- **Unitless line-height (L15):** set `line-height` as a number on `body`; a percentage/em on `body` is inherited as a fixed length. Never fix the *height* of text containers; use `min-height`/`lh`.
- **Flex/grid overflow from long strings (L15):** `overflow-wrap: anywhere`, or `min-width: 0` plus wrapping/ellipsis; `break-word` alone does not shrink the item.
- **Order of shorthands (L15):** a later `text-wrap` re-enables wrapping that `white-space: nowrap` disabled; a later `font` removes `line-height`.
- **Support habit (L15):** `balance`/`pretty`, `hyphens`, `text-box` are enhancements; make the page acceptable without them.
- **Fluid type policy (L16):** root `100%`, tokens as `clamp(rem, rem + slope·vw, rem)`, ratio cap, unitless leading, `.prose` measure in calibrated `ch`, and a zoom + default-size test.
- **Test routine (L16):** zoom 200%/400%, default font 24–32px, 320px and wide viewports, long translations/CJK, WCAG 1.4.12 override, 45–75 characters per line.
- **Visual-style rules (L17):** radius/shadow/ring tokens (layered low-alpha shadows, negative spread on the big layer); `outline` + `:focus-visible` for focus (shadow rings vanish in forced colors; verify), never `outline: none` alone; `<img>` for content, `background` for decoration; `drop-shadow` only for non-rectangular shapes; `1px` hairlines; animate a pseudo-element's `opacity` instead of shadow values.
- **Effects rules (L18):** put effects on leaf/component elements, not on page wrappers holding `fixed` UI or portals; `isolation: isolate` to scope `z-index` and blends; `visibility`/`display`/`inert` (not `opacity: 0`) to remove interaction; `filter: none` to reset; fallback for `backdrop-filter`; `border-radius` before `clip-path`; animate `opacity`/`transform`, not blur radius; overlays that decorate need `pointer-events: none`.

- **(L19)** Give absolute children a positioned container on purpose; use `inset` and logical insets; keep `transform`/`filter`/`contain` off wrappers of fixed UI; use `overflow: clip` (not `hidden`) on wrappers that must not become scroll containers; set a sticky inset and `align-self: start` in flex/grid; add `scroll-margin-top` under sticky/fixed headers; use grid stacking when you only need layers.

- **(L20)** Isolate components with `isolation: isolate`; keep local z-index tiny and global layers as tokens; prefer DOM order; portal or top layer for app-wide overlays; give the hovered/active ancestor the z-index, not the child; never add `opacity`/`transform`/`will-change` to wrappers casually; decorative `z-index: -1` only inside a context parent.
- Writing a check that passes a transparent or zero-effect "fix" (R07).
- **(L53)** Choose the cheapest mechanism; write the base first and the enhancement second; parenthesise every combined condition; keep one target list for every tool; read the built CSS for fallbacks that matter; keep Sass only for what native CSS cannot do.
- **(L54)** Layer the global CSS and leave modules unlayered; never rely on file order between unlayered sheets; pass runtime values as custom properties; make the first client render equal the server render; read the built CSS; test navigation paths, not only direct loads.
- **(L55)** Style a component only from inside; expose variation through inputs, host classes and custom properties; ship design-system CSS in a layer; never select on `_ngcontent`/`_nghost`; prefix any `::ng-deep` with a scoped wrapper; review `ViewEncapsulation.None` for bare element selectors.

- **(L21)** `showModal()` for blocking decisions, popover for non-blocking UI; label dialogs and give a visible close; reset UA margin/inset when anchoring; animate with `@starting-style` + `allow-discrete` + `overlay` and respect `prefers-reduced-motion`; add a coordinate-based light-dismiss fallback; open modals only after hydration; keep z-index tokens for everything outside the top layer.
- **(L22)** Name the axes before choosing a property; centering needs `justify-content` + `align-items` (not `place-content`) in flex; `margin-inline-start: auto` pushes one item; `gap` for spacing; make centering overflow-safe with `safe center` or auto margins; don't use `order` to change reading order.
- **(L23)** Prefer the `flex` shorthand; `flex: 1; min-width: 0` for fluid items with unknown content; `flex: none` for rigid items; `flex: 1; min-height: 0; overflow: auto` for the scrolling child of a column; put gap into wrapped bases with `calc()`; use grid `minmax(0, 1fr)` for truly equal tracks.
- **(L24)** Put `min-width: 0` on the flex item that truncates; `min-height: 0` on every flex ancestor in a scroll chain; `align-self: flex-start` for sticky/images; give form controls `min-width: 0`; prefer grid when columns must line up; set `:host { display: flex }` in Angular components; don't hide overflow on the container.
- Spans are counted in **lines**, not tracks: `2 / 4` covers two tracks (L25).
- `1 / -1` only reaches the end of the explicit grid (L25).
- With `fr`, subtract the gaps before splitting (L25).
- `dense` can desync visual order from DOM/Tab order (L25).
- `repeat(3, 1fr)` for content columns causes blowout; use `minmax(0, 1fr)` (L26).
- `0.5fr 0.5fr` does not fill the row (L26).
- Percentage tracks plus `gap` overflow (L26).
- `minmax(W, 1fr)` without `min(100%, W)` overflows narrow containers (L26).
- Non-rectangular or uneven `grid-template-areas` rows silently drop the declaration (L27).
- A typo in a `grid-area` name creates implicit tracks instead of an error (L27).
- `place-self`/`place-items` take `<align> <justify>` (L27).
- Expecting a nested grid to align with its parent without `subgrid` (L27).
- Using flex wrap for galleries and fighting the ragged last line (L28).
- `1fr` shell rows without `minmax(0, 1fr)`/`overflow` make the page scroll instead of `main` (L28).
- Expecting flex-style percentages in grid: they resolve against the area (L28).
- Missing viewport meta makes mobile queries see 980px (L29).
- Overlapping `min-width`/`max-width` at the same value (L29).
- Missing parentheses or `and not (…)` turn a query into `not all` (L29).
- Assuming `em` in a query follows your CSS font-size (L29).
- Hover-only UI with no touch path (L29).
- **(L30)** `max-width: 100%` without `height: auto` · no `width`/`height` (shift) · `w` descriptors without `sizes` · copied `sizes` for a different layout · lazy-loading the LCP image · `data:` URIs in `srcset` · mixing `x` and `w` descriptors · `object-fit: cover` on a box with no ratio · `<picture>` where `srcset` suffices · assuming the browser measures the rendered size to pick the file.
- **(L31)** Styling the container from its own query · missing `container-type` · container collapsing to width 0 (flex item, `inline-block`, `float`, `auto` column) · `container-type: size` without a height · container on an inline or `display: contents` element · unnamed queries in nested containers · `em` thresholds assumed to be root-based · expecting a positioning context from `container-type` · `style(display: grid)` · scroll-state queries without a fallback.
- **(L32)** Modifier before its element rule · nesting inside BEM blocks · expecting class order to matter · layered utilities beaten by unlayered component CSS · third-party CSS imported without a layer · assuming CSS Modules fix specificity · relying on bundle order · expecting outside selectors to reach a shadow root · `!important` utilities everywhere · conventions without a linter.
- **(L33)** Unlayered rules beating layers · third-party CSS without `layer()` · layer statements scattered across files · `!important` in layers reversing order · Sass-style `&__title` · deep nesting · forgetting `&` = max specificity of the list · bare selectors in `@scope` not matching the root · expecting `@scope` to beat layers or specificity · assuming inline styles are untouchable by stylesheet `!important`.
- **(L34)** Fallback for a wrong value · expecting an earlier declaration after IACVT · name typos and case mismatches · `var()` in media queries/selectors/`url()` · expecting `2em` in an unregistered variable to resolve at its declaration · `el.style['--x']` · believing `all: unset` removes variables.
- **(L35)** `@property` without initial value, with `1em`, or in a shadow root · `light-dark()` without `color-scheme` · overriding only primitive tokens · expecting an unregistered variable to animate · `light-dark()` for lengths · assuming registered and unregistered `light-dark()` variables resolve in the same place.
- **(L36)** Expecting layout to follow a transform · wrong function order · transform on a non-replaced inline element · `scale:` together with `transform: scale()` multiplies · `perspective` on a grandparent · flattening `preserve-3d` with `overflow`/`opacity` · expecting transitions on new elements or from `auto` · `transition: all` · mismatched transform lists that do not spin.
- **(L37)** Delayed entrances use `both`/`backwards`; easing is per keyframe interval; an animation beats normal and inline declarations, only `!important` beats it; the later animation wins on one property, so use individual transform properties or `animation-composition`; changing the name restarts, changing the duration does not; reduced-motion queries report a preference and you write the alternative; code waiting for `animationend` needs a fallback.
- **(L38)** Write `animation-timeline` and `animation-range` after the `animation` shorthand; use fill `both` on view-timeline reveals; `timeline-scope` on a common ancestor for named timelines; `allow-discrete` per property inside the `transition` shorthand; unique `view-transition-name`s; one reduced-motion override covering all three view-transition pseudo selectors; guard scroll-driven rules with `@supports`.
- **(L39)** Alt-text form for icon `content` (single-value fallback first; empty alt for decoration); one `:focus-visible` rule for rings, never `outline: none` without a replacement; every `:hover` style gets a `:focus-visible` twin; `pointer-events: none` only for click-through decoration; tooltips reachable by keyboard and associated with the control (`aria-describedby`); `counters()` for numbering; check support for `::marker`, alt text and hint popovers.
- **(L40)** `appearance: base-select` guarded by `@supports`; one reset (`font: inherit`, `box-sizing`); `accent-color` on `:root` before any `appearance: none`; keep the real input and never `display: none` it; every custom control gets a size, a `:focus-visible` ring and states that use system colours, a border or a position; errors on `:user-invalid`; `role="switch"` for switches; clamp `field-sizing: content`; set `color-scheme` where the theme is set.
- **(L41)** Declare intrinsic preferences and let the parent decide; global `box-sizing: border-box` plus `width: stretch` (with a `-webkit-fill-available` fallback) for fill-with-margins; give percentage children a real reference (explicit height, absolute with both insets, flex or grid stretch), not a long `height: 100%` chain; always write the doctype; length padding in shrink-wrapped boxes; `img { max-width: 100%; height: auto }` knowing it contributes 0 at min-content; `contain-intrinsic-size` for skipped sections; `interpolate-size` only with an instant fallback.
- **(L42)** Give images `width`/`height` attributes plus `height: auto`; use `aspect-ratio` for other boxes; `auto <ratio>` only when the natural ratio should win; decide whether content may grow a ratio box (`min-height: 0` or `overflow`); `object-fit` and `object-position` change painting only; snap alignment on items, `scroll-padding` on the scroller, `scroll-margin` on targets; the sticky-header offset as `scroll-padding-top` on `html` from the same custom property as the header height; `proximity` unless every position must stop; snap events and `scroll-initial-target` as enhancements only; guard `scroll-behavior: smooth` with `prefers-reduced-motion: no-preference`; test with classic scrollbars.
- **(L43)** Write spacing, borders, alignment, floats, insets and sizes in logical terms; never mix a physical and a logical longhand in one rule; put `lang` and `dir` on `<html>` (and on embedded foreign text); `:dir()` reads `dir`, not CSS `direction`; wrap user-generated text embedded in sentences in `<bdi>`; flip icons and transforms with `:dir(rtl)`; test vertical text with the real script; give vertical boxes a definite block-axis space when wrapping must be predictable; use `columns: <width> <max>`, `column-span: all` for headings and `break-inside: avoid` on figures and cards; avoid fixed-height columns or add `column-wrap` as an enhancement.
- **(L44)** Ship a feature by tier **and** failure mode: base experience first, enhancement inside `@supports` placed after the base rule; give anchored boxes fallbacks and a unique name or `anchor-scope`, and `inset: auto; margin: 0` when a popover uses `anchor()` offsets (not needed for `position-area`, measured); set anchors explicitly for script-opened popovers; wrap `interpolate-size` in `prefers-reduced-motion: no-preference`; date every support claim.
- **(L45)** Focus: a transparent outline plus a ring colour, offset so a parent cannot clip it, in a base-layer `:focus-visible` rule. Type: `html { font-size: 100% }`, `rem`, unitless line-height, `min-height` not `height` on text. Layout: `flex-wrap`, `auto-fit` with `min(100%, …)`, `max-width: 100%`, `overflow-wrap`. Targets 24 × 24 minimum; reduced motion, contrast and forced colors in their own media blocks.
- **(L46)** Decide who still needs the content, then pick the mechanism (space, paint, focus, findable, tree). Never `aria-hidden="true"` on a tabbable control: add `inert`, `hidden` or `tabindex="-1"`. Reset `[hidden] { display: none !important }`. A visually-hidden utility plus a reveal-on-focus variant for skip links. Keep DOM order equal to reading order; `reading-flow` is an enhancement with a fallback. No positive `tabindex`. `scroll-padding-top` equal to the sticky header height. `contain-intrinsic-size` with `content-visibility: auto`. Audit in CI, then Tab through by hand.
- **(L47)** Serve CSS as UTF-8 with an HTTP charset and put `<meta charset>` first. Keep critical CSS render-blocking and non-critical CSS on a non-matching `media` or late. Read the CSSOM, not `textContent`, after script edits it. Put toggled state on the narrowest ancestor that covers what changes, avoid `*` and broad `:has()` subjects in rules tied to it, and batch writes before one read. Time in your own page before believing a number.
- **(L48)** Animate `transform`, `opacity` (and, measured in Chrome 153, `background-color`) for movement and fade; test any other property by blocking the main thread for a second. Hint with `will-change` just before motion and remove it after; never promote everything. Do not put `transform`, `filter`, `perspective` or `contain: paint/layout` on an ancestor of a `fixed` element you want fixed to the viewport. Group layout reads, then writes. Use `content-visibility: auto` with `contain-intrinsic-size` on long off-screen lists and `contain: content` on independent widgets.
- **(L49)** Record the tool settings (throttling, trace categories, headless) with every measurement. Combine a field observer (`layout-shift`, `long-animation-frame` over http(s)) with a lab trace. Classify a long frame before fixing it: script, forced layout or rendering. Use invalidation tracking and selector stats to find why a class change is expensive. Keep overlays off during timing runs. Verify Chrome-only findings in each engine you ship to.
- **(L50)** Name the clock (first paint, DOMContentLoaded, load) before optimizing. Keep head CSS small; inline only what the first view needs; no `@import` in production CSS. Preload fonts with `crossorigin` and the exact URL the CSS uses. Pick `font-display` for the trade-off and match the fallback with `size-adjust` plus overrides, then verify zero shift. Treat unused-CSS numbers as leads.
- **(L51)** Measure, change one thing, measure again, and report spread. Put `content-visibility: auto` with a realistic `contain-intrinsic-size` on repeated below-the-fold blocks only. Use `contain: content` for real independence and check for clipping. Fix thrash before containment. Use `hidden="until-found"` for collapsed content that must stay searchable.
- **(L52)** Write the disagreement first; ask the browser before guessing; change one thing; reduce to one-minimal and keep the reduced case; record the cause. With layers, never reach for `!important` before reading the trace (important reverses layer order). Debug stacking from the context chain, not by raising `z-index`. Give flex items that hold long content `min-width: 0`.
- **(L56)** Compare approaches by output with one spec, name the version, say "measured once"; keep dynamic values in custom properties so rules stay finite; put utilities and library CSS in layers; remember order, not weight, differs between approaches; treat maintenance status as Reported and re-check it.
- **(L57)** Write complete class strings or map state to them; keep runtime values in custom properties; declare layer order whenever you split Tailwind imports; use `@theme` tokens, not arbitrary colours, if you want re-theming; decide by hard constraints, then weights, then a measurement.
- **(L58)** One explicit scroller per shell: `main { overflow: auto }` in a `minmax(0, 1fr)` row; `align-self: start` on sticky grid items; `overflow: clip` instead of `hidden` on wrappers; share the header height as a custom property for `top` and `scroll-padding-top`; container queries for components in slots; `scrollbar-gutter: stable` and `overscroll-behavior: contain` on inner scrollers.
- **(L59)** Wrap wide tables; cell-level sticky with opaque backgrounds, explicit z-indices (corner > header > column > body) and `border-collapse: separate`; `min-width: 0` on controls and fieldsets in grid/flex; `font: inherit` on controls; subgrid for label alignment; `:has(:user-invalid)` for messages; one custom property for the header height driving `top` and `scroll-padding-top`; check the font has `tnum`.
- **(L60)** Prefer native `<dialog>`, `popover`, `<details name>`; add the scroll lock yourself; write `inset: auto` on anchored popovers and give them fallbacks; set `interpolate-size` to animate details; respect `prefers-reduced-motion`; keep hover tooltips redundant; treat CSS-only tabs as conveniences and use ARIA tabs with script when semantics matter; feature-detect new features.

- **(L61)** Declare tokens in a layer earlier than the layers that override them · components read a public hook with a semantic default and resolve it into a private variable on every instance; variants override the private variable · re-declare semantic tokens on `:root, [data-theme]` or use `light-dark()` and set only `color-scheme` per scope · pick one derived-state recipe · register colour tokens if the theme switch should animate · keep a border in forced colours · test token pairs for contrast per theme and test the test.

- **(R08)** Validate a review page three ways and with wrong fixes · read computed colours only after transitions settle · state which of two alternative fixes is actually sufficient (`width: 100%` against `min-width: 0` on inputs) only after testing each alone · do not give an element an explicit `height` when the probe depends on stretching.

- **(L62)** Answer with a prediction, a mechanism, a check, a trade-off and an untested caveat · `border-box` is a convention, not a default · `z-index` is local to a stacking context · fix flex and grid overflow at the automatic minimum size (`min-width: 0` or `overflow`), not with widths · align card footers with auto margins or subgrid · escape clipping with the top layer.
- **(L63)** Describe a bug by its mechanism with a probe: dropped declaration, unset `var()`, `100vw` plus scrollbar, a dead scroll container for sticky, order of media queries · name the properties in a transition · hide with `visibility`, `display` or `inert`, not `opacity` · draw focus with `outline` on `:focus-visible` and leave room for it · give `scroll-padding-top` to pages with sticky headers · say what a timing or an emulation does not show.
- **(L64)** Start an architecture answer from the failure to prevent and the constraint · put vendor and legacy CSS in layers below your components and declare one order statement in every chunk · keep rules at one class and escalate with layers · name the exit condition · label judgment as judgment.
- **(P1)** Content tracks are `minmax(0, 1fr)`; components adapt to their container, the shell to the viewport; hide labels visually, not with `display: none`; assert behaviour at several widths, not one; a harness result is evidence, so also do the manual keyboard, zoom and forced-colours checks.

- **(P2)** Layer statement first with the third-party layer lowest · semantic tokens on `:root, [data-theme]` and the island paints its own surface and ink · components read semantic tokens, public hook plus private variable · density as one unitless property reset by nested islands · derive hover and tints with `color-mix()`.

- **(P3)** `auto-fill` plus `minmax(220px, 1fr)` and a `minmax(0, 1fr)` main track · one `aspect-ratio` plus `object-fit: cover` for mixed image ratios · flex-column cards with `margin-top: auto` · a stretched link with the button above it and the ring on `::after` · hover inside `(hover: hover)`.

- **(P4)** A one-screen grid with `minmax(0, 1fr)` and a scroll box · `table-layout: fixed` with `<col>` widths · sticky header, two sticky columns and corners at z 3 · row colours on `td` so sticky cells match · `content-visibility: auto` with an exact `contain-intrinsic-size` · `scroll-padding-top` equal to the sticky header height.

- **(P5)** Base field rule inside `:where()` so state rules win · "(required)" text from `:has()` · errors with an icon, checked states with a mark or border · text in `rem`, targets with `min-height` · a forced-colours rule that restores check marks with `CanvasText` and `Highlight` · `overflow-wrap: anywhere` on labels, help and buttons.

- **(P6)** `:root { color-scheme: light dark }` with `light-dark(var(--a), var(--b))` tokens and `[data-theme]` setting only `color-scheme` · islands paint their own surface and ink · `container-type` on the slot, `@container` on the card · logical properties only · a print layer last with `color-scheme: light` · transitions on every themed surface plus a reduced-motion rule · a semantic-token layer built only from primitives.

## 4. Common mistakes

- Putting an unsupported selector in a list with supported ones and losing the whole rule.
- Using `//` comments → the next declaration is swallowed.
- Relying on "fallback lines" for `var()`.
- `@import` chains in production (late discovery → serial downloads).
- Forgetting the doctype and debugging "impossible" sizing.
- **(L02)** "Last rule wins" / "more selectors = stronger" / "inline always wins" / "`initial` = browser default".
- **(L02)** Expecting form controls to inherit body font, or links to inherit color (UA declarations win over inheritance).
- **(L02)** `line-height: 150%` instead of unitless `1.5`.
- **(L02/L03)** Using `!important` as a debugging tool; IDs for styling.
- **(L03)** Believing an ancestor's high-specificity rule beats a child's own declaration (`#sidebar {color}` never beats `p {color}`).
- **(L03)** Adding `@layer` to some CSS and forgetting leftover unlayered CSS now outranks it.
- **(L03)** Placing `a:hover` before `a:link`; assuming `@media`/`@layer` wrappers change specificity; assuming Sass `&` concatenation equals native nesting `&`.

- **(L04)** `em` compounding in nested components (menus, lists) — use `rem` or declare size once.
- **(L04)** Treating `initial` as "browser default" or `computed` as "pixels"; animating `height: auto`; expecting `var(--bad)` to fall back to an earlier declaration; reading `getComputedStyle` before layout/hydration.

- **(L05)** Descendant instead of child (leaks into nested components); `[class="btn"]` instead of `.btn`; unquoted attribute values with `:` or `/`; expecting `+`/`~` to look backward.
- **(L05)** React `data-open={false}` renders `data-open="false"` so `[data-open]` still matches; Angular emulated encapsulation stops descendant selectors at component boundaries; `[class*="Module_"]` couples to build output.

- **(L06)** `outline: none` on `:focus` without replacement; `:hover`-only dropdowns; essential info only in generated content; `::before` visible bug (no size/display); expecting `:empty` to ignore whitespace.

- **(L07)** `:is()` with an ID inside; `*:has(...)` broad anchors; chains of `:not()` instead of a positive hook; nested `:has()`; `:where()` on styles that should be hard to override; relying on `:has()` without a baseline.

- **(L08)** `html{font-size:Npx}`; `font-size: 2vw` alone; `width:100vw`; `height:100vh` hiding content behind toolbars; `em` compounding; expecting `padding-top: %` to follow height; `height: 50%` with auto-height parent.

- **(L09)** `min()` used as `max()` (or vice versa): `width: max(100%, 40rem)` forces overflow on phones; `vw`-only font sizes; `calc(100%-2rem)`; `clamp(0, …)`; expecting `width: auto` to fill a float or inline-block; `env()` without `viewport-fit=cover` or without fallback; `img{max-width:100%}` collapsing a `width: min-content` figure (compressible replaced element).

- **(L10)** `hsl()` lightness used for "even" scales; `opacity` instead of alpha for translucent backgrounds; comma syntax with `/ alpha`; `color: red; color: var(--c)` as a "fallback"; P3 values with no sRGB fallback; transitioning between gradients; assuming `color-scheme` recolors author styles; contrast checked only in light mode.

- **(L11)** `width: 100%` on padded content-box elements; `width`/`height` on `<span>`; `height: 100%` in an auto-height chain; `border-width` without style; `margin: auto` for vertical centering; setting both logical and physical margins; `outline` expected to take space; percent `padding-top` expected to follow height; `margin-trim: inline`.

- **(L12)** Expecting margins to add (20+30); `overflow: hidden` to fix floats then clipping shadows/outlines; margins between flex/grid items expected to collapse; empty elements/`<br>` for spacing; `display: contents` on interactive elements untested; assuming `opacity`/`position: relative` make a BFC.

- **(L13)** `overflow-x: hidden` to hide overflow bugs; assuming `hidden` on one axis leaves the other visible; `overflow: hidden` to create a BFC and clipping shadows/menus; expecting `fixed` to ignore transformed ancestors; `position: absolute` without a positioned host; no image dimensions (layout shift); hiding scrollbars on essential scrollers.
- **(R02) Band-aid chains:** `width: 100vw` → horizontal scroll → `overflow-x: hidden` on a wrapper → the wrapper becomes a scroll container → `position: sticky` stops working. Remove the first cause; if clipping is really needed use `overflow-x: clip`.
- **(R02)** A typo in a normal selector list (`.a:hover, .a:focus-visble`) drops the whole rule, valid `:hover` included; a forgiving `:is()` would hide the typo instead of breaking everything. `li { display: flex }` also beats the UA `[hidden] { display: none }` (author origin beats UA), so un-hide guards need `li:where([hidden]) { display: none }`.
- **(R02)** `nth-child(even)` counts hidden rows; use `nth-child(even of :not([hidden]))`. Empty `::before` is an empty inline box: give it `display: inline-block` and a size.
- **(L14)** Only a 400 face declared then using 700 → faux bold; `font-display: swap` presented as a CLS fix; preload without `crossorigin` (double download); a late `font:` shorthand wiping `font-variation-settings`/`font-feature-settings`; toggling `font-weight` on hover in a nav (reflow).
- **(L15)** `line-height: 150%` on body then big headings overlap; fixed heights on text cards; `overflow-wrap: break-word` as a flex fix; `word-break: break-all` for "long words"; `text-overflow` without `overflow`/`nowrap`; unprefixed `line-clamp` only; `hyphens: auto` without `lang`; `text-wrap: balance` on articles or after `white-space: nowrap`; positive `letter-spacing` on centered text (trailing space measured +10px per char); `text-transform` assumed to change copied text.
- **(L16)** `font-size: Nvw` alone; `px` in the preferred part of `clamp()`; `html { font-size: 12px }` or a `62.5%` hack without restoring body; `cqi` on the container itself; `ch` read as characters per line; `px` line-height with fluid text; testing only by resizing the window; `user-scalable=no`/`maximum-scale=1`; `text-size-adjust: none` as a layout fix.
- **(L17)** `border: 1px red` with no style; `background: red, blue`; a later `background:` shorthand wiping longhands; `border-radius: 50%` for a pill; `color: transparent` with unguarded `background-clip: text`; shadows inside `overflow: hidden` parents; `filter` on wrappers of `fixed` elements; `box-shadow`/`drop-shadow` on the same element as `clip-path`; shadow-only focus rings; fractional borders; dark-mode shadows copied from light mode.
- **(L18)** `opacity: 0` to "hide" interactive things; `opacity: .99` or `will-change` as sprinkles (stacking contexts); `filter`/`transform` on a wrapper of `fixed` UI; `backdrop-filter` on an opaque background; blends defeated by an isolating ancestor; assuming a mask stops clicks; shadow on the same element as `clip-path`; `path()` for responsive shapes; `grayscale(0)` as "no filter"; relying on `difference` blend for contrast.

- **(L19)** "Absolute child is positioned against the parent" · forgetting `position: relative` on the container · `fixed` element captured by an animated wrapper · sticky inside `overflow-x: hidden` · sticky flex/grid item stretched to the row · `inset: 0; margin: auto` without a size · `top/left: 50%` without the translate · physical `left/right` in components that must mirror · assuming `position: relative` makes a stacking context.

- **(L20)** "Higher z-index always wins" · escalating to `9999`/`!important` · z-index on static blocks · accidental contexts (`opacity: .99`, `will-change`, `transform`, `filter`) · `z-index: -1` layer vanishing behind a non-context parent · thinking `relative`/`overflow`/`flow-root` seal stacking · confusing containing blocks with stacking contexts · treating the top layer as a high z-index.
- Three-way check for a broken page: as given 0/N, each fix alone 1/N, all fixes N/N; add plausible wrong fixes as a fourth test (R07).
- **(L53)** Trusting a fallback after `var()` · mixing `and`/`or` unparenthesised · `not display:grid` without parentheses · `'x' in el.style` to detect values · hand-typed prefixes · assuming `last 2 Chrome versions` means the installed Chrome · minifying with no targets · keeping Sass for nesting alone.
- **(L54)** Believing modules isolate ids and elements · trusting import order across navigation · branching on `window` or `localStorage` during render · `suppressHydrationWarning` as a cure · inline styles for hover or media queries · a unitless custom property used as a length · styling by `useId` ids.
- **(L55)** Assuming component CSS has the specificity you wrote · restyling a child's internals from the parent · a child styling projected content · unscoped `::ng-deep` · `None` for convenience · host-based selectors for overlay content · fighting inner `!important` from outside · `::part(x) em` · forgetting `CUSTOM_ELEMENTS_SCHEMA`.

- **(L21)** Using `show()`/`open` for a modal · raising `z-index` to beat a dialog · assuming `closedby` works in Safari · forgetting `::backdrop` isn't a child · exit animation without `allow-discrete`/`overlay` · popover centred because the UA margin/inset wasn't reset · treating popover as modal · SSR-rendered `open` dialog · trusting focus/Esc without keyboard testing.
- **(L22)** "`justify-content` is horizontal" · `align-content` on a one-line container · centering in an auto-height column · `align-items: center` shrinking column items · percent heights/gaps in auto-height containers · `order` that leaves Tab order behind · relying on `visibility: collapse` · text runs becoming anonymous items.
- **(L23)** "`flex: 1` gives equal widths" · `flex-grow` vs `flex` basis · `min-width: 0` on the wrong element · `width` ignored by basis/shrink · scrolling column child that grows · `flex: 1` in an auto-height column · percent basis in an auto-height column · images stretching · assuming `overflow: clip` resets the minimum.
- **(L24)** `overflow-x: hidden` on the container to hide an overflowing item · missing link in a `min-height: 0` chain · stretched sticky aside · `<input>` without `min-width: 0` · wrapped `space-between` · percent heights in auto-height columns · nested flex everywhere · flex for 2D alignment · hard-coded `100vh` shells · assuming the albatross is magic.
- Grid mistakes (L25): assuming `1 / -1` spans implicit columns; forgetting `position: relative` on a grid with abs-positioned children; expecting `justify-content` to align items (it aligns tracks); stray text nodes taking a cell; relying on computed `grid-column` for line numbers.
- Responsive cards: `grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr))` (L26). App shell: `16rem minmax(0, 1fr)`. 12-column: `repeat(12, minmax(0, 1fr))`. Minimum row heights: `grid-auto-rows: minmax(4rem, auto)`.
- Subgrid cards: `.card { grid-row: span 3; display: grid; grid-template-rows: subgrid; row-gap: 0 }`. Responsive shell: redefine `grid-template-areas` per breakpoint (L27).
- App shell: `grid-template-columns: 16rem minmax(0,1fr); grid-template-rows: auto minmax(0,1fr)` with areas and `overflow:auto` on nav/main. Dashboard: `repeat(12, minmax(0,1fr)); gap; grid-auto-rows: minmax(100px,auto)`. Layered hero: `.hero > * { grid-area: 1 / 1 }` (L28).
- Exact ranges: `(width < 48em)` / `(width >= 48em)`; bounded: `(40em <= width < 64em)`. Preferences: `@media (prefers-reduced-motion: reduce) { * { transition: none } }` style opt-outs; `(hover: hover) and (pointer: fine)` for hover affordances (L29).
- **(L30)** Wrapper `width: min(100% - 2rem, 60rem); margin-inline: auto` · measure `max-width: 65ch` · image `img { max-width: 100%; height: auto }` + attributes · tile `aspect-ratio: 4/3; object-fit: cover; object-position: 50% 30%` · responsive `img` with `srcset`/`sizes` mirroring the grid · art direction `<picture>` with ordered `<source media>` · `background: image-set(url(a.png) 1x, url(a@2x.png) 2x)` · `imgReport()`.
- **(L31)** `.slot { container: card / inline-size }` + `@container card (width >= 30rem) { .card { grid-template-columns: 10rem 1fr } }` · `font-size: clamp(1rem, 4cqi, 1.5rem)` · `.panel { --density: compact } @container style(--density: compact) { … }` · sticky header: `container-type: scroll-state` + `@container scroll-state(stuck: top)` as progressive enhancement · `cqReport()`.
- **(L32)** `@layer reset, base, layout, modules, state, utilities;` at the top of the entry stylesheet · `@layer components { … } @layer utilities { … }` · `:where(.card) .title` for zero-specificity scoping · `.menu.is-open` for state · `x-card::part(title)` as a styling API · CSS Modules `composes` · `archReport()`.
- **(L33)** `@layer reset, vendor, legacy, base, layout, components, state, utilities;` · `@import url(x.css) layer(vendor);` · `.card { .title {…} &:hover {…} &.is-open {…} .dark & {…} @container (…) {…} }` · `@scope (.card) to (.slot) { :scope {…} img {…} }` · theme nesting with `@scope (.light)` / `@scope (.dark)` · `@layer base { :where(a) { … } }` · `layerReport()`.
- **(L34)** `:root { --space-2: .5rem }` · `background: var(--btn-bg, var(--accent))` · `--x: initial` to make a variable "missing" again · `el.style.setProperty('--x', v)` · `getComputedStyle(el).getPropertyValue('--x')` · `tokenReport()`.
- **(L35)** `@property --angle { syntax:'<angle>'; inherits:false; initial-value:0deg }` + `transition: --angle 1s` · `:root{color-scheme:light dark; --bg:light-dark(#fff,#121212)}` · `[data-theme=dark]{color-scheme:dark}` · `:root,[data-theme]{--color-accent:var(--blue-500)}` · `propertyReport()`.
- **(L36)** `.card { transition: translate .2s, scale .2s }` + `:hover { translate: 0 -4px; scale: 1.02 }` · card flip: `perspective` on parent, `preserve-3d` on card, `backface-visibility: hidden` on faces · `cubic-bezier(.3,1.6,.5,1)` overshoot · `interpolate-size: allow-keywords` for height to `auto` (check support) · `getAnimations()` to inspect/scrub · `motionReport()`.
- **(L37)** Delayed fade-in without flash · transform-list animations replacing each other · `!important` unexpectedly winning · duplicate `@keyframes` names across components · infinite animations without a reduced-motion override · restarting by changing the duration.
- **(L38)** `animation-timeline` before the shorthand · expecting `animation-duration` to pace a scroll animation · wrong "nearest" scroller · named timeline invisible to a sibling · no fill mode on a range · exit without `allow-discrete` · `transition-behavior` before the shorthand · duplicate view-transition names · assuming reduced motion removes scroll or view-transition motion.
- **(L39)** `::before` without `content` · important text in `content` · icon-only button with no alt · always-present tooltip text changing the name · `outline: none` with no replacement · hover without focus twin · `:focus` rings on mouse clicks · treating `:focus-visible` as exact · `pointer-events: none` as "disabled" · background on `::marker` · layout change in `::selection` · expecting a counter value in `getComputedStyle().content`.
- **(L40)** Fields that ignore the page font · `width: 100%` overflowing a content-box input · `appearance: none` checkbox with no size (0 by 0) · outline lost on a custom control · `display: none` input · error styling on `:invalid` (red on first paint) · expecting script changes to trigger `:user-invalid` · a switch whose state is only a hex background (invisible in forced colours) · assuming `accent-color` tints every part · expecting `:checked` on an indeterminate checkbox · `field-sizing: content` with no clamp · `base-select` with no fallback.
- **(L41)** Expecting a percentage child to widen a shrink-wrapped parent · percentage padding or margin in a shrink-wrapped box (text wraps) · `height: 100%` through an auto ancestor · `body { height: 100% }` without `html` · `min-height: 100vh` as a percentage reference · no doctype · `width: 100%` with margins or padding on content-box · image `max-width: 100%` collapsing a `min-content` column · thinking a nowrap flex row's min-content is its widest item · percentage padding for vertical space · `contain: size` with no intrinsic size · `auto` or `max-content` in `calc()` · `fit-content()` as a width · `stretch` with no fallback.
- **(L42)** Width and height both set and expecting the ratio · a ratio box grown by taller content · image attributes with CSS `width` but no `height: auto` · thinking `object-fit` changes the box · `16 / 9` when the natural ratio was wanted · `scroll-padding` on the target and `scroll-margin` on the scroller · believing padding needs snapping · `mandatory x` · snap type with no `scroll-snap-align` · expecting `mandatory` to trap you in a tall area · hard-coding a `proximity` threshold · header height repeated in three places · smooth scroll with no reduced-motion guard · snap events with no fallback · testing only with overlay scrollbars.
- **(L43)** `margin-left` in an RTL component · mixing `margin-left` and `margin-inline-start` · `text-align: left` for text · CSS `direction` expecting `:dir()` to match · `dir` on the wrong element · no `lang` · user names in a plain span · thinking `direction` rotates anything · percentage padding as a width ratio in a vertical box · trusting `vi`/`vb` across modes · vertical text in a parent of unknown height · fixed-height multicol with no `column-wrap` · `column-span` on only some columns · no `break-inside: avoid` on cards · `scaleX(-1)` for everything.
- **(L44)** `anchor()`-offset popover without `inset:auto; margin:0` (UA margin displaces it; `position-area` does not need the reset) · repeated anchor names without `anchor-scope` · `showPopover()` and expecting an implicit anchor · `CSS.supports` as proof of behaviour · "Baseline newly available" as safe for everyone · guard before the base rule · expecting keyword-to-keyword animation · tier claims with no date.
- **(L45)** `outline: none` with no replacement · shadow-only focus ring · hover without a focus twin · px on `html` or `body` · fixed-height text boxes · fixed widths and non-wrapping rows at 320 · `forced-color-adjust: none` on a whole page · assuming forced colors implies `prefers-contrast: more` · trusting `contrast-color()` for mid-tones · treating a tool score as conformance.
- **(L46)** `aria-hidden="true"` on a focusable control · `opacity: 0` to hide a control · assuming `[hidden]` always hides · a visually-hidden skip link with no reveal · `display: contents` on a button · `display: none` to hide only from sighted users · `row-reverse`, `order` or grid placement carrying meaning · positive `tabindex` · a sticky header with no `scroll-padding` · treating a green DOM audit as conformance.
- **(L47)** Expecting the DOM API to repair markup · a bad declaration dropping the whole rule · `:is()` dropping like a list · treating `<style>` text as the live sheet · expecting `getComputedStyle` to return what was written · one class costing the same everywhere · UTF-8 CSS on an undeclared legacy-encoded page · `media=print` assumed free of the load event · trusting trace element counts as work · `@charset` after a space
- **(L48)** `transform: translateX(...)` for position changes · `will-change` set on the element that is about to move · `fixed` element inside a `transform`-ed or `filter`-ed wrapper (becomes fixed to the wrapper) · `will-change: transform` on every box · `translateZ(0)` as a habit · reading `offsetHeight` between writes · animating `left`, `margin-left`, `width` · `filter` and `box-shadow` animations assumed cheap · trusting an old list of compositor-only properties · expecting `content-visibility:auto` to be measured before first render · `contain: size` without an intrinsic size
- **(L49)** Treating the Performance panel as the truth · CPU throttling 4x as a phone · expecting a transform to report a layout shift (a relative offset does) · reading `renderStart` as the end of scripts · `blockingDuration` as frame minus 50 · testing script attribution from `file://` · assuming paint flashing shows layout · assuming the documented overlay colours without checking · counting trace element counts as work
- **(L50)** One blocking link for everything · `@import` in the main stylesheet · preload without `crossorigin` or with a different URL · `optional` expecting the web font on first visit · deleting CSS only because coverage did not see it · minification as the main fix · observing fonts with Playwright `screenshot()` (it waits for fonts).
- **(L51)** `content-visibility: auto` without a placeholder size · on first-screen content · `contain: paint` on a box whose children must spill · expecting plain `contain` to speed things up · reading INP as a script problem when presentation dominates · `checkVisibility` on the container to find the skipped state.
- **(L52)** Adding `!important` or specificity before tracing · raising `z-index` to fix a stacking-context problem · looking for overflow in the element with the scrollbar · trusting an in-page trace that found no winner · reducing by guesswork and stopping before one-minimal · reading the protocol list as one entry per declaration.
- **(L56)** "Utility CSS is lighter" (it moved bytes into the markup) · "CSS-in-JS is slower" (no timings were taken) · "Sass variables are custom properties" · "later class in the attribute wins" · one rule per dynamic value · comparing minified with unminified output · judging a tool after switching off its reset.
- **(L57)** Building class names by concatenation · treating `@apply` as an alias · splitting imports without a layer order · arbitrary colours that ignore the token · expecting unused theme variables to exist · reading the plateau as proof · treating `dark:` as a class toggle · treating a decision score as a measurement.
- **(L58)** Expecting `1fr` to mean the rest of the viewport · fixing the track without the overflow · a sticky sidebar that stretches · `overflow-x: hidden` on a layout wrapper · a fixed header with no compensation · anchor links hidden under a sticky bar · a media query for a component in a narrow slot · trusting `dvh` differences you cannot see on desktop · a scrollbar-appearance layout shift.
- **(L59)** Expecting cell widths to hold in an auto table · sticky cells without z-index · collapsed borders under a sticky header · `display: block` on a table · `tabular-nums` in a font without it · inputs in `1fr` tracks without `min-width: 0` · controls at 13.3333px · errors on `:invalid` · focus under a sticky header after submit · fieldset overflow.
- **(L60)** Assuming a modal stops page scroll · assuming Tab is trapped · `flip-block` on a popover without `inset: auto` · expecting popovers to be modal · animating details height without `interpolate-size` · radio tabs as accessible tabs · exclusive accordions by default · tooltip-only information · `closedby` as universal.

- **(L61)** A variant that declares the variable the base only reads (nested instances inherit it) · tokens outside any layer (a layered theme or contrast override never wins) · overriding primitives only (stale semantic tokens) · expecting a style query to style its own container · treating `--_x` as private · assuming `color-mix()` and relative colours give the same colour · animating an unregistered token · colour-only meaning in forced colours.

- **(R08)** Claiming a fix works because a check passes without a wrong-fix test · a probe whose own markup prevents the behaviour under test (an explicit height that stops stretching) · tokens that never conflict in the page so the layer defect does not show.

- **(L62)** Saying margins always add · `height: 50%` without a definite parent height · raising `z-index` to fix a cross-context problem · treating `opacity` as a containing-block creator · assuming `1fr` never overflows · a quiz that inherits a reset (`box-sizing`) without saying so.
- **(L63)** `var(--x)px` · `width: 100vw` · sticky inside `overflow: hidden/auto` · transitioning to `height: auto` · `transition: all` · a media query before its base rule · `margin-left` in a right-to-left layout · `will-change` on every card · `opacity: 0` as hidden · `:focus { outline: none }` · `content-visibility: auto` without a placeholder · reading layout inside a write loop · anchors under a sticky header · 16px icon buttons · focus rings made of `box-shadow` or clipped by `overflow: hidden`.
- **(L64)** Unlayered vendor CSS beating layers · `.card .t` override ladders · treating `@scope` as encapsulation · media queries for components · relying on chunk arrival order · expecting global CSS to reach shadow DOM · shared global class names · counting declarations in an audit · `z-index: 9999` inside components.
- **(P1)** Asserting the table overflows at every width · predicting column counts instead of measuring · single-mutation testing of redundant defences · a harness that clones scripts into its own iframes.

- **(P2)** A contrast check that passes on an unstyled page · island text left on the page ink · a variant setting the public hook so nested cards inherit it · checking focus on a disabled button · treating a static scan as proof of behaviour.

- **(P3)** `align-items: start` on a grid that must have equal-height cards · probing a click area at one point only · a mutation aimed at an element the check does not read · `transition: all` or `will-change` on cards · fixed-height cards.

- **(P4)** A translucent row colour on a sticky cell · a placeholder height that is not the real height · `transition: all` on rows · `border-collapse: collapse` with sticky cells · a harness hit test on a cell that has scrolled away.

- **(P5)** A base selector with `:not()` that outranks a state selector · a `px` body font that ignores the user's font size · `height` on controls and labels · a check mark rule that also shapes the switch knob · a custom checkbox with no forced-colours rule · a test string with hyphens.

- **(P6)** Colour literals in semantic tokens · a card or alert with no transition on a themed surface · a placeholder faded with `opacity` · `border-left` in a system that must mirror · a `px` font bound in a fluid `clamp()` · reading a custom property's text instead of resolving it.

## 5. Useful patterns

- **Progressive enhancement by duplication:** `color: #336699; color: oklch(55% 0.1 250);` (older engines drop the second line; not valid for `var()`).
- **Inspect everything:** `document.styleSheets`, DevTools *Styles* + *Computed*, `getComputedStyle($0)`.
- **(L02)** Reset form controls into the typographic context: `input, button, select, textarea { font: inherit; color: inherit; }`.
- **(L02)** Set typography once on `:root`/`body` with unitless `line-height`; let components inherit.
- **(L02)** Expose component customization through custom properties rather than deeper selectors.
- **(L03)** Declare layer order first: `@layer reset, tokens, base, components, utilities, overrides;`; wrap vendor CSS with `@import url() layer(vendor)` or in the bundler.
- **(L03)** Zero-specificity defaults with `:where(.btn) {…}` so any single class overrides them.
- **(L03)** Flat selectors + layers instead of escalation; lint with Stylelint `selector-max-specificity`, `selector-max-id`, `declaration-no-important`.

- **(L04)** `html { font-size: 100% }` + `rem` sizing respects user preferences; `em` padding on buttons scales with the component's own text.
- **(L04)** `.prose :is(h1, p, ul) { margin: revert; padding: revert; list-style: revert; }` restores UA styles inside a reset app.
- **(L04)** `revert-layer` to "undo this layer's override" without hard-coding the underlying value.
- **(L04)** Debug by stage: Styles pane (declarations) vs Computed pane (resolved values); compare to `getComputedStyle($0)` in the console.

- **(R01) "Why isn't my style applying?" checklist, in order:** (1) file loaded? (2) declaration flagged invalid / parse error (missing `;`, `//` comment, bad value)? (3) selector actually matches (`$0.matches()`, state, DOM)? (4) `@media`/`@supports`/`@container` active? (5) higher-priority declaration: importance → inline → layers → specificity → order? (6) `var()` resolving (IACVT)? (7) UA rule or inheritance involved (form controls, links)? (8) is it really a layout result (Styles vs Computed)?
- **(R01)** Layer everything or nothing: leftover unlayered CSS silently outranks layered CSS.

- **(L05)** State/variants through **ARIA and `data-*` attributes** (`[aria-current="page"]`, `[aria-expanded="true"]`, `[data-variant]`) keep a11y and style in sync at `(0,1,0)`.
- **(L05)** Form error wiring with siblings: `input[aria-invalid="true"] + .error`, `.error ~ .hint`.
- **(L05)** Stack spacing: `.stack > * + *` (or `> :where(* + *)`), prefer `gap` in flex/grid.
- **(L05)** Test selectors in the console: `$0.matches(sel)`, `document.querySelectorAll(sel).length`, `$0.closest()`; Elements-panel search accepts CSS selectors.

- **(L06)** Focus ring: `:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px }`; wrapper highlight via `:focus-within`.
- **(L06)** Hover guard: `@media (hover: hover) { .x:hover { … } }`.
- **(L06)** Zebra rows that survive filtering: `tr:nth-child(odd of :not([hidden]))`.
- **(L06)** Decorative `::after`/`::before` with `content: ""`; selection/marker theming (`::selection`, `::marker`).
- **(L06)** Native state first: `:disabled`, `:checked`, `:required`, `:user-invalid`; add `aria-invalid`/`aria-busy` for assistive tech.
- **(L06)** DevTools: `:hov` panel to force states; `getComputedStyle(el, '::before')`; `[...$0.parentElement.children].indexOf($0)+1` to verify `nth-` math.

- **(L07)** Base layer with `:where(h1,h2,…) { margin-block: 0 .5em }`; any single class overrides it.
- **(L07)** Content-driven layout: `.card:has(> img)`; wrapper validity: `.field:has(:user-invalid)`; page state: `html:has(dialog:modal)`; previous sibling/dock effect: `.item:has(+ .item:hover)`; labels: `label:has(+ input:required)`.
- **(L07)** Progressive enhancement: baseline first, `@supports selector(:has(…))` enhancement, `@supports not selector(...)` fallback.
- **(L07)** Keep ARIA state for assistive tech even when `:has()` drives visuals.

- **(L08)** Component sizing: `padding: .5em 1em`, icon `1.25em`, border `1px`, measure `max-inline-size: 65ch`, rhythm `margin-block: 1.5lh .5lh`.
- **(L08)** Full-height shell: `min-height: 100vh; min-height: 100dvh` (stable variant `svh`), hero `min-block-size: 80svh`, background `100lvh`.
- **(L08)** Container-scaled type: `container-type: inline-size` on the wrapper and `font-size: clamp(1.125rem, 4cqi, 1.75rem)`.
- **(L08)** Frameworks: React numbers → px (except unitless properties); Angular `[style.width.rem]`; Tailwind spacing is rem-based (`h-dvh`, `max-w-prose`).

- **(L09)** Container: `width: min(100% - 2rem, 70rem); margin-inline: auto;`. Shrink-wrapped centered block: `width: fit-content; margin-inline: auto;`. Hug-the-text widget: `width: max-content; max-width: 100%`. Caption matches image: `figure { width: min-content }` (watch the `img{max-width:100%}` reset).
- **(L09)** Fluid tokens: `--step-0: clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)` (16px @320 → 24px @1280); fluid padding `clamp(1rem, 4vw, 3rem)` (1rem @400 → 3rem @1200).
- **(L09)** Safe-area bar: `padding-bottom: 0.75rem; padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));` with `<meta name="viewport" content="…, viewport-fit=cover">`.
- **(L09)** Frameworks: React inline strings (`width: 'min(100% - 2rem, 70rem)'`); Tailwind `w-fit`/`w-min`/`w-max`, arbitrary values use `_` for spaces; old Sass may mis-evaluate `min()`/`max()`: check version.

- **(L10)** Tokens: one `--brand: oklch(55% .2 262)`; states via `oklch(from var(--brand) calc(l - .06) c h)`; tint `color-mix(in srgb, var(--brand) 12%, white)`.
- **(L10)** Enhancement: `color: #1d5fd6; color: oklch(52% .21 262);` then `@media (color-gamut: p3) { … color(display-p3 …) }` (+ `@supports`).
- **(L10)** Theme: `:root{color-scheme: light dark}` + `color: light-dark(#1a1a1a, #eee)`; or tokens switched by `prefers-color-scheme`/`[data-theme]`.
- **(L10)** Gradients: smooth `linear-gradient(in oklab to right, a, b)` (plain version first); pie `conic-gradient(a 0 40%, b 0 70%, c 0)`; stripes `repeating-linear-gradient(45deg, a 0 10px, b 10px 20px)`; scrim `linear-gradient(to top, rgb(0 0 0 / .75), rgb(0 0 0 / 0))`; icons/borders with `currentColor`.
- **(L10)** Frameworks: React passes color/gradient strings through; Angular tokens on `:root` reach component styles via inheritance; Tailwind v4 `bg-linear-to-r` (v3 `bg-gradient-to-r`), OKLCH default palette (check version), `_` for spaces in arbitrary values.

- **(L11)** Reset: `*, *::before, *::after { box-sizing: border-box }`; media: `img { max-inline-size: 100%; block-size: auto }`.
- **(L11)** Centered column: `inline-size: min(100% - 2rem, 70rem); margin-inline: auto`; fixed-but-capped card: `width: 90%; max-width: 40rem; min-width: 16rem`.
- **(L11)** Directional leading edge: `border-inline-start: 4px solid currentColor` (left in LTR, right in RTL).
- **(L11)** Full-bleed breakout `margin-inline: calc(50% - 50vw)` only inside a centered parent; `50vw` includes the scrollbar → may create horizontal scroll.

- **(L12)** Contain/escape fixes: `.card { display: flow-root }`; media object `.thumb { float: left } .media { display: flow-root }`; text block beside float: `.body { display: flow-root }`.
- **(L12)** Spacing: `.stack > :where(* + *) { margin-block-start: var(--space) }` or `.stack { display: flex; flex-direction: column; gap: var(--space) }`.
- **(L12)** Image reset: `img { display: block; max-inline-size: 100%; block-size: auto }`.

- **(L13)** Truncate: `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` (+ `min-width: 0` in flex). Scroll panel: `max-block-size: 20rem; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable`.
- **(L13)** Image: `<img width= height=>` + `img { max-inline-size: 100%; block-size: auto; display: block }`; card image `aspect-ratio: 16/9; inline-size: 100%; object-fit: cover; object-position: center 30%`.
- **(L13)** Badge: `.card{position:relative} .badge{position:absolute; inset-block-start:.5rem; inset-inline-end:.5rem}`. Overlay: render in a portal; `.modal{position:fixed; inset:0; display:grid; place-items:center}`.
- **(L13)** Frameworks: Tailwind `truncate`, `aspect-video`, `object-cover`, `overflow-clip`, `relative`/`absolute`; framework animation wrappers with `transform` change fixed descendants' containing block.
- **(R02) Review recipe for sticky/fixed/absolute bugs:** walk the ancestors in DevTools and read three Computed values on each: `overflow`, `position`, and `transform`/`filter`/`will-change`/`contain`. The first one that matches the rule you expect is your scrollport or containing block.
- **(R02) Fixed avatar/img recipe:** `<img width= height=>` + `display: block; max-inline-size: 100%; block-size: auto`, and when one CSS dimension is set, set the other to `auto` (an attribute's height is still a presentational hint).
- **(L14)** Fallback face: `@font-face { font-family: "Brand Fallback"; src: local("Arial"); size-adjust: …; ascent-override: …; descent-override: …; line-gap-override: … }` and `font-family: "Brand", "Brand Fallback", sans-serif`; compute the numbers from your fonts.
- **(L14)** Tables: `font-variant-numeric: tabular-nums` (Open Sans default digits were already tabular; `proportional-nums` made `1111` narrower than `0000`). Per-script files with `unicode-range`; preload only one or two critical faces.
- **(L14)** Reserve bold width: `a::after { content: attr(data-label); font-weight: 700; display: block; height: 0; visibility: hidden; overflow: hidden }` (measured: the link stays 55.58px at weights 500 and 700). Axis via custom property: `font-variation-settings: "wght" var(--w)`.
- **(L15)** Body: `font: 1rem/1.5 system-ui; overflow-wrap: break-word`; headings `line-height: 1.2; text-wrap: balance`; prose `text-wrap: pretty; max-inline-size: 70ch`; skeleton `min-block-size: 3lh`.
- **(L15)** Flex row: `.name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .badge { flex: none }`; clamp: `-webkit-box` recipe; user text: `white-space: pre-wrap; overflow-wrap: anywhere`; code: `white-space: pre; overflow-x: auto; tab-size: 2`.
- **(L15)** Tailwind (verify in your version): `text-balance`, `text-pretty`, `truncate`, `line-clamp-3`, `break-words`, `whitespace-pre-wrap`, `leading-*`. Set `lang` on `<html>` in Next.js `layout.tsx` / Angular `index.html`.
- **(L15)** Per-line widths in DevTools: `Range.selectNodeContents(el).getClientRects()` grouped by `top`.
- **(L16)** Body: `font-size: clamp(1rem, .9167rem + .4167vw, 1.25rem); line-height: 1.5`. Tokens: `--step-n: clamp(...)` + `h1 { font-size: var(--step-4); text-wrap: balance }`. Measure: `.prose { max-inline-size: 60ch }`. Component: `.card { container-type: inline-size } .title { font-size: clamp(1.125rem, .875rem + 2cqi, 1.75rem) }`. Floor: `font-size: max(1em, .875rem)`.
- **(L16)** Zoom probe: iframes of width W/z, read computed `font-size`, multiply by z, divide by the 100% value.
- **(L16)** Tailwind v4 `@theme { --text-step-2: clamp(...) }`; Angular `:host { display: block; container-type: inline-size }`; tokens in global CSS, not inline `vw` in JSX (verify in your versions).
- **(L17)** Hero: `background: linear-gradient(#0008,#0000 60%), url(hero.avif) center / cover no-repeat, #223`. Pill: `border-radius: 9999px`. Gradient border: layered `padding-box`/`border-box` backgrounds with a transparent border. Elevation: `box-shadow: 0 1px 2px #0002, 0 8px 24px -12px #0004`. Focus: `:focus-visible { outline: 2px solid Highlight; outline-offset: 2px }`. Gradient text under `@supports`. Non-rect shadow: `filter: drop-shadow()` on a wrapper.
- **(L17)** Tailwind (verify): `rounded-full`, `shadow-*`, `ring-*` (a box-shadow), `drop-shadow-*`, `bg-clip-text text-transparent`. Angular: host `overflow: hidden` clips child shadows. Debug: `document.elementFromPoint` to test the rounded hit area; DevTools *Emulate forced-colors* and *Paint flashing*.
- **(L18)** Frosted header: `background: rgb(255 255 255 / .9)` + `@supports (backdrop-filter: blur(1px)) { background: rgb(255 255 255 / .55); backdrop-filter: blur(10px) }`. Edge fade: `mask-image: linear-gradient(transparent, #000 1.5rem, #000 calc(100% - 1.5rem), transparent)`. Icon: `background: currentcolor; mask: url(i.svg) center / contain no-repeat`. Tint: `background-color` + `background-blend-mode: multiply`. Scope: `isolation: isolate`. Shaped shadow: filter on a wrapper, `clip-path` on the child.
- **(L18)** Debug: `document.elementFromPoint` for hit-testing; headless screenshot + pixel read for "does it render"; DevTools Layers/Paint flashing; toggle `isolation: isolate` on the parent to test a blend.

- **(L19)** Badge: `.card { position: relative } .badge { position: absolute; inset-block-start: -8px; inset-inline-end: -8px }` · Cover: `position: absolute; inset: 0` · Centre: `inset: 0; margin: auto; width; height` or `top/left: 50%; translate: -50% -50%` · Sticky sidebar: `align-self: start; position: sticky; top: 1rem` · Sticky table header: `th { position: sticky; top: 0 }` · Anchor tooltip: `anchor-name` + `position-anchor` + `position-area` + `position-try-fallbacks: flip-block` · Debug helper `whyPositioned(el)` (see L19 §11).

- **(L20)** Component scope: `.card { position: relative; isolation: isolate }` · decorative layer: `.hero { isolation: isolate } .hero::before { position: absolute; inset: 0; z-index: -1 }` · tokens: `:root { --z-sticky: 100; --z-dropdown: 200; --z-modal: 300; --z-toast: 400 }` · active flex item: `.row > .active { z-index: 1 }` · hovered card rising: `.card:hover { position: relative; z-index: 1 }` · debug helper `stackingContexts(el)` (L20 §11).

- **(L21)** Modal: `<dialog>` + `showModal()` + `closedby="any"` + `form method="dialog"` · Menu: `button[popovertarget] + [popover]` with `anchor-name`/`position-anchor`/`position-area: bottom span-right`/`position-try-fallbacks: flip-block` · Backdrop: `dialog::backdrop { background: rgb(0 0 0 / .5) }` · Scroll lock recipe (not measured): `body:has(dialog:modal) { overflow: hidden }` · Fade in/out: transition `opacity`, `display` and `overlay` (`allow-discrete`) + `@starting-style`.
- **(L22)** Navbar: `.nav { display:flex; align-items:center; gap:1rem } .actions { margin-inline-start:auto }` · tags: `display:flex; flex-wrap:wrap; gap:.5rem` · card footer: column + `margin-top:auto` · icon+label: `inline-flex; align-items:center; gap` · console helper `flexReport($0)` (L22 section 11).
- **(L23)** Sidebar + main: `.sidebar{flex:0 0 16rem} .main{flex:1;min-width:0}` · ellipsis row: `.label{flex:1;min-width:0}` + inner `overflow:hidden;white-space:nowrap;text-overflow:ellipsis` · app shell: column + `flex:none` header/footer + `main{flex:1;min-height:0;overflow:auto}` · 3-up wrap: `flex:0 0 calc((100% - 2*gap)/3)` · the L23 playground (browser vs model).
- **(L24)** Navbar `flex-wrap` + `ms-auto` · sticky footer `min-height: 100dvh` + `main { flex: 1 }` · cards column + `margin-top: auto` · media object (`img {flex:none}`, `.text {flex:1;min-width:0}`) · input group · albatross `flex-basis: calc((40rem - 100%) * 999)` · scroll chain · `flexAudit()` console helper · the L24 patterns page with 12 self-checks.
- **Centering (L25):** `display: grid; place-items: center`. **Full-bleed layout:** named lines `full`/`content` in the template; children use `grid-column: content`, bleeds use `grid-column: full`. **Page shell:** `240px 1fr` × `auto 1fr auto`, `min-height: 100dvh`.
- **(L53)** `height: 100vh; height: 100dvh` · `@supports (display:grid) { … }` · `@supports ((a) and (b)) or (c)` · `@import url(x.css) supports(display:grid)` · `CSS.supports('selector(:has(a))')` · one `browserslist` for Autoprefixer, preset-env and the minifier.
- **(L54)** `cx(styles.card, big && styles.big)` · `style={{ ['--hue' as any]: hue }}` with `background: hsl(var(--hue) 70% 80%)` · `@layer reset, base;` in the global file · `data-theme` set on `<html>` from a cookie on the server · `[...document.querySelectorAll('link[rel=stylesheet]')]`.
- **(L55)** `:host(.compact) .title { … }` · `.title { color: var(--ds-card-title, inherit); }` · `@layer ds-reset, ds-base, ds-components;` · `fancy-button::part(label) { font-weight: 700; }` · `.promo { --ds-accent: crimson; }` · `schemas: [CUSTOM_ELEMENTS_SCHEMA]`.

- **(L37)** `@keyframes enter {…} .card { animation: enter 300ms ease-out both }` · `li { animation-delay: calc(var(--i) * 60ms) }` · `animation: drift 2s infinite alternate, spin 6s linear infinite` with `translate` and `rotate` · `@media (prefers-reduced-motion: reduce) { .card { animation: fade-only 150ms both } .badge { animation: none } }` · `getAnimations().forEach(a => { a.pause(); a.currentTime = 500 })` · `animationReport()`.
- **(L38)** `.progress { animation: grow linear both; animation-timeline: scroll(root) }` in `@supports (animation-timeline: scroll())` · `.card { animation: reveal linear both; animation-timeline: view(); animation-range: entry 0% entry 100% }` · `.page { timeline-scope: --hero } .hero { view-timeline: --hero block }` · `dialog { transition: opacity .2s, display .2s allow-discrete, overlay .2s allow-discrete } @starting-style { dialog[open] { opacity: 0 } }` · `document.startViewTransition(() => render())` · `@view-transition { navigation: auto }` · `el.getAnimations()[0].timeline.constructor.name` · `scrollMotionReport()`.
- **(L39)** `.btn::before { content: "★ "; content: "★ " / "" }` · `.close::before { content: "✖" / "Close" }` · `li { counter-increment: n } li::before { content: counters(n, ".") }` · `li::marker { color: var(--accent) }` · `:where(a, button, input):focus-visible { outline: 3px solid var(--focus); outline-offset: 2px }` · `.field:focus-within { border-color: var(--focus) }` · `.tip::after { content: attr(data-tip); opacity: 0; pointer-events: none } .tip:hover::after, .tip:focus-visible::after { opacity: 1 }` · `statesReport()`.
- **(L40)** `input { font: inherit; box-sizing: border-box }` · `:root { accent-color: var(--brand); color-scheme: light dark }` · `input:user-invalid { border-color: var(--error) }` · `.switch { appearance: none; width: 2.5rem; height: 1.5rem; ... } .switch:checked { background: Highlight } .switch:focus-visible { outline: 3px solid Highlight }` with `role="switch"` · `label:has(:checked) { ... }` · `textarea { field-sizing: content; min-height: 3lh; max-height: 12lh }` · `@supports (appearance: base-select) { select, ::picker(select) { appearance: base-select } }`.
- **(L41)** `.badge { width: fit-content; margin-inline: auto }` · `.field { width: stretch; margin-inline: 1rem }` with `@supports not (width: stretch) { width: -webkit-fill-available }` · `.shell { display: flex; flex-direction: column; min-height: 100dvh } .shell > main { flex: 1 }` · `img { max-width: 100%; height: auto }` · `.hero { padding-block: 10% }` (width ratio) · `.section { content-visibility: auto; contain-intrinsic-size: auto 600px }` · `@supports (width: calc-size(min-content, size)) { inline-size: calc-size(min-content, size + 1rem) }` · `:root { interpolate-size: allow-keywords }`.
- **(L42)** `.thumb { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; object-position: center 30% }` · `.hero { aspect-ratio: auto 16 / 9 }` · `.avatar { aspect-ratio: 1; border-radius: 50%; object-fit: cover }` · `.embed { aspect-ratio: 16 / 9; min-height: 0 }` · `.rail { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 1rem } .rail > * { scroll-snap-align: start }` · `html { scroll-padding-top: 4rem }` with a sticky header · `h2[id] { scroll-margin-top: .5rem }` · `.today { scroll-initial-target: nearest }` · `@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth } }`.
- **(L43)** `.card { padding-inline: 1rem; padding-block: .75rem; border-inline-start: 4px solid; text-align: start }` · `.badge { float: inline-end; margin-inline-start: .5rem }` · `.toast { position: fixed; inset-block-end: 1rem; inset-inline-end: 1rem }` · `border-start-start-radius` · `bdi` around user names · `:dir(rtl) .chevron { transform: scaleX(-1) }` · `.rotated { writing-mode: sideways-lr }` · `.year { writing-mode: vertical-rl; text-combine-upright: all }` · `.prose { columns: 18rem 3; column-gap: 2rem; column-rule: 1px solid } .prose h2 { column-span: all } .prose figure { break-inside: avoid }` · `@supports (column-wrap: wrap) { .gallery { columns: 3; column-height: 20rem; column-wrap: wrap } }`.
- **(L44)** `@supports (position-area: top){ .tip{ position:fixed; position-anchor:--tip; position-area:top; position-try-fallbacks:flip-block } }` over a base `position:absolute` tooltip; `@media (prefers-reduced-motion: no-preference){ :root{ interpolate-size: allow-keywords } }`; `li{ anchor-scope: --item }`.
- **(L45)** `:focus-visible { outline: 2px solid transparent; box-shadow: 0 0 0 3px var(--focus); outline-offset: 2px }` · `html { font-size: 100% } body { line-height: 1.5 }` · `grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr))` · `@supports (color: contrast-color(red)) { .chip { color: contrast-color(var(--bg)) } }` · `@media (forced-colors: active) { .swatch { forced-color-adjust: none } }`.
- **(L46)** `.visually-hidden:not(:focus):not(:active) { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap }` · `[hidden]:not([hidden="until-found"]) { display: none !important }` · `.menu { visibility: hidden; transition: transform .2s, visibility 0s .2s }` · `<div inert aria-hidden="true">` · `html { scroll-padding-top: 4rem }` · `@supports (reading-flow: flex-visual) { .toolbar { reading-flow: flex-visual } }` · `.card { content-visibility: auto; contain-intrinsic-size: auto 12rem }` · `a11yStructureReport(document)` after rendering a route.
- **(L47)** `<meta charset="utf-8">` first · `<link rel="stylesheet" href="print.css" media="print">` · `const rules = [...sheet.cssRules]` instead of `textContent` · `.card:has(.badge)` rather than `:root:has(.badge)` · time `change; document.body.offsetHeight` with `performance.now()` · `cssLossReport(cssText)` to list dropped rules and declarations
- **(L48)** `.drawer { transition: transform .2s } .drawer.open { transform: none }` · `.is-moving { will-change: transform }` toggled by script · `.item { content-visibility: auto; contain-intrinsic-size: auto 400px }` · `.widget { contain: content }` · `const h = els.map(e => e.offsetHeight); els.forEach((e, i) => e.style.width = h[i] + 'px')` · `animationCostReport(css)` · `containingBlockTraps(document)`
- **(L49)** `new PerformanceObserver(cb).observe({ type: 'layout-shift', buffered: true })` · `observe({ type: 'long-animation-frame', buffered: true })` · `layoutShiftReport(entries)` · `frameReport(entries)` · `Emulation.setCPUThrottlingRate` · `Overlay.setShowPaintRects` · trace categories `disabled-by-default-devtools.timeline.invalidationTracking` and `disabled-by-default-blink.debug`
- **(L50)** `<link rel=preload as=font href=/f.woff2 crossorigin>` · `<link rel=stylesheet href=app.css media=print onload="this.media='all'">` with a `<noscript>` twin · `@font-face { font-display: swap }` plus a `local(Arial)` fallback with `size-adjust` and overrides · `deliveryReport(document)`.
- **(L51)** `.item { content-visibility: auto; contain-intrinsic-size: auto 180px }` · `.widget { contain: content }` · `<div hidden="until-found">` · `containmentReport(document)` · `inpReport(entries)`.
- **(L52)** `cascadeTrace(document, $0, 'color')` · `overflowCulprits(document, document.documentElement)` · `document.elementsFromPoint(x, y)` · `stackingReport($0)` · `flexReport(container)` · `ddmin(rules, test)` · `CSS.getPlatformFontsForNode`.
- **(L56)** `.box { width: var(--w) }` with `style="--w:40px"` · `esbuild app.jsx --bundle --minify --define:process.env.NODE_ENV='"production"'` · `@layer utilities { … }` beaten by an unlayered rule · `new ServerStyleSheet()` + `renderToString` to read styled-components output · `createGenerator({ presets: [presetWind4()] })` · `lightningcss.transform({ cssModules: true })`.
- **(L57)** `const cls = { error: 'text-red-500' }[state]` · `<div class="w-[var(--w)]" style="--w:40px">` · `@theme { --color-brand: #0a6; }` · `@layer components { .card { @apply bg-brand p-4; } }` · `npx @tailwindcss/cli -i in.css -o out.css --minify` · `@theme static { … }`.
- **(L58)** `.app { display: grid; height: 100dvh; grid-template: "h h" 48px "s m" minmax(0, 1fr) / 240px 1fr }` · `aside { position: sticky; top: var(--header-h); align-self: start }` · `html { scroll-padding-top: var(--header-h) }` · `.slot { container-type: inline-size }` · `repeat(auto-fit, minmax(min(100%, 220px), 1fr))` · `main { overflow: auto; scrollbar-gutter: stable; overscroll-behavior: contain }` · `button { anchor-name: --b } [popover] { position-anchor: --b; top: anchor(bottom) }`.
- **(L59)** `table { border-collapse: separate; border-spacing: 0 }` · `th { position: sticky; top: 0; z-index: 2; background: var(--surface) }` · `.form { display: grid; grid-template-columns: max-content minmax(0, 1fr) } .field { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1 }` · `fieldset { min-width: 0 }` · `.field:has(:user-invalid) .error { display: block }` · `textarea { field-sizing: content }` · `td.num { text-align: end; font-variant-numeric: tabular-nums }`.
- **(L60)** `<details name="faq">` · `details::details-content { height: 0; overflow: clip; transition: height .25s, content-visibility .25s allow-discrete } details[open]::details-content { height: auto }` · `:root { interpolate-size: allow-keywords }` · `body:has(dialog:modal) { overflow: hidden }` · `[popover].menu { position-anchor: --btn; inset: auto; top: anchor(bottom); position-try-fallbacks: flip-block }` · `<button interestfor="tip">` + `<div id="tip" popover="hint">` · `.tabs:has(#t1:checked) #p1 { display: block }`.

- **(L61)** `.btn { --_bg: var(--btn-bg, var(--color-accent)); background: var(--_bg) } .btn[data-variant=danger] { --_bg: rgb(200 0 0) }` · `@layer reset, tokens, base, components, theme;` with tokens on `:root, [data-theme]` · `[data-theme=dark] { color-scheme: dark }` with `light-dark()` tokens · `@property --surface { syntax: '<color>'; inherits: true; initial-value: white }` and `transition: --surface .4s` on the theme scope · `@media (forced-colors: active) { .btn { border-color: ButtonText } }` (not run as written).

- **(R08)** Three-way broken-page protocol: as given 0/N, each fix alone 1/N, all fixes N/N, wrong fixes 0/N · a break table for a build reference that explains each survivor.

- **(L62)** `const r = (s) => q(s).getBoundingClientRect(); document.elementFromPoint(x, y).id; getComputedStyle(q(s)).paddingTop` as an interview probe · `place-items: center` · `.card { display: flex; flex-direction: column } footer { margin-top: auto }`.
- **(L63)** Review comment template: where, problem, measured cost, fix, test · right-edge scan `[...document.body.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > document.documentElement.clientWidth)` · `el.getAnimations().map(a => a.transitionProperty)` · `CSS.supports('width', '10 px')` · `interpolate-size: allow-keywords` on `:root` as progressive enhancement · `scroll-padding-top` on `html` · `contain-intrinsic-size: auto <estimate>` · pixel count of a screenshot for focus rings.
- **(L64)** `@layer legacy, … ;` then `@import url(…) layer(legacy)` · `:where()` for default rules · `@scope (.card) to (.slot)` · `@container` with `container-type: inline-size` · `isolation: isolate` on component roots · a rules-not-declarations audit over `new CSSStyleSheet().replaceSync(text)` · a decision record with a revisit-if line.
- **(P1)** `.app { grid-template-areas }` with a width custom property and a bottom-bar variant · `.kpi { container-type: inline-size }` with `@container (min-width: 220px)` · `.label` visually hidden at 1023px and below · `th { position: sticky; top: 0; background: var(--surface) }` in a `max-height` wrapper · reduced motion in the last layer.

- **(P2)** `[data-theme="dark"] { --surface: … }` plus `html, [data-theme] { background: var(--surface); color: var(--ink) }` · `.btn { --_bg: var(--btn-bg, var(--accent)); --_h: calc(var(--control-h, 40px) * var(--density, 1)) }` · `.card { --_pad: var(--card-pad, 16px) }` with `[data-size="lg"] { --_pad: 24px }` · `background: color-mix(in oklab, var(--_bg), var(--ink) 12%)`.

- **(P3)** `.grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)) }` · `.media img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover }` · `.add { margin-top: auto }` · `.title { display: -webkit-box; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere }` · `.product { position: relative }` with `.title a::after { content: ""; position: absolute; inset: 0 }` · `@media (hover: hover) { .product:hover { … } }`.

- **(P4)** `.app { display: grid; grid-template-rows: 56px minmax(0, 1fr); height: 100dvh }` · `table { table-layout: fixed; border-collapse: separate; border-spacing: 0 }` · `th { position: sticky; top: 0; z-index: 2 }` with `th.c-name { z-index: 3 }` · `tbody tr[aria-selected="true"] td { background: var(--sel) }` · `.feed-item { content-visibility: auto; contain-intrinsic-size: auto 56px }` · `.table-wrap { scroll-padding-top: var(--head-h); overscroll-behavior: contain }`.

- **(P5)** `:where(input:not([type="checkbox"], [type="radio"]), select, textarea) { … }` · `.field:has(> [required]) > label::after { content: " (required)" }` · `.field:has([aria-invalid="true"]) > .error { display: block }` with `.error::before { content: "⚠ " }` · `input[type="checkbox"] { appearance: none; width: 24px; height: 24px }` · `@media (forced-colors: active) { input:checked { border-color: Highlight } }`.

- **(P6)** `:root { color-scheme: light dark; --surface: light-dark(var(--white), var(--gray-900)) }` with `[data-theme="dark"] { color-scheme: dark }` · `.slot { container-type: inline-size }` with `@container (min-width: 480px) { .card { grid-template-columns: 10rem 1fr } }` · `@layer print { @media print { :root, [data-theme] { color-scheme: light } .topbar { display: none } } }` · `border-inline-start: 3px solid transparent` · `clamp(1.75rem, 1.2rem + 2.4vw, 3rem)`.

## 6. Important comparisons
| `color: red; color: bogus` vs `color: red; color: var(--nope)` (L53) | red (invalid dropped at parse time) | the property becomes `unset` |
| `@supports (a) and (b) or (c)` vs `((a) and (b)) or (c)` (L53) | the rule is dropped | evaluated as written |
| Native nesting vs Sass for `&-big` (L53) | the nested rule is dropped | compiles to `.btn-big` |
| Lightning CSS minify with no targets vs target Chrome 90 for `100vh; 100dvh` (L53) | only `100dvh` | both lines kept |
| Layered global vs unlayered module rule (L54) | the unlayered module wins, even against an id selector | |
| Direct load of `/a` vs `/a` after visiting `/b` (L54) | `.shared` red | `.shared` blue |
| Hydration: text mismatch vs attribute-only mismatch (L54) | production error #418 and a client re-render | no error; server class and style kept |
| Style object `{width: 100, '--w': 10}` (L54) | `width:100px;--w:10` | |
| Emulated encapsulation vs `None` vs `ShadowDom` (L55) | scoped by attribute, +1 specificity | global leak / real boundary |
| Outer rule vs inner rule across a shadow root (L55) | outer wins normal | inner wins `!important` |
| Layered library rule vs unlayered app rule (L55) | the app rule wins at any specificity | |
| Projected node vs child internals (L55) | styled by the projecting parent | styled by the child |

| Compare | Key difference |
|---|---|
| `<link>` vs `@import` | `<link>` is discovered by the preload scanner and loads in parallel; `@import` is discovered only after the importing CSS is downloaded and parsed. |
| `<style>` vs `style=""` | Inline attributes have no selector, win over author selectors (normal declarations), and cannot use media queries/pseudo-classes. |
| Parse-time invalid vs computed-time invalid | Parse-time: dropped, earlier value remains. Computed-time (`var()`): property falls back to `unset`. |
| `inherit` / `initial` / `unset` / `revert` | parent's value / spec initial / inherit-if-inheritable-else-initial / previous origin's result (UA default). |
| `line-height: 1.5` vs `150%` | number recomputed per element vs length resolved once on the declaring element, then inherited. |
| Animation vs important vs transition | animation > normal author; important author > animation; running transition > everything. |
| `:where()` vs `:not()` vs `:is()` | `:where()` always 0; `:not()` and `:is()` take the most specific argument. |
| `!important` vs layers | important is a tier jump compared before layers/specificity; inside it, layers reverse (earliest wins). |
| Raising specificity vs layers | specificity: local, arms race; layers: explicit, independent of specificity, needs consistent adoption. |
| Computed vs used vs resolved | computed: no layout needed; used: layout-dependent values finished; resolved: what CSSOM returns (computed, or used for layout-dependent props on rendered elements). |
| `initial` vs `revert` vs `unset` | spec initial / UA (previous origin) value / inherit-or-initial. |
| `em` vs `rem` | `em`: parent font-size (for `font-size`) or own font-size (other props); compounds. `rem`: root font-size; doesn't compound. |
| Class vs attribute hook | class: universal component hook; attribute (`aria-*`/`data-*`): state/variant, a11y-synced, lower coupling to JS class toggling. |
| `+` vs `~` | immediate next element sibling vs any later sibling (same parent). |
| `.a .b` vs `.a > .b` vs `.a.b` | descendant / direct child / same element. |
| `#x` vs `[id="x"]` | `(1,0,0)` vs `(0,1,0)`. |
| `:focus` vs `:focus-visible` vs `:focus-within` | any focus / ring-worthy focus / self-or-descendant focus. |
| `:first-child` vs `:first-of-type` | first child of any kind / first of its tag among siblings. |
| `:nth-child(n)` vs `:nth-of-type(n)` vs `:nth-child(n of S)` | all element siblings / same tag / only siblings matching `S`. |
| `::before` vs a real element | decoration without markup vs semantic, focusable, accessible content. |
| `scrollbar-color` vs `::-webkit-scrollbar` | standard, simple vs non-standard, fine-grained. |
| `:is()` vs `:where()` | max-argument specificity vs zero specificity. |
| `:not(A, B)` vs `:not(A):not(B)` | same matching; different specificity. |
| `:has()` vs `:focus-within` / JS class | general relational test vs focus-only vs imperative state. |
| `:not(:has(x))` vs `:has(:not(x))` | contains no x vs contains something that isn't x. |
| `rem` vs `em` vs `px` | root/user preference vs component's own text vs fixed. |
| `svh` vs `lvh` vs `dvh` vs `vh` | toolbars shown / hidden / current / UA-chosen (≈ large on mobile). |
| Browser zoom vs default font-size setting | scales everything vs moves only root-relative units. |
| `100vw` vs `100%` | includes scrollbar vs available width. |
| `auto` vs `stretch` vs `fit-content` vs `max-content` | context-dependent / fill available / hug content capped by available (floored by min-content) / hug content, may overflow. |
| `min()` vs `max()` vs `clamp()` | upper bound / lower bound / both bounds (`max(MIN, min(VAL, MAX))`). |
| `rem` unit vs `rem()` function | root font-size multiplier vs remainder of a division (sign of dividend); `mod()` takes the divisor's sign. |
| `fit-content` keyword vs `fit-content()` function | target = available space vs target = the argument (grid tracks: widely supported; on `width`: newer, check). |
| `env()` vs `var()` | UA-defined, document-global, not overridable vs author-defined, cascades and inherits. |
| `rgb`/`hsl` vs `oklch` | device-oriented, uneven perceived steps vs perceptual lightness, wide-gamut capable. |
| alpha in color vs `opacity` | local paint vs whole-subtree group fade + stacking context. |
| `color-mix()` vs relative color syntax | blend two colors vs rewrite individual channels of one origin. |
| `color-scheme` vs `light-dark()` vs `prefers-color-scheme` | declares supported schemes (UA colors/controls) vs picks between two colors by used scheme vs reports user preference. |
| gradient `shorter hue` vs `longer hue` | ≤180° arc vs the remaining arc around the hue circle. |
| gradient vs `<color>` | `<image>` (no intrinsic size, valid in image properties) vs a color value. |
| `content-box` vs `border-box` | `width` = content only (padding/border added) vs `width` = border box (content shrinks). |
| `width: auto` vs `width: 100%` | solves the margin equation so everything fits vs content width = container width (overflows with padding/border under `content-box`). |
| `min-width` vs `max-width` conflict | `min-width` wins. |
| `outline` vs `border` vs `box-shadow` | outline/shadow: no layout space; border: takes space. |
| logical vs physical properties | follow writing mode vs fixed to the screen; same underlying property in the cascade. |
| BFC via `flow-root` vs `overflow: hidden` | no side effects vs clips/scrollbars (works in very old browsers). |
| owner-pattern margins vs `gap` | block-flow, margins can collapse, no layout-mode change vs flex/grid only, never collapses, no edge cases. |
| `display: none` vs `visibility: hidden` vs `opacity: 0` vs `contents` | no box vs box kept/hidden/inert vs box kept/accessible/clickable vs own box removed. |
| `inline-block` vs `flow-root` | `inline flow-root` (inline outside) vs `block flow-root` (block outside). |
| block box vs line box | box in a BFC stack vs row rectangle inside an inline formatting context. |
| `overflow: hidden` vs `clip` | scroll container + BFC, programmatically scrollable vs neither, no scrolling at all. |
| `visible` ink overflow vs scrollable overflow | paints outside vs the area a scroll container lets you reach (end sides only). |
| `absolute` vs `fixed` containing block | nearest positioned/transformed ancestor's padding box vs viewport (unless transform/filter/contain ancestor). |
| `<img>` vs CSS background image | replaced element (alt, srcset, intrinsic size) vs decorative paint. |
| `object-fit: cover` vs `contain` | fill the box and crop vs show whole image with gaps. |
| `scrollbar-gutter: stable` vs `overlay` scrollbars | reserves classic scrollbar space vs overlay takes no space (gutter has no effect). |
| `swap` vs `optional` | fallback now, swap whenever the font arrives (shift risk) vs fallback now, font used only if already available at layout (no shift, first visit may not show it). |
| `size-adjust` vs overrides vs `font-size-adjust` | scale every metric of a fallback face vs set ascent/descent/line-gap (limited availability) vs match x-height of the fallback to the first font. |
| `font-weight` vs `font-variation-settings` | high-level, matched by `@font-face` ranges, inherits independently vs low-level list that wins per axis and must be re-declared whole. |
| variable font vs static faces | one file, continuous axes, smooth animation vs smallest per face, simple matching, many files for many weights. |
| `overflow-wrap: break-word` vs `anywhere` | same final wrap; `anywhere` also lowers min-content so flex/grid items can shrink. |
| `overflow-wrap` vs `word-break: break-all` | last resort when a line overflows vs breaks anywhere always (even words that would fit). |
| unitless vs `%`/`em` line-height | number recomputed per element vs length computed once and inherited. |
| `pre-wrap` vs `break-spaces` vs `pre-line` | spaces kept, trailing ones hang vs kept and can wrap vs spaces collapse but newlines kept. |
| `text-wrap: balance` vs `pretty` | even lines, few lines only vs avoid short last line / bad rag for paragraphs. |
| `-webkit-line-clamp` vs `line-clamp` | works today with the `-webkit-box` recipe vs standard, limited availability (not in Chrome 153). |
| `&shy;` vs `<wbr>` | break opportunity with hyphen when used vs without hyphen. |
| `vw` vs `cqi` vs `rem` for type | follows viewport (cancels zoom) vs follows the container vs follows the user's default size. |
| `clamp(1rem, 16px + .25vw, …)` vs `clamp(1rem, .9rem + .25vw, …)` | user default only as a floor vs scales fully with the preference. |
| `max(1em, 20px)` vs `20px` | honors a larger user default vs ignores it. |
| `ch` vs characters per line | width of "0" (font-specific) vs actual text average; calibrate. |
| `background-origin` vs `background-clip` | where `0 0`/percentages refer (padding-box) vs where painting is cut (border-box). |
| `box-shadow` vs `filter: drop-shadow()` | box/radius shape, spread+inset, no side effects vs alpha shape, no spread/inset, makes a containing block for `fixed`. |
| `outline` vs `box-shadow` ring | layout-free and kept in forced colors vs ink that forced colors drops. |
| `border-radius: 9999px` vs `50%` | overlap-scaled pill vs ellipse on non-square boxes. |
| `border-image` vs layered gradient border | ignores radius vs follows radius (needs solid top layer). |
| `opacity: 0` vs `visibility: hidden` vs `display: none` | invisible but clickable/focusable vs invisible and inert (space kept) vs no box. |
| `mask` vs `clip-path` | soft alpha, hit-testing unchanged (Chrome 153) vs hard shape that is also the hit area. |
| `filter` vs `backdrop-filter` | processes the element's own pixels vs the content behind it (needs a translucent element). |
| `mix-blend-mode` vs `background-blend-mode` | blends with the backdrop in the stacking context vs among the element's own backgrounds. |
| `filter: none` vs `filter: grayscale(0)` | no stacking context vs still a stacking context and fixed containing block. |
| `relative` vs `absolute` vs `fixed` vs `sticky` | in flow with shifted paint and kept space; out of flow vs nearest positioned/CB-capturing ancestor; out of flow vs viewport (unless captured); in flow, pinned inside scrollport and parent. |
| `fixed` captured vs not | `transform`/`filter`/`perspective`/`backdrop-filter`/`contain`/`content-visibility:auto` capture; `opacity`/`mask`/`clip-path`/`isolation`/`overflow` don't (measured). |
| `overflow: hidden` vs `overflow: clip` for sticky | hidden makes a scroll container that breaks sticky; clip doesn't create one. |
| `position: relative` vs `fixed`/`sticky` for stacking | relative: no stacking context; fixed and sticky: yes (measured). |
| physical vs logical insets | `left/right/top/bottom` fixed sides vs `inset-inline-*`/`inset-block-*` follow `direction` and `writing-mode`. |
| stacking context vs containing block | seals painting (`opacity`, `mask`, `isolation`, positioned+z…) vs captures positioned descendants (`transform`, `filter`, `contain: layout|paint`, `position`…); overlap but differ. |
| `z-index: auto` vs `z-index: 0` (positioned) | no context, descendants compete in the parent context vs a context sorted in layer 6. |
| `isolation: isolate` vs `position: relative; z-index: 0` | context only vs context plus positioning (and a containing block for absolute children). |
| top layer vs `z-index: 2147483647` | outside the stacking model (a modal `<dialog>` won) vs a number sorted inside its context. |
| `dialog.show()` vs `showModal()` vs popover | non-modal, not top layer, clipped by ancestors vs top layer + inert page + backdrop + Esc vs top layer, non-modal, light dismiss (`auto`). |
| popover `auto` vs `manual` | light dismiss + closes other auto popovers vs stays until closed by you. |
| top layer vs `z-index` | ordered by entry, outside the context tree vs sorted inside its context. |
| `closedby="closerequest"` vs `"any"` | Esc/close request only (modal default) vs also click-outside (no Safari). |
| `justify-content` vs `align-items` vs `align-content` | main-axis free space vs cross alignment of items in a line vs distribution of lines (needs wrap). |
| `gap` vs margins in flex | between items/lines only, no collapse issues vs per-item, can be `auto`. |
| `space-around` vs `space-evenly` | half-space at the ends vs equal spaces everywhere. |
| `center` vs `safe center` | may overflow past the start edge vs falls back to start. |
| `order` vs `reading-flow` | visual order only vs makes Tab/reading follow the visual order (Chrome/Edge 137). |
| `flex` vs `inline-flex` | block-level, fills line vs inline-level, shrink-to-fit. |
| `flex: 1` vs `flex: auto` | basis `0%` (split all the width) vs basis `auto` (content plus an equal share of the leftover). |
| `flex-grow: 1` vs `flex: 1` | grow only, basis stays `auto` vs grow 1, shrink 1, basis `0%`. |
| `min-width: 0` vs `overflow: hidden` on an item | both give a used minimum of 0; `min-width: 0` doesn't clip, `overflow: hidden` does; `overflow: clip` does **not** reset the minimum. |
| growing vs shrinking weights | grow factor alone vs shrink factor × inner base size. |
| nowrap vs wrap container min-content | sum of the items' min-content vs the largest one. |
| `margin-inline-start: auto` vs `justify-content: space-between` | pushes one item vs spreads all, moving the middle item off-centre. |
| `align-items: stretch` vs `flex-start` for sticky asides | stretched item fills the line and can't stick vs keeps its height and sticks. |
| flex wrap vs grid `auto-fill` | each line justified alone (columns drift, last row spreads) vs shared columns. |
| flex vs grid for rows that must align | independent rows vs shared tracks. |
| Explicit vs implicit grid | `grid-template-*`, `1 / -1` reaches its end | `grid-auto-*`, created on demand (L25) |
| Sparse vs dense auto-placement | cursor never goes back | backfills holes, may reorder visually (L25) |
| `auto-fill` vs `auto-fit` | keeps empty tracks | collapses empty tracks to 0 so `fr` tracks grow (L26) |
| `1fr` vs `minmax(0, 1fr)` | floor = content minimum (blowout) | floor 0 (safe) (L26) |
| `justify-content` vs `justify-items` in grid | moves the track set | aligns items inside their areas (L26) |
| Nested grid vs subgrid | independent tracks, no cross-alignment | shares parent tracks (and gaps, overridable) (L27) |
| Item alignment vs track distribution | `*-items`, `*-self`, auto margins | `*-content`, `place-content` (L27) |
| Flex wrap vs grid auto-fit (L28) | each line sized alone, ragged columns | shared columns on every row |
| Percent widths: flex vs grid (L28) | of the container | of the grid area |
| Legacy `min-/max-width` vs range syntax (L29) | overlaps at the boundary value | `<` and `>=` are exact complements |
| Media query vs container query (L29) | asks about the viewport/device/user | asks about a component's container (L31) |
| Content width vs file width (L30) | the browser chooses from `sizes` before layout | CSS decides the rendered size; they match only if you keep `sizes` accurate |
| `srcset`/`sizes` vs `<picture>` (L30) | same image, different resolution | different crop or format; first matching source wins |
| `width`/`height` attributes vs CSS `aspect-ratio` (L30) | travel with the HTML, ratio `auto W / H` | explicit ratio, works for art-directed crops |
| Media query vs container query (L31) | viewport, device, user preferences | the nearest container ancestor's size (or style/scroll state) |
| `em` in `@media` vs `@container` (L31) | initial 16px | the container's font size |
| `inline-size` vs `size` container (L31) | width queryable; height free | both axes; needs a definite height |
| Flat vs nested selectors (L32) | one class (0,1,0): order decides | nesting/emulated attributes raise specificity to (0,2,0) |
| Layered vs unlayered rules (L32) | later layer wins for normal declarations | any unlayered rule beats all layers; `!important` reverses it |
| CSS Modules vs shadow root vs Angular Emulated (L32) | hashed names, same cascade | shadow: separate tree (inheritance and custom properties cross); emulated: attribute selector, +1 class weight |
| Layer vs specificity (L33) | a later layer wins regardless of weight (across layers) | specificity decides inside a layer |
| `:where()` vs `:is()`/`&` (L33) | zero specificity | maximum of the arguments |
| `@scope` proximity vs specificity vs order (L33) | specificity first | then proximity, then order; layers above all |
| Missing vs wrong variable (L34) | fallback is used | IACVT (initial/inherit), fallback ignored |
| Empty vs `initial` custom property (L34) | empty is valid: pastes nothing | `initial` is missing: fallback used |
| Registered vs unregistered variable (L35) | typed, resolved where declared, animatable | text, resolved where used, no transition |
| Invalid value, `inherits:true` vs `false` (L35) | takes the parent's value | takes `initial-value` |
| Transform vs layout properties (L36) | paint only; layout, `offsetWidth`, siblings unchanged | `top`/`left`/`width` change layout |
| Matched vs mismatched transform lists (L36) | per-function, can turn > 180° | matrix interpolation, shortest path |
| Transition vs keyframe easing (L37) | whole transition | each keyframe interval, overridable per keyframe |
| Fill `none` vs `backwards`/`both` (L37) | element shows its ordinary style during the delay (flash) | first keyframe applies during the delay |
| Two animations: same property vs different properties (L37) | later in the list replaces | different properties (`translate` + `rotate`) combine; `animation-composition: add` adds |
| Change `animation-duration` vs `animation-name` (L37) | same `CSSAnimation`, time kept | new animation, starts again |
| `prefers-reduced-motion` vs `animation: none` (L37) | reports a preference only | removes the animation (events not measured) |
| Document timeline vs scroll timeline (L38) | seconds drive progress | scroll position drives it; duration does not pace it |
| `animation-timeline` before vs after the shorthand (L38) | reset to `auto` | holds |
| View ranges (L38) | `cover`: whole pass | `entry`, `contain`, `exit` are parts; lengths count from the start of cover |
| Fill none vs both on a range (L38) | effect only inside the range | first/last keyframe held outside |
| Transition with and without `@starting-style` (L38) | new element: no transition | new element transitions from the starting style |
| Exit with and without `allow-discrete` (L38) | `display` flips at once, nothing animates | `display` held until the end |
| Unique vs duplicate `view-transition-name` (L38) | transition runs | `ready` rejects, update still runs |
| `:focus` vs `:focus-visible` (L39) | any focus, including mouse clicks on buttons | keyboard focus, text inputs; not a click on a button, link or `div[tabindex]` |
| `:focus-within` vs `:focus` (L39) | wrapper matches while a descendant is focused | the element itself is focused |
| `pointer-events: none` vs `disabled` (L39) | mouse and touch pass through; focus, keyboard, script still work | disabled stops them (not measured here) |
| Generated text with and without alt (L39) | joins the accessible name (`★ Save`) | `/ ""` removes it (`Save`); `/ "Close"` replaces it |
| `::marker` vs `::selection` properties (L39) | marker: colour, size, `content` | background ignored on marker; selection cannot change layout |
| `popover="hint"` vs `auto` (L39) | opening a hint leaves auto popovers open | opening another auto popover closes the first |
| `appearance: auto` vs `none` (L40) | platform widget; a `div` computes `none` | plain box you style; checkbox is 0 by 0 until sized; behaviour kept |
| `:invalid` vs `:user-invalid` (L40) | true from first paint; ignores interaction | needs interaction (leaving a changed field, submit attempt); not script changes |
| `accent-color` vs `appearance: none` (L40) | tints a native control, keeps its look and behaviour | you draw it: size, ring, states, forced colours |
| Hidden input vs visually hidden input (L40) | `display: none` removes it from keyboard focus | stays focusable; you restyle the ring |
| Plain select vs `base-select` (L40) | one width (widest option); OS picker | width follows the selected option; styleable picker in the top layer; not everywhere |
| `field-sizing: fixed` vs `content` (L40) | default; does not grow | grows with value; clamp with min/max |
| Hex vs system colours in forced colours (L40) | state can disappear (identical colour counts) | system colours still differ per state |
| Intrinsic vs extrinsic size (L41) | from content: min-content, max-content, contributions | from context: a length, a stretch, a track |
| `min-content` of a flex row (L41) | `nowrap`: the sum of contributions | `wrap`: the largest (max-content is the sum) |
| Percentage in a shrink-wrapped parent (L41) | width: treated as auto, then half of the result | padding, margin, min sizes: zero in pass one, then applied (text wraps) |
| `max-width: 100%` image at min-content (L41) | float or fit-content parent: natural width | `min-content` parent: contributes 0 |
| Percentage height parents (L41) | definite: a height, abs with both insets, stretched flex or grid item | indefinite: auto, `min-height` only, `max-height` only, auto-height column with `flex: 1` |
| `width: 100%` vs `stretch` (L41) | content width; margins and padding overflow | fills after margins; padding and border inside |
| `calc()` vs `calc-size()` (L41) | no intrinsic keywords | `size` is the keyword's value (Chromium only so far) |
| `aspect-ratio: 16 / 9` vs `auto 16 / 9` (L42) | the set ratio overrides an image's natural one | the natural ratio wins once data exists; the set ratio is the fallback |
| `width` + `height` attributes (L42) | become `aspect-ratio: auto W / H`, reserve space | the height attribute still applies unless CSS says `height: auto` |
| `min-height: auto` on a ratio box (L42) | content can grow the box past its ratio | `min-height: 0` or `overflow` other than `visible` restores the ratio |
| `object-fit` cover vs contain (L42) | `cover` fills and crops | `contain` shows everything and letterboxes; neither changes the box |
| `scroll-padding` vs `scroll-margin` (L42) | on the scroller; shrinks the snapport and offsets `scrollIntoView()` | on the target; grows its snap area; both add |
| `mandatory` vs `proximity` snap (L42) | always ends on a snap position (free inside an oversized area) | ends on one only when near; the threshold is the browser's |
| `margin-left` vs `margin-inline-start` (L43) | physical: same side in every mode | logical: the start of the inline axis (right in rtl, top in vertical-rl); they are one property |
| `writing-mode` vs `direction` (L43) | rotates the axes | flips which end of the inline axis is the start |
| `[dir=rtl]` vs `:dir(rtl)` vs CSS `direction` (L43) | `[dir]` matches only the attribute on the element | `:dir()` matches inherited `dir`; CSS `direction` does not count |
| Plain span vs `<bdi>` around an RTL name (L43) | neighbouring punctuation and numbers reorder | `bdi` (or `unicode-bidi: isolate`) keeps them in place |
| `text-orientation: mixed` vs `upright` (L43) | Latin turned on its side | letters stacked upright (taller) |
| `column-count` vs `column-width` (L43) | a maximum number | an ideal width; the browser fits as many as it can |
| Fixed-height multicol: `nowrap` vs `column-wrap: wrap` (L43) | extra columns overflow sideways | extra columns start a new row (Chromium 145+) |
| `anchor()` vs `position-area` (L44) | you compute edges as lengths | the browser picks a grid cell and aligns |
| Popover opened by invoker vs `showPopover()` (L44) | implicit anchor = the button | no anchor, stays at the origin |
| `popover=auto` vs `hint` vs `manual` (L44) | `auto` closes other auto and hint popovers | `hint` coexists with auto; `manual` is never light-dismissed |
| `interpolate-size: allow-keywords` vs `calc-size()` (L44) | opt-in for keywords on the element or inherited | the function opts in by itself and keeps arithmetic |
| Tier vs failure mode (L44) | who supports it, from dated sources | what everyone else sees: cosmetic, degraded, broken |
| Transparent outline vs shadow-only ring (L45) | visible in forced colors (outline becomes solid) | dropped in forced colors |
| `1rem` vs `16px` under a larger default size (L45) | follows the user (32px at 200%) | stays 16px |
| Unitless vs fixed `line-height` at larger text (L45) | grows with the font (48px at 32px) | stays 24px and overlaps |
| Fixed `height` vs `min-height` for text under spacing overrides (L45) | clips (58 → 152 content) | grows to fit |
| `forced-colors: active` vs `prefers-contrast: more` (L45, emulated) | matches only in forced mode | matches only under contrast emulation |
| `opacity: 0` vs `visibility: hidden` on a control (L46) | still focusable, clickable, in the tree | not focusable, not in the tree |
| `aria-hidden="true"` vs `inert` on a tabbable control (L46) | out of the tree, still a Tab stop | out of the tree and out of Tab |
| `row-reverse` vs `row-reverse` + `reading-flow: flex-visual` (L46) | Tab and tree 1 2 3 | Tab and tree 3 2 1 (Chrome-measured) |
| Skip link visually hidden without vs with a `:focus` reveal (L46) | 0 pixels change on focus | 1,362 pixels change |
| `scroll-padding-top: 0` vs the header height (L46) | target stays under the sticky header (14px) | target scrolled clear (268px) |
| `append` of a `<div>` into a `<p>` vs `innerHTML` with the same markup (L47) | stays nested, no repair | the `<div>` becomes a sibling |
| Bad declaration vs bad selector in a plain list vs bad `:is()` argument (L47) | that declaration is dropped | the rule is dropped / the rule is kept |
| `insertRule` vs assigning `textContent` (L47) | rules change, text does not | new sheet, old one detached |
| Classic vs `async` vs `defer` script after a slow link (L47, Chrome 153) | waits (ran 846 ms) / not blocked (34) / waits (834) | |
| `media=print` vs matching `<link>` (L47) | first paint 40 ms, load waits | first paint after the sheet |
| Class on root with `.a .b` vs `.a .nomatch` (L47, one machine) | about 30 ms | about 1.5 ms |
| `:root:has(.c)` vs `.b:has(.c)` leaf toggle (L47, one machine) | 21.55 ms | 0.20 ms |
| `transform: translateY(30px)` vs `margin-top: 30px` (L48) | offsetTop and sibling unchanged, rect moves | sibling moves to 80 |
| Animating `transform` vs `left` with a blocked main thread (L48, Chrome 153) | 42 distinct frames | 0 frames |
| `will-change: transform` vs `will-change: left` (L48) | layer, stacking context and fixed containing block | layer only (WillChangeOther) |
| `opacity: .99` vs `filter: blur(0)` as an ancestor of a `fixed` child (L48) | stacking context only; the child stays fixed to the viewport | stacking context and fixed containing block |
| `contain: size` with and without `contain-intrinsic-size` (L48) | height 0 | height 70 |
| Write-read per element vs batched (L48, 3,000 elements) | 4,989 ms | 18.8 ms |
| `content-visibility: auto` near vs far (L48) | 400 (real content) | 123 (placeholder) |
| `transform: translateY(60px)` vs `position: relative; top: 60px` for layout shift (L49, Chrome 153) | no entry | one entry, 60 px |
| Thrash vs batched in the trace (L49) | 1,957 Layout events, 238 ms | 1 Layout event, 1.5 ms |
| Paint flashing: `transform` on a promoted box vs `left` change (L49) | nothing flashes | old and new areas flash |
| `renderStart` vs `styleAndLayoutStart` in a long frame (L49) | before rAF callbacks | after scripts, start of style and layout |
| Long-frame entry from `file://` vs `http://` (L49) | 0 scripts listed | 1 script listed |
| Real frame: script-dominated vs forced-layout vs rendering (L49, `frameReport`) | script ~ the whole frame | forced layout in the script; or time after `styleAndLayoutStart` |
| Head `<link>` vs end-of-body `<link>` vs `media=print` swap (L50, 800 ms CSS) | FP 852 · FP 40, DCL 824 · FP 36, load 823 | |
| Two 400 ms CSS files: parallel vs `@import` chain (L50) | FP 440 | FP 848 |
| `font-display: fallback` / `optional` with a late font (L50) | fallback stays although loaded | `swap`: swaps on arrival |
| Preload with vs without `crossorigin` (L50) | one request | two requests |
| 4,000 cards: insert + layout, plain vs `content-visibility: auto` (L51) | 492 ms | 61 ms |
| Click changing `font-size` on all cards, event duration (L51) | 504 ms median | 56 ms |
| `contain: content` vs `content-visibility: auto` for initial render (L51) | no clear gain | about 8x |
| `checkVisibility({contentVisibilityAuto:true})` on container vs skipped child (L51) | true | false |
| `!important` in an earlier layer vs a later layer (L52) | the earlier layer wins | the later layer wins (normal declarations) |
| Unlayered `!important` vs layered `!important` (L52) | the layered one wins | |
| `min-width` computed on a block vs a flex item (L52) | `0px` | `auto` |
| In-page cascade trace vs DevTools (L52) | cannot see adopted, UA, animations | sees them |
| Sass/Less variable vs custom property (L56) | gone at build time | exists at run time |
| Utility CSS vs build-time scoped CSS, 1 button (L56) | 858 gz CSS, 938 class bytes | 247-264 gz CSS, 76-116 class bytes |
| Dynamic width, per-value class vs custom property (L56) | 100 rules | 1 rule, value in markup |
| styled-components vs `@emotion/css` JS added, gzip (L56) | +10.8 KB | +6.0 KB |
| Later class in `class` vs later rule in the sheet (L56) | | the later rule wins |
| Complete class string vs concatenation (L57) | rule generated | nothing generated |
| Full Tailwind import vs split import, components vs utilities (L57) | utilities win | components win unless order is declared |
| `bg-brand` vs `bg-[#0a6]` after a token override (L57) | follows the override | ignores it |
| `@apply` vs utility class (L57) | copies declarations | one shared rule |
| Utility CSS size vs elements, past the pool (L57) | flat | markup grows linearly |
| `1fr` vs `minmax(0, 1fr)` row with tall content (L58) | grows to the content (1600) | bounded (552) once overflow is set |
| Sticky grid item, stretch vs `align-self: start` (L58) | scrolls away | pins |
| `overflow-x: hidden` vs `overflow-x: clip` on a wrapper (L58) | breaks sticky (scroll container) | sticky works |
| Fixed vs sticky header (L58) | out of flow, main under it | keeps its space |
| Container query vs media query for a nav in a 300px slot, 800px viewport (L58) | collapses | stays expanded |
| `table-layout: auto` vs `fixed` with a long token (L59) | content decides (35.6/364.4) | first row decides (200/200), overflow |
| Sticky header, `border-collapse: separate` vs `collapse` (L59) | border travels with the header | border scrolls away |
| `.field:has(:invalid)` vs `:has(:user-invalid)` message (L59) | shows at load | after the submit attempt |
| Tall table inside wrapper vs bare (L59) | page stays 500, wrapper scrolls | page becomes 900 |
| Row grids vs subgrid for label alignment (L59) | inputs at 43/101/46 | all at 101 |
| `popover` (auto) vs `popover=manual` when a second opens (L60) | the first closes | both stay open |
| `flip-block` on a popover with vs without `inset: auto` (L60) | flips (y 460) | does not (y 0, computed top 0px) |
| Details height with vs without `interpolate-size` (L60) | animates 20→120 | snaps to 120 |
| `closedby="any"` vs default modal, backdrop click (L60) | closes | stays open |
| Modal dialog scroll lock (L60) | not provided by the browser | needs `body:has(dialog:modal)` |

| Variant declares the public variable vs a private variable, nested card (L61) | 24px (leaks) | 16px |
| Registered `inherits: false` hook vs private variable, wrapper override (L61) | stays 16px | 4px |
| Tokens outside a layer vs in an earlier layer, layered override (L61) | override loses (red) | override wins (blue) |
| `color-mix(in oklab, #36c, black 12%)` vs relative `l - .08` (L61) | 41, 85, 172 | 28, 77, 177 |
| Registered vs unregistered colour token, 200 ms into a theme transition (L61) | mid value (128-ish) | already the end value |
| Style query vs `if(style())`, element holding the variable (L61) | not styled | styled |
| Button in forced colours vs with `forced-color-adjust: none` (L61) | system palette, tokens ignored | tokens kept |

| Margins 20/30 vs 30/−10 vs −30/−10 between siblings (L62) | 30 / 20 / −30 | (the largest, the sum, the most negative) |
| `content-box` vs `border-box`, `width: 100%` with padding and border in 400px (L62) | 450 | 400 |
| Fixed child with `transform` vs `opacity` ancestor (L62) | (110,110) | (10,10) |
| `auto-fill` vs `auto-fit`, 3 items in 600px (L62) | 4 tracks of 150 | 200px ×3 plus 0px |
| `min-width: 0` vs `overflow: hidden` on a flex item with a long word (L62) | both 150 | both release the minimum |
| `var(--x)px` vs `calc(var(--x) * 1px)` (L63) | 800 (unset) | 10 |
| `focus()` vs `scrollIntoView({block:'start'})` under a 60px sticky header (L63) | 139 (centred) | 0 (hidden under it) |
| `opacity: 0` vs `visibility: hidden` modal (L63) | focusable and clickable | neither |
| `content-visibility: auto` with and without `contain-intrinsic-size` (L63) | no placeholder: 0 of 200 skipped | 100px: 181 skipped |
| `transition: all` vs a named list when five properties change (L63) | five transitions | two |
| Unlayered vs layered vendor CSS against a component layer (L64) | unlayered wins (red) | layered below components loses (green) |
| `@container` vs `@media` for a card in a 200px column of an 800px viewport (L64) | red (narrow branch) | green (viewport branch) |
| Two equal chunks arriving A,B vs B,A; and with a layer statement (L64) | green, red | green, green |
| Global `p` rule vs `color` set on the host of a shadow root (L64) | not applied | inherited |
| Component root with and without `isolation: isolate` against a `z-index: 10` header (L64) | inner 9999 wins (d) | header wins (h) |
| Sparkline decided by a media query vs a container query across seven widths (P1) | cannot match the pattern | matches (shown at 900, 599, 360) |
| `minmax(0, 1fr)` or `min-width: 0` alone vs both removed (P1) | still passes | 9 / 12 |

| Variant sets the public `--card-pad` vs the private variable (P2) | nested card inherits 24 | nested card stays 16, outer 24 |
| `vendor` first vs last in the layer statement (P2) | vendor loses to components | fails checks 3, 4, 5 and 6 |
| Density 0.5 vs 0.8 on the medium button (P2) | 28px, a drop of 12 | 32px, a drop of 8 |

| `aspect-ratio` removed from mixed-ratio images at 360px (P3) | all boxes 215px high | 287, 191, 215px high |
| Stretched link covering half the card (P3) | image centre still hits the link | price area misses the link |

| Selected row colour translucent vs opaque on a sticky cell (P4) | scrolling cells show through | opaque, matches the row |
| Feed placeholder 40 or 80px vs the real 56px (P4) | scroll height drifts | 16800px, no drift |
| `scroll-padding-top` set vs not, after `focus()` on a half-hidden link (P4) | link 9.3px under the header | link clear of the header |

| Base field rule with `:not()` vs inside `:where()` (P5) | invalid border stays 2px | 3px, state rule wins |
| `px` body font vs `rem` at a 200% root font (P5) | label stays 16px | label 32px |
| Custom checkbox with vs without a forced-colours rule (P5) | checked and unchecked identical (184 and 184 pixels) | checked 251, unchecked 184 |

| Dark island inside a light page, tokens with `light-dark(var(), var())` (P6) | island resolves with the root's scheme | island button rgb(138, 180, 248), nested light island rgb(26, 95, 194) |
| Print rule in the last layer vs a more specific dark selector (P6) | dark page prints dark | prints white with the toolbar hidden |
| Card with and without its own `transition` on a theme change (P6) | jumps at once | between the two colours at 60ms |

## 7. Lessons learned from exercises

*(Appended only after you confirm and discuss exercise results.)*

## 8. Retrieval queue (spaced repetition)

| Question | First asked | Re-ask in |
|---|---|---|
| Name the three style-sheet origins. | L01 | L04, R01 |
| What happens to an unrecognized declaration? to an unrecognized selector in a list? | L01 | L05, R01 |
| Why can `@import` hurt load performance? | L01 (answered in L50) | R01, R07 |
| What are the pipeline stages after the CSSOM exists? | L01 | L04, L47, R01 |
| State the cascade sort criteria in order. | L02 | L04, R01 |
| Why is origin order reversed for `!important`? Where do animations/transitions sit? | L02 | L04, R01 |
| Which value is inherited: declared, specified or computed? | L02 | L04, R01 |
| `unset` vs `inherit` vs `initial` vs `revert`? | L02 | L04, R01 |
| Why do form controls ignore the body font? | L02 | L06, L40, R01 |
| How is specificity compared; what are `:is/:not/:where/:has` worth? | L03 | L05, L07, R01 |
| Layer order for normal vs important declarations; where does unlayered fall? | L03 | L33, R01, R05 |
| Why can't an ancestor's ID selector beat a child's class for `color`? | L03 | L04, R01 |
| List the six value stages and the pipeline stage for each. | L04 | R01, L47 |
| Computed vs used vs resolved value? | L04 | R01, L11, L41 |
| `em` for `font-size` vs `em` for `padding`; `rem`? | L04 | R01, L08 |
| What is IACVT and what does the property do? | L04 | R01, L34 |
| Why can't `height: auto` be transitioned? | L04 | L36, L44 |
| Define simple/compound/complex selector and subject. | L05 | L06, R02 |
| Six attribute operators + flags; what do empty-substring selectors match? | L05 | L06, L07, R02 |
| `.a .b` vs `.a.b` vs `.a > .b` vs `+` vs `~`; what can combinators not do? | L05 | L06, L07, R02 |
| How do you escape `2xl:p-4`? Why do attribute selectors ignore typed input values? | L05 | L07, R02 |
| Pseudo-class vs pseudo-element: syntax, specificity, placement. | L06 | L07, R02 |
| Select positions for `3n+2`, `-n+3`, `n+4`; `-child` vs `-of-type`; what does `of S` do? | L06 | L07, R02 |
| `:focus` vs `:focus-visible` vs `:focus-within`; why guard `:hover`? | L06 | L45, R02 |
| Why is `input:invalid` poor UX; what are the alternatives? | L06 | L40, R02 |
| Why is `::before` sometimes invisible? What are pseudo-elements not? | L06 | L39, R02 |
| `:is` vs `:where` vs `:not` vs `:has`: specificity and forgiving behavior? | L07 | L33, R02 |
| Write a selector for "card containing an image", "label before required input", "item before the hovered item". | L07 | R02 |
| How do you feature-detect and progressively enhance with `:has()`? | L07 | L53, R02 |
| What makes selectors slow, and what is folklore? | L07 | L51, R02 |
| What is a CSS px? What are `em`, `rem`, `ch`, `lh` relative to? | L08 | L09, R02 |
| Explain `svh`/`lvh`/`dvh`; why `100vh` and `100vw` misbehave. | L08 | L29, R02 |
| What do `%` values refer to for padding-top, height, line-height, translate? | L08 | L41, R02 |
| Browser zoom vs default font-size setting: which units follow which? | L08 | L16, L45, R02 |
| Define min-content, max-content, fit-content; what does `width: auto` do for a block vs a float vs abspos? | L09 | L11, L22, R02 |
| `min()` vs `max()`: which is the upper bound? Define `clamp()`. List three `calc()` syntax traps. | L09 | L16, R02 |
| Derive a fluid `clamp()` from two (viewport, size) points; why must it have a `rem` term? | L09 | L16, L45 |
| `env(safe-area-inset-*)`: what opts in, and which fallback patterns exist? | L09 | L29, L45 |
| Why can `img{max-width:100%}` collapse a `figure{width:min-content}`? | L09 | L11, R02 |
| Status of `round()`/`mod()`/`rem()`; `rem` unit vs `rem()` function. | L09 | L38, R02 |
| Color space vs gamut; why OKLCH over HSL for scales? | L10 | L17, R02 |
| Write a fallback + wide-gamut color declaration; what does `@media (color-gamut: p3)` mean? | L10 | L17, L53 |
| `color-mix()` percent normalization; relative color syntax for a hover state. | L10 | L34, R05 |
| `color-scheme` vs `light-dark()` vs `prefers-color-scheme`. | L10 | L40, L45 |
| WCAG 2.x contrast thresholds; alpha vs `opacity`. | L10 | L21, L45 |
| Gradient stop fix-up rules; hard stops; `in oklch longer hue`. | L10 | L17, L36 |
| Draw the box; what does `box-sizing: border-box` change and which properties does it apply to? | L11 | L12, R02 |
| Write the horizontal constraint equation; what happens when over-constrained (ltr)? | L11 | L12, R02 |
| Order of resolving `width`, `min-width`, `max-width`; who wins? | L11 | L23, L27, R02 |
| What do percent padding/margin/width/height refer to; when does percent height become `auto`? | L11 | L13, L41 |
| Why does a border need `border-style`? Which inline-box properties don't apply? | L11 | L12, R02 |
| Logical property mapping in `vertical-rl`; logical vs physical in the cascade. | L11 | L19, L45 |
| `display` outer vs inner; two-value forms of `inline-block`, `flex`, `flow-root`. | L12 | L22, L25 |
| What creates a BFC and what are its three effects? | L12 | L13, L19, R02 |
| Margin-collapsing cases, values (`30, 20, -10`), and what prevents it. | L12 | L22, R02 |
| Why a gap under an inline image / between inline-blocks, and the fixes. | L12 | L22, R02 |
| `none` vs `visibility: hidden` vs `opacity: 0` vs `contents`. | L12 | L40, L45 |
| Why a float container collapses and three fixes. | L12 | R02 |
| `overflow` values: which create scroll containers/BFCs; the one-axis conversion rule. | L13 | R02, L23 |
| Why sticky fails under `overflow-x: hidden`; how to find the scroll container. | L13 | L20, R02 |
| How the containing block is determined for static/absolute/fixed; which properties create one. | L13 | L19, L20, R03 |
| Single-line ellipsis recipe and the flex `min-width: 0` rule. | L13 | L14, L23 |
| Replaced-element sizing, `width`/`height` attributes, `object-fit`, 300×150 default. | L13 | L41, R02 |
| `scrollbar-gutter: stable` and the modal scroll-lock jump. | L13 | L40, L45 |
| Why does `overflow-x: hidden` break `position: sticky`, and what is the alternative? | R02 | L19, L40 |
| When is `min-width: 0` needed on a flex item with an ellipsis, and when is it not? | R02 | L22, L23 |
| Why does one typo in a normal selector list drop the `:hover` rule too, and what would `:is()` change? | R02 | L33, R03 |
| Why does `li { display: flex }` un-hide `[hidden]`, and what is the least-escalating fix? | R02 | L33, R03 |
| Family vs face vs glyph; at what granularity does fallback happen, and when does a web font download? | L14 | L15, L16, R03 |
| The three loading periods and the five `font-display` values. | L14 | L16, L51 |
| What do `size-adjust`, metric overrides and `font-size-adjust` each fix, and which are limited-availability? | L14 | L16, L51 |
| Registered variable axes and their CSS properties; why re-declare all of `font-variation-settings`? | L14 | L16, L36 |
| What does the `font` shorthand require, and what does it reset? | L14 | L15, L40 |
| Why does a font preload need `crossorigin`, even same-origin? | L14 | L51 |
| `line-height: 1.5` vs `150%`: what does a bigger child inherit? | L15 | L16, L26 |
| Why does `anywhere` fix a flex overflow when `break-word` doesn't? | L15 | L17, L22 |
| Name the `white-space-collapse` / `text-wrap-mode` pair for `pre-wrap` and `nowrap`. | L15 | L16, L40 |
| What does `text-wrap: balance` do to the box width, and what limits it? | L15 | L16, L51 |
| Which three things make `text-overflow: ellipsis` show? | L15 | L22, L35 |
| What happens to `line-height` when you write `font: …` after it? | L15 | L16 |
| Why does `5vw` never grow under zoom, while `1rem` doubles at 200%? | L16 | L17, L26 |
| Derive a fluid `clamp()` for 16px→20px between 320px and 1280px. | L16 | L18, L26 |
| Why is `cqi` on the container itself wrong, and what does it resolve to? | L16 | L22, L51 |
| What does `1ch` measure, and why isn't `65ch` 65 characters? | L16 | L17, L26 |
| Which units follow the user's default font size? | L16 | L22 |
| Why does `border: 1px red` render nothing? | L17 | L18, L26 |
| Defaults of `background-origin` and `background-clip`, and what that implies for borders? | L17 | L18, L22 |
| Why is `border-radius: 9999px` a pill while `50%` isn't? | L17 | L18, L26 |
| Why can `filter: drop-shadow()` break a `position: fixed` child? | L17 | L18, L21 |
| Which rule applies to colour in a layered `background`, and which layer is on top? | L17 | L18 |
| Name six properties that create a stacking context and two that don't. | L18 | L19, L20 |
| Group `opacity` vs per-child alpha: what differs at the overlap? | L18 | L20 |
| `opacity: 0` vs `visibility: hidden` vs `display: none`: painting, hit-testing, layout? | L18 | L19, L21 |
| Why can `mix-blend-mode` do nothing, and what does `isolation: isolate` change? | L18 | L20 |
| Does a mask block clicks where it's transparent? Does `clip-path`? | L18 | L21 |
| Which properties capture a `fixed` child (and which don't)? | L19 | L20, R03 |
| Why does a sticky header stop sticking inside `overflow-x: hidden`? What is the fix? | L19 | L20, R03, L30 |
| How is an over-constrained absolute box (`left`, `right`, `width`) resolved in ltr and rtl? | L19 | R03 |
| Which `position` values create a stacking context? | L19 | L20, R03 |
| How do `inset-inline-start` and `inset-block-start` map in rtl and vertical-rl? | L19 | L22, R03 |
| In which order does a stacking context paint its contents? | L20 | R03 |
| Why does a `z-index: 9999` child lose to a sibling with `z-index: 2`? How do you fix it? | L20 | L21, R03 |
| `z-index: auto` vs `0` on a positioned box? | L20 | R03 |
| Which elements honour `z-index` without `position`? | L20 | R03, L22 |
| Why does a `z-index: -1` pseudo-element disappear behind its parent? | L20 | R03, L23 |
| `dialog.show()` vs `showModal()`: top layer, inertness, backdrop? | L21 | R03 |
| What does the top layer escape that `z-index` can't? | L21 | R03, L50 |
| `popover="auto"` vs `"manual"`? | L21 | R03 |
| Three ingredients for animating a dialog's exit? | L21 | R03 |
| What does `closedby="any"` add, and who lacks it? | L21 | R03 |
| Why does `overflow-x: clip` fix sticky where `hidden` does not? | R03 | L22, L40 |
| A modal with `z-index: 9999` loses to a sibling; name three fixes and the top-layer alternative. | R03 | L22, L40 |
| `filter` vs `box-shadow` on a card: effect on fixed descendants and on top-layer elements. | R03 | L22, L53 |
| Which axis does `justify-content` use for `column`? How does `rtl` change `row`? | L22 | L23, L24, R04 |
| Write free space; where do auto margins go relative to `justify-content`? | L22 | L23, R04 |
| What do `space-between/around/evenly/center` do with negative free space? | L22 | L23, R04 |
| When does `align-items: stretch` not stretch? When does `align-content` do nothing? | L22 | L23, L24, R04 |
| How do percentage `gap` and percentage heights resolve in flex? | L22 | L23, R04 |
| What does `order` change, and what does it not? What does `reading-flow` add? | L22 | L24, R04, L55 |
| Expand `flex: 1`, `auto`, `none`, `0`, `10px`. What basis does an omitted basis get? | L23 | L24, R04 |
| In what order is the flex base size chosen? What is the hypothetical main size used for? | L23 | L24, R04 |
| Run the resolve-flexible-lengths loop for `600px`, three `1 1 100px` items, first `max-width: 150px`. | L23 | L24, R04 |
| What weights shrinking, and why does padding matter? What if grow factors sum to .5? | L23 | R04 |
| State the automatic minimum size rule; which `overflow` values reset it, which don't? | L23 | L24, R04, L40 |
| Why can `flex: 1` give unequal widths? Where does `min-width: 0` go for ellipsis? | L23 | L24, R04 |
| Why does a column's scrolling child not scroll, and what's the fix? | L23 | L24, L28, R04 |
| Name the five flex moves and the declaration that carries each. | L24 | R04, L28 |
| Why must `min-height: 0` be on every flex ancestor in a scroll chain? | L24 | L28, R04 |
| Why does a stretched flex item fail to stick, and what are two fixes? | L24 | R04 |
| What breaks with `justify-content: space-between` on a wrapped list? What replaces it? | L24 | L26, R04 |
| When does `height: 100%` on a child of a flexed item work? | L24 | R04 |
| List the flex diagnosis ladder. | L24 | R04, L62 |
| What are the two phases of grid layout, and which depends on which? | L25 | L26, R04 |
| What does `grid-column: 1 / -1` span when implicit columns exist? | L25 | L26, L27, R04 |
| Sparse vs `dense` auto-placement for items asking for columns 3, 2, 1? | L25 | L26, R04 |
| What do percentage widths on a grid item resolve against? | L25 | L27, R04 |
| Why is `1fr` really `minmax(auto, 1fr)`, and how do you avoid blowout? | L26 | L27, R04 |
| `auto-fill` vs `auto-fit`: what happens to empty tracks? | L26 | L27, R04 |
| Write the responsive card grid and explain `min(100%, W)`. | L26 | L28, R04 |
| What does `justify-content: center` do to an empty `auto` track? | L26 | R04 |
| What makes a `grid-template-areas` declaration invalid, and what happens to a mistyped area name? | L27 | L28, R04 |
| `place-self: end center`: which value is which axis? | L27 | L28, R04 |
| Why does a nested grid not align with its parent, and what fixes it? | L27 | L28, R04 |
| How does subgrid make card footers line up? | L27 | R04 |
| How do you decide between flex and grid? Name the question that matters most. | L28 | R04, L62 |
| Why can a `1fr` shell row make the page scroll, and what are the two fixes? | L28 | R04 |
| What do percentage widths resolve against in flex vs grid? | L28 | R04 |
| Why does a sticky grid item scroll away, and what are two fixes? | L28 | R04 |
| What does a mobile browser do without the viewport meta tag? | L29 | L30, L62 |
| Which of `min-width:600`, `max-width:600`, `width<600`, `width>=600` are true at exactly 600? | L29 | L30, R05 |
| What is `em` in a media query? | L29 | L31, R05 |
| When does a `matchMedia` `change` event fire? | L29 | L31 |
| What does `sizes` do and why is a wrong one costly? | L30 | L31, R05 |
| Which file does a 300px image fetch with `sizes=100vw` vs `300px`? | L30 | L31, R05 |
| How do you reserve space for an image before it loads? | L30 | L31, R05 |
| `object-fit: contain` vs `cover`; what does `object-position` do? | L30 | L31, R05 |
| Why can a container never match its own `@container` rule? | L31 | L32, R05 |
| What collapses a container to zero width? | L31 | L32, R05 |
| What do `cqh` and `cqi` fall back to with no suitable container? | L31 | R05 |
| What is `em` in a container query vs a media query? | L31 | R05 |
| Which three CSS properties make large codebases hard to style? | L32 | L33, R05 |
| Why does a BEM modifier placed before its element rule lose? | L32 | L33, R05 |
| Why can a layered utility lose to an unlayered component rule? | L32 | L33, R05 |
| What crosses a shadow root and what does not? | L32 | L33, R05 |
| Where do layers sit relative to specificity, and what beats every layer? | L33 | L34, R05 |
| How does `&` affect specificity, and why does `&__title` not work? | L33 | L34, R05 |
| What does a bare selector in `@scope` not match, and what do `:scope` and `&` mean? | L33 | R05 |
| Order of specificity, scope proximity and source order? | L33 | R05 |
| When is a `var()` fallback used, and when not? | L34 | L35, R05 |
| Where is `--a: var(--b)` resolved, and why is `2em` special? | L34 | L35, R05 |
| Where can `var()` not be used? | L34 | R05 |
| What does `all: unset` do to custom properties? | L34 | R05 |
| What makes an `@property` rule ignored? | L35 | R05 |
| What does an invalid value do on a registered property, by `inherits`? | L35 | R05 |
| What must be set for `light-dark()` to follow the user's preference? | L35 | R05, L36 |
| Why does a semantic token stay stale in a theme scope, and the fix? | L35 | R05 |
| What does a transform leave unchanged, and what does it extend? | L36 | L37, L38 |
| Order of translate, rotate, scale and `transform`; effect of function order? | L36 | L37 |
| What flattens a `preserve-3d` scene, and where must `perspective` be? | L36 | L37, L38 |
| When does a transition not start, and what happens on reversal? | L36 | L37, L38 |
| Fill-mode values before, during and after a delayed animation? | L37 | L38, L39 |
| Where does easing apply in a keyframe animation? | L37 | L38, L40 |
| What restarts an animation, and what does not? | L37 | L38 |
| What does `prefers-reduced-motion` do by itself, and what does an infinite animation do under it? | L37 | L38, L45 |
| Why does `animation-timeline` placed before the `animation` shorthand not work? | L38 | L39, L40 |
| What do `entry`, `contain` and `exit` cover, and what do lengths in `animation-range` count from? | L38 | L39, R06 |
| What does an exit effect on `display` need? | L38 | L39, R06 |
| What is the order of the view-transition promises, and what breaks one? | L38 | L40, R06 |
| When does `::before` generate a box, and what is it not in? | L39 | L40, R06 |
| Which interactions match `:focus-visible`, and what does `outline: none` do? | L39 | L40, L45 |
| What does `pointer-events: none` leave working? | L39 | L40, L46 |
| How does generated content with and without alt text appear in the accessible name? | L39 | L45 |
| Which UA defaults do form controls have, and what is the reset? | L40 | L41, L45 |
| What does `appearance: none` do to a checkbox's size, and what does it keep? | L40 | L45, P5 |
| How do `:invalid` and `:user-invalid` differ, and what triggers the second? | L40 | L45, P5 |
| Why can a custom switch lose its state in forced colours, and what survives? | L40 | L45, P5 |
| What is a contribution, and how do block, flex `nowrap`, flex `wrap` and float parents combine them? | L41 | L42, L43 |
| What is a cyclic percentage, and what happens to percentage width, padding and margin in a shrink-wrapped parent? | L41 | L42, R06 |
| When does a percentage height resolve, and which parents are definite? | L41 | L42, L47 |
| How does `stretch` differ from `width: 100%`, and what does quirks mode change? | L41 | L43, L45 |
| How does `aspect-ratio` pick a size, and when is it ignored or overridden by content? | L42 | L43, L47 |
| What do image `width` and `height` attributes become, and why is `height: auto` needed? | L42 | L43, L50 |
| Do `scroll-padding` and `scroll-margin` need snapping, and which element carries each? | L42 | L45, R06 |
| What are `mandatory` and `proximity` snapping, and what is the snapport? | L42 | L44, R06 |
| Which physical side is `margin-inline-start` in rtl, `vertical-rl` and `sideways-lr`, and what do `writing-mode` and `direction` each do? | L43 | L44, R06 |
| What do padding and margin percentages refer to in a vertical box? | L43 | L47, R06 |
| How do `[dir]`, `:dir()` and CSS `direction` differ, and what does `<bdi>` fix? | L43 | L45, R06 |
| How are multicol column counts and widths decided, and what overflows when the height is fixed? | L43 | L47, R06 |
| What are the two ways to anchor and when does each fit? | L44 | R06, L47 |
| Why do repeated anchor names stick to the last anchor, and which popovers get an implicit anchor? | L44 | R06, L50 |
| What does `interpolate-size` animate and not animate, and how do you opt in safely? | L44 | R06, L53 |
| How do tier and failure mode decide the pattern for a new feature? | L44 | R06, L53 |
| How do you compute a contrast ratio, and what are the three thresholds? | L45 | L46, R07 |
| Why is a shadow-only focus ring a defect, and what survives forced colors? | L45 | L46, P5 |
| Which CSS choices make text and layout survive larger text, text spacing and 320px reflow? | L45 | L46, P5 |
| What does `contrast-color()` return, and what can still go wrong? | L45 | L53, R07 |
| What five questions describe a hidden element, and how do `display: none`, `visibility: hidden`, `opacity: 0`, `inert` and the visually-hidden pattern answer them? | L46 | L47, R07 |
| Why is `aria-hidden="true"` on a button a defect, and what are the repairs? | L46 | R07, P5 |
| What does `[hidden]` compute to, and what overrides it? | L46 | R07, P5 |
| What do Tab and the accessibility tree follow under `order`, `row-reverse`, grid placement and `reading-flow`? | L46 | R07, P5 |
| What does the HTML parser repair that the DOM API does not, and which three repairs did we measure? | L47 | R07, L62 |
| What does a bad declaration, a bad selector in a list and a bad `:is()` argument each drop? | L47 | R07, L62 |
| What blocks a classic script, first paint and the load event, and how is a stylesheet's encoding chosen? | L47 | L48, R07 |
| Why does the same class toggle cost 0.1 ms on a leaf and tens of milliseconds on the root, and what could not be measured reliably? | L47 | L49, R07 |
| What do the stages after style do, and which does a compositor-driven change skip? | L48 | L49, R07 |
| How do you test whether an animation is compositor-driven, and which properties passed in Chrome 153? | L48 | L49, R07 |
| What creates a composited layer, and what is the cost of promoting everything? | L48 | L49, R07 |
| Why does a `fixed` element stop being fixed under a `transform` or `filter` ancestor, and what shares that side effect? | L48 | R07, P5 |
| What are the Performance panel, the Rendering tab and the Layers panel each made of? | L49 | R07, L50 |
| How does a thrash differ from a batched update in the trace, and what did the invalidation trace show for a class change? | L49 | L51, R07 |
| Which changes report a layout shift, and which do not? | L49 | L51, R07 |
| Why use `styleAndLayoutStart` and what is `blockingDuration` computed over? | L49 | L51, R07 |
| Which of first paint, DOMContentLoaded and load does each attachment style hold? | L50 | L51, R07 |
| Why did the `@import` chain cost the sum of its files? | L50 | L52, R07 |
| What does each `font-display` keyword do, and which can leave the fallback for good? | L50 | L51, R07 |
| Why does a font preload need `crossorigin` and the exact URL? | L50 | L53, R07 |
| What did `content-visibility: auto` and plain `contain` each buy in the probe, and what does a skipped box need? | L51 | L52, R07 |
| Which part of a slow click dominated, and how do input delay, processing and presentation differ? | L51 | L53, R07 |
| What do `checkVisibility({contentVisibilityAuto:true})` and `contentvisibilityautostatechange` report? | L51 | L52, R07 |
| What are the reported Core Web Vitals thresholds and what can CSS affect in each? | L51 | R07 |
| In what order do normal and important declarations rank across layers, unlayered rules and inline style? | L52 | R07 |
| What does the protocol's matched-rule list contain and omit? | L52 | R07 |
| How do you find the element that makes a page scroll sideways, and what is a stuck flex item? | L52 | R07 |
| What makes a reproduction minimal, and how does delta debugging get there? | L52 | R07 |
| Why can a z-index of 5 lose to a header with z-index 1, and what fixes it? | R07 | L58 |
| Why must a defect check be tried against a wrong fix that should still fail? | R07 | L52 reread, L63 |
| Which of the four mechanisms fits a new feature, and what decides it? | L53 | L54, R08 |
| Why does a bogus value fall back but a missing variable does not? | L53 | L54, L58 |
| What do `not`, mixed `and`/`or` and an unknown function do inside `@supports`? | L53 | L55, R08 |
| Where do Browserslist queries get their data, and what is Baseline? | L53 | L54, R08 |
| When can a minifier remove a fallback, and what do you do about it? | L53 | L54, L63 |
| What does a CSS Module change about a class name and what does it leave alone? | L54 | L55, R08 |
| Why can a route look different after client-side navigation, and how do you design against it? | L54 | L55, L58 |
| Why does an unlayered module beat a layered global? | L54 | L55, L58 |
| What does hydration do with a text mismatch and with an attribute-only mismatch? | L54 | L55, R08 |
| When is an inline custom property better than a class or an inline style? | L54 | L55, L62 |
| What does Emulated encapsulation add to a selector and what does that do to specificity? | L55 | L56, R08 |
| Who owns a projected node and what does that mean for styling it? | L55 | L56, L62 |
| What crosses a shadow boundary, and who wins normal and important declarations? | L55 | L56, R08 |
| Why does an overlay panel still get its component's scoped rule, and what does it lose? | L55 | L56, L62 |
| Why should a design system ship its CSS in a layer and expose tokens? | L55 | L56, L62 |
| What are the three times CSS can be generated, and which approaches belong to each? | L56 | L57, R08 |
| Why did styled-components emit 17 rules for four buttons while Emotion emitted 9? | L56 | L57, L62 |
| What do utility generators move from the stylesheet to the markup, and what was measured? | L56 | L57, R08 |
| How do you keep a dynamic value to one rule? | L56 | L57, L62 |
| What happened to UnoCSS without preflights, and why? | L56 | L57, R08 |
| Which strings does a utility generator turn into rules, and why does concatenation fail? | L57 | L58, R08 |
| Why does a utility stylesheet stop growing, and what did the measurement not cover? | L57 | L58, R08 |
| What order do the full and the split Tailwind imports give components and utilities? | L57 | L58, L62 |
| What does `@apply` produce, and what does `!` compile to? | L57 | L58, L62 |
| What are hard constraints versus weights in the decision procedure, and which part is judgment? | L57 | L58, L62 |
| Why does a `1fr` row not stop the page from scrolling, and what does `overflow: auto` on main change? | L58 | L59, R08 |
| Why does a sticky grid item need `align-self: start`? | L58 | L59, L62 |
| What breaks `position: sticky` when an ancestor has `overflow-x: hidden`, and what is the replacement? | L58 | L59, R08 |
| How do you stop fragment links landing under a sticky header? | L58 | L59, L62 |
| When does a container query beat a media query for navigation? | L58 | L59, R08 |
| How do `table-layout: auto` and `fixed` size columns? | L59 | L60, R08 |
| Why is the corner of a double-sticky table hidden without a z-index, and what happens to header borders under `border-collapse: collapse`? | L59 | L60, L62 |
| Why does an input stretch a `1fr` track and a fieldset overflow a narrow flex parent? | L59 | L60, R08 |
| What does `tabular-nums` need in order to work? | L59 | L60, L62 |
| Why use `:has(:user-invalid)` rather than `:has(:invalid)` for error messages? | L59 | L60, R08 |
| How does `<details name>` become an exclusive accordion, and what animates its height? | L60 | L61, R08 |
| What does `showModal()` do for focus and the rest of the page, and what does it not do? | L60 | L61, L62 |
| Which popovers close when another opens (auto, manual, nested)? | L60 | L61, R08 |
| Why does `flip-block` fail on a popover and what fixes it? | L60 | L61, L62 |
| Why are radio or `:target` tabs not accessible tab widgets, and what is the status of `interestfor`? | L60 | L61, R08 |
| What is the lookup order of a component's public hook, and what does the semantic token do? | L61 | L62, R08 |
| When does a variant's variable leak into nested instances, and how do you stop it? | L61 | L62, R08 |
| Why must tokens be in a layer if a later layer overrides them? | L61 | L62, R08 |
| What does a style query style, and what does `if()` style? | L61 | L62 |
| What happens to token colours in forced colours, and what keeps them? | L61 | L62, R08 |
| What does `@supports not (a) and (b)` do without parentheses? | R08 | L62, L63 |
| Which of `width: 100%` and `min-width: 0` frees an input in a `1fr` grid when its parent is a label? | R08 | L62 |
| Why must a colour check wait after a theme switch? | R08 | L63 |
| What are the gap results of margins 20/30, 30/−10 and −30/−10, and what blocks collapsing? | L62 | L63, L64 |
| Why does a `z-index: 999` dropdown lose to a `z-index: 1` header? | L62 | L63, L64 |
| What releases a flex item's automatic minimum size? | L62 | L63 |
| Which ancestor properties change the containing block of a fixed child? | L62 | L63, L64 |
| What is the six-step answering routine? | L62 | L63, L64 |
| Why does `width: var(--x)px` not fall back to an earlier width, and what fixes it? | L63 | L64, P1 |
| Which ancestor `overflow` values stop sticky, and which does not? | L63 | L64, P1 |
| What does `content-visibility: auto` change besides skipping, and what stops it skipping? | L63 | L64, P1 |
| Which of `opacity: 0`, `visibility: hidden` and `inert` leave a modal focusable? | L63 | L64, P1 |
| How do you keep an anchor from landing under a sticky header, and why is a `box-shadow` focus ring risky? | L63 | L64, P1 |
| What does an unlayered vendor stylesheet do to your layers, and what is the fix? | L64 | P1, P2 |
| In what order does `@scope` compare specificity, proximity and source order? | L64 | P1, P2 |
| How does a layer order statement protect against chunk order? | L64 | P1, P2 |
| What crosses a shadow boundary and what does not? | L64 | P1, P2 |
| Why is a content track `minmax(0, 1fr)` and what hides its removal? | P1 | P2, P6 |
| Why does the KPI sparkline pattern need a container query? | P1 | P2, P6 |
| Why hide rail labels visually instead of `display: none`? | P1 | P2, P6 |
| What are the parts of a system-design answer and what belongs in the exit condition? | L64 | P1, P6 |
| What goes wrong if the vendor layer is declared after components, and what does the layer statement fix? | P2 | P3, P6 |
| Why must `[data-theme]` paint its own `background` and `color`? | P2 | P3, P6 |
| Why does a variant set the private variable and not the public hook? | P2 | P3, P6 |
| Why can a contrast check pass on an unstyled page? | P2 | P3, P6 |
| Why does `auto-fill` with `minmax(220px, 1fr)` give 4, 2, 2, 1 columns and what makes the track widen with a long name? | P3 | P4, P6 |
| What gives an image a box before it loads, and what does the CSS ratio add? | P3 | P4, P6 |
| Why does the focus ring of a stretched link live on `::after`? | P3 | P4, P6 |
| Why must a sticky grid item have `align-self: start`? | P3 | P4, P6 |
| Why do row colours go on `td` in a table with sticky columns? | P4 | P5, P6 |
| What happens to the scroll height if a `content-visibility` placeholder is not the real height? | P4 | P5, P6 |
| Why does the table width stay 1170px with a fixed layout and `width: 100%`? | P4 | P5, P6 |
| How do you stop a focused row hiding under a sticky header? | P4 | P5, P6 |
| Why did the invalid border not apply when the base rule used `:not()`, and what fixes it? | P5 | P6 |
| Why must text be in `rem` for a user who raised the default font size? | P5 | P6 |
| What happens to a custom checkbox's checked state in forced colours, and what restores it? | P5 | P6 |
| Which cues mark required, invalid and checked without colour? | P5 | P6 |
| How do `light-dark(var(--a), var(--b))` tokens behave in a nested theme island, and what does the island set? | P6 | none (last item) |
| Why does a print rule in the last layer beat a more specific dark selector? | P6 | none (last item) |
| Why can a semantic token that is a colour literal still pass every contrast check? | P6 | none (last item) |
| What does a container query give a card that a media query cannot? | P6 | none (last item) |

*R01 (Foundations review) re-asked every item above; items missed in R01 should be re-asked again in R02 and in L05–L07.*
*Lesson 09's warm-up re-asked items from L04, L07 and L08.*
*Lesson 10's warm-up re-asked items from L02, L04, L08 and L09.*
*Lesson 11's warm-up re-asked items from L03, L04, L08, L09 and L10.*
*Lesson 12's warm-up re-asked items from L09, L10 and L11.*
*Lesson 13's warm-up re-asked items from L09, L11 and L12.*
*Review R02 (Values and Box Model) re-asked the Lesson 05–13 retrieval items above plus three Module 1 items; items missed in R02 should be re-asked in L14–L16 and L22.*
*Lesson 14's warm-up re-asked items from L02, L04, L08, L12, L13 and R02.*
*Lesson 15's warm-up re-asked items from L02, L04, L12, L13 and L14.*
*Lesson 16's warm-up re-asked items from L08, L09, L10, L14 and L15.*
*Lesson 17's warm-up re-asked items from L02, L10, L11 and L13.*
*Lesson 18's warm-up re-asked items from L10, L13 and L17.*
*Lesson 19's warm-up re-asked items from L11, L12, L13 and L18.*
*Lesson 20's warm-up re-asked items from L12, L13, L18 and L19.*
*Lesson 21's warm-up re-asked items from L13, L18, L19 and L20.*

*Review R03 (Visual Styling and Positioning) re-asked the Lesson 14–21 retrieval items plus Lessons 02–13 spiral items; items missed in R03 should be re-asked in L22–L24 and L33.*
*Lesson 22's warm-up re-asked items from L11, L12, L13, L19 and L20; items missed in R03 should appear again in L23 and L24.*
*Lesson 23's warm-up re-asked items from L09, L11, L13 and L22; items missed in R03 or L22 should appear again in L24.*
*Lesson 24's warm-up re-asked items from L19, L22 and L23. Module 8 (Flexbox) is complete: Review R04 (after Lesson 28) will cover M8–M9.*
*Lesson 25's warm-up re-asked items from L19, L22, L23 and L24. Items missed here should appear again in L26 and L28.*
*Lesson 26's warm-up re-asked items from L22, L23 and L25. Items missed here should appear again in L27 and L28.*
*Lesson 27's warm-up re-asked items from L22, L25 and L26. Items missed here should appear again in L28 and R04.*
*Lesson 28's warm-up re-asked items from L19, L23, L24, L25, L26 and L27. Module 9 (Grid) is complete: Review R04 covers L22–L28 next.*
*Review R04 (Layout Systems) re-asked the Lesson 22–28 retrieval items plus ten spiral items from L02–L21; items missed in R04 should be re-asked in L29–L31 and L62.*
*Lesson 29's warm-up re-asked items from L03, L08, L26, L27 and L28. Items missed here should appear again in L30 and L31.*
*Lesson 30's warm-up re-asked items from L11, L13, L16, L26 and L29. Items missed here should appear again in L31 and R05.*
*Lesson 31's warm-up re-asked items from L12, L26, L29 and L30. Module 10 (Responsive) is complete; items missed here should appear again in L32 and R05.*
*Lesson 32's warm-up re-asked items from L02, L03, L07, L29 and L31. Items missed here should appear again in L33 and R05.*
*Lesson 33's warm-up re-asked items from L03, L07, L31 and L32. Module 11 (Architecture) is complete; items missed here should appear again in L34 and R05.*
*Lesson 34's warm-up re-asked items from L04, L32 and L33. Items missed here should appear again in L35 and R05.*
*Lesson 35's warm-up re-asked items from L04, L32, L33 and L34. Module 12 is complete; R05 is next and covers L29–35.*
*Review R05 (Responsive, Architecture, Variables) re-asked the Lesson 29–35 retrieval items plus six spiral items from L02–L28; items missed in R05 should be re-asked in L36–L38 and L62.*

*Review R06 (Motion, Interaction, Sizing, Modern CSS) re-asked the Lesson 36–44 retrieval items plus six spiral items from L02–L35; items missed in R06 should be re-asked in L45–L47 and L62. R06 also exposed an error in Lesson 44 (a popover reset is needed for `anchor()` offsets, not for `position-area`), corrected there.*

*Lesson 45's warm-up re-asked items from L16, L29, L35, L37, L39 and L40. Items missed here should appear again in L46 and R07.*

*Lesson 46's warm-up re-asked items from L12, L21, L22, L39, L42 and L45. Module 17 is complete; items missed here should appear again in L47 and R07.*

*Lesson 47's warm-up re-asked items from L02, L03, L07, L12, L34 and L46. Items missed here should appear again in L48 and R07.*

*Lesson 48's warm-up re-asked items from L19, L20, L36, L37 and L47. Items missed here should appear again in L49 and R07.*

*Lesson 49's warm-up re-asked items from L20, L47 and L48. Module 18 is complete; items missed here should appear again in L50 and R07.*

*Lesson 36's warm-up re-asked items from L17, L19, L20, L29 and L35. Items missed here should appear again in L37 and L38.*
*Lesson 37's warm-up re-asked items from L29, L33, L34 and L36. Items missed here should appear again in L38 and R06.*
*Lesson 38's warm-up re-asked items from L21, L36 and L37. Module 13 is complete; items missed here should appear again in L39 and R06.*
*Lesson 39's warm-up re-asked items from L02, L03, L21, L29 and L38. Items missed here should appear again in L40 and L45.*
*Lesson 40's warm-up re-asked items from L02, L03, L21, L29 and L39. Module 14 is complete; items missed here should appear again in L45 and R06.*
*Lesson 41's warm-up re-asked items from L09, L11, L13, L23, L26 and L40. Items missed here should appear again in L42 and R06.*

*Lesson 42's warm-up re-asked items from L11, L13, L19, L30 and L41. Items missed here should appear again in L43 and R06.*

*Lesson 43's warm-up re-asked items from L08, L11, L15 and L42. Items missed here should appear again in L44 and R06.*

*Lesson 44's warm-up re-asked items from L19, L21, L38, L40 and L41. Items missed here should appear again in R06 and L47.*

*Lesson 50's warm-up re-asked items from L14, L47, L48 and L49. Items missed here should appear again in L51 and R07.*

*Lesson 51's warm-up re-asked items from L48, L49 and L50. Module 19 is complete; items missed here should appear again in L52 and R07.*

*Lesson 52's warm-up re-asked items from L13, L20, L49, L50 and L51. Module 20's lesson is complete; Review R07 covers M17–M20 and re-asks anything missed here.*

*Review R07 (Internals, Performance, Debugging) re-asked the Lesson 45–52 retrieval items plus eight spiral items from L02–L44; items missed in R07 should be re-asked in L53–L55 and L63.*

*Lesson 53's warm-up re-asked items from L33, L34, L44, L47, L50 and L52. Module 21's lesson is complete; items missed here should appear again in L54 and R08.*

*Lesson 54's warm-up re-asked items from L02, L33, L35, L47, L50 and L53. Items missed here should appear again in L55 and R08.*

*Lesson 55's warm-up re-asked items from L02, L33, L34, L35 and L54. Module 22 is complete; items missed here should appear again in L56 and R08.*

*Lesson 56's warm-up re-asked items from L33, L34, L35, L53, L54 and L55. Items missed here should appear again in L57 and R08.*

*Lesson 57's warm-up re-asked items from L33, L34, L55 and L56. Module 23 is complete; items missed here should appear again in L58 and R08.*

*Lesson 58's warm-up re-asked items from L19, L28, L31, L42, L55 and L57. Items missed here should appear again in L59 and R08.*

*Lesson 59's warm-up re-asked items from L27, L40, L41, L42 and L58. Items missed here should appear again in L60 and R08.*

*Lesson 60's warm-up re-asked items from L20, L21, L36/L38, L44, L58 and L59. Items missed here should appear again in L61 and R08.*

*Lesson 61's warm-up re-asked items from L33, L34, L35, L55 and L60. Items missed here should appear again in R08 and L62.*

*Review R08 (Real-world Engineering) re-asked the Lesson 53–61 retrieval items plus eight spiral items from L02–L52; items missed in R08 should be re-asked in L62–L64.*

*Lesson 62's warm-up re-asked items from L03, L12, L19, L20, L23 and L26. Items missed here should appear again in L63 and L64.*
*Lesson 63's warm-up re-asked items from L46, L51, L52, L45, L48 and R08. Items missed here should appear again in L64 and P1.*
*Lesson 64's warm-up re-asked items from L33, L55, L56, L57 and L61. Items missed here should appear again in P1 and P2.*
*Capstone P1 has no warm-up; its retrieval rows above are for P2 and P6.*
*Capstone P2 has no warm-up; its retrieval rows above are for P3 and P6.*
*Capstone P3 has no warm-up; its retrieval rows above are for P4 and P6.*
*Capstone P4 has no warm-up; its retrieval rows above are for P5 and P6.*
*Capstone P5 has no warm-up; its retrieval rows above are for P6.*
*Capstone P6 has no warm-up and is the last item; its retrieval rows above have no later target, so use them for your own review.*
{% endraw %}
