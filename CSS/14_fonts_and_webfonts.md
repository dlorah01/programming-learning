---
layout: default
title: "Lesson 14 — Fonts, Web Fonts, Variable Fonts"
---
# Lesson 14 — Fonts, Web Fonts, Variable Fonts

> Module 5 — Typography · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Review R02 — Values and Box Model](R02_review_values_boxmodel.md) · Next: Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow *(say `next`)*

**Prerequisites:** [Lesson 02](02_cascade_and_inheritance.md) (inheritance, form controls ignore the body font), [Lesson 04](04_value_processing.md) (computed values, `em`), [Lesson 08](08_units.md) (`rem`, zoom vs default font size), [Lesson 13](13_overflow_replaced_containing_blocks.md) (reserving space before content arrives, which is the same idea as `width`/`height` on images). This lesson starts Module 5; Lesson 15 (line layout) and Lesson 16 (responsive typography) build on it.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L02)* `body { font-family: Inter }`: does an `<input>` pick it up? Why or why not, and what is the one-line fix?
2. *(L04)* `.a { font-size: 1.25em }` inside a parent whose computed `font-size` is 20px. What does a *child* of `.a` inherit: `1.25em` or a length? And what is `padding: 1em` on `.a` itself?
3. *(L08)* A user raises the browser's default font size from 16px to 24px. Which of `px`, `rem`, `2vw` follow? And browser zoom to 200%?
4. *(L13)* Why do you put `width` and `height` attributes on an `<img>` even when CSS resizes it?
5. *(L12)* Why is there a gap under an inline `<img>`, and what does the line box have to do with *fonts*?
6. *(R02)* `font-size: 4vw` alone: name two things that go wrong.

(Answers: 1. No. The UA stylesheet sets font properties on form controls, which beats inheritance. `input, button, select, textarea { font: inherit }` · 2. A **length** (computed value is inherited, `25px`); `padding: 1em` is relative to the element's own computed font-size, `25px` · 3. Only `rem` follows the default-size change; under zoom `px` and `rem` grow while `2vw` doesn't (zoom shrinks the CSS viewport) · 4. They give an aspect-ratio hint so the browser reserves the space before the image loads (no layout shift) · 5. The image sits on the baseline and the line box reserves descender space from the *font's* metrics (the strut); fix with `display: block`/`vertical-align` · 6. Ignores zoom and the user's font setting; too small on phones and too large on wide screens.)

---

## 1. Learning objectives

After this lesson you can:

1. Explain how the browser turns a `font-family` list plus `font-weight`/`font-style`/`font-stretch` into the **font face used for each character**, including per-character fallback.
2. Write robust **font stacks** with generic families, and know which generic keywords are broadly supported (`system-ui`) and which are not (`ui-*`).
3. Use the `font` shorthand and the longhands correctly, and say exactly what the shorthand **resets**.
4. Declare **`@font-face`** rules: `src` (with `url()`, `format()`, `local()`), `font-family` as a *name*, weight/style/stretch **ranges**, `unicode-range`, `font-display`, `size-adjust`.
5. Describe the **font loading timeline** (block, swap, failure periods) and choose among `auto | block | swap | fallback | optional` with reasons.
6. Reduce font-loading **layout shift** with metric-matched fallbacks (`size-adjust`, metric overrides, `font-size-adjust`), preload, subsetting and self-hosting.
7. Use **variable fonts**: axes, the five registered axes and their CSS properties, `font-variation-settings` and its pitfalls, optical sizing, and the file-size trade-off.
8. Turn on **OpenType features** with `font-variant-*` (and `font-feature-settings` as the low-level tool).
9. Apply this in **Next.js** (`next/font`), **Angular** (assets, font inlining), **Tailwind** and plain React.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Family matching, weight/style/stretch matching, `@font-face` descriptors, `font-display`, variable-font properties | **Standard** (CSS Fonts Level 4; see References) |
| Exact block/swap **durations**, when downloads start, `local()` name matching, faux-bold look | **Implementation details** (user-agent defined) |
| `font-display: swap` as the "default" in tutorials, self-hosting over CDNs, WOFF2 only | **Convention** |
| `next/font`, Angular font inlining, Tailwind font tokens | **Framework-specific** |
| `ascent-override`/`descent-override`/`line-gap-override`, `ui-sans-serif` & friends | Metric overrides: Baseline newly available since 2026-12-14. `ui-*`: **limited availability**, Safari only (see 4.12) |
| Numbers marked *(measured)* | Measured in headless Chrome 153 with local variable fonts while writing this lesson; re-check in your browsers |

---

## 2. Context and motivation

Text is most of the web, and **a font is a download that arrives after your layout has been decided**. That one fact explains most typography bugs you will meet: the flash of invisible text, the flash of the wrong font, content that jumps when the real font arrives (a layout-shift cost), a "bold" that looks smeared, a variable font that ignores your weight, or an icon that renders as a box.

For a senior engineer the stakes are:

- **Performance:** fonts are on the critical path of the first paint of text and often of the Largest Contentful Paint.
- **Stability:** a font swap changes text metrics; every paragraph can reflow.
- **Accessibility and i18n:** users change font sizes, override fonts, and read scripts your Latin font does not cover.
- **Design systems:** the typeface is a brand decision; the loading strategy is an engineering decision. Both live in CSS.

React, Next.js and Angular all emit the same CSS in the end, but their tooling differs: `next/font` self-hosts and generates a fallback face for you; in Angular you place files in assets and write `@font-face` yourself. Knowing the CSS underneath lets you evaluate both.

---

## 3. Conceptual explanation (mental model)

### Family = request, face = file, glyph = result

- A **font family** in CSS is a *request by name* (`font-family: Inter, system-ui, sans-serif`), not a file.
- A **font face** is one concrete font resource (a file or an installed font) with a weight, style and width. A *family* is a set of faces that share a name.
- A **glyph** is the outline drawn for a character. The browser picks a face **per character**, then shapes (kerning, ligatures), then lays out the line.

### The pipeline in five questions

```
computed style: font-family list, weight, style, stretch, size, features
        │
        ▼
1. Which faces exist for each family name?   (@font-face rules + installed fonts)
2. Which face of that family fits weight/style/stretch best?
3. For this character, does that face have a glyph?   (cmap + unicode-range)
        │  no → try the next family in the list
        ▼
4. Is the face loaded?  (not yet → start download, run the font-display timeline)
5. Shape + measure glyphs → text width/line height → layout
```

Two consequences you should internalize:

- **Fallback is per character, not per element.** Latin text can come from your web font while a Chinese character comes from a system font in the same line.
- **Downloads are lazy and use-driven.** The browser fetches a web font only when some text that is actually rendered needs it (and, with `unicode-range`, only the faces whose ranges cover the characters in use). We confirm this in 4.6.

### Variable fonts = a continuous face

A static font is a single design point (say "Regular 400"). A **variable font** is a design *space* along one or more **axes** (weight, width, slant, optical size…). One file can serve every weight between 300 and 800; CSS picks a point in the space with ordinary properties (`font-weight: 375`).

