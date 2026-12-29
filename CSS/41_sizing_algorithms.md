---
layout: default
title: "Lesson 41 — Intrinsic vs Extrinsic Sizing and Percentage Resolution"
---
# Lesson 41 — Intrinsic vs Extrinsic Sizing and Percentage Resolution

> Module 15 — Advanced sizing · Lesson 1 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 40](40_form_controls.md) · Next: Lesson 42 — Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding *(say `next`)*

**Prerequisites:** [Lesson 09](09_sizing_keywords_and_math.md) (sizing keywords, `fit-content`), [Lesson 11](11_box_model.md) (box model, what percentages refer to), [Lesson 13](13_overflow_replaced_containing_blocks.md) (containing blocks, replaced elements), [Lesson 23](23_flexbox_sizing.md) (flex sizing), [Lesson 26](26_grid_sizing_autoplacement.md) (grid track sizing).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux), 2026-11-25, using Playwright, `getBoundingClientRect()`, `getComputedStyle()`, `CSS.supports()` and real scrolling. Two kinds of measurement appear and I keep them apart. The playground in section 7 is one page with a **self-checking console script**: it passes 18/18 and covers what a script can observe about itself: intrinsic parent widths for each layout type, cyclic percentages, percentage heights through block, absolute, flex and grid parents, the `html`/`body` chain, quirks mode (in `iframe`s), `stretch`, size containment, `calc-size()`, `interpolate-size` and a stylesheet audit. Thirty-five deliberate edits to it (changed values, removed declarations, swapped classes, changed selectors and removed audit conditions) each make at least one check fail. Three of my first edits were not real catches and I replaced them: two changed an image from `max-width: 100%` to `width: 100%`, which the check treats the same on purpose (the claim is that percentages behave alike), and one gave a flex item an explicit height that the item ignored. Three problems I hit while building it: the first page had no doctype and gave quirks-mode percentage heights (now check 12); a `<iframe srcdoc>` is always in standards mode, so the quirks frame is written with `document.write`; and the CSSOM keeps only the last of two duplicate declarations, so the audit reads CSS text for fallback pairs. A few facts came from separate probes **outside the page**, labelled "(outside the page)"; they are not self-checked. Only Chrome was measured; other browsers come from the sources cited.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L09)* What are `min-content`, `max-content` and `fit-content` for a paragraph? Give the `fit-content` formula.
2. *(L11)* What does `padding-top: 10%` refer to? What does `height: 50%` need to resolve?
3. *(L13)* What does a percentage `width` on an absolutely positioned box refer to?
4. *(L23)* What is the automatic minimum size of a flex item, and when is it not applied?
5. *(L26)* What does an `auto` grid track do with its content, and what is the `fr` hidden minimum?
6. *(L40)* Why does `width: 100%` on a text input overflow a card that has padding?

(Answers: 1. min-content = the longest unbreakable word, max-content = the text on one line, `fit-content = min(max-content, max(min-content, available))` · 2. the **width** of the containing block; a definite height on the containing block, otherwise it behaves as `auto` · 3. the padding box of its containing block · 4. `min-width: auto` is the content-based minimum, and it is not applied when `overflow` is not `visible` · 5. an `auto` track is sized from its items' contributions and stretched; `1fr` means `minmax(auto, 1fr)`, so its minimum is the content · 6. a text input is `content-box` by default, so its padding and border are added to 100%.)

---

## 1. Learning objectives

After this lesson you can:

1. Separate **intrinsic** sizes (what a box wants, from its content) from **extrinsic** sizes (what the context gives it), and say which one a given declaration produces.
2. Compute what a parent's min-content and max-content size is from its children's **contributions**, for block, flex, grid, inline-block and float parents.
3. Explain the **cyclic percentage** rule and predict what happens to a `%` width, `%` padding and `%` margin inside a shrink-wrapped parent.
4. Predict when a **percentage height** resolves, using the idea of a **definite** size, in block, absolute, flex and grid parents.
5. Explain compressible replaced elements and why `max-width: 100%` on an image changes its parent's min-content size.
6. Choose between `width: 100%` and `width: stretch`, and say what each does with margins.
7. Use `contain-intrinsic-size`, `calc-size()` and `interpolate-size` for sizes that depend on content.
8. Audit CSS with `sizingReport()`.

---

## 2. Context and motivation

Most "CSS is weird" moments in layout are sizing moments: a card that shrinks to a word, a `height: 100%` that does nothing, an image that overflows a flex item, a container that is too narrow after you added padding, a heading that wraps in a way you did not expect. They all come from one machine. Every box answers two different questions, and the browser asks them in a specific order.

For Angular, React and Next.js, this machine is what decides how a component behaves when its parent changes: whether it fills, hugs or overflows. A reusable component should not assume a parent size; it should say what it wants (intrinsic) and let the parent decide (extrinsic). This lesson gives you the vocabulary and the measurements to predict that.

---

## 3. Conceptual explanation (mental model)

**Mental model: sizing is a two-pass negotiation. First the browser asks content-based questions ("how wide would you like to be if you had all the room? if you had almost none?"). Then it gives each box an answer from its context. Percentages are a promise about the second pass, so in the first pass they cannot be honoured.**

1. **Intrinsic size = what the content wants.** `min-content` and `max-content` are answers to questions about content, independent of how much room is available.
2. **Extrinsic size = what the context gives.** A `width: 300px`, a stretch in a block container, a flex or grid track: the size comes from outside.
3. **A contribution is a child's answer to its parent.** When a parent is asked for its intrinsic size, it asks each child for a contribution (the child's size plus its margin, border and padding) under the same constraint, and combines them by layout type: a block takes the largest, a flex row (no wrap) adds them.
4. **A percentage needs a known reference.** If the reference is the thing being measured, the percentage is *cyclic*: it cannot be resolved in the first pass, so it is treated as if it were not there. It is honoured afterwards, against the answer.
5. **Definite means "known without doing layout".** A percentage height needs a definite reference height. Many parents are indefinite until their content is laid out, and a percentage against them is `auto`.
6. **Pass two can contradict pass one.** A child that was measured without its percentage padding then receives that padding and must fit its text in less room. The result is wrapping, not an error.

---

## 4. Technical explanation

### 4.1 The vocabulary, in one table

| Term | Question it answers | Example |
|---|---|---|
| min-content size | how small can you get without overflowing your own content? | longest word |
| max-content size | how big would you like to be with unlimited room? | the text on one line |
| fit-content size | `min(max-content, max(min-content, available))` | a float, an inline-block |
| stretch-fit | available space minus your own margin, border and padding | a block with `width: auto` |
| min-/max-content **contribution** | what you add to your parent's min-/max-content size | your size plus margin, border and padding (auto margins count as zero) |
| definite size | a size known without performing layout | `300px`, `50vw`, a percentage of a definite size |

(L09 gives the first four in detail; the new idea here is the contribution and the definite size.)

### 4.2 What a parent's intrinsic size is made of

