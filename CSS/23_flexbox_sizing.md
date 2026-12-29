---
layout: default
title: "Lesson 23 — Flexbox II: The Flex Sizing Algorithm"
---
# Lesson 23 — Flexbox II: The Flex Sizing Algorithm

> Module 8 — Flexbox in depth · Lesson 2 of 3 in this module
> Navigation: [Index](index.md) · [Roadmap](00_roadmap.md) · [Continuous learning notes](continuous_learning.md) · Previous: [Lesson 22 — Flexbox I: The Model](22_flexbox_model.md) · Next: Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging *(say `next`)*

**Prerequisites:** [Lesson 22](22_flexbox_model.md) (axes, free space, lines, `gap`), [Lesson 11](11_box_model.md) (`box-sizing`, `min-`/`max-` resolution), [Lesson 09](09_sizing_keywords_and_math.md) (min-content, max-content), [Lesson 13](13_overflow_replaced_containing_blocks.md) (scroll containers).

> Measured with Google Chrome for Testing 153.0.8010.12 (Linux, DPR 1), 2026-11-25, with `getBoundingClientRect()` and `getComputedStyle()`. Besides hand-written cases, the simplified JavaScript model in this lesson was compared with Chrome on **300 random single-line cases** (random basis, grow, shrink, min and max): 0 mismatches. Widths that depend on text (sections 4.5, 4.6 and 4.9) come from the fallback sans-serif font in my environment: compare the **patterns**, not the digits. The width of the long unbreakable word is written as "wide" (more than the container). Only Chrome was measured.

---

## 0. Warm-up retrieval (answer before reading on)

1. *(L22)* Write the formula for free space on the main axis. What do auto margins do with it before `justify-content` runs?
2. *(L22)* Three 150px items with `flex-shrink: 0` sit in a 300px container with `justify-content: center`. Where do they start?
3. *(L22)* Why does `align-content` do nothing in a one-line container?
4. *(L22)* What are the default `flex-grow`, `flex-shrink` and `flex-basis` of a flex item?
5. *(L13)* Which `overflow` values make an element a scroll container?
6. *(L11)* An element has `width: 300px; min-width: 400px; max-width: 200px`. What is its used width?
7. *(L09)* What are min-content and max-content for a paragraph of text?

(Answers: 1. container inner main size − sum of item outer sizes − gaps; auto margins absorb it first and `justify-content` then has nothing left · 2. at −75 (it overflows both sides; measured in L22) · 3. one line fills the whole cross size, so there are no lines to distribute (measured) · 4. `0`, `1`, `auto` · 5. anything but `visible` and `clip` · 6. 400px: `min-width` beats `max-width` (L11) · 7. min-content = longest unbreakable piece (every soft wrap taken), max-content = all on one line.)

---

## 1. Learning objectives

After this lesson you can:

1. Expand any `flex` shorthand to `flex-grow flex-shrink flex-basis`, including `1`, `0`, `auto`, `none`, `initial` and single-value forms.
2. Compute an item's **flex base size** and **hypothetical main size** (basis resolution order, `box-sizing`, percentage bases, `content`).
3. Run the **"resolve flexible lengths" loop** by hand: used flex factor, freezing, distributing positive and negative free space, clamping with `min-*`/`max-*`, and re-freezing.
4. Explain why shrinking is weighted by **shrink factor × inner base size**, and why growth is weighted only by grow factor.
5. State the **automatic minimum size** rule (`min-width: auto`), predict when an item refuses to shrink, and fix it with `min-width: 0` or `overflow`.
6. Explain why `flex: 1` columns are not always equal, and when `flex: 1 1 0` vs `flex: 1 1 auto` differs.
7. Predict the **container's own intrinsic size** (min-content, max-content, `fit-content`) and what happens in auto-height columns.
8. Apply this to the app-shell pattern, ellipsis in flex items, images as flex items, and Tailwind/Angular/React usage.

**Source classification used in this lesson**

| Topic | Status |
|---|---|
| `flex-grow`, `flex-shrink`, `flex-basis`, `flex` shorthand, resolving flexible lengths, automatic minimum size | **Standard** (CSS Flexible Box Layout Level 1, sections 7 and 9). Flexbox is Baseline widely available (since 2018-03-30, L22) and MDN lists `flex-basis` as widely available |
| `flex-basis: content`, `min-content`/`max-content`/`fit-content` bases | **Standard.** Chrome 153 accepted all of them in `CSS.supports()` and honoured `content` (measured). Firefox implemented `content` in Firefox 61 (Mozilla bug 1105111); caniuse shows the keyword per browser. Re-check before relying on it |
| Percentage `flex-basis` against an indefinite container behaves as `content` | **Standard** (MDN states it; measured here) |
| Automatic minimum size details for images/aspect-ratio items | **Standard but an interop area:** Mozilla bug 1827028 records a Chrome/Firefox difference for images with percentage widths. Not measured in Firefox here |
| Algorithm model in section 6 | **My simplification** of spec section 9.7 (no gaps, padding or content-based minimums). Verified against Chrome on 300 random cases, not against other engines |
| Tailwind / Angular / React details | **Framework behaviour**: verify in your version |

---

## 2. Context and motivation

Lesson 22 laid items out and shared the **free space**. This lesson answers the question that causes most flexbox bugs: **how big is each item, really?**

- Why do three `flex: 1` columns come out *unequal* when one has a long word?
- Why does my truncated text push the sidebar off screen instead of showing an ellipsis?
- Why does `width: 300px` sometimes mean 100px and sometimes mean more than 300px?
- Why does a scrolling main area in a column layout grow to its content and push the footer away?
- What does `flex: 1` actually *write*?

All of these are one algorithm applied with different inputs. Once you can run it by hand, flex stops being trial and error.

---

## 3. Conceptual explanation (mental model)

**1. Each item brings four numbers:** a starting size (**flex base size**, from `flex-basis`/`width`/content), a **grow** factor, a **shrink** factor, and a size **window** (`min-*` to `max-*`). The container brings one number: its **inner main size**.

**2. Two pictures: pouring and squeezing.**

