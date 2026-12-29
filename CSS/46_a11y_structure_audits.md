---
layout: default
title: "Lesson 46 — Hiding Content, Order, and Accessibility Audits"
---
{% raw %}

# Lesson 46 — Hiding Content, Order, and Accessibility Audits

> Module 17 — Accessibility · Lesson 2 of 2 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 45](45_a11y_visual.md) · Next: Lesson 47 — From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc *(say `next`)*

**Prerequisites:** [Lesson 45](45_a11y_visual.md) (focus indicators, forced colors, what the user can override). Builds on [Lesson 12](12_flow_and_formatting_contexts.md) (`display: none`, `visibility`, `display: contents`), [Lesson 21](21_overlays_and_top_layer.md) (modal dialogs make the rest inert), [Lesson 22](22_flexbox_model.md) and [Lesson 25](25_grid_fundamentals.md) (visual order versus DOM order, first measurements of `reading-flow`), [Lesson 39](39_generated_content_and_states.md) (`:focus-visible`) and [Lesson 42](42_aspect_ratio_scroll_snap.md) (`scroll-padding`).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-26, using Playwright, `getBoundingClientRect()`, `getComputedStyle()`, `checkVisibility()`, `elementFromPoint()`, `innerText`, `CSS.supports()` and iframes. The playground in section 7 is one page with a **self-checking console script**: it passes 30/30. It was mutation-tested with 56 deliberate breakages, and every one now fails at least one check. **Getting there found three things.** Two checks could not fail: the audit's "tiny box" branch (my 1px test link also sat at x = -1 because of a negative margin, so the off-screen branch caught it; I added a 1×1 link at x = 0) and the skip-link check, which cannot see `clip-path` at all because `getBoundingClientRect()` ignores it (it now claims only what a rectangle shows; a pixel count outside the page measures the clipping). One was a **real bug in the audit**: a tabbable element directly under a shadow root has no parent element and `getComputedStyle(null)` threw (fixed), and an exception used to leave the page at "running checks…" (a thrown error is now a failing check). Before running, I also dropped three mutations I could see were equivalent (removing `aria-hidden`, which by design changes nothing the page can measure, removing `clip-path` from a box that `overflow: hidden` already clips, and a `font-size` that was still smaller) and three list entries that were accidental no-ops. **Five mistakes of mine while probing** (four fixed in the page, one in Lesson 45): my first matrix hid the button itself instead of a wrapper (`content-visibility` on the button leaves it focusable, and `font-size: 0` or `color: transparent` on a wrapper never reaches a button, because buttons do not inherit them); a test page with one `[hidden] { display: none !important }` rule applied it to all four cases; I focused a `content-visibility: auto` subtree before reading its text, which changes what is measured; check 16 failed because `dialog.show()` closes an open `auto` popover; and Lesson 45 said I had not reproduced an obscured focus ring, which this lesson now does (section 4.7; I added a correction note to Lesson 45). **Outside the page** (real key presses, the DevTools accessibility tree, screenshots, a Chrome flag): Tab stops and Tab order, the accessibility tree, and pixel counts; the script is in section 7. **Chrome only was measured**, and no screen reader, no real find-in-page and no Firefox or Safari were tested. Support dates and WCAG wording are *Reported* from the sources in section 17, retrieved 2026-11-26.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L45)* Why is `outline: none` alone a defect, and what survives forced colors?
2. *(L12)* What does `display: none` do to layout that `visibility: hidden` does not?
3. *(L21)* What happens to the rest of the page when `showModal()` runs?
4. *(L22)* After `flex-direction: row-reverse`, what order does Tab follow without `reading-flow`?
5. *(L42)* What does `scroll-padding` change?
6. *(L39)* Which of `:focus` and `:focus-visible` matches after a mouse click on a button?

(Answers: 1. no indicator remains; a transparent outline is turned into a visible one · 2. it removes the box, so it takes no space; `visibility: hidden` keeps the space · 3. it becomes inert (not focusable or clickable) · 4. DOM order · 5. the inset of the scrollport used when scrolling an element into view (anchors, snap, and focus scrolling) · 6. `:focus` yes, `:focus-visible` no.)

---

## 1. Learning objectives

After this lesson you can:

1. Say for any hiding technique whether the content still takes space, paints, can take focus, is a Tab stop, is in `innerText` and is in the accessibility tree.
2. Choose between `display: none`, `visibility: hidden`, `hidden`, `hidden="until-found"`, `content-visibility`, `inert`, `opacity: 0` and the visually-hidden pattern, by *who should still get the content*.
3. Explain why `aria-hidden="true"` on something focusable is a defect, and how `inert` or `tabindex="-1"` repair it.
4. Build a visually-hidden utility and a skip link that is revealed on focus, and prove the reveal with a pixel count.
5. Predict focus order and the accessibility-tree order for `order`, `*-reverse`, grid placement and absolute positioning, and what `reading-flow` and `reading-order` change.
6. Keep a focused control clear of a sticky header with `scroll-padding`.
7. Run and read `a11yStructureReport()`, knowing what a DOM audit can and cannot see.

---

## 2. Context and motivation

Lesson 45 asked whether the user can *see and use* your visuals. This lesson asks the structural twin: **who can reach what.** Three questions come up in every review:

- "We hid it with CSS, why does the screen reader still read it?" (or, the opposite: "why is my label gone?")
- "The layout looks right, why is the Tab order jumping around?"
- "How do I check this without a screen reader on every build?"

Each has a measurable answer in the browser: a hit test, a `focus()` call, a Tab press, the accessibility tree. This lesson measures them, and builds a DOM audit for the part a script can see.

---

## 3. Conceptual explanation (mental model)

**Hidden is not one thing; it is five questions.** For any element ask: does it take **space**, does it **paint**, can it take **focus** (and is it a **Tab stop**), is it **findable** (`innerText`, find-in-page), and is it in the **accessibility tree**. Each CSS or HTML mechanism answers those five differently, and the bugs live in the mismatches: *invisible but focusable* (`opacity: 0`), *visible but not in the tree* (`aria-hidden="true"`), *in the tree but not focusable* (a `display: contents` button).

**Layout, focus and reading are three orders.** CSS moves *boxes*. Focus and the accessibility tree follow the *DOM*, unless a feature such as `reading-flow` says otherwise. A page can be perfect to the eye and wrong to the keyboard.

**An audit is a set of measurable contradictions.** A DOM audit cannot decide that an order "makes sense"; it can find the contradictions: a tabbable control inside `aria-hidden`, a focused control that is still one pixel, a `hidden` element that is shown, boxes laid out in the opposite order from the DOM.

---

## 4. Technical explanation

### 4.1 The hiding matrix (checks 1–16, plus outside-the-page columns)

One button inside a wrapper, with the technique applied to the **wrapper**. "In tree" and "Tab" were measured outside the page (the DevTools accessibility tree and real Tab presses, section 7).

| Technique on the wrapper | Space | Paints | `focus()` | Tab stop | `innerText` | In tree | Checks |
|---|---|---|---|---|---|---|---|
| none (baseline) | yes | yes | yes | yes | yes | yes | 1 |
| `display: none`, `hidden`, closed popover or dialog | **none** (0 × 0) | no | no | no | no | no | 2, 16 |
| `visibility: hidden` | kept | no | no | no | no | no | 3 |
| the same, with `visibility: visible` on the child | kept | the child | yes | yes | yes | yes | 4 |
| `opacity: 0` | kept | no | **yes** | **yes** | yes | **yes** | 5 |
| visually-hidden pattern (4.3) | none (1 × 1, out of flow) | no | **yes** | **yes** | yes | **yes** | 6 |
| `left: -9999px` | none (out of flow) | off-screen | yes | yes | yes | yes | 7 |
| `content-visibility: hidden` | box kept, height 0 (or the intrinsic size) | no | no | no | no | no | 8 |
| `hidden="until-found"` | block, height 0 | no | no | no | no | no | 9 |
| `inert` | kept | yes | **no** | no | yes | **no** | 10 |
| `aria-hidden="true"` | kept | yes | **yes** | **yes** | yes | **no** | 11 |
| `color: transparent`, `font-size: 0` | kept | the text no; the button box still paints | yes | yes | yes | yes | 12 |
| closed `<details>` (contents) | skipped | no | no | no | no | no | 15 |

Things the table does not say by itself:

- **`checkVisibility()` is a different question again.** With no options, a `visibility: hidden` or `opacity: 0` element reports `true`; asking for `{ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true }` makes both `false` (checks 3 and 5). A `display: none` or `content-visibility: hidden` ancestor makes it `false` either way.
- **`opacity: 0` stays hit-testable** (`elementFromPoint` still returns it), so it can be clicked and focused while invisible (check 5). The visually-hidden pattern is *not* hit-testable (check 6).
- **`visibility: visible` on a descendant brings it back** inside a `visibility: hidden` parent, with focus, hit testing and tree presence (check 4 and the outside probe). `display: none` has no such escape hatch.
- **`inert` keeps the content rendered and searchable by `innerText`**, but removes it from focus, hit testing and the accessibility tree (check 10). It is "present but switched off".
- **`aria-hidden="true"` changes nothing the page can measure** (check 11): same space, same focus, same hit test. Only the accessibility tree changed, so the button is **absent from the tree and still a Tab stop**. That mismatch is the single most common structural defect (section 10).
- **A `display: contents` button has no box and cannot take focus** (check 13), although the DevTools tree still lists it as a button (outside the page). The control is announced and cannot be reached.
- **Hidden text can still name something.** A button with `aria-labelledby` pointing at a `display: none` span, and another pointing at a `visibility: hidden` span, both got the span's text as their accessible name (outside the page). The name computation reads hidden text when it is referenced; plain hidden text elsewhere is not read.
- **`content-visibility: auto` off-screen** has a box of its intrinsic size (100 in the probe), its contents are *not* in `innerText`, `checkVisibility({ contentVisibilityAuto: true })` is `false`, yet programmatic `focus()` works (check 14). In the DevTools tree it was **absent in the default state and present when Chrome was started with `--force-renderer-accessibility`** (outside the page). MDN says the off-screen content stays in the accessibility tree and a 2021 CSSWG discussion says assistive technology forces the styles to be computed; both are Reported and match the second state, not the first. I cannot tell which state a real screen reader triggers, so treat tree presence for `auto` as **unresolved**. Reported by web.dev: `display: none` and `visibility: hidden` styles on landmarks are not applied until the content is near the viewport, so such landmarks can appear in the tree; add `aria-hidden` there.

Also measured: a closed `<details>` hides its contents from focus and `innerText` and opening it restores both (check 15), and a closed popover and a closed dialog are `display: none` from the UA stylesheet and become focusable after `showPopover()` or `show()` (check 16; Lesson 21).

### 4.2 `hidden` is only a UA default (check 17)

`hidden` is `display: none` **from the user-agent stylesheet**, so any author `display` value beats it: `display: flex` and `display: block` both showed the element, and `[hidden] { display: none !important }` restored it. MDN says the same (Reported). The `!important` repair is the usual reset; an audit flag (`hiddenButShown`) finds the contradiction. `hidden="until-found"` is different: it computes `display: block` and `content-visibility: hidden` (check 9) and is excluded from that flag.

### 4.3 The visually-hidden pattern and the skip link (checks 6, 23)

```css
.visually-hidden {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}
```

Measured (check 6): a 1 × 1 box, out of flow (takes no space), still focusable, in `innerText` and in the tree, not hit-testable. Why each declaration: `position: absolute` removes the space; `overflow: hidden` plus `clip-path` hide the paint; `white-space: nowrap` is Reported (CSS-Tricks) to stop a multi-word label being read as one run-together word ("Welcome back home" as "Welcomebackhome"); I did not test with a screen reader. The WCAG technique C7 (Reported) notes that `display: none` and `visibility: hidden` can hide text from assistive technology as well as from the screen, which is why this pattern exists.

**A focusable visually-hidden control needs a reveal.** A skip link stays 1 × 1 when focused unless a `:focus` rule undoes the clipping (check 23, which sees the rectangle only). The pixel probe (outside the page, section 7) shows the difference: with no reveal, focusing the link changed **0** pixels; with `.visually-hidden:focus { position: static; width: auto; height: auto; margin: 0; overflow: visible; clip-path: none }` it changed **1,362**. The ring is clipped along with the box. Two equivalent shapes: a `:focus` override (above) or a `:not(:focus)` guard around the whole pattern.

Do not use `hidden="until-found"` as a replacement for screen-reader-only text: it is not in the tree until revealed (checks 9, outside probe) and a Chrome guide (Reported) says not to.

### 4.4 `inert` and `interactivity` (checks 10, 18, 19)

`inert` removes the subtree from focus, hit testing, text selection and find (Reported by MDN; I measured focus, hit testing and tree presence for the attribute, and selection text for the CSS property only). In Chrome 153 the attribute is implemented through the CSS property `interactivity`:

| Case | `focus()` | computed `interactivity` |
|---|---|---|
| plain button | yes | `auto` |
| inside `<div inert>` | no | `inert` |
| `interactivity: inert` on the button | no | `inert` |
| child with `interactivity: auto` inside `interactivity: inert` | no | `auto` |
| child with `interactivity: auto` inside `<div inert>` | no | `auto` |
| `<button inert style="interactivity: auto">` | no | **`inert`** |

So in Chrome 153 **a child cannot opt back out of an inert ancestor, with the attribute or with the property**, and the inline declaration on the element that has the attribute lost, which I did not investigate further (it is unexplained: an inline declaration should beat a UA rule). The sources disagree: MDN says CSS cannot override HTML inertness, while the Chrome "Intent to Ship" text and notes about Mozilla's tests describe an escape through `interactivity`. The measurement agrees with MDN for this build and says nothing about other versions. A modal dialog makes the rest of the page unfocusable (measured: the outside button could not take focus; Lesson 21). `CSS.supports('interactivity', 'inert')` is true (check 19); caniuse (Reported) lists Chrome 135 and later and no Firefox or Safari, and MDN labels the property Limited availability and experimental. The HTML `inert` attribute is a different support story: MDN labels it Baseline Widely available (since April 2023, Reported).

### 4.5 `content-visibility`, `hidden="until-found"` and find (checks 8, 9, 14)

- `content-visibility: hidden` on a wrapper keeps the box (full width; height 0, or the `contain-intrinsic-size` you give: 100 in the probe) and skips its contents: no focus, no `innerText` (check 8). The tree and Tab columns agree (outside).
- `hidden="until-found"` computes `display: block; content-visibility: hidden`: no height, not focusable, not in `innerText` (check 9), not in the tree, not a Tab stop. Its purpose is find-in-page and fragment navigation: Reported: MDN lists fire `beforematch` on the element, remove the attribute, then scroll, while the 2022 Intent to Ship text says remove and fire; the order is not measured here. **I did not measure that reveal**: `window.find()` returned `true` but fired no `beforematch` and left the attribute, so it is not evidence about the real find UI.
- `content-visibility: auto` is a rendering optimisation, not a hiding technique (Lesson 51 measures cost): see 4.1 for its tree status. Pair it with `contain-intrinsic-size` (the box measured 100 tall).

### 4.6 Focus order versus visual order (checks 20, 21; outside-the-page Tab probe)

**Layout moves boxes, not DOM nodes** (check 20). Counting pairs of links that appear in the opposite order from the DOM: plain flex **0**, `row-reverse` **3**, `order: -1` on the last of three **2**, a grid with two items placed explicitly **4**, one link absolutely positioned to the far right **2**. The DOM order never changed.

Real Tab presses and the DevTools accessibility tree (links L1, L2, L3 in the DOM unless noted):

| Case | Visual order | Tab order | Tree order of the links |
|---|---|---|---|
| `row-reverse` | 3 2 1 | 1 2 3 | 1 2 3 |
| + `reading-flow: flex-visual` | 3 2 1 | **3 2 1** | **3 2 1** |
| + `reading-flow: flex-flow` | 3 2 1 | 1 2 3 | 1 2 3 |
| `order: -1` on 3 | 3 1 2 | 1 2 3 | 1 2 3 |
| + `reading-flow: flex-visual` | 3 1 2 | **3 1 2** | **3 1 2** |
| grid, L1 at column 3 row 1 and L2 at column 1 row 2 (6 links) | 3 4 1 2 5 6 | 1 2 3 4 5 6 | 1 2 3 4 5 6 |
| + `reading-flow: grid-rows` | | **3 4 1 2 5 6** | same |
| + `reading-flow: grid-columns` | | **3 2 4 5 1 6** | same |
| + `reading-flow: grid-order` | | 1 2 3 4 5 6 | 1 2 3 4 5 6 |
| `reading-flow: source-order`, `reading-order` 3 on L1, 1 on L3 (L2 default) | 1 2 3 | **2 3 1** | **2 3 1** |
| `tabindex="2"` on L3 | 1 2 3 | **3 1 2** | 1 2 3 |

What this adds to Lessons 22 and 25 (which measured Tab order only):