Check 4: a `max-content` parent of one child with `width: 100px; padding: 10px; border: 2px solid; margin: 5px` (content-box) was **134px** wide: the child's contribution is its whole margin box (100 + 20 + 4 + 10), and its border box was 124.

Check 6 gives the parent's `min-content` and `max-content` widths for three fixed-width children of 100, 150 and 80px:

| Parent | `min-content` | `max-content` | Rule |
|---|---|---|---|
| block | 150 | 150 | the largest contribution |
| flex row, `nowrap` | 330 | 330 | the sum of the items' contributions (the items are fixed-width here; with wrappable text each item contributes its own min-content, and the minimum is still their sum) |
| flex row, `wrap` | 150 | 330 | largest at minimum, sum at maximum |
| flex column | 150 | 150 | the largest |
| grid, `grid-auto-flow: column` | 330 | 330 | the sum of the tracks |
| grid, one column | 150 | 150 | the largest |
| `inline-block` children | 150 | 330 | the largest, then the sum |
| `float: left` children | 150 | 330 | the largest, then the sum |

Two things to notice. A parent can be asked for either size, and the answers differ only when children can wrap or break lines. And "flex row, no wrap" is the case people get wrong: its minimum is the sum, which is why a nowrap flex container makes its own parent wide.

### 4.3 Cyclic percentages

A percentage that resolves against a size **in the same axis as the contribution being computed** is *cyclic*: to know the parent's width you need the child's contribution, and to know the child's width you need the parent's. CSS Sizing 3 breaks the cycle by treating the percentage specially while computing contributions (reported: a cyclic percentage in a preferred size is treated as `auto`/the initial value, and a cyclic percentage in margins, padding and gaps is resolved against zero), then resolving it against the parent's final size.

What I measured (checks 1, 2, 3, 5):

- **`width: 50%` child in a `width: max-content` parent.** The parent was exactly as wide as the text on one line (the percentage did not add to it, and did not make the parent 0 either). The child then resolved to **half** of the parent. With `min-content` the parent was the longest word and the child half of it (Arial 16px probe: text `Hello wonderful world` 152.97, child 76.48; `min-content` parent 69.38, child 34.69).
- **`padding-inline: 10%` and `margin-inline: 10%` on the child.** The parent was still text-wide, so the percentage padding or margin added **nothing** to the parent. In the second pass the child had less room, and its text wrapped to more than one line (heights greater than 1.5 lines).
- **`min-width: 50%` and `max-width: 50%`.** `min-width: 50%` did not widen the parent (a `Hello` child left the parent as wide as `Hello`), and `max-width: 50%` did not narrow it; the child was then capped at half.

The practical rule: **a percentage inside a shrink-wrapped parent is a request to be a fraction of whatever the parent turns out to be, never an input to what the parent turns out to be.** If you want the parent to be influenced, use a length, `min-content` or `max-content`.

The same page of the specification is where the engines are reported to diverge: a CSSWG issue titled "Nobody follows the spec about cyclic percentages in min sizing properties" says the text for min sizes is not what browsers do. I measured only Chrome's behaviour above.

### 4.4 Compressible replaced elements

An image with a percentage width or a percentage `max-width` is *compressible*: it can shrink to zero without overflowing, so its min-content contribution is zero. Check 7, with a 300px-wide image:

| Context | Image has | Parent width |
|---|---|---|
| `float: left` parent (shrink-to-fit) | `width: 100%`, `max-width: 100%`, `width: 50%` or nothing | **300** in every case |
| `width: min-content` parent | nothing | **300** |
| `width: min-content` parent | `max-width: 100%` | **0** |
| `width: min-content` parent | `width: 100%` | **0** |

In the float, the max-content contribution is the natural 300, so the percentage does not matter; and a `width: 50%` image inside that float resolved to **150**. In a `min-content` parent the compressible image contributes 0, so the parent collapses. This is why `img { max-width: 100%; height: auto }` is safe in a card but can produce a zero-width column in a table cell or a `min-content` track.

### 4.5 Percentage heights and the idea of "definite"

A percentage `height` resolves only against a **definite** height on its containing block; otherwise it behaves as `auto`. I measured (checks 8–11; one text line is the `auto` result):

| Parent | Child `height: 50%` | Result |
|---|---|---|
| `height: auto` | | one line (auto) |
| `height: 200px` | | **100** |
| `min-height: 200px` only | | one line (auto) |
| `max-height: 200px` only | | one line (auto) |
| absolute, `top: 0; bottom: 0` in a 300px box | | **150** |
| absolute, `top: 0` only | | one line (auto) |
| flex row container `height: 200px`, stretched item, child 50% | | **100** |
| flex row, auto height, item stretched to a 100px sibling, child 50% | | **50** (resolved against the stretched height) |
| flex column, auto height, `flex: 1` item, child 50% | | one line (auto) |
| grid row `100px`, stretched item, child 50% | | **50** |

So: an explicit height, an absolute box with both insets, and a flex or grid item that has been stretched to a definite size all provide a reference. A parent that only has a `min-height` or a `max-height` does not. An item stretched to an indefinite size by its **siblings** still counts: the 50 in the auto-height flex row came from the stretched height. (A grid probe outside the page gave the same idea: an item in an auto row stretched to 18px had a 50% child of 9px.)

**Percentage `min-height` and `max-height`.** In an auto-height parent, `min-height: 50%` behaved as 0 (the box stayed one line) and `max-height: 50%` with `height: 300px` behaved as `none` (300 stayed 300). In a 200px parent, `max-height: 50%` capped at 100 (check 11).

**Percentage padding and margin** refer to the containing block's **width**, even for top and bottom: `padding-top: 10%` in a 400px-wide parent added 40px (check 11).

**The `html`/`body` chain.** Check 12: `html, body { height: 100% }` made a child's `height: 100%` the whole 300px viewport frame; `body { height: 100% }` alone gave one text line. Setting `body { min-height: 100vh }` does not give percentage children a reference either (outside the page: the child stayed one line). Use `min-height: 100dvh` on the element itself, or a flex/grid layout, not percentage chains.

**Quirks mode.** In a document with no doctype (`compatMode: BackCompat`), `height: 50%` in an auto-height parent resolved against the viewport (150 of a 300px frame); with a doctype (`CSS1Compat`) it stayed `auto` (check 12). The legacy mode is why very old pages "worked" with percentage heights. Always write `<!doctype html>`.

**Percentage `flex-basis`.** Outside the page: in a column flex container with auto height, `flex-basis: 50%` fell back to the content size (one line); in a 400px column it was 200; in a `max-content` row container the container was text-wide and the item's basis was half of it (the same cyclic idea).

### 4.6 `stretch`: fill the available space, margins included

`width: 100%` means 100% of the containing block's content width for the box you size (content-box or border-box depending on `box-sizing`), and then margins, padding and border are added or overflow. `width: stretch` means "fill the available space *after* subtracting my own margins, and treat padding and border as inside". Check 13, in a 300px parent with 10px side margins:

