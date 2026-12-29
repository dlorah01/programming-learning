---
layout: default
title: "Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow"
---
# Lesson 15 — Text Layout: line-height, wrapping, breaking, overflow

> Module 5 — Typography · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 14 — Fonts, Web Fonts, Variable Fonts](14_fonts_and_webfonts.md) · Next: Lesson 16 — Responsive Typography and Readability *(say `next`)*

**Prerequisites:** [Lesson 12](12_flow_and_formatting_contexts.md) (line boxes, the strut, `vertical-align`), [Lesson 14](14_fonts_and_webfonts.md) (font metrics, the `font` shorthand reset), plus [Lesson 04](04_value_processing.md) (inheritance of computed values) and [Lesson 13](13_overflow_replaced_containing_blocks.md) (overflow, automatic minimum size of flex items). Lesson 16 (responsive typography) builds directly on this one.

> Measured with Google Chrome for Testing 153.0.8010.12 (headless, Linux) and the Open Sans variable font, 2026-11-24. "Measured" below means I ran it; support statements come from MDN, web.dev, caniuse or the web-features explorer and are dated in the references. Re-check support before shipping.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L04)* `.parent { font-size: 16px; line-height: 1.5 }` and a child with `font-size: 32px`. What is the child's computed `line-height`? What if the parent had `150%` instead?
2. *(L12)* What is the **strut**, and why can a line box be taller than every inline box you can see in it?
3. *(L13)* A flex item contains a very long URL. Why does the item refuse to shrink below the URL's width, and what does `overflow: hidden` on the item change?
4. *(L14)* After `.a { line-height: 1.8 }` then `.a { font: 16px serif }`, what is `.a`'s `line-height`? Why?
5. *(L14)* `line-height: normal` comes from where, and why can it differ between two fonts of the same `font-size`?
6. *(L02)* Is `white-space` inherited? What happens to `white-space: nowrap` on a `<div>` when a child `<p>` sets nothing?