### Layout shift = "the metrics of what you showed" ≠ "the metrics of what arrived"

When the web font replaces the fallback, advance widths and vertical metrics change. If they differ, lines wrap differently and everything below moves. All the mitigation techniques in 4.8 try to make those two sets of metrics **match**.

---

## 4. Technical explanation

### 4.1 `font-family`: the list, the quoting rules and per-character fallback

```css
font-family: "Inter", "Segoe UI", Roboto, system-ui, sans-serif;
```

- The value is a **prioritized list**. The browser walks it **for each character** and uses the first family that (a) exists and (b) has a glyph for that character. Always end with a **generic family** so something acceptable is guaranteed.
- **Generic keywords are not quoted.** `sans-serif` is the generic family; `"sans-serif"` (quoted) is a *family named* "sans-serif" which almost certainly doesn't exist.
- **Quoting of names:** a family name may be written unquoted only if it is a sequence of valid identifiers. Checked in Chrome 153 with `CSS.supports`:

| Value | Valid? |
|---|---|
| `Open Sans, sans-serif` | yes (identifiers) |
| `"Open Sans", sans-serif` | yes |
| `Helvetica Neue, sans-serif` | yes |
| `2Fast, sans-serif` | **no** (starts with a digit) |
| `"2Fast", sans-serif` | yes |
| `Red/Black, sans-serif`, `Hawaii 5-0, sans-serif` | **no** (invalid unquoted) |

  Convention: **quote any name with spaces or non-letters**; the cost is zero and it avoids the invalid cases above. An invalid `font-family` declaration is dropped (Lesson 01), which silently falls back to the inherited family.
- `font-family` is **inherited**, which is why form controls need `font: inherit` (Lesson 02).
- **Names are matched case-insensitively** and compared against `@font-face` family names first, then installed fonts. An `@font-face` with the same name as an installed font **shadows** it.

### 4.2 Generic families and system fonts

| Keyword | Meaning | Support note |
|---|---|---|
| `serif`, `sans-serif`, `monospace`, `cursive`, `fantasy` | the classic five | universal; what you get **depends on OS and user settings** |
| `system-ui` | the platform's UI font | broadly supported (Firefox added it in version 92); intended for UI chrome, not long reading text, and some OSes don't let users customize it |
| `math`, `emoji` | specialized generics | newer; verify before relying on them |
| `ui-serif`, `ui-sans-serif`, `ui-monospace`, `ui-rounded` | variants of the system UI fonts | **limited availability**: Safari 13.1 only, no Chrome or Firefox. Always put them *before* a supported fallback |

A common **convention** for UI text with no download:

```css
font-family: system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
font-family: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;  /* code */
```

Trade-off: zero network cost and native feel, but **the layout differs per OS** because each font has different metrics. That is acceptable for apps, less so for brand-heavy pages.

### 4.3 Matching weight, style and stretch

For each family the browser has a set of faces. For a request of `font-weight: W; font-style: S; font-stretch: T` it narrows the set in this order: **stretch, then style, then weight**. Within weight the rules are directional (standard):

- Request between 400 and 500: try the requested weight, then going up to 500, then down below the request, then up beyond 500.
- Request below 400: go down first, then up.
- Request above 500: go up first, then down.

If the best face is not exactly what was requested, the UA may **synthesize**: faux bold (thicken the outlines) and faux italic (slant the outlines). Synthesis is controlled by `font-synthesis` (check current status on MDN/Baseline before relying on its sub-values) and **looks worse than a real face**; it also changes advance widths. This is the usual reason for a "smeared bold": you asked for 700 but only loaded the 400 file.

**`font-weight` values.** Numbers 1–1000 (CSS Fonts 4), or keywords: `normal` = 400, `bold` = 700, and the **relative keywords** `bolder`/`lighter`, which depend on the **parent's** weight. Measured in Chrome 153 (parent → result):

| Parent weight | `bolder` | `lighter` |
|---|---|---|
| 100 | 400 | 100 |
| 300 | 400 | 100 |
| 400 | 700 | 100 |
| 600 | 900 | 400 |
| 700 | 900 | 400 |
| 900 | 900 | 700 |

(The pattern from the spec: parents 100–349 → `bolder` 400; 350–549 → 700; 550+ → 900. `lighter`: below 550 → 100; 550–749 → 400; 750+ → 700.)

### 4.4 The `font` shorthand and what it resets

```
font: [ <font-style> || <font-variant-css2> || <font-weight> || <font-stretch-css3> ]?
      <font-size> [ / <line-height> ]? <font-family>#
```

- **`<font-size>` and `<font-family>` are mandatory.** Verified with `CSS.supports('font', …)` in Chrome 153: `bold` → **false**; `16px serif` → true; `16px/1.5` → **false** (no family); `bold 16px/1.5 serif` → true. An invalid `font` shorthand is dropped entirely.
- The shorthand **resets everything it covers to initial** even though you didn't write it. We set `font-variant: small-caps`, `font-stretch: 150%`, `font-kerning: none`, `font-size-adjust: .5`, `font-variant-numeric: tabular-nums`, `font-feature-settings: "liga" 0`, `font-variation-settings: "wght" 700` and `font-optical-sizing: none`, then wrote `font: 16px serif`. *(Measured)* all of them were back to their initial values (`normal`/`100%`/`auto`/`none`). One that **stayed** was `font-synthesis` (we had set `none`), so don't assume the shorthand touches every font property.
- Therefore: **a late `font:` declaration silently wipes earlier `font-variation-settings` and `font-feature-settings`** (cascade order!). Prefer longhands in component CSS; use `font: inherit` only for resets.

### 4.5 `font-size`: keywords, `larger`/`smaller`, and `font-size-adjust`

- Absolute-size keywords are tied to the **user's default size** (`medium` = the user's default, usually 16px). *(Measured at a 16px default)*: `xx-small` 9px, `x-small` 10px, `small` 13px, `medium` 16px, `large` 18px, `x-large` 24px, `xx-large` 32px, `xxx-large` 48px. They keep respecting a changed browser setting; the exact table is UA-defined.
- `larger`/`smaller` scale the **parent's** size (measured: 16px → 19.2px and 13.33px, a 1.2 ratio; the ratio itself is UA-defined).
- **`font-size-adjust`** fixes the fact that two fonts at the same `font-size` look different in size because their **x-heights** differ. `font-size-adjust: 0.5` (a number) means "scale the used font so its x-height is 0.5 × `font-size`"; `from-font` reads the ratio from the first available font; a metric keyword (`ex-height`, `cap-height`, `ch-width`, `ic-width`, `ic-height`) chooses what is normalized. Status: **Baseline Newly available since July 2024**. The key use is making a **fallback** font look the same size as your web font.

### 4.6 `@font-face`: declaring a face

```css
@font-face {
  font-family: "Brand";                               /* a NAME you choose, not the file name */
  src: url("/fonts/brand-var.woff2") format("woff2"); /* comma-separated fallback list */
  font-weight: 300 800;                               /* a RANGE for a variable font */
  font-style: normal;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+2000-206F;    /* optional: Latin subset */
}
```