- `width: 100%`: 300 (the margin box is 320, so it overflows).
- `width: stretch`: **280**; `width: -webkit-fill-available`: **280** (the same, in Chrome).
- `width: stretch` with padding and border: still a **280** border box.
- `width: stretch` in a `max-content` parent: the parent was as wide as the child's max-content and the child filled it.
- `height: stretch` in a 200px parent with 1px padding and 10px margins: **178**; `height: 100%`: **198**.

`stretch` is "what `width: auto` does for a block, but available on any element and any axis". It is the keyword to use when `auto` is not available (for example, on a flex or grid item that you want to fill, or after setting an explicit `width` elsewhere). It is newer than the prefixed form; see 4.10.

### 4.7 Size containment and `contain-intrinsic-size`

`contain: size` (or `content-visibility: auto` when the element is skipped) tells the browser to size the element **as if it were empty**. Check 15:

- `contain: size` on a block with text: height **0**.
- Add `contain-intrinsic-size: 200px 100px`: the block's height was **100**; its width stayed the stretched block width (the intrinsic width does not apply to a block with `width: auto`), and as an `inline-block` with `80px 40px` it was **80 by 40**.
- `contain-intrinsic-size: auto 300px` on an element with no `content-visibility`: height **300** (the `auto` part needs `content-visibility`).
- A width-only `contain-intrinsic-width: 150px` on a block: height **0**.

With `content-visibility: auto`, off-screen elements were sized by their `contain-intrinsic-block-size` (300 both with and without `auto`) and by their real content (50) once they were scrolled near the viewport (outside the page, real scrolling). The documented point of the `auto` keyword is that the browser *remembers* the last real size; in my attempt both variants returned 50 after scrolling away again, so I did **not** reproduce that difference and make no claim about it.

### 4.8 Intrinsic keywords in calculations: `calc-size()` and `interpolate-size`

`calc()` cannot contain `auto`, `min-content` or `max-content`. `calc-size(<basis>, <expression>)` can, with `size` standing for the basis' value. Check 16: `calc-size(max-content, size + 20px)` was max-content plus 20, and `calc-size(auto, size * 2)` doubled an auto height.

`interpolate-size: allow-keywords` opts in to transitions between a length and an intrinsic keyword. With it, a transition to `height: auto` started one animation and the height was below the final value at once; with the default `numeric-only` there was no animation and the height jumped to 100 (check 16). It is inherited, so one rule on `:root` covers the page. Support is narrow: see 4.10.

### 4.9 Other sizing details measured outside the page

- A `display: table` parent at `min-content` with fixed-width empty cells was 0 in my probe; table sizing uses its own algorithm and I do not generalise from it.
- `width: fit-content(100px)` as a **function** on `width` does not parse in Chrome 153 (check 14), although `fit-content` as a keyword does and the function works in grid track lists (L26).

### 4.10 Support status (reported, retrieved 2026-11-25)

| Feature | Status |
|---|---|
| Intrinsic keywords, `fit-content` keyword | covered in L09 |
| Cyclic percentage treatment | spec text and CSSWG issues; engines reported to differ for min sizes (I measured only Chrome) |
| `stretch` | explorer: Limited availability. caniuse: partial support in most engines, supported in Chrome for Android 143. A Mozilla intent says other WebKit/Blink-based browsers have shipped the prefixed `-webkit-fill-available` for over a decade and Firefox intended to ship the prefixed form in height and width (September 2025). A blink-dev intent says the three engines' earlier behaviours were not interoperable. In Chrome 153 `stretch` and `-webkit-fill-available` both parse (check 14) |
| `contain-intrinsic-size` | MDN: Baseline Widely available (across browsers since September 2023); an older explorer snapshot said Newly available since 2023-09-18; caniuse lists Firefox 107 and Safari 17.0 |
| `contain-intrinsic-size: from-element` | does not parse in Chrome 153; not researched |
| `calc-size()`, `interpolate-size` | Chrome and Edge 129; Chrome's guide and caniuse list Firefox and Safari as not supported (Firefox 152: no); MDN marks them not Baseline |
| `fit-content()` as a `width` | not researched; not parsed in Chrome 153 |

### 4.11 Source classification

| Claim | Class | Basis |
|---|---|---|
| Parent min/max-content for each layout type | Standard | measured in the page |
| Cyclic percentage widths, padding, margin, min/max | Standard (with reported engine divergence) | measured in Chrome only |
| Compressible replaced elements | Standard | measured with one SVG image |
| Percentage heights in block, absolute, flex and grid parents | Standard | measured in the page |
| `html`/`body` chain and quirks mode | Standard (quirks is legacy) | measured in iframes |
| `min-height: 100vh` not helping percentage children | Standard | outside the page, one case |
| `stretch` vs `100%`; `height: stretch` | Standard (Sizing 4 draft), **implementation-sensitive** | measured in Chrome; engines reported non-interoperable |
| `contain: size` and `contain-intrinsic-size` | Standard | measured in the page |
| `content-visibility` off-screen sizes | Implementation | outside the page; remembered size **not reproduced** |
| `calc-size()` and `interpolate-size` | Standard (new) | measured in the page |
| Percentage `flex-basis`, grid auto-row percentage child | Standard | outside the page, one case each |
| Table `min-content` | **Not understood** | one probe, not generalised |
| Support dates | Reported | caniuse, explorer, MDN, Chrome docs, intents |
| `width: 100%` vs `stretch` guidance, reset choices | **Engineering judgment** | |
| Safari and Firefox behaviour | **Not measured** | |

---

## 5. Syntax and examples

```css
/* 1. Hug the content, centred */
.badge { width: fit-content; margin-inline: auto; }

/* 2. Fill the space without overflowing margins */
.field { width: stretch; margin-inline: 1rem; }
@supports not (width: stretch) { .field { width: -webkit-fill-available; } }  /* prefixed fallback */

/* 3. A reference height for percentage children: give the parent a real height, or use flex/grid */
html, body { height: 100%; }
.shell { display: flex; flex-direction: column; min-height: 100dvh; }
.shell > main { flex: 1; }                      /* main gets the leftover height, no percentages */

/* 4. Images that never force a column wide or narrow */
img { max-width: 100%; height: auto; }          /* compressible: contributes 0 to min-content */
.thumb { width: 8rem; }                         /* a length contributes its size */

/* 5. Percentage padding is a width ratio, not a height one */
.hero { padding-block: 10%; }                   /* 10% of the parent's width, above and below */

/* 6. Reserve space for skipped content */
.section { content-visibility: auto; contain-intrinsic-size: auto 600px; }

/* 7. A size that depends on content, plus a margin of safety */
.chip { inline-size: min-content; }
@supports (width: calc-size(min-content, size)) {
  .chip { inline-size: calc-size(min-content, size + 1rem); }
}

/* 8. Animate to the content height */
:root { interpolate-size: allow-keywords; }
.panel { height: 0; overflow: clip; transition: height .2s; }
.panel.open { height: auto; }
```