- **The accessibility tree order follows `reading-flow`** (new here: read through the DevTools protocol), so the feature changes what a screen reader meets, not only Tab.
- **`reading-flow` changes neither the DOM nor the geometry** (check 21: inversions stay 3, the DOM is still L1 L2 L3, only the computed value changed). So a geometry audit cannot confirm it fixed anything; the audit counts such containers as "needs a manual Tab check" (check 28).
- `flex-flow` follows the flow direction, so a `row-reverse` row stays 1 2 3 while `order` is honoured (the `order: -1` case with `flex-flow` gave 3 1 2, not tabulated). `grid-order` follows only the `order` property and ignores explicit placement (with `order: -1` on the sixth grid item it gave 6 1 2 3 4 5). `reading-order` is a number, lower first, **default 0**, and needs `reading-flow: source-order` on the container to take effect (without it the values did nothing: 1 2 3).
- `reading-flow` orders the container's *children*; the links inside a child follow their child (in a `row-reverse` row of three two-link items with `flex-visual`: 3a 3b 2a 2b 1a 1b).
- **A positive `tabindex` changes Tab but not the tree order** (3 1 2 against 1 2 3), the worst of both: avoid it.
- Not measured: arrow-key movement (radios, selects). Reported: a CSSWG issue (March 2025) says `reading-flow` did not affect arrow-key navigation in a Canary build; check before relying on it. `CSS.supports('reading-order-items', …)` is **false** in 153: an older name that appears in an earlier Chrome blog post is not recognised.
- WCAG 2.4.3 Focus Order (Level A, Reported): order must preserve meaning and operability; it **does not require** the visual order, but the guidance says to keep them aligned, and a visual reordering that impedes meaning is a failure. Technique C27 is "make the DOM order match the visual order": fix the DOM first, use `reading-flow` where the layout truly must differ and the support suits your audience.

### 4.7 Focus under sticky UI (check 22; outside-the-page Tab probe)

Lesson 45 said an obscured case was not reproduced. It is reproducible once the target is *already inside the scrollport* but under the header when focus arrives: the browser sees it on-screen and does not scroll. With a 60px sticky header and the target 14px from the top of the viewport, `focus()` left it at **14px** and a hit test at its centre returned the **header**. With `html { scroll-padding-top: 60px }` the same `focus()` scrolled the target clear (to 268px in a 500px-high window) and the hit test returned the button. A real Tab press from the control before it gave the same two results. WCAG 2.4.11 (AA) and the failure F110 for a sticky header or footer completely hiding the focused item are Reported; the Understanding page lists scroll padding as a way to pass. Tabbing *backwards* against a sticky footer is the mirror case and was not measured.

### 4.8 The audit: `a11yStructureReport(root)` (checks 24–30)

It tries `focus()` on every candidate, so it sees what *the browser* will do rather than what the CSS says. It reports seven counts:

| Count | Meaning | Check |
|---|---|---|
| `ariaHiddenTabbable` | focusable, tabbable controls inside `aria-hidden="true"` | 25 |
| `invisibleFocus` | tabbable, but after focusing it is ≤ 2px wide or tall, `opacity: 0`, or off-screen | 26 |
| `positiveTabindex` | `tabindex` greater than 0 | 27 |
| `orderInversions` | pairs, among siblings, in the opposite order from the DOM (left to right, top to bottom) | 28 |
| `orderNeedsManualCheck` | the same inside a container with `reading-flow` other than `normal` | 28 |
| `hiddenButShown` | `[hidden]` (not until-found) whose `display` is not `none` | 29 |
| `displayContentsControl` | a native control with `display: contents` | 30 |

The clean page (check 24: a skip link with a reveal rule, an ordinary flex row, `hidden` and until-found regions, `aria-hidden` on non-focusable things, an icon svg, a closed `<details>`, an inert region with `aria-hidden`) reports all zeros. The repairs verified in the checks: `tabindex="-1"` or `inert` for `aria-hidden` (25), a `:focus` rule that reveals (26), `!important` on `[hidden]` (29).

**What it cannot see:** real Tab order (it never presses Tab), the accessibility tree, contrast, whether an order "makes sense", styles added later by script, anything inside closed shadow roots, right-to-left or vertical writing (the inversion count assumes left to right and top to bottom, with a 5px row tolerance), and tabbable elements nested deeper than their siblings are compared only with siblings that share their parent.

### 4.9 Support (Reported, retrieved 2026-11-26)

| Feature | Status |
|---|---|
| `reading-flow`, `reading-order` | MDN: Limited availability, experimental. Chrome's post: available from Chrome 137. Chrome 153 accepts every value (check 19). Firefox and Safari: not in the data retrieved |
| `interactivity` | MDN: Limited availability, experimental. caniuse: Chrome 135 and later only; Firefox and Safari not supported |
| HTML `inert` | MDN: Baseline Widely available since April 2023 |
| `hidden="until-found"` | **conflict:** MDN's `beforematch` page: Baseline 2025, newly available since December 2025; the web-features explorer: Limited availability; caniuse: Chrome and Edge supported, Firefox and Safari partial |
| `content-visibility` | web.dev: Chrome 85, Edge 85, Firefox 125, Safari 18 (older copy); MDN item flagged "some parts may vary" |
| `checkVisibility()` options | measured in Chrome 153; support not researched |

### 4.10 Source classification

| Claim | Class | Basis |
|---|---|---|
| Space, paint, focus, `innerText`, hit testing per technique | Standard behaviour of the properties and attributes | measured in the page (checks 1–16) |
| Accessibility-tree presence and Tab stops | Implementation behaviour | **outside the page**: DevTools protocol tree and real Tab presses; not a screen reader |
| `content-visibility: auto` tree presence | **Unresolved** | differs by accessibility state in Chrome; MDN and CSSWG text disagree with the default state |
| `[hidden]` as UA `display: none` | Standard (HTML) | measured (check 17) |
| `inert` via `interactivity`, no escape | Implementation behaviour, Chrome 153 | measured; sources conflict |
| `reading-flow` and `reading-order` results | Newer standard (CSS Display 4), Chrome-measured | Tab order and tree order measured outside the page |
| Arrow-key behaviour of `reading-flow` | **Not measured** | Reported only |
| WCAG 2.4.3, 2.4.11, F110, C27, C7 wording | **Reported** | W3C pages |
| `window.find()`, find-in-page reveal, `beforematch` | **Not measured** | |
| Screen-reader announcements, `white-space: nowrap` rationale | **Not measured** | Reported |
| Support dates and conflicts | **Reported** | MDN, caniuse, explorer, Chrome posts |
| Firefox and Safari behaviour | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. Screen-reader-only text (and a skip link that shows itself on focus) */
.visually-hidden:not(:focus):not(:active) {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}

/* 2. [hidden] that stays hidden even when a component sets display */
[hidden]:not([hidden="until-found"]) { display: none !important; }

/* 3. Off-canvas menu: closed = not focusable, not in the tree, still animatable */
.menu { transition: transform .2s, visibility 0s .2s; transform: translateX(-100%); visibility: hidden; }
.menu.open { transform: none; visibility: visible; transition-delay: 0s; }

/* 4. Switch a region off without hiding it (the markup does the work) */
/*   <section inert>…</section>   or   section { interactivity: inert }  (Chrome 135+ only) */

/* 5. Sticky header: keep focus clear of it */
html { scroll-padding-top: 4rem; }          /* equal to the header height */

/* 6. Order that must differ from the DOM: opt in, with a fallback elsewhere */
.toolbar { display: flex; flex-direction: row-reverse; }
@supports (reading-flow: flex-visual) { .toolbar { reading-flow: flex-visual; } }