- **`font-family` is a name.** All `@font-face` rules with the same name form **one family**; the weight/style/stretch descriptors tell the matcher which face is which. If you forget `font-weight` for a bold file, the browser thinks it is weight 400 and you get the mismatch described in 4.3.
- **`src`** is a list tried in order: `url(...)` (optionally followed by `format()` and `tech()` hints so a browser can skip formats it can't use) and `local("Font Name")` (an *installed* font, matched by name). **WOFF2** is the format to ship: it is compressed and supported by current evergreen browsers (confirm on caniuse for your matrix). `local()` is a double-edged tool: it can skip a download, but the installed font may be a different version, and matching by name is inconsistent; it's also used for **metric-matched fallback faces** (4.8). `tech()` is supported from Chrome 108, Firefox 107 and Safari 17.
- **Lazy loading.** A declared face is **not downloaded until text using it is rendered** (and, if `unicode-range` is present, until a character in that range is used). *(Measured)* with two faces under the same family name, one with `U+0000-00FF` (a Latin file) and one with `U+0400-04FF` (a Cyrillic file):

```
before any text:               U+0-FF: unloaded ; U+400-4FF: unloaded
after rendering "Latin only":   U+0-FF: loaded   ; U+400-4FF: unloaded
after rendering "Привет":       U+0-FF: loaded   ; U+400-4FF: loaded
```

  This is how Google Fonts serves one family as several subset files.
- **Cross-origin fonts require CORS.** Font fetches are made in CORS mode, so a font on another origin needs `Access-Control-Allow-Origin`; same-origin fonts are fine. This is also why `<link rel="preload" as="font">` needs the `crossorigin` attribute **even for same-origin fonts** (the preload must use the same request mode as the eventual fetch, or the browser downloads twice).
- **Discovery is late.** The browser learns about a font only after it has parsed the CSS that contains the `@font-face`, matched it to rendered text, and started layout. The request therefore starts later than the CSS, and later than images found by the HTML parser. That is the reason for `preload` (4.8).
- **Scope:** `@font-face` is global to the document (and not affected by selectors or layers' specificity), but a rule can sit inside `@layer`; the family name then lives in a flat namespace, so name collisions are possible.

### 4.7 The loading timeline and `font-display`

For a face that is needed but not yet available, the browser runs a timeline with three periods (CSS Fonts):

1. **Block period:** text that needs the font is rendered with an **invisible** fallback (space is reserved, nothing is painted). If the font arrives now, it's used normally.
2. **Swap period:** a **visible** fallback is shown; if the font arrives now, the text is **swapped** to it.
3. **Failure period:** after the swap period the load is treated as failed; the fallback stays and no swap occurs.

`font-display` picks the lengths:

| Value | Block period | Swap period | Behavior (what you see) | Typical use |
|---|---|---|---|---|
| `auto` | UA-defined | UA-defined | usually like `block` | leave to browser (rarely what you want) |
| `block` | short | infinite | brief invisible text, then fallback, swap whenever it arrives | icon-like or brand display text where a wrong font is worse than a short blank |
| `swap` | extremely small | infinite | fallback immediately, swap whenever the font arrives | body text where content must be readable at once; risk: late swap = layout shift |
| `fallback` | extremely small | short | fallback immediately; swap only if the font arrives soon, otherwise keep the fallback | compromise for body text |
| `optional` | extremely small | none | fallback immediately; the font is used **only if already available** (cached) at layout time; the UA may even skip or deprioritize the download | when stability matters more than the brand font on the first visit |

- The **exact durations are UA-defined** (Firefox exposes them in `about:config` preferences such as `gfx.downloadable_fonts.fallback_delay`); don't hardcode numbers like "3 seconds" from old articles.
- `font-display` is **Baseline widely available** (all browsers since January 2020).
- The two failure modes have names: **FOIT** (flash of invisible text = a long block period) and **FOUT** (flash of unstyled text = fallback shown, then swapped). Neither is free: FOIT hurts perceived speed and can hide content; FOUT shifts layout unless metrics match (4.8).
- Choosing is a trade, not a rule: `swap` + a **metric-matched fallback** gives readable text with little shift; `optional` + **preload** gives zero shift but the first visit may keep the fallback.

### 4.8 Preventing layout shift when the font swaps

The shift is the difference between fallback and web-font metrics. Tools, from cheapest to most effective:

1. **Make the fallback metrically close.** Declare a local fallback face and scale it:

```css
@font-face {
  font-family: "Brand Fallback";
  src: local("Arial");
  size-adjust: 107.4%;           /* scales glyph advances AND the metrics of this face */
  ascent-override: 90.2%;        /* vertical metrics: newly available, see below */
  descent-override: 22.48%;
  line-gap-override: 0%;
}
body { font-family: "Brand", "Brand Fallback", sans-serif; }
```

   - **`size-adjust`** multiplies **all** metrics of that face (advances, baseline tables, and the overrides). It is **Baseline widely available** (all browsers since September 2023). *(Measured)* a face declared with `size-adjust: 50%` rendered the same text at **0.500 ×** the width of the unadjusted face.
   - **`ascent-override`, `descent-override`, `line-gap-override`** control the vertical metrics that decide line-box height. **Baseline newly available since 2026-12-14**, when Safari 27.3 added them (Chrome 87, Firefox 89). Older Safari ignores them, so treat them as an enhancement: the result is still correct, with a little more shift.
   - Frameworks generate these numbers for you (4.13). The example values above are the ones a Chrome team article shows for an Inter-vs-Arial fallback; **compute your own** from your font files (measure average advance widths and read the metrics tables with a font tool).
2. **`font-size-adjust`** (4.5) on the element so a *fallback* font is scaled to the web font's x-height. It adjusts the visual size; it is not a full metric match like `size-adjust` + overrides.
3. **Preload the critical font** so the swap happens earlier (or never, with `optional`):

```html
<link rel="preload" href="/fonts/brand-var.woff2" as="font" type="font/woff2" crossorigin>
```

   Preload only the one or two files used above the fold; each preload competes with other critical resources.
4. **Subset and compress:** ship only the scripts you use (Latin, Cyrillic as separate `unicode-range` files), WOFF2, and prefer **one variable file** over many statics *when* its size is lower than the statics you would load (a variable font with many axes can be larger than one static weight).
5. **Self-host** (same origin, long cache headers, fewer connections). Modern browsers also partition HTTP caches by site, so the old argument "the shared CDN already has it cached" is largely gone (implementation behavior; verify for your targets).
6. **Avoid late discovery:** don't put `@font-face` behind JavaScript or `@import` chains (Lesson 01).

### 4.9 Variable fonts

A variable font stores a design space with **axes**. Five are **registered** (they have standard tags and CSS mappings):

| Axis tag | Meaning | High-level CSS |
|---|---|---|
| `wght` | weight | `font-weight` |
| `wdth` | width | `font-stretch` (percentage) |
| `slnt` | slant | `font-style: oblique <angle>` |
| `ital` | italic | `font-style: italic` |
| `opsz` | optical size | `font-optical-sizing: auto \| none` |

Any other axis is **custom** (tags are written in **uppercase**, e.g. `GRAD`) and can only be set with the low-level property:

```css
font-variation-settings: "wght" 375, "GRAD" 88;
```

Rules and pitfalls:

- **Prefer the high-level properties** (`font-weight`, `font-stretch`, `font-style`, `font-optical-sizing`). They participate in normal font matching, inherit as independent properties, and are what `@font-face` ranges describe.
- **`font-variation-settings` is all-or-nothing:** it is one property holding a list. To change one axis you must **re-declare the whole list** (same as `font-feature-settings`). The standard workaround is custom properties per axis:

```css
.t { --w: 375; --g: 88; font-variation-settings: "wght" var(--w), "GRAD" var(--g); }
.t:hover { --w: 650; }          /* only one variable changes */
```
- **Axis tags are case-sensitive.** Registered tags are lowercase, custom tags uppercase.
- **Precedence:** *(measured)* `font-weight: 300; font-variation-settings: "wght" 800` rendered at the **800** width, i.e. the low-level property wins for that axis; and `font-stretch: 75%` produced exactly the same width as `font-variation-settings: "wdth" 75`.
- **Fractional values work**: *(measured)* with a face whose range is `300 800`, widths of the same line were: 300 → 472.13px, 375 → 488.16, 400 → 493.39, 600 → 512.30, 800 → 549.53 (monotonic, 375 between 300 and 400). Weight is a continuous number, not 9 steps.
- **Declare ranges in `@font-face`:** `font-weight: 300 800; font-stretch: 75% 100%;`. The range tells the matcher the face covers those values so it does not synthesize. *(Measured)* Chrome 153 applied the weight and width axes **even when the descriptors were omitted**, but MDN notes that some browsers only apply axes when the `@font-face` declares the range. Always declare the range; don't rely on the lenient behavior.
- **Optical sizing (`opsz`):** with `font-optical-sizing: auto` (the default) the browser sets the `opsz` axis from the font size, so small text gets sturdier, wider-spaced shapes and large text gets finer ones. *(Measured)* with a DM Sans italic variable font (`opsz` 9–40): width per 1em of the same string was **16.264 (auto) vs 16.370 (none) at 12px**, and **14.692 (auto) vs 16.369 (none) at 40px**. With `none` the per-em width stays constant; with `auto` it changes with size. This is a *layout-affecting* property: toggling it can change line wraps.
- **Trade-offs:** one request for all weights, smooth transitions and design-system flexibility, versus a larger single file than one static weight (*measured on disk, uncompressed TTF:* Open Sans variable with weight and width axes ≈ 520 KB; WOFF2 compression is much smaller, but measure your own). If you use only two weights, two static WOFF2 files can be cheaper.
- **Animating** axes (`transition: font-weight .2s`) works because the values interpolate numerically, but each frame **re-lays-out the text** (advance widths change). Don't animate weight on a hover in a navigation bar without reserving space (section 10, mistake 9).

### 4.10 OpenType features

Fonts carry optional glyph behaviors: ligatures, kerning, small caps, **tabular vs proportional figures**, fractions, stylistic sets. CSS exposes them in two layers:

- **High-level, preferred:** `font-kerning`, `font-variant-ligatures`, `font-variant-numeric` (`tabular-nums`, `proportional-nums`, `lining-nums`, `slashed-zero`, `ordinal`…), `font-variant-caps` (`small-caps`, `all-small-caps`), `font-variant-east-asian`, `font-variant-position`.
- **Low-level:** `font-feature-settings: "tnum" 1, "ss01" 1;` takes raw four-letter feature tags. Like `font-variation-settings` it is all-or-nothing and **overrides** the high-level properties when they conflict.

*(Measured)* in Open Sans (a font with a `tnum` feature), digits `1111` and `0000` had equal widths (68.63px each) by default and with `tabular-nums`, but with `proportional-nums` they became **51.92px vs 69.97px**. The lesson: **check which numeral style your font defaults to**; tables need `font-variant-numeric: tabular-nums` so columns of numbers align. A feature only does something if the font **contains** it; a missing feature is silently ignored.

### 4.11 The Font Loading API (use sparingly)

`document.fonts` (a `FontFaceSet`), `document.fonts.load("1em Brand")`, `document.fonts.ready`, `new FontFace(...)` and the `loadingdone` event let JavaScript trigger and observe loads (we used `document.fonts.load()` and `.status` to take the measurements above). Typical legitimate uses: measure text in a canvas after a font is ready, or add a CSS class once critical fonts are loaded. Everything it can do for rendering, `font-display` and preload usually do better; don't gate your first render on it.

### 4.12 Internationalization and accessibility

- **`lang` matters.** The `lang` attribute influences which fallback font is chosen for characters shared by several scripts (for example Han characters used in Chinese, Japanese and Korean). Set `lang` on `<html>` and on foreign-language passages.
- **Per-script faces:** use `unicode-range` splits or separate families for scripts with huge fonts (CJK fonts are many megabytes); lean on system fallbacks where the design allows it.
- **User settings:** people change the default font size, enforce minimum font sizes, and override fonts (dyslexia-friendly fonts, high-contrast OS themes). Size text in `rem`/`em`, don't rely on a web font to carry meaning, and never encode **content** in an icon font without an accessible alternative (an icon font that fails to load becomes a box or a letter).
- **Support status table (checked while writing; re-check before shipping):**

| Feature | Status |
|---|---|
| `font-display` | Baseline widely available (since Jan 2020) |
| `size-adjust` (descriptor) | Baseline widely available (since Sept 2023) |
| `font-size-adjust` | Baseline newly available (since July 2024) |
| `ascent-override`, `descent-override`, `line-gap-override` | Baseline newly available since 2026-12-14 (Safari 27.3 was the last) |
| `font-variation-settings` and variable fonts | Baseline widely available |
| `system-ui` | broadly supported |
| `ui-serif`, `ui-sans-serif`, `ui-monospace`, `ui-rounded` | limited (caniuse: unsupported in Chrome ≤ 154) |
| `font-synthesis`, `tech()` in `src`, `math`/`emoji` generics | `font-synthesis`: Baseline widely available since 2024-07-06. `tech()`: Chrome 108, Firefox 107, Safari 17. `math`: newly available since 2026-03-24. `emoji`: not checked |

### 4.13 Framework layers

- **Next.js `next/font`:** fonts are downloaded **at build time** and self-hosted with your static assets; the browser sends **no requests to Google**. Google fonts are subset automatically, the `variable` option exposes a CSS custom property, and for Google fonts an automatic **fallback font adjustment** (using `size-adjust` under the hood) is on by default; `next/font/local` supports your own files and an `adjustFontFallback` option. Next recommends variable fonts for performance and flexibility. (Verify option names and defaults in the docs of your Next version; `display` accepts the same values as `font-display`.)
- **Angular:** the CLI copies fonts you reference from assets/styles into the build output. For **Google Fonts stylesheets** the build can **inline** the font CSS (the `optimization.fonts.inline` setting, on by default in recent versions per the Angular/Aurora write-ups) so the browser skips one round trip. For self-hosted files you write the `@font-face` (and a preload `<link>` in `index.html`) yourself. Check your CLI version's docs for current option names.
- **Tailwind:** families are theme tokens (`font-sans`, `font-serif`, `font-mono`), configured in `tailwind.config` (v3) or as `--font-*` theme variables in CSS (v4); wire the Next.js CSS variable into the token (`--font-sans: var(--font-inter), ...`). Tailwind does not load fonts; it only references family names.
- **React (any bundler):** import the CSS that holds `@font-face`; Vite/webpack fingerprint the font URLs, so make sure your preload `href` uses the built URL, not the source path.

---

## 5. Syntax and examples

### Example A: A production-style variable font setup (identical in React, Next.js and Angular)

```css
/* fonts.css */
@font-face {
  font-family: "Brand";
  src: url("/fonts/brand-latin-var.woff2") format("woff2");
  font-weight: 300 800;
  font-stretch: 75% 100%;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC;
}

@font-face {                         /* metric-matched fallback so the swap barely moves */
  font-family: "Brand Fallback";
  src: local("Arial");
  size-adjust: 104%;                 /* EXAMPLE: compute from your fonts */
  ascent-override: 92%;
  descent-override: 24%;
  line-gap-override: 0%;
}

:root { --font-sans: "Brand", "Brand Fallback", system-ui, sans-serif; }
body  { font-family: var(--font-sans); font-weight: 400; }
h1    { font-weight: 750; font-stretch: 90%; }
input, button, select, textarea { font: inherit; }
```
```html
<link rel="preload" href="/fonts/brand-latin-var.woff2" as="font" type="font/woff2" crossorigin>
```
Notes: the numbers in the fallback face are illustrative. `font-weight: 750` is valid because the declared range is `300 800`.

### Example B: A system font stack (no downloads)

```css
:root {
  --font-ui:   system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-code: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
}
body { font-family: var(--font-ui); }
code, pre { font-family: var(--font-code); font-size: .95em; }
```
Why `.95em`: monospace fallbacks often look larger than the surrounding text; `font-size-adjust` is the principled fix when you control the primary font's ratio (4.5).

### Example C: Static faces for one family (the matcher in action)

```css
@font-face { font-family: "Serif Text"; src: url(st-400.woff2) format("woff2"); font-weight: 400; font-style: normal; }
@font-face { font-family: "Serif Text"; src: url(st-400i.woff2) format("woff2"); font-weight: 400; font-style: italic; }
@font-face { font-family: "Serif Text"; src: url(st-700.woff2) format("woff2"); font-weight: 700; font-style: normal; }
/* No 700 italic declared → <strong><em> will synthesize a faux bold italic from a real face */
```
Request `font-weight: 600` → below 700 and above 500: the matcher goes **up** first and uses the 700 face. Request `font-weight: 500` → 400 (the 400–500 rule). Request `italic` + `700` → the italic 400 face with synthesized bold, unless you add a real 700 italic face.

### Example D: Per-script files with `unicode-range`

```css
@font-face { font-family: "Text"; src: url(text-latin.woff2) format("woff2");
             unicode-range: U+0000-00FF, U+0131, U+2000-206F; font-display: swap; }
@font-face { font-family: "Text"; src: url(text-cyrillic.woff2) format("woff2");
             unicode-range: U+0400-04FF; font-display: swap; }
```
A page with only Latin text downloads **only** the Latin file (measured behavior in 4.6). A comment containing "Привет" loaded later triggers the Cyrillic file at that moment: that late swap is a layout shift, so preload or `font-display` choices matter for such content.

### Example E: Numeric tables and optical size

```css
.table td.num { font-variant-numeric: tabular-nums; text-align: right; }
.caption      { font-optical-sizing: auto; }          /* default; shown for clarity */
.fixed-width-ui { font-optical-sizing: none; }        /* keep advance widths constant across sizes */
```

### Example F: Weight changes without layout jumps

```css
.nav a { font-weight: 500; }
.nav a:hover { font-weight: 700; }      /* ✘ every hover re-measures the text and can reflow the row */

/* ✔ reserve the wider width up front */
.nav a { display: inline-block; font-weight: 500; }
.nav a::after { content: attr(data-label); font-weight: 700; display: block; height: 0; visibility: hidden; overflow: hidden; }
.nav a:hover { font-weight: 700; }
/* With a variable font you may instead change a property that doesn't move text (colour, underline) */
/* Measured in Chrome 153 (20px sans-serif): the reserved link is 55.58px wide at weight 500 and 700; an unreserved 500 link is 53.36px, so toggling to 700 would grow it by 2.22px. */
```

### Example G: Frameworks

**Next.js (App Router)**
```tsx
// app/layout.tsx
import { Inter } from 'next/font/google'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  )
}
```
```css
body { font-family: var(--font-inter), system-ui, sans-serif; }
```
```ts
// local files
import localFont from 'next/font/local'
export const brand = localFont({
  src: './fonts/brand-var.woff2',
  variable: '--font-brand',
  display: 'swap',
  adjustFontFallback: 'Arial',          // check the option's allowed values for your Next version
})
```

**Angular** (`angular.json` styles + `src/styles.css`; preload in `src/index.html`)
```css
/* src/styles.css */
@font-face { font-family: "Brand"; src: url("/assets/fonts/brand-var.woff2") format("woff2");
             font-weight: 300 800; font-display: swap; }
html { font-family: "Brand", system-ui, sans-serif; }
```
```html
<!-- src/index.html -->
<link rel="preload" href="assets/fonts/brand-var.woff2" as="font" type="font/woff2" crossorigin>
```
With the **emulated view encapsulation** (Lesson 05, Example E) component styles are scoped, but `@font-face` is global: put it in global styles, not in a component's `styles`.

**Tailwind (v4-style theme variable; check your version)**
```css
@theme { --font-sans: var(--font-inter), system-ui, sans-serif; }
```
```html
<h1 class="font-sans font-semibold tracking-tight">…</h1>
```

---

## 6. Step-by-step behavior

### 6.1 From `font-family: Brand, "Brand Fallback", sans-serif` to glyphs, for the text "Héllo 漢"

1. Style calculation yields the computed font properties: the family list, weight 400, style normal, stretch 100%, size 16px.
2. For the first family `Brand`, collect its `@font-face` faces; match 400/normal/100% (here the single variable face with range 300–800 matches; the instance is wght=400).
3. Character by character: `H`, `é`, `l`, `l`, `o` and the space are within the face's `unicode-range` → use `Brand`. `漢` is outside it → the browser tries `Brand Fallback` (a scaled `local("Arial")`; Arial has no Han glyph) → then `sans-serif` (the OS's generic). If the generic has no Han glyph the UA looks for **any** installed font that does (system fallback), guided by `lang`.
4. If `Brand`'s file is not loaded, the browser starts the download now (this is the moment of discovery), and runs the `font-display` timeline for text that needs `Brand`.
5. Glyph advances (from whichever face supplied each character) determine the line's width and the wrap points; the line box height uses the vertical metrics of the fonts involved plus `line-height` (Lesson 15).

### 6.2 `swap` vs `optional`, side by side (times are illustrative; UA durations differ)

```
t=0     HTML+CSS parsed, text needs "Brand", download starts
swap:     paint fallback now ─────────────┐ font arrives → text swaps → reflow if metrics differ
optional: paint fallback now (block ≈ 0) │ font arrives late → NOT used this visit (cached for the next)
                                          └ next visit: font is in cache at layout time → used at first paint
```

### 6.3 A weight of 375 on a face with range `300 800`

The matcher finds a face whose weight range contains 375 → uses it, sets axis `wght = 375` (clamped to the face's range), no synthesis. If the request were 900 and the range ended at 800, the axis value would clamp to 800 and, depending on the UA, a faux bold could also be applied on top: another reason to declare accurate ranges.

---

## 7. Visual demonstration

### Block and swap periods (not to scale)

```
font-display: block      |#### invisible ####|--------- fallback visible, swap on arrival ------→
font-display: swap       |#|----------------- fallback visible, swap on arrival ---------------→
font-display: fallback   |#|----- fallback, swap only if early -----|=== fallback stays ===→
font-display: optional   |#|============== fallback only (font used next time) ===============→
                          # block period (invisible text)  - swap period  = failure period
```

### Weight matching for request 600 with faces {400, 700}

```
request 600  ──►  600 > 500 → look UP first → 700 ✔ (no synthesis)
request 500  ──►  400–500 rule: try 500, then up to 500 (none) then DOWN → 400 ✔
request 300  ──►  < 400 → look DOWN first (none) then UP → 400 ✔
request 900  ──►  > 500 → UP (none) → DOWN → 700, UA may add faux bold on top
```

### Axis space (variable font)

```
 wdth 100 │ ·········wght 300 ·········· wght 800 ·········
          │
 wdth  75 │ ·········wght 300 ·········· wght 800 ·········
          └────────────────────────────────────────────────►
   One file contains the whole rectangle; CSS picks a point:
   font-weight: 375; font-stretch: 85%;  (or "wght" 375, "wdth" 85)
```

---

## 8. Real-world applications

- **Product UI:** a system stack (no download, native feel) or one variable font for all weights.
- **Marketing sites:** a brand variable font with a preloaded Latin subset, a metric-matched fallback and `font-display: swap`/`optional`.
- **Docs and editors:** `ui-monospace` stacks for code, `tabular-nums` for tables, `font-variant-ligatures` toggles for code readability.
- **Internationalized apps:** per-script files with `unicode-range`, system fallbacks for CJK, `lang` set correctly.
- **Design systems:** font families, weights and features as tokens (`--font-sans`, `--font-weight-semibold`), and a documented loading policy.
- **Performance work:** fonts are a frequent culprit in layout-shift reports; the fix is almost always metrics + preload + subsetting, not JavaScript.

---

## 9. Alternatives and trade-offs

| Choice | Pros | Cons |
|---|---|---|
| **System font stack** | zero bytes, no FOUT, native look | layout varies per OS, little brand control |
| **Self-hosted WOFF2** | control, privacy, caching, same origin | you manage subsets, preload and updates |
| **Third-party font CDN** | easy, auto-subsetting | extra origin (connection cost), privacy considerations, and no shared-cache benefit in partitioned-cache browsers |
| **Variable font** | one file, any weight/width, smooth animation, optical sizing | can be larger than one or two statics; browser/axis nuances |
| **Static faces** | smallest per face, simple matching | many files for many weights; faux styles if one is missing |
| **`font-display: swap`** | text visible at once | late swap shifts layout unless metrics match |
| **`font-display: optional`** | no shift at all | first visit may not show the brand font |
| **`local()` sources** | skips a download | version and name-matching inconsistencies |
| **Icon font** | easy colors/sizes | accessibility issues, FOIT boxes, one file for all icons: prefer inline SVG |
| **Font Loading API** | precise control, measurement | JS dependency on the critical path |

---

## 10. Common mistakes and misconceptions

1. **Quoting generics** (`"sans-serif"`, `"monospace"`): they become family *names*; the list loses its safety net.
2. **No generic fallback** at the end of the list.
3. **Declaring only a 400 `@font-face`** and then using 700 → faux bold with different metrics. Declare every weight/style you use (or a range).
4. **Wrong family naming**: using the file name as the family, or different names per weight (`"Brand Bold"`) so the matcher can't treat them as one family.
5. **Forgetting `crossorigin` on font preloads** → a wasted preload plus a second download (console warning in Chromium).
6. **Preloading everything.** Each preload competes with critical resources; preload only above-the-fold faces.
7. **Treating `font-display: swap` as a complete fix.** Swap solves invisible text, not layout shift. Add metrics-matched fallbacks.
8. **Using `font-variation-settings` for weight** and then wondering why `font-weight` doesn't change it: the low-level property wins for that axis (measured in 4.9), and it needs the *whole* list re-declared to change one axis.
9. **Changing weight on `:hover` in a nav bar** (the row reflows). Reserve the width or change something that doesn't move text.
10. **A late `font:` shorthand** wiping earlier `font-variation-settings`/`font-feature-settings`/`font-size-adjust`.
11. **Assuming `getComputedStyle(el).fontFamily` tells you what was rendered.** It is the *requested* list; the *used* face is shown in DevTools (Computed pane → rendered fonts).
12. **Relying on `ui-*` generics** in Chrome-based browsers (not supported in the versions we checked).
13. **Ignoring `lang`**, which changes fallback choices for shared Han characters.
14. **Using `px` for body font size in CSS and breaking the user's default size** (Lesson 08): fonts and sizes interact; set sizes in `rem`.
15. **Assuming a variable font is always smaller.** Compare compressed sizes.
16. **Using `local()` as the only source** and expecting identical rendering on every machine.

---

## 11. Debugging techniques

1. **Which font was actually used?** Chrome DevTools: Elements → Computed → **Rendered Fonts** (lists family, whether *local* or *network*, and glyph counts). Firefox: the **Fonts** tab in the Inspector.
2. **Was the file requested, and when?** Network panel, filter **Font**: check the initiator, the timing relative to first paint, the status (CORS failure shows as blocked), and whether the preload was *used* (Chromium warns when a preloaded resource is unused or duplicated).
3. **Which `@font-face` matched?** DevTools Styles pane shows the `@font-face` rules; for a missing weight, compare the requested `font-weight` to the declared ranges.
4. **Check the face state in JS:** `[...document.fonts].map(f => [f.family, f.weight, f.style, f.unicodeRange, f.status])` (statuses: `unloaded`, `loading`, `loaded`, `error`).
5. **Simulate slow networks** (DevTools throttling) to see FOIT/FOUT/CLS; use **Performance → Experience → Layout shifts** to see which element shifted and when the font loaded.
6. **Variable axes:** in Chrome the Styles pane can show a **Font Editor** for variable axes; in Firefox the **Fonts** tab shows axes sliders. Toggle `font-variation-settings` off and on to see precedence.
7. **Missing glyph (tofu boxes):** check `unicode-range`, the font's coverage and `lang`.
8. **Reproduce without cache**: hard reload or disable cache; `optional` behaves differently on a warm cache.
9. **Check headers**: `Access-Control-Allow-Origin` for cross-origin fonts, `Cache-Control` long-lived for fingerprinted files, correct `Content-Type` (`font/woff2`).

---

## 12. Best practices

1. End every `font-family` list with a **generic** family; quote names with spaces/digits; never quote generics.
2. Ship **WOFF2**, **subset by script** with `unicode-range`, and **self-host** with long cache lifetimes and fingerprinted URLs.
3. Declare **every face you use** (or a **range** for variable fonts) with the right `font-weight`/`font-style`/`font-stretch`; keep one family name per family.
4. Choose `font-display` deliberately; pair `swap` or `fallback` with a **metric-matched fallback face** (`size-adjust`, overrides where supported, `font-size-adjust` where helpful).
5. **Preload** only the one or two critical faces, with `type="font/woff2"` and `crossorigin`.
6. Prefer **high-level properties** to `font-variation-settings`/`font-feature-settings`; if you use the low-level ones, drive them with custom properties.
7. Use **`tabular-nums`** wherever numbers align; check the font's default.
8. Don't animate or toggle weight in ways that reflow text; reserve space or use another visual cue.
9. Size text in **`rem`**, leave the root size alone (Lesson 08), and test with larger default font sizes and zoom.
10. **Set `lang`**; test with non-Latin text if you serve it.
11. Treat **`ui-*` generics and metric overrides as enhancements** with a safe fallback.
12. **Measure** before and after (layout-shift and LCP) instead of cargo-culting a loading recipe.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Stack surgery.** For each line say whether it is valid, and what it does if not: (a) `font-family: Inter, "sans-serif"`; (b) `font-family: 2Fast, sans-serif`; (c) `font-family: Open Sans, sans-serif`; (d) `font-family: "Segoe UI", system-ui`. Then write a UI stack and a code stack with sensible fallbacks.

**E2 — Relative weights.** Parent weights are given; write the computed `font-weight` of the child for `bolder` and for `lighter` when the parent is 300, 400, 600, 700, 900. Then what is a grandchild's weight if both child and grandchild are `bolder` and the parent is 300?

**E3 — The shorthand.** Which are valid: `font: bold`, `font: 16px serif`, `font: 16px/1.5`, `font: italic bold 16px/1.5 system-ui`? After `.a { font-variation-settings: "wght" 700; font-variant-numeric: tabular-nums; } .a { font: 16px serif }` what are those two properties computed as?

**E4 — Pick a `font-display`.** For each, pick a value and justify: (1) body text of an article site; (2) an icon font you cannot replace this quarter; (3) the hero headline in the brand font on a marketing page where CLS is a KPI; (4) a logo set in a custom font.

**E5 — Size-adjust arithmetic.** The web font renders a reference string 520px wide; your fallback (Arial) renders it 480px wide at the same `font-size`. What `size-adjust` do you put on the fallback face? What else does `size-adjust` scale, and why is that not enough to fix line height on its own?

**E6 — Variable font setup.** You have a variable font with `wght` 300–800 and `wdth` 75–100. Write the `@font-face`, then CSS for (a) body at weight 400; (b) a heading at weight 700 and width 85%; (c) the low-level equivalent of (b); (d) the line that makes `.h:hover { weight: 800 }` change only the weight when `.h` also uses a custom `GRAD` axis.

**E7 — Predict the downloads.** Two faces share a family: Latin (`U+0000-00FF`) and Cyrillic (`U+0400-04FF`). A page renders "Hello". After 5 seconds a script inserts "Привет". Which files are requested, and when? What shift risk does this create?

**E8 — Debug the CLS report.** A page uses `font-family: Brand, sans-serif` with `font-display: swap`, no preload, and no fallback metrics; Lighthouse reports a layout shift on the headline. List five fixes in order of impact and say which are Safari-limited.

**E9 — Optical sizing experiment.** With any variable font that has an `opsz` axis, measure the width of a fixed sentence at 12px and 40px with `font-optical-sizing: auto` and `none`, and compute width per 1em. What do you expect for each, and why does it matter for layout?

**E10 — Framework wiring.** (a) Write the `next/font/local` setup for a variable file and show how a CSS variable reaches `body`. (b) For Angular, where does the `@font-face` live, and why not in a component's `styles`? (c) How would you expose the same family to Tailwind?

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** (a) valid syntax but `"sans-serif"` is a **family name**, not the generic, so no safety net; write `sans-serif` unquoted. (b) **invalid** (starts with a digit, so the declaration is dropped and the inherited family stays); quote it: `"2Fast"`. (c) valid (identifier sequence); quoting is still conventional. (d) valid; `system-ui` is itself a generic, but by convention you still end with `sans-serif` as the last resort for platforms where `system-ui` isn't available. UI: `system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`. Code: `ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace`.
- **E2:** parent → (`bolder`, `lighter`): 300 → (400, 100); 400 → (700, 100); 600 → (900, 400); 700 → (900, 400); 900 → (900, 700). Grandchild with both `bolder`, parent 300: child 400 → grandchild **700**.
- **E3:** `bold` alone **invalid** (size and family missing); `16px serif` valid; `16px/1.5` **invalid** (no family); `italic bold 16px/1.5 system-ui` valid. After the later `font: 16px serif`, both `font-variation-settings` and `font-variant-numeric` are **`normal`** (reset by the shorthand; measured).
- **E4:** (1) `swap` or `fallback` (readable text first) with a metric-matched fallback. (2) `block` (a brief invisible icon beats a wrong glyph) while you plan to move to SVG. (3) `optional` + preload (no shift; first visit may use the fallback), or `swap` with an excellent fallback match if the brand font must show. (4) Don't use a font for a logo: use an SVG; if you must, `block`.
- **E5:** `size-adjust = 520 / 480 = 108.33%`. It scales **all** metrics of that face, including advances and the vertical metrics and overrides. It doesn't make the two fonts' ascent/descent/line-gap proportions equal (different design), so line height can still differ; that's what `ascent-override`, `descent-override` and `line-gap-override` (newly available since December 2026) or an explicit `line-height` (Lesson 15) are for.
- **E6:**
  ```css
  @font-face { font-family: "V"; src: url(v.woff2) format("woff2"); font-weight: 300 800; font-stretch: 75% 100%; font-display: swap; }
  body { font-family: "V", system-ui, sans-serif; font-weight: 400; }           /* (a) */
  h1   { font-weight: 700; font-stretch: 85%; }                                  /* (b) */
  h1   { font-variation-settings: "wght" 700, "wdth" 85; }                       /* (c) low-level, wins per axis */
  .h   { --w: 400; font-variation-settings: "wght" var(--w), "GRAD" 88; }        /* (d) */
  .h:hover { --w: 800; }
  ```
  For (d) you re-declare nothing: only the custom property changes while the single `font-variation-settings` value (with the `GRAD` entry) stays intact.
- **E7:** Only the **Latin** file is requested at first render; the **Cyrillic** file is requested **when the script inserts the Cyrillic text** (measured: faces stay `unloaded` until a character in their range is rendered). Risk: the Cyrillic text first shows in a fallback and swaps when the file arrives, shifting that content. Mitigation: preload the Cyrillic file when you know it's coming, or choose `font-display` accordingly.
- **E8:** (1) Add a **metric-matched fallback face** with `size-adjust` (all browsers). (2) **Preload** the critical file and make sure it's same-origin/cacheable. (3) **Subset** and ship WOFF2 (smaller file arrives sooner). (4) Add `ascent-override`/`descent-override`/`line-gap-override` for the vertical match (**newly available: Safari only from 27.3, December 2026**). (5) Consider `font-display: optional` for the headline, or `font-size-adjust` for x-height parity.
- **E9:** Expect width/em to be **constant** with `none` at every size and to **change with size** with `auto` (small text gets a wider, sturdier design; large text a tighter one). Measured with DM Sans italic (`opsz` 9–40): 12px → 16.264 (auto) vs 16.370 (none); 40px → 14.692 vs 16.369. It matters because wraps and widths depend on font size nonlinearly with `auto`; use `none` when you need exact, size-independent advance widths.
- **E10:** (a) `const brand = localFont({ src: './fonts/brand-var.woff2', variable: '--font-brand', display: 'swap' })`, then `<html className={brand.variable}>` and `body { font-family: var(--font-brand), system-ui, sans-serif }`. (b) In **global** styles (`src/styles.css` or an entry listed in `angular.json`), because `@font-face` is document-global and component styles are emulated-encapsulated (and can be loaded late); put the preload `<link>` in `index.html`. (c) Map a theme token to the variable, e.g. Tailwind v4 `@theme { --font-sans: var(--font-brand), system-ui, sans-serif; }` (v3: `theme.extend.fontFamily.sans`).
</details>

---

## 14. Active recall (without looking)

1. What is the difference between a font family, a font face and a glyph? At which granularity does fallback happen?
2. Why must the generic family in `font-family` be unquoted, and what happens to `2Fast, sans-serif`?
3. State the three periods of the font loading timeline and describe `block`, `swap`, `fallback` and `optional` in terms of them.
4. Why do you declare `font-weight: 300 800` in `@font-face` for a variable font?
5. What does `unicode-range` change about *when* a font is downloaded?
6. What does `size-adjust` scale? Which companion descriptors are limited in availability?
7. Why does `<link rel="preload" as="font">` need `crossorigin` even for same-origin files?
8. Name the five registered axes and their CSS properties. What letter case do registered tags and custom tags use?
9. Why is changing one axis in `font-variation-settings` awkward, and what is the standard workaround?
10. What does the `font` shorthand reset? Name three properties it silently wipes.
11. When would you pick `optional` over `swap`?
12. What is wrong with `font-weight: 700` on hover in a nav bar?

---

## 15. Interview preparation

1. **"How do you load a custom font without hurting performance or causing layout shift?"** Self-host WOFF2, subset, preload the critical file, `font-display` chosen deliberately, a metric-matched fallback face (`size-adjust`, overrides where supported), `font-size-adjust` as a supplement, measure CLS/LCP.
2. **"`swap` vs `optional`?"** `swap`: fallback now, swap whenever the font arrives (shift risk). `optional`: fallback now, font used only if available at layout time (no shift, first visit may not show it).
3. **"Why is my bold text blurry or too wide?"** Only a 400 face was declared or loaded; the UA synthesized bold. Declare real faces or a variable range; check `font-synthesis`.
4. **"What is a variable font and what are the downsides?"** A font with axes; one file spans a design space; downsides: possibly larger than one or two statics, axis/range nuances across browsers, layout-affecting animation.
5. **"Explain fallback behavior in a font stack."** Per character, first family that has the glyph, with `lang` influencing generic/system fallback; end with a generic family.
6. **"What does `font: inherit` on form controls do?"** Resets the UA's per-control font so `font-family`, size, weight, etc. come from the parent (Lesson 02).
7. **"How would you align numbers in a table?"** `font-variant-numeric: tabular-nums` (check the font has `tnum`), right-align, consistent decimals.
8. **"How does `next/font` help?"** It self-hosts at build time (no browser requests to Google), subsets, supports variable fonts, exposes a CSS variable, and generates a size-adjusted fallback so the swap shifts less.

---

## 16. Key takeaways

- **Family is a request, face is a file, glyph is a result.** Fallback happens **per character**, and fonts download **lazily**, only when text needs them.
- **Declare real faces** (or variable **ranges**) so the matcher never has to synthesize bold or italic.
- **`font-display` decides what the user sees while waiting**; it does not by itself prevent layout shift. **Metric-matched fallbacks** (`size-adjust`, overrides, `font-size-adjust`) and **preload** do.
- **Variable fonts** are continuous: prefer `font-weight`/`font-stretch`/`font-optical-sizing`; use `font-variation-settings` only for custom axes, and re-declare the whole list (or use custom properties).
- The **`font` shorthand resets** variation settings, feature settings, optical sizing, kerning and more; a late `font:` can wipe earlier work.
- **Check support, don't assume:** `size-adjust` and `font-display` are widely available; metric overrides are only newly available (December 2026) and `ui-*` generics are Safari only.

---

## 17. References

- CSS Fonts Module Level 4 (matching, `@font-face`, descriptors, variable fonts, `font-display`): <https://www.w3.org/TR/css-fonts-4/>
- MDN: `font-family` (generic families, quoting): <https://developer.mozilla.org/docs/Web/CSS/font-family>
- MDN: `font-display` descriptor (periods, values; Baseline widely available): <https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/font-display>
- Chrome for Developers: Controlling font performance with `font-display`: <https://developer.chrome.com/blog/font-display>
- MDN: `size-adjust` (Baseline widely available since Sept 2023): <https://developer.mozilla.org/docs/Web/CSS/@font-face/size-adjust>
- web.dev: CSS `size-adjust` for `@font-face`: <https://web.dev/articles/css-size-adjust>
- Web platform features explorer: font metric overrides: <https://web-platform-dx.github.io/web-features-explorer/features/font-metric-overrides>
- web.dev: `font-size-adjust` is now in Baseline (July 2024): <https://web.dev/blog/font-size-adjust>
- MDN: Variable fonts guide: <https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_fonts/Variable_fonts_guide>
- MDN: `font-variation-settings` (registered axes and CSS mappings): <https://developer.mozilla.org/en-US/docs/Web/CSS/font-variation-settings>
- Chrome for Developers: Framework tools for font fallbacks (Next.js, Nuxt): <https://developer.chrome.com/blog/framework-tools-font-fallback>
- Next.js: Font optimization and `next/font` API reference: <https://nextjs.org/docs/app/api-reference/components/font>
- Chrome for Developers (Aurora): Resource inlining in JavaScript frameworks (Angular and Next.js font inlining): <https://developer.chrome.com/docs/aurora/aurora-resource-inlining>
- Can I use: `ui-serif`, `ui-sans-serif`, `ui-monospace`, `ui-rounded`: <https://caniuse.com/extended-system-fonts>
- OpenType design-variation axis tag registry: <https://learn.microsoft.com/en-gb/typography/opentype/spec/dvaraxisreg>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow.*