- If the sum of (clamped) base sizes is **less** than the container: there is **positive** free space; items with `grow > 0` get a share *proportional to their grow factor* ("pour water into the gaps").
- If it is **more**: there is **negative** free space; items with `shrink > 0` give up a share *proportional to shrink factor × base size* ("squeeze, bigger items give more").

**3. The window can interrupt.** If an item hits its `max` while growing or its `min` while shrinking it is **frozen** at that size and the remaining space is shared among the others. The process repeats until nobody violates a limit.

**4. `min-width: auto` is a hidden `min`.** For ordinary items it means "never smaller than my content's minimum" (usually the longest unbreakable word). That is protective by default and is the source of the classic "flex item won't shrink" bug.

**5. Basis matters more than width.** With `flex-basis: 0` all items start at 0, so free space (all of it) is divided by grow factors: *proportions*. With `flex-basis: auto`, items start at their content/width and only the *leftover* is shared: *content plus a share*.

**6. The container needs a size too.** Flexing only happens against a **definite** main size. An auto-height column has none, so `flex-grow` has nothing to pour into and percentage bases fall back to content.

---

## 4. Technical explanation

### 4.1 The three properties and the `flex` shorthand

| Property | Initial | Meaning |
|---|---|---|
| `flex-grow` | `0` | share of positive free space (number ≥ 0; negative values are invalid: `CSS.supports('flex-grow','-1')` is `false`) |
| `flex-shrink` | `1` | weight in absorbing negative free space (number ≥ 0) |
| `flex-basis` | `auto` | the starting size in the main axis |

Computed expansions of the shorthand (all measured in Chrome 153):

| `flex:` | grow shrink basis | Common name |
|---|---|---|
| `initial` (also the default) | `0 1 auto` | "size by content, may shrink, never grow" |
| `auto` | `1 1 auto` | "size by content, share leftover both ways" |
| `none` | `0 0 auto` | "fully rigid" |
| `1` | `1 1 0%` | "equal shares" |
| `2` | `2 1 0%` | proportional shares |
| `0` | `0 1 0%` | basis 0, no growth |
| `1 1` | `1 1 0%` | two numbers = grow, shrink; basis defaults to **`0%`** |
| `0 1` | `0 1 0%` | |
| `0 0 100px` | `0 0 100px` | fixed 100px |
| `10px` | `1 1 10px` | a single length is the **basis** (grow and shrink become 1) |
| `1 100px` | `1 1 100px` | |
| `3 2 50%` | `3 2 50%` | |
| `content` | `1 1 content` | a lone `content` is read as a basis |

Rule of thumb from the table: **in the shorthand, an omitted basis is `0%`, not `auto`**, while an omitted grow/shrink is `1`. That asymmetry is why `flex: 1` and `flex-grow: 1` behave differently: the second leaves the basis at `auto` (section 4.2).

### 4.2 `flex-basis` and the flex base size

The **flex base size** is chosen in this order:

1. `flex-basis` if it is not `auto` (a length, a percentage, `content`, `min-content`, `max-content`, `fit-content`).
2. Otherwise the item's `width` (row) or `height` (column) if it is not `auto`.
3. Otherwise the item's **content size** (as if `max-content` along the main axis).

Measured, in a 500px row container:

| Declaration | Resulting basis/width |
|---|---|
| `width: 100px; flex-basis: 200px` | **200** (`flex-basis` wins over `width`) |
| `width: 100px; flex-basis: auto` | 100 |
| `width: 300px; flex-basis: content` | **0** (empty item: content size, `width` ignored) |
| `flex: 0 0 100px; padding: 0 20px` with `box-sizing: content-box` | **140** border-box (basis is the *content-box* size here) |
| `flex: 0 0 100px; padding: 0 20px` with `box-sizing: border-box` | **100** (basis follows `box-sizing`, like `width`) |

In a **column** container the main size is the height: `height: 50px; flex-basis: 100px` gave a 100px-tall item.

**Percentage bases** resolve against the container's inner main size: `flex: 1 1 50%` and `flex: 1 1 0%` in a 400px container gave 300px and 100px (200 + 100 and 0 + 100 of the leftover). In an **auto-height column**, `flex-basis: 50%` on an item with `height: 20px` produced **0** height: the percentage is indefinite, so the basis becomes `content` (MDN states this rule; here the empty content size replaced the declared `height`).

Keywords: `CSS.supports('flex-basis', v)` was true for `content`, `min-content`, `max-content`, `fit-content`, `10%` and `calc(10px + 5%)`.

### 4.3 Hypothetical main size and line breaking

The **hypothetical main size** is the flex base size **clamped by `min-*`/`max-*`**. Two uses:

- It decides the used flex factor (grow vs shrink, 4.4).
- In a wrapping container it decides **where lines break**: lines are filled with hypothetical sizes, *before* flexing. Measured, 400px container, `flex-wrap: wrap`: an item `flex: 1 0 150px; max-width: 100px` followed by two 150px items **fit on one line** (100 + 150 + 150 = 400) and the first stayed at 100px even though it can grow. Without the cap (150 + 150 + 150 = 450) the third would have wrapped.

### 4.4 Resolving flexible lengths (the loop)

Per flex line, with container inner main size `W` (a simplified, tested version of spec section 9.7):

1. **Used flex factor.** Sum the hypothetical sizes of all items. If the sum is **less than `W`**, use the **grow** factors; otherwise (equal or more) use the **shrink** factors.
2. **Freeze inflexible items.** An item is frozen at its hypothetical size if its factor is 0, or (growing) its base size is larger than its hypothetical size, or (shrinking) its base size is smaller than its hypothetical size.
3. **Remember the initial free space** `W − (frozen sizes + unfrozen base sizes)`.
4. **Loop:**
   1. Free space now = `W − (frozen sizes + unfrozen base sizes)`. If the *sum of unfrozen grow factors is below 1*, cap it at `initial free space × that sum`.
   2. **Distribute.** Growing: each unfrozen item gets `base + free × grow / Σgrow`. Shrinking: each gets `base + free × (shrink × base) / Σ(shrink × base)` (`free` is negative).
   3. **Clamp** every unfrozen item to its `min`/`max`. Let *total violation* = Σ(clamped − unclamped).
   4. **Freeze:** if the total is 0, freeze everything; if positive, freeze the items that hit a **min**; if negative, freeze the items that hit a **max**. Repeat until all are frozen.