/* 7. Skipped rendering with a stable box */
.card { content-visibility: auto; contain-intrinsic-size: auto 12rem; }
```

```html
<!-- never: tabbable controls hidden from the tree -->
<div aria-hidden="true"><button>Close</button></div>
<!-- instead: remove it from both, or make it inert -->
<div hidden><button>Close</button></div>
<div inert aria-hidden="true"><button>Close</button></div>
<!-- icon-only button: the name is text, the icon is decoration -->
<button><svg aria-hidden="true" width="16" height="16"></svg><span class="visually-hidden">Close</span></button>
```

---

## 6. Step-by-step behavior: a keyboard user tabs through `.toolbar { display: flex; flex-direction: row-reverse }` with links 1, 2, 3 in the DOM

1. Layout lays the flex line out from the right: link 1 at the right edge, link 3 at the left. The eye reads 3, 2, 1.
2. Tab starts at the document and moves to the first tabbable element in **DOM** order: link 1, the rightmost.
3. The next Tab goes to link 2, then link 3: focus moves **right to left**, the reverse of the reading direction, and the accessibility tree lists the links 1, 2, 3.
4. The audit sees the contradiction: three inversions and, with no `reading-flow`, `orderInversions: 3`.
5. With `reading-flow: flex-visual` on the container (Chrome 137 and later), Tab and the tree order both become 3, 2, 1, the DOM and the geometry are untouched, and the audit moves the three to `orderNeedsManualCheck`.
6. Other browsers ignore the declaration: the order stays 1, 2, 3. Fixing the DOM order is the only fix that works everywhere.

---

## 7. Visual demonstration: the playground, the Tab and tree probe, and the audit

Save as `hiding-order-audit-playground.html` and open it. It prints PASS/FAIL per check and `30 / 30` at the end. Scenes are in shadow roots and iframes. The audit is exposed as `a11yStructureReport(root)`, so you can run it on your own page in the console with `a11yStructureReport(document)`.

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L46 hiding, order and audit playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  *, *::before, *::after { box-sizing: border-box; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p>Playground: every check builds a scene in a shadow root or an iframe, measures it, and removes it.</p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647"></div>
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
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;width:600px;font:16px Arial'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  // An iframe in standards mode (a real scrolling document); fn gets its window and document.
  const frame = (w, html, fn, h = 400) => new Promise((res) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0`;
    f.srcdoc = `<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}</style>${html}`;
    f.onload = async () => { const out = await fn(f.contentWindow, f.contentDocument); f.remove(); res(out); }; lab.append(f); });

  // Can the element take focus right now? (tries it, restores)
  const foc = (root, el) => { el.focus({ preventScroll: true }); const ok = root.activeElement === el; el.blur(); return ok; };
  // Does a hit test at the element's centre return the element itself? null = no box.
  const hitIs = (root, el) => { const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return null; return root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el; };

  // One wrapper (#w) around one button (#t), between two ordinary blocks. Read everything BEFORE focusing:
  // focusing a content-visibility:auto subtree makes it relevant and changes what is measured.
  const probe = (wcss, wattr = '', extra = '') => scene(`button{font:inherit;color:inherit}${extra}#w{${wcss}}`,
    `<div id=r><div>before</div><div id=w ${wattr}><button id=t>TOK</button></div><div>after</div></div>`, (r, g) => {
      const t = g('t'), w = g('w'), wr = w.getBoundingClientRect(), tr = t.getBoundingClientRect();
      const o = { space: R(g('r').getBoundingClientRect().height, 1), ww: R(wr.width, 1), wh: R(wr.height, 1), bw: R(tr.width, 1), bh: R(tr.height, 1), x: R(tr.x, 0),
        text: g('r').innerText.includes('TOK'), cv: t.checkVisibility(),
        cvAll: t.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true }),
        hit: hitIs(r, t), disp: getComputedStyle(w).display, cvis: getComputedStyle(w).contentVisibility, color: getComputedStyle(t).color };
      o.focus = foc(r, t); return o; });
  const P = probe('');
  const noWrapper = R(P.space - P.wh, 1); // what the row would measure with no wrapper in flow

  // ---- audit over a live DOM (document or shadow root) ----
  const FOC = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]';
  const inversions = (els) => { // pairs in DOM order that the layout shows in the opposite order (left-to-right, top-to-bottom)
    const rs = els.map((e) => e.getBoundingClientRect()); let n = 0;
    const before = (a, b) => a.top < b.top - 5 || (Math.abs(a.top - b.top) <= 5 && a.left < b.left);
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (before(rs[j], rs[i])) n++;
    return n; };
  const a11yStructureReport = (root) => {
    const out = { ariaHiddenTabbable: 0, invisibleFocus: 0, positiveTabindex: 0, hiddenButShown: 0, displayContentsControl: 0, orderInversions: 0, orderNeedsManualCheck: 0 };
    const tabbable = [];
    for (const e of root.querySelectorAll(FOC)) {
      if (e.tabIndex > 0) out.positiveTabindex++;
      e.focus({ preventScroll: true });
      if (root.activeElement === e && e.tabIndex >= 0) {
        tabbable.push(e);
        if (e.closest('[aria-hidden="true"]')) out.ariaHiddenTabbable++;
        const r = e.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2 || getComputedStyle(e).opacity === '0' || r.right <= 0 || r.bottom <= 0) out.invisibleFocus++;
      }
      e.blur();
    }
    for (const e of root.querySelectorAll('[hidden]')) if (e.getAttribute('hidden') !== 'until-found' && getComputedStyle(e).display !== 'none') out.hiddenButShown++;
    for (const e of root.querySelectorAll('button,a[href],input,select,textarea,summary')) if (getComputedStyle(e).display === 'contents') out.displayContentsControl++;
    const groups = new Map();
    for (const e of tabbable) groups.set(e.parentElement, [...(groups.get(e.parentElement) || []), e]);
    for (const [p, items] of groups) { const n = inversions(items); if (n) { if (!p || getComputedStyle(p).readingFlow === 'normal') out.orderInversions += n; else out.orderNeedsManualCheck += n; } }
    return out;
  };
  window.a11yStructureReport = a11yStructureReport;
  const audit = (css, html) => scene(`button{font:inherit}a{display:inline-block;width:60px;height:30px;border:1px solid}${css}`, html, (r) => a11yStructureReport(r));

  (async () => { try {
    // ---- 1 the hiding matrix, measured in the page ----
    check('1 baseline: the wrapped button is rendered, focusable, in innerText, visible to checkVisibility and hit-testable',
      P.focus && P.text && P.cv && P.cvAll && P.hit === true && P.bh > 0 && P.wh > 0 && P.space > noWrapper, { space: P.space, wh: P.wh });
    const D = probe('display:none');
    check('2 display:none: no box at all, no space, not focusable, not in innerText, checkVisibility false',
      D.ww === 0 && D.wh === 0 && D.bw === 0 && D.space === noWrapper && !D.focus && !D.text && !D.cv && D.hit === null, D);
    const V = probe('visibility:hidden'), Vc = probe('visibility:hidden', '', '#t{visibility:visible}');
    check('3 visibility:hidden: keeps its space, not focusable, not in innerText; checkVisibility() says true unless visibilityProperty is asked',
      V.space === P.space && !V.focus && !V.text && V.cv === true && V.cvAll === false, V);
    check('4 a visibility:visible child of a visibility:hidden parent comes back: focusable, hit-testable, in innerText',
      Vc.space === P.space && Vc.focus && Vc.hit === true && Vc.text, Vc);
    const O = probe('opacity:0');
    check('5 opacity:0: keeps its space, still focusable, still in innerText, still hit-testable; only checkVisibility({opacityProperty}) notices',
      O.space === P.space && O.focus && O.text && O.hit === true && O.cv === true && O.cvAll === false, O);
    const VH = probe('position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap');
    check('6 the visually-hidden pattern: a 1x1 box out of flow (no space), still focusable and in innerText, but not hit-testable',
      VH.ww === 1 && VH.wh === 1 && VH.space === noWrapper && VH.focus && VH.text && VH.cvAll && VH.hit === false, VH);
    const OFF = probe('position:absolute;left:-9999px');
    check('7 left:-9999px: out of flow, rendered far off-screen, focusable and in innerText',
      OFF.x <= -9000 && OFF.space === noWrapper && OFF.focus && OFF.text, OFF);
    const CH = probe('content-visibility:hidden'), CHi = probe('content-visibility:hidden;contain-intrinsic-size:auto 100px');
    check('8 content-visibility:hidden on a wrapper: the box stays (full width, height 0 or the intrinsic size) but the contents are not focusable or in innerText',
      CH.ww > 0 && CH.wh === 0 && CHi.wh === 100 && !CH.focus && !CH.text && !CH.cv, { CH, CHi });
    const UF = probe('', 'hidden="until-found"');
    check('9 hidden="until-found" computes display:block and content-visibility:hidden: no height, not focusable, not in innerText',
      UF.disp === 'block' && UF.cvis === 'hidden' && UF.wh === 0 && !UF.focus && !UF.text, UF);
    const IN = probe('', 'inert');
    check('10 inert: still rendered (same space, in innerText) but not focusable and not hit-testable',
      IN.space === P.space && IN.text && !IN.focus && IN.hit === false, IN);
    const AH = probe('', 'aria-hidden="true"');
    check('11 aria-hidden="true" changes nothing the page can measure here: same space, focusable, hit-testable (the accessibility tree is read outside the page)',
      AH.space === P.space && AH.focus && AH.hit === true && AH.text, AH);
    const T = probe('color:transparent'), F = probe('font-size:0');
    check('12 transparent text and font-size:0 are paint tricks: the control is still focusable, in innerText and counted visible',
      T.color === 'rgba(0, 0, 0, 0)' && T.focus && T.text && T.cvAll && F.focus && F.text && F.cvAll && F.bh < P.bh, { T, F });
    const DC = scene('button{font:inherit}', '<div id=r><button id=t style="display:contents">TOK</button></div>', (r, g) => ({ focus: foc(r, g('t')), w: g('t').getBoundingClientRect().width, text: g('r').innerText.includes('TOK') }));
    check('13 a button with display:contents has no box and cannot take focus, though its text is still in innerText', !DC.focus && DC.w === 0 && DC.text, DC);
    const CA = scene('button{font:inherit}', '<div id=r><div style="height:3000px"></div><div id=w style="content-visibility:auto;contain-intrinsic-size:auto 100px"><button id=t>TOK</button></div></div>', (r, g) => {
      const t = g('t'), o = { text: g('r').innerText.includes('TOK'), cv: t.checkVisibility(), cvAuto: t.checkVisibility({ contentVisibilityAuto: true }), wh: g('w').getBoundingClientRect().height };
      o.focus = foc(r, t); return o; });
    check('14 content-visibility:auto off-screen: contents skipped (not in innerText, checkVisibility({contentVisibilityAuto}) false, box = intrinsic size) yet programmatic focus() works',
      !CA.text && CA.cv === true && CA.cvAuto === false && CA.wh === 100 && CA.focus, CA);
    const DT = scene('button{font:inherit}', '<div id=r><details id=w><summary>s</summary><button id=t>TOK</button></details></div>', (r, g) => {
      const w = g('w'), t = g('t'), shut = { focus: foc(r, t), text: g('r').innerText.includes('TOK') }; w.open = true; return { shut, open: { focus: foc(r, t), text: g('r').innerText.includes('TOK') } }; });
    check('15 closed <details>: the contents are not focusable and not in innerText; open it and both become true', eq(DT, { shut: { focus: false, text: false }, open: { focus: true, text: true } }), DT);
    const PD = scene('button{font:inherit}', '<div id=p popover><button id=t1>x</button></div><dialog id=d><button id=t2>y</button></dialog>', (r, g) => {
      const o = { pBox: g('p').getBoundingClientRect().width, pFocus: foc(r, g('t1')), dBox: g('d').getBoundingClientRect().width, dFocus: foc(r, g('t2')) };
      g('p').showPopover(); o.pOpen = foc(r, g('t1')); g('p').hidePopover(); g('d').show(); o.dOpen = foc(r, g('t2')); g('d').close(); return o; });
    check('16 a closed popover and a closed dialog are display:none from the UA stylesheet: no box, not focusable; showPopover()/show() fixes that',
      PD.pBox === 0 && !PD.pFocus && PD.dBox === 0 && !PD.dFocus && PD.pOpen && PD.dOpen, PD);

    // ---- 2 the hidden attribute is a weak default ----
    const hid = (css) => scene(css, '<div id=w hidden>x</div>', (r, g) => getComputedStyle(g('w')).display);
    const hd = [hid(''), hid('#w{display:flex}'), hid('#w{display:block}'), hid('[hidden]{display:none!important}#w{display:flex}')];
    check('17 [hidden] is display:none only from the UA sheet: any author display value beats it, !important on [hidden] restores it', eq(hd, ['none', 'flex', 'block', 'none']), hd);

    // ---- 3 inert and interactivity ----
    const inter = (html) => scene('button{font:inherit}', html, (r, g) => ({ focus: foc(r, g('t')), cs: getComputedStyle(g('t')).interactivity }));
    const it = [inter('<button id=t>x</button>'), inter('<div inert><button id=t>x</button></div>'), inter('<button id=t style="interactivity:inert">x</button>'),
      inter('<div style="interactivity:inert"><button id=t style="interactivity:auto">x</button></div>'), inter('<div inert><button id=t style="interactivity:auto">x</button></div>'), inter('<button id=t inert style="interactivity:auto">x</button>')];
    check('18 interactivity:inert behaves like the inert attribute, which computes to interactivity:inert; a child (or the element itself) saying auto does not escape in Chrome 153',
      eq(it.map((x) => x.focus), [true, false, false, false, false, false]) && eq(it.map((x) => x.cs), ['auto', 'inert', 'inert', 'auto', 'auto', 'inert']), it);
    const sup = ['flex-visual', 'flex-flow', 'grid-rows', 'grid-columns', 'grid-order', 'source-order', 'normal'].map((v) => CSS.supports('reading-flow', v));
    check('19 reading-flow accepts normal, flex-visual, flex-flow, grid-rows, grid-columns, grid-order, source-order; reading-order is a number; the old reading-order-items is gone',
      sup.every(Boolean) && !CSS.supports('reading-flow', 'bogus') && CSS.supports('reading-order', '2') && !CSS.supports('reading-order-items', 'flex-flow') && CSS.supports('interactivity', 'inert'), sup);

    // ---- 4 order: layout moves boxes, not the DOM ----
    const links = (n, tweak = {}) => Array.from({ length: n }, (_, i) => `<a href="#" id=L${i + 1} ${tweak[i + 1] || ''}>${i + 1}</a>`).join('');
    const css = 'a{display:inline-block;width:60px;height:30px;border:1px solid}.g{display:grid;grid-template-columns:repeat(3,70px)}';
    const ord = (wrapStyle, tweak, n = 3, cls = '') => scene(css, `<div id=c class="${cls}" style="${wrapStyle}">${links(n, tweak)}</div>`, (r, g) => {
      const els = [...r.querySelectorAll('#c a')]; return { inv: inversions(els), dom: els.map((e) => e.id).join(' '), rf: getComputedStyle(g('c')).readingFlow }; });
    const o = [ord('display:flex'), ord('display:flex;flex-direction:row-reverse'), ord('display:flex', { 3: 'style="order:-1"' }),
      ord('', { 1: 'style="grid-column:3;grid-row:1"', 2: 'style="grid-column:1;grid-row:2"' }, 6, 'g'), ord('position:relative', { 1: 'style="position:absolute;left:400px"' })];
    check('20 an inversion count over the boxes: 0 for source order, 3 for row-reverse, 2 for order:-1 on the last of three, 4 for the grid-placed case, 2 for absolute positioning; the DOM order never changes',
      eq(o.map((x) => x.inv), [0, 3, 2, 4, 2]) && o.every((x) => x.dom.startsWith('L1 L2 L3')), o);
    const rf = ord('display:flex;flex-direction:row-reverse;reading-flow:flex-visual');
    check('21 reading-flow:flex-visual leaves boxes and DOM exactly where they were (inversions still 3) and only changes the computed reading-flow', rf.inv === 3 && rf.dom === 'L1 L2 L3' && rf.rf === 'flex-visual' && o[1].rf === 'normal', rf);

    // ---- 5 focus obscured by a sticky header ----
    const sticky = (sp) => frame(800, `<style>html{scroll-padding-top:${sp}}header{position:sticky;top:0;height:60px;background:#ccc}</style><header>head</header><button id=first>first</button><div style="height:1000px"></div><button id=t>target</button><div style="height:1500px"></div>`, (w, d) => {
      const t = d.getElementById('t'); w.scrollTo(0, t.offsetTop - 14); const before = R(t.getBoundingClientRect().top, 0); t.focus();
      const r = t.getBoundingClientRect(); const hit = d.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { before, after: R(r.top, 0), hit: hit.id || hit.tagName }; });
    const s0 = await sticky('0'), s1 = await sticky('60px');
    check('22 focus() on a control under a sticky header: no scroll, the header is what a hit test finds; scroll-padding-top equal to the header height scrolls it clear',
      s0.before === 14 && s0.after === 14 && s0.hit === 'HEADER' && s1.before === 14 && s1.after >= 60 && s1.hit === 't', { s0, s1 });

    // ---- 6 the skip link ----
    const skip = (extra) => scene(`.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}${extra}`, '<a id=t class=vh href="#m">Skip to content</a>', (r, g) => {
      const t = g('t'), b = t.getBoundingClientRect(); t.focus({ preventScroll: true }); const a = t.getBoundingClientRect(); t.blur(); return [R(b.width, 0), a.width > 50 && a.height > 10]; });
    const sk = [skip(''), skip('.vh:focus{position:static;width:auto;height:auto;margin:0;overflow:visible;clip-path:none}')];
    check('23 a skip link that is visually hidden stays 1x1 when focused; adding a :focus rule that undoes the clipping makes it a real box', eq(sk, [[1, false], [1, true]]), sk);

    // ---- 7 the audit ----
    const clean = audit('.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%)}.vh:focus{position:static;width:auto;height:auto;margin:0;overflow:visible;clip-path:none}',
      '<a class=vh href="#m">Skip</a><div style="display:flex"><a href="#a">a</a><a href="#b">b</a><a href="#c">c</a></div><button>ok</button><div hidden><button>nope</button></div><div hidden="until-found"><button>found</button></div><div style="display:none" aria-hidden="true"><button>no</button></div><button><svg aria-hidden="true" width=8 height=8></svg>icon</button><details><summary>s</summary><a href="#d">d</a></details><div inert aria-hidden="true"><button>x</button></div>');
    check('24 audit: a page with a revealed skip link, ordinary flex order, hidden and until-found regions, aria-hidden on things that cannot take focus, an icon svg and a closed details reports all zeros',
      Object.values(clean).every((v) => v === 0), clean);
    const ah = [audit('', '<div aria-hidden="true"><button>a</button><a href="#x">b</a></div>'), audit('', '<div aria-hidden="true"><button tabindex="-1">a</button><a href="#x" tabindex="-1">b</a></div>'), audit('', '<div aria-hidden="true" inert><button>a</button><a href="#x">b</a></div>')].map((x) => x.ariaHiddenTabbable);
    check('25 audit: aria-hidden around two tabbable controls is 2; tabindex="-1" on both, or inert on the wrapper, is 0', eq(ah, [2, 0, 0]), ah);
    const vf = ['.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%)}', '.vh{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%)}.vh:focus{position:static;width:auto;height:auto;margin:0;overflow:visible;clip-path:none}',
      '.z{opacity:0}', '.z{opacity:0}.z:focus{opacity:1}', '.off{position:absolute;left:-9999px}', '.off{position:absolute;left:-9999px}.off:focus{left:0}',
      '.t1{display:block;width:1px;height:1px;border:0;overflow:hidden}', '.t1{display:block;width:1px;height:1px;border:0;overflow:hidden}.t1:focus{width:auto;height:auto;border:1px solid}'];
    const vh = [audit(vf[0], '<a class=vh href="#m">s</a>'), audit(vf[1], '<a class=vh href="#m">s</a>'), audit(vf[2], '<a class=z href="#m">s</a>'), audit(vf[3], '<a class=z href="#m">s</a>'), audit(vf[4], '<a class=off href="#m">s</a>'), audit(vf[5], '<a class=off href="#m">s</a>'), audit(vf[6], '<a class=t1 href="#m">s</a>'), audit(vf[7], '<a class=t1 href="#m">s</a>')].map((x) => x.invisibleFocus);
    check('26 audit: a focused control that is still 1px (clipped, or just 1x1), opacity 0 or off-screen counts as invisible focus (1 each); a :focus rule that reveals it makes each 0', eq(vh, [1, 0, 1, 0, 1, 0, 1, 0]), vh);
    const tp = audit('', '<a href="#1" tabindex="1">1</a><a href="#2" tabindex="2">2</a><a href="#3" tabindex="0">3</a><a href="#4" tabindex="-1">4</a><div tabindex="0">5</div>');
    check('27 audit: tabindex 1 and 2 count as positive tabindex (2); 0 and -1 do not', tp.positiveTabindex === 2, tp);
    const oa = [audit('', '<div style="display:flex;flex-direction:row-reverse"><a href="#1">1</a><a href="#2">2</a><a href="#3">3</a></div>'),
      audit('', '<div style="display:flex;flex-direction:row-reverse;reading-flow:flex-visual"><a href="#1">1</a><a href="#2">2</a><a href="#3">3</a></div>'),
      audit('', '<div style="display:flex"><a href="#1">1</a><a href="#2">2</a><a href="#3">3</a></div>')].map((x) => [x.orderInversions, x.orderNeedsManualCheck]);
    check('28 audit: row-reverse is an order defect (3); the same with reading-flow:flex-visual moves those 3 to "needs a manual Tab check"; plain flex is 0', eq(oa, [[3, 0], [0, 3], [0, 0]]), oa);
    const hb = [audit('#h{display:flex}', '<div id=h hidden>x</div>'), audit('[hidden]{display:none!important}#h{display:flex}', '<div id=h hidden>x</div>'), audit('', '<div hidden="until-found">x</div>')].map((x) => x.hiddenButShown);
    check('29 audit: a hidden element whose author display value shows it is 1; the !important repair is 0; until-found is not counted', eq(hb, [1, 0, 0]), hb);
    const dc = [audit('', '<button style="display:contents">x</button>'), audit('', '<span style="display:contents"><button>x</button></span>')].map((x) => x.displayContentsControl);
    check('30 audit: display:contents on the control itself is flagged (1); on a wrapper around it is not (0)', eq(dc, [1, 0]), dc);

    } catch (e) { check('the playground threw: ' + e.message, false); }
    const n = results.filter(Boolean).length;
    document.getElementById('sum').textContent = `${n} / ${results.length}`;
  })();