In example 3, the chain of `html, body { height: 100% }` still needs every ancestor to have a height; the flex shell avoids the chain entirely. In example 6, the measured part is the off-screen size (300 in my test); the "remembered" size of `auto` is documented but not reproduced here.

---

## 6. Step-by-step behavior: `<div style="width:max-content"><p style="width:50%">Hello wonderful world</p></div>`

(Arial 16px probe numbers: text on one line 152.97px.)

1. **Layout asks the `div` for its max-content width.** The `div` is a block container, so it asks its child `p` for its max-content contribution.
2. **The `p` answers.** Its `width` is `50%`, a percentage of the `div`'s width, which is exactly what is being asked: cyclic. It is treated as `auto`, so the `p` answers with the text on one line: **152.97**. It has no margin, border or padding.
3. **The `div` takes the maximum** of its children's contributions: **152.97**. That is its used width.
4. **Second pass.** Now the `p` is laid out in a 152.97px container and its `width: 50%` resolves normally: **76.48**.
5. **The text wraps** into the narrower box (three lines at this size). The parent's height follows its child's height; its width does not change again.
6. If the child had `padding-inline: 10%` instead of `width: 50%`, step 2 would have resolved the padding against zero (same 152.97), and step 4 would have given the `p` 15.3px of padding on each side, so its content box is narrower than the text and the text wraps (check 3).

---

## 7. Visual demonstration: the playground and the audit