**Measured cases (all 500px or noted):**

*Growing.*

| Case | Result |
|---|---|
| Bases 100/100/100, grow 1/2/0 | **166.7, 233.3, 100** (200 free: 1/3 and 2/3 to the first two) |
| Bases 100/100, grow 0.2/0.3 | **160, 190**: the sum of factors is 0.5, so only half of the 300px free space is distributed (the rest stays empty) |
| `flex: 1 1 0` ×3, one with longer text | 166.7 each: equal because the basis is 0 and the text fits |
| `flex: 1 1 auto` with widths auto/200/100 (empty first) | **66.7, 266.7, 166.7**: bases 0/200/100, then the same 66.7 of leftover each |
| Five `flex: 1 1 150px` in a wrapping 400px container | lines of 2, 2, 1 items: widths **200, 200, 200, 200, 400** (each line is flexed on its own) |
| `flex: 1 1 100px` ×3 in 600px, first has `max-width: 150px` | **150, 225, 225**: the first hit `max` and froze, the other two split the rest |
| First two `max-width: 150px`, third `flex: 0 0 100px` in 600px | **150, 150, 100**: all frozen with 200px of free space **left over** (nothing is allowed to grow) |

*Shrinking.*

| Case | Result |
|---|---|
| 200px container, bases 300/100, shrink 1/1 | **150, 50**: deficit 200 split 3:1 (weights are `shrink × base` = 300:100) |
| Same, shrink 1 on the 300 and **0** on the 100 | **100, 100**: the rigid item keeps 100, the other absorbs all 200 |
| Same, shrink **3** on the 300, 1 on the 100 | **120, 80**: weights 900:100 |
| 300px, three items `flex: 0 1 50%` (or `width: 50%`, shrink 1) | **100, 100, 100** |
| 300px, bases 200/200/200, `flex: 1 1 200px`, first `min-width: 180px` | **180, 60, 60**: first froze at its `min`, the rest absorbed the remaining deficit |

**The weight uses the *inner* base size.** Container 300px; item A: `width: 200px; box-sizing: border-box; padding: 0 50px` (inner base 100) and item B: `width: 200px` (inner base 200). Total 400, deficit 100. Result **A 166.7, B 133.3** (shrinks 33.3 and 66.7, ratio 100:200). Weighting by outer size would have been 150/150. So padding and border don't shrink and don't count in the weight.

### 4.5 The automatic minimum size (`min-width: auto` / `min-height: auto`)

Initial value of `min-width`/`min-height` is `auto`. For a flex item it resolves like this (spec "implied minimum size", paraphrased):

- If the item is a **scroll container** (`overflow` other than `visible`/`clip`) in the main axis: **0**.
- Otherwise: the **smaller of** its *specified size suggestion* (its `width`/`height` if definite) and its *content size suggestion* (its min-content size), also capped by `max-width`/`max-height` if definite. Items with an intrinsic aspect ratio (images) add a *transferred size suggestion*.

Note that computed `min-width` still reads `auto` on a scroll container (measured: `auto` for `overflow: hidden`), but the used minimum is 0.

Measured, container `display: flex; width: 100px`, one item containing a 34-letter unbreakable word (call its natural width *wide*, more than 100):

| Item | Item width |
|---|---|
| default | **wide** (overflows the container) |
| `min-width: 0` | **100** |
| `overflow: hidden` | **100** |
| `overflow: auto` | **100** (`scrollWidth` > `clientWidth`: the content scrolls inside) |
| `overflow: clip` | **wide**: `clip` doesn't make a scroll container, so `auto` still means content |
| `width: 50px` | **50**: the specified size suggestion (50) is smaller than the content (wide), so the minimum is 50 and the content overflows the item |
| `width: 500px` | **wide**, not 100: the minimum is `min(500, wide)` = wide, so a 500px item shrank to its content, no further |
| `max-width: 60px` | **60** (the max caps the minimum too) |
| text "two words here" | 100 wide, two lines: it can shrink to its min-content (the longest word) |

**Column direction** has the same rule for `min-height: auto`. Container `flex-direction: column; height: 100px`, item with a 300px tall child: default → item stays **300px** (overflows); `overflow: auto` → **100px** (scrolls); `min-height: 0` → 100px.

**Consequences measured:**

- **`flex: 1` isn't "equal widths".** Three `flex: 1` items with `white-space: nowrap` text ("aa", a long sentence, "bbbb") in 400px: the long one kept its min-content (192.1px) and the other two split the rest (103.9 and 104). Equality holds only while nobody's minimum is above their share. `min-width: 0` restores equal shares at the price of overflow or clipping.
- **Two items, `flex: 1` each, 300px container, one holding a long unbreakable word:** the first item was wide and the second got only the remainder (squeezed). With `min-width: 0` on the first item: **150 and 150**.
- **Ellipsis.** In a 200px row with a 50px sibling: ellipsis applied directly on the flex item (`flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis`) gave **150** (works: the item is a scroll container, minimum 0). The same ellipsis on a **child** of the item left the item at ≈400px (it grew to the text, overflowing): the *item* still has `min-width: auto`. Adding **`min-width: 0` on the item** gave 150.
- **Engines can differ on images.** Mozilla bug 1827028 documents Firefox using a minimum of 0 for an image flex item with a percentage `width`, where Chrome used `min(specified, content)`. Test images in your engines.

### 4.6 `flex: 1` vs `auto` vs `none` vs `initial`

Three items in a 400px row (`white-space: nowrap`, content "aa", "a much longer piece of text", "bbbb"), measured:

| `flex:` | Widths | Behaviour |
|---|---|---|
| `1` (`1 1 0%`) | 103.9, 192.1, 104 | equal shares, except the long item can't go below its min-content |
| `auto` (`1 1 auto`) | 69.3, 243.6, 87.1 | content size **plus** an equal share of what is left |
| `none` (`0 0 auto`) | 17.8, 192.1, 35.6 | content sizes, no flexing (leftover stays empty) |
| `initial` (`0 1 auto`) | 17.8, 192.1, 35.6 | content sizes; would shrink if there were not enough room |
| `1 1 auto; min-width: 0` | 69.3, 243.6, 87.1 | same as `auto` here (nothing needed to shrink) |