</script>
```

How to use it: delete `inert` from the inert probe and check 10 fails; make the `.vh:focus` reveal rule empty and check 23 fails; add `tabindex="3"` to a link in the "clean" page and check 24 fails. The playground cannot press Tab or read the accessibility tree, so the Tab and tree tables above come from this second script (Playwright key presses and the DevTools protocol; Python 3 with Playwright and Pillow; add the argument `force` to start Chrome with `--force-renderer-accessibility`):

```python
# Outside-the-page probes for Lesson 46: real Tab key presses (Playwright) and the accessibility tree (CDP).
# Run: python3 -I outside.py            (default)   python3 -I outside.py force   (adds --force-renderer-accessibility)
import io, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
force = 'force' in sys.argv
BASE = "<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}button{font:inherit;color:inherit}a{display:inline-block;width:60px;height:30px;border:1px solid}.g{display:grid;grid-template-columns:repeat(3,70px)}</style>"
VH = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
HIDE = [('plain', '', ''), ('display:none', 'display:none', ''), ('visibility:hidden', 'visibility:hidden', ''), ('hidden', '', 'hidden'),
        ('hidden=until-found', '', 'hidden="until-found"'), ('opacity:0', 'opacity:0', ''), ('content-visibility:hidden', 'content-visibility:hidden', ''),
        ('visually-hidden', VH, ''), ('left:-9999px', 'position:absolute;left:-9999px', ''), ('inert', '', 'inert'), ('aria-hidden=true', '', 'aria-hidden="true"')]