(Answers: 1. `1.5` is inherited **as a number**, so the 32px child computes to **48px**; with `150%` the *parent's* computed length (24px) is inherited, so the child stays at **24px** · 2. The strut is a zero-width inline box with the block's own font and line-height at the start of every line box; it takes part in the line's height even when the line has only images or smaller text · 3. A flex item's automatic minimum size is its min-content width, which includes the unbreakable URL; `overflow` other than `visible` makes the automatic minimum **0**, so the item can shrink · 4. **`normal`**: the `font` shorthand resets `line-height` even though you didn't write one · 5. From the font's own ascent, descent and line-gap metrics, so different fonts have different "natural" line heights · 6. Yes, it's inherited, so the `<p>` is also `nowrap`.)

---

## 1. Learning objectives

After this lesson you can:

1. Compute the height of a **line box** from `line-height`, font metrics and inline children (the half-leading model), and predict why a line grows.
2. Choose between **unitless**, length, percentage and `normal` line heights, and say exactly what each inherits.
3. Explain **white-space collapsing** and use `white-space` and its longhands `white-space-collapse` and `text-wrap-mode` correctly.
4. Distinguish `overflow-wrap`, `word-break`, `hyphens`, `<wbr>` and `&shy;`, including the difference in **min-content** sizing that makes `anywhere` fix flex and grid overflow.
5. Use `text-wrap: balance | pretty` (and know their limits and the shorthand's reset behaviour).
6. Build **single-line ellipsis** and **multi-line clamps**, and know which parts are standard and which are legacy.
7. Trim the extra space above and below text with `text-box` (cap/alphabetic trimming) where supported.
8. Control alignment and spacing: `text-align`, `text-indent`, `tab-size`, `letter-spacing`, `word-spacing`, `text-transform`.
9. Make text layout survive **user text-spacing overrides** (WCAG 1.4.12) and translation.
10. Apply it in Tailwind, React, Angular and Next.js.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| Line box, half-leading, strut, `line-height` values | **Standard** (CSS 2 visual formatting model, CSS Inline) |
| `white-space` as a shorthand of `white-space-collapse` + `text-wrap-mode` | **Standard** (CSS Text 4); Baseline newly available (2024) |
| `overflow-wrap`, `word-break`, `hyphens`, `<wbr>`, `&shy;` | **Standard** (CSS Text 3 / HTML); `overflow-wrap` widely available since 2018, `hyphens` since Sept 2023 (MDN) |
| `word-break: break-word` | **Deprecated** keyword (acts like `overflow-wrap: anywhere` + `word-break: normal`) |
| `text-wrap: balance \| pretty` | **Standard** (CSS Text 4); the property family is Baseline 2024 newly available; line limits and algorithms are **implementation-defined** |
| `text-wrap-style: avoid-orphans` | **Spec value, not supported in Chrome 153** (measured: `CSS.supports` false) |
| `hyphenate-limit-chars` | **Standard**, **limited availability** (MDN) |
| `-webkit-line-clamp` | **Legacy, de facto**: needs `display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden` |
| `line-clamp` (unprefixed) | **Standard (CSS Overflow 4), limited availability**; **measured: not supported in Chrome 153** |
| `text-box`, `text-box-trim`, `text-box-edge` | **Standard** (CSS Inline 3); Chrome 133, Safari 18.2, Firefox 154 → Baseline newly available (web.dev, Aug 2026) |
| Recommended line-height / measure numbers | **Convention** |
| Tailwind utility names, `next/font` interplay | **Framework behaviour**, verify in your version |

---

## 2. Context and motivation

Most of what users read in your interface is text inside a box someone else sized: a translated button label, a user's display name, a pasted URL, a product title that is three words today and thirty tomorrow. The bugs in this lesson are the ones you see in production:

- a flex row where a long email address pushes the whole card wider than the screen;
- a heading that wraps with one lonely word on the last line;
- a card title cut with `…` on one browser and not on another;
- paragraphs whose text looks fine until a user turns on a text-spacing extension and the container clips;
- icons and badges that sit 3px off the text line because an inline box inflated the line.

All of them are the same system: **text is laid out into line boxes**, line boxes are made from inline boxes whose heights come from `line-height` and **font metrics**, and the break decisions come from a handful of properties with deliberately different jobs. If you hold that model, the properties stop feeling like a pile of similar-sounding switches.

---

## 3. Conceptual explanation (mental model)

**Three questions, in order, for any piece of text.**

1. **How much space does each character take, and how tall is each line?** (font metrics + `line-height` → line boxes; sections 4.1–4.2.)
2. **Where *may* the line break?** (break opportunities: spaces, hyphens, `<wbr>`, soft hyphens; `white-space`, `word-break`, `line-break`, `hyphens` decide the set. Section 4.3–4.5.)
3. **Where *will* it break, and what happens when no opportunity fits?** (the line-breaking algorithm picks among opportunities; `text-wrap` changes *how it picks*; `overflow-wrap` is the emergency exit; `text-overflow` and `line-clamp` handle what's left. Section 4.6–4.8.)

**The half-leading picture.** A glyph run has a *content area*: ascent above the baseline and descent below, from the font. `line-height` is the height you *want* for the inline box. The difference is split in half and added (or subtracted) above and below the content area: **half-leading**. A line box is then the smallest box that contains every inline box on the line **including the strut**, aligned on their baselines.

```
 line-height: 30px, content area 27.2px  →  half-leading = (30 − 27.2) / 2 = +1.4px above and below
 line-height: 20px, content area 27.2px  →  half-leading = (20 − 27.2) / 2 = −3.6px: the box is *smaller* than the glyphs
```

Negative half-leading is why `line-height: 1` text can look cramped but still render fully: the inline box is shorter than the content area, so lines overlap the boxes, not the ink.

**The break-control map.** Think of break properties by *when they act*:

| Moment | Properties | Job |
|---|---|---|
| Whitespace is processed | `white-space-collapse` (and the `white-space` shorthand) | Which spaces and newlines survive |
| Break opportunities are defined | `word-break`, `line-break`, `hyphens`, `<wbr>`, `&shy;` | Where a break is *allowed* |
| A line is filled | `text-wrap-mode`, `text-wrap-style` | Whether lines wrap, and how the algorithm chooses among allowed breaks |
| Nothing allowed fits | `overflow-wrap` | Break inside a word *as a last resort* |
| Still too long | `overflow`, `text-overflow`, `line-clamp` | Clip, ellipsize, or limit lines |

---

## 4. Technical explanation

### 4.1 The line box and `line-height`

For every inline box on a line, the browser computes a box of height `line-height`, centered on the font's content area (half-leading above and below). The **line box height** is distance from the highest top to the lowest bottom among all these boxes, after baseline alignment, **and the strut is always one of them**.

Open Sans metrics (read from the file with fontTools): units per em 2048, ascent 2189, descent 600, line gap 0, `USE_TYPO_METRICS` set.
Ascent = 1.0688 em, descent = 0.2930 em, content area = **1.3618 em**.

**Measured, `p { font: 20px/1.5 OpenSans }`, line box height:**

| Content of the line | Height | Why |
|---|---|---|
| plain text | **30** | strut: 20 × 1.5 |
| plus `<span style="font-size:40px">` (inherits 1.5 unitless → 60px) | **60** | the span's own inline box is 60px and taller than the strut |
| span with `line-height: 0` | **30** | the span's inline box is 0 tall and sits inside the strut's range |
| span with `line-height: 1` (40px) | **43** | see below |

The last row, by hand: span content area = 40 × 1.3618 = 54.47; half-leading = (40 − 54.47)/2 = −7.24; so it extends 42.75 − 7.24 = **35.5px above** the baseline and 11.72 − 7.24 = **4.5px below**. The strut (20px font, line-height 30): 22.8px above, 7.2px below. The line box needs 35.5 above and 7.2 below = **42.8px**; measured 43 (the small gap is presumably rounding of font metrics to pixels in Chrome; I haven't verified that detail).

Two consequences you will use constantly:

- **A bigger inline child grows the line only if its `line-height` box is bigger.** To stop an icon, `<sup>`, or big number from inflating a line, give that inline box a small `line-height` (often `0` or `1`).
- **`line-height` on a block sets the strut.** An empty block with `line-height` and `font-size` still has height; an inline `<img>` still gets descender space because of the strut (Lesson 12).

### 4.2 `line-height` values and inheritance

| Value | Meaning | Inherited as | Measured (parent 16px, child 32px) |
|---|---|---|---|
| `normal` | derived from the font's ascent + descent + line-gap (UA-dependent, usually ≈1.2–1.4) | the keyword | `normal` (Open Sans at 100px → block height **136**, i.e. 1.3618) |
| `<number>` (unitless) | multiplier of **each element's own** `font-size` | **the number** | `1.5` → child computes **48px** |
| `<length>` (`24px`, `1.5em`) | fixed length | the **computed length** | `1.5em` → **24px** |
| `<percentage>` | of the element's own `font-size` | the **computed length** | `150%` → **24px** |

So: `1.5em` and `150%` are *computed once, on the element that declares them*, and children inherit the pixel result. A unitless number is recomputed per element. This is why a unitless line height is the safe default: headings and small print inside a block keep proportional leading instead of inheriting the parent's absolute value.

`line-height: 1` makes the box exactly one em tall (measured: 100px block at 100px font). That fits single-line UI (buttons, badges) and large display headings, but is too tight for multi-line paragraphs, and with fonts that have tall ascenders/descenders can make inline backgrounds overlap.

Related unit: `lh` equals the computed `line-height` of the element (measured: `width: 1lh` = 30px on a 20px/1.5 element; `CSS.supports('width','1lh')` is true in Chrome 153; check caniuse for older browsers). Useful for `padding-block: .5lh` or `min-height: 3lh` to reserve "three lines" of space.

**Reminder from Lesson 14:** the `font` shorthand resets `line-height` to `normal`. A rule like `font: 16px serif` placed after `line-height: 1.8` silently removes it.

### 4.3 White space: `white-space`, `white-space-collapse`, `text-wrap-mode`

`white-space` is now a **shorthand** (CSS Text 4) of `white-space-collapse` and `text-wrap-mode` (and `white-space-trim`, which browsers have not shipped; MDN notes that implementations accept only the first two). The old keywords map like this (**measured** with `getComputedStyle`):

| `white-space` | `white-space-collapse` | `text-wrap-mode` | Spaces/tabs | Newlines | Wraps |
|---|---|---|---|---|---|
| `normal` | `collapse` | `wrap` | collapse | collapse | yes |
| `nowrap` | `collapse` | `nowrap` | collapse | collapse | no |
| `pre` | `preserve` | `nowrap` | kept | kept | no |
| `pre-wrap` | `preserve` | `wrap` | kept | kept | yes |
| `pre-line` | `preserve-breaks` | `wrap` | collapse | kept | yes |
| `break-spaces` | `break-spaces` | `wrap` | kept, **can wrap onto next line** | kept | yes |

Spaces at the end of a line: with `pre-wrap` they **hang** (don't force a wrap and are visually removed from the measure); with `break-spaces` they take up room and can wrap. **Measured:** `abcd` + 20 spaces + `e` in a 100px monospace box: `pre-wrap` → 2 lines (38px), `break-spaces` → 3 lines (57px), `pre-line` → 1 line (19px; spaces collapsed).

Use cases: `pre-wrap` for user-entered multi-line text (comments, chat) so newlines show but long lines still wrap; `pre` + `overflow: auto` for code blocks; `nowrap` for tags, table headers, `text-overflow` setups; `pre-line` for text with newlines but source indentation you want ignored; `break-spaces` for editors where trailing spaces must be visible and wrap.

### 4.4 Where a word may break: `overflow-wrap`, `word-break`, `hyphens`, `<wbr>`, `&shy;`

**`overflow-wrap: normal | break-word | anywhere`** (`word-wrap` is the legacy alias). It only acts **if a line would otherwise overflow** and there is no other break opportunity: then it breaks inside the word.

**`word-break: normal | break-all | keep-all`** changes the break opportunities *always*, not as a last resort. `break-all` allows breaks between any two letters (even when the whole word would fit on the next line); `keep-all` forbids breaks between CJK characters. `word-break: break-word` is **deprecated** and behaves like `overflow-wrap: anywhere` with `word-break: normal`; `auto-phrase` is experimental. Don't use either in new code.

**Measured**, `Short pneumonoultramicroscopic end` in a 130px box (line widths in px, `scrollWidth`):

| Setting | Lines | `scrollWidth` | What happened |
|---|---|---|---|
| `normal` | [40, 206, 29] | **206** (overflows) | the long word sits alone and sticks out |
| `word-break: break-all` | [127, 124, 29] | 130 | the break is placed *wherever the line is full*, so line 1 starts the long word (`Short pneumon…`) |
| `overflow-wrap: anywhere` | [40, 117, 122] | 130 | "Short" stays; the long word moves to its own line first, **then** is split |
| `overflow-wrap: break-word` | [40, 117, 122] | 130 | same result here |

The difference between `break-word` and `anywhere` is **not visible in the final wrap** but in **intrinsic sizing**: with `anywhere`, the soft wrap opportunities inside the word **count** when computing min-content; with `break-word` they don't.

**Measured (this is the bug from Lesson 13, now explained):**

| Test | `normal` | `break-word` | `anywhere` |
|---|---|---|---|
| `width: min-content; max-width: 11em` on `Antidisestablishmentarianism is long.` | 176 (clamped by max-width, word overflows) | 176 | **14.81** (shrinks to one character) |
| Flex item with a long URL, 240px container with one more item | 546.63 (container `scrollWidth` 577) | 546.63 (577) | **209.56** (240, no overflow) |

A flex item's automatic minimum size comes from min-content. `break-word` leaves min-content at "the whole URL", so the item cannot shrink; `anywhere` makes min-content tiny, so it can. The other standard fix is `min-width: 0` on the item (L13), which removes the minimum regardless of the wrapping property (I did not re-measure that combination in this lesson; Exercise E6 asks you to).

**Hyphenation: `hyphens: none | manual | auto`.** `manual` (default) breaks only at `&shy;` (soft hyphen) and at hard hyphens `-`. `auto` lets the browser insert hyphens using a **language dictionary**, so the element needs a correct `lang` (MDN: browsers hyphenate only if the language is declared and a dictionary is available; WebKit's behaviour with an undeclared language has differed from Firefox's, per the WebKit bug tracker). `hyphens` is Baseline widely available (since Sept 2023 per MDN). `hyphenate-limit-chars` (min word length and min characters before/after the hyphen, e.g. `6 3 2`) is **limited availability**; in this test `CSS.supports` was true in Chrome 153, and Adrian Roselli reported in January 2025 that it worked only in Chromium.

**Measured, English sentence in a 150px box:** `hyphens: manual` → height **134.34**, `hyphens: auto` → **111.95** (fewer lines). But the made-up word `Supercalifragilisticexpialidocious` in a 120px box was **not** hyphenated with `hyphens: auto` (still `scrollWidth` 242 vs 120). Whether a given word is hyphenated depends on the dictionary and implementation. **Treat `hyphens: auto` as a quality improvement, never as a guarantee that text fits;** pair it with `overflow-wrap`.

**Manual break opportunities.**

| Tool | Behaviour | Measured in a 120px box, the 34-letter word |
|---|---|---|
| `<wbr>` | break opportunity, **no hyphen** shown | fits, 3 lines |
| `&shy;` | break opportunity, hyphen shown **only if** it breaks there | fits, 3 lines |
| `overflow-wrap: anywhere` | any point | fits, 3 lines |
| nothing | none | overflows (242 vs 120) |

Use `<wbr>` after `/` and `.` in long URLs or file paths in prose; use `&shy;` in German-style compound words you control; keep `&shy;` out of anything that gets copied (some browsers copy soft hyphens inconsistently; I haven't tested that here).

`line-break: auto | loose | normal | strict | anywhere` mostly matters for CJK punctuation rules; skip unless you ship CJK content.

### 4.5 Alignment, indentation, spacing

- **`text-align`**: `start | end | left | right | center | justify` (prefer `start`/`end` for RTL). `text-align-last` controls the last line (and lines before a forced break) of a justified block. `justify` on the web **opens rivers of white space** at narrow measures; if you use it, add `hyphens: auto`, a declared `lang`, and test; many readability guides recommend avoiding it for narrow columns (convention).
- **`text-indent`**: indents the first line (a length or %; `hanging`/`each-line` modifiers are in the spec; check support before using them).
- **`letter-spacing`**: adds the length after **every** character, including the last in the inline. **Measured:** `abc` with `letter-spacing: 10px` is exactly **30px** wider. So centered text with positive letter-spacing sits slightly off-center (half the spacing to the left). Use `em` so it scales with size; tracking caps slightly positive and large display type slightly negative is typographic convention.
- **`word-spacing`**: added to each word separator.
- **`tab-size`**: width of a tab in `<pre>`/`pre-wrap` text. **Measured** (monospace): `a<TAB>b` is **86.7px** with `tab-size: 8` and **28.91px** with `tab-size: 2`. Unitless = that many space widths.
- **`text-transform`**: `uppercase | lowercase | capitalize | none | full-width`. It changes **rendering, not the DOM text** (copy/paste gets the original), is **language-aware** (`lang="tr"` uppercases `i` to `İ`), and can change widths and wrapping. `capitalize` is not title-case: it uppercases the first typographic letter of each word.

### 4.6 `text-wrap`: shorthand, `balance`, `pretty`

`text-wrap` is a shorthand: `text-wrap: <text-wrap-mode> || <text-wrap-style>`.

- `text-wrap-mode: wrap | nowrap`.
- `text-wrap-style: auto | balance | stable | pretty | avoid-orphans`. MDN lists the property family as **Baseline 2024, newly available (October 2024)**. `avoid-orphans` is in the spec but **not supported in Chrome 153** (measured). `stable` is supported (matters for editable text: earlier lines don't re-wrap while typing).

**`balance`** evens out line lengths (headlines, captions, short blockquotes). **Measured**, bold 28px headline, 440px box:

| | Line widths (px) |
|---|---|
| default | [428, 407, 219] |
| `balance` | [391, 309, 354] |

At 480px wide, `balance` produced the **same** [391, 309, 354]: it finds the narrowest line length that keeps the same number of lines, and **the box itself stays 480px wide** (the element's box is not shrunk, only the text wraps tighter). So a left-aligned balanced headline keeps its full-width box; if you center it (`text-align: center`) it looks balanced, and if you want a *box* that hugs the text, use `max-inline-size` or `width: fit-content` on a wrapper (an element-sizing decision, not what `balance` does).

**`balance` has a line limit.** MDN says implementations limit it to a few lines for performance. **Measured in Chrome 153** on 200px-wide text: balancing happened up to **6 lines** and had no effect from **7 lines** on. Don't use it on body copy; the limit is implementation-defined and differs between engines.

**`pretty`** optimizes for fewer awful endings (it favors avoiding a very short last line and improves rag). **Measured**, 18px text, 300px box: default [275, 259, 257, **79**] vs `pretty` [275, 205, 257, **133**]: same four lines, but a word moved down so the last line is longer. It can cost layout time, so use it on prose paragraphs, not on huge lists of items.

**Cascade trap (measured):** the shorthand sets *both* longhands, and `white-space` (also a shorthand) sets `text-wrap-mode`. So:

| Declarations (in order) | Computed `white-space-collapse` / `text-wrap-mode` / `text-wrap-style` |
|---|---|
| `white-space: pre; text-wrap: balance` | `preserve` / **`wrap`** / `balance` (the later shorthand turned wrapping **back on**) |
| `text-wrap: balance; white-space: pre` | `preserve` / **`nowrap`** / `balance` |
| `white-space: nowrap; text-wrap: wrap` | mode `wrap` |
| `text-wrap: nowrap` | mode `nowrap`, style `auto` |

Order matters. A utility class adding `text-wrap: balance` after a `whitespace-nowrap` class can **undo `nowrap`**.

### 4.7 Truncation: `text-overflow`, `-webkit-line-clamp`, `line-clamp`

**Single line (standard, widely used).**

```css
.title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
```

`text-overflow` only paints when the box actually overflows and `overflow` is not `visible`; `nowrap` is what creates the overflow in the first place. **Measured:** the text inside a 150px box overflowed (`scrollWidth` 336 > 150). In a flex row, remember the automatic minimum size: from R02, an item with `overflow: hidden` already has a minimum of 0, so the ellipsis works; without `overflow` you also need `min-width: 0`.

**Multi-line.** The de facto recipe:

```css
.clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
```

**Measured:** with this, a long paragraph in a `font: 16px/20px` box was **60px tall** (3 lines) but `scrollHeight` stayed **181**: the clipped lines are still in the scrollable overflow area, only visually hidden (and still readable by assistive tech and `Ctrl+F`, which is usually what you want; if not, don't clamp the content that matters).

The **unprefixed `line-clamp`** (CSS Overflow 4) has **limited availability**; in Chrome 153 `CSS.supports('line-clamp','3')` is **false** and the element was not clamped (height 180). Its `<string>` form (custom ellipsis) is unsupported. So the prefixed recipe remains the production answer; use `@supports` only if you want to opt into the standard later.

Clamping hides information. Provide the full text some other way (tooltip is a poor one on touch; an expand control or a detail page is better), and don't clamp text the user must read to act.

### 4.8 Trimming extra leading: `text-box`

Half-leading means a block of text is taller than its glyphs, so a heading with a `margin` doesn't look optically aligned. `text-box` trims that space:

```css
h1 { text-box: trim-both cap alphabetic; }   /* = text-box-trim: trim-both; text-box-edge: cap alphabetic */
```

`text-box-trim` chooses which edges (`trim-start | trim-end | trim-both | none`); `text-box-edge` chooses the metric (`text`, `cap`, `ex`, plus `alphabetic` for the lower edge). **Measured** (Open Sans 40px, line-height 1.5): normal height **60**; `trim-both cap alphabetic` → **28.56** (= cap height 1462/2048 × 40 exactly, so the box hugs the capitals); `trim-both text alphabetic` → **43** (ascent side trimmed to the content area).

**Support:** Chrome 133, Safari 18.2, and Firefox 154 (August 2026) make the properties **Baseline newly available** per web.dev. `CSS.supports('text-box-trim','trim-both')` is true in Chrome 153. Older name: `leading-trim`, which is not what you should write today. Because browsers older than these still exist in the wild, treat trimming as progressive enhancement: the page must look acceptable when untrimmed.

### 4.9 Putting the whole flow in order (for one paragraph)

1. Inherit/compute `font`, `line-height`, `white-space*`, `text-wrap*`, `overflow-wrap`, `word-break`, `hyphens`, `lang`.
2. Collapse/preserve white space as `white-space-collapse` says; transform case.
3. Determine break opportunities (spaces, `-`, `<wbr>`, `&shy;`, `word-break`, `line-break`, `hyphens`).
4. Fill lines with the algorithm selected by `text-wrap-style`; apply `overflow-wrap` only when a line would overflow.
5. Build line boxes (strut + inline boxes + half-leading) → block height.
6. Align (`text-align`), then clip/ellipsize (`overflow`, `text-overflow`, `line-clamp`).

---

## 5. Syntax and examples

```css
/* Body copy: unitless leading, safe wrapping, balanced headings */
body   { font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: break-word; }
h1, h2 { line-height: 1.2; text-wrap: balance; }
p      { text-wrap: pretty; max-inline-size: 70ch; }

/* Reserve exactly three lines for a skeleton */
.skeleton { min-block-size: 3lh; }

/* Long URLs/identifiers inside flex or grid items */
.cell    { min-inline-size: 0; overflow-wrap: anywhere; }

/* Code: preserve, scroll sideways, set tab width */
pre { white-space: pre; overflow-x: auto; tab-size: 2; }

/* User comments: keep newlines, still wrap */
.comment { white-space: pre-wrap; overflow-wrap: anywhere; }

/* Single line + ellipsis in a flex row */
.row   { display: flex; gap: .5rem; align-items: center; }
.name  { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { flex: none; }

/* 3-line clamp */
.card-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }

/* Hyphenation as a quality improvement */
article { hyphens: auto; hyphenate-limit-chars: 7 3 3; }    /* second declaration is ignored where unsupported */

/* Optical trimming, progressive enhancement */
@supports (text-box: trim-both cap alphabetic) {
  .hero-title { text-box: trim-both cap alphabetic; }
}
```

**Examples of what each does *not* do (the common confusions):**

- `overflow-wrap: break-word` does **not** make a flex/grid item shrink (min-content unchanged); `anywhere` does.
- `text-wrap: balance` does **not** shrink the box; it changes where lines break.
- `text-overflow: ellipsis` does **nothing** without `overflow` ≠ `visible` and a reason to overflow (`nowrap`).
- `word-break: break-all` is **not** "break long words only"; it breaks even words that would fit on the next line.
- `line-height: 150%` on a parent does **not** scale for a bigger child; `1.5` does.
- `hyphens: auto` does **not** work without `lang` (and may not hyphenate a given word at all).

---

## 6. Step-by-step behavior

**Case: a flex row `[name][badge]` where `name` is `very.long.email.address@example.com`.**

1. The row is `display: flex`; each item's flex-basis is `auto` → content width, so `name` asks for the full width of the unbroken string.
2. The container is narrower, so items must shrink (`flex-shrink: 1`). But `min-width: auto` on a flex item means its **min-content** width; the unbroken string (no spaces; `.` and `@` are not break opportunities) has a large min-content width.
3. `name` stops shrinking at that min-content; the row overflows its container. `overflow-wrap: break-word` doesn't change min-content, so the problem remains.
4. Fix A: `overflow-wrap: anywhere` → min-content becomes the width of one character; the item shrinks and the text breaks as the last resort.
5. Fix B: `min-width: 0` + `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` → the item shrinks and the text is clipped with `…`.
6. Choose based on content: identifiers you must read in full → A; display names → B.

**Case: `h1 { text-wrap: balance }` at 440px.** The browser first lays the text out normally (3 lines: 428/407/219). Because it has ≤ the engine's line limit, it searches for the smallest width that still gives 3 lines (about 391px), lays out again at that width, and produces 391/309/354. The element's box is still 440px.

---

## 7. Visual demonstration

Save this as a file and open it; every number quoted in this lesson comes from the same kind of probe. Replace `font-family` with any font.

```html
<!doctype html><html lang="en"><meta charset="utf-8">
<style>
  body { font: 16px/1.5 system-ui; margin: 1rem; }
  .box { width: 240px; border: 1px dashed #888; margin: 0 0 1rem; }
  .a { overflow-wrap: normal } .b { overflow-wrap: break-word } .c { overflow-wrap: anywhere }
  .flex { display: flex; width: 240px; border: 1px solid #08f; margin-bottom: 1rem }
  .flex > span:first-child { background: #fe8 }
  h2 { width: 440px; font: 700 28px/1.2 system-ui; background: #def }
  h2.bal { text-wrap: balance } h2.pre { text-wrap: pretty }
</style>
<div class="flex a"><span>https://example.com/a/very/long/path/without/breaks/ok</span><span>side</span></div>
<div class="flex b"><span>https://example.com/a/very/long/path/without/breaks/ok</span><span>side</span></div>
<div class="flex c"><span>https://example.com/a/very/long/path/without/breaks/ok</span><span>side</span></div>
<h2>Why the web finally learned to wrap headlines in a balanced way for readers</h2>
<h2 class="bal">Why the web finally learned to wrap headlines in a balanced way for readers</h2>
<script>
  // Per-line widths of any element (works with the DevTools console)
  function lineWidths(el){const r=document.createRange();r.selectNodeContents(el);const t={};
    [...r.getClientRects()].forEach(x=>{const k=Math.round(x.top*10);t[k]=(t[k]||0)+x.width});
    return Object.values(t).map(Math.round)}
  document.querySelectorAll('h2').forEach(h=>console.log(h.className||'default',lineWidths(h)));
</script>
```

What you should see: the first two flex containers overflow their blue border (the yellow item keeps the URL's full width); the third doesn't. The balanced heading has more even lines but the same light-blue box width.

---

## 8. Real-world applications

- **Design systems:** a `Text` component that sets `line-height` by token (`tight` 1.2, `snug` 1.4, `normal` 1.5) and `text-wrap` by variant (`heading` → `balance`, `body` → `pretty`).
- **Tables and data grids:** `overflow-wrap: anywhere` on cells with IDs/URLs; `white-space: nowrap` on headers; `font-variant-numeric: tabular-nums` (L14) for numbers.
- **Cards and lists:** 2–3 line clamps for titles and descriptions, with a "read more" affordance.
- **Chat and comments:** `white-space: pre-wrap; overflow-wrap: anywhere` for user content (newlines kept, URLs can't break the layout).
- **Internationalization:** German compounds → `hyphens: auto` plus `lang="de"`; long translated button labels → allow wrapping or `min-width`, not fixed `height`.
- **Editorial pages:** measure ≈ 45–75 characters (convention) via `max-inline-size: 65ch`, `text-wrap: pretty`, `text-box` trim on hero headings.

---

## 9. Alternatives and trade-offs

| Need | Option | Trade-off |
|---|---|---|
| Stop overflow of unbreakable strings | `overflow-wrap: anywhere` | Can split words/URLs anywhere; affects min-content (good in flex/grid, but narrow tables may shrink columns to nothing) |
| | `overflow-wrap: break-word` | Doesn't change min-content; needs `min-width: 0` in flex/grid |
| | `word-break: break-all` | Breaks everywhere, even words that fit; ugly for prose |
| | `<wbr>` / `&shy;` | Precise but manual |
| Fit long text | `hyphens: auto` | Pretty, needs `lang` and a dictionary; no guarantee |
| Balanced headings | `text-wrap: balance` | Few-line limit; layout cost; box not shrunk |
| | manual `<br>` / `max-width: 20ch` | Brittle across languages and widths |
| Truncate | `text-overflow` (1 line) / `-webkit-line-clamp` (n lines) | Prefixed recipe; content stays in DOM; hides information |
| | JS truncation | Wrong on resize/fonts loading; avoid |
| Line spacing | unitless `line-height` | Best default |
| | fixed px/rem | Breaks proportionality for nested font sizes |
| Visual alignment of text blocks | `text-box` trim | Newly baseline; progressive enhancement |
| | negative margins / magic numbers | Font-specific, brittle |

---

## 10. Common mistakes and misconceptions

1. **`line-height: 150%` (or `1.5em`) on `body`** and then wondering why large headings overlap: the *length* is inherited. Use `1.5`. (Measured: child 32px stays 24px.)
2. **Fixed `height` on text containers.** Breaks with larger text, translations, and user text-spacing. Use `min-height`/`min-block-size` or `lh` units.
3. **`overflow-wrap: break-word` as a flex/grid fix.** It doesn't change min-content (measured: 546.63 vs 209.56 for `anywhere`). Use `anywhere` or `min-width: 0`.
4. **`word-break: break-all` for "long words".** Breaks short words that would fit. (Measured: the long word started on line 1.)
5. **`word-break: break-word`.** Deprecated keyword; use `overflow-wrap: anywhere`.
6. **Expecting `text-overflow: ellipsis` without `overflow: hidden` and `nowrap`.**
7. **Using unprefixed `line-clamp` alone.** Not supported in Chrome 153 (measured).
8. **Forgetting `lang` and then expecting `hyphens: auto`.**
9. **Assuming `hyphens: auto` always hyphenates.** A 34-letter made-up word was not hyphenated in my test.
10. **Putting `text-wrap: balance` after `white-space: nowrap`.** The shorthand sets `text-wrap-mode: wrap` again (measured).
11. **`text-wrap: balance` on whole articles.** It stops working beyond a few lines (measured: none from 7 lines).
12. **Thinking `balance` shrinks the box.** The box width stays.
13. **`font: …` after `line-height`.** The shorthand resets it (L14).
14. **`letter-spacing` in px and centered text.** Trailing space shifts the visual center (measured: +10px per character, including the last).
15. **`text-transform: uppercase` and expecting copy/paste to be uppercase.** It's rendering only.
16. **Relying on `&shy;` for copy-paste cleanliness** without testing target browsers.
17. **Justified narrow columns with no hyphenation.** Rivers of white space.
18. **Putting `white-space: pre` on content in a flex item and not setting `min-width: 0`/scroll.** The item grows to the longest line.

---

## 11. Debugging techniques

- **See the content area vs the line box.** In DevTools, hover an inline element (`<span>`) to see its content area; add `outline: 1px solid red` to the block and to inline children to see which inline box makes the line tall.
- **Compute rather than guess.** `getComputedStyle(el).lineHeight` returns `normal` for `normal`; compare with `el.getBoundingClientRect().height / lineCount`.
- **Per-line widths** with the `lineWidths(el)` snippet in section 7. If two settings give identical arrays, your test text probably doesn't exercise the difference (I made this mistake with `break-all` first; my first sample fitted by luck).
- **Overflow culprit finder:** `[...document.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth)` shows who overflows horizontally.
- **Flex/grid overflow:** set `min-width: 0` on the item; if it fixes it, the cause was automatic minimum size. Then decide whether you prefer `anywhere` or clipping.
- **Ellipsis not showing:** check, in order: `overflow` (not visible), `white-space: nowrap` (or a single-line reason), the element has a constrained inline size, and for flex items `min-width: 0`.
- **Hyphenation not happening:** is `lang` set on the element or ancestor (`<html lang>`)? Is the box narrow enough to need it? Does `hyphens: manual` get overridden further down the cascade? Remember some words simply aren't hyphenated.
- **Balance/pretty not changing anything:** count lines. If more than the engine's limit (6 in Chrome 153, measured), `balance` is a no-op. Check the computed `text-wrap-style` and that `text-wrap-mode` wasn't reset by a later `white-space`.
- **Unexpected extra height:** inline images/icons on the baseline (L12), a `line-height` on a child inline, or `font` shorthand resets.

---

## 12. Best practices

1. Set `line-height` once on the root/body as a **unitless** number (≈1.4–1.6 for body text, ≈1.1–1.3 for headings; convention), override per component with numbers.
2. Never fix the **height** of containers that hold text; use `min-*` or `lh`.
3. Add `overflow-wrap: anywhere` (or `break-word` + `min-width: 0`) to any component that renders **user-generated or URL-like** content.
4. Use `text-wrap: balance` on headings and short blocks, `pretty` on prose; treat both as enhancements.
5. Set `lang` on `<html>` (Next.js: `<html lang="en">`; Angular: `src/index.html`) and on foreign-language fragments.
6. Prefer `hyphens: manual` unless you've tested `auto` in your target languages and browsers.
7. Use `white-space: pre-wrap` for user-entered text; use `nowrap` only with a clipping/ellipsis plan.
8. For truncation, keep the full text available (accessible name, expand control).
9. Test with **WCAG 1.4.12 text-spacing** overrides: line-height 1.5×, paragraph spacing 2×, letter-spacing 0.12em, word-spacing 0.16em should not lose content or function (the success criterion; verify wording in the W3C reference). Fixed-height text boxes are the usual failure.
10. Treat `text-box` as progressive enhancement.
11. Keep order in mind: put shorthands (`font`, `white-space`, `text-wrap`) **before** their longhands, and never rely on a later shorthand not resetting an earlier one.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Inheritance of leading.** Parent `font-size: 16px`. Child `font-size: 32px`. For parent `line-height` of `1.5`, `150%`, `1.5em`, `normal`: what does the child compute? Then say which of the four you'd use on `body` and why.

**E2 — Line box height.** `p { font: 20px/1.5 OpenSans }` (strut 30px). Predict the line box height when the line contains (a) plain text; (b) a 40px inline span that inherits `1.5`; (c) a 40px span with `line-height: 0`; (d) a 40px span with `line-height: 1`. For (d) use ascent 1.0688em, descent 0.2930em and show the half-leading arithmetic.

**E3 — `normal` and `1`.** At `font-size: 100px` in Open Sans, what height do you expect for a one-line block with `line-height: normal` and with `line-height: 1`, and which metric explains the first?

**E4 — White-space table.** Fill in `white-space-collapse` and `text-wrap-mode` for `normal`, `nowrap`, `pre`, `pre-wrap`, `pre-line`, `break-spaces`. Then predict line counts for `"abcd" + 20 spaces + "e"` in a 100px-wide monospace box (16px; ≈9.6px per char) under `pre-wrap`, `break-spaces`, `pre-line`.

**E5 — Break the word.** In a 130px box, `Short pneumonoultramicroscopic end`: for `normal`, `word-break: break-all`, `overflow-wrap: anywhere`, `overflow-wrap: break-word`, predict line widths in order (roughly: where does the long word start?) and whether the box overflows.

**E6 — The flex URL bug.** A 240px flex container has a first item with a long URL and a second item `side`. (a) Predict the first item's width with `overflow-wrap: break-word` and with `anywhere`. (b) Give two other fixes, one that keeps all characters visible and one that clips. (c) Write the experiment that checks whether `min-width: 0` alone fixes the `break-word` case.

**E7 — Which `text-wrap`?** Pick `balance`, `pretty`, `stable` or default for: a 2-line card title; a 40-line article paragraph; a chat message being edited; a table cell; a three-line blockquote. For `balance`, say what happens at 8 lines in Chrome 153 and whether the box shrinks. Then explain `white-space: pre; text-wrap: balance` vs `text-wrap: balance; white-space: pre`.

**E8 — Truncation.** Write CSS for (a) a name + badge row where the name ellipsizes and the badge never shrinks; (b) a 3-line description clamp; (c) the unprefixed `line-clamp` variant behind `@supports`. For (b), what is the element's `scrollHeight` compared to its `clientHeight`, and why does that matter for accessibility?

**E9 — Trim the leading.** For Open Sans 40px with `line-height: 1.5`, predict the height with `text-box: trim-both cap alphabetic` (cap height 1462 units of 2048). Write the `@supports` wrapper and say what the page looks like in a browser without support.

**E10 — Survive text spacing.** A card has `height: 120px; overflow: hidden` and a translated, longer title. (a) What breaks when a user applies the WCAG text-spacing values? (b) Rewrite with `min-height` and `lh`. (c) Give the Tailwind classes for: balanced heading, pretty paragraph, ellipsis row, 3-line clamp, anywhere-breaking cell. (d) Where must `lang` be set in a Next.js app and in an Angular app for `hyphens: auto`?

<details markdown="1">
<summary><strong>Self-check answers</strong></summary>

- **E1:** `1.5` → **48px**; `150%` → **24px**; `1.5em` → **24px**; `normal` → `normal`. Use unitless `1.5` (or similar) on `body`: it's recomputed per element so headings and small text keep proportional leading.
- **E2:** (a) **30**. (b) **60** (the span's own box is 40 × 1.5). (c) **30** (a 0-height box inside the strut's range). (d) span content area 40 × 1.3618 = 54.47; half-leading (40 − 54.47)/2 = −7.24; above baseline 42.75 − 7.24 = 35.5; below 11.72 − 7.24 = 4.5. Strut: 22.8 above, 7.2 below. Line box: 35.5 + 7.2 = **42.8**, measured **43**.
- **E3:** `normal` → **136** (1.3618 em: (ascent 2189 + descent 600 + gap 0)/2048); `1` → **100**.
- **E4:** see the table in 4.3. Spaces run: `pre-wrap` **2 lines** (38px: spaces hang), `break-spaces` **3 lines** (57px: spaces take room and wrap), `pre-line` **1 line** (19px: spaces collapse).
- **E5:** `normal` [40, 206, 29] overflow (scrollWidth 206); `break-all` [127, 124, 29], no overflow, the word starts on line 1; `anywhere` [40, 117, 122], no overflow; `break-word` [40, 117, 122], no overflow.
- **E6:** (a) `break-word` **546.63** (container scrollWidth 577); `anywhere` **209.56** (no overflow, 240). (b) Visible: `min-width: 0` + `overflow-wrap: break-word` (or `anywhere`). Clipping: `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. (c) Add `min-width: 0` to the first item with `break-word` and compare `getBoundingClientRect().width` and the container's `scrollWidth` to the baseline; expected: it shrinks and wraps, but verify, I didn't measure it here.
- **E7:** card title `balance`; article paragraph `pretty`; chat being edited `stable` (earlier lines don't re-wrap while typing); table cell default; blockquote of 3 lines `balance`. At 8 lines in Chrome 153 `balance` is a **no-op** (measured: none from 7 lines); the box does **not** shrink. `white-space: pre; text-wrap: balance` → wrap mode `wrap` (wrapping turned on, newlines preserved); `text-wrap: balance; white-space: pre` → mode **`nowrap`** (no wrapping, balance irrelevant).
- **E8:**
  ```css
  .row   { display: flex; gap: .5rem; align-items: center; }
  .name  { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .badge { flex: none; }
  .desc  { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
  @supports (line-clamp: 3) { .desc { display: block; line-clamp: 3; } }   /* only when the standard property is supported */
  ```
  (b) `scrollHeight` (181 in my test) is much greater than `clientHeight` (60): the full text is still in the DOM (accessible, searchable), but sighted users can't see it, so provide an expand control or detail view.
- **E9:** **28.56px** (= 1462/2048 × 40). Wrap: `@supports (text-box: trim-both cap alphabetic) { h1 { text-box: trim-both cap alphabetic } }`. Without support, the heading keeps its full half-leading (60px box), so spacing is slightly larger but nothing breaks.
- **E10:** (a) Increased line-height and spacing push text beyond 120px, and `overflow: hidden` clips it (content lost). (b) `min-height: 6lh` (or `min-block-size`), remove `overflow: hidden`. (c) `text-balance`, `text-pretty`, `flex items-center gap-2` + name `min-w-0 truncate` + badge `shrink-0`, `line-clamp-3`, `break-words` (that's `overflow-wrap: break-word`; for `anywhere` in v4 check whether your version has a utility, otherwise use an arbitrary property `[overflow-wrap:anywhere]`). Utility names are from my knowledge of Tailwind; verify in your version's generated CSS. (d) On `<html lang="…">`: in Next.js, the root layout (`app/layout.tsx`); in Angular, `src/index.html`; set `lang` on any fragment in a different language.
</details>

---

## 14. Active recall (without looking)

1. What three things determine a line box's height?
2. Why is `line-height: 1.5` safer than `150%`?
3. What does half-leading mean, and when is it negative?
4. What does `font` do to `line-height`?
5. Which of `overflow-wrap: break-word` and `anywhere` affects min-content, and what bug does that explain?
6. How does `word-break: break-all` differ from `overflow-wrap`?
7. Which `white-space` keyword lets trailing spaces wrap, and which makes them hang?
8. What are the two things `text-wrap` sets, and what trap does that create with `white-space`?
9. Name two limits of `text-wrap: balance`.
10. What three conditions make `text-overflow: ellipsis` show?
11. What is the standard-but-unsupported (Chrome 153) multi-line clamp property, and what is the production recipe?
12. Why does `hyphens: auto` need `lang`, and why is it not a guarantee?
13. What does `text-box: trim-both cap alphabetic` trim to?
14. What breaks when a user applies WCAG text-spacing overrides?

---

## 15. Interview preparation

**Q1. A flex row with a user's email overflows the card. Explain and fix.** The item's `min-width: auto` equals its min-content, which is the whole unbreakable string. Fix with `min-width: 0` (plus ellipsis or wrapping) or `overflow-wrap: anywhere`, which makes the item's min-content small. `break-word` alone doesn't, because it doesn't contribute to min-content.

**Q2. `line-height: 1.5` vs `150%`?** Number is inherited as a number and recomputed per element; percentage is computed once and inherited as a length.

**Q3. Why is my line taller than my text?** The strut and any inline child's line-height box are included; large inline children, inline images aligned to the baseline, or a big font on a child with an inherited number line-height can all grow it.

**Q4. `balance` vs `pretty`?** `balance` evens line lengths for few lines (headlines); `pretty` avoids short last lines and bad rag for paragraphs. Both are hints with implementation-defined limits and costs.

**Q5. Implement a multi-line truncation.** The `-webkit-box` + `-webkit-line-clamp` recipe; unprefixed `line-clamp` isn't yet reliable. Mention the full text stays in the DOM.

**Q6. How do you make text-heavy UI robust to translation and user settings?** No fixed heights, `min-*` and `lh`, wrapping rules for long strings, `lang` attributes, tests with larger text and WCAG 1.4.12 values.

**Q7. `hyphens: auto` on a long German word in a narrow column?** Requires `lang="de"` and an available dictionary; improves but doesn't guarantee. Combine with `overflow-wrap` and test.

**Q8. What does `white-space` actually do now?** Shorthand for `white-space-collapse` and `text-wrap-mode`; the keywords map to specific pairs.

---

## 16. Key takeaways

- A line box is built from inline boxes **plus the strut**, each sized by `line-height` around the font's content area (half-leading). Unitless numbers are the safe default; `%`/`em` inherit as lengths; the `font` shorthand resets `line-height`.
- `white-space` = `white-space-collapse` + `text-wrap-mode`; the old keywords are pairs of those.
- `overflow-wrap` is the **last resort**, `word-break` changes opportunities **always**, `hyphens` needs `lang`, `<wbr>`/`&shy;` are manual. `anywhere` changes **min-content**, `break-word` doesn't, which is why `anywhere` fixes flex/grid overflow.
- `text-wrap: balance | pretty` improve the choice of breaks; `balance` has a small line limit (6 in Chrome 153, measured) and doesn't shrink the box; the shorthand can undo `nowrap` depending on order.
- Single-line ellipsis = `overflow` + `nowrap` + `text-overflow`; multi-line clamp is still the `-webkit-` recipe (unprefixed isn't there yet in Chrome 153).
- `text-box` trims half-leading to cap/alphabetic edges and is now cross-browser (Firefox 154); use it as an enhancement.
- Never fix the height of text containers; test against text-spacing overrides and translations.

---

## 17. References

- CSS Text Module Level 3 (white space, `overflow-wrap`, `word-break`, `hyphens`, alignment): <https://www.w3.org/TR/css-text-3/>
- CSS Text Module Level 4 (`white-space-collapse`, `text-wrap`, `text-wrap-style`): <https://www.w3.org/TR/css-text-4/>
- CSS Inline Layout Module Level 3 (line height, `text-box`): <https://www.w3.org/TR/css-inline-3/>
- MDN: `white-space` (shorthand, keyword table): <https://developer.mozilla.org/en/CSS/white-space>
- MDN: `white-space-collapse`: <https://developer.mozilla.org/en-US/docs/Web/CSS/white-space-collapse>
- MDN: `text-wrap-mode` (Baseline 2024, newly available): <https://developer.mozilla.org/en-US/docs/Web/CSS/text-wrap-mode>
- MDN: `hyphens` (Baseline widely available since Sept 2023; `lang` requirement): <https://developer.mozilla.org/en/docs/Web/CSS/hyphens>
- MDN: `hyphenate-limit-chars` (limited availability): <https://developer.mozilla.org/docs/Web/CSS/hyphenate-limit-chars>
- WebKit Bugzilla 166485 (hyphenation with and without `lang`): <https://bugs.webkit.org/show_bug.cgi?id=166485>
- Adrian Roselli, Techniques to Break Words: <https://adrianroselli.com/2024/02/techniques-to-break-words.html>
- web.dev: New to the web platform in August 2026 (text-box Baseline newly available, Firefox 154): <https://web.dev/blog/web-platform-08-2026>
- Chrome for Developers: CSS `text-box-trim`: <https://developer.chrome.com/blog/css-text-box-trim>
- Web platform features explorer: `text-box`: <https://web-platform-dx.github.io/web-features-explorer/features/text-box>
- W3C Understanding SC 1.4.12 Text Spacing: <https://www.w3.org/WAI/WCAG21/Understanding/text-spacing.html>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 16 — Responsive Typography and Readability.*