### 4.7 Auto margins, grow and `justify-content`

Positive free space is consumed in this order: **flexible lengths (grow) first, then auto margins, then `justify-content`.** Measured: `flex: 1` on one item and `margin-left: auto` on another: widths 350 and 50, and the auto margin was 0 (the grow item took everything). Auto margins only act when no item can grow into the space.

### 4.8 Column containers and definite sizes

- **Auto-height column.** The container's height is the sum of its items' hypothetical sizes, and flexing has no definite container size to work against. Measured: two items with `height: 50px; flex: 1 1 0` and `flex: 2 1 0` in an auto-height column had height **0 each**: the basis `0` replaced `height: 50px`, and the container's height was computed from those zero sizes. Give the container a definite height if you want `flex-grow` to fill it.
- **Definite height.** In a 300px-tall column, two items with `height: 50px; flex: 1` and `flex: 2` came out **100px and 200px** (free space split 1:2 from basis 0). With a rigid first item (`height: 50px; flex-basis: 100px`, no grow) followed by `flex: 1 1 auto`, the sizes were **100 and 200**: the basis beat `height`, and the second item took the rest.
- **The app-shell pattern.** Column container 400px tall; header 50px `flex: none`; main `flex: 1; min-height: 0; overflow: auto` holding 2000px of content; footer 40px `flex: none`: heights **50, 310, 40**, and main scrolls. The same layout with plain items (main `flex: 1` with 2000px of content, no `min-height`, no `overflow`; empty 50px header and 40px footer left shrinkable) gave **0, 2000, 0**: main grew to its content, overflowed the container, and the empty header and footer shrank to 0. In a two-item test (50px header + main with 900px content in a 300px column), main got **250** with either `overflow: auto` alone or `min-height: 0` plus `overflow: auto`, and **900** with neither: **the scrolling child needs a used minimum of zero**, which a scroll container gets automatically.

### 4.9 The container's own intrinsic size

Two items with texts "aaa bbb" and "cc dddd", measured (widths of the container):

| Container | Width |
|---|---|
| `display: flex; width: min-content` (nowrap) | **62** = sum of the items' min-content widths (27 + 36) |
| `flex-wrap: wrap; width: min-content` | **36** = the **largest** min-content (items stack: 64px tall) |
| `width: max-content` | **114** = sum of max-content widths |
| `width: fit-content; max-width: 100px` | 100 |
| `display: inline-flex` | 114 (shrink-to-fit) |