def seq_tab(pg, n=12):
    pg.evaluate("document.activeElement.blur()"); out = []
    for _ in range(n):
        pg.keyboard.press('Tab'); a = pg.evaluate("document.activeElement.id")
        if not a or a in out: break
        out.append(a)
    return out
def ax_names(c, role=None):
    return [n for n in c.send('Accessibility.getFullAXTree')['nodes'] if not n.get('ignored')]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'] + (['--force-renderer-accessibility'] if force else []), ignore_default_args=['--hide-scrollbars'])
    pg = b.new_context(viewport={'width': 800, 'height': 500}).new_page(); c = pg.context.new_cdp_session(pg); c.send('Accessibility.enable')
    # A. hiding techniques: accessibility tree and Tab stop
    html = BASE + ''.join(f'<div id="w{i}" style="{css}" {at}><button id="t{i}">TOK{i}X</button></div>' for i, (n, css, at) in enumerate(HIDE))
    pg.set_content(html); nodes = ax_names(c)
    tabs = seq_tab(pg, len(HIDE) + 2)
    print('A. technique | in accessibility tree | Tab stop')
    for i, (n, css, at) in enumerate(HIDE):
        inax = any(f'TOK{i}X' in str((x.get('name') or {}).get('value', '')) and x['role']['value'] == 'button' for x in nodes)
        print(f'  {n:26} {str(inax):6} {"t%d" % i in tabs}')
    # B. oddities: display:contents button, label from hidden text, off-screen content-visibility:auto
    pg.set_content(BASE + '<button id=dc style="display:contents">TOKDC</button><span id=lab style="display:none">NAMEFROMHIDDEN</span><button id=nb aria-labelledby=lab></button><span id=lab2 style="visibility:hidden">NAMEFROMVIS</span><button id=nb2 aria-labelledby=lab2></button><div style="height:3000px"></div><div style="content-visibility:auto;contain-intrinsic-size:auto 100px"><button id=cva>TOKCVA</button></div>')
    nodes = ax_names(c)
    print('B. display:contents button in AX:', any('TOKDC' in str((x.get('name') or {}).get('value', '')) and x['role']['value'] == 'button' for x in nodes),
          '| names from hidden labels:', [(x.get('name') or {}).get('value') for x in nodes if x['role']['value'] == 'button' and 'NAMEFROM' in str((x.get('name') or {}).get('value', ''))],
          '| offscreen content-visibility:auto button in AX:', any('TOKCVA' in str((x.get('name') or {}).get('value', '')) and x['role']['value'] == 'button' for x in nodes))
    # C. Tab order vs reading-flow
    def links(n, tweak=None):
        tweak = tweak or {}; return ''.join(f'<a href="#" id="L{i}" {tweak.get(i, "")}>{i}</a>' for i in range(1, n + 1))
    G = {1: 'style="grid-column:3;grid-row:1"', 2: 'style="grid-column:1;grid-row:2"'}
    CASES = [('row-reverse', '<div style="display:flex;flex-direction:row-reverse">' + links(3) + '</div>'),
             ('row-reverse + reading-flow:flex-visual', '<div style="display:flex;flex-direction:row-reverse;reading-flow:flex-visual">' + links(3) + '</div>'),
             ('row-reverse + reading-flow:flex-flow', '<div style="display:flex;flex-direction:row-reverse;reading-flow:flex-flow">' + links(3) + '</div>'),
             ('order:-1 on 3', '<div style="display:flex">' + links(3, {3: 'style="order:-1"'}) + '</div>'),
             ('order:-1 on 3 + flex-visual', '<div style="display:flex;reading-flow:flex-visual">' + links(3, {3: 'style="order:-1"'}) + '</div>'),
             ('grid placement', '<div class=g>' + links(6, G) + '</div>'),
             ('grid placement + grid-rows', '<div class=g style="reading-flow:grid-rows">' + links(6, G) + '</div>'),
             ('grid placement + grid-columns', '<div class=g style="reading-flow:grid-columns">' + links(6, G) + '</div>'),
             ('grid placement + grid-order', '<div class=g style="reading-flow:grid-order">' + links(6, G) + '</div>'),
             ('source-order + reading-order 3,0,1', '<div style="display:flex;reading-flow:source-order">' + links(3, {1: 'style="reading-order:3"', 3: 'style="reading-order:1"'}) + '</div>'),
             ('tabindex=2 on 3', '<div style="display:flex">' + links(3, {3: 'tabindex="2"'}) + '</div>')]
    print('C. case | Tab order | visual order (row-major) | AX link order')
    for n, h in CASES:
        pg.set_content(BASE + h); t = seq_tab(pg)
        vis = pg.evaluate("[...document.querySelectorAll('a')].map(a=>{const r=a.getBoundingClientRect();return [a.id,r.x,r.y]}).sort((p,q)=>p[2]-q[2]||p[1]-q[1]).map(x=>x[0])")
        axo = [(x.get('name') or {}).get('value') for x in ax_names(c) if x['role']['value'] == 'link']
        print(f'  {n:38} {" ".join(t):22} {" ".join(vis):22} {" ".join(axo)}')
    # D. Tab to a control under a sticky header
    for sp in ['0', '60px']:
        pg.set_content(BASE + f'<style>html{{scroll-padding-top:{sp}}}header{{position:sticky;top:0;height:60px;background:#ccc}}</style><header>head</header><button id=first>first</button><div style="height:1000px"></div><button id=t>target</button><div style="height:1500px"></div>')
        pg.focus('#first'); pg.evaluate("window.scrollTo(0, document.getElementById('t').offsetTop - 14)"); pg.keyboard.press('Tab')
        print('D. scroll-padding-top', sp, pg.evaluate("(()=>{const e=document.getElementById('t').getBoundingClientRect();const h=document.elementFromPoint(e.x+e.width/2,e.y+e.height/2);return [document.activeElement.id,Math.round(e.top),h.id||h.tagName]})()"))
    # E. pixels a focused, visually hidden control adds (focused minus unfocused, 240x60 region)
    for n, extra in [('clip, no reveal', ''), ('clip + :focus reveal', '.vh:focus{position:static;width:auto;height:auto;margin:0;overflow:visible;clip-path:none}')]:
        pg.set_content(BASE + f'<style>.vh{{{VH}}}{extra}</style><a class=vh id=s href="#m" style="width:auto;height:auto;border:0">Skip to content</a><p>text</p>')
        shot = lambda: Image.open(io.BytesIO(pg.screenshot(clip={'x': 0, 'y': 0, 'width': 240, 'height': 60}))).convert('RGB')
        pg.evaluate("document.activeElement.blur()"); a = shot(); pg.keyboard.press('Tab'); pg.wait_for_timeout(50); bb = shot()
        print('E.', n, 'focused:', pg.evaluate("document.activeElement.id"), 'changed pixels:', sum(1 for px in ImageChops.difference(a, bb).convert('L').getdata() if px))
    b.close()