Save as `sizing-playground.html` and open it. It prints PASS/FAIL per check and `18 / 18` at the end. The card at the top uses the page's own CSS (a global `box-sizing` reset, a `stretch` fill rule with its prefixed fallback, `html, body { height: 100% }`), which `sizingReport()` audits in check 18. The page needs its doctype because its checks assume standards mode (the quirks-mode frames in check 12 are written separately with `document.write`).

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>L41 sizing algorithms playground</title>
<style>
  :root { --mono: ui-monospace, monospace; --ok: #070; --bad: #b00; }
  body { font: 14px system-ui, sans-serif; margin: 16px; }
  /* The page's own sizing rules, so sizingReport() has something real to report. */
  *, *::before, *::after { box-sizing: border-box; }
  html, body { height: 100%; }
  .card { width: 100%; padding: 8px; border: 1px solid #357; }
  .fill { width: stretch; width: -webkit-fill-available; }
  #out div { font-family: var(--mono); font-size: 12px; }
  .pass { color: var(--ok); } .fail { color: var(--bad); font-weight: 700; }
  #sum { font-weight: 700; margin-top: 8px; }
</style>
<p class="card">A percentage width plus padding and a border, safe because of box-sizing.</p>
<div id="lab" style="position: fixed; left: 0; top: 0; width: 0; height: 0; opacity: 0"></div>
<div id="out"></div>
<p id="sum">running checks…</p>
<script>
  const lab = document.getElementById('lab');
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok); name = `${results.length} ${name.replace(/^\d+[a-z]? /, '')}`;
    const d = document.createElement('div'); d.className = ok ? 'pass' : 'fail';
    d.textContent = `${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`; document.getElementById('out').append(d);
  };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const near = (a, b, t = 0.6) => Math.abs(a - b) <= t;
  const rect = (e) => e.getBoundingClientRect();
  const W = (e) => Math.round(rect(e).width * 100) / 100, H = (e) => Math.round(rect(e).height * 100) / 100;
  // One scenario = one shadow root at the viewport origin, removed afterwards. Page is in standards mode (doctype).
  const scene = (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;font:20px Georgia'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  const sceneA = async (css, html, fn) => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0;font:20px Georgia'; lab.append(host);
    const root = host.attachShadow({ mode: 'open' }); root.innerHTML = `<style>*{box-sizing:border-box;margin:0}${css}</style>${html}`;
    await Promise.all([...root.querySelectorAll('img')].map(i => i.decode()));
    const out = fn(root, (id) => root.getElementById(id)); host.remove(); return out;
  };
  // A srcdoc frame is in standards mode; a fresh about:blank frame written with document.write stays in quirks mode.
  const frame = (html, quirks = false, h = 300) => new Promise((res) => {
    const f = document.createElement('iframe'); f.style.cssText = `position:fixed;left:0;top:0;width:400px;height:${h}px;border:0`;
    if (quirks) { lab.append(f); const d = f.contentDocument; d.open(); d.write(html); d.close(); res(f); } else { f.srcdoc = html; f.onload = () => res(f); lab.append(f); } });
  const svg = encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='300' height='100'><rect width='300' height='100' fill='teal'/></svg>");
  const IMG = `data:image/svg+xml,${svg}`;
  const TXT = 'Hello wonderful world';

  (async () => {
    // 1. A percentage width is treated as auto while measuring the parent, then resolved against the result
    const c1 = scene('#c{width:max-content}p{width:50%}', `<div id=c><p id=p>${TXT}</p></div><span id=t>${TXT}</span>`, (r, $) => [W($('c')), W($('t')), W($('p'))]);
    check('1 a width:max-content parent with a child at width:50% is as wide as the text on one line (the percentage did not add to it), and the child then resolves to half of that', near(c1[0], c1[1]) && near(c1[2], c1[0] / 2), c1);

    const c2 = scene('#c{width:min-content}p{width:50%}', `<div id=c><p id=p>${TXT}</p></div><span id=t>wonderful</span>`, (r, $) => [W($('c')), W($('t')), W($('p'))]);
    check('2 the same with width:min-content: the parent is as wide as the longest word, the child half of it', near(c2[0], c2[1]) && near(c2[2], c2[0] / 2), c2);

    // 3. Percentage padding and margin contribute nothing to the parent's width, so the text wraps after layout
    const c3 = scene('.c{width:max-content}.p1{padding-inline:10%}.p2{margin-inline:10%}',
      `<div class=c id=c1><p class=p1 id=p1>${TXT}</p></div><div class=c id=c2><p class=p2 id=p2>${TXT}</p></div><span id=t>${TXT}</span>`,
      (r, $) => [near(W($('c1')), W($('t'))), near(W($('c2')), W($('t'))), H($('p1')) > H($('t')) * 1.5, H($('p2')) > H($('t')) * 1.5]);
    check('3 percentage padding-inline and margin-inline add nothing to a max-content parent (it stays text-wide), so the child text then wraps to more than one line', eq(c3, [true, true, true, true]), c3);

    // 4. A fixed-size child contributes its whole margin box
    const c4 = scene('*{box-sizing:content-box}#c{width:max-content}#p{width:100px;padding:10px;border:2px solid;margin:5px}', '<div id=c><div id=p>x</div></div>', (r, $) => [W($('c')), W($('p'))]);
    check('4 a 100px child with 10px padding, 2px border and 5px margin makes a max-content parent 134px (100 + 20 + 4 + 10); the child border box is 124', eq(c4, [134, 124]), c4);

    // 5. Percentage min-width and max-width do not widen the parent either
    const c5 = scene('#c{width:max-content}#p{min-width:50%}#d{width:max-content}#q{max-width:50%}',
      `<div id=c><p id=p>Hello</p></div><span id=t>Hello</span><div id=d><p id=q>${TXT}</p></div><span id=u>${TXT}</span>`, (r, $) => [near(W($('c')), W($('t'))), near(W($('d')), W($('u'))), near(W($('q')), W($('d')) / 2)]);
    check('5 min-width:50% does not widen a max-content parent, and max-width:50% does not narrow it; the child is then capped at half of the parent', eq(c5, [true, true, true]), c5);

    // 6. Container intrinsic sizes by layout type: children 100, 150 and 80 wide
    const kids = "<div style='width:100px;height:10px'></div><div style='width:150px;height:10px'></div><div style='width:80px;height:10px'></div>";
    const inl = kids.replaceAll("style='", "style='display:inline-block;"), fl = kids.replaceAll("style='", "style='float:left;");
    const types = [['block', ''], ['display:flex', ''], ['display:flex;flex-wrap:wrap', ''], ['display:flex;flex-direction:column', ''], ['display:grid;grid-auto-flow:column', ''], ['display:grid', ''], ['', 'inl'], ['', 'fl']];
    const c6 = types.map(([d, k], i) => ['min-content', 'max-content'].map(w => scene(`#c{width:${w};${d}}`, `<div id=c>${k === 'inl' ? inl : k === 'fl' ? fl : kids}</div>`, (r, $) => W($('c')))));
    check('6 min-content and max-content widths of a parent of 100, 150 and 80px children: block 150/150; flex row 330/330; flex wrap 150/330; flex column 150/150; grid column flow 330/330; one-column grid 150/150; inline-blocks 150/330; floats 150/330',
      eq(c6, [[150, 150], [330, 330], [150, 330], [150, 150], [330, 330], [150, 150], [150, 330], [150, 330]]), JSON.stringify(c6));

    // 7. Compressible replaced elements: a percentage width on an image contributes 0 to min-content
    const c7 = await sceneA('.f{float:left}.m{width:min-content}.w100{width:100%}.mx{max-width:100%}.w50{width:50%}',
      `<div class=f id=f1><img id=i1 class=w100 src="${IMG}"></div><div class=f id=f2><img id=i2 class=mx src="${IMG}"></div><div class=f id=f3><img id=i3 class=w50 src="${IMG}"></div><div class=f id=f4><img id=i4 src="${IMG}"></div>` +
      `<div class=m id=m1><img id=j1 class=mx src="${IMG}"></div><div class=m id=m2><img id=j2 src="${IMG}"></div><div class=m id=m3><img id=j3 class=w100 src="${IMG}"></div>`,
      (r, $) => [['f1', 'f2', 'f3', 'f4'].map(i => W($(i))), W($('i3')), ['m1', 'm2', 'm3'].map(i => W($(i)))]);
    check('7 a 300px-wide image: floats around it are 300 wide whatever its percentage width or max-width; a min-content parent is 0 with max-width:100% or width:100% on the image and 300 with neither; width:50% resolves to 150',
      eq(c7, [[300, 300, 300, 300], 150, [0, 300, 0]]), JSON.stringify(c7));

    // 8. Percentage height needs a definite containing block
    const mk = (parent, extra = '') => scene(`#a{${parent}}#k{height:50%}${extra}`, '<div id=a><div id=k>x</div></div><div id=t>x</div>', (r, $) => [H($('k')), H($('t'))]);
    const one = scene('', '<div id=t>x</div>', (r, $) => H($('t')))
    const c8 = [mk(''), mk('height:200px'), mk('min-height:200px'), mk('max-height:200px')].map(a => a[0]);
    check('8 height:50% resolves to 100 only when the parent has a height (200px); with height auto, only a min-height or only a max-height it behaves as auto (one text line)', eq(c8, [one, 100, one, one]), JSON.stringify([c8, one]));

    const c9 = scene('#o{position:relative;height:300px}#a{position:absolute;top:0;bottom:0}#b{position:absolute;top:0}.k{height:50%}',
      '<div id=o><div id=a><div id=k1 class=k>x</div></div></div><div id=o2 style="position:relative;height:300px"><div id=b><div id=k2 class=k>x</div></div></div><div id=t>x</div>', (r, $) => [H($('k1')), H($('k2')), H($('t'))]);
    check('9 inside an absolutely positioned parent: with top and bottom both set the parent height is definite and height:50% gives 150; with only top it behaves as auto', eq(c9, [150, c9[2], c9[2]]), c9);

    // 10. Flex and grid items
    const c10 = scene('.k{height:50%}',
      '<div id=a style="display:flex;height:200px"><div id=f1><div id=k1 class=k>x</div></div></div>' +
      '<div id=b style="display:flex"><div id=f2><div id=k2 class=k>x</div></div><div style="height:100px"></div></div>' +
      '<div id=c style="display:flex;flex-direction:column"><div id=f3 style="flex:1"><div id=k3 class=k>x</div></div><div style="height:100px"></div></div>' +
      '<div id=d style="display:grid;grid-template-rows:100px"><div id=f4><div id=k4 class=k>x</div></div></div><div id=t>x</div>',
      (r, $) => [H($('k1')), H($('f2')), H($('k2')), H($('k3')) === H($('t')), H($('k4'))]);
    check('10 a child at height:50% inside a stretched flex item resolves against the stretched height: 100 in a 200px flex row; 50 where the item stretched to a 100px sibling in an auto-height row; stays auto in an auto-height column even with flex:1; 50 in a 100px grid row',
      eq(c10, [100, 100, 50, true, 50]), c10);

    // 11. Percentage min-height, max-height, padding
    const c11 = scene('#k1{min-height:50%}#k2{max-height:50%;height:300px}#k3{max-height:50%;height:300px}#p{width:400px;height:100px}#q{padding-top:10%}',
      '<div id=a1><div id=k1>x</div></div><div id=a2><div id=k2>x</div></div><div id=a3 style="height:200px"><div id=k3>x</div></div><div id=p><div id=q>x</div></div><div id=t>x</div>',
      (r, $) => [H($('k1')) === H($('t')), H($('k2')), H($('k3')), H($('q')) - H($('t'))]);
    check('11 in an auto-height parent min-height:50% behaves as 0 and max-height:50% as none (300 stays 300); in a 200px parent max-height:50% caps at 100; percentage padding-top refers to the parent width (10% of 400 = 40)',
      eq(c11, [true, 300, 100, 40]), c11);

    // 12. The html/body chain and the doctype (iframes)
    const f1 = await frame('<!doctype html><style>html,body{height:100%;margin:0}</style><div id=a style="height:100%">x</div>');
    const f2 = await frame('<!doctype html><style>body{height:100%;margin:0}</style><div id=a style="height:100%">x</div>');
    const f3 = await frame('<style>*{margin:0}</style><div id=a><div id=k style="height:50%">x</div></div>', true);
    const f4 = await frame('<!doctype html><style>*{margin:0}</style><div id=a><div id=k style="height:50%">x</div></div>');
    const c12 = [f1, f2].map(f => f.contentDocument.getElementById('a').getBoundingClientRect().height)
      .concat([f3, f4].map(f => [f.contentDocument.compatMode, f.contentDocument.getElementById('k').getBoundingClientRect().height]));
    [f1, f2, f3, f4].forEach(f => f.remove());
    check('12 height:100% needs the whole chain: html and body at 100% gives the 300px viewport, body alone gives one text line; without a doctype (BackCompat) height:50% in an auto parent resolves against the viewport (150), with one (CSS1Compat) it stays auto',
      c12[0] === 300 && c12[1] < 30 && eq(c12[2], ['BackCompat', 150]) && c12[3][0] === 'CSS1Compat' && c12[3][1] < 30, JSON.stringify(c12));

    // 13. stretch against 100%
    const c13 = scene('#p{width:300px}.k{margin:10px}#a{width:100%}#b{width:stretch}#c{width:-webkit-fill-available}#d{width:stretch;padding:10px;border:2px solid}#e{width:max-content}#f{width:stretch}#g{height:200px;padding:1px 0}#h{height:stretch}#i{height:100%}',
      `<div id=p><div id=a class=k>x</div><div id=b class=k>x</div><div id=c class=k>x</div><div id=d class=k>x</div></div><div id=e><div id=f>${TXT}</div></div><span id=t>${TXT}</span>` +
      '<div id=g><div id=h class=k>x</div></div><div id=g2 style="height:200px;padding:1px 0"><div id=i class=k>x</div></div>',
      (r, $) => [W($('a')), W($('b')), W($('c')), W($('d')), near(W($('e')), W($('t'))), near(W($('f')), W($('e'))), H($('h')), H($('i'))]);
    check('13 in a 300px parent with 10px side margins: width:100% is 300 (the margin box overflows), width:stretch and -webkit-fill-available are 280, stretch with padding and border is still a 280 border box; in a max-content parent a stretch child fills it; in a 200px parent with 1px padding and 10px margins height:stretch is 178 and height:100% is 198',
      eq(c13, [300, 280, 280, 280, true, true, 178, 198]), c13);

    // 14. Feature detection
    const c14 = [CSS.supports('width', 'stretch'), CSS.supports('width', '-webkit-fill-available'), CSS.supports('height', 'stretch'), CSS.supports('width', 'fit-content(100px)'),
      CSS.supports('width', 'calc-size(auto, size + 10px)'), CSS.supports('interpolate-size', 'allow-keywords'), CSS.supports('contain-intrinsic-size', 'auto 300px'), CSS.supports('contain-intrinsic-size', 'from-element')];
    check('14 [Chrome 153] feature detection: stretch, -webkit-fill-available, height stretch, calc-size(), interpolate-size and contain-intrinsic-size auto parse; fit-content(100px) as a width and contain-intrinsic-size: from-element do not',
      eq(c14, [true, true, true, false, true, true, true, false]), c14);

    // 15. Size containment and contain-intrinsic-size
    const c15 = scene('.s{contain:size}#b{contain-intrinsic-size:200px 100px}#c{display:inline-block;contain-intrinsic-size:80px 40px}#d{contain-intrinsic-size:auto 300px}#e{contain-intrinsic-width:150px}',
      '<div id=a class=s>some text</div><div id=b class=s>text</div><div id=c class=s>t</div><div id=d class=s>t</div><div id=e class=s>t</div><div id=w style="width:500px"><div id=f class=s>t</div></div>',
      (r, $) => [H($('a')), H($('b')), [W($('c')), H($('c'))], H($('d')), H($('e'))]);
    check('15 contain: size makes an element ignore its content: height 0; contain-intrinsic-size gives 100 as a block and 80 by 40 as an inline-block; auto 300px without content-visibility acts as 300; a width-only intrinsic size leaves a block at height 0',
      eq(c15, [0, 100, [80, 40], 300, 0]), JSON.stringify(c15));

    // 16. calc-size() and interpolate-size
    const c16 = scene('#a{width:max-content;width:calc-size(max-content, size + 20px)}#b{height:calc-size(auto, size * 2)}',
      `<div id=a>${TXT}</div><span id=t>${TXT}</span><div id=b>x<br>y</div><div id=c>x<br>y</div>`, (r, $) => [near(W($('a')), W($('t')) + 20), near(H($('b')), H($('c')) * 2)]);
    const tr = async (opt) => { const host = document.createElement('div'); lab.append(host); const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>#a{height:0;overflow:hidden;transition:height 10s;interpolate-size:${opt}}#a.o{height:auto}</style><div id=a><div style="height:100px">x</div></div>`;
      const a = root.getElementById('a'); rect(a); a.classList.add('o'); rect(a); const out = [a.getAnimations().length, H(a)]; host.remove(); return out; };
    const [t1, t2] = [await tr('allow-keywords'), await tr('numeric-only')];
    check('16 calc-size(max-content, size + 20px) is max-content plus 20 and calc-size(auto, size * 2) doubles the auto height; with interpolate-size: allow-keywords a height change to auto starts one transition (height below 100 at once), with numeric-only it starts none and jumps to 100',
      eq(c16, [true, true]) && t1[0] === 1 && t1[1] < 100 && t2[0] === 0 && t2[1] === 100, JSON.stringify([c16, t1, t2]));

    // 17. sizingReport(): audit CSS text
    const sizingReport = (cssText) => {
      const sheet = new CSSStyleSheet(); sheet.replaceSync(cssText); const rules = [...sheet.cssRules].filter(r => r instanceof CSSStyleRule);
      const out = { rules: rules.length, percentBoxOverflow: [], fitContentFunction: /\b(width|height|inline-size|block-size|max-width|min-width)\s*:\s*fit-content\(/.test(cssText), prefixedFillOnly: [], bodyHeightWithoutHtml: false };
      const globalBB = rules.some(r => /^(\*|html\b|:root\b)/.test(r.selectorText) && r.style.boxSizing === 'border-box');
      for (const r of rules) {
        const s = r.style, sel = r.selectorText;
        if (!globalBB && /%$/.test(s.width) && s.width !== '' && (s.padding !== '' || s.borderWidth !== '' || s.border !== '' || s.margin !== '' || s.paddingInline !== '') && s.boxSizing !== 'border-box') out.percentBoxOverflow.push(sel);
        }
      for (const m of cssText.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/-webkit-fill-available|-moz-available/.test(m[2]) && !/stretch/.test(m[2])) out.prefixedFillOnly.push(m[1].trim());
      const h100 = (re) => rules.some(r => re.test(r.selectorText) && /%$/.test(r.style.height));
      out.bodyHeightWithoutHtml = h100(/(^|,\s*)body\b/) && !h100(/(^|,\s*)(html|:root)\b/);
      return out; };
    window.sizingReport = sizingReport;
    const r17 = sizingReport('.a{width:100%;padding:8px}.b{width:-webkit-fill-available}.c{width:fit-content(20ch)}body{height:100%}.ok{width:100%;padding:8px;box-sizing:border-box}');
    check('17 sizingReport() on a flawed sheet finds a percentage width with padding and no border-box (unless a global reset sets it), a prefixed fill keyword with no stretch, the fit-content() function, and body at height:100% with no html rule; it does not flag the border-box rule',
      eq([r17.percentBoxOverflow, r17.prefixedFillOnly, r17.fitContentFunction, r17.bodyHeightWithoutHtml], [['.a'], ['.b'], true, true]), r17);

    const own = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    const rep = sizingReport(own);
    check('18 sizingReport() on this page\'s own CSS finds nothing: the percentage-width card is covered by the global border-box reset, the fill rule has stretch, there is no fit-content(), and html has the height:100% that body relies on',
      rep.rules >= 6 && rep.percentBoxOverflow.length === 0 && rep.prefixedFillOnly.length === 0 && !rep.fitContentFunction && !rep.bodyHeightWithoutHtml, JSON.stringify(rep));

    document.getElementById('sum').textContent = `${results.filter(Boolean).length} / ${results.length}`;
    console.log(rep);
  })();
</script>
```

How to use it: in the console, run `sizingReport('.x { width: 100%; padding: 8px }')` to see a percentage width flagged; change the `.card` rule's `box-sizing` reset to see check 18 fail; change a scene's `#c{width:max-content}` to `min-content` and predict the new widths before you reload.

---

## 8. Real-world applications

- **Cards and chips** that hug their content (`fit-content`, `width: max-content`) while their children use percentages safely.
- **Responsive images** with `max-width: 100%; height: auto`, knowing what they contribute to a `min-content` column or table cell.
- **Full-height app shells** with a flex column and `min-height: 100dvh` instead of percentage chains.
- **Form rows and inputs** that fill their cell with `stretch` instead of `100%` plus margins.
- **Aspect-ratio hacks** that use percentage padding (a ratio of width) and their modern replacement in L42.
- **Long lists** with `content-visibility: auto` and a `contain-intrinsic-size` so the scroll bar does not jump.
- **Expand/collapse panels** with `interpolate-size: allow-keywords` instead of `max-height` hacks.
- **Angular/React/Next.js**: a reusable component should declare an intrinsic preference (`width: fit-content`, `min-width: 0`) and use `stretch` or percentages only where the parent gives a reference; test it in a `min-content` flex or grid track, where percentage and replaced contributions change.

---

## 9. Alternatives and trade-offs

| Tool | Strength | Cost |
|---|---|---|
| Fixed lengths | predictable | not responsive to content |
| `fit-content` / `max-content` | hugs the content | can overflow a narrow parent |
| `min-content` | smallest safe width | words break at every opportunity |
| `width: 100%` | familiar | margins, padding and border overflow unless `border-box` |
| `width: stretch` | respects margins | newer; prefixed form for old engines; reported non-interoperability |
| `height: 100%` chains | works with a full chain | breaks silently when one ancestor is `auto` |
| Flex/grid stretch | no chain needed | needs a flex or grid parent |
| `min-height: 100dvh` | viewport-based | percentage children still have no reference |
| `contain-intrinsic-size` | stable layout for skipped content | an estimate; wrong guesses cause jumps |
| `calc-size()` / `interpolate-size` | animate to auto | Chromium only per the sources above |

---

## 10. Common mistakes and misconceptions

1. **Expecting a percentage child to widen its shrink-wrapped parent.** It is cyclic and treated as `auto` in pass one.
2. **Percentage padding or margin in a shrink-wrapped box**, then wondering why the text wrapped.
3. **`height: 100%` in an auto-height chain.** One indefinite ancestor makes it `auto`.
4. **`body { height: 100% }` without `html`.**
5. **`min-height: 100vh` as a reference for percentage children.** It is not one.
6. **Missing doctype.** Quirks mode resolves percentage heights differently.
7. **`width: 100%` plus margins or padding on a `content-box` element.**
8. **`img { max-width: 100% }` inside a `min-content` track or table cell**, collapsing to zero.
9. **Believing a flex row's min-content is its widest item.** With `nowrap` it is the sum.
10. **Using percentage padding for vertical space** and expecting it to follow height.
11. **Assuming `contain: size` keeps the content's height.** It is 0 without an intrinsic size.
12. **Putting `auto`, `min-content` or `max-content` inside `calc()`.** Use `calc-size()` (and a fallback).
13. **Relying on `fit-content()` as a `width`.** It did not parse in Chrome 153.
14. **Relying on `stretch` with no fallback** in browsers that only have the prefixed form.

---

## 11. Debugging techniques

1. In DevTools, read the **computed** size and the box-model diagram; for `auto` results look at which layout mode the parent uses (block, flex, grid).
2. Temporarily set the parent to `width: min-content`, then `max-content`, and watch the child: this shows its contributions.
3. For a percentage height that does nothing: walk up the ancestors and look for the first one without a definite height; `outline` each ancestor to see their heights.
4. `document.compatMode` in the console: `BackCompat` means quirks mode.
5. For a column that collapsed: look for `max-width: 100%` or `width: 100%` on an image or replaced element in a `min-content` context.
6. For overflow from `width: 100%`: check `box-sizing`, margins and borders; try `stretch`.
7. For a jumpy long list: check `contain-intrinsic-size` on skipped sections.
8. `CSS.supports('width', 'stretch')`, `CSS.supports('width', 'calc-size(auto, size)')` before relying on them.
9. Run `sizingReport()` on your CSS text.

---

## 12. Best practices

- Declare what a component wants (`fit-content`, `min-content`, `min-width: 0`) and let the parent decide.
- Use a global `box-sizing: border-box` reset and `stretch` (with a prefixed fallback) for fill-with-margins.
- Give percentage children a real reference: an explicit height, both insets on an absolute parent, or a flex or grid layout; never rely on a long `height: 100%` chain.
- Always write `<!doctype html>`.
- Use length-based paddings and margins inside shrink-wrapped boxes, or accept that the text will wrap.
- Use `img { max-width: 100%; height: auto }` and remember it contributes 0 at min-content.
- Reserve space for `content-visibility: auto` sections with `contain-intrinsic-size`.
- Put `interpolate-size: allow-keywords` on `:root` only if animating to `auto` is acceptable without Firefox and Safari support, and keep an instant fallback.

---

## 13. Exercises

Predict first, then check. E1–E12 were measured in Chrome 153 in the playground (checks 1–13 and 15).

Let `T` be the width of a paragraph's text on one line.

**E1.** A `width: max-content` parent contains `<p style="width: 50%">` with that text. Parent width? Child width?
<details markdown="1"><summary>Answer</summary>`T`; `T / 2`.</details>

**E2.** The child has `padding-inline: 10%` instead. Parent width? Does the text wrap?
<details markdown="1"><summary>Answer</summary>`T` (the percentage adds nothing); yes, it wraps because the content box is narrower than `T`.</details>

**E3.** A parent of children 100, 150 and 80px wide: `min-content` width for a flex row (`nowrap`), a flex row (`wrap`) and floats?
<details markdown="1"><summary>Answer</summary>330; 150; 150.</details>

**E4.** A `max-content` parent with a child `width: 100px; padding: 10px; border: 2px solid; margin: 5px` (content-box). Parent width?
<details markdown="1"><summary>Answer</summary>134.</details>

**E5.** A 300px-wide image in a `width: min-content` parent: parent width with no styles on the image, and with `max-width: 100%`?
<details markdown="1"><summary>Answer</summary>300; 0.</details>

**E6.** In a `float: left` parent, an image with `width: 50%` (natural 300px): parent width and image width?
<details markdown="1"><summary>Answer</summary>300; 150.</details>

**E7.** A child `height: 50%` in a parent that has only `min-height: 200px`: its height?
<details markdown="1"><summary>Answer</summary>`auto` (one line of content): the parent's height is not definite.</details>

**E8.** An absolutely positioned parent with `top: 0; bottom: 0` in a 300px box: a child `height: 50%`?
<details markdown="1"><summary>Answer</summary>150.</details>

**E9.** A flex row, auto height, with one stretched item and a 100px-tall sibling: the item's child at `height: 50%`?
<details markdown="1"><summary>Answer</summary>50 (against the stretched height).</details>

**E10.** `body { height: 100% }` and a child `height: 100%`, no `html` rule, in a 300px frame?
<details markdown="1"><summary>Answer</summary>One text line (`auto`): the chain is broken at `html`. With `html, body { height: 100% }`: 300.</details>

**E11.** Parent 300px wide; child with 10px side margins. Content width with `width: 100%`, with `width: stretch`?
<details markdown="1"><summary>Answer</summary>300 (overflowing the margin box); 280.</details>

**E12.** `contain: size` on an empty-content block with `contain-intrinsic-size: 200px 100px`: height? width? As an `inline-block` with `80px 40px`?
<details markdown="1"><summary>Answer</summary>Height 100; width the stretched block width; as an inline-block 80 by 40.</details>

---

## 14. Active recall (without looking)

1. What is a contribution, and what is it made of?
2. How do block, flex row (`nowrap`), flex row (`wrap`) and float parents combine their children's contributions?
3. What makes a percentage cyclic, and how is it treated in pass one?
4. What do percentage padding and margin contribute to a shrink-wrapped parent, and what happens after?
5. Why does `max-width: 100%` on an image change its parent's `min-content` size?
6. What is a definite size? Name four parents that give percentage heights a reference.
7. Why does `body { height: 100% }` alone not work?
8. How does `stretch` differ from `100%`?
9. What does `contain-intrinsic-size` do, and when does its `auto` keyword need `content-visibility`?
10. What does `calc-size()` add to `calc()`, and what does `interpolate-size` enable?

---

## 15. Interview preparation

1. **Why does my `height: 100%` do nothing?** An ancestor has no definite height; use a flex or grid layout or give the chain heights.
2. **What is the difference between intrinsic and extrinsic size?** Intrinsic comes from content (`min-content`, `max-content`), extrinsic from the context (a length, a stretch, a track).
3. **Why did my text wrap after I added percentage padding?** Percentage padding contributed 0 to the shrink-wrapped parent, then took space in pass two.
4. **What is the `min-content` width of a flex row?** The sum of the items' contributions if it does not wrap; the largest if it wraps.
5. **Why does an image collapse in a `min-content` column?** It is compressible (percentage `width` or `max-width`) and contributes 0.
6. **`width: 100%` or `stretch`?** `stretch` fills the space after margins; `100%` is the content width and overflows with margins and padding.
7. **What does quirks mode change?** Among other things, percentage heights resolve against the viewport; always use a doctype.
8. **How do you animate to `height: auto`?** `interpolate-size: allow-keywords` (Chromium) or `calc-size()`, with an instant fallback elsewhere.

---

## 16. Key takeaways

- Sizing is two passes: intrinsic questions first (min-content, max-content, contributions), then extrinsic answers.
- A parent's intrinsic size comes from its children's contributions, combined by layout type; a nowrap flex row adds them.
- A percentage in the same axis as the thing being measured is cyclic: treated as `auto` (or zero for padding, margin and min sizes) in pass one, resolved afterwards, which can make text wrap.
- Percentage heights need a definite reference: an explicit height, an absolute box with both insets, or a stretched flex or grid item; not `auto`, `min-height` or `max-height` alone.
- Compressible replaced elements (percentage width or `max-width`) contribute 0 to min-content.
- `stretch` fills the space after margins; `100%` does not.
- `contain: size` sizes as if empty; `contain-intrinsic-size` supplies the size; `calc-size()` and `interpolate-size` are Chromium-only so far.
- Always use a doctype; quirks mode changes percentage heights.

---

## 17. References

- Specifications: [CSS Box Sizing Module Level 3](https://www.w3.org/TR/css-sizing-3/), [CSS Box Sizing editor's draft (stretch, `calc-size()`, contribution rules)](https://drafts.csswg.org/css-sizing/).
- MDN: [`contain-intrinsic-size`](https://developer.mozilla.org/docs/Web/CSS/contain-intrinsic-size), [`calc-size()`](https://developer.mozilla.org/en-US/docs/Web/CSS/calc-size), [`interpolate-size`](https://developer.mozilla.org/docs/Web/CSS/Reference/Properties/interpolate-size).
- Guides: [Chrome: animate to `height: auto`](https://developer.chrome.com/docs/css-ui/animate-to-height-auto), [Chrome: calculate with intrinsic sizes](https://developer.chrome.com/docs/modern-web-guidance/guides/css/calculate-with-intrinsic-sizes).
- Support and engine notes: [caniuse: `width: stretch`](https://caniuse.com/mdn-css_properties_width_stretch), [explorer: `stretch`](https://web-platform-dx.github.io/web-features-explorer/features/stretch), [explorer: `contain-intrinsic-size`](https://web-platform-dx.github.io/web-features-explorer/features/contain-intrinsic-size), [blink-dev: intent to ship `stretch`](https://groups.google.com/a/chromium.org/g/blink-dev/c/SiZ2nDt3B9E), [Mozilla: intent to ship `-webkit-fill-available`](https://groups.google.com/a/mozilla.org/g/dev-platform/c/JCUC9RJ74M8), [CSSWG issue: cyclic percentages in min sizing properties](https://lists.w3.org/Archives/Public/public-css-archive/2024Sep/1175.html).

*Say `next` for Lesson 42 — Aspect Ratio, `object-fit`, Scroll Snap, Scroll Padding.*