So the nowrap container's min-content is the *sum* of its items' minimums (it can't wrap), a wrapped container's is the *largest* one.

### 4.10 Cross-axis stretch meets sizing: images

A 100×50 `<img>` in a `height: 200px` row container: default `align-items: stretch` made it **400×200** (it stretched in height and the aspect ratio produced the width; it did not stay 100×50). With `align-items: flex-start` it stayed **100×50** at the top, and with `align-self: center` it stayed 100×50 centered vertically (top 75). Set `align-self`/`align-items` explicitly, or give the image a size, whenever an image is a flex item.

---

## 5. Syntax and examples

```css
/* Equal columns that may still be held open by content (see 4.5) */
.cols > * { flex: 1; min-width: 0; }

/* Content-sized items that share leftover space */
.toolbar > .grow { flex: auto; }

/* A fixed sidebar and a fluid main */
.sidebar { flex: 0 0 16rem; }          /* never grows or shrinks */
.main    { flex: 1; min-width: 0; }    /* takes the rest, allowed to shrink below content */

/* Truncated label next to an icon: the ITEM needs min-width: 0 */
.row     { display: flex; gap: .5rem; }
.label   { flex: 1; min-width: 0; }
.label > span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

/* App shell: header, scrolling main, footer */
.app     { display: flex; flex-direction: column; height: 100dvh; }
.app > header, .app > footer { flex: none; }
.app > main { flex: 1; min-height: 0; overflow: auto; }

/* Responsive card grid that wraps, with a gap included in the basis */
.cards   { display: flex; flex-wrap: wrap; gap: 20px; }
.cards > * { flex: 0 0 calc((100% - 40px) / 3); }   /* 3 per row; last row not stretched */

/* Same, but let the last row fill: */
.cards-fill > * { flex: 1 1 12rem; }                /* an item alone on the last line grows to fill it */

/* Rigid icon beside text */
.icon { flex: none; }
```

```html
<div class="row">
  <img class="icon" src="/a.svg" width="24" height="24" alt="">
  <div class="label"><span>A very long file name that should end with an ellipsis.pdf</span></div>
  <button>Open</button>
</div>
```

---

## 6. Step-by-step behavior

### 6.1 The algorithm as code

This is the model used in the playground (section 7). It covers one line, no gaps or padding, explicit `min`/`max` (it ignores the automatic content-based minimum). Compared with Chrome on 300 random cases it matched every time.

```js
function flexModel(W, items) {                 // items: { basis, grow, shrink, min, max }
  const clamp = (v, it) => Math.max(it.min, Math.min(v, it.max));   // min wins over max
  const hyp = items.map(it => clamp(it.basis, it));                 // hypothetical sizes
  const growing = hyp.reduce((a, b) => a + b, 0) < W;               // 1. used flex factor
  const size = items.map(it => it.basis), frozen = items.map(() => false);
  items.forEach((it, k) => {                                        // 2. freeze inflexible items
    const factor = growing ? it.grow : it.shrink;
    if (factor === 0 || (growing && it.basis > hyp[k]) || (!growing && it.basis < hyp[k])) {
      frozen[k] = true; size[k] = hyp[k];
    }
  });
  const free0 = W - items.reduce((a, it, k) => a + (frozen[k] ? size[k] : it.basis), 0);  // 3.
  for (let guard = 0; guard < 20 && frozen.some(f => !f); guard++) {                     // 4. loop
    let free = W - items.reduce((a, it, k) => a + (frozen[k] ? size[k] : it.basis), 0);
    const open = items.map((_, k) => k).filter(k => !frozen[k]);
    if (growing) {
      const sum = open.reduce((a, k) => a + items[k].grow, 0);
      if (sum < 1) free = Math.min(free0 * sum, free);
      open.forEach(k => size[k] = items[k].basis + (sum > 0 ? free * items[k].grow / sum : 0));
    } else {
      const sum = open.reduce((a, k) => a + items[k].shrink * items[k].basis, 0);
      open.forEach(k => size[k] = items[k].basis + (sum > 0 ? free * items[k].shrink * items[k].basis / sum : 0));
    }
    let total = 0;
    const viol = open.map(k => { const c = clamp(size[k], items[k]); total += c - size[k]; return [k, c - size[k]]; });
    open.forEach(k => size[k] = clamp(size[k], items[k]));
    viol.forEach(([k, v]) => { if (total === 0 || (total > 0 && v > 0) || (total < 0 && v < 0)) frozen[k] = true; });
  }
  return size;
}
```

### 6.2 Worked trace: growing with a max

`W = 600`; three items `flex: 1 1 100px`; item 1 has `max-width: 150px`.

1. Hypothetical sizes 100, 100, 100 → sum 300 < 600 → **grow** factors.
2. No item is inflexible (grow 1, bases equal their hypothetical sizes).
3. Initial free space = 600 − 300 = 300.
4. **Loop 1:** free = 300, Σgrow = 3 → each item `100 + 300 × 1/3 = 200`. Clamp: item 1 → 150 (violation −50), the others unchanged. Total violation = −50 (negative) → freeze the items that hit a **max**: item 1 is frozen at 150.
5. **Loop 2:** free = 600 − (150 + 100 + 100) = 250, Σgrow = 2 → `100 + 125 = 225` each. No violations → freeze all.
6. Result **150, 225, 225** (matches the measurement).

### 6.3 Worked trace: shrinking with a min

`W = 300`; three items `flex: 1 1 200px`; item 1 has `min-width: 180px`.

1. Sum = 600 ≥ 300 → **shrink** factors.
2. No frozen items (shrink 1, basis equals hypothetical size).
3. **Loop 1:** free = −300; weights `shrink × base` are equal (200 each) → each `200 − 100 = 100`. Clamp: item 1 → 180 (+80). Total violation +80 (positive) → freeze the items that hit a **min**: item 1 at 180.
4. **Loop 2:** free = 300 − (180 + 200 + 200) = −280 → the other two get `200 − 140 = 60`. No violations.
5. Result **180, 60, 60** (matches).

### 6.4 Where the automatic minimum fits

The model uses an explicit `min`. In the browser, `min-width: auto` supplies a **default `min`** for every item that isn't a scroll container: its min-content (capped by a definite `width`/`max-width`). That is the only difference between "the model" and a real page, and it is exactly what makes a long word stop an item at 4.5's "wide" width.

---

## 7. Visual demonstration

Save as `flex-sizing-playground.html` and open it in any browser. It runs the real browser layout on the three items **and** the model from section 6.1, and prints both so you can see they agree. Edit one number at a time and predict the result first.

```html
<!doctype html><meta charset="utf-8">
<title>Flex sizing: browser vs model</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { font: 14px system-ui; margin: 1rem; }
  table { border-collapse: collapse; margin-bottom: 1rem; }
  td, th { padding: .2rem .4rem; text-align: right; }
  input { width: 4.5rem; }
  #box { display: flex; height: 40px; background: #eef; outline: 2px dashed #99c; margin-bottom: .5rem; }
  #box > div { background: #5b8def; color: #fff; text-align: center; line-height: 40px; overflow: hidden; }
  #box > div:nth-child(2) { background: #e0793a; }
  #box > div:nth-child(3) { background: #3aa26b; }
  pre { background: #f6f6f6; padding: .5rem; }
</style>
<label>container width (px) <input id="W" type="number" value="600"></label>
<table id="t">
  <tr><th>item<th>flex-basis<th>flex-grow<th>flex-shrink<th>min-width<th>max-width (blank = none)</tr>
  <tr><th>1<td><input value="100"><td><input value="1"><td><input value="1"><td><input value="0"><td><input value="150"></tr>
  <tr><th>2<td><input value="100"><td><input value="1"><td><input value="1"><td><input value="0"><td><input value=""></tr>
  <tr><th>3<td><input value="100"><td><input value="1"><td><input value="1"><td><input value="0"><td><input value=""></tr>
</table>
<div id="box"><div>1</div><div>2</div><div>3</div></div>
<pre id="out"></pre>
<script>
// Simplified single-line "resolve flexible lengths" (CSS Flexbox 9.7): no gaps, no padding, explicit min/max.
function flexModel(W, items) {
  const n = items.length, clamp = (v, it) => Math.max(it.min, Math.min(v, it.max));
  const hyp = items.map(it => clamp(it.basis, it));
  const growing = hyp.reduce((a, b) => a + b, 0) < W;
  const size = items.map(it => it.basis), frozen = items.map(() => false);
  items.forEach((it, k) => {                                   // freeze inflexible items
    const factor = growing ? it.grow : it.shrink;
    if (factor === 0 || (growing && it.basis > hyp[k]) || (!growing && it.basis < hyp[k])) { frozen[k] = true; size[k] = hyp[k]; }
  });
  const free0 = W - items.reduce((a, it, k) => a + (frozen[k] ? size[k] : it.basis), 0);
  for (let guard = 0; guard < 20 && frozen.some(f => !f); guard++) {
    let free = W - items.reduce((a, it, k) => a + (frozen[k] ? size[k] : it.basis), 0);
    const open = items.map((_, k) => k).filter(k => !frozen[k]);
    if (growing) {
      const sum = open.reduce((a, k) => a + items[k].grow, 0);
      if (sum < 1) free = Math.min(free0 * sum, free);
      open.forEach(k => size[k] = items[k].basis + (sum > 0 ? free * items[k].grow / sum : 0));
    } else {
      const sum = open.reduce((a, k) => a + items[k].shrink * items[k].basis, 0);
      open.forEach(k => size[k] = items[k].basis + (sum > 0 ? free * items[k].shrink * items[k].basis / sum : 0));
    }
    let total = 0; const viol = open.map(k => { const c = clamp(size[k], items[k]); total += c - size[k]; return [k, c - size[k]]; });
    open.forEach(k => size[k] = clamp(size[k], items[k]));
    viol.forEach(([k, v]) => { if (total === 0 || (total > 0 && v > 0) || (total < 0 && v < 0)) frozen[k] = true; });
  }
  return size;
}

  const box = document.getElementById('box'), out = document.getElementById('out'), W = document.getElementById('W');
  const rows = [...document.querySelectorAll('#t tr')].slice(1);
  function update() {
    const items = rows.map(r => { const v = [...r.querySelectorAll('input')].map(i => i.value);
      return { basis: +v[0], grow: +v[1], shrink: +v[2], min: +v[3], max: v[4] === '' ? Infinity : +v[4] }; });
    box.style.width = W.value + 'px';
    [...box.children].forEach((el, k) => { const it = items[k];
      el.style.flex = `${it.grow} ${it.shrink} ${it.basis}px`;
      el.style.minWidth = it.min + 'px'; el.style.maxWidth = isFinite(it.max) ? it.max + 'px' : 'none'; });
    const dom = [...box.children].map(e => e.getBoundingClientRect().width);
    const m = flexModel(+W.value, items);
    out.textContent = items.map((_, k) => `item ${k + 1}: browser ${dom[k].toFixed(1)}px   model ${m[k].toFixed(1)}px   ${Math.abs(dom[k] - m[k]) < 0.02 ? 'match' : 'DIFFERENT'}`).join('\n')
      + `\nsum of items ${dom.reduce((a, b) => a + b, 0).toFixed(1)}px of ${W.value}px`;
  }
  document.querySelectorAll('input').forEach(i => i.addEventListener('input', update));
  update();
</script>
```

**Things to try (predict first):**

1. Defaults: 600px, bases 100, grow 1, max 150 on item 1 → predict 150/225/225.
2. Set the container to 300 and `min-width` 180 on item 1 → 180/60/60 (you now see the shrink loop).
3. Set all grows to `0.2` → how much of the free space is used?
4. Set shrink 0 on item 1 and container 200 with bases 100 → what happens to the others?
5. Bases 300 and 100, shrink 1 and 1, container 200 → 150 and 50; change item 1's shrink to 3.

---

## 8. Real-world applications

- **App shells and dashboards:** fixed header/footer, `flex: 1; min-height: 0; overflow: auto` main.
- **Sidebar + content:** `flex: 0 0 16rem` and `flex: 1; min-width: 0` (the `min-width: 0` is what lets tables and `pre` blocks scroll inside instead of widening the page).
- **Truncated text in rows** (file lists, table-like rows): the text container needs `min-width: 0`.
- **Equal-height cards in a row:** the default `stretch`, with the card's own column + `margin-top: auto` for footers.
- **Button groups and toolbars:** `flex: none` for icons, `flex: 1` for the filler.
- **Wrapping tag clouds and card grids:** basis with `calc()`, `gap`.
- **Input groups:** `flex: 1` input with `min-width: 0` between rigid affixes.

---

## 9. Alternatives and trade-offs

| Need | Flexbox sizing | Alternative |
|---|---|---|
| Equal columns regardless of content | `flex: 1 1 0; min-width: 0` (content may overflow) | Grid `repeat(3, minmax(0, 1fr))` (Lesson 25) |
| Content-sized track plus fluid track | `flex: none` + `flex: 1` | Grid `auto 1fr` |
| Wrapping with aligned columns | wrapped lines flex independently, last row stretches or stays ragged | Grid `repeat(auto-fill, minmax(12rem, 1fr))` (Lesson 26) |
| Fixed ratio of widths | `flex: 2` / `flex: 1` (only exact if nothing hits a minimum) | `fr` units |
| Item that must not shrink | `flex: none` / `flex-shrink: 0` | `min-width: max-content` |
| Truncation | `min-width: 0` on the item | `overflow: hidden` on the item |

`fr` in grid has the same "minimum content" trap (`1fr` = `minmax(auto, 1fr)`), covered in Lesson 25.

---

## 10. Common mistakes and misconceptions

1. **"`flex: 1` gives equal widths."** Only when no item's minimum is larger than its share (measured: 103.9 / 192.1 / 104).
2. **Using `flex-grow: 1` and expecting `flex: 1`.** `flex-grow` leaves the basis at `auto` (leftover is added to content size); `flex: 1` sets basis `0%`.
3. **Forgetting `min-width: 0`** on a flex item that holds long text, a `pre`, a table or an input. The item widens the page (measured: ellipsis on a child left the item at ≈400px in a 200px container).
4. **Putting `min-width: 0` on the wrong element.** It must be on the **flex item**, not (only) on the child with `text-overflow`.
5. **`width` that "doesn't work".** In a row container, `flex-basis` beats `width`, and `flex-shrink: 1` can make the used width smaller than `width`. Use `flex: 0 0 <width>` for a rigid size.
6. **Scroll areas in columns that grow instead of scrolling.** The flexible child needs `min-height: 0` (or its own `overflow`), as in the app shell (measured: 2000px without, 310px with).
7. **`flex: 1` inside an auto-height column.** Basis 0 collapses items (measured 0 and 0); the container height is auto, so there is no free space to share.
8. **`flex-basis: 50%` in an auto-height column.** The percentage is indefinite and behaves as `content` (measured: the declared height was ignored).
9. **Forgetting that padding and border don't shrink.** Shrink weights use the inner base size, so heavily padded items shrink less than their outer size suggests (measured 166.7 vs 133.3).
10. **Using `flex-grow` fractions below 1 total** and wondering why the line isn't full (measured 0.2 + 0.3: half of the free space).
11. **Images as flex items** stretching (measured 100×50 → 400×200): set `align-self` or dimensions.
12. **Assuming `overflow: clip` fixes `min-width: auto`.** It doesn't (measured: still the content width); `hidden`, `auto` and `scroll` do.
13. **Relying on percentage widths for images in flex items across browsers** (Mozilla bug 1827028: Firefox and Chrome differ on the automatic minimum size).

---

## 11. Debugging techniques

1. **Read the three numbers per item:** `getComputedStyle(item)` for `flexGrow`, `flexShrink`, `flexBasis`; then `getBoundingClientRect().width`. The `flexReport($0)` helper from Lesson 22 prints all of them.
2. **Find the minimum that stops shrinking.** Set `min-width: 0` temporarily on the item that won't shrink. If it now fits, `min-width: auto` was the cause; then decide between `min-width: 0` (allow overflow/clipping inside), `overflow: hidden/auto` on the item, or letting the content wrap.
3. **Check the container's size definiteness.** In a column, if `flex-grow` or `%` bases do nothing, the container height is auto.
4. **DevTools:** the Computed pane shows the used width after flexing; the flex overlay shows free space; hovering the `flex` badge highlights items. In recent DevTools versions the Styles pane can also show whether an item is growing or shrinking (look for the flex helper icons; exact UI changes by version).
5. **Reproduce with the playground** (section 7): enter your bases, grows, shrinks, mins and maxes; if the model and the browser disagree, an automatic minimum or padding is involved.
6. **Binary search the CSS:** remove `flex`, then `width`, then `min-width`, then `overflow` one at a time and re-measure.

---

## 12. Best practices

- Prefer the **`flex` shorthand** (`flex: 1`, `flex: auto`, `flex: none`, `flex: 0 0 16rem`) over separate longhands; it resets all three consistently.
- **Pair `flex: 1` with `min-width: 0`** whenever the item may contain long text, code, tables or inputs.
- Use `flex: none` for things that must not move (icons, avatars, fixed sidebars), not `width` alone.
- Put `flex: 1; min-height: 0; overflow: auto` on the scrolling child of a column layout.
- Include the **gap** in wrapped bases: `calc((100% - 2 * gap) / 3)`.
- For truly equal tracks use **grid** (`minmax(0, 1fr)`), not flex.
- Don't hide layout bugs with `overflow: hidden` on the container; fix the item.
- Keep `box-sizing: border-box` globally so `flex-basis` and `width` include padding.

---

## 13. Exercises

*(Do these before opening the answers. Nothing here is marked complete until you tell me you did it.)*

**E1 — Expand it.** Give `flex-grow flex-shrink flex-basis` for: `flex: 1`, `flex: auto`, `flex: none`, `flex: 0`, `flex: 10px`, `flex: 1 100px`. Then say which of them leaves an auto basis.

**E2 — Pour.** 500px row; bases 100px, 100px, 100px; grow 1, 2, 0. Widths?

**E3 — Fractions.** 500px row; two items with basis 100px and `flex-grow: .2` and `.3`. Widths? How much space is left empty?

**E4 — Squeeze.** 200px row; items with bases 300px and 100px. Widths for (a) shrink 1 and 1, (b) shrink 3 and 1, (c) shrink 1 and 0.

**E5 — Freeze.** (a) 600px, three `flex: 1 1 100px` items, the first with `max-width: 150px`. (b) 300px, three `flex: 1 1 200px` items, the first with `min-width: 180px`. Widths? Write each loop iteration.

**E6 — Won't shrink.** A 100px row container holds one item with an unbreakable 34-letter word. Predict the width of the item in each case (say "wide" for the word's natural width): default; `min-width: 0`; `overflow: hidden`; `overflow: clip`; `width: 50px`; `width: 500px`.