```

---

## 8. Real-world applications

- **Icon buttons and links**: a visually-hidden text label plus an `aria-hidden` icon (a non-focusable decoration).
- **Skip links**: the first tab stop, revealed on focus.
- **Off-canvas menus, drawers, accordions**: `visibility: hidden` with a delayed transition, `hidden`, `inert` or `<details>`, never `opacity: 0` alone.
- **Modals**: `<dialog>` with `showModal()` makes the rest inert for you (Lesson 21).
- **Long pages**: `content-visibility: auto` with `contain-intrinsic-size`; `hidden="until-found"` for collapsed, searchable text.
- **Reordered layouts** (card grids, mobile-first toolbars): fix the DOM, or add `reading-flow` and test Tab.
- **CI**: run `a11yStructureReport(document)` after rendering a route, fail on `ariaHiddenTabbable`, `invisibleFocus`, `positiveTabindex` and `orderInversions`, and keep the Tab test manual.

---

## 9. Alternatives and trade-offs

| Approach | Strength | Cost |
|---|---|---|
| `display: none` / `hidden` | gone for everyone, no cost | cannot animate without extra work; no escape; weak (a `display` rule shows it) |
| `visibility: hidden` | keeps space, animatable with a delay, children can opt in | space stays reserved |
| `inert` | rendered but switched off, one attribute | removed from the tree too; CSS form is Chrome-only |
| Visually-hidden pattern | text for assistive technology only | focusable controls need a reveal; do not use it to hide a lot |
| `opacity: 0` | animatable | still focusable and clickable |
| `content-visibility: hidden` | keeps rendering state | no focus or text; needs an intrinsic size |
| `hidden="until-found"` | searchable collapsed text | support conflict; not for screen-reader-only text |
| `aria-hidden="true"` | removes decoration from the tree | leaves focus: only for non-focusable things |
| Reorder the DOM | works everywhere | may cost source order for layout |
| `reading-flow` | layout and order independent | Chrome-measured; arrow keys unknown |

---

## 10. Common mistakes and misconceptions

1. **`aria-hidden="true"` on something focusable** (checks 11, 25): absent from the tree, still a Tab stop. Use `hidden`, `inert` or `tabindex="-1"` together with it.
2. **`opacity: 0` to hide a control** (check 5): still focusable, clickable and in the tree.
3. **Assuming `[hidden]` always hides** (check 17).
4. **A visually-hidden skip link with no reveal** (check 23, and the 0-pixel probe).
5. **`display: contents` on a button** (check 13): announced, not focusable.
6. **`display: none` to "hide from sighted users only"**: it hides from everyone, including the accessible name unless referenced (4.1).
7. **`row-reverse`, `order` or grid placement for meaning** (check 20): Tab and the tree follow the DOM.
8. **Positive `tabindex`** (4.6): it changes Tab but not the tree order.
9. **A sticky header with no `scroll-padding`** (check 22).
10. **Treating a green DOM audit as conformance**: it cannot press Tab or hear a screen reader.

---

## 11. Debugging techniques

- **Five questions per element:** read `getBoundingClientRect()` (space), `checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true })` (rendered), call `el.focus()` and look at `document.activeElement` (focus), read `innerText`, and open the DevTools Accessibility pane (tree).
- **Tab through the page** and say aloud what you expect next; any surprise is an order defect.
- **`getComputedStyle(el).interactivity`** and `readingFlow` tell you what the browser resolved.
- **`document.elementFromPoint(x, y)`** at the centre of a control: the answer is what a mouse (and F110) would hit; a sticky header returning itself is the obscured case.
- **The DevTools protocol** `Accessibility.getFullAXTree` (as in section 7) lists nodes and `ignored` flags; start Chrome with `--force-renderer-accessibility` to see the state an assistive technology is likely to trigger.
- **Run the audit** and read the seven counts.

---

## 12. Best practices

1. Decide *who* should still get the content, then pick the mechanism from the table in 4.1.
2. Never put `aria-hidden="true"` on a tabbable element; pair it with `inert` or `hidden`.
3. Use `[hidden] { display: none !important }` in your reset.
4. Build one visually-hidden utility, and a separate "reveal on focus" variant for skip links.
5. Keep DOM order equal to reading order; treat `reading-flow` as an enhancement with a fallback.
6. Avoid positive `tabindex` completely.
7. Give sticky headers and footers matching `scroll-padding`.
8. Use `contain-intrinsic-size` with `content-visibility: auto`, and do not rely on tree presence of skipped content.
9. Run the audit in CI, then Tab through the page by hand; keep a screen-reader pass for releases.
10. Date any support claim for `reading-flow`, `interactivity` and `until-found`.

---

## 13. Exercises

Predict first, then check. E1–E9 were measured in Chrome 153 (E3, E4, E5 and E7 come from the probes outside the page, the rest from the playground).

**E1.** Which of `display: none`, `visibility: hidden`, `opacity: 0` and the visually-hidden pattern leave the button focusable?
<details markdown="1"><summary>Answer</summary>`opacity: 0` and the visually-hidden pattern (checks 2, 3, 5, 6).</details>

**E2.** `<div hidden style="display:flex">z</div>`: what is the computed `display`?
<details markdown="1"><summary>Answer</summary>`flex`: any author `display` beats the UA `display: none` (check 17).</details>

**E3.** Three links 1, 2, 3 in a `row-reverse` flex row: what is the Tab order without and with `reading-flow: flex-visual`?
<details markdown="1"><summary>Answer</summary>1 2 3, then 3 2 1 (outside the page).</details>

**E4.** The six-link grid with L1 at column 3 row 1 and L2 at column 1 row 2: what is the Tab order with `reading-flow: grid-columns`?
<details markdown="1"><summary>Answer</summary>3 2 4 5 1 6 (outside the page).</details>

**E5.** A button inside `<div aria-hidden="true">`: in the accessibility tree? focusable? a Tab stop?
<details markdown="1"><summary>Answer</summary>Not in the tree; yes; yes (check 11 and the outside probe).</details>

**E6.** `content-visibility: hidden` on a wrapper: its height with no intrinsic size and with `contain-intrinsic-size: auto 100px`?
<details markdown="1"><summary>Answer</summary>0 and 100; the button inside is not focusable either way (check 8).</details>

**E7.** A visually-hidden skip link with no `:focus` reveal receives focus. How many pixels change in the top-left 240 × 60 region? With the reveal?
<details markdown="1"><summary>Answer</summary>0 and 1,362 (outside the page).</details>

**E8.** What do `inert` and `visibility: hidden` have in common and what differs?
<details markdown="1"><summary>Answer</summary>Both keep the space, are not focusable, not hit-testable and not in the tree. `inert` still paints the content and keeps it in `innerText`; `visibility: hidden` paints nothing and drops it from `innerText` (checks 3, 10).</details>

**E9.** The sticky-header probe: where does the focused target end up with `scroll-padding-top: 60px` and what does a hit test at its centre return?
<details markdown="1"><summary>Answer</summary>About 268px from the top in a 500px window, and the button itself; without the padding it stays at 14px and returns the header (check 22).</details>

**E10 (audit).** Run `a11yStructureReport` on `<div aria-hidden="true"><a href="#x">a</a></div><div hidden style="display:flex">z</div>`.
<details markdown="1"><summary>Answer</summary>`ariaHiddenTabbable: 1` (the link) and `hiddenButShown: 1` (the `hidden` div shown by `display: flex`); every other count is 0 (measured by calling the audit on a shadow root in the playground page).</details>

**E11 (design).** A mobile menu slides in from the left. Choose how it is hidden when closed, how its items are kept out of Tab and the tree, and what you test.
<details markdown="1"><summary>Suggested answer (judgment)</summary>`visibility: hidden` with a delayed transition (or `hidden` toggled by script, or `inert`), so the closed items are neither tabbable nor in the tree; never `opacity: 0` or an off-screen `transform` alone; test by Tabbing with the menu closed, with the menu open (focus moves in, Escape closes), and with the audit.</details>

*Not confirmed:* none of these are marked completed in the roadmap until you say so.

---

## 14. Active recall (without looking)

1. What are the five questions to ask of a hidden element?
2. Why is `aria-hidden="true"` on a button a defect, and what fixes it?
3. Which techniques keep a control focusable while it is invisible?
4. What does `[hidden]` really compute, and what beats it?
5. Why does a visually-hidden skip link need a `:focus` rule?
6. What follows the DOM and what follows the layout: boxes, Tab, the tree?
7. What does `reading-flow` change and what does it leave alone?
8. Which defects can a DOM audit find and which can it not?

---

## 15. Interview preparation

1. *How do you hide something only from sighted users?* A visually-hidden utility (clipped, absolute, 1 × 1); not `display: none`, which removes it from the tree too.
2. *What is wrong with `aria-hidden="true"` on a button?* It leaves the button focusable but unannounced; use `hidden`, `inert` or `tabindex="-1"` with it.
3. *Difference between `visibility: hidden`, `display: none` and `inert`?* Space kept versus removed; both unfocusable; `inert` keeps the content rendered and searchable by text.
4. *Why is my Tab order wrong after `order` or `row-reverse`?* Tab and the tree follow the DOM; fix the DOM or use `reading-flow` where supported.
5. *How do you keep a focused element out from under a sticky header?* `scroll-padding-top` equal to the header height.
6. *Can you automate accessibility checks?* Partly: a DOM audit finds contradictions (tabbable `aria-hidden`, invisible focus, positive tabindex, shown `[hidden]`, order inversions); real Tab order, meaning and screen-reader output need manual testing (judgment).

---

## 16. Key takeaways

- Hidden is five questions: space, paint, focus, findable, in the tree. Each mechanism answers them differently.
- `opacity: 0` and the visually-hidden pattern stay focusable; `inert` and `visibility: hidden` do not.
- `aria-hidden` only edits the accessibility tree: on a tabbable control it is a defect.
- `[hidden]` is a UA default that any author `display` overrides.
- A visually-hidden focusable control needs a reveal: 0 pixels changed without it, 1,362 with it.
- Layout moves boxes; Tab and the tree follow the DOM unless `reading-flow` (Chrome-measured) says otherwise, and positive `tabindex` only changes Tab.
- Sticky UI needs `scroll-padding`; a hit test at the centre of the focused control finds the obscured case.
- A DOM audit finds contradictions, not meaning; support for `reading-flow`, `interactivity` and `until-found` is limited or in conflict.

---

## 17. References

- Standards and techniques: [Understanding 2.4.3 Focus Order](https://www.w3.org/WAI/WCAG22/Understanding/focus-order), [Technique C27: DOM order matches visual order](https://www.w3.org/WAI/WCAG21/Techniques/css/C27.html), [Understanding 2.4.11 Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured), [Failure F110](https://www.w3.org/WAI/WCAG22/Techniques/failures/F110.html), [Technique C7](https://www.w3.org/WAI/WCAG20/Techniques/css/C7)
- MDN: [`reading-flow`](https://developer.mozilla.org/en-US/docs/Web/CSS/reading-flow), [`reading-order`](https://developer.mozilla.org/en-US/docs/Web/CSS/reading-order), [`interactivity`](https://developer.mozilla.org/en-US/docs/Web/CSS/interactivity), [`inert`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/inert), [`hidden`](https://developer.mozilla.org/docs/Web/HTML/Reference/Global_attributes/hidden), [`beforematch`](https://developer.mozilla.org/en-US/docs/Web/API/Element/beforematch_event), [`content-visibility`](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility)
- Guides: [Chrome: `reading-flow` for logical sequential focus navigation](https://developer.chrome.com/blog/reading-flow), [Chrome: hidden until found](https://developer.chrome.com/docs/css-ui/hidden-until-found), [Chrome: search hidden content](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/search-hidden-content), [web.dev: `content-visibility`](https://web.dev/articles/content-visibility), [WebAIM: invisible content](https://webaim.org/techniques/css/invisiblecontent/), [CSS-Tricks: visually hidden](https://css-tricks.com/?p=323600), [Intent to Ship: CSS `interactivity`](https://groups.google.com/a/chromium.org/g/blink-dev/c/O5ZmbyRh9LE)
- Support and discussion: [caniuse: `interactivity: inert`](https://caniuse.com/mdn-css_properties_interactivity_inert), [caniuse: `hidden=until-found`](https://caniuse.com/mdn-html_global_attributes_hidden_until-found), [explorer: `hidden="until-found"`](https://web-platform-dx.github.io/web-features-explorer/features/hidden-until-found), [CSSWG: `reading-flow` and arrow keys](https://lists.w3.org/Archives/Public/public-css-archive/2025Mar/0526.html), [CSSWG: `content-visibility: auto` and the accessibility tree](https://lists.w3.org/Archives/Public/public-css-archive/2021Mar/0555.html)
- In this course: [Lesson 12](12_flow_and_formatting_contexts.md), [Lesson 21](21_overlays_and_top_layer.md), [Lesson 22](22_flexbox_model.md), [Lesson 25](25_grid_fundamentals.md), [Lesson 39](39_generated_content_and_states.md), [Lesson 42](42_aspect_ratio_scroll_snap.md), [Lesson 45](45_a11y_visual.md)

*Say `next` for Lesson 47 — From Bytes to Pixels: Parsing, DOM, CSSOM, Style Calc.*
{% endraw %}