**E7 — Not equal.** Three `flex: 1` items with `white-space: nowrap` and texts "aa", "a much longer piece of text", "bbbb" in a 400px container. Are the widths equal? Explain, and give two fixes with their costs.

**E8 — Ellipsis.** Three versions in a 200px row with a rigid 50px sibling: (a) the item itself has `flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis`; (b) the item has `flex: 1` and a child `span` with those ellipsis styles; (c) as (b) plus `min-width: 0` on the item. Predict the item width of each and explain.

**E9 — App shell.** Column container 400px tall: header 50px, main with 2000px of content, footer 40px. Give the CSS so main scrolls, and say what happens to main's height if you remove the `min-height: 0` and `overflow` from it.

**E10 — Card grid.** A 400px container with `gap: 20px`. Make four cards three per row (items 120px wide) and say where card 4 goes. Then switch to `flex: 1 1 150px` with five cards and predict the widths. Finally write the Tailwind classes for `flex: 1`, `flex: auto`, `flex: none`, `flex-grow: 0`, `flex-shrink: 0`, `min-width: 0`.

<details markdown="1">
<summary>Self-check answers (open only after attempting)</summary>

- **E1:** `1` → `1 1 0%`; `auto` → `1 1 auto`; `none` → `0 0 auto`; `0` → `0 1 0%`; `10px` → `1 1 10px`; `1 100px` → `1 1 100px` (all measured). Only `auto` and `none` leave the basis `auto`.
- **E2:** free space 200; grow sum 3: **166.7, 233.3, 100** (measured).
- **E3:** factors sum to 0.5, so only 50% of the 300px free space is used: **160 and 190**; 150px stays empty (measured).
- **E4:** (a) **150, 50** (weights 300:100 of the 200px deficit); (b) **120, 80** (weights 900:100); (c) **100, 100** (the 100px item can't shrink, so the other takes all 200). All measured.
- **E5:** (a) Loop 1: free 300 → 200 each; item 1 clamps to 150 (−50) → total negative → freeze item 1. Loop 2: free 250, Σgrow 2 → 225 each. **150, 225, 225**. (b) Loop 1: free −300 → 100 each; item 1 clamps to 180 (+80) → total positive → freeze item 1. Loop 2: free −280 → 60 each. **180, 60, 60**. (Both measured and traced in 6.2/6.3.)
- **E6:** default **wide**; `min-width: 0` **100**; `overflow: hidden` **100**; `overflow: clip` **wide**; `width: 50px` **50**; `width: 500px` **wide** (the minimum is `min(500, content)`, and a 500px item shrinks to its content, not to 100). All measured.
- **E7:** No. The long item keeps its min-content (measured 192.1px); the other two split the remaining 207.9px (103.9 and 104). Fixes: `min-width: 0` (equal widths, but the long text overflows or must be clipped/ellipsized) or let the text wrap (remove `nowrap`; then min-content is the longest word).
- **E8:** (a) **150**: the item is a scroll container (`overflow: hidden`), so its minimum is 0 and the ellipsis shows. (b) **about 400** (the text width): the item itself still has `min-width: auto` (content size), so it widens past the container. (c) **150**: `min-width: 0` on the item lets it shrink and the child's ellipsis works. All measured.
- **E9:** `.app { display: flex; flex-direction: column; height: 400px } header { flex: none } main { flex: 1; min-height: 0; overflow: auto } footer { flex: none }` → heights **50, 310, 40** (measured). Without `min-height: 0` and `overflow`, main's automatic minimum is its content height, so main became **2000px** and overflowed the container (measured; the empty header/footer, being shrinkable, collapsed to 0).
- **E10:** `.card { flex: 0 0 calc((100% - 40px) / 3) }`: width **120** each at lefts 0, 140, 280; **card 4 on row 2 at left 0, top 50** (30px height + 20px gap; measured). With five `flex: 1 1 150px` cards (no gap) in 400px: lines of 2, 2, 1 → **200, 200, 200, 200, 400** (measured). Tailwind: `flex-1`, `flex-auto`, `flex-none`, `grow-0`, `shrink-0`, `min-w-0` (verify the class set in your Tailwind version; `flex-1` maps to `flex: 1 1 0%`).

</details>

---

## 14. Active recall (without looking)

1. Expand `flex: 1`, `flex: auto`, `flex: none`, `flex: 0 1`. What basis does an omitted basis in the shorthand get?
2. In which order is a flex base size chosen? What does `flex-basis` beat?
3. What is the hypothetical main size and where is it used besides flexing?
4. Describe the loop of "resolving flexible lengths" in four steps.
5. What weights positive free space? What weights negative free space, and why does padding matter?
6. What happens when the sum of grow factors is less than 1?
7. State the automatic minimum size rule. Which `overflow` values reset it to 0? Does `overflow: clip`?
8. Why can `flex: 1` columns be unequal, and what are the two fixes?
9. Where must `min-width: 0` go for ellipsis on a child?
10. Why does a scrolling child in a column container not scroll, and how do you fix it?
11. What is the min-content width of a nowrap flex container vs a wrapped one?
12. What happens to an `<img>` flex item in a row container with a fixed height by default?

---

## 15. Interview preparation

**Q1. What does `flex: 1` mean?** `flex: 1 1 0%`: grow 1, shrink 1, basis 0%, so all free space is divided by grow factors; items start from 0 and share proportionally (subject to minimums).

**Q2. `flex: 1` vs `flex: auto`?** Basis `0%` vs `auto`. With `auto` each item keeps its content size and shares the leftover; with `1` they split the *whole* width by grow factors (measured 103.9/192.1/104 vs 69.3/243.6/87.1).

**Q3. Why does my flex item overflow instead of shrinking or truncating?** Its `min-width: auto` resolves to its min-content (or its definite `width`). Use `min-width: 0` on the item, or make the item a scroll container.

**Q4. How does the browser shrink items?** In proportion to `flex-shrink × flex-basis` (inner size), then clamps and re-distributes among items that didn't hit their minimum.

**Q5. Why doesn't my `width` apply?** `flex-basis` overrides it, and `flex-shrink` may reduce it. Use `flex: 0 0 <width>`.

**Q6. How do you build a layout with a fixed sidebar and a fluid, scroll-safe main?** `.sidebar { flex: 0 0 16rem } .main { flex: 1; min-width: 0 }`.

**Q7. Why won't my column's scrolling area scroll?** The flex item's `min-height: auto` equals its content; set `min-height: 0` or `overflow: auto` and give the container a definite height.

**Q8. Flexbox or grid for equal columns?** Grid with `minmax(0, 1fr)`; flex equality is subject to automatic minimums.

**Q9. What is the hypothetical main size?** The flex base size clamped by min/max; it determines grow vs shrink and line breaking.

---

## 16. Key takeaways

- The `flex` shorthand: `1` = `1 1 0%`, `auto` = `1 1 auto`, `none` = `0 0 auto`, `initial` = `0 1 auto`; an omitted basis becomes `0%` (measured).
- Base size: `flex-basis` → `width/height` → content. Percentage bases in an indefinite container behave as `content`.
- Free space is poured by **grow** factors (sum < 1 distributes only that fraction) and removed by **shrink × inner base size**; limits freeze items and the loop repeats (a model of this matched Chrome on 300 random cases).
- `min-width: auto` is a content-based minimum except for scroll containers: it is why items refuse to shrink, why `flex: 1` isn't always equal, and why `min-width: 0` fixes ellipsis, wide tables and `pre` blocks (measured).
- Lines break on hypothetical sizes; each wrapped line flexes independently (200/200/200/200/400).
- Grow beats auto margins; an auto-height column has no free space to share.
- Container min-content: sum for nowrap, largest for wrap (measured).

---

## 17. References

- W3C: CSS Flexible Box Layout Level 1, "Resolving Flexible Lengths": <https://www.w3.org/TR/css-flexbox-1/#resolve-flexible-lengths>
- W3C: Flexbox, "Automatic Minimum Size of Flex Items": <https://www.w3.org/TR/css-flexbox-1/#min-size-auto>
- W3C: Flexbox, `flex` shorthand and `flex-basis`: <https://www.w3.org/TR/css-flexbox-1/#flex-property>
- MDN: `flex-basis` (percentages resolve against the container; indefinite → `content`): <https://developer.mozilla.org/en-US/docs/Web/CSS/flex-basis>
- MDN: `flex`: <https://developer.mozilla.org/en-US/docs/Web/CSS/flex>
- Mozilla bug 1105111: implement `flex-basis: content` (fixed in Firefox 61): <https://bugzilla.mozilla.org/show_bug.cgi?id=1105111>
- caniuse: `flex-basis: content`: <https://caniuse.com/mdn-css_properties_flex-basis_content>
- Mozilla bug 1827028: percentage width on image flex items and the automatic minimum size: <https://bugzilla.mozilla.org/show_bug.cgi?id=1827028>
- Web platform features explorer: Flexbox: <https://web-platform-dx.github.io/web-features-explorer/features/flexbox>
- Smashing Magazine: Flexbox: How Big Is That Flexible Box?: <https://smashingmagazine.com/2018/09/flexbox-sizing-flexible-box>
- Support data (re-check before shipping): <https://caniuse.com/> · <https://web-platform-dx.github.io/web-features-explorer/>

---

*Say `next` for Lesson 24 — Flexbox III: Patterns, Pitfalls, Debugging.*
